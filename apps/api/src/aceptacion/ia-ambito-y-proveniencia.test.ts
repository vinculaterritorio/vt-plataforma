/**
 * ACEPTACIÓN — IA: la IA obedece la autorización de quien la invoca, no
 * sobrescribe datos declarados y su única fuente de información respeta los
 * ámbitos (VT-AI-IAM-001, VT-AI-DAT-001, VT-AI-DAT-002 · P0).
 *
 * Fuente de la obligación: definicion/ ANX-01 + ANX-02 (tests/aceptacion/
 * requisitos.json). Las aserciones se escriben contra el criterio, no contra
 * el código:
 *
 *   VT-AI-IAM-001 · «la IA debe obedecer los permisos, ámbitos y contexto de
 *   autorización del usuario o proceso que la invoca»: pedir asistencia sobre
 *   lo propio funciona y se anota bajo el ámbito del invocante; pedirla sobre
 *   lo ajeno es un 404 indistinguible antes de que la IA exista; pedirla con
 *   un rol sin el permiso de edición es un 403 de policy. La máquina nunca
 *   se abre un ámbito que la persona no tiene.
 *
 *   VT-AI-DAT-001 · «la IA no debe sobrescribir silenciosamente datos
 *   declarados o validados»: tras pedir asistencia, la necesidad declarada
 *   queda EXACTAMENTE igual; las sugerencias son propuestas con identificador
 *   que sólo se convierten en dato cuando una persona las aplica —y ese acto
 *   humano es el que queda en la bitácora, con su autor y sin bandera de IA.
 *
 *   VT-AI-DAT-002 · «la recuperación de información para IA debe respetar
 *   ámbitos y permisos»: xfail documentado. No existe subsistema de
 *   recuperación (retrieval/RAG): lo único que cruza hacia el modelo es el
 *   documento de la necesidad del inquilino que pregunta — declarado en
 *   scripts/trazabilidad-declarada.mjs, donde se cierra junto a VT-SEC-AI-002
 *   con el motivo escrito. El `it` ejecutable ancla lo demostrable: la única
 *   información que ve la IA es la del documento propio y bajo el permiso del
 *   invocante; el día que exista retrieval, el skip se convierte en su prueba.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createHash, randomUUID } from "node:crypto";
import { arrancar, type AplicacionDePrueba, type PersonaPropia } from "./arnes";

const MARCA = `iam2ai-${Date.now().toString(36)}`;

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

const hashSid = (sid: string) => createHash("sha256").update(sid, "utf8").digest("hex");

describe("Aceptación IA — VT-AI-IAM-001 · VT-AI-DAT-001 · VT-AI-DAT-002", () => {
  let api: AplicacionDePrueba;
  let empA: PersonaPropia;
  let uniB: PersonaPropia;
  let operC: PersonaPropia;
  let necesidadId = "";
  const TEXTO_DECLARADO =
    "Se pierde fruta entre el packing y el despacho de la planta. La merma supera el diez por ciento en temporada alta.";

  beforeAll(async () => {
    api = await arrancar(MARCA);
    empA = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Empresa A",
      kind: "empresa",
      rol: "representante_empresarial",
    });
    uniB = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Universidad B",
      kind: "universidad",
      rol: "gestor_institucional",
    });
    operC = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Secretaría C",
      kind: "operador",
      rol: "gestor_regional",
    });
  });

  afterAll(async () => {
    const sids = [empA.sid, uniB.sid, operC.sid];
    try {
      for (const sid of sids) {
        await api.migrador.sinTenant(`DELETE FROM vt_session WHERE sid_hash = $1`, [hashSid(sid)]);
      }
      for (const p of [empA, uniB, operC]) {
        // Las sugerencias se reemplazan en cada asistencia y mueren con la
        // necesidad; el consumo de IA y la bitácora se retiran con la corrida.
        await api.migrador.comoOrg(p.org, `DELETE FROM ai_interaction WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM ai_suggestion WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM need WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM field_origin WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoIdentidad(
          p.identidad,
          `DELETE FROM privacy_request WHERE vt_identity_id = $1`,
          [p.identidad],
        );
        await api.migrador.comoOrg(p.org, `DELETE FROM audit_event WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM membership WHERE organization_id = $1`, [p.org]);
        await api.migrador.sinTenant(`DELETE FROM vt_identity WHERE id = $1`, [p.identidad]);
        await api.migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [p.persona]);
        await api.migrador.sinTenant(`DELETE FROM organization WHERE id = $1`, [p.org]);
      }
      await api.migrador.sinTenant(
        `DELETE FROM vt_session WHERE active_membership_id = ANY($1::uuid[])`,
        [[empA.membresia, uniB.membresia, operC.membresia]],
      );
      await api.migrador.sinTenant(
        `DELETE FROM auth_event WHERE vt_identity_id = ANY($1::uuid[])`,
        [[empA.identidad, uniB.identidad, operC.identidad]],
      );
    } finally {
      await api.cerrar();
    }
  });

  it("VT-AI-IAM-001 · la asistencia obedece al invocante: la propia funciona y se anota en su ámbito; la ajena no existe (positivo + negativo)", async () => {
    const creada = await api.ok<{ id: string }>(
      await api.enviar("/needs", empA.sid, {
        // Calidad en origen: comuna del catálogo (San Carlos) y sector.
        communeCut: "16301", sectorCode: "salud",
        title: `${MARCA} asistencia de estructuración`,
        description: TEXTO_DECLARADO,
      }),
      201,
    );
    necesidadId = creada.id;

    // El invocante con permiso: 200 y sugerencias.
    const asistencia = await api.ok<{ suggestions: Sugerencia[] }>(
      await api.enviar(`/needs/${necesidadId}/actions/structure-with-ai`, empA.sid),
    );
    expect(asistencia.suggestions.length, "la IA respondió a quien puede").toBeGreaterThan(0);

    // El consumo queda anotado bajo el ámbito del INVOCANTE.
    const interacciones = await api.migrador.comoOrg<{
      organization_id: string;
      subject_id: string;
      outcome: string;
      purpose: string;
    }>(
      empA.org,
      `SELECT organization_id, subject_id, outcome, purpose FROM ai_interaction
        WHERE subject_type = 'need' AND subject_id = $1`,
      [necesidadId],
    );
    expect(interacciones.rows.length, "la interacción quedó registrada").toBeGreaterThan(0);
    expect(interacciones.rows[0]!.organization_id, "registrada en el ámbito de quien invocó").toBe(empA.org);
    expect(interacciones.rows[0]!.outcome).toBe("ok");

    // Y la bitácora de dominio registra el acto con el agente que atendió.
    const eventos = await api.migrador.comoOrg<{ event_type: string; detail: { agentCode?: string } }>(
      empA.org,
      `SELECT event_type, detail FROM audit_event
        WHERE subject_type = 'need' AND subject_id = $1 AND event_type = 'AiAssistanceRequested'`,
      [necesidadId],
    );
    expect(eventos.rows.length, "el pedido de asistencia queda en la bitácora").toBe(1);
    expect(eventos.rows[0]!.detail.agentCode, "con el código del agente que atendió").toBeTruthy();

    // La ajena no llega a la IA: 404 indistinguible de una necesidad inventada.
    const ajena = await api.enviar(`/needs/${necesidadId}/actions/structure-with-ai`, uniB.sid);
    const inventada = await api.enviar(`/needs/${randomUUID()}/actions/structure-with-ai`, uniB.sid);
    expect(ajena.status, "gastar IA sobre lo ajeno se corta en la puerta").toBe(404);
    expect(inventada.status, "la inventada responde igual").toBe(404);
    const leerAjena = await api.pedir(`/needs/${necesidadId}/suggestions`, uniB.sid);
    expect(leerAjena.status, "ni siquiera las sugerencias ajenas se leen").toBe(404);

    // El rol sin permiso de edición recibe 403 aunque el objeto sea visible:
    // la policy decide antes que el ámbito.
    const porRol = await api.enviar(`/needs/${necesidadId}/actions/structure-with-ai`, operC.sid);
    expect(porRol.status, "un gestor regional no estructura necesidades").toBe(403);
    expect(((await porRol.json()) as Envelope).error?.code).toBe("VT_AUTH_FORBIDDEN");
  });

  it("VT-AI-DAT-001 · la asistencia no toca lo declarado: sólo una persona aplica una sugerencia y el acto queda atribuido (positivo + negativo)", async () => {
    // Declarado antes de la IA.
    const antes = await api.ok<{ title: string; description: string }>(
      await api.pedir(`/needs/${necesidadId}`, empA.sid),
    );

    // La IA propone.
    await api.ok<{ suggestions: Sugerencia[] }>(
      await api.enviar(`/needs/${necesidadId}/actions/structure-with-ai`, empA.sid),
    );

    // Lo declarado sigue EXACTAMENTE igual: nada se sobrescribió en silencio.
    const despues = await api.ok<{ title: string; description: string }>(
      await api.pedir(`/needs/${necesidadId}`, empA.sid),
    );
    expect(despues.title, "el título declarado no lo tocó la IA").toBe(antes.title);
    expect(despues.description, "la descripción declarada no la tocó la IA").toBe(antes.description);

    // Las sugerencias esperan disposición: son propuestas, no datos.
    const sugerencias = await api.ok<{ suggestions: Sugerencia[] }>(
      await api.pedir(`/needs/${necesidadId}/suggestions`, empA.sid),
    );
    const aplicable = sugerencias.suggestions.find((s) => s.field === "description");
    expect(aplicable, "hay una sugerencia aplicable a la descripción").toBeDefined();

    // La persona aplica la sugerencia: AHORA sí cambia el dato, por acto
    // humano y con su autoría.
    await api.ok(
      await api.enviar(`/needs/${necesidadId}/actions/apply-suggestion`, empA.sid, {
        suggestionId: aplicable!.suggestionId,
        finalText: aplicable!.text,
        disposition: "applied",
      }),
    );
    const aplicada = await api.ok<{ description: string }>(await api.pedir(`/needs/${necesidadId}`, empA.sid));
    expect(aplicada.description, "el cambio existe porque una persona lo aplicó").toBe(aplicable!.text);

    // El acto humano queda en la bitácora con su identidad y sin bandera de IA.
    const evento = await api.migrador.comoOrg<{ event_type: string; actor_identity: string; performed_by_ai: boolean }>(
      empA.org,
      `SELECT event_type, actor_identity, performed_by_ai FROM audit_event
        WHERE subject_type = 'need' AND subject_id = $1 AND event_type LIKE 'SuggestionApplied%'
        ORDER BY id`,
      [necesidadId],
    );
    expect(evento.rows.length, "la aplicación quedó registrada").toBeGreaterThan(0);
    expect(evento.rows[0]!.actor_identity, "atribuida a la persona que aplicó").toBe(empA.identidad);
    expect(evento.rows[0]!.performed_by_ai, "no marcada como hecho de la máquina").toBe(false);

    // Y el origen del campo declara de dónde salió: la trazabilidad del dato
    // distingue lo declarado de lo sugerido.
    const origen = await api.migrador.comoOrg<{ origin: string; field: string }>(
      empA.org,
      `SELECT origin, field FROM field_origin
        WHERE subject_type = 'need' AND subject_id = $1 AND field = 'description'`,
      [necesidadId],
    );
    expect(origen.rows.length, "el campo aplicado declara su origen").toBeGreaterThan(0);
  });

  it.skip("VT-AI-DAT-002 · la recuperación de información para IA debe respetar ámbitos y permisos (xfail #348 · no existe retrieval)", () => {
    // Declarado en scripts/trazabilidad-declarada.mjs: la familia AI habla de
    // retrieval e índices semánticos, y en este producto NO HAY retrieval — la
    // única información que cruza hacia el modelo es el texto de la necesidad
    // del inquilino que pregunta (misma causa que VT-SEC-AI-002, cerradas
    // juntas). Construir el filtro de autorización «antes de recuperar» sobre
    // una recuperación que no existe sería teatro. El día que exista el
    // índice/retrieval, esta prueba medirá que la recuperación filtra POR
    // ámbito antes de devolver contexto al modelo (positivo: lo propio
    // visible; negativo: lo ajeno jamás entra al prompt).
    expect.unreachable("Pendiente: subsistema de retrieval; hoy la IA sólo lee el documento del propio tenant");
  });

  it("VT-AI-DAT-002 · lo demostrable hoy: la única información que ve la IA es el documento del inquilino que pregunta, bajo su permiso", async () => {
    // La primera sugerencia se deriva del PRIMER enunciado del texto declarado
    // de ESTA necesidad: el modelo vio el documento propio y nada más.
    const sugerencias = await api.ok<{ suggestions: Sugerencia[] }>(
      await api.pedir(`/needs/${necesidadId}/suggestions`, empA.sid),
    );
    const sintesis = sugerencias.suggestions.find((s) => s.kind === "Síntesis del problema");
    expect(sintesis, "la síntesis del problema existe").toBeDefined();
    expect(
      sintesis!.text,
      "la salida de la IA deriva del texto de la necesidad del invocante (primer enunciado)",
    ).toContain("Se pierde fruta entre el packing y el despacho de la planta.");

    // El inquilino ajeno no genera consumo: su intento murió en 404 antes de
    // la IA, y en su ámbito no consta interacción alguna sobre ese objeto.
    const ajena = await api.migrador.comoOrg<{ n: string }>(
      uniB.org,
      `SELECT count(*)::text AS n FROM ai_interaction
        WHERE subject_type = 'need' AND subject_id = $1`,
      [necesidadId],
    );
    expect(Number(ajena.rows[0]!.n), "el intento ajeno no dejó consumo registrado").toBe(0);

    // Y el consumo del propio inquilino apunta sólo a su documento.
    const propias = await api.migrador.comoOrg<{ n: string }>(
      empA.org,
      `SELECT count(*)::text AS n FROM ai_interaction
        WHERE organization_id = $1 AND subject_id = $2`,
      [empA.org, necesidadId],
    );
    expect(Number(propias.rows[0]!.n), "el invocante propio sí tiene su consumo anotado").toBeGreaterThan(0);
  });
});
