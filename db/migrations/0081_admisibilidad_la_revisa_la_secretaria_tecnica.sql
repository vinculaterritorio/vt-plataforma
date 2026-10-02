-- 0081_admisibilidad_la_revisa_la_secretaria_tecnica.sql
--
-- La operación base del producto no se podía completar. Medido el 02-10-2026 en
-- la aplicación local: una empresa (`organization.kind = 'empresa'`, una sola
-- persona, `representante_empresarial`) registra una necesidad, la convierte en
-- desafío y pulsa «Enviar a revisión de admisibilidad». El desafío pasa a
-- `submitted` y de ahí no sale nunca:
--
--   · ella misma no puede revisarlo (correcto: nadie se admite a sí mismo);
--   · la Secretaría Técnica, que es quien revisa según el diseño, no lo VE:
--     `challenge` tenía una sola política, `organization_id = vt_current_org()`,
--     y lo decía el propio código (`policy.guard.ts`, nota de
--     CHALLENGE_REVIEW_ROLES: «hoy no puede llegar»);
--   · una empresa no tiene `gestor_institucional` que la revise por dentro.
--
-- Requisitos: VT-M03-RF-004 (revisión de admisibilidad), VT-M03-RF-005 (pedir
-- antecedentes), VT-M03-RF-008 (P0, confidencialidad), VT-SEC-TEN-001/004
-- (aislamiento), VT-SEC-AUD-001 (bitácora append-only).
--
-- ─── QUÉ SE HACE ────────────────────────────────────────────────────────────
-- ENVIAR A REVISIÓN ES UN ACTO EXPLÍCITO DE COMPARTIR con quien revisa. Desde
-- ese momento, y sólo desde ese momento, la organización revisora puede leer el
-- desafío, la necesidad de origen y sus documentos, y registrar su decisión.
-- Un borrador sigue siendo invisible fuera de su organización.
--
-- ─── DECISIÓN INTERINA (supervisor, por orden del dueño del 02-10-2026) ──────
-- Queda escrita así para que el dueño la ratifique o la cambie:
--
--   · Revisa la organización con `kind = 'operador'` (hoy una sola: la
--     Secretaría Técnica Ñuble).
--   · Alcance territorial: si AMBAS organizaciones tienen `organization.region`
--     no nulo, deben coincidir; si alguna lo tiene nulo, se permite. Hoy todas
--     lo tienen nulo: es el piloto.
--   · NO se inventa la entidad «ecosistema»: no existe la tabla y
--     `organization.ecosystem_id` es nulo en todas.
--
-- Toda la decisión interina vive en UNA función,
-- `vt_organizaciones_en_revision()`. Cambiarla es reescribir esa función en una
-- migración nueva; revertirla entera es hacer que devuelva siempre `'{}'`
-- (las políticas quedan sin efecto) o retirar las cinco políticas y los dos
-- disparadores de abajo.
--
-- ─── POR QUÉ UN ALCANCE DECLARADO Y NO SÓLO LA POLÍTICA ─────────────────────
-- Ensanchar la RLS de `challenge` y `need` a secas habría metido lo ajeno en
-- TODA consulta que hoy confía en «RLS acota al inquilino»: listados,
-- exportación masiva (`need.export` la tiene `gestor_regional`), indicadores,
-- búsqueda y la copia completa de la organización, que no puede llevarse datos
-- de otra. Por eso las políticas nuevas sólo se abren si el API
-- DECLARA el alcance en la transacción (`vt.alcance = 'admisibilidad'`), que es
-- el patrón de la 0075 con `plataforma`: el GUC declara la intención y la base
-- comprueba la capacidad (que el inquilino sea operador y el territorio calce).
-- Sin declararlo, nada cambia para nadie: cero filas ajenas (fallo seguro).
--
-- ─── POR QUÉ `STABLE`, CON LA HISTORIA DE LA 0003 A LA VISTA ────────────────
-- La 0049 pasó `vt_current_org()` a VOLATILE por miedo a que el motor reusara
-- el inquilino de una transacción anterior, y la 0011 de main se rechazó por
-- declarar STABLE una variante. Aquí STABLE es deliberado y está medido:
--
--   · STABLE promete que el resultado no cambia DENTRO de una sentencia. Los
--     dos GUC que lee los fija el API antes de la sentencia, con `set_config`
--     LOCAL a la transacción; ninguna sentencia los cambia a mitad.
--   · STABLE no se pliega al planificar (eso es IMMUTABLE): se evalúa al
--     arrancar cada ejecución. La suite `m03-admisibilidad-entre-
--     organizaciones.sql` cambia de inquilino y de alcance dentro de UNA misma
--     transacción y comprueba que la respuesta cambia.
--   · Y compra lo que VOLATILE impediría: `organization_id = ANY (…)` sirve
--     de condición de índice. Con una función VOLATILE por fila, la política
--     nueva (que va en OR con la del inquilino) convertía cada lectura de
--     `challenge`, `need`, `file_asset` y `audit_event` de CUALQUIER
--     organización en un recorrido de la tabla entera con una llamada por fila.
--
-- En las políticas la función va envuelta en `(SELECT f())::uuid[]`: así el
-- motor la evalúa UNA vez por sentencia (InitPlan) y no una por fila. Medido el
-- 02-10-2026 con 30.000 desafíos ajenos: llamada directa, 2.197 ms para la
-- revisora (70 µs por fila); envuelta, 17 ms. Para un inquilino corriente, sin
-- alcance declarado, `audit_event`, `need` y `file_asset` conservan su plan por
-- índice (0,06 a 0,6 ms) y `challenge` pasó de 1 ms a 15 ms con esas 30.000
-- filas ajenas (el planificador elige recorrerla; el filtro es una comparación).
--
-- LÍMITE CONOCIDO: `vt_necesidad_en_revision` sí se llama por fila candidata.
-- Leer UNA necesidad por id cuesta una llamada; LISTAR necesidades con el
-- alcance declarado costó 585 ms sobre 30.000 ajenas. Por eso el API declara el
-- alcance sólo para leer una necesidad por id, nunca para listarlas.
--
-- El cuerpo lee `current_setting` directamente en vez de llamar a
-- `vt_current_org()`: una función STABLE que llama a una VOLATILE es
-- exactamente la contradicción que la 0011 traía.
--
-- ─── LO QUE NO SE HACE ──────────────────────────────────────────────────────
-- Ni `USING (true)`, ni BYPASSRLS, ni SECURITY DEFINER (LEARN-040). Las
-- funciones son de INVOCADOR. Ninguna tabla nueva: la huella RLS no cambia.
-- No se abre la clasificación (`challenge_taxonomy`), ni el origen de los
-- campos (`field_origin`), ni la LECTURA de la bitácora ajena.
--
-- Idempotente: CREATE OR REPLACE, DROP POLICY IF EXISTS, DROP TRIGGER IF EXISTS.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. La decisión interina, en un solo sitio.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION vt_organizaciones_en_revision() RETURNS uuid[]
LANGUAGE sql STABLE AS $$
  SELECT CASE
    -- Sin alcance declarado no se consulta nada: es el camino de casi todas
    -- las transacciones, y tiene que costar lo que cuesta leer un GUC.
    WHEN current_setting('vt.alcance', true) IS DISTINCT FROM 'admisibilidad'
      THEN '{}'::uuid[]
    ELSE COALESCE((
      SELECT array_agg(duena.id)
        FROM organization revisora
        JOIN organization duena ON duena.id <> revisora.id
       WHERE revisora.id = NULLIF(current_setting('vt.organization_id', true), '')::uuid
         -- INTERINA: revisa el operador.
         AND revisora.kind = 'operador'
         -- INTERINA: el territorio sólo restringe cuando las DOS lo declaran.
         AND (revisora.region IS NULL
              OR duena.region IS NULL
              OR lower(btrim(revisora.region)) = lower(btrim(duena.region)))
    ), '{}'::uuid[])
  END
$$;

COMMENT ON FUNCTION vt_organizaciones_en_revision() IS
  'DECISIÓN INTERINA (02-10-2026, a ratificar por el dueño): organizaciones cuya admisibilidad '
  'revisa el inquilino. Vacío salvo que el API declare vt.alcance = admisibilidad Y el inquilino '
  'sea kind = operador; si ambas tienen region, deben coincidir. No incluye al propio inquilino.';

-- ¿Hay un desafío ENVIADO (no borrador) de esa organización con ese id?
-- plpgsql y no SQL en línea dentro de la política, por lo medido en la 0075:
-- una subconsulta escrita en la política se replanifica en cada consulta que
-- toca la tabla. Sólo se llama para filas que ya pasaron la condición de
-- organización, que es la que usa el índice.
CREATE OR REPLACE FUNCTION vt_desafio_en_revision(p_challenge_id uuid, p_organization_id uuid)
RETURNS boolean
LANGUAGE plpgsql STABLE AS $$
BEGIN
  -- La condición escrita aquí, y no confiada a la RLS de `challenge`: la
  -- función dice por sí sola qué autoriza. La RLS la aplica además el motor.
  RETURN EXISTS (
    SELECT 1
      FROM challenge c
     WHERE c.id = p_challenge_id
       AND c.organization_id = p_organization_id
       AND c.status <> 'draft'
       AND c.organization_id = ANY (vt_organizaciones_en_revision()));
END
$$;

COMMENT ON FUNCTION vt_desafio_en_revision(uuid, uuid) IS
  '¿Es un desafío enviado (no borrador) de una organización que el inquilino revisa? '
  'Autoridad de lectura de los documentos del propio desafío (0081).';

-- ¿Es la necesidad DE ORIGEN de un desafío enviado? Sin desafío enviado, una
-- necesidad no se comparte con nadie.
CREATE OR REPLACE FUNCTION vt_necesidad_en_revision(p_need_id uuid, p_organization_id uuid)
RETURNS boolean
LANGUAGE plpgsql STABLE AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1
      FROM challenge c
     WHERE c.need_id = p_need_id
       AND c.organization_id = p_organization_id
       AND c.status <> 'draft'
       AND c.organization_id = ANY (vt_organizaciones_en_revision()));
END
$$;

COMMENT ON FUNCTION vt_necesidad_en_revision(uuid, uuid) IS
  '¿Es la necesidad de origen de un desafío enviado que el inquilino revisa? Autoridad de '
  'lectura de la necesidad y de sus documentos (0081).';

-- ¿Acaba de decidir ESTA identidad, en ESTA transacción, sobre ese desafío?
-- `now()` es la hora de inicio de la transacción, y el servicio escribe
-- `reviewed_at = now()` o `closed_at = now()` al decidir: la igualdad sólo se
-- cumple dentro de la transacción que tomó la decisión.
CREATE OR REPLACE FUNCTION vt_desafio_recien_decidido(p_challenge_id uuid, p_organization_id uuid)
RETURNS boolean
LANGUAGE plpgsql STABLE AS $$
BEGIN
  IF vt_current_identity() IS NULL THEN
    RETURN false;
  END IF;
  RETURN EXISTS (
    SELECT 1
      FROM challenge c
     WHERE c.id = p_challenge_id
       AND c.organization_id = p_organization_id
       AND c.organization_id = ANY (vt_organizaciones_en_revision())
       AND (   (c.status IN ('admissible', 'draft')
                AND c.reviewed_at = now() AND c.reviewed_by = vt_current_identity())
            OR (c.status = 'closed'
                AND c.closed_at = now() AND c.closed_by = vt_current_identity())));
END
$$;

COMMENT ON FUNCTION vt_desafio_recien_decidido(uuid, uuid) IS
  '¿Decidió la identidad de la sesión, en esta misma transacción, la admisibilidad de ese '
  'desafío ajeno? Es lo único que autoriza a escribir su evento en la bitácora de la dueña (0081).';

-- ---------------------------------------------------------------------------
-- 2. `challenge`: quien revisa LEE lo enviado y DECIDE sobre lo enviado.
-- ---------------------------------------------------------------------------

-- LECTURA. Nunca un borrador… con una excepción de un instante, que es la que
-- hace posible «pedir antecedentes»: esa decisión devuelve el desafío a
-- `draft`, y PostgreSQL exige que la fila NUEVA de un UPDATE con WHERE o
-- RETURNING también pase la política de lectura. Sin la segunda rama, pedir
-- antecedentes desde otra organización sería imposible. La rama sólo se cumple
-- dentro de la transacción que devolvió el desafío (`= now()`) y para la
-- identidad que lo hizo: al confirmar, el borrador vuelve a ser sólo de su
-- organización.
DROP POLICY IF EXISTS challenge_lo_lee_quien_revisa_admisibilidad ON challenge;
CREATE POLICY challenge_lo_lee_quien_revisa_admisibilidad ON challenge
  FOR SELECT
  USING (
    organization_id = ANY ((SELECT vt_organizaciones_en_revision())::uuid[])
    AND (status <> 'draft'
         OR (info_requested_at = now()
             AND reviewed_at = now()
             AND reviewed_by = vt_current_identity()))
  );

-- ESCRITURA. Sólo sobre un desafío `submitted`, y sólo hacia los tres
-- resultados de una revisión (challenge.service.ts, `registrarRevision`):
--   admisible    → status 'admissible', reviewed_by, reviewed_at
--   antecedentes → status 'draft', info_request, info_requested_at, reviewed_by, reviewed_at
--   inadmisible  → status 'closed', closed_at, closed_by, closure_reason
-- Qué COLUMNAS se mueven no lo puede mirar una política (no ve la fila vieja):
-- lo impone el disparador de abajo. Sin INSERT ni DELETE para quien revisa.
DROP POLICY IF EXISTS challenge_lo_decide_quien_revisa_admisibilidad ON challenge;
CREATE POLICY challenge_lo_decide_quien_revisa_admisibilidad ON challenge
  FOR UPDATE
  USING (
    status = 'submitted'
    AND organization_id = ANY ((SELECT vt_organizaciones_en_revision())::uuid[])
  )
  WITH CHECK (
    organization_id = ANY ((SELECT vt_organizaciones_en_revision())::uuid[])
    AND status IN ('admissible', 'draft', 'closed')
  );

CREATE OR REPLACE FUNCTION challenge_quien_revisa_solo_decide()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  inquilino uuid := vt_current_org();
  quien     uuid := vt_current_identity();
BEGIN
  -- La organización dueña no cambia, la escriba quien la escriba. Con una sola
  -- política esto lo impedía el WITH CHECK del inquilino; con dos, quien revisa
  -- podría mover el desafío a OTRA organización que también revisa.
  IF NEW.organization_id IS DISTINCT FROM OLD.organization_id THEN
    RAISE EXCEPTION
      'Un desafío no cambia de organización: es de quien lo presentó.'
      USING ERRCODE = 'raise_exception';
  END IF;

  -- La dueña (o una tarea de mantenimiento sin inquilino, que RLS ya deja en
  -- cero filas para el rol de la aplicación) sigue bajo las reglas de siempre.
  IF inquilino IS NULL OR OLD.organization_id = inquilino THEN
    RETURN NEW;
  END IF;

  -- De aquí en adelante escribe OTRA organización: la que revisa.
  IF OLD.status <> 'submitted'
     OR NEW.status NOT IN ('admissible', 'draft', 'closed') THEN
    RAISE EXCEPTION
      'Quien revisa la admisibilidad sólo decide sobre un desafío enviado a revisión: lo '
      'declara admisible, pide antecedentes o lo declara inadmisible.'
      USING ERRCODE = 'raise_exception';
  END IF;

  -- El contenido es de quien lo presentó. Se compara columna a columna todo lo
  -- que la revisión NO toca; lo que no está en esta lista es lo que sí toca
  -- (estado, constancia de la revisión, solicitud de antecedentes, cierre y
  -- `updated_at`). `matchable` y `busqueda` son generadas.
  IF NEW.title               IS DISTINCT FROM OLD.title
     OR NEW.objective        IS DISTINCT FROM OLD.objective
     OR NEW.scope            IS DISTINCT FROM OLD.scope
     OR NEW.need_id          IS DISTINCT FROM OLD.need_id
     OR NEW.created_by       IS DISTINCT FROM OLD.created_by
     OR NEW.created_at       IS DISTINCT FROM OLD.created_at
     OR NEW.visibility       IS DISTINCT FROM OLD.visibility
     OR NEW.priority         IS DISTINCT FROM OLD.priority
     OR NEW.sent_to_matching_at IS DISTINCT FROM OLD.sent_to_matching_at
     OR NEW.version          IS DISTINCT FROM OLD.version
     OR NEW.id               IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION
      'Quien revisa la admisibilidad no modifica el desafío: el título, el objetivo, el '
      'alcance, la prioridad y la visibilidad son de la organización que lo presentó.'
      USING ERRCODE = 'raise_exception';
  END IF;

  -- La firma es de quien está en la sesión, no de quien diga la sentencia.
  IF quien IS NULL
     OR (NEW.status IN ('admissible', 'draft') AND NEW.reviewed_by IS DISTINCT FROM quien)
     OR (NEW.status = 'closed' AND NEW.closed_by IS DISTINCT FROM quien) THEN
    RAISE EXCEPTION
      'La decisión de admisibilidad queda a nombre de quien la toma: no se puede registrar '
      'a nombre de otra persona ni sin una sesión identificada.'
      USING ERRCODE = 'raise_exception';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS challenge_quien_revisa_solo_decide ON challenge;
CREATE TRIGGER challenge_quien_revisa_solo_decide
  BEFORE UPDATE ON challenge
  FOR EACH ROW
  EXECUTE FUNCTION challenge_quien_revisa_solo_decide();

-- ---------------------------------------------------------------------------
-- 3. `need`: sólo lectura, y sólo la necesidad de origen de un desafío enviado.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS need_la_lee_quien_revisa_su_desafio ON need;
CREATE POLICY need_la_lee_quien_revisa_su_desafio ON need
  FOR SELECT
  USING (
    organization_id = ANY ((SELECT vt_organizaciones_en_revision())::uuid[])
    AND vt_necesidad_en_revision(id, organization_id)
  );

-- ---------------------------------------------------------------------------
-- 4. `file_asset`: sólo lectura de los documentos de ESA necesidad y de los
--    del propio desafío. Los de otra necesidad de la misma organización, no.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS file_asset_lo_lee_quien_revisa_admisibilidad ON file_asset;
CREATE POLICY file_asset_lo_lee_quien_revisa_admisibilidad ON file_asset
  FOR SELECT
  USING (
    organization_id = ANY ((SELECT vt_organizaciones_en_revision())::uuid[])
    AND (   (need_id IS NOT NULL AND vt_necesidad_en_revision(need_id, organization_id))
         OR (subject_type = 'challenge' AND vt_desafio_en_revision(subject_id, organization_id)))
  );

-- ---------------------------------------------------------------------------
-- 5. `audit_event`: la decisión queda en el historial que VE LA DUEÑA.
--
-- El evento se escribe con `organization_id` de la dueña —es SU desafío y SU
-- historial— y con la organización que decidió dentro de `detail`
-- (`reviewerOrganizationId`, un id: el contrato de `detail` no cambia). No se
-- abre escritura general entre organizaciones: sólo INSERT, sólo los tres
-- eventos de una revisión, sólo sobre un desafío que ESTA identidad acaba de
-- decidir en ESTA transacción, y la organización declarada tiene que ser la
-- del inquilino. Quien revisa no LEE la bitácora ajena: no hay política de
-- lectura nueva.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS audit_event_decision_de_admisibilidad ON audit_event;
CREATE POLICY audit_event_decision_de_admisibilidad ON audit_event
  FOR INSERT
  WITH CHECK (
    organization_id = ANY ((SELECT vt_organizaciones_en_revision())::uuid[])
    AND subject_type = 'challenge'
    AND event_type IN ('ChallengeAdmitted', 'ChallengeInfoRequested', 'ChallengeRejected')
    AND performed_by_ai = false
    AND actor_identity = vt_current_identity()
    AND detail ->> 'reviewerOrganizationId' = vt_current_org()::text
    AND vt_desafio_recien_decidido(subject_id, organization_id)
  );

COMMENT ON TABLE challenge IS
  'Desafío (VT-ES-0018). RLS forzada: es de su organización (0003). Desde la 0081, y sólo si el '
  'API declara vt.alcance = admisibilidad, la organización que revisa (INTERINA: kind = operador, '
  'misma región si ambas la declaran) LEE los no-borradores y DECIDE sobre los enviados; el '
  'disparador challenge_quien_revisa_solo_decide impide que toque el contenido o la dueña.';

COMMIT;
