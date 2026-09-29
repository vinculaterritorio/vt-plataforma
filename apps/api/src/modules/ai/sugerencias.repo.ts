/**
 * Lo que la IA propuso, guardado, para que el servidor no tenga que creerle al
 * navegador.
 *
 * ─────────────────────────────────────────────────────── LOS DOS DEFECTOS
 *
 * Medidos el 13-09-2026 contra la API local, con sesión real de gestora
 * institucional y una necesidad con tres campos distintos:
 *
 *  1. **Aplicar cualquier sugerencia pisaba `description`.** El contrato traía
 *     `kind` —una etiqueta para leer— y `apply-suggestion` escribía siempre en
 *     el mismo campo. Aplicar «Objetivo esperado» borró la descripción que había
 *     escrito la persona y dejó un objetivo en su lugar. Tres de las cuatro
 *     clases que devuelve el modelo no tienen campo donde ir, así que tres de
 *     cada cuatro botones «Aplicar» destruían texto.
 *
 *  2. **La bitácora decía lo que dijera el cliente.** `disposition` llegaba en
 *     el cuerpo y se escribía tal cual en `audit_event`. Un POST con
 *     `finalText` inventado y `disposition: "applied"` quedó registrado como
 *     sugerencia de IA aplicada sin edición. `CLAUDE.md` pide lo contrario —«se
 *     registra como *aplicada con edición* cuando el texto DIFIERE de la
 *     sugerencia original»— y esa frase sólo se puede cumplir si alguien
 *     conserva la sugerencia original. Nadie la conservaba.
 *
 * Los dos se cierran igual: guardar lo propuesto y consultarlo al aplicar.
 *
 * ────────────────────────────────── POR QUÉ CADA FUNCIÓN ABRE SU withTenantContext
 *
 * Reciben el `RequestContext` del servidor —nunca un `organizationId` suelto,
 * que sería la puerta para que alguien pase el del cliente (ADR-026)— y abren
 * ellas mismas el contexto de inquilino. No se apoyan en que lo haya dejado
 * puesto quien llamó antes.
 *
 * Esto NO es celo: costó una corrida. La primera versión daba por hecho que el
 * contexto ya estaba fijado en la transacción, y lo estaba para el INSERT
 * —porque `auditar` corría justo antes y lo dejaba puesto— pero NO para el
 * SELECT del camino de aplicar. Resultado medido: las cuatro sugerencias
 * estaban en la tabla, con el `need_id` y el `ref` correctos, y la consulta
 * devolvía cero filas. `vt_current_org()` vacío y la política haciendo
 * exactamente su trabajo. Un fallo cerrado —404, nada se escribió— pero
 * indistinguible de «esa sugerencia no existe».
 *
 * La regla de la casa ya lo decía en `need.service.ts:7`: «toda query corre
 * dentro de withTenantContext». Depender del efecto lateral de la llamada
 * anterior es incumplirla con suerte.
 */

import { withTenantContext, type Tx } from "@vt/auth";
import type { RequestContext } from "@vt/contracts";
import { ES_UUID } from "../../common/uuid";
import { esSeguro } from "../../common/sanitize";
import {
  campoDeLaClase,
  destinoDeLaClase,
  type CampoDeNecesidad,
  type DestinoDeSugerencia,
  type Sugerencia,
} from "./ai.port";

/**
 * Las sugerencias del modelo que se pueden guardar y mostrar (#219).
 *
 * El texto lo escribe el proveedor de IA, no la persona, y no pasa por el pipe
 * de cuerpos. Una sugerencia con marcas HTML —o con U+0000, que PostgreSQL no
 * admite— se DESCARTA en vez de rechazar la petición: quien pidió ayuda no
 * escribió ese texto y no puede corregirlo. Se descarta entera y no se limpia:
 * reescribir lo que dijo el modelo rompería la comparación de
 * `apply-suggestion`, que mide si la persona editó lo propuesto.
 */
export function sugerenciasSinMarcas(sugerencias: readonly Sugerencia[]): {
  conservadas: Sugerencia[];
  descartadas: number;
} {
  const conservadas = sugerencias.filter((s) => {
    for (const valor of [s.text, s.kind]) {
      if (typeof valor !== "string") return false;
      if (valor.includes("\u0000") || !esSeguro(valor)) return false;
    }
    return true;
  });
  return { conservadas, descartadas: sugerencias.length - conservadas.length };
}

export interface SugerenciaGuardada {
  ref: string;
  kind: string;
  text: string;
  /**
   * DERIVADO del `kind`, no guardado.
   *
   * La tabla no tiene columna `field` a proposito. El destino de cada clase es
   * una decision de producto que vive en `CAMPO_POR_CLASE` (ai.port.ts); si
   * manana se decide que «Objetivo esperado» ya tiene donde ir, esa decision
   * debe aplicarse a las sugerencias que ya estan guardadas, no quedar
   * congelada en filas viejas que mandarian sobre la regla nueva.
   */
  field: CampoDeNecesidad | null;
  /**
   * Destino completo. Sin esto el controlador no puede distinguir «no va a
   * ninguna parte» de «va al desafío, no a la necesidad», y las dos merecen
   * mensajes distintos: la primera es una sugerencia para leer, la segunda es
   * una que la persona puede usar HOY, en otro sitio.
   */
  destino: DestinoDeSugerencia | null;
}

/**
 * Reemplaza el juego de sugerencias de una necesidad.
 *
 * Reemplaza y no acumula: pedir asistencia otra vez deja obsoletas las
 * anteriores, y conservarlas permitiría aplicar una sugerencia de hace tres
 * peticiones sobre un texto que ya no se parece al que la origino.
 *
 * `organization_id` sale de `vt_current_org()`, la misma función que usa la
 * política de RLS. No se interpola desde ninguna parte.
 */
export async function guardarSugerencias(
  tx: Tx,
  ctx: RequestContext,
  needId: string,
  sugerencias: Sugerencia[],
  agentCode: string | null,
): Promise<void> {
  // Defensa en profundidad: el controlador ya filtra con la misma función antes
  // de responder; aquí se repite para que ningún otro llamador guarde marcas.
  const { conservadas } = sugerenciasSinMarcas(sugerencias);
  await withTenantContext(tx, ctx, async () => {
    await tx.query(`DELETE FROM ai_suggestion WHERE need_id = $1`, [needId]);
    for (const s of conservadas) {
      await tx.query(
        `INSERT INTO ai_suggestion (organization_id, need_id, ref, kind, text, agent_code)
         VALUES (vt_current_org(), $1, $2, $3, $4, $5)`,
        [needId, s.suggestionId, s.kind, s.text, agentCode],
      );
    }
  });
}

/**
 * La sugerencia tal como la propuso el modelo, o `null` si no existe para esta
 * necesidad EN ESTE CONTEXTO.
 *
 * `null` cubre dos casos que desde fuera son el mismo y deben seguir siéndolo:
 * la sugerencia no existe, o existe y es de otra organización —la RLS no
 * devuelve la fila—. Distinguirlos en la respuesta le diría a quien pregunta
 * que ahí hay algo suyo que no puede ver.
 */
export async function sugerenciaGuardada(
  tx: Tx,
  ctx: RequestContext,
  needId: string,
  ref: string,
): Promise<SugerenciaGuardada | null> {
  /*
   * Un id que no es un UUID no llega a PostgreSQL, por el mismo motivo que en
   * `need.service.ts:21`: `need_id` es de tipo `uuid` y `WHERE need_id = $1` con
   * «no-es-un-uuid» no devuelve cero filas, revienta con 22P02 y sale un 500
   * donde el contrato promete 404.
   *
   * Lo aprendí rompiendolo: al meter esta consulta DELANTE de `guardarBorrador`
   * —que ya tenia el guardian— las rutas de aplicar sugerencia empezaron a dar
   * 500 con un id malformado, y lo cazo `m03-necesidades-http`. Poner una
   * consulta nueva por delante de una protegida deja la ruta desprotegida.
   */
  if (!ES_UUID.test(needId)) return null;

  return withTenantContext(tx, ctx, async () => {
  // `Tx.query` de @vt/auth devuelve `unknown` a proposito: obliga a mirar la
  // forma en vez de asumirla. Ver el comentario de abajo.
  const resultado = await tx.query(
    `SELECT ref, kind, text
       FROM ai_suggestion
      WHERE need_id = $1 AND ref = $2`,
    [needId, ref],
  );
  // `Tx.query` devuelve filas; `Pool.query` devuelve {rows}. La distincion es la
  // misma que costo el 403 de H-009 (L-087): aqui se contemplan las dos.
  type Fila = { ref: string; kind: string; text: string };
  const filas: Fila[] = Array.isArray(resultado)
    ? (resultado as Fila[])
    : ((resultado as { rows?: Fila[] })?.rows ?? []);
    const fila = filas[0];
    if (!fila) return null;
    return {
      ...fila,
      field: campoDeLaClase(fila.kind),
      destino: destinoDeLaClase(fila.kind),
    };
  });
}

/**
 * Compara el texto final con el propuesto para decidir la disposición.
 *
 * La normalización es deliberadamente mínima —espacios de los extremos y
 * secuencias de espacios en blanco— porque el objetivo es distinguir «lo dejó
 * tal cual» de «lo cambió», no medir cuánto. Un salto de línea que el navegador
 * añade al pintar un textarea no es una edición de la persona; cambiar una
 * palabra sí.
 */
export const normalizar = (texto: string): string =>
  texto.trim().replace(/\s+/g, " ");

export const disposicionMedida = (
  textoPropuesto: string,
  textoFinal: string,
): "applied" | "applied_edited" =>
  normalizar(textoPropuesto) === normalizar(textoFinal) ? "applied" : "applied_edited";
