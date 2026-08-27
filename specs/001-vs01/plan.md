# Plan de construcción VS-01

**Stack (decidido, B2 — no se re-decide):** Next.js (vt-web) · NestJS/Fastify (vt-api) · PostgreSQL 18/Cloud SQL + Drizzle (migraciones ya escritas 0001–0003) · Auth0 · Cloud Run · OpenTofu · GitHub Actions/WIF.
**Base de código:** `vinculaterritorio-repo/` (L-004). **Orden:** dependencias del Paquete §IV.7.

## Módulos de construcción (WIP=1, gate por módulo)

| # | Módulo | Contenido | Depende de | Bloqueo externo |
|---|---|---|---|---|
| CODE-01 | Contratos + servicios de dominio | Tipos TS espejo del OpenAPI en `packages/contracts`; `need.service`/`challenge.service` reales (Tx + `withTenantContext` + audit); tests Vitest | F2 cerrada | Ninguno (local) |
| CODE-02 | packages/ui | Tokens CSS del design system + componentes corregidos | **P-15** (tokens propios vs shadcn) | Decisión humana |
| CODE-03 | vt-api | NestJS/Fastify: RequestContext middleware, policy engine mínimo (need.create/view — E1-WP12), endpoints del OpenAPI | CODE-01 | pnpm install (red) |
| CODE-04 | vt-web | Pantallas WF-01..10 sobre packages/ui | CODE-02/03 | — |
| CODE-05 | Auth0 + sesión BFF | S-001/S-002 reales | CODE-03 | **A6** (tenant Auth0 DV) |
| CODE-06 | CI/CD + staging + E2E | Workflows (pendientes P-12), Cloud SQL PG18, suite cross-tenant en CI, demo E1-A | CODE-03 | **A4/A5, P-11, P-12** |

## Reglas heredadas (E1_Sprint0_Plan_Convenciones.md — vinculantes)
Trunk-based con PR + checks (exigibilidad: P-11) · Conventional Commits con ID de story · TypeScript estricto · secretos solo en Secret Manager · toda query de dominio bajo `vt_app_runtime` vía `withTenantContext` · suite cross-tenant corre desde que exista RLS, no al final.

## Decisiones que el plan NO toma (van por ADR/pregunta)
Proveedor/modelo IA real (ADR-063) · design system base (P-15/ADR-064) · plan GitHub (P-11) · promoción del monorepo a raíz (P-14).
