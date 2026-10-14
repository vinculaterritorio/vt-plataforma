-- =============================================================================
-- 0098 — SÓLO RESPONDE LA INVITADA, también en la base: quien invita a OTRA
--        organización no registra su respuesta, ni al responder ni al insertar
--        la invitación ya respondida (#357; interina I-19; hallazgo A del CONTRA
--        del 14-10-2026 sobre la 0096).
--
-- Requisitos: VT-M04-RF-007 (aceptación, rechazo o expiración), VT-SEC-AUD-001
-- (trazabilidad: actor de cada hecho). No añade ninguna columna.
--
-- ─── EL HALLAZGO ────────────────────────────────────────────────────────────
-- La interina I-19 (`gobernanza/DECISIONES_INTERINAS_2026-10-07.md`) retiró del
-- API la ruta con que la organización que invita registraba «aceptó» o
-- «rechazó» en nombre de la invitada (403 desde `responderInvitacion`). La
-- 0096 dejó la base como estaba en eso: el lado `quien_invita` se aceptaba con
-- sólo que el inquilino fuera la dueña de la fila. Medido por el CONTRA el
-- 14-10-2026 sobre la 0096 aplicada, como `vt_app_runtime`
-- (`F:/Code/qa-357/ataque-a1b.out`, `ataques-h2.out`):
--   · A1b: Agrícola mueve el envío de su invitación a UBB una hora atrás y la
--     deja «aceptada» como `quien_invita`: UPDATE 1, UPDATE 1, «aceptada»;
--   · A2: Agrícola alarga el plazo de una invitación VENCIDA en una sentencia y
--     la responde en otra: UPDATE 1, UPDATE 1.
-- Y, medido al escribir esta migración, una tercera vía al mismo sitio: Agrícola
-- INSERTA una invitación a UBB que nace «aceptada» como `quien_invita`. Una
-- aceptada es vigente (decisión interina A de la 0089): con cualquiera de las
-- tres, UBB pasa a leer un desafío al que nunca dijo que sí.
--
-- ─── QUÉ CAMBIA ─────────────────────────────────────────────────────────────
-- UNA función: `collaboration_invitation_la_invitada_solo_responde()`, la del
-- disparador de la 0089 tal como la dejó la 0096, con UNA regla más en los dos
-- tramos que valen para las dos partes:
--   · al pasar de `enviada` a una respuesta: el lado `quien_invita` sólo vale
--     en una invitación que la organización se hizo A SÍ MISMA
--     (`OLD.invited_organization_id = OLD.organization_id`). Ahí quien invita es
--     la invitada y no responde por nadie;
--   · en una invitación que nace respondida: lo mismo. Pero al INSERTAR este
--     disparador corre ANTES que el del sello (orden alfabético, 0089), así que
--     `NEW.invited_organization_id` todavía es lo que mande la sentencia, y
--     fiarse de ella es dejar que quien inserta diga «me invito a mí». La
--     organización invitada se lee aquí del candidato y de su capacidad, como
--     la lee el sello y con el mismo rol; si no se puede leer, se rechaza.
-- La regla va DESPUÉS de las demás de cada tramo (lado, persona, hora, plazo):
-- un ataque que ya rechazaba una de ellas sigue rechazado por la misma, y lo
-- que esta regla añade es sólo lo que antes entraba bien formado.
-- Restricción nueva, con su nombre: `collaboration_invitation_solo_responde_la_invitada`.
--
-- El resto de la función es, sentencia por sentencia, el de la 0096. Cambia
-- además el comentario de la tabla, que describía el límite N-1 («la dueña
-- reabre una respondida y la responde otra vez») y ya no es así.
--
-- ─── QUÉ NO CAMBIA, Y SON LÍMITES DECLARADOS ────────────────────────────────
-- · La dueña sigue pudiendo, por SQL, sacar una respondida de `aceptada` o
--   `rechazada` hacia `enviada` o `expirada` (C-7, retirar: sin decidir en
--   #357), y alargar o acortar el plazo de una enviada. Lo que ya no puede es
--   RESPONDERLA después: la respuesta sólo la da la invitada.
-- · Las respuestas que quien invita registró antes de I-19 siguen en la base
--   con su lado (`quien_invita`): esta migración no lee ni toca filas.
--
-- ─── EL API, Y EL ORDEN ─────────────────────────────────────────────────────
-- El API de #357 (`responderInvitacion`) ya responde 403 a quien invita a otra
-- organización ANTES de escribir, y sólo escribe `quien_invita` en una
-- invitación a sí misma, que esta regla admite. Un API anterior a #357 que
-- anote respuestas recibiría de la base 23514 con esta restricción —un 500,
-- porque no la traduce—: migración y API de #357 van juntos, en ese orden.
--
-- ─── LEARN-061 / #339 ───────────────────────────────────────────────────────
-- Esta migración NO lee ni toca filas: redefine una función, cambia un
-- comentario y comprueba el catálogo. Por eso no lleva `SET LOCAL row_security
-- = off` ni abre ventana sin FORCE. La lectura del candidato y la capacidad va
-- DENTRO de la función, que es de invocador: se hace con el rol y la RLS de
-- quien escribe, cada vez.
--
-- ─── QUÉ BLOQUEA ────────────────────────────────────────────────────────────
-- Ninguna tabla. `CREATE OR REPLACE FUNCTION` no bloquea `collaboration_invitation`;
-- `COMMENT ON TABLE` toma un bloqueo breve, acotado como en la 0091 a la mitad
-- de `deadlock_timeout`.
--
-- ─── CÓMO SE REVIERTE (como dueño de la función y de la tabla) ──────────────
-- Volviendo a crear la función de la 0096 —el bloque `CREATE OR REPLACE
-- FUNCTION collaboration_invitation_la_invitada_solo_responde()` de
-- `0096_la_respuesta_llega_en_plazo_y_despues_del_envio.sql`, tal cual— y el
-- `COMMENT ON TABLE` de la 0089. No pierde datos.
--
-- Idempotente: `CREATE OR REPLACE` y `COMMENT`.
-- =============================================================================

BEGIN;

DO $espera$
DECLARE
  detector_ms bigint;
BEGIN
  detector_ms := (extract(epoch FROM current_setting('deadlock_timeout')::interval) * 1000)::bigint;
  PERFORM set_config('lock_timeout', least(1000, greatest(100, detector_ms / 2))::text || 'ms', true);
END
$espera$;

-- ---------------------------------------------------------------------------
-- 0. Qué tiene que haber, y quién migra. La función tiene que ser la de la 0096
--    (el plazo para las dos partes), y la cambia su dueño.
-- ---------------------------------------------------------------------------
DO $requisitos$
DECLARE
  f      oid := to_regprocedure('public.collaboration_invitation_la_invitada_solo_responde()');
  plazo  constant text := 'IF NOT (OLD.expires_at > now()) OR NOT (NEW.expires_at > now()) THEN';
  fuente text;
  dueno  oid;
BEGIN
  IF f IS NULL THEN
    RAISE EXCEPTION '0098: no existe collaboration_invitation_la_invitada_solo_responde(): esta migración redefine la función de la 0089, la 0094 y la 0096, que tienen que estar aplicadas';
  END IF;
  SELECT p.prosrc INTO fuente FROM pg_proc p WHERE p.oid = f;
  IF strpos(fuente, plazo) = 0 THEN
    RAISE EXCEPTION '0098: la función collaboration_invitation_la_invitada_solo_responde() no es la de la 0096 (no exige el plazo a las dos partes): aplica antes la 0096';
  END IF;
  IF to_regclass('public.match_candidate') IS NULL OR to_regclass('public.capability') IS NULL THEN
    RAISE EXCEPTION '0098: faltan match_candidate o capability, de las que la regla lee a quién se invita';
  END IF;
  FOREACH dueno IN ARRAY ARRAY[
      (SELECT p.proowner FROM pg_proc p WHERE p.oid = f),
      (SELECT c.relowner FROM pg_class c WHERE c.oid = 'public.collaboration_invitation'::regclass)] LOOP
    IF NOT (pg_has_role(current_user, dueno, 'USAGE')
            OR (SELECT r.rolsuper FROM pg_roles r WHERE r.rolname = current_user)) THEN
      RAISE EXCEPTION '0098: la tabla collaboration_invitation o su función de respuesta es de % y quien migra es %: esta migración la aplica su dueño',
        pg_get_userbyid(dueno), current_user;
    END IF;
  END LOOP;
END
$requisitos$;

-- ---------------------------------------------------------------------------
-- 1. La función del disparador de la respuesta: la de la 0096, con I-19.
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
  -- I-19 (0098). A quién se invita, leído del candidato al insertar.
  invitada  uuid;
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
      -- Q-5. Y nace con la hora de ESTA transacción: si no, bastaría insertarla
      -- ya respondida para fechar la respuesta cuando se quisiera.
      IF NEW.responded_at IS DISTINCT FROM now() THEN
        RAISE EXCEPTION
          'La respuesta a una invitación lleva la hora en que se da.'
          USING ERRCODE = 'check_violation',
                CONSTRAINT = 'collaboration_invitation_respuesta_con_su_hora',
                TABLE = 'collaboration_invitation';
      END IF;
      -- I-19 (0096, #357). Y EN PLAZO: si no, bastaría insertarla ya aceptada
      -- con el plazo vencido para que la invitada leyera el desafío de una
      -- invitación que dejó vencer.
      IF NOT (NEW.expires_at > now()) THEN
        RAISE EXCEPTION
          'Esa invitación venció: ya no se puede responder.'
          USING ERRCODE = 'check_violation',
                CONSTRAINT = 'collaboration_invitation_no_se_responde_vencida',
                TABLE = 'collaboration_invitation';
      END IF;
      -- I-19 (0098, #357). Y SÓLO SI SE INVITA A SÍ MISMA: una invitación a otra
      -- organización la responde ella. A quién se invita NO se toma de la
      -- sentencia —este disparador corre antes que el del sello, y la columna
      -- todavía es lo que quien inserta quiera decir—: se lee del candidato y de
      -- su capacidad, como lo leerá el sello, con el rol de quien escribe. Si no
      -- se puede leer, no se sabe a quién se invita, y se rechaza.
      SELECT c.organization_id INTO invitada
        FROM public.match_candidate mc
        JOIN public.capability c ON c.id = mc.capability_id
       WHERE mc.id = NEW.candidate_id;
      IF invitada IS NULL OR invitada IS DISTINCT FROM NEW.organization_id THEN
        RAISE EXCEPTION
          'Una invitación a otra organización la responde la organización invitada: quien invita '
          'no registra su respuesta.'
          USING ERRCODE = 'check_violation',
                CONSTRAINT = 'collaboration_invitation_solo_responde_la_invitada',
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
    -- Q-5 (CONTRA, 13-10-2026). LA HORA ES LA DE ESTA TRANSACCIÓN, PARA LAS DOS
    -- PARTES, no la que diga la sentencia. Hasta ese día sólo se le exigía a la
    -- invitada: por SQL, la organización que invita anotaba una respuesta
    -- fechada treinta días atrás —antes de haberla enviado— o en el futuro
    -- (medido: «aceptado» las dos). La hora es parte de la respuesta, y es además
    -- con lo que la bitácora se casa con la fila.
    IF NEW.responded_at IS DISTINCT FROM now() THEN
      RAISE EXCEPTION
        'La respuesta a una invitación lleva la hora en que se da.'
        USING ERRCODE = 'check_violation',
              CONSTRAINT = 'collaboration_invitation_respuesta_con_su_hora',
              TABLE = 'collaboration_invitation';
    END IF;
    -- I-19 (0096, #357). Y EN PLAZO, TAMBIÉN PARA QUIEN INVITA. Hasta la 0096
    -- sólo se le exigía a la invitada (más abajo): por SQL, la organización que
    -- invita anotaba «aceptada» una invitación vencida, y con eso la invitada
    -- pasaba a leer el desafío (INV-21f, que lo fijaba como límite). El plazo
    -- que tenía y el que queda escrito: ni se responde una vencida alargándola
    -- en la misma sentencia, ni queda respondida fuera de un plazo acortado.
    IF NOT (OLD.expires_at > now()) OR NOT (NEW.expires_at > now()) THEN
      RAISE EXCEPTION
        'Esa invitación venció: ya no se puede responder.'
        USING ERRCODE = 'check_violation',
              CONSTRAINT = 'collaboration_invitation_no_se_responde_vencida',
              TABLE = 'collaboration_invitation';
    END IF;
    -- I-19 (0098, #357). Y EL LADO DE QUIEN INVITA SÓLO EN UNA INVITACIÓN A SÍ
    -- MISMA. Hasta la 0098 bastaba con ser la dueña de la fila: por SQL,
    -- Agrícola dejaba «aceptada» la invitación que había enviado a UBB, y UBB
    -- pasaba a leer el desafío (A1b del CONTRA del 14-10-2026); o alargaba en
    -- una sentencia el plazo de una vencida y la respondía en otra (A2). Aquí
    -- `OLD.invited_organization_id` sí es de fiar: lo selló el motor al insertar
    -- y no se cambia.
    IF NEW.responded_side = 'quien_invita'
       AND OLD.invited_organization_id IS DISTINCT FROM OLD.organization_id THEN
      RAISE EXCEPTION
        'Una invitación a otra organización la responde la organización invitada: quien invita '
        'no registra su respuesta.'
        USING ERRCODE = 'check_violation',
              CONSTRAINT = 'collaboration_invitation_solo_responde_la_invitada',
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

  -- (La hora y el plazo de la respuesta ya se comprobaron arriba, para las dos
  -- partes: Q-5 en la 0094, I-19 en la 0096.)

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
  'Disparador de collaboration_invitation (0089; la hora para las dos partes, 0094; el plazo para las '
  'dos partes, 0096; sólo responde la invitada, 0098). PARA TODA ESCRITURA, la haga quien la haga: '
  '(C-2 de #343) una invitación sólo queda aceptada o rechazada si estaba enviada, y a una respuesta ya '
  'dada no se le cambia el estado por la otra respuesta, ni la hora, ni la nota, ni quién la dio; (P8 '
  'del concilio del 13-10-2026) la respuesta que se da dice de qué lado viene —el de quien la escribe: '
  'invitada o quien_invita— y qué persona la registra —la de la sesión—; (Q-5, 0094) lleva la hora de '
  'la transacción en que se da; (I-19, 0096) se da en plazo: el que tenía la invitación y el que queda '
  'escrito siguen en el futuro; y (I-19, 0098) el lado quien_invita sólo vale en una invitación que la '
  'organización se hizo a sí misma: una invitación a otra la responde la invitada. Las cinco cosas '
  'también en una invitación que nace respondida, donde a quién se invita se lee del candidato y no de '
  'la sentencia. ADEMÁS (DECISIÓN INTERINA E), cuando quien escribe no es la organización que invita, '
  'sólo puede ser la invitada, y sólo pasa una invitación enviada a aceptada o rechazada, sobre un '
  'desafío publicado, y sin tocar ninguna otra columna. LÍMITE CONOCIDO, sólo por SQL y sólo para la '
  'organización dueña: puede devolver una respondida a enviada o pasarla a expirada, y mover el plazo '
  'de una enviada (decisiones pendientes de #357: C-7, reinvitar y retirar), pero ya no responderla.';

COMMENT ON TABLE collaboration_invitation IS
  'Invitación de colaboración (VT-M04-RF-006/007). RLS forzada: es de la organización que invita '
  '(0014). Desde la 0089, y sólo si el API declara vt.alcance = invitacion, la organización invitada '
  '(invited_organization_id, sellada por el motor) LEE la suya mientras está vigente y la RESPONDE '
  'mientras está enviada y en plazo (DECISIÓN INTERINA I-10, #343); el disparador '
  'collaboration_invitation_la_invitada_solo_responde impide que toque nada más. Toda respuesta '
  'lleva de qué lado vino (responded_side: invitada o quien_invita) y qué persona la registró '
  '(responded_by), comprobados contra quien escribe; desde la 0098 (I-19, #357) el lado quien_invita '
  'sólo vale en una invitación que la organización se hizo a sí misma. Una respuesta llega en plazo '
  'y después del envío (0096). A una respuesta ya dada no se le cambia el estado por la otra '
  'respuesta, ni la hora, ni la nota, ni quién la dio, la escriba quien la escriba. LÍMITE CONOCIDO: '
  'la organización dueña SÍ puede devolver una respondida a enviada o pasarla a expirada, y mover el '
  'plazo de una enviada; desde la 0098 ya no puede responderla después. Si una invitación aceptada se '
  'puede retirar es decisión pendiente (C-7, #357). El desafío de una invitación es siempre de la '
  'organización que invita (clave compuesta contra challenge).';

-- ---------------------------------------------------------------------------
-- 2. Postcondición. Aborta —y deshace todo— si la función no quedó como se
--    describe arriba. Lee el catálogo: esta migración no toca filas.
-- ---------------------------------------------------------------------------
DO $postcondicion$
DECLARE
  f        oid := to_regprocedure('public.collaboration_invitation_la_invitada_solo_responde()');
  fuente   text;
  hora     constant text := 'IF NEW.responded_at IS DISTINCT FROM now() THEN';
  plazo    constant text := 'CONSTRAINT = ''collaboration_invitation_no_se_responde_vencida''';
  i19      constant text := 'CONSTRAINT = ''collaboration_invitation_solo_responde_la_invitada''';
  al_nacer constant text := 'IF invitada IS NULL OR invitada IS DISTINCT FROM NEW.organization_id THEN';
  al_resp  constant text := 'AND OLD.invited_organization_id IS DISTINCT FROM OLD.organization_id THEN';
  lectura  constant text := 'JOIN public.capability c ON c.id = mc.capability_id';
  p_plazo_nacer int;
  p_plazo_resp  int;
  p_nacer       int;
  p_resp        int;
  la_duena      int;
  n             int;
BEGIN
  IF f IS NULL THEN
    RAISE EXCEPTION '0098: la función collaboration_invitation_la_invitada_solo_responde() no existe tras redefinirla';
  END IF;
  SELECT p.prosrc INTO fuente FROM pg_proc p WHERE p.oid = f;

  -- Lo de la 0094 y la 0096 sigue: la hora y el plazo, dos veces cada uno.
  IF (length(fuente) - length(replace(fuente, hora, ''))) / length(hora) <> 2
     OR (length(fuente) - length(replace(fuente, plazo, ''))) / length(plazo) <> 2 THEN
    RAISE EXCEPTION '0098: la función perdió la comprobación de la hora (0094) o del plazo (0096)';
  END IF;
  -- I-19: dos veces y sólo dos, al nacer respondida (leyendo el candidato) y al
  -- responder (con el sello de la fila vieja).
  IF (length(fuente) - length(replace(fuente, i19, ''))) / length(i19) <> 2
     OR strpos(fuente, al_nacer) = 0 OR strpos(fuente, al_resp) = 0 OR strpos(fuente, lectura) = 0 THEN
    RAISE EXCEPTION '0098: la función debería exigir I-19 en dos sitios (al nacer respondida, leyendo el candidato y su capacidad, y al responder)';
  END IF;
  -- Cada una DESPUÉS del plazo de su tramo (para que los ataques que ya
  -- rechazaba otra regla sigan rechazados por la misma) y ANTES de la salida
  -- temprana de la dueña (si fuera después, a quien invita no le alcanzaría).
  p_plazo_nacer := strpos(fuente, 'IF NOT (NEW.expires_at > now()) THEN');
  p_plazo_resp  := strpos(fuente, 'IF NOT (OLD.expires_at > now()) OR NOT (NEW.expires_at > now()) THEN');
  p_nacer       := strpos(fuente, al_nacer);
  p_resp        := strpos(fuente, al_resp);
  la_duena      := strpos(fuente, 'IF inquilino IS NULL OR OLD.organization_id = inquilino THEN');
  IF la_duena = 0 OR p_plazo_nacer = 0 OR p_plazo_resp = 0
     OR NOT (p_plazo_nacer < p_nacer AND p_nacer < p_plazo_resp AND p_plazo_resp < p_resp AND p_resp < la_duena) THEN
    RAISE EXCEPTION '0098: I-19 no quedó en su sitio (plazo al nacer %, I-19 al nacer %, plazo al responder %, I-19 al responder %, salida de la dueña %)',
      p_plazo_nacer, p_nacer, p_plazo_resp, p_resp, la_duena;
  END IF;
  -- Y lo demás de la 0089 sigue dentro.
  IF strpos(fuente, 'collaboration_invitation_lado_de_quien_responde') = 0
     OR strpos(fuente, 'collaboration_invitation_responde_la_persona_de_la_sesion') = 0
     OR strpos(fuente, 'collaboration_invitation_solo_se_responde_la_pendiente') = 0
     OR strpos(fuente, 'collaboration_invitation_responde_quien_fue_invitada') = 0
     OR strpos(fuente, 'collaboration_invitation_la_invitada_no_la_modifica') = 0
     OR strpos(fuente, 'collaboration_invitation_desafio_abierto') = 0 THEN
    RAISE EXCEPTION '0098: la función redefinida perdió alguna de las reglas de la 0089';
  END IF;

  -- De invocador (la lectura del candidato pasa por la RLS de quien escribe) y
  -- con la ruta de búsqueda fijada.
  SELECT count(*) INTO n
    FROM pg_proc p
   WHERE p.oid = f
     AND NOT p.prosecdef
     AND p.prorettype = 'trigger'::regtype
     AND p.proconfig @> ARRAY['search_path=pg_catalog, public, pg_temp'];
  IF n <> 1 THEN
    RAISE EXCEPTION '0098: la función debería ser de invocador, devolver trigger y llevar su search_path';
  END IF;

  -- El disparador sigue encendido, por fila, ANTES, al insertar y al actualizar,
  -- y ejecuta ESTA función. tgtype: 1 = por fila · 2 = BEFORE · 4 = INSERT · 16 = UPDATE.
  SELECT count(*) INTO n
    FROM pg_trigger g
   WHERE g.tgrelid = 'public.collaboration_invitation'::regclass
     AND g.tgname = 'collaboration_invitation_la_invitada_solo_responde'
     AND NOT g.tgisinternal
     AND g.tgenabled = 'O'
     AND g.tgfoid = f
     AND (g.tgtype & 1) = 1 AND (g.tgtype & 2) = 2 AND (g.tgtype & 4) = 4 AND (g.tgtype & 16) = 16;
  IF n <> 1 THEN
    RAISE EXCEPTION '0098: el disparador collaboration_invitation_la_invitada_solo_responde no está encendido sobre collaboration_invitation al insertar y al actualizar, o no ejecuta esta función';
  END IF;

  -- Quien escribe tiene que poder leer lo que la regla lee al insertar.
  IF NOT (has_table_privilege('vt_app_runtime', 'public.match_candidate', 'SELECT')
      AND has_table_privilege('vt_app_runtime', 'public.capability', 'SELECT')) THEN
    RAISE EXCEPTION '0098: vt_app_runtime no puede leer match_candidate o capability, que la regla lee al insertar';
  END IF;
END
$postcondicion$;

COMMIT;
