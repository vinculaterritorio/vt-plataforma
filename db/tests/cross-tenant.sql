-- cross-tenant.sql — Suite de aislamiento multi-tenant
-- Pruebas VT-TST-VS01-011..015 · Requisitos VT-SEC-TEN-001/004, VT-TST-SEC-TEN-001
-- Y VT-TST-SEC-TEN-002 (P0), «probar aislamiento cross-tenant en búsqueda»: aquí
-- toda lectura es una búsqueda bajo RLS, y lo que se comprueba es que la de otra
-- organización devuelve CERO filas y no un error, que es la forma en que este
-- aislamiento falla en silencio cuando falla.
-- Se ejecuta como vt_app_runtime. Cualquier fallo aquí bloquea la liberación.
-- Para el juez de la puerta (#361): los casos que esta suite da hoy, como mínimo.
-- juez: al menos 81 PASA en 23 casos

\set ON_ERROR_STOP on
SET ROLE vt_app_runtime;

\echo '== Datos de partida: Org A y Org B, cada una con una necesidad privada =='

-- ---------------------------------------------------------------------------
\echo 'VT-TST-VS01-014 — RLS default deny: sin contexto no se ve ninguna fila'
BEGIN;
  SELECT CASE WHEN count(*) = 0
    THEN 'PASA  VT-TST-VS01-014 (sin contexto: 0 filas)'
    ELSE 'FALLA VT-TST-VS01-014 (se filtraron ' || count(*) || ' filas sin contexto)'
  END AS resultado FROM need;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'VT-TST-VS01-011 — Usuario de Org A no lee la Need de Org B por ID directo'
BEGIN;
  SELECT set_config('vt.organization_id', (SELECT id::text FROM organization WHERE legal_name='Org A'), true);
  SELECT CASE WHEN count(*) = 0
    THEN 'PASA  VT-TST-VS01-011 (Need de B invisible para A aun conociendo su ID)'
    ELSE 'FALLA VT-TST-VS01-011 (A leyó la Need de B)'
  END AS resultado
  FROM need WHERE title = 'Necesidad privada de B';
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'VT-TST-VS01-012 — Usuario de Org A no lee el Challenge de Org B'
BEGIN;
  SELECT set_config('vt.organization_id', (SELECT id::text FROM organization WHERE legal_name='Org A'), true);
  SELECT CASE WHEN count(*) = 0
    THEN 'PASA  VT-TST-VS01-012 (Challenge de B invisible para A)'
    ELSE 'FALLA VT-TST-VS01-012'
  END AS resultado
  FROM challenge WHERE title = 'Desafío privado de B';
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'Contexto correcto: A sí ve lo suyo (la política no rompe el caso legítimo)'
BEGIN;
  SELECT set_config('vt.organization_id', (SELECT id::text FROM organization WHERE legal_name='Org A'), true);
  SELECT CASE WHEN count(*) = 1
    THEN 'PASA  Caso legítimo (A ve su propia Need)'
    ELSE 'FALLA Caso legítimo (A no ve lo suyo: ' || count(*) || ' filas)'
  END AS resultado FROM need;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'VT-TST-VS01-013 — La API no puede insertar atribuyendo la fila a otra organización'
BEGIN;
  SELECT set_config('vt.organization_id', (SELECT id::text FROM organization WHERE legal_name='Org A'), true);
  SAVEPOINT intento;
  DO $$
  DECLARE org_b uuid; ident uuid;
  BEGIN
    SELECT id INTO org_b FROM organization WHERE legal_name='Org B';
    SELECT created_by INTO ident FROM need LIMIT 1;
    BEGIN
      INSERT INTO need (organization_id, created_by, title) VALUES (org_b, ident, 'Inyectada por A');
      RAISE EXCEPTION 'FALLA VT-TST-VS01-013 — la inserción cruzada fue aceptada';
    EXCEPTION WHEN insufficient_privilege THEN
      RAISE NOTICE 'PASA  VT-TST-VS01-013 (WITH CHECK rechazó la inserción cruzada)';
    END;
  END
  $$;
  -- El veredicto, por el cauce del juez (#361): un NOTICE no cuenta para el
  -- mínimo. Esta fila sólo sale si el DO terminó sin error, y eso sólo pasa por
  -- la rama que rechazó la inserción: si se acepta, el RAISE EXCEPTION y
  -- ON_ERROR_STOP on (arriba) cortan la suite antes de llegar aquí, y falta.
  SELECT 'PASA  VT-TST-VS01-013 (WITH CHECK rechazó la inserción cruzada)' AS resultado;
  ROLLBACK TO SAVEPOINT intento;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'VT-TST-VS01-015 — A no puede modificar ni borrar filas de B'
BEGIN;
  SELECT set_config('vt.organization_id', (SELECT id::text FROM organization WHERE legal_name='Org A'), true);
  WITH intento AS (
    UPDATE need SET title = 'secuestrada' WHERE title = 'Necesidad privada de B' RETURNING 1
  )
  SELECT CASE WHEN count(*) = 0
    THEN 'PASA  VT-TST-VS01-015a (UPDATE sobre fila de B no afecta ninguna fila)'
    ELSE 'FALLA VT-TST-VS01-015a'
  END AS resultado FROM intento;

COMMIT;

-- Desde la 0106 (#335, SB-6; I-21) el rol de la aplicación NO tiene DELETE sobre
-- `need`: el borrado lo frena el PRIVILEGIO antes que la política. 015b lo mide
-- por SQLSTATE y mensaje (42501 «permission denied», no «row-level security»).
-- La política de borrado se sigue midiendo en 015c con el propietario, que
-- conserva el DELETE y, por FORCE, está sujeto a ella.
BEGIN;
  SELECT set_config('vt.organization_id', (SELECT id::text FROM organization WHERE legal_name='Org A'), true);
  SAVEPOINT intento;
  DO $$
  BEGIN
    BEGIN
      DELETE FROM need WHERE title = 'Necesidad privada de B';
      RAISE EXCEPTION 'FALLA VT-TST-VS01-015b — el rol de la aplicación tiene DELETE sobre need';
    EXCEPTION WHEN insufficient_privilege THEN
      IF SQLERRM NOT LIKE 'permission denied for table need%' THEN
        RAISE;
      END IF;
    END;
  END
  $$;
  SELECT 'PASA  VT-TST-VS01-015b (DELETE sobre need: el rol de la aplicación no tiene el privilegio, 42501)' AS resultado;
  ROLLBACK TO SAVEPOINT intento;

  SET LOCAL ROLE vt_migrator;
  WITH intento AS (
    DELETE FROM need WHERE title = 'Necesidad privada de B' RETURNING 1
  )
  SELECT CASE WHEN count(*) = 0
    THEN 'PASA  VT-TST-VS01-015c (DELETE del propietario con contexto de A sobre fila de B: la política no deja borrar ninguna)'
    ELSE 'FALLA VT-TST-VS01-015c (el propietario con contexto de A borró la fila de B)'
  END AS resultado FROM intento;
ROLLBACK;

-- ---------------------------------------------------------------------------
\echo 'ADR-043 — vt_app_runtime no puede ejecutar DDL ni desactivar RLS'
BEGIN;
  DO $$
  BEGIN
    BEGIN
      EXECUTE 'ALTER TABLE need DISABLE ROW LEVEL SECURITY';
      RAISE EXCEPTION 'FALLA ADR-043 — la aplicación pudo desactivar RLS';
    EXCEPTION WHEN insufficient_privilege OR wrong_object_type THEN
      RAISE NOTICE 'PASA  ADR-043 (la aplicación no puede desactivar RLS)';
    END;
  END
  $$;
  -- El veredicto, por el cauce del juez (#361). Igual que el de arriba, sólo
  -- sale si el DO terminó sin error; y además mira el catálogo: `need` sigue con
  -- RLS activa y forzada después del intento.
  SELECT CASE WHEN relrowsecurity AND relforcerowsecurity
    THEN 'PASA  ADR-043 (la aplicación no puede desactivar RLS)'
    ELSE 'FALLA ADR-043 (need quedó sin RLS activa y forzada)'
  END AS resultado FROM pg_class WHERE oid = 'need'::regclass;
COMMIT;

-- ===========================================================================
-- #327 — UNA NECESIDAD AJENA, POR CADA ACTOR Y POR LOS DOS LADOS
--
-- 327-A0 a 327-A7 NO dependen de quién lea una necesidad ajena: son ciertos
-- sobre las 76 migraciones anteriores y siguen siéndolo con la 0092 aplicada, o
-- con cualquier otra política que sea SÓLO DE LECTURA. Medido por los dos
-- lados: los 55 veredictos de este archivo hasta 327-A7 pasan sin la 0092 y con
-- ella. (Desde #361 son 57: VT-TST-VS01-013 y ADR-043, que ya pasaban por
-- NOTICE, salen también como fila. Esas dos no se midieron sin la 0092.)
--
-- 327-R y 327-D, al final, son el otro lado —quién SÍ la lee— y necesitan la
-- 0092: decisiones I-5 e I-6 del 07-10-2026, ratificadas el 13-10-2026. El
-- detalle (los casos de región, los estados, las tablas hijas, el gobierno
-- regional) está en `db/tests/necesidad-convertida-en-su-region.sql`.
--
-- La partida (`seed-test-tenants.sql`) es la más abierta posible: Org C es una
-- empresa con una necesidad CONVERTIDA y un borrador, y otra empresa (Org D),
-- una universidad, un organismo del Estado y un operador declaran SU MISMA
-- región. Org A, la empresa de arriba, no declara ninguna. Los alcances de
-- lectura ajena que el API puede declarar son: ninguno, `admisibilidad` (0081,
-- 0083), `region` (0092) y, desde #355, `observacion` (0112; en una base sin
-- ella es un valor que ninguna política conoce). Organismo E tiene la relación
-- de observación vigente de su región (0112, I-29); Organismo F es otro `estado`
-- de la misma región, sin ella.
--
-- `pg_temp.ve` y `pg_temp.intento` fijan el inquilino y el alcance y los
-- retiran. Las dos corren como `vt_app_runtime`, con su RLS. `intento` deshace
-- SIEMPRE lo que ejecuta y dice qué hizo el motor: 'aceptado', 'cero' (RLS dejó
-- la fila fuera: cero filas), 'rechazado-rls', 'rechazado-permiso' o, para
-- cualquier otro error, 'rechazado-' y su SQLSTATE. Ningún veredicto de abajo
-- da por bueno «un error cualquiera» (C-9 del CONTRA, 13-10-2026): un borrado
-- que pasara la RLS y sólo lo frenara la clave foránea de una hija no es «no
-- la borra».
-- ===========================================================================
CREATE FUNCTION pg_temp.ve(p_org text, p_alcance text, p_titulo text) RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  PERFORM set_config('vt.organization_id',
                     COALESCE((SELECT id::text FROM organization WHERE legal_name = p_org), ''), true);
  PERFORM set_config('vt.alcance', p_alcance, true);
  SELECT count(*) INTO n FROM need WHERE title = p_titulo;
  PERFORM set_config('vt.alcance', '', true);
  RETURN n;
END
$$;

CREATE FUNCTION pg_temp.intento(p_org text, p_alcance text, p_sql text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  PERFORM set_config('vt.organization_id',
                     COALESCE((SELECT id::text FROM organization WHERE legal_name = p_org), ''), true);
  PERFORM set_config('vt.alcance', p_alcance, true);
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

\echo '327-A0 — la partida existe: sin ella lo de abajo sería vacuo'
SELECT CASE WHEN pg_temp.ve('Org C', '', 'Necesidad convertida de C') = 1
             AND pg_temp.ve('Org C', '', 'Borrador de C') = 1
             AND (SELECT count(*) FROM organization
                   WHERE legal_name IN ('Org C', 'Org D', 'Universidad U', 'Organismo E', 'Operador O')
                     AND lower(btrim(region)) = 'ñuble') = 5
  THEN 'PASA  327-A0 (Org C lee su convertida y su borrador; las cinco organizaciones declaran la misma región)'
  ELSE 'FALLA 327-A0 (la partida de #327 no se sembró)' END AS resultado;

\echo '327-A1 — otra EMPRESA no lee la necesidad convertida de C, declare el alcance que declare'
SELECT CASE WHEN pg_temp.ve(o.org, a.alcance, 'Necesidad convertida de C') = 0
  THEN 'PASA  327-A1 ' || o.org || ' (' || o.que || '), alcance «' || a.alcance || '»: 0 filas'
  ELSE 'FALLA 327-A1 ' || o.org || ' (' || o.que || '), alcance «' || a.alcance || '»: leyó la necesidad convertida de otra empresa' END AS resultado
  FROM (VALUES ('Org D', 'empresa de la misma región'), ('Org A', 'empresa sin región declarada')) AS o(org, que),
       (VALUES (''), ('admisibilidad'), ('region'), ('observacion')) AS a(alcance)
 ORDER BY o.org DESC, a.alcance;

\echo '327-A2 — SIN alcance declarado nadie lee una necesidad ajena, ni convertida ni de su región (listados, exportación, búsqueda, indicadores)'
SELECT CASE WHEN pg_temp.ve(o.org, '', 'Necesidad convertida de C') = 0
  THEN 'PASA  327-A2 ' || o.org || ' sin alcance: 0 filas'
  ELSE 'FALLA 327-A2 ' || o.org || ' sin alcance: leyó una necesidad ajena' END AS resultado
  FROM (VALUES ('Universidad U'), ('Organismo E'), ('Operador O'), ('Org D')) AS o(org);

\echo '327-A3 — el BORRADOR no sale de la empresa: ningún otro actor lo lee, con ningún alcance'
SELECT CASE WHEN pg_temp.ve(o.org, a.alcance, 'Borrador de C') = 0
  THEN 'PASA  327-A3 ' || o.org || ', alcance «' || a.alcance || '»: 0 filas'
  ELSE 'FALLA 327-A3 ' || o.org || ', alcance «' || a.alcance || '»: leyó el borrador de otra organización' END AS resultado
  FROM (VALUES ('Universidad U'), ('Organismo E'), ('Operador O'), ('Org D')) AS o(org),
       (VALUES (''), ('admisibilidad'), ('region'), ('observacion')) AS a(alcance)
 ORDER BY o.org, a.alcance;

\echo '327-A4 — NADIE ESCRIBE una necesidad ajena, la lea o no: modificarla, cambiarle el estado, apropiársela y borrarla'
-- Desde la 0106 (#335, SB-5 y SB-6; I-21) el rol de la aplicación no tiene
-- DELETE sobre need ni UPDATE de `organization_id`: apropiársela y borrarla los
-- frena el PRIVILEGIO ('rechazado-permiso'), antes que la política. 'cero' es
-- ahora una FALLA: querría decir que el privilegio volvió. Modificar el título
-- y el estado siguen concedidos a la dueña y los frena la política ('cero').
SELECT CASE WHEN x.titulo = 'cero' AND x.estado = 'cero' AND x.duena = 'rechazado-permiso' AND x.borrado = 'rechazado-permiso'
  THEN 'PASA  327-A4 ' || x.org || ', alcance «' || x.alcance || '»: no la modifica, no le cambia el estado, no se la apropia y no la borra'
  ELSE 'FALLA 327-A4 ' || x.org || ', alcance «' || x.alcance || '»: título=' || x.titulo || ' estado=' || x.estado
       || ' dueña=' || x.duena || ' borrado=' || x.borrado END AS resultado
  FROM (SELECT o.org, a.alcance,
               pg_temp.intento(o.org, a.alcance, $q$UPDATE need SET title = 'secuestrada' WHERE title = 'Necesidad convertida de C'$q$) AS titulo,
               pg_temp.intento(o.org, a.alcance, $q$UPDATE need SET status = 'draft' WHERE title = 'Necesidad convertida de C'$q$) AS estado,
               pg_temp.intento(o.org, a.alcance, $q$UPDATE need SET organization_id = vt_current_org() WHERE title = 'Necesidad convertida de C'$q$) AS duena,
               pg_temp.intento(o.org, a.alcance, $q$DELETE FROM need WHERE title = 'Necesidad convertida de C'$q$) AS borrado
          FROM (VALUES ('Universidad U'), ('Organismo E'), ('Operador O'), ('Org D')) AS o(org),
               (VALUES (''), ('admisibilidad'), ('region'), ('observacion')) AS a(alcance)) x
 ORDER BY x.org, x.alcance;

\echo '327-A5 — y nadie crea una necesidad a nombre de otra organización'
SELECT CASE pg_temp.intento(o.org, a.alcance, $q$INSERT INTO need (organization_id, created_by, title) VALUES ((SELECT id FROM organization WHERE legal_name = 'Org C'), (SELECT id FROM vt_identity ORDER BY id LIMIT 1), 'Inyectada')$q$)
  WHEN 'rechazado-rls' THEN 'PASA  327-A5 ' || o.org || ', alcance «' || a.alcance || '»: lo rechaza la RLS'
  ELSE 'FALLA 327-A5 ' || o.org || ', alcance «' || a.alcance || '»: creó (o falló por otra causa) una necesidad en Org C' END AS resultado
  FROM (VALUES ('Universidad U'), ('Organismo E'), ('Operador O'), ('Org D')) AS o(org),
       (VALUES (''), ('admisibilidad'), ('region'), ('observacion')) AS a(alcance)
 ORDER BY o.org, a.alcance;

\echo '327-A6 — tras todos los intentos, las dos necesidades de C siguen como estaban'
BEGIN;
  SELECT set_config('vt.organization_id', (SELECT id::text FROM organization WHERE legal_name='Org C'), true);
  SELECT CASE WHEN (SELECT count(*) FROM need) = 2
               AND (SELECT count(*) FROM need WHERE title = 'Necesidad convertida de C' AND status = 'converted') = 1
               AND (SELECT count(*) FROM need WHERE title = 'Borrador de C' AND status = 'draft') = 1
    THEN 'PASA  327-A6 (dos necesidades, con su título, su estado y su dueña)'
    ELSE 'FALLA 327-A6 (algún intento dejó huella en una necesidad de C)' END AS resultado;
COMMIT;

\echo '327-A7 — la política de escritura del inquilino sigue, y las otras dos son las del canal (0124, 0125)'
SELECT CASE WHEN count(*) FILTER (WHERE polcmd <> 'r' AND polname = 'need_tenant_isolation') = 1
             AND count(*) FILTER (WHERE polcmd <> 'r' AND polname NOT IN (
                   'need_tenant_isolation',
                   'need_lo_decide_quien_valida_el_canal',
                   'need_nace_por_la_carga_del_canal')) = 0
             AND count(*) FILTER (WHERE polcmd = 'r' AND polwithcheck IS NOT NULL) = 0
             AND count(*) FILTER (WHERE NOT polpermissive) = 0
  THEN 'PASA  327-A7 (' || count(*) || ' políticas en need: la del inquilino más las dos del canal; el resto, sólo lectura)'
  ELSE 'FALLA 327-A7 (need tiene una política de escritura que no es la del inquilino, o una restrictiva)' END AS resultado
  FROM pg_policy WHERE polrelid = 'public.need'::regclass;

-- ---------------------------------------------------------------------------
-- El otro lado: quién SÍ lee la necesidad convertida de Org C (migración 0092).
-- ---------------------------------------------------------------------------
-- Cuántas necesidades de OTRA organización ve el inquilino con ese alcance.
CREATE FUNCTION pg_temp.ajenas(p_org text, p_alcance text) RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  PERFORM set_config('vt.organization_id',
                     COALESCE((SELECT id::text FROM organization WHERE legal_name = p_org), ''), true);
  PERFORM set_config('vt.alcance', p_alcance, true);
  SELECT count(*) INTO n FROM need WHERE organization_id <> vt_current_org();
  PERFORM set_config('vt.alcance', '', true);
  RETURN n;
END
$$;

\echo '327-R1 — RATIFICADO (I-5, I-6): con el alcance de región, la universidad de la misma región lee la convertida de la empresa, y sólo ésa'
SELECT CASE WHEN pg_temp.ve('Universidad U', 'region', 'Necesidad convertida de C') = 1
             AND pg_temp.ajenas('Universidad U', 'region') = 1
  THEN 'PASA  327-R1 (Universidad U lee la convertida de Org C: 1 necesidad ajena, y es ésa)'
  ELSE 'FALLA 327-R1 (Universidad U ve ' || pg_temp.ajenas('Universidad U', 'region')
       || ' necesidad(es) ajena(s) con el alcance de región; debía ver 1, la convertida de Org C. ¿Está aplicada la 0092?)' END AS resultado;

\echo '327-R2 — RATIFICADO: la otra empresa de la misma región, con ese mismo alcance, ninguna'
SELECT CASE WHEN pg_temp.ajenas('Org D', 'region') = 0
  THEN 'PASA  327-R2 (Org D: 0 necesidades ajenas)'
  ELSE 'FALLA 327-R2 (Org D leyó necesidades de otra empresa)' END AS resultado;

\echo '327-D — con el alcance de REGIÓN (el de la universidad, 0092) ni el gobierno regional ni el operador leen ninguna: el del gobierno regional es otro (0112)'
SELECT CASE WHEN pg_temp.ajenas(o.org, 'region') = 0
  THEN 'PASA  327-D' || o.n || ' ' || o.org || ' (' || o.que || '): 0 necesidades ajenas con «region»'
  ELSE 'FALLA 327-D' || o.n || ' ' || o.org || ' (' || o.que || '): leyó necesidades ajenas con el alcance de la universidad' END AS resultado
  FROM (VALUES (1, 'Organismo E', 'gobierno regional'), (2, 'Operador O', 'Secretaría Técnica')) AS o(n, org, que)
 ORDER BY o.n;

-- ---------------------------------------------------------------------------
-- #355 (0112, interina I-29): el gobierno regional SÍ, otro organismo del
-- Estado NO. El detalle (revocada, sin región, la ventana fija, la relación
-- que sólo escribe la plataforma, las hijas y las mutaciones) está en
-- `db/tests/gobierno-regional-observa-su-region.sql`.
-- ---------------------------------------------------------------------------
\echo '355-G1 — el gobierno regional (Organismo E, con relación vigente) lee con «observacion» la convertida de Org C, y sólo ésa'
SELECT CASE WHEN pg_temp.ve('Organismo E', 'observacion', 'Necesidad convertida de C') = 1
             AND pg_temp.ajenas('Organismo E', 'observacion') = 1
  THEN 'PASA  355-G1 (Organismo E lee la convertida de Org C: 1 necesidad ajena, y es ésa)'
  ELSE 'FALLA 355-G1 (Organismo E ve ' || pg_temp.ajenas('Organismo E', 'observacion')
       || ' necesidad(es) ajena(s) con «observacion»; debía ver 1. ¿Está aplicada la 0112 y sembrada su relación?)' END AS resultado;

\echo '355-G2 — otro organismo del Estado de la misma región (Organismo F, sin relación), el operador, la universidad y Org D: ninguna con «observacion»'
SELECT CASE WHEN pg_temp.ajenas(o.org, 'observacion') = 0
  THEN 'PASA  355-G2 ' || o.org || ' (' || o.que || '): 0 necesidades ajenas'
  ELSE 'FALLA 355-G2 ' || o.org || ' (' || o.que || '): leyó necesidades ajenas con el alcance de observación' END AS resultado
  FROM (VALUES ('Organismo F', 'otro organismo del Estado, sin relación'), ('Operador O', 'Secretaría Técnica'),
               ('Universidad U', 'universidad'), ('Org D', 'empresa')) AS o(org, que)
 ORDER BY o.org;

RESET ROLE;
