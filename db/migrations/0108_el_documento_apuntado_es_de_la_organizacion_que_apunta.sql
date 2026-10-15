-- =============================================================================
-- 0108 — el documento al que apunta un entregable o un ítem de postulación es
-- de la organización que apunta (#375).
--
-- Origen: hallazgo del CONTRA de #374 (0107): es el sentido inverso de esa
-- barrera. La 0107 exige que el SUJETO de un documento sea de su organización;
-- aquí, que el DOCUMENTO al que apunta una fila sea de la organización de esa
-- fila. Sigue el patrón de la 0104 (clave compuesta validando, ventana con
-- recuento que aborta, I-25) y de la 0107 (disparador de invocador, sin rama de
-- alcance, I-27; postcondición por valores exactos de catálogo).
-- Requisitos: VT-SEC-TEN-001/004 (aislamiento entre organizaciones);
-- VT-TST-SEC-TEN-004 (aislamiento cross-tenant en archivos); VT-M05-RF-006
-- (entregable con evidencia) y VT-M13-RF-009 (checklist con documento).
--
-- ─── QUÉ HABÍA ──────────────────────────────────────────────────────────────
-- `deliverable.evidence_file_id` (0012) y `funding_application_item.file_id`
-- (0018) son claves foráneas LLANAS a `file_asset (id)`. La integridad
-- referencial no pasa por la RLS, así que no exige que el documento sea de la
-- misma organización. Medido en la suite
-- `db/tests/m05-el-documento-apuntado-es-de-quien-apunta.sql` sobre las 93
-- migraciones hasta la 0107, todo ACEPTADO como `vt_app_runtime`:
--   · la empresa C reapunta `file_id` de un ítem de SU postulación a un
--     documento de A que no ve (por UPDATE, por INSERT … ON CONFLICT DO UPDATE
--     y en un INSERT … SELECT con una fila propia y una ajena);
--   · C entrega SU entregable con `evidence_file_id` de un documento de A;
--   · el operador E, que LEE el documento de una necesidad de A con alcance
--     `admisibilidad`, lo pone de evidencia de su entregable o de documento de
--     su ítem.
-- Hoy no es alcanzable por HTTP: `entregarEntregable` (project.service.ts)
-- comprueba la evidencia bajo el inquilino, sin alcance, y `file_id` sólo lo
-- fija `adjuntarDocumento` (funding-document.service.ts) con el documento que
-- acaba de crear. Es la segunda barrera la que falta.
--
-- ─── QUÉ ORGANIZACIÓN ES «LA CORRECTA» EN CADA TABLA (medido, no supuesto) ──
--   · `deliverable` TIENE `organization_id` (0012) y su política
--     `deliverable_tenant_isolation` lo ata al inquilino al leer y al escribir:
--     es la organización que ve y entrega el entregable. El API lo escribe con
--     `ctx.organizationId` tras `exigirProyecto` (proyecto visible = propio).
--     Por eso: CLAVE COMPUESTA `(evidence_file_id, organization_id)` →
--     `file_asset (id, organization_id)`. Ata también al propietario y al
--     superusuario, y el lado referenciado (mover el documento de organización).
--   · `funding_application_item` NO tiene `organization_id`: la deriva sin
--     ambigüedad de su postulación (`application_id` NOT NULL, y
--     `funding_application.organization_id` NOT NULL), igual que su política y
--     que `exigirItem`. Añadir la columna sería una columna sin origen
--     documental y una segunda fuente de verdad que podría divergir de la
--     postulación. Por eso: DISPARADOR `funding_application_item_documento_valido`,
--     BEFORE INSERT y BEFORE UPDATE de `file_id` o `application_id`, cuando hay
--     documento: el documento tiene que ser VISIBLE para quien escribe (la
--     función es de invocador y lee con su RLS) y de la MISMA organización que
--     la postulación del ítem.
--
-- Sin rama de alcance (I-27): ningún alcance de lectura (admisibilidad, region,
-- invitacion, matching, plataforma) abre la escritura con un documento ajeno.
--
-- Rechazo: SQLSTATE 23503 y nombre propio (`deliverable_evidencia_misma_organizacion`
-- o `funding_application_item_documento_valido`). El mensaje del disparador no
-- distingue «no existe» de «es de otra organización». No se traduce en el API:
-- `entregarEntregable` exige antes que la evidencia sea visible y de la
-- organización del contexto (404), y `adjuntarDocumento` apunta sólo al
-- documento que acaba de crear; quien escriba sin esa comprobación recibe un
-- 500, no una referencia cruzada (mismo criterio que la 0104 y la 0107).
--
-- ─── LAS FILAS QUE YA VIOLAN: SE NOMBRAN Y SE ABORTA (I-25) ─────────────────
-- Un entregable o un ítem que YA apunta a un documento de otra organización es
-- lo que esta migración prohíbe: si hay alguno, aborta y los nombra (sólo
-- identificadores: `file_name` puede llevar datos personales, `title` y `label`
-- también, y no salen), sin corregir ni borrar. No hay huérfanos posibles: la
-- clave llana impide un documento inexistente. Sin `NOT VALID`: hecho por
-- `vt_migrator` bajo RLS forzada, la validación vería cero filas (H-1). Para
-- mirar de verdad, el propietario quita el forzado de las cuatro tablas dentro
-- de la transacción, bajo bloqueo exclusivo (LEARN-061/#339):
--   · `SET LOCAL row_security = off`: lo que la RLS filtraría da ERROR;
--   · `LOCK … ACCESS EXCLUSIVE` con `lock_timeout` de 10 s antes de mover nada;
--   · `NO FORCE`, recuento, clave única, clave compuesta validando, disparador,
--     `FORCE` otra vez;
--   · postcondición sobre el catálogo que aborta, por valores exactos:
--     `pg_get_constraintdef` de las dos claves, `pg_get_triggerdef` y `tgfoid`
--     del disparador, `md5(prosrc)` de la función.
-- Mientras corre, NADIE lee ni escribe documentos, entregables, postulaciones
-- ni sus ítems: va RETENIDA (`RETENIDAS.txt`).
--
-- ─── COSTE ACEPTADO ─────────────────────────────────────────────────────────
-- Quien apunte el documento de un ítem SIN inquilino (el propietario en un
-- guion) no ve ni la postulación ni el documento y es rechazado: fija el
-- inquilino, como en la 0105 y la 0107. La clave única nueva de `file_asset`
-- es un índice más (dos uuid por documento).
--
-- ─── LO QUE NO CIERRA ───────────────────────────────────────────────────────
--   · Mover la POSTULACIÓN de organización después (superusuario) deja sus
--     ítems apuntando a documentos de la anterior: el disparador mira sólo lo
--     que se escribe en el ítem (I-20, igual que la 0105 y la 0107). Mover el
--     DOCUMENTO del ítem sí lo frena la 0107 cuando su sujeto es ese ítem, que
--     es como lo escribe el API.
--   · Mover una NECESIDAD de organización (superusuario) con un ítem que
--     apunta a un documento de esa necesidad (sólo posible por SQL: el API
--     apunta al documento del ítem) deja el ítem cruzado sin aviso: la 0107 no
--     mira documentos de necesidad y esta sólo mira al escribir el ítem. Lo
--     frena el guion `docs/operaciones/mover-necesidad-de-organizacion.sql`,
--     que cuenta esos ítems y aborta (CONTRA de #375, OBS-2). Con un entregable
--     cuya evidencia es documento de la necesidad, la clave compuesta hace
--     abortar el movimiento (OBS-1). Qué se hace con esas filas, el dueño.
--   · Que `deliverable.organization_id` sea la de su proyecto no lo exige la
--     base (la clave a `project` es llana): es otra barrera, fuera de #375.
--   · Que el documento del ítem tenga por sujeto ESE ítem tampoco: aquí sólo
--     la organización. La descarga ya lo comprueba (`subject_type/subject_id`).
--   · La clave llana `deliverable_evidence_file_id_fkey` queda redundante y se
--     conserva (como la de la 0104): con un id inexistente responde ella, con
--     su nombre. Retirarla es posterior y aparte.
--
-- ─── LO QUE NO SE HACE ──────────────────────────────────────────────────────
-- Ni SECURITY DEFINER, ni BYPASSRLS, ni `USING (true)`, ni GRANT, ni política.
-- Ninguna tabla ni columna nueva: la huella RLS no cambia.
--
-- ─── CÓMO SE REVIERTE (como dueño de las tablas; no se pierde ningún dato) ──
--   DROP TRIGGER IF EXISTS funding_application_item_documento_valido ON funding_application_item;
--   DROP FUNCTION IF EXISTS vt_funding_application_item_documento_valido();
--   ALTER TABLE deliverable DROP CONSTRAINT IF EXISTS deliverable_evidencia_misma_organizacion;
--   ALTER TABLE file_asset  DROP CONSTRAINT IF EXISTS file_asset_id_org_unica;
--
-- Idempotente: DROP … IF EXISTS antes de cada alta y CREATE OR REPLACE.
-- =============================================================================

BEGIN;

SET LOCAL row_security = off;
SET LOCAL lock_timeout = '10s';

-- ---------------------------------------------------------------------------
-- 0. Cable trampa: quien aplica actúa como propietario de las cuatro tablas, y
--    las cuatro llegan con la RLS habilitada y forzada (esta migración repone
--    el forzado y no debe forzar lo que no lo estaba, N-2). Y las dos claves
--    llanas de las que parte son exactamente las medidas.
-- ---------------------------------------------------------------------------
DO $propietario$
DECLARE
  ajenas     text;
  sin_forzar text;
  vistas     int;
BEGIN
  SELECT count(*),
         string_agg(format('%I (de %I)', c.relname, pg_get_userbyid(c.relowner)), ', ' ORDER BY c.relname)
           FILTER (WHERE NOT (pg_has_role(current_user, c.relowner, 'USAGE')
                              OR (SELECT r.rolsuper FROM pg_roles r WHERE r.rolname = current_user))),
         string_agg(c.relname, ', ' ORDER BY c.relname)
           FILTER (WHERE NOT (c.relrowsecurity AND c.relforcerowsecurity))
    INTO vistas, ajenas, sin_forzar
    FROM pg_class c
   WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
     AND c.relname IN ('file_asset', 'deliverable', 'funding_application', 'funding_application_item');
  IF vistas <> 4 THEN
    RAISE EXCEPTION '0108: faltan tablas: se esperaban cuatro en public y hay %.', vistas;
  END IF;
  IF ajenas IS NOT NULL THEN
    RAISE EXCEPTION USING
      ERRCODE = 'insufficient_privilege',
      MESSAGE = format('0108: %s no es propietario de: %s.', current_user, ajenas),
      HINT    = 'Esta migración quita y repone el forzado de RLS: la aplica el propietario de las '
                'tablas o un superusuario, a mano y con su recibo (runbook de migraciones, §4.2).';
  END IF;
  IF sin_forzar IS NOT NULL THEN
    RAISE EXCEPTION '0108: llegan sin la RLS habilitada y forzada: %. No se aplica sobre una postura distinta de la medida.', sin_forzar;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint k
                  WHERE k.conrelid = 'public.deliverable'::regclass AND k.conname = 'deliverable_evidence_file_id_fkey'
                    AND pg_get_constraintdef(k.oid) = 'FOREIGN KEY (evidence_file_id) REFERENCES file_asset(id)')
     OR NOT EXISTS (SELECT 1 FROM pg_constraint k
                  WHERE k.conrelid = 'public.funding_application_item'::regclass AND k.conname = 'funding_application_item_file_id_fkey'
                    AND pg_get_constraintdef(k.oid) = 'FOREIGN KEY (file_id) REFERENCES file_asset(id)')
     OR NOT EXISTS (SELECT 1 FROM pg_constraint k
                  WHERE k.conrelid = 'public.file_asset'::regclass AND k.conname = 'file_asset_pkey'
                    AND pg_get_constraintdef(k.oid) = 'PRIMARY KEY (id)') THEN
    RAISE EXCEPTION USING
      MESSAGE = '0108: las claves de partida (deliverable_evidence_file_id_fkey, funding_application_item_file_id_fkey, file_asset_pkey) no son las medidas (0007, 0012, 0018).',
      HINT    = 'El recuento supone que todo documento apuntado existe (clave llana): si cambiaron, se mide otra vez antes de aplicar.';
  END IF;
END
$propietario$;

LOCK TABLE file_asset, deliverable, funding_application, funding_application_item
  IN ACCESS EXCLUSIVE MODE;

ALTER TABLE file_asset               NO FORCE ROW LEVEL SECURITY;
ALTER TABLE deliverable              NO FORCE ROW LEVEL SECURITY;
ALTER TABLE funding_application      NO FORCE ROW LEVEL SECURITY;
ALTER TABLE funding_application_item NO FORCE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- 1. Los datos, mirados de verdad. Sólo identificadores: `file_name`, `title`
--    y `label` pueden llevar datos personales y no salen en el mensaje.
-- ---------------------------------------------------------------------------
DO $datos$
DECLARE
  n_ent     int;
  cuales_e  text;
  n_item    int;
  cuales_i  text;
  apuntan_e int;
  apuntan_i int;
BEGIN
  SELECT count(*),
         string_agg(format('entregable %s (organización %s) → documento %s (organización %s)',
                           v.id, v.organization_id, v.evidence_file_id, v.org_doc),
                    '; ' ORDER BY v.id) FILTER (WHERE v.n <= 20)
    INTO n_ent, cuales_e
    FROM (SELECT d.id, d.organization_id, d.evidence_file_id, f.organization_id AS org_doc,
                 row_number() OVER (ORDER BY d.id) AS n
            FROM deliverable d JOIN file_asset f ON f.id = d.evidence_file_id
           WHERE f.organization_id <> d.organization_id) v;

  SELECT count(*),
         string_agg(format('ítem %s (postulación %s, organización %s) → documento %s (organización %s)',
                           v.id, v.application_id, v.org_app, v.file_id, v.org_doc),
                    '; ' ORDER BY v.id) FILTER (WHERE v.n <= 20)
    INTO n_item, cuales_i
    FROM (SELECT i.id, i.application_id, a.organization_id AS org_app, i.file_id,
                 f.organization_id AS org_doc, row_number() OVER (ORDER BY i.id) AS n
            FROM funding_application_item i
            JOIN funding_application a ON a.id = i.application_id
            JOIN file_asset f ON f.id = i.file_id
           WHERE f.organization_id <> a.organization_id) v;

  IF n_ent + n_item > 0 THEN
    RAISE EXCEPTION USING
      ERRCODE = 'foreign_key_violation',
      MESSAGE = format('0108: %s entregable(s) y %s ítem(s) de postulación apuntan a un documento de otra organización.',
                       n_ent, n_item),
      DETAIL  = concat_ws(' | ', cuales_e, cuales_i),
      HINT    = 'No se corrigen ni se borran aquí. Qué hacer con esas filas lo decide el dueño (I-25). '
                'La migración no aplica nada.';
  END IF;

  SELECT count(*) INTO apuntan_e FROM deliverable WHERE evidence_file_id IS NOT NULL;
  SELECT count(*) INTO apuntan_i FROM funding_application_item WHERE file_id IS NOT NULL;
  RAISE NOTICE '0108: % entregable(s) con evidencia y % ítem(s) con documento, ninguno de otra organización',
    apuntan_e, apuntan_i;
END
$datos$;

-- ---------------------------------------------------------------------------
-- 2. La clave compuesta del entregable. Con las tablas sin forzar, la
--    validación del motor es real. Validando, nunca NOT VALID (I-25).
-- ---------------------------------------------------------------------------
ALTER TABLE deliverable DROP CONSTRAINT IF EXISTS deliverable_evidencia_misma_organizacion;
ALTER TABLE file_asset  DROP CONSTRAINT IF EXISTS file_asset_id_org_unica;

ALTER TABLE file_asset ADD CONSTRAINT file_asset_id_org_unica UNIQUE (id, organization_id);

COMMENT ON CONSTRAINT file_asset_id_org_unica ON file_asset IS
  'Destino de las claves compuestas que exigen que un documento apuntado sea de la organización '
  'que apunta (0108, #375). Redundante con la clave primaria en contenido; necesaria para la clave.';

ALTER TABLE deliverable ADD CONSTRAINT deliverable_evidencia_misma_organizacion
  FOREIGN KEY (evidence_file_id, organization_id) REFERENCES file_asset (id, organization_id);

COMMENT ON CONSTRAINT deliverable_evidencia_misma_organizacion ON deliverable IS
  'La evidencia de un entregable es un documento de la organización del entregable: '
  '(evidence_file_id, organization_id) contra file_asset (id, organization_id). Sin ella otra '
  'organización enlazaba como evidencia un documento ajeno (0108, #375; VT-SEC-TEN-001).';

-- ---------------------------------------------------------------------------
-- 3. La función del ítem. De invocador: lee la postulación y el documento con
--    la RLS de quien escribe. Sin rama de alcance (I-27).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION vt_funding_application_item_documento_valido() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1
     FROM public.funding_application a
     JOIN public.file_asset f ON f.organization_id = a.organization_id
    WHERE a.id = NEW.application_id AND f.id = NEW.file_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El documento de este ítem no existe o no es de la organización de su postulación.'
      USING ERRCODE = 'foreign_key_violation',
            TABLE = TG_TABLE_NAME,
            CONSTRAINT = 'funding_application_item_documento_valido';
  END IF;
  RETURN NEW;
END
$$;

COMMENT ON FUNCTION vt_funding_application_item_documento_valido() IS
  'Valida AL ESCRIBIR que el documento de un ítem de postulación (file_id) existe, es visible para '
  'quien escribe (invocador: lee con su RLS) y es de la organización de la postulación del ítem. '
  'Ningún alcance abre la escritura con un documento ajeno (I-27). No es integridad referencial '
  '(I-20): mover después la postulación no lo mira (0108, #375; VT-SEC-TEN-001).';

DROP TRIGGER IF EXISTS funding_application_item_documento_valido ON funding_application_item;
CREATE TRIGGER funding_application_item_documento_valido
  BEFORE INSERT OR UPDATE OF file_id, application_id ON funding_application_item
  FOR EACH ROW WHEN (NEW.file_id IS NOT NULL)
  EXECUTE FUNCTION vt_funding_application_item_documento_valido();

ALTER TABLE file_asset               FORCE ROW LEVEL SECURITY;
ALTER TABLE deliverable              FORCE ROW LEVEL SECURITY;
ALTER TABLE funding_application      FORCE ROW LEVEL SECURITY;
ALTER TABLE funding_application_item FORCE ROW LEVEL SECURITY;
-- De aquí al COMMIT nada lee filas de estas tablas.

-- ---------------------------------------------------------------------------
-- 4. Postcondición sobre el catálogo, por VALORES EXACTOS (nada de LIKE): las
--    dos claves (`pg_get_constraintdef`, que diría NOT VALID si lo fuera, y sin
--    acción al borrar ni al actualizar), el disparador (`pg_get_triggerdef`,
--    encendido, atado por `tgfoid` a la función de public) y la función
--    (`md5(prosrc)`, de invocador, plpgsql, sin `SET` propio). Si se cambia el
--    cuerpo, su md5 se recalcula aquí.
-- ---------------------------------------------------------------------------
DO $post$
DECLARE
  sin_forzar text;
BEGIN
  SELECT string_agg(c.relname, ', ' ORDER BY c.relname) INTO sin_forzar
    FROM pg_class c
   WHERE c.relnamespace = 'public'::regnamespace
     AND c.relname IN ('file_asset', 'deliverable', 'funding_application', 'funding_application_item')
     AND NOT (c.relrowsecurity AND c.relforcerowsecurity);
  IF sin_forzar IS NOT NULL THEN
    RAISE EXCEPTION '0108: postcondición: quedaron sin RLS habilitada y forzada: %.', sin_forzar;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint k
                  WHERE k.conrelid = 'public.file_asset'::regclass AND k.conname = 'file_asset_id_org_unica'
                    AND k.contype = 'u'
                    AND pg_get_constraintdef(k.oid) = 'UNIQUE (id, organization_id)') THEN
    RAISE EXCEPTION '0108: postcondición: la clave única file_asset_id_org_unica no es exactamente UNIQUE (id, organization_id).';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint k
                  WHERE k.conrelid = 'public.deliverable'::regclass
                    AND k.conname = 'deliverable_evidencia_misma_organizacion'
                    AND k.contype = 'f' AND k.convalidated
                    AND k.confrelid = 'public.file_asset'::regclass
                    AND k.confdeltype = 'a' AND k.confupdtype = 'a' AND k.confmatchtype = 's'
                    AND k.conindid = (SELECT u.conindid FROM pg_constraint u
                                       WHERE u.conrelid = 'public.file_asset'::regclass
                                         AND u.conname = 'file_asset_id_org_unica')
                    AND pg_get_constraintdef(k.oid) =
                        'FOREIGN KEY (evidence_file_id, organization_id) REFERENCES file_asset(id, organization_id)') THEN
    RAISE EXCEPTION '0108: postcondición: deliverable_evidencia_misma_organizacion no es exactamente (evidence_file_id, organization_id) contra file_asset (id, organization_id), validada y sin acción.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger t
                  WHERE t.tgrelid = 'public.funding_application_item'::regclass
                    AND t.tgname = 'funding_application_item_documento_valido' AND NOT t.tgisinternal
                    AND t.tgenabled = 'O'
                    AND t.tgfoid = 'public.vt_funding_application_item_documento_valido()'::regprocedure
                    AND pg_get_triggerdef(t.oid) =
                        'CREATE TRIGGER funding_application_item_documento_valido BEFORE INSERT OR UPDATE OF file_id, application_id ON public.funding_application_item FOR EACH ROW WHEN ((new.file_id IS NOT NULL)) EXECUTE FUNCTION vt_funding_application_item_documento_valido()') THEN
    RAISE EXCEPTION '0108: postcondición: el disparador funding_application_item_documento_valido no existe, está apagado o no es exactamente el escrito.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_proc p
                  WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'vt_funding_application_item_documento_valido'
                    AND p.pronargs = 0 AND p.prorettype = 'trigger'::regtype
                    AND p.prolang = (SELECT oid FROM pg_language WHERE lanname = 'plpgsql')
                    AND NOT p.prosecdef AND p.proconfig IS NULL
                    AND md5(p.prosrc) = '210da34e7f0a9d67287163fe91ffe1c5') THEN
    RAISE EXCEPTION '0108: postcondición: la función vt_funding_application_item_documento_valido no es exactamente la escrita (cuerpo o forma).';
  END IF;
END
$post$;

COMMIT;
