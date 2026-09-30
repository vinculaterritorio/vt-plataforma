# MCP y plugins — Cursor + Claude Code

Hay **dos archivos** porque Cursor y Claude Code no leen el mismo sitio.

| Cliente | Archivo | Qué carga |
|---|---|---|
| **Cursor** (este IDE) | [`.cursor/mcp.json`](../.cursor/mcp.json) | Lo que el Agent ve en esta sesión |
| **Claude Code** (CLI) | [`.mcp.json`](../.mcp.json) | DesignSync nativo + los mismos servidores HTTP/stdio |

Requisito: Node + npx. La primera vez Cursor pide aprobar cada servidor (Settings → MCP).

## Servidores del concilio

| Servidor | Para qué en VT | Auth | Nota |
|---|---|---|---|
| **claude-design** | Crear/leer/sync proyectos de [claude.ai/design](https://claude.ai/design) desde el Agent | OAuth Anthropic (Settings → MCP → Authenticate) | Endpoint oficial `https://api.anthropic.com/v1/design/mcp`. Si 404/410, es un bug conocido del login-OAT; no instalar proxies no oficiales. Caer a DesignSync o a HTML local. |
| **playwright** | Recorrer el producto en el Chrome instalado, con sesión de persona | Ninguna | Config: `.cursor/playwright-mcp.json`. Sin `--enable-automation`: esa franja hace que Google rechace el ingreso y no es un uso adecuado del entorno local |
| **context7** | Docs actuales de Next/Nest/PG/Auth0 al escribir spec o código | Ninguna | |
| **github** | Issues VS-01, PRs, protección de `main` (P-11) | OAuth GitHub | |
| **burp** | Rescatar HTTP History de prod/local, Repeater, set de humo | Burp Suite + extensión MCP PortSwigger en `127.0.0.1:9876` | No arranca sin Burp abierto. Set versionado: `docs/api/smoke-prod-burp-set.json` + `node scripts/smoke-prod-burp-set.mjs` (`VT_SID` solo en env). |
| **chrome-devtools** | Inspección a11y, consola, DOM, CSS tokens y red de pantalla real | Ninguna | `@chrome-devtools/mcp` / `chrome-devtools-mcp@latest`. Validación empírica obligatoria en el ciclo de QA y UI-UX |

**shadcn MCP no se registra en Cursor.** P-15 resolvió tokens propios; el design system es `packages/ui` + `tokens.css`, no shadcn/Tailwind (L-025).

### Burp MCP (una vez por máquina)

1. En Burp Suite: BApp Store → **MCP Server** (PortSwigger) → instalar.
2. Pestaña **MCP** → Enabled; host `127.0.0.1`, puerto `9876`; aprobar `www.vinculaterritorio.cl` en scope.
3. Cursor: Settings → MCP → `burp` debe conectar a `http://127.0.0.1:9876/sse` (si tu extensión usa Streamable HTTP, cambia la URL a `…/mcp`).
4. Tras capturar un recorrido: volcar paths únicos al set JSON (sin cookies) y correr el smoke con `VT_SID` temporal.

## Plugins Cursor (no MCP)

| Plugin / skill | Estado | Uso en VT |
|---|---|---|
| **ui-ux-pro-max** | Ya instalado en esta máquina | Densidad SaaS, a11y, empty/error. **No** paleta ni tipo: mandan tokens VT |
| **claude-design-vt** | Proyecto: `.cursor/skills/claude-design-vt/` | Se dispara con “mockup / GUI / Claude Design / pantallas” |
| Comando `/design` | `.cursor/commands/design.md` | Un archivo de Entrega 2/3 por turno |
| Agente **ui-ux** | `.claude/agents/ui-ux.md` | Valida DoD 7 puntos y publica (DesignSync si existe) |

## Cómo activar Claude Design en este Cursor (una vez)

1. Recarga la ventana o `MCP: Restart Servers`.
2. Settings → **MCP** → `claude-design` → **Authenticate** (cuenta Pro/Max/Team con Claude Design habilitado).
3. Si autentica: el Agent usa el MCP. Proyecto destino `26c44a4a` o «VinculaTerritorio VS-01 — Pantallas».
4. Si falla: di «usa el skill claude-design-vt en local» — se construye HTML en `specs/001-vs01-ui/design/` y Playwright abre el preview.
5. Prompts listos: `specs/001-vs01-ui/handoff/PROMPT_CLAUDE_DESIGN.md`.

## Qué no se instala (a propósito)

- **Figma MCP** — DA-07: carril HTML/Claude Design, no Figma (C-06).
- **MCP no oficiales** que automatizan Chrome contra APIs internas de claude.ai (sesión, ToS, A8).
- **Postgres / Terraform MCP** — cuando exista Cloud SQL / OpenTofu de verdad; connection string nunca en el JSON.

## Diseño en claude.ai (conectores de cuenta, no de repo)

Canva y el resto de conectores viven en la cuenta claude.ai. No hace falta duplicarlos aquí. El carril de producto VS-01 es Claude Design + este repo.
