-- seed-test-tenants.sql — Fixtures Org A / Org B para la suite cross-tenant
-- Datos sintéticos. Nunca datos productivos en pruebas (VT-SEC-SDLC-001).
BEGIN;

INSERT INTO organization (legal_name, name, kind) VALUES ('Org A', 'Org A', 'universidad'), ('Org B', 'Org B', 'empresa');

INSERT INTO person (full_name) VALUES ('Persona A'), ('Persona B');
INSERT INTO vt_identity (person_id) SELECT id FROM person;

INSERT INTO membership (vt_identity_id, organization_id, role)
SELECT i.id, o.id, 'gestor_institucional'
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

COMMIT;
