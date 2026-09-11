/**
 * Puerto de asistencia de IA — ADR-006 §4, S-006.
 * Y cuatro de la familia de integraciones, que dicen lo mismo desde su lado:
 *   · VT-INT-AI-001 (P0) — consumir proveedores de IA SÓLO por la capa
 *     autorizada. Aquí hubo un segundo camino que llamaba al proveedor por su
 *     cuenta, y se borró el 04-09; ese es el requisito, y ese fue el defecto.
 *   · VT-INT-PRIV-001 (P0) — intercambiar sólo los datos necesarios para la
 *     finalidad: el contexto mínimo que se describe abajo.
 *   · VT-INT-SEC-003 (P0) — aislar tenant y ámbito en cada conector: lo que
 *     cruza esta frontera es el texto de la necesidad DEL TENANT y nada más.
 *   · VT-AI-ARCH-001 (P0) — independencia de proveedor para lógica, agentes,
 *     prompts, tools y políticas: es esta interfaz, y es lo que permite que el
 *     adaptador por defecto sea un mock.
 *   · VT-INT-ARCH-001 (P0) — modelo canónico independiente de sistemas
 *     externos: el dominio no conoce el nombre de ningún proveedor.
 *
 * VT-M12-RF-001 (P0) y VT-M12-RF-006 (P0), los dos aquí:
 *  · RF-001, «capa de orquestación desacoplada del proveedor», es esta
 *    interfaz: el dominio no conoce a ningún proveedor.
 *  · RF-006, «proteger información confidencial», es el contexto mínimo que
 *    se describe abajo: lo que NO cruza esta frontera.
 *
 * El dominio habla con esta interfaz y nunca con un proveedor. ADR-006 lo exige por
 * una razón concreta: «el proveedor se elige por sensibilidad del dato y política, no
 * por conveniencia», y esa elección tiene que poder cambiar sin tocar el dominio.
 *
 * Lo que entra aquí es **contexto mínimo** (VT-AI-PRIV-001): el texto de la
 * necesidad del tenant y, en GD-1b, los bytes de file_asset de ESA necesidad.
 * Ni identidad, ni nombre de organización, ni correo, ni fileName.
 */

export interface EntradaDeEstructuracion {
  title: string;
  description: string;
  territory: string | null;
  /**
   * GD-1b: bytes de file_asset del mismo tenant. Sin fileName (puede ser PII).
   * El puerto sigue siendo contexto mínimo: texto de la necesidad + adjuntos.
   * Ni identidad, ni organización, ni correo.
   */
  adjuntos?: AdjuntoDeEstructuracion[];
}

/** Adjunto hacia el modelo. Nunca fileName ni IDs de persona. */
export interface AdjuntoDeEstructuracion {
  mimeType: string;
  sizeBytes: number;
  texto?: string;
  inlineBase64?: string;
}

export interface Sugerencia {
  suggestionId: string;
  kind: string;
  text: string;
}

/**
 * Cuánto costó la llamada, en las unidades del proveedor. VT-M12-RF-005 pide
 * «proveedor, modelo y consumo», y las tres se registran juntas o el registro no
 * sirve para decidir nada.
 *
 * Es opcional a propósito: hay proveedores —el mock, sin ir más lejos— que no
 * consumen nada, y otros que no lo declaran. Ausente significa «no lo sabemos»,
 * que es distinto de cero.
 */
export interface ConsumoDelModelo {
  promptTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export interface ResultadoDeEstructuracion {
  suggestions: Sugerencia[];
  /** Para linaje: qué produjo esto. Códigos estables, nunca texto libre. */
  provider: string;
  model: string;
  /** RF-005. Ausente = el proveedor no lo dijo; nunca un cero inventado. */
  usage?: ConsumoDelModelo;
}

export class AiNoDisponible extends Error {
  constructor(public readonly motivo: string) {
    super(motivo);
    this.name = "AiNoDisponible";
  }
}

export interface AsistenteDeEstructuracion {
  readonly provider: string;
  readonly model: string;
  estructurar(entrada: EntradaDeEstructuracion): Promise<ResultadoDeEstructuracion>;
}
