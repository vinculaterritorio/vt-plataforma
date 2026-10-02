---
id: LEARN-055
date: 2026-10-02
task: "Ensayo de las migraciones 0076, 0079 y 0081 sobre una copia local con propietarios de producción (runbook #302)"
component: "docs/operaciones/RUNBOOK_MIGRACIONES_PRODUCCION.md, scripts/migrar.mjs, PostgreSQL (pg_database_owner)"
type: RULE
memory: falla
title: "Clonar la copia de producción con TEMPLATE cambia el dueño de la base y el ensayo deja de ser fiel"
status: ACTIVE
confidence: MEDIUM
tags:
  - migraciones
  - produccion
  - ensayo
  - permisos
  - falso-rojo
  - runbook
symptoms:
  - "permission denied for schema public al aplicar como vt_migrator una migración que crea una función"
  - "la migración pasa en la copia original del respaldo y falla en un clon de esa copia"
  - "has_schema_privilege('vt_migrator','public','CREATE') da false en la copia y true en producción"
references:
  - "file:docs/operaciones/RUNBOOK_MIGRACIONES_PRODUCCION.md"
  - "file:scripts/migrar.mjs"
  - "file:db/migrations/0081_admisibilidad_la_revisa_la_secretaria_tecnica.sql"
supersedes: []
relations:
  related_to:
    - LEARN-053
    - LEARN-040
---

# Clonar la copia de producción con TEMPLATE cambia el dueño de la base y el ensayo deja de ser fiel

## Observation

Para ensayar sin gastar la copia `vt_ensayo_prod`, se clonó con `CREATE DATABASE
vt_tmp_ensayo TEMPLATE vt_ensayo_prod` como superusuario. La 0081 falló en el
clon con `permission denied for schema public` al crear su primera función. En
la copia original pasaba.

## Evidence

- Clon con `TEMPLATE` sin `OWNER`: `pg_database.datdba = postgres`;
  `has_schema_privilege('vt_migrator','public','CREATE') = false`; 0076 y 0079
  aplican, la 0081 falla.
- Clon con `TEMPLATE vt_ensayo_prod OWNER vt_migrator`: `CREATE = true`; las tres
  aplican, 69 recibos, conteos de datos iguales.
- Producción, medida el 02-10-2026 en transacción de sólo lectura: dueño de la
  base `vt_migrator`, `schema_migration` de `postgres`, el migrador crea en
  `public` y no borra recibos.

## Lesson

En PostgreSQL 15+ el esquema `public` es de `pg_database_owner`: quién puede
crear objetos en él lo decide **quién es el dueño de la base**, no un GRANT que
viaje en el volcado. Una copia cuyas tablas tienen los dueños correctos pero
cuya base es de otro rol da un rojo que producción no daría —o, al revés, un
verde que no merece—.

## Rule

Una copia para ensayar se crea con `OWNER vt_migrator` (o el dueño que tenga la
base de producción ese día), sea restaurando o clonando. Antes de creerle al
ensayo se comparan TRES cosas con producción, no dos: dueño de cada tabla,
permisos del migrador sobre `schema_migration` y **dueño de la base**
(`has_schema_privilege(..., 'public', 'CREATE')`).

## Confidence Justification

MEDIUM: reproducido en los dos sentidos el mismo día y contrastado con
producción en sólo lectura. No se probó en otra versión de PostgreSQL.

## Invalidation Criteria

Si el runbook pasa a automatizar la copia (guion que restaure y compare dueños),
la regla vive en ese guion. Si producción cambia el dueño de la base, cambia el
valor, no la regla.
