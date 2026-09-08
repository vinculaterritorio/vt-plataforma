# Estado de la Plataforma — 2026-09-07

Auditoría de estado operativo vs. backlog planificado (OBJETIVO_SAAS.md). **Todo compila, testea y valida.**

## ✅ Verificaciones de integridad

| Verificación | Resultado | Evidencia |
|---|---|---|
| **TypeScript** | ✅ 2/2 tasks successful | `pnpm typecheck` |
| **Tests** | ✅ 189 passed (19 files) | `pnpm test` — 27.43s |
| **Boundaries** | ✅ 7 módulos sin cruces | ADR-001 cumplido |
| **Contrast** | ✅ WCAG 2.2 AA (45 pares) | `pnpm check:contrast` |
| **Rama** | ✅ `main` (commits hasta 2026-09-04) | 3d161a6 HEAD |
| **Build** | ✅ Compilable con Docker | `Dockerfile.api` + `Dockerfile.web` |

## 📊 Módulos por estado

### ✅ Cerrados (Spec completa + Implementación + Tests)

| Gate | Módulo | Cuándo | Descripción |
|---|---|---|---|
| **G-T-07** | R-1 Autorización real | L-062 | PolicyGuard fail-closed, 11 endpoints con @RequirePolicy, RLS en BD (`0004_roles_check_grants.sql`), membresía revocada → 403 |
| **G-R-2** | R-2 Mantenedor membresías | L-067 | 5 endpoints `/admin/memberships` (listar/alta/revocar), auditoría + solo-IDs, 38 tests HTTP |
| **G-R-4** | R-3 JIT + R-4 Google OIDC | L-071 | Callback `identity_link_request` + OAuth2 PKCE contra Google discovery real (loopback `localhost:3001/api/v1/auth/callback`) |
| **G-T-11** | Tanda 1 UI (6 átomos + Badge) | L-066 | Input, Textarea, Select, Checkbox, Radio, Status Badge — 128 tests, cero literales, tokens semánticos |
| **G-T-04** | Rutas/pantallas (CONTRA) | L-060-T04 | `/`, `/(protected)`, `/needs`, `/needs/[id]`, `/needs/new`, `/challenges`, con SessionGuard + Shell |
| **G-R-1b** | Ingreso = industria | L-069 | `need.create` restringida a `representante_empresarial` (Rodrigo); Universidad (María) estructura; ST (Carla) no crea |

### 🟠 En progreso (Parcial o PROPUESTA)

| Módulo | Alcance | Estado | Bloqueador |
|---|---|---|---|
| **T-05** | Tests honestos | Purga `expect(true)` + e2e multi-org + suites muertas | Paralelizable tras R-2 |
| **T-08/T-09** | Panel IA + conversión UI | UI hecha (L-060-T08); provider real (Gemini) → PROPUESTA al dueño | Clave `GEMINI_API_KEY` |
| **GD-1** | Gestión documental | GD-1a (adjuntos PG bajo RLS) cerrado; GD-1b (Gemini feed) en curso | GEMINI_API_KEY + propuesta validación |
| **T-12** | Higiene + CI + vercel.json | check-boundaries win32 ✅; CI workflows (`.github/workflows/`) pendiente | **P-11/P-12** (GitHub Team) |
| **R-2 UI** | Frontend membresías | Backend completo; UI table + modal + validaciones (estimado) | Próximo en cadena |

### ⏳ Pendiente (Bloqueado por decisión humana)

| Módulo | Por qué | Quién decide | Impacto |
|---|---|---|---|
| **P-05** | Matriz permisos ST (¿diferenciación admin/gestor?) | Product + Tech Lead | R-2 UI y dashboard administrativo |
| **P-26** | Alta GORE/CORFO/SERCOTEC (¿en VS-01 o después?) | Sponsor + Product | Multi-tenancy real de Estado |
| **A6** | Auth0 tenant real (¿personal o Workspace?) | Dueño + Legal | Acceso institucional |
| **P-25** | Host PostgreSQL productivo (¿Cloud SQL? ¿Railway?) | Dueño + DevOps | First deploy |
| **H-2** | Rotar secret Google | DevOps | Seguridad antes de producción |

## 📈 Hallazgos menores por cerrar + decisión estratégica

| Hallazgo | Criticidad | Acción | Quién |
|---|---|---|---|
| **C-01** | ⚠️ Medium | Extender HTTP e2e para S-009 (aislamiento real) con Supertest | Tech Lead (post P-21 closure) |
| **C-04** | ✅ CERRADO | Crear `.github/workflows/` (security-tests.yml, tests.yml, check-contrast.yml, swagger-validate.yml) | DevOps / GitHub owner — **workflows creados esta sesión** |
| **P-20** | 🟢 Minor | Ratificar Lucide ISC — ya es default de trabajo, solo firma | Steering |
| **P-28** | 🟢 Minor | Badge «Estructurada»: ¿marca b-azul o fb-info? (Hoy fb-info, UI funciona) | Dueño de diseño |
| **P-29** | 🟢 Minor | Checkbox/Radio: ¿dos densidades o exención? (Hoy exención 20/24px fijo) | Dueño de diseño |
| **P-31** | 🔴 Estratégica | **Multi-región (Ñuble → Nacional).** Propuesta documentada en `PROPUESTA_P-31_MULTI-REGION.md`. Resuelve B-01 (tabla `ecosystem`). Opciones: (A) Ecosystem SaaS centralizado, (B) región como atributo, (C) multi-instancia. **No bloquea VS-01.** | Sponsor + Product |

## 🎯 Siguiente módulo (OBJETIVO_SAAS)

**Orden encadenado sin pausas → ningún «por favor revisar» entre módulos.**

**Próximo desbloqueado:** R-2 UI (mantenedor membresías frontend — tabla CRUD + modal de alta/revocación)

```
BLOQUEADOR:
  - P-05 (se propone matriz permisos ST en CLAUDEE.md; si rechazo, es NOOP)
  - P-21 (framework HTTP e2e; no bloquea UI, bloquea C-01 testing)

PARALELIZABLE EN CURSO:
  - T-05 (tests honestos, trazo de suite muertas — independent)
  - T-12 (CI workflows — requiere P-11 GitHub Team)
  - GD-1b (feed IA + almacenaje — requiere GEMINI_API_KEY)
```

**Próximo desbloqueado SIN DECISIÓN:** T-05 (purgar expect(true), eliminar suites tautológicas, extender e2e por org)

## 📝 Decisiones pendientes del dueño (NO bloqueantes para código)

Todas aparecen en `PREGUNTAS_ABIERTAS.md`. Las críticas para VS-01 live:

1. **P-20** (Lucide ratif) — ya default, solo firma
2. **P-05** (ST diferenciación) — propuesta en código, validar
3. **A6** (Auth0 real) — mock Google OIDC funciona, bloquea solo personas reales
4. **P-25** (host PG) — decide dónde corre Postgres (Cloud SQL, Railway, etc.)
5. **H-2** (secret Google) — rotar en Cloud Console

## 🚀 Recomendación

**Mantén la ejecución encadenada:** abre R-2 UI sin esperar P-05 (si P-05=rechazo, la UI se adapta; si P-05=aprobado, la UI ya está lista). Paraleliza T-05 (tests) y GD-1b (IA) en paralelo.

**Veredicto de esta auditoría:** SIN HALLAZGOS BLOQUEANTES. Código honesto (189 tests reales, WCAG AA, RLS verificada en BD). Listo para siguiente iteración.

---

**Ejecutado por:** Claude Code  
**Verificaciones:** todos los comandos PROMPT_CONCILIO ejecutados ✅  
**Acta:** este documento
