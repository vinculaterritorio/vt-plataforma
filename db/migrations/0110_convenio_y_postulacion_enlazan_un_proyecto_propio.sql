-- =============================================================================
-- 0110 — un convenio y una postulación sólo enlazan un proyecto de su misma
-- organización (#377, interina I-28).
--
-- Origen: CONTRA de la 0109 (#377). La 0109 dejó estos dos enlaces fuera,
-- medidos como LÍMITE, a la espera de una decisión. La decisión llegó como
-- interina I-28 (`gobernanza/DECISIONES_INTERINAS_2026-10-07.md`): ningún
-- documento de `specs/`, `docs/adr/` ni `data/` dice que un convenio o una
-- postulación ampare el proyecto de OTRA organización, y el API ya lo exige.
-- Sigue el patrón de la 0109 (clave compuesta validando, ventana con recuento
-- que aborta, I-25, postcondición por valores exactos con los disparadores de
-- integridad referencial encendidos) y el de la 0108 (disparador de invocador,
-- sin rama de alcance, I-27).
-- Requisitos: VT-SEC-TEN-001/004 (aislamiento entre organizaciones);
-- VT-M05-RF-011 (proyecto y financiamiento), VT-M06-RF-005 (convenio y
-- proyectos).
--
-- ─── QUÉ HABÍA ──────────────────────────────────────────────────────────────
-- `funding_application.project_id` (0018) y `agreement_project.project_id`
-- (0017) son claves LLANAS a `project (id)`. Medido como `vt_app_runtime` con
-- el inquilino de la empresa C, que NO ve el proyecto de A: C crea SU
-- postulación para el proyecto de A, y vincula el proyecto de A a SU convenio;
-- la base acepta los dos (suite `db/tests/m05-el-hijo-es-de-su-proyecto.sql`,
-- casos `377-P.limite-*` hasta la 0109). La política de escritura de
-- `agreement_project` (0084) sólo mira que el CONVENIO sea de quien escribe.
-- Hoy no es alcanzable por HTTP: `crearPostulacion` (funding.service.ts) y
-- `relacionarProyecto` (agreement.service.ts) comprueban antes el proyecto
-- visible (404), y ninguna ruta cambia `project_id` después.
--
-- ─── CÓMO SE CIERRA CADA UNO ────────────────────────────────────────────────
--   · `funding_application` TIENE `organization_id` NOT NULL: CLAVE COMPUESTA
--     `funding_application_proyecto_misma_organizacion` `(project_id,
--     organization_id)` → `project (id, organization_id)`, sobre
--     `project_id_org_unica` de la 0109. MATCH SIMPLE a propósito: una
--     postulación sin proyecto (`project_id` NULL) sigue valiendo. Ata también
--     al propietario, al superusuario y al lado referenciado.
--   · `agreement_project` NO tiene `organization_id`: la deriva de su
--     convenio. Dos piezas:
--       - las políticas `agreement_project_lo_vincula_la_duena` (INSERT) y
--         `agreement_project_lo_cambia_la_duena` (UPDATE) de la 0084 exigen
--         además, en su WITH CHECK, que el PROYECTO sea de `vt_current_org()`;
--       - el disparador `agreement_project_proyecto_valido`, BEFORE INSERT y
--         BEFORE UPDATE de `agreement_id` o `project_id`, de invocador: el
--         convenio y el proyecto tienen que ser VISIBLES para quien escribe y
--         de la MISMA organización. Es lo que ata al propietario con
--         inquilino y al superusuario, a quienes la política no alcanza
--         (mismo criterio que el ítem de postulación en la 0108). Añadir una
--         columna `organization_id` sería una columna sin origen documental y
--         una segunda fuente de verdad que podría divergir del convenio.
--     El disparador corre ANTES que la política: para la aplicación responde
--     él (23503); la política queda como segunda línea y la suite la mide con
--     el disparador apagado dentro de la transacción.
--
-- Sin rama de alcance (I-27): la RLS de `project` no tiene alcance alguno y ni
-- la clave, ni la política, ni el disparador miran la sesión más allá del
-- inquilino.
--
-- Rechazo: SQLSTATE 23503 y nombre propio
-- (`funding_application_proyecto_misma_organizacion`,
-- `agreement_project_proyecto_valido`); con el disparador apagado, la política
-- (42501, RLS). El mensaje del disparador no distingue «no existe» de «es de
-- otra organización». No se traduce en el API: no es alcanzable (ver arriba);
-- quien escriba sin esas comprobaciones recibe un 500, no un enlace cruzado.
--
-- ─── LAS FILAS QUE YA VIOLAN: SE NOMBRAN Y SE ABORTA (I-25) ─────────────────
-- Una postulación o un vínculo de convenio que YA enlaza un proyecto de otra
-- organización es lo que esta migración prohíbe (eran los dos informativos de
-- D9 del paso 0; para la 0110 son bloqueantes): si hay alguno, aborta y los
-- nombra (sólo identificadores: `title` puede llevar datos personales y no
-- sale), sin corregir ni borrar. Sin `NOT VALID`; el propietario quita el
-- forzado de las cuatro tablas dentro de la transacción, bajo bloqueo
-- exclusivo (LEARN-061/#339): `row_security = off`, `LOCK … ACCESS EXCLUSIVE`
-- con `lock_timeout` de 10 s, `NO FORCE`, recuento, clave validando, políticas,
-- disparador, `FORCE` otra vez, y postcondición sobre el catálogo que aborta
-- por valores exactos (`pg_get_constraintdef`, `convalidated`, acciones,
-- `conindid`, los cuatro disparadores de integridad referencial de cada clave
-- encendidos, `pg_get_expr` de las cuatro políticas, `pg_get_triggerdef`,
-- `tgfoid` y `md5(prosrc)`). Mientras corre, NADIE lee ni escribe proyectos,
-- convenios, sus proyectos ni postulaciones: va RETENIDA (`RETENIDAS.txt`).
--
-- ─── COSTE ACEPTADO ─────────────────────────────────────────────────────────
-- Quien vincule un proyecto a un convenio SIN inquilino (el propietario en un
-- guion) no ve ni el convenio ni el proyecto y es rechazado: fija el
-- inquilino, como en la 0105, la 0107 y la 0108. Mover un proyecto de
-- organización con postulaciones choca además con la clave compuesta (el
-- procedimiento del runbook de la 0109 las incluye).
--
-- ─── LO QUE NO CIERRA ───────────────────────────────────────────────────────
--   · Mover después el CONVENIO o el PROYECTO de organización (superusuario)
--     deja el vínculo `agreement_project` cruzado: el disparador mira sólo lo
--     que se escribe en el vínculo (I-20, igual que la 0105, la 0107 y la
--     0108). Mover la postulación o el proyecto sí lo frena la clave
--     compuesta.
--   · La política de lectura de `agreement_project` y las de DELETE no
--     cambian: leer y desvincular siguen siendo de la dueña del convenio.
--   · La clave llana `funding_application_project_id_fkey` queda redundante
--     y se conserva: con un id inexistente responde ella, con su nombre.
--
-- ─── LO QUE NO SE HACE ──────────────────────────────────────────────────────
-- Ni SECURITY DEFINER, ni BYPASSRLS, ni `USING (true)`, ni GRANT. Ninguna
-- tabla ni columna nueva; las dos políticas se recrean con el mismo nombre,
-- comando y roles.
--
-- ─── CÓMO SE REVIERTE (como dueño de las tablas; no se pierde ningún dato) ──
--   DROP TRIGGER IF EXISTS agreement_project_proyecto_valido ON agreement_project;
--   DROP FUNCTION IF EXISTS vt_agreement_project_proyecto_valido();
--   ALTER TABLE funding_application DROP CONSTRAINT IF EXISTS funding_application_proyecto_misma_organizacion;
--   y recrear `agreement_project_lo_vincula_la_duena` y
--   `agreement_project_lo_cambia_la_duena` con el texto de la 0084.
--   La 0110 se revierte ANTES que la 0109: su clave cuelga de
--   `project_id_org_unica`.
--
-- Idempotente: DROP … IF EXISTS antes de cada alta y CREATE OR REPLACE.
-- =============================================================================

BEGIN;

SET LOCAL row_security = off;
SET LOCAL lock_timeout = '10s';

-- ---------------------------------------------------------------------------
-- 0. Cable trampa: propietario de las cuatro tablas; las cuatro con la RLS
--    habilitada y forzada; las claves de partida (la llana de la postulación,
--    la única de la 0109) exactas; las columnas de la organización NOT NULL; y
--    las dos políticas que se recrean, o con su forma de la 0084 o ya con la
--    de esta migración (dos aplicaciones).
-- ---------------------------------------------------------------------------
DO $propietario$
DECLARE
  ajenas     text;
  sin_forzar text;
  vistas     int;
  pol_084    text := '(EXISTS ( SELECT 1
   FROM agreement a
  WHERE ((a.id = agreement_project.agreement_id) AND (a.organization_id = vt_current_org()))))';
  pol_110    text := '((EXISTS ( SELECT 1
   FROM agreement a
  WHERE ((a.id = agreement_project.agreement_id) AND (a.organization_id = vt_current_org())))) AND (EXISTS ( SELECT 1
   FROM project p
  WHERE ((p.id = agreement_project.project_id) AND (p.organization_id = vt_current_org())))))';
  pol_lee    text := '(EXISTS ( SELECT 1
   FROM agreement a
  WHERE (a.id = agreement_project.agreement_id)))';
BEGIN
  SELECT count(*),
         string_agg(format('%I (de %I)', c.relname, pg_get_userbyid(c.relowner)), ', ' ORDER BY c.relname)
           FILTER (WHERE NOT (pg_has_role(current_user, c.relowner, 'USAGE')
                              OR (SELECT r.rolsuper FROM pg_roles r WHERE r.rolname = current_user))),
         string_agg(c.relname, ', ' ORDER BY c.relname)
           FILTER (WHERE NOT (c.relrowsecurity AND c.relforcerowsecurity))
    INTO vistas, ajenas, sin_forzar
    FROM pg_class c
   WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
     AND c.relname IN ('project', 'funding_application', 'agreement', 'agreement_project');
  IF vistas <> 4 THEN
    RAISE EXCEPTION '0110: faltan tablas: se esperaban cuatro en public y hay %.', vistas;
  END IF;
  IF ajenas IS NOT NULL THEN
    RAISE EXCEPTION USING
      ERRCODE = 'insufficient_privilege',
      MESSAGE = format('0110: %s no es propietario de: %s.', current_user, ajenas),
      HINT    = 'Esta migración quita y repone el forzado de RLS: la aplica el propietario de las '
                'tablas o un superusuario, a mano y con su recibo (runbook de migraciones, §4.2).';
  END IF;
  IF sin_forzar IS NOT NULL THEN
    RAISE EXCEPTION '0110: llegan sin la RLS habilitada y forzada: %. No se aplica sobre una postura distinta de la medida.', sin_forzar;
  END IF;

  IF (SELECT count(*) FROM pg_attribute a
       WHERE a.attname = 'organization_id' AND a.attnotnull AND NOT a.attisdropped
         AND a.attrelid IN ('public.funding_application'::regclass, 'public.agreement'::regclass,
                            'public.project'::regclass)) <> 3 THEN
    RAISE EXCEPTION '0110: organization_id no es NOT NULL en funding_application, agreement y project: la clave MATCH SIMPLE y el disparador no mirarían.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint k
                  WHERE k.conrelid = 'public.funding_application'::regclass AND k.conname = 'funding_application_project_id_fkey'
                    AND pg_get_constraintdef(k.oid) = 'FOREIGN KEY (project_id) REFERENCES project(id)')
     OR NOT EXISTS (SELECT 1 FROM pg_constraint k
                  WHERE k.conrelid = 'public.agreement_project'::regclass AND k.conname = 'agreement_project_project_id_fkey'
                    AND pg_get_constraintdef(k.oid) = 'FOREIGN KEY (project_id) REFERENCES project(id) ON DELETE CASCADE')
     OR NOT EXISTS (SELECT 1 FROM pg_constraint k
                  WHERE k.conrelid = 'public.agreement_project'::regclass AND k.conname = 'agreement_project_agreement_id_fkey'
                    AND pg_get_constraintdef(k.oid) = 'FOREIGN KEY (agreement_id) REFERENCES agreement(id) ON DELETE CASCADE')
     OR NOT EXISTS (SELECT 1 FROM pg_constraint k
                  WHERE k.conrelid = 'public.project'::regclass AND k.conname = 'project_id_org_unica'
                    AND k.contype = 'u' AND pg_get_constraintdef(k.oid) = 'UNIQUE (id, organization_id)') THEN
    RAISE EXCEPTION USING
      MESSAGE = '0110: las claves de partida (funding_application_project_id_fkey, agreement_project_project_id_fkey, agreement_project_agreement_id_fkey, project_id_org_unica) no son las medidas (0017, 0018, 0109).',
      HINT    = 'La 0110 va detrás de la 0109. El recuento supone que todo proyecto apuntado existe (clave llana): si cambiaron, se mide otra vez antes de aplicar.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policy p
                  WHERE p.polrelid = 'public.agreement_project'::regclass AND p.polname = 'agreement_project_lo_vincula_la_duena'
                    AND p.polcmd = 'a' AND p.polpermissive AND p.polroles = '{0}'::oid[] AND p.polqual IS NULL
                    AND pg_get_expr(p.polwithcheck, p.polrelid) IN (pol_084, pol_110))
     OR NOT EXISTS (SELECT 1 FROM pg_policy p
                  WHERE p.polrelid = 'public.agreement_project'::regclass AND p.polname = 'agreement_project_lo_cambia_la_duena'
                    AND p.polcmd = 'w' AND p.polpermissive AND p.polroles = '{0}'::oid[]
                    AND pg_get_expr(p.polqual, p.polrelid) = pol_084
                    AND pg_get_expr(p.polwithcheck, p.polrelid) IN (pol_084, pol_110))
     OR NOT EXISTS (SELECT 1 FROM pg_policy p
                  WHERE p.polrelid = 'public.agreement_project'::regclass AND p.polname = 'agreement_project_se_lee_con_su_convenio'
                    AND p.polcmd = 'r' AND p.polpermissive AND p.polroles = '{0}'::oid[] AND p.polwithcheck IS NULL
                    AND pg_get_expr(p.polqual, p.polrelid) = pol_lee)
     OR NOT EXISTS (SELECT 1 FROM pg_policy p
                  WHERE p.polrelid = 'public.agreement_project'::regclass AND p.polname = 'agreement_project_lo_desvincula_la_duena'
                    AND p.polcmd = 'd' AND p.polpermissive AND p.polroles = '{0}'::oid[] AND p.polwithcheck IS NULL
                    AND pg_get_expr(p.polqual, p.polrelid) = pol_084)
     OR (SELECT count(*) FROM pg_policy p WHERE p.polrelid = 'public.agreement_project'::regclass) <> 4 THEN
    RAISE EXCEPTION '0110: las cuatro políticas de agreement_project no son las de la 0084 (ni, en las de escritura, las de esta migración). Se mide otra vez antes de aplicar.';
  END IF;
END
$propietario$;

LOCK TABLE project, funding_application, agreement, agreement_project
  IN ACCESS EXCLUSIVE MODE;

ALTER TABLE project             NO FORCE ROW LEVEL SECURITY;
ALTER TABLE funding_application NO FORCE ROW LEVEL SECURITY;
ALTER TABLE agreement           NO FORCE ROW LEVEL SECURITY;
ALTER TABLE agreement_project   NO FORCE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- 1. Los datos, mirados de verdad. Sólo identificadores: `title` puede llevar
--    datos personales y no sale en el mensaje.
-- ---------------------------------------------------------------------------
DO $datos$
DECLARE
  n_post    int;
  cuales_p  text;
  n_conv    int;
  cuales_c  text;
  con_proy  int;
  vinculos  int;
BEGIN
  SELECT count(*),
         string_agg(format('postulación %s (organización %s) → proyecto %s (organización %s)',
                           v.id, v.organization_id, v.project_id, v.org_proyecto),
                    '; ' ORDER BY v.id) FILTER (WHERE v.n <= 20)
    INTO n_post, cuales_p
    FROM (SELECT fa.id, fa.organization_id, fa.project_id, p.organization_id AS org_proyecto,
                 row_number() OVER (ORDER BY fa.id) AS n
            FROM funding_application fa JOIN project p ON p.id = fa.project_id
           WHERE p.organization_id <> fa.organization_id) v;

  SELECT count(*),
         string_agg(format('convenio %s (organización %s) → proyecto %s (organización %s)',
                           v.agreement_id, v.org_convenio, v.project_id, v.org_proyecto),
                    '; ' ORDER BY v.agreement_id, v.project_id) FILTER (WHERE v.n <= 20)
    INTO n_conv, cuales_c
    FROM (SELECT ap.agreement_id, a.organization_id AS org_convenio, ap.project_id,
                 p.organization_id AS org_proyecto,
                 row_number() OVER (ORDER BY ap.agreement_id, ap.project_id) AS n
            FROM agreement_project ap
            JOIN agreement a ON a.id = ap.agreement_id
            JOIN project p ON p.id = ap.project_id
           WHERE p.organization_id <> a.organization_id) v;

  IF n_post + n_conv > 0 THEN
    RAISE EXCEPTION USING
      ERRCODE = 'foreign_key_violation',
      MESSAGE = format('0110: %s postulación(es) y %s vínculo(s) de convenio enlazan un proyecto de otra organización.',
                       n_post, n_conv),
      DETAIL  = concat_ws(' | ', cuales_p, cuales_c),
      HINT    = 'No se corrigen ni se borran aquí. Qué hacer con esas filas lo decide el dueño (I-25, I-28). '
                'La migración no aplica nada.';
  END IF;

  SELECT count(*) INTO con_proy FROM funding_application WHERE project_id IS NOT NULL;
  SELECT count(*) INTO vinculos FROM agreement_project;
  RAISE NOTICE '0110: % postulación(es) con proyecto y % vínculo(s) de convenio, ninguno con un proyecto de otra organización',
    con_proy, vinculos;
END
$datos$;

-- ---------------------------------------------------------------------------
-- 2. La clave compuesta de la postulación. Validando, nunca NOT VALID (I-25).
-- ---------------------------------------------------------------------------
ALTER TABLE funding_application DROP CONSTRAINT IF EXISTS funding_application_proyecto_misma_organizacion;
ALTER TABLE funding_application ADD CONSTRAINT funding_application_proyecto_misma_organizacion
  FOREIGN KEY (project_id, organization_id) REFERENCES project (id, organization_id);

COMMENT ON CONSTRAINT funding_application_proyecto_misma_organizacion ON funding_application IS
  'El proyecto de una postulación es de la organización de la postulación: (project_id, organization_id) '
  'contra project (id, organization_id), MATCH SIMPLE (sin proyecto vale). Sin ella otra organización '
  'postulaba con un proyecto ajeno (0110, #377, I-28; VT-SEC-TEN-001).';

-- ---------------------------------------------------------------------------
-- 3. Las dos políticas de escritura del vínculo, con el proyecto propio.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS agreement_project_lo_vincula_la_duena ON agreement_project;
CREATE POLICY agreement_project_lo_vincula_la_duena ON agreement_project
  FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM agreement a
                       WHERE a.id = agreement_id AND a.organization_id = vt_current_org())
              AND EXISTS (SELECT 1 FROM project p
                           WHERE p.id = project_id AND p.organization_id = vt_current_org()));

DROP POLICY IF EXISTS agreement_project_lo_cambia_la_duena ON agreement_project;
CREATE POLICY agreement_project_lo_cambia_la_duena ON agreement_project
  FOR UPDATE
  USING      (EXISTS (SELECT 1 FROM agreement a
                       WHERE a.id = agreement_id AND a.organization_id = vt_current_org()))
  WITH CHECK (EXISTS (SELECT 1 FROM agreement a
                       WHERE a.id = agreement_id AND a.organization_id = vt_current_org())
              AND EXISTS (SELECT 1 FROM project p
                           WHERE p.id = project_id AND p.organization_id = vt_current_org()));

-- ---------------------------------------------------------------------------
-- 4. El disparador del vínculo. De invocador: lee el convenio y el proyecto
--    con la RLS de quien escribe. Sin rama de alcance (I-27).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION vt_agreement_project_proyecto_valido() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1
     FROM public.agreement a
     JOIN public.project p ON p.organization_id = a.organization_id
    WHERE a.id = NEW.agreement_id AND p.id = NEW.project_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El proyecto de este vínculo no existe o no es de la organización del convenio.'
      USING ERRCODE = 'foreign_key_violation',
            TABLE = TG_TABLE_NAME,
            CONSTRAINT = 'agreement_project_proyecto_valido';
  END IF;
  RETURN NEW;
END
$$;

COMMENT ON FUNCTION vt_agreement_project_proyecto_valido() IS
  'Valida AL ESCRIBIR que el convenio y el proyecto de un vínculo existen, son visibles para quien '
  'escribe (invocador: lee con su RLS) y son de la misma organización. Ningún alcance lo abre (I-27). '
  'No es integridad referencial (I-20): mover después el convenio o el proyecto no lo mira '
  '(0110, #377, I-28; VT-SEC-TEN-001).';

DROP TRIGGER IF EXISTS agreement_project_proyecto_valido ON agreement_project;
CREATE TRIGGER agreement_project_proyecto_valido
  BEFORE INSERT OR UPDATE OF agreement_id, project_id ON agreement_project
  FOR EACH ROW
  EXECUTE FUNCTION vt_agreement_project_proyecto_valido();

ALTER TABLE project             FORCE ROW LEVEL SECURITY;
ALTER TABLE funding_application FORCE ROW LEVEL SECURITY;
ALTER TABLE agreement           FORCE ROW LEVEL SECURITY;
ALTER TABLE agreement_project   FORCE ROW LEVEL SECURITY;
-- De aquí al COMMIT nada lee filas de estas tablas.

-- ---------------------------------------------------------------------------
-- 5. Postcondición sobre el catálogo, por VALORES EXACTOS (nada de LIKE).
-- ---------------------------------------------------------------------------
DO $post$
DECLARE
  sin_forzar text;
  pol_084    text := '(EXISTS ( SELECT 1
   FROM agreement a
  WHERE ((a.id = agreement_project.agreement_id) AND (a.organization_id = vt_current_org()))))';
  pol_110    text := '((EXISTS ( SELECT 1
   FROM agreement a
  WHERE ((a.id = agreement_project.agreement_id) AND (a.organization_id = vt_current_org())))) AND (EXISTS ( SELECT 1
   FROM project p
  WHERE ((p.id = agreement_project.project_id) AND (p.organization_id = vt_current_org())))))';
  pol_lee    text := '(EXISTS ( SELECT 1
   FROM agreement a
  WHERE (a.id = agreement_project.agreement_id)))';
BEGIN
  SELECT string_agg(c.relname, ', ' ORDER BY c.relname) INTO sin_forzar
    FROM pg_class c
   WHERE c.relnamespace = 'public'::regnamespace
     AND c.relname IN ('project', 'funding_application', 'agreement', 'agreement_project')
     AND NOT (c.relrowsecurity AND c.relforcerowsecurity);
  IF sin_forzar IS NOT NULL THEN
    RAISE EXCEPTION '0110: postcondición: quedaron sin RLS habilitada y forzada: %.', sin_forzar;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint k
                  WHERE k.conrelid = 'public.funding_application'::regclass
                    AND k.conname = 'funding_application_proyecto_misma_organizacion'
                    AND k.contype = 'f' AND k.convalidated
                    AND k.confrelid = 'public.project'::regclass
                    AND k.confdeltype = 'a' AND k.confupdtype = 'a' AND k.confmatchtype = 's'
                    AND k.conindid = (SELECT u.conindid FROM pg_constraint u
                                       WHERE u.conrelid = 'public.project'::regclass
                                         AND u.conname = 'project_id_org_unica')
                    AND pg_get_constraintdef(k.oid) =
                        'FOREIGN KEY (project_id, organization_id) REFERENCES project(id, organization_id)') THEN
    RAISE EXCEPTION '0110: postcondición: funding_application_proyecto_misma_organizacion no es exactamente (project_id, organization_id) contra project (id, organization_id), validada, MATCH SIMPLE y sin acción.';
  END IF;

  -- Los cuatro disparadores de integridad referencial de cada clave de la
  -- postulación hacia project, internos y encendidos (CONTRA de #377, H-1).
  IF EXISTS (SELECT 1
               FROM pg_constraint k
               LEFT JOIN pg_trigger g ON g.tgconstraint = k.oid
              WHERE k.conrelid = 'public.funding_application'::regclass
                AND k.conname IN ('funding_application_proyecto_misma_organizacion', 'funding_application_project_id_fkey')
              GROUP BY k.oid
             HAVING count(g.oid) <> 4
                 OR count(g.oid) FILTER (WHERE g.tgenabled = 'O' AND g.tgisinternal) <> 4
                 OR count(g.oid) FILTER (WHERE g.tgrelid = k.conrelid) <> 2
                 OR count(g.oid) FILTER (WHERE g.tgrelid = 'public.project'::regclass) <> 2)
     OR (SELECT count(*) FROM pg_constraint k
          WHERE k.conrelid = 'public.funding_application'::regclass
            AND k.conname IN ('funding_application_proyecto_misma_organizacion', 'funding_application_project_id_fkey')) <> 2 THEN
    RAISE EXCEPTION '0110: postcondición: las claves de funding_application hacia project no tienen sus cuatro disparadores de integridad referencial internos y encendidos.';
  END IF;

  IF (SELECT count(*) FROM pg_policy p WHERE p.polrelid = 'public.agreement_project'::regclass) <> 4
     OR NOT EXISTS (SELECT 1 FROM pg_policy p
                  WHERE p.polrelid = 'public.agreement_project'::regclass AND p.polname = 'agreement_project_lo_vincula_la_duena'
                    AND p.polcmd = 'a' AND p.polpermissive AND p.polroles = '{0}'::oid[] AND p.polqual IS NULL
                    AND pg_get_expr(p.polwithcheck, p.polrelid) = pol_110)
     OR NOT EXISTS (SELECT 1 FROM pg_policy p
                  WHERE p.polrelid = 'public.agreement_project'::regclass AND p.polname = 'agreement_project_lo_cambia_la_duena'
                    AND p.polcmd = 'w' AND p.polpermissive AND p.polroles = '{0}'::oid[]
                    AND pg_get_expr(p.polqual, p.polrelid) = pol_084
                    AND pg_get_expr(p.polwithcheck, p.polrelid) = pol_110)
     OR NOT EXISTS (SELECT 1 FROM pg_policy p
                  WHERE p.polrelid = 'public.agreement_project'::regclass AND p.polname = 'agreement_project_lo_desvincula_la_duena'
                    AND p.polcmd = 'd' AND p.polpermissive AND p.polroles = '{0}'::oid[] AND p.polwithcheck IS NULL
                    AND pg_get_expr(p.polqual, p.polrelid) = pol_084)
     OR NOT EXISTS (SELECT 1 FROM pg_policy p
                  WHERE p.polrelid = 'public.agreement_project'::regclass AND p.polname = 'agreement_project_se_lee_con_su_convenio'
                    AND p.polcmd = 'r' AND p.polpermissive AND p.polroles = '{0}'::oid[] AND p.polwithcheck IS NULL
                    AND pg_get_expr(p.polqual, p.polrelid) = pol_lee) THEN
    RAISE EXCEPTION '0110: postcondición: las cuatro políticas de agreement_project no son exactamente las escritas (la de alta y la de cambio exigen el proyecto propio).';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger t
                  WHERE t.tgrelid = 'public.agreement_project'::regclass
                    AND t.tgname = 'agreement_project_proyecto_valido' AND NOT t.tgisinternal
                    AND t.tgenabled = 'O'
                    AND t.tgfoid = 'public.vt_agreement_project_proyecto_valido()'::regprocedure
                    AND pg_get_triggerdef(t.oid) =
                        'CREATE TRIGGER agreement_project_proyecto_valido BEFORE INSERT OR UPDATE OF agreement_id, project_id ON public.agreement_project FOR EACH ROW EXECUTE FUNCTION vt_agreement_project_proyecto_valido()') THEN
    RAISE EXCEPTION '0110: postcondición: el disparador agreement_project_proyecto_valido no existe, está apagado o no es exactamente el escrito.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_proc p
                  WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'vt_agreement_project_proyecto_valido'
                    AND p.pronargs = 0 AND p.prorettype = 'trigger'::regtype
                    AND p.prolang = (SELECT oid FROM pg_language WHERE lanname = 'plpgsql')
                    AND NOT p.prosecdef AND p.proconfig IS NULL
                    AND md5(p.prosrc) = '00bed7d211ee552f78c078ef17ce0ba6') THEN
    RAISE EXCEPTION '0110: postcondición: la función vt_agreement_project_proyecto_valido no es exactamente la escrita (cuerpo o forma).';
  END IF;
END
$post$;

COMMIT;
