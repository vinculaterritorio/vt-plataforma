#!/usr/bin/env bash
# Huella de un esquema: columnas, restricciones e índices, en texto ordenado y
# comparable con `diff`.
#
# ─────────────────────────────────────────────────────────────── POR QUÉ EXISTE
#
# Esta línea de migraciones NO lleva tabla de control. `verificacion-autoritativa.sh`
# las aplica recorriendo `db/migrations/*.sql` en orden y nadie apunta cuáles
# pasaron. Comprobado el 11-09-2026 sobre `vt_dev`: no existe ninguna tabla de
# migraciones. Consecuencia: a una base NO se le puede preguntar «¿qué
# migraciones tienes?». Hay que deducirlo del esquema, y para eso hace falta
# poder compararlo.
#
# Y lo único que comprueba el gate es un CONTEO de tablas (`TABLAS_ESPERADAS`).
# Un conteo no ve una columna de más, ni un CHECK que rechaza datos válidos, ni
# un índice duplicado — que son exactamente los tres estorbos que
# `db/reconciliacion/2026-09-11-produccion-desde-main.sql` describe. Dos bases
# pueden tener el mismo número de tablas y comportarse distinto.
#
# ──────────────────────────────────────────────────────────────────────── USO
#
#   scripts/huella-esquema.sh "postgresql://..." > huella-produccion.txt
#   scripts/huella-esquema.sh "postgresql://..." > huella-limpia.txt
#   diff huella-limpia.txt huella-produccion.txt
#
# PSQL_BIN dice cómo invocar psql. En una máquina sin cliente instalado sirve el
# del contenedor, que además alcanza una base remota:
#
#   PSQL_BIN="docker exec -i vt_postgres psql" scripts/huella-esquema.sh "$URL"
#
# NO ESCRIBE NADA: sólo lee de `information_schema` y `pg_catalog`.
set -euo pipefail

URL="${1:-${DATABASE_URL:-}}"
[ -n "$URL" ] || { echo "uso: $0 <DATABASE_URL>" >&2; exit 2; }
PSQL_BIN="${PSQL_BIN:-psql}"

# Las restricciones van con su EXPRESIÓN y no sólo con su nombre: el estorbo 2 de
# la reconciliación era un CHECK de sigla 2..4 conviviendo con otro 1..32, y
# mandaba el más estrecho. Con sólo los nombres eso no se ve.
#
# Los índices, por DEFINICIÓN y sin su nombre, porque el estorbo 3 eran dos
# índices IGUALES con nombres distintos: quitando el nombre salen como la misma
# línea y el duplicado se delata.
SQL="
select 'col  ' || table_name || '.' || column_name || '  ' || data_type
       || coalesce('(' || character_maximum_length || ')', '')
       || '  ' || case when is_nullable = 'YES' then 'null' else 'not null' end
  from information_schema.columns where table_schema = 'public'
union all
select 'chk  ' || rel.relname || '.' || con.conname || '  ' || pg_get_constraintdef(con.oid)
  from pg_constraint con
  join pg_class rel on rel.oid = con.conrelid
  join pg_namespace ns on ns.oid = rel.relnamespace
 where ns.nspname = 'public'
union all
select 'idx  ' || tablename || '  ' || regexp_replace(indexdef, 'INDEX \S+ ON', 'INDEX ON')
  from pg_indexes where schemaname = 'public'
order by 1;
"

# `sort` explícito aunque la consulta ya ordene: el ORDER BY de Postgres depende
# de la intercalación de la base, y dos bases con intercalaciones distintas
# darían el mismo contenido en distinto orden. El `diff` enseñaría diferencias
# que no existen, que es la peor clase de falso positivo: parece hallazgo.
SALIDA="$($PSQL_BIN "$URL" -tAc "$SQL" | sed 's/[[:space:]]*$//' | grep . | LC_ALL=C sort)"

TABLAS="$(printf '%s\n' "$SALIDA" | awk '$1=="col"{split($2,a,"."); print a[1]}' | LC_ALL=C sort -u | grep -c .)"
LINEAS="$(printf '%s\n' "$SALIDA" | grep -c .)"
echo "# huella de esquema · ${TABLAS} tablas · ${LINEAS} líneas"
printf '%s\n' "$SALIDA"
