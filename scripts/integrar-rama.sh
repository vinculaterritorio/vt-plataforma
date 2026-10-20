#!/usr/bin/env bash
# integrar-rama.sh — integra una rama a origin/main en un árbol APARTE, nunca en el que estás.
#
#   bash scripts/integrar-rama.sh <rama> "<mensaje del merge>"            # mide y se detiene
#   bash scripts/integrar-rama.sh <rama> "<mensaje del merge>" --empujar  # mide y empuja a origin/main
#
# POR QUÉ EXISTE (LEARN-063, 07-10-2026). Para integrar la rama de otro agente sin
# empujar lo que el `main` local tenía a medias (#333), el supervisor creaba a
# mano un `git worktree` y encadenaba órdenes en una sola línea. Un día el
# worktree no se creó —quedaba una carpeta residual—, el `cd` no ocurrió, y un
# `git merge` escrito DESPUÉS DE UN PUNTO Y COMA corrió igual, en el árbol
# principal: un merge con conflictos encima de trabajo sin empujar. No se empujó
# nada y se deshizo con `git merge --abort`, pero el siguiente paso de aquella
# línea era un push.
#
# LO QUE ESTE GUION GARANTIZA, y por eso se usa en vez de la línea a mano:
#   · `set -euo pipefail`: si un paso falla, no hay paso siguiente;
#   · el árbol aparte tiene nombre único por corrida (no hay carpeta residual que estorbe);
#   · antes de cada orden que escribe, comprueba que está DENTRO de ese árbol y
#     que ese árbol NO es el principal; si no, se niega;
#   · el árbol principal no se toca jamás: ni merge, ni checkout, ni install;
#   · sólo empuja si se pide, con el árbol limpio y tras medir;
#   · al terminar retira el árbol aparte, también si falla.
#
# Mide: `tsc` de la web y del API si la rama los toca, y las suites de web y de
# `packages/ui` si la rama los toca. No corre `pnpm verify`, `gate` ni `e2e`
# (una suite pesada a la vez: eso lo decide quien integra). Las pruebas del API
# necesitan base y tampoco se corren aquí: si la rama toca `apps/api`, lo dice.
#
# Para MEDIR una rama que trae migraciones, o con las pruebas del API contra una
# base construida desde sus migraciones, está `scripts/medir-rama.sh` (#383):
# árbol y base desechables, sin integrar ni empujar.

set -euo pipefail

RAMA="${1:-}"
MENSAJE="${2:-}"
EMPUJAR="${3:-}"
if [ -z "$RAMA" ] || [ -z "$MENSAJE" ]; then
  echo "uso: bash scripts/integrar-rama.sh <rama> \"<mensaje del merge>\" [--empujar]" >&2
  exit 2
fi

PRINCIPAL="$(git rev-parse --show-toplevel)"
cd "$PRINCIPAL"
git rev-parse --verify --quiet "$RAMA^{commit}" >/dev/null || { echo "✗ no existe la rama o el commit «$RAMA»." >&2; exit 2; }
git fetch --quiet origin

mkdir -p "$PRINCIPAL/.worktrees"
APARTE="$PRINCIPAL/.worktrees/integra-$(date +%Y%m%d-%H%M%S)-$$"
[ ! -e "$APARTE" ] || { echo "✗ ya existe $APARTE; no se reutiliza una carpeta." >&2; exit 3; }

retirar() {
  cd "$PRINCIPAL" 2>/dev/null || true
  git worktree remove --force "$APARTE" >/dev/null 2>&1 || true
  rm -rf "$APARTE" 2>/dev/null || true
  git worktree prune >/dev/null 2>&1 || true
}
trap retirar EXIT

git worktree add --quiet --detach "$APARTE" origin/main

# La comprobación que faltó el 07-10: ¿estoy de verdad en el árbol aparte?
en_el_aparte() {
  local aqui
  aqui="$(git rev-parse --show-toplevel)"
  if [ "$(cd "$aqui" && pwd -P)" != "$(cd "$APARTE" && pwd -P)" ] || [ "$(cd "$aqui" && pwd -P)" = "$(cd "$PRINCIPAL" && pwd -P)" ]; then
    echo "✗ NO estoy en el árbol aparte (estoy en $aqui). Me niego a seguir." >&2
    exit 4
  fi
}

cd "$APARTE"
en_el_aparte
echo "▸ árbol aparte: $APARTE  ($(git rev-parse --short HEAD), origin/main)"

PENDIENTES="$(git rev-list --count "HEAD..$RAMA")"
if [ "$PENDIENTES" = "0" ]; then
  echo "✓ «$RAMA» ya está entera en origin/main: nada que integrar."
  exit 0
fi
echo "▸ a integrar: $PENDIENTES commit(s)"
git log --oneline "HEAD..$RAMA" | cut -c1-100 | sed 's/^/    /'

TOCA="$(git diff --name-only "HEAD...$RAMA")"
RESERVADOS="$(printf '%s\n' "$TOCA" | grep -E '^(definicion/|db/migrations/)' || true)"
if [ -n "$RESERVADOS" ]; then
  echo "✗ la rama toca rutas que no se integran por este camino (migraciones o definicion/); mídela con scripts/medir-rama.sh:" >&2
  printf '%s\n' "$RESERVADOS" | sed 's/^/    /' >&2
  exit 5
fi

en_el_aparte
if ! git merge --no-ff --quiet "$RAMA" -m "$MENSAJE"; then
  echo "✗ el merge tiene conflictos contra origin/main. No se resuelven a ciegas:" >&2
  git status --short | grep -E '^(UU|AA|DU|UD)' | sed 's/^/    /' >&2 || true
  git merge --abort || true
  exit 6
fi
echo "▸ merge: $(git log --oneline -1 | cut -c1-90)"

echo "▸ instalando dependencias en el árbol aparte…"
en_el_aparte
pnpm install --frozen-lockfile --prefer-offline >/dev/null

toca() { printf '%s\n' "$TOCA" | grep -qE "$1"; }
FALLOS=0
medir() { # medir "<rótulo>" <orden…>
  local rotulo="$1"; shift
  if "$@" >"$APARTE/.medicion.log" 2>&1; then
    echo "  ✓ $rotulo  $(sed 's/\x1b\[[0-9;]*m//g' "$APARTE/.medicion.log" | grep -E '^\s*Tests ' | tail -1 | sed 's/^ *//')"
  else
    echo "  ✗ $rotulo"
    sed 's/\x1b\[[0-9;]*m//g' "$APARTE/.medicion.log" | grep -E '^ FAIL|^ +× |error TS' | cut -c1-180 | head -8 | sed 's/^/      /'
    FALLOS=$((FALLOS + 1))
  fi
  rm -f "$APARTE/.medicion.log"
}

echo "▸ midiendo lo que la rama toca:"
if toca '^(apps/web|packages/ui|packages/contracts)/'; then
  medir "tipos · web" pnpm --dir apps/web exec tsc --noEmit -p .
  medir "tests · web" pnpm --dir apps/web exec vitest run
fi
if toca '^packages/ui/'; then
  medir "tests · ui" pnpm --dir packages/ui exec vitest run
fi
if toca '^(apps/api|packages/(auth|contracts))/'; then
  medir "tipos · api" pnpm --dir apps/api exec tsc --noEmit -p .
  echo "  ~ la rama toca el API: sus pruebas necesitan base y NO se corrieron aquí (NO MEDIDO)."
fi

if [ "$FALLOS" -gt 0 ]; then
  echo "✗ $FALLOS medición(es) en rojo: no se empuja. Un rojo que a solas pasa se comprueba a mano y se dice." >&2
  exit 7
fi

if [ "$EMPUJAR" != "--empujar" ]; then
  echo "✓ medido y sin empujar (falta --empujar). El merge se descarta con el árbol aparte."
  exit 0
fi

en_el_aparte
[ -z "$(git status --porcelain)" ] || { echo "✗ el árbol aparte no está limpio; no se empuja." >&2; exit 8; }
TOKEN="$(grep -E '^GITHUB_TOKEN_CLASIC=' "$PRINCIPAL/.env" | head -1 | cut -d= -f2- | tr -d '\r"'"'"'')"
[ -n "$TOKEN" ] || { echo "✗ no hay GITHUB_TOKEN_CLASIC en el .env raíz." >&2; exit 8; }
export VT_TOK="$TOKEN"
git -c credential.helper= -c credential.helper='!f() { echo username=vinculaterritorio; echo "password=$VT_TOK"; }; f' \
  push origin HEAD:main 2>&1 | tail -1
unset VT_TOK TOKEN
echo "✓ empujado: origin/main = $(git rev-parse --short HEAD)"
echo "  Falta, en el árbol principal y a mano: git fetch && git merge --no-ff origin/main"
echo "  (si el main local lleva trabajo sin empujar, ahí pueden salir conflictos: se resuelven, se mide y se confirma)."
