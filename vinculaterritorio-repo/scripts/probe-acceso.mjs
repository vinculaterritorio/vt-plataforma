/**
 * Sonda de acceso por persona, rol y spec — S-001, S-003, S-005..S-008.
 *
 * Abre una sesión por cada persona sembrada y golpea los endpoints del contrato,
 * incluidos los cruzados: activar el contexto de otro, leer la necesidad de otra
 * organización, leer su auditoría. Imprime lo que la API RESPONDE y al lado lo que
 * el contrato exige, para que la diferencia se vea sin interpretar nada.
 *
 * Es una sonda, no una suite: el marco de e2e sigue sin decidirse (P-21). Sirve para
 * ver el estado real del control de acceso contra un entorno levantado.
 *
 *   ./scripts/db-local.sh up && pnpm dev      (en otra terminal)
 *   node scripts/probe-acceso.mjs
 */
import { execFileSync } from "node:child_process";

const BASE = process.env.VT_BASE_URL ?? "http://localhost:3000";
const PG_PORT = process.env.VT_PG_PORT ?? "55432";

const sql = (consulta) =>
  execFileSync("psql", ["-h", "127.0.0.1", "-p", PG_PORT, "-U", "vt_migrator", "-d", "vt_dev", "-tAc", consulta], {
    encoding: "utf8",
  })
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

let fallos = 0;

/** Imprime el resultado y marca desvíos respecto de lo que el contrato exige. */
function fila(que, obtenido, esperado) {
  const cumple = esperado === undefined || esperado.includes(obtenido);
  if (!cumple) fallos += 1;
  const marca = esperado === undefined ? " " : cumple ? "✓" : "✗";
  const nota = esperado === undefined ? "" : cumple ? "" : `  ← se esperaba ${esperado.join(" o ")}`;
  console.log(`  ${marca} ${que.padEnd(56)} ${String(obtenido).padEnd(6)}${nota}`);
}

const galletas = new Map();

async function pedir(metodo, ruta, quien, cuerpo) {
  const cabeceras = {};
  if (quien && galletas.has(quien)) cabeceras.cookie = galletas.get(quien);
  if (cuerpo) cabeceras["content-type"] = "application/json";

  const respuesta = await fetch(`${BASE}${ruta}`, {
    method: metodo,
    headers: cabeceras,
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    redirect: "manual",
  });

  const puesta = respuesta.headers.getSetCookie?.() ?? [];
  const sid = puesta.map((c) => c.split(";")[0]).find((c) => c.startsWith("vt_sid="));
  if (sid && quien) galletas.set(quien, sid);

  let json = null;
  try {
    json = await respuesta.json();
  } catch {
    /* sin cuerpo o no es JSON */
  }
  return { estado: respuesta.status, json };
}

async function entrar(identityId, quien) {
  const respuesta = await fetch(`${BASE}/api/v1/auth/dev/login?identityId=${identityId}`, {
    redirect: "manual",
  });
  const sid = (respuesta.headers.getSetCookie?.() ?? [])
    .map((c) => c.split(";")[0])
    .find((c) => c.startsWith("vt_sid="));
  if (sid) galletas.set(quien, sid);
  return Boolean(sid);
}

// ---------------------------------------------------------------- personas

const personas = sql(
  `SELECT i.id || '|' || p.full_name
     FROM vt_identity i JOIN person p ON p.id = i.person_id
    ORDER BY p.full_name`,
).map((linea) => {
  const [identityId, nombre] = linea.split("|");
  const [membershipId, organizacion, rol] = (
    sql(`SELECT m.id || '|' || o.legal_name || '|' || m.role
           FROM active_membership m JOIN organization o ON o.id = m.organization_id
          WHERE m.vt_identity_id = '${identityId}'
          ORDER BY o.legal_name LIMIT 1`)[0] ?? "||"
  ).split("|");
  return { identityId, nombre, membershipId, organizacion, rol };
});

if (personas.length === 0) {
  console.error("No hay personas sembradas. Ejecuta ./scripts/db-local.sh seed");
  process.exit(1);
}

console.log("\n════ Sonda de acceso ════\n");

// ---------------------------------------------------------------- S-001

console.log("── S-001 · Sesión ──");
fila("GET /session sin cookie", (await pedir("GET", "/api/v1/session")).estado, [401]);

for (const persona of personas) {
  const entro = await entrar(persona.identityId, persona.nombre);
  fila(`entrada de desarrollo · ${persona.nombre}`, entro ? "cookie" : "sin cookie", ["cookie"]);
  fila(`GET /session · ${persona.nombre}`, (await pedir("GET", "/api/v1/session", persona.nombre)).estado, [200]);
}

// ---------------------------------------------------------------- S-003

console.log("\n── S-003 · Contexto ──");
for (const persona of personas) {
  const { json } = await pedir("GET", "/api/v1/contexts", persona.nombre);
  const propios = sql(
    `SELECT count(*) FROM active_membership WHERE vt_identity_id = '${persona.identityId}'`,
  )[0];
  fila(`GET /contexts · ${persona.nombre}`, `${json?.length ?? 0} ctx`, [`${propios} ctx`]);
}

if (personas.length >= 2) {
  const [a, b] = personas;
  const cruzado = await pedir("POST", "/api/v1/contexts/actions/activate", a.nombre, {
    membershipId: b.membershipId,
  });
  fila(`activar contexto AJENO (${a.nombre} → ${b.organizacion})`, cruzado.estado, [403]);
}

const revocada = sql(`SELECT id FROM membership WHERE status='revoked' LIMIT 1`)[0];
if (revocada) {
  const r = await pedir("POST", "/api/v1/contexts/actions/activate", personas[0].nombre, {
    membershipId: revocada,
  });
  fila("activar membresía REVOCADA", r.estado, [403]);
}

// ------------------------------------------------- S-005..S-008 y aislamiento

console.log("\n── S-005..S-008 · Datos de negocio ──");
for (const persona of personas) {
  await pedir("POST", "/api/v1/contexts/actions/activate", persona.nombre, {
    membershipId: persona.membershipId,
  });
  const creada = await pedir("POST", "/api/v1/needs", persona.nombre, {
    title: `Necesidad de ${persona.organizacion}`,
  });
  persona.needId = creada.json?.id;
  fila(`POST /needs · ${persona.nombre} (${persona.rol})`, creada.estado, [201]);

  const lista = await pedir("GET", "/api/v1/needs", persona.nombre);
  fila(`GET /needs · ${persona.nombre}`, `${lista.json?.length ?? 0} visibles`);
}

if (personas.length >= 2 && personas[1].needId) {
  console.log("\n── Aislamiento entre organizaciones (VT-SEC-TEN-001) ──");
  const [a, b] = personas;
  fila(
    `${a.nombre} lee la necesidad de ${b.organizacion}`,
    (await pedir("GET", `/api/v1/needs/${b.needId}`, a.nombre)).estado,
    [403, 404],
  );
  fila(
    `${a.nombre} lee la auditoría de ${b.organizacion}`,
    (await pedir("GET", `/api/v1/audit/need/${b.needId}`, a.nombre)).estado,
    [403, 404],
  );
}

// ---------------------------------------------------------------- roles

console.log("\n── Diferenciación por rol ──");
for (const persona of personas) {
  console.log(`    ${persona.nombre} · ${persona.rol} en ${persona.organizacion}`);
}
console.log(
  "\n  Aviso: ninguna de las acciones probadas depende del rol.\n" +
    "  PolicyGuard.evaluatePolicy devuelve true para need.create, need.view y\n" +
    "  challenge.* sea cual sea el rol de la membresía activa.",
);

console.log(`\n════ ${fallos === 0 ? "Sin desvíos" : `${fallos} desvío(s) respecto del contrato`} ════\n`);
process.exit(fallos === 0 ? 0 : 1);
