# 09 — Superficie de la API y contraste con el contrato

## PREGUNTA

¿Qué expone la API hoy, con qué protección, qué usa el front y cuánto coincide con el contrato OpenAPI?

## CÓMO LEERLO

Arriba la cuenta y el diagrama de protección. Después, una fila por controlador. El detalle **ruta por ruta** (217 filas: método, ruta, política, acceso, tablas, auditoría, uso en web, pruebas, archivo:línea) está generado en [`generated/INVENTARIO.md`](generated/INVENTARIO.md) → «API — rutas»; este documento no lo copia.

**Reconciliación de universos (16-10-2026):** tres contadores leían el mismo API con cifras distintas —el inventario de esta carpeta (210), el escáner de `check-rutas-huerfanas.mjs` (217) y el contrato OpenAPI (216)— porque el inventario y el contrato arrastraban rutas nuevas de #331, #344 y #368. Regenerado el inventario, los tres universos cuadran: **217 rutas servidas = 216 de producción + `POST /test/session` (arnés de pruebas, fuera del contrato por decisión); el contrato declara las 216 de producción** (lo comprueba `contrato-openapi.test.ts`, distancia 0). Las cifras de abajo son las regeneradas.

## LEYENDA

`VERIFIED_CODE` salvo indicación. «Citada en pruebas» = la ruta aparece en algún `*.test.ts`; no implica que la prueba pase; las que sí se ejecutaron el 23-09 están en [00 § runtime](00-status.md).

## CUENTA

| Medida | Valor | Fuente |
|---|---|---|
| Prefijo global | `/api/v1` | `apps/api/src/main.ts:194` |
| Clases `@Controller` | 37 (36 en producción + `TestSessionController`, sólo si `hayAcunacionDePruebas()`) | `app.module.ts:203-263` |
| Rutas | **217** (216 en producción): 98 GET · 95 POST · 17 PATCH · 6 DELETE · 1 PUT | inventario |
| Con `@RequirePolicy` | 204, repartidas en 45 políticas | inventario |
| Públicas por diseño (sin política, con motivo escrito) | 12 (14 hasta #346, que retiró el estado y el reclamo de plataforma; **las demás cifras de esta tabla siguen contando esas dos rutas**) | `politicas-cableadas.test.ts` (`SIN_POLITICA`) |
| Abiertas sin justificar | **0** | inventario |
| Duplicadas (mismo método y ruta) | **0** (la que había, `POST /admin/organizations`, se retiró en #209; lo vigila `politicas-cableadas.test.ts`) | inventario |
| Persistencia trazada hasta tablas | 212; las 4 restantes verificadas sin tablas de producto (`/health/live`, `/health/ready`, `/health`, `/auth/providers`) | inventario + `health.controller.ts:165` |
| Rutas de escritura | 118; **93 escriben `audit_event`**, 25 no (lista en [10](10-flows.md)) | inventario |
| Usadas por alguna página del front | 190 de 216 | inventario web |
| Citadas en algún test | 208 de 216 | inventario |

## DIAGRAMA — protección de las 217 rutas

**PREGUNTA:** ¿qué exige cada ruta antes de ejecutarse?

```mermaid
flowchart TB
  T["217 rutas<br/>216 producción + 1 de pruebas"]
  P["204 con política<br/>guard global"]
  O["12 públicas por diseño<br/>login, salud, contexto"]
  X["1 sólo pruebas<br/>no se registra en producción"]
  R["47 con regla de rol en el guard<br/>16 políticas"]
  C["133 sólo exigen contexto activo<br/>27 políticas"]
  PA["23 de plataforma<br/>platform.admin"]
  SF["1 sobre uno mismo<br/>self.data.view"]
  S["5 con regla de rol en el servicio<br/>catálogo de financiamiento"]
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
| FundingController | funding.controller.ts | 24 | 15 | 24 | 24 | 24 | 11 |
| PlatformAdminController | platform-admin.controller.ts | 16 | 9 | 16 | 16 | 16 | 6 |
| ProjectsController | projects.controller.ts | 16 | 8 | 16 | 16 | 16 | 8 |
| TrainingController | training.controller.ts | 16 | 11 | 16 | 16 | 16 | 11 |
| AgreementsController | agreements.controller.ts | 14 | 8 | 14 | 13 | 14 | 6 |
| ChallengesController | challenges.controller.ts | 12 | 9 | 12 | 12 | 12 | 9 |
| InternshipsController | internships.controller.ts | 12 | 8 | 12 | 9 | 12 | 4 |
| AdminMembershipsController | admin-memberships.controller.ts | 11 | 7 | 11 | 11 | 11 | 7 |
| NeedsController | needs.controller.ts | 9 | 5 | 9 | 8 | 9 | 5 |
| KnowledgeController | knowledge.controller.ts | 8 | 5 | 8 | 6 | 8 | 4 |
| MeetingsController | meetings.controller.ts | 8 | 4 | 8 | 8 | 6 | 3 |
| CapabilitiesController | capabilities.controller.ts | 6 | 4 | 6 | 6 | 4 | 4 |
| IndicatorsM10Controller | indicators-m10.controller.ts | 6 | 2 | 6 | 5 | 6 | 0 |
| AuthController | auth.controller.ts | 6 | 1 | 6 | 2 | 6 | 0 |
| MatchItemsController | matching.controller.ts | 5 | 5 | 5 | 4 | 5 | 4 |
| OrganizationsController | organizations.controller.ts | 5 | 2 | 5 | 5 | 5 | 2 |
| IncidentsController | incidents.controller.ts | 4 | 3 | 4 | 4 | 4 | 0 |
| MatchingController | matching.controller.ts | 4 | 2 | 4 | 4 | 4 | 1 |
| AuditController | audit.controller.ts | 3 | 0 | 3 | 2 | 3 | 0 |
| CapabilityTaxonomyController | capability-taxonomy.controller.ts | 3 | 2 | 3 | 1 | 1 | 0 |
| DocumentsController | documents.controller.ts | 3 | 1 | 3 | 2 | 3 | 1 |
| HealthController | health.controller.ts | 3 | 0 | 3 | 0 | 3 | 0 |
| ProjectItemsController | projects.controller.ts | 3 | 3 | 3 | 3 | 3 | 3 |
| UnitsController | units.controller.ts | 3 | 2 | 3 | 3 | 1 | 2 |
| ContextController | context.controller.ts | 2 | 1 | 2 | 2 | 2 | 1 |
| ExportsController | exports.controller.ts | 2 | 0 | 2 | 0 | 2 | 0 |
| RegionalObservationController | regional-observation.controller.ts | 2 | 0 | 2 | 0 | 2 | 0 |
| TerritorioController | territorio.controller.ts | 2 | 0 | 2 | 2 | 2 | 0 |
| BandejaController | bandeja.controller.ts | 1 | 0 | 1 | 1 | 1 | 0 |
| BusquedaController | busqueda.controller.ts | 1 | 0 | 1 | 1 | 1 | 0 |
| DatosPersonalesController | datos-personales.controller.ts | 1 | 0 | 1 | 0 | 1 | 0 |
| IndicatorsController | indicators.controller.ts | 1 | 0 | 1 | 1 | 1 | 0 |
| MeetingAgreementsController | meetings.controller.ts | 1 | 1 | 1 | 1 | 1 | 1 |
| NetworkController | network.controller.ts | 1 | 0 | 1 | 1 | 1 | 0 |
| PortabilidadController | portabilidad.controller.ts | 1 | 0 | 1 | 0 | 1 | 0 |
| SessionController | session.controller.ts | 1 | 0 | 1 | 1 | 1 | 0 |
| **Total producción** | | **216** | **118** | **216** | **190** | **208** | **93** |

«Escriben audit» incluye 4 GET que auditan una lectura: `GET /exports/needs.csv`, `GET /exports/challenges.csv`, `GET /mi-organizacion/datos` y `GET /auth/callback`. Sobre las 118 de escritura: 93 auditan, 25 no.

## CONTRASTE CON EL CONTRATO

Contrato: `specs/001-vs01/contracts/openapi.yaml` (216 operaciones; medido el 16-10-2026).

| Clase | Cantidad | Detalle |
|---|---|---|
| IMPLEMENTED_AND_DOCUMENTED | 216 | ninguna diferencia de método/ruta: las 216 operaciones de producción están declaradas; el cuerpo se compara con el esquema en 24 de 216 (#312). Lo sostiene `contrato-openapi.test.ts` (`DISTANCIA_MAXIMA = 0`, por los dos lados) |
| IMPLEMENTED_NOT_DOCUMENTED | **0** | `POST /test/session` sólo existe en pruebas y no es operación de producto |
| DOCUMENTED_NOT_IMPLEMENTED | **0** | la operación GET sobre `/auth/login/google` se retiró del contrato el 02-10-2026 (#287, interina) |
| CONTRACT_MISMATCH | UNKNOWN | requiere comparar esquemas; no hecho |

Estado: sin deriva de método/ruta desde la regeneración del 16-10-2026. Existe `contrato-openapi.test.ts`; corre en la suite completa del API.

## HALLAZGOS

| Hallazgo | Evidencia | Registro |
|---|---|---|
| `POST /admin/organizations` tenía dos handlers y el que atendía denegaba siempre — **resuelto en #209** (un solo handler, `platform.admin`) | `platform-admin.controller.ts:326`; guarda en `politicas-cableadas.test.ts` | DD-011 |
| Escritura con política de lectura: `POST /internships/assignments/:id/checkpoints` (`internship.view`) | `internships.controller.ts:209-213` | DD-013 |
| `POST /admin/organizations/:id/actions/act-as` responde siempre 403 | `platform-admin.controller.ts:603` | DD-021 |
| Código de error fuera de la convención `VT_AUTH_*`: `VT_FORBIDDEN` (1) frente a `VT_AUTH_FORBIDDEN` (18); el único `VT_UNAUTHORIZED` se fue con el handler retirado en #209 | búsqueda de `code: "VT_…"` | informativo |
| 26 rutas que ninguna página llama (medido 16-10-2026), entre ellas las 6 de salud y login OIDC (esperable), las 2 de observación regional de #331 (su pantalla es la pieza web pendiente de #331, declarada en `check-rutas-huerfanas.mjs`), las 2 de exportación CSV y las 17 declaradas «sin pantalla» a la espera de #314: taxonomía de capacidades, firma de indicadores, seguimiento de prácticas, adjuntos, documentos de convenio, `GET /mis-datos-personales`, `GET /mi-organizacion/datos`, `GET /needs/ai/usage`, `GET /audit/:subjectType/:subjectId/times`, `GET/PATCH /knowledge/assets/:id` | inventario web + `SIN_PANTALLA` | informativo: API sin UI declarada con motivo, o consumo pendiente de canal |
| 8 rutas de producción que no aparecen en ningún test: `POST /capabilities`, `GET /capabilities`, `GET/POST /capability-taxonomy`, `POST/GET /meetings`, `POST/GET /units` | inventario | informativo |

## ERRORES

Forma única: `{ "error": { "code", "message", "correlationId" } }` (p. ej. `session.controller.ts:34-40`). Frecuencia de códigos en el código de producción: `VT_VALIDATION_FAILED` (75 + 33 vía `ErrorCodes`), `VT_NOT_FOUND` (50 + 32), `VT_CONFLICT` (41 + 50), `VT_AUTH_FORBIDDEN` (18 + 2), `VT_AUTH_REQUIRED` (10), `VT_CONTEXT_INVALID` (3), `VT_AI_PROVIDER_UNAVAILABLE` (2), `VT_RATE_LIMITED` (1), `VT_NEED_ALREADY_CONVERTED` (1 + 1).

Un recurso de otra organización devuelve 404 indistinguible de «no existe» porque la RLS no devuelve la fila (VERIFIED_CODE por diseño; runtime no verificado aquí).

## FUENTE

`generated/api-inventory.json` · `generated/INVENTARIO.md` · `apps/api/src/app.module.ts` · `specs/001-vs01/contracts/openapi.yaml`
