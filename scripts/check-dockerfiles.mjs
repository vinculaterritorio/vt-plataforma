#!/usr/bin/env node
/**
 * Ninguna imagen corre como root.
 *
 * **Por qué existe.** El 17-09-2026 se añadió `USER node` a las tres imágenes
 * —incluida la de producción que corre el API—, se verificó A MANO construyendo
 * la imagen y ejecutando `id`, y ahí quedó: el gate no construye imágenes, así
 * que nada impedía que el siguiente `COPY` o el siguiente refactor devolviera el
 * proceso a root sin que nadie se enterara. Un endurecimiento sin trinquete dura
 * exactamente hasta el próximo cambio.
 *
 * Esto NO construye nada —eso cuesta minutos y necesita demonio—. Lee el
 * Dockerfile, que es donde vive la decisión, y comprueba dos cosas:
 *
 *  1. Que la ÚLTIMA etapa declare `USER` con alguien que no sea root.
 *  2. Que ese `USER` vaya DESPUÉS de todo lo que escribe en el árbol (`COPY`,
 *     `RUN`, `ADD`) y ANTES del `CMD`/`ENTRYPOINT`. Un `USER node` puesto al
 *     principio se ve igual de bien en el diff y no protege nada: lo que corre
 *     es el CMD, y si después hay un `USER root` o el CMD queda fuera de su
 *     alcance, el proceso vuelve a ser root.
 *
 * Probado por los dos lados en `scripts/pruebas/check-dockerfiles.test.mjs`: un
 * Dockerfile sin `USER`, uno con `USER root` y uno con el `USER` antes del
 * último `COPY` tienen que salir en ROJO.
 */
import { readFileSync, existsSync, realpathSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Los usuarios que NO valen: son root con otro nombre. */
const ES_ROOT = /^(root|0)(:|$)/i;

/**
 * Analiza un Dockerfile y devuelve el problema, o null si está bien.
 *
 * Pura y exportada: se prueba con texto sintético, sin tocar el árbol ni Docker.
 */
export function problemaDe(texto) {
  // Las etapas se separan por `FROM`; sólo manda la última, que es la que corre.
  const lineas = texto
    .split("\n")
    .map((l) => l.replace(/\\\s*$/, "").trim())
    .filter((l) => l.length > 0 && !l.startsWith("#"));

  let inicio = 0;
  lineas.forEach((l, i) => {
    if (/^FROM\s/i.test(l)) inicio = i;
  });
  const ultima = lineas.slice(inicio);

  const usuarios = ultima
    .map((l, i) => ({ i, m: /^USER\s+(\S+)/i.exec(l) }))
    .filter((x) => x.m);
  if (usuarios.length === 0) return "la última etapa no declara USER: el proceso corre como root";

  const final = usuarios[usuarios.length - 1];
  const quien = final.m[1];
  if (ES_ROOT.test(quien)) return `la última etapa declara USER ${quien}, que es root`;

  // Todo lo que escribe en el árbol tiene que ocurrir ANTES de bajar el
  // privilegio; si no, o falla al construir o alguien lo «arregla» volviendo a root.
  const ultimaEscritura = ultima.reduce(
    (max, l, i) => (/^(COPY|ADD|RUN)\s/i.test(l) ? i : max),
    -1,
  );
  if (ultimaEscritura > final.i) {
    return `USER ${quien} está antes del último COPY/RUN/ADD: lo que corre después vuelve a ser root`;
  }

  const arranque = ultima.findIndex((l) => /^(CMD|ENTRYPOINT)\s/i.test(l));
  if (arranque !== -1 && arranque < final.i) {
    return `USER ${quien} va DESPUÉS del CMD/ENTRYPOINT: no alcanza al proceso que arranca`;
  }
  return null;
}

/** Los Dockerfile versionados, leídos de git (lo ignorado no es producto). */
function dockerfiles() {
  const salida = execFileSync("git", ["ls-files", "-co", "--exclude-standard"], {
    cwd: RAIZ,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  return salida
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => /(^|\/)Dockerfile(\.[\w.-]+)?$/.test(l));
}

/*
 * Sólo se ejecuta cuando SE INVOCA, no cuando se importa.
 *
 * La prueba importa `problemaDe` para ejercitarlo con Dockerfiles sintéticos; sin
 * esta guardia, importarlo corría el control entero contra el árbol real y la
 * prueba fallaba por el estado del repositorio en vez de por lo que mide.
 */
// realpath y no el texto: bajo un enlace simbólico (macOS: /var → /private/var) las rutas no coinciden y el guion no corría, en silencio.
const invocado =
  process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
if (invocado) {
  const archivos = dockerfiles();
  if (archivos.length === 0) {
    console.error("No hay ningún Dockerfile versionado. ¿Se movieron de sitio?");
    process.exit(1);
  }

  const hallazgos = [];
  for (const rel of archivos) {
    const abs = join(RAIZ, rel);
    if (!existsSync(abs)) continue;
    const problema = problemaDe(readFileSync(abs, "utf8"));
    if (problema) hallazgos.push(`${rel}  ${problema}`);
  }

  if (hallazgos.length) {
    console.error("Hay imágenes que corren como root.\n");
    for (const h of hallazgos) console.error("  ✗ " + h);
    console.error(
      "\nRoot dentro del contenedor es root fuera si hay un escape. La base `node`" +
        "\ntrae el usuario `node` (uid 1000): `RUN chown -R node:node /app` y" +
        "\n`USER node` justo antes del CMD.",
    );
    process.exit(1);
  }

  console.log(`Ninguna imagen corre como root: ${archivos.length} Dockerfile(s) revisado(s).`);
}
