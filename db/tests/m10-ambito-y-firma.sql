-- VT-TST-SEC-TEN-006 (P0): «probar aislamiento cross-tenant en analitica». Es
-- donde mas tienta agregar de mas: una medicion que cruza organizaciones sin
-- decirlo parece un total y es una fuga.
-- Para el juez de la puerta (#361): los casos que esta suite da hoy, como mínimo.
-- juez: al menos 12 PASA
\set ON_ERROR_STOP off
\set UNACH    '00000000-0000-4000-8000-000000000001'
\set AGRICOLA '00000000-0000-4000-8000-000000000004'
\set IDENT    '00000000-0000-4000-8000-000000000031'
BEGIN;
-- Desde la 0079 (#300, decisión del dueño del 06-10-2026) `indicator_definition` lleva RLS
-- forzada: firmar una definición exige el alcance de plataforma verificado
-- contra `platform_admin`. Quién administra se fija aquí, como superusuario,
-- antes de bajar al rol de la aplicación; los bloques de firma (h, i, j)
-- declaran el alcance, que es lo que hace `enPlataforma` en el API.
INSERT INTO platform_admin (vt_identity_id) VALUES (:'IDENT') ON CONFLICT DO NOTHING;
SET LOCAL ROLE vt_app_runtime;
SELECT set_config('vt.organization_id', :'UNACH', true);

\echo '=== (a) una medicion de organizacion contra una definicion de PLATAFORMA ==='
SAVEPOINT a;
INSERT INTO indicator_measurement
  (definition_id, scope_level, organization_id, period_start, period_end, value, source)
SELECT id, 'organizacion', :'UNACH', '2026-08-01', '2026-08-31', 42, 'consulta SQL'
  FROM indicator_definition WHERE code = 'M-01';
\echo '     ^ debe fallar: M-01 es de plataforma (clave foranea compuesta)'
ROLLBACK TO a;

\echo ''
\echo '=== (b) EL LADO QUE DEBE PASAR: misma definicion, mismo nivel ==='
INSERT INTO indicator_measurement
  (definition_id, scope_level, organization_id, period_start, period_end, value, denominator, sample_size, source, created_by)
SELECT id, 'organizacion', :'UNACH', '2026-08-01', '2026-08-31', 12, NULL, 12, 'consulta SQL sobre need', :'IDENT'
  FROM indicator_definition WHERE code = 'M-03';
SELECT count(*) AS medicion_creada FROM indicator_measurement;

\echo ''
\echo '=== (c) medicion de plataforma que senala una organizacion ==='
SAVEPOINT c;
INSERT INTO indicator_measurement
  (definition_id, scope_level, organization_id, period_start, period_end, value, source)
SELECT id, 'plataforma', :'UNACH', '2026-08-01', '2026-08-31', 5, 'consulta'
  FROM indicator_definition WHERE code = 'M-01';
\echo '     ^ debe fallar por indicator_measurement_ambito_coherente'
ROLLBACK TO c;

\echo ''
\echo '=== (d) medicion de organizacion SIN organizacion ==='
SAVEPOINT d;
INSERT INTO indicator_measurement
  (definition_id, scope_level, period_start, period_end, value, source)
SELECT id, 'organizacion', '2026-08-01', '2026-08-31', 5, 'consulta'
  FROM indicator_definition WHERE code = 'M-03';
\echo '     ^ debe fallar igual: el ambito viaja con la medicion'
ROLLBACK TO d;

\echo ''
\echo '=== (e) medicion sin fuente ==='
SAVEPOINT e;
INSERT INTO indicator_measurement
  (definition_id, scope_level, organization_id, period_start, period_end, value, source)
SELECT id, 'organizacion', :'UNACH', '2026-09-01', '2026-09-30', 5, '  '
  FROM indicator_definition WHERE code = 'M-03';
\echo '     ^ debe fallar por indicator_measurement_fuente_no_vacia'
ROLLBACK TO e;

\echo ''
\echo '=== (f) ventana al reves ==='
SAVEPOINT f;
INSERT INTO indicator_measurement
  (definition_id, scope_level, organization_id, period_start, period_end, value, source)
SELECT id, 'organizacion', :'UNACH', '2026-09-30', '2026-09-01', 5, 'consulta'
  FROM indicator_definition WHERE code = 'M-03';
\echo '     ^ debe fallar por indicator_measurement_ventana_coherente'
ROLLBACK TO f;

\echo ''
\echo '=== (g) la misma definicion medida dos veces para la misma ventana ==='
SAVEPOINT g;
INSERT INTO indicator_measurement
  (definition_id, scope_level, organization_id, period_start, period_end, value, source)
SELECT id, 'organizacion', :'UNACH', '2026-08-01', '2026-08-31', 99, 'otra consulta'
  FROM indicator_definition WHERE code = 'M-03';
\echo '     ^ debe fallar: dos calculos del mismo mes se sumarian y doblarian la cifra'
ROLLBACK TO g;

-- Los tres bloques de firma van con la autoridad de plataforma declarada. Sin
-- ella el UPDATE no falla: no toca ninguna fila, y (h) e (i) dejarían de medir
-- sus CHECK mientras (j) pasaría sin haber firmado nada.
SELECT set_config('vt.alcance', 'plataforma', true);
SELECT set_config('vt.identity_id', :'IDENT', true);

\echo ''
\echo '=== (h) firmar una definicion SIN decir quien ==='
SAVEPOINT h;
UPDATE indicator_definition SET status = 'firmada' WHERE code = 'M-03';
\echo '     ^ debe fallar por indicator_definition_firma_coherente'
ROLLBACK TO h;

\echo ''
\echo '=== (i) firmar una definicion INCOMPLETA ==='
SAVEPOINT i;
UPDATE indicator_definition
   SET formula_numerator = NULL, status = 'firmada', signed_by = :'IDENT', signed_at = now()
 WHERE code = 'M-03';
\echo '     ^ debe fallar por indicator_definition_firma_completa'
ROLLBACK TO i;

\echo ''
\echo '=== (j) EL LADO QUE DEBE PASAR: firmar completa y con responsable ==='
UPDATE indicator_definition
   SET status = 'firmada', signed_by = :'IDENT', signed_at = now()
 WHERE code = 'M-03';
SELECT code, status, signed_by IS NOT NULL AS con_responsable
  FROM indicator_definition WHERE code = 'M-03';
-- Que haya pasado DE VERDAD: con RLS, un UPDATE sin autoridad son cero filas y
-- ningún error, y este bloque se daría por bueno sin firmar nada.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM indicator_definition WHERE code = 'M-03' AND status = 'firmada') THEN
    RAISE EXCEPTION 'M-03 no quedó firmada: la firma no tocó ninguna fila';
  END IF;
END $$;
SELECT set_config('vt.alcance', '', true);
SELECT set_config('vt.identity_id', '', true);

\echo ''
\echo '=== (k) RLS: Agricola NO ve la medicion de UnACh ==='
SELECT set_config('vt.organization_id', :'AGRICOLA', true);
SELECT count(*) AS visibles_para_agricola FROM indicator_measurement;

-- (l) y (m), corregidos el 14-10-2026 (#363). Hasta entonces el (l) se llamaba
-- «pero SI veria una de plataforma» y anotaba «ojo: la escritura de plataforma
-- pasa porque la politica propia no la cubre». El motor la RECHAZA, y el rechazo,
-- fuera de un SAVEPOINT, abortaba la transacción: el SELECT del (l) y el UPDATE
-- entero del (m) sólo daban «current transaction is aborted». Ninguno de los dos
-- tenía una expectativa que el juez pudiera leer, y la suite daba «10 de 10
-- bloques»: el (m) no había medido nada nunca.
--
-- Qué debe pasar en el (l) lo dice la 0015 (`0015_indicadores.sql`, políticas 2 y
-- 3 de `indicator_measurement`): una cifra de plataforma se escribe SÓLO sin
-- inquilino fijado —la calcula un proceso por lotes que no actúa a nombre de
-- nadie—; desde el contexto de una organización, nunca, «o cualquier institución
-- podría publicar una cifra a nombre de toda la plataforma». Es lo que hace el
-- motor, y es la opción más protectora: el bloque lo exige.
--
-- Lo que el título de antes prometía —que Agrícola SÍ ve una medición de
-- plataforma (política 2)— no lo mide esta suite: aquel SELECT nunca llegó a
-- correr, y para medirlo hace falta escribir la medición sin inquilino.
\echo ''
\echo '=== (l) DEBE FALLAR: desde una organizacion no se escribe una medicion de plataforma ==='
SELECT set_config('vt.organization_id', :'UNACH', true);
SAVEPOINT l;
INSERT INTO indicator_measurement
  (definition_id, scope_level, period_start, period_end, value, source)
SELECT id, 'plataforma', '2026-08-01', '2026-08-31', 5, 'consulta de plataforma'
  FROM indicator_definition WHERE code = 'M-01';
\echo '     ^ la de plataforma solo se escribe sin inquilino (0015, politica 3)'
ROLLBACK TO l;

\echo ''
\echo '=== (m) DEBE FALLAR EN SILENCIO: Agricola intenta ESCRIBIR sobre la medicion de UnACh ==='
SELECT set_config('vt.organization_id', :'AGRICOLA', true);
UPDATE indicator_measurement SET value = 999 WHERE organization_id = :'UNACH';
\echo '     ^ debe decir UPDATE 0: la medicion de UnACh no existe para Agricola'

ROLLBACK;
