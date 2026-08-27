# E1-A — Plan de Sprint 0 y Convenciones de Desarrollo

**Rol conductor:** Principal Software Architect / Tech Lead + DevSecOps/SRE Architect
**Fuentes rectoras:** PAQUETE COORDINADO DE ARRANQUE.docx §V (WP01–WP18) · Architecture Baseline V1.0 (60 ADR) · B2/B3/B4 para detalle.
**Restricción de arranque:** ningún activo se crea fuera de cuentas de Digital Ventures (E1-WP01). Este documento deja todo listo para ejecutar en cuanto existan las cuentas.

## 1. Orden de ejecución de Work Packages (10 días)

| Día | Work Packages | Resultado verificable |
|-----|---------------|----------------------|
| 1 | WP01 Cuentas/propiedad · WP02 Gobierno Git | Org GitHub DV; repo con branch protection, CODEOWNERS, plantillas Issue/ADR |
| 2 | WP03 Monorepo | Estructura completa; pnpm+Turborepo; lint/format/Vitest en verde local |
| 3 | WP04 GCP Dev/Staging (OpenTofu) · WP05 WIF | Proyectos declarados en IaC; OIDC GitHub→GCP sin claves JSON |
| 4 | WP06 CI/CD | PR: install→lint→types→unit→security→build; merge: container→Artifact Registry→staging→smoke |
| 5 | WP07 Aplicaciones base | vt-web, vt-api (health), vt-worker (job de prueba) desplegados en staging |
| 6 | WP08 PostgreSQL | Cloud SQL dev/staging; Drizzle; primera migración; roles vt_migrator / vt_app_runtime |
| 7 | WP09 Auth0 · WP10 Identidad canónica | Login funcional; Person / VinculaTerritorioIdentity / AuthenticationIdentity / Organization / Membership |
| 8 | WP11 RequestContext · WP12 Authorization · WP13 RLS | Policy need.create/need.view; RLS Need/Challenge; fixtures Org A/B |
| 9 | WP14 Audit · WP15 Observabilidad · WP16 Async · WP17 Storage | Audit de authn/context/NeedCreated/ChallengeCreated; dashboard; API→Task→Worker y API→Pub/Sub demostrados; buckets quarantine/private con signed URL test |
| 10 | WP18 Testing foundation · **Gate E1-A** | Suite cross-tenant verde; demo técnica PR→CI→Artifact→Staging→Login→API→PostgreSQL→RLS→Audit→Logs |

## 2. Estructura del monorepo (WP03, fija por el Paquete)

```
/apps/web              # Next.js + React + TypeScript (App Router, PWA)
/apps/api              # NestJS + Fastify (REST/OpenAPI, SSE)
/apps/worker           # jobs asíncronos (Cloud Tasks / Pub/Sub)
/packages/contracts    # contratos entre módulos y tipos compartidos
/packages/ui           # design system implementado
/packages/auth         # sesión, identidad, RequestContext
/packages/config       # configuración tipada por ambiente
/packages/observability# logging estructurado, métricas, tracing (OTel)
/packages/testing      # helpers, fixtures multi-tenant, test users
/packages/ai-sdk       # Agent Registry, adapters OpenAI/Vertex, policy gate
/packages/integration-sdk
/infra                 # OpenTofu (dev, staging, prod preparado sin usuarios)
/docs/adr              # ADR técnicos (formalización de los 60 ADR baseline)
```

## 3. Convenciones de desarrollo

**Git y ramas**
- Trunk-based: `main` protegida; ramas cortas `feat/VT-US-0005-...`, `fix/...`, `chore/...`.
- Todo cambio entra por Pull Request con checks obligatorios y revisión CODEOWNERS; sin pushes directos a `main`.
- Commits: Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, `test:`) referenciando ID de story (`feat(need): crear Need API [VT-ES-0017]`).

**Código**
- TypeScript estricto (`strict: true`) en todos los paquetes; ESLint + Prettier compartidos desde `/packages/config`.
- Módulos de dominio dependen sólo de `/packages/contracts` de otros módulos, nunca de sus internals (regla de dependencias, Architecture Baseline §12).
- Errores con manejo uniforme y correlation ID (WP07); nunca `console.log` en producción: logger estructurado de `/packages/observability`.

**Seguridad (no negociable desde el primer commit)**
- Secretos sólo en Secret Manager; jamás en repo, .env commiteado ni logs (VT-SEC-SECRET-001). Pre-commit con detección de secretos + dependency review en CI.
- Toda query de dominio corre bajo rol `vt_app_runtime` (sin bypass de RLS); `vt_migrator` sólo en migraciones.
- Toda ruta de API pasa por RequestContext + Policy Engine; ninguna consulta "directa" que salte autorización (VT-SEC-API-001).
- IA: agentes registrados en Agent Registry, con policy gate y contexto mínimo; memoria desactivada por defecto (VT-AI-MEM-001, ADR 054); kill switch por agente (VT-SEC-AI-005).

**Pruebas**
- Vitest unit + integración DB; Playwright E2E; suite cross-tenant (`VT-TST-VS01-011..015`) corre en CI desde que exista RLS — no al final.
- Definition of Done por story: código + pruebas + seguridad + trazabilidad (IDs en PR) + evidencia (CI verde, screenshot/demo) + documentación + criterios de aceptación verificados + resultado demostrable.

**ADR**
- Plantilla en `/docs/adr`; los 60 ADR baseline se formalizan gradualmente durante Sprint 0 con contexto/alternativas/decisión/consecuencias (Architecture Baseline §75). Nuevas decisiones técnicas = nuevo ADR; nunca contradecir baseline sin CR.

## 4. Ambientes

| Ambiente | Proyecto GCP | Uso | Datos |
|---|---|---|---|
| dev | vt-dev | desarrollo e integración continua | sintéticos |
| staging | vt-staging | demos, E2E, gates | sintéticos; fixtures Org A/Org B |
| prod | vt-prod | preparado, sin usuarios reales | — (VT-SEC-SDLC-001: nunca datos productivos en dev/test) |

Región primaria: GCP Santiago. Región DR secundaria: decisión pendiente de Sprint 0 (registro P-06).

## 5. Backups y restauración (desde Sprint 0)

- Cloud SQL con backups automáticos + PITR (RPO ≤15 min objetivo).
- **Demostración obligatoria antes de Gate E1-A ampliado / GO-TO-CODE:** restaurar un backup de staging a instancia nueva y validar integridad (VT-SEC-BACK-002). Documentar el runbook en `/docs/runbooks/restore.md`.

## 6. Criterio de cierre (Gate E1-A)

No se aprueba porque "el repositorio existe". Se aprueba con la demo:
**PR → CI → Artifact → Staging → Login → API autorizada → PostgreSQL → RLS → Audit → Logs**, y la prueba específica: *un usuario de Organización A no puede leer un objeto privado de Organización B aunque conozca su ID.*
