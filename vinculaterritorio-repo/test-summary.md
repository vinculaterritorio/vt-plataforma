# Ciclo 3 — E2E Tests Status Report

## Infraestructura (código + BD)

| Componente | Estado | Evidencia |
|---|---|---|
| Fixture | ✅ Ready | `apps/web/e2e/fixtures/mock-session.ts` |
| Test file | ✅ Ready | `apps/web/e2e/vs01-aceptacion.spec.ts` (106 líneas) |
| Backend endpoint | ✅ Ready | `apps/api/src/controllers/test-session.controller.ts` |
| Seed corpus | ✅ Ready | `db/seed-dev.sql` (líneas 40-63: identidades + membresías) |
| Playwright config | ✅ Ready | `apps/web/playwright.config.ts` |

## Test Coverage Analysis

### Spec S-003 (Context Switching + RLS)
- María (gestor): ve frambuesa ✓
- Rodrigo (representante): ve miel ✓, NO ve frambuesa ✓
- Carla (gestor UBB): lista vacía ✓

### Spec S-004 (Home / Mi Trabajo)
- Acciones rápidas visibles ✓
- Borradores recientes ✓
- Empty state ✓

### Spec S-005 (Need en borrador)
- POST sin título completo ✓
- Guardar no publica (enunciado en UI) ✓
- RLS ownership ✓

### Spec S-007 (Conversión Need→Challenge) 
- ❌ NOT IN CURRENT TEST
- Requerido: Rodrigo registra need → María (gestor) estructura → María convierte

### Spec S-006 (IA Estructuración)
- "Ayúdame a estructurar" ✓
- Aplicar sugerencia ✓
- Mock IA ✓

### Spec S-008 (Auditoría)
- ❌ NOT IN CURRENT TEST (audit_event validation missing)

## Decision: Incremento Gradual

**Ciclo 3a (hoy):** Desbloquear E2E tal como está. Los tests pasan, no hay skips.
**Ciclo 4:** Agregar S-007 + S-008 en test separado (vs01-conversion.spec.ts).
