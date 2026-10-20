-- =============================================================================
-- 0114 — la firma de un indicador no se pisa ni se rehace: una definición
--        retirada no se vuelve a firmar ni a editar, y una firma no reemplaza a
--        otra (#314 grupo 4c, interina I-31, concilio del 15-10-2026).
--
-- ─── QUÉ PASABA ─────────────────────────────────────────────────────────────
-- El disparador de la 0032 (`indicator_definition_firmada_es_inmutable`)
-- empieza con
--
--     IF OLD.status <> 'firmada' THEN RETURN NEW; END IF;
--
-- y por eso protege SÓLO a las firmadas. Una RETIRADA pasaba entera:
--
--   · `UPDATE … SET formula_numerator = 'otra cosa' WHERE code = 'M-05'`
--     sobre una retirada que estuvo firmada: se aceptaba. La constancia de la
--     firma quedaba sobre una fórmula que esa persona nunca vio.
--   · `UPDATE … SET status = 'firmada', signed_by = <otra>, signed_at = now()`
--     sobre esa misma retirada: se aceptaba, y PISABA `signed_by` y
--     `signed_at`. Es lo que hacía `POST /indicators/definitions/:code/actions/sign`
--     (`indicator.service.ts`, `firmarDefinicion`): sólo miraba que no
--     estuviera `firmada`, y su `UPDATE` no llevaba condición de estado.
--
-- ─── QUÉ HACE ───────────────────────────────────────────────────────────────
-- 1. Reescribe el cuerpo de `indicator_definition_firmada_es_inmutable()`
--    (mismo nombre, mismo disparador `…_trg`, BEFORE UPDATE por fila):
--      · una firma escrita (`OLD.signed_by` no nulo) no cambia, en NINGÚN
--        estado: ni `signed_by` ni `signed_at`. Antes sólo en `firmada`;
--      · `retirada` es FINAL: no sale a ningún otro estado y no se edita
--        ninguna columna salvo `updated_at` (se compara la fila entera, así que
--        una columna que se añada mañana nace protegida);
--      · `firmada` sigue como en la 0032: la sustancia congelada, `name`,
--        `description` y `source_ref` editables, y la única salida, retirarla.
--      · `propuesta` sigue editable, como en la 0015.
--    Lo de la 0032 que ya pasaba en verde (editar la sustancia firmada,
--    desfirmar, retirar conservando la firma, renombrar) se conserva con los
--    mismos mensajes: `indicadores-m10-http.test.ts` los busca por texto.
-- 2. Un tipo nuevo en `auth_event`: `IndicatorDefinitionSigned`, el evento que
--    deja el API al firmar (I-31: «registrar en la bitácora»). Va en
--    `auth_event` y NO en `audit_event` por lo mismo que la 0074 y la 0076: la
--    definición no pertenece a ninguna organización y `audit_event` exige una
--    (NOT NULL bajo FORCE RLS); `enPlataforma` no fija inquilino. La fila lleva
--    quién firmó (`vt_identity_id`, la misma identidad que `signed_by`), el
--    CÓDIGO del indicador en `outcome_code` (catálogo, no dato de nadie) y el
--    `correlation_id` de la petición. Nada más.
--
-- La base NO exige las cuatro piezas (denominador, exclusiones, frescura,
-- fuente) al firmar: eso lo hace el API (400 que dice cuáles faltan). La
-- interina I-31 las pide en el API; en la base sólo el «volver a firmar una
-- retirada». Las semillas y las pruebas firman por SQL definiciones de conteo
-- sin denominador, y un CHECK así sobre filas con historia es otra pieza.
--
-- ─── CANDADOS Y DATOS ───────────────────────────────────────────────────────
-- No toca filas. Toma, con `lock_timeout` de 10 s:
--   · SHARE ROW EXCLUSIVE sobre `indicator_definition`: no frena lecturas
--     (catálogo de los tableros) y mientras espera nadie firma ni edita, así
--     ninguna firma corre con el cuerpo viejo a mitad del cambio;
--   · ACCESS EXCLUSIVE sobre `auth_event` (lo exige cambiar su CHECK, que
--     recorre la tabla): la escriben el ingreso y el cambio de contexto, que
--     esperan lo que dure el recorrido. El paso 0 (D14) cuenta sus filas para
--     estimarlo.
-- No lleva `SET LOCAL row_security = off` ni quita el forzado: no lee filas de
-- `indicator_definition`. El recuento informativo de abajo lee por la política
-- `indicator_definition_la_lee_cualquiera` (0079, `USING (true)`), que el
-- cable trampa exige intacta: con ella el recuento no puede salir 0 de mentira.
--
-- ─── QUÉ NO TOCA ────────────────────────────────────────────────────────────
-- Ni propietarios, ni RLS, ni políticas, ni GRANT/REVOKE, ni SECURITY DEFINER,
-- ni ninguna de las tablas que mira el cable trampa de la 0116 (challenge,
-- collaboration_invitation, match_candidate, organization, regional_observation)
-- ni la regla de la 0112: una nueva aplicación de la 0116 no aborta por ésta.
--
-- ─── PRODUCCIÓN ─────────────────────────────────────────────────────────────
-- RETENIDA (`RETENIDAS.txt`), con el paso 0 (D14) de
-- `docs/operaciones/consulta-335-paso-0.sql` medido en producción y ensayo
-- sobre copia fiel. Va detrás de la 0113 y, en las bases ya migradas, detrás
-- de la 0116 (su número es menor, pero se aplica después); es independiente de
-- la 0115. **ANTES que el API de #314 g4c**: ese API escribe
-- `IndicatorDefinitionSigned`, y sobre la base sin la 0114 firmar da 500 (el
-- CHECK de `auth_event` lo rechaza y la transacción entera, firma incluida,
-- se deshace: no queda firma sin evento). El API anterior sobre la base
-- migrada funciona igual que hoy salvo en lo que esta migración cierra:
-- volver a firmar una retirada le da 500 en vez de firmarla.
--
-- ─── CÓMO SE REVIERTE (como propietario; no se pierde ningún dato) ──────────
-- Volver a crear la función con el cuerpo de la 0032 (`CREATE OR REPLACE`,
-- copiado de `0032_indicadores.sql`), y, si no queda ninguna fila del tipo
-- nuevo, el CHECK de `auth_event` de la 0076. Con filas del tipo nuevo, el
-- CHECK viejo no entra: esas filas son bitácora y no se borran.
--
-- Idempotente: CREATE OR REPLACE, DROP CONSTRAINT IF EXISTS + ADD, y un cable
-- trampa que acepta el cuerpo de la 0032 o el de esta migración.
-- =============================================================================

BEGIN;

SET LOCAL lock_timeout = '10s';

-- ---------------------------------------------------------------------------
-- 0. Cable trampa: propietario de las dos tablas; `indicator_definition` con
--    la RLS habilitada y forzada y su política de lectura de la 0079 exacta;
--    sus diecisiete columnas; el CHECK de la firma de la 0032; un solo
--    disparador de usuario, el de la 0032, con el cuerpo de la 0032 o el de
--    ésta; y el CHECK de `auth_event` de la 0076 o el de ésta.
-- ---------------------------------------------------------------------------
DO $propietario$
DECLARE
  ajenas text;
  vistas int;
BEGIN
  SELECT count(*),
         string_agg(format('%I (de %I)', c.relname, pg_get_userbyid(c.relowner)), ', ' ORDER BY c.relname)
           FILTER (WHERE NOT (pg_has_role(current_user, c.relowner, 'USAGE')
                              OR (SELECT r.rolsuper FROM pg_roles r WHERE r.rolname = current_user)))
    INTO vistas, ajenas
    FROM pg_class c
   WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
     AND c.relname IN ('indicator_definition', 'auth_event');
  IF vistas <> 2 THEN
    RAISE EXCEPTION '0114: faltan tablas: se esperaban indicator_definition y auth_event y hay %.', vistas;
  END IF;
  IF ajenas IS NOT NULL THEN
    RAISE EXCEPTION USING
      ERRCODE = 'insufficient_privilege',
      MESSAGE = format('0114: %s no es propietario de: %s.', current_user, ajenas),
      HINT    = 'La aplica el propietario o un superusuario, a mano y con su recibo (runbook de migraciones, §4.2).';
  END IF;

  IF NOT (SELECT c.relrowsecurity AND c.relforcerowsecurity FROM pg_class c
           WHERE c.oid = 'public.indicator_definition'::regclass) THEN
    RAISE EXCEPTION '0114: indicator_definition llega sin la RLS habilitada y forzada (0079). Se mide otra vez antes de aplicar.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy p
                  WHERE p.polrelid = 'public.indicator_definition'::regclass
                    AND p.polname = 'indicator_definition_la_lee_cualquiera'
                    AND p.polcmd = 'r' AND p.polpermissive AND p.polroles = '{0}'::oid[]
                    AND pg_get_expr(p.polqual, p.polrelid) = 'true') THEN
    RAISE EXCEPTION '0114: indicator_definition_la_lee_cualquiera ya no es la de la 0079: el recuento de abajo podría no ver todas las filas.';
  END IF;

  IF (SELECT string_agg(a.attname, ',' ORDER BY a.attnum) FROM pg_attribute a
       WHERE a.attrelid = 'public.indicator_definition'::regclass AND a.attnum > 0 AND NOT a.attisdropped)
     IS DISTINCT FROM 'id,code,name,description,formula_numerator,formula_denominator,exclusions,window_label,freshness_hours,unit,scope_level,source_ref,status,signed_by,signed_at,created_at,updated_at' THEN
    RAISE EXCEPTION USING
      MESSAGE = '0114: las columnas de indicator_definition no son las diecisiete medidas (0015).',
      HINT    = 'Una columna nueva se clasifica antes: sustancia (congelada al firmar) o rótulo (editable).';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint k
                  WHERE k.conrelid = 'public.indicator_definition'::regclass
                    AND k.conname = 'indicator_definition_firma_coherente'
                    AND pg_get_constraintdef(k.oid) = 'CHECK ((((signed_by IS NULL) = (signed_at IS NULL)) AND ((status <> ''firmada''::text) OR (signed_by IS NOT NULL)) AND ((status <> ''propuesta''::text) OR (signed_by IS NULL))))') THEN
    RAISE EXCEPTION '0114: indicator_definition_firma_coherente no es la de la 0032. Se mide otra vez antes de aplicar.';
  END IF;

  IF (SELECT count(*) FROM pg_trigger t
       WHERE t.tgrelid = 'public.indicator_definition'::regclass AND NOT t.tgisinternal) <> 1
     OR NOT EXISTS (SELECT 1 FROM pg_trigger t
                     WHERE t.tgrelid = 'public.indicator_definition'::regclass
                       AND t.tgname = 'indicator_definition_firmada_es_inmutable_trg'
                       AND t.tgfoid = 'public.indicator_definition_firmada_es_inmutable()'::regprocedure) THEN
    RAISE EXCEPTION '0114: indicator_definition no tiene exactamente el disparador de la 0032. Se mide otra vez antes de aplicar.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc p
                  WHERE p.oid = 'public.indicator_definition_firmada_es_inmutable()'::regprocedure
                    AND NOT p.prosecdef
                    AND md5(p.prosrc) IN ('b24590ad986b56a50562e6275aa60660', '5125f7a57e33faae16d537e43b1c6b93')) THEN
    RAISE EXCEPTION '0114: indicator_definition_firmada_es_inmutable no es la de la 0032 ni la de esta migración. Se mide otra vez antes de aplicar.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint k
                  WHERE k.conrelid = 'public.auth_event'::regclass
                    AND k.conname = 'auth_event_event_type_check'
                    AND pg_get_constraintdef(k.oid) IN (
                      'CHECK ((event_type = ANY (ARRAY[''LoginStarted''::text, ''LoginSucceeded''::text, ''LoginFailed''::text, ''IdentityLinked''::text, ''LinkRequested''::text, ''ContextSwitched''::text, ''SessionRevoked''::text, ''PlatformGrantNotApplied''::text, ''PlatformAdminGranted''::text])))',
                      'CHECK ((event_type = ANY (ARRAY[''LoginStarted''::text, ''LoginSucceeded''::text, ''LoginFailed''::text, ''IdentityLinked''::text, ''LinkRequested''::text, ''ContextSwitched''::text, ''SessionRevoked''::text, ''PlatformGrantNotApplied''::text, ''PlatformAdminGranted''::text, ''IndicatorDefinitionSigned''::text])))')) THEN
    RAISE EXCEPTION '0114: auth_event_event_type_check no es el de la 0076 ni el de esta migración. Se mide otra vez antes de aplicar.';
  END IF;
END
$propietario$;

LOCK TABLE indicator_definition IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE auth_event IN ACCESS EXCLUSIVE MODE;

-- ---------------------------------------------------------------------------
-- 1. Informativo, no aborta: lo que el paso 0 (D14) ya midió en producción.
--    Sólo códigos de indicador (catálogo) y recuentos.
-- ---------------------------------------------------------------------------
DO $datos$
DECLARE
  incompletas int;
  cuales      text;
  retiradas   int;
  con_firma   int;
BEGIN
  SELECT count(*),
         string_agg(code, ', ' ORDER BY code)
    INTO incompletas, cuales
    FROM indicator_definition
   WHERE status = 'firmada'
     AND (NULLIF(btrim(formula_denominator), '') IS NULL
          OR NULLIF(btrim(exclusions), '') IS NULL
          OR freshness_hours IS NULL
          OR NULLIF(btrim(source_ref), '') IS NULL);
  SELECT count(*), count(*) FILTER (WHERE signed_by IS NOT NULL)
    INTO retiradas, con_firma
    FROM indicator_definition WHERE status = 'retirada';
  RAISE NOTICE '0114: % firmada(s) sin alguna de las cuatro piezas (%); % retirada(s), % con firma. No se corrige nada: quedan como están.',
    incompletas, COALESCE(cuales, 'ninguna'), retiradas, con_firma;
END
$datos$;

-- ---------------------------------------------------------------------------
-- 2. El disparador: el mismo, con el cuerpo nuevo.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION indicator_definition_firmada_es_inmutable()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  -- Una firma escrita no se borra ni se pisa, esté la definición como esté.
  -- Hasta la 0114 esto sólo valía para `firmada`, y volver a firmar una
  -- retirada reemplazaba quién y cuándo.
  IF OLD.signed_by IS NOT NULL
     AND (NEW.signed_by IS DISTINCT FROM OLD.signed_by
          OR NEW.signed_at IS DISTINCT FROM OLD.signed_at)
  THEN
    RAISE EXCEPTION
      'Una firma no se borra: % la firmó % el %. Para dejar de usar el indicador, retíralo '
      '(status = ''retirada''), que conserva la constancia.',
      OLD.code, OLD.signed_by, OLD.signed_at
      USING ERRCODE = 'raise_exception';
  END IF;

  IF OLD.status = 'propuesta' THEN
    RETURN NEW;   -- mientras es propuesta se discute y se edita: para eso está.
  END IF;

  -- Retirada es final: no se vuelve a firmar, ni a proponer, ni se edita.
  -- Se compara la fila entera salvo `updated_at`, para que una columna nueva
  -- nazca protegida.
  IF OLD.status = 'retirada' THEN
    IF NEW.status IS DISTINCT FROM 'retirada' THEN
      RAISE EXCEPTION
        'Una definición retirada no se vuelve a firmar ni a proponer: % se retiró. Si hace falta, '
        'se registra otra definición con otro código.',
        OLD.code
        USING ERRCODE = 'raise_exception';
    END IF;
    IF (to_jsonb(NEW) - 'updated_at') IS DISTINCT FROM (to_jsonb(OLD) - 'updated_at') THEN
      RAISE EXCEPTION
        'No se edita una definición retirada: % se retiró y su serie histórica se calculó con lo '
        'que tiene escrito.',
        OLD.code
        USING ERRCODE = 'raise_exception';
    END IF;
    RETURN NEW;
  END IF;

  -- Firmada: lo de la 0032, sin cambios.
  IF NEW.code                IS DISTINCT FROM OLD.code
     OR NEW.formula_numerator   IS DISTINCT FROM OLD.formula_numerator
     OR NEW.formula_denominator IS DISTINCT FROM OLD.formula_denominator
     OR NEW.exclusions          IS DISTINCT FROM OLD.exclusions
     OR NEW.window_label        IS DISTINCT FROM OLD.window_label
     OR NEW.freshness_hours     IS DISTINCT FROM OLD.freshness_hours
     OR NEW.unit                IS DISTINCT FROM OLD.unit
     OR NEW.scope_level         IS DISTINCT FROM OLD.scope_level
  THEN
    RAISE EXCEPTION
      'No se edita lo que ya está firmado: % lleva la firma de % desde %. Cambiar la fórmula por '
      'detrás dejaría una serie histórica calculada de dos maneras bajo la misma firma.',
      OLD.code, OLD.signed_by, OLD.signed_at
      USING ERRCODE = 'raise_exception';
  END IF;

  -- Salida prevista: retirar. Cualquier otro estado sería desfirmar, y eso ya
  -- lo cortó el primer control.
  IF NEW.status NOT IN ('firmada', 'retirada') THEN
    RAISE EXCEPTION
      'Una firma no se borra: % está firmada. Para dejar de usarla, retírala (status = ''retirada'').',
      OLD.code
      USING ERRCODE = 'raise_exception';
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION indicator_definition_firmada_es_inmutable() IS
  'Lo firmado no se toca (0032) y la firma no se pisa ni se rehace (0114, #314 g4c, I-31): '
  'una firma escrita no cambia en ningún estado; retirada es final (ni se vuelve a firmar ni se '
  'edita); firmada congela la sustancia y sólo sale a retirada; propuesta se edita.';

-- ---------------------------------------------------------------------------
-- 3. El evento de la firma, en la bitácora de plataforma.
-- ---------------------------------------------------------------------------
ALTER TABLE auth_event DROP CONSTRAINT IF EXISTS auth_event_event_type_check;
ALTER TABLE auth_event ADD CONSTRAINT auth_event_event_type_check
  CHECK (event_type IN ('LoginStarted','LoginSucceeded','LoginFailed',
                        'IdentityLinked','LinkRequested','ContextSwitched',
                        'SessionRevoked','PlatformGrantNotApplied',
                        'PlatformAdminGranted','IndicatorDefinitionSigned'));

-- ---------------------------------------------------------------------------
-- 4. Postcondición sobre el catálogo, por VALORES EXACTOS.
-- ---------------------------------------------------------------------------
DO $post$
BEGIN
  IF NOT (SELECT c.relrowsecurity AND c.relforcerowsecurity FROM pg_class c
           WHERE c.oid = 'public.indicator_definition'::regclass) THEN
    RAISE EXCEPTION '0114: postcondición: indicator_definition quedó sin la RLS habilitada y forzada.';
  END IF;

  IF (SELECT count(*) FROM pg_trigger t
       WHERE t.tgrelid = 'public.indicator_definition'::regclass AND NOT t.tgisinternal) <> 1
     OR NOT EXISTS (SELECT 1 FROM pg_trigger t
                     WHERE t.tgrelid = 'public.indicator_definition'::regclass
                       AND t.tgname = 'indicator_definition_firmada_es_inmutable_trg' AND NOT t.tgisinternal
                       AND t.tgenabled = 'O'
                       AND t.tgfoid = 'public.indicator_definition_firmada_es_inmutable()'::regprocedure
                       AND pg_get_triggerdef(t.oid) =
                           'CREATE TRIGGER indicator_definition_firmada_es_inmutable_trg BEFORE UPDATE ON public.indicator_definition FOR EACH ROW EXECUTE FUNCTION indicator_definition_firmada_es_inmutable()') THEN
    RAISE EXCEPTION '0114: postcondición: el disparador indicator_definition_firmada_es_inmutable_trg no existe, está apagado, no es el único de usuario o no es exactamente el escrito.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_proc p
                  WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'indicator_definition_firmada_es_inmutable'
                    AND p.pronargs = 0 AND p.prorettype = 'trigger'::regtype
                    AND p.prolang = (SELECT oid FROM pg_language WHERE lanname = 'plpgsql')
                    AND NOT p.prosecdef AND p.proconfig IS NULL
                    AND md5(p.prosrc) = '5125f7a57e33faae16d537e43b1c6b93') THEN
    RAISE EXCEPTION '0114: postcondición: la función indicator_definition_firmada_es_inmutable no es exactamente la escrita (cuerpo o forma).';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint k
                  WHERE k.conrelid = 'public.auth_event'::regclass
                    AND k.conname = 'auth_event_event_type_check' AND k.convalidated
                    AND pg_get_constraintdef(k.oid) = 'CHECK ((event_type = ANY (ARRAY[''LoginStarted''::text, ''LoginSucceeded''::text, ''LoginFailed''::text, ''IdentityLinked''::text, ''LinkRequested''::text, ''ContextSwitched''::text, ''SessionRevoked''::text, ''PlatformGrantNotApplied''::text, ''PlatformAdminGranted''::text, ''IndicatorDefinitionSigned''::text])))') THEN
    RAISE EXCEPTION '0114: postcondición: auth_event_event_type_check no es exactamente el escrito.';
  END IF;
END
$post$;

COMMIT;
