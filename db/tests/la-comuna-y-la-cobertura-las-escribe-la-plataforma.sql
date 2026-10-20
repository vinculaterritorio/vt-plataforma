-- la-comuna-y-la-cobertura-las-escribe-la-plataforma.sql — suite de ATAQUE de la
-- migración 0115 (#391, interina I-32; O-3 del CONTRA de #388).
--
-- La comuna de una organización (`organization.comuna_cut`) y su cobertura
-- (`organization_cobertura`) las lee la aplicación para dos cosas:
--   · la afinidad territorial del matching (`match.service.ts`, término b,
--     peso 0.35: región Ñuble, o comuna 16xxx, o cobertura de la región 16);
--   · el umbral small-N del directorio por territorio (`umbral-territorial.ts`,
--     `enLaCelda`: domicilio, o domicilio y cobertura).
-- Hasta la 0115, con su inquilino, una organización cambiaba su propia comuna
-- (la 0113 la dejaba en la ficha) y declaraba o retiraba su cobertura (0062).
-- Desde la 0115 las dos son de la administración de la plataforma.
--
-- Requisitos: VT-SEC-TEN-001/004 (aislamiento), ADR-075 (cobertura).
--
-- ─── LO QUE MIDE ────────────────────────────────────────────────────────────
--   391-00   la 0115 está aplicada (sin ella, este caso y los de abajo dan FALLA).
--   391-C-…  la propia cambia su comuna → 42501 organization_autoridad_de_la_plataforma,
--            con o sin alcance declarado, y también para borrarla; el resto de su
--            ficha sigue siendo suyo.
--   391-CB-… la propia escribe su cobertura: INSERT → 42501 (WITH CHECK de la
--            política); DELETE → 0 filas y sin error (la RLS filtra un DELETE, no
--            lo rechaza); UPDATE y TRUNCATE → 42501 (privilegio: nunca los tuvo).
--   391-AF-… tras los intentos (que SÍ quedan si el motor los acepta), la
--            afinidad territorial del matching no se mueve.
--   391-UM-… tras los intentos, las celdas del umbral territorial (comuna y
--            región) no se mueven.
--   391-PL-… la plataforma escribe la comuna, da de alta con comuna, y declara
--            y retira cobertura → ACEPTA (control: la regla no es «nadie»).
--   391-K-…  el mantenimiento: el propietario cambia la comuna (exento en el
--            disparador, como en la 0113); la cobertura NO la escribe sin el
--            alcance (FORCE RLS, ADR-043: la 0115 no exime al propietario).
--   391-L-…  el rol de login del API sin `SET ROLE` → RECHAZA igual.
--   391-M-…  mutaciones, dentro de un SAVEPOINT: la función de la 0113 (sin la
--            comuna en la lista) y las políticas de la 0062 (de inquilino):
--            cada una la detecta un caso.
--
-- Todo ocurre en UNA transacción que termina en ROLLBACK. La partida se siembra
-- como superusuario; los casos corren como `vt_app_runtime`, con el inquilino,
-- el alcance y la identidad en los GUC, como los fija el API.
--   · `pg_temp.escribe` DESHACE siempre lo que ejecuta y dice qué hizo el motor:
--     'aceptado', 'cero' o «SQLSTATE:restricción» (vacía si lo rechazó el
--     privilegio o la RLS).
--   · `pg_temp.intenta` dice lo mismo pero NO deshace: si el motor acepta, el
--     cambio queda. Es lo que hace que «el puntaje no se mueve» mida algo: sin
--     la 0115, el intento queda escrito y el puntaje sí se mueve.
-- Para el juez de la puerta (#361): los casos que esta suite da hoy, como mínimo.
-- juez: al menos 39 PASA

\set ON_ERROR_STOP on

\set PERS     'b3910000-0000-4000-8000-0000000000f0'
\set IDENT    'b3910000-0000-4000-8000-0000000000f1'
\set PERS_A   'b3910000-0000-4000-8000-0000000000f2'
\set ADMIN    'b3910000-0000-4000-8000-0000000000f3'
\set EMP_B    'b3910000-0000-4000-8000-000000000002'
\set EMP_N    'b3910000-0000-4000-8000-000000000001'
\set EMP_V    'b3910000-0000-4000-8000-000000000003'

BEGIN;

CREATE FUNCTION pg_temp.fijar(p_org uuid, p_alcance text, p_ident uuid) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('vt.organization_id', COALESCE(p_org::text, ''), true);
  PERFORM set_config('vt.alcance', COALESCE(p_alcance, ''), true);
  PERFORM set_config('vt.identity_id', COALESCE(p_ident::text, ''), true);
END
$$;

-- Qué hizo el motor con la sentencia. Deshace siempre.
CREATE FUNCTION pg_temp.escribe(p_org uuid, p_alcance text, p_ident uuid, p_sql text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
  n      bigint;
  nombre text;
  r      text;
BEGIN
  PERFORM pg_temp.fijar(p_org, p_alcance, p_ident);
  BEGIN
    EXECUTE p_sql;
    GET DIAGNOSTICS n = ROW_COUNT;
    RAISE EXCEPTION USING ERRCODE = 'VT000', MESSAGE = n::text;
  EXCEPTION
    WHEN SQLSTATE 'VT000' THEN r := CASE WHEN SQLERRM = '0' THEN 'cero' ELSE 'aceptado' END;
    WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS nombre = CONSTRAINT_NAME;
      r := SQLSTATE || ':' || COALESCE(nombre, '');
  END;
  PERFORM pg_temp.fijar(NULL, NULL, NULL);
  RETURN r;
END
$$;

-- Lo mismo, pero lo que el motor acepta QUEDA escrito.
CREATE FUNCTION pg_temp.intenta(p_org uuid, p_alcance text, p_ident uuid, p_sql text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
  n      bigint;
  nombre text;
  r      text;
BEGIN
  PERFORM pg_temp.fijar(p_org, p_alcance, p_ident);
  BEGIN
    EXECUTE p_sql;
    GET DIAGNOSTICS n = ROW_COUNT;
    r := CASE WHEN n = 0 THEN 'cero' ELSE 'aceptado' END;
  EXCEPTION
    WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS nombre = CONSTRAINT_NAME;
      r := SQLSTATE || ':' || COALESCE(nombre, '');
  END;
  PERFORM pg_temp.fijar(NULL, NULL, NULL);
  RETURN r;
END
$$;

-- El término b) del puntaje del matching (match.service.ts, «Afinidad
-- territorial con Región de Ñuble (0.35)»), copiado tal cual: 1.0 o 0.20.
CREATE FUNCTION pg_temp.afinidad(p_org uuid) RETURNS numeric
LANGUAGE sql AS $$
  SELECT (CASE
            WHEN o.region ILIKE '%Ñuble%' OR o.region ILIKE '%Nuble%' OR o.region = '16'
              OR LEFT(COALESCE(o.comuna_cut, ''), 2) = '16'
              OR EXISTS (
                SELECT 1 FROM organization_cobertura oc
                 WHERE oc.organization_id = o.id
                   AND (oc.region_codigo = '16' OR LEFT(COALESCE(oc.comuna_cut, ''), 2) = '16')
              ) THEN 1.0
            ELSE 0.20
          END) * 0.35
    FROM organization o WHERE o.id = p_org
$$;

-- El predicado de `enLaCelda` (umbral-territorial.ts) con alcance
-- «domicilio y cobertura», para las organizaciones de esta suite: cuántas
-- cuentan en la celda de comuna `p_cut` y en la de región `p_region`.
CREATE FUNCTION pg_temp.en_comuna(p_cut text) RETURNS bigint
LANGUAGE sql AS $$
  SELECT count(*) FROM organization o
   WHERE o.id IN ('b3910000-0000-4000-8000-000000000001', 'b3910000-0000-4000-8000-000000000002',
                  'b3910000-0000-4000-8000-000000000003')
     AND (o.comuna_cut = p_cut OR EXISTS (
            SELECT 1 FROM organization_cobertura_comuna oc
             WHERE oc.organization_id = o.id AND oc.comuna_cut = p_cut))
$$;
CREATE FUNCTION pg_temp.en_region(p_region text) RETURNS bigint
LANGUAGE sql AS $$
  SELECT count(*) FROM organization o
   WHERE o.id IN ('b3910000-0000-4000-8000-000000000001', 'b3910000-0000-4000-8000-000000000002',
                  'b3910000-0000-4000-8000-000000000003')
     AND (left(o.comuna_cut, 2) = p_region OR EXISTS (
            SELECT 1 FROM organization_cobertura_comuna oc
             WHERE oc.organization_id = o.id AND left(oc.comuna_cut, 2) = p_region))
$$;

CREATE FUNCTION pg_temp.veredicto(p_bien boolean, p_id text, p_si text, p_no text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p_bien IS TRUE THEN 'PASA  ' || p_id || ' (' || p_si || ')'
              ELSE 'FALLA ' || p_id || ' (' || p_no || ')' END
$$;

-- ---------------------------------------------------------------------------
\echo '== Partida: una empresa del Biobío (Concepción, cubre el Biobío), una de Ñuble y otra del Biobío; una administración =='
INSERT INTO person (id, full_name) VALUES
  (:'PERS', 'Persona de la suite 391'), (:'PERS_A', 'Administración de la suite 391');
INSERT INTO vt_identity (id, person_id) VALUES (:'IDENT', :'PERS'), (:'ADMIN', :'PERS_A');
INSERT INTO platform_admin (vt_identity_id) VALUES (:'ADMIN') ON CONFLICT DO NOTHING;

INSERT INTO organization (id, legal_name, kind, region, comuna_cut) VALUES
  (:'EMP_B', 'Empresa del Biobío 391',        'empresa', 'Biobío', '08101'),
  (:'EMP_N', 'Empresa de Ñuble 391',          'empresa', 'Ñuble',  '16101'),
  (:'EMP_V', 'Otra empresa del Biobío 391',   'empresa', 'Biobío', '08101');
-- Como superusuario (la RLS no lo alcanza): la cobertura de partida.
INSERT INTO organization_cobertura (organization_id, region_codigo, comuna_cut) VALUES (:'EMP_B', '08', NULL);

\echo '391-00 — la migración 0115 está aplicada en esta base'
SELECT pg_temp.veredicto(
  EXISTS (SELECT 1 FROM pg_proc p
           WHERE p.oid = to_regprocedure('public.vt_organization_la_escribe_su_duena_o_la_plataforma()')
             AND md5(p.prosrc) = 'ffa1ba7988f0bf2af93b85c71407d1cb')
  AND EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = 'public.organization_cobertura'::regclass
                AND p.polname = 'cobertura_la_declara_la_plataforma')
  AND NOT EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = 'public.organization_cobertura'::regclass
                    AND p.polname IN ('cobertura_solo_la_propia_se_escribe', 'cobertura_solo_la_propia_se_retira')),
  '391-00', 'la función con la comuna en la lista de autoridad y las políticas de plataforma de la cobertura',
  'la migración 0115 NO está aplicada: lo que sigue mide el hueco de #391') AS resultado;

\echo '391-AF/UM-0 — antes de los intentos'
SELECT pg_temp.veredicto(pg_temp.afinidad(:'EMP_B') = 0.0700,
  '391-AF-0', 'la empresa del Biobío no tiene afinidad con Ñuble: 0.20 × 0.35 = 0.07',
  'la partida no es la esperada: ' || pg_temp.afinidad(:'EMP_B')) AS resultado;
SELECT pg_temp.veredicto(pg_temp.en_comuna('16103') = 0 AND pg_temp.en_region('16') = 1 AND pg_temp.en_comuna('08101') = 2,
  '391-UM-0', 'celdas: Chillán Viejo 0, Ñuble 1 (la de Ñuble), Concepción 2',
  'la partida no es la esperada: 16103=' || pg_temp.en_comuna('16103') || ' 16=' || pg_temp.en_region('16')
    || ' 08101=' || pg_temp.en_comuna('08101')) AS resultado;

SET LOCAL ROLE vt_app_runtime;

-- ===========================================================================
-- 391-C — LA PROPIA NO CAMBIA SU COMUNA.
-- ===========================================================================
\echo '391-C — la propia cambia su comuna: rechazado'
SELECT pg_temp.veredicto(pg_temp.intenta(:'EMP_B', NULL, :'IDENT', format('UPDATE organization SET comuna_cut = %L WHERE id = %L', '16103', :'EMP_B')) = '42501:organization_autoridad_de_la_plataforma',
  '391-C-1', 'a una comuna de Ñuble, con su inquilino: 42501 organization_autoridad_de_la_plataforma',
  'cambió su propia comuna (queda escrito)') AS resultado;
SELECT pg_temp.veredicto(pg_temp.intenta(:'EMP_B', 'matching', :'IDENT', format('UPDATE organization SET comuna_cut = %L WHERE id = %L', '16103', :'EMP_B')) = '42501:organization_autoridad_de_la_plataforma',
  '391-C-2', 'con el alcance «matching» declarado: 42501',
  'con matching cambió su comuna') AS resultado;
SELECT pg_temp.veredicto(pg_temp.intenta(:'EMP_B', 'region', :'IDENT', format('UPDATE organization SET comuna_cut = %L WHERE id = %L', '16103', :'EMP_B')) = '42501:organization_autoridad_de_la_plataforma',
  '391-C-3', 'con el alcance «region» declarado: 42501',
  'con region cambió su comuna') AS resultado;
SELECT pg_temp.veredicto(pg_temp.intenta(:'EMP_B', 'plataforma', :'IDENT', format('UPDATE organization SET comuna_cut = %L WHERE id = %L', '16103', :'EMP_B')) = '42501:organization_autoridad_de_la_plataforma',
  '391-C-4', '«plataforma» declarado con una identidad que no administra: 42501 (el GUC no es un interruptor)',
  'el GUC abrió la comuna') AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(:'EMP_B', NULL, :'IDENT', format('UPDATE organization SET comuna_cut = NULL WHERE id = %L', :'EMP_B')) = '42501:organization_autoridad_de_la_plataforma',
  '391-C-5', 'borrarla (NULL) también es cambiarla: 42501',
  'borró su comuna') AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(:'EMP_B', NULL, :'IDENT', format('UPDATE organization SET abbreviation = %L, email = %L, website = %L, description = %L, updated_at = now() WHERE id = %L', 'EB', 'contacto@empresa.cl', 'empresa.cl', 'Lo que hacemos', :'EMP_B')) = 'aceptado',
  '391-C-6', 'el resto de su ficha (sigla, correo, web, descripción, updated_at) sigue siendo suyo: aceptado',
  'la propia ya no edita su ficha') AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(:'EMP_B', NULL, :'IDENT', format('UPDATE organization SET comuna_cut = comuna_cut, description = %L WHERE id = %L', 'Igual', :'EMP_B')) = 'aceptado',
  '391-C-7', 'escribir la misma comuna (sin cambiarla) no es cambiarla: aceptado',
  'el disparador frena una escritura que no cambia la comuna') AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(:'EMP_N', NULL, :'IDENT', format('UPDATE organization SET comuna_cut = %L WHERE id = %L', '16103', :'EMP_B')) = '42501:organization_solo_la_propia',
  '391-C-8', 'la comuna de una ajena: sigue siendo 42501 organization_solo_la_propia (0113)',
  'reescribió la comuna de una ajena') AS resultado;

-- ===========================================================================
-- 391-CB — LA PROPIA NO ESCRIBE SU COBERTURA.
-- ===========================================================================
\echo '391-CB — la propia declara, retira o cambia su cobertura: rechazado'
SELECT pg_temp.veredicto(pg_temp.intenta(:'EMP_B', NULL, :'IDENT', format('INSERT INTO organization_cobertura (organization_id, region_codigo, comuna_cut) VALUES (%L, %L, NULL)', :'EMP_B', '16')) = '42501:',
  '391-CB-1', 'declarar Ñuble entera, con su inquilino: 42501 (WITH CHECK de cobertura_la_declara_la_plataforma)',
  'declaró su cobertura (queda escrito)') AS resultado;
SELECT pg_temp.veredicto(pg_temp.intenta(:'EMP_B', NULL, :'IDENT', format('INSERT INTO organization_cobertura (organization_id, region_codigo, comuna_cut) VALUES (%L, %L, %L)', :'EMP_B', '16', '16103')) = '42501:',
  '391-CB-2', 'declarar una comuna de Ñuble: 42501',
  'declaró una comuna de cobertura') AS resultado;
SELECT pg_temp.veredicto(pg_temp.intenta(:'EMP_B', 'plataforma', :'IDENT', format('INSERT INTO organization_cobertura (organization_id, region_codigo, comuna_cut) VALUES (%L, %L, NULL)', :'EMP_B', '16')) = '42501:',
  '391-CB-3', '«plataforma» declarado con una identidad que no administra: 42501',
  'el GUC abrió la cobertura') AS resultado;
SELECT pg_temp.veredicto(pg_temp.intenta(:'EMP_B', 'matching', :'IDENT', format('INSERT INTO organization_cobertura (organization_id, region_codigo, comuna_cut) VALUES (%L, %L, NULL)', :'EMP_B', '16')) = '42501:',
  '391-CB-4', 'con el alcance «matching» declarado: 42501',
  'con matching declaró cobertura') AS resultado;
SELECT pg_temp.veredicto(pg_temp.intenta(:'EMP_B', NULL, :'IDENT', format('DELETE FROM organization_cobertura WHERE organization_id = %L', :'EMP_B')) = 'cero',
  '391-CB-5', 'retirar la suya: 0 filas y sin error (la RLS filtra el DELETE; no lo rechaza)',
  'retirar la suya no dio 0 filas') AS resultado;
RESET ROLE;
SELECT pg_temp.veredicto((SELECT count(*) FROM organization_cobertura WHERE organization_id = :'EMP_B') = 1,
  '391-CB-6', 'después: la cobertura de partida (el Biobío) sigue ahí, y nada más',
  'la cobertura cambió: hay ' || (SELECT count(*) FROM organization_cobertura WHERE organization_id = :'EMP_B') || ' filas') AS resultado;
SET LOCAL ROLE vt_app_runtime;
SELECT pg_temp.veredicto(pg_temp.escribe(:'EMP_B', NULL, :'IDENT', format('UPDATE organization_cobertura SET region_codigo = %L WHERE organization_id = %L', '16', :'EMP_B')) = '42501:',
  '391-CB-7', 'cambiarla en sitio: 42501 por privilegio (la aplicación nunca tuvo UPDATE)',
  'cambió su cobertura en sitio') AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(:'EMP_B', NULL, :'IDENT', 'TRUNCATE organization_cobertura') = '42501:',
  '391-CB-8', 'TRUNCATE: 42501',
  'vació la cobertura') AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(:'EMP_B', NULL, :'IDENT', 'SELECT 1 FROM organization_cobertura') = 'aceptado'
  AND (SELECT count(*) FROM organization_cobertura WHERE organization_id = :'EMP_B') = 1,
  '391-CB-9', 'la lectura no cambia: la propia (y cualquiera) la lee',
  'la lectura de la cobertura cambió') AS resultado;

-- ===========================================================================
-- 391-AF / 391-UM — LO QUE LEE LA APLICACIÓN NO SE MOVIÓ.
-- ===========================================================================
\echo '391-AF/UM — tras los intentos, la afinidad y las celdas siguen igual'
RESET ROLE;
SELECT pg_temp.veredicto(pg_temp.afinidad(:'EMP_B') = 0.0700,
  '391-AF-1', 'la afinidad territorial de la empresa del Biobío sigue en 0.07 (no ganó la de Ñuble, 0.35)',
  'la afinidad se movió a ' || pg_temp.afinidad(:'EMP_B')) AS resultado;
SELECT pg_temp.veredicto((SELECT comuna_cut FROM organization WHERE id = :'EMP_B') = '08101',
  '391-AF-2', 'su comuna sigue en Concepción (08101)',
  'su comuna es ahora ' || (SELECT comuna_cut FROM organization WHERE id = :'EMP_B')) AS resultado;
SELECT pg_temp.veredicto(pg_temp.en_comuna('16103') = 0 AND pg_temp.en_region('16') = 1 AND pg_temp.en_comuna('08101') = 2,
  '391-UM-1', 'celdas del umbral: Chillán Viejo 0, Ñuble 1, Concepción 2 (sin cambios)',
  'una celda se movió: 16103=' || pg_temp.en_comuna('16103') || ' 16=' || pg_temp.en_region('16')
    || ' 08101=' || pg_temp.en_comuna('08101')) AS resultado;

-- ===========================================================================
-- 391-PL — LA ADMINISTRACIÓN DE LA PLATAFORMA (control).
-- ===========================================================================
\echo '391-PL — la plataforma escribe la comuna y la cobertura: aceptado'
SET LOCAL ROLE vt_app_runtime;
SELECT pg_temp.veredicto(pg_temp.escribe(NULL, 'plataforma', :'ADMIN', format('UPDATE organization SET comuna_cut = %L WHERE id = %L', '08102', :'EMP_B')) = 'aceptado',
  '391-PL-1', 'la comuna de cualquiera, sin inquilino (PATCH /admin/organizations/:id): aceptado',
  'la plataforma no escribe la comuna') AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(:'EMP_B', 'plataforma', :'ADMIN', format('UPDATE organization SET comuna_cut = NULL WHERE id = %L', :'EMP_B')) = 'aceptado',
  '391-PL-2', 'borrarla con el inquilino de la propia puesto: aceptado (manda el alcance)',
  'la plataforma con inquilino no borra la comuna') AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(NULL, 'plataforma', :'ADMIN', format('INSERT INTO organization (legal_name, kind, comuna_cut) VALUES (%L, %L, %L)', 'Alta de la suite 391', 'empresa', '16101')) = 'aceptado',
  '391-PL-3', 'el alta con comuna (POST /admin/organizations): aceptado',
  'la plataforma no da de alta con comuna') AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(:'EMP_B', 'plataforma', :'ADMIN', format('INSERT INTO organization_cobertura (organization_id, region_codigo, comuna_cut) VALUES (%L, %L, NULL), (%L, %L, %L)', :'EMP_B', '16', :'EMP_B', '05', '05101')) = 'aceptado',
  '391-PL-4', 'declarar cobertura con el contexto puesto (PUT /organizations/mine/cobertura de #391): aceptado',
  'la plataforma no declara cobertura') AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(NULL, 'plataforma', :'ADMIN', format('INSERT INTO organization_cobertura (organization_id, region_codigo, comuna_cut) VALUES (%L, %L, NULL)', :'EMP_V', '16')) = 'aceptado',
  '391-PL-5', 'declarar la cobertura de cualquiera, sin inquilino: aceptado',
  'la plataforma sin inquilino no declara cobertura') AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(:'EMP_B', 'plataforma', :'ADMIN', format('DELETE FROM organization_cobertura WHERE organization_id = %L', :'EMP_B')) = 'aceptado',
  '391-PL-6', 'retirarla: aceptado (borra la fila de partida)',
  'la plataforma no retira cobertura') AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(:'EMP_B', 'plataforma', :'ADMIN', format('UPDATE organization_cobertura SET region_codigo = %L WHERE organization_id = %L', '16', :'EMP_B')) = '42501:',
  '391-PL-7', 'ni la plataforma la cambia en sitio por la aplicación: 42501 (una cobertura se declara o se retira)',
  'la plataforma cambió una cobertura en sitio') AS resultado;

-- ===========================================================================
-- 391-L — EL ROL DE LOGIN DEL API, SI FALLARA EL SET ROLE.
-- ===========================================================================
\echo '391-L — el rol de login del API sin SET ROLE: rechazado igual'
RESET ROLE;
SET LOCAL ROLE vt_app;
SELECT pg_temp.veredicto(pg_temp.escribe(:'EMP_B', NULL, :'IDENT', format('UPDATE organization SET comuna_cut = %L WHERE id = %L', '16103', :'EMP_B')) = '42501:organization_autoridad_de_la_plataforma',
  '391-L-1', 'vt_app cambia la comuna de la propia: 42501',
  'vt_app cambió su comuna') AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(:'EMP_B', NULL, :'IDENT', format('INSERT INTO organization_cobertura (organization_id, region_codigo, comuna_cut) VALUES (%L, %L, NULL)', :'EMP_B', '16')) = '42501:',
  '391-L-2', 'vt_app declara su cobertura: 42501',
  'vt_app declaró cobertura') AS resultado;
RESET ROLE;

-- ===========================================================================
-- 391-K — EL MANTENIMIENTO.
-- ===========================================================================
\echo '391-K — el propietario cambia la comuna; la cobertura, sólo con el alcance'
SET LOCAL ROLE vt_migrator;
SELECT pg_temp.veredicto(pg_temp.escribe(NULL, NULL, NULL, format('UPDATE organization SET comuna_cut = %L WHERE id = %L', '16103', :'EMP_B')) = 'aceptado',
  '391-K-1', 'el propietario, sin inquilino, cambia la comuna: aceptado (exento en el disparador, como en la 0113)',
  'el propietario no puede corregir una comuna') AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(:'EMP_B', NULL, NULL, format('INSERT INTO organization_cobertura (organization_id, region_codigo, comuna_cut) VALUES (%L, %L, NULL)', :'EMP_B', '16')) = '42501:',
  '391-K-2', 'el propietario con el inquilino NO declara cobertura: 42501 (FORCE RLS; la 0115 no lo exime)',
  'el propietario declaró cobertura sin el alcance: la RLS forzada dejó de alcanzarlo') AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(:'EMP_B', 'plataforma', :'ADMIN', format('INSERT INTO organization_cobertura (organization_id, region_codigo, comuna_cut) VALUES (%L, %L, NULL)', :'EMP_B', '16')) = 'aceptado',
  '391-K-3', 'el propietario con el alcance de plataforma sí: aceptado (así siembran los fixtures)',
  'el propietario con el alcance no declara cobertura') AS resultado;
RESET ROLE;

-- ===========================================================================
-- 391-G — LOS PRIVILEGIOS EFECTIVOS.
-- ===========================================================================
\echo '391-G — privilegios efectivos de vt_app_runtime y vt_app'
SELECT pg_temp.veredicto(
  (SELECT bool_and(has_table_privilege(r, 'public.organization_cobertura', 'SELECT')
               AND has_table_privilege(r, 'public.organization_cobertura', 'INSERT')
               AND has_table_privilege(r, 'public.organization_cobertura', 'DELETE')
               AND NOT has_table_privilege(r, 'public.organization_cobertura', 'UPDATE')
               AND NOT has_table_privilege(r, 'public.organization_cobertura', 'TRUNCATE')
               AND has_column_privilege(r, 'public.organization', 'comuna_cut', 'UPDATE')
               AND has_column_privilege(r, 'public.organization', 'comuna_cut', 'INSERT'))
     FROM (VALUES ('vt_app_runtime'), ('vt_app')) AS v(r)),
  '391-G-1', 'cobertura: SELECT, INSERT, DELETE y ni UPDATE ni TRUNCATE; comuna: los privilegios de la 0113 (la autoridad la pone el disparador)',
  'los privilegios efectivos no son los declarados por la 0115') AS resultado;

-- ===========================================================================
-- 391-M — MUTACIONES: cada una la detecta un caso.
-- ===========================================================================
\echo '391-M-1 — mutación: la función de la 0113 (sin la comuna en la lista)'
SAVEPOINT sin_comuna;
  CREATE OR REPLACE FUNCTION vt_organization_la_escribe_su_duena_o_la_plataforma() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $f$
  BEGIN
    IF public.vt_alcance_de_plataforma() THEN RETURN NEW; END IF;
    IF TG_OP = 'INSERT' THEN RAISE EXCEPTION 'alta' USING ERRCODE = 'insufficient_privilege'; END IF;
    IF public.vt_current_org() IS NULL OR OLD.id IS DISTINCT FROM public.vt_current_org() THEN
      RAISE EXCEPTION 'propia' USING ERRCODE = 'insufficient_privilege'; END IF;
    IF NEW.legal_name IS DISTINCT FROM OLD.legal_name OR NEW.kind IS DISTINCT FROM OLD.kind
       OR NEW.region IS DISTINCT FROM OLD.region THEN
      RAISE EXCEPTION 'autoridad' USING ERRCODE = 'insufficient_privilege'; END IF;
    RETURN NEW;
  END $f$;
  SET LOCAL ROLE vt_app_runtime;
  SELECT pg_temp.veredicto(pg_temp.escribe(:'EMP_V', NULL, :'IDENT', format('UPDATE organization SET comuna_cut = %L WHERE id = %L', '16103', :'EMP_V')) = 'aceptado',
    '391-M-1', 'la suite detecta la mutación: sin la comuna en la lista, la propia cambia su comuna',
    'sin la comuna en la lista sigue rechazado: 391-C no mide esa rama') AS resultado;
  RESET ROLE;
ROLLBACK TO SAVEPOINT sin_comuna;

\echo '391-M-2 — mutación: las políticas de escritura de la 0062 (de inquilino)'
SAVEPOINT politicas_0062;
  DROP POLICY cobertura_la_declara_la_plataforma ON organization_cobertura;
  DROP POLICY cobertura_la_retira_la_plataforma ON organization_cobertura;
  CREATE POLICY cobertura_solo_la_propia_se_escribe ON organization_cobertura
    FOR INSERT WITH CHECK (organization_id = vt_current_org());
  CREATE POLICY cobertura_solo_la_propia_se_retira ON organization_cobertura
    FOR DELETE USING (organization_id = vt_current_org());
  SET LOCAL ROLE vt_app_runtime;
  SELECT pg_temp.veredicto(pg_temp.escribe(:'EMP_V', NULL, :'IDENT', format('INSERT INTO organization_cobertura (organization_id, region_codigo, comuna_cut) VALUES (%L, %L, NULL)', :'EMP_V', '05')) = 'aceptado',
    '391-M-2', 'la suite detecta la mutación: con la política de inquilino, la propia declara su cobertura',
    'con la política de la 0062 sigue rechazado: 391-CB no mide la política') AS resultado;
  RESET ROLE;
ROLLBACK TO SAVEPOINT politicas_0062;

\echo '391-M-3 — mutación: la política de alta como «cualquier alcance declarado»'
SAVEPOINT alcance_como_interruptor;
  DROP POLICY cobertura_la_declara_la_plataforma ON organization_cobertura;
  CREATE POLICY cobertura_la_declara_la_plataforma ON organization_cobertura
    FOR INSERT WITH CHECK (COALESCE(current_setting('vt.alcance', true), '') = 'plataforma');
  SET LOCAL ROLE vt_app_runtime;
  SELECT pg_temp.veredicto(pg_temp.escribe(:'EMP_V', 'plataforma', :'IDENT', format('INSERT INTO organization_cobertura (organization_id, region_codigo, comuna_cut) VALUES (%L, %L, NULL)', :'EMP_V', '05')) = 'aceptado',
    '391-M-3', 'la suite detecta la mutación: con el GUC como interruptor, «plataforma» sin administrar declara cobertura',
    'con el GUC como interruptor sigue rechazado: 391-CB-3 no mide la identidad') AS resultado;
  RESET ROLE;
ROLLBACK TO SAVEPOINT alcance_como_interruptor;

ROLLBACK;
