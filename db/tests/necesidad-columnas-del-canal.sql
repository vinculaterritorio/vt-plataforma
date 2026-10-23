-- juez: al menos 11 PASA
-- necesidad-columnas-del-canal.sql — #005: las cinco columnas del canal en
-- need (migración 0119): origin, desired_visibility, sector_code,
-- contact_email y estimated_beneficiaries.
--
-- Corre sobre la base de módulos (seed-dev): organizaciones …004 (Agrícola Las
-- Vegas, empresa) y …001 (UnACh, universidad); identidades …031 (María) y
-- …032 (Rodrigo); necesidades …051 (de …001) y …052 (de …004).
--
-- LO QUE MIDE:
--   · los CHECKs propios rechazan valores fuera de catálogo (origin, el deseo
--     de visibilidad) y el suelo de afectados estimados;
--   · el rol de la aplicación inserta el alta del canal por columnas (grant
--     columnar 0119) y edita las cuatro de datos, pero NO `origin` ni
--     `visibility` (ésta última sigue cerrada por la 0106, I-26);
--   · las filas existentes (…051 y …052, anteriores al canal) nacieron en
--     'plataforma' y sin datos del canal.
--
-- Cada intento va por `pg_temp.intenta`, que ejecuta la sentencia y devuelve
-- «aceptada:<filas>» o «rechazada:<sqlstate>:<restricción>». Así el veredicto
-- comprueba QUIÉN rechazó: un CHECK es 23514 con su nombre; un grant columnar
-- cerrado es 42501; y la RLS sería 42501 sin restricción — ninguna de las dos
-- acredita lo que esta suite mide.

CREATE FUNCTION pg_temp.intenta(p_sql text) RETURNS text
LANGUAGE plpgsql AS $f$
DECLARE
  v_restriccion text;
  v_estado      text;
  n             bigint;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN 'aceptada:' || n;
EXCEPTION WHEN OTHERS THEN
  GET STACKED DIAGNOSTICS v_restriccion = CONSTRAINT_NAME, v_estado = RETURNED_SQLSTATE;
  RETURN 'rechazada:' || v_estado || ':' || coalesce(v_restriccion, '');
END
$f$;

-- ---------------------------------------------------------------------------
\echo '== (1) El alta del canal inserta las cinco columnas como rol de aplicación =='
BEGIN;
  SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000004', true);
  SELECT CASE WHEN pg_temp.intenta($$
      INSERT INTO need (id, organization_id, created_by, title, description,
                        origin, desired_visibility, sector_code, contact_email,
                        estimated_beneficiaries)
      VALUES ('00500000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000004',
              '00000000-0000-4000-8000-000000000032', 'Necesidad del canal 005',
              'texto de origen', 'canal_formulario', 'ecosystem', NULL,
              'contacto@ejemplo.cl', 120)
    $$) = 'aceptada:1'
    THEN 'PASA  005-01 (el alta del canal escribe las cinco columnas con el rol de la aplicación)'
    ELSE 'FALLA 005-01 (el alta del canal no pudo escribir las cinco columnas)'
  END AS resultado;
ROLLBACK;

-- ---------------------------------------------------------------------------
\echo '== (2) Los CHECKs del canal rechazan valores fuera de regla =='
SET ROLE vt_app_runtime;
BEGIN;
SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000004', true);
SELECT CASE WHEN pg_temp.intenta($$
    INSERT INTO need (id, organization_id, created_by, title, origin)
    VALUES ('00500000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000004',
            '00000000-0000-4000-8000-000000000032', 'x', 'canal')
  $$) = 'rechazada:23514:need_origin_check'
  THEN 'PASA  005-02 (origin fuera de catálogo: rechazado por su CHECK)'
  ELSE 'FALLA 005-02 (origin fuera de catálogo entró o rechazó otro)'
END AS resultado;
SELECT CASE WHEN pg_temp.intenta($$
    INSERT INTO need (id, organization_id, created_by, title, desired_visibility)
    VALUES ('00500000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000004',
            '00000000-0000-4000-8000-000000000032', 'x', 'comuna')
  $$) = 'rechazada:23514:need_desired_visibility_check'
  THEN 'PASA  005-03 (el deseo de visibilidad no acepta un nivel inventado: comuna)'
  ELSE 'FALLA 005-03 (el deseo de visibilidad aceptó un nivel inventado, o rechazó otro)'
END AS resultado;
SELECT CASE WHEN pg_temp.intenta($$
    INSERT INTO need (id, organization_id, created_by, title, estimated_beneficiaries)
    VALUES ('00500000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000004',
            '00000000-0000-4000-8000-000000000032', 'x', -1)
  $$) = 'rechazada:23514:need_estimated_beneficiaries_check'
  THEN 'PASA  005-04 (afectados estimados bajo cero: rechazado por su CHECK)'
  ELSE 'FALLA 005-04 (afectados estimados bajo cero entraron, o rechazó otro)'
END AS resultado;
ROLLBACK;

-- ---------------------------------------------------------------------------
\echo '== (3) El rol de la aplicación edita las cuatro de datos, no origin ni visibility =='
BEGIN;
  SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000004', true);
  SELECT CASE WHEN pg_temp.intenta($$
      UPDATE need SET desired_visibility = 'public', contact_email = 'nuevo@ejemplo.cl',
                      estimated_beneficiaries = 40
       WHERE id = '00000000-0000-4000-8000-000000000052'
    $$) = 'aceptada:1'
    THEN 'PASA  005-05 (la edición de las columnas del canal pasa por columnas)'
    ELSE 'FALLA 005-05 (la edición de las columnas del canal no pasó)'
  END AS resultado;
  SELECT CASE WHEN pg_temp.intenta($$
      UPDATE need SET origin = 'canal_archivo' WHERE id = '00000000-0000-4000-8000-000000000052'
    $$) LIKE 'rechazada:42501:%'
    THEN 'PASA  005-06 (origin no es actualizable: grant columnar cerrado)'
    ELSE 'FALLA 005-06 (origin se pudo actualizar, o rechazó otro)'
  END AS resultado;
  SELECT CASE WHEN pg_temp.intenta($$
      UPDATE need SET visibility = 'public' WHERE id = '00000000-0000-4000-8000-000000000052'
    $$) = 'rechazada:P0001:need_la_visibilidad_la_fija_quien_valida'
    THEN 'PASA  005-07 (la dueña no abre visibility: lo corta el disparador, 0127)'
    ELSE 'FALLA 005-07 (la dueña pudo abrir visibility)'
  END AS resultado;
ROLLBACK;

-- ---------------------------------------------------------------------------
\echo '== (4) Las filas anteriores al canal nacieron en plataforma y sin datos del canal =='
RESET ROLE;
SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000001', true);
SELECT CASE WHEN (SELECT count(*) FROM need WHERE origin <> 'plataforma') = 0
  THEN 'PASA  005-08 (todas las necesidades existentes tienen origin plataforma)'
  ELSE 'FALLA 005-08 (hay necesidades existentes con origin distinto de plataforma)'
END AS resultado;
SELECT CASE WHEN (SELECT count(*) FROM need
                   WHERE desired_visibility IS NOT NULL OR sector_code IS NOT NULL
                      OR contact_email IS NOT NULL OR estimated_beneficiaries IS NOT NULL) = 0
  THEN 'PASA  005-09 (las necesidades existentes no tienen datos del canal)'
  ELSE 'FALLA 005-09 (una necesidad existente quedó con datos del canal)'
END AS resultado;

-- ---------------------------------------------------------------------------
\echo '== (5) El sector desconocido no referencia; el catálogo lo lee el rol de aplicación =='
SET ROLE vt_app_runtime;
BEGIN;
SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000004', true);
SELECT CASE WHEN pg_temp.intenta($$
    INSERT INTO need (id, organization_id, created_by, title, sector_code)
    VALUES ('00500000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000004',
            '00000000-0000-4000-8000-000000000032', 'x', 'sector_inventado')
  $$) LIKE 'rechazada:23503:%'
  THEN 'PASA  005-10 (sector_code referencia el catálogo: lo desconocido, rechazado)'
  ELSE 'FALLA 005-10 (sector_code aceptó un sector que no está en el catálogo, o rechazó otro)'
END AS resultado;
ROLLBACK;
SET ROLE vt_app_runtime;
SELECT CASE WHEN (SELECT count(*) FROM need_sector) = 6
           AND NOT EXISTS (SELECT 1 FROM need_sector
                            WHERE code NOT IN ('salud','educacion','vivienda','medioambiente','personas_mayores','juventud'))
  THEN 'PASA  005-11 (el catálogo trae exactamente los seis sectores de la propuesta §5.1: 0121)'
  ELSE 'FALLA 005-11 (el catálogo no trae exactamente los seis sectores de la propuesta §5.1)'
END AS resultado;

RESET ROLE;
