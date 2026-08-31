/**
 * Adaptador de mentira — VT-ES-0021, S-006 («adapter mock en VS-01»).
 *
 * Devuelve un texto fijo. Está aquí, a la vista y rotulado, en vez de aparentar una
 * llamada que no ocurre. Es el adaptador por defecto: para que aparezca uno real hay
 * que configurarlo a propósito.
 */
import type {
  AsistenteDeEstructuracion,
  EntradaDeEstructuracion,
  ResultadoDeEstructuracion,
} from "./ai.port";

export class AsistenteMock implements AsistenteDeEstructuracion {
  readonly provider = "mock";
  readonly model = "fijo";

  async estructurar(_entrada: EntradaDeEstructuracion): Promise<ResultadoDeEstructuracion> {
    return {
      provider: this.provider,
      model: this.model,
      suggestions: [
        {
          suggestionId: "sug-1",
          kind: "Síntesis del problema",
          text: "Productores de frambuesa del secano interior pierden parte de su cosecha por falta de frío y de logística de acopio en las primeras 48 horas.",
        },
        {
          suggestionId: "sug-2",
          kind: "Objetivo esperado",
          text: "Reducir la pérdida post-cosecha mediante una solución de acopio y enfriamiento compartida entre productores.",
        },
        {
          suggestionId: "sug-3",
          kind: "Antecedente faltante",
          text: "No se indica el volumen anual estimado ni el número de productores afectados.",
        },
        {
          suggestionId: "sug-4",
          kind: "Capacidad potencialmente necesaria",
          text: "Ingeniería en alimentos · logística · agronegocios. (No ejecuta matching todavía.)",
        },
      ],
    };
  }
}
