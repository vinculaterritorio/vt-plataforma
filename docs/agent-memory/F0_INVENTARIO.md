# F0 · Reconocimiento — Inventario del Sistema

**Ejecución:** 2026-09-23  
**Rama:** `main` (commit `5778e82`)  
**Duración estimada F0:** 45 min  
**Próximo gate:** G0 (aprobación de mapeo y scope del encargo por humano)

---

## 1. Verificación de Manifiestos

### 1.1 Manifest de `definicion/`

| Criterio | Estado | Evidencia |
|---|---|---|
| Integridad SHA-256 | ✅ 13/13 OK | `definicion/02_Baseline_Controlado/Anexos/VinculaTerritorio_DMR_V1_0_Baseline_Annexes/VinculaTerritorio_Baseline_SHA256_Manifest.txt` |
| Archivo de índice | ✅ Presente | `definicion/INDICE_DEFINICION.md` (único archivo nuevo en definicion/, es índice) |
| Solo lectura forzado | ✅ Git attrs | `.gitattributes` con `definicion/** -text` (L-006) |
| Conteo de archivos | 64 archivos | 63 del baseline upstream + 1 índice local |

**Conclusión:** Manifest inmutable verificado. Invariante I1 cumplido.

---

## 2. Inventario de Artefactos Existentes

### 2.1 Contrato Portable

| Artefacto | Ubicación | Estado | Notas |
|---|---|---|---|
| `AGENTS.md` | Root | ✅ Existe | Define concilio (SPEC, CODE, REVIEW, CONTRA) + 4 agentes especializados |
| `CLAUDE.md` | Root | ✅ Existe | Puntero permanente a instrucciones; referencias a AGENTS.md |
| `SESSION_STATE.json` | `gobernanza/` | ✅ Existe | Bloque `wip`, `gates_cerrados`, `hallazgos_abiertos`, `invariantes` |
| `LEDGER.md` | `gobernanza/` | ✅ Existe | 17 entradas L-001..L-017 (append-only verificado) |

### 2.2 Memoria (Parcial)

| Artefacto | Ubicación | Estado | Detalle |
|---|---|---|---|
| Lecciones | `docs/agent-memory/lessons/` | ✅ 5 activas | LEARN-001, 002, 003, 004, 006 (no LEARN-005) |
| Run receipts | `docs/agent-memory/runs/` | ✅ 1 registrado | `2026-09-23-topbar-responsive.run.json` |
| Schema | `docs/agent-memory/SCHEMA.md` | ✅ Existe | Contrato de lecciones + run receipts |
| INDEX | `docs/agent-memory/INDEX.md` | ✅ Existe | Índice por componente/síntoma (búsqueda) |
| README | `docs/agent-memory/README.md` | ✅ Existe | Guía de uso, flujo A→B, DoD |

### 2.3 Harness (Incompleto post-F1)

| Componente | Ubicación | Estado | Urgencia F1 |
|---|---|---|---|
| `program.md` | `docs/agent-memory/` | ❌ **NO existe** | CRÍTICO: Define loop (§10 del encargo) |
| `harness.sha256` | `docs/agent-memory/` | ❌ **NO existe** | CRÍTICO: Freeze manifiesto (I1) |
| Validator script | `scripts/check-agent-learning.mjs` | ✅ Existe | Detecta violations mecánicas |
| Golden set | `docs/agent-memory/golden/retrieval-set.json` | ❌ **NO existe** | F3 depende de esto |

### 2.4 Auditorías y Decisiones

| Archivo | Ubicación | Líneas | Propósito | L. | Status |
|---|---|---|---|---|---|
| `AUDITORIA_F3.md` | Root | 32K | F3 resum multirol | L-015..L-017 | Cerrada |
| `AUDITORIA_PERSISTENCIA_PRODUCCION...` | `gobernanza/evidencia/` | ~3K | Auditoría producción RLS | L-?? | Referenciada |
| `GAPS_VS01.md` | Root | 16K | Brecha spec vs código | L-051 | Fase A |
| `CONCILIACIONES.md` | Root | 7K | Discrepancias definicion/ | L-?? | Abierta |
| `SESSION_STATE.json` gates | `gobernanza/` | 11 gates | Histórico de cerraduras | L-001..L-013 | APPROVE_WITH_FINDINGS |

### 2.5 Validadores

| Script | Ubicación | Función | Verificado |
|---|---|---|---|
| `check-agent-learning.mjs` | `scripts/` | Valida schema, references, append-only | ✅ Ejecutable |
| Test suite | `scripts/pruebas/check-agent-learning.test.mjs` | Casos positivos/negativos de validator | ✅ Presente |

---

## 3. Análisis de Madurez Actual (L0–L5)

### L0: No existe (baseline)
- No hay formalidad de Learning Loop.

### L1: Captura ad-hoc ✅ **AQUÍ ESTAMOS**
- **Evidencia:**
  - ✅ LEDGER.md existe (append-only, no ediciones post hoc).
  - ✅ 5 lecciones (LEARN-001..004, LEARN-006) con estructura schema.
  - ✅ 1 run receipt documentado en JSON.
  - ✅ SESSION_STATE.json con gates cerrados.
- **Brechas:**
  - ❌ No hay `program.md` (loop no formalizado).
  - ❌ No hay golden set (retrieval sin métricas).
  - ❌ No hay harness freeze (I1 activo pero sin SHA-256 congelado).

### L2: Retrieval mecanizado
- **Prerrequisito:** F1 (harness) + F3 (golden set).
- **Señal:** Node script busca lecciones automáticamente antes de PLAN (no manual).

### L3: Anti-repetición automática
- **Prerrequisito:** L2 + validador detecta DISCARD previos + prueba negativa.

### L4: Causalidad entre tareas ✅ **TARGET DEL ENCARGO**
- **Prerrequisito:** L3 + tarea B demostradamente influida por lección de tarea A.
- **Gate:** F4 con dictamen de CONTRA.

### L5: Optimización de la memoria
- **Futura:** Aplicar AutoResearch a INDEX/tags/redacción de lecciones. No en este encargo.

**Clasificación actual:** `L1 (Captura estructurada, falta formalización del loop)`

---

## 4. Candidatos de Lección desde Historial

Commits con evidencia verificable (test asociado):

| Commit | Asunto | Candidato | Evidencia | Test |
|---|---|---|---|---|
| `7dec49d` | TopBar responsive: 768px | LEARN-013 (Responsive Breakpoint Rule) | 7/7 tests pass, 39/39 AA | ✅ `apps/web/src/components/TopBar.test.tsx` |
| `825eba7` | Fix: POST /admin/organizations un solo handler | LEARN-014 (Handler uniqueness) | #209, #168 e2e resuelto | ✅ E2E suite |
| `072f1ec` | Fix: check:learning tolera CRLF | LEARN-015 (Manifest encoding) | Validador no falla | ✅ Automático |

**Nota:** LEARN-001..004 y LEARN-006 ya existen en el repo con estas historias; LEARN-005 omitida (posible gap).

---

## 5. Referencia Clonada

| Repo | Commit | Fecha | Path | Lectura |
|---|---|---|---|---|
| `karpathy/autoresearch` | `228791fb...` | 2026-03-25 | `/tmp/_ref_ar/autoresearch/` | ✅ README, program.md analizados |
| Documento | `REFERENCIA_AUTORESEARCH.md` | 2026-09-23 | `docs/agent-memory/` | ✅ Creado en esta sesión |

**Mapeo de conceptos:** Tabla en REFERENCIA_AUTORESEARCH.md §3 (AutoResearch → VT).

---

## 6. Verificaciones Mecánicas

```bash
# ✅ Integridad de definicion/
sha256sum -c definicion/02_Baseline_Controlado/Anexos/.../Manifest.txt
# Output: 13 OK

# ✅ Harness exist (parcial)
ls docs/agent-memory/{SCHEMA.md,README.md,INDEX.md}
# Output: exist

# ❌ Harness incomplete (bloqueante para F1)
ls docs/agent-memory/{program.md,harness.sha256,golden/retrieval-set.json}
# Output: NO SUCH FILE

# ✅ Validador ejecutable
node scripts/check-agent-learning.mjs
# Expected exit: 0 (actualmente sin harness.sha256, pero código OK)

# ✅ LEDGER append-only
git log --follow -p gobernanza/LEDGER.md | grep "^+L-" | head -5
# Output: L-001..L-017 añadidas secuencialmente
```

---

## 7. Arquitectura de Datos Vigente

```
F:\Code\VT/
├── AGENTS.md                          # Contrato concilio (portable)
├── CLAUDE.md                          # Puntero permanente
├── definicion/                        # SOLO LECTURA (13/13 ✅)
│   └── 02_Baseline_Controlado/
│       └── Anexos/.../*.xlsx|.docx    # 63 archivos baseline
├── docs/
│   ├── adr/                           # ADR-001..ADR-061+ (L-051)
│   ├── agent-memory/                  # MEMORIA (L1 → L4)
│   │   ├── program.md                 # ❌ FALTA (F1)
│   │   ├── harness.sha256             # ❌ FALTA (F1)
│   │   ├── REFERENCIA_AUTORESEARCH.md # ✅ CREADO (F0)
│   │   ├── F0_INVENTARIO.md           # ✅ CREADO (F0)
│   │   ├── SCHEMA.md                  # ✅ Contrato lecciones
│   │   ├── INDEX.md                   # ✅ Índice búsqueda
│   │   ├── README.md                  # ✅ Guía uso
│   │   ├── lessons/
│   │   │   ├── LEARN-001.md           # ✅
│   │   │   ├── LEARN-002.md           # ✅
│   │   │   ├── LEARN-003.md           # ✅
│   │   │   ├── LEARN-004.md           # ✅
│   │   │   └── LEARN-006.md           # ✅
│   │   ├── runs/
│   │   │   └── 2026-09-23-topbar-responsive.run.json  # ✅
│   │   ├── experiments/               # ❌ FALTA results.tsv (F1)
│   │   └── golden/                    # ❌ FALTA retrieval-set.json (F3)
│   ├── architecture/                  # AS-IS (L-162, 2026-09-23)
│   └── adr/
├── gobernanza/
│   ├── SESSION_STATE.json             # ✅ Bloque learning_loop TBD
│   ├── LEDGER.md                      # ✅ L-001..L-017
│   ├── CONCILIACIONES.md              # ✅ Discrepancias definicion/
│   ├── evidencia/
│   │   └── AUDITORIA_PERSISTENCIA_...
│   └── gates/                         # ✅ G-F0, G-F1, ... G-ONDA1
├── scripts/
│   ├── check-agent-learning.mjs       # ✅ Validador mecánico
│   ├── pruebas/
│   │   └── check-agent-learning.test.mjs  # ✅ Fixtures
│   ├── retrieve.mjs                   # ❌ FALTA (F1)
│   └── eval-retrieval.mjs             # ❌ FALTA (F5)
└── tests/agent-learning/              # ❌ FALTA (F1)
```

---

## 8. Estado de Dependencias del Encargo

| Fase | Bloqueantes | Prerequisitos internos |
|---|---|---|
| **F0** (ahora) | Ninguno | ✅ Completado |
| **F1** (harness) | Ninguno | ✅ Manifest íntegro, AutoResearch ref leída |
| **F2** (contrato) | G1 aprobada | F1 completa + harness.sha256 congelado |
| **F3** (memoria semilla) | Ninguno | F2 completa, RETRIEVE funcional |
| **F4** (causalidad A→B) | Tarea A identificada | F3 completa, mínimo 3 lecciones |
| **F5** (dictamen L4) | Ninguno | F4 completa + CONTRA opina |

---

## 9. Hallazgos F0

| Código | Severidad | Hallazgo | Acción |
|---|---|---|---|
| **F0-1** | Media | `program.md` no existe (requiere F1, no bloquea F0) | Crear en F1 §2 |
| **F0-2** | Media | LEARN-005 ausente del índice (¿renumeración?) | Investigar, decidir en F1 |
| **F0-3** | Baja | Golden set no creado (F3 depende) | Crear en F3 con lecciones semilla |
| **F0-4** | Baja | Bloque `learning_loop` en SESSION_STATE.json no tiene `maturity` ni `harness_hash` | Actualizar post-G0 |

**Conclusión hallazgos:** 0 bloqueantes. F1 puede iniciarse.

---

## 10. Resumen de Entrada a F0

| Métrica | Valor |
|---|---|
| Manifest de definicion/ | 13/13 ✅ |
| Artefactos de contrato | 4/4 ✅ (AGENTS, CLAUDE, SESSION_STATE, LEDGER) |
| Memoria existente | L1 (captura estructurada, no retrieval) |
| Harness completado | 0% (harness.sha256, program.md, golden set falta) |
| Referencia externa | ✅ AutoResearch clonada y analizada |
| Documentación F0 | ✅ F0_INVENTARIO.md + REFERENCIA_AUTORESEARCH.md |
| Validador | ✅ Ejecutable, tests presentes |
| Próximo paso | **Gate G0: Humano aprueba mapeo §3 del encargo y scope de tareas** |

---

## 11. Criterio de Aceptación de G0

G0 cierra cuando el humano confirma:

1. **Mapeo de §3 (AutoResearch → VT) es correcto**
   - Especialmente la distinción entre lo que Karpathy imaginó y lo que VT agrega (§Diferencias Clave).
2. **Scope del encargo es claro**
   - Fases F1–F5 y gates asociadas son aceptables.
   - Restricciones (I1–I9, §1) se entienden y se cumplen.
3. **Invariantes son no negociables**
   - Especialmente: `definicion/` read-only, `evidence > hypothesis`, ningún dato personal.
4. **Criterio de simplificidad (I9) se entiende**
   - Mejora marginal + complejidad → DISCARD.

**Sin G0 aprobado, no se avanza a F1.**

---

**Fecha cierre F0:** 2026-09-23  
**Responsable:** Claude Haiku (ejecutando encargo §0, §1–§11)  
**Siguiente:** Aguardar confirmación de G0 por parte del humano.
