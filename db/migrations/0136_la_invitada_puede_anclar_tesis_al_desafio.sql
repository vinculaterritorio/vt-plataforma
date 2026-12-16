-- 0136_la_invitada_puede_anclar_tesis_al_desafio.sql
-- M07 Oleada B · B5 · D24-a: la universidad invitada puede anclar tesis/memorias
-- a un desafío ajeno al que tiene invitación vigente (amplía D13).
--
-- No crea tablas. Sin SECURITY DEFINER ni BYPASSRLS (LEARN-040).
-- El predicado reutiliza vt_desafios_con_invitacion_vigente() (0089), que
-- exige vt.alcance='invitacion'. El API fija ese alcance al comprobar el ancla
-- (internship.service / exigirAnclaPropiaOParticipada).

CREATE OR REPLACE FUNCTION vt_puede_anclar_oportunidad_a_desafio(p_challenge_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT
    EXISTS (
      SELECT 1
        FROM public.challenge c
       WHERE c.id = p_challenge_id
         AND c.organization_id = public.vt_current_org()
    )
    OR p_challenge_id = ANY (public.vt_desafios_con_invitacion_vigente());
$$;

COMMENT ON FUNCTION vt_puede_anclar_oportunidad_a_desafio(uuid) IS
  'M07 B5 / D24-a: true si el inquilino es dueño del desafío o éste está en '
  'vt_desafios_con_invitacion_vigente() (requiere vt.alcance=invitacion). '
  'INVOKER; sin SECURITY DEFINER (LEARN-040).';

REVOKE ALL ON FUNCTION vt_puede_anclar_oportunidad_a_desafio(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vt_puede_anclar_oportunidad_a_desafio(uuid) TO vt_app_runtime;

DO $$
BEGIN
  IF NOT has_function_privilege(
    'vt_app_runtime',
    'public.vt_puede_anclar_oportunidad_a_desafio(uuid)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION '0136: vt_app_runtime no puede ejecutar vt_puede_anclar_oportunidad_a_desafio';
  END IF;
END
$$;
