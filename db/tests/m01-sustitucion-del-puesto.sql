-- VT-M01-RF-009 (P0) / VT-US-0014 — lo que el motor impone en una sustitución.
--
-- El servicio ya tiene sus siete pruebas contra la base. Esto ataca la capa de
-- abajo: lo que seguiría siendo cierto aunque alguien escribiera otro servicio,
-- o llamara con psql. Las dos claves foráneas COMPUESTAS son el centro: obligan
-- a que las dos membresías estén en la misma organización y con el mismo rol,
-- que es la definición de «el mismo puesto».
-- Para el juez de la puerta (#361): los casos que esta suite da hoy, como mínimo.
-- juez: al menos 13 PASA
\set ON_ERROR_STOP off
-- #333 (0085): el puesto que se traspasa es `gestor_regional`, así que la
-- organización de esta suite es la SECRETARÍA TÉCNICA (tipo operador), que es
-- donde ese rol se da. Hasta el 07-10-2026 era la UnACh, una universidad, donde
-- ya no se puede crear un gestor regional. Las reglas que se miden —mismo
-- puesto, misma organización, con motivo, una vez por vez— son las mismas.
\set ST       '00000000-0000-4000-8000-000000000002'
\set AGRICOLA '00000000-0000-4000-8000-000000000004'
\set MARIA    '00000000-0000-4000-8000-000000000031'
\set RODRIGO  '00000000-0000-4000-8000-000000000032'
\set CARLA    '00000000-0000-4000-8000-000000000033'

BEGIN;
-- La membresía «de OTRO rol en la MISMA organización» que pide el bloque (a)
-- sólo puede existir como una ANTERIOR a la regla: en una organización hay hoy
-- un único rol válido. Se planta con el disparador apagado sólo para esta
-- sentencia y antes de tomar el rol de la aplicación, que no puede apagarlo.
ALTER TABLE membership DISABLE TRIGGER membership_rol_corresponde_al_tipo;
INSERT INTO membership (vt_identity_id, organization_id, role, status)
VALUES (:'CARLA', :'ST', 'gestor_institucional', 'active');
ALTER TABLE membership ENABLE TRIGGER membership_rol_corresponde_al_tipo;

-- La membresía «de OTRA organización» del bloque (c) también se busca aquí,
-- antes de tomar el rol de la aplicación. Desde la 0075 un inquilino no lee las
-- membresías de otro, así que este SELECT hecho más abajo no devolvía filas:
-- la variable quedaba sin valor y el bloque (c) «fallaba» por un error de
-- sintaxis, no por la clave que dice medir. Medido el 07-10-2026 sobre HEAD,
-- antes de tocar este archivo: `no rows returned for \gset` y, en (c),
-- `syntax error at or near ":"`. El juez sólo exige que haya un ERROR.
SELECT id AS m_otra_org FROM membership
 WHERE organization_id = :'AGRICOLA' ORDER BY id LIMIT 1 \gset

SET LOCAL ROLE vt_app_runtime;
SELECT set_config('vt.organization_id', :'ST', true);

-- Dos membresías del mismo puesto en la Secretaría Técnica para tener con qué
-- jugar, más la de otro rol (plantada arriba) y otra de otra organizacion.
INSERT INTO membership (vt_identity_id, organization_id, role, status)
VALUES (:'RODRIGO', :'ST', 'gestor_regional', 'active')
ON CONFLICT (vt_identity_id, organization_id, role) DO UPDATE SET status = 'active';
SELECT id AS m_saliente FROM membership
 WHERE vt_identity_id = :'RODRIGO' AND organization_id = :'ST' AND role = 'gestor_regional' \gset

INSERT INTO membership (vt_identity_id, organization_id, role, status)
VALUES (:'CARLA', :'ST', 'gestor_regional', 'active')
ON CONFLICT (vt_identity_id, organization_id, role) DO UPDATE SET status = 'active';
SELECT id AS m_sucesora FROM membership
 WHERE vt_identity_id = :'CARLA' AND organization_id = :'ST' AND role = 'gestor_regional' \gset

SELECT id AS m_otro_rol FROM membership
 WHERE vt_identity_id = :'CARLA' AND organization_id = :'ST' AND role = 'gestor_institucional' \gset

\echo '=== (a) sucesor con OTRO rol: no es el mismo puesto ==='
SAVEPOINT a;
INSERT INTO membership_substitution
  (organization_id, outgoing_membership_id, successor_membership_id, role, reason, performed_by)
VALUES (:'ST', :'m_saliente', :'m_otro_rol', 'gestor_regional', 'se marcha', :'MARIA');
\echo '     ^ debe fallar por sustitucion_sucesor_es_del_puesto: el rol no coincide'
ROLLBACK TO a;

\echo ''
\echo '=== (b) el mismo puesto pero declarando OTRO rol en la fila ==='
SAVEPOINT b;
INSERT INTO membership_substitution
  (organization_id, outgoing_membership_id, successor_membership_id, role, reason, performed_by)
VALUES (:'ST', :'m_saliente', :'m_sucesora', 'gestor_institucional', 'se marcha', :'MARIA');
\echo '     ^ debe fallar: la fila miente sobre que puesto se traspasa'
ROLLBACK TO b;

\echo ''
\echo '=== (c) sucesor de OTRA organizacion ==='
SAVEPOINT c;
INSERT INTO membership_substitution
  (organization_id, outgoing_membership_id, successor_membership_id, role, reason, performed_by)
VALUES (:'ST', :'m_saliente', :'m_otra_org', 'gestor_regional', 'se marcha', :'MARIA');
\echo '     ^ debe fallar: el sucesor no es de esta organizacion'
ROLLBACK TO c;

\echo ''
\echo '=== (d) motivo vacio ==='
SAVEPOINT d;
INSERT INTO membership_substitution
  (organization_id, outgoing_membership_id, successor_membership_id, role, reason, performed_by)
VALUES (:'ST', :'m_saliente', :'m_sucesora', 'gestor_regional', '   ', :'MARIA');
\echo '     ^ debe fallar por sustitucion_motivo_no_vacio: sin motivo es una revocacion disfrazada'
ROLLBACK TO d;

\echo ''
\echo '=== (e) sustituirse a si misma ==='
SAVEPOINT e;
INSERT INTO membership_substitution
  (organization_id, outgoing_membership_id, successor_membership_id, role, reason, performed_by)
VALUES (:'ST', :'m_saliente', :'m_saliente', 'gestor_regional', 'se marcha', :'MARIA');
\echo '     ^ debe fallar por sustitucion_no_es_a_si_misma'
ROLLBACK TO e;

\echo ''
\echo '=== (f) EL LADO QUE DEBE PASAR: mismo puesto, misma organizacion, con motivo ==='
INSERT INTO membership_substitution
  (organization_id, outgoing_membership_id, successor_membership_id, role, reason, performed_by)
VALUES (:'ST', :'m_saliente', :'m_sucesora', 'gestor_regional', 'se marcha al sector privado', :'MARIA');
SELECT role, reason FROM membership_substitution WHERE outgoing_membership_id = :'m_saliente';

\echo ''
\echo '=== (g) el mismo puesto, traspasado dos veces ==='
SAVEPOINT g;
INSERT INTO membership_substitution
  (organization_id, outgoing_membership_id, successor_membership_id, role, reason, performed_by)
VALUES (:'ST', :'m_saliente', :'m_sucesora', 'gestor_regional', 'otra vez', :'MARIA');
\echo '     ^ debe fallar por sustitucion_una_por_saliente: un puesto se traspasa una vez'
ROLLBACK TO g;

\echo ''
\echo '=== (h) reescribir el motivo despues ==='
SAVEPOINT h;
UPDATE membership_substitution SET reason = 'otra cosa' WHERE outgoing_membership_id = :'m_saliente';
\echo '     ^ debe fallar: no hay GRANT UPDATE, una sustitucion ocurrio y no se edita'
ROLLBACK TO h;

\echo ''
\echo '=== (i) borrarla ==='
SAVEPOINT i;
DELETE FROM membership_substitution WHERE outgoing_membership_id = :'m_saliente';
\echo '     ^ debe fallar: tampoco hay GRANT DELETE'
ROLLBACK TO i;

\echo ''
\echo '=== (j) escribir una sustitucion en OTRA organizacion desde esta ==='
SAVEPOINT j;
INSERT INTO membership_substitution
  (organization_id, outgoing_membership_id, successor_membership_id, role, reason, performed_by)
VALUES (:'AGRICOLA', :'m_saliente', :'m_sucesora', 'gestor_regional', 'colada', :'MARIA');
\echo '     ^ debe fallar: la politica de RLS comprueba WITH CHECK'
ROLLBACK TO j;

\echo ''
\echo '=== (l) EL LADO QUE DEBE PASAR: quien vuelve se puede volver a sustituir ==='
-- Anadido el 07-09-2026 tras una revision adversarial. La 0039 tenia
-- UNIQUE (outgoing_membership_id) con esta premisa escrita al lado: «un puesto
-- se traspasa UNA vez; la siguiente sustitucion es la de la membresia del
-- sucesor, que es otra fila». Era falsa: el servicio REACTIVA la fila del
-- sucesor en vez de crear otra, asi que la misma membresia volvia a ser un
-- puesto ocupado con el id ya gastado, y la segunda sustitucion daba 500 en un
-- P0. Lo arregla la 0046: una sustitucion VIVA por saliente, no una en la vida.
-- El traspaso vivo lo dejo el bloque (f), que no hace ROLLBACK: es el estado
-- real tras una sustitucion. Aqui se prueba lo que pasa cuando la persona VUELVE.
SAVEPOINT l;
UPDATE membership SET status = 'revoked' WHERE id = :'m_saliente';
-- La persona vuelve: el trigger de la 0046 cierra el traspaso anterior.
UPDATE membership SET status = 'active' WHERE id = :'m_saliente';
INSERT INTO membership_substitution
  (organization_id, outgoing_membership_id, successor_membership_id, role, reason, performed_by)
VALUES (:'ST', :'m_saliente', :'m_sucesora', 'gestor_regional', 'segunda salida', :'MARIA');
\echo '     ^ debe pasar: el traspaso anterior quedo cerrado al volver'
SELECT count(*) AS vivas FROM membership_substitution
 WHERE outgoing_membership_id = :'m_saliente' AND vigente;
ROLLBACK TO l;

\echo ''
\echo '=== (m) y DOS traspasos vivos del mismo puesto siguen sin poder existir ==='
-- El de (f) sigue vivo y la persona NO ha vuelto: un segundo traspaso a la vez.
SAVEPOINT m;
INSERT INTO membership_substitution
  (organization_id, outgoing_membership_id, successor_membership_id, role, reason, performed_by)
VALUES (:'ST', :'m_saliente', :'m_sucesora', 'gestor_regional', 'dos a la vez', :'MARIA');
\echo '     ^ debe fallar: es lo que la 0039 queria impedir, y lo sigue impidiendo'
ROLLBACK TO m;

\echo ''
\echo '=== (k) EL LADO QUE DEBE PASAR: la otra organizacion no ve la nuestra ==='
SELECT count(*) AS ve_la_secretaria FROM membership_substitution;
SELECT set_config('vt.organization_id', :'AGRICOLA', true);
SELECT count(*) AS ve_agricola FROM membership_substitution;

ROLLBACK;
