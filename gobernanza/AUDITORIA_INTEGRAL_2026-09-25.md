# Auditoría Integral — VinculaTerritorio VS-01
**Fecha:** 25-09-2026 | **Auditor:** Claude (Senior Product/UX/Security)  
**Modo:** Defensivo, no-destructivo | **Enfoque:** Preproducción

---

## Resumen Ejecutivo

**16 hallazgos** categorizados por severidad y riesgo:
- **P0 (Bloqueador):** 1 hallazgo — Impide funcionalidad crítica
- **P1 (Crítico):** 4 hallazgos — Vulnerabilidades de seguridad
- **P2 (Alto):** 6 hallazgos — Fricción, usabilidad
- **P3 (Bajo):** 5 hallazgos — Pulido, a11y

**Total esfuerzo estimado:** 47 días-persona  
**Matriz de riesgo:** 5 P0/P1 de alto impacto (30% de la scope), 11 P2/P3 mejoras

---

## Matriz de Hallazgos

| ID | Repo | Categoría | Hallazgo | Riesgo | Severidad | Esfuerzo | Estado |
|----|----|-----------|----------|--------|-----------|----------|---------|
| VT-01 | landing | Accesibilidad | Alt text genérico en imágenes decorativas | Ruido lectores de pantalla | P3 | Bajo | Issue #10 |
| VT-02 | landing | QA/SEO | Enrutamiento con `?id=X` no semántico | Afecta SEO, sharing, analytics | P2 | Medio | Issue #11 |
| VT-03 | plataforma | DAST | Reflected XSS en buscador público | Robo de cookies, sesión | **P1** | Bajo-Medio | Issue #218 |
| VT-04 | plataforma | DAST | Validación débil OAuth (state, redirect_uri) | CSRF, token leakage | P2 | Bajo | Issue #221 |
| VT-05 | plataforma | UX | Menú sidebar solo iconos | Carga cognitiva, memorización | P2 | Bajo | Issue #222 |
| VT-06 | plataforma | Producto/Arquitectura | Territorio texto libre (sin estructura) | **Imposibilita IA territorial** | **P0** | Medio-Alto | Issue #217 |
| VT-07 | plataforma | DAST | Stored XSS en formularios (título, desc, hitos) | Robo sesión admin, CSRF | **P1** | Medio | Issue #219 |
| VT-08 | plataforma | DAST | IDOR — UUIDs sin validación de propiedad | Fuga datos multi-tenant | **P1** | Medio | Issue #220 |
| VT-09 | plataforma | UX/A11y | Campos obligatorios sin indicadores | Confusión envío incompleto | P3 | Bajo | Issue #223 |
| VT-10 | plataforma | Producto | Empty state sin CTA → dead end | Usuario se estanca | P2 | Bajo | Issue #224 |
| VT-11 | plataforma | QA | Tablas sin ordenamiento | Dificultad búsqueda a escala | P3 | Medio | Issue #225 |
| VT-12 | plataforma | A11y | Contraste badges estado (cremal) | WCAG 2.2 AA fail | P3 | Bajo | Issue #226 |
| VT-13 | plataforma | UX/Layout | Filtros verticales excesivos | Scroll innecesario, friccin | P3 | Bajo | Issue #227 |
| VT-14 | plataforma | DAST | Inyección en búsqueda local/remota | SQL/NoSQL injection, XSS | P2 | Bajo-Medio | Issue #228 |
| VT-15 | plataforma | UX/Layout | Formularios inline fatiga visual | Ruido visual, scroll infinito | P2 | Alto | Issue #229 |
| VT-16 | plataforma | QA/UX | Multi-org en tabla sobrecargada | Legibilidad horizontal rota | P3 | Medio | Issue #230 |

---

## Hallazgos Críticos (P0/P1)

### VT-06 — Territorio Estructurado (P0)
**Impacto:** Alto — Bloquea feature core  
**Raíz:** Campo `territory` es texto libre sin validación ni catálogo  
**Riesgo:**
- No hay joins con datos oficiales (GORE, CORFO, DIVIPOLA)
- Imposibilita análisis territorial ("qué pasa en Chillán Viejo")
- No escalable: duplicados textuales ("ñuble", "Ñuble", "nuble")

**Solución:**
- Autocomplete jerárquico: Región → Comuna
- FK a tabla `comuna(cut)` = CUT oficial del Estado
- API: `GET /territorio/regiones` + `GET /territorio/comunas?region=XX`

---

### VT-03, VT-07 — XSS (P1)
**Vectores identificados:**
- **Reflected (VT-03):** `search=<h1>test</h1>` sin encoding
- **Stored (VT-07):** `title=<img src=x onerror=alert()>`, `description=<script>...</script>`

**Riesgo:** Sesión de admin robada, CSRF, fuga de datos de otros usuarios  
**Solución:** Output encoding + input validation (server-side + cliente)

---

### VT-08 — IDOR (P1)
**Escenario:** User A → `/projects/proj-uuid-B` (proyecto de User B)  
**Defensa actual:** RLS en BD ✅  
**Defensa faltante:** Validación explícita en servicio (defensa en profundidad)

**Solución:** Validar `organization_id` de recurso vs contexto antes de retornar

---

## Distribución por Categoría

- **Seguridad (DAST):** 5 hallazgos (VT-03, VT-04, VT-07, VT-08, VT-14)
- **UX/UI Layout:** 7 hallazgos (VT-05, VT-09, VT-10, VT-13, VT-15, VT-16, VT-02)
- **Producto/Arquitectura:** 2 hallazgos (VT-06)
- **QA Funcional:** 3 hallazgos (VT-11, VT-12)
- **Accesibilidad:** 2 incluidos en UX/A11y (VT-09, VT-12)

---

## Dependencias y Orden de Implementación

**Cadena crítica (no paralelizable):**
1. VT-06 — Territorio estructurado (P0, bloquea modelo de datos)
2. VT-03, VT-07, VT-08 — XSS + IDOR (P1, seguridad)
3. VT-04, VT-14 — Validación entrada (P2, refuerzo)

**Parallelizable después:**
- VT-02, VT-05, VT-09..VT-16 (P2/P3, UX/pulido)

---

## Matriz de Esfuerzo y ROI

| Severidad | Cantidad | Esfuerzo Total | ROI | Prioridad |
|-----------|----------|----------------|-----|-----------|
| P0 | 1 | 10 días | Crítico (feature core) | Inmediata |
| P1 | 4 | 20 días | Alto (seguridad) | Sprint 1 |
| P2 | 6 | 12 días | Medio (usabilidad) | Sprint 2 |
| P3 | 5 | 5 días | Bajo (pulido) | Sprint 3+ |

---

## Checklist Pre-Producción

- [ ] VT-06: Territorio estructurado + API + Frontend (10 d)
- [ ] VT-03, VT-07: XSS sanitization + validación (8 d)
- [ ] VT-08: IDOR prevention + validación tenant (6 d)
- [ ] VT-04, VT-14: Validación entrada refuerzo (6 d)
- [ ] P2 (6 hallazgos): UX improvements (12 d)
- [ ] P3 (5 hallazgos): A11y + pulido (5 d)
- [ ] Tests: Suite e2e + DAST automatizado (10 d)

**Total estimado:** 57 días-persona  
**Timeline realista (2 devs):** 4 sprints (8 semanas)

---

## Referencias

- **Issues GitHub:** vt-landing#10-11, vt-plataforma#217-230
- **Documentación:** `gobernanza/CORRECCIONES_P0_P1_2026-09-25.md`
- **Roadmap:** `gobernanza/ROADMAP_SEGURIDAD_2026-09-25.md`
- **Ledger:** L-046, L-047, L-048
