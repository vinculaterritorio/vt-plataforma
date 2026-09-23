# 01 — Contexto del sistema e integraciones

## PREGUNTA

¿Qué sistemas, aplicaciones, actores y servicios externos existen hoy, y cómo se conectan?

## CÓMO LEERLO

Arriba los actores; en el centro lo que está en este repositorio; al costado sólo los externos que el **código** invoca. Cada flecha lleva el protocolo.

## LEYENDA

núcleo = en este repositorio · externo = fuera del repositorio · la etiqueta dice el tipo; el color no es el único portador

## DIAGRAMA

```mermaid
flowchart TB
  GI["Personas de organizaciones<br/>tipo: actor<br/>3 roles de membresía"]:::externo
  PA["Administración de plataforma<br/>tipo: actor<br/>fila en platform_admin"]:::externo

  WEB["apps/web · Next.js<br/>tipo: aplicación · Vercel"]:::nucleo
  API["apps/api · NestJS<br/>tipo: aplicación · Railway"]:::nucleo
  PG["PostgreSQL 18<br/>tipo: almacén · RLS FORCE<br/>archivos en bytea"]:::nucleo

  IDP["Google OIDC<br/>tipo: externo · único IdP"]:::externo
  GEM["Google Gemini<br/>tipo: externo · opcional"]:::externo

  GI -->|HTTPS| WEB
  PA -->|HTTPS| WEB
  WEB -->|"/api/v1/* mismo origen, cookie vt_sid"| API
  API -->|"SQL como vt_app_runtime"| PG
  API -->|"OIDC + PKCE"| IDP
  API -->|"HTTPS generateContent"| GEM

  classDef nucleo fill:#E8F1FA,stroke:#1F4E79,color:#1F4E79
  classDef externo fill:#F3F4F6,stroke:#4B5563,color:#374151
```

## TABLA DE HECHOS

| Hecho | Nivel | Evidencia |
|---|---|---|
| Web Next.js en `apps/web`, API NestJS en `apps/api`, PostgreSQL 18 | VERIFIED_CODE | `apps/*/package.json`, `docker-compose.yml` |
| Local: `vt_postgres` en `127.0.0.1:55432` (base `vt_dev`), API en 3001, web en 3000 | VERIFIED_CODE | `docker-compose.yml:7, 82` |
| Producción: web en Vercel, API en Railway, base `vt` | documentado en `CLAUDE.md`; **no verificado** en esta reconstrucción | — |
| Un único proveedor de identidad: Google OIDC por discovery; en local puede ser un mock | VERIFIED_CODE | `apps/api/src/modules/auth/oidc.config.ts:2-19, 154`; `auth.controller.ts:279-290` |
| Las variables `AUTH0_DOMAIN`, `AUTH0_CLIENT_ID`, `AUTH0_CLIENT_SECRET` configuran **Google** (nombre heredado) | VERIFIED_CODE | `oidc.config.ts:4` (DD-005) |
| IA: adaptador mock por defecto; Gemini sólo con `AI_PROVIDER` + `GEMINI_API_KEY` + `GEMINI_ACEPTO_USO_DE_DATOS`; `AI_KILL_SWITCH` corta | VERIFIED_CODE; qué corre en producción: UNKNOWN | `apps/api/src/modules/ai/ai.registry.ts:27-92` |
| Archivos subidos: columna `bytea` en `file_asset`; no hay almacenamiento externo | VERIFIED_DB | `generated/db-inventory.json` |
| Sin colas, workers, cron ni webhooks | VERIFIED_CODE | `generated/runtime-inventory.json → async: []` |
| Hosts externos que el código cita: `accounts.google.com`, `generativelanguage.googleapis.com` (y dos ejemplos de interfaz) | VERIFIED_CODE | `generated/runtime-inventory.json → external_hosts` |

## INTEGRACIONES EXTERNAS

Sólo sistemas operacionales. Un paquete npm no es una integración.

| Sistema | Propósito | Dirección | Protocolo / auth | Código | Si falla |
|---|---|---|---|---|---|
| Google OIDC | autenticar personas | API → Google | OIDC authorization code + PKCE; secreto de cliente en `AUTH0_CLIENT_SECRET` | `modules/auth/auth.controller.ts:297-621`, `packages/auth/src/oauth.service.ts` | no se puede entrar; en producción no arranca con configuración mock (`oidc.config.ts:106`) |
| Google Gemini | sugerir estructura de una necesidad | API → Google | HTTPS, `GEMINI_API_KEY` | `modules/ai/gemini.adapter.ts` | la ruta responde `VT_AI_PROVIDER_UNAVAILABLE`; el registro de uso admite `outcome = no_disponible` (`modules/ai/usage.service.ts:45`) |
| Vercel | alojar la web | despliegue | — (fuera del código) | `vercel.json`, `apps/web/vercel.json` | — |
| Railway | alojar la API y la base | despliegue | CLI; `scripts/desplegar-api.sh` | — | — |
| Correo, almacenamiento de objetos, analítica, observabilidad externa | — | — | — | **no existen en el código** | N/A |

Variables de entorno leídas por el código: 31 (lista en `generated/INVENTARIO.md` → «Entorno»).

## FUENTE

`docker-compose.yml` · `apps/api/src/modules/auth/` · `apps/api/src/modules/ai/` · `generated/runtime-inventory.json` · `generated/db-inventory.json`
