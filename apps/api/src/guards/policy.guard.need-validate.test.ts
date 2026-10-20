/**
 * #005 — `need.validate` es del mandato (T007, FR-007, Q2=A).
 *
 * La PRIMERA barrera del permiso nuevo: el guard consulta canal_validador
 * (0122) y deja pasar sólo a la organización con mandato vigente — en el
 * piloto, …001 (Universidad Adventista de Chile, seed-dev). Con base real,
 * porque el permiso ES la lectura del mandato: medido con contexto puro no se
 * podría distinguir de un catálogo inventado en el test.
 */
import "../env";
import "reflect-metadata";
import { describe, it, expect, afterAll } from "vitest";
import { ForbiddenException, type ExecutionContext } from "@nestjs/common";
import type { Reflector } from "@nestjs/core";
import type { RequestContext } from "@vt/contracts";
import { cerrarPool } from "../db/pool";
import { PolicyGuard, REQUIRE_POLICY } from "./policy.guard";

const UNACH = "00000000-0000-4000-8000-000000000001";
const AGRICOLA = "00000000-0000-4000-8000-000000000004";

const ctxDe = (organizationId: string, membershipId: string, role: string, organizationKind: string): RequestContext => ({
  requestId: "r",
  correlationId: "c",
  identityId: "00000000-0000-4000-8000-000000000031",
  membershipId,
  organizationId,
  organizationKind,
  role,
  scope: [],
});

async function evaluar(policy: string, ctx: RequestContext): Promise<true | ForbiddenException> {
  const reflector = {
    get: (clave: string) => (clave === REQUIRE_POLICY ? policy : undefined),
  } as unknown as Reflector;
  const guard = new PolicyGuard(reflector);
  const contexto = {
    getHandler: () => () => undefined,
    switchToHttp: () => ({ getRequest: () => ({ context: ctx, correlationId: "c" }) }),
  } as unknown as ExecutionContext;
  try {
    return (await guard.canActivate(contexto)) as true;
  } catch (e) {
    return e as ForbiddenException;
  }
}

const mensajeDe = (e: ForbiddenException): string =>
  (e.getResponse() as { error: { code: string; message: string } }).error.message;

describe("PolicyGuard · need.validate exige el mandato del canal (#005)", () => {
  it("la organización con mandato vigente (…001 UnACh): pasa", async () => {
    expect(
      await evaluar("need.validate", ctxDe(UNACH, "00000000-0000-4000-8000-000000000011", "gestor_institucional", "universidad")),
    ).toBe(true);
  });

  it("una organización sin mandato (…004): 403, con qué pasó y qué hacer", async () => {
    const r = await evaluar(
      "need.validate",
      { ...ctxDe(AGRICOLA, "00000000-0000-4000-8000-000000000014", "representante_empresarial", "empresa"), identityId: "00000000-0000-4000-8000-000000000032" },
    );
    expect(r).toBeInstanceOf(ForbiddenException);
    const e = r as ForbiddenException;
    expect((e.getResponse() as { error: { code: string } }).error.code).toBe("VT_AUTH_FORBIDDEN");
    expect(mensajeDe(e)).toMatch(/mandato del piloto/);
    expect(mensajeDe(e)).toMatch(/quien administra la plataforma/);
    // Ni ids ni snake_case: es un mensaje para una persona.
    expect(mensajeDe(e)).not.toMatch(/[a-z]_[a-z]/);
  });

  it("need.validate no sustituye al rol: el rol sigue decidiendo sus propias rutas", async () => {
    // El permiso nuevo no abre nada más: need.create de una empresa sigue
    // siendo rol + tipo, sin tocar.
    const r = await evaluar("need.create", { ...ctxDe(AGRICOLA, "00000000-0000-4000-8000-000000000014", "representante_empresarial", "empresa"), identityId: "00000000-0000-4000-8000-000000000032" });
    expect(r).toBe(true);
  });
});

afterAll(async () => {
  await cerrarPool();
});
