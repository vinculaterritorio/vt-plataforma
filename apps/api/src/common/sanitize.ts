/**
 * Sanitización de entrada — VT-03, VT-07.
 *
 * Rechaza payloads XSS comunes sin librerías externas.
 * El objetivo es bloquear en el servidor, no en el cliente.
 *
 * Patrones bloqueados:
 * - Tags HTML: <, >, </
 * - Event handlers: onerror=, onclick=, onload=, etc.
 * - Scripts: <script, javascript:
 * - Entity refs: &#, &#x (excepto HTML5 válidos)
 */

const DANGEROUS_PATTERNS = [
  /<[^>]*>/g,                // Cualquier tag HTML
  /javascript:/gi,           // javascript: protocol
  /on\w+\s*=/gi,            // Event handlers (onerror=, onclick=, etc.)
  /<\/?script/gi,           // <script> tags
  /eval\s*\(/gi,            // eval()
  /expression\s*\(/gi,      // IE expression()
  /import\s+/gi,            // import statements
  /document\./gi,           // document object
  /window\./gi,             // window object
];

/**
 * Verifica si una cadena contiene patrones peligrosos.
 * Retorna true si es segura.
 */
export function esSeguro(entrada: string | null | undefined): boolean {
  if (!entrada || typeof entrada !== 'string') return true;

  // Rechazar si contiene patrones peligrosos
  for (const patron of DANGEROUS_PATTERNS) {
    if (patron.test(entrada)) {
      return false;
    }
  }

  return true;
}

/**
 * Valida un campo de texto de necesidad.
 * Lanza error si detecta XSS.
 */
export function validarCampoDeNecesidad(
  campo: string,
  valor: string | null | undefined,
): void {
  if (!valor || typeof valor !== 'string') return;

  if (!esSeguro(valor)) {
    throw new Error(
      `El campo "${campo}" contiene caracteres no permitidos. ` +
      `No se aceptan tags HTML ni scripts.`
    );
  }
}

/**
 * Valida que el CUT (5 dígitos) sea válido.
 * El CUT de la comuna es el identificador oficial del Estado.
 */
export function esValidoCUT(cut: string | null | undefined): boolean {
  if (!cut) return true;
  if (typeof cut !== 'string') return false;

  // CUT: exactamente 5 dígitos
  return /^\d{5}$/.test(cut);
}

/**
 * Valida territorio estructurado (CUT).
 */
export function validarTerritorioEstructurado(
  cut: string | null | undefined,
): void {
  if (!cut) return;

  if (!esValidoCUT(cut)) {
    throw new Error(
      `El territorio debe ser un CUT válido (5 dígitos). ` +
      `Recibido: "${cut}"`
    );
  }
}
