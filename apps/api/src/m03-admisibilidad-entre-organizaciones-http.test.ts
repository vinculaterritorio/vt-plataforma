/**
 * M03 — la revisión de admisibilidad ENTRE organizaciones, por HTTP y con
 * PostgreSQL real (migración 0081).
 *
 * El defecto que esto cierra, medido el 02-10-2026 en la aplicación local: una
 * empresa enviaba su desafío a revisión y nadie podía revisarlo nunca. Ella no
 * (nadie se admite a sí mismo), la Secretaría Técnica no lo veía (`challenge`
 * tenía una sola política de RLS) y una empresa no tiene gestor institucional.
 * La operación base del producto no se podía completar.
 *
 * DECISIÓN DEL DUEÑO, ratificada el 07-10-2026 (interina
 * desde el 02-10-2026): enviar a revisión es un acto explícito de compartir con la
 * organización `kind = 'operador'` (la Secretaría Técnica Ñuble). Desde ese
 * momento, y sólo desde ese momento, ella lee el desafío, la necesidad de
 * origen y sus documentos, y registra su decisión.
 *
 * Lo que se mide aquí es el recorrido entero por las rutas de verdad, y sus
 * negativos. La base se ataca aparte, bajo `vt_app_runtime`, en
 * `db/tests/m03-admisibilidad-entre-organizaciones.sql`.
 *
 * Las pruebas van EN ORDEN y cada una parte del estado que dejó la anterior:
 * es un recorrido, no una colección.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import {
  MARIA_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_MARIA_ST_NUBLE,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  RODRIGO_VT_IDENTITY,
  ORG_UNACH,
  ORG_ST_NUBLE,
  ORG_AGRICOLA_LAS_VEGAS,
  CARLA_VT_IDENTITY,
  MEMBERSHIP_CARLA_UBB,
  ORG_UBB,
  ORG_ANDES_SPA,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

/** La empresa: única persona de su organización. */
const SID_RODRIGO = "c3810000-0000-4000-8000-00000000a001";
/** La Secretaría Técnica: `gestor_regional` de la organización `operador`. */
const SID_ST = "c3810000-0000-4000-8000-00000000a002";
/** Otra universidad con un rol que SÍ revisa: de fuera y sin ser operador. */
const SID_CARLA = "c3810000-0000-4000-8000-00000000a003";
const SID_UNACH = "c3810000-0000-4000-8000-00000000a004";
/**
 * Una segunda persona de la Secretaría Técnica con `gestor_institucional`: el
 * rol que pasa el guard de las rutas de edición. Hace falta para medir que lo
 * que impide editar lo ajeno NO es sólo el rol.
 */
const SID_ST_EDITORA = "c3810000-0000-4000-8000-00000000a005";
/** OTRA EMPRESA, con el rol que escribe necesidades: la 0083 no le abre nada. */
const SID_OTRA_EMPRESA = "c3810000-0000-4000-8000-00000000a006";

const MARCA = `adm-${Date.now().toString(36)}`;
const TITULO = `${MARCA} frío en poscosecha`;
const DOC_NOMBRE = `${MARCA}-antecedentes.txt`;
const DOC_TEXTO = "Antecedentes de la necesidad: volumen anual y contraparte técnica.";
const ANTECEDENTES = "Falta el volumen anual de fruta y quién es la contraparte técnica.";
const MOTIVO = "No corresponde al territorio del piloto de la Secretaría Técnica.";
const NOMBRE_ST = "Secretaría Técnica Ñuble";
const NOMBRE_AGRICOLA = "Agrícola Las Vegas Ltda.";
/** La región que el recorrido declara para la empresa y las universidades (0093). */
const REGION_DEL_RECORRIDO = `Región del recorrido ${MARCA}`;
const CON_REGION_DECLARADA = [ORG_AGRICOLA_LAS_VEGAS, ORG_UBB, ORG_UNACH];

interface Desafio {
  id: string;
  needId: string | null;
  title: string;
  status: string;
  infoRequest: string | null;
  closureReason: string | null;
  organizationName: string | null;
  ownedByActiveOrganization: boolean;
}
interface Necesidad {
  id: string;
  title: string;
  status: string;
  organizationName: string | null;
  ownedByActiveOrganization: boolean;
}
interface Pendiente {
  tipo: string;
  id: string;
  titulo: string;
  estado: string;
  siguienteAccion: string;
  organizacion?: string | null;
}
interface Evento {
  eventType: string;
  actorDisplayName: string | null;
  /** Nombre de directorio de quien decidió; FUERA de `detail` (#287). */
  reviewerOrganizationName?: string;
  detail: Record<string, unknown>;
}
interface Envelope {
  error?: { code?: string; message?: string };
}

describe("M03: la Secretaría Técnica revisa la admisibilidad del desafío de una empresa", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  let persona: string;
  let editora: string;
  let membresiaEditora: string;
  let membresiaOtraEmpresa: string;
  /** Lo que las organizaciones del corpus tenían en `region` antes del recorrido. */
  let regionesDeAntes: Array<{ id: string; region: string | null }> = [];

  let necesidad: string;
  let documento: string;
  let desafio: string;
  /** Un segundo desafío, sin necesidad de origen, para la rama «inadmisible». */
  let segundo: string;
  /** Una necesidad de la empresa que NUNCA tuvo un desafío enviado. */
  let necesidadSinDesafio: string;
  let documentoAjeno: string;
  /** Necesidades de la empresa que NO están convertidas: estructurada y archivada. */
  let necesidadEstructurada: string;
  let necesidadArchivada: string;

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json", ...(init.headers ?? {}) },
    });
  const json = async <T>(res: Response) => (await res.json()) as T;
  const enviar = (ruta: string, sid: string, cuerpo: unknown = {}, method = "POST") =>
    pedir(ruta, sid, { method, body: JSON.stringify(cuerpo) });

  const crearNecesidad = async (titulo: string) => {
    const res = await enviar("/needs", SID_RODRIGO, {
      // Calidad en origen: comuna del catálogo (San Carlos) y sector.
      communeCut: "16301", sectorCode: "salud",
      title: titulo,
      description: "Se pierde fruta por falta de frío en el packing.",
    });
    expect(res.status, await res.clone().text()).toBe(201);
    return (await json<{ id: string }>(res)).id;
  };
  const adjuntar = async (needId: string, nombre: string) => {
    const res = await enviar(`/needs/${needId}/documents`, SID_RODRIGO, {
      fileName: nombre,
      mimeType: "text/plain",
      contentBase64: Buffer.from(DOC_TEXTO, "utf8").toString("base64"),
    });
    expect(res.status, await res.clone().text()).toBe(201);
    return (await json<{ id: string }>(res)).id;
  };
  const historial = async (id: string, sid: string) =>
    json<Evento[]>(await pedir(`/audit/challenge/${id}`, sid));
  const enLista = async (sid: string, id: string) =>
    (await json<Desafio[]>(await pedir("/challenges?limit=200", sid))).find((d) => d.id === id);
  const enBandeja = async (sid: string, id: string) =>
    (await json<{ items: Pendiente[] }>(await pedir("/work-queue", sid))).items.find(
      (p) => p.tipo === "challenge" && p.id === id,
    );

  beforeAll(async () => {
    migrador = migradorConTenant(ORG_AGRICOLA_LAS_VEGAS, URL_MIGRADOR);

    // 0093 (decisión del dueño D-13.4, 13-10-2026): la lectura de la 0083 exige
    // que las DOS organizaciones declaren la misma región; sin declarar, cerrado.
    // El corpus no declara ninguna, así que el recorrido la declara aquí para la
    // empresa y las dos universidades, y `afterAll` repone lo que había. La
    // Secretaría Técnica queda sin región: la 0081 no cambió y sigue leyendo.
    // El lado «sin declarar» lo mide `necesidad-convertida-en-su-region-http`.
    regionesDeAntes = (
      await migrador.sinTenant<{ id: string; region: string | null }>(
        `SELECT id, region FROM organization WHERE id = ANY($1::uuid[])`,
        [CON_REGION_DECLARADA],
      )
    ).rows;
    await migrador.sinTenant(`UPDATE organization SET region = $2 WHERE id = ANY($1::uuid[])`, [
      CON_REGION_DECLARADA,
      REGION_DEL_RECORRIDO,
    ]);

    persona = (
      await migrador.sinTenant<{ id: string }>(
        `INSERT INTO person (full_name) VALUES ($1) RETURNING id`,
        [`${MARCA} Editora`],
      )
    ).rows[0]!.id;
    editora = (
      await migrador.sinTenant<{ id: string }>(
        `INSERT INTO vt_identity (person_id) VALUES ($1) RETURNING id`,
        [persona],
      )
    ).rows[0]!.id;
    // #333 (0085): una gestora institucional en la Secretaría Técnica (tipo
    // operador) es una membresía ANTERIOR a la regla: ahí el rol es
    // gestor_regional, que no pasa `challenge.create`. La prueba necesita justo a
    // alguien de la organización que revisa cuyo ROL sí deje editar, para medir
    // que quien lo impide es la base. Ver pruebas/anterior-a-la-regla.ts.
    membresiaEditora = (
      await migrador.anteriorALaRegla<{ id: string }>(
        ORG_ST_NUBLE,
        `INSERT INTO membership (vt_identity_id, organization_id, role)
         VALUES ($1, $2, 'gestor_institucional') RETURNING id`,
        [editora, ORG_ST_NUBLE],
      )
    ).rows[0]!.id;
    membresiaOtraEmpresa = (
      await migrador.comoOrg<{ id: string }>(
        ORG_ANDES_SPA,
        `INSERT INTO membership (vt_identity_id, organization_id, role)
         VALUES ($1, $2, 'representante_empresarial') RETURNING id`,
        [editora, ORG_ANDES_SPA],
      )
    ).rows[0]!.id;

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
    await svc.registerFixture(SID_CARLA, {
      identityId: CARLA_VT_IDENTITY,
      displayName: "Carla Muñoz",
      organizationId: ORG_UBB,
      membershipId: MEMBERSHIP_CARLA_UBB,
      role: "gestor_institucional",
    });
    await svc.registerFixture(SID_UNACH, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
      role: "gestor_institucional",
    });
    await svc.registerFixture(SID_ST_EDITORA, {
      identityId: editora,
      displayName: `${MARCA} Editora`,
      organizationId: ORG_ST_NUBLE,
      membershipId: membresiaEditora,
      role: "gestor_institucional",
    });
    await svc.registerFixture(SID_OTRA_EMPRESA, {
      identityId: editora,
      displayName: `${MARCA} Editora`,
      organizationId: ORG_ANDES_SPA,
      membershipId: membresiaOtraEmpresa,
      role: "representante_empresarial",
    });
  });

  afterAll(async () => {
    const ag = ORG_AGRICOLA_LAS_VEGAS;
    for (const { id, region } of regionesDeAntes) {
      await migrador.sinTenant(`UPDATE organization SET region = $2 WHERE id = $1`, [id, region]);
    }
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
    await migrador.sinTenant(`DELETE FROM vt_session WHERE vt_identity_id = $1`, [editora]);
    await migrador.comoOrg(ORG_ST_NUBLE, `DELETE FROM membership WHERE id = $1`, [membresiaEditora]);
    await migrador.comoOrg(ORG_ANDES_SPA, `DELETE FROM membership WHERE id = $1`, [membresiaOtraEmpresa]);
    await migrador.sinTenant(`DELETE FROM vt_identity WHERE id = $1`, [editora]);
    await migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [persona]);
    await migrador.end();
    await app.close();
    await closePool();
  });

  // ─────────────────────────────────────────────────────────── el borrador
  it("la empresa registra la necesidad, adjunta un documento y la convierte en desafío", async () => {
    necesidad = await crearNecesidad(`${MARCA} pérdida de fruta`);
    documento = await adjuntar(necesidad, DOC_NOMBRE);
    necesidadSinDesafio = await crearNecesidad(`${MARCA} otra necesidad`);
    documentoAjeno = await adjuntar(necesidadSinDesafio, `${MARCA}-otra.txt`);

    const res = await enviar(`/needs/${necesidad}/actions/convert`, SID_RODRIGO, {
      title: TITULO,
      objective: "reducir la pérdida de fruta antes del despacho",
      scope: "packing de Chillán, temporada 2027",
    });
    expect(res.status, await res.clone().text()).toBe(201);
    const d = await json<Desafio>(res);
    desafio = d.id;
    expect(d.status).toBe("draft");

    const directo = await enviar("/challenges", SID_RODRIGO, {
      title: `${MARCA} segundo desafío`,
      objective: "ordenar la logística de despacho",
      scope: "bodega de San Carlos",
    });
    expect(directo.status, await directo.clone().text()).toBe(201);
    const s = await json<Desafio>(directo);
    segundo = s.id;
    // La respuesta dice de quién es, también para la dueña.
    expect(s.organizationName).toBe(NOMBRE_AGRICOLA);
    expect(s.ownedByActiveOrganization).toBe(true);
  });

  it("un BORRADOR es invisible para la Secretaría Técnica: ficha, lista, bandeja, necesidad y documento", async () => {
    expect((await pedir(`/challenges/${desafio}`, SID_ST)).status).toBe(404);
    expect(await enLista(SID_ST, desafio)).toBeUndefined();
    expect(await enBandeja(SID_ST, desafio)).toBeUndefined();
    expect((await pedir(`/needs/${necesidad}`, SID_ST)).status).toBe(404);
    expect((await pedir(`/needs/${necesidad}/documents`, SID_ST)).status).toBe(404);
    expect((await pedir(`/needs/${necesidad}/documents/${documento}/content`, SID_ST)).status).toBe(404);
    // Y no se decide sobre lo que no se ve.
    const res = await enviar(`/challenges/${desafio}/actions/review`, SID_ST, { outcome: "admisible" });
    expect(res.status).toBe(404);
  });

  // ───────────────────────────────── 0083: la universidad lee lo CONVERTIDO
  // DECISIÓN DEL DUEÑO del 02-10-2026. El desafío sigue en BORRADOR: es el caso
  // que se midió en el navegador, donde la universidad recibía 404.
  it("la universidad LEE la necesidad convertida de la empresa y su documento, con el desafío aún en borrador", async () => {
    for (const sid of [SID_CARLA, SID_UNACH]) {
      const res = await pedir(`/needs/${necesidad}`, sid);
      expect(res.status, await res.clone().text()).toBe(200);
      const n = await json<Necesidad & { challengeId: string | null; challengeStatus: string | null }>(res);
      expect(n.status).toBe("converted");
      expect(n.organizationName).toBe(NOMBRE_AGRICOLA);
      expect(n.ownedByActiveOrganization).toBe(false);
      // El desafío NO viaja: ni su id, ni su estado, ni su título.
      expect(n.challengeId).toBeNull();
      expect(n.challengeStatus).toBeNull();
      const crudo = JSON.stringify(n);
      expect(crudo).not.toContain(desafio);
      expect(crudo).not.toContain(TITULO);

      const docs = await json<Array<{ id: string }>>(await pedir(`/needs/${necesidad}/documents`, sid));
      expect(docs.map((d) => d.id)).toEqual([documento]);
      const bytes = await pedir(`/needs/${necesidad}/documents/${documento}/content`, sid);
      expect(bytes.status).toBe(200);
      expect(await bytes.text()).toBe(DOC_TEXTO);
    }
    // A la dueña sí le llega su desafío, para seguir el recorrido desde la ficha.
    const propia = await json<{ challengeId: string | null; challengeStatus: string | null }>(
      await pedir(`/needs/${necesidad}`, SID_RODRIGO),
    );
    expect(propia.challengeId).toBe(desafio);
    expect(propia.challengeStatus).toBe("draft");
  });

  it("…y NADA MÁS: ni el desafío en borrador, ni una necesidad sin convertir, ni listados, ni la bitácora", async () => {
    necesidadEstructurada = await crearNecesidad(`${MARCA} estructurada`);
    const docEstructurada = await adjuntar(necesidadEstructurada, `${MARCA}-estructurada.txt`);
    necesidadArchivada = await crearNecesidad(`${MARCA} archivada`);
    const docArchivada = await adjuntar(necesidadArchivada, `${MARCA}-archivada.txt`);
    await migrador.query(`UPDATE need SET status = 'structured' WHERE id = $1`, [necesidadEstructurada]);
    await migrador.query(`UPDATE need SET status = 'archived' WHERE id = $1`, [necesidadArchivada]);

    for (const sid of [SID_CARLA, SID_UNACH]) {
      // El desafío: ficha, lista, bandeja y decisión.
      expect((await pedir(`/challenges/${desafio}`, sid)).status).toBe(404);
      expect(await enLista(sid, desafio)).toBeUndefined();
      expect(await enBandeja(sid, desafio)).toBeUndefined();
      expect((await enviar(`/challenges/${desafio}/actions/review`, sid, { outcome: "admisible" })).status).toBe(404);

      // Borrador, estructurada y archivada: el 404 de siempre, y sus documentos también.
      const noConvertidas: Array<[string, string]> = [
        [necesidadSinDesafio, documentoAjeno],
        [necesidadEstructurada, docEstructurada],
        [necesidadArchivada, docArchivada],
      ];
      for (const [n, d] of noConvertidas) {
        expect((await pedir(`/needs/${n}`, sid)).status, `GET /needs de ${n}`).toBe(404);
        expect((await pedir(`/needs/${n}/documents`, sid)).status).toBe(404);
        expect((await pedir(`/needs/${n}/documents/${d}/content`, sid)).status).toBe(404);
        // Ni pidiéndolo por la ruta de la necesidad que sí se lee.
        expect((await pedir(`/needs/${necesidad}/documents/${d}/content`, sid)).status).toBe(404);
      }

      // El listado: desde #327 (I-5, migración 0092) la universidad de la misma
      // región —aquí declarada para las tres, ver `beforeAll`— lista la
      // CONVERTIDA de la empresa, en sólo lectura. Y de la empresa, nada más:
      // ni el borrador, ni la estructurada, ni la archivada.
      const lista = await pedir("/needs?limit=200", sid);
      expect(lista.status).toBe(200);
      const deLaEmpresa = (await json<Necesidad[]>(lista)).filter((n) => n.title.startsWith(MARCA));
      expect(deLaEmpresa.map((n) => n.id), "GET /needs trae de la empresa sólo la convertida").toEqual([necesidad]);
      expect(deLaEmpresa[0]!.ownedByActiveOrganization).toBe(false);
      // Lo que no declara ningún alcance de lectura ajena no trae nada: búsqueda,
      // exportación, sugerencias de IA y bitácora.
      const busqueda = await pedir(`/search?q=${encodeURIComponent(MARCA)}`, sid);
      expect(busqueda.status).toBe(200);
      expect(await busqueda.text(), "la búsqueda no encuentra lo ajeno").not.toContain(necesidad);
      for (const csv of ["/exports/needs.csv", "/exports/challenges.csv"]) {
        const r = await pedir(csv, sid);
        expect([200, 403], csv).toContain(r.status);
        expect(await r.text(), csv).not.toContain(MARCA);
      }
      expect((await pedir(`/needs/${necesidad}/suggestions`, sid)).status).toBe(404);
      expect((await pedir(`/audit/need/${necesidad}`, sid)).status).toBe(404);
      expect((await pedir(`/audit/challenge/${desafio}`, sid)).status).toBe(404);
    }
  });

  it("la universidad NO ESCRIBE: cada ruta de escritura sobre la necesidad convertida responde 404 y nada cambia", async () => {
    const rutas: Array<{ nombre: string; llamar: (sid: string) => Promise<Response> }> = [
      { nombre: "PATCH /needs/:id", llamar: (s) => enviar(`/needs/${necesidad}`, s, { title: "Reescrita" }, "PATCH") },
      { nombre: "POST /needs/:id/documents", llamar: (s) => enviar(`/needs/${necesidad}/documents`, s, { fileName: `${MARCA}-intruso.txt`, mimeType: "text/plain", contentBase64: "eA==" }) },
      { nombre: "POST /needs/:id/actions/convert", llamar: (s) => enviar(`/needs/${necesidad}/actions/convert`, s, { title: "x" }) },
      { nombre: "POST /needs/:id/actions/structure-with-ai", llamar: (s) => enviar(`/needs/${necesidad}/actions/structure-with-ai`, s) },
      { nombre: "POST /needs/:id/actions/apply-suggestion", llamar: (s) => enviar(`/needs/${necesidad}/actions/apply-suggestion`, s, { suggestionId: "00000000-0000-4000-8000-0000000000aa", text: "x" }) },
      { nombre: "PATCH /challenges/:id", llamar: (s) => enviar(`/challenges/${desafio}`, s, { title: "Reescrito" }, "PATCH") },
      { nombre: "POST /challenges/:id/actions/submit", llamar: (s) => enviar(`/challenges/${desafio}/actions/submit`, s) },
    ];
    for (const sid of [SID_CARLA, SID_UNACH]) {
      for (const ruta of rutas) {
        // `gestor_institucional` pasa el guard de edición: lo que la detiene es la base.
        expect((await ruta.llamar(sid)).status, `${ruta.nombre}`).toBe(404);
      }
    }
    // Un documento PROPIO de la universidad colgado de la necesidad ajena no se ve
    // en la lista de la dueña: se cuenta en la organización de quien lo intentó.
    // Que sea 0 es lo que hace inalcanzable desde esta ruta la clave de la 0104
    // (`file_asset_need_misma_organizacion`): el 404 sale antes del INSERT.
    for (const org of [ORG_UBB, ORG_UNACH]) {
      const propios = await migrador.comoOrg<{ n: string }>(
        org,
        `SELECT count(*)::text AS n FROM file_asset WHERE need_id = $1`,
        [necesidad],
      );
      expect(propios.rows[0]?.n, `documentos de ${org} sobre la necesidad ajena`).toBe("0");
    }
    const n = await json<Necesidad>(await pedir(`/needs/${necesidad}`, SID_RODRIGO));
    expect(n.title).toBe(`${MARCA} pérdida de fruta`);
    expect(n.status).toBe("converted");
    const docs = await json<Array<{ id: string }>>(await pedir(`/needs/${necesidad}/documents`, SID_RODRIGO));
    expect(docs.map((d) => d.id)).toEqual([documento]);
    const d = await json<Desafio>(await pedir(`/challenges/${desafio}`, SID_RODRIGO));
    expect(d.title).toBe(TITULO);
    expect(d.status).toBe("draft");
  });

  it("otra EMPRESA no lee nada de eso, y la Secretaría Técnica sigue sin leerlo mientras no haya envío", async () => {
    for (const sid of [SID_OTRA_EMPRESA, SID_ST]) {
      expect((await pedir(`/needs/${necesidad}`, sid)).status, sid).toBe(404);
      expect((await pedir(`/needs/${necesidad}/documents`, sid)).status).toBe(404);
      expect((await pedir(`/needs/${necesidad}/documents/${documento}/content`, sid)).status).toBe(404);
      expect((await pedir(`/challenges/${desafio}`, sid)).status).toBe(404);
    }
    // El 404 de lo convertido que no se puede leer es el mismo que el de lo que no existe.
    const ajena = await pedir(`/needs/${necesidad}`, SID_OTRA_EMPRESA);
    const inexistente = await pedir("/needs/00000000-0000-4000-8000-0000000000ff", SID_OTRA_EMPRESA);
    const sinCorrelacion = async (r: Response) =>
      JSON.stringify(await r.json()).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "<id>");
    expect(await sinCorrelacion(ajena)).toBe(await sinCorrelacion(inexistente));
  });

  // ─────────────────────────────────────────────────────────────── el envío
  it("la empresa envía a revisión; no puede revisarse a sí misma", async () => {
    const res = await enviar(`/challenges/${desafio}/actions/submit`, SID_RODRIGO);
    expect(res.status, await res.clone().text()).toBe(200);
    expect((await json<Desafio>(res)).status).toBe("submitted");
    expect((await enviar(`/challenges/${segundo}/actions/submit`, SID_RODRIGO)).status).toBe(200);

    const auto = await enviar(`/challenges/${desafio}/actions/review`, SID_RODRIGO, { outcome: "admisible" });
    expect(auto.status).toBe(403);
    expect((await json<Envelope>(auto)).error?.code).toBe("VT_AUTH_FORBIDDEN");
  });

  it("la Secretaría Técnica lo ve en su bandeja y en su lista, con la organización que lo presenta", async () => {
    const pendiente = await enBandeja(SID_ST, desafio);
    expect(pendiente, "el desafío enviado tiene que estar en la bandeja de quien revisa").toBeDefined();
    expect(pendiente!.estado).toBe("submitted");
    expect(pendiente!.organizacion).toBe(NOMBRE_AGRICOLA);
    expect(pendiente!.siguienteAccion).toContain(NOMBRE_AGRICOLA);

    const fila = await enLista(SID_ST, desafio);
    expect(fila, "y en GET /challenges").toBeDefined();
    expect(fila!.organizationName).toBe(NOMBRE_AGRICOLA);
    expect(fila!.ownedByActiveOrganization).toBe(false);

    const res = await pedir(`/challenges/${desafio}`, SID_ST);
    expect(res.status).toBe(200);
    const d = await json<Desafio>(res);
    expect(d.title).toBe(TITULO);
    expect(d.needId).toBe(necesidad);
    expect(d.organizationName).toBe(NOMBRE_AGRICOLA);
    expect(d.ownedByActiveOrganization).toBe(false);

    // En la bandeja de la EMPRESA el pendiente sigue siendo suyo, sin organización ajena.
    const propio = await enBandeja(SID_RODRIGO, desafio);
    expect(propio).toBeDefined();
    expect(propio!.organizacion ?? null).toBeNull();
  });

  it("lee la necesidad de origen y descarga su documento; no la necesidad que nadie le envió", async () => {
    const res = await pedir(`/needs/${necesidad}`, SID_ST);
    expect(res.status).toBe(200);
    const n = await json<Necesidad>(res);
    expect(n.organizationName).toBe(NOMBRE_AGRICOLA);
    expect(n.ownedByActiveOrganization).toBe(false);

    const docs = await json<Array<{ id: string; fileName: string }>>(
      await pedir(`/needs/${necesidad}/documents`, SID_ST),
    );
    expect(docs.map((d) => d.id)).toEqual([documento]);

    const bytes = await pedir(`/needs/${necesidad}/documents/${documento}/content`, SID_ST);
    expect(bytes.status).toBe(200);
    expect(await bytes.text()).toBe(DOC_TEXTO);

    expect((await pedir(`/needs/${necesidadSinDesafio}`, SID_ST)).status).toBe(404);
    expect((await pedir(`/needs/${necesidadSinDesafio}/documents`, SID_ST)).status).toBe(404);
    expect(
      (await pedir(`/needs/${necesidadSinDesafio}/documents/${documentoAjeno}/content`, SID_ST)).status,
    ).toBe(404);
    // Un documento de OTRA necesidad pedido por la ruta de la necesidad visible: 404.
    expect(
      (await pedir(`/needs/${necesidad}/documents/${documentoAjeno}/content`, SID_ST)).status,
    ).toBe(404);
  });

  it("los listados que no son de revisión NO cambian de alcance: necesidades, exportación e historial", async () => {
    const lista = await json<Array<{ id: string }>>(await pedir("/needs?limit=200", SID_ST));
    expect(lista.some((n) => n.id === necesidad), "GET /needs no lista necesidades ajenas").toBe(false);

    const csv = await pedir("/exports/challenges.csv", SID_ST);
    expect(csv.status).toBe(200);
    expect(await csv.text(), "la exportación no se lleva desafíos de otra organización").not.toContain(MARCA);
    const csvNeeds = await pedir("/exports/needs.csv", SID_ST);
    expect(csvNeeds.status).toBe(200);
    expect(await csvNeeds.text()).not.toContain(MARCA);

    // La bitácora de la dueña no se abre a quien revisa.
    expect((await pedir(`/audit/challenge/${desafio}`, SID_ST)).status).toBe(404);
    expect((await pedir(`/audit/need/${necesidad}`, SID_ST)).status).toBe(404);
  });

  it("con el desafío ya ENVIADO la universidad sigue leyendo la necesidad convertida, y sigue sin ver el desafío", async () => {
    for (const sid of [SID_CARLA, SID_UNACH]) {
      expect((await pedir(`/challenges/${desafio}`, sid)).status).toBe(404);
      expect(await enLista(sid, desafio)).toBeUndefined();
      expect(await enBandeja(sid, desafio)).toBeUndefined();
      expect((await pedir(`/needs/${necesidad}`, sid)).status).toBe(200);
      expect((await pedir(`/needs/${necesidad}/documents`, sid)).status).toBe(200);
      expect((await pedir(`/needs/${necesidadSinDesafio}`, sid)).status).toBe(404);
      const res = await enviar(`/challenges/${desafio}/actions/review`, sid, { outcome: "admisible" });
      expect(res.status).toBe(404);
    }
    expect((await json<Desafio>(await pedir(`/challenges/${desafio}`, SID_RODRIGO))).status).toBe("submitted");
  });

  it("la Secretaría Técnica decide la admisibilidad y NADA MÁS: cada otra ruta responde 403 o 404", async () => {
    // Con su rol real (`gestor_regional`) el guard corta antes: 403.
    // Con un rol que sí edita (`gestor_institucional` de la misma ST), RLS: 404.
    const rutas: Array<{ nombre: string; llamar: (sid: string) => Promise<Response> }> = [
      { nombre: "PATCH /challenges/:id", llamar: (s) => enviar(`/challenges/${desafio}`, s, { title: "Reescrito" }, "PATCH") },
      { nombre: "POST …/actions/submit", llamar: (s) => enviar(`/challenges/${desafio}/actions/submit`, s) },
      { nombre: "POST …/actions/send-to-matching", llamar: (s) => enviar(`/challenges/${desafio}/actions/send-to-matching`, s) },
      { nombre: "POST …/actions/close", llamar: (s) => enviar(`/challenges/${desafio}/actions/close`, s, { reason: "lo cierro desde fuera porque sí" }) },
      { nombre: "PATCH /challenges/:id/priority", llamar: (s) => enviar(`/challenges/${desafio}/priority`, s, { priority: "alta" }, "PATCH") },
      { nombre: "POST /challenges/:id/taxonomies", llamar: (s) => enviar(`/challenges/${desafio}/taxonomies`, s, { taxonomyId: "00000000-0000-4000-8000-0000000000aa" }) },
      { nombre: "DELETE /challenges/:id/taxonomies/:t", llamar: (s) => pedir(`/challenges/${desafio}/taxonomies/00000000-0000-4000-8000-0000000000aa`, s, { method: "DELETE" }) },
      { nombre: "PATCH /needs/:id", llamar: (s) => enviar(`/needs/${necesidad}`, s, { title: "Reescrita" }, "PATCH") },
      { nombre: "POST /needs/:id/documents", llamar: (s) => enviar(`/needs/${necesidad}/documents`, s, { fileName: `${MARCA}-intruso.txt`, mimeType: "text/plain", contentBase64: "eA==" }) },
      { nombre: "POST /needs/:id/actions/convert", llamar: (s) => enviar(`/needs/${necesidad}/actions/convert`, s, { title: "x" }) },
      { nombre: "POST /needs/:id/actions/structure-with-ai", llamar: (s) => enviar(`/needs/${necesidad}/actions/structure-with-ai`, s) },
      { nombre: "GET /needs/:id/suggestions", llamar: (s) => pedir(`/needs/${necesidad}/suggestions`, s) },
    ];
    for (const ruta of rutas) {
      const regional = await ruta.llamar(SID_ST);
      expect(regional.status, `${ruta.nombre} como gestor_regional`).toBe(403);
      const editoraRes = await ruta.llamar(SID_ST_EDITORA);
      expect(editoraRes.status, `${ruta.nombre} con un rol que edita`).toBe(404);
    }
    // Ni un documento de la Secretaría Técnica colgado de la necesidad ajena (0104).
    const propiosDeLaSt = await migrador.comoOrg<{ n: string }>(
      ORG_ST_NUBLE,
      `SELECT count(*)::text AS n FROM file_asset WHERE need_id = $1`,
      [necesidad],
    );
    expect(propiosDeLaSt.rows[0]?.n, "documentos de la Secretaría Técnica sobre la necesidad ajena").toBe("0");
    // La clasificación no se comparte: ni para leerla.
    expect((await pedir(`/challenges/${desafio}/taxonomies`, SID_ST)).status).toBe(404);

    // Y nada de eso dejó huella: el desafío y la necesidad están como estaban.
    const d = await json<Desafio & { priority: string | null }>(await pedir(`/challenges/${desafio}`, SID_RODRIGO));
    expect(d.title).toBe(TITULO);
    expect(d.status).toBe("submitted");
    expect(d.priority).toBeNull();
    const docs = await json<Array<{ id: string }>>(await pedir(`/needs/${necesidad}/documents`, SID_RODRIGO));
    expect(docs).toHaveLength(1);
  });

  // ──────────────────────────────────────────────────── pedir antecedentes
  it("pedir antecedentes devuelve el desafío a la empresa, y deja de verse desde fuera", async () => {
    const sinNota = await enviar(`/challenges/${desafio}/actions/review`, SID_ST, { outcome: "antecedentes" });
    expect(sinNota.status).toBe(400);

    const res = await enviar(`/challenges/${desafio}/actions/review`, SID_ST, {
      outcome: "antecedentes",
      note: ANTECEDENTES,
    });
    expect(res.status, await res.clone().text()).toBe(200);
    const d = await json<Desafio>(res);
    expect(d.status).toBe("draft");
    expect(d.infoRequest).toBe(ANTECEDENTES);
    expect(d.ownedByActiveOrganization).toBe(false);

    // Devuelto: vuelve a ser un borrador, y un borrador es sólo de su organización.
    expect((await pedir(`/challenges/${desafio}`, SID_ST)).status).toBe(404);
    expect(await enBandeja(SID_ST, desafio)).toBeUndefined();
    expect((await pedir(`/needs/${necesidad}`, SID_ST)).status).toBe(404);
    expect((await pedir(`/needs/${necesidad}/documents/${documento}/content`, SID_ST)).status).toBe(404);
  });

  it("la empresa ve qué se pidió y QUIÉN lo pidió, corrige y reenvía", async () => {
    const d = await json<Desafio>(await pedir(`/challenges/${desafio}`, SID_RODRIGO));
    expect(d.status).toBe("draft");
    expect(d.infoRequest).toBe(ANTECEDENTES);

    const pendiente = await enBandeja(SID_RODRIGO, desafio);
    expect(pendiente?.siguienteAccion).toMatch(/antecedentes/i);

    const eventos = await historial(desafio, SID_RODRIGO);
    const pedido = eventos.find((e) => e.eventType === "ChallengeInfoRequested");
    expect(pedido, "el evento de la Secretaría Técnica está en el historial de la empresa").toBeDefined();
    expect(pedido!.reviewerOrganizationName).toBe(NOMBRE_ST);
    // #287: `detail` lleva lo escrito —de dónde a dónde y qué organización
    // decidió, por su id— y nada más. La solicitud la leyó arriba, del desafío.
    expect(pedido!.detail).toEqual({
      from: "submitted",
      to: "draft",
      reviewerOrganizationId: ORG_ST_NUBLE,
    });
    expect(JSON.stringify(eventos)).not.toContain(ANTECEDENTES);
    // Dice la organización; el nombre de la persona de otra organización no viaja.
    // Para quien no administra (#287, interina) la clave ni siquiera va: Rodrigo es
    // representante_empresarial. A quien administra le llegaría en null (0081).
    expect(pedido!.actorDisplayName ?? null).toBeNull();

    const edicion = await enviar(
      `/challenges/${desafio}`,
      SID_RODRIGO,
      { scope: "packing de Chillán, temporada 2027; 800 toneladas al año" },
      "PATCH",
    );
    expect(edicion.status, await edicion.clone().text()).toBe(200);
    const reenvio = await enviar(`/challenges/${desafio}/actions/submit`, SID_RODRIGO);
    expect(reenvio.status, await reenvio.clone().text()).toBe(200);
    expect(await enBandeja(SID_ST, desafio)).toBeDefined();
  });

  // ─────────────────────────────────────────────────────────────── admisible
  it("la Secretaría Técnica lo declara admisible; la empresa ve el estado nuevo y quién decidió", async () => {
    const res = await enviar(`/challenges/${desafio}/actions/review`, SID_ST, { outcome: "admisible" });
    expect(res.status, await res.clone().text()).toBe(200);
    const d = await json<Desafio>(res);
    expect(d.status).toBe("admissible");
    expect(d.organizationName).toBe(NOMBRE_AGRICOLA);
    expect(d.ownedByActiveOrganization).toBe(false);

    const suyo = await json<Desafio & { reviewedAt: string | null }>(
      await pedir(`/challenges/${desafio}`, SID_RODRIGO),
    );
    expect(suyo.status).toBe("admissible");
    expect(suyo.reviewedAt).toBeTruthy();
    expect(suyo.ownedByActiveOrganization).toBe(true);

    const eventos = await historial(desafio, SID_RODRIGO);
    const admitido = eventos.find((e) => e.eventType === "ChallengeAdmitted");
    expect(admitido, "la decisión está en el historial que ve la empresa").toBeDefined();
    expect(admitido!.reviewerOrganizationName).toBe(NOMBRE_ST);
    expect(admitido!.detail).not.toHaveProperty("reviewerOrganizationName");
    expect(admitido!.detail.from).toBe("submitted");
    expect(admitido!.detail.to).toBe("admissible");
    expect(admitido!.actorDisplayName ?? null).toBeNull();
    // Los eventos de la propia empresa llevan a su persona sólo para quien administra
    // (#287, interina): Rodrigo no administra, así que tampoco recibe su propio nombre.
    expect(eventos.find((e) => e.eventType === "ChallengeSubmitted")?.actorDisplayName).toBeUndefined();

    // Ya no está pendiente para nadie, y la revisora lo sigue pudiendo leer.
    expect(await enBandeja(SID_ST, desafio)).toBeUndefined();
    expect((await pedir(`/challenges/${desafio}`, SID_ST)).status).toBe(200);
  });

  it("decidido, no se vuelve a decidir desde fuera: 409 con un mensaje que dice qué hacer", async () => {
    const res = await enviar(`/challenges/${desafio}/actions/review`, SID_ST, {
      outcome: "inadmisible",
      note: MOTIVO,
    });
    expect(res.status).toBe(409);
    const cuerpo = await json<Envelope>(res);
    expect(cuerpo.error?.code).toBe("VT_CONFLICT");
    expect(cuerpo.error?.message).toMatch(/ya se decidió/);
    expect(cuerpo.error?.message).not.toMatch(/row-level|policy|challenge_|SQL/i);
    expect((await json<Desafio>(await pedir(`/challenges/${desafio}`, SID_RODRIGO))).status).toBe("admissible");
  });

  it("la bitácora guarda ids y códigos: en la organización DUEÑA, a nombre de quien decidió, sin texto libre", async () => {
    const filas = (
      await migrador.comoOrg<{
        organization_id: string;
        actor_identity: string;
        event_type: string;
        detail: Record<string, unknown>;
      }>(
        ORG_AGRICOLA_LAS_VEGAS,
        `SELECT organization_id, actor_identity, event_type, detail
           FROM audit_event WHERE subject_type = 'challenge' AND subject_id = $1 ORDER BY id`,
        [desafio],
      )
    ).rows;
    const deLaRevisora = filas.filter((f) => f.detail.reviewerOrganizationId);
    expect(deLaRevisora.map((f) => f.event_type)).toEqual(["ChallengeInfoRequested", "ChallengeAdmitted"]);
    for (const f of deLaRevisora) {
      expect(f.organization_id).toBe(ORG_AGRICOLA_LAS_VEGAS);
      expect(f.actor_identity).toBe(MARIA_VT_IDENTITY);
      expect(f.detail.reviewerOrganizationId).toBe(ORG_ST_NUBLE);
      for (const valor of Object.values(f.detail)) {
        expect(String(valor), "ningún valor del detalle lleva espacios ni nombres").not.toMatch(/\s|María|Fuentes/);
      }
    }
    // Y la Secretaría Técnica no tiene eventos de este desafío en SU bitácora.
    const enLaST = (
      await migrador.comoOrg<{ n: string }>(
        ORG_ST_NUBLE,
        `SELECT count(*)::text AS n FROM audit_event WHERE subject_id = $1`,
        [desafio],
      )
    ).rows[0]!.n;
    expect(enLaST).toBe("0");
  });

  it("el ciclo sigue siendo de la dueña: la empresa envía a matching el desafío admitido", async () => {
    const res = await enviar(`/challenges/${desafio}/actions/send-to-matching`, SID_RODRIGO);
    expect(res.status, await res.clone().text()).toBe(200);
    expect((await json<Desafio>(res)).status).toBe("published");
  });

  // ───────────────────────────────────────────────────────────── inadmisible
  it("declarar inadmisible cierra el desafío con el motivo, y la empresa lo lee con quién decidió", async () => {
    const sinMotivo = await enviar(`/challenges/${segundo}/actions/review`, SID_ST, { outcome: "inadmisible" });
    expect(sinMotivo.status).toBe(400);

    const res = await enviar(`/challenges/${segundo}/actions/review`, SID_ST, {
      outcome: "inadmisible",
      note: MOTIVO,
    });
    expect(res.status, await res.clone().text()).toBe(200);
    expect((await json<Desafio>(res)).status).toBe("closed");

    const suyo = await json<Desafio>(await pedir(`/challenges/${segundo}`, SID_RODRIGO));
    expect(suyo.status).toBe("closed");
    expect(suyo.closureReason).toBe(MOTIVO);

    const delSegundo = await historial(segundo, SID_RODRIGO);
    const rechazo = delSegundo.find((e) => e.eventType === "ChallengeRejected");
    expect(rechazo).toBeDefined();
    expect(rechazo!.reviewerOrganizationName).toBe(NOMBRE_ST);
    // #287: el motivo lo leyó arriba, de `closureReason`. Por el historial no viaja.
    expect(rechazo!.detail).toEqual({
      from: "submitted",
      to: "closed",
      reviewerOrganizationId: ORG_ST_NUBLE,
    });
    expect(JSON.stringify(delSegundo)).not.toContain(MOTIVO);
    expect(rechazo!.actorDisplayName ?? null).toBeNull();
  });
});
