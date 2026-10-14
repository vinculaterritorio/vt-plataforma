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
 *   SMOKE_PROFILE=universidad_gestora VT_SID_FILE=F:/Code/VT-backups/vt_sid.txt SMOKE_MODE=tras_redeploy node scripts/smoke-prod-burp-set.mjs
 *
 *   # local — contra el stack de Docker, con una sesión acuñada (ver --ayuda):
 *   SMOKE_BASE=http://localhost:3000 VT_SID_FILE=<fichero fuera del repo> node scripts/smoke-prod-burp-set.mjs
 *
 * Variables:
 *   VT_SID_FILE  ruta de un fichero con la cookie. Se niega si está dentro del repo.
 *   VT_SID       la cookie en el entorno del proceso (alternativa; no dejarla en el historial).
 *   SMOKE_BASE   origen a sondear. Por defecto, `base` del set (producción).
 *   SMOKE_PROFILE perfil declarado en el set; obligatorio para no mezclar roles.
 *   VT_SID_FILE_<PERFIL> fichero de sesión propio; puede usarse VT_SID_FILE por invocación.
 *   SMOKE_MODE   `tras_redeploy` (por defecto fuera de producción) o `ahora`.
 *
 * Nunca imprime ni persiste la cookie. Sale con 0 si no hay fallos, 1 si los hay
 * y 2 si no pudo medir (sin cookie, fichero dentro del repo, origen inalcanzable).
 */
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve, sep } from "node:path";
import { leerRepositorio } from "./check-rutas-huerfanas.mjs";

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
export function esperadosPorPerfil(fila, perfil, perfiles) {
  if (!perfil) return null;
  const definicion = perfiles?.find((p) => p.id === perfil);
  const esperados = definicion?.expectedByPolicy?.[fila.policy_group];
  return Array.isArray(esperados) ? esperados : null;
}

export function validarPerfil(perfil, sesion, perfiles) {
  const definicion = perfiles?.find((p) => p.id === perfil);
  const contexto = sesion?.activeContext;
  if (!definicion || !sesion || typeof sesion !== "object") return "perfil o respuesta de sesión no reconocidos";
  if (sesion.platformAdmin !== definicion.platformAdmin) return "la sesión no corresponde al tipo de cuenta esperado";
  if (definicion.expectedContext === null) {
    return contexto === null ? "" : "el perfil requiere una sesión sin contexto activo";
  }
  if (
    !contexto ||
    contexto.organizationKind !== definicion.expectedContext?.organizationKind ||
    contexto.role !== definicion.expectedContext?.role
  ) return "la sesión no tiene el contexto organizacional y rol esperados";
  return "";
}

/** Exige una cookie externa, distinta por perfil, antes de una matriz agregada. */
export function validarMatriz(perfiles, entorno) {
  const requeridos = ["universidad_gestora", "empresa_representante", "st_regional", "gore_regional", "platform_admin"];
  if (JSON.stringify((perfiles ?? []).map((p) => p.id)) !== JSON.stringify(requeridos)) {
    return "el set debe declarar exactamente los cinco perfiles requeridos";
  }
  const faltantes = (perfiles ?? [])
    .map((p) => `VT_SID_FILE_${p.id.toUpperCase()}`)
    .filter((nombre) => !(entorno[nombre] ?? "").trim());
  return faltantes.length ? `faltan archivos de sesión por perfil: ${faltantes.join(", ")}` : "";
}

export function ejecutarMatriz(perfiles, entorno, ejecutar = spawnSync) {
  const error = validarMatriz(perfiles, entorno);
  if (error) return { code: 2, error };
  let code = 0;
  for (const { id } of perfiles) {
    const sufijo = id.toUpperCase();
    const childEnv = { ...entorno, SMOKE_PROFILE: id, VT_SID_FILE: entorno[`VT_SID_FILE_${sufijo}`] };
    delete childEnv.VT_SID;
    delete childEnv.VT_SID_FILE_UNIVERSIDAD_GESTORA;
    delete childEnv.VT_SID_FILE_EMPRESA_REPRESENTANTE;
    delete childEnv.VT_SID_FILE_ST_REGIONAL;
    delete childEnv.VT_SID_FILE_GORE_REGIONAL;
    delete childEnv.VT_SID_FILE_PLATFORM_ADMIN;
    const resultado = ejecutar(process.execPath, [fileURLToPath(import.meta.url)], { stdio: "inherit", env: childEnv });
    if (resultado.error || resultado.status === null) code = 2;
    else if (resultado.status !== 0 && code === 0) code = resultado.status === 2 ? 2 : 1;
  }
  return { code, error: "" };
}

export function juzgar(fila, campo, { status, tipo, cuerpo }, perfil = null, perfiles = []) {
  const esperados = perfil ? esperadosPorPerfil(fila, perfil, perfiles) : fila[campo] ?? [];
  if (perfil && !esperados) {
    return { ok: false, noMedido: true, codigo: "", motivo: "la fila no tiene expectativa explícita para ese perfil" };
  }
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
    return { ok: false, noMedido: true, codigo, motivo: "401: sesión no válida; resultado NO MEDIDO" };
  }
  if (!esperados.includes(status)) {
    return { ok: false, codigo, motivo: `esperaba ${esperados.join("|")}` };
  }
  return { ok: true, codigo, motivo: "" };
}

/** Denominador de operaciones web distintas y cobertura del set, sin query. */
export function medirCobertura(set) {
  const { llamadas, usadas, ilegibles } = leerRepositorio();
  const operaciones = new Set(
    llamadas
      .filter((ll) => !ll.esServicio || usadas.has(ll.funcion))
      .map((ll) => `${ll.verbo} /${ll.camino.join("/")}`),
  );
  const filas = [...(set.core_vs01 ?? []), ...(set.diseno_skew_404 ?? [])];
  const cubiertas = new Set(filas.map((fila) => {
    const ruta = fila.path.replace(/^\/api\/v1(?=\/)/, "").split("?")[0];
    const camino = ruta.split("/").filter(Boolean)
      .map((segmento) => (/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(segmento) ? "*" : segmento))
      .join("/");
    return `${fila.method.toUpperCase()} /${camino}`;
  }));
  return {
    llamadasLeidas: llamadas.length,
    llamadasUsadas: llamadas.filter((ll) => !ll.esServicio || usadas.has(ll.funcion)).length,
    operacionesWeb: operaciones.size,
    filasSet: filas.length,
    operacionesEnSet: cubiertas.size,
    operacionesCubiertas: [...operaciones].filter((op) => cubiertas.has(op)).length,
    operacionesPendientes: [...operaciones].filter((op) => !cubiertas.has(op)).sort(),
    ilegibles,
  };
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
  const cobertura = medirCobertura(set);
  if (cobertura.ilegibles.length) {
    console.error("NO MEDIDO: hay llamadas web que el lector de rutas no puede interpretar.");
    for (const linea of cobertura.ilegibles) console.error(`  · ${linea}`);
    return 2;
  }
  console.log(
    `cobertura estática: operaciones_web=${cobertura.operacionesWeb} ` +
      `set=${cobertura.operacionesEnSet} cubiertas=${cobertura.operacionesCubiertas} ` +
      `pendientes=${cobertura.operacionesPendientes.length}`,
  );
  if (process.argv.includes("--cobertura")) {
    for (const operacion of cobertura.operacionesPendientes) console.log(`PENDIENTE ${operacion}`);
    return cobertura.operacionesPendientes.length === 0 ? 0 : 1;
  }
  if ((process.env.SMOKE_PROFILE ?? "").trim() === "all") {
    const matriz = ejecutarMatriz(set.smoke_profiles, process.env);
    if (matriz.error) console.error(`NO MEDIDO: ${matriz.error}`);
    return matriz.code;
  }
  const perfil = (process.env.SMOKE_PROFILE ?? "").trim();
  if (!perfil || !set.smoke_profiles?.some((p) => p.id === perfil)) {
    console.error("NO MEDIDO: define SMOKE_PROFILE con un perfil declarado en el set.");
    return 2;
  }
  const sufijoPerfil = perfil.toUpperCase();
  const cookie = leerCookie({
    VT_SID: process.env[`VT_SID_${sufijoPerfil}`] ?? process.env.VT_SID,
    VT_SID_FILE: process.env[`VT_SID_FILE_${sufijoPerfil}`] ?? process.env.VT_SID_FILE,
  });
  if (cookie.error) {
    console.error(`NO MEDIDO: ${cookie.error}`);
    return 2;
  }
  const base = (process.env.SMOKE_BASE ?? set.base).trim().replace(/\/+$/, "");
  const campo = elegirCampo(process.env.SMOKE_MODE, base, set.base);
  if (base === set.base && campo !== "esperado_tras_redeploy") {
    console.error("NO MEDIDO: el humo de producción por perfil requiere SMOKE_MODE=tras_redeploy.");
    return 2;
  }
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
    }, perfil, set.smoke_profiles);
    if (fila.path.split("?")[0] === "/api/v1/session") {
      if (veredicto.noMedido) {
        console.error(`NO MEDIDO ${fila.method} ${fila.path} → ${respuesta.status}: ${veredicto.motivo}`);
        return 2;
      }
      let sesion;
      try { sesion = JSON.parse(cuerpo); } catch { sesion = null; }
      const perfilInvalido = validarPerfil(perfil, sesion, set.smoke_profiles);
      if (perfilInvalido) {
        console.error(`NO MEDIDO ${fila.method} ${fila.path}: ${perfilInvalido}`);
        return 2;
      }
    } else if (veredicto.noMedido) {
      console.error(`NO MEDIDO ${fila.method} ${fila.path} → ${respuesta.status}: ${veredicto.motivo}`);
      return 2;
    }
    if (!veredicto.ok) fallos += 1;
    cuenta.set(respuesta.status, (cuenta.get(respuesta.status) ?? 0) + 1);
    console.log(
      `${veredicto.ok ? "OK  " : "FAIL"} [${perfil}] ${fila.method} ${fila.path} → ${respuesta.status}` +
        (veredicto.codigo ? ` ${veredicto.codigo}` : "") +
        (veredicto.motivo ? `  ← ${veredicto.motivo}` : ""),
    );
  }
  const porEstado = [...cuenta.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([estado, n]) => `${n}×${estado}`)
    .join(" ");
  console.log(`\norigen=${base} columna=${campo} filas=${filas.length} fallos=${fallos} · ${porEstado}`);
  if (cobertura.operacionesPendientes.length) {
    console.error(`COBERTURA INCOMPLETA: quedan ${cobertura.operacionesPendientes.length} operaciones web fuera del set.`);
    return 1;
  }
  return fallos === 0 ? 0 : 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(await principal());
}
