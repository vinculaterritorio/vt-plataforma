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
import { crearNecesidad, guardarBorrador, convertirEnDesafio } from "./need.service";

/** UUID real: withTenantContext (L-096) blanquea no-UUID para no abortar vt_current_org(). */
const ORG_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ORG_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const ctx: RequestContext = {
  requestId: "req-1",
  correlationId: "corr-1",
  identityId: "id-maria",
  membershipId: "m-1",
  organizationId: ORG_A,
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
  id: "need-1", organization_id: ORG_A, created_by: "id-maria", title: "t",
  description: "d", original_text: "d", territory: null, status: "draft",
  visibility: "private", ...over,
});

describe("crearNecesidad", () => {
  it("T1: fija vt.organization_id local a la transacción antes de tocar need", async () => {
    const tx = fakeTx((sql) => (sql.includes("INSERT INTO need") ? [needRow()] : []));
    await crearNecesidad(tx, ctx, { title: "t", description: "d" });
    expect(tx.calls[0]!.sql).toContain("set_config('vt.organization_id'");
    expect(tx.calls[0]!.params[0]).toBe(ORG_A);
    expect(tx.calls[0]!.sql).toMatch(/set_config\('vt\.organization_id',\s*\$1,\s*true\)/);
    const idx = tx.calls.findIndex((c) => c.sql.includes("INSERT INTO need"));
    expect(idx).toBeGreaterThan(0);
  });

  it("T2: organization_id viene de ctx aunque el input lo contrabandee", async () => {
    const tx = fakeTx((sql) => (sql.includes("INSERT INTO need") ? [needRow()] : []));
    const malicioso = { title: "t", organizationId: ORG_B, organization_id: ORG_B } as never;
    await crearNecesidad(tx, ctx, malicioso);
    const ins = tx.calls.find((c) => c.sql.includes("INSERT INTO need"))!;
    expect(ins.params[0]).toBe(ORG_A);
    expect(ins.params).not.toContain(ORG_B);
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
