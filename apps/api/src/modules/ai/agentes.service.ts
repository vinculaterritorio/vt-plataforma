/**
 * Catálogo de agentes — VT-M12-RF-003 «Configurar agentes por función».
 * DDL: db/migrations/0024_catalogo_de_agentes.sql.
 *
 * Lee la fila del agente que va a atender esta petición. Lo que la fila decide:
 *
 *  · `enabled=false` → el agente no se invoca. Es el kill switch POR AGENTE que
 *    ADR-006 §5 pide («cualquier agente … puede deshabilitarse en caliente») y
 *    que hasta ahora no existía: sólo había uno global que apagaba la IA entera.
 *  · `provider` / `model` → si vienen, mandan sobre el entorno. NULL = hereda.
 *
 * ── Un código que no está en el catálogo es un ERROR, no un mock ────────────
 *
 * `obtenerAgente` lanza `AgenteNoConfigurado` cuando la fila no existe. La
 * tentación es devolver un asistente por defecto para «no romper»; eso convierte
 * un error de configuración en una llamada silenciosa a otro proveedor, que es
 * exactamente lo que ADR-006 §1 prohíbe: «ningún agente se invoca si no está
 * registrado y habilitado». Que se note es el objetivo.
 *
 * ── Cacheado por petición, no por proceso ───────────────────────────────────
 *
 * El caché es un `Map` que nace y muere con la petición (`cacheDeAgentes()` en
 * el controlador). Un caché de proceso convertiría `enabled=false` en «en
 * caliente dentro de media hora», y entonces no es un interruptor: ADR-006 pide
 * poder apagar un agente DURANTE un incidente. El coste de no cachear entre
 * peticiones es un SELECT por clave primaria.
 */
import type { Tx } from "@vt/auth";
import { esCodigoDeAgente, type CodigoDeAgente } from "./agentes.catalogo";

export interface AgenteConfigurado {
  code: CodigoDeAgente;
  name: string;
  purpose: string;
  enabled: boolean;
  /** NULL en base = hereda del entorno. */
  provider: string | null;
  model: string | null;
  hitlLevel: string;
  promptVersion: string | null;
}

/**
 * Configuración ausente o inválida. No es `AiNoDisponible`: aquello significa
 * «el proveedor no responde» y se le dice a la persona; esto significa «este
 * despliegue está mal montado» y hay que arreglarlo, no reintentarlo.
 */
export class AgenteNoConfigurado extends Error {
  constructor(public readonly code: string) {
    super(
      `El agente "${code}" no está en el catálogo (ai_agent, migración 0024). ` +
        "No se elige otro por su cuenta: revisa la configuración.",
    );
    this.name = "AgenteNoConfigurado";
  }
}

/** Caché de UNA petición. Se crea en el controlador y se tira con la respuesta. */
export type CacheDeAgentes = Map<string, AgenteConfigurado>;

export const cacheDeAgentes = (): CacheDeAgentes => new Map();

export async function obtenerAgente(
  tx: Tx,
  code: string,
  cache?: CacheDeAgentes,
): Promise<AgenteConfigurado> {
  const enCache = cache?.get(code);
  if (enCache) return enCache;

  // Sin `withTenantContext`: `ai_agent` es catálogo de plataforma y no lleva
  // RLS (no tiene organization_id). Meterlo bajo tenant devolvería cero filas.
  const filas = (await tx.query(
    `SELECT code, name, purpose, enabled, provider, model, hitl_level, prompt_version
       FROM ai_agent
      WHERE code = $1`,
    [code],
  )) as unknown as Record<string, unknown>[];

  const fila = Array.isArray(filas) ? filas[0] : undefined;
  if (!fila) throw new AgenteNoConfigurado(code);

  // El CHECK del motor ya lo garantiza; esto lo garantiza también para
  // TypeScript, y cubre el caso de una base a la que le falte la migración.
  if (!esCodigoDeAgente(fila.code)) throw new AgenteNoConfigurado(String(fila.code));

  const agente: AgenteConfigurado = {
    code: fila.code,
    name: String(fila.name),
    purpose: String(fila.purpose),
    enabled: fila.enabled === true,
    provider: (fila.provider as string | null) ?? null,
    model: (fila.model as string | null) ?? null,
    hitlLevel: String(fila.hitl_level),
    promptVersion: (fila.prompt_version as string | null) ?? null,
  };

  cache?.set(code, agente);
  return agente;
}
