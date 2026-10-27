/**
 * #005, US3 — las candidatas a fusionar: por HTTP, con PostgreSQL real y con
 * el contexto REAL de cada ruta (specs/005-canal-territorial/contracts/candidatas.md).
 *
 * QUÉ SE MIDE
 *
 *  A · La cola con contexto (T024): la fila cruda (columnas del formulario),
 *      el borrador existente (`candidataDe`: título, sector, comuna, fecha) y
 *      el lote del que vino (id/fecha/ensayo). Sólo para quien tiene mandato.
 *  B · `fusionar`: la candidata queda `fusionada` vinculada a `candidata_de` —
 *      NADA se copia ni se borra: el borrador existente sigue intacto y sale
 *      de la cola de pendientes; y el camino ordinario del borrador sigue
 *      abierto (quien valida lo admite después, igual que con cualquier
 *      borrador del canal).
 *  C · `descartar`: queda `descartada` y sale de la cola.
 *  D · Los errores del contrato: 409 en doble resolución (la carrera la mide
 *      el candado de la fila), 404 indistinguible —sin mandato, inexistente,
 *      uuid malformado, misma respuesta byte a byte—, 401 sin sesión y 400
 *      con `resolucion` desconocida que no mueve nada.
 *
 * El corpus es el de db/seed-dev.sql: María (…031) es gestora institucional de
 * UNACH (…001), la organización con mandato; Carla (…033) es gestora regional
 * de la Corporación Territorial de Chillán (…006, comuna 16101). Las
 * candidatas nacen de la carga (T020/0125) y su resolución se cierra en la
 * base (0126: la fila no se reescribe, una sola resolución, firma de la
 * sesión — medido en db/tests/canal-carga.sql).
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { escucharEnLoopback } from "./pruebas/escuchar";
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

const RUN = `r005k-${Date.now().toString(36)}`;
const CUT_CHILLAN = "16101";
const CABECERA = "communeCut;sectorCode;title;description;contactEmail;consent;beneficiaryKind;urgency";
const CORREO = "gestion@corporacionchillan.cl";
const UUID_INEXISTENTE = "00500000-0000-4000-8000-00000000f00f";
const UUID_MALFORMADO = "no-es-un-uuid";

const SID_VALIDADOR = "00500000-0000-4000-8000-00000000e009";
const SID_TERRITORIAL = "00500000-0000-4000-8000-00000000e00a";
const SID_EMPRESA = "00500000-0000-4000-8000-00000000e00b";
const SID_UNIVERSIDAD_SIN_MANDATO = "00500000-0000-4000-8000-00000000e00c";

interface Sobre {
  error?: { code?: string; message?: string; details?: Array<Record<string, string>> };
}

interface BorradorEnLaCandidata {
  id: string;
  title: string;
  sectorCode: string | null;
  communeCut: string | null;
  communeName: string | null;
  createdAt: string;
}

interface Candidata {
  id: string;
  nroFila: number;
  columnas: Record<string, unknown>;
  candidataDe: BorradorEnLaCandidata | null;
  lote: { importId: string; createdAt: string; ensayo: boolean };
}

/** Una sentencia como la organización del mandato, CON el alcance del canal
 *  puesto (la RLS de canal_carga_fila lo exige para leer/limpiar las filas). */
async function enElCanal<T extends Record<string, unknown> = Record<string, unknown>>(
  pool: Pool,
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  const cliente = await pool.connect();
  try {
    await cliente.query("BEGIN");
    await cliente.query("SELECT set_config('vt.organization_id', $1, true)", [ORG_UNACH]);
    await cliente.query("SELECT set_config('vt.alcance', 'canal_validacion', true)");
    await cliente.query("SELECT set_config('vt.identity_id', $1, true)", [MARIA_VT_IDENTITY]);
    const resultado = await cliente.query<T>(sql, params);
    await cliente.query("COMMIT");
    return resultado.rows;
  } catch (error) {
    await cliente.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    cliente.release();
  }
}

describe("#005: candidatas a fusionar del canal (HTTP real, PG real)", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: Pool;

  /** Los ids que la corrida crea en `need` (org dueña: la territorial). */
  const creadas: string[] = [];
  /** Los importId que la corrida crea (para limpiar lote y filas). */
  const lotes: string[] = [];

  /** El borrador de Carla contra el que chocan las filas repetidas. */
  let borradorExistente: string;
  /** El importId de la primera carga aplicada (contexto del lote). */
  let importIdDeLaCarga: string;

  const pedir = (ruta: string, sid: string | null, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: {
        ...(sid ? { cookie: `vt_sid=${sid}` } : {}),
        "content-type": "application/json",
        ...(init.headers ?? {}),
      },
    });

  const getCandidatas = (sid: string) => pedir("/canal-territorial/candidatas", sid);

  const postResolucion = (sid: string, id: string, resolucion: string) =>
    pedir(`/canal-territorial/candidatas/${id}`, sid, {
      method: "POST",
      body: JSON.stringify({ resolucion }),
    });

  /** Una fila de salud de Chillán: choca con el borrador existente → candidata. */
  const csvDeUnaCandidata = () =>
    [
      CABECERA,
      `16101;salud;${RUN} Repetida;La misma comuna y sector que el borrador existente;${CORREO};true;personas;media`,
    ].join("\n");

  /** Carga aplicada de una fila repetida: devuelve la candidata pendiente.
   *  Antes deja un borrador en salud: tras B3 el de la cola ya no está en
   *  borrador, y sin un borrador la fila nacería como necesidad nueva. */
  const crearCandidata = async (): Promise<Candidata> => {
    const alta = await pedir("/needs", SID_TERRITORIAL, {
      method: "POST",
      body: JSON.stringify({
        title: `${RUN} borrador para chocar`,
        description: "Borrador que la fila repetida no debe duplicar.",
        communeCut: CUT_CHILLAN,
        sectorCode: "salud",
        contactEmail: CORREO,
        beneficiaryKind: "personas",
        urgency: "media",
        consent: true,
      }),
    });
    expect(alta.status, "dejar un borrador en salud antes de la fila repetida").toBe(201);
    creadas.push(((await alta.json()) as { id: string }).id);
    const res = await pedir("/canal-territorial/imports?aplicar=1", SID_VALIDADOR, {
      method: "POST",
      body: JSON.stringify({ csv: csvDeUnaCandidata() }),
    });
    expect(res.status, "cargar una fila repetida").toBe(200);
    lotes.push(((await res.json()) as { importId: string }).importId);
    const lista = (await (await getCandidatas(SID_VALIDADOR)).json()) as {
      items: Candidata[];
      total: number;
    };
    expect(lista.total, "hay una candidata pendiente").toBeGreaterThanOrEqual(1);
    return lista.items[lista.items.length - 1]!;
  };

  const filaDeNeed = async (id: string): Promise<Record<string, unknown> | undefined> =>
    (
      await enOrganizacion(
        migrador,
        ORG_TERRITORIAL_CHILLAN,
        `SELECT id, organization_id, status, visibility, title, description, original_text, sector_code, commune_cut
           FROM need WHERE id = $1`,
        [id],
      )
    ).rows[0];

  /** La misma comparación que `validacion-del-canal`: sin ids ni correlación. */
  const sinCorrelacion = (cuerpo: unknown) =>
    JSON.stringify(cuerpo).replace(/"correlationId":"[^"]*"/, '"correlationId":"<id>"');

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
    await svc.registerFixture(SID_UNIVERSIDAD_SIN_MANDATO, {
      identityId: CARLA_VT_IDENTITY,
      displayName: "Carla Muñoz",
      organizationId: ORG_UBB,
      membershipId: MEMBERSHIP_CARLA_UBB,
      role: "gestor_institucional",
    });

    // El borrador del canal contra el que chocan las filas: lo deja Carla por
    // el formulario (origin canal_formulario), comuna 16101 + sector salud.
    const res = await pedir("/needs", SID_TERRITORIAL, {
      method: "POST",
      body: JSON.stringify({
        title: `${RUN} borrador previo de la cola`,
        description: "El borrador que ya está antes de la carga.",
        communeCut: CUT_CHILLAN,
        sectorCode: "salud",
        contactEmail: CORREO,
        beneficiaryKind: "personas",
        urgency: "media",
        consent: true,
      }),
    });
    expect(res.status, "crear el borrador previo").toBe(201);
    borradorExistente = ((await res.json()) as { id: string }).id;
    creadas.push(borradorExistente);

    // La primera carga: tres filas (válida / comuna inventada / repetida).
    const carga = await pedir("/canal-territorial/imports?aplicar=1", SID_VALIDADOR, {
      method: "POST",
      body: JSON.stringify({
        csv: [
          CABECERA,
          `16101;educacion;${RUN} Talleres;Falta de capacitación técnica;${CORREO};true;personas;media`,
          `99999;salud;${RUN} Inventada;Una comuna que no existe;${CORREO};true;personas;media`,
          `16101;salud;${RUN} Atención rural;La misma comuna y sector que el borrador;${CORREO};true;personas;media`,
        ].join("\n"),
      }),
    });
    expect(carga.status).toBe(200);
    importIdDeLaCarga = ((await carga.json()) as { importId: string }).importId;
    lotes.push(importIdDeLaCarga);
    const informe = (await (
      await pedir(`/canal-territorial/imports/${importIdDeLaCarga}`, SID_VALIDADOR)
    ).json()) as { items: Array<{ resultado: string; needId: string | null }> };
    creadas.push(informe.items.find((i) => i.resultado === "creada")!.needId!);
  });

  afterAll(async () => {
    try {
      // PRIMERO los lotes: canal_carga_fila referencia need (candidata_de) y
      // canal_carga referencia vt_identity/organization.
      for (const importId of lotes) {
        await enElCanal(migrador, `DELETE FROM canal_carga_fila WHERE carga_id = $1`, [importId]);
        await enElCanal(migrador, `DELETE FROM canal_carga WHERE id = $1`, [importId]);
      }
      // Los eventos del canal caen en la bitácora de la DUEÑA (0124/0125).
      for (const id of creadas) {
        await enOrganizacion(migrador, ORG_TERRITORIAL_CHILLAN, `DELETE FROM audit_event WHERE subject_id = $1`, [id]);
        await enOrganizacion(migrador, ORG_UNACH, `DELETE FROM audit_event WHERE subject_id = $1`, [id]);
        await enOrganizacion(migrador, ORG_TERRITORIAL_CHILLAN, `DELETE FROM field_origin WHERE subject_id = $1`, [id]);
        await enOrganizacion(migrador, ORG_TERRITORIAL_CHILLAN, `DELETE FROM need_idempotencia WHERE need_id = $1`, [id]);
        await enOrganizacion(migrador, ORG_TERRITORIAL_CHILLAN, `DELETE FROM need WHERE id = $1`, [id]);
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

  // ─────────────────────────────────────────── A · la cola con contexto
  describe("A · GET /canal-territorial/candidatas: la fila cruda junto al borrador y al lote", () => {
    it("A1 · el mandato ve la candidata con su contexto completo", async () => {
      const res = await getCandidatas(SID_VALIDADOR);
      expect(res.status).toBe(200);
      const lista = (await res.json()) as { items: Candidata[]; total: number };

      const candidata = lista.items.find((i) => i.nroFila === 3);
      expect(candidata, "la fila repetida de la primera carga está pendiente").toBeDefined();
      expect(candidata!.id).toMatch(/^[0-9a-f-]{36}$/);
      // La fila cruda: las columnas del formulario, tal cual venían.
      expect(candidata!.columnas.communeCut).toBe(CUT_CHILLAN);
      expect(candidata!.columnas.sectorCode).toBe("salud");
      expect(candidata!.columnas.title).toBe(`${RUN} Atención rural`);
      expect(candidata!.columnas.consent).toBe("true");
      // El borrador existente con el que chocó.
      expect(candidata!.candidataDe).not.toBeNull();
      expect(candidata!.candidataDe!.id).toBe(borradorExistente);
      expect(candidata!.candidataDe!.title).toBe(`${RUN} borrador previo de la cola`);
      expect(candidata!.candidataDe!.sectorCode).toBe("salud");
      expect(candidata!.candidataDe!.communeCut).toBe(CUT_CHILLAN);
      expect(candidata!.candidataDe!.communeName).toBe("Chillán");
      expect(candidata!.candidataDe!.createdAt).toBeTruthy();
      // El lote del que vino.
      expect(candidata!.lote.importId).toBe(importIdDeLaCarga);
      expect(candidata!.lote.ensayo).toBe(false);
      expect(candidata!.lote.createdAt).toBeTruthy();
    });
  });

  // ─────────────────────────────────────────── B · fusionar
  describe("B · fusionar: la candidata queda fusionada y el borrador intacto", () => {
    let candidata: Candidata;

    beforeAll(async () => {
      const lista = (await (await getCandidatas(SID_VALIDADOR)).json()) as { items: Candidata[] };
      candidata = lista.items.find((i) => i.nroFila === 3)!;
    });

    it("B1 · 200: queda fusionada vinculada a candidata_de, firmada por quien decide", async () => {
      const res = await postResolucion(SID_VALIDADOR, candidata.id, "fusionar");
      expect(res.status).toBe(200);
      const cuerpo = (await res.json()) as Candidata;
      expect(cuerpo.id).toBe(candidata.id);
      expect(cuerpo.candidataDe!.id).toBe(borradorExistente);

      const fila = (
        await enElCanal<{ resolucion: string; resuelta_por: string; resuelta_en: string }>(
          migrador,
          `SELECT resolucion, resuelta_por, resuelta_en FROM canal_carga_fila WHERE id = $1`,
          [candidata.id],
        )
      )[0]!;
      expect(fila.resolucion).toBe("fusionada");
      expect(fila.resuelta_por).toBe(MARIA_VT_IDENTITY);
      expect(fila.resuelta_en).toBeTruthy();
    });

    it("B2 · NADA se copia ni se borra: el borrador existente sigue intacto y privado", async () => {
      const fila = await filaDeNeed(borradorExistente);
      expect(fila).toBeDefined();
      expect(fila!.organization_id).toBe(ORG_TERRITORIAL_CHILLAN);
      expect(fila!.status).toBe("draft");
      expect(fila!.visibility).toBe("private");
      expect(fila!.description).toBe("El borrador que ya está antes de la carga.");
      expect(fila!.original_text).toBe("El borrador que ya está antes de la carga.");
      // Y la cola de pendientes quedó vacía: la resuelta sale de la cola.
      const lista = (await (await getCandidatas(SID_VALIDADOR)).json()) as {
        items: Candidata[];
        total: number;
      };
      expect(lista.items.find((i) => i.id === candidata.id)).toBeUndefined();
    });

    it("B3 · el camino ordinario sigue abierto: quien valida admite el borrador fusionado", async () => {
      // La fusión no bloquea el ciclo del borrador: admite igual que cualquier
      // otro borrador del canal (T014), y sigue siendo de su dueña.
      const res = await pedir(`/needs/${borradorExistente}/validacion`, SID_VALIDADOR, {
        method: "POST",
        body: JSON.stringify({ accion: "admitir" }),
      });
      expect(res.status).toBe(200);
      expect(((await res.json()) as { status: string }).status).toBe("structured");
      expect((await filaDeNeed(borradorExistente))!.status).toBe("structured");
    });
  });

  // ─────────────────────────────────────────── C · descartar
  describe("C · descartar: la candidata queda descartada", () => {
    it("C1 · 200 y sale de la cola; el borrador existente no se tocó", async () => {
      // El borrador previo ya fue admitido en B3: esta fila de salud choca
      // contra… nada en draft. Usamos una comuna+sector con borrador draft:
      // creamos uno nuevo con otro sector y una fila que choque con él.
      const deOtroSector = await pedir("/needs", SID_TERRITORIAL, {
        method: "POST",
        body: JSON.stringify({
          title: `${RUN} borrador de vivienda`,
          description: "Otro borrador para medir el descarte.",
          communeCut: CUT_CHILLAN,
          sectorCode: "vivienda",
          contactEmail: CORREO,
          beneficiaryKind: "familias",
          urgency: "baja",
          consent: true,
        }),
      });
      expect(deOtroSector.status).toBe(201);
      const borradorVivienda = ((await deOtroSector.json()) as { id: string }).id;
      creadas.push(borradorVivienda);

      const carga = await pedir("/canal-territorial/imports?aplicar=1", SID_VALIDADOR, {
        method: "POST",
        body: JSON.stringify({
          csv: [
            CABECERA,
            `16101;vivienda;${RUN} Repetida de vivienda;La misma comuna y sector que el borrador de vivienda;${CORREO};true;familias;baja`,
          ].join("\n"),
        }),
      });
      expect(carga.status).toBe(200);
      lotes.push(((await carga.json()) as { importId: string }).importId);

      const lista = (await (await getCandidatas(SID_VALIDADOR)).json()) as { items: Candidata[] };
      const candidata = lista.items.find((i) => i.candidataDe?.id === borradorVivienda)!;
      expect(candidata, "la fila de vivienda quedó candidata").toBeDefined();

      const res = await postResolucion(SID_VALIDADOR, candidata.id, "descartar");
      expect(res.status).toBe(200);
      const fila = (
        await enElCanal<{ resolucion: string; resuelta_por: string }>(
          migrador,
          `SELECT resolucion, resuelta_por FROM canal_carga_fila WHERE id = $1`,
          [candidata.id],
        )
      )[0]!;
      expect(fila.resolucion).toBe("descartada");
      expect(fila.resuelta_por).toBe(MARIA_VT_IDENTITY);

      const pendientes = (await (await getCandidatas(SID_VALIDADOR)).json()) as {
        items: Candidata[];
        total: number;
      };
      expect(pendientes.items.find((i) => i.id === candidata.id)).toBeUndefined();
      // El borrador de vivienda sigue intacto: descartar tampoco copia ni borra.
      expect((await filaDeNeed(borradorVivienda))!.status).toBe("draft");
    });
  });

  // ─────────────────────────────────────────── D · los errores del contrato
  describe("D · 409 en doble resolución, 404 indistinguible, 401 y 400", () => {
    it("D1 · la segunda resolución de la misma candidata es 409, en cualquier sentido", async () => {
      const candidata = await crearCandidata();
      expect((await postResolucion(SID_VALIDADOR, candidata.id, "fusionar")).status).toBe(200);

      const otraVez = await postResolucion(SID_VALIDADOR, candidata.id, "fusionar");
      expect(otraVez.status).toBe(409);
      expect(((await otraVez.json()) as Sobre).error?.code).toBe("VT_CONFLICT");

      const cambiar = await postResolucion(SID_VALIDADOR, candidata.id, "descartar");
      expect(cambiar.status, "no hay vuelta atrás ni segunda vuelta").toBe(409);
    });

    it("D2 · 404 indistinguible: sin mandato, inexistente y uuid malformado dan el mismo cuerpo", async () => {
      const candidata = await crearCandidata();

      // Para el mandato: una inexistente y una malformada, mismo cuerpo.
      const inexistente = await postResolucion(SID_VALIDADOR, UUID_INEXISTENTE, "fusionar");
      expect(inexistente.status).toBe(404);
      const cuerpoInexistente = sinCorrelacion(await inexistente.json());
      const malformado = await postResolucion(SID_VALIDADOR, UUID_MALFORMADO, "fusionar");
      expect(malformado.status).toBe(404);
      expect(cuerpoInexistente).toBe(sinCorrelacion(await malformado.json()));

      // Para quien no tiene mandato, la candidata REAL es el mismo 404.
      const delGestor = await postResolucion(SID_TERRITORIAL, candidata.id, "fusionar");
      expect(delGestor.status).toBe(404);
      expect(sinCorrelacion(await delGestor.json())).toBe(cuerpoInexistente);

      // Y en la cola: el gestor, la empresa y una universidad sin mandato 404.
      for (const sid of [SID_TERRITORIAL, SID_EMPRESA, SID_UNIVERSIDAD_SIN_MANDATO]) {
        const res = await getCandidatas(sid);
        expect(res.status, sid).toBe(404);
        expect(((await res.json()) as Sobre).error?.code).toBe("VT_NOT_FOUND");
      }
    });

    it("D3 · sin sesión no hay cola ni resolución (401)", async () => {
      const lista = await getCandidatas(null as unknown as string);
      expect(lista.status).toBe(401);
      const resolucion = await pedir(
        `/canal-territorial/candidatas/${UUID_INEXISTENTE}`,
        null as unknown as string,
        { method: "POST", body: JSON.stringify({ resolucion: "fusionar" }) },
      );
      expect(resolucion.status).toBe(401);
    });

    it("D4 · resolución desconocida es 400 y no mueve nada", async () => {
      const candidata = await crearCandidata();
      const res = await postResolucion(SID_VALIDADOR, candidata.id, "aprobar");
      expect(res.status).toBe(400);
      const sobre = (await res.json()) as Sobre;
      expect(sobre.error?.code).toBe("VT_VALIDATION_FAILED");
      expect(sobre.error?.details?.[0]?.field).toBe("resolucion");
      // Sigue pendiente: nadie la resolvió.
      const fila = (
        await enElCanal<{ resolucion: string }>(
          migrador,
          `SELECT resolucion FROM canal_carga_fila WHERE id = $1`,
          [candidata.id],
        )
      )[0]!;
      expect(fila.resolucion).toBe("pendiente");
    });
  });

  // ─────────────────────────────────────────── E · el ensayo no llena la cola
  /*
   * #470: lo normal es ensayar y después aplicar el mismo archivo. Si la
   * candidata del ensayo entrase en la cola, cada candidata real saldría dos
   * veces, y la del ensayo se podría «fusionar» sin que su fila se cargara.
   */
  describe("E · #470: la candidata de un ensayo no entra en la cola ni se resuelve", () => {
    it("E1 · el ensayo deja sus candidatas en el informe, no en la cola, y resolverlas es el 404 de una inexistente", async () => {
      // Un borrador de salud propio: tras B3 el de la cola ya no está en borrador.
      const alta = await pedir("/needs", SID_TERRITORIAL, {
        method: "POST",
        body: JSON.stringify({
          title: `${RUN} borrador para el ensayo`,
          description: "Borrador contra el que choca la fila del ensayo.",
          communeCut: CUT_CHILLAN,
          sectorCode: "salud",
          contactEmail: CORREO,
          beneficiaryKind: "personas",
          urgency: "media",
          consent: true,
        }),
      });
      expect(alta.status).toBe(201);
      creadas.push(((await alta.json()) as { id: string }).id);

      const totalAntes = ((await (await getCandidatas(SID_VALIDADOR)).json()) as { total: number }).total;

      // Una candidata contra la base y otra dentro del archivo (juventud no
      // tiene borrador en este fichero).
      const ensayo = await pedir("/canal-territorial/imports", SID_VALIDADOR, {
        method: "POST",
        body: JSON.stringify({
          csv: [
            CABECERA,
            `16101;salud;${RUN} Ensayo contra el previo;La misma comuna y sector que el borrador;${CORREO};true;personas;media`,
            `16101;juventud;${RUN} Ensayo uno;Primera de juventud;${CORREO};true;personas;media`,
            `16101;juventud;${RUN} Ensayo dos;Segunda de juventud;${CORREO};true;personas;media`,
          ].join("\n"),
        }),
      });
      expect(ensayo.status).toBe(200);
      const resumen = (await ensayo.json()) as { importId: string; ensayo: boolean; candidatas: number };
      lotes.push(resumen.importId);
      expect(resumen.ensayo).toBe(true);
      expect(resumen.candidatas, "el informe del ensayo sí las cuenta").toBe(2);

      const lista = (await (await getCandidatas(SID_VALIDADOR)).json()) as { items: Candidata[]; total: number };
      expect(lista.items.filter((i) => i.lote.importId === resumen.importId)).toEqual([]);
      expect(lista.items.every((i) => i.lote.ensayo === false), "la cola sólo trae lotes aplicados").toBe(true);
      // Los ficheros corren uno tras otro (fileParallelism: false): nada más
      // añade candidatas entre las dos lecturas.
      expect(lista.total, "y el conteo tampoco cuenta el ensayo").toBe(totalAntes);

      const delEnsayo = await enElCanal<{ id: string }>(
        migrador,
        `SELECT id FROM canal_carga_fila WHERE carga_id = $1 AND resultado = 'candidata' ORDER BY numero_fila`,
        [resumen.importId],
      );
      expect(delEnsayo).toHaveLength(2);
      const cuerpoInexistente = sinCorrelacion(await (await postResolucion(SID_VALIDADOR, UUID_INEXISTENTE, "fusionar")).json());
      for (const { id } of delEnsayo) {
        const res = await postResolucion(SID_VALIDADOR, id, "fusionar");
        expect(res.status, id).toBe(404);
        expect(sinCorrelacion(await res.json())).toBe(cuerpoInexistente);
      }
    });

    /*
     * Toda fila nace con `resolucion = 'pendiente'` (0125), también las
     * creadas y las rechazadas. Sin exigir `resultado = 'candidata'`, resolver
     * una de ésas respondía 409 «ya fue resuelta», que era falso: no había
     * nada que resolver.
     */
    it("E2 · una fila creada o rechazada de un lote aplicado no es una candidata: resolverla es el 404 de una inexistente", async () => {
      const filas = await enElCanal<{ id: string; resultado: string }>(
        migrador,
        `SELECT id, resultado FROM canal_carga_fila WHERE carga_id = $1 AND resultado <> 'candidata' ORDER BY numero_fila`,
        [importIdDeLaCarga],
      );
      expect(filas.map((f) => f.resultado), "la primera carga trae una de cada").toEqual(["creada", "rechazada"]);
      const cuerpoInexistente = sinCorrelacion(await (await postResolucion(SID_VALIDADOR, UUID_INEXISTENTE, "fusionar")).json());
      for (const { id, resultado } of filas) {
        const res = await postResolucion(SID_VALIDADOR, id, "descartar");
        expect(res.status, resultado).toBe(404);
        expect(sinCorrelacion(await res.json())).toBe(cuerpoInexistente);
      }
    });
  });
});
