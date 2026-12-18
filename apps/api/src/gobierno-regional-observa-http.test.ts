/**
 * #355 — el gobierno regional observa su región, por HTTP (migración 0112,
 * interina I-29 del concilio del 15-10-2026).
 *
 * Acta: `gobernanza/gates/CONCILIO_2026-10-15_ACTA_355_314.md`, §1. Lo que se
 * mide aquí es la pieza (b): las dos rutas de administración, su bitácora, y lo
 * que el gobierno regional recibe —y no recibe— por HTTP. La base, caso a caso
 * (revocada, sin región, ventana fija, «Ñuble»/«Nuble», mutaciones), está en
 * `db/tests/gobierno-regional-observa-su-region.sql`.
 *
 *   A  ADMINISTRACIÓN: otorgar y revocar, sólo `platform.admin` (403), 404 de una
 *      organización que no existe, 409 de una que no es del Estado, no declara
 *      región, ya observa o no observa; 201/200 con la relación.
 *   L  LECTURA del estado (pieza c, la ficha de administración): sólo
 *      `platform.admin`; 404 de una que no existe; `current` null o la vigente,
 *      y `declaredRegion`, la región que se fijaría (no la del catálogo).
 *   U  UNO POR REGIÓN (decisión interina del concilio, H8 del CONTRA de la
 *      pieza c): con el gobierno regional vigente, otro organismo de la misma
 *      región —también escrita con otras mayúsculas o espacios— da 409; tras
 *      revocar el primero, sí se puede.
 *   B  BITÁCORA: un evento por acto, en la organización afectada, con SÓLO
 *      identificadores (CLAVES_DE_DETALLE): ni la región, ni nombres.
 *   G  EL GOBIERNO REGIONAL con relación vigente: lista y abre la convertida de
 *      su región como FICHA MÍNIMA (título, estado, región, `observada`), y nada
 *      más; ni borrador ni otra región; documentos, sugerencias, historial,
 *      exportación y portabilidad → 404 o 0; no filtra por lo que no ve.
 *   Q  QUIÉN NO: CORFO (otro `estado` de la región, sin relación), la Secretaría
 *      Técnica y, tras revocar, el propio gobierno regional. Control: la
 *      universidad lee lo mismo que antes, como `Need` y no como observada.
 *
 * Limpieza: la relación no se borra desde la aplicación (no tiene DELETE) ni
 * como propietario con la RLS forzada. Para retirar las de esta corrida, el
 * propietario quita el forzado, borra las de SUS organizaciones y lo repone en
 * la MISMA transacción, bajo bloqueo exclusivo: si el proceso muere a medias, se
 * deshace entera y la tabla queda forzada. No toca ninguna política.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { randomUUID } from "node:crypto";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { escucharEnLoopback } from "./pruebas/escuchar";
import { aislarPlatformAdmin } from "./pruebas/platform-admin-aislado";
import { sembrarPartidaDeRegion, restosDeLaPartida, type PartidaDeRegion } from "./pruebas/partida-de-region";

const MARCA = `a355g-${Date.now().toString(36)}`;
const INEXISTENTE = "00000000-0000-4000-8000-0000000000ff";
const PALABRA_DEL_TITULO = "frigorífico";
const PALABRA_DE_LA_DESCRIPCION = "escarcha";
const DOC_TEXTO = "Antecedentes de la necesidad: volumen anual.";

interface Relacion {
  regionalObservationId: string;
  organizationId: string;
  region: string;
  grantedAt: string;
  revokedAt: string | null;
}
interface ErrorDelApi {
  error: { code: string; message: string };
}

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

describe("#355 · el gobierno regional observa su región (0112, I-29)", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  let candado: Pool;
  let restaurarPlataforma: (() => Promise<void>) | undefined;
  let p: PartidaDeRegion;

  let admin: { persona: string; identidad: string };
  const SID_ADMIN = randomUUID();
  let estadoSinRegion: string;
  /**
   * Un organismo del Estado SIN membresías ni necesidades: la 0085 no le frena
   * el tipo (O-2). Declara OTRA región que la de la partida: un solo observador
   * por región (H8), y la de la partida la observa el gobierno regional.
   */
  let estadoSolo: string;
  /** Un organismo de la región de la partida, escrita con otras mayúsculas y espacios (H8). */
  let estadoMismaRegionOtraEscritura: string;

  let convertida: string;
  let borrador: string;
  let documento: string;
  let convertidaSinRegion: string;

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json", ...(init.headers ?? {}) },
    });
  const enviar = (ruta: string, sid: string, cuerpo: unknown = {}, method = "POST") =>
    pedir(ruta, sid, { method, body: JSON.stringify(cuerpo) });
  const json = async <T>(res: Response) => (await res.json()) as T;
  const sinCorrelacion = async (r: Response) =>
    JSON.stringify(await r.json()).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "<id>");

  const leer = (org: string, sid = SID_ADMIN) => pedir(`/admin/organizations/${org}/regional-observation`, sid);
  const otorgar = (org: string, sid = SID_ADMIN) => enviar(`/admin/organizations/${org}/regional-observation`, sid);
  const revocar = (org: string, sid = SID_ADMIN) =>
    enviar(`/admin/organizations/${org}/regional-observation/actions/revoke`, sid);

  const crear = async (sid: string, titulo: string, descripcion: string) => {
    const res = await enviar("/needs", sid, { communeCut: "16301", sectorCode: "salud", title: titulo, description: descripcion });
    expect(res.status, await res.clone().text()).toBe(201);
    return (await json<{ id: string }>(res)).id;
  };
  const convertir = async (sid: string, id: string) => {
    const res = await enviar(`/needs/${id}/actions/convert`, sid, {
      title: `${MARCA} desafío`,
      objective: "reducir la pérdida de fruta",
      scope: "packing, temporada 2027",
    });
    expect(res.status, await res.clone().text()).toBe(201);
  };
  /** Las filas del listado de un actor que son de la partida, y que el total anunciado es el de la página. */
  const listaDeLaPartida = async (sid: string, consulta = "limit=200") => {
    const res = await pedir(`/needs?${consulta}`, sid);
    expect(res.status, await res.clone().text()).toBe(200);
    const filas = await json<Array<Record<string, unknown>>>(res);
    expect(Number(res.headers.get("x-total-count")), "el total cuenta filas que la página no entrega").toBe(filas.length);
    return filas.filter((f) => [convertida, borrador, convertidaSinRegion].includes(String(f.id)));
  };
  const esElMismo404 = async (ruta: string, sid: string, quien: string) => {
    const res = await pedir(ruta, sid);
    expect(res.status, quien).toBe(404);
    expect(await sinCorrelacion(res), quien).toBe(await sinCorrelacion(await pedir(`/needs/${INEXISTENTE}`, sid)));
  };
  /** Los eventos de la relación en la bitácora de la organización afectada. */
  const eventos = (org: string) =>
    migrador.comoOrg<{ event_type: string; subject_type: string; subject_id: string; actor_identity: string; detail: Record<string, unknown> }>(
      org,
      `SELECT event_type, subject_type, subject_id, actor_identity, detail FROM audit_event
        WHERE organization_id = $1 AND event_type LIKE 'RegionalObservation%' ORDER BY occurred_at, id`,
      [org],
    );

  beforeAll(async () => {
    migrador = migradorConTenant("00000000-0000-4000-8000-000000000000", process.env.DATABASE_MIGRATION_URL!);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    const sesiones = app.get(SessionService);
    p = await sembrarPartidaDeRegion(migrador, sesiones, MARCA);

    // La administración de la plataforma: una identidad propia, aislada con el candado de siempre.
    const persona = (
      await migrador.sinTenant<{ id: string }>(`INSERT INTO person (full_name) VALUES ($1) RETURNING id`, [
        `${MARCA} Administración Apellido`,
      ])
    ).rows[0]!.id;
    const identidad = (
      await migrador.sinTenant<{ id: string }>(`INSERT INTO vt_identity (person_id) VALUES ($1) RETURNING id`, [persona])
    ).rows[0]!.id;
    admin = { persona, identidad };
    candado = new Pool({ connectionString: process.env.DATABASE_MIGRATION_URL!, max: 1 });
    restaurarPlataforma = await aislarPlatformAdmin(candado, [identidad]);
    await sesiones.registerFixture(SID_ADMIN, { identityId: identidad, displayName: `${MARCA} Administración` });

    // Un organismo del Estado que no declara región (para el 409).
    estadoSinRegion = (
      await migrador.sinTenant<{ id: string }>(
        `INSERT INTO organization (legal_name, kind, region) VALUES ($1, 'estado', NULL) RETURNING id`,
        [`${MARCA} Organismo sin región`],
      )
    ).rows[0]!.id;

    estadoSolo = (
      await migrador.sinTenant<{ id: string }>(
        `INSERT INTO organization (legal_name, kind, region) VALUES ($1, 'estado', $2) RETURNING id`,
        [`${MARCA} Organismo solo`, `${MARCA} Otra región`],
      )
    ).rows[0]!.id;

    estadoMismaRegionOtraEscritura = (
      await migrador.sinTenant<{ id: string }>(
        `INSERT INTO organization (legal_name, kind, region) VALUES ($1, 'estado', $2) RETURNING id`,
        [`${MARCA} Organismo en mayúsculas`, `  ${p.region.toUpperCase()} `],
      )
    ).rows[0]!.id;

    convertida = await crear(
      p.sid.empresa,
      `${MARCA} ${PALABRA_DEL_TITULO} convertida`,
      `Se pierde fruta por ${PALABRA_DE_LA_DESCRIPCION}.`,
    );
    const doc = await enviar(`/needs/${convertida}/documents`, p.sid.empresa, {
      fileName: `${MARCA}-antecedentes.txt`,
      mimeType: "text/plain",
      contentBase64: Buffer.from(DOC_TEXTO, "utf8").toString("base64"),
    });
    expect(doc.status, await doc.clone().text()).toBe(201);
    documento = (await json<{ id: string }>(doc)).id;
    await convertir(p.sid.empresa, convertida);
    borrador = await crear(p.sid.empresa, `${MARCA} ${PALABRA_DEL_TITULO} borrador`, "Texto del borrador.");
    convertidaSinRegion = await crear(p.sid.empresaSinRegion, `${MARCA} convertida sin región`, "Texto.");
    await convertir(p.sid.empresaSinRegion, convertidaSinRegion);
  });

  afterAll(async () => {
    try {
      const nuestras = [...Object.values(p?.org ?? {}), estadoSinRegion, estadoSolo, estadoMismaRegionOtraEscritura].filter((id): id is string =>
        typeof id === "string" && ES_UUID.test(id),
      );
      if (nuestras.length > 0) {
        const lista = nuestras.map((id) => `'${id}'`).join(", ");
        await migrador.sinTenant(
          `LOCK TABLE regional_observation IN ACCESS EXCLUSIVE MODE;
           ALTER TABLE regional_observation NO FORCE ROW LEVEL SECURITY;
           DELETE FROM regional_observation WHERE observer_organization_id IN (${lista});
           ALTER TABLE regional_observation FORCE ROW LEVEL SECURITY;`,
        );
      }
      await p?.limpiar();
      for (const id of [estadoSinRegion, estadoSolo, estadoMismaRegionOtraEscritura]) {
        if (id) {
          await migrador.comoOrg(id, `DELETE FROM audit_event WHERE organization_id = $1`, [id]);
          await migrador.sinTenant(`DELETE FROM organization WHERE id = $1`, [id]);
        }
      }
      if (admin) {
        await migrador.sinTenant(`DELETE FROM vt_session WHERE vt_identity_id = $1`, [admin.identidad]);
      }
    } finally {
      try {
        await restaurarPlataforma?.();
      } finally {
        if (admin) {
          await migrador.sinTenant(`DELETE FROM vt_identity WHERE id = $1`, [admin.identidad]);
          await migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [admin.persona]);
        }
        expect(await restosDeLaPartida(migrador, MARCA), "la limpieza dejó organizaciones o personas").toBe(0);
        const forzada = await migrador.sinTenant<{ f: boolean }>(
          `SELECT relforcerowsecurity AS f FROM pg_class WHERE oid = 'public.regional_observation'::regclass`,
        );
        expect(forzada.rows[0]?.f, "regional_observation tiene que quedar FORZADA").toBe(true);
        await candado?.end();
        await migrador.end();
        await app.close();
        await closePool();
      }
    }
  });

  it("la migración 0112 está aplicada en esta base", async () => {
    const r = await migrador.sinTenant<{ n: string }>(
      `SELECT count(*)::text AS n FROM pg_policy
        WHERE polrelid = 'public.need'::regclass AND polname = 'need_convertida_la_lee_quien_observa_su_region'`,
    );
    expect(r.rows[0]?.n, "la 0112 NO está aplicada: este fichero mide esa política").toBe("1");
  });

  describe("antes de otorgar: nadie observa", () => {
    it("Q0 · el organismo del Estado de la región, sin relación, no lista ni abre la convertida", async () => {
      expect(await listaDeLaPartida(p.sid.organismoDelEstado)).toEqual([]);
      await esElMismo404(`/needs/${convertida}`, p.sid.organismoDelEstado, "sin relación");
    });
  });

  describe("A · administración de la relación", () => {
    it("A1 · sin platform.admin: 403, a otorgar y a revocar, y no se escribe nada", async () => {
      for (const sid of [p.sid.universidad, p.sid.organismoDelEstado, p.sid.operador]) {
        expect((await otorgar(p.org.organismoDelEstado, sid)).status).toBe(403);
        expect((await revocar(p.org.organismoDelEstado, sid)).status).toBe(403);
      }
      expect((await eventos(p.org.organismoDelEstado)).rows).toEqual([]);
    });

    it("A2 · una organización que no existe, o un id que no es uuid: 404 que dice qué hacer", async () => {
      for (const id of [INEXISTENTE, "no-es-un-uuid"]) {
        const res = await otorgar(id);
        expect(res.status, id).toBe(404);
        const cuerpo = await json<ErrorDelApi>(res);
        expect(cuerpo.error.code).toBe("VT_NOT_FOUND");
        expect(cuerpo.error.message).toMatch(/elígela de nuevo/);
        expect((await revocar(id)).status, id).toBe(404);
      }
    });

    it("A3 · sólo un organismo del Estado que declara región: universidad, empresa, operador o sin región → 409", async () => {
      for (const [org, frase] of [
        [p.org.universidad, /Sólo un organismo del Estado/],
        [p.org.empresa, /Sólo un organismo del Estado/],
        [p.org.operador, /Sólo un organismo del Estado/],
        [estadoSinRegion, /no declara región/],
      ] as const) {
        const res = await otorgar(org);
        expect(res.status, org).toBe(409);
        const cuerpo = await json<ErrorDelApi>(res);
        expect(cuerpo.error.code).toBe("VT_CONFLICT");
        expect(cuerpo.error.message).toMatch(frase);
        expect(cuerpo.error.message, "el error no lleva identificadores internos").not.toMatch(ES_UUID);
      }
    });

    it("L1 · leer el estado: sin platform.admin 403; inexistente o no uuid 404; sin relación, current null", async () => {
      for (const sid of [p.sid.universidad, p.sid.organismoDelEstado, p.sid.operador]) {
        expect((await leer(p.org.organismoDelEstado, sid)).status).toBe(403);
      }
      for (const id of [INEXISTENTE, "no-es-un-uuid"]) {
        const res = await leer(id);
        expect(res.status, id).toBe(404);
        expect((await json<ErrorDelApi>(res)).error.message).toMatch(/elígela de nuevo/);
      }
      const res = await leer(p.org.organismoDelEstado);
      expect(res.status, await res.clone().text()).toBe(200);
      expect(await json(res)).toEqual({ current: null, declaredRegion: p.region });
      const sinRegion = await leer(estadoSinRegion);
      expect(await json(sinRegion)).toEqual({ current: null, declaredRegion: null });
      // Leer no escribe: ni relación ni bitácora.
      expect((await eventos(p.org.organismoDelEstado)).rows).toEqual([]);
    });

    it("A4 · otorgar al gobierno regional: 201 con la relación, la región fijada es la que declara", async () => {
      const res = await otorgar(p.org.organismoDelEstado);
      expect(res.status, await res.clone().text()).toBe(201);
      const r = await json<Relacion>(res);
      expect(r.organizationId).toBe(p.org.organismoDelEstado);
      expect(r.region).toBe(p.region);
      expect(r.revokedAt).toBeNull();
      expect(r.regionalObservationId).toMatch(ES_UUID);
      expect(Object.keys(r).sort()).toEqual(["grantedAt", "organizationId", "region", "regionalObservationId", "revokedAt"]);
    });

    it("L2 · leer el estado con la relación vigente: current es la misma que se otorgó", async () => {
      const res = await leer(p.org.organismoDelEstado);
      expect(res.status).toBe(200);
      const estado = await json<{ current: Relacion | null; declaredRegion: string | null }>(res);
      expect(estado.declaredRegion).toBe(p.region);
      expect(estado.current).toMatchObject({ organizationId: p.org.organismoDelEstado, region: p.region, revokedAt: null });
      expect(Object.keys(estado.current!).sort()).toEqual(["grantedAt", "organizationId", "region", "regionalObservationId", "revokedAt"]);
    });

    it("A5 · otorgar otra vez: 409, ya observa", async () => {
      const res = await otorgar(p.org.organismoDelEstado);
      expect(res.status).toBe(409);
      expect((await json<ErrorDelApi>(res)).error.message).toMatch(/ya observa su región/);
    });

    it("U1 · un segundo organismo de la misma región (CORFO, u otra escritura de la región): 409, y no se escribe nada", async () => {
      for (const org of [p.org.otroOrganismoDelEstado, estadoMismaRegionOtraEscritura]) {
        const res = await otorgar(org);
        expect(res.status, org).toBe(409);
        const cuerpo = await json<ErrorDelApi>(res);
        expect(cuerpo.error.code).toBe("VT_CONFLICT");
        expect(cuerpo.error.message).toBe(`Ya hay un organismo que observa ${p.region}: revoca primero esa relación.`);
        expect(await json(await leer(org)), org).toMatchObject({ current: null });
        expect((await eventos(org)).rows, org).toEqual([]);
      }
    });

    it("B1 · la bitácora de la organización afectada tiene UN evento, con sólo identificadores", async () => {
      const filas = (await eventos(p.org.organismoDelEstado)).rows;
      expect(filas).toHaveLength(1);
      const ev = filas[0]!;
      expect(ev.event_type).toBe("RegionalObservationGranted");
      expect(ev.subject_type).toBe("regional_observation");
      expect(ev.actor_identity).toBe(admin.identidad);
      expect(Object.keys(ev.detail).sort()).toEqual(["organizationId", "subjectId"]);
      expect(ev.detail.organizationId).toBe(p.org.organismoDelEstado);
      expect(String(ev.detail.subjectId)).toBe(ev.subject_id);
      expect(JSON.stringify(ev.detail), "la región es texto y no entra en la bitácora").not.toContain(p.region);
    });
  });

  describe("G · el gobierno regional, con la relación vigente", () => {
    it("G1 · lista la convertida de su región como ficha MÍNIMA, y sólo ésa", async () => {
      const filas = await listaDeLaPartida(p.sid.organismoDelEstado);
      expect(filas.map((f) => f.id)).toEqual([convertida]);
      const fila = filas[0]!;
      expect(Object.keys(fila).sort()).toEqual(["id", "observada", "ownedByActiveOrganization", "region", "status", "title"]);
      expect(fila).toMatchObject({
        id: convertida,
        status: "converted",
        region: p.region,
        observada: true,
        ownedByActiveOrganization: false,
      });
    });

    it("G2 · abre la convertida: ficha mínima, sin texto original, descripción, orígenes ni desafío", async () => {
      const res = await pedir(`/needs/${convertida}`, p.sid.organismoDelEstado);
      expect(res.status, await res.clone().text()).toBe(200);
      const ficha = await json<Record<string, unknown>>(res);
      expect(Object.keys(ficha).sort()).toEqual(["id", "observada", "ownedByActiveOrganization", "region", "status", "title"]);
      expect(JSON.stringify(ficha)).not.toContain(PALABRA_DE_LA_DESCRIPCION);
    });

    it("G3 · el borrador y la convertida de una empresa sin región: el mismo 404 que una inexistente", async () => {
      await esElMismo404(`/needs/${borrador}`, p.sid.organismoDelEstado, "borrador");
      await esElMismo404(`/needs/${convertidaSinRegion}`, p.sid.organismoDelEstado, "empresa sin región");
    });

    it("G4 · documentos, descarga e historial de la convertida: 404; sugerencias, 403 o 404", async () => {
      const sid = p.sid.organismoDelEstado;
      expect((await pedir(`/needs/${convertida}/documents`, sid)).status, "documentos").toBe(404);
      expect((await pedir(`/needs/${convertida}/documents/${documento}/content`, sid)).status, "descarga").toBe(404);
      // Las sugerencias las niega antes el permiso del rol (403), sin llegar a la base.
      expect([403, 404], "sugerencias").toContain((await pedir(`/needs/${convertida}/suggestions`, sid)).status);
      expect((await pedir(`/audit/need/${convertida}`, sid)).status, "historial").toBe(404);
    });

    it("G5 · no la escribe: guardar o convertir no la tocan", async () => {
      const sid = p.sid.organismoDelEstado;
      expect([403, 404]).toContain((await enviar(`/needs/${convertida}`, sid, { title: "reescrita" }, "PATCH")).status);
      expect([403, 404]).toContain((await enviar(`/needs/${convertida}/actions/convert`, sid, { title: "x" })).status);
      const sigue = await migrador.comoOrg<{ title: string }>(p.org.empresa, `SELECT title FROM need WHERE id = $1`, [
        convertida,
      ]);
      expect(sigue.rows[0]?.title).toBe(`${MARCA} ${PALABRA_DEL_TITULO} convertida`);
    });

    it("G6 · la exportación y la portabilidad no sacan la necesidad observada", async () => {
      const sid = p.sid.organismoDelEstado;
      for (const ruta of ["/exports/needs.csv", "/mi-organizacion/datos"]) {
        const res = await pedir(ruta, sid);
        expect([200, 403], `${ruta}: ${res.status}`).toContain(res.status);
        const texto = await res.text();
        expect(texto, ruta).not.toContain(convertida);
        expect(texto, ruta).not.toContain(PALABRA_DEL_TITULO);
      }
    });

    it("G7 · no filtra por lo que la ficha no enseña: la búsqueda es sólo por título, y comuna o territorio → 400", async () => {
      const sid = p.sid.organismoDelEstado;
      expect((await listaDeLaPartida(sid, `q=${PALABRA_DEL_TITULO}`)).map((f) => f.id)).toEqual([convertida]);
      expect(await listaDeLaPartida(sid, `q=${PALABRA_DE_LA_DESCRIPCION}`), "la descripción no se busca").toEqual([]);
      for (const consulta of ["communeCut=16101", "territorio=comuna"]) {
        const res = await pedir(`/needs?${consulta}`, sid);
        expect(res.status, consulta).toBe(400);
        expect((await json<ErrorDelApi>(res)).error.message).toMatch(/no se filtra por comuna ni por territorio/);
      }
      // La dueña sí busca en la descripción: la regla es de quien observa.
      const suya = await pedir(`/needs?q=${PALABRA_DE_LA_DESCRIPCION}`, p.sid.empresa);
      expect((await json<Array<{ id: string }>>(suya)).map((f) => f.id)).toContain(convertida);
    });
  });

  describe("Q · quién no observa, con la relación del gobierno regional vigente", () => {
    it("Q1 · CORFO (otro estado de la región, sin relación) y la Secretaría Técnica: 0, y la ficha es el 404", async () => {
      for (const [sid, quien] of [
        [p.sid.otroOrganismoDelEstado, "CORFO"],
        [p.sid.operador, "Secretaría Técnica"],
        [p.sid.otraEmpresa, "otra empresa"],
      ] as const) {
        expect(await listaDeLaPartida(sid), quien).toEqual([]);
        await esElMismo404(`/needs/${convertida}`, sid, quien);
      }
    });

    it("C1 · control: la universidad la sigue leyendo como Need, sin `observada`", async () => {
      const filas = await listaDeLaPartida(p.sid.universidad);
      expect(filas.map((f) => f.id)).toEqual([convertida]);
      expect(filas[0]).not.toHaveProperty("observada");
      expect(filas[0]).toMatchObject({ ownedByActiveOrganization: false });
      expect(filas[0]).toHaveProperty("version");
    });
  });

  describe("T · el tipo de quien observa no cambia (CONTRA O-2)", () => {
    const cambiarTipo = (org: string, kind: string) => enviar(`/admin/organizations/${org}`, SID_ADMIN, { kind }, "PATCH");
    const tipo = async (org: string) =>
      (await migrador.sinTenant<{ kind: string }>(`SELECT kind FROM organization WHERE id = $1`, [org])).rows[0]?.kind;

    it("T1 · con la relación vigente, cambiarle el tipo es 409 que dice qué hacer, y el tipo sigue", async () => {
      expect((await otorgar(estadoSolo)).status).toBe(201);
      const res = await cambiarTipo(estadoSolo, "universidad");
      expect(res.status, await res.clone().text()).toBe(409);
      expect((await json<ErrorDelApi>(res)).error.message).toMatch(/Revoca primero la relación de observación/);
      expect(await tipo(estadoSolo)).toBe("estado");
    });

    it("T2 · revocada, el tipo sí cambia (no tiene membresías ni necesidades)", async () => {
      expect((await revocar(estadoSolo)).status).toBe(200);
      const res = await cambiarTipo(estadoSolo, "universidad");
      expect(res.status, await res.clone().text()).toBe(200);
      expect(await tipo(estadoSolo)).toBe("universidad");
    });
  });

  describe("R · revocar", () => {
    it("R1 · revocar: 200 con revokedAt; desde ahí el gobierno regional no lista ni abre nada", async () => {
      const res = await revocar(p.org.organismoDelEstado);
      expect(res.status, await res.clone().text()).toBe(200);
      const r = await json<Relacion>(res);
      expect(r.revokedAt).not.toBeNull();
      expect(r.region).toBe(p.region);
      expect(await listaDeLaPartida(p.sid.organismoDelEstado)).toEqual([]);
      await esElMismo404(`/needs/${convertida}`, p.sid.organismoDelEstado, "revocada");
    });

    it("L3 · leer el estado tras revocar: current null otra vez", async () => {
      expect(await json(await leer(p.org.organismoDelEstado))).toEqual({ current: null, declaredRegion: p.region });
    });

    it("U2 · revocado el gobierno regional, otro organismo de la región sí se puede marcar (y se revoca para seguir)", async () => {
      const res = await otorgar(p.org.otroOrganismoDelEstado);
      expect(res.status, await res.clone().text()).toBe(201);
      expect((await json<Relacion>(res)).region).toBe(p.region);
      expect((await revocar(p.org.otroOrganismoDelEstado)).status).toBe(200);
    });

    it("R2 · revocar otra vez: 409, no hay nada que revocar", async () => {
      const res = await revocar(p.org.organismoDelEstado);
      expect(res.status).toBe(409);
      expect((await json<ErrorDelApi>(res)).error.message).toMatch(/no hay nada que revocar/);
    });

    it("B2 · la bitácora suma el evento de revocar, sobre la misma relación y con sólo identificadores", async () => {
      const filas = (await eventos(p.org.organismoDelEstado)).rows;
      expect(filas.map((f) => f.event_type)).toEqual(["RegionalObservationGranted", "RegionalObservationRevoked"]);
      expect(filas[1]!.subject_id).toBe(filas[0]!.subject_id);
      expect(Object.keys(filas[1]!.detail).sort()).toEqual(["organizationId", "subjectId"]);
    });

    it("R3 · otorgar de nuevo tras revocar: 201, vuelve a leer; la historia queda (dos relaciones)", async () => {
      expect((await otorgar(p.org.organismoDelEstado)).status).toBe(201);
      expect((await listaDeLaPartida(p.sid.organismoDelEstado)).map((f) => f.id)).toEqual([convertida]);
      const n = await migrador.comoOrg<{ n: string }>(
        p.org.organismoDelEstado,
        `SELECT count(*)::text AS n FROM regional_observation WHERE observer_organization_id = vt_current_org()`,
      );
      expect(n.rows[0]?.n).toBe("2");
    });

    it("U3 · dos otorgamientos simultáneos en la misma región: uno 201 y el otro 409; queda un solo observador", async () => {
      expect((await revocar(p.org.organismoDelEstado)).status).toBe(200);
      const [a, b] = await Promise.all([otorgar(p.org.organismoDelEstado), otorgar(p.org.otroOrganismoDelEstado)]);
      expect([a.status, b.status].sort()).toEqual([201, 409]);
      const estados = await Promise.all(
        [p.org.organismoDelEstado, p.org.otroOrganismoDelEstado].map(async (org) => json<{ current: unknown }>(await leer(org))),
      );
      expect(estados.filter((e) => e.current !== null)).toHaveLength(1);
    });
  });
});
