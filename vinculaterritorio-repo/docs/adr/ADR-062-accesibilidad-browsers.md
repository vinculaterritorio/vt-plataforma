# ADR-062 — Estandar de accesibilidad y matriz de navegadores

**Estado:** Propuesto (firma: Product + UX + A11y — P-09; cierra A4-OI-022/UI-10) · **Fecha:** 2026-08-27

## Decision propuesta
WCAG 2.1 nivel AA como estandar de release V1.0; matriz de navegadores: ultimas 2 versiones mayores de Chrome, Edge, Firefox y Safari (escritorio y movil). Verificacion: auditoria con lector de pantalla (NVDA + VoiceOver) antes del gate C1-A definitivo; axe-core en CI para regresiones.

## Contexto
A4-OI-022 dejo el estandar "referencia AA" sin fijar mientras el design system ya se construye (hallazgo UI-10). El baseline exige operacion por teclado (VT-UX-ACC-001) y objetivo equivalente a WCAG AA (VT-NFR-ACC-001).

## Consecuencias
Los previews de `specs/001-vs01-ui/design/` ya aplican foco visible, roles ARIA y filas tabulables (UI-04); packages/ui hereda estos criterios como definition of done por componente.

## Verificacion en CI
axe-core sobre las pantallas WF-01..10; fallo = bloqueo de merge (exigibilidad: P-11).
