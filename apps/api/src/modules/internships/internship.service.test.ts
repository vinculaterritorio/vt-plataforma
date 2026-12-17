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
 * B2 · D14: la universidad postula con enrollmentId. applicantPersonId en el
 * cuerpo sigue siendo 400 (#364). organizationKind distinto de universidad: 403.
 */
const ctxPostula: RequestContext = {
  ...ctx,
  identityId: "00000000-0000-4000-8000-0000000364a1",
  membershipId: "00000000-0000-4000-8000-0000000364b1",
  organizationId: "00000000-0000-4000-8000-000000000001",
  organizationKind: "universidad",
};
const PERSONA_INSCRITA = "00000000-0000-4000-8000-0000000364c1";
const ENROLLMENT_ID = "00000000-0000-4000-8000-0000000364e1";
const publicadaAbierta = { ...oportunidad, status: "publicada", applications_close_on: "2099-01-01" };
const inscritaDisponible = {
  person_id: PERSONA_INSCRITA,
  organization_id: ctxPostula.organizationId,
  status: "disponible",
  consent_recorded_at: "2026-12-01T00:00:00Z",
};
/** #477: leerPoliticas exige la fila; canal universidad encendido por defecto. */
const POLITICA_ABIERTA = {
  allow_university_apply: true,
  allow_company_register: true,
  allow_student_apply: false,
  open_market_without_framework: true,
  require_framework_for_directed_slots: true,
  updated_at: null,
};

const paraPostular = (
  op: Record<string, unknown> = publicadaAbierta,
  inscrita: unknown[] = [inscritaDisponible],
) =>
  base((sql) =>
    /FROM internship_policy/.test(sql)
      ? [POLITICA_ABIERTA]
      : /FROM student_enrollment/.test(sql)
        ? inscrita
        : /FROM internship_opportunity/.test(sql)
          ? [op]
          : /FROM internship_application/.test(sql)
            ? []
            : null,
  );

describe("postular (RF-005, B2 · D14): universidad con enrollmentId", () => {
  it("resuelve la persona desde la inscripción, no desde el cuerpo", async () => {
    const tx = fakeTx(paraPostular());
    await registrarPostulacion(tx, ctxPostula, "op-1", {
      enrollmentId: ENROLLMENT_ID,
      motivation: "Quiero hacerla.",
    });

    const quien = tx.calls.find((c) => /FROM student_enrollment/.test(c.sql))!;
    expect(quien.params).toEqual([ENROLLMENT_ID]);
    const ins = tx.calls.find((c) => c.sql.includes("INSERT INTO internship_application"))!;
    expect(ins.params.slice(0, 4)).toEqual([
      "op-1",
      PERSONA_INSCRITA,
      ctxPostula.organizationId,
      ctxPostula.identityId,
    ]);
  });

  it("un cuerpo que nombra a la persona es 400, con el campo, y no se consulta nada", async () => {
    for (const nombrada of ["00000000-0000-4000-8000-0000000364d1", PERSONA_INSCRITA, null, ""]) {
      const tx = fakeTx(paraPostular());
      await expect(
        registrarPostulacion(tx, ctxPostula, "op-1", {
          enrollmentId: ENROLLMENT_ID,
          applicantPersonId: nombrada,
        }),
      ).rejects.toMatchObject({ code: "VT_VALIDATION_FAILED", details: [{ field: "applicantPersonId" }] });
      expect(tx.calls, `con applicantPersonId = ${JSON.stringify(nombrada)}`).toEqual([]);
    }
  });

  it("sin enrollmentId es 400, antes de mirar la oportunidad", async () => {
    const tx = fakeTx(paraPostular());
    await expect(registrarPostulacion(tx, ctxPostula, "op-1", {})).rejects.toMatchObject({
      code: "VT_VALIDATION_FAILED",
    });
    expect(tx.calls.some((c) => /internship_opportunity/.test(c.sql))).toBe(false);
  });

  it("organización que no es universidad recibe 403", async () => {
    const tx = fakeTx(paraPostular());
    await expect(
      registrarPostulacion(
        tx,
        { ...ctxPostula, organizationKind: "empresa" },
        "op-1",
        { enrollmentId: ENROLLMENT_ID },
      ),
    ).rejects.toMatchObject({ code: "VT_AUTH_FORBIDDEN" });
    expect(tx.calls.some((c) => c.sql.includes("INSERT"))).toBe(false);
  });

  it("inscripción ajena o sin consentimiento es 404/409", async () => {
    const txVacia = fakeTx(paraPostular(publicadaAbierta, []));
    await expect(
      registrarPostulacion(txVacia, ctxPostula, "op-1", { enrollmentId: ENROLLMENT_ID }),
    ).rejects.toMatchObject({ code: "VT_NOT_FOUND" });

    const txRetirada = fakeTx(
      paraPostular(publicadaAbierta, [
        { ...inscritaDisponible, status: "retirada", consent_recorded_at: null },
      ]),
    );
    await expect(
      registrarPostulacion(txRetirada, ctxPostula, "op-1", { enrollmentId: ENROLLMENT_ID }),
    ).rejects.toMatchObject({ code: "VT_CONFLICT" });
  });

  it("no se postula a una oportunidad en borrador", async () => {
    const tx = fakeTx(paraPostular(oportunidad));
    await expect(
      registrarPostulacion(tx, ctxPostula, "op-1", { enrollmentId: ENROLLMENT_ID }),
    ).rejects.toMatchObject({ code: "VT_CONFLICT" });
  });

  it("ni fuera de plazo", async () => {
    const tx = fakeTx(
      paraPostular({ ...oportunidad, status: "publicada", applications_close_on: "2020-01-01" }),
    );
    await expect(
      registrarPostulacion(tx, ctxPostula, "op-1", { enrollmentId: ENROLLMENT_ID }),
    ).rejects.toThrow(/plazo/i);
  });

  it("postular otra vez es 409, no 500", async () => {
    const tx = {
      calls: [] as { sql: string; params: unknown[] }[],
      query(sql: string, params: unknown[] = []) {
        this.calls.push({ sql, params });
        if (sql.includes("INSERT INTO internship_application")) {
          return Promise.reject(
            Object.assign(new Error("duplicate key"), {
              code: "23505",
              constraint: "internship_application_unica",
            }),
          );
        }
        return Promise.resolve(paraPostular()(sql));
      },
    };
    await expect(
      registrarPostulacion(tx, ctxPostula, "op-1", { enrollmentId: ENROLLMENT_ID }),
    ).rejects.toMatchObject({
      code: "VT_CONFLICT",
      message: expect.stringMatching(/Ya postulaste/),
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
