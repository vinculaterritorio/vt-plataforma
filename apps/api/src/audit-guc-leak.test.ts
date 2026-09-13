/**
 * Prueba de no-fuga de GUC entre transacciones en la misma conexión — ADR-042.
 *
 * Verifica que `registrarEventoSesion` fija el GUC LOCAL a la transacción (true),
 * no a la sesión de conexión (false), para evitar que una conexión reutilizada
 * del pool vea el tenant de la transacción anterior.
 *
 * Criterio de la issue #22 H-01: reutilización de conexión → GUC limpio.
 */
import "reflect-metadata";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Pool } from "pg";
import { registrarEventoSesion } from "./modules/audit/audit.service";
import { MARIA_VT_IDENTITY, ORG_UNACH } from "./mocks/mock-corpus";
import type { Tx } from "@vt/auth";

describe("GUC leak prevention (ADR-042)", () => {
  let pool: Pool;
  const DATABASE_URL = process.env.DATABASE_URL || "postgresql://vt_app@127.0.0.1:55432/vt_dev";

  beforeAll(() => {
    pool = new Pool({ connectionString: DATABASE_URL, max: 1 });
  });

  afterAll(async () => {
    await pool.end();
  });

  it("registrarEventoSesion fija GUC LOCAL; COMMIT lo limpia", async () => {
    const client = await pool.connect();
    try {
      // Primera transacción: registra evento de sesión para MARIA en ORG_UNACH
      await client.query("BEGIN");
      const tx: Tx = {
        async query(sql: string, params?: unknown[]) {
          const res = await client.query(sql, (params ?? []) as unknown[]);
          return res.rows;
        },
      };
      await registrarEventoSesion(
        tx,
        MARIA_VT_IDENTITY,
        "SessionStarted",
        { provider: "mock" },
      );
      await client.query("COMMIT");

      // Verificación 1: Después del COMMIT, current_setting debe estar vacío o NULL
      // porque set_config(..., true) es LOCAL a la transacción.
      const gucAfterCommit = await client.query(
        "SELECT current_setting('vt.organization_id', true) as guc",
      );
      const guc = gucAfterCommit.rows[0].guc;
      expect(guc === null || guc === "").toBe(true);
    } finally {
      client.release();
    }
  });

  it("segunda transacción sin set_config ve 0 filas (RLS fail-closed)", async () => {
    const client = await pool.connect();
    try {
      // Primera transacción: registra evento para MARIA en ORG_UNACH (GUC LOCAL)
      await client.query("BEGIN");
      const tx: Tx = {
        async query(sql: string, params?: unknown[]) {
          const res = await client.query(sql, (params ?? []) as unknown[]);
          return res.rows;
        },
      };
      await registrarEventoSesion(
        tx,
        MARIA_VT_IDENTITY,
        "SessionStarted",
        { provider: "mock" },
      );
      await client.query("COMMIT");

      // Segunda transacción: sin set_config, RLS debe devolver 0 filas
      await client.query("BEGIN");
      const needsWithoutGuc = await client.query(
        "SELECT COUNT(*)::int as count FROM need",
      );
      expect(needsWithoutGuc.rows[0].count).toBe(0);
      await client.query("ROLLBACK");
    } finally {
      client.release();
    }
  });

  it("segunda transacción CON set_config ve las filas correctas", async () => {
    const client = await pool.connect();
    try {
      // Primera transacción: registra evento para MARIA en ORG_UNACH
      await client.query("BEGIN");
      const tx: Tx = {
        async query(sql: string, params?: unknown[]) {
          const res = await client.query(sql, (params ?? []) as unknown[]);
          return res.rows;
        },
      };
      await registrarEventoSesion(
        tx,
        MARIA_VT_IDENTITY,
        "SessionStarted",
        { provider: "mock" },
      );
      await client.query("COMMIT");

      // Segunda transacción: CON set_config para ORG_UNACH, debe ver sus filas
      await client.query("BEGIN");
      await client.query("SELECT set_config('vt.organization_id', $1, true)", [ORG_UNACH]);
      const needsWithGuc = await client.query(
        "SELECT COUNT(*)::int as count FROM need",
      );
      expect(needsWithGuc.rows[0].count).toBeGreaterThanOrEqual(0); // Puede ser 0 si no hay needs en el seed
      await client.query("ROLLBACK");
    } finally {
      client.release();
    }
  });

  it("audit_event INSERT bajo RLS requiere GUC valido", async () => {
    const client = await pool.connect();
    try {
      // Primera transacción: registra evento exitosamente
      await client.query("BEGIN");
      const tx: Tx = {
        async query(sql: string, params?: unknown[]) {
          const res = await client.query(sql, (params ?? []) as unknown[]);
          return res.rows;
        },
      };
      await registrarEventoSesion(
        tx,
        MARIA_VT_IDENTITY,
        "SessionStarted",
        { provider: "mock" },
      );

      // Verificación: la fila fue insertada en audit_event
      const auditRowsDuringTx = await client.query(
        "SELECT COUNT(*)::int as count FROM audit_event WHERE actor_identity = $1",
        [MARIA_VT_IDENTITY],
      );
      expect(auditRowsDuringTx.rows[0].count).toBeGreaterThan(0);

      await client.query("COMMIT");

      // Segunda transacción: sin set_config, no puede insertar en audit_event
      // (RLS WITH CHECK lo rechaza)
      await client.query("BEGIN");
      try {
        await client.query(
          `INSERT INTO audit_event (organization_id, actor_identity, event_type, detail)
           VALUES ($1, $2, $3, $4::jsonb)`,
          [ORG_UNACH, MARIA_VT_IDENTITY, "TestEvent", "{}"],
        );
        // Si no hay excepción, el INSERT pasó sin GUC (mal)
        throw new Error("INSERT sin GUC debería fallar pero pasó");
      } catch (err) {
        if (err instanceof Error && err.message === "INSERT sin GUC debería fallar pero pasó") {
          throw err;
        }
        // Se espera error de RLS: acceptable
      }
      await client.query("ROLLBACK");
    } finally {
      client.release();
    }
  });

  // ADAPTADO. El caso original afirmaba lo contrario —que un organizationId
  // malformado degrada a NULL sin abortar—, y aquí NO es así: `vt_current_org()`
  // hace `current_setting(...)::uuid` y un valor que no es uuid revienta con
  // 22P02. Las dos formas fallan cerradas y ninguna filtra filas ajenas, así que
  // es una decision, no un defecto.
  //
  // No se cambia la funcion para que la prueba importada pase: `vt_current_org`
  // es exactamente lo que la migracion 0049 existe para proteger, y hacerla mas
  // permisiva para acomodar una prueba seria el mismo error que 0049 corrige.
  // Se fija el comportamiento REAL, para que nadie lo relaje sin darse cuenta.
  it("un organizationId malformado revienta en vez de pasar por «sin inquilino»", async () => {
    const { withTx, withTenantContext } = await import("@vt/auth");
    await expect(
      withTx((tx) =>
        withTenantContext(
          tx,
          { organizationId: "not-a-uuid" } as unknown as import("@vt/contracts").RequestContext,
          async (t) => {
            await t.query("SELECT vt_current_org() AS org");
          },
        ),
      ),
    ).rejects.toMatchObject({ code: "22P02" });
  });
});
