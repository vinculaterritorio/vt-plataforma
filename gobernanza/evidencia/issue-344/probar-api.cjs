// Carga únicamente el .env raíz con node --env-file antes de ejecutar este fichero.
const { spawnSync } = require('node:child_process');
const { join, dirname } = require('node:path');
const { existsSync } = require('node:fs');
const env = { ...process.env };
for (const key of ['DATABASE_URL', 'DATABASE_MIGRATION_URL']) {
  const u = new URL(env[key]);
  if (!['localhost', '127.0.0.1', '::1'].includes(u.hostname)) throw new Error('Se exige conexión local; no se consulta producción.');
  u.pathname = '/vt_codex_344';
  env[key] = u.toString();
}
const cli = join(dirname(process.execPath), 'node_modules/corepack/dist/pnpm.js');
if (!existsSync(cli)) throw new Error('No se encontró el pnpm de Corepack junto a Node.');
const result = spawnSync(process.execPath, [cli, '--dir', 'apps/api', 'exec', 'vitest', 'run', ...process.argv.slice(2), '--maxWorkers=1'], { env, stdio: 'inherit' });
process.exitCode = result.status ?? 1;
