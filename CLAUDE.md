# CLAUDE.md â€” VinculaTerritorio

Instrucciones permanentes para cualquier agente o persona que trabaje en este repositorio.
**Hogar:** `F:\Code\VT`. **Colocado en la raÃ­z por orden del dueÃ±o (L-021).** F4 amplÃ­a; no reemplaza.

## Arranque (Claude Code / Cursor)

```
Lee MAPA.md, spec.md, gobernanza/PROMPT_NUBLE.md, gobernanza/PROMPT_CONCILIO.md y gobernanza/SESSION_STATE.json.
WIP=1. No contestes P-01..P-26. No edites definicion/.
```

**Para quÃ© (Ã‘uble):** `gobernanza/PROMPT_NUBLE.md` â€” un solo prompt; cÃ³pialo entero. Exige tomarse el desarrollo en serio: el listÃ³n es un actor de Ã‘uble usando el producto, no un login mock.

QuÃ©: `spec.md` Â· Carpetas: `MAPA.md` Â· Plan: `gobernanza/PLAN_EJECUCION.md` Â· Concilio: `AGENTS.md`.
GUI de producto: `specs/001-vs01-ui/design/30-shell.html` â€¦ `34-conversion-historial.html` (C1 no es look final).

## Desarrollo Local â€” Docker (Recomendado)

Todo debe correr en contenedores. Requerimiento: Docker Desktop.

```bash
# Setup Ãºnico
pwsh docker-setup.ps1              # Windows PowerShell
# o
bash docker-setup.sh               # Linux/Mac/Git Bash

# Resultado:
# - PostgreSQL 18 corriendo en 55432
# - API NestJS en 3001
# - Frontend Next.js en 3000
# - Migraciones aplicadas automÃ¡ticamente
```

Acceso: http://localhost:3000 Â· API: http://localhost:3001/api/v1  
Comandos: `docker-compose logs -f` Â· `docker-compose down`  
GuÃ­a completa: `DOCKER_SETUP.md`

**Por quÃ© Docker:** Portabilidad, escalabilidad, evita "funciona en mi mÃ¡quina". A futuro (producciÃ³n): Vercel (web) + Railway (API) + Cloud SQL (BD).

## Estado actual (rama `dev`, commit 9e60c4d)

| Spec | Estado | Detalle |
|------|--------|---------|
| **S-001** | âœ… Completado | OAuth2 PKCE + mock OIDC (1.865ms), HttpOnly SameSite cookies |
| **S-003** | âœ… Completado | Context Switching modal, ADR-026 server-side validation, RLS |
| **S-004** | âœ… Completado | Needs List con filtros (status, search), mock data (4 needs) |
| **Tanda 1 UI** | âœ… Completado | Input, Textarea, Select, Checkbox, Radio (DoD 7/7, WCAG AA) |
| **E2E Tests** | âœ… Completado | OAuth, contexto, necesidades, componentes (Playwright) |
| **Tokens** | âœ… Verificado | 47/47 contraste AA, tokens.css centralizado |
| **S-005** | â³ Pendiente | Pantalla necesidad con IA (usa Tanda 1) |
| **Tanda 2** | â³ Pendiente | Combobox, Alert, Toast, Card, Skeleton, Empty State |
| **CODE-03** | â³ Pendiente | 14 endpoints HTTP, policy guards, vitest |

**Rama:** `dev` (GitHub) â€” protege `main` del trabajo en progreso.
**PrÃ³ximo:** S-005 (necesidad + IA) o CODE-03 (endpoints REST).

## Gobernanza (resumen â€” texto rector en `gobernanza/PROMPT_ARRANQUE.md`)

- `definicion/` es baseline congelado: **no se edita jamÃ¡s**; discrepancias â†’ `gobernanza/CONCILIACIONES.md`.
- `vinculaterritorio-repo/` es la base final de cÃ³digo y evidencia (L-004). Los ADR viven en `vinculaterritorio-repo/docs/adr/`.
- Evidencia o silencio; cero dato sintÃ©tico; IDs `VT-*` inmutables; WIP=1; ledger append-only (`gobernanza/LEDGER.md`); las decisiones humanas viven en `gobernanza/PREGUNTAS_ABIERTAS.md` y el agente no las contesta.
- Specs vigentes: `specs/` (S-### citan VT-*). Modelo de datos destilado: `data/`. Ante conflicto con `definicion/`, manda `specs/` con la conciliaciÃ³n citada.
- El rol UI/UX se ejerce con el agente `.claude/agents/ui-ux.md`. En **Cursor**, Claude Design entra por `.cursor/mcp.json` + skill `claude-design-vt` + comando `/design` (ver `gobernanza/MCP_SETUP.md`). En Claude Code, DesignSync. Los HTML de C1 no son freeze visual; pantallas hi-fi: `specs/001-vs01-ui/handoff/PROMPT_CLAUDE_DESIGN.md`.
- **Stack tecnolÃ³gico rector:** `STACK_TECNOLOGICO_SAAS.docx` v1.3 â€” TypeScript; NestJS 10+; MER = DDL. **Deploy ahora: Vercel, no GCP** (P-25). Anexo Â§12 no se deroga. No FastAPI, Redis, S3, JWT-en-cliente. No afirmar tests HTTP ni Drizzle como si existieran (L-046/L-047).
- **Backend (vt-api):** **NestJS 10+** (ADR-068, L-033). Middleware RequestContext inyecta tenant desde cookie; Guard evalÃºa policies (need.create/view); RLS obligatorio (`withTenantContext` en servicios). SesiÃ³n BFF Auth0 es CODE-05; CODE-03 usa mock HttpOnly.
- **Verificaciones que deben pasar antes de declarar terminado:** `pnpm --dir apps/api test` (7/7) Â· `pnpm run boundaries` Â· `pnpm run check:contrast` (47/47 AA) Â· `swagger-cli validate` del OpenAPI. Se ejecutan, no se declaran.

## Sistema visual

- La fuente Ãºnica de verdad es `vinculaterritorio-repo/packages/ui/src/styles/tokens.css` (espejo de diseÃ±o: `specs/001-vs01-ui/design/tokens/tokens.css`). No se define ningÃºn color, tamaÃ±o, espaciado, radio, sombra ni duraciÃ³n fuera de ese archivo.
- **NingÃºn componente escribe `--vt-p-*`** (primitivos) ni un literal de color. Solo consume `--vt-sem-*`, `--vt-space-*`, `--vt-radius-*`, `--vt-font-*`, `--vt-motion-*`, `--vt-ease-*`, `--vt-density-*` y, excepcionalmente, `--vt-cmp-*`.
- Un token nuevo de capa 3 (`--vt-cmp-*`) requiere justificaciÃ³n escrita en el PR: quÃ© decisiÃ³n irreductible representa y por quÃ© no se deduce de la capa semÃ¡ntica.
- La marca es conmutable por tenant (`--vt-tenant-brand-*`, once variables). El cobre (`--vt-sem-ai-*`) y los colores de feedback no lo son.
- El espaciado se escribe por nombre (`var(--vt-space-lg)`), nunca `16px`.
- IconografÃ­a: **Lucide** (propuesta del dueÃ±o 27-08 por ausencia de set licenciado; ratificaciÃ³n pendiente â€” L-023). Los glifos de los previews son provisionales.
- Orden de construcciÃ³n de UI: `specs/001-vs01-ui/handoff/PLAN-DE-CONSTRUCCION.md` (tandas 0â€“5; Button fija el lenguaje de estados; Table se presupuesta como tres componentes). Referencia de **pantallas**: `specs/001-vs01-ui/design/30-shell.html` â€¦ `34-conversion-historial.html`.

## Accesibilidad â€” no negociable

- WCAG 2.2 AA: 4.5:1 texto, 3:1 bordes de control y estados. `pnpm run check:contrast` (en `vinculaterritorio-repo/`) debe pasar.
- El color nunca es el Ãºnico portador de significado: todo estado lleva ademÃ¡s texto o forma (icono, subrayado, barra lateral, patrÃ³n).
- Operable Ã­ntegramente por teclado. Orden de tabulaciÃ³n = orden visual.
- Una fila de tabla accionable se activa mediante un **enlace o botÃ³n real** dentro de la celda de tÃ­tulo. Nunca `onclick` sobre `<tr>`, nunca `tabindex` sobre elementos no interactivos.
- El anillo de foco (`:focus-visible`) nunca se suprime. En contenedores con `overflow:hidden` se usa `.vt-focus-inset`.
- Objetivos tÃ¡ctiles â‰¥44px bajo 768px. La densidad compact no existe en mÃ³vil.
- Campos de contraseÃ±a `type="password"`. Etiquetas siempre visibles, nunca solo `placeholder`.
- Todo componente nuevo pasa `axe` sin violaciones y tiene una prueba de recorrido por teclado.

## Reglas de producto

- **Guardar â‰  publicar.** Toda pantalla que guarde algo enuncia en texto quiÃ©n puede verlo.
- **Cambiar de contexto recalcula permisos ya autorizados; no otorga nuevos.** Tras conmutar contexto, la vista se revalida contra el servidor; nunca se asume continuidad de permisos. El `organizationId` jamÃ¡s viaja del cliente como autoridad (ADR-026).
- El combobox de contexto deshabilita opciones **segÃºn el ecosistema del contexto activo**, resuelto en tiempo de ejecuciÃ³n, no por una lista estÃ¡tica.
- **Panel de IA**: el texto original y la sugerencia son siempre distinguibles (fondo, borde y subrayado punteado, no solo color). Nada se incorpora sin acciÃ³n explÃ­cita. Â«AplicarÂ» toma el texto tal como quedÃ³ tras la ediciÃ³n de la persona, y el evento se registra como *aplicada con ediciÃ³n* cuando el texto difiere de la sugerencia original.
- Los errores dicen **quÃ© pasÃ³ y quÃ© hacer**. Nunca stack traces, identificadores internos, nombres de servicio ni cÃ³digos sin traducciÃ³n.
- Multi-tenancy y RLS en toda tabla de dominio; toda query bajo `withTenantContext`; nada de PII en logs ni en `audit_event.detail` (`data/privacidad.md` Â§2).
- Si un dato o una decisiÃ³n no estÃ¡ en el brief, se marca `TBD` con la pregunta concreta que hay que responder. No se inventa.

## Movimiento

- Duraciones: `100ms` estados, `150ms` despliegue en sitio, `250ms` entrada de capa. Nada supera 250ms.
- No se anima nunca: entrada de filas/celdas/valores de tabla, cambios de cifra, el reemplazo de skeleton por contenido, los badges de estado, el cambio de contexto.
- `prefers-reduced-motion: reduce` estÃ¡ en el CSS base y no se contrarresta.

## Antipatrones prohibidos

Gradientes decorativos Â· sombras difusas sin borde Â· emojis como iconografÃ­a Â· texto gris claro sobre gris Â· mÃ¡s de un tono por estado en un badge Â· densidad Ãºnica Â· modales para todo (el modal es solo para confirmar lo irreversible) Â· animaciÃ³n de entrada en contenido de datos Â· Â«AI sparklesÂ» moradas.

## DefiniciÃ³n de terminado de un componente

1. Los cinco estados interactivos: rest, hover, active, focus-visible, disabled. Y donde corresponda: loading, error, readonly.
2. Las dos densidades, comfortable y compact.
3. Los dos temas, claro y oscuro, verificados con `check:contrast`.
4. Comportamiento responsive declarado en 1440 / 1024 / 390.
5. Prueba de teclado y `axe` sin violaciones.
6. Regla de uso escrita: Â«Ãºsalo cuandoâ€¦ / no lo uses paraâ€¦Â».
7. Cero literales de color y cero `--vt-p-*` en el archivo del componente.

