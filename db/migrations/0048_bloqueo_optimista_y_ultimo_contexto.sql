-- 0012_optimistic_lock_and_preferences.sql
-- Cierre de brechas B-04 y B-06: persistencia último contexto + optimistic lock.
-- Requisitos: VT-ES-0006 (optimista concurrency), WF-02 (memoria último contexto),
-- B3 §50, B3 §33 (versioning).
-- Ejecutar como vt_migrator.

BEGIN;

-- ========================================================================
-- B-04: Persistencia último contexto utilizado
-- ========================================================================
-- Agregamos last_organization_id a membership: cuando un usuario activa
-- un contexto, se registra; al reabrirse la app, se recupera.

ALTER TABLE membership
  ADD COLUMN last_organization_id uuid REFERENCES organization(id),
  ADD COLUMN last_used_at timestamptz;

CREATE INDEX membership_vt_identity_last_org_idx
  ON membership (vt_identity_id, last_organization_id, last_used_at DESC)
  WHERE last_organization_id IS NOT NULL;

-- ========================================================================
-- B-06: Optimistic lock (version + updated_at trigger)
-- ========================================================================
-- Agregamos columna version a need y challenge; trigger mantiene updated_at.

ALTER TABLE need
  ADD COLUMN version integer NOT NULL DEFAULT 0;

ALTER TABLE challenge
  ADD COLUMN version integer NOT NULL DEFAULT 0;

-- ────────────────────────────────────────────────────────────────────────
-- AQUÍ NO VAN LOS DOS TRIGGERS DE `updated_at`, y no es un descuido.
--
-- Esta migración llega de `origin/main` como su `0012`. Allí traía además
-- `update_need_timestamp()` y `update_challenge_timestamp()`, dos triggers
-- BEFORE UPDATE con esta condición:
--
--     WHEN (OLD.* IS DISTINCT FROM NEW.*)
--
-- Sobre el esquema de main —doce migraciones— aplica. Sobre éste NO, y el
-- motor lo dice literalmente al correr la verificación autoritativa el
-- 08-09-2026 sobre una base recién creada:
--
--     ERROR: BEFORE trigger's WHEN condition cannot reference NEW generated columns
--     LINE 4:   WHEN (OLD.* IS DISTINCT FROM NEW.*)
--     DETAIL: A whole-row reference is used and the table contains generated columns.
--
-- El motivo: `need` y `challenge` tienen columnas GENERATED ALWAYS ... STORED
-- que aquí no existían cuando main escribió esto —`busqueda tsvector` de
-- `0047_busqueda_global.sql`, y `matchable` de
-- `0037_candidato_solo_de_desafio_enviado.sql`—. Una referencia a la fila
-- entera (`NEW.*`) las incluye, y PostgreSQL prohíbe leer una columna generada
-- en la condición de un trigger BEFORE, porque en ese momento aún no está
-- calculada.
--
-- Y como todo esto va en un único BEGIN…COMMIT, no fallaba «el trigger»:
-- fallaba la migración ENTERA y las columnas `version` y `last_organization_id`
-- no llegaban a existir. El síntoma en la aplicación habría sido
-- `column "version" does not exist` en cada guardado de borrador.
--
-- No se arreglan quitando el WHEN: se retiran. Lo único que hacían era poner
-- `updated_at := now()`, y eso ya lo escribe el servicio en cada UPDATE
-- (`need.service.ts` y `challenge.service.ts` lo ponen explícitamente). Un
-- trigger BEFORE sin WHEN, además, pisaría `updated_at` también en las
-- actualizaciones que a propósito no quieren tocarlo.
-- ────────────────────────────────────────────────────────────────────────

COMMIT;
