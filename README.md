# VinculaTerritorio

SaaS B2B **multi-tenant** de vinculación universidad–territorio en Ñuble y Biobío.

Universidad, industria y Estado administran fondos en la región. Esta plataforma muestra **en qué necesidad territorial se trabaja, quién la sostiene y qué quedó registrado**. No es un CRUD de iniciativas ni un panel de IA de demostración.

**Slice vigente: VS-01** — identidad, contexto organizacional, necesidad en borrador, asistencia de IA con humano en el circuito, conversión a desafío *draft* y auditoría.

Matching, publicación al ecosistema, admisibilidad y tablero de impacto (M10) **no** están en este slice. El producto no está cerrado como SaaS productivo.

Preview: [web-vt-5419.vercel.app](https://web-vt-5419.vercel.app) · Snapshot operativo: [`ESTADO.md`](ESTADO.md) · Qué se construye: [`spec.md`](spec.md)

## Quién hace qué

Tres actos distintos. Destil en [`data/roles.md`](data/roles.md).

| Quién | Rol de membresía | En VS-01 |
|---|---|---|
| Industria | `representante_empresarial` | **Registra** la necesidad de su empresa |
| Universidad | `gestor_institucional` | **Estructura** (no origina el ingreso) |
| Secretaría Técnica | `gestor_regional` en org `operador` | Contexto y home. Es una **función** de la organización, no un rol extra |

GORE, CORFO y SERCOTEC, si entran, son **organizaciones**, no roles. Cambiar de contexto recalcula permisos ya autorizados; no otorga nuevos. El `organizationId` **jamás** viaja del cliente como autoridad.

Guardar **no** es publicar. Toda pantalla que persiste algo dice quién puede verlo.

## Qué hay y qué no

| En VS-01 | Fuera de este slice |
|---|---|
| Login con Google (OIDC + PKCE; cookie `vt_sid` HttpOnly, SameSite) | Tenant Auth0 institucional |
| Contexto activo y RLS por organización | Compartir necesidades entre tenants |
| Borrador de necesidad, documentos bajo RLS, IA HITL | Publicar, matching, admisibilidad |
| Desafío *draft* y auditoría (solo IDs en `detail`) | Tablero M10 y métricas firmadas |
| Admin de plataforma cuando aplica | Matriz de visibilidad de la Secretaría Técnica |

```mermaid
flowchart LR
  Navegador --> Web["vt-web · Next.js · :3000"]
  Web --> API["vt-api · NestJS · :3001"]
  API --> PG[("PostgreSQL 18 · RLS FORCE")]
  API --> IdP["Google OIDC"]
```

## Arranque local

Requisito: [Docker Desktop](https://www.docker.com/products/docker-desktop) con Compose v2.

```bash
pwsh docker-setup.ps1    # Windows
# o
bash docker-setup.sh     # Linux / macOS
```

| Superficie | Dónde |
|---|---|
| Aplicación | http://localhost:3000 |
| API | http://localhost:3001/api/v1 |
| Salud | http://localhost:3001/api/v1/health |
| PostgreSQL | `localhost:55432` · base `vt_dev` |

Logs: `docker compose logs -f`. Parar: `docker compose down`.

Compose espera `AUTH0_CLIENT_ID` y `AUTH0_CLIENT_SECRET` (cliente OAuth de Google; el prefijo `AUTH0_*` es histórico). `GEMINI_API_KEY` es opcional: sin clave, la estructuración usa el derivador local. Plantilla de la API: [`apps/api/.env.example`](apps/api/.env.example). El callback local debe coincidir con el cliente de Google: `http://localhost:3000/api/v1/auth/callback`.

Sin Docker: Node.js 22+, pnpm 9, PostgreSQL 18 en `:55432`. Luego `corepack pnpm install` y los scripts del `package.json`.

## Recorrido mínimo

1. http://localhost:3000 → **Ingresar con Google**.
2. Elegir contexto. Una membresía revocada se ve y no se puede activar.
3. Como industria: registrar en `/needs/new`. Queda en borrador, visible solo en la org.
4. Como universidad: estructurar en `/needs/{id}`. Original y sugerencia de IA se distinguen; nada se incorpora sin acción explícita. «Aplicar» toma el texto ya editado.
5. Convertir a desafío *draft* cuando el flujo lo permita. Cada cambio relevante deja `audit_event` sin PII en `detail`.

## Stack

| Capa | Tecnología |
|---|---|
| Web | Next.js 16, React 19, TypeScript, CSS Modules, `@vt/ui` |
| API | NestJS 10+ |
| Datos | PostgreSQL 18, RLS `FORCE`, `withTenantContext` |
| Identidad | OIDC Google, BFF, cookie opaca (tokens nunca en el navegador) |
| IA | Gemini cuando hay clave; `mock` en tests |
| Visual | [`packages/ui/src/styles/tokens.css`](packages/ui/src/styles/tokens.css) — contraste WCAG 2.2 AA medido (`pnpm run check:contrast`) |
| Deploy | Vercel (frontend). Host de API y Postgres productivos: abierto |

**No** forman parte del stack: FastAPI, Tailwind, Redis, DuckDB, S3, JWT en el cliente.

Contrato HTTP: [`specs/001-vs01/contracts/openapi.yaml`](specs/001-vs01/contracts/openapi.yaml). Decisiones: [`docs/adr/`](docs/adr/). Detalle: [`STACK_TECNOLOGICO_SAAS.docx`](STACK_TECNOLOGICO_SAAS.docx).

## Mapa

Código en la raíz. Definición y gobernanza en `docs/`. Navegación: [`MAPA.md`](MAPA.md).

| Ruta | Qué es |
|---|---|
| [`apps/web`](apps/web) · [`apps/api`](apps/api) | Next.js y NestJS |
| [`packages/ui`](packages/ui) · [`packages/auth`](packages/auth) · [`packages/contracts`](packages/contracts) | Tokens, sesión/RLS, tipos OpenAPI |
| [`db/migrations`](db/migrations) | DDL y políticas RLS |
| [`specs/001-vs01`](specs/001-vs01) | Spec vigente `S-001`…`S-009` y OpenAPI |
| [`data/`](data) | Destilado: roles, modelo, métricas, privacidad |
| [`docs/definicion/`](docs/definicion) | Baseline congelado. **Solo lectura.** |
| [`docs/gobernanza/`](docs/gobernanza) | Proceso, gates, conciliaciones |
| [`docs/operaciones/`](docs/operaciones) | Runbooks locales y de deploy |
| [`CLAUDE.md`](CLAUDE.md) | Cómo se trabaja aquí |

Ante conflicto entre spec y baseline: manda la spec, con fila en [`docs/gobernanza/CONCILIACIONES.md`](docs/gobernanza/CONCILIACIONES.md).

## Verificaciones

Se ejecutan; no se declaran.

```bash
corepack pnpm install
corepack pnpm --dir apps/api test
corepack pnpm --dir apps/api exec tsc --noEmit
corepack pnpm run boundaries
corepack pnpm run check:contrast
npx -y @apidevtools/swagger-cli@4 validate ./specs/001-vs01/contracts/openapi.yaml
```

## Invariantes

1. `docs/definicion/` no se edita.
2. Evidencia o silencio. Cero dato sintético. IDs `VT-*` inmutables.
3. Multi-tenancy y RLS en toda tabla de dominio. Nada de PII en logs ni en `audit_event.detail`.
4. Ninguna sugerencia de IA se incorpora sin acción de la persona.
5. Las decisiones humanas no las contesta el agente.

No hay licencia open source publicada: es un producto institucional.
