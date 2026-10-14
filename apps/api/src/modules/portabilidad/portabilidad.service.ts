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
 * `organization_id = $1` explícito, y no es redundancia inútil. `membership`
 * lleva RLS desde 0073/0075 (#254, #263), pero con el inquilino puesto deja ver
 * también las membresías de las co-ejecutoras de un proyecto propio (RF-004),
 * que no son de este cliente: sin el filtro saldrían en su archivo. Cinturón y
 * tirantes.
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
 *
 * ───────────────────────────────────────────────────────── LOS DOS NIVELES
 *
 * Primer nivel: las tablas con `organization_id`. Segundo: las que NO lo llevan
 * y cuelgan de una que sí --actas de reunión, participantes, miembros de
 * proyecto, postulaciones a prácticas--. Sin el segundo, esto copiaba las
 * cabeceras de una institución y no la institución.
 *
 * El padre de cada colgada se DECLARA y no se deriva, porque seis de las doce
 * tienen dos llaves foráneas legítimas y llevan a conjuntos distintos: por
 * `project` salen los miembros de MIS proyectos, por `membership` los proyectos
 * ajenos donde participa MI gente. El inventario dice cuál manda.
 */
import { withTenantContext, type Tx } from "@vt/auth";
import type { RequestContext } from "@vt/contracts";
import {
  TABLAS_SERVIDAS,
  TABLAS_OMITIDAS,
  COLGADAS_SERVIDAS,
  COLGADAS_OMITIDAS,
  COLUMNAS_EXCLUIDAS,
} from "./inventario-organizacion";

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
  /**
   * Columnas que NO salen aunque su tabla sí. Se declaran porque una tabla
   * servida a medias, sin decirlo, es la forma más silenciosa de entregar de
   * menos: el cliente ve la clave con filas dentro y no tiene manera de saber
   * que a cada fila le falta algo.
   */
  columnasExcluidas: { tabla: string; columna: string; motivo: string }[];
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

    /**
     * Qué se pide de una tabla: `*`, o la lista de columnas menos las excluidas.
     *
     * La exclusión se hace EN SQL y no filtrando el objeto después, y la
     * diferencia importa: `file_asset.content` puede pesar megas por fila, así
     * que traerlo a memoria para tirarlo sería pagar el precio entero --el de la
     * red, el del buffer y el del recolector-- a cambio de nada. Con la lista
     * explícita, PostgreSQL no lo lee.
     *
     * La lista sale del catálogo VIVO y no de una constante: una columna nueva
     * entra sola en la exportación, que es lo correcto para un derecho cuyo
     * incumplimiento es entregar de menos. Lo que NO puede entrar sola es una
     * columna que deba excluirse, y para eso está la puerta.
     */
    const seleccion = async (tabla: string, prefijo: string): Promise<string> => {
      const excluidas = COLUMNAS_EXCLUIDAS.filter((c) => c.tabla === tabla);
      if (excluidas.length === 0) return `${prefijo}.*`;
      const cols = filas<{ column_name: string }>(
        await t.query(
          `SELECT column_name FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = $1
            ORDER BY ordinal_position`,
          [tabla],
        ),
      ).map((f) => f.column_name);
      // Las que no salen en ninguna fila se quitan de la lista; las que no salen
      // sólo en ALGUNAS filas (`soloCuando`, I-19 de #357) se quedan, y en esas
      // filas valen NULL. La condición la decide la base, fila a fila, en la
      // misma consulta: el texto que no debe salir tampoco llega a este proceso.
      const fuera = new Set(excluidas.filter((c) => !c.soloCuando).map((c) => c.columna));
      const condicionadas = new Map(
        excluidas.filter((c) => c.soloCuando).map((c) => [c.columna, c.soloCuando!] as const),
      );
      const quedan = cols.filter((c) => !fuera.has(c));
      if (quedan.length === 0) {
        throw new Error(
          `La exclusión de columnas dejaría ${tabla} sin ninguna columna. ` +
            "Si la tabla entera no debe salir, se declara `sirve: false` con su motivo.",
        );
      }
      return quedan
        .map((c) => {
          const columna = `${prefijo}.` + identificadorSeguro(c);
          const cuando = condicionadas.get(c);
          return cuando
            ? `CASE WHEN (${cuando(prefijo)}) THEN NULL ELSE ${columna} END AS ${identificadorSeguro(c)}`
            : columna;
        })
        .join(", ");
    };

    for (const entrada of TABLAS_SERVIDAS) {
      const tabla = identificadorSeguro(entrada.tabla);
      const orden = identificadorSeguro(entrada.orden);
      const columnas = await seleccion(entrada.tabla, "o");

      /*
       * `TOPE + 1` a propósito: pedir uno de más es la única forma de distinguir
       * «hay exactamente el tope» de «hay más y se cortó». Pedir el tope justo y
       * comparar la longitud con el tope daría un aviso FALSO cada vez que el
       * corpus midiera exactamente diez mil, y —peor— ninguno cuando midiera
       * diez mil y una si el LIMIT fuera el tope a secas.
       */
      const leidas = filas<Record<string, unknown>>(
        await t.query(
          `SELECT ${columnas} FROM ${tabla} o WHERE o.organization_id = $1
            ORDER BY ${orden
              .split(", ")
              .map((c) => "o." + c)
              .join(", ")} LIMIT $2`,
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

    /*
     * El SEGUNDO NIVEL: lo que es de la organización sin llevar
     * `organization_id`, leído por su padre declarado.
     *
     * `SELECT t.*` y no `SELECT *`: con el JOIN, un `*` a secas traería también
     * las columnas del padre, que ya salen por su propia clave. El archivo
     * tendría el convenio repetido dentro de cada enlace suyo.
     *
     * Y el ORDER BY se cualifica con `t.`: `id` existe en las dos tablas de casi
     * todos estos pares, así que sin cualificar PostgreSQL corta con «column
     * reference is ambiguous» —un 500 en el mejor caso, y en el peor un orden
     * que no es el que se declaró—.
     *
     * SOBRE `WHERE p.organization_id = $1`, Y LO QUE LAS PRUEBAS NO MIDEN
     *
     * Aquí ese filtro es REDUNDANTE hoy: las doce colgadas tienen RLS —medido en
     * `pg_class`, las doce en `true`—, así que el aislamiento lo hace el motor.
     * Se comprobó saboteándolo: neutralizado el filtro, las DOCE pruebas siguen
     * en verde. Queda escrito para que nadie lea el `WHERE` como una garantía
     * probada, porque no lo es.
     *
     * Se mantiene igualmente, por lo mismo que en el primer nivel: el día que
     * aparezca una colgada sin política —o que alguien quite una— este filtro es
     * lo único entre el archivo de un cliente y los datos de otro. Es defensa en
     * profundidad, y la diferencia con el primer nivel es que allí `membership`
     * NO tiene RLS y la prueba SÍ lo caza.
     */
    for (const entrada of COLGADAS_SERVIDAS) {
      const tabla = identificadorSeguro(entrada.tabla);
      const columnas = await seleccion(entrada.tabla, "t");
      const padre = identificadorSeguro(entrada.via.padre);
      const columna = identificadorSeguro(entrada.via.columna);
      const orden = identificadorSeguro(entrada.orden)
        .split(", ")
        .map((c) => "t." + c)
        .join(", ");

      const leidas = filas<Record<string, unknown>>(
        await t.query(
          `SELECT ${columnas} FROM ${tabla} t
             JOIN ${padre} p ON p.id = t.${columna}
            WHERE p.organization_id = $1
            ORDER BY ${orden} LIMIT $2`,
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
      omitidas: [...TABLAS_OMITIDAS, ...COLGADAS_OMITIDAS].map((o) => ({
        tabla: o.tabla,
        motivo: o.motivo,
      })),
      columnasExcluidas: COLUMNAS_EXCLUIDAS.map((c) => ({
        tabla: c.tabla,
        columna: c.columna,
        motivo: c.motivo,
      })),
      pendientes: [
        `El CONTENIDO de los ${documentos} documento(s) no va en este archivo: va su ficha ` +
          "--nombre, tipo, tamaño, autor y fecha-- y con ella se descarga cada uno desde la " +
          "pantalla a la que pertenece: la necesidad, el convenio o la postulación a fondos, " +
          "que son los tres sitios desde los que se suben y los tres que tienen descarga. El " +
          "motivo de que no viajen aquí está en `columnasExcluidas`.",
        `Van ${TABLAS_SERVIDAS.length} tablas propias de la organización y ` +
          `${COLGADAS_SERVIDAS.length} que cuelgan de ellas (actas, participantes, miembros ` +
          "de proyecto y demás). Lo que no aparezca por ninguna de esas vías no está en el " +
          "modelo de datos de la organización, y conviene decirlo para que se pueda reclamar.",
      ],
      datos,
    };
  });
}
