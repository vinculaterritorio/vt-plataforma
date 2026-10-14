# #359 · Ejecución en producción (14-10-2026)

**Autorización del dueño, en sesión:** «sí a #359, reactiva las tres gestor_regional y continúa».

## Antes, medido en sólo lectura

- Organización `de300000-0000-4000-8000-000000000002` (Secretaría Técnica de Vinculación Ñuble), de tipo `estado`.
- Cinco membresías activas: tres `gestor_regional`, una `gestor_institucional` y una `representante_empresarial`.
- Datos de la organización: 2 necesidades (`…0111` y `…0112`, las de D-6), 0 desafíos, 0 capacidades, 0 invitaciones de colaboración y 0 invitaciones de membresía pendientes.
- Organizaciones `operador` en producción: **0**.

## Respaldo y ensayo

- Respaldo: `~/.vinculaterritorio/respaldos/vt-prod-antes-de-359-20261014.dump`, sha256 `fd070246f5fe6d18c03aac0b61713bf5a286a7c5312d6cc84565cdc8c86bbfa5`, 243 tablas, sin `--no-owner`.
- Copia `ensayo_359`, creada con `OWNER vt_migrator`, restaurada con los propietarios de producción.
- Se corrió el guion con `confirmar=si` y el mismo plan que en producción:
  - las 5 membresías, revocadas;
  - `kind`, cambiado a `operador`;
  - las 3 `gestor_regional`, reactivadas;
  - 9 eventos en la bitácora;
  - la postcondición, en verde.
- Bajo `vt_app_runtime`, con el inquilino de la Secretaría y el alcance `admisibilidad`, `vt_organizaciones_en_revision()` devuelve 2 organizaciones. Antes devolvía 0.
- La copia se borró al acabar.

## Producción

El guion es `scripts/datos/359-secretaria-tecnica-a-operador.sql`. Se corrió como superusuario por `ssh vt-pg`, contra la base `vt`, con:

- `reactivar`: `08ce8021-2c31-48e0-aa4a-337f4fc73d08`, `5e7b87b5-af01-42c9-8349-3c52900cfda1` y `9a29ac19-0b94-4a53-8c11-85a1254d38e0`, las tres `gestor_regional`;
- `conservar`: las 2 necesidades, sin tocarlas. Siguen a nombre de la Secretaría y no se comparten (0083 y 0092 sólo leen las de una empresa);
- `actor`: la identidad del dueño como administrador de la plataforma.

Resultado: **COMMIT**.

## Después, medido en sólo lectura

- Organizaciones `operador`: 1.
- Vivas en la Secretaría: 3 `gestor_regional`.
- La `gestor_institucional` (`c412499a…`) y la `representante_empresarial` (`4fd85ac2…`) quedaron revocadas, sin borrarse.
- Necesidades de la Secretaría: 2, sin cambios.
- Eventos de este acto (`correlation_id = datos-359:operador`): 9.
- El disparador `organization_tipo_no_cambia_con_historia` sigue encendido.
- Conteos generales: 3 organizaciones, 15 membresías, 17 necesidades y 9 desafíos, sin cambios.

**Vuelta atrás:** `scripts/datos/359-inverso-operador-a-estado.sql` (sus límites están en la cabecera), o restaurar el respaldo.
