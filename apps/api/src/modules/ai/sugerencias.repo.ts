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
import { validarDetalle } from "../../bitacora/detalle";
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
 * El evento que deja constancia de CADA emisión de sugerencias — #283.
 *
 * ────────────────────────────────────────────────────────── QUÉ FALTABA
 *
 * M-08 es «sugerencias por disposición / total de sugerencias EMITIDAS», y las
 * emitidas se contaban en `ai_suggestion`, que es un borrador de trabajo: guarda
 * sólo el juego vigente de cada necesidad. `guardarSugerencias` borra el
 * anterior al volver a pedir asistencia y la clave foránea lo arrastra al
 * borrar la necesidad (0055). El denominador perdía todo lo reemplazado.
 *
 * El dueño decidió el 06-10-2026 (P-03, opción A): «registro duradero de
 * emisiones (tabla o evento de auditoría `SuggestionEmitted` sólo con ids y
 * contadores)». Va en la bitácora y no en una tabla nueva porque `audit_event`
 * ya cumple lo que se pide, medido el 07-10-2026:
 *
 *   · el rol de la aplicación sólo tiene INSERT y SELECT (0003): no se edita ni
 *     se borra;
 *   · `subject_id` no lleva clave foránea a `need`: borrar la necesidad no se
 *     lleva el evento;
 *   · lleva RLS forzada por organización (0003) y el CHECK de la 0040, que
 *     rechaza cualquier valor con espacios;
 *   · `event_type` no tiene catálogo ni CHECK: no hace falta migración.
 *
 * ──────────────────────────────────────── UN EVENTO POR PETICIÓN, CON CONTADOR
 *
 * `detail` lleva la necesidad, el código del agente y `rowCount`: CUÁNTAS
 * sugerencias se emitieron, que son las filas que quedan en `ai_suggestion`.
 * No lleva ni el texto ni la clase de ninguna —la clase la escribe el modelo y
 * tiene espacios— ni nada de la necesidad (`data/privacidad.md` §2.2).
 *
 * `analytics/snapshot.service.ts` lee este nombre y esa clave para M-08. No lo
 * importa de aquí —la frontera entre módulos (ADR-001) lo impide—: quien los
 * ata es `indicadores-m08-emisiones-http.test.ts`, que recorre la ruta entera.
 */
export const EVENTO_DE_EMISION = "SuggestionEmitted";

/**
 * Reemplaza el juego de sugerencias de una necesidad Y deja constancia de la
 * emisión.
 *
 * Reemplaza y no acumula: pedir asistencia otra vez deja obsoletas las
 * anteriores, y conservarlas permitiría aplicar una sugerencia de hace tres
 * peticiones sobre un texto que ya no se parece al que la origino.
 *
 * `organization_id` sale de `vt_current_org()`, la misma función que usa la
 * política de RLS. No se interpola desde ninguna parte.
 *
 * El evento de emisión se escribe AQUÍ, y no en quien llama, por dos motivos:
 *
 *  1. Marca el instante en que un juego sustituye a otro. M-08 atribuye cada
 *     disposición a la última emisión anterior a ella; si se pudiera reemplazar
 *     el juego sin dejar el evento, lo dispuesto sobre el juego nuevo se le
 *     cargaría al viejo. Las dos cosas ocurren juntas o no ocurre ninguna.
 *  2. El contador es lo que de verdad se guardó: este mismo filtro, no una
 *     cuenta hecha fuera que puede diferir.
 *
 * Se escribe también cuando no quedó ninguna sugerencia (`rowCount: 0`): no
 * suma emitidas, y sí dice que el juego anterior dejó de estar vigente.
 *
 * El módulo escribe la bitácora con su propio INSERT, como `needs` y
 * `challenges`, y pasa por `validarDetalle`, que es la puerta común.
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
  const detalle = {
    subjectId: needId,
    ...(agentCode ? { agentCode } : {}),
    rowCount: conservadas.length,
  };
  // Antes de tocar nada: un detalle que no cumple el contrato no deja ni juego
  // ni evento a medias.
  validarDetalle(detalle);
  await withTenantContext(tx, ctx, async () => {
    await tx.query(`DELETE FROM ai_suggestion WHERE need_id = $1`, [needId]);
    for (const s of conservadas) {
      await tx.query(
        `INSERT INTO ai_suggestion (organization_id, need_id, ref, kind, text, agent_code)
         VALUES (vt_current_org(), $1, $2, $3, $4, $5)`,
        [needId, s.suggestionId, s.kind, s.text, agentCode],
      );
    }
    // `performed_by_ai = true`: emitir lo hace el asistente (C-19, #299). Quién
    // lo pidió queda en `actor_identity`, como en `AiAssistanceRequested`.
    await tx.query(
      `INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type,
                                subject_id, performed_by_ai, detail, correlation_id)
       VALUES (vt_current_org(), $1, $2, 'need', $3, true, $4::jsonb, $5)`,
      [ctx.identityId, EVENTO_DE_EMISION, needId, JSON.stringify(detalle), ctx.correlationId],
    );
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

/** Lo que una persona hizo con una sugerencia. */
export type DisposicionDeSugerencia = "applied" | "applied_edited" | "discarded";

/**
 * El evento de bitácora de cada disposición. UNA sola tabla para los dos
 * sentidos: `apply-suggestion` la usa para escribir el evento y la lectura de
 * abajo para traducirlo de vuelta. Con dos listas, un cuarto estado añadido en
 * una sola se escribiría y no se leería nunca.
 */
export const EVENTO_POR_DISPOSICION: Readonly<Record<DisposicionDeSugerencia, string>> = {
  applied: "SuggestionApplied",
  applied_edited: "SuggestionAppliedWithEdits",
  discarded: "SuggestionDiscarded",
};

const DISPOSICION_POR_EVENTO = new Map<string, DisposicionDeSugerencia>(
  (Object.entries(EVENTO_POR_DISPOSICION) as [DisposicionDeSugerencia, string][]).map(
    ([disposicion, evento]) => [evento, disposicion],
  ),
);

export interface SugerenciaVigente extends SugerenciaGuardada {
  /** `null` = pendiente: nadie la aplicó ni la descartó todavía. */
  disposition: DisposicionDeSugerencia | null;
}

/**
 * El juego VIGENTE de sugerencias de una necesidad, cada una con su disposición.
 *
 * ─────────────────────────────────────────────── EL DEFECTO QUE ESTO CIERRA
 *
 * Medido el 01-10-2026 en la ficha de una necesidad: cuatro sugerencias en
 * pantalla y cero tras recargar. Estaban guardadas —la 0055 las guarda para que
 * `apply-suggestion` tenga contra qué comparar— pero sólo se podían leer de una
 * en una y sabiendo su `ref`; el juego entero existía únicamente en la respuesta
 * del POST que lo pidió.
 *
 * ──────────────────────────────────────────── DE DÓNDE SALE LA DISPOSICIÓN
 *
 * De la bitácora, que es donde consta: `ai_suggestion` no tiene columna de
 * estado y no se le añade una. Dos fuentes para el mismo hecho acaban
 * discrepando, y la que no admite UPDATE es la que manda.
 *
 * Es la misma lectura que M-08 (`analytics/snapshot.service.ts`, «última por
 * sugerencia»), a propósito: si la ficha y el indicador contaran distinto, uno
 * de los dos mentiría.
 *
 *  · se cruza por (necesidad, `ref`);
 *  · gana el ÚLTIMO evento —una sugerencia aplicada tal cual y luego aplicada
 *    con edición queda «con edición»—;
 *  · y el evento debe ser POSTERIOR a la emisión. `ref` se reutiliza en cada
 *    petición («sug-1», «sug-2»…) y pedir asistencia otra vez reemplaza el
 *    juego: sin esa condición, haber descartado la «sug-1» de ayer marcaría
 *    como descartada la «sug-1» de hoy, que nadie ha mirado.
 *
 * ─────────────────────────────────────────────────────────────── EL ORDEN
 *
 * Natural por `ref`: «sug-10» después de «sug-9». Alfabético, la décima se
 * colaría entre la primera y la segunda. El número se compara como `numeric`
 * para que un `ref` con muchos dígitos no reviente un `int`; un `ref` sin
 * número al final va detrás, por orden alfabético.
 *
 * Sólo lee. No llama a ningún proveedor ni registra consumo.
 */
export async function sugerenciasVigentes(
  tx: Tx,
  ctx: RequestContext,
  needId: string,
): Promise<SugerenciaVigente[]> {
  // Mismo guardián que `sugerenciaGuardada`: un id malformado no llega al motor.
  if (!ES_UUID.test(needId)) return [];

  return withTenantContext(tx, ctx, async () => {
    const resultado = await tx.query(
      `SELECT s.ref, s.kind, s.text, d.event_type
         FROM ai_suggestion s
         LEFT JOIN LATERAL (
           SELECT e.event_type
             FROM audit_event e
            WHERE e.subject_type = 'need'
              AND e.subject_id = s.need_id
              AND e.event_type = ANY($2::text[])
              AND e.detail->>'suggestionId' = s.ref
              AND e.occurred_at >= s.created_at
            ORDER BY e.occurred_at DESC, e.id DESC
            LIMIT 1
         ) d ON true
        WHERE s.need_id = $1
        ORDER BY (substring(s.ref from '([0-9]+)$'))::numeric NULLS LAST, s.ref`,
      [needId, [...DISPOSICION_POR_EVENTO.keys()]],
    );
    type Fila = { ref: string; kind: string; text: string; event_type: string | null };
    const filas: Fila[] = Array.isArray(resultado)
      ? (resultado as Fila[])
      : ((resultado as { rows?: Fila[] })?.rows ?? []);
    return filas.map((fila) => ({
      ref: fila.ref,
      kind: fila.kind,
      text: fila.text,
      field: campoDeLaClase(fila.kind),
      destino: destinoDeLaClase(fila.kind),
      disposition: (fila.event_type && DISPOSICION_POR_EVENTO.get(fila.event_type)) || null,
    }));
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
