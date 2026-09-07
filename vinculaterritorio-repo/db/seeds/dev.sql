-- dev.sql — Fixtures para levantar el entorno local.
-- Datos sintéticos, nunca productivos (VT-SEC-SDLC-001). No se aplica en staging ni
-- en producción: existe para que el portal tenga algo que mostrar sin tenant.
--
-- Siembra dos situaciones que hacen falta para comprobar cualquier cosa de acceso:
--   · una persona con VARIAS membresías vigentes (WF-02) más una revocada;
--   · una segunda persona en OTRA organización, para poder comprobar el aislamiento.
--
-- Es idempotente. Ojo: `person` no tiene clave única sobre el nombre, así que un
-- ON CONFLICT no basta — hay que guardar cada inserción con NOT EXISTS o cada
-- ejecución crea personas nuevas y duplica las membresías.
--
-- Ejecutar como vt_migrator, después de las migraciones.

BEGIN;

INSERT INTO organization (legal_name, kind)
SELECT v.nombre, v.tipo
FROM (VALUES
        ('Universidad de Ejemplo',      'universidad'),
        ('Secretaría Técnica Regional', 'estado'),
        ('Empresa de Ejemplo',          'empresa'),
        ('Organización Sin Vigencia',   'operador')
     ) AS v(nombre, tipo)
WHERE NOT EXISTS (SELECT 1 FROM organization o WHERE o.legal_name = v.nombre);

INSERT INTO person (full_name)
SELECT v.nombre
FROM (VALUES
        ('Persona de Desarrollo'),
        ('Persona de Otra Institución'),
        ('María Fuentes'),
        ('Rodrigo Pérez'),
        ('Admin System')
     ) AS v(nombre)
WHERE NOT EXISTS (SELECT 1 FROM person p WHERE p.full_name = v.nombre);

INSERT INTO vt_identity (person_id)
SELECT p.id FROM person p
WHERE p.full_name IN (
  'Persona de Desarrollo',
  'Persona de Otra Institución',
  'María Fuentes',
  'Rodrigo Pérez',
  'Admin System'
)
  AND NOT EXISTS (SELECT 1 FROM vt_identity v WHERE v.person_id = p.id);

-- Membresías vigentes. La primera persona tiene dos, para que la pantalla de
-- contexto tenga algo que preguntar; la segunda, una en otra organización.
INSERT INTO membership (vt_identity_id, organization_id, role)
SELECT v.id, o.id, d.rol
FROM (VALUES
        ('Persona de Desarrollo',        'Universidad de Ejemplo',      'gestor_institucional'),
        ('Persona de Desarrollo',        'Secretaría Técnica Regional', 'gestor_regional'),
        ('Persona de Otra Institución',  'Empresa de Ejemplo',          'gestor_institucional')
     ) AS d(persona, org, rol)
JOIN person p       ON p.full_name  = d.persona
JOIN vt_identity v  ON v.person_id  = p.id
JOIN organization o ON o.legal_name = d.org
ON CONFLICT ON CONSTRAINT membership_unique DO NOTHING;

-- Una revocada: no debe aparecer en active_membership ni poder activarse.
INSERT INTO membership (vt_identity_id, organization_id, role, status)
SELECT v.id, o.id, 'gestor_institucional', 'revoked'
FROM person p
JOIN vt_identity v  ON v.person_id  = p.id AND p.full_name = 'Persona de Desarrollo'
JOIN organization o ON o.legal_name = 'Organización Sin Vigencia'
ON CONFLICT ON CONSTRAINT membership_unique DO NOTHING;

-- E2E Testing: Otorgar capacidad de plataforma al Admin System
INSERT INTO platform_admin (vt_identity_id)
SELECT v.id FROM person p
JOIN vt_identity v ON v.person_id = p.id
WHERE p.full_name = 'Admin System'
  AND NOT EXISTS (SELECT 1 FROM platform_admin pa WHERE pa.vt_identity_id = v.id);

-- E2E Testing: Crear identidades de autenticación para que TestSessionController las encuentre
-- María
INSERT INTO authentication_identity (vt_identity_id, provider, subject, email, email_verified)
SELECT v.id, 'google', 'google-oauth2|123456', 'maria@test.local', true
FROM person p
JOIN vt_identity v ON v.person_id = p.id
WHERE p.full_name = 'María Fuentes'
  AND NOT EXISTS (
    SELECT 1 FROM authentication_identity ai
    WHERE ai.vt_identity_id = v.id AND ai.subject = 'google-oauth2|123456'
  );

-- Rodrigo
INSERT INTO authentication_identity (vt_identity_id, provider, subject, email, email_verified)
SELECT v.id, 'google', 'google-oauth2|rodrigo', 'rodrigo@test.local', true
FROM person p
JOIN vt_identity v ON v.person_id = p.id
WHERE p.full_name = 'Rodrigo Pérez'
  AND NOT EXISTS (
    SELECT 1 FROM authentication_identity ai
    WHERE ai.vt_identity_id = v.id AND ai.subject = 'google-oauth2|rodrigo'
  );

-- Admin
INSERT INTO authentication_identity (vt_identity_id, provider, subject, email, email_verified)
SELECT v.id, 'google', 'google-oauth2|admin', 'admin@test.local', true
FROM person p
JOIN vt_identity v ON v.person_id = p.id
WHERE p.full_name = 'Admin System'
  AND NOT EXISTS (
    SELECT 1 FROM authentication_identity ai
    WHERE ai.vt_identity_id = v.id AND ai.subject = 'google-oauth2|admin'
  );

COMMIT;

\echo 'Membresías vigentes sembradas:'
SELECT p.full_name AS persona, o.legal_name AS organizacion, m.role AS rol
FROM active_membership m
JOIN organization o ON o.id = m.organization_id
JOIN vt_identity v  ON v.id = m.vt_identity_id
JOIN person p       ON p.id = v.person_id
ORDER BY p.full_name, o.legal_name;
