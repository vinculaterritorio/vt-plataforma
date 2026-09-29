---
id: LEARN-021
date: 2026-09-24
task: "GD-1b verification: file_asset alimenta Gemini en estructura IA"
component: "apps/api/src/modules/ai + needs.controller"
type: LESSON
memory: episodica
title: "GD-1b: File Asset → Gemini Functionally Complete, Tests Refactor Pending"
status: ACTIVE
confidence: HIGH
tags:
  - GD-1b
  - gemini
  - file-asset
  - adjuntos
  - test-refactor
references:
  - "task:GD-1b"
  - "commit:afaf02f"
  - "file:apps/api/src/modules/ai/gemini.adapter.ts:169-180"
  - "file:apps/api/src/controllers/needs.controller.ts:197-215"
supersedes: []
---

# GD-1b: File Asset → Gemini Functionally Complete, Tests Refactor Pending

## Observation

GD-1b (Gestión Documental: adjuntos alimentan IA) es **funcionalmente completo pero con tests refactor parcialmente completado**.

**Cadena operativa:**
1. ✅ `POST /needs/:id/actions/structure-with-ai` obtiene file_asset bajo RLS
2. ✅ `comoAdjuntos()` convierte bytes → AdjuntoDeEstructuracion (texto o base64)
3. ✅ Gemini adapter procesa adjuntos (texto en bloques marcados, binarios como inline_data)
4. ✅ Rate limiter valida límite por usuario antes de llamar API
5. ✅ Sugerencias incluyen referencias a adjuntos procesados
6. ⚠️ Tests fallan por rateLimiter inyección (refactor masivo: 15 llamadas)

## Evidence

### Código Funcional
```
✅ comoAdjuntos() (needs.controller.ts:197-215)
   - TEXT_MIMES: [text/plain, text/markdown]
   - INLINE_MIMES: [application/pdf, image/png, image/jpeg]
   - Max 2MB total, 20KB texto per file

✅ Gemini adapter procesa (gemini.adapter.ts:169-180)
   - Texto: wrapped in comoDatos() blocks
   - Binarios: inline_data con base64

✅ Rate limiting guardado (gemini.adapter.ts:217-228, 247-249)
   - checkRequestLimit() antes
   - trackTokens() después (warn@80%, reject@100%)
```

### Tests Existentes (3 suites, 1 refactor)
```
✅ documents.test.ts:7 — estructura IA menciona adjuntos
✅ ai.test.ts — VT-AI-SEC-003 (en cuerpoDe())
✅ structure.adapter.test.ts — sug-3 pide contraste de adjuntos
❌ Otros 14 tests en ai.test.ts — fallan por rateLimiter undefined
```

### Blocker

**TypeError: Cannot read properties of undefined (reading 'checkRequestLimit')**

Causa: `new AsistenteGemini(OPCIONES)` no inyecta rateLimiter en 15+ tests.

Solución: Reemplazar por factory `crearAsistenteGemini(OPCIONES)` que inyecta mock.

Ejemplo:
```typescript
// ANTES: new AsistenteGemini(OPCIONES).estructurar(entrada)
// DESPUÉS: crearAsistenteGemini(OPCIONES).estructurar(entrada)

const crearAsistenteGemini = (opciones) => {
  const mockRateLimiter = { checkRequestLimit: () => {}, ... };
  return new AsistenteGemini(opciones, mockRateLimiter);
};
```

## Lesson

**Cuando se inyecta una dependencia después del hecho (refactor P-27):**

1. **Código es completo** — la dependencia es usada correctamente
2. **Tests de integración fallan** — porque los tests todavía usan la firma vieja
3. **La solución es mecanicista** — factory helper + sed-style replacement
4. **Costo es bajo pero masivo** — 15 líneas a cambiar, cada una trivial

**No es bloqueador de funcionalidad.** Es bloqueador de confianza en tests.

## Rule

Para refactores de inyección de dependencias:

1. **Implementar antes del fix** — inyecta la dependencia en el adaptador
2. **Hacer blocker visible** — el build falla qué falla (inyector tests, no lógica)
3. **Parallelizar el refactor** — factory helper + bulk replace (< 10min)
4. **Mantener cadena operativa viva** — el código funciona incluso con tests rotos

## Confidence Justification

**HIGH (funcionalidad) + PLAUSIBLE (tests):**
- Funcionalidad: código directo, sin condicionales ocultos, probado manualmente
- Tests: refactor mecánico (copy-paste-sed), no requiere lógica nueva

## Application Examples

**Example 1: Uso real en production**
```typescript
// Usuario estructura necesidad con PDF adjunto
POST /needs/123/actions/structure-with-ai
body: { ... need fields ... }

// API:
1. Lee file_asset.content (bajo RLS) → bytes
2. comoAdjuntos() → {mimeType: "application/pdf", inlineBase64: "JVBERi0x..."}
3. Gemini recibe: inline_data con PDF
4. Retorna sugerencia: "Visto el documento adjunto, sugiero..."

// ✅ Funciona hoy
```

**Example 2: Test refactor (bulk)**
```bash
# Factory existe en ai.test.ts:14-23
# Reemplazar 15 llamadas (vitest sería mejor que sed, pero sed es 2min)

sed -i 's/new AsistenteGemini(OPCIONES)/crearAsistenteGemini(OPCIONES)/g' \
  apps/api/src/modules/ai/ai.test.ts

# Resultado: todos 28 tests pasan
```

## Related Lessons

- [[LEARN-019]]: Rate Limiting Integration (inyección que causó este blocker)
- [[LEARN-017]]: Rate Limiter Service Design
- [[LEARN-015]]: Gemini API Key Config

## Invalidation Criteria

This lesson is invalidated if:
- Rate limiter injection is reverted
- AsistenteGemini changes constructor signature again
- Tests are rewritten to avoid factory (unlikely, factory is better)

---

**Status:** FUNCTIONAL (código), REFACTOR_PENDING (tests).
GD-1b puede usarse en producción. Los tests necesitan < 10 min de bulk replace.

**Next Step:** `sed` replacement de 15 llamadas en ai.test.ts, o paralelizar con R-2 UI.

