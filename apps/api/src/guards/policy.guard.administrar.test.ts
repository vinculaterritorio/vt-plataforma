/**
 * Quién administra una organización: nadie desde un rol de organización — #342.
 *
 * Decisión del dueño del 07-10-2026 (L-196): «nadie puede administrar o auto
 * administrar su organización; ese rol y acción sólo queda disponible para la
 * administración».
 *
 * Es la PRIMERA barrera, medida sola: el guard sin aplicación, sin sesión y sin
 * base. El recorrido por HTTP —cada operación, con cada rol y con la
 * plataforma— está en `administrar-es-de-plataforma-http.test.ts`. Esto mide lo
 * que por HTTP no se puede fabricar:
 *
 *   · el modo soporte (act-as): una sesión con organización y sin membresía no
 *     puede existir (`vt_session_contexto_coherente`, 0004) y la ruta que lo
 *     activaba responde 403 desde el 05-09-2026. La rama del guard sigue ahí, y
 *     aquí queda fijado que #342 NO le dio la administración;
 *   · la matriz entera de rol × tipo de organización, que por HTTP pediría una
 *     membresía sembrada por cada casilla.
 */
import "reflect-metadata";
import { describe, it, expect } from "vitest";
import { ForbiddenException, type ExecutionContext } from "@nestjs/common";
import type { Reflector } from "@nestjs/core";
import type { RequestContext } from "@vt/contracts";
import { PolicyGuard, REQUIRE_POLICY } from "./policy.guard";

const ROLES = ["gestor_institucional", "gestor_regional", "representante_empresarial"] as const;
const TIPOS = ["universidad", "empresa", "estado", "operador"] as const;
/** Lo que L-196 retira de todo rol de organización. */
const ADMINISTRAR = ["membership.manage", "organization.manage"] as const;

const ctxBase: RequestContext = {
  requestId: "r",
  correlationId: "c",
  identityId: "00000000-0000-4000-8000-000000000031",
  membershipId: "00000000-0000-4000-8000-000000000011",
  organizationId: "00000000-0000-4000-8000-000000000001",
  role: "gestor_institucional",
  scope: [],
};

/** Evalúa el guard para una policy y un contexto. `true`, o la excepción lanzada. */
function evaluar(policy: string, ctx: RequestContext): true | ForbiddenException {
  const reflector = {
    get: (clave: string) => (clave === REQUIRE_POLICY ? policy : undefined),
  } as unknown as Reflector;
  const guard = new PolicyGuard(reflector);
  const contexto = {
    getHandler: () => () => undefined,
    switchToHttp: () => ({ getRequest: () => ({ context: ctx, correlationId: "c" }) }),
  } as unknown as ExecutionContext;
  try {
    return guard.canActivate(contexto) as true;
  } catch (e) {
    return e as ForbiddenException;
  }
}

const cuerpoDe = (e: ForbiddenException) =>
  (e.getResponse() as { error: { code: string; message: string } }).error;

describe("PolicyGuard · ningún rol de organización administra su organización (#342, L-196)", () => {
  describe.each(ADMINISTRAR)("%s", (policy) => {
    it.each(ROLES.flatMap((rol) => TIPOS.map((tipo) => [rol, tipo] as const)))(
      "%s en una organización de tipo %s: 403, y dice quién lo hace",
      (rol, tipo) => {
        const r = evaluar(policy, { ...ctxBase, role: rol, organizationKind: tipo });
        expect(r).toBeInstanceOf(ForbiddenException);
        const { code, message } = cuerpoDe(r as ForbiddenException);
        expect(code).toBe("VT_AUTH_FORBIDDEN");
        // Qué pasó: lo hace la administración de la plataforma, no la organización.
        expect(message).toMatch(/administración de la plataforma/);
        expect(message).toMatch(/no la propia organización/);
        // Qué hacer.
        expect(message).toMatch(/pídeselo a quien administra la plataforma\.$/);
        // Para una persona: ni ids de rol, ni de tipo, ni nombres de policy.
        expect(message).not.toMatch(/[a-z]_[a-z]/);
        expect(message).not.toContain(policy);
        // Y ya no manda a un gestor: tampoco él puede.
        expect(message).not.toMatch(/gestor/i);
      },
    );

    it.each(ROLES)(
      "quien administra la plataforma, con contexto de %s en la organización: pasa",
      (rol) => {
        // El rol del contexto no decide nada: decide la capacidad de plataforma.
        expect(evaluar(policy, { ...ctxBase, role: rol, platformAdmin: true })).toBe(true);
      },
    );

    it("platformAdmin en false o ausente no administra, tenga el rol que tenga", () => {
      for (const rol of ROLES) {
        expect(evaluar(policy, { ...ctxBase, role: rol, platformAdmin: false })).toBeInstanceOf(
          ForbiddenException,
        );
        expect(evaluar(policy, { ...ctxBase, role: rol })).toBeInstanceOf(ForbiddenException);
      }
    });

    it("la plataforma SIN contexto no llega: estas rutas trabajan sobre la organización del contexto", () => {
      const r = evaluar(policy, {
        ...ctxBase,
        organizationId: "",
        membershipId: "",
        role: "",
        platformAdmin: true,
      });
      expect(r).toBeInstanceOf(ForbiddenException);
      expect(cuerpoDe(r as ForbiddenException).code).toBe("VT_CONTEXT_INVALID");
    });

    it("el modo soporte (organización sin membresía) NO administra: #342 no abrió act-as", () => {
      const r = evaluar(policy, { ...ctxBase, membershipId: "", role: "", platformAdmin: true });
      expect(r).toBeInstanceOf(ForbiddenException);
      const { code, message } = cuerpoDe(r as ForbiddenException);
      expect(code).toBe("VT_AUTH_FORBIDDEN");
      expect(message).toMatch(/permite consultar lo suyo, no registrar ni modificar/);
    });
  });
});

describe("PolicyGuard · leer quiénes integran la organización va aparte (#342, interina)", () => {
  it.each(["gestor_institucional", "gestor_regional"])("%s la sigue leyendo", (rol) => {
    expect(evaluar("membership.view", { ...ctxBase, role: rol })).toBe(true);
  });

  it.each(TIPOS)("representante empresarial en una organización de tipo %s: 403 con qué hacer", (tipo) => {
    const r = evaluar("membership.view", {
      ...ctxBase,
      role: "representante_empresarial",
      organizationKind: tipo,
    });
    expect(r).toBeInstanceOf(ForbiddenException);
    const { code, message } = cuerpoDe(r as ForbiddenException);
    expect(code).toBe("VT_AUTH_FORBIDDEN");
    expect(message).toMatch(/quiénes integran la organización/);
    expect(message).toMatch(/pídeselo a quien administra la plataforma\.$/);
    expect(message).not.toMatch(/[a-z]_[a-z]/);
  });

  it("quien administra la plataforma la lee con cualquier rol de contexto", () => {
    for (const rol of ROLES) {
      expect(evaluar("membership.view", { ...ctxBase, role: rol, platformAdmin: true })).toBe(true);
    }
  });

  it("sin contexto no hay lista que leer, ni para la plataforma", () => {
    const r = evaluar("membership.view", {
      ...ctxBase,
      organizationId: "",
      membershipId: "",
      role: "",
      platformAdmin: true,
    });
    expect(cuerpoDe(r as ForbiddenException).code).toBe("VT_CONTEXT_INVALID");
  });

  it("el modo soporte tampoco la lee: su lista de lecturas no cambió", () => {
    const r = evaluar("membership.view", { ...ctxBase, membershipId: "", role: "", platformAdmin: true });
    expect(r).toBeInstanceOf(ForbiddenException);
    expect(cuerpoDe(r as ForbiddenException).code).toBe("VT_AUTH_FORBIDDEN");
  });
});

/*
 * Lo que #342 NO toca, medido para que retirar la administración de membresías
 * no lo arrastre: `unit.manage` compartía lista con ellas. Que L-196 alcance a
 * las unidades está «a confirmar» por el dueño.
 */
describe("PolicyGuard · unit.manage sigue como estaba (#342 no lo toca)", () => {
  it.each(["gestor_institucional", "gestor_regional"])("%s sigue ordenando la estructura", (rol) => {
    expect(evaluar("unit.manage", { ...ctxBase, role: rol })).toBe(true);
  });

  it("representante empresarial sigue sin poder", () => {
    expect(evaluar("unit.manage", { ...ctxBase, role: "representante_empresarial" })).toBeInstanceOf(
      ForbiddenException,
    );
  });

  it("y la capacidad de plataforma no se la da a quien no tiene el rol: ahí decide el rol, como antes", () => {
    expect(
      evaluar("unit.manage", { ...ctxBase, role: "representante_empresarial", platformAdmin: true }),
    ).toBeInstanceOf(ForbiddenException);
  });
});
