-- =============================================================================
-- M08 — Formación continua, atacada por los dos lados.
--
-- El módulo no tiene P0, pero sí tiene una pregunta difícil: RF-003 pide
-- «agregar brechas compatibles de VARIAS organizaciones», y eso choca de frente
-- con el aislamiento por organización. Agrupar la brecha de una empresa con la
-- de otra revela que ambas tienen ese hueco, y eso no lo decide quien agrupa.
--
-- La respuesta es la misma que en M02: la dueña marca su brecha como
-- `ecosistema` o no la marca. Y no se pide por favor: `clusterable` es una
-- columna GENERADA a partir de la visibilidad, y el miembro del grupo la
-- referencia con una clave foránea compuesta. Da igual que la comprobación de
-- claves foráneas se salte RLS —que se la salta—: lo que se comprueba no es si
-- se ve, es cuánto vale.
--
-- Y RF-008: «finalización y resultados». Finalizada EQUIVALE a tener fecha y
-- resultado. Una participación «finalizada» sin resultado no dice nada.
-- =============================================================================
\set ON_ERROR_STOP off
\set UNACH '00000000-0000-4000-8000-000000000001'
\set AGRI  '00000000-0000-4000-8000-000000000004'
\set IDENT '00000000-0000-4000-8000-000000000031'
\set G1    'f0000000-0000-4000-8000-000000000001'
\set G2    'f0000000-0000-4000-8000-000000000002'
\set CL    'f0000000-0000-4000-8000-000000000010'
\set OF    'f0000000-0000-4000-8000-000000000020'

BEGIN;
SET LOCAL ROLE vt_app_runtime;
SELECT set_config('vt.organization_id', :'AGRI', true);

\echo '=== (1) EL LADO QUE DEBE PASAR: brecha de un sector, con etiqueta ==='
INSERT INTO training_gap (id, organization_id, title, scope_type, scope_label,
                          headcount, visibility, created_by)
VALUES (:'G1', :'AGRI', 'Manejo de cadena de frio', 'sector', 'Agroindustria',
        12, 'ecosistema', :'IDENT');
SELECT title, scope_type, visibility, clusterable FROM training_gap WHERE id = :'G1';

\echo ''
\echo '=== (2) DEBE FALLAR: brecha de una empresa sin decir cual ==='
SAVEPOINT s2;
INSERT INTO training_gap (organization_id, title, scope_type, headcount, created_by)
VALUES (:'AGRI', 'Sin empresa', 'empresa', 3, :'IDENT');
\echo '     ^ «empresa» exige la organizacion; si no, no se sabe de quien es la brecha'
ROLLBACK TO s2;

\echo ''
\echo '=== (3) DEBE FALLAR: brecha de un sector CON organizacion ==='
SAVEPOINT s3;
INSERT INTO training_gap (organization_id, title, scope_type, scope_label,
                          scope_organization_id, headcount, created_by)
VALUES (:'AGRI', 'Las dos cosas', 'sector', 'Agroindustria', :'AGRI', 3, :'IDENT');
\echo '     ^ el otro lado del o-uno-o-el-otro: un ambito es uno solo'
ROLLBACK TO s3;

\echo ''
\echo '=== (4) EL LADO QUE DEBE PASAR: una brecha NO compartida ==='
INSERT INTO training_gap (id, organization_id, title, scope_type, scope_organization_id,
                          headcount, visibility, created_by)
VALUES (:'G2', :'AGRI', 'Uso interno del ERP', 'empresa', :'AGRI', 4, 'institucional', :'IDENT');
SELECT title, visibility, clusterable FROM training_gap WHERE id = :'G2';
\echo '     ^ clusterable = false: nadie la agrupa'

\echo ''
\echo '=== (5) EL LADO QUE DEBE PASAR: crear el grupo y meter la compartida ==='
SELECT set_config('vt.organization_id', :'UNACH', true);
INSERT INTO training_gap_cluster (id, organization_id, title, created_by)
VALUES (:'CL', :'UNACH', 'Cadena de frio en Nuble', :'IDENT');
INSERT INTO training_gap_cluster_member (cluster_id, gap_id) VALUES (:'CL', :'G1');
SELECT count(*) AS agrupadas FROM training_gap_cluster_member WHERE cluster_id = :'CL';

\echo ''
\echo '=== (6) DEBE FALLAR: agrupar una brecha que su duena no comparte ==='
SAVEPOINT s6;
INSERT INTO training_gap_cluster_member (cluster_id, gap_id) VALUES (:'CL', :'G2');
\echo '     ^ clave foranea compuesta contra `clusterable`: la comprobacion de'
\echo '       claves se salta RLS, pero no se salta el VALOR de la columna'
ROLLBACK TO s6;

\echo ''
\echo '=== (7) EL LADO QUE DEBE PASAR: oferta y participacion ==='
INSERT INTO training_offer (id, organization_id, title, modality, hours, created_by)
VALUES (:'OF', :'UNACH', 'Diplomado en cadena de frio', 'mixta', 120, :'IDENT');
INSERT INTO training_offer_gap (offer_id, gap_id) VALUES (:'OF', :'G1');
INSERT INTO training_enrollment (id, offer_id, organization_id, person_label, created_by)
VALUES ('f0000000-0000-4000-8000-000000000030', :'OF', :'UNACH', 'Ana Soto', :'IDENT');
SELECT status FROM training_enrollment WHERE offer_id = :'OF';

\echo ''
\echo '=== (8) DEBE FALLAR: finalizar sin resultado (RF-008) ==='
SAVEPOINT s8;
UPDATE training_enrollment SET status = 'finalizada'
 WHERE id = 'f0000000-0000-4000-8000-000000000030';
\echo '     ^ «finalizada» sin resultado no dice nada de nadie'
ROLLBACK TO s8;

\echo ''
\echo '=== (9) EL LADO QUE DEBE PASAR: finalizar con fecha y resultado ==='
UPDATE training_enrollment
   SET status = 'finalizada', completed_on = current_date, result = 'aprobada'
 WHERE id = 'f0000000-0000-4000-8000-000000000030';
SELECT status, result, completed_on IS NOT NULL AS con_fecha
  FROM training_enrollment WHERE id = 'f0000000-0000-4000-8000-000000000030';

\echo ''
\echo '=== (10) La otra organizacion ve la compartida y no la interna ==='
SELECT set_config('vt.organization_id', :'UNACH', true);
SELECT count(*) AS ve_la_compartida FROM training_gap WHERE id = :'G1';
SELECT count(*) AS ve_la_interna    FROM training_gap WHERE id = :'G2';
\echo '     ^ 1 y 0'

ROLLBACK;
