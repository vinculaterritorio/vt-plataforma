-- cross-tenant.sql — Suite de aislamiento multi-tenant
-- Pruebas VT-TST-VS01-011..015 · Requisitos VT-SEC-TEN-001/004, VT-TST-SEC-TEN-001
-- Y VT-TST-SEC-TEN-002 (P0), «probar aislamiento cross-tenant en búsqueda»: aquí
-- toda lectura es una búsqueda bajo RLS, y lo que se comprueba es que la de otra
-- organización devuelve CERO filas y no un error, que es la forma en que este
-- aislamiento falla en silencio cuando falla.
-- Se ejecuta como vt_app_runtime. Cualquier fallo aquí bloquea la liberación.

-- juez: al menos 61 PASA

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
      -- El veredicto sale como FILA, no como NOTICE (#361): el NOTICE va al
      -- canal de mensajes, la puerta no lo cuenta y, si la suite se cortaba
      -- antes, nadie echaba de menos este caso. Se lee antes del ROLLBACK TO,
      -- que desharía también este set_config.
      PERFORM set_config('vt_juez.vs01_013', 'PASA  VT-TST-VS01-013 (WITH CHECK rechazó la inserción cruzada)', true);
    END;
  END
  $$;
  SELECT current_setting('vt_juez.vs01_013', true) AS resultado;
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

  WITH intento AS (
    DELETE FROM need WHERE title = 'Necesidad privada de B' RETURNING 1
  )
  SELECT CASE WHEN count(*) = 0
    THEN 'PASA  VT-TST-VS01-015b (DELETE sobre fila de B no afecta ninguna fila)'
    ELSE 'FALLA VT-TST-VS01-015b'
  END AS resultado FROM intento;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'ADR-043 — vt_app_runtime no puede ejecutar DDL ni desactivar RLS'
BEGIN;
  DO $$
  BEGIN
    BEGIN
      EXECUTE 'ALTER TABLE need DISABLE ROW LEVEL SECURITY';
      RAISE EXCEPTION 'FALLA ADR-043 — la aplicación pudo desactivar RLS';
    EXCEPTION WHEN insufficient_privilege OR wrong_object_type THEN
      PERFORM set_config('vt_juez.adr043', 'PASA  ADR-043 (la aplicación no puede desactivar RLS)', true);
    END;
  END
  $$;
  SELECT current_setting('vt_juez.adr043', true) AS resultado;
COMMIT;

-- ===========================================================================
-- #327 — UNA NECESIDAD AJENA, POR CADA ACTOR Y POR LOS DOS LADOS
--
-- 327-A0 a 327-A7 NO dependen de quién lea una necesidad ajena: son ciertos
-- sobre las 76 migraciones anteriores y siguen siéndolo con la 0092 aplicada, o
-- con cualquier otra política que sea SÓLO DE LECTURA. Medido por los dos
-- lados: los 55 veredictos de este archivo hasta 327-A7 pasan sin la 0092 y con
-- ella.
--
-- 327-R y 327-D, al final, son el otro lado —quién SÍ la lee— y necesitan la
-- 0092: decisiones I-5 e I-6 del 07-10-2026, ratificadas el 13-10-2026. El
-- detalle (los casos de región, los estados, las tablas hijas, el gobierno
-- regional) está en `db/tests/necesidad-convertida-en-su-region.sql`.
--
-- La partida (`seed-test-tenants.sql`) es la más abierta posible: Org C es una
-- empresa con una necesidad CONVERTIDA y un borrador, y otra empresa (Org D),
-- una universidad, un organismo del Estado y un operador declaran SU MISMA
-- región. Org A, la empresa de arriba, no declara ninguna. Los tres
-- alcances que el API puede declarar son: ninguno, `admisibilidad` (0081, 0083)
-- y `region` (0092; en una base sin ella es un valor que ninguna política
-- conoce).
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
  THEN 'PASA  327-A1:' || replace(o.org, ' ', '-') || ':' || coalesce(nullif(a.alcance, ''), 'sin-alcance') || ' ' || o.org || ' (' || o.que || '), alcance «' || a.alcance || '»: 0 filas'
  ELSE 'FALLA 327-A1:' || replace(o.org, ' ', '-') || ':' || coalesce(nullif(a.alcance, ''), 'sin-alcance') || ' ' || o.org || ' (' || o.que || '), alcance «' || a.alcance || '»: leyó la necesidad convertida de otra empresa' END AS resultado
  FROM (VALUES ('Org D', 'empresa de la misma región'), ('Org A', 'empresa sin región declarada')) AS o(org, que),
       (VALUES (''), ('admisibilidad'), ('region')) AS a(alcance)
 ORDER BY o.org DESC, a.alcance;

\echo '327-A2 — SIN alcance declarado nadie lee una necesidad ajena, ni convertida ni de su región (listados, exportación, búsqueda, indicadores)'
SELECT CASE WHEN pg_temp.ve(o.org, '', 'Necesidad convertida de C') = 0
  THEN 'PASA  327-A2:' || replace(o.org, ' ', '-') || ' ' || o.org || ' sin alcance: 0 filas'
  ELSE 'FALLA 327-A2:' || replace(o.org, ' ', '-') || ' ' || o.org || ' sin alcance: leyó una necesidad ajena' END AS resultado
  FROM (VALUES ('Universidad U'), ('Organismo E'), ('Operador O'), ('Org D')) AS o(org);

\echo '327-A3 — el BORRADOR no sale de la empresa: ningún otro actor lo lee, con ningún alcance'
SELECT CASE WHEN pg_temp.ve(o.org, a.alcance, 'Borrador de C') = 0
  THEN 'PASA  327-A3:' || replace(o.org, ' ', '-') || ':' || coalesce(nullif(a.alcance, ''), 'sin-alcance') || ' ' || o.org || ', alcance «' || a.alcance || '»: 0 filas'
  ELSE 'FALLA 327-A3:' || replace(o.org, ' ', '-') || ':' || coalesce(nullif(a.alcance, ''), 'sin-alcance') || ' ' || o.org || ', alcance «' || a.alcance || '»: leyó el borrador de otra organización' END AS resultado
  FROM (VALUES ('Universidad U'), ('Organismo E'), ('Operador O'), ('Org D')) AS o(org),
       (VALUES (''), ('admisibilidad'), ('region')) AS a(alcance)
 ORDER BY o.org, a.alcance;

\echo '327-A4 — NADIE ESCRIBE una necesidad ajena, la lea o no: modificarla, cambiarle el estado, apropiársela y borrarla'
-- El borrado admite DOS respuestas y no «cualquier cosa que no sea aceptado»:
-- 'cero' (la RLS deja la fila fuera; es lo que pasa hoy, el rol tiene DELETE) o
-- 'rechazado-permiso' (si un día se le retira). Un 'rechazado-23503' —la RLS
-- dejó pasar el borrado y lo frenó la clave de un desafío o de un documento—
-- es una FALLA.
SELECT CASE WHEN x.titulo = 'cero' AND x.estado = 'cero' AND x.duena = 'cero' AND x.borrado IN ('cero', 'rechazado-permiso')
  THEN 'PASA  327-A4:' || replace(x.org, ' ', '-') || ':' || coalesce(nullif(x.alcance, ''), 'sin-alcance') || ' ' || x.org || ', alcance «' || x.alcance || '»: no la modifica, no le cambia el estado, no se la apropia y no la borra'
  ELSE 'FALLA 327-A4:' || replace(x.org, ' ', '-') || ':' || coalesce(nullif(x.alcance, ''), 'sin-alcance') || ' ' || x.org || ', alcance «' || x.alcance || '»: título=' || x.titulo || ' estado=' || x.estado
       || ' dueña=' || x.duena || ' borrado=' || x.borrado END AS resultado
  FROM (SELECT o.org, a.alcance,
               pg_temp.intento(o.org, a.alcance, $q$UPDATE need SET title = 'secuestrada' WHERE title = 'Necesidad convertida de C'$q$) AS titulo,
               pg_temp.intento(o.org, a.alcance, $q$UPDATE need SET status = 'draft' WHERE title = 'Necesidad convertida de C'$q$) AS estado,
               pg_temp.intento(o.org, a.alcance, $q$UPDATE need SET organization_id = vt_current_org() WHERE title = 'Necesidad convertida de C'$q$) AS duena,
               pg_temp.intento(o.org, a.alcance, $q$DELETE FROM need WHERE title = 'Necesidad convertida de C'$q$) AS borrado
          FROM (VALUES ('Universidad U'), ('Organismo E'), ('Operador O'), ('Org D')) AS o(org),
               (VALUES (''), ('admisibilidad'), ('region')) AS a(alcance)) x
 ORDER BY x.org, x.alcance;

\echo '327-A5 — y nadie crea una necesidad a nombre de otra organización'
SELECT CASE pg_temp.intento(o.org, a.alcance, $q$INSERT INTO need (organization_id, created_by, title) VALUES ((SELECT id FROM organization WHERE legal_name = 'Org C'), (SELECT id FROM vt_identity ORDER BY id LIMIT 1), 'Inyectada')$q$)
  WHEN 'rechazado-rls' THEN 'PASA  327-A5:' || replace(o.org, ' ', '-') || ':' || coalesce(nullif(a.alcance, ''), 'sin-alcance') || ' ' || o.org || ', alcance «' || a.alcance || '»: lo rechaza la RLS'
  ELSE 'FALLA 327-A5:' || replace(o.org, ' ', '-') || ':' || coalesce(nullif(a.alcance, ''), 'sin-alcance') || ' ' || o.org || ', alcance «' || a.alcance || '»: creó (o falló por otra causa) una necesidad en Org C' END AS resultado
  FROM (VALUES ('Universidad U'), ('Organismo E'), ('Operador O'), ('Org D')) AS o(org),
       (VALUES (''), ('admisibilidad'), ('region')) AS a(alcance)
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

\echo '327-A7 — la única política de need que no es de sólo lectura es la del inquilino (0003)'
SELECT CASE WHEN count(*) FILTER (WHERE polcmd <> 'r') = 1
             AND count(*) FILTER (WHERE polcmd <> 'r' AND polname = 'need_tenant_isolation') = 1
             AND count(*) FILTER (WHERE polcmd = 'r' AND polwithcheck IS NOT NULL) = 0
             AND count(*) FILTER (WHERE NOT polpermissive) = 0
  THEN 'PASA  327-A7 (' || count(*) || ' políticas en need: una de escritura, la del inquilino; el resto, sólo lectura)'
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

\echo '327-D — DECISIONES QUE FALTAN, cerradas por defecto: ni el organismo del Estado (su política no está instalada) ni el operador leen ninguna'
SELECT CASE WHEN pg_temp.ajenas(o.org, 'region') = 0
  THEN 'PASA  327-D' || o.n || ' ' || o.org || ' (' || o.que || '): 0 necesidades ajenas'
  ELSE 'FALLA 327-D' || o.n || ' ' || o.org || ' (' || o.que || '): leyó necesidades ajenas; si la decisión se tomó, este veredicto se cambia a conciencia' END AS resultado
  FROM (VALUES (1, 'Organismo E', 'gobierno regional'), (2, 'Operador O', 'Secretaría Técnica')) AS o(n, org, que)
 ORDER BY o.n;

RESET ROLE;
