/**
 * Puerto de asistencia de IA — ADR-006 §4, S-006.
 *
 * El dominio habla con esta interfaz y nunca con un proveedor. ADR-006 lo exige por
 * una razón concreta: «el proveedor se elige por sensibilidad del dato y política, no
 * por conveniencia», y esa elección tiene que poder cambiar sin tocar el dominio.
 *
 * Lo que entra aquí es **contexto mínimo** (VT-AI-PRIV-001): el texto de la necesidad
 * del tenant activo y nada más. Ni identidad, ni nombre de organización, ni correo.
 */

export interface EntradaDeEstructuracion {
  title: string;
  description: string;
  territory: string | null;
}

export interface Sugerencia {
  suggestionId: string;
  kind: string;
  text: string;
}

export interface ResultadoDeEstructuracion {
  suggestions: Sugerencia[];
  /** Para linaje: qué produjo esto. Códigos estables, nunca texto libre. */
  provider: string;
  model: string;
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
