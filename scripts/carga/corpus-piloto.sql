-- Corpus de carga del piloto del canal territorial (#462, #463, #465).
--
-- SÓLO para una base desechable de medición (`vt_e2e_mr_…`), nunca para `vt`,
-- `vt_dev` ni producción: son datos sintéticos, y el repositorio no admite
-- datos sintéticos fuera de las bases de prueba. `scripts/carga/medir-piloto.sh`
-- es quien lo aplica y se niega con otro nombre de base.
--
-- Volumen (decisión del dueño, 23-10: «stack local con corpus sembrado del
-- piloto»; propuesta del canal, 19-10): 21 comunas de Ñuble, una organización
-- territorial por comuna, ~120 necesidades por semestre → dos semestres, 240
-- necesidades. Una de cada cuatro, convertida en desafío.
--
-- Se aplica como superusuario sobre una base recién construida desde
-- db/migrations con la siembra de la puerta.

BEGIN;

-- Una organización territorial por comuna de Ñuble, con su gestor.
CREATE TEMP TABLE carga_territorial AS
SELECT row_number() OVER (ORDER BY c.cut) AS n, c.cut, c.nombre,
       gen_random_uuid() AS org_id, gen_random_uuid() AS persona_id, gen_random_uuid() AS identidad_id
  FROM comuna c
 WHERE c.cut LIKE '16%';

INSERT INTO organization (id, legal_name, kind, comuna_cut)
SELECT org_id, 'Territorial de carga — ' || nombre, 'territorial', cut FROM carga_territorial;

INSERT INTO person (id, full_name)
SELECT persona_id, 'Gestor de carga ' || lpad(n::text, 2, '0') FROM carga_territorial;

INSERT INTO vt_identity (id, person_id)
SELECT identidad_id, persona_id FROM carga_territorial;

INSERT INTO membership (vt_identity_id, organization_id, role, status)
SELECT identidad_id, org_id, 'gestor_regional', 'active' FROM carga_territorial;

-- 240 necesidades repartidas entre las 21 territoriales.
CREATE TEMP TABLE carga_necesidad AS
SELECT g AS n, gen_random_uuid() AS id, t.org_id, t.identidad_id, t.cut, t.nombre,
       CASE WHEN g % 4 = 0 THEN 'converted' WHEN g % 7 = 0 THEN 'structured' ELSE 'draft' END AS estado
  FROM generate_series(1, 240) g
  JOIN carga_territorial t ON t.n = ((g - 1) % 21) + 1;

INSERT INTO need (id, organization_id, created_by, title, description, original_text, territory, commune_cut,
                  origin, status, visibility, sector_code, contact_email, beneficiary_kind, urgency,
                  collection_program, estimated_beneficiaries)
SELECT id, org_id, identidad_id,
       'Necesidad de carga ' || lpad(n::text, 3, '0') || ' — ' || nombre,
       repeat('Texto sintético de la medición de carga del piloto. ', 8),
       repeat('Texto sintético de la medición de carga del piloto. ', 8),
       nombre, cut,
       CASE WHEN n % 3 = 0 THEN 'canal_archivo' ELSE 'canal_formulario' END,
       estado,
       CASE WHEN estado = 'converted' THEN 'ecosystem' ELSE 'private' END,
       (SELECT code FROM need_sector ORDER BY code OFFSET (n % (SELECT count(*) FROM need_sector)) LIMIT 1),
       'gestion@territorial-de-carga.invalid',
       (ARRAY['personas','familias','organizaciones','territorio'])[1 + n % 4],
       (ARRAY['baja','media','alta'])[1 + n % 3],
       'diagnostico_21_comunas',
       10 * (n % 30)
  FROM carga_necesidad;

-- Las convertidas, con su desafío. Un desafío en borrador es privado
-- (challenge_visibilidad_sigue_al_estado); publicarlo es del motor del ciclo.
INSERT INTO challenge (organization_id, need_id, created_by, title, status, visibility)
SELECT org_id, id, identidad_id, 'Desafío de carga ' || lpad(n::text, 3, '0'), 'draft', 'private'
  FROM carga_necesidad
 WHERE estado = 'converted';

SELECT 'territoriales ' || (SELECT count(*) FROM carga_territorial)
    || ' · necesidades ' || (SELECT count(*) FROM carga_necesidad)
    || ' · desafíos ' || (SELECT count(*) FROM carga_necesidad WHERE estado = 'converted') AS corpus;

COMMIT;
