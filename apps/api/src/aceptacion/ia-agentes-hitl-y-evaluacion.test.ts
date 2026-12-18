/**
 * ACEPTACIÓN — IA: el decisor de fondo sigue siendo la persona (agentes de
 * admisibilidad, matching y seguimiento), la evaluación multiinstitucional no
 * mezcla contenidos, la memoria no cruza contextos y la salida analítica sólo
 * usa datos autorizados y disponibles
 * (VT-AI-02-001, VT-AI-03-001, VT-AI-06-001, VT-AI-07-001, VT-AI-EVAL-003,
 * VT-AI-MEM-001 · P0).
 *
 * Fuente de la obligación: definicion/ ANX-01 + ANX-02 (tests/aceptacion/
 * requisitos.json). Las aserciones se escriben contra el criterio, no contra
 * el código:
 *
 *   VT-AI-02-001 · «el agente de admisibilidad no adopta por sí solo rechazos
 *   institucionales definitivos»: el agente AI-02 no está construido (xfail
 *   #303: sólo AI-01 existe, los otros diez del catálogo entran deshabilitados
 *   en la migración 0024). Lo demostrable hoy: la revisión exige una IDENTIDAD
 *   humana distinta de quien presenta —quien presentó no puede rechazar su
 *   propio desafío y la decisión queda atribuida a la persona que la tomó—,
 *   así que el día que el agente exista no hay puerta por la que rechazar solo.
 *
 *   VT-AI-03-001 · «una recomendación de matching no crea automáticamente
 *   participación o invitación»: un candidato con origen «ia» nace «propuesto»
 *   y la invitación exige un acto humano previo (lista corta); entre la
 *   recomendación y el contacto siempre hay una persona.
 *
 *   VT-AI-06-001 · «el agente de seguimiento no declara automáticamente
 *   cierre, sanción o incumplimiento contractual»: el agente AI-06 no está
 *   construido (xfail #303). Lo demostrable hoy: cerrar un desafío es un acto
 *   con motivo, atribuido a una identidad humana y registrado sin bandera de
 *   IA en la bitácora.
 *
 *   VT-AI-07-001 · «la narrativa analítica se basa sólo en datos autorizados y
 *   disponibles»: la comparación del tablero (M10) sólo contiene cifras del
 *   ámbito que la RLS autoriza al que pregunta —la de la organización ajena no
 *   aparece— y una celda por debajo del umbral small-N no se estima: se
 *   esconde y se DECLARA cuántas se escondieron.
 *
 *   VT-AI-EVAL-003 · «probar aislamiento multiinstitucional en funciones de
 *   IA»: la asistencia de una organización sólo deriva de su documento; la
 *   respuesta de una organización jamás incorpora contenido de la otra y el
 *   consumo queda aislado por ámbito.
 *
 *   VT-AI-MEM-001 · «aislar memoria y contexto por usuario, proyecto,
 *   institución y ecosistema autorizado»: la asistencia no tiene memoria
 *   compartida (ADR 054, memoria desactivada por defecto): lo aportado en un
 *   documento no aparece en la salida de otro, y otra sesión de la misma
 *   institución obtiene la misma salida determinista —nada se arrastra de la
 *   sesión anterior—.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createHash, randomUUID } from "node:crypto";
import { arrancar, type AplicacionDePrueba, type PersonaPropia } from "./arnes";
import { sembrarGobiernoRegional } from "../pruebas/gobierno-regional";

const MARCA = `ia3hitl-${Date.now().toString(36)}`;

const hashSid = (sid: string) => createHash("sha256").update(sid, "utf8").digest("hex");

interface Envelope {
  error?: { code?: string; message?: string; correlationId?: string };
}
interface Sugerencia {
  suggestionId: string;
  kind: string;
  text: string;
  field: string | null;
  disposition?: string;
}
interface Candidato {
  id: string;
  status: string;
  origin: string;
  invitationId: string | null;
}
interface Comparacion {
  rows: { organizationId: string; organizationName: string; value: number; sampleSize: number }[];
  hiddenBySmallN: number;
  threshold: number;
}

describe("Aceptación IA — HITL, evaluación multiinstitucional, memoria y narrativa", () => {
  let api: AplicacionDePrueba;
  /** Empresa A: registra dos necesidades para las pruebas de memoria/ámbito. */
  let empA: PersonaPropia;
  /** Segunda persona de la MISMA empresa (otra sesión con el mismo ámbito). */
  let empA2: PersonaPropia;
  /** Empresa B: la organización ajena del aislamiento multiinstitucional. */
  let empB: PersonaPropia;
  /** Universidad B: presenta desafíos y los cierra. */
  let uniB: PersonaPropia;
  /** Otra persona de la MISMA universidad: la identidad que decide. */
  let uniB2: PersonaPropia;
  /** Universidad C: dueña de la capacidad propuesta en el matching. */
  let uniC: PersonaPropia;
  /** Secretaría Técnica: gestiona el matching. */
  let stC: PersonaPropia;
  let desafio1 = "";
  let desafioMatch = "";
  let desafioCerrado = "";
  let candidato = "";
  let necesidad1 = "";
  let necesidad2 = "";
  let necesidadAjena = "";

  /** Una segunda persona con el rol que el tipo de organización admite. */
  const segundaPersona = async (
    org: PersonaPropia,
    nombre: string,
    rol: string,
  ): Promise<PersonaPropia> => {
    const persona = randomUUID();
    const identidad = randomUUID();
    const membresia = randomUUID();
    const sid = randomUUID();
    await api.migrador.sinTenant(`INSERT INTO person (id, full_name) VALUES ($1, $2)`, [persona, `${MARCA} ${nombre}`]);
    await api.migrador.sinTenant(`INSERT INTO vt_identity (id, person_id) VALUES ($1, $2)`, [identidad, persona]);
    await api.migrador.comoOrg(
      org.org,
      `INSERT INTO membership (id, vt_identity_id, organization_id, role, status) VALUES ($1, $2, $3, $4, 'active')`,
      [membresia, identidad, org.org, rol],
    );
    await api.acuñarSesion(sid, {
      identityId: identidad,
      displayName: `${MARCA} ${nombre}`,
      organizationId: org.org,
      membershipId: membresia,
      role: rol,
    });
    return { org: org.org, persona, identidad, membresia, sid, nombre, kind: org.kind, rol };
  };

  beforeAll(async () => {
    api = await arrancar(MARCA);
    empA = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Frutícola del Ñuble",
      kind: "empresa",
      rol: "representante_empresarial",
    });
    empA2 = await segundaPersona(empA, "Otra sesión de Frutícola", "representante_empresarial");
    empB = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Agroexport del Biobío",
      kind: "empresa",
      rol: "representante_empresarial",
    });
    uniB = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Universidad de Poscosecha",
      kind: "universidad",
      rol: "gestor_institucional",
      region: "Ñuble",
    });
    uniB2 = await segundaPersona(uniB, "Quien decide en la universidad", "gestor_institucional");
    uniC = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Universidad del Secado",
      kind: "universidad",
      rol: "gestor_institucional",
    });
    stC = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Secretaría Técnica de Prueba",
      kind: "operador",
      rol: "gestor_regional",
      region: "Ñuble",
    });

    // Tres necesidades con marcadores distinguibles entre organizaciones y
    // entre documentos de la misma organización.
    necesidad1 = (
      await api.ok<{ id: string }>(
        await api.enviar("/needs", empA.sid, {
          // Calidad en origen: comuna del catálogo (San Carlos) y sector.
          communeCut: "16301", sectorCode: "salud",
          title: `${MARCA} necesidad uno`,
          description: "La merma de fruta llega al doce por ciento en la planta de packing.",
        }),
        201,
      )
    ).id;
    necesidad2 = (
      await api.ok<{ id: string }>(
        await api.enviar("/needs", empA.sid, {
          // Calidad en origen: comuna del catálogo (San Carlos) y sector.
          communeCut: "16301", sectorCode: "salud",
          title: `${MARCA} necesidad dos`,
          description: "El trigo de primavera pierde calidad por mala secada en cosecha.",
        }),
        201,
      )
    ).id;
    necesidadAjena = (
      await api.ok<{ id: string }>(
        await api.enviar("/needs", empB.sid, {
          // Calidad en origen: comuna del catálogo (San Carlos) y sector.
          communeCut: "16301", sectorCode: "salud",
          title: `${MARCA} necesidad de la otra empresa`,
          description: "Los residuos de poscosecha no tienen destino definido en la región.",
        }),
        201,
      )
    ).id;
  });

  afterAll(async () => {
    try {
      for (const sid of [empA.sid, empA2.sid, empB.sid, uniB.sid, uniB2.sid, uniC.sid, stC.sid]) {
        await api.migrador.sinTenant(`DELETE FROM vt_session WHERE sid_hash = $1`, [hashSid(sid)]);
      }
      // Matching y desafíos primero (las invitaciones cuelgan de candidatos y
      // éstos de desafíos); luego capacidades, necesidades y consumo de IA.
      if (candidato) {
        await api.migrador.comoOrg(uniB.org, `DELETE FROM collaboration_invitation WHERE candidate_id = $1`, [candidato]);
        await api.migrador.comoOrg(uniB.org, `DELETE FROM match_candidate WHERE id = $1`, [candidato]);
      }
      await api.migrador.comoOrg(uniB.org, `DELETE FROM challenge WHERE organization_id = $1`, [uniB.org]);
      await api.migrador.comoOrg(uniC.org, `DELETE FROM capability WHERE organization_id = $1`, [uniC.org]);
      for (const p of [empA, empB, uniB, uniC, stC]) {
        await api.migrador.comoOrg(p.org, `DELETE FROM ai_interaction WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM ai_suggestion WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM field_origin WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM need WHERE organization_id = $1`, [p.org]);
        // Las mediciones de las dos definiciones de esta corrida.
        await api.migrador.comoOrg(
          p.org,
          `DELETE FROM indicator_measurement WHERE definition_id IN
             (SELECT id FROM indicator_definition WHERE code LIKE $1)`,
          [`${MARCA}-%`],
        );
        await api.migrador.comoOrg(p.org, `DELETE FROM audit_event WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM membership WHERE organization_id = $1`, [p.org]);
      }
      await api.migrador.sinTenant(`DELETE FROM indicator_definition WHERE code LIKE $1`, [`${MARCA}-%`]);
      for (const p of [empA2, uniB2]) {
        await api.migrador.sinTenant(`DELETE FROM vt_identity WHERE id = $1`, [p.identidad]);
        await api.migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [p.persona]);
      }
      for (const p of [empA, empB, uniB, uniC, stC]) {
        await api.migrador.sinTenant(`DELETE FROM vt_identity WHERE id = $1`, [p.identidad]);
        await api.migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [p.persona]);
        await api.migrador.sinTenant(`DELETE FROM organization WHERE id = $1`, [p.org]);
      }
    } finally {
      await api.cerrar();
    }
  });

  it.skip("VT-AI-02-001 · el agente de admisibilidad propone y no rechaza: evaluación con motivos y nivel de confianza previa a la decisión humana (xfail #303 · agente AI-02 no construido)", () => {
    // Evidencia ejecutable de la brecha: la migración 0024 siembra el catálogo
    // ANX-09 con AI-02 «Admisibilidad» enabled=false y sin implementación —
    // igual que los otros nueve agentes que no son AI-01 (#303, decisión del
    // dueño: «qué agente sigue a AI-01»). No existe endpoint, tool ni prompt de
    // admisibilidad que evaluar; el `it` de abajo ancla lo que hoy garantiza
    // el fondo del requisito (la decisión es humana y distinta del presentador)
    // y este skip documenta la parte que falta construir.
    expect.unreachable("Pendiente: construir el agente AI-02 (admisibilidad) con su evaluación previa");
  });

  it("VT-AI-02-001 · lo demostrable hoy: el rechazo institucional definitivo lo registra una identidad humana distinta de quien presenta (negativo + positivo)", async () => {
    desafio1 = (
      await api.ok<{ id: string; status: string }>(
        await api.enviar("/challenges", uniB.sid, {
          title: `${MARCA} desafío de clasificación de fruta`,
        }),
        201,
      )
    ).id;

    // Negativo: quien presenta no puede adoptar el rechazo —ni a favor ni en
    // contra— aunque su rol pueda revisar: la regla va por identidad.
    const autorrevision = await api.enviar(`/challenges/${desafio1}/actions/review`, uniB.sid, {
      outcome: "inadmisible",
      note: "Faltan los antecedentes de producción del huerto.",
    });
    expect(autorrevision.status, "quien presentó no rechaza su propio desafío").toBe(403);
    expect(((await autorrevision.json()) as Envelope).error?.message ?? "").toMatch(
      /no decide su admisibilidad|otra persona/i,
    );
    const intacto = await api.ok<{ status: string }>(await api.pedir(`/challenges/${desafio1}`, uniB.sid));
    expect(intacto.status, "sin decisión válida el desafío sigue esperando").not.toBe("closed");

    // Positivo: otra identidad humana registra el rechazo definitivo.
    const decision = await api.ok<{ status: string }>(
      await api.enviar(`/challenges/${desafio1}/actions/review`, uniB2.sid, {
        outcome: "inadmisible",
        note: "Faltan los antecedentes de producción del huerto.",
      }),
    );
    expect(decision.status).toBe("closed");

    // La decisión queda atribuida a la persona que la tomó, sin bandera de IA.
    const eventos = await api.migrador.comoOrg<{ event_type: string; performed_by_ai: boolean; actor_identity: string }>(
      uniB.org,
      `SELECT event_type, performed_by_ai, actor_identity FROM audit_event
        WHERE subject_type = 'challenge' AND subject_id = $1
        ORDER BY id DESC LIMIT 1`,
      [desafio1],
    );
    expect(eventos.rows.length, "la decisión quedó en la bitácora").toBe(1);
    expect(eventos.rows[0]!.performed_by_ai, "no fue un acto de la máquina").toBe(false);
    expect(eventos.rows[0]!.actor_identity, "atribuida a quien decidió").toBe(uniB2.identidad);
  });

  it("VT-AI-03-001 · una recomendación de matching con origen ia no crea participación ni invitación: nace propuesta y el contacto exige un acto humano previo", async () => {
    const capacidad = (
      await api.ok<{ id: string }>(
        await api.enviar("/capabilities", uniC.sid, {
          title: `${MARCA} Laboratorio de secado de granos`,
          subjectType: "organizacion",
          description: "Secado y almacenaje de granos con control de humedad.",
        }),
        201,
      )
    ).id;
    // La capacidad se comparte con el ecosistema: sin lectura de la dueña del
    // desafío no hay invitación posible (#351), y eso es independiente de lo
    // que aquí se prueba.
    await api.ok(
      await api.enviar(`/capabilities/${capacidad}/visibility`, uniC.sid, { visibility: "ecosistema" }, "PATCH"),
    );

    // El desafío se envía a revisión, se declara admisible (grafo de la 0036:
    // submitted → admissible → published) y se abre al ecosistema.
    desafioMatch = (
      await api.ok<{ id: string }>(
        await api.enviar("/challenges", uniB.sid, {
          title: `${MARCA} desafío para matching`,
          objective: "Mejorar el secado de granos de la cosecha regional.",
          scope: "Plantas de secado de la región de Ñuble.",
        }),
        201,
      )
    ).id;
    await api.ok(await api.enviar(`/challenges/${desafioMatch}/actions/submit`, uniB.sid));
    const admisible = await api.ok<{ status: string }>(
      await api.enviar(`/challenges/${desafioMatch}/actions/review`, uniB2.sid, {
        outcome: "admisible",
      }),
    );
    expect(admisible.status, "una persona distinta del presentador declara la admisibilidad").toBe("admissible");
    await api.ok(
      await api.enviar(`/challenges/${desafioMatch}/actions/send-to-matching`, uniB.sid),
    );

    // La recomendación llega con origen «ia»…
    const propuesto = await api.ok<Candidato>(
      await api.enviar(`/challenges/${desafioMatch}/candidates`, stC.sid, {
        capabilityId: capacidad,
        origin: "ia",
        rationale: "El laboratorio cubre el secado que pide el desafío.",
      }),
      201,
    );
    candidato = propuesto.id;
    expect(propuesto.origin, "el origen queda declarado").toBe("ia");
    expect(propuesto.status, "la recomendación nace propuesta, no invitada").toBe("propuesto");
    expect(propuesto.invitationId, "no hay invitación alguna todavía").toBeNull();

    // …y NO crea invitación: ni siquiera se PUEDE invitar sin un acto humano
    // intermedio (lista corta). El registro lo confirma por los dos lados.
    const invitacionPrematura = await api.enviar(
      `/match-candidates/${candidato}/actions/invite`,
      stC.sid,
      { message: "Los invitamos a colaborar." },
    );
    expect(invitacionPrematura.status, "invitar sin lista corta se rechaza").toBe(409);
    const invitaciones = await api.migrador.comoOrg<{ n: string }>(
      uniB.org,
      `SELECT count(*)::text AS n FROM collaboration_invitation WHERE candidate_id = $1`,
      [candidato],
    );
    expect(Number(invitaciones.rows[0]!.n), "la recomendación sola no generó invitación").toBe(0);

    // El acto humano: lista corta y después invitación.
    const enShortlist = await api.ok<Candidato>(
      await api.enviar(`/match-candidates/${candidato}/actions/shortlist`, stC.sid),
    );
    expect(enShortlist.status).toBe("en_shortlist");
    const invitada = await api.ok<{ id: string; candidateId: string; status: string }>(
      await api.enviar(`/match-candidates/${candidato}/actions/invite`, stC.sid, {
        message: "Los invitamos a colaborar.",
      }),
      201,
    );
    expect(invitada.candidateId, "la invitación cuelga del candidato recomendado").toBe(candidato);
    expect(invitada.status, "ahora sí hay invitación enviada").toBe("enviada");
  });

  it.skip("VT-AI-06-001 · el agente de seguimiento señala riesgos y avances sin cambiar el estado del proyecto (xfail #303 · agente AI-06 no construido)", () => {
    // Misma breva documentada: AI-06 «Monitoreo de proyectos» existe sólo como
    // fila deshabilitada del catálogo 0024 (#303). No hay señales de riesgo
    // automáticas que evaluar; el `it` de abajo ancla lo que hoy garantiza el
    // fondo del requisito —ningún cierre o incumplimiento se registra como acto
    // de la máquina— y este skip pide construir el agente con su HITL.
    expect.unreachable("Pendiente: construir el agente AI-06 (monitoreo) cuyas señales no transiten estados");
  });

  it("VT-AI-06-001 · lo demostrable hoy: cerrar un desafío es un acto humano con motivo, atribuido y sin bandera de IA", async () => {
    desafioCerrado = (
      await api.ok<{ id: string }>(
        await api.enviar("/challenges", uniB.sid, { title: `${MARCA} desafío que se cierra` }),
        201,
      )
    ).id;

    // Sin motivo no hay cierre: la transición exigiría quedar escrita en la
    // bitácora con algo que decir.
    const sinMotivo = await api.enviar(`/challenges/${desafioCerrado}/actions/close`, uniB.sid, {
      reason: "",
    });
    expect(sinMotivo.status, "cerrar sin motivo se rechaza").toBe(400);

    const cerrado = await api.ok<{ status: string }>(
      await api.enviar(`/challenges/${desafioCerrado}/actions/close`, uniB.sid, {
        reason: "La universidad decidió no seguir con este desafío.",
      }),
    );
    expect(cerrado.status).toBe("closed");

    const eventos = await api.migrador.comoOrg<{ event_type: string; performed_by_ai: boolean; actor_identity: string }>(
      uniB.org,
      `SELECT event_type, performed_by_ai, actor_identity FROM audit_event
        WHERE subject_type = 'challenge' AND subject_id = $1 AND event_type = 'ChallengeClosed'
        ORDER BY id DESC LIMIT 1`,
      [desafioCerrado],
    );
    expect(eventos.rows.length, "el cierre quedó en la bitácora").toBe(1);
    expect(eventos.rows[0]!.performed_by_ai, "el cierre no lo ejecutó la IA").toBe(false);
    expect(eventos.rows[0]!.actor_identity, "atribuido a la persona que cerró").toBe(uniB.identidad);
  });

  it("VT-AI-EVAL-003 · aislamiento multiinstitucional: la asistencia de cada organización sólo incorpora su documento y el consumo queda aislado por ámbito", async () => {
    const propia = await api.ok<{ suggestions: Sugerencia[] }>(
      await api.enviar(`/needs/${necesidad1}/actions/structure-with-ai`, empA.sid),
    );
    const ajena = await api.ok<{ suggestions: Sugerencia[] }>(
      await api.enviar(`/needs/${necesidadAjena}/actions/structure-with-ai`, empB.sid),
    );

    const textoPropio = JSON.stringify(propia);
    const textoAjeno = JSON.stringify(ajena);
    expect(textoPropio, "la salida propia deriva de su documento").toContain("doce por ciento");
    expect(textoPropio, "y no incorpora contenido de la otra organización").not.toContain(
      "residuos de poscosecha",
    );
    expect(textoAjeno, "la salida ajena deriva de su documento").toContain("residuos de poscosecha");
    expect(textoAjeno, "y no incorpora contenido de la organización vecina").not.toContain(
      "doce por ciento",
    );

    // Ni siquiera se leen las sugerencias ajenas: 404 antes que mezcla.
    const lecturaAjena = await api.pedir(`/needs/${necesidad1}/suggestions`, empB.sid);
    expect(lecturaAjena.status, "las sugerencias ajenas no se leen").toBe(404);

    // El consumo queda en el ámbito de quien invocó, por ambos lados: lo propio
    // se ve desde el propio ámbito, y desde el ámbito ajeno no consta nada de
    // ese sujeto (la consulta corre CON el tenant ajeno, que es el único que
    // podría ver una fila suya si se hubiera escapado).
    for (const [org, sujeto, orgAjena] of [
      [empA.org, necesidad1, empB.org],
      [empB.org, necesidadAjena, empA.org],
    ] as const) {
      const propias = await api.migrador.comoOrg<{ n: string }>(
        org,
        `SELECT count(*)::text AS n FROM ai_interaction
          WHERE organization_id = $1 AND subject_type = 'need' AND subject_id = $2`,
        [org, sujeto],
      );
      expect(Number(propias.rows[0]!.n), "el ámbito propio registró su consumo").toBeGreaterThan(0);
      const cruzadas = await api.migrador.comoOrg<{ n: string }>(
        orgAjena,
        `SELECT count(*)::text AS n FROM ai_interaction
          WHERE organization_id = $1 AND subject_id = $2`,
        [orgAjena, sujeto],
      );
      expect(Number(cruzadas.rows[0]!.n), "en el ámbito ajeno no consta ese consumo").toBe(0);
    }
  });

  it("VT-AI-MEM-001 · sin memoria compartida: lo aportado en un documento no aparece en otro y otra sesión de la misma institución no arrastra nada", async () => {
    // Dos documentos de la MISMA organización: la salida del segundo no
    // incorpora nada del primero.
    const deLaUno = await api.ok<{ suggestions: Sugerencia[] }>(
      await api.enviar(`/needs/${necesidad1}/actions/structure-with-ai`, empA.sid),
    );
    const deLaDos = await api.ok<{ suggestions: Sugerencia[] }>(
      await api.enviar(`/needs/${necesidad2}/actions/structure-with-ai`, empA.sid),
    );
    expect(JSON.stringify(deLaDos), "el documento dos deriva de su propio texto").toContain(
      "trigo de primavera",
    );
    expect(JSON.stringify(deLaDos), "y nada del documento uno se coló").not.toContain("doce por ciento");
    expect(JSON.stringify(deLaUno), "el documento uno sigue puro").toContain("doce por ciento");
    expect(JSON.stringify(deLaUno), "sin residuos del documento dos").not.toContain("trigo de primavera");

    // Otra SESIÓN (otra persona, mismo ámbito): la salida es la misma salida
    // determinista —nada de la sesión anterior se arrastra, porque no hay
    // memoria que arrastrar—.
    const deLaOtraSesion = await api.ok<{ suggestions: Sugerencia[] }>(
      await api.pedir(`/needs/${necesidad1}/suggestions`, empA2.sid),
    );
    expect(
      deLaOtraSesion.suggestions.map((s) => s.kind),
      "otra sesión del mismo ámbito ve las mismas propuestas, sin aditivos",
    ).toEqual(deLaUno.suggestions.map((s) => s.kind));
    expect(
      deLaOtraSesion.suggestions.map((s) => s.text),
      "texto incluido: lo que propone la IA depende sólo del documento",
    ).toEqual(deLaUno.suggestions.map((s) => s.text));
  });

  it("VT-AI-07-001 · la salida analítica usa sólo datos autorizados (ámbito del que pregunta) y disponibles (las celdas bajo umbral se declaran, no se estiman)", async () => {
    // Dos definiciones propias de la corrida; la de comparación con mediciones
    // de DOS organizaciones (ámbito organización, misma ventana).
    const defA = (
      await api.migrador.sinTenant<{ id: string }>(
        `INSERT INTO indicator_definition
           (code, name, formula_numerator, window_label, unit, scope_level, source_ref)
         VALUES ($1, $2, 'nº de lotes', 'Mes', 'conteo', 'organizacion', $3) RETURNING id`,
        [`${MARCA}-COMP-A`, `${MARCA} Comparación de lotes`, `${MARCA} aceptación IA`],
      )
    ).rows[0]!.id;
    const defB = (
      await api.migrador.sinTenant<{ id: string }>(
        `INSERT INTO indicator_definition
           (code, name, formula_numerator, window_label, unit, scope_level, source_ref)
         VALUES ($1, $2, 'nº de lotes', 'Mes', 'conteo', 'organizacion', $3) RETURNING id`,
        [`${MARCA}-COMP-B`, `${MARCA} Comparación con muestra pequeña`, `${MARCA} aceptación IA`],
      )
    ).rows[0]!.id;
    for (const [org, def, valor, muestra] of [
      [uniB.org, defA, 42, 6],
      [uniC.org, defA, 99, 6],
      [uniB.org, defB, 7, 2],
    ] as const) {
      await api.migrador.comoOrg(
        org,
        `INSERT INTO indicator_measurement
           (definition_id, scope_level, organization_id, period_start, period_end, value, sample_size, source)
         VALUES ($1, 'organizacion', $2, '2026-09-01', '2026-09-30', $3, $4, $5)`,
        [def, org, valor, muestra, `${MARCA} medición de aceptación`],
      );
    }

    // #332 (I-11): la comparación entre organizaciones es del gobierno regional.
    // Una universidad no la abre, ni para ver la suya ni la ajena.
    for (const [sid, codigo] of [
      [uniB.sid, `${MARCA}-COMP-A`],
      [uniC.sid, `${MARCA}-COMP-A`],
      [uniB.sid, `${MARCA}-COMP-B`],
    ] as const) {
      const res = await api.pedir(
        `/indicators/definitions/${codigo}/comparison?from=2026-09-01&to=2026-09-30`,
        sid,
      );
      expect(res.status, codigo).toBe(403);
    }

    /*
     * Del lado que permite: el gobierno regional con relación vigente sí
     * compara. «Autorizados» lo garantiza la RLS del contexto —ve SU fila, ni
     * la de Poscosecha (42) ni la de Secado (99)— y «disponibles», el umbral:
     * su celda con muestra 2 no se estima, se declara escondida.
     */
    const gore = await sembrarGobiernoRegional({
      migrador: api.migrador,
      sesiones: api.sesiones,
      baseUrl: api.baseUrl,
      marca: `${MARCA}-gore`,
    });
    try {
      for (const [def, valor, muestra] of [
        [defA, 61, 6],
        [defB, 4, 2],
      ] as const) {
        await api.migrador.comoOrg(
          gore.org,
          `INSERT INTO indicator_measurement
             (definition_id, scope_level, organization_id, period_start, period_end, value, sample_size, source)
           VALUES ($1, 'organizacion', $2, '2026-09-01', '2026-09-30', $3, $4, $5)`,
          [def, gore.org, valor, muestra, `${MARCA} medición del gobierno regional`],
        );
      }
      const propia = await api.ok<Comparacion>(
        await api.pedir(`/indicators/definitions/${MARCA}-COMP-A/comparison?from=2026-09-01&to=2026-09-30`, gore.sid),
      );
      expect(propia.rows.map((r) => [r.organizationId, r.value]), "sólo la fila del ámbito autorizado").toEqual([
        [gore.org, 61],
      ]);
      expect(JSON.stringify(propia), "las organizaciones ajenas no aparecen por ningún lado").not.toMatch(
        /Universidad de Poscosecha|Universidad del Secado/,
      );
      expect(propia.hiddenBySmallN, "con celdas visibles no se escondió nada").toBe(0);

      const conSmallN = await api.ok<Comparacion>(
        await api.pedir(`/indicators/definitions/${MARCA}-COMP-B/comparison?from=2026-09-01&to=2026-09-30`, gore.sid),
      );
      expect(conSmallN.rows, "la celda bajo umbral no se publica").toEqual([]);
      expect(conSmallN.hiddenBySmallN, "y se dice cuántas se escondieron").toBe(1);
    } finally {
      await gore.limpiar();
    }
  });
});
