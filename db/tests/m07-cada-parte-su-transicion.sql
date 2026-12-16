-- m07-cada-parte-su-transicion.sql — suite de ATAQUE de la migración 0111
-- (#314 grupo 2, interina I-30; acta `gobernanza/gates/CONCILIO_2026-10-15_ACTA_355_314.md`, §2).
--
--   0111  disparador `internship_application_cada_parte_su_transicion`
--         (BEFORE INSERT OR UPDATE, de invocador): la identidad y el contenido
--         de una postulación son inmutables (`id`, `opportunity_id`,
--         `applicant_person_id`, `applicant_organization_id`, `registered_by`,
--         `motivation`, `created_at`), y cada parte sólo hace su transición:
--         quien PUBLICA selecciona (desde `postulada`, con el sello de la
--         identidad de la sesión) o descarta (desde `postulada` o
--         `seleccionada`); la POSTULANTE se retira (desde las mismas) y es la
--         única que da de alta: en `postulada`, sobre una oportunidad que ve,
--         sin sello, con `created_at = now()` y con `registered_by` igual a la
--         identidad de la sesión (CONTRA de la 0111, H1 y H3).
--
-- Sobre una base sin la 0111 esta suite sale en ROJO: los casos que la
-- migración cambia de ACEPTA a RECHAZA dan FALLA (medido sobre las 96
-- migraciones hasta la 0110). Condiciones:
--   · que las dos partes vean las cuatro postulaciones de la partida y que la
--     tercera no vea ninguna son PRECONDICIONES QUE ABORTAN: sin esas
--     lecturas los RECHAZA podrían venir de la RLS y no del disparador;
--   · cada RECHAZA esperado comprueba SQLSTATE Y nombre de la restricción: un
--     rechazo de la RLS o de un CHECK no cuenta;
--   · cada ACEPTA legítimo se mide con la misma función: el disparador no
--     puede cerrar de más.
--
-- Requisitos: VT-SEC-TEN-001/004; VT-M07-RF-005, VT-M07-RF-006, VT-M07-RF-009.
--
-- Todo ocurre en UNA transacción que termina en ROLLBACK. La partida se siembra
-- como superusuario, con organizaciones, personas e identidades propias; los
-- casos corren como `vt_app_runtime` (sin superusuario ni BYPASSRLS) con el
-- inquilino fijado como lo hace el API; algunos como `vt_migrator` (propietario
-- de la tabla) y como superusuario.
--
-- `pg_temp.intento` ejecuta una o varias sentencias, deshace SIEMPRE lo que
-- hizo, y dice qué hizo el motor: 'aceptado', 'cero' (la RLS dejó la fila
-- fuera), 'rechazado-rls', o 'rechazado-<SQLSTATE>-<restricción>'.
-- Para el juez de la puerta: una sentencia `… AS resultado;` por veredicto.
-- juez: al menos 55 PASA

\set ON_ERROR_STOP on

\set PER1   'c3140000-0000-4000-8000-0000000000f1'
\set PER2   'c3140000-0000-4000-8000-0000000000f2'
\set PER3   'c3140000-0000-4000-8000-0000000000f3'
\set PER4   'c3140000-0000-4000-8000-0000000000f4'
\set PER5   'c3140000-0000-4000-8000-0000000000f5'
\set PER6   'c3140000-0000-4000-8000-0000000000f6'
\set PERS_A 'c3140000-0000-4000-8000-0000000000fa'
\set PERS_U 'c3140000-0000-4000-8000-0000000000fb'
\set IDE_A  'c3140000-0000-4000-8000-0000000001a1'
\set IDE_U  'c3140000-0000-4000-8000-0000000001b1'
-- A publica; U es la universidad que postula; T es una tercera.
\set ORG_A  'c3140000-0000-4000-8000-00000000000a'
\set ORG_U  'c3140000-0000-4000-8000-00000000000b'
\set ORG_T  'c3140000-0000-4000-8000-00000000000c'
-- Oportunidades: O_A publicada de A; O_AB en borrador de A; O_T de T.
\set O_A    'c3140000-0000-4000-8000-0000000002a1'
\set O_AB   'c3140000-0000-4000-8000-0000000002a2'
\set O_T    'c3140000-0000-4000-8000-0000000002c1'
-- Postulaciones de U a O_A: P1 postulada, P2 seleccionada, P3 descartada,
-- P4 retirada. Desde 0132 (B2 · D14) la empresa ya no postula a su propia
-- oportunidad: PA dejó de existir; C19/C20 miden el rechazo de esa alta.
\set P1     'c3140000-0000-4000-8000-0000000003b1'
\set P2     'c3140000-0000-4000-8000-0000000003b2'
\set P3     'c3140000-0000-4000-8000-0000000003b3'
\set P4     'c3140000-0000-4000-8000-0000000003b4'
\set PROG_U 'c3140000-0000-4000-8000-0000000004a1'
\set NUEVA  'c3140000-0000-4000-8000-0000000003ff'

BEGIN;

CREATE FUNCTION pg_temp.fijar(p_org uuid, p_alcance text, p_identidad uuid) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('vt.organization_id', COALESCE(p_org::text, ''), true);
  PERFORM set_config('vt.alcance', COALESCE(p_alcance, ''), true);
  PERFORM set_config('vt.identity_id', COALESCE(p_identidad::text, ''), true);
END
$$;

CREATE FUNCTION pg_temp.intento(p_org uuid, p_alcance text, p_identidad uuid, p_sql text[]) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
  n bigint;
  s text;
  restriccion text;
BEGIN
  PERFORM pg_temp.fijar(p_org, p_alcance, p_identidad);
  BEGIN
    FOREACH s IN ARRAY p_sql LOOP
      EXECUTE s;
      GET DIAGNOSTICS n = ROW_COUNT;
    END LOOP;
    RAISE EXCEPTION USING ERRCODE = 'VT000', MESSAGE = n::text;
  EXCEPTION
    WHEN SQLSTATE 'VT000' THEN n := SQLERRM::bigint;
    WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS restriccion = CONSTRAINT_NAME;
      PERFORM pg_temp.fijar(NULL, NULL, NULL);
      IF SQLERRM LIKE '%row-level security%' THEN RETURN 'rechazado-rls'; END IF;
      RETURN 'rechazado-' || SQLSTATE || '-' || COALESCE(restriccion, '');
  END;
  PERFORM pg_temp.fijar(NULL, NULL, NULL);
  IF n = 0 THEN RETURN 'cero'; END IF;
  RETURN 'aceptado';
END
$$;

CREATE FUNCTION pg_temp.cuenta(p_org uuid, p_sql text) RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  PERFORM pg_temp.fijar(p_org, '', NULL);
  EXECUTE p_sql INTO n;
  PERFORM pg_temp.fijar(NULL, NULL, NULL);
  RETURN n;
END
$$;

CREATE FUNCTION pg_temp.veredicto(p_bien boolean, p_id text, p_si text, p_no text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p_bien IS TRUE THEN 'PASA  ' || p_id || ' (' || p_si || ')'
              ELSE 'FALLA ' || p_id || ' (' || p_no || ')' END
$$;

CREATE FUNCTION pg_temp.espera(p_id text, p_que text, p_dijo text, p_esperado text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT pg_temp.veredicto(p_dijo = p_esperado, p_id, p_que || ': ' || p_esperado,
                           p_que || ': se esperaba «' || p_esperado || '» y el motor dijo «' || p_dijo || '»')
$$;

-- Las escrituras, como las hace `internship.service.ts`.
CREATE FUNCTION pg_temp.cambia(p_id uuid, p_set text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT format('UPDATE internship_application SET %s, updated_at = now() WHERE id = %L', p_set, p_id)
$$;
CREATE FUNCTION pg_temp.selecciona(p_id uuid, p_quien uuid) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT pg_temp.cambia(p_id, format('status = ''seleccionada'', selected_by = %L, selected_at = now(), rejected_reason = NULL', p_quien))
$$;
CREATE FUNCTION pg_temp.descarta(p_id uuid) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT pg_temp.cambia(p_id, 'status = ''descartada'', rejected_reason = ''No cumple la disponibilidad horaria.'', selected_by = NULL, selected_at = NULL')
$$;
CREATE FUNCTION pg_temp.retira(p_id uuid) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT pg_temp.cambia(p_id, 'status = ''retirada'', selected_by = NULL, selected_at = NULL, rejected_reason = NULL')
$$;
CREATE FUNCTION pg_temp.alta(p_oportunidad uuid, p_persona uuid, p_org uuid, p_quien uuid, p_extra_cols text, p_extra_vals text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT format('INSERT INTO internship_application (id, opportunity_id, applicant_person_id, applicant_organization_id, registered_by, motivation%s) '
                'VALUES (%L, %L, %L, %L, %L, %L%s)',
                p_extra_cols, 'c3140000-0000-4000-8000-0000000003ff', p_oportunidad, p_persona, p_org, p_quien,
                'Quiere trabajar en cadena de frío.', p_extra_vals)
$$;

-- ---------------------------------------------------------------------------
\echo '== Partida: empresa A publica, universidad U postula, tercera T =='
INSERT INTO person (id, full_name) VALUES
  (:'PER1', 'Postulante uno de la suite 314'),
  (:'PER2', 'Postulante dos de la suite 314'),
  (:'PER3', 'Postulante tres de la suite 314'),
  (:'PER4', 'Postulante cuatro de la suite 314'),
  (:'PER5', 'Postulante cinco de la suite 314'),
  (:'PER6', 'Postulante seis de la suite 314, sin postulación'),
  (:'PERS_A', 'Gestora de A de la suite 314'),
  (:'PERS_U', 'Gestora de U de la suite 314');
INSERT INTO vt_identity (id, person_id) VALUES (:'IDE_A', :'PERS_A'), (:'IDE_U', :'PERS_U');
INSERT INTO organization (id, legal_name, kind, region) VALUES
  (:'ORG_A', 'Empresa A de la suite 314',     'empresa',     'Ñuble'),
  (:'ORG_U', 'Universidad U de la suite 314', 'universidad', 'Ñuble'),
  (:'ORG_T', 'Empresa T de la suite 314',     'empresa',     'Ñuble');
INSERT INTO internship_opportunity (id, organization_id, kind, title, status, applications_close_on, created_by) VALUES
  (:'O_A',  :'ORG_A', 'practica', 'Práctica de A',            'publicada', CURRENT_DATE + 30, :'IDE_A'),
  (:'O_AB', :'ORG_A', 'practica', 'Práctica de A en borrador', 'borrador', NULL,              :'IDE_A'),
  (:'O_T',  :'ORG_T', 'practica', 'Práctica de T',            'borrador',  NULL,              :'IDE_A');

-- B2 · D14: el INSERT exige inscripción disponible con consentimiento.
SELECT pg_temp.fijar(:'ORG_U', '', :'IDE_U');
INSERT INTO academic_program (id, organization_id, name, level, status, created_by)
VALUES (:'PROG_U', :'ORG_U', 'Carrera suite 314', 'profesional', 'activa', :'IDE_U');
INSERT INTO student_enrollment (
  organization_id, person_id, program_id, period, status,
  consent_recorded_by, consent_recorded_at, created_by)
SELECT :'ORG_U', p, :'PROG_U', '2027-1', 'disponible', :'IDE_U', now(), :'IDE_U'
  FROM (VALUES (:'PER1'::uuid), (:'PER2'), (:'PER3'), (:'PER4'), (:'PER6')) AS t(p);

-- Las altas, con el inquilino de la postulante; las decisiones, con el de quien
-- publica (lo que la 0111 exige, y lo que ya hacía el API).
INSERT INTO internship_application (id, opportunity_id, applicant_person_id, applicant_organization_id, registered_by, motivation) VALUES
  (:'P1', :'O_A', :'PER1', :'ORG_U', :'IDE_U', 'Motivación uno.'),
  (:'P2', :'O_A', :'PER2', :'ORG_U', :'IDE_U', 'Motivación dos.'),
  (:'P3', :'O_A', :'PER3', :'ORG_U', :'IDE_U', 'Motivación tres.'),
  (:'P4', :'O_A', :'PER4', :'ORG_U', :'IDE_U', 'Motivación cuatro.');
UPDATE internship_application SET status = 'retirada' WHERE id = :'P4';
SELECT pg_temp.fijar(:'ORG_A', '', :'IDE_A');
UPDATE internship_application SET status = 'seleccionada', selected_by = :'IDE_A', selected_at = now() WHERE id = :'P2';
UPDATE internship_application SET status = 'descartada', rejected_reason = 'No cumple la disponibilidad.' WHERE id = :'P3';
SELECT pg_temp.fijar(NULL, NULL, NULL);

SELECT pg_temp.veredicto(
  (SELECT string_agg(status, ',' ORDER BY id) FROM internship_application WHERE id IN (:'P1', :'P2', :'P3', :'P4'))
    = 'postulada,seleccionada,descartada,retirada',
  '314-00a', 'la partida existe (P1…P4): P1 postulada, P2 seleccionada, P3 descartada, P4 retirada (de U)',
  'la partida no se sembró como se describe: el resto de la suite sería vacuo') AS resultado;

SET LOCAL ROLE vt_app_runtime;

\echo '314-00b — PRECONDICIONES: A y U ven las postulaciones de la partida; T no ve ninguna. Si no, aborta.'
SELECT pg_temp.veredicto(
  pg_temp.cuenta(:'ORG_A', format('SELECT count(*) FROM internship_application WHERE id IN (%L, %L, %L, %L)', :'P1', :'P2', :'P3', :'P4')) = 4
  AND pg_temp.cuenta(:'ORG_U', format('SELECT count(*) FROM internship_application WHERE id IN (%L, %L, %L, %L)', :'P1', :'P2', :'P3', :'P4')) = 4
  AND pg_temp.cuenta(:'ORG_T', format('SELECT count(*) FROM internship_application WHERE id IN (%L, %L, %L, %L)', :'P1', :'P2', :'P3', :'P4')) = 0
  AND pg_temp.cuenta(:'ORG_U', format('SELECT count(*) FROM internship_opportunity WHERE id IN (%L, %L)', :'O_A', :'O_AB')) = 1,
  '314-00b', 'A ve las cuatro, U sus cuatro, T ninguna; U ve la publicada de A y no la de borrador',
  'alguna lectura no es la descrita: los RECHAZA de abajo podrían ser de la RLS y no de la 0111') AS resultado;
DO $$
BEGIN
  IF pg_temp.cuenta('c3140000-0000-4000-8000-00000000000a',
       'SELECT count(*) FROM internship_application WHERE opportunity_id = ''c3140000-0000-4000-8000-0000000002a1''') <> 4
     OR pg_temp.cuenta('c3140000-0000-4000-8000-00000000000b',
       'SELECT count(*) FROM internship_application WHERE opportunity_id = ''c3140000-0000-4000-8000-0000000002a1''') <> 4
     OR pg_temp.cuenta('c3140000-0000-4000-8000-00000000000c',
       'SELECT count(*) FROM internship_application WHERE opportunity_id = ''c3140000-0000-4000-8000-0000000002a1''') <> 0 THEN
    RAISE EXCEPTION 'precondición: las partes no ven lo suyo o la tercera ve algo; la suite no mide lo que dice y se detiene';
  END IF;
END
$$;

-- ===========================================================================
\echo '314-A — la identidad y el contenido no se reescriben (23514, internship_application_inmutable)'
-- ===========================================================================
SELECT pg_temp.espera('314-A1', 'quien publica reescribe applicant_person_id de una postulación de U',
  pg_temp.intento(:'ORG_A', '', :'IDE_A', ARRAY[pg_temp.cambia(:'P1', format('applicant_person_id = %L', :'PER5'))]),
  'rechazado-23514-internship_application_inmutable') AS resultado;
SELECT pg_temp.espera('314-A2', 'quien publica reescribe la motivación de una postulación de U',
  pg_temp.intento(:'ORG_A', '', :'IDE_A', ARRAY[pg_temp.cambia(:'P1', 'motivation = ''Otra motivación''')]),
  'rechazado-23514-internship_application_inmutable') AS resultado;
SELECT pg_temp.espera('314-A3', 'quien publica se lleva la postulación a su organización (applicant_organization_id)',
  pg_temp.intento(:'ORG_A', '', :'IDE_A', ARRAY[pg_temp.cambia(:'P1', format('applicant_organization_id = %L', :'ORG_A'))]),
  'rechazado-23514-internship_application_inmutable') AS resultado;
SELECT pg_temp.espera('314-A4', 'quien publica reescribe registered_by',
  pg_temp.intento(:'ORG_A', '', :'IDE_A', ARRAY[pg_temp.cambia(:'P1', format('registered_by = %L', :'IDE_A'))]),
  'rechazado-23514-internship_application_inmutable') AS resultado;
SELECT pg_temp.espera('314-A5', 'quien publica reescribe created_at',
  pg_temp.intento(:'ORG_A', '', :'IDE_A', ARRAY[pg_temp.cambia(:'P1', 'created_at = now() - interval ''1 year''')]),
  'rechazado-23514-internship_application_inmutable') AS resultado;
SELECT pg_temp.espera('314-A6', 'la postulante reescribe su propia motivación',
  pg_temp.intento(:'ORG_U', '', :'IDE_U', ARRAY[pg_temp.cambia(:'P1', 'motivation = ''Otra motivación''')]),
  'rechazado-23514-internship_application_inmutable') AS resultado;
SELECT pg_temp.espera('314-A7', 'la postulante mueve su postulación a otra oportunidad',
  pg_temp.intento(:'ORG_U', '', :'IDE_U', ARRAY[pg_temp.cambia(:'P1', format('opportunity_id = %L', :'O_AB'))]),
  'rechazado-23514-internship_application_inmutable') AS resultado;
SELECT pg_temp.espera('314-A8', 'la postulante cambia la persona de su postulación',
  pg_temp.intento(:'ORG_U', '', :'IDE_U', ARRAY[pg_temp.cambia(:'P1', format('applicant_person_id = %L', :'PER5'))]),
  'rechazado-23514-internship_application_inmutable') AS resultado;

-- ===========================================================================
\echo '314-B — el alta es de la postulante, en postulada y sobre lo que ve'
-- ===========================================================================
SELECT pg_temp.espera('314-B1', 'quien publica da de alta una postulación a nombre de U (B2: no ve la inscripción ajena)',
  pg_temp.intento(:'ORG_A', '', :'IDE_A', ARRAY[pg_temp.alta(:'O_A', :'PER6', :'ORG_U', :'IDE_A', '', '')]),
  'rechazado-42501-internship_application_estudiante_inscrita') AS resultado;
SELECT pg_temp.espera('314-B2', 'quien publica da de alta a nombre de U en borrador (B2: no ve la inscripción ajena)',
  pg_temp.intento(:'ORG_A', '', :'IDE_A', ARRAY[pg_temp.alta(:'O_AB', :'PER6', :'ORG_U', :'IDE_U', '', '')]),
  'rechazado-42501-internship_application_estudiante_inscrita') AS resultado;
SELECT pg_temp.espera('314-B3', 'la postulante nace ya seleccionada, con un sello suyo',
  pg_temp.intento(:'ORG_U', '', :'IDE_U', ARRAY[pg_temp.alta(:'O_A', :'PER6', :'ORG_U', :'IDE_U',
    ', status, selected_by, selected_at', format(', %L, %L, now()', 'seleccionada', :'IDE_U'))]),
  'rechazado-42501-internship_application_cada_parte_su_transicion') AS resultado;
SELECT pg_temp.espera('314-B4', 'la postulante postula a una oportunidad en borrador que no ve',
  pg_temp.intento(:'ORG_U', '', :'IDE_U', ARRAY[pg_temp.alta(:'O_AB', :'PER6', :'ORG_U', :'IDE_U', '', '')]),
  'rechazado-42501-internship_application_cada_parte_su_transicion') AS resultado;
SELECT pg_temp.espera('314-B5', 'la postulante nace retirada (no es un alta)',
  pg_temp.intento(:'ORG_U', '', :'IDE_U', ARRAY[pg_temp.alta(:'O_A', :'PER6', :'ORG_U', :'IDE_U', ', status', ', ''retirada''')]),
  'rechazado-42501-internship_application_cada_parte_su_transicion') AS resultado;
SELECT pg_temp.espera('314-B8', 'X2: la postulante da de alta firmando con la identidad de alguien de A',
  pg_temp.intento(:'ORG_U', '', :'IDE_U', ARRAY[pg_temp.alta(:'O_A', :'PER6', :'ORG_U', :'IDE_A', '', '')]),
  'rechazado-42501-internship_application_cada_parte_su_transicion') AS resultado;
SELECT pg_temp.espera('314-B9', 'la postulante da de alta SIN identidad en la sesión',
  pg_temp.intento(:'ORG_U', '', NULL, ARRAY[pg_temp.alta(:'O_A', :'PER6', :'ORG_U', :'IDE_U', '', '')]),
  'rechazado-42501-internship_application_cada_parte_su_transicion') AS resultado;
SELECT pg_temp.espera('314-B10', 'X3: la postulante retrofecha el alta (created_at)',
  pg_temp.intento(:'ORG_U', '', :'IDE_U', ARRAY[pg_temp.alta(:'O_A', :'PER6', :'ORG_U', :'IDE_U',
    ', created_at', ', now() - interval ''30 days''')]),
  'rechazado-42501-internship_application_cada_parte_su_transicion') AS resultado;
SELECT pg_temp.espera('314-B11', 'X4: la postulante nace postulada con un sello puesto (selected_by)',
  pg_temp.intento(:'ORG_U', '', :'IDE_U', ARRAY[pg_temp.alta(:'O_A', :'PER6', :'ORG_U', :'IDE_U',
    ', selected_by', format(', %L', :'IDE_A'))]),
  'rechazado-42501-internship_application_cada_parte_su_transicion') AS resultado;
SELECT pg_temp.espera('314-B12', 'la postulante da de alta sin registered_by',
  pg_temp.intento(:'ORG_U', '', :'IDE_U', ARRAY[replace(pg_temp.alta(:'O_A', :'PER6', :'ORG_U', :'IDE_U', '', ''),
    format('%L', :'IDE_U'), 'NULL')]),
  'rechazado-42501-internship_application_cada_parte_su_transicion') AS resultado;
SELECT pg_temp.espera('314-B6', 'LEGÍTIMO: la postulante da de alta en postulada sobre la publicada de A',
  pg_temp.intento(:'ORG_U', '', :'IDE_U', ARRAY[pg_temp.alta(:'O_A', :'PER6', :'ORG_U', :'IDE_U', '', '')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('314-B7', 'B2: A no postula a su propia oportunidad (D14 — sólo universidad con inscripción)',
  pg_temp.intento(:'ORG_A', '', :'IDE_A', ARRAY[pg_temp.alta(:'O_AB', :'PER6', :'ORG_A', :'IDE_A', '', '')]),
  'rechazado-42501-internship_application_estudiante_inscrita') AS resultado;

-- ===========================================================================
\echo '314-C — cada parte, sólo su transición'
-- ===========================================================================
SELECT pg_temp.espera('314-C1', 'la postulante se marca seleccionada, con un sello suyo',
  pg_temp.intento(:'ORG_U', '', :'IDE_U', ARRAY[pg_temp.selecciona(:'P1', :'IDE_U')]),
  'rechazado-42501-internship_application_cada_parte_su_transicion') AS resultado;
SELECT pg_temp.espera('314-C2', 'la postulante se marca seleccionada con el sello de alguien de A',
  pg_temp.intento(:'ORG_U', '', :'IDE_U', ARRAY[pg_temp.selecciona(:'P1', :'IDE_A')]),
  'rechazado-42501-internship_application_cada_parte_su_transicion') AS resultado;
SELECT pg_temp.espera('314-C3', 'la postulante descarta una postulación (decide por la empresa)',
  pg_temp.intento(:'ORG_U', '', :'IDE_U', ARRAY[pg_temp.descarta(:'P1')]),
  'rechazado-42501-internship_application_cada_parte_su_transicion') AS resultado;
SELECT pg_temp.espera('314-C4', 'quien publica retira la postulación (decide por la postulante)',
  pg_temp.intento(:'ORG_A', '', :'IDE_A', ARRAY[pg_temp.retira(:'P1')]),
  'rechazado-42501-internship_application_cada_parte_su_transicion') AS resultado;
SELECT pg_temp.espera('314-C5', 'quien publica reescribe el sello de una ya seleccionada',
  pg_temp.intento(:'ORG_A', '', :'IDE_A', ARRAY[pg_temp.cambia(:'P2', format('selected_by = %L', :'IDE_U'))]),
  'rechazado-42501-internship_application_cada_parte_su_transicion') AS resultado;
SELECT pg_temp.espera('314-C6', 'quien publica reescribe el motivo de una ya descartada',
  pg_temp.intento(:'ORG_A', '', :'IDE_A', ARRAY[pg_temp.cambia(:'P3', 'rejected_reason = ''Otro motivo cualquiera.''')]),
  'rechazado-42501-internship_application_cada_parte_su_transicion') AS resultado;
SELECT pg_temp.espera('314-C7', 'quien publica devuelve a postulada una descartada',
  pg_temp.intento(:'ORG_A', '', :'IDE_A', ARRAY[pg_temp.cambia(:'P3', 'status = ''postulada'', rejected_reason = NULL')]),
  'rechazado-42501-internship_application_cada_parte_su_transicion') AS resultado;
SELECT pg_temp.espera('314-C8', 'quien publica selecciona una descartada',
  pg_temp.intento(:'ORG_A', '', :'IDE_A', ARRAY[pg_temp.selecciona(:'P3', :'IDE_A')]),
  'rechazado-42501-internship_application_cada_parte_su_transicion') AS resultado;
SELECT pg_temp.espera('314-C9', 'quien publica selecciona una retirada',
  pg_temp.intento(:'ORG_A', '', :'IDE_A', ARRAY[pg_temp.selecciona(:'P4', :'IDE_A')]),
  'rechazado-42501-internship_application_cada_parte_su_transicion') AS resultado;
SELECT pg_temp.espera('314-C10', 'quien publica descarta una retirada (borra la decisión de la persona)',
  pg_temp.intento(:'ORG_A', '', :'IDE_A', ARRAY[pg_temp.descarta(:'P4')]),
  'rechazado-42501-internship_application_cada_parte_su_transicion') AS resultado;
SELECT pg_temp.espera('314-C11', 'la postulante vuelve a postulada una retirada',
  pg_temp.intento(:'ORG_U', '', :'IDE_U', ARRAY[pg_temp.cambia(:'P4', 'status = ''postulada''')]),
  'rechazado-42501-internship_application_cada_parte_su_transicion') AS resultado;
SELECT pg_temp.espera('314-C12', 'la postulante se retira de una ya descartada (borra el motivo)',
  pg_temp.intento(:'ORG_U', '', :'IDE_U', ARRAY[pg_temp.retira(:'P3')]),
  'rechazado-42501-internship_application_cada_parte_su_transicion') AS resultado;
SELECT pg_temp.espera('314-C23', 'X1: quien publica selecciona con el sello de la identidad de U',
  pg_temp.intento(:'ORG_A', '', :'IDE_A', ARRAY[pg_temp.selecciona(:'P1', :'IDE_U')]),
  'rechazado-42501-internship_application_cada_parte_su_transicion') AS resultado;
SELECT pg_temp.espera('314-C24', 'quien publica selecciona SIN identidad en la sesión',
  pg_temp.intento(:'ORG_A', '', NULL, ARRAY[pg_temp.selecciona(:'P1', :'IDE_A')]),
  'rechazado-42501-internship_application_cada_parte_su_transicion') AS resultado;
SELECT pg_temp.espera('314-C25', 'quien publica retrofecha la selección (selected_at)',
  pg_temp.intento(:'ORG_A', '', :'IDE_A', ARRAY[pg_temp.cambia(:'P1',
    format('status = ''seleccionada'', selected_by = %L, selected_at = now() - interval ''30 days''', :'IDE_A'))]),
  'rechazado-42501-internship_application_cada_parte_su_transicion') AS resultado;
SELECT pg_temp.espera('314-C13', 'LEGÍTIMO: quien publica selecciona una postulada',
  pg_temp.intento(:'ORG_A', '', :'IDE_A', ARRAY[pg_temp.selecciona(:'P1', :'IDE_A')]), 'aceptado') AS resultado;
SELECT pg_temp.espera('314-C14', 'LEGÍTIMO: quien publica descarta una postulada',
  pg_temp.intento(:'ORG_A', '', :'IDE_A', ARRAY[pg_temp.descarta(:'P1')]), 'aceptado') AS resultado;
SELECT pg_temp.espera('314-C15', 'LEGÍTIMO: quien publica descarta una seleccionada sin asignar',
  pg_temp.intento(:'ORG_A', '', :'IDE_A', ARRAY[pg_temp.descarta(:'P2')]), 'aceptado') AS resultado;
SELECT pg_temp.espera('314-C16', 'LEGÍTIMO: la postulante se retira de una postulada',
  pg_temp.intento(:'ORG_U', '', :'IDE_U', ARRAY[pg_temp.retira(:'P1')]), 'aceptado') AS resultado;
SELECT pg_temp.espera('314-C17', 'LEGÍTIMO: la postulante se retira de una seleccionada sin asignar',
  pg_temp.intento(:'ORG_U', '', :'IDE_U', ARRAY[pg_temp.retira(:'P2')]), 'aceptado') AS resultado;
SELECT pg_temp.espera('314-C18', 'LEGÍTIMO: sólo updated_at (contabilidad), por cualquiera de las dos partes',
  pg_temp.intento(:'ORG_U', '', :'IDE_U', ARRAY[format('UPDATE internship_application SET updated_at = now() WHERE id = %L', :'P1')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('314-C19', 'B2: la empresa no da de alta postulación a su propia oportunidad (D14)',
  pg_temp.intento(:'ORG_A', '', :'IDE_A', ARRAY[pg_temp.alta(:'O_A', :'PER5', :'ORG_A', :'IDE_A', '', '')]),
  'rechazado-42501-internship_application_estudiante_inscrita') AS resultado;
SELECT pg_temp.espera('314-C20', 'B2: sin inscripción disponible la universidad no postula (D14)',
  pg_temp.intento(:'ORG_U', '', :'IDE_U', ARRAY[pg_temp.alta(:'O_A', :'PER5', :'ORG_U', :'IDE_U', '', '')]),
  'rechazado-42501-internship_application_estudiante_inscrita') AS resultado;
SELECT pg_temp.espera('314-C21', 'control: la tercera no alcanza la fila (RLS, cero filas)',
  pg_temp.intento(:'ORG_T', '', NULL, ARRAY[pg_temp.selecciona(:'P1', :'IDE_A')]), 'cero') AS resultado;
SELECT pg_temp.espera('314-C22', 'control: una seleccionada y ASIGNADA no se descarta (clave de la asignación, 0019)',
  pg_temp.intento(:'ORG_A', '', :'IDE_A', ARRAY[
    format('INSERT INTO internship_assignment (application_id, starts_on) VALUES (%L, CURRENT_DATE)', :'P2'),
    pg_temp.descarta(:'P2')]),
  'rechazado-23503-internship_assignment_de_seleccionada') AS resultado;

RESET ROLE;

-- ===========================================================================
\echo '314-D — también para el propietario y el superusuario'
-- ===========================================================================
SET LOCAL ROLE vt_migrator;
SELECT pg_temp.espera('314-D1', 'vt_migrator con el inquilino de A reescribe la motivación',
  pg_temp.intento(:'ORG_A', '', NULL, ARRAY[pg_temp.cambia(:'P1', 'motivation = ''Otra motivación''')]),
  'rechazado-23514-internship_application_inmutable') AS resultado;
SELECT pg_temp.espera('314-D2', 'vt_migrator con el inquilino de A da de alta a nombre de U (B2: inscripción ajena)',
  pg_temp.intento(:'ORG_A', '', NULL, ARRAY[pg_temp.alta(:'O_A', :'PER6', :'ORG_U', :'IDE_A', '', '')]),
  'rechazado-42501-internship_application_estudiante_inscrita') AS resultado;
RESET ROLE;
SELECT pg_temp.espera('314-D3', 'el superusuario SIN inquilino selecciona (sin inquilino nadie es parte)',
  pg_temp.intento(NULL, NULL, NULL, ARRAY[pg_temp.selecciona(:'P1', :'IDE_A')]),
  'rechazado-42501-internship_application_cada_parte_su_transicion') AS resultado;
SELECT pg_temp.espera('314-D4', 'el superusuario SIN inquilino reescribe la persona',
  pg_temp.intento(NULL, NULL, NULL, ARRAY[pg_temp.cambia(:'P1', format('applicant_person_id = %L', :'PER5'))]),
  'rechazado-23514-internship_application_inmutable') AS resultado;
SELECT pg_temp.espera('314-D5', 'el superusuario con el inquilino de U se marca seleccionada',
  pg_temp.intento(:'ORG_U', '', NULL, ARRAY[pg_temp.selecciona(:'P1', :'IDE_U')]),
  'rechazado-42501-internship_application_cada_parte_su_transicion') AS resultado;
SELECT pg_temp.espera('314-D6', 'LEGÍTIMO: el superusuario con el inquilino y la identidad de A selecciona',
  pg_temp.intento(:'ORG_A', '', :'IDE_A', ARRAY[pg_temp.selecciona(:'P1', :'IDE_A')]), 'aceptado') AS resultado;

-- ===========================================================================
\echo '314-K — el catálogo: lo que deja la 0111. Sin casts de nombres nuevos.'
-- ===========================================================================
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid
    WHERE t.tgrelid = 'public.internship_application'::regclass
      AND t.tgname = 'internship_application_cada_parte_su_transicion' AND t.tgenabled = 'O'
      AND p.proname = 'vt_internship_application_cada_parte' AND NOT p.prosecdef
      AND pg_get_triggerdef(t.oid) = 'CREATE TRIGGER internship_application_cada_parte_su_transicion BEFORE INSERT OR UPDATE ON public.internship_application FOR EACH ROW EXECUTE FUNCTION vt_internship_application_cada_parte()') = 1,
  '314-K1', '0111: el disparador BEFORE INSERT OR UPDATE, encendido, de invocador',
  '0111: falta el disparador, está apagado, es SECURITY DEFINER o no tiene la forma descrita') AS resultado;
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM pg_policy p WHERE p.polrelid = 'public.internship_application'::regclass) = 1,
  '314-K2', 'la política de la 0019 sigue siendo la única: la 0111 no abre ni cierra lecturas',
  'internship_application tiene otra política') AS resultado;

ROLLBACK;
