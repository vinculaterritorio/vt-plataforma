-- =============================================================================
-- 0107 — el documento de un desafío, una reunión, un proyecto, un convenio o un
-- ítem de postulación es de la organización de ese sujeto (#374).
--
-- Origen: hallazgo H-X del CONTRA de la pieza 2 de #335 (acta del concilio del
-- 15-10-2026, `gobernanza/gates/CONCILIO_2026-10-15_ACTA_335.md` §5), abierto
-- como la issue #374. Sigue el patrón de la 0105 (disparador de invocador, sin
-- rama de alcance, I-27) y de la 0104 (ventana con recuento que aborta, I-25).
-- Requisitos: VT-SEC-TEN-001/004 (aislamiento entre organizaciones);
-- VT-TST-SEC-TEN-004 (aislamiento cross-tenant en archivos); B-04 del modelo
-- real (referencias por tipo + id sin integridad).
--
-- ─── QUÉ HABÍA ──────────────────────────────────────────────────────────────
-- `file_asset.subject_type` / `subject_id` (0016, ampliado por 0017 y 0033)
-- nombran el sujeto por el par tipo + id, sin clave foránea posible. El CHECK
-- `file_asset_subject_type_check` admite exactamente cinco tipos: `meeting`,
-- `project`, `challenge`, `agreement` y `funding_application_item`. La política
-- `file_asset_tenant_isolation` sólo mira `organization_id`. Medido en la suite
-- `db/tests/m03-el-documento-es-de-su-sujeto.sql` sobre las 92 migraciones
-- hasta la 0106, todo ACEPTADO como `vt_app_runtime`:
--   · la empresa C cuelga un documento SUYO del desafío, la reunión, el
--     proyecto, el convenio o el ítem de postulación de A (uno por tipo);
--   · el operador que LEE el desafío enviado de A (alcance `admisibilidad`)
--     cuelga de él un documento propio;
--   · cualquiera cuelga un documento de un sujeto que no existe.
-- Hoy no es alcanzable por HTTP: sólo escriben el sujeto
-- `agreement-document.service.ts` y `funding-document.service.ts`, que antes
-- exigen que el convenio o el ítem sea de la organización del contexto
-- (`exigirConvenioVisible` compara `organization_id`; `exigirItem` también). Es
-- la segunda barrera la que falta.
--
-- ─── NINGÚN TIPO CUELGA LEGÍTIMAMENTE DE UN SUJETO AJENO ─────────────────────
-- Medido en el código, no supuesto:
--   · convenio: aunque tenga varias partes (`agreement_organization`), lo ve y
--     lo gobierna sólo la organización que lo registra (0017,
--     `agreement_tenant_isolation`; `leerConvenio` exige la misma organización).
--     Las demás partes no leen el convenio ni sus documentos.
--   · ítem de postulación: su organización es la de `funding_application`
--     (`exigirItem` la compara); las partes de la postulación no escriben.
--   · desafío, reunión y proyecto: ningún servicio del API escribe documentos
--     con esos tipos (sólo suites SQL, con la misma organización).
-- Si algún día otra organización necesita adjuntar algo a un sujeto ajeno (una
-- universidad que responde a un desafío), eso es un tipo de sujeto propio y una
-- decisión del concilio, no una rama de escape aquí.
--
-- ─── QUÉ HACE ───────────────────────────────────────────────────────────────
-- Un disparador `file_asset_sujeto_valido`, BEFORE INSERT y BEFORE UPDATE de
-- `subject_type`, `subject_id` u `organization_id`, cuando hay sujeto y no hay
-- necesidad (una fila con las dos cosas la rechaza el CHECK
-- `file_asset_un_solo_dueno`, como hasta ahora; el disparador va antes que el
-- CHECK y no le quita ese rechazo): el sujeto
-- tiene que existir, ser VISIBLE para quien escribe (la función es de invocador
-- y lee con su RLS) y ser de la MISMA organización que el documento. Para el
-- ítem de postulación, la organización es la de su postulación.
--
-- Sin rama de alcance (I-27): ningún alcance de lectura (admisibilidad, region,
-- invitacion, matching, plataforma) abre la escritura sobre un sujeto ajeno.
--
-- Grafías: `subject_type` TIENE un CHECK de valores exactos, así que no se
-- normaliza: `'Challenge'` o `'challenge '` no llegan a la tabla (23514). La
-- función no rechaza un tipo que no conoce: lo deja al CHECK, que hoy no admite
-- ninguno fuera de los cinco. Para que los dos no se separen, la migración exige
-- ANTES y DESPUÉS que el CHECK sea exactamente el medido, y la suite compara la
-- lista del CHECK con la de la función: ampliar el CHECK sin ampliar la función
-- pone la suite en rojo.
--
-- I-20: no es integridad referencial. No crea dependencia ni cascada: borrar o
-- mover el sujeto después no lo impide ni toca el documento.
--
-- El mensaje no distingue «no existe» de «es de otra organización». Código de
-- clave foránea (23503) y nombre de restricción `file_asset_sujeto_valido`.
-- No se traduce en el API: los dos llamadores comprueban antes el sujeto y
-- responden 404; quien escriba sin esa comprobación recibe un 500, no un
-- documento cruzado (mismo criterio que la 0104 en `file-asset.repository.ts`).
--
-- ─── LAS FILAS QUE YA VIOLAN: SE NOMBRAN Y SE ABORTA (I-25) ─────────────────
-- Un documento ya escrito cuyo sujeto EXISTE y es de OTRA organización es lo que
-- esta migración prohíbe: si hay alguno, aborta y lo nombra (sólo
-- identificadores: `file_name` puede llevar datos personales y no sale), sin
-- corregir ni borrar. Los huérfanos (el sujeto ya no existe) NO abortan: se
-- cuentan en un aviso (I-20). Para mirar de verdad, el propietario quita el
-- forzado de RLS de las siete tablas dentro de la transacción, bajo bloqueo
-- exclusivo (H-1, LEARN-061/#339):
--   · `SET LOCAL row_security = off`: lo que la RLS filtraría da ERROR;
--   · `LOCK … ACCESS EXCLUSIVE` con `lock_timeout` de 10 s antes de mover nada;
--   · `NO FORCE`, recuento, disparador, `FORCE` otra vez;
--   · postcondición sobre el catálogo que aborta, por valores exactos:
--     `pg_get_triggerdef`, `md5(prosrc)` y `pg_get_constraintdef` de los dos
--     CHECK de los que depende.
-- Mientras corre, NADIE lee ni escribe documentos, desafíos, reuniones,
-- proyectos, convenios ni postulaciones: va RETENIDA (`RETENIDAS.txt`).
--
-- ─── COSTE ACEPTADO ─────────────────────────────────────────────────────────
-- Quien escriba un documento con sujeto SIN inquilino (el propietario en un
-- guion) no ve ningún sujeto y es rechazado: fija el inquilino, como la 0105.
--
-- ─── LO QUE NO CIERRA ───────────────────────────────────────────────────────
--   · Mover el SUJETO de organización después (superusuario) deja sus
--     documentos en la organización anterior: el disparador mira sólo lo que se
--     escribe en `file_asset` (I-20, igual que la 0105).
--   · El sentido inverso: `funding_application_item.file_id` y
--     `deliverable.evidence_file_id` apuntan a `file_asset (id)` con
--     una clave llana; que el documento apuntado sea de la misma organización
--     no lo exige la base. Fuera del alcance de #374.
--
-- ─── LO QUE NO SE HACE ──────────────────────────────────────────────────────
-- Ni SECURITY DEFINER, ni BYPASSRLS, ni `USING (true)`, ni GRANT, ni política.
-- Ninguna tabla nueva: la huella RLS no cambia.
--
-- ─── CÓMO SE REVIERTE (como dueño de las tablas; no se pierde ningún dato) ──
--   DROP TRIGGER IF EXISTS file_asset_sujeto_valido ON file_asset;
--   DROP FUNCTION IF EXISTS vt_file_asset_sujeto_valido();
--
-- Idempotente: CREATE OR REPLACE y DROP TRIGGER IF EXISTS antes del alta.
-- =============================================================================

BEGIN;

SET LOCAL row_security = off;
SET LOCAL lock_timeout = '10s';

-- ---------------------------------------------------------------------------
-- 0. Cable trampa: quien aplica actúa como propietario de las siete tablas, y
--    las siete llegan con la RLS habilitada y forzada (esta migración repone el
--    forzado y no debe forzar lo que no lo estaba, N-2). Y los dos CHECK de los
--    que depende la función son exactamente los medidos.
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
     AND c.relname IN ('file_asset', 'challenge', 'meeting', 'project', 'agreement',
                       'funding_application', 'funding_application_item');
  IF vistas <> 7 THEN
    RAISE EXCEPTION '0107: faltan tablas: se esperaban siete en public y hay %.', vistas;
  END IF;
  IF ajenas IS NOT NULL THEN
    RAISE EXCEPTION USING
      ERRCODE = 'insufficient_privilege',
      MESSAGE = format('0107: %s no es propietario de: %s.', current_user, ajenas),
      HINT    = 'Esta migración quita y repone el forzado de RLS: la aplica el propietario de las '
                'tablas o un superusuario, a mano y con su recibo (runbook de migraciones, §4.2).';
  END IF;
  IF sin_forzar IS NOT NULL THEN
    RAISE EXCEPTION '0107: llegan sin la RLS habilitada y forzada: %. No se aplica sobre una postura distinta de la medida.', sin_forzar;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint k
                  WHERE k.conrelid = 'public.file_asset'::regclass AND k.conname = 'file_asset_subject_type_check'
                    AND pg_get_constraintdef(k.oid) = 'CHECK (((subject_type IS NULL) OR (subject_type = ANY (ARRAY[''meeting''::text, ''project''::text, ''challenge''::text, ''agreement''::text, ''funding_application_item''::text]))))')
     OR NOT EXISTS (SELECT 1 FROM pg_constraint k
                  WHERE k.conrelid = 'public.file_asset'::regclass AND k.conname = 'file_asset_un_solo_dueno'
                    AND pg_get_constraintdef(k.oid) = 'CHECK ((((need_id IS NOT NULL) AND (subject_type IS NULL) AND (subject_id IS NULL)) OR ((need_id IS NULL) AND (subject_type IS NOT NULL) AND (subject_id IS NOT NULL))))') THEN
    RAISE EXCEPTION USING
      MESSAGE = '0107: los CHECK file_asset_subject_type_check o file_asset_un_solo_dueno no son los medidos (0016, 0017, 0033).',
      HINT    = 'La función conoce cinco tipos de sujeto y deja al CHECK los demás: si el CHECK cambió, '
                'la función tiene que cambiar con él antes de aplicar.';
  END IF;
END
$propietario$;

LOCK TABLE file_asset, challenge, meeting, project, agreement, funding_application, funding_application_item
  IN ACCESS EXCLUSIVE MODE;

ALTER TABLE file_asset               NO FORCE ROW LEVEL SECURITY;
ALTER TABLE challenge                NO FORCE ROW LEVEL SECURITY;
ALTER TABLE meeting                  NO FORCE ROW LEVEL SECURITY;
ALTER TABLE project                  NO FORCE ROW LEVEL SECURITY;
ALTER TABLE agreement                NO FORCE ROW LEVEL SECURITY;
ALTER TABLE funding_application      NO FORCE ROW LEVEL SECURITY;
ALTER TABLE funding_application_item NO FORCE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- 1. Los datos, mirados de verdad. Sólo identificadores: `file_name` puede
--    llevar datos personales (0007) y no sale en el mensaje.
-- ---------------------------------------------------------------------------
DO $datos$
DECLARE
  cuantas   int;
  cuales    text;
  huerfanos int;
  con_sujeto int;
BEGIN
  WITH ref AS (
    SELECT f.id, f.organization_id, f.subject_type, f.subject_id,
           CASE f.subject_type
             WHEN 'challenge' THEN (SELECT s.organization_id FROM challenge s WHERE s.id = f.subject_id)
             WHEN 'meeting'   THEN (SELECT s.organization_id FROM meeting s   WHERE s.id = f.subject_id)
             WHEN 'project'   THEN (SELECT s.organization_id FROM project s   WHERE s.id = f.subject_id)
             WHEN 'agreement' THEN (SELECT s.organization_id FROM agreement s WHERE s.id = f.subject_id)
             WHEN 'funding_application_item' THEN
               (SELECT a.organization_id FROM funding_application_item i
                  JOIN funding_application a ON a.id = i.application_id
                 WHERE i.id = f.subject_id)
           END AS org_sujeto
      FROM file_asset f
     WHERE f.subject_type IS NOT NULL
  ), cruzadas AS (
    SELECT r.*, row_number() OVER (ORDER BY r.id) AS n
      FROM ref r
     WHERE r.org_sujeto IS NOT NULL AND r.org_sujeto <> r.organization_id
  )
  SELECT (SELECT count(*) FROM cruzadas),
         (SELECT string_agg(format('documento %s (organización %s) → %s %s', c.id, c.organization_id, c.subject_type, c.subject_id),
                            '; ' ORDER BY c.id) FILTER (WHERE c.n <= 20) FROM cruzadas c),
         (SELECT count(*) FROM ref WHERE org_sujeto IS NULL),
         (SELECT count(*) FROM ref)
    INTO cuantas, cuales, huerfanos, con_sujeto;
  IF cuantas > 0 THEN
    RAISE EXCEPTION USING
      ERRCODE = 'foreign_key_violation',
      MESSAGE = format('0107: %s documento(s) cuelgan de un sujeto de otra organización.', cuantas),
      DETAIL  = cuales,
      HINT    = 'file_asset es evidencia de sólo alta: no se corrigen ni se borran aquí. Qué hacer con '
                'esas filas lo decide el dueño (I-25). La migración no aplica nada.';
  END IF;
  RAISE NOTICE '0107: % documento(s) con sujeto, ninguno de un sujeto de otra organización; % cuelgan de un sujeto que ya no existe y se conservan (I-20)',
    con_sujeto, huerfanos;
END
$datos$;

-- ---------------------------------------------------------------------------
-- 2. La función. De invocador: lee el sujeto con la RLS de quien escribe. Sin
--    rama de alcance (I-27). Un tipo que no conoce lo deja al CHECK.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION vt_file_asset_sujeto_valido() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.subject_type = 'challenge' THEN
    PERFORM 1 FROM public.challenge s
     WHERE s.id = NEW.subject_id AND s.organization_id = NEW.organization_id;
  ELSIF NEW.subject_type = 'meeting' THEN
    PERFORM 1 FROM public.meeting s
     WHERE s.id = NEW.subject_id AND s.organization_id = NEW.organization_id;
  ELSIF NEW.subject_type = 'project' THEN
    PERFORM 1 FROM public.project s
     WHERE s.id = NEW.subject_id AND s.organization_id = NEW.organization_id;
  ELSIF NEW.subject_type = 'agreement' THEN
    PERFORM 1 FROM public.agreement s
     WHERE s.id = NEW.subject_id AND s.organization_id = NEW.organization_id;
  ELSIF NEW.subject_type = 'funding_application_item' THEN
    PERFORM 1 FROM public.funding_application_item i
      JOIN public.funding_application a ON a.id = i.application_id
     WHERE i.id = NEW.subject_id AND a.organization_id = NEW.organization_id;
  ELSE
    RETURN NEW;
  END IF;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El sujeto de este documento no existe o no es de la organización que escribe.'
      USING ERRCODE = 'foreign_key_violation',
            TABLE = TG_TABLE_NAME,
            CONSTRAINT = 'file_asset_sujeto_valido';
  END IF;
  RETURN NEW;
END
$$;

COMMENT ON FUNCTION vt_file_asset_sujeto_valido() IS
  'Valida AL ESCRIBIR que el sujeto de un documento (subject_type, subject_id) existe, es visible para '
  'quien escribe (invocador: lee con su RLS) y es de la organización del documento; para un ítem de '
  'postulación, la de su postulación. Ningún alcance abre la escritura sobre un sujeto ajeno (I-27). '
  'No es integridad referencial (I-20). Un tipo que no conoce lo deja al CHECK file_asset_subject_type_check '
  '(0107, #374; VT-SEC-TEN-001).';

-- ---------------------------------------------------------------------------
-- 3. El disparador, en INSERT y en UPDATE de las tres columnas.
-- ---------------------------------------------------------------------------
DROP TRIGGER IF EXISTS file_asset_sujeto_valido ON file_asset;
CREATE TRIGGER file_asset_sujeto_valido
  BEFORE INSERT OR UPDATE OF subject_type, subject_id, organization_id ON file_asset
  FOR EACH ROW WHEN (NEW.subject_type IS NOT NULL AND NEW.need_id IS NULL)
  EXECUTE FUNCTION vt_file_asset_sujeto_valido();

ALTER TABLE file_asset               FORCE ROW LEVEL SECURITY;
ALTER TABLE challenge                FORCE ROW LEVEL SECURITY;
ALTER TABLE meeting                  FORCE ROW LEVEL SECURITY;
ALTER TABLE project                  FORCE ROW LEVEL SECURITY;
ALTER TABLE agreement                FORCE ROW LEVEL SECURITY;
ALTER TABLE funding_application      FORCE ROW LEVEL SECURITY;
ALTER TABLE funding_application_item FORCE ROW LEVEL SECURITY;
-- De aquí al COMMIT nada lee filas de estas tablas.

-- ---------------------------------------------------------------------------
-- 4. Postcondición sobre el catálogo, por VALORES EXACTOS (nada de LIKE):
--    el disparador (`pg_get_triggerdef`, encendido, y atado por `tgfoid` a
--    `public.vt_file_asset_sujeto_valido()`: el texto del catálogo no dice el
--    esquema si está en el search_path), la función (`md5(prosrc)`,
--    de invocador, plpgsql, sin `SET` propio, devolviendo trigger) y los dos
--    CHECK de los que depende. Si se cambia el cuerpo, su md5 se recalcula aquí.
-- ---------------------------------------------------------------------------
DO $post$
DECLARE
  sin_forzar text;
BEGIN
  SELECT string_agg(c.relname, ', ' ORDER BY c.relname) INTO sin_forzar
    FROM pg_class c
   WHERE c.relnamespace = 'public'::regnamespace
     AND c.relname IN ('file_asset', 'challenge', 'meeting', 'project', 'agreement',
                       'funding_application', 'funding_application_item')
     AND NOT (c.relrowsecurity AND c.relforcerowsecurity);
  IF sin_forzar IS NOT NULL THEN
    RAISE EXCEPTION '0107: postcondición: quedaron sin RLS habilitada y forzada: %.', sin_forzar;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger t
                  WHERE t.tgrelid = 'public.file_asset'::regclass
                    AND t.tgname = 'file_asset_sujeto_valido' AND NOT t.tgisinternal
                    AND t.tgenabled = 'O'
                    AND t.tgfoid = 'public.vt_file_asset_sujeto_valido()'::regprocedure
                    AND pg_get_triggerdef(t.oid) =
                        'CREATE TRIGGER file_asset_sujeto_valido BEFORE INSERT OR UPDATE OF subject_type, subject_id, organization_id ON public.file_asset FOR EACH ROW WHEN (((new.subject_type IS NOT NULL) AND (new.need_id IS NULL))) EXECUTE FUNCTION vt_file_asset_sujeto_valido()') THEN
    RAISE EXCEPTION '0107: postcondición: el disparador file_asset_sujeto_valido no existe, está apagado o no es exactamente el escrito.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_proc p
                  WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'vt_file_asset_sujeto_valido'
                    AND p.pronargs = 0 AND p.prorettype = 'trigger'::regtype
                    AND p.prolang = (SELECT oid FROM pg_language WHERE lanname = 'plpgsql')
                    AND NOT p.prosecdef AND p.proconfig IS NULL
                    AND md5(p.prosrc) = 'e57efea0f18522dd73e48d674a6cb686') THEN
    RAISE EXCEPTION '0107: postcondición: la función vt_file_asset_sujeto_valido no es exactamente la escrita (cuerpo o forma).';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint k
                  WHERE k.conrelid = 'public.file_asset'::regclass AND k.conname = 'file_asset_subject_type_check'
                    AND pg_get_constraintdef(k.oid) = 'CHECK (((subject_type IS NULL) OR (subject_type = ANY (ARRAY[''meeting''::text, ''project''::text, ''challenge''::text, ''agreement''::text, ''funding_application_item''::text]))))')
     OR NOT EXISTS (SELECT 1 FROM pg_constraint k
                  WHERE k.conrelid = 'public.file_asset'::regclass AND k.conname = 'file_asset_un_solo_dueno'
                    AND pg_get_constraintdef(k.oid) = 'CHECK ((((need_id IS NOT NULL) AND (subject_type IS NULL) AND (subject_id IS NULL)) OR ((need_id IS NULL) AND (subject_type IS NOT NULL) AND (subject_id IS NOT NULL))))') THEN
    RAISE EXCEPTION '0107: postcondición: los CHECK file_asset_subject_type_check o file_asset_un_solo_dueno no son los medidos.';
  END IF;
END
$post$;

COMMIT;
