/**
 * Matching — M04. RF-001 a RF-008, RF-010.
 *
 * Dos controles mandan aquí, y ninguno lo puede imponer la base sola:
 *
 *  1. Una capacidad que NO se ve no se puede proponer como candidata. La clave
 *     foránea la aceptaría —las comprobaciones de integridad referencial de
 *     PostgreSQL no atraviesan RLS, medido el 05-09-2026 con la evidencia de
 *     entregables— así que una organización podría enganchar una capacidad
 *     `institucional` de otra y ver su título al listar candidatos.
 *  2. RF-004 (P0) sí lo impone el motor (migración 0014), pero el servicio tiene
 *     que responder 400/409 con un mensaje entendible en vez de dejar que
 *     reviente la clave foránea con el nombre de la restricción dentro.
 */
import { describe, it, expect } from "vitest";
import type { RequestContext } from "@vt/contracts";
import { GlobalExceptionFilter } from "../../app.module";
import {
  proponerCandidato,
  buscarCompatibles,
  ponerEnShortlist,
  descartarCandidato,
  invitar,
  responderInvitacion,
  caducarVencidas,
  leerDesafioComoInvitada,
  contarOrganizacionesInvitadas,
  pendientes,
  ORIGENES,
  ESTADOS_DE_CANDIDATO,
  ESTADOS_DE_INVITACION,
  DIAS_DE_VIGENCIA_POR_DEFECTO,
} from "./match.service";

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

const desafio = { id: "ch-1", organization_id: "org-A", title: "Cadena de frío", matchable: true };
const capacidad = { id: "cap-1", organization_id: "org-B", title: "Packing" };

/** Desafío visible, capacidad visible, y el resto responde una fila genérica. */
const base = (over: (sql: string) => unknown[] | null = () => null) => (sql: string) => {
  const propio = over(sql);
  if (propio !== null) return propio;
  if (/FROM challenge/.test(sql)) return [desafio];
  if (/FROM capability/.test(sql)) return [capacidad];
  // Sin candidato previo: el fallback genérico devolvía fila y hacía que la
  // comprobación de duplicado saltara en tests que no iban de eso.
  if (/FROM match_candidate/.test(sql)) return [];
  // Y sin invitación previa, por lo mismo: desde que `invitar` y `descartar`
  // preguntan si ya hay una, el fallback genérico las hacía saltar en tests que
  // tampoco van de eso.
  if (/FROM collaboration_invitation/.test(sql)) return [];
  return [{ id: "x" }];
};

const FUNDAMENTO = "Tiene planta de frío a 40 km del predio y experiencia en berries.";

/*
 * 0089 (#343). Una invitación trae sellados el desafío y la capacidad por la que
 * se invitó, y el evento de la respuesta los nombra: tienen que tener forma de
 * uuid, que es lo que el detalle cerrado de ese evento admite.
 */
const DESAFIO_SELLADO = "d3430000-0000-4000-8000-000000000001";
const CAPACIDAD_SELLADA = "e3430000-0000-4000-8000-000000000001";
const INVITACION_PROPIA = {
  id: "inv-1",
  organization_id: "org-A",
  candidate_id: "cand-1",
  status: "enviada",
  challenge_id: DESAFIO_SELLADO,
  capability_id: CAPACIDAD_SELLADA,
  invited_organization_id: "org-B",
  // #353 (H1): el primer camino lee también el estado del desafío.
  challenge_status: "published",
};
/**
 * I-19 (#357). Desde ese día quien invita a OTRA organización no responde por
 * ella (403). El camino de quien invita sólo escribe cuando la organización se
 * invitó A SÍ MISMA: ahí quien invita es también la invitada. Las pruebas que
 * miden esa escritura usan esta fila.
 */
const INVITACION_A_SI_MISMA = { ...INVITACION_PROPIA, invited_organization_id: "org-A" };

describe("proponer candidato (RF-002, RF-003)", () => {
  it("el fundamento es obligatorio y no puede ser un relleno", async () => {
    // NOT NULL en la base no basta: «  ok  » no es nulo. Un match sin fundamento
    // explicable no se puede discutir, y lo que no se puede discutir no se puede
    // rechazar con argumentos.
    for (const rationale of ["", "   ", "ok", "sirve"]) {
      const tx = fakeTx(base());
      await expect(
        proponerCandidato(tx, ctx, "ch-1", "cap-1", { origin: "manual", rationale }),
        rationale,
      ).rejects.toMatchObject({ code: "VT_VALIDATION_FAILED" });
    }
  });

  it("un origen inventado es 400", async () => {
    const tx = fakeTx(base());
    await expect(
      proponerCandidato(tx, ctx, "ch-1", "cap-1", {
        origin: "corazonada",
        rationale: FUNDAMENTO,
      }),
    ).rejects.toMatchObject({ code: "VT_VALIDATION_FAILED" });
    expect(ORIGENES).toEqual(["manual", "ia"]);
  });

  it("nace propuesto, nunca en shortlist (RF-004)", async () => {
    const tx = fakeTx(base());
    await proponerCandidato(tx, ctx, "ch-1", "cap-1", {
      origin: "ia",
      rationale: FUNDAMENTO,
    });
    const ins = tx.calls.find((c) => c.sql.includes("INSERT INTO match_candidate"))!;
    expect(ins.sql).not.toContain("status");
    expect(ins.sql).not.toContain("shortlisted_by");
    expect(ESTADOS_DE_CANDIDATO[0]).toBe("propuesto");
  });

  it("la organización sale del contexto, no del desafío ni del input", async () => {
    const tx = fakeTx(base());
    await proponerCandidato(tx, ctx, "ch-1", "cap-1", {
      origin: "manual",
      rationale: FUNDAMENTO,
    });
    const ins = tx.calls.find((c) => c.sql.includes("INSERT INTO match_candidate"))!;
    expect(ins.params[0]).toBe("org-A");
  });

  it("un desafío que no se ve es 404", async () => {
    const tx = fakeTx(base((sql) => (/FROM challenge/.test(sql) ? [] : null)));
    await expect(
      proponerCandidato(tx, ctx, "ajeno", "cap-1", {
        origin: "manual",
        rationale: FUNDAMENTO,
      }),
    ).rejects.toMatchObject({ code: "VT_NOT_FOUND" });
  });

  it("un desafío que no se envió a matching es 409 y no llega al INSERT (H-71-05, #284)", async () => {
    const tx = fakeTx(
      base((sql) => (/FROM challenge/.test(sql) ? [{ ...desafio, matchable: false }] : null)),
    );
    await expect(
      proponerCandidato(tx, ctx, "ch-1", "cap-1", { origin: "manual", rationale: FUNDAMENTO }),
    ).rejects.toMatchObject({ code: "VT_CONFLICT", message: expect.stringMatching(/matching/) });
    expect(tx.calls.some((c) => c.sql.includes("INSERT INTO match_candidate"))).toBe(false);
  });

  it("una capacidad que NO se ve tampoco se puede proponer", async () => {
    // Esto la base NO lo impide: la clave foránea acepta cualquier capacidad
    // existente porque las comprobaciones de integridad no atraviesan RLS. Sin
    // esta consulta, una organización engancharía una capacidad `institucional`
    // de otra y vería su título al listar sus propios candidatos.
    const tx = fakeTx(base((sql) => (/FROM capability/.test(sql) ? [] : null)));
    await expect(
      proponerCandidato(tx, ctx, "ch-1", "cap-oculta", {
        origin: "manual",
        rationale: FUNDAMENTO,
      }),
    ).rejects.toMatchObject({ code: "VT_NOT_FOUND" });
  });

  it("proponer dos veces la misma capacidad es 409, no el error del índice", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM match_candidate/.test(sql) ? [{ id: "cand-1" }] : null,
    ));
    await expect(
      proponerCandidato(tx, ctx, "ch-1", "cap-1", {
        origin: "manual",
        rationale: FUNDAMENTO,
      }),
    ).rejects.toMatchObject({ code: "VT_CONFLICT" });
  });

  it("un desafío que se lee pero es de OTRA organización: la clave de la 0099 sale como el 404 de lo ajeno, no como un 500 (#358)", async () => {
    // Por las rutas de hoy no se llega: sin alcance declarado sólo se lee el
    // desafío propio. Llegaría una sesión con una lectura entre organizaciones
    // que propone a nombre propio, y el motor la rechaza con la clave compuesta
    // `match_candidate_desafio_de_su_organizacion`. Sin traducir, el error del
    // driver sería un 500 con el nombre de la restricción dentro.
    const tx = fakeTx(base((sql) => {
      if (/INSERT INTO match_candidate/.test(sql)) {
        throw Object.assign(new Error("insert or update on table … violates foreign key constraint"), {
          code: "23503",
          constraint: "match_candidate_desafio_de_su_organizacion",
        });
      }
      return null;
    }));
    const error = await proponerCandidato(tx, ctx, "ch-ajeno", "cap-1", {
      origin: "manual",
      rationale: FUNDAMENTO,
    }).catch((e) => e);
    // La misma frase, palabra por palabra, que un desafío que no se ve.
    const noSeVe = await proponerCandidato(
      fakeTx(base((sql) => (/FROM challenge/.test(sql) ? [] : null))),
      ctx,
      "ch-ajeno",
      "cap-1",
      { origin: "manual", rationale: FUNDAMENTO },
    ).catch((e) => e);
    expect(error).toMatchObject({ code: "VT_NOT_FOUND", message: noSeVe.message });
    expect(String(error.message)).not.toContain("match_candidate");
    expect(tx.calls.some((c) => c.sql.includes("INSERT INTO audit_event")), "y no deja rastro de una propuesta").toBe(false);
  });
});

describe("shortlist: el sello humano (RF-004, P0)", () => {
  it("pone SIEMPRE quién y cuándo, tomados del contexto", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM match_candidate/.test(sql)
        ? [{ id: "cand-1", organization_id: "org-A", status: "propuesto" }]
        : null,
    ));
    await ponerEnShortlist(tx, ctx, "cand-1");
    const upd = tx.calls.find((c) => c.sql.includes("UPDATE match_candidate"))!;
    expect(upd.sql).toContain("shortlisted_by");
    expect(upd.sql).toContain("shortlisted_at");
    expect(upd.params).toContain("id-maria");
  });

  it("un candidato ya descartado no vuelve a shortlist sin más", async () => {
    // Rehabilitar un descarte es una decisión, no un clic: obliga a proponerlo
    // otra vez con su fundamento, que es lo que RF-010 —volver a matching—
    // necesita que quede escrito.
    const tx = fakeTx(base((sql) =>
      /FROM match_candidate/.test(sql)
        ? [{ id: "cand-1", organization_id: "org-A", status: "descartado" }]
        : null,
    ));
    await expect(ponerEnShortlist(tx, ctx, "cand-1")).rejects.toMatchObject({
      code: "VT_CONFLICT",
    });
  });

  it("el candidato de otra organización no se toca", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM match_candidate/.test(sql)
        ? [{ id: "cand-2", organization_id: "org-B", status: "propuesto" }]
        : null,
    ));
    await expect(ponerEnShortlist(tx, ctx, "cand-2")).rejects.toMatchObject({
      code: "VT_NOT_FOUND",
    });
  });

  it("descartar exige motivo", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM match_candidate/.test(sql)
        ? [{ id: "cand-1", organization_id: "org-A", status: "propuesto" }]
        : null,
    ));
    await expect(descartarCandidato(tx, ctx, "cand-1", "  ")).rejects.toMatchObject({
      code: "VT_VALIDATION_FAILED",
    });
  });

  it("descartar a quien ya se invitó es 409 con explicación, no un 500", async () => {
    // `invitable` es GENERADA a partir de `status`, y la clave foránea compuesta
    // de 0014 apunta a ella: descartar deja la invitación sin padre y PostgreSQL
    // aborta con el nombre de la restricción dentro. Medido: 500 y
    // «Error interno del servidor» en la pantalla.
    const tx = fakeTx(base((sql) => {
      if (/FROM match_candidate/.test(sql))
        return [{ id: "cand-1", organization_id: "org-A", status: "en_shortlist" }];
      if (/FROM collaboration_invitation/.test(sql)) return [{ id: "inv-1" }];
      return null;
    }));
    await expect(descartarCandidato(tx, ctx, "cand-1", "ya no hace falta")).rejects.toMatchObject(
      { code: "VT_CONFLICT" },
    );
    expect(
      tx.calls.some((c) => c.sql.includes("UPDATE match_candidate")),
      "y no llega a intentar el UPDATE que reventaría",
    ).toBe(false);
  });

  it("sin invitación de por medio, descartar sigue funcionando", async () => {
    // El lado que debe pasar: sin él, lo anterior se cumpliría no dejando
    // descartar nunca.
    const tx = fakeTx(base((sql) =>
      /FROM match_candidate/.test(sql)
        ? [{ id: "cand-1", organization_id: "org-A", status: "propuesto" }]
        : null,
    ));
    await descartarCandidato(tx, ctx, "cand-1", "Sin capacidad en temporada alta.");
    const upd = tx.calls.find((c) => c.sql.includes("UPDATE match_candidate"))!;
    expect(upd.sql).toContain("descartado");
    expect(upd.params).toContain("Sin capacidad en temporada alta.");
  });
});

describe("invitaciones (RF-006, RF-007)", () => {
  const enShortlist = {
    id: "cand-1",
    organization_id: "org-A",
    status: "en_shortlist",
  };

  it("sólo se invita a quien está en shortlist, y se dice por qué (RF-004)", async () => {
    // La clave foránea compuesta ya lo impide, pero reventaría con el nombre de
    // la restricción dentro (B3 §32) y un 500. Aquí es 409 con explicación.
    const tx = fakeTx(base((sql) =>
      /FROM match_candidate/.test(sql)
        ? [{ id: "cand-1", organization_id: "org-A", status: "propuesto" }]
        : null,
    ));
    await expect(invitar(tx, ctx, "cand-1", {})).rejects.toMatchObject({
      code: "VT_CONFLICT",
    });
    await expect(invitar(tx, ctx, "cand-1", {})).rejects.toThrow(/lista corta/i);
  });

  it("nace enviada y con fecha de vencimiento futura", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM match_candidate/.test(sql) ? [enShortlist] : null,
    ));
    await invitar(tx, ctx, "cand-1", {});
    const ins = tx.calls.find((c) => c.sql.includes("INSERT INTO collaboration_invitation"))!;
    // La vigencia se calcula en la base con un intervalo, no en el proceso: dos
    // relojes distintos harían que `expires_at > sent_at` fallara por segundos.
    expect(ins.sql).toContain("interval");
    expect(ins.params).toContain(DIAS_DE_VIGENCIA_POR_DEFECTO);
  });

  it("no se invita dos veces a quien ya tiene una invitación en curso", async () => {
    // Un doble clic en la pantalla mandaba dos, con 16 ms de diferencia, y desde
    // entonces el candidato salía duplicado en la lista. La base no lo puede
    // impedir: un UNIQUE sobre `candidate_id` prohibiría también la reinvitación
    // legítima de RF-010.
    const tx = fakeTx(base((sql) => {
      if (/FROM match_candidate/.test(sql)) return [enShortlist];
      if (/FROM collaboration_invitation/.test(sql)) return [{ status: "enviada" }];
      return null;
    }));
    await expect(invitar(tx, ctx, "cand-1", {})).rejects.toMatchObject({
      code: "VT_CONFLICT",
    });
    await expect(invitar(tx, ctx, "cand-1", {})).rejects.toThrow(/en curso/i);
    expect(
      tx.calls.some((c) => c.sql.includes("INSERT INTO collaboration_invitation")),
      "y no llega a insertar",
    ).toBe(false);
  });

  it("el filtro de «en curso» lo resuelve la BASE, no el reloj de este proceso", async () => {
    // El lado que debe pasar está en la prueba HTTP —una vencida no bloquea la
    // siguiente—; aquí se fija que la condición de plazo viaja en el SQL. Con
    // `new Date()` en el proceso, dos relojes distintos decidirían distinto.
    const tx = fakeTx(base((sql) =>
      /FROM match_candidate/.test(sql) ? [enShortlist] : null,
    ));
    await invitar(tx, ctx, "cand-1", {});
    const consulta = tx.calls.find(
      (c) => /SELECT status FROM collaboration_invitation/.test(c.sql),
    )!;
    expect(consulta.sql).toContain("expires_at > now()");
  });

  it("un candidato colgado del desafío de OTRA organización no sirve para invitar: 404, no un 500 (C-4)", async () => {
    // Por el API no se propone un candidato sobre un desafío que no se lee, pero
    // la 0014 lo admite por SQL. La invitación sobre él le abriría ese desafío a
    // la invitada, y la base la rechaza con la clave compuesta de la 0089. Sin
    // traducir sale como error del driver —un 500 con el nombre de la
    // restricción dentro—; traducido, es el 404 de lo ajeno, palabra por palabra.
    const tx = fakeTx(base((sql) => {
      if (/FROM match_candidate/.test(sql)) return [enShortlist];
      if (/INSERT INTO collaboration_invitation/.test(sql)) {
        throw Object.assign(new Error("insert or update on table … violates foreign key constraint"), {
          code: "23503",
          constraint: "collaboration_invitation_desafio_fkey",
        });
      }
      return null;
    }));
    const error = await invitar(tx, ctx, "cand-1", {}).catch((e) => e);
    expect(error).toMatchObject({
      code: "VT_NOT_FOUND",
      message: "Ese candidato no existe o no está disponible.",
    });
    expect(String(error.message)).not.toContain("collaboration_invitation_");
    expect(tx.calls.some((c) => c.sql.includes("INSERT INTO audit_event")), "y no deja rastro de un envío").toBe(false);
  });

  it("una vigencia de cero o negativa es 400", async () => {
    for (const dias of [0, -1]) {
      const tx = fakeTx(base((sql) =>
        /FROM match_candidate/.test(sql) ? [enShortlist] : null,
      ));
      await expect(invitar(tx, ctx, "cand-1", { expiresInDays: dias })).rejects.toMatchObject(
        { code: "VT_VALIDATION_FAILED" },
      );
    }
  });

  it("responder sella la fecha, que el CHECK exige", async () => {
    // Desde la 0089 la fila trae sellados el desafío y la capacidad: el doble
    // tiene que traerlos también, porque el evento se arma con ellos.
    const tx = fakeTx(base((sql) =>
      /collaboration_invitation/.test(sql) && !/audit_event/.test(sql) ? [INVITACION_A_SI_MISMA] : null,
    ));
    await responderInvitacion(tx, ctx, "inv-1", "aceptada");
    const upd = tx.calls.find((c) => c.sql.includes("UPDATE collaboration_invitation"))!;
    expect(upd.sql).toContain("responded_at");
    expect(upd.params).toContain("aceptada");
  });

  it("el rastro de la respuesta nombra el DESAFÍO, no el candidato, y no lleva la nota", async () => {
    // Hasta la 0089 el evento llevaba el id del candidato bajo `subject_type =
    // 'challenge'`, así que no aparecía en el historial de ningún desafío. Y la
    // nota es texto de una persona: vive en `response_note`, nunca en `detail`.
    const NOTA = "Contamos con cupo este semestre; coordinar con el laboratorio.";
    // El UPDATE devuelve la fila como quedó, con el lado que se escribió: el
    // evento lo toma de ahí.
    const tx = fakeTx(base((sql) => {
      if (/UPDATE collaboration_invitation/.test(sql)) return [{ ...INVITACION_A_SI_MISMA, responded_side: "invitada" }];
      return /collaboration_invitation/.test(sql) && !/audit_event/.test(sql) ? [INVITACION_A_SI_MISMA] : null;
    }));
    await responderInvitacion(tx, ctx, "inv-1", "rechazada", NOTA);

    const upd = tx.calls.find((c) => c.sql.includes("UPDATE collaboration_invitation"))!;
    expect(upd.params, "la nota sí va a su columna").toContain(NOTA);

    const evento = tx.calls.find((c) => c.sql.includes("INSERT INTO audit_event"))!;
    expect(evento.params).toContain("CollaborationInvitationAnswered");
    expect(evento.params, "sujeto: el desafío").toContain(DESAFIO_SELLADO);
    expect(evento.params, "y no el candidato").not.toContain(INVITACION_A_SI_MISMA.candidate_id);
    const detalle = JSON.parse(String(evento.params.find((p) => typeof p === "string" && p.startsWith("{"))));
    // El detalle ENTERO: qué se respondió, por qué capacidad y de qué lado. Ni
    // la nota ni la persona (que ya es quien firma el evento).
    expect(detalle).toEqual({
      subjectId: DESAFIO_SELLADO,
      disposition: "rechazada",
      capabilityId: CAPACIDAD_SELLADA,
      respondedBy: "invited",
    });
    expect(JSON.stringify(evento.params), "la nota no llega a la bitácora").not.toContain("cupo");
  });

  it("una nota que no es texto es 400, y no se escribe nada", async () => {
    // `note` como lista llegaba a `pg` y se guardaba como literal de arreglo (#219).
    const tx = fakeTx(base((sql) =>
      /collaboration_invitation/.test(sql) ? [INVITACION_A_SI_MISMA] : null,
    ));
    await expect(
      responderInvitacion(tx, ctx, "inv-1", "aceptada", ["a", "b"] as unknown as string),
    ).rejects.toMatchObject({ code: "VT_VALIDATION_FAILED" });
    expect(tx.calls, "ni siquiera consulta").toHaveLength(0);
  });

  it("una invitación ya respondida no se responde otra vez", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM collaboration_invitation/.test(sql)
        ? [{ id: "inv-1", organization_id: "org-A", invited_organization_id: "org-A", status: "aceptada" }]
        : null,
    ));
    await expect(responderInvitacion(tx, ctx, "inv-1", "rechazada")).rejects.toMatchObject({
      code: "VT_CONFLICT",
    });
  });

  /*
   * C-2 del CONTRA (#343, 13-10-2026). Quien invita lee la invitación y luego la
   * escribe: son dos sentencias, y entre una y otra la invitada puede haber
   * respondido. La escritura filtraba sólo por `id`, así que la respuesta de la
   * invitada —estado, hora y nota— quedaba pisada por la que anotaba la otra
   * parte. La carrera de verdad, contra PostgreSQL, está en
   * `m04-la-invitada-lee-y-responde-http.test.ts`; aquí se fija la forma.
   */
  it("la escritura de quien se invitó a sí misma exige que SIGA enviada y en plazo, en la misma sentencia (C-2)", async () => {
    const tx = fakeTx(base((sql) =>
      /collaboration_invitation/.test(sql) && !/audit_event/.test(sql) ? [INVITACION_A_SI_MISMA] : null,
    ));
    await responderInvitacion(tx, ctx, "inv-1", "aceptada");
    const upd = tx.calls.find((c) => c.sql.includes("UPDATE collaboration_invitation"))!;
    // No basta con haberlo leído antes: la condición viaja en el UPDATE, y el
    // plazo lo compara la base, no el reloj de este proceso.
    expect(upd.sql).toContain("status = 'enviada'");
    expect(upd.sql).toContain("expires_at > now()");
  });

  it("si respondió otra persona entre la lectura y la escritura, quien se invitó a sí misma recibe 409 y no se anota nada (C-2)", async () => {
    // Se leyó «enviada» y en plazo; al escribir ya no lo está, y el UPDATE
    // afecta a cero filas. Antes eso era imposible —se escribía siempre— y la
    // función seguía adelante con la fila que hubiera.
    const tx = fakeTx(base((sql) => {
      if (/UPDATE collaboration_invitation/.test(sql)) return [];
      if (/collaboration_invitation/.test(sql) && !/audit_event/.test(sql)) return [INVITACION_A_SI_MISMA];
      return null;
    }));
    const error = await responderInvitacion(tx, ctx, "inv-1", "aceptada", "Dijeron que sí.").catch((e) => e);
    expect(error).toMatchObject({ code: "VT_CONFLICT" });
    // Qué pasó y qué hacer, sin nombres internos.
    expect(String(error.message)).toMatch(/ya no está pendiente/);
    expect(String(error.message)).toMatch(/no se cambia/);
    expect(String(error.message)).toMatch(/Vuelve a cargar/);
    expect(tx.calls.some((c) => c.sql.includes("INSERT INTO audit_event")), "sin rastro de una respuesta que no se dio").toBe(false);
  });

  it("y si la que lo impide es la base, también es 409 con esa frase, sin el nombre de la restricción (C-2)", async () => {
    // La segunda barrera: el disparador de la 0089 no deja que una invitación
    // quede aceptada o rechazada si no estaba enviada, escriba quien escriba.
    const tx = fakeTx(base((sql) => {
      if (/UPDATE collaboration_invitation/.test(sql)) {
        throw Object.assign(new Error("new row violates…"), {
          code: "23514",
          constraint: "collaboration_invitation_solo_se_responde_la_pendiente",
        });
      }
      if (/collaboration_invitation/.test(sql) && !/audit_event/.test(sql)) return [INVITACION_A_SI_MISMA];
      return null;
    }));
    const error = await responderInvitacion(tx, ctx, "inv-1", "rechazada").catch((e) => e);
    expect(error).toMatchObject({ code: "VT_CONFLICT" });
    expect(String(error.message)).toMatch(/ya no está pendiente/);
    expect(String(error.message)).not.toContain("collaboration_invitation_");
    expect(tx.calls.some((c) => c.sql.includes("INSERT INTO audit_event"))).toBe(false);
  });

  it("#353 (H1): quien se invitó a sí misma y su desafío ya no está abierto: 409 con qué pasó, antes de escribir", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM collaboration_invitation/.test(sql) && !/audit_event/.test(sql)
        ? [{ ...INVITACION_A_SI_MISMA, challenge_status: "closed" }]
        : null,
    ));
    const error = await responderInvitacion(tx, ctx, "inv-1", "aceptada").catch((e) => e);
    expect(error).toMatchObject({ code: "VT_CONFLICT" });
    expect(String(error.message)).toMatch(/ya no está abierto/);
    expect(tx.calls.some((c) => /UPDATE collaboration_invitation/.test(c.sql))).toBe(false);
    expect(tx.calls.some((c) => c.sql.includes("INSERT INTO audit_event"))).toBe(false);
  });

  it("#353 (H1): y si el desafío se cierra entre leer y escribir, la base lo para y sale la misma frase, sin el nombre de la restricción", async () => {
    const tx = fakeTx(base((sql) => {
      if (/UPDATE collaboration_invitation/.test(sql)) {
        throw Object.assign(new Error("new row violates…"), {
          code: "23514",
          constraint: "collaboration_invitation_desafio_abierto",
        });
      }
      if (/collaboration_invitation/.test(sql) && !/audit_event/.test(sql)) return [INVITACION_A_SI_MISMA];
      return null;
    }));
    const error = await responderInvitacion(tx, ctx, "inv-1", "aceptada").catch((e) => e);
    expect(error).toMatchObject({ code: "VT_CONFLICT" });
    expect(String(error.message)).toMatch(/ya no está abierto/);
    expect(String(error.message)).not.toContain("collaboration_invitation_");
    expect(tx.calls.some((c) => c.sql.includes("INSERT INTO audit_event"))).toBe(false);
  });

  it("quien se invitó a sí misma, sobre una invitación que ya tiene respuesta: qué pasó y qué hacer (C-2)", async () => {
    // El caso que se ve en la pantalla: la invitada ya respondió y quien invita
    // intenta registrar otra cosa. Hasta el 13-10-2026 la frase era «Esa
    // invitación ya no está pendiente.», que dice qué pasó y no qué hacer.
    for (const status of ["aceptada", "rechazada", "expirada"]) {
      const tx = fakeTx(base((sql) =>
        /FROM collaboration_invitation/.test(sql) ? [{ ...INVITACION_A_SI_MISMA, status }] : null,
      ));
      const error = await responderInvitacion(tx, ctx, "inv-1", "aceptada").catch((e) => e);
      expect(error, status).toMatchObject({ code: "VT_CONFLICT" });
      expect(String(error.message), status).toMatch(/ya no está pendiente/);
      expect(String(error.message), status).toMatch(/Vuelve a cargar/);
      expect(tx.calls.some((c) => c.sql.includes("UPDATE collaboration_invitation")), status).toBe(false);
    }
  });

  it("una invitación vencida no se puede aceptar tarde", async () => {
    // Aceptar una invitación caducada es lo mismo que no tener plazo. El estado
    // se decide comparando con `now()` en la base y no con el reloj del proceso.
    const tx = fakeTx(base((sql) =>
      /FROM collaboration_invitation/.test(sql)
        ? [{ id: "inv-1", organization_id: "org-A", invited_organization_id: "org-A", status: "enviada", vencida: true, challenge_status: "published" }]
        : null,
    ));
    await expect(responderInvitacion(tx, ctx, "inv-1", "aceptada")).rejects.toMatchObject({
      code: "VT_CONFLICT",
    });
  });

  /*
   * I-19 (#357, concilio del 14-10-2026; interina a ratificar por el dueño).
   * SÓLO RESPONDE LA INVITADA. Quien invita a OTRA organización ya no registra
   * su respuesta: 403 con qué pasó y qué hacer, antes de mirar el estado —la
   * misma frase pendiente, respondida o vencida— y sin que salga ninguna
   * escritura hacia la base, ni rastro en la bitácora, ni alcance de invitación.
   */
  describe("I-19: quien invita a otra organización no responde por ella", () => {
    const filas = [
      { caso: "pendiente y en plazo", fila: { ...INVITACION_PROPIA, vencida: false } },
      { caso: "pendiente y vencida", fila: { ...INVITACION_PROPIA, vencida: true } },
      { caso: "ya aceptada", fila: { ...INVITACION_PROPIA, status: "aceptada" } },
      { caso: "ya rechazada", fila: { ...INVITACION_PROPIA, status: "rechazada" } },
      { caso: "expirada", fila: { ...INVITACION_PROPIA, status: "expirada" } },
    ];

    it("403 VT_AUTH_FORBIDDEN, con qué pasó y qué hacer, sea cual sea el estado", async () => {
      const mensajes = new Set<string>();
      for (const { caso, fila } of filas) {
        for (const respuesta of ["aceptada", "rechazada"] as const) {
          const tx = fakeTx(base((sql) =>
            /collaboration_invitation/.test(sql) && !/audit_event/.test(sql) ? [fila] : null,
          ));
          const error = await responderInvitacion(tx, ctx, "inv-1", respuesta, "Dijeron que sí.").catch((e) => e);
          expect(error, caso).toMatchObject({ code: "VT_AUTH_FORBIDDEN" });
          // Qué pasó…
          expect(String(error.message), caso).toMatch(/la responde la organización invitada/);
          expect(String(error.message), caso).toMatch(/no puede registrar su respuesta en su nombre/);
          // …y qué hacer.
          expect(String(error.message), caso).toMatch(/pídele que la responda en la plataforma/);
          // Sin nombres internos, ni la nota que traía el intento.
          expect(String(error.message), caso).not.toMatch(/collaboration_invitation|VT_|Dijeron/);
          mensajes.add(String(error.message));

          // Ni una escritura, ni rastro, ni persona fijada, ni alcance.
          expect(tx.calls.some((c) => c.sql.includes("UPDATE collaboration_invitation")), caso).toBe(false);
          expect(tx.calls.some((c) => c.sql.includes("INSERT INTO audit_event")), caso).toBe(false);
          expect(tx.calls.some((c) => c.sql.includes("vt.identity_id")), caso).toBe(false);
          expect(tx.calls.some((c) => c.sql.includes("vt.alcance")), caso).toBe(false);
        }
      }
      // El estado no se filtra por la frase: es la misma en los cinco.
      expect(mensajes.size).toBe(1);
    });

    it("la invitada la decide la FILA (sellada por el motor), no el contexto: con la misma organización y otra invitada, 403", async () => {
      // El mismo `ctx` (org-A) escribe por el camino de quien invita cuando la
      // fila dice que se invitó a sí misma, y recibe 403 cuando dice otra. Es
      // lo único que cambia entre las dos llamadas.
      const aSiMisma = fakeTx(base((sql) =>
        /collaboration_invitation/.test(sql) && !/audit_event/.test(sql) ? [INVITACION_A_SI_MISMA] : null,
      ));
      await responderInvitacion(aSiMisma, ctx, "inv-1", "aceptada");
      expect(aSiMisma.calls.some((c) => c.sql.includes("UPDATE collaboration_invitation"))).toBe(true);

      const aOtra = fakeTx(base((sql) =>
        /collaboration_invitation/.test(sql) && !/audit_event/.test(sql) ? [INVITACION_PROPIA] : null,
      ));
      await expect(responderInvitacion(aOtra, ctx, "inv-1", "aceptada")).rejects.toMatchObject({
        code: "VT_AUTH_FORBIDDEN",
      });
      expect(aOtra.calls.some((c) => c.sql.includes("UPDATE collaboration_invitation"))).toBe(false);
    });
  });

  it("«expirada» no es una respuesta y no lleva fecha de respuesta", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM collaboration_invitation/.test(sql)
        ? [{ id: "inv-1", organization_id: "org-A", invited_organization_id: "org-A", status: "enviada" }]
        : null,
    ));
    await expect(responderInvitacion(tx, ctx, "inv-1", "expirada")).rejects.toMatchObject({
      code: "VT_VALIDATION_FAILED",
    });
    expect(ESTADOS_DE_INVITACION).toContain("expirada");
  });

  it("caducar materializa el paso del tiempo, sin tocar las respondidas", async () => {
    const tx = fakeTx(base(() => []));
    await caducarVencidas(tx, ctx);
    const upd = tx.calls.find((c) => c.sql.includes("UPDATE collaboration_invitation"))!;
    expect(upd.sql).toContain("expires_at <");
    expect(upd.sql).toContain("status = 'enviada'");
    expect(upd.sql, "no debe sellar responded_at: no la respondió nadie").not.toContain(
      "responded_at =",
    );
  });
});

describe("buscarCompatibles con Score de Compatibilidad Territorial (0.00 a 1.00)", () => {
  it("desafío no encontrado lanza 404", async () => {
    const tx = fakeTx(base((sql) => (/FROM challenge/.test(sql) ? [] : null)));
    await expect(buscarCompatibles(tx, ctx, "ch-inexistente")).rejects.toMatchObject({
      code: "VT_NOT_FOUND",
    });
  });

  it("calcula score ponderado (taxonomía 0.40, afinidad Ñuble 0.35, validación 0.25) y ordena por score DESC", async () => {
    const tx = fakeTx(base((sql) => {
      if (/FROM capability/i.test(sql)) {
        return [
          {
            id: "cap-1",
            title: "Laboratorio de Suelos",
            validation_status: "validada",
            legal_name: "Universidad Adventista de Chile",
            score: 0.95,
          },
          {
            id: "cap-2",
            title: "Asistencia de Riego",
            validation_status: "declarada",
            legal_name: "Empresa Externa",
            score: 0.28,
          },
        ];
      }
      if (/FROM challenge/i.test(sql)) return [desafio];
      return null;
    }));

    const resultado = await buscarCompatibles(tx, ctx, "ch-1");
    expect(resultado).toHaveLength(2);
    expect(resultado[0].score).toBe(0.95);
    expect(resultado[1].score).toBe(0.28);

    const llamadaSelect = tx.calls.find((c) => /FROM capability c/.test(c.sql))!;
    expect(llamadaSelect.sql).toContain("score DESC");
    expect(llamadaSelect.sql).toContain("* 0.40");
    expect(llamadaSelect.sql).toContain("* 0.35");
    expect(llamadaSelect.sql).toContain("* 0.25");
    expect(llamadaSelect.sql).toContain("Región de Ñuble");
  });

  it("aplica filtro q con escape de comodines cuando viene especificado", async () => {
    const tx = fakeTx(base((sql) => {
      if (/FROM challenge/.test(sql)) return [desafio];
      if (/FROM capability c/.test(sql)) return [];
      return [];
    }));

    await buscarCompatibles(tx, ctx, "ch-1", "frio%");
    const llamada = tx.calls.find((c) => /FROM capability c/.test(c.sql))!;
    expect(llamada.sql).toContain("c.title ILIKE $3 ESCAPE '\\'");
    expect(llamada.params[2]).toBe("%frio\\%%");
  });
});

/*
 * ─────────────────────────────────── La organización INVITADA (0089, #343)
 *
 * Lo que se fija aquí es lo que sólo se ve desde el servicio: QUÉ operaciones
 * declaran el alcance de invitación y cuándo lo retiran. Que la base abra o no
 * las filas se mide con PostgreSQL de verdad, en
 * `db/tests/m04-la-invitada-lee-y-responde.sql` y en
 * `m04-la-invitada-lee-y-responde-http.test.ts`.
 */
describe("la organización invitada (0089, #343)", () => {
  const ORG_INVITADA = "00000000-0000-4000-8000-000000000001";
  const ORG_QUE_INVITA = "00000000-0000-4000-8000-000000000004";
  const INVITACION = "13430000-0000-4000-8000-000000000001";
  const invitada: RequestContext = { ...ctx, organizationId: ORG_INVITADA };

  const recibida = {
    id: INVITACION,
    organization_id: ORG_QUE_INVITA,
    invited_organization_id: ORG_INVITADA,
    candidate_id: "cand-1",
    status: "enviada",
    vencida: false,
    challenge_status: "published",
    challenge_id: DESAFIO_SELLADO,
    capability_id: CAPACIDAD_SELLADA,
  };

  /** Cuándo se declaró y cuándo se retiró el alcance, en orden. */
  const alcances = (tx: ReturnType<typeof fakeTx>) =>
    tx.calls
      .map((c, i) => ({ i, sql: c.sql }))
      .filter((c) => c.sql.includes("vt.alcance"))
      .map((c) => ({ i: c.i, valor: /'invitacion'/.test(c.sql) ? "invitacion" : "retirado" }));

  /**
   * La invitación no es de la organización del contexto: la primera lectura
   * (por inquilino) no la trae, y la segunda (con el alcance) sí.
   */
  const comoInvitada = (fila: Record<string, unknown> | null) => (sql: string) => {
    if (/FROM collaboration_invitation WHERE id/.test(sql)) return [];
    if (/FROM collaboration_invitation i/.test(sql)) return fila ? [fila] : [];
    if (/UPDATE collaboration_invitation/.test(sql)) return fila ? [{ ...fila, status: "aceptada" }] : [];
    return [{ id: "x" }];
  };

  it("responder lo ajeno declara el alcance de invitación, y sólo en ese camino", async () => {
    const tx = fakeTx(comoInvitada(recibida));
    await responderInvitacion(tx, invitada, INVITACION, "aceptada", "De acuerdo.");

    const marcas = alcances(tx);
    expect(marcas.map((m) => m.valor)).toEqual(["invitacion", "retirado"]);
    const [puesto, retirado] = marcas as [{ i: number }, { i: number }];
    const idx = (trozo: string) => tx.calls.findIndex((c) => c.sql.includes(trozo));
    // La lectura por inquilino va ANTES de declarar nada.
    expect(idx("FROM collaboration_invitation WHERE id")).toBeLessThan(puesto.i);
    // La lectura como invitada, la escritura y el evento van DENTRO.
    for (const trozo of ["FROM collaboration_invitation i", "UPDATE collaboration_invitation", "INSERT INTO audit_event"]) {
      expect(idx(trozo), trozo).toBeGreaterThan(puesto.i);
      expect(idx(trozo), trozo).toBeLessThan(retirado.i);
    }
  });

  /*
   * REESCRITA A PROPÓSITO en #353 (0100). Hasta el corte decía «la que se invitó
   * a sí misma NO declara el alcance para responder su invitación»: escribía
   * por la política de la dueña (0014, FOR ALL). La 0100 se la quitó a toda
   * dueña que no es operador, y la regla de #343/I-19 es que responde la
   * INVITADA: la escritura va ahora con el alcance de invitación. La LECTURA
   * sigue siendo la de la dueña, sin alcance, y el evento va a su bitácora
   * después de retirarlo.
   */
  it("la que es a la vez dueña e invitada LEE sin alcance y RESPONDE con el de invitación (#353)", async () => {
    const tx = fakeTx(base((sql) =>
      /collaboration_invitation/.test(sql) && !/audit_event/.test(sql) ? [INVITACION_A_SI_MISMA] : null,
    ));
    await responderInvitacion(tx, ctx, "inv-1", "aceptada");
    const marcas = alcances(tx);
    expect(marcas.map((m) => m.valor)).toEqual(["invitacion", "retirado"]);
    const [puesto, retirado] = marcas as [{ i: number }, { i: number }];
    const idx = (trozo: string) => tx.calls.findIndex((c) => c.sql.includes(trozo));
    expect(idx("FROM collaboration_invitation WHERE id"), "la lectura de la dueña va antes").toBeLessThan(puesto.i);
    expect(idx("UPDATE collaboration_invitation"), "la escritura, con el alcance").toBeGreaterThan(puesto.i);
    expect(idx("UPDATE collaboration_invitation"), "la escritura, con el alcance").toBeLessThan(retirado.i);
    expect(idx("INSERT INTO audit_event"), "el evento, ya sin alcance").toBeGreaterThan(retirado.i);
    // Y escribe como INVITADA (#352 H1), por la ruta de la invitada.
    const escritura = tx.calls.find((c) => c.sql.includes("UPDATE collaboration_invitation"))!;
    expect(escritura.params[3]).toBe("invitada");
  });

  it("la invitada se busca por la organización del CONTEXTO, nunca por algo del cliente", async () => {
    const tx = fakeTx(comoInvitada(recibida));
    await responderInvitacion(tx, invitada, INVITACION, "rechazada");
    const lectura = tx.calls.find((c) => c.sql.includes("FROM collaboration_invitation i"))!;
    expect(lectura.sql).toContain("i.invited_organization_id = $2");
    expect(lectura.params).toEqual([INVITACION, ORG_INVITADA]);
    // Y el evento cae en la bitácora de quien responde: la invitada.
    const evento = tx.calls.find((c) => c.sql.includes("INSERT INTO audit_event"))!;
    expect(evento.params[0]).toBe(ORG_INVITADA);
    expect(evento.params).not.toContain(ORG_QUE_INVITA);
  });

  it("ni propia ni recibida: el mismo 404, y sin escribir nada", async () => {
    const tx = fakeTx(comoInvitada(null));
    await expect(responderInvitacion(tx, invitada, INVITACION, "aceptada")).rejects.toMatchObject({
      code: "VT_NOT_FOUND",
      message: "Esa invitación no existe o no está disponible.",
    });
    expect(tx.calls.some((c) => c.sql.includes("UPDATE collaboration_invitation"))).toBe(false);
    expect(tx.calls.some((c) => c.sql.includes("INSERT INTO audit_event"))).toBe(false);
  });

  it("una recibida ya respondida, o de un desafío que se cerró, es 409 y dice cuál de las dos", async () => {
    const yaRespondida = fakeTx(comoInvitada({ ...recibida, status: "aceptada" }));
    await expect(responderInvitacion(yaRespondida, invitada, INVITACION, "rechazada")).rejects.toMatchObject({
      code: "VT_CONFLICT",
      message: expect.stringMatching(/ya no está pendiente/),
    });
    // Un desafío cerrado ya no se lee: el LEFT JOIN trae el estado en nulo.
    const cerrado = fakeTx(comoInvitada({ ...recibida, challenge_status: null }));
    await expect(responderInvitacion(cerrado, invitada, INVITACION, "aceptada")).rejects.toMatchObject({
      code: "VT_CONFLICT",
      message: expect.stringMatching(/ya no está abierto/),
    });
    for (const tx of [yaRespondida, cerrado]) {
      expect(tx.calls.some((c) => c.sql.includes("UPDATE collaboration_invitation"))).toBe(false);
    }
  });

  it("si la base no deja escribir (cero filas), es 409 y no un 200 vacío ni un evento", async () => {
    // Otra respuesta llegó antes, o venció entre leer y escribir: el UPDATE no
    // falla, afecta a cero filas. Cero filas no es un mensaje.
    const tx = fakeTx((sql) => {
      if (/FROM collaboration_invitation WHERE id/.test(sql)) return [];
      if (/FROM collaboration_invitation i/.test(sql)) return [recibida];
      if (/UPDATE collaboration_invitation/.test(sql)) return [];
      return [{ id: "x" }];
    });
    await expect(responderInvitacion(tx, invitada, INVITACION, "aceptada")).rejects.toMatchObject({
      code: "VT_CONFLICT",
    });
    expect(tx.calls.some((c) => c.sql.includes("INSERT INTO audit_event"))).toBe(false);
  });

  it("lo que rechaza el disparador de la 0089 sale traducido, sin el nombre de la restricción", async () => {
    const tx = fakeTx((sql) => {
      if (/FROM collaboration_invitation WHERE id/.test(sql)) return [];
      if (/FROM collaboration_invitation i/.test(sql)) return [recibida];
      if (/UPDATE collaboration_invitation/.test(sql)) {
        throw Object.assign(new Error("new row violates…"), {
          code: "23514",
          constraint: "collaboration_invitation_desafio_abierto",
        });
      }
      return [{ id: "x" }];
    });
    const error = await responderInvitacion(tx, invitada, INVITACION, "aceptada").catch((e) => e);
    expect(error).toMatchObject({ code: "VT_CONFLICT" });
    expect(String(error.message)).not.toContain("collaboration_invitation_");
    expect(String(error.message)).toMatch(/ya no está abierto/);
  });

  /*
   * ─────────────── QUIÉN RESPONDIÓ QUEDA EN LA FILA (P8, concilio del 13-10-2026)
   *
   * Dos organizaciones pueden dejar una respuesta en la misma invitación, y la
   * fila no decía cuál. Aquí se fija lo que escribe el servicio: de qué LADO y
   * qué PERSONA, y de dónde sale cada cosa. Que la base lo COMPRUEBE contra
   * quien escribe —que nadie firme por otro— se mide con PostgreSQL, en
   * `db/tests/m04-la-invitada-lee-y-responde.sql` (INV-12k…n, INV-20) y en
   * `m04-la-invitada-lee-y-responde-http.test.ts`.
   */
  const MARIA = "00000000-0000-4000-8000-000000000031";
  const conPersona = (c: RequestContext): RequestContext => ({ ...c, identityId: MARIA });

  /** Un doble que devuelve lo que el UPDATE escribe, como hace `RETURNING *`. */
  const txQueDevuelveLoEscrito = (leida: Record<string, unknown>, propia: boolean) => {
    const calls: Call[] = [];
    return {
      calls,
      query(sql: string, params: unknown[] = []) {
        calls.push({ sql, params });
        if (/UPDATE collaboration_invitation/.test(sql)) {
          return Promise.resolve([{ ...leida, status: params[1], responded_side: params[3], responded_by: params[4] }]);
        }
        if (/FROM collaboration_invitation WHERE id/.test(sql)) return Promise.resolve(propia ? [leida] : []);
        if (/FROM collaboration_invitation i/.test(sql)) return Promise.resolve(propia ? [] : [leida]);
        return Promise.resolve([{ id: "x" }]);
      },
    };
  };
  const detalleDelEvento = (tx: { calls: Call[] }) => {
    const evento = tx.calls.find((c) => c.sql.includes("INSERT INTO audit_event"))!;
    return JSON.parse(String(evento.params.find((p) => typeof p === "string" && p.startsWith("{"))));
  };

  /*
   * H1 del CONTRA de #352. Hasta ese día esta prueba fijaba «quien_invita». Se
   * invierte porque el dato verdadero es el otro: quien responde aquí es la
   * organización INVITADA (que además figura como dueña de la fila), y responde
   * en la plataforma. Con «quien_invita» las pantallas decían que la invitada
   * no la había respondido.
   */
  it("quien se invitó a sí misma responde COMO INVITADA: escribe «invitada» y la persona de la sesión, y el evento dice invited (P8; H1 de #352)", async () => {
    const tx = txQueDevuelveLoEscrito(INVITACION_A_SI_MISMA, true);
    const fila = await responderInvitacion(tx, conPersona(ctx), "inv-1", "aceptada", "Dijeron que sí.");

    const upd = tx.calls.find((c) => c.sql.includes("UPDATE collaboration_invitation"))!;
    expect(upd.sql).toContain("responded_side = $4");
    expect(upd.sql).toContain("responded_by = $5");
    expect(upd.params).toEqual(["inv-1", "aceptada", "Dijeron que sí.", "invitada", MARIA]);
    expect(fila.responded_side).toBe("invitada");
    expect(detalleDelEvento(tx).respondedBy).toBe("invited");
  });

  it("la INVITADA responde: escribe «invitada» y la persona de la sesión, y el evento dice invited (P8)", async () => {
    const tx = txQueDevuelveLoEscrito(recibida, false);
    const fila = await responderInvitacion(tx, conPersona(invitada), INVITACION, "rechazada");

    const upd = tx.calls.find((c) => c.sql.includes("UPDATE collaboration_invitation"))!;
    expect(upd.params).toEqual([INVITACION, "rechazada", null, "invitada", MARIA]);
    expect(fila.responded_side).toBe("invitada");
    expect(detalleDelEvento(tx)).toEqual({
      subjectId: DESAFIO_SELLADO,
      disposition: "rechazada",
      capabilityId: CAPACIDAD_SELLADA,
      respondedBy: "invited",
    });
  });

  it("la persona se fija en la transacción ANTES de escribir y se retira después, en los dos caminos (P8)", async () => {
    // La base contrasta `responded_by` con `vt.identity_id`: sin fijarla, no
    // deja responder. Y se retira al terminar, como los alcances: con ella
    // puesta la base abre además a esa persona sus membresías en otras
    // organizaciones (0075), y lo que venga después no tiene por qué heredarlo.
    for (const [nombre, tx, contexto, id] of [
      ["quien se invitó a sí misma", txQueDevuelveLoEscrito(INVITACION_A_SI_MISMA, true), conPersona(ctx), "inv-1"],
      ["la invitada", txQueDevuelveLoEscrito(recibida, false), conPersona(invitada), INVITACION],
    ] as const) {
      await responderInvitacion(tx, contexto, id, "aceptada");
      const marcas = tx.calls
        .map((c, i) => ({ i, c }))
        .filter(({ c }) => c.sql.includes("vt.identity_id"));
      expect(marcas.map(({ c }) => c.params[0] ?? "retirada"), nombre).toEqual([MARIA, "retirada"]);
      const escritura = tx.calls.findIndex((c) => c.sql.includes("UPDATE collaboration_invitation"));
      expect(marcas[0]!.i, nombre).toBeLessThan(escritura);
      expect(marcas[1]!.i, nombre).toBeGreaterThan(escritura);
      expect(marcas[1]!.c.sql, nombre).toContain("set_config('vt.identity_id', ''");
    }
  });

  it("sin una persona en la sesión no se manda un texto cualquiera a la base, y lo que ella rechaza sale como 401 con qué hacer (P8)", async () => {
    // `identityId` no es un uuid (el `ctx` de este archivo trae «id-maria»):
    // se escribe NULL y se fija la identidad vacía, en vez de un texto que
    // PostgreSQL no puede convertir (22P02 → 500). La base rechaza la respuesta
    // por su restricción, y esa restricción tiene frase.
    for (const [nombre, leida, contexto, id, propia] of [
      ["quien se invitó a sí misma", INVITACION_A_SI_MISMA, ctx, "inv-1", true],
      ["la invitada", recibida, invitada, INVITACION, false],
    ] as const) {
      const calls: Call[] = [];
      const tx = {
        calls,
        query(sql: string, params: unknown[] = []) {
          calls.push({ sql, params });
          if (/UPDATE collaboration_invitation/.test(sql)) {
            return Promise.reject(
              Object.assign(new Error("La respuesta a una invitación la registra la persona de la sesión…"), {
                code: "23514",
                constraint: "collaboration_invitation_responde_la_persona_de_la_sesion",
              }),
            );
          }
          if (/FROM collaboration_invitation WHERE id/.test(sql)) return Promise.resolve(propia ? [leida] : []);
          if (/FROM collaboration_invitation i/.test(sql)) return Promise.resolve(propia ? [] : [leida]);
          return Promise.resolve([{ id: "x" }]);
        },
      };
      const error = await responderInvitacion(tx, contexto, id, "aceptada").catch((e) => e);
      expect(error, nombre).toMatchObject({ code: "VT_AUTH_REQUIRED" });
      expect(String(error.message), nombre).toMatch(/no identifica a una persona/);
      expect(String(error.message), nombre).toMatch(/Vuelve a iniciar sesión/);
      expect(String(error.message), nombre).not.toContain("collaboration_invitation_");

      const identidad = calls.find((c) => c.sql.includes("vt.identity_id"))!;
      expect(identidad.params, nombre).toEqual([""]);
      const upd = calls.find((c) => c.sql.includes("UPDATE collaboration_invitation"))!;
      expect(upd.params[4], nombre).toBeNull();
      expect(calls.some((c) => c.sql.includes("INSERT INTO audit_event")), nombre).toBe(false);
    }
  });

  it("una respuesta con otra hora que la de su transacción sale como 409 con qué hacer, por los dos lados (0094, #360)", async () => {
    // Hoy no se alcanza por el API (los dos UPDATE escriben `now()`): se provoca
    // aquí la restricción exacta de la 0094, 23514 con su nombre, y se pasa lo
    // que lanza el servicio por el filtro global para leer el estado HTTP.
    for (const [nombre, leida, contexto, id, propia] of [
      ["quien se invitó a sí misma", INVITACION_A_SI_MISMA, conPersona(ctx), "inv-1", true],
      ["la invitada", recibida, conPersona(invitada), INVITACION, false],
    ] as const) {
      const calls: Call[] = [];
      const tx = {
        calls,
        query(sql: string, params: unknown[] = []) {
          calls.push({ sql, params });
          if (/UPDATE collaboration_invitation/.test(sql)) {
            return Promise.reject(
              Object.assign(new Error("La respuesta a una invitación lleva la hora en que se da."), {
                code: "23514",
                constraint: "collaboration_invitation_respuesta_con_su_hora",
              }),
            );
          }
          if (/FROM collaboration_invitation WHERE id/.test(sql)) return Promise.resolve(propia ? [leida] : []);
          if (/FROM collaboration_invitation i/.test(sql)) return Promise.resolve(propia ? [] : [leida]);
          return Promise.resolve([{ id: "x" }]);
        },
      };
      const error = await responderInvitacion(tx, contexto, id, "aceptada").catch((e) => e);
      expect(error, nombre).toMatchObject({ code: "VT_CONFLICT" });
      expect(String(error.message), nombre).toMatch(/fallo de la plataforma/);
      expect(String(error.message), nombre).toMatch(/reintentar no lo arregla/);
      expect(String(error.message), nombre).not.toContain("collaboration_invitation_");
      expect(calls.some((c) => c.sql.includes("INSERT INTO audit_event")), nombre).toBe(false);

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
          getRequest: () => ({ correlationId: "corr-360", route: { path: "/api/v1/collaboration-invitations/:id/actions/respond" }, method: "POST" }),
        }),
      };
      new GlobalExceptionFilter().catch(error, anfitrion);
      expect(estado, nombre).toBe(409);
      expect(enviado?.error?.code, nombre).toBe("VT_CONFLICT");
      expect(enviado?.error?.message, nombre).toBe(error.message);
      expect(String(enviado?.error?.message), nombre).not.toContain("collaboration_invitation_");
    }
  });

  it("una 23514 con OTRA restricción sigue saliendo tal cual: no se traduce cualquier excepción (#360; prueba rescatada del PR #362)", async () => {
    // Mutación de control: si la traducción se volviera genérica (cualquier
    // 23514 → 409), esta prueba se pone roja.
    const tx = {
      calls: [] as Call[],
      query(sql: string) {
        if (/UPDATE collaboration_invitation/.test(sql)) {
          return Promise.reject(Object.assign(new Error("otra"), { code: "23514", constraint: "otra_restriccion" }));
        }
        if (/FROM collaboration_invitation i/.test(sql)) return Promise.resolve([recibida]);
        return Promise.resolve([{ id: "x" }]);
      },
    };
    const error = await responderInvitacion(tx, conPersona(invitada), INVITACION, "aceptada").catch((e) => e);
    expect(error).not.toMatchObject({ code: "VT_CONFLICT" });
    expect(error.constraint).toBe("otra_restriccion");
  });

  it("lo que la invitada lee de su invitación trae el lado y NO la persona (P8)", async () => {
    const tx = fakeTx((sql) => {
      if (/FROM challenge c/.test(sql)) return [{ id: DESAFIO_SELLADO, organization_id: ORG_QUE_INVITA }];
      if (/FROM collaboration_invitation i/.test(sql)) return [{ ...recibida, challenge_id: DESAFIO_SELLADO }];
      return [{ id: "x" }];
    });
    await leerDesafioComoInvitada(tx, invitada, DESAFIO_SELLADO);
    const lectura = tx.calls.find((c) => /FROM collaboration_invitation i/.test(c.sql))!;
    expect(lectura.sql).toContain("i.responded_side");
    expect(lectura.sql, "la persona ni se trae").not.toContain("responded_by");
    expect(lectura.sql, "ni la fila entera").not.toMatch(/SELECT\s+i\.\*/);
  });

  it("leer un desafío como invitada aparta los propios y no consulta candidatos", async () => {
    const tx = fakeTx((sql) => {
      if (/FROM challenge c/.test(sql)) return [{ id: DESAFIO_SELLADO, organization_id: ORG_QUE_INVITA }];
      if (/FROM collaboration_invitation i/.test(sql)) return [{ ...recibida, challenge_id: DESAFIO_SELLADO }];
      return [{ id: "x" }];
    });
    const leido = await leerDesafioComoInvitada(tx, invitada, DESAFIO_SELLADO);
    expect(leido?.invitaciones).toHaveLength(1);
    expect(alcances(tx).map((m) => m.valor)).toEqual(["invitacion", "retirado"]);
    const lectura = tx.calls.find((c) => /FROM challenge c/.test(c.sql))!;
    expect(lectura.sql).toContain("c.organization_id <> $2");
    expect(tx.calls.some((c) => /match_candidate/.test(c.sql)), "la invitada no lee candidatos").toBe(false);
  });

  it("un id mal escrito, o un contexto sin organización, no llega a la base", async () => {
    const tx = fakeTx(() => [{ id: "x" }]);
    expect(await leerDesafioComoInvitada(tx, invitada, "no-es-un-uuid")).toBeNull();
    expect(await leerDesafioComoInvitada(tx, { ...invitada, organizationId: "" }, DESAFIO_SELLADO)).toBeNull();
    expect(await pendientes(tx, { ...invitada, organizationId: "" })).toEqual([]);
    expect(tx.calls).toHaveLength(0);
  });

  it("el pendiente de la bandeja es la invitación, lleva su plazo y enlaza al desafío", async () => {
    // El día del plazo lo trae YA CALCULADO la base (`plazo_dia`): ver la prueba
    // siguiente. Aquí no viaja ningún instante que este proceso pueda convertir.
    const tx = fakeTx((sql) =>
      /FROM collaboration_invitation i/.test(sql)
        ? [{ id: INVITACION, plazo_dia: "2026-10-22", challenge_id: DESAFIO_SELLADO, title: "Frío en poscosecha", organization_name: "Agrícola Las Vegas Ltda." }]
        : [{ id: "x" }],
    );
    const items = await pendientes(tx, invitada);
    expect(items).toEqual([
      {
        tipo: "collaboration_invitation",
        id: INVITACION,
        titulo: "Frío en poscosecha",
        estado: "enviada",
        siguienteAccion: expect.stringMatching(/Responder la invitación de Agrícola Las Vegas Ltda\./),
        plazo: "2026-10-22",
        organizacion: "Agrícola Las Vegas Ltda.",
        desafioId: DESAFIO_SELLADO,
      },
    ]);
    const consulta = tx.calls.find((c) => /FROM collaboration_invitation i/.test(c.sql))!;
    // Pendiente = enviada y en plazo; el reloj es el de la base.
    expect(consulta.sql).toContain("i.status = 'enviada'");
    expect(consulta.sql).toContain("i.expires_at > now()");
    expect(alcances(tx).map((m) => m.valor)).toEqual(["invitacion", "retirado"]);
  });

  it("#371 (H6): la invitación a sí misma también es un pendiente, con un texto que no se nombra a sí misma; y sólo con el desafío publicado", async () => {
    const tx = fakeTx((sql) =>
      /FROM collaboration_invitation i/.test(sql)
        ? [{ id: INVITACION, plazo_dia: "2026-10-22", challenge_id: DESAFIO_SELLADO, title: "Frío en poscosecha", organization_name: "Agrícola Las Vegas Ltda.", a_si_misma: true }]
        : [{ id: "x" }],
    );
    const [item] = await pendientes(tx, invitada);
    expect(item!.siguienteAccion).toMatch(/de tu propia organización/);
    expect(item!.siguienteAccion).not.toContain("Agrícola Las Vegas");
    // Ni la pantalla dice «Te invita <ella misma>»: el contrato pide null si es propio.
    expect(item!.organizacion).toBeNull();
    const consulta = tx.calls.find((c) => /FROM collaboration_invitation i/.test(c.sql))!;
    // Hasta #371 la consulta excluía a la dueña del desafío y la autoinvitación
    // no salía nunca. Quien invita a OTRA sigue fuera por `invited_organization_id`.
    expect(consulta.sql).not.toContain("i.organization_id <> $1");
    expect(consulta.sql).toContain("i.invited_organization_id = $1");
    // Responder exige el desafío publicado (409); la bandeja, lo mismo.
    expect(consulta.sql).toContain("c.status = 'published'");
  });

  it("el plazo de una invitación es el DÍA DE CHILE en que vence, y lo calcula la base: no el huso de este proceso", async () => {
    /*
     * `expires_at` es un INSTANTE, no un día. Hasta el 13-10-2026 el plazo de la
     * bandeja salía de `comoDia(expires_at)`, que lee las partes LOCALES del
     * proceso —está hecha para columnas `date`—. El servidor de producción corre
     * en UTC: una invitación que vence a las 22:30 de Chile salía en la bandeja
     * con el día SIGUIENTE, y la ficha —que pinta el instante— con el de Chile.
     *
     * En una máquina con el huso de Chile ese defecto no se ve, y por eso esta
     * prueba no depende del huso: la base entrega el día ya calculado, y aquí se
     * comprueba que el servicio lo pide en la zona del negocio y que devuelve
     * ESE día, sin que viaje ningún instante que convertir.
     */
    const tx = fakeTx((sql) =>
      /FROM collaboration_invitation i/.test(sql)
        ? [{ id: INVITACION, plazo_dia: "2026-06-14", challenge_id: DESAFIO_SELLADO, title: "Frío en poscosecha", organization_name: "Agrícola Las Vegas Ltda." }]
        : [{ id: "x" }],
    );
    const [item] = await pendientes(tx, invitada);
    expect(item!.plazo).toBe("2026-06-14");

    const consulta = tx.calls.find((c) => /FROM collaboration_invitation i/.test(c.sql))!;
    // La zona es la del negocio, la misma constante que usan los convenios, y
    // la conversión la hace PostgreSQL sobre la columna.
    expect(consulta.sql).toContain("(i.expires_at) AT TIME ZONE 'America/Santiago'");
    expect(consulta.sql).toContain("AS plazo_dia");
    // Y no se le pide a la base el instante suelto: no hay nada que este proceso
    // pueda volver a convertir con su propio huso.
    expect(consulta.sql).not.toMatch(/SELECT[^;]*\bi\.expires_at\s*,/);
  });

  it("el contador de la dueña usa la regla de vigencia de la BASE y corre sin alcance", async () => {
    const tx = fakeTx((sql) =>
      /FROM collaboration_invitation i/.test(sql) ? [{ challenge_id: DESAFIO_SELLADO, n: 2 }] : [{ id: "x" }],
    );
    const porDesafio = await contarOrganizacionesInvitadas(tx, invitada, [DESAFIO_SELLADO, "no-es-un-uuid"]);
    expect(porDesafio.get(DESAFIO_SELLADO)).toBe(2);
    const consulta = tx.calls.find((c) => /FROM collaboration_invitation i/.test(c.sql))!;
    expect(consulta.sql).toContain("vt_invitacion_vigente(i.status, i.expires_at)");
    expect(consulta.sql).toContain("c.status = 'published'");
    expect(consulta.params[0], "el id mal escrito no viaja").toEqual([DESAFIO_SELLADO]);
    expect(alcances(tx)).toEqual([]);
  });
});

describe("quien gestiona el matching (0095, #351)", () => {
  const ORG_OPERADOR = "00000000-0000-4000-8000-000000000002";
  const ORG_EMPRESA = "00000000-0000-4000-8000-000000000004";
  const PERSONA = "00000000-0000-4000-8000-000000000031";
  const DESAFIO = "09510000-0000-4000-8000-000000000d01";
  const CANDIDATO = "09510000-0000-4000-8000-000000000c01";
  const operador: RequestContext = {
    ...ctx,
    identityId: PERSONA,
    organizationId: ORG_OPERADOR,
    organizationKind: "operador",
    role: "gestor_regional",
  };

  /**
   * Una base de mentira que contesta como la de verdad según el ALCANCE que la
   * transacción tenga declarado: sin alcance el desafío y el candidato de la
   * empresa no existen para el operador; con `matching`, sí.
   */
  const baseConAlcance = (opciones: { desafioPropio?: boolean; estado?: string } = {}) => {
    let alcance = "";
    const calls: Call[] = [];
    const desafioDeLaEmpresa = {
      id: DESAFIO,
      organization_id: opciones.desafioPropio ? ORG_OPERADOR : ORG_EMPRESA,
      title: "Frío en poscosecha",
      matchable: true,
    };
    const candidato = {
      id: CANDIDATO,
      organization_id: ORG_EMPRESA,
      challenge_id: DESAFIO,
      capability_id: "cap-1",
      status: opciones.estado ?? "en_shortlist",
    };
    const tx = {
      calls,
      query(sql: string, params: unknown[] = []) {
        calls.push({ sql, params });
        const fijado = /set_config\('vt\.alcance', '([a-z]*)'/.exec(sql);
        if (fijado) alcance = fijado[1]!;
        const ve = opciones.desafioPropio || alcance === "matching";
        if (/FROM challenge/.test(sql)) return Promise.resolve(ve ? [desafioDeLaEmpresa] : []);
        if (/FROM match_candidate WHERE id/.test(sql)) return Promise.resolve(alcance === "matching" ? [candidato] : []);
        if (/FROM match_candidate/.test(sql)) return Promise.resolve([]);
        if (/FROM capability/.test(sql)) return Promise.resolve([capacidad]);
        if (/FROM collaboration_invitation/.test(sql)) return Promise.resolve([]);
        if (/INSERT INTO match_candidate|INSERT INTO collaboration_invitation|UPDATE match_candidate/.test(sql)) {
          return Promise.resolve([{ ...candidato, organization_id: params[0] }]);
        }
        return Promise.resolve([{ id: "x" }]);
      },
    };
    return tx;
  };
  const alcancesDe = (tx: { calls: Call[] }) =>
    tx.calls
      .filter((c) => c.sql.includes("vt.alcance"))
      .map((c) => (/'matching'/.test(c.sql) ? "matching" : /set_config\('vt\.alcance', ''/.test(c.sql) ? "retirado" : "otro"));

  it("el operador, sobre el desafío AJENO, declara el alcance de matching con la persona de la sesión, y lo retira", async () => {
    const tx = baseConAlcance();
    await proponerCandidato(tx, operador, DESAFIO, "cap-1", { origin: "manual", rationale: FUNDAMENTO });
    expect(alcancesDe(tx)).toEqual(["matching", "retirado"]);
    const declaracion = tx.calls.find((c) => /'matching'/.test(c.sql))!;
    expect(declaracion.sql).toContain("vt.identity_id");
    expect(declaracion.params).toEqual([PERSONA]);
  });

  it("lo que propone el operador es de la DUEÑA del desafío, leída de la base; el evento va a la bitácora del operador y nombra a la dueña", async () => {
    const tx = baseConAlcance();
    await proponerCandidato(tx, operador, DESAFIO, "cap-1", { origin: "manual", rationale: FUNDAMENTO });
    const insert = tx.calls.find((c) => c.sql.includes("INSERT INTO match_candidate"))!;
    expect(insert.params[0]).toBe(ORG_EMPRESA);
    expect(insert.params[6], "quien propone es la persona de la sesión").toBe(PERSONA);
    const evento = tx.calls.find((c) => c.sql.includes("INSERT INTO audit_event"))!;
    expect(evento.params[0], "la bitácora es la de quien actuó").toBe(ORG_OPERADOR);
    expect(JSON.parse(String(evento.params[6]))).toMatchObject({ organizationId: ORG_EMPRESA });
  });

  it("el operador, sobre un desafío PROPIO, va por el camino de siempre: sin alcance", async () => {
    const tx = baseConAlcance({ desafioPropio: true });
    await proponerCandidato(tx, operador, DESAFIO, "cap-1", { origin: "manual", rationale: FUNDAMENTO });
    expect(alcancesDe(tx)).toEqual([]);
    const evento = tx.calls.find((c) => c.sql.includes("INSERT INTO audit_event"))!;
    expect(JSON.parse(String(evento.params[6]))).not.toHaveProperty("organizationId");
  });

  it("quien NO es operador nunca declara el alcance de matching: lo ajeno es 404", async () => {
    for (const kind of ["empresa", "universidad", undefined]) {
      const tx = baseConAlcance();
      const otro: RequestContext = { ...operador, organizationKind: kind };
      await expect(listarCandidatosDe(tx, otro)).rejects.toMatchObject({ code: "VT_NOT_FOUND" });
      expect(alcancesDe(tx), String(kind)).toEqual([]);
    }
  });

  it("el operador sobre un candidato ajeno: lista corta con su sello, invitación a nombre de la dueña", async () => {
    const tx = baseConAlcance({ estado: "propuesto" });
    await ponerEnShortlist(tx, operador, CANDIDATO);
    expect(alcancesDe(tx)).toEqual(["matching", "retirado"]);
    const update = tx.calls.find((c) => c.sql.includes("UPDATE match_candidate"))!;
    expect(update.params, "el sello de la lista corta es la persona de la sesión").toEqual([CANDIDATO, PERSONA]);

    const tx2 = baseConAlcance();
    await invitar(tx2, operador, CANDIDATO, {});
    const insert = tx2.calls.find((c) => c.sql.includes("INSERT INTO collaboration_invitation"))!;
    expect(insert.params[0]).toBe(ORG_EMPRESA);
    expect(insert.params[3]).toBe(PERSONA);
    expect(alcancesDe(tx2)).toEqual(["matching", "retirado"]);
  });

  it("si tampoco por el alcance aparece, es el MISMO 404 que lo que no existe", async () => {
    const vacia = fakeTx(() => []);
    await expect(ponerEnShortlist(vacia, operador, CANDIDATO)).rejects.toMatchObject({
      code: "VT_NOT_FOUND",
      message: "Ese candidato no existe o no está disponible.",
    });
  });

  /** Una base que deja leer como `baseConAlcance` y rechaza la escritura con ESA restricción. */
  const rechazaCon = (restriccion: string, escritura: RegExp, estado = "en_shortlist") => {
    const tx = baseConAlcance({ estado });
    const query = tx.query.bind(tx);
    tx.query = (sql: string, params: unknown[] = []) =>
      escritura.test(sql)
        ? Promise.reject(Object.assign(new Error("rechazada"), { code: "23514", constraint: restriccion }))
        : query(sql, params);
    return tx;
  };

  it("H2: la capacidad que la dueña no lee sale como 409 con qué hacer, sin nombres internos, al proponer y al invitar", async () => {
    for (const [restriccion, accion] of [
      [
        "match_candidate_capacidad_que_la_duena_no_lee",
        (tx: ReturnType<typeof baseConAlcance>) =>
          proponerCandidato(tx, operador, DESAFIO, "cap-1", { origin: "manual", rationale: FUNDAMENTO }),
      ],
      [
        "collaboration_invitation_capacidad_que_la_duena_no_lee",
        (tx: ReturnType<typeof baseConAlcance>) => invitar(tx, operador, CANDIDATO, {}),
      ],
    ] as const) {
      const tx = rechazaCon(restriccion, /INSERT INTO (match_candidate|collaboration_invitation)/);
      const error = await accion(tx).catch((e: unknown) => e as { code: string; message: string });
      expect(error, restriccion).toMatchObject({ code: "VT_CONFLICT" });
      expect(error.message, restriccion).toContain("no está compartida con la organización dueña del desafío");
      expect(error.message, restriccion).not.toMatch(/_/);
    }
  });

  it("H3: si la base rechaza una hora que no es la de la transacción, es 409 y dice que no se guardó nada", async () => {
    const casos = [
      ["match_candidate_con_su_hora", /INSERT INTO match_candidate/, "propuesto",
        (tx: ReturnType<typeof baseConAlcance>) =>
          proponerCandidato(tx, operador, DESAFIO, "cap-1", { origin: "manual", rationale: FUNDAMENTO })],
      ["match_candidate_con_su_hora", /UPDATE match_candidate/, "propuesto",
        (tx: ReturnType<typeof baseConAlcance>) => ponerEnShortlist(tx, operador, CANDIDATO)],
      ["match_candidate_con_su_hora", /UPDATE match_candidate/, "propuesto",
        (tx: ReturnType<typeof baseConAlcance>) => descartarCandidato(tx, operador, CANDIDATO, "No calza con el alcance.")],
      ["collaboration_invitation_envio_con_su_hora", /INSERT INTO collaboration_invitation/, "en_shortlist",
        (tx: ReturnType<typeof baseConAlcance>) => invitar(tx, operador, CANDIDATO, {})],
    ] as const;
    for (const [restriccion, escritura, estado, accion] of casos) {
      const error = await accion(rechazaCon(restriccion, escritura, estado)).catch(
        (e: unknown) => e as { code: string; message: string },
      );
      expect(error, restriccion).toMatchObject({ code: "VT_CONFLICT" });
      expect(error.message).toContain("No se guardó nada");
      expect(error.message).not.toMatch(/_/);
    }
  });

  /** `listarCandidatos` no se importa arriba: se trae aquí para no tocar la cabecera. */
  const listarCandidatosDe = async (tx: { query: (s: string, p?: unknown[]) => Promise<unknown> }, c: RequestContext) =>
    (await import("./match.service")).listarCandidatos(tx, c, DESAFIO);
});

/*
 * #353 (0100). LA BASE NO LO DEJÓ. Por las rutas no se llega —el guard responde
 * 403 a la empresa en `match.manage`—, pero si el guard fallara la base niega
 * igual: un INSERT con 42501 (RLS) y un UPDATE con cero filas. El servicio lo
 * dice con la frase del guard, y NO deja en la bitácora un acto que no ocurrió.
 */
describe("el corte en la base, traducido (#353, 0100)", () => {
  const empresa: RequestContext = {
    ...ctx,
    role: "representante_empresarial",
    organizationKind: "empresa",
  };
  const propio = { id: "cand-1", organization_id: "org-A", challenge_id: "ch-1", status: "propuesto" };
  const rlsRechaza = () => {
    const e = new Error("new row violates row-level security policy for table \"match_candidate\"");
    (e as unknown as { code: string }).code = "42501";
    throw e;
  };
  const sinEvento = (tx: ReturnType<typeof fakeTx>) =>
    expect(tx.calls.some((c) => c.sql.includes("INSERT INTO audit_event"))).toBe(false);

  it("proponer: RLS rechaza el INSERT de la dueña que no es operador → 403 con la frase del guard, sin evento", async () => {
    const tx = {
      calls: [] as Call[],
      query(sql: string, params: unknown[] = []) {
        this.calls.push({ sql, params });
        if (/INSERT INTO match_candidate/.test(sql)) return Promise.resolve().then(rlsRechaza);
        return Promise.resolve(base()(sql));
      },
    };
    await expect(
      proponerCandidato(tx, empresa, "ch-1", "cap-1", { origin: "manual", rationale: FUNDAMENTO }),
    ).rejects.toMatchObject({ code: "VT_AUTH_FORBIDDEN", message: expect.stringMatching(/Secretaría Técnica/) });
    sinEvento(tx as unknown as ReturnType<typeof fakeTx>);
  });

  it("lista corta y descarte: cero filas en el camino de la dueña → 403, y ningún evento", async () => {
    for (const accion of [
      (tx: ReturnType<typeof fakeTx>) => ponerEnShortlist(tx, empresa, "cand-1"),
      (tx: ReturnType<typeof fakeTx>) => descartarCandidato(tx, empresa, "cand-1", "No calza con el alcance del desafío."),
    ]) {
      const tx = fakeTx(base((sql) => {
        if (/FROM match_candidate WHERE id/.test(sql)) return [propio];
        if (/UPDATE match_candidate/.test(sql)) return [];
        return null;
      }));
      await expect(accion(tx)).rejects.toMatchObject({ code: "VT_AUTH_FORBIDDEN" });
      sinEvento(tx);
    }
  });

  it("invitar: RLS rechaza el INSERT de la dueña → 403, sin evento", async () => {
    const tx = {
      calls: [] as Call[],
      query(sql: string, params: unknown[] = []) {
        this.calls.push({ sql, params });
        if (/INSERT INTO collaboration_invitation/.test(sql)) return Promise.resolve().then(rlsRechaza);
        if (/FROM match_candidate WHERE id/.test(sql)) return Promise.resolve([{ ...propio, status: "en_shortlist", capability_id: "cap-1" }]);
        return Promise.resolve(base()(sql));
      },
    };
    await expect(invitar(tx, empresa, "cand-1", {})).rejects.toMatchObject({ code: "VT_AUTH_FORBIDDEN" });
    sinEvento(tx as unknown as ReturnType<typeof fakeTx>);
  });
});
