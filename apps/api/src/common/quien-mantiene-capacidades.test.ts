/**
 * Quién mantiene capacidades — la regla que comparten el guard y la proyección
 * (#330, I-4; H-1 del CONTRA de #344).
 *
 * Lo que aquí se mide es la regla. Que los DOS la usen —y no cada uno la suya—
 * se mide en `policy.guard.capability.test.ts` (el 403 es este texto) y en
 * `capability.service.test.ts` (el motivo de la pantalla es este texto).
 */
import { describe, it, expect } from "vitest";
import { TIPOS_DE_ORGANIZACION } from "@vt/contracts";
import {
  ROLES_QUE_MANTIENEN_CAPACIDADES,
  impedimentoParaMantenerCapacidades,
  mensajeDeNoMantenerCapacidades,
} from "./quien-mantiene-capacidades";

const ROLES = ["gestor_institucional", "gestor_regional", "representante_empresarial"];

describe("quién mantiene capacidades: rol y tipo, atados", () => {
  it("sólo una combinación pasa: gestor institucional en una universidad", () => {
    const pasan: string[] = [];
    for (const role of ROLES) {
      for (const organizationKind of TIPOS_DE_ORGANIZACION) {
        if (impedimentoParaMantenerCapacidades({ role, organizationKind }) === null) {
          pasan.push(`${role}@${organizationKind}`);
        }
      }
    }
    expect(pasan).toEqual(["gestor_institucional@universidad"]);
    expect(ROLES_QUE_MANTIENEN_CAPACIDADES).toEqual(["gestor_institucional"]);
  });

  it("el rol se mira antes que el tipo, como en el guard", () => {
    expect(
      impedimentoParaMantenerCapacidades({ role: "representante_empresarial", organizationKind: "empresa" }),
    ).toBe("rol");
    expect(
      impedimentoParaMantenerCapacidades({ role: "representante_empresarial", organizationKind: "universidad" }),
    ).toBe("rol");
    expect(
      impedimentoParaMantenerCapacidades({ role: "gestor_institucional", organizationKind: "empresa" }),
    ).toBe("tipo_de_organizacion");
  });

  it("sin tipo en el contexto, o con uno desconocido, no es una universidad: se deniega", () => {
    expect(impedimentoParaMantenerCapacidades({ role: "gestor_institucional" })).toBe(
      "tipo_de_organizacion",
    );
    expect(
      impedimentoParaMantenerCapacidades({ role: "gestor_institucional", organizationKind: "fundacion" }),
    ).toBe("tipo_de_organizacion");
  });

  it.each(["rol", "tipo_de_organizacion"] as const)(
    "el mensaje de «%s» dice qué pasó y un paso que existe, sin ids ni jerga",
    (impedimento) => {
      const mensaje = mensajeDeNoMantenerCapacidades(impedimento);
      expect(mensaje).toMatch(/universidad/i);
      expect(mensaje).toMatch(/cambia a ese contexto/i);
      expect(mensaje).toMatch(/pídeselo a quien administra la plataforma/i);
      // L-196: nadie pide el acceso a quien gestiona su organización.
      expect(mensaje).not.toMatch(/gestor institucional de tu/i);
      // No se da por hecho que quien lee está en una universidad, ni se le
      // habla de gestoras que su organización no puede tener (0085).
      expect(mensaje).not.toMatch(/tu universidad/i);
      expect(mensaje).not.toMatch(/gestora/i);
      // Ni el id del rol ni el del tipo.
      expect(mensaje).not.toMatch(/[a-z]_[a-z]/);
    },
  );
});
