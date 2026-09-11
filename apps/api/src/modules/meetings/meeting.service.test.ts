/**
 * Reuniones, acuerdos y actas — M09.
 *
 * El control que manda aquí no lo pide ningún requisito con esas palabras, y sin
 * embargo es el más importante del módulo: **el sistema nunca revela un nombre
 * que quien pregunta no supiera ya**.
 *
 * `membership` y `person` NO están bajo RLS —son el plano de identidad global,
 * ADR-045—. Si una organización pudiera añadir cualquier `membership_id` como
 * participante de una reunión suya y luego listar participantes, tendría un
 * traductor de identificadores a nombres: prueba uuids, lee nombres. Por eso una
 * membresía sólo se puede añadir si YA era alcanzable —la organización que
 * minuta, o las que participan del proyecto del que cuelga la reunión—, y para
 * cualquier otra persona está `external_label`, que es un nombre que quien
 * minuta ESCRIBE porque ya lo sabía, no uno que el sistema le entrega.
 */
import { describe, it, expect } from "vitest";
import type { RequestContext } from "@vt/contracts";
import {
  crearReunion,
  agregarParticipante,
  crearAcuerdo,
  cerrarAcuerdo,
  emitirActa,
  MODALIDADES,
  ESTADOS_DE_ACUERDO,
  TIPOS_DE_SUJETO,
} from "./meeting.service";

/**
 * Los identificadores tienen forma de uuid a propósito.
 *
 * Con «mt-1» el doble aceptaba lo que PostgreSQL rechaza: `WHERE id = $1` con
 * algo que no es uuid da «invalid input syntax for type uuid», o sea un 500. Un
 * doble que acepta lo que la base no aceptaría no prueba el servicio: prueba el
 * doble. Y ahora el servicio corta esos identificadores antes de consultar, así
 * que la forma dejó de ser un detalle del fixture.
 */
const MT_1 = "b9990000-0000-4000-8000-000000000001";
const MT_2 = "b9990000-0000-4000-8000-000000000002";
const PROJ_1 = "e9990000-0000-4000-8000-000000000001";
const PROJ_AJENO = "e9990000-0000-4000-8000-0000000000ff";
const MEMB_PROPIA = "f9990000-0000-4000-8000-000000000002";
const MEMB_AJENA = "f9990000-0000-4000-8000-000000000009";
const AG_1 = "c9990000-0000-4000-8000-000000000001";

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

const reunion = { id: MT_1, organization_id: "org-A", subject_type: null, subject_id: null };

const base = (over: (sql: string) => unknown[] | null = () => null) => (sql: string) => {
  const propio = over(sql);
  if (propio !== null) return propio;
  if (/FROM meeting\b/.test(sql)) return [reunion];
  if (/FROM project\b/.test(sql)) return [{ id: PROJ_1, organization_id: "org-A" }];
  if (/FROM project_organization/.test(sql)) return [];
  return [{ id: "x" }];
};

describe("crear reunión (RF-001, RF-002)", () => {
  it("la organización sale del contexto y la fecha es la del hecho, no la del registro", async () => {
    // Una reunión se minuta días después. Ordenar el historial por `created_at`
    // pondría el acta tardía después de cosas que ocurrieron más tarde.
    const tx = fakeTx(base());
    await crearReunion(tx, ctx, { title: "Kickoff", heldAt: "2026-09-01T15:00:00Z" });
    const ins = tx.calls.find((c) => c.sql.includes("INSERT INTO meeting"))!;
    expect(ins.params[0]).toBe("org-A");
    expect(ins.sql).toContain("held_at");
  });

  it("sin fecha de celebración no hay reunión", async () => {
    const tx = fakeTx(base());
    await expect(crearReunion(tx, ctx, { title: "Kickoff" })).rejects.toMatchObject({
      code: "VT_VALIDATION_FAILED",
    });
  });

  it("una modalidad inventada es 400", async () => {
    const tx = fakeTx(base());
    await expect(
      crearReunion(tx, ctx, { title: "K", heldAt: "2026-09-01T15:00:00Z", modality: "telepatia" }),
    ).rejects.toMatchObject({ code: "VT_VALIDATION_FAILED" });
    expect(MODALIDADES).toEqual(["presencial", "remota", "mixta"]);
  });

  it("colgar de un objeto que NO se ve es 404 (RF-002)", async () => {
    // Aquí no hay clave foránea que ayude: la relación es polimórfica. Y aunque
    // la hubiera, las comprobaciones de integridad de PostgreSQL no atraviesan
    // RLS. La comprobación tiene que estar aquí o no está.
    const tx = fakeTx(base((sql) => (/FROM project\b/.test(sql) ? [] : null)));
    await expect(
      crearReunion(tx, ctx, {
        title: "K",
        heldAt: "2026-09-01T15:00:00Z",
        subjectType: "project",
        subjectId: PROJ_AJENO,
      }),
    ).rejects.toMatchObject({ code: "VT_NOT_FOUND" });
  });

  it("un tipo de sujeto inventado no llega a consultar ninguna tabla", async () => {
    // Si llegara, el nombre de tabla saldría de la petición.
    const tx = fakeTx(base());
    await expect(
      crearReunion(tx, ctx, {
        title: "K",
        heldAt: "2026-09-01T15:00:00Z",
        subjectType: "pg_shadow",
        subjectId: "x",
      }),
    ).rejects.toMatchObject({ code: "VT_VALIDATION_FAILED" });
    expect(TIPOS_DE_SUJETO).toEqual(["need", "challenge", "project"]);
  });
});

describe("participantes (RF-003): el sistema no revela nombres nuevos", () => {
  it("una membresía de la propia organización entra", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM membership/.test(sql) ? [{ id: MEMB_PROPIA, organization_id: "org-A" }] : null,
    ));
    await agregarParticipante(tx, ctx, MT_1, { membershipId: MEMB_PROPIA, role: "asistente" });
    expect(tx.calls.some((c) => c.sql.includes("INSERT INTO meeting_participant"))).toBe(true);
  });

  it("una membresía AJENA y no relacionada se rechaza: sería un traductor de uuid a nombre", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM membership/.test(sql) ? [{ id: MEMB_AJENA, organization_id: "org-Z" }] : null,
    ));
    await expect(
      agregarParticipante(tx, ctx, MT_1, { membershipId: MEMB_AJENA }),
    ).rejects.toMatchObject({ code: "VT_VALIDATION_FAILED" });
  });

  it("pero SÍ entra si su organización participa del proyecto del que cuelga la reunión", async () => {
    // El lado que debe pasar. Sin él, «reunión multiinstitucional» sería
    // imposible y el control estaría de más.
    const tx = fakeTx((sql) => {
      if (/FROM meeting\b/.test(sql))
        return [{ id: MT_1, organization_id: "org-A", subject_type: "project", subject_id: PROJ_1 }];
      if (/FROM project\b/.test(sql)) return [{ id: PROJ_1, organization_id: "org-A" }];
      if (/FROM project_organization/.test(sql)) return [{ organization_id: "org-Z" }];
      if (/FROM membership/.test(sql)) return [{ id: MEMB_AJENA, organization_id: "org-Z" }];
      return [{ id: "x" }];
    });
    await expect(
      agregarParticipante(tx, ctx, MT_1, { membershipId: MEMB_AJENA }),
    ).resolves.toBeDefined();
  });

  it("quien no tiene cuenta entra por su nombre escrito, sin consultar membresías", async () => {
    // Ese nombre lo ESCRIBE quien minuta porque ya lo sabía. El sistema no se lo
    // ha revelado, que es toda la diferencia.
    const tx = fakeTx(base());
    await agregarParticipante(tx, ctx, MT_1, {
      externalLabel: "Presidenta de la cooperativa",
      role: "contraparte",
    });
    expect(tx.calls.some((c) => c.sql.includes("FROM membership"))).toBe(false);
  });

  it("ni las dos cosas ni ninguna", async () => {
    const tx = fakeTx(base());
    await expect(agregarParticipante(tx, ctx, MT_1, {})).rejects.toMatchObject({
      code: "VT_VALIDATION_FAILED",
    });
    await expect(
      agregarParticipante(tx, ctx, MT_1, { membershipId: MEMB_PROPIA, externalLabel: "Otro" }),
    ).rejects.toMatchObject({ code: "VT_VALIDATION_FAILED" });
  });

  it("no se añade a la reunión de otra organización", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM meeting\b/.test(sql) ? [{ id: MT_2, organization_id: "org-B" }] : null,
    ));
    await expect(
      agregarParticipante(tx, ctx, MT_2, { externalLabel: "Alguien" }),
    ).rejects.toMatchObject({ code: "VT_NOT_FOUND" });
  });
});

describe("acuerdos (RF-004, RF-009)", () => {
  it("nacen abiertos y sin fecha de cierre", async () => {
    const tx = fakeTx(base());
    await crearAcuerdo(tx, ctx, MT_1, {
      description: "La cooperativa entrega el listado de socios antes del 15.",
    });
    const ins = tx.calls.find((c) => c.sql.includes("INSERT INTO meeting_agreement"))!;
    expect(ins.sql).not.toContain("completed_at");
    expect(ESTADOS_DE_ACUERDO[0]).toBe("abierto");
  });

  it("un acuerdo de dos palabras no se registra", async () => {
    const tx = fakeTx(base());
    await expect(crearAcuerdo(tx, ctx, MT_1, { description: "hablar" })).rejects.toMatchObject({
      code: "VT_VALIDATION_FAILED",
    });
  });

  it("cumplir sella la fecha; cancelar no la sella", async () => {
    // El CHECK de la base lo exige en un sentido y lo prohíbe en el otro.
    for (const [estado, sella] of [
      ["cumplido", true],
      ["incumplido", true],
      ["cancelado", false],
    ] as const) {
      const tx = fakeTx(base((sql) =>
        /FROM meeting_agreement/.test(sql)
          ? [{ id: AG_1, organization_id: "org-A", status: "abierto", meeting_id: MT_1 }]
          : null,
      ));
      await cerrarAcuerdo(tx, ctx, AG_1, estado);
      const upd = tx.calls.find((c) => c.sql.includes("UPDATE meeting_agreement"))!;
      expect(upd.params.includes(sella), estado).toBe(true);
    }
  });

  it("un acuerdo ya cerrado no se cierra otra vez", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM meeting_agreement/.test(sql)
        ? [{ id: AG_1, organization_id: "org-A", status: "cumplido", meeting_id: MT_1 }]
        : null,
    ));
    await expect(cerrarAcuerdo(tx, ctx, AG_1, "incumplido")).rejects.toMatchObject({
      code: "VT_CONFLICT",
    });
  });
});

describe("actas (RF-008)", () => {
  it("la primera versión es la 1", async () => {
    const tx = fakeTx(base((sql) => (/max\(version\)/i.test(sql) ? [{ maxima: null }] : null)));
    await emitirActa(tx, ctx, MT_1, "Acta de la primera sesión, con los acuerdos.");
    const ins = tx.calls.find((c) => c.sql.includes("INSERT INTO meeting_minutes"))!;
    expect(ins.params).toContain(1);
  });

  it("la siguiente es la anterior más uno: corregir es emitir, no reescribir", async () => {
    const tx = fakeTx(base((sql) => (/max\(version\)/i.test(sql) ? [{ maxima: 2 }] : null)));
    await emitirActa(tx, ctx, MT_1, "Acta corregida tras revisión de la contraparte.");
    const ins = tx.calls.find((c) => c.sql.includes("INSERT INTO meeting_minutes"))!;
    expect(ins.params).toContain(3);
    // Y jamás un UPDATE: la base tampoco lo concede.
    expect(tx.calls.some((c) => /UPDATE meeting_minutes/.test(c.sql))).toBe(false);
  });

  it("un acta vacía no es un acta", async () => {
    const tx = fakeTx(base());
    await expect(emitirActa(tx, ctx, MT_1, "  ")).rejects.toMatchObject({
      code: "VT_VALIDATION_FAILED",
    });
  });
});
