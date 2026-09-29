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
