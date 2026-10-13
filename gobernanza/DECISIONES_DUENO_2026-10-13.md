# Decisiones del dueño — 13-10-2026

Lo que el dueño decidió hoy **en sesión** (no en GitHub), respondiendo a un brief con dos
opciones: `gobernanza/propuestas/PROPUESTA_QUIEN_GESTIONA_EL_MATCHING.md`.
Asiento: LEDGER L-206. Pregunta registrada: P-33 (resuelta). Cada decisión quedó además en las
issues #351, #352 y #353, y como comentario en #343 y #331.

## La decisión

Pregunta: ¿quién inicia y gestiona el matching (buscar universidades, armar lista corta e
invitar) de un desafío ya admisible y enviado a matching por su empresa?

| Decisión | Qué eligió | Qué cambia |
|---|---|---|
| Quién gestiona el matching | «A · Secretaría Técnica» | La organización `operador` (`gestor_regional`) propone, pasa a lista corta, descarta e invita. La empresa conserva sólo el acto de abrir su desafío (`send-to-matching`, RF-008, P0). Hoy lo gestiona la empresa dueña (`0014_matching.sql:179,183`) |
| Regla si el operador es también oferente | «Sin regla por ahora» | **No se escribe regla de conflicto.** Si la organización designada es una universidad con capacidades, nada le impide proponerse a sí misma. Se revisa **antes** de designarla |
| Qué ve la empresa del proceso | «Lista corta e invitaciones» | Lee los candidatos en lista corta y el estado de cada invitación. **No ve** a los descartados |

Las respuestas son las opciones de una pregunta cerrada, no frases libres del dueño. Cada
opción estaba descrita en el brief, con sus consecuencias.

## Piezas derivadas

| Issue | Pieza | Peso | Depende de |
|---|---|---|---|
| #351 | Acceso aditivo: el operador actúa sobre candidatos e invitaciones de desafíos publicados de su región (patrón 0081, `vt.alcance`) | L | — |
| #352 | Web: herramienta para la ST, lectura para la empresa, respuesta para la universidad | M | #351; coordina con #343 |
| #353 | El corte: `match.manage` a `gestor_regional`, la empresa pierde la escritura, se reescribe el flujo principal de la puerta | L | #351 y #352 |
| #343 | La universidad invitada ve el desafío y responde. **Ya existía; no cambia de criterio.** Rama `claude/343`, PR #349 | L | — |
| #331 | Lectura del gobierno regional (GORE). Su criterio «`match.manage` sigue siendo de quien busca» pasa a significar la Secretaría Técnica | L | #325 |

Orden: #343 → #351 → #352 → #353. El corte va último porque es la única pieza que puede romper
un flujo que hoy funciona.

## Supuestos del agente que el dueño no cubrió

Se asumieron para poder escribir las issues. Son interinos y, por la regla del 09-10, pasan por
el concilio antes de construirse.

1. **Candidatos «propuestos» que aún no están en lista corta:** la empresa no los ve (lectura
   estricta de «lista corta e invitaciones»). Si el dueño quiere otra cosa, es una línea en la
   política de #353.
2. **Alcance:** la decisión habla del desafío de una empresa. Se asumió que vale para todo
   desafío publicado de la región, también el de una universidad. Si una universidad ha de
   gestionar el matching de sus propios desafíos, es otra decisión.
3. **Qué lee el operador además del desafío** (necesidad de origen, documentos): sólo lo que la
   pantalla pida y se mida (#351, punto 3).
4. **Lo que ve GORE** queda como en I-10: sólo procesos que llegaron a invitación. Es menos de
   lo que ve la empresa; no hay conflicto.

## Lo que sigue abierto

- **Conflicto del operador.** Decidido «sin regla por ahora»; es un riesgo vivo mientras la
  primera alternativa para Operador Regional en Ñuble sea una universidad (Estrategia §5.9).
- **Cuello de botella.** En el corpus sembrado hay una sola organización `operador` y su única
  persona es también gestora institucional en UnACh (comentario de `policy.guard.ts` junto a
  `CHALLENGE_REVIEW_ROLES`; 0081 dice «hoy una sola»). Con la decisión, si esa persona no está,
  ningún desafío avanza. **NO MEDIDO en producción:** cuántas personas tiene hoy la Secretaría
  Técnica allá.
- **Pregunta 7 de P-32** (qué ve el gobierno de los matches y si la universidad ve aquéllos donde
  su capacidad es candidata): **no se contesta aquí.**
- **Tablero:** #351, #352 y #353 quedaron en `Todo`.

## Cómo se obtuvo

Se le preguntó al dueño directamente. La regla del 09-10 («todo se decide en el concilio; las
preguntas pasan primero por él», L-205) **no se aplicó**: la sesión trabajaba sobre un árbol
85 commits detrás de `origin/main` y no la había leído. La respuesta es del dueño y manda; no
se construyó nada. Si quiere pasarla por el concilio antes de construir, está a tiempo: ninguna
de las tres issues está tomada.

## Qué NO se hizo

- No se construyó nada, no se migró nada, no se empujó `main`, no se cerró ninguna issue.
- El registro está en la rama `registro/matching-secretaria-tecnica-13-10` y en el PR #354, **sin
  mezclar**. Mezclar a `main` despliega la web: es un acto aparte y necesita su orden.
