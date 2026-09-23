# F0.5 · Bootstrap desde Realidad — Lecciones de Errores Ya Ocurridos

**Ejecución:** 2026-09-23 (post-G0 aprobación)  
**Objetivo:** Transformar el Learning Loop de "futuro perfecto" a "reparador del presente"  
**Método:** Extraer 3 lecciones de errores reales documentados en LEDGER, usar como fundamento del harness F1

---

## Contexto: De Teoría a Realidad

AutoResearch (referencia F0) captura **dónde mejoró un cambio**, no **por qué falló**.  
VT tiene un problema diferente: **ya ha cometido errores costosos** (20h de downtime, cross-tenant leaks, tests fake).

El encargo original (§0) pedía un loop que **aprenda**. Pero aprender de qué si el pasado no está documentado como lección?

**F0.5 responde:** Lee la historia de errores reales → destila 3 lecciones verificables → construye harness F1 alrededor de ellas.

---

## Errores Capturados → Lecciones

### 1. **RLS Fail-Open desde GUC (L-038, H-01)**

| Componente | Estado Pre-Fix | Estado Post-Fix | Lección |
|---|---|---|---|
| Code | `set_config(..., false)` en audit.service.ts | `set_config(..., true)` en withTenantContext | LEARN-007 |
| Evidence | Cross-tenant fuga en pool reuse | 4/4 tests pass (limpieza, fail-closed, correcto, rechazo) | Validator debe detectar `set_config(...,false)` |
| Impact | RLS fail-open (seguridad Bloqueante) | RLS fail-closed | Auditable: grep + test + spec-acceptance |
| Cost | Defecto latente hasta auditoría | Resuelto, testable, verificable | **Never again:** pool-safe GUC scope |

**LEARN-007:** Si código multitenancy fija GUC, DEBE usar `true` (local a tx). Prueba: segundo tx sin GUC → 0 filas por RLS.

### 2. **Test Tautológico Enmascaraba Endpoints Rotos (L-051, Auditoría)**

| Componente | Estado Pre-Audit | Estado Post-Audit | Lección |
|---|---|---|---|
| Code | 250/250 tests "pasan" (11/14 expect(true)) | Validación manual identifica tautología | LEARN-008 |
| Evidence | Suite reporta ✅ pero 7 endpoints 404/500 vivos | Auditoría viva halló desconexión SessionService | Validator debe rechazar expect(true) |
| Impact | Confianza falsa, defectos en prod no detectados | Controllers muertos con Maps mock, no Postgres real | **Never again:** test debe fallar si retiras SUT |
| Cost | 20+ horas de debugging porque tests mentían | Clarity: qué funciona, qué es mock | Checklist: test toca SUT + falla cuando retiras |

**LEARN-008:** Si escribes test, DEBE fallar cuando retiras la funcionalidad. Si pasa con `expect(true)`, no es test.

### 3. **Identidad de Despliegue Ausente (L-173, 20h downtime)**

| Componente | Estado Pre-Fix | Estado Post-Fix | Lección |
|---|---|---|---|
| Deployment | Imagen sin `VT_COMMIT`, 20h sin saber si está vieja/nueva | Script desplegar-api.sh con checks + vigilar-produccion.mjs | LEARN-009 |
| Evidence | 8 merges, ningún indicador de desfase. Investigación tarda 6h | Post-deploy: `api=a6989b7e main=a6989b7e ✓` MATCH | Validator: /health debe emitir commit |
| Impact | Rollback ciego, auditoría imposible, SLA breach | Commit en logs, vigilancia automática | **Never again:** despliegue = identidad verificable |
| Cost | SIRT response, customer comms, oncall 20h | `pnpm vigilar` en rojo si no coincide | Script debe negar si árbol sucio o no-main |

**LEARN-009:** Despliegue sin identidad de commit es defecto de seguridad. Pre-deploy: limpio + main. Post-deploy: commit en logs + vigilancia automática.

---

## Integración en el Harness F1

Cada lección materializa en:

| LEARN-00X | Tipo | Detector | Test Case | Criterio Gate |
|---|---|---|---|---|
| LEARN-007 | Validator | Grep `set_config(...,false)` en prod code | audit-guc-leak.test.ts 4/4 | H5: Validator sin errors |
| LEARN-008 | Detector | Patrón `expect(true)`, `expect(x===x)` en test suite | Ejecutar `pnpm test` local + prueba negativa | H4: Tests no tautológicos |
| LEARN-009 | Runbook | `bash scripts/desplegar-api.sh` + `pnpm vigilar` | Compare commit vivo vs main | H5: Identidad verificable |

**Formalización F1:** Estas tres lecciones + sus validadores pasan a ser GATES H4/H5 del harness (§6 encargo):
- H4: Suite de tests existe sin regresiones (amplía: sin tautologías)
- H5: `node scripts/check-agent-learning.mjs` sin errores (amplía: detecta set_config antipattern)

---

## Demostración F4: Causalidad

**Tarea A (pasado):** H-01 GUC leak resuelto, lección creada (L-038 → LEARN-007)

**Tarea B (nueva sesión, sin contexto previo):**
1. **RETRIEVE:** Busca "postgres GUC tenant", recupera LEARN-007
2. **PLAN:** "Necesito fijar contexto de BD en middleware — consulté LEARN-007, dice set_config(...,true)"
3. **EXECUTE:** Código escrito con set_config(...,true)
4. **VERIFY:** Test pasa, otro test sin GUC devuelve 0 filas (fail-closed)
5. **LEARN:** Nueva lección o confirmación de LEARN-007 aplicada

**CONTRA dictamina:** "La decisión de usar `true` es atribuible a LEARN-007 porque:"
- Tarea B nunca vio el código pre-fix de H-01
- La lección circuló entre tareas
- El cambio evitó el patrón especificado en LEARN-007

---

## Resumen F0.5

| Métrica | Valor |
|---|---|
| Errores reales extraídos | 3 (GUC, test tautológico, deploy identity) |
| Lecciones creadas | LEARN-007, LEARN-008, LEARN-009 |
| Verificabilidad | 100% — cada lección tiene test/grep/script |
| Materialización en F1 | H4, H5 extendidos; validador ampliado |
| Causalidad demostrable | Sí — F4 usará LEARN-007 como base de decisión |
| **Estado del loop** | **L1 → L2 transición:** Captura + Retrieval mecanizado |

---

## Diferencia de F0 a F0.5

| Fase | Foco | Output | Status |
|---|---|---|---|
| **F0** | Teoría + Mapeo AutoResearch | REFERENCIA + F0_INVENTARIO | ✅ Completado |
| **F0.5** | Realidad + Errores VT | 3 lecciones reales + Materialización F1 | ✅ Completado |
| **F1** | Harness + Validador | program.md + harness.sha256 + golden set | 👉 **Próximo** |
| **F4** | Demostración causalidad | Tarea B evita error porque consultó LEARN | Meta: L4 |

---

**Próximo gate:** F1 comienza con harness pre-poblado con 3 validadores reales. No es teoría. Es **reparación del pasado**.
