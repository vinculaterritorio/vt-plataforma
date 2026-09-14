# VinculaTerritorio

[![CI](https://github.com/vinculaterritorio/requerimientos/actions/workflows/ci.yml/badge.svg)](https://github.com/vinculaterritorio/requerimientos/actions/workflows/ci.yml)
[![Tests](https://github.com/vinculaterritorio/requerimientos/actions/workflows/tests.yml/badge.svg)](https://github.com/vinculaterritorio/requerimientos/actions/workflows/tests.yml)
[![Contraste WCAG AA](https://github.com/vinculaterritorio/requerimientos/actions/workflows/contrast.yml/badge.svg)](https://github.com/vinculaterritorio/requerimientos/actions/workflows/contrast.yml)

Plataforma **SaaS B2B multi-tenant** para vincular universidad, industria y Estado en Ñuble y Biobío: registrar necesidades territoriales, estructurarlas con asistencia de IA (siempre con una persona en el circuito) y convertirlas en desafíos auditables.

Demo: [web-vt-5419.vercel.app](https://web-vt-5419.vercel.app)

## Contenido

- [Características](#características)
- [Requisitos](#requisitos)
- [Inicio rápido](#inicio-rápido)
- [Variables de entorno](#variables-de-entorno)
- [Arquitectura](#arquitectura)
- [Estructura](#estructura)
- [Scripts](#scripts)
- [Documentación](#documentación)

## Características

| Área | Qué incluye |
|---|---|
| Acceso | OAuth 2.0 PKCE con Google. Sesión en cookie `vt_sid` (HttpOnly, SameSite). Los tokens no viajan al navegador. |
| Contexto | Una persona puede tener varias membresías. Al cambiar de organización se recalculan los permisos en el servidor. |
| Necesidades | Alta en borrador, adjuntos bajo RLS, edición. Guardar no publica. |
| IA | Sugerencia de estructuración. El texto original y la sugerencia se distinguen. Nada se aplica sin acción explícita. |
| Desafíos | Conversión transaccional de necesidad → desafío *draft*, con historial de auditoría. |
| Aislamiento | PostgreSQL 18 con Row Level Security en las tablas de dominio. El `organizationId` no es autoridad del cliente. |
| Accesibilidad | Sistema de tokens en CSS; contraste WCAG 2.2 AA comprobado en CI. |

Roles de membresía: industria registra (`representante_empresarial`), universidad estructura (`gestor_institucional`), Secretaría Técnica opera como contexto (`gestor_regional`). Detalle: [`data/roles.md`](data/roles.md).

Fuera del slice VS-01: matching, publicación al ecosistema, tablero de impacto (M10) y SSO institucional.

## Requisitos

- [Docker Desktop](https://www.docker.com/products/docker-desktop) con Compose v2 (camino recomendado), **o**
- Node.js 22+, [pnpm 9](https://pnpm.io/) (`packageManager` del repo) y PostgreSQL 18 en el puerto `55432`

## Inicio rápido

```bash
git clone https://github.com/vinculaterritorio/requerimientos.git
cd requerimientos

# Windows
pwsh docker-setup.ps1

# Linux / macOS
bash docker-setup.sh
```

| Servicio | URL |
|---|---|
| Aplicación | http://localhost:3000 |
| API (`/api/v1`) | http://localhost:3001/api/v1 |
| Health | http://localhost:3001/api/v1/health |
| PostgreSQL | `localhost:55432` · base `vt_dev` |

```bash
docker compose logs -f     # seguir logs
docker compose down        # detener
```

Sin Docker: `corepack pnpm install`, configurar la base según [`docs/operaciones/DEPLOYMENT-LOCAL-GUIA.md`](docs/operaciones/DEPLOYMENT-LOCAL-GUIA.md) y levantar `apps/api` y `apps/web`.

## Variables de entorno

Compose lee el `.env` de la raíz por su cuenta —única fuente de variables, regla permanente de `CLAUDE.md`—. Mínimo:

| Variable | Uso |
|---|---|
| `AUTH0_CLIENT_ID` | Client ID de Google OAuth (el prefijo `AUTH0_*` es el nombre histórico de las variables) |
| `AUTH0_CLIENT_SECRET` | Client secret de ese cliente |
| `GEMINI_API_KEY` | Opcional. Sin clave, la IA usa el proveedor `mock` |
| `VT_AI_PROVIDER` | `gemini` o `mock` |

Qué variables existen y para qué: [`docs/operaciones/VARIABLES-DE-ENTORNO.md`](docs/operaciones/VARIABLES-DE-ENTORNO.md) — es documentación, no una plantilla para copiar. Guía OAuth: [`docs/auth0-google-setup.md`](docs/auth0-google-setup.md).

El redirect URI local debe coincidir con el cliente de Google: `http://localhost:3000/api/v1/auth/callback`. Next reescribe `/api/v1/*` hacia la API para que la cookie viaje en el mismo origen.

## Arquitectura

```mermaid
flowchart LR
  Browser["Navegador"] --> Web["apps/web · Next.js 16 · :3000"]
  Web --> API["apps/api · NestJS 10 · :3001"]
  API --> PG[("PostgreSQL 18 + RLS")]
  API --> Google["Google OIDC"]
```

| Pieza | Tecnología |
|---|---|
| Frontend | Next.js 16, React 19, TypeScript, CSS Modules, `@vt/ui` |
| Backend | NestJS 10+ |
| Datos | PostgreSQL 18, RLS `FORCE`, `withTenantContext` |
| Auth | OIDC (Google), BFF, cookie opaca |
| IA | Gemini 2.5 Flash si hay clave; `mock` en tests |
| Tokens visuales | [`packages/ui/src/styles/tokens.css`](packages/ui/src/styles/tokens.css) |
| Hosting web | Vercel (`vercel.json`) |

Contrato HTTP: [`specs/001-vs01/contracts/openapi.yaml`](specs/001-vs01/contracts/openapi.yaml).

## Estructura

```
requerimientos/
├── apps/web              Frontend (App Router)
├── apps/api              API REST /api/v1
├── packages/ui           Componentes y tokens CSS
├── packages/auth         Sesión, RequestContext, RLS
├── packages/contracts    Tipos espejo del OpenAPI
├── db/migrations         DDL PostgreSQL
├── data/                 Modelo, roles, métricas, privacidad
├── specs/001-vs01        Spec S-001…S-009 + OpenAPI
├── docs/                 ADR, gobernanza, definición, operaciones
├── docker-compose.yml
├── docker-setup.ps1 / .sh
└── package.json          pnpm + turbo
```

Índice de carpetas: [`MAPA.md`](MAPA.md). Índice de docs: [`docs/README.md`](docs/README.md).

## Scripts

Desde la raíz, con dependencias instaladas:

```bash
corepack pnpm install
corepack pnpm --dir apps/api test
corepack pnpm --dir apps/web test
corepack pnpm run typecheck
corepack pnpm run boundaries
corepack pnpm run check:contrast
npx -y @apidevtools/swagger-cli@4 validate ./specs/001-vs01/contracts/openapi.yaml
```

| Script | Efecto |
|---|---|
| `pnpm test` | Tests del workspace (turbo) |
| `pnpm run typecheck` | TypeScript |
| `pnpm run boundaries` | Fronteras de paquetes |
| `pnpm run check:contrast` | Contraste WCAG 2.2 AA de tokens |
| `pnpm --dir apps/web run test:e2e` | Playwright |

## Documentación

| Documento | Para |
|---|---|
| [`spec.md`](spec.md) | Qué cubre VS-01 |
| [`specs/001-vs01/spec.md`](specs/001-vs01/spec.md) | Criterios S-001…S-009 |
| [`CLAUDE.md`](CLAUDE.md) | Convenciones de desarrollo |
| [`docs/adr/`](docs/adr/) | Decisiones de arquitectura |
| [`ESTADO.md`](ESTADO.md) | Snapshot de estado |
| [`STACK_TECNOLOGICO_SAAS.docx`](STACK_TECNOLOGICO_SAAS.docx) | Stack (v1.3) |
| [`docs/operaciones/`](docs/operaciones/) | Deploy local y producción |

Este repositorio no publica licencia open source.
