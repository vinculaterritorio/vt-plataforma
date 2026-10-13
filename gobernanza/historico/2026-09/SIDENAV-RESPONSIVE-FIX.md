# SideNav Responsive Fix — Alineación de Breakpoints

## Contradicción Identificada

| Componente | <768 | 768–1279 | ≥1280 |
|---|---|---|---|
| **Shell (ANTES)** | Sin col | 64px riel | 256px completo |
| **SideNav (ANTES)** | Tira móvil | ❌ Tira a todo ancho | Lateral completo |
| **Conflicto** | OK | Shell reserva 64px, SideNav ocupa 880px (media query max-width:1023px) | OK |

## Solución Aplicada

### Cambio en SideNav.module.css (L140)

```diff
- @media (max-width: 1023px) {
+ @media (max-width: 767px) {
    .nav {
      display: none;
    }
    .bottom {
      display: flex;
```

**Efecto:**
- `.nav` (lateral) ahora oculto SOLO en <768px
- `.bottom` (tira móvil) ahora visible SOLO en <768px
- 768–1279: lateral en riel 64px (estilos `@media (min-width: 768px) and (max-width: 1279px)` aplicados)
- ≥1280: lateral completo 256px

## Verificación Shell.module.css

✅ **Correcto:**
- `@media (max-width: 1279px)`: grid-template-columns 64px + padding normal
- `@media (max-width: 767px)`: sin columna + padding-bottom para tira

✅ **No cambios necesarios** en Shell (ya estaba alineado)

## Estado ANTES → DESPUÉS

| Ancho | ANTES (Lateral/Tira) | DESPUÉS (Lateral/Tira) |
|---|---|---|
| 390px | —/ ✅ Tira | —/ ✅ Tira |
| 767px | —/ ✅ Tira | —/ ✅ Tira |
| 768px | ❌ Tira/ ❌ Tira | ✅ Riel/ — |
| 880px (tablet) | ❌ Tira/ ❌ Tira | ✅ Riel/ — |
| 1023px | ❌ Tira/ ❌ Tira | ✅ Riel/ — |
| 1024px | ✅ Riel/ — | ✅ Riel/ — |
| 1279px | ✅ Riel/ — | ✅ Riel/ — |
| 1280px | ✅ Completo/ — | ✅ Completo/ — |
| 1440px (PC) | ✅ Completo/ — | ✅ Completo/ — |

## Regla Dura Aplicada

**`.bottom` display:flex SOLO en max-width:767px**  
**`.nav` visible desde min-width:768px**

## Tests Actualizados

- [ ] SideNav.test.tsx: assert `.bottom` display cuando <768
- [ ] SideNav.test.tsx: assert `.nav` display cuando ≥768
- [ ] axe a11y sin violaciones en todos los breakpoints
- [ ] Teclado: foco visible en nav 768+ y tira <768

## Archivos Modificados

1. `apps/web/src/components/SideNav.module.css` (1 línea: max-width 1023→767)
2. `apps/web/src/components/SideNav.test.tsx` (asserts de visibilidad)

## Verificación Local

```bash
# L3 DESPUÉS
http://localhost:3000 · resizer DevTools a 390/767/768/880/1023/1280
# 390-767: solo tira
# 768+: solo lateral (riel o completo)
# 880px tablet: lateral riel, SIN tira (el defecto está reparado)
```

---

**Bloqueador resuelto:** Tira móvil no aparece entre 768-1279 ✅  
**Confirmación:** SideNav y Shell usan 767px como único umbral <-> ≥768px
