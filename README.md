# VinculaTerritorio

> **CI/CD STATUS: LOCAL-FIRST — GitHub Actions deshabilitado** (15-09-2026)
>
> GitHub se usa **solo** para versionar: ramas, commits, pull requests e issues. No hay
> workflows: ni un push, ni un PR, ni una tarea programada arrancan un *runner*, porque la
> cuota mensual de Actions se agoto y cada ejecucion generaba cargo.
>
> **Ningun control se ha eliminado**; todos corren en local:
>
> ```bash
> pnpm verify:quick   # mientras se trabaja: lint, tipos, fronteras, contraste, tests sin base
> pnpm verify         # antes de empujar: lo anterior + OpenAPI, audit, tests de API y builds
> pnpm gate           # la puerta profunda: base desde cero y suites SQL (necesita Docker)
> pnpm e2e            # Playwright en puertos y base propios (necesita Docker; no detiene el stack)
> pnpm vigilar        # produccion responde y esta al dia (era un cron de Actions)
> ```
>
> Detalle, equivalencias workflow por workflow y lo que se pierde:
> [`docs/operaciones/CI-LOCAL.md`](docs/operaciones/CI-LOCAL.md).
>
> Las tres insignias que habia aqui se retiraron: dos apuntaban a `ci.yml` y `tests.yml`,
> workflows que **nunca existieron** en este repositorio.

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
| Accesibilidad | Sistema de tokens en CSS; contraste WCAG 2.2 AA comprobado con `pnpm verify`. |

Roles de membresía: industria registra (`representante_empresarial`), universidad estructura (`gestor_institucional`), Secretaría Técnica opera como contexto (`gestor_regional`). Detalle: [`data/roles.md`](data/roles.md).

Fuera del slice VS-01: matching, publicación al ecosistema, tablero de impacto (M10) y SSO institucional.

## Requisitos

- [Docker Desktop](https://www.docker.com/products/docker-desktop) con Compose v2 (camino recomendado), **o**
- Node.js 22+, [pnpm 9](https://pnpm.io/) (`packageManager` del repo) y PostgreSQL 18 en el puerto `55432`

## Inicio rápido

```bash
git clone https://github.com/vinculaterritorio/vt-plataforma.git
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
| PostgreSQL | `localhost:55432` · base `vt` |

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

| Script | Efecto | Cuando |
|---|---|---|
| `pnpm verify:quick` | Lint, tipos, fronteras, contraste y tests que no piden base | Mientras se programa |
| `pnpm verify` | Lo anterior + contrato OpenAPI, `pnpm audit`, tests de la API y los dos builds. Se detiene en el primer fallo | Antes de commit y push |
| `pnpm gate` | Base desde cero, suites SQL de `db/tests`, aplicacion. **Necesita Docker** | Antes de dar algo por terminado |
| `pnpm e2e` | Playwright en 3100/3101 contra la base `vt_e2e`, reconstruida en cada corrida. **Necesita Docker**; no detiene `vt_api` ni `vt_web` | Antes de una entrega |
| `pnpm vigilar` | Produccion responde y `main` esta desplegado | Despues de cada merge a `main` |
| `pnpm hooks:instalar` | Activa el pre-push opcional (corre `verify:quick`) | Una vez |
| `pnpm test` / `typecheck` / `boundaries` / `check:contrast` | Las piezas sueltas, via turbo | Puntualmente |

El flujo recomendado, sin gancho de por medio:

```bash
pnpm verify && git push
```

## Documentación

| Documento | Para |
|---|---|
| [`spec.md`](spec.md) | Qué cubre VS-01 |
| [`specs/001-vs01/spec.md`](specs/001-vs01/spec.md) | Criterios S-001…S-009 |
| [`CLAUDE.md`](CLAUDE.md) | Convenciones de desarrollo |
| [`docs/agent-memory/`](docs/agent-memory/README.md) | **Agent Learning Loop L4:** Sistema de aprendizaje autónomo que captura lecciones de ciclos reales, materializa como código/tests/validators, y reutiliza en tareas futuras. Harness congelado, run receipts, 10+ lecciones activas. Protocolo en `program.md` |
| [`docs/architecture/`](docs/architecture/README.md) | Arquitectura AS-IS: contexto, contenedores, dominio, atlas de datos (MER/MR), RLS, auth, API, flujos. Cifras generadas con `pnpm docs:inventario`; comprobación con `pnpm docs:check` |
| [`docs/adr/`](docs/adr/) | Decisiones de arquitectura |
| [`docs/architecture/00-status.md`](docs/architecture/00-status.md) | Estado medido de la documentación de arquitectura y su cobertura |
| [`docs/operaciones/CI-LOCAL.md`](docs/operaciones/CI-LOCAL.md) | Por que no hay CI y donde corre ahora cada control |
| [`STACK_TECNOLOGICO_SAAS.docx`](STACK_TECNOLOGICO_SAAS.docx) | Stack (v1.3) |
| [`docs/operaciones/`](docs/operaciones/) | Deploy local y producción |

Este repositorio no publica licencia open source.
