# 09 — Superficie de la API y contraste con el contrato

## PREGUNTA

¿Qué expone la API hoy, con qué protección, qué usa el front y cuánto coincide con el contrato OpenAPI?

## CÓMO LEERLO

Arriba la cuenta y el diagrama de protección. Después, una fila por controlador. El detalle **ruta por ruta** (211 filas: método, ruta, política, acceso, tablas, auditoría, uso en web, pruebas, archivo:línea) está generado en [`generated/INVENTARIO.md`](generated/INVENTARIO.md) → «API — rutas»; este documento no lo copia.

## LEYENDA

`VERIFIED_CODE` salvo indicación. «Citada en pruebas» = la ruta aparece en algún `*.test.ts`; no implica que la prueba pase; las que sí se ejecutaron el 23-09 están en [00 § runtime](00-status.md).

## CUENTA

| Medida | Valor | Fuente |
|---|---|---|
| Prefijo global | `/api/v1` | `apps/api/src/main.ts:194` |
| Clases `@Controller` | 36 (35 en producción + `TestSessionController`, sólo si `hayAcunacionDePruebas()`) | `app.module.ts:203-263` |
| Rutas | **211** (210 en producción): 95 GET · 93 POST · 16 PATCH · 6 DELETE · 1 PUT | inventario |
| Con `@RequirePolicy` | 196, repartidas en 42 políticas (el catálogo del guard tiene 42 desde que #257 retiró `organization.create` y el alta duplicada de `organizations.controller.ts`) | inventario |
| Públicas por diseño (sin política, con motivo escrito) | 14 | `politicas-cableadas.test.ts:35-84` |
| Abiertas sin justificar | **0** | inventario |
| Duplicadas (mismo método y ruta) | **0** (la que había, `POST /admin/organizations`, se retiró en #209; lo vigila `politicas-cableadas.test.ts`) | inventario |
| Persistencia trazada hasta tablas | 207; las 4 restantes verificadas sin tablas de producto (`/health/live`, `/health/ready`, `/health`, `/auth/providers`) | inventario + `health.controller.ts:165` |
| Rutas de escritura | 115; **89 escriben `audit_event`**, 26 no (lista en [10](10-flows.md)) | inventario |
| Usadas por alguna página del front | 182 de 210 | inventario web |
| Citadas en algún test | 191 de 210 | inventario |

## DIAGRAMA — protección de las 211 rutas

**PREGUNTA:** ¿qué exige cada ruta antes de ejecutarse?

```mermaid
flowchart TB
  T["211 rutas<br/>tipo: inventario"]
  P["196 con política<br/>guard global"]
  O["14 públicas por diseño<br/>login, salud, contexto, reclamo"]
  X["1 sólo pruebas<br/>no se registra en producción"]
  R["33 con regla de rol en el guard<br/>11 políticas"]
  C["142 sólo exigen contexto activo<br/>29 políticas"]
  PA["20 de plataforma<br/>platform.admin"]
  SF["1 sobre uno mismo<br/>self.data.view"]
  S["6 con regla de rol en el servicio<br/>catálogo de financiamiento"]
  T --> P
  T --> O
  T --> X
  P --> R
  P --> C
  P --> PA
  P --> SF
  C --> S
```

Reparto por política y roles: [08 §C](08-auth-authz.md).

**FUENTE:** `generated/api-inventory.json` · `apps/api/src/guards/policy.guard.ts`

## POR CONTROLADOR

| Controlador | Archivo | Rutas | Escritura | En OpenAPI | Usadas por web | Citadas en test | Escriben audit |
|---|---|---|---|---|---|---|---|
| FundingController | `controllers/funding.controller.ts` | 24 | 15 | 0 | 23 | 23 | 11 |
| ProjectsController | `controllers/projects.controller.ts` | 16 | 8 | 0 | 16 | 16 | 8 |
| TrainingController | `controllers/training.controller.ts` | 16 | 11 | 0 | 16 | 16 | 11 |
| PlatformAdminController | `controllers/platform-admin.controller.ts` | 15 | 8 | 10 | 15 | 12 | 4 |
| AgreementsController | `controllers/agreements.controller.ts` | 14 | 8 | 0 | 13 | 14 | 6 |
| AdminMembershipsController | `controllers/admin-memberships.controller.ts` | 11 | 7 | 6 | 11 | 9 | 7 |
| ChallengesController | `controllers/challenges.controller.ts` | 12 | 9 | 3 | 12 | 9 | 9 |
| InternshipsController | `controllers/internships.controller.ts` | 12 | 8 | 0 | 9 | 11 | 4 |
| KnowledgeController | `controllers/knowledge.controller.ts` | 8 | 5 | 0 | 6 | 8 | 3 |
| MeetingsController | `controllers/meetings.controller.ts` | 8 | 4 | 0 | 8 | 6 | 3 |
| NeedsController | `controllers/needs.controller.ts` | 8 | 5 | 7 | 7 | 8 | 5 |
| IndicatorsM10Controller | `controllers/indicators-m10.controller.ts` | 6 | 2 | 0 | 5 | 6 | 0 |
| AuthController | `modules/auth/auth.controller.ts` | 6 | 1 | 6 | 2 | 6 | 1 |
| CapabilitiesController | `controllers/capabilities.controller.ts` | 5 | 3 | 0 | 5 | 3 | 3 |
| MatchItemsController | `controllers/matching.controller.ts` | 5 | 5 | 0 | 5 | 5 | 4 |
| OrganizationsController | `controllers/organizations.controller.ts` | 5 | 2 | 0 | 5 | 5 | 2 |
| IncidentsController | `controllers/incidents.controller.ts` | 4 | 3 | 0 | 1 | 4 | 0 |
| AuditController | `controllers/audit.controller.ts` | 3 | 0 | 1 | 2 | 3 | 0 |
| CapabilityTaxonomyController | `controllers/capability-taxonomy.controller.ts` | 3 | 2 | 0 | 1 | 0 | 0 |
| DocumentsController | `controllers/documents.controller.ts` | 3 | 1 | 3 | 2 | 3 | 1 |
| HealthController | `controllers/health.controller.ts` | 3 | 0 | 1 | 0 | 3 | 0 |
| MatchingController | `controllers/matching.controller.ts` | 3 | 1 | 0 | 3 | 3 | 1 |
| ProjectItemsController | `controllers/projects.controller.ts` | 3 | 3 | 0 | 3 | 3 | 3 |
| UnitsController | `controllers/units.controller.ts` | 3 | 2 | 0 | 3 | 1 | 2 |
| ContextController | `controllers/context.controller.ts` | 2 | 1 | 2 | 2 | 2 | 1 |
| ExportsController | `controllers/exports.controller.ts` | 2 | 0 | 0 | 0 | 2 | 2 |
| TerritorioController | `controllers/territorio.controller.ts` | 2 | 0 | 0 | 1 | 2 | 0 |
| 8 controladores de 1 ruta | Bandeja, Búsqueda, DatosPersonales, Indicators, MeetingAgreements, Network, Portabilidad, Session | 8 | 1 | 3 | 6 | 8 | 2 |
| **Total producción** | | **210** | **115** | **42** | **182** | **191** | **93** |

«Escriben audit» incluye 4 GET que auditan una lectura: `GET /exports/needs.csv`, `GET /exports/challenges.csv`, `GET /mi-organizacion/datos` y `GET /auth/callback`. Sobre las 115 de escritura: 89 auditan, 26 no.

## CONTRASTE CON EL CONTRATO

Contrato: `specs/001-vs01/contracts/openapi.yaml` (211 operaciones; eran 212 desde #71 hasta que #287 retiró el inicio directo con Google, que nunca tuvo implementación; medido el 02-10-2026).

| Clase | Cantidad | Detalle |
|---|---|---|
| IMPLEMENTED_AND_DOCUMENTED | 211 | ninguna diferencia de método/ruta. La respuesta 2xx se valida contra el contrato en **207 de 211** (#312, suite completa del API, 02-10-2026): 201 contra su esquema JSON y con al menos una fila en el listado, y 6 sin esquema que comparar (5 descargas y un 204), donde se comprueba el estado y el tipo de contenido |
| IMPLEMENTED_NOT_DOCUMENTED | **0** | eran 168 el 23-09-2026, antes de que #71 completara el contrato; `POST /test/session` sólo existe en pruebas |
| DOCUMENTED_NOT_IMPLEMENTED | **0** | era 1 hasta #287 (detalle en DD-004) |
| CONTRACT_MISMATCH | 0 conocidos en las 207 | el único medido —la fecha de una invitación salía sin formato ISO— se corrigió en el API (#312). Las 4 sin validar no tienen un 2xx que comparar: las tres redirecciones de acceso (302) y `POST /admin/organizations/:id/actions/act-as`, que responde siempre 403 (DD-021) |

La lista nominal de las no validadas, con su motivo, y el trinquete viven en `apps/api/src/contrato-cobertura-de-respuestas.test.ts`; la validación corre sobre el `fetch` de todas las suites HTTP (`apps/api/src/pruebas/contrato-en-fetch.ts`). Sin medir: los campos que una respuesta trae y su esquema no declara sólo se anotan (los esquemas no están cerrados con `additionalProperties: false`), y 51 listas anidadas de 7 operaciones —casi todas de los dos volcados de datos— no llegaron nunca con un ítem.

## HALLAZGOS

| Hallazgo | Evidencia | Registro |
|---|---|---|
| `POST /admin/organizations` tenía dos handlers y el que atendía denegaba siempre — **resuelto en #209** (un solo handler, `platform.admin`) | `platform-admin.controller.ts:326`; guarda en `politicas-cableadas.test.ts` | DD-011 |
| Escritura con política de lectura: `POST /internships/assignments/:id/checkpoints` (`internship.view`) | `internships.controller.ts:209-213` | DD-013 |
| `POST /admin/organizations/:id/actions/act-as` responde siempre 403 | `platform-admin.controller.ts:603` | DD-021 |
| Código de error fuera de la convención `VT_AUTH_*`: `VT_FORBIDDEN` (1) frente a `VT_AUTH_FORBIDDEN` (18); el único `VT_UNAUTHORIZED` se fue con el handler retirado en #209 | búsqueda de `code: "VT_…"` | informativo |
| 28 rutas que ninguna página llama: 7 de salud y login (esperable) y 21 más: exportaciones CSV, documentos adjuntos, taxonomía, incidentes, firma de indicadores, cierre y seguimiento de prácticas, `GET /mis-datos-personales`, `GET /mi-organizacion/datos`, `GET /needs/ai/usage`, `GET /territorio/comunas`, `GET /audit/:subjectType/:subjectId/times`, `GET/PATCH /knowledge/assets/:id`, `PATCH /funding/instruments/:id` | inventario web | informativo: pueden ser API sin UI o consumidos por otro canal |
| 19 rutas de producción que no aparecen en ningún test, entre ellas `POST /challenges/:id/actions/review`, `…/send-to-matching`, `…/close`, `POST /units`, `GET/POST /capability-taxonomy` | inventario | informativo |

## ERRORES

Forma única: `{ "error": { "code", "message", "correlationId" } }` (p. ej. `session.controller.ts:34-40`). Frecuencia de códigos en el código de producción: `VT_VALIDATION_FAILED` (75 + 33 vía `ErrorCodes`), `VT_NOT_FOUND` (50 + 32), `VT_CONFLICT` (41 + 50), `VT_AUTH_FORBIDDEN` (18 + 2), `VT_AUTH_REQUIRED` (10), `VT_CONTEXT_INVALID` (3), `VT_AI_PROVIDER_UNAVAILABLE` (2), `VT_RATE_LIMITED` (1), `VT_NEED_ALREADY_CONVERTED` (1 + 1).

Un recurso de otra organización devuelve 404 indistinguible de «no existe» porque la RLS no devuelve la fila (VERIFIED_CODE por diseño; runtime no verificado aquí).

## FUENTE

`generated/api-inventory.json` · `generated/INVENTARIO.md` · `apps/api/src/app.module.ts` · `specs/001-vs01/contracts/openapi.yaml`
