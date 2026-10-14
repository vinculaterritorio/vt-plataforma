-- =============================================================================
-- 0100 — la empresa LEE el matching de su desafío: la lista corta y las
--        invitaciones, sin escribir nada (#353; decisión del dueño del
--        13-10-2026, L-214). El corte. Tercera y última pieza tras la 0095
--        (#351, acceso aditivo de la Secretaría Técnica) y la pantalla (#352).
--
-- QUÉ HABÍA. Medido el 14-10-2026 sobre una base construida desde las 84
-- migraciones (hasta la 0098), como `vt_app_runtime`:
--   · `match_candidate` tiene cuatro políticas: la de la organización dueña del
--     desafío (`match_candidate_tenant_isolation`, 0014:179, FOR ALL: lee y
--     escribe todo lo suyo) y las tres de quien gestiona el matching (0095).
--   · `collaboration_invitation` tiene cinco: la de la organización dueña
--     (`collaboration_invitation_tenant_isolation`, 0014:183, FOR ALL), las dos
--     de la invitada (0089) y las dos de quien gestiona (0095).
-- Con las dos FOR ALL de la 0014, la empresa dueña propone, pone en lista
-- corta, descarta, invita, materializa vencimientos y lee los candidatos
-- propuestos y descartados. Por las rutas lo impide desde #353 el guard
-- (`match.manage` exige `gestor_regional` en una organización `operador`); en
-- la base, nada.
--
-- LA DECISIÓN DEL DUEÑO (13-10-2026, L-214;
-- `gobernanza/propuestas/PROPUESTA_QUIEN_GESTIONA_EL_MATCHING.md`):
--   · gestiona el matching la Secretaría Técnica («A»);
--   · qué ve la empresa del proceso de su desafío: «Lista corta e
--     invitaciones». No ve a los descartados ni a los propuestos.
--
-- ─── QUÉ HACE ───────────────────────────────────────────────────────────────
-- Reemplaza las dos políticas FOR ALL de la dueña (0014) por:
--   · `match_candidate_la_duena_lee_su_lista_corta` (SELECT): la dueña lee sus
--     candidatos `en_shortlist`, y sólo esos. Un `propuesto` o un `descartado`
--     no existe para ella, ni en el listado ni por su id.
--   · `collaboration_invitation_la_lee_su_duena` (SELECT): la dueña lee las
--     invitaciones de su desafío con su estado. Toda invitación cuelga de un
--     candidato en lista corta (la clave compuesta
--     `collaboration_invitation_candidato_en_shortlist`, 0014, RF-004), así que
--     esta lectura no destapa ningún candidato que la otra esconda: un
--     candidato con invitación no se puede descartar (la misma clave lo
--     impide), y queda en lista corta.
--   · Ninguna política de INSERT ni de UPDATE para la dueña… salvo que la dueña
--     sea ella misma la que gestiona: `kind = 'operador'`
--     (`match_candidate_lo_gestiona_el_operador_dueno` y
--     `collaboration_invitation_la_gestiona_el_operador_dueno`, FOR ALL). Es la
--     MISMA regla de tipo que la 0095 exige para gestionar un desafío ajeno,
--     escrita para el propio, y la que el guard exige junto al rol. Hoy no
--     alcanza a nadie —`gestor_regional` no crea desafíos (`challenge.create`)
--     y la 0085 ata ese rol al tipo `operador`—, pero sin ella un desafío de un
--     operador no lo gestionaría nadie, y la pantalla de #352 le ofrece
--     `manage` sobre lo suyo.
--
-- OPERACIÓN (`vt_migrator`) CONSERVA LO QUE TENÍA, CON INQUILINO. Las dos FOR
-- ALL de la 0014 eran también las que dejaban al dueño de las tablas —sujeto a
-- RLS por FORCE (ADR-043)— sembrar, corregir y limpiar con `vt.organization_id`
-- fijado (`db/seed-dev.sql`, los fixtures de las pruebas, una corrección de
-- datos en producción). Sin ellas, `vt_migrator` con el inquilino de una
-- empresa leería sólo la lista corta y BORRARÍA CERO FILAS sin error. Se le
-- da su propia política, nombrada y `TO vt_migrator`, con la MISMA condición
-- que tenía (la organización del inquilino): no gana nada que no tuviera.
-- No es `USING (true)` y no la alcanza la aplicación: `vt_app_runtime` no es
-- miembro de `vt_migrator`, y la postcondición lo comprueba (la aplicación
-- nunca se conecta como `vt_migrator`, ADR-043, `roles-adr043.test.ts`).
--
-- LA REGLA VA POR TIPO EN LA BASE (lección de la 0081/0085). El guard mira el
-- ROL y el TIPO; la base sólo conoce el TIPO del inquilino (`organization.kind`
-- de `vt.organization_id`, que pone el servidor desde la sesión, ADR-026), como
-- en la 0088. Quien tiene dos membresías —una en una empresa y otra en la
-- Secretaría Técnica— y trabaja con el contexto de la empresa escribe con el
-- inquilino de la empresa: la base no le deja escribir nada, aunque el guard
-- fallara. Con el contexto de la Secretaría Técnica, escribe por las políticas
-- de la 0095, que exigen el alcance de matching, el tipo y la región.
--
-- ─── LO QUE NO CAMBIA ───────────────────────────────────────────────────────
--   · Lo que la 0095 abrió a quien gestiona (siete políticas y dos
--     disparadores): intacto. La postcondición lo comprueba.
--   · Lo de la invitada (0089): lee su invitación vigente y la RESPONDE con el
--     alcance de invitación. Eso incluye a la propia empresa cuando la
--     Secretaría Técnica invitó, en su nombre, una capacidad compartida de la
--     empresa (I-19, #352 H1): la empresa la responde COMO INVITADA, por la
--     política `collaboration_invitation_la_responde_la_invitada`, no como
--     dueña. El API de #353 la responde por ese camino.
--   · RF-004 (P0): la clave compuesta y los CHECK de la 0014 no se tocan.
--   · Los disparadores de la 0089, 0094, 0096 y 0098: ninguno se redefine.
--
-- ─── LO QUE LA DUEÑA PIERDE, Y SE DICE ──────────────────────────────────────
--   · Materializar el vencimiento de sus invitaciones
--     (`POST /collaboration-invitations/actions/expire-overdue`): la ruta es de
--     `match.manage` y la base no le deja actualizar. La vigencia se calcula
--     con el reloj (0014, 0089): una `enviada` vencida no se lee como vigente
--     aunque nadie la pase a `expirada`. Quién la materializa desde la
--     Secretaría Técnica es #368, fuera de esta pieza.
--   · La C-7 de la 0098 («la dueña sigue pudiendo, por SQL, sacar una
--     respondida hacia enviada o expirada»): ya no puede. Más protector.
--   · La copia de la organización (`organization.export`) y el inventario
--     llevan de `match_candidate` lo que la organización lee: la lista corta.
--
-- ─── ORDEN DE DESPLIEGUE ────────────────────────────────────────────────────
-- Migración y API de #353 van JUNTOS, migración primero:
--   · API viejo sobre la base migrada: la empresa ve en la pantalla de #352
--     sólo la lista corta (ya filtraba); si una empresa responde una invitación
--     a sí misma, el API viejo la escribe por el camino de la dueña y la base
--     la deja en cero filas → 409 «ya no admite respuesta». Proponer, lista
--     corta, descartar e invitar desde la empresa (la pantalla de #352 no los
--     ofrece; sólo por el API a mano): el API viejo los acepta y la base los
--     rechaza; un INSERT viola RLS → 500 y se deshace entero, pero un UPDATE
--     toca cero filas sin error, el API viejo apunta el evento en la bitácora
--     y CONFIRMA antes de fallar al serializar (500): queda un evento de algo
--     que no ocurrió. Por eso la ventana entre migrar y desplegar tiene que ser
--     corta; el API de #353 no escribe evento con cero filas. La Secretaría
--     Técnica no cambia.
--   · API nuevo sobre la base sin migrar: el guard ya devuelve 403 a la
--     empresa; la empresa sigue LEYENDO los propuestos y descartados por RLS
--     (la pantalla no los pinta). Lo que falta es la segunda barrera.
--
-- ─── ENSAYO EN UNA COPIA FIEL DE PRODUCCIÓN (NO MEDIDO al escribirla) ───────
-- Según `docs/operaciones/RUNBOOK_MIGRACIONES_PRODUCCION.md`: respaldo sin
-- `--no-owner`, copia con los propietarios de producción, y antes de aplicar,
-- como superusuario y en sólo lectura sobre la copia:
--     SELECT o.kind, mc.status, count(*) FROM match_candidate mc
--       JOIN organization o ON o.id = mc.organization_id GROUP BY 1, 2;
--     SELECT o.kind, count(*) FROM collaboration_invitation ci
--       JOIN organization o ON o.id = ci.organization_id GROUP BY 1;
-- Lo que salga con kind <> 'operador' y status <> 'en_shortlist' es lo que la
-- dueña deja de leer (no se borra). Luego `migrar.mjs` como `vt_migrator` y el
-- mismo par de consultas con `SET ROLE vt_app_runtime` y el inquilino de una
-- empresa: cero `propuesto`, cero `descartado`.
--
-- ─── #339 / LEARN-061 ───────────────────────────────────────────────────────
-- Esta migración NO lee ni toca filas: crea una función, reemplaza políticas y
-- comprueba el catálogo. No añade ni valida claves ni hace UPDATE, DELETE o
-- INSERT … SELECT. Por eso no lleva `SET LOCAL row_security = off`. La
-- postcondición lee el catálogo y llama a la función sin inquilino.
--
-- ─── LO QUE NO SE HACE ──────────────────────────────────────────────────────
-- Ni SECURITY DEFINER, ni BYPASSRLS, ni `USING (true)`, ni cambios de GRANT
-- (LEARN-040): `vt_app_runtime` conserva SELECT, INSERT y UPDATE sobre las dos
-- tablas (0014); los permisos dicen QUÉ puede hacer el rol, las políticas
-- CUÁNDO. Sin triggers de auditoría: el API ya audita cada acto (S1 de la 0095).
--
-- ─── CÓMO SE REVIERTE (como dueño de las tablas, en una transacción) ────────
--   DROP POLICY IF EXISTS match_candidate_la_duena_lee_su_lista_corta ON match_candidate;
--   DROP POLICY IF EXISTS match_candidate_lo_gestiona_el_operador_dueno ON match_candidate;
--   DROP POLICY IF EXISTS collaboration_invitation_la_lee_su_duena ON collaboration_invitation;
--   DROP POLICY IF EXISTS collaboration_invitation_la_gestiona_el_operador_dueno ON collaboration_invitation;
--   DROP POLICY IF EXISTS match_candidate_operacion_con_inquilino ON match_candidate;
--   DROP POLICY IF EXISTS collaboration_invitation_operacion_con_inquilino ON collaboration_invitation;
--   CREATE POLICY match_candidate_tenant_isolation ON match_candidate
--     USING (organization_id = vt_current_org()) WITH CHECK (organization_id = vt_current_org());
--   CREATE POLICY collaboration_invitation_tenant_isolation ON collaboration_invitation
--     USING (organization_id = vt_current_org()) WITH CHECK (organization_id = vt_current_org());
--   DROP FUNCTION IF EXISTS vt_inquilino_gestiona_el_matching();
-- No pierde datos: ninguna fila se toca.
--
-- Idempotente: CREATE OR REPLACE, y DROP … IF EXISTS antes de cada alta.
-- =============================================================================

BEGIN;

-- CREATE/DROP POLICY toman ACCESS EXCLUSIVE sobre las dos tablas. La espera es
-- la de la 0091/0098: la mitad de `deadlock_timeout`, entre 100 ms y 1 s. Si
-- alguien las tiene ocupadas, la migración aborta entera antes que encolar a la
-- aplicación detrás.
DO $espera$
DECLARE
  detector_ms bigint;
BEGIN
  detector_ms := (extract(epoch FROM current_setting('deadlock_timeout')::interval) * 1000)::bigint;
  PERFORM set_config('lock_timeout', least(1000, greatest(100, detector_ms / 2))::text || 'ms', true);
END
$espera$;

-- ---------------------------------------------------------------------------
-- 0. Qué tiene que haber, y quién migra. Lo de la 0095 tiene que estar: esta
--    migración le quita la escritura a la dueña porque ya la tiene quien
--    gestiona. Sin la 0095 aplicada, nadie gestionaría el matching.
-- ---------------------------------------------------------------------------
DO $requisitos$
DECLARE
  t     text;
  dueno oid;
BEGIN
  IF to_regprocedure('public.vt_organizaciones_cuyo_matching_gestiona()') IS NULL
     OR NOT EXISTS (SELECT 1 FROM pg_policy p
                     WHERE p.polrelid = 'public.match_candidate'::regclass
                       AND p.polname = 'match_candidate_lo_decide_quien_gestiona_el_matching') THEN
    RAISE EXCEPTION '0100: falta la 0095 (la Secretaría Técnica gestiona el matching): sin ella, quitarle la escritura a la dueña deja el matching sin nadie que lo gestione';
  END IF;
  FOREACH t IN ARRAY ARRAY['match_candidate', 'collaboration_invitation'] LOOP
    SELECT c.relowner INTO dueno FROM pg_class c WHERE c.oid = ('public.' || t)::regclass;
    IF NOT (pg_has_role(current_user, dueno, 'USAGE')
            OR (SELECT r.rolsuper FROM pg_roles r WHERE r.rolname = current_user)) THEN
      RAISE EXCEPTION '0100: la tabla % es de % y quien migra es %: esta migración la aplica el dueño de las tablas',
        t, pg_get_userbyid(dueno), current_user;
    END IF;
  END LOOP;
END
$requisitos$;

-- ---------------------------------------------------------------------------
-- 1. ¿Es el inquilino quien gestiona el matching? El TIPO, que es lo que la
--    base conoce (0088). De invocador; lee `organization`, que no lleva RLS y
--    que el runtime lee (0009). Si un día `organization` lleva RLS y la fila
--    deja de verse, devuelve false: falla cerrado.
--
--    STABLE, como las de la 0095: lee un GUC que el API fija ANTES de la
--    sentencia y no llama a `vt_current_org()` (VOLATILE, 0049). En las
--    políticas va envuelta en `(SELECT f())`: una evaluación por sentencia.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION vt_inquilino_gestiona_el_matching()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.organization o
     WHERE o.id = NULLIF(current_setting('vt.organization_id', true), '')::uuid
       -- DECISIÓN DEL DUEÑO (L-214): gestiona el operador.
       AND o.kind = 'operador')
$$;

COMMENT ON FUNCTION vt_inquilino_gestiona_el_matching() IS
  'DECISIÓN DEL DUEÑO (13-10-2026, L-214, #353): verdadero sólo si el inquilino de la transacción '
  '(vt.organization_id) es una organización kind = operador, la que gestiona el matching. Sin '
  'inquilino, falso. Su espejo en el código es ROLES_QUE_GESTIONAN_EL_MATCHING y '
  'TIPO_QUE_GESTIONA_EL_MATCHING (policy.guard.ts). De invocador: lee organization, que no lleva RLS.';

-- Se alinea con el dueño de las tablas, como en la 0088: si se aplicara a mano
-- como superusuario, la siguiente migración que la reemplace como vt_migrator
-- fallaría con «must be owner of function».
DO $dueno_de_la_funcion$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'vt_migrator') THEN
    EXECUTE 'ALTER FUNCTION vt_inquilino_gestiona_el_matching() OWNER TO vt_migrator';
  END IF;
END
$dueno_de_la_funcion$;

GRANT EXECUTE ON FUNCTION vt_inquilino_gestiona_el_matching() TO vt_app_runtime;

-- ---------------------------------------------------------------------------
-- 2. `match_candidate`: la dueña LEE su lista corta; sólo el operador dueño
--    escribe lo suyo.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS match_candidate_tenant_isolation ON match_candidate;

DROP POLICY IF EXISTS match_candidate_la_duena_lee_su_lista_corta ON match_candidate;
CREATE POLICY match_candidate_la_duena_lee_su_lista_corta ON match_candidate
  FOR SELECT
  USING (
    organization_id = vt_current_org()
    -- DECISIÓN DEL DUEÑO (L-214): «Lista corta e invitaciones». Ni propuestos
    -- ni descartados.
    AND status = 'en_shortlist'
  );

DROP POLICY IF EXISTS match_candidate_lo_gestiona_el_operador_dueno ON match_candidate;
CREATE POLICY match_candidate_lo_gestiona_el_operador_dueno ON match_candidate
  USING (
    organization_id = vt_current_org()
    AND (SELECT vt_inquilino_gestiona_el_matching())
  )
  WITH CHECK (
    organization_id = vt_current_org()
    AND (SELECT vt_inquilino_gestiona_el_matching())
  );

-- Operación: lo que tenía por la 0014, sólo para el dueño de las tablas.
DROP POLICY IF EXISTS match_candidate_operacion_con_inquilino ON match_candidate;
CREATE POLICY match_candidate_operacion_con_inquilino ON match_candidate
  TO vt_migrator
  USING      (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());

-- ---------------------------------------------------------------------------
-- 3. `collaboration_invitation`: la dueña LEE sus invitaciones con su estado;
--    sólo el operador dueño escribe lo suyo. La invitada (0089) y quien
--    gestiona (0095) siguen por sus políticas.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS collaboration_invitation_tenant_isolation ON collaboration_invitation;

DROP POLICY IF EXISTS collaboration_invitation_la_lee_su_duena ON collaboration_invitation;
CREATE POLICY collaboration_invitation_la_lee_su_duena ON collaboration_invitation
  FOR SELECT
  USING (organization_id = vt_current_org());

DROP POLICY IF EXISTS collaboration_invitation_la_gestiona_el_operador_dueno ON collaboration_invitation;
CREATE POLICY collaboration_invitation_la_gestiona_el_operador_dueno ON collaboration_invitation
  USING (
    organization_id = vt_current_org()
    AND (SELECT vt_inquilino_gestiona_el_matching())
  )
  WITH CHECK (
    organization_id = vt_current_org()
    AND (SELECT vt_inquilino_gestiona_el_matching())
  );

DROP POLICY IF EXISTS collaboration_invitation_operacion_con_inquilino ON collaboration_invitation;
CREATE POLICY collaboration_invitation_operacion_con_inquilino ON collaboration_invitation
  TO vt_migrator
  USING      (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());

COMMENT ON TABLE match_candidate IS
  'Candidato de matching (VT-M04-RF-001 a RF-005). RLS forzada: es de la organización DUEÑA DEL '
  'DESAFÍO (0014). Desde la 0100 (#353, L-214) la dueña sólo LEE sus candidatos en lista corta '
  '(«Lista corta e invitaciones»: ni propuestos ni descartados) y no escribe ninguno, salvo que sea '
  'ella misma kind = operador. Desde la 0095, y sólo si el API declara vt.alcance = matching, la '
  'organización que gestiona el matching (kind = operador; D-13.4: misma región declarada por las '
  'dos) lo LEE, lo PROPONE (nace propuesto, a nombre de la persona de la sesión, con una capacidad '
  'que la dueña lee) y DECIDE (lista corta con el sello de la persona de la sesión, descarte) '
  'mientras el desafío está publicado, siempre con la hora de su transacción; el disparador '
  'match_candidate_quien_gestiona_solo_decide impide que reescriba el contenido. La fila conserva '
  'organization_id = la dueña del desafío.';

COMMENT ON TABLE collaboration_invitation IS
  'Invitación de colaboración (VT-M04-RF-006/007). RLS forzada: es de la organización que invita '
  '(0014). Desde la 0100 (#353, L-214) esa organización la LEE con su estado y no la escribe, salvo '
  'que sea ella misma kind = operador. Desde la 0089, y sólo si el API declara vt.alcance = '
  'invitacion, la organización invitada (invited_organization_id, sellada por el motor) LEE la suya '
  'mientras está vigente y la RESPONDE mientras está enviada y en plazo (DECISIÓN INTERINA I-10, '
  '#343) —también cuando la invitada es la propia dueña—; el disparador '
  'collaboration_invitation_la_invitada_solo_responde impide que toque nada más. Toda respuesta '
  'lleva de qué lado vino (responded_side) y qué persona la registró (responded_by), comprobados '
  'contra quien escribe; una invitación a otra organización la responde la invitada (I-19, 0098). '
  'Desde la 0095, y sólo si el API declara vt.alcance = matching, la organización que gestiona el '
  'matching (L-214, kind = operador) la LEE y la ENVÍA en nombre de la dueña del desafío publicado; '
  'no la actualiza.';

-- ---------------------------------------------------------------------------
-- 4. Postcondición. Aborta —y deshace todo— si el mecanismo no quedó como se
--    describe arriba. Lee el catálogo y llama a la función; no lee filas.
-- ---------------------------------------------------------------------------
DO $postcondicion$
DECLARE
  t           record;
  n           int;
  escritoras  text;
  esperadas   constant text :=
    'collaboration_invitation.collaboration_invitation_la_envia_quien_gestiona_el_matching:a,'
    'collaboration_invitation.collaboration_invitation_la_gestiona_el_operador_dueno:*,'
    'collaboration_invitation.collaboration_invitation_la_responde_la_invitada:w,'
    'collaboration_invitation.collaboration_invitation_operacion_con_inquilino:*,'
    'match_candidate.match_candidate_lo_decide_quien_gestiona_el_matching:w,'
    'match_candidate.match_candidate_lo_gestiona_el_operador_dueno:*,'
    'match_candidate.match_candidate_lo_propone_quien_gestiona_el_matching:a,'
    'match_candidate.match_candidate_operacion_con_inquilino:*';
BEGIN
  -- Las dos tablas siguen habilitadas y forzadas.
  FOR t IN
    SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
      FROM pg_class c
     WHERE c.oid IN ('public.match_candidate'::regclass, 'public.collaboration_invitation'::regclass)
  LOOP
    IF NOT (t.relrowsecurity AND t.relforcerowsecurity) THEN
      RAISE EXCEPTION '0100: % no tiene ENABLE y FORCE ROW LEVEL SECURITY', t.relname;
    END IF;
  END LOOP;

  -- Las FOR ALL de la dueña (0014) ya no están.
  SELECT count(*) INTO n
    FROM pg_policy p
   WHERE p.polname IN ('match_candidate_tenant_isolation', 'collaboration_invitation_tenant_isolation');
  IF n <> 0 THEN
    RAISE EXCEPTION '0100: siguen % política(s) FOR ALL de la dueña de la 0014', n;
  END IF;

  -- QUIÉN ESCRIBE, entero: toda política de las dos tablas que no es de sólo
  -- lectura, con su comando. Ni una más ni una menos. Una política nueva que
  -- escriba, de quien sea, pone esto en rojo y obliga a decir por qué.
  --   polcmd: r = SELECT · a = INSERT · w = UPDATE · d = DELETE · * = ALL.
  SELECT string_agg(c.relname::text || '.' || p.polname::text || ':' || p.polcmd::text, ',' ORDER BY c.relname, p.polname)
    INTO escritoras
    FROM pg_policy p
    JOIN pg_class c ON c.oid = p.polrelid
   WHERE p.polrelid IN ('public.match_candidate'::regclass, 'public.collaboration_invitation'::regclass)
     AND p.polcmd <> 'r';
  IF escritoras IS DISTINCT FROM esperadas THEN
    RAISE EXCEPTION '0100: las políticas que escriben en match_candidate y collaboration_invitation no son las esperadas. Hay: %', escritoras;
  END IF;

  -- Las de operación son SÓLO de `vt_migrator`, con inquilino; y la aplicación
  -- no hereda ese rol. Las demás, de PUBLIC (para todos los roles).
  SELECT count(*) INTO n
    FROM pg_policy p
   WHERE p.polname IN ('match_candidate_operacion_con_inquilino', 'collaboration_invitation_operacion_con_inquilino')
     AND p.polroles = ARRAY[(SELECT oid FROM pg_roles WHERE rolname = 'vt_migrator')]::oid[]
     AND pg_get_expr(p.polqual, p.polrelid) = '(organization_id = vt_current_org())'
     AND pg_get_expr(p.polwithcheck, p.polrelid) = '(organization_id = vt_current_org())';
  IF n <> 2 THEN
    RAISE EXCEPTION '0100: las políticas de operación no son sólo de vt_migrator con el inquilino; coinciden %', n;
  END IF;
  IF pg_has_role('vt_app_runtime', 'vt_migrator', 'MEMBER')
     OR EXISTS (SELECT 1 FROM pg_roles r WHERE r.rolname = 'vt_app' AND pg_has_role(r.oid, 'vt_migrator', 'MEMBER')) THEN
    RAISE EXCEPTION '0100: el rol de la aplicación hereda vt_migrator: las políticas de operación le abrirían la escritura';
  END IF;
  SELECT count(*) INTO n
    FROM pg_policy p
   WHERE p.polrelid IN ('public.match_candidate'::regclass, 'public.collaboration_invitation'::regclass)
     AND p.polname NOT LIKE '%operacion\_con\_inquilino'
     AND p.polroles <> ARRAY[0]::oid[];
  IF n <> 0 THEN
    RAISE EXCEPTION '0100: hay % política(s) de matching atadas a un rol que no es PUBLIC', n;
  END IF;

  -- Todas permisivas: una restrictiva cambiaría el sentido de las de arriba.
  SELECT count(*) INTO n
    FROM pg_policy p
   WHERE p.polrelid IN ('public.match_candidate'::regclass, 'public.collaboration_invitation'::regclass)
     AND NOT p.polpermissive;
  IF n <> 0 THEN
    RAISE EXCEPTION '0100: hay % política(s) restrictivas en las tablas del matching', n;
  END IF;

  -- Las dos de lectura de la dueña, de sólo lectura; la de candidatos, recortada.
  SELECT count(*) INTO n
    FROM pg_policy p
   WHERE p.polcmd = 'r' AND p.polwithcheck IS NULL
     AND (   (p.polrelid = 'public.match_candidate'::regclass
              AND p.polname = 'match_candidate_la_duena_lee_su_lista_corta'
              AND position('en_shortlist' IN pg_get_expr(p.polqual, p.polrelid)) > 0)
          OR (p.polrelid = 'public.collaboration_invitation'::regclass
              AND p.polname = 'collaboration_invitation_la_lee_su_duena'));
  IF n <> 2 THEN
    RAISE EXCEPTION '0100: las lecturas de la dueña no quedaron como se describen; coinciden %', n;
  END IF;

  -- Las de escritura del operador dueño exigen el tipo.
  SELECT count(*) INTO n
    FROM pg_policy p
   WHERE p.polname IN ('match_candidate_lo_gestiona_el_operador_dueno',
                       'collaboration_invitation_la_gestiona_el_operador_dueno')
     AND position('vt_inquilino_gestiona_el_matching' IN pg_get_expr(p.polqual, p.polrelid)) > 0
     AND position('vt_inquilino_gestiona_el_matching' IN pg_get_expr(p.polwithcheck, p.polrelid)) > 0;
  IF n <> 2 THEN
    RAISE EXCEPTION '0100: la escritura del operador dueño no exige el tipo en USING y WITH CHECK; lo cumplen %', n;
  END IF;

  -- Lo de la 0095 y la 0089 sigue: las lecturas de quien gestiona y de la invitada.
  SELECT count(*) INTO n
    FROM pg_policy p
   WHERE p.polcmd = 'r'
     AND p.polname IN ('match_candidate_lo_lee_quien_gestiona_el_matching',
                       'collaboration_invitation_la_lee_quien_gestiona_el_matching',
                       'collaboration_invitation_la_lee_la_invitada');
  IF n <> 3 THEN
    RAISE EXCEPTION '0100: faltan lecturas de quien gestiona (0095) o de la invitada (0089); coinciden %', n;
  END IF;

  -- La función: de invocador, ruta fija, y ejecutable por la aplicación.
  SELECT count(*) INTO n
    FROM pg_proc p
   WHERE p.oid = 'public.vt_inquilino_gestiona_el_matching()'::regprocedure
     AND NOT p.prosecdef
     AND p.proconfig @> ARRAY['search_path=pg_catalog, public, pg_temp'];
  IF n <> 1 THEN
    RAISE EXCEPTION '0100: vt_inquilino_gestiona_el_matching() debería ser de invocador y con search_path fijo';
  END IF;
  IF NOT has_function_privilege('vt_app_runtime', 'public.vt_inquilino_gestiona_el_matching()', 'EXECUTE')
     OR NOT has_function_privilege('vt_app_runtime', 'public.vt_current_org()', 'EXECUTE') THEN
    RAISE EXCEPTION '0100: vt_app_runtime no puede ejecutar las funciones de las políticas';
  END IF;

  -- Sin inquilino no gestiona nadie. Esta transacción no lo fija.
  IF NULLIF(current_setting('vt.organization_id', true), '') IS NULL
     AND vt_inquilino_gestiona_el_matching() IS NOT FALSE THEN
    RAISE EXCEPTION '0100: sin inquilino vt_inquilino_gestiona_el_matching() no devuelve falso';
  END IF;

  -- Los grants de siempre: ni DELETE ni más.
  IF has_table_privilege('vt_app_runtime', 'public.match_candidate', 'DELETE')
     OR has_table_privilege('vt_app_runtime', 'public.collaboration_invitation', 'DELETE') THEN
    RAISE EXCEPTION '0100: vt_app_runtime tiene DELETE sobre las tablas del matching';
  END IF;
END
$postcondicion$;

COMMIT;
