# 11 — Frontend: páginas, cliente API y protección

## PREGUNTA

¿Qué pantallas existen, qué endpoints alcanza cada una y quién decide si se pueden usar?

## CÓMO LEERLO

El front **no autoriza**: comprueba que exista la cookie y redirige si la API responde 401. Toda decisión de permiso ocurre en la API (guard + RLS, ver [08](08-auth-authz.md)). Las políticas de la tabla son las que exigen los endpoints que cada página alcanza, no un control del front.

## LEYENDA

`INFERRED_STATIC` = alcance calculado siguiendo imports hasta 4 niveles · runtime no verificado

## DIAGRAMA

```mermaid
flowchart TB
  B["Navegador<br/>tipo: actor"]
  MW["apps/web/src/middleware.ts<br/>¿existe cookie vt_sid?"]
  L["/login, /auth/callback, /contexto<br/>3 páginas sin grupo"]
  PL["(protected)/layout.tsx<br/>SessionGuard + Shell"]
  PG["30 páginas protegidas"]
  SV["apps/web/src/services/*.ts<br/>31 módulos"]
  AC["apiClient<br/>services/api.ts"]
  PX["/api/v1/* mismo origen<br/>rewrite o route handler"]
  API["apps/api<br/>guard + RLS"]

  B --> MW
  MW -->|"sin cookie → /login"| L
  MW -->|"con cookie"| PL
  PL --> PG
  PG --> SV
  SV --> AC
  AC --> PX
  PX --> API
```

**FUENTE:** `apps/web/src/middleware.ts` · `apps/web/src/app/(protected)/layout.tsx` · `apps/web/src/services/api.ts` · `generated/web-inventory.json`

## TABLA DE HECHOS

| Hecho | Evidencia | Nivel |
|---|---|---|
| Next.js App Router: 33 páginas, 2 layouts (raíz y `(protected)`) | `generated/web-inventory.json` | VERIFIED_CODE |
| 30 páginas bajo `(protected)`; 3 fuera: `/login`, `/auth/callback`, `/contexto` | idem | VERIFIED_CODE |
| El middleware sólo mira la **presencia** de `vt_sid`, no su validez | `apps/web/src/middleware.ts:4-28` | VERIFIED_CODE |
| `SessionGuard` redirige a `/login?redirect_to=…` cuando la API responde sin sesión | `apps/web/src/components/SessionGuard.tsx:18-26` | VERIFIED_CODE |
| Todas las llamadas pasan por `apiClient` con base `/api/v1` (mismo origen, cookie HttpOnly) | `apps/web/src/services/api.ts:6, 309-393` | VERIFIED_CODE |
| `/api/v1/*` → API por **rewrite** (`next.config`, si hay `API_ORIGIN` o `NEXT_PUBLIC_API_BASE_URL`) **y** por un route handler proxy que reenvía cookie, content-type y accept | `apps/web/next.config.js:110-118` · `apps/web/src/app/api/v1/[...path]/route.ts:14-151` | VERIFIED_CODE |
| Cuál de los dos atiende en producción | precedencia de Next: rewrites `afterFiles` antes que rutas dinámicas | INFERRED; runtime UNKNOWN |
| 181 llamadas distintas en el código del front; **todas corresponden a una ruta real** de la API | `summary.api.web_calls_without_route = []` | VERIFIED_CODE |
| 20 llamadas son alcanzables desde el layout (shell: sesión, contextos, búsqueda y consola de plataforma) | `web-inventory.json → shell_calls` | INFERRED_STATIC |

## PÁGINA → ENDPOINTS PROPIOS → POLÍTICAS QUE EXIGEN

«Propias» = alcanzables desde la página **menos** las 20 del shell. Aproximación estática: para las páginas `/admin*` el shell ya contiene sus llamadas, por eso salen en 0.

| Página | Endpoints propios | Políticas exigidas por esos endpoints |
|---|---|---|
| `/needs`, `/needs/new` | 7 | need.view · need.create · need.update · need.convert |
| `/needs/[id]` | 11 | + audit.view |
| `/mi-trabajo` | 8 | need.* |
| `/challenges` | 12 | challenge.view · challenge.create · challenge.review |
| `/challenges/[id]` | 69 | challenge.* · capability.* · match.* · project.* · funding.* · audit.view |
| `/projects`, `/projects/new` | 19 | project.view · project.create · project.update |
| `/projects/[id]` | 69 | project.* · challenge.* · funding.* · meeting.* · organization.* · audit.view |
| `/agreements` | 37 | agreement.* · project.* · organization.* |
| `/funding` | 22 | funding.view · funding.manage |
| `/training` | 16 | training.view · training.manage |
| `/internships` | 9 | internship.view · internship.manage · internship.apply |
| `/knowledge` | 6 | knowledge.view · knowledge.manage · knowledge.publish |
| `/capabilities`, `/capabilities/new` | 6 | capability.view · capability.create · capability.update |
| `/indicators` | 6 | indicator.view · indicator.record · need.view |
| `/organizations` | 5 | organization.view · organization.manage |
| `/organizations/[id]` | 28 | organization.* · funding.* |
| `/red` | 2 | organization.view |
| `/units` | 3 | unit.view · unit.manage |
| `/memberships` | 13 | membership.manage · audit.view |
| `/admin/memberships` | 11 | membership.manage |
| `/admin/organizations` | 1 | organization.view |
| `/admin/organizations/[id]` | 6 | organization.view · organization.manage |
| `/admin/users` | 5 | organization.view · organization.manage |
| `/admin/seguridad` | 2 | platform.admin |
| `/admin`, `/admin/dashboard`, `/cuenta`, `/contexto`, `/auth/callback`, `/login` | 0 propios | sólo shell / login |

Lista completa con cada endpoint: `generated/INVENTARIO.md` → «Front — páginas».

**Rutas de la API sin página:** 28 (ver [09](09-api-endpoints.md) → Hallazgos).

## FUENTE

`generated/web-inventory.json` · `generated/traceability.json` · `apps/web/src/middleware.ts` · `apps/web/src/components/SessionGuard.tsx` · `apps/web/src/services/api.ts` · `apps/web/src/app/api/v1/[...path]/route.ts`
