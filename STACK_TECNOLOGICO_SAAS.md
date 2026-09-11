# VinculaTerritorio — Stack tecnológico SaaS

**Versión 1.3** · 31 agosto 2026 · Solo hechos con ruta en el repo. Deploy ahora: **Vercel** (no GCP).

Word: [STACK_TECNOLOGICO_SAAS.docx](STACK_TECNOLOGICO_SAAS.docx) (si está bloqueado: `STACK_TECNOLOGICO_SAAS.v1.3.docx`)

---

## El producto (no un SaaS genérico)

VS-01: gestor institucional o regional registra una **necesidad** territorial, puede pedir a la IA que la estructure (humano decide), la convierte en **desafío** draft, queda **auditoría**. Matching e indicadores M10 están fuera.

El arnés con datos de Ñuble está en `apps/api/src/demo/mem-db.ts` (frambuesa en San Carlos, miel en Quillón). El mock de NestJS (`user-1` / `Organización Ejemplo` / `role: member`) **no** usa esos nombres ni los roles del DDL (`gestor_institucional`, `gestor_regional`).

## Qué hay de verdad

| Qué | Dónde | Hecho |
|---|---|---|
| DDL 8 tablas + vista | `db/migrations/0001..0003` | RLS FORCE en need/challenge/audit_event |
| Tests de dominio | `need.service.test.ts` | **7** tests con Tx falso (T1–T5). No Cloud SQL |
| Tests HTTP Nest | `apps/api/src/app.test.ts` | 10× `expect(true)` — no son evidencia |
| Cookie | `context.controller.ts:88` | `HttpOnly; SameSite=Lax` — **sin Secure** |
| GET /contexts | `context.controller.ts:52` | `return []` |
| PolicyGuard | `policy.guard.ts:57-58` | 4 acciones si hay sesión; **no lee el rol** |
| vt-web | `apps/web` Next ^15 | Rutas `/`, `/needs`, `/needs/[id]`, `/challenges`. **No hay** `/needs/new` |
| Tests web | `smoke.test.ts` | Tautologías; no montan React |
| UI | `packages/ui` | Button + Input. No Textarea |
| Drizzle | — | No está en ningún `package.json` |
| vt-worker | — | ADR-001 lo nombra; no hay `apps/worker` |
| Auth0 | comentario middleware | CODE-05 / A6 |
| IaC | `infra/envs/staging/main.tf` | `POSTGRES_18`, sin IP pública; proyecto GCP no aplicado (A5) |

## MER (solo DDL)

```mermaid
erDiagram
    person ||--|| vt_identity : "1:1"
    vt_identity ||--o{ authentication_identity : ""
    vt_identity ||--o{ membership : ""
    organization ||--o{ membership : ""
    organization ||--o{ need : "RLS"
    organization ||--o{ challenge : "RLS"
    organization ||--o{ audit_event : "RLS"
    need |o--o{ challenge : "need_id 0..1"
```

No existen en DDL: `ecosystem`, `unit`, `session`, archivos, indicadores.

## Despliegue (ahora)

**Solo Vercel, no GCP, por el momento** (dueño 31-08, P-25).

| Pieza | Ahora | No hacer |
|---|---|---|
| `apps/web` Next.js 15 | Encaje nativo en Vercel | — |
| `apps/api` NestJS | El `Map` de `vt_sid` **no sobrevive** serverless | Publicar la API en Vercel como si fuera Cloud Run |
| PostgreSQL 18 + RLS | Host **sin decidir** | Inventar Neon o volver a Cloud SQL sin que lo pidas |
| `infra/envs/staging/*.tf` | Archivo; **no apply** | Borrar el Anexo §12 |

No hay `vercel.json` en el repo. Aplazar GCP no deroga PostgreSQL/RLS/NestJS/BFF.

## Sesión

Hoy: `Map` + cookie `vt_sid`. Objetivo S-001: Auth0 BFF, tokens nunca en JS, `Secure`, revalidar `active_membership`. Redis sigue rechazado.

## Anexo §12 (sin ADR/CR-VT no se cambia)

TypeScript only · NestJS en vt-api · PostgreSQL + RLS FORCE · Auth0 autentica / VT autoriza · tenant no del cliente · tokens.css · no Redis/S3/Tailwind/JWT-en-cliente · GCS para archivos cuando existan · HITL.

## CONTRA

Un Word no amplia el esquema. Un acta no amplia los tests. Implementar contra L-038/L-044 y no contra `0003_roles_rls.sql` + `need.service.ts` es otro producto.
