# 07 — Seguridad de datos: RLS, roles y auditoría (D-RLS)

## PREGUNTA

¿Qué impide, en cada tabla, que la Organización A lea o escriba filas de la Organización B?

## CÓMO LEERLO

Primero el mecanismo (un flujo, no un ER). Después la cuenta por tabla: las 47 con RLS y, una por una, las 26 sin RLS con lo que las protege. Una columna `organization_id` sin política **no** es aislamiento: se marca «discriminador sin RLS».

## LEYENDA

`VERIFIED_DB` = catálogo de `vt_dev` · `VERIFIED_CODE` = código citado · `UNKNOWN` = no demostrado · runtime: sólo lo que dice [00 § runtime](00-status.md); el aislamiento por organización no tiene prueba de runtime propia en esta página

## DIAGRAMA — del rol de conexión a las filas visibles

```mermaid
flowchart TB
  L["Conexión como vt_app<br/>tipo: rol login, sin BYPASSRLS"]
  R["SET ROLE vt_app_runtime<br/>db/pool.ts:48"]
  T["withTenantContext<br/>set_config('vt.organization_id', ctx, true)<br/>packages/auth/src/db-context.ts:27"]
  F["vt_current_org()<br/>VOLATILE desde 0049"]
  P["Política de la tabla<br/>USING / WITH CHECK"]
  V["Filas de la organización activa"]
  N["Sin contexto: NULL → 0 filas"]
  H["Tabla hija: EXISTS sobre el padre<br/>(la RLS del padre aplica dentro)"]

  L --> R
  R --> T
  T --> F
  F --> P
  P --> V
  F -->|"sin set_config"| N
  P --> H
```

**FUENTE:** `apps/api/src/db/pool.ts:34-48` · `packages/auth/src/db-context.ts:16-27` · `db/migrations/0003_roles_rls.sql:37-62` · `0049_vt_current_org_volatile.sql` · `generated/rls-inventory.json`

`set_config(…, true)` es local a la transacción: el valor no sobrevive a la conexión devuelta al pool (`audit-guc-leak.test.ts` lo prueba; no se corrió aquí).

## CUENTA (VERIFIED_DB, `vt_dev`)

| Medida | Valor |
|---|---|
| Tablas | 73 |
| Con RLS habilitada | 47 — **las 47 con FORCE** (aplica también al dueño `vt_migrator`) |
| Aisladas directamente por `organization_id = vt_current_org()` | 36 |
| Aisladas vía tabla padre (`EXISTS`) | 11: `agreement_organization`, `agreement_project` (→ `agreement`), `funding_application_item`, `funding_application_party` (→ `funding_application`), `funding_prescreen_criterion` (→ `funding_prescreen`), `internship_assignment` (→ `internship_application`), `internship_checkpoint` (→ `internship_assignment`), `meeting_minutes`, `meeting_participant` (→ `meeting`), `project_member`, `project_organization` (→ `project`) |
| Con RLS pero sin políticas | 0 |
| **Sin RLS** | 26 — 4 con `organization_id` y 22 sin él |
| Políticas | 58 |
| Tablas con `organization_id` | 38 (34 con RLS + 4 sin) |

La matriz completa tabla por tabla (RLS, FORCE, políticas con su `USING`/`WITH CHECK`, grants) está generada: `generated/INVENTARIO.md` → «BD — tablas» y «BD — políticas RLS».

## LAS 26 TABLAS SIN RLS — qué las protege

| Tabla | `organization_id` | Grants a `vt_app_runtime` | Quién escribe (política) | Qué impide A→B | Evidencia |
|---|---|---|---|---|---|
| `membership` | **sí** | INSERT, SELECT, UPDATE | `membership.manage` (5), login/contexto (2), `platform.admin` (1) | **Sólo la aplicación.** 14 consultas `FROM membership`; 7 muestran filtro por `organization_id`/`vt_identity_id` en la misma sentencia; las otras 7: UNKNOWN | lectura estática; `generated/traceability.json` |
| `membership_pendiente` | **sí** | DELETE, INSERT, SELECT, UPDATE | `membership.manage` (4), login (1) | Sólo la aplicación | idem |
| `vt_session` | sí (contexto activo) | INSERT, SELECT, UPDATE | login, logout, contexto | Se accede por hash del sid, nunca por organización | `session.store.ts:337` |
| `session` | sí | DELETE, INSERT, SELECT, UPDATE | nadie (residual, DD-008) | No hay escritor; la lee sólo la exportación ARCOP de la propia identidad | `datos-personales.service.ts:243` |
| `organization` | — | INSERT, SELECT, UPDATE | ficha propia (`organization.manage`), `platform.admin` | Lectura cruzada **intencional** (directorio, 47 rutas la leen). La ficha propia usa `ctx.organizationId` | `organizations.controller.ts:468` |
| `person` | — | INSERT, SELECT, UPDATE | login (JIT), `platform.admin` | Sólo la aplicación; 45 rutas la leen | — UNKNOWN por consulta |
| `vt_identity` | — | INSERT, SELECT | login | Sólo la aplicación | — |
| `authentication_identity` | — | INSERT, SELECT, UPDATE | login | Sólo la aplicación; contiene `email` (PII) | — UNKNOWN por consulta |
| `role_grant` | — | INSERT, SELECT, UPDATE | `membership.manage` | Sólo la aplicación | — |
| `platform_admin`, `platform_admin_pendiente` | — | D/I/S · S | reclamo de plataforma, login | `INSERT … WHERE NOT EXISTS` bajo advisory lock (motivo en `politicas-cableadas.test.ts:51-56`) | VERIFIED_CODE |
| `identity_link_request` | — | INSERT, SELECT, UPDATE | ninguna ruta | — | — |
| `auth_transaction` | — | D/I/S/U | login | Se consume por `state` | VERIFIED_CODE |
| `auth_event` | — | INSERT, SELECT | contexto | Append (sin UPDATE/DELETE) | VERIFIED_DB (grants) |
| `privacy_request` | — | INSERT, SELECT | `self.data.view` | Identidad de la sesión, nunca de un parámetro | `policy.guard.ts:118-139` |
| `security_incident` | — | INSERT, SELECT, UPDATE | `platform.admin` (3) | Guard de plataforma + trigger `security_incident_no_se_reescribe` | VERIFIED_DB |
| `funding_source`, `funding_instrument`, `funding_call` | — | INSERT, SELECT, UPDATE | `funding.manage` (6) | **Catálogo común a propósito**: lo lee cualquiera; escribe sólo `gestor_regional` (servicio) | `funding.service.ts:69-80` |
| `capability_taxonomy` | — | INSERT, SELECT, UPDATE | `platform.admin` (2) | Catálogo común; guard de plataforma | — |
| `indicator_definition` | — | INSERT, SELECT, UPDATE | `platform.admin` (1) | Catálogo común; trigger `indicator_definition_firmada_es_inmutable_trg` | VERIFIED_DB |
| `region`, `comuna` | — | SELECT | nadie (semilla 0057) | Sólo lectura | VERIFIED_DB (grants) |
| `ai_agent` | — | SELECT | nadie | Sólo lectura | VERIFIED_DB (grants) |
| `rate_limit_counter` | — | D/I/S/U | middleware global `guards/limite-de-peticiones.middleware.ts` (sin ruta propia) | Clave por identidad | VERIFIED_CODE |
| `schema_migration` | — | ninguno | ejecutor de migraciones | Inaccesible para el runtime | VERIFIED_DB |

**Respuesta a la pregunta.** En las 47 tablas con RLS, lo que impide A→B es la base (política + FORCE + rol sin BYPASSRLS), independientemente del código. En las 26 restantes lo impide la aplicación o no hay nada que impedir (catálogos comunes, sólo lectura). Los dos puntos donde el aislamiento **depende sólo del código y el dato es de una organización** son `membership` y `membership_pendiente`: son la recomendación nº 1 para una prueba de aislamiento dedicada.

## ROLES POSTGRESQL (VERIFIED_DB)

| Rol | Login | BYPASSRLS | Miembro de | Uso |
|---|---|---|---|---|
| `vt_app` | sí | no | `vt_app_runtime` | conexión de la API; hace `SET ROLE vt_app_runtime` |
| `vt_app_runtime` | no | no | — | rol efectivo de todas las consultas |
| `vt_migrator` | sí | no | — | dueño de las tablas; migraciones |
| `postgres` | sí | **sí** | `vt_migrator` | superusuario local del contenedor; no lo usa la API |

Producción (`vt`): no consultado.

## FUNCIONES Y TRIGGERS

- **3 funciones `SECURITY DEFINER`**: `membership_reactivada_cierra_sustitucion()` (trigger `membership_vuelve_y_cierra_traspaso` en `membership`, escribe en `membership_substitution`), y `audit_membership_update()` / `audit_membership_delete()` de `0064` (triggers `audit_membership_status_changed` y `audit_membership_revoked` en `membership`, escriben en `audit_event` con `actor_identity` NULL). VERIFIED_DB.
- **13 triggers**: 11 reglas de integridad de estado (`challenge_ciclo_de_vida`, jerarquía de `unit`, inmutabilidad de indicadores firmados, incidentes y matrículas cerradas). y los 2 de auditoría de membresías de `0064`.
- `0064_audit_membership_triggers.sql` está aplicada en `vt_dev` desde el 23-09 (antes faltaba, DD-009).
- **`0071_retirar_triggers_de_auditoria_de_membresia.sql` (#252) retira los dos triggers de `0064` y sus funciones.** Su dueño es `vt_migrator`, sujeto a FORCE RLS, así que violaban la política de `audit_event` (500 al revocar o reactivar) y, donde no fallaban, duplicaban la auditoría de la API sin actor y con claves fuera de `CLAVES_DE_DETALLE`. Tras aplicarla quedan 1 función `SECURITY DEFINER` y 11 triggers; las cifras de arriba son del inventario anterior y se actualizan con `pnpm docs:inventario` sobre una base migrada.

## AUDITORÍA (qué deja rastro y dónde)

| Mecanismo | Tabla | Quién escribe | Protección |
|---|---|---|---|
| Eventos de negocio | `audit_event` | la aplicación, en **93 de 211 rutas** (grafo estático) | RLS FORCE por organización; `vt_app_runtime` sólo tiene INSERT y SELECT: append-only por grants |
| Cambio de estado o borrado de una membresía | `audit_event` (`MembershipStatusChanged` y el evento de borrado, `actor_identity` NULL) | triggers de `0064` en `membership`, funciones `SECURITY DEFINER` | se suman a los eventos que escribe la aplicación; con ambos, un revoke puede dejar dos filas (una de la aplicación y otra del trigger): UNKNOWN si es intencional |
| Eventos de acceso | `auth_event` | login y cambio de contexto | INSERT, SELECT |
| Origen de cada campo (manual / IA) | `field_origin` | alta y aplicación de sugerencias | RLS por organización |
| Uso de IA | `ai_interaction`, `ai_suggestion` | estructuración con IA | RLS (directa / vía `need`) |

`audit_event.detail` sólo admite claves de una lista blanca, sin texto libre (`modules/needs/need.service.ts:63-88`, migración `0040_bitacora_sin_texto_libre.sql`).

## FUENTE

`generated/rls-inventory.json` · `generated/db-inventory.json` (`roles`, `grants`, `functions`, `triggers`) · `generated/traceability.json` · archivos citados en cada fila
