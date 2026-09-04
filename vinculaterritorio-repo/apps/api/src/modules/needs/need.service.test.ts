/**
 * Tests unitarios de need.service — VS-01.
 * Verifican las reglas inviolables con un Tx falso que captura cada query:
 *  T1 contexto de tenant fijado ANTES de toda query de dominio (ADR-042)
 *  T2 organization_id sale de ctx aunque el input intente contrabandearlo (VT-TST-VS01-013)
 *  T3 la creación audita NeedCreated y el detail no lleva texto libre (S-008, D5 §2.2)
 *  T4 convertir dos veces → VT_NEED_ALREADY_CONVERTED (S-007)
 *  T5 el guardado ordinario jamás toca original_text ni visibility (S-005)
 */
import { describe, it, expect } from "vitest";
import type { RequestContext } from "@vt/contracts";
import { DomainError } from "@vt/contracts";
import { crearNecesidad, guardarBorrador, convertirEnDesafio, listarNecesidades, auditar } from "./need.service";

const ctx: RequestContext = {
  requestId: "req-1",
  correlationId: "corr-1",
  identityId: "id-maria",
  membershipId: "m-1",
  organizationId: "org-A",
  role: "gestor_institucional",
  scope: [],
};

interface Call { sql: string; params: unknown[] }

function fakeTx(responder: (sql: string, n: number) => unknown[]) {
  const calls: Call[] = [];
  return {
    calls,
    query(sql: string, params: unknown[] = []) {
      calls.push({ sql, params });
      return Promise.resolve(responder(sql, calls.length));
    },
  };
}

const needRow = (over: Record<string, unknown> = {}) => ({
  id: "need-1", organization_id: "org-A", created_by: "id-maria", title: "t",
  description: "d", original_text: "d", territory: null, status: "draft",
  visibility: "private", ...over,
});

describe("crearNecesidad", () => {
  it("T1: fija vt.organization_id local a la transacción antes de tocar need", async () => {
    const tx = fakeTx((sql) => (sql.includes("INSERT INTO need") ? [needRow()] : []));
    await crearNecesidad(tx, ctx, { title: "t", description: "d" });
    expect(tx.calls[0]!.sql).toContain("set_config('vt.organization_id'");
    expect(tx.calls[0]!.params[0]).toBe("org-A");
    const idx = tx.calls.findIndex((c) => c.sql.includes("INSERT INTO need"));
    expect(idx).toBeGreaterThan(0);
  });

  it("T2: organization_id viene de ctx aunque el input lo contrabandee", async () => {
    const tx = fakeTx((sql) => (sql.includes("INSERT INTO need") ? [needRow()] : []));
    const malicioso = { title: "t", organizationId: "org-B", organization_id: "org-B" } as never;
    await crearNecesidad(tx, ctx, malicioso);
    const ins = tx.calls.find((c) => c.sql.includes("INSERT INTO need"))!;
    expect(ins.params[0]).toBe("org-A");
    expect(ins.params).not.toContain("org-B");
  });

  it("T3: audita NeedCreated con detail de solo IDs (sin texto libre)", async () => {
    const tx = fakeTx((sql) => (sql.includes("INSERT INTO need") ? [needRow()] : []));
    await crearNecesidad(tx, ctx, { title: "t", description: "texto sensible de la persona" });
    const aud = tx.calls.find((c) => c.sql.includes("INSERT INTO audit_event"))!;
    expect(aud.params).toContain("NeedCreated");
    const detail = JSON.parse(aud.params[6] as string);
    expect(Object.keys(detail)).toEqual(["subjectId"]);
    expect(JSON.stringify(detail)).not.toContain("texto sensible");
  });
});

describe("convertirEnDesafio", () => {
  it("T4: una need ya convertida lanza VT_NEED_ALREADY_CONVERTED", async () => {
    const tx = fakeTx((sql) => (sql.includes("FOR UPDATE") ? [needRow({ status: "converted" })] : []));
    await expect(convertirEnDesafio(tx, ctx, "need-1", {})).rejects.toMatchObject({
      code: "VT_NEED_ALREADY_CONVERTED",
    });
  });

  it("T4b: la conversión crea challenge vinculado, marca converted y audita dos eventos", async () => {
    const tx = fakeTx((sql) => {
      if (sql.includes("FOR UPDATE")) return [needRow()];
      if (sql.includes("INSERT INTO challenge")) return [{ id: "ch-1", need_id: "need-1", status: "draft" }];
      return [];
    });
    const ch = await convertirEnDesafio(tx, ctx, "need-1", { objective: "o" });
    expect(ch.need_id).toBe("need-1");
    expect(tx.calls.some((c) => c.sql.includes("SET status = 'converted'"))).toBe(true);
    const auds = tx.calls.filter((c) => c.sql.includes("INSERT INTO audit_event"));
    expect(auds).toHaveLength(2);
  });
});

describe("guardarBorrador", () => {
  it("T5: el UPDATE no menciona original_text ni visibility ni organization_id", async () => {
    const tx = fakeTx((sql) => (sql.includes("SELECT * FROM need") || sql.includes("UPDATE need") ? [needRow()] : []));
    await guardarBorrador(tx, ctx, "need-1", { title: "nuevo" });
    const upd = tx.calls.find((c) => c.sql.includes("UPDATE need"))!;
    expect(upd.sql).not.toContain("original_text");
    expect(upd.sql).not.toContain("visibility");
    expect(upd.sql).not.toContain("organization_id");
  });

  it("inexistente/no autorizado → VT_NOT_FOUND indistinguible (B3 §33)", async () => {
    const tx = fakeTx(() => []);
    await expect(guardarBorrador(tx, ctx, "ajena", {})).rejects.toBeInstanceOf(DomainError);
    await expect(guardarBorrador(tx, ctx, "ajena", {})).rejects.toMatchObject({ code: "VT_NOT_FOUND" });
  });
});

/**
 * T6 — Filtros del listado (VT-M03-RF-008, S-004, S-009/CF3-3).
 *
 * El endpoint aceptaba `?status=` y `?q=` en el contrato y en el frontend, y
 * la API los ignoraba: devolvía el tenant entero y respondía 200 a un status
 * inexistente. Un filtro que no filtra es peor que uno ausente — quien lo usa
 * cree estar viendo un subconjunto.
 *
 * Las dos reglas que importan y que no son obvias:
 *   - Un status fuera del CHECK de la tabla es 400, no una lista vacía. Una
 *     lista vacía es indistinguible de "no hay ninguna" y esconde la errata.
 *   - `q` viaja SIEMPRE como parámetro. Interpolarlo daría a cualquiera con
 *     sesión un SELECT arbitrario dentro de su propio tenant, y las políticas
 *     RLS no protegen de un OR en el WHERE.
 */
describe("listarNecesidades — filtros", () => {
  const filas = () => [needRow()];

  it("T6a: sin filtros no añade condiciones al WHERE", async () => {
    const tx = fakeTx((sql) => (sql.includes("FROM need") ? filas() : []));
    await listarNecesidades(tx, ctx);
    const sel = tx.calls.find((c) => c.sql.includes("FROM need"))!;
    expect(sel.sql).not.toContain("status =");
    expect(sel.sql).not.toContain("ILIKE");
    expect(sel.params).toEqual([]);
  });

  it("T6b: status válido filtra y viaja como parámetro", async () => {
    const tx = fakeTx((sql) => (sql.includes("FROM need") ? filas() : []));
    await listarNecesidades(tx, ctx, { status: "converted" });
    const sel = tx.calls.find((c) => c.sql.includes("FROM need"))!;
    expect(sel.sql).toContain("status =");
    expect(sel.params).toContain("converted");
    expect(sel.sql).not.toContain("converted");
  });

  it("T6c: status inválido es 400, no una lista vacía silenciosa", async () => {
    const tx = fakeTx(() => []);
    await expect(listarNecesidades(tx, ctx, { status: "colombiana" })).rejects.toBeInstanceOf(
      DomainError,
    );
    await expect(
      listarNecesidades(tx, ctx, { status: "colombiana" }),
    ).rejects.toMatchObject({ code: "VT_VALIDATION_FAILED" });
  });

  it("T6d: los cuatro estados del CHECK de la tabla se aceptan", async () => {
    for (const estado of ["draft", "structured", "converted", "archived"]) {
      const tx = fakeTx((sql) => (sql.includes("FROM need") ? filas() : []));
      await expect(listarNecesidades(tx, ctx, { status: estado })).resolves.toBeDefined();
    }
  });

  it("T6e: q busca en título y descripción, como parámetro", async () => {
    const tx = fakeTx((sql) => (sql.includes("FROM need") ? filas() : []));
    await listarNecesidades(tx, ctx, { q: "frambuesa" });
    const sel = tx.calls.find((c) => c.sql.includes("FROM need"))!;
    expect(sel.sql).toContain("title");
    expect(sel.sql).toContain("description");
    expect(sel.params).toContain("%frambuesa%");
  });

  it("T6f: un q con comillas no sale del parámetro (inyección)", async () => {
    const tx = fakeTx((sql) => (sql.includes("FROM need") ? filas() : []));
    const ataque = "' OR 1=1 --";
    await listarNecesidades(tx, ctx, { q: ataque });
    const sel = tx.calls.find((c) => c.sql.includes("FROM need"))!;
    expect(sel.sql).not.toContain("OR 1=1");
    expect(sel.params).toContain(`%${ataque}%`);
  });

  it("T6g: q y status juntos se combinan con AND", async () => {
    const tx = fakeTx((sql) => (sql.includes("FROM need") ? filas() : []));
    await listarNecesidades(tx, ctx, { status: "draft", q: "miel" });
    const sel = tx.calls.find((c) => c.sql.includes("FROM need"))!;
    expect(sel.sql).toContain("AND");
    expect(sel.params).toEqual(expect.arrayContaining(["draft", "%miel%"]));
  });

  it("T6h: el contexto de tenant se fija antes de listar, con filtros o sin ellos", async () => {
    const tx = fakeTx((sql) => (sql.includes("FROM need") ? filas() : []));
    await listarNecesidades(tx, ctx, { status: "draft" });
    expect(tx.calls[0]!.sql).toContain("set_config('vt.organization_id'");
    const idx = tx.calls.findIndex((c) => c.sql.includes("FROM need"));
    expect(idx).toBeGreaterThan(0);
  });
});

/**
 * T7 — `auditar` fija el contexto de tenant antes de escribir (ADR-042).
 *
 * `audit_event` está bajo RLS con FORCE y su política exige
 * `organization_id = vt_current_org()`. Cuando `auditar` se llama desde una
 * transacción propia —como hace el controlador al registrar
 * AiAssistanceRequested y AiAssistanceUnavailable— nadie había fijado
 * `vt.organization_id`, la política rechazaba el INSERT y el endpoint devolvía
 * 500 en vez de 200 o de 503.
 *
 * Comprobado contra Postgres el 04-09-2026:
 *   sin set_config → ERROR: new row violates row-level security policy
 *   con set_config → INSERT 0 1
 *
 * Dentro de las funciones que ya abren contexto, volver a fijarlo es inocuo:
 * `withTenantContext` sólo ejecuta un `set_config` LOCAL con el mismo valor.
 */
describe("auditar", () => {
  it("T7: fija vt.organization_id antes del INSERT en audit_event", async () => {
    const tx = fakeTx(() => []);
    await auditar(tx, ctx, "AiAssistanceRequested", "need", "need-1", true, { provider: "mock" });

    expect(tx.calls[0]!.sql).toContain("set_config('vt.organization_id'");
    expect(tx.calls[0]!.params[0]).toBe("org-A");

    const ins = tx.calls.findIndex((c) => c.sql.includes("INSERT INTO audit_event"));
    expect(ins, "no hubo INSERT en audit_event").toBeGreaterThan(0);
  });

  it("T7b: la organización auditada sale de ctx, no del argumento", async () => {
    const tx = fakeTx(() => []);
    await auditar(tx, ctx, "AiAssistanceUnavailable", "need", "need-1", true, {
      outcomeCode: "VT_AI_PROVIDER_UNAVAILABLE",
    });
    const ins = tx.calls.find((c) => c.sql.includes("INSERT INTO audit_event"))!;
    expect(ins.params[0]).toBe("org-A");
  });
});
