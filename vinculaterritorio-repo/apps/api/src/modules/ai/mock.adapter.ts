/**
 * Adaptador de mentira — VT-ES-0021, S-006 («adapter mock en VS-01»).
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
import { deriveFromDocument } from "./structure.adapter";

export class AsistenteMock implements AsistenteDeEstructuracion {
  readonly provider = "mock";
  readonly model = "fijo";

  async estructurar(entrada: EntradaDeEstructuracion): Promise<ResultadoDeEstructuracion> {
    const suggestions = deriveFromDocument(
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
