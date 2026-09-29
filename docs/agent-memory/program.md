# program.md — Agent Learning Loop en VinculaTerritorio

**Versión:** 1.0 (2026-09-23, post-F0/F0.5 bootstrap)  
**Basado en:** karpathy/autoresearch (commit 228791fb) + adaptaciones VT (REFERENCIA_AUTORESEARCH.md)  
**Alcance:** Experimentación autónoma dentro de `alloop/<task_id>` branch; ciclo OBSERVE→LEARN

---

## 1. Setup de Tarea (Manual)

Antes de que el agente inicie, el humano o el orquestador:

1. **Elige tarea real del backlog** (VT-ID o issue GitHub conocido)
2. **Define scope explícito:**
   - `scope.allowed_paths`: directorios/archivos que el agente puede modificar (ej. `apps/web/src/components/TopBar*`, no tocar `definicion/`)
   - `scope.vt_ids`: requisitos tocados por la tarea (ej. `[S-004, S-005]`)
3. **Verifica manifest:** `definicion/` SHA-256 íntegro (L-001 baseline), `harness.sha256` íntegro (L-100)
4. **Confirma y da luz verde.** El agente procede desde OBSERVE (no planifica antes).

---

## 2. Ciclo Autónomo: OBSERVE → LEARN

```
 1. OBSERVE        git status · rama · manifests (definicion/ + harness) · SESSION_STATE
                   Ejecutar: node scripts/check-agent-learning.mjs (sin errores = GO)

 2. NAIVE          Escribir naive_approach (1–3 líneas; NO se ejecuta)
                   Qué haría sin consultar lecciones previas

 3. RETRIEVE       pnpm memoria buscar "<síntoma, error, archivo, #issue, concepto>"
                   Estado: RECUERDO → aplicar o descartar con motivo · NO_ENCUENTRO → reformular
                   y git log --all -S · NO_RECUERDO → esta memoria no lo sabe (sólo ella)
                   Registrar: qué consultas, estado, qué se recuperó, cómo influyó decisiones
                   (retrieve.mjs sigue funcionando como adaptador)

 4. BASELINE       Medir el estado actual: commit, validation_cmd, métrica primaria
                   Ejemplo: "5/7 tests pass; TopBar breakpoint es 1023px"

 5. HYPOTHESIZE    Enunciado + falsación
                   "Si cambio breakpoint a 768px, tests pasan. Si revert, fallan."

 6. PLAN           Cambio mínimo · evidencia esperada · rollback · anti-repetición
                   Revisar results.tsv: ¿ya se intentó esto?

 7. EXECUTE        git switch -c alloop/<task_id>
                   Cambios SOLO dentro de scope.allowed_paths
                   git commit -m "exp(<task_id>#n): <descripción>"

 8. VERIFY         Gates H1–H8 (§3 del encargo):
                   H1: manifest definicion/ íntegro
                   H2: harness.sha256 íntegro
                   H3: diff ⊆ scope.allowed_paths
                   H4: suite de tests sin regresiones
                   H5: check-agent-learning.mjs sin errores
                   H6: VT-IDs presentes y válidos
                   H7: sin datos personales
                   H8: (if toca UI) WCAG 2.2 AA + operabilidad teclado
                   Métrica primaria: ¿mejoró?

 9. VERDICT        Regla §6 encargo (lexicográfico):
                   Gates duros primero (H1–H8)
                   Luego métrica
                   Luego prueba negativa
                   Resultado: KEEP | DISCARD | CRASH | PARTIAL | INCONCLUSIVE

10. REFLECT        Causa raíz, límites, qué aprendimos

11. LEARN          Lección nueva o exclusión justificada
                   Si Alta/Bloqueante: debe materializarse en test/validator/schema/gate

12. PERSIST        run receipt · results.tsv · INDEX.tsv · línea LEDGER
                   node scripts/check-agent-learning.mjs (debe pasar)
                   git commit -m "run(<task_id>): <VERDICT> [RUN-...]"

13. CONTINUE       KEEP + criterios verificados → checkpoint humano para merge
                   BoundedLoop agotado sin KEEP → task_state PARTIAL, parada

                   SIN PAUSE ENTRE INTENTOS (autonomía)
```

---

## 3. Antipatrones (No Hacer)

### Set_config(..., false) — LEARN-007 Violation
```
❌ NO:
  set_config('vt_current_org', orgId, false)  ← local a sesión TCP, reutilización de pool fuga tenant
  
✅ SÍ:
  set_config('vt_current_org', orgId, true)   ← local a transacción, seguro en pool
```
**Detección:** Grep `set_config.*false` en archivos prod (no tests). Falla H5.

### expect(true) — LEARN-008 Violation
```
❌ NO:
  it('can create org', () => { expect(true).toBe(true) })  ← predicado tautológico
  it('POST /needs', async () => { expect(await fetch(...)).toBeTruthy() })  ← sin assertion real
  
✅ SÍ:
  it('can create org', async () => {
    const res = await POST('/admin/organizations', { name: 'Test' })
    expect(res.status).toBe(201)
    expect(res.body.id).toBeDefined()
    // Prueba negativa:
  })
  it('test fails if org exists', async () => {
    await POST(...)  // Crea
    const res = await POST(...)  // Intenta crear de nuevo
    expect(res.status).toBe(409)  // Debe fallar
  })
```
**Detección:** `expect(true)`, `expect(false)`, `expect(x === x)` sin variable. Test debe fallar al retirar SUT. Falla H4.

### Deploy sin Identidad — LEARN-009 Violation
```
❌ NO:
  Desplegar imagen sin VT_COMMIT
  /health 200 pero no sé qué commit corre
  Rollback manual sin punto de retorno
  
✅ SÍ:
  bash scripts/desplegar-api.sh
    ↓ Niégate si árbol sucio o no-main
    ↓ Imprime punto de retorno
    ↓ Fija VT_COMMIT como env var
  pnpm vigilar
    ↓ Compara api commit vs main
    ↓ Falla roja si no coinciden
```
**Detección:** Script desplegar-api.sh debe ejecutarse, vigilar-produccion.mjs debe pasar. Falla H5.

---

## 4. Condiciones de Parada

El ciclo se detiene si:
- **Bloqueante detectado:** Manifest roto, scope violado, datos personales, etc.
- **BoundedLoop agotado:** 3 intentos sin KEEP → `task_state = PARTIAL | BLOCKED`
- **Checkpoint pendiente:** KEEP pero usuario debe aprobar merge/despliegue
- **Dependencia externa:** BE-02 sin resolver, decisión humana (P-##), etc.

---

## 5. Scope de Autonomía

| Acción | Autónomo | Checkpoint |
|---|---|---|
| Leer, buscar, analizar logs | ✅ | — |
| Ejecutar tests, lint, SAST locales | ✅ | — |
| Crear/modificar tests dentro de scope | ✅ | — |
| Recuperar lecciones, escribir recibos | ✅ | — |
| Experimentos + `git reset --hard` en `alloop/*` | ✅ | — |
| Cambiar harness (definicion/, schemas, validador) | ❌ | Humano solo |
| Merge a rama base | ❌ | Humano solo |
| Tocar migraciones / esquema BD (BE-02) | ❌ | BE-02 bloqueante |
| Push a remoto | ❌ | Humano solo |
| Secretos / credenciales | ❌ | Humano solo |
| Reinstalar dependencias | ❌ | Humano solo |

---

## 6. Verdicts y Task States

### Verdict (por experimento)
- **KEEP:** Gates H1–H8 OK, métrica mejora o igual, prueba negativa OK.
- **DISCARD:** Métrica empeora, o gates fallan (excepto crash).
- **CRASH:** Run no completó (OOM, timeout, bug sin arreglo rápido).
- **PARTIAL:** Algunos gates OK, otros no; requiere investigación.
- **INCONCLUSIVE:** Resultados ruidosos; rerun autorizado una sola vez.

### Task State (estado de la tarea)
- **VERIFIED_DONE:** Commit existe, PR fusionado, criterios reejecutados en sesión.
- **PARTIAL:** Algunos criterios OK, otros TBD.
- **BLOCKED:** Depende de decisión humana o artefacto externo.
- **CANCELLED:** Desestimada.
- **SUPERSEDED:** Reemplazada por otra tarea.

---

## 7. Métrica Primaria y Prueba Negativa

**Métrica primaria:** Define-se en baseline (ej. "tests 5/7 → 7/7"). Debe:
- Medirse con el mismo comando antes y después
- No cambiar entre intentos (si cambia, verdicto INCONCLUSIVE)
- Ser menor o mayor (dirección clara)

**Prueba negativa:** Restaurar defecto, verificar que métrica falla.
```
Ejemplo: cambio if (orgId) en guard
  Métrica: tests 5/7 → 7/7 PASS
  Prueba negativa: revert if (orgId) → tests fallan 5/7
  ✓ Métrica respalda cambio
```

---

## 8. Criterio de Simplicidad (I9)

Cuando dos cambios logran la misma métrica:
- Preferir el más simple (menos código, menos dependencias)
- Mejora marginal + complejidad desproporcionada → DISCARD
- Mismo resultado + simplificación → KEEP siempre
- Deleting code for same performance → siempre KEEP

---

## 9. Arriba de Sesión (5 Líneas)

```
Lee AGENTS.md y docs/agent-memory/program.md.
Verifica manifests (definicion/ + harness) y ejecuta node scripts/check-agent-learning.mjs.
Lee bloque learning_loop de SESSION_STATE.json y últimas 5 líneas de LEDGER.md.
Tarea: <task_id> · VT-IDs: <...> · scope: <rutas permitidas>.
Ejecuta ciclo desde OBSERVE; no planifiques antes de RETRIEVE.
```

---

## 10. Próxima Sesión (Protocolo de Entrada)

Clonar proyecto → Descubre memory vía `docs/agent-memory/README.md` → Ejecuta RETRIEVE automáticamente → Plan basado en lecciones → EXECUTE

No hay "arranque manual" ni "ignorar lecciones previas". RETRIEVE es obligatorio en §3.

---

**Manutención:** This file is edited by humans, never by agents. Agentes consultan, documentan decisiones, proponen cambios. Changes to this file = checkpoint humano (G1 gate).
