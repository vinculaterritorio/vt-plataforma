-- La reserva de idempotencia, atacada — migración 0041, VT-INT-ARCH-004 (P0).
--
-- El interceptor de la aplicación es la mitad de arriba. Esta suite mide la de
-- abajo, que es la que sigue en pie cuando alguien llame por otra puerta: la
-- forma de la clave, la coherencia de la respuesta, y el aislamiento entre
-- organizaciones —dos tenants tienen que poder usar LA MISMA clave sin que la
-- reserva de uno le niegue el paso al otro, porque la organización va en la
-- clave primaria—.
-- Para el juez de la puerta (#361): los casos que esta suite da hoy, como mínimo.
-- juez: al menos 11 PASA
\set ON_ERROR_STOP off
\set UNACH  '00000000-0000-4000-8000-000000000001'
\set OTRA   '00000000-0000-4000-8000-000000000004'

BEGIN;
SET LOCAL ROLE vt_app_runtime;
SELECT set_config('vt.organization_id', :'UNACH', true);

\echo '=== (a) EL LADO QUE DEBE PASAR: una reserva en curso ==='
INSERT INTO idempotency_record (organization_id, key, endpoint, request_hash, expires_at)
VALUES (:'UNACH', 'clave-en-curso-1', 'POST /needs', 'abc', now() + interval '24 hours');
SELECT count(*) AS reservada FROM idempotency_record WHERE key = 'clave-en-curso-1';

\echo ''
\echo '=== (b) la misma clave, la misma ruta y el mismo tenant, dos veces ==='
SAVEPOINT b;
INSERT INTO idempotency_record (organization_id, key, endpoint, request_hash, expires_at)
VALUES (:'UNACH', 'clave-en-curso-1', 'POST /needs', 'abc', now() + interval '24 hours');
\echo '     ^ debe fallar por idempotency_record_pk: eso es lo que hace atomica la reserva'
ROLLBACK TO b;

\echo ''
\echo '=== (c) EL LADO QUE DEBE PASAR: la misma clave en OTRA ruta es otra operacion ==='
INSERT INTO idempotency_record (organization_id, key, endpoint, request_hash, expires_at)
VALUES (:'UNACH', 'clave-en-curso-1', 'POST /challenges', 'abc', now() + interval '24 hours');
SELECT count(*) AS en_dos_rutas FROM idempotency_record WHERE key = 'clave-en-curso-1';

\echo ''
\echo '=== (d) una clave con espacios no es un identificador ==='
SAVEPOINT d;
INSERT INTO idempotency_record (organization_id, key, endpoint, request_hash, expires_at)
VALUES (:'UNACH', 'esto es una frase', 'POST /needs', 'abc', now() + interval '24 hours');
\echo '     ^ debe fallar por idempotency_key_es_identificador'
ROLLBACK TO d;

\echo ''
\echo '=== (e) una clave de tres letras tampoco ==='
SAVEPOINT e;
INSERT INTO idempotency_record (organization_id, key, endpoint, request_hash, expires_at)
VALUES (:'UNACH', 'abc', 'POST /needs', 'abc', now() + interval '24 hours');
\echo '     ^ debe fallar: el minimo son 8 caracteres'
ROLLBACK TO e;

\echo ''
\echo '=== (f) media respuesta no existe: codigo sin cuerpo ==='
SAVEPOINT f;
UPDATE idempotency_record SET status_code = 201
 WHERE key = 'clave-en-curso-1' AND endpoint = 'POST /needs';
\echo '     ^ debe fallar por idempotency_respuesta_entera_o_ninguna'
ROLLBACK TO f;

\echo ''
\echo '=== (g) EL LADO QUE DEBE PASAR: la respuesta entera si entra ==='
UPDATE idempotency_record SET status_code = 201, response_body = '{"id": "x"}'::jsonb
 WHERE key = 'clave-en-curso-1' AND endpoint = 'POST /needs';
SELECT status_code AS guardada FROM idempotency_record
 WHERE key = 'clave-en-curso-1' AND endpoint = 'POST /needs';

\echo ''
\echo '=== (h) una reserva que caduca antes de nacer no vale ==='
SAVEPOINT h;
INSERT INTO idempotency_record (organization_id, key, endpoint, request_hash, expires_at)
VALUES (:'UNACH', 'clave-al-reves', 'POST /needs', 'abc', now() - interval '1 hour');
\echo '     ^ debe fallar por idempotency_caduca_despues_de_nacer'
ROLLBACK TO h;

\echo ''
\echo '=== (i) AISLAMIENTO: EL LADO QUE DEBE PASAR, cambiando de tenant ==='
-- El bloque COMPARA, no imprime.
--
-- La primera version hacia SELECT count(*) y dejaba el numero en la salida. El
-- juez de suites no compara valores -lo dice el mismo: ahi se calla y cuenta el
-- bloque-, asi que nadie miraba ese cero. Medido el 07-09-2026 por una revision
-- adversarial: aflojando la politica a USING (true) el contador pasaba de 0 a 2
-- y la suite seguia diciendo 11 de 11 bloques, exit 0. El aislamiento que este
-- bloque dice probar no lo probaba.
--
-- La comparacion no depende de la semilla: bajo RLS no puede verse NINGUNA fila
-- de otra organizacion, cuente lo que cuente la tabla.
SELECT set_config('vt.organization_id', :'OTRA', true);
\echo '     ^ debe pasar sin error: si RLS afloja, el DO de abajo lanza excepcion'
DO $comprueba$
DECLARE ajenas integer;
BEGIN
  SELECT count(*) INTO ajenas FROM idempotency_record
   WHERE organization_id <> vt_current_org();
  IF ajenas <> 0 THEN
    RAISE EXCEPTION 'RLS no aisla idempotency_record: se ven % reservas ajenas', ajenas;
  END IF;
END
$comprueba$;

\echo ''
\echo '=== (j) EL LADO QUE DEBE PASAR: y puede usar LA MISMA clave ==='
-- Si la organizacion no estuviera en la clave primaria, esto chocaria, y el
-- contador de un tenant le negaria el paso a otro sin que nadie entendiera por
-- que. Es el caso que justifica la forma de la clave primaria.
INSERT INTO idempotency_record (organization_id, key, endpoint, request_hash, expires_at)
VALUES (:'OTRA', 'clave-en-curso-1', 'POST /needs', 'zzz', now() + interval '24 hours');
SELECT count(*) AS propia FROM idempotency_record WHERE key = 'clave-en-curso-1';

\echo ''
\echo '=== (k) y no puede escribir una reserva a nombre de la organizacion ajena ==='
SAVEPOINT k;
INSERT INTO idempotency_record (organization_id, key, endpoint, request_hash, expires_at)
VALUES (:'UNACH', 'clave-intrusa-1', 'POST /needs', 'abc', now() + interval '24 hours');
\echo '     ^ debe fallar por la politica de RLS: WITH CHECK mira la organizacion'
ROLLBACK TO k;

ROLLBACK;
