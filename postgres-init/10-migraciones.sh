#!/bin/sh
# Aplica las migraciones, en orden, durante el arranque del contenedor.
#
# ─── Por qué no se montan directamente en docker-entrypoint-initdb.d ────────
# Porque montar archivos sueltos DENTRO de un directorio que a su vez es un
# bind mount hace que Docker cree esos archivos, vacíos, EN EL REPOSITORIO. Así
# apareció `db/migrations/zz-local-roles.sql` con 0 bytes, versionado y sin que
# nadie lo escribiera; y el bucle que aplica migraciones lo recogía como una más.
#
# Aquí las migraciones se montan aparte, en /migraciones, de sólo lectura, y
# este guion las aplica. El repositorio no se ensucia y el orden es explícito en
# vez de depender de cómo intercale los nombres el entrypoint.
#
# El orden por nombre ES el contrato: hay pares que comparten número (0004_,
# 0005_) y cuál va primero lo decide la ordenación.
set -e

echo "Aplicando migraciones desde /migraciones"
aplicadas=""
for archivo in $(ls /migraciones/*.sql | sort); do
  # Un archivo vacío no es una migración. Se salta en vez de fallar, por si
  # queda algún resto de la época de los montajes sueltos.
  [ -s "$archivo" ] || continue
  printf '  %s\n' "$(basename "$archivo")"
  psql -v ON_ERROR_STOP=1 --username postgres --dbname "$POSTGRES_DB" -q -f "$archivo"
  aplicadas="$aplicadas $(basename "$archivo")"
done

# ─── Los recibos (#290) ──────────────────────────────────────────────────────
# Este guion aplicaba las migraciones y NO las apuntaba en `schema_migration`.
# Un volumen nuevo nacía con el esquema entero y cero recibos: `pnpm preflight`
# (medición `esquema`) lo daba por NO LISTO y `scripts/migrar.mjs` creía que
# había que aplicarlas todas otra vez. El 01-10-2026 la base `vt` del stack
# tenía 2 recibos de 66.
#
# Se apuntan DESPUÉS del bucle y no dentro: la tabla la crea la 0054, a mitad de
# la lista. Es lo mismo que hace `aplicar_migraciones` en
# scripts/verificacion-autoritativa.sh, con el sello de SELLOS.txt.
#
# El `tr -d '\r'`: SELLOS.txt llega montado desde Windows y puede traer CRLF;
# sin quitarlo, el nombre del archivo no casaría con ninguno.
if [ -f /migraciones/SELLOS.txt ]; then
  recibos=0
  {
    for nombre in $aplicadas; do
      sello=$(tr -d '\r' < /migraciones/SELLOS.txt | awk -v n="$nombre" '$2 == n { print $1 }')
      # Sin sello no se apunta: un recibo inventado es peor que uno que falta, y
      # el preflight dirá cuál es.
      [ -n "$sello" ] || continue
      printf "INSERT INTO schema_migration (nombre, sello) VALUES ('%s','%s') ON CONFLICT (nombre) DO NOTHING;\n" "$nombre" "$sello"
    done
  } > /tmp/vt-recibos.sql
  recibos=$(grep -c . /tmp/vt-recibos.sql || true)
  psql -v ON_ERROR_STOP=1 --username postgres --dbname "$POSTGRES_DB" -q -f /tmp/vt-recibos.sql
  rm -f /tmp/vt-recibos.sql
  echo "Recibos apuntados en schema_migration: $recibos"
else
  echo "AVISO: no está /migraciones/SELLOS.txt: las migraciones quedan aplicadas SIN recibo."
fi
