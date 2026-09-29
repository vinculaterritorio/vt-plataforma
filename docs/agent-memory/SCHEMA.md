# Schema de Lecciones — Contrato Validable

Cada lección DEBE conformarse a este schema. La validación es automática.

---

## LEARN-### (Lección)

**Archivo:** `docs/agent-memory/lessons/LEARN-NNN.md`

**Frontmatter YAML:**

```yaml
---
id: LEARN-001
date: 2026-09-23
task: TopBar responsive - align breakpoint to 768px
component: apps/web/src/components/TopBar
type: RULE  # FACT | INFERENCE | HYPOTHESIS | LESSON | RULE
title: Responsive Breakpoint Rule — 768px as Single Threshold
status: ACTIVE  # ACTIVE | SUPERSEDED | INVALIDATED
confidence: HIGH  # LOW | MEDIUM | HIGH
tags:
  - responsive
  - breakpoints
  - shell
  - css-media
references:
  - "commit:7dec49d"
  - "issue:#199"
  - "file:apps/web/src/components/TopBar.module.css:67-75"
supersedes: []  # [LEARN-XXX] si aplica; la reemplazada pasa a SUPERSEDED
# ── Campos de grafo (opcionales; los lee scripts/memoria.mjs) ──
memory: procedimental  # semantica | episodica | procedimental | falla (sin declarar: RULE→procedimental, FACT→semantica, resto→episodica)
symptoms:              # cómo lo describiría quien no sabe que la lección existe
  - "ancho de columna inconsistente (240px vs 256px)"
aliases: []            # otros nombres del mismo concepto
restored_from: null    # "<commit>:<ruta>" si se reconstruye desde git
relations:             # cada destino es un LEARN-### existente, salvo applies_to (componente) y promoted_to_skill (ruta)
  caused_by: []
  solved_by: []
  contradicts: []      # no se borra lo contradicho: se decide KEEP / UPDATE / DEPRECATE / MERGE
  evidence_for: []
  related_to: []
  applies_to: []
  promoted_to_skill: []
---
```

**Alta:** `pnpm memoria nuevo "<título>"` asigna el ID (cuenta la historia de git; nunca pisa un fichero).
Una lección se sobrescribió dos veces por IDs asignados a mano (LEARN-046).
**Coherencia** (`scripts/pruebas/memoria.test.mjs`): relaciones hacia lecciones existentes, `supersedes` ⇒ destino SUPERSEDED,
todo SUPERSEDED tiene sucesor, `INDEX.md` igual al generado.

**Cuerpo Markdown:**

```markdown
# Título (debe coincidir con frontmatter `title`)

## Observation

Qué observamos.

## Evidence

Cómo verificamos:
- Tests: 7/7 pass
- Contraste: 39/39 AA verified
- Mutation: Old threshold (1023px) breaks tests

## Lesson

La lección generalizable (1-2 párrafos).

## Rule

Regla de decisión aplicable a futuras tareas:

Si: nueva componente necesita responder a tamaño de pantalla
Entonces: alinea breakpoint a 768px
Porque: Shell/SideNav/TopBar comparten UN umbral (L-###)

## Confidence Justification

Por qué confiamos en esto:

- HIGH: Dos componentes verificados, mutation testing, tests automatizados
- (si fuera MEDIUM: una fuente de evidencia, o hipótesis sin confirmar)
- (si fuera LOW: inferencia, no observación directa)

## Application Examples

Cómo aplicar a futuras tareas.

## Related Lessons

- [[LEARN-014]]: Shell Grid Authority (prerequisito)

## Invalidation Criteria

Cómo se demostraría que esto es falso.
```

---

## Run Receipt (Ejecución de Tarea)

**Archivo:** `docs/agent-memory/runs/YYYY-MM-DD-nombre.run.json`

```json
{
  "id": "run-2026-09-23-topbar-responsive",
  "timestamp": "2026-09-23T08:55:00Z",
  
  "task": "TopBar responsive - align breakpoint",
  "task_id": "#199",
  "scope": ["apps/web/src/components/TopBar.*"],
  
  "phase": {
    "observe": {
      "status": "complete",
      "summary": "Local changes in TopBar without verification"
    },
    "retrieve": {
      "status": "complete",
      "lessons_consulted": ["LEARN-001"],
      "issues_checked": ["#168"],
      "decisions_influenced": "Use 768px threshold from LEARN-001"
    },
    "plan": {
      "status": "complete",
      "steps": ["tests", "contrast check", "commit if pass"]
    },
    "execute": {
      "status": "complete",
      "changes": 3,
      "commits": ["7dec49d"]
    },
    "verify": {
      "status": "complete",
      "validation_results": {
        "tests": "7/7 pass (83ms)",
        "contrast": "39/39 WCAG 2.2 AA",
        "regression": "full suite clean"
      }
    }
  },
  
  "verdict": "KEEP",
  "verdict_reason": "All validations pass, no regressions",
  
  "new_lessons_created": [
    "LEARN-013",
    "LEARN-014"
  ],
  "new_experiments": [],
  
  "links": {
    "commit": "7dec49d",
    "issue": "#199",
    "pr": "#185"
  }
}
```

**Validación:**
- ✅ Todos los campos requiere son presentes
- ✅ `verdict` debe ser enum (KEEP, DISCARD, CRASH, PARTIAL, INCONCLUSIVE)
- ✅ `new_lessons_created` debe apuntar a LEARN-### que existan

---

## Experiment Receipt (Experimento Científico)

**Archivo:** `docs/agent-memory/experiments.jsonl`

```jsonl
{
  "experiment_id": "exp-2026-09-23-breakpoint-mutation",
  "date": "2026-09-23T08:55:00Z",
  "hypothesis": "Tests should fail if breakpoint is reverted to 1023px",
  "baseline": { "breakpoint": "767px", "tests": "7/7 pass" },
  "change": "Restore @media (max-width: 1023px) in TopBar.module.css",
  "measurement": "Run TopBar.test.tsx",
  "result": "5/7 tests FAIL (expected)",
  "verdict": "HYPOTHESIS_CONFIRMED"
}
```

---

## INDEX.md (Índice de Conocimiento)

Permite descubrir lecciones sin leer todo el archivo.

**Estructura:**

```markdown
# Índice — Agent Memory

## Por Componente

### TopBar (apps/web/src/components/TopBar)
- LEARN-013: Responsive Breakpoint Rule

### SideNav
- LEARN-001: Responsive Breakpoint Rule
- LEARN-014: Shell Grid Authority

## Por Síntoma

### "Breakpoint mismatch entre componentes"
- LEARN-013
- LEARN-001

### "Ancho de columna inconsistente (240px vs 256px)"
- LEARN-014

## Por Issue

### #199 (TopBar responsive)
- LEARN-013
- LEARN-014

### #168 (Test idempotence)
- LEARN-XXX

## Por Tag

### responsive
- LEARN-001
- LEARN-013

### shell
- LEARN-014

## Estado

### ACTIVE
- LEARN-001
- LEARN-013
- LEARN-014

### SUPERSEDED
- LEARN-005 (obsolete: avoided by LEARN-013)

### INVALIDATED
- (none)
```

---

## Validación de Schema

Script: `scripts/check-agent-learning.mjs`

```bash
#!/usr/bin/env node

// Verifica cada LEARN-###.md
for (const lesson of readLessons()) {
  // ✅ Frontmatter YAML válido
  // ✅ Campos requeridos: id, date, task, component, type, title, status, confidence
  // ✅ Enums válidos: type ∈ {FACT, INFERENCE, HYPOTHESIS, LESSON, RULE}
  // ✅ Status ∈ {ACTIVE, SUPERSEDED, INVALIDATED}
  // ✅ Confidence justificada (HIGH → evidencia reproducible)
  // ✅ Referencias resuelven (commit existe, Issue existe, archivo existe)
  // ✅ Supersedes válido (si señala LEARN-XXX, ésta existe)
}

// Verifica run receipts
for (const run of readRunReceipts()) {
  // ✅ Todos los campos requeridos presentes
  // ✅ Timestamp válido (ISO 8601)
  // ✅ Verdict ∈ {KEEP, DISCARD, CRASH, PARTIAL, INCONCLUSIVE}
  // ✅ new_lessons_created apunta a LEARN-### que existen
}

// Verificación transversal
// ✅ No hay LEARN-### orfanos (no referenciados en runs/)
// ✅ No hay referencias circulares en supersedes
// ✅ Status ACTIVE/SUPERSEDED es consistente (si hay LEARN-A supersedes LEARN-B, B está SUPERSEDED)
```

---

## Confidence Criteria

### HIGH
- ✅ Evidencia reproducible (tests que verifican la propiedad)
- ✅ Validación ejecutada (no declarada)
- ✅ Mutation testing (restaurar el defecto hace fallar la prueba)
- ✅ Dos o más fuentes de evidencia

**Ejemplo:** "768px breakpoint" (7 tests pass, 39/39 contraste, mutation confirms)

### MEDIUM
- ✅ Una fuente de evidencia sólida
- ✅ Hipótesis confirmada parcialmente
- ✅ Patrón observado 2-3 veces

**Ejemplo:** "El cache de Vercel toma 2-5 minutos"

### LOW
- ✅ Inferencia sin confirmación directa
- ✅ Una fuente débil (referencia anecdótica)
- ✅ Patrón observado una sola vez

**Ejemplo:** "Probablemente X cause Y" (sin tests)

---

## Verdicts (Enum)

Tras ejecutar una tarea:

| Verdict | Significado | Cuándo |
|---------|-------------|--------|
| `KEEP` | Funciona, implementar permanentemente | Todas las validaciones pasan |
| `DISCARD` | No funciona, rechazar enfoque | Tests fallan o evidencia contradice |
| `CRASH` | Error en ejecución, no data | Excepción, pero no regresión esperada |
| `PARTIAL` | Algunos criterios se cumplen | Algunos tests pasan, otros no |
| `INCONCLUSIVE` | Datos insuficientes para decidir | Métricas ambiguas |

---

**Validación:** `pnpm check:learning` exit 0 == schema completo  
**Mantenedor:** Agent Learning Loop  
**Última revisión:** 2026-09-23
