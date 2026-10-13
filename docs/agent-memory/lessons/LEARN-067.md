---
id: LEARN-067
date: 2026-10-09
task: "Concilio del 09-10 sobre las interinas de capacidades, el desfase de producción y el cierre de #67 y #307"
component: "gobernanza/gates · .claude/agents · gobernanza/PROMPT_CONCILIO.md"
type: RULE
memory: procedimental
title: "Las decisiones se toman en concilio de tres etapas: opiniones independientes, revisión cruzada anónima y síntesis; quien preside no opina"
status: ACTIVE
confidence: HIGH
tags: [concilio, decisiones, orquestacion, contra, agentes, gobernanza]
symptoms:
  - "el orquestador escribe una decisión interina sin haber convocado a nadie"
  - "el CONTRA se convoca después de que la pieza está mezclada en main"
  - "un turno termina con «te toca decidir» y una lista de dudas sin tratar"
  - "se le pasa a un agente la hipótesis del orquestador y la devuelve confirmada"
references:
  - "gobernanza/gates/CONCILIO_2026-10-09_ACTA.md"
  - "gobernanza/gates/CONCILIO_2026-10-09_PREGUNTA.md"
  - "gobernanza/gates/CONCILIO_2026-10-09_ETAPA2.md"
  - "gobernanza/PROMPT_CONCILIO.md"
  - "AGENTS.md"
supersedes: []
relations:
  related_to: [LEARN-065, LEARN-060, LEARN-043, LEARN-066]
---

# Las decisiones se toman en concilio de tres etapas: opiniones independientes, revisión cruzada anónima y síntesis; quien preside no opina

## Observation

El 09-10-2026 el orquestador decidió solo cuatro interinas de producto (I-13 a
I-16), el alcance de 21 arreglos, y el cierre de #67 y de la épica #307. El
CONTRA de la pieza de capacidades se convocó cuando ya estaba mezclada en
`main`. El dueño: «Te pedí, encarecidamente, que todo sea decidido en el
concilio», y señaló `karpathy/llm-council` como el modo de hacerlo; después:
«Todas las preguntas que tengas debes primero pasarlas por este concilio de
agentes, y luego resolver».

Convocado con ese método el mismo día, el consejo **no ratificó lo construido**:

- los cinco miembros cambiaron I-13 (el sello sólo se anula si algún valor
  difiere; el código lo anulaba al guardar sin cambiar nada);
- dos leyeron un hueco que el CONTRA de la mañana no había visto: otra gestora
  reescribe una capacidad ajena y valida su propio texto, porque la segregación
  sólo mira quién creó la fila;
- cuatro no encontraron la «vía de plataforma» que un mensaje de la pantalla
  prometía;
- los cinco pidieron reabrir la épica #307, cerrada horas antes.

La revisión cruzada anónima movió votos: los tres que en la etapa 1 querían que
validara la plataforma cambiaron al ver un hecho medido entre etapas (4 gestores
en producción) y el argumento de RLS de otra respuesta. Las cinco revisiones
pusieron primera la misma respuesta, que resultó ser la del CONTRA.

## Evidence

- Acta: `gobernanza/gates/CONCILIO_2026-10-09_ACTA.md` (orden agregado: CONTRA
  1,0; backend 2,0; bi 3,4; ui-ux 3,6; frontend 5,0).
- Coste: diez corridas de agente en sólo lectura, de 34 a 86 segundos y de 55 a
  77 mil tokens cada una.
- Lo que el consejo señaló es lectura de código: las pruebas que lo acrediten
  son la primera tarea que dejó escrita.

## Lesson

Un orquestador que decide y después pide revisión obtiene confirmaciones: quien
revisa parte de lo ya hecho. Preguntar a varios oficios **por separado y antes
de enseñarles nada** saca objeciones distintas, y hacerles juzgar las respuestas
sin saber de quién son separa el argumento de la autoridad. Medir un hecho entre
la primera y la segunda etapa vale más que otra ronda de opinión.

## Rule

1. **Ninguna decisión la toma el orquestador solo:** interinas de producto,
   alcance de un arreglo, cerrar o reabrir una issue, qué se integra y en qué
   orden. Tampoco sus dudas: van al concilio antes de llegar al dueño.
2. **Etapa 1:** la misma hoja a cada miembro por separado y en paralelo
   (`backend`, `frontend`, `bi`, `ui-ux` si toca interfaz, `qa` como CONTRA), en
   sólo lectura. La hoja lleva hechos medidos y opciones en orden neutro, **sin
   la preferencia de quien preside**, y dice que lo ya construido no está
   ratificado. Formato fijo y tope de palabras.
3. **Entre etapas** se mide lo barato que los miembros pidieron y se añade como
   hecho.
4. **Etapa 2:** las respuestas barajadas, como «Respuesta A…E», sin autor. Cada
   miembro las evalúa, da su voto final (puede cambiar) y termina con
   `FINAL RANKING:`. El CONTRA añade su objeción para el acta.
5. **Etapa 3:** quien preside compila: tabla de votos, orden agregado, objeción
   de CONTRA **textual** y cómo se atiende. No añade una posición que nadie del
   consejo dio. Si el CONTRA no objeta, el gate no vale.
6. El acta va a `gobernanza/gates/` y la decisión queda como interina **del
   concilio**, a ratificar por el dueño. Sólo entonces se construye.
7. Lo que sólo el dueño puede hacer (producción, credenciales, P-*) el consejo
   lo **recomienda**.
8. Las dudas se agrupan en una hoja por convocatoria: una ronda por pregunta es
   gasto. Lo que entre en la etapa 2 sin haber pasado por la 1 se anota así en
   el acta.
9. El CONTRA se convoca **antes** de mezclar, no después.

## Confidence Justification

Aplicado el mismo día sobre decisiones reales: cambió una interina, encontró un
hueco de seguridad funcional y revirtió un cierre.

## Invalidation Criteria

Si el dueño cambia la composición del concilio o el método, o si una decisión es
tan pequeña que el dueño la exime por escrito.
