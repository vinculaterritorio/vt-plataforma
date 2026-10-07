-- consulta-membresias-fuera-de-regla.sql — #333, decisión interina I-4 del 07-10-2026
--
-- SÓLO LECTURA. No escribe, no corrige y no borra nada: una transacción
-- READ ONLY que termina en ROLLBACK. Se puede correr en producción.
--
-- QUÉ LISTA. La regla es «rol y tipo de organización van atados»:
--
--     empresa     → representante_empresarial
--     universidad → gestor_institucional
--     operador    → gestor_regional
--     estado      → gestor_regional
--
-- La migración 0085 la impone para lo NUEVO (dar una membresía, cambiarle el
-- rol, reactivarla; insertar una necesidad). Lo que ya existía y no encaja NO
-- se corrige solo: se lista aquí y decide una persona.
--
--   (1) Membresías ACTIVAS cuyo rol no es el del tipo de su organización. Es
--       la lista que pide #333. Cada fila es alguien que hoy entra con un rol
--       que ya no se podría dar ahí. Desde la 0085 esa membresía:
--         · no registra necesidades si la organización no es una empresa;
--         · no se puede reactivar si se revoca, ni traspasar;
--         · sí se puede revocar, o cambiar al rol que corresponde.
--   (2) Lo mismo, sin importar el estado: cuántas hay revocadas o suspendidas.
--       No dan acceso; se cuentan porque ya no se pueden reactivar.
--   (3) Invitaciones por correo sin usar cuyo rol no corresponde. El ingreso
--       ya no las concede (se las salta y lo anota en la bitácora de la
--       organización que invitó); quien invitó puede retirarlas.
--   (4) Necesidades cuya organización dueña no es una empresa, por tipo y
--       estado. Siguen siendo de su organización y se siguen pudiendo editar;
--       lo que no se puede es crear otra ahí.
--  (4b) AVISO — DECIDIR ANTES DE PONER EN REGLA. Una necesidad la edita quien
--       tiene `representante_empresarial` o `gestor_institucional` en su
--       organización. En una organización `estado` u `operador` el rol que
--       corresponde es `gestor_regional`, que NO edita necesidades. O sea: las
--       necesidades de un organismo del Estado hoy las edita, si acaso, una
--       membresía fuera de regla, y el día que esa membresía se ponga en regla
--       —cambiándole el rol o revocándola— esas necesidades quedan en SÓLO
--       LECTURA para toda su organización (en la copia de producción del
--       01-10-2026: 2 necesidades de una organización `estado`, editables sólo
--       por una membresía `gestor_institucional` fuera de regla). Hay que
--       decidir antes qué pasa con estas necesidades. Esta consulta no cambia
--       ningún dato; el bloque sólo las cuenta y dice quién las edita hoy.
--
-- DATOS PERSONALES. El bloque (1) trae el NOMBRE de la persona: sin él no se
-- puede decidir qué hacer con cada membresía. No trae correos ni documentos.
-- La salida no se pega en una issue ni en un chat: se guarda donde se guardan
-- las evidencias con datos personales, o se pega sin la columna `persona`.
--
-- CON QUÉ ROL. `membership` y `need` llevan RLS forzada: con el rol de la
-- aplicación o con el migrador, sin inquilino fijado, esta consulta devolvería
-- CERO filas y parecería que todo está en regla. Por eso lleva
-- `SET LOCAL row_security = off`: con un rol que no puede saltarse la RLS
-- FALLA («query would be affected by row-level security policy») en vez de
-- callar. Hay que correrla como superusuario:
--
--   local:       docker exec -i vt_postgres psql -X -U postgres -d vt \
--                  -f - < docs/operaciones/consulta-membresias-fuera-de-regla.sql
--   producción:  ssh vt-pg 'psql -X "${DATABASE_URL%/*}/vt" -f -' \
--                  < docs/operaciones/consulta-membresias-fuera-de-regla.sql
--
-- NO DEPENDE DE LA 0085. La regla va escrita aquí dentro, así que sirve para
-- medir una base ANTES de migrarla. Si la 0085 ya está aplicada, el último
-- bloque comprueba que esta tabla y `vt_rol_que_corresponde_al_tipo` dicen lo
-- mismo.

\set ON_ERROR_STOP on
\pset pager off

BEGIN TRANSACTION READ ONLY;
SET LOCAL row_security = off;

-- La regla, en UN sitio de este archivo: una variable de psql con la tabla
-- escrita como VALUES, que cada bloque une con `LEFT JOIN :regla`. No se crea
-- nada, ni siquiera temporal: una transacción READ ONLY no deja crear objetos.
\set regla '(VALUES (''empresa'', ''representante_empresarial''), (''universidad'', ''gestor_institucional''), (''operador'', ''gestor_regional''), (''estado'', ''gestor_regional'')) AS r(tipo, rol_que_corresponde)'

\echo
\echo '== (0) Qué base es =='
SELECT current_database() AS base,
       coalesce(inet_server_addr()::text, 'socket local') AS servidor,
       inet_server_port() AS puerto,
       current_user AS rol,
       now() AS medido_el;

\echo
\echo '== (1) Membresías ACTIVAS cuyo rol no corresponde al tipo de su organización =='
SELECT o.legal_name                       AS organizacion,
       o.kind                             AS tipo,
       m.role                             AS rol_que_tiene,
       coalesce(r.rol_que_corresponde, '(tipo sin regla)') AS rol_que_corresponde,
       p.full_name                        AS persona,
       m.id                               AS membership_id,
       m.valid_from::date                 AS desde,
       m.valid_until::date                AS hasta,
       m.last_used_at::date               AS ultimo_uso
  FROM membership m
  JOIN organization o ON o.id = m.organization_id
  JOIN vt_identity vi ON vi.id = m.vt_identity_id
  JOIN person p       ON p.id = vi.person_id
  LEFT JOIN :regla ON r.tipo = o.kind
 WHERE m.status = 'active'
   AND m.role IS DISTINCT FROM r.rol_que_corresponde
 ORDER BY o.kind, o.legal_name, m.role, p.full_name;

\echo
\echo '== (1b) El mismo conteo, por tipo y rol (sin datos personales) =='
SELECT o.kind AS tipo, m.role AS rol_que_tiene,
       coalesce(r.rol_que_corresponde, '(tipo sin regla)') AS rol_que_corresponde,
       count(*) AS membresias_activas
  FROM membership m
  JOIN organization o ON o.id = m.organization_id
  LEFT JOIN :regla ON r.tipo = o.kind
 WHERE m.status = 'active'
   AND m.role IS DISTINCT FROM r.rol_que_corresponde
 GROUP BY 1, 2, 3
 ORDER BY 1, 2;

\echo
\echo '== (1c) Para comparar: todas las membresías activas, por tipo y rol =='
SELECT o.kind AS tipo, m.role AS rol,
       (m.role IS NOT DISTINCT FROM r.rol_que_corresponde) AS en_regla,
       count(*) AS membresias_activas
  FROM membership m
  JOIN organization o ON o.id = m.organization_id
  LEFT JOIN :regla ON r.tipo = o.kind
 WHERE m.status = 'active'
 GROUP BY 1, 2, 3
 ORDER BY 1, 2;

\echo
\echo '== (2) Fuera de regla en CUALQUIER estado (las no activas ya no se reactivan) =='
SELECT m.status AS estado, o.kind AS tipo, m.role AS rol_que_tiene, count(*) AS membresias
  FROM membership m
  JOIN organization o ON o.id = m.organization_id
  LEFT JOIN :regla ON r.tipo = o.kind
 WHERE m.role IS DISTINCT FROM r.rol_que_corresponde
 GROUP BY 1, 2, 3
 ORDER BY 1, 2, 3;

\echo
\echo '== (3) Invitaciones por correo SIN USAR cuyo rol no corresponde (el ingreso ya no las concede) =='
SELECT o.legal_name AS organizacion, o.kind AS tipo, mp.role AS rol_invitado,
       coalesce(r.rol_que_corresponde, '(tipo sin regla)') AS rol_que_corresponde,
       mp.id AS invitacion_id, mp.creada_en::date AS creada_el
  FROM membership_pendiente mp
  JOIN organization o ON o.id = mp.organization_id
  LEFT JOIN :regla ON r.tipo = o.kind
 WHERE mp.concedida_a IS NULL
   AND mp.role IS DISTINCT FROM r.rol_que_corresponde
 ORDER BY o.legal_name, mp.creada_en;

\echo
\echo '== (4) Necesidades cuya organización dueña NO es una empresa, por tipo y estado =='
SELECT o.kind AS tipo, n.status AS estado, count(*) AS necesidades,
       count(DISTINCT n.organization_id) AS organizaciones
  FROM need n
  JOIN organization o ON o.id = n.organization_id
 WHERE o.kind IS DISTINCT FROM 'empresa'
 GROUP BY 1, 2
 ORDER BY 1, 2;

\echo
\echo '== (4b) AVISO: necesidades que quedarán en SÓLO LECTURA al poner en regla las membresías de su organización =='
\echo '        (organizaciones estado u operador: su rol, gestor_regional, no edita necesidades). Decidir antes qué pasa con ellas.'
SELECT o.legal_name AS organizacion, o.kind AS tipo,
       count(DISTINCT n.id) AS necesidades,
       count(DISTINCT m.id) FILTER (
         WHERE m.status = 'active' AND m.role IN ('representante_empresarial', 'gestor_institucional')
       ) AS membresias_activas_que_hoy_las_editan,
       count(DISTINCT m.id) FILTER (
         WHERE m.status = 'active' AND m.role IN ('representante_empresarial', 'gestor_institucional')
           AND m.role IS DISTINCT FROM r.rol_que_corresponde
       ) AS de_ellas_fuera_de_regla
  FROM need n
  JOIN organization o ON o.id = n.organization_id
  LEFT JOIN :regla ON r.tipo = o.kind
  LEFT JOIN membership m ON m.organization_id = o.id
 WHERE o.kind IN ('estado', 'operador')
 GROUP BY o.legal_name, o.kind
 ORDER BY o.kind, o.legal_name;

\echo
\echo '== (5) ¿Está aplicada la 0085, y dice lo mismo que esta consulta? =='
SELECT CASE
         WHEN to_regprocedure('public.vt_rol_que_corresponde_al_tipo(text)') IS NULL
           THEN 'la 0085 NO está aplicada en esta base: la regla todavía no se impone'
         ELSE 'la 0085 está aplicada'
       END AS migracion,
       (SELECT count(*) FROM pg_trigger
         WHERE tgname IN ('membership_rol_corresponde_al_tipo', 'need_la_registra_una_empresa',
                          'organization_tipo_no_cambia_con_historia')
           AND tgenabled = 'O' AND NOT tgisinternal) AS disparadores_encendidos_de_3;

-- Sólo si la función existe: se compara tipo por tipo. Con `\gexec` para que
-- una base sin la 0085 no falle al analizar una función que no tiene.
SELECT CASE WHEN to_regprocedure('public.vt_rol_que_corresponde_al_tipo(text)') IS NULL
  THEN $$SELECT 'sin la 0085 no hay con qué comparar' AS regla$$
  ELSE format($$SELECT r.tipo, r.rol_que_corresponde AS segun_esta_consulta,
                public.vt_rol_que_corresponde_al_tipo(r.tipo) AS segun_la_base,
                (public.vt_rol_que_corresponde_al_tipo(r.tipo) = r.rol_que_corresponde) AS coinciden
           FROM %s ORDER BY r.tipo$$, :'regla')
END \gexec

ROLLBACK;
