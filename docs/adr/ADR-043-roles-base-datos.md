# ADR-043 — Roles de base de datos y separación de privilegios

- **Estado:** Aceptado
- **Fecha:** 2026-08-17
- **Decisores:** Data Architect · DevSecOps
- **Origen:** Architecture Baseline V1.0 §74 (ADR 043); Paquete Coordinado §V, WP08
- **Requisitos:** VT-SEC-ADM-003 · VT-SEC-SDLC-001 · VT-SEC-CONF-001

## Contexto

La RLS sólo protege si el rol que ejecuta las consultas no puede evadirla. En PostgreSQL, tanto un superusuario como el **propietario de la tabla** la evaden salvo que se declare `FORCE ROW LEVEL SECURITY`. Además, el DMR prohíbe cuentas administrativas compartidas y no atribuibles.

## Decisión

Se definen dos roles con propósitos separados, y ninguno es superusuario:

| Rol | Uso | Privilegios |
|---|---|---|
| `vt_migrator` | Sólo migraciones, desde CI | DDL sobre el esquema; propietario de las tablas |
| `vt_app_runtime` | Sólo la aplicación en ejecución | `SELECT`, `INSERT`, `UPDATE`, `DELETE` sobre las tablas; **sin** `BYPASSRLS`, sin DDL |

La aplicación **nunca** se conecta como `vt_migrator`. Las migraciones **nunca** corren con `vt_app_runtime`.

Como las tablas pertenecen a `vt_migrator`, todas las tablas con datos de tenant declaran `FORCE ROW LEVEL SECURITY`, de modo que la política se aplique incluso a su propietario.

Las credenciales viven en Secret Manager y jamás en el repositorio (VT-SEC-SECRET-001).

## Consecuencias

**Positivas.** Una vulnerabilidad de inyección en la aplicación no puede alterar el esquema ni desactivar políticas. Cada operación es atribuible a un rol con propósito único.

**Negativas.** Dos juegos de credenciales que rotar y una configuración de permisos que mantener en cada migración. Se automatiza con `db/migrations/0003_roles_rls.sql`.

## Verificación

`db/tests/cross-tenant.sql` comprueba que `vt_app_runtime` no puede ejecutar DDL ni evadir RLS. En CI se verifica además que la cadena de conexión de la aplicación no corresponde a `vt_migrator`.

## Nota del 07-10-2026 — el propietario bajo RLS forzada (#339)

Que `vt_migrator` sea propietario de las tablas no lo exime de las políticas
cuando la tabla lleva `FORCE ROW LEVEL SECURITY` (ADR-042): sin inquilino
fijado ve 0 filas, y una clave foránea que añada queda «validada» sin haber
mirado ninguna. La regla que se sigue de ahí, y el control que la impone, están
en la nota del mismo día de ADR-042.
