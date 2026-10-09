-- consulta-capacidades-fuera-de-regla.sql — #330, decisión interina I-4 del 07-10-2026
--
-- SÓLO LECTURA. No escribe, no corrige y no borra nada: una transacción
-- READ ONLY que termina en ROLLBACK. Se puede correr en producción.
--
-- REGLA DEL DUEÑO (05-10-2026 e I-4):
--   «La universidad es la única que crea y edita capacidades»
--   (rol gestor_institucional Y organización del contexto universidad).
--
-- QUÉ MIDE:
--   Capacidades registradas a nombre de organizaciones cuyo tipo NO es
--   'universidad' (empresas, operadores, organismos del estado).
--
-- DESTINO DE LAS FILAS:
--   No se borra ni se reasigna ninguna capacidad existente: su destino espera
--   la decisión del dueño del producto.
--
-- CON QUÉ ROL:
--   La tabla `capability` lleva RLS forzada (`capability_ecosistema_lectura` y
--   `capability_propia`). Para que esta consulta no devuelva cero filas o sólo
--   las de un tenant, requiere `SET LOCAL row_security = off`, lo que exige
--   correrla como superusuario / postgres:
--
--   local:       docker exec -i vt_postgres psql -X -U postgres -d vt \
--                  -f - < docs/operaciones/consulta-capacidades-fuera-de-regla.sql
--   producción:  ssh vt-pg 'psql -X "${DATABASE_URL%/*}/vt" -f -' \
--                  < docs/operaciones/consulta-capacidades-fuera-de-regla.sql

\set ON_ERROR_STOP on
\pset pager off

BEGIN TRANSACTION READ ONLY;
SET LOCAL row_security = off;

\echo
\echo '== (0) Qué base es =='
SELECT current_database() AS base,
       coalesce(inet_server_addr()::text, 'socket local') AS servidor,
       inet_server_port() AS puerto,
       current_user AS rol,
       now() AS medido_el;

\echo
\echo '== (1) Capacidades por tipo de organización, estado y visibilidad =='
SELECT o.kind                                            AS tipo_organizacion,
       c.validation_status                               AS estado_validacion,
       c.visibility                                      AS visibilidad,
       (o.kind = 'universidad')                          AS en_regla,
       count(*)                                          AS total_capacidades,
       count(DISTINCT c.organization_id)                 AS total_organizaciones
  FROM capability c
  JOIN organization o ON o.id = c.organization_id
 GROUP BY 1, 2, 3, 4
 ORDER BY en_regla DESC, o.kind, c.validation_status, c.visibility;

\echo
\echo '== (2) Resumen: en regla (universidad) vs fuera de regla (no universidad) =='
SELECT CASE
         WHEN o.kind = 'universidad' THEN 'EN REGLA: universidad'
         ELSE 'FUERA DE REGLA: ' || o.kind
       END                                               AS situacion,
       count(*)                                          AS total_capacidades,
       count(DISTINCT c.organization_id)                 AS organizaciones_afectadas
  FROM capability c
  JOIN organization o ON o.id = c.organization_id
 GROUP BY 1
 ORDER BY 1;

\echo
\echo '== (3) Detalle de capacidades FUERA DE REGLA (a nombre de organizaciones que no son universidad) =='
SELECT c.id                                              AS capability_id,
       o.legal_name                                      AS organizacion,
       o.kind                                            AS tipo_organizacion,
       c.title                                           AS titulo,
       c.subject_type                                    AS sujeto_tipo,
       coalesce(c.subject_unit, '—')                     AS unidad,
       c.validation_status                               AS estado_validacion,
       c.visibility                                      AS visibilidad,
       c.created_at::date                                AS creada_el
  FROM capability c
  JOIN organization o ON o.id = c.organization_id
 WHERE o.kind IS DISTINCT FROM 'universidad'
 ORDER BY o.kind, o.legal_name, c.created_at;

\echo
\echo '== (4) AVISO OPERATIVO: membresías en organizaciones no-universidad que tienen capacidades =='
\echo '        (muestra quiénes operaban en esas organizaciones para planificar comunicación)'
SELECT o.legal_name                                      AS organizacion,
       o.kind                                            AS tipo_organizacion,
       count(DISTINCT c.id)                              AS capacidades_fuera_de_regla,
       count(DISTINCT m.id) FILTER (
         WHERE m.status = 'active'
       )                                                 AS membresias_activas_totales,
       count(DISTINCT m.id) FILTER (
         WHERE m.status = 'active' AND m.role = 'gestor_institucional'
       )                                                 AS membresias_activas_con_gestor_institucional
  FROM organization o
  JOIN capability c ON c.organization_id = o.id
  LEFT JOIN membership m ON m.organization_id = o.id
 WHERE o.kind IS DISTINCT FROM 'universidad'
 GROUP BY o.legal_name, o.kind
 ORDER BY o.kind, o.legal_name;

\echo
\echo '== (5) Capacidades sin autor registrado (created_by IS NULL, decisión interina I-14) =='
SELECT count(*)                                          AS total_sin_autor,
       count(DISTINCT c.organization_id)                 AS organizaciones_afectadas
  FROM capability c
 WHERE c.created_by IS NULL;

SELECT c.id                                              AS capability_id,
       o.legal_name                                      AS organizacion,
       o.kind                                            AS tipo_organizacion,
       c.title                                           AS titulo,
       c.validation_status                               AS estado_validacion,
       c.created_at::date                                AS creada_el
  FROM capability c
  JOIN organization o ON o.id = c.organization_id
 WHERE c.created_by IS NULL
 ORDER BY o.legal_name, c.created_at;

ROLLBACK;
