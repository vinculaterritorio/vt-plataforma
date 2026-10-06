-- 0087_sujeto_need_valido_al_escribir.sql
-- BORRADOR DEL ENSAYO (#335, etapa 2.1). No está sellado ni vive en db/migrations.
--
-- Qué hace: en las cinco tablas que nombran una necesidad por el par tipo + id
-- (`audit_event`, `ai_interaction`, `field_origin`, `meeting` por `subject_*`;
-- `knowledge_asset` por `source_*`), un disparador comprueba AL ESCRIBIR que la
-- necesidad nombrada existe y está al alcance de quien escribe.
--
-- Qué NO es: integridad referencial. No crea dependencia: borrar la necesidad
-- después no lo impide ni toca la fila. Garantiza que la referencia era
-- verdadera cuando se escribió. Qué pasa con la historia cuando la necesidad
-- deja de existir es la pregunta 1 de §8 del diseño, y aquí no se contesta.
--
-- La regla, en una línea: la necesidad tiene que ser VISIBLE para quien escribe
-- (la función es de invocador y lee `need` con su RLS) y, además, o es de la
-- organización de la fila, o la transacción declaró `vt.alcance = 'admisibilidad'`.
--   · Sin alcance, una referencia a la necesidad de otra organización se rechaza.
--   · Con alcance, se acepta sólo sobre la necesidad que las políticas de la 0081
--     y la 0083 dejan leer. Eso es lo que el motor aceptaba antes de esta
--     migración: SIGUE ACEPTÁNDOSE, PENDIENTE DE P-32 (pregunta 8 de §8). Quitar
--     esa rama es borrar la segunda mitad del OR de las dos funciones.
--
-- Cubre INSERT y también UPDATE del sujeto en las cinco: en `field_origin` y en
-- `meeting` el rol de la aplicación puede actualizar esas columnas; en las otras
-- tres hoy no puede, y el disparador no depende de que siga sin poder.
--
-- Coste aceptado: quien escriba SIN inquilino (el propietario en una migración
-- de relleno) no ve ninguna necesidad y es rechazado. Tiene que fijar el
-- inquilino organización a organización, como hace la 0082.
--
-- No lee filas; lleva `SET LOCAL row_security = off` igual, como cable trampa.
-- Ni SECURITY DEFINER, ni BYPASSRLS, ni un GRANT.
--
-- Idempotente: CREATE OR REPLACE y DROP TRIGGER IF EXISTS antes de cada CREATE.
--
-- Cómo se revierte:
--   DROP TRIGGER IF EXISTS audit_event_sujeto_need_valido          ON audit_event;
--   DROP TRIGGER IF EXISTS ai_interaction_sujeto_need_valido       ON ai_interaction;
--   DROP TRIGGER IF EXISTS field_origin_sujeto_need_valido         ON field_origin;
--   DROP TRIGGER IF EXISTS meeting_sujeto_need_valido              ON meeting;
--   DROP TRIGGER IF EXISTS knowledge_asset_procedencia_need_valida ON knowledge_asset;
--   DROP FUNCTION IF EXISTS vt_sujeto_need_valido();
--   DROP FUNCTION IF EXISTS vt_procedencia_need_valida();

BEGIN;

SET LOCAL row_security = off;
SET LOCAL lock_timeout = '10s';

DO $propietario$
DECLARE
  ajenas text;
  vistas int;
BEGIN
  SELECT count(*),
         string_agg(format('%I (de %I)', c.relname, pg_get_userbyid(c.relowner)), ', ' ORDER BY c.relname)
           FILTER (WHERE NOT pg_has_role(current_user, c.relowner, 'USAGE'))
    INTO vistas, ajenas
    FROM pg_class c
   WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
     AND c.relname IN ('audit_event', 'ai_interaction', 'field_origin', 'meeting', 'knowledge_asset');
  IF vistas <> 5 THEN
    RAISE EXCEPTION '0087: faltan tablas: se esperaban cinco en public y hay %.', vistas;
  END IF;
  IF ajenas IS NOT NULL THEN
    RAISE EXCEPTION USING
      ERRCODE = 'insufficient_privilege',
      MESSAGE = format('0087: %s no es propietario de: %s.', current_user, ajenas),
      HINT    = 'La aplica el propietario de las tablas o un superusuario, a mano y con su recibo '
                '(runbook de migraciones, §4.2).';
  END IF;
END
$propietario$;

-- ---------------------------------------------------------------------------
-- 1. Las dos funciones. Mismo cuerpo; cambian las columnas que nombran al sujeto.
--    El mensaje no distingue «no existe» de «es de otra organización».
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION vt_sujeto_need_valido() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1
     FROM public.need n
    WHERE n.id = NEW.subject_id
      AND (n.organization_id = NEW.organization_id
           -- SIGUE ACEPTÁNDOSE, PENDIENTE DE P-32: con el alcance de revisión
           -- declarado, basta con que la RLS deje leer la necesidad.
           OR current_setting('vt.alcance', true) = 'admisibilidad');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La necesidad a la que se refiere esta fila no existe o no está al alcance de quien escribe.'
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
      AND (n.organization_id = NEW.organization_id
           -- SIGUE ACEPTÁNDOSE, PENDIENTE DE P-32 (ver vt_sujeto_need_valido).
           OR current_setting('vt.alcance', true) = 'admisibilidad');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La necesidad de procedencia no existe o no está al alcance de quien escribe.'
      USING ERRCODE = 'foreign_key_violation',
            TABLE = TG_TABLE_NAME,
            CONSTRAINT = TG_TABLE_NAME || '_procedencia_need_valida';
  END IF;
  RETURN NEW;
END
$$;

COMMENT ON FUNCTION vt_sujeto_need_valido() IS
  'Valida AL ESCRIBIR que la necesidad nombrada por (subject_type = need, subject_id) existe y '
  'está al alcance de quien escribe. De invocador: lee need con la RLS de quien escribe. No es '
  'integridad referencial: no impide borrar la necesidad después (#335).';
COMMENT ON FUNCTION vt_procedencia_need_valida() IS
  'Como vt_sujeto_need_valido, para (source_type = need, source_id) de knowledge_asset (#335).';

-- ---------------------------------------------------------------------------
-- 2. Los cinco disparadores.
--    `audit_event`: con tipo `need`, el id es obligatorio (un id nulo no
--    encuentra necesidad y se rechaza). `ai_interaction`: el id nulo se sigue
--    admitiendo, la columna es nulable por diseño.
-- ---------------------------------------------------------------------------
DROP TRIGGER IF EXISTS audit_event_sujeto_need_valido ON audit_event;
CREATE TRIGGER audit_event_sujeto_need_valido
  BEFORE INSERT OR UPDATE OF subject_type, subject_id, organization_id ON audit_event
  FOR EACH ROW WHEN (NEW.subject_type = 'need')
  EXECUTE FUNCTION vt_sujeto_need_valido();

DROP TRIGGER IF EXISTS ai_interaction_sujeto_need_valido ON ai_interaction;
CREATE TRIGGER ai_interaction_sujeto_need_valido
  BEFORE INSERT OR UPDATE OF subject_type, subject_id, organization_id ON ai_interaction
  FOR EACH ROW WHEN (NEW.subject_type = 'need' AND NEW.subject_id IS NOT NULL)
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

-- ---------------------------------------------------------------------------
-- 3. Postcondición: los cinco existen, encendidos, BEFORE por fila, en INSERT y
--    en UPDATE de tres columnas, con su función, y las funciones son de invocador.
--    tgtype 23 = por fila (1) + BEFORE (2) + INSERT (4) + UPDATE (16).
-- ---------------------------------------------------------------------------
DO $post$
DECLARE
  esperado record;
  hallado  record;
  malos    text := '';
BEGIN
  FOR esperado IN
    SELECT * FROM (VALUES
      ('audit_event',     'audit_event_sujeto_need_valido',          'vt_sujeto_need_valido'),
      ('ai_interaction',  'ai_interaction_sujeto_need_valido',       'vt_sujeto_need_valido'),
      ('field_origin',    'field_origin_sujeto_need_valido',         'vt_sujeto_need_valido'),
      ('meeting',         'meeting_sujeto_need_valido',              'vt_sujeto_need_valido'),
      ('knowledge_asset', 'knowledge_asset_procedencia_need_valida', 'vt_procedencia_need_valida')
    ) AS e(tabla, disparador, funcion)
  LOOP
    SELECT t.tgenabled, t.tgtype, cardinality(t.tgattr::int2[]) AS columnas, p.proname, p.prosecdef
      INTO hallado
      FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid
     WHERE t.tgrelid = ('public.' || esperado.tabla)::regclass
       AND t.tgname = esperado.disparador AND NOT t.tgisinternal;
    IF NOT FOUND OR hallado.tgenabled = 'D' OR hallado.tgtype <> 23 OR hallado.columnas <> 3
       OR hallado.proname <> esperado.funcion OR hallado.prosecdef THEN
      malos := malos || ' ' || esperado.disparador;
    END IF;
  END LOOP;
  IF malos <> '' THEN
    RAISE EXCEPTION '0087: postcondición: no existen, están apagados o no tienen la forma esperada:%.', malos;
  END IF;
END
$post$;

COMMIT;
