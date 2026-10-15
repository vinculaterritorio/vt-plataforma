-- 0113_la_autoridad_de_una_organizacion_la_escribe_la_plataforma.sql — #388 (O-1 del CONTRA de #355). RETENIDA.
--
-- ─── QUÉ PASABA ─────────────────────────────────────────────────────────────
-- `organization` no lleva RLS (es el directorio del ecosistema, 0047) y desde la
-- 0050 `vt_app_runtime` tiene `UPDATE` sobre la tabla ENTERA
-- (`0050_organizacion_ficha.sql:72`). Medido en un clon con 98 migraciones:
--   A1 · el gobierno regional de Ñuble, con su inquilino y sin alcance, hace
--        `UPDATE organization SET region = 'Ñuble' WHERE id = <empresa del Biobío>`
--        → UPDATE 1, y con `observacion` lee una necesidad más: metió una empresa
--        ajena en su ventana.
--   A2 · el mismo cambia el `kind` de una organización ajena sin historia.
-- Por el API no se llega: la región la escribe sólo `platform.admin`
-- (`platform-admin.repository.ts`, dentro de `withPlatformContext`) y la ficha
-- propia (`organizations.controller.ts`) admite sólo abbreviation, email,
-- website, description y comunaCut. Faltaba la segunda barrera, en la base.
--
-- ─── QUÉ HACE (interina de #388: la más protectora y reversible) ─────────────
-- Las columnas de AUTORIDAD de una organización —`id`, `legal_name`, `kind`,
-- `region`, `ecosystem_id`, `created_at`— no las cambia ningún inquilino, ni de
-- una organización ajena ni de la PROPIA. Sólo las cambia:
--   · el alcance de plataforma verificado (`vt_alcance_de_plataforma()`: el API
--     declaró `vt.alcance = plataforma` Y la identidad de la sesión está en
--     `platform_admin` con la persona habilitada, 0075);
--   · el propietario de la tabla (`vt_migrator`, o quien sea miembro suyo) y el
--     superusuario: migraciones, siembras y guiones de operación
--     (`scripts/datos/*.sql`). NADIE MÁS: un rol que no sea ninguno de los dos
--     —el de la aplicación, uno de lectura o de BI al que alguien diera UPDATE—
--     queda sujeto a la regla (CONTRA de #388, H1). LÍMITE ESCRITO: la base no
--     distingue a la persona que opera con esas credenciales; eso lo cubre el
--     runbook.
-- Siguen editables por la ficha propia, sin cambio: abbreviation, email,
-- website, description, comuna_cut (y updated_at, que pone el servidor;
-- busqueda es generada).
--
-- Mecanismo: disparador BEFORE UPDATE, no privilegio por columna. El API de
-- plataforma y el de un inquilino escriben con el MISMO rol de base
-- (`vt_app_runtime`): un `REVOKE UPDATE (region, kind…)` cerraría también la
-- administración. Lo que los distingue es el alcance de la sesión, y eso sólo
-- lo ve un disparador. No hay `NOT VALID`: el disparador no valida filas
-- existentes, sólo escrituras futuras; no hay relleno ni datos que abortar.
--
-- Error: 42501 (insufficient_privilege) con la restricción
-- `organization_autoridad_solo_plataforma`. El API no llega a dispararlo (sus
-- dos caminos no escriben esas columnas sin plataforma); si un día llega,
-- `conLaReglaDeLaBase` lo traduce a 403 con el mensaje (qué pasó y qué hacer).
--
-- La función fija su `search_path` (pg_catalog, public, pg_temp), como la de
-- la 0085: el rol de la aplicación tiene TEMP, y con `pg_temp` delante una vista
-- temporal `pg_roles`, o tablas temporales `platform_admin`/`vt_identity`/
-- `person`, decidirían la exención (CONTRA de #388, H2). Fijarla protege también
-- la llamada anidada a `vt_alcance_de_plataforma()`.
--
-- Orden de disparadores: `organization_la_autoridad_…` corre ANTES que
-- `organization_tipo_no_cambia_con_historia` (0085) y que
-- `organization_tipo_no_cambia_si_observa` (0112), por nombre. Con alcance de
-- plataforma, esas dos siguen decidiendo si el tipo puede cambiar.
--
-- ─── QUÉ SE DESHARÍA ─────────────────────────────────────────────────────────
-- `DROP TRIGGER organization_la_autoridad_la_escribe_la_plataforma ON organization;`
-- `DROP FUNCTION vt_organization_autoridad_solo_plataforma();` No toca filas.
--
-- ─── RETENIDA ────────────────────────────────────────────────────────────────
-- Paso 0 en producción, en sólo lectura: `docs/operaciones/consulta-388-paso-0.sql`
-- (columnas, disparadores, RLS y, sobre todo, con qué rol escribe el API: si el
-- API de producción escribiera como propietario o superusuario, el disparador lo
-- eximiría y no cerraría nada). Va ANTES de que la administración marque un
-- gobierno regional real (I-29).
--
-- Ni SECURITY DEFINER, ni BYPASSRLS, ni GRANT ni REVOKE.

BEGIN;

SET LOCAL lock_timeout = '10s';

-- ─── Precondiciones: se aplica sólo sobre la postura medida ──────────────────
DO $$
DECLARE
  columnas text;
BEGIN
  IF to_regclass('public.organization') IS NULL THEN
    RAISE EXCEPTION '0113: no existe public.organization.';
  END IF;
  IF to_regprocedure('public.vt_alcance_de_plataforma()') IS NULL THEN
    RAISE EXCEPTION '0113: no existe vt_alcance_de_plataforma() (0075): sin ella no hay forma de reconocer a la administración.';
  END IF;
  IF to_regrole('vt_app_runtime') IS NULL THEN
    RAISE EXCEPTION '0113: no existe el rol vt_app_runtime.';
  END IF;
  IF NOT (pg_has_role(current_user, (SELECT c.relowner FROM pg_class c WHERE c.oid = 'public.organization'::regclass), 'USAGE')
          OR (SELECT r.rolsuper FROM pg_roles r WHERE r.rolname = current_user)) THEN
    RAISE EXCEPTION USING
      ERRCODE = 'insufficient_privilege',
      MESSAGE = format('0113: %s no es propietario de organization.', current_user);
  END IF;
  IF (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = 'public.organization'::regclass) THEN
    RAISE EXCEPTION '0113: organization lleva RLS y se midió sin ella: se mide otra vez antes de aplicar.';
  END IF;
  -- Las columnas, todas: si aparece una nueva, se clasifica (autoridad o ficha) antes de aplicar.
  SELECT string_agg(a.attname, ',' ORDER BY a.attname) INTO columnas
    FROM pg_attribute a
   WHERE a.attrelid = 'public.organization'::regclass AND a.attnum > 0 AND NOT a.attisdropped;
  IF columnas IS DISTINCT FROM
     'abbreviation,busqueda,comuna_cut,created_at,description,ecosystem_id,email,id,kind,legal_name,region,updated_at,website' THEN
    RAISE EXCEPTION '0113: las columnas de organization no son las medidas (%): clasifica la nueva antes de aplicar.', columnas;
  END IF;
  IF (SELECT a.attgenerated FROM pg_attribute a WHERE a.attrelid = 'public.organization'::regclass AND a.attname = 'busqueda') <> 's' THEN
    RAISE EXCEPTION '0113: organization.busqueda ya no es generada: se clasifica antes de aplicar.';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid = 'public.organization'::regclass AND NOT t.tgisinternal
              AND t.tgname NOT IN ('organization_tipo_no_cambia_con_historia', 'organization_tipo_no_cambia_si_observa')) THEN
    RAISE EXCEPTION '0113: organization tiene un disparador de usuario que no es el de la 0085 ni el de la 0112: se mide otra vez antes de aplicar.';
  END IF;
END $$;

-- ─── La regla ─────────────────────────────────────────────────────────────────
CREATE FUNCTION vt_organization_autoridad_solo_plataforma()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF (NEW.id, NEW.legal_name, NEW.kind, NEW.region, NEW.ecosystem_id, NEW.created_at)
     IS NOT DISTINCT FROM
     (OLD.id, OLD.legal_name, OLD.kind, OLD.region, OLD.ecosystem_id, OLD.created_at) THEN
    RETURN NEW;
  END IF;
  IF vt_alcance_de_plataforma() THEN
    RETURN NEW;
  END IF;
  IF pg_has_role(current_user, (SELECT c.relowner FROM pg_class c WHERE c.oid = TG_RELID), 'USAGE')
     OR (SELECT r.rolsuper FROM pg_roles r WHERE r.rolname = current_user) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'El nombre legal, el tipo y la región de una organización sólo los cambia la administración de la plataforma.'
    USING ERRCODE = 'insufficient_privilege',
          CONSTRAINT = 'organization_autoridad_solo_plataforma',
          HINT = 'Pide el cambio a la administración de la plataforma; desde la ficha propia se editan la abreviatura, el correo, el sitio, la descripción y la comuna.';
END
$$;

COMMENT ON FUNCTION vt_organization_autoridad_solo_plataforma() IS
  'Las columnas de autoridad de organization (id, legal_name, kind, region, ecosystem_id, created_at) '
  'sólo las cambia el alcance de plataforma verificado, el propietario de la tabla o el superusuario; '
  'ningún otro rol, ni un inquilino sobre la propia (0113, #388).';

CREATE TRIGGER organization_la_autoridad_la_escribe_la_plataforma
  BEFORE UPDATE ON organization
  FOR EACH ROW EXECUTE FUNCTION vt_organization_autoridad_solo_plataforma();

-- ─── Postcondición: lo escrito es lo que quedó ───────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger t
     WHERE t.tgrelid = 'public.organization'::regclass
       AND t.tgname = 'organization_la_autoridad_la_escribe_la_plataforma'
       AND t.tgenabled = 'O'
       AND pg_get_triggerdef(t.oid) =
           'CREATE TRIGGER organization_la_autoridad_la_escribe_la_plataforma BEFORE UPDATE ON public.organization FOR EACH ROW EXECUTE FUNCTION vt_organization_autoridad_solo_plataforma()') THEN
    RAISE EXCEPTION '0113: postcondición: el disparador no existe, está apagado o no es exactamente el escrito.';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid = 'public.organization'::regclass AND NOT t.tgisinternal
              AND t.tgname NOT IN ('organization_tipo_no_cambia_con_historia', 'organization_tipo_no_cambia_si_observa',
                                   'organization_la_autoridad_la_escribe_la_plataforma')) THEN
    RAISE EXCEPTION '0113: postcondición: organization tiene un disparador de usuario que no es el de la 0085, la 0112 ni la 0113.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p
     WHERE p.oid = 'public.vt_organization_autoridad_solo_plataforma()'::regprocedure
       AND NOT p.prosecdef
       AND p.proconfig = ARRAY['search_path=pg_catalog, public, pg_temp']
       AND p.prosrc LIKE '%TG_RELID%'
       AND p.prosrc NOT LIKE '%vt_app_runtime%'
       AND p.prosrc LIKE '%vt_alcance_de_plataforma()%'
       AND p.prosrc LIKE '%NEW.region%'
       AND p.prosrc LIKE '%NEW.kind%'
       AND p.prosrc LIKE '%NEW.legal_name%') THEN
    RAISE EXCEPTION '0113: postcondición: la función no es la escrita (SECURITY DEFINER, sin search_path fijo, exención distinta o sin las columnas de autoridad).';
  END IF;
  IF (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = 'public.organization'::regclass) THEN
    RAISE EXCEPTION '0113: postcondición: organization quedó con RLS.';
  END IF;
END $$;

COMMIT;
