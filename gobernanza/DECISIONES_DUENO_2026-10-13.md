# Decisiones del dueño — 13-10-2026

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
