-- =============================================================================
-- 0096 — una respuesta a una invitación llega EN PLAZO y DESPUÉS DEL ENVÍO, la
--        dé quien la dé (#357; decisión interina I-19, concilio del 14-10-2026).
--
-- Requisitos: VT-M04-RF-007 (aceptación, rechazo o expiración), VT-IAM-RF-009
-- (invitaciones y accesos temporales expiran o se revocan), VT-SEC-AUD-001
-- (trazabilidad: actor y FECHA de cada hecho). No añade ninguna columna.
--
-- ─── DE DÓNDE VIENE ─────────────────────────────────────────────────────────
-- `gobernanza/gates/CONCILIO_2026-10-14_ACTA.md`, sección #357, 5 de 5: «Se
-- añade en la base el CHECK `responded_at >= sent_at` y la guarda de plazo en
-- el disparador (hoy, por SQL, se puede dar por aceptada una invitación
-- vencida, `0094:51`)». La decisión es INTERINA y la ratifica o la cambia el
-- dueño: I-19 en `gobernanza/DECISIONES_INTERINAS_2026-10-07.md`.
--
-- ─── LOS DOS HUECOS ─────────────────────────────────────────────────────────
-- 1. EL PLAZO. La 0089 y la 0094 le exigían el plazo SÓLO a la organización
--    invitada. A la que invita, dueña de la fila, el disparador la dejaba pasar:
--    por SQL anotaba «aceptada» una invitación `enviada` cuyo plazo ya había
--    vencido, y como una aceptada es vigente (decisión interina A de la 0089),
--    la invitada pasaba a leer el desafío de una invitación que dejó vencer.
--    Lo fijaba como límite declarado el caso INV-21f de
--    `db/tests/m04-la-invitada-lee-y-responde.sql` (la 0094 lo dice en su
--    cabecera, «QUÉ NO CAMBIA»). Lo mismo valía para una invitación que NACE
--    respondida: se insertaba aceptada con el plazo ya pasado.
-- 2. LA FECHA. Ningún CHECK decía que una respuesta llega después del envío.
--    La 0094 ata `responded_at` al `now()` de la transacción, pero `sent_at`
--    lo escribe quien inserta, y por SQL se le puede poner una fecha futura:
--    la fila quedaba respondida antes de enviada.
--
-- ─── QUÉ CAMBIA ─────────────────────────────────────────────────────────────
-- (a) UN CHECK nuevo, `collaboration_invitation_respondida_despues_de_enviada`:
--     `responded_at >= sent_at`. Con `>=` y no `>`: una invitación que nace
--     respondida lleva las dos horas iguales (`sent_at` por defecto es `now()`,
--     y la 0094 exige `responded_at = now()`). Mientras no hay respuesta
--     `responded_at` es nulo y el CHECK no dice nada.
-- (b) UNA FUNCIÓN: `collaboration_invitation_la_invitada_solo_responde()`, la
--     del disparador de la 0089 tal como la dejó la 0094, con una regla más en
--     los dos tramos que valen para las dos partes:
--       · al pasar de `enviada` a una respuesta, la haga quien la haga: el
--         plazo que tenía (`OLD.expires_at`) y el que queda escrito
--         (`NEW.expires_at`) siguen en el futuro. Los dos: con sólo el viejo,
--         quien invita acortaría el plazo y respondería en la misma sentencia
--         dejando la fila «respondida fuera de plazo»; con sólo el nuevo, lo
--         alargaría y respondería una vencida;
--       · en una invitación que nace respondida: su plazo está en el futuro.
--     La comprobación ya existía más abajo, sólo en el tramo de la invitada
--     (`collaboration_invitation_no_se_responde_vencida`); sube al tramo de las
--     dos partes, con el mismo nombre y la misma frase, y allí abajo se retira.
--     Para la invitada no cambia nada que se pueda observar: llegar a aquella
--     comprobación ya exigía estar pasando de `enviada` a una respuesta, que es
--     exactamente el tramo de arriba, y el orden de los rechazos es el mismo
--     (lado, persona, hora y plazo, antes de lo demás).
--     El resto de la función es, sentencia por sentencia, el de la 0094.
--
-- ─── QUÉ NO CAMBIA, Y SON LÍMITES DECLARADOS ────────────────────────────────
-- · La base SIGUE dejando que la organización que invita registre por SQL una
--   respuesta (`responded_side = 'quien_invita'`), ahora en plazo. Lo que I-19
--   retira es la RUTA del API que lo hacía en nombre de la invitada: desde
--   #357 responde 403 (`match.service.ts`, `responderInvitacion`). Prohibirlo
--   también aquí es una opción, no lo que pidió el concilio; con #351 quien
--   invite puede dejar de ser la dueña del desafío, y `responded_side` tiene
--   dos valores para lo que serían tres partes. Se decide allí.
-- · El plazo de una invitación `enviada` NO está sellado: la dueña puede, por
--   SQL, alargarlo en una sentencia y responderla en otra. Es de la familia de
--   C-7 (la dueña devuelve una respondida a `enviada` y la responde otra vez),
--   que sigue abierta en #357 junto con reinvitar y retirar. Ninguna ruta del
--   API cambia el plazo.
-- · Tampoco hay un CHECK `responded_at <= expires_at`: sobre una respondida, la
--   dueña puede mover después el plazo hacia atrás (el disparador sella la
--   respuesta, no el plazo). Ninguna ruta del API lo hace.
--
-- ─── POR QUÉ UNA MIGRACIÓN NUEVA ────────────────────────────────────────────
-- La 0094 está integrada y aplicada en producción (sello ffebe117, L-218): no
-- se edita (LEARN-039). Una función se cambia con `CREATE OR REPLACE`.
--
-- ─── EL API, Y EL ORDEN ─────────────────────────────────────────────────────
-- Las dos escrituras de `responderInvitacion` ya cumplen las dos reglas: las
-- dos escriben `responded_at = now()` y exigen el plazo en la misma sentencia
-- (quien invita en su `WHERE`; la invitada, por su política). Esta migración
-- no abre ventana entre la base y el API, en ningún orden: un API anterior a
-- #357 sigue funcionando sobre ella, y el API de #357 sobre una base sin ella.
--
-- ─── LEARN-061 / #339 ───────────────────────────────────────────────────────
-- Esta migración SÍ lee filas: antes de validar el CHECK cuenta, con sus
-- identificadores, las invitaciones que lo incumplirían, y aborta si hay
-- alguna. Lleva `SET LOCAL row_security = off` —bajo RLS forzada el migrador
-- vería cero filas y el recuento diría cero en falso— y abre una ventana sin
-- FORCE sobre `collaboration_invitation` mientras cuenta y valida. La ventana
-- no la ve nadie más: `ALTER TABLE` toma un bloqueo exclusivo que dura hasta el
-- COMMIT, y un ROLLBACK la deshace. `convalidated` no se usa como evidencia: la
-- evidencia es el recuento.
--
-- ─── QUÉ BLOQUEA ────────────────────────────────────────────────────────────
-- `collaboration_invitation`, en exclusiva, durante el recuento y la
-- validación: milisegundos con las filas de hoy. La espera para tomarlo está
-- acotada a la mitad de `deadlock_timeout` (la regla de la 0091): si hay una
-- transacción larga sobre la tabla, la migración se rinde antes de que el
-- detector de interbloqueos elija víctima, no aplica nada y se repite.
-- `CREATE OR REPLACE FUNCTION` no bloquea la tabla.
--
-- ─── CÓMO SE REVIERTE (como dueño de la tabla y de la función) ──────────────
-- (a) El CHECK: `ALTER TABLE collaboration_invitation DROP CONSTRAINT IF EXISTS
--     collaboration_invitation_respondida_despues_de_enviada;`
-- (b) La guarda de plazo: volver a crear la función de la 0094 —el bloque
--     `CREATE OR REPLACE FUNCTION collaboration_invitation_la_invitada_solo_responde()`
--     de `0094_la_respuesta_se_fecha_al_responder.sql`, tal cual—.
-- Ninguna de las dos pierde datos. Son independientes: se puede deshacer una
-- sin la otra.
--
-- Idempotente: `DROP CONSTRAINT IF EXISTS` antes del alta y `CREATE OR REPLACE`.
-- =============================================================================

BEGIN;

-- Cuánto espera el bloqueo exclusivo antes de rendirse: la MITAD de
-- `deadlock_timeout`, entre 100 ms y 1 s, como la 0091.
DO $espera$
DECLARE
  detector_ms bigint;
BEGIN
  detector_ms := (extract(epoch FROM current_setting('deadlock_timeout')::interval) * 1000)::bigint;
  PERFORM set_config('lock_timeout', least(1000, greatest(100, detector_ms / 2))::text || 'ms', true);
END
$espera$;
-- El cable trampa de LEARN-061: una lectura que la RLS filtraría da error en
-- vez de cero filas.
SET LOCAL row_security = off;

-- ---------------------------------------------------------------------------
-- 0. Qué tiene que haber, y quién migra. La función es la de la 0089 tal como
--    la dejó la 0094; y la tabla y la función las cambia su dueño (o un
--    superusuario).
-- ---------------------------------------------------------------------------
DO $requisitos$
DECLARE
  f     oid := to_regprocedure('public.collaboration_invitation_la_invitada_solo_responde()');
  hora  constant text := 'IF NEW.responded_at IS DISTINCT FROM now() THEN';
  fuente text;
  dueno oid;
  n     int;
BEGIN
  IF f IS NULL THEN
    RAISE EXCEPTION '0096: no existe collaboration_invitation_la_invitada_solo_responde(): esta migración redefine la función de la 0089 y la 0094, que tienen que estar aplicadas';
  END IF;
  SELECT p.prosrc INTO fuente FROM pg_proc p WHERE p.oid = f;
  IF (length(fuente) - length(replace(fuente, hora, ''))) / length(hora) <> 2 THEN
    RAISE EXCEPTION '0096: la función collaboration_invitation_la_invitada_solo_responde() no es la de la 0094 (no comprueba la hora de la respuesta en dos sitios): aplica antes la 0094';
  END IF;
  SELECT count(*) INTO n
    FROM pg_attribute a
   WHERE a.attrelid = 'public.collaboration_invitation'::regclass
     AND a.attname IN ('sent_at', 'expires_at', 'responded_at', 'responded_side', 'responded_by', 'invited_organization_id')
     AND NOT a.attisdropped;
  IF n <> 6 THEN
    RAISE EXCEPTION '0096: collaboration_invitation no tiene las columnas de la 0014 y la 0089 (sent_at, expires_at, responded_at, responded_side, responded_by, invited_organization_id)';
  END IF;
  FOREACH dueno IN ARRAY ARRAY[
      (SELECT p.proowner FROM pg_proc p WHERE p.oid = f),
      (SELECT c.relowner FROM pg_class c WHERE c.oid = 'public.collaboration_invitation'::regclass)] LOOP
    IF NOT (pg_has_role(current_user, dueno, 'USAGE')
            OR (SELECT r.rolsuper FROM pg_roles r WHERE r.rolname = current_user)) THEN
      RAISE EXCEPTION '0096: la tabla collaboration_invitation o su función de respuesta es de % y quien migra es %: esta migración la aplica su dueño',
        pg_get_userbyid(dueno), current_user;
    END IF;
  END LOOP;
END
$requisitos$;

-- ---------------------------------------------------------------------------
-- 1. El CHECK, contado antes de validarlo. Ventana sin FORCE: con la tabla
--    forzada el migrador vería cero filas (LEARN-061).
-- ---------------------------------------------------------------------------
ALTER TABLE collaboration_invitation NO FORCE ROW LEVEL SECURITY;

ALTER TABLE collaboration_invitation
  DROP CONSTRAINT IF EXISTS collaboration_invitation_respondida_despues_de_enviada;
-- NOT VALID: entra sin recorrer la tabla, y desde aquí vale para toda fila que
-- se escriba. Las que ya estaban se cuentan abajo, y sólo entonces se valida.
ALTER TABLE collaboration_invitation
  ADD CONSTRAINT collaboration_invitation_respondida_despues_de_enviada
  CHECK (responded_at >= sent_at) NOT VALID;

COMMENT ON CONSTRAINT collaboration_invitation_respondida_despues_de_enviada ON collaboration_invitation IS
  'Una respuesta llega después del envío: responded_at >= sent_at (0096, #357; VT-M04-RF-007). Con >= '
  'porque una invitación que nace respondida lleva las dos horas iguales. Sin respuesta, responded_at '
  'es nulo y no dice nada.';

DO $recuento$
DECLARE
  antes text;
BEGIN
  SELECT string_agg(i.id::text, ', ' ORDER BY i.id) INTO antes
    FROM collaboration_invitation i
   WHERE i.responded_at < i.sent_at;
  IF antes IS NOT NULL THEN
    RAISE EXCEPTION '0096: hay invitaciones respondidas antes de enviarse (responded_at < sent_at), y no se inventa cuál de las dos horas es la buena: %',
      antes;
  END IF;
  RAISE NOTICE '0096: % invitación(es) · % respondida(s), ninguna antes de su envío',
    (SELECT count(*) FROM collaboration_invitation),
    (SELECT count(*) FROM collaboration_invitation WHERE responded_at IS NOT NULL);
END
$recuento$;

-- Con el recuento en cero, la validación no puede encontrar nada; si lo
-- encontrara, aborta y deshace todo.
ALTER TABLE collaboration_invitation
  VALIDATE CONSTRAINT collaboration_invitation_respondida_despues_de_enviada;

ALTER TABLE collaboration_invitation FORCE ROW LEVEL SECURITY;

-- El tramo que lee filas termina aquí. Crear una función plpgsql no planifica
-- su cuerpo, pero se retira igual: lo que sigue es catálogo.
SET LOCAL row_security = on;

-- ---------------------------------------------------------------------------
-- 2. La función del disparador de la respuesta: la de la 0094, con el PLAZO
--    exigido a las DOS partes (y a la invitación que nace respondida).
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
  'dos partes, 0096). PARA TODA ESCRITURA, la haga quien la haga: (C-2 de #343) una invitación sólo '
  'queda aceptada o rechazada si estaba enviada, y a una respuesta ya dada no se le cambia el estado '
  'por la otra respuesta, ni la hora, ni la nota, ni quién la dio; (P8 del concilio del 13-10-2026) la '
  'respuesta que se da dice de qué lado viene —el de quien la escribe: invitada o quien_invita— y qué '
  'persona la registra —la de la sesión—; (Q-5, 0094) lleva la hora de la transacción en que se da; y '
  '(I-19, 0096) se da EN PLAZO: el que tenía la invitación y el que queda escrito siguen en el futuro. '
  'Las cuatro cosas también en una invitación que nace respondida. ADEMÁS (DECISIÓN INTERINA E), '
  'cuando quien escribe no es la organización que invita, sólo puede ser la invitada, y sólo pasa una '
  'invitación enviada a aceptada o rechazada, sobre un desafío publicado, y sin tocar ninguna otra '
  'columna. LÍMITES CONOCIDOS, sólo por SQL y sólo para la organización dueña: puede alargar el plazo '
  'de una enviada en una sentencia y responderla en otra, y puede devolver una respondida a enviada o '
  'pasarla a expirada (decisiones pendientes de #357: C-7, reinvitar y retirar).';

-- ---------------------------------------------------------------------------
-- 3. Postcondición. Aborta —y deshace todo— si el CHECK o la función no
--    quedaron como se describe arriba. Lee el catálogo: las filas ya se
--    contaron dentro de la ventana.
-- ---------------------------------------------------------------------------
DO $postcondicion$
DECLARE
  f        oid := to_regprocedure('public.collaboration_invitation_la_invitada_solo_responde()');
  fuente   text;
  hora     constant text := 'IF NEW.responded_at IS DISTINCT FROM now() THEN';
  plazo    constant text := 'CONSTRAINT = ''collaboration_invitation_no_se_responde_vencida''';
  al_nacer constant text := 'IF NOT (NEW.expires_at > now()) THEN';
  al_resp  constant text := 'IF NOT (OLD.expires_at > now()) OR NOT (NEW.expires_at > now()) THEN';
  p_nacer     int;
  p_responder int;
  la_duena    int;
  n           int;
BEGIN
  -- (a) El CHECK: existe, valida, y dice lo que tiene que decir.
  SELECT count(*) INTO n
    FROM pg_constraint k
   WHERE k.conrelid = 'public.collaboration_invitation'::regclass
     AND k.conname = 'collaboration_invitation_respondida_despues_de_enviada'
     AND k.contype = 'c'
     AND k.convalidated
     AND pg_get_constraintdef(k.oid) = 'CHECK ((responded_at >= sent_at))';
  IF n <> 1 THEN
    RAISE EXCEPTION '0096: collaboration_invitation_respondida_despues_de_enviada no quedó como CHECK ((responded_at >= sent_at)) validado';
  END IF;

  -- La ventana se cerró: la tabla vuelve a estar habilitada y FORZADA.
  SELECT count(*) INTO n
    FROM pg_class c
   WHERE c.oid = 'public.collaboration_invitation'::regclass
     AND c.relrowsecurity AND c.relforcerowsecurity;
  IF n <> 1 THEN
    RAISE EXCEPTION '0096: collaboration_invitation no tiene ENABLE y FORCE ROW LEVEL SECURITY al terminar';
  END IF;

  -- (b) La función.
  IF f IS NULL THEN
    RAISE EXCEPTION '0096: la función collaboration_invitation_la_invitada_solo_responde() no existe tras redefinirla';
  END IF;
  SELECT p.prosrc INTO fuente FROM pg_proc p WHERE p.oid = f;

  -- La hora, como la dejó la 0094: dos veces.
  IF (length(fuente) - length(replace(fuente, hora, ''))) / length(hora) <> 2 THEN
    RAISE EXCEPTION '0096: la función perdió la comprobación de la hora de la 0094 (debe estar en dos sitios)';
  END IF;
  -- El plazo, DOS veces y sólo dos: al nacer respondida y al responder. La de
  -- más abajo, la que sólo alcanzaba a la invitada, ya no está.
  IF (length(fuente) - length(replace(fuente, plazo, ''))) / length(plazo) <> 2
     OR strpos(fuente, al_nacer) = 0 OR strpos(fuente, al_resp) = 0 THEN
    RAISE EXCEPTION '0096: la función debería comprobar el plazo en dos sitios (al nacer respondida y al responder), con las dos condiciones de esta migración';
  END IF;
  p_nacer     := strpos(fuente, al_nacer);
  p_responder := strpos(fuente, al_resp);
  la_duena    := strpos(fuente, 'IF inquilino IS NULL OR OLD.organization_id = inquilino THEN');
  -- Los dos van ANTES de la salida temprana de la organización dueña: si fueran
  -- después, a quien invita no le alcanzarían, que es el defecto.
  IF la_duena = 0 OR NOT (p_nacer < p_responder AND p_responder < la_duena) THEN
    RAISE EXCEPTION '0096: la comprobación del plazo tiene que ir antes de la salida de la organización que invita (posiciones: al nacer %, al responder %, salida de la dueña %)',
      p_nacer, p_responder, la_duena;
  END IF;
  -- Y lo demás de la 0089 sigue dentro.
  IF strpos(fuente, 'collaboration_invitation_lado_de_quien_responde') = 0
     OR strpos(fuente, 'collaboration_invitation_responde_la_persona_de_la_sesion') = 0
     OR strpos(fuente, 'collaboration_invitation_respuesta_con_su_hora') = 0
     OR strpos(fuente, 'collaboration_invitation_solo_se_responde_la_pendiente') = 0
     OR strpos(fuente, 'collaboration_invitation_responde_quien_fue_invitada') = 0
     OR strpos(fuente, 'collaboration_invitation_la_invitada_no_la_modifica') = 0
     OR strpos(fuente, 'collaboration_invitation_desafio_abierto') = 0 THEN
    RAISE EXCEPTION '0096: la función redefinida perdió alguna de las reglas de la 0089 o la 0094';
  END IF;

  -- De invocador, y con la ruta de búsqueda fijada, como la dejaron la 0089 y la 0094.
  SELECT count(*) INTO n
    FROM pg_proc p
   WHERE p.oid = f
     AND NOT p.prosecdef
     AND p.prorettype = 'trigger'::regtype
     AND p.proconfig @> ARRAY['search_path=pg_catalog, public, pg_temp'];
  IF n <> 1 THEN
    RAISE EXCEPTION '0096: la función debería ser de invocador, devolver trigger y llevar su search_path';
  END IF;

  -- El disparador de la 0089 sigue ahí, encendido, por fila, ANTES, al insertar
  -- y al actualizar, y es ESTA función la que ejecuta.
  --   tgtype: 1 = por fila · 2 = BEFORE · 4 = INSERT · 16 = UPDATE.
  SELECT count(*) INTO n
    FROM pg_trigger g
   WHERE g.tgrelid = 'public.collaboration_invitation'::regclass
     AND g.tgname = 'collaboration_invitation_la_invitada_solo_responde'
     AND NOT g.tgisinternal
     AND g.tgenabled = 'O'
     AND g.tgfoid = f
     AND (g.tgtype & 1) = 1 AND (g.tgtype & 2) = 2 AND (g.tgtype & 4) = 4 AND (g.tgtype & 16) = 16;
  IF n <> 1 THEN
    RAISE EXCEPTION '0096: el disparador collaboration_invitation_la_invitada_solo_responde no está encendido sobre collaboration_invitation al insertar y al actualizar, o no ejecuta esta función';
  END IF;
END
$postcondicion$;

COMMIT;
