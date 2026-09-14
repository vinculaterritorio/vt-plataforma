# Deploy local VS-01 — configuración aplicada

**Fecha:** 2026-08-31 · **Máquina:** win32 (sin Docker/WSL) · **Contexto:** T-03 (G-T-03) — dominio sobre PostgreSQL real.
Este documento registra exactamente lo que está instalado y cómo operarlo. Nada de esto es producción (deploy productivo = Vercel, P-25 residual para el host PG).

## Topología

| Servicio | Puerto | Qué es | Cómo arranca |
|---|---|---|---|
| vt-web (Next.js dev) | `3000` | UI; proxea `/api/v1/*` → `:3001` (`next.config.js`) | `npx next dev -p 3000` en `apps/web` |
| vt-api (NestJS) | `3001` | API REST del slice | `pnpm --dir apps/api exec tsx src/main.ts` (desde `vinculaterritorio-repo/`) |
| Mock OIDC | `9090` | IdP local de desarrollo (RFC 7636 PKCE); lo levanta `main.ts` automáticamente en development | — (embebido en vt-api) |
| PostgreSQL 18.1 | `55432` | Base `vt_dev` con RLS FORCE | ver §PostgreSQL |

Flujo de login dev: navegador → `:3000/login` → `/api/v1/auth/login` (proxy a `:3001`) → `:9090/authorize` → callback `:3001/api/v1/auth/callback` → cookie `vt_sid` HttpOnly → redirect a `:3000/`.

## PostgreSQL portable (instalado en esta máquina)

Binarios oficiales EDB **PostgreSQL 18.1**, instalación **user-space** (sin admin, sin servicio, reversible borrando `F:\tools`):

- Binarios: `F:\tools\pgsql\bin\` · Datadir: `F:\tools\pgdata` · Log: `F:\tools\pg.log` · Auth local: trust (solo dev).
- Arrancar / parar / estado:
  ```
  F:\tools\pgsql\bin\pg_ctl -D "F:\tools\pgdata" -o "-p 55432" -l "F:\tools\pg.log" start|stop|status
  ```
- psql: `F:\tools\pgsql\bin\psql -h 127.0.0.1 -p 55432 -U vt_app -d vt_dev`

**Objetos creados (bootstrap, 2026-08-31):**
```sql
CREATE ROLE vt_migrator LOGIN CREATEROLE;      -- corre migraciones; dueño de vt_dev
CREATE ROLE vt_app LOGIN NOBYPASSRLS;          -- login de la aplicación
CREATE DATABASE vt_dev OWNER vt_migrator;
-- tras aplicar 0001..0003 (que crea vt_app_runtime NOLOGIN NOBYPASSRLS):
GRANT vt_app_runtime TO vt_app;
GRANT SELECT ON active_membership TO vt_app_runtime;  -- DEUDA T03-F1: debe formalizarse en migración 0004
```
Migraciones aplicadas **tal cual**: `db/migrations/0001..0003` como `vt_migrator`. Seed: `db/seed-dev.sql` (corpus literal `data/roles.md` §3; idempotente).

## Variables de entorno relevantes (defaults dev en código; nada secreto)

- `DATABASE_URL` → default `postgresql://vt_app@127.0.0.1:55432/vt_dev` (`packages/auth/src/db.ts`; el entorno del proceso gana).
- `OIDC_REDIRECT_URI` → default `http://localhost:3001/api/v1/auth/callback` · `APP_BASE_URL` → default `http://localhost:3000`.
- Referencia completa: `docs/operaciones/VARIABLES-DE-ENTORNO.md`. El `.env` de la raíz es la única fuente (`CLAUDE.md`); sigue pendiente la rotación de credenciales del dueño (H-2, #16).

## Usuarios de prueba (seed = corpus C1 Ñuble/Biobío)

| Persona | Membresías (rol) | Datos visibles |
|---|---|---|
| María Fuentes (sub mock `google-oauth2\|123456`) | UnACh (`gestor_institucional`) · ST Ñuble (`gestor_regional`) · Consultora Andes SpA **revocada** (activar → 403) | UnACh: need «Pérdidas post-cosecha…» (San Carlos). ST Ñuble: lista vacía |
| Rodrigo Pérez | Agrícola Las Vegas Ltda. (`representante_empresarial`) | need «Trazabilidad de origen en miel» (Quillón) |
| Carla Muñoz | UBB (`gestor_institucional`) | lista vacía |

**Selector de persona (dev):** al pulsar «Acceder» sin `login_hint`, el mock OIDC muestra la página «Quién ingresa» con las tres personas del corpus — elige y entras como esa identidad (L-057). Los subs son los del seed (`google-oauth2|123456`, `mock-oidc|user-rodrigo-perez`, `mock-oidc|user-carla-munoz`).

## Qué se puede probar hoy en el navegador (validado L-057)

Login OAuth con selector de persona → elegir/cambiar contexto (chip con Etiqueta UI del rol; sin contexto, botón «Elegir contexto») → lista de necesidades por tenant (RLS real) → **detalle con historial de auditoría** → **crear necesidad en `/needs/new`** (borrador privado; evento NeedCreated) → aislamiento por ID directo (need ajena → «no existe o no está disponible»). **Sin pantalla todavía** (endpoints sí existen): edición del borrador y panel IA (T-08), conversión a desafío (T-09).

## Límites conocidos del entorno dev

- Sesión y PKCE en Map **in-process**: reiniciar la API invalida sesiones; en Vercel serverless no sobrevive (P-25 residual; alternativa sin Redis = decisión ARQ).
- La firma del JWT del mock no se verifica fuera de production (CB-4 → A6).
- La sonda de pruebas puede mutar datos del seed (T03-F4); para estado prístino: `DROP DATABASE vt_dev` + recrear + migrar + seed.

## Inspección administrativa de la BD (R2-F1 — léelo antes de declarar «tabla vacía»)

`need`, `challenge` y `audit_event` tienen **FORCE RLS**: también aplican a `vt_migrator`. Sin `set_config('vt.organization_id', …)` cualquier SELECT devuelve **0 filas aunque haya cientos** (fallo seguro, ADR-042). Para inspección global usa `-U postgres` (superusuario, BYPASSRLS) o fija el contexto en la transacción. Este efecto cegó a dos auditores en G-R-2 e hizo parecer un barrido de datos que nunca ocurrió.
