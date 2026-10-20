/**
 * #331: la frase del 403 para quien pide los procesos de la región observada
 * sin ser el gobierno regional con relación vigente. Una sola fuente: la usan
 * el guard (`regional.observe`, tipo y rol) y el servicio (la relación vigente,
 * que vive en la base), para que CORFO, una relación revocada y una
 * universidad reciban el mismo texto.
 */
export const MENSAJE_NO_OBSERVA =
  "Esta vista es del gobierno regional que observa su región. Si tu organización debería tenerla, pídeselo a la administración de la plataforma.";

/**
 * #332 (pregunta 6.4 del inventario, propuesta I-35): un organismo del Estado
 * OBSERVA las cifras del territorio; no registra mediciones. La frase del 403
 * de `indicator.record` para una organización `estado` —gobierno regional con
 * o sin relación, CORFO, SERCOTEC—. Empresa, universidad y operador siguen
 * registrando las suyas.
 */
export const MENSAJE_ESTADO_NO_REGISTRA_MEDICIONES =
  "Un organismo del Estado consulta las cifras del territorio; no registra mediciones. Cada organización registra las suyas.";
