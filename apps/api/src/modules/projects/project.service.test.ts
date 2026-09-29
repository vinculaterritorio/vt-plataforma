/**
 * Servicio de dominio Project — M05.
 *
 * Las reglas que se fijan aquí son las que no se ven al leer el SQL:
 *  - organization_id sale SIEMPRE de ctx, nunca del input (ADR-026).
 *  - Toda consulta corre dentro de withTenantContext (ADR-042).
 *  - Un estado que no existe es 400, no una lista vacía silenciosa. Es la misma
 *    lección que costó cuatro pruebas en /needs: un filtro que no filtra es peor
 *    que uno ausente, porque quien lo usa cree estar viendo un subconjunto.
 *  - `q` viaja como parámetro. Interpolarlo daría un SELECT arbitrario dentro
 *    del propio tenant, y RLS no repara consultas: filtra filas.
 *  - Un miembro es de la organización dueña o de una co-ejecutora. Esa regla NO
 *    la impone la base -su FK sólo exige que la membresía exista- y por eso vive
 *    aquí, con prueba propia.
 */
import { describe, it, expect } from "vitest";
import type { RequestContext } from "@vt/contracts";
import { DomainError } from "@vt/contracts";
import {
  crearProyecto,
  listarProyectos,
  cambiarEstado,
  cerrarProyecto,
  agregarMiembro,
  ESTADOS_DE_PROYECTO,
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

function fakeTx(responder: (sql: string, n: number) => unknown[]) {
  const calls: Call[] = [];
  return {
    calls,
    query(sql: string, params: unknown[] = []) {
      calls.push({ sql, params });
      return Promise.resolve(responder(sql, calls.length));
    },
  };
}

const fila = (over: Record<string, unknown> = {}) => ({
  id: "proj-1",
  organization_id: "org-A",
  challenge_id: null,
  created_by: "id-maria",
  title: "Proyecto",
  status: "revision",
  closed_at: null,
  closure_note: null,
  ...over,
});

/** Responde a INSERT/UPDATE/SELECT de project; lo demás, vacío. */
const conProyecto = (over: Record<string, unknown> = {}) => (sql: string) =>
  /INTO project |FROM project |UPDATE project/.test(sql) ? [fila(over)] : [];

describe("crearProyecto", () => {
  it("fija el contexto de tenant antes de tocar project", async () => {
    const tx = fakeTx(conProyecto());
    await crearProyecto(tx, ctx, { title: "Proyecto" });

    expect(tx.calls[0]!.sql).toContain("set_config('vt.organization_id'");
    expect(tx.calls[0]!.params[0]).toBe("org-A");
    expect(tx.calls.findIndex((c) => c.sql.includes("INSERT INTO project"))).toBeGreaterThan(0);
  });

  it("la organización sale de ctx aunque el input la contrabandee", async () => {
    const tx = fakeTx(conProyecto());
    await crearProyecto(tx, ctx, { title: "P", organizationId: "org-B" } as never);

    const ins = tx.calls.find((c) => c.sql.includes("INSERT INTO project"))!;
    expect(ins.params[0]).toBe("org-A");
    expect(ins.params).not.toContain("org-B");
  });

  it("nace desde un desafío cuando se le pasa uno (RF-001)", async () => {
    const tx = fakeTx((sql) =>
      /FROM challenge/.test(sql)
        ? [{ id: "chal-1" }]
        : conProyecto({ challenge_id: "chal-1" })(sql),
    );
    await crearProyecto(tx, ctx, { title: "P", challengeId: "chal-1" });

    const ins = tx.calls.find((c) => c.sql.includes("INSERT INTO project"))!;
    expect(ins.params).toContain("chal-1");
  });

  it("un desafío que no se ve en el tenant es 404, no una FK rota", async () => {
    const tx = fakeTx((sql) => (/FROM challenge/.test(sql) ? [] : conProyecto()(sql)));
    await expect(
      crearProyecto(tx, ctx, { title: "P", challengeId: "chal-ajeno" }),
    ).rejects.toMatchObject({ code: "VT_NOT_FOUND" });
  });

  it("sin título no se crea: un proyecto sin nombre no es una ficha", async () => {
    const tx = fakeTx(conProyecto());
    await expect(crearProyecto(tx, ctx, { title: "   " })).rejects.toBeInstanceOf(DomainError);
  });
});

describe("listarProyectos — filtros", () => {
  it("sin filtros no añade condiciones", async () => {
    const tx = fakeTx(conProyecto());
    await listarProyectos(tx, ctx);
    const sel = tx.calls.find((c) => c.sql.includes("FROM project"))!;
    expect(sel.sql).not.toContain("status =");
    /*
     * Desde el 12-09-2026 la consulta lleva LIMIT/OFFSET SIEMPRE, asi que sin
     * filtros quedan dos parametros: el tope por defecto y el desplazamiento.
     * Se afirman exactos y no con `toHaveLength`, porque lo que esta prueba
     * defiende es que NO se cuele un filtro, y un conteo no distingue un filtro
     * de una paginacion.
     */
    expect(sel.params).toEqual([100, 0]);
  });

  it("un estado válido filtra y viaja como parámetro", async () => {
    const tx = fakeTx(conProyecto());
    await listarProyectos(tx, ctx, { status: "ejecucion" });
    const sel = tx.calls.find((c) => c.sql.includes("FROM project"))!;
    expect(sel.sql).toContain("status =");
    expect(sel.params).toContain("ejecucion");
    expect(sel.sql).not.toContain("ejecucion");
  });

  it("un estado inventado es 400, no una lista vacía", async () => {
    const tx = fakeTx(() => []);
    await expect(listarProyectos(tx, ctx, { status: "en_veremos" })).rejects.toMatchObject({
      code: "VT_VALIDATION_FAILED",
    });
  });

  it("los ocho estados del documento se aceptan", async () => {
    for (const estado of ESTADOS_DE_PROYECTO) {
      const tx = fakeTx(conProyecto());
      await expect(listarProyectos(tx, ctx, { status: estado })).resolves.toBeDefined();
    }
  });

  it("q busca por el índice GIN (busqueda = título+resumen), parametrizado", async () => {
    const tx = fakeTx(conProyecto());
    await listarProyectos(tx, ctx, { q: "frambuesa" });
    const sel = tx.calls.find((c) => c.sql.includes("FROM project"))!;
    // `project.busqueda` (0047) indexa title+summary; el filtro va por su índice
    // GIN con to_tsquery, no por ILIKE (scan secuencial a escala nacional).
    expect(sel.sql).toContain("busqueda @@ to_tsquery");
    expect(sel.params).toContain("frambuesa:*");
  });

  it("un q con comillas no sale del parámetro", async () => {
    const tx = fakeTx(conProyecto());
    const ataque = "' OR 1=1 --";
    await listarProyectos(tx, ctx, { q: ataque });
    const sel = tx.calls.find((c) => c.sql.includes("FROM project"))!;
    expect(sel.sql).not.toContain("OR 1=1");
    // `aConsulta` sólo deja tokens de letras/dígitos: el ataque no viaja ni como
    // parámetro literal ni como SQL, sino convertido a un tsquery inofensivo.
    expect(sel.params.some((p) => typeof p === "string" && p.includes("OR 1=1"))).toBe(false);
  });
});

describe("cambiarEstado (RF-008, RF-009)", () => {
  it("acepta un estado del catálogo y audita el cambio", async () => {
    const tx = fakeTx(conProyecto());
    await cambiarEstado(tx, ctx, "proj-1", "ejecucion");

    const upd = tx.calls.find((c) => c.sql.includes("UPDATE project"))!;
    expect(upd.params).toContain("ejecucion");
    expect(tx.calls.some((c) => c.sql.includes("INSERT INTO audit_event"))).toBe(true);
  });

  it("suspender y reactivar son cambios de estado ordinarios (RF-009)", async () => {
    for (const estado of ["suspendido", "ejecucion"]) {
      const tx = fakeTx(conProyecto());
      await expect(cambiarEstado(tx, ctx, "proj-1", estado)).resolves.toBeDefined();
    }
  });

  it("un estado inventado es 400", async () => {
    const tx = fakeTx(conProyecto());
    await expect(cambiarEstado(tx, ctx, "proj-1", "zombi")).rejects.toMatchObject({
      code: "VT_VALIDATION_FAILED",
    });
  });

  it("un proyecto cerrado sólo puede pasar a evaluación", async () => {
    // El documento dice que la evaluación es posterior al cierre. Cualquier otra
    // transición desde cerrado reabriría un proyecto sin dejar constancia, y el
    // flujo aprobado no contempla reapertura.
    const cerrado = conProyecto({ closed_at: new Date(), closure_note: "cerrado y evaluado" });
    await expect(cambiarEstado(fakeTx(cerrado), ctx, "proj-1", "evaluacion")).resolves.toBeDefined();
    await expect(cambiarEstado(fakeTx(cerrado), ctx, "proj-1", "ejecucion")).rejects.toMatchObject({
      code: "VT_CONFLICT",
    });
  });

  it("un proyecto que no se ve en el tenant es 404", async () => {
    const tx = fakeTx(() => []);
    await expect(cambiarEstado(tx, ctx, "ajeno", "ejecucion")).rejects.toMatchObject({
      code: "VT_NOT_FOUND",
    });
  });
});

describe("cerrarProyecto (RF-010)", () => {
  it("una nota corta se rechaza con 400, no con un error de la base", async () => {
    const tx = fakeTx(conProyecto());
    await expect(cerrarProyecto(tx, ctx, "proj-1", "ya")).rejects.toMatchObject({
      code: "VT_VALIDATION_FAILED",
    });
  });

  it("con nota suficiente cierra, deja el estado en cierre y audita", async () => {
    const tx = fakeTx(conProyecto());
    await cerrarProyecto(tx, ctx, "proj-1", "Cerrado tras la evaluación con la contraparte.");

    const upd = tx.calls.find((c) => c.sql.includes("UPDATE project"))!;
    expect(upd.sql).toContain("closed_at");
    expect(upd.params).toContain("cierre");
    expect(tx.calls.some((c) => c.sql.includes("INSERT INTO audit_event"))).toBe(true);
  });

  it("la carrera del doble clic: si el UPDATE condicionado no alcanza fila, 409 y sin evento (QA #229, #284)", async () => {
    // La lectura dijo «abierto», pero otra petición cerró entre medias: el UPDATE
    // con `closed_at IS NULL` no devuelve fila.
    const abierto = conProyecto();
    const tx = fakeTx((sql) => (/UPDATE project/.test(sql) ? [] : abierto(sql)));
    await expect(
      cerrarProyecto(tx, ctx, "proj-1", "Cerrado tras la evaluación con la contraparte."),
    ).rejects.toMatchObject({ code: "VT_CONFLICT" });
    const upd = tx.calls.find((c) => c.sql.includes("UPDATE project"))!;
    expect(upd.sql).toMatch(/closed_at IS NULL/);
    expect(tx.calls.some((c) => c.sql.includes("INSERT INTO audit_event"))).toBe(false);
  });

  it("cerrar dos veces es 409, no un segundo cierre silencioso", async () => {
    const tx = fakeTx(conProyecto({ closed_at: new Date(), closure_note: "ya estaba cerrado" }));
    await expect(
      cerrarProyecto(tx, ctx, "proj-1", "Otra nota bastante larga para pasar."),
    ).rejects.toMatchObject({ code: "VT_CONFLICT" });
  });
});

describe("agregarMiembro (RF-004) — la regla que la base NO impone", () => {
  const conMembresia = (orgDeLaMembresia: string | null) => (sql: string) => {
    if (/FROM membership/.test(sql)) {
      return orgDeLaMembresia ? [{ organization_id: orgDeLaMembresia }] : [];
    }
    if (/FROM project_organization/.test(sql)) return [{ organization_id: "org-C" }];
    return conProyecto()(sql);
  };

  it("una membresía de la organización dueña entra", async () => {
    const tx = fakeTx(conMembresia("org-A"));
    await expect(
      agregarMiembro(tx, ctx, "proj-1", "mem-1", "responsable"),
    ).resolves.toBeUndefined();
  });

  it("una membresía de una co-ejecutora también entra (RF-003)", async () => {
    const tx = fakeTx(conMembresia("org-C"));
    await expect(
      agregarMiembro(tx, ctx, "proj-1", "mem-1", "participante"),
    ).resolves.toBeUndefined();
  });

  it("una membresía de una organización ajena se rechaza", async () => {
    // La FK de la base la aceptaría: sólo exige que la membresía exista. Si esta
    // prueba se pone verde por otra razón, la regla dejó de existir.
    const tx = fakeTx(conMembresia("org-Z"));
    await expect(agregarMiembro(tx, ctx, "proj-1", "mem-1", "responsable")).rejects.toMatchObject({
      code: "VT_VALIDATION_FAILED",
    });
  });

  it("una membresía que no existe es 404", async () => {
    const tx = fakeTx(conMembresia(null));
    await expect(agregarMiembro(tx, ctx, "proj-1", "mem-1", "responsable")).rejects.toMatchObject({
      code: "VT_NOT_FOUND",
    });
  });

  it("un papel fuera del catálogo es 400", async () => {
    const tx = fakeTx(conMembresia("org-A"));
    await expect(agregarMiembro(tx, ctx, "proj-1", "mem-1", "jefe")).rejects.toMatchObject({
      code: "VT_VALIDATION_FAILED",
    });
  });
});
