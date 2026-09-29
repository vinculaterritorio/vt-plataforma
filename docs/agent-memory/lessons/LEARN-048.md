---
id: LEARN-048
date: 2026-09-28
task: Datos nivel 2 · D0 — diagnóstico de madurez analítica
component: scripts/verificacion-autoritativa.sh (contar_tablas, huella_rls), apps/api/src/roles-adr043.test.ts
type: RULE
memory: procedimental
title: Un esquema fuera de public escapa a los tres controles de RLS de la puerta
status: ACTIVE
confidence: HIGH
tags:
  - rls
  - multi-tenant
  - gate
  - analytics
  - datos-nivel-2
symptoms:
  - "creo un esquema nuevo (analytics, staging…) y la puerta sigue igual"
  - "una tabla con organization_id fuera de public no mueve contar_tablas ni huella_rls"
references:
  - "file:scripts/verificacion-autoritativa.sh:338-339"
  - "file:scripts/verificacion-autoritativa.sh:357"
  - "file:apps/api/src/roles-adr043.test.ts:73"
  - "file:docs/datos/DIAGNOSTICO_MADUREZ_2026-09-28.md"
supersedes: []
relations:
  related_to:
    - LEARN-007
    - LEARN-014
---

# Un esquema fuera de public escapa a los tres controles de RLS de la puerta

## Observation

Los tres controles que protegen la postura RLS del esquema filtran por `public`:

- `contar_tablas` cuenta `pg_tables WHERE schemaname='public'`.
- `huella_rls` compara `pg_class … WHERE n.nspname='public'` contra `db/huella-rls.txt`.
- `roles-adr043.test.ts` busca «RLS sin FORCE» con `relnamespace = 'public'::regnamespace`.

El prompt de datos nivel 2 pide un esquema `analytics` nuevo. Nada de la puerta lo miraría.

Además, el test de ADR-043 comprueba **RLS ⇒ FORCE**, no «toda tabla con `organization_id` lleva RLS», que es lo que se le atribuía. Hay 40 tablas con `organization_id`, y 4 no tienen RLS por diseño (`membership`, `membership_pendiente`, `session`, `vt_session`).

## Evidence

Validación reproducible del 28-09-2026, sobre un clon de `vt_n2_modulos`. Se añadió `analytics.fact_necesidad` con `organization_id` y **sin RLS**, y se corrieron las consultas literales de los tres controles antes y después:

| Control | Antes | Después |
|---|---|---|
| `contar_tablas` | 75 | 75 |
| filas de `huella_rls` | 75 | 75 |
| RLS sin FORCE (ADR-043) | 2 | 2 |

Los 2 son las tablas del M10 falso, previas a la prueba. Como `vt_app_runtime`, con el tenant `…001` fijado, la tabla nueva devolvió **1 fila de otro tenant**. La puerta habría salido igual de verde o de roja que antes, con una fuga dentro.

## Lesson

Un control que filtra por un nombre de esquema protege ese esquema, no la base. Cuando el esquema crece por un sitio que el filtro no nombra, el control sigue en verde y ya no mide lo que dice medir. Es la misma forma de fallo que LEARN-014: una puerta que no mira no informa.

## Rule

- **Si** una migración crea un esquema nuevo (`analytics` u otro),
- **entonces**, en el MISMO commit, se extienden `contar_tablas`, `huella_rls` (y `db/huella-rls.txt`) y `roles-adr043.test.ts` a ese esquema.
- **Y además** se añade una prueba de ataque en `db/tests/` que lo lea como `vt_app_runtime` con otro tenant fijado.
- **Porque** los tres controles de hoy sólo miran `public`.

## Confidence Justification

HIGH: el filtro está escrito en los tres sitios (archivo y línea) y la fuga se reprodujo en una base real, con el antes y el después medidos. `V-04` de la skill `verificar-datos` detecta ese mismo defecto, y se probó por los dos lados en `pruebas/contratos.test.ts`.

## Application Examples

- D1-1 (`docs/datos/ISSUES_PROPUESTAS.md`) lo lleva como obligación del mismo commit.
- Cualquier esquema auxiliar futuro, como `audit_archive` o `staging`, entra por la misma regla.

## Related Lessons

- [[LEARN-007]]: RLS fail-open por reutilizar el pool.
- [[LEARN-014]]: una puerta que no corre no informa.

## Invalidation Criteria

Deja de ser cierta cuando los tres controles enumeran todos los esquemas no del sistema, o cuando una prueba demuestre que un objeto con `organization_id` fuera de `public` pone la puerta roja.
