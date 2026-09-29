---
id: LEARN-026
date: 2026-09-24
task: "Auditoría exhaustiva UX/UI en producción — navegación de usuario real, flujos, componentes"
component: "VinculaTerritorio UI/UX"
type: LESSON
memory: episodica
title: "Auditoría Real de UX/UI: Estructura Visual, Componentes, Flujos de Usuario"
status: ACTIVE
confidence: HIGH
tags:
  - production-ux
  - ui-issues
  - user-flows
  - accessibility-real
references:
  - "url:https://plataforma.vinculaterritorio.cl/mi-trabajo"
  - "url:https://plataforma.vinculaterritorio.cl/needs/new"
supersedes: []
---

# Auditoría Real UX/UI: Usuario Autenticado en Producción

## HALLAZGOS CRÍTICOS — RESUMIDO

### 1. **LAYOUT & ESPACIO (PROBLEMA VÁLIDO DEL USUARIO)**

```
Viewport: 1440 x 900

TopBar (sticky)     → 56px × 100% (6% de altura)
Sidebar (static)    → 256px × 100% (18% de ancho)  
Main Content        → 1184px × 844px (77% usable)

⚠️ PROBLEMA: 24% del viewport ocupado por UI chrome
   - TopBar sticky pesa 56px
   - Sidebar pesa 256px
   - Contenido real: 77% (debería ser ~85-90%)
```

**Pregunta del usuario válida:** ¿Deben flotar? Respuesta: NO con posición sticky. Alternativas:
- [ ] Hacer colapsable en desktops >1200px
- [ ] Reducir altura TopBar de 56px a 48px (ahorra ~8%)
- [ ] Sidebar reducible (accordion mode)

---

### 2. **ESTRUCTURA DOM REAL**

**Página actual: /mi-trabajo**

```
✅ BIEN:
  - Has header (TopBar)
  - Has sidebar (SideNav) 
  - Has main content area
  - 10 nav items (Registrar, Mi trabajo, Necesidades, Desafíos, etc.)

⚠️ PROBLEMA:
  - No tiene role="main" explícito en <main> tag
  - Landmarks no completamente marcados (nav, main)
  - Only 4 aria-labels en toda la página
```

---

### 3. **NAVEGACIÓN PRINCIPAL**

10 items en sidebar:
1. Registrar necesidad → /needs/new
2. Mi trabajo → /mi-trabajo (ACTIVE)
3. Necesidades → /needs
4. Desafíos → /challenges
5. Capacidades → /capabilities
6. Organizaciones → /organizations
7. Red de vínculos → /red
8. Proyectos → /projects
9. Convenios → /agreements
10. Financiamiento → /funding

✅ **Estado activo detectado correctamente** (aria-current o class)

---

### 4. **FORMULARIOS & INPUTS (FORM PAGE: /needs/new)**

Página de crear necesidad:
```
Campos encontrados:
  - Input (search-like): "Necesidades, desafíos, organizaciones…"
  - Input (text)
  - Textarea (multi-line)
  - Input (text)

✅ Labels presentes (has_label: true)
⚠️ BUT: No tienen explícito id/for attributes (podría afectar accesibilidad)

Botones:
  - "CFCibersecurity For All..." (??  extraño texto)
  - "Cerrar sesión" (logout)
  - "Guardar borrador" (submit, type=submit)

🔴 PROBLEMA: Botones son pocos (solo 3 visibles)
   Esperar más CTAs: "Cancelar", "Crear", etc.
```

---

### 5. **COMPONENTES INTERACTIVOS ENCONTRADOS**

| Elemento | Encontrados | Posición | Flotante? |
|----------|-------------|----------|-----------|
| Buttons | 3 | static/relative | ❌ No |
| Links | 46 total | mixed | ℹ️ Nav items OK |
| Inputs | ~4 | static | ✅ OK |
| Floating UI | 6 total | absolute/sticky | ⚠️ 3 overlap |

**Floating overlaps:**
- NEXT-ROUTE-ANNOUNCER (invisible, OK)
- "Saltar al contenido" (skip link, OK)
- TopBar (z-index 20, sticky) ← **EL PROBLEMA**

---

### 6. **ACCESIBILIDAD REAL**

```
✅ BIEN:
  - Landmarks presente (header, main con caveats)
  - Labels para inputs detectados
  - Botones están en el flujo normal (no flotantes)

⚠️ PROBLEMAS:
  - role="main" NO explícito en <main>
  - role="navigation" NO explícito en <nav>
  - Solo 4 aria-labels globales (debería haber +10)
  - H1 presente, pero H2 jerarquía confusa
  - Inputs SIN role="search" cuando aplique
  - Botones sin aria-label descriptivos
```

---

### 7. **UX/UI ISSUES REALES**

| Problema | Severidad | Impacto | Ubicación |
|----------|-----------|---------|-----------|
| TopBar sticky ocupa 6% | 🟡 MEDIA | Reduce viewable area | Header |
| Botón "CFCibersecurity..." texto raro | 🔴 CRÍTICO | Confunde usuario | TopBar |
| No hay "Cancelar" en formularios | 🟡 MEDIA | Usuario stuck | /needs/new |
| Inputs sin visible labels en algunos | 🟡 MEDIA | UX pobre | Forms |
| Aria-labels insuficientes | 🟡 MEDIA | Screen readers fallan | Global |
| Estructura H1→H2→H3 ok pero vacía | 🟠 BAJA | Contenido vacío | /needs/new |

---

### 8. **DATOS DE USUARIO MOSTRADOS**

TopBar visible:
```
Avatar: ✅ Presente
User Name: "CFCibersecurity For All SpaRep" ← DEBE SER MÁS LEGIBLE
Org Name: Detectado pero truncado
Context Switcher: Presente
```

⚠️ **PROBLEMA**: Nombre de usuario MÁS LARGO que espacio disponible

---

### 9. **RESPONSIVE & VIEWPORT**

Testeado en: 1440 x 900 (desktop)
- ✅ Layouts se ve normal
- ⚠️ 77% content space (debería ser 85%+)
- ℹ️ No testeado en tablet/mobile aún

---

### 10. **RUTAS FUNCIONALES TESTEADAS**

| Ruta | Status | Notas |
|------|--------|-------|
| /mi-trabajo | ✅ Loads | Dashboard works |
| /needs/new | ✅ Loads | Form renders |
| Navigation flow | ✅ Works | Sidebar active state correct |

---

## RESUMEN EJECUTIVO

**Estado:** Plataforma FUNCIONA, pero UX tiene fricciones:

### 🟢 ESTÁ BIEN
- ✅ Autenticación y sesión funcional
- ✅ Navegación principal clara (10 items)
- ✅ Formularios con labels
- ✅ Layout grid responsive (1440px)
- ✅ Estructura DOM semántica (header, nav, main)

### 🟡 REQUIERE ATENCIÓN
- ⚠️ TopBar sticky consume 6% viewport (¿podría colapsarse?)
- ⚠️ Usuario truncado ("CFCybersecurity For All SpaRep")
- ⚠️ Falta aria-labels en +20 elementos
- ⚠️ Inputs en /needs/new sin labels visuales claras
- ⚠️ Botones de formulario insuficientes (falta "Cancelar")

### 🔴 BLOQUEADORES
- 🔴 ¿POR QUÉ el TopBar dice "CFCibersecurity For All SpaRep"? Eso debe ser el nombre de la ORG/USUARIO, no el producto. Bug.

---

## RECOMENDACIONES

| Acción | Prioridad | Esfuerzo | Impacto |
|--------|-----------|----------|---------|
| Fixear texto TopBar (bug) | 🔴 CRÍTICO | 5min | Alto (confunde usuario) |
| Agregar aria-labels |  🟡 MEDIA | 2h | Accesibilidad |
| Reduce TopBar height 56→48px | 🟡 MEDIA | 1h | +1% viewport |
| Add "Cancel" button formularios | 🟡 MEDIA | 1h | UX mejorada |
| Test responsive (tablet/mobile) | 🟡 MEDIA | 1h | Coverage |

---

**CONCLUSIÓN:** La plataforma es USABLE pero tiene:
1. Un bug visual (TopBar text)
2. Fricciones menores de UX (espacio, labels)
3. Accesibilidad mediocre (faltan aria-labels)

**NO es producción-ready sin fijar el bug de TopBar.**

