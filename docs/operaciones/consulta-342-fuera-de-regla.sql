-- consulta-342-fuera-de-regla.sql — #342 (y un dato para la migración 0087)
--
-- SÓLO LECTURA. No escribe, no corrige y no borra nada: una transacción
-- READ ONLY que termina en ROLLBACK. Se puede correr en producción.
--
-- QUÉ MIDE. El cuarto criterio de #342: «se mide en producción, sólo lectura,
-- cuántas fuentes de financiamiento y membresías existen fuera de regla». Y lo
-- que hace falta saber ANTES de desplegar #342, porque el despliegue cambia
-- quién puede hacer qué:
--
--   (1) Membresías cuyo rol no es el del tipo de su organización, por tipo, rol
--       y estado. Es la regla de #333 (0085), y el hallazgo 1 de #342 las creó:
--       una gestora institucional daba «Gestor regional» en una universidad. El
--       detalle con nombres está en `consulta-membresias-fuera-de-regla.sql`;
--       aquí sólo se cuenta.
--   (2) El catálogo de financiamiento: cuántas fuentes, instrumentos y
--       convocatorias hay, y DESDE QUÉ TIPO DE ORGANIZACIÓN se registró o se
--       cambió cada una. El catálogo no guarda la organización (es común); la
--       guarda la bitácora: cada alta y cada cambio dejan un evento en
--       `audit_event` con el inquilino de quien lo hizo. «Fuera de regla» es lo
--       que entró o se tocó desde una organización que NO es `operador` —lo que
--       #342 deja de permitir (servicio + migración 0088)—. Lo que no tiene
--       evento lo sembró operación con el rol migrador.
--   (3) Esas mismas filas, una por una, para decidir qué se hace con ellas. Sin
--       datos personales: nombre de la fuente (dato público) y organización.
--   (4) QUIÉN PIERDE la administración al desplegar: membresías activas de
--       gestor institucional y gestor regional, por tipo de organización. Hoy
--       administran las membresías y la ficha de la suya; desde #342, no.
--   (5) QUIÉN LA TIENE después: cuántas identidades administran la plataforma
--       y en cuántas organizaciones tiene alguna de ellas una membresía activa.
--       Las rutas de administrar trabajan sobre la organización del CONTEXTO,
--       así que para revocar, invitar o editar la ficha de una organización
--       hace falta alguien de plataforma con membresía en ella. (5b) cuenta las
--       organizaciones con miembros donde NO hay nadie así: en ésas, tras el
--       despliegue, esas operaciones no las puede hacer nadie hasta que
--       plataforma se asigne ahí (`/admin/persons/…/assign-organization`, que
--       no pide contexto) o se decida otra forma.
--   (6) `platform_admin` por vía: cuántas filas hay con `origen = 'reclamo'`
--       (anteriores a #346). La 0087 no las toca y sigue dejándolas administrar;
--       hasta hoy su número en producción es NO MEDIDO. Y los otorgamientos
--       pendientes vivos, que son lo único que la función de la 0087 consume.
--   (7) Qué hay aplicado: si la 0085, la 0087 y la 0088 están ya en esta base.
--
-- DATOS PERSONALES. Ninguno: no trae nombres de personas ni correos. Los
-- identificadores de identidad del bloque (3) son internos.
--
-- CON QUÉ ROL. `membership` y `audit_event` llevan RLS forzada: con el rol de
-- la aplicación o con el migrador, sin inquilino fijado, esta consulta
-- devolvería CERO filas y parecería que todo está en regla. Por eso lleva
-- `SET LOCAL row_security = off`: con un rol que no puede saltarse la RLS FALLA
-- («query would be affected by row-level security policy») en vez de callar.
-- Hay que correrla como superusuario:
--
--   local:       docker exec -i vt_postgres psql -X -U postgres -d vt \
--                  -f - < docs/operaciones/consulta-342-fuera-de-regla.sql
--   producción:  ssh vt-pg 'psql -X "${DATABASE_URL%/*}/vt" -f -' \
--                  < docs/operaciones/consulta-342-fuera-de-regla.sql
--
-- NO DEPENDE DE NINGUNA MIGRACIÓN DE #342. Las reglas van escritas aquí dentro,
-- así que sirve para medir una base ANTES de migrarla. Los bloques que leen
-- columnas de la 0076 (`platform_admin.origen`) se saltan solos si no existen.

\set ON_ERROR_STOP on
\pset pager off

BEGIN TRANSACTION READ ONLY;
SET LOCAL row_security = off;

-- La regla de #333, en UN sitio de este archivo (ver consulta-membresias-fuera-de-regla.sql).
\set regla '(VALUES (''empresa'', ''representante_empresarial''), (''universidad'', ''gestor_institucional''), (''operador'', ''gestor_regional''), (''estado'', ''gestor_regional'')) AS r(tipo, rol_que_corresponde)'
-- Los seis eventos que deja mantener el catálogo (funding.service.ts).
\set eventos_del_catalogo '(''FundingSourceRegistered'', ''FundingSourceUpdated'', ''FundingInstrumentRegistered'', ''FundingInstrumentUpdated'', ''FundingCallRegistered'', ''FundingCallUpdated'')'

\echo
\echo '== (0) Qué base es =='
SELECT current_database() AS base,
       coalesce(inet_server_addr()::text, 'socket local') AS servidor,
       inet_server_port() AS puerto,
       current_user AS rol,
       now() AS medido_el;

\echo
\echo '== (1) Membresías cuyo rol no corresponde al tipo de su organización, por tipo, rol y estado =='
SELECT o.kind AS tipo, m.role AS rol_que_tiene,
       coalesce(r.rol_que_corresponde, '(tipo sin regla)') AS rol_que_corresponde,
       m.status AS estado, count(*) AS membresias
  FROM membership m
  JOIN organization o ON o.id = m.organization_id
  LEFT JOIN :regla ON r.tipo = o.kind
 WHERE m.role IS DISTINCT FROM r.rol_que_corresponde
 GROUP BY 1, 2, 3, 4
 ORDER BY 1, 2, 4;

\echo
\echo '== (1b) El total: activas fuera de regla, y de ellas las de gestor regional fuera de la Secretaría Técnica =='
SELECT count(*) FILTER (WHERE m.role IS DISTINCT FROM r.rol_que_corresponde) AS activas_fuera_de_regla,
       count(*) FILTER (WHERE m.role = 'gestor_regional' AND o.kind NOT IN ('operador', 'estado'))
         AS gestor_regional_donde_no_corresponde,
       count(*) FILTER (WHERE m.role = 'gestor_regional' AND o.kind = 'estado')
         AS gestor_regional_en_un_organismo_del_estado,
       count(*) FILTER (WHERE m.role = 'gestor_regional' AND o.kind = 'operador')
         AS gestor_regional_en_la_secretaria_tecnica,
       count(*) AS activas_en_total
  FROM membership m
  JOIN organization o ON o.id = m.organization_id
  LEFT JOIN :regla ON r.tipo = o.kind
 WHERE m.status = 'active';

\echo
\echo '== (2) El catálogo de financiamiento: cuánto hay =='
SELECT (SELECT count(*) FROM funding_source)     AS fuentes,
       (SELECT count(*) FROM funding_instrument) AS instrumentos,
       (SELECT count(*) FROM funding_call)       AS convocatorias;

\echo
\echo '== (2b) Desde qué TIPO de organización se registró o cambió: lo que no viene de un operador está fuera de regla =='
SELECT a.event_type AS evento,
       o.kind AS tipo_de_la_organizacion,
       (o.kind = 'operador') AS en_regla,
       count(*) AS eventos,
       count(DISTINCT a.subject_id) AS filas_del_catalogo,
       count(DISTINCT a.organization_id) AS organizaciones,
       min(a.occurred_at)::date AS primero,
       max(a.occurred_at)::date AS ultimo
  FROM audit_event a
  JOIN organization o ON o.id = a.organization_id
 WHERE a.event_type IN :eventos_del_catalogo
 GROUP BY 1, 2, 3
 ORDER BY 3, 2, 1;

\echo
\echo '== (2c) El total que pide el criterio: filas del catálogo registradas o cambiadas FUERA de regla =='
WITH tocadas AS (
  SELECT a.subject_type AS tabla, a.subject_id AS id,
         bool_or(o.kind <> 'operador') AS fuera_de_regla,
         bool_or(o.kind <> 'operador' AND a.event_type LIKE '%Registered') AS nacio_fuera_de_regla
    FROM audit_event a
    JOIN organization o ON o.id = a.organization_id
   WHERE a.event_type IN :eventos_del_catalogo
   GROUP BY 1, 2
), catalogo AS (
  SELECT 'funding_source' AS tabla, id FROM funding_source
  UNION ALL SELECT 'funding_instrument', id FROM funding_instrument
  UNION ALL SELECT 'funding_call', id FROM funding_call
)
SELECT c.tabla,
       count(*) AS filas,
       count(*) FILTER (WHERE t.id IS NULL) AS sin_evento_sembradas_por_operacion,
       count(*) FILTER (WHERE t.id IS NOT NULL AND NOT t.fuera_de_regla) AS en_regla,
       count(*) FILTER (WHERE t.nacio_fuera_de_regla) AS registradas_fuera_de_regla,
       count(*) FILTER (WHERE t.fuera_de_regla AND NOT t.nacio_fuera_de_regla) AS solo_cambiadas_fuera_de_regla
  FROM catalogo c
  LEFT JOIN tocadas t ON t.tabla = c.tabla AND t.id = c.id
 GROUP BY 1
 ORDER BY 1;

\echo
\echo '== (3) Una por una: lo que se registró o cambió desde una organización que no es operador =='
SELECT a.occurred_at::date AS dia,
       a.event_type AS evento,
       o.legal_name AS organizacion,
       o.kind AS tipo,
       coalesce(s.name, i.name, c.name, '(la fila ya no está)') AS nombre_en_el_catalogo,
       a.subject_id AS id_en_el_catalogo,
       a.actor_identity AS identidad_que_lo_hizo
  FROM audit_event a
  JOIN organization o ON o.id = a.organization_id
  LEFT JOIN funding_source s     ON a.subject_type = 'funding_source'     AND s.id = a.subject_id
  LEFT JOIN funding_instrument i ON a.subject_type = 'funding_instrument' AND i.id = a.subject_id
  LEFT JOIN funding_call c       ON a.subject_type = 'funding_call'       AND c.id = a.subject_id
 WHERE a.event_type IN :eventos_del_catalogo
   AND o.kind <> 'operador'
 ORDER BY a.occurred_at, a.id;

\echo
\echo '== (4) Quién PIERDE la administración de su organización al desplegar #342: gestores activos, por tipo =='
SELECT o.kind AS tipo, m.role AS rol,
       count(*) AS membresias_activas,
       count(DISTINCT m.vt_identity_id) AS identidades,
       count(DISTINCT m.organization_id) AS organizaciones
  FROM membership m
  JOIN organization o ON o.id = m.organization_id
 WHERE m.status = 'active'
   AND m.role IN ('gestor_institucional', 'gestor_regional')
 GROUP BY 1, 2
 ORDER BY 1, 2;

\echo
\echo '== (5) Quién la tiene después: administradores de plataforma habilitados, y dónde tienen membresía activa =='
SELECT count(DISTINCT pa.vt_identity_id) AS administran_la_plataforma,
       count(DISTINCT pa.vt_identity_id) FILTER (WHERE m.id IS NOT NULL) AS de_ellos_con_alguna_membresia_activa,
       count(DISTINCT m.organization_id) AS organizaciones_donde_alguno_tiene_membresia
  FROM platform_admin pa
  JOIN vt_identity vi ON vi.id = pa.vt_identity_id
  JOIN person p ON p.id = vi.person_id AND p.deactivated_at IS NULL
  LEFT JOIN membership m ON m.vt_identity_id = pa.vt_identity_id AND m.status = 'active';

\echo
\echo '== (5b) Organizaciones CON miembros activos donde ningún administrador de plataforma tiene membresía, por tipo =='
\echo '        (tras #342, en ésas nadie revoca, invita ni edita la ficha hasta que plataforma se asigne ahí)'
WITH con_plataforma AS (
  SELECT DISTINCT m.organization_id
    FROM membership m
    JOIN platform_admin pa ON pa.vt_identity_id = m.vt_identity_id
    JOIN vt_identity vi ON vi.id = pa.vt_identity_id
    JOIN person p ON p.id = vi.person_id AND p.deactivated_at IS NULL
   WHERE m.status = 'active'
)
SELECT o.kind AS tipo,
       count(*) AS organizaciones_con_miembros_activos,
       count(*) FILTER (WHERE cp.organization_id IS NOT NULL) AS con_alguien_de_plataforma_dentro,
       count(*) FILTER (WHERE cp.organization_id IS NULL) AS sin_nadie_de_plataforma_dentro
  FROM organization o
  LEFT JOIN con_plataforma cp ON cp.organization_id = o.id
 WHERE EXISTS (SELECT 1 FROM membership m WHERE m.organization_id = o.id AND m.status = 'active')
 GROUP BY 1
 ORDER BY 1;

\echo
\echo '== (5c) Y las invitaciones por correo sin usar: las crearon gestores y ya no las podrán retirar ni ver =='
SELECT o.kind AS tipo, count(*) AS invitaciones_vivas, count(DISTINCT mp.organization_id) AS organizaciones
  FROM membership_pendiente mp
  JOIN organization o ON o.id = mp.organization_id
 WHERE mp.concedida_a IS NULL
 GROUP BY 1
 ORDER BY 1;

\echo
\echo '== (6) platform_admin por vía (0087: las filas «reclamo» anteriores a #346 se conservan) y otorgamientos vivos =='
-- Con `\gexec` para que una base anterior a la 0076 —sin la columna `origen`—
-- no falle al analizar: ahí se dice, y se sigue.
SELECT CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns
                          WHERE table_schema = 'public' AND table_name = 'platform_admin' AND column_name = 'origen')
  THEN $$SELECT coalesce(origen, '(sin vía: anterior a la 0076, o sentada por operación)') AS via,
                count(*) AS filas,
                count(*) FILTER (WHERE granted_by IS NOT NULL) AS con_quien_la_otorgo
           FROM platform_admin GROUP BY 1 ORDER BY 1$$
  ELSE $$SELECT 'esta base es anterior a la 0076: platform_admin no tiene columna origen' AS via,
                (SELECT count(*) FROM platform_admin) AS filas$$
END \gexec

SELECT count(*) FILTER (WHERE concedida_a IS NULL) AS otorgamientos_pendientes_vivos,
       count(*) FILTER (WHERE concedida_a IS NOT NULL) AS ya_consumidos
  FROM platform_admin_pendiente;

\echo
\echo '== (7) Qué hay aplicado de #333 y #342 en esta base =='
SELECT (to_regprocedure('public.vt_rol_que_corresponde_al_tipo(text)') IS NOT NULL) AS tiene_la_0085,
       (to_regprocedure('public.vt_conceder_plataforma_pendiente(uuid, text, boolean)') IS NOT NULL) AS tiene_la_0087,
       (to_regprocedure('public.vt_inquilino_mantiene_el_catalogo_de_financiamiento()') IS NOT NULL) AS tiene_la_0088,
       has_table_privilege('vt_app_runtime', 'public.platform_admin', 'INSERT') AS el_runtime_inserta_en_platform_admin,
       (SELECT c.relforcerowsecurity FROM pg_class c WHERE c.oid = 'public.funding_source'::regclass)
         AS el_catalogo_lleva_rls_forzada;

ROLLBACK;
