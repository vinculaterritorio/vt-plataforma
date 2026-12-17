/**
 * Adaptador de mentira — VT-ES-0021, S-006 («adapter mock en VS-01»).
 *
 * Y VT-INT-TEST-001, «permitir probar integraciones críticas con mocks, fixtures
 * o entornos equivalentes»: es este archivo, y es el adaptador POR DEFECTO. La
 * integración con un proveedor real hay que encenderla a propósito, así que la
 * suite entera corre sin depender de nadie de fuera.
 *
 * Deriva del texto de ESTA necesidad (y cuenta de adjuntos GD-1b). No inventa
 * un cultivo de frambuesa cuando el documento habla de otra cosa. Es el
 * adaptador por defecto: para Gemini hay que configurarlo a propósito.
 */
import type {
  AsistenteDeEstructuracion,
  EntradaDeEstructuracion,
  ResultadoDeEstructuracion,
} from "./ai.port";
import { sugerenciasBorradorInformeDesdePrompt } from "./borrador-informe-mock";
import { deriveFromDocument } from "./structure.adapter";

export class AsistenteMock implements AsistenteDeEstructuracion {
  readonly provider = "mock";
  readonly model = "fijo";

  async estructurar(entrada: EntradaDeEstructuracion): Promise<ResultadoDeEstructuracion> {
    // AI-06 (informe M07): el prompt trae «Secciones pedidas»; devolver prosa
    // por sección, no el eco del prompt (deriveFromDocument tomaría la 1ª frase).
    const deInforme = sugerenciasBorradorInformeDesdePrompt(entrada.description);
    const suggestions =
      deInforme ??
      deriveFromDocument(
        {
          title: entrada.title,
          description: entrada.description,
          original_text: entrada.description,
          territory: entrada.territory,
        },
        entrada.adjuntos?.length ?? 0,
      );
    return {
      provider: this.provider,
      model: this.model,
      suggestions,
    };
  }
}
