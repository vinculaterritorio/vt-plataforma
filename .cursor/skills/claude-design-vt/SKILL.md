---
name: claude-design-vt
description: Builds and syncs VinculaTerritorio GUI with Claude Design from Cursor. Use when the user asks for mockups, pantallas, GUI, Claude Design, DesignSync, WF-01..10, design system previews, Entrega 2/3, or to design/iterate VS-01 screens in this IDE.
---

# Claude Design desde Cursor — VinculaTerritorio

No rediseñes tokens. No copies el prototipo C1 como look final. Construye pantallas hi-fi y publícalas.

## Fuentes

1. `specs/001-vs01-ui/handoff/PROMPT_CLAUDE_DESIGN.md` — prompts 0–4 (pegar / ejecutar uno por turno).
2. `CLAUDE.md` + `specs/001-vs01-ui/design/CLAUDE.md` — reglas y DoD de 7 puntos.
3. Tokens: `vinculaterritorio-repo/packages/ui/src/styles/tokens.css`.
4. Spec de producto: `specs/001-vs01/spec.md` (S-001..S-009).
5. Agente: `.claude/agents/ui-ux.md` (validación) + `.claude/agents/frontend.md` (comportamiento).

Proyecto Claude Design: **VinculaTerritorio VS-01** (`26c44a4a-b7aa-47e1-ba13-ea57e399e8ce`). Pantallas nuevas: proyecto **VinculaTerritorio VS-01 — Pantallas** si el primero está saturado de átomos.

## Canal (en este orden)

1. **MCP `claude-design`** (`.cursor/mcp.json` → `https://api.anthropic.com/v1/design/mcp`). Si pide OAuth: Cursor Settings → MCP → Authenticate. Si 404/410 (bug conocido del endpoint), no insistas: baja al canal 2.
2. **DesignSync** (Claude Code / herramienta nativa): `finalize_plan` → `write_files` incremental. Nunca reemplazo total del proyecto.
3. **Playwright MCP**: abre `https://claude.ai/design`, pega el prompt del archivo, exporta; guarda HTML en `specs/001-vs01-ui/design/`.
4. **Local**: escribe `specs/001-vs01-ui/design/NN-<nombre>.html` con `<!-- @dsCard group="…" name="…" -->` y valida con el checklist de `ui-ux`.

No instales MCP no oficiales que automatizan Chrome contra APIs internas de claude.ai (A8 / secretos de sesión).

Plugin ya instalado en esta máquina: **ui-ux-pro-max**. Úsalo para densidad SaaS, teclado, empty/error. **No** para paleta ni tipografía: mandan los tokens VT.

## Orden de construcción

WIP=1. Un archivo por turno: Prompt 1 anatomía → 2 shell → 3a acceso → 3b mi trabajo → 3c necesidad+IA → 3d conversión → 4 recorrido.

Cada HTML: 1440 / 1024 / 390, claro y oscuro, Lucide (cero emoji), pie `WF-xx · S-### · VT-*`.

## Verificación antes de declarar listo

- Checklist de `.claude/agents/ui-ux.md` (tokens, teclado, contraste, producto).
- `pnpm run check:contrast` en `vinculaterritorio-repo/` si tocaste tokens.
- CONTRA: ¿la UI promete visibilidad/campos que VS-01 no implementa? (P-05, UI-03, UI-09, M10).
