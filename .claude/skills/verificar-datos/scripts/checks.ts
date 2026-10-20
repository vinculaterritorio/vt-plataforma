/**
 * Los controles V-01…V-11. Cada uno devuelve un `Resultado` y NUNCA un verde
 * que no midió: sin su precondición, `NO MEDIDO`.
 *
 * Nada de aquí escribe en la base salvo V-04, que lo hace dentro de una
 * transacción que siempre se revierte, y la sesión local de `lib.ts`, que se
 * borra al terminar.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { spawn } from "node:child_process";
import {
  DIR_SKILL, RAIZ, psql, numero, pedir, percentil, mutado, verdeMutado,
  type Api, type Conexion, type Criterio, type Resultado,
} from "./lib.ts";

export interface Contexto {
  conexion: Conexion | null;
  api: Api | null;
  /** Por qué no hay API, para decirlo en cada criterio que la necesita. */
  motivoSinApi: string;
  /**
   * Una sesión que SÍ lee la analítica territorial (#332: gobierno regional
   * con relación vigente o plataforma con contexto), para la comparación y
   * `/network/by-region`. `null` = no hay ninguna, y lo que la necesita es NO MEDIDO.
   */
  apiTerritorial?: Api | null;
  motivoSinApiTerritorial?: string;
  criterios: Record<string, Criterio>;
  inventario: Inventario;
  env: NodeJS.ProcessEnv;
}

export interface Inventario {
  controladores: string[];
  endpoints: { metodo: string; ruta: string; pantalla: string | null; latencia: boolean }[];
  numeros: {
    id: string;
    endpoint: string;
    campo: string;
    widget: string | null;
    metricas: string[] | "por_definicion";
    celda_entre_instituciones?: boolean;
  }[];
}

const DIR_SQL = join(DIR_SKILL, "scripts", "sql");

const base = (ctx: Contexto, id: string, estado: Resultado["estado"], valor: string, detalle: string[] = []): Resultado => {
  const c = ctx.criterios[id]!;
  return {
    id,
    nombre: c.nombre,
    estado,
    valor,
    umbral: c.umbral,
    causa: estado === "VERDE" ? null : estado === "NO MEDIDO" ? "precondición" : (c.causas[0] ?? null),
    detalle,
  };
};

const sinBase = (ctx: Contexto, id: string) =>
  base(ctx, id, "NO MEDIDO", "sin base", ["No hay base con la que hablar (ver preflight)."]);
const sinApi = (ctx: Contexto, id: string) =>
  base(ctx, id, "NO MEDIDO", "sin API", [ctx.motivoSinApi]);

// ─────────────────────────────────────────────────────────────────── V-01

export async function contratos(ctx: Contexto): Promise<Resultado> {
  const id = "V-01";
  if (mutado(id)) return verdeMutado(id, ctx.criterios[id]!.nombre, ctx.criterios[id]!.umbral);
  if (!ctx.conexion) return sinBase(ctx, id);
  const archivos = readdirSync(DIR_SQL).filter((f) => /^v01-.*\.sql$/.test(f)).sort();
  if (archivos.length === 0) return base(ctx, id, "ROJO", "0 contratos", ["No hay ningún scripts/sql/v01-*.sql: cero contratos no es verde."]);
  const detalle: string[] = [];
  let rojos = 0;
  for (const f of archivos) {
    const sql = readFileSync(join(DIR_SQL, f), "utf8");
    const contrato = /--\s*contrato:\s*(.+)/.exec(sql)?.[1]?.trim() ?? f;
    try {
      const n = numero(await psql(ctx.conexion, sql));
      if (!Number.isFinite(n)) throw new Error("no devolvió un número");
      if (n > 0) rojos++;
      detalle.push(`${n === 0 ? "✓" : "✗"} ${f.replace(/\.sql$/, "")}: ${n} violación(es) — ${contrato}`);
    } catch (e) {
      rojos++;
      detalle.push(`✗ ${f}: no corrió — ${(e as Error).message.split("\n")[0]}`);
    }
  }
  return base(ctx, id, rojos === 0 ? "VERDE" : "ROJO", `${archivos.length - rojos}/${archivos.length} contratos en verde`, detalle);
}

// ─────────────────────────────────────────────────────────────────── V-02

const IDENT = /^[a-z_][a-z0-9_]*$/;

export async function completitudFactNecesidad(ctx: Contexto): Promise<Resultado> {
  const id = "V-02";
  if (mutado(id)) return verdeMutado(id, ctx.criterios[id]!.nombre, ctx.criterios[id]!.umbral);
  if (!ctx.conexion) return sinBase(ctx, id);
  const existe = (await psql(ctx.conexion, "SELECT to_regclass('analytics.fact_necesidad') IS NOT NULL;"))[0]?.[0];
  if (existe !== "t") {
    return base(ctx, id, "NO MEDIDO", "no existe analytics.fact_necesidad", ["La crea D1-1 (docs/datos/ISSUES_PROPUESTAS.md)."]);
  }
  const columnas = ctx.criterios[id]!.columnas_criticas ?? [];
  if (columnas.length === 0 || !columnas.every((c) => IDENT.test(c))) {
    return base(ctx, id, "NO MEDIDO", "columnas críticas sin declarar", ["criterios.yml → V-02.columnas_criticas"]);
  }
  const condicion = columnas.map((c) => `${c} IS NOT NULL`).join(" AND ");
  const [total, completas] = (await psql(
    ctx.conexion,
    `SELECT count(*), count(*) FILTER (WHERE ${condicion}) FROM analytics.fact_necesidad;`,
  ))[0]!.map(Number);
  if (!total) return base(ctx, id, "NO MEDIDO", "fact_necesidad vacía", ["Una tabla vacía no está completa ni incompleta."]);
  const tasa = completas! / total;
  return base(ctx, id, tasa >= ctx.criterios[id]!.limite! ? "VERDE" : "ROJO",
    `${(tasa * 100).toFixed(1)} % (${completas}/${total})`, [`Columnas críticas: ${columnas.join(", ")}`]);
}

// ─────────────────────────────────────────────────────────────────── V-03

export async function cutInvalidos(ctx: Contexto): Promise<Resultado> {
  const id = "V-03";
  if (mutado(id)) return verdeMutado(id, ctx.criterios[id]!.nombre, ctx.criterios[id]!.umbral);
  if (!ctx.conexion) return sinBase(ctx, id);
  const filas = await psql(ctx.conexion, readFileSync(join(DIR_SQL, "v03-cut-invalidos.sql"), "utf8"));
  let invalidos = 0;
  const detalle: string[] = [];
  for (const [columna, n] of filas) {
    const informativo = columna!.startsWith("informativo:");
    if (!informativo) invalidos += Number(n);
    detalle.push(`${informativo ? "ℹ" : Number(n) === 0 ? "✓" : "✗"} ${columna!.replace("informativo:", "")}: ${n}`);
  }
  if (filas.filter((f) => !f[0]!.startsWith("informativo:")).length !== 4) {
    return base(ctx, id, "ROJO", "la consulta no midió las cuatro columnas", detalle);
  }
  return base(ctx, id, invalidos === 0 ? "VERDE" : "ROJO", `${invalidos} CUT inválido(s)`, detalle);
}

// ─────────────────────────────────────────────────────────────────── V-04

export async function fugaAnalytics(ctx: Contexto): Promise<Resultado> {
  const id = "V-04";
  if (mutado(id)) return verdeMutado(id, ctx.criterios[id]!.nombre, ctx.criterios[id]!.umbral);
  if (!ctx.conexion) return sinBase(ctx, id);
  const esquema = (await psql(ctx.conexion, "SELECT count(*) FROM pg_namespace WHERE nspname = 'analytics';"))[0]?.[0];
  if (esquema !== "1") return base(ctx, id, "NO MEDIDO", "no existe el esquema analytics", ["Lo crea D1-1."]);
  const relaciones = (await psql(
    ctx.conexion,
    `SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'analytics' AND c.relkind IN ('r', 'v', 'm', 'p')
        AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid
                     AND a.attname = 'organization_id' AND NOT a.attisdropped)
      ORDER BY 1;`,
  )).map((f) => f[0]!);
  if (relaciones.length === 0) {
    return base(ctx, id, "NO MEDIDO", "ningún objeto de analytics con organization_id", []);
  }
  const orgs = (await psql(ctx.conexion, "SELECT id FROM organization ORDER BY id;")).map((f) => f[0]!);
  const plantilla = readFileSync(join(DIR_SQL, "v04-fuga-analytics.sql"), "utf8");
  let fugas = 0;
  let propiasVistas = 0;
  const detalle: string[] = [];
  for (const rel of relaciones) {
    let ajenasRel = 0;
    let propiasRel = 0;
    try {
      for (const org of orgs) {
        const [ajenas, propias] = (await psql(ctx.conexion, plantilla, { rel, org })).at(-1)!.map(Number);
        ajenasRel += ajenas!;
        propiasRel += propias!;
      }
    } catch (e) {
      detalle.push(`? analytics.${rel}: no se pudo leer como vt_app_runtime — ${(e as Error).message.split("\n")[0]}`);
      continue;
    }
    fugas += ajenasRel;
    propiasVistas += propiasRel;
    detalle.push(`${ajenasRel === 0 ? "✓" : "✗"} analytics.${rel}: ${ajenasRel} fila(s) ajena(s) vistas, ${propiasRel} propia(s), sobre ${orgs.length} tenants`);
  }
  if (fugas > 0) return base(ctx, id, "ROJO", `${fugas} fila(s) de otros tenants`, detalle);
  if (propiasVistas === 0) {
    return base(ctx, id, "NO MEDIDO", "ningún tenant vio filas propias: la prueba es vacua", detalle);
  }
  return base(ctx, id, "VERDE", "0 filas de otros tenants", detalle);
}

// ─────────────────────────────────────────────────────────────────── V-05

/** Todos los códigos de definición que el API sirve. */
async function codigos(api: Api): Promise<string[]> {
  const r = await pedir(api, "/indicators/definitions");
  if (r.status !== 200 || !Array.isArray(r.cuerpo)) return [];
  return (r.cuerpo as { code?: string }[]).map((d) => d.code).filter((c): c is string => !!c);
}

/** Primer código de definición que el API sirve, para las rutas con :code. */
async function primerCodigo(api: Api): Promise<string | null> {
  return (await codigos(api))[0] ?? null;
}

/**
 * Small-N sobre lo que el API PUBLICA, no sobre lo que la base contiene. El k
 * no se inventa ni se lee del entorno de la skill: se le pregunta al propio
 * API, porque es el suyo el que manda. Con k nulo, la comparación responde 400
 * nombrando P-16; con k, responde `threshold`.
 *
 * Una comparación que responde 200 con CERO filas no prueba nada (#288): hasta
 * el 01-10-2026 se probaba sólo el primer código —M-01, de ámbito plataforma,
 * que nunca tiene filas por organización— y «0 filas, 0 bajo k» salía verde.
 * Ahora se recorren todos los códigos y, si ninguno trae filas, el control es
 * NO MEDIDO: hay que sembrar mediciones por organización para poder afirmarlo.
 */
export async function smallN(ctx: Contexto): Promise<Resultado> {
  const id = "V-05";
  if (mutado(id)) return verdeMutado(id, ctx.criterios[id]!.nombre, ctx.criterios[id]!.umbral);
  if (!ctx.api) return sinApi(ctx, id);
  /*
   * #332: la comparación y el conteo territorial son de quien tiene
   * `regional.analytics.view`. Con la sesión común responden 403, que no mide
   * nada. Sin sesión territorial, NO MEDIDO con el motivo; nunca verde.
   */
  const territorial = ctx.apiTerritorial ?? null;
  if (!territorial) {
    return base(ctx, id, "NO MEDIDO", "ninguna sesión puede leer la analítica territorial", [
      `~ ${ctx.motivoSinApiTerritorial ?? "sin sesión de gobierno regional ni de plataforma con contexto"}`,
      "ℹ desde #332 la comparación y /network/by-region son del gobierno regional con relación vigente y de la plataforma",
    ]);
  }
  const detalle: string[] = [];
  let k: number | null = null;
  let violaciones = 0;
  let filasComparadas = 0;
  let comparacionesVacias = 0;
  // Fallar cerrado SÍ es una medición: no publica nada, y lo dice.
  let fallaCerrado = false;

  const todos = await codigos(territorial);
  for (const code of todos) {
    const r = await pedir(territorial, `/indicators/definitions/${code}/comparison?from=2000-01-01&to=2100-12-31`);
    const cuerpo = r.cuerpo as { threshold?: number; rows?: { sampleSize: number | null }[] };
    if (r.status === 200 && typeof cuerpo?.threshold === "number") {
      k = cuerpo.threshold;
      const filas = cuerpo.rows ?? [];
      if (filas.length === 0) {
        comparacionesVacias++;
        continue;
      }
      const bajo = filas.filter((f) => f.sampleSize == null || f.sampleSize < k!).length;
      violaciones += bajo;
      filasComparadas += filas.length;
      detalle.push(`${bajo === 0 ? "✓" : "✗"} comparison (${code}): k=${k}, ${filas.length} fila(s), ${bajo} con n < k`);
    } else if (r.status === 400 && /P-16|umbral/i.test(JSON.stringify(r.cuerpo))) {
      fallaCerrado = true;
      detalle.push(`✓ comparison (${code}): 400 sin k, nombra P-16 — falla cerrado`);
      break;
    } else {
      violaciones += 1;
      detalle.push(`✗ comparison (${code}): respuesta inesperada ${r.status} — no se puede afirmar que falle cerrado`);
      break;
    }
  }
  const comparacionSinMedir = filasComparadas === 0 && !fallaCerrado && violaciones === 0;
  if (todos.length === 0) {
    detalle.push("~ sin definiciones: no hay comparación que probar");
  } else if (comparacionSinMedir) {
    detalle.push(
      `~ comparison: ${comparacionesVacias} código(s) probados y ninguno trae filas por organización — NO MEDIDO`,
    );
  }

  // Las demás celdas entre instituciones que declara el inventario. La ruta sale
  // del propio inventario («GET /network/by-region» desde #332), no de aquí.
  let territorioSinMedir = false;
  for (const n of ctx.inventario.numeros.filter((x) => x.celda_entre_instituciones && x.campo === "byRegion[].total")) {
    const ruta = n.endpoint.replace(/^GET\s+/, "");
    const r = await pedir(territorial, ruta);
    const lista = (r.cuerpo as { byRegion?: unknown } | null)?.byRegion;
    /*
     * Un campo ausente, una respuesta que no es 200 o una lista vacía no prueban
     * nada: sin celdas no hay celda indebida que encontrar. Hasta #332 esto leía
     * `byRegion ?? []` de GET /network, y cuando el campo salió de ahí el
     * control seguía en ✓ con «0 celdas publicadas».
     */
    if (r.status !== 200 || !Array.isArray(lista) || lista.length === 0) {
      territorioSinMedir = true;
      detalle.push(
        `~ ${n.id} (${n.endpoint} → ${n.campo}): ` +
          (r.status !== 200
            ? `respondió ${r.status}`
            : !Array.isArray(lista)
              ? "la respuesta no trae byRegion"
              : "byRegion vino vacío") +
          " — NO MEDIDO",
      );
      continue;
    }
    const todas = lista as { region: string | null; total: number | null }[];
    // Desde #265 una celda bajo k sale con `total: null`: existe y se calla.
    const suprimidas = todas.filter((c) => c.total === null).length;
    const celdas = todas.filter((c) => Number(c.total) > 0);
    const malas = k === null ? celdas.length : celdas.filter((c) => Number(c.total) < k!).length;
    violaciones += malas;
    detalle.push(
      `${malas === 0 ? "✓" : "✗"} ${n.id} (${n.endpoint} → ${n.campo}): ${celdas.length} celda(s) publicadas, ` +
        `${suprimidas} suprimida(s), ` +
        (k === null ? `${malas} con k nulo` : `${malas} con n < ${k}`),
    );
  }
  // El canal lateral del directorio se cerró en #281 (dueño, 06-10-2026); lo mide
  // `apps/api/src/directorio-small-n-http.test.ts`, no este control.
  detalle.push("ℹ GET /organizations?region=… lleva umbral desde #281; lo mide directorio-small-n-http.test.ts, no este control");

  const valor = `${violaciones} celda(s) indebidas · k = ${k ?? "nulo"}`;
  if (violaciones > 0) return base(ctx, id, "ROJO", valor, detalle);
  if (comparacionSinMedir) {
    return base(ctx, id, "NO MEDIDO", "la comparación no devolvió ninguna fila: sin datos no hay prueba", detalle);
  }
  if (territorioSinMedir) {
    return base(ctx, id, "NO MEDIDO", "el conteo territorial no trajo celdas que medir", detalle);
  }
  return base(ctx, id, "VERDE", valor, detalle);
}

// ─────────────────────────────────────────────────────────────────── V-06

export { reproducirKpis } from "./reproducir-kpis.ts";

// ─────────────────────────────────────────────────────────────────── V-07

/** Rutas que sirven los controladores, leídas del código y no de la memoria. */
export function rutasDeControlador(fuente: string): string[] {
  const prefijo = /@Controller\(\s*"([^"]*)"\s*\)/.exec(fuente)?.[1] ?? "";
  const rutas: string[] = [];
  for (const [, metodo, sub] of fuente.matchAll(/@(Get|Post|Put|Patch|Delete)\(\s*(?:"([^"]*)")?\s*\)/g)) {
    const partes = [prefijo, sub ?? ""].filter(Boolean).join("/");
    rutas.push(`${metodo!.toUpperCase()} /${partes}`);
  }
  return rutas;
}

/** IDs M-xx que el registro `data/metricas.md` define (filas de su tabla). */
export const metricasDelRegistro = (md: string): Set<string> =>
  new Set([...md.matchAll(/^\|\s*(M-\d{2})\s*\|/gm)].map((m) => m[1]!));

export function evaluarCobertura(
  inventario: Inventario,
  rutasServidas: string[],
  registro: Set<string>,
  catalogo: Set<string>,
): { cubiertos: number; total: number; detalle: string[] } {
  const detalle: string[] = [];
  const declaradas = new Set(inventario.endpoints.map((e) => `${e.metodo} ${e.ruta}`));
  for (const r of rutasServidas) {
    if (!declaradas.has(r)) detalle.push(`✗ ${r}: el controlador la sirve y el inventario no la tiene`);
  }
  let cubiertos = 0;
  for (const n of inventario.numeros) {
    if (n.metricas === "por_definicion") {
      const huerfanas = [...catalogo].filter((c) => !registro.has(c));
      if (catalogo.size > 0 && huerfanas.length === 0) {
        cubiertos++;
        detalle.push(`✓ ${n.id}: cada código de indicator_definition está en data/metricas.md`);
      } else {
        detalle.push(`✗ ${n.id}: ${catalogo.size === 0 ? "indicator_definition vacía" : `sin registro: ${huerfanas.join(", ")}`}`);
      }
      continue;
    }
    if (n.metricas.length === 0) {
      detalle.push(`✗ ${n.id} (${n.widget ?? n.endpoint}): sin métrica`);
      continue;
    }
    const faltan = n.metricas.filter((m) => !registro.has(m) || !catalogo.has(m));
    if (faltan.length === 0) {
      cubiertos++;
      detalle.push(`✓ ${n.id}: ${n.metricas.join(", ")}`);
    } else {
      detalle.push(`✗ ${n.id}: ${faltan.map((m) => `${m}${registro.has(m) ? "" : " (no está en metricas.md)"}${catalogo.has(m) ? "" : " (no está en indicator_definition)"}`).join(", ")}`);
    }
  }
  const rutasHuerfanas = detalle.filter((d) => d.includes("el inventario no la tiene")).length;
  return { cubiertos, total: inventario.numeros.length + rutasHuerfanas, detalle };
}

export async function coberturaDiccionario(ctx: Contexto): Promise<Resultado> {
  const id = "V-07";
  if (mutado(id)) return verdeMutado(id, ctx.criterios[id]!.nombre, ctx.criterios[id]!.umbral);
  if (!ctx.conexion) return sinBase(ctx, id);
  const rutas = ctx.inventario.controladores.flatMap((f) => rutasDeControlador(readFileSync(join(RAIZ, f), "utf8")));
  const registro = metricasDelRegistro(readFileSync(join(RAIZ, "data/metricas.md"), "utf8"));
  const catalogo = new Set(
    (await psql(ctx.conexion, "SELECT code FROM indicator_definition WHERE status <> 'retirada' ORDER BY 1;")).map((f) => f[0]!),
  );
  const { cubiertos, total, detalle } = evaluarCobertura(ctx.inventario, rutas, registro, catalogo);
  if (existsSync(join(RAIZ, "docs/datos/METRICAS.yml"))) {
    detalle.push("ℹ docs/datos/METRICAS.yml existe: la comprobación contra él la añade D1-3");
  } else {
    detalle.push("ℹ docs/datos/METRICAS.yml no existe todavía (D1-3): se mide contra data/metricas.md e indicator_definition");
  }
  const tasa = total === 0 ? 0 : cubiertos / total;
  return base(ctx, id, tasa >= ctx.criterios[id]!.limite! ? "VERDE" : "ROJO",
    `${(tasa * 100).toFixed(0)} % (${cubiertos}/${total})`, detalle);
}

// ─────────────────────────────────────────────────────────────────── V-08

export async function frescura(ctx: Contexto): Promise<Resultado> {
  const id = "V-08";
  if (!ctx.conexion) return sinBase(ctx, id);
  const n = numero(await psql(
    ctx.conexion,
    "SELECT count(*) FROM pg_matviews WHERE schemaname = 'analytics';",
  ));
  if (n === 0) return base(ctx, id, "NO MEDIDO", "no hay nada materializado en analytics", ["Sólo aplica si el ADR de D1-1 elige vistas materializadas."]);
  if (ctx.env.VD_ENTORNO !== "vivo") return base(ctx, id, "NO MEDIDO", "entorno local", ["El umbral es para un entorno con datos vivos (VD_ENTORNO=vivo)."]);
  return base(ctx, id, "NO MEDIDO", `${n} vista(s) materializada(s) sin marca de refresco`, ["D1-1 tiene que registrar cuándo se refrescó cada una."]);
}

// ─────────────────────────────────────────────────────────────────── V-09

export async function medirLatencia(
  api: Api,
  ruta: string,
  repeticiones: number,
): Promise<{ p95: number; estados: Set<number> }> {
  const tiempos: number[] = [];
  const estados = new Set<number>();
  for (let i = 0; i < 2; i++) await pedir(api, ruta); // calentamiento: no cuenta
  for (let i = 0; i < repeticiones; i++) {
    const r = await pedir(api, ruta);
    tiempos.push(r.ms);
    estados.add(r.status);
  }
  return { p95: percentil(tiempos, 95), estados };
}

export async function latencia(ctx: Contexto): Promise<Resultado> {
  const id = "V-09";
  if (mutado(id)) return verdeMutado(id, ctx.criterios[id]!.nombre, ctx.criterios[id]!.umbral);
  if (!ctx.api) return sinApi(ctx, id);
  const limite = ctx.criterios[id]!.limite_ms!;
  const n = ctx.criterios[id]!.repeticiones!;
  const code = await primerCodigo(ctx.api);
  const detalle: string[] = [];
  let rojos = 0;
  let medidos = 0;
  for (const e of ctx.inventario.endpoints.filter((x) => x.latencia && x.metodo === "GET")) {
    if (e.ruta.includes(":code") && !code) {
      detalle.push(`? ${e.ruta}: sin definiciones para rellenar :code`);
      continue;
    }
    let ruta = e.ruta.replace(":code", code ?? "");
    if (ruta.endsWith("/comparison")) ruta += "?from=2000-01-01&to=2100-12-31";
    // #332: las rutas territoriales sólo las sirve una sesión territorial; con
    // la común darían 403 y no medirían el handler.
    const esTerritorial = ruta.includes("/comparison") || ruta.startsWith("/network/by-region");
    const sesion = esTerritorial ? (ctx.apiTerritorial ?? null) : ctx.api;
    if (!sesion) {
      detalle.push(`? GET ${ruta}: sin sesión territorial — ${ctx.motivoSinApiTerritorial ?? "no se midió"}`);
      continue;
    }
    const { p95, estados } = await medirLatencia(sesion, ruta, n);
    const conError = [...estados].some((s) => s >= 500);
    const sinSesion = [...estados].some((s) => s === 401 || s === 403);
    if (sinSesion) {
      detalle.push(`? GET ${ruta}: ${[...estados].join("/")} — la sesión no sirvió, no se midió el handler`);
      continue;
    }
    medidos++;
    const mal = conError || p95 >= limite;
    if (mal) rojos++;
    detalle.push(`${mal ? "✗" : "✓"} GET ${ruta}: P95 ${p95.toFixed(0)} ms (n=${n}, estados ${[...estados].join("/")})`);
  }
  if (medidos === 0) return base(ctx, id, "NO MEDIDO", "ningún endpoint medido", detalle);
  return base(ctx, id, rojos === 0 ? "VERDE" : "ROJO", `${medidos - rojos}/${medidos} endpoints con P95 < ${limite} ms`, detalle);
}

// ─────────────────────────────────────────────────────────────────── V-10

export async function reproducibilidadD2(ctx: Contexto): Promise<Resultado> {
  const id = "V-10";
  const dir = join(RAIZ, "analisis");
  const analisis = existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()) : [];
  if (analisis.length === 0) {
    return base(ctx, id, "NO MEDIDO", "no hay análisis D2", ["D2 no empieza sin n suficiente (D0 §7) ni sin OK del dueño para el stack."]);
  }
  return base(ctx, id, "NO MEDIDO", `${analisis.length} análisis sin arnés de re-ejecución`, ["Cada análisis tiene que declarar cómo se re-ejecuta con semilla fija."]);
}

// ─────────────────────────────────────────────────────────────────── V-11

/** Criterios con gancho de mutación: sus pruebas tienen que caer al mutarlos. */
export const MUTABLES = ["V-01", "V-02", "V-03", "V-04", "V-05", "V-06", "V-07", "V-09"] as const;

const correrPruebas = (env: NodeJS.ProcessEnv): Promise<{ codigo: number; salida: string }> =>
  new Promise((ok) => {
    const p = spawn(process.execPath, ["--test", "--test-concurrency=1", join(DIR_SKILL, "pruebas", "*.test.ts")], {
      cwd: RAIZ,
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let salida = "";
    p.stdout.on("data", (d) => (salida += d));
    p.stderr.on("data", (d) => (salida += d));
    p.on("close", (codigo) => ok({ codigo: codigo ?? 1, salida }));
  });

const resumen = (salida: string) => {
  const pasa = /^# pass (\d+)/m.exec(salida)?.[1] ?? "?";
  const falla = /^# fail (\d+)/m.exec(salida)?.[1] ?? "?";
  return `${pasa} ✓ / ${falla} ✗`;
};

/**
 * LEARN-008 hecho máquina. Primero, las pruebas en verde. Después, una vez por
 * cada control mutable, con ese control devolviendo VERDE sin medir: si la
 * suite SIGUE en verde, ninguna prueba estaba mirando ese control.
 */
export async function mutacion(ctx: Contexto): Promise<Resultado> {
  const id = "V-11";
  if (!ctx.conexion) return sinBase(ctx, id);
  const env = { ...ctx.env, VD_MUTAR: "" };
  const limpio = await correrPruebas(env);
  const detalle = [`línea base: ${resumen(limpio.salida)}`];
  if (limpio.codigo !== 0) {
    return base(ctx, id, "ROJO", "las pruebas no pasan sin mutar", [...detalle, limpio.salida.split("\n").filter((l) => /^not ok|# fail/.test(l)).join(" | ")]);
  }
  const sobreviven: string[] = [];
  for (const m of MUTABLES) {
    const r = await correrPruebas({ ...env, VD_MUTAR: m });
    const muere = r.codigo !== 0;
    if (!muere) sobreviven.push(m);
    detalle.push(`${muere ? "✓" : "✗"} mutar ${m}: ${muere ? "la suite cae" : "la suite SIGUE en verde"} (${resumen(r.salida)})`);
  }
  return base(ctx, id, sobreviven.length === 0 ? "VERDE" : "ROJO",
    `${MUTABLES.length - sobreviven.length}/${MUTABLES.length} mutaciones detectadas`, detalle);
}
