/**
 * Los once códigos de agente de ANX-09 hoja 3, como unión de literales.
 *
 * ── Por qué una unión y no `string` ─────────────────────────────────────────
 *
 * `ai_interaction` no tiene UPDATE ni DELETE (0022): lo que se escribe mal se
 * queda mal para siempre. Con `string`, `purpose: "AI-1"` compila, se guarda, y
 * la suma por agente deja de cuadrar sin que nadie vea un error. Con la unión,
 * eso no compila.
 *
 * El motor tiene la misma lista (CHECK `ai_agent_code_de_anx09` y CHECK
 * `ai_interaction_purpose_catalogado`, migración 0024). Son dos copias, y dos
 * copias se separan: `agentes.test.ts` compara esta lista contra la que el
 * CHECK tiene en la base y se pone rojo si difieren.
 *
 * ── Dónde debería vivir ─────────────────────────────────────────────────────
 *
 * En `packages/contracts`, junto al resto del contrato: el front también querrá
 * nombrar agentes cuando exista la pantalla de consumo. No se movió aquí porque
 * `packages/contracts` es archivo compartido y hay otros módulos en vuelo; el
 * diff exacto va en el informe de la tarea.
 */

/** Códigos de ANX-09 hoja 3, en su orden. Fuente congelada, no se inventan. */
export const CODIGOS_DE_AGENTE = [
  "AI-01",
  "AI-02",
  "AI-03",
  "AI-04",
  "AI-05",
  "AI-06",
  "AI-07",
  "AI-08",
  "AI-09",
  "AI-10",
  "AI-11",
] as const;

export type CodigoDeAgente = (typeof CODIGOS_DE_AGENTE)[number];

/** Estructuración de necesidades/desafíos: el único con implementación hoy. */
export const AGENTE_ESTRUCTURACION: CodigoDeAgente = "AI-01";

export function esCodigoDeAgente(valor: unknown): valor is CodigoDeAgente {
  return typeof valor === "string" && (CODIGOS_DE_AGENTE as readonly string[]).includes(valor);
}
