---
id: LEARN-060
date: 2026-10-05
task: "Orquestación del 05-10-2026: se publicó en #316 y al dueño un «hueco del bloqueo optimista» que no existía"
component: "orquestación de agentes, comentarios en GitHub, informes al dueño"
type: RULE
memory: procedimental
title: "El hallazgo de un agente no se publica sin leer el código que cita"
status: ACTIVE
confidence: HIGH
tags:
  - agentes
  - evidencia
  - supervision
  - retractacion
symptoms:
  - "un agente constructor informa de un defecto fuera de su encargo, sin prueba que lo reproduzca"
  - "el orquestador copia el hallazgo a una issue o al informe sin abrir el fichero"
  - "un supervisor desmiente el hallazgo leyendo dos líneas"
references:
  - "file:apps/api/src/controllers/needs.controller.ts"
  - "file:apps/api/src/modules/needs/need.service.ts"
  - "file:gobernanza/LEDGER.md"
supersedes: []
relations:
  related_to:
    - LEARN-057
    - LEARN-043
---

# El hallazgo de un agente no se publica sin leer el código que cita

## Observation

El constructor de la parte web de #316 informó, como hallazgo para el API, que
aplicar una sugerencia de IA reescribía un campo de la necesidad sin subir la
versión. El orquestador lo publicó en la issue y se lo contó al dueño como «hueco
real del bloqueo». No había prueba que lo reprodujera y no se abrió el fichero.

## Evidence

- Aplicar una sugerencia llama a `guardarBorrador` (`needs.controller.ts`), cuyo
  `UPDATE` lleva `version = version + 1` (`need.service.ts`). Lo señaló Codex en
  su evaluación; comprobarlo llevó una orden.
- El mismo día, el hallazgo de la carrera en el bloqueo (dos guardados
  simultáneos con la misma versión) sí venía con una prueba que fallaba antes
  del arreglo, y era cierto.

## Lesson

Lo que distingue los dos hallazgos no es quién los dijo sino qué traían: uno,
una prueba en rojo; el otro, una frase. Un agente que trabaja en una capa
describe la otra de memoria. Relatarlo con la misma seguridad que lo medido
convierte una suposición en un hecho publicado.

## Rule

Un hallazgo que llega sin prueba que lo reproduzca se publica como «por
comprobar», o se comprueba antes: se abre el fichero y la línea que cita. Al
dueño se le dice cuál de las dos cosas es. Si resulta falso después de
publicado, se retira en el mismo sitio donde se publicó, diciendo que era falso.

## Confidence Justification

Alta: ocurrió, se desmintió con el código delante y costó una retractación en
dos issues y en el informe al dueño.

## Invalidation Criteria

Ninguno previsto: vale mientras los informes de los agentes lleguen como texto.
