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
import {
  proponerCandidato,
  buscarCompatibles,
  ponerEnShortlist,
  descartarCandidato,
  invitar,
  responderInvitacion,
  caducarVencidas,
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
    const tx = fakeTx(base((sql) =>
      /FROM collaboration_invitation/.test(sql)
        ? [{ id: "inv-1", organization_id: "org-A", status: "enviada" }]
        : null,
    ));
    await responderInvitacion(tx, ctx, "inv-1", "aceptada");
    const upd = tx.calls.find((c) => c.sql.includes("UPDATE collaboration_invitation"))!;
    expect(upd.sql).toContain("responded_at");
    expect(upd.params).toContain("aceptada");
  });

  it("una invitación ya respondida no se responde otra vez", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM collaboration_invitation/.test(sql)
        ? [{ id: "inv-1", organization_id: "org-A", status: "aceptada" }]
        : null,
    ));
    await expect(responderInvitacion(tx, ctx, "inv-1", "rechazada")).rejects.toMatchObject({
      code: "VT_CONFLICT",
    });
  });

  it("una invitación vencida no se puede aceptar tarde", async () => {
    // Aceptar una invitación caducada es lo mismo que no tener plazo. El estado
    // se decide comparando con `now()` en la base y no con el reloj del proceso.
    const tx = fakeTx(base((sql) =>
      /FROM collaboration_invitation/.test(sql)
        ? [{ id: "inv-1", organization_id: "org-A", status: "enviada", vencida: true }]
        : null,
    ));
    await expect(responderInvitacion(tx, ctx, "inv-1", "aceptada")).rejects.toMatchObject({
      code: "VT_CONFLICT",
    });
  });

  it("«expirada» no es una respuesta y no lleva fecha de respuesta", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM collaboration_invitation/.test(sql)
        ? [{ id: "inv-1", organization_id: "org-A", status: "enviada" }]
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
