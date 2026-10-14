/**
 * La regla de quién decide la admisibilidad, sin base ni HTTP (#350).
 *
 * El recorrido por las rutas de verdad está en
 * `m03-autorrevision-de-admisibilidad-http.test.ts`. Aquí van los casos que por
 * HTTP cuestan un fixture entero —la invitada, el act-as, una fila sin
 * constancia de quién la creó— y el orden de los motivos.
 */
import { describe, it, expect } from "vitest";
import {
  MENSAJE_DE_AUTORREVISION,
  ROLES_QUE_REVISAN_ADMISIBILIDAD,
  esLaAutoraDelDesafio,
  loQuePuedeDecidirQuienMira,
  mensajeDeRolQueNoRevisaAdmisibilidad,
  motivoDeRolEnLaFicha,
  presentoLoQueSeRevisa,
} from "./quien-decide-admisibilidad";

const AUTORA = "11111111-1111-4111-8111-111111111111";
const OTRA = "22222222-2222-4222-8222-222222222222";

const fila = (cambios: Record<string, unknown> = {}) => ({
  id: "33333333-3333-4333-8333-333333333333",
  status: "submitted",
  created_by: AUTORA,
  ...cambios,
});
const quien = (cambios: Record<string, unknown> = {}) => ({
  identityId: OTRA,
  role: "gestor_regional",
  organizationKind: "operador",
  membershipId: "44444444-4444-4444-8444-444444444444",
  ...cambios,
});
const NADA = { puedeDecidirAdmisibilidad: false, motivoNoPuedeDecidirAdmisibilidad: null };

describe("quién decide la admisibilidad de un desafío (#350)", () => {
  it("otra persona con rol que revisa, sobre un desafío en revisión: puede", () => {
    for (const role of ROLES_QUE_REVISAN_ADMISIBILIDAD) {
      for (const acceso of ["owner", "admissibility_review"] as const) {
        expect(loQuePuedeDecidirQuienMira(fila(), quien({ role }), acceso)).toEqual({
          puedeDecidirAdmisibilidad: true,
          motivoNoPuedeDecidirAdmisibilidad: null,
        });
      }
    }
  });

  it("la autora no puede, actúe con la organización que actúe, y el motivo es el del 403", () => {
    for (const acceso of ["owner", "admissibility_review"] as const) {
      for (const organizationKind of ["operador", "universidad", "estado"]) {
        expect(
          loQuePuedeDecidirQuienMira(fila(), quien({ identityId: AUTORA, organizationKind }), acceso),
        ).toEqual({
          puedeDecidirAdmisibilidad: false,
          motivoNoPuedeDecidirAdmisibilidad: MENSAJE_DE_AUTORREVISION,
        });
      }
    }
  });

  it("un rol que no revisa: el motivo es el del rol, también si además es la autora", () => {
    for (const identityId of [AUTORA, OTRA]) {
      const empresa = quien({ identityId, role: "representante_empresarial", organizationKind: "empresa" });
      expect(loQuePuedeDecidirQuienMira(fila(), empresa, "owner")).toEqual({
        puedeDecidirAdmisibilidad: false,
        motivoNoPuedeDecidirAdmisibilidad: motivoDeRolEnLaFicha(empresa),
      });
      // Fuera de la empresa la frase del guard ya es cierta con el desafío enviado: es la misma.
      const gestora = quien({ identityId, role: "otro_rol", organizationKind: "universidad" });
      expect(loQuePuedeDecidirQuienMira(fila(), gestora, "owner").motivoNoPuedeDecidirAdmisibilidad).toBe(
        mensajeDeRolQueNoRevisaAdmisibilidad(gestora),
      );
    }
  });

  it("H7: el motivo de rol de la ficha no manda a enviar a revisión un desafío que ya está enviado", () => {
    // La ficha sólo da motivo sobre un desafío `submitted`: «Envíalo a revisión» ahí es falso.
    const empresa = { organizationKind: "empresa" };
    expect(motivoDeRolEnLaFicha(empresa)).toBe(
      "La admisibilidad de un desafío la revisa la Secretaría Técnica, no la empresa que lo registra. " +
        "Este desafío ya está en revisión: espera su respuesta.",
    );
    for (const organizationKind of ["empresa", "universidad", "operador", "estado"]) {
      expect(motivoDeRolEnLaFicha({ organizationKind })).not.toMatch(/env[ií]alo/i);
    }
    // El 403 del guard, para quien INTENTA la acción, no cambia.
    expect(mensajeDeRolQueNoRevisaAdmisibilidad(empresa)).toBe(
      "La admisibilidad de un desafío la revisa la Secretaría Técnica, no la empresa que lo registra. Envíalo a revisión y espera su respuesta.",
    );
    // Las dos frases del guard son distintas y ninguna es la de la autora.
    const enEmpresa = mensajeDeRolQueNoRevisaAdmisibilidad({ organizationKind: "empresa" });
    const fuera = mensajeDeRolQueNoRevisaAdmisibilidad({ organizationKind: "universidad" });
    expect(enEmpresa).not.toBe(fuera);
    expect([enEmpresa, fuera]).not.toContain(MENSAJE_DE_AUTORREVISION);
  });

  it("si el desafío no está en revisión no hay nada que decidir, ni motivo que dar", () => {
    for (const status of ["draft", "admissible", "published", "closed"]) {
      for (const identityId of [AUTORA, OTRA]) {
        for (const role of ["gestor_regional", "representante_empresarial"]) {
          expect(loQuePuedeDecidirQuienMira(fila({ status }), quien({ identityId, role }), "owner")).toEqual(NADA);
        }
      }
    }
  });

  it("quien lo lee por invitación no decide, aunque su rol revise y el desafío esté en revisión", () => {
    expect(loQuePuedeDecidirQuienMira(fila(), quien({ role: "gestor_institucional" }), "invitation")).toEqual(NADA);
  });

  it("sin membresía (act-as de plataforma, que sólo consulta) no decide", () => {
    expect(loQuePuedeDecidirQuienMira(fila(), quien({ membershipId: "" }), "owner")).toEqual(NADA);
  });

  it("sin constancia de quién creó el desafío, nadie es su autora", () => {
    for (const created_by of [null, undefined]) {
      expect(esLaAutoraDelDesafio(fila({ created_by }), { identityId: AUTORA })).toBe(false);
      expect(loQuePuedeDecidirQuienMira(fila({ created_by }), quien(), "admissibility_review")).toEqual({
        puedeDecidirAdmisibilidad: true,
        motivoNoPuedeDecidirAdmisibilidad: null,
      });
    }
  });

  // ── E2: también quien registró la necesidad de origen ──────────────────────
  const REGISTRADORA = "55555555-5555-4555-8555-555555555555";
  const NECESIDAD = "66666666-6666-4666-8666-666666666666";
  const deNecesidad = (cambios: Record<string, unknown> = {}) =>
    fila({ need_id: NECESIDAD, need_legible: true, need_created_by: REGISTRADORA, ...cambios });
  const NO_DECIDE = { puedeDecidirAdmisibilidad: false, motivoNoPuedeDecidirAdmisibilidad: MENSAJE_DE_AUTORREVISION };
  const DECIDE = { puedeDecidirAdmisibilidad: true, motivoNoPuedeDecidirAdmisibilidad: null };

  it("quien registró la necesidad de origen no decide, aunque no haya creado el desafío; el texto es el mismo", () => {
    expect(presentoLoQueSeRevisa(deNecesidad(), { identityId: REGISTRADORA })).toBe(true);
    for (const acceso of ["owner", "admissibility_review"] as const) {
      expect(loQuePuedeDecidirQuienMira(deNecesidad(), quien({ identityId: REGISTRADORA }), acceso)).toEqual(NO_DECIDE);
      expect(loQuePuedeDecidirQuienMira(deNecesidad(), quien({ identityId: AUTORA }), acceso)).toEqual(NO_DECIDE);
      // Una tercera persona, con la necesidad leída: decide.
      expect(loQuePuedeDecidirQuienMira(deNecesidad(), quien(), acceso)).toEqual(DECIDE);
    }
  });

  it("sin necesidad de origen rige sólo quién creó el desafío, traiga la fila lo que traiga de una necesidad", () => {
    for (const need_id of [null, undefined]) {
      // Ni «no legible» ni un `need_created_by` suelto cuentan si no hay `need_id`.
      for (const resto of [{}, { need_legible: false }, { need_legible: true, need_created_by: OTRA }]) {
        const f = fila({ need_id, ...resto });
        expect(presentoLoQueSeRevisa(f, { identityId: OTRA })).toBe(false);
        expect(presentoLoQueSeRevisa(f, { identityId: AUTORA })).toBe(true);
        expect(loQuePuedeDecidirQuienMira(f, quien(), "admissibility_review")).toEqual(DECIDE);
      }
    }
  });

  it("falla cerrado: con necesidad de origen que no se pudo leer, nadie decide", () => {
    // `false` (la RLS no devolvió fila), ausente (una lectura que no la trajo) o
    // cualquier cosa que no sea `true` explícito. Aunque `need_created_by` diga otra persona.
    for (const need_legible of [false, undefined, null, "true", 1]) {
      const f = deNecesidad({ need_legible, need_created_by: REGISTRADORA });
      expect(presentoLoQueSeRevisa(f, { identityId: OTRA }), String(need_legible)).toBe(true);
      expect(loQuePuedeDecidirQuienMira(f, quien(), "admissibility_review")).toEqual(NO_DECIDE);
    }
  });

  it("el mensaje dice qué pasó y qué hacer, sirve a quien actúa como Secretaría Técnica y no nombra el esquema", () => {
    expect(MENSAJE_DE_AUTORREVISION).toBe(
      "Quien registró la necesidad o el desafío no decide su admisibilidad. " +
        "La tiene que decidir otra persona de la Secretaría Técnica. " +
        "No necesitas hacer nada más: mientras el desafío esté en revisión, espera esa decisión.",
    );
    // Texto único: no nombra a la persona ni distingue qué hizo.
    expect(MENSAJE_DE_AUTORREVISION).not.toMatch(/creaste|registraste|enviaste/i);
    expect(MENSAJE_DE_AUTORREVISION).toMatch(/otra persona de la Secretaría Técnica/);
    expect(MENSAJE_DE_AUTORREVISION).toMatch(/espera esa decisión/);
    // El texto viejo mandaba a «tu organización o la Secretaría Técnica».
    expect(MENSAJE_DE_AUTORREVISION).not.toMatch(/de tu organización o de la Secretaría Técnica/);
    expect(MENSAJE_DE_AUTORREVISION).not.toMatch(/constraint|check|challenge_|_by|tabla|restricci[oó]n/i);
  });
});
