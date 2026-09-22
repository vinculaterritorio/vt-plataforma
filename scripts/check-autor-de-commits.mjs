#!/usr/bin/env node
/**
 * Los commits que van a `main` llevan el autor que el front necesita para
 * desplegarse.
 *
 * ───────────────────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * Vercel comprueba el AUTOR de Git de cada commit y, si no está autorizado en el
 * proyecto, responde `Deployment was blocked`. El API se despliega a mano por
 * Railway y no mira el autor. El resultado es una asimetría que no se ve:
 *
 *     backend  -> sale
 *     frontend -> se queda en la construcción ANTERIOR, y nada lo dice
 *
 * El 22-09-2026 costó exactamente eso. Se mezclaron siete PR con la puerta en
 * verde; cinco de sus commits salieron firmados con el autor de la máquina y no
 * con el del proyecto, porque el repositorio no tenía `user.email` local y
 * heredaba el global. La correlación fue perfecta:
 *
 *     fa0eba6  autor del proyecto  -> Vercel pass
 *     4686fbd  autor del proyecto  -> Vercel pass
 *     04b24af … b1d59c4 (cinco)    -> Deployment was blocked
 *
 * Y la consecuencia concreta: el arreglo del mapa de `/red` --que vive ENTERO en
 * `apps/web`-- se mezcló, pasó la puerta autoritativa y NO llegó a producción.
 * Durante un rato pareció desplegado porque el API sí había salido.
 *
 * ───────────────────────────────────── POR QUÉ ES ROJO Y NO UN AVISO
 *
 * Casi todos los avisos de esta puerta son eso, avisos: dicen algo que hay que
 * saber y dejan pasar. Éste no, y la diferencia es que aquí el fallo YA OCURRIÓ
 * cuando se nota. Un commit con el autor equivocado no rompe nada visible: rompe
 * el despliegue del front, en silencio, y lo descubre alguien mirando una
 * pantalla vieja y creyendo que el arreglo no funcionó.
 *
 * Se arregla ANTES de empujar y cuesta un comando; después cuesta reescribir
 * historia compartida o poner un commit encima.
 *
 * ────────────────────────────────────────────────────────────────── QUÉ MIRA
 *
 * Los commits que esta rama tiene y `origin/main` no: lo que está a punto de
 * entrar. Si no hay remoto que comparar, mira HEAD, que es lo que Vercel
 * despliega. No mira el HISTORIAL entero a propósito: lo ya empujado no se puede
 * arreglar desde aquí, y un rojo permanente enseña a ignorar la puerta.
 *
 *   node scripts/check-autor-de-commits.mjs
 */
import { execFileSync } from "node:child_process";

/**
 * Quién puede firmar lo que se despliega.
 *
 * Es una LISTA y no una constante porque el día que el proyecto autorice a otra
 * persona en Vercel, esto tiene que poder decir que sí sin dejar de decir que no
 * a los demás. Añadir aquí a alguien SIN autorizarlo en Vercel no arregla nada:
 * lo que manda es el proyecto de Vercel, y esta lista sólo lo refleja.
 */
export const AUTORES_QUE_DESPLIEGAN = ["vinculaterritorio@gmail.com"];

/** Corre git y devuelve su salida, o null si el comando no se pudo ejecutar. */
function git(argumentos) {
  try {
    return execFileSync("git", argumentos, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch {
    return null;
  }
}

/**
 * Convierte la salida de `git log --format=%H|%ae|%s` en filas. Pura, y por eso
 * se puede probar sin repositorio.
 */
export function commitsDe(texto) {
  return (texto ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const [sha, correo, ...resto] = l.split("|");
      return { sha: sha ?? "", correo: (correo ?? "").toLowerCase(), asunto: resto.join("|") };
    });
}

/**
 * Los que no pueden desplegar. La comparación es en minúsculas: un correo con
 * mayúsculas es el mismo correo, y dejarlo pasar por eso sería un rojo que nadie
 * entendería.
 */
export function sinPermisoParaDesplegar(commits, permitidos = AUTORES_QUE_DESPLIEGAN) {
  const ok = new Set(permitidos.map((c) => c.toLowerCase()));
  return commits.filter((c) => !ok.has(c.correo));
}

// ────────────────────────────────────────────────────────────────── Ejecución

function principal() {
  const hayRemoto = git(["rev-parse", "--verify", "--quiet", "origin/main"]);
  const rango = hayRemoto ? "origin/main..HEAD" : "-1";
  const salida = git(["log", "--format=%h|%ae|%s", rango]);

  if (salida === null) {
    console.error("✗ No se pudo preguntar a git por los autores.");
    process.exit(1);
  }

  const commits = commitsDe(salida);
  if (commits.length === 0) {
    console.log("0 commits nuevos que revisar (la rama no adelanta a origin/main).");
    return;
  }

  const malos = sinPermisoParaDesplegar(commits);
  if (malos.length === 0) {
    console.log(
      commits.length +
        " commit(s) nuevo(s), todos con autor que despliega (" +
        AUTORES_QUE_DESPLIEGAN.join(", ") +
        ").",
    );
    return;
  }

  console.error("✗ " + malos.length + " commit(s) con un autor que NO despliega el front:");
  for (const c of malos) console.error("    " + c.sha + "  " + c.correo + "  " + c.asunto.slice(0, 60));
  console.error("");
  console.error("  Vercel responde «Deployment was blocked» y el front se queda en la");
  console.error("  construcción anterior. El API sí sale, así que parece desplegado.");
  console.error("");
  console.error("  Arréglalo antes de empujar:");
  console.error('    git config --local user.name  "vinculaterritorio"');
  console.error('    git config --local user.email "vinculaterritorio@gmail.com"');
  console.error("    git rebase -x 'git commit --amend --no-edit --reset-author' origin/main");
  process.exit(1);
}

if (process.argv[1] && process.argv[1].endsWith("check-autor-de-commits.mjs")) {
  principal();
}
