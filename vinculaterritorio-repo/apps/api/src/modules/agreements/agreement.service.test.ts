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
  porVencer,
  dia,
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

/**
 * Ids de verdad y no «ag-1»: `leerConvenio` rechaza lo que no es uuid antes de
 * preguntar a la base, porque un id malformado revienta en PostgreSQL con
 * «invalid input syntax» y sale como 500 —que es una respuesta distinta de la
 * de un convenio ajeno, y por tanto dice si existe (B3 §33)—.
 */
const AG_1 = "4a3f0000-0000-4000-8000-000000000001";
const PROJ_1 = "4a3f0000-0000-4000-8000-000000000002";
const PROJ_AJENO = "4a3f0000-0000-4000-8000-000000000003";

const convenio = {
  id: AG_1,
  organization_id: "org-A",
  status: "borrador",
  valid_from: "2026-01-01",
  valid_until: "2026-12-31",
};

const base = (over: (sql: string) => unknown[] | null = () => null) => (sql: string) => {
  const propio = over(sql);
  if (propio !== null) return propio;
  if (/FROM agreement\b/.test(sql)) return [convenio];
  if (/FROM project\b/.test(sql)) return [{ id: PROJ_1 }];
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
    await expect(activarConvenio(tx, ctx, AG_1, {})).rejects.toMatchObject({
      code: "VT_VALIDATION_FAILED",
    });
  });

  it("activar con una vigencia al revés es 400", async () => {
    const tx = fakeTx(base());
    await expect(
      activarConvenio(tx, ctx, AG_1, { validFrom: "2027-01-01", validUntil: "2026-01-01" }),
    ).rejects.toMatchObject({ code: "VT_VALIDATION_FAILED" });
  });

  it("no se activa el convenio de otra organización", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM agreement\b/.test(sql) ? [{ ...convenio, organization_id: "org-B" }] : null,
    ));
    await expect(activarConvenio(tx, ctx, AG_1, {})).rejects.toMatchObject({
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
    await expect(terminarConvenio(tx, ctx, AG_1, "corto")).rejects.toMatchObject({
      code: "VT_VALIDATION_FAILED",
    });
  });

  it("un convenio ya terminado no se termina otra vez", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM agreement\b/.test(sql) ? [{ ...convenio, status: "terminado" }] : null,
    ));
    await expect(
      terminarConvenio(tx, ctx, AG_1, "Termino anticipado por acuerdo de las partes."),
    ).rejects.toMatchObject({ code: "VT_CONFLICT" });
  });
});

describe("relacionar proyectos (RF-005)", () => {
  it("el proyecto tiene que ser VISIBLE: la clave foránea lo aceptaría igual", async () => {
    // Las comprobaciones de integridad de PostgreSQL no atraviesan RLS. Medido
    // con la evidencia de entregables el 05-09-2026.
    const tx = fakeTx(base((sql) => (/FROM project\b/.test(sql) ? [] : null)));
    await expect(relacionarProyecto(tx, ctx, AG_1, PROJ_AJENO)).rejects.toMatchObject({
      code: "VT_NOT_FOUND",
    });
  });

  it("y el convenio también", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM agreement\b/.test(sql) ? [{ ...convenio, organization_id: "org-B" }] : null,
    ));
    await expect(relacionarProyecto(tx, ctx, AG_1, PROJ_1)).rejects.toMatchObject({
      code: "VT_NOT_FOUND",
    });
  });

  it("con los dos visibles, se relaciona", async () => {
    const tx = fakeTx(base());
    await expect(relacionarProyecto(tx, ctx, AG_1, PROJ_1)).resolves.toBeUndefined();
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

// ---------------------------------------------------------------- defecto 1
describe("reactivar un convenio terminado (defecto 05-09-2026)", () => {
  it("responde 409, igual que su gemela al terminar dos veces", async () => {
    // `terminarConvenio` ya mira el estado y responde 409. `activarConvenio` no
    // lo miraba: dejaba correr el UPDATE y el CHECK
    // `agreement_terminacion_coherente` reventaba con un 500 sin explicación
    // —justo lo que la propia función dice evitar en el caso de las fechas—.
    const tx = fakeTx(base((sql) =>
      /FROM agreement\b/.test(sql) ? [{ ...convenio, status: "terminado" }] : null,
    ));
    await expect(
      activarConvenio(tx, ctx, AG_1, { validFrom: "2026-01-01", validUntil: "2026-12-31" }),
    ).rejects.toMatchObject({ code: "VT_CONFLICT" });
  });

  it("y el lado que SÍ pasa: un borrador con fechas se activa", async () => {
    // Sin este, la comprobación anterior se cumpliría igual rechazándolo todo.
    const tx = fakeTx(base());
    await expect(
      activarConvenio(tx, ctx, AG_1, { validFrom: "2026-01-01", validUntil: "2026-12-31" }),
    ).resolves.toBeDefined();
    expect(tx.calls.some((c) => /UPDATE agreement/.test(c.sql))).toBe(true);
  });
});

// ---------------------------------------------------------------- defecto 2
describe("el día es el de Chile, no el de UTC (defecto 05-09-2026)", () => {
  // El servidor y quien mira la pantalla están en Chile. Entre las 20:00 y la
  // medianoche el día UTC ya es el siguiente, así que un convenio que vale
  // «hasta hoy» se pintaba «Vencido» todas las noches. Los dos instantes de
  // abajo son de esa franja, uno con el huso de invierno (UTC-4) y otro con el
  // de verano (UTC-3): fijar el desfase a mano acertaría medio año.
  const NOCHE_INVIERNO = new Date("2026-06-15T02:30:00Z"); // 22:30 del 14 en Chile
  const NOCHE_VERANO = new Date("2026-01-15T02:30:00Z"); // 23:30 del 14 en Chile

  it("a las 22:30 en Chile (invierno), el que vale hasta hoy sigue vigente", () => {
    expect(
      estadoEfectivo(
        { status: "vigente", valid_from: "2026-01-01", valid_until: "2026-06-14" },
        NOCHE_INVIERNO,
      ),
    ).toBe("vigente");
  });

  it("a las 23:30 en Chile (verano), lo mismo", () => {
    expect(
      estadoEfectivo(
        { status: "vigente", valid_from: "2025-01-01", valid_until: "2026-01-14" },
        NOCHE_VERANO,
      ),
    ).toBe("vigente");
  });

  it("y el lado que debe fallar: el que venció ayer sigue vencido esa misma noche", () => {
    // Sin esto, «no vence nunca» pasaría los dos anteriores.
    expect(
      estadoEfectivo(
        { status: "vigente", valid_from: "2026-01-01", valid_until: "2026-06-13" },
        NOCHE_INVIERNO,
      ),
    ).toBe("vencido");
  });

  it("el que empieza mañana no está vigente esa noche", () => {
    expect(
      estadoEfectivo(
        { status: "vigente", valid_from: "2026-06-15", valid_until: "2026-12-31" },
        NOCHE_INVIERNO,
      ),
    ).toBe("por_comenzar");
  });

  it("terminar fecha el cierre en el día de Chile", async () => {
    // Con `CURRENT_DATE` sobre una base en UTC, terminar un convenio a las 21:00
    // lo fechaba MAÑANA: el registro decía que dejó de valer un día que todavía
    // no había llegado.
    const tx = fakeTx(base((sql) =>
      /FROM agreement\b/.test(sql) ? [{ ...convenio, status: "vigente" }] : null,
    ));
    await terminarConvenio(tx, ctx, AG_1, "Termino anticipado por acuerdo de las partes.");
    const update = tx.calls.find((c) => /UPDATE agreement/.test(c.sql))!.sql;
    expect(update).toContain("America/Santiago");
    expect(update).not.toContain("CURRENT_DATE");
  });

  it("porVencer compara contra el día de Chile, no contra CURRENT_DATE", async () => {
    // El PostgreSQL de producción corre en UTC: `CURRENT_DATE` es el día UTC y
    // en esa misma franja adelanta la ventana un día entero.
    const tx = fakeTx(base());
    await porVencer(tx, ctx, 30);
    const consulta = tx.calls.find((c) => /FROM agreement/.test(c.sql))!.sql;
    expect(consulta).toContain("America/Santiago");
    expect(consulta).not.toContain("CURRENT_DATE");
  });
});

describe("dia(): una columna `date` es un día, no un instante", () => {
  // `node-pg` construye las columnas `date` como `Date` en medianoche LOCAL del
  // proceso. La versión anterior las pasaba por `toISOString()`, que las mueve
  // al día UTC: hacia atrás al este de Greenwich y hacia delante al oeste. Una
  // columna `date` no tiene huso —es un día de calendario— y así se lee.
  //
  // Los dos casos de abajo miran los dos extremos del día local: cualquiera que
  // sea el huso del proceso, al menos uno cae en otro día UTC, así que el
  // control es falsable en cualquier máquina. No se usa TZ= para forzarlo:
  // medido el 05-09-2026, Node en Windows IGNORA esa variable y las cuatro
  // corridas de la matriz salían todas en el huso de Chile.
  it("al principio del día local", () => {
    expect(dia(new Date(2026, 5, 20, 0, 30, 0))).toBe("2026-06-20");
  });

  it("y al final, cuando en UTC ya es mañana", () => {
    expect(dia(new Date(2026, 5, 20, 23, 30, 0))).toBe("2026-06-20");
  });

  it("una cadena ISO se recorta y ya está", () => {
    expect(dia("2026-06-20T23:30:00.000Z")).toBe("2026-06-20");
    expect(dia(null)).toBeNull();
  });
});

describe("un id que no es uuid", () => {
  it("responde 404 y ni siquiera pregunta a la base", async () => {
    // Con `WHERE id = 'no-soy-un-uuid'` PostgreSQL corta con «invalid input
    // syntax for type uuid» y la ruta responde 500. Un 500 donde lo ajeno da
    // 404 distingue las dos cosas, que es lo que B3 §33 evita.
    const tx = fakeTx(base());
    await expect(activarConvenio(tx, ctx, "no-soy-un-uuid", {})).rejects.toMatchObject({
      code: "VT_NOT_FOUND",
    });
    expect(tx.calls.filter((c) => /FROM agreement\b/.test(c.sql))).toHaveLength(0);
  });
});
