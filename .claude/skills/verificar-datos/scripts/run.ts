/**
 * `pnpm verificar:datos` — corre V-01…V-11 y escribe el reporte.
 *
 *   pnpm verificar:datos [--json] [--criterios V-01,V-03] [--sin-reporte]
 *
 * Entorno:
 *   VD_BASE        la base que se mide (o DATABASE_URL). Se DECLARA; no se adivina.
 *   PSQL_BIN       cómo invocar psql; si falta, el contenedor vt_postgres.
 *   VD_API         el API local (por defecto http://127.0.0.1:3001/api/v1).
 *   VD_PLANTILLA   la base que las pruebas de V-11 clonan (por defecto VD_BASE).
 *                  Si el API está conectado a VD_BASE, hay que darle otra:
 *                  PostgreSQL no clona una base con conexiones abiertas.
 *
 * Salida: 0 si TODO lo pedido está VERDE; 1 si algo está ROJO o NO MEDIDO;
 * 2 si no hay base. NO MEDIDO nunca cuenta como verde.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  DIR_SKILL, abrirSesionLocal, abrirSesionTerritorial, baseResponde, gitIdentidad, leerCriterios, pedir, resolverConexion,
  type Api, type Conexion, type Resultado,
} from "./lib.ts";
import * as checks from "./checks.ts";
import type { Contexto, Inventario } from "./checks.ts";

const CONTROLES: Record<string, (ctx: Contexto) => Promise<Resultado>> = {
  "V-01": checks.contratos,
  "V-02": checks.completitudFactNecesidad,
  "V-03": checks.cutInvalidos,
  "V-04": checks.fugaAnalytics,
  "V-05": checks.smallN,
  "V-06": checks.reproducirKpis,
  "V-07": checks.coberturaDiccionario,
  "V-08": checks.frescura,
  "V-09": checks.latencia,
  "V-10": checks.reproducibilidadD2,
  "V-11": checks.mutacion,
};

function argumentos(argv: string[]) {
  const i = argv.indexOf("--criterios");
  const lista = i >= 0 ? (argv[i + 1] ?? "").split(",").map((s) => s.trim()).filter(Boolean) : Object.keys(CONTROLES);
  const desconocidos = lista.filter((c) => !CONTROLES[c]);
  if (desconocidos.length) throw new Error(`Criterios desconocidos: ${desconocidos.join(", ")}`);
  return { json: argv.includes("--json"), criterios: lista, reporte: !argv.includes("--sin-reporte") };
}

function reporteMarkdown(
  resultados: Resultado[],
  meta: { fecha: string; git: ReturnType<typeof gitIdentidad>; conexion: Conexion | null; motivoSinBase: string; api: string; motivoSinApi: string; veredicto: string },
): string {
  const icono = (e: Resultado["estado"]) => (e === "VERDE" ? "✓ VERDE" : e === "ROJO" ? "✗ ROJO" : "· NO MEDIDO");
  const l: string[] = [];
  l.push(`# verificar-datos · ${meta.fecha} · ${meta.git.sha}`);
  l.push("");
  l.push(`**Veredicto: ${meta.veredicto}** — VERDE sólo si todos los criterios pedidos están verdes; NO MEDIDO no cuenta como verde.`);
  l.push("");
  l.push("| | |");
  l.push("|---|---|");
  l.push(`| Commit | \`${meta.git.sha}\` en \`${meta.git.rama}\`${meta.git.sucio ? " — **árbol con cambios sin commitear**" : ""} |`);
  l.push(`| Base | ${meta.conexion ? `\`${meta.conexion.base}\` (${meta.conexion.modo})` : `ninguna — ${meta.motivoSinBase}`} |`);
  l.push(`| API | ${meta.motivoSinApi ? `sin API — ${meta.motivoSinApi}` : `\`${meta.api}\`, sesión local de la organización con más necesidades`} |`);
  l.push("");
  l.push("| Criterio | Estado | Medido | Umbral | Causa probable |");
  l.push("|---|---|---|---|---|");
  for (const r of resultados) {
    l.push(`| **${r.id}** ${r.nombre} | ${icono(r.estado)} | ${r.valor} | ${r.umbral} | ${r.causa ?? "—"} |`);
  }
  l.push("");
  for (const r of resultados) {
    l.push(`## ${r.id} · ${r.nombre} — ${icono(r.estado)}`);
    l.push("");
    for (const d of r.detalle) l.push(`- ${d}`);
    if (r.detalle.length === 0) l.push("- (sin detalle)");
    l.push("");
  }
  const rojos = resultados.filter((r) => r.estado === "ROJO");
  if (rojos.length) {
    l.push("## Propuesta de issue por criterio en rojo");
    l.push("");
    l.push("Se crea con `gh` **sólo** si el dueño lo autorizó en la sesión, y tras 3 iteraciones sin arreglo (SKILL.md, paso 4).");
    l.push("");
    for (const r of rojos) {
      l.push(`- **[datos] ${r.id} en rojo: ${r.valor}** · etiquetas \`dim:datos\`, \`bloqueada\` · causa probable: ${r.causa} · diagnóstico: ${r.detalle.filter((d) => d.startsWith("✗")).join(" · ") || r.detalle[0] || "—"}`);
    }
    l.push("");
  }
  return l.join("\n");
}

async function principal(): Promise<number> {
  const args = argumentos(process.argv.slice(2));
  const criterios = leerCriterios();
  const inventario = JSON.parse(readFileSync(join(DIR_SKILL, "m10-inventario.json"), "utf8")) as Inventario;
  const git = gitIdentidad();
  const fecha = new Date().toISOString().slice(0, 10);

  // Preflight: la base.
  const resuelta = resolverConexion(process.env);
  let conexion: Conexion | null = null;
  let motivoSinBase = "";
  if ("error" in resuelta) motivoSinBase = resuelta.error;
  else if (!(await baseResponde(resuelta))) motivoSinBase = `la base «${resuelta.base}» no responde (${resuelta.modo})`;
  else conexion = resuelta;

  // Preflight: el API, sólo si algún criterio pedido lo necesita.
  const apiBase = process.env.VD_API ?? "http://127.0.0.1:3001/api/v1";
  let api: Api | null = null;
  let motivoSinApi = "";
  let cerrar: (() => Promise<void>) | null = null;
  let apiTerritorial: Api | null = null;
  let motivoSinApiTerritorial = "";
  let cerrarTerritorial: (() => Promise<void>) | null = null;
  const pideApi = args.criterios.some((c) => ["api", "ambas"].includes(criterios[c]!.necesita));
  if (!pideApi) motivoSinApi = "ningún criterio pedido la necesita";
  else if (!conexion) motivoSinApi = "sin base no se puede abrir sesión";
  else {
    const vivo = await pedir({ base: apiBase, sid: null, organizationId: null }, "/health").catch(() => null);
    if (!vivo || vivo.status >= 500) motivoSinApi = `el API no responde en ${apiBase}`;
    else {
      const s = await abrirSesionLocal(conexion, apiBase, process.env);
      if ("error" in s) motivoSinApi = s.error;
      else {
        api = s.api;
        cerrar = s.cerrar;
        const t = await abrirSesionTerritorial(conexion, apiBase, process.env);
        if ("error" in t) motivoSinApiTerritorial = t.error;
        else {
          apiTerritorial = t.api;
          cerrarTerritorial = t.cerrar;
        }
      }
    }
  }

  if (!apiTerritorial && !motivoSinApiTerritorial) motivoSinApiTerritorial = motivoSinApi;
  const ctx: Contexto = {
    conexion, api, motivoSinApi, apiTerritorial, motivoSinApiTerritorial, criterios, inventario, env: process.env,
  };
  const resultados: Resultado[] = [];
  try {
    for (const c of args.criterios) {
      try {
        resultados.push(await CONTROLES[c]!(ctx));
      } catch (e) {
        // Un control que revienta no informa verde: informa que reventó.
        resultados.push({
          id: c, nombre: criterios[c]!.nombre, estado: "ROJO", valor: "el control falló al correr",
          umbral: criterios[c]!.umbral, causa: "infraestructura", detalle: [(e as Error).message.split("\n")[0]!],
        });
      }
    }
  } finally {
    try {
      if (cerrarTerritorial) await cerrarTerritorial();
    } finally {
      if (cerrar) await cerrar();
    }
  }

  const veredicto = !conexion ? "NO MEDIDO" : resultados.every((r) => r.estado === "VERDE") ? "VERDE" : "ROJO";
  const meta = { fecha, git, conexion, motivoSinBase, api: apiBase, motivoSinApi, veredicto };

  if (args.reporte) {
    const dir = join(DIR_SKILL, "reportes");
    mkdirSync(dir, { recursive: true });
    const archivo = join(dir, `${fecha}-${git.sha}.md`);
    writeFileSync(archivo, reporteMarkdown(resultados, meta) + "\n");
    if (!args.json) console.log(`reporte: ${archivo}`);
  }
  if (args.json) {
    console.log(JSON.stringify({ ...meta, conexion: conexion && { base: conexion.base, modo: conexion.modo }, resultados }, null, 2));
  } else {
    for (const r of resultados) console.log(`${r.estado.padEnd(9)} ${r.id}  ${r.valor}`);
    console.log(`\nVeredicto: ${veredicto}${conexion ? ` · base ${conexion.base}` : ` · ${motivoSinBase}`}`);
  }
  return !conexion ? 2 : veredicto === "VERDE" ? 0 : 1;
}

principal().then(
  (codigo) => process.exit(codigo),
  (e) => {
    console.error((e as Error).message);
    process.exit(2);
  },
);
