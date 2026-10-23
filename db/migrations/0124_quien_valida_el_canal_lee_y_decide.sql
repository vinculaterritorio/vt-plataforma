-- =============================================================================
-- 0124 — quién valida el canal LEE la cola y DECIDE sobre ella. Canal
--        territorial (#005, T013/T014/T015; FR-003, FR-005, FR-007, FR-010;
--        specs/005-canal-territorial/contracts/validacion.md).
--
-- QUÉ ES. El alcance de transacción `canal_validacion`: la organización con
-- mandato vigente en `canal_validador` (0122) lee los borradores del canal de
-- CUALQUIER organización territorial, decide sobre ellos (admitir → structured,
-- archivar → archived) y convierte la admitida (structured → converted) por el
-- camino existente. Mismo patrón que la revisión de admisibilidad (0081): el
-- API DECLARA el alcance en la transacción (`vt.alcance`) y la base comprueba
-- la capacidad (mandato vigente + fila del canal). Sin declararlo —o
-- declarándolo sin mandato—, el inquilino sigue viendo exactamente lo suyo:
-- cero filas ajenas (fallo seguro).
--
-- QUÉ HACE, EN UNA TRANSACCIÓN.
--   1. `vt_el_inquilino_valida_el_canal()`: la capacidad, en una función
--      STABLE — alcance declarado Y fila vigente en canal_validador. Lee los
--      GUC directamente (misma decisión que la 0081: STABLE no se pliega al
--      planificar y, envuelta en `(SELECT f())`, se evalúa una vez por
--      sentencia, no una por fila).
--   2. `need`, dos políticas.
--      · SELECT `need_la_lee_quien_valida_el_canal`: las nacidas del canal
--        (`origin` en canal_formulario/canal_archivo) que aún no convirtieron
--        (`draft`, `structured`, `archived`). La convertida vuelve a ser
--        asunto sólo de su dueña, con UNA excepción de un instante: la
--        transacción que la convierte la lee para cerrar su propio acto, que
--        PostgreSQL exige (la fila nueva de un UPDATE tiene que ser visible
--        para las políticas SELECT).
--      · UPDATE `need_lo_decide_quien_valida_el_canal`: USING exige borrador
--        o admitida del canal; WITH CHECK exige que la fila nueva siga siendo
--        del canal y haya llegado a `structured`, `archived` o `converted`.
--        Qué COLUMNAS se mueven no lo puede mirar una política: lo impone el
--        disparador de abajo (mismo reparto que la 0081).
--   3. Disparador `need_quien_valida_solo_decide` — la segunda barrera
--      (ADR-042). La dueña escribe como siempre (la primera rama devuelve la
--      fila); quien valida NO puede: cambiar la organización (la necesidad es
--      de quien la registró), tocar una fila que no sea del canal, mover el
--      estado fuera de draft→structured/archived o structured→converted,
--      fijar la visibilidad fuera de la admisión, ni reescribir el contenido
--      que el gestor y la plataforma escribieron (título, textos, lugar,
--      sector, correo, estimación, deseo).
--   4. `audit_event`, política INSERT
--      `audit_event_decision_de_validacion_del_canal`: la constancia de los
--      actos se escribe en el HISTORIAL DE LA DUEÑA de la necesidad —mismo
--      reparto que la 0081: el disparador `audit_event_sujeto_need_valido`
--      exige que un evento sobre una necesidad sea de la organización de esa
--      necesidad, y la dueña es quien lee su propio historial—, con
--      `detail.reviewerOrganizationId` diciendo quién validó. La política
--      exige mandato, identidad de la sesión y —para los actos que transitan—
--      que la necesidad se haya movido en ESTA transacción (`updated_at =
--      now()`), que es la única ventana en que el UPDATE de arriba la deja
--      escribir. `pedir_antecedentes` no transita: su constancia es el propio
--      evento.
--   5. `challenge`, política INSERT `challenge_nace_de_la_necesidad_del_canal`:
--      la conversión de una necesidad del canal AJENA crea el desafío en la
--      organización DE LA NECESIDAD — la clave `challenge_need_misma_organizacion`
--      (0102) lo exige: el desafío nacido de una necesidad es de su
--      organización —, con `created_by` de la identidad que convierte, sobre
--      una necesidad del canal admitida (o ya convertida; la carrera la
--      resuelve el índice único de la 0103).
--   6. `GRANT UPDATE (visibility) ON need`: la admisión fija la visibilidad
--      (FR-007, Q2=A) y hasta hoy el rol de la aplicación no podía mover esa
--      columna (grants columnares de 0106/0119). Un privilegio, una columna;
--      el disparador acota cuándo se mueve (sólo al admitir).
--
-- QUÉ NO HACE. No deja leer la convertida del canal: sigue el camino de
-- siempre. No toca `canal_validador`: el mandato sigue siendo dato (0122). No
-- abre la bitácora ajena a la LECTURA: quien valida no lee el historial de la
-- dueña; sólo escribe, en la ventana de su acto, el evento que la dueña lee
-- después en la suya. Ni SECURITY DEFINER, ni BYPASSRLS, ni `USING (true)`
-- (LEARN-040).
--
-- Idempotente: CREATE OR REPLACE, DROP POLICY IF EXISTS, DROP TRIGGER IF
-- EXISTS. Ejecutar como vt_migrator.
-- =============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';

-- ------------------------------------------------- 1. La capacidad, en una función
CREATE OR REPLACE FUNCTION vt_el_inquilino_valida_el_canal() RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT current_setting('vt.alcance', true) IS NOT DISTINCT FROM 'canal_validacion'
    AND EXISTS (
      SELECT 1 FROM canal_validador
       WHERE organization_id = NULLIF(current_setting('vt.organization_id', true), '')::uuid
         AND vigente)
$$;

COMMENT ON FUNCTION vt_el_inquilino_valida_el_canal() IS
  '#005 (0124): ¿el inquilino valida el canal? Verdadero sólo si el API declaró '
  'vt.alcance = canal_validacion Y la organización del contexto tiene mandato vigente '
  'en canal_validador (0122). Falso en cualquier otro caso: cero filas ajenas.';

-- ------------------------------------------------- 2a. La cola cruza inquilinos
DROP POLICY IF EXISTS need_la_lee_quien_valida_el_canal ON need;
CREATE POLICY need_la_lee_quien_valida_el_canal ON need
  FOR SELECT
  USING (
    origin IN ('canal_formulario', 'canal_archivo')
    AND (   status IN ('draft', 'structured', 'archived')
         -- La convertida vuelve a ser asunto sólo de su dueña... salvo dentro
         -- de la MISMA transacción que la convierte: PostgreSQL exige que la
         -- fila NUEVA de un UPDATE sea visible para las políticas SELECT, y
         -- sin esta rama la transacción de conversión no podría cerrar su
         -- propio acto. `updated_at = now()` sólo se cumple en la transacción
         -- que acaba de escribirlo (now() es de inicio de transacción): mismo
         -- truco que la 0081 con el desafío que vuelve a `draft` al pedir
         -- antecedentes. Fuera de ella, nadie la lee.
         OR (status = 'converted' AND updated_at = now()))
    AND (SELECT vt_el_inquilino_valida_el_canal())
  );

COMMENT ON POLICY need_la_lee_quien_valida_el_canal ON need IS
  '#005 (0124): quien tiene el mandato lee los borradores del canal de cualquier '
  'organización territorial (la cola de validación), más los archivados y los '
  'admitidos mientras no convierten. La convertida sigue siendo sólo de su dueña, '
  'visible sólo un instante: la transacción que la convierte la cierra.';

-- -------------------------------------------- 2b. El acto de validar, en política
DROP POLICY IF EXISTS need_lo_decide_quien_valida_el_canal ON need;
CREATE POLICY need_lo_decide_quien_valida_el_canal ON need
  FOR UPDATE
  USING (
    origin IN ('canal_formulario', 'canal_archivo')
    AND status IN ('draft', 'structured')
    AND (SELECT vt_el_inquilino_valida_el_canal())
  )
  WITH CHECK (
    origin IN ('canal_formulario', 'canal_archivo')
    AND status IN ('structured', 'archived', 'converted')
    AND (SELECT vt_el_inquilino_valida_el_canal())
  );

COMMENT ON POLICY need_lo_decide_quien_valida_el_canal ON need IS
  '#005 (0124): quien valida mueve una necesidad del canal de draft a structured '
  '(admitir) o archived (archivar), y la admitida de structured a converted '
  '(conversión). Qué columnas toca lo fija el disparador need_quien_valida_solo_decide.';

-- ------------------------------------------- 3. La segunda barrera del acto
CREATE OR REPLACE FUNCTION need_quien_valida_solo_decide() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  inquilino uuid := vt_current_org();
BEGIN
  -- La organización dueña no cambia, la escriba quien la escriba.
  IF NEW.organization_id IS DISTINCT FROM OLD.organization_id THEN
    RAISE EXCEPTION
      'Una necesidad no cambia de organización: es de quien la registró.'
      USING ERRCODE = 'raise_exception';
  END IF;

  -- La dueña (o una tarea de mantenimiento sin inquilino) sigue bajo las
  -- reglas de siempre: RLS ya la acotó a lo suyo.
  IF inquilino IS NULL OR OLD.organization_id = inquilino THEN
    RETURN NEW;
  END IF;

  -- De aquí en adelante escribe OTRA organización: la que tiene el mandato.
  -- Alcance y mandato ya los comprobó la política; el disparador cierra el
  -- acto a su evidencia (mismo reparto que la 0081).
  IF OLD.origin NOT IN ('canal_formulario', 'canal_archivo')
     OR NEW.origin IS DISTINCT FROM OLD.origin THEN
    RAISE EXCEPTION
      'Sólo una necesidad nacida del canal territorial se decide desde fuera de su organización.'
      USING ERRCODE = 'raise_exception';
  END IF;

  -- Las transiciones del mandato: decidir sobre el borrador (admitir,
  -- archivar) y convertir la admitida por el camino existente.
  IF NOT (   (OLD.status = 'draft'      AND NEW.status IN ('structured', 'archived'))
          OR (OLD.status = 'structured' AND NEW.status = 'converted')) THEN
    RAISE EXCEPTION
      'Quien valida el canal decide una sola vez sobre cada borrador: lo admite, lo archiva '
      'o pide antecedentes sin tocarlo; la admitida sigue el camino de conversión.'
      USING ERRCODE = 'raise_exception';
  END IF;

  -- La visibilidad la fija la admisión (FR-007, Q2=A); en ninguna otra
  -- transición se mueve.
  IF NEW.visibility IS DISTINCT FROM OLD.visibility
     AND NOT (OLD.status = 'draft' AND NEW.status = 'structured') THEN
    RAISE EXCEPTION
      'Quien valida el canal sólo fija la visibilidad al admitir el borrador.'
      USING ERRCODE = 'raise_exception';
  END IF;

  -- El contenido es del gestor y de la plataforma: quien valida no lo
  -- reescribe. `updated_at` y `version` quedan fuera a propósito: el acto los
  -- mueve, como cualquier escritura.
  IF NEW.title IS DISTINCT FROM OLD.title
     OR NEW.description IS DISTINCT FROM OLD.description
     OR NEW.original_text IS DISTINCT FROM OLD.original_text
     OR NEW.territory IS DISTINCT FROM OLD.territory
     OR NEW.commune_cut IS DISTINCT FROM OLD.commune_cut
     OR NEW.desired_visibility IS DISTINCT FROM OLD.desired_visibility
     OR NEW.sector_code IS DISTINCT FROM OLD.sector_code
     OR NEW.contact_email IS DISTINCT FROM OLD.contact_email
     OR NEW.estimated_beneficiaries IS DISTINCT FROM OLD.estimated_beneficiaries
     OR NEW.created_by IS DISTINCT FROM OLD.created_by
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
     OR NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION
      'Quien valida el canal no modifica la necesidad: el título, los textos, el lugar, '
      'el sector y el contacto son de la organización que la registró.'
      USING ERRCODE = 'raise_exception';
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION need_quien_valida_solo_decide() IS
  '#005 (0124): segunda barrera del acto de validar (ADR-042). La dueña escribe como '
  'siempre; quien valida sólo mueve el estado (draft→structured/archived, '
  'structured→converted), fija la visibilidad sólo al admitir y no toca el contenido.';

DROP TRIGGER IF EXISTS need_quien_valida_solo_decide ON need;
CREATE TRIGGER need_quien_valida_solo_decide
  BEFORE UPDATE ON need
  FOR EACH ROW
  EXECUTE FUNCTION need_quien_valida_solo_decide();

-- -------------- 4. La constancia del acto cae en el historial de la dueña
--
-- El disparador `audit_event_sujeto_need_valido` (0052) exige que un evento
-- sobre una necesidad sea de la organización DE esa necesidad. Quien valida
-- no tiene historial donde caer su constancia salvo el de la dueña — y es el
-- correcto: es ella quien lee qué pasó con su borrador. Mismo reparto que la
-- 0081 (la decisión de admisibilidad vive en la bitácora de quien presentó),
-- con `detail.reviewerOrganizationId` diciendo quién validó.
--
-- Las comprobaciones van en FUNCIONES y no como subconsultas de la política:
-- NEW no se deja correlacionar dentro de una subconsulta de WITH CHECK (medido
-- el 21-10-2026: «missing FROM-clause entry for table new»), que es la misma
-- razón por la que la 0081 envuelve las suyas en `vt_desafio_recien_decidido`.
CREATE OR REPLACE FUNCTION vt_necesidad_es_de_la_organizacion(p_need_id uuid, p_organization_id uuid)
RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM need n
     WHERE n.id = p_need_id
       AND n.organization_id = p_organization_id
  )
$$;

COMMENT ON FUNCTION vt_necesidad_es_de_la_organizacion(uuid, uuid) IS
  '#005 (0124): ¿esa necesidad existe PARA QUIEN ESCRIBE y es de esa organización? '
  'La RLS decide la visibilidad (para el validador, las del canal con el alcance '
  'puesto); la función cierra que la bitácora donde cae la constancia sea la de la dueña.';

-- La ventana `updated_at = now()` cierra el hueco de un evento que diga
-- «admitida» sin haberla admitido: fuera de la transacción que movió la
-- necesidad, la comparación no casa. `NeedInfoRequested` no transita nada: su
-- constancia es el propio evento, sin ventana.
CREATE OR REPLACE FUNCTION vt_necesidad_movida_en_esta_transaccion(p_need_id uuid)
RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM need n
     WHERE n.id = p_need_id
       AND n.updated_at = now()
  )
$$;

COMMENT ON FUNCTION vt_necesidad_movida_en_esta_transaccion(uuid) IS
  '#005 (0124): ¿se movió esta necesidad en ESTA transacción? now() es de inicio '
  'de transacción: sólo la transacción que escribió updated_at lo cumple.';

DROP POLICY IF EXISTS audit_event_decision_de_validacion_del_canal ON audit_event;
CREATE POLICY audit_event_decision_de_validacion_del_canal ON audit_event
  FOR INSERT
  WITH CHECK (
    subject_type = 'need'
    AND event_type IN ('NeedAdmitted', 'NeedArchived', 'NeedInfoRequested', 'NeedConverted')
    AND performed_by_ai = false
    AND actor_identity = vt_current_identity()
    AND detail ->> 'reviewerOrganizationId' = vt_current_org()::text
    AND vt_necesidad_es_de_la_organizacion(subject_id, organization_id)
    AND (event_type = 'NeedInfoRequested' OR vt_necesidad_movida_en_esta_transaccion(subject_id))
    AND (SELECT vt_el_inquilino_valida_el_canal())
  );

COMMENT ON POLICY audit_event_decision_de_validacion_del_canal ON audit_event IS
  '#005 (0124): la constancia de validar el canal se escribe en el historial de la '
  'DUEÑA de la necesidad (audit_event_sujeto_need_valido), con reviewerOrganizationId '
  'diciendo quién validó. Mandato, identidad de la sesión y —para los actos que '
  'transitan— la necesidad movida en esta misma transacción.';

-- --------------------- 5. El desafío nace de la necesidad del canal (conversión)
DROP POLICY IF EXISTS challenge_nace_de_la_necesidad_del_canal ON challenge;
CREATE POLICY challenge_nace_de_la_necesidad_del_canal ON challenge
  FOR INSERT
  WITH CHECK (
    need_id IS NOT NULL
    AND created_by = vt_current_identity()
    AND organization_id = (SELECT n.organization_id FROM need n WHERE n.id = need_id)
    AND (SELECT n.origin FROM need n WHERE n.id = need_id) IN ('canal_formulario', 'canal_archivo')
    AND (SELECT n.status FROM need n WHERE n.id = need_id) IN ('structured', 'converted')
    AND (SELECT vt_el_inquilino_valida_el_canal())
  );

COMMENT ON POLICY challenge_nace_de_la_necesidad_del_canal ON challenge IS
  '#005 (0124): la conversión de una necesidad del canal ajena crea el desafío en la '
  'organización de la necesidad (challenge_need_misma_organizacion, 0102), a nombre de '
  'la identidad que convierte y sólo sobre una necesidad del canal admitida.';

-- Y lo lee, SÓLO un instante, quien lo acaba de crear: `INSERT … RETURNING`
-- exige que la fila nueva sea visible para las políticas SELECT (medido el
-- 21-10-2026: sin esta lectura, la conversión respondía 42501), y fuera de la
-- transacción que lo creó el desafío del canal ajeno sigue sin leerse:
-- `created_at = now()` sólo lo cumple su propia transacción. La función,
-- como en la 0081: NEW no se correlaciona en subconsultas de política.
CREATE OR REPLACE FUNCTION vt_desafio_nacido_del_canal(p_need_id uuid, p_organization_id uuid)
RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM need n
     WHERE n.id = p_need_id
       AND n.organization_id = p_organization_id
       AND n.origin IN ('canal_formulario', 'canal_archivo')
  )
$$;

COMMENT ON FUNCTION vt_desafio_nacido_del_canal(uuid, uuid) IS
  '#005 (0124): ¿el desafío cuelga de una necesidad del canal de esa organización? '
  'La RLS decide si la necesidad se deja ver; la función ata el desafío a ella.';

DROP POLICY IF EXISTS challenge_lo_lee_quien_valida_su_canal ON challenge;
CREATE POLICY challenge_lo_lee_quien_valida_su_canal ON challenge
  FOR SELECT
  USING (
    need_id IS NOT NULL
    AND created_at = now()
    AND vt_desafio_nacido_del_canal(need_id, organization_id)
    AND (SELECT vt_el_inquilino_valida_el_canal())
  );

COMMENT ON POLICY challenge_lo_lee_quien_valida_su_canal ON challenge IS
  '#005 (0124): el validador lee el desafío del canal ajeno sólo dentro de la '
  'transacción que lo creó (created_at = now()); después vuelve a ser sólo de su '
  'dueña. Existe porque INSERT … RETURNING lo exige, no para abrir una lectura.';

-- --------------------- 6. La admisión fija la visibilidad: un privilegio, una columna
GRANT UPDATE (visibility) ON need TO vt_app_runtime;

-- ------------------------------------------------------------ postcondición
DO $$
DECLARE
  n int;
BEGIN
  SELECT count(*) INTO n FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace
   WHERE ns.nspname = 'public'
     AND p.proname IN ('vt_el_inquilino_valida_el_canal', 'need_quien_valida_solo_decide',
                       'vt_necesidad_es_de_la_organizacion', 'vt_necesidad_movida_en_esta_transaccion',
                       'vt_desafio_nacido_del_canal');
  IF n <> 5 THEN
    RAISE EXCEPTION '0124: faltan las funciones del alcance del canal (%)', n;
  END IF;

  SELECT count(*) INTO n FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid
   WHERE c.relname = 'need'
     AND p.polname IN ('need_la_lee_quien_valida_el_canal', 'need_lo_decide_quien_valida_el_canal');
  IF n <> 2 THEN
    RAISE EXCEPTION '0124: faltan las políticas de need de quien valida el canal (%)', n;
  END IF;

  SELECT count(*) INTO n FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid
   WHERE c.relname = 'challenge' AND p.polname = 'challenge_nace_de_la_necesidad_del_canal';
  IF n <> 1 THEN
    RAISE EXCEPTION '0124: falta la política INSERT de challenge del canal';
  END IF;

  SELECT count(*) INTO n FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid
   WHERE c.relname = 'challenge' AND p.polname = 'challenge_lo_lee_quien_valida_su_canal';
  IF n <> 1 THEN
    RAISE EXCEPTION '0124: falta la política SELECT de challenge del canal (la exige INSERT … RETURNING)';
  END IF;

  SELECT count(*) INTO n FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid
   WHERE c.relname = 'audit_event' AND p.polname = 'audit_event_decision_de_validacion_del_canal';
  IF n <> 1 THEN
    RAISE EXCEPTION '0124: falta la política INSERT de audit_event de la validación del canal';
  END IF;

  IF NOT has_column_privilege('vt_app_runtime', 'public.need', 'visibility', 'UPDATE') THEN
    RAISE EXCEPTION '0124: vt_app_runtime no puede fijar need.visibility al admitir';
  END IF;

  IF NOT (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid = 'public.need'::regclass)
     OR NOT (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid = 'public.challenge'::regclass) THEN
    RAISE EXCEPTION '0124: need o challenge quedaron sin RLS habilitada y forzada';
  END IF;

  SELECT count(*) INTO n FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
   WHERE c.relname = 'need' AND t.tgname = 'need_quien_valida_solo_decide' AND t.tgenabled <> 'D';
  IF n <> 1 THEN
    RAISE EXCEPTION '0124: el disparador need_quien_valida_solo_decide no existe o está apagado';
  END IF;
END
$$;

COMMIT;
