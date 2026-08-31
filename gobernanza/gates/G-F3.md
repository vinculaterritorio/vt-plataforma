# Acta Gate G-F3 — Auditoría cruzada F1/F2/código

**Fecha:** 2026-08-31 · **Veredicto:** `APPROVE_WITH_FINDINGS`
**Concilio:** núcleo + backend + bi + frontend/ui-ux
**Informe:** `gobernanza/AUDITORIA_F3.md`

| Criterio rector §F3 | Resultado |
|---|---|
| Contradicciones datos↔spec↔prototipo | ✅ registradas (X-01, READMEs stale, C1≠GUI) |
| Top 10 original con estado | ✅ tabla en el informe |
| Conciliación C-01..C-10 | ⚠️ pendiente autorización humana (no se toca `definicion/`) |
| Vacíos con dueño | ✅ P-03..P-20 + ADR-068 |

## Objeciones CONTRA

1. «CODE-03 no está verificado; F3 no puede decir que el HTTP de producción existe.» — Acogida: F3 cierra el *dictamen*, no el módulo CODE-03.
2. «Pantallas HTML no son DesignSync al proyecto 26c44a4a.» — Acogida como finding F3-1 residual: MCP Claude Design requiere auth en Cursor; los HTML locales son la referencia versionada.

## Findings

F3-1 referencia visual local (30–33) · F3-2 ADR-068 · F3-3 tests UI no corridos en acta G-CODE-02 · F3-4 sin vt-web.

**Consecuencia:** F4 `spec.md` + `CLAUDE.md` se consolidan. Construcción sigue en CODE-03 (abierto) con WIP=1.
