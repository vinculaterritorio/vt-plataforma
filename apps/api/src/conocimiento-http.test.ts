/**
 * M11 de punta a punta con PostgreSQL real.
 *
 * El P0 del módulo —VT-M11-RF-003, «no publicar automáticamente al cerrar
 * proyecto»— se comprueba haciendo justo eso: se crea un proyecto, se le cuelga
 * un activo de conocimiento con procedencia, se CIERRA el proyecto por HTTP, y
 * se mira si el activo cambió. Un test que sólo mirase las restricciones de la
 * base no diría nada sobre lo que hace el cierre.
 *
 * La segunda organización está para RF-004: sin ella no se puede distinguir
 * «publicado en el ecosistema» de «visible para cualquiera», que es lo único
 * que la visibilidad tiene que decidir.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
  MAX_APRENDIZAJE,
  MAX_CONTEXTO_APRENDIZAJE,
  MIN_APRENDIZAJE,
  MIN_RAZON_ACTIVO,
} from "@vt/contracts";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import {
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  ORG_UNACH,
  ORG_AGRICOLA_LAS_VEGAS,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID_UNACH = "5f000000-0000-4000-8000-00000000f201"; // dueña del activo
const SID_AGRICOLA = "5f000000-0000-4000-8000-00000000f202"; // la otra parte

interface Activo {
  id: string;
  status: string;
  visibility: string;
  sourceType: string | null;
  sourceId: string | null;
  publishedBy: string | null;
  publicationRationale: string | null;
  topics: string[];
}

describe("M11: repositorio de conocimiento por HTTP", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: Pool;
  let proyecto = "";
  let activo = "";

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: {
        cookie: `vt_sid=${sid}`,
        "content-type": "application/json",
        ...(init.headers ?? {}),
      },
    });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    migrador = new Pool({ connectionString: URL_MIGRADOR, max: 1 });

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_UNACH, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
    });
    await svc.registerFixture(SID_AGRICOLA, {
      identityId: RODRIGO_VT_IDENTITY,
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
    });
  });

  afterAll(async () => {
    // En orden de dependencia. `knowledge_lesson` cascadea desde el activo, pero
    // borrar en un solo golpe es la forma de dejar el archivo en rojo con todos
    // los tests en verde: ya pasó en este repositorio.
    await migrador.query(
      `DELETE FROM knowledge_lesson WHERE asset_id IN (
         SELECT id FROM knowledge_asset WHERE organization_id = $1)`,
      [ORG_UNACH],
    );
    await migrador.query(`DELETE FROM knowledge_asset WHERE organization_id = $1`, [ORG_UNACH]);
    if (proyecto) await migrador.query(`DELETE FROM project WHERE id = $1`, [proyecto]);
    await migrador.end();
    await app.close();
    await closePool();
  });

  it("un activo nace en borrador y con la procedencia que se le dio (RF-001, RF-002)", async () => {
    const p = await pedir("/projects", SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ title: "Cadena de frío en packing" }),
    });
    expect(p.status).toBe(201);
    proyecto = ((await p.json()) as { id: string }).id;

    const res = await pedir("/knowledge/assets", SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        kind: "informe",
        title: "Lo aprendido en cadena de frío",
        summary: "Medición de temperatura en recepción, no en despacho.",
        sourceType: "project",
        sourceId: proyecto,
        topics: ["frio", "packing"],
      }),
    });
    expect(res.status).toBe(201);
    const a = (await res.json()) as Activo;
    activo = a.id;

    expect(a.status).toBe("borrador");
    expect(a.sourceType).toBe("project");
    expect(a.sourceId).toBe(proyecto);
  });

  it("EL P0: cerrar el proyecto no publica su conocimiento (RF-003)", async () => {
    const cierre = await pedir(`/projects/${proyecto}/actions/close`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        closureNote: "Terminó con el informe entregado y la medición validada en planta.",
      }),
    });
    expect(cierre.status).toBe(200);

    const despues = await pedir(`/knowledge/assets/${activo}`, SID_UNACH);
    const a = (await despues.json()) as Activo;

    // Lo que protege esto es concreto: el informe lleva dentro datos de la
    // empresa. Que el proyecto terminara no es una autorización de nadie.
    expect(a.status).toBe("borrador");
    expect(a.publishedBy).toBeNull();
  });

  it("publicar sin decir por qué se rechaza, y con razón se acepta (RF-003)", async () => {
    const sinRazon = await pedir(`/knowledge/assets/${activo}/actions/publish`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ visibility: "ecosistema" }),
    });
    expect(sinRazon.status).toBe(400);

    // #280: una razón corta tampoco, y el mensaje dice cuánto pide.
    const corta = await pedir(`/knowledge/assets/${activo}/actions/publish`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        visibility: "ecosistema",
        rationale: `  ${"x".repeat(MIN_RAZON_ACTIVO - 1)}  `,
      }),
    });
    expect(corta.status).toBe(400);
    expect(((await corta.json()) as { error: { message: string } }).error.message).toContain(
      `al menos ${MIN_RAZON_ACTIVO} caracteres`,
    );

    const conRazon = await pedir(`/knowledge/assets/${activo}/actions/publish`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        visibility: "ecosistema",
        rationale: "La agrícola autorizó por correo el 02-09-2026; no lleva datos de clientes.",
      }),
    });
    expect(conRazon.status).toBe(200);
    const a = (await conRazon.json()) as Activo;
    expect(a.status).toBe("publicado");
    expect(a.publishedBy).not.toBeNull();
  });

  it("la procedencia no se puede reescribir aunque se pida (RF-008)", async () => {
    const res = await pedir(`/knowledge/assets/${activo}`, SID_UNACH, {
      method: "PATCH",
      body: JSON.stringify({
        title: "Cadena de frío: informe final",
        sourceType: "externo",
        sourceId: "00000000-0000-4000-8000-0000000000aa",
      }),
    });
    expect(res.status).toBe(200);
    const a = (await res.json()) as Activo;

    expect(a.title ?? "").toContain("informe final"); // el título sí cambió
    expect(a.sourceType).toBe("project"); // la procedencia no
    expect(a.sourceId).toBe(proyecto);
  });

  it("la otra organización ve lo publicado en ecosistema, no lo demás (RF-004)", async () => {
    const visto = await pedir(`/knowledge/assets/${activo}`, SID_AGRICOLA);
    expect(visto.status).toBe(200);

    const borrador = await pedir("/knowledge/assets", SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ kind: "leccion", title: "Notas internas sin revisar" }),
    });
    const oculto = ((await borrador.json()) as Activo).id;

    const intento = await pedir(`/knowledge/assets/${oculto}`, SID_AGRICOLA);
    // No-encontrado y prohibido son lo mismo hacia afuera (B3 §33): decir 403
    // confirmaría que existe.
    expect(intento.status).toBe(404);
  });

  it("la otra organización no puede retirar lo que no es suyo", async () => {
    const res = await pedir(`/knowledge/assets/${activo}/actions/retire`, SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({ reason: "Porque sí, con un motivo suficientemente largo." }),
    });
    expect(res.status).toBe(404);

    const sigue = await pedir(`/knowledge/assets/${activo}`, SID_UNACH);
    expect(((await sigue.json()) as Activo).status).toBe("publicado");
  });

  it("la búsqueda por tema devuelve lo que lo tiene y no lo que no (RF-005)", async () => {
    const conTema = await pedir("/knowledge/assets?topic=frio", SID_UNACH);
    const lista = (await conTema.json()) as Activo[];
    expect(lista.some((a) => a.id === activo)).toBe(true);

    const otroTema = await pedir("/knowledge/assets?topic=riego", SID_UNACH);
    const vacia = (await otroTema.json()) as Activo[];
    expect(vacia.some((a) => a.id === activo)).toBe(false);
  });

  it("un aprendizaje se registra y no se corrige encima (RF-007)", async () => {
    const corto = await pedir(`/knowledge/assets/${activo}/lessons`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ statement: "ok" }),
    });
    expect(corto.status).toBe(400);
    expect(((await corto.json()) as { error: { message: string } }).error.message).toContain(
      `al menos ${MIN_APRENDIZAJE} caracteres`,
    );

    const res = await pedir(`/knowledge/assets/${activo}/lessons`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        statement: "Medir la temperatura al recibir, y no al despachar, cambia el resultado.",
      }),
    });
    expect(res.status).toBe(201);

    const lista = await pedir(`/knowledge/assets/${activo}/lessons`, SID_UNACH);
    expect(((await lista.json()) as unknown[]).length).toBe(1);
  });

  /*
   * #314 G3 (I-31, concilio del 15-10-2026). Las cuatro de abajo fallaban
   * antes del cambio: registrar no dejaba evento, `context` aceptaba una lista
   * (se guardaba como literal de arreglo) y cualquier largo, y `statement` no
   * tenía tope. El 404 de la ajena ya existía; se fija aquí para que no se
   * pierda al tocar `leerPropio`.
   */
  describe("#314 G3: registrar una lección", () => {
    const leccion = (cuerpo: Record<string, unknown>, sid = SID_UNACH) =>
      pedir(`/knowledge/assets/${activo}/lessons`, sid, {
        method: "POST",
        body: JSON.stringify(cuerpo),
      });
    const cuantas = async () =>
      Number(
        (
          await migrador.query<{ n: number }>(
            `SELECT count(*)::int AS n FROM knowledge_lesson WHERE asset_id = $1`,
            [activo],
          )
        ).rows[0]!.n,
      );

    it("deja KnowledgeLessonRecorded en la bitácora, sólo con identificadores", async () => {
      const res = await leccion({
        statement: "Coordinar la recepción con el turno de noche evita perder la cadena.",
        context: "Temporada 2026, planta de Chillán",
      });
      expect(res.status, await res.clone().text()).toBe(201);
      const creada = (await res.json()) as { id: string; context: string | null };
      expect(creada.context).toBe("Temporada 2026, planta de Chillán");

      // `audit_event` lleva RLS forzada: se lee con el inquilino de la dueña.
      const cliente = await migrador.connect();
      let eventos: { subject_type: string; subject_id: string; detail: Record<string, unknown> }[];
      try {
        await cliente.query("BEGIN");
        await cliente.query("SELECT set_config('vt.organization_id', $1, true)", [ORG_UNACH]);
        eventos = (
          await cliente.query(
            `SELECT e.subject_type, e.subject_id, e.detail
               FROM audit_event e
              WHERE e.event_type = 'KnowledgeLessonRecorded' AND e.detail->>'lessonId' = $1`,
            [creada.id],
          )
        ).rows;
      } finally {
        await cliente.query("ROLLBACK");
        cliente.release();
      }
      expect(eventos).toHaveLength(1);
      expect(eventos[0]!.subject_type).toBe("knowledge_asset");
      expect(eventos[0]!.subject_id).toBe(activo);
      // Ni el enunciado ni el contexto: sólo ids.
      expect(eventos[0]!.detail).toEqual({ subjectId: activo, lessonId: creada.id });
    });

    it("el contexto tiene que ser texto: una lista es 400 y no se guarda nada", async () => {
      const antes = await cuantas();
      const res = await leccion({
        statement: "Un enunciado suficientemente largo para pasar el mínimo.",
        context: ["temporada", "2026"],
      });
      expect(res.status).toBe(400);
      expect(await cuantas()).toBe(antes);
    });

    it("el contexto y el enunciado tienen tope, a los dos lados del máximo", async () => {
      const antes = await cuantas();
      const largo = await leccion({
        statement: "x".repeat(MAX_APRENDIZAJE + 1),
      });
      expect(largo.status).toBe(400);
      expect(((await largo.json()) as { error: { message: string } }).error.message).toContain(
        `hasta ${MAX_APRENDIZAJE} caracteres`,
      );
      const contextoLargo = await leccion({
        statement: "Un enunciado suficientemente largo para pasar el mínimo.",
        context: "c".repeat(MAX_CONTEXTO_APRENDIZAJE + 1),
      });
      expect(contextoLargo.status).toBe(400);
      expect(await cuantas()).toBe(antes);

      const justo = await leccion({
        statement: "y".repeat(MAX_APRENDIZAJE),
        context: "c".repeat(MAX_CONTEXTO_APRENDIZAJE),
      });
      expect(justo.status, await justo.clone().text()).toBe(201);
    });

    it("el enunciado con marcas HTML es 400", async () => {
      const res = await leccion({ statement: "<img src=x onerror=alert(1)> y algo más de texto" });
      expect(res.status).toBe(400);
    });

    it("una organización ajena recibe el MISMO 404 que un activo inexistente, aunque esté publicado", async () => {
      // El activo está publicado al ecosistema: la ajena lo LEE.
      expect((await pedir(`/knowledge/assets/${activo}`, SID_AGRICOLA)).status).toBe(200);
      const antes = await cuantas();

      const ajena = await leccion(
        { statement: "Una lección que la otra organización intenta colgar aquí." },
        SID_AGRICOLA,
      );
      const inexistente = await pedir(
        `/knowledge/assets/00000000-0000-4000-8000-00000000beef/lessons`,
        SID_AGRICOLA,
        {
          method: "POST",
          body: JSON.stringify({ statement: "Una lección que la otra organización intenta colgar aquí." }),
        },
      );
      expect(ajena.status).toBe(404);
      expect(inexistente.status).toBe(404);
      const mensaje = async (r: Response) =>
        ((await r.json()) as { error: { code: string; message: string } }).error;
      const [a, b] = [await mensaje(ajena), await mensaje(inexistente)];
      expect(a.code).toBe(b.code);
      expect(a.message).toBe(b.message);
      expect(await cuantas()).toBe(antes);
    });
  });

  it("retirar exige motivo, y lo retirado conserva que estuvo publicado", async () => {
    const sinMotivo = await pedir(`/knowledge/assets/${activo}/actions/retire`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ reason: "no" }),
    });
    expect(sinMotivo.status).toBe(400);

    const res = await pedir(`/knowledge/assets/${activo}/actions/retire`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        reason: "La agrícola pidió retirarlo mientras revisa el anexo 3 del contrato.",
      }),
    });
    expect(res.status).toBe(200);
    const a = (await res.json()) as Activo & { publishedAt: string | null };
    expect(a.status).toBe("retirado");
    expect(a.publishedAt).not.toBeNull(); // el historial no se borra
  });

  it("el listado de activos de conocimiento dice CUANTAS hay, no solo las que caben", async () => {
    /*
     * Este endpoint IGNORABA el `limit` que el frontend ya le mandaba via
     * `conTope`: la pantalla creia estar acotando y no lo estaba. Medido el
     * 12-09-2026 sobre los siete servicios que mandan tope: cinco no lo leian.
     *
     * QUE PRUEBA ESTO Y QUE NO. Prueba que el tope se respeta y que la cabecera
     * viaja: antes del cambio no existia, `Number(null)` es NaN y la comparacion
     * falla. NO prueba que el total sea mayor que la pagina, porque eso exigiria
     * sembrar filas y cada modulo las crea distinto; lo que si se afirma es que
     * el total nunca es MENOR que lo devuelto, que es la mentira que importa.
     */
    const res = await pedir("/knowledge/assets?limit=1", SID_UNACH);
    expect(res.status).toBe(200);
    const cuerpo = (await res.json()) as unknown[];
    expect(cuerpo.length, "el limite pedido manda sobre el cuerpo").toBeLessThanOrEqual(1);
    const total = Number(res.headers.get("X-Total-Count"));
    expect(Number.isFinite(total), "falta X-Total-Count: la lista corta en silencio").toBe(true);
    expect(total, "el total dice menos de lo que devuelve").toBeGreaterThanOrEqual(cuerpo.length);
    expect(res.headers.get("X-Limit")).toBe("1");
  });
});

/**
 * #335 SB-4 (0105): la procedencia de un activo que nombra una NECESIDAD tiene
 * que ser una necesidad de la organización que registra el activo.
 *
 * Antes de la 0105 el API no lo comprobaba («No se comprueba que exista», decía
 * el contrato) y la base tampoco: una universidad dejaba un activo suyo «nacido»
 * de la necesidad de una empresa, con su identificador, que después viaja a
 * todo el ecosistema si el activo se publica. Con la 0105 la base lo rechaza
 * (23503 `knowledge_asset_procedencia_need_valida`) y sin traducir eso era un
 * 500. Aquí: 400, el mismo cuerpo para la necesidad ajena y para la que no
 * existe —no hay oráculo de existencia—, y la dueña sigue pudiendo.
 */
describe("M11 · #335 SB-4: la procedencia «necesidad» es una necesidad propia", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  let necesidadDeAgricola = "";
  const SID_U = "5f000000-0000-4000-8000-00000000f211";
  const SID_A = "5f000000-0000-4000-8000-00000000f212";
  const TITULO = "Activo 335 SB-4";

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json", ...(init.headers ?? {}) },
    });
  const activoDesde = (sid: string, sourceId: string) =>
    pedir("/knowledge/assets", sid, {
      method: "POST",
      body: JSON.stringify({ kind: "informe", title: TITULO, sourceType: "need", sourceId }),
    });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;
    migrador = migradorConTenant(ORG_AGRICOLA_LAS_VEGAS);

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_U, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
    });
    await svc.registerFixture(SID_A, {
      identityId: RODRIGO_VT_IDENTITY,
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
    });

    const n = await pedir("/needs", SID_A, {
      method: "POST",
      body: JSON.stringify({ communeCut: "16301", sectorCode: "salud", title: "Necesidad de la agrícola para #335 SB-4", description: "Medir el frío." }),
    });
    expect(n.status).toBe(201);
    necesidadDeAgricola = ((await n.json()) as { id: string }).id;
  });

  afterAll(async () => {
    await migrador.comoOrg(ORG_UNACH, `DELETE FROM knowledge_asset WHERE title = $1`, [TITULO]);
    await migrador.query(`DELETE FROM knowledge_asset WHERE title = $1`, [TITULO]);
    if (necesidadDeAgricola) {
      await migrador.query(`DELETE FROM need WHERE id = $1`, [necesidadDeAgricola]);
    }
    await migrador.end();
    await app.close();
    await closePool();
  });

  it("la universidad no registra un activo con procedencia la necesidad de la empresa: 400, no 201 ni 500", async () => {
    const res = await activoDesde(SID_U, necesidadDeAgricola);
    const cuerpo = (await res.json()) as { error?: { code?: string; message?: string } };
    expect(res.status, JSON.stringify(cuerpo)).toBe(400);
    expect(cuerpo.error?.code).toBe("VT_VALIDATION_FAILED");
    const filas = await migrador.comoOrg(ORG_UNACH, `SELECT count(*)::int AS n FROM knowledge_asset WHERE title = $1`, [TITULO]);
    expect(filas.rows[0]?.n, "el activo no debe quedar escrito").toBe(0);
  });

  it("la necesidad ajena y la que no existe dan la MISMA respuesta (sin oráculo de existencia)", async () => {
    const ajena = await activoDesde(SID_U, necesidadDeAgricola);
    const inexistente = await activoDesde(SID_U, "5f000000-0000-4000-8000-0000000dead1");
    expect(ajena.status).toBe(400);
    expect(inexistente.status).toBe(400);
    const a = (await ajena.json()) as { error?: { code?: string; message?: string } };
    const i = (await inexistente.json()) as { error?: { code?: string; message?: string } };
    expect(a.error?.message, "el 400 dice qué pasó").toBeTruthy();
    expect(i.error?.code).toBe(a.error?.code);
    expect(i.error?.message).toBe(a.error?.message);
  });

  it("la empresa sí registra un activo con procedencia su propia necesidad", async () => {
    const res = await activoDesde(SID_A, necesidadDeAgricola);
    expect(res.status).toBe(201);
    const a = (await res.json()) as Activo;
    expect(a.sourceType).toBe("need");
    expect(a.sourceId).toBe(necesidadDeAgricola);
  });
});
