/**
 * «Esta operación respondió su 2xx, cumple el contrato y trajo al menos una
 * fila» — la afirmación de las pruebas `contrato-2xx-*-http.test.ts` (#312).
 *
 * `contrato-en-fetch.ts` ya compara TODA respuesta 2xx con el contrato y anota
 * la operación como validada. Esto no lo sustituye: lo dice en voz alta en la
 * prueba que existe para esa operación, de modo que el motivo del rojo se lea
 * ahí —qué operación, qué estado, qué campo— y no sólo en el cierre de la
 * suite. Y exige lo que el observador sólo anota: que un listado NO venga
 * vacío. Un listado vacío valida cero ítems; es la trampa que dejó siete
 * operaciones «en verde» sin haber mirado nunca la forma de una fila.
 */
import { expect } from "vitest";
import { validarContraContrato } from "./contrato";

/**
 * Exige el estado, valida el cuerpo contra el esquema de la operación y
 * devuelve el cuerpo ya leído. `plantilla` es la ruta TAL COMO la escribe el
 * contrato (`/projects/{id}/milestones`), para que la prueba diga qué operación
 * acredita y un cambio de ruta no la deje acreditando otra.
 */
export async function exigir2xxConFilas<T = unknown>(
  metodo: string,
  plantilla: string,
  respuesta: Response,
  estado: number,
): Promise<T> {
  const tipo = respuesta.headers.get("content-type");
  const texto = await respuesta.clone().text();
  expect(respuesta.status, `${metodo} ${plantilla} respondió: ${texto.slice(0, 400)}`).toBe(estado);
  const cuerpo: unknown = tipo?.includes("application/json") ? JSON.parse(texto) : undefined;
  const revision = validarContraContrato(metodo, plantilla, respuesta.status, cuerpo, tipo);
  expect(
    revision.vacua,
    `${metodo} ${plantilla} devolvió un listado vacío: así no se valida la forma de ninguna fila`,
  ).toBe(false);
  return cuerpo as T;
}
