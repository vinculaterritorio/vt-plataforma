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
  /**
   * P-27: userId para rate limiting (15 req/min por usuario).
   * Opcional; si no se proporciona, se usa 'anonymous'.
   */
  userId?: string;
}

/** Adjunto hacia el modelo. Nunca fileName ni IDs de persona. */
export interface AdjuntoDeEstructuracion {
  mimeType: string;
  sizeBytes: number;
  texto?: string;
  inlineBase64?: string;
}

/** Los únicos campos de `need` que una persona edita. */
export type CampoDeNecesidad = "title" | "description" | "territory";

/** Los campos del DESAFÍO que se rellenan al convertir (S-007). */
export type CampoDeDesafio = "objective" | "scope";

/**
 * Dónde aterriza una sugerencia: en qué ENTIDAD y en qué campo.
 *
 * La entidad importa tanto como el campo. Una sugerencia para el desafío no se
 * escribe en la necesidad ni siquiera «provisionalmente»: viaja al formulario de
 * conversión y se guarda cuando la persona convierte, que es el acto que crea el
 * desafío (S-007). Confundir las dos entidades es la version elegante del mismo
 * defecto que ya costó una descripción.
 */
export type DestinoDeSugerencia =
  | { entidad: "need"; campo: CampoDeNecesidad }
  | { entidad: "challenge"; campo: CampoDeDesafio };

/**
 * A dónde va cada clase de sugerencia. `null` = A NINGUNA PARTE.
 *
 * ─────────────────────────────────────────── EL DEFECTO QUE ESTO CIERRA
 *
 * Hasta el 13-09-2026 la sugerencia sólo traía `kind`, que es una ETIQUETA PARA
 * LEER, y `apply-suggestion` escribía SIEMPRE en `description`. Medido contra la
 * API local con sesión real, sobre una necesidad con tres campos distintos:
 *
 *   before  description = «DESCRIPCION ORIGINAL DE LA PERSONA: los productores…»
 *   accion  aplicar sug-2, cuyo kind es «Objetivo esperado»
 *   after   description = «Reducir la perdida de frambuesas mediante mejoras…»
 *
 * La descripción que había escrito la persona desapareció y en su lugar quedó un
 * OBJETIVO.
 *
 * ────────────────────────────── POR QUÉ «OBJETIVO ESPERADO» YA NO ES HUÉRFANA
 *
 * El primer arreglo la dejó en `null` porque `need` no tiene dónde ponerla, y eso
 * era cierto pero incompleto: **`challenge.objective` existe desde la migración
 * 0002**. La sugerencia no era inaplicable, estaba mirando a la entidad
 * equivocada.
 *
 * Y el desperdicio era visible: el paso de conversión (`ConvertStepper`) arranca
 * con `objective` VACÍO y le pide a la persona que lo escriba desde cero,
 * mientras el modelo ya lo había propuesto dos paneles más allá y la interfaz lo
 * tiraba.
 *
 * ────────────────────────────────────── POR QUÉ LAS OTRAS DOS SIGUEN EN `null`
 *
 *  · «Antecedente faltante» dice lo que NO está. Pegarlo en un campo sería
 *    escribir «falta el volumen de fruta perdida» donde debería ir el volumen.
 *    No es una espera: no tiene destino y no lo va a tener.
 *  · «Capacidad potencialmente necesaria» no es el `scope` del desafío —el
 *    alcance es hasta dónde llega el trabajo, no qué se sabe hacer— y forzarla
 *    ahí sería repetir el defecto con otro campo. Se queda sin destino hasta que
 *    exista uno de verdad, que probablemente sea M02 (capacidades) y no S-007.
 *
 * ───────────────────────── «SÍNTESIS DEL PROBLEMA» YA NO ES UNA SÍNTESIS
 *
 * Desde el prompt v2 (08-10-2026) esta clase trae una redacción mejorada de la
 * descripción —misma información, mejor escrita—, no un resumen. La clave se
 * conserva porque es la que está guardada en `ai_suggestion.kind` y este mapa
 * se consulta al LEER: con otra clave, las sugerencias ya guardadas perderían
 * su destino y dejarían de poder aplicarse.
 *
 * ──────────────────────────────────────── POR QUÉ LO DESCONOCIDO VA A `null`
 *
 * Si mañana el modelo devuelve una clase que no está aquí, no aterriza en ningún
 * sitio. Equivocarse hacia «no hago nada» cuesta una sugerencia que no se puede
 * aplicar; equivocarse hacia «lo meto en algún campo» cuesta el texto que había
 * escrito una persona.
 */
export const DESTINO_POR_CLASE: Readonly<Record<string, DestinoDeSugerencia | null>> = {
  "Síntesis del problema": { entidad: "need", campo: "description" },
  "Objetivo esperado": { entidad: "challenge", campo: "objective" },
  "Antecedente faltante": null,
  "Capacidad potencialmente necesaria": null,
};

export const destinoDeLaClase = (kind: string): DestinoDeSugerencia | null =>
  DESTINO_POR_CLASE[kind] ?? null;

/**
 * El campo de `need`, o `null` si la sugerencia no va a la necesidad.
 *
 * Se conserva con este nombre porque es lo que consulta `apply-suggestion`, que
 * sólo sabe escribir en la necesidad: una sugerencia para el desafío no es
 * «aplicable» ahí, y esta función devolviendo `null` es justo lo que lo impide.
 */
export const campoDeLaClase = (kind: string): CampoDeNecesidad | null => {
  const destino = destinoDeLaClase(kind);
  return destino?.entidad === "need" ? destino.campo : null;
};

export interface Sugerencia {
  suggestionId: string;
  kind: string;
  text: string;
  /**
   * Campo de `need` donde aterriza si la persona la aplica, o `null` si no va a
   * la necesidad. Es lo que mira `apply-suggestion`.
   */
  field: CampoDeNecesidad | null;
  /**
   * Destino completo: entidad y campo. Lo decide `DESTINO_POR_CLASE`, no el
   * modelo — una clase nueva no puede inventarse dónde aterrizar.
   *
   * `null` significa orientativa de verdad: no hay dónde ponerla, ni en la
   * necesidad ni en el desafío.
   */
  destino: DestinoDeSugerencia | null;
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
