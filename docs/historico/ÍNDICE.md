# Índice — Archivo Histórico

**Archivos de sesiones anteriores (2026-08, 2026-09).**

Estos archivos **no son fuente de verdad**. La verdad vive en:
- **GitHub Issues** #34-#50 (especificaciones, hallazgos verificados)
- **ESTADO.md** (estado actual, auto-generado)
- **Código** (specs/001-vs01/, apps/)
- **Git log** (histórico de cambios)

---

## Archivo → Qué fue → Reemplazado por

| Archivo | Período | Propósito | Reemplazado por | Nota |
|---|---|---|---|---|
| **AUDITORIA_MULTIROL_2026-08-27.md** | 2026-08-27 | Auditoría multirol de arquitectura | ESTADO.md + GitHub #43-#50 (H-001..H-008) | Hallazgos extractados a issues |
| **AUDIT_TESTS_T05.md** | 2026 | Coverage de tests Tanda 5 | ESTADO.md sección "Verificación" | Reemplazado por métrica real en Fase 5 |
| **CODE-04-AUDIT.md** | 2026 | Auditoría CI/CD (issue #20 / C-04) | GitHub #20 (issue cerrado) | Resuelto en Fase 2 (workflows movidos) |
| **DOCS_GAP_ANALYSIS.md** | 2026 | Análisis de gaps documentales | Este archivo (docs/README.md) | Reorganización estructurada |
| **ESTADO_ITERACION_2026-09-07.md** | 2026-09-07 | Estado iteración anterior | ESTADO.md (más reciente) | Consolidado y actualizado |
| **GO_LIVE_CHECKLIST.md** | 2026 | Checklist pre-producción | docs/operaciones/produccion.md | Integrado en runbook |
| **MATRIZ_VS01_VERIFICACION.md** | 2026 | Matriz de verificación VS-01 | GitHub Issues #34-#42 (criterios) | Criterios ahora en sub-issues |
| **MEJORAS_SAST_DAST_APLICADAS.md** | 2026 | Mejoras SAST/DAST | .github/workflows/ (código) | Workflows ejecutan en CI |
| **QA_METRICS_2026-09-04.md** | 2026-09-04 | Métricas QA | ESTADO.md → "Verificación" | Métricas reales en Fase 5 |
| **README-CODE.md** | 2026 | README viejo para CLI | `/README.md` (raíz) | Consolidado |
| **REMEDIATION_PLAN.md** | 2026 | Plan de remediación | GitHub Issues + gobernanza/gates/ | Acciones en issues |
| **SAST_DAST_CERTIFICATION_FINAL.md** | 2026 | Certificación security | CI workflows (automático) | Ejecuta en cada PR |
| **SAST_DAST_CERTIFICATION_REPORT.md** | 2026 | Reporte SAST/DAST | CI workflows output | Visible en GitHub Actions |
| **SIGUIENTES_PASOS.md** | 2026 | Próximos pasos viejos | ESTADO.md + GitHub Issues | Actualizado en cada fase |
| **STACK_TECNOLOGICO_SAAS.md** | 2026 | Tech stack | docs/stack-tecnologico/ | Organizado, más legible |
| **STATUS_IMPLEMENTACION.md** | 2026 | Estado de implementación | ESTADO.md | Consolidado |
| **VALIDACION_PRE_PRODUCCION.md** | 2026 | Validación pre-prod | docs/operaciones/produccion.md | Integrado en runbook |
| **WORKFLOW_MADUREZ_SAAS.md** | 2026 | Workflow de madurez | gobernanza/gates/ | Documentado en actas |

---

## Cómo leer este archivo

- **Si necesitas recuperar contexto de una sesión:** Consulta el archivo correspondiente (2026-09/, 2026-08/)
- **Si necesitas la verdad hoy:** Ve a ESTADO.md o GitHub Issues
- **Si necesitas decisión de arquitectura:** Ve a gobernanza/PROMPT_ARRANQUE.md o adr/
- **Si necesitas runbooks operacionales:** Ve a docs/operaciones/

---

## Archivos por categoría

### Auditorías & Reportes
- AUDITORIA_MULTIROL_2026-08-27.md
- AUDIT_TESTS_T05.md
- CODE-04-AUDIT.md
- QA_METRICS_2026-09-04.md
- SAST_DAST_CERTIFICATION_FINAL.md
- SAST_DAST_CERTIFICATION_REPORT.md

### Listas & Checklists
- GO_LIVE_CHECKLIST.md
- MATRIZ_VS01_VERIFICACION.md
- VALIDACION_PRE_PRODUCCION.md

### Planes & Estados
- ESTADO_ITERACION_2026-09-07.md
- REMEDIATION_PLAN.md
- SIGUIENTES_PASOS.md
- STATUS_IMPLEMENTACION.md

### Análisis & Decisiones
- DOCS_GAP_ANALYSIS.md
- MEJORAS_SAST_DAST_APLICADAS.md
- STACK_TECNOLOGICO_SAAS.md
- WORKFLOW_MADUREZ_SAAS.md

### Otros
- README-CODE.md (consolidado en `/README.md`)

---

**Fecha de archivo:** 2026-09-08  
**Sesión:** Fase 6 — Restructuración documental
