/**
 * Une el `aria-invalid` de un campo con el de quien lo usa.
 *
 * Es la misma decisión que `describedBy` tomó para `aria-describedby` (#276):
 * lo que sabe el componente y lo que sabe la pantalla se SUMAN, no se pisan.
 *
 * Hasta el 02-10-2026 dependía de dónde cayera el `{...props}` en cada campo:
 * en Checkbox, Radio, Textarea y Select quien pasaba `aria-invalid={false}`
 * apagaba la marca con el mensaje de error a la vista; en Input y Combobox
 * quien pasaba `aria-invalid` sin `error` lo perdía.
 *
 * Regla: inválido si el componente muestra un error O si quien lo usa lo dice.
 * `grammar` y `spelling` de quien lo usa se respetan mientras no haya error;
 * con error manda `true`, que es el caso general.
 */
type AriaInvalid = boolean | "true" | "false" | "grammar" | "spelling" | undefined;

export function invalido(
  hayError: boolean,
  delConsumidor: AriaInvalid,
): boolean | "grammar" | "spelling" {
  if (hayError) return true;
  if (delConsumidor === "grammar" || delConsumidor === "spelling") return delConsumidor;
  return delConsumidor === true || delConsumidor === "true";
}
