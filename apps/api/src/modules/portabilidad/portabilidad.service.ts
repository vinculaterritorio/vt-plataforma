/**
 * Todo lo que el sistema guarda de UNA ORGANIZACIÓN, reunido para entregárselo.
 *
 * ───────────────────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * Es el derecho del cliente a llevarse lo suyo si se va de la plataforma, y es
 * DISTINTO del derecho de una persona sobre sus datos —eso lo sirve
 * `GET /mis-datos-personales`—. Confundirlos daría por cumplido un requisito con
 * lo que resuelve el otro.
 *
 * El identificador del requisito no se escribe aquí: este repositorio trata
 * «citado en el código» como sinónimo de «hecho», y mientras el trinquete de
 * trazabilidad lo tenga declarado, citarlo pondría la puerta roja. Se busca por
 * «portabilidad» en `scripts/trazabilidad-declarada.mjs`.
 *
 * ──────────────────────────────────────── POR QUÉ LAS TABLAS NO SE ELIGEN AQUÍ
 *
 * Salen de `inventario-organizacion.ts`, y no de una lista escrita en este
 * archivo, por la misma razón que las columnas del derecho de acceso salen del
 * inventario personal: la diferencia entre un mapa y una copia del mapa. El
 * inventario está atado al esquema VIVO por
 * `scripts/check-inventario-organizacion.mjs`, que pone la puerta roja si
 * aparece una tabla con `organization_id` que nadie clasificó.
 *
 * Sin esa cadena, dentro de seis meses habría tablas que esta exportación no
 * conoce y nadie se enteraría hasta que un cliente pidiera irse.
 *
 * ───────────────────────────────────── EL NOMBRE DE UNA TABLA DENTRO DE UN SQL
 *
 * Aquí se interpola un identificador en la consulta, porque PostgreSQL no admite
 * parametrizar el nombre de una tabla. Los nombres vienen de una constante del
 * repositorio y no de nadie de fuera, así que hoy no hay entrada de usuario que
 * llegue hasta aquí —pero eso es una propiedad del llamador, no de esta función,
 * y las propiedades del llamador cambian—. Por eso cada identificador pasa por
 * `identificadorSeguro()` antes de entrar, y lo que no encaja REVIENTA en vez de
 * ejecutarse: una exportación que falla ruidosamente es reparable; una que
 * ejecuta lo que le metieron en el `orden`, no.
 *
 * ──────────────────────────────────────────── EL AISLAMIENTO NO LO HACE ESTO
 *
 * Lo hace RLS: se lee bajo `withTenantContext` y 34 de las 35 tablas servidas
 * llevan política por organización. Aun así CADA consulta filtra además por
 * `organization_id = $1` explícito, y no es redundancia inútil: `membership`,
 * `membership_pendiente` y `membership_substitution` NO tienen RLS —medido en
 * `pg_class`—, así que sin el filtro esta exportación entregaría las membresías
 * de toda la plataforma. Cinturón y tirantes donde el cinturón no existe.
 *
 * ───────────────────────────────────────────────────── LO QUE NO SALE, Y SE DICE
 *
 * · Las tres tablas omitidas del inventario, con su motivo, dentro de la propia
 *   respuesta. Callarlas convertiría «esto es todo lo tuyo» en una frase falsa.
 * · Los BYTES de los documentos. Sale la ficha de cada uno —nombre, tipo,
 *   tamaño, quién y cuándo—; el contenido vive en el almacenamiento de archivos
 *   y no cabe en un JSON. Va declarado en `pendientes`, contado, porque prometer
 *   «tus documentos» y entregar una lista de nombres sería peor que decir que
 *   faltan.
 * · Lo que cuelga de una fila sin `organization_id` propio. El inventario cubre
 *   el PRIMER nivel; el segundo viaja con su padre o no viaja, y cuál es cuál no
 *   lo sabe este archivo todavía.
 */
import { withTenantContext, type Tx } from "@vt/auth";
import type { RequestContext } from "@vt/contracts";
import { TABLAS_SERVIDAS, TABLAS_OMITIDAS } from "./inventario-organizacion";

/**
 * Las filas de una consulta, y REVIENTA si no reconoce la forma.
 *
 * `Tx.query` está tipado como `Promise<unknown>` y en este repositorio devuelve
 * el ARRAY directo; otros ayudantes aceptan además `{ rows }` porque algún doble
 * de prueba usa esa forma. Este empezó entendiendo sólo `{ rows }` y cayendo a
 * `[]`, y el efecto fue el peor que puede tener esta función concreta: la
 * exportación salió con las TREINTA Y CINCO tablas vacías y `completa: true`.
 * Sin error, sin aviso, y con la forma exacta de un archivo correcto.
 *
 * Por eso lo que no se reconoce lanza en vez de devolver una lista vacía. En
 * casi cualquier otro sitio un `?? []` es prudente; aquí es la diferencia entre
 * que un cliente se lleve sus datos y que se lleve un archivo que dice que ésos
 * son todos sus datos.
 */
const filas = <T>(r: unknown): T[] => {
  if (Array.isArray(r)) return r as T[];
  const rows = (r as { rows?: T[] } | null | undefined)?.rows;
  if (Array.isArray(rows)) return rows;
  throw new Error(
    "La consulta de portabilidad devolvió algo que no son filas: " +
      Object.prototype.toString.call(r) +
      ". Devolver una lista vacía aquí produciría una exportación vacía con " +
      "aspecto de completa, así que se falla ruidosamente.",
  );
};

/**
 * El tope por tabla.
 *
 * Diez mil, y no los quinientos del derecho de acceso personal ni los cinco mil
 * de una exportación de catálogo: aquí el objetivo ES la copia completa, así que
 * un tope bajo convierte el entregable en una muestra. Y tope hay, porque sin él
 * esto es un volcado de la base por HTTP.
 *
 * Lo que hace que el tope no mienta es `cortadas`: si una tabla lo alcanza, la
 * respuesta lo dice CON NOMBRE Y CIFRA y `completa` pasa a `false`. Una
 * portabilidad recortada en silencio es la peor de las tres opciones —peor que
 * una que falla—, porque el cliente se va creyendo que se lo llevó todo.
 */
export const TOPE_POR_TABLA = 10000;

/**
 * Un identificador de PostgreSQL que se puede interpolar sin miedo: minúsculas,
 * dígitos y guion bajo. Nada más, y nunca vacío.
 */
const SEGURO = /^[a-z_][a-z0-9_]*$/;

/** Una lista de columnas para un ORDER BY: identificadores separados por comas. */
export function identificadorSeguro(texto: string): string {
  const partes = texto.split(",").map((p) => p.trim());
  if (partes.length === 0 || partes.some((p) => !SEGURO.test(p))) {
    throw new Error(
      `Identificador SQL no admitido en el inventario de portabilidad: ${JSON.stringify(texto)}. ` +
        "Sólo minúsculas, dígitos y guion bajo, separados por comas. Esto revienta " +
        "a propósito: interpolar aquí lo que no encaja es ejecutar lo que venga.",
    );
  }
  return partes.join(", ");
}

export interface DatosDeLaOrganizacion {
  /** Qué organización, y cuándo se generó. */
  organizationId: string;
  generadoEn: string;
  /** `false` en cuanto una sola tabla alcanza el tope. */
  completa: boolean;
  /** Las tablas que alcanzaron el tope, con nombre y cifra. */
  cortadas: string[];
  /** Lo que NO va dentro y por qué — del inventario, no escrito aquí. */
  omitidas: { tabla: string; motivo: string }[];
  /** Huecos conocidos que no son omisiones declaradas. */
  pendientes: string[];
  /** Los datos, una clave por tabla servida. */
  datos: Record<string, Record<string, unknown>[]>;
}

/**
 * Lee, cuenta y devuelve. No escribe nada: el apunte del derecho ejercido lo
 * pone el controlador EN LA MISMA TRANSACCIÓN, igual que en el derecho de acceso
 * personal, para que no pueda haber datos entregados sin rastro de haberlos
 * entregado.
 */
export async function reunirDatosDeLaOrganizacion(
  tx: Tx,
  ctx: RequestContext,
): Promise<DatosDeLaOrganizacion> {
  const organizationId = String(ctx.organizationId);

  return withTenantContext(tx, ctx, async (t) => {
    const datos: Record<string, Record<string, unknown>[]> = {};
    const cortadas: string[] = [];

    for (const entrada of TABLAS_SERVIDAS) {
      const tabla = identificadorSeguro(entrada.tabla);
      const orden = identificadorSeguro(entrada.orden);

      /*
       * `TOPE + 1` a propósito: pedir uno de más es la única forma de distinguir
       * «hay exactamente el tope» de «hay más y se cortó». Pedir el tope justo y
       * comparar la longitud con el tope daría un aviso FALSO cada vez que el
       * corpus midiera exactamente diez mil, y —peor— ninguno cuando midiera
       * diez mil y una si el LIMIT fuera el tope a secas.
       */
      const leidas = filas<Record<string, unknown>>(
        await t.query(
          `SELECT * FROM ${tabla} WHERE organization_id = $1 ORDER BY ${orden} LIMIT $2`,
          [organizationId, TOPE_POR_TABLA + 1],
        ),
      );

      if (leidas.length > TOPE_POR_TABLA) {
        datos[entrada.tabla] = leidas.slice(0, TOPE_POR_TABLA);
        cortadas.push(
          `${entrada.tabla}: hay más de ${TOPE_POR_TABLA} filas y se devuelven ${TOPE_POR_TABLA}`,
        );
      } else {
        datos[entrada.tabla] = leidas;
      }
    }

    const documentos = datos.file_asset?.length ?? 0;

    return {
      organizationId,
      generadoEn: new Date().toISOString(),
      completa: cortadas.length === 0,
      cortadas,
      omitidas: TABLAS_OMITIDAS.map((o) => ({ tabla: o.tabla, motivo: o.motivo })),
      pendientes: [
        `El CONTENIDO de los ${documentos} documento(s) no va en este archivo: va su ficha ` +
          "(nombre, tipo, tamaño, autor y fecha). Los bytes viven en el almacenamiento de " +
          "archivos y se piden aparte.",
        "Lo que cuelga de una fila sin `organization_id` propio no lo cubre el inventario, " +
          "que es de primer nivel. Si falta algo que esperabas, eso es lo primero que hay " +
          "que mirar.",
      ],
      datos,
    };
  });
}
