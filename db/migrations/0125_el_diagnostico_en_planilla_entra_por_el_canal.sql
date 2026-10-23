-- =============================================================================
-- 0125 — el diagnóstico en planilla entra por el canal. Canal territorial
--        (#005, US3, T019; FR-008, FR-009, FR-012, FR-016, FR-021; Q3=A;
--        specs/005-canal-territorial/data-model.md, contracts/carga.md).
--
-- QUÉ ES. La mitad de la base de US3: dónde queda el informe de una carga por
-- archivo y cómo un borrador del canal puede nacer a nombre de UNA
-- ORGANIZACIÓN QUE NO ES LA DE LA SESIÓN. La carga la ejecuta la organización
-- con mandato (canal_validador, 0122) y cada fila válida nace dueña de la
-- organización territorial DE LA COMUNA DE LA FILA (FR-006 manda la
-- atribución por la comuna, no por la sesión: es el mismo cruce de inquilinos
-- que la 0124 resolvió para leer y decidir, y se resuelve con el mismo
-- patrón —alcance de transacción + función + políticas—, no con un filtro
-- JS: S-004).
--
-- QUÉ HACE, EN UNA TRANSACCIÓN.
--   1. Las nueve columnas de la enmienda 1.1 en `need` (data-model.md
--      l. 28–35), con los CHECK exactos: area_kind, locality_label,
--      geo_lat/geo_lng (ambos nulos o ambos presentes, en rango geográfico
--      válido), beneficiary_kind, urgency, collection_program, context_note y
--      counterpart_offer. FR-016 las marca «obligatorias en el canal» y eso se
--      impone en el servicio (FR-016 frente al formulario ya integrado es una
--      brecha conocida que esta migración no cierra a su favor: el CSV las
--      guarda cuando vienen y no las exige); el DDL las mantiene anulables
--      porque las necesidades de plataforma ya existentes nacieron sin ellas.
--      Los grants columnarios a `vt_app_runtime` siguen el patrón de la 0119:
--      INSERT y UPDATE en las nueve —son datos del formulario, no procedencia—
--      y `need` vuelve a quedar con RLS habilitada y FORZADA al terminar.
--      NOTA DE ALCANCE (data-model.md l. 36–37): `form_version` y
--      `consent_at` NO entran en este corte —forman parte de la misma
--      enmienda, pero tocarlas exige reabrir el formulario de US1 (T008–T011),
--      y esa decisión es del dueño. El consentimiento del archivo se exige en
--      el servicio, fila a fila (regla 1 del contrato + FR-020).
--   2. `canal_carga` y `canal_carga_fila` (data-model.md l. 92–117): el lote
--      y el resultado fila a fila. Los totales que SC-004 exige NO se
--      desnormalizan en el lote: se computan de las filas («Con resultado +
--      resolucion se computa el informe», dice el data-model), que es una sola
--      verdad y no dos que puedan diverger. `resolucion` nace 'pendiente' con
--      su CHECK ('pendiente','fusionada','descartada') y las columnas
--      `resuelta_por`/`resuelta_en` listas: la resolución humana es T024.
--      RLS en ambas (ENABLE + FORCE): FOR ALL con la capacidad del canal —
--      alcance declarado Y mandato vigente, la misma función de la 0124— y el
--      lote atado al inquilino del validador; las filas viven con su lote. Sin
--      mandato (o sin alcance): cero filas, ausencia indistinguible —para los
--      demás el lote no existe, que es lo que manda el contrato (carga.md,
--      «sólo para quien tiene mandato»).
--   3. El nacimiento cruzado, en la base:
--      · `vt_territorial_de_la_comuna(p_cut)`: LA organización territorial de
--        una comuna —(kind, comuna_cut), la clave de resolución que data-model
--        fija para organization—. Determinista (ORDER BY id) y NULL cuando no
--        hay ninguna: la regla 2 del contrato (fila sin organización
--        territorial para su comuna → rechazada) la dice el servicio con el
--        motivo; la función ata la fila creada a la dueña correcta.
--      · Política INSERT `need_nace_por_la_carga_del_canal`: con alcance y
--        mandato, una necesidad `origin = 'canal_archivo'` sólo entra si su
--        dueña ES la territorial de su comuna, si la escribe la identidad de
--        la sesión y si nace borrador privado (status 'draft', visibility
--        'private': FR-021 lo impone la base, no sólo el servicio). Es
--        permisiva y se SUMA a la de inquilino de siempre: la dueña sigue
--        registrando como siempre; la carga entra por la suya.
--      · Política INSERT `audit_event_nacimiento_por_la_carga_del_canal`: la
--        constancia `NeedCreated` de un borrador ajeno cae en el historial DE
--        LA DUEÑA —mismo reparto que la 0081 y la 0124: el evento sobre una
--        necesidad es de su organización, y es ella quien lee su historial—,
--        reutilizando `vt_necesidad_es_de_la_organizacion` (0124).
--
-- QUÉ NO HACE. No toca `canal_validador` (el mandato sigue siendo dato, 0122).
-- No abre la lectura del lote a nadie más: la plataforma es dueña de las
-- tablas y lee con su propiedad, como con todo. No crea necesidades: eso lo
-- hace el servicio de US3 (T020) dentro del alcance; aquí sólo se abre el
-- camino y se cierra a su evidencia. Ni SECURITY DEFINER ni BYPASSRLS.
--
-- Idempotente: CREATE TABLE IF NOT EXISTS, ADD COLUMN IF NOT EXISTS,
-- DROP/ADD CONSTRAINT IF EXISTS, CREATE OR REPLACE, DROP POLICY IF EXISTS.
-- Ejecutar como vt_migrator.
-- =============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';

-- ------------------------------------------- 1. las nueve columnas de la enmienda
ALTER TABLE need ADD COLUMN IF NOT EXISTS area_kind text;
ALTER TABLE need DROP CONSTRAINT IF EXISTS need_area_kind_check;
ALTER TABLE need ADD CONSTRAINT need_area_kind_check
  CHECK (area_kind IS NULL OR area_kind IN ('urbana', 'rural', 'area_indigena'));

ALTER TABLE need ADD COLUMN IF NOT EXISTS locality_label text;

ALTER TABLE need ADD COLUMN IF NOT EXISTS geo_lat numeric;
ALTER TABLE need ADD COLUMN IF NOT EXISTS geo_lng numeric;
ALTER TABLE need DROP CONSTRAINT IF EXISTS need_geo_punto_check;
ALTER TABLE need ADD CONSTRAINT need_geo_punto_check
  CHECK (
    (geo_lat IS NULL AND geo_lng IS NULL)
    OR (geo_lat IS NOT NULL AND geo_lng IS NOT NULL
        AND geo_lat BETWEEN -90 AND 90 AND geo_lng BETWEEN -180 AND 180)
  );

ALTER TABLE need ADD COLUMN IF NOT EXISTS beneficiary_kind text;
ALTER TABLE need DROP CONSTRAINT IF EXISTS need_beneficiary_kind_check;
ALTER TABLE need ADD CONSTRAINT need_beneficiary_kind_check
  CHECK (beneficiary_kind IS NULL OR beneficiary_kind IN ('personas', 'familias', 'organizaciones', 'territorio'));

ALTER TABLE need ADD COLUMN IF NOT EXISTS urgency text;
ALTER TABLE need DROP CONSTRAINT IF EXISTS need_urgency_check;
ALTER TABLE need ADD CONSTRAINT need_urgency_check
  CHECK (urgency IS NULL OR urgency IN ('baja', 'media', 'alta'));

ALTER TABLE need ADD COLUMN IF NOT EXISTS collection_program text;
ALTER TABLE need DROP CONSTRAINT IF EXISTS need_collection_program_check;
ALTER TABLE need ADD CONSTRAINT need_collection_program_check
  CHECK (collection_program IS NULL OR collection_program IN ('diagnostico_21_comunas', 'levantamiento_propio', 'otra'));

ALTER TABLE need ADD COLUMN IF NOT EXISTS context_note text;
ALTER TABLE need ADD COLUMN IF NOT EXISTS counterpart_offer text;

-- Grants columnarios (patrón 0119): las nueve se escriben al alta y se editan
-- como datos del formulario; procedencia no hay entre ellas.
GRANT INSERT (area_kind, locality_label, geo_lat, geo_lng, beneficiary_kind,
              urgency, collection_program, context_note, counterpart_offer)
  ON need TO vt_app_runtime;
GRANT UPDATE (area_kind, locality_label, geo_lat, geo_lng, beneficiary_kind,
              urgency, collection_program, context_note, counterpart_offer)
  ON need TO vt_app_runtime;

-- ------------------------------------------------------- 2. el lote y sus filas
CREATE TABLE IF NOT EXISTS canal_carga (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  validador_org_id uuid NOT NULL REFERENCES organization(id),
  subida_por       uuid NOT NULL REFERENCES vt_identity(id),
  ensayo           boolean NOT NULL DEFAULT true,
  created_at       timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE canal_carga IS
  '#005 (0125): lote de una carga por archivo del canal territorial. Lo sube la '
  'organización con mandato (canal_validador, 0122); RLS: lo ve y lo escribe sólo '
  'quien tiene el alcance del canal declarado y el mandato vigente. Los totales '
  'del informe (SC-004) se computan de canal_carga_fila, no se guardan aquí: una '
  'sola verdad.';

CREATE TABLE IF NOT EXISTS canal_carga_fila (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  carga_id      uuid NOT NULL REFERENCES canal_carga(id),
  numero_fila   integer NOT NULL,
  columnas      jsonb NOT NULL,
  resultado     text NOT NULL CHECK (resultado IN ('creada', 'rechazada', 'candidata')),
  motivo        text,
  need_id       uuid REFERENCES need(id),
  candidata_de  uuid REFERENCES need(id),
  resolucion    text NOT NULL DEFAULT 'pendiente'
                CHECK (resolucion IN ('pendiente', 'fusionada', 'descartada')),
  resuelta_por  uuid REFERENCES vt_identity(id),
  resuelta_en   timestamptz
);

COMMENT ON TABLE canal_carga_fila IS
  '#005 (0125): resultado fila a fila de una carga del canal. `columnas` guarda la '
  'fila cruda parseada (PII bajo la misma RLS del lote). `resolucion` nace '
  '"pendiente": la decisión humana sobre una candidata (fusionar/descartar) es T024.';

ALTER TABLE canal_carga      ENABLE ROW LEVEL SECURITY;
ALTER TABLE canal_carga      FORCE  ROW LEVEL SECURITY;
ALTER TABLE canal_carga_fila ENABLE ROW LEVEL SECURITY;
ALTER TABLE canal_carga_fila FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS canal_carga_lo_ve_y_lo_escribe_el_mandato ON canal_carga;
CREATE POLICY canal_carga_lo_ve_y_lo_escribe_el_mandato ON canal_carga
  FOR ALL
  USING (
    (SELECT vt_el_inquilino_valida_el_canal())
    AND validador_org_id = vt_current_org()
  )
  WITH CHECK (
    (SELECT vt_el_inquilino_valida_el_canal())
    AND validador_org_id = vt_current_org()
  );

COMMENT ON POLICY canal_carga_lo_ve_y_lo_escribe_el_mandato ON canal_carga IS
  '#005 (0125): el lote lo ve y lo escribe la organización con mandato, con el alcance '
  'del canal declarado en la transacción (0124 comprueba alcance y mandato). Para '
  'quien no tiene mandato no hay lotes: ausencia indistinguible.';

DROP POLICY IF EXISTS canal_carga_fila_vive_con_su_lote ON canal_carga_fila;
CREATE POLICY canal_carga_fila_vive_con_su_lote ON canal_carga_fila
  FOR ALL
  USING (
    (SELECT vt_el_inquilino_valida_el_canal())
    AND EXISTS (SELECT 1 FROM canal_carga c WHERE c.id = carga_id)
  )
  WITH CHECK (
    (SELECT vt_el_inquilino_valida_el_canal())
    AND EXISTS (SELECT 1 FROM canal_carga c WHERE c.id = carga_id)
  );

COMMENT ON POLICY canal_carga_fila_vive_con_su_lote ON canal_carga_fila IS
  '#005 (0125): la fila se lee y se escribe con la RLS del lote: si el lote no se '
  've, la fila tampoco. La EXISTS corre sobre canal_carga, que aplica su propia '
  'política (mandato + alcance).';

GRANT SELECT, INSERT, UPDATE ON canal_carga TO vt_app_runtime;
GRANT SELECT, INSERT, UPDATE ON canal_carga_fila TO vt_app_runtime;

-- ------------------------------------- 3. el nacimiento cruzado, en la base
CREATE OR REPLACE FUNCTION vt_territorial_de_la_comuna(p_cut text) RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT o.id
    FROM organization o
   WHERE o.kind = 'territorial'
     AND o.comuna_cut = p_cut
   ORDER BY o.id
   LIMIT 1
$$;

COMMENT ON FUNCTION vt_territorial_de_la_comuna(text) IS
  '#005 (0125): la organización territorial de una comuna —(kind, comuna_cut), la '
  'clave de resolución del data-model—. Determinista y NULL cuando no hay ninguna: '
  'la regla 2 del contrato (sin territorial para la comuna → fila rechazada) la '
  'dice el servicio con su motivo; la función ata la fila creada a la dueña.';

DROP POLICY IF EXISTS need_nace_por_la_carga_del_canal ON need;
CREATE POLICY need_nace_por_la_carga_del_canal ON need
  FOR INSERT
  WITH CHECK (
    origin = 'canal_archivo'
    AND status = 'draft'
    AND visibility = 'private'
    AND commune_cut IS NOT NULL
    AND created_by = vt_current_identity()
    AND organization_id = (SELECT vt_territorial_de_la_comuna(commune_cut))
    AND (SELECT vt_el_inquilino_valida_el_canal())
  );

COMMENT ON POLICY need_nace_por_la_carga_del_canal ON need IS
  '#005 (0125): la carga por archivo crea el borrador a nombre de la territorial de '
  'la comuna de la fila, con alcance del canal declarado y mandato vigente (0124). '
  'Nace draft y privado: FR-021 lo impone la base. Permisiva: se suma a la del '
  'inquilino; la dueña registra como siempre por la suya.';

DROP POLICY IF EXISTS audit_event_nacimiento_por_la_carga_del_canal ON audit_event;
CREATE POLICY audit_event_nacimiento_por_la_carga_del_canal ON audit_event
  FOR INSERT
  WITH CHECK (
    subject_type = 'need'
    AND event_type = 'NeedCreated'
    AND performed_by_ai = false
    AND actor_identity = vt_current_identity()
    AND (SELECT vt_el_inquilino_valida_el_canal())
    AND vt_necesidad_es_de_la_organizacion(subject_id, organization_id)
  );

COMMENT ON POLICY audit_event_nacimiento_por_la_carga_del_canal ON audit_event IS
  '#005 (0125): la constancia del nacimiento por la carga cae en el historial de la '
  'DUEÑA del borrador (mismo reparto que 0081/0124: un evento sobre una necesidad es '
  'de su organización), a nombre de la identidad que subió el archivo.';

-- ------------------------------------------------------------ postcondición
DO $$
DECLARE
  n int;
BEGIN
  SELECT count(*) INTO n
    FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'need'
     AND ((column_name = 'area_kind'          AND data_type = 'text'    AND is_nullable = 'YES')
       OR (column_name = 'locality_label'     AND data_type = 'text'    AND is_nullable = 'YES')
       OR (column_name = 'geo_lat'            AND data_type = 'numeric' AND is_nullable = 'YES')
       OR (column_name = 'geo_lng'            AND data_type = 'numeric' AND is_nullable = 'YES')
       OR (column_name = 'beneficiary_kind'   AND data_type = 'text'    AND is_nullable = 'YES')
       OR (column_name = 'urgency'            AND data_type = 'text'    AND is_nullable = 'YES')
       OR (column_name = 'collection_program' AND data_type = 'text'    AND is_nullable = 'YES')
       OR (column_name = 'context_note'       AND data_type = 'text'    AND is_nullable = 'YES')
       OR (column_name = 'counterpart_offer'  AND data_type = 'text'    AND is_nullable = 'YES'));
  IF n <> 9 THEN
    RAISE EXCEPTION '0125: las nueve columnas de la enmienda no quedaron en need (%)', n;
  END IF;

  SELECT count(*) INTO n FROM pg_constraint
   WHERE conrelid = 'public.need'::regclass
     AND conname IN ('need_area_kind_check', 'need_geo_punto_check',
                     'need_beneficiary_kind_check', 'need_urgency_check',
                     'need_collection_program_check');
  IF n <> 5 THEN
    RAISE EXCEPTION '0125: faltan CHECK de las columnas de la enmienda (%)', n;
  END IF;

  IF NOT (has_column_privilege('vt_app_runtime', 'public.need', 'area_kind', 'INSERT')
      AND has_column_privilege('vt_app_runtime', 'public.need', 'geo_lat', 'INSERT')
      AND has_column_privilege('vt_app_runtime', 'public.need', 'beneficiary_kind', 'INSERT')
      AND has_column_privilege('vt_app_runtime', 'public.need', 'collection_program', 'INSERT')
      AND has_column_privilege('vt_app_runtime', 'public.need', 'area_kind', 'UPDATE')
      AND has_column_privilege('vt_app_runtime', 'public.need', 'urgency', 'UPDATE')) THEN
    RAISE EXCEPTION '0125: faltan grants columnarios de la enmienda para vt_app_runtime';
  END IF;

  IF to_regclass('public.canal_carga') IS NULL OR to_regclass('public.canal_carga_fila') IS NULL THEN
    RAISE EXCEPTION '0125: faltan canal_carga o canal_carga_fila';
  END IF;

  IF NOT (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid = 'public.canal_carga'::regclass)
     OR NOT (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid = 'public.canal_carga_fila'::regclass) THEN
    RAISE EXCEPTION '0125: canal_carga o canal_carga_fila quedaron sin RLS habilitada y forzada';
  END IF;

  SELECT count(*) INTO n FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid
   WHERE c.relname = 'canal_carga' AND p.polname = 'canal_carga_lo_ve_y_lo_escribe_el_mandato';
  IF n <> 1 THEN
    RAISE EXCEPTION '0125: falta la política del lote del canal';
  END IF;

  SELECT count(*) INTO n FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid
   WHERE c.relname = 'canal_carga_fila' AND p.polname = 'canal_carga_fila_vive_con_su_lote';
  IF n <> 1 THEN
    RAISE EXCEPTION '0125: falta la política de las filas del lote del canal';
  END IF;

  SELECT count(*) INTO n FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid
   WHERE c.relname = 'need' AND p.polname = 'need_nace_por_la_carga_del_canal';
  IF n <> 1 THEN
    RAISE EXCEPTION '0125: falta la política INSERT de need de la carga del canal';
  END IF;

  SELECT count(*) INTO n FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid
   WHERE c.relname = 'audit_event' AND p.polname = 'audit_event_nacimiento_por_la_carga_del_canal';
  IF n <> 1 THEN
    RAISE EXCEPTION '0125: falta la política INSERT de audit_event de la carga del canal';
  END IF;

  IF to_regprocedure('public.vt_territorial_de_la_comuna(text)') IS NULL THEN
    RAISE EXCEPTION '0125: falta vt_territorial_de_la_comuna';
  END IF;

  -- La RLS de need sigue habilitada y forzada.
  IF NOT (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid = 'public.need'::regclass) THEN
    RAISE EXCEPTION '0125: need no tiene ENABLE y FORCE ROW LEVEL SECURITY';
  END IF;
END
$$;

COMMIT;
