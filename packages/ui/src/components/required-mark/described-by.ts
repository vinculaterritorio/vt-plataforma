/**
 * Une los `aria-describedby` de un campo sin perder el de quien lo usa (#276).
 *
 * Hasta el 29-09-2026 Input y Combobox fijaban el atributo ellos mismos —al id
 * del error o a `undefined`— DESPUÉS de repartir las props, y el que pasaba el
 * consumidor desaparecía. Textarea y Select lo hacían al revés: repartían las
 * props después, así que el del consumidor pisaba el del error y el de la ayuda.
 * En los dos casos se perdía una descripción: o la nota «al menos 3 caracteres»
 * de la pantalla, o el propio mensaje de error.
 *
 * Orden: primero lo del consumidor (lo que la pantalla sabe del campo), luego
 * los ids propios del componente (ayuda, error). Sin duplicados y sin huecos;
 * si no queda ninguno, `undefined` para no pintar un atributo vacío.
 */
export function describedBy(
  ...partes: Array<string | false | null | undefined>
): string | undefined {
  const ids: string[] = [];
  for (const parte of partes) {
    if (!parte) continue;
    for (const id of parte.split(/\s+/)) {
      if (id && !ids.includes(id)) ids.push(id);
    }
  }
  return ids.length > 0 ? ids.join(" ") : undefined;
}
