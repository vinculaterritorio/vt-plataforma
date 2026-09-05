/**
 * Convenios — M06.
 *
 * El corazón es `estadoEfectivo()`, una función pura: «vencido» no se guarda, se
 * calcula comparando con hoy. Por eso se puede probar a fondo y sin base de
 * datos, y por eso el reloj se pasa como argumento en vez de leerse dentro —un
 * test que dependiera de la fecha real caducaría solo—.
 */
import { describe, it, expect } from "vitest";
import type { RequestContext } from "@vt/contracts";
import {
  estadoEfectivo,
  crearConvenio,
  activarConvenio,
  terminarConvenio,
  relacionarProyecto,
  ESTADOS_GUARDABLES,
  ESTADOS_EFECTIVOS,
  DIAS_DE_AVISO_POR_DEFECTO,
} from "./agreement.service";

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

const convenio = {
  id: "ag-1",
  organization_id: "org-A",
  status: "borrador",
  valid_from: "2026-01-01",
  valid_until: "2026-12-31",
};

const base = (over: (sql: string) => unknown[] | null = () => null) => (sql: string) => {
  const propio = over(sql);
  if (propio !== null) return propio;
  if (/FROM agreement\b/.test(sql)) return [convenio];
  if (/FROM project\b/.test(sql)) return [{ id: "proj-1" }];
  return [{ id: "x" }];
};

const HOY = new Date("2026-06-15");

describe("estadoEfectivo (RF-006): vencido se calcula, no se guarda", () => {
  it("un vigente dentro de su ventana está vigente", () => {
    expect(
      estadoEfectivo({ status: "vigente", valid_from: "2026-01-01", valid_until: "2026-12-31" }, HOY),
    ).toBe("vigente");
  });

  it("un vigente cuya fecha ya pasó está VENCIDO, sin que nadie haya tocado nada", () => {
    // Es el punto del módulo. Si «vencido» fuera un campo, el sistema diría
    // «vigente» de un convenio caducado hasta que alguien ejecutara algo.
    expect(
      estadoEfectivo({ status: "vigente", valid_from: "2026-01-01", valid_until: "2026-05-31" }, HOY),
    ).toBe("vencido");
    expect(ESTADOS_GUARDABLES).not.toContain("vencido");
    expect(ESTADOS_EFECTIVOS).toContain("vencido");
  });

  it("y vuelve a estar vigente si se prorroga: por eso no se guarda", () => {
    // Un estado que puede desandarse no se materializa. Es la diferencia con la
    // caducidad de una invitación (0014), que es terminal.
    const prorrogado = { status: "vigente", valid_from: "2026-01-01", valid_until: "2027-12-31" };
    expect(estadoEfectivo(prorrogado, HOY)).toBe("vigente");
  });

  it("uno que empieza en el futuro no está vigente todavía", () => {
    expect(
      estadoEfectivo({ status: "vigente", valid_from: "2026-09-01", valid_until: "2027-01-01" }, HOY),
    ).toBe("por_comenzar");
  });

  it("terminado manda sobre las fechas: lo decidió una persona", () => {
    // Un convenio terminado en marzo no es «vigente» sólo porque su ventana
    // llegue hasta diciembre.
    expect(
      estadoEfectivo(
        { status: "terminado", valid_from: "2026-01-01", valid_until: "2026-12-31" },
        HOY,
      ),
    ).toBe("terminado");
  });

  it("un borrador es un borrador aunque tenga fechas pasadas", () => {
    expect(
      estadoEfectivo({ status: "borrador", valid_from: "2020-01-01", valid_until: "2020-12-31" }, HOY),
    ).toBe("borrador");
  });

  it("el último día cuenta como vigente", () => {
    // Un convenio que vence «el 15» vale el 15. Usar `<` en vez de `<=` lo
    // cortaría un día antes, y nadie lo notaría hasta una auditoría.
    expect(
      estadoEfectivo({ status: "vigente", valid_from: "2026-01-01", valid_until: "2026-06-15" }, HOY),
    ).toBe("vigente");
  });
});

describe("crear y activar (RF-001, RF-003)", () => {
  it("nace en borrador, sin fechas obligatorias", async () => {
    const tx = fakeTx(base());
    await crearConvenio(tx, ctx, { title: "Convenio marco" });
    const ins = tx.calls.find((c) => c.sql.includes("INSERT INTO agreement"))!;
    expect(ins.params[0]).toBe("org-A");
    expect(ins.sql).not.toContain("status");
  });

  it("sin título no hay convenio", async () => {
    const tx = fakeTx(base());
    await expect(crearConvenio(tx, ctx, { title: "  " })).rejects.toMatchObject({
      code: "VT_VALIDATION_FAILED",
    });
  });

  it("activar sin fechas es 400, no un error de la restricción", async () => {
    // El CHECK ya lo impide, pero reventaría con su nombre dentro (B3 §32).
    const tx = fakeTx(base((sql) =>
      /FROM agreement\b/.test(sql)
        ? [{ ...convenio, valid_from: null, valid_until: null }]
        : null,
    ));
    await expect(activarConvenio(tx, ctx, "ag-1", {})).rejects.toMatchObject({
      code: "VT_VALIDATION_FAILED",
    });
  });

  it("activar con una vigencia al revés es 400", async () => {
    const tx = fakeTx(base());
    await expect(
      activarConvenio(tx, ctx, "ag-1", { validFrom: "2027-01-01", validUntil: "2026-01-01" }),
    ).rejects.toMatchObject({ code: "VT_VALIDATION_FAILED" });
  });

  it("no se activa el convenio de otra organización", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM agreement\b/.test(sql) ? [{ ...convenio, organization_id: "org-B" }] : null,
    ));
    await expect(activarConvenio(tx, ctx, "ag-1", {})).rejects.toMatchObject({
      code: "VT_NOT_FOUND",
    });
  });
});

describe("terminar", () => {
  it("exige fecha y motivo", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM agreement\b/.test(sql) ? [{ ...convenio, status: "vigente" }] : null,
    ));
    // «corto» tiene cinco caracteres y no explica nada: por eso el minimo son
    // diez, los mismos que la nota de cierre de un proyecto.
    await expect(terminarConvenio(tx, ctx, "ag-1", "corto")).rejects.toMatchObject({
      code: "VT_VALIDATION_FAILED",
    });
  });

  it("un convenio ya terminado no se termina otra vez", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM agreement\b/.test(sql) ? [{ ...convenio, status: "terminado" }] : null,
    ));
    await expect(
      terminarConvenio(tx, ctx, "ag-1", "Termino anticipado por acuerdo de las partes."),
    ).rejects.toMatchObject({ code: "VT_CONFLICT" });
  });
});

describe("relacionar proyectos (RF-005)", () => {
  it("el proyecto tiene que ser VISIBLE: la clave foránea lo aceptaría igual", async () => {
    // Las comprobaciones de integridad de PostgreSQL no atraviesan RLS. Medido
    // con la evidencia de entregables el 05-09-2026.
    const tx = fakeTx(base((sql) => (/FROM project\b/.test(sql) ? [] : null)));
    await expect(relacionarProyecto(tx, ctx, "ag-1", "proj-ajeno")).rejects.toMatchObject({
      code: "VT_NOT_FOUND",
    });
  });

  it("y el convenio también", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM agreement\b/.test(sql) ? [{ ...convenio, organization_id: "org-B" }] : null,
    ));
    await expect(relacionarProyecto(tx, ctx, "ag-1", "proj-1")).rejects.toMatchObject({
      code: "VT_NOT_FOUND",
    });
  });

  it("con los dos visibles, se relaciona", async () => {
    const tx = fakeTx(base());
    await expect(relacionarProyecto(tx, ctx, "ag-1", "proj-1")).resolves.toBeUndefined();
  });
});

describe("aviso de vencimiento (RF-007)", () => {
  it("la ventana por defecto es un número operativo, no una decisión de privacidad", () => {
    // A diferencia del umbral small-N (P-16), equivocarse aquí no expone a
    // nadie: sólo cambia cuántas filas se listan. Por eso sí lleva valor por
    // defecto y es un parámetro de la consulta.
    expect(DIAS_DE_AVISO_POR_DEFECTO).toBeGreaterThan(0);
  });
});
