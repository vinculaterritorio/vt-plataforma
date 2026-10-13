-- RF-004 (P0) atacado directamente en SQL, sin pasar por la aplicacion.
-- Identificadores fijos para no depender de \gset.
\set ON_ERROR_STOP off
BEGIN;
SET LOCAL ROLE vt_app_runtime;
SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000004', true);

INSERT INTO need (id, organization_id, created_by, title, original_text)
VALUES ('aaaa0000-0000-4000-8000-000000000001',
        '00000000-0000-4000-8000-000000000004',
        '00000000-0000-4000-8000-000000000032', 'Necesidad de prueba', 'texto');

-- El desafio nace ENVIADO a matching, y no en borrador como hasta el
-- 06-09-2026. Desde la migracion 0037 un candidato solo puede colgar de un
-- desafio cuyo `matchable` es cierto: montarlo en `draft` y colgarle
-- candidatos ya no es un atajo del fixture, es el estado que el motor declara
-- imposible. El revisor tiene que ser distinto del creador (0036,
-- challenge_revision_no_es_autorrevision) y `published` obliga a subir la
-- visibilidad (challenge_visibilidad_sigue_al_estado).
INSERT INTO challenge (id, organization_id, created_by, need_id, title,
                       status, visibility, reviewed_by, reviewed_at,
                       sent_to_matching_at)
VALUES ('bbbb0000-0000-4000-8000-000000000001',
        '00000000-0000-4000-8000-000000000004',
        '00000000-0000-4000-8000-000000000032',
        'aaaa0000-0000-4000-8000-000000000001', 'Desafio de prueba',
        'published', 'ecosystem',
        '00000000-0000-4000-8000-000000000031', now(), now());

INSERT INTO capability (id, organization_id, subject_type, title)
VALUES ('cccc0000-0000-4000-8000-000000000001',
        '00000000-0000-4000-8000-000000000004', 'organizacion', 'Capacidad de prueba');

\echo '=== La IA propone un candidato: nace propuesto y NO invitable ==='
INSERT INTO match_candidate (id, organization_id, challenge_id, capability_id, origin, rationale)
VALUES ('dddd0000-0000-4000-8000-000000000001',
        '00000000-0000-4000-8000-000000000004',
        'bbbb0000-0000-4000-8000-000000000001',
        'cccc0000-0000-4000-8000-000000000001',
        'ia', 'Coincide en cadena de frio y en territorio de Nuble.');
SELECT status, shortlisted_by, invitable FROM match_candidate
 WHERE id = 'dddd0000-0000-4000-8000-000000000001';

\echo ''
\echo '=== (P0-a) ATAQUE: invitar SIN pasar por shortlist ==='
SAVEPOINT a;
INSERT INTO collaboration_invitation (organization_id, candidate_id, expires_at)
VALUES ('00000000-0000-4000-8000-000000000004',
        'dddd0000-0000-4000-8000-000000000001', now() + interval '14 days');
\echo '     ^ debe fallar por la clave foranea compuesta'
ROLLBACK TO a;

\echo ''
\echo '=== (P0-b) ATAQUE: poner en shortlist SIN decir quien ==='
SAVEPOINT b;
UPDATE match_candidate SET status = 'en_shortlist'
 WHERE id = 'dddd0000-0000-4000-8000-000000000001';
\echo '     ^ debe fallar por match_candidate_shortlist_con_persona'
ROLLBACK TO b;

\echo ''
\echo '=== (P0-c) ATAQUE: forzar candidate_invitable a mano ==='
SAVEPOINT c;
INSERT INTO collaboration_invitation (organization_id, candidate_id, candidate_invitable, expires_at)
VALUES ('00000000-0000-4000-8000-000000000004',
        'dddd0000-0000-4000-8000-000000000001', true, now() + interval '14 days');
\echo '     ^ debe fallar igual: invitable lo GENERA la base, no quien inserta'
ROLLBACK TO c;

\echo ''
\echo '=== (P0-d) EL LADO QUE DEBE PASAR: shortlist con persona, luego invitar ==='
UPDATE match_candidate
   SET status = 'en_shortlist',
       shortlisted_by = '00000000-0000-4000-8000-000000000032',
       shortlisted_at = now()
 WHERE id = 'dddd0000-0000-4000-8000-000000000001';
SELECT status, invitable FROM match_candidate
 WHERE id = 'dddd0000-0000-4000-8000-000000000001';
INSERT INTO collaboration_invitation (id, organization_id, candidate_id, expires_at)
VALUES ('eeee0000-0000-4000-8000-000000000001',
        '00000000-0000-4000-8000-000000000004',
        'dddd0000-0000-4000-8000-000000000001', now() + interval '14 days');
SELECT status AS invitacion FROM collaboration_invitation
 WHERE id = 'eeee0000-0000-4000-8000-000000000001';

\echo ''
\echo '=== (P0-e) Sacar de shortlist a alguien YA invitado ==='
SAVEPOINT e;
UPDATE match_candidate
   SET status = 'descartado', discarded_reason = 'cambio de opinion',
       shortlisted_by = NULL, shortlisted_at = NULL
 WHERE id = 'dddd0000-0000-4000-8000-000000000001';
\echo '     ^ debe fallar: la invitacion enviada apunta a la fila en shortlist'
ROLLBACK TO e;

\echo ''
\echo '=== (f) descartar sin motivo ==='
SAVEPOINT f;
INSERT INTO match_candidate (organization_id, challenge_id, capability_id, origin, rationale, status)
VALUES ('00000000-0000-4000-8000-000000000004',
        'bbbb0000-0000-4000-8000-000000000001',
        'cccc0000-0000-4000-8000-000000000001',
        'manual', 'Fundamento suficientemente largo para pasar.', 'descartado');
\echo '     ^ debe fallar por match_candidate_descarte_con_motivo'
ROLLBACK TO f;

\echo ''
\echo '=== (g) fundamento de dos letras ==='
SAVEPOINT g;
INSERT INTO match_candidate (organization_id, challenge_id, capability_id, origin, rationale)
VALUES ('00000000-0000-4000-8000-000000000004',
        'bbbb0000-0000-4000-8000-000000000001',
        'cccc0000-0000-4000-8000-000000000001', 'manual', '  ok  ');
\echo '     ^ debe fallar por match_candidate_fundamento_no_vacio'
ROLLBACK TO g;

\echo ''
\echo '=== (h) una invitacion que vence antes de enviarse ==='
SAVEPOINT h;
INSERT INTO collaboration_invitation (organization_id, candidate_id, expires_at)
VALUES ('00000000-0000-4000-8000-000000000004',
        'dddd0000-0000-4000-8000-000000000001', now() - interval '1 day');
\echo '     ^ debe fallar por collaboration_invitation_vence_despues'
ROLLBACK TO h;

-- Desde la 0089 (#343, concilio del 13-10-2026) una respuesta dice además de
-- qué LADO vino y qué PERSONA la registró, y eso lo comprueba un disparador
-- ANTES de que el motor mire los CHECK. Para que (i) siga midiendo lo que dice
-- —la fecha— la respuesta va bien formada en todo lo demás: la persona de la
-- sesión, su lado (quien invita: la invitación es de esta organización) y ella
-- misma como quien la registra. Sin eso (i) seguiría «fallando», pero por otra
-- regla, y (j) dejaría de pasar sin que nadie lo viera: no llevaba expectativa.
SELECT set_config('vt.identity_id', '00000000-0000-4000-8000-000000000032', true);

\echo ''
\echo '=== (i) aceptar sin fecha de respuesta ==='
SAVEPOINT i;
UPDATE collaboration_invitation
   SET status = 'aceptada', responded_side = 'quien_invita',
       responded_by = '00000000-0000-4000-8000-000000000032'
 WHERE id = 'eeee0000-0000-4000-8000-000000000001';
\echo '     ^ debe fallar por collaboration_invitation_respuesta_con_su_hora (el disparador, desde la 0094; el CHECK respuesta_coherente de la 0014 queda detrás)'
ROLLBACK TO i;

\echo ''
\echo '=== (j) y aceptar CON fecha si pasa ==='
UPDATE collaboration_invitation
   SET status = 'aceptada', responded_at = now(), responded_side = 'quien_invita',
       responded_by = '00000000-0000-4000-8000-000000000032'
 WHERE id = 'eeee0000-0000-4000-8000-000000000001';
\echo '     ^ debe pasar: con su fecha, su lado y su persona, la respuesta entra'
SELECT status AS aceptada FROM collaboration_invitation
 WHERE id = 'eeee0000-0000-4000-8000-000000000001';

ROLLBACK;
