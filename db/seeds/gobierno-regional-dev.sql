-- =============================================================================
-- Gobierno regional de desarrollo / e2e (#332, #355, I-11 / I-29)
--
-- Tras #332 el conteo `GET /network/by-region` (coropleta de `/red`) y la
-- analítica agregada del territorio son del gobierno regional —organismo
-- `estado` con `gestor_regional` Y relación vigente en `regional_observation`—
-- o de quien administra la plataforma. El corpus de `seed-dev.sql` no traía
-- ninguno: Secretaría Técnica es `operador`, no hay `platform_admin` y
-- `regional_observation` quedaba vacía. Con eso `/red` nunca pintaba las 16
-- regiones en la suite de navegador, y el fallo se leía como regresión de la
-- pantalla cuando era un hueco del fixture.
--
-- Va aparte y como SUPERUSUARIO: el INSERT en `regional_observation` exige el
-- sello de la sesión (`vt_current_identity()` = `granted_by`) y la política de
-- otorgamiento es de alcance de plataforma; el migrador del seed-dev no lo es.
-- Idempotente: ON CONFLICT / WHERE NOT EXISTS.
--
-- UUIDs en la misma convención 00000000-0000-4000-8000-0000000000NN:
--   org 07 · person 24 · identity 34 · membership 18 · auth 46
-- =============================================================================

BEGIN;

INSERT INTO organization (id, legal_name, kind, region, comuna_cut) VALUES
  ('00000000-0000-4000-8000-000000000007',
   'Gobierno Regional de Ñuble',
   'estado',
   'Ñuble',
   '16101')
ON CONFLICT (id) DO UPDATE
  SET kind = EXCLUDED.kind,
      region = EXCLUDED.region,
      comuna_cut = EXCLUDED.comuna_cut,
      legal_name = EXCLUDED.legal_name;

INSERT INTO person (id, full_name) VALUES
  ('00000000-0000-4000-8000-000000000024', 'Elena del Gobierno Regional')
ON CONFLICT (id) DO NOTHING;

INSERT INTO vt_identity (id, person_id) VALUES
  ('00000000-0000-4000-8000-000000000034', '00000000-0000-4000-8000-000000000024')
ON CONFLICT (id) DO NOTHING;

-- Sin OIDC: la suite e2e acuña la sesión por identityId + organizationId.
INSERT INTO authentication_identity (id, vt_identity_id, provider, subject, email_verified) VALUES
  ('00000000-0000-4000-8000-000000000046',
   '00000000-0000-4000-8000-000000000034',
   'mock-oidc', 'user-elena-gore', true)
ON CONFLICT (id) DO NOTHING;

SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000007', true);
INSERT INTO membership (id, vt_identity_id, organization_id, role, status) VALUES
  ('00000000-0000-4000-8000-000000000018',
   '00000000-0000-4000-8000-000000000034',
   '00000000-0000-4000-8000-000000000007',
   'gestor_regional',
   'active')
ON CONFLICT (id) DO NOTHING;

-- Sello de quien otorga: una identidad del corpus (María). El disparador de la
-- 0112 exige granted_by = vt_current_identity() y granted_at = now().
SELECT set_config('vt.identity_id', '00000000-0000-4000-8000-000000000031', true);
INSERT INTO regional_observation (observer_organization_id, region, granted_by)
SELECT o.id, btrim(o.region), vt_current_identity()
  FROM organization o
 WHERE o.id = '00000000-0000-4000-8000-000000000007'
   AND NOT EXISTS (
         SELECT 1 FROM regional_observation r
          WHERE r.observer_organization_id = o.id
            AND r.revoked_at IS NULL
       );

COMMIT;
