-- 0075_membership_lectura_con_autoridad_explicita.sql
-- #263 (P1, derivada de #254): la 0073 cerró las ESCRITURAS de `membership` por
-- organización y dejó la LECTURA abierta (`FOR SELECT USING (true)`, ADR-076).
-- Medido el 29-09-2026 como `vt_app_runtime` con el inquilino A: un SELECT de
-- las membresías de B devolvía filas (casos C01, C02 y C09 del QA de #254). La
-- única barrera de lectura era el `WHERE` de cada consulta de la API.
--
-- Requisitos: VT-SEC-TEN-001, VT-SEC-TEN-004 (aislamiento), VT-IAM-RF-003
-- (membresía identidad-organización-rol), VT-M05-RF-004 (equipo de proyecto con
-- co-ejecutoras, 0012). Decisión y alternativas: ADR-077, que enmienda
-- ADR-076.
--
-- ─── QUÉ SE HACE ────────────────────────────────────────────────────────────
-- Se retira la política abierta y la lectura pasa a CUATRO políticas
-- permisivas, cada una con una autoridad explícita y estrecha. PostgreSQL las
-- combina con OR; sin ninguna autoridad fijada, cero filas (fallo seguro).
--
--   1. Del inquilino: `organization_id = vt_current_org()`. Lo que ya fija
--      `withTenantContext` en toda transacción de dominio.
--   2. Las propias: `vt_identity_id = vt_current_identity()`. El GUC
--      `vt.identity_id` lo fija el API, LOCAL a la transacción, con la
--      identidad de la sesión (resolución de sesión, lista de contextos,
--      derecho de acceso del titular). Nunca sale del cliente (ADR-026).
--   3. Las de co-ejecutoras: membresías de una organización que participa en
--      un proyecto CUYA DUEÑA es el inquilino. Es el conjunto que RF-004 ya
--      valida en `agregarMiembro` y en `agregarParticipante` de reuniones, y
--      nada más. Los equipos y participantes ya guardados caen dentro porque
--      sólo se aceptaron si eran de la dueña o de una co-ejecutora, y
--      `project_organization` no se borra (el runtime no tiene DELETE, 0012).
--      Función `vt_coejecuta_con_el_inquilino(organization_id)`.
--   4. De plataforma: TODAS, pero sólo si se cumplen DOS cosas a la vez: el
--      API declaró el alcance (`vt.alcance = 'plataforma'`, que sólo fija tras
--      `@RequirePolicy('platform.admin')`) Y la identidad de `vt.identity_id`
--      figura en `platform_admin` con la persona habilitada. La base comprueba
--      la capacidad; el GUC sólo declara la intención. Un GUC booleano solo
--      sería un interruptor de BYPASS con otro nombre. Función
--      `vt_alcance_de_plataforma()`.
--
-- ─── LO QUE NO SE HACE ──────────────────────────────────────────────────────
-- Ni `USING (true)`, ni BYPASSRLS, ni funciones SECURITY DEFINER (LEARN-040:
-- el dueño `vt_migrator` no es superusuario y FORCE lo alcanza igual). Las
-- tres funciones nuevas son de INVOCADOR: corren con los permisos y la RLS de
-- quien consulta. Las escrituras de la 0073 no cambian.
--
-- ─── POR QUÉ NO CAMBIA EL ORDEN DE BLOQUEOS ─────────────────────────────────
-- El GUC de identidad obliga a fijarlo antes de leer (set_config local). En la
-- resolución de sesión de cada petición va en el MISMO mensaje que la
-- sentencia de siempre (dos sentencias, una transacción implícita, una ida y
-- vuelta), así que sigue tomando UN solo bloqueo de fila, el de `vt_session`,
-- durante lo mismo que antes; el `set_config` es un SELECT sin bloqueos.
-- Medido en ADR-077.
--
-- ─── ESCRITURAS Y LECTURA ───────────────────────────────────────────────────
-- Un UPDATE/DELETE con WHERE, un RETURNING y un INSERT … ON CONFLICT DO UPDATE
-- también exigen que la fila pase una política de SELECT. Todas las escrituras
-- de la API ya fijan el inquilino de la organización afectada (ADR-076), y la
-- política 1 las cubre. Las claves foráneas no pasan por RLS.
--
-- Idempotente: CREATE OR REPLACE para las funciones; DROP POLICY IF EXISTS antes
-- de cada CREATE POLICY.

BEGIN;

-- Gemela de `vt_current_org()` (0003, VOLATILE desde 0049 por la misma razón:
-- el valor cambia de una transacción a otra y una política no puede quedarse
-- con el anterior).
CREATE OR REPLACE FUNCTION vt_current_identity() RETURNS uuid
LANGUAGE sql VOLATILE AS $$
  SELECT NULLIF(current_setting('vt.identity_id', true), '')::uuid
$$;

COMMENT ON FUNCTION vt_current_identity() IS
  'Identidad de la sesión que el API fija con set_config(''vt.identity_id'', …, true). '
  'NULL si no se fijó: las políticas que la usan no dejan pasar filas (#263, ADR-077).';

DROP POLICY IF EXISTS membership_se_lee_en_el_plano_de_identidad ON membership;

DROP POLICY IF EXISTS membership_se_lee_en_su_organizacion ON membership;
CREATE POLICY membership_se_lee_en_su_organizacion ON membership
  FOR SELECT USING (organization_id = vt_current_org());

DROP POLICY IF EXISTS membership_se_leen_las_propias ON membership;
CREATE POLICY membership_se_leen_las_propias ON membership
  FOR SELECT USING (vt_identity_id = vt_current_identity());

-- Las dos autoridades con subconsulta van en funciones plpgsql de INVOCADOR —no
-- SECURITY DEFINER: corren con los permisos y la RLS de quien consulta
-- (LEARN-040)—. Escritas en línea dentro de la política, PostgreSQL las
-- replanificaba en CADA consulta que toca `membership`: medido, la
-- planificación de la resolución de sesión pasaba de 0,2 ms a 1,0-1,4 ms, y la
-- prueba de carga (50 GET /needs en paralelo) de ~3 s a ~7 s. Una función
-- plpgsql no se integra en el plan: se planifica una vez por conexión.
--
-- VOLATILE, como `vt_current_org()` (0049): leen GUCs que cambian de una
-- transacción a otra.

CREATE OR REPLACE FUNCTION vt_coejecuta_con_el_inquilino(p_organization_id uuid)
RETURNS boolean
LANGUAGE plpgsql VOLATILE AS $$
BEGIN
  IF vt_current_org() IS NULL THEN
    RETURN false;
  END IF;
  -- La dueña escrita aquí, y no confiada a la RLS de `project`: la función
  -- dice por sí sola qué autoriza. La RLS de `project` y de
  -- `project_organization` la aplica además el motor (segunda barrera).
  RETURN EXISTS (
    SELECT 1
      FROM project_organization po
      JOIN project p ON p.id = po.project_id
     WHERE po.organization_id = p_organization_id
       AND p.organization_id = vt_current_org());
END
$$;

COMMENT ON FUNCTION vt_coejecuta_con_el_inquilino(uuid) IS
  '¿Participa esta organización en un proyecto CUYA DUEÑA es el inquilino? '
  'Autoridad de lectura de membresías de co-ejecutoras (VT-M05-RF-004; #263, ADR-077).';

CREATE OR REPLACE FUNCTION vt_alcance_de_plataforma()
RETURNS boolean
LANGUAGE plpgsql VOLATILE AS $$
BEGIN
  -- El GUC sólo declara la intención; la capacidad la comprueba la base.
  IF current_setting('vt.alcance', true) IS DISTINCT FROM 'plataforma'
     OR vt_current_identity() IS NULL THEN
    RETURN false;
  END IF;
  RETURN EXISTS (
    SELECT 1
      FROM platform_admin pa
      JOIN vt_identity vi ON vi.id = pa.vt_identity_id
      JOIN person pe      ON pe.id = vi.person_id
     WHERE pa.vt_identity_id = vt_current_identity()
       AND pe.deactivated_at IS NULL);
END
$$;

COMMENT ON FUNCTION vt_alcance_de_plataforma() IS
  'Verdadero sólo si el API declaró vt.alcance = plataforma Y la identidad de vt.identity_id '
  'administra la plataforma con la persona habilitada (#263, ADR-077).';

DROP POLICY IF EXISTS membership_se_lee_la_de_coejecutoras ON membership;
CREATE POLICY membership_se_lee_la_de_coejecutoras ON membership
  FOR SELECT USING (vt_coejecuta_con_el_inquilino(organization_id));

DROP POLICY IF EXISTS membership_se_lee_en_plataforma ON membership;
CREATE POLICY membership_se_lee_en_plataforma ON membership
  FOR SELECT USING (vt_alcance_de_plataforma());

COMMENT ON TABLE membership IS
  'Membresía identidad-organización-rol (VT-IAM-RF-003). RLS forzada: se ESCRIBE sólo en la '
  'organización del contexto (0073, ADR-076) y se LEE con una autoridad explícita (0075, '
  'ADR-077): el inquilino, la identidad de la sesión (vt.identity_id), las co-ejecutoras de '
  'un proyecto del inquilino, o el alcance de plataforma verificado contra platform_admin. '
  'Jamás DELETE desde runtime (0005).';

COMMIT;
