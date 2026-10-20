-- =============================================================================
-- 0118 — postula la universidad: la persona estudiante figura por el nombre que
--        escribe su universidad, ese nombre no se reescribe, y retirarse lo
--        borra (#314 grupo 2, decisión del dueño D-20.1, que reemplaza la
--        guarda de la interina I-30).
--
-- ─── DE DÓNDE SALE ──────────────────────────────────────────────────────────
-- D-20.1 (`gobernanza/DECISIONES_DUENO_2026-10-20.md`): «Postula la
-- universidad»: un `gestor_institucional` de una organización `universidad`
-- postula a SU estudiante a una oportunidad publicada por otra organización.
-- Lo demás de I-30 se mantiene (0111: identidad y contenido inmutables, cada
-- parte su transición; la empresa no ve el nombre antes de seleccionar; la
-- portabilidad no saca datos personales ajenos). Y el acta del 15-10
-- (`gobernanza/gates/CONCILIO_2026-10-15_ACTA_355_314.md`, §2) dejó escrito
-- para la pieza que abra la postulación: «retirarse anonimiza» (Ley 21.719).
-- Requisitos: VT-M07-RF-005 (postular), VT-M07-RF-009 (dos partes y no más),
-- VT-SEC-TEN-001/004.
--
-- ─── POR QUÉ UN NOMBRE Y NO UNA `person` ─────────────────────────────────────
-- La estudiante NO tiene cuenta: no existe el rol de estudiante (0019, «NO
-- EXISTE EL ROL ESTUDIANTE»). `applicant_person_id` exige una fila de `person`,
-- y crearla a partir de lo que escribe un tercero sería inventar una identidad
-- que la plataforma no puede autenticar, en una tabla sin RLS y sin camino de
-- supresión. La migración 0021 ya resolvió el mismo caso en
-- `training_enrollment` con `person_label` («se guarda a quién inscribió la
-- institución, no se inventa una identidad»). Aquí, lo mismo:
--   · `applicant_label` (text, nullable): el nombre de la persona estudiante,
--     tal como lo escribe su universidad. Es un dato personal (CL-2) sin
--     identidad que lo alcance (`inventario-personal.ts`, «sin-identidad»).
--   · `applicant_person_id` deja de ser NOT NULL: una postulación de
--     universidad no tiene `person`. Las filas que ya tienen persona (las de
--     #364, «postula la persona de la sesión») se conservan tal cual.
--   · CHECK `internship_application_postulante_dicha`: toda postulación dice
--     quién postula (persona o nombre), salvo una `retirada`, que puede
--     haberse anonimizado.
--   · CHECK `internship_application_nombre_dicho`: el nombre, si está, tiene
--     de 2 a 120 caracteres sin contar los espacios de los extremos.
--   · UNIQUE parcial `internship_application_nombre_unico`: una universidad no
--     postula dos veces el mismo nombre (sin distinguir mayúsculas ni
--     espacios repetidos) a la misma oportunidad. Es el gemelo de
--     `internship_application_unica` (0019), que sigue para las filas con
--     persona. Dos estudiantes homónimas de la misma universidad a la misma
--     oportunidad chocan: LÍMITE escrito; el API le pide que las distinga.
--
-- ─── EL DISPARADOR DE LA 0111, AMPLIADO ─────────────────────────────────────
-- `vt_internship_application_cada_parte()` se reescribe (CREATE OR REPLACE; el
-- disparador `internship_application_cada_parte_su_transicion` no cambia):
--   · `applicant_label` entra en las columnas INMUTABLES (23514
--     `internship_application_inmutable`): ni quien publica ni la postulante
--     reescriben el nombre. Sin esto la política de la 0019 (WITH CHECK con OR
--     hacia la dueña de la oportunidad) y el UPDATE de toda la tabla dejaban a
--     la empresa reescribirlo.
--   · ÚNICA excepción, la anonimización al retirarse: en la MISMA escritura
--     que pasa de `postulada` o `seleccionada` a `retirada`,
--     `applicant_label`, `applicant_person_id` y `motivation` pueden pasar a
--     NULL —sólo a NULL, nunca a otro valor—. Quién puede retirar no cambia: la
--     organización POSTULANTE (42501
--     `internship_application_cada_parte_su_transicion` para cualquier otra;
--     quien publica que intente «retirar y borrar» choca ahí).
--   · Todo lo demás de la 0111, igual: el alta sólo la da la postulante, en
--     `postulada`, sobre una oportunidad que ve, sin sello, con `created_at =
--     now()` y `registered_by` = la identidad de la sesión; seleccionar y
--     descartar, quien publica.
--
-- ─── LO QUE NO CIERRA ───────────────────────────────────────────────────────
--   · Que quien da de alta sea `gestor_institucional` de una `universidad` NO
--     lo mira la base: lo impone el API (`PolicyGuard`, `internship.apply`, y
--     `registrarPostulacion`). La base sigue exigiendo lo de la 0111 (la
--     organización del inquilino es la postulante y la identidad es la de la
--     sesión). Ponerlo en la base obligaría a reescribir los fixtures de siete
--     ficheros de prueba que siembran postulaciones desde empresas; queda como
--     segunda barrera pendiente, escrita en la entrega de #314 g2.
--   · Que no se postule a una oportunidad de la propia organización tampoco lo
--     mira la base (la 0111 lo admite: «las dos partes son A»); lo frena el API
--     (409).
--   · El consentimiento de la persona estudiante y los menores de edad: TBD del
--     dueño (D-20.1, «Lo que la decisión no resuelve»; P-04).
--   · Lectura: la política de la 0019 no cambia. Que la empresa no reciba el
--     nombre antes de seleccionar lo sigue haciendo el API
--     (`listarPostulaciones`), como en la 0111.
--
-- ─── LAS FILAS QUE YA HAY ───────────────────────────────────────────────────
-- Ninguna se toca. Las tres CHECK y el índice se validan sobre la tabla
-- entera al crearse: con `applicant_person_id` NOT NULL hasta aquí y
-- `applicant_label` recién nacida (todo NULL), ninguna fila puede violarlas;
-- si alguna lo hiciera, la creación aborta la migración entera.
--
-- ─── CANDADO ────────────────────────────────────────────────────────────────
-- ACCESS EXCLUSIVE sobre `internship_application` (ALTER TABLE), con
-- `lock_timeout` de 10 s: mientras dura nadie lee ni escribe postulaciones. No
-- lee `membership` ni `internship_opportunity`. Va RETENIDA (`RETENIDAS.txt`).
--
-- ─── ORDEN CON EL API ───────────────────────────────────────────────────────
-- ANTES que el API de #314 g2: ese API lee y escribe `applicant_label`; sin la
-- 0118, listar postulaciones da 500. El API anterior funciona igual sobre la
-- base migrada (no nombra la columna; `applicant_person_id` sigue
-- escribiéndose donde la escribía).
--
-- ─── LO QUE NO SE HACE ──────────────────────────────────────────────────────
-- Ni SECURITY DEFINER, ni BYPASSRLS, ni `USING (true)`, ni GRANT ni REVOKE
-- (`vt_app_runtime` ya tiene INSERT y UPDATE de la tabla entera, 0019:273; la
-- columna nueva los hereda). Ninguna política nueva o cambiada.
--
-- ─── CÓMO SE REVIERTE (como dueño de la tabla) ──────────────────────────────
-- Sólo si ninguna fila tiene `applicant_person_id` NULL (si las hay, revertir
-- PIERDE el nombre de esas estudiantes: decisión del dueño):
--   DROP INDEX IF EXISTS internship_application_nombre_unico;
--   ALTER TABLE internship_application
--     DROP CONSTRAINT IF EXISTS internship_application_postulante_dicha,
--     DROP CONSTRAINT IF EXISTS internship_application_nombre_dicho,
--     ALTER COLUMN applicant_person_id SET NOT NULL,
--     DROP COLUMN IF EXISTS applicant_label;
--   y volver a aplicar el cuerpo de la función de la 0111 (su postcondición
--   comprueba el md5).
--
-- Idempotente: ADD COLUMN IF NOT EXISTS, restricciones e índice sólo si no
-- existen, CREATE OR REPLACE. El cable trampa admite la postura de la 0111 o
-- la que deja esta misma migración, y nada más.
--
-- AVISO a quien vuelva a aplicar la 0111 sobre una base con la 0118: su cable
-- trampa aborta (mide trece columnas y aquí hay catorce). Es lo que se quiere:
-- la 0111 ya no describe la tabla.
-- =============================================================================

BEGIN;

SET LOCAL row_security = off;
SET LOCAL lock_timeout = '10s';

-- ---------------------------------------------------------------------------
-- 0. Cable trampa: propietario y RLS; la política de la 0019, única y exacta;
--    las columnas de la 0111 (o las de esta migración, segunda aplicación); el
--    disparador de la 0111, único, con su cuerpo de la 0111 o el de aquí.
-- ---------------------------------------------------------------------------
DO $propietario$
DECLARE
  dueno    text;
  forzada  boolean;
  columnas text;
  cuerpo   text;
  pol_019  text := '((applicant_organization_id = vt_current_org()) OR (EXISTS ( SELECT 1
   FROM internship_opportunity o
  WHERE ((o.id = internship_application.opportunity_id) AND (o.organization_id = vt_current_org())))))';
BEGIN
  SELECT pg_get_userbyid(c.relowner), c.relrowsecurity AND c.relforcerowsecurity
    INTO dueno, forzada
    FROM pg_class c
   WHERE c.oid = to_regclass('public.internship_application');
  IF dueno IS NULL THEN
    RAISE EXCEPTION '0118: falta la tabla internship_application (0019).';
  END IF;
  IF NOT (pg_has_role(current_user, dueno, 'USAGE')
          OR (SELECT r.rolsuper FROM pg_roles r WHERE r.rolname = current_user)) THEN
    RAISE EXCEPTION USING
      ERRCODE = 'insufficient_privilege',
      MESSAGE = format('0118: %s no es propietario de internship_application (es de %s).', current_user, dueno),
      HINT    = 'La aplica el propietario de la tabla o un superusuario (runbook de migraciones, §4.2).';
  END IF;
  IF NOT forzada THEN
    RAISE EXCEPTION '0118: internship_application llega sin la RLS habilitada y forzada. No se aplica sobre una postura distinta de la medida.';
  END IF;

  SELECT string_agg(a.attname, ',' ORDER BY a.attnum) INTO columnas
    FROM pg_attribute a
   WHERE a.attrelid = 'public.internship_application'::regclass AND a.attnum > 0 AND NOT a.attisdropped;
  IF columnas NOT IN (
       'id,opportunity_id,applicant_person_id,applicant_organization_id,registered_by,motivation,status,selected_by,selected_at,assignable,rejected_reason,created_at,updated_at',
       'id,opportunity_id,applicant_person_id,applicant_organization_id,registered_by,motivation,status,selected_by,selected_at,assignable,rejected_reason,created_at,updated_at,applicant_label') THEN
    RAISE EXCEPTION USING
      MESSAGE = format('0118: las columnas de internship_application no son las medidas (0019/0111, o ya las de la 0118): %s.', columnas),
      HINT    = 'Una columna nueva tiene que clasificarse antes: inmutable, parte de la transición o contabilidad.';
  END IF;

  IF (SELECT count(*) FROM pg_policy p WHERE p.polrelid = 'public.internship_application'::regclass) <> 1
     OR NOT EXISTS (SELECT 1 FROM pg_policy p
                  WHERE p.polrelid = 'public.internship_application'::regclass AND p.polname = 'internship_application_partes'
                    AND p.polcmd = '*' AND p.polpermissive AND p.polroles = '{0}'::oid[]
                    AND pg_get_expr(p.polqual, p.polrelid) = pol_019
                    AND pg_get_expr(p.polwithcheck, p.polrelid) = pol_019) THEN
    RAISE EXCEPTION '0118: la política de internship_application no es la única de la 0019 (internship_application_partes). Se mide otra vez antes de aplicar.';
  END IF;

  IF (SELECT count(*) FROM pg_trigger t
       WHERE t.tgrelid = 'public.internship_application'::regclass AND NOT t.tgisinternal) <> 1
     OR NOT EXISTS (SELECT 1 FROM pg_trigger t
                  WHERE t.tgrelid = 'public.internship_application'::regclass
                    AND t.tgname = 'internship_application_cada_parte_su_transicion' AND t.tgenabled = 'O'
                    AND t.tgfoid = to_regprocedure('public.vt_internship_application_cada_parte()')) THEN
    RAISE EXCEPTION '0118: internship_application no tiene exactamente el disparador de la 0111. Se mide otra vez antes de aplicar.';
  END IF;
  SELECT md5(p.prosrc) INTO cuerpo FROM pg_proc p
   WHERE p.oid = to_regprocedure('public.vt_internship_application_cada_parte()');
  IF cuerpo NOT IN ('c54374474dd4822ba0365e3ccfdc9474', 'f6adfce44cf93a35f3d892c7095891e3') THEN
    RAISE EXCEPTION '0118: el cuerpo de vt_internship_application_cada_parte no es el de la 0111 ni el de la 0118 (md5 %). Se mide otra vez antes de aplicar.', cuerpo;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint k
                  WHERE k.conrelid = 'public.internship_application'::regclass AND k.conname = 'internship_application_unica'
                    AND pg_get_constraintdef(k.oid) = 'UNIQUE (opportunity_id, applicant_person_id)') THEN
    RAISE EXCEPTION '0118: falta la UNIQUE internship_application_unica de la 0019 o no es la medida.';
  END IF;
END
$propietario$;

-- ---------------------------------------------------------------------------
-- 1. La columna, las restricciones y el índice.
-- ---------------------------------------------------------------------------
LOCK TABLE internship_application IN ACCESS EXCLUSIVE MODE;

ALTER TABLE internship_application ADD COLUMN IF NOT EXISTS applicant_label text;
ALTER TABLE internship_application ALTER COLUMN applicant_person_id DROP NOT NULL;

COMMENT ON COLUMN internship_application.applicant_label IS
  'Nombre de la persona estudiante, tal como lo escribe la universidad que la postula (D-20.1, #314 g2). '
  'Dato personal (CL-2) sin identidad que lo alcance: la estudiante no tiene cuenta. Inmutable salvo '
  'al retirarse, que lo borra (0118). La organización que publica lo recibe sólo al seleccionar (API).';

DO $restricciones$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = 'public.internship_application'::regclass
                    AND conname = 'internship_application_nombre_dicho') THEN
    ALTER TABLE internship_application ADD CONSTRAINT internship_application_nombre_dicho
      CHECK (applicant_label IS NULL OR length(btrim(applicant_label)) BETWEEN 2 AND 120);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = 'public.internship_application'::regclass
                    AND conname = 'internship_application_postulante_dicha') THEN
    ALTER TABLE internship_application ADD CONSTRAINT internship_application_postulante_dicha
      CHECK (status = 'retirada' OR applicant_person_id IS NOT NULL OR applicant_label IS NOT NULL);
  END IF;
END
$restricciones$;

CREATE UNIQUE INDEX IF NOT EXISTS internship_application_nombre_unico
  ON internship_application (opportunity_id, applicant_organization_id,
                             lower(regexp_replace(btrim(applicant_label), '\s+', ' ', 'g')))
  WHERE applicant_label IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 2. El disparador de la 0111, con el nombre inmutable y la anonimización al
--    retirarse. De invocador, sin rama de alcance (I-27), como en la 0111.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION vt_internship_application_cada_parte() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  org      uuid := public.vt_current_org();
  publica  boolean;
  postula  boolean;
  -- 0118: retirarse puede borrar la persona, el nombre y la motivación, en la
  -- misma escritura y sólo a NULL. Quién retira lo decide la rama de abajo.
  anonimiza boolean := TG_OP = 'UPDATE' AND NEW.status = 'retirada'
                       AND OLD.status IN ('postulada', 'seleccionada');
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.opportunity_id IS DISTINCT FROM OLD.opportunity_id
       OR (NEW.applicant_person_id IS DISTINCT FROM OLD.applicant_person_id
           AND NOT (anonimiza AND NEW.applicant_person_id IS NULL))
       OR (NEW.applicant_label IS DISTINCT FROM OLD.applicant_label
           AND NOT (anonimiza AND NEW.applicant_label IS NULL))
       OR NEW.applicant_organization_id IS DISTINCT FROM OLD.applicant_organization_id
       OR NEW.registered_by IS DISTINCT FROM OLD.registered_by
       OR (NEW.motivation IS DISTINCT FROM OLD.motivation
           AND NOT (anonimiza AND NEW.motivation IS NULL))
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'La identidad y el contenido de una postulación no se cambian.'
        USING ERRCODE = 'check_violation',
              TABLE = TG_TABLE_NAME,
              CONSTRAINT = 'internship_application_inmutable';
    END IF;
    IF NEW.status IS NOT DISTINCT FROM OLD.status
       AND NEW.selected_by IS NOT DISTINCT FROM OLD.selected_by
       AND NEW.selected_at IS NOT DISTINCT FROM OLD.selected_at
       AND NEW.rejected_reason IS NOT DISTINCT FROM OLD.rejected_reason THEN
      RETURN NEW;
    END IF;
  END IF;

  postula := org IS NOT NULL AND NEW.applicant_organization_id = org;
  publica := org IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.internship_opportunity o
     WHERE o.id = NEW.opportunity_id AND o.organization_id = org);

  IF TG_OP = 'INSERT' THEN
    IF postula AND NEW.status = 'postulada'
       AND NEW.registered_by IS NOT NULL AND NEW.registered_by = public.vt_current_identity()
       AND NEW.selected_by IS NULL AND NEW.selected_at IS NULL AND NEW.rejected_reason IS NULL
       AND NEW.created_at = now()
       AND EXISTS (SELECT 1 FROM public.internship_opportunity o WHERE o.id = NEW.opportunity_id) THEN
      RETURN NEW;
    END IF;
  ELSIF OLD.status = 'postulada' AND NEW.status = 'seleccionada' AND publica
        AND NEW.selected_by IS NOT NULL AND NEW.selected_by = public.vt_current_identity()
        AND NEW.selected_at = now() THEN
    RETURN NEW;
  ELSIF OLD.status IN ('postulada', 'seleccionada') AND NEW.status = 'descartada' AND publica THEN
    RETURN NEW;
  ELSIF OLD.status IN ('postulada', 'seleccionada') AND NEW.status = 'retirada' AND postula THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Esta organización no puede dejar la postulación en ese estado.'
    USING ERRCODE = 'insufficient_privilege',
          TABLE = TG_TABLE_NAME,
          CONSTRAINT = 'internship_application_cada_parte_su_transicion';
END
$$;

COMMENT ON FUNCTION vt_internship_application_cada_parte() IS
  'Una postulación a práctica no se reescribe (identidad, nombre de la estudiante y contenido inmutables) '
  'y cada parte sólo hace su transición: quien publica selecciona o descarta, la postulante se retira '
  '(y al retirarse puede borrar persona, nombre y motivación, sólo a NULL) y es la única que da de alta, '
  'sobre una oportunidad que ve. De invocador; ningún alcance lo abre (I-27). Sin inquilino nadie es '
  'parte (0111 y 0118, #314 g2, I-30 y D-20.1; VT-M07-RF-005/006/009).';

-- ---------------------------------------------------------------------------
-- 3. Postcondición sobre el catálogo, por VALORES EXACTOS (nada de LIKE).
-- ---------------------------------------------------------------------------
DO $post$
DECLARE
  pol_019 text := '((applicant_organization_id = vt_current_org()) OR (EXISTS ( SELECT 1
   FROM internship_opportunity o
  WHERE ((o.id = internship_application.opportunity_id) AND (o.organization_id = vt_current_org())))))';
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_class c WHERE c.oid = 'public.internship_application'::regclass
                    AND c.relrowsecurity AND c.relforcerowsecurity) THEN
    RAISE EXCEPTION '0118: postcondición: internship_application quedó sin RLS habilitada y forzada.';
  END IF;

  IF (SELECT string_agg(a.attname, ',' ORDER BY a.attnum) FROM pg_attribute a
       WHERE a.attrelid = 'public.internship_application'::regclass AND a.attnum > 0 AND NOT a.attisdropped)
     IS DISTINCT FROM 'id,opportunity_id,applicant_person_id,applicant_organization_id,registered_by,motivation,status,selected_by,selected_at,assignable,rejected_reason,created_at,updated_at,applicant_label'
     OR NOT EXISTS (SELECT 1 FROM pg_attribute a
                     WHERE a.attrelid = 'public.internship_application'::regclass AND a.attname = 'applicant_label'
                       AND a.atttypid = 'text'::regtype AND NOT a.attnotnull AND NOT a.atthasdef)
     OR EXISTS (SELECT 1 FROM pg_attribute a
                 WHERE a.attrelid = 'public.internship_application'::regclass AND a.attname = 'applicant_person_id'
                   AND a.attnotnull) THEN
    RAISE EXCEPTION '0118: postcondición: las columnas de internship_application no son las catorce escritas, applicant_label no es text nullable sin valor por defecto, o applicant_person_id sigue NOT NULL.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint k
                  WHERE k.conrelid = 'public.internship_application'::regclass AND k.conname = 'internship_application_nombre_dicho'
                    AND k.convalidated
                    AND pg_get_constraintdef(k.oid) = 'CHECK (((applicant_label IS NULL) OR ((length(btrim(applicant_label)) >= 2) AND (length(btrim(applicant_label)) <= 120))))')
     OR NOT EXISTS (SELECT 1 FROM pg_constraint k
                  WHERE k.conrelid = 'public.internship_application'::regclass AND k.conname = 'internship_application_postulante_dicha'
                    AND k.convalidated
                    AND pg_get_constraintdef(k.oid) = 'CHECK (((status = ''retirada''::text) OR (applicant_person_id IS NOT NULL) OR (applicant_label IS NOT NULL)))') THEN
    RAISE EXCEPTION '0118: postcondición: las CHECK internship_application_nombre_dicho o internship_application_postulante_dicha no existen, no están validadas o no son las escritas.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
                  WHERE i.indrelid = 'public.internship_application'::regclass
                    AND c.relname = 'internship_application_nombre_unico' AND i.indisunique AND i.indisvalid
                    AND pg_get_indexdef(i.indexrelid) =
                        'CREATE UNIQUE INDEX internship_application_nombre_unico ON public.internship_application USING btree (opportunity_id, applicant_organization_id, lower(regexp_replace(btrim(applicant_label), ''\s+''::text, '' ''::text, ''g''::text))) WHERE (applicant_label IS NOT NULL)') THEN
    RAISE EXCEPTION '0118: postcondición: el índice internship_application_nombre_unico no existe, no es único o válido, o no es el escrito.';
  END IF;

  IF (SELECT count(*) FROM pg_policy p WHERE p.polrelid = 'public.internship_application'::regclass) <> 1
     OR NOT EXISTS (SELECT 1 FROM pg_policy p
                  WHERE p.polrelid = 'public.internship_application'::regclass AND p.polname = 'internship_application_partes'
                    AND p.polcmd = '*' AND p.polpermissive AND p.polroles = '{0}'::oid[]
                    AND pg_get_expr(p.polqual, p.polrelid) = pol_019
                    AND pg_get_expr(p.polwithcheck, p.polrelid) = pol_019) THEN
    RAISE EXCEPTION '0118: postcondición: la política de internship_application no es exactamente la única de la 0019.';
  END IF;

  IF (SELECT count(*) FROM pg_trigger t
       WHERE t.tgrelid = 'public.internship_application'::regclass AND NOT t.tgisinternal) <> 1
     OR NOT EXISTS (SELECT 1 FROM pg_trigger t
                  WHERE t.tgrelid = 'public.internship_application'::regclass
                    AND t.tgname = 'internship_application_cada_parte_su_transicion' AND NOT t.tgisinternal
                    AND t.tgenabled = 'O'
                    AND t.tgfoid = 'public.vt_internship_application_cada_parte()'::regprocedure
                    AND pg_get_triggerdef(t.oid) =
                        'CREATE TRIGGER internship_application_cada_parte_su_transicion BEFORE INSERT OR UPDATE ON public.internship_application FOR EACH ROW EXECUTE FUNCTION vt_internship_application_cada_parte()') THEN
    RAISE EXCEPTION '0118: postcondición: el disparador internship_application_cada_parte_su_transicion no existe, está apagado, no es el único de usuario o no es exactamente el de la 0111.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_proc p
                  WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'vt_internship_application_cada_parte'
                    AND p.pronargs = 0 AND p.prorettype = 'trigger'::regtype
                    AND p.prolang = (SELECT oid FROM pg_language WHERE lanname = 'plpgsql')
                    AND NOT p.prosecdef AND p.proconfig IS NULL
                    AND md5(p.prosrc) = 'f6adfce44cf93a35f3d892c7095891e3') THEN
    RAISE EXCEPTION '0118: postcondición: la función vt_internship_application_cada_parte no es exactamente la escrita (cuerpo o forma).';
  END IF;
END
$post$;

COMMIT;
