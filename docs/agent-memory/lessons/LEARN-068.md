---
id: LEARN-068
date: 2026-10-14
task: "#361: el juez de suites SQL deja falsos verdes fuera de las dos suites con mínimo"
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
references:
  - "scripts/juzgar-suite-sql.mjs"
  - "scripts/pruebas/juzgar-suite-sql.test.mjs"
  - "scripts/pruebas/fixtures/juez-corte/"
  - "gobernanza/gates/CONCILIO_2026-10-13_NOCHE_ACTA.md"
supersedes: []
relations:
  related_to: [LEARN-014, LEARN-066, LEARN-067]
---

# Un juez que elige un camino apaga el otro

## Observation

El juez decidía el modo por lo que veía: con un solo `PASA` en la salida tomaba
el «camino de los veredictos» y ya no miraba los bloques rotulados. Las dos
suites mixtas (`archivos-append-only`, `cobertura-territorial`) tenían 12
bloques «DEBE FALLAR/PASAR» que nadie juzgaba. Y en las 31 suites sin mínimo,
cortar entre dos sentencias no deja rastro: no hay error de sintaxis ni FALLA,
sólo menos salida.

## Evidence

- validation: con PostgreSQL 18, `m09-archivo-huerfano-y-actas`, `membership-rls`
  y `la-ficha-exige-region-declarada` cortadas justo antes de un `\echo` de la
  mitad: juez de `origin/main` exit 0; juez nuevo exit 1 («faltan 8 bloques»,
  «faltan 13», «faltan 30»).
- validation: suite que mata su propia conexión (`pg_terminate_backend`), salida
  real en `scripts/pruebas/fixtures/juez-corte/`: main «1 PASA, 0 FALLA» exit 0;
  nuevo rojo con «la suite se cortó».
- Las 8 pruebas `#361` fallan contra el juez de main y pasan con el nuevo.
- `pnpm gate` (SALTAR_APP=1): 33 suites antes y después, todas en verde, cada una
  con su mínimo impreso. `cross-tenant` pasa de 59 a 61 casos: los dos que salían
  por `RAISE NOTICE` no los contaba nadie.
- Repetidos: `ACT-02` salía 30 veces (una por tabla). Contar identificadores
  distintos no nota que falte una tabla; se hicieron únicos (`ACT-02:estado-1:project`).

- CONTRA independiente (agente `backend`, sin la hipótesis del autor), antes de
  mezclar: H-1 bloqueante —seis `\echo` (`:var`, espacios dobles, escape, `-n`,
  eco tras una sentencia, otro metacomando delante) completaban un mínimo de 6
  con exit 0—. Comparar el eco con la salida no bastaba; se cerró mirando el
  ARCHIVO. H-8 y H-9 (falsos rojos) también cerrados; H-2..H-7, H-10, H-11 sin
  riesgo de falso verde nuevo o cubiertos por `pipefail`, anotados en el PR.

## Lesson

Lo que no salió no se ve en la salida. Un juez que sólo mira lo que llegó no
distingue «pasó» de «no corrió»: necesita saber qué tenía que llegar, y eso
sale del archivo (rótulos, mínimo declarado), no de la salida.

## Rule

**SI** un control decide qué comprobar según lo que encuentra en la salida,
**ENTONCES** comprueba todo lo que el archivo declara, siempre:
1. Toda suite declara su mínimo (`-- juez: al menos N PASA` / `… N bloques`).
2. Un bloque rotulado cuyo rótulo no salió es rojo.
3. Un identificador de caso es único: un caso parametrizado lleva el parámetro
   en el identificador, no en el texto.
4. Cada arreglo se acredita con su mutación: la entrada que antes daba verde.
5. Lo que el autor de la suite ESCRIBE (un eco) se juzga en el archivo, no en la
   salida: la salida de un metacomando no es reconocible de forma fiable.
6. El CONTRA corre antes de empujar el PR, no después (LEARN-067).

**NO aplica** a controles cuya salida es completa por construcción (un único
`SELECT` que agrega todo en una fila).
