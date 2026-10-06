#!/usr/bin/env bash
# Ensayo de la segunda barrera de la necesidad (#335, fase 2, etapa 2.1) — 06-10-2026.
#
# Qué hay en esta carpeta
#   ddl/                 Los BORRADORES de las cinco migraciones (0084 a 0088) y las
#                        dos variantes de la propuesta aplazada. No están sellados ni
#                        viven en db/migrations: la migración sellada, cuando exista,
#                        es la que manda.
#   casos-335-fase2.sql        112 veredictos de motor, F1 a F5 (§4 del diseño).
#   casos-335-field-origin.sql Los de la propuesta aplazada (§4.7).
#   mutaciones/          Doce mutaciones de control: cada una dice qué casos cambian.
#   prueba-migraciones.sh  La prueba de las propias migraciones (H-1, N-2, ventana).
#   salidas/             Lo que dio cada cosa el 06-10-2026.
#
# Contra qué base
#   SÓLO bases desechables cuyo nombre empieza por vt_335_, en el contenedor local
#   vt_postgres (127.0.0.1:55432). Cualquier otro nombre se rechaza (`solo335`).
#   Nunca `vt`, `vt_dev`, `vt_e2e`, `vt_ci*` ni producción. Al terminar se borran.
#
# Cómo se corre, desde la raíz del repositorio (E = esta carpeta)
#   bash E/construir.sh vt_335_h0                       # 71 migraciones sobre base vacía
#   bash E/preparar.sh  vt_335_h0 vt_335_h              # vt_335_h_ten y vt_335_h_mod, con semillas
#   . E/lib.sh; clonar vt_335_h0 vt_335_d0              # copia para los borradores
#   bash E/aplicar.sh   vt_335_d0 vt_migrator E/ddl/0084_*.sql E/ddl/0085_*.sql \
#                       E/ddl/0086_*.sql E/ddl/0087_*.sql E/ddl/0088_*.sql
#   bash E/preparar.sh  vt_335_d0 vt_335_d
#   . E/lib.sh; sup vt_335_h0 -f - < E/casos-335-fase2.sql   # el «antes»
#   . E/lib.sh; sup vt_335_d0 -f - < E/casos-335-fase2.sql   # el «después»
#     (los casos terminan en ROLLBACK, pero avanzan secuencias: mejor sobre un clon)
#   bash E/mutar.sh     vt_335_d0 E/salidas/casos.despues.txt
#   bash E/suites.sh    vt_335_h HEAD ; bash E/suites.sh vt_335_d con-borradores
#   bash E/prueba-migraciones.sh                        # necesita vt_335_h0 y vt_335_h_mod
#   bash E/api.sh       vt_335_d_mod d                  # subconjunto del API, un clon por fichero
#   . E/lib.sh; for b in $(admin -Atc "SELECT datname FROM pg_database WHERE datname LIKE 'vt\_335\_%'"); do borrar $b; done
#
# Las salidas nuevas van a $SALIDAS_335 (por defecto, un directorio temporal), no
# a salidas/: lo versionado es lo del 06-10.
#
# AVISO. Estos guiones corrieron el 06-10-2026 desde una carpeta fuera del árbol.
# Al entrar al repositorio sólo se les cambiaron las rutas (ésta, la de salidas y
# la de este fichero), comprobado con `bash -n`. Con las rutas nuevas NO se han
# vuelto a correr.
F2="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="${REPO_335:-$(cd "$F2/../../.." && pwd)}"
SAL="${SALIDAS_335:-${TMPDIR:-/tmp}/ensayo-335}"; mkdir -p "$SAL"
CONT="${CONTENEDOR_PG:-vt_postgres}"
solo335() { case "$1" in vt_335_*) return 0;; *) echo "✗ nombre de base no permitido: $1" >&2; exit 2;; esac; }
admin()  { docker exec -i "$CONT" psql -U postgres -d postgres -X -v ON_ERROR_STOP=1 "$@"; }
sup()    { local b="$1"; shift; solo335 "$b"; docker exec -i "$CONT" psql -U postgres -d "$b" -X "$@"; }
mig()    { local b="$1"; shift; solo335 "$b"; docker exec -i "$CONT" psql -U vt_migrator -d "$b" -X -v ON_ERROR_STOP=1 "$@"; }
borrar() { solo335 "$1"; admin -qc "DROP DATABASE IF EXISTS $1" >/dev/null 2>&1; }
clonar() { solo335 "$1"; solo335 "$2"; borrar "$2"; admin -qc "CREATE DATABASE $2 TEMPLATE $1 OWNER vt_migrator"; }
