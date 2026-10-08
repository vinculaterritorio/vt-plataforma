# 07 — Seguridad de datos: RLS, roles y auditoría (D-RLS)

## PREGUNTA

¿Qué impide, en cada tabla, que la Organización A lea o escriba filas de la Organización B?

## CÓMO LEERLO

Primero el mecanismo (un flujo, no un ER). Después la cuenta por tabla: las 51 con RLS y, una por una, las 22 sin RLS con lo que las protege. Una columna `organization_id` sin política **no** es aislamiento: se marca «discriminador sin RLS».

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

## CUENTA (VERIFIED_DB, `vt_dev`, 05-10-2026, `main` en `93d44b0`, 71 migraciones)

Entre paréntesis, lo que este documento decía con el inventario del 23-09 (58 migraciones). La auditoría #298 midió el 03-10, con 67 migraciones, 48 tablas con RLS y 65 políticas (`docs/datos/MODELO_REAL_2026-10-03/`).

| Medida | Valor |
|---|---|
| Tablas | 73 |
| Con RLS habilitada | 51 — **las 51 con FORCE** (aplica también al dueño `vt_migrator`) (47) |
| Aisladas directamente por `organization_id = vt_current_org()` | 37 (36; entra `membership`) |
| Aisladas vía tabla padre (`EXISTS`) | 11: `agreement_organization`, `agreement_project` (→ `agreement`), `funding_application_item`, `funding_application_party` (→ `funding_application`), `funding_prescreen_criterion` (→ `funding_prescreen`), `internship_assignment` (→ `internship_application`), `internship_checkpoint` (→ `internship_assignment`), `meeting_minutes`, `meeting_participant` (→ `meeting`), `project_member`, `project_organization` (→ `project`) |
| Con RLS y condición que no es el tenant | 3: `security_incident`, `capability_taxonomy`, `indicator_definition` (`0079`; autoridad `vt_alcance_de_plataforma()`) (0) |
| Con RLS pero sin políticas | 0 |
| **Sin RLS** | 22 — 3 con `organization_id` (`membership_pendiente`, `session`, `vt_session`) y 19 sin él (26: 4 y 22) |
| Políticas | 84 (58) |
| Tablas con `organization_id` | 38 (35 con RLS + 3 sin) |

La matriz completa tabla por tabla (RLS, FORCE, políticas con su `USING`/`WITH CHECK`, grants) está generada: `generated/INVENTARIO.md` → «BD — tablas» y «BD — políticas RLS».

## LAS 22 TABLAS SIN RLS — qué las protege

Hasta el 23-09 eran 26. Salieron de esta lista cuatro, que hoy tienen RLS forzada y se describen en la sección siguiente: `membership` (`0073`, `0075`) y `security_incident`, `capability_taxonomy`, `indicator_definition` (`0079`). El 08-10 salen otras tres con la `0088` (#342): `funding_source`, `funding_instrument` y `funding_call`, que siguen leyéndose desde cualquier contexto pero ya sólo se escriben con el inquilino de una organización `operador`; su fila se conserva abajo, corregida, hasta que esta tabla se rehaga. Los grants y los conteos de rutas de las filas que siguen son los del inventario del 23-09 y no se volvieron a contrastar fila a fila; los vigentes están en `generated/INVENTARIO.md`.

| Tabla | `organization_id` | Grants a `vt_app_runtime` | Quién escribe (política) | Qué impide A→B | Evidencia |
|---|---|---|---|---|---|
| `membership_pendiente` | **sí** | DELETE, INSERT, SELECT, UPDATE | `membership.manage` (4) —desde #342, sólo quien administra la plataforma—, login (1) | Sólo la aplicación | idem |
| `vt_session` | sí (contexto activo) | INSERT, SELECT, UPDATE | login, logout, contexto | Se accede por hash del sid, nunca por organización | `session.store.ts:337` |
| `session` | sí | DELETE, INSERT, SELECT, UPDATE | nadie (residual, DD-008) | No hay escritor; la lee sólo la exportación ARCOP de la propia identidad | `datos-personales.service.ts:243` |
| `organization` | — | INSERT, SELECT, UPDATE | ficha de la organización del contexto (`organization.manage`: desde #342, sólo quien administra la plataforma), `platform.admin` | Lectura cruzada **intencional** (directorio, 47 rutas la leen). La ficha usa `ctx.organizationId` | `organizations.controller.ts:468` |
| `person` | — | INSERT, SELECT, UPDATE | login (JIT), `platform.admin` | Sólo la aplicación; 45 rutas la leen | — UNKNOWN por consulta |
| `vt_identity` | — | INSERT, SELECT | login | Sólo la aplicación | — |
| `authentication_identity` | — | INSERT, SELECT, UPDATE | login | Sólo la aplicación; contiene `email` (PII) | — UNKNOWN por consulta |
| `role_grant` | — | INSERT, SELECT, UPDATE | `membership.manage` | Sólo la aplicación | — |
| `platform_admin`, `platform_admin_pendiente` | — | S · S (desde la `0087`, #342; antes D/I/S y S + UPDATE de dos columnas) | login, y sólo con un otorgamiento pendiente para ese correo verificado (el reclamo de plataforma se retiró en #346) | **La base lo impide**: `vt_app_runtime` no tiene `INSERT` ni `DELETE` sobre `platform_admin` ni puede reabrir un pendiente consumido. La capacidad la da `vt_conceder_plataforma_pendiente()` (SECURITY DEFINER, dueño `vt_migrator`; las tablas que toca no llevan RLS, LEARN-040), que sólo consume un pendiente vivo que registró operación. Ninguna fila nueva nace con `origen = 'reclamo'` (disparador `platform_admin_sin_reclamo_nuevo`). Que el correo esté verificado lo afirma quien llama | VERIFIED_TEST (`plataforma-sin-reclamo-http.test.ts`, `db/tests/plataforma-solo-por-su-funcion.sql`) |
| `identity_link_request` | — | INSERT, SELECT, UPDATE | ninguna ruta | — | — |
| `auth_transaction` | — | D/I/S/U | login | Se consume por `state` | VERIFIED_CODE |
| `auth_event` | — | INSERT, SELECT | contexto | Append (sin UPDATE/DELETE) | VERIFIED_DB (grants) |
| `privacy_request` | — | INSERT, SELECT | `self.data.view` | Identidad de la sesión, nunca de un parámetro | `policy.guard.ts:118-139` |
| `funding_source`, `funding_instrument`, `funding_call` | — (RLS **forzada** desde la `0088`, #342) | INSERT, SELECT, UPDATE | `funding.manage` (6) | **Catálogo común a propósito**: lo lee cualquiera. Escribe sólo `gestor_regional` de una organización `operador`: el rol y el tipo los exige el servicio (`exigirQuienMantieneElCatalogo`), y el tipo además la base —política con `vt_inquilino_mantiene_el_catalogo_de_financiamiento()`—. Hasta #342 bastaba el rol, en cualquier organización | `funding.service.ts`, `db/tests/m13-el-catalogo-lo-escribe-la-secretaria-tecnica.sql` |
| `region`, `comuna` | — | SELECT | nadie (semilla 0057) | Sólo lectura | VERIFIED_DB (grants) |
| `ai_agent` | — | SELECT | nadie | Sólo lectura | VERIFIED_DB (grants) |
| `rate_limit_counter` | — | D/I/S/U | middleware global `guards/limite-de-peticiones.middleware.ts` (sin ruta propia) | Clave por identidad | VERIFIED_CODE |
| `schema_migration` | — | ninguno | ejecutor de migraciones | Inaccesible para el runtime | VERIFIED_DB |

## LAS CUATRO QUE DEJARON DE ESTAR SIN RLS (VERIFIED_DB, `pg_policies` de `vt_dev`, 05-10-2026)

| Tabla | Políticas | Qué deja pasar | Migración |
|---|---|---|---|
| `membership` | 7: INSERT, UPDATE y DELETE con `organization_id = vt_current_org()`; cuatro de SELECT (la propia organización, las propias de la identidad con `vt_current_identity()`, las de coejecutoras con `vt_coejecuta_con_el_inquilino()`, y todas con `vt_alcance_de_plataforma()`) | escribir, sólo en la organización del contexto; leer, por cuatro caminos explícitos | `0073`, `0075` |
| `security_incident` | 4: SELECT, INSERT y UPDATE con `vt_alcance_de_plataforma()`; una `ALL` para el rol `vt_migrator` | sólo la administración de plataforma | `0079` |
| `capability_taxonomy`, `indicator_definition` | 4 cada una: SELECT abierto (`USING (true)`, catálogo común a propósito, motivo en la cabecera de `0079`); INSERT y UPDATE con `vt_alcance_de_plataforma()`; una `ALL` para `vt_migrator` | leer, cualquiera; escribir, sólo plataforma | `0079` |

Además, `need` y `challenge` ya no tienen una sola política: a la de tenant se suman lecturas cruzadas por política (`need_la_lee_quien_revisa_su_desafio`, `need_convertida_la_lee_la_universidad`, `challenge_lo_lee_quien_revisa_admisibilidad`) y una de UPDATE (`challenge_lo_decide_quien_revisa_admisibilidad`), de `0081`–`0083`. El texto de cada una está en `generated/INVENTARIO.md` → «BD — políticas RLS».

**Respuesta a la pregunta.** En las 51 tablas con RLS, lo que impide A→B es la base (política + FORCE + rol sin BYPASSRLS), independientemente del código. En las 22 restantes lo impide la aplicación o no hay nada que impedir (catálogos comunes, sólo lectura). El punto donde el aislamiento **depende sólo del código y el dato es de una organización** es `membership_pendiente` (hasta `0073` lo era también `membership`).

## ROLES POSTGRESQL (VERIFIED_DB)

| Rol | Login | BYPASSRLS | Miembro de | Uso |
|---|---|---|---|---|
| `vt_app` | sí | no | `vt_app_runtime` | conexión de la API; hace `SET ROLE vt_app_runtime` |
| `vt_app_runtime` | no | no | — | rol efectivo de todas las consultas |
| `vt_migrator` | sí | no | — | dueño de las tablas; migraciones |
| `postgres` | sí | **sí** | `vt_migrator` | superusuario local del contenedor; no lo usa la API |

Producción (`vt`): no consultado.

## FUNCIONES Y TRIGGERS

- **Hoy (05-10-2026): 24 funciones propias, 1 `SECURITY DEFINER` (`membership_reactivada_cierra_sustitucion`, dueño `vt_migrator`) y 13 triggers** — 4 en `unit`, 3 en `challenge`, y uno en `membership`, `challenge_taxonomy`, `indicator_definition`, `security_incident`, `training_enrollment` y `training_gap` (`pg_trigger` de `vt_dev`). Los tres puntos siguientes son el inventario del 23-09 y se conservan como historia.
- **3 funciones `SECURITY DEFINER`** (23-09): `membership_reactivada_cierra_sustitucion()` (trigger `membership_vuelve_y_cierra_traspaso` en `membership`, escribe en `membership_substitution`), y `audit_membership_update()` / `audit_membership_delete()` de `0064` (triggers `audit_membership_status_changed` y `audit_membership_revoked` en `membership`, escriben en `audit_event` con `actor_identity` NULL). VERIFIED_DB.
- **13 triggers** (23-09; coincide en número con hoy, no en composición): 11 reglas de integridad de estado (`challenge_ciclo_de_vida`, jerarquía de `unit`, inmutabilidad de indicadores firmados, incidentes y matrículas cerradas). y los 2 de auditoría de membresías de `0064`.
- `0064_audit_membership_triggers.sql` está aplicada en `vt_dev` desde el 23-09 (antes faltaba, DD-009).
- **`0071_retirar_triggers_de_auditoria_de_membresia.sql` (#252) retira los dos triggers de `0064` y sus funciones.** Su dueño es `vt_migrator`, sujeto a FORCE RLS, así que violaban la política de `audit_event` (500 al revocar o reactivar) y, donde no fallaban, duplicaban la auditoría de la API sin actor y con claves fuera de `CLAVES_DE_DETALLE`. Tras aplicarla quedaron 1 función `SECURITY DEFINER` y 11 triggers (lo que midió la auditoría #298 el 03-10); `0081` y `0082` añadieron después dos triggers en `challenge`.

## AUDITORÍA (qué deja rastro y dónde)

| Mecanismo | Tabla | Quién escribe | Protección |
|---|---|---|---|
| Eventos de negocio | `audit_event` | la aplicación, en **93 de 211 rutas** (grafo estático) | RLS FORCE por organización; `vt_app_runtime` sólo tiene INSERT y SELECT: append-only por grants |
| Cambio de estado o borrado de una membresía (**retirado por `0071`; ya no existe en la base**, fila histórica del 23-09) | `audit_event` (`MembershipStatusChanged` y el evento de borrado, `actor_identity` NULL) | triggers de `0064` en `membership`, funciones `SECURITY DEFINER` | se suman a los eventos que escribe la aplicación; con ambos, un revoke puede dejar dos filas (una de la aplicación y otra del trigger): UNKNOWN si es intencional |
| Eventos de acceso | `auth_event` | login y cambio de contexto | INSERT, SELECT |
| Origen de cada campo (manual / IA) | `field_origin` | alta y aplicación de sugerencias | RLS por organización |
| Uso de IA | `ai_interaction`, `ai_suggestion` | estructuración con IA | RLS (directa / vía `need`) |

`audit_event.detail` sólo admite claves de una lista blanca, sin texto libre (`modules/needs/need.service.ts:63-88`, migración `0040_bitacora_sin_texto_libre.sql`).

## FUENTE

`generated/rls-inventory.json` · `generated/db-inventory.json` (`roles`, `grants`, `functions`, `triggers`) · `generated/traceability.json` · archivos citados en cada fila
