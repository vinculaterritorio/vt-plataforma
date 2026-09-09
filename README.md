# VinculaTerritorio

SaaS B2B **multi-tenant** de vinculación universidad–territorio (Ñuble y Biobío, Chile).

El problema que atiende no es un CRUD de iniciativas: en la región, universidad, industria y Estado administran fondos y hace falta ver **en qué necesidad territorial se trabaja, quién la sostiene y qué quedó registrado**. Matching masivo e indicadores de impacto tipo tablero (M10) **no** forman parte del slice vigente.

**Slice actual: VS-01** — identidad, contexto organizacional, necesidad en borrador, asistencia de IA con humano en el circuito, conversión a desafío *draft* y auditoría. Estado vivo: [`gobernanza/SESSION_STATE.json`](gobernanza/SESSION_STATE.json). Esto no es un producto productivo cerrado.

## Quién hace qué

Tres actos distintos; no se mezclan. Destil en [`data/roles.md`](data/roles.md).

| Quién | Rol de membresía | Qué hace en VS-01 |
|---|---|---|
| Industria | `representante_empresarial` | **Registra** la necesidad de su empresa |
| Universidad | `gestor_institucional` | **Estructura** (no origina el ingreso territorial) |
| Secretaría Técnica | `gestor_regional` en org `operador` | Contexto y home; **no** es un rol extra, **no** hay bandeja de admisibilidad en este slice |

La Secretaría Técnica es una **función** de la organización, no un `membership.role`. GORE / CORFO / SERCOTEC, si entran, son **organizaciones**, no roles. Cambiar de contexto recalcula permisos ya autorizados; no otorga nuevos. El `organizationId` **jamás** viaja del cliente como autoridad.

Guardar **no** es publicar. Toda pantalla que persiste algo debe decir quién puede verlo.

## Qué hay y qué no

| En VS-01 | Fuera (no se declara hecho) |
|---|---|
| Login con Google (OIDC + PKCE; cookie `vt_sid` HttpOnly, SameSite) | Tenant Auth0 institucional (decisión humana A6) |
| Selector de contexto y RLS por organización | Compartir necesidades entre tenants (p. ej. universidad viendo needs de empresa) |
| Alta de necesidad en borrador, documentos bajo RLS, estructuración con IA HITL | Publicar al ecosistema, matching, admisibilidad |
| Conversión a desafío *draft*, historial de auditoría (solo IDs en `detail`) | Tablero M10, comparaciones interinstitucionales, métricas firmadas (P-03) |
| Admin de plataforma (personas, orgs, act-as) cuando aplica | Matriz de visibilidad Secretaría Técnica (P-05) |

Frontend de referencia en Vercel: `https://vinculaterritorio.vercel.app`. El host de PostgreSQL y de `vt-api` en producción sigue abierto (P-25). La sesión en memoria **no** sobrevive a serverless.

## Arranque local (Docker)

Requisito: [Docker Desktop](https://www.docker.com/products/docker-desktop) con Compose v2. El stack local es PostgreSQL 18 (`localhost:55432`), API NestJS (`:3001`) y Next.js (`:3000`).

```bash
# Windows PowerShell
pwsh docker-setup.ps1

# Linux / macOS / Git Bash
bash docker-setup.sh
```

Eso levanta los contenedores, aplica migraciones y deja el producto en:

| Superficie | URL |
|---|---|
| Aplicación | http://localhost:3000 |
| API | http://localhost:3001/api/v1 |
| Salud | http://localhost:3001/api/v1/health |
| PostgreSQL | `localhost:55432` · base `vt_dev` |

Logs: `docker compose logs -f`. Parar: `docker compose down`.

### Variables de entorno

Compose lee `.env.docker` en la raíz (no se versionan secretos). Como mínimo:

- `AUTH0_CLIENT_ID` / `AUTH0_CLIENT_SECRET` — cliente OAuth de Google (el nombre `AUTH0_*` es histórico; el IdP por defecto es `accounts.google.com`)
- `GEMINI_API_KEY` y `VT_AI_PROVIDER` — opcionales; sin clave, la estructuración usa el derivador local (`mock`)

Plantilla de la API: [`vinculaterritorio-repo/apps/api/.env.example`](vinculaterritorio-repo/apps/api/.env.example). Guía de Gemini: [`vinculaterritorio-repo/docs/gemini-setup.md`](vinculaterritorio-repo/docs/gemini-setup.md). **No** copies un `.env` con secretos reales al repositorio.

En local, el callback OIDC debe coincidir carácter por carácter con el cliente de Google (`http://localhost:3000/api/v1/auth/callback`). Next reescribe `/api/v1/*` hacia la API para que la cookie viaje en el mismo origen.

### Fuera de Docker

Node.js **22+**, pnpm **9** (`packageManager` del monorepo) y PostgreSQL 18 en `:55432`. Procedimiento de máquina: [`vinculaterritorio-repo/docs/DEPLOY_LOCAL.md`](vinculaterritorio-repo/docs/DEPLOY_LOCAL.md). Desde `vinculaterritorio-repo/`: `corepack pnpm install` y los scripts `dev` / `test` del workspace.

## Recorrido mínimo (como actor de Ñuble)

1. Abrir http://localhost:3000 → **Ingresar con Google**.
2. Elegir contexto (membresía activa). Una membresía revocada se ve y no se puede activar.
3. Como industria: registrar una necesidad en `/needs/new`. Queda en borrador, visible solo en la org (RLS).
4. Como universidad: estructurar en el detalle (`/needs/{id}`). El texto original y la sugerencia de IA se distinguen; **nada se incorpora sin acción explícita**. «Aplicar» toma el texto tal como quedó editado.
5. Convertir a desafío *draft* cuando el flujo lo permita. Cada cambio relevante deja `audit_event` (sin PII en `detail`).

## Stack

Detalle y prohibiciones: [`STACK_TECNOLOGICO_SAAS.md`](STACK_TECNOLOGICO_SAAS.md) (v1.3). Código y ADR: `vinculaterritorio-repo/` (L-004).

| Capa | Tecnología |
|---|---|
| Web | Next.js 16, React 19, TypeScript, CSS Modules, `@vt/ui` |
| API | NestJS 10+, TypeScript |
| Datos | PostgreSQL 18, RLS `FORCE` en tablas de dominio, `withTenantContext` |
| Identidad | OIDC Google, BFF, cookie opaca `vt_sid` (tokens nunca en JS) |
| IA | Gemini 2.5 Flash cuando hay clave; `mock` en tests y sin proveedor |
| Diseño | [`packages/ui/src/styles/tokens.css`](vinculaterritorio-repo/packages/ui/src/styles/tokens.css) — 3 capas, claro/oscuro, densidades; **39/39** pares WCAG 2.2 AA (`pnpm run check:contrast`) |
| Deploy ahora | Vercel para el frontend. API y Postgres productivos: sin host cerrado |

**No** forman parte del stack: FastAPI, Tailwind, Redis, DuckDB, S3, JWT en el cliente.

Contrato HTTP vigente: [`specs/001-vs01/contracts/openapi.yaml`](specs/001-vs01/contracts/openapi.yaml).

## Mapa del repositorio

Este git es a la vez **definición congelada**, **spec vigente** y **código**. El monorepo de runtime **no** se aplana a la raíz.

| Ruta | Qué es |
|---|---|
| [`definicion/`](definicion/) | Baseline congelado (DMR, MRR, anexos). **Solo lectura.** Discrepancias → [`gobernanza/CONCILIACIONES.md`](gobernanza/CONCILIACIONES.md) |
| [`specs/`](specs/) | Specs `S-###` que citan `VT-*`. Mandan ante conflicto con `definicion/`, con la conciliación citada |
| [`data/`](data/) | Destilado: modelo, roles, métricas (PROPUESTA hasta P-03), privacidad |
| [`vinculaterritorio-repo/`](vinculaterritorio-repo/) | Código, migraciones, ADR, paquetes `apps/*` y `packages/*` |
| [`gobernanza/`](gobernanza/) | Ledger, estado de sesión, preguntas abiertas, actas de gates |
| [`spec.md`](spec.md) | Entrada de producto (el *qué*) |
| [`MAPA.md`](MAPA.md) | Contrato de carpetas |
| [`CLAUDE.md`](CLAUDE.md) | Cómo se trabaja aquí |
| [`AGENTS.md`](AGENTS.md) | Concilio backend / bi / frontend / ui-ux |

ADR: [`vinculaterritorio-repo/docs/adr/`](vinculaterritorio-repo/docs/adr/). Referencia visual de pantallas (no el prototipo C1): [`specs/001-vs01-ui/design/30-shell.html`](specs/001-vs01-ui/design/30-shell.html) … `34-conversion-historial.html`.

## Verificaciones

Se ejecutan; no se declaran. Desde `vinculaterritorio-repo/`:

```bash
corepack pnpm install
corepack pnpm --dir apps/api test
corepack pnpm --dir apps/api exec tsc --noEmit
corepack pnpm run boundaries
corepack pnpm run check:contrast
npx -y @apidevtools/swagger-cli@4 validate ../specs/001-vs01/contracts/openapi.yaml
```

Integridad del baseline documental (13 anexos):

```bash
cd definicion/02_Baseline_Controlado/Anexos/VinculaTerritorio_DMR_V1_0_Baseline_Annexes
tr -d '\r' < VinculaTerritorio_Baseline_SHA256_Manifest.txt | sha256sum -c -
```

Colecciones Postman: [`docs/api/`](docs/api/).

## Invariantes

Texto rector: [`gobernanza/PROMPT_ARRANQUE.md`](gobernanza/PROMPT_ARRANQUE.md). Para qué (Ñuble): [`gobernanza/PROMPT_NUBLE.md`](gobernanza/PROMPT_NUBLE.md).

1. `definicion/` no se edita.
2. Evidencia o silencio: lo ausente se marca; no se inventa.
3. Cero dato sintético. Corpus territorial = Ñuble/Biobío en `data/roles.md`.
4. IDs `VT-*` inmutables; las specs `S-###` los citan.
5. WIP = 1. BoundedLoop = 3.
6. Decisiones humanas en [`gobernanza/PREGUNTAS_ABIERTAS.md`](gobernanza/PREGUNTAS_ABIERTAS.md); el agente **no** las contesta.
7. Nada de PII en logs ni en `audit_event.detail`. Multi-tenancy y RLS en toda tabla de dominio.
8. Ninguna sugerencia de IA se incorpora sin acción de la persona.

## Cómo contribuir en este repo

Una fase o módulo por sesión. Estado: [`gobernanza/SESSION_STATE.json`](gobernanza/SESSION_STATE.json). Plan: [`gobernanza/PLAN_EJECUCION.md`](gobernanza/PLAN_EJECUCION.md). Orquestador: [`gobernanza/PROMPT_CONCILIO.md`](gobernanza/PROMPT_CONCILIO.md).

Cursor: [`.cursor/mcp.json`](.cursor/mcp.json) y comando `/design`. Guía MCP: [`gobernanza/MCP_SETUP.md`](gobernanza/MCP_SETUP.md).

No hay `LICENSE` publicada: es un producto institucional, no un paquete open source.
