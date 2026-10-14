-- m02-quien-edito-por-ultima-vez.sql — #344 punto 2: el relleno de la migración
-- 0091 (`capability.last_edited_by`) y su verificación contra la bitácora.
--
-- POR QUÉ EXISTE (H-8 del CONTRA, 13-10-2026). La 0091 rellena la columna de las
-- capacidades que ya existían leyendo `audit_event`. La puerta la aplica sobre
-- una base VACÍA: el relleno corre sobre cero filas y sale en verde sin haber
-- decidido nada. La rama que importa —«quien firmó la última edición en la
-- bitácora»— no la ejercía ninguna prueba.
--
-- CÓMO SE PRUEBA UNA MIGRACIÓN YA APLICADA. Esta suite entra por la entrada
-- estándar y no puede leer el archivo de la migración. Lleva COPIADAS, tal
-- cual, sus dos piezas —el relleno y la verificación, entre las marcas
-- `>>> 0091:…` y `<<< 0091:…`— y las ejecuta sobre filas plantadas, que nacen
-- con `last_edited_by` NULL como las anteriores a la 0091. Que la copia sea
-- idéntica byte a byte lo comprueba
-- `scripts/pruebas/relleno-0091-es-el-de-la-migracion.test.mjs`: si alguien
-- cambia una y no la otra, esa prueba se pone roja.
--
-- Se ejecutan EN LAS CONDICIONES DE LA MIGRACIÓN: como `vt_migrator` —dueño de
-- las tablas, sin superusuario ni BYPASSRLS—, con `row_security = off` y dentro
-- de una ventana sin FORCE sobre `capability` y `audit_event`. Y antes, sin la
-- ventana, para medir los dos fallos que la ventana y el cable existen para
-- impedir (LEARN-061, #339).
--
-- Corre sobre la base de módulos (seed-dev): organizaciones …001 UnACh y …005
-- UBB; identidades …031 (A), …032 (B) y …033 (C). Las once capacidades se
-- plantan aquí, con ids 34400000-…, y todo se deshace al final (ROLLBACK).
--
--   01 con autora A, sin ediciones ............................ → A
--   02 con autora A, una edición de B ......................... → B
--   03 con autora A, dos ediciones: B y, escrita DESPUÉS pero
--      con hora ANTERIOR, C ................................... → C
--   04 sin autora ni ediciones ................................ → NULL
--   05 sin autora, una edición de B ........................... → B
--   06 con autora A, y un evento en la bitácora de OTRA
--      organización ........................................... → A (se ignora)
--   07 con autora A, y un evento de OTRO tipo ................. → A (se ignora)
--   08 con autora A, y una edición SIN actor .................. → A (se ignora)
--   09 de otra universidad, autora C, validada por A .......... → C, sello intacto
--   10 con el valor YA escrito (C) y la bitácora de acuerdo ... → C (no se toca)
--   11 con el valor YA escrito (A) y una edición posterior de B:
--      lo que deja un API viejo que edita tras la migración .... → A (no se pisa),
--                                                    y la verificación la NOMBRA
--
-- Cada intento va por `pg_temp.intenta`, que devuelve «aceptada:<filas>» o
-- «rechazada:<sqlstate>:<mensaje>»: el veredicto comprueba QUIÉN rechazó y qué
-- dijo, no sólo que algo falló.
--
-- MUTACIONES MEDIDAS el 13-10-2026 (sobre un clon, con el juez):
--   · las dos piezas de la 0091 tal como se entregaron en `ac64a09` (orden por
--     `occurred_at`; recuento que sólo miraba «no quedó nulo») → 4 FALLA
--     (344-07, 344-16, 344-18 y 344-20).
--
-- Veredictos esperados: 22 PASA, 0 FALLA. Cada veredicto sale de una consulta
-- que siempre devuelve una fila: si alguno faltara, la cuenta baja de 22.
-- Para el juez de la puerta (#361): los casos que esta suite da hoy, como mínimo.
-- juez: al menos 22 PASA

\set ON_ERROR_STOP on

-- ------------------------------------------------------------------ apoyo
CREATE FUNCTION pg_temp.intenta(p_sql text) RETURNS text
LANGUAGE plpgsql AS $f$
DECLARE
  v_estado  text;
  v_mensaje text;
  n         bigint;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN 'aceptada:' || n;
EXCEPTION WHEN OTHERS THEN
  GET STACKED DIAGNOSTICS v_estado = RETURNED_SQLSTATE, v_mensaje = MESSAGE_TEXT;
  RETURN 'rechazada:' || v_estado || ':' || v_mensaje;
END
$f$;

-- ------------------------------------------- las dos piezas de la 0091
-- COPIA de `db/migrations/0091_quien_edito_por_ultima_vez_una_capacidad.sql`.
-- No se edita aquí: se copia de allí, marcas incluidas.
CREATE TEMP TABLE pieza_0091 (nombre text PRIMARY KEY, sql text NOT NULL);
GRANT SELECT ON pieza_0091 TO PUBLIC;

INSERT INTO pieza_0091 VALUES ('relleno', $pieza$
-- >>> 0091:relleno
UPDATE capability c
   SET last_edited_by = r.quien
  FROM (
        SELECT k.id, COALESCE(u.actor_identity, k.created_by) AS quien
          FROM capability k
          LEFT JOIN (
                SELECT DISTINCT ON (e.organization_id, e.subject_id)
                       e.organization_id, e.subject_id, e.actor_identity
                  FROM audit_event e
                 WHERE e.subject_type = 'capability'
                   AND e.event_type = 'CapabilityUpdated'
                   AND e.actor_identity IS NOT NULL
                 ORDER BY e.organization_id, e.subject_id, e.id DESC
               ) u ON u.organization_id = k.organization_id
                  AND u.subject_id = k.id
         WHERE k.last_edited_by IS NULL
       ) r
 WHERE r.id = c.id
   AND r.quien IS NOT NULL;
-- <<< 0091:relleno
$pieza$);

INSERT INTO pieza_0091 VALUES ('verificacion', $pieza$
-- >>> 0091:verificacion
DO $verificacion$
DECLARE
  cuantas   bigint;
  muestra   text;
  huerfanas text;
BEGIN
  WITH ultima AS (
         SELECT e.organization_id, e.subject_id, max(e.id) AS evento
           FROM audit_event e
          WHERE e.subject_type = 'capability'
            AND e.event_type = 'CapabilityUpdated'
            AND e.actor_identity IS NOT NULL
          GROUP BY e.organization_id, e.subject_id
       ),
       malas AS (
         SELECT c.id
           FROM capability c
           LEFT JOIN ultima u ON u.organization_id = c.organization_id
                             AND u.subject_id = c.id
           LEFT JOIN audit_event e ON e.id = u.evento
          WHERE c.last_edited_by IS DISTINCT FROM COALESCE(e.actor_identity, c.created_by)
       )
  SELECT (SELECT count(*) FROM malas),
         (SELECT string_agg(m.id::text, ', ' ORDER BY m.id)
            FROM (SELECT id FROM malas ORDER BY id LIMIT 20) m)
    INTO cuantas, muestra;
  IF cuantas > 0 THEN
    RAISE EXCEPTION '0091: % capacidad(es) con un last_edited_by que no es quien firmó su última edición en la bitácora ni, a falta de ediciones, quien la registró (hasta 20): %',
      cuantas, muestra;
  END IF;

  SELECT string_agg(c.id::text, ', ' ORDER BY c.id) INTO huerfanas
    FROM capability c
   WHERE c.last_edited_by IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM vt_identity i WHERE i.id = c.last_edited_by);
  IF huerfanas IS NOT NULL THEN
    RAISE EXCEPTION '0091: hay capacidades cuyo last_edited_by no es una identidad que exista: %', huerfanas;
  END IF;
END
$verificacion$;
-- <<< 0091:verificacion
$pieza$);

-- ---------------------------------------------------------------------------
\echo '== (1) Postura: la columna como la describe la 0091, y las dos tablas forzadas =='
SELECT CASE WHEN count(*) = 1
  THEN 'PASA  344-01 (capability.last_edited_by es uuid, nulable, sin DEFAULT y con una clave a vt_identity)'
  ELSE 'FALLA 344-01 (la columna no está como la describe la 0091)'
END AS resultado
FROM pg_attribute a
WHERE a.attrelid = 'public.capability'::regclass
  AND a.attname = 'last_edited_by'
  AND NOT a.attisdropped
  AND a.atttypid = 'uuid'::regtype
  AND NOT a.attnotnull
  AND NOT a.atthasdef
  AND (SELECT count(*) FROM pg_constraint k
        WHERE k.conrelid = a.attrelid AND k.contype = 'f'
          AND k.confrelid = 'public.vt_identity'::regclass
          AND k.conkey = ARRAY[a.attnum]) = 1;

BEGIN;

-- ------------------------------------- las filas «anteriores a la 0091»
-- Como superusuario: es la forma de escribir con la RLS forzada sin inquilino.
INSERT INTO capability (id, organization_id, subject_type, title, created_by) VALUES
  ('34400000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'organizacion', '01 sin ediciones',            '00000000-0000-4000-8000-000000000031'),
  ('34400000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', 'organizacion', '02 una edición',              '00000000-0000-4000-8000-000000000031'),
  ('34400000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001', 'organizacion', '03 dos ediciones',            '00000000-0000-4000-8000-000000000031'),
  ('34400000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000001', 'organizacion', '04 sin autora ni ediciones',  NULL),
  ('34400000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000001', 'organizacion', '05 sin autora, editada',      NULL),
  ('34400000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000001', 'organizacion', '06 evento en otra bitácora',  '00000000-0000-4000-8000-000000000031'),
  ('34400000-0000-4000-8000-000000000007', '00000000-0000-4000-8000-000000000001', 'organizacion', '07 evento de otro tipo',      '00000000-0000-4000-8000-000000000031'),
  ('34400000-0000-4000-8000-000000000008', '00000000-0000-4000-8000-000000000001', 'organizacion', '08 edición sin actor',        '00000000-0000-4000-8000-000000000031');
INSERT INTO capability (id, organization_id, subject_type, title, created_by, validation_status, validated_by, validated_at) VALUES
  ('34400000-0000-4000-8000-000000000009', '00000000-0000-4000-8000-000000000005', 'organizacion', '09 validada por otra',        '00000000-0000-4000-8000-000000000033',
   'validada', '00000000-0000-4000-8000-000000000031', now() - interval '3 days');
INSERT INTO capability (id, organization_id, subject_type, title, created_by, last_edited_by) VALUES
  ('34400000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000001', 'organizacion', '10 ya escrita, de acuerdo',   '00000000-0000-4000-8000-000000000031', '00000000-0000-4000-8000-000000000033'),
  ('34400000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000001', 'organizacion', '11 ya escrita, y desmentida', '00000000-0000-4000-8000-000000000031', '00000000-0000-4000-8000-000000000031');

-- Los eventos, EN ESTE ORDEN: el `id` de `audit_event` es el orden de escritura.
-- Los dos de la 03 llevan la hora al revés a propósito: el que se escribe
-- después (C) dice haber ocurrido una hora antes que el primero (B).
INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, occurred_at) VALUES
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000032', 'CapabilityUpdated',           'capability', '34400000-0000-4000-8000-000000000002', now() - interval '2 hours'),
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000032', 'CapabilityUpdated',           'capability', '34400000-0000-4000-8000-000000000003', now()),
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000033', 'CapabilityUpdated',           'capability', '34400000-0000-4000-8000-000000000003', now() - interval '1 hour'),
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000032', 'CapabilityUpdated',           'capability', '34400000-0000-4000-8000-000000000005', now() - interval '2 hours'),
  ('00000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000032', 'CapabilityUpdated',           'capability', '34400000-0000-4000-8000-000000000006', now() - interval '2 hours'),
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000032', 'CapabilityVisibilityChanged', 'capability', '34400000-0000-4000-8000-000000000007', now() - interval '2 hours'),
  ('00000000-0000-4000-8000-000000000001', NULL,                                   'CapabilityUpdated',           'capability', '34400000-0000-4000-8000-000000000008', now() - interval '2 hours'),
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000033', 'CapabilityUpdated',           'capability', '34400000-0000-4000-8000-000000000010', now() - interval '2 hours'),
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000032', 'CapabilityUpdated',           'capability', '34400000-0000-4000-8000-000000000011', now() - interval '2 hours');

-- La foto de ANTES: todo menos la columna nueva. Sirve para comprobar que el
-- relleno no toca nada más, ni `updated_at`.
CREATE TEMP TABLE antes_344 ON COMMIT DROP AS
  SELECT c.id, md5((to_jsonb(c) - 'last_edited_by')::text) AS huella
    FROM capability c WHERE c.id::text LIKE '34400000-%';

-- ---------------------------------------------------------------------------
\echo '== (2) Sin ventana: los dos fallos que la 0091 tiene que impedir (LEARN-061) =='
-- Como migra la 0091: el dueño de las tablas, que no es superusuario.
SET LOCAL ROLE vt_migrator;

-- Sin cable y sin ventana: con las tablas forzadas y sin inquilino el dueño ve
-- cero filas. El relleno «funciona» y no rellena nada. Éste es el fallo MUDO.
SELECT CASE WHEN pg_temp.intenta((SELECT sql FROM pieza_0091 WHERE nombre = 'relleno')) = 'aceptada:0'
  THEN 'PASA  344-02 (sin cable ni ventana el relleno no ve ninguna fila y NO falla: por eso hacen falta los dos)'
  ELSE 'FALLA 344-02 (se esperaba el fallo mudo del migrador bajo RLS forzada, «aceptada:0»)'
END AS resultado;

-- Con el cable (`row_security = off`) y sin ventana: ya no es mudo, aborta.
SET LOCAL row_security = off;
WITH r AS MATERIALIZED (
  SELECT pg_temp.intenta((SELECT sql FROM pieza_0091 WHERE nombre = 'relleno')) AS dio
)
SELECT CASE WHEN r.dio LIKE 'rechazada:42501:%row-level security policy%'
  THEN 'PASA  344-03 (con el cable puesto y sin ventana, el relleno ABORTA en vez de ver cero filas)'
  ELSE 'FALLA 344-03 (el cable no convirtió el silencio en un error: '
       || r.dio || ')'
END AS resultado FROM r;

-- ---------------------------------------------------------------------------
\echo '== (3) El relleno de la 0091, en sus condiciones: dueño, cable y ventana =='
ALTER TABLE capability  NO FORCE ROW LEVEL SECURITY;
ALTER TABLE audit_event NO FORCE ROW LEVEL SECURITY;

CREATE TEMP TABLE corrida_344 ON COMMIT DROP AS
  SELECT pg_temp.intenta((SELECT sql FROM pieza_0091 WHERE nombre = 'relleno')) AS relleno;

-- Ocho de las once tenían algo que poner: 04 no tiene de dónde, 10 y 11 ya lo tenían.
SELECT CASE WHEN relleno ~ '^aceptada:[0-9]+$' AND substr(relleno, 10)::int >= 8
  THEN 'PASA  344-04 (dentro de la ventana el relleno entra y escribe las filas a las que les faltaba el valor)'
  ELSE 'FALLA 344-04 (el relleno dentro de la ventana dio: ' || relleno || ')'
END AS resultado FROM corrida_344;

-- Los veredictos se leen como superusuario: lo que importa es lo que quedó.
RESET ROLE;

\echo '== (4) Qué valor tomó cada fila =='
SELECT CASE WHEN c.last_edited_by IS NOT DISTINCT FROM e.quien
            THEN 'PASA  ' ELSE 'FALLA ' END
       || e.caso
       || CASE WHEN c.last_edited_by IS NOT DISTINCT FROM e.quien THEN ''
               ELSE ' — quedó ' || coalesce(c.last_edited_by::text, 'NULL') END AS resultado
  FROM (VALUES
    ('34400000-0000-4000-8000-000000000001'::uuid, '00000000-0000-4000-8000-000000000031'::uuid, '344-05 (01 sin ediciones: quien la registró)'),
    ('34400000-0000-4000-8000-000000000002',       '00000000-0000-4000-8000-000000000032',       '344-06 (02 una edición en la bitácora: quien la firmó, no la autora)'),
    ('34400000-0000-4000-8000-000000000003',       '00000000-0000-4000-8000-000000000033',       '344-07 (03 dos ediciones: la última ESCRITA, aunque su hora sea anterior)'),
    ('34400000-0000-4000-8000-000000000004',       NULL,                                         '344-08 (04 sin autora ni ediciones: se queda NULL)'),
    ('34400000-0000-4000-8000-000000000005',       '00000000-0000-4000-8000-000000000032',       '344-09 (05 sin autora y con una edición: quien la firmó)'),
    ('34400000-0000-4000-8000-000000000006',       '00000000-0000-4000-8000-000000000031',       '344-10 (06 el evento de la bitácora de OTRA organización no cuenta)'),
    ('34400000-0000-4000-8000-000000000007',       '00000000-0000-4000-8000-000000000031',       '344-11 (07 un evento que no es de edición no cuenta)'),
    ('34400000-0000-4000-8000-000000000008',       '00000000-0000-4000-8000-000000000031',       '344-12 (08 una edición sin actor no cuenta)')
  ) AS e(id, quien, caso)
  JOIN capability c ON c.id = e.id
 ORDER BY e.caso;

SELECT CASE WHEN c.last_edited_by = '00000000-0000-4000-8000-000000000033'
             AND c.validation_status = 'validada'
             AND c.validated_by = '00000000-0000-4000-8000-000000000031'
  THEN 'PASA  344-13 (09 validada por otra persona: la última editora es la autora, y el sello sigue como estaba)'
  ELSE 'FALLA 344-13 (09 quedó con last_edited_by ' || coalesce(c.last_edited_by::text, 'NULL')
       || ', estado ' || c.validation_status || ')'
END AS resultado
FROM capability c WHERE c.id = '34400000-0000-4000-8000-000000000009';

SELECT CASE WHEN count(*) FILTER (WHERE id = '34400000-0000-4000-8000-000000000010'
                                    AND last_edited_by = '00000000-0000-4000-8000-000000000033') = 1
             AND count(*) FILTER (WHERE id = '34400000-0000-4000-8000-000000000011'
                                    AND last_edited_by = '00000000-0000-4000-8000-000000000031') = 1
  THEN 'PASA  344-14 (10 y 11: un valor ya escrito no se pisa, ni cuando la bitácora dice otra cosa)'
  ELSE 'FALLA 344-14 (el relleno escribió sobre un valor que ya estaba)'
END AS resultado
FROM capability WHERE id IN ('34400000-0000-4000-8000-000000000010', '34400000-0000-4000-8000-000000000011');

SELECT CASE WHEN count(*) = 11 AND count(*) FILTER (WHERE md5((to_jsonb(c) - 'last_edited_by')::text) <> a.huella) = 0
  THEN 'PASA  344-15 (en las once filas no cambió ninguna otra columna, tampoco updated_at)'
  ELSE 'FALLA 344-15 (' || count(*) FILTER (WHERE md5((to_jsonb(c) - 'last_edited_by')::text) <> a.huella)
       || ' fila(s) con otra columna cambiada, de ' || count(*) || ')'
END AS resultado
FROM capability c JOIN antes_344 a ON a.id = c.id;

-- ---------------------------------------------------------------------------
\echo '== (5) La verificación de la 0091: el valor, contra la bitácora =='
-- La 11 es lo que deja un API anterior que edita DESPUÉS de la migración: la
-- bitácora dice B y la columna sigue en A, así que B podría validar su texto.
-- El relleno no la arregla. La verificación tiene que nombrarla.
SET LOCAL ROLE vt_migrator;
WITH r AS MATERIALIZED (
  SELECT pg_temp.intenta((SELECT sql FROM pieza_0091 WHERE nombre = 'verificacion')) AS dio
)
SELECT CASE WHEN r.dio LIKE 'rechazada:P0001:0091:%34400000-0000-4000-8000-000000000011'
             AND r.dio NOT LIKE '%, 34400000-%'
  THEN 'PASA  344-16 (un valor ya escrito que la bitácora desmiente: la verificación aborta y nombra esa capacidad, y sólo ésa)'
  ELSE 'FALLA 344-16 (la verificación no señaló la 11: '
       || r.dio || ')'
END AS resultado FROM r;
RESET ROLE;

-- Puesta la 11 como dice la bitácora, lo que dejó el relleno tiene que pasar.
UPDATE capability SET last_edited_by = '00000000-0000-4000-8000-000000000032'
 WHERE id = '34400000-0000-4000-8000-000000000011';
SET LOCAL ROLE vt_migrator;
WITH r AS MATERIALIZED (
  SELECT pg_temp.intenta((SELECT sql FROM pieza_0091 WHERE nombre = 'verificacion')) AS dio
)
SELECT CASE WHEN r.dio = 'aceptada:0'
  THEN 'PASA  344-17 (la verificación acepta lo que dejó el relleno)'
  ELSE 'FALLA 344-17 (la verificación rechazó un relleno correcto: '
       || r.dio || ')'
END AS resultado FROM r;
RESET ROLE;

-- Y tres valores cambiados a mano, uno cada vez. Cada uno «no es nulo» y es una
-- identidad que existe: sólo se nota mirando la bitácora.
SAVEPOINT a;
UPDATE capability SET last_edited_by = '00000000-0000-4000-8000-000000000031'
 WHERE id = '34400000-0000-4000-8000-000000000002';
SET LOCAL ROLE vt_migrator;
WITH r AS MATERIALIZED (
  SELECT pg_temp.intenta((SELECT sql FROM pieza_0091 WHERE nombre = 'verificacion')) AS dio
)
SELECT CASE WHEN r.dio LIKE 'rechazada:P0001:0091:%34400000-0000-4000-8000-000000000002'
             AND r.dio NOT LIKE '%, 34400000-%'
  THEN 'PASA  344-18 (02 con la autora en vez de quien firmó la edición: no es nulo, y la verificación lo rechaza)'
  ELSE 'FALLA 344-18 (la verificación dio por bueno un valor que la bitácora desmiente: '
       || r.dio || ')'
END AS resultado FROM r;
ROLLBACK TO a;

SAVEPOINT b;
UPDATE capability SET last_edited_by = NULL WHERE id = '34400000-0000-4000-8000-000000000001';
SET LOCAL ROLE vt_migrator;
WITH r AS MATERIALIZED (
  SELECT pg_temp.intenta((SELECT sql FROM pieza_0091 WHERE nombre = 'verificacion')) AS dio
)
SELECT CASE WHEN r.dio LIKE 'rechazada:P0001:0091:%34400000-0000-4000-8000-000000000001'
             AND r.dio NOT LIKE '%, 34400000-%'
  THEN 'PASA  344-19 (01 sin valor constando quién la registró: la verificación lo rechaza)'
  ELSE 'FALLA 344-19 (la verificación dejó pasar una capacidad con autora y sin last_edited_by: '
       || r.dio || ')'
END AS resultado FROM r;
ROLLBACK TO b;

SAVEPOINT c;
UPDATE capability SET last_edited_by = '00000000-0000-4000-8000-000000000031'
 WHERE id = '34400000-0000-4000-8000-000000000004';
SET LOCAL ROLE vt_migrator;
WITH r AS MATERIALIZED (
  SELECT pg_temp.intenta((SELECT sql FROM pieza_0091 WHERE nombre = 'verificacion')) AS dio
)
SELECT CASE WHEN r.dio LIKE 'rechazada:P0001:0091:%34400000-0000-4000-8000-000000000004'
             AND r.dio NOT LIKE '%, 34400000-%'
  THEN 'PASA  344-20 (04 con un valor que no sale ni de la bitácora ni del registro: la verificación lo rechaza)'
  ELSE 'FALLA 344-20 (la verificación dio por bueno un valor sin origen: '
       || r.dio || ')'
END AS resultado FROM r;
ROLLBACK TO c;

-- ---------------------------------------------------------------------------
\echo '== (6) Segunda pasada, y la ventana cerrada =='
SET LOCAL ROLE vt_migrator;
WITH r AS MATERIALIZED (
  SELECT pg_temp.intenta((SELECT sql FROM pieza_0091 WHERE nombre = 'relleno')) AS dio
)
SELECT CASE WHEN r.dio = 'aceptada:0'
  THEN 'PASA  344-21 (una segunda pasada del relleno no escribe nada)'
  ELSE 'FALLA 344-21 (la segunda pasada volvió a escribir: '
       || r.dio || ')'
END AS resultado FROM r;

ALTER TABLE capability  FORCE ROW LEVEL SECURITY;
ALTER TABLE audit_event FORCE ROW LEVEL SECURITY;
RESET ROLE;
SET LOCAL row_security = on;

SELECT CASE WHEN count(*) = 2 AND bool_and(relrowsecurity AND relforcerowsecurity)
  THEN 'PASA  344-22 (cerrada la ventana, capability y audit_event siguen con RLS habilitada y FORZADA)'
  ELSE 'FALLA 344-22 (alguna de las dos tablas quedó sin ENABLE o sin FORCE)'
END AS resultado
FROM pg_class WHERE oid IN ('public.capability'::regclass, 'public.audit_event'::regclass);

ROLLBACK;
