-- rol-y-tipo-de-organizacion.sql — #333: rol y tipo de organización van atados,
-- y una necesidad la registra una empresa (migración 0085, decisión interina I-4).
--
-- Corre sobre la base de módulos (seed-dev): organizaciones …001 UnACh
-- (universidad), …002 Secretaría Técnica (operador), …003 Consultora Andes
-- (empresa), …004 Agrícola Las Vegas (empresa), …005 UBB (universidad);
-- identidades …031..…033; membresía …014 (Rodrigo, representante_empresarial en
-- …004) y necesidad …052 (de …004).
--
-- LO QUE MIDE, por los dos lados:
--   · lo que la 0085 RECHAZA: dar un rol que no es el del tipo, cambiar a uno
--     así, devolverle la vigencia a una membresía que no encaja, e insertar una
--     necesidad en una organización que no es empresa;
--   · lo que TIENE que seguir funcionando: el rol que corresponde en cada uno de
--     los cuatro tipos, y todo lo que no da autoridad sobre una fila ANTERIOR a
--     la regla (revocarla, acortarla, anotar su último contexto, editar una
--     necesidad vieja de una universidad).
--
-- EL LEGADO SE PLANTA AQUÍ, y no se toma del seed: cinco membresías y una
-- necesidad «anteriores a la 0085», con ids 33300000-…, insertadas con los dos
-- disparadores apagados como dueño de las tablas. Es la única forma de tener
-- una fila que no encaja, que es justo lo que hay en producción (medido el
-- 07-10-2026 sobre la copia del 01-10) y lo que la migración promete no tocar.
--
-- Todo el ataque corre como vt_app_runtime, con el inquilino que fijaría el
-- API. Los bloques (9) y (10) vuelven a superusuario a propósito: la regla es
-- un disparador y no una política para que valga también para quien se salta
-- la RLS.
--
-- Cada intento va por `pg_temp.intenta`, que ejecuta la sentencia y devuelve
-- «aceptada:<filas>» o «rechazada:<sqlstate>:<restricción>». Así el veredicto
-- comprueba QUIÉN rechazó, no sólo que algo falló: una membresía rechazada por
-- la RLS (42501) no acredita la 0085.
--
-- Sin la 0085 este archivo no llega al primer veredicto: el bloque de legado
-- nombra dos disparadores que no existen, psql se detiene y el juez lo cuenta
-- como error fuera de bloque.
--
-- MUTACIONES MEDIDAS el 07-10-2026 (cada una sobre un clon, con el juez):
--   · el disparador de membership existe y no comprueba nada → 12 FALLA
--     (333-04, 05, 06, 07, 08, 11, 13, 14, 19, 20, 22 y 23);
--   · el de need existe y no comprueba nada → 5 FALLA (333-16, 19, 20, 21 y 23);
--   · la función de need lee `organization` sin esquema ni search_path fijo
--     → 1 FALLA (333-19);
--   · en un UPDATE sólo se mira rol, organización y el paso a «active»,
--     olvidando la vigencia → 2 FALLA (333-13 y 14).
--
--   · (segunda vuelta) el disparador de organization existe y no comprueba
--     nada → 4 FALLA (333-24, 25, 26 y 29);
--   · ese disparador cuenta SIN fijar el inquilino de la organización
--     → 4 FALLA (333-24, 25, 26 y 29): con RLS forzada no ve las filas.
--     Desde la 0113 (#388), 333-24 a 333-27 corren con el alcance de plataforma
--     (el camino real del API), y con él `membership_se_lee_en_plataforma`
--     deja contar membresías sin inquilino: para la rama de MEMBRESÍAS esta
--     mutación ya sólo la cazan 333-29 (`vt_migrator`, sin alcance) y, para la
--     de necesidades, 333-26. Sin medir de nuevo cuántas caen;
--   · el de membership deja de mirar el cambio de persona → 1 FALLA (333-30).
--
-- Veredictos esperados: 32 PASA, 0 FALLA. Cada veredicto sale de una consulta
-- que siempre devuelve una fila: si alguno faltara, la cuenta baja de 32.
-- Para el juez de la puerta (#361): los casos que esta suite da hoy, como mínimo.
-- juez: al menos 32 PASA

\set ON_ERROR_STOP on

-- ------------------------------------------------------------------ apoyo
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

-- ------------------------------------------- legado anterior a la 0085
BEGIN;
  ALTER TABLE membership DISABLE TRIGGER membership_rol_corresponde_al_tipo;
  ALTER TABLE need       DISABLE TRIGGER need_la_registra_una_empresa;

  INSERT INTO organization (id, legal_name, kind) VALUES
    ('33300000-0000-4000-8000-000000000001', 'Organismo público de prueba 333', 'estado');
  INSERT INTO person (id, full_name) VALUES
    ('33300000-0000-4000-8000-000000000021', 'Persona de prueba 333');
  INSERT INTO vt_identity (id, person_id) VALUES
    ('33300000-0000-4000-8000-000000000031', '33300000-0000-4000-8000-000000000021');

  INSERT INTO membership (id, vt_identity_id, organization_id, role, status, valid_from, valid_until) VALUES
    -- …11 activa: representante_empresarial en una universidad (el caso de producción).
    ('33300000-0000-4000-8000-000000000011', '33300000-0000-4000-8000-000000000031',
     '00000000-0000-4000-8000-000000000005', 'representante_empresarial', 'active', now(), NULL),
    -- …12 revocada: gestor_regional en una empresa.
    ('33300000-0000-4000-8000-000000000012', '33300000-0000-4000-8000-000000000031',
     '00000000-0000-4000-8000-000000000003', 'gestor_regional', 'revoked', now(), now()),
    -- …13 activa: gestor_institucional en un organismo del Estado (el otro caso de producción).
    ('33300000-0000-4000-8000-000000000013', '33300000-0000-4000-8000-000000000031',
     '33300000-0000-4000-8000-000000000001', 'gestor_institucional', 'active', now(), NULL),
    -- …14 vencida: sigue «active», pero su vigencia terminó ayer.
    ('33300000-0000-4000-8000-000000000014', '33300000-0000-4000-8000-000000000031',
     '00000000-0000-4000-8000-000000000002', 'representante_empresarial', 'active',
     now() - interval '30 days', now() - interval '1 day'),
    -- …15 todavía no vigente: empieza dentro de un mes.
    ('33300000-0000-4000-8000-000000000015', '33300000-0000-4000-8000-000000000031',
     '00000000-0000-4000-8000-000000000004', 'gestor_institucional', 'active',
     now() + interval '30 days', NULL);

  -- Una necesidad de una universidad, como las 6 de la copia de producción.
  INSERT INTO need (id, organization_id, created_by, title, description) VALUES
    ('33300000-0000-4000-8000-000000000051', '00000000-0000-4000-8000-000000000005',
     '33300000-0000-4000-8000-000000000031', 'Necesidad anterior a la regla', 'Es de una universidad');

  ALTER TABLE membership ENABLE TRIGGER membership_rol_corresponde_al_tipo;
  ALTER TABLE need       ENABLE TRIGGER need_la_registra_una_empresa;
COMMIT;

SET ROLE vt_app_runtime;

-- ---------------------------------------------------------------------------
\echo '== (1) Postura: los dos disparadores, la regla y un solo CHECK del catálogo =='
SELECT CASE WHEN count(*) = 3
  THEN 'PASA  333-01 (membership, need y organization tienen su disparador de la 0085, encendido y antes de escribir)'
  ELSE 'FALLA 333-01 (disparadores encendidos de la 0085: ' || count(*) || ' de 3)'
END AS resultado
FROM pg_trigger t
WHERE NOT t.tgisinternal
  AND t.tgenabled = 'O'
  AND (t.tgtype & 2) = 2
  AND ( (t.tgrelid = 'public.membership'::regclass   AND t.tgname = 'membership_rol_corresponde_al_tipo')
     OR (t.tgrelid = 'public.need'::regclass         AND t.tgname = 'need_la_registra_una_empresa')
     OR (t.tgrelid = 'public.organization'::regclass AND t.tgname = 'organization_tipo_no_cambia_con_historia') );

SELECT CASE WHEN vt_rol_que_corresponde_al_tipo('empresa')     = 'representante_empresarial'
             AND vt_rol_que_corresponde_al_tipo('universidad') = 'gestor_institucional'
             AND vt_rol_que_corresponde_al_tipo('operador')    = 'gestor_regional'
             AND vt_rol_que_corresponde_al_tipo('estado')      = 'gestor_regional'
             AND vt_rol_que_corresponde_al_tipo('fundacion')   IS NULL
             AND vt_rol_que_corresponde_al_tipo(NULL)          IS NULL
  THEN 'PASA  333-02 (la regla: empresa, universidad, operador y estado con su rol; tipo desconocido, ninguno)'
  ELSE 'FALLA 333-02 (vt_rol_que_corresponde_al_tipo no devuelve la tabla de la decisión I-4)'
END AS resultado;

SELECT CASE WHEN count(*) FILTER (WHERE conname = 'membership_role_check') = 1
             AND count(*) FILTER (WHERE conname = 'check_role_canonical') = 0
  THEN 'PASA  333-03 (D-7: queda un solo CHECK del catálogo de roles, membership_role_check)'
  ELSE 'FALLA 333-03 (CHECK del catálogo de roles: '
       || coalesce(string_agg(conname, ', '), 'ninguno') || ')'
END AS resultado
FROM pg_constraint
WHERE conrelid = 'public.membership'::regclass
  AND conname IN ('membership_role_check', 'check_role_canonical');

-- ---------------------------------------------------------------------------
\echo '== (2) Alta: en cada tipo entra SU rol y no entra ninguno de los otros dos =='
-- Doce combinaciones: 4 tipos × 3 roles, cada una con el inquilino de su
-- organización, que es como escribe el API. Tienen que entrar 4 y rebotar 8, y
-- las 8 por la restricción de la 0085.
BEGIN;
  CREATE TEMP TABLE alta_333 ON COMMIT DROP AS
  SELECT o.kind, r.role, o.id AS organization_id,
         (SELECT set_config('vt.organization_id', o.id::text, true)) AS _ctx,
         pg_temp.intenta(format(
           'INSERT INTO membership (vt_identity_id, organization_id, role, status) VALUES (%L, %L, %L, %L)',
           '00000000-0000-4000-8000-000000000033', o.id, r.role, 'active')) AS resultado
    FROM (VALUES ('00000000-0000-4000-8000-000000000004'::uuid),   -- empresa
                 ('00000000-0000-4000-8000-000000000001'::uuid),   -- universidad
                 ('00000000-0000-4000-8000-000000000002'::uuid),   -- operador
                 ('33300000-0000-4000-8000-000000000001'::uuid)    -- estado
         ) AS d(id)
    JOIN organization o ON o.id = d.id
   CROSS JOIN (VALUES ('representante_empresarial'), ('gestor_institucional'), ('gestor_regional')) AS r(role);

  SELECT CASE WHEN count(*) = 12
               AND count(*) FILTER (WHERE resultado = 'aceptada:1'
                                      AND role = vt_rol_que_corresponde_al_tipo(kind)) = 4
               AND count(*) FILTER (WHERE resultado = 'aceptada:1') = 4
    THEN 'PASA  333-04 (de 12 altas entran 4: el rol que corresponde a cada tipo)'
    ELSE 'FALLA 333-04 (altas aceptadas: '
         || coalesce(string_agg(kind || '/' || role, ', ') FILTER (WHERE resultado = 'aceptada:1'), 'ninguna') || ')'
  END AS resultado FROM alta_333;

  SELECT CASE WHEN count(*) FILTER (WHERE resultado = 'rechazada:23514:membership_rol_corresponde_al_tipo') = 8
    THEN 'PASA  333-05 (las otras 8 altas las rechaza el disparador de la 0085)'
    ELSE 'FALLA 333-05 (rechazadas por la 0085: '
         || count(*) FILTER (WHERE resultado = 'rechazada:23514:membership_rol_corresponde_al_tipo')
         || ' de 8; el resto: '
         || coalesce(string_agg(DISTINCT resultado, ' · ') FILTER (
              WHERE resultado NOT IN ('aceptada:1', 'rechazada:23514:membership_rol_corresponde_al_tipo')), '—')
         || ')'
  END AS resultado FROM alta_333;
ROLLBACK;

-- ---------------------------------------------------------------------------
\echo '== (3) Alta: una fuera de regla no entra ni revocada ni por ON CONFLICT =='
BEGIN;
  SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000001', true);
  SELECT CASE WHEN pg_temp.intenta($$
      INSERT INTO membership (vt_identity_id, organization_id, role, status)
      VALUES ('00000000-0000-4000-8000-000000000033', '00000000-0000-4000-8000-000000000001',
              'representante_empresarial', 'revoked')
    $$) = 'rechazada:23514:membership_rol_corresponde_al_tipo'
    THEN 'PASA  333-06 (una membresía NUEVA fuera de regla no entra aunque nazca revocada)'
    ELSE 'FALLA 333-06 (se insertó una membresía revocada con un rol que no corresponde)'
  END AS resultado;
ROLLBACK;

-- El camino real del ingreso (membresia-pendiente.repository.ts): INSERT …
-- ON CONFLICT DO UPDATE sobre una fila que YA existe y no encaja (…11).
BEGIN;
  SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000005', true);
  SELECT CASE WHEN pg_temp.intenta($$
      INSERT INTO membership (vt_identity_id, organization_id, role, status)
      VALUES ('33300000-0000-4000-8000-000000000031', '00000000-0000-4000-8000-000000000005',
              'representante_empresarial', 'active')
      ON CONFLICT (vt_identity_id, organization_id, role) DO UPDATE
         SET status = 'active', valid_until = NULL
    $$) = 'rechazada:23514:membership_rol_corresponde_al_tipo'
    THEN 'PASA  333-07 (conceder por ON CONFLICT una membresía fuera de regla: rechazado)'
    ELSE 'FALLA 333-07 (el INSERT … ON CONFLICT de una membresía fuera de regla pasó)'
  END AS resultado;
ROLLBACK;

-- ---------------------------------------------------------------------------
\echo '== (4) Cambio de rol: a uno que no corresponde, no; al que corresponde, sí =='
BEGIN;
  SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000004', true);
  SELECT CASE WHEN pg_temp.intenta($$
      UPDATE membership SET role = 'gestor_institucional'
       WHERE id = '00000000-0000-4000-8000-000000000014'
    $$) = 'rechazada:23514:membership_rol_corresponde_al_tipo'
    THEN 'PASA  333-08 (cambiar al representante de una empresa a gestor institucional: rechazado)'
    ELSE 'FALLA 333-08 (una empresa quedó con un gestor institucional)'
  END AS resultado;
ROLLBACK;

-- Poner en regla una fila anterior: …11 es representante_empresarial en una
-- universidad; pasarla a gestor_institucional tiene que poder hacerse.
BEGIN;
  SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000005', true);
  SELECT CASE WHEN pg_temp.intenta($$
      UPDATE membership SET role = 'gestor_institucional'
       WHERE id = '33300000-0000-4000-8000-000000000011'
    $$) = 'aceptada:1'
    THEN 'PASA  333-09 (una membresía anterior a la regla se puede cambiar al rol que corresponde)'
    ELSE 'FALLA 333-09 (no se pudo poner en regla una membresía anterior)'
  END AS resultado;
ROLLBACK;

-- ---------------------------------------------------------------------------
\echo '== (5) Reactivar: la que encaja vuelve; la que no encaja se queda revocada =='
BEGIN;
  SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000004', true);
  SELECT CASE WHEN pg_temp.intenta($$
      UPDATE membership SET status = 'revoked', valid_until = now()
       WHERE id = '00000000-0000-4000-8000-000000000014'
    $$) = 'aceptada:1'
    AND pg_temp.intenta($$
      UPDATE membership SET status = 'active', valid_until = NULL
       WHERE id = '00000000-0000-4000-8000-000000000014'
    $$) = 'aceptada:1'
    THEN 'PASA  333-10 (revocar y reactivar una membresía que encaja: las dos pasan)'
    ELSE 'FALLA 333-10 (la 0085 estorba a una membresía que cumple la regla)'
  END AS resultado;
ROLLBACK;

BEGIN;
  SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000003', true);
  SELECT CASE WHEN pg_temp.intenta($$
      UPDATE membership SET status = 'active', valid_until = NULL
       WHERE id = '33300000-0000-4000-8000-000000000012'
    $$) = 'rechazada:23514:membership_rol_corresponde_al_tipo'
    THEN 'PASA  333-11 (reactivar una revocada cuyo rol no corresponde: rechazado)'
    ELSE 'FALLA 333-11 (una membresía fuera de regla volvió a estar activa)'
  END AS resultado;
ROLLBACK;

-- ---------------------------------------------------------------------------
\echo '== (6) Lo que una fila anterior a la regla SIGUE pudiendo: retirarse y recordar =='
BEGIN;
  SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000005', true);
  -- El camino real del cambio de contexto (session.store.ts, fijarContexto).
  SELECT CASE WHEN pg_temp.intenta($$
      UPDATE membership
         SET last_organization_id = '00000000-0000-4000-8000-000000000005', last_used_at = now()
       WHERE id = '33300000-0000-4000-8000-000000000011'
    $$) = 'aceptada:1'
    AND pg_temp.intenta($$
      UPDATE membership SET status = 'revoked', valid_until = now()
       WHERE id = '33300000-0000-4000-8000-000000000011'
    $$) = 'aceptada:1'
    THEN 'PASA  333-12 (la membresía fuera de regla anota su último contexto y se puede revocar)'
    ELSE 'FALLA 333-12 (la 0085 impide retirar, o usar, una membresía anterior a la regla)'
  END AS resultado;
ROLLBACK;

-- ---------------------------------------------------------------------------
\echo '== (7) Vigencia: a la que no encaja no se le alarga ni se le adelanta =='
BEGIN;
  SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000002', true);
  SELECT CASE WHEN pg_temp.intenta($$
      UPDATE membership SET valid_until = NULL
       WHERE id = '33300000-0000-4000-8000-000000000014'
    $$) = 'rechazada:23514:membership_rol_corresponde_al_tipo'
    AND pg_temp.intenta($$
      UPDATE membership SET valid_until = now() + interval '1 year'
       WHERE id = '33300000-0000-4000-8000-000000000014'
    $$) = 'rechazada:23514:membership_rol_corresponde_al_tipo'
    THEN 'PASA  333-13 (alargar la vigencia de una vencida fuera de regla, sin tocar el estado: rechazado)'
    ELSE 'FALLA 333-13 (una membresía vencida fuera de regla volvió a estar vigente)'
  END AS resultado;

  SELECT CASE WHEN pg_temp.intenta($$
      UPDATE membership SET valid_until = now() - interval '10 days'
       WHERE id = '33300000-0000-4000-8000-000000000014'
    $$) = 'aceptada:1'
    THEN 'PASA  333-13b (acortarla sí se puede)'
    ELSE 'FALLA 333-13b (no se pudo acortar una membresía fuera de regla)'
  END AS resultado;
ROLLBACK;

BEGIN;
  SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000004', true);
  SELECT CASE WHEN pg_temp.intenta($$
      UPDATE membership SET valid_from = now() - interval '1 minute'
       WHERE id = '33300000-0000-4000-8000-000000000015'
    $$) = 'rechazada:23514:membership_rol_corresponde_al_tipo'
    THEN 'PASA  333-14 (adelantar el inicio de una fuera de regla que aún no estaba vigente: rechazado)'
    ELSE 'FALLA 333-14 (una membresía fuera de regla empezó a valer antes de tiempo)'
  END AS resultado;
ROLLBACK;

-- ---------------------------------------------------------------------------
\echo '== (8) Necesidad: la inserta una empresa; una universidad, un operador o el Estado, no =='
-- El INSERT es el de need.service.ts (crearNecesidad), con el inquilino del
-- contexto. La membresía no aparece: la base mira a la organización dueña.
BEGIN;
  SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000004', true);
  SELECT CASE WHEN pg_temp.intenta($$
      INSERT INTO need (organization_id, created_by, title, description, original_text, territory, commune_cut)
      VALUES ('00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000032',
              'Necesidad de una empresa', 'La registra su representante', 'La registra su representante', NULL, NULL)
    $$) = 'aceptada:1'
    THEN 'PASA  333-15 (una empresa registra su necesidad)'
    ELSE 'FALLA 333-15 (la 0085 impide a una empresa registrar una necesidad)'
  END AS resultado;
ROLLBACK;

BEGIN;
  CREATE TEMP TABLE necesidad_333 ON COMMIT DROP AS
  SELECT o.kind,
         (SELECT set_config('vt.organization_id', o.id::text, true)) AS _ctx,
         pg_temp.intenta(format(
           'INSERT INTO need (organization_id, created_by, title, description, original_text, territory, commune_cut) '
           'VALUES (%L, %L, %L, %L, %L, NULL, NULL)',
           o.id, '33300000-0000-4000-8000-000000000031', 'Necesidad fuera de una empresa', 'x', 'x')) AS resultado
    FROM organization o
   WHERE o.id IN ('00000000-0000-4000-8000-000000000005',   -- universidad, con la membresía …11
                  '00000000-0000-4000-8000-000000000002',   -- operador
                  '33300000-0000-4000-8000-000000000001');  -- estado

  SELECT CASE WHEN count(*) = 3
               AND count(*) FILTER (WHERE resultado = 'rechazada:23514:need_la_registra_una_empresa') = 3
    THEN 'PASA  333-16 (universidad, operador y estado: la necesidad no entra, la rechaza la 0085)'
    ELSE 'FALLA 333-16 (' || coalesce(string_agg(kind || ' → ' || resultado, ' · '), 'sin intentos') || ')'
  END AS resultado FROM necesidad_333;
ROLLBACK;

-- La necesidad anterior a la regla, que es de una universidad, sigue siendo
-- editable por su dueña: el disparador no mira un UPDATE que no la muda.
BEGIN;
  SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000005', true);
  SELECT CASE WHEN pg_temp.intenta($$
      UPDATE need SET title = 'Necesidad anterior, editada', updated_at = now()
       WHERE id = '33300000-0000-4000-8000-000000000051'
    $$) = 'aceptada:1'
    THEN 'PASA  333-17 (la necesidad vieja de una universidad se sigue pudiendo editar)'
    ELSE 'FALLA 333-17 (la 0085 congeló una necesidad anterior a la regla)'
  END AS resultado;
ROLLBACK;

-- ---------------------------------------------------------------------------
\echo '== (9) El rol de la aplicación no puede apagar la barrera ni engañarla =='
BEGIN;
  SELECT CASE WHEN pg_temp.intenta('ALTER TABLE membership DISABLE TRIGGER membership_rol_corresponde_al_tipo') LIKE 'rechazada:42501:%'
               AND pg_temp.intenta('ALTER TABLE need DISABLE TRIGGER need_la_registra_una_empresa')             LIKE 'rechazada:42501:%'
               AND pg_temp.intenta('DROP TRIGGER need_la_registra_una_empresa ON need')                         LIKE 'rechazada:42501:%'
               AND pg_temp.intenta('ALTER TABLE organization DISABLE TRIGGER organization_tipo_no_cambia_con_historia') LIKE 'rechazada:42501:%'
               AND pg_temp.intenta($$CREATE OR REPLACE FUNCTION public.vt_rol_que_corresponde_al_tipo(p_kind text)
                                     RETURNS text LANGUAGE sql AS 'SELECT ''representante_empresarial''::text'$$) LIKE 'rechazada:42501:%'
    THEN 'PASA  333-18 (vt_app_runtime no apaga ni borra los disparadores, ni reescribe la regla)'
    ELSE 'FALLA 333-18 (el rol de la aplicación pudo tocar la barrera de la 0085)'
  END AS resultado;
ROLLBACK;

-- Una tabla temporal llamada `organization` que diga que la universidad es una
-- empresa. Las funciones leen `public.organization` con search_path fijo: la
-- temporal no responde por la de verdad.
--
-- `DISCARD PLANS` es lo que hace que este bloque mida algo. Sin él, los planes
-- que las dos funciones ya compilaron en los bloques de arriba siguen apuntando
-- a `public.organization` y el ataque rebota POR LA CACHÉ, no por cómo están
-- escritas: medido el 07-10-2026 con una función que lee `organization` a
-- secas, este veredicto salía PASA. Una sesión que no ha escrito todavía no
-- tiene esa caché; descartarla la reproduce.
BEGIN;
  SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000005', true);
  CREATE TEMP TABLE organization ON COMMIT DROP AS
    SELECT id, 'empresa'::text AS kind FROM public.organization;
  DISCARD PLANS;
  SELECT CASE WHEN pg_temp.intenta($$
      INSERT INTO public.need (organization_id, created_by, title, description)
      VALUES ('00000000-0000-4000-8000-000000000005', '33300000-0000-4000-8000-000000000031', 'Con tabla temporal', 'x')
    $$) = 'rechazada:23514:need_la_registra_una_empresa'
    AND pg_temp.intenta($$
      INSERT INTO public.membership (vt_identity_id, organization_id, role, status)
      VALUES ('00000000-0000-4000-8000-000000000033', '00000000-0000-4000-8000-000000000005',
              'representante_empresarial', 'active')
    $$) = 'rechazada:23514:membership_rol_corresponde_al_tipo'
    THEN 'PASA  333-19 (una tabla temporal «organization» no engaña a ninguno de los dos disparadores)'
    ELSE 'FALLA 333-19 (una tabla temporal suplantó a organization y la barrera pasó)'
  END AS resultado;
ROLLBACK;

-- ---------------------------------------------------------------------------
\echo '== (10) Vale también para quien se salta la RLS: superusuario y dueño =='
RESET ROLE;
BEGIN;
  SELECT CASE WHEN pg_temp.intenta($$
      INSERT INTO need (organization_id, created_by, title, description)
      VALUES ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000031', 'Sembrada a mano', 'x')
    $$) = 'rechazada:23514:need_la_registra_una_empresa'
    AND pg_temp.intenta($$
      INSERT INTO membership (vt_identity_id, organization_id, role, status)
      VALUES ('00000000-0000-4000-8000-000000000033', '00000000-0000-4000-8000-000000000001',
              'representante_empresarial', 'active')
    $$) = 'rechazada:23514:membership_rol_corresponde_al_tipo'
    THEN 'PASA  333-20 (sin RLS —superusuario— tampoco entra una necesidad ni una membresía fuera de regla)'
    ELSE 'FALLA 333-20 (quien se salta la RLS se salta también la regla)'
  END AS resultado;

  -- Mudar de organización: sólo se puede hacer sin RLS, y por eso se mide aquí.
  SELECT CASE WHEN pg_temp.intenta($$
      UPDATE need SET organization_id = '00000000-0000-4000-8000-000000000001'
       WHERE id = '00000000-0000-4000-8000-000000000052'
    $$) = 'rechazada:23514:need_la_registra_una_empresa'
    AND pg_temp.intenta($$
      UPDATE need SET organization_id = '00000000-0000-4000-8000-000000000003'
       WHERE id = '00000000-0000-4000-8000-000000000052'
    $$) = 'aceptada:1'
    THEN 'PASA  333-21 (una necesidad no se muda a una universidad; a otra empresa, la regla no lo impide)'
    ELSE 'FALLA 333-21 (mudar una necesidad de organización no respeta el tipo)'
  END AS resultado;

  SELECT CASE WHEN pg_temp.intenta($$
      UPDATE membership SET organization_id = '00000000-0000-4000-8000-000000000001'
       WHERE id = '00000000-0000-4000-8000-000000000014'
    $$) = 'rechazada:23514:membership_rol_corresponde_al_tipo'
    THEN 'PASA  333-22 (una membresía no se muda a una organización de otro tipo conservando el rol)'
    ELSE 'FALLA 333-22 (un representante empresarial acabó en una universidad por un UPDATE de organización)'
  END AS resultado;
ROLLBACK;

-- El dueño de las tablas (vt_migrator) es quien siembra y migra. FORCE RLS lo
-- alcanza, así que fija inquilino; la regla lo alcanza igual.
SET ROLE vt_migrator;
BEGIN;
  SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000001', true);
  SELECT CASE WHEN pg_temp.intenta($$
      INSERT INTO need (organization_id, created_by, title, description)
      VALUES ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000031', 'Sembrada por el dueño', 'x')
    $$) = 'rechazada:23514:need_la_registra_una_empresa'
    AND pg_temp.intenta($$
      INSERT INTO membership (vt_identity_id, organization_id, role, status)
      VALUES ('00000000-0000-4000-8000-000000000033', '00000000-0000-4000-8000-000000000001',
              'gestor_regional', 'active')
    $$) = 'rechazada:23514:membership_rol_corresponde_al_tipo'
    THEN 'PASA  333-23 (el dueño de las tablas tampoco siembra una necesidad ni una membresía fuera de regla)'
    ELSE 'FALLA 333-23 (el dueño de las tablas se salta la regla)'
  END AS resultado;
ROLLBACK;
RESET ROLE;

-- ===========================================================================
-- Segunda vuelta (QA en modo CONTRA, 07-10-2026).
-- ===========================================================================
SET ROLE vt_app_runtime;

-- ---------------------------------------------------------------------------
\echo '== (11) El tipo de una organización no cambia con membresías sin revocar o con necesidades =='
-- Es el camino real del API (`PATCH /admin/organizations/:id`): un UPDATE de
-- organization dentro de `withTx`, SIN inquilino y, desde la 0113, con el alcance
-- de plataforma verificado (`withPlatformContext`). membership y need llevan RLS
-- forzada: un disparador que contara sin fijar el inquilino vería 0 filas y
-- dejaría pasar el cambio. La UBB (…005) tiene una membresía activa del seed,
-- dos anteriores a la regla plantadas arriba y una necesidad.
BEGIN;
  -- Desde la 0113 (#388) el tipo sólo lo cambia el alcance de plataforma verificado:
  -- es el camino real del API (`withPlatformContext`). Sin él la 0113 rechaza
  -- antes de llegar a la 0085; eso lo mide organizacion-autoridad-de-plataforma.sql.
  SET LOCAL ROLE NONE;
  INSERT INTO platform_admin (vt_identity_id) VALUES ('00000000-0000-4000-8000-000000000031') ON CONFLICT DO NOTHING;
  SET LOCAL ROLE vt_app_runtime;
  SELECT set_config('vt.alcance', 'plataforma', true) AS alcance, set_config('vt.identity_id', '00000000-0000-4000-8000-000000000031', true) AS identidad;
  SELECT CASE WHEN pg_temp.intenta($$
      UPDATE organization SET kind = 'empresa' WHERE id = '00000000-0000-4000-8000-000000000005'
    $$) = 'rechazada:23514:organization_tipo_no_cambia_con_historia'
    THEN 'PASA  333-24 (sin inquilino y con alcance de plataforma: pasar a empresa una universidad con miembros y necesidades, rechazado)'
    ELSE 'FALLA 333-24 (sin inquilino el disparador no vio las filas y el tipo cambió: la membresía antigua vuelve a registrar necesidades)'
  END AS resultado;
ROLLBACK;

-- Con el inquilino de OTRA organización puesto: tiene que rechazar igual, y
-- dejar el inquilino como estaba.
BEGIN;
  SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000004', true);
  -- Desde la 0113 (#388) el tipo sólo lo cambia el alcance de plataforma verificado:
  -- es el camino real del API (`withPlatformContext`). Sin él la 0113 rechaza
  -- antes de llegar a la 0085; eso lo mide organizacion-autoridad-de-plataforma.sql.
  SET LOCAL ROLE NONE;
  INSERT INTO platform_admin (vt_identity_id) VALUES ('00000000-0000-4000-8000-000000000031') ON CONFLICT DO NOTHING;
  SET LOCAL ROLE vt_app_runtime;
  SELECT set_config('vt.alcance', 'plataforma', true) AS alcance, set_config('vt.identity_id', '00000000-0000-4000-8000-000000000031', true) AS identidad;
  SELECT CASE WHEN pg_temp.intenta($$
      UPDATE organization SET kind = 'empresa' WHERE id = '00000000-0000-4000-8000-000000000005'
    $$) = 'rechazada:23514:organization_tipo_no_cambia_con_historia'
    AND current_setting('vt.organization_id', true) = '00000000-0000-4000-8000-000000000004'
    THEN 'PASA  333-25 (con el inquilino de otra organización: rechazado, y el inquilino queda como estaba)'
    ELSE 'FALLA 333-25 (resultado o inquilino inesperado: ' || coalesce(current_setting('vt.organization_id', true), 'sin inquilino') || ')'
  END AS resultado;
ROLLBACK;

-- Sólo necesidades, ninguna membresía: una empresa recién creada con su necesidad.
BEGIN;
  INSERT INTO organization (id, legal_name, kind) VALUES
    ('33300000-0000-4000-8000-000000000002', 'Empresa de prueba 333 con una necesidad', 'empresa');
  SELECT set_config('vt.organization_id', '33300000-0000-4000-8000-000000000002', true);
  INSERT INTO need (organization_id, created_by, title)
  VALUES ('33300000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000032', 'La única de esta empresa');
  SELECT set_config('vt.organization_id', '', true);
  -- Desde la 0113 (#388) el tipo sólo lo cambia el alcance de plataforma verificado:
  -- es el camino real del API (`withPlatformContext`). Sin él la 0113 rechaza
  -- antes de llegar a la 0085; eso lo mide organizacion-autoridad-de-plataforma.sql.
  SET LOCAL ROLE NONE;
  INSERT INTO platform_admin (vt_identity_id) VALUES ('00000000-0000-4000-8000-000000000031') ON CONFLICT DO NOTHING;
  SET LOCAL ROLE vt_app_runtime;
  SELECT set_config('vt.alcance', 'plataforma', true) AS alcance, set_config('vt.identity_id', '00000000-0000-4000-8000-000000000031', true) AS identidad;
  SELECT CASE WHEN pg_temp.intenta($$
      UPDATE organization SET kind = 'universidad' WHERE id = '33300000-0000-4000-8000-000000000002'
    $$) = 'rechazada:23514:organization_tipo_no_cambia_con_historia'
    THEN 'PASA  333-26 (una organización sin miembros pero con una necesidad no cambia de tipo)'
    ELSE 'FALLA 333-26 (una empresa con necesidades pasó a universidad)'
  END AS resultado;
ROLLBACK;

-- Sólo una membresía REVOCADA y ninguna necesidad: el tipo sí se puede corregir.
BEGIN;
  INSERT INTO organization (id, legal_name, kind) VALUES
    ('33300000-0000-4000-8000-000000000003', 'Organización de prueba 333 mal tipada', 'universidad');
  SELECT set_config('vt.organization_id', '33300000-0000-4000-8000-000000000003', true);
  INSERT INTO membership (vt_identity_id, organization_id, role, status, valid_until)
  VALUES ('00000000-0000-4000-8000-000000000033', '33300000-0000-4000-8000-000000000003',
          'gestor_institucional', 'revoked', now());
  SELECT set_config('vt.organization_id', '', true);
  -- Desde la 0113 (#388) el tipo sólo lo cambia el alcance de plataforma verificado:
  -- es el camino real del API (`withPlatformContext`). Sin él la 0113 rechaza
  -- antes de llegar a la 0085; eso lo mide organizacion-autoridad-de-plataforma.sql.
  SET LOCAL ROLE NONE;
  INSERT INTO platform_admin (vt_identity_id) VALUES ('00000000-0000-4000-8000-000000000031') ON CONFLICT DO NOTHING;
  SET LOCAL ROLE vt_app_runtime;
  SELECT set_config('vt.alcance', 'plataforma', true) AS alcance, set_config('vt.identity_id', '00000000-0000-4000-8000-000000000031', true) AS identidad;
  SELECT CASE WHEN pg_temp.intenta($$
      UPDATE organization SET kind = 'empresa' WHERE id = '33300000-0000-4000-8000-000000000003'
    $$) = 'aceptada:1'
    THEN 'PASA  333-27 (sin membresías vivas ni necesidades, el tipo de una organización se puede corregir)'
    ELSE 'FALLA 333-27 (no se pudo corregir el tipo de una organización sin historia viva)'
  END AS resultado;
ROLLBACK;

-- Lo que NO es cambiar el tipo sigue pasando en una organización con miembros.
BEGIN;
  SELECT CASE WHEN pg_temp.intenta($$
      UPDATE organization SET kind = kind, legal_name = legal_name
       WHERE id = '00000000-0000-4000-8000-000000000005'
    $$) = 'aceptada:1'
    AND pg_temp.intenta($$
      UPDATE organization SET abbreviation = 'UBB' WHERE id = '00000000-0000-4000-8000-000000000005'
    $$) = 'aceptada:1'
    THEN 'PASA  333-28 (editar la ficha, o escribir el mismo tipo, no lo impide el disparador)'
    ELSE 'FALLA 333-28 (el disparador del tipo estorba a una edición que no lo cambia)'
  END AS resultado;
ROLLBACK;

-- El dueño de las tablas, sin inquilino: FORCE lo alcanza, y el disparador
-- tiene que ver las filas igual.
RESET ROLE;
SET ROLE vt_migrator;
BEGIN;
  SELECT CASE WHEN pg_temp.intenta($$
      UPDATE organization SET kind = 'empresa' WHERE id = '00000000-0000-4000-8000-000000000001'
    $$) = 'rechazada:23514:organization_tipo_no_cambia_con_historia'
    THEN 'PASA  333-29 (el dueño de las tablas, sin inquilino, tampoco cambia el tipo de la UnACh)'
    ELSE 'FALLA 333-29 (vt_migrator cambió el tipo de una universidad con miembros)'
  END AS resultado;
ROLLBACK;
RESET ROLE;
SET ROLE vt_app_runtime;

-- ---------------------------------------------------------------------------
\echo '== (12) Darle a OTRA persona una membresía que no encaja también se comprueba =='
BEGIN;
  SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000005', true);
  -- …11 es representante_empresarial en una universidad; María no tiene ese rol ahí.
  SELECT CASE WHEN pg_temp.intenta($$
      UPDATE membership SET vt_identity_id = '00000000-0000-4000-8000-000000000031'
       WHERE id = '33300000-0000-4000-8000-000000000011'
    $$) = 'rechazada:23514:membership_rol_corresponde_al_tipo'
    AND pg_temp.intenta($$
      UPDATE membership SET vt_identity_id = '00000000-0000-4000-8000-000000000031'
       WHERE id = '00000000-0000-4000-8000-000000000015'
    $$) = 'aceptada:1'
    THEN 'PASA  333-30 (cambiar la persona de una membresía fuera de regla: rechazado; de una que encaja, no)'
    ELSE 'FALLA 333-30 (una membresía fuera de regla cambió de persona, o una que encaja no pudo)'
  END AS resultado;
ROLLBACK;

-- ---------------------------------------------------------------------------
\echo '== (13) El rol de la aplicación puede ejecutar la regla POR SU NOMBRE, no sólo por PUBLIC =='
SELECT CASE WHEN EXISTS (
         SELECT 1
           FROM pg_proc p, aclexplode(p.proacl) a
          WHERE p.oid = 'public.vt_rol_que_corresponde_al_tipo(text)'::regprocedure
            AND a.grantee = 'vt_app_runtime'::regrole
            AND a.privilege_type = 'EXECUTE')
       AND has_function_privilege('vt_app_runtime', 'public.vt_rol_que_corresponde_al_tipo(text)', 'EXECUTE')
  THEN 'PASA  333-31 (vt_app_runtime tiene EXECUTE explícito sobre vt_rol_que_corresponde_al_tipo)'
  ELSE 'FALLA 333-31 (la regla sólo se puede ejecutar por el permiso por defecto de PUBLIC)'
END AS resultado;

RESET ROLE;
