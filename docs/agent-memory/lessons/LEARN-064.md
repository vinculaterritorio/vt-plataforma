---
id: LEARN-064
date: 2026-10-08
task: "Orquestación de #342 y #343 con dos agentes de construcción y otra sesión empujando a main"
component: "db/migrations · .claude/orquestacion.json"
type: RULE
memory: procedimental
title: "Un número de migración se reserva por escrito antes de encargarlo: dos choques en un día por asignarlo de memoria"
status: ACTIVE
confidence: HIGH
tags: [migraciones, orquestacion, numeracion, agentes, reserva]
symptoms:
  - "dos ramas con un fichero db/migrations con el mismo prefijo numérico"
  - "un agente escribe dos migraciones donde se le encargó una"
  - "el orquestador dice «la siguiente libre es la N» sin haber mirado las ramas sin integrar"
references:
  - ".claude/orquestacion.json"
  - "gobernanza/LEDGER.md"
supersedes: []
relations:
  related_to: [LEARN-061, LEARN-063, LEARN-053]
---

# Un número de migración se reserva por escrito antes de encargarlo: dos choques en un día por asignarlo de memoria

## Observation

El 08-10-2026 hubo dos choques de numeración en el mismo día, los dos del
orquestador:

1. Se encargó a un agente «la migración 0086». Otra sesión empujó a `main` su
   propia `0086_ai01_prompt_v2_redaccion_mejorada.sql` mientras tanto. Hubo que
   renumerar la del agente a 0087.
2. Se encargó a un segundo agente «la 0088», dando por hecho que el primero
   usaría sólo la 0087. El primero escribió dos (0087 y 0088). Se vio al mirar
   su árbol, antes de que el segundo escribiera la suya, y se le pasó a 0089.

En los dos casos el número se dio **de memoria**: sin mirar las ramas sin
integrar, sin dejarlo escrito en ningún sitio que otro pudiera leer, y sin
decirle al agente cuántos números tenía.

## Evidence

- `origin/main` traía la 0086 ajena (`04eac4e`) cuando el árbol del orquestador
  aún decía «73 de 73».
- `ls .claude/worktrees/agent-*/db/migrations | grep 008` mostró 0087 y 0088 en
  el árbol del agente de #342 con el de #343 ya encargado para la 0088.
- Ni `scripts/migrar.mjs` ni `check-migraciones-selladas.mjs` ven un número
  repetido entre ramas: sólo miran un árbol.

## Lesson

El número de una migración es un recurso compartido entre todos los que
trabajan a la vez, y el único sitio donde se ve entero —`main` más cada rama sin
integrar— no lo mira nadie por defecto. Asignarlo de palabra es una condición de
carrera. Un agente, además, no sabe que un segundo número no es suyo si nadie se
lo dice.

## Rule

1. **Antes de encargar una migración, se reserva su número por escrito** en
   `.claude/orquestacion.json`, clave `migraciones`: número → issue, quién y
   estado (`reservada`, `escrita`, `en main`). La reserva se confirma y se
   empuja **antes** de lanzar al agente.
2. **El siguiente libre se mide, no se recuerda:** el mayor prefijo entre
   `git ls-tree origin/main db/migrations/`, cada rama sin integrar
   (`git for-each-ref` + `git ls-tree`), los ficheros sin seguimiento de cada
   árbol (`git --no-optional-locks status`) y las reservas ya escritas. Antes
   de mirar `origin/main`: `git ls-remote`, por si otra sesión empujó.
3. **El encargo dice cuántos números tiene el agente** («una, la 00NN») y qué
   hace si necesita otra: se detiene y la pide; no toma la siguiente.
4. **Al entregar, el agente lista las migraciones que escribió.** Quien integra
   compara con la reserva antes de fusionar.
5. Una migración renumerada se vuelve a sellar: el sello es del contenido del
   fichero, pero su nombre va en `SELLOS.txt`.

## Confidence Justification

Dos casos el mismo día, los dos con la misma causa y medidos en el árbol. El
segundo se evitó sólo porque se miró a tiempo, no porque el proceso lo impidiera.

## Invalidation Criteria

Deja de hacer falta si el ejecutor de migraciones o la puerta pasan a rechazar un
número repetido entre ramas, o si el número deja de ser secuencial (por ejemplo,
prefijo por fecha y hora).
