# DOCS_GAP_ANALYSIS

Fecha: 2026-09-05
Base evaluada: raiz del repositorio + vinculaterritorio-repo/docs
Criterio: CONFIRMED (existe), PARTIAL (existe pero incompleto), MISSING (no existe)

| DOCUMENTO OBJETIVO | ESTADO | COBERTURA | DESACTUALIZADO | FALTANTES | ACCION | ISSUE RELACIONADA |
|---|---|---|---|---|---|---|
| README.md | CONFIRMED | Alta para estado general | Parcial (claims historicos pueden divergir de runtime actual) | estado operativo semanal | agregar bloque de estado operativo y riesgos abiertos | VT-DOC-001 |
| docs/architecture/overview.md | MISSING | 0% | N/A | documento completo | crear | VT-DOC-002 |
| docs/architecture/system-context.md | MISSING | 0% | N/A | documento completo | crear | VT-DOC-003 |
| docs/architecture/frontend.md | MISSING | 0% | N/A | rutas, guards UI, contratos FE | crear | VT-DOC-004 |
| docs/architecture/backend.md | MISSING | 0% | N/A | modulos, capas, guardas, errores | crear | VT-DOC-005 |
| docs/architecture/api.md | MISSING | 0% | N/A | inventario endpoint por endpoint | crear | VT-DOC-006 |
| docs/architecture/data-model.md | MISSING | 0% | N/A | ownership por tabla, FKs, constraints | crear | VT-DOC-007 |
| docs/architecture/multi-tenancy.md | MISSING | 0% | N/A | modelo de scopes y aislamiento | crear | VT-DOC-008 |
| docs/security/authentication.md | MISSING | 0% | N/A | flujo login/logout/callback/session | crear | VT-DOC-009 |
| docs/security/authorization.md | MISSING | 0% | N/A | RBAC/ABAC, PolicyGuard, matriz rol-accion | crear | VT-DOC-010 |
| docs/security/mfa.md | MISSING | 0% | N/A | estrategia TOTP y recovery | crear | VT-DOC-011 |
| docs/security/rls.md | MISSING | 0% | N/A | politicas por tabla y pruebas negativas | crear | VT-DOC-012 |
| docs/security/threat-model.md | MISSING | 0% | N/A | amenazas y mitigaciones | crear | VT-DOC-013 |
| docs/security/secrets.md | MISSING | 0% | N/A | manejo de secretos por entorno | crear | VT-DOC-014 |
| docs/security/audit.md | MISSING | 0% | N/A | taxonomia eventos + retencion | crear | VT-DOC-015 |
| docs/database/schema.md | MISSING | 0% | N/A | descripcion funcional del schema | crear | VT-DOC-016 |
| docs/database/migrations.md | MISSING | 0% | N/A | estrategia y orden de migraciones | crear | VT-DOC-017 |
| docs/database/erd.md | MISSING | 0% | N/A | ERD actualizado | crear | VT-DOC-018 |
| docs/deployment/vercel.md | MISSING | 0% | N/A | entornos, variables, dominios, rollback | crear | VT-DOC-019 |
| docs/deployment/cloudflare.md | MISSING | 0% | N/A | DNS/TLS/WAF/rate limit | crear | VT-DOC-020 |
| docs/deployment/supabase.md | MISSING | 0% | N/A | uso real de Supabase (si aplica) | crear o marcar no-aplica justificado | VT-DOC-021 |
| docs/operations/super-admin.md | MISSING | 0% | N/A | runbook de consola y operaciones criticas | crear | VT-DOC-022 |
| docs/operations/user-management.md | MISSING | 0% | N/A | ciclo de vida de usuario | crear | VT-DOC-023 |
| docs/operations/tenant-management.md | MISSING | 0% | N/A | altas/bajas/act-as/soporte | crear | VT-DOC-024 |
| docs/operations/backup-recovery.md | MISSING | 0% | N/A | backup, restore, pruebas | crear | VT-DOC-025 |
| docs/development/setup.md | MISSING | 0% | N/A | setup unico consolidado | crear | VT-DOC-026 |
| docs/development/contributing.md | MISSING | 0% | N/A | convenciones, branch, PR, gates | crear | VT-DOC-027 |
| docs/development/testing.md | MISSING | 0% | N/A | matriz de pruebas y comandos oficiales | crear | VT-DOC-028 |
| docs/api/ | PARTIAL | Postman y pentesting basico | Si | contrato operativo endpoint-level | complementar y alinear con OpenAPI | VT-DOC-029 |
| CHANGELOG.md | MISSING | 0% | N/A | historial de cambios versionado | crear | VT-DOC-030 |

## Evidencia existente util reutilizable
- docs/api/* (colecciones y guias)
- docs/iam/README.md
- docs/operaciones/DEPLOYMENT-LOCAL-GUIA.md
- vinculaterritorio-repo/docs/adr/*
- vinculaterritorio-repo/docs/auth0-google-setup.md
- vinculaterritorio-repo/docs/DEPLOY_LOCAL.md
- vinculaterritorio-repo/docs/entorno-local.md

## Prioridad inicial de cierre
1. Arquitectura base (overview, backend, frontend, data-model, multi-tenancy).
2. Seguridad base (authentication, authorization, rls, audit, secrets).
3. Operacion y despliegue (vercel, cloudflare, super-admin, backup-recovery).
4. Desarrollo (setup, testing, contributing) y changelog.
