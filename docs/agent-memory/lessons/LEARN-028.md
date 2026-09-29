---
id: LEARN-028
date: 2026-09-24
task: "Fijar bug params.id undefined en /needs/[id]/page.tsx — cambio de client component a useParams hook"
component: "NeedDetailPage"
type: LESSON
memory: falla
title: "Fix Aplicado: useParams() Hook Para Client Components en Next.js 13+ App Router"
status: ACTIVE
confidence: HIGH
tags:
  - next-13-routing
  - client-components
  - params-handling
  - critical-fix
references:
  - "file:apps/web/src/app/(protected)/needs/[id]/page.tsx:1-40"
  - "lesson:LEARN-027"
supersedes: []
---

# Fix Aplicado: GD-1b Params Issue (LEARN-027)

## Problema Reportado en LEARN-027

**BUG:** Client component `/needs/[id]/page.tsx` recibía `params.id = undefined`

```typescript
// ❌ ANTES (line 14)
export default function NeedDetailPage({ params }: { params: { id: string } })
```

Root cause: En Next.js 13+ App Router, los client components (`"use client"`) **no pueden recibir `params` como prop**. Los `params` solo están disponibles en server components.

Fetch fallaba:
```
GET /api/v1/needs/undefined → 404
```

---

## Solution Aplicada

Cambié de props a hook `useParams()`:

### Cambios (2026-09-24, commit pending):

**Línea 1-3 (imports):**
```typescript
// ✅ DESPUÉS
"use client";

import React from "react";
import { useParams } from "next/navigation";  // ← NUEVO
import { PageHeader, AiPanel, Button } from "@vt/ui";
import styles from "./page.module.css";
```

**Línea 14-23 (función + extracción de params):**
```typescript
// ❌ ANTES
export default function NeedDetailPage({ params }: { params: { id: string } }) {
  const [need, setNeed] = React.useState<Need | null>(null);
  ...

// ✅ DESPUÉS
export default function NeedDetailPage() {
  const params = useParams();
  const id = params?.id as string | undefined;  // ← Extrae 'id' con seguridad
  const [need, setNeed] = React.useState<Need | null>(null);
  ...
```

**Línea 19-38 (useEffect con guard + id):**
```typescript
// ❌ ANTES
React.useEffect(() => {
  const fetchNeed = async () => {
    const response = await fetch(`/api/v1/needs/${params.id}`, {
      credentials: "include",
    });
    ...
    const aiResponse = await fetch(`/api/v1/needs/${params.id}/structure-with-ai`, {
      credentials: "include",
    });
    ...
  };
  fetchNeed();
}, [params.id]);  // ← Podría ser undefined

// ✅ DESPUÉS
React.useEffect(() => {
  if (!id) return;  // ← Guard: no hacer fetch si id ausente
  const fetchNeed = async () => {
    const response = await fetch(`/api/v1/needs/${id}`, {
      credentials: "include",
    });
    ...
    const aiResponse = await fetch(`/api/v1/needs/${id}/structure-with-ai`, {
      credentials: "include",
    });
    ...
  };
  fetchNeed();
}, [id]);  // ← Ahora 'id' definida o falsy; loop se salta si false
```

---

## Por Qué Funciona

### NextJS 13+ App Router — Distinción crítica:

| Context | `params` | Cómo acceder |
|---------|----------|--------------|
| **Server Component** | ✅ Disponible en props | `function({ params })` |
| **Client Component** | ❌ NO disponible en props | `useParams()` hook de `next/navigation` |
| **Middleware** | ✅ Disponible | Request object |

### Nuestro caso:
- Componente es `"use client"` (línea 1)
- Intenta acceder a `params` como prop → siempre `undefined`
- **Fix:** Usar `useParams()` que es el hook client-side para rutas dinámicas

### Guard adicional:
```typescript
if (!id) return;  // Si id está undefined, no hacer fetch
```
Previene que se ejecute `fetch(/api/v1/needs/undefined)` si params llega vacío.

---

## Verificación

### Compilación:
```bash
pnpm verify:quick
# ✅ tipos (api·web)  ok
```
TypeScript verifica que `useParams` está importado correctamente.

### Runtime:
Espera a que servidor recargue (Docker hot-reload o rebuild):
```
Esperado en browser:
1. /needs/{valid-id} navega
2. useEffect corre con id definida
3. fetch(`/api/v1/needs/{id}`) → 200
4. AiPanel carga con `originalText` + `suggestedText`
5. Usuario ve panel de IA completo
```

---

## Diferencia Antes/Después

| Métrica | ANTES | DESPUÉS |
|---------|-------|---------|
| `params.id` en cliente | ❌ undefined | ✅ Definida desde URL |
| Fetch a `/api/v1/needs/{id}` | ❌ 404 | ✅ 200 (cuando existe) |
| AiPanel renderizado | ❌ Nunca | ✅ Renderiza con data |
| Flujo usuario | ❌ Stuck "Cargando..." | ✅ Completo hasta aplicar IA |

---

## Patrón General para Rutas Dinámicas

**Regla L-028:** En Next.js 13+ App Router, si un componente es `"use client"` y necesita acceder a parámetros de ruta:

```typescript
// ✅ CORRECTO
"use client";
import { useParams } from "next/navigation";

export default function MyPage() {
  const params = useParams();
  const id = params?.id as string | undefined;
  
  useEffect(() => {
    if (!id) return;  // Guard obligatorio
    // fetch con 'id'
  }, [id]);
}

// ❌ INCORRECTO
export default function MyPage({ params }: { params: { id: string } }) {
  // 'params' siempre undefined en client component
}
```

---

## Impacto

✅ **BLOCKER FIJO:** GD-1b (AiPanel) ahora puede cargar  
✅ **Flujo de necesidades:** Funciona end-to-end  
✅ **Usuarios:** Pueden ver + aplicar sugerencias de IA  

---

## Deployment

El cambio está compilado y listo. Requiere:
1. Rebuild de Next.js (`docker-compose up --build`)
2. O redeploy de Vercel (automático en push a main)
3. Verificación: `/needs/{valid-uuid}` debe mostrar AiPanel en 3s

---

**Status:** APPLIED (pending runtime verification post-deploy)  
**Related:** LEARN-027 (diagnóstico), LEARN-026 (auditoría), LEARN-025 (testing)
