# MAPA — División de carpetas

**Hogar del repositorio:** `F:\Code\VT` (raíz del monorepo; L-004/L-021).
`vinculaterritorio-repo/` **no existe**: el monorepo se aplanó a la raíz el 08-09-2026
porque GitHub Actions sólo lee `.github/workflows/` de la raíz.

SaaS B2B multi-tenant. Estas carpetas separan: **documento congelado** (A1) →
**spec vigente** (A3) → **código que corre** (B) → **documentación referencial** (C).

> Este archivo se reescribió el 13-09-2026 contra el árbol real (L-115). El anterior
> describía `docs/specs/`, `docs/gobernanza/`, `docs/definicion/` y `ESTADO.md`, que no
> existen; un mapa que miente cuesta más que no tener mapa.

---

## Estructura real (verificable con `git ls-files`)

```
F:\Code\VT/
│
├── README.md                    ← Qué es VT (portada)
├── CLAUDE.md                    ← CÓMO trabajar (doctrina; rector)
├── AGENTS.md                    ← Concilio: roles y arbitraje
├── MAPA.md                      ← Eres aquí (navegación)
├── spec.md                      ← Entrada rápida a specs/001-vs01/
├── STACK_TECNOLOGICO_SAAS.md    ← Generado por docs/stack-tecnologico/build_stack_docx.py
├── STACK_TECNOLOGICO_SAAS.docx  ← Stack rector v1.3 (citado por CLAUDE.md)
│
├── apps/
│   ├── api/                     ← Backend NestJS 10+ (ADR-068). La AUTENTICACIÓN vive
│   │                              sólo aquí: apps/api/src/auth/
│   └── web/                     ← Frontend Next.js
├── packages/
│   ├── ui/                      ← Componentes + tokens.css (fuente única del sistema visual)
│   ├── auth/  contracts/  ...
├── db/
│   └── migrations/              ← DDL PostgreSQL 18+ (+ SELLOS.txt)
│
├── definicion/                  ← A1 · CONGELADO. NO SE EDITA JAMÁS.
├── specs/                       ← A3 · Specs vigentes (001-vs01, 001-vs01-ui)
├── data/                        ← A2 · Destilado del modelo (roles, métricas, privacidad…)
│
├── gobernanza/                  ← Proceso: qué se decidió y con qué evidencia
│   ├── LEDGER.md                ├─ Append-only. Nunca se reescribe una entrada.
│   ├── SESSION_STATE.json       ├─ Estado de la corrida en curso (wip)
│   ├── PREGUNTAS_ABIERTAS.md    ├─ P-*: decisiones HUMANAS. El agente no las contesta.
│   ├── CONCILIACIONES.md        ├─ specs vs definicion
│   ├── PLAN_EJECUCION.md  OBJETIVO_SAAS.md  GAPS_VS01.md  MCP_SETUP.md
│   ├── MATRIZ_ACEPTACION_VS01.md  V1_0_GAP_MATRIX.md  MATRIZ_SEGURIDAD_SESION_F4.md
│   ├── DECISIONES_PARA_CERRAR_2026-09-08.md  DECISIONES_PENDIENTES_2026-09-05.md
│   │                              (los dos citados desde código: no se mueven)
│   ├── PROMPT_ARRANQUE.md  PROMPT_CONCILIO.md  PROMPT_NUBLE.md   (rectores, citados por CLAUDE.md)
│   ├── prompts/                 ├─ Prompts de corrida y de gate (no rectores)
│   ├── propuestas/              ├─ PROPUESTA_R3_ALTA_ORGANIZACIONES.md, R2, P-31
│   ├── testing/                 ├─ TESTING_*, MADUREZ_TESTING
│   ├── gates/                   ├─ Actas de gate (G-F0 … G-H010)
│   ├── auditorias/              ├─ Auditorías fechadas
│   ├── evidencia/               ├─ Artefactos medidos
│   └── historico/2026-09/       └─ Documentos de sesión ya superados
│
├── docs/                        ← C · Documentación referencial
│   ├── architecture/            ├─ Arquitectura AS-IS por diagramas (+ generated/: inventarios mecánicos)
│   ├── adr/                     ├─ Decisiones de arquitectura (ADR-001 … ADR-075)
│   ├── api/                     ├─ OpenAPI, colecciones Burp/Postman, guías de pentest
│   ├── operaciones/             ├─ Despliegue y runbooks (DEPLOYMENT_*, SECRETO-FILTRADO)
│   ├── iam/  design/  corridas/  stack-tecnologico/
│   └── historico/               └─ RETIRADO. Fuera del universo de check-trazabilidad.
│
├── scripts/                     ← Puertas de verificación (ver abajo)
├── infra/  postgres-init/  reports/
├── .claude/agents/              ← backend.md · frontend.md · ui-ux.md · bi.md
└── (config)                     ← package.json, pnpm-workspace.yaml, turbo.json,
                                   tsconfig.base.json, vercel.json, railway.json,
                                   docker-compose.yml, Dockerfile*, .env (única fuente)
```

---

## Capas: Autoridad & Pregunta

| Capa | Carpeta | Pregunta | Autoridad | Editable |
|---|---|---|---|---|
| **A1** | `definicion/` | ¿Qué congeló el freeze? | Baseline (inmutable) | ❌ Nunca |
| **A2** | `data/` | ¿Cómo es el dato? | Destilado desde specs | ✅ Con evidencia |
| **A3** | `specs/` | ¿Qué se construye ahora? | Vigente; manda en conflicto con `definicion/` citando la conciliación | ✅ Sí |
| **B** | `apps/`, `packages/`, `db/` | ¿Qué corre? | Código y DDL | ✅ Con pruebas |
| **C** | `docs/`, `gobernanza/` | ¿Cómo operamos y por qué? | Referencial / proceso | ✅ Sí (`LEDGER.md` sólo se APPEND) |

---

## Puertas de verificación (se ejecutan, no se declaran)

| Comando | Qué mide |
|---|---|
| `scripts/verificacion-autoritativa.sh` | **La puerta.** Base desde cero, migraciones, suites SQL, lint, build web |
| `pnpm --dir apps/api test` | Suite de la API (necesita Postgres en `:55432`) |
| `pnpm run boundaries` | ADR-001: cruces entre módulos |
| `pnpm run check:contrast` | WCAG 2.2 AA sobre `packages/ui/src/styles/tokens.css` |
| `node scripts/check-trazabilidad.mjs` | 367 requisitos de ANX-01: citados / declarados / sin trazar (trinquete) |
| `node scripts/check-migraciones-selladas.mjs` | Sellos de migraciones (lee el SHA **del índice**: `git add` y **luego** `--sellar`) |
| `swagger-cli validate` | Contrato OpenAPI |
| `pnpm docs:inventario` | Regenera `docs/architecture/generated/` desde código, migraciones y el catálogo de `vt` |
| `pnpm docs:check` | Documentación de arquitectura contra el inventario: links, endpoints, FK, nulabilidad, ≤12 nodos → estado |
| `pnpm check:learning` | Lecciones de `docs/agent-memory/`: esquema, referencias, índice |

`pnpm verify` **no** es la puerta: corre lint, auditoría, tests y builds, pero no aplica las migraciones sobre una base vacía ni corre las suites SQL. No hay CI remoto desde el 15-09-2026 (`.github/workflows/` no existe; ver `docs/operaciones/CI-LOCAL.md`).

`pnpm informe` **tampoco** es una puerta: arma el informe de avance del rango (frentes por épica, entregables, gasto, fricciones, tablero) desde el Project, `git` y las sesiones de Claude Code. Qué mide y qué no: `docs/operaciones/INFORME-INTELIGENTE.md`.

---

## Conflictos & Arbitraje

- **specs vs definicion** → manda `specs/`, con fila en `gobernanza/CONCILIACIONES.md`.
- **Error en una spec** → issue con etiqueta `type:finding`; se arbitra en `gobernanza/gates/`.
- **Cambio de decisión arquitectónica** → ADR nuevo en `docs/adr/`; el viejo no se borra.
- **Decisión humana (P-*)** → `gobernanza/PREGUNTAS_ABIERTAS.md`. El agente no la contesta.

---

## Guía rápida

**Desarrollar:** `CLAUDE.md` → `specs/001-vs01/spec.md` → issue (#34–#42 = S-001..S-009) → `apps/`.
**Auditar:** `gobernanza/LEDGER.md` (último L-*) → `gobernanza/SESSION_STATE.json` → `gobernanza/gates/`.
**Operar:** `docs/entorno-local.md` → `docs/operaciones/DEPLOYMENT-LOCAL-GUIA.md` → `docs/operaciones/DEPLOYMENT_PRODUCTION.md`.
**Entender el porqué:** `docs/adr/` → `gobernanza/PROMPT_ARRANQUE.md`.

Última actualización: 2026-09-13 (L-115 — orden documental y mapa reescrito contra el árbol real).
