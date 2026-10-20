/**
 * #314 grupo 4c (interina I-31, concilio del 15-10-2026) — la firma de un
 * indicador, por HTTP y contra PostgreSQL real.
 *
 * `POST /indicators/definitions/:code/actions/sign`:
 *   · exige las seis piezas —numerador y ventana (0015) más denominador,
 *     exclusiones, frescura y fuente (I-31)— y el 400 dice cuáles faltan;
 *   · firma sólo una `propuesta`: ya firmada es 409, RETIRADA es 409 y la firma
 *     anterior queda intacta, y si la fila deja de ser propuesta entre la
 *     lectura y la escritura el `UPDATE … AND status = 'propuesta'` no toca
 *     nada y responde 409;
 *   · deja `IndicatorDefinitionSigned` en `auth_event` con identificadores
 *     (quién, el código del indicador, la petición), y nada cuando no firma;
 *   · el 404 no repite el código pedido.
 *
 * Requiere la 0114 (el tipo nuevo de `auth_event` y el disparador de la firma).
 * Sin ella, el caso de la firma completa da 500 (el CHECK rechaza el evento).
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool, type PoolClient } from "pg";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { aislarPlatformAdmin } from "./pruebas/platform-admin-aislado";
import { escucharEnLoopback } from "./pruebas/escuchar";
import { MARIA_VT_IDENTITY, CARLA_VT_IDENTITY } from "./mocks/mock-corpus";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
/** María administra la plataforma y no eligió organización. */
const SID_MARIA = "31400000-0000-4000-8000-0000000004c1";
/** Carla también administra: es la segunda firma, la que pisaba. */
const SID_CARLA = "31400000-0000-4000-8000-0000000004c2";

const MARCA = `ZQ-314C-${Date.now().toString(36).toUpperCase()}`;
const COMPLETA = `${MARCA}-COMPLETA`;
const INCOMPLETA = `${MARCA}-INCOMPLETA`;
const RETIRADA = `${MARCA}-RETIRADA`;
const CARRERA = `${MARCA}-CARRERA`;

interface Respuesta {
  status: number;
  texto: string;
  cuerpo: Record<string, any>;
}

describe("#314 G4c: la firma de un indicador", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: Pool;
  let restaurarAdmins: (() => Promise<void>) | undefined;

  const firmar = async (code: string, sid: string): Promise<Respuesta> => {
    const res = await fetch(
      `${baseUrl}/api/v1/indicators/definitions/${encodeURIComponent(code)}/actions/sign`,
      { method: "POST", headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json" } },
    );
    const texto = await res.text();
    let cuerpo: Record<string, any> = {};
    try {
      cuerpo = JSON.parse(texto);
    } catch {
      /* cuerpo vacío o no JSON */
    }
    return { status: res.status, texto, cuerpo };
  };

  /** Una propuesta nueva; `sobre` deja piezas en nulo. */
  const definicion = async (code: string, sobre: Record<string, unknown> = {}) => {
    const v = {
      formula_numerator: "nº de cosas",
      formula_denominator: "nº de casos",
      exclusions: "las de prueba",
      window_label: "Mes",
      freshness_hours: 24,
      source_ref: "prueba #314 G4c",
      ...sobre,
    };
    await migrador.query(`DELETE FROM indicator_definition WHERE code = $1`, [code]);
    await migrador.query(
      `INSERT INTO indicator_definition
         (code, name, formula_numerator, formula_denominator, exclusions, window_label,
          freshness_hours, unit, scope_level, source_ref)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'tasa', 'organizacion', $8)`,
      [
        code,
        `Definición de prueba ${code}`,
        v.formula_numerator,
        v.formula_denominator,
        v.exclusions,
        v.window_label,
        v.freshness_hours,
        v.source_ref,
      ],
    );
  };

  const fila = async (code: string) =>
    (
      await migrador.query(
        `SELECT status, signed_by, signed_at FROM indicator_definition WHERE code = $1`,
        [code],
      )
    ).rows[0] as { status: string; signed_by: string | null; signed_at: Date | null };

  const eventos = async (code: string) =>
    (
      await migrador.query(
        `SELECT event_type, vt_identity_id, outcome_code, connection, actor_identity
           FROM auth_event
          WHERE event_type = 'IndicatorDefinitionSigned' AND outcome_code = $1
          ORDER BY id`,
        [code],
      )
    ).rows as Record<string, unknown>[];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    baseUrl = await escucharEnLoopback(app);

    migrador = new Pool({ connectionString: URL_MIGRADOR, max: 3 });
    restaurarAdmins = await aislarPlatformAdmin(migrador, [MARIA_VT_IDENTITY, CARLA_VT_IDENTITY]);

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_MARIA, { identityId: MARIA_VT_IDENTITY });
    await svc.registerFixture(SID_CARLA, { identityId: CARLA_VT_IDENTITY });
  });

  afterAll(async () => {
    try {
      await migrador.query(`DELETE FROM indicator_definition WHERE code LIKE $1`, [`${MARCA}%`]);
      await migrador.query(
        `DELETE FROM auth_event WHERE event_type = 'IndicatorDefinitionSigned' AND outcome_code LIKE $1`,
        [`${MARCA}%`],
      );
    } finally {
      await restaurarAdmins?.();
      await migrador.end();
      await app.close();
      await closePool();
    }
  });

  it("sin las cuatro piezas de I-31 no se firma: 400 que dice cuáles faltan, y nada cambia", async () => {
    await definicion(INCOMPLETA, {
      formula_denominator: null,
      exclusions: "   ",
      freshness_hours: null,
      source_ref: null,
    });
    const res = await firmar(INCOMPLETA, SID_MARIA);
    expect(res.status, res.texto).toBe(400);
    expect(res.cuerpo.error?.code).toBe("VT_VALIDATION_FAILED");
    expect(res.cuerpo.error?.details).toEqual([
      { field: "formulaDenominator" },
      { field: "exclusions" },
      { field: "freshnessHours" },
      { field: "sourceRef" },
    ]);
    expect(res.cuerpo.error?.message).toMatch(/el denominador, las exclusiones, la frescura y la fuente/);
    expect(await fila(INCOMPLETA)).toMatchObject({ status: "propuesta", signed_by: null });
    expect(await eventos(INCOMPLETA)).toEqual([]);

    // Cada pieza por separado también para: no basta con tener tres de cuatro.
    for (const [columna, campo] of [
      ["formula_denominator", "formulaDenominator"],
      ["exclusions", "exclusions"],
      ["freshness_hours", "freshnessHours"],
      ["source_ref", "sourceRef"],
    ] as const) {
      await definicion(INCOMPLETA, { [columna]: null });
      const una = await firmar(INCOMPLETA, SID_MARIA);
      expect(una.status, `${columna}: ${una.texto}`).toBe(400);
      expect(una.cuerpo.error?.details).toEqual([{ field: campo }]);
    }
  });

  it("completa: 200, firma con la identidad de la sesión y deja el evento con sólo identificadores", async () => {
    await definicion(COMPLETA);
    const res = await firmar(COMPLETA, SID_MARIA);
    expect(res.status, res.texto).toBe(200);
    expect(res.cuerpo.status).toBe("firmada");
    expect(await fila(COMPLETA)).toMatchObject({ status: "firmada", signed_by: MARIA_VT_IDENTITY });

    expect(await eventos(COMPLETA)).toEqual([
      {
        event_type: "IndicatorDefinitionSigned",
        vt_identity_id: MARIA_VT_IDENTITY,
        outcome_code: COMPLETA,
        connection: null,
        actor_identity: null,
      },
    ]);
  });

  it("ya firmada: 409, la firma de María no cambia y no hay segundo evento", async () => {
    const antes = await fila(COMPLETA);
    const res = await firmar(COMPLETA, SID_CARLA);
    expect(res.status, res.texto).toBe(409);
    expect(await fila(COMPLETA)).toEqual(antes);
    expect(await eventos(COMPLETA)).toHaveLength(1);
  });

  it("retirada: 409 y la firma anterior queda intacta (antes la pisaba)", async () => {
    await definicion(RETIRADA);
    expect((await firmar(RETIRADA, SID_MARIA)).status).toBe(200);
    await migrador.query(`UPDATE indicator_definition SET status = 'retirada' WHERE code = $1`, [RETIRADA]);
    const antes = await fila(RETIRADA);
    expect(antes).toMatchObject({ status: "retirada", signed_by: MARIA_VT_IDENTITY });

    const res = await firmar(RETIRADA, SID_CARLA);
    expect(res.status, res.texto).toBe(409);
    expect(res.cuerpo.error?.code).toBe("VT_CONFLICT");
    expect(res.cuerpo.error?.message).toMatch(/retirado/);
    expect(await fila(RETIRADA)).toEqual(antes);
    expect(await eventos(RETIRADA)).toHaveLength(1);
  });

  it("si deja de ser propuesta entre la lectura y la escritura: 409, sin firma y sin evento", async () => {
    await definicion(CARRERA);
    // Otra transacción retira la propuesta y retiene la fila sin confirmar: la
    // firma lee «propuesta» (la retirada aún no es visible), pasa sus
    // comprobaciones y su UPDATE espera el candado de la fila. Al confirmar, el
    // UPDATE vuelve a mirar su condición sobre la fila nueva.
    const otra: PoolClient = await migrador.connect();
    try {
      await otra.query("BEGIN");
      await otra.query(`UPDATE indicator_definition SET status = 'retirada' WHERE code = $1`, [CARRERA]);

      const enCurso = firmar(CARRERA, SID_CARLA);
      // Hasta que el UPDATE de la firma esté esperando el candado.
      let esperando = false;
      for (let i = 0; i < 100 && !esperando; i++) {
        await new Promise((r) => setTimeout(r, 50));
        const { rows } = await migrador.query(
          `SELECT count(*)::int AS n FROM pg_locks WHERE NOT granted AND locktype IN ('transactionid', 'tuple')`,
        );
        esperando = (rows[0] as { n: number }).n > 0;
      }
      expect(esperando, "la firma no llegó a esperar el candado de la fila").toBe(true);
      await otra.query("COMMIT");

      const res = await enCurso;
      expect(res.status, res.texto).toBe(409);
      expect(res.cuerpo.error?.code).toBe("VT_CONFLICT");
    } finally {
      await otra.query("ROLLBACK").catch(() => undefined);
      otra.release();
    }
    expect(await fila(CARRERA)).toMatchObject({ status: "retirada", signed_by: null, signed_at: null });
    expect(await eventos(CARRERA)).toEqual([]);
  });

  it("el 404 al firmar no repite el código pedido", async () => {
    const codigo = `${MARCA}-NO-EXISTE-<b>eco</b>`;
    const res = await firmar(codigo, SID_MARIA);
    expect(res.status, res.texto).toBe(404);
    expect(res.cuerpo.error?.code).toBe("VT_NOT_FOUND");
    expect(res.texto).not.toContain("NO-EXISTE");
    expect(res.texto).not.toContain("eco");
    expect(await eventos(codigo)).toEqual([]);
  });
});
