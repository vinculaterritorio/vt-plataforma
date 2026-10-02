---
id: LEARN-053
date: 2026-10-02
task: "#302: el runbook de migraciones no decía que el migrador no puede borrar recibos (despliegue del 01-10-2026, L-171)"
component: "db/migrations (schema_migration), scripts/migrar.mjs, docs/operaciones"
type: RULE
memory: falla
title: "El rol que migra no es dueño de toda la base: una migración que borra recibos se ensaya sobre una copia con los propietarios de producción"
status: ACTIVE
confidence: MEDIUM
tags:
  - migraciones
  - produccion
  - despliegue
  - permisos
  - recibos
  - runbook
  - falso-verde
symptoms:
  - "permission denied for table schema_migration al aplicar una migración como vt_migrator"
  - "migrar.mjs se detiene a mitad en producción con varias migraciones ya aplicadas"
  - "una migración pasa en pnpm gate y en local y falla en producción por permisos"
  - "el ensayo de migrar.mjs sale limpio y la aplicación real falla"
  - "producción tiene una tabla vt_schema_migration que ninguna migración crea"
references:
  - "issue:#302"
  - "issue:#117"
  - "file:docs/operaciones/RUNBOOK_MIGRACIONES_PRODUCCION.md"
  - "file:db/migrations/0072_retira_m10_falso.sql"
  - "file:db/migrations/0056_registro_adhoc_obsoleto.sql"
  - "file:scripts/migrar.mjs"
  - "file:postgres-init/00-vt-roles.sql"
supersedes: []
relations:
  related_to:
    - LEARN-040
    - LEARN-042
---

# El rol que migra no es dueño de toda la base: una migración que borra recibos se ensaya sobre una copia con los propietarios de producción

## Observation

En el despliegue del 01-10-2026 (L-171) la `0072_retira_m10_falso.sql` hace
`DELETE FROM schema_migration` para retirar dos recibos con sello `'0'`. En
producción `schema_migration` es del superusuario y `vt_migrator`, el rol con el
que corre `scripts/migrar.mjs`, no puede borrar en ella. Con el ejecutor como
migrador la corrida se habría detenido en la 0072 con cuatro migraciones ya
aplicadas y apuntadas.

Nada de lo que estaba en verde lo veía:

- `pnpm gate` aplica las migraciones sobre una base vacía, donde `vt_migrator`
  crea y posee todo.
- En local `vt_migrator` es dueño de la base entera (`postgres-init/00-vt-roles.sql`).
- `migrar.mjs` sin `--aplicar` no ejecuta SQL: lista qué falta y compara sellos.
- El runbook del 29-09 hacía el respaldo con `--no-owner`, que borra justo el
  dato que decide.

Lo atrapó aplicar el plan sobre una copia local del respaldo con los
propietarios de producción.

## Evidence

`gobernanza/LEDGER.md` L-171: respaldo
`vt-prod-antes-de-0065-0075-20261001.dump` (sha256 `7073847c…`, 76 tablas);
ensayo completo sobre una copia local del respaldo con los propietarios de
producción; 0072 a mano como superusuario con su recibo; 0065, 0069, 0070, 0071,
0073, 0074 y 0075 con `migrar.mjs` como `vt_migrator`; producción con 66 de 66
recibos y `pnpm vigilar` en `api=97e40dcb main=97e40dcb`.

No quedó guardada en el repositorio la salida del ensayo ni el error literal de
permisos: esta lección se apoya en el asiento del LEDGER y en la issue #302.

## Lesson

Quién es dueño de cada tabla es parte del estado de producción, igual que los
datos. Una base levantada desde cero no lo reproduce, porque ahí todo es del
migrador. Una migración que escribe en el registro de recibos, o en cualquier
tabla que alguien creó a mano como superusuario, sólo se prueba de verdad contra
una copia que conserve esos dueños.

## Rule

Antes de aplicar migraciones en producción se sigue
`docs/operaciones/RUNBOOK_MIGRACIONES_PRODUCCION.md`: respaldo **sin**
`--no-owner`, restauración en una instancia desechable con los mismos roles,
comprobación de que dueños y permisos de la copia son los de producción, y el
plan entero aplicado ahí con el mismo rol y el mismo orden. Lo que el migrador no
puede hacer se aplica a mano como superusuario **con su recibo y el sello de
`SELLOS.txt`**; el resto, con `migrar.mjs` como `vt_migrator`. Un ensayo de
`migrar.mjs` limpio no cuenta como ensayo de permisos.

## Confidence Justification

MEDIUM: ocurrió una vez, con una migración, y el ensayo lo detuvo antes de
producción. La regla se dedujo de ese caso y de leer `migrar.mjs` y la 0072; no
se ha vuelto a ejercitar, y el ensayo sobre la copia no está automatizado.

## Invalidation Criteria

Deja de valer si `schema_migration` pasa a ser de `vt_migrator` en producción (o
se le concede `DELETE`) y ninguna otra tabla queda a nombre del superusuario, o
si `migrar.mjs` incorpora un ensayo que ejecute las migraciones dentro de una
transacción revertida con el rol real.
