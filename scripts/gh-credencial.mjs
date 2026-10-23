// La credencial de GitHub para los guiones (LEARN-049): GITHUB_TOKEN_CLASIC del
// .env raíz, nunca la cuenta activa de `gh`, que es estado del equipo y cambia.
// GITHUB_TOKEN_CLASIC del .env manda sobre un GH_TOKEN heredado: ese heredado
// es la cuenta personal del equipo. Sin .env se conserva el del proceso (CI).
// El valor nunca se imprime ni se devuelve en un mensaje.
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');

/** El token del .env, o null si no está. `raiz` existe sólo para probarlo. */
export function tokenDelEnv(raiz = RAIZ) {
  const ruta = join(raiz, '.env');
  if (!existsSync(ruta)) return null;
  const linea = readFileSync(ruta, 'utf8').split(/\r?\n/).find((l) => l.startsWith('GITHUB_TOKEN_CLASIC='));
  const valor = linea?.slice('GITHUB_TOKEN_CLASIC='.length).trim().replace(/^["']|["']$/g, '');
  return valor || null;
}

/** El entorno con el que se lanza `gh`. Si el .env trae el token, ése reemplaza al heredado. */
export function entornoGh(entorno = process.env, raiz = RAIZ) {
  const token = tokenDelEnv(raiz);
  if (token) return { ...entorno, GH_TOKEN: token };
  return entorno;
}
