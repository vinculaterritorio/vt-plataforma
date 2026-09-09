import { describe, it, expect } from "vitest";
import { getRoleLabel, ROLE_LABELS, canRegisterNeed, canStructureNeed, canEditNeedDraft, canManageMemberships, canManageUnits } from "./roles";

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

    /*
     * LA COMBINACIÓN QUE FALTABA, Y QUE COSTÓ UNA PANTALLA MENTIROSA.
     *
     * Se fijaban «gestor», «representante» y «plataforma sin rol» por
     * separado; nunca las dos cosas a la vez. Con `platformAdmin` en true y un
     * rol de catálogo que NO administra, esto devolvía true —el `||` decidía
     * antes de mirar el rol— y /memberships pintaba la pantalla entera de
     * gestión mientras el API respondía 403 a cada carga. Medido en vivo el
     * 09-09-2026 con María Fuentes.
     *
     * El servidor no mira `platformAdmin` para esta policy: `policy.guard.ts`
     * exige que `ctx.role` esté en `MEMBERSHIP_ADMIN_ROLES`. Aquí se fija esa
     * misma regla por los dos lados.
     */
    expect(canManageMemberships("representante_empresarial", true)).toBe(false);
    expect(canManageMemberships("gestor_institucional", true)).toBe(true);
    expect(canManageMemberships("gestor_regional", true)).toBe(true);

    // Y `canManageUnits` delega en ésta, así que hereda la corrección: se
    // comprueba, porque «delega» es una afirmación sobre el código de hoy.
    expect(canManageUnits("representante_empresarial", true)).toBe(false);
    expect(canRegisterNeed(undefined, true)).toBe(false);
    expect(canRegisterNeed("gestor_institucional", true)).toBe(false);
    expect(canStructureNeed(undefined, true)).toBe(false);
  });
});
