#!/usr/bin/env bash
#
# LA PUERTA LOCAL — lo que antes hacía GitHub Actions y ahora hace tu máquina.
#
#   pnpm verify           la puerta entera, antes de empujar o de dar algo por hecho
#   pnpm verify:quick     lo rápido, mientras se trabaja
#   pnpm verify --e2e     además, sondas contra un entorno ya levantado
#   pnpm verify --seguir  no se detiene en el primer fallo; los enseña todos
#
# ─────────────────────────────────────────────────────── POR QUÉ ESTE ARCHIVO
#
# El 15-09-2026 se retiraron los cinco workflows de `.github/workflows/`. No
# porque sobraran: porque la cuota mensual de Actions se agotó y cada push
# generaba cargo. GitHub queda como repositorio —ramas, commits, PR, issues— y
# TODO lo que comprobaban esos workflows se comprueba aquí.
#
# Lo que este guion hereda de cada workflow retirado:
#
#   contrast.yml                 → paso «contraste AA»
#   sast.yml                     → pasos «lint», «auditoría de dependencias» y los dos de tipos
#   swagger-validate.yml         → paso «contrato OpenAPI»
#   verificacion-autoritativa.sh → NO está aquí: es su propio guion y necesita Docker.
#                                  `pnpm gate` lo ejecuta. Este archivo lo recuerda al final.
#   vigilancia-produccion.yml    → `pnpm vigilar`, que se ejecuta a mano.
#
# ──────────────────────────────────────────────────── LO QUE ESTO NO COMPRUEBA
#
# Sigue sin comprobar —y conviene saberlo antes de fiarse— las diez suites SQL
# de `db/tests`, que las migraciones apliquen sobre una base VACÍA, y las pruebas
# de navegador. Eso es `pnpm gate` (Docker) y `pnpm e2e` (Docker + Playwright).
# Un «todo pasa» de aquí no es un «todo pasa» de la puerta autoritativa, y este
# guion lo dice en voz alta al terminar en vez de dejar que se confunda.
set -uo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO"

# ───────────────────────────────────────────────────────────────────── opciones
RAPIDO=0
E2E=0
# Por defecto se DETIENE en el primer fallo: una puerta que sigue adelante
# invita a leer sólo la última línea. `--seguir` recupera el comportamiento
# anterior, que es el útil cuando ya sabes que hay varias cosas rotas.
SEGUIR=0
for arg in "$@"; do
  case "$arg" in
    --rapido|--quick) RAPIDO=1 ;;
    --e2e)            E2E=1 ;;
    --seguir)         SEGUIR=1 ;;
    *) echo "Opción desconocida: $arg" >&2; exit 2 ;;
  esac
done

fallos=0
paso() {
  local nombre="$1"; shift
  printf '▸ %-34s ' "$nombre"
  if salida=$("$@" 2>&1); then
    echo "ok"
    # Cuántas pruebas corrieron, también en verde (#233, #238): un «ok» de una
    # colección vacía es indistinguible de uno de 1470 pruebas.
    printf '%s\n' "$salida" | sed 's/\x1b\[[0-9;]*m//g' \
      | grep -E '(Test Files|Tests)[[:space:]]+[0-9]+ (passed|failed)|ℹ (tests|pass|fail) [0-9]' \
      | sed 's/^[[:space:]]*/    │ /' || true
  else
    echo "FALLÓ"
    echo "$salida" | tail -15 | sed 's/^/    /'
    fallos=$((fallos + 1))
    if [ "$SEGUIR" -eq 0 ]; then
      echo
      echo "════ Detenido en «${nombre}». Arréglalo y vuelve a correr. ════"
      echo "     («pnpm verify --seguir» si prefieres ver todos los fallos de una vez)"
      exit 1
    fi
  fi
}

# ¿Hay base? Los tests de la API y la puerta autoritativa la necesitan. Se
# comprueba ANTES para poder decir por qué falla, en vez de soltar cien líneas
# de ECONNREFUSED.
hay_base() {
  node -e '
    const net = require("net");
    const s = net.connect(55432, "127.0.0.1");
    s.setTimeout(1500);
    s.on("connect", () => { s.destroy(); process.exit(0); });
    s.on("error", () => process.exit(1));
    s.on("timeout", () => { s.destroy(); process.exit(1); });
  ' 2>/dev/null
}

if [ "$RAPIDO" -eq 1 ]; then
  echo "════ Verificación rápida ════"
else
  echo "════ Verificación completa (la puerta local) ════"
fi
echo

# ─────────────────────────────────────────────── 1. lo estático, siempre rápido
#
# `turbo run` y no `pnpm --dir X`: turbo cachea por contenido, así que repetir
# esto sin tocar nada tarda menos de un segundo. Es el caché que el proyecto ya
# tenía y que en Actions se pagaba a minuto.
paso "estado de sesión vigente" node scripts/check-session-state.mjs

# #381: el LEDGER sólo se añade y las decisiones del dueño no desaparecen. El
# 13-10 la mezcla de #354 borró L-206 a L-213 y D-13.1 a D-13.8 sin que nada lo
# parara. Compara dos ficheros contra la base común con origin/main: barato, va
# en la rápida. Sale 2 si no hay origin/main, y eso es NO MEDIDO, no verde.
printf '▸ %-34s ' "LEDGER sólo se añade"
salida=$(node scripts/check-ledger-solo-anade.mjs 2>&1)
case $? in
  0) echo "ok"; printf '%s\n' "$salida" | tail -1 | sed 's/^[✓✗] /    │ /' ;;
  2) echo "NO MEDIDO"; printf '%s\n' "$salida" | sed 's/^/    /'; fallos=$((fallos + 1)) ;;
  *) echo "FALLÓ"; printf '%s\n' "$salida" | tail -15 | sed 's/^/    /'; fallos=$((fallos + 1)) ;;
esac
if [ "$fallos" -gt 0 ] && [ "$SEGUIR" -eq 0 ]; then
  echo
  echo "════ Detenido en «LEDGER sólo se añade». Arréglalo y vuelve a correr. ════"
  exit 1
fi
paso "lint (api·web·ui)"      pnpm run lint
paso "tipos (api·web)"        pnpm run typecheck
paso "fronteras (ADR-001)"    node scripts/check-boundaries.mjs
paso "un solo .env"           node scripts/check-env-unico.mjs
# Orden del dueño del 01-10-2026 (#297): «no se usa mock, se espera realidad».
# Un dato fijo o simulado que el producto pueda servir fuera de las pruebas
# tiene que estar declarado, con su decisión, en caminos-simulados.registro.json;
# uno nuevo —o una guarda que desaparece— pone esto en rojo. Es lectura estática,
# sin base y de menos de un segundo: va en la rápida. Inventario y lo que no
# puede ver: docs/architecture/DATOS-SIMULADOS.md.
paso "caminos simulados"      node scripts/check-caminos-simulados.mjs
paso "contraste AA"           node scripts/check-contrast.mjs packages/ui/src/styles/tokens.css
# Un var() que apunta a un token inexistente es CSS valido: cae a su reserva y
# solo se nota en el otro tema. `check-contrast` no puede verlo porque mide
# tokens.css, no las hojas de los componentes. Ver la cabecera del script.
paso "tokens existen"         node scripts/check-tokens-existen.mjs
# La memoria de aprendizaje tenía su validador (pnpm check:learning) y ninguna
# puerta lo corría: el 24-09-2026 llevaba roja desde el 23-09 sin que nada lo
# dijera (S-011 criterio 9). Es barato y no pide base: va en la rápida.
paso "memoria de aprendizaje"   node scripts/check-agent-learning.mjs
paso "pruebas de los guiones"   node --test "scripts/pruebas/**/*.test.mjs"

# ─────────────────────────────────────────────────── 2. pruebas que no piden base
paso "tests · web"            pnpm --dir apps/web test
paso "tests · ui"             pnpm --dir packages/ui test

if [ "$RAPIDO" -eq 1 ]; then
  echo
  echo "════ Rápida: $( [ "$fallos" -eq 0 ] && echo 'todo pasa' || echo "$fallos fallo(s)" ) ════"
  echo "     No se han corrido: auditoría de dependencias, tests de la API, builds,"
  echo "     contrato OpenAPI, suites SQL ni navegador. Eso es «pnpm verify»."
  exit "$fallos"
fi

# ───────────────────────────────────────────────────────── 3. el resto de la puerta
paso "contrato OpenAPI"       pnpm dlx @apidevtools/swagger-cli validate specs/001-vs01/contracts/openapi.yaml

# Heredado de sast.yml. Se queda en `high` como allí: bajarlo a `moderate`
# convierte la puerta en ruido y enseña a saltársela.
paso "auditoría dependencias" node scripts/auditoria-dependencias.mjs

if hay_base; then
  paso "tests · api"          pnpm --dir apps/api test
else
  echo "▸ tests · api                        NO MEDIDO"
  echo "    PostgreSQL no responde en 127.0.0.1:55432."
  echo "    Levanta la base y vuelve:  docker compose up -d postgres"
  echo "    No se marca en verde lo que no se ha ejecutado."
  fallos=$((fallos + 1))
  [ "$SEGUIR" -eq 0 ] && { echo; echo "════ Detenido: sin base no hay puerta. ════"; exit 1; }
fi

# El build del front es el único paso que caza una página a la que le falta su
# hoja de estilos: `tsc --noEmit` la da por buena y la página responde 500.
paso "build · api"            pnpm --dir apps/api build
paso "build · web"            pnpm --dir apps/web build

if [ "$E2E" -eq 1 ]; then
  echo
  echo "════ Sondas (requieren pnpm dev en otra terminal) ════"
  paso "barrido de rutas"     node scripts/probe-rutas.mjs
  paso "acceso por rol"       node scripts/probe-acceso.mjs
fi

echo
if [ "$fallos" -eq 0 ]; then
  echo "════ La puerta local pasa ════"
  echo "     Falta, y no es lo mismo: las suites SQL y que las migraciones"
  echo "     apliquen sobre una base vacía  →  pnpm gate    (necesita Docker)"
  echo "     Las pantallas abiertas de verdad                →  pnpm e2e     (necesita Docker)"
else
  echo "════ $fallos comprobación(es) fallida(s) ════"
fi
exit "$fallos"
