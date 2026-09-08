/**
 * Financiamiento — M13. Los dos P0 del módulo, vistos desde el servicio.
 *
 * La base ya impide escribir «aprobado» en una pre-evaluación y guardar un
 * resultado oficial sin fuente. Lo que el servicio añade es DECIR POR QUÉ: un
 * 400 mudo haría pensar en una errata, cuando lo que hay es una regla.
 */
import { describe, it, expect } from "vitest";
import type { RequestContext } from "@vt/contracts";
import {
  crearPreEvaluacion,
  registrarResultadoOficial,
  crearPostulacion,
  presentarPostulacion,
  RESULTADOS_DE_PREEVALUACION,
  RESULTADOS_OFICIALES,
  ESTADOS_DE_CRITERIO,
} from "./funding.service";

const ctx: RequestContext = {
  requestId: "req-1",
  correlationId: "corr-1",
  identityId: "id-maria",
  membershipId: "m-1",
  organizationId: "org-A",
  role: "gestor_institucional",
  scope: [],
};

function fakeTx(responder: (sql: string) => unknown[]) {
  const calls: { sql: string; params: unknown[] }[] = [];
  return {
    calls,
    query(sql: string, params: unknown[] = []) {
      calls.push({ sql, params });
      return Promise.resolve(responder(sql));
    },
  };
}

const base = (over: (sql: string) => unknown[] | null = () => null) => (sql: string) => {
  const propio = over(sql);
  if (propio !== null) return propio;
  if (/FROM funding_call/.test(sql)) return [{ id: "call-1" }];
  if (/FROM project\b/.test(sql)) return [{ id: "proj-1" }];
  if (/FROM funding_application/.test(sql))
    return [{ id: "app-1", organization_id: "org-A", status: "preparacion" }];
  return [{ id: "x" }];
};

const FUNDAMENTO = "Tiene inicio de actividades y experiencia previa en el instrumento.";

describe("P0 RF-006: una pre-evaluación no es una decisión", () => {
  it("«aprobado» y «rechazado» se rechazan, y el mensaje dice por qué", async () => {
    // Un 400 mudo haría pensar en una errata. Lo que hay es una regla, y quien
    // la topa tiene que entenderla a la primera.
    for (const outcome of ["aprobado", "rechazado", "adjudicado"]) {
      const tx = fakeTx(base());
      await expect(
        crearPreEvaluacion(tx, ctx, "call-1", {
          subjectType: "project",
          subjectId: "proj-1",
          origin: "ia",
          outcome,
          rationale: FUNDAMENTO,
        }),
        outcome,
      ).rejects.toThrow(/no es una decisión|no vinculante/i);
    }
  });

  it("los tres que sí valen son estimaciones, no veredictos", async () => {
    expect(RESULTADOS_DE_PREEVALUACION).toEqual([
      "probable",
      "improbable",
      "requiere_revision",
    ]);
    // Y ninguno coincide con los oficiales: los vocabularios son disjuntos.
    for (const r of RESULTADOS_DE_PREEVALUACION) {
      expect(RESULTADOS_OFICIALES as readonly string[]).not.toContain(r);
    }
  });

  it("una estimación sin fundamento no se guarda", async () => {
    const tx = fakeTx(base());
    await expect(
      crearPreEvaluacion(tx, ctx, "call-1", {
        subjectType: "project",
        subjectId: "proj-1",
        origin: "ia",
        outcome: "probable",
        rationale: "encaja",
      }),
    ).rejects.toMatchObject({ code: "VT_VALIDATION_FAILED" });
  });

  it("el sujeto tiene que ser VISIBLE: la clave foránea no lo comprueba", async () => {
    const tx = fakeTx(base((sql) => (/FROM project\b/.test(sql) ? [] : null)));
    await expect(
      crearPreEvaluacion(tx, ctx, "call-1", {
        subjectType: "project",
        subjectId: "ajeno",
        origin: "manual",
        outcome: "probable",
        rationale: FUNDAMENTO,
      }),
    ).rejects.toMatchObject({ code: "VT_NOT_FOUND" });
  });

  it("una convocatoria que no existe es 404", async () => {
    const tx = fakeTx(base((sql) => (/FROM funding_call/.test(sql) ? [] : null)));
    await expect(
      crearPreEvaluacion(tx, ctx, "inventada", {
        subjectType: "project",
        subjectId: "proj-1",
        origin: "ia",
        outcome: "probable",
        rationale: FUNDAMENTO,
      }),
    ).rejects.toMatchObject({ code: "VT_NOT_FOUND" });
  });

  it("los criterios admiten «dudoso», que es el que hace honesta la lista", async () => {
    // Sin él, todo criterio inseguro acabaría en «cumplido».
    expect(ESTADOS_DE_CRITERIO).toContain("dudoso");
    expect(ESTADOS_DE_CRITERIO).toHaveLength(3);
  });

  it("el origen queda registrado: la IA propone, no decide (RF-012)", async () => {
    const tx = fakeTx(base());
    await crearPreEvaluacion(tx, ctx, "call-1", {
      subjectType: "project",
      subjectId: "proj-1",
      origin: "ia",
      outcome: "probable",
      rationale: FUNDAMENTO,
    });
    const ins = tx.calls.find((c) => c.sql.includes("INSERT INTO funding_prescreen"))!;
    expect(ins.params).toContain("ia");
  });
});

describe("P0 RF-011/012: un resultado oficial exige fuente verificable", () => {
  it("sin URL ni fecha no se registra, y el mensaje lo explica", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM funding_application/.test(sql)
        ? [{ id: "app-1", organization_id: "org-A", status: "presentada" }]
        : null,
    ));
    await expect(
      registrarResultadoOficial(tx, ctx, "app-1", { result: "adjudicado" }),
    ).rejects.toThrow(/fuente|verific/i);
  });

  it("con una palabra de pre-evaluación tampoco", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM funding_application/.test(sql)
        ? [{ id: "app-1", organization_id: "org-A", status: "presentada" }]
        : null,
    ));
    await expect(
      registrarResultadoOficial(tx, ctx, "app-1", {
        result: "probable",
        sourceUrl: "https://www.corfo.cl/r",
        verifiedOn: "2026-09-05",
      }),
    ).rejects.toMatchObject({ code: "VT_VALIDATION_FAILED" });
  });

  it("una URL que no es una URL se rechaza: «lo dijo un correo» no es fuente", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM funding_application/.test(sql)
        ? [{ id: "app-1", organization_id: "org-A", status: "presentada" }]
        : null,
    ));
    await expect(
      registrarResultadoOficial(tx, ctx, "app-1", {
        result: "adjudicado",
        sourceUrl: "me lo dijo un correo",
        verifiedOn: "2026-09-05",
      }),
    ).rejects.toMatchObject({ code: "VT_VALIDATION_FAILED" });
  });

  it("con los tres datos, se registra", async () => {
    // El lado que debe pasar: sin él, lo anterior se cumpliría no registrando
    // nunca un resultado.
    const tx = fakeTx(base((sql) =>
      /FROM funding_application/.test(sql)
        ? [{ id: "app-1", organization_id: "org-A", status: "presentada" }]
        : null,
    ));
    await expect(
      registrarResultadoOficial(tx, ctx, "app-1", {
        result: "adjudicado",
        sourceUrl: "https://www.corfo.cl/resultados/2026-2",
        verifiedOn: "2026-09-05",
      }),
    ).resolves.toBeDefined();
  });

  it("no se registra el resultado de una postulación que no se ha presentado", async () => {
    // Un resultado antes de presentar es imposible, y guardarlo diría que hubo
    // un fallo sobre algo que nadie entregó.
    const tx = fakeTx(base());
    await expect(
      registrarResultadoOficial(tx, ctx, "app-1", {
        result: "adjudicado",
        sourceUrl: "https://www.corfo.cl/r",
        verifiedOn: "2026-09-05",
      }),
    ).rejects.toMatchObject({ code: "VT_CONFLICT" });
  });
});

describe("postulación (RF-008, RF-010) y RF-011 de M05", () => {
  it("nace en preparación y sin fecha de presentación", async () => {
    const tx = fakeTx(base());
    await crearPostulacion(tx, ctx, "call-1", { title: "Postulación Voucher" });
    const ins = tx.calls.find((c) => c.sql.includes("INSERT INTO funding_application"))!;
    expect(ins.sql).not.toContain("submitted_on");
  });

  it("relacionarla con un proyecto exige que el proyecto se vea (M05 RF-011)", async () => {
    const tx = fakeTx(base((sql) => (/FROM project\b/.test(sql) ? [] : null)));
    await expect(
      crearPostulacion(tx, ctx, "call-1", { title: "X", projectId: "ajeno" }),
    ).rejects.toMatchObject({ code: "VT_NOT_FOUND" });
  });

  it("presentar exige la fecha en que se presentó", async () => {
    const tx = fakeTx(base());
    await expect(presentarPostulacion(tx, ctx, "app-1", {})).rejects.toMatchObject({
      code: "VT_VALIDATION_FAILED",
    });
  });

  it("presentar dos veces es 409", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM funding_application/.test(sql)
        ? [{ id: "app-1", organization_id: "org-A", status: "presentada" }]
        : null,
    ));
    await expect(
      presentarPostulacion(tx, ctx, "app-1", { submittedOn: "2026-09-01" }),
    ).rejects.toMatchObject({ code: "VT_CONFLICT" });
  });

  it("la postulación de otra organización no se toca", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM funding_application/.test(sql)
        ? [{ id: "app-1", organization_id: "org-B", status: "preparacion" }]
        : null,
    ));
    await expect(
      presentarPostulacion(tx, ctx, "app-1", { submittedOn: "2026-09-01" }),
    ).rejects.toMatchObject({ code: "VT_NOT_FOUND" });
  });
});
