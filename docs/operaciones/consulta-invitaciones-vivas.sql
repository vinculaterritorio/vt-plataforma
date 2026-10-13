-- consulta-invitaciones-vivas.sql — #343, decisión interina I-10 (migración 0089)
--
-- SÓLO LECTURA. No escribe, no corrige y no borra nada: una transacción
-- READ ONLY que termina en ROLLBACK. Se puede correr en producción.
--
-- PARA QUÉ. La 0089, con el API que la usa, abre a la organización INVITADA la
-- lectura del desafío al que la invitaron y de su invitación, y le deja
-- responderla. Eso vale también para las invitaciones que YA EXISTEN: en
-- cuanto se despliega el API, cada invitación vigente a un desafío publicado
-- le abre ese desafío a una organización que hasta hoy no lo leía. Esta
-- consulta dice cuántas son y a quién, ANTES de migrar y de desplegar.
--
-- LA REGLA QUE SE MIDE (decisiones interinas del 08-10-2026, a ratificar):
--
--   A. vigente = aceptada, o enviada con el plazo en el futuro. Una enviada
--      con el plazo vencido NO lo está aunque nadie la haya marcado expirada.
--   B. el desafío se lee mientras está publicado (`published`).
--
--   abre lectura = vigente Y desafío publicado Y la invitada no es quien invita
--                  Y el desafío es de la organización que invita.
--
-- Lo último se añadió el 13-10-2026 (C-4 de #343). La 0014 no impide, por SQL,
-- que una organización cuelgue un candidato suyo del desafío de OTRA; una
-- invitación sobre ese candidato le abriría ese desafío a la invitada, y la
-- 0089 se niega a sellarla: SI HAY ALGUNA, LA MIGRACIÓN ABORTA y dice cuáles.
-- El bloque (4e) las lista antes, para no enterarse en el ensayo.
--
-- EL SELLO VIGENTE DE LA 0089 NO ESTÁ ENSAYADO. HAY QUE REPETIR EL ENSAYO.
--   · El ensayo del runbook que consta (09-10-2026, sobre la copia del respaldo
--     de producción del 08-10, `vt_ensayo_0089`;
--     `gobernanza/evidencia/issue-242/CIERRE_JORNADA_2026-10-09.md`) se hizo con
--     el sello VIEJO de la migración: 8dc8092c26c553beee576fdfe976f7374039a5e4.
--   · El 13-10-2026 la 0089 cambió antes de aplicarse en ningún sitio (C-4 y
--     C-2 de #343): la clave del desafío pasó a ser compuesta, el relleno
--     aborta ante una invitación cruzada y el disparador de la respuesta tiene
--     una regla más. Su sello vigente es
--     cac63f31fb934ff325fdbf69b6166859b6d3699e, y es OTRA migración: el ensayo
--     anterior no la acredita.
--   · Con el sello vigente sólo se hizo, ese mismo día, aplicarla con `psql`
--     como `vt_migrator` sobre un clon de la copia local llevada a la 0088 (0
--     invitaciones: pasó). Eso NO es el ensayo del runbook: ni pasó por
--     `migrar.mjs`, ni comprobó los propietarios de producción, ni dejó recibo,
--     ni comparó la huella por tabla.
--   ANTES DE MIGRAR PRODUCCIÓN: respaldo nuevo → esta consulta → ensayo completo
--   de `docs/operaciones/RUNBOOK_MIGRACIONES_PRODUCCION.md` con la 0089 de sello
--   cac63f31… → y sólo entonces la migración.
--
-- QUÉ LISTA.
--   (1) Todas las invitaciones, por su estado real.
--   (2) Las vigentes, por tipo de quien invita, tipo de la invitada y estado
--       del desafío, y cuántas de ellas abren lectura.
--   (3) QUÉ SE ABRE: cuántas invitaciones, cuántos desafíos y cuántas
--       organizaciones; y, por organización invitada, cuántos desafíos pasaría
--       a leer y cuántas invitaciones le aparecerían pendientes en «Mi trabajo».
--   (4) Lo que conviene mirar antes de desplegar:
--        (4a) invitadas que NO son una universidad (I-9: las capacidades de
--             quien no es universidad quedan congeladas);
--        (4b) invitaciones vigentes cuya capacidad su dueña ya dejó de
--             compartir: con la 0089 ya no se podría invitar por ella;
--        (4c) organizaciones que se invitaron a sí mismas (capacidad propia):
--             la 0089 no les cambia nada;
--        (4d) invitaciones a un desafío que no está ni publicado ni cerrado: no
--             deberían existir desde la 0037;
--        (4e) invitaciones CRUZADAS —el desafío de su candidato es de otra
--             organización—: con una sola, la 0089 aborta. Y cuántos
--             candidatos cruzados hay, con o sin invitación.
--   (5) Si la 0089 ya está aplicada: que el sello de cada invitación diga lo
--       mismo que su candidato, y que la clave del desafío sea la compuesta.
--
-- DATOS PERSONALES. Ninguno. Trae nombres de ORGANIZACIONES (personas
-- jurídicas, el directorio) y contadores. No trae quién envió ni quién
-- respondió, ni el mensaje, ni la nota, ni el título de ningún desafío: un
-- título puede ser confidencial y no hace falta para decidir.
--
-- CON QUÉ ROL. Las cuatro tablas llevan RLS forzada: con el rol de la
-- aplicación o con el migrador, sin inquilino fijado, esta consulta devolvería
-- CERO filas y parecería que no hay invitaciones. Por eso lleva
-- `SET LOCAL row_security = off`: con un rol que no puede saltarse la RLS
-- FALLA («query would be affected by row-level security policy») en vez de
-- callar. Hay que correrla como superusuario:
--
--   local:       docker exec -i vt_postgres psql -X -U postgres -d vt \
--                  -f - < docs/operaciones/consulta-invitaciones-vivas.sql
--   producción:  ssh vt-pg 'psql -X "${DATABASE_URL%/*}/vt" -f -' \
--                  < docs/operaciones/consulta-invitaciones-vivas.sql
--
-- NO DEPENDE DE LA 0089. La organización invitada se deduce aquí por el
-- candidato y su capacidad, así que sirve para medir una base ANTES de
-- migrarla. Si la 0089 ya está aplicada, el último bloque contrasta su sello.

\set ON_ERROR_STOP on
\pset pager off

BEGIN TRANSACTION READ ONLY;
SET LOCAL row_security = off;

-- Cada invitación con lo que hace falta saber de ella, en UN sitio de este
-- archivo: una variable de psql con la consulta escrita, que cada bloque usa
-- como `FROM :invitaciones`. No se crea nada, ni siquiera temporal: una
-- transacción READ ONLY no deja crear objetos. Las dos reglas interinas (A y B)
-- están escritas aquí y sólo aquí.
\set invitaciones '(SELECT i.id, i.status, i.candidate_id, i.organization_id AS invita_id, oq.legal_name AS invita, oq.kind AS tipo_invita, k.organization_id AS invitada_id, oi.legal_name AS invitada, oi.kind AS tipo_invitada, d.id AS desafio_id, d.status AS estado_desafio, k.id AS capacidad_id, k.visibility AS visibilidad_capacidad, (i.organization_id = k.organization_id) AS a_si_misma, (i.status = ''aceptada'' OR (i.status = ''enviada'' AND i.expires_at > now())) AS vigente, (i.status = ''enviada'' AND i.expires_at > now()) AS pendiente, CASE WHEN i.status = ''enviada'' AND i.expires_at <= now() THEN ''enviada, vencida sin marcar'' WHEN i.status = ''enviada'' THEN ''enviada, en plazo'' ELSE i.status END AS estado_real, ((i.status = ''aceptada'' OR (i.status = ''enviada'' AND i.expires_at > now())) AND d.status = ''published'' AND i.organization_id <> k.organization_id AND d.organization_id = i.organization_id) AS abre_lectura, (d.organization_id <> i.organization_id) AS cruzada, od.legal_name AS duena_del_desafio FROM collaboration_invitation i JOIN match_candidate mc ON mc.id = i.candidate_id JOIN capability k ON k.id = mc.capability_id JOIN challenge d ON d.id = mc.challenge_id JOIN organization oq ON oq.id = i.organization_id JOIN organization oi ON oi.id = k.organization_id JOIN organization od ON od.id = d.organization_id) AS v'

\echo
\echo '== (0) Qué base es =='
SELECT current_database() AS base,
       coalesce(inet_server_addr()::text, 'socket local') AS servidor,
       inet_server_port() AS puerto,
       current_user AS rol,
       now() AS medido_el;

\echo
\echo '== (1) Todas las invitaciones, por su estado real =='
SELECT v.estado_real,
       count(*)                                  AS invitaciones,
       count(*) FILTER (WHERE v.vigente)         AS vigentes,
       count(*) FILTER (WHERE v.abre_lectura)    AS abren_lectura
  FROM :invitaciones
 GROUP BY v.estado_real
 ORDER BY v.estado_real;

SELECT count(*) AS invitaciones_en_total,
       (SELECT count(*) FROM collaboration_invitation) AS filas_en_la_tabla
  FROM :invitaciones;
\echo '   (si los dos números difieren, hay invitaciones cuyo candidato, capacidad o desafío no se encuentra)'

\echo
\echo '== (2) Las VIGENTES: quién invita, a qué tipo de organización y en qué estado está el desafío =='
SELECT v.tipo_invita, v.tipo_invitada, v.estado_desafio, v.estado_real,
       count(*)                               AS invitaciones,
       count(*) FILTER (WHERE v.abre_lectura) AS abren_lectura
  FROM :invitaciones
 WHERE v.vigente
 GROUP BY v.tipo_invita, v.tipo_invitada, v.estado_desafio, v.estado_real
 ORDER BY v.tipo_invita, v.tipo_invitada, v.estado_desafio, v.estado_real;

\echo
\echo '== (3) QUÉ SE ABRE al desplegar el API con la 0089 =='
SELECT count(*)                       AS invitaciones_que_abren_lectura,
       count(DISTINCT v.desafio_id)   AS desafios_que_gana_un_lector,
       count(DISTINCT v.invitada_id)  AS organizaciones_que_pasan_a_leer,
       count(DISTINCT v.invita_id)    AS organizaciones_cuyo_desafio_se_abre
  FROM :invitaciones
 WHERE v.abre_lectura;

\echo '   Por organización invitada: cuántos desafíos pasaría a leer, de cuántas organizaciones,'
\echo '   y cuántas invitaciones le aparecerían pendientes de responder en «Mi trabajo».'
SELECT v.invitada                                              AS organizacion_invitada,
       v.tipo_invitada                                         AS tipo,
       count(DISTINCT v.desafio_id)                            AS desafios_que_leeria,
       count(DISTINCT v.invita_id)                             AS de_cuantas_organizaciones,
       count(*) FILTER (WHERE v.pendiente)                     AS pendientes_en_mi_trabajo,
       count(*) FILTER (WHERE v.status = 'aceptada')           AS ya_aceptadas
  FROM :invitaciones
 WHERE v.abre_lectura
 GROUP BY v.invitada, v.tipo_invitada
 ORDER BY v.tipo_invitada, v.invitada;

\echo
\echo '== (4a) Invitadas que NO son una universidad, entre las que abren lectura (I-9) =='
SELECT v.tipo_invitada, v.invitada AS organizacion_invitada, v.tipo_invita, v.invita AS la_invita,
       count(*) AS invitaciones
  FROM :invitaciones
 WHERE v.abre_lectura AND v.tipo_invitada <> 'universidad'
 GROUP BY v.tipo_invitada, v.invitada, v.tipo_invita, v.invita
 ORDER BY v.tipo_invitada, v.invitada;

\echo
\echo '== (4b) Vigentes cuya capacidad su dueña ya NO comparte (con la 0089 ya no se podría invitar por ella) =='
SELECT v.invitada AS organizacion_invitada, v.invita AS la_invita, v.estado_real, v.estado_desafio,
       v.visibilidad_capacidad, v.abre_lectura, v.id AS invitation_id
  FROM :invitaciones
 WHERE v.vigente AND NOT v.a_si_misma AND v.visibilidad_capacidad <> 'ecosistema'
 ORDER BY v.invitada, v.id;

\echo
\echo '== (4c) Organizaciones que se invitaron a sí mismas (capacidad propia): la 0089 no les cambia nada =='
SELECT v.invita AS organizacion, v.tipo_invita AS tipo, v.estado_real, count(*) AS invitaciones
  FROM :invitaciones
 WHERE v.a_si_misma
 GROUP BY v.invita, v.tipo_invita, v.estado_real
 ORDER BY v.invita, v.estado_real;

\echo
\echo '== (4d) Invitaciones a un desafío que no está ni publicado ni cerrado (no deberían existir desde la 0037) =='
SELECT v.estado_desafio, v.estado_real, v.invita AS organizacion, v.desafio_id, v.id AS invitation_id
  FROM :invitaciones
 WHERE v.estado_desafio NOT IN ('published', 'closed')
 ORDER BY v.estado_desafio, v.id;

\echo
\echo '== (4e) Invitaciones CRUZADAS: el desafío de su candidato es de OTRA organización (con una sola, la 0089 ABORTA) =='
SELECT v.invita AS quien_invita, v.duena_del_desafio, v.invitada AS organizacion_invitada,
       v.estado_real, v.estado_desafio, v.id AS invitation_id
  FROM :invitaciones
 WHERE v.cruzada
 ORDER BY v.invita, v.id;

SELECT count(*) FILTER (WHERE v.cruzada)                                AS invitaciones_cruzadas,
       count(*) FILTER (WHERE v.cruzada AND v.vigente
                          AND v.estado_desafio = 'published'
                          AND NOT v.a_si_misma)                         AS de_ellas_abririan_un_desafio_ajeno
  FROM :invitaciones;
\echo '   (debe dar 0 y 0. Si no, antes de migrar hay que decidir qué se hace con cada una: la 0089 no las sella.)'
\echo '   OJO: el ensayo del runbook que consta (09-10-2026, copia del respaldo del 08-10) se hizo con el sello VIEJO'
\echo '   de la 0089 (8dc8092c…). El sello vigente (cac63f31…) NO está ensayado: hay que repetir el ensayo del'
\echo '   runbook de migraciones con esa versión antes de migrar producción.'

\echo '   Y los candidatos cruzados, tengan o no invitación: la 0014 los admite y la 0089 no los toca.'
SELECT count(*) AS candidatos_sobre_un_desafio_de_otra_organizacion,
       count(DISTINCT mc.organization_id) AS organizaciones_que_los_tienen,
       count(DISTINCT mc.challenge_id)    AS desafios_ajenos_afectados
  FROM match_candidate mc
  JOIN challenge d ON d.id = mc.challenge_id
 WHERE d.organization_id <> mc.organization_id;

\echo
\echo '== (5) ¿Está aplicada la 0089, y su sello dice lo mismo que el candidato? =='
SELECT CASE
         WHEN to_regprocedure('public.vt_invitacion_vigente(text, timestamptz)') IS NULL
           THEN 'la 0089 NO está aplicada en esta base: la invitada todavía no lee nada'
         ELSE 'la 0089 está aplicada'
       END AS migracion,
       (SELECT count(*) FROM pg_policy
         WHERE polname IN ('challenge_lo_lee_la_organizacion_invitada',
                           'collaboration_invitation_la_lee_la_invitada',
                           'collaboration_invitation_la_responde_la_invitada')) AS politicas_de_3,
       (SELECT count(*) FROM pg_trigger
         WHERE tgname IN ('collaboration_invitation_sella_a_quien_se_invita',
                          'collaboration_invitation_la_invitada_solo_responde')
           AND tgenabled = 'O' AND NOT tgisinternal) AS disparadores_encendidos_de_2,
       -- C-4: con la 0089 la clave del desafío es compuesta, con la organización.
       coalesce((SELECT pg_get_constraintdef(oid) FROM pg_constraint
                  WHERE conname = 'collaboration_invitation_desafio_fkey'), 'no existe') AS clave_del_desafio;

-- Sólo si las columnas existen: con `\gexec` para que una base sin la 0089 no
-- falle al analizar columnas que no tiene. Debe dar 0 en las dos cuentas.
SELECT CASE WHEN to_regprocedure('public.vt_invitacion_vigente(text, timestamptz)') IS NULL
  THEN $$SELECT 'sin la 0089 no hay sello que contrastar' AS sello$$
  ELSE format($$SELECT count(*) FILTER (WHERE i.invited_organization_id IS DISTINCT FROM v.invitada_id
                                           OR i.challenge_id            IS DISTINCT FROM v.desafio_id
                                           OR i.capability_id           IS DISTINCT FROM v.capacidad_id)
                         AS sellos_que_no_coinciden_con_su_candidato,
                       count(*) FILTER (WHERE v.vigente IS DISTINCT FROM public.vt_invitacion_vigente(i.status, i.expires_at))
                         AS vigencias_que_esta_consulta_y_la_base_ven_distinto
                  FROM collaboration_invitation i
                  JOIN %s ON v.id = i.id$$, :'invitaciones')
END \gexec

ROLLBACK;
