---
id: LEARN-040
date: 2026-09-28
task: "#252: los triggers de auditoría de 0064 violaban la RLS de audit_event"
component: "db/migrations (audit_event, membership)"
type: RULE
memory: falla
title: "SECURITY DEFINER no salta FORCE RLS si el dueño no es superusuario"
status: ACTIVE
confidence: HIGH
tags:
  - rls
  - triggers
  - auditoria
  - security-definer
references:
  - "issue:#252"
  - "issue:#200"
  - "issue:#254"
  - "pr:#256"
  - "file:db/migrations/0071_retirar_triggers_de_auditoria_de_membresia.sql"
  - "file:db/tests/m01-auditoria-de-membresia.sql"
supersedes: []
symptoms:
  - "new row violates row-level security policy desde un trigger SECURITY DEFINER"
---

# SECURITY DEFINER no salta FORCE RLS si el dueño no es superusuario

## Observation

`0064` añadió triggers `SECURITY DEFINER` que escribían en `audit_event` al revocar o reactivar una membresía; el commit que los introdujo decía «bypass RLS». Pero el dueño de las funciones es `vt_migrator`, que no es superusuario ni tiene BYPASSRLS, y `audit_event` tiene FORCE RLS con `WITH CHECK (organization_id = vt_current_org())`. `withTx` hace el `UPDATE` de `membership` antes de que `registrarEvento` fije el tenant. Resultado: 500 al revocar o reactivar, también en producción, donde el trigger no llegó a escribir ni una fila. Además duplicaban la auditoría que la API ya escribe con actor y `correlation_id`, con claves que `CLAVES_DE_DETALLE` rechaza a propósito.

## Evidence

Validation ejecutada el 28-09-2026:
- `pg_proc`/`pg_roles`: dueño `vt_migrator`, sin superusuario; en `audit_event`, `relforcerowsecurity = t`.
- Suite `m01-auditoria-de-membresia.sql`: 9 pasan y 0 fallan con `0071`; 5 pasan y 4 fallan con `0064` reinstalada (re-medido por el supervisor). La mutación a `USING (true)` pone en rojo los 4 controles negativos.
- QA con Playwright: ANTES, revocar y reactivar daban 500 sin cambiar el estado; DESPUÉS, 200 y 1 fila con actor.
- Puerta: las líneas de RLS sobre `audit_event` pasan de 15 a 0.

## Lesson

`SECURITY DEFINER` ejecuta con los privilegios del dueño; si el dueño está sujeto a FORCE RLS, la política se aplica igual. Un trigger que audita dentro de la base, cuando la aplicación ya audita, crea una segunda fuente de verdad, sin actor y fuera de la lista blanca de privacidad. La prueba que demuestra un defecto de RLS tiene que seguir el camino real de la API. Aquí eso significaba hacer el `UPDATE` sin tenant: con el tenant fijado, el caso ya pasaba antes del arreglo, así que no podía fallar.

## Rule

Antes de dar por buena una función `SECURITY DEFINER` que toca una tabla con RLS:
1. Mide el dueño (`pg_get_userbyid(proowner)`, `rolsuper`, `rolbypassrls`) y si la tabla tiene `relforcerowsecurity`.
2. Reproduce el camino de la API, con o sin tenant según lo que haga `withTx`/`withTenantContext`.
3. Si la API ya audita esa acción, no añadas auditoría en la base.

Jamás se arregla con `USING (true)` ni con BYPASSRLS.
