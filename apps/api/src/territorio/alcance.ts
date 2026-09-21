/**
 * Qué devuelve el filtro territorial — decisión 4 de ADR-075, como POLÍTICA.
 *
 * ──────────────────────────────────────────────────────────── LA PREGUNTA
 *
 * Alguien filtra el directorio por Quirihue. ¿Salen las organizaciones
 * DOMICILIADAS allí, las que declaran OPERAR allí, o las dos?
 *
 * No la responde el esquema. Es una decisión de producto, y este repositorio
 * tiene una forma de tratarlas: las dos ramas implementadas, el default escrito,
 * el costo de que esté mal, y prueba por cada rama. Una política con una sola
 * rama probada es una suposición disfrazada de opción.
 *
 * ────────────────────────────────────────────────── EL DEFAULT, Y POR QUÉ
 *
 * `domicilio_y_cobertura`. Quien busca «quién puede ayudarme en Quirihue» quiere
 * las dos: ocultar las de cobertura convertiría el filtro en un directorio de
 * sedes, y una consultora que trabaja allí desde Chillán dejaría de existir para
 * quien la necesita.
 *
 * **Lo que cuesta si está mal:** salen de más. Se distinguen por el `alcance` de
 * cada fila, así que el arreglo es filtrar en la pantalla, no recalcular. La
 * equivocación contraria —quedarse corto— no se ve: nadie echa de menos lo que
 * no sabe que existe.
 *
 * ─────────────────────────────────────── POR QUÉ EL MARCADOR NO SIEMPRE VA
 *
 * `alcance` sólo viaja cuando hay filtro territorial. Sin filtro no significa
 * nada --¿alcance respecto de qué?-- y el listado del directorio promete
 * exactamente dos campos, con una prueba que lo fija. Un campo que a veces
 * miente es peor que uno que a veces no está.
 */

/** Las dos respuestas posibles. Las dos están implementadas. */
export type AlcanceTerritorial = "domicilio_y_cobertura" | "solo_domicilio";

export const ALCANCE_POR_DEFECTO: AlcanceTerritorial = "domicilio_y_cobertura";

/**
 * La política vigente, leída del entorno.
 *
 * Un valor desconocido NO cae al default en silencio: eso convertiría un error
 * de despliegue --`VT_ALCANCE_TERRITORIAL=domicilio`, sin la coletilla-- en un
 * cambio de comportamiento que nadie pidió y que nadie ve. Se lanza al arrancar,
 * que es donde se mira.
 */
export function alcanceVigente(entorno: Record<string, string | undefined>): AlcanceTerritorial {
  const crudo = (entorno.VT_ALCANCE_TERRITORIAL ?? "").trim();
  if (crudo === "") return ALCANCE_POR_DEFECTO;
  if (crudo === "domicilio_y_cobertura" || crudo === "solo_domicilio") return crudo;
  throw new Error(
    `VT_ALCANCE_TERRITORIAL="${crudo}" no es un valor conocido. ` +
      `Son «domicilio_y_cobertura» (por defecto) o «solo_domicilio». Ver ADR-075.`,
  );
}

/** De dónde le viene a una organización el cumplir el filtro. */
export type Alcance = "domicilio" | "cobertura" | "ambas";

export function alcanceDeLaFila(porDomicilio: boolean, porCobertura: boolean): Alcance {
  if (porDomicilio && porCobertura) return "ambas";
  return porDomicilio ? "domicilio" : "cobertura";
}
