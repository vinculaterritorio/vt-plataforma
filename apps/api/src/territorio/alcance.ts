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

/**
 * ¿Realza `/red` por cobertura? — decisión 3 de ADR-075, la otra política.
 *
 * ────────────────────────────────── POR QUÉ EL DEFAULT ES EL CONTRARIO
 *
 * El filtro del directorio responde «¿quién puede ayudarme aquí?» y quiere las
 * dos. El mapa responde «¿quién HAY aquí?», que es otra pregunta: una
 * organización realzada en dieciséis regiones deja de decir nada, y el mapa
 * pasaría de enseñar el país a enseñar quién dice llegar lejos.
 *
 * Por eso aquí el default es NO realzar, y allí es SÍ incluir. No es una
 * incoherencia: son dos preguntas distintas con dos respuestas distintas, y las
 * dos están escritas.
 *
 * **Lo que cuesta si está mal:** el mapa subrepresenta el alcance —una
 * consultora que trabaja en Ñuble desde Santiago no se ilumina al señalar
 * Ñuble—. Se corrige encendiendo esto, que no mueve ningún punto: sólo cambia a
 * quién se ilumina.
 */
export function realzaCoberturaEnLaRed(entorno: Record<string, string | undefined>): boolean {
  const crudo = (entorno.VT_RED_REALZA_COBERTURA ?? "").trim();
  if (crudo === "" || crudo === "no") return false;
  if (crudo === "si") return true;
  throw new Error(
    `VT_RED_REALZA_COBERTURA="${crudo}" no es un valor conocido. Son «si» o «no» ` +
      `(por defecto «no»). Ver decisión 3 de ADR-075.`,
  );
}
