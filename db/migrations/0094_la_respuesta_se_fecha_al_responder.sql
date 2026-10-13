-- =============================================================================
-- 0094 — la respuesta a una invitación SE FECHA AL RESPONDER: `responded_at` es
--        el `now()` de la transacción también para la organización que invita
--        (#343; Q-5 del CONTRA del 13-10-2026).
--
-- Requisitos: VT-M04-RF-007 (aceptación, rechazo o expiración), VT-SEC-AUD-001
-- (trazabilidad: actor y FECHA de cada hecho). No añade ninguna columna.
--
-- ─── EL HALLAZGO ────────────────────────────────────────────────────────────
-- La 0089 hace que toda respuesta diga de qué lado vino y qué persona la
-- registró, y lo comprueba contra quien escribe. La HORA sólo se la exigía a la
-- organización invitada. A la que invita —dueña de la fila— el disparador la
-- dejaba pasar con la hora que dijera la sentencia.
--
-- Medido por el CONTRA el 13-10-2026 sobre la 0089 de sello c5b92465, como
-- `vt_app_runtime` y por SQL: la organización que invita anota «aceptada» con
-- `responded_at = now() - interval '30 days'` —antes de haber enviado la
-- invitación— y entra; con `now() + interval '30 days'`, también. Y medido al
-- escribir esta migración: una invitación que NACE respondida (el INSERT lo
-- admite desde la 0014) entra con la hora que se le ponga
-- (`db/tests/m04-la-invitada-lee-y-responde.sql`, INV-21a, b y d, en rojo).
--
-- La hora es parte de la respuesta —la 0089 ya impide cambiarla después—, y es
-- además lo que casa la fila con su evento de bitácora, que se escribe en la
-- misma transacción.
--
-- ─── QUÉ CAMBIA ─────────────────────────────────────────────────────────────
-- UNA función: `collaboration_invitation_la_invitada_solo_responde()`, la del
-- disparador de la 0089. Es la misma, con UNA regla más en dos sitios:
--
--   · al pasar de `enviada` a una respuesta, la haga quien la haga:
--     `responded_at` tiene que ser el `now()` de la transacción. Esa
--     comprobación ya existía más abajo, sólo en el tramo de la invitada; sube
--     al tramo que vale para las dos partes, y allí abajo se retira;
--   · en una invitación que nace ya respondida: lo mismo. Si no, bastaría
--     insertarla respondida para fecharla cuando se quisiera.
--
-- El resto de la función es, sentencia por sentencia, el de la 0089. No cambia
-- ningún disparador, política, columna, CHECK ni permiso.
--
-- Una consecuencia, y se dice: una respuesta sin hora la rechaza ahora este
-- disparador (`collaboration_invitation_respuesta_con_su_hora`) ANTES de que el
-- motor llegue al CHECK de la 0014 (`collaboration_invitation_respuesta_coherente`),
-- que queda detrás como segunda barrera (INV-21g, con el disparador apagado).
--
-- ─── QUÉ NO CAMBIA, Y ES UN LÍMITE DECLARADO ────────────────────────────────
-- A la organización que invita la base sigue SIN pedirle el PLAZO. Por SQL
-- puede anotar «aceptada» o «rechazada» una invitación `enviada` cuyo plazo ya
-- venció (medido por el CONTRA). Y no es inocuo: una aceptada es vigente
-- (decisión interina A de la 0089), así que con eso la invitada pasa a leer el
-- desafío de una invitación que dejó vencer. Por el API no se alcanza: su
-- `UPDATE` lleva `expires_at > now()` en la misma sentencia, y a la invitada
-- el plazo se lo exigen el disparador y su política. La cabecera de la 0089 lo
-- despachaba así: «Tampoco se le pide el plazo a la organización que invita: lo
-- comprueba el API en la misma sentencia con que escribe», que es cierto y
-- dice menos de lo que pasa. No se cierra aquí: queda como límite declarado, junto a lo que sigue sin decidir
-- sobre esa ruta —si quien invita debe poder registrar respuestas (C-3)—. Lo
-- fija el caso INV-21f de la suite, para que cambiarlo sea un acto deliberado.
--
-- Tampoco cambia el otro límite conocido de la 0089: por SQL la dueña puede
-- devolver una respondida a `enviada` y responderla otra vez (C-7). Con esta
-- migración esa segunda respuesta lleva, además de su lado y su persona, la
-- hora de su transacción.
--
-- ─── POR QUÉ UNA MIGRACIÓN NUEVA ────────────────────────────────────────────
-- La 0089 está integrada en `origin/main` con el sello c5b92465: no se edita
-- (LEARN-039). Lo que haya que cambiar de ella va en una migración posterior, y
-- una función se cambia con `CREATE OR REPLACE`.
--
-- ─── EL API ─────────────────────────────────────────────────────────────────
-- `apps/api/src/modules/matching/match.service.ts` (`responderInvitacion`)
-- escribe `responded_at = now()` en la misma sentencia en que responde, por sus
-- dos caminos: ya cumple la regla y no cambia. Medido con las dos suites HTTP
-- (`m04-la-invitada-lee-y-responde-http.test.ts` y `matching-http.test.ts`)
-- sobre una base con esta migración. No hay ventana entre migración y API.
--
-- ─── LEARN-061 / #339 ───────────────────────────────────────────────────────
-- Esta migración NO lee ni toca filas: redefine una función y comprueba el
-- catálogo. Por eso no lleva `SET LOCAL row_security = off` ni abre ventana
-- sin FORCE. No puede comprobar las respuestas que ya existan: de una fila no se
-- sabe en qué transacción se escribió.
--
-- ─── QUÉ BLOQUEA ────────────────────────────────────────────────────────────
-- Ninguna tabla. `CREATE OR REPLACE FUNCTION` no toma bloqueo sobre
-- `collaboration_invitation`: quien esté respondiendo una invitación mientras
-- se aplica termina con la función anterior; la nueva vale para las llamadas
-- posteriores a su COMMIT. No tiene el riesgo de espera ni de interbloqueo de
-- la 0089.
--
-- ─── CÓMO SE REVIERTE ───────────────────────────────────────────────────────
-- Volviendo a crear la función de la 0089: el bloque `CREATE OR REPLACE FUNCTION
-- collaboration_invitation_la_invitada_solo_responde()` de
-- `0089_la_invitada_lee_el_desafio_y_responde.sql`, tal cual, como dueño de la
-- función. No pierde datos.
--
-- Idempotente: `CREATE OR REPLACE`.
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 0. Qué tiene que haber, y quién migra. La función es de la 0089: sin ella no
--    hay nada que redefinir; y sólo su dueño (o un superusuario) puede hacerlo.
-- ---------------------------------------------------------------------------
DO $requisitos$
DECLARE
  f     oid := to_regprocedure('public.collaboration_invitation_la_invitada_solo_responde()');
  dueno oid;
  n     int;
BEGIN
  IF f IS NULL THEN
    RAISE EXCEPTION '0094: no existe collaboration_invitation_la_invitada_solo_responde(): esta migración redefine la función de la 0089, que tiene que estar aplicada';
  END IF;
  SELECT count(*) INTO n
    FROM pg_attribute a
   WHERE a.attrelid = 'public.collaboration_invitation'::regclass
     AND a.attname IN ('responded_side', 'responded_by', 'invited_organization_id')
     AND NOT a.attisdropped;
  IF n <> 3 THEN
    RAISE EXCEPTION '0094: collaboration_invitation no tiene las columnas de la 0089 vigente (responded_side, responded_by, invited_organization_id): la 0089 aplicada en esta base es anterior, o no está';
  END IF;
  SELECT p.proowner INTO dueno FROM pg_proc p WHERE p.oid = f;
  IF NOT (pg_has_role(current_user, dueno, 'USAGE')
          OR (SELECT r.rolsuper FROM pg_roles r WHERE r.rolname = current_user)) THEN
    RAISE EXCEPTION '0094: la función collaboration_invitation_la_invitada_solo_responde() es de % y quien migra es %: esta migración la aplica el dueño de la función',
      pg_get_userbyid(dueno), current_user;
  END IF;
END
$requisitos$;

-- ---------------------------------------------------------------------------
-- 1. La función del disparador de la respuesta: la de la 0089, con la hora
--    exigida a las DOS partes (y a la invitación que nace respondida).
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

  -- (La hora de la respuesta ya se comprobó arriba, para las dos partes: Q-5.)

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
  'Disparador de collaboration_invitation (0089; la regla de la hora para las dos partes, 0094). '
  'PARA TODA ESCRITURA, la haga quien la haga: (C-2 de #343) una invitación sólo queda aceptada o '
  'rechazada si estaba enviada, y a una respuesta ya dada no se le cambia el estado por la otra '
  'respuesta, ni la hora, ni la nota, ni quién la dio; (P8 del concilio del 13-10-2026) la respuesta '
  'que se da dice de qué lado viene —el de quien la escribe: invitada o quien_invita— y qué persona '
  'la registra —la de la sesión—; y (Q-5, 0094) lleva la hora de la transacción en que se da. Las '
  'tres cosas también en una invitación que nace respondida. ADEMÁS (DECISIÓN INTERINA E), cuando '
  'quien escribe no es la organización que invita, sólo puede ser la invitada, y sólo pasa una '
  'invitación enviada y EN PLAZO a aceptada o rechazada, sobre un desafío publicado, y sin tocar '
  'ninguna otra columna. LÍMITES CONOCIDOS, sólo por SQL y sólo para la organización dueña: puede '
  'anotar una respuesta sobre una invitación enviada cuyo plazo ya venció (el API se lo impide), y '
  'puede devolver una respondida a enviada o pasarla a expirada (decisión pendiente, C-7).';

-- ---------------------------------------------------------------------------
-- 2. Postcondición. Aborta —y deshace todo— si la función no quedó como se
--    describe arriba, o si el disparador de la 0089 ya no la usa. Lee el
--    catálogo: esta migración no toca filas.
-- ---------------------------------------------------------------------------
DO $postcondicion$
DECLARE
  f       oid := to_regprocedure('public.collaboration_invitation_la_invitada_solo_responde()');
  fuente  text;
  regla   constant text := 'IF NEW.responded_at IS DISTINCT FROM now() THEN';
  al_nacer     int;
  al_responder int;
  la_duena     int;
  n            int;
BEGIN
  IF f IS NULL THEN
    RAISE EXCEPTION '0094: la función collaboration_invitation_la_invitada_solo_responde() no existe tras redefinirla';
  END IF;
  SELECT p.prosrc INTO fuente FROM pg_proc p WHERE p.oid = f;

  -- La regla está DOS veces, y sólo dos: al nacer respondida y al responder.
  IF (length(fuente) - length(replace(fuente, regla, ''))) / length(regla) <> 2 THEN
    RAISE EXCEPTION '0094: la función debería comprobar la hora de la respuesta en dos sitios (al nacer respondida y al responder); lo hace en %',
      (length(fuente) - length(replace(fuente, regla, ''))) / length(regla);
  END IF;
  al_nacer     := strpos(fuente, regla);
  al_responder := al_nacer + strpos(substr(fuente, al_nacer + 1), regla);
  la_duena     := strpos(fuente, 'IF inquilino IS NULL OR OLD.organization_id = inquilino THEN');
  -- La de responder va ANTES de la salida temprana de la organización dueña:
  -- si fuera después, a quien invita no le alcanzaría, que es el defecto.
  IF la_duena = 0 OR NOT (al_nacer < al_responder AND al_responder < la_duena) THEN
    RAISE EXCEPTION '0094: la comprobación de la hora al responder tiene que ir antes de la salida de la organización que invita (posiciones: al nacer %, al responder %, salida de la dueña %)',
      al_nacer, al_responder, la_duena;
  END IF;
  -- Y lo demás de la 0089 sigue dentro: el lado, la persona y la respuesta ya dada.
  IF strpos(fuente, 'collaboration_invitation_lado_de_quien_responde') = 0
     OR strpos(fuente, 'collaboration_invitation_responde_la_persona_de_la_sesion') = 0
     OR strpos(fuente, 'collaboration_invitation_solo_se_responde_la_pendiente') = 0
     OR strpos(fuente, 'collaboration_invitation_no_se_responde_vencida') = 0
     OR strpos(fuente, 'collaboration_invitation_la_invitada_no_la_modifica') = 0
     OR strpos(fuente, 'collaboration_invitation_desafio_abierto') = 0 THEN
    RAISE EXCEPTION '0094: la función redefinida perdió alguna de las reglas de la 0089';
  END IF;

  -- De invocador, y con la ruta de búsqueda fijada, como la dejó la 0089.
  SELECT count(*) INTO n
    FROM pg_proc p
   WHERE p.oid = f
     AND NOT p.prosecdef
     AND p.prorettype = 'trigger'::regtype
     AND p.proconfig IS NOT NULL
     AND EXISTS (SELECT 1 FROM unnest(p.proconfig) AS c WHERE c LIKE 'search_path=%');
  IF n <> 1 THEN
    RAISE EXCEPTION '0094: la función debería ser de invocador, devolver trigger y llevar su search_path';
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
    RAISE EXCEPTION '0094: el disparador collaboration_invitation_la_invitada_solo_responde no está encendido sobre collaboration_invitation al insertar y al actualizar, o no ejecuta esta función';
  END IF;
END
$postcondicion$;

COMMIT;
