# Agent Learning Loop — Memory System

Fuente de verdad versionada para experiencia acumulativa en VinculaTerritorio.

**No requiere configuración de usuario.** Clona el proyecto → descubre la memoria → úsala.

---

## Memory Graph — cómo se recuerda (desde 2026-09-29, LEARN-046)

```
                 AGENTE
        ┌──────────┴──────────┐
  contexto de trabajo      memoria (docs/agent-memory/lessons/LEARN-###.md = nodos)
                              │  memory: semantica | episodica | procedimental | falla
                              │  relations: caused_by · solved_by · contradicts · evidence_for
                              │             related_to · applies_to · promoted_to_skill · supersedes
                    grafo de asociación (derivado, nunca a mano)
                              │
            pnpm memoria buscar "<pistas>"  → RECUERDO | NO_ENCUENTRO | NO_RECUERDO
                              │
        PLAN → BUILD → TEST → EVIDENCIA → REFLEXIÓN
                              │
     CONSOLIDAR: pnpm memoria nuevo · relations · supersedes · --esperaba
                              │
     pnpm memoria:indice · pnpm memoria:salud · pnpm memoria:evaluar   ↺
```

**Fuente única:** las lecciones. `INDEX.md` y el grafo se generan a partir de ellas. Si
el índice no coincide con los ficheros, falla `scripts/pruebas/memoria.test.mjs`, y con
ella `pnpm verify`.

**Tres respuestas, no dos.** «No recuerdo» y «no encuentro» son afirmaciones distintas:

| Estado | Afirma | Condición |
|---|---|---|
| `RECUERDO` | Hay conocimiento activo que coincide. | Una coincidencia directa cubre ≥ 45 % de la *información* de la consulta, o un id o una issue exactos. |
| `NO_ENCUENTRO` | Puede estar, pero no lo puedo afirmar. | Hay pistas débiles o algún nodo ilegible. Reformula y busca en git. |
| `NO_RECUERDO` | Esta memoria no lo sabe. | Se leyeron **todos** los nodos y ninguno comparte una pista. Sólo vale para esta memoria. |

**Recuperación multiruta:** BM25 por campos (título, tags, `symptoms`, `aliases`, tarea,
componente, archivos y cuerpo), una capa de conceptos ES↔EN, identificadores exactos
(`LEARN-###`, `#issue`) y **un salto por el grafo**: `solved_by`, `caused_by`,
`related_to`, archivos o componentes compartidos y menciones en el cuerpo. Lo que está
SUPERSEDED no se devuelve: su coincidencia pasa a la lección que lo reemplaza
(`--historia` lo muestra).

| Orden | Para qué |
|---|---|
| `pnpm memoria buscar "<pistas>" [--json] [--historia]` | RETRIEVE, antes de planificar |
| `pnpm memoria buscar "<consulta>" --esperaba LEARN-###` | Un fallo de recuperación se convierte en caso del golden set |
| `pnpm memoria nuevo "<título>"` | Alta de una lección con el siguiente ID libre (cuenta la historia de git; nunca pisa un fichero) |
| `pnpm memoria:indice` | Regenera `INDEX.md` |
| `pnpm memoria:evaluar` | recall@3, MRR y falso recuerdo contra `golden/retrieval-set.json` |
| `pnpm memoria:salud` | Olvido y consolidación: relaciones rotas, reemplazos incoherentes, posibles duplicados, episódicas activas, uso en recibos, candidatas a skill y lecciones **sobrescritas** en la historia de git |

**Medido el 2026-09-29** (`golden/retrieval-set.json → evaluation.measured`):
`retrieve.mjs` 0/10 y 0/20 en el set ciego. `memoria.mjs` 20/20 en el set ciego, con
falso recuerdo 0/6 (el umbral se calibró sin mirar ese set). En total: recall@3 0.96,
MRR 0.85, falso recuerdo 0/10.

**Fases (se avanza sólo con medición):** 1 nodos estructurados ✅ · 2 índice ✅ ·
3 recuperación híbrida ✅ · 4 ranking por recorrido del grafo: sólo un salto; más
profundidad exige demostrar mejora en el golden set · 5 pesos aprendidos del uso: aún
no. `salud` ya cuenta consultas y aplicaciones en los recibos; convertirlo en pesos
espera a tener datos.

## Estructura

```
docs/agent-memory/
├── README.md              (este archivo)
├── SCHEMA.md              (contrato de lecciones; campos de grafo opcionales)
├── INDEX.md               (GENERADO por pnpm memoria:indice — no editar)
├── golden/
│   └── retrieval-set.json (consultas con respuesta esperada; mide la recuperación)
├── lessons/               (nodos: la única fuente)
│   ├── LEARN-001.md
│   └── ...
├── runs/                  (recibos de ejecución)
│   └── YYYY-MM-DD-nombre.run.json
└── evidence/              (salidas capturadas por agent-learning.mjs record)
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

# 2. Recupera por pistas (síntoma, error, archivo, #issue, concepto)
pnpm memoria buscar "<pistas>"
#    RECUERDO → lee las lecciones · NO_ENCUENTRO → reformula / git log -S · NO_RECUERDO → esta memoria no lo sabe

# 3. Índice generado, para hojear
cat docs/agent-memory/INDEX.md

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
