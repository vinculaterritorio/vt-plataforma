/**
 * VT-M01-RF-002 (P0) — lo que este servicio decide, que es poco a propósito.
 *
 * Las cinco reglas de VT-US-0013 las impone la migración 0038 y se atacan en
 * `db/tests/m01-unidades-jerarquicas.sql`, contra una base de verdad. Aquí se
 * mide lo que un SQL no ve: que el mensaje que le llega a una persona diga qué
 * pasó, que la organización salga del contexto y nunca del cuerpo, y que un
 * nombre de restricción de PostgreSQL no se escape al cliente.
 */
import { describe, it, expect } from "vitest";
import type { RequestContext } from "@vt/contracts";
import { crearUnidad, desactivarUnidad, listarUnidades } from "./unit.service";

const ctx = {
  identityId: "ident-1",
  organizationId: "org-A",
  correlationId: "corr-1",
} as unknown as RequestContext;

function fakeTx(responder: (sql: string, params: unknown[]) => unknown[]) {
  const calls: { sql: string; params: unknown[] }[] = [];
  return {
    calls,
    query(sql: string, params: unknown[] = []) {
      calls.push({ sql, params });
      return Promise.resolve(responder(sql, params));
    },
  };
}

const FILA = {
  id: "u-1",
  organization_id: "org-A",
  parent_id: null,
  name: "Facultad",
  depth: 1,
  status: "active",
  created_at: "2026-09-06T00:00:00.000Z",
};

describe("crear una unidad", () => {
  it("un nombre en blanco es 400 y no llega a tocar la base", async () => {
    for (const name of ["", "   ", undefined]) {
      const tx = fakeTx(() => []);
      await expect(crearUnidad(tx, ctx, { name }), String(name)).rejects.toMatchObject({
        code: "VT_VALIDATION_FAILED",
      });
      expect(tx.calls.some((c) => c.sql.includes("INSERT INTO unit"))).toBe(false);
    }
  });

  it("la organización sale del contexto, nunca del cuerpo (ADR-026)", async () => {
    const tx = fakeTx((sql) => (sql.includes("INSERT INTO unit") ? [FILA] : []));
    await crearUnidad(tx, ctx, {
      name: "Facultad",
      // Un cuerpo hostil: si esto llegara al INSERT, la unidad nacería en otro tenant.
      ...({ organizationId: "org-INTRUSA" } as Record<string, unknown>),
    });
    const ins = tx.calls.find((c) => c.sql.includes("INSERT INTO unit"))!;
    expect(ins.params[0]).toBe("org-A");
  });

  it("un padre que no se ve es 404 y no 403: con RLS, lo de otra organización no existe", async () => {
    const tx = fakeTx(() => []);
    await expect(
      crearUnidad(tx, ctx, { name: "Departamento", parentId: "u-de-otra-org" }),
    ).rejects.toMatchObject({ code: "VT_NOT_FOUND" });
  });

  it("no se cuelga una unidad nueva de una desactivada", async () => {
    const tx = fakeTx((sql) =>
      sql.includes("SELECT id, depth, status") ? [{ id: "u-1", depth: 1, status: "inactive" }] : [],
    );
    await expect(
      crearUnidad(tx, ctx, { name: "Departamento", parentId: "u-1" }),
    ).rejects.toMatchObject({ code: "VT_CONFLICT" });
  });

  it("deja evento de auditoría con la profundidad que calculó el motor", async () => {
    const tx = fakeTx((sql) => {
      if (sql.includes("SELECT id, depth, status")) return [{ id: "u-0", depth: 2, status: "active" }];
      if (sql.includes("INSERT INTO unit")) return [{ ...FILA, depth: 3, parent_id: "u-0" }];
      return [];
    });
    await crearUnidad(tx, ctx, { name: "Laboratorio", parentId: "u-0" });
    const ev = tx.calls.find((c) => c.sql.includes("INSERT INTO audit_event"))!;
    expect(ev.params[2]).toBe("UnitCreated");
    expect(String(ev.params[6])).toContain('"depth":3');
  });
});

describe("los errores del motor, traducidos", () => {
  // El padre EXISTE en estos casos: lo que se está midiendo es qué pasa cuando
  // el motor rechaza el INSERT, no el pre-chequeo de más arriba.
  const seRompeCon = (mensaje: string) =>
    fakeTx((sql) => {
      if (sql.includes("INSERT INTO unit")) throw new Error(mensaje);
      if (sql.includes("SELECT id, depth, status")) return [{ id: "u-5", depth: 5, status: "active" }];
      return [];
    });

  it("el sexto nivel es 409 y el cliente no ve el nombre de la restricción", async () => {
    const tx = seRompeCon(
      'new row for relation "unit" violates check constraint "unit_profundidad_controlada"',
    );
    const error = await crearUnidad(tx, ctx, { name: "N6", parentId: "u-5" }).catch((e) => e);
    expect(error.code).toBe("VT_CONFLICT");
    expect(error.message).toContain("cinco niveles");
    // B3 §32: ni nombre de restricción, ni de tabla, ni SQL.
    expect(error.message).not.toContain("unit_profundidad_controlada");
    expect(error.message).not.toContain("check constraint");
  });

  it("dos hermanas con el mismo nombre es 409 y dice cuál", async () => {
    const tx = seRompeCon(
      'duplicate key value violates unique constraint "unit_nombre_unico_entre_hermanas"',
    );
    const error = await crearUnidad(tx, ctx, { name: "Alimentos", parentId: "u-1" }).catch((e) => e);
    expect(error.code).toBe("VT_CONFLICT");
    expect(error.message).toContain("Alimentos");
    expect(error.message).not.toContain("unique constraint");
  });

  it("lo que no sabe traducir lo deja pasar tal cual, sin disfrazarlo de 409", async () => {
    const tx = seRompeCon("connection terminated unexpectedly");
    const error = await crearUnidad(tx, ctx, { name: "X" }).catch((e) => e);
    expect(error.code).toBeUndefined();
    expect(error.message).toBe("connection terminated unexpectedly");
  });
});

describe("desactivar dice qué pasa con las dependientes (regla 4)", () => {
  it("con hijas activas es 409 y las NOMBRA, que es lo que pide el requisito", async () => {
    const tx = fakeTx((sql) => {
      if (sql.includes("SELECT id, status")) return [{ id: "u-1", status: "active" }];
      if (sql.includes("AND status = 'active'")) return [{ name: "Alimentos" }, { name: "Riego" }];
      return [];
    });
    const error = await desactivarUnidad(tx, ctx, "u-1").catch((e) => e);
    expect(error.code).toBe("VT_CONFLICT");
    expect(error.message).toContain("Alimentos");
    expect(error.message).toContain("Riego");
    expect(tx.calls.some((c) => c.sql.includes("UPDATE unit"))).toBe(false);
  });

  it("EL LADO QUE DEBE PASAR: una hoja se desactiva y deja su evento", async () => {
    const tx = fakeTx((sql) => {
      if (sql.includes("SELECT id, status")) return [{ id: "u-9", status: "active" }];
      if (sql.includes("UPDATE unit")) return [{ ...FILA, id: "u-9", status: "inactive" }];
      return [];
    });
    const fila = await desactivarUnidad(tx, ctx, "u-9");
    expect(fila.status).toBe("inactive");
    const ev = tx.calls.find((c) => c.sql.includes("INSERT INTO audit_event"))!;
    expect(ev.params[2]).toBe("UnitDeactivated");
  });

  it("desactivar una ya desactivada no vuelve a escribir ni a auditar", async () => {
    const tx = fakeTx((sql) =>
      sql.includes("SELECT id, status") ? [{ id: "u-9", status: "inactive" }] : [],
    );
    await desactivarUnidad(tx, ctx, "u-9");
    expect(tx.calls.some((c) => c.sql.includes("UPDATE unit"))).toBe(false);
    expect(tx.calls.some((c) => c.sql.includes("INSERT INTO audit_event"))).toBe(false);
  });

  it("una unidad que no se ve es 404", async () => {
    const tx = fakeTx(() => []);
    await expect(desactivarUnidad(tx, ctx, "u-fantasma")).rejects.toMatchObject({
      code: "VT_NOT_FOUND",
    });
  });
});

describe("listar la estructura (regla 5)", () => {
  it("no filtra por estado: ocultar las inactivas dejaría huecos en el árbol", async () => {
    const tx = fakeTx(() => []);
    await listarUnidades(tx, ctx);
    const sel = tx.calls.find((c) => c.sql.includes("FROM unit"))!;
    expect(sel.sql).not.toContain("status =");
    expect(sel.sql).toContain("ORDER BY depth");
  });

  it("fija el tenant antes de leer", async () => {
    const tx = fakeTx(() => []);
    await listarUnidades(tx, ctx);
    expect(tx.calls[0]!.sql).toContain("set_config('vt.organization_id'");
    expect(tx.calls[0]!.params[0]).toBe("org-A");
  });
});
