# Migrar sobre una base que ya tiene datos

Todo lo que hay aquí está **medido el 07-09-2026**, reproduciendo cada fallo
sobre una base construida hasta la 0035 con datos que lo provocan. Los mensajes
de error son literales, copiados de la salida de `psql`.

Sirve para un caso concreto y sólo para ése: **una base que ya lleva datos y va a
subir de versión**. En una base creada desde cero —que es lo que hacen hoy la
verificación autoritativa, las pruebas y cualquier entorno nuevo— nada de esto
pasa, porque no hay filas que puedan estorbar.

## Lo primero, que es lo que quita el miedo

**Una migración que falla no deja nada a medias.** Las 40 van envueltas en
`BEGIN` … `COMMIT`, así que un error revierte el archivo entero. Comprobado
haciendo fallar la 0036 a propósito: después del error, ni sus seis columnas
nuevas ni ninguna de sus restricciones existían en la base. El esquema se queda
exactamente donde estaba y se puede volver a intentar después de arreglar los
datos.

Esto importa porque el esquema es **sólo de ida** (ADR-072): no hay migraciones
de vuelta. Si un fallo dejara la mitad puesta, no habría con qué deshacerla.

## Las dos que pueden fallar, y cómo

### 0036 · el ciclo del desafío

La migración **trae un preflight**, y el preflight **no cubre todos sus
controles**. Comprueba que no queden desafíos en `admissible` ni en `published`
—los dos estados que 0036 redefine—, y avisa con un mensaje escrito. Lo que no
mira es el resto.

Un desafío que ya estuviera en `closed` antes de la 0036 no tiene `closed_at`
—esa columna la crea esta misma migración—, así que rompe
`challenge_cierre_coherente`, que exige que las dos cosas vayan juntas:

```
ERROR:  check constraint "challenge_cierre_coherente" of relation "challenge" is violated by some row
```

El mensaje nombra la restricción y **no dice qué fila**. Ésta es la consulta:

```sql
SELECT id, title, status FROM challenge WHERE status = 'closed';
```

Y el arreglo, antes de migrar: rellenar la fecha de cierre que esas filas nunca
tuvieron. `closed_at` no existe todavía, así que se hace **después** de que la
0036 cree la columna —es decir, se pasa la 0036 dejando esos desafíos en el
estado anterior al cierre, y se cierran otra vez por el producto—. Reabrirlos a
mano en la base para que la migración pase es lo mismo que perder la fecha real
de cierre, que es justo el dato que la restricción existe para no perder.

### 0037 · candidato sólo de desafío enviado

Ésta **no trae preflight**. Añade una foránea compuesta contra
`challenge (id, matchable)`, donde `matchable` es una columna calculada que sólo
vale `true` si el desafío está `published` o `closed`. Cualquier candidato que ya
cuelgue de un desafío en `draft` o `submitted` la rompe:

```
ERROR:  insert or update on table "match_candidate" violates foreign key constraint "match_candidate_desafio_enviado"
DETAIL:  Key (challenge_id, desafio_en_matching)=(00000000-0000-4000-8000-0000000000bb, t) is not present in table "challenge".
```

Aquí el `DETAIL` **sí nombra el desafío**, que es más de lo que da la 0036. La
consulta que los saca todos de una vez:

```sql
SELECT mc.id AS candidato, c.id AS desafio, c.title, c.status
  FROM match_candidate mc
  JOIN challenge c ON c.id = mc.challenge_id
 WHERE c.status NOT IN ('published', 'closed');
```

Y el arreglo depende de qué son esas filas, y eso lo decide quien conoce los
datos, no esta página:

- si el desafío se iba a publicar igual → publicarlo primero, y migrar después;
- si el candidato se sugirió por error sobre un borrador → borrar el candidato,
  que es lo que la 0037 existe para impedir a partir de ahora.

## Por qué el aviso está aquí y no dentro de las migraciones

Las dos están **selladas** (`db/migrations/SELLOS.txt`). Una migración que ya
corrió no se toca, ni para añadirle un preflight ni para corregirle un
comentario, porque el sello no distingue una cosa de la otra —y ésa es
exactamente su virtud—. Añadir el preflight que le falta a la 0037 sería, además,
inútil: para cuando alguien lo escribiera, la 0037 ya habría corrido en las bases
que existen.

Lo que sí queda hecho es que el fallo, cuando ocurra, dure dos minutos en vez de
una tarde: el error es ruidoso, revierte solo, y arriba está la consulta que
nombra las filas.
