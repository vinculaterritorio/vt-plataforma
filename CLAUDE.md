# CLAUDE.md — VinculaTerritorio

Instrucciones permanentes para cualquier agente o persona que trabaje en este repositorio.
**Hogar:** `F:\Code\VT`. **Colocado en la raíz por orden del dueño (L-021).** F4 amplía; no reemplaza.

## Arranque (Claude Code / Cursor)

```
Lee MAPA.md, spec.md, gobernanza/PROMPT_NUBLE.md, gobernanza/PROMPT_CONCILIO.md y gobernanza/SESSION_STATE.json.
WIP=1. No contestes P-01..P-26. No edites definicion/.
```

**Para qué (Ñuble):** `gobernanza/PROMPT_NUBLE.md` — un solo prompt; cópialo entero. Exige tomarse el desarrollo en serio: el listón es un actor de Ñuble usando el producto, no un login mock.

Qué: `spec.md` · Carpetas: `MAPA.md` · Plan: `gobernanza/PLAN_EJECUCION.md` · Concilio: `AGENTS.md`.
GUI de producto: `specs/001-vs01-ui/design/30-shell.html` … `34-conversion-historial.html` (C1 no es look final).

## Desarrollo Local — Docker (Recomendado)

Todo debe correr en contenedores. Requerimiento: Docker Desktop.

```bash
# Setup único
pwsh docker-setup.ps1              # Windows PowerShell
# o
bash docker-setup.sh               # Linux/Mac/Git Bash

# Resultado:
# - PostgreSQL 18 corriendo en 55432
# - API NestJS en 3001
# - Frontend Next.js en 3000
# - Migraciones aplicadas automáticamente
```

Acceso: http://localhost:3000 · API: http://localhost:3001/api/v1  
Comandos: `docker-compose logs -f` · `docker-compose down`  
Guía completa: `DOCKER_SETUP.md`

**Por qué Docker:** Portabilidad, escalabilidad, evita "funciona en mi máquina". A futuro (producción): Vercel (web) + Railway (API) + Cloud SQL (BD).

## Variables de Entorno — REGLA CRÍTICA

**ÚNICA FUENTE DE VERDAD: `F:\Code\VT\.env`** (raíz del proyecto)

- ✅ **USAR SOLO:** `F:\Code\VT\.env`
- ❌ **NO CREAR:** `.env.local`, `.env.docker`, `.env.example`, `.env.production`, `apps/api/.env`, `apps/web/.env`, etc.
- **Cómo se carga:** `apps/api/src/main.ts` → `process.loadEnvFile()` al arrancar (Node >=20.12)
- **Precedencia:** entorno real > este archivo > valor por defecto en código
- **En Vercel:** Environment Variables del proyecto (este .env no existe allá)

**Instancia crítica:** El usuario ha insistido múltiples veces. Esta es una regla PERMANENTE.

## Estado actual (rama `dev`, commit 9e60c4d)

| Spec | Estado | Detalle |
|------|--------|---------|
| **S-001** | ✅ Completado | OAuth2 PKCE + mock OIDC (1.865ms), HttpOnly SameSite cookies |
| **S-003** | ✅ Completado | Context Switching modal, ADR-026 server-side validation, RLS |
| **S-004** | ✅ Completado | Needs List con filtros (status, search), mock data (4 needs) |
| **Tanda 1 UI** | ✅ Completado | Input, Textarea, Select, Checkbox, Radio (DoD 7/7, WCAG AA) |
| **E2E Tests** | ✅ Completado | OAuth, contexto, necesidades, componentes (Playwright) |
| **Tokens** | ✅ Verificado | 39/39 contraste AA, tokens.css centralizado |
| **S-005** | ⏳ Pendiente | Pantalla necesidad con IA (usa Tanda 1) |
| **Tanda 2** | ⏳ Pendiente | Combobox, Alert, Toast, Card, Skeleton, Empty State |
| **CODE-03** | ⏳ Pendiente | 14 endpoints HTTP, policy guards, vitest |

**Rama:** `dev` (GitHub) — protege `main` del trabajo en progreso.
**Próximo:** S-005 (necesidad + IA) o CODE-03 (endpoints REST).

## Gobernanza (resumen — texto rector en `gobernanza/PROMPT_ARRANQUE.md`)

- `definicion/` es baseline congelado: **no se edita jamás**; discrepancias → `gobernanza/CONCILIACIONES.md`.
- `vinculaterritorio-repo/` es la base final de código y evidencia (L-004). Los ADR viven en `vinculaterritorio-repo/docs/adr/`.
- Evidencia o silencio; cero dato sintético; IDs `VT-*` inmutables; WIP=1; ledger append-only (`gobernanza/LEDGER.md`); las decisiones humanas viven en `gobernanza/PREGUNTAS_ABIERTAS.md` y el agente no las contesta.
- Specs vigentes: `specs/` (S-### citan VT-*). Modelo de datos destilado: `data/`. Ante conflicto con `definicion/`, manda `specs/` con la conciliación citada.
- El rol UI/UX se ejerce con el agente `.claude/agents/ui-ux.md`. En **Cursor**, Claude Design entra por `.cursor/mcp.json` + skill `claude-design-vt` + comando `/design` (ver `gobernanza/MCP_SETUP.md`). En Claude Code, DesignSync. Los HTML de C1 no son freeze visual; pantallas hi-fi: `specs/001-vs01-ui/handoff/PROMPT_CLAUDE_DESIGN.md`.
- **Stack tecnológico rector:** `STACK_TECNOLOGICO_SAAS.docx` v1.3 — TypeScript; NestJS 10+; MER = DDL. **Deploy ahora: Vercel, no GCP** (P-25). Anexo §12 no se deroga. No FastAPI, Redis, S3, JWT-en-cliente. No afirmar tests HTTP ni Drizzle como si existieran (L-046/L-047).
- **Backend (vt-api):** **NestJS 10+** (ADR-068, L-033). Middleware RequestContext inyecta tenant desde cookie; Guard evalúa policies (need.create/view); RLS obligatorio (`withTenantContext` en servicios). Sesión BFF Auth0 es CODE-05; CODE-03 usa mock HttpOnly.
- **Verificaciones que deben pasar antes de declarar terminado:** `pnpm --dir apps/api test` (7/7) · `pnpm run boundaries` · `pnpm run check:contrast` (39/39 AA) · `swagger-cli validate` del OpenAPI. Se ejecutan, no se declaran.

## Sistema visual

- La fuente única de verdad es `vinculaterritorio-repo/packages/ui/src/styles/tokens.css` (espejo de diseño: `specs/001-vs01-ui/design/tokens/tokens.css`). No se define ningún color, tamaño, espaciado, radio, sombra ni duración fuera de ese archivo.
- **Ningún componente escribe `--vt-p-*`** (primitivos) ni un literal de color. Solo consume `--vt-sem-*`, `--vt-space-*`, `--vt-radius-*`, `--vt-font-*`, `--vt-motion-*`, `--vt-ease-*`, `--vt-density-*` y, excepcionalmente, `--vt-cmp-*`.
- Un token nuevo de capa 3 (`--vt-cmp-*`) requiere justificación escrita en el PR: qué decisión irreductible representa y por qué no se deduce de la capa semántica.
- La marca es conmutable por tenant (`--vt-tenant-brand-*`, once variables). El cobre (`--vt-sem-ai-*`) y los colores de feedback no lo son.
- El espaciado se escribe por nombre (`var(--vt-space-lg)`), nunca `16px`.
- Iconografía: **Lucide** (propuesta del dueño 27-08 por ausencia de set licenciado; ratificación pendiente — L-023). Los glifos de los previews son provisionales.
- Orden de construcción de UI: `specs/001-vs01-ui/handoff/PLAN-DE-CONSTRUCCION.md` (tandas 0–5; Button fija el lenguaje de estados; Table se presupuesta como tres componentes). Referencia de **pantallas**: `specs/001-vs01-ui/design/30-shell.html` … `34-conversion-historial.html`.

## Accesibilidad — no negociable

- WCAG 2.2 AA: 4.5:1 texto, 3:1 bordes de control y estados. `pnpm run check:contrast` (en `vinculaterritorio-repo/`) debe pasar.
- El color nunca es el único portador de significado: todo estado lleva además texto o forma (icono, subrayado, barra lateral, patrón).
- Operable íntegramente por teclado. Orden de tabulación = orden visual.
- Una fila de tabla accionable se activa mediante un **enlace o botón real** dentro de la celda de título. Nunca `onclick` sobre `<tr>`, nunca `tabindex` sobre elementos no interactivos.
- El anillo de foco (`:focus-visible`) nunca se suprime. En contenedores con `overflow:hidden` se usa `.vt-focus-inset`.
- Objetivos táctiles ≥44px bajo 768px. La densidad compact no existe en móvil.
- Campos de contraseña `type="password"`. Etiquetas siempre visibles, nunca solo `placeholder`.
- Todo componente nuevo pasa `axe` sin violaciones y tiene una prueba de recorrido por teclado.

## Reglas de producto

- **Guardar ≠ publicar.** Toda pantalla que guarde algo enuncia en texto quién puede verlo.
- **Cambiar de contexto recalcula permisos ya autorizados; no otorga nuevos.** Tras conmutar contexto, la vista se revalida contra el servidor; nunca se asume continuidad de permisos. El `organizationId` jamás viaja del cliente como autoridad (ADR-026).
- El combobox de contexto deshabilita opciones **según el ecosistema del contexto activo**, resuelto en tiempo de ejecución, no por una lista estática.
- **Panel de IA**: el texto original y la sugerencia son siempre distinguibles (fondo, borde y subrayado punteado, no solo color). Nada se incorpora sin acción explícita. «Aplicar» toma el texto tal como quedó tras la edición de la persona, y el evento se registra como *aplicada con edición* cuando el texto difiere de la sugerencia original.
- Los errores dicen **qué pasó y qué hacer**. Nunca stack traces, identificadores internos, nombres de servicio ni códigos sin traducción.
- Multi-tenancy y RLS en toda tabla de dominio; toda query bajo `withTenantContext`; nada de PII en logs ni en `audit_event.detail` (`data/privacidad.md` §2).
- Si un dato o una decisión no está en el brief, se marca `TBD` con la pregunta concreta que hay que responder. No se inventa.

## Movimiento

- Duraciones: `100ms` estados, `150ms` despliegue en sitio, `250ms` entrada de capa. Nada supera 250ms.
- No se anima nunca: entrada de filas/celdas/valores de tabla, cambios de cifra, el reemplazo de skeleton por contenido, los badges de estado, el cambio de contexto.
- `prefers-reduced-motion: reduce` está en el CSS base y no se contrarresta.

## Antipatrones prohibidos

Gradientes decorativos · sombras difusas sin borde · emojis como iconografía · texto gris claro sobre gris · más de un tono por estado en un badge · densidad única · modales para todo (el modal es solo para confirmar lo irreversible) · animación de entrada en contenido de datos · «AI sparkles» moradas.

## Definición de terminado de un componente

1. Los cinco estados interactivos: rest, hover, active, focus-visible, disabled. Y donde corresponda: loading, error, readonly.
2. Las dos densidades, comfortable y compact.
3. Los dos temas, claro y oscuro, verificados con `check:contrast`.
4. Comportamiento responsive declarado en 1440 / 1024 / 390.
5. Prueba de teclado y `axe` sin violaciones.
6. Regla de uso escrita: «úsalo cuando… / no lo uses para…».
7. Cero literales de color y cero `--vt-p-*` en el archivo del componente.
