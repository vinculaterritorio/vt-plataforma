-- Migración 0070: retirar la unicidad (persona, contexto) de vt_session.
-- #250 revierte #202 (migración 0065). Opción A, elegida por el dueño.
--
-- Por qué se retira
--
-- 0065 añadió UNIQUE (vt_identity_id, active_membership_id) sin excluir las
-- sesiones revocadas. Pero vt_session CONSERVA las filas revocadas como
-- evidencia —una sesión no se borra, se revoca (REVOCAR en
-- packages/auth/src/session.service.ts; vt_app_runtime no tiene DELETE)—. Con
-- la constraint puesta, una sesión cerrada por logout con el contexto M impide
-- para siempre que otra sesión de la misma persona vuelva a fijar M: duplicate
-- key → 500 al reingresar. Medido en la base desechable de la puerta.
--
-- Tampoco es verdad la premisa de #202 («la app asume unicidad»): la app admite
-- varias sesiones vivas por persona —dos navegadores o dos dispositivos en el
-- mismo contexto—, y al cambiar de contexto `rotar` crea la sesión nueva con el
-- contexto copiado ANTES de revocar la vieja. Ninguna spec exige la regla.
--
-- Por qué una migración nueva y no editar 0065
--
-- 0065 puede estar aplicada en alguna base. Consultado en sólo lectura el
-- 28-09-2026: producción (`vt`) y `vt_dev` NO la tienen; las bases que la
-- puerta construye desde cero, sí. Por eso esto es idempotente: `IF EXISTS`
-- deja la base igual si la constraint nunca llegó a crearse.

BEGIN;

ALTER TABLE vt_session
  DROP CONSTRAINT IF EXISTS vt_session_identity_context_unique;

COMMIT;
