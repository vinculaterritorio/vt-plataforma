# 08 — Autenticación y autorización

Dos preguntas distintas, dos diagramas distintos. **Autenticación**: quién eres (identidad + sesión). **Autorización**: qué puedes hacer (política en el guard + contexto de organización + RLS en la base).

Niveles de evidencia: `VERIFIED_CODE` (leído en el código citado) · `VERIFIED_DB` (catálogo de `vt_dev`) · `VERIFIED_TEST` (prueba ejecutada el 23-09: `platform-admin.test.ts` 7/7, `politicas-cableadas.test.ts`, e2e de #168; ver [00](00-status.md)). El login con Google real no se ejecutó.

---

## A. Autenticación

### PREGUNTA

¿Qué pasos ejecuta el código desde «Continuar con Google» hasta tener una identidad en cada petición?

### CÓMO LEERLO

De arriba abajo en el tiempo. Cada mensaje hacia `PostgreSQL` nombra la tabla que se escribe. El navegador nunca habla con la API por otro origen: el front reexpone `/api/v1/*` (`apps/web/src/app/api/v1/[...path]/route.ts`).

### LEYENDA

`->>` petición · `-->>` respuesta · nombres de tabla = escrituras reales trazadas en `generated/api-inventory.json`

### DIAGRAMA

```mermaid
sequenceDiagram
  participant B as Navegador
  participant A as AuthController
  participant G as Google OIDC
  participant D as PostgreSQL
  participant M as RequestContextMiddleware

  B->>A: GET /auth/login
  A->>D: INSERT auth_transaction (state, code_verifier, nonce)
  A-->>B: 302 a Google + cookie PKCE
  B->>G: consentimiento
  G-->>B: 302 /auth/callback?code&state
  B->>A: GET /auth/callback
  A->>D: consume auth_transaction
  A->>G: canje code + code_verifier, verifica id_token
  A->>D: person / vt_identity / authentication_identity (JIT)
  A->>D: membresías e invitaciones pendientes + audit_event
  A->>D: INSERT vt_session (hash del sid)
  A-->>B: Set-Cookie vt_sid (HttpOnly, Lax)
  B->>M: cualquier /api/v1/* con cookie
  M->>D: lee vt_session, platform_admin
  M-->>M: req.context = identidad + contexto
```

### TABLA DE HECHOS (traza con archivo:línea)

| # | Transición | Dónde | Efecto en BD | Evidencia |
|---|---|---|---|---|
| 1 | La pantalla pregunta cómo se entra | `modules/auth/auth.controller.ts:279-290` `providers()` | ninguno | VERIFIED_CODE: devuelve `mode: "google"` o `"mock"`; nunca dos proveedores |
| 2 | Inicio PKCE | `auth.controller.ts:297` `login()` → `guardarTransaccionLogin` (:333) | `INSERT auth_transaction` | VERIFIED_CODE; cookie PKCE (:366); 302 (:374) |
| 3 | Vuelta del IdP | `auth.controller.ts:385` `callback()` → `consumirTransaccionLogin` (:419) | consume `auth_transaction` (un solo uso) | VERIFIED_CODE |
| 4 | Canje y verificación | `auth.controller.ts:473-474` → `packages/auth/src/oauth.service.ts:153` | ninguno | VERIFIED_CODE: `code_verifier` en el canje |
| 5 | Identidad | `auth.controller.ts:496` `resolveOrProvisionIdentity` (`db/identity.repository.ts`) | `person`, `vt_identity`, `authentication_identity` | VERIFIED_CODE + VERIFIED_DB: `UNIQUE (provider, subject)`; la persona se identifica por `vt_identity.id`, nunca por email |
| 6 | Invitaciones | `auth.controller.ts:541` `concederMembresiasPendientes` | `membership`, `membership_pendiente`, `platform_admin(_pendiente)`, `audit_event` | VERIFIED_CODE (grafo estático) |
| 7 | Sesión | `auth.controller.ts:558` → `packages/auth/src/session.service.ts:187-193` | `INSERT vt_session (sid_hash, …)` | VERIFIED_CODE: la cookie lleva el sid; la tabla guarda su hash |
| 8 | Cookie | `auth.controller.ts:585-598` | ninguno | VERIFIED_CODE: `httpOnly: true`, `sameSite: "lax"`, `secure` sólo si `NODE_ENV=production`, `path: "/"` |
| 9 | Cada petición | `request-context/request-context.middleware.ts:148-166` → `auth/session.store.ts:337` `obtener` | lee `vt_session` | VERIFIED_CODE: cookie duplicada `vt_sid=` se rechaza (`readSessionCookie`) |
| 10 | Capacidad de plataforma | `request-context.middleware.ts:188-206` → `isPlatformAdmin` | lee `platform_admin` | VERIFIED_CODE; si la consulta falla, `platformAdmin=false` |
| 11 | Contexto de la petición | `request-context.middleware.ts:218` | ninguno | VERIFIED_CODE: `identityId`, `organizationId`, `membershipId`, `role`, `platformAdmin` salen de la sesión, nunca del cliente (ADR-026) |
| 12 | Salida | `auth.controller.ts:632, 675` | `UPDATE vt_session SET revoked_at` | VERIFIED_CODE |

**Hallazgos**

- **Dos implementaciones sobre la misma tabla `vt_session`**: el login escribe con `packages/auth/src/session.service.ts`; el middleware lee y el cambio de contexto escribe con `apps/api/src/auth/session.store.ts`. Comparten el hash del sid (`session.service.ts:20`). Coherente hoy; es un punto donde un cambio de formato en un lado rompe el otro. VERIFIED_CODE.
- `session` (0008) no la escribe nadie; es residual (DD-008).
- Las variables `AUTH0_*` configuran Google (DD-005).

### FUENTE

`apps/api/src/modules/auth/auth.controller.ts` · `apps/api/src/modules/auth/oidc.config.ts` · `packages/auth/src/{oauth,session}.service.ts` · `apps/api/src/request-context/request-context.middleware.ts` · `db/migrations/0001`, `0004`

---

## B. Contexto activo (puente entre autenticación y autorización)

`POST /api/v1/contexts/actions/activate` (`controllers/context.controller.ts:152`) no lleva política a propósito: es lo que crea el contexto que las demás exigen (`politicas-cableadas.test.ts:41-46`).

| Paso | Dónde | Efecto |
|---|---|---|
| Busca la membresía **dentro de la identidad de la sesión** | `membresiasVigentes` → vista `active_membership` | pedir una membresía ajena es indistinguible de pedir una inexistente |
| Rota el sid y fija el contexto | `rotarYFijar` → `session.store.ts:396` `fijarContexto` | `UPDATE vt_session` (organización, membresía, rol) |
| Recuerda el último contexto | 0048 | `UPDATE membership.last_organization_id` |
| Deja evidencia | `registrarAuthEvent` | `INSERT auth_event`, `INSERT audit_event` |

---

## C. Autorización

### PREGUNTA

¿Qué decide el guard global para cada petición, y qué queda para la base?

### CÓMO LEERLO

Es el orden real de `PolicyGuard.canActivate` (`guards/policy.guard.ts:239-497`), registrado como `APP_GUARD` en `app.module.ts:269`. Cada salida roja es un código de error.

### LEYENDA

rombo = decisión · rectángulo = resultado · la RLS actúa después, dentro de la transacción

### DIAGRAMA

```mermaid
flowchart TB
  R["Petición con req.context"]
  P{"¿el handler declara política?"}
  O["Pasa sin sesión<br/>(13 rutas: 12 públicas + 1 de pruebas)"]
  I{"¿hay identidad?"}
  E401["401 VT_AUTH_REQUIRED"]
  PA{"¿platform.admin?"}
  S{"¿self.data.view?"}
  C{"¿contexto activo con<br/>membresía y rol del catálogo?"}
  AA{"act-as de plataforma?<br/>(inalcanzable hoy)"}
  E403["403 VT_CONTEXT_INVALID /<br/>VT_AUTH_FORBIDDEN"]
  ROL{"¿regla de rol de esa política?"}
  H["Handler → withTenantContext → RLS"]

  R --> P
  P -->|no| O
  P -->|sí| I
  I -->|no| E401
  I -->|sí| PA
  PA -->|"sí: exige fila en platform_admin"| H
  PA -->|no| S
  S -->|sí| H
  S -->|no| C
  C -->|no| AA
  AA -->|"need.view · challenge.view · audit.view"| H
  AA -->|otra| E403
  C -->|sí| ROL
  ROL -->|no cumple| E403
  ROL -->|cumple| H
```

### MATRIZ — quién, qué, sobre qué, dónde

Roles de `membership.role` (CHECK `membership_role_check`): **GI** `gestor_institucional` · **GR** `gestor_regional` · **RE** `representante_empresarial`. `platform_admin` **no es un rol**: es una fila en la tabla `platform_admin` (capacidad), y `platform.admin` no exige contexto.

| Política | Quién pasa el guard | Rutas (lectura/escritura) | Recurso | Enforcement |
|---|---|---|---|---|
| `need.create` | RE | 1 (0/1) | necesidad | guard `policy.guard.ts:450` + RLS `need` |
| `need.update`, `need.convert`, `challenge.create` | RE, GI | 4 + 1 + 8 | necesidad, desafío | guard :464 + RLS |
| `challenge.review` | GR, GI | 1 | desafío | guard :482 + CHECK `challenge_revision_no_es_autorrevision` (por identidad; no se esquiva cambiando de contexto) |
| `membership.manage`, `organization.manage` | **ningún rol** (#342, decisión del dueño del 07-10-2026): sólo quien administra la plataforma (`ctx.platformAdmin`) con esa organización como contexto activo. Hasta #342, GI y GR | 10 + 2 | membresías (dar, cambiar rol, revocar, reactivar, sustituir, invitar; invitaciones pendientes, historial de sustituciones, buscador de personas), ficha y cobertura de la organización del contexto | guard `administraLaOrganizacion` (`ROLES_DE_ORGANIZACION_QUE_ADMINISTRAN`, vacía) + RLS donde la tabla la tiene (`membership` tiene RLS FORCE desde `0073`, ver 07). Sin segunda barrera en la base para «sólo plataforma»: la RLS de `membership` mira la organización, no quién escribe |
| `membership.view` | GI, GR, y quien administra la plataforma | 1 (lectura) | lista de quienes integran la organización del contexto (`GET /admin/memberships`) | guard (`MEMBERSHIP_VIEW_ROLES`); interina de #342 |
| `unit.manage` | GI, GR | 2 | unidades | guard (`UNIT_ADMIN_ROLES`); #342 no la toca: que la decisión del dueño alcance a las unidades está «a confirmar» |
| `need.export`, `challenge.export` | GI, GR | 1 + 1 | catálogo completo | guard :403 |
| `organization.export` | GI | 1 | copia completa de la organización | guard :388 |
| `funding.manage` sobre el catálogo común (fuentes, instrumentos, convocatorias) | el guard deja pasar a cualquier rol; **el servicio sólo a GR de una organización `operador`** (#342: el rol solo no basta; GR es también el rol de un organismo del Estado) | 6 de las 15 rutas `funding.manage` | `funding_source`, `funding_instrument`, `funding_call` (sin `organization_id`; RLS forzada desde la `0088`) | servicio: `modules/funding/funding.service.ts` `exigirQuienMantieneElCatalogo` (rol **y** `ctx.organizationKind`) + políticas de la `0088`, que sólo dejan escribir con el inquilino de una organización `operador` |
| `organization.create` | — | 0 | — | **retirada** del catálogo del guard el 28-09-2026 (#257), junto con el alta duplicada de `organizations.controller.ts`, el último handler que la usaba. El alta de organizaciones va sólo por `platform.admin` (`POST /admin/organizations`) |
| 29 políticas restantes (`*.view`, `*.manage`, `*.record`, `*.apply`, `*.publish`, `project.*`) | GI, GR o RE con contexto activo | 142 | su módulo | guard (sólo contexto) + RLS del módulo; **sin diferencia por rol** |
| `platform.admin` | identidad con fila en `platform_admin` | 20 (7 lectura/13 escritura) | organizaciones, personas, plataforma | guard :293 + comprobaciones en `platform-admin.controller.ts` |
| act-as (plataforma observando una organización) | **nadie, hoy**: el guard lo contempla (:327-355, sólo `need.view`, `challenge.view`, `audit.view`), pero `POST /admin/organizations/:id/actions/act-as` responde siempre 403 (`platform-admin.controller.ts:603`) y el CHECK `vt_session_contexto_coherente` impide una sesión con organización y sin membresía | 0 | — | rama inalcanzable (VERIFIED_CODE + VERIFIED_DB) |
| `self.data.view` | cualquier identidad autenticada, con o sin contexto | 1 | datos propios (ARCOP) | guard :313; la identidad sale de la sesión, nunca de un parámetro |
| sin política | cualquiera, sin sesión | 12 públicas + 1 de pruebas (eran 14 hasta #346: salieron el estado y el reclamo de plataforma) | salud, login, contexto | lista con motivo en `politicas-cableadas.test.ts` (`SIN_POLITICA`) |

Modelo: **mixto**. RBAC por política en el guard + atributo de contexto (organización activa) + ABAC en la base (RLS por `vt_current_org()`, CHECK por identidad). Conteos por política: `generated/INVENTARIO.md` → «API — rutas por política».

**Límite del default-deny.** `canActivate` empieza con `if (!requiredPolicy) return true`: un handler sin `@RequirePolicy` queda abierto sin sesión. La otra mitad del default-deny es `politicas-cableadas.test.ts`, que recorre el router real y exige política o motivo escrito. El inventario confirma **0 rutas abiertas sin justificar** (VERIFIED_CODE).

**NEEDS_DECISION:** `POST /internships/assignments/:id/checkpoints` escribe con `internship.view` (DD-013).

### FUENTE

`apps/api/src/guards/policy.guard.ts` · `apps/api/src/app.module.ts:269` · `apps/api/src/politicas-cableadas.test.ts` · `generated/api-inventory.json` · CHECK de `membership` y `challenge` en `generated/db-inventory.json`
