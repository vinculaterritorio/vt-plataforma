---
id: LEARN-069
date: 2026-10-14
task: "#361: el juez de suites SQL deja falsos verdes fuera de las dos suites con mínimo (rescatada del PR #362)"
component: "scripts/juzgar-suite-sql.mjs · db/tests/*.sql"
type: RULE
memory: procedimental
title: "Un juez que elige UN camino según lo que ve en la salida apaga el otro: se juzga todo lo que la suite declara, y lo que tenía que salir se cuenta"
status: ACTIVE
confidence: HIGH
tags: [puerta, juez, suites-sql, falsos-verdes, contra]
symptoms:
  - "una suite cortada entre dos sentencias da verde"
  - "un bloque «DEBE FALLAR» que el motor no rechaza no pone la suite en rojo"
  - "la suite imprime veredictos y bloques y el resumen sólo habla de veredictos"
  - "un FATAL o connection lost en stderr y la puerta en verde"
  - "dos sesiones resuelven la misma issue por separado y llegan dos jueces distintos"
references:
  - "scripts/juzgar-suite-sql.mjs"
  - "scripts/pruebas/juzgar-suite-sql.test.mjs"
  - "gobernanza/gates/CONCILIO_2026-10-13_NOCHE_ACTA.md"
  - "gobernanza/LEDGER.md (L-219)"
supersedes: []
relations:
  related_to: [LEARN-014, LEARN-066, LEARN-067]
---

# Un juez que elige un camino apaga el otro

## Observation

El juez decidía qué comprobar según lo que veía en la salida. Con un solo `PASA` en la salida tomaba el camino de los veredictos y dejaba de mirar los bloques rotulados. Así, en las dos suites que mezclan veredictos y bloques (`archivos-append-only` y `cobertura-territorial`), nadie juzgaba los bloques «DEBE FALLAR/PASAR».

En las 31 suites que no declaraban mínimo, cortar la suite entre dos sentencias no dejaba rastro: no salía ningún error de sintaxis ni ningún FALLA, sólo menos salida.

## Evidence

- Juez de `main`, merge `f2119b14` (L-219):
  - m01 cortada en la línea 118 daba «2 PASA, 0 FALLA» con exit 0; con el juez nuevo es rojo.
  - Quitando una fila de veredicto, el juez anterior dejaba en verde 30 de las 33 suites; el nuevo las pone en rojo las 33 (CONTRA de qa, sobre las salidas reales).
  - Mínimos medidos exactos en las 33 suites: con N, verde; con N+1, rojo.
- El PR #362, de otra sesión, resolvió #361 con un juez distinto. Comparados con 25 casos de salida real de psql 18 (CONCILIO del 14-10, por la tarde):
  - el juez del PR daba VERDE en 10 casos en que el de main daba ROJO con razón, entre ellos m06 y m12 sin su último bloque de RLS;
  - el del PR, en cambio, cerraba dos falsos rojos (H-8, H-9) y juzgaba los ecos en el ARCHIVO.
  - Se quedó el juez de main y se portan esas tres piezas (#363).

## Lesson

Lo que no salió no se ve en la salida. Un juez que sólo mira lo que llegó no distingue «pasó» de «no corrió»: tiene que saber qué debía llegar, y eso sale del archivo (rótulos, mínimo declarado), no de la salida.

Y dos implementaciones de la misma puerta no se comparan por su descripción, sino corriendo las pruebas de cada una contra la otra.

## Rule

**SI** un control decide qué comprobar según lo que encuentra en la salida, **ENTONCES** comprueba siempre todo lo que el archivo declara:

1. Toda suite declara su mínimo (`-- juez: al menos N PASA`, con la forma «en M casos» si es paramétrica); si no lo declara, es roja.
2. Un bloque rotulado cuyo rótulo no salió es rojo.
3. Un corte de la sesión, o un error del propio psql, es rojo siempre.
4. Sólo cuenta como veredicto una fila de una tabla de psql; lo que el autor ESCRIBE (`\echo`, `\qecho`, `\warn`, `\!`, `\i`) se juzga en el archivo.
5. Cada arreglo se acredita con su mutación: la entrada que antes daba el resultado equivocado.
6. El CONTRA corre antes de mezclar (LEARN-067). Si llegan dos versiones de la misma puerta, se miden cruzadas antes de elegir.

**NO aplica** a controles cuya salida está completa por construcción, como un único booleano.

## Confidence Justification

HIGH. Lo midieron dos CONTRA independientes sobre la salida real de PostgreSQL 18, y la puerta da «Todo pasa» con las 33 suites.

## Invalidation Criteria

Si las suites dejan de ser `.sql` interpretadas por psql (por ejemplo, si pasan a un ejecutor que emita veredictos estructurados), la regla 4 deja de aplicar.
