#!/usr/bin/env bash
#
# PostgreSQL local para VinculaTerritorio — ADR-042, ADR-043.
#
# Levanta un clúster propio del proyecto, aparte del PostgreSQL que ya tengas en el
# 5432. Es deliberado: así el proyecto no depende de una instalación que no controla
# ni pelea por el puerto, y borrarlo entero no se lleva nada más por delante.
#
#   ./scripts/db-local.sh up       init + start + migrate + seed (idempotente)
#   ./scripts/db-local.sh start | stop | status
#   ./scripts/db-local.sh migrate | seed
#   ./scripts/db-local.sh psql     abre una sesión como vt_migrator
#   ./scripts/db-local.sh reset    BORRA el clúster y lo vuelve a crear
#
# Autenticación: `trust` y escucha SÓLO en 127.0.0.1. Es un clúster de desarrollo con
# datos sintéticos en un puerto no estándar; no lleva contraseña a propósito, para
# que no haya una credencial que perder ni que versionar por error. No uses este
# script para nada que no sea tu máquina.
set -euo pipefail

PUERTO="${VT_PG_PORT:-55432}"
DATOS="${VT_PG_DATA:-$HOME/.vinculaterritorio/pgdata}"
SOCKET="${VT_PG_SOCKET:-/tmp/vtpg}"
BASE="vt_dev"
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOG="$(dirname "$DATOS")/postgres.log"

export PGHOST=127.0.0.1
export PGPORT="$PUERTO"

# La cadena que va en apps/api/.env
export VT_DATABASE_URL="postgresql://vt_app@127.0.0.1:${PUERTO}/${BASE}"

info() { printf '\033[1m%s\033[0m\n' "$*"; }

corriendo() { pg_ctl -D "$DATOS" status > /dev/null 2>&1; }

cmd_init() {
  if [ -d "$DATOS" ]; then info "El clúster ya existe en $DATOS"; return 0; fi
  info "Creando clúster en $DATOS"
  mkdir -p "$(dirname "$DATOS")" "$SOCKET"
  initdb -D "$DATOS" -U postgres --auth=trust -E UTF8 > /dev/null
}

cmd_start() {
  mkdir -p "$SOCKET"
  if corriendo; then info "Ya estaba corriendo en el puerto $PUERTO"; return 0; fi
  info "Arrancando PostgreSQL en 127.0.0.1:$PUERTO"
  pg_ctl -D "$DATOS" -l "$LOG" -w \
    -o "-p $PUERTO -k $SOCKET -c listen_addresses=127.0.0.1" start > /dev/null
}

cmd_stop() {
  if ! corriendo; then info "No estaba corriendo"; return 0; fi
  pg_ctl -D "$DATOS" -m fast stop > /dev/null
  info "Detenido"
}

cmd_roles() {
  # `vt_app_runtime` se precrea aquí para que vt_migrator NO necesite CREATEROLE
  # (#25): un migrador con CREATEROLE puede fabricarse roles a medida, y el
  # dueño del esquema no reparte poder. La 0003 —sellada— tolera el rol ya
  # creado: su CREATE ROLE va en `DO $$ IF NOT EXISTS`, medido. En producción
  # los roles los crea quien administre la base, no una migración.
  psql -U postgres -d postgres -tAc \
    "SELECT 1 FROM pg_roles WHERE rolname='vt_app_runtime'" | grep -q 1 || \
    psql -U postgres -d postgres -qc "CREATE ROLE vt_app_runtime NOLOGIN NOBYPASSRLS"

  psql -U postgres -d postgres -tAc \
    "SELECT 1 FROM pg_roles WHERE rolname='vt_migrator'" | grep -q 1 || \
    psql -U postgres -d postgres -qc "CREATE ROLE vt_migrator LOGIN"
  # Converge un entorno viejo: el rol pudo nacer con CREATEROLE. Esto es un
  # comando de puesta a punto, así que arregla; la puerta, en cambio, MIDE.
  psql -U postgres -d postgres -qc "ALTER ROLE vt_migrator NOCREATEROLE"

  psql -U postgres -d postgres -tAc \
    "SELECT 1 FROM pg_database WHERE datname='$BASE'" | grep -q 1 || \
    psql -U postgres -d postgres -qc "CREATE DATABASE $BASE OWNER vt_migrator"
}

cmd_migrate() {
  cmd_roles
  info "Aplicando migraciones"
  # Descartado el `bash db/migrate.sh` que traia el remoto. Ese guion aborta con
  # RAISE EXCEPTION 'Existing database without migration receipts' en cualquier
  # clúster ya sembrado —el caso normal aquí, porque este script es idempotente y
  # se vuelve a correr sobre el mismo ~/.vinculaterritorio/pgdata— y ademas hashea
  # los .sql con sha256sum del disco, que con core.autocrlf=true no coincide entre
  # Windows y Linux. Lo mide: bash db/migrate.sh contra una base con person y sin
  # vt_schema_migration. Este bucle aplica los 41 archivos y no inventa historia.
  for archivo in "$REPO"/db/migrations/*.sql; do
    printf '  %-38s ' "$(basename "$archivo")"
    if psql -U vt_migrator -d "$BASE" -v ON_ERROR_STOP=1 -q -f "$archivo" > /tmp/vt-migrate.log 2>&1; then
      echo "ok"
    else
      echo "FALLÓ"; sed 's/^/    /' /tmp/vt-migrate.log; exit 1
    fi
  done

  # vt_app_runtime es NOLOGIN por diseño (ADR-043): nadie se conecta como él. El rol
  # de login es miembro suyo y el pool hace SET ROLE al abrir cada conexión.
  psql -U postgres -d postgres -tAc "SELECT 1 FROM pg_roles WHERE rolname='vt_app'" | grep -q 1 || \
    psql -U postgres -d postgres -qc "CREATE ROLE vt_app LOGIN"
  psql -U postgres -d postgres -qc "GRANT vt_app_runtime TO vt_app"
  psql -U postgres -d "$BASE" -qc "GRANT CONNECT ON DATABASE $BASE TO vt_app"
}

cmd_seed() {
  # db/seed-dev.sql, NO db/seeds/dev.sql. Eran dos seeds distintos y este guion
  # usaba el equivocado: el de db/seeds/ no tiene las identidades …031/032/033
  # que usan las pruebas, asi que quien montaba su entorno con el comando
  # documentado se encontraba la suite del API entera en rojo por una razon que
  # no tiene nada que ver con el codigo. El fork esta borrado.
  info "Sembrando datos de desarrollo (sintéticos)"
  psql -U vt_migrator -d "$BASE" -v ON_ERROR_STOP=1 -q -f "$REPO/db/seed-dev.sql"

  # Y el catálogo de indicadores, que vive aparte y nadie aplicaba. Sin él,
  # `db/tests/m10-ambito-y-firma.sql` es vacua de cabo a rabo: sus INSERT son
  # `INSERT ... SELECT ... FROM indicator_definition WHERE code = 'M-01'` y sin
  # definiciones eso es `INSERT 0 0`. Ni un bloque «DEBE FALLAR» era rechazado
  # —no había fila que rechazar— y el lado que debe pasar tampoco insertaba nada.
  # La puerta de la etapa 7 ya lo aplica; este guion es el otro camino al mismo
  # entorno y tenía que decir lo mismo.
  #
  # Las trece entran como PROPUESTAS y ninguna firmada: firmar es un acto de una
  # persona con nombre y fecha, y la migración 0015 lo exige por CHECK.
  info "Sembrando el catálogo de indicadores (propuestas, ninguna firmada)"
  psql -U vt_migrator -d "$BASE" -v ON_ERROR_STOP=1 -q -f "$REPO/db/seeds/indicadores-propuestos.sql"
}

cmd_status() {
  if corriendo; then
    info "PostgreSQL $(psql -U postgres -d postgres -tAc "SELECT split_part(version(),' ',2)") en 127.0.0.1:$PUERTO"
    echo "  DATABASE_URL=$VT_DATABASE_URL"
    psql -U vt_migrator -d "$BASE" -tAc \
      "SELECT '  tablas: ' || count(*) FROM pg_tables WHERE schemaname='public'" 2>/dev/null || true
    # El remoto cambio esta consulta a: FROM session WHERE expires_at > now().
    # Se descarta. La aplicacion acuna en vt_session (apps/api/src/auth/session.store.ts:268)
    # y la 0004 es la que la crea, con revoked_at. La tabla session de la 0008 sigue
    # existiendo pero nadie escribe en ella: contar ahi daria 0 SIEMPRE y el
    # 2>/dev/null || true se traga el error. Seria un cero que miente, no un fallo.
    psql -U vt_migrator -d "$BASE" -tAc \
      "SELECT '  sesiones vigentes: ' || count(*) FROM vt_session WHERE revoked_at IS NULL" 2>/dev/null || true
  else
    info "Detenido. Arranca con: ./scripts/db-local.sh start"
  fi
}

cmd_psql() { psql -U vt_migrator -d "$BASE"; }

cmd_reset() {
  info "Borrando el clúster completo"
  corriendo && pg_ctl -D "$DATOS" -m immediate stop > /dev/null || true
  rm -rf "$DATOS"
  cmd_up
}

cmd_up() {
  cmd_init; cmd_start; cmd_migrate; cmd_seed; cmd_status
  echo
  info "Pon esto en apps/api/.env:"
  echo "  DATABASE_URL=$VT_DATABASE_URL"
}

case "${1:-up}" in
  up) cmd_up ;;
  init) cmd_init ;;
  start) cmd_start ;;
  stop) cmd_stop ;;
  status) cmd_status ;;
  migrate) cmd_migrate ;;
  seed) cmd_seed ;;
  psql) cmd_psql ;;
  reset) cmd_reset ;;
  *) echo "Uso: $0 {up|init|start|stop|status|migrate|seed|psql|reset}"; exit 2 ;;
esac
