import { describe, it, expect } from "vitest";
import { getRoleLabel, ROLE_LABELS } from "./roles";

describe("getRoleLabel — etiquetas UI data/roles.md §1", () => {
  it("mapea los tres ids del catálogo", () => {
    expect(getRoleLabel("gestor_institucional")).toBe("Gestor institucional");
    expect(getRoleLabel("gestor_regional")).toBe("Gestor regional");
    expect(getRoleLabel("representante_empresarial")).toBe("Representante empresarial");
  });

  it("no inventa etiqueta para un id desconocido", () => {
    expect(getRoleLabel("admin")).toBe("admin");
  });

  it("el mapa no incluye admin ni member", () => {
    expect(ROLE_LABELS.admin).toBeUndefined();
    expect(ROLE_LABELS.member).toBeUndefined();
  });
});
