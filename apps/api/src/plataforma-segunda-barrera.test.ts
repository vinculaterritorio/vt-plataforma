/**
 * #300 (H-286-A) — las tablas de plataforma tienen SEGUNDA barrera, en la base.
 * DECISIÓN DEL DUEÑO del 06-10-2026 (opción A; migración 0079, interina desde
 * el 02-10-2026).
 *
 * ─────────────────────────────────────────────────────────── QUÉ SE MIDE
 *
 * El hallazgo de QA fue éste: con el guard mutado, una sesión SIN la capacidad
 * de plataforma creó un incidente. Aquí se reproduce sin mutar nada: se llama
 * al SERVICIO directamente, con la conexión de la aplicación, que es
 * exactamente lo que pasa cuando el guard no está —una ruta nueva que olvida
 * `@RequirePolicy`, o un servicio reutilizado desde otro controlador—.
 *
 *   · sin declarar el alcance de plataforma, la base rechaza la escritura;
 *   · declararlo con una identidad que NO administra la plataforma tampoco
 *     sirve: el GUC declara la intención, la capacidad la comprueba la base;
 *   · con la autoridad de verdad, las mismas llamadas funcionan;
 *   · los incidentes no se leen sin la autoridad; los dos catálogos sí.
 *
 * La suite SQL `db/tests/plataforma-segunda-barrera.sql` ataca lo mismo sin
 * pasar por el código. Ésta mide que el camino REAL del API —los servicios que
 * llaman las siete rutas de #286— queda a los dos lados de la barrera.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Pool } from "pg";
import type { RequestContext } from "@vt/contracts";
import { closePool, withPlatformContext, withTenantContext, withTx } from "@vt/auth";
import * as incidentes from "./modules/audit/incident.service";
import * as taxonomia from "./modules/capabilities/taxonomy.service";
import * as indicadores from "./modules/indicators/indicator.service";
import { aislarPlatformAdmin } from "./pruebas/platform-admin-aislado";
import {
  CARLA_VT_IDENTITY,
  MARIA_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  ORG_UNACH,
} from "./mocks/mock-corpus";

const MARCA = `zq300-${Date.now().toString(36)}`;
const CODIGO_INDICADOR = `ZQ-300-${Date.now().toString(36).toUpperCase()}`;
const RECHAZO_DE_LA_BASE = /row-level security/i;

const INCIDENTE = {
  severity: "media",
  title: `${MARCA} incidente de la prueba`,
  scope: "una cuenta de prueba, sin datos de ninguna organización",
  impact: "ninguno: es la fila de la prueba",
  actions: "ninguna: es la fila de la prueba",
};

/** El contexto de una sesión, como lo entrega el middleware. */
const contexto = (identityId: string, extra: Partial<RequestContext> = {}): RequestContext => ({
  requestId: "r-300",
  correlationId: "c-300",
  identityId,
  membershipId: "",
  organizationId: "",
  role: "",
  scope: [],
  ...extra,
});

/** María: gestora de UnACh, con contexto. NO administra la plataforma. */
const MARIA = contexto(MARIA_VT_IDENTITY, {
  organizationId: ORG_UNACH,
  membershipId: MEMBERSHIP_MARIA_UNACH,
  role: "gestor_institucional",
});
/** Carla: administra la plataforma (lo fija `aislarPlatformAdmin`). */
const CARLA = contexto(CARLA_VT_IDENTITY, { platformAdmin: true });

describe("#300 · H-286-A: segunda barrera de las tablas de plataforma ", () => {
  let migrador: Pool;
  let restaurarAdmins: (() => Promise<void>) | undefined;

  const cuenta = async (sql: string, valores: unknown[]): Promise<number> =>
    Number((await migrador.query<{ n: number }>(sql, valores)).rows[0]!.n);

  beforeAll(async () => {
    migrador = new Pool({ connectionString: process.env.DATABASE_MIGRATION_URL!, max: 1 });
    restaurarAdmins = await aislarPlatformAdmin(migrador, [CARLA_VT_IDENTITY]);
    // Una definición propia, sin firmar y completa: la del catálogo sembrado no
    // se toca, porque firmarla es irreversible y otra suite la necesita.
    await migrador.query(
      // Completa (#314 G4c, I-31): sin las seis piezas la firma es 400.
      `INSERT INTO indicator_definition
         (code, name, formula_numerator, formula_denominator, exclusions, window_label,
          freshness_hours, unit, scope_level, source_ref)
       VALUES ($1, 'Indicador de la prueba 300', 'filas de la prueba', 'filas posibles', 'ninguna', 'mes',
               24, 'tasa', 'organizacion', 'prueba 300')`,
      [CODIGO_INDICADOR],
    );
  });

  afterAll(async () => {
    try {
      await migrador.query(`DELETE FROM security_incident WHERE title LIKE $1`, [`${MARCA}%`]);
      await migrador.query(`DELETE FROM capability_taxonomy WHERE code LIKE $1`, [`${MARCA}%`]);
      await migrador.query(`DELETE FROM indicator_definition WHERE code = $1`, [CODIGO_INDICADOR]);
    } finally {
      await restaurarAdmins?.();
      await migrador.end();
      await closePool();
    }
  });

  // ─────────────────────────────────────────────────────── security_incident

  it("sin declarar la autoridad, el servicio no puede crear un incidente: lo rechaza la base", async () => {
    await expect(
      withTx((tx) => incidentes.registrarIncidente(tx, MARIA, INCIDENTE)),
    ).rejects.toThrow(RECHAZO_DE_LA_BASE);

    expect(await cuenta(`SELECT count(*)::int AS n FROM security_incident WHERE title = $1`, [INCIDENTE.title])).toBe(0);
  });

  it("con el contexto de una organización tampoco: un contexto no es un puesto", async () => {
    await expect(
      withTx((tx) => withTenantContext(tx, MARIA, (t) => incidentes.registrarIncidente(t, MARIA, INCIDENTE))),
    ).rejects.toThrow(RECHAZO_DE_LA_BASE);
  });

  it("declarar el alcance con una identidad que no administra la plataforma no abre nada", async () => {
    await expect(
      withTx((tx) =>
        withPlatformContext(tx, MARIA_VT_IDENTITY, (t) => incidentes.registrarIncidente(t, MARIA, INCIDENTE)),
      ),
    ).rejects.toThrow(RECHAZO_DE_LA_BASE);
  });

  it("con la autoridad de plataforma se declara y se lee; sin ella no se lee ninguno", async () => {
    const creado = await withTx((tx) =>
      withPlatformContext(tx, CARLA_VT_IDENTITY, (t) => incidentes.registrarIncidente(t, CARLA, INCIDENTE)),
    );
    expect(creado.title).toBe(INCIDENTE.title);

    const conAutoridad = await withTx((tx) =>
      withPlatformContext(tx, CARLA_VT_IDENTITY, (t) => incidentes.listarIncidentes(t)),
    );
    expect(conAutoridad.some((i) => i.id === creado.id)).toBe(true);

    // El lado que da valor al anterior: la misma lectura, sin la autoridad.
    expect(await withTx((tx) => incidentes.listarIncidentes(tx))).toEqual([]);
    expect(
      await withTx((tx) => withTenantContext(tx, MARIA, (t) => incidentes.listarIncidentes(t))),
    ).toEqual([]);
    expect(
      await withTx((tx) => withPlatformContext(tx, MARIA_VT_IDENTITY, (t) => incidentes.listarIncidentes(t))),
    ).toEqual([]);
  });

  // ───────────────────────────────────────────────────── capability_taxonomy

  it("la taxonomía se LEE desde cualquier contexto, y sólo se escribe con la autoridad", async () => {
    const nodo = { code: `${MARCA}-raiz`, label: "Nodo de la prueba 300" };

    await expect(withTx((tx) => taxonomia.crearNodo(tx, MARIA, nodo))).rejects.toThrow(RECHAZO_DE_LA_BASE);
    await expect(
      withTx((tx) => withPlatformContext(tx, MARIA_VT_IDENTITY, (t) => taxonomia.crearNodo(t, MARIA, nodo))),
    ).rejects.toThrow(RECHAZO_DE_LA_BASE);
    expect(await cuenta(`SELECT count(*)::int AS n FROM capability_taxonomy WHERE code = $1`, [nodo.code])).toBe(0);

    const creado = await withTx((tx) =>
      withPlatformContext(tx, CARLA_VT_IDENTITY, (t) => taxonomia.crearNodo(t, CARLA, nodo)),
    );
    expect(creado.code).toBe(nodo.code);

    // Catálogo: lo ve quien no administra nada, con contexto y sin él.
    const sinNada = await withTx((tx) => taxonomia.listarTaxonomia(tx));
    expect(sinNada.some((n) => n.code === nodo.code)).toBe(true);
    const conContexto = await withTx((tx) => withTenantContext(tx, MARIA, (t) => taxonomia.listarTaxonomia(t)));
    expect(conContexto.some((n) => n.code === nodo.code)).toBe(true);
  });

  // ──────────────────────────────────────────────────── indicator_definition

  it("una definición no se firma sin la autoridad: la base no toca la fila", async () => {
    // Sin autoridad el UPDATE no falla, afecta a cero filas: el servicio no
    // devuelve una definición firmada y la fila sigue como estaba.
    const sinAutoridad = await withTx((tx) => indicadores.firmarDefinicion(tx, MARIA, CODIGO_INDICADOR)).catch(
      () => undefined,
    );
    expect(sinAutoridad).toBeUndefined();
    expect(
      (await migrador.query(`SELECT status, signed_by FROM indicator_definition WHERE code = $1`, [CODIGO_INDICADOR]))
        .rows[0],
    ).toEqual({ status: "propuesta", signed_by: null });

    const firmada = await withTx((tx) =>
      withPlatformContext(tx, CARLA_VT_IDENTITY, (t) => indicadores.firmarDefinicion(t, CARLA, CODIGO_INDICADOR)),
    );
    expect(firmada.status).toBe("firmada");
    expect(firmada.signed_by).toBe(CARLA_VT_IDENTITY);
  });

  it("y el catálogo de indicadores se sigue leyendo desde el contexto de una organización", async () => {
    const definiciones = await withTx((tx) => indicadores.listarDefiniciones(tx, MARIA));
    expect(definiciones.some((d) => d.code === CODIGO_INDICADOR)).toBe(true);
  });

  it("las tres tablas llevan RLS habilitada y forzada", async () => {
    const filas = (
      await migrador.query<{ relname: string; rls: boolean; forzada: boolean }>(
        `SELECT relname, relrowsecurity AS rls, relforcerowsecurity AS forzada
           FROM pg_class
          WHERE relnamespace = 'public'::regnamespace
            AND relname IN ('security_incident', 'capability_taxonomy', 'indicator_definition')
          ORDER BY relname`,
      )
    ).rows;
    expect(filas).toEqual([
      { relname: "capability_taxonomy", rls: true, forzada: true },
      { relname: "indicator_definition", rls: true, forzada: true },
      { relname: "security_incident", rls: true, forzada: true },
    ]);
  });
});
