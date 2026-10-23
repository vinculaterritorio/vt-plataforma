/**
 * `need.create` mira rol Y tipo de organización — #333, decisión interina I-4.
 *
 * Es la PRIMERA barrera, medida sola: el guard sin aplicación, sin sesión y sin
 * base. Hace falta medirla aparte porque la segunda barrera (el disparador
 * `need_la_registra_una_empresa` de la 0085) responde con el mismo 403 y la
 * misma frase: por HTTP, quitar la comprobación de este guard NO cambia la
 * respuesta —la base rechaza el INSERT y el servicio lo traduce—, así que una
 * prueba HTTP no distingue cuál de las dos barreras trabajó. Medido el
 * 07-10-2026: con la comprobación del guard quitada, `rol-y-tipo-de-
 * organizacion-http.test.ts` A2 sigue en verde y este archivo se pone en rojo.
 */
import "reflect-metadata";
import { describe, it, expect } from "vitest";
import { ForbiddenException, type ExecutionContext } from "@nestjs/common";
import type { Reflector } from "@nestjs/core";
import type { RequestContext } from "@vt/contracts";
import { PolicyGuard, REQUIRE_POLICY } from "./policy.guard";

const ctxBase: RequestContext = {
  requestId: "r",
  correlationId: "c",
  identityId: "00000000-0000-4000-8000-000000000032",
  membershipId: "00000000-0000-4000-8000-000000000014",
  organizationId: "00000000-0000-4000-8000-000000000004",
  role: "representante_empresarial",
  scope: [],
};

/** Evalúa el guard para una policy y un contexto. `true`, o la excepción lanzada. */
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
    // canActivate es async desde #005 (need.validate consulta el mandato): las
    // policies de contexto puro resuelven igual, pero hay que await-izar.
    return (await guard.canActivate(contexto)) as true;
  } catch (e) {
    return e as ForbiddenException;
  }
}

const mensajeDe = (e: ForbiddenException): string =>
  (e.getResponse() as { error: { code: string; message: string } }).error.message;
const codigoDe = (e: ForbiddenException): string =>
  (e.getResponse() as { error: { code: string; message: string } }).error.code;

describe("PolicyGuard · need.create exige rol y tipo de organización (#333)", () => {
  it("representante empresarial en una EMPRESA: pasa", async () => {
    expect(await evaluar("need.create", { ...ctxBase, organizationKind: "empresa" })).toBe(true);
  });

  it.each(["universidad", "operador", "estado"])(
    "el mismo rol en una organización de tipo %s: 403 con qué pasó y qué hacer",
    async (tipo) => {
      const r = await evaluar("need.create", { ...ctxBase, organizationKind: tipo });
      expect(r).toBeInstanceOf(ForbiddenException);
      const e = r as ForbiddenException;
      expect(codigoDe(e)).toBe("VT_AUTH_FORBIDDEN");
      expect(mensajeDe(e)).toMatch(/las registra una empresa/i);
      expect(mensajeDe(e)).toMatch(/cambia a ese contexto|pídeselo/i);
      // Ni el id del tipo ni el del rol: es un mensaje para una persona.
      expect(mensajeDe(e)).not.toContain(tipo);
      expect(mensajeDe(e)).not.toMatch(/[a-z]_[a-z]/);
    },
  );

  it("sin tipo en el contexto (no se pudo resolver): se deniega, no se supone empresa", async () => {
    expect(await evaluar("need.create", { ...ctxBase })).toBeInstanceOf(ForbiddenException);
  });

  it("el tipo no sustituye al rol: gestor institucional en una empresa sigue sin crear", async () => {
    const r = await evaluar("need.create", {
      ...ctxBase,
      role: "gestor_institucional",
      organizationKind: "empresa",
    });
    expect(r).toBeInstanceOf(ForbiddenException);
    expect(mensajeDe(r as ForbiddenException)).toMatch(/corresponde a la industria/i);
  });

  it("el tipo sólo decide need.create: ver y editar lo propio no cambia en una universidad", async () => {
    const enUniversidad = { ...ctxBase, organizationKind: "universidad" };
    expect(await evaluar("need.view", enUniversidad)).toBe(true);
    expect(await evaluar("need.update", enUniversidad)).toBe(true);
    expect(await evaluar("need.convert", enUniversidad)).toBe(true);
  });
});

/*
 * Segunda vuelta de #333 (QA, 07-10-2026). En una empresa el único rol es
 * representante empresarial, que no administra membresías, ni la ficha, ni la
 * estructura, ni exporta, ni revisa admisibilidad. Eso sigue cerrado —abrirlo es
 * decisión del dueño—; lo que cambia es que el 403 ya no manda a «un gestor
 * institucional de tu institución», que en una empresa no existe.
 */
describe("PolicyGuard · en una empresa el 403 dice a quién pedírselo de verdad (#333)", () => {
  const enEmpresa = { ...ctxBase, organizationKind: "empresa" };
  const enUniversidad = { ...ctxBase, organizationKind: "universidad" };

  it.each([
    "membership.manage",
    "organization.manage",
    "unit.manage",
    "need.export",
    "challenge.export",
    "organization.export",
  ])("%s en una empresa: sigue siendo 403, y manda a quien administra la plataforma", async (policy) => {
    const r = await evaluar(policy, enEmpresa);
    expect(r).toBeInstanceOf(ForbiddenException);
    const mensaje = mensajeDe(r as ForbiddenException);
    expect(codigoDe(r as ForbiddenException)).toBe("VT_AUTH_FORBIDDEN");
    expect(mensaje).toMatch(/pídeselo a quien administra la plataforma/);
    expect(mensaje).not.toMatch(/gestor institucional de tu institución/);
    expect(mensaje).not.toMatch(/[a-z]_[a-z]/);
  });

  it("challenge.review en una empresa: 403, y dice que revisa la Secretaría Técnica", async () => {
    const r = await evaluar("challenge.review", enEmpresa);
    expect(r).toBeInstanceOf(ForbiddenException);
    expect(mensajeDe(r as ForbiddenException)).toMatch(/la revisa la Secretaría Técnica/);
  });

  it("fuera de una empresa: la copia completa sigue mandando al gestor; las membresías, a la plataforma", async () => {
    // El mismo rol en una universidad (una membresía anterior a la regla): para
    // la copia completa ahí sí hay un gestor a quien pedírsela.
    expect(mensajeDe(await evaluar("organization.export", enUniversidad) as ForbiddenException)).toMatch(
      /gestor institucional de tu institución/,
    );
    // Las membresías dejaron de ser un caso de empresa en #342 (L-196): no las
    // administra ningún rol en ningún tipo de organización, así que el 403 dice
    // lo mismo en una universidad, en una empresa y sin tipo conocido. Hasta
    // #342 aquí decía «Tu rol no permite administrar membresías.», que dejaba
    // creer que otro rol sí.
    const enPlataforma =
      "Las membresías de una organización las administra la administración de la plataforma, " +
      "no la propia organización. Si hay que dar, cambiar o retirar un acceso, " +
      "pídeselo a quien administra la plataforma.";
    for (const ctx of [enUniversidad, enEmpresa, ctxBase]) {
      expect(mensajeDe(await evaluar("membership.manage", ctx) as ForbiddenException)).toBe(enPlataforma);
    }
  });
});
