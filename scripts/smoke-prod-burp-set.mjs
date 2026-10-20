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
 *   SMOKE_ROL    una clave de `por_rol` (el set dice qué espera ESE rol).
 *   SMOKE_SESIONES  directorio FUERA del repo, un fichero por rol exigido.
 *                Cada fichero se llama como la clave y contiene su cookie.
 *                Así corre el humo local de #348 (un rol detrás de otro).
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
 * Qué estados valen para esta fila. Con rol, manda `por_rol` de esa fila:
 * un 200 donde ese rol debía recibir 403 no se diluye en la columna compartida
 * (#348). Sin rol, sigue la columna de siempre (#67).
 */
export function listaEsperada(fila, campo, rol) {
  if (rol && Array.isArray(fila.por_rol?.[rol])) return fila.por_rol[rol];
  return fila[campo] ?? [];
}

export function juzgar(fila, campo, { status, tipo, cuerpo }, rol) {
  const esperados = listaEsperada(fila, campo, rol);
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
  if (status === 429) {
    return { ok: false, codigo, motivo: "429: límite de peticiones por identidad; espera un minuto (esto no mide el producto)" };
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

/**
 * ¿La sesión de este fichero es la del rol que dice su nombre? (#348)
 * `declarada` viene de `set.sesiones[rol]`; `sesion`, de GET /api/v1/session.
 * Devuelve null si coincide o el motivo si no. Una cookie de otro rol guardada
 * con este nombre mediría a otro y el humo daría su verde por éste.
 */
export function comprobarSesion(declarada, sesion) {
  if (!declarada) return null;
  if (sesion?.estado !== undefined) return `GET /session respondió ${sesion.estado}`;
  const activo = sesion?.activeContext ?? null;
  if (declarada.platformAdmin !== undefined && (sesion?.platformAdmin === true) !== declarada.platformAdmin) {
    return `platformAdmin=${sesion?.platformAdmin === true}, el set espera ${declarada.platformAdmin}`;
  }
  if (declarada.contexto === true && !activo) return "sin contexto activo, el set lo exige";
  if (declarada.role && activo?.role !== declarada.role) {
    return `rol=${activo?.role ?? "ninguno"}, el set espera ${declarada.role}`;
  }
  if (declarada.organizationKind && activo?.organizationKind !== declarada.organizationKind) {
    return `tipo=${activo?.organizationKind ?? "ninguno"}, el set espera ${declarada.organizationKind}`;
  }
  return null;
}

/**
 * Lo que una respuesta deja ver de sí: estado, código y mensaje. Sin
 * `correlationId`, que cambia en cada petición.
 */
function huella({ status, cuerpo }) {
  let error = {};
  try {
    error = JSON.parse(cuerpo ?? "")?.error ?? {};
  } catch {
    /* no es JSON */
  }
  return `${status} ${error.code ?? ""} ${error.message ?? ""}`;
}

/**
 * Criterio 3 de #348: una fila de otra organización responde EXACTAMENTE lo
 * mismo que una que no existe. Un 404 con otro mensaje ya dice «aquí hay algo».
 */
export function indistinguible(ajena, inexistente) {
  const a = huella(ajena);
  const b = huella(inexistente);
  return a === b ? null : `la ajena da «${a}» y la inexistente «${b}»`;
}

const AYUDA = `Humo autenticado del set Burp (#67, #348).

  VT_SID_FILE=<fichero fuera del repo> [SMOKE_BASE=<origen>] [SMOKE_MODE=tras_redeploy|ahora] [SMOKE_ROL=<rol>] node scripts/smoke-prod-burp-set.mjs

  SMOKE_SESIONES=<directorio fuera del repo> SMOKE_BASE=http://localhost:3000 node scripts/smoke-prod-burp-set.mjs

El directorio trae un fichero por rol de \`roles_exigidos\` en el set. El nombre
del fichero es la clave (gestor_institucional_universidad, …) y el contenido es
la cookie. Un 200 donde ese rol debía 403 deja el humo en rojo.

Sesión local (base \`vt\`, no \`vt_dev\`):
  desde apps/api, con DATABASE_URL y DATABASE_MIGRATION_URL apuntando a \`vt\`:
    pnpm exec tsx src/tools/acunar-sesion.cli.ts <identityId> <organizationId> <rol> > <fichero fuera del repo>

El punto 4 de #348 (producción, cuenta de prueba, D-3) no lo corre este guion
solo: hace falta la cookie que sólo puede crear el dueño. Sin ella sale y lo dice.
`;

/** Las filas que se sondean con una sesión, más el aislamiento de ESE rol. */
export function filasPara(set, rol) {
  const comunes = [...set.core_vs01, ...set.diseno_skew_404, ...(set.web_main ?? [])];
  const aislamiento = (set.aislamiento ?? []).filter((fila) => !rol || fila.rol === rol);
  return [...comunes, ...aislamiento];
}

async function sondear(base, campo, filas, sid, rol) {
  let fallos = 0;
  const cuenta = new Map();
  for (const fila of filas) {
    const headers = { Accept: "application/json", Cookie: `vt_sid=${sid}` };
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
      return { medido: false, fallos: 0 };
    }
    const cuerpo = await respuesta.text();
    let veredicto = juzgar(fila, campo, {
      status: respuesta.status,
      tipo: respuesta.headers.get("content-type"),
      cuerpo,
    }, rol);
    if (veredicto.ok && fila.control_inexistente) {
      let control;
      try {
        control = await fetch(`${base}${fila.control_inexistente}`, { method: fila.method, headers, redirect: "manual" });
      } catch (error) {
        console.error(`NO MEDIDO: ${base} no responde (${error?.cause?.code ?? error?.message ?? error}).`);
        return { medido: false, fallos: 0 };
      }
      const motivo = indistinguible(
        { status: respuesta.status, cuerpo },
        { status: control.status, cuerpo: await control.text() },
      );
      if (motivo) veredicto = { ...veredicto, ok: false, motivo: `distinguible: ${motivo}` };
      else veredicto = { ...veredicto, motivo: "indistinguible de una inexistente" };
    }
    if (!veredicto.ok) fallos += 1;
    cuenta.set(respuesta.status, (cuenta.get(respuesta.status) ?? 0) + 1);
    const quien = rol ? `${rol} ` : "";
    console.log(
      `${veredicto.ok ? "OK  " : "FAIL"} ${quien}${fila.method} ${fila.path} → ${respuesta.status}` +
        (veredicto.codigo ? ` ${veredicto.codigo}` : "") +
        (veredicto.motivo ? `  ← ${veredicto.motivo}` : ""),
    );
  }
  const porEstado = [...cuenta.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([estado, n]) => `${n}×${estado}`)
    .join(" ");
  return { medido: true, fallos, porEstado, filas: filas.length };
}

async function principal() {
  if (process.argv.includes("--ayuda") || process.argv.includes("--help")) {
    console.log(AYUDA);
    return 0;
  }
  const set = JSON.parse(readFileSync(join(RAIZ, "docs/api/smoke-prod-burp-set.json"), "utf8"));
  if (set.denominador) {
    const d = set.denominador;
    console.log(
      `denominador: la web llama ${d.rutas_distintas_que_llama_la_web} rutas distintas; ` +
        `el set cubre ${d.cubiertas}; quedan ${d.sin_cubrir} sin cubrir ` +
        `(la mayoría pide el id de una fila propia).`,
    );
  }
  const base = (process.env.SMOKE_BASE ?? set.base).trim().replace(/\/+$/, "");
  const campo = elegirCampo(process.env.SMOKE_MODE, base, set.base);
  const directorio = (process.env.SMOKE_SESIONES ?? "").trim();

  if (directorio) {
    if (dentroDelRepo(directorio)) {
      console.error("NO MEDIDO: SMOKE_SESIONES apunta dentro del repositorio. Las cookies no se guardan aquí.");
      return 2;
    }
    const roles = set.roles_exigidos ?? [];
    let fallos = 0;
    for (const rol of roles) {
      const cookie = leerCookie({ VT_SID_FILE: join(directorio, rol) });
      if (cookie.error) {
        console.error(`NO MEDIDO: falta la sesión de ${rol}. ${cookie.error}`);
        return 2;
      }
      console.log(`\n# ${rol}`);
      const declarada = set.sesiones?.[rol];
      if (declarada) {
        let sesion;
        try {
          const r = await fetch(`${base}/api/v1/session`, {
            headers: { Accept: "application/json", Cookie: `vt_sid=${cookie.sid}` },
            redirect: "manual",
          });
          sesion = r.status === 200 ? await r.json() : { estado: r.status };
        } catch (error) {
          console.error(`NO MEDIDO: ${base} no responde (${error?.cause?.code ?? error?.message ?? error}).`);
          return 2;
        }
        const motivo = comprobarSesion(declarada, sesion);
        if (motivo) {
          console.error(`NO MEDIDO: la sesión de ${rol} no es la que el set declara (${motivo}).`);
          return 2;
        }
        console.log(`sesión de ${rol}: coincide con lo declarado`);
      }
      const resultado = await sondear(base, campo, filasPara(set, rol), cookie.sid, rol);
      if (!resultado.medido) return 2;
      fallos += resultado.fallos;
      console.log(`rol=${rol} filas=${resultado.filas} fallos=${resultado.fallos} · ${resultado.porEstado}`);
    }
    console.log(`\norigen=${base} columna=${campo} roles=${roles.length} fallos=${fallos}`);
    console.log(
      "producción (#348 criterio 4): NO MEDIDO. Espera la cuenta de prueba (D-3, #243) y la cookie fuera del repo.",
    );
    return fallos === 0 ? 0 : 1;
  }

  const rol = (process.env.SMOKE_ROL ?? "").trim() || undefined;
  const cookie = leerCookie(process.env);
  if (cookie.error) {
    console.error(`NO MEDIDO: ${cookie.error}`);
    return 2;
  }
  const resultado = await sondear(base, campo, filasPara(set, rol), cookie.sid, rol);
  if (!resultado.medido) return 2;
  console.log(
    `\norigen=${base} columna=${campo} rol=${rol ?? "(sin rol)"} filas=${resultado.filas} fallos=${resultado.fallos} · ${resultado.porEstado}`,
  );
  return resultado.fallos === 0 ? 0 : 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(await principal());
}
