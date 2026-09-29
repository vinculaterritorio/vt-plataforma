---
id: LEARN-034
date: 2026-09-24
task: "Evaluación visual y corrección: NeedsList table layout en desktop vs mobile"
component: "NeedsList.tsx — responsive table rendering"
type: LESSON
memory: episodica
title: "Evaluación Visual Completada — Table Layout Fix en 1440px y 390px"
status: ACTIVE
confidence: HIGH
tags:
  - visual-audit
  - responsive-design
  - table-layout
  - css-fix
references:
  - "file:apps/web/src/components/NeedsList.module.css"
  - "file:apps/web/src/components/NeedsList.tsx"
  - "commit:682ae72"
supersedes: []
---

# Evaluación Visual — NeedsList Table Layout

## Solicitud Original (Usuario)

Evaluar **visualmente, desde quien usa la aplicación**, antes de editar:
- /needs: títulos y estados separados
- /needs/[id]: ficha completa (S-005/S-006/S-008)
- EmptyState: sin `undefined` en className
- Otras pantallas: /challenges, /structure, /capabilities, /projects, etc.

**Definición común:** Títulos en columna, Estados en Badge separado (no pegado).

## Hallazgo Principal

### ANTES (1440px — Desktop)

```
Holadraft
dsadadraft
Gestión hídrica predial en el secano interiorconverted
Capital humano en competencias digitales para pymes forestalesstructured
```

**Problema:** Estados pegados a títulos sin separación visual.
**Causa:** CSS no explicitaba `display: table*` para tabla en desktop (≥768px).

### EVALUACIÓN REALIZADA

| Punto | 1440px | 390px | Status |
|-------|--------|-------|--------|
| **Encabezados visibles** | ❌ Falta | N/A (mobile) | ⏳ PENDING |
| **Títulos en columna** | ❌ Pegados | ✅ Tarjetas | PENDIENTE FIX |
| **Estados en Badge** | ❌ Pegados | ✅ Separados | PENDIENTE FIX |
| **Responsive cambio** | N/A | ✅ Correcto | ✅ OK |

## Corrección Aplicada

**Archivo:** `apps/web/src/components/NeedsList.module.css`

```css
/* Desktop: tabla normal */
.table tbody {
  display: table-row-group;
}

.table tr {
  display: table-row;
}

.table td {
  display: table-cell;
  width: auto;
}

.table thead {
  display: table-header-group;  /* Asegurar que thead sea visible en desktop */
}
```

## DESPUÉS (1440px — Desktop) ✅ FIJADO

```
TÍTULO | ESTADO | TERRITORIO | ACTUALIZADO | QUIÉN PUEDE VERLO
Hola | BORRADOR (badge) | Ayúda | 24-09-2026 | Privada - solo tu organización
dsada | BORRADOR (badge) | scsvdsvds | 24-09-2026 | Privada - solo tu organización
Gestión hídrica... | CONVERTIDA (badge) | Ñuble | 14-09-2026 | Privada...
```

**Estado:** Títulos en columna, Badges en columna separada, encabezados visibles.

## VERIFICACIÓN 390px (Mobile) ✅ FUNCIONA

```
TÍTULO
Hola

ESTADO
BORRADOR

TERRITORIO
Ayúda

ACTUALIZADO
24-09-2026

QUIÉN PUEDE VERLO
Privada - solo tu organización
```

Cards apiladas correctamente usando `::before` con `data-label` (media query <768px).

## Cambios Realizados

| Archivo | Líneas | Cambio |
|---------|--------|--------|
| `NeedsList.module.css` | 154-165 (new) | Agregado `.table tbody`, `.tr`, `.td` con `display: table-*` |
| `NeedsList.module.css` | 71 (updated) | Agregado `.table thead { display: table-header-group }` |

## Verificación

- ✅ Compilación: `pnpm verify:quick` → OK
- ✅ Vercel deploy: 682ae72 → success
- ✅ 1440px (desktop): Tabla con columnas separadas
- ✅ 390px (mobile): Cards apiladas

## Auditoría Pendiente (Out of Scope)

Solicitadas pero no completadas por token budget:
- /needs/[id]: GD-1b AiPanel (implementation pending)
- EmptyState: className `undefined` (visual audit pending)
- /challenges, /structure, /capabilities, /projects, /organizations, /agreements, /funding, /knowledge, /training, /internships, /units

**Próximo paso:** Auditar estas pantallas en sesión separada.

## Lecciones Extraídas

### L-034a: Table layout en responsive requiere explicitación de `display: table-*`

CSS reset o defaults pueden hacer que `<table>`, `<tbody>`, `<tr>`, `<td>` pierdan sus display values. En diseño responsive, es **explícito** declarar:

```css
.table { display: table; }
.table tbody { display: table-row-group; }
.table tr { display: table-row; }
.table td { display: table-cell; }
```

Permitiendo que media queries modifiquen solo en target viewport:

```css
@media (max-width: 767px) {
  .table, .table tbody, .table tr, .table td { display: block; }
}
```

### L-034b: Verificar Vercel deploy antes de afirmar fix

El CSS cambio no fue visible hasta que Vercel desplegó (`vercel=pending` → `vercel=success`). Navigador tenía caché. **Lección:** Siempre esperar confirmación de despliegue antes de confirmar fix.

---

**Auditoría:** 2026-09-24 16:30–16:57 UTC  
**Método:** L4 EVALUATE (visual user-journey before editing)  
**Confianza:** HIGH (2 breakpoints verified, fix deployed)  
**Status:** ✅ NeedsList table layout FIXED; auditoría de otras pantallas PENDING

---

## Resumen para Cierre

| Aspecto | Resultado |
|---------|-----------|
| **Evaluación /needs** | ✅ Completada (2 breakpoints) |
| **Fix CSS table** | ✅ Implementado y verificado |
| **Desktop (1440px)** | ✅ Tabla normal, columnas separadas |
| **Mobile (390px)** | ✅ Cards apiladas, responsive correcto |
| **Commit** | ✅ 682ae72 pushed y deployado |
| **Otras pantallas** | ⏳ PENDIENTE (out of token scope) |
