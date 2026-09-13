/**
 * Qué significa «cambió el contexto», escrito UNA vez.
 *
 * Toda pantalla que enseñe datos de una organización tiene que volver a
 * pedirlos cuando la persona activa otro contexto. Sin esto, lo que quedaba en
 * pantalla era del contexto anterior —los permisos sí se recalculan, porque la
 * sesión cambia; los datos no— y se repintaba con el nombre del nuevo. Medido
 * el 09-09-2026 conduciendo el producto: con la ficha de una necesidad de la
 * UnACh abierta, activar la Secretaría Técnica dejaba esa necesidad en pantalla
 * rotulada como suya, mientras el API respondía 404 a esa misma necesidad.
 *
 * LA CLAVE ES LA MEMBRESÍA Y NO LA ORGANIZACIÓN, y no es un detalle: María
 * tiene DOS membresías en la Universidad Adventista —gestora institucional y
 * representante empresarial— y pasar de una a otra cambia lo que puede ver sin
 * cambiar de organización. Con `organizationId` ese caso se quedaba roto, y es
 * el que se midió devolviendo 200 mientras la pantalla decía «no existe».
 *
 * Devuelve una cadena y no el objeto: un objeto nuevo en cada render volvería a
 * disparar la carga en bucle. `"sin-contexto"` es un valor propio para que
 * «todavía no hay contexto» y «cambió a otro» no se confundan con `undefined`.
 */
import { useSession } from "./SessionContext";

export function useClaveDeContexto(): string {
  const { session } = useSession();
  return session?.activeContext?.membershipId ?? "sin-contexto";
}
