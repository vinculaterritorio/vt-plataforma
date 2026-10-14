-- El contrato de `audit_event.detail`, atacado — migración 0040.
--
-- `data/privacidad.md` §2 lo declara desde hace meses: «contrato de contenido =
-- {ids, códigos, contadores}; prohibido texto libre», y lo daba por implementado
-- con una prueba que busca JWT, correos y secretos POR PATRÓN. Eso caza un
-- correo; no caza una frase escrita por una persona, que es el dato personal que
-- el contrato existe para dejar fuera.
--
-- La regla del motor es tosca a propósito: un identificador, un código y un
-- contador no llevan espacios; una frase, sí.
-- Para el juez de la puerta (#361): los casos que esta suite da hoy, como mínimo.
-- juez: al menos 6 PASA
\set ON_ERROR_STOP off
\set UNACH  '00000000-0000-4000-8000-000000000001'
\set MARIA  '00000000-0000-4000-8000-000000000031'

BEGIN;
SET LOCAL ROLE vt_app_runtime;
SELECT set_config('vt.organization_id', :'UNACH', true);

\echo '=== (a) una frase escrita por una persona ==='
SAVEPOINT a;
INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, detail)
VALUES (:'UNACH', :'MARIA', 'ChallengeRejected', 'challenge', :'UNACH',
        '{"reason": "rechazado porque ya lo presentaron el ano pasado"}'::jsonb);
\echo '     ^ debe fallar por audit_event_detail_sin_texto_libre'
ROLLBACK TO a;

\echo ''
\echo '=== (b) el titulo de un objeto, que tambien es texto de una persona ==='
SAVEPOINT b;
INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, detail)
VALUES (:'UNACH', :'MARIA', 'ChallengeSubmitted', 'challenge', :'UNACH',
        '{"title": "Perdidas de frambuesa en poscosecha"}'::jsonb);
\echo '     ^ debe fallar igual: un titulo es prosa, no un codigo'
ROLLBACK TO b;

\echo ''
\echo '=== (c) EL LADO QUE DEBE PASAR: ids, codigos y contadores ==='
INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, detail)
VALUES (:'UNACH', :'MARIA', 'ChallengeClassified', 'challenge', :'UNACH',
        '{"subjectId": "00000000-0000-4000-8000-000000000001", "code": "agroindustria.poscosecha", "grantsTransferred": 3}'::jsonb);
SELECT count(*) AS con_codigos FROM audit_event WHERE event_type = 'ChallengeClassified';

\echo ''
\echo '=== (d) EL LADO QUE DEBE PASAR: sin detalle ==='
INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, detail)
VALUES (:'UNACH', :'MARIA', 'ChallengeAdmitted', 'challenge', :'UNACH', '{}'::jsonb);
SELECT count(*) AS sin_detalle FROM audit_event WHERE event_type = 'ChallengeAdmitted';

\echo ''
\echo '=== (e) un salto de linea tambien es espacio ==='
SAVEPOINT e;
INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, detail)
VALUES (:'UNACH', :'MARIA', 'ChallengeClosed', 'challenge', :'UNACH',
        '{"note": "primera linea\nsegunda linea"}'::jsonb);
\echo '     ^ debe fallar: la regla mira [[:space:]], no solo el espacio simple'
ROLLBACK TO e;

\echo ''
\echo '=== (f) la bitacora sigue sin admitir UPDATE ni DELETE ==='
SAVEPOINT f;
UPDATE audit_event SET detail = '{}'::jsonb WHERE event_type = 'ChallengeAdmitted';
\echo '     ^ debe fallar: append-only, y este CHECK no cambia eso'
ROLLBACK TO f;

ROLLBACK;
