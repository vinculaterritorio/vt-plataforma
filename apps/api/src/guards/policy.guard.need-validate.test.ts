/**
 * #005 — `need.validate` es del mandato (T007, FR-007, Q2=A).
 *
 * La PRIMERA barrera del permiso nuevo: el guard consulta canal_validador
 * (0122) y deja pasar sólo a la organización con mandato vigente — en el
 * piloto, …001 (Universidad Adventista de Chile, seed-dev). Con base real,
 * porque el permiso ES la lectura del mandato: medido con contexto puro no se
 * podría distinguir de un catálogo inventado en el test.
 *
 * Y la negación ES el 404, no un 403: lo manda el contrato de validación del
 * canal (specs/005-canal-territorial/contracts/validacion.md, FR-010 — «la
 * ruta de decisión es la que 404»), y `validacion-del-canal-http.test.ts` lo
 * mide byte a byte contra el 404 de una necesidad inexistente. Un 403 con su
 * propio texto distinguía a quien pregunta; el 404 con el cuerpo de
 * `noExiste()` no distingue nada. Cambiado el 21-10-2026 al construirse T014.
 */
import "../env";
import "reflect-metadata";
import { describe, it, expect, afterAll } from "vitest";
import { NotFoundException, type ExecutionContext } from "@nestjs/common";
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

async function evaluar(policy: string, ctx: RequestContext): Promise<true | NotFoundException> {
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
    return e as NotFoundException;
  }
}

describe("PolicyGuard · need.validate exige el mandato del canal (#005)", () => {
  it("la organización con mandato vigente (…001 UnACh): pasa", async () => {
    expect(
      await evaluar("need.validate", ctxDe(UNACH, "00000000-0000-4000-8000-000000000011", "gestor_institucional", "universidad")),
    ).toBe(true);
  });

  it("una organización sin mandato (…004): 404 indistinguible de «no existe» (validacion.md, FR-010)", async () => {
    const r = await evaluar(
      "need.validate",
      { ...ctxDe(AGRICOLA, "00000000-0000-4000-8000-000000000014", "representante_empresarial", "empresa"), identityId: "00000000-0000-4000-8000-000000000032" },
    );
    expect(r).toBeInstanceOf(NotFoundException);
    const cuerpo = (r as NotFoundException).getResponse() as { error: { code: string; message: string } };
    // EL MISMO cuerpo que `noExiste()` de need.service.ts: lo indistinguible
    // se construye con la misma pieza, no con dos textos que «dicen lo mismo».
    expect(cuerpo.error.code).toBe("VT_NOT_FOUND");
    expect(cuerpo.error.message).toBe("La necesidad no existe o no está disponible.");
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
