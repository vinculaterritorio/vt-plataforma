/**
 * Barrido de rutas del frontend.
 *
 * Existe porque probar sólo el camino que uno acaba de construir no es probar la
 * aplicación: una pantalla que nadie visitó puede estar rota desde hace semanas y
 * nadie se entera hasta que un usuario la abre.
 *
 * Abre CADA ruta con una sesión válida y falla si:
 *   · el HTTP no es 200,
 *   · la consola del navegador registra un error o un warning de React/Next,
 *   · un enlace de navegación apunta a una ruta que no existe.
 *
 * Un warning de Next sobre una API que cambió (params como Promise, por ejemplo)
 * cuenta como fallo: hoy es un aviso y en la próxima versión mayor es una pantalla
 * en blanco.
 *
 *   ./scripts/db-local.sh up && pnpm dev      (en otra terminal)
 *   node scripts/probe-rutas.mjs
 */
import { execFileSync } from "node:child_process";
import { chromium } from "playwright-core";

const BASE = process.env.VT_BASE_URL ?? "http://localhost:3000";
const PG_PORT = process.env.VT_PG_PORT ?? "55432";

const sql = (q) =>
  execFileSync("psql", ["-h", "127.0.0.1", "-p", PG_PORT, "-U", "vt_migrator", "-d", "vt_dev", "-tAc", q], {
    encoding: "utf8",
  })
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

/** Mensajes de consola que no delatan un defecto de la aplicación. */
const RUIDO = [
  /Download the React DevTools/i,
  /\[Fast Refresh\]/i,
  /Next\.js Dev Tools/i,
];

const esRuido = (texto) => RUIDO.some((patron) => patron.test(texto));

let fallos = 0;
function reportar(ruta, estado, problemas) {
  const ok = problemas.length === 0;
  if (!ok) fallos += 1;
  console.log(`  ${ok ? "✓" : "✗"} ${ruta.padEnd(38)} HTTP ${estado}`);
  for (const problema of problemas) console.log(`      ${problema}`);
}

const identityId = sql(
  `SELECT i.id FROM vt_identity i JOIN person p ON p.id = i.person_id
    WHERE p.full_name = 'Persona de Desarrollo' LIMIT 1`,
)[0];
const membershipId = sql(
  `SELECT m.id FROM active_membership m WHERE m.vt_identity_id = '${identityId}' LIMIT 1`,
)[0];

// Usa el Chrome instalado: playwright-core no descarga navegadores.
const navegador = await chromium.launch({ channel: "chrome" });
const contexto = await navegador.newContext({ baseURL: BASE });
const pagina = await contexto.newPage();

// Sesión con contexto activo: sin ella todo redirige a /login y no se prueba nada.
await pagina.goto(`/api/v1/auth/dev/login?identityId=${identityId}`);
await pagina.request.post("/api/v1/contexts/actions/activate", { data: { membershipId } });

// Una necesidad real, para poder abrir su ficha de detalle.
const creada = await (
  await pagina.request.post("/api/v1/needs", { data: { title: "Necesidad de barrido" } })
).json();

const rutas = [
  "/",
  "/mi-trabajo",
  "/needs",
  "/needs/new",
  `/needs/${creada.id}`,
  "/challenges",
  "/contexto",
  "/login",
  "/auth/callback?status=error&code=VT_AUTH_FAILED",
];

console.log("\n════ Barrido de rutas ════\n");

for (const ruta of rutas) {
  const problemas = [];
  const mensajes = [];
  const onConsole = (m) => {
    const texto = m.text();
    if ((m.type() === "error" || m.type() === "warning") && !esRuido(texto)) mensajes.push(`${m.type()}: ${texto}`);
  };
  const onPageError = (e) => mensajes.push(`excepción: ${e.message}`);

  pagina.on("console", onConsole);
  pagina.on("pageerror", onPageError);

  let estado = 0;
  try {
    const respuesta = await pagina.goto(ruta, { waitUntil: "networkidle", timeout: 20_000 });
    estado = respuesta?.status() ?? 0;
  } catch (error) {
    problemas.push(`no cargó: ${error.message}`);
  }
  await pagina.waitForTimeout(600);

  pagina.off("console", onConsole);
  pagina.off("pageerror", onPageError);

  if (estado !== 0 && estado !== 200) problemas.push(`HTTP ${estado}`);
  problemas.push(...new Set(mensajes));

  reportar(ruta, estado, problemas);
}

// --- enlaces que no llevan a ninguna parte
console.log("\n── Enlaces de navegación ──");
/*
 * Se cosecha desde `/mi-trabajo`, NO desde `/`.
 *
 * Desde el merge del 07-09-2026 la raíz es la landing pública, y la landing vive
 * FUERA de `(protected)/layout.tsx`, que es quien monta el `Shell` y con él el
 * `SideNav`. Cosechando desde `/`, esta comprobación pasaba de los 16 enlaces del
 * menú a los 3 de la landing: seguía en verde y había dejado de mirar el menú,
 * que es justo lo único que caza un enlace que no lleva a ninguna parte.
 */
await pagina.goto("/mi-trabajo");
const enlaces = [...new Set(await pagina.$$eval("a[href^='/']", (as) => as.map((a) => a.getAttribute("href"))))];
for (const enlace of enlaces) {
  const respuesta = await pagina.request.get(enlace);
  const ok = respuesta.status() === 200;
  if (!ok) fallos += 1;
  console.log(`  ${ok ? "✓" : "✗"} ${enlace.padEnd(38)} HTTP ${respuesta.status()}`);
}

await navegador.close();

console.log(`\n════ ${fallos === 0 ? "Sin roturas" : `${fallos} ruta(s) con problemas`} ════\n`);
process.exit(fallos === 0 ? 0 : 1);
