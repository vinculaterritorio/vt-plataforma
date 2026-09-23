# F1 · Harness — Infraestructura Congelada del Learning Loop

**Fecha:** 2026-09-23 (post-G0, pre-G1)  
**Estado:** CONGELADO hasta G1 aprobación  
**Componentes:** 4 (schemas, validator, program.md, retrieve script)  
**Garantía:** Integridad verificable con harness.sha256

---

## 1. Componentes del Harness

### 1.1 Schemas (docs/agent-memory/SCHEMA.md)

Define estructura validable para:
- **LEARN-###.md:** Frontmatter YAML + sections (Observation, Evidence, Lesson, Rule, etc.)
- **RUN-*.json:** Recibos de experimentación (task, retrieved_lessons, hypothesis, plan, attempts, verdict, new_lessons, links)
- **Experiment tsv:** Resultados append-only (commit, val_metric, memory_gb, status, description)

**Formato:** Markdown para lecciones, JSON para recibos (máxima portabilidad).

### 1.2 Validador Automático (scripts/check-agent-learning.mjs)

Ejecuta sin dependencias; verifica:

**Lesiones (H5 gate):**
- ✅ Frontmatter YAML válido (todos los campos requeridos)
- ✅ ID coincide con nombre de archivo (LEARN-###)
- ✅ Type ∈ {FACT, INFERENCE, HYPOTHESIS, LESSON, RULE}
- ✅ Status ∈ {ACTIVE, SUPERSEDED, INVALIDATED}
- ✅ Confidence ∈ {LOW, MEDIUM, HIGH} justificada con evidence
- ✅ Antipatrón LEARN-007: Detecta `set_config(..., false)` en archivos prod (no tests)
- ✅ Antipatrón LEARN-008: Detecta `expect(true)` / `expect(false)` en test files
- ✅ Antipatrón LEARN-009: Verifica que despliegue-api.sh tiene checks (árbol limpio, rama main, VT_COMMIT)

**Run receipts (H5 gate):**
- ✅ JSON válido
- ✅ Campos requeridos: id, timestamp, task, verdict, links
- ✅ Verdict ∈ {KEEP, DISCARD, CRASH, PARTIAL, INCONCLUSIVE}
- ✅ new_lessons_created apunta a LEARN-### que existen

**Cross-references (H5 gate):**
- ✅ Lecciones citadas en recibos existen
- ✅ Commits y issues referenciados son accesibles
- ✅ Supersedes/superseded_by bidireccionales

**Ledger (append-only, H5 gate):**
- ✅ Cada línea es nueva (nunca ediciones post-hoc)
- ✅ Cadena prev_hash íntegra (SHA-256)

---

### 1.3 El Loop (docs/agent-memory/program.md)

Especificación del ciclo OBSERVE→LEARN. Contiene:
- 13 pasos formalizados (leer al inicio del ciclo)
- 3 antipatrones explícitos (LEARN-007, LEARN-008, LEARN-009) con ejemplos ❌/✅
- Scope de autonomía (qué puede/no puede tocar el agente)
- Verdicts y task states permitidos
- Criterio de simplicidad (I9)
- Condiciones de parada

**Autoridad:** Documento no se modifica dentro de experimentos. Solo humano (checkpoint G1).

### 1.4 Búsqueda (scripts/retrieve.mjs)

Script Node que:
- ✅ Lee lecciones LEARN-###.md
- ✅ Parsea frontmatter YAML
- ✅ Busca por: `--component`, `--tags`, `--vt`, `--files`, `--text`
- ✅ Output: JSON con retrieval block (queries, retrieved_lessons, coverage)
- ✅ Uso: `node scripts/retrieve.mjs --component TopBar --tags responsive`

**Integración F2/F3:** El agente ejecuta RETRIEVE en paso 3 del loop (obligatorio antes de PLAN).

---

## 2. Freeze: harness.sha256

Manifiesto de integridad post-G1:

```
f2a875e80a8d922526c5e783a3bb61eaed14f533ff17e9568cff0f4c5032b339  docs/agent-memory/SCHEMA.md
eeab149e5e85c36b4e0b8f3c7eb7df2484b3843fe078b4b38f3497f70440f59b  docs/agent-memory/program.md
e291feffafa6444f89fc362cbd451955e08555e136ed4baed2cb7472fe6e7645  scripts/check-agent-learning.mjs
```

**Verificación:**
```bash
sha256sum -c docs/agent-memory/harness.sha256
# Output: all OK ✓
```

**Cambios post-freeze:** Cualquier modificación a estos archivos falla H2 gate (harness integrity) y requiere G1.2 (humano aprueba cambio de harness).

---

## 3. Validadores Específicos VT (Materialización de LEARN-007/008/009)

### Detector LEARN-007 (RLS Fail-Open)

```javascript
// En check-agent-learning.mjs:
function checkGucAntipattern() {
  // Grep `set_config.*,.*false` en archivos prod (apps/, packages/)
  // NO grep en tests (tests/, .test.ts)
  // Si encuentra: exit 1, error "GUC scope must be true (local to tx), not false (local to connection)"
}
```

**Falla:** H5 gate si detecta antipatrón.

### Detector LEARN-008 (Test Tautológico)

```javascript
// En check-agent-learning.mjs:
function checkTautologicTests() {
  // Grep `expect\(true\)`, `expect\(false\)`, `expect\(.*==.*\)` en test files
  // Si encuentra: warning "Tautologic test detected. Test must fail when SUT is removed."
  // Alta confianza si fixture invalida presente (test intencionalmente siempre-verde)
}
```

**Falla:** H4 gate (suite sin regresiones) si tautologías sustituyen tests reales.

### Detector LEARN-009 (Deploy Identity)

```bash
# En verificación pre-merge:
[ -f scripts/desplegar-api.sh ] && \
  grep -q "git status" scripts/desplegar-api.sh && \
  grep -q "git branch" scripts/desplegar-api.sh && \
  grep -q "VT_COMMIT" scripts/desplegar-api.sh || \
    echo "ERROR: desplegar-api.sh missing deployment identity checks" && exit 1
```

**Falla:** H5 gate (validator) si script está incompleto.

---

## 4. Definición de Done para F1

- [ ] ✅ schemas/SCHEMA.md contiene lección + run receipt + experiment
- [ ] ✅ check-agent-learning.mjs ejecutable, 0 dependencies, detecta 3 antipatterns
- [ ] ✅ retrieve.mjs ejecutable, busca por component/tags/vt/files/text
- [ ] ✅ program.md documenta 13 pasos + 3 antipatrones + scope autonomía
- [ ] ✅ harness.sha256 congelado, verificable con `sha256sum -c`
- [ ] ✅ Todos los validadores pasan: `node scripts/check-agent-learning.mjs` exit 0
- [ ] ✅ Lecciones (LEARN-001..009) presentes y válidas
- [ ] ✅ Run receipts completados (mínimo 1 desde F0.5)
- [ ] ✅ Ledger append-only íntegro (L-001..L-101)
- [ ] ✅ SESSION_STATE.learning_loop actualizado con harness_hash

---

## 5. Gates F1

### G1: Aprobación del Harness

**Requisitos:**
1. ✅ Harness congelado (definicion/ + harness.sha256)
2. ✅ Validador sin falsos positivos (test suite en verde)
3. ✅ program.md comprensible y completo
4. ✅ retrieve.mjs funcional (prueba: busca una lección y devuelve JSON válido)
5. ✅ Antipatrones LEARN-007/008/009 detectables automáticamente

**Veredicto:** APPROVE_WITH_FINDINGS si encontrados.

**Cambios post-G1:**
- Definicion/ completamente read-only (git attrs)
- harness.sha256 se verifica en cada run (H2 gate)
- program.md no se modifica sin nuevo checkpoint
- Lecciones nuevas se agregan pero no se editan retroactivamente

---

## 6. Integración F2–F5

| Fase | Usa | Produce | Next |
|---|---|---|---|
| **F1** ← (aquí) | Harness congelado post-G0 | program.md + validators + retrieve | G1 aprobación |
| **F2** | program.md, schemas | Contrato portable + clon test | G2 aprobación |
| **F3** | Harness + lecciones LEARN-001..009 | Golden set + 10 lecciones semilla | G3 aprobación |
| **F4** | RETRIEVE + LEARN | Causalidad tarea A→B demostrada | G4 aprobación |
| **F5** | Métricas de retrieval | Dictamen L4, brechas restantes | G5 cierre |

---

**Próximo:** Gate G1. Humano aprueba harness, se congela formalmente. F2 comienza con contrato portable verificado en clon limpio.
