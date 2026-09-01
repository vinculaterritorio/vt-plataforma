# Agentes del concilio — VinculaTerritorio

Hogar: `F:\Code\VT`. Rector: `gobernanza/PROMPT_ARRANQUE.md`. Orquestador: `gobernanza/PROMPT_CONCILIO.md`.

Cada gate de producto convoca el **núcleo** (SPEC · CODE · REVIEW · CONTRA) y los **tres especialistas**. Si falta uno, el gate no cierra. CONTRA que nunca objeta invalida el acta.

| Agente | Archivo | Rol | Cuándo invocarlo |
|---|---|---|---|
| **backend** | `.claude/agents/backend.md` | BE / DATA-ARCH | DDL, RLS, API, IAM, auditoría, CODE-0n de `vt-api` |
| **bi** | `.claude/agents/bi.md` | BI / analítica | Métricas, preguntas, dimensiones, small-N, cualquier número en UI/API |
| **frontend** | `.claude/agents/frontend.md` | FE / producto | `vt-web`, WF-01..10, historias en pantalla, OpenAPI de UI |
| **ui-ux** | `.claude/agents/ui-ux.md` | UX / design system | Tokens, previews, DoD de 7 puntos, Claude Design (MCP Cursor / DesignSync) |

Diseño en este IDE: skill `.cursor/skills/claude-design-vt/` · comando `/design` · MCP `.cursor/mcp.json`. Guía: `gobernanza/MCP_SETUP.md`.

`frontend` y `ui-ux` no son dos dueños: ui-ux posee el sistema visual; frontend posee el comportamiento de producto. Un gate de UI convoca a ambos, o a frontend con el checklist de ui-ux **ejecutado**.

## Núcleo (no son archivos de agente; los ejerce el orquestador)

- **SPEC** — bloquea abrir un módulo sin spec `S-###` trazada a `VT-*`.
- **CODE** — voz de implementación; verifica ejecutando, no declarando.
- **REVIEW** — veto de cierre si falta evidencia o se violó un invariante.
- **CONTRA** — construye el mejor argumento en contra; queda textual en el acta.

## Arranque de sesión

```
Lee gobernanza/PROMPT_NUBLE.md, gobernanza/PROMPT_CONCILIO.md y gobernanza/SESSION_STATE.json.
WIP=1. No contestes P-01..P-26.
```
