/**
 * #335 SB-2 (0103): una necesidad se convierte en UN desafío, también cuando
 * otro escritor no toma el candado del servicio. La carrera, con DOS conexiones
 * de verdad, por la ruta de verdad (`POST /needs/{id}/actions/convert`).
 *
 * ─── EL CASO ─────────────────────────────────────────────────────────────────
 * `convertirEnDesafio` lee la necesidad con `SELECT … FOR UPDATE` y serializa
 * las conversiones del API (`stress.test.ts`, T-STRESS-TX1). Lo que el candado
 * NO cubre es un escritor que inserta el desafío sin pasar por él —un guion de
 * datos, una ruta futura—. La conexión 1 hace eso: abre su transacción e inserta
 * un desafío para la necesidad sin cambiarle el estado. Su comprobación de la
 * clave foránea toma `FOR KEY SHARE` sobre la fila de la necesidad, así que la
 * conversión del API (conexión 2) se queda esperando en su `FOR UPDATE`. Cuando
 * la conexión 1 confirma, la conversión lee la necesidad todavía en borrador,
 * pasa la comprobación del servicio e inserta:
 *
 *   · sin la 0103 entra un SEGUNDO desafío y la ruta responde 201;
 *   · con la 0103 y sin la traducción, el 23505 sale como 500;
 *   · con las dos, 409 `VT_NEED_ALREADY_CONVERTED`, con un mensaje que dice qué
 *     pasó y qué hacer y sin nombres internos, y queda UN desafío.
 *
 * Y el control: si la conexión 1 deshace en vez de confirmar, la conversión del
 * API entra (201). El 409 no es otra cosa que el índice.
 *
 * Origen: S-007 (`specs/001-vs01/spec.md`, «volver a convertir la misma need →
 * 409 VT_NEED_ALREADY_CONVERTED»), VT-M03-RF-002; acta del concilio del
 * 15-10-2026 (I-23, §2 pieza 1).
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Client } from "pg";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { escucharEnLoopback } from "./pruebas/escuchar";
import { ORG_AGRICOLA_LAS_VEGAS, MEMBERSHIP_RODRIGO_AGRICOLA, RODRIGO_VT_IDENTITY } from "./mocks/mock-corpus";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const RUN = `zq-335-${Date.now().toString(36)}`;
const SID_RODRIGO = "beef3350-0001-4000-8000-000000000001";

const YA_CONVERTIDA =
  "Esta necesidad ya fue convertida en desafío. Una necesidad se convierte una sola vez: abre el desafío que nació de ella.";

interface Envelope {
  error?: { code?: string; message?: string };
}

describe("#335 SB-2: una conversión por necesidad, también en la carrera con dos conexiones", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  const necesidades: string[] = [];

  beforeAll(async () => {
    migrador = migradorConTenant(ORG_AGRICOLA_LAS_VEGAS, URL_MIGRADOR);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;
    await app.get(SessionService).registerFixture(SID_RODRIGO, {
      identityId: RODRIGO_VT_IDENTITY,
      displayName: "Rodrigo Pérez",
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });
  });

  afterAll(async () => {
    try {
      if (necesidades.length > 0) {
        // El desafío primero: `challenge.need_id` referencia a la necesidad.
        await migrador.query(`DELETE FROM challenge WHERE need_id = ANY($1::uuid[])`, [necesidades]);
        await migrador.query(`DELETE FROM need WHERE id = ANY($1::uuid[])`, [necesidades]);
      }
    } finally {
      await migrador.end();
      await app?.close();
      await closePool();
    }
  });

  const enviar = (ruta: string, body: unknown) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      method: "POST",
      headers: { cookie: `vt_sid=${SID_RODRIGO}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    });

  const nuevaNecesidad = async (nombre: string): Promise<string> => {
    const res = await enviar("/needs", { communeCut: "16301", sectorCode: "salud", title: `${RUN} ${nombre}`, description: "Para la carrera de conversión" });
    expect(res.status, await res.clone().text()).toBe(201);
    const id = ((await res.json()) as { id: string }).id;
    necesidades.push(id);
    return id;
  };

  const desafiosDe = async (needId: string): Promise<number> =>
    Number((await migrador.query<{ n: string }>(`SELECT count(*) AS n FROM challenge WHERE need_id = $1`, [needId])).rows[0]!.n);

  /**
   * La conexión 1: un escritor que inserta el desafío SIN el candado del
   * servicio, con el inquilino de la dueña, y deja la transacción abierta.
   */
  const escritorSinCandado = async (needId: string): Promise<Client> => {
    const c = new Client({ connectionString: URL_MIGRADOR });
    await c.connect();
    await c.query("BEGIN");
    await c.query(`SELECT set_config('vt.organization_id', $1, true)`, [ORG_AGRICOLA_LAS_VEGAS]);
    await c.query(
      `INSERT INTO challenge (organization_id, need_id, created_by, title) VALUES ($1, $2, $3, $4)`,
      [ORG_AGRICOLA_LAS_VEGAS, needId, RODRIGO_VT_IDENTITY, `${RUN} desafío del escritor sin candado`],
    );
    return c;
  };

  /**
   * Espera a que OTRA sesión esté bloqueada por la conexión 1. `pg_blocking_pids`
   * dice quién espera a quién sin depender de ver el texto de la consulta ajena.
   */
  const esperarQueAlguienEspere = async (c: Client): Promise<void> => {
    const pid = (await c.query<{ pid: number }>(`SELECT pg_backend_pid() AS pid`)).rows[0]!.pid;
    for (let i = 0; i < 200; i++) {
      const r = await c.query<{ n: string }>(
        `SELECT count(*) AS n FROM pg_locks l WHERE NOT l.granted AND $1 = ANY (pg_blocking_pids(l.pid))`,
        [pid],
      );
      if (Number(r.rows[0]!.n) > 0) return;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error("la conversión del API nunca llegó a esperar a la conexión 1: la carrera no se produjo");
  };

  it("la carrera: el escritor sin candado confirma primero y la conversión del API recibe 409 VT_NEED_ALREADY_CONVERTED; queda UN desafío", async () => {
    const needId = await nuevaNecesidad("carrera");
    const c1 = await escritorSinCandado(needId);
    try {
      const conversion = enviar(`/needs/${needId}/actions/convert`, { title: `${RUN} conversión del API` });
      await esperarQueAlguienEspere(c1);
      await c1.query("COMMIT");

      const res = await conversion;
      const texto = await res.clone().text();
      expect(res.status, texto).toBe(409);
      const cuerpo = (await res.json()) as Envelope;
      expect(cuerpo.error?.code).toBe("VT_NEED_ALREADY_CONVERTED");
      expect(cuerpo.error?.message).toBe(YA_CONVERTIDA);
      // Sin nombres internos: ni el índice, ni la tabla, ni el código SQL.
      expect(texto).not.toMatch(/challenge_|una_conversion|23505|duplicate|unique|índice/i);
    } finally {
      await c1.end();
    }
    expect(await desafiosDe(needId)).toBe(1);
  });

  it("el control: si el escritor sin candado DESHACE, la conversión del API entra (201) y queda un desafío", async () => {
    const needId = await nuevaNecesidad("control");
    const c1 = await escritorSinCandado(needId);
    try {
      const conversion = enviar(`/needs/${needId}/actions/convert`, { title: `${RUN} conversión del API` });
      await esperarQueAlguienEspere(c1);
      await c1.query("ROLLBACK");
      const res = await conversion;
      expect(res.status, await res.clone().text()).toBe(201);
      expect(((await res.json()) as { needId: string }).needId).toBe(needId);
    } finally {
      await c1.end();
    }
    expect(await desafiosDe(needId)).toBe(1);
  });

  it("y la segunda conversión por la ruta, ya convertida, sigue siendo 409 con el mismo mensaje", async () => {
    const needId = await nuevaNecesidad("dos veces");
    const primera = await enviar(`/needs/${needId}/actions/convert`, { title: `${RUN} primera` });
    expect(primera.status, await primera.clone().text()).toBe(201);
    const segunda = await enviar(`/needs/${needId}/actions/convert`, { title: `${RUN} segunda` });
    expect(segunda.status, await segunda.clone().text()).toBe(409);
    const cuerpo = (await segunda.json()) as Envelope;
    expect(cuerpo.error?.code).toBe("VT_NEED_ALREADY_CONVERTED");
    expect(cuerpo.error?.message).toBe(YA_CONVERTIDA);
    expect(await desafiosDe(needId)).toBe(1);
  });
});
