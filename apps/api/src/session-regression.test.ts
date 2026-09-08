import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import {
  MARIA_VT_IDENTITY, ORG_UNACH, ORG_ANDES_SPA,
  MEMBERSHIP_MARIA_UNACH, MEMBERSHIP_MARIA_ANDES_REVOKED,
  MEMBERSHIP_RODRIGO_AGRICOLA,
} from "./mocks/mock-corpus";

describe("S-001/S-003 VT-SEC-API-001/VT-IAM-RF-011: sesión canónica", () => {
  let app: INestApplication;
  let base: string;
  let sessions: SessionService;
  const owned: string[] = [];
  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.listen(0, "127.0.0.1");
    base = await app.getUrl();
    sessions = app.get(SessionService);
  });
  afterAll(async () => {
    for (const sid of owned) await sessions.destroySession(sid);
    await app.close();
    await closePool();
  });
  const get = (path: string, sid: string) => fetch(`${base}/api/v1${path}`, {
    headers: { cookie: `vt_sid=${sid}` },
  });
  async function fixture(membershipId: string, organizationId = ORG_UNACH) {
    const sid = randomUUID();
    owned.push(sid);
    await sessions.registerFixture(sid, {
      identityId: MARIA_VT_IDENTITY, membershipId, organizationId,
      role: "representante_empresarial",
    });
    return sid;
  }
  it("createSession → middleware → session; revocación desde otra instancia → 401", async () => {
    const sid = await sessions.createSession(MARIA_VT_IDENTITY);
    owned.push(sid);
    const response = await get("/session", sid);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ identityId: MARIA_VT_IDENTITY, activeContext: null });
    await new SessionService().destroySession(sid);
    expect((await get("/session", sid)).status).toBe(401);
  });
  it("expiración no se renueva leyendo la cookie", async () => {
    const sid = await sessions.createSession(MARIA_VT_IDENTITY, -1);
    owned.push(sid);
    expect((await get("/session", sid)).status).toBe(401);
  });
  it("una cookie prefijada, truncada o duplicada no autentica", async () => {
    const sid = await sessions.createSession(MARIA_VT_IDENTITY);
    owned.push(sid);
    for (const cookie of [`other_vt_sid=${sid}`, `vt_sid=${sid}extra`, `vt_sid=${sid}; vt_sid=${sid}`]) {
      const response = await fetch(`${base}/api/v1/session`, { headers: { cookie } });
      expect(response.status).toBe(401);
    }
  });
  it("el rol actual prevalece sobre el rol cacheado", async () => {
    const sid = await fixture(MEMBERSHIP_MARIA_UNACH);
    expect((await sessions.getSession(sid))?.role).toBe("gestor_institucional");
    const response = await fetch(`${base}/api/v1/needs`, {
      method: "POST", headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json" },
      body: JSON.stringify({ title: "No debe crearse con rol cacheado" }),
    });
    expect(response.status).toBe(403);
  });
  it.each([
    [MEMBERSHIP_MARIA_ANDES_REVOKED, ORG_ANDES_SPA],
    [MEMBERSHIP_RODRIGO_AGRICOLA, ORG_UNACH],
  ])("membresía revocada o ajena %s no habilita dominio", async (membership, org) => {
    const sid = await fixture(membership, org);
    const response = await get("/needs", sid);
    expect(response.status).toBe(403);
    expect((await sessions.getSession(sid))?.organizationId).toBeUndefined();
  });
});
