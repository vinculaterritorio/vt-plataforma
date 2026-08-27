# Acta Gate G-F2 — Especificación VS-01

**Fecha:** 2026-08-27 · **Veredicto:** `APPROVE_WITH_FINDINGS`
**Concilio:** núcleo + UX, SEC-ARCH, REQ-LEAD, ARQ.

| Criterio (PROMPT_ARRANQUE §F2) | Resultado |
|---|---|
| Cobertura VS-01 completa | ✅ S-001..S-009 cubren el recorrido del Paquete §I; tasks.md mapea 10/10 US, 26/26 ES, 15/15 TST del backlog existente (no se re-inventó) |
| Cero S-### sin criterio verificable | ✅ 9/9 con "Criterio (reemplazo)" concreto |
| Cero ID VT-* inexistente | ✅ 64 IDs únicos en specs/, 0 Requirement IDs fuera de ANX-01 (verificación mecánica) |
| OpenAPI valida | ✅ `swagger-cli validate` → "is valid" (tras 2 fixes de YAML flow-scalar) |
| Deudas del audit dispuestas | ✅ tabla en spec.md: X-01 retiro propuesto (P-05), UI-03/UI-09 [VACÍO] con dueño, UI-01/02/04/05/06 resueltas en diseño, ADR-061..067 creados |

## Objeciones de CONTRA (textuales)
1. "S-005 propone retirar la opción de Secretaría Técnica: eso es contestar P-05, que es humana." — **Acogida:** queda como propuesta por defecto explícitamente pendiente de P-05; la UI no se construye con la opción hasta esa decisión.
2. "Tres ADR obligatorios son stubs BLOQUEADO_POR_DECISION; declarar 'los 6 ADR listos' sería falso." — **Acogida:** el acta lo dice: 4 propuestos con contenido, 3 bloqueados por decisión humana (P-04, P-11, P-06/P-14). El código que dependa de ellos no arranca.
3. "El OpenAPI añade /apply-suggestion, que no está literalmente en el Paquete." — **Revisada y rechazada con registro:** es la materialización de las acciones aplicar/editar/descartar de WF-06 (Paquete §III.5) y del hallazgo UI-06; origen citado.

## Findings
F2-1: ADR-065/066/067 bloqueados (P-11, P-04, P-06/P-14). F2-2: decisiones de alcance UI-03/UI-09/X-01 pendientes (P-05). F2-3: validación OpenAPI aún no está en CI (depende de P-12/P-11).

**Consecuencia:** F2 cerrada; construcción abre por CODE-01 (plan.md), que no depende de ningún bloqueo externo.
