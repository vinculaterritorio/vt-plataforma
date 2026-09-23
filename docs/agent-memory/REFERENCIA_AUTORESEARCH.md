# Referencia: AutoResearch de Karpathy

**Repo clonado:** `karpathy/autoresearch`  
**Commit analizado:** `228791fb499afffb54b46200aca536f79142f117` (2026-03-25)  
**Fuente:** lectura de `README.md` y `program.md` en `/tmp/_ref_ar/autoresearch/`

---

## Panorama de AutoResearch

AutoResearch es un experimento donde un agente de IA (Claude, Codex) modifica y ejecuta un pipeline de entrenamiento de LLM de forma autónoma durante horas, tomando decisiones KEEP/DISCARD sobre cada cambio sin intervención humana.

**Componentes arquitectónicos clave:**

| Artefacto | Rol | Mutabilidad | Responsable |
|---|---|---|---|
| `prepare.py` | Preprocesamiento fijo, dataloader, evaluador (`evaluate_bpb`) | Inmutable | Humano (no se toca) |
| `train.py` | Modelo, optimizer, loop de entrenamiento | **Mutable por el agente** | Agente (todas las líneas son opción) |
| `program.md` | Instrucciones de estrategia, setup, reglas del loop | Mutable por humano, **no** por agente | Humano (itera en base a progreso) |
| `results.tsv` | Log append-only de experimentos | **Append-only** (nunca editar historiales) | Agente (escribe una línea por run) |

---

## Patrón de Experimentación

### Fase 1: Setup (Manual)
1. Humano propone tag (`mar5`, `mar6-gpu0`).
2. Crear rama `autoresearch/<tag>` de master.
3. Leer in-scope files completo (README, prepare.py, train.py).
4. Verificar data predownloadeada en `~/.cache/autoresearch/`.
5. Inicializar `results.tsv` con header.
6. Confirmar y dar luz verde.

### Fase 2: Loop Autónomo (Sin pausas)
```
REPEAT (indefinidamente hasta cancelación humana):
  1. Leer git state (rama, commit)
  2. Modificar train.py con idea experimental
  3. git commit
  4. uv run train.py > run.log (redirigir todo)
  5. grep "^val_bpb:" run.log
  6. [Si crash → leer tail -n 50 run.log, intentar fix, re-run]
  7. Append row a results.tsv
  8. [Si val_bpb mejora → KEEP (avanza rama)]
      [Si val_bpb empeora o igual → DISCARD (git reset --hard)]
```

**Constraint de tiempo:** 5 minutos wall-clock entrenamiento (fijo).  
**Métrica única:** `val_bpb` (validation bits per byte, **lower is better**).

---

## Principios Clave (de Karpathy)

### 1. **Single File to Modify**
Solo `train.py` es editable. Mantiene scope manejable y diffs legibles. Equivalente en VT: `scope.allowed_paths` declarado al arrancar la tarea.

### 2. **Fixed Time Budget**
Siempre 5 minutos, independiente de plataforma. Resultados comparables entre experimentos con arquitecturas radicalmente distintas. 

En VT: `validation_cmd` y métrica primaria **fijo desde baseline** (no cambiar mid-stream).

### 3. **Self-Contained Ratchet**
- `results.tsv` es append-only: cada row es inmutable, nueva métrica se agrega abajo.
- Git: KEEP = commit avanza rama; DISCARD = `git reset --hard` a commit anterior.
- Un solo "estado ganador" en rama, con historial en TSV de por qué se descartaron alternativas.

En VT: `runs/RUN-*.json` + `LEDGER.md` + `results.tsv` cumplen este rol.

### 4. **Autonomy with Guardrails**
- "NEVER STOP": el agente no pide aprobación entre experimentos. Loop corre hasta parada manual.
- **But:** Restricciones duras que no cruza (no editar `prepare.py`, no instalar paquetes nuevos).

En VT: Autonomía plena en `alloop/*` branches + reversibles. Checkpoint humano solo para: harness, definicion/, datos personales, dependencias, secrets, merges.

### 5. **Simplicity Criterion**
Mejora marginal con complejidad → DISCARD. Mismo resultado simplificado → KEEP. Deleting code for same performance → siempre KEEP.

En VT: I9 del encargo. Validador debe penalizar complejidad en igualdad de métrica.

---

## Mapeo Directo: AutoResearch → VT Learning Loop

| AutoResearch | VT | Nota |
|---|---|---|
| `prepare.py` (frozen) | Harness: definicion/, schemas, validador, golden set (I1) | Congelado post-G1 |
| `train.py` (mutable) | `alloop/<task_id>` branch + `scope.allowed_paths` | Agent edita solo eso |
| `program.md` (human strategy) | `docs/agent-memory/program.md` + `AGENTS.md` | Humano itera, agent consulta |
| `results.tsv` (KEEP/DISCARD log) | `docs/agent-memory/experiments/results.tsv` + `runs/RUN-*.json` | Append-only |
| Branch `autoresearch/<tag>` | Branch `alloop/<task_id>` | Experimento aislado |
| 5-min time budget | BoundedLoop = 3 iteraciones máximo | Comparabilidad local |
| Single metric `val_bpb` | Gates duros (H1–H8) + métrica primaria + prueba negativa (§6) | Lexicográfico, no un número |
| `NEVER STOP` autonomy | Autonomía plena reversible; checkpoint por riesgo (§8) | Secuenciación honesta VT |

---

## Diferencias Clave: Karpathy no imaginó L4

AutoResearch **no tiene:**

1. **RETRIEVE explícito antes de PLAN**
   - El agente parte de cero en cada experimento.
   - Karpathy asume que `program.md` se reedita manualmente entre sesiones.
   - VT agrega: índice de lecciones + retrieval automático = aprendizaje acumulativo sin intervención.

2. **Evidencia transferible entre tareas**
   - AutoResearch captura en TSV "qué cambió y si mejoró", pero no el WHY estructurado.
   - VT requiere bloque `retrieval` en cada run: qué lecciones se consultaron y cómo influyeron. Permite validar causalidad (F4).

3. **Anti-repetición verificable**
   - AutoResearch confía en que el humano no dejará al agente haciendo lo mismo.
   - VT valida: `retry_of` + `new_evidence_for_retry` + verificador automático (I5).

4. **Materialización de lecciones en controles**
   - Un aprendizaje en AutoResearch vive en texto de `program.md`.
   - VT fuerza: lección Alta/Bloqueante → test | validator | schema | gate (I7), o justificar por qué no.

5. **Confidencia y verificación de causalidad**
   - AutoResearch confía en la métrica numérica como única prueba.
   - VT requiere: confidence ajustado a evidencia + prueba negativa (I4) + CONTRA dictamina causalidad (F4).

---

## Elaboraciones Propias (no de Karpathy)

1. **Harness inmutable post-G1**: I1. AutoResearch edita `program.md` sobre la marcha; VT lo congela tras aprobación para que RETRIEVE sea determinista.

2. **Golden set de recuperación**: retrieval-set.json valida que las lecciones se recuperen ante consultas realistas. Métrica: recall@k, MRR. AutoResearch no mide calidad de retrieval.

3. **Cinco niveles de madurez (L0–L5)**: VT define estado de avance; AutoResearch solo tiene "sí/no funciona".

4. **Niveles de severidad en hallazgos**: Bloqueante | Alta | Media | Baja. AutoResearch todo es "está roto o no".

5. **LEDGER.md append-only con cadena hash**: Cada decisión humana y cada run se registran con `prev_hash` SHA-256. Permite auditoría de integridad. AutoResearch no tiene esto.

6. **RUN-*.json: retrieval + hipótesis + plan + intentos**
   - AutoResearch: "cambié esto, entrenante 5 min, métrica fue X, KEEP/DISCARD".
   - VT: requiere documented reasoning sobre POR QUÉ el cambio debe mejorar, QUÉ lecciones informaron el plan, y si la evidencia respalda la causalidad.

7. **Validador multigate (H1–H8)**: AutoResearch valida una sola cosa (¿corre sin crash?). VT valida: manifest integridad, scope contenido, tests sin regresión, artifact quality, requisitos, PII, UI accessibilidad.

8. **Secuenciación honesta**: No se rodean dependencias (BE-02) ni se hacen shortcuts destructivos. Cada bloqueo es explícito. AutoResearch asume todo es resolvible localmente.

---

## Criterios Tomados Directamente

- **I2 RETRIEVE antes de PLAN** (no está en AutoResearch)
- **I3 LEARN no se omite en silencio** (adapta: AutoResearch registra qué cambió, VT registra por qué cambió)
- **I8 No dependencias nuevas sin checkpoint** (adapta: AutoResearch confía en `pyproject.toml` estático; VT exige declaración explícita)
- **I9 Simplicidad**: "A 0.001 val_bpb improvement from deleting code? Definitely keep." → regla lexicográfica en §6, gates duros antes que métrica

---

## Conclusión

AutoResearch **es el ratchet de git**: commits que avanzan si mejoran. VT **agrega el ratchet de memoria**: lecciones que avanzan si se verifican y aplican entre tareas. Ambos son necesarios para L4. El harness de AutoResearch es `prepare.py` (que no se toca). El harness de VT es más amplio (definicion/, schemas, validador, golden set), y se congela en G1 para que el retrieval sea confiable.
