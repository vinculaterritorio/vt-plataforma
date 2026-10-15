-- =============================================================================
-- 0101 — la Secretaría Técnica VENCE lo que envía (#368): quien gestiona el
--        matching de un desafío ajeno da por vencidas las invitaciones de ESE
--        desafío cuyo plazo ya pasó, y nada más.
--
-- QUÉ HABÍA. Medido el 15-10-2026 sobre una base construida desde las 88
-- migraciones (hasta la 0100), como `vt_app_runtime`, con
-- `db/tests/m04-la-secretaria-tecnica-vence-lo-que-envia.sql` SIN esta
-- migración:
--   · `collaboration_invitation` tiene tres políticas de UPDATE: la del
--     operador DUEÑO (0100), la de la INVITADA al responder (0089) y la de
--     operación (`vt_migrator`, 0100). Ninguna alcanza a quien gestiona el
--     matching de un desafío AJENO: la 0095 le dio leer e invitar, y dejó
--     escrito «no la caduca».
--   · Las invitaciones que envía la Secretaría Técnica son de la EMPRESA dueña
--     del desafío (`organization_id` = la dueña; clave compuesta de la 0089).
--     `POST /collaboration-invitations/actions/expire-overdue` actúa sólo
--     sobre las de la organización del contexto, así que la Secretaría
--     Técnica no materializa las suyas: cero filas (VEN-02a en rojo sin esta
--     migración). Y desde #353 la empresa no llama a esa ruta (403) ni la base
--     le deja actualizar (0100): hoy NADIE las materializa.
--   · Efecto en la pantalla de la Secretaría Técnica: la invitación vencida
--     sigue «enviada» y no se le ofrece «Invitar de nuevo» (RF-010), que la
--     pantalla da sólo a `expirada` y `rechazada`.
--
-- ─── QUÉ HACE ───────────────────────────────────────────────────────────────
--   · Una política de UPDATE ESTRECHA,
--     `collaboration_invitation_la_vence_quien_gestiona_el_matching`: con
--     `vt.alcance = 'matching'`, quien gestiona el matching del desafío
--     publicado de esa organización (las funciones de la 0095,
--     `vt_organizaciones_cuyo_matching_gestiona()` y
--     `vt_desafio_en_matching_gestionado()`) alcanza SÓLO una invitación
--     `enviada` con el plazo ya pasado (`expires_at <= now()`), y sólo puede
--     dejarla `expirada`, sin respuesta y con el plazo pasado.
--   · Lo que una política no ve —la fila vieja— lo pone el disparador que ya
--     gobierna las escrituras de quien no es la dueña:
--     `collaboration_invitation_la_invitada_solo_responde` (0089…0098, 0100).
--     Su función se redefine con UN cambio, marcado «#368 (0101)»: cuando
--     escribe con el alcance de matching una organización que no es la dueña
--     de la invitación, sólo pasa `enviada` → `expirada` de una vencida de un
--     desafío cuyo matching gestiona, y NINGUNA otra columna cambia (se
--     compara la fila entera salvo `status`: también las que se añadan
--     mañana). Si no: 23514 `collaboration_invitation_quien_gestiona_solo_la_vence`.
--     Sin este cambio la política no serviría: la rama de la invitada de esa
--     misma función rechaza a toda organización que no es la invitada
--     (`collaboration_invitation_responde_quien_fue_invitada`).
--   · (CONTRA de #368, QA-24, defecto de la 0100) El OPERADOR DUEÑO pasaba su
--     invitación VIGENTE a `expirada`, invitaba de nuevo y devolvía la vieja a
--     `enviada`: dos `enviada` vigentes al mismo candidato. Se redefine
--     `collaboration_invitation_el_operador_dueno_no_la_reescribe` (la de la
--     0100, tal cual, con UN bloque «#368 (0101)»): nada vuelve a `enviada`
--     (23514 `collaboration_invitation_no_vuelve_a_enviada`) y a `expirada`
--     sólo desde `enviada` con el plazo vencido (23514
--     `collaboration_invitation_solo_vence_lo_vencido`).
--
-- ─── SUPUESTOS, ACEPTADOS POR EL CONCILIO (S1, S2) ──────────────────────────
--   · S1. La ruta global `POST /collaboration-invitations/actions/expire-overdue`
--     se conserva, declarada sin pantalla (`check-rutas-huerfanas.mjs`), para
--     no romper una web desplegada antes de #368. La pantalla llama a la ruta
--     por desafío.
--   · S2. Vencer no escribe bitácora: lo marca el reloj, no lo decide nadie
--     (como la ruta global). Además, el API PROYECTA el vencimiento al leer
--     (`enviada` con el plazo pasado se devuelve `expirada`), así que la
--     empresa, la invitada y un desafío cerrado la leen vencida aunque nadie
--     la haya materializado.
--
-- ─── POR QUÉ EN ESA FUNCIÓN Y NO EN UN DISPARADOR NUEVO ─────────────────────
-- Los BEFORE corren por orden alfabético y `…_la_invitada_solo_responde` es el
-- PRIMERO de la tabla (`…_la_…` < `…_sella_…` < `…_sin_…` < `…_su_…`). Un
-- disparador nuevo correría después de que éste rechazara a la Secretaría
-- Técnica, y un BEFORE no salta los siguientes. Hay que tocar esta función
-- igual; la regla entera va en el mismo sitio en vez de en dos.
--
-- ─── LO QUE NO CAMBIA (y lo que cerró el CONTRA de #353) ────────────────────
--   · H1 del CONTRA de #353: la dueña que escribe con el alcance de invitación
--     queda bajo las reglas de la invitada. La rama nueva sólo mira el alcance
--     `matching` y a quien NO es la dueña: la dueña sigue saliendo por donde
--     salía (con un alcance que no es `invitacion`) y entrando a las reglas de
--     la invitada con `invitacion`. La postcondición lo comprueba.
--   · H2 del CONTRA de #353: el operador DUEÑO escribe lo suyo con las reglas
--     de la 0095 (`collaboration_invitation_sin_reescribir_la_del_operador_
--     dueno`). La rama nueva no lo mira: para él la invitación es suya
--     (`OLD.organization_id = inquilino`).
--   · La empresa que no es operador sigue sin escribir nada (0100): la
--     política nueva exige que el inquilino gestione el matching de la dueña,
--     y `vt_organizaciones_cuyo_matching_gestiona()` sólo alcanza a un
--     `operador` de la misma región declarada. La empresa no escribe por la
--     Secretaría Técnica, ni la Secretaría Técnica por la empresa: no responde,
--     no reescribe el mensaje, quién envió, cuándo ni el plazo.
--   · Responder sigue siendo sólo de la invitada (I-19, 0098). Si la
--     Secretaría Técnica es además la invitada (una capacidad suya), con el
--     alcance de matching tampoco responde: la rama nueva va ANTES de la de la
--     invitada y sólo deja vencer.
--   · Lo que la 0095 abrió a quien gestiona (siete políticas): intacto. Lo que
--     no alcanza: un desafío que no está publicado (cerrado, por ejemplo), uno
--     de otra región o sin región declarada, y la invitación de otra
--     organización que la Secretaría Técnica no gestiona. Para esos, la
--     vigencia sigue calculándose con el reloj (0014, 0089).
--
-- ─── ORDEN DE DESPLIEGUE ────────────────────────────────────────────────────
-- La 0101 va CON la 0100 (y por ella con la 0099) o DESPUÉS, nunca sola: la
-- función que redefine parte de la de la 0100 (H1), y sobre una anterior le
-- quitaría el H1. La sección 0 aborta si falta cualquiera de las tres. Entra
-- RETENIDA (`RETENIDAS.txt`), como ellas.
--
-- Ventana con el API (medido el 15-10-2026, ver el informe de #368):
--   · API VIEJO sobre la base con la 0101: no declara el alcance de matching
--     al caducar (la ruta global corre con el inquilino), así que no alcanza
--     las filas nuevas y hace lo de siempre. La web nueva llama a la ruta por
--     desafío, que el API viejo no tiene: 404, y la pantalla lo ignora (es
--     mantenimiento; `ChallengeMatching.tsx` no se detiene). Nada se rompe; la
--     invitación sigue «enviada» hasta desplegar.
--   · API NUEVO sobre la base sin la 0101: la ruta por desafío declara el
--     alcance, la política no existe, la RLS deja cero filas y responde
--     `{expired: 0}`. Sin error y sin evento.
--
-- ─── #339 / LEARN-061 ───────────────────────────────────────────────────────
-- Esta migración NO lee ni toca filas: crea una política, reemplaza dos
-- funciones de disparador y cuatro comentarios, y comprueba el catálogo. No añade
-- ni valida claves ni hace UPDATE, DELETE o INSERT … SELECT. Por eso no lleva
-- `SET LOCAL row_security = off`. La postcondición lee el catálogo.
--
-- ─── LO QUE NO SE HACE ──────────────────────────────────────────────────────
-- Ni SECURITY DEFINER, ni BYPASSRLS, ni `USING (true)`, ni cambios de GRANT
-- (LEARN-040): `vt_app_runtime` ya tiene UPDATE sobre la tabla (0014). Sin
-- triggers de auditoría: materializar el vencimiento no es una decisión de
-- nadie (lo marca el reloj, RF-007) y la ruta global tampoco la apuntaba.
--
-- Requisitos: VT-M04-RF-007 (vencimiento), VT-M04-RF-010 (volver a invitar),
-- VT-SEC-TEN-001/004 (aislamiento).
--
-- ─── CÓMO SE REVIERTE (como dueño de las tablas, en una transacción) ────────
--   DROP POLICY IF EXISTS collaboration_invitation_la_vence_quien_gestiona_el_matching ON collaboration_invitation;
--   y se vuelven a ejecutar los CREATE OR REPLACE FUNCTION
--   collaboration_invitation_la_invitada_solo_responde() y
--   collaboration_invitation_el_operador_dueno_no_la_reescribe() de la 0100, tal cual,
--   con los COMMENT ON de la 0100 (tabla) y de la 0095 (política de envío).
-- No pierde datos: las invitaciones que quedaron `expirada` ya lo eran por el
-- reloj.
--
-- Idempotente: CREATE OR REPLACE, y DROP … IF EXISTS antes del alta.
-- =============================================================================

BEGIN;

-- CREATE/DROP POLICY toman ACCESS EXCLUSIVE sobre la tabla. La espera es la de
-- la 0091/0098/0100: la mitad de `deadlock_timeout`, entre 100 ms y 1 s.
DO $espera$
DECLARE
  detector_ms bigint;
BEGIN
  detector_ms := (extract(epoch FROM current_setting('deadlock_timeout')::interval) * 1000)::bigint;
  PERFORM set_config('lock_timeout', least(1000, greatest(100, detector_ms / 2))::text || 'ms', true);
END
$espera$;

-- ---------------------------------------------------------------------------
-- 0. Qué tiene que haber, y quién migra. La 0095 (quién gestiona), la 0099
--    (la clave compuesta del candidato) y la 0100 (el corte, con el H1 en la
--    función que aquí se redefine). Sin la 0100 este reemplazo le quitaría el H1.
-- ---------------------------------------------------------------------------
DO $requisitos$
DECLARE
  dueno oid;
BEGIN
  IF to_regprocedure('public.vt_organizaciones_cuyo_matching_gestiona()') IS NULL
     OR to_regprocedure('public.vt_desafio_en_matching_gestionado(uuid, uuid)') IS NULL THEN
    RAISE EXCEPTION '0101: falta la 0095 (la Secretaría Técnica gestiona el matching): esta migración usa sus funciones';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = 'public.match_candidate'::regclass
                    AND conname = 'match_candidate_desafio_de_su_organizacion') THEN
    RAISE EXCEPTION '0101: falta la 0099 (el candidato cuelga de un desafío de su organización): la 0101 va con ella y con la 0100, o después';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy p
                  WHERE p.polrelid = 'public.collaboration_invitation'::regclass
                    AND p.polname = 'collaboration_invitation_la_lee_su_duena')
     OR to_regprocedure('public.collaboration_invitation_la_invitada_solo_responde()') IS NULL
     OR position('IS DISTINCT FROM ''invitacion''' IN
                 pg_get_functiondef('public.collaboration_invitation_la_invitada_solo_responde()'::regprocedure)) = 0 THEN
    RAISE EXCEPTION '0101: falta la 0100 (el corte, con el H1 del CONTRA de #353): esta migración redefine su disparador partiendo de ella';
  END IF;
  IF to_regprocedure('public.collaboration_invitation_el_operador_dueno_no_la_reescribe()') IS NULL
     OR position('collaboration_invitation_el_operador_dueno_no_la_reescribe' IN
                 pg_get_functiondef('public.collaboration_invitation_el_operador_dueno_no_la_reescribe()'::regprocedure)) = 0 THEN
    RAISE EXCEPTION '0101: falta la función del operador dueño de la 0100 (H2): esta migración la redefine partiendo de ella';
  END IF;
  SELECT c.relowner INTO dueno FROM pg_class c WHERE c.oid = 'public.collaboration_invitation'::regclass;
  IF NOT (pg_has_role(current_user, dueno, 'USAGE')
          OR (SELECT r.rolsuper FROM pg_roles r WHERE r.rolname = current_user)) THEN
    RAISE EXCEPTION '0101: la tabla collaboration_invitation es de % y quien migra es %: esta migración la aplica el dueño de las tablas',
      pg_get_userbyid(dueno), current_user;
  END IF;
END
$requisitos$;

-- ---------------------------------------------------------------------------
-- 1. La política: SÓLO una enviada vencida de un desafío cuyo matching se
--    gestiona, y SÓLO hacia `expirada`. La fila nueva conserva el plazo pasado
--    y no lleva respuesta (el CHECK `respuesta_coherente` de la 0014 lo exige
--    igual; aquí se dice). Que nada más cambie, sección 2.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS collaboration_invitation_la_vence_quien_gestiona_el_matching ON collaboration_invitation;
CREATE POLICY collaboration_invitation_la_vence_quien_gestiona_el_matching ON collaboration_invitation
  FOR UPDATE
  USING (
    organization_id = ANY ((SELECT vt_organizaciones_cuyo_matching_gestiona())::uuid[])
    AND vt_desafio_en_matching_gestionado(challenge_id, organization_id)
    AND status = 'enviada'
    AND expires_at <= now()
  )
  WITH CHECK (
    organization_id = ANY ((SELECT vt_organizaciones_cuyo_matching_gestiona())::uuid[])
    AND vt_desafio_en_matching_gestionado(challenge_id, organization_id)
    AND status = 'expirada'
    AND expires_at <= now()
    AND responded_at IS NULL
  );

-- ---------------------------------------------------------------------------
-- 2. El disparador: la función de la 0100, tal cual, con UN cambio marcado
--    «#368 (0101)» antes de la rama de la invitada.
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
  --
  -- #353 (0100, H1 del CONTRA). SALVO que escriba COMO INVITADA: con el alcance
  -- de invitación declarado. Desde la 0100 la dueña que no es operador ya no
  -- escribe sus invitaciones por la política de la dueña; la que la Secretaría
  -- Técnica le envió por una capacidad suya la responde por la de la INVITADA
  -- (0089), y entonces tiene que quedar bajo las reglas de la invitada: no
  -- reescribe el mensaje, quién la envió ni el plazo, y no responde con el
  -- desafío cerrado. Hasta la 0100 este `IF` la dejaba pasar como dueña.
  IF inquilino IS NULL
     OR (OLD.organization_id = inquilino
         AND current_setting('vt.alcance', true) IS DISTINCT FROM 'invitacion') THEN
    RETURN NEW;
  END IF;

  -- #368 (0101). QUIEN GESTIONA EL MATCHING VENCE LO QUE SE ENVIÓ, Y NADA MÁS.
  -- Con el alcance de matching declarado, una organización que no es la dueña
  -- de la invitación sólo la alcanza por
  -- `collaboration_invitation_la_vence_quien_gestiona_el_matching`: la que
  -- gestiona el matching del desafío publicado de la dueña. La política ve la
  -- fila vieja `enviada` y vencida y la nueva `expirada`; lo que no ve —que
  -- nada más cambie— se comprueba aquí, con la fila ENTERA salvo `status`. Va
  -- ANTES de la rama de la invitada: si la que gestiona es además la invitada
  -- (una capacidad suya), con este alcance tampoco responde.
  IF current_setting('vt.alcance', true) = 'matching'
     AND OLD.organization_id IS DISTINCT FROM inquilino THEN
    IF NOT (OLD.status = 'enviada'
            AND NEW.status = 'expirada'
            AND OLD.expires_at <= now()
            AND (to_jsonb(NEW) - 'status') = (to_jsonb(OLD) - 'status')
            AND public.vt_desafio_en_matching_gestionado(OLD.challenge_id, OLD.organization_id)) THEN
      RAISE EXCEPTION
        'Quien gestiona el matching sólo da por vencida una invitación enviada cuyo plazo ya pasó: no '
        'la responde, no la reescribe y no le cambia el plazo.'
        USING ERRCODE = 'check_violation',
              CONSTRAINT = 'collaboration_invitation_quien_gestiona_solo_la_vence',
              TABLE = 'collaboration_invitation';
    END IF;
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


-- ---------------------------------------------------------------------------
-- 2b. El disparador del OPERADOR DUEÑO (0100, H2): la función de la 0100, tal
--     cual, con UN bloque marcado «#368 (0101)» al final del camino de UPDATE.
--     Su disparador (`collaboration_invitation_sin_reescribir_la_del_operador_
--     dueno`) no se toca.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION collaboration_invitation_el_operador_dueno_no_la_reescribe()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  inquilino uuid := NULLIF(current_setting('vt.organization_id', true), '')::uuid;
BEGIN
  IF inquilino IS NULL
     OR NEW.organization_id IS DISTINCT FROM inquilino
     OR pg_has_role(current_user, 'vt_migrator', 'MEMBER')
     OR NOT public.vt_inquilino_gestiona_el_matching() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NOT public.vt_capacidad_la_lee(NEW.capability_id, NEW.organization_id) THEN
      RAISE EXCEPTION
        'La capacidad de ese candidato ya no es tuya ni está compartida con el ecosistema: no se '
        'invita por ella.'
        USING ERRCODE = 'check_violation',
              CONSTRAINT = 'collaboration_invitation_capacidad_que_la_duena_no_lee',
              TABLE = 'collaboration_invitation';
    END IF;
    IF NEW.sent_at IS DISTINCT FROM now() OR NOT (NEW.expires_at > now()) THEN
      RAISE EXCEPTION
        'Una invitación se envía con la hora en que se envía y vence en el futuro.'
        USING ERRCODE = 'check_violation',
              CONSTRAINT = 'collaboration_invitation_envio_con_su_hora',
              TABLE = 'collaboration_invitation';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.message       IS DISTINCT FROM OLD.message
     OR NEW.sent_by    IS DISTINCT FROM OLD.sent_by
     OR NEW.sent_at    IS DISTINCT FROM OLD.sent_at
     OR NEW.expires_at IS DISTINCT FROM OLD.expires_at THEN
    RAISE EXCEPTION
      'Una invitación enviada no se reescribe: el mensaje, quién la envió, cuándo y su plazo quedan '
      'como se enviaron.'
      USING ERRCODE = 'check_violation',
            CONSTRAINT = 'collaboration_invitation_el_operador_dueno_no_la_reescribe',
            TABLE = 'collaboration_invitation';
  END IF;

  -- #368 (0101). EL ESTADO DE LO QUE SE ENVIÓ SÓLO AVANZA. Medido por el CONTRA
  -- de #368 (QA-24) sobre la 0100: el operador dueño pasaba a `expirada` su
  -- invitación VIGENTE, invitaba de nuevo y devolvía la vieja a `enviada`: dos
  -- `enviada` vigentes al mismo candidato. Ahora:
  --   · nada vuelve a `enviada` desde otro estado;
  --   · a `expirada` sólo se pasa desde `enviada` y con el plazo ya vencido
  --     (es el reloj quien vence, no una decisión; y una respuesta dada no se
  --     borra pasándola a vencida).
  IF OLD.status IS DISTINCT FROM 'enviada' AND NEW.status = 'enviada' THEN
    RAISE EXCEPTION
      'Una invitación que ya no está pendiente no vuelve a enviarse: si sigue interesando, envía una nueva.'
      USING ERRCODE = 'check_violation',
            CONSTRAINT = 'collaboration_invitation_no_vuelve_a_enviada',
            TABLE = 'collaboration_invitation';
  END IF;
  IF NEW.status = 'expirada' AND OLD.status IS DISTINCT FROM 'expirada'
     AND (OLD.status IS DISTINCT FROM 'enviada' OR OLD.expires_at > now()) THEN
    RAISE EXCEPTION
      'Una invitación sólo vence cuando su plazo pasó, y sólo si seguía pendiente.'
      USING ERRCODE = 'check_violation',
            CONSTRAINT = 'collaboration_invitation_solo_vence_lo_vencido',
            TABLE = 'collaboration_invitation';
  END IF;
  RETURN NEW;
END
$$;

COMMENT ON FUNCTION collaboration_invitation_el_operador_dueno_no_la_reescribe() IS
  'Disparador de collaboration_invitation (0100, #353; H2 del CONTRA; 0101, #368). Cuando escribe, por la '
  'aplicación, la organización operador DUEÑA de la fila: envía por una capacidad que lee, con la '
  'hora de su transacción y un plazo futuro (como la 0095); al actualizar no cambia el mensaje, quién '
  'la envió, cuándo ni el plazo; y (0101) nada vuelve a enviada desde otro estado, y a expirada sólo '
  'se pasa desde enviada con el plazo ya vencido. Las reglas de la respuesta son de '
  'collaboration_invitation_la_invitada_solo_responde. No mira a vt_migrator ni a sus miembros.';

-- ---------------------------------------------------------------------------
-- 3. Lo que cada objeto dice de sí mismo. El comentario de la política de envío
--    de la 0095 decía «no la caduca»; el de la tabla (0100), «no la actualiza».
--    Los dos se reescriben aquí, que es la ÚLTIMA migración que los toca en las
--    dos historias (base desde cero y producción: la 0101 va con o después de
--    la 0100). El de la política de envío conserva su «0095 (#351)» (MAT-14h);
--    el de la tabla conserva el texto de la 0098 (I-19) y no nombra la 0095
--    (MAT-14f, MAT-14g). El de la política nueva tampoco la nombra.
-- ---------------------------------------------------------------------------
COMMENT ON POLICY collaboration_invitation_la_vence_quien_gestiona_el_matching ON collaboration_invitation IS
  '0101 (#368). Sólo si el API declara vt.alcance = matching: quien gestiona el matching del desafío '
  'publicado de esa organización (kind = operador, misma región declarada; las funciones de alcance '
  'de #351) da por VENCIDA una invitación enviada cuyo plazo ya pasó (expires_at <= now()): la deja '
  'expirada, sin respuesta. Nada más: que ninguna otra columna cambie lo impone '
  'collaboration_invitation_la_invitada_solo_responde (23514 '
  'collaboration_invitation_quien_gestiona_solo_la_vence). Ni responde ni reescribe.';

COMMENT ON POLICY collaboration_invitation_la_envia_quien_gestiona_el_matching ON collaboration_invitation IS
  '0095 (#351). Sólo si el API declara vt.alcance = matching: quien gestiona el matching ENVÍA una '
  'invitación en nombre de la dueña del desafío publicado (organization_id = la dueña; sent_by = la '
  'persona de la sesión; nace enviada y sin respuesta). No la responde: responder es sólo de la '
  'invitada (I-19, #357), y la 0098 impide que la dueña, que figura como quien invita, responda por '
  'otra organización (H1 del concilio del 14-10-2026). Desde la 0101 (#368) la da por vencida cuando '
  'su plazo pasó, y nada más (collaboration_invitation_la_vence_quien_gestiona_el_matching). El '
  'disparador collaboration_invitation_su_envio_lo_revisa_la_base exige una capacidad que la dueña '
  'lee y la hora de la transacción.';

COMMENT ON FUNCTION collaboration_invitation_la_invitada_solo_responde() IS
  'Disparador de collaboration_invitation (0089; la hora para las dos partes, 0094; el plazo para las '
  'dos partes, 0096; sólo responde la invitada, 0098; la dueña como invitada, 0100; quien gestiona '
  'vence, 0101). PARA TODA ESCRITURA, la haga quien la haga: (C-2 de #343) una invitación sólo queda '
  'aceptada o rechazada si estaba enviada, y a una respuesta ya dada no se le cambia el estado por la '
  'otra respuesta, ni la hora, ni la nota, ni quién la dio; (P8 del concilio del 13-10-2026) la '
  'respuesta que se da dice de qué lado viene —el de quien la escribe: invitada o quien_invita— y qué '
  'persona la registra —la de la sesión—; (Q-5, 0094) lleva la hora de la transacción en que se da; '
  '(I-19, 0096) se da en plazo; y (I-19, 0098) el lado quien_invita sólo vale en una invitación que la '
  'organización se hizo a sí misma. ADEMÁS, cuando quien escribe no es la organización que invita: '
  '(#368, 0101) con vt.alcance = matching, quien gestiona el matching del desafío sólo pasa una '
  'enviada vencida a expirada, sin tocar ninguna otra columna; y en lo demás (DECISIÓN INTERINA E) '
  'sólo puede ser la invitada, que sólo pasa una invitación enviada a aceptada o rechazada, sobre un '
  'desafío publicado, y sin tocar ninguna otra columna. La dueña que escribe con vt.alcance = '
  'invitacion queda bajo las reglas de la invitada (0100, H1 del CONTRA de #353).';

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
  'respuesta, ni la hora, ni la nota, ni quién la dio, la escriba quien la escriba. Desde la 0100 '
  '(#353, L-214) la organización que invita la LEE con su estado y no la escribe, salvo que sea ella '
  'misma kind = operador (y entonces sin reescribir lo enviado: '
  'collaboration_invitation_sin_reescribir_la_del_operador_dueno); la que se invitó a sí misma la '
  'responde COMO INVITADA, bajo sus reglas. Quien gestiona el matching (#351) la lee y la envía en '
  'nombre de la dueña por sus propias políticas, y desde la 0101 (#368) sólo la actualiza para darla '
  'por vencida cuando su plazo pasó (collaboration_invitation_quien_gestiona_solo_la_vence). El '
  'desafío de una invitación es siempre de la organización que invita (clave compuesta contra challenge).';

-- ---------------------------------------------------------------------------
-- 4. Postcondición. Aborta —y deshace todo— si el mecanismo no quedó como se
--    describe arriba. Lee el catálogo; no lee filas.
-- ---------------------------------------------------------------------------
DO $postcondicion$
DECLARE
  n           int;
  def         text;
  escritoras  text;
  esperadas   constant text :=
    'collaboration_invitation.collaboration_invitation_la_actualiza_el_operador_dueno:w,'
    'collaboration_invitation.collaboration_invitation_la_envia_el_operador_dueno:a,'
    'collaboration_invitation.collaboration_invitation_la_envia_quien_gestiona_el_matching:a,'
    'collaboration_invitation.collaboration_invitation_la_responde_la_invitada:w,'
    'collaboration_invitation.collaboration_invitation_la_vence_quien_gestiona_el_matching:w,'
    'collaboration_invitation.collaboration_invitation_operacion_con_inquilino:*,'
    'match_candidate.match_candidate_lo_decide_el_operador_dueno:w,'
    'match_candidate.match_candidate_lo_decide_quien_gestiona_el_matching:w,'
    'match_candidate.match_candidate_lo_propone_el_operador_dueno:a,'
    'match_candidate.match_candidate_lo_propone_quien_gestiona_el_matching:a,'
    'match_candidate.match_candidate_operacion_con_inquilino:*';
BEGIN
  IF NOT (SELECT c.relrowsecurity AND c.relforcerowsecurity FROM pg_class c
           WHERE c.oid = 'public.collaboration_invitation'::regclass) THEN
    RAISE EXCEPTION '0101: collaboration_invitation no tiene ENABLE y FORCE ROW LEVEL SECURITY';
  END IF;

  -- QUIÉN ESCRIBE, entero (como la 0100): la de la 0100 más UNA, la de vencer.
  SELECT string_agg(c.relname::text || '.' || p.polname::text || ':' || p.polcmd::text, ',' ORDER BY c.relname, p.polname)
    INTO escritoras
    FROM pg_policy p
    JOIN pg_class c ON c.oid = p.polrelid
   WHERE p.polrelid IN ('public.match_candidate'::regclass, 'public.collaboration_invitation'::regclass)
     AND p.polcmd <> 'r';
  IF escritoras IS DISTINCT FROM esperadas THEN
    RAISE EXCEPTION '0101: las políticas que escriben en match_candidate y collaboration_invitation no son las esperadas. Hay: %', escritoras;
  END IF;

  -- La nueva: permisiva, de PUBLIC, de UPDATE, con el alcance de quien
  -- gestiona en las dos mitades, sólo enviada vencida → expirada sin respuesta.
  SELECT count(*) INTO n
    FROM pg_policy p
   WHERE p.polrelid = 'public.collaboration_invitation'::regclass
     AND p.polname = 'collaboration_invitation_la_vence_quien_gestiona_el_matching'
     AND p.polcmd = 'w' AND p.polpermissive AND p.polroles = ARRAY[0]::oid[]
     AND position('vt_organizaciones_cuyo_matching_gestiona' IN pg_get_expr(p.polqual, p.polrelid)) > 0
     AND position('vt_desafio_en_matching_gestionado' IN pg_get_expr(p.polqual, p.polrelid)) > 0
     AND position('''enviada''' IN pg_get_expr(p.polqual, p.polrelid)) > 0
     AND position('expires_at <= now()' IN pg_get_expr(p.polqual, p.polrelid)) > 0
     AND position('vt_organizaciones_cuyo_matching_gestiona' IN pg_get_expr(p.polwithcheck, p.polrelid)) > 0
     AND position('vt_desafio_en_matching_gestionado' IN pg_get_expr(p.polwithcheck, p.polrelid)) > 0
     AND position('''expirada''' IN pg_get_expr(p.polwithcheck, p.polrelid)) > 0
     AND position('expires_at <= now()' IN pg_get_expr(p.polwithcheck, p.polrelid)) > 0
     AND position('responded_at IS NULL' IN pg_get_expr(p.polwithcheck, p.polrelid)) > 0
     AND position('0101' IN COALESCE(obj_description(p.oid, 'pg_policy'), '')) > 0;
  IF n <> 1 THEN
    RAISE EXCEPTION '0101: la política de vencer de quien gestiona no quedó como se describe';
  END IF;

  -- La función: la regla nueva, y lo de la 0098 y el H1 de la 0100 en pie.
  def := pg_get_functiondef('public.collaboration_invitation_la_invitada_solo_responde()'::regprocedure);
  IF position('collaboration_invitation_quien_gestiona_solo_la_vence' IN def) = 0
     OR position('(to_jsonb(NEW) - ''status'') = (to_jsonb(OLD) - ''status'')' IN def) = 0
     OR position('IS DISTINCT FROM ''invitacion''' IN def) = 0
     OR position('collaboration_invitation_solo_responde_la_invitada' IN def) = 0
     OR position('collaboration_invitation_responde_quien_fue_invitada' IN def) = 0 THEN
    RAISE EXCEPTION '0101: collaboration_invitation_la_invitada_solo_responde() no quedó con la regla de #368 sobre la de la 0100';
  END IF;
  -- El operador dueño (EXTRA del CONTRA de #368): lo de la 0100 y lo nuevo.
  def := pg_get_functiondef('public.collaboration_invitation_el_operador_dueno_no_la_reescribe()'::regprocedure);
  IF position('collaboration_invitation_el_operador_dueno_no_la_reescribe' IN def) = 0
     OR position('collaboration_invitation_envio_con_su_hora' IN def) = 0
     OR position('collaboration_invitation_no_vuelve_a_enviada' IN def) = 0
     OR position('collaboration_invitation_solo_vence_lo_vencido' IN def) = 0 THEN
    RAISE EXCEPTION '0101: collaboration_invitation_el_operador_dueno_no_la_reescribe() no quedó con la regla de #368 sobre la de la 0100';
  END IF;
  SELECT count(*) INTO n
    FROM pg_proc p
   WHERE p.oid IN ('public.collaboration_invitation_la_invitada_solo_responde()'::regprocedure,
                   'public.collaboration_invitation_el_operador_dueno_no_la_reescribe()'::regprocedure)
     AND NOT p.prosecdef
     AND p.proconfig @> ARRAY['search_path=pg_catalog, public, pg_temp'];
  IF n <> 2 THEN
    RAISE EXCEPTION '0101: las funciones de disparador deberían ser de invocador y con search_path fijo';
  END IF;
  SELECT count(*) INTO n
    FROM pg_trigger g
   WHERE g.tgrelid = 'public.collaboration_invitation'::regclass
     AND g.tgname = 'collaboration_invitation_sin_reescribir_la_del_operador_dueno'
     AND g.tgfoid = 'public.collaboration_invitation_el_operador_dueno_no_la_reescribe()'::regprocedure
     AND NOT g.tgisinternal AND g.tgenabled = 'O'
     AND (g.tgtype & (1 | 2 | 4 | 16)) = (1 | 2 | 4 | 16);
  IF n <> 1 THEN
    RAISE EXCEPTION '0101: el disparador del operador dueño no está habilitado BEFORE INSERT OR UPDATE por fila';
  END IF;

  -- Su disparador sigue habilitado, BEFORE UPDATE por fila, y es el PRIMERO de
  -- la tabla por orden alfabético (si no, otro rechazaría antes).
  SELECT count(*) INTO n
    FROM pg_trigger g
   WHERE g.tgrelid = 'public.collaboration_invitation'::regclass
     AND g.tgname = 'collaboration_invitation_la_invitada_solo_responde'
     AND NOT g.tgisinternal AND g.tgenabled = 'O'
     AND (g.tgtype & (1 | 2 | 16)) = (1 | 2 | 16);
  IF n <> 1 THEN
    RAISE EXCEPTION '0101: el disparador collaboration_invitation_la_invitada_solo_responde no está habilitado BEFORE UPDATE por fila';
  END IF;
  IF (SELECT min(g.tgname::text COLLATE "C") FROM pg_trigger g
       WHERE g.tgrelid = 'public.collaboration_invitation'::regclass AND NOT g.tgisinternal
         AND (g.tgtype & 2) = 2) IS DISTINCT FROM 'collaboration_invitation_la_invitada_solo_responde' THEN
    RAISE EXCEPTION '0101: hay un disparador BEFORE que corre antes que collaboration_invitation_la_invitada_solo_responde';
  END IF;

  -- Lo que la 0095 comentó en sus siete políticas sigue llevando su «0095».
  SELECT count(*) INTO n
    FROM pg_policy p
   WHERE p.polname LIKE '%quien\_gestiona\_el\_matching'
     AND position('0095' IN COALESCE(obj_description(p.oid, 'pg_policy'), '')) > 0;
  IF n <> 7 THEN
    RAISE EXCEPTION '0101: las siete políticas de la 0095 deberían conservar su comentario; lo conservan %', n;
  END IF;

  -- Los grants de siempre: ni DELETE ni más.
  IF has_table_privilege('vt_app_runtime', 'public.collaboration_invitation', 'DELETE') THEN
    RAISE EXCEPTION '0101: vt_app_runtime tiene DELETE sobre collaboration_invitation';
  END IF;
END
$postcondicion$;

COMMIT;
