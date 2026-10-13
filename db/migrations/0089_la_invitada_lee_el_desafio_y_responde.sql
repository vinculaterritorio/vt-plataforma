-- =============================================================================
-- 0089 — la organización INVITADA lee el desafío al que la invitaron, y
--        responde su invitación (#343; decisión interina I-10 del 07-10-2026).
--
-- QUÉ HABÍA. Medido el 08-10-2026 sobre una base construida desde las 74
-- migraciones (hasta la 0086), como `vt_app_runtime`:
--   · `challenge` tiene tres políticas: la del inquilino (0003) y las dos de
--     quien revisa la admisibilidad (0081, 0082). Ninguna abre el desafío
--     publicado a nadie más.
--   · `collaboration_invitation` y `match_candidate` tienen UNA cada una: la de
--     la organización que busca. La 0014 lo dejó escrito: «lo que la invitada
--     tiene que ver —que la han invitado— es un incremento aparte».
--   · Enviar a matching pone `challenge.visibility = 'ecosystem'`, y ninguna
--     política consulta esa columna: es una etiqueta.
-- Resultado, visto en el navegador el 07-10-2026: la empresa invita a una
-- universidad y la universidad no se entera nunca. `GET /challenges/<id>` le
-- responde 404 y «Mi trabajo» dice que no hay nada pendiente. Y quien
-- «responde» la invitación es la propia empresa, en nombre de la invitada.
--
-- Requisitos: VT-M04-RF-006 (invitaciones de colaboración), VT-M04-RF-007
-- (aceptación, rechazo o expiración), VT-IAM-RF-009 (invitaciones y accesos
-- temporales expiran o se revocan), VT-M03-RF-008 (P0, confidencialidad),
-- VT-SEC-TEN-001/004 (aislamiento).
--
-- ─── DECISIONES INTERINAS (#343, 08-10-2026), A RATIFICAR POR EL DUEÑO ───────
-- Se toma en cada una la lectura MÁS PROTECTORA. Todas son reversibles sin
-- perder datos (ver «CÓMO SE REVIERTE»).
--
--   A. «Invitación vigente» es: `aceptada`, o `enviada` con `expires_at` en el
--      futuro. La vigencia se compara con el reloj: una `enviada` vencida no
--      lee aunque nadie la haya pasado a `expirada` (0014: «la expiración es
--      una fecha, no un estado que alguien deba recordar poner»).
--        · enviada y en plazo ............ lee, y puede responder
--        · aceptada ...................... lee (no caduca: el plazo era para
--                                          responder)
--        · rechazada ..................... NO lee
--        · expirada, o enviada vencida ... NO lee
--      La regla vive en UNA función, `vt_invitacion_vigente()`.
--
--   B. La invitada lee el desafío sólo mientras está `published`. Cerrarlo es
--      el acto con que su dueña da por terminada la búsqueda, y corta todas
--      las lecturas por invitación a la vez. Lo que el dueño puede querer
--      distinto: que quien aceptó siga leyendo el desafío cerrado (basta con
--      quitar `status = 'published'` de la política de abajo).
--
--   C. «Lo necesario para responder» es el DESAFÍO y la INVITACIÓN propia. NO
--      se abren por la invitación: la necesidad de origen, los documentos, la
--      clasificación, la bitácora de la dueña, ni `match_candidate` —el
--      fundamento, el puntaje y los demás candidatos son de quien busca
--      (0014:174, I-10)—. La universidad ya lee la necesidad convertida de una
--      empresa por la 0083, que es decisión del dueño y no cambia.
--
--   D. La invitada lee SU invitación, nunca las de otras organizaciones al
--      mismo desafío: a quién más se invitó es información de la dueña.
--
--   E. La invitada RESPONDE su invitación. Es la única escritura que esta
--      migración abre sobre una fila ajena, y hace falta: sin ella «aceptar o
--      rechazar» es imposible, porque la invitación es una fila de la
--      organización que invita. Acotada como la decisión de admisibilidad de
--      la 0081: sólo de `enviada` y en plazo a `aceptada` o `rechazada`, sólo
--      sobre un desafío publicado, y sin tocar nada más. NINGUNA escritura
--      sobre el desafío, la necesidad, el candidato ni la bitácora ajena.
--
--   F. La lectura por invitación NO lleva condición territorial. La 0081 y la
--      0083 exigen la misma región cuando las dos organizaciones la declaran
--      porque abren la lectura a TODA organización de un tipo. Aquí no hay
--      «toda»: la invitación nombra a UNA organización y la decidió una
--      persona, con el sello de la lista corta (RF-004). Si el dueño quiere que
--      tampoco se invite fuera de la región, eso va en qué capacidades se
--      pueden proponer como candidatas (#330), no en quién lee una invitación
--      ya hecha. En producción las organizaciones sí declaran región (medido
--      el 08-10-2026 sobre la copia local); en el seed de desarrollo, no.
--
-- ─── EL MECANISMO: UN SELLO QUE PONE EL MOTOR ───────────────────────────────
-- `collaboration_invitation` no decía a quién se invitaba: había que deducirlo
-- por `candidate_id → match_candidate.capability_id → capability`, y la
-- invitada no lee `match_candidate`. Una política que lo cruzara necesitaría
-- SECURITY DEFINER (LEARN-040: no salta FORCE RLS, el dueño no es superusuario)
-- o abrir `match_candidate`, que es lo que la decisión C no quiere.
--
-- LEARN-056: una lectura entre organizaciones se escribe sobre el HECHO que la
-- autoriza, en una columna que sólo escribe la transición que lo produce. Aquí
-- el hecho es «se invitó a ESTA organización, a ESTE desafío, por ESTA
-- capacidad», y ocurre al insertar la invitación. Tres columnas:
--
--   invited_organization_id   la dueña de la capacidad, al invitar
--   challenge_id              el desafío del candidato
--   capability_id             la capacidad del candidato
--
-- Las pone un disparador al INSERTAR —lo que mande la sentencia se ignora— y
-- no se cambian después, las escriba quien las escriba. Por eso el API anterior
-- a esta migración sigue pudiendo invitar sin saber que existen.
--
-- Origen documental de las tres: VT-M04-RF-006 y VT-M04-RF-007, por la decisión
-- interina I-10 y la pregunta 7 de #325 (`data/roles.md` §8.2).
--
-- El disparador lee `match_candidate` y `capability` con el rol de quien
-- invita. Una capacidad que su dueña dejó de compartir ya no se ve, y la
-- invitación se RECHAZA con un mensaje: no se invita por una capacidad
-- retirada. Falla cerrado; antes de la 0089 esa invitación entraba.
--
-- ─── EL DESAFÍO DE UNA INVITACIÓN ES DE QUIEN INVITA (C-4, 13-10-2026) ──────
-- El sello copia el desafío del CANDIDATO, y `match_candidate.challenge_id` es
-- una clave llana a `challenge (id)` (0014): la integridad referencial no pasa
-- por RLS, así que una organización puede colgar un candidato suyo del desafío
-- publicado de otra sin poder leerlo. Hasta esta migración eso no abría nada.
-- Con ella sí: la invitación sobre ese candidato quedaba sellada con el desafío
-- AJENO, y la política de `challenge` se lo abría a la organización invitada.
-- Medido el 13-10-2026 sobre la primera versión de esta migración (sello
-- 8dc8092c), como `vt_app_runtime`: Andes cuelga un candidato del desafío de
-- Agrícola con la capacidad compartida de UBB, invita, y UBB lee el desafío de
-- Agrícola, que nunca la invitó (`INV-19c` de la suite, en rojo).
--
-- Lo cierra la clave `collaboration_invitation_desafio_fkey`, que ahora es
-- COMPUESTA: `(challenge_id, organization_id) → challenge (id, organization_id)`.
-- La invitación cruzada no entra, la escriba quien la escriba, y el relleno de
-- abajo se niega a sellar una que ya exista. Se corrigió aquí y no en una
-- migración nueva porque ésta no se había aplicado en ninguna base que no fuera
-- desechable (LEARN-039). Que `match_candidate` admita el candidato cruzado NO
-- se corrige aquí: es de la 0014, por sí solo no abre ninguna lectura, y pide
-- su propia migración sobre una tabla con historia.
--
-- ─── UNA RESPUESTA YA DADA NO SE REESCRIBE (C-2, 13-10-2026) ────────────────
-- La decisión E abre a la invitada la respuesta de su invitación, y la
-- organización que invita conserva su ruta de antes para anotar la que le
-- dieron por otro medio: son dos manos sobre la misma fila. La primera versión
-- de esta migración (sello 8dc8092c) sólo vigilaba a la invitada. Lo que
-- escribiera la organización que invita pasaba entero, así que podía dejar en
-- `aceptada` la invitación que la invitada había rechazado, o cambiarle la nota
-- y la hora. Medido el 13-10-2026 como `vt_app_runtime` (`INV-18` de la suite,
-- seis casos en rojo), y por el API cuando la invitada respondía entre la
-- lectura y la escritura de la otra parte.
--
-- Ahora el disparador `collaboration_invitation_la_invitada_solo_responde`
-- empieza por una regla que NO mira quién escribe: una invitación sólo queda
-- `aceptada` o `rechazada` si estaba `enviada`, y a una respuesta ya dada no se
-- le cambia el estado por la otra respuesta, ni la hora, ni la nota.
--
-- LO QUE ESA REGLA NO IMPIDE, y se dice: que la organización dueña de la
-- invitación la saque de `aceptada` o `rechazada` hacia `enviada` o
-- `expirada`. Eso no escribe una respuesta y ninguna ruta del API lo hace, pero
-- por SQL deja reabrirla y responderla otra vez en dos sentencias. Si una
-- invitación aceptada se puede retirar es decisión del dueño (C-7 de #343), y
-- prohibir aquí esa salida la tomaría por él; dos fixtures de
-- `apps/api/src/matching-http.test.ts` la usan para simular un vencimiento.
-- Tampoco se le pide el plazo a la organización que invita: lo comprueba el API
-- en la misma sentencia con que escribe.
--
-- ─── QUIÉN RESPONDIÓ QUEDA EN LA FILA (concilio del 13-10-2026, P8) ─────────
-- Dos organizaciones pueden dejar una respuesta en la misma fila: la INVITADA,
-- que responde la suya, y la que INVITA, que anota la que le dieron por otro
-- medio. Hasta esta versión la fila no decía cuál de las dos había sido. Por el
-- API eso tiene una consecuencia medida (prueba HTTP «A-1»): la invitada
-- rechaza, quien invita la invita de nuevo y anota «aceptada» sobre la
-- invitación nueva, y la invitada pasa a figurar con una invitación aceptada que
-- nunca aceptó, sin que nada en la fila lo distinga. Si esa ruta debe existir no
-- se decide aquí (C-3). Lo que sí: QUE QUEDE ATRIBUIDA.
--
-- Dos columnas, las dos nulas mientras la invitación está `enviada` o
-- `expirada` y las dos obligatorias cuando está `aceptada` o `rechazada`:
--
--   responded_side   de qué LADO vino la respuesta: 'invitada' | 'quien_invita'
--   responded_by     qué persona la registró (identidad de la sesión)
--
-- Se guarda el lado, y no la organización que respondió, porque la fila ya dice
-- quiénes son las dos (`organization_id`, `invited_organization_id`): lo que
-- faltaba era CUÁL. Un código de dos valores es además lo único que puede salir
-- por el API sin dar un dato de nadie.
--
-- Origen documental de las dos: VT-M04-RF-007 (aceptación, rechazo o
-- expiración) y VT-SEC-AUD-001 (trazabilidad: actor y fecha de cada hecho), por
-- la decisión del concilio del 13-10-2026, P8, cinco de cinco:
--   · `gobernanza/gates/CONCILIO_2026-10-13_ACTA.md`: «La fila de la invitación
--     no guarda quién respondió y eso no se reconstruye después. Cerrar exige
--     esa atribución (columna nueva) o la decisión del dueño. CONTRA:
--     producción tiene 0 invitaciones, así que la columna entra en la 0089
--     antes de aplicarla»;
--   · `gobernanza/DECISIONES_DUENO_2026-10-13.md`, entre las decisiones del
--     concilio A RATIFICAR por el dueño: «La invitación guarda quién respondió
--     (de qué lado y qué persona), dentro de la 0089 antes de aplicarla».
-- (La versión de esta migración con sello 6b585c54 decía aquí que el acta no
-- estaba en el repositorio. Se afirmó sin poder afirmarse: el acta estaba
-- escrita y mezclada desde las 14:26 —commit 414433e8; aquel sello es de las
-- 15:03—, y quien selló miró su rama y el `main` local sin traer el remoto. Se
-- corrige con este sello.)
--
-- Las escribe el API al responder, como `reviewed_by` en la 0081, y el motor las
-- COMPRUEBA en el mismo disparador que guarda la respuesta:
--   · el lado tiene que ser el de quien escribe: 'invitada' sólo si el inquilino
--     es `invited_organization_id`, 'quien_invita' sólo si es `organization_id`.
--     Ninguna de las dos puede firmar por la otra, y sin inquilino no se
--     responde;
--   · la persona tiene que ser la de la sesión (`vt_current_identity()`): no se
--     responde sin identidad ni a nombre de otra persona;
--   · una invitación que NACE respondida —el INSERT lo admite desde la 0014—
--     sólo puede llevar 'quien_invita': la escribió quien la crea;
--   · y una vez dada la respuesta, lado y persona quedan sellados con el estado,
--     la hora y la nota (C-2).
-- Qué NO comprueba: que esa persona tenga hoy membresía en esa organización.
-- Eso lo resuelve el API al abrir la sesión, igual que para `reviewed_by`.
--
-- EL LÍMITE CONOCIDO DE C-2 SIGUE, Y AHORA ATRIBUIDO. Por SQL la dueña puede
-- reabrir una respondida y responderla otra vez —las dos columnas vuelven a
-- nulo al reabrir, porque el CHECK lo exige—, pero la respuesta nueva sólo puede
-- decir 'quien_invita' y su persona: no puede hacerse pasar por la invitada
-- (`INV-18g` de la suite).
--
-- LAS QUE YA ESTABAN RESPONDIDAS. La copia de producción con que se ensayó esta
-- migración el 09-10-2026 tenía 0 invitaciones (`CLAUDE.md`; NO vuelto a medir
-- para esta versión), y las dos bases locales compartidas, `vt` y `vt_dev`,
-- tenían 0 el 13-10-2026 (medido, sólo lectura). Puede haberlas en bases de
-- prueba, y podría haberlas en producción si alguien invita y anota con el API
-- anterior antes de migrar. El acta dice que quién respondió «no se reconstruye
-- después», y de la FILA es así; pero cuando la respuesta pasó por el API quedó
-- además en otro sitio. De ésas no se inventa nada: el dato EXISTE, y está
-- en la bitácora. Toda respuesta dada por el API escribe en la misma
-- transacción un evento `CollaborationInvitationAnswered` en la bitácora de la
-- organización que respondió, con la persona como actor; y como `responded_at`
-- y `occurred_at` son los dos `now()` de esa transacción, valen exactamente lo
-- mismo. El relleno busca EL evento de esa invitación —misma hora, misma
-- respuesta, y sobre su candidato (lo que escribía el API anterior) o sobre su
-- desafío nombrando su capacidad (lo que escribe desde esta migración)—,
-- primero en la bitácora de quien invita y luego en la de la invitada. Si hay
-- exactamente uno, y lo firma una persona, la fila queda atribuida con lo que
-- dice. Si no lo hay, hay más de uno o no lleva persona, NO SE SABE quién
-- respondió: la migración ABORTA y dice cuáles son. No hay valor «por defecto»,
-- y una invitación respondida fuera del API —sin evento— no se atribuye a nadie.
--
-- Ensayado el 13-10-2026 sobre una base sin la 0089 con nueve invitaciones
-- plantadas como las dejaba el API anterior: atribuyó las dos que tenían su
-- evento, abortó nombrando las cinco que no (sin evento, con dos, con el evento
-- a otra hora, con otra respuesta, sin persona) y no tocó la enviada ni la
-- expirada; retiradas esas cinco, aplicó, y una segunda pasada no cambió nada.
-- Y sobre una base con la versión anterior de esta migración, donde la invitada
-- ya respondía: sus respuestas quedaron como 'invitada', las anotadas por quien
-- invita como 'quien_invita', y la de una organización que se invitó a sí misma
-- como 'quien_invita'. Por qué el evento tiene que nombrar al candidato o a la
-- capacidad, y no basta «ese desafío, esa hora, esa respuesta»: con esa
-- coincidencia más floja, una respuesta de la invitada dada en el mismo instante
-- en que quien invita anotaba otra invitación del mismo desafío quedó atribuida
-- a quien invita (medido en ese mismo ensayo). Este relleno NO tiene una suite
-- en la puerta: corre una vez, y sobre cero filas donde importa.
--
-- La bitácora lleva RLS forzada y NO entra en la ventana sin FORCE: abrirla
-- tomaría un bloqueo exclusivo sobre la tabla en la que escribe toda la
-- aplicación. Se lee como la lee su dueña: con el inquilino puesto, organización
-- por organización, y sólo si hay algo que atribuir.
--
-- UNA VENTANA QUE HAY QUE CONOCER. Desde que esta migración se aplica, un API
-- que no escriba las dos columnas NO puede responder invitaciones: el disparador
-- rechaza su `UPDATE` (23514, `collaboration_invitation_lado_de_quien_responde`)
-- y, como ese API no espera esa restricción, la ruta
-- `POST /collaboration-invitations/:id/actions/respond` devuelve un 500. Medido
-- el 13-10-2026 con el API de esta rama ANTES de adaptarlo, por sus dos caminos
-- (la invitada que responde y quien invita que anota): 14 pruebas HTTP en rojo,
-- «status=500 … causa=23514». El API de `main` anterior a esta migración
-- escribe el mismo `UPDATE` sin traducir ninguna restricción, así que le pasa lo
-- mismo (leído en su código; no medido por HTTP). Invitar, caducar y leer
-- siguen igual. Por eso migraciones → API van SEGUIDAS, que es el orden de
-- siempre: en ese intervalo nadie puede responder ni anotar una invitación.
--
-- ─── POR QUÉ UN ALCANCE DECLARADO, Y PROPIO ─────────────────────────────────
-- Como en la 0081: las políticas nuevas sólo se abren si el API declara
-- `vt.alcance = 'invitacion'` en la transacción. Sin declararlo nada cambia
-- para nadie: los listados, la exportación, los indicadores, la búsqueda y la
-- copia de la organización siguen sin traer nada ajeno.
--
-- No se reutiliza `admisibilidad`: ese valor ya lo declaran siete operaciones
-- del API, y abrirles además lo invitado habría cambiado el alcance de rutas
-- que nadie revisó para esto. El GUC lleva un solo valor: una transacción lee
-- como quien revisa o como invitada, no las dos cosas a la vez.
--
-- ─── POR QUÉ `STABLE`, CON LA 0003 Y LA 0049 A LA VISTA ─────────────────────
-- Las tres funciones son STABLE por lo mismo que las de la 0081, y de verdad
-- lo son: leen GUC que el API fija ANTES de la sentencia, `now()` (fijo en la
-- transacción) y, una de ellas, una tabla bajo la instantánea de la sentencia.
-- Ninguna se pliega al planificar (eso es IMMUTABLE). Leen `current_setting`
-- directamente y no llaman a `vt_current_org()`, que es VOLATILE (0049).
--
-- En las políticas van envueltas en `(SELECT f())`: el motor las evalúa una vez
-- por sentencia. `challenge.id = ANY (…)` es condición de índice sobre la clave
-- primaria.
--
-- LO QUE CUESTA A QUIEN NO DECLARA NADA, que es casi todo el mundo. Medido el
-- 08-10-2026 con 30.000 desafíos ajenos y 200 propios, como inquilino corriente
-- (mediana de 21 ejecuciones; tres pasadas alternadas con y sin esta migración,
-- en una máquina compartida con otras cargas):
--   · listar y contar `challenge`: 19 a 21 ms con la 0089, 14 a 28 ms sin ella.
--     La diferencia no se distingue del ruido. El plan es el que ya dejó la
--     0081 —recorrer la tabla y filtrar— con un InitPlan más.
--   · leer UN desafío por id: de 0,23–0,35 ms a 0,38–0,40 ms. Ése sí es
--     sistemático: el InitPlan nuevo cuesta del orden de 0,1 ms por consulta.
--
-- No hay recursión entre políticas: la de `challenge` consulta
-- `collaboration_invitation`, y las de `collaboration_invitation` no consultan
-- ninguna tabla.
--
-- ─── LEARN-061 / #339 ───────────────────────────────────────────────────────
-- Esta migración SÍ toca filas: rellena las tres columnas del sello de las
-- invitaciones que ya existen, atribuye las que ya estaban respondidas y añade
-- cuatro claves foráneas. Lleva `SET LOCAL row_security = off` —bajo RLS forzada
-- el migrador vería cero filas y el relleno no haría nada, en silencio— y abre
-- una ventana sin FORCE sobre las cuatro tablas que el relleno y la validación
-- leen. La ventana no la ve nadie más: `ALTER TABLE` toma un bloqueo exclusivo
-- que dura hasta el COMMIT, y un ROLLBACK la deshace. Antes de imponer NOT
-- NULL, los CHECK y las claves cuenta, con identificadores, las filas que no los
-- cumplirían. `convalidated` no se usa como evidencia.
--
-- La única lectura que NO va por esa ventana es la de la bitácora, para atribuir
-- las respondidas (ver arriba): se hace con `row_security` encendido y el
-- inquilino puesto, que es la forma en que esa tabla se deja leer. Si la política
-- no dejara ver el evento, la fila quedaría sin atribuir y la migración abortaría
-- en el recuento: falla cerrado, no en silencio.
--
-- ─── LO QUE NO SE HACE ──────────────────────────────────────────────────────
-- Ni SECURITY DEFINER, ni BYPASSRLS, ni `USING (true)`, ni un GRANT sobre una
-- tabla. Las funciones son de INVOCADOR. Ninguna tabla nueva: la huella RLS no
-- cambia. No se toca ninguna política ni función de la 0081, la 0082 o la 0083.
-- No se retira que la organización que invita anote la respuesta: esa ruta
-- sigue sobre una invitación pendiente, y qué hacer con ella es del dueño. Lo
-- único que pierde es pisar una respuesta ya dada (C-2).
--
-- ─── CÓMO SE REVIERTE (como dueño de las tablas, en una transacción) ────────
-- (a) Sólo la decisión, dejando el sello (no pierde datos):
--       DROP POLICY IF EXISTS challenge_lo_lee_la_organizacion_invitada ON challenge;
--       DROP POLICY IF EXISTS collaboration_invitation_la_responde_la_invitada ON collaboration_invitation;
--       DROP POLICY IF EXISTS collaboration_invitation_la_lee_la_invitada ON collaboration_invitation;
--       DROP TRIGGER IF EXISTS collaboration_invitation_la_invitada_solo_responde ON collaboration_invitation;
--       DROP FUNCTION IF EXISTS collaboration_invitation_la_invitada_solo_responde();
--       DROP FUNCTION IF EXISTS vt_desafios_con_invitacion_vigente();
--       DROP FUNCTION IF EXISTS vt_organizacion_invitada();
--       DROP FUNCTION IF EXISTS vt_invitacion_vigente(text, timestamptz);
--     Sólo la respuesta de la invitada (decisión E): las líneas 2, 4 y 5.
-- (b) Además, retirar el sello:
--       DROP TRIGGER IF EXISTS collaboration_invitation_sella_a_quien_se_invita ON collaboration_invitation;
--       DROP FUNCTION IF EXISTS collaboration_invitation_sella_a_quien_se_invita();
--       ALTER TABLE collaboration_invitation
--         DROP COLUMN IF EXISTS invited_organization_id,
--         DROP COLUMN IF EXISTS challenge_id,
--         DROP COLUMN IF EXISTS capability_id;
--     (b) sin (a) no se puede: las políticas y una función leen las columnas.
-- (c) Retirar quién respondió (pierde ese dato; la bitácora lo conserva). Sólo
--     después de (a), que quita el disparador que las exige:
--       ALTER TABLE collaboration_invitation
--         DROP CONSTRAINT IF EXISTS collaboration_invitation_respuesta_atribuida,
--         DROP CONSTRAINT IF EXISTS collaboration_invitation_responded_side_check,
--         DROP COLUMN IF EXISTS responded_side,
--         DROP COLUMN IF EXISTS responded_by;
--
-- Idempotente: ADD COLUMN IF NOT EXISTS, DROP … IF EXISTS antes de cada alta,
-- CREATE OR REPLACE, y los dos rellenos sólo escriben donde falta el dato.
-- =============================================================================

BEGIN;

-- ALTER TABLE y CREATE POLICY toman ACCESS EXCLUSIVE sobre cuatro tablas
-- (`collaboration_invitation`, `match_candidate`, `capability`, `challenge`).
-- Cada espera está acotada: si alguien tiene una ocupada más de cinco segundos,
-- la migración aborta y no queda nada aplicado.
--
-- LO QUE ESTO NO EVITA, y se dice porque este comentario decía «se falla pronto
-- en vez de encolar a toda la aplicación», y no es exacto: MIENTRAS espera,
-- lo que llegue a esa tabla se encola detrás, hasta cinco segundos por tabla;
-- y si entra en un interbloqueo con una transacción de la aplicación —una que
-- ya tocó `challenge` y luego va a `collaboration_invitation`, por ejemplo—,
-- a quien PostgreSQL aborta puede ser a ella. Eso se midió el 13-10-2026 para
-- la 0091, que por eso bajó su espera a la mitad de `deadlock_timeout`. AQUÍ NO
-- SE CAMBIÓ NI SE MIDIÓ: se aplica con poco tráfico, y queda como hallazgo de
-- #343 para quien decida si esta migración adopta la espera de la 0091.
SET LOCAL lock_timeout = '5s';
-- El cable trampa de LEARN-061: una lectura que la RLS filtraría da error en
-- vez de cero filas.
SET LOCAL row_security = off;

-- ---------------------------------------------------------------------------
-- 0. Quién migra. Si no es el dueño de las cuatro tablas (ni superusuario), se
--    dice de quién son antes de que un ALTER falle a medias.
-- ---------------------------------------------------------------------------
DO $propietario$
DECLARE
  t     text;
  dueno oid;
BEGIN
  FOREACH t IN ARRAY ARRAY['collaboration_invitation', 'match_candidate', 'capability', 'challenge'] LOOP
    SELECT c.relowner INTO dueno FROM pg_class c WHERE c.oid = ('public.' || t)::regclass;
    IF NOT (pg_has_role(current_user, dueno, 'USAGE')
            OR (SELECT r.rolsuper FROM pg_roles r WHERE r.rolname = current_user)) THEN
      RAISE EXCEPTION '0089: la tabla % es de % y quien migra es %: esta migración la aplica el dueño de las tablas',
        t, pg_get_userbyid(dueno), current_user;
    END IF;
  END LOOP;
END
$propietario$;

-- Si la migración se vuelve a ejecutar, el relleno no puede tropezar con los
-- disparadores que ella misma creó.
DROP TRIGGER IF EXISTS collaboration_invitation_sella_a_quien_se_invita ON collaboration_invitation;
DROP TRIGGER IF EXISTS collaboration_invitation_la_invitada_solo_responde ON collaboration_invitation;

-- ---------------------------------------------------------------------------
-- 1. El sello: a quién, a qué desafío y por qué capacidad.
-- ---------------------------------------------------------------------------
ALTER TABLE collaboration_invitation
  ADD COLUMN IF NOT EXISTS invited_organization_id uuid,
  ADD COLUMN IF NOT EXISTS challenge_id            uuid,
  ADD COLUMN IF NOT EXISTS capability_id           uuid;

COMMENT ON COLUMN collaboration_invitation.invited_organization_id IS
  'La organización INVITADA: la dueña de la capacidad del candidato cuando se envió la invitación. '
  'La pone el disparador collaboration_invitation_sella_a_quien_se_invita y no se cambia. Es lo que '
  'autoriza a esa organización a leer su invitación y, con ella vigente, el desafío (0089, DECISIÓN '
  'INTERINA I-10; VT-M04-RF-006).';
COMMENT ON COLUMN collaboration_invitation.challenge_id IS
  'El desafío al que se invita: el del candidato. Copia sellada por el motor; evita que la política '
  'de lectura de challenge tenga que atravesar match_candidate, que la invitada no lee (0089). Es '
  'siempre de la organización que invita: lo impone la clave compuesta '
  'collaboration_invitation_desafio_fkey, contra challenge (id, organization_id).';
COMMENT ON COLUMN collaboration_invitation.capability_id IS
  'La capacidad por la que se invita: la del candidato. Copia sellada por el motor; le dice a la '
  'invitada cuál de sus capacidades motivó la invitación sin abrirle match_candidate (0089).';

-- Quién respondió (P8 del concilio del 13-10-2026). Nulas mientras no hay
-- respuesta; el CHECK que las ata al estado va después del relleno.
ALTER TABLE collaboration_invitation
  ADD COLUMN IF NOT EXISTS responded_side text,
  ADD COLUMN IF NOT EXISTS responded_by   uuid;

COMMENT ON COLUMN collaboration_invitation.responded_side IS
  'De qué LADO vino la respuesta: invitada (la organización invitada respondió la suya) o '
  'quien_invita (la organización que invita anotó la que le dieron por otro medio). Nula mientras '
  'la invitación está enviada o expirada. La escribe quien responde; el disparador '
  'collaboration_invitation_la_invitada_solo_responde comprueba que sea SU lado —ninguna de las '
  'dos firma por la otra— y que no cambie después. Es un código de dos valores: no identifica a '
  'nadie, y es lo único de la autoría que sale por el API (0089, #343).';
-- OJO con el texto de este comentario: `scripts/check-inventario-personal.mjs`
-- busca en los COMMENT de columna una frase reservada para declarar a mano lo
-- que no tiene clave a una persona. Ésta SÍ la tiene y la clasifica la regla de
-- autoría; con la frase puesta el control pide además una entrada a mano, que
-- choca con la regla (medido el 13-10-2026). Por eso no la lleva.
COMMENT ON COLUMN collaboration_invitation.responded_by IS
  'Columna de AUTORÍA: la identidad de la persona que registró la respuesta. Es la de la sesión '
  '(vt_current_identity()), nunca un valor del cuerpo de la petición; el disparador lo comprueba y '
  'no se cambia después. Nula mientras no hay respuesta. No sale por el API: a las dos partes sólo '
  'se les dice el lado (responded_side). Clasificada por la regla de autoría de '
  'apps/api/src/modules/privacidad/inventario-personal.ts (0089, #343).';

-- ---------------------------------------------------------------------------
-- 2. La ventana sin FORCE. Ver la nota LEARN-061 de la cabecera.
-- ---------------------------------------------------------------------------
ALTER TABLE collaboration_invitation NO FORCE ROW LEVEL SECURITY;
ALTER TABLE match_candidate          NO FORCE ROW LEVEL SECURITY;
ALTER TABLE capability               NO FORCE ROW LEVEL SECURITY;
ALTER TABLE challenge                NO FORCE ROW LEVEL SECURITY;

-- Las invitaciones que ya existen. Todas tienen candidato (clave foránea desde
-- la 0014), el candidato tiene capacidad y la capacidad tiene dueña: el sello
-- se puede poner siempre. Sólo se escribe donde falta.
UPDATE collaboration_invitation i
   SET invited_organization_id = c.organization_id,
       challenge_id            = mc.challenge_id,
       capability_id           = mc.capability_id
  FROM match_candidate mc
  JOIN capability c ON c.id = mc.capability_id
 WHERE mc.id = i.candidate_id
   AND (i.invited_organization_id IS NULL OR i.challenge_id IS NULL OR i.capability_id IS NULL);

-- Las que ya estaban RESPONDIDAS: quién respondió, leído de la bitácora. Ver la
-- cabecera («LAS QUE YA ESTABAN RESPONDIDAS»). Va después del sello porque
-- necesita saber cuál es la organización invitada y cuál el desafío. Sólo se
-- escribe donde falta, y sólo si hay UN evento que lo diga: lo demás se queda
-- sin atribuir y lo cuenta —y lo detiene— el recuento de abajo.
DO $atribucion$
DECLARE
  r       record;
  n       integer;
  v_quien uuid;
  v_lado  text;
  hechas  integer := 0;
BEGIN
  -- La bitácora NO está en la ventana: se lee con RLS encendida y el inquilino
  -- puesto, organización por organización. `collaboration_invitation` sí está
  -- en la ventana: su dueño la lee y la escribe entera con RLS encendida o no.
  PERFORM set_config('row_security', 'on', true);

  FOR r IN
    SELECT i.id, i.organization_id, i.invited_organization_id, i.candidate_id,
           i.challenge_id, i.capability_id, i.status, i.responded_at
      FROM public.collaboration_invitation i
     WHERE i.status IN ('aceptada', 'rechazada')
       AND (i.responded_side IS NULL OR i.responded_by IS NULL)
     ORDER BY i.id
  LOOP
    v_lado  := NULL;
    v_quien := NULL;

    -- 1º En la bitácora de quien invita. El evento tiene que ser EL de esta
    -- invitación, no uno cualquiera del mismo desafío a la misma hora:
    --   · con el API anterior a esta migración el sujeto era el CANDIDATO;
    --   · desde esta migración el sujeto es el DESAFÍO y el detalle nombra la
    --     capacidad por la que se invitó, que con el desafío señala al candidato.
    PERFORM set_config('vt.organization_id', r.organization_id::text, true);
    SELECT count(*), (array_agg(e.actor_identity))[1] INTO n, v_quien
      FROM public.audit_event e
     WHERE e.organization_id = r.organization_id
       AND e.event_type = 'CollaborationInvitationAnswered'
       AND e.occurred_at = r.responded_at
       AND (   e.subject_id = r.candidate_id
            OR (e.subject_id = r.challenge_id
                AND e.detail ->> 'capabilityId' = r.capability_id::text))
       AND e.detail ->> 'disposition' = r.status;

    IF n = 1 AND v_quien IS NOT NULL THEN
      v_lado := 'quien_invita';
    ELSIF n = 0 AND r.invited_organization_id IS DISTINCT FROM r.organization_id THEN
      -- 2º En la de la invitada. Sólo puede haber algo ahí si la base ya tuvo
      -- una versión anterior de esta migración: antes, la invitada no respondía.
      PERFORM set_config('vt.organization_id', r.invited_organization_id::text, true);
      SELECT count(*), (array_agg(e.actor_identity))[1] INTO n, v_quien
        FROM public.audit_event e
       WHERE e.organization_id = r.invited_organization_id
         AND e.event_type = 'CollaborationInvitationAnswered'
         AND e.occurred_at = r.responded_at
         AND (   e.subject_id = r.candidate_id
              OR (e.subject_id = r.challenge_id
                  AND e.detail ->> 'capabilityId' = r.capability_id::text))
         AND e.detail ->> 'disposition' = r.status;
      IF n = 1 AND v_quien IS NOT NULL THEN
        v_lado := 'invitada';
      END IF;
    END IF;

    IF v_lado IS NOT NULL THEN
      UPDATE public.collaboration_invitation
         SET responded_side = v_lado, responded_by = v_quien
       WHERE id = r.id;
      hechas := hechas + 1;
    END IF;
  END LOOP;

  -- Todo como estaba: sin inquilino, y con el cable trampa otra vez puesto.
  PERFORM set_config('vt.organization_id', '', true);
  PERFORM set_config('row_security', 'off', true);
  RAISE NOTICE '0089: % invitación(es) ya respondida(s) atribuida(s) desde la bitácora', hechas;
END
$atribucion$;

-- Lo que el relleno no pudo sellar, y lo que las claves de abajo rechazarían,
-- CON IDENTIFICADORES. No corrige nada: aborta y dice qué mirar.
DO $recuento$
DECLARE
  sin_sello    text;
  huerfanas    text;
  cruzadas     text;
  sin_atribuir text;
  de_mas       text;
BEGIN
  SELECT string_agg(i.id::text, ', ' ORDER BY i.id) INTO sin_sello
    FROM collaboration_invitation i
   WHERE i.invited_organization_id IS NULL OR i.challenge_id IS NULL OR i.capability_id IS NULL;
  IF sin_sello IS NOT NULL THEN
    RAISE EXCEPTION '0089: hay invitaciones cuyo candidato o cuya capacidad no se pudieron leer, y quedan sin sello: %',
      sin_sello;
  END IF;

  SELECT string_agg(i.id::text, ', ' ORDER BY i.id) INTO huerfanas
    FROM collaboration_invitation i
   WHERE NOT EXISTS (SELECT 1 FROM organization o WHERE o.id = i.invited_organization_id)
      OR NOT EXISTS (SELECT 1 FROM challenge   d WHERE d.id = i.challenge_id)
      OR NOT EXISTS (SELECT 1 FROM capability  k WHERE k.id = i.capability_id);
  IF huerfanas IS NOT NULL THEN
    RAISE EXCEPTION '0089: hay invitaciones selladas contra una organización, un desafío o una capacidad que no existe: %',
      huerfanas;
  END IF;

  -- C-4. Una invitación cuyo candidato cuelga del desafío de OTRA organización
  -- (0014 no lo impide). Sellarla abriría ese desafío a quien ella nombra: no
  -- se sella. La clave de abajo la rechazaría igual; aquí se dice cuáles son.
  SELECT string_agg(i.id::text, ', ' ORDER BY i.id) INTO cruzadas
    FROM collaboration_invitation i
   WHERE NOT EXISTS (SELECT 1 FROM challenge d
                      WHERE d.id = i.challenge_id AND d.organization_id = i.organization_id);
  IF cruzadas IS NOT NULL THEN
    RAISE EXCEPTION '0089: hay invitaciones sobre un desafío que no es de la organización que invita (su candidato cuelga de un desafío ajeno): %. Sellarlas abriría ese desafío a la organización que nombran.',
      cruzadas;
  END IF;

  -- P8. Respondidas de las que NO se sabe quién respondió: la bitácora no tiene
  -- un evento, y sólo uno, que coincida. No se les pone un valor por defecto.
  SELECT string_agg(i.id::text, ', ' ORDER BY i.id) INTO sin_atribuir
    FROM collaboration_invitation i
   WHERE i.status IN ('aceptada', 'rechazada')
     AND (i.responded_side IS NULL OR i.responded_by IS NULL);
  IF sin_atribuir IS NOT NULL THEN
    RAISE EXCEPTION '0089: hay invitaciones ya respondidas de las que no se puede saber quién respondió: %. La bitácora no tiene UN evento CollaborationInvitationAnswered de esa invitación —uno solo, firmado por una persona, con su misma hora y su misma respuesta—, ni en la organización que invita ni en la invitada. No se inventa: en una base de prueba se reconstruye la base o se borran esas invitaciones; con datos reales hay que decidir cada una antes de migrar.',
      sin_atribuir;
  END IF;

  -- Y lo contrario: una que NO está respondida y dice que alguien la respondió.
  -- El CHECK de abajo la rechazaría igual; aquí se dice cuáles son.
  SELECT string_agg(i.id::text, ', ' ORDER BY i.id) INTO de_mas
    FROM collaboration_invitation i
   WHERE i.status NOT IN ('aceptada', 'rechazada')
     AND (i.responded_side IS NOT NULL OR i.responded_by IS NOT NULL);
  IF de_mas IS NOT NULL THEN
    RAISE EXCEPTION '0089: hay invitaciones sin responder (enviadas o expiradas) que llevan escrito quién respondió: %',
      de_mas;
  END IF;

  -- EL RECUENTO, dicho. Aquí, dentro de la ventana, se ven todas las filas; en
  -- la postcondición del final, con las tablas otra vez forzadas, el migrador
  -- vería cero. Lo que este mensaje dice ya está comprobado arriba: si alguna
  -- respondida hubiera quedado sin atribuir, la migración no habría llegado.
  RAISE NOTICE '0089: % invitación(es) · % respondida(s), todas con quién respondió (% por la invitada, % por quien invita) · % sin responder, ninguna con atribución',
    (SELECT count(*) FROM collaboration_invitation),
    (SELECT count(*) FROM collaboration_invitation WHERE status IN ('aceptada', 'rechazada')),
    (SELECT count(*) FROM collaboration_invitation WHERE responded_side = 'invitada'),
    (SELECT count(*) FROM collaboration_invitation WHERE responded_side = 'quien_invita'),
    (SELECT count(*) FROM collaboration_invitation WHERE status NOT IN ('aceptada', 'rechazada'));
END
$recuento$;

-- NOT NULL lo comprueba el motor recorriendo la tabla, sin RLS de por medio.
ALTER TABLE collaboration_invitation
  ALTER COLUMN invited_organization_id SET NOT NULL,
  ALTER COLUMN challenge_id            SET NOT NULL,
  ALTER COLUMN capability_id           SET NOT NULL;

-- Las tres claves, dentro de la ventana: su validación es una consulta, y con
-- las tablas forzadas no vería las filas.
ALTER TABLE collaboration_invitation DROP CONSTRAINT IF EXISTS collaboration_invitation_invitada_fkey;
ALTER TABLE collaboration_invitation
  ADD CONSTRAINT collaboration_invitation_invitada_fkey
  FOREIGN KEY (invited_organization_id) REFERENCES organization (id);

-- C-4. COMPUESTA, con la organización: el desafío de una invitación es de la
-- organización que invita, y lo impone el motor. Es la técnica de la 0036
-- (`challenge_taxonomy_es_de_su_desafio`, contra el mismo índice único
-- `challenge_id_organizacion_unico`). Con la clave llana `(challenge_id)` que
-- esta migración llevaba al principio, una tercera organización colgaba un
-- candidato suyo del desafío publicado de otra, invitaba sobre él y la política
-- de `challenge` se lo abría a la invitada (medido el 13-10-2026, INV-19c).
ALTER TABLE collaboration_invitation DROP CONSTRAINT IF EXISTS collaboration_invitation_desafio_fkey;
ALTER TABLE collaboration_invitation
  ADD CONSTRAINT collaboration_invitation_desafio_fkey
  FOREIGN KEY (challenge_id, organization_id) REFERENCES challenge (id, organization_id);

ALTER TABLE collaboration_invitation DROP CONSTRAINT IF EXISTS collaboration_invitation_capacidad_fkey;
ALTER TABLE collaboration_invitation
  ADD CONSTRAINT collaboration_invitation_capacidad_fkey
  FOREIGN KEY (capability_id) REFERENCES capability (id);

-- P8. Quién respondió. El lado es uno de dos; y las dos columnas van ATADAS al
-- estado, con la misma forma que `collaboration_invitation_respuesta_coherente`
-- (0014) ata `responded_at`: nulas mientras no hay respuesta, obligatorias
-- cuando la hay. Es una equivalencia y no una implicación: tampoco queda quién
-- respondió colgando de una invitación que volvió a `enviada`. Que el lado sea
-- el de quien escribe y la persona la de la sesión no lo puede decir un CHECK
-- —no ve quién escribe—: lo comprueba el disparador de más abajo.
ALTER TABLE collaboration_invitation DROP CONSTRAINT IF EXISTS collaboration_invitation_responded_side_check;
ALTER TABLE collaboration_invitation
  ADD CONSTRAINT collaboration_invitation_responded_side_check
  CHECK (responded_side = ANY (ARRAY['invitada', 'quien_invita']));

ALTER TABLE collaboration_invitation DROP CONSTRAINT IF EXISTS collaboration_invitation_respuesta_atribuida;
ALTER TABLE collaboration_invitation
  ADD CONSTRAINT collaboration_invitation_respuesta_atribuida
  CHECK (
    (status IN ('aceptada', 'rechazada')) = (responded_side IS NOT NULL)
    AND (status IN ('aceptada', 'rechazada')) = (responded_by IS NOT NULL)
  );

-- `vt_identity` no lleva RLS (db/huella-rls.txt): la validación la lee entera.
ALTER TABLE collaboration_invitation DROP CONSTRAINT IF EXISTS collaboration_invitation_responded_by_fkey;
ALTER TABLE collaboration_invitation
  ADD CONSTRAINT collaboration_invitation_responded_by_fkey
  FOREIGN KEY (responded_by) REFERENCES vt_identity (id);

ALTER TABLE collaboration_invitation FORCE ROW LEVEL SECURITY;
ALTER TABLE match_candidate          FORCE ROW LEVEL SECURITY;
ALTER TABLE capability               FORCE ROW LEVEL SECURITY;
ALTER TABLE challenge                FORCE ROW LEVEL SECURITY;

-- El cable trampa cubría el tramo que toca filas, y ese tramo termina aquí. De
-- aquí en adelante sólo hay funciones, disparadores, políticas y una
-- postcondición sobre el catálogo. Se retira porque crear una función
-- `LANGUAGE sql` valida su cuerpo, es decir, lo planifica: con el cable puesto
-- y la tabla otra vez forzada, `CREATE FUNCTION vt_desafios_con_invitacion_vigente`
-- aborta con «query would be affected by row-level security policy» (medido el
-- 08-10-2026 al ensayar esta migración). El cable hizo lo que debía.
SET LOCAL row_security = on;

-- La lectura de la invitada entra por su organización; las otras dos sirven a
-- las claves de arriba cuando se borra un desafío o una capacidad.
CREATE INDEX IF NOT EXISTS collaboration_invitation_invitada_idx
  ON collaboration_invitation (invited_organization_id, challenge_id);
CREATE INDEX IF NOT EXISTS collaboration_invitation_desafio_idx
  ON collaboration_invitation (challenge_id);
CREATE INDEX IF NOT EXISTS collaboration_invitation_capacidad_idx
  ON collaboration_invitation (capability_id);

-- ---------------------------------------------------------------------------
-- 3. Las decisiones interinas, cada una en un solo sitio.
-- ---------------------------------------------------------------------------

-- Decisión A. Qué invitación está vigente.
CREATE OR REPLACE FUNCTION vt_invitacion_vigente(p_status text, p_expires_at timestamptz)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT COALESCE(
    p_status = 'aceptada' OR (p_status = 'enviada' AND p_expires_at > now()),
    false)
$$;

COMMENT ON FUNCTION vt_invitacion_vigente(text, timestamptz) IS
  'DECISIÓN INTERINA (#343, 08-10-2026, a ratificar por el dueño): una invitación está vigente si '
  'está aceptada, o enviada y con el plazo en el futuro. Rechazada, expirada o enviada con el plazo '
  'vencido no lo está. Es lo que mantiene abierta la lectura de la organización invitada (0089).';

-- El inquilino, sólo si la transacción declaró el alcance de invitación.
CREATE OR REPLACE FUNCTION vt_organizacion_invitada() RETURNS uuid
LANGUAGE sql
STABLE
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT CASE
    -- Sin alcance declarado no hay invitada: es el camino de casi todas las
    -- transacciones, y tiene que costar lo que cuesta leer un GUC.
    WHEN current_setting('vt.alcance', true) IS DISTINCT FROM 'invitacion' THEN NULL::uuid
    ELSE NULLIF(current_setting('vt.organization_id', true), '')::uuid
  END
$$;

COMMENT ON FUNCTION vt_organizacion_invitada() IS
  'El inquilino, si el API declaró vt.alcance = invitacion en la transacción; NULL si no. Con NULL '
  'ninguna política de la 0089 deja pasar una fila: sin declarar el alcance nadie lee como invitada.';

-- Decisiones A y D. Los desafíos AJENOS a los que el inquilino tiene una
-- invitación vigente. La condición va escrita aquí entera y no confiada a la
-- RLS de `collaboration_invitation` (que además la aplica el motor): la función
-- dice por sí sola qué autoriza. Lo que NO comprueba es de quién es el desafío
-- de cada invitación: que es de la organización que la envió lo impone la clave
-- compuesta `collaboration_invitation_desafio_fkey` (C-4), y esta función
-- descansa en ella.
CREATE OR REPLACE FUNCTION vt_desafios_con_invitacion_vigente() RETURNS uuid[]
LANGUAGE sql
STABLE
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT CASE
    WHEN current_setting('vt.alcance', true) IS DISTINCT FROM 'invitacion' THEN '{}'::uuid[]
    ELSE COALESCE((
      SELECT array_agg(DISTINCT i.challenge_id)
        FROM public.collaboration_invitation i
       WHERE i.invited_organization_id = NULLIF(current_setting('vt.organization_id', true), '')::uuid
         AND i.organization_id <> i.invited_organization_id
         AND public.vt_invitacion_vigente(i.status, i.expires_at)
    ), '{}'::uuid[])
  END
$$;

COMMENT ON FUNCTION vt_desafios_con_invitacion_vigente() IS
  'DECISIÓN INTERINA (#343, I-10): desafíos de OTRA organización a los que el inquilino tiene una '
  'invitación vigente. Vacío salvo que el API declare vt.alcance = invitacion. Autoridad de lectura '
  'del desafío para la organización invitada (0089).';

-- Las políticas y los disparadores las llaman con el rol de quien consulta.
GRANT EXECUTE ON FUNCTION vt_invitacion_vigente(text, timestamptz) TO vt_app_runtime;
GRANT EXECUTE ON FUNCTION vt_organizacion_invitada()               TO vt_app_runtime;
GRANT EXECUTE ON FUNCTION vt_desafios_con_invitacion_vigente()     TO vt_app_runtime;

-- ---------------------------------------------------------------------------
-- 4. El sello lo pone el motor, y no se cambia.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION collaboration_invitation_sella_a_quien_se_invita()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_desafio   uuid;
  v_capacidad uuid;
  v_invitada  uuid;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    -- Tampoco cambia de quién es la invitación ni de qué candidato cuelga. Con
    -- una sola política lo primero lo impedía el WITH CHECK del inquilino; con
    -- la de la invitada, ella podría moverla a otra organización.
    IF NEW.organization_id            IS DISTINCT FROM OLD.organization_id
       OR NEW.candidate_id            IS DISTINCT FROM OLD.candidate_id
       OR NEW.invited_organization_id IS DISTINCT FROM OLD.invited_organization_id
       OR NEW.challenge_id            IS DISTINCT FROM OLD.challenge_id
       OR NEW.capability_id           IS DISTINCT FROM OLD.capability_id THEN
      RAISE EXCEPTION
        'A quién se invitó, a qué desafío y por qué capacidad lo fija el sistema al enviar la '
        'invitación: no se cambia después.'
        USING ERRCODE = 'check_violation',
              CONSTRAINT = 'collaboration_invitation_destino_sellado',
              TABLE = 'collaboration_invitation';
    END IF;
    RETURN NEW;
  END IF;

  -- INSERT. Se deriva del candidato; lo que traiga la sentencia en las tres
  -- columnas se ignora. Las dos lecturas pasan por RLS con el rol de quien
  -- invita: no encontrar la fila NO es «no existe», y las dos veces se rechaza.
  SELECT mc.challenge_id, mc.capability_id INTO v_desafio, v_capacidad
    FROM public.match_candidate mc
   WHERE mc.id = NEW.candidate_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION
      'No se pudo leer el candidato de esa invitación: o no es de tu organización, o la '
      'transacción no fijó el contexto de organización.'
      USING ERRCODE = 'check_violation',
            CONSTRAINT = 'collaboration_invitation_candidato_legible',
            TABLE = 'collaboration_invitation';
  END IF;

  SELECT c.organization_id INTO v_invitada
    FROM public.capability c
   WHERE c.id = v_capacidad;
  IF NOT FOUND THEN
    RAISE EXCEPTION
      'La capacidad de ese candidato ya no está disponible para tu organización: quien la '
      'ofrecía dejó de compartirla. No se invita por una capacidad retirada.'
      USING ERRCODE = 'check_violation',
            CONSTRAINT = 'collaboration_invitation_capacidad_visible',
            TABLE = 'collaboration_invitation';
  END IF;

  NEW.challenge_id            := v_desafio;
  NEW.capability_id           := v_capacidad;
  NEW.invited_organization_id := v_invitada;
  RETURN NEW;
END
$$;

COMMENT ON FUNCTION collaboration_invitation_sella_a_quien_se_invita() IS
  'Pone invited_organization_id, challenge_id y capability_id al insertar una invitación, leyéndolos '
  'del candidato y de su capacidad con el rol de quien invita, y rechaza cualquier cambio posterior '
  'de esas columnas, de organization_id y de candidate_id (0089).';

CREATE TRIGGER collaboration_invitation_sella_a_quien_se_invita
  BEFORE INSERT OR UPDATE ON collaboration_invitation
  FOR EACH ROW
  EXECUTE FUNCTION collaboration_invitation_sella_a_quien_se_invita();

-- ---------------------------------------------------------------------------
-- 5. Decisión E. La invitada sólo responde; nadie reescribe una respuesta; y
--    toda respuesta dice de qué lado vino y qué persona la registró.
--
-- Qué columnas mueve una escritura no lo puede mirar una política (no ve la
-- fila vieja), ni un CHECK puede saber quién escribe: lo impone este
-- disparador, como en la 0081. Tiene tres partes:
--   · las dos primeras valen para TODA escritura, sea de quien sea la fila:
--     una respuesta ya dada no se reescribe (C-2), y la que se da queda
--     atribuida a quien la escribe (P8);
--   · el resto, sólo cuando quien escribe NO es la organización que invita.
-- Corre también al INSERTAR, por un solo caso: la invitación que nace ya
-- respondida, que el INSERT admite desde la 0014.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION collaboration_invitation_la_invitada_solo_responde()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  inquilino uuid := NULLIF(current_setting('vt.organization_id', true), '')::uuid;
  -- La identidad de la sesión se lee SÓLO donde hace falta: si el GUC trajera
  -- algo que no es un uuid, la conversión fallaría, y no tiene por qué fallar
  -- una escritura que no responde nada.
  persona   uuid;
BEGIN
  -- P8, al INSERTAR. Una invitación nace `enviada` y sin respuesta: es lo que
  -- escribe el API. Si nace ya respondida, la respuesta la escribió quien la
  -- crea, que es la organización que invita, y su persona: no puede nacer
  -- diciendo que respondió la invitada.
  IF TG_OP = 'INSERT' THEN
    IF NEW.status IN ('aceptada', 'rechazada') THEN
      IF NEW.responded_side IS DISTINCT FROM 'quien_invita'
         OR inquilino IS DISTINCT FROM NEW.organization_id THEN
        RAISE EXCEPTION
          'Una invitación que nace respondida sólo puede decir que la anotó la organización que '
          'invita, y tiene que escribirla ella.'
          USING ERRCODE = 'check_violation',
                CONSTRAINT = 'collaboration_invitation_lado_de_quien_responde',
                TABLE = 'collaboration_invitation';
      END IF;
      persona := public.vt_current_identity();
      IF persona IS NULL OR NEW.responded_by IS DISTINCT FROM persona THEN
        RAISE EXCEPTION
          'La respuesta a una invitación la registra la persona de la sesión: ni sin identidad, ni '
          'a nombre de otra persona.'
          USING ERRCODE = 'check_violation',
                CONSTRAINT = 'collaboration_invitation_responde_la_persona_de_la_sesion',
                TABLE = 'collaboration_invitation';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  -- C-2 (13-10-2026). ANTES de mirar quién escribe: UNA RESPUESTA YA DADA NO SE
  -- REESCRIBE. Una invitación sólo queda `aceptada` o `rechazada` si estaba
  -- `enviada`; y de una que ya lo está no se mueven ni el estado (a la otra
  -- respuesta), ni la hora, ni la nota, ni de qué lado vino, ni qué persona la
  -- registró. Vale para la organización que invita, para la invitada y para
  -- quien escriba sin inquilino.
  --
  -- Hasta ese día este disparador dejaba pasar TODO lo que escribiera la
  -- organización que invita (el `RETURN NEW` de más abajo iba primero), y esa
  -- organización tiene su propia ruta para anotar respuestas: convertía en
  -- `aceptada` la invitación que la invitada acababa de rechazar, o le cambiaba
  -- la nota (medido: `INV-18a` a `INV-18f` en rojo).
  --
  -- Las columnas que NO son la respuesta no se miran aquí: una escritura que
  -- deja la respuesta como estaba pasa, sea de quien sea la fila.
  IF NEW.status IN ('aceptada', 'rechazada')
     AND OLD.status IS DISTINCT FROM 'enviada'
     AND (NEW.status            IS DISTINCT FROM OLD.status
          OR NEW.responded_at   IS DISTINCT FROM OLD.responded_at
          OR NEW.response_note  IS DISTINCT FROM OLD.response_note
          OR NEW.responded_side IS DISTINCT FROM OLD.responded_side
          OR NEW.responded_by   IS DISTINCT FROM OLD.responded_by) THEN
    RAISE EXCEPTION
      'Esa invitación ya no está pendiente: sólo se responde una invitación enviada, y una '
      'respuesta ya dada no se cambia.'
      USING ERRCODE = 'check_violation',
            CONSTRAINT = 'collaboration_invitation_solo_se_responde_la_pendiente',
            TABLE = 'collaboration_invitation';
  END IF;

  -- P8 (concilio del 13-10-2026). EN EL PASO DE `enviada` A UNA RESPUESTA, LA
  -- RESPUESTA QUEDA ATRIBUIDA, y a quien la escribe:
  --   · el lado es el suyo: 'invitada' sólo si el inquilino es la organización
  --     invitada, 'quien_invita' sólo si es la que invita. Ninguna firma por la
  --     otra; sin inquilino no hay lado, y no se responde. Cuando las dos son la
  --     misma —una organización que se invitó a sí misma— valen los dos;
  --   · la persona es la de la sesión. Sin identidad no se responde, y no se
  --     responde a nombre de otra.
  -- Que las dos columnas vengan escritas lo exige además el CHECK
  -- `collaboration_invitation_respuesta_atribuida`.
  IF NEW.status IN ('aceptada', 'rechazada') AND OLD.status = 'enviada' THEN
    IF NOT COALESCE(
             (NEW.responded_side = 'invitada'     AND inquilino = OLD.invited_organization_id)
          OR (NEW.responded_side = 'quien_invita' AND inquilino = OLD.organization_id),
             false) THEN
      RAISE EXCEPTION
        'La respuesta a una invitación dice de qué lado viene, y tiene que ser el de quien la '
        'escribe: la organización invitada o la que invita.'
        USING ERRCODE = 'check_violation',
              CONSTRAINT = 'collaboration_invitation_lado_de_quien_responde',
              TABLE = 'collaboration_invitation';
    END IF;
    persona := public.vt_current_identity();
    IF persona IS NULL OR NEW.responded_by IS DISTINCT FROM persona THEN
      RAISE EXCEPTION
        'La respuesta a una invitación la registra la persona de la sesión: ni sin identidad, ni '
        'a nombre de otra persona.'
        USING ERRCODE = 'check_violation',
              CONSTRAINT = 'collaboration_invitation_responde_la_persona_de_la_sesion',
              TABLE = 'collaboration_invitation';
    END IF;
  END IF;

  -- En lo demás, la organización que invita (o una tarea de mantenimiento sin
  -- inquilino, que RLS ya deja en cero filas para el rol de la aplicación)
  -- sigue bajo las reglas de siempre.
  IF inquilino IS NULL OR OLD.organization_id = inquilino THEN
    RETURN NEW;
  END IF;

  -- De aquí en adelante escribe OTRA organización, y sólo puede ser la invitada.
  IF OLD.invited_organization_id IS DISTINCT FROM inquilino THEN
    RAISE EXCEPTION
      'Una invitación la responde la organización invitada.'
      USING ERRCODE = 'check_violation',
            CONSTRAINT = 'collaboration_invitation_responde_quien_fue_invitada',
            TABLE = 'collaboration_invitation';
  END IF;

  IF OLD.status <> 'enviada' OR NEW.status NOT IN ('aceptada', 'rechazada') THEN
    RAISE EXCEPTION
      'La organización invitada sólo responde una invitación pendiente: la acepta o la rechaza.'
      USING ERRCODE = 'check_violation',
            CONSTRAINT = 'collaboration_invitation_solo_se_responde_la_pendiente',
            TABLE = 'collaboration_invitation';
  END IF;

  IF NOT (OLD.expires_at > now()) THEN
    RAISE EXCEPTION
      'Esa invitación venció: ya no se puede responder.'
      USING ERRCODE = 'check_violation',
            CONSTRAINT = 'collaboration_invitation_no_se_responde_vencida',
            TABLE = 'collaboration_invitation';
  END IF;

  -- La respuesta lleva la hora de ESTA transacción, no la que diga la sentencia.
  IF NEW.responded_at IS DISTINCT FROM now() THEN
    RAISE EXCEPTION
      'La respuesta a una invitación lleva la hora en que se da.'
      USING ERRCODE = 'check_violation',
            CONSTRAINT = 'collaboration_invitation_respuesta_con_su_hora',
            TABLE = 'collaboration_invitation';
  END IF;

  -- Lo demás es de quien invitó. Se compara columna a columna todo lo que una
  -- respuesta NO toca; lo que no está en la lista es lo que sí toca (`status`,
  -- `responded_at`, `response_note`, `responded_side` y `responded_by`, las dos
  -- últimas ya comprobadas arriba). Las columnas selladas las guarda el otro
  -- disparador.
  IF NEW.id                     IS DISTINCT FROM OLD.id
     OR NEW.candidate_invitable IS DISTINCT FROM OLD.candidate_invitable
     OR NEW.message             IS DISTINCT FROM OLD.message
     OR NEW.sent_by             IS DISTINCT FROM OLD.sent_by
     OR NEW.sent_at             IS DISTINCT FROM OLD.sent_at
     OR NEW.expires_at          IS DISTINCT FROM OLD.expires_at THEN
    RAISE EXCEPTION
      'La organización invitada no modifica la invitación: el mensaje, quién la envió y su plazo '
      'son de la organización que invita.'
      USING ERRCODE = 'check_violation',
            CONSTRAINT = 'collaboration_invitation_la_invitada_no_la_modifica',
            TABLE = 'collaboration_invitation';
  END IF;

  -- Decisión B. Se responde mientras el desafío sigue abierto. La lectura pasa
  -- por RLS con el rol de la invitada: un desafío cerrado ya no lo ve.
  IF NOT EXISTS (SELECT 1 FROM public.challenge d
                  WHERE d.id = OLD.challenge_id AND d.status = 'published') THEN
    RAISE EXCEPTION
      'El desafío de esa invitación ya no está abierto: no hay nada que responder.'
      USING ERRCODE = 'check_violation',
            CONSTRAINT = 'collaboration_invitation_desafio_abierto',
            TABLE = 'collaboration_invitation';
  END IF;

  RETURN NEW;
END
$$;

COMMENT ON FUNCTION collaboration_invitation_la_invitada_solo_responde() IS
  'Disparador de collaboration_invitation (0089). PARA TODA ESCRITURA, la haga quien la haga: (C-2 '
  'de #343) una invitación sólo queda aceptada o rechazada si estaba enviada, y a una respuesta ya '
  'dada no se le cambia el estado por la otra respuesta, ni la hora, ni la nota, ni quién la dio; '
  '(P8 del concilio del 13-10-2026) la respuesta que se da dice de qué lado viene —el de quien la '
  'escribe: invitada o quien_invita— y qué persona la registra —la de la sesión—, también en una '
  'invitación que nace respondida. ADEMÁS (DECISIÓN INTERINA E), cuando quien escribe no es la '
  'organización que invita, sólo puede ser la invitada, y sólo pasa una invitación enviada y en '
  'plazo a aceptada o rechazada, con la hora de la transacción, sobre un desafío publicado, y sin '
  'tocar ninguna otra columna. NO impide que la organización dueña devuelva una respondida a '
  'enviada o la pase a expirada (límite conocido; decisión pendiente, C-7).';

-- Por orden alfabético corre ANTES que el del sello: ninguno depende del otro.
-- Al INSERTAR sólo mira la fila nueva; al actualizar, los dos miran la vieja.
CREATE TRIGGER collaboration_invitation_la_invitada_solo_responde
  BEFORE INSERT OR UPDATE ON collaboration_invitation
  FOR EACH ROW
  EXECUTE FUNCTION collaboration_invitation_la_invitada_solo_responde();

-- ---------------------------------------------------------------------------
-- 6. `collaboration_invitation`: la invitada LEE la suya y la RESPONDE.
-- ---------------------------------------------------------------------------

-- LECTURA. Sólo la vigente… con una excepción de un instante, la misma de la
-- 0081: PostgreSQL exige que la fila NUEVA de un UPDATE con RETURNING también
-- pase la política de lectura, y una invitación recién rechazada ya no está
-- vigente. La segunda rama sólo se cumple dentro de la transacción que la
-- rechazó (`= now()`); al confirmar, la invitada deja de leerla.
DROP POLICY IF EXISTS collaboration_invitation_la_lee_la_invitada ON collaboration_invitation;
CREATE POLICY collaboration_invitation_la_lee_la_invitada ON collaboration_invitation
  FOR SELECT
  USING (
    invited_organization_id = (SELECT vt_organizacion_invitada())
    AND (vt_invitacion_vigente(status, expires_at)
         OR (status = 'rechazada' AND responded_at = now()))
  );

-- ESCRITURA. Sólo sobre una invitación enviada y en plazo, y sólo hacia las dos
-- respuestas. Sin INSERT ni DELETE para la invitada.
DROP POLICY IF EXISTS collaboration_invitation_la_responde_la_invitada ON collaboration_invitation;
CREATE POLICY collaboration_invitation_la_responde_la_invitada ON collaboration_invitation
  FOR UPDATE
  USING (
    invited_organization_id = (SELECT vt_organizacion_invitada())
    AND status = 'enviada'
    AND expires_at > now()
  )
  WITH CHECK (
    invited_organization_id = (SELECT vt_organizacion_invitada())
    AND status IN ('aceptada', 'rechazada')
    AND responded_at = now()
  );

-- ---------------------------------------------------------------------------
-- 7. `challenge`: sólo lectura, sólo publicado, sólo con invitación vigente.
--
-- `sent_to_matching_at` es el sello del acto con que la dueña lo abrió a que se
-- le buscaran capacidades (0036); `published` sólo se alcanza por ahí y sólo se
-- sale de él cerrando. No hay política de INSERT, UPDATE ni DELETE nueva.
--
-- TRES CONDICIONES DE ESTA MIGRACIÓN SON REDUNDANTES, y se dice porque la suite
-- `db/tests/m04-la-invitada-lee-y-responde.sql` no puede acreditarlas por
-- separado (medido el 08-10-2026 y otra vez el 13-10-2026: quitar cada una
-- deja la suite sin ninguna FALLA):
--   · `sent_to_matching_at IS NOT NULL`, aquí: el CHECK `challenge_matching_sellado`
--     (0036) ya impide una fila publicada sin sello. Se conserva por si ese
--     CHECK se retira un día.
--   · `organization_id <> invited_organization_id`, en
--     `vt_desafios_con_invitacion_vigente()`. ES REDUNDANTE SÓLO DESDE EL
--     13-10-2026, y por la clave compuesta de C-4: el desafío de una invitación
--     es de quien invita, así que una invitación que una organización se hace
--     a sí misma sólo nombra un desafío propio, que ya lee por la política del
--     inquilino. Mientras la clave fue llana NO lo era, aunque esta cabecera lo
--     dijera: con un candidato colgado del desafío de otra, a una organización
--     le bastaba invitarse a sí misma para leerlo, y esta condición era lo
--     único que lo impedía (medido: quitarla ponía `INV-19f` en rojo). Se
--     conserva como segunda barrera de esa lectura.
--   · el estado final y la hora en el WITH CHECK de la respuesta: los comprueba
--     además el disparador, que es el que la suite acredita.
-- Las demás condiciones tienen cada una su mutación en rojo.
--
-- Las de «quién respondió» (P8), medidas el 13-10-2026, una mutación cada una:
--   · sin comprobar el lado contra quien escribe ........ INV-12l, INV-20a, INV-18g
--   · sin comprobar la persona contra la sesión ......... INV-12m, INV-12n, INV-20c
--   · sin sellar lado y persona en una respuesta dada ... INV-18i, INV-18j
--   · sin mirar la invitación que nace respondida ....... INV-20h, INV-20i
--   · sin el CHECK que las ata al estado ................ INV-20e, INV-20g
--   · sin la clave de la persona a `vt_identity` ........ INV-20m
--   · sin el CHECK de los dos valores del lado .......... INV-20k. Ése sólo se
--     alcanza con el disparador apagado (una restauración, una carga): en
--     operación normal el disparador no deja llegar otro valor.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS challenge_lo_lee_la_organizacion_invitada ON challenge;
CREATE POLICY challenge_lo_lee_la_organizacion_invitada ON challenge
  FOR SELECT
  USING (
    status = 'published'
    AND sent_to_matching_at IS NOT NULL
    AND id = ANY ((SELECT vt_desafios_con_invitacion_vigente())::uuid[])
  );

COMMENT ON TABLE collaboration_invitation IS
  'Invitación de colaboración (VT-M04-RF-006/007). RLS forzada: es de la organización que invita '
  '(0014). Desde la 0089, y sólo si el API declara vt.alcance = invitacion, la organización invitada '
  '(invited_organization_id, sellada por el motor) LEE la suya mientras está vigente y la RESPONDE '
  'mientras está enviada y en plazo (DECISIÓN INTERINA I-10, #343); el disparador '
  'collaboration_invitation_la_invitada_solo_responde impide que toque nada más. Toda respuesta '
  'lleva de qué lado vino (responded_side: invitada o quien_invita) y qué persona la registró '
  '(responded_by), comprobados contra quien escribe. A una respuesta ya dada no se le cambia el '
  'estado por la otra respuesta, ni la hora, ni la nota, ni quién la dio, la escriba quien la '
  'escriba. LÍMITE CONOCIDO: la organización dueña SÍ puede devolver una respondida a enviada o '
  'pasarla a expirada —y entonces responderla otra vez, que queda atribuida a ella—; si eso debe '
  'poderse es decisión pendiente (C-7 de #343). El desafío de una invitación es siempre de la '
  'organización que invita (clave compuesta contra challenge).';

COMMENT ON TABLE challenge IS
  'Desafío (VT-ES-0018). RLS forzada: es de su organización (0003). Desde la 0081, y sólo si el '
  'API declara vt.alcance = admisibilidad, la organización que revisa (INTERINA: kind = operador, '
  'misma región si ambas la declaran) LEE los que tienen un envío vigente (INTERINA 0082: '
  'submitted_at no nulo; un borrador cerrado sin enviar no se comparte) y DECIDE sobre los '
  'enviados; el disparador challenge_quien_revisa_solo_decide impide que toque el contenido o la '
  'dueña, y challenge_sella_el_envio que nadie escriba el sello a mano. Desde la 0089, y sólo si el '
  'API declara vt.alcance = invitacion, lo LEE además la organización con una invitación vigente, '
  'mientras está publicado (INTERINA I-10, #343); no lo escribe.';

-- ---------------------------------------------------------------------------
-- 8. Postcondición. Aborta —y deshace todo— si el mecanismo no quedó como se
--    describe arriba. Lee el catálogo y llama a las funciones; los datos ya se
--    contaron dentro de la ventana.
-- ---------------------------------------------------------------------------
DO $postcondicion$
DECLARE
  t record;
  n int;
BEGIN
  -- Las cuatro tablas de la ventana vuelven a estar forzadas.
  FOR t IN
    SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
      FROM pg_class c
     WHERE c.oid IN ('public.collaboration_invitation'::regclass, 'public.match_candidate'::regclass,
                     'public.capability'::regclass, 'public.challenge'::regclass)
  LOOP
    IF NOT (t.relrowsecurity AND t.relforcerowsecurity) THEN
      RAISE EXCEPTION '0089: % no tiene ENABLE y FORCE ROW LEVEL SECURITY', t.relname;
    END IF;
  END LOOP;

  -- El sello: tres columnas obligatorias con su clave.
  SELECT count(*) INTO n
    FROM pg_attribute a
   WHERE a.attrelid = 'public.collaboration_invitation'::regclass
     AND a.attname IN ('invited_organization_id', 'challenge_id', 'capability_id')
     AND a.attnotnull AND NOT a.attisdropped;
  IF n <> 3 THEN
    RAISE EXCEPTION '0089: collaboration_invitation debería tener tres columnas de sello NOT NULL; tiene %', n;
  END IF;
  SELECT count(*) INTO n
    FROM pg_constraint k
   WHERE k.conrelid = 'public.collaboration_invitation'::regclass
     AND k.contype = 'f'
     AND k.conname IN ('collaboration_invitation_invitada_fkey', 'collaboration_invitation_desafio_fkey',
                       'collaboration_invitation_capacidad_fkey');
  IF n <> 3 THEN
    RAISE EXCEPTION '0089: faltan claves foráneas del sello en collaboration_invitation; hay %', n;
  END IF;
  -- C-4. La del desafío es COMPUESTA, con la organización, en los dos lados y
  -- en ese orden. Con la clave llana una invitación podía nombrar el desafío de
  -- otra organización, y la política de más abajo se lo abría a la invitada.
  SELECT count(*) INTO n
    FROM pg_constraint k
   WHERE k.conrelid = 'public.collaboration_invitation'::regclass
     AND k.conname = 'collaboration_invitation_desafio_fkey'
     AND k.contype = 'f'
     AND k.confrelid = 'public.challenge'::regclass
     AND (SELECT array_agg(a.attname::text ORDER BY u.ord)
            FROM unnest(k.conkey) WITH ORDINALITY AS u(attnum, ord)
            JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = u.attnum)
         = ARRAY['challenge_id', 'organization_id']
     AND (SELECT array_agg(a.attname::text ORDER BY u.ord)
            FROM unnest(k.confkey) WITH ORDINALITY AS u(attnum, ord)
            JOIN pg_attribute a ON a.attrelid = k.confrelid AND a.attnum = u.attnum)
         = ARRAY['id', 'organization_id'];
  IF n <> 1 THEN
    RAISE EXCEPTION '0089: collaboration_invitation_desafio_fkey debería ser (challenge_id, organization_id) contra challenge (id, organization_id): el desafío de una invitación es de quien invita';
  END IF;

  -- P8. Quién respondió: las dos columnas, con su tipo y SIN NOT NULL (son
  -- nulas mientras no hay respuesta); los dos CHECK que las atan al estado; y
  -- la clave de la persona. Las FILAS ya se contaron dentro de la ventana —ahí
  -- se ven todas—: con las tablas otra vez forzadas, aquí el migrador vería
  -- cero. Lo que queda comprobado aquí es que la regla que las mantiene existe.
  SELECT count(*) INTO n
    FROM pg_attribute a
   WHERE a.attrelid = 'public.collaboration_invitation'::regclass
     AND NOT a.attisdropped AND NOT a.attnotnull
     AND (   (a.attname = 'responded_side' AND a.atttypid = 'text'::regtype)
          OR (a.attname = 'responded_by'   AND a.atttypid = 'uuid'::regtype));
  IF n <> 2 THEN
    RAISE EXCEPTION '0089: collaboration_invitation debería tener responded_side (text) y responded_by (uuid), las dos anulables; coinciden %', n;
  END IF;
  SELECT count(*) INTO n
    FROM pg_constraint k
   WHERE k.conrelid = 'public.collaboration_invitation'::regclass
     AND (   (k.conname = 'collaboration_invitation_responded_side_check' AND k.contype = 'c')
          OR (k.conname = 'collaboration_invitation_respuesta_atribuida'  AND k.contype = 'c')
          OR (k.conname = 'collaboration_invitation_responded_by_fkey'    AND k.contype = 'f'
              AND k.confrelid = 'public.vt_identity'::regclass));
  IF n <> 3 THEN
    RAISE EXCEPTION '0089: faltan restricciones de quién respondió (dos CHECK y la clave a vt_identity); hay %', n;
  END IF;

  -- La regla de vigencia, caso por caso.
  IF vt_invitacion_vigente('aceptada',  now() - interval '1 year') IS NOT TRUE
  OR vt_invitacion_vigente('enviada',   now() + interval '1 hour') IS NOT TRUE
  OR vt_invitacion_vigente('enviada',   now())                     IS NOT FALSE
  OR vt_invitacion_vigente('enviada',   now() - interval '1 hour') IS NOT FALSE
  OR vt_invitacion_vigente('rechazada', now() + interval '1 hour') IS NOT FALSE
  OR vt_invitacion_vigente('expirada',  now() + interval '1 hour') IS NOT FALSE
  OR vt_invitacion_vigente(NULL,        now() + interval '1 hour') IS NOT FALSE
  OR vt_invitacion_vigente('enviada',   NULL)                      IS NOT FALSE THEN
    RAISE EXCEPTION '0089: vt_invitacion_vigente no devuelve la tabla de la decisión interina A';
  END IF;

  -- Sin alcance declarado nadie es invitada. Esta transacción no lo declara.
  IF vt_organizacion_invitada() IS NOT NULL
  OR vt_desafios_con_invitacion_vigente() <> '{}'::uuid[] THEN
    RAISE EXCEPTION '0089: sin vt.alcance = invitacion las funciones de alcance no devuelven vacío';
  END IF;

  -- `collaboration_invitation`: la del inquilino (0014) más las dos de la
  -- invitada, las tres permisivas, y la invitada sin INSERT ni DELETE.
  SELECT count(*) INTO n
    FROM pg_policy p
   WHERE p.polrelid = 'public.collaboration_invitation'::regclass
     AND p.polpermissive
     AND (   (p.polname = 'collaboration_invitation_tenant_isolation'        AND p.polcmd = '*')
          OR (p.polname = 'collaboration_invitation_la_lee_la_invitada'      AND p.polcmd = 'r')
          OR (p.polname = 'collaboration_invitation_la_responde_la_invitada' AND p.polcmd = 'w'));
  IF n <> 3 THEN
    RAISE EXCEPTION '0089: collaboration_invitation debería tener sus tres políticas con su comando; coinciden %', n;
  END IF;
  SELECT count(*) INTO n
    FROM pg_policy p
   WHERE p.polrelid = 'public.collaboration_invitation'::regclass
     AND p.polname LIKE 'collaboration\_invitation\_la\_%\_la\_invitada'
     AND p.polcmd NOT IN ('r', 'w');
  IF n <> 0 THEN
    RAISE EXCEPTION '0089: la organización invitada tiene % política(s) que no son de lectura ni de respuesta', n;
  END IF;

  -- `challenge`: la política de la invitada es de LECTURA y nada más.
  SELECT count(*) INTO n
    FROM pg_policy p
   WHERE p.polrelid = 'public.challenge'::regclass
     AND p.polname = 'challenge_lo_lee_la_organizacion_invitada'
     AND p.polcmd = 'r'
     AND p.polpermissive
     AND p.polwithcheck IS NULL;
  IF n <> 1 THEN
    RAISE EXCEPTION '0089: challenge_lo_lee_la_organizacion_invitada no quedó como una política FOR SELECT';
  END IF;

  -- Los dos disparadores: por fila, ANTES, encendidos, con su función, y los
  -- dos al INSERTAR y al ACTUALIZAR. El de la respuesta corre al insertar desde
  -- P8: una invitación que nace respondida también queda atribuida.
  --   tgtype: 1 = por fila · 2 = BEFORE · 4 = INSERT · 16 = UPDATE.
  SELECT count(*) INTO n
    FROM pg_trigger g
    JOIN pg_proc p ON p.oid = g.tgfoid
   WHERE g.tgrelid = 'public.collaboration_invitation'::regclass
     AND NOT g.tgisinternal
     AND g.tgenabled = 'O'
     AND g.tgattr::text = ''
     AND (g.tgtype & 1) = 1 AND (g.tgtype & 2) = 2 AND (g.tgtype & 4) = 4 AND (g.tgtype & 16) = 16
     AND (   (g.tgname = 'collaboration_invitation_sella_a_quien_se_invita'
              AND p.proname = 'collaboration_invitation_sella_a_quien_se_invita')
          OR (g.tgname = 'collaboration_invitation_la_invitada_solo_responde'
              AND p.proname = 'collaboration_invitation_la_invitada_solo_responde'));
  IF n <> 2 THEN
    RAISE EXCEPTION '0089: los dos disparadores de collaboration_invitation no quedaron instalados y encendidos, al insertar y al actualizar; hay %', n;
  END IF;

  -- Las funciones son de invocador y con la ruta de búsqueda fijada.
  SELECT count(*) INTO n
    FROM pg_proc p
   WHERE p.pronamespace = 'public'::regnamespace
     AND p.proname IN ('vt_invitacion_vigente', 'vt_organizacion_invitada',
                       'vt_desafios_con_invitacion_vigente',
                       'collaboration_invitation_sella_a_quien_se_invita',
                       'collaboration_invitation_la_invitada_solo_responde')
     AND NOT p.prosecdef
     AND p.proconfig @> ARRAY['search_path=pg_catalog, public, pg_temp'];
  IF n <> 5 THEN
    RAISE EXCEPTION '0089: las cinco funciones deberían ser de invocador y con search_path fijo; lo cumplen %', n;
  END IF;

  -- Corren con el rol de quien consulta: ese rol tiene que poder ejecutarlas y
  -- leer lo que los disparadores consultan. Se comprueba el privilegio, no la
  -- ausencia de error (LEARN-061).
  IF NOT (has_function_privilege('vt_app_runtime', 'public.vt_invitacion_vigente(text, timestamptz)', 'EXECUTE')
      AND has_function_privilege('vt_app_runtime', 'public.vt_organizacion_invitada()', 'EXECUTE')
      AND has_function_privilege('vt_app_runtime', 'public.vt_desafios_con_invitacion_vigente()', 'EXECUTE')) THEN
    RAISE EXCEPTION '0089: vt_app_runtime no puede ejecutar las funciones de alcance de la invitación';
  END IF;
  -- P8. El disparador de la respuesta pregunta quién es la persona de la sesión
  -- con el rol de quien escribe: sin este privilegio nadie podría responder.
  IF NOT has_function_privilege('vt_app_runtime', 'public.vt_current_identity()', 'EXECUTE') THEN
    RAISE EXCEPTION '0089: vt_app_runtime no puede ejecutar vt_current_identity(), que el disparador de la respuesta usa para saber qué persona la registra';
  END IF;
  IF NOT (has_table_privilege('vt_app_runtime', 'public.match_candidate', 'SELECT')
      AND has_table_privilege('vt_app_runtime', 'public.capability', 'SELECT')
      AND has_table_privilege('vt_app_runtime', 'public.challenge', 'SELECT')
      AND has_table_privilege('vt_app_runtime', 'public.collaboration_invitation', 'SELECT')
      AND has_table_privilege('vt_app_runtime', 'public.collaboration_invitation', 'UPDATE')) THEN
    RAISE EXCEPTION '0089: vt_app_runtime no puede leer match_candidate, capability o challenge, o no puede leer y responder collaboration_invitation';
  END IF;
END
$postcondicion$;

COMMIT;
