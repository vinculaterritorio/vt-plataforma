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
for archivo in $(ls /migraciones/*.sql | sort); do
  # Un archivo vacío no es una migración. Se salta en vez de fallar, por si
  # queda algún resto de la época de los montajes sueltos.
  [ -s "$archivo" ] || continue
  printf '  %s\n' "$(basename "$archivo")"
  psql -v ON_ERROR_STOP=1 --username postgres --dbname "$POSTGRES_DB" -q -f "$archivo"
done
