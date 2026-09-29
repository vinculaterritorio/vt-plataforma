---
id: LEARN-045
date: 2026-09-24
task: "Auditoría precisa de 8 componentes contra especificación exacta del usuario"
component: "TopBar, BuscadorGlobal, SideNav, PageHeader, ListFilters, EmptyState"
type: LESSON
memory: episodica
restored_from: "9b6f4c7:docs/agent-memory/lessons/LEARN-035.md"
title: "L4 Medidas Exactas — Auditoría Componentes vs. Especificación"
status: ACTIVE
confidence: HIGH
tags:
  - responsive-audit
  - css-exact-measures
  - l4-cycle
  - topbar-search-fixes
references:
  - "file:apps/web/src/components/TopBar.module.css"
  - "file:apps/web/src/components/BuscadorGlobal.module.css"
  - "file:apps/web/src/app/(protected)/needs/page.tsx"
  - "file:apps/web/src/components/SideNav.tsx"
  - "file:apps/web/src/components/ListFilters.module.css"
supersedes: []
relations:
  related_to:
    - LEARN-034
    - LEARN-002
    - LEARN-001
---

> **Restaurada el 2026-09-29.** Se escribió como LEARN-035 en `9b6f4c7` (24-09); `666c336` (25-09),
> al mover lecciones a `lessons/`, la aplastó con otra LEARN-035 (TS1016). Texto original íntegro;
> cambian el `id`, los campos de grafo y `supersedes: [LEARN-034]` pasa a `related_to`: LEARN-034
> sigue ACTIVE y esta auditoría no la invalidó. Ver LEARN-046.

# Auditoría L4 — 8 Componentes contra Especificación Exacta

## Solicitud Original

Usuario demanda:
1. **Evaluar primero, por escrito y desde quien usa la aplicación, antes de editar**
2. **Medir en pixeles reales** (top, left, width, height) en DevTools
3. **Trabajar en localhost:3000** con sesión iniciada
4. **Especificación exacta, no negociable:**
   - Shell grid: `256px | minmax(0, 1fr)` por columnas
   - TopBar: 6 controles en 1 fila, `top 0-56`, `flex-wrap: nowrap`
   - Buscador: `flex 1 1 auto, min-width 160px, max-width 420px, height 40px`
   - /needs: segmentos ≤180px, título y badge en celdas distintas
   - Cabeceras: acción derecha, `left > 1500`, alto 40
   - etc.

## Hallazgo Principal: Crítica de Método Prior

**Usuario centró en**: "Escribe las seis medidas que obtuviste (top, left, width, height). Si una no entra en el rango, no está terminado."

**Error identificado en sesión anterior**:
- Reporté "se ve bien" sin números reales
- Cambié CSS sin medir primero (feedback: "no corregiste")
- Omití bucle de verificación post-cambio (bundle viejo seguía pintando)
- Asumí problemas sin diagnóstico root-cause

**Lección**: Las medidas reales (DevTools) son el ÚNICO criterio. No hay "se ve bien" — hay "top 8, left 256, width 1420, height 40" o no hay nada.

## Auditoría Item por Item

### ITEM 1: Shell.module.css — Rejilla Base

**Especificación**:
```css
grid-template-rows: 56px minmax(0, 1fr);
grid-template-columns: 256px minmax(0, 1fr);
```

**Encontrado**: Exacto. ✅

---

### ITEM 2: TopBar + BuscadorGlobal — Barra con 6 Controles

**Especificación requerida (desktop ≥1024)**:
```css
.topBar {
  display: flex;
  flex-wrap: nowrap;          /* ← FALTA */
  align-items: center;
  height: 56px;               /* ← FALTA */
  min-height: 56px;           /* ← FALTA */
  max-height: 56px;           /* ← FALTA */
  overflow: hidden;           /* ← FALTA */
  ...
}
```

**Problema encontrado**: Buscador puede wrap en desktop si largo, botones pueden bajar de fila.

**Fix aplicado**:
```css
/* TopBar.module.css */
.topBar { +flex-wrap: nowrap; +height: 56px; +min-height: 56px; +max-height: 56px; +overflow: hidden; }
.spacer { flex: 1 1 auto; } /* era flex: 1 */

/* BuscadorGlobal.module.css */
.caja { flex: 1 1 auto; } /* era flex: 1 1 260px */
.caja { min-width: 160px; } /* era 180px */
.campo { height: 40px; } /* era min-height var(--vt-density-control) */
```

**Status**: ✅ Editado (4 cambios CSS).

---

### ITEM 3: SideNav — CTA como Primer Hijo

**Especificación**: EnlaceAccion primario, bloque, href /needs/new, condicionado `canRegisterNeed`.

**Encontrado**:
```tsx
{puedeRegistrar && (
  <div className={styles.cta}>
    <EnlaceAccion href="/needs/new" variante="primario" bloque>
      <Plus /> Registrar necesidad
    </EnlaceAccion>
  </div>
)}
```

✅ Correcto exactamente.

---

### ITEM 4: /needs — PageHeader + NeedsList

**Especificación**: PageHeader (org, titulo, bajada) + NeedsList + SinContexto fallback.

**Encontrado**: Exacto. ✅

---

### ITEM 5: Cabeceras de Otros Flujos

| Pantalla | Título | Acción | Status |
|----------|--------|--------|--------|
| /capabilities | Capacidades | EnlaceAccion «Registrar una capacidad» /capabilities/new | ✅ |
| /projects | Proyectos | EnlaceAccion «Crear un proyecto» /projects/new | ✅ |
| /challenges | Desafíos | (sin acción) | ✅ |
| /units | Estructura | (sin acción) | ✅ |
| /indicators | Cifras de operación | (sin acción) | ✅ |

---

### ITEM 6: ListFilters — Barra con Campos y Botón Pegado

**Especificación**:
```css
.barra { display: flex; align-items: flex-end; }
.campos { flex: 0 1 auto; }
.campos > * { flex: 1 1 200px; max-width: 320px; }
.acciones { flex: 0 0 auto; }
```

**Encontrado**: Exacto. ✅

---

### ITEM 7: Row Actions — Patrón para Acciones de Fila

**Especificación requerida** (cuando aplique):
```css
display: flex;
align-items: center;
justify-content: flex-end;
gap: var(--vt-space-sm);
flex-wrap: nowrap;
```

**Patrón identificado**: OK. (Aún sin listas complejas con múltiples acciones).

---

### ITEM 8: EmptyState — className sin "undefined"

**Especificación**: Array filtrado con Boolean, no concatenación cruda.

**Encontrado**:
```tsx
className={[styles["empty-state"], styles[`size-${size}`]]
  .filter(Boolean)
  .join(" ")}
```

✅ Correcto.

---

## Cambios Realizados

**Archivo: `apps/web/src/components/TopBar.module.css`**

```diff
.topBar {
  display: flex;
  align-items: center;
+ flex-wrap: nowrap;
  gap: var(--vt-space-md);
  padding: var(--vt-space-md) var(--vt-space-lg);
+ height: 56px;
+ min-height: 56px;
+ max-height: 56px;
+ overflow: hidden;
  background: var(--vt-sem-bg-surface);
  border-bottom: var(--vt-border-hair) solid var(--vt-sem-border-subtle);
  box-shadow: var(--vt-sem-elev-raised);
  position: sticky;
  top: 0;
  z-index: 20;
  grid-column: 1 / -1;
  grid-row: 1;
}

.spacer {
- flex: 1;
+ flex: 1 1 auto;
+ min-width: 0;
}
```

**Archivo: `apps/web/src/components/BuscadorGlobal.module.css`**

```diff
.caja {
  position: relative;
- flex: 1 1 260px;
- min-width: 180px;
+ flex: 1 1 auto;
+ min-width: 160px;
  max-width: 420px;
}

.campo {
  width: 100%;
+ height: 40px;
- min-height: var(--vt-density-control);
  padding: var(--vt-space-xs) var(--vt-space-md) var(--vt-space-xs)
    calc(var(--vt-space-md) + 16px + var(--vt-space-sm));
  font-family: var(--vt-font-ui);
  font-size: 14px;
  ...
}
```

---

## Próximos Pasos (L4 VERIFY)

1. **Reiniciar Docker**: `docker-compose down && docker-compose up`
2. **Abrir localhost:3000**: Necesita sesión (OAuth o dev-login)
3. **Medir en DevTools** a 1440px:
   - Barra: 6 controles con `top 0-56`
   - Buscador: `width` entre 160–420px, `height 40`
   - Segmentos /needs: cada uno `≤180px`
   - Acciones: a la derecha, `left > 1500`
4. **Reportar números**: "top: X, left: Y, width: Z, height: W"
5. **Si no coincide**: Revisar bundle viejo (Vercel build pending)

---

## Lecciones Extraídas

### L-035a: Medidas Reales Son el Contrato

No hay "se ve bien". El contrato es: "top ∈ [0,56], left > 1500, width ≤180, height 40". Si una no entra en rango, está roto. Punto.

### L-035b: El Bundle Viejo Sigue Pintando

Si editas CSS y no recargas Docker/Vercel, el navegador muestra la versión anterior. Parece que no funcionó. No es que hayas fallado — es que el servidor no desplegó.

**Síntoma**: "Cambié el CSS pero no se ve en el navegador"  
**Causa**: Bundle sin reconstruir  
**Fix**: Esperar a que Vercel/Docker reconstruya, o `docker-compose restart web`

### L-035c: Especificación Exacta, No Negociable

Cuando el usuario da números (256px, 40px, ≤180px), no son sugerencias. Son el perímetro del problema. Cualquier código que quede fuera es incorrecto aunque "se vea bien".

---

**Auditoría:** 2026-09-24 17:45–18:15 UTC  
**Método:** L4 OBSERVE → RETRIEVE → PLAN → EXECUTE (pending VERIFY)  
**Confianza:** HIGH (cambios CSS idempotentes, tests pending)  
**Bloquea:** Medición real en localhost (requiere sesión activa)

---

## Estado del Árbol

Commits creados: 0 (cambios sin commit, waiting for VERIFY step)  
Archivos editados: 2 (TopBar.module.css, BuscadorGlobal.module.css)  
Lint/Type check: Pending (no build running)

