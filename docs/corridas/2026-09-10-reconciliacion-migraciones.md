# Reconciliar dos líneas de migraciones — 10-09-2026

`diseno/direccion-a` va por **44 migraciones**; `origin/main`, por **12**. No son
dos versiones de lo mismo: son dos líneas distintas que comparten las diez
primeras y divergen a partir de la `0011`.

Este documento es el paso 1 del plan de fusión: decidir qué pasa con cada
colisión **antes** de tocar git.

## Las dos colisiones

| nº | `origin/main` | `diseno/direccion-a` |
|----|---------------|----------------------|
| 0011 | `organization_r3.sql` — la ficha de organización | `membresia_de_su_organizacion.sql` — FK de seguridad |
| 0012 | `optimistic_lock_and_preferences.sql` | `proyectos.sql` |

Comparten número y no tienen nada que ver entre sí.

## Decisión, y lo que cuesta si estuvo mal

### `0011` — se conserva el nuestro, se rechaza el suyo

El nuestro **no es negociable**: es la clave foránea que garantiza que la
membresía activa pertenezca a la organización de la sesión. Su propio comentario
dice por qué existe — «sin esto, un par incoherente daba escritura sobre un
tenant ajeno sin capacidad de plataforma». Es un arreglo de escalada entre
inquilinos.

El suyo queda **superseded por la `0050`**, que hace lo mismo con tres
diferencias deliberadas:

- **No añade `name`.** `origin/main` la pone AL LADO de `legal_name` y rellena
  una con la otra. Dos nombres para la misma cosa es como empiezan los datos que
  se contradicen: el día que uno se edita y el otro no, ninguna pantalla sabe
  cuál enseñar.
- **La sigla admite 1–32 caracteres**, no 2–4. La suya rechazaría «UnACh», que
  tiene cinco. Un CHECK que rechaza siglas reales no protege nada.
- **Añade `email` y `website`**, que la suya no tiene, con validación de forma.

Lo que SÍ vale la pena de la suya y esta rama no tenía: el índice único sobre
`abbreviation` y el índice sobre `region`. Entran en la `0051`.

*Si esta decisión estuvo mal:* añadir `name` después es una migración de una
línea. Separar dos nombres que ya divergieron es limpieza de datos a mano.

### `0012` — se conserva el nuestro, se rechaza el suyo

El `0012` de `origin/main` y nuestra **`0048`** son la misma migración con dos
nombres. Columna por columna:

```
last_organization_id · last_used_at · version (×2)
```

No hay nada que reconciliar: es trabajo duplicado. Se rechaza el suyo y nuestro
`0012_proyectos.sql` conserva su número.

## Consecuencia para el repositorio: no hay que renumerar nada

Al rechazar los dos archivos de `origin/main`, las colisiones desaparecen. La
línea de esta rama sigue intacta del `0001` al `0050`, y la `0051` sólo añade lo
que valía la pena de la suya.

**Ninguna migración de esta rama cambia.** El sello sigue válido.

## Consecuencia para PRODUCCIÓN: esto sí es decisión del dueño

Y es la parte que no se resuelve con git.

La única base que tiene aplicados el `0011` y el `0012` de `origin/main` es
**producción** — la que hay detrás de Vercel y Railway. Ni la base de desarrollo
ni la de CI los han visto: las dos se construyen desde cero con la línea de esta
rama.

Sobre una base que aplicó el `0012` de `origin/main`, nuestra **`0048` FALLA**:
añade las mismas columnas y no lleva `IF NOT EXISTS`. Y nuestra `0050` chocaría
con el CHECK de sigla de su `0011`.

No se arregla con otra migración numerada, porque el orden es alfabético y la
`0051` correría DESPUÉS de las que fallan. Las salidas son dos:

1. **Reconstruir la base de producción** desde cero con las 44 migraciones. Es
   limpio y es lo que hacen CI y desarrollo todos los días. Cuesta los datos que
   haya. Hoy son de prueba; el día que no lo sean, esta puerta se cierra.
2. **Un guion de reconciliación previo**, fuera de la numeración, que deje esa
   base en el estado que la línea de esta rama espera: quitar las columnas y
   restricciones de su `0011` y su `0012`, y entonces aplicar de la `0011`
   nuestra en adelante.

**No se elige aquí.** Depende de si esa base tiene datos que alguien quiera
conservar, y eso lo sabe el dueño. Lo que sí se deja escrito es que la fusión
del repositorio **no migra ninguna base**: son dos operaciones, y la segunda no
la hace git.

---

# Paso 2: no hay renombrados que replicar

El plan decía «replicar en esta rama los cambios estructurales de `origin/main`,
en su propio commit, ANTES de mezclar» — la maniobra que el 08-09 bajó los
conflictos de 350 a 172.

**Medido, resulta que aquí no aplica.** Los workflows de `origin/main` parecían
renombrados de los nuestros:

```
tests.yml -> test.yml · swagger-validate.yml -> swagger.yml
security-tests.yml -> security.yml
```

No lo son. Los seis comparados difieren en contenido, y los nuestros son
consistentemente más largos:

| nuestro | suyo | líneas |
|---|---|---|
| `tests.yml` | `test.yml` | 67 vs 45 |
| `security-tests.yml` | `security.yml` | 81 vs 42 |
| `dast.yml` | `dast.yml` | 57 vs 26 |
| `sast.yml` | `sast.yml` | 41 vs 32 |
| `contrast.yml` | `contrast.yml` | 26 vs 20 |
| `swagger-validate.yml` | `swagger.yml` | 25 vs 22 |

La diferencia es lo que esta rama añadió: las cuatro puertas que no podían
fallar —`continue-on-error: true` en lint y tests, en el eslint de `sast.yml` y
en el E2E de `dast.yml`— y el juez de suites SQL, que no se fía del código de
salida de psql.

Y su commit «workflows ejecutables desde la raíz con pnpm 9 y Node 22» era
alcanzarnos: los nuestros ya usan Node 22, ya fijan pnpm 9.12.0 y ya corren
desde la raíz (`pnpm --dir apps/api test`).

**Regla para resolver la fusión:** en los seis workflows gana el nuestro. Los
cuatro nombres que sólo existen allá —`boundaries.yml`, `security.yml`,
`swagger.yml`, `test.yml`— llegarían como archivos NUEVOS y hay que borrarlos, o
el repositorio acaba con trece workflows y la mitad duplicados. Las fronteras de
ADR-001 ya las comprueba `verificacion-autoritativa.yml`.

## Nota de entorno, que costó una conclusión equivocada

En Git Bash sobre Windows, `git show origin/main:.github/workflows/test.yml`
**devuelve vacío sin error**: MSYS convierte la ruta a
`origin\main;.github\workflows\test.yml`. Los dos puntos se vuelven punto y coma
y las barras se invierten, y sólo pasa con rutas que empiezan por punto.

Con eso se concluyó primero que los workflows eran renombrados idénticos. Lo
eran sólo porque la comparación medía dos cadenas vacías. Se arregla con
`MSYS_NO_PATHCONV=1`, y es una trampa que este repositorio ya conoce en otra
forma: un comando que responde vacío en vez de fallar.

---

# Producción: se CONSERVAN los datos (decisión del dueño, 11-09-2026)

Preguntado si la base de producción tenía datos que valiera la pena conservar,
el dueño respondió que lo desconoce y que se guarde todo. Eso descarta
reconstruirla y obliga al guion de reconciliación.

**No se escribió a ciegas.** Se reprodujo producción en local —contenedor
`vt_prod_pg`, base vacía, las 11 migraciones de `origin/main`— y se corrió el
procedimiento entero encima con datos sembrados dentro.

## Los tres estorbos, medidos

| # | qué | se ve |
|---|-----|-------|
| 1 | `organization_name_not_empty` | **rompe el alta de organizaciones** |
| 2 | `organization_abbreviation_length` (2–4) | **rechaza «UnACh»** |
| 3 | índices duplicados de sigla y región | nada; sólo coste |

El primero es el grave y no se ve hasta que alguien usa la aplicación: el código
de esta rama inserta `legal_name` y `kind` y nunca escribe `name`, así que el
CHECK de `origin/main` rebota el INSERT. Medido, contra los dos esquemas:

```
crear una organización → producción: ERROR organization_name_not_empty
                         desarrollo: FUNCIONA
```

El segundo no hace fallar ninguna migración: las dos restricciones CONVIVEN y
manda la más estrecha. La base queda aceptando el esquema y rechazando un dato
correcto, que es peor que un fallo porque no avisa.

## Y una migración que se salta

`0048_bloqueo_optimista_y_ultimo_contexto` es la **única** de las 36 que falla:

```
column "last_organization_id" of relation "membership" already exists
```

Su `0012_optimistic_lock_and_preferences` ya las añadió. Se comprobó que son las
mismas y no parecidas —`membership.last_organization_id:uuid`,
`membership.last_used_at:timestamptz`, `need.version:integer`,
`challenge.version:integer`, idénticas en ambos esquemas—, así que saltarla deja
el mismo resultado. **No se edita: está sellada.**

## Procedimiento

```sh
# 0. RESPALDO. Nada de lo de abajo se toca sin esto.
pg_dump --format=custom --file=vt-produccion-$(date +%F).dump "$DATABASE_URL"
pg_restore --list vt-produccion-$(date +%F).dump | head    # que el archivo sirve

# 1. Reconciliar
psql -v ON_ERROR_STOP=1 -f db/reconciliacion/2026-09-11-produccion-desde-main.sql "$DATABASE_URL"

# 2. Aplicar la línea de esta rama, SALTANDO las diez compartidas y la 0048
for f in db/migrations/0004_bff_session_google.sql \
         db/migrations/0005_role_grant_ambitos.sql \
         db/migrations/00[1-4]*.sql db/migrations/005*.sql; do
  case "$(basename "$f")" in 0048_*) continue;; esac
  psql -v ON_ERROR_STOP=1 -f "$f" "$DATABASE_URL" || break
done
```

El paso 2 de arriba es orientativo: la lista exacta de saltos son las diez que
`origin/main` ya aplicó más la `0048`.

## Paso 3, nuevo desde el 12-09-2026: APUNTAR lo que se aplicó

La `0054` crea `schema_migration`, y a partir de ella una base SÍ puede decir qué
tiene. Pero no se rellena sola: la rellena quien aplica. Después de cada archivo
del paso 2, con el sello que le corresponda en `db/migrations/SELLOS.txt`:

```sh
n=$(basename "$f")
sello=$(awk -v x="$n" '$2==x {print $1}' db/migrations/SELLOS.txt)
psql "$DATABASE_URL" -c "INSERT INTO schema_migration (nombre, sello) VALUES ('$n','$sello') ON CONFLICT (nombre) DO NOTHING"
```

Y las diez que `origin/main` ya había aplicado hay que apuntarlas también, o la
tabla dirá que faltan. Ese es el único momento en toda la vida de esa base en que
se puede escribir su pasado con certeza: después ya no se sabrá.

Si se olvida, la tabla **dice de menos, nunca de más** —está diseñada así—, y la
verdad sigue estando donde está hoy: en comparar esquemas con
`scripts/huella-esquema.sh`.


## Resultado, verificado

Sobre producción reproducida con dos organizaciones sembradas:

```
migraciones que fallan                     0
los 2 registros                            intactos, con name/sigla/región/descripción
crear una organización                     FUNCIONA   (antes: ERROR)
sigla de cinco caracteres                  ACEPTADA   (antes: rechazada)
esquema final                              67 tablas
el mismo construido desde cero             67 tablas
única diferencia                           la columna `name`, conservada
```

`name` se queda **con sus datos**. Este código no la lee, pero borrarla sería
tirar lo que alguien escribió allá, y la instrucción fue conservarlo todo.
