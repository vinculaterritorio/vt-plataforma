/**
 * #005, US2 — la validación del canal: por HTTP, con PostgreSQL real y con el
 * contexto REAL de cada ruta (specs/005-canal-territorial/contracts/validacion.md).
 *
 * QUÉ SE MIDE
 *
 *  A · La cola (T013, FR-007): la organización con mandato ve en
 *      `GET /canal-territorial/borradores` los borradores del canal de CUALQUIER
 *      organización territorial, con la ficha mínima —título, sector, comuna,
 *      fecha y el deseo como nota— y SIN el contacto. Quien no tiene mandato
 *      recibe 200 con la cola vacía: la lectura no filtra por parámetros lo que
 *      la identidad no puede ver (la ruta de decisión es la que 404).
 *  B · La ficha individual: el `contactEmail` sale AQUÍ y sólo aquí; sin mandato,
 *      para una plataforma o para un id inexistente, el MISMO 404.
 *  C · Los tres actos (T014): `admitir` (defecto `ecosystem`; `public` sólo
 *      explícito; el deseo del gestor queda como nota y no gobierna),
 *      `pedir_antecedentes` (constancia en `audit_event` sin PII y sigue draft),
 *      `archivar` (sale de la cola, aparece en `?estado=archivados`).
 *  D · Los errores del contrato: 404 indistinguible (sin mandato, no del canal,
 *      inexistente, uuid malformado), 409 en doble decisión y sobre lo ya
 *      decidido, 400 con `accion` desconocida o `visibility` inválida.
 *  E · FR-005 (SC-003): al gestor territorial se le niega la conversión SIEMPRE
 *      —aun de lo suyo—, y la cola y el acto le responden como si nada existiera.
 *  F · La conversión por el camino existente (T015): quien tiene el mandato
 *      convierte la admitida; el desafío nace en la ORGANIZACIÓN DE LA NECESIDAD
 *      (0102); a quien no tiene mandato, la admitida ajena es un 404.
 *
 * El corpus es el de db/seed-dev.sql: María (…031) es gestora institucional de
 * UNACH (…001), la organización con mandato sembrado en `canal_validador` (0122,
 * T006); Carla (…033) es gestora regional de la Corporación Territorial de
 * Chillán (…006); Carla tiene además una membresía `gestor_institucional` en
 * UBB (…005, …015) —una universidad SIN mandato, para medir que el rol no basta.
 * La base que lo hace posible es la 0124 (`vt.alcance = canal_validacion` +
 * políticas + disparador), y el alcance lo declara `@vt/auth`.
 *
 * Las rutas del canal no se validan contra el OpenAPI congelado (T029): el
 * contrato VS-01 no las declara y no se toca; la forma se mide aquí, afirmación
 * a afirmación.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { escucharEnLoopback } from "./pruebas/escuchar";
import { validarContraContrato } from "./pruebas/contrato";
import { enOrganizacion } from "./pruebas/en-organizacion";
import {
  CARLA_VT_IDENTITY,
  MARIA_VT_IDENTITY,
  MEMBERSHIP_CARLA_CHILLAN,
  MEMBERSHIP_CARLA_UBB,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  ORG_AGRICOLA_LAS_VEGAS,
  ORG_TERRITORIAL_CHILLAN,
  ORG_UBB,
  ORG_UNACH,
  RODRIGO_VT_IDENTITY,
} from "./mocks/mock-corpus";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

const RUN = `r005v-${Date.now().toString(36)}`;
const CUT_CHILLAN = "16101";
const SECTOR_DEL_CASO = "salud";
const CORREO_DEL_CASO = "gestion@corporacionchillan.cl";
/** La org dueña que el validador debe ver en la ficha individual. */
const NOMBRE_DE_LA_TERRITORIAL = "Corporación Territorial de Chillán";
const UUID_INEXISTENTE = "00500000-0000-4000-8000-00000000f00f";
const UUID_MALFORMADO = "no-es-un-uuid";

const SID_VALIDADOR = "00500000-0000-4000-8000-00000000e001";
const SID_TERRITORIAL = "00500000-0000-4000-8000-00000000e002";
const SID_EMPRESA = "00500000-0000-4000-8000-00000000e003";
const SID_UNIVERSIDAD_SIN_MANDATO = "00500000-0000-4000-8000-00000000e004";

interface Sobre {
  error?: { code?: string; message?: string; details?: Array<Record<string, string>> };
}

interface FilaDeNeed {
  id: string;
  organization_id: string;
  status: string;
  visibility: string;
  desired_visibility: string | null;
}

interface FilaDeAudit {
  event_type: string;
  detail: Record<string, unknown>;
}

describe("#005: validación del canal territorial (HTTP real, PG real)", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: Pool;

  /** Las necesidades creadas por la corrida, con la organización que limpia cada una. */
  const creadas: Array<{ org: string; id: string }> = [];
  /** Los desafíos creados por la conversión del canal (org dueña: la territorial). */
  const desafios: Array<{ org: string; id: string }> = [];

  const pedir = (ruta: string, sid: string | null, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: {
        ...(sid ? { cookie: `vt_sid=${sid}` } : {}),
        "content-type": "application/json",
        ...(init.headers ?? {}),
      },
    });

  const getCola = (sid: string, estado?: string) =>
    pedir(`/canal-territorial/borradores${estado ? `?estado=${estado}` : ""}`, sid);

  const postValidacion = (sid: string, id: string, cuerpo: unknown) =>
    pedir(`/needs/${id}/validacion`, sid, { method: "POST", body: JSON.stringify(cuerpo ?? {}) });

  /** Carla deja un borrador del canal y lo apunta para la limpieza. */
  const crearBorrador = async (nombre: string, extras: Record<string, unknown> = {}): Promise<string> => {
    const res = await pedir("/needs", SID_TERRITORIAL, {
      method: "POST",
      body: JSON.stringify({
        title: `${RUN} ${nombre}`,
        description: `Texto del borrador «${nombre}».`,
        communeCut: CUT_CHILLAN,
        sectorCode: SECTOR_DEL_CASO,
        contactEmail: CORREO_DEL_CASO,
        beneficiaryKind: "personas",
        urgency: "media",
        consent: true,
        ...extras,
      }),
    });
    expect(res.status, `crear el borrador ${nombre}`).toBe(201);
    const { id } = (await res.json()) as { id: string };
    creadas.push({ org: ORG_TERRITORIAL_CHILLAN, id });
    return id;
  };

  const filaEnBase = async (org: string, id: string): Promise<FilaDeNeed | undefined> =>
    (
      await enOrganizacion<FilaDeNeed>(
        migrador,
        org,
        `SELECT id, organization_id, status, visibility, desired_visibility FROM need WHERE id = $1`,
        [id],
      )
    ).rows[0];

  const auditoriaDe = async (org: string, id: string): Promise<FilaDeAudit[]> =>
    (
      await enOrganizacion<FilaDeAudit>(
        migrador,
        org,
        `SELECT event_type, detail FROM audit_event WHERE subject_id = $1 ORDER BY occurred_at ASC, id ASC`,
        [id],
      )
    ).rows;

  /** La misma comparación que `gobierno-regional-observa`: cuerpo ya leído, sin ids ni correlación. */
  const sinCorrelacion = (cuerpo: unknown) =>
    JSON.stringify(cuerpo).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "<id>");

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    migrador = new Pool({ connectionString: URL_MIGRADOR, max: 2 });
    await migrador.query(`DELETE FROM vt_session WHERE id = ANY($1::uuid[])`, [
      [SID_VALIDADOR, SID_TERRITORIAL, SID_EMPRESA, SID_UNIVERSIDAD_SIN_MANDATO],
    ]);

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_VALIDADOR, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
      role: "gestor_institucional",
    });
    await svc.registerFixture(SID_TERRITORIAL, {
      identityId: CARLA_VT_IDENTITY,
      displayName: "Carla Muñoz",
      organizationId: ORG_TERRITORIAL_CHILLAN,
      membershipId: MEMBERSHIP_CARLA_CHILLAN,
      role: "gestor_regional",
    });
    await svc.registerFixture(SID_EMPRESA, {
      identityId: RODRIGO_VT_IDENTITY,
      displayName: "Rodrigo Pérez",
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });
    // UBB es universidad —rol de su tipo— pero SIN mandato: el mandato lo
    // decide canal_validador (0122), no el rol ni el tipo.
    await svc.registerFixture(SID_UNIVERSIDAD_SIN_MANDATO, {
      identityId: CARLA_VT_IDENTITY,
      displayName: "Carla Muñoz",
      organizationId: ORG_UBB,
      membershipId: MEMBERSHIP_CARLA_UBB,
      role: "gestor_institucional",
    });
  });

  afterAll(async () => {
    try {
      // PRIMERO los desafíos: `challenge_need_id_fkey` (0002) no tiene CASCADE
      // y la necesidad no se puede borrar mientras su desafío la referencie.
      for (const { org, id } of desafios) {
        await enOrganizacion(migrador, org, `DELETE FROM audit_event WHERE subject_id = $1`, [id]);
        await enOrganizacion(migrador, org, `DELETE FROM challenge WHERE id = $1`, [id]);
      }
      // Los eventos de validación viven en la bitácora de la DUEÑA (0124); los
      // de creación, en la de quien registró. Append-only para el runtime, no
      // para el migrador: la limpieza de la prueba borra lo que la prueba escribió.
      for (const { org, id } of creadas) {
        await enOrganizacion(migrador, ORG_UNACH, `DELETE FROM audit_event WHERE subject_id = $1`, [id]);
        await enOrganizacion(migrador, org, `DELETE FROM audit_event WHERE subject_id = $1`, [id]);
        await enOrganizacion(migrador, org, `DELETE FROM need_idempotencia WHERE need_id = $1`, [id]);
        await enOrganizacion(migrador, org, `DELETE FROM field_origin WHERE subject_id = $1`, [id]);
        await enOrganizacion(migrador, org, `DELETE FROM need WHERE id = $1`, [id]);
      }
      await migrador.query(`DELETE FROM vt_session WHERE id = ANY($1::uuid[])`, [
        [SID_VALIDADOR, SID_TERRITORIAL, SID_EMPRESA, SID_UNIVERSIDAD_SIN_MANDATO],
      ]);
    } finally {
      await migrador.end();
      await app.close();
      await closePool();
    }
  });

  // ─────────────────────────────────────────── A · la cola (T013)
  describe("A · la cola de quien valida (FR-007)", () => {
    let borrador: string;

    beforeAll(async () => {
      borrador = await crearBorrador("cola", { desiredVisibility: "public" });
    });

    it("A1 · el mandato ve el borrador de CUALQUIER organización territorial, con la ficha mínima y sin el contacto", async () => {
      const res = await getCola(SID_VALIDADOR);
      expect(res.status).toBe(200);
      const cuerpo = (await res.json()) as {
        items: Array<Record<string, unknown>>;
        total: number;
      };
      expect(cuerpo.total).toBeGreaterThanOrEqual(1);
      const item = cuerpo.items.find((f) => f.id === borrador);
      expect(item, "el borrador del canal está en la cola del validador").toBeDefined();
      // Ficha mínima del contrato: título, sector, comuna, fecha y el deseo
      // como nota. NADA más — y en particular NUNCA el contacto ni el texto.
      expect(Object.keys(item!).sort()).toEqual(
        ["communeCut", "communeName", "createdAt", "desiredVisibility", "id", "sectorCode", "title"].sort(),
      );
      expect(item!.title).toBe(`${RUN} cola`);
      expect(item!.sectorCode).toBe(SECTOR_DEL_CASO);
      expect(item!.communeCut).toBe(CUT_CHILLAN);
      expect(item!.communeName).toBe("Chillán");
      expect(item!.desiredVisibility, "el deseo del gestor viaja como nota").toBe("public");
      expect(item!).not.toHaveProperty("contactEmail");
      expect(item!).not.toHaveProperty("description");
    });

    it("A2 · sin mandato la cola responde 200 vacía: Carla, la empresa y una universidad sin mandato", async () => {
      for (const [quien, sid] of [
        ["la gestora territorial dueña", SID_TERRITORIAL],
        ["la empresa", SID_EMPRESA],
        ["la universidad sin mandato", SID_UNIVERSIDAD_SIN_MANDATO],
      ] as const) {
        const res = await getCola(sid);
        expect(res.status, quien).toBe(200);
        const cuerpo = (await res.json()) as { items: unknown[]; total: number };
        expect(cuerpo.items, quien).toEqual([]);
        expect(cuerpo.total, quien).toBe(0);
      }
    });

    it("A3 · la cola archivados empieza vacía y un estado desconocido es 400, no una cola vacía", async () => {
      const archivados = await getCola(SID_VALIDADOR, "archivados");
      expect(archivados.status).toBe(200);
      expect(((await archivados.json()) as { items: unknown[] }).items).toEqual([]);

      const res = await getCola(SID_VALIDADOR, "colombiana");
      expect(res.status).toBe(400);
      const cuerpo = (await res.json()) as Sobre;
      expect(cuerpo.error?.code).toBe("VT_VALIDATION_FAILED");
      expect(cuerpo.error?.details?.[0]?.field).toBe("estado");
    });
  });

  // ─────────────────────────────────────────── B · la ficha individual
  describe("B · la ficha individual: el contacto sólo aquí", () => {
    let borrador: string;
    let plataforma: string;

    beforeAll(async () => {
      borrador = await crearBorrador("ficha");
      const res = await pedir("/needs", SID_EMPRESA, {
        method: "POST",
        body: JSON.stringify({ communeCut: "16301", sectorCode: "salud", title: `${RUN} plataforma de la empresa`, description: "texto de plataforma" }),
      });
      expect(res.status).toBe(201);
      plataforma = ((await res.json()) as { id: string }).id;
      creadas.push({ org: ORG_AGRICOLA_LAS_VEGAS, id: plataforma });
    });

    it("B1 · quien valida lee la ficha completa: texto, estado, dueña y contacto", async () => {
      const res = await pedir(`/canal-territorial/borradores/${borrador}`, SID_VALIDADOR);
      expect(res.status).toBe(200);
      const cuerpo = (await res.json()) as Record<string, unknown>;
      expect(cuerpo.contactEmail, "el contacto sale en la ficha individual de quien valida").toBe(CORREO_DEL_CASO);
      expect(cuerpo.description).toBe("Texto del borrador «ficha».");
      expect(cuerpo.status).toBe("draft");
      expect(cuerpo.organizationName).toBe(NOMBRE_DE_LA_TERRITORIAL);
      expect(cuerpo.desiredVisibility).toBeNull();
    });

    it("B2 · sin mandato la ficha es el MISMO 404 que una inexistente (FR-010)", async () => {
      const res = await pedir(`/canal-territorial/borradores/${borrador}`, SID_TERRITORIAL);
      expect(res.status).toBe(404);
      const cuerpo = (await res.json()) as Sobre;
      expect(cuerpo.error?.code).toBe("VT_NOT_FOUND");
      const inexistente = await pedir(`/canal-territorial/borradores/${UUID_INEXISTENTE}`, SID_TERRITORIAL);
      expect(inexistente.status).toBe(404);
      expect(sinCorrelacion(cuerpo)).toBe(sinCorrelacion(await inexistente.json()));
    });

    it("B3 · para el mandato, una plataforma ajena y un uuid malformado son el mismo 404", async () => {
      const res = await pedir(`/canal-territorial/borradores/${plataforma}`, SID_VALIDADOR);
      expect(res.status).toBe(404);
      const cuerpo = await res.json();
      const inexistente = await pedir(`/canal-territorial/borradores/${UUID_INEXISTENTE}`, SID_VALIDADOR);
      expect(inexistente.status).toBe(404);
      expect(sinCorrelacion(cuerpo)).toBe(sinCorrelacion(await inexistente.json()));
      const malformado = await pedir(`/canal-territorial/borradores/${UUID_MALFORMADO}`, SID_VALIDADOR);
      expect(malformado.status).toBe(404);
      expect(sinCorrelacion(cuerpo)).toBe(sinCorrelacion(await malformado.json()));
    });
  });

  // ─────────────────────────────────────────── C · admitir
  describe("C · admitir: el defecto es ecosistema y el deseo no gobierna (FR-003, FR-007, Q2=A)", () => {
    /** El borrador admitido en C1, para el C4 sin índices frágiles. */
    let admitidoConDefecto: string;

    it("C1 · sin visibility, el borrador admite a structured con visibilidad ecosystem aunque el deseo sea public", async () => {
      const id = await crearBorrador("admitir-defecto", { desiredVisibility: "public" });
      admitidoConDefecto = id;
      const res = await postValidacion(SID_VALIDADOR, id, { accion: "admitir" });
      expect(res.status).toBe(200);
      const cuerpo = (await res.json()) as { status: string; visibility: string; desiredVisibility: string };
      expect(cuerpo.status).toBe("structured");
      expect(cuerpo.visibility, "el defecto es el ecosistema que ya existe").toBe("ecosystem");
      expect(cuerpo.desiredVisibility, "el deseo queda como nota").toBe("public");

      const fila = await filaEnBase(ORG_TERRITORIAL_CHILLAN, id);
      expect(fila!.status).toBe("structured");
      expect(fila!.visibility).toBe("ecosystem");
      expect(fila!.desired_visibility).toBe("public");
    });

    it("C2 · public y private sólo explícitos", async () => {
      const publica = await crearBorrador("admitir-public", { desiredVisibility: "ecosystem" });
      const r1 = await postValidacion(SID_VALIDADOR, publica, { accion: "admitir", visibility: "public" });
      expect(r1.status).toBe(200);
      expect(((await r1.json()) as { visibility: string }).visibility).toBe("public");

      const privada = await crearBorrador("admitir-private");
      const r2 = await postValidacion(SID_VALIDADOR, privada, { accion: "admitir", visibility: "private" });
      expect(r2.status).toBe(200);
      expect(((await r2.json()) as { visibility: string }).visibility).toBe("private");
    });

    it("C3 · una visibilidad que no existe es 400 y no mueve nada", async () => {
      const id = await crearBorrador("admitir-visibilidad-mala");
      const res = await postValidacion(SID_VALIDADOR, id, { accion: "admitir", visibility: "comuna" });
      expect(res.status).toBe(400);
      const cuerpo = (await res.json()) as Sobre;
      expect(cuerpo.error?.code).toBe("VT_VALIDATION_FAILED");
      expect(cuerpo.error?.details?.[0]?.field).toBe("visibility");
      expect((await filaEnBase(ORG_TERRITORIAL_CHILLAN, id))!.status, "no se guardó nada").toBe("draft");
    });

    it("C4 · el admitido deja la cola de pendientes y la ficha individual lo sigue sirviendo", async () => {
      const cola = (await (await getCola(SID_VALIDADOR)).json()) as { items: Array<{ id: string }> };
      expect(cola.items.some((f) => f.id === admitidoConDefecto)).toBe(false);
      const ficha = await pedir(`/canal-territorial/borradores/${admitidoConDefecto}`, SID_VALIDADOR);
      expect(ficha.status).toBe(200);
      expect(((await ficha.json()) as { status: string }).status).toBe("structured");
    });
  });

  // ─────────────────────────────────────────── D · pedir antecedentes
  describe("D · pedir_antecedentes: constancia sin PII y el borrador sigue draft", () => {
    /** El borrador del D1, para el D2 sin índices frágiles. */
    let conAntecedentes: string;

    it("D1 · deja el evento propio en la bitácora del validador, sin la nota, y no transita", async () => {
      const id = await crearBorrador("antecedentes");
      conAntecedentes = id;
      const nota = "Se pidió acta de la reunión de vecinos";
      const res = await postValidacion(SID_VALIDADOR, id, { accion: "pedir_antecedentes", nota });
      expect(res.status).toBe(200);
      const cuerpo = (await res.json()) as { status: string };
      expect(cuerpo.status).toBe("draft");

      const fila = await filaEnBase(ORG_TERRITORIAL_CHILLAN, id);
      expect(fila!.status, "sin transición: el borrador sigue draft").toBe("draft");

      // La constancia cae en el historial de la DUEÑA (0124): el disparador
      // audit_event_sujeto_need_valido lo exige, y ella es quien lee qué pasó
      // con su borrador. Quien validó lo dice reviewerOrganizationId.
      const eventos = await auditoriaDe(ORG_TERRITORIAL_CHILLAN, id);
      const elPedido = eventos.find((e) => e.event_type === "NeedInfoRequested");
      expect(elPedido, "la constancia es un evento propio en el historial de la dueña").toBeDefined();
      expect(elPedido!.detail).toEqual({
        subjectId: id,
        status: "draft",
        reviewerOrganizationId: ORG_UNACH,
      });
      // La nota de texto libre jamás a la bitácora (data/privacidad.md §2.2).
      expect(JSON.stringify(elPedido!.detail)).not.toContain("acta");
      expect(JSON.stringify(elPedido!.detail)).not.toContain(nota.slice(0, 10));
    });

    it("D2 · el borrador sigue en la cola de pendientes", async () => {
      const id = conAntecedentes;
      const cola = (await (await getCola(SID_VALIDADOR)).json()) as { items: Array<{ id: string }> };
      expect(cola.items.some((f) => f.id === id)).toBe(true);
    });
  });

  // ─────────────────────────────────────────── E · archivar
  describe("E · archivar: sale de la cola y entra a los archivados", () => {
    /** El borrador archivado en E1, para el E2. */
    let archivadoEnE1: string;

    it("E1 · archiva el borrador: 200, archived en base, fuera de draft y dentro de archivados", async () => {
      const id = await crearBorrador("archivar");
      archivadoEnE1 = id;
      const res = await postValidacion(SID_VALIDADOR, id, { accion: "archivar" });
      expect(res.status).toBe(200);
      expect(((await res.json()) as { status: string }).status).toBe("archived");
      expect((await filaEnBase(ORG_TERRITORIAL_CHILLAN, id))!.status).toBe("archived");

      const draft = (await (await getCola(SID_VALIDADOR)).json()) as { items: Array<{ id: string }> };
      expect(draft.items.some((f) => f.id === id)).toBe(false);
      const archivados = (await (await getCola(SID_VALIDADOR, "archivados")).json()) as {
        items: Array<{ id: string }>;
        total: number;
      };
      expect(archivados.items.some((f) => f.id === id)).toBe(true);
      expect(archivados.total).toBeGreaterThanOrEqual(1);
    });

    it("E2 · archivar de nuevo sobre el archivado es 409, no 200", async () => {
      const id = archivadoEnE1;
      const res = await postValidacion(SID_VALIDADOR, id, { accion: "archivar" });
      expect(res.status).toBe(409);
      const cuerpo = (await res.json()) as Sobre;
      expect(cuerpo.error?.code).toBe("VT_CONFLICT");
      expect(cuerpo.error?.details?.[0]?.reason).toBe("not_draft");
    });
  });

  // ─────────────────────────────────────────── F · errores del contrato
  describe("F · 404 indistinguible, 409 en doble decisión, 400 en acto desconocido", () => {
    let ajena: string;
    let plataforma: string;

    beforeAll(async () => {
      ajena = await crearBorrador("indistinguible");
      const res = await pedir("/needs", SID_EMPRESA, {
        method: "POST",
        body: JSON.stringify({ communeCut: "16301", sectorCode: "salud", title: `${RUN} plataforma indistinguible`, description: "texto" }),
      });
      expect(res.status).toBe(201);
      plataforma = ((await res.json()) as { id: string }).id;
      creadas.push({ org: ORG_AGRICOLA_LAS_VEGAS, id: plataforma });
    });

    it("F1 · para quien no tiene mandato, el acto sobre un borrador real es el MISMO 404 que el de una inexistente", async () => {
      const res = await postValidacion(SID_TERRITORIAL, ajena, { accion: "admitir" });
      expect(res.status).toBe(404);
      const cuerpo = (await res.json()) as Sobre;
      expect(cuerpo.error?.code).toBe("VT_NOT_FOUND");
      const inexistente = await postValidacion(SID_TERRITORIAL, UUID_INEXISTENTE, { accion: "admitir" });
      expect(inexistente.status).toBe(404);
      expect(sinCorrelacion(cuerpo)).toBe(sinCorrelacion(await inexistente.json()));
    });

    it("F2 · para el mandato, una plataforma ajena y un inexistente dan el mismo 404", async () => {
      const res = await postValidacion(SID_VALIDADOR, plataforma, { accion: "admitir" });
      expect(res.status).toBe(404);
      const cuerpo = await res.json();
      const inexistente = await postValidacion(SID_VALIDADOR, UUID_INEXISTENTE, { accion: "admitir" });
      expect(inexistente.status).toBe(404);
      expect(sinCorrelacion(cuerpo)).toBe(sinCorrelacion(await inexistente.json()));
      // Y es el mismo 404 que da la ficha de cualquiera de las dos (B3).
      const malformado = await postValidacion(SID_VALIDADOR, UUID_MALFORMADO, { accion: "admitir" });
      expect(malformado.status).toBe(404);
      expect(sinCorrelacion(cuerpo)).toBe(sinCorrelacion(await malformado.json()));
    });

    it("F3 · el 404 del acto es el mismo que el 404 de la ficha pública de una inexistente", async () => {
      const res = await postValidacion(SID_VALIDADOR, UUID_INEXISTENTE, { accion: "archivar" });
      const publica = await pedir(`/needs/${UUID_INEXISTENTE}`, SID_VALIDADOR);
      expect(res.status).toBe(404);
      expect(publica.status).toBe(404);
      const cuerpoDelActo = await res.json();
      const cuerpoPublico = await publica.json();
      expect(sinCorrelacion(cuerpoDelActo)).toBe(sinCorrelacion(cuerpoPublico));
      validarContraContrato("get", "/needs/{id}", 404, cuerpoPublico);
    });

    it("F4 · doble decisión: la segunda admisión del mismo borrador es 409", async () => {
      const id = await crearBorrador("doble-decision");
      const primera = await postValidacion(SID_VALIDADOR, id, { accion: "admitir" });
      expect(primera.status).toBe(200);
      const segunda = await postValidacion(SID_VALIDADOR, id, { accion: "admitir" });
      expect(segunda.status).toBe(409);
      const cuerpo = (await segunda.json()) as Sobre;
      expect(cuerpo.error?.code).toBe("VT_CONFLICT");
      expect(cuerpo.error?.details?.[0]?.reason).toBe("not_draft");
    });

    it("F5 · actuar sobre lo ya decidido es 409: pedir antecedentes al admitido, admitir al archivado", async () => {
      const admitido = await crearBorrador("ya-admitido");
      expect((await postValidacion(SID_VALIDADOR, admitido, { accion: "admitir" })).status).toBe(200);
      const pedir = await postValidacion(SID_VALIDADOR, admitido, { accion: "pedir_antecedentes" });
      expect(pedir.status).toBe(409);

      const archivado = await crearBorrador("ya-archivado");
      expect((await postValidacion(SID_VALIDADOR, archivado, { accion: "archivar" })).status).toBe(200);
      const admitir = await postValidacion(SID_VALIDADOR, archivado, { accion: "admitir" });
      expect(admitir.status).toBe(409);
    });

    it("F6 · accion desconocida es 400 y nombra el campo; sin sesión es 401", async () => {
      const id = await crearBorrador("acto-desconocido");
      const res = await postValidacion(SID_VALIDADOR, id, { accion: "publicar" });
      expect(res.status).toBe(400);
      const cuerpo = (await res.json()) as Sobre;
      expect(cuerpo.error?.code).toBe("VT_VALIDATION_FAILED");
      expect(cuerpo.error?.details?.[0]?.field).toBe("accion");
      expect((await filaEnBase(ORG_TERRITORIAL_CHILLAN, id))!.status).toBe("draft");

      const sinSesion = await postValidacion(null as unknown as string, id, { accion: "admitir" });
      expect(sinSesion.status).toBe(401);
      expect(((await sinSesion.json()) as Sobre).error?.code).toBe("VT_AUTH_REQUIRED");
    });
  });

  // ─────────────────────────────────────────── G · FR-005 y la conversión (T015)
  describe("G · FR-005: al gestor se le niega siempre; la conversión la abre el mandato", () => {
    it("G1 · el gestor territorial no convierte NI LO SUYO: 403 (SC-003)", async () => {
      const id = await crearBorrador("del-gestor");
      const res = await pedir(`/needs/${id}/actions/convert`, SID_TERRITORIAL, {
        method: "POST",
        body: JSON.stringify({ title: `${RUN} conversión del gestor` }),
      });
      expect(res.status).toBe(403);
      const cuerpo = (await res.json()) as Sobre;
      validarContraContrato("post", "/needs/{id}/actions/convert", 403, cuerpo);
      expect(cuerpo.error?.code).toBe("VT_AUTH_FORBIDDEN");
      expect((await filaEnBase(ORG_TERRITORIAL_CHILLAN, id))!.status).toBe("draft");
    });

    it("G2 · el mandato convierte la admitida: 201 y el desafío nace en la organización de la necesidad", async () => {
      const id = await crearBorrador("a-convertir", { desiredVisibility: "public" });
      expect((await postValidacion(SID_VALIDADOR, id, { accion: "admitir", visibility: "public" })).status).toBe(200);

      const res = await pedir(`/needs/${id}/actions/convert`, SID_VALIDADOR, {
        method: "POST",
        body: JSON.stringify({ title: `${RUN} desafío del canal` }),
      });
      expect(res.status).toBe(201);
      const cuerpo = (await res.json()) as { id: string; needId: string; status: string };
      validarContraContrato("post", "/needs/{id}/actions/convert", 201, cuerpo);
      desafios.push({ org: ORG_TERRITORIAL_CHILLAN, id: cuerpo.id });
      expect(cuerpo.needId).toBe(id);

      // La 0102 manda: el desafío es de la organización de la necesidad (la
      // territorial), no de quien convierte. Quien convierte queda en created_by.
      const desafio = (
        await enOrganizacion<{ organization_id: string; created_by: string; visibility: string }>(
          migrador,
          ORG_TERRITORIAL_CHILLAN,
          `SELECT organization_id, created_by, visibility FROM challenge WHERE id = $1`,
          [cuerpo.id],
        )
      ).rows[0];
      expect(desafio!.organization_id).toBe(ORG_TERRITORIAL_CHILLAN);
      expect(desafio!.created_by).toBe(MARIA_VT_IDENTITY);
      expect((await filaEnBase(ORG_TERRITORIAL_CHILLAN, id))!.status).toBe("converted");
    });

    it("G3 · el mandato no convierte el borrador ajeno sin admitir: 409", async () => {
      const id = await crearBorrador("sin-admitir");
      const res = await pedir(`/needs/${id}/actions/convert`, SID_VALIDADOR, {
        method: "POST",
        body: JSON.stringify({}),
      });
      expect(res.status).toBe(409);
      expect(((await res.json()) as Sobre).error?.code).toBe("VT_CONFLICT");
    });

    it("G4 · sin mandato, la admitida ajena es indistinguible de una inexistente: 404", async () => {
      const id = await crearBorrador("admitida-ajena");
      expect((await postValidacion(SID_VALIDADOR, id, { accion: "admitir" })).status).toBe(200);

      const deOtraUniversidad = await pedir(`/needs/${id}/actions/convert`, SID_UNIVERSIDAD_SIN_MANDATO, {
        method: "POST",
        body: JSON.stringify({}),
      });
      expect(deOtraUniversidad.status).toBe(404);
      const cuerpo = await deOtraUniversidad.json();
      validarContraContrato("post", "/needs/{id}/actions/convert", 404, cuerpo);

      const deLaEmpresa = await pedir(`/needs/${id}/actions/convert`, SID_EMPRESA, {
        method: "POST",
        body: JSON.stringify({}),
      });
      expect(deLaEmpresa.status).toBe(404);
      expect(sinCorrelacion(cuerpo)).toBe(sinCorrelacion(await deLaEmpresa.json()));

      const inexistente = await pedir(`/needs/${UUID_INEXISTENTE}/actions/convert`, SID_UNIVERSIDAD_SIN_MANDATO, {
        method: "POST",
        body: JSON.stringify({}),
      });
      expect(inexistente.status).toBe(404);
      expect(sinCorrelacion(cuerpo)).toBe(sinCorrelacion(await inexistente.json()));
      expect((await filaEnBase(ORG_TERRITORIAL_CHILLAN, id))!.status).toBe("structured");
    });

    it("G5 · el mandato no convierte la de plataforma ajena: 404", async () => {
      const res = await pedir("/needs", SID_EMPRESA, {
        method: "POST",
        body: JSON.stringify({ communeCut: "16301", sectorCode: "salud", title: `${RUN} plataforma no convertible`, description: "texto" }),
      });
      expect(res.status).toBe(201);
      const plataforma = ((await res.json()) as { id: string }).id;
      creadas.push({ org: ORG_AGRICOLA_LAS_VEGAS, id: plataforma });

      const convertir = await pedir(`/needs/${plataforma}/actions/convert`, SID_VALIDADOR, {
        method: "POST",
        body: JSON.stringify({}),
      });
      expect(convertir.status).toBe(404);
    });
  });
});
