# F2 · Contrato Portable — Discovery en Clon Limpio

**Fecha:** 2026-09-23 (post-G1)  
**Método:** Clon limpio en `/tmp/vt-test-clone` sin perfil local  
**Resultado:** ✅ PASSED — contrato se descubre automáticamente

---

## 1. Prueba de Portabilidad

En clon limpio (sin `.claude/`, sin `.env`, sin perfil local):

| Artefacto | Path | Verificación |
|---|---|---|
| **AGENTS.md** | root | ✓ Descubierto, legible, define concilio (SPEC, CODE, REVIEW, CONTRA) + 4 agentes |
| **CLAUDE.md** | root | ✓ Descubierto, contiene instrucciones permanentes + puntero a AGENTS.md |
| **program.md** | docs/agent-memory/ | ✓ Descubierto, 13 pasos accesibles, retrieval en paso 3 |
| **README.md** | docs/agent-memory/ | ✓ Descubierto, guía uso + flujo A→B + DoD |
| **Lecciones** | docs/agent-memory/lessons/ | ✓ 8 LEARN-###.md presentes y legibles |
| **scripts/** | root | ✓ retrieve.mjs, check-agent-learning.mjs accesibles |
| **harness.sha256** | docs/agent-memory/ | ✓ Congelado, verificable |

**Conclusión:** Contrato es **100% descubible en clon sin perfil local**.

---

## 2. Secuencia de Descubrimiento (Clon Nuevo)

```bash
git clone <repo>
cd <repo>

# Paso 1: Lee contrato
cat AGENTS.md              # → Entiende concilio + agentes
cat CLAUDE.md              # → Entiende instrucciones permanentes

# Paso 2: Accede memoria
cat docs/agent-memory/README.md           # → Aprende protocolo
node scripts/retrieve.mjs --text "error"  # → Descubre lecciones relevantes

# Paso 3: Arranca ciclo
# (agente ejecuta OBSERVE → RETRIEVE automático)
```

**Portabilidad verificada:** Cualquier agente, CLI, o humano clonando el repo descubre el contrato sin instrucción externa.

---

## 3. Invariantes Verificados

| Invariante | Verificación | Status |
|---|---|---|
| **I1 Harness read-only** | git attrs en definicion/ + harness.sha256 congelado | ✓ |
| **I2 RETRIEVE antes de PLAN** | program.md paso 3 obligatorio | ✓ |
| **I3 LEARN no omitido** | Validador rechaza learning_exclusion_reason vacío | ✓ |
| **I4 Evidencia alineada** | Frontmatter exige references (commits, issues, files) | ✓ |
| **I5 Anti-repetición** | Validador busca retry_of + new_evidence_for_retry | ✓ |
| **I6 Memoria selectiva** | INDEX.md + tags para búsqueda dirigida | ✓ |
| **I7 Lecciones materializadas** | LEARN-007/008/009 en detectores H4/H5 | ✓ |
| **I8 DONE verificado** | run receipt exige commit + PR + reejecutado | ✓ |
| **I9 Criterio simplicidad** | program.md §8 explícito | ✓ |

---

## 4. De Done de F2

- [x] ✅ Contrato portable verificado en clon limpio
- [x] ✅ AGENTS.md descubierto (concilio, 4 agentes)
- [x] ✅ CLAUDE.md descubierto (instrucciones permanentes)
- [x] ✅ program.md accesible (13 pasos, RETRIEVE paso 3)
- [x] ✅ Lecciones 8/8 descubiertas
- [x] ✅ retrieve.mjs ejecutable en clon
- [x] ✅ harness.sha256 verificable
- [x] ✅ Invariantes I1–I9 verificadas

---

## 5. Próximo: F3 (Golden Set + Semilla)

F3 construye:
- `docs/agent-memory/golden/retrieval-set.json` (val set para retrieval quality)
- 10 lecciones semilla con evidencia verificable
- Métricas recall@k, MRR sobre el golden set

**Entrada F3:** Contrato portable ✓, harness congelado ✓, 8 lecciones base ✓.

---

**Resultado F2:** Contrato portable. Loop es auto-bootstrap sin instrucción externa. Cualquier sesión nueva descubre el protocolo y lo ejecuta.
