-- =============================================================================
-- M12 — El registro de uso de IA, atacado por los dos lados.
--
-- Un registro de gasto que se puede editar no es un registro de gasto. Y un
-- consumo desconocido no es un consumo cero: la diferencia entre NULL y 0 es la
-- diferencia entre «no lo sabemos» y «no costo nada», y solo una de las dos se
-- puede sumar.
-- =============================================================================
\set ON_ERROR_STOP off
\set UNACH '00000000-0000-4000-8000-000000000001'
\set AGRI  '00000000-0000-4000-8000-000000000004'
\set IDENT '00000000-0000-4000-8000-000000000031'
\set I1    'a1000000-0000-4000-8000-000000000001'

BEGIN;
SET LOCAL ROLE vt_app_runtime;
SELECT set_config('vt.organization_id', :'UNACH', true);

\echo '=== (1) EL LADO QUE DEBE PASAR: una llamada con su consumo ==='
INSERT INTO ai_interaction (id, organization_id, requested_by, purpose, subject_type,
                            provider, model, outcome,
                            prompt_tokens, output_tokens, total_tokens, latency_ms)
VALUES (:'I1', :'UNACH', :'IDENT', 'estructurar_necesidad', 'need',
        'gemini', 'gemini-2.5-flash-lite', 'ok', 812, 143, 955, 1840);
SELECT provider, model, total_tokens FROM ai_interaction WHERE id = :'I1';

\echo ''
\echo '=== (2) EL LADO QUE DEBE PASAR: una caida, sin consumo conocido ==='
INSERT INTO ai_interaction (organization_id, requested_by, purpose, subject_type,
                            provider, model, outcome, latency_ms)
VALUES (:'UNACH', :'IDENT', 'estructurar_necesidad', 'need',
        'gemini', 'gemini-2.5-flash-lite', 'no_disponible', 20000);
SELECT outcome, total_tokens IS NULL AS consumo_desconocido
  FROM ai_interaction WHERE outcome = 'no_disponible';
\echo '     ^ NULL, no cero: no lo sabemos'

\echo ''
\echo '=== (3) DEBE FALLAR: corregir lo ya registrado ==='
SAVEPOINT s3;
UPDATE ai_interaction SET total_tokens = 1 WHERE id = :'I1';
\echo '     ^ sin permiso de UPDATE: si una llamada salio cara, eso es justo lo'
\echo '       que hay que poder mirar en tres meses'
ROLLBACK TO s3;

\echo ''
\echo '=== (4) DEBE FALLAR: borrarlo ==='
SAVEPOINT s4;
DELETE FROM ai_interaction WHERE id = :'I1';
ROLLBACK TO s4;

\echo ''
\echo '=== (5) DEBE FALLAR: un desenlace inventado ==='
SAVEPOINT s5;
INSERT INTO ai_interaction (organization_id, purpose, subject_type, provider, model, outcome)
VALUES (:'UNACH', 'estructurar_necesidad', 'need', 'gemini', 'x', 'mas_o_menos');
ROLLBACK TO s5;

\echo ''
\echo '=== (6) DEBE FALLAR: un consumo negativo ==='
SAVEPOINT s6;
INSERT INTO ai_interaction (organization_id, purpose, subject_type, provider, model, outcome,
                            total_tokens)
VALUES (:'UNACH', 'estructurar_necesidad', 'need', 'gemini', 'x', 'ok', -5);
\echo '     ^ un negativo contamina cualquier suma posterior'
ROLLBACK TO s6;

\echo ''
\echo '=== (7) La otra organizacion no ve lo que gasto esta ==='
SELECT set_config('vt.organization_id', :'AGRI', true);
SELECT count(*) AS ve_el_gasto_ajeno FROM ai_interaction WHERE id = :'I1';
\echo '     ^ 0: cuanto gasta una institucion en IA es cosa suya'

ROLLBACK;
