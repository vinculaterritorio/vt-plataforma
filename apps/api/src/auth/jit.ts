/**
 * ¿Se le crea identidad a quien entra por primera vez? — UNA sola respuesta.
 *
 * ─────────────────────────────────────────────── POR QUÉ ESTO ES UN ARCHIVO
 *
 * El 21-09-2026 este interruptor estaba leído en DOS sitios y no decían lo
 * mismo:
 *
 *   · `db/identity.repository.ts` --el camino VIVO-- aceptaba «true»/«1»,
 *     rechazaba «false»/«0», y sin variable caía en `NODE_ENV !== "production"`.
 *   · `auth/oidc.config.ts` hacía `=== "true"` y punto: con «1» decía que NO, y
 *     sin variable decía que NO también.
 *
 * Dos lecturas del mismo nombre discrepan en dos casos reales —`=1`, y sin
 * definir fuera de producción— y la discrepancia no se ve: cada una vive en su
 * archivo y las dos parecen razonables.
 *
 * El riesgo no es teórico aunque hoy la segunda cuelgue de código no cableado.
 * Lo que decide este booleano es SI UN DESCONOCIDO ENTRA, y un interruptor de
 * seguridad con dos implementaciones tiene, en la práctica, la más permisiva de
 * las dos el día que alguien cablea la otra.
 *
 * ──────────────────────────────────── POR QUÉ EL DEFECTO DEPENDE DEL ENTORNO
 *
 * Sin variable, en producción es FALSE y fuera de producción es TRUE. Es una
 * asimetría deliberada y conviene entenderla antes de «arreglarla»: en
 * desarrollo y en las pruebas hace falta que cualquiera entre, y en producción
 * abrir la puerta a cualquier token válido es una decisión que alguien tiene que
 * tomar a propósito.
 *
 * El precio de esa asimetría está pagado en `identity.repository.ts`: como el
 * JIT nace apagado en producción, las invitaciones por correo se materializan
 * por `preautorizada()`, no por el JIT. Sin eso, invitar a alguien funcionaba en
 * desarrollo y no en producción, que es el peor sitio donde descubrirlo.
 */
export function isJitProvisioningEnabled(
  entorno: NodeJS.ProcessEnv = process.env,
): boolean {
  const raw = entorno.AUTH_ALLOW_JIT_PROVISIONING;
  if (raw === "false" || raw === "0") return false;
  if (raw === "true" || raw === "1") return true;
  return entorno.NODE_ENV !== "production";
}
