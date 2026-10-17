/**
 * ACEPTACIÓN — IA: las recomendaciones de financiamiento conservan fuente
 * oficial, convocatoria y fecha de verificación, y las inferencias nunca se
 * presentan como decisiones oficiales; retrieval, índices semánticos, tools y
 * copiloto de Secretaría Técnica declarados pero no construidos
 * (VT-AI-10-001, VT-AI-10-002, VT-AI-SEC-002, VT-AI-RAG-001, VT-AI-TOOL-001,
 * VT-AI-11-001 · P0).
 *
 * Fuente de la obligación: definicion/ ANX-01 + ANX-02 (tests/aceptacion/
 * requisitos.json). Las aserciones se escriben contra el criterio, no contra
 * el código:
 *
 *   VT-AI-10-001 · «toda recomendación de financiamiento mantiene fuente
 *   oficial, convocatoria y fecha de verificación»: una pre-evaluación (la
 *   estimación, venga de origen «ia» o «manual») cuelga de UNA convocatoria
 *   concreta que expone fuente, dirección oficial y fecha de verificación; una
 *   convocatoria cuya verificación envejeció se marca como pendiente de
 *   reverificar en vez de presentarse como vigente.
 *
 *   VT-AI-10-002 · «la IA no presenta inferencias como decisiones oficiales de
 *   elegibilidad o adjudicación»: los resultados de una pre-evaluación son un
 *   catálogo disjunto de los oficiales —intentar «adjudicado» como estimación
 *   es validación—, la salida lleva el rótulo no vinculante en el propio dato
 *   (binding: false) y el resultado oficial exige fuente verificable y fecha,
 *   en una ruta aparte.
 *
 *   VT-AI-SEC-002 · «aplicar autorización antes o durante retrieval»: xfail
 *   #348. No existe subsistema de retrieval: lo único que cruza hacia el
 *   modelo es el documento de la necesidad del inquilino que pregunta. Misma
 *   causa documentada en scripts/trazabilidad-declarada.mjs que VT-AI-DAT-002.
 *
 *   VT-AI-RAG-001 · «los índices semánticos deben respetar scopes, visibilidad
 *   y permisos»: xfail #348. No hay índices semánticos (cero extensiones de
 *   vectores en las migraciones; misma ausencia que VT-M02-RF-004, decisión
 *   previa de infraestructura). Documentado en trazabilidad-declarada.mjs.
 *
 *   VT-AI-TOOL-001 · «cada agente dispone sólo de las herramientas necesarias
 *   para su función»: xfail #348. No existe tool calling en ninguna parte: la
 *   interacción es texto a texto y el catálogo de agentes (0024) no declara
 *   tools. El mínimo privilegio de herramientas no tiene sujeto todavía.
 *
 *   VT-AI-11-001 · «el Copiloto de Secretaría Técnica sólo usa información
 *   autorizada para esa función»: xfail #303. El agente AI-11 existe sólo como
 *   fila deshabilitada del catálogo 0024 —igual que los otros nueve que no son
 *   AI-01— y encima tropieza con la decisión 4-bis: hoy la Secretaría Técnica
 *   no lee el contenido privado de otras organizaciones. No hay copiloto que
 *   acotar.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createHash } from "node:crypto";
import { arrancar, type AplicacionDePrueba, type PersonaPropia } from "./arnes";

const MARCA = `ia3fom-${Date.now().toString(36)}`;

const hashSid = (sid: string) => createHash("sha256").update(sid, "utf8").digest("hex");

interface Envelope {
  error?: { code?: string; message?: string; correlationId?: string };
}
interface Convocatoria {
  id: string;
  name: string;
  sourceName: string | null;
  officialUrl: string;
  verifiedOn: string;
  closesOn: string | null;
  diasDesdeVerificacion: number | null;
  pendienteDeVerificacion: boolean;
}
interface PreEvaluacion {
  id: string;
  callId: string;
  callName: string | null;
  origin: string;
  outcome: string;
  rationale: string;
  callCloseOn: string | null;
  binding: boolean;
}
interface Postulacion {
  id: string;
  status: string;
  officialResult: string | null;
  resultSourceUrl: string | null;
  resultVerifiedOn: string | null;
  callOfficialUrl: string | null;
  callVerifiedOn: string | null;
}

/** Fechas relativas a HOY: la prueba no debe envejecer cuando pase el tiempo. */
const iso = (d: Date) => d.toISOString().slice(0, 10);
const HOY = iso(new Date());
const HACE_DIAS = (n: number) => iso(new Date(Date.now() - n * 86_400_000));
const EN_DIAS = (n: number) => iso(new Date(Date.now() + n * 86_400_000));
const VERIFICACION_VIEJA = HACE_DIAS(120);

describe("Aceptación IA — fomento: fuente, vigencia y decisión oficial; retrieval y agentes declarados", () => {
  let api: AplicacionDePrueba;
  /** Secretaría Técnica: mantiene el catálogo común y pre-evalúa lo propio. */
  let stC: PersonaPropia;
  let fuente = "";
  let instrumento = "";
  let convocatoriaFresca = "";
  let convocatoriaVieja = "";

  beforeAll(async () => {
    api = await arrancar(MARCA);
    stC = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Secretaría Técnica de Fomento",
      kind: "operador",
      rol: "gestor_regional",
    });
  });

  afterAll(async () => {
    try {
      await api.migrador.sinTenant(`DELETE FROM vt_session WHERE sid_hash = $1`, [hashSid(stC.sid)]);
      await api.migrador.comoOrg(stC.org, `DELETE FROM funding_prescreen WHERE organization_id = $1`, [stC.org]);
      await api.migrador.comoOrg(stC.org, `DELETE FROM funding_application WHERE organization_id = $1`, [stC.org]);
      // El catálogo (fuente/instrumento/convocatoria) es común a todas las
      // organizaciones: no lleva organization_id, se borra por identificador.
      for (const call of [convocatoriaFresca, convocatoriaVieja]) {
        await api.migrador.sinTenant(`DELETE FROM funding_call WHERE id = $1`, [call]);
      }
      await api.migrador.sinTenant(`DELETE FROM funding_instrument WHERE id = $1`, [instrumento]);
      await api.migrador.sinTenant(`DELETE FROM funding_source WHERE id = $1`, [fuente]);
      await api.migrador.comoOrg(stC.org, `DELETE FROM audit_event WHERE organization_id = $1`, [stC.org]);
      await api.migrador.comoOrg(stC.org, `DELETE FROM membership WHERE organization_id = $1`, [stC.org]);
      await api.migrador.sinTenant(`DELETE FROM vt_identity WHERE id = $1`, [stC.identidad]);
      await api.migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [stC.persona]);
      await api.migrador.sinTenant(`DELETE FROM organization WHERE id = $1`, [stC.org]);
    } finally {
      await api.cerrar();
    }
  });

  it("VT-AI-10-001 · la recomendación de financiamiento mantiene fuente oficial, convocatoria y fecha de verificación; la que envejece se marca", async () => {
    fuente = (
      await api.ok<{ id: string }>(
        await api.enviar("/funding/sources", stC.sid, {
          name: `${MARCA} Fondo de innovación regional`,
          kind: "estado",
          officialUrl: "https://www.corfo.cl",
          verifiedOn: HOY,
        }),
        201,
      )
    ).id;
    instrumento = (
      await api.ok<{ id: string }>(
        await api.enviar(`/funding/sources/${fuente}/instruments`, stC.sid, {
          name: `${MARCA} Instrumento de transferencia`,
          officialUrl: "https://www.corfo.cl/instrumento",
          verifiedOn: HOY,
        }),
        201,
      )
    ).id;
    convocatoriaFresca = (
      await api.ok<{ id: string }>(
        await api.enviar(`/funding/instruments/${instrumento}/calls`, stC.sid, {
          name: `${MARCA} Convocatoria 2026 fresca`,
          opensOn: HACE_DIAS(10),
          closesOn: EN_DIAS(60),
          officialUrl: "https://www.corfo.cl/convocatoria-2026",
          verifiedOn: HOY,
        }),
        201,
      )
    ).id;
    convocatoriaVieja = (
      await api.ok<{ id: string }>(
        await api.enviar(`/funding/instruments/${instrumento}/calls`, stC.sid, {
          name: `${MARCA} Convocatoria verificada hace meses`,
          opensOn: HACE_DIAS(200),
          closesOn: EN_DIAS(60),
          officialUrl: "https://www.corfo.cl/convocatoria-vieja",
          verifiedOn: VERIFICACION_VIEJA,
        }),
        201,
      )
    ).id;

    // El catálogo expone, por cada convocatoria, fuente + dirección oficial +
    // fecha de verificación y el cálculo de frescura (módulo funding/frescura).
    const listado = await api.ok<Convocatoria[]>(await api.pedir("/funding/calls", stC.sid));
    const fresca = listado.find((c) => c.id === convocatoriaFresca)!;
    expect(fresca.sourceName, "la fuente oficial acompaña a la convocatoria").toContain(
      "Fondo de innovación regional",
    );
    expect(fresca.officialUrl).toBe("https://www.corfo.cl/convocatoria-2026");
    expect(fresca.verifiedOn).toBe(HOY);
    expect(fresca.pendienteDeVerificacion, "verificada hoy: no pide reverificación").toBe(false);

    const vieja = listado.find((c) => c.id === convocatoriaVieja)!;
    expect(vieja.verifiedOn).toBe(VERIFICACION_VIEJA);
    expect(
      vieja.pendienteDeVerificacion,
      "una convocatoria con verificación de hace meses se marca: no se presenta como vigente",
    ).toBe(true);
    expect(vieja.diasDesdeVerificacion!, "y dice cuántos días cumplidos lleva").toBeGreaterThan(90);

    // La pre-evaluación (la recomendación) cuelga de una convocatoria concreta
    // y la respuesta trae los datos para ir a comprobarla.
    const estimacion = await api.ok<PreEvaluacion>(
      await api.enviar(`/funding/calls/${convocatoriaFresca}/prescreens`, stC.sid, {
        subjectType: "organization",
        subjectId: stC.org,
        origin: "ia",
        outcome: "probable",
        rationale:
          "La organización encaja con el objeto de la convocatoria: transferencia de tecnología de poscosecha.",
      }),
      201,
    );
    expect(estimacion.origin, "el origen de la estimación queda declarado").toBe("ia");
    expect(estimacion.callId, "la estimación cuelga de la convocatoria que la motiva").toBe(
      convocatoriaFresca,
    );

    // Al leerla, la convocatoria acompaña: nombre y cierre, para ir a
    // comprobar cuál es y cuándo se mira (RF-003 de la pantalla).
    const leidas = await api.ok<PreEvaluacion[]>(
      await api.pedir(`/funding/prescreens?subjectType=organization&subjectId=${stC.org}`, stC.sid),
    );
    const guardada = leidas.find((p) => p.id === estimacion.id)!;
    expect(guardada.callName).toContain("Convocatoria 2026 fresca");
    expect(guardada.callCloseOn).toBe(EN_DIAS(60));
    expect(
      JSON.stringify(guardada),
      "sin procedencia no hay recomendación que mostrar",
    ).toContain("Convocatoria 2026 fresca");
  });

  it("VT-AI-10-002 · las inferencias no se presentan como decisiones oficiales: catálogos disjuntos, rótulo no vinculante y resultado oficial aparte", async () => {
    // Negativo: «adjudicado» como pre-evaluación es validación —una estimación
    // no vincula a nadie y el mensaje dice dónde va lo oficial—.
    const comoEstimacion = await api.enviar(
      `/funding/calls/${convocatoriaFresca}/prescreens`,
      stC.sid,
      {
        subjectType: "organization",
        subjectId: stC.org,
        origin: "ia",
        outcome: "adjudicado",
        rationale: "Intento de colar un veredicto como si fuera una estimación sin valor.",
      },
    );
    expect(comoEstimacion.status, "un resultado oficial no cabe en una pre-evaluación").toBe(400);
    expect(((await comoEstimacion.json()) as Envelope).error?.message ?? "").toMatch(
      /no es una decisión|no vincula|resultado oficial/i,
    );

    // Positivo (lado estimación): la salida admite dudas y lleva el rótulo no
    // vinculante en el propio dato.
    const estimacion = await api.ok<PreEvaluacion>(
      await api.enviar(`/funding/calls/${convocatoriaFresca}/prescreens`, stC.sid, {
        subjectType: "organization",
        subjectId: stC.org,
        origin: "ia",
        outcome: "requiere_revision",
        rationale:
          "Falta el antecedente de facturación para estimar con fundamento; una persona debe revisarlo.",
      }),
      201,
    );
    expect(estimacion.outcome).toBe("requiere_revision");
    expect(estimacion.binding, "la inferencia se identifica como no vinculante").toBe(false);

    // Positivo (lado oficial): el resultado oficial vive en otra ruta y exige
    // fuente verificable y fecha. Primero la postulación y su presentación…
    const postulada = await api.ok<Postulacion>(
      await api.enviar(`/funding/calls/${convocatoriaFresca}/applications`, stC.sid, {
        title: `${MARCA} Postulación de transferencia`,
      }),
      201,
    );
    const presentada = await api.ok<Postulacion>(
      await api.enviar(`/funding/applications/${postulada.id}/actions/submit`, stC.sid, {
        submittedOn: HOY,
        reference: "EXP-2026-0001",
      }),
    );
    expect(presentada.status, "la postulación queda presentada").toBe("presentada");

    // …y el intento de registrar una ESTIMACIÓN como resultado oficial también
    // se corta por el otro lado.
    const oficialComoEstimacion = await api.enviar(
      `/funding/applications/${postulada.id}/actions/record-result`,
      stC.sid,
      { result: "probable", sourceUrl: "https://www.corfo.cl/r", verifiedOn: HOY },
    );
    expect(oficialComoEstimacion.status, "una estimación no se registra como resultado oficial").toBe(
      400,
    );

    const oficial = await api.ok<Postulacion>(
      await api.enviar(`/funding/applications/${postulada.id}/actions/record-result`, stC.sid, {
        result: "adjudicado",
        sourceUrl: "https://www.corfo.cl/resultados/2026",
        verifiedOn: HOY,
      }),
    );
    expect(oficial.officialResult).toBe("adjudicado");
    expect(oficial.resultSourceUrl).toBe("https://www.corfo.cl/resultados/2026");
    expect(oficial.resultVerifiedOn).toBe(HOY);
    expect(
      oficial.resultVerifiedOn !== null && oficial.resultSourceUrl !== null,
      "la decisión oficial viaja SIEMPRE con fuente y fecha de verificación",
    ).toBe(true);
  });

  it.skip("VT-AI-SEC-002 · aplicar autorización antes o durante retrieval (xfail #348 · no existe retrieval)", () => {
    // No hay subsistema de recuperación (retrieval/RAG): lo único que cruza
    // hacia el modelo es el texto de la necesidad del inquilino que pregunta.
    // Declarado en scripts/trazabilidad-declarada.mjs, cerrado junto a
    // VT-AI-DAT-002 con el mismo motivo: construir el filtro «antes de
    // recuperar» sobre una recuperación que no existe sería teatro. La base
    // ejecutable de hoy —la IA sólo lee el documento propio, bajo el permiso
    // del invocante— se ancla en ia-ambito-y-proveniencia.test.ts. El día que
    // exista retrieval, esta prueba medirá el filtro ANTES de construir el
    // contexto, con escenario positivo y negativo.
    expect.unreachable("Pendiente: subsistema de retrieval; hoy la IA sólo lee el documento del propio tenant");
  });

  it.skip("VT-AI-RAG-001 · los índices semánticos deben respetar scopes, visibilidad y permisos (xfail #348 · no hay índices semánticos)", () => {
    // Cero extensiones de vectores en las migraciones: no hay índice que
    // herede ámbito, visibilidad ni permisos. Misma ausencia que VT-M02-RF-004
    // (búsqueda semántica), con decisión previa de infraestructura declarada en
    // scripts/trazabilidad-declarada.mjs. La obligación exige, para cuando el
    // índice exista: conservar ámbito/visibilidad/clasificación por fragmento,
    // filtrar por permiso ANTES de calcular similitud, actualizar al cambiar la
    // visibilidad y retirar fragmentos al eliminar el objeto origen.
    expect.unreachable("Pendiente: índices semánticos con ámbito; hoy no hay ningún índice");
  });

  it.skip("VT-AI-TOOL-001 · cada agente dispone sólo de las herramientas necesarias para su función (xfail #348 · no hay tool calling)", () => {
    // Los agentes NO tienen herramientas: la interacción es una llamada de
    // texto a texto y el catálogo de agentes (migración 0024: code, name,
    // purpose, enabled, provider, model, hitl_level, prompt_version) no
    // declara tools ni existe registro de tool registry (VT-ES-0069). Sin
    // herramientas no hay mínimo privilegio de herramientas que medir; el de
    // datos sí existe y se mide en VT-AI-PRIV-001. Cuando exista tool calling:
    // un agente sólo invoca las tools declaradas para su función, la
    // invocación fuera de alcance se rechaza y queda registrada, y el catálogo
    // por agente es configuración versionada.
    expect.unreachable("Pendiente: tool registry por agente; hoy los agentes no disponen de tools");
  });

  it.skip("VT-AI-11-001 · el Copiloto de Secretaría Técnica sólo usa información autorizada para esa función (xfail #303 · el agente AI-11 no está construido)", () => {
    // El catálogo 0024 siembra AI-11 «Copiloto Secretaría Técnica» con
    // enabled=false y sin implementación —igual que los otros nueve agentes
    // que no son AI-01 (#303, decisión del dueño sobre qué agente sigue). Y
    // aun construido, hoy la Secretaría Técnica no lee el contenido privado de
    // otras organizaciones (decisión 4-bis), que es la materia prima que este
    // requisito quiere acotar. No hay copiloto cuyo ámbito se pueda medir;
    // cuando exista: sólo recupera dentro del mandato funcional de la
    // Secretaría Técnica, no toca contenido privado fuera de él, sus tools
    // están acotadas y cada consulta queda registrada con el ámbito aplicado.
    expect.unreachable("Pendiente: construir el agente AI-11 (copiloto) y su ámbito de recuperación");
  });
});
