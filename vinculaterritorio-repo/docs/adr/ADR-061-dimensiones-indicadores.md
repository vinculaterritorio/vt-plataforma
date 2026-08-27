# ADR-061 — Dimensiones canónicas de indicadores

**Estado:** Propuesto (requiere firma: DATA-ARCH + Product — P-03) · **Fecha:** 2026-08-27
**Requisitos:** VT-M10-RF-004, VT-M10-RF-006, VT-DAT-005, VT-DAT-013 · **Deriva de:** `data/dimensiones.md` (F1-D4)
**Nota de integración:** este ADR entra a `vinculaterritorio-repo/` bajo la directriz L-004 (revisión de los tres roles registrada en el acta G-F1).

## Contexto
El MRR exige ámbito temporal/institucional/regional por medición y prohíbe agregar métricas incompatibles, pero ningún documento del baseline define las dimensiones ni sus jerarquías (hallazgo BI-03 de la auditoría 27-08).

## Decisión
1. Seis dimensiones canónicas: tiempo, territorio, organización, módulo, perfil, estado — niveles y granos según `data/dimensiones.md` §1.
2. Toda medición futura (`IndicatorMeasurement`) porta sus claves dimensionales explícitas; nada global implícito (VT-DAT-005).
3. Reglas de compatibilidad de `data/dimensiones.md` §2 son vinculantes para todo tablero y export.
4. Comparaciones interinstitucionales: grano mínimo organización + umbral small-N (ADR futuro de privacidad de datos / `data/privacidad.md`).

## Alternativas consideradas
- *Modelo dimensional completo (star schema) ahora:* rechazado — M10 es VS-posterior; fijar solo lo canónico evita retrabajo sin sobre-diseñar (regla "cambio mínimo suficiente").
- *Dejarlo a cada tablero:* rechazado — es exactamente el escenario que VT-M10-RF-006 prohíbe.

## Consecuencias
- B-01 (`ecosystem`) y B-03 (`unit`) deben resolverse antes de habilitar esos niveles.
- B-02 (`territory` controlada) es prerrequisito de la dimensión territorio; pendiente §3.1 (provincia/CUT).

## Verificación en CI (cuando exista M10)
Test de esquema: toda tabla de mediciones declara FK/clave a cada dimensión aplicable; test de query: los agregados publicados llevan cláusula de grano explícita.
