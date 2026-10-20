-- #314 grupo 4c (interina I-31, concilio del 15-10-2026) — migración 0114.
--
-- La firma de un indicador no se pisa ni se rehace, AUN SALTÁNDOSE EL API. Se
-- ataca la tabla como el rol de la aplicación con el alcance de plataforma
-- declarado —lo que fija `enPlataforma` tras `@RequirePolicy("platform.admin")`,
-- es decir, la situación «el servicio se equivocó o alguien escribió un UPDATE
-- sin condición de estado»— y, al final, como superusuario.
--
-- Antes de la 0114 el disparador de la 0032 sólo protegía a las `firmada`: una
-- retirada se volvía a firmar con otra identidad (pisando `signed_by` y
-- `signed_at`) y se editaba entera. Sin la 0114 los bloques 3 a 9 no fallan y
-- el 10 aborta: la suite sale roja.
--
-- Datos del seed de desarrollo: identidades …031 (María), …032 (Rodrigo) y
-- …033 (Carla). Las definiciones son propias (ZQ-0114-…): las del catálogo
-- sembrado no se tocan.
-- Para el juez de la puerta: los casos que esta suite da hoy, como mínimo.
-- juez: al menos 11 PASA
\set ON_ERROR_STOP off
\set MARIA  '00000000-0000-4000-8000-000000000031'
\set CARLA  '00000000-0000-4000-8000-000000000033'
BEGIN;

-- Preparación, como superusuario: quién administra la plataforma se fija aquí.
-- María y Carla, las dos: así la segunda firma la intenta alguien con la
-- autoridad, que es el caso que pisaba.
INSERT INTO platform_admin (vt_identity_id) VALUES (:'MARIA') ON CONFLICT DO NOTHING;
INSERT INTO platform_admin (vt_identity_id) VALUES (:'CARLA') ON CONFLICT DO NOTHING;
DELETE FROM indicator_definition WHERE code LIKE 'ZQ-0114-%';
INSERT INTO indicator_definition
  (code, name, formula_numerator, formula_denominator, exclusions, window_label,
   freshness_hours, unit, scope_level, source_ref)
VALUES
  ('ZQ-0114-A', 'Definición de prueba 0114 A', 'nº de cosas', 'nº de casos', 'las de prueba',
   'Mes', 24, 'tasa', 'organizacion', 'prueba 0114'),
  ('ZQ-0114-B', 'Definición de prueba 0114 B', 'nº de cosas', 'nº de casos', 'las de prueba',
   'Mes', 24, 'tasa', 'organizacion', 'prueba 0114');

SET LOCAL ROLE vt_app_runtime;
SELECT set_config('vt.alcance', 'plataforma', true);
SELECT set_config('vt.identity_id', :'MARIA', true);

\echo '=== (1) EL LADO QUE DEBE PASAR: María firma A, que es propuesta ==='
UPDATE indicator_definition
   SET status = 'firmada', signed_by = :'MARIA', signed_at = now()
 WHERE code = 'ZQ-0114-A';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM indicator_definition WHERE code = 'ZQ-0114-A' AND status = 'firmada') THEN
    RAISE EXCEPTION 'A no quedó firmada: el UPDATE no tocó ninguna fila';
  END IF;
END $$;

\echo ''
\echo '=== (2) EL LADO QUE DEBE PASAR: retirar A conserva la firma ==='
UPDATE indicator_definition SET status = 'retirada' WHERE code = 'ZQ-0114-A';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM indicator_definition
                  WHERE code = 'ZQ-0114-A' AND status = 'retirada'
                    AND signed_by = '00000000-0000-4000-8000-000000000031') THEN
    RAISE EXCEPTION 'A no quedó retirada con la firma de María';
  END IF;
END $$;

SELECT set_config('vt.identity_id', :'CARLA', true);

\echo ''
\echo '=== (3) DEBE FALLAR: Carla vuelve a firmar A retirada, con su nombre ==='
SAVEPOINT b3;
UPDATE indicator_definition
   SET status = 'firmada', signed_by = :'CARLA', signed_at = now()
 WHERE code = 'ZQ-0114-A';
ROLLBACK TO b3;

\echo ''
\echo '=== (4) DEBE FALLAR: Carla pisa la firma de A retirada sin cambiarle el estado ==='
SAVEPOINT b4;
UPDATE indicator_definition
   SET signed_by = :'CARLA', signed_at = now()
 WHERE code = 'ZQ-0114-A';
ROLLBACK TO b4;

\echo ''
\echo '=== (5) DEBE FALLAR: devolver A retirada a firmada conservando la firma de María ==='
SAVEPOINT b5;
UPDATE indicator_definition SET status = 'firmada' WHERE code = 'ZQ-0114-A';
ROLLBACK TO b5;

\echo ''
\echo '=== (6) DEBE FALLAR: editar la fórmula de A retirada ==='
SAVEPOINT b6;
UPDATE indicator_definition SET formula_numerator = 'otra cosa' WHERE code = 'ZQ-0114-A';
ROLLBACK TO b6;

\echo ''
\echo '=== (7) DEBE FALLAR: renombrar A retirada ==='
SAVEPOINT b7;
UPDATE indicator_definition SET name = 'Otro nombre' WHERE code = 'ZQ-0114-A';
ROLLBACK TO b7;

\echo ''
\echo '=== (8) DEBE FALLAR: una retirada que nunca se firmó tampoco se firma ==='
UPDATE indicator_definition SET status = 'retirada' WHERE code = 'ZQ-0114-B';
SAVEPOINT b8;
UPDATE indicator_definition
   SET status = 'firmada', signed_by = :'CARLA', signed_at = now()
 WHERE code = 'ZQ-0114-B';
ROLLBACK TO b8;

\echo ''
\echo '=== (9) DEBE FALLAR: el superusuario tampoco vuelve a firmar A retirada ==='
RESET ROLE;
SAVEPOINT b9;
UPDATE indicator_definition
   SET status = 'firmada', signed_by = :'CARLA', signed_at = now()
 WHERE code = 'ZQ-0114-A';
ROLLBACK TO b9;

\echo ''
\echo '=== (10) EL LADO QUE DEBE PASAR: A sigue retirada, con la firma y la fórmula de María ==='
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM indicator_definition
                  WHERE code = 'ZQ-0114-A' AND status = 'retirada'
                    AND signed_by = '00000000-0000-4000-8000-000000000031'
                    AND formula_numerator = 'nº de cosas' AND name = 'Definición de prueba 0114 A') THEN
    RAISE EXCEPTION 'A cambió: la firma de María o su fórmula no son las que se firmaron';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM indicator_definition
                  WHERE code = 'ZQ-0114-B' AND status = 'retirada' AND signed_by IS NULL) THEN
    RAISE EXCEPTION 'B se firmó estando retirada';
  END IF;
END $$;

\echo ''
\echo '=== (11) EL LADO QUE DEBE PASAR: lo de la 0032 sigue igual: una firmada se renombra y se retira ==='
SET LOCAL ROLE vt_app_runtime;
SELECT set_config('vt.identity_id', :'MARIA', true);
INSERT INTO indicator_definition
  (code, name, formula_numerator, window_label, unit, scope_level)
VALUES ('ZQ-0114-C', 'Definición de prueba 0114 C', 'nº de cosas', 'Mes', 'conteo', 'organizacion');
UPDATE indicator_definition SET status = 'firmada', signed_by = :'MARIA', signed_at = now()
 WHERE code = 'ZQ-0114-C';
UPDATE indicator_definition SET name = 'Otro nombre C' WHERE code = 'ZQ-0114-C';
UPDATE indicator_definition SET status = 'retirada' WHERE code = 'ZQ-0114-C';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM indicator_definition
                  WHERE code = 'ZQ-0114-C' AND status = 'retirada' AND name = 'Otro nombre C'
                    AND signed_by = '00000000-0000-4000-8000-000000000031') THEN
    RAISE EXCEPTION 'C no se renombró y retiró como permite la 0032';
  END IF;
END $$;

ROLLBACK;
