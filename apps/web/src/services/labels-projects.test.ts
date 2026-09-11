import { describe, it, expect } from "vitest";
import {
  projectStatusLabel,
  deliverableStatusLabel,
  riskLevelLabel,
  riskStatusLabel,
  PROJECT_STATUSES,
  RISK_LEVELS,
  auditEventLabel,
  PROJECT_MEMBER_ROLES,
  PROJECT_ORG_ROLES,
  projectMemberRoleLabel,
  projectOrgRoleLabel,
} from "./labels";

describe("etiquetas de proyecto (M05)", () => {
  it("cubre los ocho estados del flujo, sin dejar ninguno crudo", () => {
    // Los ocho del documento institucional §26 y del CHECK de la migración 0012.
    // Si el backend gana un estado y aquí no se traduce, el usuario ve el id.
    expect(PROJECT_STATUSES).toHaveLength(8);
    for (const estado of PROJECT_STATUSES) {
      expect(projectStatusLabel(estado), estado).not.toBe(estado);
    }
  });

  it("distingue cerrado de suspendido: no son lo mismo para nadie", () => {
    expect(projectStatusLabel("suspendido")).toBe("Suspendido");
    expect(projectStatusLabel("cierre")).toBe("Cerrado");
    expect(projectStatusLabel("evaluacion")).toBe("En evaluación");
  });

  it("un estado que no conoce lo muestra tal cual, sin inventar", () => {
    expect(projectStatusLabel("en_veremos")).toBe("en_veremos");
  });

  it("traduce los cuatro estados de entregable", () => {
    expect(deliverableStatusLabel("pendiente")).toBe("Pendiente");
    expect(deliverableStatusLabel("en_curso")).toBe("En curso");
    expect(deliverableStatusLabel("entregado")).toBe("Entregado");
    expect(deliverableStatusLabel("rechazado")).toBe("Rechazado");
  });

  it("nombra probabilidad e impacto con la misma escala de tres", () => {
    expect(RISK_LEVELS).toHaveLength(3);
    expect(riskLevelLabel("baja")).toBe("Baja");
    expect(riskLevelLabel("media")).toBe("Media");
    expect(riskLevelLabel("alta")).toBe("Alta");
    // El impacto va en masculino en el wire; la etiqueta no debe delatarlo.
    expect(riskLevelLabel("bajo")).toBe("Bajo");
    expect(riskLevelLabel("alto")).toBe("Alto");
  });

  it("«materializado» no se suaviza: un riesgo que ocurrió tiene que leerse así", () => {
    expect(riskStatusLabel("abierto")).toBe("Abierto");
    expect(riskStatusLabel("mitigado")).toBe("Mitigado");
    expect(riskStatusLabel("materializado")).toBe("Materializado");
    expect(riskStatusLabel("cerrado")).toBe("Cerrado");
  });
});

describe("etiquetas de eventos de proyecto", () => {
  it("traduce TODOS los eventos que el API emite para un proyecto", async () => {
    // El guard no es una lista escrita a mano —esa se queda vieja el dia que
    // alguien anada un evento y nadie lo note—: se leen los eventType del
    // servicio del API y se exige etiqueta para cada uno. Si el archivo se
    // mueve, el test falla en vez de pasar en silencio.
    // Desde process.cwd() y no desde import.meta.url: bajo jsdom la url del
    // modulo no es de esquema file y readFileSync la rechaza. vitest corre
    // siempre con apps/web como directorio de trabajo.
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const fuente = readFileSync(
      resolve(process.cwd(), "../api/src/modules/projects/project.service.ts"),
      "utf8",
    );
    const emitidos = [...fuente.matchAll(/eventType:\s*"([A-Za-z]+)"/g)].map((m) => m[1]!);

    expect(emitidos.length, "no se leyo ningun evento: revisa la ruta").toBeGreaterThan(5);
    for (const evento of new Set(emitidos)) {
      expect(auditEventLabel(evento), evento).not.toBe(evento);
    }
  });
});

describe("papeles de equipo y de organizacion", () => {
  it("los papeles de miembro del frontend son los del CHECK de la migracion", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const ddl = readFileSync(
      resolve(process.cwd(), "../../db/migrations/0012_proyectos.sql"),
      "utf8",
    );
    const bloque = /project_member_role_check[\s\S]*?ARRAY\[([\s\S]*?)\]/.exec(ddl);
    expect(bloque, "no se encontro project_member_role_check").not.toBeNull();
    const deLaBase = [...bloque![1]!.matchAll(/'([a-z]+)'/g)].map((m) => m[1]!).sort();
    expect(deLaBase).toEqual([...PROJECT_MEMBER_ROLES].sort());
    for (const r of PROJECT_MEMBER_ROLES) expect(projectMemberRoleLabel(r), r).not.toBe(r);
  });

  it("y los de organizacion tambien", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const ddl = readFileSync(
      resolve(process.cwd(), "../../db/migrations/0012_proyectos.sql"),
      "utf8",
    );
    const bloque = /project_organization_role_check[\s\S]*?ARRAY\[([\s\S]*?)\]/.exec(ddl);
    expect(bloque, "no se encontro project_organization_role_check").not.toBeNull();
    const deLaBase = [...bloque![1]!.matchAll(/'([a-z]+)'/g)].map((m) => m[1]!).sort();
    expect(deLaBase).toEqual([...PROJECT_ORG_ROLES].sort());
    for (const r of PROJECT_ORG_ROLES) expect(projectOrgRoleLabel(r), r).not.toBe(r);
  });
});
