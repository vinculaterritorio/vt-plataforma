/**
 * Setup global para vitest. Se ejecuta UNA VEZ antes de todo archivo de test.
 *
 * Hace dos cosas, y la segunda es de seguridad:
 *
 *   1. Carga el `.env` DE LA RAÍZ, que es el único que existe (CLAUDE.md, #122).
 *   2. Fija en código los valores con los que la suite tiene que correr, pase lo
 *      que pase en la máquina de quien la lance.
 *
 * ──────────────────────────────────────────────────── POR QUÉ EL PUNTO 2 ESTÁ AQUÍ
 *
 * Hasta el 16-09-2026 esto leía `apps/api/.env` primero y la raíz después. Ese
 * fichero estaba gitignorado, no lo veía ni la revisión ni `check-secretos.mjs`,
 * y llevaba meses divergiendo del de la raíz. La suite entera corría con
 * `AI_PROVIDER=mock` por casualidad: porque el fantasma lo decía.
 *
 * En un clon limpio ese fichero no existe. Sin él, la raíz manda —y la raíz trae
 * `AI_PROVIDER=gemini` con una clave de pago de producción—, así que
 * `pnpm --dir apps/api test` se habría puesto a llamar al proveedor real, con
 * cargo y con datos de prueba. Un valor del que depende la seguridad de la suite
 * tiene que estar donde se lee en la revisión, no en un archivo ignorado que
 * puede no existir en otra máquina.
 *
 * Por eso estos valores se IMPONEN, no se rellenan: si el entorno trae otra cosa,
 * se pisa. Es lo contrario de la precedencia normal, y es deliberado.
 */

import { existsSync } from 'fs';
import { dirname, resolve } from 'path';

/** Sube hasta el directorio con `pnpm-workspace.yaml`: la raíz del repositorio. */
function raizDelRepositorio(): string {
  let directorio = __dirname;
  for (let saltos = 0; saltos < 10; saltos += 1) {
    // Ruta compuesta aquí desde __dirname y un nombre constante; sin entrada externa.
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    if (existsSync(resolve(directorio, 'pnpm-workspace.yaml'))) return directorio;
    const padre = dirname(directorio);
    if (padre === directorio) break;
    directorio = padre;
  }
  throw new Error('Test setup: no encuentro la raíz del repositorio (pnpm-workspace.yaml).');
}

const envPath = resolve(raizDelRepositorio(), '.env');
// envPath sale de raizDelRepositorio() + '.env': constante, no entrada externa.
// eslint-disable-next-line security/detect-non-literal-fs-filename
if (existsSync(envPath)) {
  // No pisa lo que ya venga del entorno real: docker compose y CI mandan.
  process.loadEnvFile(envPath);
}

/**
 * Los valores que la suite impone. Cada uno responde a un daño concreto:
 *
 *   AI_PROVIDER=mock        · ninguna prueba llama a un proveedor de pago.
 *   GEMINI_API_KEY=''       · y si alguna lo intentara, no lleva credencial (#95).
 *   AUTH0_*=''              · el flujo de acceso se prueba contra el OIDC de
 *                             mentira, nunca contra el tenant real.
 *   AUTH_DEV_LOGIN='false'  · `auth/dev-login.ts` permite fijar contexto sin
 *                             autenticarse; encenderla en la suite enmascararía
 *                             justo lo que hay que probar.
 */
const IMPUESTAS: Readonly<Record<string, string>> = {
  AI_PROVIDER: 'mock',
  GEMINI_API_KEY: '',
  AUTH0_DOMAIN: '',
  AUTH0_CLIENT_ID: '',
  AUTH0_CLIENT_SECRET: '',
  AUTH_DEV_LOGIN: 'false',
};

for (const [clave, valor] of Object.entries(IMPUESTAS)) {
  process.env[clave] = valor;
}

// Valida que las variables críticas existen antes de correr ningún test
const requiredVars = ['DATABASE_URL', 'DATABASE_MIGRATION_URL', 'NODE_ENV'];

const missing = requiredVars.filter(v => !process.env[v]);
if (missing.length > 0) {
  throw new Error(
    `Test setup: variables faltantes en el .env de la raíz (${envPath}): ${missing.join(', ')}`,
  );
}

console.log('✓ Test setup: .env de la raíz cargado; IA y acceso fijados a valores de prueba');
console.log(`  - DATABASE_URL: ${process.env.DATABASE_URL?.split('@')[1]?.split('/')[0]} (host conectado)`);
console.log(`  - NODE_ENV: ${process.env.NODE_ENV}`);
