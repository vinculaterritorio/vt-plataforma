/**
 * Una fecha de calendario `AAAA-MM-DD` que además EXISTE.
 *
 * Vivía dentro de `modules/training/training.service.ts` (lo escribió M08 tras
 * un 500 de «invalid input syntax for type date»). Sube aquí con #284 porque
 * proyectos y prácticas tenían el mismo agujero: `plannedOn: "mañana"` llegaba
 * a PostgreSQL sin mirar y salía como 500 (hallazgo H-71-05). El patrón solo no
 * basta: «2026-02-31» lo pasa y no es un día del calendario.
 */
export const esFecha = (valor: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const [a, m, d] = valor.split("-").map(Number) as [number, number, number];
  const t = new Date(Date.UTC(a, m - 1, d));
  return t.getUTCFullYear() === a && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
};

/** Vacío (`undefined`, `null`, `""`) o una fecha que existe. */
export const esFechaOVacia = (valor: unknown): boolean =>
  valor === undefined || valor === null || valor === "" || esFecha(String(valor));

/**
 * ------------------------------------------------------ EL DÍA ES EL DE CHILE
 *
 * El servidor corre en UTC y quien mira la pantalla está en Chile. Entre las
 * 20:00 y la medianoche el día UTC ya es el siguiente, así que `vencido` se
 * calculaba contra mañana: TODAS las noches, durante horas, un convenio que
 * valía «hasta hoy» se mostraba «Vencido». Medido el 05-09-2026.
 *
 * La zona es del dominio y no del despliegue: la institución es chilena y sus
 * convenios vencen a la medianoche de Chile aunque el proceso se mude de
 * región. Por eso es una constante aquí y no `TZ` del entorno, que cambiaría el
 * resultado del negocio al cambiar de servidor.
 *
 * Y no se resta un número fijo de horas: Chile alterna UTC-3 y UTC-4, así que
 * cualquier desfase escrito a mano acierta medio año.
 *
 * POR QUÉ VIVE AQUÍ. Nació en `modules/agreements/agreement.service.ts`, que la
 * sigue exportando con los mismos nombres. Subió el 13-10-2026 (#343) porque el
 * plazo de una invitación tenía el mismo defecto —el día salía del huso del
 * proceso— y el módulo de matching no puede importar el interior del de
 * convenios (ADR-001). Dos constantes con la misma zona acabarían siendo dos
 * zonas: hay una, y es ésta.
 */
export const ZONA_HORARIA = "America/Santiago";

const PARTES_DEL_DIA = new Intl.DateTimeFormat("en-CA", {
  timeZone: ZONA_HORARIA,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** El día de calendario que es en Chile en ese instante, como `YYYY-MM-DD`. */
export const diaEnChile = (instante: Date): string => {
  // `formatToParts` y no `format()`: el formato de `en-CA` es ISO hoy, pero
  // depende de los datos de la ICU, y un `05/09/2026` silencioso rompería toda
  // comparación de cadenas sin dar error.
  const p = Object.fromEntries(
    PARTES_DEL_DIA.formatToParts(instante).map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}`;
};

/**
 * El mismo día, calculado por PostgreSQL. `porVencer` compara en la base —dos
 * relojes distintos harían que la lista cambiara según qué servidor
 * respondiera— pero la base corre en UTC, así que `CURRENT_DATE` traía el
 * defecto de arriba a la consulta.
 *
 * El instante es un parámetro para que una prueba pueda pinchar uno de la
 * franja mala, y para convertir una columna `timestamptz` (el plazo de una
 * invitación); por defecto entra `now()` y el reloj sigue siendo el de la base.
 * Es SQL que se interpola: se le pasa una expresión escrita en el código, nunca
 * un valor que venga de fuera.
 */
export const diaEnChileSQL = (instante: string = "now()"): string =>
  `((${instante}) AT TIME ZONE '${ZONA_HORARIA}')::date`;
