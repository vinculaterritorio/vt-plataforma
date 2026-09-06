/**
 * Exportación masiva de un catálogo — VT-SEC-EXP-001, VT-INT-EXP-001 (P0).
 *
 * Tres requisitos P0 del registro maestro son la MISMA carencia contada tres
 * veces, y así estaba escrito en la declaración de trazabilidad desde que se
 * midió: «no existe ninguna exportación masiva, ni por tanto su control; cuando
 * exista, el control va con ella». Esto es esa vez.
 *
 *   VT-SEC-EXP-001 (P0)     controlar y auditar exportaciones masivas
 *   VT-INT-EXP-001 (P0)     distinguir permiso de ver de permiso de exportar
 *   VT-TST-SEC-TEN-003 (P0) probar aislamiento cross-tenant en exportaciones
 *
 * ------------------------------------------------- POR QUÉ NO ES UN LISTADO MÁS
 *
 * Ver una ficha y descargarse el catálogo entero no son la misma acción aunque
 * devuelvan los mismos datos. Una se hace de a una y deja a la persona dentro
 * del sistema; la otra saca una copia completa que ya vive fuera, donde no hay
 * RLS, ni sesión que caduque, ni membresía que revocar. Por eso el registro
 * maestro pide un permiso aparte, y por eso el control está aquí y no en la
 * capa HTTP: quien exporta pasa por esta función o no exporta.
 *
 * ------------------------------------------------------------------ EL TOPE
 *
 * `FILAS_MAXIMAS` es un número puesto a mano, como los demás trinquetes del
 * repositorio. Una exportación sin tope no es una exportación: es una copia de
 * la base de datos por HTTP. Con tope, sacar todo obliga a filtrar y a repetir,
 * y cada repetición deja su propia fila en la bitácora —que es exactamente lo
 * que «auditar exportaciones masivas» quiere poder ver—.
 *
 * ------------------------------------------------------ LA BITÁCORA, EN LA MISMA
 *
 * El evento se escribe en la MISMA transacción que la lectura. Si la evidencia
 * no entra, la exportación tampoco: no hay copia sin rastro. Es VT-NFR-DAT-001,
 * y es la única forma de que el control no dependa de que nadie se olvide.
 *
 * El detalle lleva un contador y un código —`rowCount`, `format`— y ni un
 * carácter de texto libre, que es lo que el CHECK de la migración 0040 impone
 * sobre `audit_event.detail` y lo que `data/privacidad.md` §2 exige. Los
 * filtros usados NO se registran: `q` es texto escrito por una persona.
 */
import { DomainError, ErrorCodes, type RequestContext } from "@vt/contracts";
import type { Tx } from "@vt/auth";
import { registrarEvento } from "../audit/audit.service";

/**
 * Cinco mil filas. El corpus real de una organización del piloto está tres
 * órdenes de magnitud por debajo, así que hoy no estorba a nadie; el día que
 * estorbe, subirlo es una decisión que se escribe aquí con su motivo, y quien
 * la tome verá antes esta frase.
 */
export const FILAS_MAXIMAS = 5000;

/** Fin de línea de RFC 4180. Se construye por código para no escribir barras. */
const CRLF = String.fromCharCode(13, 10);
const RETORNO = String.fromCharCode(13);
const SALTO = String.fromCharCode(10);
const TABULADOR = String.fromCharCode(9);

/**
 * Un valor que EMPIEZA por uno de estos caracteres lo interpreta como fórmula
 * la hoja de cálculo que abra el archivo, no el navegador que lo descarga. Es
 * la inyección de CSV: un título de necesidad que empiece por `=` se convierte
 * en código que se ejecuta en el equipo de quien abre la exportación, con sus
 * permisos y fuera de esta aplicación por completo.
 *
 * Y este producto es terreno fértil para eso: los títulos y las descripciones
 * los escribe una persona de una empresa, y la exportación la abre otra persona
 * de la universidad. Va de un tenant a un equipo ajeno.
 */
const ARRANQUES_PELIGROSOS = ["=", "+", "-", "@", TABULADOR, RETORNO];

/**
 * Neutraliza la fórmula anteponiendo una comilla simple, que es lo que hacen
 * las hojas de cálculo para decir «esto es texto». Sí, altera el dato: un
 * teléfono «-56...» sale como «'-56...». Se prefiere un dato con un carácter de
 * más a un archivo que ejecuta código en el equipo de quien lo abre.
 */
export const neutralizarFormula = (valor: string): string =>
  valor.length > 0 && ARRANQUES_PELIGROSOS.includes(valor[0]!) ? "'" + valor : valor;

/** Comillado de RFC 4180: sólo cuando hace falta, y las comillas se duplican. */
export const celdaCsv = (bruto: unknown): string => {
  if (bruto === null || bruto === undefined) return "";
  const texto = neutralizarFormula(
    bruto instanceof Date ? bruto.toISOString() : String(bruto),
  );
  const necesitaComillas =
    texto.includes('"') ||
    texto.includes(",") ||
    texto.includes(SALTO) ||
    texto.includes(RETORNO) ||
    texto !== texto.trim();
  return necesitaComillas ? '"' + texto.split('"').join('""') + '"' : texto;
};

export interface ColumnaExportada {
  clave: string;
  cabecera: string;
}

export const aCsv = (
  columnas: readonly ColumnaExportada[],
  filas: readonly Record<string, unknown>[],
): string =>
  [
    columnas.map((c) => celdaCsv(c.cabecera)).join(","),
    ...filas.map((f) => columnas.map((c) => celdaCsv(f[c.clave])).join(",")),
  ].join(CRLF) + CRLF;

export interface ExportacionSolicitada {
  /** Qué se exporta: 'need' | 'challenge'. Va al tipo de evento y al nombre. */
  sujeto: string;
  /** Lee las filas bajo el tenant del contexto. RLS hace el aislamiento. */
  leer: (tx: Tx, ctx: RequestContext) => Promise<Record<string, unknown>[]>;
  columnas: readonly ColumnaExportada[];
}

export interface Exportacion {
  csv: string;
  filas: number;
  nombreDeArchivo: string;
}

/**
 * Lee, comprueba el tope, escribe la bitácora y devuelve el CSV. En ese orden y
 * en una sola transacción.
 *
 * El aislamiento entre organizaciones NO lo hace esta función: lo hace RLS,
 * porque `leer` consulta bajo `withTenantContext`. Aquí se dice para que quede
 * escrito dónde vive de verdad —VT-TST-SEC-TEN-003 lo prueba por los dos lados
 * en `exportaciones-http.test.ts`—.
 */
export const exportar = async (
  tx: Tx,
  ctx: RequestContext,
  peticion: ExportacionSolicitada,
): Promise<Exportacion> => {
  const filas = await peticion.leer(tx, ctx);

  if (filas.length > FILAS_MAXIMAS) {
    throw new DomainError(
      ErrorCodes.VALIDATION_FAILED,
      `La exportación devuelve ${filas.length} filas y el máximo por descarga es ${FILAS_MAXIMAS}. Filtra y repite: cada descarga queda registrada.`,
    );
  }

  await registrarEvento(tx, ctx, {
    eventType: peticion.sujeto === "need" ? "NeedsExported" : "ChallengesExported",
    subjectType: "export",
    // El sujeto de una exportación es el catálogo de la organización, no una
    // fila. La organización activa es el identificador que le corresponde.
    subjectId: ctx.organizationId!,
    detail: { rowCount: filas.length, format: "csv" },
  });

  return {
    csv: aCsv(peticion.columnas, filas),
    filas: filas.length,
    nombreDeArchivo: `${peticion.sujeto}s.csv`,
  };
};
