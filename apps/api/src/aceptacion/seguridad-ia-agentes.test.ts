/**
 * ACEPTACIÓN — Seguridad: los agentes de IA no elevan el acceso, las tools
 * verifican autorización, el proveedor lo elige la política y el interruptor
 * de incidente corta en caliente (VT-SEC-AI-001..005 · P0).
 *
 * Fuente de la obligación: definicion/ ANX-01 + ANX-02 (tests/aceptacion/
 * requisitos.json). Las aserciones se escriben contra el criterio, no contra
 * el código:
 *
 *   VT-SEC-AI-001 · «los agentes no disponen de acceso superior al contexto
 *   autorizado»: pedir asistencia sobre una necesidad AJENA responde el mismo
 *   404 que una inexistente — el agente no ve más que quien lo invoca.
 *   VT-SEC-AI-002 · «filtros de autorización antes o durante retrieval»: las
 *   sugerencias sólo se leen donde la necesidad misma se leería; la ajena da
 *   404 indistinguible ANTES de tocar el retrieval.
 *   VT-SEC-AI-003 · «las tools verifican autorización independientemente del
 *   modelo»: la suite corre con el adaptador de pruebas (AI_PROVIDER=mock) y
 *   las tools siguen negando lo que la política niega — la comprobación es de
 *   la herramienta, no del modelo que haya detrás.
 *   VT-SEC-AI-004 · «seleccionar proveedor/modelo según sensibilidad y
 *   política»: quien pide no elige proveedor; el registro de consumo queda con
 *   el proveedor/modelo de la POLÍTICA (el configurado), aunque el cuerpo de
 *   la petición pida otro.
 *   VT-SEC-AI-005 · «permitir deshabilitar agente, modelo, integración IA o
 *   tool ante incidente»: con el agente apagado (ai_agent.enabled=false, la
 *   acción del operador autorizado) la asistencia deja de responder 200 y pasa
 *   a 503 VT_AI_PROVIDER_UNAVAILABLE, con su registro en la bitácora; al
 *   reencender, vuelve.
 *
 * Corpus C1: Rodrigo (Agrícola, empresa) y María/Carla (universidades).
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { randomUUID } from "node:crypto";
import { arrancar, type AplicacionDePrueba } from "./arnes";
import {
  MARIA_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  ORG_UNACH,
  ORG_AGRICOLA_LAS_VEGAS,
  ORG_UBB,
  RODRIGO_VT_IDENTITY,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  CARLA_VT_IDENTITY,
  MEMBERSHIP_CARLA_UBB,
} from "../mocks/mock-corpus";

const MARCA = `seg3-${Date.now().toString(36)}`;

interface Envelope {
  error?: { code?: string; message?: string; correlationId?: string };
}
interface Sugerencia {
  suggestionId: string;
  kind: string;
  text: string;
}

describe("Aceptación Seguridad — VT-SEC-AI-001..005", () => {
  let api: AplicacionDePrueba;
  const SID_RODRIGO = randomUUID();
  const SID_MARIA = randomUUID();
  const SID_CARLA = randomUUID();

  /** La necesidad de Rodrigo sobre la que se piden y aplican sugerencias. */
  let necesidad: string;

  const cuerpoComparable = async (res: Response) => {
    const texto = JSON.stringify((await res.json()) as Envelope);
    return texto.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "<id>");
  };

  beforeAll(async () => {
    api = await arrancar(MARCA);
    await api.acuñarSesion(SID_RODRIGO, {
      identityId: RODRIGO_VT_IDENTITY,
      displayName: "Rodrigo Pérez",
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });
    await api.acuñarSesion(SID_MARIA, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
      role: "gestor_institucional",
    });
    await api.acuñarSesion(SID_CARLA, {
      identityId: CARLA_VT_IDENTITY,
      displayName: "Carla Muñoz",
      organizationId: ORG_UBB,
      membershipId: MEMBERSHIP_CARLA_UBB,
      role: "gestor_institucional",
    });
    necesidad = (
      await api.ok<{ id: string }>(
        await api.enviar("/needs", SID_RODRIGO, {
          // Calidad en origen: comuna del catálogo (San Carlos) y sector.
          communeCut: "16301", sectorCode: "salud",
          title: `${MARCA} asistencia de poscosecha`,
          description: "Queremos ordenar la poscosecha con apoyo de IA.",
        }),
        201,
      )
    ).id;
  });

  afterAll(async () => {
    // La necesidad cae con sus sugerencias (cascada); el consumo de IA de la
    // corrida se retira; el agente se reenciera si algo quedó apagado. Los
    // audit_event quedan: append-only.
    await api.migrador.comoOrg(
      ORG_AGRICOLA_LAS_VEGAS,
      `DELETE FROM ai_interaction WHERE subject_type = 'need' AND subject_id = $1`,
      [necesidad],
    );
    await api.migrador.comoOrg(
      ORG_AGRICOLA_LAS_VEGAS,
      `DELETE FROM field_origin WHERE subject_id = $1`,
      [necesidad],
    );
    await api.migrador.comoOrg(
      ORG_AGRICOLA_LAS_VEGAS,
      `DELETE FROM need WHERE id = $1`,
      [necesidad],
    );
    await api.migrador.sinTenant(`UPDATE ai_agent SET enabled = true WHERE code = 'AI-01'`);
    await api.cerrar();
  });

  it("VT-SEC-AI-001 · el dueño obtiene sugerencias (positivo) y el agente no abre la ajena (negativo)", async () => {
    const asistencia = await api.ok<{ suggestions: Sugerencia[] }>(
      await api.enviar(`/needs/${necesidad}/actions/structure-with-ai`, SID_RODRIGO),
    );
    expect(asistencia.suggestions.length, "la IA asistió al dueño").toBeGreaterThan(0);

    for (const [quien, sid] of [["María (UnACh)", SID_MARIA], ["Carla (UBB)", SID_CARLA]] as const) {
      const ajena = await api.enviar(`/needs/${necesidad}/actions/structure-with-ai`, sid);
      const inventada = await api.enviar(`/needs/${randomUUID()}/actions/structure-with-ai`, sid);
      expect(ajena.status, `${quien}: la IA no se dispara sobre la ajena`).toBe(404);
      expect(
        await cuerpoComparable(ajena),
        `${quien}: el 404 es indistinguible del de una inexistente — el agente no sabe que existe`,
      ).toBe(await cuerpoComparable(inventada));
    }
  });

  it("VT-SEC-AI-002 · las sugerencias se leen donde la necesidad se lee (positivo) y la ajena da 404 antes del retrieval (negativo)", async () => {
    const propias = await api.ok<{ suggestions: Sugerencia[] }>(
      await api.pedir(`/needs/${necesidad}/suggestions`, SID_RODRIGO),
    );
    expect(propias.suggestions.length, "el dueño lee sus sugerencias").toBeGreaterThan(0);

    const ajena = await api.pedir(`/needs/${necesidad}/suggestions`, SID_MARIA);
    const inventada = await api.pedir(`/needs/${randomUUID()}/suggestions`, SID_MARIA);
    expect(ajena.status, "las sugerencias de la ajena no se leen").toBe(404);
    expect(await cuerpoComparable(ajena)).toBe(await cuerpoComparable(inventada));
  });

  it("VT-SEC-AI-003 · con el proveedor mock, las tools verifican autorización igual: apply-suggestion niega la ajena (negativo) y aplica en la propia (positivo)", async () => {
    // La suite corre con el adaptador de pruebas: la autorización la ejerce la
    // tool, no el modelo que haya detrás.
    expect(process.env.AI_PROVIDER, "esta corrida usa el adaptador de pruebas").toBe("mock");

    // Positivo: el dueño aplica una sugerencia suya.
    const sugerencias = await api.ok<{ suggestions: Sugerencia[] }>(
      await api.pedir(`/needs/${necesidad}/suggestions`, SID_RODRIGO),
    );
    const aplicada = await api.ok(
      await api.enviar(`/needs/${necesidad}/actions/apply-suggestion`, SID_RODRIGO, {
        suggestionId: sugerencias.suggestions[0]!.suggestionId,
        finalText: sugerencias.suggestions[0]!.text,
        disposition: "applied",
      }),
    );
    expect(aplicada, "la tool aplicó la sugerencia en la propia").toBeTruthy();

    // Negativo: la misma tool sobre la necesidad ajena — mismo 404 que si el
    // id fuera inventado, con un suggestionId robado de la necesidad de Rodrigo.
    const ajena = await api.enviar(`/needs/${necesidad}/actions/apply-suggestion`, SID_MARIA, {
      suggestionId: sugerencias.suggestions[0]!.suggestionId,
      finalText: "texto impuesto desde afuera",
      disposition: "applied",
    });
    const inventada = await api.enviar(`/needs/${randomUUID()}/actions/apply-suggestion`, SID_MARIA, {
      suggestionId: sugerencias.suggestions[0]!.suggestionId,
      finalText: "texto impuesto desde afuera",
      disposition: "applied",
    });
    expect(ajena.status, "apply-suggestion no toca la ajena aunque el id de sugerencia sea real").toBe(404);
    expect(await cuerpoComparable(ajena)).toBe(await cuerpoComparable(inventada));
  });

  it("VT-SEC-AI-004 · el proveedor/modelo los fija la política, no la petición: pedir 'gemini' no cambia lo registrado", async () => {
    // El cuerpo pide otro proveedor y modelo. Si la selección la hiciera quien
    // pide, el registro de consumo diría 'gemini'.
    const asistencia = await api.ok<{ suggestions: Sugerencia[] }>(
      await api.enviar(`/needs/${necesidad}/actions/structure-with-ai`, SID_RODRIGO, {
        provider: "gemini",
        model: "gemini-2.5-pro",
      }),
    );
    expect(asistencia.suggestions.length, "la asistencia sigue respondiendo").toBeGreaterThan(0);

    // El registro de consumo lleva el proveedor/modelo de la POLÍTICA (la
    // configuración del despliegue), no lo que el cuerpo mandó.
    const consumo = await api.migrador.comoOrg<{ provider: string; model: string }>(
      ORG_AGRICOLA_LAS_VEGAS,
      `SELECT provider, model FROM ai_interaction
        WHERE subject_type = 'need' AND subject_id = $1 AND outcome = 'ok'
        ORDER BY id DESC LIMIT 1`,
      [necesidad],
    );
    expect(consumo.rows.length, "hay registro de consumo de la llamada").toBe(1);
    expect(
      consumo.rows[0]!.provider,
      "el proveedor registrado es el de la política, no el pedido en el cuerpo",
    ).not.toBe("gemini");
    expect(consumo.rows[0]!.provider, "el proveedor registrado es el configurado (mock en pruebas)").toBe(
      "mock",
    );
  });

  it("VT-SEC-AI-005 · apagar el agente corta la asistencia en caliente y deja registro; al reencender vuelve (positivo)", async () => {
    // La acción del operador autorizado: el catálogo de agentes sólo lo escribe
    // la migración, así que el interruptor se acciona contra la base (mismo
    // acto que haría el operador en un incidente).
    await api.migrador.sinTenant(`UPDATE ai_agent SET enabled = false WHERE code = 'AI-01'`);
    try {
      const cortada = await api.enviar(`/needs/${necesidad}/actions/structure-with-ai`, SID_RODRIGO);
      expect(cortada.status, "con el agente apagado la asistencia no responde").toBe(503);
      const cuerpo = (await cortada.json()) as Envelope;
      expect(cuerpo.error?.code, "el 503 nombra el código de indisponibilidad").toBe(
        "VT_AI_PROVIDER_UNAVAILABLE",
      );

      // Trazabilidad: la bitácora registra que se pidió asistencia y no vino.
      const bitacora = await api.migrador.comoOrg<{ event_type: string; detail: Record<string, unknown> }>(
        ORG_AGRICOLA_LAS_VEGAS,
        `SELECT event_type, detail FROM audit_event
          WHERE subject_type = 'need' AND subject_id = $1 AND event_type = 'AiAssistanceUnavailable'
          ORDER BY id DESC LIMIT 1`,
        [necesidad],
      );
      expect(bitacora.rows.length, "el corte queda en la bitácora").toBe(1);
    } finally {
      // El incidente pasó: se reenciende para no dejar la plataforma cortada.
      await api.migrador.sinTenant(`UPDATE ai_agent SET enabled = true WHERE code = 'AI-01'`);
    }

    const restaurada = await api.enviar(`/needs/${necesidad}/actions/structure-with-ai`, SID_RODRIGO);
    expect(restaurada.status, "al reencender, la asistencia vuelve").toBe(200);
  });
});
