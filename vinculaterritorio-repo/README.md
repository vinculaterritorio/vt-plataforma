# VinculaTerritorio — monorepo de runtime

Este directorio es la **base de código** (L-004): `apps/`, `packages/`, migraciones, ADR.

La definición del producto, las specs, la gobernanza y el README del repositorio git viven **un nivel arriba**:

[`../README.md`](../README.md) · [`../spec.md`](../spec.md) · [`../MAPA.md`](../MAPA.md) · [`../CLAUDE.md`](../CLAUDE.md)

No declares este árbol como SaaS productivo cerrado. Estado vivo: [`../gobernanza/SESSION_STATE.json`](../gobernanza/SESSION_STATE.json).

## Arranque

Lo recomendado es Docker **desde la raíz del git** (`docker-setup.ps1` / `docker-setup.sh`): Postgres 18 en `:55432`, API en `:3001`, web en `:3000`. Detalle: README de la raíz.

En esta carpeta, sin Compose:

```bash
corepack pnpm install          # Node 22+, pnpm 9
corepack pnpm --dir apps/api test
corepack pnpm --dir apps/web test
corepack pnpm run typecheck
corepack pnpm run boundaries
corepack pnpm run check:contrast
```

Variables de la API: [`apps/api/.env.example`](apps/api/.env.example). Deploy local nativo: [`docs/DEPLOY_LOCAL.md`](docs/DEPLOY_LOCAL.md).

## Estructura

```
apps/api          NestJS 10+  — vt-api (`/api/v1`)
apps/web          Next.js 16  — vt-web
packages/auth     sesión, RequestContext, RLS
packages/contracts  tipos espejo del OpenAPI
packages/ui       tokens + componentes (cero literales de color)
db/migrations     DDL + RLS (vt_migrator / vt_app_runtime)
docs/adr          decisiones de arquitectura
```

`apps/api/src/demo` es arnés, no producción.

## Contratos y pantallas

- OpenAPI: [`../specs/001-vs01/contracts/openapi.yaml`](../specs/001-vs01/contracts/openapi.yaml)
- Tokens: [`packages/ui/src/styles/tokens.css`](packages/ui/src/styles/tokens.css)
- Pantallas de referencia: [`../specs/001-vs01-ui/design/30-shell.html`](../specs/001-vs01-ui/design/30-shell.html) … `34-conversion-historial.html`

## Prohibido en este árbol

FastAPI · Tailwind · Redis · DuckDB · S3 · JWT en el cliente · `organizationId` del cliente como autoridad · PII en logs o en `audit_event.detail`.
