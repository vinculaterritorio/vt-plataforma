/**
 * Registro de uso de IA — M12, RF-004 y RF-005.
 * DDL: db/migrations/0022_registro_de_ia.sql y 0024_catalogo_de_agentes.sql.
 *
 * Proveedor y modelo ya se anotaban en el historial de auditoría. El consumo no,
 * y sin él el registro no sirve para lo único que sirve un registro de consumo:
 * decidir. Saber que se usa Gemini flash-lite no responde a si conviene seguir
 * usándolo.
 *
 * Dos cosas que este módulo no hace, a propósito:
 *
 *  - **No convierte tokens a dinero.** El precio de un modelo cambia sin avisar
 *    y un número guardado con el precio de hoy miente mañana. Se guardan los
 *    tokens, que son un hecho; el precio es una consulta.
 *  - **No falla la petición si el registro falla.** Que no se pueda anotar el
 *    gasto no es razón para negarle la ayuda a quien la pidió. Se avisa por
 *    consola y se sigue: el registro es importante, la persona lo es más.
 *
 * Eso segundo dejó de ser teórico con la migración 0024: `purpose` y
 * `agent_code` están atados al catálogo de ANX-09, así que un código no
 * catalogado hace fallar el INSERT y esa fila se pierde. Es el precio elegido —
 * mejor perder la anotación que guardar para siempre un código que no existe en
 * una tabla que no admite UPDATE.
 */
import type { RequestContext } from "@vt/contracts";
import { withTenantContext, type Tx } from "@vt/auth";
import type { ConsumoDelModelo } from "./ai.port";
import type { CodigoDeAgente } from "./agentes.catalogo";

export interface InteraccionDeIa {
  /**
   * Qué función pidió la ayuda (RF-003). Ya no es texto libre: es el código de
   * agente de ANX-09, y el tipo lo impone antes de compilar igual que el CHECK
   * lo impone antes de escribir.
   */
  purpose: CodigoDeAgente;
  /** El mismo código, con clave foránea al catálogo. Ver la migración 0024. */
  agentCode?: CodigoDeAgente | null;
  /** Con qué versión de prompt corrió el agente. NULL = el agente no la declara. */
  promptVersion?: string | null;
  subjectType: string;
  subjectId?: string | null;
  provider: string;
  model: string;
  outcome: "ok" | "no_disponible";
  usage?: ConsumoDelModelo | undefined;
  latencyMs?: number | undefined;
}

export const registrarInteraccion = async (
  tx: Tx,
  ctx: RequestContext,
  i: InteraccionDeIa,
): Promise<void> =>
  withTenantContext(tx, ctx, async (t) => {
    await t.query(
      `INSERT INTO ai_interaction
         (organization_id, requested_by, purpose, agent_code, prompt_version,
          subject_type, subject_id,
          provider, model, outcome, prompt_tokens, output_tokens, total_tokens, latency_ms)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
      [
        ctx.organizationId,
        ctx.identityId,
        i.purpose,
        i.agentCode ?? null,
        i.promptVersion ?? null,
        i.subjectType,
        i.subjectId ?? null,
        i.provider,
        i.model,
        i.outcome,
        // Ausente es NULL, nunca cero: «no lo sabemos» y «no consumió» no son lo
        // mismo, y sólo uno de los dos se puede sumar.
        i.usage?.promptTokens ?? null,
        i.usage?.outputTokens ?? null,
        i.usage?.totalTokens ?? null,
        i.latencyMs ?? null,
      ],
    );
  });

/**
 * Lo que gastó esta organización. RLS ya decidió que es sólo la suya.
 *
 * Se agrupa también por agente (RF-003 + RF-005): «cuánto cuesta la IA» no es
 * una pregunta útil si no se puede partir por función. Las filas anteriores a
 * la migración 0024 tienen `agent_code` NULL y salen agrupadas ahí, en vez de
 * atribuirse a un agente que en su momento no existía.
 */
export const listarInteracciones = async (
  tx: Tx,
  ctx: RequestContext,
): Promise<Record<string, unknown>[]> =>
  withTenantContext(tx, ctx, async (t) => {
    const r = await t.query(
      // LEFT JOIN, no JOIN: las filas anteriores a 0024 tienen `agent_code`
      // NULL y tienen que seguir saliendo. Con un JOIN a secas desaparecerían
      // del agregado y el gasto total mostrado sería MENOR que el real, que es
      // la peor forma de equivocarse en un registro de consumo.
      //
      // El nombre se une aquí y no se copia al front: los once nombres ya
      // tienen dos copias —la unión de TypeScript y el CHECK del motor— y una
      // tercera en el navegador se separaría de las otras sin que nada avise.
      // `ai_agent` no tiene RLS y el rol de la aplicación sólo tiene SELECT
      // sobre él (comprobado en la base), así que unirlo no abre nada.
      `SELECT i.agent_code, a.name AS agent_name, i.provider, i.model, i.outcome,
              count(*)::int                    AS llamadas,
              sum(i.total_tokens)::bigint      AS tokens,
              sum(i.latency_ms)::bigint        AS latencia_total_ms,
              max(i.created_at)                AS ultima
         FROM ai_interaction i
         LEFT JOIN ai_agent a ON a.code = i.agent_code
        GROUP BY i.agent_code, a.name, i.provider, i.model, i.outcome
        ORDER BY max(i.created_at) DESC`,
    );
    return Array.isArray(r) ? (r as Record<string, unknown>[]) : [];
  });
