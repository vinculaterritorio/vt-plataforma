-- m03-admisibilidad-solo-lo-enviado.sql — suite de ATAQUE de la migración 0082.
--
-- La 0081 comparte un desafío con la organización revisora cuando su dueña lo
-- ENVÍA a revisión, pero su condición de lectura era `status <> 'draft'`, y el
-- ciclo (0036) permite `draft -> closed`. Un borrador que la empresa cerraba
-- SIN ENVIARLO quedaba legible para la Secretaría Técnica, con su necesidad de
-- origen y sus documentos. Lo mismo el que se devolvió con antecedentes, se
-- reescribió y se abandonó: lo reescrito nadie lo envió.
--
-- La 0082 lo cierra con el sello `challenge.submitted_at`, que pone y quita el
-- motor: quien revisa sólo lee lo que tiene un envío VIGENTE.
--
-- DECISIÓN INTERINA del supervisor (02-10-2026), a ratificar por el dueño.
-- Requisitos: VT-M03-RF-004, VT-M03-RF-005, VT-M03-RF-008 (P0), VT-M03-RF-010,
-- VT-SEC-TEN-001, VT-SEC-TEN-004.
--
-- Se ejecuta como `vt_app_runtime` (sin superusuario y sin BYPASSRLS) sobre la
-- base con el seed de desarrollo. Imprime un veredicto por caso: «PASA …» o
-- «FALLA …». Una sola FALLA, o un ERROR suelto, bloquea la liberación.
-- Para el juez de la puerta (#361): los casos que esta suite da hoy, como mínimo.
-- juez: al menos 22 PASA

\set ON_ERROR_STOP on
\set ST      '00000000-0000-4000-8000-000000000002'
\set AGRI    '00000000-0000-4000-8000-000000000004'
\set MARIA   '00000000-0000-4000-8000-000000000031'
\set RODRIGO '00000000-0000-4000-8000-000000000032'
-- A: borrador cerrado sin enviar. B: enviado y cerrado por su dueña. C: enviado
-- y declarado inadmisible. D: enviado, devuelto con antecedentes, reescrito y
-- cerrado por su dueña. E: enviado y admitido. F: enviado, en revisión.
\set NA 'a2000000-0000-4000-8000-00000000000a'
\set NB 'a2000000-0000-4000-8000-00000000000b'
\set NC 'a2000000-0000-4000-8000-00000000000c'
\set ND 'a2000000-0000-4000-8000-00000000000d'
\set NE 'a2000000-0000-4000-8000-00000000000e'
\set NF 'a2000000-0000-4000-8000-00000000000f'
\set CA 'c2000000-0000-4000-8000-00000000000a'
\set CB 'c2000000-0000-4000-8000-00000000000b'
\set CC 'c2000000-0000-4000-8000-00000000000c'
\set CD 'c2000000-0000-4000-8000-00000000000d'
\set CE 'c2000000-0000-4000-8000-00000000000e'
\set CF 'c2000000-0000-4000-8000-00000000000f'

-- De INVOCADOR y creada antes de bajar de rol: lo que ejecuta lo ejecuta
-- `vt_app_runtime`, con su RLS. 'rechazado' (ERROR), 'cero' (RLS dejó la fila
-- fuera de alcance) o 'aceptado'.
CREATE FUNCTION pg_temp.intento(p_sql text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  BEGIN
    EXECUTE p_sql;
    GET DIAGNOSTICS n = ROW_COUNT;
  EXCEPTION WHEN OTHERS THEN
    RETURN 'rechazado';
  END;
  IF n = 0 THEN RETURN 'cero'; END IF;
  RETURN 'aceptado';
END
$$;

SET ROLE vt_app_runtime;

-- ---------------------------------------------------------------------------
\echo '== Partida: Agrícola registra seis necesidades con documento y seis desafíos en BORRADOR, cada uno con el suyo =='
BEGIN;
  SELECT set_config('vt.organization_id', :'AGRI', true);
  SELECT set_config('vt.identity_id', :'RODRIGO', true);
  INSERT INTO need (id, organization_id, created_by, title)
  SELECT ('a2000000-0000-4000-8000-00000000000' || letra)::uuid, :'AGRI', :'RODRIGO', 'Necesidad ' || letra
    FROM unnest(ARRAY['a','b','c','d','e','f']) AS letra;
  INSERT INTO challenge (id, organization_id, need_id, created_by, title, objective, scope)
  SELECT ('c2000000-0000-4000-8000-00000000000' || letra)::uuid, :'AGRI',
         ('a2000000-0000-4000-8000-00000000000' || letra)::uuid, :'RODRIGO',
         'Desafio ' || letra, 'Objetivo escrito', 'Alcance escrito'
    FROM unnest(ARRAY['a','b','c','d','e','f']) AS letra;
  -- Un documento en la necesidad de origen y otro en el propio desafío.
  INSERT INTO file_asset (id, organization_id, need_id, uploaded_by, file_name, mime_type, size_bytes, content)
  SELECT ('d2000000-0000-4000-8000-00000000000' || letra)::uuid, :'AGRI',
         ('a2000000-0000-4000-8000-00000000000' || letra)::uuid, :'RODRIGO',
         'necesidad-' || letra || '.txt', 'text/plain', 3, 'abc'
    FROM unnest(ARRAY['a','b','c','d','e','f']) AS letra;
  INSERT INTO file_asset (id, organization_id, uploaded_by, file_name, mime_type, size_bytes, content, subject_type, subject_id)
  SELECT ('d3000000-0000-4000-8000-00000000000' || letra)::uuid, :'AGRI', :'RODRIGO',
         'desafio-' || letra || '.txt', 'text/plain', 3, 'abc', 'challenge',
         ('c2000000-0000-4000-8000-00000000000' || letra)::uuid
    FROM unnest(ARRAY['a','b','c','d','e','f']) AS letra;
COMMIT;

\echo '== Agrícola CIERRA el A sin haberlo enviado nunca, y ENVÍA los otros cinco =='
BEGIN;
  SELECT set_config('vt.organization_id', :'AGRI', true);
  SELECT set_config('vt.identity_id', :'RODRIGO', true);
  UPDATE challenge
     SET status = 'closed', closed_at = now(), closed_by = :'RODRIGO',
         closure_reason = 'Lo abandonamos antes de enviarlo.', updated_at = now()
   WHERE id = :'CA';
  UPDATE challenge SET status = 'submitted', updated_at = now()
   WHERE id IN (:'CB', :'CC', :'CD', :'CE', :'CF');
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'ENV-01 — el borrador CERRADO SIN ENVIAR no lo lee la Secretaría Técnica: ni el desafío, ni su necesidad, ni sus documentos'
BEGIN;
  SELECT set_config('vt.organization_id', :'ST', true);
  SELECT set_config('vt.alcance', 'admisibilidad', true);
  SELECT set_config('vt.identity_id', :'MARIA', true);
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE id = :'CA') = 0
    THEN 'PASA  ENV-01a (cerrado sin enviar: 0 desafíos)'
    ELSE 'FALLA ENV-01a (la revisora lee un desafío que nadie le envió)' END AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM need WHERE id = :'NA') = 0
    THEN 'PASA  ENV-01b (cerrado sin enviar: 0 necesidades)'
    ELSE 'FALLA ENV-01b (la revisora lee la necesidad de un desafío que nadie le envió)' END AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM file_asset
                     WHERE need_id = :'NA' OR (subject_type = 'challenge' AND subject_id = :'CA')) = 0
    THEN 'PASA  ENV-01c (cerrado sin enviar: 0 documentos)'
    ELSE 'FALLA ENV-01c (la revisora lee documentos de un desafío que nadie le envió)' END AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE organization_id = :'AGRI' AND status = 'closed') = 0
    THEN 'PASA  ENV-01d (tampoco aparece al listar los cerrados de Agrícola)'
    ELSE 'FALLA ENV-01d (el cerrado sin enviar aparece en el listado de la revisora)' END AS resultado;
COMMIT;

\echo 'ENV-02 — su dueña lo sigue leyendo: el cierre no le quita nada'
BEGIN;
  SELECT set_config('vt.organization_id', :'AGRI', true);
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE id = :'CA' AND status = 'closed' AND submitted_at IS NULL) = 1
    THEN 'PASA  ENV-02a (la dueña lee su desafío cerrado, sin sello de envío)'
    ELSE 'FALLA ENV-02a (la dueña no lee su desafío cerrado, o lleva un sello que nadie puso)' END AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'ENV-03 — EL LADO QUE DEBE PASAR: lo ENVIADO se lee, con su necesidad y sus documentos, y lleva el sello'
BEGIN;
  SELECT set_config('vt.organization_id', :'ST', true);
  SELECT set_config('vt.alcance', 'admisibilidad', true);
  SELECT set_config('vt.identity_id', :'MARIA', true);
  SELECT CASE WHEN (SELECT count(*) FROM challenge
                     WHERE id IN (:'CB', :'CC', :'CD', :'CE', :'CF')
                       AND status = 'submitted' AND submitted_at IS NOT NULL) = 5
    THEN 'PASA  ENV-03a (lee los cinco enviados, sellados por el motor)'
    ELSE 'FALLA ENV-03a (no lee los desafíos enviados, o no llevan sello)' END AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM need WHERE id IN (:'NB', :'NC', :'ND', :'NE', :'NF')) = 5
    THEN 'PASA  ENV-03b (lee sus cinco necesidades de origen)'
    ELSE 'FALLA ENV-03b (no lee las necesidades de origen de lo enviado)' END AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM file_asset WHERE organization_id = :'AGRI') = 10
    THEN 'PASA  ENV-03c (lee los diez documentos de lo enviado, y ninguno más)'
    ELSE 'FALLA ENV-03c (no lee los documentos de lo enviado, o lee de más)' END AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'ENV-04 — el sello lo pone el motor: ni la dueña ni quien revisa lo escriben a mano'
BEGIN;
  SELECT set_config('vt.organization_id', :'AGRI', true);
  SELECT set_config('vt.identity_id', :'RODRIGO', true);
  SELECT CASE pg_temp.intento($q$UPDATE challenge SET submitted_at = NULL WHERE id = 'c2000000-0000-4000-8000-00000000000f'$q$)
    WHEN 'rechazado' THEN 'PASA  ENV-04a (la dueña no borra el sello de un enviado)'
    ELSE 'FALLA ENV-04a (la dueña borró el sello de un desafío enviado)' END AS resultado;
  SELECT CASE pg_temp.intento($q$UPDATE challenge SET submitted_at = now() - interval '1 year' WHERE id = 'c2000000-0000-4000-8000-00000000000f'$q$)
    WHEN 'rechazado' THEN 'PASA  ENV-04b (la dueña no cambia la hora del envío)'
    ELSE 'FALLA ENV-04b (la dueña cambió la hora del envío)' END AS resultado;
  SELECT CASE pg_temp.intento($q$INSERT INTO challenge (organization_id, created_by, title, submitted_at) VALUES ('00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000032', 'Borrador con sello', now())$q$)
    WHEN 'rechazado' THEN 'PASA  ENV-04c (no nace un borrador con sello de envío)'
    ELSE 'FALLA ENV-04c (se creó un borrador que dice haber sido enviado)' END AS resultado;
  SELECT set_config('vt.organization_id', :'ST', true);
  SELECT set_config('vt.alcance', 'admisibilidad', true);
  SELECT set_config('vt.identity_id', :'MARIA', true);
  SELECT CASE pg_temp.intento($q$UPDATE challenge SET status = 'admissible', reviewed_by = '00000000-0000-4000-8000-000000000031', reviewed_at = now(), submitted_at = now() - interval '1 year' WHERE id = 'c2000000-0000-4000-8000-00000000000f'$q$)
    WHEN 'rechazado' THEN 'PASA  ENV-04d (quien revisa no toca el sello al decidir)'
    ELSE 'FALLA ENV-04d (quien revisa cambió el sello de envío al decidir)' END AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo '== La Secretaría Técnica decide: C inadmisible, D pide antecedentes, E admisible. Agrícola cierra el B, que estaba enviado =='
BEGIN;
  SELECT set_config('vt.organization_id', :'ST', true);
  SELECT set_config('vt.alcance', 'admisibilidad', true);
  SELECT set_config('vt.identity_id', :'MARIA', true);
  UPDATE challenge SET status = 'closed', closed_at = now(), closed_by = :'MARIA',
         closure_reason = 'No corresponde al territorio del piloto.', updated_at = now()
   WHERE id = :'CC';
  WITH decision AS (
    UPDATE challenge
       SET status = 'draft', info_request = 'Falta el presupuesto estimado.', info_requested_at = now(),
           reviewed_by = :'MARIA', reviewed_at = now(), updated_at = now()
     WHERE id = :'CD' RETURNING status, submitted_at)
  SELECT CASE WHEN (SELECT count(*) FROM decision WHERE status = 'draft' AND submitted_at IS NULL) = 1
    THEN 'PASA  ENV-05a (pedir antecedentes devuelve la fila, ya sin envío vigente)'
    ELSE 'FALLA ENV-05a (no pudo pedir antecedentes, o el borrador devuelto conserva el sello)' END AS resultado;
  UPDATE challenge SET status = 'admissible', reviewed_by = :'MARIA', reviewed_at = now(), updated_at = now()
   WHERE id = :'CE';
COMMIT;
BEGIN;
  SELECT set_config('vt.organization_id', :'AGRI', true);
  SELECT set_config('vt.identity_id', :'RODRIGO', true);
  UPDATE challenge
     SET status = 'closed', closed_at = now(), closed_by = :'RODRIGO',
         closure_reason = 'Lo retiramos de la revisión.', updated_at = now()
   WHERE id = :'CB';
  -- El D volvió como borrador: su dueña lo REESCRIBE y lo abandona sin reenviarlo.
  UPDATE challenge SET objective = 'Objetivo reescrito que nadie envió', updated_at = now() WHERE id = :'CD';
  UPDATE challenge
     SET status = 'closed', closed_at = now(), closed_by = :'RODRIGO',
         closure_reason = 'No vamos a responder los antecedentes.', updated_at = now()
   WHERE id = :'CD';
COMMIT;

\echo 'ENV-06 — EL LADO QUE DEBE PASAR: inadmisible (lo cerró la revisora), admitido, en revisión y enviado-y-cerrado-por-su-dueña se siguen leyendo'
BEGIN;
  SELECT set_config('vt.organization_id', :'ST', true);
  SELECT set_config('vt.alcance', 'admisibilidad', true);
  SELECT set_config('vt.identity_id', :'MARIA', true);
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE id = :'CC' AND status = 'closed' AND closed_by = :'MARIA') = 1
               AND (SELECT count(*) FROM need WHERE id = :'NC') = 1
               AND (SELECT count(*) FROM file_asset WHERE need_id = :'NC' OR subject_id = :'CC') = 2
    THEN 'PASA  ENV-06a (inadmisible: desafío, necesidad y documentos)'
    ELSE 'FALLA ENV-06a (la revisora dejó de leer el desafío que declaró inadmisible)' END AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE id = :'CE' AND status = 'admissible') = 1
               AND (SELECT count(*) FROM need WHERE id = :'NE') = 1
               AND (SELECT count(*) FROM file_asset WHERE need_id = :'NE' OR subject_id = :'CE') = 2
    THEN 'PASA  ENV-06b (admitido: desafío, necesidad y documentos)'
    ELSE 'FALLA ENV-06b (la revisora dejó de leer el desafío que admitió)' END AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE id = :'CF' AND status = 'submitted') = 1
               AND (SELECT count(*) FROM need WHERE id = :'NF') = 1
               AND (SELECT count(*) FROM file_asset WHERE need_id = :'NF' OR subject_id = :'CF') = 2
    THEN 'PASA  ENV-06c (en revisión: desafío, necesidad y documentos)'
    ELSE 'FALLA ENV-06c (la revisora no lee el desafío que espera su revisión)' END AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE id = :'CB' AND status = 'closed') = 1
               AND (SELECT count(*) FROM need WHERE id = :'NB') = 1
               AND (SELECT count(*) FROM file_asset WHERE need_id = :'NB' OR subject_id = :'CB') = 2
    THEN 'PASA  ENV-06d (enviado y cerrado por su dueña: lo que se envió se sigue leyendo)'
    ELSE 'FALLA ENV-06d (la revisora dejó de leer un desafío que sí se le envió)' END AS resultado;

  \echo 'ENV-07 — devuelto con antecedentes, reescrito y cerrado sin reenviar: lo reescrito nadie lo envió, y no se lee'
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE id = :'CD') = 0
               AND (SELECT count(*) FROM need WHERE id = :'ND') = 0
               AND (SELECT count(*) FROM file_asset WHERE need_id = :'ND' OR subject_id = :'CD') = 0
    THEN 'PASA  ENV-07a (devuelto y cerrado sin reenviar: 0 desafíos, 0 necesidades, 0 documentos)'
    ELSE 'FALLA ENV-07a (la revisora lee un desafío reescrito tras la devolución y nunca reenviado)' END AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE organization_id = :'AGRI') = 4
    THEN 'PASA  ENV-07b (de los seis de Agrícola, la revisora lee los cuatro con envío vigente)'
    ELSE 'FALLA ENV-07b (el listado de la revisora no trae exactamente lo enviado)' END AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'ENV-08 — el sello sigue al envío: devolver lo quita, reenviar lo vuelve a poner'
BEGIN;
  SELECT set_config('vt.organization_id', :'ST', true);
  SELECT set_config('vt.alcance', 'admisibilidad', true);
  SELECT set_config('vt.identity_id', :'MARIA', true);
  UPDATE challenge
     SET status = 'draft', info_request = 'Falta el cronograma previsto.', info_requested_at = now(),
         reviewed_by = :'MARIA', reviewed_at = now(), updated_at = now()
   WHERE id = :'CF';
COMMIT;
BEGIN;
  SELECT set_config('vt.organization_id', :'ST', true);
  SELECT set_config('vt.alcance', 'admisibilidad', true);
  SELECT set_config('vt.identity_id', :'MARIA', true);
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE id = :'CF') = 0
               AND (SELECT count(*) FROM need WHERE id = :'NF') = 0
    THEN 'PASA  ENV-08a (devuelto a borrador: deja de leerse)'
    ELSE 'FALLA ENV-08a (la revisora sigue leyendo el borrador devuelto)' END AS resultado;
  SELECT set_config('vt.alcance', '', true);
  SELECT set_config('vt.organization_id', :'AGRI', true);
  SELECT set_config('vt.identity_id', :'RODRIGO', true);
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE id = :'CF' AND status = 'draft' AND submitted_at IS NULL) = 1
    THEN 'PASA  ENV-08b (la dueña ve su borrador devuelto, sin envío vigente)'
    ELSE 'FALLA ENV-08b (el borrador devuelto conserva el sello del envío anterior)' END AS resultado;
  UPDATE challenge SET status = 'submitted', updated_at = now() WHERE id = :'CF';
  SELECT set_config('vt.organization_id', :'ST', true);
  SELECT set_config('vt.alcance', 'admisibilidad', true);
  SELECT set_config('vt.identity_id', :'MARIA', true);
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE id = :'CF' AND status = 'submitted' AND submitted_at = now()) = 1
               AND (SELECT count(*) FROM need WHERE id = :'NF') = 1
    THEN 'PASA  ENV-08c (reenviado: vuelve a leerse, con el sello de ESTE envío)'
    ELSE 'FALLA ENV-08c (el desafío reenviado no se lee, o no lleva el sello nuevo)' END AS resultado;
COMMIT;
