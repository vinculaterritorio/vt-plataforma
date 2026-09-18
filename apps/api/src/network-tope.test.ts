/**
 * `GET /network` tiene un TOPE — robustez a escala nacional.
 *
 * Sin tope, la red del contexto se devolvía entera: una respuesta llegó a medir
 * 22 MB. A escala nacional, el ecosistema de una organización grande puede tener
 * miles de vínculos, y mandarlos todos tumba al cliente y al proceso. El tope
 * recorta los `edges` en SQL —el motor no llega a materializar los 22 MB— y la
 * respuesta DICE cuántos hay en total (`totalVinculos`) y si se recortó
 * (`truncado`): la ausencia no se disfraza de dato.
 *
 * Read-only: `/network` sólo hace SELECT, así que este archivo puede correr
 * contra una base sembrada sin mutarla (sólo acuña una sesión de prueba).
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { MARIA_VT_IDENTITY, MEMBERSHIP_MARIA_UNACH, ORG_UNACH } from "./mocks/mock-corpus";

const SID = "5f000000-0000-4000-8000-00000000d001";

interface RedHttp {
  nodes: unknown[];
  edges: unknown[];
  totalVinculos: number;
  truncado: boolean;
}

describe("GET /network — tope de vínculos", () => {
  let app: INestApplication;
  let baseUrl: string;
  const antes = process.env.VT_RED_MAX_VINCULOS;

  const red = async (): Promise<RedHttp> =>
    (await (
      await fetch(`${baseUrl}/api/v1/network`, { headers: { cookie: `vt_sid=${SID}` } })
    ).json()) as RedHttp;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await app.listen(0);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;
    const svc = app.get(SessionService);
    await svc.registerFixture(SID, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
    });
  });

  afterAll(async () => {
    if (antes === undefined) delete process.env.VT_RED_MAX_VINCULOS;
    else process.env.VT_RED_MAX_VINCULOS = antes;
    await app.close();
    await closePool();
  });

  it("con el tope en 1, recorta los vínculos pero DICE cuántos hay y que recortó", async () => {
    process.env.VT_RED_MAX_VINCULOS = "1";
    const r = await red();
    // El contexto de María tiene varios vínculos sembrados.
    expect(r.totalVinculos).toBeGreaterThan(1);
    expect(r.edges.length).toBe(1);
    expect(r.truncado).toBe(true);
  });

  it("con tope holgado, no recorta y lo declara (truncado=false, edges=total)", async () => {
    process.env.VT_RED_MAX_VINCULOS = "1000";
    const r = await red();
    expect(r.truncado).toBe(false);
    expect(r.edges.length).toBe(r.totalVinculos);
  });
});
