# Roadmap Seguridad — P2/P3 (2026-09-25)

**Auditoría:** 16 hallazgos (L-046)  
**P0/P1:** 5 resueltos y mergeados  
**P2/P3:** 11 hallazgos priorizados para 2–4 sprints siguientes  

---

## P2 — 6 Hallazgos (Medio, Fricción/Seguridad)

| ID | Hallazgo | Categoría | Esfuerzo | Prerreq | Descripción |
|----|----------|-----------|----------|---------|-------------|
| **VT-04** | Validación OAuth state/redirect_uri débil | DAST/Seguridad | Bajo (3–4d) | VT-08 ✅ | OAuth2 PKCE sin validación de `state` ni `redirect_uri`. Implementar contra registro de orígenes confiables (ADR-040) |
| **VT-02** | Rutas SEO: `?id=X` no semántico | QA/SEO | Medio (4–5d) | Ninguno | Reescribir enrutamiento a `/challenges/{slug}` y `/needs/{slug}`. Migrar histórico. Verificar Open Graph. |
| **VT-05** | Menú sidebar: solo iconos → carga cognitiva | UX/Accesibilidad | Bajo (2–3d) | Ninguno | Agregar tooltips bajo 768px; nombres visibles en desktop. WCAG 2.2 AA. |
| **VT-10** | Empty State sin CTA → dead end | UX/Producto | Bajo (2–3d) | Ninguno | Agregar botón contexto (crear necesidad, volver, contactar). Mensaje amigable. |
| **VT-14** | Inyección en búsqueda local/remota | DAST/Seguridad | Medio (4–5d) | VT-03/07 ✅ | SQL injection local; XSS remoto en API de GORE. Sanitización + prepared statements. |
| **VT-15** | Formularios inline: fatiga visual | UX/Layout | Alto (6–8d) | Ninguno | Rediseñar layout vertical; eliminar scroll infinito; agrupar campos por sección (territorio, hitos, contacto). |

**Total P2:** 21–28 días-persona

---

## P3 — 5 Hallazgos (Bajo, Pulido/A11y)

| ID | Hallazgo | Categoría | Esfuerzo | Descripción |
|----|----------|-----------|----------|-------------|
| **VT-01** | Alt text genérico en imágenes decorativas | A11y/Landing | Bajo (1–2d) | Reemplazar `alt="..."` con lista descriptiva o `aria-hidden="true"`. |
| **VT-09** | Campos obligatorios sin indicador visual | A11y/Formularios | Bajo (1–2d) | Agregar `* obligatorio` rojo, WCAG 3:1. Validación real-time. |
| **VT-12** | Contraste badges estado (crema) | A11y/Tokens | Bajo (1–2d) | Revisar crema vs blanco; ampliar brillo/saturación. `check:contrast` pass. |
| **VT-11** | Tablas sin ordenamiento | QA/Funcional | Medio (3–4d) | Agregar encabezados ordenables. Persistir en localStorage. |
| **VT-16** | Multi-org en tabla sobrecargada | UX/Layout | Medio (3–4d) | Columna de org con color de marca; simplificar densidad en mobile. |

**Total P3:** 9–16 días-persona

---

## Cronograma Estimado (2 Devs)

```
Sprint N+1 (2 semanas)
├─ VT-04 (OAuth validation)           3–4d ◄─┐
├─ VT-05 (Sidebar tooltips)           2–3d   │ Parallelizable
├─ VT-10 (Empty state CTA)            2–3d   │
├─ VT-01, VT-09, VT-12 (A11y quick)   3–6d ◄─┘
└─ Tests: P2 gate compliance          2d

Sprint N+2 (2 semanas)
├─ VT-02 (SEO routing)                4–5d
├─ VT-14 (Input injection)            4–5d
├─ VT-11 (Table sorting)              3–4d
└─ Tests: integration suite           2d

Sprint N+3 (2 semanas)
├─ VT-15 (Form redesign)              6–8d  ◄─ Critical path
├─ VT-16 (Table multi-org polish)     3–4d
└─ E2E + production validation        3d

Sprint N+4 (1 week)
├─ P2/P3 bug fixes from testing
└─ Production hardening + monitoring
```

**Total timeline:** 4 sprints (8 semanas)  
**Commitment:** 50–60 días-persona  
**Gating:** `pnpm gate` antes de cada merge  

---

## Dependencias y Bloques

### Resueltos (L-047)
- ✅ **VT-06:** Territorio BD estruturado → prepara VT-02 (SEO routing)
- ✅ **VT-03/07:** XSS sanitized → prepara VT-14 (inyección)
- ✅ **VT-08:** IDOR validation → prepara VT-04 (OAuth)

### P2 Bloqueadores
- **VT-04 espera a VT-08:** IDOR validation establece el patrón (defensa en profundidad)
- **VT-14 espera a VT-03/07:** Input sanitization base

### P3 Independientes
Todos los P3 pueden correr en paralelo post-Sprint N+1

---

## Decisión Técnica: Prioridad VT-15

**VT-15 (Formularios inline)** es el trabajo MÁS impactante de P2:
- **ROI:** Carga cognitiva → abandono, métrica de negocio observable
- **Coste:** 6–8 días (mayor esfuerzo P2)
- **Camino crítico:** Va en Sprint N+3 (tercera semana)
- **Riesgo:** Cambio layout central; requiere E2E antes de producción

Si hay compresión de timeline, mantener VT-04, VT-05, VT-10, VT-14 en orden y **pausar VT-15 post-testing completo**.

---

## Checklist Pre-Producción (Próximos 3 Meses)

- [ ] **Fase 1 (Sprint N+1):** OAuth + A11y + Empty states (7 issues)
- [ ] **Fase 2 (Sprint N+2):** SEO routing + Input validation + Table sort (4 issues)
- [ ] **Fase 3 (Sprint N+3):** Form redesign + Multi-org polish (2 issues)
- [ ] **Pruebas finales:** Suite E2E completa (25+ tests, 2+ horas)
- [ ] **Auditoría:** Contraste, teclado, RLS nuevas, inyección
- [ ] **Producción:** Despliegue escalonado, rollback plan, `pnpm vigilar`

---

## Artefactos y Seguimiento

| Artefacto | Ubicación | Responsable |
|-----------|-----------|-------------|
| Issues GitHub | vt-plataforma#221-230 | Product + Dev |
| Ramas feature | `fix/vt-04-*`, `fix/vt-02-*`, etc. | Dev |
| Tests | `apps/api/test/` + `apps/web/__tests__/` | QA + Dev |
| Auditoría | `gobernanza/evidencia/` | Security audit |
| Ledger | `gobernanza/LEDGER.md` (L-049+) | Append-only log |

---

## Referencias

- **AUDITORIA_INTEGRAL_2026-09-25.md** — matriz completa 16×8
- **CORRECCIONES_P0_P1_2026-09-25.md** — cambios ya aplicados
- **LEDGER (L-046..L-048)** — trazabilidad completa
- **ADR-040** — OAuth security patterns (TBD post-P-05)
- **Specs vigentes** — `specs/` con historias de usuario por hallazgo
