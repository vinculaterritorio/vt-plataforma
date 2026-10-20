#!/usr/bin/env bash
# medir-rama.sh — mide una rama (también una que trae migraciones) en árbol y base DESECHABLES (#383).
#
#   bash scripts/medir-rama.sh <rama> [--spec <ruta-del-spec>] [--sin-api] [--sin-web]
#
# POR QUÉ EXISTE. `integrar-rama.sh` se niega con migraciones y no corre las
# pruebas del API (necesitan base). Justo la rama con migración es la que más
# necesita medirse: el 13-10 #343 (la 0089, con RLS) se midió a mano, en ocho
# pasos y con un lanzador improvisado para pasarle las URLs de la base al API.
#
# QUÉ HACE, en este orden, y se detiene en el primer paso de infraestructura que falle:
#   0. toma el candado de suite pesada (`.vt-suite.lock`, el mismo de verify/gate/e2e):
#      una segunda corrida a la vez se niega con 75;
#   1. `preflight --e2e`; si no es LISTO no crea nada y dice qué arreglar;
#   2. árbol aparte con nombre único en la PUNTA de la rama, sin fusionar
#      (comprueba antes de cada orden que escribe que está en él, LEARN-063);
#   3. `pnpm install --frozen-lockfile`;
#   4. base `vt_e2e_mr_<único>` construida desde db/migrations DE LA RAMA, con recibos
#      y la siembra de la puerta (`scripts/medir-rama-base.mjs`);
#   5. tipos, lint, suite web y suite del API contra esa base, de una en una,
#      imprimiendo CUÁNTAS corrieron; una suite que no imprime su cuenta es rojo;
#   6. con --spec, ese spec de Playwright con CI=1 en los puertos de la suite;
#   7. limpieza SIEMPRE (también con error o Ctrl-C): retira el árbol y borra la
#      base, y comprueba que ya no están.
#
# Cada orden del árbol aparte corre con un entorno LIMPIO (`env -i`): nada del
# `.env` raíz ni del entorno de quien lo lanza (POSTGRES_*, DATABASE_*) llega a
# la suite; sólo las URLs de la base desechable. El árbol aparte no tiene `.env`.
#
# Nunca: integra, empuja, toca la base `vt`/`vt_dev`/`vt_e2e`, ni el árbol
# principal. Para integrar, `integrar-rama.sh`; para `pnpm gate` y `pnpm e2e`
# enteros, ellos mismos; para ensayar la migración con filas reales, el runbook.

set -euo pipefail

PRINCIPAL="$(git rev-parse --show-toplevel)"
cd "$PRINCIPAL"

uso() { echo "uso: bash scripts/medir-rama.sh <rama> [--spec <ruta>] [--sin-api] [--sin-web]" >&2; exit 2; }
RAMA="" SPEC="" SIN_API=0 SIN_WEB=0
ARGS=("$@")
while [ $# -gt 0 ]; do
  case "$1" in
    --spec) [ $# -ge 2 ] || uso; SPEC="$2"; shift 2 ;;
    --sin-api) SIN_API=1; shift ;;
    --sin-web) SIN_WEB=1; shift ;;
    -*) uso ;;
    *) [ -z "$RAMA" ] || uso; RAMA="$1"; shift ;;
  esac
done
[ -n "$RAMA" ] || uso
git rev-parse --verify --quiet "$RAMA^{commit}" >/dev/null || { echo "✗ no existe la rama o el commit «$RAMA»." >&2; exit 2; }

# 0. El candado: el mismo fichero que verify, gate y e2e (por repositorio, también desde un worktree).
# Se corre dentro sólo si el candado lo tiene de verdad un proceso vivo cuyo PID
# heredamos (VT_CANDADO_SUITE_PID); una variable exportada a mano no basta (CONTRA H4).
dueno_del_candado() {
  node --input-type=module -e "
    import { rutaDelCandado } from '$PRINCIPAL/scripts/candado-suite.mjs';
    import { readFileSync } from 'node:fs';
    try { process.stdout.write(String(JSON.parse(readFileSync(rutaDelCandado(), 'utf8')).pid ?? '')); } catch {}
  " 2>/dev/null || true
}
if [ -z "${VT_CANDADO_SUITE_PID:-}" ] || ! kill -0 "$VT_CANDADO_SUITE_PID" 2>/dev/null \
   || [ "$(dueno_del_candado)" != "$VT_CANDADO_SUITE_PID" ]; then
  exec node "$PRINCIPAL/scripts/candado-suite.mjs" medir-rama -- bash "$PRINCIPAL/scripts/medir-rama.sh" "${ARGS[@]}"
fi

huella_principal() { git -C "$PRINCIPAL" rev-parse HEAD; git -C "$PRINCIPAL" status --porcelain; git -C "$PRINCIPAL" for-each-ref refs/remotes/origin; }
ANTES="$(huella_principal)"

SUFIJO="$(date +%Y%m%d_%H%M%S)_$$"
# El árbol aparte vive FUERA del repositorio (CONTRA H2): dentro, Node, los @types
# de TypeScript y los plugins de ESLint suben hasta $PRINCIPAL/node_modules y una
# rama a la que le falta una dependencia daría verde con las de main.
APARTE=""
BASE="vt_e2e_mr_${SUFIJO}"
REGISTROS="$(mktemp -d)"
BASE_CREADA=0
ARBOL_CREADO=0

limpiar() {
  local codigo=$?
  trap - EXIT INT TERM
  cd "$PRINCIPAL" 2>/dev/null || true
  echo "▸ limpieza:"
  if [ "$BASE_CREADA" = 1 ]; then
    if "${BASICO[@]}" node "$PRINCIPAL/scripts/medir-rama-base.mjs" borrar "$BASE"; then
      echo "  ✓ base $BASE borrada"
    else
      echo "  ✗ NO se pudo borrar la base $BASE: bórrala a mano (DROP DATABASE $BASE WITH (FORCE))" >&2
      codigo=1
    fi
  else
    echo "  · no se creó base"
  fi
  if [ "$ARBOL_CREADO" = 1 ] && [ -n "$APARTE" ]; then
    git -C "$PRINCIPAL" worktree remove --force "$APARTE" >/dev/null 2>&1 || true
    rm -rf "$APARTE" 2>/dev/null || true
    git -C "$PRINCIPAL" worktree prune >/dev/null 2>&1 || true
    if [ -e "$APARTE" ]; then echo "  ✗ el árbol $APARTE sigue en disco" >&2; codigo=1; else echo "  ✓ árbol aparte retirado"; fi
  else
    echo "  · no se creó árbol"
  fi
  rm -rf "$REGISTROS"
  if [ "$(huella_principal)" = "$ANTES" ]; then
    echo "  ✓ árbol principal y refs de origin idénticos a antes de medir"
  else
    echo "  ✗ el árbol principal o las refs de origin cambiaron durante la medición (¿otra sesión?): revísalo" >&2
    codigo=1
  fi
  exit "$codigo"
}
trap limpiar EXIT
trap 'exit 130' INT TERM

en_el_aparte() {
  local aqui
  aqui="$(git rev-parse --show-toplevel)"
  if [ "$(cd "$aqui" && pwd -P)" != "$(cd "$APARTE" && pwd -P)" ] || [ "$(cd "$aqui" && pwd -P)" = "$(cd "$PRINCIPAL" && pwd -P)" ]; then
    echo "✗ NO estoy en el árbol aparte (estoy en $aqui). Me niego a seguir." >&2
    exit 4
  fi
}

echo "════ medir-rama: $RAMA ($(git rev-parse --short "$RAMA")) ════"

# 1. Entorno antes que pruebas (LEARN-050). Con NO LISTO no se crea nada.
echo "▸ preflight --e2e"
if ! node "$PRINCIPAL/scripts/preflight-entorno.mjs" --e2e; then
  echo "✗ entorno NO LISTO: arregla lo que dice el preflight (¿Docker apagado? ¿puerto 3100 ocupado?) y vuelve a lanzar." >&2
  exit 3
fi

# 2. Árbol aparte en la punta de la rama, sin fusionar, en una carpeta nueva y vacía.
ARBOL_CREADO=1
APARTE="$(mktemp -d "${TMPDIR:-/tmp}/vt-medir-${SUFIJO//_/-}-XXXXXX")"
case "$APARTE" in "$PRINCIPAL"/*) echo "✗ el árbol aparte cayó dentro del repositorio ($APARTE); pon TMPDIR fuera." >&2; exit 3 ;; esac
git worktree add --quiet --detach "$APARTE" "$RAMA"
cd "$APARTE"
en_el_aparte
echo "▸ árbol aparte: $APARTE ($(git rev-parse --short HEAD))"

# Entorno limpio: sólo lo imprescindible para encontrar node/pnpm/docker. También
# para el ayudante de la base (CONTRA H6): PGHOST_APP, PSQL_BIN, VT_PG_CONTENEDOR,
# SUPERUSUARIO o VT_E2E_PG_PORT de la shell de quien lanza no deciden a qué base se va.
BASICO=(env -i "PATH=$PATH" "HOME=$HOME" "LANG=${LANG:-C.UTF-8}")
LIMPIO=(env -i "PATH=$PATH" "HOME=$HOME" "TERM=${TERM:-dumb}" "LANG=${LANG:-C.UTF-8}")
for v in PNPM_HOME XDG_CACHE_HOME XDG_DATA_HOME PLAYWRIGHT_BROWSERS_PATH; do
  [ -z "${!v:-}" ] || LIMPIO+=("$v=${!v}")
done

# 3. Dependencias.
echo "▸ pnpm install --frozen-lockfile"
en_el_aparte
"${LIMPIO[@]}" pnpm install --frozen-lockfile --prefer-offline >"$REGISTROS/install.log" 2>&1 \
  || { tail -15 "$REGISTROS/install.log" >&2; echo "✗ la instalación falló" >&2; exit 5; }

# 4. Base desechable desde las migraciones de la rama.
if [ "$SIN_API" = 0 ] || [ -n "$SPEC" ]; then
  echo "▸ base $BASE desde db/migrations de la rama"
  BASE_CREADA=1
  "${BASICO[@]}" node "$PRINCIPAL/scripts/medir-rama-base.mjs" crear "$APARTE" "$BASE" || { echo "✗ la base no se pudo construir: la rama no migra sobre una base vacía" >&2; exit 5; }
  # Sin sustitución de proceso: si `entorno` falla, set -e lo ve (CONTRA H7).
  VARS_TXT="$("${BASICO[@]}" node "$PRINCIPAL/scripts/medir-rama-base.mjs" entorno "$BASE")"
  mapfile -t VARS_BASE <<<"$VARS_TXT"
  [ "${#VARS_BASE[@]}" -ge 2 ] || { echo "✗ el ayudante no devolvió las variables de la base" >&2; exit 5; }
fi

# 5 y 6. Mediciones, de una en una. Un rojo no detiene las siguientes: se cuentan.
FALLOS=0
RESUMEN=()
source "$PRINCIPAL/scripts/medir-rama-medir.sh"

medir "tipos (turbo typecheck)" 'Tasks:' 'Tasks: +[1-9][0-9]* successful, [1-9][0-9]* total' "${LIMPIO[@]}" pnpm run typecheck
medir "lint (turbo lint)" 'Tasks:' 'Tasks: +[1-9][0-9]* successful, [1-9][0-9]* total' "${LIMPIO[@]}" pnpm run lint
if [ "$SIN_WEB" = 0 ]; then
  medir "tests · web" '^ *(Test Files|Tests) ' '^ *Tests +[1-9][0-9]* passed' "${LIMPIO[@]}" NODE_ENV=test pnpm --dir apps/web exec vitest run
fi
if [ "$SIN_API" = 0 ]; then
  medir "tests · api contra $BASE" '^ *(Test Files|Tests) ' '^ *Tests +[1-9][0-9]* passed' "${LIMPIO[@]}" NODE_ENV=test "${VARS_BASE[@]}" pnpm --dir apps/api exec vitest run
fi
if [ -n "$SPEC" ]; then
  SPEC_WEB="${SPEC#apps/web/}"
  if [ ! -f "$APARTE/apps/web/$SPEC_WEB" ]; then
    echo "  ✗ el spec $SPEC no está en la rama"; RESUMEN+=("✗ spec $SPEC: no existe en la rama"); FALLOS=$((FALLOS + 1))
  elif ! "${LIMPIO[@]}" bash -c 'cd "$1" && node -e "require(\"fs\").accessSync(require(\"@playwright/test\").chromium.executablePath())"' _ "$APARTE/apps/web" 2>/dev/null; then
    echo "  ✗ Playwright no tiene chromium instalado: pnpm --dir apps/web exec playwright install chromium"
    RESUMEN+=("✗ spec $SPEC: falta chromium de Playwright"); FALLOS=$((FALLOS + 1))
  else
    medir "spec $SPEC_WEB (CI=1)" '^ *[0-9]+ (passed|failed|flaky|skipped)' '^ *[1-9][0-9]* passed' \
      "${LIMPIO[@]}" CI=1 "${VARS_BASE[@]}" bash -c 'cd "$1/apps/web" && exec node node_modules/@playwright/test/cli.js test "$2"' _ "$APARTE" "$SPEC_WEB"
  fi
fi

echo
echo "════ medir-rama: $RAMA — $([ "$FALLOS" = 0 ] && echo "todo en verde" || echo "$FALLOS en rojo") ════"
printf '  %s\n' "${RESUMEN[@]}"
cat <<'NO_MEDIDO'
  NO MEDIDO por este guion (siempre):
    · la migración con filas reales: ensayo sobre copia fiel de producción (RUNBOOK_MIGRACIONES_PRODUCCION.md);
    · las suites SQL de db/tests/ y `pnpm gate`;
    · `pnpm e2e` entera (aquí, como mucho, un spec);
    · el CONTRA del agente qa.
NO_MEDIDO
[ "$FALLOS" = 0 ] || exit 1
