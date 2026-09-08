# MAPA — División de carpetas

**Hogar del repositorio:** `F:\Code\VT.worktrees\plataforma-mejora-y-auditoria` (worktree de `agents/plataforma-mejora-y-auditoria`)

SaaS B2B multi-tenant. Estas carpetas separan: **documento congelado** (A1) → **spec vigente** (A3) → **código que corre** (B) → **documentación referencial** (C).

---

## Estructura (Fase 6 — Documentación Limpia)

```
requerimientos/
│
├── README.md                    ← Qué es VT (público, corto)
├── CLAUDE.md                    ← CÓMO trabajar (doctrina)
├── MAPA.md                      ← Eres aquí (navegación)
├── spec.md                      ← Entrada rápida a specs/001-vs01/
├── ESTADO.md                    ← Dónde estamos HOY (auto-generado desde GitHub)
│
├── apps/                        ← 🔥 CÓDIGO que corre
│   ├── api/                     ├─ Backend NestJS 10+
│   └── web/                     └─ Frontend Next.js 14+
├── packages/
│   └── ui/                      ← Componentes compartidos (Button, Input, etc.)
├── db/
│   └── migrations/              ← DDL PostgreSQL 18+
│
├── .github/
│   └── workflows/               ← 7 CI workflows (tests, lint, security)
│
├── data/                        ← 📊 Destilado de specs (roles.md, metricas.md)
│
├── docs/                        ← 📚 DOCUMENTACIÓN VERSIONADA
│   ├── README.md                   (índice de docs/)
│   ├── specs/                      ← Especificaciones vigentes
│   │   └── 001-vs01/               ├─ spec.md (S-001..S-009)
│   │       ├── spec.md             ├─ data-model.md (ERD)
│   │       ├── data-model.md       ├─ contracts/ (OpenAPI)
│   │       ├── plan.md
│   │       └── contracts/
│   ├── adr/                        ← Decisiones de Arquitectura
│   │   └── 068-nestjs.md
│   ├── gobernanza/                 ← Procesos, gates, decisiones
│   │   ├── PROMPT_ARRANQUE.md      ├─ Brief rector
│   │   ├── PROMPT_CONCILIO.md      ├─ Arbitraje de decisiones
│   │   ├── gates/                  ├─ Actas de gates (G-F0, G-F1, ...)
│   │   ├── evidencia/              ├─ Artefactos auditados
│   │   ├── agentes.md              └─ Roles de agentes
│   │   ├── CONCILIACIONES.md
│   │   └── PLAN_EJECUCION.md
│   ├── definicion/                 ← CONGELADO (baseline del freeze)
│   │   ├── 01_Estrategia/
│   │   ├── 02_Baseline_Controlado/ (Master Requirements Register)
│   │   └── 03_Ejecucion/
│   ├── operaciones/                ← Runbooks & DevOps
│   │   ├── docker.md
│   │   ├── produccion.md
│   │   ├── railway.md
│   │   ├── ci-cd.md
│   │   └── runbooks/
│   ├── iam/                        ← Identidad & Multi-Tenancy
│   ├── api/                        ← Contratos OpenAPI, schemas
│   ├── stack-tecnologico/          ← Tech stack (NestJS, Next.js, Postgres, Vercel)
│   ├── historico/                  ← Archivos de sesiones viejas
│   │   ├── ÍNDICE.md               (qué fue cada archivo)
│   │   └── 2026-09/                (auditorías, reportes: archivados)
│   └── design/                     ← (futuro) Tokens, componentes visuales
│
├── .claude/agents/              ← Definiciones de agentes
│   ├── backend.md
│   ├── frontend.md
│   ├── ui-ux.md
│   └── bi.md
│
├── .cursor/                     ← Cursor IDE config
│   ├── mcp.json                 (Claude Design, Obsidian)
│   └── skills/
│
└── (config files)
    ├── pnpm-workspace.yaml
    ├── package.json
    ├── tsconfig.base.json
    ├── turbo.json
    ├── vercel.json
    ├── docker-compose.yml
    ├── .env
    ├── .gitignore
    └── ...
```

---

## Capas: Autoridad & Pregunta

| Capa | Carpeta | Pregunta | Autoridad | Editable |
|---|---|---|---|---|
| **A1** | `docs/definicion/` | ¿Qué congeló el freeze? | Baseline (inmutable) | ❌ No |
| **A2** | `data/` | ¿Cómo es el dato? | Destilado desde specs | ✅ Sí (con evidencia) |
| **A3** | `docs/specs/` | ¿Qué se construye ahora? | Vigente, manda en conflicto | ✅ Sí |
| **B** | `apps/`, `packages/`, `db/` | ¿Qué corre? | Código compilado | ✅ Sí (con tests) |
| **C** | `docs/` (excepto definicion) | ¿Cómo operamos? | Referencial | ✅ Sí |

---

## Conflictos & Arbitraje

**Si specs divergen de definicion:**
→ Specs gana, pero debe haber fila en `docs/gobernanza/CONCILIACIONES.md`

**Si encuentras error en spec:**
→ GitHub Issue en etiqueta `type:finding` → se arbitra en gobernanza/gates/

**Si cambias decisión arquitectónica:**
→ Nuevo ADR en `docs/adr/` (nunca borres el viejo)

---

## Guía Rápida

**Para desarrolladores:**
1. Lee `CLAUDE.md` (cómo trabajar)
2. Ve a `docs/specs/001-vs01/spec.md` (qué construir)
3. Abre GitHub Issue (#34-#42 para S-001..S-009)
4. Código en `apps/api/` o `apps/web/`

**Para auditoría:**
1. Lee `/ESTADO.md` (dónde estamos hoy)
2. Ve a `docs/gobernanza/gates/` (decisiones pasadas)
3. Revisa GitHub #43-#50 (hallazgos verificados)

**Para operaciones:**
1. Lee `docs/operaciones/docker.md` (ambiente local)
2. Lee `docs/operaciones/produccion.md` (deploy)

**Para entender por qué:**
1. Lee `docs/adr/068-nestjs.md` (decisiones técnicas)
2. Lee `docs/gobernanza/PROMPT_ARRANQUE.md` (contexto general)

---

**Raíz limpia (Fase 6):** 5 .md vitales  
**Documentación organizada:** `docs/` estructurado  
**Histórico archivado:** `docs/historico/` con índice  
**Fuente de verdad:** GitHub Issues + ESTADO.md

Última actualización: 2026-09-08 (Fase 6 — Reestructuración documental)
