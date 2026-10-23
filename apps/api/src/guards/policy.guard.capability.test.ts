/**
 * `capability.create` y `capability.update` exigen rol Y tipo de organización — #330, decisión interina I-4.
 *
 * Mismo patrón que #333 (`policy.guard.need-create.test.ts`):
 * crea y edita capacidades quien tiene `gestor_institucional` Y cuya organización
 * del contexto es `universidad`.
 */
import "reflect-metadata";
import { describe, it, expect } from "vitest";
import { ForbiddenException, type ExecutionContext } from "@nestjs/common";
import type { Reflector } from "@nestjs/core";
import { TIPOS_DE_ORGANIZACION, type RequestContext } from "@vt/contracts";
import { PolicyGuard, REQUIRE_POLICY } from "./policy.guard";
import {
  impedimentoParaMantenerCapacidades,
  mensajeDeNoMantenerCapacidades,
} from "../common/quien-mantiene-capacidades";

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

const mensajeDe = (e: ForbiddenException): string =>
  (e.getResponse() as { error: { code: string; message: string } }).error.message;
const codigoDe = (e: ForbiddenException): string =>
  (e.getResponse() as { error: { code: string; message: string } }).error.code;

describe("PolicyGuard · capability.create y capability.update (#330)", () => {
  describe("capability.create", () => {
    it("gestor institucional en una UNIVERSIDAD: pasa", () => {
      expect(evaluar("capability.create", { ...ctxBase, organizationKind: "universidad" })).toBe(true);
    });

    it.each(["empresa", "operador", "estado"])(
      "el mismo rol en una organización de tipo %s: 403 con qué pasó y qué hacer",
      (tipo) => {
        const r = evaluar("capability.create", { ...ctxBase, organizationKind: tipo });
        expect(r).toBeInstanceOf(ForbiddenException);
        const e = r as ForbiddenException;
        expect(codigoDe(e)).toBe("VT_AUTH_FORBIDDEN");
        expect(mensajeDe(e)).toMatch(/las registra y mantiene una universidad/i);
        expect(mensajeDe(e)).toMatch(/cambia a ese contexto|pídeselo/i);
        // Ni el id del tipo ni el del rol: mensaje claro para una persona sin nombres internos
        expect(mensajeDe(e)).not.toContain(tipo);
        expect(mensajeDe(e)).not.toMatch(/[a-z]_[a-z]/);
      },
    );

    it("sin tipo en el contexto: se deniega, no se asume universidad", () => {
      const r = evaluar("capability.create", { ...ctxBase });
      expect(r).toBeInstanceOf(ForbiddenException);
      expect(codigoDe(r as ForbiddenException)).toBe("VT_AUTH_FORBIDDEN");
    });

    it.each(["representante_empresarial", "gestor_regional"])(
      "el tipo no sustituye al rol: rol %s en una universidad recibe 403",
      (rol) => {
        const r = evaluar("capability.create", {
          ...ctxBase,
          role: rol,
          organizationKind: "universidad",
        });
        expect(r).toBeInstanceOf(ForbiddenException);
        const e = r as ForbiddenException;
        expect(codigoDe(e)).toBe("VT_AUTH_FORBIDDEN");
        expect(mensajeDe(e)).toMatch(/corresponde a las universidades \(gestor institucional\)/i);
      },
    );

    it.each(["capability.create", "capability.update"])(
      "%s: el mensaje no manda a pedir el acceso a quien gestiona la organización (L-196)",
      (policy) => {
        // Desde L-196 (07-10-2026) ningún rol de organización da membresías:
        // sólo la administración de la plataforma. «Solicítalo al gestor
        // institucional de tu organización» era un paso que ya no existe.
        const r = evaluar(policy, {
          ...ctxBase,
          role: "representante_empresarial",
          organizationKind: "universidad",
        });
        expect(r).toBeInstanceOf(ForbiddenException);
        const mensaje = mensajeDe(r as ForbiddenException);
        expect(mensaje).not.toMatch(/gestor institucional de tu (organización|institución)/i);
        expect(mensaje).not.toMatch(/solic[ií]talo/i);
        expect(mensaje).toMatch(/pídeselo a quien administra la plataforma/i);
        // Y no da por hecho que quien lee está en una universidad.
        expect(mensaje).not.toMatch(/tu universidad/i);
      },
    );
  });

  describe("capability.update", () => {
    it("gestor institucional en una UNIVERSIDAD: pasa", () => {
      expect(evaluar("capability.update", { ...ctxBase, organizationKind: "universidad" })).toBe(true);
    });

    it.each(["empresa", "operador", "estado"])(
      "el mismo rol en una organización de tipo %s: 403 con qué pasó y qué hacer",
      (tipo) => {
        const r = evaluar("capability.update", { ...ctxBase, organizationKind: tipo });
        expect(r).toBeInstanceOf(ForbiddenException);
        const e = r as ForbiddenException;
        expect(codigoDe(e)).toBe("VT_AUTH_FORBIDDEN");
        expect(mensajeDe(e)).toMatch(/las registra y mantiene una universidad/i);
        expect(mensajeDe(e)).toMatch(/cambia a ese contexto|pídeselo/i);
      },
    );

    it("sin tipo en el contexto: se deniega", () => {
      const r = evaluar("capability.update", { ...ctxBase });
      expect(r).toBeInstanceOf(ForbiddenException);
    });

    it.each(["representante_empresarial", "gestor_regional"])(
      "rol %s en una universidad recibe 403",
      (rol) => {
        const r = evaluar("capability.update", {
          ...ctxBase,
          role: rol,
          organizationKind: "universidad",
        });
        expect(r).toBeInstanceOf(ForbiddenException);
      },
    );
  });

  describe("una sola fuente para «este rol y tipo mantiene capacidades» (H-1 de #344)", () => {
    // La proyección de una capacidad le dice a la pantalla qué puede hacer
    // quien mira, y el contrato afirma que es la decisión de PATCH. Para que lo
    // sea, el guard y la proyección preguntan a la MISMA función y dicen la
    // MISMA frase. Si el guard volviera a llevar su propia lista o su propio
    // texto, esto se pone rojo.
    const contextos: { nombre: string; ctx: RequestContext }[] = [];
    for (const role of ["gestor_institucional", "gestor_regional", "representante_empresarial"]) {
      for (const organizationKind of [...TIPOS_DE_ORGANIZACION, undefined]) {
        contextos.push({
          nombre: `${role} en ${organizationKind ?? "(sin tipo)"}`,
          ctx: { ...ctxBase, role, ...(organizationKind ? { organizationKind } : {}) },
        });
      }
    }

    it.each(contextos)("$nombre: el guard decide y dice lo que la regla compartida", ({ ctx }) => {
      const impedimento = impedimentoParaMantenerCapacidades(ctx);
      for (const policy of ["capability.create", "capability.update"]) {
        const r = evaluar(policy, ctx);
        if (impedimento === null) {
          expect(r).toBe(true);
        } else {
          expect(r).toBeInstanceOf(ForbiddenException);
          expect(codigoDe(r as ForbiddenException)).toBe("VT_AUTH_FORBIDDEN");
          expect(mensajeDe(r as ForbiddenException)).toBe(mensajeDeNoMantenerCapacidades(impedimento));
        }
      }
    });

    it("la tabla tiene los dos lados: hay contextos que pasan y contextos que no", () => {
      const pasan = contextos.filter((c) => impedimentoParaMantenerCapacidades(c.ctx) === null);
      expect(pasan.map((c) => c.nombre)).toEqual(["gestor_institucional en universidad"]);
      // 3 roles × (los tipos del catálogo + sin tipo): eran 15 con cuatro tipos
      // (#333) y 18 con cinco, desde que la 0118 (#005) abrió `territorial`.
      expect(contextos.length).toBe(18);
    });
  });

  describe("capability.view no se altera", () => {
    it.each([
      { role: "gestor_institucional", kind: "universidad" },
      { role: "representante_empresarial", kind: "empresa" },
      { role: "gestor_regional", kind: "operador" },
      { role: "gestor_regional", kind: "estado" },
    ])("capability.view pasa para rol $role en $kind", ({ role, kind }) => {
      expect(evaluar("capability.view", { ...ctxBase, role, organizationKind: kind })).toBe(true);
    });
  });
});
