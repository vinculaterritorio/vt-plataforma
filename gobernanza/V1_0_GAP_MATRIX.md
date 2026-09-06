# V1.0 GAP MATRIX

Fecha: 2026-09-05
Estado: primera ejecucion obligatoria (diagnostico A-I)
Convenciones: CONFIRMED, INFERRED, UNKNOWN, PROPOSED

| ID | DOMAIN | REQUIREMENT | CURRENT STATE | EXPECTED STATE | GAP | RISK | PRIORITY | ISSUE |
|---|---|---|---|---|---|---|---|---|
| GAP-001 | CI/CD | pipeline PR completo (lint, typecheck, test, build, security) | Solo SAST/DAST basicos en raiz, sin workflow integral unificado | pipeline unico y bloqueante por PR | falta integracion y quality gates consistentes | regresiones y merges inseguros | P0 | VT-CI-001 |
| GAP-002 | Tenancy | aislamiento tenant en runtime API | RLS en SQL CONFIRMED; runtime mixto con mocks en partes del flujo INFERRED | aislamiento validado en 100% endpoints dominio | falta prueba E2E negativa completa por endpoint | fuga cross-tenant (BOLA/IDOR) | P0 | VT-SEC-001 |
| GAP-003 | Auth | ciclo completo identidad (invite, reset, suspensión, sesiones) | login/callback/logout y session disponibles; ciclo completo incompleto | ciclo de identidad completo y auditado | faltan flujos de invitacion/recuperacion/MFA | secuestro de cuentas y soporte manual | P0 | VT-IAM-001 |
| GAP-004 | MFA | TOTP compatible Google Authenticator | MISSING (no evidencia de TOTP productivo) | enrollment, challenge, recovery, reset controlado | falta implementacion end-to-end | acceso privilegiado sin segunda capa | P0 | VT-IAM-002 |
| GAP-005 | Authorization | modelo explicito rol-permiso-scope-resource | PolicyGuard CONFIRMED; cobertura de permisos parcial | matriz completa accion-recurso-scope | faltan permisos granulares y pruebas negativas completas | privilegios excesivos | P0 | VT-IAM-003 |
| GAP-006 | Super Admin | consola autogestionable completa | hay endpoints admin y act-as CONFIRMED, cobertura parcial | operaciones criticas completas por UI+API+audit | faltan modulos de operacion integral | dependencia de DB manual | P1 | VT-ADM-001 |
| GAP-007 | Audit | auditoria completa sensible sin PII | audit_event y auth_event CONFIRMED; cobertura parcial en acciones | trazabilidad total en acciones criticas | faltan eventos de algunos flujos y estandarizacion taxonomia | no repudio debil | P0 | VT-SEC-002 |
| GAP-008 | API | inventario y contrato consistente endpoint-level | OpenAPI valida CONFIRMED; docs API operativas parciales | inventario formal METHOD/PATH/AUTH/TENANT/VALIDATION | falta documento operativo completo | drift FE/BE y errores de integracion | P1 | VT-API-001 |
| GAP-009 | Frontend | experiencia por rol + estados + seguridad UX | base Next.js y rutas protegidas CONFIRMED | cobertura UX por rol y flujos faltantes | faltan pantallas/estados para modulos clave | deuda UX y errores de operacion | P1 | VT-FE-001 |
| GAP-010 | Docs | corpus minimo de arquitectura/seguridad/DB/deploy | alto faltante en docs raiz CONFIRMED | corpus minimo completo y versionado | gap documental estructural | onboarding lento y decisiones ambiguas | P0 | VT-DOC-001 |
| GAP-011 | Cloudflare | DNS/TLS/WAF/rate-limit documentado y aplicado | UNKNOWN (sin evidencia en repo) | configuracion baseline y runbook | falta evidencia y documentacion operativa | exposicion edge no controlada | P1 | VT-OPS-001 |
| GAP-012 | Vercel | separacion dev/preview/prod + hardening | vercel.json minimo CONFIRMED; estrategia operacional parcial | estandares de ambientes y rollback | faltan guias y validacion completa | despliegues riesgosos | P1 | VT-OPS-002 |
| GAP-013 | Database | ownership por tabla + ERD + migraciones gobernadas | migraciones 0001-0010 CONFIRMED; ERD operativo no consolidado | esquema documentado y trazado a requisitos | faltan docs schema/erd/migrations | cambios de datos sin trazabilidad suficiente | P1 | VT-DB-001 |
| GAP-014 | Testing | matriz ROLE x ACTION x RESOURCE automatizada | pruebas unit/integration y SQL presentes, cobertura heterogenea | matriz automatizada como gate CI | falta consolidacion de matriz y cobertura negativa | falsos positivos de calidad | P0 | VT-QA-001 |
| GAP-015 | Observability | logs estructurados + metricas + healthchecks | parcial INFERRED | observabilidad base por servicio | faltan runbooks y metricas operacionales minimas | deteccion tardia de incidentes | P2 | VT-OPS-003 |

## Priorizacion recomendada (desbloqueo)
1. VT-SEC-001 + VT-QA-001 (aislamiento real con pruebas negativas en runtime).
2. VT-IAM-001 + VT-IAM-003 (identidad/autorizacion de base completa).
3. VT-IAM-002 (MFA TOTP para roles privilegiados).
4. VT-CI-001 + VT-DOC-001 (gates y evidencia estable).
