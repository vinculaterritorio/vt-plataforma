/**
 * Setup global para vitest — carga .env y configura fixtures.
 * Se ejecuta UNA VEZ antes de todo archivo de test.
 *
 * Problema R-06: El runner de vitest no heredaba las variables del .env
 * del monorepo raíz. Esto causaba SASL: client password must be a string
 * porque DATABASE_URL y DATABASE_MIGRATION_URL no se cargaban.
 */

import { resolve } from 'path';
import { readFileSync, existsSync } from 'fs';

// Se busca primero junto a la API, que es donde vive el .env que usa el propio
// proceso al arrancar (process.loadEnvFile lee el del directorio actual, y la
// API se ejecuta desde apps/api). La raíz del repo de trabajo queda como
// alternativa porque es donde lo busca docker compose para sustituir ${VAR}.
// Dos ubicaciones y un solo archivo: tener uno en cada sitio los desincroniza.
const candidatos = [
  resolve(__dirname, '../.env'),
  resolve(__dirname, '../../../../.env'),
] as const;
const envPath = candidatos.find(existsSync) ?? candidatos[0];
if (existsSync(envPath)) {
  const envContent = readFileSync(envPath, 'utf-8');
  envContent.split('\n').forEach(line => {
    if (line.startsWith('#') || !line.trim()) return;
    const [key, ...valueParts] = line.split('=');
    if (key && key.trim() && !(key.trim() in process.env)) {
      process.env[key.trim()] = valueParts.join('=').trim();
    }
  });
}

// Valida que las variables críticas existen antes de correr ningún test
const requiredVars = [
  'DATABASE_URL',
  'DATABASE_MIGRATION_URL',
  'NODE_ENV',
];

const missing = requiredVars.filter(v => !process.env[v]);
if (missing.length > 0) {
  throw new Error(`Test setup: variables faltantes en .env: ${missing.join(', ')}`);
}

console.log('✓ Test setup: .env cargado correctamente');
console.log(`  - DATABASE_URL: ${process.env.DATABASE_URL?.split('@')[1]?.split('/')[0]} (host conectado)`);
console.log(`  - NODE_ENV: ${process.env.NODE_ENV}`);
