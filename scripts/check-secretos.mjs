#!/usr/bin/env node
/**
 * Ninguna credencial real dentro del repositorio.
 *
 * ───────────────────────────────────────────────────────── POR QUÉ EXISTE ESTO
 *
 * Porque ya pasó. El `AUTH0_CLIENT_SECRET` de Google —uno de verdad, de
 * producción— vivió comiteado en dos guías de despliegue, viajó a `origin/main`
 * el 06-09-2026 y nadie lo notó hasta el 09-09. Limpiar los archivos NO deshace
 * eso: sigue en el historial de git y en el remoto, y la única reparación real
 * es rotarlo en su proveedor. Lo que esta puerta impide es el SIGUIENTE.
 *
 * ────────────────────────────────────────────── QUÉ MIRA, Y QUÉ NO PUEDE MIRAR
 *
 * Sólo formas que se reconocen sin ambigüedad por su prefijo: la que se filtró y
 * sus vecinas de la misma familia. No intenta detectar «una contraseña» —eso es
 * indecidible y llenaría la puerta de falsos positivos hasta que alguien la
 * apagara—, y una puerta apagada no protege de nada.
 *
 * Se leen los archivos que git TIENE VERSIONADOS (`git ls-files`), no el disco:
 * lo que no está en git no se publica, y `apps/api/.env` está en `.gitignore`
 * con el secreto dentro, que es exactamente donde debe estar.
 *
 * ─────────────────────────────────────────────────────── LOS MARCADORES PASAN
 *
 * `<GOCSPX-tu-secreto>`, `GOCSPX-XXXX`, `TU_SECRETO`: son documentación y tienen
 * que seguir pasando, o el arreglo sería borrar las guías. Se distinguen por
 * forma, no por lista: un secreto de Google trae al menos veinte caracteres del
 * alfabeto de base64url tras el prefijo, y los marcadores no.
 *
 * Y este archivo se autoexcluye, con su prueba: describe las formas que busca,
 * así que se encontraría a sí mismo. Mismo motivo por el que `acceptance/lock.txt`
 * tiene que salir del conjunto que hashea.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const RAIZ = resolve(import.meta.dirname, "..");

/** Prefijos que identifican una credencial por sí solos. */
const FORMAS = [
  { nombre: "secreto de cliente de Google OAuth", patron: /GOCSPX-[A-Za-z0-9_-]{20,}/g },
  { nombre: "clave de API de Google", patron: /AIza[A-Za-z0-9_-]{35}/g },
  // El formato nuevo de Google para Gemini/Vertex. El 23-09-2026 una clave así
  // entró en LEDGER.md y en una lección, y esta puerta dijo «sin credenciales»
  // durante cuatro días porque sólo conocía `AIza…`.
  { nombre: "clave de API de Google (formato AQ.)", patron: /\bAQ\.[A-Za-z0-9_-]{40,}/g },
  { nombre: "clave de OpenAI", patron: /\bsk-[A-Za-z0-9]{32,}/g },
  { nombre: "token de acceso de GitHub", patron: /\bgh[pousr]_[A-Za-z0-9]{36}/g },
  { nombre: "clave de AWS", patron: /\bAKIA[0-9A-Z]{16}\b/g },
  { nombre: "clave privada", patron: /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/g },
];

/**
 * Los que se leen a sí mismos. Se listan explícitos y cortos: una lista larga de
 * excepciones es una puerta apagada con otro nombre.
 */
const SE_AUTOEXCLUYEN = new Set([
  "scripts/check-secretos.mjs",
  "scripts/pruebas/check-secretos.test.mjs",
]);

/** Binario: si trae un NUL no es texto que alguien escribiera. */
function esTexto(contenido) {
  return !contenido.includes("\u0000");
}

export function buscarSecretos(archivos, leer = (f) => readFileSync(resolve(RAIZ, f), "utf8")) {
  const hallazgos = [];
  for (const archivo of archivos) {
    if (SE_AUTOEXCLUYEN.has(archivo.replace(/\\/g, "/"))) continue;

    let contenido;
    try {
      contenido = leer(archivo);
    } catch {
      continue; // borrado entre el listado y la lectura, o ilegible
    }
    if (!esTexto(contenido)) continue;

    for (const { nombre, patron } of FORMAS) {
      for (const m of contenido.matchAll(patron)) {
        const linea = contenido.slice(0, m.index).split("\n").length;
        // NUNCA se imprime el valor: un informe que copia el secreto lo reenvía
        // a los registros de CI, que es otro sitio del que habría que sacarlo.
        hallazgos.push({ archivo, linea, nombre, largo: m[0].length });
      }
    }
  }
  return hallazgos;
}

function versionados() {
  const salida = execFileSync("git", ["ls-files", "-z"], { cwd: RAIZ, encoding: "utf8" });
  return salida.split("\u0000").filter(Boolean);
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  const archivos = versionados();
  const hallazgos = buscarSecretos(archivos);

  if (hallazgos.length > 0) {
    console.error(`Credenciales dentro del repositorio: ${hallazgos.length}`);
    for (const h of hallazgos) {
      console.error(`  ${h.archivo}:${h.linea}  ${h.nombre} (${h.largo} caracteres)`);
    }
    console.error("");
    console.error("Borrarlo del archivo NO basta: queda en el historial de git y,");
    console.error("si se empujó, en el remoto. Hay que ROTAR la credencial en su");
    console.error("proveedor y sólo después limpiar el archivo.");
    process.exit(1);
  }

  console.log(`Sin credenciales: ${archivos.length} archivos versionados revisados.`);
}
