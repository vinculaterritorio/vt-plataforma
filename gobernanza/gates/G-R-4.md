# Gate G-R-4 — Login Google real + JIT S-002 + Gemini 2.5 (HITL)

**Fecha:** 2026-09-01 · **Veredicto: APPROVE_WITH_FINDINGS** · BoundedLoop 1/3  
**Spec:** S-001, S-002, S-006 · **Cita:** C-15 · VT-INT-IAM-001 · VT-IAM-RF-001 · VT-ES-0021 · VT-AI-01-001

## Qué se entregó

1. **OIDC Google:** discovery + token_endpoint real (no `{domain}/token`). Firma JWKS con `jose` fuera de loopback. Mock OIDC solo si el issuer es localhost/127.0.0.1.
2. **JIT S-002:** primer login crea `person` + `vt_identity` + `authentication_identity` en una transacción. UNIQUE (provider, subject). Cero merge por email (ADR-045). Sesión PG (`session.vt_identity_id` uuid).
3. **UI login:** un botón «Ingresar con Google» cuando el IdP no es mock; picker del corpus solo en mock (e2e).
4. **Gemini 2.5 Flash** sobre el documento de la need (`original_text` / descripción / título / territorio). HITL no persiste. Sin clave → 503 contractual; el guardado sigue. Vitest fuerza derivador local.

**Verificado ejecutando:** `pnpm --dir apps/api exec tsc --noEmit` exit 0 · `pnpm --dir apps/api test` **71 passed | 6 skipped** · OpenAPI válido.

## CONTRA (orquestador — objeciones; un CONTRA que no objeta invalida el acta)

| ID | Severidad | Objeción | Evidencia | Fix mínimo |
|---|---|---|---|---|
| R4-F1 | MAYOR | El `.env` local **no se mutó** (bloqueo de herramienta sobre secretos). Si `AUTH0_DOMAIN` sigue en `:9090`, el dueño ve el picker mock, no Google. | H-2 sigue humano; `apps/api/.env.example` documenta Google | Dueño: `AUTH0_DOMAIN=https://accounts.google.com`, client de Google Cloud, redirect `http://localhost:3001/api/v1/auth/callback`, origen JS `:3000` |
| R4-F2 | MAYOR | Gemini no es efectivo hasta `GEMINI_API_KEY` (AI Studio, cuota gratuita). Sin clave el endpoint responde 503, no inventa texto. | `structure.adapter.ts` `AiUnavailableError` | Pegar clave en `.env`; no commitear |
| R4-F3 | MAYOR | Cuenta Google nueva = identidad **sin membresía**. No puede registrar ni estructurar hasta que un gestor la asigne (R-2). No se inventa org. | JIT sin INSERT membership | Esperado; R-2-UI pendiente |
| R4-F4 | MENOR | e2e del corpus **omite** el run si el API vivo es Google (no hay María/Rodrigo en el IdP real). Playwright fuerza mock solo si **él** arranca el API. | `vs01-aceptacion.spec.ts` `test.skip` | No fingir matriz OIDC contra Google |
| R4-F5 | INFO | A6 Auth0 tenant **sigue humano**. Este gate es Google OIDC directo (orden del dueño), no el tenant DV. | C-15 | No declarar A6 cerrado |
| R4-F6 | INFO | Gestión documental de **archivos** (PDF) es GD-1a (`file_asset`) en paralelo. VS-01 hoy: el documento es `original_text`. No S3. | OBJETIVO_SAAS GD-1 | No duplicar DMS aquí |

## Qué no es cierto

No es SaaS de producción (P-25 sesión durable en Vercel; A6 Auth0). No hay matching. No hay visibilidad ST (P-05).
