-- necesidad-convertida-en-su-region.sql — suite de ATAQUE de la migración 0092 (#327).
--
-- La universidad lee, con el alcance de región declarado, la necesidad
-- CONVERTIDA de una empresa de su misma región: decisiones I-5 e I-6 del
-- 07-10-2026 (`gobernanza/DECISIONES_INTERINAS_2026-10-07.md`), ratificadas por
-- el dueño el 13-10-2026. Sobre una base sin la 0092 esta suite sale en ROJO.
--
-- Requisitos: VT-M03-RF-008 (P0, confidencialidad), VT-SEC-TEN-001/004.
--
-- ─── CADA VEREDICTO DICE DE QUÉ CLASE ES ────────────────────────────────────
--
--   327-R-…   RATIFICADO. Sale literalmente de I-5 e I-6: se ve desde
--             `converted`; misma región cuando las dos la declaran; la lee la
--             universidad; otra empresa no. Vale sin condición.
--
--   327-D-…   DECISIÓN QUE FALTA, CERRADA POR DEFECTO. La ratificación no lo
--             cubre y la 0092 deja la opción más protectora. El veredicto fija
--             ESE valor por defecto: si el dueño decide abrirlo, cambia de signo
--             a conciencia, con su migración. Son seis:
--               D-REG  región sin declarar en una o en las dos, o escrita de dos
--                      formas (es texto libre) → no se lee;
--               D-OPE  la Secretaría Técnica (`operador`) no entra;
--               D-GOB  el gobierno regional: la política de la 0092 no está
--                      instalada. Desde la 0112 (#355, I-29) lee por una
--                      RELACIÓN de observación y con su propio alcance,
--                      `observacion`, no con `region`: eso lo mide
--                      `gobierno-regional-observa-su-region.sql`, y aquí sigue
--                      siendo cierto que con `region` no lee nada;
--               D-HIJ  no se abre ninguna tabla hija;
--               D-EST  estados posteriores a `converted` (archivada) → no;
--               D-DUE  necesidades convertidas cuya dueña no es empresa → no.
--
--   327-G-…   Lo mismo que D-GOB, del otro lado: qué haría la política del
--             gobierno regional, que la 0092 deja ESCRITA Y SIN EJECUTAR. La
--             suite la crea dentro de su transacción y la deshace.
--             Es la OPCIÓN A de #355, la que el concilio del 15-10-2026
--             descartó: 327-G-13 mide por qué (no distingue al gobierno
--             regional de CORFO). La que se instaló es la 0112.
--
--   327-C-…   La FICHA (0083, que no es de esta migración). Era un contraste:
--             por id la universidad leía aunque no se declarara región. Desde
--             la 0093 la ficha dice lo mismo que el listado, y este veredicto
--             lo afirma.
--
--   327-A-…   NO depende de ninguna decisión: la escritura sigue denegada
--             también sobre la necesidad que sí se lee. (El resto de lo que no
--             depende está en `cross-tenant.sql`, 327-A0 a 327-A7.)
--
-- ─── «DECLARAR REGIÓN» ES HOY TEXTO LIBRE ───────────────────────────────────
-- La región que se compara es `organization.region`: un texto libre de la
-- ficha de la organización (0050; de 1 a 120 caracteres, sin catálogo). El
-- territorio con catálogo vive en otras columnas —el domicilio en
-- `organization.comuna_cut` (0057) y dónde opera en `organization_cobertura`
-- (0062)—, y ninguna de las dos entra en esta regla. Dos organizaciones son
-- «de la misma región» sólo si alguien escribió el MISMO texto en las dos:
-- «Región de Ñuble» y «Ñuble» NO coinciden (327-D-REG-6), y eso deja la
-- lectura CERRADA, que es el lado protector. Comparar por el catálogo en vez
-- de por el texto es una decisión del dueño: esta suite no la toma, deja
-- escrito lo que hay.
--
-- La comparación —la de la 0081 y la 0083— es `lower(btrim(…))`, y `lower()`
-- sobre una letra que no es ASCII depende del `ctype` de la base. Medido el
-- 13-10-2026 en la instancia local (PostgreSQL 18.6, proveedor libc,
-- `datctype = en_US.utf8`): `lower('Ñ') = 'ñ'`, así que ahí «ñuble» y «ÑUBLE»
-- son la misma región. Con `COLLATE "C"`, medido en la misma instancia,
-- `lower('Ñ')` se queda en «Ñ» y esos dos textos NO coinciden: una base con
-- `ctype` C los daría por regiones distintas, y la lectura quedaría cerrada.
-- El `ctype` de producción es NO MEDIDO. 327-R-REG-3 no depende de él, a
-- propósito: compara «  ÑUBLE » con «Ñuble», las dos con la Ñ en mayúscula, y
-- coinciden con cualquiera de los dos (medido).
--
-- Todo ocurre en UNA transacción que termina en ROLLBACK. La partida se siembra
-- como superusuario, con sus propias organizaciones, persona e identidad (no
-- depende del seed de desarrollo); los casos corren como `vt_app_runtime` (sin
-- superusuario y sin BYPASSRLS), con el inquilino en `vt.organization_id` y el
-- alcance en `vt.alcance`, que es como los fija el API.
--
-- `pg_temp.ve` y `pg_temp.cuenta` fijan inquilino y alcance, leen y retiran el
-- alcance. `pg_temp.intento` deshace SIEMPRE lo que ejecuta y dice qué hizo el
-- motor: 'aceptado', 'cero' (RLS dejó la fila fuera), 'rechazado-rls',
-- 'rechazado-permiso' o, para cualquier otro error, 'rechazado-' y su SQLSTATE
-- ('rechazado-23503' es una clave foránea). El SQLSTATE va en la respuesta a
-- propósito: un «rechazado por otra cosa» a secas daba por bueno CUALQUIER
-- error, también el de una restricción que no es la que se quería medir
-- (hallazgo C-9 del CONTRA, 13-10-2026).
-- Para el juez de la puerta (#361): los casos que esta suite da hoy, como mínimo.
-- juez: al menos 63 PASA

\set ON_ERROR_STOP on

\set IDENT  'b3270000-0000-4000-8000-0000000000f1'
\set PERS   'b3270000-0000-4000-8000-0000000000f0'
-- Organizaciones.
\set EMP_N  'b3270000-0000-4000-8000-000000000001'
\set EMP_N2 'b3270000-0000-4000-8000-000000000002'
\set EMP_B  'b3270000-0000-4000-8000-000000000003'
\set EMP_S  'b3270000-0000-4000-8000-000000000004'
\set UNI_N  'b3270000-0000-4000-8000-000000000005'
\set UNI_N2 'b3270000-0000-4000-8000-000000000006'
\set UNI_S  'b3270000-0000-4000-8000-000000000007'
\set EST_1  'b3270000-0000-4000-8000-000000000008'
\set EST_2  'b3270000-0000-4000-8000-000000000009'
\set EST_B  'b3270000-0000-4000-8000-00000000000a'
\set OPE_N  'b3270000-0000-4000-8000-00000000000b'
-- Necesidades.
\set N_CONV 'b3270000-0000-4000-8000-000000000011'
\set N_BORR 'b3270000-0000-4000-8000-000000000012'
\set N_ESTR 'b3270000-0000-4000-8000-000000000013'
\set N_ARCH 'b3270000-0000-4000-8000-000000000014'
\set N_BIO  'b3270000-0000-4000-8000-000000000015'
\set N_SINR 'b3270000-0000-4000-8000-000000000016'
\set N_UNI  'b3270000-0000-4000-8000-000000000017'
-- Hijas de N_CONV.
\set DOC    'b3270000-0000-4000-8000-000000000021'
\set DESAF  'b3270000-0000-4000-8000-000000000022'

BEGIN;

CREATE FUNCTION pg_temp.fijar(p_org uuid, p_alcance text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('vt.organization_id', COALESCE(p_org::text, ''), true);
  PERFORM set_config('vt.alcance', COALESCE(p_alcance, ''), true);
END
$$;

-- ¿Cuántas veces ve el inquilino ESA necesidad? (0 o 1.)
CREATE FUNCTION pg_temp.ve(p_org uuid, p_alcance text, p_need uuid) RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  PERFORM pg_temp.fijar(p_org, p_alcance);
  SELECT count(*) INTO n FROM need WHERE id = p_need;
  PERFORM set_config('vt.alcance', '', true);
  RETURN n;
END
$$;

-- El resultado de una consulta de recuento cualquiera, con ese inquilino y alcance.
CREATE FUNCTION pg_temp.cuenta(p_org uuid, p_alcance text, p_sql text) RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  PERFORM pg_temp.fijar(p_org, p_alcance);
  EXECUTE p_sql INTO n;
  PERFORM set_config('vt.alcance', '', true);
  RETURN n;
END
$$;

CREATE FUNCTION pg_temp.intento(p_org uuid, p_alcance text, p_sql text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  PERFORM pg_temp.fijar(p_org, p_alcance);
  BEGIN
    EXECUTE p_sql;
    GET DIAGNOSTICS n = ROW_COUNT;
    RAISE EXCEPTION USING ERRCODE = 'VT000', MESSAGE = n::text;
  EXCEPTION
    WHEN SQLSTATE 'VT000' THEN n := SQLERRM::bigint;
    WHEN OTHERS THEN
      PERFORM set_config('vt.alcance', '', true);
      IF SQLERRM LIKE '%row-level security%' THEN RETURN 'rechazado-rls'; END IF;
      IF SQLERRM LIKE '%permission denied%'  THEN RETURN 'rechazado-permiso'; END IF;
      RETURN 'rechazado-' || SQLSTATE;
  END;
  PERFORM set_config('vt.alcance', '', true);
  IF n = 0 THEN RETURN 'cero'; END IF;
  RETURN 'aceptado';
END
$$;

CREATE FUNCTION pg_temp.veredicto(p_bien boolean, p_id text, p_si text, p_no text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p_bien IS TRUE THEN 'PASA  ' || p_id || ' (' || p_si || ')'
              ELSE 'FALLA ' || p_id || ' (' || p_no || ')' END
$$;

-- ---------------------------------------------------------------------------
\echo '== Partida: cuatro empresas, tres universidades, tres organismos del Estado y un operador; la empresa de Ñuble tiene una necesidad en cada estado =='
INSERT INTO person (id, full_name) VALUES (:'PERS', 'Persona de la suite 327');
INSERT INTO vt_identity (id, person_id) VALUES (:'IDENT', :'PERS');

INSERT INTO organization (id, legal_name, kind, region) VALUES
  (:'EMP_N',  'Empresa Uno de Ñuble',            'empresa',     'Ñuble'),
  (:'EMP_N2', 'Empresa Dos de Ñuble',            'empresa',     'Ñuble'),
  (:'EMP_B',  'Empresa del Biobío',              'empresa',     'Biobío'),
  (:'EMP_S',  'Empresa sin región declarada',    'empresa',     NULL),
  (:'UNI_N',  'Universidad Uno de Ñuble',        'universidad', 'Ñuble'),
  (:'UNI_N2', 'Universidad Dos de Ñuble',        'universidad', 'Ñuble'),
  (:'UNI_S',  'Universidad sin región declarada','universidad', NULL),
  (:'EST_1',  'Organismo Público Uno de Ñuble',  'estado',      'Ñuble'),
  (:'EST_2',  'Organismo Público Dos de Ñuble',  'estado',      'Ñuble'),
  (:'EST_B',  'Organismo Público del Biobío',    'estado',      'Biobío'),
  (:'OPE_N',  'Operador de Ñuble',               'operador',    'Ñuble');

INSERT INTO need (id, organization_id, created_by, title, description, original_text, status) VALUES
  (:'N_CONV', :'EMP_N', :'IDENT', 'Convertida de la empresa de Ñuble',   'Texto de la necesidad', 'Texto original', 'converted'),
  (:'N_BORR', :'EMP_N', :'IDENT', 'Borrador de la empresa de Ñuble',     'Texto de la necesidad', 'Texto original', 'draft'),
  (:'N_ESTR', :'EMP_N', :'IDENT', 'Estructurada de la empresa de Ñuble', 'Texto de la necesidad', 'Texto original', 'structured'),
  (:'N_ARCH', :'EMP_N', :'IDENT', 'Archivada de la empresa de Ñuble',    'Texto de la necesidad', 'Texto original', 'archived'),
  (:'N_BIO',  :'EMP_B', :'IDENT', 'Convertida de la empresa del Biobío', 'Texto de la necesidad', 'Texto original', 'converted'),
  (:'N_SINR', :'EMP_S', :'IDENT', 'Convertida de la empresa sin región', 'Texto de la necesidad', 'Texto original', 'converted');

-- N_UNI es la necesidad convertida de una UNIVERSIDAD: una fila ANTERIOR a la
-- regla de la 0085 (producción tiene 2 así, medido sobre la copia del
-- 01-10-2026). Se planta con el disparador apagado sólo para esta sentencia.
ALTER TABLE need DISABLE TRIGGER need_la_registra_una_empresa;
INSERT INTO need (id, organization_id, created_by, title, status) VALUES
  (:'N_UNI', :'UNI_N2', :'IDENT', 'Convertida de una universidad de Ñuble', 'converted');
ALTER TABLE need ENABLE TRIGGER need_la_registra_una_empresa;

-- Las hijas de la necesidad convertida: una fila en cada tabla que la nombra.
INSERT INTO file_asset (id, organization_id, need_id, uploaded_by, file_name, mime_type, size_bytes, content) VALUES
  (:'DOC', :'EMP_N', :'N_CONV', :'IDENT', 'antecedentes.txt', 'text/plain', 3, 'abc');
INSERT INTO challenge (id, organization_id, need_id, created_by, title, objective, scope) VALUES
  (:'DESAF', :'EMP_N', :'N_CONV', :'IDENT', 'Desafío nacido de la convertida', 'Objetivo escrito', 'Alcance escrito');
INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, performed_by_ai, detail) VALUES
  (:'EMP_N', :'IDENT', 'NeedConverted', 'need', :'N_CONV', false, '{}'::jsonb);
INSERT INTO field_origin (organization_id, subject_type, subject_id, field, origin, decided_by) VALUES
  (:'EMP_N', 'need', :'N_CONV', 'title', 'manual', :'IDENT');
INSERT INTO ai_suggestion (organization_id, need_id, ref, kind, text) VALUES
  (:'EMP_N', :'N_CONV', 'sug-1', 'síntesis', 'Texto propuesto');
INSERT INTO ai_interaction (organization_id, requested_by, purpose, subject_type, subject_id, provider, model, outcome) VALUES
  (:'EMP_N', :'IDENT', 'AI-01', 'need', :'N_CONV', 'proveedor-de-prueba', 'modelo-de-prueba', 'ok');

SELECT pg_temp.veredicto(
  (SELECT count(*) FROM need WHERE id IN (:'N_CONV', :'N_BORR', :'N_ESTR', :'N_ARCH', :'N_BIO', :'N_SINR', :'N_UNI')) = 7
  AND (SELECT count(*) FROM organization WHERE id IN (:'EMP_N', :'EMP_N2', :'EMP_B', :'EMP_S', :'UNI_N', :'UNI_N2', :'UNI_S', :'EST_1', :'EST_2', :'EST_B', :'OPE_N')) = 11
  AND (SELECT count(*) FROM file_asset WHERE id = :'DOC') = 1,
  '327-00a', 'la partida existe: 11 organizaciones, 7 necesidades y las hijas de la convertida',
  'la partida no se sembró: el resto de la suite sería vacuo') AS resultado;

\echo '327-00b — la migración 0092 está aplicada en esta base'
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM pg_policy
    WHERE polrelid = 'public.need'::regclass
      AND polname = 'need_convertida_la_lee_la_universidad_de_su_region'
      AND polcmd = 'r' AND polpermissive AND polwithcheck IS NULL) = 1
  AND to_regprocedure('public.vt_empresas_cuya_necesidad_convertida_lee(text)') IS NOT NULL,
  '327-00b', 'la política de la 0092 existe: permisiva, sólo de lectura y sin WITH CHECK',
  'la migración 0092 NO está aplicada: esta suite mide esa política y sin ella no vale') AS resultado;

SET LOCAL ROLE vt_app_runtime;

-- ===========================================================================
-- RATIFICADO — I-5 e I-6, literal.
-- ===========================================================================
\echo '327-R-REG — misma región cuando las dos la declaran'
SELECT pg_temp.veredicto(pg_temp.ve(:'UNI_N', 'region', :'N_CONV') = 1,
  '327-R-REG-1', 'AMBAS declaran y es la MISMA: la universidad la lee',
  'ambas declaran la misma región y la universidad no la lee') AS resultado;
SELECT pg_temp.veredicto(pg_temp.ve(:'UNI_N', 'region', :'N_BIO') = 0,
  '327-R-REG-2', 'AMBAS declaran y es DISTINTA: no se lee',
  'la universidad leyó una necesidad de otra región') AS resultado;

\echo '327-R-REG-3 — la comparación es la de la 0081 y la 0083: sin mayúsculas ni espacios de borde'
SAVEPOINT region_escrita_de_otra_forma;
  RESET ROLE;
  UPDATE organization SET region = '  ÑUBLE ' WHERE id = :'EMP_N';
  SET LOCAL ROLE vt_app_runtime;
  SELECT pg_temp.veredicto(pg_temp.ve(:'UNI_N', 'region', :'N_CONV') = 1,
    '327-R-REG-3', '«  ÑUBLE » y «Ñuble» son la misma región',
    'la misma región escrita con otras mayúsculas y espacios no se reconoció') AS resultado;
ROLLBACK TO SAVEPOINT region_escrita_de_otra_forma;

\echo '327-R-EST — se ve desde converted, no antes'
SELECT pg_temp.veredicto(pg_temp.ve(:'UNI_N', 'region', e.need) = e.esperado,
  '327-R-EST-' || e.n, e.estado || ': ' || CASE e.esperado WHEN 1 THEN 'se lee' ELSE 'no se lee' END,
  e.estado || ': la universidad ' || CASE e.esperado WHEN 1 THEN 'no la leyó' ELSE 'la leyó' END) AS resultado
  FROM (VALUES (1, 'borrador (draft)',          :'N_BORR'::uuid, 0),
               (2, 'estructurada (structured)', :'N_ESTR'::uuid, 0),
               (3, 'convertida (converted)',    :'N_CONV'::uuid, 1)) AS e(n, estado, need, esperado)
 ORDER BY e.n;

\echo '327-R-QUI — la lee la universidad; otra empresa, no'
SELECT pg_temp.veredicto(pg_temp.ve(q.org, 'region', :'N_CONV') = q.esperado,
  '327-R-QUI-' || q.n, q.quien || ': ' || CASE q.esperado WHEN 1 THEN 'la lee' ELSE 'no la lee' END,
  q.quien || ': ' || CASE q.esperado WHEN 1 THEN 'no la leyó' ELSE 'la leyó' END) AS resultado
  FROM (VALUES (1, 'la universidad de su región',      :'UNI_N'::uuid,  1),
               (2, 'la otra universidad de su región', :'UNI_N2'::uuid, 1),
               (3, 'OTRA EMPRESA de su región',        :'EMP_N2'::uuid, 0)) AS q(n, quien, org, esperado)
 ORDER BY q.n;

\echo '327-R-QUI-4 — y lee EXACTAMENTE una necesidad ajena; la otra empresa, ninguna'
SELECT pg_temp.veredicto(
  pg_temp.cuenta(q.org, 'region', format('SELECT count(*) FROM need WHERE organization_id <> %L', q.org)) = q.esperado,
  '327-R-QUI-4' || q.letra, q.quien || ': ' || q.esperado || ' ajena(s)',
  q.quien || ': no lee ' || q.esperado || ' ajena(s)') AS resultado
  FROM (VALUES ('a', 'universidad de Ñuble',  :'UNI_N'::uuid,  1),
               ('b', 'otra empresa de Ñuble', :'EMP_N2'::uuid, 0)) AS q(letra, quien, org, esperado)
 ORDER BY q.letra;

\echo '327-R-PLAN — la respuesta cambia con el inquilino y el alcance dentro de UNA transacción (la función es STABLE y va envuelta)'
SELECT pg_temp.veredicto(
  (SELECT string_agg(pg_temp.ve(v.org, v.alcance, :'N_CONV')::text, ',' ORDER BY v.n)
     FROM (VALUES (1, :'UNI_N'::uuid,  'region'),
                  (2, :'UNI_N'::uuid,  ''),
                  (3, :'UNI_N'::uuid,  'region'),
                  (4, :'EMP_N2'::uuid, 'region'),
                  (5, :'UNI_N2'::uuid, 'region'),
                  (6, :'EMP_N2'::uuid, ''),
                  (7, :'UNI_N'::uuid,  'region'),
                  (8, :'UNI_N'::uuid,  '')) AS v(n, org, alcance)) = '1,0,1,0,1,0,1,0',
  '327-R-PLAN-1', 'ocho ejecuciones seguidas: 1,0,1,0,1,0,1,0',
  'la respuesta no siguió al inquilino o al alcance: se reutilizó un resultado anterior') AS resultado;

-- ===========================================================================
-- NO DEPENDE DE NINGUNA DECISIÓN.
-- ===========================================================================
\echo '327-A-ALC — sin declarar el alcance, o sin inquilino, no se lee nada ajeno'
SELECT pg_temp.veredicto(pg_temp.ve(:'UNI_N', '', :'N_CONV') = 0,
  '327-A-ALC-1', 'universidad sin alcance declarado: 0 filas',
  'la universidad leyó la convertida sin declarar el alcance') AS resultado;
SELECT pg_temp.veredicto(pg_temp.ve(NULL, 'region', :'N_CONV') = 0,
  '327-A-ALC-2', 'con el alcance declarado y sin inquilino: 0 filas',
  'sin inquilino se leyó una necesidad') AS resultado;

\echo '327-A-ESC — la universidad LEE la convertida y no la escribe'
SELECT pg_temp.veredicto(pg_temp.intento(:'UNI_N', 'region', e.sentencia) = ANY (e.admitidos),
  '327-A-ESC-' || e.n, e.que,
  e.que || ' → el motor dijo «' || pg_temp.intento(:'UNI_N', 'region', e.sentencia) || '»') AS resultado
  FROM (VALUES
    (1, 'no le cambia el título: 0 filas', ARRAY['cero'],
        format('UPDATE need SET title = %L WHERE id = %L', 'reescrita', :'N_CONV')),
    (2, 'no le cambia el estado: 0 filas', ARRAY['cero'],
        format('UPDATE need SET status = %L WHERE id = %L', 'draft', :'N_CONV')),
    -- Desde la 0106 (#335, SB-5) `organization_id` no está en el UPDATE de la
    -- aplicación ni para la dueña: lo frena el privilegio, antes que la política.
    (3, 'no se la apropia: sin privilegio sobre organization_id', ARRAY['rechazado-permiso'],
        format('UPDATE need SET organization_id = vt_current_org() WHERE id = %L', :'N_CONV')),
    (4, 'no la borra: sin DELETE (0106, I-21)', ARRAY['rechazado-permiso'],
        format('DELETE FROM need WHERE id = %L', :'N_CONV')),
    (5, 'no crea una necesidad en la empresa: lo rechaza la RLS', ARRAY['rechazado-rls'],
        format('INSERT INTO need (organization_id, created_by, title) VALUES (%L, %L, %L)', :'EMP_N', :'IDENT', 'colada')),
    (6, 'no adjunta un documento a nombre de la dueña: lo rechaza la RLS', ARRAY['rechazado-rls'],
        format('INSERT INTO file_asset (organization_id, need_id, uploaded_by, file_name, mime_type, size_bytes, content) VALUES (%L, %L, %L, %L, %L, 3, %L)',
               :'EMP_N', :'N_CONV', :'IDENT', 'colado.txt', 'text/plain', 'abc')),
    (7, 'no escribe en la bitácora de la dueña: lo rechaza la RLS', ARRAY['rechazado-rls'],
        format('INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, performed_by_ai, detail) VALUES (%L, %L, %L, %L, %L, false, %L::jsonb)',
               :'EMP_N', :'IDENT', 'NeedUpdated', 'need', :'N_CONV', '{}')),
    (8, 'no deja una sugerencia a nombre de la dueña: lo rechaza la RLS', ARRAY['rechazado-rls'],
        format('INSERT INTO ai_suggestion (organization_id, need_id, ref, kind, text) VALUES (%L, %L, %L, %L, %L)',
               :'EMP_N', :'N_CONV', 'sug-9', 'síntesis', 'colada')),
    -- La clave compuesta `ai_suggestion_need_fk` (need_id, organization_id): 23503,
    -- y no otro error. Con `rechazado-otro` esto pasaba aunque la clave ya no
    -- estuviera y la rechazara cualquier otra restricción.
    (9, 'ni cuelga una sugerencia PROPIA de la necesidad ajena (I-8: no la estructura): lo rechaza la clave foránea (23503)', ARRAY['rechazado-23503'],
        format('INSERT INTO ai_suggestion (organization_id, need_id, ref, kind, text) VALUES (%L, %L, %L, %L, %L)',
               :'UNI_N', :'N_CONV', 'sug-9', 'síntesis', 'propia'))
  ) AS e(n, que, admitidos, sentencia)
 ORDER BY e.n;

\echo '327-A-ESC-10 — tras todos los intentos, la necesidad y sus hijas siguen como estaban'
RESET ROLE;
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM need WHERE id = :'N_CONV' AND organization_id = :'EMP_N'
      AND title = 'Convertida de la empresa de Ñuble' AND status = 'converted') = 1
  AND (SELECT count(*) FROM need WHERE organization_id = :'EMP_N') = 4
  AND (SELECT count(*) FROM file_asset WHERE organization_id = :'EMP_N') = 1
  AND (SELECT count(*) FROM audit_event WHERE organization_id = :'EMP_N') = 1
  AND (SELECT count(*) FROM ai_suggestion WHERE need_id = :'N_CONV') = 1,
  '327-A-ESC-10', 'la empresa conserva sus 4 necesidades, su documento, su evento y su sugerencia',
  'algún intento dejó huella en lo de la empresa') AS resultado;
SET LOCAL ROLE vt_app_runtime;

-- ===========================================================================
-- DECISIONES QUE FALTAN — CERRADAS POR DEFECTO.
-- ===========================================================================
\echo '327-D-REG — DECISIÓN QUE FALTA: región sin declarar en una o en las dos. Por defecto, no se lee'
SELECT pg_temp.veredicto(pg_temp.ve(:'UNI_N', 'region', :'N_SINR') = 0,
  '327-D-REG-1', 'UNA sin declarar, la dueña: no se lee',
  'la dueña no declara región y la necesidad se leyó') AS resultado;
SELECT pg_temp.veredicto(pg_temp.ve(:'UNI_S', 'region', :'N_CONV') = 0,
  '327-D-REG-2', 'UNA sin declarar, quien lee: no se lee',
  'quien lee no declara región y la necesidad se leyó') AS resultado;
SELECT pg_temp.veredicto(pg_temp.ve(:'UNI_S', 'region', :'N_SINR') = 0,
  '327-D-REG-3', 'NINGUNA declara: no se lee',
  'ninguna declara región y la necesidad se leyó') AS resultado;
SELECT pg_temp.veredicto(
  pg_temp.cuenta(:'UNI_S', 'region', format('SELECT count(*) FROM need WHERE organization_id <> %L', :'UNI_S')) = 0,
  '327-D-REG-4', 'la universidad sin región no lee ninguna necesidad ajena',
  'la universidad sin región leyó necesidades ajenas') AS resultado;
SAVEPOINT region_en_blanco;
  RESET ROLE;
  UPDATE organization SET region = '   ' WHERE id = :'EMP_N';
  SET LOCAL ROLE vt_app_runtime;
  SELECT pg_temp.veredicto(pg_temp.ve(:'UNI_N', 'region', :'N_CONV') = 0,
    '327-D-REG-5', 'una región en blanco cuenta como sin declarar: no se lee',
    'una región en blanco se tomó como declarada') AS resultado;
ROLLBACK TO SAVEPOINT region_en_blanco;

\echo '327-D-REG-6 — «declarar región» es texto libre: la misma región escrita de DOS formas no coincide, y queda cerrado'
SAVEPOINT region_con_otro_nombre;
  RESET ROLE;
  UPDATE organization SET region = 'Región de Ñuble' WHERE id = :'EMP_N';
  SET LOCAL ROLE vt_app_runtime;
  SELECT pg_temp.veredicto(pg_temp.ve(:'UNI_N', 'region', :'N_CONV') = 0,
    '327-D-REG-6', '«Región de Ñuble» y «Ñuble» no coinciden: no se lee (la comparación es de texto; usar la comuna es decisión del dueño)',
    '«Región de Ñuble» y «Ñuble» se tomaron por la misma región: la comparación ya no es la de la 0081 y la 0083') AS resultado;
ROLLBACK TO SAVEPOINT region_con_otro_nombre;

-- Hasta la 0093 este veredicto era un CONTRASTE: por id, con el alcance de la
-- ficha, la universidad sin región SÍ leía las dos convertidas (la 0083 abría
-- cuando faltaba la región). El dueño decidió que la región no declarada es
-- acceso cerrado por defecto (D-13.4) y la 0093 llevó esa regla a la ficha.
-- Todos los casos de la ficha, uno a uno, están en
-- `db/tests/la-ficha-exige-region-declarada.sql`.
\echo '327-C-REG — por id, con el alcance de la ficha (0083 + 0093), la universidad que no declara región TAMPOCO lee: la ficha y el listado dicen lo mismo'
SELECT pg_temp.veredicto(
  pg_temp.ve(:'UNI_S', 'admisibilidad', :'N_CONV') = 0 AND pg_temp.ve(:'UNI_S', 'admisibilidad', :'N_SINR') = 0
  AND pg_temp.ve(:'UNI_N', 'admisibilidad', :'N_SINR') = 0 AND pg_temp.ve(:'UNI_N', 'admisibilidad', :'N_CONV') = 1,
  '327-C-REG-1', 'con vt.alcance = admisibilidad: sin región en quien lee o en la dueña, 0; con la misma región declarada por las dos, 1',
  'por ficha se sigue leyendo con la región sin declarar (¿falta la 0093?), o dejó de leerse con la misma región declarada') AS resultado;

\echo '327-D-OPE — DECISIÓN QUE FALTA: si la Secretaría Técnica (operador) entra. Por defecto, no'
SELECT pg_temp.veredicto(pg_temp.ve(:'OPE_N', 'region', :'N_CONV') = 0,
  '327-D-OPE-1', 'el operador de su región no la lee',
  'el operador leyó la convertida con el alcance de región') AS resultado;
SELECT pg_temp.veredicto(
  pg_temp.cuenta(:'OPE_N', 'region', format('SELECT count(*) FROM need WHERE organization_id <> %L', :'OPE_N')) = 0,
  '327-D-OPE-2', 'el operador no lee ninguna necesidad ajena con el alcance de región',
  'el operador leyó necesidades ajenas con el alcance de región') AS resultado;
SAVEPOINT desafio_enviado;
  SELECT pg_temp.fijar(:'EMP_N', '');
  UPDATE challenge SET status = 'submitted', updated_at = now() WHERE id = :'DESAF';
  SELECT pg_temp.veredicto(
    pg_temp.ve(:'OPE_N', 'admisibilidad', :'N_CONV') = 1 AND pg_temp.ve(:'OPE_N', 'region', :'N_CONV') = 0,
    '327-D-OPE-3', 'los dos alcances NO se suman: con un desafío enviado el operador lee con «admisibilidad» (0081) y no con «region»',
    'el alcance «region» abrió al operador una lectura de la 0081, o la 0081 dejó de abrirla') AS resultado;
  SELECT pg_temp.veredicto(
    pg_temp.cuenta(:'UNI_N', 'region', format('SELECT count(*) FROM challenge WHERE id = %L', :'DESAF')) = 0,
    '327-D-HIJ-0', 'la universidad no lee el desafío nacido de la necesidad, ni enviado',
    'la universidad leyó el desafío de la empresa') AS resultado;
ROLLBACK TO SAVEPOINT desafio_enviado;

\echo '327-D-GOB — la política de la 0092 para el gobierno regional NO está instalada: con «region» ningún organismo del Estado lee (el gobierno regional lee por relación desde la 0112, con «observacion»)'
RESET ROLE;
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM pg_policy WHERE polname = 'need_convertida_la_lee_el_gobierno_regional') = 0,
  '327-D-GOB-1', 'no hay política para el gobierno regional',
  'la política del gobierno regional está instalada: alguien abrió la decisión; esta suite hay que revisarla') AS resultado;
SET LOCAL ROLE vt_app_runtime;
SELECT pg_temp.veredicto(
  pg_temp.ve(g.org, 'region', :'N_CONV') = 0
  AND pg_temp.cuenta(g.org, 'region', format('SELECT count(*) FROM need WHERE organization_id <> %L', g.org)) = 0,
  '327-D-GOB-' || g.n, g.quien || ': no lee ninguna necesidad ajena',
  g.quien || ': leyó una necesidad ajena sin política que lo abra') AS resultado
  FROM (VALUES (2, 'un organismo del Estado de su región',    :'EST_1'::uuid),
               (3, 'otro organismo del Estado de su región',  :'EST_2'::uuid),
               (4, 'un organismo del Estado de otra región',  :'EST_B'::uuid)) AS g(n, quien, org)
 ORDER BY g.n;

\echo '327-D-HIJ — DECISIÓN QUE FALTA: qué tablas hijas se abren. Por defecto, ninguna'
SELECT pg_temp.veredicto(pg_temp.cuenta(:'UNI_N', 'region', h.consulta) = 0,
  '327-D-HIJ-' || h.n, h.tabla || ': 0 filas',
  h.tabla || ': la universidad leyó filas de la dueña') AS resultado
  FROM (VALUES
    (1, 'file_asset (documentos)',  format('SELECT count(*) FROM file_asset WHERE organization_id = %L', :'EMP_N')),
    (2, 'challenge',                format('SELECT count(*) FROM challenge WHERE organization_id = %L', :'EMP_N')),
    (3, 'audit_event (bitácora)',   format('SELECT count(*) FROM audit_event WHERE organization_id = %L', :'EMP_N')),
    (4, 'field_origin',             format('SELECT count(*) FROM field_origin WHERE organization_id = %L', :'EMP_N')),
    (5, 'ai_suggestion',            format('SELECT count(*) FROM ai_suggestion WHERE organization_id = %L', :'EMP_N')),
    (6, 'ai_interaction',           format('SELECT count(*) FROM ai_interaction WHERE organization_id = %L', :'EMP_N'))
  ) AS h(n, tabla, consulta)
 ORDER BY h.n;

\echo '327-D-EST — DECISIÓN QUE FALTA: qué estados posteriores a converted cuentan. Por defecto, sólo converted'
SELECT pg_temp.veredicto(pg_temp.ve(:'UNI_N', 'region', :'N_ARCH') = 0,
  '327-D-EST-1', 'archivada (archived): no se lee',
  'la universidad leyó una necesidad archivada') AS resultado;
SAVEPOINT se_archiva;
  SELECT pg_temp.fijar(:'EMP_N', '');
  UPDATE need SET status = 'archived', updated_at = now() WHERE id = :'N_CONV';
  SELECT pg_temp.veredicto(pg_temp.ve(:'UNI_N', 'region', :'N_CONV') = 0,
    '327-D-EST-2', 'archivada después de convertida: la universidad deja de leerla',
    'la universidad sigue leyendo una necesidad que ya no está convertida') AS resultado;
ROLLBACK TO SAVEPOINT se_archiva;

\echo '327-D-DUE — DECISIÓN QUE FALTA: las convertidas cuya dueña no es una empresa. Por defecto, no se comparten'
SELECT pg_temp.veredicto(pg_temp.ve(:'UNI_N', 'region', :'N_UNI') = 0,
  '327-D-DUE-1', 'la convertida de otra universidad de su región no se lee',
  'la universidad leyó la necesidad de otra universidad') AS resultado;

-- ===========================================================================
-- EL GOBIERNO REGIONAL — qué haría su política, que la 0092 NO instala.
--
-- Se instala dentro de la transacción (que termina en ROLLBACK): es la misma
-- sentencia que el bloque «GOBIERNO REGIONAL» de la migración.
-- ===========================================================================
\echo '== Se instala, sólo dentro de esta transacción, la política del gobierno regional =='
RESET ROLE;
DROP POLICY IF EXISTS need_convertida_la_lee_el_gobierno_regional ON need;
CREATE POLICY need_convertida_la_lee_el_gobierno_regional ON need
  FOR SELECT
  USING (
    status = 'converted'
    AND organization_id = ANY ((SELECT vt_empresas_cuya_necesidad_convertida_lee('estado'))::uuid[])
  );
SET LOCAL ROLE vt_app_runtime;

\echo '327-G — con esa política: el organismo del Estado de la región lee la convertida, y sólo eso'
SELECT pg_temp.veredicto(pg_temp.ve(:'EST_1', 'region', g.need) = g.esperado,
  '327-G-' || g.n, g.que || ': ' || CASE g.esperado WHEN 1 THEN 'la lee' ELSE 'no la lee' END,
  g.que || ': ' || CASE g.esperado WHEN 1 THEN 'no la leyó' ELSE 'la leyó' END) AS resultado
  FROM (VALUES (1, 'convertida de una empresa de su región', :'N_CONV'::uuid, 1),
               (2, 'borrador',                               :'N_BORR'::uuid, 0),
               (3, 'estructurada',                           :'N_ESTR'::uuid, 0),
               (4, 'archivada',                              :'N_ARCH'::uuid, 0),
               (5, 'convertida de otra región',              :'N_BIO'::uuid,  0),
               (6, 'convertida de una empresa sin región',   :'N_SINR'::uuid, 0),
               (7, 'convertida de una universidad',          :'N_UNI'::uuid,  0)) AS g(n, que, need, esperado)
 ORDER BY g.n;

SELECT pg_temp.veredicto(
  pg_temp.ve(:'EST_1', '', :'N_CONV') = 0 AND pg_temp.ve(:'EST_1', 'admisibilidad', :'N_CONV') = 0,
  '327-G-8', 'sin alcance, o con «admisibilidad», el organismo del Estado no lee nada',
  'el organismo del Estado leyó la convertida sin el alcance «region»') AS resultado;
SELECT pg_temp.veredicto(pg_temp.ve(:'EST_B', 'region', :'N_CONV') = 0,
  '327-G-9', 'el organismo del Estado de OTRA región no la lee',
  'un organismo del Estado de otra región leyó la convertida') AS resultado;
SELECT pg_temp.veredicto(
  pg_temp.ve(:'OPE_N', 'region', :'N_CONV') = 0 AND pg_temp.ve(:'EMP_N2', 'region', :'N_CONV') = 0,
  '327-G-10', 'con esa política el operador y la otra empresa siguen sin leerla',
  'la política del gobierno regional abrió la lectura al operador o a otra empresa') AS resultado;
SELECT pg_temp.veredicto(
  pg_temp.cuenta(:'EST_1', 'region', format('SELECT count(*) FROM file_asset WHERE organization_id = %L', :'EMP_N'))
  + pg_temp.cuenta(:'EST_1', 'region', format('SELECT count(*) FROM challenge WHERE organization_id = %L', :'EMP_N'))
  + pg_temp.cuenta(:'EST_1', 'region', format('SELECT count(*) FROM audit_event WHERE organization_id = %L', :'EMP_N')) = 0,
  '327-G-11', 'ni documentos, ni desafío, ni bitácora: 0 filas',
  'el organismo del Estado leyó una tabla hija de la necesidad') AS resultado;
SELECT pg_temp.veredicto(
  pg_temp.intento(:'EST_1', 'region', format('UPDATE need SET title = %L WHERE id = %L', 'reescrita', :'N_CONV')) = 'cero'
  AND pg_temp.intento(:'EST_1', 'region', format('DELETE FROM need WHERE id = %L', :'N_CONV')) IN ('cero', 'rechazado-permiso')
  AND pg_temp.intento(:'EST_1', 'region', format('INSERT INTO need (organization_id, created_by, title) VALUES (%L, %L, %L)', :'EMP_N', :'IDENT', 'colada')) = 'rechazado-rls',
  '327-G-12', 'la lee y no la escribe: ni modificar, ni borrar, ni crear a nombre de la empresa (I-12)',
  'el organismo del Estado escribió sobre una necesidad ajena') AS resultado;

\echo '327-G-13 — LO QUE LA BASE NO DISTINGUE: otro organismo del Estado de la región lee exactamente lo mismo'
SELECT pg_temp.veredicto(pg_temp.ve(:'EST_2', 'region', :'N_CONV') = 1,
  '327-G-13', 'el segundo organismo «estado» también la lee: la base no separa al que observa (GORE) de los que no (I-2: CORFO, SERCOTEC), ni de una Secretaría Técnica dada de alta como «estado»',
  'la base ya distingue entre organismos del Estado: la decisión cambió y esta suite hay que reescribirla') AS resultado;

ROLLBACK;
