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
