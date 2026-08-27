# Acta Gate G-F0 — Reestructura

**Fecha:** 2026-08-27 · **Fase:** F0 · **Rama:** `main` (H-5, L-004) · **Veredicto:** `APPROVE_WITH_FINDINGS`

## Criterios verificados

| Criterio | Resultado | Evidencia |
|---|---|---|
| Manifiesto SHA-256 verificado antes del movimiento | ✅ 13/13 OK | L-001 |
| Movimiento puro a `definicion/` sin renombrar ni editar contenido | ✅ `git mv`, 63 renames 100% | Commit `aae29d6` |
| Manifiesto SHA-256 verificado después del movimiento | ✅ 13/13 OK | L-005 |
| Higiene BE-10 (lock des-versionado, `.gitignore`, `.gitattributes -text`) | ✅ | Commit `f914823` |
| Índice de definición completo | ✅ 63 documentos clasificados | `definicion/INDICE_DEFINICION.md` |
| Cero archivos nuevos dentro de `definicion/` salvo el índice declarado | ✅ | L-007 |
| Artefactos de gobernanza operativos (ledger, estado, conciliaciones, preguntas) | ✅ | Commit F0.3 |
| Evidencia técnica BE-02 versionada y auditable | ⚠️ Parcial | L-003: importada en `2016919`, sin workflows CI, completitud sin confirmar |

## Decisiones humanas aplicadas

- **H-1:** evidencia importada por el dueño vía `2016919` (dentro de `requerimientos`).
- **H-3:** auditoría commiteada en la raíz.
- **H-4:** manifiesto **no** restaurado a LF; solo protegido con `.gitattributes` (sin autorización expresa no se escribe en `definicion/`).
- **H-5:** trabajo directo en `main` + push a `origin`.
- **Directriz de integración:** `vinculaterritorio-repo/` = base final unificada; integraciones solo con criterio experto de los tres roles y gate.

## Objeciones de CONTRA (textuales)

1. "El gate no puede cerrar `APPROVE` limpio: el checklist declara workflows CI como evidencia de D-condiciones y `.github/workflows/` **no existe** en la importación. La cadena requisito→implementación→prueba→evidencia sigue incompleta en su eslabón CI." — **Acogida como finding F-1.**
2. "Registro Día 0 §8 habla de ~34 archivos; llegaron 31. Nadie verificó qué faltó. Declarar BE-02 'resuelto' sería repetir el patrón de autodeclaración inexacta que la propia auditoría sancionó (UI-02)." — **Acogida como finding F-2; BE-02 queda 'parcialmente resuelto'.**
3. "El PROMPT_ARRANQUE guardado tiene VACÍOs en F0–F2: la fase se ejecutó contra un plan derivado, no contra el texto rector original. Si el original difiere, F0 podría requerir una iteración." — **Acogida como finding F-3 (P-13); riesgo acotado: el plan derivado fue aprobado en conversación por el dueño.**
4. "Trabajar directo en `main` sin branch protection (P-11) deja la reestructura sin revisión por PR." — **Registrada; mitigada por orden expresa del dueño (H-5, L-004) y commits atómicos reversibles.**

## Findings

- **F-1:** workflows CI ausentes de `vinculaterritorio-repo/` → P-12.
- **F-2:** completitud de la importación sin confirmar (31 vs ~34) → P-12.
- **F-3:** texto original F0–F2 del prompt pendiente → P-13.
- **F-4:** X-05 abierto (cuenta `vinculaterritorio` vs Org `dv-cl`) → P-06.

## Consecuencia

F0 cerrada. **F1 no se abre sin respuesta a P-13** (texto original o aprobación del plan F1 propuesto). Los findings F-1/F-2 no bloquean F1 documental, pero sí el cierre definitivo de BE-02 y el gate D del checklist.

---

## Addendum (27-08-2026, L-013) — criterio original restaurado

El texto original de F0 (restaurado en L-012) fija el criterio: *"cero archivos fuera de `definicion/` salvo la estructura nueva"*. El acta había verificado una paráfrasis más débil ("cero archivos nuevos **dentro** de `definicion/`"). Verificación del criterio original:

| Elemento fuera de `definicion/` | ¿Estructura nueva? | Disposición |
|---|---|---|
| `gobernanza/`, `data/`, `specs/`, `README.md`, `.gitignore`, `.gitattributes`, `.mcp.json` | Sí | Conforme |
| `vinculaterritorio-repo/` | No | **Excepción autorizada** (L-004: base final unificada) |
| `AUDITORIA_MULTIROL_2026-08-27.md` | No | **Excepción autorizada** (H-3: dueño decidió raíz) |
| `apps/`, `packages/`, `adr/` en raíz | Previstos y ausentes | **Enmienda L-004/L-007**: viven en `vinculaterritorio-repo/`; promoción futura → P-14 |

- **F-5 (nuevo):** el acta original verificó un criterio parafraseado, no el rector — consecuencia directa de la truncación (F-3). Corregido por este addendum; el veredicto `APPROVE_WITH_FINDINGS` se mantiene.
- **Corrección de F-2:** la importación trae **30** archivos, no 31 (L-011).
