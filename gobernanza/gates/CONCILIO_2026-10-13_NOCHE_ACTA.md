# Acta del concilio — 13-10-2026 (noche) · dudas de #350 y #329

Tres etapas (LEARN-067): opiniones independientes → revisión cruzada anónima →
síntesis de quien preside, que no opina. Miembros: `backend`, `frontend`,
`ui-ux`, `bi` y `qa` en modo CONTRA. Preside: la sesión principal de VS Code.
Tres rondas. **Lo que los miembros afirmaron del código fue lectura; lo que
después se midió está en las issues y en el LEDGER (L-216).**

## Primera ronda — antes de construir (siete preguntas, todas 5 de 5)

| # | Pregunta | Decisión |
|---|---|---|
| P1 | #350 · código cuando la autora intenta revisar | 403 `VT_AUTH_FORBIDDEN`, con comprobación previa en el servidor; el CHECK de la 0036 queda como segunda barrera |
| P2 | #350 · cómo sabe la web si puede decidir | Un booleano y su motivo calculados en el servidor, como en capacidades; no viaja quién lo creó |
| P3 | #350 · la nota al declarar admisible | No se guarda; la pantalla lo dice antes de pulsar |
| P4 | #350 · qué ve la autora | Un aviso en texto con el motivo del servidor; sin controles |
| P5 | #329 · ficha de una necesidad ajena | Sólo lectura estricta: sin edición, sin panel de IA, sin conversión |
| P6 | #329 · de dónde sale «es ajena» | Del contrato: `ownedByActiveOrganization` |
| P7 | ¿Algo bloquea construir? | Nada |

Revisión cruzada: las cinco objeciones quedaron suscritas y pasaron a ser
condiciones. La más grave, 4 de 5 en primer lugar: la rama «inadmisible» no
escribía `reviewed_by`, así que la autora podía declarar inadmisible su propio
desafío. Se confirmó después en rojo (200 y desafío cerrado). Las otras: fallar
cerrado con el campo ausente; partir el e2e de la autorrevisión; sólo `true`
explícito; no rotular el total del listado como propio ni contar ajenas por
organización sin small-N.

## Segunda ronda — tras la primera entrega de #329 (5 de 5 en ambas)

**Rectificación de quien preside:** la hoja de la primera ronda decía en P5 «sin
documentos privados». Era un error, no una decisión: contradecía el aviso que el
producto le da a la empresa al convertir y lo que el API de #327 ya sirve. Lo
detectó el agente constructor.

| # | Pregunta | Decisión |
|---|---|---|
| D1 | Documentos en la ficha ajena | Se muestran en sólo lectura: listar y descargar, sin subir ni borrar |
| D2 | `originalText` de una necesidad ajena | **Interina (I-17), a ratificar por el dueño:** el API responde `null` (y `fieldOrigins` vacío) a quien lee por región; la dueña y el operador que revisa los conservan |

## Tercera ronda — tras el CONTRA de #350 (5 de 5 en ambas)

| # | Pregunta | Decisión |
|---|---|---|
| E1 | Cerrar un desafío propio que está en revisión | Es retirar lo propio y se permite; pantalla e historial lo llaman «retirado por su organización», el dato sale del servidor (`closedAs`) y se avisa antes de pulsar que no se reabre |
| E2 | A quién alcanza «quien presenta no decide» | **Interina (I-18), a ratificar por el dueño:** también a quien registró la necesidad de origen; sin migración; una sola función para el 403 y para la ficha; si la necesidad no se puede leer, se niega |

## Lo que queda para el dueño

- Ratificar I-17 e I-18.
- Si la descarga de un documento de una necesidad ajena debe dejar rastro en la bitácora (hoy no lo deja).
- Quien **envió** el desafío a revisión no entra en E2: no existe `submitted_by`; pide migración.
- Qué decirle a la autora cuando la Secretaría Técnica tiene una sola persona gestora.
- **#359:** en producción la Secretaría Técnica es `estado`, no `operador`; con esos datos nadie puede revisar la admisibilidad.

## Objeción que se mantiene

CONTRA, textual: «(b) va primero porque es la única que deja pasar una escritura
indebida hoy». Quedó corregida y medida en #350.
