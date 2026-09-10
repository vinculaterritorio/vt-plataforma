# PROMPT — Issue #20 C-04 (CI desde raíz Git)

## Problema
Workflows de CI deben ejecutar desde la raíz Git (`F:\Code\VT`) no desde subdirectorio (`vinculaterritorio-repo/`). GitHub Actions no detecta workflows en subdirectorios de la raíz.

## Criterios de aceptación
1. ✅ Workflows bajo `F:\Code\VT\.github\workflows/` (no en subdirectorio)
2. ✅ Working-directory configurado a `vinculaterritorio-repo/` donde corresponda
3. ✅ Suites ejecutadas: ci, tests, contrast, security, swagger-validate
4. ✅ cross-tenant.sql falla con exit ≠ 0 ante violación de RLS
5. ✅ Rama de prueba con ejecuciones reales (evidencia en GitHub Actions)
6. ✅ README o issue enlaza a runs reales

## Workflows requeridos
1. **test.yml** — pnpm test (vitest 220+ tests)
2. **contrast.yml** — pnpm run check:contrast (39/39 AA)
3. **boundaries.yml** — pnpm run boundaries (0 violations)
4. **security.yml** — cross-tenant.sql (RLS verification)
5. **swagger.yml** — swagger-cli validate

## Configuración
- Trigger: push a dev/main, PR
- Node: 18+
- Postgres: docker-compose (si needed)
- Database: vt_dev seed determinista
- PII check: audit_event.detail sin email/nombres

## Rutas clave
- Monorepo: `vinculaterritorio-repo/`
- DDL/Seed: `vinculaterritorio-repo/db/seed-dev.sql`
- Migrations: `vinculaterritorio-repo/db/migrations/`
- Tests: `vinculaterritorio-repo/apps/api/src/*.test.ts`
- Tokens: `vinculaterritorio-repo/packages/ui/src/styles/tokens.css`

## Notas
- P-11/P-12 ya debe estar resuelto (plan GitHub)
- No inventar acciones custom si pnpm scripts bastan
- Documentar cada fallo en issue con enlace a run de Actions
- Evitar secrets en logs (no pushear .env)
