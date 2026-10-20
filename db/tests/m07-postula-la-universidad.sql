-- m07-postula-la-universidad.sql — suite de ATAQUE de la migración 0118
-- (#314 grupo 2, decisión del dueño D-20.1 «Postula la universidad»).
--
--   0118  `internship_application.applicant_label` (el nombre de la persona
--         estudiante, escrito por su universidad; sin `person`), con dos CHECK
--         (`internship_application_nombre_dicho`,
--         `internship_application_postulante_dicha`) y un UNIQUE parcial
--         (`internship_application_nombre_unico`); y el disparador de la 0111
--         ampliado: el nombre es INMUTABLE, salvo al retirarse, que puede
--         borrar persona, nombre y motivación (sólo a NULL, en la misma
--         escritura, y sólo la organización postulante).
--
-- Sobre una base sin la 0118 esta suite sale en ROJO: la columna no existe y
-- cada caso que la nombra da FALLA (42703), y la anonimización legítima choca
-- con la inmutabilidad de la 0111. Condiciones:
--   · que las dos partes vean las postulaciones de la partida y la tercera
--     ninguna es una PRECONDICIÓN QUE ABORTA: sin esas lecturas los RECHAZA
--     podrían venir de la RLS y no del disparador;
--   · cada RECHAZA comprueba SQLSTATE Y nombre de la restricción;
--   · cada ACEPTA legítimo se mide con la misma función: no se cierra de más.
--
-- Requisitos: VT-M07-RF-005, VT-M07-RF-009, VT-SEC-TEN-001/004.
--
-- Todo en UNA transacción que termina en ROLLBACK. La partida se siembra como
-- superusuario con el inquilino y la identidad de la parte que actúa (lo que la
-- 0111 exige); los casos corren como `vt_app_runtime`.
-- Para el juez de la puerta: una sentencia `… AS resultado;` por veredicto.
-- juez: al menos 24 PASA

\set ON_ERROR_STOP on

\set PERS_A 'c3180000-0000-4000-8000-0000000000fa'
\set PERS_U 'c3180000-0000-4000-8000-0000000000fb'
\set PERS_V 'c3180000-0000-4000-8000-0000000000fc'
\set IDE_A  'c3180000-0000-4000-8000-0000000001a1'
\set IDE_U  'c3180000-0000-4000-8000-0000000001b1'
\set IDE_V  'c3180000-0000-4000-8000-0000000001c1'
-- A publica (empresa); U y V son universidades que postulan; T es una tercera.
\set ORG_A  'c3180000-0000-4000-8000-00000000000a'
\set ORG_U  'c3180000-0000-4000-8000-00000000000b'
\set ORG_V  'c3180000-0000-4000-8000-00000000000d'
\set ORG_T  'c3180000-0000-4000-8000-00000000000c'
\set O_A    'c3180000-0000-4000-8000-0000000002a1'
-- Postulaciones de U a O_A, por nombre: L1 postulada, L2 seleccionada,
-- L3 seleccionada y asignada, L4 descartada.
\set L1     'c3180000-0000-4000-8000-0000000003b1'
\set L2     'c3180000-0000-4000-8000-0000000003b2'
\set L3     'c3180000-0000-4000-8000-0000000003b3'
\set L4     'c3180000-0000-4000-8000-0000000003b4'

BEGIN;

CREATE FUNCTION pg_temp.fijar(p_org uuid, p_identidad uuid) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('vt.organization_id', COALESCE(p_org::text, ''), true);
  PERFORM set_config('vt.alcance', '', true);
  PERFORM set_config('vt.identity_id', COALESCE(p_identidad::text, ''), true);
END
$$;

CREATE FUNCTION pg_temp.intento(p_org uuid, p_identidad uuid, p_sql text[]) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
  n bigint;
  s text;
  restriccion text;
BEGIN
  PERFORM pg_temp.fijar(p_org, p_identidad);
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
      PERFORM pg_temp.fijar(NULL, NULL);
      IF SQLERRM LIKE '%row-level security%' THEN RETURN 'rechazado-rls'; END IF;
      RETURN 'rechazado-' || SQLSTATE || '-' || COALESCE(restriccion, '');
  END;
  PERFORM pg_temp.fijar(NULL, NULL);
  IF n = 0 THEN RETURN 'cero'; END IF;
  RETURN 'aceptado';
END
$$;

CREATE FUNCTION pg_temp.cuenta(p_org uuid, p_sql text) RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  PERFORM pg_temp.fijar(p_org, NULL);
  EXECUTE p_sql INTO n;
  PERFORM pg_temp.fijar(NULL, NULL);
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

CREATE FUNCTION pg_temp.cambia(p_id uuid, p_set text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT format('UPDATE internship_application SET %s, updated_at = now() WHERE id = %L', p_set, p_id)
$$;
-- Retirarse como lo hace `retirarPostulacion`: estado, sin sello, y borrando
-- persona, nombre y motivación.
CREATE FUNCTION pg_temp.retira_y_borra(p_id uuid) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT pg_temp.cambia(p_id, 'status = ''retirada'', selected_by = NULL, selected_at = NULL, rejected_reason = NULL, '
                              'applicant_person_id = NULL, applicant_label = NULL, motivation = NULL')
$$;
-- El alta como la hace `registrarPostulacion`: sin persona, con el nombre.
CREATE FUNCTION pg_temp.alta(p_org uuid, p_quien uuid, p_nombre text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT format('INSERT INTO internship_application (opportunity_id, applicant_person_id, applicant_label, '
                'applicant_organization_id, registered_by, motivation) VALUES (%L, NULL, %L, %L, %L, %L)',
                'c3180000-0000-4000-8000-0000000002a1', p_nombre, p_org, p_quien, 'Le interesa la cadena de frío.')
$$;

-- ---------------------------------------------------------------------------
\echo '== Partida: empresa A publica; universidades U y V postulan; tercera T =='
INSERT INTO person (id, full_name) VALUES
  (:'PERS_A', 'Gestora de A de la suite 318'),
  (:'PERS_U', 'Gestora de U de la suite 318'),
  (:'PERS_V', 'Gestora de V de la suite 318');
INSERT INTO vt_identity (id, person_id) VALUES (:'IDE_A', :'PERS_A'), (:'IDE_U', :'PERS_U'), (:'IDE_V', :'PERS_V');
INSERT INTO organization (id, legal_name, kind, region) VALUES
  (:'ORG_A', 'Empresa A de la suite 318',       'empresa',     'Ñuble'),
  (:'ORG_U', 'Universidad U de la suite 318',   'universidad', 'Ñuble'),
  (:'ORG_V', 'Universidad V de la suite 318',   'universidad', 'Ñuble'),
  (:'ORG_T', 'Empresa T de la suite 318',       'empresa',     'Ñuble');
INSERT INTO internship_opportunity (id, organization_id, kind, title, status, applications_close_on, created_by) VALUES
  (:'O_A', :'ORG_A', 'practica', 'Práctica de A (suite 318)', 'publicada', CURRENT_DATE + 30, :'IDE_A');

SELECT pg_temp.fijar(:'ORG_U', :'IDE_U');
INSERT INTO internship_application (id, opportunity_id, applicant_label, applicant_organization_id, registered_by, motivation) VALUES
  (:'L1', :'O_A', 'Estudiante uno 318',    :'ORG_U', :'IDE_U', 'Motivación uno.'),
  (:'L2', :'O_A', 'Estudiante dos 318',    :'ORG_U', :'IDE_U', 'Motivación dos.'),
  (:'L3', :'O_A', 'Estudiante tres 318',   :'ORG_U', :'IDE_U', 'Motivación tres.'),
  (:'L4', :'O_A', 'Estudiante cuatro 318', :'ORG_U', :'IDE_U', 'Motivación cuatro.');
SELECT pg_temp.fijar(:'ORG_A', :'IDE_A');
UPDATE internship_application SET status = 'seleccionada', selected_by = :'IDE_A', selected_at = now() WHERE id IN (:'L2', :'L3');
UPDATE internship_application SET status = 'descartada', rejected_reason = 'No cumple la disponibilidad.' WHERE id = :'L4';
INSERT INTO internship_assignment (application_id, starts_on) VALUES (:'L3', CURRENT_DATE);
SELECT pg_temp.fijar(NULL, NULL);

SELECT pg_temp.veredicto(
  (SELECT string_agg(status || ':' || (applicant_person_id IS NULL)::text, ',' ORDER BY id)
     FROM internship_application WHERE id IN (:'L1', :'L2', :'L3', :'L4'))
    = 'postulada:true,seleccionada:true,seleccionada:true,descartada:true',
  '318-00a', 'la partida existe: cuatro postulaciones de U por nombre, sin persona (L1 postulada, L2 y L3 seleccionadas, L4 descartada)',
  'la partida no se sembró como se describe: el resto de la suite sería vacuo') AS resultado;

SET LOCAL ROLE vt_app_runtime;

\echo '318-00b — PRECONDICIONES: A y U ven las cuatro; T y V, ninguna. Si no, aborta.'
DO $$
BEGIN
  IF pg_temp.cuenta('c3180000-0000-4000-8000-00000000000a',
       'SELECT count(*) FROM internship_application WHERE opportunity_id = ''c3180000-0000-4000-8000-0000000002a1''') <> 4
     OR pg_temp.cuenta('c3180000-0000-4000-8000-00000000000b',
       'SELECT count(*) FROM internship_application WHERE opportunity_id = ''c3180000-0000-4000-8000-0000000002a1''') <> 4
     OR pg_temp.cuenta('c3180000-0000-4000-8000-00000000000c',
       'SELECT count(*) FROM internship_application WHERE opportunity_id = ''c3180000-0000-4000-8000-0000000002a1''') <> 0
     OR pg_temp.cuenta('c3180000-0000-4000-8000-00000000000d',
       'SELECT count(*) FROM internship_application WHERE opportunity_id = ''c3180000-0000-4000-8000-0000000002a1''') <> 0 THEN
    RAISE EXCEPTION 'precondición: las partes no ven lo suyo o una tercera ve algo; la suite no mide lo que dice y se detiene';
  END IF;
END
$$;
SELECT pg_temp.veredicto(true, '318-00b', 'A y U ven las cuatro; T y V ninguna', '') AS resultado;

-- ===========================================================================
\echo '318-A — el nombre no se reescribe (23514, internship_application_inmutable)'
-- ===========================================================================
SELECT pg_temp.espera('318-A1', 'quien publica reescribe el nombre de una postulación de U',
  pg_temp.intento(:'ORG_A', :'IDE_A', ARRAY[pg_temp.cambia(:'L1', 'applicant_label = ''Otra persona''')]),
  'rechazado-23514-internship_application_inmutable') AS resultado;
SELECT pg_temp.espera('318-A2', 'la postulante reescribe el nombre de su propia postulación',
  pg_temp.intento(:'ORG_U', :'IDE_U', ARRAY[pg_temp.cambia(:'L1', 'applicant_label = ''Otra persona''')]),
  'rechazado-23514-internship_application_inmutable') AS resultado;
SELECT pg_temp.espera('318-A3', 'quien publica borra el nombre sin que nadie se retire',
  pg_temp.intento(:'ORG_A', :'IDE_A', ARRAY[pg_temp.cambia(:'L1', 'applicant_label = NULL')]),
  'rechazado-23514-internship_application_inmutable') AS resultado;
SELECT pg_temp.espera('318-A4', 'la postulante borra el nombre sin retirarse',
  pg_temp.intento(:'ORG_U', :'IDE_U', ARRAY[pg_temp.cambia(:'L1', 'applicant_label = NULL')]),
  'rechazado-23514-internship_application_inmutable') AS resultado;
SELECT pg_temp.espera('318-A5', 'la postulante se retira y CAMBIA el nombre (no lo borra)',
  pg_temp.intento(:'ORG_U', :'IDE_U', ARRAY[pg_temp.cambia(:'L1', 'status = ''retirada'', applicant_label = ''Otra persona''')]),
  'rechazado-23514-internship_application_inmutable') AS resultado;
SELECT pg_temp.espera('318-A6', 'la postulante se retira y pone una persona (no la borra)',
  pg_temp.intento(:'ORG_U', :'IDE_U', ARRAY[pg_temp.cambia(:'L1', format('status = ''retirada'', applicant_person_id = %L', :'PERS_U'))]),
  'rechazado-23514-internship_application_inmutable') AS resultado;
SELECT pg_temp.espera('318-A7', 'la postulante borra el nombre de una DESCARTADA (no es retirarse)',
  pg_temp.intento(:'ORG_U', :'IDE_U', ARRAY[pg_temp.retira_y_borra(:'L4')]),
  'rechazado-23514-internship_application_inmutable') AS resultado;
SELECT pg_temp.espera('318-A8', 'quien publica «retira y borra» una postulación de U (decide por la postulante)',
  pg_temp.intento(:'ORG_A', :'IDE_A', ARRAY[pg_temp.retira_y_borra(:'L1')]),
  'rechazado-42501-internship_application_cada_parte_su_transicion') AS resultado;
SELECT pg_temp.espera('318-A9', 'LEGÍTIMO: la postulante se retira de una postulada y borra persona, nombre y motivación',
  pg_temp.intento(:'ORG_U', :'IDE_U', ARRAY[pg_temp.retira_y_borra(:'L1')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('318-A10', 'LEGÍTIMO: la postulante se retira de una seleccionada sin asignar y la anonimiza',
  pg_temp.intento(:'ORG_U', :'IDE_U', ARRAY[pg_temp.retira_y_borra(:'L2')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('318-A11', 'control: una seleccionada y ASIGNADA no se retira (clave de la asignación, 0019)',
  pg_temp.intento(:'ORG_U', :'IDE_U', ARRAY[pg_temp.retira_y_borra(:'L3')]),
  'rechazado-23503-internship_assignment_de_seleccionada') AS resultado;
SELECT pg_temp.espera('318-A12', 'control: la tercera no alcanza la fila (RLS, cero filas)',
  pg_temp.intento(:'ORG_T', NULL, ARRAY[pg_temp.cambia(:'L1', 'applicant_label = ''Otra persona''')]),
  'cero') AS resultado;

-- ===========================================================================
\echo '318-B — el alta por nombre'
-- ===========================================================================
SELECT pg_temp.espera('318-B1', 'LEGÍTIMO: la universidad postula a una estudiante por su nombre, sin persona',
  pg_temp.intento(:'ORG_U', :'IDE_U', ARRAY[pg_temp.alta(:'ORG_U', :'IDE_U', 'Estudiante nueva 318')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('318-B2', 'un alta sin persona y sin nombre',
  pg_temp.intento(:'ORG_U', :'IDE_U', ARRAY[replace(pg_temp.alta(:'ORG_U', :'IDE_U', 'X'), '''X''', 'NULL')]),
  'rechazado-23514-internship_application_postulante_dicha') AS resultado;
SELECT pg_temp.espera('318-B3', 'un nombre de un carácter (sin contar espacios)',
  pg_temp.intento(:'ORG_U', :'IDE_U', ARRAY[pg_temp.alta(:'ORG_U', :'IDE_U', '  a  ')]),
  'rechazado-23514-internship_application_nombre_dicho') AS resultado;
SELECT pg_temp.espera('318-B4', 'un nombre de 121 caracteres',
  pg_temp.intento(:'ORG_U', :'IDE_U', ARRAY[pg_temp.alta(:'ORG_U', :'IDE_U', repeat('n', 121))]),
  'rechazado-23514-internship_application_nombre_dicho') AS resultado;
SELECT pg_temp.espera('318-B5', 'el mismo nombre otra vez, con otras mayúsculas y espacios, a la misma oportunidad',
  pg_temp.intento(:'ORG_U', :'IDE_U', ARRAY[pg_temp.alta(:'ORG_U', :'IDE_U', '  ESTUDIANTE   dos 318 ')]),
  'rechazado-23505-internship_application_nombre_unico') AS resultado;
SELECT pg_temp.espera('318-B6', 'LEGÍTIMO: el mismo nombre desde OTRA universidad (V) a la misma oportunidad',
  pg_temp.intento(:'ORG_V', :'IDE_V', ARRAY[pg_temp.alta(:'ORG_V', :'IDE_V', 'Estudiante dos 318')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('318-B7', 'quien publica da de alta por nombre a nombre de U (0111 sigue)',
  pg_temp.intento(:'ORG_A', :'IDE_A', ARRAY[pg_temp.alta(:'ORG_U', :'IDE_A', 'Estudiante de A 318')]),
  'rechazado-42501-internship_application_cada_parte_su_transicion') AS resultado;
SELECT pg_temp.espera('318-B8', 'LEGÍTIMO: tras retirarse y anonimizar, la universidad puede volver a postular ese nombre',
  pg_temp.intento(:'ORG_U', :'IDE_U', ARRAY[pg_temp.retira_y_borra(:'L1'), pg_temp.alta(:'ORG_U', :'IDE_U', 'Estudiante uno 318')]),
  'aceptado') AS resultado;

RESET ROLE;

-- ===========================================================================
\echo '318-K — el catálogo que deja la 0118'
-- ===========================================================================
SELECT pg_temp.veredicto(
  (SELECT NOT attnotnull FROM pg_attribute
    WHERE attrelid = 'public.internship_application'::regclass AND attname = 'applicant_person_id') IS TRUE
  AND (SELECT count(*) FROM pg_attribute
        WHERE attrelid = 'public.internship_application'::regclass AND attname = 'applicant_label' AND NOT attnotnull) = 1,
  '318-K1', 'applicant_person_id admite NULL y applicant_label existe, nullable',
  'falta applicant_label o applicant_person_id sigue NOT NULL') AS resultado;
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM pg_policy p WHERE p.polrelid = 'public.internship_application'::regclass) = 1
  AND (SELECT count(*) FROM pg_trigger t WHERE t.tgrelid = 'public.internship_application'::regclass AND NOT t.tgisinternal) = 1,
  '318-K2', 'la política de la 0019 sigue siendo la única y el disparador de la 0111 el único de usuario',
  'internship_application tiene otra política u otro disparador') AS resultado;

ROLLBACK;
