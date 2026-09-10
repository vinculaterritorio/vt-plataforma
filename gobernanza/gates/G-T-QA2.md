# Gate G-T-QA2 — Suite de aceptación por spec (orden del dueño)

**Fecha:** 2026-09-01 · **Veredicto: APPROVE_WITH_FINDINGS** · BoundedLoop 2/3 (corte por error de proveedor + reanudación con contexto intacto; coordinación en vivo con R-1b).

**Entrega:** `apps/api/src/spec-acceptance.test.ts` — 29 tests, cada caso cita `S-###/VT-*` en su nombre; Nest efímera + fetch + SELECT PG (P-21 intacta). **Corrida final: 71 passed | 6 skipped (77), TODOS verdes** (antes de T-QA2: 38). tsc 0 · boundaries 5 módulos sin cruces · BD del dueño intacta (limpieza por ids exactos con set_config — R2-F1; audit_event propios quedan por append-only).

**Lo decisivo:** el destil C-14 dejó de ser deuda invisible: «gestor_institucional POST /needs → 403 + 0 filas en PG» corre como **test normal en verde** (R-1b en vigor) junto al 201 de Rodrigo — citando C1 Brief L35/Q-E1. Cobertura por spec: S-001 (3), S-003 (3, incl. ContextSwitched probado en PG y recálculo de permisos), S-004 (3, aislamiento por IDs del seed), S-005 (4), S-006 (3, IA derivada + 503 + original_text byte a byte), S-007 (3, transaccional + 409), S-008 (3, anti-PII por regex sobre detail), S-009 (4, 404 indistinguible byte a byte), R-2 (2). **Único `it.fails` restante: S-002 provisioning — el módulo «sesión real» en vuelo lo pone verde.**

**CONTRA implícito ejercido por diseño adversarial** (org atacante en body, uuid fantasma vs ajeno comparados byte a byte, regex anti-PII, `status=colombiana`) **y por el ciclo QA2-03**: la suite detectó en vivo 3 estados intermedios rotos de R-1b (duplicado en guard, tests obsoletos, 500 en callback) que forzaron corrección antes del verde — un gate sin fricción habría sido inválido.

**Abiertos:** QA2-01 (callback fallido responde strings crudos en inglés sin envelope — fix vía filtro global, no viola criterio S-001) → módulo sesión-real/T-05 · QA2-02 (suite web bloqueada por config existente + árbol en uso — aceptación cubierta por contrato HTTP+PG).
