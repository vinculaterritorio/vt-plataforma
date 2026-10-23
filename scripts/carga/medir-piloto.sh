#!/usr/bin/env bash
#
# Medición de carga del piloto del canal territorial (#462, #463, #465).
#
#   bash scripts/carga/medir-piloto.sh
#
# Decisión del dueño (23-10-2026): «stack local con corpus sembrado del piloto».
# Qué hace, en orden, y deja todo como estaba al terminar (también con error):
#
#   1. base desechable `vt_e2e_mr_carga_<único>` desde db/migrations, con la
#      siembra de la puerta (scripts/medir-rama-base.mjs);
#   2. el corpus del piloto (scripts/carga/corpus-piloto.sql): 21 territoriales,
#      240 necesidades, 60 desafíos;
#   3. un API propio en VT_CARGA_API_PORT (3201) contra esa base, con el límite
#      de peticiones DEL PRODUCTO (no el de las suites);
#   4. dos sesiones: quien lee y valida (María, UNACH) y quien escribe
#      (Rodrigo, Agrícola Las Vegas);
#   5. scripts/medir-latencias.mjs con la carga del piloto: 21 concurrentes,
#      una por comuna, 105 peticiones por clase.
#
#   VT_CARGA_MODO=capacidad (#468): 5× el pico del piloto, 105 concurrentes y 525
#   peticiones por clase, con las lecturas repartidas entre 22 identidades (UNACH
#   y los 21 gestores del corpus): el límite es por identidad, y con una sola la
#   prueba mediría el limitador en vez del servidor.
#
# No toca `vt`, `vt_dev` ni producción. Sale con lo que salga la medición.
set -euo pipefail

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$RAIZ"

BASE="vt_e2e_mr_carga_$(date +%Y%m%d_%H%M%S)_$$"
PUERTO="${VT_CARGA_API_PORT:-3201}"
MODO="${VT_CARGA_MODO:-piloto}"
if [ "$MODO" = "capacidad" ]; then
  CONCURRENCIA="${VT_CARGA_CONCURRENCIA:-105}"
  PETICIONES="${VT_CARGA_N:-525}"
else
  CONCURRENCIA="${VT_CARGA_CONCURRENCIA:-21}"
  PETICIONES="${VT_CARGA_N:-105}"
fi
REGISTRO="$(mktemp -t vt-carga-api.XXXXXX.log)"
API_PID=""

MARIA="00000000-0000-4000-8000-000000000031"
UNACH="00000000-0000-4000-8000-000000000001"
RODRIGO="00000000-0000-4000-8000-000000000032"
AGRICOLA="00000000-0000-4000-8000-000000000004"

limpiar() {
  [ -n "$API_PID" ] && kill "$API_PID" 2>/dev/null || true
  node scripts/medir-rama-base.mjs borrar "$BASE" >/dev/null 2>&1 || true
  echo "▸ limpieza: API detenido y base $BASE borrada (registro del API: $REGISTRO)"
}
trap limpiar EXIT

if curl -s -o /dev/null "http://localhost:${PUERTO}/api/v1/health"; then
  echo "✗ el puerto ${PUERTO} ya está ocupado: cambia VT_CARGA_API_PORT." >&2
  exit 1
fi

echo "▸ base $BASE desde db/migrations"
node scripts/medir-rama-base.mjs crear "$RAIZ" "$BASE" | tail -1

echo "▸ corpus del piloto"
docker exec -i vt_postgres psql -U postgres -d "$BASE" -v ON_ERROR_STOP=1 -q -At < scripts/carga/corpus-piloto.sql

ENTORNO="$(node scripts/medir-rama-base.mjs entorno "$BASE" | grep -E '^(DATABASE_URL|DATABASE_MIGRATION_URL|DATABASE_RUNTIME_ROLE|PGSSLMODE)=')"

echo "▸ API en :${PUERTO} contra $BASE (límite de peticiones del producto)"
(
  cd apps/api
  env -u VT_LIMITE_PETICIONES_POR_MINUTO -u VT_LIMITE_AUTH_POR_MINUTO $ENTORNO \
    PORT="$PUERTO" NODE_ENV=development VT_OIDC_MOCK=1 VT_OIDC_MOCK_PORT=9290 \
    AUTH0_DOMAIN=http://localhost:9290 APP_BASE_URL=http://localhost:3200 \
    AUTH0_CLIENT_ID=vt-local-dev AUTH0_CLIENT_SECRET=vt-local-dev-secret \
    OIDC_REDIRECT_URI="http://localhost:${PUERTO}/api/v1/auth/callback" AI_PROVIDER=mock \
    pnpm exec tsx src/main.ts >"$REGISTRO" 2>&1
) &
API_PID=$!
for _ in $(seq 1 60); do
  curl -s -o /dev/null -w '%{http_code}' "http://localhost:${PUERTO}/api/v1/health" 2>/dev/null | grep -q 200 && break
  sleep 2
done
curl -s "http://localhost:${PUERTO}/api/v1/health" | grep -q '"estado":"ok"' || { echo "✗ el API no arrancó: $REGISTRO" >&2; exit 1; }

echo "▸ sesiones"
acunar() { (cd apps/api && env $ENTORNO pnpm exec tsx src/tools/acunar-sesion.cli.ts "$@" 2>/dev/null); }
SID_LECTURA="$(acunar "$MARIA" "$UNACH")"
SID_ESCRITURA="$(acunar "$RODRIGO" "$AGRICOLA")"
SIDS=""
if [ "$MODO" = "capacidad" ]; then
  SIDS="$SID_LECTURA"
  while IFS='|' read -r identidad organizacion; do
    SIDS="${SIDS},$(acunar "$identidad" "$organizacion")"
  done < <(docker exec vt_postgres psql -U postgres -d "$BASE" -At -c \
    "SELECT m.vt_identity_id, m.organization_id FROM membership m JOIN organization o ON o.id = m.organization_id WHERE o.legal_name LIKE 'Territorial de carga — %' ORDER BY o.legal_name")
  echo "  $(echo "$SIDS" | tr ',' '\n' | grep -c .) sesiones de lectura"
fi

echo "▸ medición ($MODO): ${PETICIONES} peticiones por clase, ${CONCURRENCIA} concurrentes"
VT_MEDIR_SIDS="$SIDS" VT_MEDIR_BASE="http://localhost:${PUERTO}" VT_MEDIR_SID="$SID_LECTURA" VT_MEDIR_SID_ESCRITURA="$SID_ESCRITURA" \
  VT_MEDIR_N="$PETICIONES" VT_MEDIR_CONCURRENCIA="$CONCURRENCIA" \
  node scripts/medir-latencias.mjs --escribir-de-verdad
