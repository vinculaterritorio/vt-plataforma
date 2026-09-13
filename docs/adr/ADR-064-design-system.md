# ADR-064 — Estrategia de design system (packages/ui)

**Estado:** Decidido en lo sustantivo (L-021: tokens propios de producción entregados por el dueño; residual radix/headless → Tech Lead en Tanda 1) · **Fecha:** 2026-08-27

## Contexto
Dos estrategias conviven sin decision: (a) el README del prototipo C1 (definicion/, vigente) declara que los tokens/CSS "migran directo a /packages/ui"; (b) MCP_SETUP.md propone shadcn como base. La spec visual vigente es `specs/001-vs01-ui/design/` (tokens del prototipo + correcciones de auditoria), sincronizada a Claude Design.

## Opciones
- **A. Tokens propios** (continuidad DA-07): CSS variables + componentes propios ya especificados; cero dependencia; mas trabajo manual en primitivas (focus trap, portal).
- **B. shadcn/radix como base + tokens propios encima**: primitivas accesibles gratis; introduce dependencia y estetica por defecto que hay que domar; contradice la letra del README del prototipo (requiere nota de conciliacion C-06 bis).

## Recomendacion del agente
B para primitivas de interaccion (dialog, combobox, drawer) + tokens propios como unica fuente visual. La decision es P-15; CODE-02 no arranca sin ella.
