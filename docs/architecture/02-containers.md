# 02 — Contenedores y componentes

## PREGUNTA

¿En qué piezas desplegables y paquetes se divide el sistema, y qué hace cada una?

## CÓMO LEERLO

Cajas = aplicaciones desplegables o paquetes del monorepo (pnpm + Turborepo). Flecha = dependencia en tiempo de ejecución o de compilación (dicho en la etiqueta).

## LEYENDA

aplicación · paquete (catálogo) · almacén (plataforma) · externo

## DIAGRAMA

```mermaid
flowchart TB
  LAND["apps/landing<br/>tipo: aplicación · marketing, 1 página"]:::nucleo
  WEB["apps/web<br/>tipo: aplicación · Next.js, 33 páginas"]:::nucleo
  API["apps/api<br/>tipo: aplicación · NestJS, 211 rutas"]:::nucleo
  UI["@vt/ui<br/>tipo: paquete · tokens y componentes"]:::catalogo
  CTR["@vt/contracts<br/>tipo: paquete · tipos compartidos"]:::catalogo
  AUTH["@vt/auth<br/>tipo: paquete · OIDC, sesión, withTenantContext"]:::catalogo
  PG["PostgreSQL 18<br/>tipo: almacén · 73 tablas"]:::plataforma
  IDP["Google OIDC<br/>tipo: externo"]:::externo
  GEM["Gemini<br/>tipo: externo, opcional"]:::externo

  LAND -->|compila con| UI
  WEB -->|compila con| UI
  WEB -->|compila con| CTR
  WEB -->|"HTTP /api/v1"| API
  API -->|compila con| CTR
  API -->|usa| AUTH
  AUTH -->|SQL| PG
  API -->|SQL| PG
  API -->|OIDC| IDP
  API -->|HTTPS| GEM

  classDef nucleo fill:#E8F1FA,stroke:#1F4E79,color:#1F4E79
  classDef catalogo fill:#F4F0FA,stroke:#5B3A8C,color:#5B3A8C
  classDef plataforma fill:#FDECEC,stroke:#8C2F2F,color:#8C2F2F
  classDef externo fill:#F3F4F6,stroke:#4B5563,color:#374151
```

**FUENTE:** `pnpm-workspace.yaml` · `apps/*/package.json` · `packages/*/package.json` · `generated/summary.json`

## TABLA DE HECHOS

| Pieza | Qué es | Cuánto | Evidencia | Nivel |
|---|---|---|---|---|
| `apps/api` | NestJS; prefijo `/api/v1`; guard global `PolicyGuard`, filtro global de errores, interceptor global de idempotencia | 36 clases controlador (35 en producción), 211 rutas, 25 carpetas de módulo | `apps/api/src/main.ts:194`, `app.module.ts:203-277` | VERIFIED_CODE |
| `apps/web` | Next.js App Router; middleware de cookie; proxy/rewrite a la API | 33 páginas, 2 layouts, 31 módulos de servicio | [11](11-frontend.md) | VERIFIED_CODE |
| `apps/landing` | Next.js de marketing | 1 página, 0 llamadas a la API | `apps/landing/src/app/page.tsx` | VERIFIED_CODE; dónde se despliega: UNKNOWN (`CLAUDE.md` nombra un proyecto `vt-landing`) |
| `@vt/auth` | cliente OIDC, `SessionService` (escribe `vt_session`), `withTenantContext` | — | `packages/auth/src/{oauth,session}.service.ts`, `db-context.ts` | VERIFIED_CODE |
| `@vt/contracts` | tipos compartidos API ↔ web (p. ej. `RequestContext`) | — | `packages/contracts` | VERIFIED_CODE |
| `@vt/ui` | tokens CSS y componentes | — | `packages/ui/src/styles/tokens.css` | VERIFIED_CODE |
| PostgreSQL | una instancia por entorno, ambas con la base `vt` (local en `:55432`; producción en Railway) | 73 tablas, 3 vistas, 51 con RLS FORCE (medido el 05-10-2026 en `vt_dev` local con 71 migraciones; eran 47 el 23-09). Producción: NO MEDIDO aquí | [04](04-data-atlas.md) | VERIFIED_DB (local) |
| Redis, colas, S3, workers | — | 0 | `docker-compose.yml`, `generated/runtime-inventory.json` | VERIFIED_CODE (no existen) |

## COMPONENTES DE LA API (límites, no archivos)

| Componente | Responsabilidad | Entrada | Salida | Depende de | Dónde |
|---|---|---|---|---|---|
| Middleware de contexto | resolver la sesión y armar `req.context` | cookie `vt_sid` | `RequestContext` | `vt_session`, `platform_admin` | `request-context/request-context.middleware.ts` |
| Límite de peticiones | contar peticiones por identidad | `req.context` | 429 o pasa | `rate_limit_counter` | `guards/limite-de-peticiones.middleware.ts` |
| `PolicyGuard` (global) | autorización por política y rol | metadato `@RequirePolicy` + `req.context` | pasa / 401 / 403 | — | `guards/policy.guard.ts` |
| Controladores | HTTP, validación de entrada, forma de la respuesta | petición | DTO + código | servicios | `controllers/*.controller.ts`, `modules/auth/auth.controller.ts` |
| Servicios y repositorios | reglas de negocio y SQL | `tx`, `ctx`, entrada | filas | `withTenantContext`, pool | `modules/*/*.service.ts`, `db/*.repository.ts` |
| Pool | conexión como `vt_app` + `SET ROLE vt_app_runtime` | — | transacción | PostgreSQL | `db/pool.ts:27-79` |
| Interceptor de idempotencia (global) | repetir la respuesta de un reintento | cabecera de idempotencia | respuesta guardada | `idempotency_record` | `interceptors/idempotencia.interceptor.ts` |
| Adaptadores de IA | mock o Gemini, con interruptor | texto de la necesidad | sugerencia | Gemini (opcional) | `modules/ai/` |

Patrón dominante en servicios: funciones de módulo `export const x = async (tx, ctx, …)` que abren `withTenantContext` y ejecutan SQL directo sobre `pg` (sin ORM). VERIFIED_CODE (p. ej. `modules/needs/need.service.ts:154`).

## CONTENEDORES LOCALES (docker-compose)

| Servicio | Imagen / build | Puerto en el host |
|---|---|---|
| `vt_postgres` | `postgres:18-alpine` | `127.0.0.1:55432` |
| `vt_api` | `Dockerfile.api` | `3001` |
| `vt_web` | Dockerfile de la web | `3000` |

## FUENTE

`docker-compose.yml` · `apps/api/src/app.module.ts` · `apps/api/src/main.ts` · `packages/*` · `generated/summary.json`
