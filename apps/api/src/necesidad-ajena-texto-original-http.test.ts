/**
 * #329 · Qué lleva la ficha de una necesidad AJENA, según por qué se lee.
 *
 * DECISIÓN INTERINA del concilio del 13-10-2026 (segunda ronda, D2), hasta que
 * el dueño decida: a quien lee una necesidad ajena por el alcance de REGIÓN —la
 * universidad que abre la convertida de una empresa de su región (0083, 0093)—
 * `GET /needs/{id}` le responde `originalText: null` y `fieldOrigins: {}`. El
 * texto con el que la empresa escribió su necesidad antes de ordenarla, y de
 * dónde salió cada campo, no se comparten.
 *
 * Se decide POR CASO, y los otros dos no cambian:
 *   · la DUEÑA los recibe como siempre;
 *   · quien REVISA LA ADMISIBILIDAD (Secretaría Técnica; 0081 y 0082, ratificado
 *     por el dueño el 07-10-2026) conserva lo que recibía.
 *
 * Lo que se afirma es el VALOR EN LA RESPUESTA, no su ausencia en una pantalla.
 *
 * D1 de la misma ronda: los documentos de la necesidad ajena SÍ se listan y se
 * descargan (lo mide F1 de `necesidad-convertida-en-su-region-http.test.ts`), y
 * no se suben ni se borran. Subir lo mide A3 de
 * `necesidad-ajena-invariantes-http.test.ts` (línea 219; la ruta, en la 225)
 * para nueve actores. Borrar no tiene ruta: `documents.controller.ts` sólo
 * declara adjuntar, listar y descargar. Aquí hubo una prueba de `DELETE` → 404
 * que no podía fallar (H6 del CONTRA, 13-10-2026): se quitó. En su lugar se
 * mide algo que sí puede romperse: que la lectura de documentos de la
 * universidad llega a los de ESA necesidad convertida y a ninguno más de la
 * misma empresa.
 *
 * H6 también: que la Secretaría Técnica NO lee la necesidad mientras su
 * desafío no tiene un envío vigente a revisión lo sostenía sólo la RLS (0082);
 * ahora lo afirma una prueba por HTTP, antes del envío.
 *
 * Y una MEDICIÓN, sin decisión: si descargar un documento ajeno deja rastro en
 * `audit_event`. La última prueba lo cuenta y lo escribe; no fija ninguna regla.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { escucharEnLoopback } from "./pruebas/escuchar";
import {
  sembrarPartidaDeRegion,
  restosDeLaPartida,
  type PartidaDeRegion,
} from "./pruebas/partida-de-region";

const MARCA = `a329o-${Date.now().toString(36)}`;
const DESCRIPCION = "Se nos pudre la fruta entre el predio y el packing.";
const DOC_TEXTO = "Antecedentes de la necesidad: volumen anual.";

interface Ficha {
  id: string;
  description: string;
  originalText: string | null;
  fieldOrigins: Record<string, string>;
  ownedByActiveOrganization: boolean;
  organizationName: string | null;
}

describe("#329 · originalText y fieldOrigins de una necesidad ajena, por caso (interina, concilio 13-10)", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  let p: PartidaDeRegion;
  let necesidad: string;
  let documento: string;
  let desafio: string;
  /** Otra necesidad de la MISMA empresa, en borrador, con su documento: nadie ajeno la lee. */
  let borrador: string;
  let documentoDelBorrador: string;
  const INEXISTENTE = "00000000-0000-4000-8000-0000000000ff";
  /** El cuerpo de un error sin lo único que cambia de una petición a otra. */
  const sinCorrelacion = async (r: Response) =>
    JSON.stringify(await r.json()).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "<id>");

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json", ...(init.headers ?? {}) },
    });
  const json = async <T>(res: Response) => (await res.json()) as T;
  const enviar = (ruta: string, sid: string, cuerpo: unknown = {}, method = "POST") =>
    pedir(ruta, sid, { method, body: JSON.stringify(cuerpo) });
  const ficha = async (sid: string, quien: string): Promise<Ficha> => {
    const res = await pedir(`/needs/${necesidad}`, sid);
    expect(res.status, `${quien}: ${await res.clone().text()}`).toBe(200);
    return json<Ficha>(res);
  };

  beforeAll(async () => {
    migrador = migradorConTenant("00000000-0000-4000-8000-000000000000", process.env.DATABASE_MIGRATION_URL!);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    p = await sembrarPartidaDeRegion(migrador, app.get(SessionService), MARCA);

    const alta = await enviar("/needs", p.sid.empresa, { communeCut: "16301", sectorCode: "salud", title: `${MARCA} poscosecha`, description: DESCRIPCION });
    expect(alta.status, await alta.clone().text()).toBe(201);
    necesidad = (await json<{ id: string }>(alta)).id;
    const doc = await enviar(`/needs/${necesidad}/documents`, p.sid.empresa, {
      fileName: `${MARCA}-antecedentes.txt`,
      mimeType: "text/plain",
      contentBase64: Buffer.from(DOC_TEXTO, "utf8").toString("base64"),
    });
    expect(doc.status, await doc.clone().text()).toBe(201);
    documento = (await json<{ id: string }>(doc)).id;
    const conv = await enviar(`/needs/${necesidad}/actions/convert`, p.sid.empresa, {
      title: `${MARCA} desafío`,
      objective: "reducir la pérdida de fruta",
      scope: "packing, temporada 2027",
    });
    expect(conv.status, await conv.clone().text()).toBe(201);
    desafio = (await json<{ id: string }>(conv)).id;
    // El desafío queda en BORRADOR: el envío a revisión lo hace la prueba de la
    // Secretaría Técnica, después de medir que sin él no lee nada.

    const otra = await enviar("/needs", p.sid.empresa, { communeCut: "16301", sectorCode: "salud", title: `${MARCA} borrador`, description: DESCRIPCION });
    expect(otra.status, await otra.clone().text()).toBe(201);
    borrador = (await json<{ id: string }>(otra)).id;
    const docDelBorrador = await enviar(`/needs/${borrador}/documents`, p.sid.empresa, {
      fileName: `${MARCA}-del-borrador.txt`,
      mimeType: "text/plain",
      contentBase64: Buffer.from("no compartido", "utf8").toString("base64"),
    });
    expect(docDelBorrador.status, await docDelBorrador.clone().text()).toBe(201);
    documentoDelBorrador = (await json<{ id: string }>(docDelBorrador)).id;
  });

  afterAll(async () => {
    try {
      await p?.limpiar();
      expect(await restosDeLaPartida(migrador, MARCA), "la limpieza dejó organizaciones o personas").toBe(0);
    } finally {
      await migrador.end();
      await app.close();
      await closePool();
    }
  });

  it("la DUEÑA recibe su texto original y el origen de sus campos, como siempre", async () => {
    const f = await ficha(p.sid.empresa, "dueña");
    expect(f.ownedByActiveOrganization).toBe(true);
    expect(f.originalText).toBe(DESCRIPCION);
    expect(f.fieldOrigins).toMatchObject({ title: "manual", description: "manual" });
  });

  it("la UNIVERSIDAD de la región recibe `originalText: null` y `fieldOrigins: {}`, y lee todo lo demás", async () => {
    const res = await pedir(`/needs/${necesidad}`, p.sid.universidad);
    expect(res.status, await res.clone().text()).toBe(200);
    const crudo = await res.text();
    const f = JSON.parse(crudo) as Ficha;
    expect(f.ownedByActiveOrganization).toBe(false);
    expect(f.organizationName).toBe(p.nombre.empresa);
    // El valor, en la respuesta: la clave va, y va nula.
    expect(Object.keys(f)).toContain("originalText");
    expect(f.originalText).toBeNull();
    expect(f.fieldOrigins).toEqual({});
    // La descripción vigente sí se comparte: es lo que la empresa convirtió.
    expect(f.description).toBe(DESCRIPCION);
  });

  it("en la universidad, un rol que no es el de su tipo (la 0083 mira sólo el tipo) tampoco lo recibe", async () => {
    const f = await ficha(p.sid.universidadConRolAjeno, "universidad con rol ajeno");
    expect(f.ownedByActiveOrganization).toBe(false);
    expect(f.originalText).toBeNull();
    expect(f.fieldOrigins).toEqual({});
  });

  it("la SECRETARÍA TÉCNICA sin envío vigente a revisión NO lee la necesidad: el mismo 404 que una inexistente, y sin documentos", async () => {
    // El desafío existe y sigue en borrador: no hay envío vigente (0082).
    const estado = await json<{ status: string }>(await pedir(`/challenges/${desafio}`, p.sid.empresa));
    expect(estado.status, "la partida: el desafío tiene que estar en borrador").toBe("draft");

    const res = await pedir(`/needs/${necesidad}`, p.sid.operador);
    expect(res.status).toBe(404);
    expect(await sinCorrelacion(res)).toBe(await sinCorrelacion(await pedir(`/needs/${INEXISTENTE}`, p.sid.operador)));
    expect((await pedir(`/needs/${necesidad}/documents`, p.sid.operador)).status).toBe(404);
    expect((await pedir(`/needs/${necesidad}/documents/${documento}/content`, p.sid.operador)).status).toBe(404);
  });

  it("la SECRETARÍA TÉCNICA que revisa la admisibilidad conserva el texto original", async () => {
    // Con el envío vigente, la Secretaría Técnica de la región lee la necesidad de origen (0081, 0082).
    const envio = await enviar(`/challenges/${desafio}/actions/submit`, p.sid.empresa);
    expect(envio.status, await envio.clone().text()).toBeLessThan(300);
    const f = await ficha(p.sid.operador, "Secretaría Técnica");
    expect(f.ownedByActiveOrganization).toBe(false);
    expect(f.originalText).toBe(DESCRIPCION);
    // `fieldOrigins` de quien revisa: lo que ya recibía antes de #329. La tabla
    // `field_origin` no tiene política que la abra a quien revisa, así que es
    // vacío; se afirma para que un cambio aquí no pase sin verse.
    expect(f.fieldOrigins).toEqual({});
  });

  it("los documentos que lee la universidad son los de ESA necesidad convertida, y ninguno más de la empresa", async () => {
    const sid = p.sid.universidad;
    // Los de la convertida: listar y descargar (D1).
    const docs = await json<Array<{ id: string }>>(await pedir(`/needs/${necesidad}/documents`, sid));
    expect(docs.map((d) => d.id)).toEqual([documento]);
    const bytes = await pedir(`/needs/${necesidad}/documents/${documento}/content`, sid);
    expect(bytes.status).toBe(200);
    expect(await bytes.text()).toBe(DOC_TEXTO);

    // El borrador de la misma empresa, no: ni la ficha, ni su lista, ni su documento.
    expect((await pedir(`/needs/${borrador}`, sid)).status).toBe(404);
    expect((await pedir(`/needs/${borrador}/documents`, sid)).status).toBe(404);
    expect((await pedir(`/needs/${borrador}/documents/${documentoDelBorrador}/content`, sid)).status).toBe(404);
    // Ni pidiéndolo POR la necesidad que sí lee: el documento tiene que ser de ella.
    const colado = await pedir(`/needs/${necesidad}/documents/${documentoDelBorrador}/content`, sid);
    expect(colado.status, "un documento de otra necesidad servido por la ruta de la convertida").toBe(404);

    // La dueña sí llega a los dos: lo de arriba no es que el documento no exista.
    const propio = await pedir(`/needs/${borrador}/documents/${documentoDelBorrador}/content`, p.sid.empresa);
    expect(propio.status).toBe(200);
  });

  it("MEDICIÓN (no decide nada): qué deja en `audit_event` que la universidad descargue un documento ajeno", async () => {
    const eventos = async () =>
      migrador.leerEnCadaOrganizacion<{ organization_id: string; event_type: string; subject_id: string }>(
        `SELECT organization_id, event_type, subject_id::text AS subject_id FROM audit_event
          WHERE subject_id = ANY($1::uuid[])`,
        [[necesidad, documento]],
      );
    const antes = await eventos();
    const bytes = await pedir(`/needs/${necesidad}/documents/${documento}/content`, p.sid.universidad);
    expect(bytes.status).toBe(200);
    expect(await bytes.text()).toBe(DOC_TEXTO);
    const despues = await eventos();
    const nombreDe = (org: string) =>
      org === p.org.empresa ? "dueña" : org === p.org.universidad ? "universidad" : "otra";
    const resumen = (filas: typeof antes) =>
      filas.map((f) => `${f.event_type}@${nombreDe(f.organization_id)}`).sort().join(", ") || "ninguno";
    console.log(
      `[#329 medición] audit_event antes de la descarga: ${antes.length} (${resumen(antes)}); ` +
        `después: ${despues.length} (${resumen(despues)}); nuevos: ${despues.length - antes.length}`,
    );
    expect(despues.length).toBeGreaterThanOrEqual(antes.length);
  });
});
