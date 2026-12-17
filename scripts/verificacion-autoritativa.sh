#!/usr/bin/env bash
#
# Verificación autoritativa — la etapa 7.
#
# Lo que separa esto de `pnpm verify` no es la lista de comprobaciones: es DÓNDE
# corre. Todo lo que este proyecto declara medido se midió en una máquina con la
# base ya creada, las dependencias ya instaladas y el esquema arrastrando lo que
# dejaron corridas anteriores. Eso no prueba que el producto se levante: prueba
# que se levanta AHÍ.
#
# Aquí el esquema se construye desde cero cada vez. La primera vez que se ejecutó
# encontró cuatro cosas que nadie sabía, y ninguna se veía leyendo:
#
#   · el esquema desde cero tiene 57 tablas y 2 vistas; el documento de estado
#     decía «58 tablas», que no es ninguno de los dos números;
#   · sembrar los tenants de prueba encima de los datos de desarrollo revienta
#     por clave única, así que no pueden compartir base;
#   · el modo que documenta el README para la suite cross-tenant —conectarse como
#     vt_migrator— no funciona: `need` lleva FORCE ROW LEVEL SECURITY y RLS
#     aplica también al dueño. Y esa suite es, por la regla 5 del propio README,
#     condición de merge;
#   · las nueve suites de módulo no usan los tenants de prueba sino los datos de
#     desarrollo, así que tampoco corren donde corre cross-tenant.
#
#   scripts/verificacion-autoritativa.sh
#
# Se parametriza por entorno para que el mismo archivo sirva en GitHub Actions y
# en una máquina con Docker, que es la única forma de que lo que corre en CI sea
# lo que se pudo probar antes de subirlo:
#
#   PSQL_BIN     cómo invocar psql. En CI: "psql -h localhost -p 5432".
#                Con Docker no hace falta ponerla: si no hay psql en el PATH
#                se resuelve sola contra el contenedor `postgres` de compose.
#   BASE         prefijo de las bases que se crean y se destruyen (por defecto vt_ci)
#   PGPORT_APP   puerto por el que la aplicación alcanza la base (5432 en CI)
#   SALTAR_APP   =1 comprueba sólo la base, para iterar deprisa
#
# Todo el SQL se pasa por `-f -`, es decir por la entrada estándar, y no por `-f
# archivo`: con `docker exec` el archivo no existe dentro del contenedor, y esa
# diferencia convertiría el guion en dos guiones que se desincronizarían.
set -uo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO"

# ───────────────────────────── Cómo se alcanza PostgreSQL en ESTA máquina (#155)
#
# El valor por defecto era `psql -h localhost -p 5432`, que asume un cliente de
# PostgreSQL instalado en el host. En la máquina del dueño no lo hay —la base
# vive solo dentro de Docker, que es como la deja `docker-setup.ps1` y como
# CLAUDE.md dice que se trabaja—, así que la puerta moría con
# `psql: command not found` repetido catorce veces: catorce rojos con pinta de
# defecto del producto que en realidad eran un binario ausente. Y no se había
# notado nunca porque hasta el 16-09-2026 `pnpm gate` ni siquiera arrancaba en
# Windows (#146).
#
# Ahora se resuelve en este orden, y se dice cuál salió:
#   1. PSQL_BIN del entorno, si alguien lo puso a mano. Manda siempre.
#   2. El psql del PATH, que es el caso de CI.
#   3. El del contenedor, vía `docker compose ps -q postgres`. Se pregunta a
#      compose por el id en vez de escribir `vt_postgres` a pelo: el nombre
#      depende del proyecto y ya hay un comentario en este archivo que nombra un
#      `vt_ci_pg` que no existe.
#   4. Ninguno: se para diciendo qué falta, en vez de fallar catorce veces.
#
# Todo el SQL se pasa por `-f -` justamente para que el caso 3 funcione: con
# `docker exec` el archivo no existe dentro del contenedor.
MODO_PSQL="entorno"
if [ -z "${PSQL_BIN:-}" ]; then
  if command -v psql >/dev/null 2>&1; then
    PSQL_BIN="psql -h localhost -p 5432"
    MODO_PSQL="psql del PATH"
  else
    CONTENEDOR_PG="$(docker compose ps -q postgres 2>/dev/null | head -1)"
    if [ -n "${CONTENEDOR_PG:-}" ]; then
      PSQL_BIN="docker exec -i ${CONTENEDOR_PG} psql"
      MODO_PSQL="psql dentro del contenedor"
      # La aplicación NO entra por el contenedor: entra desde el host, por el
      # puerto publicado. Se le pregunta a compose en vez de suponer 5432, que
      # es el de dentro; fuera, docker-compose.yml publica el 55432.
      PUERTO_PUBLICADO="$(docker compose port postgres 5432 2>/dev/null | sed 's/.*://' | tr -d '[:space:]')"
      if [ -n "${PUERTO_PUBLICADO:-}" ]; then
        PGPORT_APP="${PGPORT_APP:-$PUERTO_PUBLICADO}"
      fi
    else
      echo "✗ No hay forma de hablar con PostgreSQL."
      echo
      echo "  No existe un cliente \`psql\` en el PATH y tampoco está en marcha el"
      echo "  contenedor de la base. Haz una de estas tres:"
      echo
      echo "    · docker compose up -d postgres        (lo normal aquí)"
      echo "    · instala el cliente de PostgreSQL     (lo que hace CI)"
      echo "    · PSQL_BIN='...' pnpm gate             (si sabes lo que haces)"
      echo
      echo "  Sin esto no se pueden crear las bases vt_ci_*, así que ni las"
      echo "  migraciones ni las 14 suites SQL ni la suite de la API miden nada."
      exit 2
    fi
  fi
fi
BASE="${BASE:-vt_ci}"
SUPERUSUARIO="${SUPERUSUARIO:-postgres}"
CLAVE_APP="${CLAVE_APP:-vt_password_dev}"

# Tres bases porque son tres trabajos con datos incompatibles entre sí. Se migra
# UNA y las otras dos se clonan con TEMPLATE: migrar tres veces cuesta tres veces
# y no comprueba nada nuevo.
BASE_MODULOS="${BASE}_modulos"   # migraciones + datos de desarrollo → suites m*.sql
BASE_TENANTS="${BASE}_tenants"   # migraciones a secas → cross-tenant.sql

# El número es exacto y no un mínimo, a propósito: un mínimo deja pasar una
# migración que crea una tabla de más sin que nadie lo mire. Si añades una
# migración que crea tablas, sube este número en el mismo commit.
#
# Fue 57 hasta el 05-09-2026. Subió a 58 con `ai_agent` (migración 0024,
# VT-M12-RF-003), y la puerta se puso roja hasta que alguien lo escribió aquí,
# que es exactamente para lo que sirve.
#
# 59 desde el 06-09-2026: `challenge_taxonomy` (migración 0036, VT-M03-RF-006).
# Es la tabla N a N que clasifica un desafío con el MISMO vocabulario que una
# capacidad —reutiliza `capability_taxonomy` de 0013 en vez de plantar un árbol
# paralelo—, y lleva clave foránea compuesta contra `challenge (id,
# organization_id)` para que el tenant lo imponga el motor.
#
# 60 desde el 06-09-2026: `unit` (migración 0038, VT-M01-RF-002, P0). Las
# unidades organizacionales jerárquicas llevaban en el backlog congelado desde
# el principio y no existían; la auditoría F3 lo tenía anotado como F3-07. La
# tabla trae las cinco reglas de VT-US-0013 impuestas por el motor, no por un
# servicio: FK compuesta contra `unit (id, organization_id)` para que el padre
# esté en la misma organización, profundidad calculada por trigger con CHECK
# 1..5, jerarquía inmóvil, y desactivar que nombra las hijas que lo impiden.
#
# 61 desde el 06-09-2026: `membership_substitution` (migración 0039,
# VT-M01-RF-009, P0, el último de los dieciséis). El motivo del traspaso es
# texto libre y no cabe en `audit_event.detail`, que admite sólo IDs y códigos
# a propósito; y dos claves foráneas COMPUESTAS obligan a que las dos
# membresías estén en la misma organización y con el mismo rol, que es la
# definición de «el mismo puesto» impuesta por el motor y no por un servicio.
#
# 62 desde el 06-09-2026: `idempotency_record` (migración 0041,
# VT-INT-ARCH-004, P0). Va en la base y no en memoria porque el reintento puede
# llegar a otro proceso, y porque reservar la clave tiene que ser atómico: dos
# peticiones simultáneas con la misma clave las resuelve la clave primaria, no
# un IF. Es la única tabla del repositorio con GRANT de DELETE: no es evidencia,
# es una reserva con fecha de caducidad.
#
# 63 desde el 06-09-2026: `rate_limit_counter` (migración 0042,
# VT-INT-API-002). Sin RLS y a propósito: una identidad con membresías en tres
# organizaciones tiene UN límite, no tres, y la petición se cuenta antes de
# saber en qué organización está actuando. Su `subject` guarda SIEMPRE una
# identidad y jamás una IP, ni en claro ni resumida.
#
# 64 desde el 06-09-2026: `security_incident` (migración 0043, VT-SEC-IR-001,
# P0). Sin RLS POR INQUILINO y a propósito: un incidente de seguridad es de la
# plataforma, no de un tenant —la fuga de una credencial de servicio no
# pertenece a una organización—. Desde la 0079 (#300, interina del 02-10-2026)
# sí lleva RLS forzada, por AUTORIDAD de plataforma, igual que
# `capability_taxonomy` e `indicator_definition`: la cuenta de tablas no cambia
# y `db/huella-rls.txt` pasa las tres de 0|0 a 1|1. Es la única tabla con texto libre por diseño, y no contradice
# la 0040: aquella regla existe para que la bitácora automática no arrastre
# prosa, y un campo de dominio para texto es justo lo que pedía usar en su lugar.
#
# 65 desde el 06-09-2026: `field_origin` (migración 0044, VT-M12-RF-010). Una
# fila por CAMPO y no una columna en `need`: una necesidad la escribe una
# persona y luego la IA sugiere su descripción, así que la fila es mixta y el
# requisito pregunta por el dato, no por el registro.
#
# Sigue en 65 el 07-09-2026: las migraciones 0045 y 0046 corrigen invariantes de
# la 0038 y la 0039 —una unidad activa no cuelga de una desactivada, y un puesto
# se traspasa una vez POR VEZ y no una vez en la vida— sin crear tablas nuevas.
# Un trigger, un indice parcial y una columna.
#
# 66 desde el 11-09-2026: `platform_admin_pendiente` (migración 0052, orden del
# dueño: capacidad de plataforma para varias cuentas). Sin RLS y a propósito,
# igual que `platform_admin`: se resuelve en el login, antes de cualquier
# contexto, y no pertenece a un tenant. La escribe operación con el migrador; el
# runtime solo la lee y marca el consumo.
# 67 desde el 12-09-2026: `schema_migration` (migracion 0054). Es la tabla que
# permite preguntarle a una base QUE aplico, que hasta ahora habia que deducir.
# 68 desde el 13-09-2026: `ai_suggestion` (migración 0055, S-006). Guarda lo que
# el asistente PROPUSO, que hasta entonces no se guardaba en ninguna parte: el
# contrato lo devolvía por HTTP y se olvidaba. Sin ese registro el servidor no
# podía comprobar si la persona había editado la sugerencia antes de aplicarla y
# escribía en la bitácora lo que afirmara el navegador.
# 70 desde el 18-09-2026 (eran 68): la migración 0057 añade `region` y `comuna`,
# el catálogo territorial del Estado —16 y 346, con su Código Único Territorial—.
# Son catálogo público, sin RLS, y por eso suben también en `db/huella-rls.txt`
# con 0|0. Hasta hoy las regiones vivían hardcodeadas en el frontend y las
# comunas no existían en ninguna parte, que es lo que impedía usar esto a nivel
# nacional.
# 73 desde el 21-09-2026 (eran 72): la migración 0062 añade `organization_cobertura`
# —dónde OPERA una organización, que no es dónde está—. Y las vistas pasan de 2 a 3
# con `organization_cobertura_comuna`, que expande las filas de región a sus comunas
# para que ese OR viva en un sitio y no en cada servicio. Ver `docs/adr/ADR-075`.
# 74 desde el 15-10-2026 (eran 73): la migración 0112 añade `regional_observation`,
# la relación de observación del gobierno regional (#355, interina I-29), con
# RLS forzada (`db/huella-rls.txt`).
# 83 desde Oleada B B1 (eran 79): academic_program, internship_supply,
# internship_opportunity_program e internship_opportunity_area (0129/0130).
# 84 desde Oleada B B2 (0131): student_enrollment.
# El canal territorial había dejado 79 el 22-10-2026.
# 88 desde Oleada B B3 (0133–0134): plantillas, criterios, informes y puntajes.
# 16-12-2026 · 88 → 89: migración 0137 (#477) añade internship_policy (FORCE RLS).
# 16-12-2026 · 89 → 90: migración 0138 (#478) añade internship_framework (FORCE RLS).
TABLAS_ESPERADAS="${TABLAS_ESPERADAS:-90}"
VISTAS_ESPERADAS="${VISTAS_ESPERADAS:-3}"

fallos=0
# Donde se guarda la salida COMPLETA de cada paso que falla.
#
# POR QUE EXISTE: `paso` imprime `tail -60` cuando algo se rompe, y con
# `npx turbo run test typecheck lint` eso no alcanza: turbo entrelaza la salida de
# dos paquetes, asi que las 60 ultimas lineas pueden ser todas de UNO y el fallo del
# otro queda fuera. Paso tres veces el 19-09-2026, y la ultima fue la cara: el front
# salio rojo, el detalle no estaba en el log, y hubo que reproducir la corrida entera
# --nueve minutos-- para descubrir que no se reproducia.
#
# Un control que dice QUE fallo pero no DONDE obliga a repetir el trabajo que acaba
# de hacer. Ahora la salida entera queda en un archivo y la puerta dice la ruta.
DIR_SALIDAS="${TMPDIR:-/tmp}/vt-puerta-$$"
mkdir -p "$DIR_SALIDAS"

paso() {
  local nombre="$1"; shift
  printf '▸ %-40s ' "$nombre"
  # La salida ENTERA, con el nombre del paso convertido en nombre de archivo.
  # printf y no echo: el salto de linea de echo tambien lo convierte tr, y el
  # archivo acababa en un guion suelto.
  local archivo
  archivo="$DIR_SALIDAS/$(printf "%s" "$nombre" | tr -c "[:alnum:]" "-").log"
  if salida=$("$@" 2>&1); then
    echo "ok${salida:+  · }${salida##*$'\n'}"
    # Tambien en verde: «Todo pasa» sin saber cuantas pruebas corrieron no dice
    # nada (#233; la coleccion vacia de e2e estuvo dos dias en verde). Los
    # recuentos de vitest y node:test van al log, y la salida entera al archivo.
    printf '%s\n' "$salida" > "$archivo"
    # Y cada suite SQL con su mínimo (#361): «33 suites, todas en verde» no dice
    # si cada una dio los casos que declara, y su línea sí («· mínimo declarado N»).
    printf '%s\n' "$salida" | sed 's/\x1b\[[0-9;]*m//g' \
      | grep -E '(Test Files|Tests)[[:space:]]+[0-9]+ (passed|failed)|ℹ (tests|pass|fail) [0-9]|· mínimo declarado [0-9]' \
      | sed 's/^[[:space:]]*/    │ /' || true
  else
    echo "FALLÓ"
    # 60 y no 20: con 20, turbo llenaba el hueco con el rastro de pila y el
    # nombre del test que fallo quedaba fuera. Una puerta que no dice que se
    # rompio obliga a reproducirlo a mano, que es la mitad del coste.
    echo "$salida" | tail -60 | sed 's/^/    │ /'
    printf '%s\n' "$salida" > "$archivo"
    echo "    └ salida completa: $archivo"
    fallos=$((fallos + 1))
  fi
}

admin()   { $PSQL_BIN -U "$SUPERUSUARIO" -d postgres -v ON_ERROR_STOP=1 "$@"; }
en()      { local db="$1"; shift; $PSQL_BIN -U vt_migrator -d "$db" -v ON_ERROR_STOP=1 "$@"; }
# Las suites se conectan como superusuario y hacen `SET ROLE vt_app_runtime` en
# su primera línea. No se pierde rigor: ese rol no es superusuario ni tiene
# BYPASSRLS, así que lo que miden lo miden con RLS puesto. Conectarse como
# vt_migrator —lo que dice el README— falla al sembrar por FORCE ROW LEVEL SECURITY.
como_super() { local db="$1"; shift; $PSQL_BIN -U "$SUPERUSUARIO" -d "$db" "$@"; }

# VT-NFR-DEP-002 (P0): «impedir cambios ordinarios no trazados directamente en
# producción». El esquema SÓLO cambia por migración numerada, y esta puerta las
# aplica todas sobre una base vacía en cada corrida: un cambio hecho a mano en
# una base viva no sobrevive a la siguiente ejecución, porque no está en ningún
# archivo. Lo que no se puede reproducir desde cero, aquí no existe.
#
# VT-TST-GATE-001 (P0): «impedir release por calendario cuando exista bloqueo
# crítico». Esta puerta ES ese impedimento, y por eso todo lo que puede bloquear
# se mide aquí y no en la cabeza de nadie: los trinquetes sólo bajan, cada paso
# se prueba por los dos lados, y ninguno se juzga por el código de salida de una
# tubería. Un calendario no la mueve porque no sabe cómo.
# ─────────────────────────────────────────────────────────────────────────────
# 1. La base, desde cero
# ─────────────────────────────────────────────────────────────────────────────

crear_base() {
  # `vt_app_runtime` se precrea AQUÍ para que vt_migrator no necesite CREATEROLE
  # (#25): un migrador con CREATEROLE puede fabricarse roles con los atributos
  # que quiera, y el dueño del esquema no reparte poder. La 0003 —sellada— lo
  # tolera: su CREATE ROLE va en `DO $$ IF NOT EXISTS`, medido aplicando las 49
  # sobre base vacía con el rol ya existente.
  admin -tAc "SELECT 1 FROM pg_roles WHERE rolname='vt_app_runtime'" | grep -q 1 ||
    admin -qc "CREATE ROLE vt_app_runtime NOLOGIN NOBYPASSRLS" || return 1
  admin -tAc "SELECT 1 FROM pg_roles WHERE rolname='vt_migrator'" | grep -q 1 ||
    admin -qc "CREATE ROLE vt_migrator LOGIN PASSWORD '$CLAVE_APP'" || return 1
  # Y se COMPRUEBA, no sólo se deja de conceder: un rol heredado de un entorno
  # viejo, o un guion que vuelva a concederlo, saldría verde para siempre. La
  # puerta mide y no arregla; el que arregla es `db-local.sh roles`.
  local con_createrole
  con_createrole=$(admin -tAc "SELECT rolcreaterole FROM pg_roles WHERE rolname='vt_migrator'" | tr -d '[:space:]')
  [ "$con_createrole" = "f" ] ||
    { echo "vt_migrator tiene CREATEROLE y ya no lo necesita (#25): ALTER ROLE vt_migrator NOCREATEROLE"; return 1; }
  # Echar a quien quede colgado antes de borrar: `DROP DATABASE` falla con
  # «is being accessed by other users», igual que CREATE ... TEMPLATE. Son bases
  # de usar y tirar que crea este mismo guion.
  for db in "$BASE" "$BASE_MODULOS" "$BASE_TENANTS"; do
    admin -qc "SELECT pg_terminate_backend(pid) FROM pg_stat_activity
                WHERE datname = '$db' AND pid <> pg_backend_pid()" >/dev/null 2>&1
    admin -qc "DROP DATABASE IF EXISTS $db" || return 1
  done
  admin -qc "CREATE DATABASE $BASE OWNER vt_migrator"
}

aplicar_migraciones() {
  local aplicadas=0
  local aplicadas_nombres=""
  # Orden por nombre, que es el contrato: hay pares que comparten número (0004_,
  # 0005_) y cuál va primero lo decide la ordenación, no el azar del glob.
  for archivo in $(ls -1 db/migrations/*.sql | sort); do
    # El bootstrap de roles vive en postgres-init/ y aquí lo hace
    # `crear_rol_aplicacion`; en db/migrations sólo hay migraciones numeradas.
    [ -s "$archivo" ] || continue
    if ! en "$BASE" -q -f - < "$archivo"; then
      echo "falló $(basename "$archivo")"
      return 1
    fi
    aplicadas=$((aplicadas + 1))
    aplicadas_nombres="$aplicadas_nombres$(basename "$archivo")|"
  done

  # Se registra DESPUES del bucle y no dentro: la tabla la crea la 0054, que va
  # a mitad de la lista, y un INSERT antes de que exista no compila. Medido: con
  # el INSERT dentro del bucle sobre una base desde cero se apunta UNA sola
  # migracion, la propia 0054.
  #
  # Se apunta solo lo que SE APLICO, con el sello de SELLOS.txt. Si alguien
  # anade un archivo sin sellarlo, `check-migraciones-selladas.mjs` lo para antes
  # de llegar aqui.
  printf '%s' "$aplicadas_nombres" | tr '|' '
' | grep . | while read -r nombre; do
    sello=$(awk -v n="$nombre" '$2==n {print $1}' db/migrations/SELLOS.txt)
    [ -n "$sello" ] || continue
    printf "INSERT INTO schema_migration (nombre, sello) VALUES ('%s','%s') ON CONFLICT (nombre) DO NOTHING;
" "$nombre" "$sello"
  done | en "$BASE" -q -f - || { echo "no se pudo registrar las migraciones"; return 1; }
  [ "$aplicadas" -ge 20 ] || { echo "sólo $aplicadas migraciones: ¿falta el directorio?"; return 1; }
  echo "$aplicadas migraciones"
}

crear_rol_aplicacion() {
  # vt_app_runtime es NOLOGIN por diseño (ADR-043): nadie se conecta como él. El
  # rol de login es miembro suyo y el pool hace SET ROLE al abrir la conexión.
  admin -tAc "SELECT 1 FROM pg_roles WHERE rolname='vt_app'" | grep -q 1 ||
    admin -qc "CREATE ROLE vt_app LOGIN NOBYPASSRLS PASSWORD '$CLAVE_APP'" || return 1
  admin -qc "ALTER ROLE vt_app WITH PASSWORD '$CLAVE_APP'" || return 1
  admin -qc "GRANT vt_app_runtime TO vt_app" || return 1
  admin -qc "GRANT CONNECT ON DATABASE $BASE TO vt_app"
}

contar_tablas() {
  local t v
  t=$(en "$BASE" -tAc "SELECT count(*) FROM pg_tables WHERE schemaname='public'" | tr -d '[:space:]')
  v=$(en "$BASE" -tAc "SELECT count(*) FROM pg_views  WHERE schemaname='public'" | tr -d '[:space:]')
  [ "${t:-0}" = "$TABLAS_ESPERADAS" ] || { echo "$t tablas, esperaba $TABLAS_ESPERADAS"; return 1; }
  [ "${v:-0}" = "$VISTAS_ESPERADAS" ] || { echo "$v vistas, esperaba $VISTAS_ESPERADAS"; return 1; }
  echo "$t tablas y $v vistas"
}

# La postura RLS de cada tabla, no sólo cuántas hay. `contar_tablas` ve que hay
# 68; no ve que una tabla nueva con datos de inquilino se olvidó de FORCE ROW
# LEVEL SECURITY —una fuga cross-tenant— porque para el conteo suma igual que
# una tabla global legítima. Esto compara la huella actual contra `db/huella-rls.txt`,
# congelada: una tabla nueva, o RLS/FORCE quitado a una que ya lo tenía, rompe el
# diff y hay que regenerar la huella a conciencia (como el sello de migraciones),
# que es el momento en que alguien decide si la nueva necesita RLS.
huella_rls() {
  local esperada actual
  esperada=$(grep -vE '^\s*#|^\s*$' db/huella-rls.txt | sed 's/\r$//' | sort)
  actual=$(en "$BASE" -tAF'|' -c "SELECT relname, relrowsecurity::int, relforcerowsecurity::int
             FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
            WHERE n.nspname='public' AND c.relkind='r' ORDER BY relname" | sed 's/[[:space:]]*$//' | grep . | sort)
  if [ "$esperada" != "$actual" ]; then
    echo "la huella RLS del esquema cambió frente a db/huella-rls.txt:"
    diff <(printf '%s\n' "$esperada") <(printf '%s\n' "$actual") | grep -E '^[<>]' | head -20
    echo "Si el cambio es legítimo, regenera la huella EN EL MISMO COMMIT y di por qué (una tabla nueva de inquilino necesita FORCE RLS)."
    return 1
  fi
  echo "$(printf '%s\n' "$actual" | wc -l | tr -d ' ') tablas, huella RLS sin cambios"
}

preparar_bases_de_suites() {
  # Clon ANTES de sembrar: cross-tenant necesita una base sin datos de desarrollo,
  # porque sus Org A / Org B chocan por clave única con las personas del seed.
  admin -qc "CREATE DATABASE $BASE_TENANTS TEMPLATE $BASE OWNER vt_migrator" || return 1
  como_super "$BASE_TENANTS" -v ON_ERROR_STOP=1 -q -f - < db/tests/seed-test-tenants.sql || return 1

  # db/seed-dev.sql, NO db/seeds/dev.sql: el segundo no tiene las identidades
  # …031/032/033 que usan las pruebas, y sembrar con él deja la suite en rojo por
  # una razón que no tiene nada que ver con el código.
  en "$BASE" -q -f - < db/seed-dev.sql || return 1
  # GORE + regional_observation (#332/#355): como superusuario (sello del disparador).
  como_super "$BASE" -v ON_ERROR_STOP=1 -q -f - < db/seeds/gobierno-regional-dev.sql || return 1

  # Y el catálogo de indicadores, que vive aparte y NADIE aplicaba.
  #
  # Sin él, `db/tests/m10-ambito-y-firma.sql` era vacua de cabo a rabo: sus
  # INSERT son `INSERT ... SELECT ... FROM indicator_definition WHERE code =
  # 'M-01'`, y sin definiciones eso es `INSERT 0 0`. Ni un bloque «DEBE FALLAR»
  # era rechazado —no había fila que rechazar— y el lado que debe pasar tampoco
  # insertaba nada. La suite que guarda la regla del módulo, «firmar un
  # indicador es un acto con persona y hora», no medía nada. Se vio al enseñar
  # al juez a leer la segunda convención de rótulos.
  #
  # Las trece entran como PROPUESTAS y ninguna firmada, que es lo que dice el
  # propio archivo: firmar es un acto de una persona con nombre y fecha.
  como_super "$BASE" -v ON_ERROR_STOP=1 -q -f - < db/seeds/indicadores-propuestos.sql || return 1

  # Clon DESPUÉS de sembrar: las nueve suites de módulo usan los identificadores
  # del seed de desarrollo. Va en base aparte para que sus inserciones —que son
  # ataques deliberados— no queden en la base contra la que corre la suite de la
  # aplicación.
  admin -qc "CREATE DATABASE $BASE_MODULOS TEMPLATE $BASE OWNER vt_migrator"
}

# ─────────────────────────────────────────────────────────────────────────────
# 2. Las suites SQL, que no se juzgan por el código de salida
# ─────────────────────────────────────────────────────────────────────────────

# Cada archivo de db/tests imprime líneas PASA y FALLA y lleva `ON_ERROR_STOP
# off` a propósito: ataca la base esperando que algunas sentencias sean
# rechazadas. Por eso psql termina en 0 casi siempre y mirar el código de salida
# no distingue una suite en verde de una que no comprobó nada. Se mira la salida:
# una sola FALLA es un fallo, y CERO PASA también —un archivo que no imprime nada
# se leería como aprobado—.
suites_sql() {
  local archivos=0 rotas=0
  for archivo in $(ls -1 db/tests/*.sql | sort); do
    local nombre db veredicto
    nombre=$(basename "$archivo")
    case "$nombre" in seed-test-tenants.sql) continue ;; esac
    case "$nombre" in
      cross-tenant.sql) db="$BASE_TENANTS" ;;
      *)                db="$BASE_MODULOS" ;;
    esac

    archivos=$((archivos + 1))

    # Base propia, clonada de la plantilla, para CADA suite. No es lujo: corridas
    # sobre una base compartida se contaminan entre sí y el resultado depende del
    # orden. Medido: m12 daba «6 de 6» sobre una base recién clonada y «5 de 6»
    # como quinta de la fila, con el bloque que prueba la regla que define el
    # módulo entre los que se caían. Un resultado que cambia con el orden no dice
    # nada del producto.
    local suya="${BASE}_$(echo "$nombre" | tr -cd 'a-z0-9')"
    admin -qc "DROP DATABASE IF EXISTS $suya" >/dev/null 2>&1
    # `CREATE DATABASE ... TEMPLATE` falla si alguien sigue conectado al molde,
    # y el error es «source database is being accessed by other users». Medido:
    # con procesos de otros agentes colgando de la base, la puerta se ponia roja
    # una de cada cuatro veces por un motivo que no tiene nada que ver con el
    # producto. Un CI que falla uno de cada cuatro ensena a ignorarlo.
    #
    # Estas bases son de usar y tirar y las crea este mismo guion, asi que echar
    # a quien quede colgado no le quita el trabajo a nadie.
    admin -qc "SELECT pg_terminate_backend(pid) FROM pg_stat_activity
                WHERE datname = '$db' AND pid <> pg_backend_pid()" >/dev/null 2>&1
    if ! admin -qc "CREATE DATABASE $suya TEMPLATE $db OWNER vt_migrator" >/dev/null 2>&1; then
      rotas=$((rotas + 1)); echo "   ✗ $nombre: no se pudo clonar $db"; continue
    fi

    # Las dos salidas de psql van a sitios DISTINTOS, y no juntas por `2>&1`.
    #
    # Juntarlas en una tubería las entrelaza, y cuando un trozo de stdout cae
    # dentro de la línea `psql:<stdin>:64: ERROR: …` el juez deja de reconocer
    # ese error: reporta que el motor no rechazó lo que sí rechazó. Medido dos
    # veces el 06-09-2026 —m13 una de cada diez corridas, m01-sustitucion una de
    # cada ocho—, las dos en verde al correrlas aisladas y las dos con el número
    # de línea acusado ausente de la lista de errores vistos.
    #
    # El archivo va bajo `.suite-stderr/`, ignorado por git, y con el nombre de
    # la suite: dos suites nunca comparten archivo aunque algo quede colgado.
    mkdir -p .suite-stderr
    local errores=".suite-stderr/${nombre%.sql}.err"
    if veredicto=$(como_super "$suya" -f - < "$archivo" 2> "$errores" |
                   node scripts/juzgar-suite-sql.mjs "$archivo" "$errores"); then
      echo "   ✓ $veredicto"
    else
      rotas=$((rotas + 1))
      echo "   ✗ $veredicto" | head -10
    fi
    admin -qc "DROP DATABASE IF EXISTS $suya" >/dev/null 2>&1
  done
  # Cero suites también es rojo. `archivos` y `rotas` nacen en 0, y con el glob
  # sin coincidencias el bucle no corre ni una vez: «0 de 0 en rojo» pasaba el
  # corte y esto imprimía «0 suites, todas en verde» — demostrado en vivo el
  # 14-09-2026 con las 14 suites apartadas y el seed en su sitio: exit 0. El
  # comentario de cabecera ya sabía que «CERO PASA también» para UNA suite muda,
  # y el juez lo aplica por archivo; lo que nadie miraba era el conjunto. El
  # modo de fallo real no es el directorio borrado —eso revienta antes, al
  # sembrar los tenants— sino perder las suites CONSERVANDO el seed. Mismo
  # guardarraíl que el de las migraciones: un conteo que puede valer cero no
  # protege nada.
  [ "$archivos" -ge 1 ] || { echo "cero suites en db/tests: ¿se movieron los archivos?"; return 1; }
  [ "$rotas" -eq 0 ] || { echo "$rotas de $archivos suites en rojo"; return 1; }
  echo "$archivos suites, todas en verde"
}

# ─────────────────────────────────────────────────────────────────────────────
# 3. La aplicación, contra esa base recién hecha
# ─────────────────────────────────────────────────────────────────────────────

HOST_APP="${PGHOST_APP:-127.0.0.1}"
PUERTO_APP="${PGPORT_APP:-5432}"
export DATABASE_URL="postgresql://vt_app:${CLAVE_APP}@${HOST_APP}:${PUERTO_APP}/${BASE}"
export DATABASE_MIGRATION_URL="postgresql://vt_migrator:${CLAVE_APP}@${HOST_APP}:${PUERTO_APP}/${BASE}"
export DATABASE_RUNTIME_ROLE="vt_app_runtime"
export PGSSLMODE="disable"
export NODE_ENV="test"
export AI_PROVIDER="mock"
export AUTH_DEV_LOGIN="false"

echo "════ Verificación autoritativa ════"
echo "  bases  : $BASE · $BASE_MODULOS · $BASE_TENANTS"
echo "  psql   : $PSQL_BIN  ($MODO_PSQL)"
echo "  app→db : ${HOST_APP}:${PUERTO_APP}"
echo

paso "base creada desde cero"         crear_base
paso "migraciones sobre base vacía"   aplicar_migraciones
paso "rol de aplicación"              crear_rol_aplicacion
paso "esquema completo"               contar_tablas
paso "huella RLS del esquema"         huella_rls
paso "bases de las suites"            preparar_bases_de_suites
paso "suites SQL de ataque"           suites_sql

# Que la suite haya corrido contra ESTA base y no contra otra.
#
# No es paranoia: pasó. Turborepo 2 filtra el entorno por defecto, así que
# `turbo run test` no recibía DATABASE_URL, el `.env` de apps/api rellenaba el
# hueco, y los 547 tests corrían contra la base del desarrollador mientras este
# guion decía haber medido la de la etapa 7. Todo verde, midiendo otra cosa. En
# CI, donde no hay `.env`, habría fallado al arrancar y el motivo habría sido
# «variables faltantes», que no señala a la causa.
#
# `audit_event` es append-only por diseño y la suite escribe en ella sin remedio,
# así que su crecimiento es la huella más barata de que la suite pasó por aquí.
# Se lee como superusuario porque la tabla lleva RLS.
huella() { como_super "$BASE" -tAc "SELECT count(*) FROM audit_event" | tr -d '[:space:]'; }

dejo_rastro() {
  local antes="$1" ahora
  ahora=$(huella)
  if [ "${ahora:-0}" -le "${antes:-0}" ]; then
    echo "audit_event sigue en ${ahora:-?}: la suite no tocó esta base, corrió contra otra"
    return 1
  fi
  echo "$((ahora - antes)) eventos nuevos"
}

if [ "${SALTAR_APP:-0}" != "1" ]; then
  ANTES_DE_LA_SUITE=$(huella)
  paso "fronteras (ADR-001)"          node scripts/check-boundaries.mjs
  # Los guiones de la puerta también tienen pruebas, y hasta el 14-09-2026 no
  # las ejecutaba nadie: scripts/pruebas/ existía —check-secretos.test.mjs
  # llevaba dentro nueve casos— y la puerta nunca corría node --test. Un
  # control cuyas pruebas no corren puede romperse y se ve igual. El glob va
  # entre comillas a propósito: node --test <directorio> no funciona en Node 22.
  paso "pruebas de los guiones"       node --test "scripts/pruebas/**/*.test.mjs"
  paso "memoria de aprendizaje"       node scripts/check-agent-learning.mjs
  paso "sin bytes de control"         node scripts/check-bytes-de-control.mjs
  # Quien firma lo que se va a empujar. Va aqui, entre los controles baratos,
  # porque el fallo que impide es el mas silencioso de todos: el API se
  # despliega y el front se queda viejo sin que nada lo diga.
  paso "autor que despliega"           node scripts/check-autor-de-commits.mjs
  paso "imagenes sin root"            node scripts/check-dockerfiles.mjs
  paso "catalogo territorial"         node scripts/check-territorio.mjs
  # Ley 21.719 (vigencia 01-12-2026). Este control NO juzga cumplimiento legal:
  # confronta el inventario de datos personales contra el esquema VIVO, asi que
  # una migracion que anada una columna con datos de una persona y no la
  # clasifique pone la puerta roja. Va aqui, y no entre los pasos de SQL, porque
  # necesita la base YA migrada; y con `env` porque PSQL_BIN/BASE/SUPERUSUARIO se
  # fijan sin `export` mas arriba. En una sola linea a proposito: una
  # continuacion escrita por un guion llega mutilada mas veces de las que deberia.
  paso "inventario personal" env PSQL_BIN="$PSQL_BIN" BASE="$BASE" SUPERUSUARIO="$SUPERUSUARIO" node scripts/check-inventario-personal.mjs
  # El hermano de organización: qué se lleva un CLIENTE si se va, que es otro
  # derecho y otro sujeto. Va junto al personal para que se lean como pareja.
  paso "inventario de organizacion" env PSQL_BIN="$PSQL_BIN" BASE="$BASE" SUPERUSUARIO="$SUPERUSUARIO" node scripts/check-inventario-organizacion.mjs
  # Anadido el 09-09-2026, despues de que un AUTH0_CLIENT_SECRET de produccion
  # viviera comiteado en dos guias y viajara a origin/main sin que nadie lo
  # notara en tres dias. Limpiar los archivos no deshace aquello -sigue en el
  # historial y en el remoto, y solo se repara rotando la credencial-; esto
  # impide el siguiente.
  paso "sin credenciales dentro"      node scripts/check-secretos.mjs
  paso "migraciones selladas"         node scripts/check-migraciones-selladas.mjs
  # #339: una migracion nueva que anade una clave foranea o hace DML lleva
  # `SET LOCAL row_security = off`; sin eso el migrador ve 0 filas bajo RLS
  # forzada y la clave queda «validada» sin mirar nada.
  paso "migraciones no validan a ciegas" node scripts/check-migraciones-rls.mjs
  paso "trazabilidad de la linea base" node scripts/check-trazabilidad.mjs
  # No decide la forma de paginacion —eso es del dueno y esta parqueado en
  # gobernanza/DECISIONES_PARA_CERRAR_2026-09-08.md—. Impide que mientras se
  # decide nazca una TERCERA: hoy conviven dos incompatibles y el contrato
  # congelado no declara ninguna.
  paso "formas de paginacion"         node scripts/check-paginacion.mjs
  # «Demo o producto» hecho numero: cuantas rutas del API no alcanza NINGUNA
  # pantalla. La primera medicion dio 20 de 198, y entre ellas un requisito P0 --la
  # exportacion masiva-- y el registro de incidentes, que es la obligacion de
  # notificacion de la Ley 21.719. El tope solo puede bajar.
  paso "rutas sin pantalla"            node scripts/check-rutas-huerfanas.mjs
  # El contrato es OpenAPI válido — no sólo texto que existe. El smoke y el
  # trinquete de operaciones comprueban qué rutas declara, pero no que el YAML
  # esté bien formado: un `$ref` colgante, un `info.version` borrado o un tipo
  # inválido pasarían de largo hasta que un generador de cliente reventara
  # aguas abajo. `swagger-cli` lo valida en un paso. Con `npx -y`, sin tocar el
  # lockfile: es el mismo comando que el prompt rector ya usaba a mano.
  paso "contrato OpenAPI valido"      npx -y @apidevtools/swagger-cli@4 validate specs/001-vs01/contracts/openapi.yaml
  # VT-SEC-VULN-001 (P0): «no liberar V1.0 con vulnerabilidades críticas
  # conocidas que afecten seguridad o datos». El día que se añadió, la respuesta
  # era DOS críticas: vitest < 3.2.6, cuyo servidor de UI lee y ejecuta archivos
  # arbitrarios. `apps/web` ya iba en 3.2.7 y `apps/api` y `packages/ui` se
  # habían quedado en 2.1.9; unificadas, las 865 pruebas del API y las 138 de
  # @vt/ui siguen en verde.
  #
  # El listón es CRÍTICA porque es lo que dice el requisito. Quedan avisos por
  # debajo de ese listón, y el número exacto NO se clava aquí —el comentario
  # decía «20: 4/9/7» y la realidad ya era otra— porque la propia línea de
  # `pnpm audit` imprime su desglose (Severity: N low | M moderate…) en cada
  # corrida. Que este paso salga verde no significa «el árbol está limpio»: sólo
  # «ninguna crítica». Léelo en la salida, no en este comentario.
  #
  # Este paso necesita RED, y es el único de la puerta que la necesita. Si no hay
  # registro, `pnpm audit` sale distinto de cero y la puerta se pone ROJA: no se
  # salta en silencio. Un control que se desactiva solo cuando no puede
  # comprobar es peor que no tenerlo.
  paso "sin vulnerabilidades criticas" pnpm audit --audit-level=critical
  paso "contraste AA"                 node scripts/check-contrast.mjs packages/ui/src/styles/tokens.css
  # El contraste mide tokens.css; esto mide a sus CONSUMIDORES: un var(--vt-…)
  # que no existe no da error, cae al respaldo o a initial, y ese trozo de
  # interfaz queda fuera del sistema —el tema oscuro no lo alcanza— con el
  # disfraz de un verde. El día que se escribió había 44.
  paso "tokens consumidos existen"    node scripts/check-tokens.mjs
  # `--concurrency`: turbo lanza por defecto diez tareas a la vez, y las tres
  # suites (web, ui, api) más tipos y lint se pisan. Medido el 05-10-2026 sobre
  # bc858eb, con la máquina al 50 % en reposo: dos corridas seguidas en rojo
  # sin defecto de código —una con `tsc` muerto sin mensaje, otra con dos
  # pruebas de web agotando sus 15 s y la suite de web en 169 s frente a 40 a
  # solas— mientras `pnpm verify`, que corre lo mismo en serie, pasaba. Se
  # mide lo mismo; sólo se deja de medir todo a la vez. `VT_PUERTA_CONCURRENCIA`
  # lo cede en una máquina con más holgura.
  paso "tests, tipos y lint"          npx turbo run test typecheck lint --force --concurrency="${VT_PUERTA_CONCURRENCIA:-3}"
  paso "la suite corrió contra ESTA base" dejo_rastro "$ANTES_DE_LA_SUITE"
  paso "build del front"              npx turbo run build --filter=@vt/web --force
fi

echo
if [ "$fallos" -eq 0 ]; then
  echo "════ Todo pasa ════"
else
  echo "════ $fallos comprobación(es) fallida(s) ════"
fi
exit "$fallos"
