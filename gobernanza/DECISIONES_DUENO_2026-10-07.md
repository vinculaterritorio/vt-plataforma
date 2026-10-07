# Decisiones del dueño — 07-10-2026

Lo que el dueño decidió hoy **en sesión** (no en GitHub), con sus palabras.
Asientos: LEDGER L-185 a L-187. Cada una quedó además como comentario en su
issue.

| Decisión | Qué dijo | Qué cambia |
|---|---|---|
| Épicas con todas las hijas cerradas | «Sí, cierra las épicas y continúa con #341» | Cerradas #304, #305 y #308 (completadas) y #4 y #6 (no planificadas: lo que les quedaba dependía de GitHub Actions, descartado en #10). Que el «sí» cubría también #4 y #6 es lectura del agente; se reabren si no era así |
| #282 · huecos de la tabla de administración | «Acepta ambos huecos de #282» | Sin supresión complementaria frente a `/admin/metrics`, y `GET /admin/memberships/audit` se queda como está. Ambos dentro de `platform.admin`. Sin trabajo |
| Lectura de la Secretaría Técnica (0081 y 0082) | «Ratifico la lectura interina de la Secretaría Técnica» | Deja de ser interina: quien revisa la admisibilidad —organización `operador`, misma región si ambas la declaran— lee el desafío, su necesidad de origen y sus documentos sólo con un **envío vigente** (enviado a revisión y sin haber vuelto a borrador). El dueño confirmó después, también en sesión, que la ratificación incluye la 0082: «Sí, la ratificación incluye la 0082». Sin cambio de comportamiento |
| Empuje de `main` | «Empuja main cuando termine #283», y lo mismo para #287, #300, #339, #330 y #337 | Cada pieza se empuja al terminar, revisada por QA y con la puerta completa sin empeorar. Empujar despliega la web; **no** autoriza desplegar el API ni migrar producción |
| Administración de una organización | «No, nadie puede administrar o auto administrar su organización; ese rol y acción sólo queda disponible para la administración» | **Ningún rol de organización administra su propia organización.** Dar, cambiar, revocar o reactivar membresías, invitar, y editar la ficha de la organización quedan sólo para la administración de la plataforma. Hoy `gestor_institucional` y `gestor_regional` sí pueden (`MEMBERSHIP_ADMIN_ROLES` en `policy.guard.ts`): hay que retirárselo, en el API y en la pantalla. Responde la consecuencia abierta de I-4 y cierra de raíz la primera mitad de #342. Que alcance también a las unidades (`unit.manage`) y a las exportaciones de la organización es lectura del agente, a confirmar. Construcción en #342 |
| Cola de construcción | #283 → #287 → #300 → #339 → #330 → #337 | #330 se ata al rol `gestor_institucional` como provisional (pregunta 4 de #325 abierta) |

## Lo que sigue esperando al dueño

- **#325:** las cinco decisiones del brief publicado hoy en la issue.
- **#319:** aceptar o no el riesgo de `braces`. Hoy volvió a tapar un aviso alto nuevo (`sharp`, arreglado en `3a58714`).
- **#320:** D-1 a D-14. **#314:** 24 operaciones del API sin pantalla.
- **#67:** la cuenta de prueba de producción. **#339:** correr `consulta-fk-violadas.sql` en producción (sólo lectura).
- Las dos órdenes de producción: migrar la base y desplegar el API.

## Pendiente de redacción

Los comentarios del código, las pruebas y el contrato que aún dicen «decisión
interina, a ratificar por el dueño» sobre la 0081 y la 0082 se corrigen cuando
termine la pieza #283, que tiene abiertos varios de esos ficheros. El `COMMENT`
de `vt_organizaciones_en_revision()` vive en una migración sellada: no se toca;
si se quiere al día, va en una migración nueva.
