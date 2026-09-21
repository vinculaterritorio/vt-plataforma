/**
 * Percentiles de latencia, y el veredicto contra un umbral — VT-NFR-PERF-*.
 *
 * ──────────────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * Cuatro requisitos de la familia NFR piden lo mismo con números distintos:
 * «lecturas p95 <= 2 s», «escrituras p95 <= 2,5 s», «búsqueda p95 <= 3 s»,
 * «tablero p95 <= 5 s». Los cuatro llevaban declarados como NO MEDIDO con el
 * mismo motivo escrito: **falta el instrumento, no el código**.
 *
 * Esto es el instrumento. Lo que mide se decide en `medir-latencias.mjs`; aquí
 * sólo vive la aritmética, que es la parte que se puede probar sin red y sin
 * base, y por eso está separada.
 *
 * ────────────────────────────────── QUÉ PERCENTIL, PORQUE HAY VARIOS
 *
 * **Rango más cercano** (`nearest-rank`): el p-ésimo percentil es la muestra en
 * la posición `ceil(p/100 * n)` de la lista ordenada. Sin interpolar.
 *
 * Se elige a propósito y conviene saber por qué: con interpolación, un p95 sobre
 * 20 muestras devuelve un número que NO ES NINGUNA MEDICIÓN —está entre dos— y
 * para un umbral de servicio eso es peor que redondear. Aquí cada valor que se
 * publica es una latencia que de verdad ocurrió.
 *
 * El precio, dicho: con 20 muestras el p95 es la muestra 19, o sea que una sola
 * lenta manda. Es la razón de que `medir-latencias.mjs` exija un mínimo y lo
 * diga en voz alta cuando no llega.
 */

/** El percentil `p` (0-100) de una lista de números, por rango más cercano. */
export function percentil(muestras, p) {
  if (!Array.isArray(muestras) || muestras.length === 0) return null;
  if (!(p > 0 && p <= 100)) throw new Error(`Percentil fuera de rango: ${p}`);
  const orden = [...muestras].sort((a, b) => a - b);
  const posicion = Math.ceil((p / 100) * orden.length);
  return orden[posicion - 1];
}

/**
 * ¿Cumple la medición su umbral?
 *
 * Devuelve `null` en `cumple` cuando no hay muestras suficientes, y NO `false`:
 * «no lo sé» y «no cumple» son cosas distintas, y confundirlas es exactamente lo
 * que convierte un requisito sin medir en un requisito que parece medido.
 */
export function veredicto({ muestras, umbralMs, minimoMuestras = 30 }) {
  const n = Array.isArray(muestras) ? muestras.length : 0;
  if (n < minimoMuestras) {
    return { n, p50: null, p95: null, p99: null, cumple: null, motivo: `sólo ${n} muestras, hacen falta ${minimoMuestras}` };
  }
  const p95 = percentil(muestras, 95);
  return {
    n,
    p50: percentil(muestras, 50),
    p95,
    p99: percentil(muestras, 99),
    cumple: p95 <= umbralMs,
    motivo: null,
  };
}
