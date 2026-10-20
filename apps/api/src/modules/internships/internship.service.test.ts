/**
 * Prácticas y tesis — M07.
 *
 * Dos controles mandan: la selección es de alguien (RF-006) y una postulación
 * sólo la ven las dos partes (RF-009). El segundo lo impone RLS y se prueba
 * contra PostgreSQL real; aquí van las reglas que el servicio añade encima, y
 * sobre todo los mensajes: el CHECK ya impide lo prohibido, pero reventaría con
 * el nombre de la restricción dentro.
 */
import { describe, it, expect } from "vitest";
import type { RequestContext } from "@vt/contracts";
import {
  crearOportunidad,
  publicarOportunidad,
  listarOportunidades,
  registrarPostulacion,
  seleccionarPostulacion,
  descartarPostulacion,
  crearAsignacion,
  registrarSeguimiento,
  cerrarAsignacion,
  TIPOS_DE_OPORTUNIDAD,
  ESTADOS_DE_POSTULACION,
  TIPOS_DE_SEGUIMIENTO,
} from "./internship.service";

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

const oportunidad = {
  id: "op-1",
  organization_id: "org-A",
  status: "borrador",
  applications_close_on: null,
};
const postulacion = {
  id: "ap-1",
  opportunity_id: "op-1",
  applicant_organization_id: "org-B",
  status: "postulada",
};

const base = (over: (sql: string) => unknown[] | null = () => null) => (sql: string) => {
  const propio = over(sql);
  if (propio !== null) return propio;
  if (/FROM internship_opportunity/.test(sql)) return [oportunidad];
  if (/FROM internship_application/.test(sql)) return [postulacion];
  if (/FROM internship_assignment/.test(sql))
    return [{ id: "as-1", application_id: "ap-1", status: "en_curso" }];
  if (/FROM person/.test(sql)) return [{ id: "p-1" }];
  if (/FROM organization/.test(sql)) return [{ legal_name: "Agrícola Las Vegas Ltda." }];
  return [{ id: "x" }];
};

describe("oportunidades (RF-001 a RF-004)", () => {
  it("nace en borrador: publicar es otro acto", async () => {
    const tx = fakeTx(base());
    await crearOportunidad(tx, ctx, { kind: "practica", title: "Práctica en packing" });
    const ins = tx.calls.find((c) => c.sql.includes("INSERT INTO internship_opportunity"))!;
    expect(ins.params[0]).toBe("org-A");
    expect(ins.sql).not.toContain("status");
  });

  it("un tipo inventado es 400", async () => {
    const tx = fakeTx(base());
    await expect(
      crearOportunidad(tx, ctx, { kind: "voluntariado", title: "X" }),
    ).rejects.toMatchObject({ code: "VT_VALIDATION_FAILED" });
    expect(TIPOS_DE_OPORTUNIDAD).toContain("tesis");
  });

  it("publicar sin plazo se explica, no revienta el CHECK", async () => {
    // Publicar sin decir hasta cuándo deja a la gente esperando una respuesta
    // que nadie prometió.
    const tx = fakeTx(base());
    await expect(publicarOportunidad(tx, ctx, "op-1", {})).rejects.toThrow(/plazo|hasta cuándo/i);
  });

  it("con plazo se publica", async () => {
    const tx = fakeTx(base());
    await expect(
      publicarOportunidad(tx, ctx, "op-1", { applicationsCloseOn: "2026-10-31" }),
    ).resolves.toBeDefined();
  });

  it("la oportunidad de otra organización no se toca", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM internship_opportunity/.test(sql)
        ? [{ ...oportunidad, organization_id: "org-Z" }]
        : null,
    ));
    await expect(
      publicarOportunidad(tx, ctx, "op-1", { applicationsCloseOn: "2026-10-31" }),
    ).rejects.toMatchObject({ code: "VT_NOT_FOUND" });
  });

  /*
   * #400 — la convención de plataforma: la oportunidad viaja con
   * `organizationName` resuelto, como desafíos, capacidades, matching y
   * convenios. En las escrituras el `RETURNING *` no lo trae: lo añade
   * `conOrganizacion`. En el listado viene del JOIN, con alias
   * `organization_name`.
   */
  it("#400: crear devuelve la oportunidad con el nombre de la organización", async () => {
    const tx = fakeTx(base());
    const fila = await crearOportunidad(tx, ctx, {
      kind: "practica",
      title: "Práctica en packing",
    });
    expect(fila.organization_name).toBe("Agrícola Las Vegas Ltda.");
  });

  it("#400: publicar devuelve la oportunidad con el nombre de la organización", async () => {
    const tx = fakeTx(base());
    const fila = await publicarOportunidad(tx, ctx, "op-1", {
      applicationsCloseOn: "2026-10-31",
    });
    expect(fila.organization_name).toBe("Agrícola Las Vegas Ltda.");
  });

  it("#400: el listado trae el nombre de la organización con alias organization_name", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM internship_opportunity/.test(sql)
        ? [{ ...oportunidad, organization_name: "Agrícola Las Vegas Ltda." }]
        : null,
    ));
    const [fila] = await listarOportunidades(tx, ctx);
    expect(fila!.organization_name).toBe("Agrícola Las Vegas Ltda.");
    const sel = tx.calls.find((c) => c.sql.includes("FROM internship_opportunity"))!;
    expect(sel.sql).toContain("AS organization_name");
  });
});

/*
 * #314 g2 (D-20.1, «Postula la universidad») y #364. Postula un gestor
 * institucional de una universidad, a su estudiante, por su nombre; la
 * organización postulante y la firma salen de la SESIÓN, nunca del cuerpo.
 * Los contextos llevan identificadores con forma de uuid porque el servicio los
 * exige antes de consultar.
 */
const ctxPostula: RequestContext = {
  ...ctx,
  organizationId: "org-U",
  organizationKind: "universidad",
  role: "gestor_institucional",
  identityId: "00000000-0000-4000-8000-0000000364a1",
  membershipId: "00000000-0000-4000-8000-0000000364b1",
};
const publicadaAbierta = { ...oportunidad, status: "publicada", applications_close_on: "2099-01-01" };
const CUERPO = { applicantName: "  Javiera   Soto ", motivation: " Quiero hacerla. " };
/** La sesión tiene membresía vigente; la oportunidad, la que se pase; ninguna postulación previa. */
const paraPostular = (op: Record<string, unknown> = publicadaAbierta, sesion: unknown[] = [{ "?column?": 1 }]) =>
  base((sql) =>
    /FROM vt_identity/.test(sql)
      ? sesion
      : /FROM internship_opportunity/.test(sql)
        ? [op]
        : /FROM internship_application/.test(sql)
          ? []
          : null,
  );

describe("postular (RF-005, D-20.1): postula la universidad, por el nombre de su estudiante", () => {
  it("la organización y la firma salen de la sesión; el nombre se guarda limpio y sin persona", async () => {
    const tx = fakeTx(paraPostular());
    await registrarPostulacion(tx, ctxPostula, "op-1", CUERPO);

    const quien = tx.calls.find((c) => /FROM vt_identity/.test(c.sql))!;
    expect(quien.params, "la sesión se comprueba por su identidad y su membresía").toEqual([
      ctxPostula.identityId,
      ctxPostula.membershipId,
      ctxPostula.organizationId,
    ]);
    const ins = tx.calls.find((c) => c.sql.includes("INSERT INTO internship_application"))!;
    expect(ins.sql, "ninguna person inventada").toMatch(/VALUES \(\$1, NULL, \$2/);
    expect(ins.params).toEqual(["op-1", "Javiera Soto", "org-U", ctxPostula.identityId, "Quiero hacerla."]);
    const evento = tx.calls.find((c) => c.sql.includes("INSERT INTO audit_event"))!;
    expect(JSON.stringify(evento.params), "la bitácora lleva el nombre").not.toContain("Javiera");
  });

  it("empresa, secretaría técnica, organismo del Estado u otro rol: 403 antes de consultar nada", async () => {
    for (const otro of [
      { organizationKind: "empresa", role: "representante_empresarial" },
      { organizationKind: "operador", role: "gestor_regional" },
      { organizationKind: "estado", role: "gestor_regional" },
      { organizationKind: "universidad", role: "representante_empresarial" },
      { organizationKind: undefined, role: "gestor_institucional" },
    ]) {
      const tx = fakeTx(paraPostular());
      await expect(registrarPostulacion(tx, { ...ctxPostula, ...otro }, "op-1", CUERPO), JSON.stringify(otro))
        .rejects.toMatchObject({ code: "VT_AUTH_FORBIDDEN" });
      expect(tx.calls, JSON.stringify(otro)).toEqual([]);
    }
  });

  it("un cuerpo que nombra a una persona es 400, con el campo, y no se consulta nada (#364)", async () => {
    for (const nombrada of ["00000000-0000-4000-8000-0000000364d1", null, ""]) {
      const tx = fakeTx(paraPostular());
      await expect(
        registrarPostulacion(tx, ctxPostula, "op-1", { ...CUERPO, applicantPersonId: nombrada }),
      ).rejects.toMatchObject({ code: "VT_VALIDATION_FAILED", details: [{ field: "applicantPersonId" }] });
      expect(tx.calls, `con applicantPersonId = ${JSON.stringify(nombrada)}`).toEqual([]);
    }
  });

  it("sin nombre, o con uno de menos de 2 o más de 120 caracteres, 400 con el campo y sin consultar", async () => {
    for (const nombre of [undefined, "", " a ", "x".repeat(121), 7]) {
      const tx = fakeTx(paraPostular());
      await expect(
        registrarPostulacion(tx, ctxPostula, "op-1", { applicantName: nombre }),
      ).rejects.toMatchObject({ code: "VT_VALIDATION_FAILED", details: [{ field: "applicantName" }] });
      expect(tx.calls).toEqual([]);
    }
  });

  it("una sesión sin membresía vigente es 403, y se dice antes de mirar la oportunidad", async () => {
    const tx = fakeTx(paraPostular(publicadaAbierta, []));
    await expect(registrarPostulacion(tx, ctxPostula, "op-1", CUERPO)).rejects.toMatchObject({
      code: "VT_AUTH_FORBIDDEN",
      message: expect.stringMatching(/Vuelve a elegir tu organización o entra de nuevo/),
    });
    expect(tx.calls.some((c) => /internship_opportunity/.test(c.sql))).toBe(false);
    expect(tx.calls.some((c) => c.sql.includes("INSERT"))).toBe(false);
  });

  it("sin identidad o membresía con forma de uuid es el mismo 403, sin consultar la sesión", async () => {
    for (const roto of [{ membershipId: "" }, { identityId: "id-maria" }]) {
      const tx = fakeTx(paraPostular());
      await expect(
        registrarPostulacion(tx, { ...ctxPostula, ...roto }, "op-1", CUERPO),
      ).rejects.toMatchObject({ code: "VT_AUTH_FORBIDDEN" });
      expect(tx.calls.some((c) => /FROM vt_identity|FROM person/.test(c.sql))).toBe(false);
    }
  });

  it("ninguna consulta lee `person` con algo que no sea la identidad de la sesión", async () => {
    const tx = fakeTx(paraPostular());
    await registrarPostulacion(tx, ctxPostula, "op-1", CUERPO);
    for (const c of tx.calls.filter((x) => /\bperson\b/.test(x.sql))) {
      expect(c.sql).toMatch(/WHERE vi\.id = \$1/);
      expect(c.params[0]).toBe(ctxPostula.identityId);
    }
  });

  it("no se postula a una oportunidad de la propia organización", async () => {
    const tx = fakeTx(paraPostular({ ...publicadaAbierta, organization_id: "org-U" }));
    await expect(registrarPostulacion(tx, ctxPostula, "op-1", CUERPO)).rejects.toMatchObject({
      code: "VT_CONFLICT",
      message: expect.stringMatching(/tu propia organización/),
    });
  });

  it("no se postula a una oportunidad en borrador", async () => {
    const tx = fakeTx(paraPostular(oportunidad));
    await expect(registrarPostulacion(tx, ctxPostula, "op-1", CUERPO)).rejects.toMatchObject({
      code: "VT_CONFLICT",
    });
  });

  it("ni fuera de plazo", async () => {
    // Aceptar tarde es peor que rechazar: crea una expectativa que nadie va a
    // cumplir.
    const tx = fakeTx(paraPostular({ ...oportunidad, status: "publicada", applications_close_on: "2020-01-01" }));
    await expect(registrarPostulacion(tx, ctxPostula, "op-1", CUERPO)).rejects.toThrow(/plazo/i);
  });

  it("el mismo nombre otra vez, también con dos altas a la vez, es 409, no 500", async () => {
    // A la vez, la consulta previa no ve la otra: la que lo impide es la UNIQUE
    // parcial de la 0118, y su error se traduce.
    const tx = {
      calls: [] as { sql: string; params: unknown[] }[],
      query(sql: string, params: unknown[] = []) {
        this.calls.push({ sql, params });
        if (sql.includes("INSERT INTO internship_application")) {
          return Promise.reject(Object.assign(new Error("duplicate key"), {
            code: "23505",
            constraint: "internship_application_nombre_unico",
          }));
        }
        return Promise.resolve(paraPostular()(sql));
      },
    };
    await expect(registrarPostulacion(tx, ctxPostula, "op-1", CUERPO)).rejects.toMatchObject({
      code: "VT_CONFLICT",
      message: expect.stringMatching(/ya postuló a una persona con ese nombre/),
    });
  });
});

describe("RF-006: la selección es de alguien", () => {
  it("sella quién y cuándo, tomados del contexto", async () => {
    const tx = fakeTx(base());
    await seleccionarPostulacion(tx, ctx, "ap-1");
    const upd = tx.calls.find((c) => c.sql.includes("UPDATE internship_application"))!;
    expect(upd.sql).toContain("selected_by");
    expect(upd.sql).toContain("selected_at");
    expect(upd.params).toContain("id-maria");
  });

  it("sólo selecciona quien publicó la oportunidad", async () => {
    // Quien registra a la postulante la ve —RF-009— pero no decide por la
    // empresa. Verlo y decidirlo son cosas distintas.
    const tx = fakeTx(base((sql) =>
      /FROM internship_opportunity/.test(sql)
        ? [{ ...oportunidad, organization_id: "org-Z" }]
        : null,
    ));
    await expect(seleccionarPostulacion(tx, ctx, "ap-1")).rejects.toMatchObject({
      code: "VT_NOT_FOUND",
    });
  });

  it("una ya descartada no se selecciona sin más", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM internship_application/.test(sql)
        ? [{ ...postulacion, status: "descartada" }]
        : null,
    ));
    await expect(seleccionarPostulacion(tx, ctx, "ap-1")).rejects.toMatchObject({
      code: "VT_CONFLICT",
    });
    expect(ESTADOS_DE_POSTULACION).toContain("retirada");
  });

  it("descartar exige motivo: sin él, nadie sabe qué mejorar", async () => {
    const tx = fakeTx(base());
    await expect(descartarPostulacion(tx, ctx, "ap-1", "  ")).rejects.toMatchObject({
      code: "VT_VALIDATION_FAILED",
    });
  });

  it("no se asigna a quien no fue seleccionado, y se dice por qué", async () => {
    // La clave foránea compuesta ya lo impide, pero reventaría con un 500 y el
    // nombre de la restricción dentro.
    const tx = fakeTx(base());
    await expect(
      crearAsignacion(tx, ctx, "ap-1", { startsOn: "2026-10-01" }),
    ).rejects.toThrow(/seleccion/i);
  });

  it("y sí se asigna a quien lo fue", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM internship_application/.test(sql)
        ? [{ ...postulacion, status: "seleccionada" }]
        : null,
    ));
    await expect(
      crearAsignacion(tx, ctx, "ap-1", { startsOn: "2026-10-01" }),
    ).resolves.toBeDefined();
  });
});

describe("seguimiento y cierre (RF-008)", () => {
  it("una nota de seguimiento necesita decir algo", async () => {
    const tx = fakeTx(base());
    await expect(
      registrarSeguimiento(tx, ctx, "as-1", { occurredOn: "2026-10-15", summary: "bien" }),
    ).rejects.toMatchObject({ code: "VT_VALIDATION_FAILED" });
  });

  it("la nota va de 1 a 7, y fuera de rango es 400", async () => {
    for (const score of [0, 8, -1]) {
      const tx = fakeTx(base());
      await expect(
        registrarSeguimiento(tx, ctx, "as-1", {
          occurredOn: "2026-10-15",
          summary: "Avance correcto en terreno durante el periodo.",
          score,
        }),
        String(score),
      ).rejects.toMatchObject({ code: "VT_VALIDATION_FAILED" });
    }
    expect(TIPOS_DE_SEGUIMIENTO).toContain("evaluacion_final");
  });

  it("cerrar exige decir cómo terminó", async () => {
    const tx = fakeTx(base());
    await expect(cerrarAsignacion(tx, ctx, "as-1", "completada", "ok")).rejects.toMatchObject({
      code: "VT_VALIDATION_FAILED",
    });
  });

  it("una asignación ya cerrada no se cierra otra vez", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM internship_assignment/.test(sql)
        ? [{ id: "as-1", application_id: "ap-1", status: "completada" }]
        : null,
    ));
    await expect(
      cerrarAsignacion(tx, ctx, "as-1", "interrumpida", "La estudiante cambió de carrera."),
    ).rejects.toMatchObject({ code: "VT_CONFLICT" });
  });
});
