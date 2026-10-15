-- mover-necesidad-de-organizacion.sql — mueve UNA necesidad, con sus desafíos y
-- sus documentos, a otra organización (#335, OBS-2 del CONTRA de la pieza 2,
-- corregido por el CONTRA de la pieza 4). Runbook de migraciones, «Después de
-- la 0102 y la 0104».
--
-- SÓLO como superusuario o un rol con BYPASSRLS. Medido el 15-10-2026 sobre un
-- clon: como `vt_migrator` sin inquilino, la versión anterior de este paso
-- daba `UPDATE 0` y luego `COMMIT`, sin mover nada (verde falso); con el
-- inquilino de origen, la rechaza el WITH CHECK. Aquí las dos abortan.
--
--   psql "<url del superusuario>/vt" -X -v necesidad=<uuid> -v nueva=<uuid de la organización> \
--        -f docs/operaciones/mover-necesidad-de-organizacion.sql
--
-- Aborta, y no mueve nada, si: quien lo corre no es superusuario ni tiene
-- BYPASSRLS; la necesidad no existe o ya es de esa organización; un ítem de
-- postulación (`funding_application_item.file_id`) apunta a un documento de
-- esa necesidad (#375, OBS-2: se nombran por id; moverlo dejaría el ítem con un
-- documento de otra organización sin que nada avise, porque la 0107 no mira
-- documentos de necesidad y la 0108 sólo mira al escribir el ítem); un
-- entregable tiene por evidencia un documento de esa necesidad (desde la 0108,
-- #375 OBS-1: el UPDATE de file_asset choca con la clave
-- `deliverable_evidencia_misma_organizacion`, 23503); o alguno de los tres
-- UPDATE no tocó exactamente las filas esperadas (1 necesidad, todos sus
-- desafíos y todos sus documentos, contados antes). Qué se hace con esos ítems
-- y esas evidencias (soltarlos, moverlos con la necesidad o no mover) lo
-- decide el dueño; este guion no los toca. El disparador
-- `challenge_quien_revisa_solo_decide` se apaga sólo dentro de la transacción;
-- si algo falla, el ROLLBACK lo deja encendido.
--
-- La historia (audit_event, ai_interaction, field_origin, meeting,
-- knowledge_asset) NO se mueve: es decisión del dueño (I-20, I-25). Se anota
-- en el LEDGER quién lo corrió, cuándo y por qué.
\set ON_ERROR_STOP on
BEGIN;
SELECT set_config('vt_mover.necesidad', :'necesidad', true),
       set_config('vt_mover.nueva', :'nueva', true);
ALTER TABLE challenge DISABLE TRIGGER challenge_quien_revisa_solo_decide;
DO $mover$
DECLARE
  v_necesidad uuid := current_setting('vt_mover.necesidad')::uuid;
  v_nueva     uuid := current_setting('vt_mover.nueva')::uuid;
  v_origen    uuid;
  e_desafios  bigint;
  e_docs      bigint;
  n_items     bigint;
  items       text;
  n_desafios  bigint;
  n_docs      bigint;
  n_need      bigint;
BEGIN
  -- Sin superusuario ni BYPASSRLS, la RLS forzada esconde filas: un UPDATE que
  -- no las ve toca 0 y no falla. Se exige el rol antes de mirar nada.
  IF NOT (SELECT rolsuper OR rolbypassrls FROM pg_roles WHERE rolname = current_user) THEN
    RAISE EXCEPTION 'mover necesidad: % no es superusuario ni tiene BYPASSRLS; con la RLS forzada no vería todas las filas.', current_user;
  END IF;
  SELECT organization_id INTO v_origen FROM need WHERE id = v_necesidad;
  IF v_origen IS NULL THEN RAISE EXCEPTION 'mover necesidad: % no existe.', v_necesidad; END IF;
  IF v_origen = v_nueva THEN RAISE EXCEPTION 'mover necesidad: ya es de %.', v_nueva; END IF;
  SELECT count(*) INTO e_desafios FROM challenge  WHERE need_id = v_necesidad;
  SELECT count(*) INTO e_docs     FROM file_asset WHERE need_id = v_necesidad;

  -- #375 OBS-2: un ítem de postulación que apunta a un documento de esta
  -- necesidad quedaría cruzado sin aviso. Se nombran por id y se aborta.
  SELECT count(*), string_agg(format('ítem %s → documento %s', i.id, i.file_id), '; ' ORDER BY i.id)
    INTO n_items, items
    FROM funding_application_item i JOIN file_asset f ON f.id = i.file_id
   WHERE f.need_id = v_necesidad;
  IF n_items > 0 THEN
    RAISE EXCEPTION USING
      MESSAGE = format('mover necesidad: %s ítem(s) de postulación apuntan a documentos de esta necesidad; moverla los dejaría con un documento de otra organización. No se mueve nada.', n_items),
      DETAIL  = items,
      HINT    = 'Qué se hace con esos ítems lo decide el dueño (#375).';
  END IF;

  WITH d AS (UPDATE challenge  SET organization_id = v_nueva WHERE need_id = v_necesidad RETURNING 1),
       f AS (UPDATE file_asset SET organization_id = v_nueva WHERE need_id = v_necesidad RETURNING 1),
       n AS (UPDATE need       SET organization_id = v_nueva WHERE id = v_necesidad RETURNING 1)
  SELECT (SELECT count(*) FROM d), (SELECT count(*) FROM f), (SELECT count(*) FROM n)
    INTO n_desafios, n_docs, n_need;

  IF n_need <> 1 OR n_desafios <> e_desafios OR n_docs <> e_docs THEN
    RAISE EXCEPTION 'mover necesidad: se movieron % necesidad(es), % de % desafío(s) y % de % documento(s); se esperaba 1, todos y todos. No se mueve nada.',
      n_need, n_desafios, e_desafios, n_docs, e_docs;
  END IF;
  RAISE NOTICE 'mover necesidad %: de % a %; % desafío(s) y % documento(s).', v_necesidad, v_origen, v_nueva, n_desafios, n_docs;
END
$mover$;
ALTER TABLE challenge ENABLE TRIGGER challenge_quien_revisa_solo_decide;
COMMIT;
