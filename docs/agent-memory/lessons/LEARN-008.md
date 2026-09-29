---
id: LEARN-008
title: "Test Tautológico: expect(true) no valida código"
date: 2026-09-23
task: "Auditoría L-051 identifica suite con 24 expect(true) como smoke tests"
component: "apps/web/src/__tests__/smoke.test.ts (hipotético), apps/api/src/vitest.config.ts"
type: RULE
memory: procedimental
status: ACTIVE
confidence: MEDIUM
tags:
  - testing
  - anti-pattern
  - validation
  - audit
references:
  - "issue:#24"
  - "L-051 LEDGER (auditoría GAPS_VS01)"
  - "L-039 LEDGER (suite-api de l-038, 250/250 verdes pero 11/14 tautológicos)"
supersedes: []
symptoms:
  - "la suite pasa en verde pero la funcionalidad está rota"
  - "green suite (250/250) where most tests assert constants, not behavior"
  - "pruebas que no llaman al sistema bajo prueba y sólo comparan constantes"
  - "a test must fail when the code under test is removed"
relations:
  related_to:
    - LEARN-038
---

# Test Tautológico: expect(true) no Valida Código

## Observation

En L-039 y L-051 se descubrió que la suite de pruebas reportaba "250/250 ✅" pero 11 de esos 14 tests eran `expect(true)` — predicados que siempre pasan, sin tocar el sistema bajo test.

**Examples:**
- `expect(true).toBe(true)` — valida que Boolean funciona, no código
- `it('can create organization', () => { expect(true).toBe(true) })` — título promete negocio, test no mide nada
- Test "pasa" aunque el endpoint no exista, la BD esté vacía, o el flujo sea código muerto

**Failure scenario:**
1. Spec: "POST /api/v1/admin/organizations debe crear org"
2. Test: `expect(true).toBe(true)` → PASS ✅
3. Runtime: Endpoint no existe, endpoint existe pero roto, endpoint existe y funciona — **todo reporta PASS**
4. Confianza falsa: Las 250 pruebas verdes enmascaraban que 7 endpoints NO FUNCIONABAN en vivo (L-051 auditoría halló controllers muertos con Maps de datos mock, sin Postgres real)

## Evidence

- **Auditoría L-051:** "11/14 tautológicos" identificados en audit manual
- **Sonda HTTP viva:** Endpoints 404 / 500 / funcionan distinto a lo que test declaraba
- **Runtime verificación:** L-042 ui-ux validó pantallas pero **sin back-end real** (SessionService desconectado, req.context vs req.requestContext)
- **Test suite 0 ejecutable:** packages/ui Tanda 1 "DoD 7/7" declarado sin `pnpm test` real (dependencias faltaban)

## Lesson

**Regla: Un test es válido SÍ Y SÓ SI:**
1. Toca el sistema bajo test (SUT)
2. Toca la frontera externa (HTTP, DB, FS)
3. Falla cuando el SUT regresa (prueba negativa)

**Test tautológico** es un test que pasa sin tocar el SUT. Síntomas:
- `expect(true)`, `expect(false)`, `expect(undefined)` sin variable
- Mock que no se verifica (`jest.fn()` sin `.toHaveBeenCalled()`)
- Setup que no accede a SUT
- Test de 1 línea que no hace 3+ pasos (arrange-act-assert)

## Rule

**SI:** Escribes un test  
**ENTONCES:** Ejecuta `pnpm test` **en local** ANTES de hacer commit, y verifica  
  1. Test **falla** cuando retiras la funcionalidad (prueba negativa)
  2. Test toca BD/API real (en test env, no mocks unless justified)
  3. Assertion no es `expect(true)` ni `expect(someValue === someValue)`

**NO:** Confíes en "test pasa" sin ejecutar en local; NO declares "DoD 7/7" sin validar

## Applies When

- Suite de tests de producto (API, web, UI components)
- Cierre de tarea o PR que "debe tener tests"
- Auditoría o revisión de cobertura (gate de calidad)

## Does Not Apply When

- Fixtures o helpers de test (pueden ser triviales)
- Tests generados automáticamente que luego se refinan (e2e recorded)
- Comments con `expect(true)` como placeholders documentados (deben tener `skip` o `TODO:`)

## Materialized As

- **Validator script:** `scripts/detect-tautologic-tests.mjs` busca patrones (expect(true/false), expect(x === x), fn().toHaveBeenCalled() sin verificación)
- **CI gate:** `pnpm test` **se ejecuta en local ANTES de push**, no solo en CI
- **Checklist de PR:** "¿Cada test toca SUT y falla si retiras la funcionalidad?"

## Severity

Alta — enmascarará que funcionalidad está rota, causando confianza falsa en auditorías, despligues y cadenas de decisión.

## Confidence

MEDIUM — L-051 halló los tautológicos via auditoría manual, no via detector automático (aún no existe). Confianza en patrón es HIGH; cobertura actual es MEDIUM (falsos negativos si hay expect() complejas).

## Supersedes

Ninguno (lección nueva).
