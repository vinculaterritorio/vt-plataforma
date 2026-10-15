#!/usr/bin/env node
/**
 * El candado de suite pesada: una sola a la vez sobre el mismo árbol (#301).
 *
 * ───────────────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * El 01-10-2026 dos sesiones lanzaron `pnpm e2e` a la vez: 216 de 243 y veinte
 * fallos de ruido. La corrida siguiente —240 de 243— coincidió con las pruebas
 * del API de la otra sesión sobre la misma base. Ninguna de las dos mide nada, y
 * una sesión llegó a matar los procesos de la otra para liberar puertos. «WIP=1
 * también para agentes» estaba escrito en CLAUDE.md y no lo imponía nada.
 *
 * `pnpm verify`, `pnpm gate` y `pnpm e2e` pasan por aquí. La segunda que llega
 * se NIEGA, y dice quién tiene el candado: PID, comando y hora.
 *
 * ──────────────────────────────────────────────────────────────── CÓMO FUNCIONA
 *
 * Un fichero en la raíz del árbol (`.vt-suite.lock`, ignorado por git) con un
 * JSON de una línea. Se crea con `wx` —falla si ya existe—, que es lo que hace
 * atómica la toma: dos procesos que lleguen a la vez no pueden creerse dueños
 * los dos.
 *
 * Un candado cuyo PID ya no existe es HUÉRFANO —la suite murió sin soltarlo: un
 * `taskkill`, un corte de luz— y se limpia solo, diciéndolo. Sin eso el candado
 * acabaría borrándose a mano por costumbre, que es lo mismo que no tenerlo.
 *
 * Es POR REPOSITORIO: las worktrees comparten el candado del árbol principal,
 * resuelto desde git-common-dir. Sin Git se conserva la ruta local; errores
 * de Git impiden ejecutar. `VT_CANDADO_SUITE` permite elegir otra ruta.
 *
 * Límite conocido: el sistema reutiliza los PID. Un candado huérfano cuyo número
 * haya caído en otro proceso vivo se lee como tomado; el mensaje dice cómo
 * quitarlo a mano.
 *
 * Uso:
 *   node scripts/candado-suite.mjs <etiqueta> -- <orden> [args…] [++ <orden> [args…]]…
 *
 * Los pasos separados por `++` corren en orden y se detienen en el primero que
 * falle. Sale con el código del paso que falló, con 0 si todos pasan y con 75
 * si no se pudo tomar el candado (EX_TEMPFAIL: vuelve a intentarlo después).
 */
import { spawn, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, unlinkSync, statSync, realpathSync } from "node:fs";
import { hostname } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ_REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
export const NOMBRE_DEL_CANDADO = ".vt-suite.lock";
export const CODIGO_OCUPADO = 75;
/** Un fichero ilegible más joven que esto es de alguien que lo está escribiendo. */
const GRACIA_DE_ESCRITURA_MS = 5000;

export function rutaDelCandado(raiz = RAIZ_REPO, entorno = process.env) {
  const explicito = entorno.VT_CANDADO_SUITE?.trim();
  if (explicito) return explicito;
  const git = (...args) => spawnSync("git", args, {
    encoding: "utf8", windowsHide: true, timeout: 10_000,
    env: { ...entorno, LC_ALL: "C" },
  });
  const comun = git("-C", raiz, "rev-parse", "--path-format=absolute", "--git-common-dir");
  if (comun.error || comun.status !== 0) {
    if (!comun.error && /not a git repository/i.test(comun.stderr)) {
      let actual = resolve(raiz);
      for (;;) {
        try { statSync(join(actual, ".git")); break; }
        catch (error) { if (error.code !== "ENOENT") throw error; }
        const padre = dirname(actual);
        if (padre === actual) return join(raiz, NOMBRE_DEL_CANDADO);
        actual = padre;
      }
    }
    throw new Error(`No se pudo resolver el repositorio del candado: ${comun.error?.message || comun.stderr.trim()}`);
  }
  const lista = git("--git-dir", comun.stdout.trim(), "worktree", "list", "--porcelain", "-z");
  if (lista.error || lista.status !== 0) throw new Error(`No se pudo resolver el árbol principal del candado: ${lista.error?.message || lista.stderr.trim()}`);
  const primero = lista.stdout.split("\0\0")[0].split("\0");
  const ruta = primero.find((campo) => campo.startsWith("worktree "))?.slice(9);
  if (!ruta || primero.includes("bare")) throw new Error("El candado necesita un árbol principal existente; el repositorio es bare o no tiene principal.");
  return join(realpathSync(ruta), NOMBRE_DEL_CANDADO);
}

/** ¿Existe ese proceso? `EPERM` es «existe y no es tuyo»: cuenta como vivo. */
export function procesoVivo(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
}

/** Quién lo tiene, en una línea que se pueda pegar en un informe. */
export function describir(dueno) {
  return `PID ${dueno.pid} · ${dueno.comando} · desde ${dueno.inicio}${dueno.equipo ? ` · ${dueno.equipo}` : ""}`;
}

function leer(ruta) {
  let texto;
  try {
    texto = readFileSync(ruta, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return { estado: "libre" };
    throw error;
  }
  try {
    const dueno = JSON.parse(texto);
    if (Number.isInteger(dueno?.pid) && typeof dueno.comando === "string") return { estado: "tomado", dueno };
  } catch {
    // Cae abajo: ilegible.
  }
  return { estado: "ilegible" };
}

/**
 * Toma el candado o dice por qué no.
 *
 * Devuelve `{ ok: true, ruta, dueno, huerfano }` —`huerfano` es el dueño muerto
 * que se limpió, si lo había— o `{ ok: false, ruta, dueno, mensaje }`.
 *
 * `vivo` y `ahora` se inyectan sólo para probarlo.
 */
export function adquirir({
  ruta = rutaDelCandado(),
  comando,
  pid = process.pid,
  vivo = procesoVivo,
  ahora = () => new Date(),
} = {}) {
  const dueno = { pid, comando, inicio: ahora().toISOString(), equipo: hostname(), directorio: process.cwd() };
  let huerfano = null;

  // Dos vueltas como mucho: la segunda sólo existe para reintentar tras limpiar
  // un huérfano. Si entre la limpieza y la toma se cuela otro, gana él y se dice.
  for (let vuelta = 0; vuelta < 2; vuelta += 1) {
    try {
      writeFileSync(ruta, `${JSON.stringify(dueno)}\n`, { flag: "wx" });
      return { ok: true, ruta, dueno, huerfano };
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }

    const actual = leer(ruta);
    if (actual.estado === "libre") continue;

    if (actual.estado === "ilegible") {
      let edad = Infinity;
      try {
        edad = ahora().getTime() - statSync(ruta).mtimeMs;
      } catch {
        continue;
      }
      if (edad < GRACIA_DE_ESCRITURA_MS) {
        return {
          ok: false,
          ruta,
          dueno: null,
          mensaje: `otra suite está tomando el candado ahora mismo (${ruta}): vuelve a intentarlo en unos segundos.`,
        };
      }
      huerfano = { pid: null, comando: "(candado ilegible)", inicio: "?" };
    } else if (vivo(actual.dueno.pid)) {
      return {
        ok: false,
        ruta,
        dueno: actual.dueno,
        mensaje:
          `ya hay una suite pesada corriendo sobre este repositorio.\n` +
          `  la tiene : ${describir(actual.dueno)}\n` +
          `  candado  : ${ruta}\n` +
          `Una sola a la vez: dos suites del mismo repositorio y la misma base se contaminan\n` +
          `y ninguna mide nada (01-10-2026). Espera a que termine. Si ese PID no es una suite\n` +
          `—el sistema reutiliza los números—, borra el fichero a mano y vuelve.`,
      };
    } else {
      huerfano = actual.dueno;
    }

    try {
      unlinkSync(ruta);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }

  const final = leer(ruta);
  return {
    ok: false,
    ruta,
    dueno: final.estado === "tomado" ? final.dueno : null,
    mensaje:
      `otra suite tomó el candado mientras se limpiaba uno huérfano (${ruta})` +
      (final.estado === "tomado" ? `: ${describir(final.dueno)}` : "."),
  };
}

/** Suelta el candado SÓLO si es de este PID: nadie libera el de otro. */
export function liberar({ ruta = rutaDelCandado(), pid = process.pid } = {}) {
  const actual = leer(ruta);
  if (actual.estado !== "tomado" || actual.dueno.pid !== pid) return false;
  try {
    unlinkSync(ruta);
    return true;
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
}

/**
 * Corre `tarea` con el candado tomado y lo suelta al terminar, también si falla.
 * Si no se puede tomar, NO la corre y devuelve `{ ok: false, mensaje }`.
 */
export async function conCandado({ ruta = rutaDelCandado(), comando, vivo, pid }, tarea) {
  const toma = adquirir({ ruta, comando, vivo, pid });
  if (!toma.ok) return toma;
  try {
    return { ok: true, huerfano: toma.huerfano, resultado: await tarea(toma) };
  } finally {
    liberar({ ruta, pid: toma.dueno.pid });
  }
}

/** Parte `a b ++ c d` en `[[a, b], [c, d]]`. Los argumentos sobrantes de pnpm caen en el último paso. */
export function partirPasos(argumentos) {
  const pasos = [[]];
  for (const a of argumentos) {
    if (a === "++") pasos.push([]);
    else pasos[pasos.length - 1].push(a);
  }
  return pasos.filter((p) => p.length > 0);
}

function correrPaso([orden, ...resto], alHijo) {
  return new Promise((resolver) => {
    // `node` se resuelve al binario que ya está corriendo: en Windows no hace
    // falta intérprete de comandos y los argumentos no pasan por `cmd.exe`.
    const hijo = spawn(orden === "node" ? process.execPath : orden, resto, { stdio: "inherit", windowsHide: true });
    alHijo(hijo);
    hijo.on("error", (error) => {
      console.error(`candado-suite: no se pudo ejecutar ${orden}: ${error.message}`);
      resolver(127);
    });
    hijo.on("exit", (codigo, senal) => resolver(senal ? 1 : (codigo ?? 1)));
  });
}

async function principal() {
  const argumentos = process.argv.slice(2);
  const corte = argumentos.indexOf("--");
  const etiqueta = corte > 0 ? argumentos.slice(0, corte).join(" ") : "";
  const pasos = corte >= 0 ? partirPasos(argumentos.slice(corte + 1)) : [];
  if (!etiqueta || pasos.length === 0) {
    console.error("uso: node scripts/candado-suite.mjs <etiqueta> -- <orden> [args…] [++ <orden> [args…]]…");
    return 2;
  }

  // Una suite que llama a otra por dentro no se bloquea a sí misma.
  const ruta = rutaDelCandado();
  const heredado = Number(process.env.VT_CANDADO_SUITE_PID);
  const actual = leer(ruta);
  const yaEsNuestro = actual.estado === "tomado" && actual.dueno.pid === heredado && procesoVivo(heredado);

  let toma = null;
  if (!yaEsNuestro) {
    toma = adquirir({ ruta, comando: `pnpm ${etiqueta}` });
    if (!toma.ok) {
      console.error(`✗ candado de suite: ${toma.mensaje}`);
      return CODIGO_OCUPADO;
    }
    if (toma.huerfano) {
      console.log(`~ candado huérfano limpiado: lo dejó ${describir(toma.huerfano)}, y ese proceso ya no existe.`);
    }
    process.env.VT_CANDADO_SUITE_PID = String(process.pid);
  }

  let hijo = null;
  const soltar = () => toma && liberar({ ruta });
  // Con una señal, el candado NO se suelta hasta que el hijo salga (CONTRA H5 de
  // #383): soltarlo en el acto dejaba minutos en los que otra suite lo tomaba
  // mientras la nuestra —y su limpieza— seguía corriendo. Tope: 120 s.
  let saliendo = false;
  for (const senal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    process.on(senal, () => {
      if (saliendo) return;
      saliendo = true;
      const terminar = () => {
        soltar();
        process.exit(130);
      };
      if (!hijo || hijo.exitCode !== null || hijo.signalCode !== null) return terminar();
      hijo.once("exit", terminar);
      setTimeout(terminar, 120_000);
      try {
        hijo.kill(senal);
      } catch {
        // El hijo ya no está: no hay nada que parar.
        terminar();
      }
    });
  }
  process.on("exit", soltar);

  try {
    for (const paso of pasos) {
      const codigo = await correrPaso(paso, (h) => {
        hijo = h;
      });
      if (codigo !== 0) return codigo;
    }
    return 0;
  } finally {
    soltar();
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exit(await principal());
}
