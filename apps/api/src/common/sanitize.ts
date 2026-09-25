/**
 * Rechazo de marcas que el navegador ejecutaría si alguien pintara el texto
 * como HTML. VT-03 y VT-07.
 *
 * No es una lista de palabras prohibidas. «documento», «ventana» o «importar»
 * son texto de una necesidad, y rechazarlos impide guardar. El navegador de
 * esta aplicación pinta el texto como texto: React no interpreta etiquetas.
 * Aquí sólo se niega lo que seguiría siendo ejecutable si en algún punto se
 * insertara como HTML.
 *
 * Las expresiones no llevan la bandera `g`. Con ella, `RegExp.test` recuerda
 * la posición y la llamada siguiente dice que un texto limpio está sucio.
 */

import { DomainError, ErrorCodes } from "@vt/contracts";

const MARCAS = [
  /<[^>]*>/i,
  /javascript\s*:/i,
  /on\w+\s*=/i,
  /<\/?\s*script/i,
];

export function esSeguro(entrada: string | null | undefined): boolean {
  if (!entrada) return true;
  return !MARCAS.some((patron) => patron.test(entrada));
}

export function validarCampoDeNecesidad(
  campo: string,
  valor: string | null | undefined,
): void {
  if (!valor || esSeguro(valor)) return;
  throw new DomainError(
    ErrorCodes.VALIDATION_FAILED,
    `El campo «${campo}» no puede incluir etiquetas ni código. Escríbelo como texto.`,
  );
}

/** Un CUT de comuna son cinco dígitos. Otra cosa es el nombre, y se conserva. */
export function esValidoCUT(cut: string | null | undefined): boolean {
  return typeof cut === "string" && /^\d{5}$/.test(cut);
}
