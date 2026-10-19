/**
 * Umbral small-N — la ÚNICA fuente de `k` del API.
 *
 * ───────────────────────────────────────────────────────────── DE DÓNDE SALE
 *
 * **k = 5**, decisión del dueño del 28-09-2026 (P-16, #245), escrita en
 * `data/privacidad.md` §3 y en `gobernanza/PREGUNTAS_ABIERTAS.md`: vale «para
 * toda vista comparativa interinstitucional o territorial y para todas las
 * métricas M-01..M-15, incluido el conteo de organizaciones por región de
 * `/network` (`byRegion`)». Una celda con n < k se suprime o se agrega hacia
 * arriba; nunca se muestra su número exacto.
 *
 * Hasta el 29-09-2026 no había valor por defecto y era lo correcto: la cifra
 * estaba `[VACÍO]` y elegir un 5 aquí habría sido decidir por el dueño. Ahora el
 * dueño la fijó, y la regla se invierte: sin variable de entorno, `k` es 5. Que
 * la comparación siguiera respondiendo 400 «decisión P-16 pendiente» con la
 * decisión ya tomada sería una respuesta falsa, y un despliegue que olvidara la
 * variable dejaría `byRegion` sin protección o sin mapa.
 *
 * ──────────────────────────────────────────── POR QUÉ LA VARIABLE SÓLO SUBE
 *
 * `VT_SMALL_N_THRESHOLD` se sigue leyendo (#265 la pide en `docker-compose.yml`
 * y en Railway), pero es un **suelo, no un sustituto**: un valor mayor que 5
 * endurece la protección; uno menor, cero, negativo o no numérico se ignora y
 * rige 5. El dueño fijó k = 5, no «lo que diga el entorno»: dejar que un 1 en
 * una variable desactivara en silencio una protección de personas sería
 * deshacer su decisión con una línea de configuración que nadie revisa.
 *
 * Quien necesite otro valor por debajo de 5 no lo cambia aquí: es una decisión
 * del dueño (P-16) y se registra antes.
 *
 * ──────────────────────────────── LA GARANTÍA NO CUBRE UN TOTAL CONOCIDO (#395)
 *
 * Lo que estas funciones garantizan es que lo escondido reúne dos o más celdas
 * que suman al menos k (o no se publica nada). ESO NO BASTA si quien lee
 * conoce la SUMA de lo escondido: cada celda escondida vale menos de k, así
 * que con n escondidas y suma S conocida, cada una queda acotada entre
 * S−(n−1)(k−1) y k−1, y con S = n·(k−1) salen exactas (medido en la 0116:
 * 4/4/4/4 con total 16 publicado → las cuatro celdas exactas). Ninguna de las
 * dos funciones PUBLICA un total; el agujero sólo se abre si quien las llama
 * publica junto a las celdas una cifra que sea su suma. Regla para ese caso,
 * la corregida de la 0116: el total sólo se publica si no hay ninguna celda
 * escondida. El inventario de cada llamador y dónde se conoce cada total está
 * en `docs/architecture/INVENTARIO_SMALL_N_TOTALES_395.md`; la aritmética del
 * agujero, medida contra estas funciones, en `small-n.test.ts` («#395 · cotas»).
 */

/** k decidido por el dueño (P-16, #245). No se reparte como literal: se importa. */
export const K_SMALL_N = 5 as const;

/**
 * El umbral vigente: 5, o más si el entorno lo endurece. Nunca menos de 5.
 */
export function umbralSmallN(env: Record<string, string | undefined>): number {
  const crudo = env.VT_SMALL_N_THRESHOLD;
  if (!crudo) return K_SMALL_N;
  const n = Number(crudo);
  if (!Number.isInteger(n)) return K_SMALL_N;
  return Math.max(K_SMALL_N, n);
}

/**
 * La celda publicable: el número si alcanza el umbral, `null` si no.
 *
 * `null` y no 0 ni `k - 1`: la celda EXISTE (hay al menos una), y lo que se
 * calla es cuántas. Un 0 diría que no hay ninguna, que es otra mentira.
 */
export function celdaPublicable(n: number, k: number): number | null {
  return n >= k ? n : null;
}

/**
 * Supresión de un conjunto de celdas que SUMAN un total conocido, con
 * supresión COMPLEMENTARIA.
 *
 * El ataque por diferencia: si el total del conjunto se puede saber por otra
 * vía (el país entero, por ejemplo), restar las publicadas da la SUMA de las
 * escondidas. Con una sola escondida, eso la revela exacta. Y con varias que
 * suman poco también: dos escondidas cuya suma es 2 valen 1 cada una.
 *
 * Por eso, mientras lo escondido no reúna al menos DOS celdas que sumen k o
 * más, se esconde además la publicada MÁS PEQUEÑA —empate: la primera en el
 * orden recibido, que el llamante fija por nombre para que sea determinista—.
 * Es la misma regla que `agruparBajoUmbral`. Hasta el 01-10-2026 sólo se
 * complementaba con UNA escondida y el caso 1 + 1 quedaba abierto (dictamen de
 * BI, H-01).
 *
 * Con cero escondidas no hay nada que proteger. Si se acaban las publicadas,
 * queda todo escondido: no hay con qué complementar.
 *
 * La garantía no cubre un total conocido por otra vía: con la suma S de lo
 * escondido publicada, cada celda queda acotada (S = n·(k−1) las revela
 * exactas). Ver la cabecera del fichero y #395 antes de publicar un total
 * junto a la salida.
 */
export function suprimirConComplemento<T extends { total: number }>(
  celdas: readonly T[],
  k: number,
): (Omit<T, "total"> & { total: number | null })[] {
  const salida = celdas.map((c) => ({ ...c, total: celdaPublicable(c.total, k) }));
  const escondidas = () => salida.map((c, i) => ({ c, i })).filter(({ c }) => c.total === null);
  const sumaEscondida = () => escondidas().reduce((a, { i }) => a + celdas[i]!.total, 0);
  while (escondidas().length > 0 && (escondidas().length < 2 || sumaEscondida() < k)) {
    let menor = -1;
    salida.forEach((c, i) => {
      if (c.total !== null && (menor === -1 || c.total < (salida[menor]!.total as number))) menor = i;
    });
    if (menor === -1) break;
    salida[menor] = { ...salida[menor]!, total: null };
  }
  return salida;
}

/**
 * Agregación HACIA ARRIBA: las celdas bajo k se funden en un grupo «resto» y
 * las demás se publican tal cual. Es la otra salida que admite P-16 («se
 * suprime o se agrega hacia arriba»), y tiene el mismo hueco que la supresión
 * simple si se hace a medias:
 *
 * · Con UNA sola celda bajo k, el «resto» ES esa celda con otro nombre: su
 *   número exacto sale publicado.
 * · Con varias que suman menos de k (2 + 1), el «resto» es a su vez una celda
 *   bajo k, publicada.
 *
 * Por eso el resto sólo lleva número cuando agrupa DOS o más celdas y suma k o
 * más. Si no llega, se le suma la publicada más pequeña —empate: la última en
 * el orden recibido— hasta que llegue; es la misma supresión complementaria de
 * `suprimirConComplemento`. Si no queda ninguna que sumar, el resto sale con
 * `total: null`: existe, y no se dice cuánto.
 *
 * `resto` es `null` cuando ninguna celda queda bajo k.
 *
 * El `resto` publica `celdas` (n) y, cuando puede, `total` (S): son las dos
 * piezas con las que, si S llega a ser conocible por otra vía, cada celda del
 * grupo queda acotada (S = n·(k−1) las revela exactas). Hoy la única usuaria es
 * el snapshot de la propia organización, donde esa suma ya se puede recontar
 * desde el listado de necesidades; ver #395 y el inventario citado en la
 * cabecera del fichero antes de reutilizarlo junto a un total.
 */
export function agruparBajoUmbral<T extends { total: number }>(
  celdas: readonly T[],
  k: number,
): { visibles: T[]; resto: { celdas: number; total: number | null } | null } {
  const visibles = celdas.filter((c) => c.total >= k);
  const agrupadas = celdas.filter((c) => c.total < k);
  if (agrupadas.length === 0) return { visibles, resto: null };
  const suma = () => agrupadas.reduce((a, c) => a + c.total, 0);
  while ((agrupadas.length < 2 || suma() < k) && visibles.length > 0) {
    let menor = 0;
    visibles.forEach((c, i) => {
      if (c.total <= visibles[menor]!.total) menor = i;
    });
    agrupadas.push(...visibles.splice(menor, 1));
  }
  const total = agrupadas.length >= 2 && suma() >= k ? suma() : null;
  return { visibles, resto: { celdas: agrupadas.length, total } };
}
