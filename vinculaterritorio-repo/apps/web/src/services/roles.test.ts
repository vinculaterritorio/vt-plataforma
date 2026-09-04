import { describe, it, expect } from "vitest";
import { getRoleLabel, ROLE_LABELS, canRegisterNeed, canStructureNeed, canEditNeedDraft, canManageMemberships } from "./roles";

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

  it("solo la industria registra; la universidad estructura", () => {
    expect(canRegisterNeed("representante_empresarial")).toBe(true);
    expect(canRegisterNeed("gestor_institucional")).toBe(false);
    expect(canRegisterNeed("gestor_regional")).toBe(false);
    expect(canStructureNeed("gestor_institucional")).toBe(true);
    expect(canStructureNeed("representante_empresarial")).toBe(false);
    expect(canEditNeedDraft("gestor_regional")).toBe(false);
    expect(canManageMemberships("gestor_institucional")).toBe(true);
    expect(canManageMemberships("gestor_regional")).toBe(true);
    expect(canManageMemberships("representante_empresarial")).toBe(false);
    expect(canManageMemberships(undefined, true)).toBe(true);
    expect(canRegisterNeed(undefined, true)).toBe(false);
    expect(canRegisterNeed("gestor_institucional", true)).toBe(false);
    expect(canStructureNeed(undefined, true)).toBe(false);
  });
});
