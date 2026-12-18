/**
 * M03 — quien revisa la admisibilidad sólo lee LO ENVIADO, por HTTP y con
 * PostgreSQL real (migración 0082).
 *
 * El defecto que esto cierra: la 0081 compartía con la Secretaría Técnica todo
 * desafío que no estuviera en borrador (`status <> 'draft'`), y el ciclo
 * permite cerrar un borrador sin enviarlo (`draft -> closed`). Una empresa que
 * abandonaba un borrador se lo entregaba a la revisora, con su necesidad de
 * origen y sus documentos, sin haber pulsado nunca «Enviar a revisión». Lo
 * mismo el desafío devuelto con antecedentes, reescrito y abandonado.
 *
 * DECISIÓN DEL DUEÑO, ratificada el 07-10-2026 (interina desde el 02-10): la
 * revisora lee un desafío sólo si tiene un envío VIGENTE (`submitted_at`, que
 * pone y quita el motor). La base se ataca aparte, bajo `vt_app_runtime`, en
 * `db/tests/m03-admisibilidad-solo-lo-enviado.sql`.
 *
 * Las pruebas van EN ORDEN: cada una parte del estado que dejó la anterior.
 */
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import {
  MARIA_VT_IDENTITY,
  MEMBERSHIP_MARIA_ST_NUBLE,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  RODRIGO_VT_IDENTITY,
  ORG_ST_NUBLE,
  ORG_AGRICOLA_LAS_VEGAS,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

/** La empresa: única persona de su organización. */
const SID_RODRIGO = "c3820000-0000-4000-8000-00000000a001";
/** La Secretaría Técnica: `gestor_regional` de la organización `operador`. */
const SID_ST = "c3820000-0000-4000-8000-00000000a002";

const MARCA = `env-${Date.now().toString(36)}`;
const DOC_TEXTO = "Antecedentes que la empresa nunca envió a nadie.";
const ANTECEDENTES = "Falta el volumen anual de fruta y quién es la contraparte técnica.";
const MOTIVO = "No corresponde al territorio del piloto de la Secretaría Técnica.";

interface Desafio {
  id: string;
  status: string;
  objective: string | null;
}
interface Pendiente {
  tipo: string;
  id: string;
}
interface Envelope {
  error?: { code?: string; message?: string };
}
interface Caso {
  necesidad: string;
  documento: string;
  desafio: string;
}

describe("M03: la Secretaría Técnica sólo lee el desafío que su dueña le envió", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;

  /** Borrador que la empresa cierra SIN haberlo enviado nunca. */
  let nuncaEnviado: Caso;
  /** Enviado, devuelto con antecedentes, reescrito y cerrado sin reenviar. */
  let devuelto: Caso;
  /** Enviado y cerrado después por su dueña: lo enviado se sigue leyendo. */
  let retirado: Caso;
  /** Enviado y declarado inadmisible: lo cierra la revisora. */
  let inadmisible: Caso;

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json", ...(init.headers ?? {}) },
    });
  const json = async <T>(res: Response) => (await res.json()) as T;
  const enviar = (ruta: string, sid: string, cuerpo: unknown = {}, method = "POST") =>
    pedir(ruta, sid, { method, body: JSON.stringify(cuerpo) });

  const crearCaso = async (nombre: string): Promise<Caso> => {
    const n = await enviar("/needs", SID_RODRIGO, {
      // Calidad en origen: comuna del catálogo (San Carlos) y sector.
      communeCut: "16301", sectorCode: "salud",
      title: `${MARCA} necesidad ${nombre}`,
      description: "Se pierde fruta por falta de frío en el packing.",
    });
    expect(n.status, await n.clone().text()).toBe(201);
    const necesidad = (await json<{ id: string }>(n)).id;
    const doc = await enviar(`/needs/${necesidad}/documents`, SID_RODRIGO, {
      fileName: `${MARCA}-${nombre}.txt`,
      mimeType: "text/plain",
      contentBase64: Buffer.from(DOC_TEXTO, "utf8").toString("base64"),
    });
    expect(doc.status, await doc.clone().text()).toBe(201);
    const documento = (await json<{ id: string }>(doc)).id;
    const c = await enviar(`/needs/${necesidad}/actions/convert`, SID_RODRIGO, {
      title: `${MARCA} desafío ${nombre}`,
      objective: "reducir la pérdida de fruta antes del despacho",
      scope: "packing de Chillán, temporada 2027",
    });
    expect(c.status, await c.clone().text()).toBe(201);
    const d = await json<Desafio>(c);
    expect(d.status).toBe("draft");
    return { necesidad, documento, desafio: d.id };
  };
  const accion = async (caso: Caso, cual: string, sid: string, cuerpo: unknown = {}) => {
    const res = await enviar(`/challenges/${caso.desafio}/actions/${cual}`, sid, cuerpo);
    expect(res.status, `${cual}: ${await res.clone().text()}`).toBe(200);
    return json<Desafio>(res);
  };
  const enLista = async (sid: string, id: string) =>
    (await json<Desafio[]>(await pedir("/challenges?limit=200", sid))).find((d) => d.id === id);
  const enBandeja = async (sid: string, id: string) =>
    (await json<{ items: Pendiente[] }>(await pedir("/work-queue", sid))).items.find(
      (p) => p.tipo === "challenge" && p.id === id,
    );
  /** El sello, leído en la base como la organización dueña. */
  const sello = async (caso: Caso) =>
    (
      await migrador.comoOrg<{ submitted_at: Date | null }>(
        ORG_AGRICOLA_LAS_VEGAS,
        `SELECT submitted_at FROM challenge WHERE id = $1`,
        [caso.desafio],
      )
    ).rows[0]!.submitted_at;

  /** El 404 de un desafío que no existe en ninguna parte: la vara de «indistinguible». */
  let inexistente: { status: number; error: Envelope["error"] };
  /** El envelope sin el `correlationId`, que es de cada petición. */
  const sinCorrelacion = (cuerpo: Envelope) => {
    const { correlationId: _propioDeCadaPeticion, ...resto } = (cuerpo.error ?? {}) as Record<string, unknown>;
    return resto as Envelope["error"];
  };

  /** Nada de un caso es legible para la Secretaría Técnica, y el 404 no cuenta nada. */
  const esInvisibleParaLaST = async (caso: Caso) => {
    const ficha = await pedir(`/challenges/${caso.desafio}`, SID_ST);
    expect(ficha.status).toBe(inexistente.status);
    expect(sinCorrelacion(await json<Envelope>(ficha))).toEqual(inexistente.error);
    expect(await enLista(SID_ST, caso.desafio)).toBeUndefined();
    expect(await enBandeja(SID_ST, caso.desafio)).toBeUndefined();
    expect((await pedir(`/needs/${caso.necesidad}`, SID_ST)).status).toBe(404);
    expect((await pedir(`/needs/${caso.necesidad}/documents`, SID_ST)).status).toBe(404);
    expect(
      (await pedir(`/needs/${caso.necesidad}/documents/${caso.documento}/content`, SID_ST)).status,
    ).toBe(404);
    // Y no se decide sobre lo que no se ve.
    const decidir = await enviar(`/challenges/${caso.desafio}/actions/review`, SID_ST, {
      outcome: "inadmisible",
      note: MOTIVO,
    });
    expect(decidir.status).toBe(404);
  };
  const esLegibleParaLaST = async (caso: Caso, estado: string) => {
    const ficha = await pedir(`/challenges/${caso.desafio}`, SID_ST);
    expect(ficha.status, await ficha.clone().text()).toBe(200);
    expect((await json<Desafio>(ficha)).status).toBe(estado);
    expect(await enLista(SID_ST, caso.desafio)).toBeDefined();
    expect((await pedir(`/needs/${caso.necesidad}`, SID_ST)).status).toBe(200);
    const bytes = await pedir(`/needs/${caso.necesidad}/documents/${caso.documento}/content`, SID_ST);
    expect(bytes.status).toBe(200);
    expect(await bytes.text()).toBe(DOC_TEXTO);
  };

  beforeAll(async () => {
    migrador = migradorConTenant(ORG_AGRICOLA_LAS_VEGAS, URL_MIGRADOR);

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_RODRIGO, {
      identityId: RODRIGO_VT_IDENTITY,
      displayName: "Rodrigo Pérez",
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });
    await svc.registerFixture(SID_ST, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
      organizationId: ORG_ST_NUBLE,
      membershipId: MEMBERSHIP_MARIA_ST_NUBLE,
      role: "gestor_regional",
    });

    const res = await pedir(`/challenges/${randomUUID()}`, SID_ST);
    inexistente = { status: res.status, error: sinCorrelacion(await json<Envelope>(res)) };
  });

  afterAll(async () => {
    const ag = ORG_AGRICOLA_LAS_VEGAS;
    await migrador.comoOrg(ag, `DELETE FROM file_asset WHERE file_name LIKE $1`, [`${MARCA}%`]);
    await migrador.comoOrg(ag, `DELETE FROM challenge WHERE title LIKE $1`, [`${MARCA}%`]);
    await migrador.comoOrg(ag, `DELETE FROM field_origin WHERE subject_id IN (SELECT id FROM need WHERE title LIKE $1)`, [
      `${MARCA}%`,
    ]);
    await migrador.comoOrg(ag, `DELETE FROM need WHERE title LIKE $1`, [`${MARCA}%`]);
    await migrador.comoOrg(
      ag,
      `DELETE FROM audit_event WHERE organization_id = $1
          AND subject_type IN ('need','challenge')
          AND subject_id NOT IN (SELECT id FROM need)
          AND subject_id NOT IN (SELECT id FROM challenge)`,
      [ag],
    );
    await migrador.end();
    await app.close();
    await closePool();
  });

  it("la vara: un desafío que no existe responde 404 con el envelope de siempre", () => {
    expect(inexistente.status).toBe(404);
    expect(inexistente.error?.code).toBe("VT_NOT_FOUND");
  });

  it("la empresa cierra un borrador SIN ENVIARLO: la Secretaría Técnica recibe un 404 indistinguible, y no lo ve en lista ni bandeja", async () => {
    nuncaEnviado = await crearCaso("nunca enviado");
    const cerrado = await accion(nuncaEnviado, "close", SID_RODRIGO, {
      reason: "Lo abandonamos antes de enviarlo a revisión.",
    });
    expect(cerrado.status).toBe("closed");
    expect(await sello(nuncaEnviado), "nadie lo envió: no lleva sello").toBeNull();

    await esInvisibleParaLaST(nuncaEnviado);

    // Su dueña lo sigue leyendo, cerrado y con su necesidad.
    const suyo = await pedir(`/challenges/${nuncaEnviado.desafio}`, SID_RODRIGO);
    expect(suyo.status).toBe(200);
    expect((await json<Desafio>(suyo)).status).toBe("closed");
    expect((await pedir(`/needs/${nuncaEnviado.necesidad}`, SID_RODRIGO)).status).toBe(200);
  });

  it("EL LADO QUE DEBE PASAR: lo enviado se lee, y se sigue leyendo si su dueña lo cierra después", async () => {
    retirado = await crearCaso("retirado");
    expect((await accion(retirado, "submit", SID_RODRIGO)).status).toBe("submitted");
    expect(await sello(retirado), "enviar por el API deja el sello").not.toBeNull();
    await esLegibleParaLaST(retirado, "submitted");
    expect(await enBandeja(SID_ST, retirado.desafio)).toBeDefined();

    await accion(retirado, "close", SID_RODRIGO, { reason: "Lo retiramos de la revisión." });
    await esLegibleParaLaST(retirado, "closed");
  });

  it("EL LADO QUE DEBE PASAR: el inadmisible, que cierra la revisora, lo sigue leyendo la revisora", async () => {
    inadmisible = await crearCaso("inadmisible");
    await accion(inadmisible, "submit", SID_RODRIGO);
    const res = await accion(inadmisible, "review", SID_ST, { outcome: "inadmisible", note: MOTIVO });
    expect(res.status).toBe("closed");
    await esLegibleParaLaST(inadmisible, "closed");
  });

  it("devuelto con antecedentes, reescrito y cerrado sin reenviar: lo reescrito nadie lo envió, y es un 404", async () => {
    devuelto = await crearCaso("devuelto");
    await accion(devuelto, "submit", SID_RODRIGO);
    await esLegibleParaLaST(devuelto, "submitted");

    const vuelta = await accion(devuelto, "review", SID_ST, { outcome: "antecedentes", note: ANTECEDENTES });
    expect(vuelta.status).toBe("draft");
    expect(await sello(devuelto), "devuelto a borrador: el envío deja de estar vigente").toBeNull();

    const edicion = await enviar(
      `/challenges/${devuelto.desafio}`,
      SID_RODRIGO,
      { objective: "un objetivo reescrito que nunca se envió a revisión" },
      "PATCH",
    );
    expect(edicion.status, await edicion.clone().text()).toBe(200);
    await accion(devuelto, "close", SID_RODRIGO, { reason: "No vamos a responder los antecedentes." });

    await esInvisibleParaLaST(devuelto);
  });

  it("reenviar vuelve a compartir: el sello es el de ESTE envío", async () => {
    const caso = await crearCaso("reenviado");
    await accion(caso, "submit", SID_RODRIGO);
    const primero = await sello(caso);
    await accion(caso, "review", SID_ST, { outcome: "antecedentes", note: ANTECEDENTES });
    await esInvisibleParaLaST(caso);

    await accion(caso, "submit", SID_RODRIGO);
    const segundo = await sello(caso);
    expect(segundo).not.toBeNull();
    expect(segundo!.getTime()).toBeGreaterThanOrEqual(primero!.getTime());
    await esLegibleParaLaST(caso, "submitted");
  });
});
