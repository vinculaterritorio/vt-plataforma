-- =============================================================================
-- 0025 — Formación continua: el resultado no se reescribe, y no se publica al
--        ecosistema una brecha que habla de otra organización (M08).
--
-- Dos controles que faltaban en 0021 y que el servicio no puede sostener solo.
--
-- ------------------------------- EL RESULTADO NO SE REESCRIBE (RF-008, defecto 1)
--
-- `finalizarParticipacion` respondía 200 las dos veces: la segunda llamada
-- pisaba `result` y `result_note` de la primera, sin conflicto y sin evento de
-- auditoría. La nota original desaparecía y no quedaba ni rastro de que hubiera
-- existido.
--
-- Se prohíbe reescribir, que es lo coherente con el resto del producto: la
-- evidencia no se corrige encima. `audit_event` es append-only (0003:22), un
-- acta de reunión no se reedita, y una participación finalizada es exactamente
-- lo mismo — el registro de que alguien aprobó o reprobó un curso—. Si de
-- verdad estaba mal, se inscribe otra vez y quedan las dos filas con sus fechas,
-- que es lo que permite ver que hubo una corrección.
--
-- Va en un disparador y no en un CHECK porque un CHECK sólo ve la fila nueva:
-- «esta fila está finalizada» es cierto en las dos, la buena y la reescrita. Lo
-- que hay que mirar es el valor ANTERIOR, y eso en PostgreSQL sólo lo ve un
-- disparador (o una política RESTRICTIVE, que dejaría cero filas actualizadas
-- —silencio otra vez— en vez de un error).
--
-- El servicio comprueba antes para devolver un 409 con un mensaje legible. Eso
-- es cortesía; esto es el control. Sin el disparador, cualquier otro camino a la
-- tabla —un endpoint nuevo, un script, el propio servicio dentro de un año—
-- vuelve a perder la nota en silencio.
--
-- ---------------------- COMPARTIR NO ES DELATAR A UN TERCERO (RF-002, defecto 2)
--
-- `training_gap` admite `scope_type='empresa'` con `scope_organization_id`
-- apuntando a CUALQUIER organización, no sólo a la propia. Con
-- `visibility='ecosistema'` eso publicaba al ecosistema entero una brecha que
-- SEÑALA a otra empresa: «Agrícola Las Vegas no sabe hacer trazabilidad». La
-- señalada la veía —la política de lectura del ecosistema se la muestra—, no
-- tenía ninguna ruta para retirarla, y una tercera organización podía agruparla.
--
-- `clusterable` protege a quien REGISTRA la brecha. No protege a la organización
-- de la que habla el dato, que es justo la información comercial que la cabecera
-- de 0021 dice proteger: «quién no sabe hacer qué, y no la decide quien agrupa».
--
-- El control que faltaba: al ecosistema sólo se publica una brecha de la que
-- una es dueña del dato. De sector o de territorio —que no señalan a nadie en
-- particular— o de la propia empresa. Hablar de un tercero se puede seguir
-- registrando, pero se queda dentro de casa (`institucional`), donde ya estaba
-- antes de que a alguien se le ocurriera compartirla.
--
-- CHECK y no servicio: es una condición sobre la fila y nada más, así que el
-- motor la sabe imponer y no hay forma de rodearla.
-- =============================================================================
BEGIN;

-- ---------------------------------------------------------------------------
-- Retirada de lo ya publicado. La CHECK de abajo no valida sola las filas que
-- ya están, y dejarla NOT VALID sería declarar el control y no tenerlo.
--
-- Primero los miembros de grupo: `clusterable` es GENERATED sobre `visibility`,
-- y la foránea compuesta de 0021 apunta a `(id, clusterable)`. Bajar la
-- visibilidad de una brecha agrupada reventaría contra esa foránea. Sacarla del
-- grupo es además lo correcto: el grupo la agrupó porque estaba publicada.
-- ---------------------------------------------------------------------------
DELETE FROM training_gap_cluster_member m
 USING training_gap g
 WHERE m.gap_id = g.id
   AND g.visibility = 'ecosistema'
   AND g.scope_type = 'empresa'
   AND g.scope_organization_id IS DISTINCT FROM g.organization_id;

UPDATE training_gap
   SET visibility = 'institucional', updated_at = now()
 WHERE visibility = 'ecosistema'
   AND scope_type = 'empresa'
   AND scope_organization_id IS DISTINCT FROM organization_id;

ALTER TABLE training_gap
  ADD CONSTRAINT training_gap_ecosistema_no_senala_a_terceros CHECK (
    visibility <> 'ecosistema'
    OR scope_type <> 'empresa'
    OR scope_organization_id = organization_id);

-- ---------------------------------------------------------------------------
-- El resultado no se reescribe.
--
-- Se bloquea TODO UPDATE sobre una fila ya finalizada, no sólo el de `result`:
-- cambiar `person_label` o `completed_on` después es la misma corrección
-- encima por otra puerta.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION training_enrollment_finalizada_no_se_reescribe()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION
    'Esa participación ya está finalizada: el resultado no se reescribe.'
    USING ERRCODE = 'raise_exception';
END;
$$;

DROP TRIGGER IF EXISTS training_enrollment_finalizada_es_final ON training_enrollment;
CREATE TRIGGER training_enrollment_finalizada_es_final
  BEFORE UPDATE ON training_enrollment
  FOR EACH ROW
  WHEN (OLD.status = 'finalizada')
  EXECUTE FUNCTION training_enrollment_finalizada_no_se_reescribe();

COMMIT;
