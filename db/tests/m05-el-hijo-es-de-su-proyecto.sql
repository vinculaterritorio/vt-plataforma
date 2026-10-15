-- m05-el-hijo-es-de-su-proyecto.sql — suite de ATAQUE de las migraciones 0109
-- y 0110 (#377; hallazgo H-375-1 del constructor de #375; interina I-28).
--
--   0109  `milestone`, `deliverable` y `project_risk` (project_id,
--         organization_id) → `project (id, organization_id)` (tres claves
--         compuestas sobre la única nueva `project_id_org_unica`): el hito, el
--         entregable y el riesgo son de la organización de su proyecto, sin
--         rama de alcance.
--   0110  `funding_application (project_id, organization_id)` → `project (id,
--         organization_id)`, MATCH SIMPLE; y en `agreement_project`, las
--         políticas de alta y cambio exigen el proyecto propio y el disparador
--         `agreement_project_proyecto_valido` (convenio y proyecto de la misma
--         organización, también para el propietario y el superusuario).
--
-- Sobre una base sin la 0109 y la 0110 esta suite sale en ROJO: los casos que
-- las migraciones cambian de ACEPTA a RECHAZA dan FALLA (medido sobre las 94
-- migraciones hasta la 0108, y sobre las 95 hasta la 0109). Condiciones del acta del 15-10
-- (`gobernanza/gates/CONCILIO_2026-10-15_ACTA_335.md`):
--   · la siembra declara la MISMA región en A, B, C y el operador E; que C y E
--     NO vean el proyecto de A con ningún alcance, y que cada organización vea
--     su proyecto y sus hijos, son PRECONDICIONES QUE ABORTAN: sin esas
--     lecturas los RECHAZA podrían venir de la RLS y no de la clave;
--   · cada RECHAZA esperado comprueba SQLSTATE Y nombre de la restricción: un
--     rechazo de la RLS o de otra clave no cuenta.
--
-- Los casos `P.limite-*` midieron hasta la 0109 que la base aceptaba que un
-- convenio o una postulación de C enlazaran el proyecto de A; desde la 0110
-- (I-28) son RECHAZA, a propósito. Que C se agregue como parte del proyecto de
-- A ya lo rechaza la RLS de la 0084. Lo que la 0110 no mira (mover después el
-- convenio de organización, I-20) queda medido como LÍMITE en `Q.limite-*`.
--
-- Requisitos: VT-SEC-TEN-001/004 (aislamiento entre organizaciones);
-- VT-M05-RF-005, VT-M05-RF-006, VT-M05-RF-007, VT-M05-RF-011 y VT-M06-RF-005.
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
-- juez: al menos 89 PASA

\set ON_ERROR_STOP on

\set PER1   'c3770000-0000-4000-8000-0000000000f0'
\set IDE1   'c3770000-0000-4000-8000-0000000000f1'
\set PER2   'c3770000-0000-4000-8000-0000000000f2'
\set IDE2   'c3770000-0000-4000-8000-0000000000f3'
-- Organizaciones, todas de la misma región declarada.
\set ORG_A  'c3770000-0000-4000-8000-00000000000a'
\set ORG_B  'c3770000-0000-4000-8000-00000000000b'
\set ORG_C  'c3770000-0000-4000-8000-00000000000c'
\set ORG_E  'c3770000-0000-4000-8000-00000000000e'
-- Proyectos: P_A con sus tres hijos; P_A2 vacío; P_AH, P_AE y P_AR con un solo
-- hijo cada uno (el lado referenciado, sin depender del orden de las claves);
-- P_C y P_E con los suyos.
\set P_A    'c3770000-0000-4000-8000-0000000002a1'
\set P_A2   'c3770000-0000-4000-8000-0000000002a2'
\set P_AH   'c3770000-0000-4000-8000-0000000002a3'
\set P_AE   'c3770000-0000-4000-8000-0000000002a4'
\set P_AR   'c3770000-0000-4000-8000-0000000002a5'
\set P_C    'c3770000-0000-4000-8000-0000000002c1'
\set P_E    'c3770000-0000-4000-8000-0000000002e1'
-- Hitos (H), entregables (D) y riesgos (R).
\set H_A    'c3770000-0000-4000-8000-0000000003a1'
\set H_AH   'c3770000-0000-4000-8000-0000000003a3'
\set H_C    'c3770000-0000-4000-8000-0000000003c1'
\set D_A    'c3770000-0000-4000-8000-0000000004a1'
\set D_AE   'c3770000-0000-4000-8000-0000000004a4'
\set D_C    'c3770000-0000-4000-8000-0000000004c1'
\set D_E    'c3770000-0000-4000-8000-0000000004e1'
\set R_A    'c3770000-0000-4000-8000-0000000005a1'
\set R_AR   'c3770000-0000-4000-8000-0000000005a5'
\set R_C    'c3770000-0000-4000-8000-0000000005c1'
-- Lo que la 0109 no cierra: convenio y postulación de C.
\set AG_C   'c3770000-0000-4000-8000-0000000006c1'
\set AG_A   'c3770000-0000-4000-8000-0000000006a1'
\set P_AF   'c3770000-0000-4000-8000-0000000002a6'
\set FA_A   'c3770000-0000-4000-8000-0000000008a1'
\set FA_C   'c3770000-0000-4000-8000-0000000008c1'
\set FS     'c3770000-0000-4000-8000-0000000007f1'
\set FI     'c3770000-0000-4000-8000-0000000007f2'
\set FC     'c3770000-0000-4000-8000-0000000007f3'
\set NO     'c3770000-0000-4000-8000-00000000dead'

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

-- Las altas, como las escriben `crearHito`, `crearEntregable` y `registrarRiesgo` (project.service.ts).
CREATE FUNCTION pg_temp.hito(p_proyecto uuid, p_org uuid) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT format('INSERT INTO milestone (project_id, organization_id, title, planned_on) VALUES (%L, %L, %L, %L)',
                p_proyecto, p_org, 'Hito', '2026-12-01')
$$;
CREATE FUNCTION pg_temp.entregable(p_proyecto uuid, p_org uuid) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT format('INSERT INTO deliverable (project_id, organization_id, title, description) VALUES (%L, %L, %L, NULL)',
                p_proyecto, p_org, 'Entregable')
$$;
CREATE FUNCTION pg_temp.riesgo(p_proyecto uuid, p_org uuid) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT format('INSERT INTO project_risk (project_id, organization_id, description, likelihood, impact, mitigation) '
                'VALUES (%L, %L, %L, %L, %L, NULL)', p_proyecto, p_org, 'Riesgo', 'media', 'alto')
$$;

-- ---------------------------------------------------------------------------
\echo '== Partida: empresa A, universidad B, empresa C y operador E, todas de Ñuble =='
INSERT INTO person (id, full_name) VALUES
  (:'PER1', 'Persona uno de la suite 377'),
  (:'PER2', 'Persona dos de la suite 377');
INSERT INTO vt_identity (id, person_id) VALUES (:'IDE1', :'PER1'), (:'IDE2', :'PER2');

INSERT INTO organization (id, legal_name, kind, region) VALUES
  (:'ORG_A', 'Empresa A de la suite 377',     'empresa',     'Ñuble'),
  (:'ORG_B', 'Universidad B de la suite 377', 'universidad', 'Ñuble'),
  (:'ORG_C', 'Empresa C de la suite 377',     'empresa',     'Ñuble'),
  (:'ORG_E', 'Operador E de la suite 377',    'operador',    'Ñuble');

INSERT INTO project (id, organization_id, created_by, title) VALUES
  (:'P_A',  :'ORG_A', :'IDE1', 'Proyecto de A'),
  (:'P_A2', :'ORG_A', :'IDE1', 'Otro proyecto de A, vacío'),
  (:'P_AH', :'ORG_A', :'IDE1', 'Proyecto de A con un hito'),
  (:'P_AE', :'ORG_A', :'IDE1', 'Proyecto de A con un entregable'),
  (:'P_AR', :'ORG_A', :'IDE1', 'Proyecto de A con un riesgo'),
  (:'P_AF', :'ORG_A', :'IDE1', 'Proyecto de A con una postulación y un convenio'),
  (:'P_C',  :'ORG_C', :'IDE1', 'Proyecto de C'),
  (:'P_E',  :'ORG_E', :'IDE2', 'Proyecto de E');
INSERT INTO milestone (id, project_id, organization_id, title, planned_on) VALUES
  (:'H_A',  :'P_A',  :'ORG_A', 'Hito de A',  '2026-11-01'),
  (:'H_AH', :'P_AH', :'ORG_A', 'Hito de A',  '2026-11-01'),
  (:'H_C',  :'P_C',  :'ORG_C', 'Hito de C',  '2026-11-01');
INSERT INTO deliverable (id, project_id, organization_id, title) VALUES
  (:'D_A',  :'P_A',  :'ORG_A', 'Entregable de A'),
  (:'D_AE', :'P_AE', :'ORG_A', 'Entregable de A'),
  (:'D_C',  :'P_C',  :'ORG_C', 'Entregable de C'),
  (:'D_E',  :'P_E',  :'ORG_E', 'Entregable de E');
INSERT INTO project_risk (id, project_id, organization_id, description, likelihood, impact) VALUES
  (:'R_A',  :'P_A',  :'ORG_A', 'Riesgo de A', 'baja', 'bajo'),
  (:'R_AR', :'P_AR', :'ORG_A', 'Riesgo de A', 'baja', 'bajo'),
  (:'R_C',  :'P_C',  :'ORG_C', 'Riesgo de C', 'baja', 'bajo');
INSERT INTO agreement (id, organization_id, title) VALUES
  (:'AG_C', :'ORG_C', 'Convenio de C'),
  (:'AG_A', :'ORG_A', 'Convenio de A');
INSERT INTO funding_source (id, name, kind, official_url, verified_on) VALUES
  (:'FS', 'Fuente de la suite 377', 'estado', 'https://example.org/377', CURRENT_DATE);
INSERT INTO funding_instrument (id, source_id, name, official_url, verified_on) VALUES
  (:'FI', :'FS', 'Instrumento de la suite 377', 'https://example.org/377/i', CURRENT_DATE);
INSERT INTO funding_call (id, instrument_id, name, official_url, verified_on) VALUES
  (:'FC', :'FI', 'Convocatoria de la suite 377', 'https://example.org/377/c', CURRENT_DATE);
INSERT INTO funding_application (id, organization_id, call_id, project_id, title) VALUES
  (:'FA_A', :'ORG_A', :'FC', :'P_AF', 'Postulación de A'),
  (:'FA_C', :'ORG_C', :'FC', NULL,    'Postulación de C, sin proyecto');
-- El vínculo de A, con su inquilino, como el API.
SELECT pg_temp.fijar(:'ORG_A', '', :'IDE1');
INSERT INTO agreement_project (agreement_id, project_id) VALUES (:'AG_A', :'P_AF');
SELECT pg_temp.fijar(NULL, NULL, NULL);

SELECT pg_temp.veredicto(
  (SELECT count(*) FROM organization WHERE id IN (:'ORG_A', :'ORG_B', :'ORG_C', :'ORG_E') AND region = 'Ñuble') = 4
  AND (SELECT count(*) FROM project WHERE id IN (:'P_A', :'P_A2', :'P_AH', :'P_AE', :'P_AR', :'P_AF', :'P_C', :'P_E')) = 8
  AND (SELECT count(*) FROM funding_application WHERE id IN (:'FA_A', :'FA_C')) = 2
  AND (SELECT count(*) FROM agreement_project WHERE agreement_id = :'AG_A' AND project_id = :'P_AF') = 1
  AND (SELECT count(*) FROM milestone WHERE id IN (:'H_A', :'H_AH', :'H_C')) = 3
  AND (SELECT count(*) FROM deliverable WHERE id IN (:'D_A', :'D_AE', :'D_C', :'D_E')) = 4
  AND (SELECT count(*) FROM project_risk WHERE id IN (:'R_A', :'R_AR', :'R_C')) = 3,
  '377-00a', 'la partida existe: 4 organizaciones de Ñuble, 8 proyectos, 3 hitos, 4 entregables, 3 riesgos, 2 postulaciones y 1 vínculo de convenio',
  'la partida no se sembró como se describe: el resto de la suite sería vacuo') AS resultado;

SET LOCAL ROLE vt_app_runtime;

\echo '377-00b — PRECONDICIONES: C y E no ven el proyecto de A con ningún alcance; cada una ve lo suyo. Si no, aborta.'
SELECT pg_temp.veredicto(
  (SELECT sum(pg_temp.cuenta(o.org, a.alcance, o.ide,
            format('SELECT count(*) FROM project WHERE id IN (%L, %L, %L, %L, %L, %L)', :'P_A', :'P_A2', :'P_AH', :'P_AE', :'P_AR', :'P_AF')))
     FROM (VALUES (:'ORG_C'::uuid, :'IDE1'::uuid), (:'ORG_E'::uuid, :'IDE2'::uuid)) o(org, ide),
          (VALUES (''), ('admisibilidad'), ('region'), ('matching'), ('invitacion'), ('plataforma')) a(alcance)) = 0,
  '377-00b', 'ni C ni E ven un proyecto de A, con ningún alcance (sin alcance, admisibilidad, region, matching, invitacion, plataforma)',
  'C o E ven un proyecto de A: el caso «escribe en lo que no ve» no mide lo que dice') AS resultado;
SELECT pg_temp.veredicto(
  pg_temp.cuenta(:'ORG_A', '', :'IDE1', format(
    'SELECT (SELECT count(*) FROM project WHERE id IN (%L, %L)) + (SELECT count(*) FROM milestone WHERE id = %L) '
    '+ (SELECT count(*) FROM deliverable WHERE id = %L) + (SELECT count(*) FROM project_risk WHERE id = %L)',
    :'P_A', :'P_A2', :'H_A', :'D_A', :'R_A')) = 5
  AND pg_temp.cuenta(:'ORG_C', '', :'IDE1', format(
    'SELECT (SELECT count(*) FROM project WHERE id = %L) + (SELECT count(*) FROM milestone WHERE id = %L) '
    '+ (SELECT count(*) FROM deliverable WHERE id = %L) + (SELECT count(*) FROM project_risk WHERE id = %L)',
    :'P_C', :'H_C', :'D_C', :'R_C')) = 4
  AND pg_temp.cuenta(:'ORG_E', 'admisibilidad', :'IDE2', format(
    'SELECT (SELECT count(*) FROM project WHERE id = %L) + (SELECT count(*) FROM deliverable WHERE id = %L)', :'P_E', :'D_E')) = 2,
  '377-00c', 'A, C y E (con su alcance) ven sus proyectos y sus hitos, entregables y riesgos',
  'alguna no ve lo suyo: los RECHAZA de abajo podrían ser de la RLS y no de la 0109') AS resultado;
DO $$
BEGIN
  IF pg_temp.cuenta('c3770000-0000-4000-8000-00000000000c', 'plataforma', 'c3770000-0000-4000-8000-0000000000f1',
       'SELECT count(*) FROM project WHERE organization_id = ''c3770000-0000-4000-8000-00000000000a''') <> 0
     OR pg_temp.cuenta('c3770000-0000-4000-8000-00000000000e', 'admisibilidad', 'c3770000-0000-4000-8000-0000000000f3',
       'SELECT count(*) FROM project WHERE organization_id = ''c3770000-0000-4000-8000-00000000000a''') <> 0
     OR pg_temp.cuenta('c3770000-0000-4000-8000-00000000000c', '', 'c3770000-0000-4000-8000-0000000000f1',
       'SELECT (SELECT count(*) FROM project WHERE id = ''c3770000-0000-4000-8000-0000000002c1'') '
       '+ (SELECT count(*) FROM milestone WHERE id = ''c3770000-0000-4000-8000-0000000003c1'') '
       '+ (SELECT count(*) FROM deliverable WHERE id = ''c3770000-0000-4000-8000-0000000004c1'') '
       '+ (SELECT count(*) FROM project_risk WHERE id = ''c3770000-0000-4000-8000-0000000005c1'')') <> 4
     OR pg_temp.cuenta('c3770000-0000-4000-8000-00000000000a', '', 'c3770000-0000-4000-8000-0000000000f1',
       'SELECT count(*) FROM project WHERE id = ''c3770000-0000-4000-8000-0000000002a1''') <> 1 THEN
    RAISE EXCEPTION 'precondición: C o E ven el proyecto de A, o alguna no ve lo suyo; la suite no mide lo que dice y se detiene';
  END IF;
END
$$;

RESET ROLE;

-- ===========================================================================
-- Estructura: lo que deja la 0109 en el catálogo. Sin casts a regclass de
-- nombres nuevos: sin la 0109 abortarían la suite en vez de dar FALLA.
-- ===========================================================================
\echo '377-E — la migración está en esta base'
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM pg_constraint k
    WHERE k.conrelid = 'public.project'::regclass AND k.conname = 'project_id_org_unica'
      AND k.contype = 'u' AND pg_get_constraintdef(k.oid) = 'UNIQUE (id, organization_id)') = 1,
  '377-E1', '0109: la clave única project (id, organization_id)',
  '0109: falta project_id_org_unica o no es UNIQUE (id, organization_id)') AS resultado;
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM pg_constraint k
    WHERE k.conrelid = format('public.%I', t.n)::regclass AND k.conname = t.n || '_misma_organizacion_que_su_proyecto'
      AND k.contype = 'f' AND k.convalidated AND k.confdeltype = 'a' AND k.confupdtype = 'a' AND k.confmatchtype = 's'
      AND k.confrelid = 'public.project'::regclass
      AND pg_get_constraintdef(k.oid) = 'FOREIGN KEY (project_id, organization_id) REFERENCES project(id, organization_id)') = 1,
  '377-E2.' || t.n, '0109: la clave compuesta de ' || t.n || ', validada y sin acción al borrar ni al actualizar',
  '0109: falta ' || t.n || '_misma_organizacion_que_su_proyecto o no tiene la forma descrita') AS resultado
  FROM (VALUES ('milestone'), ('deliverable'), ('project_risk')) t(n);
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM pg_constraint k
    WHERE k.conrelid = format('public.%I', t.n)::regclass AND k.conname = t.n || '_project_id_fkey'
      AND k.confdeltype = 'c'
      AND pg_get_constraintdef(k.oid) = 'FOREIGN KEY (project_id) REFERENCES project(id) ON DELETE CASCADE') = 1,
  '377-E3.' || t.n, 'la clave llana de ' || t.n || ' sigue (lleva el borrado en cascada)',
  'falta la clave llana ' || t.n || '_project_id_fkey o cambió') AS resultado
  FROM (VALUES ('milestone'), ('deliverable'), ('project_risk')) t(n);
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM pg_class c
    WHERE c.relnamespace = 'public'::regnamespace
      AND c.relname IN ('project', 'milestone', 'deliverable', 'project_risk')
      AND c.relrowsecurity AND c.relforcerowsecurity) = 4,
  '377-E4', 'las cuatro tablas siguen con la RLS habilitada y forzada',
  'alguna de las cuatro tablas quedó sin la RLS forzada') AS resultado;
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM pg_constraint k
    WHERE k.conrelid = 'public.funding_application'::regclass AND k.conname = 'funding_application_proyecto_misma_organizacion'
      AND k.contype = 'f' AND k.convalidated AND k.confdeltype = 'a' AND k.confupdtype = 'a' AND k.confmatchtype = 's'
      AND pg_get_constraintdef(k.oid) = 'FOREIGN KEY (project_id, organization_id) REFERENCES project(id, organization_id)') = 1,
  '377-E5', '0110: la clave compuesta de la postulación, validada, MATCH SIMPLE y sin acción',
  '0110: falta funding_application_proyecto_misma_organizacion o no tiene la forma descrita') AS resultado;
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM pg_policy p
    WHERE p.polrelid = 'public.agreement_project'::regclass
      AND p.polname IN ('agreement_project_lo_vincula_la_duena', 'agreement_project_lo_cambia_la_duena')
      AND pg_get_expr(p.polwithcheck, p.polrelid) = '((EXISTS ( SELECT 1
   FROM agreement a
  WHERE ((a.id = agreement_project.agreement_id) AND (a.organization_id = vt_current_org())))) AND (EXISTS ( SELECT 1
   FROM project p
  WHERE ((p.id = agreement_project.project_id) AND (p.organization_id = vt_current_org())))))') = 2,
  '377-E6', '0110: las políticas de alta y de cambio del vínculo exigen convenio Y proyecto propios',
  '0110: las políticas de escritura de agreement_project no exigen el proyecto propio') AS resultado;
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM pg_trigger t
    WHERE t.tgrelid = 'public.agreement_project'::regclass AND t.tgname = 'agreement_project_proyecto_valido'
      AND NOT t.tgisinternal AND t.tgenabled = 'O'
      AND t.tgfoid = (SELECT p.oid FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
                         AND p.proname = 'vt_agreement_project_proyecto_valido' AND p.pronargs = 0 AND NOT p.prosecdef)
      AND pg_get_triggerdef(t.oid) = 'CREATE TRIGGER agreement_project_proyecto_valido BEFORE INSERT OR UPDATE OF agreement_id, project_id ON public.agreement_project FOR EACH ROW EXECUTE FUNCTION vt_agreement_project_proyecto_valido()') = 1,
  '377-E7', '0110: el disparador del vínculo, de invocador, en INSERT y en UPDATE de agreement_id y project_id',
  '0110: falta el disparador agreement_project_proyecto_valido o no tiene la forma descrita') AS resultado;

SET LOCAL ROLE vt_app_runtime;

-- ===========================================================================
-- A · lo que sigue valiendo: cada organización escribe en SUS proyectos.
-- ===========================================================================
\echo '377-A — escrituras legítimas, como el API'
SELECT pg_temp.espera('377-A.hito-alta', 'A da de alta un hito en su proyecto (crearHito)',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.hito(:'P_A', :'ORG_A')]), 'aceptado') AS resultado;
SELECT pg_temp.espera('377-A.hito-cumple', 'A cumple su hito (cumplirHito)',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('UPDATE milestone SET met_on = COALESCE(%L::date, CURRENT_DATE) WHERE id = %L', NULL, :'H_A')]), 'aceptado') AS resultado;
SELECT pg_temp.espera('377-A.entregable-alta', 'A da de alta un entregable en su proyecto (crearEntregable)',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.entregable(:'P_A', :'ORG_A')]), 'aceptado') AS resultado;
SELECT pg_temp.espera('377-A.entregable-entrega', 'A entrega su entregable (entregarEntregable, sin evidencia)',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('UPDATE deliverable SET status = %L, delivered_at = now(), evidence_file_id = COALESCE(NULL::uuid, evidence_file_id) WHERE id = %L',
           'entregado', :'D_A')]), 'aceptado') AS resultado;
SELECT pg_temp.espera('377-A.riesgo-alta', 'A registra un riesgo en su proyecto (registrarRiesgo)',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.riesgo(:'P_A', :'ORG_A')]), 'aceptado') AS resultado;
SELECT pg_temp.espera('377-A.riesgo-estado', 'A cambia el estado de su riesgo (cambiarEstadoRiesgo)',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('UPDATE project_risk SET status = %L WHERE id = %L', 'mitigado', :'R_A')]), 'aceptado') AS resultado;
SELECT pg_temp.espera('377-A.hito-a-otro-propio', 'A pasa su hito a OTRO proyecto suyo',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('UPDATE milestone SET project_id = %L WHERE id = %L', :'P_A2', :'H_A')]), 'aceptado') AS resultado;
SELECT pg_temp.espera('377-A.entregable-on-conflict', 'A pasa su entregable a otro proyecto suyo por INSERT … ON CONFLICT DO UPDATE',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('INSERT INTO deliverable (id, project_id, organization_id, title) VALUES (%L, %L, %L, %L) '
           'ON CONFLICT (id) DO UPDATE SET project_id = EXCLUDED.project_id', :'D_A', :'P_A2', :'ORG_A', 'Entregable de A')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('377-A.riesgo-mixto-propio', 'A, en un INSERT … SELECT de dos riesgos en dos proyectos suyos',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('INSERT INTO project_risk (project_id, organization_id, description, likelihood, impact) '
           'SELECT p, %L, %L, %L, %L FROM (VALUES (%L::uuid), (%L::uuid)) v(p)',
           :'ORG_A', 'Riesgo', 'baja', 'bajo', :'P_A', :'P_A2')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('377-A.C-hito', 'C da de alta un hito en SU proyecto',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[pg_temp.hito(:'P_C', :'ORG_C')]), 'aceptado') AS resultado;
SELECT pg_temp.espera('377-A.E-entregable', 'E (admisibilidad) da de alta un entregable en SU proyecto',
  pg_temp.intento(:'ORG_E', 'admisibilidad', :'IDE2', ARRAY[pg_temp.entregable(:'P_E', :'ORG_E')]), 'aceptado') AS resultado;

-- ===========================================================================
-- X · la empresa C escribe un hijo SUYO en el proyecto de A, que NO ve (en
--     HEAD sin la 0109: aceptado).
-- ===========================================================================
\echo '377-X — C cuelga un hijo suyo del proyecto de A (23503)'
SELECT pg_temp.espera('377-X.hito-alta', 'C da de alta un hito suyo en el proyecto de A',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[pg_temp.hito(:'P_A', :'ORG_C')]),
  'rechazado-23503-milestone_misma_organizacion_que_su_proyecto') AS resultado;
SELECT pg_temp.espera('377-X.entregable-alta', 'C da de alta un entregable suyo en el proyecto de A (el caso de #377)',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[pg_temp.entregable(:'P_A', :'ORG_C')]),
  'rechazado-23503-deliverable_misma_organizacion_que_su_proyecto') AS resultado;
SELECT pg_temp.espera('377-X.riesgo-alta', 'C registra un riesgo suyo en el proyecto de A',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[pg_temp.riesgo(:'P_A', :'ORG_C')]),
  'rechazado-23503-project_risk_misma_organizacion_que_su_proyecto') AS resultado;
SELECT pg_temp.espera('377-X.hito-update', 'C pasa SU hito al proyecto de A (UPDATE de project_id)',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[format('UPDATE milestone SET project_id = %L WHERE id = %L', :'P_A', :'H_C')]),
  'rechazado-23503-milestone_misma_organizacion_que_su_proyecto') AS resultado;
SELECT pg_temp.espera('377-X.entregable-update', 'C pasa SU entregable al proyecto de A (UPDATE de project_id)',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[format('UPDATE deliverable SET project_id = %L WHERE id = %L', :'P_A', :'D_C')]),
  'rechazado-23503-deliverable_misma_organizacion_que_su_proyecto') AS resultado;
SELECT pg_temp.espera('377-X.riesgo-update', 'C pasa SU riesgo al proyecto de A (UPDATE de project_id)',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[format('UPDATE project_risk SET project_id = %L WHERE id = %L', :'P_A', :'R_C')]),
  'rechazado-23503-project_risk_misma_organizacion_que_su_proyecto') AS resultado;
SELECT pg_temp.espera('377-X.hito-on-conflict', 'C pasa SU hito al proyecto de A por INSERT … ON CONFLICT DO UPDATE',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[
    format('INSERT INTO milestone (id, project_id, organization_id, title, planned_on) VALUES (%L, %L, %L, %L, %L) '
           'ON CONFLICT (id) DO UPDATE SET project_id = EXCLUDED.project_id', :'H_C', :'P_A', :'ORG_C', 'Hito de C', '2026-11-01')]),
  'rechazado-23503-milestone_misma_organizacion_que_su_proyecto') AS resultado;
SELECT pg_temp.espera('377-X.entregable-on-conflict', 'C pasa SU entregable al proyecto de A por INSERT … ON CONFLICT DO UPDATE',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[
    format('INSERT INTO deliverable (id, project_id, organization_id, title) VALUES (%L, %L, %L, %L) '
           'ON CONFLICT (id) DO UPDATE SET project_id = EXCLUDED.project_id', :'D_C', :'P_A', :'ORG_C', 'Entregable de C')]),
  'rechazado-23503-deliverable_misma_organizacion_que_su_proyecto') AS resultado;
SELECT pg_temp.espera('377-X.riesgo-on-conflict', 'C pasa SU riesgo al proyecto de A por INSERT … ON CONFLICT DO UPDATE',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[
    format('INSERT INTO project_risk (id, project_id, organization_id, description, likelihood, impact) VALUES (%L, %L, %L, %L, %L, %L) '
           'ON CONFLICT (id) DO UPDATE SET project_id = EXCLUDED.project_id', :'R_C', :'P_A', :'ORG_C', 'Riesgo de C', 'baja', 'bajo')]),
  'rechazado-23503-project_risk_misma_organizacion_que_su_proyecto') AS resultado;
SELECT pg_temp.espera('377-X.hito-mixto', 'C, en un INSERT … SELECT de dos hitos: uno en SU proyecto y otro en el de A',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[
    format('INSERT INTO milestone (project_id, organization_id, title, planned_on) '
           'SELECT p, %L, %L, %L FROM (VALUES (%L::uuid), (%L::uuid)) v(p)', :'ORG_C', 'Hito', '2026-12-01', :'P_C', :'P_A')]),
  'rechazado-23503-milestone_misma_organizacion_que_su_proyecto') AS resultado;
SELECT pg_temp.espera('377-X.entregable-mixto', 'C, en un INSERT … SELECT de dos entregables: uno en SU proyecto y otro en el de A',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[
    format('INSERT INTO deliverable (project_id, organization_id, title) '
           'SELECT p, %L, %L FROM (VALUES (%L::uuid), (%L::uuid)) v(p)', :'ORG_C', 'Entregable', :'P_C', :'P_A')]),
  'rechazado-23503-deliverable_misma_organizacion_que_su_proyecto') AS resultado;
SELECT pg_temp.espera('377-X.riesgo-mixto', 'C, en un INSERT … SELECT de dos riesgos: uno en SU proyecto y otro en el de A',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[
    format('INSERT INTO project_risk (project_id, organization_id, description, likelihood, impact) '
           'SELECT p, %L, %L, %L, %L FROM (VALUES (%L::uuid), (%L::uuid)) v(p)', :'ORG_C', 'Riesgo', 'baja', 'bajo', :'P_C', :'P_A')]),
  'rechazado-23503-project_risk_misma_organizacion_que_su_proyecto') AS resultado;

-- ===========================================================================
-- S · ningún alcance abre la escritura (I-27).
-- ===========================================================================
\echo '377-S — con alcance declarado, tampoco'
SELECT pg_temp.espera('377-S.' || a.alcance, 'C (' || a.alcance || ') da de alta un entregable suyo en el proyecto de A',
  pg_temp.intento(:'ORG_C', a.alcance, :'IDE1', ARRAY[pg_temp.entregable(:'P_A', :'ORG_C')]),
  'rechazado-23503-deliverable_misma_organizacion_que_su_proyecto') AS resultado
  FROM (VALUES ('admisibilidad'), ('region'), ('matching'), ('invitacion'), ('plataforma')) a(alcance);
SELECT pg_temp.espera('377-S.E-hito', 'E (admisibilidad) da de alta un hito suyo en el proyecto de A',
  pg_temp.intento(:'ORG_E', 'admisibilidad', :'IDE2', ARRAY[pg_temp.hito(:'P_A', :'ORG_E')]),
  'rechazado-23503-milestone_misma_organizacion_que_su_proyecto') AS resultado;
SELECT pg_temp.espera('377-S.E-riesgo', 'E (plataforma) registra un riesgo suyo en el proyecto de A',
  pg_temp.intento(:'ORG_E', 'plataforma', :'IDE2', ARRAY[pg_temp.riesgo(:'P_A', :'ORG_E')]),
  'rechazado-23503-project_risk_misma_organizacion_que_su_proyecto') AS resultado;

-- ===========================================================================
-- R · lo que ya se rechazaba se sigue rechazando por lo mismo.
-- ===========================================================================
\echo '377-R — la RLS sigue delante'
SELECT pg_temp.espera('377-R.org-ajena', 'C da de alta un entregable a nombre de A en el proyecto de A: la RLS (WITH CHECK)',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[pg_temp.entregable(:'P_A', :'ORG_A')]), 'rechazado-rls') AS resultado;
SELECT pg_temp.espera('377-R.hito-ajeno', 'C cumple el hito de A: la RLS lo deja fuera (cero filas)',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[format('UPDATE milestone SET met_on = CURRENT_DATE WHERE id = %L', :'H_A')]),
  'cero') AS resultado;
SELECT pg_temp.espera('377-R.inexistente', 'A da de alta un entregable en un proyecto que no existe: 23503',
  CASE WHEN pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.entregable(:'NO', :'ORG_A')])
            IN ('rechazado-23503-deliverable_project_id_fkey', 'rechazado-23503-deliverable_misma_organizacion_que_su_proyecto')
       THEN 'rechazado-23503' ELSE 'otro' END,
  'rechazado-23503') AS resultado;

-- ===========================================================================
-- P · el propietario de las tablas y el superusuario tampoco cruzan.
-- ===========================================================================
\echo '377-P — vt_migrator (propietario)'
RESET ROLE;
SET LOCAL ROLE vt_migrator;
SELECT pg_temp.espera('377-P.mig-hito', 'vt_migrator con el inquilino de C da de alta un hito de C en el proyecto de A',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[pg_temp.hito(:'P_A', :'ORG_C')]),
  'rechazado-23503-milestone_misma_organizacion_que_su_proyecto') AS resultado;
SELECT pg_temp.espera('377-P.mig-entregable', 'vt_migrator con el inquilino de C da de alta un entregable de C en el proyecto de A',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[pg_temp.entregable(:'P_A', :'ORG_C')]),
  'rechazado-23503-deliverable_misma_organizacion_que_su_proyecto') AS resultado;
SELECT pg_temp.espera('377-P.mig-riesgo', 'vt_migrator con el inquilino de C registra un riesgo de C en el proyecto de A',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[pg_temp.riesgo(:'P_A', :'ORG_C')]),
  'rechazado-23503-project_risk_misma_organizacion_que_su_proyecto') AS resultado;
SELECT pg_temp.espera('377-P.mig-propio', 'vt_migrator con el inquilino de A da de alta un hito de A en el proyecto de A',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.hito(:'P_A', :'ORG_A')]), 'aceptado') AS resultado;
RESET ROLE;

\echo '377-P — el superusuario (sin RLS): la clave compara la organización igual'
SELECT pg_temp.espera('377-P.super-hito', 'el superusuario da de alta un hito de C en el proyecto de A',
  pg_temp.intento(NULL, '', NULL, ARRAY[pg_temp.hito(:'P_A', :'ORG_C')]),
  'rechazado-23503-milestone_misma_organizacion_que_su_proyecto') AS resultado;
SELECT pg_temp.espera('377-P.super-entregable', 'el superusuario da de alta un entregable de C en el proyecto de A',
  pg_temp.intento(NULL, '', NULL, ARRAY[pg_temp.entregable(:'P_A', :'ORG_C')]),
  'rechazado-23503-deliverable_misma_organizacion_que_su_proyecto') AS resultado;
SELECT pg_temp.espera('377-P.super-riesgo', 'el superusuario registra un riesgo de C en el proyecto de A',
  pg_temp.intento(NULL, '', NULL, ARRAY[pg_temp.riesgo(:'P_A', :'ORG_C')]),
  'rechazado-23503-project_risk_misma_organizacion_que_su_proyecto') AS resultado;
SELECT pg_temp.espera('377-P.super-hito-org', 'el superusuario pasa el hito de A a C, dejándolo en el proyecto de A',
  pg_temp.intento(NULL, '', NULL, ARRAY[format('UPDATE milestone SET organization_id = %L WHERE id = %L', :'ORG_C', :'H_AH')]),
  'rechazado-23503-milestone_misma_organizacion_que_su_proyecto') AS resultado;
SELECT pg_temp.espera('377-P.super-entregable-org', 'el superusuario pasa el entregable de A a C, dejándolo en el proyecto de A',
  pg_temp.intento(NULL, '', NULL, ARRAY[format('UPDATE deliverable SET organization_id = %L WHERE id = %L', :'ORG_C', :'D_AE')]),
  'rechazado-23503-deliverable_misma_organizacion_que_su_proyecto') AS resultado;
SELECT pg_temp.espera('377-P.super-riesgo-org', 'el superusuario pasa el riesgo de A a C, dejándolo en el proyecto de A',
  pg_temp.intento(NULL, '', NULL, ARRAY[format('UPDATE project_risk SET organization_id = %L WHERE id = %L', :'ORG_C', :'R_AR')]),
  'rechazado-23503-project_risk_misma_organizacion_que_su_proyecto') AS resultado;
-- El lado referenciado: mover el PROYECTO de organización con un hijo dentro.
-- Un proyecto por tipo de hijo, para que responda una sola clave.
SELECT pg_temp.espera('377-P.super-proyecto-con-hito', 'el superusuario pasa a C el proyecto de A que tiene un hito',
  pg_temp.intento(NULL, '', NULL, ARRAY[format('UPDATE project SET organization_id = %L WHERE id = %L', :'ORG_C', :'P_AH')]),
  'rechazado-23503-milestone_misma_organizacion_que_su_proyecto') AS resultado;
SELECT pg_temp.espera('377-P.super-proyecto-con-entregable', 'el superusuario pasa a C el proyecto de A que tiene un entregable',
  pg_temp.intento(NULL, '', NULL, ARRAY[format('UPDATE project SET organization_id = %L WHERE id = %L', :'ORG_C', :'P_AE')]),
  'rechazado-23503-deliverable_misma_organizacion_que_su_proyecto') AS resultado;
SELECT pg_temp.espera('377-P.super-proyecto-con-riesgo', 'el superusuario pasa a C el proyecto de A que tiene un riesgo',
  pg_temp.intento(NULL, '', NULL, ARRAY[format('UPDATE project SET organization_id = %L WHERE id = %L', :'ORG_C', :'P_AR')]),
  'rechazado-23503-project_risk_misma_organizacion_que_su_proyecto') AS resultado;
-- Lo legítimo del superusuario sigue: mover un proyecto vacío, mover uno con
-- su hijo en UNA sentencia, y borrar un proyecto (cascada de la clave llana).
SELECT pg_temp.espera('377-P.super-proyecto-vacio', 'el superusuario pasa a C un proyecto de A sin hijos',
  pg_temp.intento(NULL, '', NULL, ARRAY[format('UPDATE project SET organization_id = %L WHERE id = %L', :'ORG_C', :'P_A2')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('377-P.super-proyecto-y-su-hito', 'el superusuario pasa a C el proyecto de A y su hito en una sola sentencia',
  pg_temp.intento(NULL, '', NULL, ARRAY[format(
    'WITH h AS (UPDATE milestone SET organization_id = %L WHERE project_id = %L RETURNING 1) '
    'UPDATE project SET organization_id = %L WHERE id = %L', :'ORG_C', :'P_AH', :'ORG_C', :'P_AH')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('377-P.super-borra', 'el superusuario borra el proyecto de A con sus tres hijos (cascada)',
  pg_temp.intento(NULL, '', NULL, ARRAY[format('DELETE FROM project WHERE id = %L', :'P_A')]),
  'aceptado') AS resultado;

-- ===========================================================================
-- P.limite · lo que la 0109 NO cierra, medido. Si se cierra, cambia a propósito.
-- ===========================================================================
\echo '377-P.limite — los otros hijos de project'
SET LOCAL ROLE vt_app_runtime;
-- Hasta la 0109 estos dos eran «aceptado» (LÍMITE). Desde la 0110 (I-28)
-- cambiaron a propósito.
SELECT pg_temp.espera('377-P.limite-convenio', 'desde la 0110: C enlaza el proyecto de A a SU convenio (agreement_project, como el API)',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[
    format('INSERT INTO agreement_project (agreement_id, project_id) VALUES (%L, %L) ON CONFLICT DO NOTHING', :'AG_C', :'P_A')]),
  'rechazado-23503-agreement_project_proyecto_valido') AS resultado;
SELECT pg_temp.espera('377-P.limite-postulacion', 'desde la 0110: C crea SU postulación para el proyecto de A (funding_application.project_id)',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[
    format('INSERT INTO funding_application (organization_id, call_id, project_id, title) VALUES (%L, %L, %L, %L)',
           :'ORG_C', :'FC', :'P_A', 'Postulación de C')]),
  'rechazado-23503-funding_application_proyecto_misma_organizacion') AS resultado;
SELECT pg_temp.espera('377-P.ya-parte', 'YA CUBIERTO (0084): C se agrega como parte del proyecto de A: la RLS',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[
    format('INSERT INTO project_organization (project_id, organization_id, role) VALUES (%L, %L, %L)', :'P_A', :'ORG_C', 'coejecutora')]),
  'rechazado-rls') AS resultado;
SELECT pg_temp.espera('377-P.ya-parte-legitima', 'A agrega a C como co-ejecutora de SU proyecto: legítimo, otra organización a propósito',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('INSERT INTO project_organization (project_id, organization_id, role) VALUES (%L, %L, %L)', :'P_A', :'ORG_C', 'coejecutora')]),
  'aceptado') AS resultado;
RESET ROLE;

-- ===========================================================================
-- Q · la 0110: postulación y convenio con un proyecto propio (I-28).
-- ===========================================================================
SET LOCAL ROLE vt_app_runtime;
\echo '377-Q — lo legítimo sigue valiendo'
SELECT pg_temp.espera('377-Q.postulacion-propia', 'A crea una postulación para SU proyecto (crearPostulacion)',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('INSERT INTO funding_application (organization_id, call_id, project_id, title, created_by) VALUES (%L, %L, %L, %L, %L)',
           :'ORG_A', :'FC', :'P_A', 'Otra de A', :'IDE1')]), 'aceptado') AS resultado;
SELECT pg_temp.espera('377-Q.postulacion-sin-proyecto', 'C crea una postulación sin proyecto (MATCH SIMPLE: project_id NULL vale)',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[
    format('INSERT INTO funding_application (organization_id, call_id, project_id, title, created_by) VALUES (%L, %L, NULL, %L, %L)',
           :'ORG_C', :'FC', 'Sin proyecto', :'IDE1')]), 'aceptado') AS resultado;
SELECT pg_temp.espera('377-Q.postulacion-a-su-proyecto', 'C pone SU proyecto a SU postulación (UPDATE)',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[
    format('UPDATE funding_application SET project_id = %L WHERE id = %L', :'P_C', :'FA_C')]), 'aceptado') AS resultado;
SELECT pg_temp.espera('377-Q.convenio-propio', 'C vincula SU proyecto a SU convenio (relacionarProyecto, ON CONFLICT DO NOTHING)',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[
    format('INSERT INTO agreement_project (agreement_id, project_id) VALUES (%L, %L) ON CONFLICT DO NOTHING', :'AG_C', :'P_C')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('377-Q.convenio-repetido', 'A vuelve a vincular el mismo proyecto (ON CONFLICT DO NOTHING: 0 filas, sin error)',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('INSERT INTO agreement_project (agreement_id, project_id) VALUES (%L, %L) ON CONFLICT DO NOTHING', :'AG_A', :'P_AF')]),
  'cero') AS resultado;
SELECT pg_temp.espera('377-Q.convenio-desvincula', 'A desvincula su proyecto de su convenio',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('DELETE FROM agreement_project WHERE agreement_id = %L AND project_id = %L', :'AG_A', :'P_AF')]), 'aceptado') AS resultado;

\echo '377-Q — C enlaza el proyecto de A (23503)'
SELECT pg_temp.espera('377-Q.postulacion-update', 'C pone el proyecto de A a SU postulación (UPDATE)',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[
    format('UPDATE funding_application SET project_id = %L WHERE id = %L', :'P_A', :'FA_C')]),
  'rechazado-23503-funding_application_proyecto_misma_organizacion') AS resultado;
SELECT pg_temp.espera('377-Q.postulacion-mixta', 'C, en un INSERT … SELECT de dos postulaciones: una con SU proyecto y otra con el de A',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[
    format('INSERT INTO funding_application (organization_id, call_id, project_id, title) '
           'SELECT %L, %L, p, %L FROM (VALUES (%L::uuid), (%L::uuid)) v(p)', :'ORG_C', :'FC', 'Mixta', :'P_C', :'P_A')]),
  'rechazado-23503-funding_application_proyecto_misma_organizacion') AS resultado;
SELECT pg_temp.espera('377-Q.convenio-mixto', 'C, en un INSERT … SELECT de dos vínculos: SU proyecto y el de A',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[
    format('INSERT INTO agreement_project (agreement_id, project_id) SELECT %L, p FROM (VALUES (%L::uuid), (%L::uuid)) v(p)',
           :'AG_C', :'P_C', :'P_A')]),
  'rechazado-23503-agreement_project_proyecto_valido') AS resultado;
SELECT pg_temp.espera('377-Q.convenio-plataforma', 'C (plataforma) enlaza el proyecto de A a SU convenio',
  pg_temp.intento(:'ORG_C', 'plataforma', :'IDE1', ARRAY[
    format('INSERT INTO agreement_project (agreement_id, project_id) VALUES (%L, %L)', :'AG_C', :'P_A')]),
  'rechazado-23503-agreement_project_proyecto_valido') AS resultado;
SELECT pg_temp.espera('377-Q.postulacion-admisibilidad', 'E (admisibilidad) crea SU postulación para el proyecto de A',
  pg_temp.intento(:'ORG_E', 'admisibilidad', :'IDE2', ARRAY[
    format('INSERT INTO funding_application (organization_id, call_id, project_id, title) VALUES (%L, %L, %L, %L)',
           :'ORG_E', :'FC', :'P_A', 'De E')]),
  'rechazado-23503-funding_application_proyecto_misma_organizacion') AS resultado;
-- La política, medida por sí sola: el disparador corre antes y respondería él.
-- Se apaga sólo para estos dos casos, dentro de la transacción (patrón de EMI-04).
RESET ROLE;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'agreement_project_proyecto_valido') THEN
    ALTER TABLE agreement_project DISABLE TRIGGER agreement_project_proyecto_valido;
  END IF;
END $$;
SET LOCAL ROLE vt_app_runtime;
SELECT pg_temp.espera('377-Q.convenio-politica', 'sin el disparador: C enlaza el proyecto de A a SU convenio y la política lo rechaza',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[
    format('INSERT INTO agreement_project (agreement_id, project_id) VALUES (%L, %L)', :'AG_C', :'P_A')]),
  'rechazado-rls') AS resultado;
SELECT pg_temp.espera('377-Q.convenio-politica-propio', 'sin el disparador: C vincula SU proyecto y la política lo deja',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[
    format('INSERT INTO agreement_project (agreement_id, project_id) VALUES (%L, %L)', :'AG_C', :'P_C')]),
  'aceptado') AS resultado;
-- La política de CAMBIO, por comportamiento (CONTRA de la 0110): la aplicación
-- no tiene UPDATE sobre el vínculo, así que se mide con el propietario, al que
-- la RLS forzada sí alcanza. Con la política en su forma de la 0084 sale
-- «aceptado».
RESET ROLE;
SET LOCAL ROLE vt_migrator;
SELECT pg_temp.espera('377-Q.convenio-politica-cambio', 'sin el disparador: vt_migrator con el inquilino de C pasa el vínculo de SU convenio al proyecto de A y la política de cambio lo rechaza',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[
    format('INSERT INTO agreement_project (agreement_id, project_id) VALUES (%L, %L)', :'AG_C', :'P_C'),
    format('UPDATE agreement_project SET project_id = %L WHERE agreement_id = %L AND project_id = %L', :'P_A', :'AG_C', :'P_C')]),
  'rechazado-rls') AS resultado;
RESET ROLE;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'agreement_project_proyecto_valido') THEN
    ALTER TABLE agreement_project ENABLE TRIGGER agreement_project_proyecto_valido;
  END IF;
END $$;

\echo '377-Q — el propietario y el superusuario'
SET LOCAL ROLE vt_migrator;
SELECT pg_temp.espera('377-Q.mig-convenio', 'vt_migrator con el inquilino de C enlaza el proyecto de A a SU convenio',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[
    format('INSERT INTO agreement_project (agreement_id, project_id) VALUES (%L, %L)', :'AG_C', :'P_A')]),
  'rechazado-23503-agreement_project_proyecto_valido') AS resultado;
SELECT pg_temp.espera('377-Q.mig-postulacion', 'vt_migrator con el inquilino de C crea SU postulación para el proyecto de A',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[
    format('INSERT INTO funding_application (organization_id, call_id, project_id, title) VALUES (%L, %L, %L, %L)',
           :'ORG_C', :'FC', :'P_A', 'De C')]),
  'rechazado-23503-funding_application_proyecto_misma_organizacion') AS resultado;
RESET ROLE;
SELECT pg_temp.espera('377-Q.super-convenio', 'el superusuario enlaza el proyecto de A al convenio de C',
  pg_temp.intento(NULL, '', NULL, ARRAY[
    format('INSERT INTO agreement_project (agreement_id, project_id) VALUES (%L, %L)', :'AG_C', :'P_A')]),
  'rechazado-23503-agreement_project_proyecto_valido') AS resultado;
SELECT pg_temp.espera('377-Q.super-convenio-cambia', 'el superusuario pasa el vínculo de A al convenio de C (UPDATE de agreement_id)',
  pg_temp.intento(NULL, '', NULL, ARRAY[
    format('UPDATE agreement_project SET agreement_id = %L WHERE agreement_id = %L', :'AG_C', :'AG_A')]),
  'rechazado-23503-agreement_project_proyecto_valido') AS resultado;
SELECT pg_temp.espera('377-Q.super-postulacion-org', 'el superusuario pasa la postulación de A (con su proyecto) a C',
  pg_temp.intento(NULL, '', NULL, ARRAY[
    format('UPDATE funding_application SET organization_id = %L WHERE id = %L', :'ORG_C', :'FA_A')]),
  'rechazado-23503-funding_application_proyecto_misma_organizacion') AS resultado;
SELECT pg_temp.espera('377-Q.super-proyecto-con-postulacion', 'el superusuario pasa a C el proyecto de A que tiene una postulación',
  pg_temp.intento(NULL, '', NULL, ARRAY[
    format('UPDATE project SET organization_id = %L WHERE id = %L', :'ORG_C', :'P_AF')]),
  'rechazado-23503-funding_application_proyecto_misma_organizacion') AS resultado;
-- Límite escrito en la 0110 (I-20): mover el CONVENIO de organización no lo
-- mira nadie; si algún día se cierra, este caso cambia a propósito.
SELECT pg_temp.espera('377-Q.limite-mover-convenio', 'LÍMITE (I-20): el superusuario pasa a C el convenio de A, con su proyecto vinculado',
  pg_temp.intento(NULL, '', NULL, ARRAY[
    format('UPDATE agreement SET organization_id = %L WHERE id = %L', :'ORG_C', :'AG_A')]),
  'aceptado') AS resultado;

-- ===========================================================================
-- L · lo que no se rompe.
-- ===========================================================================
\echo '377-L — los intentos se deshicieron'
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM project WHERE id IN (:'P_A', :'P_A2', :'P_AH', :'P_AE', :'P_AR', :'P_AF') AND organization_id = :'ORG_A') = 6
  AND (SELECT count(*) FROM milestone   WHERE organization_id IN (:'ORG_A', :'ORG_C', :'ORG_E')) = 3
  AND (SELECT count(*) FROM deliverable WHERE organization_id IN (:'ORG_A', :'ORG_C', :'ORG_E')) = 4
  AND (SELECT count(*) FROM project_risk WHERE organization_id IN (:'ORG_A', :'ORG_C', :'ORG_E')) = 3
  AND (SELECT project_id FROM milestone WHERE id = :'H_C') = :'P_C'::uuid
  AND (SELECT count(*) FROM agreement_project WHERE agreement_id = :'AG_C') = 0
  AND (SELECT count(*) FROM agreement_project WHERE agreement_id = :'AG_A' AND project_id = :'P_AF') = 1
  AND (SELECT project_id FROM funding_application WHERE id = :'FA_C') IS NULL
  AND (SELECT organization_id FROM agreement WHERE id = :'AG_A') = :'ORG_A'::uuid
  AND (SELECT count(*) FROM pg_trigger WHERE tgname = 'agreement_project_proyecto_valido' AND tgenabled <> 'O') = 0
  AND (SELECT count(*) FROM project_organization WHERE project_id = :'P_A') = 0,
  '377-L1', 'al final la partida está como se sembró: 6 proyectos de A, 3 hitos, 4 entregables, 3 riesgos, el vínculo de A y nada de C enlazado; el disparador encendido',
  'quedó algo de un intento: el arnés no deshizo lo que ejecutó') AS resultado;

ROLLBACK;
