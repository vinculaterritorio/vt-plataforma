-- seed-test-tenants.sql — Fixtures Org A / Org B para la suite cross-tenant
-- Datos sintéticos. Nunca datos productivos en pruebas (VT-SEC-SDLC-001).
--
-- #333 (0085, I-4): las DOS son `empresa` y sus personas llevan el rol que
-- corresponde a ese tipo. Hasta el 07-10-2026 Org A era `universidad` y las dos
-- membresías `gestor_institucional`: Org A tenía una necesidad sin ser empresa
-- y Org B un rol que no es el de una empresa. La 0085 ya no deja sembrar eso.
-- A la suite le da igual el tipo: lo que mide es que una organización no lee ni
-- escribe lo de la otra, y para tener una necesidad cada una tiene que ser
-- empresa.
BEGIN;

INSERT INTO organization (legal_name, kind) VALUES ('Org A', 'empresa'), ('Org B', 'empresa');

INSERT INTO person (full_name) VALUES ('Persona A'), ('Persona B');
INSERT INTO vt_identity (person_id) SELECT id FROM person;

INSERT INTO membership (vt_identity_id, organization_id, role)
SELECT i.id, o.id, 'representante_empresarial'
FROM vt_identity i
JOIN person p ON p.id = i.person_id
JOIN organization o ON (p.full_name='Persona A' AND o.legal_name='Org A')
                    OR (p.full_name='Persona B' AND o.legal_name='Org B');

INSERT INTO need (organization_id, created_by, title, description)
SELECT o.id, i.id, 'Necesidad privada de A', 'Sólo A debe verla'
FROM organization o JOIN person p ON p.full_name='Persona A'
JOIN vt_identity i ON i.person_id = p.id WHERE o.legal_name='Org A';

INSERT INTO need (organization_id, created_by, title, description)
SELECT o.id, i.id, 'Necesidad privada de B', 'Sólo B debe verla'
FROM organization o JOIN person p ON p.full_name='Persona B'
JOIN vt_identity i ON i.person_id = p.id WHERE o.legal_name='Org B';

INSERT INTO challenge (organization_id, need_id, created_by, title)
SELECT n.organization_id, n.id, n.created_by, 'Desafío privado de B'
FROM need n WHERE n.title = 'Necesidad privada de B';

-- ── #327: los actores que NO son la dueña ───────────────────────────────────
-- Org A y Org B, arriba, no se tocan. Para medir quién lee y quién escribe una
-- necesidad AJENA hacen falta los otros tipos de organización y una necesidad
-- ya CONVERTIDA, que es el estado que más abre (0083). Se siembran en la
-- situación MÁS ABIERTA posible —las cinco organizaciones declaran la misma
-- región— para que lo que `cross-tenant.sql` afirma cerrado lo esté de verdad y
-- no porque falte un dato.
--
-- Org D es la OTRA EMPRESA, y tiene que declarar la región: Org A y Org B no la
-- declaran, y con ellas «otra empresa no lee» salía en verde aunque la regla
-- dejara de mirar el tipo de quien lee (mutación de control del 13-10-2026).
--
-- Cada persona lleva el rol del tipo de su organización (0085, I-4).
INSERT INTO organization (legal_name, kind, region) VALUES
  ('Org C',         'empresa',     'Ñuble'),
  ('Org D',         'empresa',     'Ñuble'),
  ('Universidad U', 'universidad', 'Ñuble'),
  ('Organismo E',   'estado',      'Ñuble'),
  ('Operador O',    'operador',    'Ñuble');

INSERT INTO person (full_name) VALUES
  ('Persona C'), ('Persona D'), ('Persona U'), ('Persona E'), ('Persona O');
INSERT INTO vt_identity (person_id)
SELECT id FROM person
 WHERE full_name IN ('Persona C', 'Persona D', 'Persona U', 'Persona E', 'Persona O');

INSERT INTO membership (vt_identity_id, organization_id, role)
SELECT i.id, o.id, vt_rol_que_corresponde_al_tipo(o.kind)
FROM vt_identity i
JOIN person p ON p.id = i.person_id
JOIN organization o ON (p.full_name='Persona C' AND o.legal_name='Org C')
                    OR (p.full_name='Persona D' AND o.legal_name='Org D')
                    OR (p.full_name='Persona U' AND o.legal_name='Universidad U')
                    OR (p.full_name='Persona E' AND o.legal_name='Organismo E')
                    OR (p.full_name='Persona O' AND o.legal_name='Operador O');

INSERT INTO need (organization_id, created_by, title, description, status)
SELECT o.id, i.id, v.titulo, 'Sólo C la escribe', v.estado
FROM organization o
JOIN person p ON p.full_name='Persona C'
JOIN vt_identity i ON i.person_id = p.id
CROSS JOIN (VALUES ('Necesidad convertida de C', 'converted'),
                   ('Borrador de C',             'draft')) AS v(titulo, estado)
WHERE o.legal_name='Org C';

-- #355 (0112, interina I-29): el gobierno regional se reconoce por una RELACIÓN
-- de observación, no por ser `estado`. Organismo E la tiene, otorgada como la
-- otorga la administración (sello de la sesión, región declarada de la
-- organización); Organismo F es otro `estado` de la misma región, sin relación
-- (CORFO, SERCOTEC). Se siembra como superusuario, con la identidad fijada para
-- que el disparador de la 0112 reciba su sello.
INSERT INTO organization (legal_name, kind, region) VALUES ('Organismo F', 'estado', 'Ñuble');
INSERT INTO person (full_name) VALUES ('Persona P');
INSERT INTO vt_identity (person_id) SELECT id FROM person WHERE full_name = 'Persona P';
SELECT set_config('vt.identity_id',
                  (SELECT i.id::text FROM vt_identity i JOIN person p ON p.id = i.person_id WHERE p.full_name = 'Persona P'),
                  true);
INSERT INTO regional_observation (observer_organization_id, region, granted_by)
SELECT o.id, btrim(o.region), vt_current_identity()
  FROM organization o WHERE o.legal_name = 'Organismo E';

COMMIT;
