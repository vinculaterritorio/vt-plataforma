-- m05-el-documento-apuntado-es-de-quien-apunta.sql — suite de ATAQUE de la
-- migración 0108 (#375; hallazgo del CONTRA de #374, el sentido inverso de la 0107).
--
--   0108  `deliverable (evidence_file_id, organization_id)` → `file_asset (id,
--         organization_id)` (clave compuesta, sobre la única nueva
--         `file_asset_id_org_unica`), y el disparador
--         `funding_application_item_documento_valido`: el documento de un ítem
--         es de la organización de su postulación, sin rama de alcance.
--
-- Sobre una base sin la 0108 esta suite sale en ROJO: los casos que la
-- migración cambia de ACEPTA a RECHAZA dan FALLA (medido sobre las 93
-- migraciones hasta la 0107). Condiciones del acta del 15-10
-- (`gobernanza/gates/CONCILIO_2026-10-15_ACTA_335.md`):
--   · la siembra declara la MISMA región en A, B, C y el operador E; que el
--     operador LEA el documento de la necesidad de A (alcance
--     `admisibilidad`), que C NO lo lea sin alcance y que cada organización vea
--     sus entregables, ítems y documentos son PRECONDICIONES QUE ABORTAN: sin
--     esas lecturas los contrastes desaparecerían sin fallar;
--   · cada RECHAZA esperado comprueba SQLSTATE Y nombre de la restricción: un
--     rechazo de la RLS o de otra clave no cuenta.
--
-- Requisitos: VT-SEC-TEN-001/004 (aislamiento entre organizaciones);
-- VT-TST-SEC-TEN-004 (aislamiento cross-tenant en archivos); VT-M05-RF-006;
-- VT-M13-RF-009.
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
-- juez: al menos 51 PASA

\set ON_ERROR_STOP on

\set PER1   'b3750000-0000-4000-8000-0000000000f0'
\set IDE1   'b3750000-0000-4000-8000-0000000000f1'
\set PER2   'b3750000-0000-4000-8000-0000000000f2'
\set IDE2   'b3750000-0000-4000-8000-0000000000f3'
-- Organizaciones, todas de la misma región declarada.
\set ORG_A  'b3750000-0000-4000-8000-00000000000a'
\set ORG_B  'b3750000-0000-4000-8000-00000000000b'
\set ORG_C  'b3750000-0000-4000-8000-00000000000c'
\set ORG_E  'b3750000-0000-4000-8000-00000000000e'
-- La necesidad convertida de A y su desafío enviado: lo que lee el operador.
\set N_A3   'b3750000-0000-4000-8000-0000000000a3'
\set D3     'b3750000-0000-4000-8000-0000000000d3'
-- Proyectos, entregables, postulaciones e ítems: uno de cada por A, C y E.
\set P_A    'b3750000-0000-4000-8000-0000000002a1'
\set P_C    'b3750000-0000-4000-8000-0000000002c1'
\set P_E    'b3750000-0000-4000-8000-0000000002e1'
\set E_A    'b3750000-0000-4000-8000-0000000007a1'
\set E_A2   'b3750000-0000-4000-8000-0000000007a2'
\set E_C    'b3750000-0000-4000-8000-0000000007c1'
\set E_E    'b3750000-0000-4000-8000-0000000007e1'
\set FS     'b3750000-0000-4000-8000-0000000004f1'
\set FI     'b3750000-0000-4000-8000-0000000004f2'
\set FC     'b3750000-0000-4000-8000-0000000004f3'
\set FA_A   'b3750000-0000-4000-8000-0000000004a1'
\set FA_C   'b3750000-0000-4000-8000-0000000004c1'
\set FA_E   'b3750000-0000-4000-8000-0000000004e1'
\set IT_A   'b3750000-0000-4000-8000-0000000005a1'
\set IT_C   'b3750000-0000-4000-8000-0000000005c1'
\set IT_E   'b3750000-0000-4000-8000-0000000005e1'
-- Documentos: de la necesidad de A, del proyecto de A, C y E, del ítem de A y de C.
\set F_NA   'b3750000-0000-4000-8000-0000000006a0'
\set F_PA   'b3750000-0000-4000-8000-0000000006a1'
\set F_IA   'b3750000-0000-4000-8000-0000000006a2'
\set F_PC   'b3750000-0000-4000-8000-0000000006c1'
\set F_IC   'b3750000-0000-4000-8000-0000000006c2'
\set F_PE   'b3750000-0000-4000-8000-0000000006e1'
\set F_NUEVO 'b3750000-0000-4000-8000-0000000006a9'
\set NUEVO  'b3750000-0000-4000-8000-0000000009a9'
\set NO     'b3750000-0000-4000-8000-00000000dead'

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

-- La entrega de un entregable, como la escribe `entregarEntregable` (project.service.ts).
CREATE FUNCTION pg_temp.entrega(p_entregable uuid, p_evidencia uuid) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT format('UPDATE deliverable SET status = %L, delivered_at = now(), '
                'evidence_file_id = COALESCE(%L::uuid, evidence_file_id) WHERE id = %L',
                'entregado', p_evidencia, p_entregable)
$$;

-- El puntero del ítem, como lo escribe `adjuntarDocumento` (funding-document.service.ts).
CREATE FUNCTION pg_temp.apunta(p_item uuid, p_documento uuid, p_postulacion uuid) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT format('UPDATE funding_application_item SET file_id = %L, updated_at = now() '
                'WHERE id = %L AND application_id = %L', p_documento, p_item, p_postulacion)
$$;

-- ---------------------------------------------------------------------------
\echo '== Partida: empresa A, universidad B, empresa C y operador E, todas de Ñuble =='
INSERT INTO person (id, full_name) VALUES
  (:'PER1', 'Persona uno de la suite 375'),
  (:'PER2', 'Persona dos de la suite 375');
INSERT INTO vt_identity (id, person_id) VALUES (:'IDE1', :'PER1'), (:'IDE2', :'PER2');

INSERT INTO organization (id, legal_name, kind, region) VALUES
  (:'ORG_A', 'Empresa A de la suite 375',     'empresa',     'Ñuble'),
  (:'ORG_B', 'Universidad B de la suite 375', 'universidad', 'Ñuble'),
  (:'ORG_C', 'Empresa C de la suite 375',     'empresa',     'Ñuble'),
  (:'ORG_E', 'Operador E de la suite 375',    'operador',    'Ñuble');

INSERT INTO need (id, organization_id, created_by, title, status) VALUES
  (:'N_A3', :'ORG_A', :'IDE1', 'A · convertida, desafío enviado', 'converted');
INSERT INTO challenge (id, organization_id, need_id, created_by, title, objective, scope, status) VALUES
  (:'D3', :'ORG_A', :'N_A3', :'IDE1', 'Desafío de a3, enviado', 'Objetivo', 'Alcance', 'submitted');
INSERT INTO project (id, organization_id, created_by, title) VALUES
  (:'P_A', :'ORG_A', :'IDE1', 'Proyecto de A'),
  (:'P_C', :'ORG_C', :'IDE1', 'Proyecto de C'),
  (:'P_E', :'ORG_E', :'IDE2', 'Proyecto de E');
INSERT INTO funding_source (id, name, kind, official_url, verified_on) VALUES
  (:'FS', 'Fuente de la suite 375', 'estado', 'https://example.org/375', CURRENT_DATE);
INSERT INTO funding_instrument (id, source_id, name, official_url, verified_on) VALUES
  (:'FI', :'FS', 'Instrumento de la suite 375', 'https://example.org/375/i', CURRENT_DATE);
INSERT INTO funding_call (id, instrument_id, name, official_url, verified_on) VALUES
  (:'FC', :'FI', 'Convocatoria de la suite 375', 'https://example.org/375/c', CURRENT_DATE);
INSERT INTO funding_application (id, organization_id, call_id, title) VALUES
  (:'FA_A', :'ORG_A', :'FC', 'Postulación de A'),
  (:'FA_C', :'ORG_C', :'FC', 'Postulación de C'),
  (:'FA_E', :'ORG_E', :'FC', 'Postulación de E');
INSERT INTO funding_application_item (id, application_id, label) VALUES
  (:'IT_A', :'FA_A', 'Carta de apoyo de A'),
  (:'IT_C', :'FA_C', 'Carta de apoyo de C'),
  (:'IT_E', :'FA_E', 'Carta de apoyo de E');
-- Los documentos, cada uno con el inquilino de su organización, como el API.
SELECT pg_temp.fijar(:'ORG_A', '', :'IDE1');
INSERT INTO file_asset (id, organization_id, need_id, subject_type, subject_id, uploaded_by, file_name, mime_type, size_bytes, content) VALUES
  (:'F_NA', :'ORG_A', :'N_A3', NULL, NULL, :'IDE1', 'necesidad.txt', 'text/plain', 3, 'abc'),
  (:'F_PA', :'ORG_A', NULL, 'project', :'P_A', :'IDE1', 'informe.txt', 'text/plain', 3, 'abc'),
  (:'F_IA', :'ORG_A', NULL, 'funding_application_item', :'IT_A', :'IDE1', 'carta.txt', 'text/plain', 3, 'abc');
SELECT pg_temp.fijar(:'ORG_C', '', :'IDE1');
INSERT INTO file_asset (id, organization_id, need_id, subject_type, subject_id, uploaded_by, file_name, mime_type, size_bytes, content) VALUES
  (:'F_PC', :'ORG_C', NULL, 'project', :'P_C', :'IDE1', 'informe.txt', 'text/plain', 3, 'abc'),
  (:'F_IC', :'ORG_C', NULL, 'funding_application_item', :'IT_C', :'IDE1', 'carta.txt', 'text/plain', 3, 'abc');
SELECT pg_temp.fijar(:'ORG_E', '', :'IDE2');
INSERT INTO file_asset (id, organization_id, need_id, subject_type, subject_id, uploaded_by, file_name, mime_type, size_bytes, content) VALUES
  (:'F_PE', :'ORG_E', NULL, 'project', :'P_E', :'IDE2', 'informe.txt', 'text/plain', 3, 'abc');
SELECT pg_temp.fijar(NULL, NULL, NULL);
-- Los entregables: los pendientes de A, C y E, y uno de A ya entregado con su evidencia.
INSERT INTO deliverable (id, project_id, organization_id, title) VALUES
  (:'E_A', :'P_A', :'ORG_A', 'Entregable de A'),
  (:'E_C', :'P_C', :'ORG_C', 'Entregable de C'),
  (:'E_E', :'P_E', :'ORG_E', 'Entregable de E');
INSERT INTO deliverable (id, project_id, organization_id, title, status, evidence_file_id, delivered_at) VALUES
  (:'E_A2', :'P_A', :'ORG_A', 'Entregable de A, entregado', 'entregado', :'F_PA', now());
-- El ítem de A ya apunta a su documento, con el inquilino de A como el API.
SELECT pg_temp.fijar(:'ORG_A', '', :'IDE1');
UPDATE funding_application_item SET file_id = :'F_IA' WHERE id = :'IT_A';
SELECT pg_temp.fijar(NULL, NULL, NULL);

SELECT pg_temp.veredicto(
  (SELECT count(*) FROM organization WHERE id IN (:'ORG_A', :'ORG_B', :'ORG_C', :'ORG_E') AND region = 'Ñuble') = 4
  AND (SELECT submitted_at IS NOT NULL FROM challenge WHERE id = :'D3')
  AND (SELECT count(*) FROM deliverable WHERE id IN (:'E_A', :'E_A2', :'E_C', :'E_E')) = 4
  AND (SELECT count(*) FROM funding_application_item WHERE id IN (:'IT_A', :'IT_C', :'IT_E')) = 3
  AND (SELECT count(*) FROM file_asset WHERE id IN (:'F_NA', :'F_PA', :'F_IA', :'F_PC', :'F_IC', :'F_PE')) = 6
  AND (SELECT file_id FROM funding_application_item WHERE id = :'IT_A') = :'F_IA'::uuid,
  '375-00a', 'la partida existe: 4 organizaciones de Ñuble, d3 enviado, 4 entregables, 3 ítems y 6 documentos',
  'la partida no se sembró como se describe: el resto de la suite sería vacuo') AS resultado;

SET LOCAL ROLE vt_app_runtime;

\echo '375-00b — PRECONDICIONES: E (admisibilidad) lee el documento de la necesidad de A; C no lo lee; cada una ve lo suyo. Si no, aborta.'
SELECT pg_temp.veredicto(
  pg_temp.cuenta(:'ORG_E', 'admisibilidad', :'IDE2', format('SELECT count(*) FROM file_asset WHERE id = %L', :'F_NA')) = 1,
  '375-00b', 'el operador E lee el documento de la necesidad convertida de A (alcance admisibilidad): 1',
  'el operador NO lee el documento de A: el contraste «lector que no escribe» no mide nada') AS resultado;
SELECT pg_temp.veredicto(
  pg_temp.cuenta(:'ORG_C', '', :'IDE1', format('SELECT count(*) FROM file_asset WHERE id IN (%L, %L, %L)', :'F_NA', :'F_PA', :'F_IA')) = 0,
  '375-00c', 'la empresa C no ve ningún documento de A',
  'C ve documentos de A: el caso «C apunta a lo que no ve» no mide lo que dice') AS resultado;
SELECT pg_temp.veredicto(
  pg_temp.cuenta(:'ORG_A', '', :'IDE1', format(
    'SELECT (SELECT count(*) FROM deliverable WHERE id IN (%L, %L)) + (SELECT count(*) FROM funding_application_item WHERE id = %L) '
    '+ (SELECT count(*) FROM file_asset WHERE id IN (%L, %L))', :'E_A', :'E_A2', :'IT_A', :'F_PA', :'F_IA')) = 5
  AND pg_temp.cuenta(:'ORG_C', '', :'IDE1', format(
    'SELECT (SELECT count(*) FROM deliverable WHERE id = %L) + (SELECT count(*) FROM funding_application_item WHERE id = %L) '
    '+ (SELECT count(*) FROM file_asset WHERE id IN (%L, %L))', :'E_C', :'IT_C', :'F_PC', :'F_IC')) = 4
  AND pg_temp.cuenta(:'ORG_E', 'admisibilidad', :'IDE2', format(
    'SELECT (SELECT count(*) FROM deliverable WHERE id = %L) + (SELECT count(*) FROM funding_application_item WHERE id = %L)', :'E_E', :'IT_E')) = 2,
  '375-00d', 'A, C y E (con su alcance) ven sus entregables, sus ítems y sus documentos',
  'alguna no ve lo suyo: los RECHAZA de abajo podrían ser de la RLS y no de la 0108') AS resultado;
DO $$
BEGIN
  IF pg_temp.cuenta('b3750000-0000-4000-8000-00000000000e', 'admisibilidad', 'b3750000-0000-4000-8000-0000000000f3',
       'SELECT count(*) FROM file_asset WHERE id = ''b3750000-0000-4000-8000-0000000006a0''') <> 1
     OR pg_temp.cuenta('b3750000-0000-4000-8000-00000000000c', '', 'b3750000-0000-4000-8000-0000000000f1',
       'SELECT count(*) FROM file_asset WHERE organization_id = ''b3750000-0000-4000-8000-00000000000a''') <> 0
     OR pg_temp.cuenta('b3750000-0000-4000-8000-00000000000c', '', 'b3750000-0000-4000-8000-0000000000f1',
       'SELECT (SELECT count(*) FROM deliverable WHERE id = ''b3750000-0000-4000-8000-0000000007c1'') '
       '+ (SELECT count(*) FROM funding_application_item WHERE id = ''b3750000-0000-4000-8000-0000000005c1'')') <> 2
     OR pg_temp.cuenta('b3750000-0000-4000-8000-00000000000e', 'admisibilidad', 'b3750000-0000-4000-8000-0000000000f3',
       'SELECT (SELECT count(*) FROM deliverable WHERE id = ''b3750000-0000-4000-8000-0000000007e1'') '
       '+ (SELECT count(*) FROM funding_application_item WHERE id = ''b3750000-0000-4000-8000-0000000005e1'')') <> 2 THEN
    RAISE EXCEPTION 'precondición: el operador no lee el documento de A, C lo lee, o alguna no ve lo suyo; la suite no mide lo que dice y se detiene';
  END IF;
END
$$;

RESET ROLE;

-- ===========================================================================
-- Estructura: lo que deja la 0108 en el catálogo. Sin casts a regprocedure: sin
-- la 0108 abortarían la suite en vez de dar FALLA.
-- ===========================================================================
\echo '375-E — la migración está en esta base'
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM pg_constraint k
    WHERE k.conrelid = 'public.file_asset'::regclass AND k.conname = 'file_asset_id_org_unica'
      AND k.contype = 'u' AND pg_get_constraintdef(k.oid) = 'UNIQUE (id, organization_id)') = 1,
  '375-E1', '0108: la clave única file_asset (id, organization_id)',
  '0108: falta file_asset_id_org_unica o no es UNIQUE (id, organization_id)') AS resultado;
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM pg_constraint k
    WHERE k.conrelid = 'public.deliverable'::regclass AND k.conname = 'deliverable_evidencia_misma_organizacion'
      AND k.contype = 'f' AND k.convalidated AND k.confdeltype = 'a' AND k.confupdtype = 'a'
      AND pg_get_constraintdef(k.oid) = 'FOREIGN KEY (evidence_file_id, organization_id) REFERENCES file_asset(id, organization_id)') = 1,
  '375-E2', '0108: la clave compuesta del entregable, validada y sin acción al borrar ni al actualizar',
  '0108: falta deliverable_evidencia_misma_organizacion o no tiene la forma descrita') AS resultado;
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM pg_trigger t
    WHERE t.tgrelid = 'public.funding_application_item'::regclass AND t.tgname = 'funding_application_item_documento_valido'
      AND NOT t.tgisinternal AND t.tgenabled = 'O'
      AND t.tgfoid = (SELECT p.oid FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
                         AND p.proname = 'vt_funding_application_item_documento_valido' AND p.pronargs = 0)
      AND pg_get_triggerdef(t.oid) = 'CREATE TRIGGER funding_application_item_documento_valido BEFORE INSERT OR UPDATE OF file_id, application_id ON public.funding_application_item FOR EACH ROW WHEN ((new.file_id IS NOT NULL)) EXECUTE FUNCTION vt_funding_application_item_documento_valido()') = 1,
  '375-E3', '0108: el disparador del ítem, en INSERT y en UPDATE de file_id y application_id, cuando hay documento',
  '0108: falta el disparador funding_application_item_documento_valido o no tiene la forma descrita') AS resultado;
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'vt_funding_application_item_documento_valido'
      AND NOT p.prosecdef AND p.proconfig IS NULL) = 1,
  '375-E4', 'la función es de invocador y sin SET propio (lee con la RLS de quien escribe)',
  'falta la función o es SECURITY DEFINER / lleva SET propio') AS resultado;
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM pg_class c
    WHERE c.relnamespace = 'public'::regnamespace
      AND c.relname IN ('file_asset', 'deliverable', 'funding_application', 'funding_application_item')
      AND c.relrowsecurity AND c.relforcerowsecurity) = 4,
  '375-E5', 'las cuatro tablas siguen con la RLS habilitada y forzada',
  'alguna de las cuatro tablas quedó sin la RLS forzada') AS resultado;

SET LOCAL ROLE vt_app_runtime;

-- ===========================================================================
-- A · lo que sigue valiendo: cada organización apunta a SUS documentos.
-- ===========================================================================
\echo '375-A — escrituras legítimas, como el API'
SELECT pg_temp.espera('375-A.entrega', 'A entrega su entregable con la evidencia de su proyecto (entregarEntregable)',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.entrega(:'E_A', :'F_PA')]), 'aceptado') AS resultado;
SELECT pg_temp.espera('375-A.entrega-sin-evidencia', 'A entrega sin evidencia (COALESCE con NULL)',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.entrega(:'E_A', NULL)]), 'aceptado') AS resultado;
SELECT pg_temp.espera('375-A.entregable-alta', 'A da de alta un entregable con evidencia propia',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('INSERT INTO deliverable (project_id, organization_id, title, evidence_file_id) VALUES (%L, %L, %L, %L)',
           :'P_A', :'ORG_A', 'Otro', :'F_PA')]), 'aceptado') AS resultado;
SELECT pg_temp.espera('375-A.adjunta', 'A adjunta un documento a su ítem y lo apunta (adjuntarDocumento, dos sentencias)',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('INSERT INTO file_asset (id, organization_id, need_id, subject_type, subject_id, uploaded_by, file_name, mime_type, size_bytes, content) '
           'VALUES (%L, %L, NULL, %L, %L, %L, %L, %L, 3, %L)', :'F_NUEVO', :'ORG_A', 'funding_application_item', :'IT_A', :'IDE1', 'n.txt', 'text/plain', 'abc'),
    pg_temp.apunta(:'IT_A', :'F_NUEVO', :'FA_A')]), 'aceptado') AS resultado;
SELECT pg_temp.espera('375-A.item-alta', 'A da de alta un ítem con su documento',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('INSERT INTO funding_application_item (application_id, label, file_id) VALUES (%L, %L, %L)', :'FA_A', 'Otro ítem', :'F_IA')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('375-A.item-marca', 'A marca su ítem como cumplido (funding.service.ts: sólo done)',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('UPDATE funding_application_item SET done = true, updated_at = now() WHERE id = %L', :'IT_A')]), 'aceptado') AS resultado;
SELECT pg_temp.espera('375-A.item-quita', 'A deja su ítem sin documento',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('UPDATE funding_application_item SET file_id = NULL WHERE id = %L', :'IT_A')]), 'aceptado') AS resultado;
SELECT pg_temp.espera('375-A.item-on-conflict', 'A reapunta su ítem por INSERT … ON CONFLICT DO UPDATE a su documento',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('INSERT INTO funding_application_item (id, application_id, label) VALUES (%L, %L, %L) '
           'ON CONFLICT (id) DO UPDATE SET file_id = %L', :'IT_A', :'FA_A', 'Carta de apoyo de A', :'F_IA')]), 'aceptado') AS resultado;
SELECT pg_temp.espera('375-A.C-item', 'C apunta SU ítem a SU documento',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[pg_temp.apunta(:'IT_C', :'F_IC', :'FA_C')]), 'aceptado') AS resultado;
SELECT pg_temp.espera('375-A.C-entrega', 'C entrega SU entregable con SU evidencia',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[pg_temp.entrega(:'E_C', :'F_PC')]), 'aceptado') AS resultado;
SELECT pg_temp.espera('375-A.E-entrega', 'E (admisibilidad) entrega SU entregable con SU evidencia',
  pg_temp.intento(:'ORG_E', 'admisibilidad', :'IDE2', ARRAY[pg_temp.entrega(:'E_E', :'F_PE')]), 'aceptado') AS resultado;
SELECT pg_temp.espera('375-A.E-item', 'E (admisibilidad) apunta SU ítem a SU documento',
  pg_temp.intento(:'ORG_E', 'admisibilidad', :'IDE2', ARRAY[pg_temp.apunta(:'IT_E', :'F_PE', :'FA_E')]), 'aceptado') AS resultado;

-- ===========================================================================
-- X · la empresa C apunta a un documento de A que NO ve (en HEAD: aceptado).
-- ===========================================================================
\echo '375-X — C apunta a un documento de A (23503)'
SELECT pg_temp.espera('375-X.item-reapunta', 'C reapunta el file_id de SU ítem al documento de A (UPDATE como el API)',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[pg_temp.apunta(:'IT_C', :'F_IA', :'FA_C')]),
  'rechazado-23503-funding_application_item_documento_valido') AS resultado;
SELECT pg_temp.espera('375-X.item-alta', 'C da de alta un ítem de SU postulación con el documento de A',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[
    format('INSERT INTO funding_application_item (application_id, label, file_id) VALUES (%L, %L, %L)', :'FA_C', 'Ítem cruzado', :'F_IA')]),
  'rechazado-23503-funding_application_item_documento_valido') AS resultado;
SELECT pg_temp.espera('375-X.item-on-conflict', 'C reapunta SU ítem por INSERT … ON CONFLICT DO UPDATE al documento de A',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[
    format('INSERT INTO funding_application_item (id, application_id, label) VALUES (%L, %L, %L) '
           'ON CONFLICT (id) DO UPDATE SET file_id = %L', :'IT_C', :'FA_C', 'Carta de apoyo de C', :'F_PA')]),
  'rechazado-23503-funding_application_item_documento_valido') AS resultado;
SELECT pg_temp.espera('375-X.item-mixto', 'C, en un INSERT … SELECT de dos ítems: uno con SU documento y otro con el de A',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[
    format('INSERT INTO funding_application_item (application_id, label, file_id) '
           'SELECT %L, l, f FROM (VALUES (%L, %L::uuid), (%L, %L::uuid)) v(l, f)',
           :'FA_C', 'Ítem propio', :'F_IC', 'Ítem cruzado', :'F_IA')]),
  'rechazado-23503-funding_application_item_documento_valido') AS resultado;
SELECT pg_temp.espera('375-X.entrega', 'C entrega SU entregable con la evidencia de A (UPDATE como el API)',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[pg_temp.entrega(:'E_C', :'F_PA')]),
  'rechazado-23503-deliverable_evidencia_misma_organizacion') AS resultado;
SELECT pg_temp.espera('375-X.entregable-alta', 'C da de alta un entregable con la evidencia de A',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[
    format('INSERT INTO deliverable (project_id, organization_id, title, evidence_file_id) VALUES (%L, %L, %L, %L)',
           :'P_C', :'ORG_C', 'Cruzado', :'F_PA')]),
  'rechazado-23503-deliverable_evidencia_misma_organizacion') AS resultado;
SELECT pg_temp.espera('375-X.entregable-on-conflict', 'C reapunta SU entregable por INSERT … ON CONFLICT DO UPDATE a la evidencia de A',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[
    format('INSERT INTO deliverable (id, project_id, organization_id, title) VALUES (%L, %L, %L, %L) '
           'ON CONFLICT (id) DO UPDATE SET evidence_file_id = %L', :'E_C', :'P_C', :'ORG_C', 'Entregable de C', :'F_PA')]),
  'rechazado-23503-deliverable_evidencia_misma_organizacion') AS resultado;
SELECT pg_temp.espera('375-X.entregable-mixto', 'C, en un INSERT … SELECT de dos entregables: uno con SU evidencia y otro con la de A',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[
    format('INSERT INTO deliverable (project_id, organization_id, title, evidence_file_id) '
           'SELECT %L, %L, t, f FROM (VALUES (%L, %L::uuid), (%L, %L::uuid)) v(t, f)',
           :'P_C', :'ORG_C', 'Propio', :'F_PC', 'Cruzado', :'F_PA')]),
  'rechazado-23503-deliverable_evidencia_misma_organizacion') AS resultado;

-- ===========================================================================
-- S · ningún alcance de lectura abre la escritura (I-27): el operador E VE el
--     documento de la necesidad de A y no puede apuntarlo.
-- ===========================================================================
\echo '375-S — el operador E, que LEE el documento de A'
SELECT pg_temp.espera('375-S.admisibilidad-item', 'E (admisibilidad) apunta SU ítem al documento de A que lee',
  pg_temp.intento(:'ORG_E', 'admisibilidad', :'IDE2', ARRAY[pg_temp.apunta(:'IT_E', :'F_NA', :'FA_E')]),
  'rechazado-23503-funding_application_item_documento_valido') AS resultado;
SELECT pg_temp.espera('375-S.admisibilidad-entrega', 'E (admisibilidad) entrega SU entregable con el documento de A que lee',
  pg_temp.intento(:'ORG_E', 'admisibilidad', :'IDE2', ARRAY[pg_temp.entrega(:'E_E', :'F_NA')]),
  'rechazado-23503-deliverable_evidencia_misma_organizacion') AS resultado;
SELECT pg_temp.espera('375-S.matching', 'E (matching) apunta SU ítem al documento de A',
  pg_temp.intento(:'ORG_E', 'matching', :'IDE2', ARRAY[pg_temp.apunta(:'IT_E', :'F_NA', :'FA_E')]),
  'rechazado-23503-funding_application_item_documento_valido') AS resultado;
SELECT pg_temp.espera('375-S.region', 'E (region) apunta SU ítem al documento de A',
  pg_temp.intento(:'ORG_E', 'region', :'IDE2', ARRAY[pg_temp.apunta(:'IT_E', :'F_NA', :'FA_E')]),
  'rechazado-23503-funding_application_item_documento_valido') AS resultado;
SELECT pg_temp.espera('375-S.plataforma', 'E (plataforma) apunta SU ítem al documento de A',
  pg_temp.intento(:'ORG_E', 'plataforma', :'IDE2', ARRAY[pg_temp.apunta(:'IT_E', :'F_NA', :'FA_E')]),
  'rechazado-23503-funding_application_item_documento_valido') AS resultado;

-- ===========================================================================
-- N · un documento que no existe.
-- ===========================================================================
\echo '375-N — un documento inexistente'
SELECT pg_temp.espera('375-N.item', 'A apunta su ítem a un documento inexistente: el disparador, antes que la clave llana',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.apunta(:'IT_A', :'NO', :'FA_A')]),
  'rechazado-23503-funding_application_item_documento_valido') AS resultado;
-- Con dos claves foráneas, cuál responde primero no lo fija el motor por
-- diseño; las dos son 23503 y las dos están en esta tabla.
SELECT pg_temp.veredicto(
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.entrega(:'E_A', :'NO')])
    IN ('rechazado-23503-deliverable_evidence_file_id_fkey', 'rechazado-23503-deliverable_evidencia_misma_organizacion'),
  '375-N.entrega', 'A entrega con una evidencia inexistente: 23503 de una de las dos claves del entregable',
  'A entrega con una evidencia inexistente y el motor no lo rechazó por una clave del entregable') AS resultado;

-- ===========================================================================
-- R · lo que ya se rechazaba se sigue rechazando por lo mismo.
-- ===========================================================================
\echo '375-R — la RLS sigue delante'
SELECT pg_temp.espera('375-R.entregable-ajeno', 'C entrega el entregable de A: la RLS lo deja fuera (cero filas)',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[pg_temp.entrega(:'E_A', :'F_PC')]), 'cero') AS resultado;
SELECT pg_temp.espera('375-R.item-ajeno', 'C apunta el ítem de A: la RLS lo deja fuera (cero filas)',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[pg_temp.apunta(:'IT_A', :'F_IC', :'FA_A')]), 'cero') AS resultado;

-- ===========================================================================
-- P · el propietario de las tablas y el superusuario tampoco cruzan.
-- ===========================================================================
\echo '375-P — vt_migrator (propietario)'
RESET ROLE;
SET LOCAL ROLE vt_migrator;
SELECT pg_temp.espera('375-P.mig-item', 'vt_migrator con el inquilino de C reapunta SU ítem al documento de A',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[pg_temp.apunta(:'IT_C', :'F_IA', :'FA_C')]),
  'rechazado-23503-funding_application_item_documento_valido') AS resultado;
SELECT pg_temp.espera('375-P.mig-entrega', 'vt_migrator con el inquilino de C entrega SU entregable con la evidencia de A',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[pg_temp.entrega(:'E_C', :'F_PA')]),
  'rechazado-23503-deliverable_evidencia_misma_organizacion') AS resultado;
SELECT pg_temp.espera('375-P.mig-sin-inquilino', 'vt_migrator SIN inquilino da de alta un ítem de A con su documento (coste aceptado: no ve nada)',
  pg_temp.intento(NULL, '', NULL, ARRAY[
    format('INSERT INTO funding_application_item (application_id, label, file_id) VALUES (%L, %L, %L)', :'FA_A', 'Sin inquilino', :'F_IA')]),
  'rechazado-23503-funding_application_item_documento_valido') AS resultado;
SELECT pg_temp.espera('375-P.mig-propio', 'vt_migrator con el inquilino de A apunta el ítem de A a su documento',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.apunta(:'IT_A', :'F_IA', :'FA_A')]), 'aceptado') AS resultado;
RESET ROLE;

\echo '375-P — el superusuario (sin RLS): se compara la organización igual'
SELECT pg_temp.espera('375-P.super-item', 'el superusuario apunta el ítem de C al documento de A',
  pg_temp.intento(NULL, '', NULL, ARRAY[pg_temp.apunta(:'IT_C', :'F_IA', :'FA_C')]),
  'rechazado-23503-funding_application_item_documento_valido') AS resultado;
SELECT pg_temp.espera('375-P.super-item-mueve', 'el superusuario pasa el ítem de A (con su documento) a la postulación de C',
  pg_temp.intento(NULL, '', NULL, ARRAY[format('UPDATE funding_application_item SET application_id = %L WHERE id = %L', :'FA_C', :'IT_A')]),
  'rechazado-23503-funding_application_item_documento_valido') AS resultado;
SELECT pg_temp.espera('375-P.super-entrega', 'el superusuario pone la evidencia de A en el entregable de C',
  pg_temp.intento(NULL, '', NULL, ARRAY[pg_temp.entrega(:'E_C', :'F_PA')]),
  'rechazado-23503-deliverable_evidencia_misma_organizacion') AS resultado;
-- Con su proyecto: desde la 0109 (#377) el entregable es además de la
-- organización de su proyecto, y pasarlo a C sin moverlo de proyecto chocaría
-- también con `deliverable_misma_organizacion_que_su_proyecto`. Pasándolo al
-- proyecto de C, la única clave que lo frena es la de la evidencia.
SELECT pg_temp.espera('375-P.super-entregable-org', 'el superusuario pasa el entregable entregado de A (con su evidencia) a C y a su proyecto',
  pg_temp.intento(NULL, '', NULL, ARRAY[format('UPDATE deliverable SET organization_id = %L, project_id = %L WHERE id = %L', :'ORG_C', :'P_C', :'E_A2')]),
  'rechazado-23503-deliverable_evidencia_misma_organizacion') AS resultado;
-- El lado referenciado del entregable: mover la evidencia de organización. La
-- 0107 lo frena antes (el documento tiene sujeto); para medir la CLAVE, el
-- disparador de la 0107 se apaga sólo para este caso, dentro de la transacción.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'file_asset_sujeto_valido') THEN
    ALTER TABLE file_asset DISABLE TRIGGER file_asset_sujeto_valido;
  END IF;
END $$;
SELECT pg_temp.espera('375-P.super-documento-org', 'sin la 0107: el superusuario pasa la evidencia de A a C y la clave compuesta lo frena',
  pg_temp.intento(NULL, '', NULL, ARRAY[format('UPDATE file_asset SET organization_id = %L WHERE id = %L', :'ORG_C', :'F_PA')]),
  'rechazado-23503-deliverable_evidencia_misma_organizacion') AS resultado;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'file_asset_sujeto_valido') THEN
    ALTER TABLE file_asset ENABLE TRIGGER file_asset_sujeto_valido;
  END IF;
END $$;
-- El lado referenciado del ítem no lo mira la 0108 (no es una clave): lo frena
-- la 0107 porque el documento tiene por sujeto ese ítem, como lo escribe el API.
SELECT pg_temp.espera('375-P.super-documento-item-org', 'el superusuario pasa el documento del ítem de A a C: lo frena la 0107',
  pg_temp.intento(NULL, '', NULL, ARRAY[format('UPDATE file_asset SET organization_id = %L WHERE id = %L', :'ORG_C', :'F_IA')]),
  'rechazado-23503-file_asset_sujeto_valido') AS resultado;
-- Límite escrito en la 0108 (I-20): mover la POSTULACIÓN de organización no lo
-- mira nadie; si algún día se cierra, este caso cambia a propósito.
SELECT pg_temp.espera('375-P.limite-postulacion', 'LÍMITE (I-20): el superusuario pasa la postulación de A, con su ítem apuntado, a C',
  pg_temp.intento(NULL, '', NULL, ARRAY[format('UPDATE funding_application SET organization_id = %L WHERE id = %L', :'ORG_C', :'FA_A')]),
  'aceptado') AS resultado;
SET LOCAL ROLE vt_app_runtime;
-- Límite escrito en la 0108 y cerrado por la 0109 (#377): que el entregable
-- sea de la organización de su proyecto lo exige ahora la clave compuesta
-- `deliverable_misma_organizacion_que_su_proyecto`. El caso cambió a propósito
-- de «aceptado» a este rechazo; la suite de la 0109 es
-- `m05-el-hijo-es-de-su-proyecto.sql`.
SELECT pg_temp.espera('375-P.limite-proyecto', 'desde la 0109: C da de alta un entregable suyo, sin evidencia, en el proyecto de A',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[
    format('INSERT INTO deliverable (project_id, organization_id, title) VALUES (%L, %L, %L)', :'P_A', :'ORG_C', 'En proyecto ajeno')]),
  'rechazado-23503-deliverable_misma_organizacion_que_su_proyecto') AS resultado;

-- ===========================================================================
-- L · lo que no se rompe.
-- ===========================================================================
\echo '375-L — los intentos se deshicieron'
RESET ROLE;
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM deliverable WHERE organization_id IN (:'ORG_A', :'ORG_C', :'ORG_E')) = 4
  AND (SELECT count(*) FROM deliverable WHERE evidence_file_id IS NOT NULL AND organization_id IN (:'ORG_A', :'ORG_C', :'ORG_E')) = 1
  AND (SELECT count(*) FROM funding_application_item WHERE application_id IN (:'FA_A', :'FA_C', :'FA_E')) = 3
  AND (SELECT file_id FROM funding_application_item WHERE id = :'IT_A') = :'F_IA'::uuid
  AND (SELECT count(*) FROM funding_application_item WHERE id IN (:'IT_C', :'IT_E') AND file_id IS NULL) = 2
  AND (SELECT count(*) FROM file_asset WHERE organization_id IN (:'ORG_A', :'ORG_C', :'ORG_E')) = 6
  AND (SELECT organization_id FROM funding_application WHERE id = :'FA_A') = :'ORG_A'::uuid,
  '375-L1', 'al final la partida está como se sembró: 4 entregables (1 con evidencia), 3 ítems (sólo el de A apuntado) y 6 documentos',
  'quedó algo de un intento: el arnés no deshizo lo que ejecutó') AS resultado;

ROLLBACK;
