-- m03-el-documento-es-de-su-sujeto.sql — suite de ATAQUE de la migración 0107
-- (#374; hallazgo H-X del CONTRA de la pieza 2 de #335).
--
--   0107  Disparador `file_asset_sujeto_valido`: el sujeto polimórfico de un
--         documento (`subject_type`, `subject_id`: challenge, meeting, project,
--         agreement, funding_application_item) existe y es de la MISMA
--         organización que el documento, sin rama de alcance.
--
-- Sobre una base sin la 0107 esta suite sale en ROJO: los casos que la
-- migración cambia de ACEPTA a RECHAZA dan FALLA (medido sobre las 92
-- migraciones hasta la 0106). Condiciones del acta del 15-10
-- (`gobernanza/gates/CONCILIO_2026-10-15_ACTA_335.md`):
--   · la siembra declara la MISMA región en A, B, C y el operador E; que el
--     operador LEA el desafío enviado de A (alcance `admisibilidad`) y que la
--     dueña lea sus cinco sujetos son PRECONDICIONES QUE ABORTAN: sin esas
--     lecturas los contrastes desaparecerían sin fallar;
--   · cada RECHAZA esperado comprueba SQLSTATE Y nombre de la restricción: un
--     rechazo de la RLS o de un CHECK no cuenta.
--
-- Requisitos: VT-SEC-TEN-001/004 (aislamiento entre organizaciones);
-- VT-TST-SEC-TEN-004 (aislamiento cross-tenant en archivos).
--
-- Todo ocurre en UNA transacción que termina en ROLLBACK. La partida se siembra
-- como superusuario, con organizaciones, personas e identidades propias; los
-- casos corren como `vt_app_runtime` (sin superusuario ni BYPASSRLS) con el
-- inquilino, la identidad y el alcance fijados como lo hace el API; algunos como
-- `vt_migrator` (propietario de las tablas) y como superusuario.
--
-- `pg_temp.intento` ejecuta una o varias sentencias, deshace SIEMPRE lo que
-- hizo, y dice qué hizo el motor: 'aceptado', 'cero' (la RLS dejó la fila
-- fuera), 'rechazado-rls', o 'rechazado-<SQLSTATE>-<restricción>'.
-- Para el juez de la puerta: una sentencia `… AS resultado;` por veredicto.
-- juez: al menos 58 PASA

\set ON_ERROR_STOP on

\set PER1   'b3740000-0000-4000-8000-0000000000f0'
\set IDE1   'b3740000-0000-4000-8000-0000000000f1'
\set PER2   'b3740000-0000-4000-8000-0000000000f2'
\set IDE2   'b3740000-0000-4000-8000-0000000000f3'
-- Organizaciones, todas de la misma región declarada.
\set ORG_A  'b3740000-0000-4000-8000-00000000000a'
\set ORG_B  'b3740000-0000-4000-8000-00000000000b'
\set ORG_C  'b3740000-0000-4000-8000-00000000000c'
\set ORG_E  'b3740000-0000-4000-8000-00000000000e'
\set N_A3   'b3740000-0000-4000-8000-0000000000a3'
\set N_C1   'b3740000-0000-4000-8000-0000000000c1'
\set N_A1   'b3740000-0000-4000-8000-0000000000a1'
-- Sujetos de A, uno por tipo (d3: desafío enviado; dd: desafío directo).
\set D3     'b3740000-0000-4000-8000-0000000000d3'
\set DD     'b3740000-0000-4000-8000-0000000000dd'
\set M_A    'b3740000-0000-4000-8000-0000000001a1'
\set P_A    'b3740000-0000-4000-8000-0000000002a1'
\set G_A    'b3740000-0000-4000-8000-0000000003a1'
\set FS     'b3740000-0000-4000-8000-0000000004f1'
\set FI     'b3740000-0000-4000-8000-0000000004f2'
\set FC     'b3740000-0000-4000-8000-0000000004f3'
\set FA_A   'b3740000-0000-4000-8000-0000000004a1'
\set IT_A   'b3740000-0000-4000-8000-0000000005a1'
-- Sujetos de C: un desafío y un ítem de postulación.
\set DC     'b3740000-0000-4000-8000-0000000000dc'
\set FA_C   'b3740000-0000-4000-8000-0000000004c1'
\set IT_C   'b3740000-0000-4000-8000-0000000005c1'
\set NO     'b3740000-0000-4000-8000-00000000dead'
-- Un documento ya escrito: de la reunión de A.
\set F_M    'b3740000-0000-4000-8000-0000000006a1'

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

CREATE FUNCTION pg_temp.cuenta(p_org uuid, p_alcance text, p_identidad uuid, p_sql text) RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  PERFORM pg_temp.fijar(p_org, p_alcance, p_identidad);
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

-- El INSERT de un documento con sujeto, como lo escriben
-- `agreement-document.service.ts` y `funding-document.service.ts`.
CREATE FUNCTION pg_temp.adjunta(p_org uuid, p_tipo text, p_sujeto uuid, p_identidad uuid, p_nombre text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT format('INSERT INTO file_asset (organization_id, need_id, subject_type, subject_id, uploaded_by, file_name, mime_type, size_bytes, content) '
                'VALUES (%L, NULL, %L, %L, %L, %L, %L, 3, %L)', p_org, p_tipo, p_sujeto, p_identidad, p_nombre, 'text/plain', 'abc')
$$;

-- ---------------------------------------------------------------------------
\echo '== Partida: empresa A, universidad B, empresa C y operador E, todas de Ñuble =='
INSERT INTO person (id, full_name) VALUES
  (:'PER1', 'Persona uno de la suite 374'),
  (:'PER2', 'Persona dos de la suite 374');
INSERT INTO vt_identity (id, person_id) VALUES (:'IDE1', :'PER1'), (:'IDE2', :'PER2');

INSERT INTO organization (id, legal_name, kind, region) VALUES
  (:'ORG_A', 'Empresa A de la suite 374',     'empresa',     'Ñuble'),
  (:'ORG_B', 'Universidad B de la suite 374', 'universidad', 'Ñuble'),
  (:'ORG_C', 'Empresa C de la suite 374',     'empresa',     'Ñuble'),
  (:'ORG_E', 'Operador E de la suite 374',    'operador',    'Ñuble');

INSERT INTO need (id, organization_id, created_by, title, status) VALUES
  (:'N_A3', :'ORG_A', :'IDE1', 'A · convertida, desafío enviado', 'converted'),
  (:'N_C1', :'ORG_C', :'IDE1', 'C · borrador',                    'draft'),
  (:'N_A1', :'ORG_A', :'IDE1', 'A · borrador',                    'draft');
INSERT INTO challenge (id, organization_id, need_id, created_by, title, objective, scope, status) VALUES
  (:'D3', :'ORG_A', :'N_A3', :'IDE1', 'Desafío de a3, enviado', 'Objetivo', 'Alcance', 'submitted'),
  (:'DD', :'ORG_A', NULL,    :'IDE1', 'Desafío directo de A',   'Objetivo', 'Alcance', 'draft'),
  (:'DC', :'ORG_C', NULL,    :'IDE1', 'Desafío directo de C',   'Objetivo', 'Alcance', 'draft');
INSERT INTO meeting (id, organization_id, title, held_at, created_by) VALUES
  (:'M_A', :'ORG_A', 'Reunión de A', now() - interval '1 day', :'IDE1');
INSERT INTO project (id, organization_id, created_by, title) VALUES
  (:'P_A', :'ORG_A', :'IDE1', 'Proyecto de A');
INSERT INTO agreement (id, organization_id, created_by, title) VALUES
  (:'G_A', :'ORG_A', :'IDE1', 'Convenio de A con C como parte');
-- C es PARTE del convenio de A: no por eso lo lee ni le adjunta (0017).
INSERT INTO agreement_organization (agreement_id, organization_id, role) VALUES
  (:'G_A', :'ORG_C', 'firmante');
INSERT INTO funding_source (id, name, kind, official_url, verified_on) VALUES
  (:'FS', 'Fuente de la suite 374', 'estado', 'https://example.org/374', CURRENT_DATE);
INSERT INTO funding_instrument (id, source_id, name, official_url, verified_on) VALUES
  (:'FI', :'FS', 'Instrumento de la suite 374', 'https://example.org/374/i', CURRENT_DATE);
INSERT INTO funding_call (id, instrument_id, name, official_url, verified_on) VALUES
  (:'FC', :'FI', 'Convocatoria de la suite 374', 'https://example.org/374/c', CURRENT_DATE);
INSERT INTO funding_application (id, organization_id, call_id, title) VALUES
  (:'FA_A', :'ORG_A', :'FC', 'Postulación de A'),
  (:'FA_C', :'ORG_C', :'FC', 'Postulación de C');
INSERT INTO funding_application_item (id, application_id, label) VALUES
  (:'IT_A', :'FA_A', 'Carta de apoyo de A'),
  (:'IT_C', :'FA_C', 'Carta de apoyo de C');
-- Con el inquilino de A, como lo escribiría el API: así la siembra no depende de
-- que quien siembra salte la RLS (una función de definidor no lo haría).
SELECT pg_temp.fijar(:'ORG_A', '', :'IDE1');
INSERT INTO file_asset (id, organization_id, need_id, subject_type, subject_id, uploaded_by, file_name, mime_type, size_bytes, content) VALUES
  (:'F_M', :'ORG_A', NULL, 'meeting', :'M_A', :'IDE1', 'acta.txt', 'text/plain', 3, 'abc');
SELECT pg_temp.fijar(NULL, NULL, NULL);

SELECT pg_temp.veredicto(
  (SELECT count(*) FROM organization WHERE id IN (:'ORG_A', :'ORG_B', :'ORG_C', :'ORG_E') AND region = 'Ñuble') = 4
  AND (SELECT count(*) FROM challenge WHERE organization_id IN (:'ORG_A', :'ORG_C')) = 3
  AND (SELECT submitted_at IS NOT NULL FROM challenge WHERE id = :'D3')
  AND (SELECT count(*) FROM funding_application_item WHERE id IN (:'IT_A', :'IT_C')) = 2
  AND (SELECT count(*) FROM file_asset WHERE id = :'F_M') = 1,
  '374-00a', 'la partida existe: 4 organizaciones de Ñuble, 3 desafíos (d3 con envío sellado), 2 ítems y 1 documento de reunión',
  'la partida no se sembró como se describe: el resto de la suite sería vacuo') AS resultado;

SET LOCAL ROLE vt_app_runtime;

\echo '374-00b — PRECONDICIONES: la dueña lee sus cinco sujetos; el operador E lee d3; C no lee el convenio de A. Si no, aborta.'
SELECT pg_temp.veredicto(
  pg_temp.cuenta(:'ORG_A', '', :'IDE1', format(
    'SELECT (SELECT count(*) FROM challenge WHERE id = %L) + (SELECT count(*) FROM meeting WHERE id = %L) '
    '+ (SELECT count(*) FROM project WHERE id = %L) + (SELECT count(*) FROM agreement WHERE id = %L) '
    '+ (SELECT count(*) FROM funding_application_item WHERE id = %L)', :'DD', :'M_A', :'P_A', :'G_A', :'IT_A')) = 5,
  '374-00b', 'la dueña A ve sus cinco sujetos, uno por tipo (5)',
  'la dueña no ve alguno de sus sujetos: los ACEPTA de abajo no medirían nada') AS resultado;
SELECT pg_temp.veredicto(
  pg_temp.cuenta(:'ORG_E', 'admisibilidad', :'IDE2', format('SELECT count(*) FROM challenge WHERE id = %L', :'D3')) = 1,
  '374-00c', 'el operador E lee el desafío enviado d3 de A (alcance admisibilidad): 1',
  'el operador NO lee d3: el contraste «lector que no escribe» no mide nada') AS resultado;
SELECT pg_temp.veredicto(
  pg_temp.cuenta(:'ORG_C', '', :'IDE1', format('SELECT count(*) FROM agreement WHERE id = %L', :'G_A')) = 0,
  '374-00d', 'C, parte del convenio de A, no lo lee (0017: lo ve sólo quien lo registra)',
  'C lee el convenio de A: hay un caso legítimo cruzado que esta suite no contempla') AS resultado;
DO $$
BEGIN
  IF pg_temp.cuenta('b3740000-0000-4000-8000-00000000000a', '', 'b3740000-0000-4000-8000-0000000000f1',
       'SELECT (SELECT count(*) FROM challenge WHERE id = ''b3740000-0000-4000-8000-0000000000dd'') '
       '+ (SELECT count(*) FROM meeting WHERE id = ''b3740000-0000-4000-8000-0000000001a1'') '
       '+ (SELECT count(*) FROM project WHERE id = ''b3740000-0000-4000-8000-0000000002a1'') '
       '+ (SELECT count(*) FROM agreement WHERE id = ''b3740000-0000-4000-8000-0000000003a1'') '
       '+ (SELECT count(*) FROM funding_application_item WHERE id = ''b3740000-0000-4000-8000-0000000005a1'')') <> 5
     OR pg_temp.cuenta('b3740000-0000-4000-8000-00000000000e', 'admisibilidad', 'b3740000-0000-4000-8000-0000000000f3',
       'SELECT count(*) FROM challenge WHERE id = ''b3740000-0000-4000-8000-0000000000d3''') <> 1
     OR pg_temp.cuenta('b3740000-0000-4000-8000-00000000000c', '', 'b3740000-0000-4000-8000-0000000000f1',
       'SELECT count(*) FROM agreement WHERE id = ''b3740000-0000-4000-8000-0000000003a1''') <> 0 THEN
    RAISE EXCEPTION 'precondición: la dueña no ve sus sujetos, el operador no lee lo enviado o una parte lee el convenio ajeno; la suite no mide lo que dice y se detiene';
  END IF;
END
$$;

RESET ROLE;

-- ===========================================================================
-- Estructura: lo que deja la 0107 en el catálogo.
-- ===========================================================================
\echo '374-E — la migración está en esta base'
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM pg_trigger t
    WHERE t.tgrelid = 'public.file_asset'::regclass AND t.tgname = 'file_asset_sujeto_valido'
      AND NOT t.tgisinternal AND t.tgenabled = 'O'
      -- Atado a la función de public, sin cast (sin la 0107 el cast abortaría la suite).
      AND t.tgfoid = (SELECT p.oid FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
                         AND p.proname = 'vt_file_asset_sujeto_valido' AND p.pronargs = 0)
      AND pg_get_triggerdef(t.oid) = 'CREATE TRIGGER file_asset_sujeto_valido BEFORE INSERT OR UPDATE OF subject_type, subject_id, organization_id ON public.file_asset FOR EACH ROW WHEN (((new.subject_type IS NOT NULL) AND (new.need_id IS NULL))) EXECUTE FUNCTION vt_file_asset_sujeto_valido()') = 1,
  '374-E1', '0107: el disparador, en INSERT y en UPDATE de subject_type, subject_id y organization_id, cuando hay sujeto y no necesidad',
  '0107: falta el disparador file_asset_sujeto_valido o no tiene la forma descrita') AS resultado;
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'vt_file_asset_sujeto_valido'
      AND NOT p.prosecdef AND p.proconfig IS NULL) = 1,
  '374-E2', 'la función es de invocador y sin SET propio (lee el sujeto con la RLS de quien escribe)',
  'falta la función o es SECURITY DEFINER / lleva SET propio') AS resultado;
-- Los tipos que la función conoce son exactamente los que admite el CHECK: si
-- una migración amplía el CHECK sin ampliar la función, el tipo nuevo pasaría
-- sin barrera (la función deja al CHECK lo que no conoce).
SELECT pg_temp.veredicto(
  (SELECT array_agg(DISTINCT m[1] ORDER BY m[1])
     FROM pg_proc p, regexp_matches(p.prosrc, 'NEW\.subject_type = ''([a-z_]+)''', 'g') AS m
    WHERE p.proname = 'vt_file_asset_sujeto_valido')
  = (SELECT array_agg(DISTINCT m[1] ORDER BY m[1])
       FROM pg_constraint k, regexp_matches(pg_get_constraintdef(k.oid), '''([a-z_]+)''::text', 'g') AS m
      WHERE k.conrelid = 'public.file_asset'::regclass AND k.conname = 'file_asset_subject_type_check')
  AND (SELECT count(*) FROM pg_constraint k, regexp_matches(pg_get_constraintdef(k.oid), '''([a-z_]+)''::text', 'g') AS m
        WHERE k.conrelid = 'public.file_asset'::regclass AND k.conname = 'file_asset_subject_type_check') = 5,
  '374-E3', 'la función conoce exactamente los cinco tipos del CHECK file_asset_subject_type_check',
  'la lista de tipos de la función y la del CHECK difieren (o la función no existe)') AS resultado;
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM pg_class c
    WHERE c.relnamespace = 'public'::regnamespace
      AND c.relname IN ('file_asset', 'challenge', 'meeting', 'project', 'agreement', 'funding_application', 'funding_application_item')
      AND c.relrowsecurity AND c.relforcerowsecurity) = 7,
  '374-E4', 'las siete tablas siguen con la RLS habilitada y forzada',
  'alguna de las siete tablas quedó sin la RLS forzada') AS resultado;

SET LOCAL ROLE vt_app_runtime;

-- ===========================================================================
-- A · lo que sigue valiendo: la dueña adjunta a su sujeto, uno por tipo.
-- ===========================================================================
\echo '374-A — la dueña adjunta a sus sujetos, como el API'
SELECT pg_temp.espera('374-A.desafio', 'A adjunta a su desafío directo dd',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.adjunta(:'ORG_A', 'challenge', :'DD', :'IDE1', 'a.txt')]), 'aceptado') AS resultado;
SELECT pg_temp.espera('374-A.desafio-enviado', 'A adjunta a su desafío enviado d3',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.adjunta(:'ORG_A', 'challenge', :'D3', :'IDE1', 'a.txt')]), 'aceptado') AS resultado;
SELECT pg_temp.espera('374-A.reunion', 'A adjunta a su reunión',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.adjunta(:'ORG_A', 'meeting', :'M_A', :'IDE1', 'a.txt')]), 'aceptado') AS resultado;
SELECT pg_temp.espera('374-A.proyecto', 'A adjunta a su proyecto',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.adjunta(:'ORG_A', 'project', :'P_A', :'IDE1', 'a.txt')]), 'aceptado') AS resultado;
SELECT pg_temp.espera('374-A.convenio', 'A adjunta a su convenio (agreement-document.service.ts)',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.adjunta(:'ORG_A', 'agreement', :'G_A', :'IDE1', 'a.txt')]), 'aceptado') AS resultado;
SELECT pg_temp.espera('374-A.item', 'A adjunta al ítem de su postulación (funding-document.service.ts)',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.adjunta(:'ORG_A', 'funding_application_item', :'IT_A', :'IDE1', 'a.txt')]), 'aceptado') AS resultado;
SELECT pg_temp.espera('374-A.item-C', 'C adjunta al ítem de SU postulación',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[pg_temp.adjunta(:'ORG_C', 'funding_application_item', :'IT_C', :'IDE1', 'c.txt')]), 'aceptado') AS resultado;
SELECT pg_temp.espera('374-A.desafio-C', 'C adjunta a SU desafío',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[pg_temp.adjunta(:'ORG_C', 'challenge', :'DC', :'IDE1', 'c.txt')]), 'aceptado') AS resultado;
SELECT pg_temp.espera('374-A.necesidad', 'documento de necesidad (sin sujeto): el disparador no se evalúa',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('INSERT INTO file_asset (organization_id, need_id, uploaded_by, file_name, mime_type, size_bytes, content) VALUES (%L, %L, %L, %L, %L, 3, %L)',
           :'ORG_A', :'N_A3', :'IDE1', 'n.txt', 'text/plain', 'abc')]), 'aceptado') AS resultado;

-- ===========================================================================
-- X · la empresa C cuelga un documento SUYO de un sujeto de A (en HEAD: aceptado).
-- ===========================================================================
\echo '374-X — un sujeto de otra organización, uno por tipo (23503 file_asset_sujeto_valido)'
SELECT pg_temp.espera('374-X.desafio', 'C adjunta al desafío dd de A',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[pg_temp.adjunta(:'ORG_C', 'challenge', :'DD', :'IDE1', 'x.txt')]),
  'rechazado-23503-file_asset_sujeto_valido') AS resultado;
SELECT pg_temp.espera('374-X.reunion', 'C adjunta a la reunión de A',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[pg_temp.adjunta(:'ORG_C', 'meeting', :'M_A', :'IDE1', 'x.txt')]),
  'rechazado-23503-file_asset_sujeto_valido') AS resultado;
SELECT pg_temp.espera('374-X.proyecto', 'C adjunta al proyecto de A',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[pg_temp.adjunta(:'ORG_C', 'project', :'P_A', :'IDE1', 'x.txt')]),
  'rechazado-23503-file_asset_sujeto_valido') AS resultado;
SELECT pg_temp.espera('374-X.convenio', 'C, PARTE del convenio de A, le adjunta un documento suyo',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[pg_temp.adjunta(:'ORG_C', 'agreement', :'G_A', :'IDE1', 'x.txt')]),
  'rechazado-23503-file_asset_sujeto_valido') AS resultado;
SELECT pg_temp.espera('374-X.item', 'C adjunta al ítem de la postulación de A',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[pg_temp.adjunta(:'ORG_C', 'funding_application_item', :'IT_A', :'IDE1', 'x.txt')]),
  'rechazado-23503-file_asset_sujeto_valido') AS resultado;
SELECT pg_temp.espera('374-X.item-inverso', 'A adjunta al ítem de la postulación de C',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.adjunta(:'ORG_A', 'funding_application_item', :'IT_C', :'IDE1', 'x.txt')]),
  'rechazado-23503-file_asset_sujeto_valido') AS resultado;

-- Q3.d del CONTRA: una sola sentencia con varias filas, una propia y una ajena:
-- el disparador es por fila y la sentencia se rechaza entera.
SELECT pg_temp.espera('374-X.varias-filas', 'A, en un INSERT … SELECT de dos filas: su reunión y el desafío dc de C',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('INSERT INTO file_asset (organization_id, subject_type, subject_id, uploaded_by, file_name, mime_type, size_bytes, content) '
           'SELECT %L, t, s, %L, %L, %L, 3, %L FROM (VALUES (%L::text, %L::uuid), (%L, %L)) v(t, s)',
           :'ORG_A', :'IDE1', 'm.txt', 'text/plain', 'abc', 'meeting', :'M_A', 'challenge', :'DC')]),
  'rechazado-23503-file_asset_sujeto_valido') AS resultado;

\echo '374-N — un sujeto que no existe, uno por tipo (en HEAD: aceptado)'
SELECT pg_temp.espera('374-N.desafio', 'A adjunta a un desafío inexistente',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.adjunta(:'ORG_A', 'challenge', :'NO', :'IDE1', 'n.txt')]),
  'rechazado-23503-file_asset_sujeto_valido') AS resultado;
SELECT pg_temp.espera('374-N.reunion', 'A adjunta a una reunión inexistente',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.adjunta(:'ORG_A', 'meeting', :'NO', :'IDE1', 'n.txt')]),
  'rechazado-23503-file_asset_sujeto_valido') AS resultado;
SELECT pg_temp.espera('374-N.proyecto', 'A adjunta a un proyecto inexistente',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.adjunta(:'ORG_A', 'project', :'NO', :'IDE1', 'n.txt')]),
  'rechazado-23503-file_asset_sujeto_valido') AS resultado;
SELECT pg_temp.espera('374-N.convenio', 'A adjunta a un convenio inexistente',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.adjunta(:'ORG_A', 'agreement', :'NO', :'IDE1', 'n.txt')]),
  'rechazado-23503-file_asset_sujeto_valido') AS resultado;
SELECT pg_temp.espera('374-N.item', 'A adjunta a un ítem inexistente',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.adjunta(:'ORG_A', 'funding_application_item', :'NO', :'IDE1', 'n.txt')]),
  'rechazado-23503-file_asset_sujeto_valido') AS resultado;
SELECT pg_temp.espera('374-N.tipo-cruzado', 'A adjunta como «meeting» el id de su propio desafío dd',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.adjunta(:'ORG_A', 'meeting', :'DD', :'IDE1', 'n.txt')]),
  'rechazado-23503-file_asset_sujeto_valido') AS resultado;

-- ===========================================================================
-- S · ningún alcance de lectura abre la escritura (I-27).
-- ===========================================================================
\echo '374-S — el operador E, que LEE d3, adjunta un documento propio a él'
SELECT pg_temp.espera('374-S.admisibilidad', 'E (admisibilidad) adjunta a d3 de A',
  pg_temp.intento(:'ORG_E', 'admisibilidad', :'IDE2', ARRAY[pg_temp.adjunta(:'ORG_E', 'challenge', :'D3', :'IDE2', 's.txt')]),
  'rechazado-23503-file_asset_sujeto_valido') AS resultado;
SELECT pg_temp.espera('374-S.matching', 'E (matching) adjunta a d3 de A',
  pg_temp.intento(:'ORG_E', 'matching', :'IDE2', ARRAY[pg_temp.adjunta(:'ORG_E', 'challenge', :'D3', :'IDE2', 's.txt')]),
  'rechazado-23503-file_asset_sujeto_valido') AS resultado;
SELECT pg_temp.espera('374-S.invitacion', 'B (invitacion) adjunta a d3 de A',
  pg_temp.intento(:'ORG_B', 'invitacion', :'IDE2', ARRAY[pg_temp.adjunta(:'ORG_B', 'challenge', :'D3', :'IDE2', 's.txt')]),
  'rechazado-23503-file_asset_sujeto_valido') AS resultado;
SELECT pg_temp.espera('374-S.region', 'B (region) adjunta a d3 de A',
  pg_temp.intento(:'ORG_B', 'region', :'IDE2', ARRAY[pg_temp.adjunta(:'ORG_B', 'challenge', :'D3', :'IDE2', 's.txt')]),
  'rechazado-23503-file_asset_sujeto_valido') AS resultado;
SELECT pg_temp.espera('374-S.plataforma', 'E (plataforma) adjunta a la reunión de A',
  pg_temp.intento(:'ORG_E', 'plataforma', :'IDE2', ARRAY[pg_temp.adjunta(:'ORG_E', 'meeting', :'M_A', :'IDE2', 's.txt')]),
  'rechazado-23503-file_asset_sujeto_valido') AS resultado;

-- ===========================================================================
-- R · lo que ya se rechazaba se sigue rechazando por lo mismo; las grafías.
-- ===========================================================================
\echo '374-R — lo que ya se rechazaba, y las grafías del tipo (el CHECK es exacto)'
-- El disparador va ANTES que el WITH CHECK de la RLS y lo tapa: para que este
-- caso siga midiendo la POLÍTICA (H1 del CONTRA de la pieza 3), el disparador se
-- apaga sólo para él, como propietario y dentro de la transacción.
RESET ROLE;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'file_asset_sujeto_valido') THEN
    ALTER TABLE file_asset DISABLE TRIGGER file_asset_sujeto_valido;
  END IF;
END $$;
SET LOCAL ROLE vt_app_runtime;
SELECT pg_temp.espera('374-R.rls', 'C adjunta al desafío de A a nombre de A, sin disparador: lo rechaza la RLS',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[pg_temp.adjunta(:'ORG_A', 'challenge', :'DD', :'IDE1', 'r.txt')]),
  'rechazado-rls') AS resultado;
RESET ROLE;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'file_asset_sujeto_valido') THEN
    ALTER TABLE file_asset ENABLE TRIGGER file_asset_sujeto_valido;
  END IF;
END $$;
SET LOCAL ROLE vt_app_runtime;
SELECT pg_temp.espera('374-R.rls-disparador', '…y con el disparador encendido lo rechaza él primero (C no ve dd)',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[pg_temp.adjunta(:'ORG_A', 'challenge', :'DD', :'IDE1', 'r.txt')]),
  'rechazado-23503-file_asset_sujeto_valido') AS resultado;
SELECT pg_temp.espera('374-R.sin-update', 'la aplicación no reapunta un documento (sin UPDATE: 42501)',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[format('UPDATE file_asset SET subject_id = %L WHERE id = %L', :'DD', :'F_M')]),
  'rechazado-42501-') AS resultado;
SELECT pg_temp.espera('374-R.Challenge', 'tipo escrito «Challenge»: lo rechaza el CHECK',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[pg_temp.adjunta(:'ORG_C', 'Challenge', :'DD', :'IDE1', 'g.txt')]),
  'rechazado-23514-file_asset_subject_type_check') AS resultado;
SELECT pg_temp.espera('374-R.espacio', 'tipo escrito «challenge » (espacio final): lo rechaza el CHECK',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[pg_temp.adjunta(:'ORG_C', 'challenge ', :'DD', :'IDE1', 'g.txt')]),
  'rechazado-23514-file_asset_subject_type_check') AS resultado;
SELECT pg_temp.espera('374-R.nbsp', 'tipo escrito «agreement» con U+00A0: lo rechaza el CHECK',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[pg_temp.adjunta(:'ORG_C', E'agreement\u00a0', :'G_A', :'IDE1', 'g.txt')]),
  'rechazado-23514-file_asset_subject_type_check') AS resultado;
SELECT pg_temp.espera('374-R.inventado', 'tipo inventado «funding_item»: lo rechaza el CHECK',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.adjunta(:'ORG_A', 'funding_item', :'IT_A', :'IDE1', 'g.txt')]),
  'rechazado-23514-file_asset_subject_type_check') AS resultado;
SELECT pg_temp.espera('374-R.dos-duenos', 'necesidad Y sujeto a la vez: lo rechaza el CHECK un_solo_dueno',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('INSERT INTO file_asset (organization_id, need_id, subject_type, subject_id, uploaded_by, file_name, mime_type, size_bytes, content) VALUES (%L, %L, %L, %L, %L, %L, %L, 3, %L)',
           :'ORG_A', :'N_A3', 'challenge', :'DD', :'IDE1', 'd.txt', 'text/plain', 'abc')]),
  'rechazado-23514-file_asset_un_solo_dueno') AS resultado;
SELECT pg_temp.espera('374-R.dos-duenos-cruzado', 'C: su necesidad Y el desafío de A a la vez: lo sigue rechazando el CHECK, no el disparador',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[
    format('INSERT INTO file_asset (organization_id, need_id, subject_type, subject_id, uploaded_by, file_name, mime_type, size_bytes, content) VALUES (%L, %L, %L, %L, %L, %L, %L, 3, %L)',
           :'ORG_C', :'N_C1', 'challenge', :'DD', :'IDE1', 'd.txt', 'text/plain', 'abc')]),
  'rechazado-23514-file_asset_un_solo_dueno') AS resultado;

-- ===========================================================================
-- P · el propietario de las tablas y el superusuario tampoco cruzan.
-- ===========================================================================
\echo '374-P — vt_migrator (propietario) con inquilino'
RESET ROLE;
SET LOCAL ROLE vt_migrator;
SELECT pg_temp.espera('374-P.alta-cruzada', 'vt_migrator con el inquilino de C adjunta un documento de C al proyecto de A',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[pg_temp.adjunta(:'ORG_C', 'project', :'P_A', :'IDE1', 'p.txt')]),
  'rechazado-23503-file_asset_sujeto_valido') AS resultado;
SELECT pg_temp.espera('374-P.reapunta', 'vt_migrator con el inquilino de A reapunta el documento de su reunión al desafío dc de C',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('UPDATE file_asset SET subject_type = %L, subject_id = %L WHERE id = %L', 'challenge', :'DC', :'F_M')]),
  'rechazado-23503-file_asset_sujeto_valido') AS resultado;
SELECT pg_temp.espera('374-P.reapunta-propio', 'vt_migrator con el inquilino de A reapunta el documento de su reunión a su desafío dd',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('UPDATE file_asset SET subject_type = %L, subject_id = %L WHERE id = %L', 'challenge', :'DD', :'F_M')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('374-P.sin-inquilino', 'vt_migrator SIN inquilino adjunta a la reunión de A (coste aceptado: no ve el sujeto)',
  pg_temp.intento(NULL, '', NULL, ARRAY[pg_temp.adjunta(:'ORG_A', 'meeting', :'M_A', :'IDE1', 'p.txt')]),
  'rechazado-23503-file_asset_sujeto_valido') AS resultado;
RESET ROLE;

\echo '374-P — el superusuario (sin RLS): la función compara la organización igual'
SELECT pg_temp.espera('374-P.super-alta', 'el superusuario adjunta un documento de C a la reunión de A',
  pg_temp.intento(NULL, '', NULL, ARRAY[pg_temp.adjunta(:'ORG_C', 'meeting', :'M_A', :'IDE1', 'p.txt')]),
  'rechazado-23503-file_asset_sujeto_valido') AS resultado;
SELECT pg_temp.espera('374-P.super-organizacion', 'el superusuario pasa el documento de la reunión de A a la organización C',
  pg_temp.intento(NULL, '', NULL, ARRAY[format('UPDATE file_asset SET organization_id = %L WHERE id = %L', :'ORG_C', :'F_M')]),
  'rechazado-23503-file_asset_sujeto_valido') AS resultado;
SELECT pg_temp.espera('374-P.super-inexistente', 'el superusuario reapunta el documento a una reunión inexistente',
  pg_temp.intento(NULL, '', NULL, ARRAY[format('UPDATE file_asset SET subject_id = %L WHERE id = %L', :'NO', :'F_M')]),
  'rechazado-23503-file_asset_sujeto_valido') AS resultado;
SELECT pg_temp.espera('374-P.super-otra-columna', 'el superusuario cambia el nombre del documento: el disparador no se evalúa',
  pg_temp.intento(NULL, '', NULL, ARRAY[format('UPDATE file_asset SET file_name = %L WHERE id = %L', 'otro.txt', :'F_M')]),
  'aceptado') AS resultado;
-- Q2.e del CONTRA: en dos pasos, primero a una necesidad propia (el disparador
-- no mira: hay necesidad) y después a un sujeto ajeno. El segundo paso escribe
-- subject_type y subject_id con need_id nulo, y el disparador lo ve.
SELECT pg_temp.espera('374-P.dos-pasos', 'el superusuario pasa el documento a la necesidad a1 de A y luego al desafío dc de C',
  pg_temp.intento(NULL, '', NULL, ARRAY[
    format('UPDATE file_asset SET need_id = %L, subject_type = NULL, subject_id = NULL WHERE id = %L', :'N_A1', :'F_M'),
    format('UPDATE file_asset SET need_id = NULL, subject_type = %L, subject_id = %L WHERE id = %L', 'challenge', :'DC', :'F_M')]),
  'rechazado-23503-file_asset_sujeto_valido') AS resultado;
-- Q2.f del CONTRA: la rama DO UPDATE de un INSERT … ON CONFLICT es un UPDATE OF
-- subject_type, subject_id: el disparador de UPDATE la ve.
SELECT pg_temp.espera('374-P.on-conflict', 'el superusuario reapunta el documento por INSERT … ON CONFLICT DO UPDATE al desafío dc de C',
  pg_temp.intento(NULL, '', NULL, ARRAY[
    format('INSERT INTO file_asset (id, organization_id, subject_type, subject_id, uploaded_by, file_name, mime_type, size_bytes, content) '
           'VALUES (%L, %L, %L, %L, %L, %L, %L, 3, %L) ON CONFLICT (id) DO UPDATE SET subject_type = %L, subject_id = %L',
           :'F_M', :'ORG_A', 'meeting', :'M_A', :'IDE1', 'x.txt', 'text/plain', 'abc', 'challenge', :'DC')]),
  'rechazado-23503-file_asset_sujeto_valido') AS resultado;
-- Límite escrito en la 0107 (I-20): no es integridad referencial. Mover el
-- SUJETO de organización no lo mira nadie; si algún día se cierra, este caso
-- cambia a propósito.
SELECT pg_temp.espera('374-P.limite-sujeto', 'LÍMITE (I-20): el superusuario pasa la reunión de A, con su documento, a C',
  pg_temp.intento(NULL, '', NULL, ARRAY[format('UPDATE meeting SET organization_id = %L WHERE id = %L', :'ORG_C', :'M_A')]),
  'aceptado') AS resultado;
SET LOCAL ROLE vt_app_runtime;

-- ===========================================================================
-- L · lo que no se rompe.
-- ===========================================================================
\echo '374-L — las lecturas siguen como estaban'
SELECT pg_temp.veredicto(
  pg_temp.cuenta(:'ORG_A', '', :'IDE1', format('SELECT count(*) FROM file_asset WHERE organization_id = %L', :'ORG_A')) = 1,
  '374-L1', 'la dueña ve su único documento (los intentos de arriba se deshicieron)',
  'la dueña no ve exactamente su documento: algún intento quedó dentro o la RLS cambió') AS resultado;
SELECT pg_temp.veredicto(
  pg_temp.cuenta(:'ORG_C', '', :'IDE1', format('SELECT count(*) FROM file_asset WHERE organization_id = %L', :'ORG_A')) = 0,
  '374-L2', 'la empresa C no ve ningún documento de A',
  'la empresa C ve documentos de A') AS resultado;

RESET ROLE;
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM file_asset WHERE organization_id IN (:'ORG_A', :'ORG_B', :'ORG_C', :'ORG_E')) = 1
  AND (SELECT subject_id FROM file_asset WHERE id = :'F_M') = :'M_A'::uuid
  AND (SELECT organization_id FROM meeting WHERE id = :'M_A') = :'ORG_A'::uuid,
  '374-L3', 'al final hay 1 documento en la partida, sigue en la reunión de A y la reunión sigue en A',
  'quedó algo de un intento: el arnés no deshizo lo que ejecutó') AS resultado;

ROLLBACK;
