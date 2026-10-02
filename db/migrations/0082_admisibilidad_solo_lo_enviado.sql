-- 0082_admisibilidad_solo_lo_enviado.sql
--
-- La 0081 dice: «ENVIAR A REVISIÓN ES UN ACTO EXPLÍCITO DE COMPARTIR con quien
-- revisa. Desde ese momento, y sólo desde ese momento…». Su condición de
-- lectura, en cambio, era `status <> 'draft'`, y eso no es lo mismo: el ciclo
-- (0036) tiene la arista `draft -> closed`, «se abandona el borrador».
--
-- Medido el 02-10-2026 sobre una base construida desde las 69 migraciones, como
-- `vt_app_runtime`: una empresa crea un desafío con su necesidad de origen y un
-- documento, NO lo envía nunca y lo cierra. La Secretaría Técnica, con el
-- alcance declarado, lee 1 desafío, 1 necesidad y 1 documento. La pantalla
-- promete «Al enviarlo, la Secretaría Técnica podrá leer…»: ese camino comparte
-- sin envío.
--
-- El mismo defecto tiene una segunda puerta: la revisora pide antecedentes, el
-- desafío vuelve a `draft`, su dueña lo REESCRIBE (un borrador se edita) y lo
-- abandona. Lo reescrito nadie lo envió, y `status <> 'draft'` lo entregaba.
--
-- Requisitos: VT-M03-RF-004 (revisión de admisibilidad), VT-M03-RF-005 (pedir
-- antecedentes), VT-M03-RF-008 (P0, confidencialidad), VT-M03-RF-010 (cierre),
-- VT-SEC-TEN-001/004 (aislamiento).
--
-- ─── DECISIÓN INTERINA (supervisor, 02-10-2026), A RATIFICAR POR EL DUEÑO ────
-- De las lecturas posibles se toma LA MÁS PROTECTORA:
--
--   Quien revisa la admisibilidad sólo lee un desafío —y su necesidad de
--   origen y sus documentos— que tiene un ENVÍO VIGENTE: su dueña lo envió a
--   revisión y desde entonces no volvió a borrador.
--
--   · enviado y en revisión ................................ se lee
--   · admitido, publicado .................................. se lee
--   · inadmisible (lo cerró la revisora) ................... se lee
--   · enviado y cerrado después por su dueña ............... se lee
--   · borrador .............................................. NO (como en la 0081)
--   · borrador cerrado sin haberlo enviado nunca ........... NO (el defecto)
--   · devuelto con antecedentes y cerrado sin reenviar ..... NO (la 2.ª puerta)
--
-- La última fila es la que el dueño puede querer distinta: ese desafío SÍ se
-- envió una vez y la revisora ya lo leyó entonces. Si se prefiere «enviado
-- alguna vez», basta con que el disparador de abajo deje de borrar el sello en
-- `submitted -> draft` (y retirar la mitad `status <> 'draft' OR …` del CHECK);
-- la política ya exige además `status <> 'draft'`.
--
-- ─── EL MECANISMO: UN SELLO QUE PONE EL MOTOR ───────────────────────────────
-- `challenge.submitted_at`: la hora del envío vigente, o NULL si no lo hay.
-- Origen documental: VT-M03-RF-004 y VT-M03-RF-008, por esta decisión interina.
--
-- Por qué una columna y no una condición sobre lo que ya había: no es exacta.
-- Un cerrado con `reviewed_at` nulo puede ser un borrador abandonado (nunca
-- enviado), un enviado que su dueña retiró, o un inadmisible —que no escribe
-- `reviewed_at`, sólo `closed_by`—; y `closed_by <> created_by` tampoco los
-- separa, porque un borrador lo puede cerrar otra persona de la misma
-- organización. Lo único que lo sabe es la bitácora, y quien revisa no lee la
-- bitácora ajena (0081, a propósito).
--
-- Por qué lo escribe un disparador y no el servicio: es la regla de la 0036,
-- «lo que compara con el estado anterior no se deja al servicio, porque el
-- servicio se olvida y el motor no». Si lo escribiera `enviarARevision`, un
-- envío por cualquier otro camino (las suites SQL lo hacen con un UPDATE a
-- secas) dejaría un desafío `submitted` que la revisora no ve. El API no cambia
-- ni una línea, y su respuesta tampoco: el controlador no publica la columna.
--
--   draft -> submitted ........ submitted_at := now()
--   submitted -> draft ........ submitted_at := NULL  (el envío deja de estar vigente)
--   cualquier otra escritura .. no lo puede tocar: ni la dueña ni quien revisa
--
-- Y un CHECK que el motor valida sobre la tabla entera, sin RLS de por medio:
-- lo que está enviado, admitido o publicado LLEVA sello, y un borrador no.
--
-- ─── LAS FILAS QUE YA EXISTEN ───────────────────────────────────────────────
-- Esta migración la aplica `vt_migrator`, que no es superusuario ni tiene
-- BYPASSRLS, y `challenge` y `audit_event` llevan FORCE ROW LEVEL SECURITY: un
-- UPDATE a secas afectaría a CERO filas sin quejarse (es lo que la 0036 midió
-- con su preflight). Por eso el relleno recorre las organizaciones y fija el
-- inquilino de cada una en la transacción: pasa POR las políticas, no las
-- salta. Y si aun así se dejara alguna fila enviada sin sello, el CHECK de
-- después aborta la migración entera en vez de dejarla invisible.
--
-- Qué se rellena, con lo que la base ya sabe:
--   · `submitted`, `admissible`, `published`: tienen envío vigente por
--     definición del grafo (a `submitted` sólo se llega enviando).
--   · `closed`: lo tiene si se cerró DESDE un estado enviado. Lo dice la fila
--     (`sent_to_matching_at`, o una admisión posterior a la última solicitud de
--     antecedentes) o lo dice su último evento de cierre en la bitácora
--     (`ChallengeRejected`, o `ChallengeClosed` con `from` distinto de `draft`).
--   · Lo que no consta, no se comparte: queda NULL. Es el fallo seguro; la
--     dueña lo sigue leyendo igual.
--
-- La HORA de las filas anteriores a esta migración es la del último evento
-- `ChallengeSubmitted` de la bitácora. Si no hay evento (filas sembradas o
-- anteriores a la bitácora del ciclo), se toma la primera constancia posterior
-- al envío que la fila conserva —`updated_at` si sigue en revisión, si no
-- `reviewed_at`, `closed_at`—: es una COTA SUPERIOR, no la hora exacta, y sólo
-- se usa como «hay envío vigente». Ninguna ruta del API la publica.
--
-- El relleno apaga, DENTRO de esta transacción, el disparador del ciclo: la
-- 0036 declara inmutable un desafío cerrado y sellar los cerrados es
-- justamente escribirlos. `ALTER TABLE` toma un bloqueo que nadie más atraviesa
-- hasta el COMMIT, y si algo falla el ROLLBACK lo deja encendido.
--
-- ─── LO QUE NO SE HACE ──────────────────────────────────────────────────────
-- Ni SECURITY DEFINER, ni BYPASSRLS, ni `USING (true)`, ni un GRANT nuevo. Las
-- funciones son de INVOCADOR. Ninguna tabla nueva y ningún cambio de RLS de
-- tabla: la huella RLS no cambia. No se toca `schema_migration`. No se toca
-- nada más de la 0081: quién revisa, el alcance declarado, la escritura de la
-- decisión, el disparador que protege el contenido y la bitácora quedan igual.
-- La rama de un instante (`= now()`) que hace posible «pedir antecedentes» se
-- conserva palabra por palabra.
--
-- ─── CÓMO SE REVIERTE ───────────────────────────────────────────────────────
-- (a) Sólo la regla, dejando el sello (no pierde datos): volver a ejecutar la
--     0081 entera —es idempotente— restaura la política
--     `challenge_lo_lee_quien_revisa_admisibilidad` y las funciones
--     `vt_desafio_en_revision` y `vt_necesidad_en_revision` con `status <> 'draft'`.
-- (b) Además, retirar el sello:
--       DROP TRIGGER IF EXISTS challenge_sella_el_envio ON challenge;
--       DROP FUNCTION IF EXISTS challenge_sella_el_envio();
--       ALTER TABLE challenge DROP CONSTRAINT IF EXISTS challenge_envio_sellado;
--       ALTER TABLE challenge DROP COLUMN IF EXISTS submitted_at;
--     (b) sin (a) no se puede: la política y las dos funciones leen la columna.
--
-- Idempotente: ADD COLUMN IF NOT EXISTS, DROP … IF EXISTS, CREATE OR REPLACE, y
-- el relleno sólo escribe donde el sello es NULL.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. El sello.
-- ---------------------------------------------------------------------------
ALTER TABLE challenge ADD COLUMN IF NOT EXISTS submitted_at timestamptz;

COMMENT ON COLUMN challenge.submitted_at IS
  'Hora del envío VIGENTE a revisión de admisibilidad, o NULL si no lo hay (borrador, o cerrado '
  'sin enviar). Lo pone y lo quita el disparador challenge_sella_el_envio; nadie lo escribe a '
  'mano. Es lo que autoriza a leer a quien revisa (0082, DECISIÓN INTERINA del 02-10-2026). En '
  'filas anteriores a la 0082 sin evento ChallengeSubmitted es una cota superior, no la hora exacta.';

-- Si esta migración se vuelve a ejecutar, el relleno no puede tropezar con el
-- disparador que ella misma creó.
DROP TRIGGER IF EXISTS challenge_sella_el_envio ON challenge;
ALTER TABLE challenge DROP CONSTRAINT IF EXISTS challenge_envio_sellado;

-- ---------------------------------------------------------------------------
-- 2. Las filas que ya existen. Ver la nota larga de la cabecera.
-- ---------------------------------------------------------------------------
ALTER TABLE challenge DISABLE TRIGGER challenge_el_ciclo_lo_manda_el_motor;

DO $relleno$
DECLARE
  org record;
BEGIN
  FOR org IN SELECT id FROM organization LOOP
    PERFORM set_config('vt.organization_id', org.id::text, true);

    UPDATE challenge c
       SET submitted_at = COALESCE(
             b.ultimo_envio,
             CASE WHEN c.status = 'submitted' THEN c.updated_at END,
             c.reviewed_at,
             c.closed_at,
             c.updated_at)
      FROM (
        SELECT c0.id,
               (SELECT max(a.occurred_at)
                  FROM audit_event a
                 WHERE a.organization_id = c0.organization_id
                   AND a.subject_type = 'challenge'
                   AND a.subject_id = c0.id
                   AND a.event_type = 'ChallengeSubmitted') AS ultimo_envio,
               -- El ÚLTIMO evento de cierre: un cerrado no se vuelve a mover.
               (SELECT CASE
                         WHEN a.event_type = 'ChallengeRejected' THEN true
                         ELSE a.detail ->> 'from' IN ('submitted', 'admissible', 'published')
                       END
                  FROM audit_event a
                 WHERE a.organization_id = c0.organization_id
                   AND a.subject_type = 'challenge'
                   AND a.subject_id = c0.id
                   AND a.event_type IN ('ChallengeRejected', 'ChallengeClosed')
                 ORDER BY a.occurred_at DESC, a.id DESC
                 LIMIT 1) AS cerrado_desde_enviado
          FROM challenge c0
         WHERE c0.organization_id = org.id
      ) b
     WHERE c.id = b.id
       AND c.organization_id = org.id
       AND c.submitted_at IS NULL
       AND (   c.status IN ('submitted', 'admissible', 'published')
            OR (c.status = 'closed'
                AND (   c.sent_to_matching_at IS NOT NULL
                     -- Admitido después de la última solicitud de antecedentes
                     -- (pedir antecedentes escribe las dos horas iguales).
                     OR (c.reviewed_at IS NOT NULL
                         AND (c.info_requested_at IS NULL OR c.reviewed_at > c.info_requested_at))
                     OR b.cerrado_desde_enviado IS TRUE)));
  END LOOP;

  -- La transacción no se queda con el inquilino de la última organización.
  PERFORM set_config('vt.organization_id', '', true);
END
$relleno$;

ALTER TABLE challenge ENABLE TRIGGER challenge_el_ciclo_lo_manda_el_motor;

-- ---------------------------------------------------------------------------
-- 3. La coherencia del sello, en el motor. La validación recorre la tabla
--    entera sin RLS: si el relleno se dejó una fila enviada, la migración
--    aborta aquí en vez de dejar un desafío en revisión que nadie puede revisar.
-- ---------------------------------------------------------------------------
ALTER TABLE challenge ADD CONSTRAINT challenge_envio_sellado CHECK (
  (status <> ALL (ARRAY['submitted', 'admissible', 'published']) OR submitted_at IS NOT NULL)
  AND (status <> 'draft' OR submitted_at IS NULL)
);

CREATE OR REPLACE FUNCTION challenge_sella_el_envio()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- Una fila que nace ya enviada (una semilla, una restauración) nace
    -- sellada. Un borrador con sello lo rechaza el CHECK; un cerrado conserva
    -- lo que traiga: sin sello, nadie más lo lee.
    IF NEW.status IN ('submitted', 'admissible', 'published') AND NEW.submitted_at IS NULL THEN
      NEW.submitted_at := now();
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.status = 'submitted' AND OLD.status IS DISTINCT FROM 'submitted' THEN
    -- Se envía a revisión: el acto explícito de compartir.
    NEW.submitted_at := now();
  ELSIF NEW.status = 'draft' AND OLD.status IS DISTINCT FROM 'draft' THEN
    -- Se piden antecedentes: vuelve a ser sólo de su organización, y lo que
    -- escriba desde ahora no lo ha enviado nadie.
    NEW.submitted_at := NULL;
  ELSIF NEW.submitted_at IS DISTINCT FROM OLD.submitted_at THEN
    RAISE EXCEPTION
      'El sello de envío a revisión lo pone el sistema cuando el desafío se envía: no se '
      'escribe ni se borra a mano.'
      USING ERRCODE = 'raise_exception';
  END IF;
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION challenge_sella_el_envio() IS
  'Pone challenge.submitted_at al enviar a revisión, lo quita al devolver a borrador y rechaza '
  'cualquier otra escritura de la columna (0082).';

-- Por orden alfabético corre DESPUÉS de `challenge_el_ciclo_lo_manda_el_motor`
-- y de `challenge_quien_revisa_solo_decide`: sólo sella transiciones que el
-- grafo y la 0081 ya dieron por buenas.
CREATE TRIGGER challenge_sella_el_envio
  BEFORE INSERT OR UPDATE ON challenge
  FOR EACH ROW
  EXECUTE FUNCTION challenge_sella_el_envio();

-- ---------------------------------------------------------------------------
-- 4. Las tres condiciones de lectura de la 0081, ahora sobre el envío vigente.
--    Mismo cuerpo que en la 0081 más `submitted_at IS NOT NULL`.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION vt_desafio_en_revision(p_challenge_id uuid, p_organization_id uuid)
RETURNS boolean
LANGUAGE plpgsql STABLE AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1
      FROM challenge c
     WHERE c.id = p_challenge_id
       AND c.organization_id = p_organization_id
       AND c.status <> 'draft'
       AND c.submitted_at IS NOT NULL
       AND c.organization_id = ANY (vt_organizaciones_en_revision()));
END
$$;

COMMENT ON FUNCTION vt_desafio_en_revision(uuid, uuid) IS
  '¿Es un desafío con envío vigente (no borrador, y sellado al enviarse) de una organización que '
  'el inquilino revisa? Autoridad de lectura de los documentos del propio desafío (0081, 0082).';

CREATE OR REPLACE FUNCTION vt_necesidad_en_revision(p_need_id uuid, p_organization_id uuid)
RETURNS boolean
LANGUAGE plpgsql STABLE AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1
      FROM challenge c
     WHERE c.need_id = p_need_id
       AND c.organization_id = p_organization_id
       AND c.status <> 'draft'
       AND c.submitted_at IS NOT NULL
       AND c.organization_id = ANY (vt_organizaciones_en_revision()));
END
$$;

COMMENT ON FUNCTION vt_necesidad_en_revision(uuid, uuid) IS
  '¿Es la necesidad de origen de un desafío con envío vigente que el inquilino revisa? Autoridad '
  'de lectura de la necesidad y de sus documentos (0081, 0082).';

-- La segunda rama es la de la 0081, sin tocar: dentro de la transacción que
-- pide antecedentes, la fila NUEVA (ya `draft`, ya sin sello) tiene que pasar
-- la política de lectura para que el UPDATE … RETURNING sea posible.
DROP POLICY IF EXISTS challenge_lo_lee_quien_revisa_admisibilidad ON challenge;
CREATE POLICY challenge_lo_lee_quien_revisa_admisibilidad ON challenge
  FOR SELECT
  USING (
    organization_id = ANY ((SELECT vt_organizaciones_en_revision())::uuid[])
    AND ((status <> 'draft' AND submitted_at IS NOT NULL)
         OR (info_requested_at = now()
             AND reviewed_at = now()
             AND reviewed_by = vt_current_identity()))
  );

COMMENT ON TABLE challenge IS
  'Desafío (VT-ES-0018). RLS forzada: es de su organización (0003). Desde la 0081, y sólo si el '
  'API declara vt.alcance = admisibilidad, la organización que revisa (INTERINA: kind = operador, '
  'misma región si ambas la declaran) LEE los que tienen un envío vigente (INTERINA 0082: '
  'submitted_at no nulo; un borrador cerrado sin enviar no se comparte) y DECIDE sobre los '
  'enviados; el disparador challenge_quien_revisa_solo_decide impide que toque el contenido o la '
  'dueña, y challenge_sella_el_envio que nadie escriba el sello a mano.';

COMMIT;
