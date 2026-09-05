/**
 * Hitos, entregables y riesgos — RF-005, RF-006, RF-007.
 *
 * Todos cuelgan de un proyecto y comparten dos reglas que la base no impone:
 *
 *  1. El proyecto padre tiene que ser visible en el tenant. RLS lo esconde al
 *     leer, pero un INSERT con un project_id ajeno fallaría por la política con
 *     un error del driver; se responde 404 antes, que es lo que el contrato pide.
 *  2. La evidencia de un entregable tiene que ser visible en el tenant. **Esto la
 *     base NO lo comprueba**: medido el 05-09-2026, un file_asset de otra
 *     organización es invisible al leer (0 filas) y sin embargo el INSERT que lo
 *     enlaza pasa, porque las comprobaciones de clave foránea de PostgreSQL no
 *     atraviesan RLS. Deja una referencia cruzada entre tenants que nadie pidió.
 */
import { describe, it, expect } from "vitest";
import type { RequestContext } from "@vt/contracts";
import {
  crearHito,
  cumplirHito,
  crearEntregable,
  entregarEntregable,
  registrarRiesgo,
  cambiarEstadoRiesgo,
  PROBABILIDADES,
  IMPACTOS,
  sumarOrganizacion,
  listarOrganizaciones,
  listarMiembros,
  agregarMiembro,
  listarCandidatos,
} from "./project.service";

const ctx: RequestContext = {
  requestId: "req-1",
  correlationId: "corr-1",
  identityId: "id-maria",
  membershipId: "m-1",
  organizationId: "org-A",
  role: "gestor_institucional",
  scope: [],
};

interface Call {
  sql: string;
  params: unknown[];
}
function fakeTx(responder: (sql: string) => unknown[]) {
  const calls: Call[] = [];
  return {
    calls,
    query(sql: string, params: unknown[] = []) {
      calls.push({ sql, params });
      return Promise.resolve(responder(sql));
    },
  };
}

const proyecto = { id: "proj-1", organization_id: "org-A", closed_at: null };

/** Proyecto visible; el resto de tablas responden una fila genérica. */
const base = (over: (sql: string) => unknown[] | null = () => null) => (sql: string) => {
  const propio = over(sql);
  if (propio !== null) return propio;
  if (/FROM project\b/.test(sql)) return [proyecto];
  return [{ id: "hijo-1" }];
};

describe("hitos (RF-005)", () => {
  it("se crean colgando de un proyecto visible, con el tenant fijado antes", async () => {
    const tx = fakeTx(base());
    await crearHito(tx, ctx, "proj-1", { title: "Prototipo", plannedOn: "2026-10-01" });

    expect(tx.calls[0]!.sql).toContain("set_config('vt.organization_id'");
    const ins = tx.calls.find((c) => c.sql.includes("INSERT INTO milestone"))!;
    expect(ins.params[1], "la organización sale de ctx").toBe("org-A");
  });

  it("un proyecto que no se ve es 404, no un error de la política", async () => {
    const tx = fakeTx(base((sql) => (/FROM project\b/.test(sql) ? [] : null)));
    await expect(
      crearHito(tx, ctx, "ajeno", { title: "H", plannedOn: "2026-10-01" }),
    ).rejects.toMatchObject({ code: "VT_NOT_FOUND" });
  });

  it("sin fecha comprometida no hay hito", async () => {
    const tx = fakeTx(base());
    await expect(crearHito(tx, ctx, "proj-1", { title: "H" })).rejects.toMatchObject({
      code: "VT_VALIDATION_FAILED",
    });
  });

  it("cumplir un hito registra la fecha real, distinta de la comprometida", async () => {
    // planned_on vs met_on es lo que hace medible «proyectos con hitos al día»
    // (§34 del documento). Si se pisara la comprometida, el indicador diría que
    // todo se cumplió a tiempo, siempre.
    const tx = fakeTx(base((sql) => (/FROM milestone/.test(sql) ? [{ id: "h1", met_on: null }] : null)));
    await cumplirHito(tx, ctx, "h1");

    const upd = tx.calls.find((c) => c.sql.includes("UPDATE milestone"))!;
    expect(upd.sql).toContain("met_on");
    expect(upd.sql).not.toContain("planned_on =");
  });

  it("cumplir dos veces es 409", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM milestone/.test(sql) ? [{ id: "h1", met_on: "2026-10-01" }] : null,
    ));
    await expect(cumplirHito(tx, ctx, "h1")).rejects.toMatchObject({ code: "VT_CONFLICT" });
  });
});

describe("entregables (RF-006)", () => {
  it("nacen pendientes y sin fecha de entrega", async () => {
    const tx = fakeTx(base());
    await crearEntregable(tx, ctx, "proj-1", { title: "Informe final" });
    const ins = tx.calls.find((c) => c.sql.includes("INSERT INTO deliverable"))!;
    expect(ins.sql).not.toContain("delivered_at");
  });

  it("entregar exige evidencia visible en el tenant", async () => {
    // La FK la aceptaría: las comprobaciones de clave foránea no pasan por RLS.
    const tx = fakeTx(base((sql) => {
      if (/FROM deliverable/.test(sql)) return [{ id: "e1", status: "pendiente" }];
      if (/FROM file_asset/.test(sql)) return []; // no visible: de otra organización
      return null;
    }));
    await expect(entregarEntregable(tx, ctx, "e1", "file-ajeno")).rejects.toMatchObject({
      code: "VT_NOT_FOUND",
    });
  });

  it("con evidencia propia entrega y sella la fecha", async () => {
    const tx = fakeTx(base((sql) => {
      if (/FROM deliverable/.test(sql)) return [{ id: "e1", status: "pendiente" }];
      if (/FROM file_asset/.test(sql)) return [{ id: "file-1" }];
      return null;
    }));
    await entregarEntregable(tx, ctx, "e1", "file-1");

    const upd = tx.calls.find((c) => c.sql.includes("UPDATE deliverable"))!;
    expect(upd.params).toContain("entregado");
    expect(upd.sql).toContain("delivered_at");
  });

  it("se puede entregar sin evidencia, y entonces no se consulta ninguna", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM deliverable/.test(sql) ? [{ id: "e1", status: "pendiente" }] : null,
    ));
    await entregarEntregable(tx, ctx, "e1");
    expect(tx.calls.some((c) => c.sql.includes("FROM file_asset"))).toBe(false);
  });

  it("entregar dos veces es 409", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM deliverable/.test(sql) ? [{ id: "e1", status: "entregado" }] : null,
    ));
    await expect(entregarEntregable(tx, ctx, "e1")).rejects.toMatchObject({
      code: "VT_CONFLICT",
    });
  });
});

describe("riesgos (RF-007)", () => {
  it("probabilidad e impacto salen de sus catálogos", async () => {
    for (const p of PROBABILIDADES) {
      for (const i of IMPACTOS) {
        const tx = fakeTx(base());
        await expect(
          registrarRiesgo(tx, ctx, "proj-1", { description: "d", likelihood: p, impact: i }),
        ).resolves.toBeDefined();
      }
    }
  });

  it("una probabilidad inventada es 400", async () => {
    const tx = fakeTx(base());
    await expect(
      registrarRiesgo(tx, ctx, "proj-1", {
        description: "d",
        likelihood: "altisima",
        impact: "alto",
      }),
    ).rejects.toMatchObject({ code: "VT_VALIDATION_FAILED" });
  });

  it("sin descripción no hay riesgo: un riesgo sin enunciar no se puede mitigar", async () => {
    const tx = fakeTx(base());
    await expect(
      registrarRiesgo(tx, ctx, "proj-1", { description: "  ", likelihood: "alta", impact: "alto" }),
    ).rejects.toMatchObject({ code: "VT_VALIDATION_FAILED" });
  });

  it("materializar un riesgo es un cambio de estado ordinario", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM project_risk/.test(sql) ? [{ id: "r1", status: "abierto" }] : null,
    ));
    await cambiarEstadoRiesgo(tx, ctx, "r1", "materializado");
    const upd = tx.calls.find((c) => c.sql.includes("UPDATE project_risk"))!;
    expect(upd.params).toContain("materializado");
  });

  it("un estado de riesgo inventado es 400", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM project_risk/.test(sql) ? [{ id: "r1", status: "abierto" }] : null,
    ));
    await expect(cambiarEstadoRiesgo(tx, ctx, "r1", "olvidado")).rejects.toMatchObject({
      code: "VT_VALIDATION_FAILED",
    });
  });
});

describe("organizaciones del proyecto (RF-003)", () => {
  it("suma una organización con un papel del catálogo", async () => {
    const tx = fakeTx(base());
    await sumarOrganizacion(tx, ctx, "proj-1", "org-B", "coejecutora");

    const ins = tx.calls.find((c) => c.sql.includes("INSERT INTO project_organization"))!;
    expect(ins.params).toEqual(["proj-1", "org-B", "coejecutora"]);
  });

  it("un papel inventado es 400", async () => {
    const tx = fakeTx(base());
    await expect(
      sumarOrganizacion(tx, ctx, "proj-1", "org-B", "patrocinadora"),
    ).rejects.toMatchObject({ code: "VT_VALIDATION_FAILED" });
  });

  it("la organización dueña no se suma a sí misma: ya está", async () => {
    // Si se dejara, `agregarMiembro` la contaría dos veces y —peor— el listado
    // mostraría a la dueña como si fuera una parte externa del convenio.
    const tx = fakeTx(base());
    await expect(
      sumarOrganizacion(tx, ctx, "proj-1", "org-A", "coejecutora"),
    ).rejects.toMatchObject({ code: "VT_CONFLICT" });
  });

  it("una organización que no existe es 404, no un error de clave foránea", async () => {
    const tx = fakeTx(base((sql) => (/FROM organization/.test(sql) ? [] : null)));
    await expect(
      sumarOrganizacion(tx, ctx, "proj-1", "org-fantasma", "coejecutora"),
    ).rejects.toMatchObject({ code: "VT_NOT_FOUND" });
  });

  it("sobre un proyecto que no se ve es 404", async () => {
    const tx = fakeTx(base((sql) => (/FROM project\b/.test(sql) ? [] : null)));
    await expect(
      sumarOrganizacion(tx, ctx, "ajeno", "org-B", "coejecutora"),
    ).rejects.toMatchObject({ code: "VT_NOT_FOUND" });
  });

  it("listar trae el nombre, no sólo el identificador", async () => {
    // Un listado de uuid no es un listado: nadie reconoce a su contraparte por
    // el identificador. organization no está bajo RLS —es el plano de identidad
    // global—, así que el nombre de una co-ejecutora de otro tenant sí se puede
    // mostrar, que es justo lo que un proyecto multi-institucional necesita.
    const tx = fakeTx(base((sql) =>
      /FROM project_organization/.test(sql)
        ? [{ organization_id: "org-B", legal_name: "Agrícola Las Vegas", role: "coejecutora" }]
        : null,
    ));
    const filas = await listarOrganizaciones(tx, ctx, "proj-1");
    expect(filas[0]!.legal_name).toBe("Agrícola Las Vegas");
  });
});

describe("equipo del proyecto (RF-004)", () => {
  it("listar miembros trae el nombre de la persona y su organización", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM project_member/.test(sql)
        ? [
            {
              membership_id: "m-1",
              role: "responsable",
              full_name: "María Fuentes",
              legal_name: "Universidad Adventista de Chile",
            },
          ]
        : null,
    ));
    const filas = await listarMiembros(tx, ctx, "proj-1");
    expect(filas[0]!.full_name).toBe("María Fuentes");
    expect(filas[0]!.legal_name).toBe("Universidad Adventista de Chile");
  });

  it("el equipo de un proyecto que no se ve es 404", async () => {
    const tx = fakeTx(base((sql) => (/FROM project\b/.test(sql) ? [] : null)));
    await expect(listarMiembros(tx, ctx, "ajeno")).rejects.toMatchObject({
      code: "VT_NOT_FOUND",
    });
  });

  it("una persona de una co-ejecutora YA sumada sí entra al equipo", async () => {
    // Esta rama existía desde el primer commit de M05 y era inalcanzable: nadie
    // podía escribir en project_organization, así que el conjunto permitido
    // nunca crecía más allá de la organización dueña. La regla estaba escrita,
    // probada con un tx falso, y muerta en producción.
    const tx = fakeTx((sql) => {
      if (/FROM project\b/.test(sql)) return [proyecto];
      if (/FROM membership/.test(sql)) return [{ organization_id: "org-B" }];
      if (/FROM project_organization/.test(sql)) return [{ organization_id: "org-B" }];
      return [{ id: "x" }];
    });
    await expect(
      agregarMiembro(tx, ctx, "proj-1", "m-de-org-B", "participante"),
    ).resolves.toBeUndefined();
  });

  it("y una de una organización que NO es co-ejecutora sigue sin entrar", async () => {
    const tx = fakeTx((sql) => {
      if (/FROM project\b/.test(sql)) return [proyecto];
      if (/FROM membership/.test(sql)) return [{ organization_id: "org-Z" }];
      if (/FROM project_organization/.test(sql)) return [{ organization_id: "org-B" }];
      return [{ id: "x" }];
    });
    await expect(
      agregarMiembro(tx, ctx, "proj-1", "m-de-org-Z", "participante"),
    ).rejects.toMatchObject({ code: "VT_VALIDATION_FAILED" });
  });
});

describe("candidatos al equipo (RF-004)", () => {
  it("ofrece la organización dueña Y las que ya participan, y nadie más", async () => {
    // El selector de la pantalla usaba /admin/memberships, que sólo devuelve la
    // organización ACTIVA. Con eso, la rama de co-ejecutoras que el API acepta
    // no era alcanzable por ninguna persona: sólo por curl. Un permiso que
    // ninguna pantalla puede ejercer es un permiso que no existe.
    const tx = fakeTx((sql) => {
      if (/FROM project\b/.test(sql)) return [proyecto];
      if (/FROM project_organization/.test(sql)) return [{ organization_id: "org-B" }];
      if (/FROM membership/.test(sql)) return [{ id: "m-1", organization_id: "org-A" }];
      return [];
    });
    await listarCandidatos(tx, ctx, "proj-1");

    const q = tx.calls.find((c) => c.sql.includes("FROM membership"))!;
    expect(q.params[0], "duena y participantes, en un solo ANY").toEqual(["org-A", "org-B"]);
  });

  it("sólo membresías vigentes: una revocada no es candidata", async () => {
    const tx = fakeTx((sql) => {
      if (/FROM project\b/.test(sql)) return [proyecto];
      if (/FROM project_organization/.test(sql)) return [];
      return [];
    });
    await listarCandidatos(tx, ctx, "proj-1");
    const q = tx.calls.find((c) => c.sql.includes("FROM membership"))!;
    expect(q.sql).toContain("status = 'active'");
  });

  it("sobre un proyecto que no se ve es 404", async () => {
    const tx = fakeTx(base((sql) => (/FROM project\b/.test(sql) ? [] : null)));
    await expect(listarCandidatos(tx, ctx, "ajeno")).rejects.toMatchObject({
      code: "VT_NOT_FOUND",
    });
  });
});
