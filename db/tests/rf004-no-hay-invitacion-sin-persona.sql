-- rf004-no-hay-invitacion-sin-persona.sql — VT-M04-RF-004 (P0) atacado
-- directamente en SQL, sin pasar por la aplicación.
--
-- El control (0014): ninguna recomendación llega a ser una invitación sin que
-- una PERSONA la haya puesto antes en la lista corta. Un candidato nace
-- `propuesto`; pasar a `en_shortlist` exige persona y hora (un CHECK), y una
-- invitación sólo cuelga de un candidato en lista corta (una clave foránea
-- compuesta contra una columna generada). De paso ataca las reglas vecinas del
-- módulo: el descarte con motivo, el fundamento no vacío (VT-M04-RF-003), el
-- plazo, y la respuesta con su hora (VT-M04-RF-007; desde la 0094, del
-- disparador).
--
-- CÓMO SE JUZGA, Y POR QUÉ CAMBIÓ (Q-4 de #343, 13-10-2026). Hasta entonces
-- esta suite rotulaba bloques —«=== (P0-a) ATAQUE: … ===»— y el juez sólo
-- miraba si en los que decían «debe fallar» el motor daba ALGÚN error. Con eso:
--   · el primer bloque —lo que propone la IA nace propuesto y NO invitable—
--     imprimía una fila que nadie comparaba;
--   · el último —aceptar con fecha sí pasa— seguía en verde si el UPDATE no
--     tocaba ninguna fila: medido por el CONTRA, con otro id, «UPDATE 0» y
--     «10 de 10 bloques»;
--   · y un ataque rechazado por OTRA regla que la que nombraba contaba igual:
--     medido al reescribirla, sin el CHECK `match_candidate_descarte_con_motivo`
--     el bloque (f) seguía en verde, y sin `match_candidate_fundamento_no_vacio`
--     el (g): a los dos la inserción se la tumbaba `match_candidate_unico`.
-- Ahora imprime un veredicto por caso —«PASA …» o «FALLA …»—: cada ataque dice
-- QUÉ restricción tiene que rechazarlo, y lo que debe entrar se comprueba por
-- el ESTADO en que queda la fila. Una sola FALLA, o un ERROR suelto, bloquea.
-- Va sin rótulos «=== … ===» a propósito: en una suite de veredictos el juez no
-- juzga bloques, y un ERROR dentro de uno rotulado no lo vería nadie.
--
-- Y BLOQUEA QUE FALTEN VEREDICTOS. La línea de abajo la lee el juez
-- (`scripts/juzgar-suite-sql.mjs`): con menos «PASA» de los que declara, la
-- suite está en rojo aunque no haya ninguna FALLA. Al añadir casos el número
-- SUBE; no se baja sin decir en el commit qué caso se quitó.
-- juez: al menos 16 PASA
--
-- Se ejecuta como `vt_migrator` (sin superusuario y sin BYPASSRLS; ver arriba),
-- con el inquilino de la Secretaría Técnica, sobre la base con el seed de desarrollo.
-- Todo dentro de una transacción que se deshace: no deja nada.
--
-- POR QUÉ LA SECRETARÍA TÉCNICA Y NO AGRÍCOLA (#353, 0100). Hasta la 0100 esta
-- suite escribía con el inquilino de Agrícola, dueña del desafío. Desde la 0100
-- la dueña de un desafío sólo escribe sus candidatos y sus invitaciones si es
-- `kind = 'operador'` (L-214: el matching lo gestiona la Secretaría Técnica); a
-- Agrícola la base ya no le deja proponer ni invitar, y eso lo mide
-- `m04-la-empresa-lee-su-matching.sql`. Las restricciones de RF-004 son de la
-- TABLA y valen para quien escriba, así que aquí escribe la que puede: la
-- Secretaría Técnica, sobre un desafío y una capacidad SUYOS (el camino de la
-- dueña, sin el alcance de matching ni los disparadores de la 0095, que no
-- miran a la dueña). Ni un caso cambió de expectativa. El desafío no lleva
-- necesidad de origen: una necesidad sólo la registra una empresa (0085).
--
-- Y POR QUÉ COMO `vt_migrator` (#353, H2 del CONTRA). Desde H2 la Secretaría
-- Técnica dueña escribe por la aplicación con las reglas de la 0095: nace
-- `propuesto` y a nombre de su persona, sella la lista corta con su persona,
-- con la hora de su transacción. Esas políticas paran ANTES que las
-- restricciones de la tabla casi todos los ataques de abajo (RF004-b daría
-- 42501, no `…shortlist_con_persona`), y entonces el caso ya no mediría
-- RF-004. Lo que hace el operador dueño por la aplicación lo mide
-- `m04-la-empresa-lee-su-matching.sql` (EMP-06, EMP-09). Aquí escribe el dueño
-- de las tablas —sujeto a RLS por FORCE, con el inquilino de la ST, por la
-- política de operación de la 0100—, que no tiene más regla que las de la
-- tabla: exactamente lo que esta suite ataca.

\set ON_ERROR_STOP on
-- Identificadores fijos, para no depender de \gset.
\set ST      '00000000-0000-4000-8000-000000000002'
\set MARIA   '00000000-0000-4000-8000-000000000031'
\set RODRIGO '00000000-0000-4000-8000-000000000032'
\set DES     'bbbb0000-0000-4000-8000-000000000001'
\set CAP     'cccc0000-0000-4000-8000-000000000001'
\set CAND    'dddd0000-0000-4000-8000-000000000001'
\set INV     'eeee0000-0000-4000-8000-000000000001'

-- De INVOCADOR y creadas antes de bajar de rol: lo que ejecutan lo ejecuta
-- `vt_app_runtime`, con su RLS. `intento_con_motivo` devuelve 'aceptado',
-- 'cero' (la sentencia no tocó ninguna fila) o POR QUÉ se rechazó:
--     'rechazado <SQLSTATE> <restricción>'   si el error nombra una restricción
--     'rechazado <SQLSTATE> «<mensaje>»'     si no la nombra
-- Son los mismos ayudantes de `m04-la-invitada-lee-y-responde.sql`: cada suite
-- entra por la entrada estándar y no puede incluir a otra.
CREATE FUNCTION pg_temp.intento_con_motivo(p_sql text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
  n             bigint;
  v_estado      text;
  v_restriccion text;
  v_mensaje     text;
BEGIN
  BEGIN
    EXECUTE p_sql;
    GET DIAGNOSTICS n = ROW_COUNT;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_estado = RETURNED_SQLSTATE, v_restriccion = CONSTRAINT_NAME, v_mensaje = MESSAGE_TEXT;
    RETURN 'rechazado ' || v_estado || ' ' || COALESCE(NULLIF(v_restriccion, ''), '«' || v_mensaje || '»');
  END;
  IF n = 0 THEN RETURN 'cero'; END IF;
  RETURN 'aceptado';
END
$$;

-- El veredicto de un ATAQUE: PASA sólo si lo rechazó ESO —el código y la
-- restricción que se nombran—. Si entró, o si lo tumbó otra cosa, FALLA y dice
-- cuál: un ataque que rechaza otra regla no mide la que dice medir.
CREATE FUNCTION pg_temp.debe_rechazarlo_por(p_motivo text, p_esperado text, p_caso text, p_que text) RETURNS text
LANGUAGE sql AS $$
  SELECT CASE
    WHEN p_motivo = 'rechazado ' || p_esperado
      THEN 'PASA  ' || p_caso || ' (' || p_que || ')'
    WHEN p_motivo IN ('aceptado', 'cero')
      THEN 'FALLA ' || p_caso || ' (no lo rechazó nadie [' || p_motivo || '] — debía cumplirse: ' || p_que || ')'
    ELSE 'FALLA ' || p_caso || ' (se rechazó, pero NO por ' || p_esperado || ' [' || p_motivo || ']: el caso no mide lo que dice — ' || p_que || ')'
  END
$$;

-- El veredicto de lo que debe ENTRAR: PASA sólo con 'aceptado'. 'cero' —la
-- sentencia no tocó ninguna fila— es una FALLA: es el «UPDATE 0» que antes
-- pasaba por bueno.
CREATE FUNCTION pg_temp.debe_entrar(p_motivo text, p_caso text, p_que text) RETURNS text
LANGUAGE sql AS $$
  SELECT CASE
    WHEN p_motivo = 'aceptado'
      THEN 'PASA  ' || p_caso || ' (' || p_que || ')'
    WHEN p_motivo = 'cero'
      THEN 'FALLA ' || p_caso || ' (la sentencia no tocó ninguna fila — debía cumplirse: ' || p_que || ')'
    ELSE 'FALLA ' || p_caso || ' (debía entrar y no entró [' || p_motivo || '] — ' || p_que || ')'
  END
$$;

-- El veredicto del ESTADO en que quedó una fila: PASA sólo si lo que se ve es
-- lo que se espera, entero. `p_visto` nulo = la fila no está.
CREATE FUNCTION pg_temp.debe_quedar(p_visto text, p_esperado text, p_caso text, p_que text) RETURNS text
LANGUAGE sql AS $$
  SELECT CASE
    WHEN p_visto IS NOT DISTINCT FROM p_esperado
      THEN 'PASA  ' || p_caso || ' (' || p_que || ')'
    ELSE 'FALLA ' || p_caso || ' (quedó [' || COALESCE(p_visto, 'sin fila') || '] y debía quedar [' || p_esperado || '] — ' || p_que || ')'
  END
$$;

-- Cómo se ve un candidato, y cómo una invitación, para compararlos enteros.
CREATE FUNCTION pg_temp.candidato(p_id text) RETURNS text
LANGUAGE sql AS $$
  SELECT 'status=' || status
      || ' shortlisted_by=' || COALESCE(shortlisted_by::text, 'nadie')
      || ' con_hora=' || (shortlisted_at IS NOT NULL)::text
      || ' invitable=' || invitable::text
    FROM match_candidate WHERE id = p_id::uuid
$$;

CREATE FUNCTION pg_temp.invitacion(p_id text) RETURNS text
LANGUAGE sql AS $$
  SELECT 'status=' || status
      || ' respondida=' || CASE WHEN responded_at IS NULL THEN 'no'
                                WHEN responded_at = now() THEN 'en esta transacción'
                                ELSE 'en otro momento' END
      || ' lado=' || COALESCE(responded_side, 'ninguno')
      || ' persona=' || COALESCE(responded_by::text, 'nadie')
    FROM collaboration_invitation WHERE id = p_id::uuid
$$;

BEGIN;
SET LOCAL ROLE vt_migrator;
SELECT set_config('vt.organization_id', :'ST', true);

-- El desafio nace ENVIADO a matching, y no en borrador como hasta el
-- 06-09-2026. Desde la migracion 0037 un candidato solo puede colgar de un
-- desafio cuyo `matchable` es cierto: montarlo en `draft` y colgarle
-- candidatos ya no es un atajo del fixture, es el estado que el motor declara
-- imposible. El revisor tiene que ser distinto del creador (0036,
-- challenge_revision_no_es_autorrevision) y `published` obliga a subir la
-- visibilidad (challenge_visibilidad_sigue_al_estado).
INSERT INTO challenge (id, organization_id, created_by, title,
                       status, visibility, reviewed_by, reviewed_at,
                       sent_to_matching_at)
VALUES (:'DES', :'ST', :'RODRIGO', 'Desafio de prueba',
        'published', 'ecosystem', :'MARIA', now(), now());

INSERT INTO capability (id, organization_id, subject_type, title)
VALUES (:'CAP', :'ST', 'organizacion', 'Capacidad de prueba');

-- ---------------------------------------------------------------------------
\echo 'RF004-0 — la IA propone un candidato: nace propuesto y NO invitable'
INSERT INTO match_candidate (id, organization_id, challenge_id, capability_id, origin, rationale)
VALUES (:'CAND', :'ST', :'DES', :'CAP', 'ia', 'Coincide en cadena de frio y en territorio de Nuble.');
SELECT pg_temp.debe_quedar(
         pg_temp.candidato(:'CAND'),
         'status=propuesto shortlisted_by=nadie con_hora=false invitable=false', 'RF004-0',
         'lo que propone la IA nace propuesto, sin sello de persona y no invitable') AS resultado;

-- Cada ataque va entre un SAVEPOINT y su ROLLBACK TO: si alguno ENTRARA, lo que
-- dejó no le cambia el terreno al caso siguiente, y la regresión da UNA falla.
\echo 'RF004-a — ATAQUE: invitar sin que nadie lo haya puesto en la lista corta'
SAVEPOINT ataque;
SELECT pg_temp.debe_rechazarlo_por(
         pg_temp.intento_con_motivo(format(
           'INSERT INTO collaboration_invitation (organization_id, candidate_id, expires_at) VALUES (%L, %L, now() + interval ''14 days'')',
           :'ST', :'CAND')),
         '23503 collaboration_invitation_candidato_en_shortlist', 'RF004-a',
         'no se invita a un candidato propuesto: lo rechaza la clave foránea compuesta') AS resultado;
ROLLBACK TO ataque;

\echo 'RF004-b — ATAQUE: ponerlo en la lista corta sin decir quién'
SAVEPOINT ataque;
SELECT pg_temp.debe_rechazarlo_por(
         pg_temp.intento_con_motivo(format(
           'UPDATE match_candidate SET status = ''en_shortlist'' WHERE id = %L', :'CAND')),
         '23514 match_candidate_shortlist_con_persona', 'RF004-b',
         'no hay lista corta sin persona y hora') AS resultado;
ROLLBACK TO ataque;

\echo 'RF004-c — ATAQUE: forzar candidate_invitable a mano, con cualquiera de sus dos valores'
SAVEPOINT ataque;
SELECT pg_temp.debe_rechazarlo_por(
         pg_temp.intento_con_motivo(format(
           'INSERT INTO collaboration_invitation (organization_id, candidate_id, candidate_invitable, expires_at) VALUES (%L, %L, true, now() + interval ''14 days'')',
           :'ST', :'CAND')),
         '23503 collaboration_invitation_candidato_en_shortlist', 'RF004-c1',
         'decir «true» no lo hace invitable: lo invitable lo GENERA la base en el candidato, no quien inserta') AS resultado;
ROLLBACK TO ataque;
-- La otra mitad, que esta suite no atacaba: con «false» la clave foránea SÍ
-- encuentra al candidato propuesto (id, invitable = false). Lo que lo impide es
-- el CHECK que obliga a que la columna valga siempre true. Medido el
-- 13-10-2026: sin `collaboration_invitation_invitable` esta invitación ENTRA
-- —un candidato que nadie puso en la lista corta queda invitado, que es lo que
-- RF-004 prohíbe—, y la suite anterior seguía en «10 de 10 bloques».
SAVEPOINT ataque;
SELECT pg_temp.debe_rechazarlo_por(
         pg_temp.intento_con_motivo(format(
           'INSERT INTO collaboration_invitation (organization_id, candidate_id, candidate_invitable, expires_at) VALUES (%L, %L, false, now() + interval ''14 days'')',
           :'ST', :'CAND')),
         '23514 collaboration_invitation_invitable', 'RF004-c2',
         'ni decir «false» para casar con un candidato que no está en la lista corta') AS resultado;
ROLLBACK TO ataque;

\echo 'RF004-d — el lado que debe entrar: lista corta con persona, y entonces invitar'
SELECT pg_temp.debe_entrar(
         pg_temp.intento_con_motivo(format(
           'UPDATE match_candidate SET status = ''en_shortlist'', shortlisted_by = %L, shortlisted_at = now() WHERE id = %L',
           :'RODRIGO', :'CAND')),
         'RF004-d1', 'una persona lo pone en la lista corta') AS resultado;
SELECT pg_temp.debe_quedar(
         pg_temp.candidato(:'CAND'),
         'status=en_shortlist shortlisted_by=' || :'RODRIGO' || ' con_hora=true invitable=true', 'RF004-d2',
         'queda en la lista corta, con su persona y su hora, e invitable') AS resultado;
SELECT pg_temp.debe_entrar(
         pg_temp.intento_con_motivo(format(
           'INSERT INTO collaboration_invitation (id, organization_id, candidate_id, expires_at) VALUES (%L, %L, %L, now() + interval ''14 days'')',
           :'INV', :'ST', :'CAND')),
         'RF004-d3', 'y entonces la invitación entra') AS resultado;
SELECT pg_temp.debe_quedar(
         pg_temp.invitacion(:'INV'),
         'status=enviada respondida=no lado=ninguno persona=nadie', 'RF004-d4',
         'queda enviada y sin respuesta') AS resultado;

\echo 'RF004-e — ATAQUE: sacar de la lista corta a alguien ya invitado'
SAVEPOINT ataque;
SELECT pg_temp.debe_rechazarlo_por(
         pg_temp.intento_con_motivo(format(
           'UPDATE match_candidate SET status = ''descartado'', discarded_reason = ''cambio de opinion'', shortlisted_by = NULL, shortlisted_at = NULL WHERE id = %L',
           :'CAND')),
         '23503 collaboration_invitation_candidato_en_shortlist', 'RF004-e',
         'no se descarta a quien tiene una invitación: la invitación apunta a la fila en lista corta') AS resultado;
ROLLBACK TO ataque;

\echo 'RF004-f — ATAQUE: descartar sin motivo'
SAVEPOINT ataque;
SELECT pg_temp.debe_rechazarlo_por(
         pg_temp.intento_con_motivo(format(
           'INSERT INTO match_candidate (organization_id, challenge_id, capability_id, origin, rationale, status) VALUES (%L, %L, %L, ''manual'', ''Fundamento suficientemente largo para pasar.'', ''descartado'')',
           :'ST', :'DES', :'CAP')),
         '23514 match_candidate_descarte_con_motivo', 'RF004-f',
         'un descarte lleva su motivo') AS resultado;
ROLLBACK TO ataque;

\echo 'RF004-g — ATAQUE: un fundamento de dos letras'
SAVEPOINT ataque;
SELECT pg_temp.debe_rechazarlo_por(
         pg_temp.intento_con_motivo(format(
           'INSERT INTO match_candidate (organization_id, challenge_id, capability_id, origin, rationale) VALUES (%L, %L, %L, ''manual'', ''  ok  '')',
           :'ST', :'DES', :'CAP')),
         '23514 match_candidate_fundamento_no_vacio', 'RF004-g',
         'un fundamento vacío es lo mismo que no tenerlo') AS resultado;
ROLLBACK TO ataque;

\echo 'RF004-h — ATAQUE: una invitación que vence antes de enviarse'
SAVEPOINT ataque;
SELECT pg_temp.debe_rechazarlo_por(
         pg_temp.intento_con_motivo(format(
           'INSERT INTO collaboration_invitation (organization_id, candidate_id, expires_at) VALUES (%L, %L, now() - interval ''1 day'')',
           :'ST', :'CAND')),
         '23514 collaboration_invitation_vence_despues', 'RF004-h',
         'el plazo de una invitación es posterior a su envío') AS resultado;
ROLLBACK TO ataque;

-- Desde la 0089 (#343, concilio del 13-10-2026) una respuesta dice además de
-- qué LADO vino y qué PERSONA la registró, y eso lo comprueba un disparador
-- ANTES de que el motor mire los CHECK. Para que (i) mida lo que dice —la
-- fecha— la respuesta va bien formada en todo lo demás: la persona de la
-- sesión, su lado (quien invita: la invitación es de esta organización) y ella
-- misma como quien la registra.
SELECT set_config('vt.identity_id', :'RODRIGO', true);

-- Desde la 0094 lo rechaza el disparador (`…_respuesta_con_su_hora`): también a
-- quien invita se le exige la hora de su transacción. El CHECK de la 0014
-- (`…_respuesta_coherente`) queda detrás. Sobre la 0089 sola este caso FALLA,
-- porque lo rechazaba el CHECK y no el disparador.
\echo 'RF004-i — ATAQUE: aceptar sin fecha de respuesta'
SAVEPOINT ataque;
SELECT pg_temp.debe_rechazarlo_por(
         pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''aceptada'', responded_side = ''quien_invita'', responded_by = %L WHERE id = %L',
           :'RODRIGO', :'INV')),
         '23514 collaboration_invitation_respuesta_con_su_hora', 'RF004-i',
         'una respuesta lleva la hora en que se da') AS resultado;
ROLLBACK TO ataque;

\echo 'RF004-j — y aceptar con su fecha, su lado y su persona, sí entra'
SELECT pg_temp.debe_entrar(
         pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now(), responded_side = ''quien_invita'', responded_by = %L WHERE id = %L',
           :'RODRIGO', :'INV')),
         'RF004-j1', 'la respuesta bien formada entra') AS resultado;
SELECT pg_temp.debe_quedar(
         pg_temp.invitacion(:'INV'),
         'status=aceptada respondida=en esta transacción lado=quien_invita persona=' || :'RODRIGO', 'RF004-j2',
         'y la invitación queda aceptada, con su hora, su lado y su persona') AS resultado;

ROLLBACK;
