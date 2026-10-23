-- =============================================================================
-- 0127 — la dueña no abre la visibilidad, y mudar de organización vuelve a
--        juzgarlo la regla de tipo. Canal territorial (#005, T030).
--
-- QUÉ HABÍA. La 0124 concedió UPDATE (visibility) para que la admisión la
-- fije, y el disparador devolvía la fila en cuanto escribía la dueña o no
-- había inquilino. Con el grant, la dueña reescribía visibility (I-26, la
-- suite 336). El mismo disparador rechazaba CUALQUIER cambio de
-- organization_id, también el del superusuario: mudar a otra empresa o a una
-- territorial (0120) moría antes de que need_la_registra_una_empresa juzgara
-- el tipo, y un documento de la necesidad ya no llegaba a su clave foránea.
--
-- QUÉ HACE. Sustituye la función. Sin el rol de la aplicación, o sin
-- inquilino, sigue el mantenimiento: RESET ROLE no borra vt.organization_id,
-- y un archivo de ficha no es un acto de quien valida. La dueña escribe lo
-- suyo y no mueve visibility. Quien valida no muda la organización. El resto
-- del acto (transiciones, visibilidad sólo al admitir, contenido intocable)
-- queda como en la 0124.
--
-- QUÉ NO HACE. No revoca el grant: la admisión lo necesita. No toca filas.
-- =============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION need_quien_valida_solo_decide() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  inquilino uuid := vt_current_org();
BEGIN
  -- Mantenimiento: el rol de la aplicación es el único que decide. Postgres y
  -- el migrador archivan o mudan aunque la sesión haya dejado el inquilino
  -- puesto. Las otras barreras (tipo, claves) siguen juzgando.
  IF current_user IS DISTINCT FROM 'vt_app_runtime' OR inquilino IS NULL THEN
    RETURN NEW;
  END IF;

  -- La dueña escribe lo suyo. La visibilidad no: la fija quien valida al
  -- admitir. El grant de la 0124 existe para ese acto, no para que la dueña
  -- abra el borrador.
  IF OLD.organization_id = inquilino THEN
    IF NEW.visibility IS DISTINCT FROM OLD.visibility THEN
      RAISE EXCEPTION
        'La visibilidad de una necesidad la fija quien valida el canal, al admitirla.'
        USING ERRCODE = 'raise_exception',
              CONSTRAINT = 'need_la_visibilidad_la_fija_quien_valida';
    END IF;
    RETURN NEW;
  END IF;

  -- De aquí en adelante escribe otra organización: la del mandato. No se
  -- lleva la necesidad.
  IF NEW.organization_id IS DISTINCT FROM OLD.organization_id THEN
    RAISE EXCEPTION
      'Una necesidad no cambia de organización: es de quien la registró.'
      USING ERRCODE = 'raise_exception',
            CONSTRAINT = 'need_no_cambia_de_organizacion';
  END IF;

  IF OLD.origin NOT IN ('canal_formulario', 'canal_archivo')
     OR NEW.origin IS DISTINCT FROM OLD.origin THEN
    RAISE EXCEPTION
      'Sólo una necesidad nacida del canal territorial se decide desde fuera de su organización.'
      USING ERRCODE = 'raise_exception';
  END IF;

  IF NOT (   (OLD.status = 'draft'      AND NEW.status IN ('structured', 'archived'))
          OR (OLD.status = 'structured' AND NEW.status = 'converted')) THEN
    RAISE EXCEPTION
      'Quien valida el canal decide una sola vez sobre cada borrador: lo admite, lo archiva '
      'o pide antecedentes sin tocarlo; la admitida sigue el camino de conversión.'
      USING ERRCODE = 'raise_exception';
  END IF;

  IF NEW.visibility IS DISTINCT FROM OLD.visibility
     AND NOT (OLD.status = 'draft' AND NEW.status = 'structured') THEN
    RAISE EXCEPTION
      'Quien valida el canal sólo fija la visibilidad al admitir el borrador.'
      USING ERRCODE = 'raise_exception';
  END IF;

  IF NEW.title IS DISTINCT FROM OLD.title
     OR NEW.description IS DISTINCT FROM OLD.description
     OR NEW.original_text IS DISTINCT FROM OLD.original_text
     OR NEW.territory IS DISTINCT FROM OLD.territory
     OR NEW.commune_cut IS DISTINCT FROM OLD.commune_cut
     OR NEW.desired_visibility IS DISTINCT FROM OLD.desired_visibility
     OR NEW.sector_code IS DISTINCT FROM OLD.sector_code
     OR NEW.contact_email IS DISTINCT FROM OLD.contact_email
     OR NEW.estimated_beneficiaries IS DISTINCT FROM OLD.estimated_beneficiaries
     OR NEW.area_kind IS DISTINCT FROM OLD.area_kind
     OR NEW.locality_label IS DISTINCT FROM OLD.locality_label
     OR NEW.geo_lat IS DISTINCT FROM OLD.geo_lat
     OR NEW.geo_lng IS DISTINCT FROM OLD.geo_lng
     OR NEW.beneficiary_kind IS DISTINCT FROM OLD.beneficiary_kind
     OR NEW.urgency IS DISTINCT FROM OLD.urgency
     OR NEW.collection_program IS DISTINCT FROM OLD.collection_program
     OR NEW.context_note IS DISTINCT FROM OLD.context_note
     OR NEW.counterpart_offer IS DISTINCT FROM OLD.counterpart_offer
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
  '#005 (0124, corregida en 0127): la dueña no mueve visibility; quien valida no '
  'cambia la organización. Mudar de organización lo vuelve a juzgar '
  'need_la_registra_una_empresa (0120). La visibilidad la fija la admisión.';

-- La política de alta por archivo (0125) llama a esta función en CADA insert
-- de need. Leía `organization` sin esquema: una tabla temporal con ese nombre
-- la suplantaba y el alta moría con «column comuna_cut does not exist» antes
-- de que el disparador de tipo pudiera rechazar (333-19).
CREATE OR REPLACE FUNCTION vt_territorial_de_la_comuna(p_cut text) RETURNS uuid
LANGUAGE sql STABLE
SET search_path = pg_catalog, public
AS $$
  SELECT o.id
    FROM public.organization o
   WHERE o.kind = 'territorial'
     AND o.comuna_cut = p_cut
   ORDER BY o.id
   LIMIT 1
$$;

COMMIT;
