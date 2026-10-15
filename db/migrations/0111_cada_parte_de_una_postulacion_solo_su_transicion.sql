-- =============================================================================
-- 0111 — una postulación a práctica no se reescribe, y cada parte sólo hace
-- su transición (#314 grupo 2, interina I-30).
--
-- Origen: CONTRA del concilio del 15-10-2026
-- (`gobernanza/gates/CONCILIO_2026-10-15_ACTA_355_314.md`, §2). Aunque la ruta
-- de postular queda cerrada (403) hasta que el dueño decida quién postula, la
-- base no resistía a las dos partes que sí escriben.
-- Requisitos: VT-SEC-TEN-001/004 (aislamiento entre organizaciones);
-- VT-M07-RF-005 (postular), VT-M07-RF-006 (seleccionar con sello humano),
-- VT-M07-RF-009 (dos partes y no más).
--
-- ─── QUÉ HABÍA ──────────────────────────────────────────────────────────────
-- `internship_application_partes` (0019:247) es una política de TODOS los
-- comandos con `WITH CHECK (applicant_organization_id = vt_current_org() OR
-- <la oportunidad es de vt_current_org()>)`, y `vt_app_runtime` tiene
-- `UPDATE` sobre la tabla entera (0019:273). Medido como `vt_app_runtime`
-- (suite `db/tests/m07-cada-parte-su-transicion.sql`, hasta la 0110):
--   · la organización que PUBLICA reescribe `applicant_person_id` o
--     `motivation` de una postulación ajena, y da de ALTA una postulación a
--     nombre de otra organización y de cualquier persona;
--   · la organización POSTULANTE se marca `seleccionada` a sí misma (con un
--     sello cualquiera) o nace ya `seleccionada`, y desde ahí se asigna;
--   · cualquiera de las dos reescribe el sello (`selected_by`) o el motivo de
--     descarte de una decisión ya tomada.
-- Por HTTP sólo era alcanzable lo que las rutas escriben: el servicio
-- (`internship.service.ts`) comprueba la parte antes de seleccionar o
-- descartar y escribe la postulante de la sesión (#364). La base era la
-- única barrera para todo lo demás, y no ponía ninguna.
--
-- ─── CÓMO SE CIERRA ─────────────────────────────────────────────────────────
-- Un disparador, `internship_application_cada_parte_su_transicion`, BEFORE
-- INSERT OR UPDATE, FOR EACH ROW, de INVOCADOR (lee la oportunidad con la RLS
-- de quien escribe; sin rama de alcance, I-27):
--   · UPDATE: son INMUTABLES `id`, `opportunity_id`, `applicant_person_id`,
--     `applicant_organization_id`, `registered_by`, `motivation` y
--     `created_at` (23514, `internship_application_inmutable`). Para todos,
--     también el propietario y el superusuario: corregirlas es un acto a mano
--     que apaga el disparador y deja constancia.
--   · UPDATE que cambia `status`, `selected_by`, `selected_at` o
--     `rejected_reason`: sólo vale una de estas transiciones, y sólo para su
--     parte (42501, `internship_application_cada_parte_su_transicion`):
--       postulada → seleccionada                quien PUBLICA la oportunidad
--       postulada | seleccionada → descartada   quien PUBLICA
--       postulada | seleccionada → retirada     la organización POSTULANTE
--     Cualquier otra (incluido reescribir el sello o el motivo sin cambiar de
--     estado, o volver a `postulada`) se rechaza. Los estados de partida son
--     los que el servicio admite hoy: seleccionar exige `postulada`
--     (`seleccionarPostulacion`); descartar admitía cualquiera y desde esta
--     pieza exige `postulada` o `seleccionada` (`descartarPostulacion`, 409).
--     Retirarse no tiene ruta: la base lo deja a la postulante para cuando el
--     dueño abra la postulación (y con él, el anonimizado de la Ley 21.719,
--     que queda escrito en el acta para esa pieza).
--     Una postulación seleccionada y ASIGNADA no se descarta ni se retira: la
--     clave compuesta de `internship_assignment` (0019) lo impide igual.
--   · INSERT: sólo la organización POSTULANTE (`applicant_organization_id =
--     vt_current_org()`), sobre una oportunidad que VE (propia o publicada),
--     en `postulada`, sin sello ni motivo de descarte (`selected_by`,
--     `selected_at`, `rejected_reason` nulos), con `created_at = now()` (no se
--     retrofecha) y con `registered_by` NO nulo e igual a la identidad de la
--     sesión (`vt_current_identity()`, 0075; el API la fija con
--     `withIdentityContext`, como en la 0089). Quien publica ya no da de alta
--     a nombre de otra, y nadie firma el alta con la identidad de otro.
--   · Seleccionar exige además `selected_by` NO nulo e igual a la identidad de
--     la sesión, y `selected_at = now()`: el sello humano (RF-006) es de quien
--     selecciona, no un valor que se escribe (CONTRA de la 0111, H1).
-- Sin inquilino nadie es parte, y sin identidad nadie da de alta ni
-- selecciona: el propietario y el superusuario sin `vt.organization_id` (y
-- `vt.identity_id`) no lo hacen (ver COSTE).
--
-- Rechazo: SQLSTATE y nombre propio en `CONSTRAINT` (23514
-- `internship_application_inmutable`; 42501
-- `internship_application_cada_parte_su_transicion`). El mensaje no dice qué
-- columna ni qué parte: no es alcanzable por HTTP (el servicio comprueba
-- antes; ver «LO QUE NO SE TRADUCE»).
--
-- ─── LAS FILAS QUE YA VIOLAN: SE NOMBRAN Y SE ABORTA (I-25) ─────────────────
-- Lo que esta migración prohíbe y deja rastro en la fila:
--   · una postulación `seleccionada` cuyo sello (`selected_by`) es una
--     identidad SIN ninguna membresía (vigente o no) en la organización que
--     publica la oportunidad: la seleccionó otra parte;
--   · una postulación cuyo `registered_by` es una identidad SIN ninguna
--     membresía en la organización postulante: la dio de alta otra.
-- Si hay alguna, aborta y las nombra (sólo identificadores: `motivation` y
-- los nombres son datos personales y no salen), sin corregir ni borrar.
-- Lo que no deja rastro (quién descartó, quién retiró, si alguien reescribió
-- la motivación) no se puede contar: LÍMITE escrito, no un cero.
-- El propietario quita el forzado de las tres tablas que lee dentro de la
-- transacción, bajo bloqueo exclusivo (LEARN-061/#339): `row_security = off`,
-- `LOCK … ACCESS EXCLUSIVE` con `lock_timeout` de 10 s, `NO FORCE`, recuento,
-- disparador, `FORCE` otra vez, y postcondición sobre el catálogo que aborta
-- por valores exactos (`pg_get_triggerdef`, `tgfoid`, `md5(prosrc)`, la
-- política de la 0019 intacta y única, las trece columnas medidas). Mientras
-- corre, NADIE lee ni escribe membresías, oportunidades ni postulaciones (las
-- membresías las lee cada petición con sesión): va RETENIDA (`RETENIDAS.txt`).
--
-- ─── COSTE ACEPTADO ─────────────────────────────────────────────────────────
-- Quien escriba una postulación SIN inquilino o, para dar de alta y
-- seleccionar, SIN identidad (el propietario en un guion, o un fixture de
-- prueba) es rechazado: fija el inquilino de la parte que hace el acto y la
-- identidad de quien lo firma, como en la 0105, la 0107, la 0108 y la 0110. Una columna nueva en
-- `internship_application` hace abortar la postcondición de quien vuelva a
-- aplicar esta migración: así no entra sin decidir si es inmutable.
--
-- ─── LO QUE NO CIERRA ───────────────────────────────────────────────────────
--   · Lectura: la política sigue dejando ver la fila entera a las dos partes.
--     Que la empresa no reciba el nombre antes de seleccionar lo hace el API
--     (`listarPostulaciones`, I-30); la base no tiene `person` con RLS.
--   · `updated_at` lo escribe cualquiera de las dos partes (es contabilidad,
--     no contenido).
--   · Borrar la oportunidad (sólo el propietario: la aplicación no tiene
--     DELETE) sigue borrando sus postulaciones en cascada; DELETE no dispara.
--   · Mover la oportunidad de organización (superusuario) cambia quién es
--     «quien publica» de sus postulaciones: el disparador mira al escribir.
--   · El PLAZO de la oportunidad (`applications_close_on`) no lo mira la base:
--     dar de alta con el plazo vencido lo frena sólo el servicio
--     (`registrarPostulacion`, 409; hoy la ruta está cerrada). CONTRA X6.
--   · Que la identidad de la sesión tenga membresía en la parte que actúa no
--     lo mira el disparador (lo garantiza la sesión del API): lo cuenta el
--     recuento de arriba para las filas ya escritas.
--
-- ─── LO QUE NO SE TRADUCE ───────────────────────────────────────────────────
-- Ninguna ruta escribe una columna inmutable, ni una transición ajena:
-- `registrarPostulacion` (cerrada con 403 desde #314 g2) escribe la
-- postulante de la sesión en `postulada`; `seleccionarPostulacion` y
-- `descartarPostulacion` exigen ser quien publica y el estado de partida
-- (409). Quien escriba sin esas comprobaciones recibe un 500, no una
-- postulación reescrita.
--
-- ─── LO QUE NO SE HACE ──────────────────────────────────────────────────────
-- Ni SECURITY DEFINER, ni BYPASSRLS, ni `USING (true)`, ni GRANT ni REVOKE.
-- Ninguna tabla, columna ni política nueva o cambiada.
--
-- ─── CÓMO SE REVIERTE (como dueño de la tabla; no se pierde ningún dato) ────
--   DROP TRIGGER IF EXISTS internship_application_cada_parte_su_transicion ON internship_application;
--   DROP FUNCTION IF EXISTS vt_internship_application_cada_parte();
--
-- Idempotente: DROP TRIGGER IF EXISTS antes del alta y CREATE OR REPLACE.
-- =============================================================================

BEGIN;

SET LOCAL row_security = off;
SET LOCAL lock_timeout = '10s';

-- ---------------------------------------------------------------------------
-- 0. Cable trampa: propietario de las tres tablas; las tres con la RLS
--    habilitada y forzada; la política de la 0019, única y exacta; las trece
--    columnas medidas; los CHECK de estado y de sello exactos; y ningún otro
--    disparador de usuario que el de esta migración (dos aplicaciones).
-- ---------------------------------------------------------------------------
DO $propietario$
DECLARE
  ajenas     text;
  sin_forzar text;
  vistas     int;
  pol_019    text := '((applicant_organization_id = vt_current_org()) OR (EXISTS ( SELECT 1
   FROM internship_opportunity o
  WHERE ((o.id = internship_application.opportunity_id) AND (o.organization_id = vt_current_org())))))';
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
     AND c.relname IN ('internship_application', 'internship_opportunity', 'membership');
  IF vistas <> 3 THEN
    RAISE EXCEPTION '0111: faltan tablas: se esperaban tres en public y hay %.', vistas;
  END IF;
  IF ajenas IS NOT NULL THEN
    RAISE EXCEPTION USING
      ERRCODE = 'insufficient_privilege',
      MESSAGE = format('0111: %s no es propietario de: %s.', current_user, ajenas),
      HINT    = 'Esta migración quita y repone el forzado de RLS: la aplica el propietario de las '
                'tablas o un superusuario, a mano y con su recibo (runbook de migraciones, §4.2).';
  END IF;
  IF sin_forzar IS NOT NULL THEN
    RAISE EXCEPTION '0111: llegan sin la RLS habilitada y forzada: %. No se aplica sobre una postura distinta de la medida.', sin_forzar;
  END IF;

  IF (SELECT string_agg(a.attname, ',' ORDER BY a.attnum) FROM pg_attribute a
       WHERE a.attrelid = 'public.internship_application'::regclass AND a.attnum > 0 AND NOT a.attisdropped)
     IS DISTINCT FROM 'id,opportunity_id,applicant_person_id,applicant_organization_id,registered_by,motivation,status,selected_by,selected_at,assignable,rejected_reason,created_at,updated_at' THEN
    RAISE EXCEPTION USING
      MESSAGE = '0111: las columnas de internship_application no son las trece medidas (0019).',
      HINT    = 'Una columna nueva tiene que clasificarse antes: inmutable, parte de la transición o contabilidad.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint k
                  WHERE k.conrelid = 'public.internship_application'::regclass AND k.conname = 'internship_application_status_check'
                    AND pg_get_constraintdef(k.oid) = 'CHECK ((status = ANY (ARRAY[''postulada''::text, ''seleccionada''::text, ''descartada''::text, ''retirada''::text])))')
     OR NOT EXISTS (SELECT 1 FROM pg_constraint k
                  WHERE k.conrelid = 'public.internship_application'::regclass AND k.conname = 'internship_application_seleccion_humana'
                    AND pg_get_constraintdef(k.oid) = 'CHECK (((status = ''seleccionada''::text) = ((selected_by IS NOT NULL) AND (selected_at IS NOT NULL))))')
     OR NOT EXISTS (SELECT 1 FROM pg_constraint k
                  WHERE k.conrelid = 'public.internship_application'::regclass AND k.conname = 'internship_application_opportunity_id_fkey'
                    AND pg_get_constraintdef(k.oid) = 'FOREIGN KEY (opportunity_id) REFERENCES internship_opportunity(id) ON DELETE CASCADE') THEN
    RAISE EXCEPTION '0111: los estados, el sello o la clave de la oportunidad de internship_application no son los medidos (0019).';
  END IF;

  IF (SELECT count(*) FROM pg_policy p WHERE p.polrelid = 'public.internship_application'::regclass) <> 1
     OR NOT EXISTS (SELECT 1 FROM pg_policy p
                  WHERE p.polrelid = 'public.internship_application'::regclass AND p.polname = 'internship_application_partes'
                    AND p.polcmd = '*' AND p.polpermissive AND p.polroles = '{0}'::oid[]
                    AND pg_get_expr(p.polqual, p.polrelid) = pol_019
                    AND pg_get_expr(p.polwithcheck, p.polrelid) = pol_019) THEN
    RAISE EXCEPTION '0111: la política de internship_application no es la única de la 0019 (internship_application_partes). Se mide otra vez antes de aplicar.';
  END IF;

  IF EXISTS (SELECT 1 FROM pg_trigger t
              WHERE t.tgrelid = 'public.internship_application'::regclass AND NOT t.tgisinternal
                AND t.tgname <> 'internship_application_cada_parte_su_transicion') THEN
    RAISE EXCEPTION '0111: internship_application ya tiene otro disparador de usuario. Se mide otra vez antes de aplicar.';
  END IF;
END
$propietario$;

LOCK TABLE internship_opportunity, internship_application, membership
  IN ACCESS EXCLUSIVE MODE;

ALTER TABLE internship_opportunity NO FORCE ROW LEVEL SECURITY;
ALTER TABLE internship_application NO FORCE ROW LEVEL SECURITY;
ALTER TABLE membership             NO FORCE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- 1. Los datos, mirados de verdad. Sólo identificadores.
-- ---------------------------------------------------------------------------
DO $datos$
DECLARE
  n_sel    int;
  cuales_s text;
  n_alta   int;
  cuales_a text;
  total    int;
  por_estado text;
BEGIN
  SELECT count(*),
         string_agg(format('postulación %s (oportunidad %s de la organización %s) seleccionada por la identidad %s',
                           v.id, v.opportunity_id, v.org_publica, v.selected_by),
                    '; ' ORDER BY v.id) FILTER (WHERE v.n <= 20)
    INTO n_sel, cuales_s
    FROM (SELECT a.id, a.opportunity_id, o.organization_id AS org_publica, a.selected_by,
                 row_number() OVER (ORDER BY a.id) AS n
            FROM internship_application a
            JOIN internship_opportunity o ON o.id = a.opportunity_id
           WHERE a.status = 'seleccionada'
             AND NOT EXISTS (SELECT 1 FROM membership m
                              WHERE m.vt_identity_id = a.selected_by
                                AND m.organization_id = o.organization_id)) v;

  SELECT count(*),
         string_agg(format('postulación %s (organización postulante %s) registrada por la identidad %s',
                           v.id, v.applicant_organization_id, v.registered_by),
                    '; ' ORDER BY v.id) FILTER (WHERE v.n <= 20)
    INTO n_alta, cuales_a
    FROM (SELECT a.id, a.applicant_organization_id, a.registered_by,
                 row_number() OVER (ORDER BY a.id) AS n
            FROM internship_application a
           WHERE a.registered_by IS NOT NULL
             AND NOT EXISTS (SELECT 1 FROM membership m
                              WHERE m.vt_identity_id = a.registered_by
                                AND m.organization_id = a.applicant_organization_id)) v;

  IF n_sel + n_alta > 0 THEN
    RAISE EXCEPTION USING
      ERRCODE = 'insufficient_privilege',
      MESSAGE = format('0111: %s postulación(es) seleccionada(s) por quien no es de la organización que publica y %s registrada(s) por quien no es de la organización postulante.',
                       n_sel, n_alta),
      DETAIL  = concat_ws(' | ', cuales_s, cuales_a),
      HINT    = 'No se corrigen ni se borran aquí. Qué hacer con esas filas lo decide el dueño (I-25, I-30). '
                'La migración no aplica nada.';
  END IF;

  SELECT string_agg(format('%s %s', e.n, e.status), ', ' ORDER BY e.status)
    INTO por_estado
    FROM (SELECT status, count(*) AS n FROM internship_application GROUP BY status) e;
  SELECT count(*) INTO total FROM internship_application;
  RAISE NOTICE '0111: % postulación(es) (%), ninguna seleccionada ni registrada por otra parte',
    total, COALESCE(por_estado, 'ninguna');
END
$datos$;

-- ---------------------------------------------------------------------------
-- 2. El disparador. De invocador: lee la oportunidad con la RLS de quien
--    escribe. Sin rama de alcance (I-27).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION vt_internship_application_cada_parte() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  org     uuid := public.vt_current_org();
  publica boolean;
  postula boolean;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.opportunity_id IS DISTINCT FROM OLD.opportunity_id
       OR NEW.applicant_person_id IS DISTINCT FROM OLD.applicant_person_id
       OR NEW.applicant_organization_id IS DISTINCT FROM OLD.applicant_organization_id
       OR NEW.registered_by IS DISTINCT FROM OLD.registered_by
       OR NEW.motivation IS DISTINCT FROM OLD.motivation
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
  'Una postulación a práctica no se reescribe (identidad y contenido inmutables) y cada parte sólo hace '
  'su transición: quien publica selecciona o descarta, la postulante se retira y es la única que da de '
  'alta, sobre una oportunidad que ve. De invocador (lee la oportunidad con su RLS); ningún alcance lo '
  'abre (I-27). Sin inquilino nadie es parte (0111, #314 g2, I-30; VT-M07-RF-005/006/009).';

DROP TRIGGER IF EXISTS internship_application_cada_parte_su_transicion ON internship_application;
CREATE TRIGGER internship_application_cada_parte_su_transicion
  BEFORE INSERT OR UPDATE ON internship_application
  FOR EACH ROW
  EXECUTE FUNCTION vt_internship_application_cada_parte();

ALTER TABLE internship_opportunity FORCE ROW LEVEL SECURITY;
ALTER TABLE internship_application FORCE ROW LEVEL SECURITY;
ALTER TABLE membership             FORCE ROW LEVEL SECURITY;
-- De aquí al COMMIT nada lee filas de estas tablas.

-- ---------------------------------------------------------------------------
-- 3. Postcondición sobre el catálogo, por VALORES EXACTOS (nada de LIKE).
-- ---------------------------------------------------------------------------
DO $post$
DECLARE
  sin_forzar text;
  pol_019    text := '((applicant_organization_id = vt_current_org()) OR (EXISTS ( SELECT 1
   FROM internship_opportunity o
  WHERE ((o.id = internship_application.opportunity_id) AND (o.organization_id = vt_current_org())))))';
BEGIN
  SELECT string_agg(c.relname, ', ' ORDER BY c.relname) INTO sin_forzar
    FROM pg_class c
   WHERE c.relnamespace = 'public'::regnamespace
     AND c.relname IN ('internship_application', 'internship_opportunity', 'membership')
     AND NOT (c.relrowsecurity AND c.relforcerowsecurity);
  IF sin_forzar IS NOT NULL THEN
    RAISE EXCEPTION '0111: postcondición: quedaron sin RLS habilitada y forzada: %.', sin_forzar;
  END IF;

  IF (SELECT count(*) FROM pg_policy p WHERE p.polrelid = 'public.internship_application'::regclass) <> 1
     OR NOT EXISTS (SELECT 1 FROM pg_policy p
                  WHERE p.polrelid = 'public.internship_application'::regclass AND p.polname = 'internship_application_partes'
                    AND p.polcmd = '*' AND p.polpermissive AND p.polroles = '{0}'::oid[]
                    AND pg_get_expr(p.polqual, p.polrelid) = pol_019
                    AND pg_get_expr(p.polwithcheck, p.polrelid) = pol_019) THEN
    RAISE EXCEPTION '0111: postcondición: la política de internship_application no es exactamente la única de la 0019.';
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
    RAISE EXCEPTION '0111: postcondición: el disparador internship_application_cada_parte_su_transicion no existe, está apagado, no es el único de usuario o no es exactamente el escrito.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_proc p
                  WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'vt_internship_application_cada_parte'
                    AND p.pronargs = 0 AND p.prorettype = 'trigger'::regtype
                    AND p.prolang = (SELECT oid FROM pg_language WHERE lanname = 'plpgsql')
                    AND NOT p.prosecdef AND p.proconfig IS NULL
                    AND md5(p.prosrc) = 'c54374474dd4822ba0365e3ccfdc9474') THEN
    RAISE EXCEPTION '0111: postcondición: la función vt_internship_application_cada_parte no es exactamente la escrita (cuerpo o forma).';
  END IF;
END
$post$;

COMMIT;
