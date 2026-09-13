# Comentario para Issue #24 H-03 (suite API)

## Corrección: no es 250/250

`pnpm --dir apps/api test` ejecutado 2026-09-09 en este host contra PG `:55432`:

- Test Files 21 passed
- Tests **220 passed (220)**

Los 30 de `spec-acceptance.test.ts` **ya van dentro** de esos 220. Sumarlos otra vez y llamar «tests» a `tsc`/`boundaries` infla el KPI. Criterio de la issue: suite API verde. Cumple: **220/220**.

## Flujo vivo (mismo turno, L-091)

Las route handlers de Next en `apps/web/src/app/api/v1/auth/*` interceptaban el rewrite y el callback BFF devolvía `VT_AUTH_NO_MEMBERSHIP` sin escribir `session` en PostgreSQL. Compose además apuntaba `NEXT_PUBLIC_API_BASE_URL` a `:3001` (cookie en otro origen).

Ahora: `/login` → `/api/v1/auth/login` same-origin → Nest (Google) + `Set-Cookie vt_login` en `:3000`. `GET /api/v1/admin/organizations` anónimo → 401 vía rewrite.

LEDGER L-091. Sin gate APPROVE (CONTRA: Google no se clicó; PKCE in-memory; dos `@Controller("admin")`).

Siguiente usable: #20 C-04 (workflows en la raíz Git).
