/**
 * VT-M12-RF-005 «Registrar proveedor, modelo y consumo cuando corresponda» — la
 * mitad de LECTURA.
 *
 * `GET /needs/ai/usage` existe, devuelve el consumo agregado por agente,
 * proveedor, modelo y desenlace, y hasta hoy no lo llamaba nadie: el gasto en IA
 * sólo se veía entrando a psql, que para quien paga es no verlo. Un registro de
 * consumo que nadie puede consultar no informa ninguna decisión, que es lo único
 * para lo que existe.
 *
 * ─── La regla que gobierna este archivo entero ──────────────────────────────
 *
 * **NULL no es cero.** El registro guarda `total_tokens` en NULL cuando el
 * proveedor no declara consumo —con `AI_PROVIDER=mock` es SIEMPRE— y la suma de
 * NULLs en PostgreSQL es NULL, no 0. «No lo sabemos» y «no consumió» son dos
 * hechos distintos y sólo uno de los dos se puede sumar. Convertir aquí un NULL
 * a 0 diría «esto no costó nada» sobre algo que sí costó, y sería una mentira
 * que ya no se puede deshacer río abajo.
 *
 * Por eso `agruparPorAgente` no devuelve un número de tokens y ya: devuelve
 * cuántas llamadas SÍ los declararon y cuántas no. Una suma parcial presentada
 * como total es peor que no dar el dato.
 */

import { apiClient } from "./api";

/** Una fila del agregado que devuelve el API: agente × proveedor × modelo × desenlace. */
export interface AiUsageRow {
  /** Código de ANX-09. NULL en las filas anteriores a la migración 0024. */
  agentCode: string | null;
  /** Nombre del catálogo. NULL cuando no hay agente: no se inventa. */
  agentName: string | null;
  provider: string;
  model: string;
  outcome: string;
  calls: number;
  /** NULL = el proveedor no declara tokens. NO es cero. */
  tokens: number | null;
  /** NULL = no se midió. NO es cero. */
  latencyTotalMs: number | null;
  lastAt: string;
}

export function listAiUsage(): Promise<AiUsageRow[]> {
  return apiClient
    .get<{ usage: AiUsageRow[] }>("/needs/ai/usage")
    .then((r) => r.usage ?? []);
}

/** Lo que se enseña por agente. Ver la cabecera para el porqué de cada campo. */
export interface AiUsageByAgent {
  agentCode: string | null;
  agentName: string | null;
  /** Llamadas totales, con y sin tokens declarados. */
  calls: number;
  /** Llamadas que el proveedor no pudo atender (`outcome='no_disponible'`). */
  failedCalls: number;
  /** Suma de los tokens CONOCIDOS. NULL cuando no se conoce ninguno. */
  tokens: number | null;
  /** Llamadas cuyo consumo el proveedor no declaró. */
  callsWithoutTokens: number;
  /** Suma de las latencias CONOCIDAS, en ms. NULL cuando no se conoce ninguna. */
  latencyTotalMs: number | null;
  /** Llamadas sin latencia medida. */
  callsWithoutLatency: number;
  /** ISO. La más reciente de las filas del agente. */
  lastAt: string;
  /** Proveedores y modelos vistos, sin repetir y en orden estable. */
  providers: string[];
  models: string[];
}

/** El desenlace que el registro usa para «el proveedor no pudo». */
export const DESENLACE_CAIDA = "no_disponible";

/**
 * Agrupa por AGENTE las filas del API, que vienen partidas también por
 * proveedor, modelo y desenlace.
 *
 * Se agrupa aquí y no en SQL a propósito: el endpoint devuelve el detalle y la
 * pantalla decide cómo resumirlo. Cambiar el resumen no debería costar una
 * migración ni un despliegue del API.
 *
 * Las filas sin agente (`agentCode === null`) se agrupan JUNTAS y en su propia
 * entrada: son las anteriores a 0024 y atribuirlas a un agente sería inventar.
 */
export function agruparPorAgente(filas: AiUsageRow[]): AiUsageByAgent[] {
  const porAgente = new Map<string, AiUsageByAgent>();

  for (const f of filas) {
    // La clave lleva un prefijo que no puede aparecer en un código de ANX-09:
    // con `String(null)` una fila huérfana y un agente llamado "null" caerían
    // en el mismo montón.
    //
    // El prefijo se escribe ESCAPADO (`\u0000`) y no como byte crudo. Estuvo
    // aquí como byte crudo hasta el 06-09-2026, y con eso el archivo entero
    // contaba como «binario»: `grep` lo saltaba diciendo «Binary file matches»,
    // y la primera traza de requisitos contra ANX-08 lo dejó fuera sin avisar.
    const clave = f.agentCode === null ? "\u0000sin-agente" : f.agentCode;
    const previo = porAgente.get(clave);
    const acumulado: AiUsageByAgent = previo ?? {
      agentCode: f.agentCode,
      agentName: f.agentName,
      calls: 0,
      failedCalls: 0,
      tokens: null,
      callsWithoutTokens: 0,
      latencyTotalMs: null,
      callsWithoutLatency: 0,
      lastAt: f.lastAt,
      providers: [],
      models: [],
    };

    acumulado.calls += f.calls;
    if (f.outcome === DESENLACE_CAIDA) acumulado.failedCalls += f.calls;

    // Sumar sólo lo conocido, y contar aparte lo que no se sabe. Ver la
    // cabecera: una suma parcial presentada como total es peor que nada.
    if (f.tokens === null) acumulado.callsWithoutTokens += f.calls;
    else acumulado.tokens = (acumulado.tokens ?? 0) + f.tokens;

    if (f.latencyTotalMs === null) acumulado.callsWithoutLatency += f.calls;
    else acumulado.latencyTotalMs = (acumulado.latencyTotalMs ?? 0) + f.latencyTotalMs;

    if (f.lastAt > acumulado.lastAt) acumulado.lastAt = f.lastAt;
    if (!acumulado.providers.includes(f.provider)) acumulado.providers.push(f.provider);
    if (!acumulado.models.includes(f.model)) acumulado.models.push(f.model);
    // El nombre puede venir en una fila y faltar en otra si el catálogo cambió:
    // se conserva el primero que llegue en vez de perderlo.
    if (acumulado.agentName === null && f.agentName !== null) acumulado.agentName = f.agentName;

    porAgente.set(clave, acumulado);
  }

  // Lo más reciente primero: la pregunta habitual es «qué se está gastando
  // ahora», no «qué se gastó alguna vez».
  return [...porAgente.values()].sort((a, b) => (a.lastAt < b.lastAt ? 1 : -1));
}

/**
 * Latencia media por llamada, en ms, sobre las llamadas que SÍ se midieron.
 * NULL cuando no se midió ninguna: dividir entre cero da NaN, y un NaN pintado
 * en una tabla se lee como un fallo de la pantalla y no como un dato que falta.
 */
export function latenciaMedia(a: AiUsageByAgent): number | null {
  const medidas = a.calls - a.callsWithoutLatency;
  if (a.latencyTotalMs === null || medidas <= 0) return null;
  return Math.round(a.latencyTotalMs / medidas);
}
