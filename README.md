# VinculaTerritorio — Repositorio de definición y construcción

Plataforma SaaS B2B **multi-tenant** de vinculación universidad–territorio (Ñuble/Biobío, Chile): necesidades y desafíos territoriales, matching asistido por IA con humano en el circuito, e indicadores de impacto para instituciones, GOREs y empresas.

**Estado (31-08-2026):** F0–F2 ✅ · CODE-01 ✅ · CODE-02 Button (P-20) ✅ · CODE-03 NestJS **abierto** (ADR-068) · F3 concilio ✅ · `spec.md` entrada ✅ · pantallas hi-fi `design/30..34` ✅ · Gate G0 del programa: sin acta (P-02). Hogar git: `F:\Code\VT`.

## Mapa del repositorio

| Ruta | Qué es | Autoridad |
|---|---|---|
| [definicion/](definicion/) | Base documental congelada: DMR V1.0, 367 requisitos (MRR), arquitectura B1–B4, 13 anexos con manifiesto SHA-256 (verificado 13/13), ejecución C1/D1/E1, gobernanza y planificación. **Solo lectura.** | Fuente congelada |
| [definicion/INDICE_DEFINICION.md](definicion/INDICE_DEFINICION.md) | Índice clasificado de los 63 documentos (tipo, tema, rol, estado) | Índice |
| [vinculaterritorio-repo/](vinculaterritorio-repo/) | **Base final unificada de código y evidencia técnica**: migraciones 0001–0003 con RLS probada, servicios de dominio con tests, tokens de producción, suite cross-tenant, ADR, infra staging (OpenTofu), monorepo pnpm/turbo. Integraciones con criterio de los tres roles y gate. | Código/evidencia |
| [gobernanza/](gobernanza/) | Proceso SDD: prompt rector, ledger append-only (L-001..), estado de sesión, conciliaciones, preguntas abiertas (P-01..), actas de gates | Proceso |
| [specs/](specs/) | Specs vigentes `S-###` por slice: [specs/001-vs01/](specs/001-vs01/) (spec, plan, tasks, data-model, **OpenAPI**) y [specs/001-vs01-ui/](specs/001-vs01-ui/) (design system + handoff). Ante conflicto con `definicion/`, manda `specs/` **con la conciliación citada** | Spec vigente |
| [data/](data/) | Destilado F1: modelo lógico, [roles.md](data/roles.md) (T-00), métricas, preguntas, dimensiones, privacidad | Derivado |
| [docs/iam/](docs/iam/) | Índice IAM → `data/roles.md` + ADR-026/027/043/045 | Índice |
| [docs/api/](docs/api/) | Colecciones Postman y guía Burp (movidas de la raíz, T-00) | Operaciones |
| [docs/operaciones/](docs/operaciones/) | Guía de deploy local | Operaciones |
| [gobernanza/evidencia/](gobernanza/evidencia/) | Actas CODE-03 / status local **supersedidas por GAPS_VS01** | Evidencia |
| [AUDITORIA_MULTIROL_2026-08-27.md](AUDITORIA_MULTIROL_2026-08-27.md) | Auditoría multi-rol (UI/BI/BE) sobre el corpus completo — insumo obligatorio del proceso | Auditoría |
| [STACK_TECNOLOGICO_SAAS.docx](STACK_TECNOLOGICO_SAAS.docx) | **Stack tecnológico SaaS v1.3** (31-08): capas, MER, sesión, Vercel. Espejo Markdown junto al Word. v1.2 en `docs/stack-tecnologico/_archive/`. | Arquitectura |
| [spec.md](spec.md) | Entrada de producto (el *qué*) | F4 |
| [MAPA.md](MAPA.md) | Contrato de carpetas documental vs código | Estructura |
| [CLAUDE.md](CLAUDE.md) | Cómo se trabaja aquí | Reglas |
| [AGENTS.md](AGENTS.md) | Concilio BE / BI / FE / ui-ux | Roles |
| [gobernanza/PROMPT_CONCILIO.md](gobernanza/PROMPT_CONCILIO.md) | Prompt experto para Claude Code | Orquestador |
| [.cursor/mcp.json](.cursor/mcp.json) | MCP Claude Design + Playwright en Cursor | Plugins |

Los ADR viven en [vinculaterritorio-repo/docs/adr/](vinculaterritorio-repo/docs/adr/) (único hogar; ADR-001..067).

## Stack tecnológico (resumen — detalle en STACK_TECNOLOGICO_SAAS.docx)

**Deploy ahora:** Vercel (no GCP). Next.js en `apps/web` encaja; NestJS con sesión en memoria no. Host de Postgres: P-25. Detalle: [STACK_TECNOLOGICO_SAAS.docx](STACK_TECNOLOGICO_SAAS.docx) v1.3.

## Sistema de diseño

- Fuente única: [vinculaterritorio-repo/packages/ui/src/styles/tokens.css](vinculaterritorio-repo/packages/ui/src/styles/tokens.css) — 3 capas (primitivos OkLCh → tenant → semánticos), claro/oscuro, densidades, movimiento. Espejo de diseño en [specs/001-vs01-ui/design/tokens/](specs/001-vs01-ui/design/tokens/).
- **Contraste medido, no estimado:** `pnpm run check:contrast` (en `vinculaterritorio-repo/`) → 39/39 pares WCAG 2.2 AA; incluye la corrección del anillo de foco claro (L-022).
- Previews de los 21 componentes + página del sistema sincronizados al proyecto **Claude Design "VinculaTerritorio VS-01"**; orden de construcción en [specs/001-vs01-ui/handoff/PLAN-DE-CONSTRUCCION.md](specs/001-vs01-ui/handoff/PLAN-DE-CONSTRUCCION.md) (Tandas 0–5). Iconos: Lucide (default por decisión del dueño, ratificación P-20).

## Verificaciones reproducibles

```bash
# Integridad del baseline (13/13)
cd definicion/02_Baseline_Controlado/Anexos/VinculaTerritorio_DMR_V1_0_Baseline_Annexes
tr -d '\r' < VinculaTerritorio_Baseline_SHA256_Manifest.txt | sha256sum -c -

# Servicios de dominio (7/7) + tipos + fronteras
cd vinculaterritorio-repo && corepack pnpm install
corepack pnpm --dir apps/api test && corepack pnpm --dir apps/api exec tsc --noEmit && corepack pnpm run boundaries

# Contraste WCAG 2.2 AA del sistema de diseño (39/39)
corepack pnpm run check:contrast

# Contrato API
npx -y @apidevtools/swagger-cli@4 validate ../specs/001-vs01/contracts/openapi.yaml
```

## Invariantes (texto completo en [gobernanza/PROMPT_ARRANQUE.md](gobernanza/PROMPT_ARRANQUE.md))

1. `definicion/` no se edita: lo que esté mal ahí se concilia en [gobernanza/CONCILIACIONES.md](gobernanza/CONCILIACIONES.md).
2. Evidencia o silencio: todo se ancla a ruta + sección; lo ausente se marca `[VACÍO: …]`.
3. Cero dato sintético.
4. Los IDs `VT-*` (367 del MRR) no se renumeran; las specs `S-###` los citan.
5. WIP = 1 · BoundedLoop = 3.
6. Estado en archivo: [gobernanza/SESSION_STATE.json](gobernanza/SESSION_STATE.json) + [gobernanza/LEDGER.md](gobernanza/LEDGER.md).
7. Las decisiones humanas viven en [gobernanza/PREGUNTAS_ABIERTAS.md](gobernanza/PREGUNTAS_ABIERTAS.md); el agente no las contesta.

## Reglas no negociables del dominio

Multi-tenancy y RLS en toda tabla · nada de PII en logs ni en `audit_event.detail` · ninguna sugerencia de IA se incorpora sin acción del usuario (y «aplicar» toma el texto editado) · guardar ≠ publicar · umbrales small-N antes de habilitar comparaciones · Ley 21.719 vigente 01-12-2026.

## Cómo retomar el trabajo

```
Continúa desde gobernanza/SESSION_STATE.json. Fase actual: F<n>/CODE-<nn>. WIP=1.
```

Una fase o módulo por sesión; gate antes de avanzar (actas en [gobernanza/gates/](gobernanza/gates/)). Cursor: [.cursor/mcp.json](.cursor/mcp.json) y `/design`. Claude Code: [.mcp.json](.mcp.json). Guía: [gobernanza/MCP_SETUP.md](gobernanza/MCP_SETUP.md).
