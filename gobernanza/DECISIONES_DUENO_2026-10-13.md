# Decisiones del dueño — 13-10-2026

Lo que el dueño decidió hoy **en sesión** (no en GitHub), respondiendo a un brief con dos
opciones: `gobernanza/propuestas/PROPUESTA_QUIEN_GESTIONA_EL_MATCHING.md`.
Asiento: LEDGER L-214. Pregunta registrada: P-33 (resuelta). Cada decisión quedó además en las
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

---

# Otras decisiones del 13-10-2026 (D-13.1 a D-13.10)

> Restauradas el 13-10 (LEDGER L-215): la mezcla del PR #354 sustituyó este fichero entero y las borró de `origin/main`. El texto es el de `c207e5a`, sin cambios; D-13.9 y D-13.10 se añaden al final.

Dichas en sesión. Asiento: LEDGER L-206.

| # | Decisión | Palabras del dueño | Efecto |
|---|---|---|---|
| D-13.1 | **I-5 e I-6 quedan ratificadas.** Una necesidad ajena se ve desde que está `converted` y sólo dentro de la misma región; el alcance es la región, no un «ecosistema» | «ratifico I-5 e I-6» | #327 deja de ser propuesta: la 0092 se sella y se construyen API, contrato y pruebas |
| D-13.2 | **#337 pasa a la sesión de Claude.** El encargo a Agy (`.claude/encargos/agy-337.md`) queda retirado | «#337 tómala tú» | Un agente `backend` la construye en su árbol; la 0090 sigue reservada para ella. Medido antes: no existía `agy/337` ni nada suyo en el stash; último commit de Agy, 09-10 13:02 |
| D-13.3 | **Excepción de la sesión: hasta tres construcciones independientes a la vez**, cada una en su árbol; un solo integrador; una suite pesada a la vez. No cambia P8 del concilio del 09-10 ni ninguna regla permanente | «autorizo hasta 3 tareas de construcción independientes en paralelo… Es una excepción operativa para esta sesión» | Lanes del 13-10 |
| D-13.4 | **Región no declarada: sin decisión.** Acceso cerrado por defecto; no se inventa política | «sigue sin decisión: acceso cerrado por defecto» | La 0092 exige que las dos organizaciones declaren región y coincidan |
| D-13.5 | **Sin autorización para:** empujar `main`, desplegar, migrar, obtener respaldos de producción ni cerrar issues | — | Las migraciones 0089, 0091 y 0092 no se aplican en producción; su ensayo sobre copia de producción queda NO MEDIDO |

## Lo que la ratificación de I-5 no resuelve

- Quién es «gobierno regional» en los datos: no hay ninguna organización `estado` en la base local. La 0092 deja esa política escrita y sin ejecutar.
- Región sin declarar en una o en las dos organizaciones (D-13.4).
- H-2 del CONTRA de #344: una capacidad rechazada que se edita y se devuelve al mismo texto vuelve a «declarada». Sin decisión; no se construye.
- C-3 y C-7 del CONTRA de #343: si quien invita conserva «Registrar que aceptó», y si hace falta retirar una invitación ya aceptada.
- La nota de respuesta de la invitada no llega a ninguna pantalla de quien invita: entregarla o retirar el campo.

## Añadidas por la tarde del 13-10-2026 (acta: `gobernanza/gates/CONCILIO_2026-10-13_ACTA.md`)

| # | Decisión | Palabras del dueño | Efecto |
|---|---|---|---|
| D-13.6 | **La sesión de Claude resuelve, integra a `origin/main` y cierra #327, #337 y #343.** Quedan revocadas las restricciones de no tocar `main`, no empujar y no comentar ni cerrar en GitHub. Sustituye a D-13.5 en lo que toca a integrar y cerrar | «SÍ debes resolver defectos, corregir código, verificar, integrar a origin/main y cerrar las tareas que cumplan sus criterios. Quedan revocadas las restricciones de "no toca main", "no empuja" y "no comenta ni cierra GitHub".» | Un integrador a la vez, coordinado con la otra sesión por el candado y por `git fetch` |
| D-13.7 | **Migrar producción y desplegar el API mantienen su autorización específica.** No son condición para integrar | «El despliegue del API y las migraciones en producción mantienen su autorización específica; no son condición automática para integrar ni motivo para abandonar el resto.» | Las migraciones 0089, 0092 y 0093 se integran sin aplicarse en producción |
| D-13.8 | **El lote de #344 lo lleva a producción la sesión de VS Code** (`vt-04`) | «pnpm gate corre desde la sesión de VS Code, que lleva este lote hasta producción y cierre» | Esta sesión no migra la 0091, no despliega ni empuja ese lote |

## Decisiones del concilio del 13-10 (tarde), a ratificar por el dueño

- **0093:** la ficha de una necesidad convertida ajena exige, como el listado, que las dos organizaciones declaren región y coincidan (D-13.4 aplicada a la 0083). 5 de 5.
- **Migraciones retenidas:** `migrar.mjs` no aplica en producción lo que figure en `db/migrations/RETENIDAS.txt`; la 0092 entra retenida hasta que #329 esté integrada. 5 de 5.
- **«Recargar es llegar»** en #337: se acepta y queda escrito. 5 de 5.
- **La invitación guarda quién respondió** (de qué lado y qué persona), dentro de la 0089 antes de aplicarla. 5 de 5.
- **Orden de integración:** #337 → #343 → #327. 4 de 5.

## Sigue sin decidir (va al dueño)

- Cómo se identifica al gobierno regional en los datos (hoy: organización `estado` con `gestor_regional`, que incluye a CORFO, SERCOTEC y, en producción, a la Secretaría Técnica).
- Qué puede hacer quien invita con la respuesta de la invitada: registrarla en su nombre, reinvitar tras un rechazo, retirar una aceptada; y si la nota de la invitada se le entrega.
- El candidato cruzado en `match_candidate` (N-2): pide migración nueva y contar antes en producción.

### D-13.9 · Migrar producción y desplegar el API (tarde)

«autorizo migrar producción y desplegar el API cuando pase la puerta». Ejecutada el 13-10 con la puerta en verde sobre `f2ecad0`: migraciones 0089 y 0093 y despliegue del API (LEDGER L-213).

### D-13.10 · La autorización de producción no se extiende

La autorización de D-13.9 cubrió la 0089, la 0093 y su despliegue. **No se extiende a la 0094** (rama `cc/343-relleno`): primero su implementación, revisión, ensayo e integración; después, el plan concreto de aplicación y su propia autorización. La 0092 sigue retenida hasta satisfacer #329.
