# Acta Gate G-CODE-01 — Contratos y servicios de dominio VS-01

**Fecha:** 2026-08-27 · **Veredicto:** `APPROVE_WITH_FINDINGS`
**Concilio:** núcleo + revisión de los tres roles exigida por L-004 para integrar a `vinculaterritorio-repo/`: **BE** (servicios/SQL contra DDL real), **UI** (contratos espejo del OpenAPI que consumirá vt-web), **BI** (audit_event emite los eventos que alimentan M-02/M-07/M-08 de D2).

## Verificado ejecutando (no describiendo)
| Control | Resultado |
|---|---|
| Tests unitarios de reglas inviolables (T1..T5 + 2) | ✅ **7/7 passed** (`vitest run`, 2 ejecuciones) |
| T1 contexto de tenant antes de toda query (ADR-042) | ✅ |
| T2 organization_id de ctx aunque el input lo contrabandee (VT-TST-VS01-013) | ✅ |
| T3 auditoría NeedCreated con detail solo-IDs, sin texto libre (D5 §2.2) | ✅ |
| T4 doble conversión → VT_NEED_ALREADY_CONVERTED (S-007) | ✅ |
| T5 guardado no toca original_text/visibility/organization_id (S-005) | ✅ |
| Fronteras ADR-001 | ✅ `check-boundaries.mjs`: sin cruces |
| Typecheck estricto | ✅ `tsc --noEmit` limpio |

## Alcance del módulo
`packages/contracts` (api-types espejo del OpenAPI + DomainError/ErrorCodes + index), `packages/auth/index`, `need.service` y `challenge.service` reales (framework-free sobre Tx + withTenantContext), package.json de workspace (contracts/auth/api), instalación pnpm y lockfile.

## Objeciones de CONTRA (textuales)
1. "Tests con Tx falso no prueban RLS real." — **Acogida:** correcto; la RLS real ya la prueba `db/tests/cross-tenant.sql` (8/8, Registro Día 0 §8) y su corrida en CI/staging sigue pendiente (P-11/P-12/A5). Este gate prueba la *lógica de servicio*, y así se rotula.
2. "guardarBorrador no implementa la precondición optimista (B-06) que el OpenAPI anuncia como 409." — **Acogida como finding C01-1:** `expectedVersion` queda declarado opcional en el contrato; implementación en CODE-03 con decisión de mecanismo (updated_at precondition vs columna version).

## Findings
C01-1 (concurrencia optimista pendiente) · C01-2 (endpoints HTTP aún no existen — CODE-03) · C01-3 (typecheck de vitest.config excluido; añadir @types/node en CODE-03).
