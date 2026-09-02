/**
 * Carga de variables de entorno — se importa **la primera** en main.ts.
 *
 * El orden importa y no es un detalle: los imports se ejecutan antes que el cuerpo
 * del módulo, así que si la carga viviera dentro de `bootstrap()` cualquier módulo
 * que lea `process.env` al evaluarse —la selección del almacén de sesión, por
 * ejemplo— la vería vacía y elegiría mal, en silencio.
 *
 * `process.loadEnvFile` es de Node (>=20.12) y **no pisa** lo que ya venga del
 * entorno real: en Vercel mandan las Environment Variables del proyecto. Que el
 * archivo falte es normal (producción, CI) y no es un error.
 */
try {
  process.loadEnvFile();
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  // El archivo se busca RELATIVO AL DIRECTORIO ACTUAL. Arrancar el artefacto de
  // build desde la raíz del repo, y no desde apps/api, dejaba la API sin
  // configuración y escuchando en otro puerto, sin decir nada. Ahora lo dice.
  if (process.env.NODE_ENV !== "production" && process.env.NODE_ENV !== "test") {
    console.warn(
      `[env] No se encontró .env en ${process.cwd()}. ` +
        `La API arranca con valores por defecto: sin base de datos y sin acceso. ` +
        `Ejecuta desde apps/api, o exporta las variables.`,
    );
  }
}

export {};
