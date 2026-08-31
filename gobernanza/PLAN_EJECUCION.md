# Plan de ejecución VS-01

WIP=1. Un módulo, un gate. Backlog: `definicion/03_Ejecucion/D1_Backlog/D1_Backlog_VS-01.csv`.
Carpetas: `MAPA.md`. Concilio: `AGENTS.md`. Visual: `specs/001-vs01-ui/design/30-*.html`.

## Hecho

| Hito | Gate |
|---|---|
| F0–F2, CODE-01 servicios 7/7, diseño tokens 39/39, demo 21/21 | G-F0..G-F2, G-CODE-01 |
| CODE-02 Button (sin iconografía; P-20) | G-CODE-02 APPROVE_WITH_FINDINGS |
| Agentes BE/BI/FE, MCP Cursor, prompts Claude Design | 31-08 |
| Entrega 3 HTML (shell + pantallas clave) | `design/30..33-*.html` |

## Siguiente (Claude Code)

| # | Módulo | Dueño | Criterio |
|---|---|---|---|
| **CODE-03** | NestJS HTTP (G-CODE-03 abierto, ADR-068) | BE | 14 endpoints, RequestContext, policy, T2 en HTTP, vitest |
| **Tanda 1** | Input…Badge heredando Button | FE + ui-ux | DoD 7 puntos; Lucide = default de trabajo (P-20 ratificar) |
| **CODE-04** | vt-web WF-01..10 | FE | Recrear 30–33, no copiar HTML; no reintroducir P-05 |
| **CODE-05** | Auth0 BFF | BE | A6 |
| **CODE-06** | CI + cross-tenant | BE | P-11, P-12 |

## Deudas que viajan

B-01 ecosistema · B-02 territorio controlado · B-03 unit P0 (no VS-01) · B-06 optimistic lock (CODE-03) · P-05 visibilidad ST ausente · P-03 métricas PROPUESTA · P-16 small-N · P-04 21.719.

## Arranque

```
Lee gobernanza/PROMPT_CONCILIO.md y SESSION_STATE.json.
Módulo: CODE-03. WIP=1. Convoca backend; CONTRA de frontend (OpenAPI) y bi (cero números inventados).
```
