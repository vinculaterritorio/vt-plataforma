/**
 * Taxonomía de capacidades — RF-002. Lo que se prueba aquí es sobre todo lo que
 * la base NO puede impedir: un ciclo a -> b -> a. El CHECK sólo evita que un
 * nodo sea su propio padre, y un ciclo de dos cuelga cualquier recorrido.
 */
import { describe, it, expect } from "vitest";
import type { RequestContext } from "@vt/contracts";
import { crearNodo, moverNodo, listarTaxonomia } from "./taxonomy.service";

const ctx = { identityId: "id-1", organizationId: "org-A" } as unknown as RequestContext;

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

const vacio = () => [] as unknown[];

describe("crear categoría (RF-002)", () => {
  it("normaliza el código a minúsculas", async () => {
    const tx = fakeTx((sql) => (sql.includes("INSERT") ? [{ id: "n1" }] : []));
    await crearNodo(tx, ctx, { code: "AgroIndustria", label: "Agroindustria" });
    const ins = tx.calls.find((c) => c.sql.includes("INSERT"))!;
    expect(ins.params[0]).toBe("agroindustria");
  });

  it("un código con espacios, acentos o demasiado corto es 400", async () => {
    for (const code of ["agro industria", "agroindustría", "A", ""]) {
      const tx = fakeTx(vacio);
      await expect(crearNodo(tx, ctx, { code, label: "X" }), code).rejects.toMatchObject({
        code: "VT_VALIDATION_FAILED",
      });
    }
  });

  it("sin etiqueta legible no hay categoría", async () => {
    const tx = fakeTx(vacio);
    await expect(crearNodo(tx, ctx, { code: "agro", label: "  " })).rejects.toMatchObject({
      code: "VT_VALIDATION_FAILED",
    });
  });

  it("un código repetido es 409, no el error del índice único", async () => {
    // Dejar que reviente el UNIQUE filtraría el nombre del índice, que es una
    // fuga de esquema (B3 §32).
    const tx = fakeTx((sql) => (sql.includes("WHERE code") ? [{ x: 1 }] : []));
    await expect(crearNodo(tx, ctx, { code: "agro", label: "Agro" })).rejects.toMatchObject({
      code: "VT_CONFLICT",
    });
  });

  it("un padre inexistente es 404 antes de la clave foránea", async () => {
    const tx = fakeTx(vacio);
    await expect(
      crearNodo(tx, ctx, { code: "agro", label: "Agro", parentId: "fantasma" }),
    ).rejects.toMatchObject({ code: "VT_NOT_FOUND" });
  });
});

describe("mover categoría: los ciclos", () => {
  /*
   * Ids con forma de uuid desde #284: el padre se comprueba con el guardián de
   * `common/uuid`, y un «z» no es un id que pueda existir.
   */
  const a = "00000000-0000-4000-8000-00000000000a";
  const b = "00000000-0000-4000-8000-00000000000b";
  const c = "00000000-0000-4000-8000-00000000000c";
  const z = "00000000-0000-4000-8000-00000000000f";

  /** Responde como la base para un árbol dado por su mapa de padres. */
  const arbol = (padres: Record<string, string | null>) =>
    fakeTx((sql, params) => {
      // El recorrido hacia la raíz es UNA consulta recursiva desde el CONTRA
      // de #314 (R2): se responde como la base, con su guarda de ciclo.
      if (sql.includes("WITH RECURSIVE")) {
        const [candidato, desde] = [String(params[0]), String(params[1])];
        const vistos = new Set<string>();
        let actual: string | null = desde in padres ? desde : null;
        while (actual && !vistos.has(actual)) {
          if (actual === candidato) return [{ desciende: true }];
          vistos.add(actual);
          actual = padres[actual] ?? null;
        }
        return [{ desciende: false }];
      }
      if (sql.includes("SELECT parent_id")) {
        return [{ parent_id: padres[String(params[0])] ?? null }];
      }
      if (sql.includes("SELECT 1 FROM capability_taxonomy WHERE id")) {
        return String(params[0]) in padres ? [{ x: 1 }] : [];
      }
      return [{ id: params[0] }];
    });

  it("colgar de sí misma es 400", async () => {
    const tx = arbol({ [a]: null });
    await expect(moverNodo(tx, ctx, a, a)).rejects.toMatchObject({
      code: "VT_VALIDATION_FAILED",
    });
  });

  it("colgar de una descendiente es 400: el CHECK no lo ve", async () => {
    // a es padre de b, y b de c. Mover a bajo c cerraría el ciclo a -> b -> c -> a.
    const tx = arbol({ [a]: null, [b]: a, [c]: b });
    await expect(moverNodo(tx, ctx, a, c)).rejects.toMatchObject({
      code: "VT_VALIDATION_FAILED",
    });
  });

  it("mover a una rama que no es suya sí se puede", async () => {
    // El lado que debe pasar: sin él, lo anterior se cumpliría prohibiendo mover.
    const tx = arbol({ [a]: null, [b]: a, [c]: b, [z]: null });
    await expect(moverNodo(tx, ctx, c, z)).resolves.toBeDefined();
  });

  it("desprender del padre —parentId null— siempre se puede", async () => {
    const tx = arbol({ [a]: null, [b]: a });
    await expect(moverNodo(tx, ctx, b, null)).resolves.toBeDefined();
  });

  it("mover una categoría que no existe es 404", async () => {
    const tx = arbol({ [a]: null });
    await expect(moverNodo(tx, ctx, "fantasma", null)).rejects.toMatchObject({
      code: "VT_NOT_FOUND",
    });
  });

  it("colgar de un padre que no existe es 404 y no llega al UPDATE (H-71-06, #284)", async () => {
    const fantasma = "00000000-0000-4000-8000-0000000000ee";
    for (const padre of [fantasma, "no-es-un-uuid"]) {
      const tx = arbol({ [a]: null, [b]: a });
      await expect(moverNodo(tx, ctx, b, padre), padre).rejects.toMatchObject({
        code: "VT_NOT_FOUND",
        message: expect.stringMatching(/Elige otra/),
      });
      expect(tx.calls.some((llamada) => llamada.sql.includes("UPDATE"))).toBe(false);
    }
  });
});

describe("listar", () => {
  it("no fija tenant: la tabla no tiene RLS y se llama desde plataforma", async () => {
    // Fijar una organización inexistente rompería la conexión para lo siguiente
    // que la use.
    const tx = fakeTx(() => [{ id: "n1", code: "agro", label: "Agro", parent_id: null }]);
    await listarTaxonomia(tx);
    expect(tx.calls.some((c) => c.sql.includes("set_config"))).toBe(false);
  });
});
