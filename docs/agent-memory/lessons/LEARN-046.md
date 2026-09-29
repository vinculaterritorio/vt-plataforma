---
id: LEARN-046
date: 2026-09-29
task: "Memory Graph: ordenar la memoria de agentes para que «no recuerdo» y «no encuentro» sean respuestas distintas"
component: "scripts/memoria.mjs, scripts/retrieve.mjs, docs/agent-memory/"
type: RULE
memory: procedimental
title: "No recuerdo no es lo mismo que no encuentro"
status: ACTIVE
confidence: HIGH
tags:
  - agent-memory
  - retrieval
  - memory-graph
  - falso-verde
symptoms:
  - "la búsqueda en la memoria vuelve vacía y se concluye que no se sabe nada"
  - "una lección citada en un recibo o en el índice dice otra cosa al abrirla"
  - "el índice de lecciones no coincide con los ficheros"
references:
  - "file:scripts/memoria.mjs"
  - "file:scripts/pruebas/memoria.test.mjs"
  - "file:docs/agent-memory/golden/retrieval-set.json"
  - "file:docs/agent-memory/runs/2026-09-29-memory-graph.run.json"
  - "commit:8a271c4"
  - "commit:666c336"
supersedes: []
relations:
  related_to:
    - LEARN-042
    - LEARN-044
  evidence_for:
    - LEARN-044
---

# No recuerdo no es lo mismo que no encuentro

## Observation

El 29-09-2026, `scripts/retrieve.mjs` —el paso RETRIEVE del protocolo L4— devolvía
**0 de 10** en el golden set y **0 de 20** en un set ciego redactado por otro
agente. Leía 9 de 41 lecciones, porque su parser no entendía las listas YAML, y
buscaba la pregunta entera como subcadena literal. Mientras tanto,
`pnpm check:learning` decía «L4-ready». Cada búsqueda vacía se leía como «no hay
lección sobre esto», cuando la lección existía.

El recibo `2026-09-24-check-learning-gate` ya lo había dejado escrito en
`open_findings` («search devuelve [] con las lecciones reales») y nadie lo cerró.

Además, dos lecciones se habían **perdido sin aviso**. Ambas estaban en git y
ninguna búsqueda llegaba a ellas:

- La LEARN-014 original («una puerta que no corre no informa», HIGH) chocó con
  otra LEARN-014 creada en paralelo, y el merge se quedó con la de Lucide. La
  historia simplificada de git ni siquiera muestra la versión perdida: hace falta
  `--all --full-history`. Restaurada como LEARN-044.
- La LEARN-035 original (auditoría de medidas exactas) la aplastó `666c336` al
  mover lecciones de carpeta. La memoria de usuario seguía apuntando a
  «LEARN-035 = auditoría», y ese puntero llevaba a otra cosa. Restaurada como LEARN-045.

## Evidence

- validation: golden set, 10 consultas originales: `retrieve.mjs` 0/10 → `memoria.mjs` 8/10 en el top 3.
- validation: set ciego de 20 positivas y 6 negativas, redactado desde `HEAD` sin ver el motor. `retrieve.mjs` 0/20. Re-medido el 29-09 tras regenerar el índice: `node scripts/memoria.mjs evaluar` → ciego 19/20 en el top 3, recall@3 0,941, MRR 0,852, falso recuerdo 0. La cifra 20/20 y MRR 0,88 era la del autor antes de incorporar LEARN-045 y LEARN-046 al índice.
- validation: la primera medición ciega dio **falso recuerdo 2/6**. Con la cobertura ponderada por información y el umbral 0.45, calibrado SÓLO con los otros splits, quedó en 0/6. Desde ese momento el set ya no es ciego.
- validation: `node --test scripts/pruebas/memoria.test.mjs` 15/15. Mutaciones: aceptar ausencia con nodos ilegibles → falla la prueba 4; devolver lo SUPERSEDED → falla la prueba 8.
- validation: `pnpm memoria:salud` detecta las dos sobrescrituras (014 y 035) y las marca `restaurada: true`.

## Lesson

Una búsqueda que vuelve vacía sin decir **cuánto buscó** convierte «no
encuentro» en «no sé». Son dos afirmaciones distintas:

- **NO_RECUERDO** afirma una ausencia. Sólo vale si se leyeron **todos** los
  nodos de un alcance declarado y ninguno comparte una pista, y aun así se
  limita a ese alcance.
- **NO_ENCUENTRO** admite que puede estar: hay nodos ilegibles, las pistas son
  débiles o faltan términos. Obliga a reformular o a buscar en git.

Es la regla de LEARN-042 (ACREDITADO / FALLA / NO MEDIDO) aplicada a la memoria.

El error inverso es igual de grave. Si el sistema contesta RECUERDO porque tres
palabras genéricas coinciden, confabula: una consulta sobre *hydration* recibía
la lección de `useParams`. Lo que mide si algo se recuerda es cuánta
**información** de la consulta casa, no cuántas palabras.

Por último, la memoria se pierde por los mismos mecanismos que cualquier dato:
IDs asignados a mano que chocan entre ramas, merges que se quedan con un lado y
catálogos copiados a mano que derivan.

## Rule

Si una búsqueda de memoria no devuelve nada útil:
1. Mira el estado. Sólo `NO_RECUERDO`, con `leídos == total`, permite decir «esta memoria no lo sabe».
2. Con `NO_ENCUENTRO`, reformula con el vocabulario sugerido y ejecuta `git log --all -S'<pista>' -- docs/agent-memory`: lo borrado o sobrescrito vive ahí.
3. Si al final la encuentras por otro camino, `pnpm memoria buscar "<tu consulta>" --esperaba LEARN-###` la convierte en caso de regresión del golden set.

Y para no perder memoria:
- Una lección nueva siempre sale de `pnpm memoria nuevo "<título>"`. Asigna el siguiente ID contando la historia de git y nunca pisa un fichero.
- `INDEX.md` se genera (`pnpm memoria:indice`) y nunca se edita a mano.
- Tras un merge que toque `docs/agent-memory/lessons/`, ejecuta `pnpm memoria:salud`: su campo `sobrescritas` compara todas las versiones de cada fichero.

## Confidence Justification

HIGH. Hay medición antes y después sobre un set que no redactó quien construyó el
motor, dos controles de mutación que fallan por su causa y dos pérdidas reales
reconstruidas desde git. Límite declarado: la mitad de los aciertos del set ciego
salen como NO_ENCUENTRO y no como RECUERDO. El sistema es cauto a propósito, y
cada umbral nuevo debe medirse contra el golden set completo.

## Invalidation Criteria

- Una consulta negativa (sin lección que la cubra) responde RECUERDO: falla `memoria.test.mjs`.
- Una lección existente y legible no aparece en el top 3 para una consulta con sus síntomas: regístrala con `--esperaba` y la regla de cobertura queda en entredicho.
- Una búsqueda sobre una memoria con nodos ilegibles responde NO_RECUERDO.

## Actualización 2026-09-29 · el choque se repitió en el LEDGER (UPDATE)

El mismo día, al integrar `origin/main`, el LEDGER tenía L-156 y L-157 escritas por
dos ramas a la vez: cinco entradas para dos números. Se resolvió sin reescribir
nada (L-158 declara cómo citar cada una: L-156@257, L-156@memoria…). La regla de
IDs vale para todo registro correlativo escrito en paralelo, no sólo para las
lecciones: `pnpm memoria nuevo` protege las lecciones; el LEDGER sigue sin
asignador y el riesgo queda abierto.

Y un límite medido del motor: Q002 y Q005 (inglés genérico contra LEARN-008, en
español) siguen fallando aun con síntomas escritos desde la propia lección; sólo
acertaban con síntomas copiados de la consulta, que se descartaron por
sobreajuste. Es el argumento, medido, para la fase de recuperación semántica.
