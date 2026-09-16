/**
 * Carga de variables de entorno — se importa **la primera** en main.ts.
 *
 * El orden importa y no es un detalle: los imports se ejecutan antes que el cuerpo
 * del módulo, así que si la carga viviera dentro de `bootstrap()` cualquier módulo
 * que lea `process.env` al evaluarse —la selección del almacén de sesión, por
 * ejemplo— la vería vacía y elegiría mal, en silencio.
 *
 * `process.loadEnvFile` es de Node (>=20.12) y **no pisa** lo que ya venga del
 * entorno real: en Vercel y en el contenedor mandan las variables del proceso.
 * Que el archivo falte es normal (producción, CI) y no es un error.
 *
 * ───────────────────────────────────────────── POR QUÉ NO SE LEE EL DIRECTORIO ACTUAL
 *
 * Antes esto era `process.loadEnvFile()` a secas, que lee el `.env` **del
 * directorio desde el que arrancas**. Como la API se arranca desde `apps/api`,
 * el que ganaba era `apps/api/.env` — un fichero gitignorado, invisible para la
 * revisión y para `check-secretos.mjs`, que llevaba meses divergiendo del de la
 * raíz en siete claves. La misma orden daba IA simulada o IA de pago según desde
 * dónde la lanzaras, y nada lo decía (#122).
 *
 * Ahora se resuelve la raíz del repositorio subiendo hasta `pnpm-workspace.yaml`.
 * Eso funciona igual desde `src/` que desde `dist/`, que es lo que no conseguía
 * el `resolve(__dirname, '../../..')` de `main.ts`: desde el artefacto de build
 * ese camino se queda un nivel corto y apunta fuera del repositorio.
 *
 * REGLA: el `.env` vive SÓLO en la raíz. `scripts/check-env-unico.mjs` falla si
 * reaparece otro.
 */
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";

/** Sube desde este fichero hasta el directorio que tiene `pnpm-workspace.yaml`. */
function raizDelRepositorio(): string | null {
  let directorio = __dirname;
  for (let saltos = 0; saltos < 10; saltos += 1) {
    // La ruta la compone este fichero a partir de __dirname y un nombre constante:
    // no hay entrada de nadie que pueda dirigirla.
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    if (existsSync(resolve(directorio, "pnpm-workspace.yaml"))) return directorio;
    const padre = dirname(directorio);
    if (padre === directorio) return null;
    directorio = padre;
  }
  return null;
}

const raiz = raizDelRepositorio();

if (raiz) {
  try {
    process.loadEnvFile(resolve(raiz, ".env"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    if (process.env.NODE_ENV !== "production" && process.env.NODE_ENV !== "test") {
      console.warn(
        `[env] No hay .env en la raíz del repositorio (${raiz}). ` +
          `La API arranca con valores por defecto: sin base de datos y sin acceso. ` +
          `Copia las variables ahí, o expórtalas en el entorno.`,
      );
    }
  }
} else if (process.env.NODE_ENV !== "production" && process.env.NODE_ENV !== "test") {
  // Sin `pnpm-workspace.yaml` arriba no estamos dentro del repositorio: es el
  // caso de un artefacto desplegado suelto, donde la configuración llega por
  // variables del proceso y no hay ningún .env que leer.
  console.warn("[env] No se encontró la raíz del repositorio; se usan solo las variables del proceso.");
}

export {};
