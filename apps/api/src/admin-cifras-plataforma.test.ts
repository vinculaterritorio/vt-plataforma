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
import { closePool, withTx } from "@vt/auth";
import { calculatePlatformMetrics, listOrganizationsAdmin } from "./modules/admin/admin.service";
import { ORG_UNACH } from "./mocks/mock-corpus";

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
