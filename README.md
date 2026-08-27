# VinculaTerritorio — Repositorio de definición y construcción

Plataforma SaaS B2B **multi-tenant** de vinculación universidad–territorio (Ñuble/Biobío, Chile): necesidades y desafíos territoriales, matching asistido por IA con humano en el circuito, e indicadores de impacto para instituciones, GOREs y empresas.

**Estado (27-08-2026):** definición V1.0 congelada y verificada · F0 (reestructura SDD) ✅ · F1 (diseño de datos, 5 módulos) ✅ · F2 (spec VS-01 + OpenAPI válido) ✅ · CODE-01 (servicios de dominio, 7/7 tests) ✅ · Diseño v2 (sistema de tokens 3 capas, 39/39 WCAG 2.2 AA) ✅ · estado del Gate G0 del plan: sin acta en el corpus (P-02).

## Mapa del repositorio

| Ruta | Qué es | Autoridad |
|---|---|---|
| [definicion/](definicion/) | Base documental congelada: DMR V1.0, 367 requisitos (MRR), arquitectura B1–B4, 13 anexos con manifiesto SHA-256 (verificado 13/13), ejecución C1/D1/E1, gobernanza y planificación. **Solo lectura.** | Fuente congelada |
| [definicion/INDICE_DEFINICION.md](definicion/INDICE_DEFINICION.md) | Índice clasificado de los 63 documentos (tipo, tema, rol, estado) | Índice |
| [vinculaterritorio-repo/](vinculaterritorio-repo/) | **Base final unificada de código y evidencia técnica**: migraciones 0001–0003 con RLS probada, servicios de dominio con tests, tokens de producción, suite cross-tenant, ADR, infra staging (OpenTofu), monorepo pnpm/turbo. Integraciones con criterio de los tres roles y gate. | Código/evidencia |
| [gobernanza/](gobernanza/) | Proceso SDD: prompt rector, ledger append-only (L-001..), estado de sesión, conciliaciones, preguntas abiertas (P-01..), actas de gates | Proceso |
| [specs/](specs/) | Specs vigentes `S-###` por slice: [specs/001-vs01/](specs/001-vs01/) (spec, plan, tasks, data-model, **OpenAPI**) y [specs/001-vs01-ui/](specs/001-vs01-ui/) (design system + handoff). Ante conflicto con `definicion/`, manda `specs/` **con la conciliación citada** | Spec vigente |
| [data/](data/) | Modelo de datos destilado: modelo lógico, métricas, preguntas de negocio, dimensiones, privacidad/Ley 21.719 | Derivado |
| [AUDITORIA_MULTIROL_2026-08-27.md](AUDITORIA_MULTIROL_2026-08-27.md) | Auditoría multi-rol (UI/BI/BE) sobre el corpus completo — insumo obligatorio del proceso | Auditoría |
| [STACK_TECNOLOGICO_SAAS.docx](STACK_TECNOLOGICO_SAAS.docx) | **Stack tecnológico base SaaS** derivado de la evidencia del repo: decisiones por capa, seguridad, ambientes, brechas priorizadas y hoja de ruta | Arquitectura |
| [CLAUDE.md](CLAUDE.md) | Reglas permanentes para agentes y personas: gobernanza + sistema visual + accesibilidad + producto | Reglas |
| [.claude/agents/ui-ux.md](.claude/agents/ui-ux.md) | **Rol UI/UX**: valida cada interfaz contra el sistema de diseño y/o la construye, publicando vía Claude Design | Rol del concilio |

Los ADR viven en [vinculaterritorio-repo/docs/adr/](vinculaterritorio-repo/docs/adr/) (único hogar; ADR-001..067).

## Stack tecnológico (resumen — detalle en STACK_TECNOLOGICO_SAAS.docx)

**TypeScript end-to-end sobre Google Cloud**, por baseline congelado y evidencia ejecutada:
Next.js + React (vt-web, BFF con sesión en cookie HttpOnly) · NestJS/Fastify (vt-api: RequestContext → Policy → caso de uso) · PostgreSQL 18 + RLS FORCE + pgvector + Drizzle · Auth0 (OIDC+PKCE; Auth0 autentica, VT autoriza) · Cloud Tasks/Pub-Sub + outbox · Cloud Storage con cuarentena y signed URLs · OpenTelemetry + Cloud Operations · OpenTofu + Cloud Run · GitHub Actions + WIF · monorepo pnpm/Turborepo.
**Multi-tenancy:** `organization_id` derivado de la identidad autenticada (jamás de header/path/payload) + RLS con contexto local a transacción — implementado y probado (suite cross-tenant 8/8; test T2 rechaza tenant del cliente).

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

Una fase o módulo por sesión; gate antes de avanzar (actas en [gobernanza/gates/](gobernanza/gates/)). MCP del proyecto en [.mcp.json](.mcp.json) — ver [gobernanza/MCP_SETUP.md](gobernanza/MCP_SETUP.md); para el carril de diseño, invoca el agente **ui-ux**.
