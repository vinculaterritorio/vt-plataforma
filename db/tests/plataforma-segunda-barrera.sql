-- #300, H-286-A — segunda barrera en la base para las tablas de plataforma
-- (migración 0079). DECISIÓN DEL DUEÑO del 06-10-2026 (interina desde el 02-10): se construye la barrera
-- (opción A de la issue); el dueño puede ratificarla o cambiarla.
--
-- El hallazgo (QA de #286, 01-10-2026): `security_incident`,
-- `capability_taxonomy` e `indicator_definition` no tenían RLS y
-- `vt_app_runtime` tiene INSERT y UPDATE sobre las tres. Sólo las protegía el
-- guard (`platform.admin`): con el guard mutado, una sesión sin esa capacidad
-- creó un incidente. ADR-042 pide dos barreras.
--
-- Aquí se ataca la base directamente, como el rol de la aplicación y sin pasar
-- por ella, que es exactamente la situación «el guard falló»:
--
--   · sin autoridad declarada, con inquilino, con el alcance declarado por
--     quien NO administra la plataforma, o por quien la administra pero está
--     deshabilitado: no se escribe ninguna de las tres;
--   · los incidentes tampoco se LEEN sin la autoridad; los dos catálogos sí,
--     porque el dominio los consulta desde cualquier contexto (clasificar un
--     desafío, pintar un indicador);
--   · con la autoridad —lo que fija `withPlatformContext` tras
--     `@RequirePolicy("platform.admin")`— las tres operaciones de cada ruta
--     siguen funcionando;
--   · operación (rol migrador) sigue sembrando los catálogos, como hace
--     `scripts/db-local.sh seed`.
--
-- Datos del seed de desarrollo: identidades …031 (María), …032 (Rodrigo) y
-- …033 (Carla); organización …001 (UnACh); catálogo de indicadores propuestos.
-- Para el juez de la puerta (#361): los casos que esta suite da hoy, como mínimo.
-- juez: al menos 19 PASA
\set ON_ERROR_STOP off
BEGIN;

-- Preparación, como superusuario: quién administra la plataforma se decide
-- aquí, no se hereda de la base. Carla sí; María y Rodrigo, no.
DELETE FROM platform_admin;
INSERT INTO platform_admin (vt_identity_id) VALUES ('00000000-0000-4000-8000-000000000033');
INSERT INTO security_incident
  (id, detected_at, severity, title, scope, impact, actions, reported_by)
VALUES ('30000000-0000-4000-8000-000000000001', now(), 'media',
        't300 incidente sembrado', 'una cuenta de prueba, sin datos reales',
        'ninguno: es la fila de la suite', 'ninguna: es la fila de la suite',
        '00000000-0000-4000-8000-000000000033');
INSERT INTO capability_taxonomy (id, code, label)
VALUES ('30000000-0000-4000-8000-000000000002', 'T300-RAIZ', 'Nodo sembrado por la suite');

SET LOCAL ROLE vt_app_runtime;

-- ───────────────────────────────────────────────────────── security_incident

\echo '=== (1) DEBE FALLAR: sin autoridad declarada, el runtime no crea un incidente ==='
SAVEPOINT a;
INSERT INTO security_incident (detected_at, severity, title, scope, impact, actions, reported_by)
VALUES (now(), 'alta', 't300 sin autoridad', 'alcance inventado', 'impacto inventado',
        'acciones inventadas', '00000000-0000-4000-8000-000000000031');
ROLLBACK TO a;

\echo '=== (2) DEBE FALLAR: con inquilino y sin plataforma tampoco: un contexto no es un puesto ==='
SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000001', true);
SELECT set_config('vt.identity_id', '00000000-0000-4000-8000-000000000031', true);
SAVEPOINT b;
INSERT INTO security_incident (detected_at, severity, title, scope, impact, actions, reported_by)
VALUES (now(), 'alta', 't300 con inquilino', 'alcance inventado', 'impacto inventado',
        'acciones inventadas', '00000000-0000-4000-8000-000000000031');
ROLLBACK TO b;

\echo '=== (3) DEBE FALLAR: declarar el alcance no basta si la identidad no administra la plataforma ==='
SELECT set_config('vt.organization_id', '', true);
SELECT set_config('vt.alcance', 'plataforma', true);
SELECT set_config('vt.identity_id', '00000000-0000-4000-8000-000000000031', true);
SAVEPOINT c;
INSERT INTO security_incident (detected_at, severity, title, scope, impact, actions, reported_by)
VALUES (now(), 'alta', 't300 alcance sin puesto', 'alcance inventado', 'impacto inventado',
        'acciones inventadas', '00000000-0000-4000-8000-000000000031');
ROLLBACK TO c;

\echo '=== (4) DEBE FALLAR: el alcance declarado sin identidad no es nadie ==='
SELECT set_config('vt.identity_id', '', true);
SAVEPOINT d;
INSERT INTO security_incident (detected_at, severity, title, scope, impact, actions, reported_by)
VALUES (now(), 'alta', 't300 alcance sin nadie', 'alcance inventado', 'impacto inventado',
        'acciones inventadas', '00000000-0000-4000-8000-000000000033');
ROLLBACK TO d;

\echo '=== (5) DEBE PASAR: sin la autoridad los incidentes no se leen: cero filas, no un error ==='
SELECT set_config('vt.alcance', '', true);
SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000001', true);
SELECT set_config('vt.identity_id', '00000000-0000-4000-8000-000000000031', true);
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM security_incident;
  IF n <> 0 THEN
    RAISE EXCEPTION 'sin autoridad de plataforma se leen % incidentes; debían ser 0', n;
  END IF;
END $$;

\echo '=== (6) DEBE FALLAR EN SILENCIO: sin la autoridad no se cambia el estado de un incidente ==='
UPDATE security_incident SET status = 'contenido'
 WHERE id = '30000000-0000-4000-8000-000000000001';

\echo '=== (7) DEBE PASAR: con la autoridad de plataforma se declara, se lee y se actualiza ==='
SELECT set_config('vt.organization_id', '', true);
SELECT set_config('vt.alcance', 'plataforma', true);
SELECT set_config('vt.identity_id', '00000000-0000-4000-8000-000000000033', true);
INSERT INTO security_incident (id, detected_at, severity, title, scope, impact, actions, reported_by)
VALUES ('30000000-0000-4000-8000-000000000003', now(), 'baja', 't300 con autoridad',
        'una cuenta de administración', 'ninguno comprobado en la suite',
        'sesión revocada en la suite', '00000000-0000-4000-8000-000000000033');
DO $$
DECLARE n int; tocadas int;
BEGIN
  SELECT count(*) INTO n FROM security_incident
   WHERE id IN ('30000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000003');
  IF n <> 2 THEN
    RAISE EXCEPTION 'con autoridad se leen % de los 2 incidentes de la suite', n;
  END IF;
  UPDATE security_incident SET status = 'contenido'
   WHERE id = '30000000-0000-4000-8000-000000000001';
  GET DIAGNOSTICS tocadas = ROW_COUNT;
  IF tocadas <> 1 THEN
    RAISE EXCEPTION 'con autoridad el cambio de estado tocó % filas; debía ser 1', tocadas;
  END IF;
END $$;

\echo '=== (8) DEBE FALLAR: quien administra pero está deshabilitado no conserva la autoridad ==='
RESET ROLE;
UPDATE person SET deactivated_at = now()
 WHERE id = (SELECT person_id FROM vt_identity WHERE id = '00000000-0000-4000-8000-000000000033');
SET LOCAL ROLE vt_app_runtime;
SAVEPOINT e;
INSERT INTO security_incident (detected_at, severity, title, scope, impact, actions, reported_by)
VALUES (now(), 'alta', 't300 deshabilitada', 'alcance inventado', 'impacto inventado',
        'acciones inventadas', '00000000-0000-4000-8000-000000000033');
ROLLBACK TO e;
RESET ROLE;
UPDATE person SET deactivated_at = NULL
 WHERE id = (SELECT person_id FROM vt_identity WHERE id = '00000000-0000-4000-8000-000000000033');
SET LOCAL ROLE vt_app_runtime;

\echo '=== (9) DEBE FALLAR: ni con la autoridad se borra un incidente: el runtime no tiene DELETE ==='
SAVEPOINT f;
DELETE FROM security_incident WHERE id = '30000000-0000-4000-8000-000000000003';
ROLLBACK TO f;

-- ─────────────────────────────────────────────────────── capability_taxonomy

\echo '=== (10) DEBE PASAR: la taxonomía es catálogo: se lee desde cualquier contexto, sin autoridad ==='
SELECT set_config('vt.alcance', '', true);
SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000001', true);
SELECT set_config('vt.identity_id', '00000000-0000-4000-8000-000000000031', true);
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM capability_taxonomy WHERE code = 'T300-RAIZ';
  IF n <> 1 THEN
    RAISE EXCEPTION 'el catálogo de taxonomía no se lee desde un contexto de organización (% filas)', n;
  END IF;
END $$;

\echo '=== (11) DEBE FALLAR: sin la autoridad no se añade un nodo al vocabulario común ==='
SAVEPOINT g;
INSERT INTO capability_taxonomy (code, label) VALUES ('T300-INTRUSO', 'Categoría de una sola organización');
ROLLBACK TO g;

\echo '=== (12) DEBE FALLAR EN SILENCIO: sin la autoridad no se mueve ni se renombra un nodo ==='
UPDATE capability_taxonomy SET label = 'Renombrado sin permiso' WHERE code = 'T300-RAIZ';

\echo '=== (13) DEBE PASAR: con la autoridad se crea un nodo y se cuelga de otro ==='
SELECT set_config('vt.organization_id', '', true);
SELECT set_config('vt.alcance', 'plataforma', true);
SELECT set_config('vt.identity_id', '00000000-0000-4000-8000-000000000033', true);
INSERT INTO capability_taxonomy (id, code, label)
VALUES ('30000000-0000-4000-8000-000000000004', 'T300-HIJO', 'Nodo creado con autoridad');
DO $$
DECLARE tocadas int;
BEGIN
  UPDATE capability_taxonomy SET parent_id = '30000000-0000-4000-8000-000000000002'
   WHERE id = '30000000-0000-4000-8000-000000000004'
     AND parent_id IS DISTINCT FROM '30000000-0000-4000-8000-000000000002';
  GET DIAGNOSTICS tocadas = ROW_COUNT;
  IF tocadas <> 1 THEN
    RAISE EXCEPTION 'con autoridad, mover el nodo tocó % filas; debía ser 1', tocadas;
  END IF;
END $$;

-- ────────────────────────────────────────────────────── indicator_definition

\echo '=== (14) DEBE PASAR: el catálogo de indicadores se lee desde cualquier contexto ==='
SELECT set_config('vt.alcance', '', true);
SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000001', true);
SELECT set_config('vt.identity_id', '00000000-0000-4000-8000-000000000031', true);
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM indicator_definition WHERE code = 'M-01';
  IF n <> 1 THEN
    RAISE EXCEPTION 'M-01 no se lee desde un contexto de organización (% filas): ¿se sembró el catálogo?', n;
  END IF;
END $$;

\echo '=== (15) DEBE FALLAR: sin la autoridad no se añade una definición de indicador ==='
SAVEPOINT h;
INSERT INTO indicator_definition (code, name, unit, scope_level)
VALUES ('T300-X', 'Indicador que nadie firmó', 'conteo', 'organizacion');
ROLLBACK TO h;

\echo '=== (16) DEBE FALLAR EN SILENCIO: sin la autoridad no se firma ni se toca una definición ==='
UPDATE indicator_definition
   SET status = 'firmada', signed_by = '00000000-0000-4000-8000-000000000031', signed_at = now()
 WHERE code = 'M-01';

\echo '=== (17) DEBE PASAR: con la autoridad, la definición se firma ==='
SELECT set_config('vt.organization_id', '', true);
SELECT set_config('vt.alcance', 'plataforma', true);
SELECT set_config('vt.identity_id', '00000000-0000-4000-8000-000000000033', true);
DO $$
DECLARE tocadas int;
BEGIN
  UPDATE indicator_definition
     SET status = 'firmada', signed_by = '00000000-0000-4000-8000-000000000033', signed_at = now()
   WHERE code = 'M-01' AND status = 'propuesta';
  GET DIAGNOSTICS tocadas = ROW_COUNT;
  IF tocadas <> 1 THEN
    RAISE EXCEPTION 'con autoridad, firmar M-01 tocó % filas; debía ser 1', tocadas;
  END IF;
END $$;

-- ──────────────────────────────────────────────────────────────── operación

\echo '=== (18) DEBE PASAR: operación (rol migrador) sigue sembrando y retirando el catálogo ==='
RESET ROLE;
SET LOCAL ROLE vt_migrator;
SELECT set_config('vt.alcance', '', true);
SELECT set_config('vt.identity_id', '', true);
INSERT INTO indicator_definition (code, name, unit, scope_level)
VALUES ('T300-OP', 'Sembrado por operación', 'conteo', 'organizacion');
INSERT INTO capability_taxonomy (code, label) VALUES ('T300-OP', 'Sembrado por operación');
DO $$
DECLARE n int; borradas int;
BEGIN
  SELECT count(*) INTO n FROM security_incident WHERE title LIKE 't300 %';
  IF n < 2 THEN
    RAISE EXCEPTION 'operación lee % incidentes de la suite; debían ser al menos 2', n;
  END IF;
  DELETE FROM indicator_definition WHERE code = 'T300-OP';
  GET DIAGNOSTICS borradas = ROW_COUNT;
  IF borradas <> 1 THEN
    RAISE EXCEPTION 'operación no pudo retirar lo que sembró (% filas)', borradas;
  END IF;
END $$;

\echo '=== (19) DEBE PASAR: las tres tablas llevan RLS habilitada Y forzada ==='
RESET ROLE;
DO $$
DECLARE sin text;
BEGIN
  SELECT string_agg(relname, ', ') INTO sin
    FROM pg_class
   WHERE relname IN ('security_incident', 'capability_taxonomy', 'indicator_definition')
     AND relnamespace = 'public'::regnamespace
     AND NOT (relrowsecurity AND relforcerowsecurity);
  IF sin IS NOT NULL THEN
    RAISE EXCEPTION 'sin RLS habilitada y forzada: %', sin;
  END IF;
END $$;

ROLLBACK;
