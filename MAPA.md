# MAPA — división de carpetas (`F:\Code\VT`)

Hogar del repositorio git y del workspace Cursor: **`F:\Code\VT`**.
El monorepo de código **no** se aplana: sigue en `vinculaterritorio-repo/` (L-004). Residual P-14: ¿`apps/` y `packages/` suben a esta raíz?

SaaS B2B multi-tenant. Estas carpetas separan documento congelado, spec vigente y código.

```
F:\Code\VT\
├── definicion/                 ← A1  CONGELADO (solo lectura)
├── data/                       ← A2  destilado F1 (incluye data/roles.md)
├── specs/                      ← A3  spec vigente (S-###)
├── gobernanza/                 ← A4  proceso + evidencia/ (actas supersedidas)
├── vinculaterritorio-repo/     ← B   código + ADR + DDL
├── CLAUDE.md · spec.md · MAPA.md · AGENTS.md
├── AUDITORIA_MULTIROL_2026-08-27.md  ← excepción L-013
├── STACK_TECNOLOGICO_SAAS.docx  ← arquitectura v1.3 (MER/MR)
├── STACK_TECNOLOGICO_SAAS.md    ← espejo legible por agentes
├── docs/stack-tecnologico/      ← script + figuras PNG
├── docs/iam/                    ← índice → data/roles.md
├── docs/api/                    ← Postman + pentest
├── docs/operaciones/            ← guía local
├── .claude/agents/             ← backend · bi · frontend · ui-ux
└── .cursor/                    ← MCP Claude Design, skill, /design
```

| Capa | Pregunta | Autoridad |
|---|---|---|
| A1 `definicion/` | ¿Qué congeló el freeze? | No se edita |
| A3 `specs/` | ¿Qué se construye ahora? | Manda ante conflicto, con conciliación |
| A2 `data/` | ¿Cómo es el dato? | Destilado; fórmulas PROPUESTA hasta P-03 |
| B código | ¿Qué corre? | `vinculaterritorio-repo/` |

Ante conflicto A3 vs A1: manda `specs/` con fila en `gobernanza/CONCILIACIONES.md`.

Detalle operativo: `gobernanza/PLAN_EJECUCION.md`. Arranque de agente: `gobernanza/PROMPT_NUBLE.md` (para qué) + `gobernanza/PROMPT_CONCILIO.md` (cómo).
