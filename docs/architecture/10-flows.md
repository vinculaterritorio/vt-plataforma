# 10 — Flujos críticos y D-CADENA (del caso de uso a la fila)

## Universo y selección

El universo son **115 rutas de escritura** en 35 controladores de producción (`generated/api-inventory.json`). Por volumen: financiamiento 24 rutas, proyectos 16, formación 16, plataforma 15, convenios 14, desafíos 12, prácticas 12, membresías 11; el resto ≤ 8.

Se detallan 8 flujos. El criterio no es el volumen, es qué explica la plataforma: (a) la cadena de entrada que toda operación necesita, (b) el recorrido necesidad → desafío del slice VS-01, que es el único con reglas de rol propias en el guard, (c) los dos puntos donde el control no está sólo en el guard (revisión: CHECK por identidad; alta de organización: capacidad de plataforma, con el antecedente de #209), y (d) el derecho de acceso, que es la única política sobre uno mismo.

| # | Flujo | Ruta | Por qué |
|---|---|---|---|
| F1 | Login | `GET /auth/login` → `GET /auth/callback` | toda sesión nace aquí → [08 §A](08-auth-authz.md) |
| F2 | Activar contexto | `POST /contexts/actions/activate` | fija la organización que usa la RLS → [08 §B](08-auth-authz.md) |
| F3 | Crear necesidad | `POST /needs` | única entrada de necesidades; sólo `representante_empresarial` |
| F4 | Estructurar con IA y aplicar | `POST /needs/:id/actions/structure-with-ai`, `…/apply-suggestion` | IA con persona en el circuito |
| F5 | Convertir en desafío | `POST /needs/:id/actions/convert` | cruza dos tablas en una transacción |
| F6 | Revisar admisibilidad | `POST /challenges/:id/actions/review` | regla de rol + CHECK de la base por identidad |
| F7 | Alta de organización | `POST /admin/organizations` | capacidad de plataforma, no rol; tuvo un handler duplicado hasta #209 |
| F8 | Derecho de acceso (ARCOP) | `GET /mis-datos-personales` | política sobre uno mismo, sin contexto |

Los 107 flujos de escritura restantes tienen su cadena ruta → tablas escritas → auditoría en `generated/INVENTARIO.md` («API — rutas»).

---

## F3 — Crear necesidad

### PREGUNTA

¿Qué pasa, hasta la fila, cuando una empresa registra una necesidad?

### CÓMO LEERLO

Tiempo de arriba abajo. Cada participante es una capa real con su archivo en la tabla de trazabilidad.

### LEYENDA

`->>` llamada · `-->>` respuesta · `Note` = regla que actúa ahí

### DIAGRAMA

```mermaid
sequenceDiagram
  participant U as /needs/new
  participant C as services/needs.ts
  participant N as NeedsController
  participant G as PolicyGuard
  participant S as need.service
  participant D as PostgreSQL

  U->>C: createNeed(input)
  C->>N: POST /needs
  N->>G: need.create
  Note over G: sólo representante_empresarial
  G-->>N: pasa
  N->>S: crearNecesidad(tx, ctx, input)
  S->>D: set_config vt.organization_id
  S->>D: INSERT need (organization_id de ctx)
  Note over D: RLS WITH CHECK organization_id = vt_current_org()
  S->>D: INSERT audit_event NeedCreated
  N->>D: INSERT field_origin (manual)
  N-->>C: 201 necesidad
```

**Tira de impacto:** `INSERT need` → `INSERT audit_event` (`NeedCreated`) → `INSERT field_origin`. Nada más.

| Capa | Dónde |
|---|---|
| UI | `apps/web/src/app/(protected)/needs/new/page.tsx` |
| Cliente API | `apps/web/src/services/needs.ts:126` |
| Ruta y handler | `apps/api/src/controllers/needs.controller.ts:287` `createNeed` |
| Autorización | `guards/policy.guard.ts:450-462` |
| Servicio | `modules/needs/need.service.ts:154-171` `crearNecesidad` → `audit` (alias de `auditar`, :89-130) |
| Tablas | `need` (RLS FORCE), `audit_event` (RLS FORCE, append-only por grants), `field_origin` (RLS) |
| Prueba que la ejercita | referenciada en tests HTTP (`m03-necesidades-http.test.ts` y otras); no ejecutadas aquí |

**FUENTE:** `generated/api-inventory.json` (ruta `POST /api/v1/needs`)

---

## F4 — Estructurar con IA y aplicar la sugerencia

### PREGUNTA

¿Dónde queda la sugerencia de la IA y qué cambia en la necesidad cuando la persona la aplica?

### CÓMO LEERLO

Dos peticiones separadas: pedir una sugerencia **no** toca la necesidad; aplicarla sí.

### LEYENDA

`->>` llamada · `-->>` respuesta

### DIAGRAMA

```mermaid
sequenceDiagram
  participant U as /needs/[id]
  participant N as NeedsController
  participant A as Adaptador IA
  participant D as PostgreSQL

  U->>N: POST structure-with-ai
  N->>D: lee need, file_asset, ai_agent
  N->>A: mock por defecto / Gemini si está configurado
  A-->>N: sugerencia
  N->>D: INSERT ai_interaction, ai_suggestion, audit_event
  N-->>U: sugerencia (sin aplicar)
  U->>N: POST apply-suggestion (texto tal como quedó)
  N->>D: lee ai_suggestion
  N->>D: UPDATE need, INSERT field_origin, audit_event
  N-->>U: necesidad actualizada
```

**Tira de impacto.** Pedir: `INSERT ai_interaction`, `INSERT ai_suggestion`, `INSERT audit_event`; `need` no se toca. Aplicar: `UPDATE need` → `INSERT field_origin` → `INSERT audit_event`.

| Capa | Dónde |
|---|---|
| Cliente API | `services/needs.ts:140` (pedir), `:162` (aplicar) |
| Handlers | `needs.controller.ts:408` `structureWithAi`, `:568` `applySuggestion` (política `need.update`: RE, GI) |
| Proveedor | `modules/ai/ai.registry.ts` — mock por defecto; `AI_KILL_SWITCH` apaga todo. Qué proveedor corre en producción: UNKNOWN |

**FUENTE:** `generated/api-inventory.json`

---

## F5 — Convertir necesidad en desafío

### PREGUNTA

¿Qué filas cambian al convertir una necesidad en desafío?

### CÓMO LEERLO

Una sola transacción; si algo falla, no queda ni el desafío ni el cambio de estado.

### LEYENDA

`->>` llamada · `Note` = regla

### DIAGRAMA

```mermaid
sequenceDiagram
  participant U as /needs/[id]
  participant N as NeedsController
  participant S as need.service
  participant D as PostgreSQL

  U->>N: POST /needs/:id/actions/convert
  Note over N: need.convert (RE, GI)
  N->>S: convertirEnDesafio(tx, ctx, id, input)
  S->>D: UPDATE need SET status = converted
  S->>D: INSERT challenge (need_id, organization_id de ctx)
  S->>D: INSERT audit_event
  N-->>U: 201 desafío en borrador
```

**Tira de impacto:** `UPDATE need.status` → `INSERT challenge` → `INSERT audit_event`. Cliente: `services/needs.ts:176`. Handler: `needs.controller.ts:672`. Servicio: `need.service.ts:373`.

**FUENTE:** `generated/api-inventory.json`

---

## F6 — Revisar admisibilidad de un desafío

### PREGUNTA

¿Qué impide que alguien apruebe su propio desafío?

### CÓMO LEERLO

Dos controles independientes: el guard mira el **rol**; la base mira la **identidad**. Cambiar de contexto esquiva el primero, no el segundo.

### LEYENDA

`Note` = control

### DIAGRAMA

```mermaid
sequenceDiagram
  participant U as /challenges/[id]
  participant C as ChallengesController
  participant G as PolicyGuard
  participant D as PostgreSQL

  U->>C: POST /challenges/:id/actions/review
  C->>G: challenge.review
  Note over G: sólo gestor_regional o gestor_institucional
  C->>D: UPDATE challenge (reviewed_by, status)
  Note over D: CHECK reviewed_by <> created_by
  Note over D: trigger challenge_el_ciclo_lo_manda_el_motor
  C->>D: INSERT audit_event
  C-->>U: desafío revisado o error del motor
```

**Tira de impacto:** `UPDATE challenge` → `INSERT audit_event`. Cliente: `services/challenges.ts:119`. Handler: `challenges.controller.ts:180`. CHECK `challenge_revision_no_es_autorrevision` y `challenge_admisible_lleva_revision` (VERIFIED_DB). **Ninguna prueba HTTP referencia esta ruta** (inventario).

Límite de producto anotado en el guard (`policy.guard.ts:206-223`): `gestor_regional` no puede revisar desafíos de otra organización porque la RLS de `challenge` sólo muestra la propia; una organización con un único gestor no puede sacar un desafío de revisión.

**FUENTE:** `generated/api-inventory.json` · `generated/db-inventory.json`

---

## F7 — Alta de organización

### PREGUNTA

¿Quién puede dar de alta una organización y qué queda escrito?

### CÓMO LEERLO

Es una acción de plataforma: la autoriza la capacidad `platform.admin` (fila en `platform_admin`), no un rol de membresía, y no exige contexto de organización.

### LEYENDA

`->>` llamada · `Note` = regla

### DIAGRAMA

```mermaid
sequenceDiagram
  participant U as /admin/organizations
  participant G as PolicyGuard
  participant P as PlatformAdminController
  participant D as PostgreSQL

  U->>G: POST /admin/organizations (legalName, kind)
  Note over G: platform.admin: exige fila en platform_admin
  G->>P: createOrg
  Note over P: kind contra el CHECK de organization, comuna opcional
  P->>D: INSERT organization
  P->>D: INSERT audit_event
  P-->>U: 201 organización
```

**Tira de impacto:** `INSERT organization` → `INSERT audit_event`. Cliente: `apps/web/src/services/platform.ts:82`. Handler: `platform-admin.controller.ts:326`. Evidencia de ejecución: `platform-admin.test.ts` caso (7) y el e2e «dar de alta una organización» (`modulo-a-gd1a.spec.ts`), verdes el 23-09.

Hasta #209 había un segundo handler para la misma ruta (`AdminMembershipsController.createOrganization`) que Express atendía primero y que denegaba siempre; se retiró, y `politicas-cableadas.test.ts` impide que vuelva a haber dos handlers para un mismo método y ruta.

**FUENTE:** `generated/api-inventory.json` · `apps/api/src/controllers/platform-admin.controller.ts`

---

## F8 — Derecho de acceso a los datos propios

### PREGUNTA

¿Qué reúne el sistema cuando una persona pide sus datos, y qué deja registrado?

### CÓMO LEERLO

Política sobre uno mismo: exige identidad, no contexto. La identidad sale de la sesión.

### LEYENDA

`->>` llamada

### DIAGRAMA

```mermaid
sequenceDiagram
  participant B as Persona autenticada
  participant C as DatosPersonalesController
  participant D as PostgreSQL

  B->>C: GET /mis-datos-personales
  Note over C: self.data.view: sin contexto
  C->>D: lee 14 tablas de la identidad de la sesión
  C->>D: INSERT privacy_request
  C-->>B: datos propios
```

**Tira de impacto:** 14 lecturas (`person`, `vt_identity`, `authentication_identity`, `membership`, `organization`, `role_grant`, `platform_admin`, `vt_session`, `session`, `auth_event`, `identity_link_request`, `capability`, `training_enrollment`, `internship_application`) → `INSERT privacy_request`. **No escribe `audit_event`** (el registro va a `privacy_request`). Handler: `datos-personales.controller.ts:63`. **Ninguna página del front la llama** (inventario web).

**FUENTE:** `generated/api-inventory.json` · `generated/web-inventory.json`

---

## Escrituras que no dejan `audit_event` (25 de 114)

Estado: NEEDS_DECISION (DD-022). Grafo estático; runtime no verificado. Eran 26 de 115 hasta #346, que retiró el reclamo de plataforma (escribía `platform_admin` y `auth_event`, no `audit_event`); el universo de 115 que abre este documento todavía lo cuenta.

| Módulo | Rutas |
|---|---|
| Convenios | `POST /agreements/:id/projects`, `DELETE /agreements/:id/projects/:projectId` |
| Taxonomía | `POST /capability-taxonomy`, `PATCH /capability-taxonomy/:id/parent` |
| Financiamiento | `POST /funding/applications/:id/items`, `PATCH /funding/applications/:id/items/:itemId`, `POST /funding/applications/:id/parties`, `DELETE /funding/applications/:id/parties/:organizationId/:role` |
| Incidentes | `POST /admin/incidents`, `POST /admin/incidents/:id/actions/decide-notification`, `POST /admin/incidents/:id/actions/set-status` |
| Indicadores | `POST /indicators/definitions/:code/actions/sign`, `POST /indicators/measurements` |
| Prácticas | `POST /internships/opportunities/:id/applications`, `POST /internships/applications/:id/actions/discard`, `POST /internships/assignments/:id/checkpoints`, `POST /internships/assignments/:id/actions/close` |
| Conocimiento | `PATCH /knowledge/assets/:id`, `POST /knowledge/assets/:id/lessons` |
| Matching | `POST /collaboration-invitations/actions/expire-overdue` |
| Reuniones | `POST /meetings/:id/participants` |
| Plataforma | `POST /admin/organizations/:id/actions/act-as` (403 siempre), `POST /admin/persons/:id/actions/deactivate`, `POST /admin/persons/:id/actions/reactivate` |
| Sesión | `POST /auth/logout` |

## Trazabilidad inversa (tabla → caso de uso)

Generada para las 73 tablas: `generated/ATLAS.md`, ficha de cada tabla (líneas `ESCRIBEN`, `LEEN`, `PÁGINAS`), y `generated/traceability.json`. Resultado: 64 tablas tienen al menos una ruta que las escribe; 5 sólo se leen (`ai_agent`, `comuna`, `region`, `identity_link_request`, `session`); 4 no las toca ninguna ruta (`idempotency_record` lo usa el interceptor global `IdempotenciaInterceptor`, `app.module.ts:277`; `rate_limit_counter`, el middleware `guards/limite-de-peticiones.middleware.ts`; `schema_migration`, el ejecutor de migraciones; e `internship_requirement` no tiene lector ni escritor HTTP: UNKNOWN si se usa).

## Asincronía

**N/A con evidencia:** ni cron, ni colas, ni workers, ni webhooks en el código (`generated/runtime-inventory.json` → `async: []`). Las tablas de servicio se purgan en línea con el tráfico (ADR-073). Los triggers de BD son síncronos y se listan en [07](07-rls-security.md).

## FUENTE

`generated/api-inventory.json` · `generated/traceability.json` · archivos citados en cada flujo
