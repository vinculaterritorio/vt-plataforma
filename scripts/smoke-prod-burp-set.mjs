#!/usr/bin/env node
/**
 * Humo AUTENTICADO del set Burp/Network (docs/api/smoke-prod-burp-set.json), #67.
 *
 * El humo anónimo (`pnpm vigilar`) acredita que las rutas existen. Éste acredita
 * que, CON sesión, cada ruta del set responde lo que el set espera para ese rol
 * (200/403/409…) y que ninguna devuelve «Cannot <VERBO>» ni HTML: las dos firmas
 * de un API que no tiene la ruta o de un proxy que no la resuelve.
 *
 * Uso (PowerShell o Bash; la cookie NUNCA va en la línea de órdenes ni en el chat):
 *
 *   # producción — el dueño guarda la cookie `vt_sid` de la cuenta de prueba en un
 *   # fichero FUERA del repositorio, con el Bloc de notas:
 *   VT_SID_FILE=F:/Code/VT-backups/vt_sid.txt SMOKE_MODE=tras_redeploy node scripts/smoke-prod-burp-set.mjs
 *
 *   # local — contra el stack de Docker, con una sesión acuñada (ver --ayuda):
 *   SMOKE_BASE=http://localhost:3000 VT_SID_FILE=<fichero fuera del repo> node scripts/smoke-prod-burp-set.mjs
 *
 * Variables:
 *   VT_SID_FILE  ruta de un fichero con la cookie. Se niega si está dentro del repo.
 *   VT_SID       la cookie en el entorno del proceso (alternativa; no dejarla en el historial).
 *   SMOKE_BASE   origen a sondear. Por defecto, `base` del set (producción).
 *   SMOKE_MODE   `tras_redeploy` (por defecto fuera de producción) o `ahora`.
 *
 * Nunca imprime ni persiste la cookie. Sale con 0 si no hay fallos, 1 si los hay
 * y 2 si no pudo medir (sin cookie, fichero dentro del repo, origen inalcanzable).
 */
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve, sep } from "node:path";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");

/** ¿La ruta cae dentro del repositorio? Una cookie ahí acaba en un commit. */
export function dentroDelRepo(ruta, raiz = RAIZ) {
  const real = (p) => (existsSync(p) ? realpathSync(p) : resolve(p));
  const base = real(raiz).toLowerCase();
  const destino = real(ruta).toLowerCase();
  return destino === base || destino.startsWith(base + sep);
}

/**
 * De dónde sale la cookie. Devuelve `{ sid }` o `{ error }`; nunca la imprime.
 * Admite el fichero tal como lo deja el Bloc de notas: BOM, espacios, salto
 * final, y también pegado como `vt_sid=<valor>`.
 */
export function leerCookie(entorno, { leer = (p) => readFileSync(p, "utf8"), raiz = RAIZ } = {}) {
  const fichero = (entorno.VT_SID_FILE ?? "").trim();
  let crudo = (entorno.VT_SID ?? "").trim();
  if (fichero) {
    if (dentroDelRepo(fichero, raiz)) {
      return { error: `VT_SID_FILE apunta dentro del repositorio (${fichero}): la cookie no se guarda aquí.` };
    }
    try {
      crudo = leer(fichero);
    } catch {
      return { error: `no se pudo leer VT_SID_FILE (${fichero}).` };
    }
  }
  const sid = crudo
    .replace(/^\uFEFF/, "")
    .trim()
    .replace(/^vt_sid=/i, "")
    .replace(/;.*$/s, "")
    .trim();
  if (!sid) return { error: "falta la cookie: VT_SID_FILE (fichero fuera del repo) o VT_SID." };
  if (/\s/.test(sid)) return { error: "la cookie trae espacios o saltos de línea: revisa el fichero." };
  return { sid };
}

/** Qué columna del set se compara. Fuera de producción el código es el de `main`. */
export function elegirCampo(modo, base, baseDelSet) {
  const m = (modo ?? "").trim();
  if (m === "tras_redeploy") return "esperado_tras_redeploy";
  if (m === "ahora") return "esperado_ahora";
  return base === baseDelSet ? "esperado_ahora" : "esperado_tras_redeploy";
}

/**
 * Juzga UNA respuesta. Falla si el estado no está entre los esperados, y falla
 * SIEMPRE —lo espere el set o no— si el cuerpo es HTML o un «Cannot <VERBO>»:
 * eso no es el API contestando, es la ruta que no existe o el proxy que no llega.
 */
export function juzgar(fila, campo, { status, tipo, cuerpo }) {
  const esperados = fila[campo] ?? [];
  const texto = cuerpo ?? "";
  let codigo = "";
  try {
    codigo = JSON.parse(texto)?.error?.code ?? "";
  } catch {
    /* no es JSON */
  }
  if (/\bCannot (GET|POST|PUT|PATCH|DELETE|HEAD)\b/.test(texto)) {
    return { ok: false, codigo, motivo: "«Cannot <VERBO>»: el API no tiene esa ruta" };
  }
  if ((tipo ?? "").toLowerCase().includes("text/html") || /^\s*<(!doctype|html)/i.test(texto)) {
    return { ok: false, codigo, motivo: "respondió HTML: el proxy no resolvió el API" };
  }
  if (status === 401) {
    return esperados.includes(401)
      ? { ok: true, codigo, motivo: "" }
      : { ok: false, codigo, motivo: "401: la sesión no vale o caducó (esto no mide el producto)" };
  }
  if (!esperados.includes(status)) {
    return { ok: false, codigo, motivo: `esperaba ${esperados.join("|")}` };
  }
  return { ok: true, codigo, motivo: "" };
}

const AYUDA = `Humo autenticado del set Burp (#67).

  VT_SID_FILE=<fichero fuera del repo> [SMOKE_BASE=<origen>] [SMOKE_MODE=tras_redeploy|ahora] node scripts/smoke-prod-burp-set.mjs

Sesión local para probarlo contra el stack de Docker (base \`vt\`, no \`vt_dev\`):
  desde apps/api, con DATABASE_URL y DATABASE_MIGRATION_URL apuntando a \`vt\`:
    pnpm exec tsx src/tools/acunar-sesion.cli.ts <identityId> <organizationId> <rol> > <fichero fuera del repo>
  y después:
    SMOKE_BASE=http://localhost:3000 VT_SID_FILE=<ese fichero> node scripts/smoke-prod-burp-set.mjs
`;

async function principal() {
  if (process.argv.includes("--ayuda") || process.argv.includes("--help")) {
    console.log(AYUDA);
    return 0;
  }
  const set = JSON.parse(readFileSync(join(RAIZ, "docs/api/smoke-prod-burp-set.json"), "utf8"));
  const cookie = leerCookie(process.env);
  if (cookie.error) {
    console.error(`NO MEDIDO: ${cookie.error}`);
    return 2;
  }
  const base = (process.env.SMOKE_BASE ?? set.base).trim().replace(/\/+$/, "");
  const campo = elegirCampo(process.env.SMOKE_MODE, base, set.base);
  const filas = [...set.core_vs01, ...set.diseno_skew_404];

  let fallos = 0;
  const cuenta = new Map();
  for (const fila of filas) {
    const headers = { Accept: "application/json", Cookie: `vt_sid=${cookie.sid}` };
    const init = { method: fila.method, headers, redirect: "manual" };
    if (fila.method !== "GET" && fila.method !== "HEAD") {
      headers["Content-Type"] = "application/json";
      init.body = "{}";
    }
    let respuesta;
    try {
      respuesta = await fetch(`${base}${fila.path}`, init);
    } catch (error) {
      console.error(`NO MEDIDO: ${base} no responde (${error?.cause?.code ?? error?.message ?? error}).`);
      return 2;
    }
    const cuerpo = await respuesta.text();
    const veredicto = juzgar(fila, campo, {
      status: respuesta.status,
      tipo: respuesta.headers.get("content-type"),
      cuerpo,
    });
    if (!veredicto.ok) fallos += 1;
    cuenta.set(respuesta.status, (cuenta.get(respuesta.status) ?? 0) + 1);
    console.log(
      `${veredicto.ok ? "OK  " : "FAIL"} ${fila.method} ${fila.path} → ${respuesta.status}` +
        (veredicto.codigo ? ` ${veredicto.codigo}` : "") +
        (veredicto.motivo ? `  ← ${veredicto.motivo}` : ""),
    );
  }
  const porEstado = [...cuenta.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([estado, n]) => `${n}×${estado}`)
    .join(" ");
  console.log(`\norigen=${base} columna=${campo} filas=${filas.length} fallos=${fallos} · ${porEstado}`);
  return fallos === 0 ? 0 : 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(await principal());
}
