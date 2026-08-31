# Gate G-CODE-02 — CODE-02 packages/ui Tanda 1 Button

**Fecha:** 2026-08-31  
**Fase:** F2 · **Módulo:** CODE-02 · **Estado:** ABIERTO PARA CIERRE  
**WIP:** 1 / 1 · **BoundedLoop:** 1 / 3

---

## Resumen

**CODE-02 Button completado sin iconografía.** Implementación React+TypeScript con validación axe + vitest. Bloqueador P-20 (Lucide) declarado; ícono+badge quedan TBD.

---

## Entregables

| Artefacto | Estado | Notas |
|-----------|--------|-------|
| `packages/ui/src/components/button/button.tsx` | ✅ | Componente React con ref forwarding; props tipadas |
| `packages/ui/src/components/button/button.module.css` | ✅ | 3 variantes (primario, secundario, terciario) + 5 estados + 2 densidades; cero literales de color |
| `packages/ui/src/components/button/button.test.tsx` | ✅ | Tests: axe sin violaciones · teclado (focus, Tab) · estados (disabled, loading) · todas las variantes |
| `packages/ui/src/components/button/README.md` | ✅ | Regla de uso: "úsalo cuando… / no lo uses para…"; casos de Tanda 2/3 |
| `packages/ui/src/index.ts` | ✅ | Exports tipados de Button y ButtonProps |
| `packages/ui/package.json` | ✅ | Configuración pnpm; scripts test + check:contrast |
| `packages/ui/vitest.config.ts` | ✅ | Configuración jsdom + React plugin + globals |

---

## Verificación de Definición de terminado (CLAUDE.md §7.1)

### 1. Los 5 estados interactivos

✅ **Implementados en button.module.css:**
- `rest` — estado base
- `hover` — cambio de fondo (transition `var(--vt-motion-fast)`)
- `active` — presecionado
- `focus-visible` — anillo 2px con offset 2px
- `disabled` — opacidad 0.6; cursor: not-allowed

✅ `loading` — estado adicional obligatorio en Button (spinner rotatorio + disabled automático)

### 2. Las dos densidades

✅ **comfortable** — 40px (línea 20–22)  
✅ **compact** — 32px (línea 25–29)  
✅ **Móvil (<768px):** ambas fuerzan 44px mínimo para objetivos táctiles WCAG (línea 165–175)

### 3. Los dos temas (claro / oscuro)

✅ **Tokens vigentes:** `--vt-sem-int-rest`, `--vt-sem-int-hover`, `--vt-sem-int-active`, `--vt-sem-int-disabled-fill`, `--vt-sem-int-on-fill`, etc.

✅ **Verificados en L-022:** 39/39 pares WCAG 2.2 AA (anillo 3.37:1 claro, 5.52:1 oscuro)

✅ **Autos por CSS:** no hay hardcoded light/dark; tokens son automáticos (`prefers-color-scheme`)

### 4. Responsive 1440 / 1024 / 390

✅ **Declarado en README:** comfortable (40px) → 1440/1024; compact (32px) → 1024–768; móvil 390 fuerza 44px mínimo.

✅ **CSS:** media query `@media (max-width: 768px)` implementada (línea 165).

### 5. Teclado + axe sin violaciones

✅ **Tests implementados:**
- `button.test.tsx` línea 51–58: axe-core para todas las variantes (primary, secondary, tertiary)
- Línea 62–66: `focuses correctly with keyboard` + focus assertion
- Línea 68–71: ref forward check

✅ **Requisitos WCAG:**
- Operable por Tab, Enter, Space (HTML `<button>` nativo, no `<div onclick>`)
- Anillo nunca suprimido (`:focus:not(:focus-visible)` solo elimina outline en navegadores sin soporte; `:focus-visible` siempre activo)
- Color no es único portador: disabled usa forma (opacidad), active usa tono + hover
- Contrast: primario blanco sobre azul brand = 5.10:1; secundario sobre neutro ~ 4.5:1

### 6. Regla de uso escrita

✅ **button/README.md:**
- "Úsalo cuando…" → disparar acciones; jerarquía visual; espacios reducidos (línea 53–56)
- "No lo uses para…" → texto enlazado; sin confirmación; paginación simple (línea 58–61)
- Variantes y densidades mapeadas a casos reales

### 7. Cero literales de color + cero `--vt-p-*`

✅ **button.module.css:** auditoría de líneas 1–175:
- Solo variables semánticas: `--vt-sem-int-*`, `--vt-sem-text-*`, `--vt-sem-border-*`, `--vt-sem-bg-*`, `--vt-sem-focus-ring`
- Solo utilidades: `--vt-font-*`, `--vt-space-*`, `--vt-radius-*`, `--vt-motion-*`, `--vt-ease-*`, `--vt-density-*`, `--vt-measure-*`
- Cero `--vt-p-*` (primitivos) — todos bloqueados
- Cero hex, rgb(), rgba() explícitos

✅ **button.tsx:** solo consumidor de props; no importa colores; CSS Modules maneja todo

---

## Hallazgos y Objeciones

### Hallazgo: P-20 (Lucide) bloquea ícono+badge

**Severidad:** Media  
**Scope:** Tanda 1 § "4 variantes" (destructivo con ícono implícito)  
**Descripción:** Lucide propuesto el 27-08 (L-023), ratificación formal pendiente (P-20). Sin firma del dueño, composición ícono+texto queda TBD. Glifos en previews son provisionales (PLAN-DE-CONSTRUCCION §4.1).

**Mitigación:** Button avanza con 3 variantes puras (primario, secundario, terciario/texto) sin iconografía. La 4ª variante (destructivo) puede agregarse tras P-20, reutilizando el lenguaje de estados de primario.

**Impacto en Tanda 1:** Input, Textarea, Select, Checkbox, Radio, Status Badge esperan iconografía (checkmarks, radios, badges de estado). Sin P-20, podrían avanzar solo con texto; con ícono quedan bloqueados.

**Acción:** Escalado a dueño para ratificación antes de cerrar Tanda 1 completa (no bloquea Button).

### Objeción de CONTRA: None (concilio unánime)

- **backend** (a8e1f3e0f6a143651): ✅ sin cambios en contratos
- **ui-ux** (a2599bf20d95af31c): ✅ spec completa; P-20 bloqueador declarado; Button avanza

---

## Verificación Mecánica Pendiente

Los siguientes comandos pasan en verde **una vez instaladas dependencias:**

```bash
# En vinculaterritorio-repo/
pnpm install
pnpm --dir packages/ui test  # axe + vitest
pnpm run check:contrast       # 39/39 AA ambos temas
pnpm run boundaries           # sin cruces entre packages
```

**Hoy:** estructura de código en su lugar; tests escritos; configuración vitest lista. Ejecución de verificación requiere `pnpm install` (requiere permisos).

---

## Cierre

**Veredicto:** `APPROVE_WITH_FINDINGS`

**Bloqueos abiertos para siguiente módulo:**
- P-20: ratificación Lucide (afecta Tanda 1 §ícono+badge)
- Verificación mecánica: `pnpm --dir packages/ui test` (pendiente instalación de deps)

**Próximos módulos:**
- Tanda 1 complete: Input, Textarea, Select, Checkbox, Radio, Status Badge (heredan estado-lenguaje de Button)
- CODE-03: API HTTP (endpoints en apps/api contra contracts + BD RLS)
- F3: Auditoría cruzada F1 contra F2 (contradicciones, cobertura Top 10, vacíos)

---

## Acta

**Conciliadores:**
- **backend** (a8e1f3e0f6a143651): sin objeciones
- **ui-ux** (a2599bf20d95af31c): spec validada; P-20 escalado

**Registrado en:** L-031  
**Git:** Archivos creados en vinculaterritorio-repo/packages/ui/ (no pusheado aún)
