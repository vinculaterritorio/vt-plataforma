/**
 * #286 (H-71-08) — las cifras de plataforma no pueden salir en cero con datos.
 *
 * `need` lleva FORCE RLS por organización. Contada o unida sin inquilino, el
 * motor devuelve cero filas y la pantalla de administración pinta un 0 que
 * parece un dato. Las pruebas de `admin.controller.test.ts` sólo miran que el
 * campo exista y sea un número: con 0 pasaban igual.
 *
 * Aquí se compara contra lo que hay: la semilla trae necesidades, así que un
 * total de cero ES el defecto.
 */
import "reflect-metadata";
import { describe, it, expect, afterAll } from "vitest";
import { closePool, withPlatformContext, withTx } from "@vt/auth";
import {
  calculatePlatformMetrics,
  listOrganizationsAdmin,
  DEFINICION_CONTEOS_PLATAFORMA,
} from "./modules/admin/admin.service";
import { MARIA_VT_IDENTITY, ORG_UNACH } from "./mocks/mock-corpus";

describe("#286 · cifras de plataforma bajo RLS", () => {
  afterAll(async () => {
    await closePool();
  });

  it("la lista de organizaciones cuenta las necesidades de cada una, no cero", async () => {
    const { lista, metricas } = await withTx(async (tx) => ({
      lista: await listOrganizationsAdmin(tx, 1, 100),
      metricas: await calculatePlatformMetrics(tx),
    }));

    // La semilla tiene necesidades: si esto es 0, la prueba no mide nada.
    expect(metricas.totalNeeds).toBeGreaterThan(0);

    const unach = lista.data.find((o) => o.organizationId === ORG_UNACH);
    expect(unach?.totalNeeds).toBeGreaterThan(0);

    // Las dos vistas cuentan lo mismo cuando todas las organizaciones caben en
    // la página: la suma por organización es el total de plataforma.
    expect(lista.meta.total).toBeLessThanOrEqual(100);
    const suma = lista.data.reduce((a, o) => a + (o.totalNeeds ?? 0), 0);
    expect(suma).toBe(metricas.totalNeeds);
  });

  /*
   * #315 — los cuatro conteos se parecen a M-01…M-04 y no lo son. La respuesta
   * lo dice ella misma, y lo que dice se comprueba contra la base: un texto
   * que describe una consulta es tan falso como un rótulo si la consulta hace
   * otra cosa.
   */
  it("la respuesta dice qué es cada conteo: bruto, sin ventana, sin exclusiones", async () => {
    const metricas = await withTx((tx) => calculatePlatformMetrics(tx));
    expect(metricas.definicion).toBe(DEFINICION_CONTEOS_PLATAFORMA);
    expect(metricas.definicion).toMatchObject({
      naturaleza: "conteo_bruto",
      ventana: "ninguna",
      exclusiones: "ninguna",
    });
    for (const [campo, metrica] of [
      ["totalNeeds", "M-03"],
      ["totalChallenges", "M-04"],
      ["totalUsers", "M-02"],
      ["totalOrganizations", "M-01"],
    ] as const) {
      expect(metricas.definicion[campo].toLowerCase(), campo).toContain(`no es ${metrica.toLowerCase()}`);
    }
    expect(metricas.definicion.totalUsers).toMatch(/revocadas/);
  });

  it("totalUsers es lo que su definición dice: identidades con membresía en CUALQUIER estado", async () => {
    // Con la autoridad de plataforma, que es con la que corre la ruta: sin
    // ella `membership` no se lee desde la 0075.
    const { metricas, todas, activas } = await withTx((tx) =>
      withPlatformContext(tx, MARIA_VT_IDENTITY, async (t) => {
        const contar = async (sql: string) => {
          const r = (await t.query(sql)) as unknown as { rows?: { n: number }[] } | { n: number }[];
          return Number((Array.isArray(r) ? r : (r.rows ?? []))[0]?.n ?? 0);
        };
        return {
          metricas: await calculatePlatformMetrics(t),
          todas: await contar(`SELECT count(DISTINCT vt_identity_id)::int AS n FROM membership`),
          activas: await contar(
            `SELECT count(DISTINCT vt_identity_id)::int AS n FROM membership WHERE status = 'active'`,
          ),
        };
      }),
    );
    expect(todas, "sin membresías legibles la prueba no mide nada").toBeGreaterThan(0);
    expect(metricas.totalUsers).toBe(todas);
    // No es «con membresía activa», y mucho menos «usuarios activos».
    expect(metricas.totalUsers).toBeGreaterThanOrEqual(activas);
  });

  it("no deja el inquilino fijado al terminar", async () => {
    const despues = await withTx(async (tx) => {
      await listOrganizationsAdmin(tx, 1, 100);
      const r = (await tx.query(
        `SELECT current_setting('vt.organization_id', true) AS org`,
      )) as unknown as { rows?: { org: string | null }[] } | { org: string | null }[];
      const filas = Array.isArray(r) ? r : (r.rows ?? []);
      return filas[0]?.org ?? "";
    });
    expect(despues).toBe("");
  });
});
