# Documentación — VinculaTerritorio

**Navegación rápida de toda la documentación del proyecto.**

Raíz del proyecto: `/README.md` (qué es), `/CLAUDE.md` (cómo trabajar), `/ESTADO.md` (dónde estamos).

---

## 🛠️ Construir (Desarrollo)

### [specs/](specs/) — Especificaciones
- **[001-vs01/](specs/001-vs01/)** — Slice VS-01 (Identidad, contexto, necesidad, IA)
  - `spec.md` — Criterios de aceptación S-001..S-009
  - `data-model.md` — Modelo de datos (ERD, DDL)
  - `contracts/openapi.yaml` — API contracts
  - `tasks.md` — Tareas por criterio

### [adr/](adr/) — Decisiones de Arquitectura (ADR)
- `068-nestjs.md` — Por qué NestJS 10+ (backend rector)
- (Más ADRs según evoluciona)

---

## 📋 Requerimientos Base (Congelado)

**`../definicion/`** — Baseline controlado, no se edita
- `01_Estrategia/` — Visión, objetivos
- `02_Baseline_Controlado/` — Master Requirements Register (MRR), RTM
- `03_Ejecucion/` — Plan de ejecución, gobernanza

⚠️ **Nota:** Si los specs divergen de aquí, ver `gobernanza/CONCILIACIONES.md`.

---

## 🔧 Operar (DevOps & Deployment)

### [operaciones/](operaciones/) — Runbooks & Setup
- `docker.md` — Cómo levantar ambiente local con Docker Compose
- `produccion.md` — Setup de infraestructura productiva
- `railway.md` — Deployment a Railway (si aplica)
- `ci-cd.md` — CI/CD workflows (.github/workflows/)
- `runbooks/` — Procedimientos operacionales

---

## 📖 Entender (Conceptos)

### [gobernanza/](gobernanza/) — Procesos & Decisiones
- `PROMPT_ARRANQUE.md` — Brief rector (lee esto primero si eres nuevo)
- `PROMPT_CONCILIO.md` — Concilio de agentes (cómo se arbitra)
- `gates/` — Actas de gates (G-F0..G-T-11) — verificaciones de fase
- `evidencia/` — Artefactos de auditoría
- `agentes.md` — Roles de agentes (backend, frontend, ui-ux, bi, gobernanza)

### [iam/](iam/) — Identidad & Multi-Tenancy
- Esquema de permisos (RLS, policies)
- Roles y membresías

### [stack-tecnologico/](stack-tecnologico/) — Tecnologías Elegidas
- `STACK_TECNOLOGICO_SAAS.md` — Decisiones de tech stack (NestJS, Next.js, PostgreSQL, Vercel)

### [api/](api/) — Contratos de API
- `openapi.yaml` — OpenAPI 3.1 spec
- `schemas/` — JSON schemas

---

## 📊 Histórico (Auditorías & Reportes Viejos)

**[historico/](historico/)** — Archivos de sesiones anteriores

- **[2026-09/](historico/2026-09/)** — Auditorías de esta semana
  - `AUDITORIA_MULTIROL_2026-08-27.md` — Multirol audit
  - `CODE-04-AUDIT.md` — Auditoría CI
  - `QA_METRICS_2026-09-04.md` — Métricas de calidad
  - (15+ más)

- **[ÍNDICE.md](historico/ÍNDICE.md)** — Descripción de cada archivo histórico

**Por qué están aquí:** Son reportes de sesiones previas. No son fuente de verdad (la fuente es ESTADO.md + GitHub Issues).

---

## 🚀 Empezar

**Si eres nuevo:**

1. Lee `/README.md` (30 segundos — qué es VT)
2. Lee `/CLAUDE.md` (5 min — cómo trabajar)
3. Lee `/MAPA.md` (2 min — estructura)
4. Lee `gobernanza/PROMPT_ARRANQUE.md` (10 min — qué hay que hacer)
5. Ve a GitHub (`https://github.com/vinculaterritorio/requerimientos`) y abre issue S-001..S-009 para ver qué construir

**Si quieres auditar estado:**

1. Lee `/ESTADO.md` (dónde estamos hoy)
2. Ve a [GitHub Issues #34-#50](https://github.com/vinculaterritorio/requerimientos/issues?q=is%3Aissue) (S-001..S-009, H-001..H-008)
3. Lee `gobernanza/gates/` para histórico de decisiones

**Si quieres entender la decisión de arquitectura:**

1. Lee `adr/068-nestjs.md` (por qué NestJS)
2. Lee `specs/001-vs01/data-model.md` (modelo de datos)
3. Revisa `gobernanza/PROMPT_ARRANQUE.md` sección "Por qué esto, no aquello"

---

## 📁 Estructura Física

```
requerimientos/
├── README.md               ← Qué es VT (público)
├── CLAUDE.md               ← Cómo trabajar (doctrina)
├── MAPA.md                 ← Estructura de carpetas
├── spec.md                 ← Entrada rápida a specs
├── ESTADO.md               ← Dónde estamos (auto-generado)
│
├── apps/                   ← CÓDIGO (vt-api, vt-web)
├── packages/               ← Librerías compartidas (ui)
├── db/                     ← Migraciones PostgreSQL
│
├── .github/
│   └── workflows/          ← CI/CD (7 workflows)
│
├── docs/                   ← ESTA CARPETA
│   ├── specs/              ← Especificaciones (S-001..S-009)
│   ├── adr/                ← Decisiones de arquitectura
│   ├── gobernanza/         ← Procesos, gates, decisiones
│   ├── definicion/         ← Baseline congelado
│   ├── operaciones/        ← Docker, deploy, runbooks
│   ├── iam/                ← Identidad, multi-tenancy
│   ├── api/                ← Contratos OpenAPI
│   ├── stack-tecnologico/  ← Tecnologías elegidas
│   ├── historico/          ← Auditorías viejas (archivadas)
│   └── design/             ← (futuro) Tokens, componentes
```

---

## 📝 Notas

- **Spec vs Realidad:** Si encuentras discrepancia entre `specs/` y código, consulta `gobernanza/CONCILIACIONES.md`.
- **Decisiones:** Todas las decisiones de arquitectura viven en `adr/` o `gobernanza/PROMPT_ARRANQUE.md`.
- **Verdad única:** GitHub Issues (#34-#50) + ESTADO.md son fuente de verdad. Los .md históricos son referencia.
- **Cambios frecuentes:** `gobernanza/` y `specs/` se actualizan por sesión. `definicion/` es congelado.

---

**Última actualización:** 2026-09-08 (Fase 6 — Restructuración documental)

Volver a: [`../`](..)
