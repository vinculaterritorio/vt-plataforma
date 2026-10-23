-- canal-carga.sql — #005, T019–T021: las tablas del lote (canal_carga,
-- canal_carga_fila), las nueve columnas de la enmienda 1.1 en need y el
-- nacimiento cruzado de la carga por archivo (migración 0125), medidos como
-- vt_app_runtime.
--
-- LO QUE MIDE (26 veredictos):
--   005-101 el validador (alcance canal_validacion puesto) escribe y lee su lote;
--   005-102 sin alcance, el validador NO escribe el lote: la capacidad la
--           comprueba la base, no el API;
--   005-103 con alcance pero sin mandato (una empresa), no escribe el lote;
--   005-104 quien no tiene mandato no VE el lote: ausencia indistinguible;
--   005-105 el alta por archivo atribuye la necesidad a la territorial de la
--           comuna (origin canal_archivo, dueña = la de la comuna, no la de la
--           sesión) y la dueña la lee sin alcance;
--   005-106 una fila sin organización territorial para su comuna no crea nada
--           (la política ata el dueño a la territorial de la comuna de la fila);
--   005-107 el nacimiento por la carga exige borrador privado (FR-021 en la base);
--   005-108 el nacimiento por la carga exige origin canal_archivo;
--   005-109 el nacimiento por la carga exige la identidad de la sesión;
--   005-110 la dueña sigue registrando lo suyo por la política de siempre
--           (regresión del formulario del canal);
--   005-111 el informe cuadra (SC-004): creadas + rechazadas + candidatas = filas;
--   005-112 la constancia NeedCreated del nacimiento ajeno cae en el historial
--           de la DUEÑA y ella la lee;
--   005-113 la constancia sin el alcance del canal no se escribe;
--   005-114 el CHECK de beneficiary_kind rechaza fuera de catálogo;
--   005-115 el CHECK de urgency rechaza fuera de catálogo;
--   005-116 el CHECK de collection_program rechaza fuera de catálogo;
--   005-117 el CHECK del punto exige lat y lng juntos;
--   005-118 el CHECK del punto exige rango geográfico válido;
--   005-119 el rol de la aplicación escribe y edita las nueve columnas de la
--           enmienda (grants columnarios, patrón 0119);
--   005-120 la candidata nace con resolucion 'pendiente' (la resolución es T024);
--   005-121 el mandato resuelve (fusionar) y queda fusionada, firmada y fechada;
--   005-122 la fila del lote no se reescribe: tocar su contenido, rechazado (0126);
--   005-123 la resolución se decide una sola vez: la segunda vuelta, rechazada (0126);
--   005-124 quien resuelve queda a nombre de la sesión: otra identidad, rechazada (0126);
--   005-125 una resolución sin firma no vale: sin resuelta_en, rechazada (0126).
--
-- La partida ocurre en UNA transacción que termina en ROLLBACK, como
-- `canal-validacion.sql`: se siembra como quien ejecuta el archivo
-- (superusuario, sin RLS) y los casos corren como `vt_app_runtime` con el
-- inquilino, la identidad y el alcance fijados como lo hace el API.
--
-- juez: al menos 26 PASA

\set ON_ERROR_STOP on

-- Actores propios de la suite (prefijo c5b1): «val» valida (con mandato),
-- «ter» es la territorial de Chillán (16101), «ter2» la de Bulnes (16102),
-- «emp» es una empresa sin mandato.
\set VAL  c5b10000-0000-4000-8000-0000000000a1
\set TER  c5b10000-0000-4000-8000-0000000000b1
\set TER2 c5b10000-0000-4000-8000-0000000000b2
\set EMP  c5b10000-0000-4000-8000-0000000000c1
\set PER1 c5b10000-0000-4000-8000-0000000000f1
\set IDE1 c5b10000-0000-4000-8000-0000000000f2
\set PER2 c5b10000-0000-4000-8000-0000000000f4
\set IDE2 c5b10000-0000-4000-8000-0000000000f3
\set L1   c5b10000-0000-4000-8000-0000000000e1
\set L2   c5b10000-0000-4000-8000-0000000000e2
\set D1   c5b10000-0000-4000-8000-0000000000d1
\set D2   c5b10000-0000-4000-8000-0000000000d2

-- ── Instrumentos ─────────────────────────────────────────────────────────────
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

CREATE FUNCTION pg_temp.afecta(p_org uuid, p_alcance text, p_identidad uuid, p_sql text) RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  PERFORM pg_temp.fijar(p_org, p_alcance, p_identidad);
  EXECUTE p_sql;
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM pg_temp.fijar(NULL, NULL, NULL);
  RETURN n;
END
$$;

-- ── La partida ───────────────────────────────────────────────────────────────
BEGIN;
INSERT INTO organization (id, legal_name, kind, comuna_cut) VALUES
  (:'VAL',  'Universidad de la suite c5b1',         'universidad', NULL),
  (:'TER',  'Corporación territorial c5b1 Chillán', 'territorial', '16101'),
  (:'TER2', 'Corporación territorial c5b1 Bulnes',  'territorial', '16102'),
  (:'EMP',  'Empresa de la suite c5b1',             'empresa',     NULL);
INSERT INTO person (id, full_name) VALUES (:'PER1', 'Persona de la suite c5b1'), (:'PER2', 'Otra persona de la suite c5b1');
INSERT INTO vt_identity (id, person_id) VALUES (:'IDE1', :'PER1'), (:'IDE2', :'PER2');
INSERT INTO canal_validador (organization_id) VALUES (:'VAL');

SET ROLE vt_app_runtime;

-- ---------------------------------------------------------------------------
\echo '== (101–104) El lote lo escribe y lo lee SÓLO el mandato, con el alcance =='
SELECT CASE WHEN pg_temp.afecta(:'VAL', 'canal_validacion', :'IDE1',
        'INSERT INTO canal_carga (id, validador_org_id, subida_por, ensayo) VALUES ('
        || '''' || :'L1' || ''', ''' || :'VAL' || ''', ''' || :'IDE1' || ''', true)') = 1
  AND pg_temp.cuenta(:'VAL', 'canal_validacion', :'IDE1',
        'SELECT count(*) FROM canal_carga WHERE id = ''' || :'L1' || '''') = 1
  THEN 'PASA  005-101 (el validador escribe y lee su lote, con el alcance puesto)'
  ELSE 'FALLA 005-101 (el validador no pudo escribir o leer su lote)'
END AS resultado;

SELECT CASE WHEN pg_temp.intento(:'VAL', '', :'IDE1', ARRAY[
        'INSERT INTO canal_carga (id, validador_org_id, subida_por, ensayo) VALUES ('
        || '''' || :'L2' || ''', ''' || :'VAL' || ''', ''' || :'IDE1' || ''', true)'
      ]) = 'rechazado-rls'
  THEN 'PASA  005-102 (sin el alcance declarado, el validador no escribe el lote: la base comprueba la capacidad)'
  ELSE 'FALLA 005-102 (el lote se escribió sin declarar el alcance del canal)'
END AS resultado;

SELECT CASE WHEN pg_temp.intento(:'EMP', 'canal_validacion', :'IDE1', ARRAY[
        'INSERT INTO canal_carga (id, validador_org_id, subida_por, ensayo) VALUES ('
        || '''' || :'L2' || ''', ''' || :'EMP' || ''', ''' || :'IDE1' || ''', true)'
      ]) = 'rechazado-rls'
  THEN 'PASA  005-103 (con alcance pero sin mandato, una empresa no escribe el lote)'
  ELSE 'FALLA 005-103 (una empresa sin mandato escribió un lote declarando el alcance)'
END AS resultado;

SELECT CASE WHEN pg_temp.cuenta(:'EMP', 'canal_validacion', :'IDE1',
        'SELECT count(*) FROM canal_carga') = 0
  THEN 'PASA  005-104 (quien no tiene mandato no ve el lote: ausencia indistinguible)'
  ELSE 'FALLA 005-104 (una empresa sin mandato leyó el lote declarando el alcance)'
END AS resultado;

-- ---------------------------------------------------------------------------
\echo '== (105) El alta por archivo atribuye la necesidad a la territorial de la comuna =='
-- El validador de la sesión es VAL; la dueña tiene que ser TER2 (Bulnes, 16102),
-- la territorial de la comuna de la FILA —no la de la sesión—, con el texto
-- verbatim en description y original_text.
SELECT CASE WHEN pg_temp.afecta(:'VAL', 'canal_validacion', :'IDE1',
        'INSERT INTO need (id, organization_id, created_by, title, description, original_text,'
        || ' territory, commune_cut, origin, sector_code, contact_email, beneficiary_kind, urgency) VALUES ('
        || '''' || :'D1' || ''', ''' || :'TER2' || ''', ''' || :'IDE1' || ''','
        || ' ''Falta de conectividad'', ''El texto tal cual de la fila'', ''El texto tal cual de la fila'','
        || ' ''Bulnes'', ''16102'', ''canal_archivo'', ''educacion'', ''contacto@c5b1.cl'', ''personas'', ''alta'')'
      ) = 1
  AND pg_temp.cuenta(:'TER2', '', :'IDE1',
        'SELECT count(*) FROM need WHERE id = ''' || :'D1' || ''''
        || ' AND organization_id = ''' || :'TER2' || ''' AND origin = ''canal_archivo'''
        || ' AND status = ''draft'' AND visibility = ''private'''
        || ' AND description = ''El texto tal cual de la fila'' AND original_text = ''El texto tal cual de la fila'''
        || ' AND commune_cut = ''16102'' AND beneficiary_kind = ''personas'' AND urgency = ''alta''') = 1
  -- Y para el validador, fuera del alcance, la necesidad ajena sigue sin leerse.
  AND pg_temp.cuenta(:'VAL', '', :'IDE1',
        'SELECT count(*) FROM need WHERE id = ''' || :'D1' || '''') = 0
  THEN 'PASA  005-105 (el alta atribuye a la territorial de la comuna: origin canal_archivo, dueña = la de la fila, texto verbatim, y la dueña la lee)'
  ELSE 'FALLA 005-105 (el alta por archivo no atribuyó a la territorial de la comuna)'
END AS resultado;

-- ---------------------------------------------------------------------------
\echo '== (106–109) El nacimiento por la carga, cerrado a su evidencia =='
SELECT CASE WHEN (SELECT vt_territorial_de_la_comuna('16103')) IS NULL
  AND pg_temp.intento(:'VAL', 'canal_validacion', :'IDE1', ARRAY[
        'INSERT INTO need (id, organization_id, created_by, title, commune_cut, origin) VALUES ('
        || '''' || :'D2' || ''', ''' || :'TER2' || ''', ''' || :'IDE1' || ''','
        || ' ''Sin territorial para su comuna'', ''16103'', ''canal_archivo'')'
      ]) = 'rechazado-rls'
  THEN 'PASA  005-106 (la fila sin organización territorial para su comuna no crea nada: la política ata el dueño a la territorial de la fila)'
  ELSE 'FALLA 005-106 (una fila de comuna sin territorial creó la necesidad)'
END AS resultado;

SELECT CASE WHEN pg_temp.intento(:'VAL', 'canal_validacion', :'IDE1', ARRAY[
        'INSERT INTO need (id, organization_id, created_by, title, commune_cut, origin, visibility) VALUES ('
        || '''' || :'D2' || ''', ''' || :'TER2' || ''', ''' || :'IDE1' || ''','
        || ' ''Nace publicada'', ''16102'', ''canal_archivo'', ''public'')'
      ]) LIKE 'rechazado-%'
  THEN 'PASA  005-107 (el nacimiento por la carga exige borrador privado: FR-021 lo impone la base —rechaza el grant de la columna o la política—)'
  ELSE 'FALLA 005-107 (una necesidad de la carga nació con otra visibilidad que privada)'
END AS resultado;

SELECT CASE WHEN pg_temp.intento(:'VAL', 'canal_validacion', :'IDE1', ARRAY[
        'INSERT INTO need (id, organization_id, created_by, title, commune_cut, origin) VALUES ('
        || '''' || :'D2' || ''', ''' || :'TER2' || ''', ''' || :'IDE1' || ''','
        || ' ''Con otro origen'', ''16102'', ''canal_formulario'')'
      ]) = 'rechazado-rls'
  THEN 'PASA  005-108 (el nacimiento cruzado exige origin canal_archivo: el formulario sigue siendo de la dueña)'
  ELSE 'FALLA 005-108 (el alta cruzada entró con otro origen)'
END AS resultado;

SELECT CASE WHEN pg_temp.intento(:'VAL', 'canal_validacion', :'IDE1', ARRAY[
        'INSERT INTO need (id, organization_id, created_by, title, commune_cut, origin) VALUES ('
        || '''' || :'D2' || ''', ''' || :'TER2' || ''', ''' || :'IDE2' || ''','
        || ' ''Con otra identidad'', ''16102'', ''canal_archivo'')'
      ]) = 'rechazado-rls'
  THEN 'PASA  005-109 (el nacimiento por la carga exige la identidad de la sesión: created_by = vt_current_identity())'
  ELSE 'FALLA 005-109 (el alta cruzada entró a nombre de otra identidad)'
END AS resultado;

-- ---------------------------------------------------------------------------
\echo '== (110) La dueña sigue registrando lo suyo por la política de siempre =='
SELECT CASE WHEN pg_temp.intento(:'TER2', '', :'IDE1', ARRAY[
        'INSERT INTO need (id, organization_id, created_by, title, description, commune_cut, origin, sector_code, contact_email) VALUES ('
        || '''' || :'D2' || ''', ''' || :'TER2' || ''', ''' || :'IDE1' || ''','
        || ' ''Borrador del formulario'', ''texto del formulario'', ''16102'', ''canal_formulario'', ''educacion'', ''contacto@c5b1.cl'')'
      ]) = 'aceptado'
  THEN 'PASA  005-110 (la dueña sigue registrando lo suyo sin alcance: regresión del formulario)'
  ELSE 'FALLA 005-110 (la política de la carga trabó a la dueña en lo suyo)'
END AS resultado;

-- ---------------------------------------------------------------------------
\echo '== (111) El informe cuadra: creadas + rechazadas + candidatas = filas (SC-004) =='
SELECT CASE WHEN pg_temp.afecta(:'VAL', 'canal_validacion', :'IDE1',
        'INSERT INTO canal_carga_fila (carga_id, numero_fila, columnas, resultado, need_id) VALUES ('
        || '''' || :'L1' || ''', 1, ''{"communeCut":"16102"}''::jsonb, ''creada'', ''' || :'D1' || ''')') = 1
  AND pg_temp.afecta(:'VAL', 'canal_validacion', :'IDE1',
        'INSERT INTO canal_carga_fila (carga_id, numero_fila, columnas, resultado, motivo) VALUES ('
        || '''' || :'L1' || ''', 2, ''{"communeCut":"99999"}''::jsonb, ''rechazada'', ''La comuna no está en el catálogo'')') = 1
  AND pg_temp.afecta(:'VAL', 'canal_validacion', :'IDE1',
        'INSERT INTO canal_carga_fila (carga_id, numero_fila, columnas, resultado, candidata_de) VALUES ('
        || '''' || :'L1' || ''', 3, ''{"communeCut":"16102"}''::jsonb, ''candidata'', ''' || :'D1' || ''')') = 1
  AND pg_temp.cuenta(:'VAL', 'canal_validacion', :'IDE1',
        'SELECT count(*) FROM canal_carga_fila WHERE carga_id = ''' || :'L1' || '''') = 3
  AND pg_temp.cuenta(:'VAL', 'canal_validacion', :'IDE1',
        'SELECT (SELECT count(*) FROM canal_carga_fila WHERE carga_id = ''' || :'L1' || ''' AND resultado = ''creada'')'
        || ' + (SELECT count(*) FROM canal_carga_fila WHERE carga_id = ''' || :'L1' || ''' AND resultado = ''rechazada'')'
        || ' + (SELECT count(*) FROM canal_carga_fila WHERE carga_id = ''' || :'L1' || ''' AND resultado = ''candidata'')') = 3
  THEN 'PASA  005-111 (el informe cuadra: creadas + rechazadas + candidatas = filas del lote)'
  ELSE 'FALLA 005-111 (el informe no cuadra: las filas del lote no reparten creada/rechazada/candidata)'
END AS resultado;

-- ---------------------------------------------------------------------------
\echo '== (112–113) La constancia del nacimiento cae en el historial de la dueña =='
SELECT CASE WHEN pg_temp.afecta(:'VAL', 'canal_validacion', :'IDE1',
        'INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, performed_by_ai, detail, correlation_id) VALUES ('
        || '''' || :'TER2' || ''', ''' || :'IDE1' || ''', ''NeedCreated'', ''need'', ''' || :'D1' || ''', false, '
        || '''{"subjectId":"' || :'D1' || '"}''::jsonb, ''c5b1'')') = 1
  AND pg_temp.cuenta(:'TER2', '', :'IDE1',
        'SELECT count(*) FROM audit_event WHERE subject_id = ''' || :'D1' || ''' AND event_type = ''NeedCreated''') = 1
  THEN 'PASA  005-112 (la constancia del nacimiento por la carga cae en el historial de la DUEÑA y ella la lee)'
  ELSE 'FALLA 005-112 (la constancia no cayó en el historial de la dueña)'
END AS resultado;

SELECT CASE WHEN pg_temp.intento(:'VAL', '', :'IDE1', ARRAY[
        'INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, performed_by_ai, detail, correlation_id) VALUES ('
        || '''' || :'TER2' || ''', ''' || :'IDE1' || ''', ''NeedCreated'', ''need'', ''' || :'D1' || ''', false, ''{}''::jsonb, ''c5b1'')'
      ]) IN ('rechazado-rls', 'rechazado-23503-audit_event_sujeto_need_valido')
  THEN 'PASA  005-113 (la constancia sin el alcance del canal no se escribe: sin alcance la necesidad ajena ni se ve para el disparador)'
  ELSE 'FALLA 005-113 (la constancia se escribió sin declarar el alcance)'
END AS resultado;

-- ---------------------------------------------------------------------------
\echo '== (114–118) Los CHECK de la enmienda rechazan fuera de catálogo =='
SELECT CASE WHEN pg_temp.intento(:'TER2', '', :'IDE1', ARRAY[
        'INSERT INTO need (id, organization_id, created_by, title, beneficiary_kind) VALUES ('
        || '''' || :'D2' || ''', ''' || :'TER2' || ''', ''' || :'IDE1' || ''', ''x'', ''empresas'')'
      ]) = 'rechazado-23514-need_beneficiary_kind_check'
  THEN 'PASA  005-114 (beneficiary_kind fuera de catálogo: rechazado por su CHECK)'
  ELSE 'FALLA 005-114 (beneficiary_kind fuera de catálogo entró, o rechazó otro)'
END AS resultado;

SELECT CASE WHEN pg_temp.intento(:'TER2', '', :'IDE1', ARRAY[
        'INSERT INTO need (id, organization_id, created_by, title, urgency) VALUES ('
        || '''' || :'D2' || ''', ''' || :'TER2' || ''', ''' || :'IDE1' || ''', ''x'', ''muy_alta'')'
      ]) = 'rechazado-23514-need_urgency_check'
  THEN 'PASA  005-115 (urgency fuera de catálogo: rechazado por su CHECK)'
  ELSE 'FALLA 005-115 (urgency fuera de catálogo entró, o rechazó otro)'
END AS resultado;

SELECT CASE WHEN pg_temp.intento(:'TER2', '', :'IDE1', ARRAY[
        'INSERT INTO need (id, organization_id, created_by, title, collection_program) VALUES ('
        || '''' || :'D2' || ''', ''' || :'TER2' || ''', ''' || :'IDE1' || ''', ''x'', ''censo'')'
      ]) = 'rechazado-23514-need_collection_program_check'
  THEN 'PASA  005-116 (collection_program fuera de catálogo: rechazado por su CHECK)'
  ELSE 'FALLA 005-116 (collection_program fuera de catálogo entró, o rechazó otro)'
END AS resultado;

SELECT CASE WHEN pg_temp.intento(:'TER2', '', :'IDE1', ARRAY[
        'INSERT INTO need (id, organization_id, created_by, title, geo_lat) VALUES ('
        || '''' || :'D2' || ''', ''' || :'TER2' || ''', ''' || :'IDE1' || ''', ''x'', -36.6)'
      ]) = 'rechazado-23514-need_geo_punto_check'
  THEN 'PASA  005-117 (el punto exige lat y lng juntos: rechazado por su CHECK)'
  ELSE 'FALLA 005-117 (el punto entró con una sola coordenada)'
END AS resultado;

SELECT CASE WHEN pg_temp.intento(:'TER2', '', :'IDE1', ARRAY[
        'INSERT INTO need (id, organization_id, created_by, title, geo_lat, geo_lng) VALUES ('
        || '''' || :'D2' || ''', ''' || :'TER2' || ''', ''' || :'IDE1' || ''', ''x'', 91, -70)'
      ]) = 'rechazado-23514-need_geo_punto_check'
  THEN 'PASA  005-118 (el punto exige rango geográfico válido: rechazado por su CHECK)'
  ELSE 'FALLA 005-118 (el punto entró fuera de rango)'
END AS resultado;

-- ---------------------------------------------------------------------------
\echo '== (119) El rol de la aplicación escribe y edita las nueve columnas (grants columnarios) =='
SELECT CASE WHEN pg_temp.intento(:'TER2', '', :'IDE1', ARRAY[
        'INSERT INTO need (id, organization_id, created_by, title, commune_cut, origin, sector_code, contact_email,'
        || ' area_kind, locality_label, geo_lat, geo_lng, beneficiary_kind, urgency, collection_program, context_note, counterpart_offer) VALUES ('
        || '''' || :'D2' || ''', ''' || :'TER2' || ''', ''' || :'IDE1' || ''', ''x'', ''16102'', ''canal_formulario'', ''educacion'', ''contacto@c5b1.cl'','
        || ' ''rural'', ''Santa Fe'', -36.6, -72.1, ''familias'', ''media'', ''diagnostico_21_comunas'', ''Desde 2024'', ''Aula de innovación'')',
        'UPDATE need SET area_kind = ''urbana'', urgency = ''baja'', context_note = ''Se ha gestionado ante la dirección'''
        || ' WHERE id = ''' || :'D2' || ''''
      ]) = 'aceptado'
  THEN 'PASA  005-119 (la aplicación escribe y edita las nueve columnas de la enmienda por columnas)'
  ELSE 'FALLA 005-119 (los grants columnarios de la enmienda no bastaron para escribir y editar)'
END AS resultado;

-- ---------------------------------------------------------------------------
\echo '== (120) La candidata nace con la resolución pendiente (T024 la resuelve) =='
SELECT CASE WHEN pg_temp.afecta(:'VAL', 'canal_validacion', :'IDE1',
        'INSERT INTO canal_carga_fila (carga_id, numero_fila, columnas, resultado, candidata_de) VALUES ('
        || '''' || :'L1' || ''', 4, ''{"communeCut":"16102"}''::jsonb, ''candidata'', ''' || :'D1' || ''')') = 1
  AND pg_temp.cuenta(:'VAL', 'canal_validacion', :'IDE1',
        'SELECT count(*) FROM canal_carga_fila WHERE carga_id = ''' || :'L1' || ''' AND numero_fila = 4 AND resolucion = ''pendiente''') = 1
  THEN 'PASA  005-120 (la candidata nace con resolucion pendiente: la columna queda lista para T024)'
  ELSE 'FALLA 005-120 (la candidata no nació con la resolución pendiente)'
END AS resultado;


-- ---------------------------------------------------------------------------
\echo '== (121-125) La candidata se resuelve una sola vez y la fila no se reescribe (0126) =='
SELECT CASE WHEN pg_temp.afecta(:'VAL', 'canal_validacion', :'IDE1',
        'UPDATE canal_carga_fila SET resolucion = ''fusionada'', resuelta_por = ''' || :'IDE1' || ''', resuelta_en = now()'
        || ' WHERE carga_id = ''' || :'L1' || ''' AND numero_fila = 3') = 1
  AND pg_temp.cuenta(:'VAL', 'canal_validacion', :'IDE1',
        'SELECT count(*) FROM canal_carga_fila WHERE carga_id = ''' || :'L1' || ''' AND numero_fila = 3'
        || ' AND resolucion = ''fusionada'' AND resuelta_por = ''' || :'IDE1' || ''' AND resuelta_en IS NOT NULL') = 1
  THEN 'PASA  005-121 (el mandato resuelve fusionar: la candidata queda fusionada, firmada y fechada)'
  ELSE 'FALLA 005-121 (la resolución no quedó fusionada, firmada y fechada)'
END AS resultado;

SELECT CASE WHEN pg_temp.intento(:'VAL', 'canal_validacion', :'IDE1', ARRAY[
        'UPDATE canal_carga_fila SET columnas = ''{"communeCut":"16101"}''::jsonb'
        || ' WHERE carga_id = ''' || :'L1' || ''' AND numero_fila = 4'
      ]) LIKE 'rechazado-P0001-%'
  THEN 'PASA  005-122a (la fila del lote no se reescribe: tocar columnas, rechazado por el disparador)'
  ELSE 'FALLA 005-122a (se reescribió la fila cruda del lote)'
END AS resultado;

SELECT CASE WHEN pg_temp.intento(:'VAL', 'canal_validacion', :'IDE1', ARRAY[
        'UPDATE canal_carga_fila SET resultado = ''rechazada'''
        || ' WHERE carga_id = ''' || :'L1' || ''' AND numero_fila = 4'
      ]) LIKE 'rechazado-P0001-%'
  THEN 'PASA  005-122b (la fila del lote no se reescribe: tocar el veredicto, rechazado por el disparador)'
  ELSE 'FALLA 005-122b (se reescribió el veredicto de la fila del lote)'
END AS resultado;

SELECT CASE WHEN pg_temp.intento(:'VAL', 'canal_validacion', :'IDE1', ARRAY[
        'UPDATE canal_carga_fila SET resolucion = ''descartada'', resuelta_por = ''' || :'IDE1' || ''', resuelta_en = now()'
        || ' WHERE carga_id = ''' || :'L1' || ''' AND numero_fila = 3'
      ]) LIKE 'rechazado-P0001-%'
  THEN 'PASA  005-123 (la resolución se decide una sola vez: la segunda vuelta, rechazada)'
  ELSE 'FALLA 005-123 (una candidata resuelta se pudo re-resolver)'
END AS resultado;

SELECT CASE WHEN pg_temp.intento(:'VAL', 'canal_validacion', :'IDE1', ARRAY[
        'UPDATE canal_carga_fila SET resolucion = ''descartada'', resuelta_por = ''' || :'IDE2' || ''', resuelta_en = now()'
        || ' WHERE carga_id = ''' || :'L1' || ''' AND numero_fila = 4'
      ]) LIKE 'rechazado-P0001-%'
  THEN 'PASA  005-124 (quien resuelve queda a nombre de la sesión: otra identidad, rechazada)'
  ELSE 'FALLA 005-124 (la resolución quedó a nombre de otra identidad)'
END AS resultado;

SELECT CASE WHEN pg_temp.intento(:'VAL', 'canal_validacion', :'IDE1', ARRAY[
        'UPDATE canal_carga_fila SET resolucion = ''descartada'', resuelta_por = ''' || :'IDE1' || ''''
        || ' WHERE carga_id = ''' || :'L1' || ''' AND numero_fila = 4'
      ]) LIKE 'rechazado-P0001-%'
  THEN 'PASA  005-125 (una resolución sin firma no vale: sin resuelta_en, rechazada)'
  ELSE 'FALLA 005-125 (una resolución sin fecha quedó escrita)'
END AS resultado;

RESET ROLE;
ROLLBACK;

