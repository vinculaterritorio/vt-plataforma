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
-- Y otra se añadió ese mismo día (concilio del 13-10-2026, P8): la 0089 guarda
-- en cada respuesta DE QUÉ LADO vino y qué persona la registró. A las
-- invitaciones que ya estén respondidas se lo pone leyendo la bitácora, y si de
-- alguna no encuentra UN evento firmado, LA MIGRACIÓN ABORTA y dice cuáles. El
-- bloque (4f) las cuenta antes.
--
-- PERO NO ABORTA SIEMPRE QUE NO SE SABE (Q-3 del CONTRA de #343, 13-10-2026).
-- Su cabecera lo afirma —«Si no lo hay, hay más de uno o no lleva persona, NO SE
-- SABE quién respondió: la migración ABORTA y dice cuáles son»— y hay dos casos
-- en que, en vez de abortar, ATRIBUYE: un evento en cada una de las dos
-- bitácoras a la misma hora, y un solo evento para dos invitaciones. La 0089
-- está integrada y no se edita: la condición se pone aquí. EL BLOQUE (4g) LISTA
-- ESOS CASOS Y TIENE QUE SALIR VACÍO; con una sola fila no se migra sin decidir
-- cada una.
--
-- DÓNDE ESTÁ CADA COSA (13-10-2026). La 0089 está en `origin/main` (merge
-- 66ddff12) con el sello c5b92465713222b5cf07a949d4f2abec06427f2a, y ya no
-- cambia: lo que haya que corregirle va en migraciones posteriores. EN
-- PRODUCCIÓN ESTÁ APLICADA desde ese día (LEDGER L-213): respaldo, esta misma
-- consulta como precondición —0 invitaciones, 0 cruzadas, 0 respondidas—,
-- ensayo sobre una copia con los propietarios de producción y
-- `--como-produccion`, y `migrar.mjs` como `vt_migrator`; 79 recibos, con la
-- 0092 retenida. Como se migró con 0 invitaciones, su relleno no atribuyó nada.
--
-- LO QUE QUEDA POR APLICAR ES LA 0094
-- (`0094_la_respuesta_se_fecha_al_responder.sql`, sello
-- ffebe1179e4ae25e49c7168437cdea8620e58a90): redefine la función del disparador
-- de la respuesta para exigirle la hora también a quien invita. No lee ni toca
-- filas y no bloquea ninguna tabla. Su ensayo del runbook lo corrió el
-- supervisor el 13-10-2026, sobre una copia del respaldo de las 22:21 UTC con
-- `--como-produccion`: «Faltan 1», 80 recibos. El bloque (5) dice, sobre la
-- base que se consulte, si la 0089 y la 0094 están aplicadas; es también lo que
-- se mira después de revertirla (runbook, «Cómo se revierte la 0094»).
--
-- LOS SELLOS DE LA 0089. Antes de integrarse tuvo SEIS en la rama de #343, que
-- son CUATRO versiones de sus sentencias: dos de los sellos sólo cambiaron
-- comentarios (medido sobre el diff de cada par). Una base construida con uno
-- anterior —sólo puede ser de prueba— no admite `migrar.mjs`: el recibo no
-- casa, y se reconstruye.
--   · 1b413d12812dfdd90325cc7a7c85c7f3a31f9b20 — 08-10-2026, la primera.
--   · 8dc8092c26c553beee576fdfe976f7374039a5e4 — 08-10-2026. Las mismas
--     sentencias; cambió la cabecera. Tuvo un ensayo del runbook (09-10-2026,
--     sobre la copia del respaldo de producción del 08-10, `vt_ensayo_0089`;
--     `gobernanza/evidencia/issue-242/CIERRE_JORNADA_2026-10-09.md`), que no
--     vale para las versiones siguientes.
--   · 60f64d35127afbaa51dacf1dbfa9b2734b525b19 — 13-10-2026, C-4 de #343: la
--     clave del desafío pasó a ser compuesta y el relleno aborta ante una
--     invitación cruzada. Vivió diez minutos.
--   · cac63f31fb934ff325fdbf69b6166859b6d3699e — 13-10-2026, además C-2: una
--     respuesta ya dada no se reescribe. Es la que estuvo en
--     `origin/claude/343` hasta la tarde del 13-10.
--   · 6b585c545d81779955c6bdc1e1a2698f06471805 — 13-10-2026, además P8: dos
--     columnas más (`responded_side`, `responded_by`), dos CHECK, una clave a
--     `vt_identity`, el relleno desde la bitácora y el disparador de la
--     respuesta también al insertar. Vivió media hora y no salió de la rama.
--   · c5b92465713222b5cf07a949d4f2abec06427f2a — LA VIGENTE: la de `origin/main`
--     y la que está aplicada en producción (L-213, con su ensayo). Las MISMAS
--     sentencias que la anterior: cambian sólo comentarios de la cabecera (cita
--     el acta del concilio, que la anterior daba por no escrita, y habla de los
--     bloqueos).
--   Con el sello vigente y la 0094 se midió además, el 13-10-2026 y sólo en
--   local (81 migraciones en el árbol):
--     - aplicarlas con `scripts/migrar.mjs --como-produccion` (por
--       `psql-como-migrador.mjs`, la mecánica del runbook) sobre una copia de
--       la `vt` LOCAL, que tenía 77 recibos —la 0091 aplicada y la 0089 no—:
--       «Faltan 3» (0089, 0093 y 0094) y «1 retenida» (0092); las aplicó en ese
--       orden, la 0089 DESPUÉS de la 0091 ya aplicada, y dejó los recibos con
--       esos sellos (80 recibos; 0 invitaciones antes y después);
--     - sobre una base con las 80 de `origin/main`: «Faltan 1» (la 0094), la
--       aplica, «Al día»;
--     - y la 0089 sobre bases con invitaciones plantadas: atribuye las que
--       tienen UN evento, aborta nombrando las que no tienen ninguno, tienen
--       dos en la misma bitácora o no llevan persona —sin dejar recibo ni
--       aplicar lo que venía detrás—, y ATRIBUYE SIN ABORTAR en los dos casos
--       del bloque (4g).
--   Eso último NO es un ensayo del runbook: la `vt` local no tiene los
--   propietarios de producción (allí `schema_migration` es del superusuario) y
--   no salió de un respaldo de producción.
--   SOBRE UNA BASE CON DATOS QUE AÚN NO TENGA LA 0089 (una restauración de un
--   respaldo anterior al 13-10-2026, una copia de ensayo): respaldo → esta
--   consulta, con (4e), el «no se sabe» de (4f) y (4g) a cero → y sólo entonces
--   la migración, con poco tráfico (ver en el runbook «La 0089 y la 0094»). Y
--   EL API VA DETRÁS, SEGUIDO: entre una cosa y otra nadie puede responder ni
--   anotar una invitación (un API que no escribe las dos columnas recibe un 500
--   en esa ruta; medido).
--   SOBRE UNA BASE QUE YA LA TIENE, como la producción de hoy: (4g) sirve para
--   mirar hacia atrás —lista las mismas respuestas, ya atribuidas—, y (5)
--   contrasta el sello de cada invitación y dice si falta la 0094.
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
--             candidatos cruzados hay, con o sin invitación;
--        (4f) invitaciones YA RESPONDIDAS: de cuántas dice la bitácora quién
--             respondió —y de qué lado—, y de cuántas no. Con una sola que no,
--             la 0089 aborta;
--        (4g) las respondidas a las que la 0089 les pondría un lado y una
--             persona SIN PODER SABERLOS, y sin abortar: con evento en las dos
--             bitácoras a la misma hora, o que comparten un solo evento. Tiene
--             que salir vacío: con una sola, no se migra sin decidirla.
--   (5) Si la 0089 ya está aplicada: que el sello de cada invitación diga lo
--       mismo que su candidato, que la clave del desafío sea la compuesta, y
--       que sea la versión que guarda quién respondió, sin ninguna respondida
--       sin atribuir. Y si está la 0094: que la hora de la respuesta se le
--       exija a las dos partes.
--
-- DATOS PERSONALES. Ninguno. Trae nombres de ORGANIZACIONES (personas
-- jurídicas, el directorio) y contadores. No trae qué PERSONA envió ni qué
-- persona respondió, ni el mensaje, ni la nota, ni el título de ningún desafío:
-- un título puede ser confidencial y no hace falta para decidir. De quién
-- respondió dice sólo el LADO (la organización invitada o la que invita), que
-- es un código de dos valores.
--
-- CON QUÉ ROL. Las cinco tablas que lee (las cuatro de la invitación y, para
-- el bloque (4f), la bitácora) llevan RLS forzada: con el rol de la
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
\echo '   La 0089 vigente (sello c5b92465…) se ensayó y se aplicó en producción el 13-10-2026, con 0 invitaciones (L-213).'
\echo '   Este bloque importa en una base que AÚN NO la tenga; en una que ya la tiene debe dar 0 y 0 igualmente.'

\echo '   Y los candidatos cruzados, tengan o no invitación: la 0014 los admite y la 0089 no los toca.'
SELECT count(*) AS candidatos_sobre_un_desafio_de_otra_organizacion,
       count(DISTINCT mc.organization_id) AS organizaciones_que_los_tienen,
       count(DISTINCT mc.challenge_id)    AS desafios_ajenos_afectados
  FROM match_candidate mc
  JOIN challenge d ON d.id = mc.challenge_id
 WHERE d.organization_id <> mc.organization_id;
\echo '   Y CUÁLES son (0099, #358: con uno solo, la 0099 ABORTA nombrándolo; esta lista tiene que salir vacía antes de migrar):'
SELECT mc.id AS candidate_id, mc.organization_id AS organizacion_del_candidato,
       mc.challenge_id, d.organization_id AS duena_del_desafio, mc.status,
       (SELECT count(*) FROM collaboration_invitation i WHERE i.candidate_id = mc.id) AS invitaciones
  FROM match_candidate mc
  JOIN challenge d ON d.id = mc.challenge_id
 WHERE d.organization_id <> mc.organization_id
 ORDER BY mc.id;

-- (4f) LA MISMA REGLA con que la 0089 atribuye las que ya están respondidas, en
-- sólo lectura. Toda respuesta dada por el API deja en su transacción un evento
-- `CollaborationInvitationAnswered` en la bitácora de la organización que
-- respondió, a la misma hora que `responded_at`. Se busca EL evento de esa
-- invitación —misma hora, misma respuesta, y sobre su candidato (el API
-- anterior a la 0089) o sobre su desafío nombrando su capacidad (desde la
-- 0089)—: primero en la bitácora de quien invita; si ahí no hay ninguno, en la
-- de la invitada. Uno solo y firmado por una persona: atribuida. Cualquier otra
-- cosa: NO SE SABE, y la migración aborta nombrándola.
--
-- Quien manda es la migración: esto es su previsión, para no enterarse en el
-- ensayo. Si un día difieren, la que decide es ella.
--
-- OJO (Q-3 de #343): «uno solo» se mira bitácora por bitácora y fila por fila.
-- Por eso hay dos casos en que esta regla —y la migración— dicen «quien
-- invita» de una respuesta que en realidad no se sabe de quién es. Los lista
-- el bloque (4g), y ahí NO deben aparecer.
\echo
\echo '== (4f) Invitaciones YA RESPONDIDAS: ¿dice la bitácora quién respondió? (con una sola que no, la 0089 ABORTA) =='
\set respondidas '(SELECT v.id, v.invita, v.invitada, v.estado_real, v.a_si_misma, eq.n AS en_quien_invita, ei.n AS en_la_invitada, CASE WHEN eq.n = 1 AND eq.firmados = 1 THEN ''quien invita'' WHEN eq.n = 0 AND NOT v.a_si_misma AND ei.n = 1 AND ei.firmados = 1 THEN ''la invitada'' ELSE ''NO SE SABE'' END AS quien_respondio FROM :invitaciones JOIN collaboration_invitation i ON i.id = v.id CROSS JOIN LATERAL (SELECT count(*) AS n, count(e.actor_identity) AS firmados FROM audit_event e WHERE e.organization_id = v.invita_id AND e.event_type = ''CollaborationInvitationAnswered'' AND e.occurred_at = i.responded_at AND e.detail ->> ''disposition'' = i.status AND (e.subject_id = v.candidate_id OR (e.subject_id = v.desafio_id AND e.detail ->> ''capabilityId'' = v.capacidad_id::text))) eq CROSS JOIN LATERAL (SELECT count(*) AS n, count(e.actor_identity) AS firmados FROM audit_event e WHERE e.organization_id = v.invitada_id AND e.event_type = ''CollaborationInvitationAnswered'' AND e.occurred_at = i.responded_at AND e.detail ->> ''disposition'' = i.status AND (e.subject_id = v.candidate_id OR (e.subject_id = v.desafio_id AND e.detail ->> ''capabilityId'' = v.capacidad_id::text))) ei WHERE v.status IN (''aceptada'', ''rechazada'')) AS r'

SELECT r.quien_respondio, r.estado_real, count(*) AS invitaciones
  FROM :respondidas
 GROUP BY r.quien_respondio, r.estado_real
 ORDER BY r.quien_respondio, r.estado_real;

SELECT count(*)                                                   AS respondidas,
       count(*) FILTER (WHERE r.quien_respondio = 'quien invita') AS las_anoto_quien_invita,
       count(*) FILTER (WHERE r.quien_respondio = 'la invitada')  AS las_respondio_la_invitada,
       count(*) FILTER (WHERE r.quien_respondio = 'NO SE SABE')   AS no_se_sabe
  FROM :respondidas;
\echo '   (no_se_sabe debe dar 0. Si no, la 0089 aborta: son las de abajo, y hay que decidir cada una antes de migrar.'
\echo '    No se les inventa un valor: la bitácora no tiene UN evento de esa respuesta, firmado y a su hora.)'
SELECT r.invita AS quien_invita, r.invitada AS organizacion_invitada, r.estado_real, r.id AS invitation_id
  FROM :respondidas
 WHERE r.quien_respondio = 'NO SE SABE'
 ORDER BY r.invita, r.id;

-- (4g) LO QUE LA 0089 ATRIBUIRÍA SIN PODER SABERLO (Q-3 del CONTRA de #343,
-- 13-10-2026). La cabecera de la 0089 dice, de una respuesta ya dada: «Si no lo
-- hay, hay más de uno o no lleva persona, NO SE SABE quién respondió: la
-- migración ABORTA y dice cuáles son». NO ES ASÍ EN DOS CASOS, medidos sobre el
-- sello c5b92465 con invitaciones plantadas:
--
--   1. La respuesta tiene un evento en la bitácora de quien invita Y otro en la
--      de la invitada, a la misma hora. La migración mira primero la de quien
--      invita; si ahí hay uno solo y firmado, pone «quien_invita» y NO mira la
--      otra. Son dos eventos para una respuesta: no se sabe cuál es el suyo.
--   2. Dos invitaciones respondidas del mismo candidato, a la misma hora y con
--      la misma respuesta, y UN solo evento. La migración va fila por fila: cada
--      una encuentra «su» evento, y las dos quedan atribuidas al mismo.
--
-- La 0089 está integrada y no se edita, así que la condición se pone AQUÍ, antes
-- de migrar: los dos listados de abajo tienen que salir VACÍOS. Con una sola
-- fila NO SE MIGRA sin decidir cada una —de qué lado vino, qué persona, y con
-- qué respaldo—, porque la migración no va a detenerse por ella. Por el API no
-- se llega a ninguno de los dos casos: cada respuesta es una transacción, de un
-- lado, con su evento. Hacen falta dos transacciones que arranquen en el mismo
-- microsegundo, o filas escritas a mano.
--
-- SOBRE UNA BASE QUE YA TIENE LA 0089 los listados salen igual —la bitácora no
-- cambia—, pero entonces esas respuestas YA están atribuidas: lo que haya ahí es
-- para revisar, no para prevenir. Producción se migró con 0 invitaciones
-- (L-213), así que allí el relleno no atribuyó nada.
\echo
\echo '== (4g) Respondidas que la 0089 ATRIBUIRÍA SIN PODER SABERLO: los dos listados deben salir VACÍOS =='
\echo '   (4g-1) con evento en las DOS bitácoras —la de quien invita y la de la invitada— a la misma hora:'
SELECT r.invita AS quien_invita, r.invitada AS organizacion_invitada, r.estado_real,
       r.en_quien_invita AS eventos_en_quien_invita, r.en_la_invitada AS eventos_en_la_invitada,
       r.quien_respondio AS lo_que_haria_la_0089, r.id AS invitation_id
  FROM :respondidas
 WHERE NOT r.a_si_misma AND r.en_quien_invita >= 1 AND r.en_la_invitada >= 1
 ORDER BY r.invita, r.id;

\echo '   (4g-2) eventos de la bitácora que servirían a MÁS DE UNA invitación respondida:'
\set eventos_compartidos '(SELECT o.legal_name AS bitacora_de, e.occurred_at AS a_la_hora, e.detail ->> ''disposition'' AS respuesta, count(*) AS invitaciones_a_las_que_sirve, string_agg(v.id::text, '', '' ORDER BY v.id) AS invitation_ids FROM audit_event e JOIN organization o ON o.id = e.organization_id JOIN :invitaciones ON (e.organization_id = v.invita_id OR e.organization_id = v.invitada_id) JOIN collaboration_invitation i ON i.id = v.id WHERE e.event_type = ''CollaborationInvitationAnswered'' AND v.status IN (''aceptada'', ''rechazada'') AND e.occurred_at = i.responded_at AND e.detail ->> ''disposition'' = i.status AND (e.subject_id = v.candidate_id OR (e.subject_id = v.desafio_id AND e.detail ->> ''capabilityId'' = v.capacidad_id::text)) GROUP BY e.id, o.legal_name, e.occurred_at, e.detail ->> ''disposition'' HAVING count(*) > 1) AS x'
SELECT x.bitacora_de, x.a_la_hora, x.respuesta, x.invitaciones_a_las_que_sirve, x.invitation_ids
  FROM :eventos_compartidos
 ORDER BY x.bitacora_de, x.a_la_hora;

SELECT (SELECT count(*) FROM :respondidas
         WHERE NOT r.a_si_misma AND r.en_quien_invita >= 1 AND r.en_la_invitada >= 1) AS respondidas_con_evento_en_las_dos_bitacoras,
       (SELECT count(*) FROM :eventos_compartidos)                                  AS eventos_que_sirven_a_mas_de_una_invitacion;
\echo '   (deben dar 0 y 0. Si no: la 0089 NO aborta por éstas —su cabecera dice que sí—, les pone un lado y una persona'
\echo '    que no se saben. En una base SIN la 0089: no se migra sin decidir cada una. En una que YA la tiene: son'
\echo '    atribuciones que hay que revisar. Ver el runbook de migraciones, «La 0089 y la 0094».)'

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

-- Y QUIÉN RESPONDIÓ (P8). Tres casos: sin la 0089; con una versión ANTERIOR de
-- la 0089, que no tiene las dos columnas (sólo puede pasar en una base de
-- prueba: se reconstruye); o con la vigente, y entonces las dos últimas cuentas
-- deben dar 0 —lo impone un CHECK—.
SELECT CASE
  WHEN to_regprocedure('public.vt_invitacion_vigente(text, timestamptz)') IS NULL
    THEN $$SELECT 'sin la 0089 no hay atribución que contrastar' AS quien_respondio$$
  WHEN NOT EXISTS (SELECT 1 FROM information_schema.columns
                    WHERE table_schema = 'public' AND table_name = 'collaboration_invitation'
                      AND column_name = 'responded_side')
    THEN $$SELECT 'la 0089 de esta base es ANTERIOR a «quién respondió» (sellos 8dc8092c o cac63f31): no guarda de qué lado vino cada respuesta. No es la que se va a aplicar en producción' AS quien_respondio$$
  ELSE $$SELECT count(*) FILTER (WHERE status IN ('aceptada', 'rechazada'))      AS respondidas,
                count(*) FILTER (WHERE responded_side = 'invitada')              AS las_respondio_la_invitada,
                count(*) FILTER (WHERE responded_side = 'quien_invita')          AS las_anoto_quien_invita,
                count(*) FILTER (WHERE status IN ('aceptada', 'rechazada')
                                   AND (responded_side IS NULL OR responded_by IS NULL)) AS respondidas_sin_atribuir,
                count(*) FILTER (WHERE status NOT IN ('aceptada', 'rechazada')
                                   AND (responded_side IS NOT NULL OR responded_by IS NOT NULL)) AS sin_responder_con_atribucion
           FROM collaboration_invitation$$
END \gexec

-- Y LA 0094 (Q-5): ¿la función del disparador exige la hora de la respuesta a
-- las DOS partes? La comprobación está dos veces en la función de la 0094 (en
-- la invitación que nace respondida y al responder) y una sola en la de la
-- 0089, que sólo se la pedía a la invitada.
SELECT CASE
         WHEN f.veces IS NULL THEN 'no existe la función del disparador de la respuesta: la 0089 no está aplicada'
         WHEN f.veces = 2 THEN 'la 0094 ESTÁ aplicada: la hora de la respuesta se le exige a las dos partes'
         WHEN f.veces = 1 THEN 'la 0094 NO está aplicada: la hora sólo se le exige a la invitada; quien invita puede fechar su anotación (por SQL)'
         ELSE 'la función no es la de la 0089 ni la de la 0094 (' || f.veces || ' comprobaciones de la hora): hay que mirarla'
       END AS hora_de_la_respuesta
  FROM (SELECT (SELECT (length(p.prosrc) - length(replace(p.prosrc, r.regla, ''))) / length(r.regla)
                  FROM pg_proc p
                 WHERE p.oid = to_regprocedure('public.collaboration_invitation_la_invitada_solo_responde()')) AS veces
          FROM (SELECT 'IF NEW.responded_at IS DISTINCT FROM now() THEN'::text AS regla) r) f;

ROLLBACK;
