-- =============================================================================
-- 0105 — la historia de una necesidad la escribe sólo la organización de esa
-- necesidad (#335, etapa 2.2, SB-4).
--
-- Origen: diseño `docs/datos/MODELO_REAL_2026-10-03/DISENO_335_SEGUNDA_BARRERA.md`
-- §4.0 y §4.4 (borrador del ensayo `ensayo-335/ddl/0087_…`, renumerado: ese
-- número ya lo tenía otra migración) y acta del concilio del 15-10-2026
-- (`gobernanza/gates/CONCILIO_2026-10-15_ACTA_335.md`, I-20, I-25, I-27 y §2).
-- Requisitos: VT-SEC-TEN-001/004 (aislamiento entre organizaciones); B-04 del
-- modelo real (referencias por tipo + id sin integridad).
--
-- ─── QUÉ HABÍA ──────────────────────────────────────────────────────────────
-- Cinco tablas nombran una necesidad por el par tipo + id, sin clave foránea
-- posible (el id nombra, según el tipo, una necesidad, un desafío, un
-- proyecto…): `audit_event`, `ai_interaction`, `field_origin` y `meeting` por
-- `subject_*`, y `knowledge_asset` por `source_*` (procedencia del activo). Sus
-- políticas sólo miran `organization_id`. Medido en la suite
-- `db/tests/m03-la-historia-es-de-su-necesidad.sql` sobre las 90 migraciones
-- hasta la 0104, todo ACEPTADO:
--   · la empresa C escribe filas suyas nombrando la necesidad de A, sin alcance;
--   · la universidad que LEE la necesidad convertida de A (alcance `region`,
--     0092; `admisibilidad`, 0083/0093) escribe historia propia sobre ella;
--   · el operador que la lee al revisar (`admisibilidad`, 0081/0082), igual;
--   · con `invitacion`, `matching` o `plataforma` declarados, igual;
--   · cualquiera nombra una necesidad que no existe;
--   · `field_origin` y `meeting` se reapuntan por UPDATE a otra necesidad.
--
-- ─── QUÉ HACE ───────────────────────────────────────────────────────────────
-- Un disparador por tabla, BEFORE INSERT y BEFORE UPDATE del tipo, del id o de
-- la organización, cuando el tipo es `need`: la necesidad nombrada tiene que
-- existir, ser VISIBLE para quien escribe (la función es de invocador y lee
-- `need` con su RLS) y ser de la MISMA organización que la fila.
--
-- I-27 (concilio del 15-10): la función compara SIEMPRE la organización. No
-- hay rama `OR vt.alcance`: ningún alcance de lectura (admisibilidad, region,
-- invitacion, matching, plataforma) abre la escritura de historia sobre una
-- necesidad ajena. Reemplaza la resolución del 06-10 («sigue aceptándose»): hoy
-- ninguna ruta escribe historia ajena, y aceptarla dejaba abierto por omisión lo
-- que P-32 no decidió. Reversa: `CREATE OR REPLACE` con la rama del alcance.
--
-- Grafías: `audit_event` y `ai_interaction` no tienen CHECK del tipo, así que
-- su disparador normaliza (minúsculas, sin espacios ni caracteres de control,
-- ni U+00A0, U+200B, U+FEFF): `'Need'`, `'NEED'`, `'need '` o `E'need\r'` no lo
-- esquivan. El recuento de abajo normaliza igual. No se añade un CHECK: cambiaría
-- filas existentes de otros tipos sin decisión. En las otras tres tablas el CHECK
-- del tipo ya obliga a `'need'` exacto.
--
-- `audit_event` de tipo `need` exige el id (un id nulo no encuentra necesidad);
-- `ai_interaction` de tipo `need` con id nulo se sigue admitiendo (nulable por
-- diseño, `usage.service.ts`). Lo que no es de tipo `need` no cambia.
--
-- I-20: no es integridad referencial. No crea dependencia ni cascada: borrar la
-- necesidad después no lo impide ni toca la historia. La clave real de
-- `field_origin` (§4.7 del diseño) NO entra.
--
-- El mensaje no distingue «no existe» de «es de otra organización». Código de
-- clave foránea (23503) y nombre de restricción `<tabla>_sujeto_need_valido` /
-- `knowledge_asset_procedencia_need_valida`, para `traducirRestricciones`.
--
-- ─── LAS FILAS QUE YA VIOLAN: SE NOMBRAN Y SE ABORTA (I-25) ─────────────────
-- Una fila ya escrita que nombra una necesidad EXISTENTE de OTRA organización
-- es lo que esta migración prohíbe: si hay alguna, aborta y la nombra (sólo
-- identificadores), sin corregir ni borrar. Las huérfanas (la necesidad ya no
-- existe) NO abortan: el propietario borra necesidades y la historia se queda
-- (I-20, I-21); se cuentan en un aviso. Para mirar de verdad, el propietario
-- quita el forzado de RLS de las seis tablas dentro de la transacción, bajo
-- bloqueo exclusivo (H-1, §6.2 del diseño; LEARN-061/#339):
--   · `SET LOCAL row_security = off`: lo que la RLS filtraría da ERROR;
--   · `LOCK … ACCESS EXCLUSIVE` con `lock_timeout` de 10 s antes de mover nada;
--   · `NO FORCE`, recuento, disparadores, `FORCE` otra vez;
--   · postcondición sobre el catálogo que aborta, por valores exactos:
--     `pg_get_triggerdef` de cada disparador y `md5(prosrc)` de cada función.
-- Mientras corre, NADIE lee ni escribe necesidades ni historia: va RETENIDA,
-- en la ventana sin tráfico de la 0102 a la 0104 (`RETENIDAS.txt`).
--
-- ─── COSTE ACEPTADO ─────────────────────────────────────────────────────────
-- Quien escriba historia de una necesidad SIN inquilino (el propietario en un
-- guion de relleno) no ve ninguna necesidad y es rechazado: tiene que fijar el
-- inquilino organización a organización, como la 0082.
--
-- ─── LO QUE NO SE HACE ──────────────────────────────────────────────────────
-- Ni SECURITY DEFINER, ni BYPASSRLS, ni `USING (true)`, ni GRANT, ni política.
-- Ninguna tabla nueva: la huella RLS no cambia.
--
-- ─── CÓMO SE REVIERTE (como dueño de las tablas; no se pierde ningún dato) ──
--   DROP TRIGGER IF EXISTS audit_event_sujeto_need_valido          ON audit_event;
--   DROP TRIGGER IF EXISTS ai_interaction_sujeto_need_valido       ON ai_interaction;
--   DROP TRIGGER IF EXISTS field_origin_sujeto_need_valido         ON field_origin;
--   DROP TRIGGER IF EXISTS meeting_sujeto_need_valido              ON meeting;
--   DROP TRIGGER IF EXISTS knowledge_asset_procedencia_need_valida ON knowledge_asset;
--   DROP FUNCTION IF EXISTS vt_sujeto_need_valido();
--   DROP FUNCTION IF EXISTS vt_procedencia_need_valida();
--
-- Idempotente: CREATE OR REPLACE y DROP TRIGGER IF EXISTS antes de cada alta.
-- =============================================================================

BEGIN;

SET LOCAL row_security = off;
SET LOCAL lock_timeout = '10s';

-- ---------------------------------------------------------------------------
-- 0. Quien aplica tiene que poder actuar como propietario de las seis tablas,
--    y las seis tienen que llegar con la RLS habilitada y forzada: esta
--    migración repone el forzado y no debe forzar lo que no lo estaba (N-2).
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
     AND c.relname IN ('need', 'audit_event', 'ai_interaction', 'field_origin', 'meeting', 'knowledge_asset');
  IF vistas <> 6 THEN
    RAISE EXCEPTION '0105: faltan tablas: se esperaban seis en public y hay %.', vistas;
  END IF;
  IF ajenas IS NOT NULL THEN
    RAISE EXCEPTION USING
      ERRCODE = 'insufficient_privilege',
      MESSAGE = format('0105: %s no es propietario de: %s.', current_user, ajenas),
      HINT    = 'Esta migración quita y repone el forzado de RLS: la aplica el propietario de las '
                'tablas o un superusuario, a mano y con su recibo (runbook de migraciones, §4.2).';
  END IF;
  IF sin_forzar IS NOT NULL THEN
    RAISE EXCEPTION '0105: llegan sin la RLS habilitada y forzada: %. No se aplica sobre una postura distinta de la medida.', sin_forzar;
  END IF;
END
$propietario$;

LOCK TABLE need, audit_event, ai_interaction, field_origin, meeting, knowledge_asset
  IN ACCESS EXCLUSIVE MODE;

ALTER TABLE need            NO FORCE ROW LEVEL SECURITY;
ALTER TABLE audit_event     NO FORCE ROW LEVEL SECURITY;
ALTER TABLE ai_interaction  NO FORCE ROW LEVEL SECURITY;
ALTER TABLE field_origin    NO FORCE ROW LEVEL SECURITY;
ALTER TABLE meeting         NO FORCE ROW LEVEL SECURITY;
ALTER TABLE knowledge_asset NO FORCE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- 1. Los datos, mirados de verdad. Sólo identificadores: títulos, detalle y
--    textos pueden llevar datos personales y no salen en el mensaje.
-- ---------------------------------------------------------------------------
DO $datos$
DECLARE
  cuantas   int;
  cuales    text;
  huerfanas int;
BEGIN
  WITH ref AS (
    SELECT 'audit_event'::text AS tabla, e.id::text AS fila, e.organization_id, e.subject_id AS need_id
      FROM audit_event e WHERE lower(regexp_replace(e.subject_type, '[[:space:][:cntrl:]\u00a0\u200b\ufeff]', '', 'g')) = 'need' AND e.subject_id IS NOT NULL
    UNION ALL
    SELECT 'ai_interaction', i.id::text, i.organization_id, i.subject_id
      FROM ai_interaction i WHERE lower(regexp_replace(i.subject_type, '[[:space:][:cntrl:]\u00a0\u200b\ufeff]', '', 'g')) = 'need' AND i.subject_id IS NOT NULL
    UNION ALL
    SELECT 'field_origin', f.subject_id::text || '/' || f.field, f.organization_id, f.subject_id
      FROM field_origin f WHERE f.subject_type = 'need'
    UNION ALL
    SELECT 'meeting', m.id::text, m.organization_id, m.subject_id
      FROM meeting m WHERE m.subject_type = 'need' AND m.subject_id IS NOT NULL
    UNION ALL
    SELECT 'knowledge_asset', k.id::text, k.organization_id, k.source_id
      FROM knowledge_asset k WHERE k.source_type = 'need' AND k.source_id IS NOT NULL
  ), cruzadas AS (
    SELECT r.*, row_number() OVER (ORDER BY r.tabla, r.fila) AS n
      FROM ref r JOIN need nd ON nd.id = r.need_id
     WHERE nd.organization_id <> r.organization_id
  )
  SELECT count(*),
         string_agg(format('%s %s (organización %s) → necesidad %s', c.tabla, c.fila, c.organization_id, c.need_id),
                    '; ' ORDER BY c.tabla, c.fila) FILTER (WHERE c.n <= 20)
    INTO cuantas, cuales
    FROM cruzadas c;
  IF cuantas > 0 THEN
    RAISE EXCEPTION USING
      ERRCODE = 'foreign_key_violation',
      MESSAGE = format('0105: %s fila(s) de historia nombran una necesidad de otra organización.', cuantas),
      DETAIL  = cuales,
      HINT    = 'La historia es evidencia: no se corrige ni se borra aquí. Qué hacer con esas filas lo '
                'decide el dueño (I-25). La migración no aplica nada.';
  END IF;

  SELECT (SELECT count(*) FROM audit_event e WHERE lower(regexp_replace(e.subject_type, '[[:space:][:cntrl:]\u00a0\u200b\ufeff]', '', 'g')) = 'need' AND e.subject_id IS NOT NULL
             AND NOT EXISTS (SELECT 1 FROM need n WHERE n.id = e.subject_id))
       + (SELECT count(*) FROM ai_interaction i WHERE lower(regexp_replace(i.subject_type, '[[:space:][:cntrl:]\u00a0\u200b\ufeff]', '', 'g')) = 'need' AND i.subject_id IS NOT NULL
             AND NOT EXISTS (SELECT 1 FROM need n WHERE n.id = i.subject_id))
       + (SELECT count(*) FROM field_origin f WHERE f.subject_type = 'need'
             AND NOT EXISTS (SELECT 1 FROM need n WHERE n.id = f.subject_id))
       + (SELECT count(*) FROM meeting m WHERE m.subject_type = 'need' AND m.subject_id IS NOT NULL
             AND NOT EXISTS (SELECT 1 FROM need n WHERE n.id = m.subject_id))
       + (SELECT count(*) FROM knowledge_asset k WHERE k.source_type = 'need' AND k.source_id IS NOT NULL
             AND NOT EXISTS (SELECT 1 FROM need n WHERE n.id = k.source_id))
    INTO huerfanas;
  RAISE NOTICE '0105: ninguna fila de historia nombra una necesidad de otra organización; % nombran una necesidad que ya no existe y se conservan (I-20)', huerfanas;
END
$datos$;

-- ---------------------------------------------------------------------------
-- 2. Las dos funciones. Mismo cuerpo; cambian las columnas que nombran al
--    sujeto. Sin rama de alcance (I-27).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION vt_sujeto_need_valido() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1
     FROM public.need n
    WHERE n.id = NEW.subject_id
      AND n.organization_id = NEW.organization_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La necesidad a la que se refiere esta fila no existe o no es de la organización que escribe.'
      USING ERRCODE = 'foreign_key_violation',
            TABLE = TG_TABLE_NAME,
            CONSTRAINT = TG_TABLE_NAME || '_sujeto_need_valido';
  END IF;
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION vt_procedencia_need_valida() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1
     FROM public.need n
    WHERE n.id = NEW.source_id
      AND n.organization_id = NEW.organization_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La necesidad de procedencia no existe o no es de la organización que escribe.'
      USING ERRCODE = 'foreign_key_violation',
            TABLE = TG_TABLE_NAME,
            CONSTRAINT = TG_TABLE_NAME || '_procedencia_need_valida';
  END IF;
  RETURN NEW;
END
$$;

COMMENT ON FUNCTION vt_sujeto_need_valido() IS
  'Valida AL ESCRIBIR que la necesidad nombrada por (subject_type = need, subject_id) existe, es '
  'visible para quien escribe (invocador: lee need con su RLS) y es de la organización de la fila. '
  'Ningún alcance abre la escritura sobre una necesidad ajena (I-27). No es integridad referencial: '
  'no impide borrar la necesidad después (I-20; 0105, #335 SB-4).';
COMMENT ON FUNCTION vt_procedencia_need_valida() IS
  'Como vt_sujeto_need_valido, para (source_type = need, source_id) de knowledge_asset (0105, #335 SB-4).';

-- ---------------------------------------------------------------------------
-- 3. Los cinco disparadores, en INSERT y en UPDATE de las tres columnas.
-- ---------------------------------------------------------------------------
DROP TRIGGER IF EXISTS audit_event_sujeto_need_valido ON audit_event;
CREATE TRIGGER audit_event_sujeto_need_valido
  BEFORE INSERT OR UPDATE OF subject_type, subject_id, organization_id ON audit_event
  FOR EACH ROW WHEN (lower(regexp_replace(NEW.subject_type, '[[:space:][:cntrl:]\u00a0\u200b\ufeff]', '', 'g')) = 'need')
  EXECUTE FUNCTION vt_sujeto_need_valido();

DROP TRIGGER IF EXISTS ai_interaction_sujeto_need_valido ON ai_interaction;
CREATE TRIGGER ai_interaction_sujeto_need_valido
  BEFORE INSERT OR UPDATE OF subject_type, subject_id, organization_id ON ai_interaction
  FOR EACH ROW WHEN (lower(regexp_replace(NEW.subject_type, '[[:space:][:cntrl:]\u00a0\u200b\ufeff]', '', 'g')) = 'need' AND NEW.subject_id IS NOT NULL)
  EXECUTE FUNCTION vt_sujeto_need_valido();

DROP TRIGGER IF EXISTS field_origin_sujeto_need_valido ON field_origin;
CREATE TRIGGER field_origin_sujeto_need_valido
  BEFORE INSERT OR UPDATE OF subject_type, subject_id, organization_id ON field_origin
  FOR EACH ROW WHEN (NEW.subject_type = 'need')
  EXECUTE FUNCTION vt_sujeto_need_valido();

DROP TRIGGER IF EXISTS meeting_sujeto_need_valido ON meeting;
CREATE TRIGGER meeting_sujeto_need_valido
  BEFORE INSERT OR UPDATE OF subject_type, subject_id, organization_id ON meeting
  FOR EACH ROW WHEN (NEW.subject_type = 'need')
  EXECUTE FUNCTION vt_sujeto_need_valido();

DROP TRIGGER IF EXISTS knowledge_asset_procedencia_need_valida ON knowledge_asset;
CREATE TRIGGER knowledge_asset_procedencia_need_valida
  BEFORE INSERT OR UPDATE OF source_type, source_id, organization_id ON knowledge_asset
  FOR EACH ROW WHEN (NEW.source_type = 'need')
  EXECUTE FUNCTION vt_procedencia_need_valida();

ALTER TABLE need            FORCE ROW LEVEL SECURITY;
ALTER TABLE audit_event     FORCE ROW LEVEL SECURITY;
ALTER TABLE ai_interaction  FORCE ROW LEVEL SECURITY;
ALTER TABLE field_origin    FORCE ROW LEVEL SECURITY;
ALTER TABLE meeting         FORCE ROW LEVEL SECURITY;
ALTER TABLE knowledge_asset FORCE ROW LEVEL SECURITY;
-- De aquí al COMMIT nada lee filas de estas tablas.

-- ---------------------------------------------------------------------------
-- 4. Postcondición sobre el catálogo, por VALORES EXACTOS (nada de LIKE):
--    · cada disparador, con `pg_get_triggerdef` igual al texto esperado
--      (momento, eventos, columnas del UPDATE OF, condición WHEN, función) y
--      encendido;
--    · cada función, con `md5(prosrc)` igual al del cuerpo escrito arriba: un
--      cambio de una letra en el cuerpo —una rama de escape, un comentario—
--      aborta; de invocador, plpgsql, sin `SET` propio y devolviendo trigger.
--    Si se cambia el cuerpo de una función, su md5 se recalcula aquí.
-- ---------------------------------------------------------------------------
DO $post$
DECLARE
  esperado   record;
  malos      text := '';
  sin_forzar text;
BEGIN
  SELECT string_agg(c.relname, ', ' ORDER BY c.relname) INTO sin_forzar
    FROM pg_class c
   WHERE c.relnamespace = 'public'::regnamespace
     AND c.relname IN ('need', 'audit_event', 'ai_interaction', 'field_origin', 'meeting', 'knowledge_asset')
     AND NOT (c.relrowsecurity AND c.relforcerowsecurity);
  IF sin_forzar IS NOT NULL THEN
    RAISE EXCEPTION '0105: postcondición: quedaron sin RLS habilitada y forzada: %.', sin_forzar;
  END IF;

  FOR esperado IN
    SELECT * FROM (VALUES
      ('audit_event', 'audit_event_sujeto_need_valido',
       'CREATE TRIGGER audit_event_sujeto_need_valido BEFORE INSERT OR UPDATE OF subject_type, subject_id, organization_id ON public.audit_event FOR EACH ROW WHEN ((lower(regexp_replace(new.subject_type, ''[[:space:][:cntrl:]\u00a0\u200b\ufeff]''::text, ''''::text, ''g''::text)) = ''need''::text)) EXECUTE FUNCTION vt_sujeto_need_valido()'),
      ('ai_interaction', 'ai_interaction_sujeto_need_valido',
       'CREATE TRIGGER ai_interaction_sujeto_need_valido BEFORE INSERT OR UPDATE OF subject_type, subject_id, organization_id ON public.ai_interaction FOR EACH ROW WHEN (((lower(regexp_replace(new.subject_type, ''[[:space:][:cntrl:]\u00a0\u200b\ufeff]''::text, ''''::text, ''g''::text)) = ''need''::text) AND (new.subject_id IS NOT NULL))) EXECUTE FUNCTION vt_sujeto_need_valido()'),
      ('field_origin', 'field_origin_sujeto_need_valido',
       'CREATE TRIGGER field_origin_sujeto_need_valido BEFORE INSERT OR UPDATE OF subject_type, subject_id, organization_id ON public.field_origin FOR EACH ROW WHEN ((new.subject_type = ''need''::text)) EXECUTE FUNCTION vt_sujeto_need_valido()'),
      ('meeting', 'meeting_sujeto_need_valido',
       'CREATE TRIGGER meeting_sujeto_need_valido BEFORE INSERT OR UPDATE OF subject_type, subject_id, organization_id ON public.meeting FOR EACH ROW WHEN ((new.subject_type = ''need''::text)) EXECUTE FUNCTION vt_sujeto_need_valido()'),
      ('knowledge_asset', 'knowledge_asset_procedencia_need_valida',
       'CREATE TRIGGER knowledge_asset_procedencia_need_valida BEFORE INSERT OR UPDATE OF source_type, source_id, organization_id ON public.knowledge_asset FOR EACH ROW WHEN ((new.source_type = ''need''::text)) EXECUTE FUNCTION vt_procedencia_need_valida()')
    ) AS e(tabla, disparador, definicion)
  LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_trigger t
                    WHERE t.tgrelid = ('public.' || esperado.tabla)::regclass
                      AND t.tgname = esperado.disparador AND NOT t.tgisinternal
                      AND t.tgenabled = 'O'
                      AND pg_get_triggerdef(t.oid) = esperado.definicion) THEN
      malos := malos || ' ' || esperado.disparador;
    END IF;
  END LOOP;
  IF malos <> '' THEN
    RAISE EXCEPTION '0105: postcondición: disparadores que no existen, están apagados o no son exactamente los escritos:%.', malos;
  END IF;

  SELECT string_agg(f.nombre, ' ') INTO malos
    FROM (VALUES ('vt_sujeto_need_valido',      'babde65fd5dfa82b37e2c4761207d26f'),
                 ('vt_procedencia_need_valida', 'e8d7808d1fd9d353130a61476f80e8a0')) AS f(nombre, huella)
   WHERE NOT EXISTS (SELECT 1 FROM pg_proc p
                      WHERE p.pronamespace = 'public'::regnamespace AND p.proname = f.nombre
                        AND p.pronargs = 0 AND p.prorettype = 'trigger'::regtype
                        AND p.prolang = (SELECT oid FROM pg_language WHERE lanname = 'plpgsql')
                        AND NOT p.prosecdef AND p.proconfig IS NULL
                        AND md5(p.prosrc) = f.huella);
  IF malos IS NOT NULL THEN
    RAISE EXCEPTION '0105: postcondición: funciones cuyo cuerpo o forma no es exactamente el escrito: %.', malos;
  END IF;
END
$post$;

COMMIT;
