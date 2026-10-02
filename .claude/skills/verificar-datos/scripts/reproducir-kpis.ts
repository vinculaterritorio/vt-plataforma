/**
 * V-06 · Cada KPI recalculado desde `docs/datos/METRICAS.yml` coincide con lo
 * que sirve el M10 real.
 *
 * `METRICAS.yml` es el entregable de D1-3 y todavía no existe: sin él, esto es
 * `NO MEDIDO` y no otra cosa. Lo que sí queda escrito es el mecanismo, y la
 * forma que D1-3 tiene que darle a cada métrica para poder reproducirla:
 *
 *   metricas:
 *     - id: M-03
 *       unidad: conteo                      # conteo | tasa | porcentaje | duracion_dias | minutos
 *       reproduccion:
 *         endpoint: /indicators/snapshot
 *         campo: indicators[id=M-03].numerador
 *         sql: |                            # corre como vt_app_runtime con el tenant de la sesión
 *           SELECT count(*) FROM need
 *            WHERE created_at >= date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
 *
 * El SQL se ejecuta con `vt_app_runtime` y el mismo tenant que la sesión del
 * API, dentro de una transacción que siempre se revierte: lo que se compara es
 * lo que ESE tenant puede ver, igual que el endpoint.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { RAIZ, leerYaml, psql, pedir, mutado, verdeMutado, type Resultado } from "./lib.ts";
import type { Contexto } from "./checks.ts";

export interface MetricaReproducible {
  id: string;
  unidad?: string;
  reproduccion?: { endpoint: string; campo: string; sql: string };
}

/**
 * Lee un campo de una respuesta. Admite `a.b`, índices `[0]` y selectores
 * `[clave=valor]` sobre listas, que es lo que necesita el snapshot
 * (`indicators[id=M-03].numerador`).
 */
export function extraer(cuerpo: unknown, campo: string): unknown {
  const pasos = campo.match(/[^.[\]]+|\[[^\]]*\]/g) ?? [];
  let actual: unknown = cuerpo;
  for (const paso of pasos) {
    if (actual == null) return undefined;
    const selector = /^\[([^=\]]+)=([^\]]*)\]$/.exec(paso);
    const indice = /^\[(\d+)\]$/.exec(paso);
    if (selector) {
      if (!Array.isArray(actual)) return undefined;
      actual = actual.find((x) => String((x as Record<string, unknown>)?.[selector[1]!]) === selector[2]);
    } else if (indice) {
      actual = Array.isArray(actual) ? actual[Number(indice[1])] : undefined;
    } else {
      actual = (actual as Record<string, unknown>)[paso];
    }
  }
  return actual;
}

const aNumero = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * Diferencia 0, y 0,001 en tasas y porcentajes (criterios.yml → V-06). Para
 * el resto, «0» se lee como 1e-9: el mismo número pasa por el texto de `psql`
 * y por el JSON del API, y la última cifra decimal de una mediana puede no
 * sobrevivir a los dos viajes. Nada más ancho que eso.
 *
 * Ausente en los dos lados cuenta como coincidencia; ausente en uno solo, no.
 * Un 0 frente a un «no hay dato» es justo el defecto que esto tiene que ver.
 */
export function compararValor(
  esperado: number | null,
  servido: number | null,
  unidad: string,
  toleranciaTasas: number,
): { ok: boolean; diferencia: number | null } {
  if (esperado === null && servido === null) return { ok: true, diferencia: 0 };
  if (esperado === null || servido === null) return { ok: false, diferencia: null };
  const diferencia = Math.abs(esperado - servido);
  const tolerancia = unidad === "tasa" || unidad === "porcentaje" ? toleranciaTasas : 1e-9;
  return { ok: diferencia <= tolerancia, diferencia };
}

export async function reproducirKpis(ctx: Contexto): Promise<Resultado> {
  const id = "V-06";
  const c = ctx.criterios[id]!;
  const r = (estado: Resultado["estado"], valor: string, detalle: string[]): Resultado => ({
    id, nombre: c.nombre, estado, valor, umbral: c.umbral,
    causa: estado === "VERDE" ? null : estado === "NO MEDIDO" ? "precondición" : (c.causas[0] ?? null),
    detalle,
  });
  if (mutado(id)) return verdeMutado(id, c.nombre, c.umbral);

  const ruta = ctx.env.VD_METRICAS ?? join(RAIZ, "docs/datos/METRICAS.yml");
  if (!existsSync(ruta)) {
    return r("NO MEDIDO", "no existe docs/datos/METRICAS.yml", ["Es el entregable de D1-3, que espera la firma de P-03 para M-05, M-08 y M-12."]);
  }
  if (!ctx.conexion) return r("NO MEDIDO", "sin base", ["No hay base con la que hablar."]);
  if (!ctx.api || !ctx.api.organizationId) return r("NO MEDIDO", "sin API", [ctx.motivoSinApi]);

  const doc = leerYaml<{ metricas?: MetricaReproducible[] }>(ruta);
  const metricas = doc?.metricas ?? [];
  if (metricas.length === 0) return r("ROJO", "METRICAS.yml sin métricas", ["Un diccionario vacío no reproduce nada."]);

  const detalle: string[] = [];
  let malas = 0;
  const cache = new Map<string, unknown>();
  for (const m of metricas) {
    if (!m.reproduccion) {
      malas++;
      detalle.push(`✗ ${m.id}: sin bloque «reproduccion» — no se puede comprobar, y no comprobado no es verde`);
      continue;
    }
    const { endpoint, campo, sql } = m.reproduccion;
    let esperado: number | null;
    try {
      const filas = await psql(
        ctx.conexion,
        `BEGIN;
         SET LOCAL ROLE vt_app_runtime;
         SELECT set_config('vt.organization_id', :'org', true);
         ${sql.trim().replace(/;\s*$/, "")};
         ROLLBACK;`,
        { org: ctx.api.organizationId },
      );
      esperado = aNumero(filas.at(-1)?.[0]);
    } catch (e) {
      malas++;
      detalle.push(`✗ ${m.id}: el SQL no corrió — ${(e as Error).message.split("\n")[0]}`);
      continue;
    }
    if (!cache.has(endpoint)) {
      const resp = await pedir(ctx.api, endpoint);
      cache.set(endpoint, resp.status === 200 ? resp.cuerpo : { __estado: resp.status });
    }
    const cuerpo = cache.get(endpoint);
    const servido = aNumero(extraer(cuerpo, campo));
    const { ok, diferencia } = compararValor(esperado, servido, m.unidad ?? "conteo", c.tolerancia_tasas ?? 0.001);
    if (!ok) malas++;
    detalle.push(`${ok ? "✓" : "✗"} ${m.id}: SQL=${esperado ?? "∅"} · API ${endpoint} → ${campo} = ${servido ?? "∅"}${diferencia === null ? "" : ` (Δ ${diferencia})`}`);
  }
  return r(malas === 0 ? "VERDE" : "ROJO", `${metricas.length - malas}/${metricas.length} KPI reproducidos`, detalle);
}
