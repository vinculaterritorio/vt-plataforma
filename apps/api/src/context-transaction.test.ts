import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import type { Request } from "express";
import { SessionService, closePool, getPool, withTx } from "@vt/auth";
import { ContextController } from "./controllers/context.controller";
import * as audit from "./modules/audit/audit.service";
import { MARIA_VT_IDENTITY, MEMBERSHIP_MARIA_UNACH, ORG_UNACH,
  MEMBERSHIP_RODRIGO_AGRICOLA, ORG_AGRICOLA_LAS_VEGAS,
  MEMBERSHIP_MARIA_ANDES_REVOKED, ORG_ANDES_SPA } from "./mocks/mock-corpus";

describe("S-003: sesión y auditoría atómicas (PG)", () => {
  const service = new SessionService();
  const controller = new ContextController(service);
  const sids: string[] = [];
  const request = (sid: string) => ({
    headers: { cookie: `vt_sid=${sid}` },
    context: { identityId: MARIA_VT_IDENTITY, organizationId: "", membershipId: "",
      role: "", scope: [], correlationId: randomUUID(), requestId: randomUUID() },
  }) as unknown as Request;
  const create = async () => {
    const sid = await service.createSession(MARIA_VT_IDENTITY);
    sids.push(sid);
    return sid;
  };
  afterEach(() => vi.restoreAllMocks());
  afterAll(async () => {
    for (const sid of sids) await service.destroySession(sid);
    await closePool();
  });

  it("sesión eliminada entre lectura y activación rechaza sin evento", async () => {
    const sid = await create();
    const req = request(sid);
    await service.destroySession(sid);
    const spy = vi.spyOn(audit, "registrarEvento");
    await expect(controller.activateContext({ membershipId: MEMBERSHIP_MARIA_UNACH }, req))
      .rejects.toMatchObject({ status: 403 });
    expect(spy).not.toHaveBeenCalled();
    expect((req as any).context.organizationId).toBe("");
  });

  it("fallo de auditoría revierte actualización de sesión y contexto", async () => {
    const sid = await create();
    const req = request(sid);
    vi.spyOn(audit, "registrarEvento").mockRejectedValueOnce(new Error("audit unavailable"));
    await expect(controller.activateContext({ membershipId: MEMBERSHIP_MARIA_UNACH }, req))
      .rejects.toThrow("audit unavailable");
    const result = await getPool().query("SELECT organization_id, membership_id FROM session WHERE sid = $1", [sid]);
    expect(result.rows[0]).toEqual({ organization_id: null, membership_id: null });
    expect((req as any).context.organizationId).toBe("");
  });

  it("la escritura rechaza membresía ajena y rol alterado", async () => {
    const sid = await create();
    expect(await service.setContext(sid, ORG_AGRICOLA_LAS_VEGAS,
      MEMBERSHIP_RODRIGO_AGRICOLA, "representante_empresarial")).toBe(false);
    expect(await service.setContext(sid, ORG_UNACH,
      MEMBERSHIP_MARIA_UNACH, "representante_empresarial")).toBe(false);
    expect(await service.setContext(sid, ORG_UNACH,
      MEMBERSHIP_MARIA_UNACH, "gestor_institucional")).toBe(true);
  });

  it("setContext bajo withTx: válido cuenta filas; inexistente y revocada fail-closed", async () => {
    const sidOk = await create();
    const ok = await withTx((tx) =>
      service.setContext(sidOk, ORG_UNACH, MEMBERSHIP_MARIA_UNACH, "gestor_institucional", tx),
    );
    expect(ok).toBe(true);
    const persisted = await getPool().query(
      "SELECT membership_id FROM session WHERE sid = $1",
      [sidOk],
    );
    expect(persisted.rows[0]?.membership_id).toBe(MEMBERSHIP_MARIA_UNACH);

    const sidDenied = await create();
    const missing = "00000000-0000-4000-8000-000000000099";
    await withTx(async (tx) => {
      expect(await service.setContext(sidDenied, ORG_UNACH, missing, "gestor_institucional", tx)).toBe(false);
      expect(await service.setContext(
        sidDenied, ORG_ANDES_SPA, MEMBERSHIP_MARIA_ANDES_REVOKED, "gestor_institucional", tx,
      )).toBe(false);
    });
    const unchanged = await getPool().query(
      "SELECT membership_id, organization_id FROM session WHERE sid = $1",
      [sidDenied],
    );
    expect(unchanged.rows[0]).toEqual({ membership_id: null, organization_id: null });
  });
});
