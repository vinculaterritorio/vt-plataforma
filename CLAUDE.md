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
Guía completa: `docs/operaciones/DEPLOYMENT-LOCAL-GUIA.md` (`DOCKER_SETUP.md` no existe desde el aplanado; corregido 13-09-2026, L-115)

**Por qué Docker:** Portabilidad, escalabilidad, evita "funciona en mi máquina". A futuro (producción): Vercel (web) + Railway (API) + Cloud SQL (BD).

## Variables de Entorno — REGLA CRÍTICA

**ÚNICA FUENTE DE VERDAD: `F:\Code\VT\.env`** (raíz del proyecto)

- ✅ **USAR SOLO:** `F:\Code\VT\.env`
- ❌ **NO CREAR:** `.env.local`, `.env.docker`, `.env.example`, `.env.production`, `apps/api/.env`, `apps/web/.env`, etc.
- **Cómo se carga:** `apps/api/src/main.ts` → `process.loadEnvFile()` al arrancar (Node >=20.12)
- **Precedencia:** entorno real > este archivo > valor por defecto en código
- **En Vercel:** Environment Variables del proyecto (este .env no existe allá)

**Instancia crítica:** El usuario ha insistido múltiples veces. Esta es una regla PERMANENTE.

## Estado actual (rama `main`, reconciliado contra el árbol el 17-09-2026)

> Esta tabla declaraba pendientes tres cosas que estaban hechas —S-005, Tanda 2 y
> CODE-03— y apuntaba a una rama `dev` que dejó de ser el tronco. Como es lo
> primero que lee cada sesión, arrancaba con datos falsos. Corregido comprobando
> fichero a fichero (avance parcial de #27; la issue sigue abierta por el resto).

| Spec | Estado | Detalle |
|------|--------|---------|
| **S-001** | ✅ Completado | OAuth2 PKCE + mock OIDC (1.865ms), HttpOnly SameSite cookies |
| **S-002** | ✅ Completado | Identidad canónica: `UNIQUE (provider, subject)` en `0001_identity_core.sql:44`, JIT en `auth.controller.ts:316`, cero merge por email (#35, cerrada 17-09) |
| **S-003** | ✅ Completado | Context Switching modal, ADR-026 server-side validation, RLS |
| **S-004** | ✅ Completado | Needs List con filtros (status, search) |
| **S-005** | ✅ Completado | `apps/web/src/app/(protected)/needs/[id]/page.tsx` con panel de IA; `structure-with-ai` consumido desde `services/needs.ts` |
| **S-009** | ✅ Completado | Aislamiento multi-tenant: `vt_app_runtime NOLOGIN NOBYPASSRLS`, need ajena → 404 indistinguible, `db/tests/cross-tenant.sql` (#42, cerrada 17-09) |
| **Tanda 1 UI** | ✅ Completado | Input, Textarea, Select, Checkbox, Radio (DoD 7/7, WCAG AA) |
| **Tanda 2 UI** | ✅ Completado | Combobox, Alert, Toast, Card, Skeleton, Empty State — los seis en `packages/ui/src/components/` |
| **CODE-03** | ✅ Completado | 29 controladores en `apps/api/src/controllers/`, `policy.guard.ts`, 1192 pruebas en 93 ficheros. Gate G-CODE-03 cerrado (L-051) |
| **E2E Tests** | ✅ Completado | OAuth, contexto, necesidades, componentes (Playwright) |
| **Tokens** | ✅ Verificado | 56/56 contraste AA (medido 14-09-2026), `tokens.css` centralizado. Escala tipográfica `--vt-type-*` publicada (#102); tema y densidad conmutables (#103, cerrada 17-09) |

**Rama:** `main` es el tronco. `dev` existe en el remoto y está **muy por detrás**:
no se trabaja sobre ella ni se mezcla hacia ella sin decisión del dueño.
**Próximo:** la cadena del triaje del tablero, publicada en #77 — hoy #126 (siete
componentes de la Dirección 40), y detrás #69 y #27.

### Estado del árbol a 08-09-2026 — léelo antes de mezclar nada

El trabajo vive en **`integracion/main-a-la-raiz`**, que ya trae `origin/main`
entero: **127 commits por delante y CERO por detrás**. No está empujada. El punto
de retorno es el tag `respaldo/antes-de-mezclar-main-20260908`.

Lo que hay que saber antes de tocar:

- **El monorepo está en la RAÍZ.** `vinculaterritorio-repo/` no existe. Toda ruta
  que suba niveles con `..` para salir de él está mal.
- **`gobernanza/`, `definicion/` y `specs/` están en la raíz, no bajo `docs/`.**
  `origin/main` los metió ahí y se devolvieron a propósito: `docs/` está dentro
  del universo de `check-trazabilidad.mjs`, y ahí dentro una mención en prosa
  cuenta como cita de un requisito. `definicion/` es el registro de requisitos:
  los nombra los 367 por construcción.
- **La migración `0011_context_table.sql` de main está rechazada, no pendiente.**
  Activa RLS sobre `_session_context` sin crear ni una política, y declara
  `vt_current_org_v2()` `STABLE`, que es el defecto que `0003_roles_rls.sql` dice
  haber arreglado. No la reintroduzcas sin leer las dos.
- **La autenticación vive SÓLO en la API** (`apps/api/src/auth/`). Las rutas
  `apps/web/src/app/api/v1/auth/*` de main no son un proxy: son una segunda
  implementación OIDC con su propio PKCE y su propia cookie. Están fuera a
  propósito.
- **`AUTH_DEV_LOGIN` va en `"false"`** donde aparece. Hoy eso es un solo sitio:
  `docker-compose.yml:75`. Los workflows que también la fijaban se retiraron el
  15-09-2026, y `ci.yml` nunca existió. La lee `auth/dev-login.ts`, que además
  exige `NODE_ENV != production`: encender la variable permite activar contexto
  sin autenticarse.
- **Ningún paso de CI lleva `continue-on-error`.** Si vuelve a aparecer, se
  retira: un paso que no puede fallar informa en verde mientras el defecto pasa.

Y una trampa del sellado que cuesta diez minutos: `check-migraciones-selladas.mjs`
lee el SHA del blob **en el índice** (`git ls-files -s`). Se hace `git add` de la
migración **y luego** `--sellar`; al revés, sella el contenido viejo.

## Gobernanza (resumen — texto rector en `gobernanza/PROMPT_ARRANQUE.md`)

- `definicion/` es baseline congelado: **no se edita jamás**; discrepancias → `gobernanza/CONCILIACIONES.md`.
- El código y la evidencia viven **en la raíz** (L-004). Los ADR están en `docs/adr/`. Hasta el 08-09-2026 todo esto colgaba de `vinculaterritorio-repo/`; ese directorio ya no existe. Se subió a la raíz porque **GitHub Actions solo lee `.github/workflows/` de la raíz** y los cinco workflows de dentro no se ejecutaron nunca.
- **La puerta de verificación es `scripts/verificacion-autoritativa.sh` (`pnpm gate`), no `pnpm verify`**: la segunda no corre las suites SQL ni comprueba que las migraciones apliquen sobre una base vacía. Desde el 15-09-2026 `pnpm verify` **sí** corre el lint, el `pnpm audit` y el build del front, que antes sólo existían en Actions. El arnés de demo (`apps/api/src/demo`) no es producción.
- **CI/CD: LOCAL-FIRST desde el 15-09-2026.** `.github/workflows/` **no existe**: los cinco workflows se retiraron al agotarse la cuota de Actions (L-129). GitHub queda como repositorio —ramas, commits, PR, issues— y ningún push, PR ni `schedule` arranca un *runner*. Todo lo que comprobaban corre en local: `pnpm verify:quick` mientras se trabaja, `pnpm verify` antes de empujar, `pnpm gate` y `pnpm e2e` antes de dar algo por terminado, `pnpm vigilar` tras cada merge a `main`. Equivalencias workflow por workflow y lo que se pierde: `docs/operaciones/CI-LOCAL.md`. **No se crean workflows nuevos ni runners propios sin decisión del dueño.**
- Evidencia o silencio; cero dato sintético; IDs `VT-*` inmutables; WIP=1; ledger append-only (`gobernanza/LEDGER.md`); las decisiones humanas viven en `gobernanza/PREGUNTAS_ABIERTAS.md` y el agente no las contesta.
- Specs vigentes: `specs/` (S-### citan VT-*). Modelo de datos destilado: `data/`. Ante conflicto con `definicion/`, manda `specs/` con la conciliación citada.
- El rol UI/UX se ejerce con el agente `.claude/agents/ui-ux.md`. En **Cursor**, Claude Design entra por `.cursor/mcp.json` + skill `claude-design-vt` + comando `/design` (ver `gobernanza/MCP_SETUP.md`). En Claude Code, DesignSync. Los HTML de C1 no son freeze visual; pantallas hi-fi: `specs/001-vs01-ui/handoff/PROMPT_CLAUDE_DESIGN.md`.
- **Stack tecnológico rector:** `STACK_TECNOLOGICO_SAAS.docx` v1.3 — TypeScript; NestJS 10+; MER = DDL. **Deploy ahora: Vercel, no GCP** (P-25). Anexo §12 no se deroga. No FastAPI, Redis, S3, JWT-en-cliente. No afirmar tests HTTP ni Drizzle como si existieran (L-046/L-047).
- **Backend (vt-api):** **NestJS 10+** (ADR-068, L-033). Middleware RequestContext inyecta tenant desde cookie; Guard evalúa policies (need.create/view); RLS obligatorio (`withTenantContext` en servicios). Sesión BFF Auth0 es CODE-05; CODE-03 usa mock HttpOnly.
- **Verificaciones que deben pasar antes de declarar terminado:** `pnpm verify` entero —lint, tipos, fronteras, contraste, contrato OpenAPI, `pnpm audit`, pruebas de api y web, y los dos builds— y, para algo que se declare terminado de verdad, `pnpm gate`. Se ejecutan, no se declaran. La suite de la API son **1171 pruebas en 91 ficheros** y necesita PostgreSQL en `:55432`; sin base, `pnpm verify` marca el paso **NO MEDIDO** y falla, que es lo correcto.

## Sistema visual

- La fuente única de verdad es `packages/ui/src/styles/tokens.css` (espejo de diseño: `specs/001-vs01-ui/design/tokens/tokens.css`). No se define ningún color, tamaño, espaciado, radio, sombra ni duración fuera de ese archivo.
- **Ningún componente escribe `--vt-p-*`** (primitivos) ni un literal de color. Solo consume `--vt-sem-*`, `--vt-space-*`, `--vt-radius-*`, `--vt-font-*`, `--vt-motion-*`, `--vt-ease-*`, `--vt-density-*` y, excepcionalmente, `--vt-cmp-*`.
- Un token nuevo de capa 3 (`--vt-cmp-*`) requiere justificación escrita en el PR: qué decisión irreductible representa y por qué no se deduce de la capa semántica.
- La marca es conmutable por tenant (`--vt-tenant-brand-*`, once variables). El cobre (`--vt-sem-ai-*`) y los colores de feedback no lo son.
- El espaciado se escribe por nombre (`var(--vt-space-lg)`), nunca `16px`.
- Iconografía: **Lucide** (propuesta del dueño 27-08 por ausencia de set licenciado; ratificación pendiente — L-023). Los glifos de los previews son provisionales.
- Orden de construcción de UI: `specs/001-vs01-ui/handoff/PLAN-DE-CONSTRUCCION.md` (tandas 0–5; Button fija el lenguaje de estados; Table se presupuesta como tres componentes). Referencia de **pantallas**: `specs/001-vs01-ui/design/30-shell.html` … `34-conversion-historial.html`.

## Accesibilidad — no negociable

- WCAG 2.2 AA: 4.5:1 texto, 3:1 bordes de control y estados. `pnpm run check:contrast` (desde la raíz) debe pasar.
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
