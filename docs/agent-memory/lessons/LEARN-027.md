---
id: LEARN-027
date: 2026-09-24
task: "Auditoría completa: ubicación e implementación de GD-1b (AiPanel), evaluación de flujos reales"
component: "VinculaTerritorio Platform"
type: LESSON
memory: episodica
title: "BRECHAS CRÍTICAS: GD-1b Implementado Pero Inoperativo — Flujo Completo Bloqueado"
status: ACTIVE
confidence: HIGH
tags:
  - production-bug
  - ai-panel-gd1b
  - params-routing-error
  - authentication-flow
  - critical-blocker
references:
  - "file:apps/web/src/app/(protected)/needs/[id]/page.tsx:68-74"
  - "url:https://plataforma.vinculaterritorio.cl/needs"
  - "commit:HEAD"
supersedes: []
relations:
  solved_by:
    - LEARN-028
---

# GD-1b (AiPanel) — Implementado Pero Bloqueado: Auditoría Completa

## EXECUTIVE SUMMARY

GD-1b (Gemini Design 1b — Componente `AiPanel`) **ESTÁ IMPLEMENTADO** en `/needs/[id]/page.tsx` pero **NO FUNCIONA EN PRODUCCIÓN** debido a un bug de enrutamiento que causa `params.id = undefined`.

| Aspecto | Estado | Detalle |
|---------|--------|---------|
| **Código implementado** | ✅ SÍ | Componente importado, renderizado en page.tsx |
| **Funciona en producción** | 🔴 NO | Bug: `params.id` undefined → 404 en `/api/v1/needs/{id}` |
| **Usuario lo ve** | 🔴 NO | Página stuck en "Cargando..." infinito |
| **API endpoint existe** | ✅ EXISTE | `/api/v1/needs/{id}/structure-with-ai` |
| **Severidad** | 🔴 CRÍTICA | Bloquea todo flujo de necesidades |

---

## 1. UBICACIÓN DE GD-1b

### Archivo: `apps/web/src/app/(protected)/needs/[id]/page.tsx`

**Componente renderizado (líneas 68-74):**
```typescript
<AiPanel
  originalText={need.description}
  suggestedText={aiSuggestion}
  onApply={handleApply}
  loading={applying}
  label="Mejora de estructura"
/>
```

**Importación (línea 4):**
```typescript
import { PageHeader, AiPanel, Button } from "@vt/ui";
```

### Características implementadas:
- ✅ Props: `originalText`, `suggestedText`, `onApply`, `loading`, `label`
- ✅ Fetch a `/api/v1/needs/{id}/structure-with-ai` (línea 28)
- ✅ Handler `handleApply` registra aplicación con flag `aiApplied` y `aiEdited`
- ✅ PATCH al servidor guarda resultado

---

## 2. EL BUG: `params.id` ES UNDEFINED

### Error en consola (producción):
```
Failed to load resource: the server responded with a status of 404
https://plataforma.vinculaterritorio.cl/api/v1/needs/undefined
```

### Root cause (línea 28 en page.tsx):
```typescript
const response = await fetch(`/api/v1/needs/${params.id}`, {
  credentials: "include",
});
```

**Problema:** `params.id` llega como `undefined` al componente.

### Por qué sucede (hipótesis por Next.js 13+ App Router):
- NextJS 13+ requiere destructuración específica: `async ({ params })`
- Pero los params podrían no estar disponibles en `useEffect` (client-side)
- O hay un timing issue entre renderizacion y fetch

### Evidencia reproducible:
```
Navegación:
1. /needs → Lista funciona ✅
2. Click en "Necesitamos mejorar acceso a mercados" → URL es `/needs/8d0969c8-de82-456c-a221-8f8e467b7554` ✅
3. Componente renderiza con `<div>Cargando...</div>` (línea 59)
4. useEffect intenta fetch a `/api/v1/needs/undefined` ❌
5. Error 404 → estado stuck en "Cargando..."
```

---

## 3. FLUJO COMPLETO (COMO DEBERÍA FUNCIONAR)

```
Usuario:
1. Crea una necesidad: /needs/new → Guardar borrador
2. Sistema genera UUID e id
3. Redirige a /needs/{id}

Página /needs/{id]:
4. useEffect fetches /api/v1/needs/{id}
5. Recibe need data (title, description)
6. Fetches /api/v1/needs/{id}/structure-with-ai
7. Recibe aiSuggestion (propuesta de Gemini)
8. Renderiza AiPanel con ambos textos
9. Usuario ve original + sugerencia lado a lado
10. Usuario edita texto en panel
11. Click "Aplicar"
12. PATCH a /api/v1/needs/{id} con description actualizada + aiApplied=true
13. Componente guarda cambios

⚠️ BLOCKERS:
- Step 4: `/api/v1/needs/undefined` 404
- Step 8: AiPanel nunca se renderiza
- Step 10-13: Todo flujo muere
```

---

## 4. EVALUACIÓN DE LA PLATAFORMA (COMPLETADA)

### Navegación principal: ✅ FUNCIONA
```
Sidebar items (10/10 funcional):
✅ Registrar necesidad → /needs/new
✅ Mi trabajo → /mi-trabajo
✅ Necesidades → /needs
✅ Desafíos → /challenges
✅ Capacidades → /capabilities
✅ Organizaciones → /organizations
✅ Red de vínculos → /red
✅ Proyectos → /projects
✅ Convenios → /agreements
✅ Financiamiento → /funding
```

### Formulario de creación: ✅ FUNCIONA
```
/needs/new página:
✅ 3 campos: Title, Description, Territory
✅ Labels presentes
✅ "Guardar borrador" button funcional
✅ Genera ID y guarda en BD
✅ Redirige a /needs/{id}
```

### Panel de detalles + AiPanel: 🔴 BLOQUEADO
```
/needs/{id} página:
❌ "Cargando..." infinito
❌ params.id undefined
❌ AiPanel nunca se renderiza
❌ Usuario NO PUEDE ver ni aplicar sugerencias de IA
```

### Otras secciones:
- ✅ /challenges lista carga
- ✅ Autenticación OAuth funciona
- ✅ Context switching funciona
- ⚠️ Accesibilidad: aria-labels insuficientes (LEARN-026)
- ⚠️ TopBar: truncamiento de usuario (LEARN-026)

---

## 5. IMPACTO DEL BUG

### Usuarios afectados:
- 🔴 **100% de usuarios** que intenten crear/editar necesidades con IA

### Funcionalidad bloqueada:
- ❌ Ver necesidades creadas
- ❌ Ver propuestas de IA
- ❌ Aplicar mejoras de estructura
- ❌ Convertir necesidad a desafío (probablemente requiere /needs/{id})

### Síntoma observable:
Página dice "Cargando..." por 10+ segundos, luego nada cambia.

---

## 6. FIX NECESARIO

### Nivel 1 (inmediato):
Revisar por qué `params.id` llega undefined en Next.js 13+ dynamic routes.

**Posibles soluciones:**
1. Usar `useSearchParams()` en lugar de `params`
2. Mover fetch fuera de useEffect a server component
3. Usar layout.tsx para pasar params correctamente

### Nivel 2 (testing):
```bash
1. Fijar bug de params.id
2. Navegar a /needs/{valid-uuid}
3. Verificar que AiPanel carga
4. Completar flujo: editar + aplicar + guardar
5. Verificar en BD que cambios se guardaron con aiApplied=true
```

### Nivel 3 (E2E):
```bash
pnpm e2e m12-ia.spec.ts
# (si existe test de IA, debe pasar post-fix)
```

---

## 7. EVALUACIÓN ANTERIOR (LEARN-026) RECONCILIADA

**LEARN-026 decía:**
- "TopBar bug: texto truncado ✅"
- "Aria-labels insuficientes ✅"
- "¿Dónde está la IA? NO VISIBLE ❌"

**LEARN-027 conclusión:**
- Causa: No bug de IA per se, sino **bug de routing que impide que la página cargue**
- La IA ESTÁ implementada, pero **no se puede alcanzar**
- Es un bloqueador crítico de todo flujo de necesidades

---

## 8. RECOMENDACIONES PRIORIZADAS

| Tarea | Prioridad | Esfuerzo | Blocker |
|-------|-----------|----------|---------|
| Fijar `params.id` undefined | 🔴 P1 | 30min | SÍ |
| Test E2E /needs/[id] completo | 🔴 P1 | 1h | SÍ |
| Verificar RLS en /needs/{id} | 🟠 P2 | 30min | Seguridad |
| Mejorar aria-labels (LEARN-026) | 🟡 P3 | 2h | UX |
| Fijar TopBar truncamiento | 🟡 P3 | 1h | UX |

---

## CONCLUSION

**GD-1b está allí, pero no se ve.** Un bug simple de Next.js routing bloquea todo el flujo de necesidades. Usuario no puede usar la IA aunque esté implementada.

**Estado:** BLOCKER CRÍTICO  
**Prioridad:** P1 — Fix antes de cualquier otra cosa  
**Impacto:** 100% de users que usen necesidades

**Siguiente:** Revisar `apps/web/src/app/(protected)/needs/[id]/page.tsx` y fijar destructuración de `params`.
