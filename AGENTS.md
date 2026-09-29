# Agentes del concilio — VinculaTerritorio

Hogar: `F:\Code\VT`. Rector: `gobernanza/PROMPT_ARRANQUE.md`. Orquestador: `gobernanza/PROMPT_CONCILIO.md`.

Cada gate de producto convoca el **núcleo** (SPEC · CODE · REVIEW · CONTRA) y los **tres especialistas**. Si falta uno, el gate no cierra. CONTRA que nunca objeta invalida el acta.

| Agente | Archivo | Rol | Cuándo invocarlo |
|---|---|---|---|
| **backend** | `.claude/agents/backend.md` | BE / DATA-ARCH | DDL, RLS, API, IAM, auditoría, CODE-0n de `vt-api` |
| **bi** | `.claude/agents/bi.md` | BI / analítica | Métricas, preguntas, dimensiones, small-N, cualquier número en UI/API |
| **frontend** | `.claude/agents/frontend.md` | FE / producto | `vt-web`, WF-01..10, historias en pantalla, OpenAPI de UI |
| **ui-ux** | `.claude/agents/ui-ux.md` | UX / design system | Tokens, previews, DoD de 7 puntos, Claude Design (MCP Cursor / DesignSync) |
| **qa** | `.claude/agents/qa.md` | QA / evidencia | Reproducción antes y después, ataque a una puerta. Pareja del que construye. No cierra un gate por sí solo |

Los mismos cinco nombres viven en `.codex/agents/*.toml`. Cursor lee esta tabla. Claude lee `.claude/agents`. Codex lee `.codex/agents`. `.agents/` guarda skills, no roles.

No existen, y no se crean, `front.md`, `uiux.md`, `data.md` ni `visualizacion.md`. Esos oficios ya tienen dueño: `frontend`, `ui-ux` y `bi`. Un archivo nuevo con otro nombre parte el concilio en tres herramientas.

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
Ingreso local: Chrome instalado, sin `--enable-automation` (`.cursor/playwright-mcp.json`). La franja de prueba automatizada no es uso adecuado.
```

## Entorno Local (Docker) y Política de Cero Hardcoding

1. **Docker Local Activo:** El entorno de desarrollo y prueba corre localmente sobre Docker (`docker compose`).
   - Servicios de VinculaTerritorio: `vt_postgres` (PostgreSQL 18), `vt_api` (NestJS backend), `vt_web` (Next.js frontend).
   - Otros contenedores locales en el host (e.g. `parkcontrol-test-db` u otros) corresponden a entornos externos/ajenos y **no** deben ser intervenidos ni colisionar.
2. **Cero Datos Hardcodeados:**
   - **Prohibido** hardcodear puertos, IPs, URLs, credenciales o nombres de contenedores fijos en código fuente o scripts.
   - **Variables de Entorno:** Toda conexión debe resolverse dinámicamente mediante variables de entorno. **Una sola fuente: el `.env` de la raíz** (`CLAUDE.md`); en ejecución, `process.env`. No existen `.env.local` ni `.env.docker`.
   - **Inter-contenedor vs Host:** 
     - Dentro de la red Docker (`vt_network`): usar nombres de servicio de compose (`postgres:5432`, `api:3001`).
     - Desde el host / scripts locales: consumir variables de entorno configuradas (ej. `${POSTGRES_PORT:-55432}`, `${API_PORT:-3001}`, `${WEB_PORT:-3000}`).
   - **Verificación Dinámica:** Usar `docker compose ps` o `docker ps` para inspección de estado en lugar de asumir estados estáticos.

