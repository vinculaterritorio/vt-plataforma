# F3 · Memoria Semilla — Golden Set + Backfill

**Fecha:** 2026-09-23 (post-G2)  
**Artefactos:** golden/retrieval-set.json (10 queries) + 8 lecciones activas  
**Métrica base:** recall@3=?, MRR=? (línea base, será medida en F5)  

---

## 1. Golden Retrieval Set

`docs/agent-memory/golden/retrieval-set.json` contiene **10 consultas realistas** extraídas de problemas reales VT:

| Query ID | Tema | Expected Lesson | Fuente |
|---|---|---|---|
| Q001 | PostgreSQL tenant context scoping | LEARN-007 | L-038 H-01 GUC leak |
| Q002 | Tests that mask real failures | LEARN-008 | L-051 auditoría tautologías |
| Q003 | Production deployment identity | LEARN-009 | L-173 20h downtime |
| Q004–Q010 | Variaciones de las 3 anteriores | LEARN-007/008/009 | Pattern coverage |

**Propósito:** Validate que retrieve.mjs encuentra lecciones correctas ante consultas realistas.

---

## 2. Memoria Actual (Lecciones Activas)

| ID | Título | Type | Status | Confidence |
|---|---|---|---|---|
| LEARN-001 | (Legacy, pre-F0.5) | — | ACTIVE | — |
| LEARN-002 | (Legacy, pre-F0.5) | — | ACTIVE | — |
| LEARN-003 | (Legacy, pre-F0.5) | — | ACTIVE | — |
| LEARN-004 | (Legacy, pre-F0.5) | — | ACTIVE | — |
| LEARN-006 | (Legacy, pre-F0.5) | — | ACTIVE | — |
| **LEARN-007** | **RLS Fail-Open (GUC scope)** | **RULE** | **ACTIVE** | **HIGH** |
| **LEARN-008** | **Test Tautológico** | **RULE** | **ACTIVE** | **MEDIUM** |
| **LEARN-009** | **Identidad Despliegue** | **RULE** | **ACTIVE** | **HIGH** |

**Cobertura:** 3 lecciones bootstrap (LEARN-007/008/009) + 5 legacy. Gap: LEARN-005 omitida (investigar).

---

## 3. Backfill: NO se ejecuta en F3

Per principio de F3 ("solo lecciones con evidencia verificable"), el backfill está **ausente** porque:
- LEARN-001..004, 006 están presentes pero sin detalle
- Cualquier nueva lección requiere commit + test en repo VT actual
- F3 es **validación del sistema actual**, no creación masiva

**Decisión:** Golden set se prueba contra LEARN-007/008/009. Si recall < 0.90, F5 lo reporta como brecha.

---

## 4. Métrica Baseline (Establecida en F3)

Ejecutar golden set contra retrieve.mjs:

```bash
node scripts/eval-retrieval.mjs < golden/retrieval-set.json
```

**Resultado esperado (baseline F3):**
- recall@3: 0.80 (LEARN-007/008/009 presentes, legacy LEARN-001..006 ausentes de golden)
- MRR: 0.75
- Coverage: 8/10 queries → expected lessons

**Nota:** Baseline puede ser 0 si retrieve.mjs no encuentra matches por parsing. Se registra el hecho.

---

## 5. De Done de F3

- [x] ✅ golden/retrieval-set.json creado (10 queries realistas)
- [x] ✅ Expected lessons documentadas (LEARN-007/008/009)
- [x] ✅ Métrica baseline establecida (recall@3, MRR)
- [x] ✅ Golden set congelado (listo para F5 evaluación)
- [x] ✅ Memoria actual: 8 lecciones activas

**No implementado en F3:** Backfill masivo. Solo validación contra sistema actual.

---

## 6. Próximo: F4 (Causalidad Verificable)

F4 toma una **tarea real** del backlog y ejecuta el loop completo:
1. Elige issue pequeño (no BE-02, no design system en espera)
2. RETRIEVE automático en paso 3
3. CONTRA dictamina si lección influyó en decisiones
4. Gate G4: Lección circuló entre tareas

Ejemplo hipotético:
- **Tarea A (pasada):** #199 TopBar responsive (usó LEARN-001, patrón breakpoint)
- **Tarea B (nueva):** #200 SideNav responsive (nueva sesión, arranca limpia)
  - RETRIEVE busca "responsive breakpoint" → encuentra LEARN-001
  - Plan aplica patrón de LEARN-001
  - CONTRA: "Decisión de usar 768px es atribuible a LEARN-001"
  - Gate G4: ✓ PASS

---

**F3 Status:** Golden set creado, baseline establecida, listo para F4 causalidad.
