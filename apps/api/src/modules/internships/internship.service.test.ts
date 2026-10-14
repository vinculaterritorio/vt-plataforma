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
import { GlobalExceptionFilter } from "../../app.module";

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
});

describe("postular (RF-005): postula la persona de la sesión (#364)", () => {
  // `vt_identity.id` de la sesión y su `person_id`. Un uuid de verdad: con otro
  // texto el servicio responde «sesión sin persona» antes de tocar la base.
  const IDENTIDAD = "11111111-1111-4111-8111-111111111111";
  const PERSONA = "22222222-2222-4222-8222-222222222222";
  const ctxConPersona: RequestContext = { ...ctx, identityId: IDENTIDAD };
  const publicada = (over: (sql: string) => unknown[] | null = () => null) =>
    base((sql) => {
      const propio = over(sql);
      if (propio !== null) return propio;
      if (/FROM vt_identity/.test(sql)) return [{ person_id: PERSONA }];
      if (/FROM internship_opportunity/.test(sql))
        return [{ ...oportunidad, status: "publicada", applications_close_on: "2099-01-01" }];
      if (/FROM internship_application/.test(sql)) return [];
      return null;
    });

  it("la persona y la organización salen del contexto, no del input", async () => {
    // Quien registra es la organización activa y quien postula es la persona
    // de la sesión; las dos quedan escritas en la fila.
    const tx = fakeTx(publicada());
    await registrarPostulacion(tx, ctxConPersona, "op-1", {});
    const ins = tx.calls.find((c) => c.sql.includes("INSERT INTO internship_application"))!;
    expect(ins.params).toEqual(["op-1", PERSONA, "org-A", IDENTIDAD, null]);
    const identidad = tx.calls.find((c) => /FROM vt_identity/.test(c.sql))!;
    expect(identidad.params).toEqual([IDENTIDAD]);
  });

  it("con su propio applicantPersonId se acepta (compatibilidad)", async () => {
    const tx = fakeTx(publicada());
    await registrarPostulacion(tx, ctxConPersona, "op-1", { applicantPersonId: PERSONA });
    expect(tx.calls.some((c) => c.sql.includes("INSERT INTO internship_application"))).toBe(true);
  });

  it("otra persona en el cuerpo es 400 que nombra el campo, sin leer `person` ni escribir", async () => {
    const tx = fakeTx(publicada());
    await expect(
      registrarPostulacion(tx, ctxConPersona, "op-1", { applicantPersonId: "33333333-3333-4333-8333-333333333333" }),
    ).rejects.toMatchObject({ code: "VT_VALIDATION_FAILED", details: [{ field: "applicantPersonId" }] });
    expect(tx.calls.some((c) => /FROM person|INSERT/.test(c.sql))).toBe(false);
  });

  it("H-3: su propio uuid en mayúsculas y con espacios es ella; \"\" y sólo espacios cuentan como omitido", async () => {
    for (const valor of [` ${PERSONA.toUpperCase()} `, "", "   ", null]) {
      const tx = fakeTx(publicada());
      await registrarPostulacion(tx, ctxConPersona, "op-1", { applicantPersonId: valor });
      const ins = tx.calls.find((c) => c.sql.includes("INSERT INTO internship_application"))!;
      expect(ins.params[1], String(valor)).toBe(PERSONA);
    }
  });

  it("H-3: un applicantPersonId que no es texto es el mismo 400, también una lista con la propia", async () => {
    for (const valor of [[PERSONA], [[PERSONA]], 364, true, { id: PERSONA }]) {
      const tx = fakeTx(publicada());
      await expect(
        registrarPostulacion(tx, ctxConPersona, "op-1", { applicantPersonId: valor }),
        JSON.stringify(valor),
      ).rejects.toMatchObject({ code: "VT_VALIDATION_FAILED", details: [{ field: "applicantPersonId" }] });
      expect(tx.calls.some((c) => c.sql.includes("INSERT"))).toBe(false);
    }
  });

  it("H-2: la base rechaza la segunda postulación de la persona (otra organización): 409 con frase, sin nombres internos", async () => {
    const tx = {
      calls: [] as { sql: string; params: unknown[] }[],
      query(sql: string, params: unknown[] = []) {
        this.calls.push({ sql, params });
        if (sql.includes("INSERT INTO internship_application")) {
          return Promise.reject(
            Object.assign(new Error('duplicate key value violates unique constraint "internship_application_unica"'), {
              code: "23505",
              constraint: "internship_application_unica",
            }),
          );
        }
        return Promise.resolve(publicada()(sql));
      },
    };
    const error = await registrarPostulacion(tx as any, ctxConPersona, "op-1", {}).catch((e) => e);
    expect(error).toMatchObject({ code: "VT_CONFLICT" });
    expect(String(error.message)).toMatch(/Ya postulaste a esta oportunidad/);
    expect(String(error.message)).not.toMatch(/internship_|duplicate/);
  });

  it("una sesión cuyo identificador no es uuid es VT_AUTH_REQUIRED, sin tocar la base", async () => {
    const tx = fakeTx(publicada());
    await expect(registrarPostulacion(tx, ctx, "op-1", {})).rejects.toMatchObject({
      code: "VT_AUTH_REQUIRED",
      message: expect.stringMatching(/no identifica a una persona/),
    });
    expect(tx.calls.some((c) => /vt_identity|INSERT/.test(c.sql))).toBe(false);
  });

  it("una identidad sin persona es 401 VT_AUTH_REQUIRED con su frase, no un 500 ni un 403", async () => {
    const tx = fakeTx(publicada((sql) => (/FROM vt_identity/.test(sql) ? [] : null)));
    const error = await registrarPostulacion(tx, ctxConPersona, "op-1", {}).catch((e) => e);
    expect(error).toMatchObject({ code: "VT_AUTH_REQUIRED" });
    expect(tx.calls.some((c) => c.sql.includes("INSERT"))).toBe(false);

    // Por el filtro global, que es lo que recibe el cliente (R-07: 401).
    let estado = 0;
    let enviado: any = null;
    const res: any = {
      headersSent: false,
      getHeader: () => undefined,
      setHeader: () => undefined,
      status: (s: number) => ((estado = s), res),
      json: (c: unknown) => ((enviado = c), res),
    };
    const anfitrion: any = {
      switchToHttp: () => ({
        getResponse: () => res,
        getRequest: () => ({
          correlationId: "corr-364",
          route: { path: "/api/v1/internships/opportunities/:id/applications" },
          method: "POST",
        }),
      }),
    };
    new GlobalExceptionFilter().catch(error, anfitrion);
    expect(estado).toBe(401);
    expect(enviado?.error?.code).toBe("VT_AUTH_REQUIRED");
    expect(String(enviado?.error?.message)).toMatch(/no identifica a una persona.*Vuelve a iniciar sesión/);
  });

  it("no se postula a una oportunidad en borrador", async () => {
    const tx = fakeTx(publicada((sql) => (/FROM internship_opportunity/.test(sql) ? [oportunidad] : null)));
    await expect(registrarPostulacion(tx, ctxConPersona, "op-1", {})).rejects.toMatchObject({
      code: "VT_CONFLICT",
    });
  });

  it("ni fuera de plazo", async () => {
    // Aceptar tarde es peor que rechazar: crea una expectativa que nadie va a
    // cumplir.
    const tx = fakeTx(
      publicada((sql) =>
        /FROM internship_opportunity/.test(sql)
          ? [{ ...oportunidad, status: "publicada", applications_close_on: "2020-01-01" }]
          : null,
      ),
    );
    await expect(registrarPostulacion(tx, ctxConPersona, "op-1", {})).rejects.toThrow(/plazo/i);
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
