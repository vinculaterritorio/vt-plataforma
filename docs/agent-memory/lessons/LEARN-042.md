---
id: LEARN-042
date: 2026-09-28
task: "#236: el vigía daba «al día» sin haber medido el commit del API"
component: "scripts/vigilar-produccion.mjs"
type: RULE
title: "Tres estados en toda verificación: ACREDITADO, FALLA y NO MEDIDO"
status: ACTIVE
confidence: HIGH
tags:
  - vigilancia
  - produccion
  - falso-verde
  - qa-adversarial
references:
  - "issue:#236"
  - "issue:#237"
  - "file:scripts/vigilar-produccion.mjs"
  - "file:scripts/pruebas/vigilar-produccion.test.mjs"
  - "file:docs/operaciones/CI-LOCAL.md"
supersedes: []
---

# Tres estados en toda verificación: ACREDITADO, FALLA y NO MEDIDO

## Observation

`pnpm vigilar` salía con 0 e imprimía «Producción responde y está al día» sin haber podido leer el commit del API (Railway sin enlazar, log sin la marca `[build]`). Había 8 caminos a falso verde. Tras el primer arreglo, un agente QA/CONTRA encontró 8 ataques más:
- una marca de otro entorno;
- un SHA sin delimitar;
- un `git diff` sin `cwd` que daba `[]`;
- 5xx contados como «ruta presente»;
- una redirección a un `/login` de otro origen;
- secretos sin tapar;
- «no pude mirar» presentado como «está mal»;
- el vigía borraba su propia prueba: sus 51 líneas por ejecución empujaban la marca `[build]` fuera de las últimas 500.

## Evidence

Validation del 28-09-2026:
- La suite nueva sobre el código viejo da 14 en rojo; tras el arreglo, 49/49 en el vigía y 8/8 en la sonda (re-medido por el supervisor).
- Mutaciones de control: quitar el filtro `entorno=production` y contar un 5xx como ruta presente ponen pruebas en rojo.
- En producción, el vigía nuevo detectó que el API corre `e243c6e`, con ficheros del API sin desplegar; el viejo lo daba por «al día».

## Lesson

Una verificación de dos estados (ok o fallo) convierte todo lo que no pudo mirar en ok. Los catch que registran «~ no medido» sin afectar al código de salida son falsos verdes. Y una herramienta de vigilancia hay que atacarla: la primera versión «honesta» todavía tenía 8 huecos, que sólo salieron al intentar engañarla a propósito.

## Rule

Toda puerta o vigía:
- Tiene tres estados por comprobación. Sale con 0 sólo si todo está ACREDITADO, con 1 si hay alguna FALLA y con 2 si sólo hay NO MEDIDO, con una última línea `NO ACREDITADO: <fuente> — <por qué>`.
- Trata una excepción o un plazo vencido como NO MEDIDO, nunca como ok.
- Tiene la lógica del veredicto en una función pura, con las consultas inyectables, para probarla sin red.
- Se ataca con un agente QA/CONTRA antes de darla por cerrada («¿qué haría falso este verde?»).
- Declara lo que no puede ver: una vuelta atrás desde el panel de Vercel o de Railway.

## Actualización 2026-09-29 · #239

Decisión de consolidación: UPDATE. El control de SESSION_STATE reutiliza la regla
de tres estados. QA reprodujo dos defectos: Git ausente se clasificaba como FAIL
y una referencia `rama_e0` contradictoria en la raíz quedaba fuera del recorrido.
Tras corregirlos, su batería independiente pasó de 19/21 a 21/21.

Regla ampliada: en validadores recursivos, probar el mismo dato contradictorio
en raíz y anidado; excluir sólo campos canónicos exactos. Una dependencia no
ejecutable impide medir, no demuestra una contradicción del documento. Las refs
locales de PR prueban identidad local, nunca el estado remoto abierto o fusionado.

Evidencia: `scripts/pruebas/check-session-state.test.mjs` y
`gobernanza/evidencia/issue-239/`; fuente QA original en `F:/Code/qa-239/`.
