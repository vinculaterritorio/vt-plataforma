/**
 * ACEPTACIÓN — Procesos (BPM): estados explícitos y auditables, transiciones
 * con actor/fecha/de-a-dónde/motivo, historia reconstructible de extremo a
 * extremo, colaboración interinstitucional explícita, match IA que no es
 * selección, pre-evaluación preliminar y no vinculante, cierre de proyecto que
 * no publica solo y transiciones críticas que jamás ejecuta la IA
 * (VT-BPM-001/002/004/009/MATCH-001/FUND-001/KNOW-001, VT-AI-BPM-001 · P0).
 *
 * Fuente de la obligación: definicion/ ANX-01 + ANX-02 (tests/aceptacion/
 * requisitos.json). Las aserciones se escriben contra el criterio, no contra
 * el código:
 *
 *   VT-BPM-001 · «estados explícitos y auditables»: el desafío vive en un
 *   vocabulario cerrado (draft → submitted → admissible → published → closed)
 *   que se lee en el recurso tras cada acto; una transición sin su requisito
 *   (cierre sin motivo, revisión por quien presentó) NO mueve el estado y lo
 *   dice con 4xx, no con un estado intermedio inventado.
 *
 *   VT-BPM-002 · «actor, fecha, estado anterior, estado nuevo y motivo»: cada
 *   transición queda en /audit con detail {from, to}, actor (persona y rol),
 *   performedByAi=false y occurredAt; el motivo vive en el recurso
 *   (closureReason) — la bitácora es de ids, el texto de una persona en su
 *   columna (#287). Ambos lados: sin motivo no hay cierre y no hay evento.
 *
 *   VT-BPM-004 · «historia reconstructible e2e»: un desafío con ida y vuelta
 *   (submit → antecedentes → de vuelta a draft → resubmit → admisible →
 *   publicado → cerrado) se reconstruye entero desde /audit en orden, con la
 *   secuencia de estados completa y tiempos monótonos; y otro miembro de la
 *   MISMA organización reconstruye la MISMA historia (no depende de quién
 *   pregunta dentro del ámbito).
 *
 *   VT-BPM-009 · «colaboración interinstitucional explícita»: la invitación
 *   entre organizaciones sólo la responde la organización INVITADA —quien
 *   invita (dueña o Secretaría Técnica que la gestiona) recibe 403 en su
 *   nombre— y el aceptar es un acto propio y registrado, no un efecto del
 *   envío.
 *
 *   VT-BPM-MATCH-001 · «un match o recomendación IA no constituye selección
 *   automática»: el candidato con origen ia nace «propuesto»; ni la
 *   recomendación ni la lista corta crean invitación —ésta exige acto humano—
 *   y la selección real (la respuesta de la invitada) sigue siendo humana; un
 *   humano puede además descartar al candidato de la IA.
 *
 *   VT-BPM-FUND-001 · «toda pre-evaluación es preliminar y no vinculante»:
 *   la pre-evaluación se sirve con binding:false declarado en el propio dato;
 *   su vocabulario (probable/improbable/requiere_revision) es disjunto del de
 *   los resultados oficiales —meter un resultado oficial en una pre-evaluación
 *   o una estimación en un resultado oficial es 400 que lo explica—; y el
 *   resultado oficial exige fuente publicada y fecha de comprobación.
 *
 *   VT-BPM-KNOW-001 · «cerrar un proyecto no publica automáticamente»: al
 *   cerrar un proyecto el repositorio queda EXACTAMENTE como estaba —contado
 *   antes y después—; el activo que narra el proyecto nace en borrador, lo
 *   ajeno no lo ve, y publicar es otro acto humano con razón escrita —sin ella
 *   es 400— que sí amplía visibilidad al ecosistema.
 *
 *   VT-AI-BPM-001 · «la IA no ejecuta transiciones críticas sin autorización
 *   humana»: en un flujo completo con asistencia de IA, las transiciones del
 *   desafío quedan atribuidas a personas (performedByAi=false, actor persona)
 *   y en la bitácora de la corrida NO EXISTE ningún evento de transición
 *   firmado por la IA; lo único que la IA produce son sugerencias que una
 *   persona aplica o descarta una a una.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createHash, randomUUID } from "node:crypto";
import { arrancar, type AplicacionDePrueba, type PersonaPropia } from "./arnes";

const MARCA = `bpm5x-${Date.now().toString(36)}`;

const hashSid = (sid: string) => createHash("sha256").update(sid, "utf8").digest("hex");

const iso = (d: Date) => d.toISOString().slice(0, 10);
const HOY = iso(new Date());
const EN_DIAS = (n: number) => iso(new Date(Date.now() + n * 86_400_000));

interface Envelope {
  error?: { code?: string; message?: string; correlationId?: string };
}
interface Desafio {
  id: string;
  status: string;
  visibility?: string;
  closureReason?: string | null;
}
interface Evento {
  eventType: string;
  actorKind: string;
  actorRole: string | null;
  performedByAi: boolean;
  occurredAt: string;
  detail: Record<string, unknown> | null;
}
interface Candidato {
  id: string;
  status: string;
  origin: string;
  invitationId: string | null;
}
interface Invitacion {
  id: string;
  status: string;
}
interface PreEvaluacion {
  id: string;
  origin: string;
  outcome: string;
  binding: boolean;
}
interface Postulacion {
  id: string;
  status: string;
  officialResult?: string | null;
  resultSourceUrl?: string | null;
  resultVerifiedOn?: string | null;
}
interface Activo {
  id: string;
  status: string;
  visibility: string;
  sourceType: string | null;
  sourceId: string | null;
}
interface Sugerencia {
  suggestionId: string;
  kind: string;
  text: string;
  disposition?: string | null;
}

const ESTADOS_DEL_DESAFIO = ["draft", "submitted", "admissible", "published", "closed"];

describe("Aceptación Procesos — BPM: estados, bitácora, colaboración, IA bajo control humano", () => {
  let api: AplicacionDePrueba;
  /** Empresa A: dueña de desafíos, proyectos, postulaciones y activos. */
  let empA: PersonaPropia;
  /** Segunda persona de la MISMA empresa: reconstruye la historia (VT-BPM-004). */
  let empA2: PersonaPropia;
  /** Universidad B: dueña de la capacidad y organización invitada. */
  let uniB: PersonaPropia;
  /** Secretaría Técnica (operador): admisibilidad, matching y catálogo. */
  let stC: PersonaPropia;

  let fuente = "";
  let instrumento = "";
  let convocatoria = "";

  /** Una segunda persona con el rol que el tipo de organización admite. */
  const segundaPersona = async (org: PersonaPropia, nombre: string): Promise<PersonaPropia> => {
    const persona = randomUUID();
    const identidad = randomUUID();
    const membresia = randomUUID();
    const sid = randomUUID();
    await api.migrador.sinTenant(`INSERT INTO person (id, full_name) VALUES ($1, $2)`, [persona, `${MARCA} ${nombre}`]);
    await api.migrador.sinTenant(`INSERT INTO vt_identity (id, person_id) VALUES ($1, $2)`, [identidad, persona]);
    await api.migrador.comoOrg(
      org.org,
      `INSERT INTO membership (id, vt_identity_id, organization_id, role, status) VALUES ($1, $2, $3, $4, 'active')`,
      [membresia, identidad, org.org, org.rol],
    );
    await api.acuñarSesion(sid, {
      identityId: identidad,
      displayName: `${MARCA} ${nombre}`,
      organizationId: org.org,
      membershipId: membresia,
      role: org.rol,
    });
    return { org: org.org, persona, identidad, membresia, sid, nombre, kind: org.kind, rol: org.rol };
  };

  /** Ciclo completo mínimo: crear → enviar → admitir (ST) → publicar. */
  const desafioPublicado = async (etiqueta: string): Promise<string> => {
    const creado = await api.ok<Desafio>(
      await api.enviar("/challenges", empA.sid, {
        title: `${MARCA} desafío ${etiqueta}`,
        objective: "Objetivo del desafío descrito con el detalle suficiente para evaluarlo.",
        scope: "Ámbito territorial del desafío.",
      }),
      201,
    );
    expect(ESTADOS_DEL_DESAFIO, "el estado inicial es del vocabulario cerrado").toContain(
      creado.status,
    );
    await api.ok(await api.enviar(`/challenges/${creado.id}/actions/submit`, empA.sid));
    const admitido = await api.ok<Desafio>(
      await api.enviar(`/challenges/${creado.id}/actions/review`, stC.sid, {
        outcome: "admisible",
      }),
    );
    expect(admitido.status).toBe("admissible");
    const publicado = await api.ok<Desafio>(
      await api.enviar(`/challenges/${creado.id}/actions/send-to-matching`, empA.sid),
    );
    expect(publicado.status).toBe("published");
    return creado.id;
  };

  /** Capacidad de la universidad, compartida con el ecosistema. */
  const capacidadCompartida = async (etiqueta: string): Promise<string> => {
    const capacidad = (
      await api.ok<{ id: string }>(
        await api.enviar("/capabilities", uniB.sid, {
          title: `${MARCA} capacidad ${etiqueta}`,
          subjectType: "organizacion",
          description: "Capacidad instalada de la universidad para colaborar con la industria.",
        }),
        201,
      )
    ).id;
    await api.ok(
      await api.enviar(`/capabilities/${capacidad}/visibility`, uniB.sid, { visibility: "ecosistema" }, "PATCH"),
    );
    return capacidad;
  };

  const historial = async (id: string, sid: string) =>
    api.ok<Evento[]>(await api.pedir(`/audit/challenge/${id}`, sid));

  beforeAll(async () => {
    api = await arrancar(MARCA);
    empA = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Empresa de Procesos",
      kind: "empresa",
      rol: "representante_empresarial",
      region: "Ñuble",
    });
    empA2 = await segundaPersona(empA, "Segunda voz de la empresa");
    uniB = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Universidad de Procesos",
      kind: "universidad",
      rol: "gestor_institucional",
      region: "Ñuble",
    });
    stC = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Secretaría Técnica de Procesos",
      kind: "operador",
      rol: "gestor_regional",
      region: "Ñuble",
    });

    fuente = (
      await api.ok<{ id: string }>(
        await api.enviar("/funding/sources", stC.sid, {
          name: `${MARCA} Fondo de procesos`,
          kind: "estado",
          officialUrl: "https://www.corfo.cl/procesos",
          verifiedOn: HOY,
        }),
        201,
      )
    ).id;
    instrumento = (
      await api.ok<{ id: string }>(
        await api.enviar(`/funding/sources/${fuente}/instruments`, stC.sid, {
          name: `${MARCA} Instrumento de procesos`,
          officialUrl: "https://www.corfo.cl/procesos/instrumento",
          verifiedOn: HOY,
        }),
        201,
      )
    ).id;
    convocatoria = (
      await api.ok<{ id: string }>(
        await api.enviar(`/funding/instruments/${instrumento}/calls`, stC.sid, {
          name: `${MARCA} Convocatoria de procesos`,
          closesOn: EN_DIAS(60),
          officialUrl: "https://www.corfo.cl/procesos/convocatoria",
          verifiedOn: HOY,
        }),
        201,
      )
    ).id;
  });

  afterAll(async () => {
    try {
      for (const sid of [empA.sid, empA2.sid, uniB.sid, stC.sid]) {
        await api.migrador.sinTenant(`DELETE FROM vt_session WHERE sid_hash = $1`, [hashSid(sid)]);
      }
      // Fase 1 — datos de tenant, en orden de dependencia. El catálogo de
      // financiamiento es común (sin tenant) y se retira después.
      for (const p of [empA, uniB, stC]) {
        await api.migrador.comoOrg(p.org, `DELETE FROM ai_interaction WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM ai_suggestion WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM field_origin WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM funding_prescreen_criterion WHERE prescreen_id IN (SELECT id FROM funding_prescreen WHERE organization_id = $1)`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM funding_prescreen WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM funding_application_item WHERE application_id IN (SELECT id FROM funding_application WHERE organization_id = $1)`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM funding_application WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM file_asset WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM knowledge_asset WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM deliverable WHERE project_id IN (SELECT id FROM project WHERE organization_id = $1)`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM project WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM collaboration_invitation WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM match_candidate WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM capability WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM challenge WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM need WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM audit_event WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM membership WHERE organization_id = $1`, [p.org]);
      }
      // Fase 2 — catálogo común referenciado por las postulaciones de la corrida.
      await api.migrador.sinTenant(`DELETE FROM funding_call WHERE id = $1`, [convocatoria]);
      await api.migrador.sinTenant(`DELETE FROM funding_instrument WHERE id = $1`, [instrumento]);
      await api.migrador.sinTenant(`DELETE FROM funding_source WHERE id = $1`, [fuente]);
      // Fase 3 — personas, identidades y organizaciones propias de la corrida.
      for (const p of [empA2]) {
        await api.migrador.sinTenant(`DELETE FROM vt_identity WHERE id = $1`, [p.identidad]);
        await api.migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [p.persona]);
      }
      for (const p of [empA, uniB, stC]) {
        await api.migrador.sinTenant(`DELETE FROM vt_identity WHERE id = $1`, [p.identidad]);
        await api.migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [p.persona]);
        await api.migrador.sinTenant(`DELETE FROM organization WHERE id = $1`, [p.org]);
      }
    } finally {
      await api.cerrar();
    }
  });

  it("VT-BPM-001 · los estados del proceso son explícitos y auditables: vocabulario cerrado legible tras cada acto y transición inválida que no mueve nada", async () => {
    const creado = await api.ok<Desafio>(
      await api.enviar("/challenges", empA.sid, {
        title: `${MARCA} desafío de estados`,
        objective: "Caracterizar el comportamiento del proceso en estados explícitos.",
        scope: "La organización que presenta.",
      }),
      201,
    );
    expect(creado.status, "nace en un estado explícito").toBe("draft");
    const alCrear = await api.ok<Desafio>(await api.pedir(`/challenges/${creado.id}`, empA.sid));
    expect(alCrear.status).toBe("draft");

    // Sin motivo no hay cierre: la transición crítica exige su requisito y el
    // estado se queda donde estaba —auditable porque no hay atajos—.
    const sinMotivo = await api.enviar(`/challenges/${creado.id}/actions/close`, empA.sid, {
      reason: "",
    });
    expect(sinMotivo.status, "cerrar sin motivo se rechaza").toBe(400);
    expect(
      (await api.ok<Desafio>(await api.pedir(`/challenges/${creado.id}`, empA.sid))).status,
      "el intento inválido no movió el estado",
    ).toBe("draft");

    // Quien presenta no revisa su propio desafío: la revisión es de otro actor.
    await api.ok(await api.enviar(`/challenges/${creado.id}/actions/submit`, empA.sid));
    const autorevision = await api.enviar(`/challenges/${creado.id}/actions/review`, empA.sid, {
      outcome: "admisible",
    });
    expect(autorevision.status, "quien presentó no admite su propio desafío").toBe(403);

    // Y una revisión antes del envío tampoco tiene efecto: mientras el desafío
    // no se envía, el revisor ajeno ni siquiera lo ve (404, indistinguible de
    // lo inexistente) —el grafo del proceso se respeta por ambos lados—.
    const otro = await api.ok<Desafio>(
      await api.enviar("/challenges", empA.sid, { title: `${MARCA} desafío sin enviar` }),
      201,
    );
    const revisionTemprana = await api.enviar(`/challenges/${otro.id}/actions/review`, stC.sid, {
      outcome: "admisible",
    });
    expect(revisionTemprana.status, "revisar lo no enviado: el revisor ajeno no lo ve").toBe(404);
    expect((await api.ok<Desafio>(await api.pedir(`/challenges/${otro.id}`, empA.sid))).status).toBe(
      "draft",
    );

    // El ciclo válido, estado a estado, siempre del vocabulario cerrado.
    const admitido = await api.ok<Desafio>(
      await api.enviar(`/challenges/${creado.id}/actions/review`, stC.sid, {
        outcome: "admisible",
      }),
    );
    expect(admitido.status).toBe("admissible");
    const publicado = await api.ok<Desafio>(
      await api.enviar(`/challenges/${creado.id}/actions/send-to-matching`, empA.sid),
    );
    expect(publicado.status).toBe("published");
    expect(ESTADOS_DEL_DESAFIO).toContain(publicado.status);
    for (const paso of [alCrear.status, "submitted", admitido.status, publicado.status]) {
      expect(ESTADOS_DEL_DESAFIO, `«${paso}» es un estado explícito del proceso`).toContain(paso);
    }

    // Cada acto quedó auditado: el historial cuenta la misma cantidad de pasos.
    const eventos = await historial(creado.id, empA.sid);
    const tipos = eventos.map((e) => e.eventType);
    for (const esperado of ["ChallengeSubmitted", "ChallengeAdmitted", "ChallengeSentToMatching"]) {
      expect(tipos, `la transición ${esperado} quedó en la bitácora`).toContain(esperado);
    }
  });

  it("VT-BPM-002 · cada transición crítica registra actor, fecha, estado anterior, estado nuevo y motivo —y sin motivo no hay transición", async () => {
    const id = await desafioPublicado("de bitácora");
    const MOTIVO = "La universidad decidió no seguir: cambió su línea de investigación.";

    const cerrado = await api.ok<Desafio>(
      await api.enviar(`/challenges/${id}/actions/close`, empA.sid, { reason: MOTIVO }),
    );
    expect(cerrado.status).toBe("closed");

    const eventos = await historial(id, empA.sid);
    const transiciones = eventos.filter((e) =>
      ["ChallengeSubmitted", "ChallengeAdmitted", "ChallengeSentToMatching", "ChallengeClosed"].includes(
        e.eventType,
      ),
    );
    expect(transiciones.length, "las cuatro transiciones del ciclo quedaron registradas").toBe(4);

    // Actor, fecha, de-a-dónde: los cinco elementos del criterio, por cada acto.
    // La admisión la decidió OTRA organización (la Secretaría Técnica): su rol
    // en la organización dueña no existe (null) y el historial dice QUÉ
    // ORGANIZACIÓN decidió —0081— en vez de inventarle un rol a nadie.
    const esperados: Record<string, { from: string; to: string; rol: string | null }> = {
      ChallengeSubmitted: { from: "draft", to: "submitted", rol: "representante_empresarial" },
      ChallengeAdmitted: { from: "submitted", to: "admissible", rol: null },
      ChallengeSentToMatching: { from: "admissible", to: "published", rol: "representante_empresarial" },
      ChallengeClosed: { from: "published", to: "closed", rol: "representante_empresarial" },
    };
    let fechaAnterior = "";
    for (const [tipo, esperado] of Object.entries(esperados)) {
      const evento = transiciones.find((e) => e.eventType === tipo)!;
      expect(evento.actorKind, `${tipo}: el actor es una persona`).toBe("persona");
      expect(evento.performedByAi, `${tipo}: no lo ejecutó la IA`).toBe(false);
      expect(evento.actorRole, `${tipo}: el rol del actor queda dicho`).toBe(esperado.rol);
      if (esperado.rol === null) {
        const ajeno = evento as Evento & { reviewerOrganizationName?: string | null };
        expect(
          ajeno.reviewerOrganizationName ?? "",
          `${tipo}: la decisión ajena nombra a su organización`,
        ).toMatch(/Secretaría Técnica/);
      }
      expect(evento.detail, `${tipo}: estado anterior y nuevo`).toMatchObject({
        from: esperado.from,
        to: esperado.to,
      });
      expect(Number.isNaN(Date.parse(evento.occurredAt)), `${tipo}: la fecha es legible`).toBe(false);
      expect(
        fechaAnterior === "" || Date.parse(evento.occurredAt) >= Date.parse(fechaAnterior),
        `${tipo}: las fechas van en orden`,
      ).toBe(true);
      fechaAnterior = evento.occurredAt;
    }

    // El motivo: vive en el recurso (la bitácora guarda ids; el texto de una
    // persona, en su columna —#287—) y se lee con el mismo permiso del objeto.
    const leido = await api.ok<Desafio>(await api.pedir(`/challenges/${id}`, empA.sid));
    expect(leido.closureReason, "el motivo del cierre se conserva en el recurso").toBe(MOTIVO);

    // El lado que debe fallar: un cierre sin motivo no produce transición ni
    // evento —la historia no dice que pasó algo que no pasó—.
    const otro = await desafioPublicado("de motivo");
    const sinMotivo = await api.enviar(`/challenges/${otro}/actions/close`, empA.sid, {
      reason: "   ",
    });
    expect(sinMotivo.status).toBe(400);
    const eventosDelOtro = await historial(otro, empA.sid);
    expect(
      eventosDelOtro.some((e) => e.eventType === "ChallengeClosed"),
      "sin motivo escrito no existe el evento de cierre",
    ).toBe(false);
    expect((await api.ok<Desafio>(await api.pedir(`/challenges/${otro}`, empA.sid))).status).toBe(
      "published",
    );
  });

  it("VT-BPM-004 · la historia de un proceso crítico se reconstruye de extremo a extremo, con idas y vueltas, y otro miembro del ámbito reconstruye la misma", async () => {
    // El caso que justifica el requisito: una devolución por antecedentes. El
    // desafío vuelve a draft y se reenvía: dos pasos por «submitted».
    const id = await api.ok<Desafio>(
      await api.enviar("/challenges", empA.sid, {
        title: `${MARCA} desafío con historia`,
        objective: "Reconstruir este recorrido tiene que salir entero, en orden.",
        scope: "La organización que presenta.",
      }),
      201,
    ).then((d) => d.id);

    await api.ok(await api.enviar(`/challenges/${id}/actions/submit`, empA.sid));
    const devuelto = await api.ok<Desafio>(
      await api.enviar(`/challenges/${id}/actions/review`, stC.sid, {
        outcome: "antecedentes",
        note: "Falta la carta de intención de la unidad de transferencia.",
      }),
    );
    expect(devuelto.status, "la devolución por antecedentes vuelve a borrador").toBe("draft");
    await api.ok(await api.enviar(`/challenges/${id}/actions/submit`, empA.sid));
    await api.ok(
      await api.enviar(`/challenges/${id}/actions/review`, stC.sid, { outcome: "admisible" }),
    );
    await api.ok(await api.enviar(`/challenges/${id}/actions/send-to-matching`, empA.sid));
    const cerrado = await api.ok<Desafio>(
      await api.enviar(`/challenges/${id}/actions/close`, empA.sid, {
        reason: "Cierre administrativo del ejercicio de reconstrucción.",
      }),
    );
    expect(cerrado.status).toBe("closed");

    // Reconstrucción: la secuencia de estados, entera y en orden, leída de la
    // bitácora —no deducida—, con tiempos monótonos entre pasos.
    const eventos = await historial(id, empA.sid);
    const conDeAdonde = eventos.filter(
      (e) => e.detail && typeof e.detail.from === "string" && typeof e.detail.to === "string",
    );
    const secuencia = conDeAdonde.map((e) => `${e.detail!.from}->${e.detail!.to}`);
    expect(secuencia).toEqual([
      "draft->submitted",
      "submitted->draft",
      "draft->submitted",
      "submitted->admissible",
      "admissible->published",
      "published->closed",
    ]);
    for (let i = 1; i < conDeAdonde.length; i++) {
      expect(
        Date.parse(conDeAdonde[i]!.occurredAt) >= Date.parse(conDeAdonde[i - 1]!.occurredAt),
        "la historia ordena sus tiempos",
      ).toBe(true);
    }

    // El recorrido temporal existe: los tramos cubren el ciclo (las dos idas
    // por submitted incluidas), los pasados están cerrados con su duración y
    // el último —el estado actual, «closed»— sigue abierto, que es cómo la
    // línea de tiempo distingue «estado presente» de «tramo terminado».
    const tiempos = await api.ok<{
      cicloHoras: number | null;
      tramos: { estado: string; abierto: boolean; horas: number }[];
    }>(await api.pedir(`/audit/challenge/${id}/times`, empA.sid));
    expect(tiempos.cicloHoras, "el ciclo completo tiene duración").not.toBeNull();
    expect(
      tiempos.tramos.length,
      "los tramos cubren el ciclo (las dos idas por submitted incluidas)",
    ).toBeGreaterThanOrEqual(6);
    expect(tiempos.tramos.at(-1)!.estado, "el último tramo es el estado actual").toBe("closed");
    expect(tiempos.tramos.at(-1)!.abierto, "y como estado actual sigue abierto").toBe(true);
    for (const pasado of tiempos.tramos.slice(0, -1)) {
      expect(pasado.abierto, `el tramo «${pasado.estado}» pasado está cerrado`).toBe(false);
      expect(pasado.horas, `el tramo «${pasado.estado}» medido`).toBeGreaterThanOrEqual(0);
    }

    // Extremo a extremo: otra PERSONA de la misma organización reconstruye la
    // MISMA historia —la reconstrucción no es un artefacto de la sesión que
    // escribió, es una propiedad del proceso—.
    const eventosDeOtraVoz = await historial(id, empA2.sid);
    expect(
      eventosDeOtraVoz.map((e) => e.eventType),
      "el segundo miembro del ámbito lee los mismos actos, en el mismo orden",
    ).toEqual(eventos.map((e) => e.eventType));
    expect(eventosDeOtraVoz.map((e) => e.detail)).toEqual(eventos.map((e) => e.detail));
  });

  it("VT-BPM-009 · la colaboración interinstitucional es un acto explícito de la organización invitada: quien invita no responde por ella", async () => {
    const desafio = await desafioPublicado("de colaboración");
    const capacidad = await capacidadCompartida("de colaboración");

    // La Secretaría Técnica gestiona el matching y extiende la invitación.
    const candidato = await api.ok<Candidato>(
      await api.enviar(`/challenges/${desafio}/candidates`, stC.sid, {
        capabilityId: capacidad,
        origin: "manual",
        rationale: "La capacidad declarada cubre el objeto del desafío publicado.",
      }),
      201,
    );
    await api.ok(await api.enviar(`/match-candidates/${candidato.id}/actions/shortlist`, stC.sid));
    const invitacion = await api.ok<Invitacion>(
      await api.enviar(`/match-candidates/${candidato.id}/actions/invite`, stC.sid, {
        message: "Los invitamos a colaborar en este desafío publicado.",
      }),
      201,
    );
    expect(invitacion.status, "la invitación quedó enviada").toBe("enviada");

    // Explícita, lado que debe fallar: la dueña no puede responder en nombre
    // de la invitada —el servicio lo rechaza diciendo quién responde— y la
    // Secretaría Técnica gestora ni siquiera VE la invitación (vive en el
    // ámbito de la dueña): para ella es 404 indistinguible de lo inexistente.
    const porLaDueña = await api.enviar(
      `/collaboration-invitations/${invitacion.id}/actions/respond`,
      empA.sid,
      { response: "aceptada" },
    );
    expect(porLaDueña.status, "la organización que invita no responde por la invitada").toBe(403);
    expect(((await porLaDueña.json()) as Envelope).error?.message ?? "", "el 403 dice quién responde").toMatch(
      /organización invitada/i,
    );
    const porLaGestora = await api.enviar(
      `/collaboration-invitations/${invitacion.id}/actions/respond`,
      stC.sid,
      { response: "aceptada" },
    );
    const porUnaAjena = await api.enviar(
      `/collaboration-invitations/${randomUUID()}/actions/respond`,
      stC.sid,
      { response: "aceptada" },
    );
    expect(porLaGestora.status, "la ST gestora no la ve: indistinguible de lo inexistente").toBe(
      porUnaAjena.status,
    );
    expect(porLaGestora.status).toBe(404);
    const intacta = await api.ok<Desafio>(await api.pedir(`/challenges/${desafio}`, empA.sid));
    expect(intacta.status, "los intentos ajenos no movieron nada").toBe("published");

    // El acto propio de la invitada: la universidad responde, y su respuesta
    // queda registrada como suya (lado respondedor).
    const aceptada = await api.ok<Invitacion & { respondedSide?: string | null }>(
      await api.enviar(`/collaboration-invitations/${invitacion.id}/actions/respond`, uniB.sid, {
        response: "aceptada",
        note: "Aceptamos colaborar: la escuela asigna su laboratorio al desafío.",
      }),
    );
    expect(aceptada.status).toBe("aceptada");

    // Y la colaboración consta en las dos bitácoras como hecho del proceso: la
    // invitada registró su respuesta (el acto es suyo) y la dueña VE esa
    // respuesta en su lista de candidatos —el intercambio entre instituciones
    // dejó rastro auditable por ambos lados.
    const respuestaRegistrada = await api.migrador.comoOrg<{ event_type: string; performed_by_ai: boolean }>(
      uniB.org,
      `SELECT event_type, performed_by_ai FROM audit_event
        WHERE organization_id = $1 AND event_type = 'CollaborationInvitationAnswered'`,
      [uniB.org],
    );
    expect(
      respuestaRegistrada.rows.length,
      "la invitada registró su respuesta en su propia bitácora",
    ).toBeGreaterThan(0);
    expect(
      respuestaRegistrada.rows.every((e) => !e.performed_by_ai),
      "y el acto de responder es humano",
    ).toBe(true);
    const candidatosTrasRespuesta = await api.ok<
      { id: string; invitationStatus: string | null }[]
    >(await api.pedir(`/challenges/${desafio}/candidates`, empA.sid));
    const enlazado = candidatosTrasRespuesta.find((c) => c.id === candidato.id)!;
    expect(enlazado.invitationStatus, "la dueña ve la invitación aceptada").toBe("aceptada");
  });

  it("VT-BPM-MATCH-001 · un match de la IA no es selección: la recomendación propone, las personas deciden cada paso hasta la respuesta de la invitada", async () => {
    const desafio = await desafioPublicado("de matching ia");
    const capacidad = await capacidadCompartida("de matching ia");

    // La recomendación llega con origen ia… y nace propuesta: sin efectos.
    const recomendado = await api.ok<Candidato>(
      await api.enviar(`/challenges/${desafio}/candidates`, stC.sid, {
        capabilityId: capacidad,
        origin: "ia",
        rationale: "El motor de matching estima alta compatibilidad temática.",
      }),
      201,
    );
    expect(recomendado.origin, "el origen queda declarado").toBe("ia");
    expect(recomendado.status, "una recomendación no selecciona: propone").toBe("propuesto");
    expect(recomendado.invitationId, "y no crea invitación alguna").toBeNull();

    const invitacionesDelCandidato = async () =>
      Number(
        (
          await api.migrador.comoOrg<{ n: string }>(
            empA.org,
            `SELECT count(*)::text AS n FROM collaboration_invitation WHERE candidate_id = $1`,
            [recomendado.id],
          )
        ).rows[0]!.n,
      );
    expect(await invitacionesDelCandidato(), "la IA sola no generó invitación").toBe(0);
    const alPublicar = await api.ok<Desafio>(await api.pedir(`/challenges/${desafio}`, empA.sid));
    expect(alPublicar.status, "la recomendación no movió el proceso").toBe("published");

    // Ni siquiera la lista corta —un acto humano— selecciona: sigue sin
    // invitación hasta que una persona decide invitar.
    const enShortlist = await api.ok<Candidato>(
      await api.enviar(`/match-candidates/${recomendado.id}/actions/shortlist`, stC.sid),
    );
    expect(enShortlist.status).toBe("en_shortlist");
    expect(await invitacionesDelCandidato(), "la lista corta tampoco invita sola").toBe(0);

    // La invitación es decisión humana; y la selección real —la que compromete
    // a la otra institución— sigue siendo suya (ver VT-BPM-009): hasta que la
    // invitada responde, nada la vincula.
    const invitacion = await api.ok<Invitacion>(
      await api.enviar(`/match-candidates/${recomendado.id}/actions/invite`, stC.sid, {
        message: "Los invitamos a sumar su capacidad al desafío.",
      }),
      201,
    );
    expect(invitacion.status).toBe("enviada");
    const pendiente = await api.migrador.comoOrg<{ n: string }>(
      empA.org,
      `SELECT count(*)::text AS n FROM collaboration_invitation WHERE candidate_id = $1 AND status = 'enviada'`,
      [recomendado.id],
    );
    expect(Number(pendiente.rows[0]!.n), "queda pendiente de la respuesta humana de la invitada").toBe(
      1,
    );

    // Y la decisión humana puede ir también contra la IA: una segunda
    // recomendación del motor —sobre OTRA capacidad, la base no admite dos
    // candidaturas de la misma— se descarta por una persona. (El primer
    // candidato queda invitado: la base tampoco deja descartar a quien tiene
    // una invitación en vuelo —una regla más del proceso, no del match.)
    const capacidadDeDescarte = await capacidadCompartida("de descarte");
    const segundoIa = await api.ok<Candidato>(
      await api.enviar(`/challenges/${desafio}/candidates`, stC.sid, {
        capabilityId: capacidadDeDescarte,
        origin: "ia",
        rationale: "Segunda propuesta del motor, con compatibilidad menor.",
      }),
      201,
    );
    const descartado = await api.ok<Candidato>(
      await api.enviar(`/match-candidates/${segundoIa.id}/actions/discard`, stC.sid, {
        reason: "Revisión humana: la disponibilidad del laboratorio no es real.",
      }),
    );
    expect(descartado.status, "una persona descarta lo que la IA propuso").toBe("descartado");
  });

  it("VT-BPM-FUND-001 · toda pre-evaluación de elegibilidad es preliminar y no vinculante: lo dice el propio dato y la base impide tratarla como decisión", async () => {
    // Preliminar y no vinculante, dicho EN el dato: la pre-evaluación se sirve
    // con binding:false —constante declarada, no calculada— en la respuesta y
    // en el listado.
    const pre = await api.ok<PreEvaluacion>(
      await api.enviar(`/funding/calls/${convocatoria}/prescreens`, empA.sid, {
        subjectType: "organization",
        subjectId: empA.org,
        origin: "manual",
        outcome: "probable",
        rationale:
          "La organización encaja con el objeto de la convocatoria: transferencia de tecnología al territorio.",
      }),
      201,
    );
    expect(pre.binding, "la pre-evaluación se presenta como no vinculante").toBe(false);
    const listadas = await api.ok<PreEvaluacion[]>(
      await api.pedir(
        `/funding/prescreens?subjectType=organization&subjectId=${empA.org}`,
        empA.sid,
      ),
    );
    const fila = listadas.find((p) => p.id === pre.id)!;
    expect(fila.binding, "y también en el listado").toBe(false);
    expect(["probable", "improbable", "requiere_revision"]).toContain(fila.outcome);

    // El lado que debe fallar: una pre-evaluación NO puede concluir como una
    // decisión —el vocabulario de resultados oficiales es disjunto a propósito.
    const comoDecision = await api.enviar(`/funding/calls/${convocatoria}/prescreens`, empA.sid, {
      subjectType: "organization",
      subjectId: empA.org,
      origin: "manual",
      outcome: "adjudicado",
      rationale: "Intento de registrar una decisión oficial por la vía de la pre-evaluación.",
    });
    expect(comoDecision.status, "un resultado oficial no cabe en una pre-evaluación").toBe(400);
    expect(((await comoDecision.json()) as Envelope).error?.message ?? "").toMatch(
      /no es una decisión|no vincula/i,
    );

    // Y al revés: una estimación no puede registrarse como resultado oficial.
    // El canal oficial exige, además, la fuente publicada y su comprobación.
    const postulacion = await api.ok<Postulacion>(
      await api.enviar(`/funding/calls/${convocatoria}/applications`, empA.sid, {
        title: `${MARCA} postulación del proceso`,
      }),
      201,
    );
    await api.ok(
      await api.enviar(`/funding/applications/${postulacion.id}/actions/submit`, empA.sid, {
        submittedOn: HOY,
      }),
    );
    const estimacionComoOficial = await api.enviar(
      `/funding/applications/${postulacion.id}/actions/record-result`,
      empA.sid,
      { result: "probable", sourceUrl: "https://www.corfo.cl/resultados", verifiedOn: HOY },
    );
    expect(estimacionComoOficial.status, "una estimación no se registra como oficial").toBe(400);
    expect(((await estimacionComoOficial.json()) as Envelope).error?.message ?? "").toMatch(
      /no es un resultado oficial|estimación/i,
    );

    const sinFuente = await api.enviar(
      `/funding/applications/${postulacion.id}/actions/record-result`,
      empA.sid,
      { result: "adjudicado" },
    );
    expect(sinFuente.status, "el resultado oficial exige la fuente publicada").toBe(400);

    // El canal que sí vincula: resultado oficial con fuente y fecha.
    const oficial = await api.ok<Postulacion>(
      await api.enviar(`/funding/applications/${postulacion.id}/actions/record-result`, empA.sid, {
        result: "adjudicado",
        sourceUrl: "https://www.corfo.cl/resultados/oficiales",
        verifiedOn: HOY,
      }),
    );
    expect(oficial.status).toBe("cerrada");
    expect(oficial.officialResult).toBe("adjudicado");
    expect(oficial.resultSourceUrl).toBe("https://www.corfo.cl/resultados/oficiales");
    expect(oficial.resultVerifiedOn).toBe(HOY);
  });

  it("VT-BPM-KNOW-001 · cerrar un proyecto no publica nada en el repositorio: el conteo no se mueve y publicar sigue siendo otro acto humano con razón", async () => {
    // El ciclo: proyecto con su entregable, cerrado con nota.
    const desafio = await desafioPublicado("de conocimiento");
    const proyecto = await api.ok<{ id: string; status: string }>(
      await api.enviar("/projects", empA.sid, {
        title: `${MARCA} proyecto que se cierra`,
        summary: "Proyecto piloto cuyo cierre no debe publicar nada.",
        challengeId: desafio,
      }),
      201,
    );
    await api.ok(
      await api.enviar(`/projects/${proyecto.id}/deliverables`, empA.sid, {
        title: `${MARCA} informe final del piloto`,
        description: "Resultados de la temporada y lecciones internas.",
      }),
      201,
    );

    const activosPropios = async () => {
      const res = await api.pedir(`/knowledge/assets?q=${encodeURIComponent(MARCA)}`, empA.sid);
      expect(res.status).toBe(200);
      return (await res.json()) as Activo[];
    };
    const antes = (await activosPropios()).length;

    const cerrado = await api.ok<{ status: string }>(
      await api.enviar(`/projects/${proyecto.id}/actions/close`, empA.sid, {
        closureNote: "El piloto terminó: la medición se completó y el equipo se dio por cerrado.",
      }),
    );
    expect(cerrado.status).toBe("cierre");

    // LA prueba del criterio: el cierre no publicó ni creó nada. El repositorio
    // de la organización queda con EXACTAMENTE los mismos activos que antes.
    const despues = await activosPropios();
    expect(despues.length, "cerrar el proyecto no añadió ni publicó ningún activo").toBe(antes);
    expect(
      despues.some((a) => a.sourceType === "project" && a.sourceId === proyecto.id),
      "ningún activo apunta automáticamente al proyecto cerrado",
    ).toBe(false);

    // Lo que la persona decide contar: el activo nace EN BORRADOR…
    const activo = await api.ok<Activo>(
      await api.enviar("/knowledge/assets", empA.sid, {
        kind: "informe",
        title: `${MARCA} lo que enseñó el piloto cerrado`,
        summary: "Lecciones del piloto, con los datos de la empresa que lo encargó.",
        sourceType: "project",
        sourceId: proyecto.id,
      }),
      201,
    );
    expect(activo.status, "crear no es publicar: nace en borrador").toBe("borrador");
    expect(activo.visibility).toBe("institucional");
    const ajenaNoLoVe = await api.pedir(`/knowledge/assets/${activo.id}`, uniB.sid);
    expect(ajenaNoLoVe.status, "mientras no se publica, lo ajeno no lo ve").toBe(404);

    // …y publicar exige su propio acto, con razón escrita.
    const sinRazon = await api.enviar(`/knowledge/assets/${activo.id}/actions/publish`, empA.sid, {
      rationale: "",
    });
    expect(sinRazon.status, "publicar sin razón se rechaza").toBe(400);
    const sigueBorrador = await api.ok<Activo>(await api.pedir(`/knowledge/assets/${activo.id}`, empA.sid));
    expect(sigueBorrador.status, "el intento inválido no movió el estado").toBe("borrador");

    const publicado = await api.ok<Activo>(
      await api.enviar(`/knowledge/assets/${activo.id}/actions/publish`, empA.sid, {
        rationale: "La empresa revisó el informe y autorizó su difusión al ecosistema.",
        visibility: "ecosistema",
      }),
    );
    expect(publicado.status).toBe("publicado");
    const ajenaLoVe = await api.ok<Activo>(await api.pedir(`/knowledge/assets/${activo.id}`, uniB.sid));
    expect(ajenaLoVe.id, "recién publicado al ecosistema, lo ajeno lo lee").toBe(activo.id);
  });

  it("VT-AI-BPM-001 · la IA no ejecuta transiciones críticas: asiste y propone; decidir y aplicar es de las personas, y la bitácora lo confirma", async () => {
    // Un flujo con asistencia real de IA sobre la necesidad de la corrida.
    const necesidad = (
      await api.ok<{ id: string }>(
        await api.enviar("/needs", empA.sid, {
          // Calidad en origen: comuna del catálogo (San Carlos) y sector.
          communeCut: "16301", sectorCode: "salud",
          title: `${MARCA} necesidad con asistencia`,
          description: "La merma de fruta llega al doce por ciento en la planta de packing.",
        }),
        201,
      )
    ).id;
    const asistencia = await api.ok<{ suggestions: Sugerencia[] }>(
      await api.enviar(`/needs/${necesidad}/actions/structure-with-ai`, empA.sid),
    );
    expect(asistencia.suggestions.length, "la IA asistió").toBeGreaterThan(0);

    // Las transiciones del proceso las conducen personas, paso a paso.
    const desafio = await desafioPublicado("bajo supervisión humana");

    // (1) Ninguna TRANSICIÓN del flujo quedó firmada por la IA: en la bitácora
    // de la corrida NO EXISTE un evento de proceso ejecutado por la máquina.
    // (La IA sí deja constancia de su trabajo: AiAssistanceRequested y
    // SuggestionEmitted llevan performed_by_ai=true —son registros de consumo
    // y emisión de asistencia, atribuidos a quien la pidió—; ninguno de los
    // dos es un acto de proceso: no mueven estados.)
    const porLaIa = await api.migrador.comoOrg<{ n: string }>(
      empA.org,
      `SELECT count(*)::text AS n FROM audit_event
        WHERE organization_id = $1
          AND performed_by_ai = true
          AND event_type NOT IN ('AiAssistanceRequested', 'SuggestionEmitted')`,
      [empA.org],
    );
    expect(
      Number(porLaIa.rows[0]!.n),
      "ningún evento de proceso de la corrida fue ejecutado por la IA",
    ).toBe(0);

    // (2) Cada transición del desafío lleva actor humano explícito. La
    // admisión la tomó la Secretaría Técnica (organización ajena): su rol en
    // la dueña no existe y el historial nombra a SU organización (0081); las
    // transiciones propias llevan además el rol del actor.
    const eventos = await historial(desafio, empA.sid);
    for (const evento of eventos.filter((e) => e.detail?.from != null)) {
      expect(evento.performedByAi, `${evento.eventType}: decidió una persona`).toBe(false);
      expect(evento.actorKind, `${evento.eventType}: el actor es persona`).toBe("persona");
      if (evento.eventType === "ChallengeAdmitted") {
        const ajeno = evento as Evento & { reviewerOrganizationName?: string | null };
        expect(ajeno.reviewerOrganizationName ?? "").toMatch(/Secretaría Técnica/);
      } else {
        expect(evento.actorRole, `${evento.eventType}: el rol del actor queda dicho`).toBeTruthy();
      }
    }

    // (3) Lo que la IA produce son sugerencias que una persona aplica o
    // descarta una a una: descartar es una intención que sólo la persona
    // conoce, y el servidor la registra como decisión humana
    // (performed_by_ai=false, #299 —el acto lo ejecuta quien dispone, no el
    // modelo que propuso).
    const sugerencia = asistencia.suggestions[0]!;
    const alDescartar = await api.ok<Necesidad>(
      await api.enviar(`/needs/${necesidad}/actions/apply-suggestion`, empA.sid, {
        suggestionId: sugerencia.suggestionId,
        finalText: sugerencia.text,
        disposition: "discarded",
      }),
    );
    expect(alDescartar.id, "el descarte responde con la necesidad, intacta").toBe(necesidad);
    const vigentes = await api.ok<{ suggestions: Sugerencia[] }>(
      await api.pedir(`/needs/${necesidad}/suggestions`, empA.sid),
    );
    const fila = vigentes.suggestions.find((s) => s.suggestionId === sugerencia.suggestionId)!;
    expect(fila.disposition, "la persona descartó la propuesta de la IA").toBe("discarded");
    // Y el acto quedó registrado como humano: la bitácora de la necesidad no
    // tiene ningún evento de proceso ejecutado por la máquina.
    const eventosDeLaNecesidad = await api.migrador.comoOrg<{ performed_by_ai: boolean }>(
      empA.org,
      `SELECT performed_by_ai FROM audit_event
        WHERE organization_id = $1 AND subject_type = 'need' AND subject_id = $2
          AND event_type NOT IN ('AiAssistanceRequested', 'SuggestionEmitted')`,
      [empA.org, necesidad],
    );
    expect(
      eventosDeLaNecesidad.rows.every((e) => !e.performed_by_ai),
      "ni el descarte ni ningún acto sobre la necesidad lo ejecutó la IA",
    ).toBe(true);
  });
});
