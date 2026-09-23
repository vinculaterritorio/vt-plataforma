# Agent Learning Loop — Memory System

Fuente de verdad versionada para experiencia acumulativa en VinculaTerritorio.

**No requiere configuración de usuario.** Clona el proyecto → descubre la memoria → úsala.

---

## Estructura

```
docs/agent-memory/
├── README.md              (este archivo)
├── SCHEMA.md              (contrato de lecciones)
├── INDEX.md               (índice por componente/síntoma)
├── lessons/               (base de conocimiento)
│   ├── LEARN-001.md
│   ├── LEARN-002.md
│   └── ...
├── runs/                  (registro de ejecuciones)
│   ├── 2026-09-23-topbar-responsive.run.json
│   └── ...
└── experiments/           (registro de experimentos)
    └── (JSONL con cambios/tests/resultados)
```

---

## Qué Es Una Lección (LEARN-###)

Una lección es un aprendizaje reutilizable y verificable.

**Estructura mínima:**
- `id`: LEARN-001 (inmutable)
- `task`: Nombre de la tarea que la generó
- `component`: Qué se cambió (archivo, función, patrón)
- `type`: FACT / INFERENCE / HYPOTHESIS / LESSON / RULE
- `observation`: Qué vimos
- `evidence`: Cómo lo verificamos
- `lesson`: La lección generalizable
- `rule`: Regla de decisión aplicable
- `confidence`: LOW / MEDIUM / HIGH (basada en evidencia)
- `status`: ACTIVE / SUPERSEDED / INVALIDATED
- `tags`: [categoría1, categoría2]
- `references`: [Issue#, commit, file.ts:línea]
- `supersedes`: [LEARN-XXX] si invalida conocimiento anterior

**Archivo:** `lessons/LEARN-NNN.md`

---

## Run Receipt (Tarea Ejecutada)

Cada tarea significativa debe registrar:

**Archivo:** `runs/FECHA-NOMBRE.run.json`

```json
{
  "id": "run-2026-09-23-topbar-responsive",
  "timestamp": "2026-09-23T08:55:00Z",
  "task": "TopBar responsive: align breakpoint to 768px",
  "task_id": "#199",
  "scope": "apps/web/src/components/TopBar.{css,tsx,test.tsx}",
  
  "baseline": {
    "status": "7 tests failing due to breakpoint mismatch"
  },
  
  "retrieved_lessons": [
    "LEARN-001",
    "LEARN-002"
  ],
  "retrieved_issues": [
    "#168",
    "#203"
  ],
  
  "hypothesis": "TopBar breakpoint should align with SideNav at 768px",
  "plan": [
    "Execute tests",
    "Verify contrast",
    "Commit if pass"
  ],
  
  "changes": [
    "apps/web/src/components/TopBar.module.css",
    "apps/web/src/components/TopBar.tsx",
    "apps/web/src/components/TopBar.test.tsx"
  ],
  
  "validation": {
    "tests": "7/7 pass",
    "contrast": "39/39 AA verified",
    "regression": "pnpm verify clean exit 0"
  },
  
  "result": "All validations pass",
  "verdict": "KEEP",
  
  "new_lessons": [
    "LEARN-013: Responsive Breakpoint Rule",
    "LEARN-014: Shell Grid Authority"
  ],
  "learning_exclusion_reason": null,
  
  "commit": "7dec49d",
  "issue": "#199",
  "pr": "#185"
}
```

---

## Retrieval Receipt (Antes de Planificar)

Cuando una tarea recupera conocimiento previo:

**Embedded in task planning log:**

```json
{
  "retrieved_lessons": [
    {
      "id": "LEARN-001",
      "title": "Responsive Breakpoint Rule",
      "applied": true,
      "decision_impact": "Used 768px threshold consistently"
    },
    {
      "id": "LEARN-027",
      "title": "Some other lesson",
      "applied": false,
      "reason": "Not applicable to TopBar (already addressed in #203)"
    }
  ]
}
```

Esto prueba causalmente que el conocimiento previo influyó en la decisión.

---

## Flujo TASK A → TASK B

El ciclo completo que valida L4:

```
TASK A (Commit 7dec49d)
  ├─ OBSERVE: Cambios TopBar sin verificar
  ├─ RETRIEVE: Consulta LEARN-001 (SideNav pattern)
  ├─ EXECUTE: Tests, validación
  ├─ VERIFY: 7/7 pass, 39/39 AA
  └─ LEARN: Genera LEARN-013, LEARN-014
       └─ Persiste en lessons/LEARN-013.md, lessons/LEARN-014.md
          └─ Registra run-2026-09-23-topbar-responsive.run.json

  ↓ (PERSIST)

TASK B (Próxima tarea)
  ├─ RETRIEVE: Lee INDEX.md, descubre LEARN-013, LEARN-014
  ├─ Consulta lessons/LEARN-013.md (768px rule)
  ├─ PLAN: Aplica regla a componente nuevo
  ├─ EXECUTE: Alinea breakpoint a 768px (gracias a LEARN-013)
  └─ VERIFY: Tests pasan

  ← Causalidad comprobada
```

Este es el criterio principal: TASK A → TASK B debe poder demostrarse.

---

## Definición de Done (VERIFIED_DONE)

Una tarea solo es VERIFIED_DONE cuando:

1. **REQUIREMENT → IMPLEMENTATION** comprobado
2. **VALIDATION** ejecutada (tests, contraste, smoke)
3. **EVIDENCE** recogida (logs, snapshots, comparación)
4. **LEARNING** documentado (si aplica)
5. **RECEIPT** registrado en runs/

Estados permitidos:
- `VERIFIED_DONE` — todo completo, evidencia real
- `PARTIAL` — algunos criterios se cumplen
- `BLOCKED` — depende de decisión humana/externa
- `CANCELLED` — desestimada
- `SUPERSEDED` — reemplazada por otra tarea

No uses DONE para significar "decidimos no hacerlo".

---

## Validación Automatizada

Script: `scripts/check-agent-learning.mjs`

Verifica:
- ✅ Schema de lecciones (id, date, evidence, confidence)
- ✅ Referencias rotas (Issue#, commit, archivo)
- ✅ Confidence ajustada a evidencia (HIGH requiere evidencia reproducible)
- ✅ Estado de lecciones (ACTIVE vs SUPERSEDED)
- ✅ Verdicts válidos (enum: KEEP, DISCARD, CRASH, PARTIAL, INCONCLUSIVE)
- ✅ Run receipts compleetos
- ✅ Integridad del ledger (append-only)

```bash
pnpm check:learning  # Ejecuta validación
```

---

## Anti-Repetición

Antes de ejecutar un enfoque, pregunta:

**¿Esto ya se intentó?**

El validador busca por:
- componente
- síntoma
- tags
- Issue
- enfoque (approach)

Si encuentra intento anterior con `DISCARD` o `CRASH`:

- **Opción A:** No lo repitas
- **Opción B:** Registra `NEW_EVIDENCE` o `NEW_HYPOTHESIS` que justifique repetirlo

No bloquees legítimos reintentos. Bloquea ceguera.

---

## Próximas Sesiones

Cuando clones el proyecto:

```bash
# 1. Descubre el protocolo
cat docs/agent-memory/README.md

# 2. Consulta el índice
cat docs/agent-memory/INDEX.md

# 3. Lee lecciones relevantes
ls docs/agent-memory/lessons/LEARN-*.md
cat docs/agent-memory/lessons/LEARN-001.md

# 4. Revisa receipts de tareas pasadas
ls docs/agent-memory/runs/

# 5. Valida integridad
pnpm check:learning

# 6. Planifica tu tarea
# Aplica RETRIEVE fase antes de PLAN
```

---

**Última actualización:** 2026-09-23 (L-141)  
**Mantenedor:** Agent Learning Loop System  
**Status:** L4 — Evidence-Driven (en construcción)
