---
description: Construye o itera GUI VS-01 con Claude Design desde Cursor (un archivo, WIP=1)
---

Lee y ejecuta `.cursor/skills/claude-design-vt/SKILL.md`.

Usa `specs/001-vs01-ui/handoff/PROMPT_CLAUDE_DESIGN.md`. Un prompt por turno (no las 10 pantallas de golpe).

Canal: MCP `claude-design` si está autenticado; si falla, DesignSync; si no, HTML local en `specs/001-vs01-ui/design/` + Playwright.

Valida con el agente `ui-ux` (DoD de 7 puntos). No rediseñes tokens. No copies el prototipo C1 como look final.
