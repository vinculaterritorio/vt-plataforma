/**
 * Tests unitarios de challenge.service — VS-01.
 * Verifican auditoría en edición de borrador.
 */
import { describe, it, expect } from "vitest";
import type { RequestContext } from "@vt/contracts";
import { editarBorrador } from "./challenge.service";

const ctx: RequestContext = {
  requestId: "req-1",
  correlationId: "corr-1",
  identityId: "id-rodrigo",
  membershipId: "m-1",
  organizationId: "org-B",
  role: "representante_empresarial",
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

const challengeRow = (over: Record<string, unknown> = {}) => ({
  id: "ch-1",
  organization_id: "org-B",
  need_id: null,
  created_by: "id-rodrigo",
  title: "Original",
  objective: "obj",
  scope: null,
  status: "draft",
  visibility: "private",
  ...over,
});

describe("editarBorrador (challenge)", () => {
  it("T6: audita ChallengeUpdated cuando se edita título", async () => {
    const tx = fakeTx((sql) => {
      if (sql.includes("SELECT * FROM challenge")) return [challengeRow()];
      if (sql.includes("UPDATE challenge")) return [challengeRow({ title: "Actualizado" })];
      return [];
    });

    await editarBorrador(tx, ctx, "ch-1", { title: "Actualizado" });

    const auds = tx.calls.filter((c) => c.sql.includes("INSERT INTO audit_event"));
    expect(auds).toHaveLength(1);
    expect(auds[0]!.params).toContain("ChallengeUpdated");
    const detail = JSON.parse(auds[0]!.params[6] as string);
    expect(detail).toEqual({ subjectId: "ch-1" });
  });

  it("no puede editarse si no está en draft", async () => {
    const tx = fakeTx(() => [challengeRow({ status: "published" })]);
    const { DomainError } = await import("@vt/contracts");
    await expect(editarBorrador(tx, ctx, "ch-1", { title: "Fallo" })).rejects.toBeInstanceOf(DomainError);
  });
});
