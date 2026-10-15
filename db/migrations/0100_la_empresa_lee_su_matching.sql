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
--     sea ella misma la que gestiona: `kind = 'operador'`. Hoy no alcanza a
--     nadie —`gestor_regional` no crea desafíos (`challenge.create`) y la 0085
--     ata ese rol al tipo `operador`—, pero sin ella un desafío de un operador
--     no lo gestionaría nadie, y la pantalla de #352 le ofrece `manage` sobre
--     lo suyo. Lo que escribe el operador dueño va con las reglas que la 0095
--     pone a quien gestiona lo ajeno (H2 del CONTRA del 14-10-2026: la primera
--     versión de esta pieza le daba dos FOR ALL que sólo miraban el tipo, y
--     dejaban sellar la lista corta a nombre de otra persona, reescribir el
--     fundamento o quién propuso, enviar a nombre de otro y escribir sobre un
--     desafío no publicado):
--       - políticas: lee lo suyo (`match_candidate_lo_lee_el_operador_dueno`);
--         PROPONE sobre un desafío suyo PUBLICADO, `propuesto` y a nombre de la
--         persona de la sesión (`…lo_propone_el_operador_dueno`); DECIDE sobre
--         un desafío suyo publicado, con el sello de lista corta de la persona
--         de la sesión (`…lo_decide_el_operador_dueno`); ENVÍA una invitación
--         `enviada`, sin respuesta, a nombre de la persona de la sesión, sobre
--         un desafío suyo publicado (`collaboration_invitation_la_envia_el_
--         operador_dueno`); y la ACTUALIZA —caducarla—
--         (`…la_actualiza_el_operador_dueno`). La condición del desafío es
--         `vt_desafio_publicado_del_operador_dueno()`: la de la 0095
--         (`vt_desafio_en_matching_gestionado`) para lo propio;
--       - disparadores: `match_candidate_el_operador_dueno_solo_decide`
--         (capacidad que la dueña lee, la hora de la transacción, decidir no
--         reescribe, sólo propuesto → lista corta | descartado y lista corta →
--         descartado: lo de `match_candidate_quien_gestiona_solo_decide`, con
--         los mismos nombres de restricción) y
--         `collaboration_invitation_sin_reescribir_la_del_operador_dueno`
--         (capacidad que lee, hora y plazo futuro al enviar, como
--         `collaboration_invitation_su_envio_lo_revisa_la_base`; y al actualizar
--         no cambia mensaje, quién envió, cuándo ni el plazo).
--     Lo que NO se le aplica al operador dueño y sí a quien gestiona lo ajeno:
--     el alcance `vt.alcance = matching` y la región (D-13.4). Escribe sobre lo
--     suyo como inquilino de su propia organización; no hay región que cruzar.
--   · La respuesta de la dueña COMO INVITADA (H1 del CONTRA): con el alcance de
--     invitación declarado, la dueña queda bajo las reglas de la invitada en
--     `collaboration_invitation_la_invitada_solo_responde` (la función de la
--     0098 se reemplaza con ese único cambio; sección 5). Sin él, la empresa
--     que responde la invitación que la Secretaría Técnica le envió por su
--     propia capacidad reescribía el mensaje, quién la envió y el plazo, y
--     respondía con el desafío cerrado.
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
--   · La clave compuesta de la 0099 (#358): intacta y REQUERIDA (sección 0).
--   · Lo de la invitada (0089): lee su invitación vigente y la RESPONDE con el
--     alcance de invitación. Eso incluye a la propia empresa cuando la
--     Secretaría Técnica invitó, en su nombre, una capacidad compartida de la
--     empresa (I-19, #352 H1): la empresa la responde COMO INVITADA, por la
--     política `collaboration_invitation_la_responde_la_invitada`, no como
--     dueña. El API de #353 la responde por ese camino.
--   · RF-004 (P0): la clave compuesta y los CHECK de la 0014 no se tocan.
--   · Los disparadores de la 0089, 0094 y 0096, y los de la 0095: no se tocan.
--     La función de la 0098 (`collaboration_invitation_la_invitada_solo_
--     responde`) SÍ se redefine, con un único cambio (H1, sección 5); se añaden
--     dos disparadores del operador dueño (H2, sección 4).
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
-- La 0100 va CON la 0099 (#358) o DESPUÉS, nunca sola (H3 del CONTRA): sin la
-- clave compuesta de la 0099, un operador podía colgar su propio candidato de
-- un desafío AJENO (X-08: `organization_id` suyo, `challenge_id` de otra
-- organización), y la política del operador dueño sólo miraba su organización.
-- Hoy lo cierra también `vt_desafio_publicado_del_operador_dueno()`, que exige
-- el par desafío-organización; la 0099 es la segunda barrera, y la sección 0
-- aborta si falta.
--
-- Migración y API de #353 van JUNTOS y en la MISMA ventana, migración primero
-- (H5 del CONTRA; ventana F-6 del runbook):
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
-- Esta migración NO lee ni toca filas: crea funciones y dos disparadores,
-- reemplaza políticas y una función de disparador, y comprueba el catálogo. No añade ni valida claves ni hace UPDATE, DELETE o
-- INSERT … SELECT. Por eso no lleva `SET LOCAL row_security = off`. La
-- postcondición lee el catálogo y llama a las funciones sin inquilino.
--
-- ─── LO QUE NO SE HACE ──────────────────────────────────────────────────────
-- Ni SECURITY DEFINER, ni BYPASSRLS, ni `USING (true)`, ni cambios de GRANT
-- (LEARN-040): `vt_app_runtime` conserva SELECT, INSERT y UPDATE sobre las dos
-- tablas (0014); los permisos dicen QUÉ puede hacer el rol, las políticas
-- CUÁNDO. Sin triggers de auditoría: el API ya audita cada acto (S1 de la 0095).
-- Los disparadores que añade son de regla (rechazan), no de auditoría.
--
-- ─── CÓMO SE REVIERTE (como dueño de las tablas, en una transacción) ────────
--   DROP POLICY IF EXISTS match_candidate_la_duena_lee_su_lista_corta ON match_candidate;
--   DROP POLICY IF EXISTS match_candidate_lo_lee_el_operador_dueno ON match_candidate;
--   DROP POLICY IF EXISTS match_candidate_lo_propone_el_operador_dueno ON match_candidate;
--   DROP POLICY IF EXISTS match_candidate_lo_decide_el_operador_dueno ON match_candidate;
--   DROP POLICY IF EXISTS collaboration_invitation_la_lee_su_duena ON collaboration_invitation;
--   DROP POLICY IF EXISTS collaboration_invitation_la_envia_el_operador_dueno ON collaboration_invitation;
--   DROP POLICY IF EXISTS collaboration_invitation_la_actualiza_el_operador_dueno ON collaboration_invitation;
--   DROP TRIGGER IF EXISTS match_candidate_el_operador_dueno_solo_decide ON match_candidate;
--   DROP TRIGGER IF EXISTS collaboration_invitation_sin_reescribir_la_del_operador_dueno ON collaboration_invitation;
--   DROP POLICY IF EXISTS match_candidate_operacion_con_inquilino ON match_candidate;
--   DROP POLICY IF EXISTS collaboration_invitation_operacion_con_inquilino ON collaboration_invitation;
--   CREATE POLICY match_candidate_tenant_isolation ON match_candidate
--     USING (organization_id = vt_current_org()) WITH CHECK (organization_id = vt_current_org());
--   CREATE POLICY collaboration_invitation_tenant_isolation ON collaboration_invitation
--     USING (organization_id = vt_current_org()) WITH CHECK (organization_id = vt_current_org());
--   DROP FUNCTION IF EXISTS match_candidate_el_operador_dueno_solo_decide();
--   DROP FUNCTION IF EXISTS collaboration_invitation_el_operador_dueno_no_la_reescribe();
--   DROP FUNCTION IF EXISTS vt_desafio_publicado_del_operador_dueno(uuid, uuid);
--   DROP FUNCTION IF EXISTS vt_inquilino_gestiona_el_matching();
--   y se vuelve a ejecutar el CREATE OR REPLACE FUNCTION
--   collaboration_invitation_la_invitada_solo_responde() de la 0098, tal cual.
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
  -- La sección 5 reemplaza la función de la 0098 con UN cambio: tiene que ser
  -- la de la 0098 (I-19), no una anterior, o el reemplazo le quitaría reglas.
  IF to_regprocedure('public.collaboration_invitation_la_invitada_solo_responde()') IS NULL
     OR position('collaboration_invitation_solo_responde_la_invitada' IN
                 pg_get_functiondef('public.collaboration_invitation_la_invitada_solo_responde()'::regprocedure)) = 0 THEN
    RAISE EXCEPTION '0100: falta la 0098 (sólo responde la invitada): esta migración redefine su disparador partiendo de ella';
  END IF;
  -- La 0099 tampoco es opcional (H3 del CONTRA): sin su clave compuesta, una
  -- organización podía colgar su candidato de un desafío ajeno (X-08).
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = 'public.match_candidate'::regclass
                    AND conname = 'match_candidate_desafio_de_su_organizacion') THEN
    RAISE EXCEPTION '0100: falta la 0099 (el candidato cuelga de un desafío de su organización): la 0100 va con ella o después';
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
-- 1b. ¿Es ese desafío uno PUBLICADO de esa organización, y es ella el
--     inquilino y un operador? Es la condición del operador DUEÑO (H2 del
--     CONTRA del 14-10-2026): la misma que la 0095 exige a quien gestiona lo
--     ajeno —publicado, y la organización de la fila es la del desafío—,
--     escrita para lo propio. plpgsql y con la comprobación del inquilino y del
--     tipo PRIMERO: para cualquier otro inquilino devuelve falso sin leer
--     `challenge`, y así no entra en el ciclo de políticas con la 0089.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION vt_desafio_publicado_del_operador_dueno(p_challenge_id uuid, p_organization_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF p_organization_id IS DISTINCT FROM NULLIF(current_setting('vt.organization_id', true), '')::uuid
     OR NOT public.vt_inquilino_gestiona_el_matching() THEN
    RETURN false;
  END IF;
  RETURN EXISTS (
    SELECT 1
      FROM public.challenge c
     WHERE c.id = p_challenge_id
       AND c.organization_id = p_organization_id
       AND c.status = 'published'
       AND c.sent_to_matching_at IS NOT NULL);
END
$$;

COMMENT ON FUNCTION vt_desafio_publicado_del_operador_dueno(uuid, uuid) IS
  '¿Es un desafío PUBLICADO de esa organización, que es el inquilino y kind = operador? Autoridad de '
  'escritura del operador DUEÑO sobre sus candidatos e invitaciones (0100, #353; H2 del CONTRA): la '
  'misma condición que la 0095 exige a quien gestiona lo ajeno, para lo propio.';

DO $dueno_de_la_funcion_2$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'vt_migrator') THEN
    EXECUTE 'ALTER FUNCTION vt_desafio_publicado_del_operador_dueno(uuid, uuid) OWNER TO vt_migrator';
  END IF;
END
$dueno_de_la_funcion_2$;

GRANT EXECUTE ON FUNCTION vt_desafio_publicado_del_operador_dueno(uuid, uuid) TO vt_app_runtime;

-- ---------------------------------------------------------------------------
-- 2. `match_candidate`: la dueña LEE su lista corta; sólo el operador dueño
--    escribe lo suyo, con las MISMAS reglas que la 0095 pone a quien gestiona
--    lo ajeno (H2 del CONTRA del 14-10-2026): sobre un desafío publicado; nace
--    `propuesto` y a nombre de la persona de la sesión; el sello de la lista
--    corta es esa persona. Lo que una política no puede comparar con la fila
--    vieja —no reescribir, sólo decidir, con la hora de la transacción— lo
--    pone el disparador de la sección 4.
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

-- La primera versión de esta migración (sin integrar) tenía aquí una FOR ALL
-- `…lo_gestiona_el_operador_dueno`, más débil que la 0095 (H2). Se retira.
DROP POLICY IF EXISTS match_candidate_lo_gestiona_el_operador_dueno ON match_candidate;

DROP POLICY IF EXISTS match_candidate_lo_lee_el_operador_dueno ON match_candidate;
CREATE POLICY match_candidate_lo_lee_el_operador_dueno ON match_candidate
  FOR SELECT
  USING (
    organization_id = vt_current_org()
    AND (SELECT vt_inquilino_gestiona_el_matching())
  );

DROP POLICY IF EXISTS match_candidate_lo_propone_el_operador_dueno ON match_candidate;
CREATE POLICY match_candidate_lo_propone_el_operador_dueno ON match_candidate
  FOR INSERT
  WITH CHECK (
    organization_id = vt_current_org()
    AND vt_desafio_publicado_del_operador_dueno(challenge_id, organization_id)
    AND status = 'propuesto'
    AND created_by = vt_current_identity()
  );

DROP POLICY IF EXISTS match_candidate_lo_decide_el_operador_dueno ON match_candidate;
CREATE POLICY match_candidate_lo_decide_el_operador_dueno ON match_candidate
  FOR UPDATE
  USING (
    organization_id = vt_current_org()
    AND vt_desafio_publicado_del_operador_dueno(challenge_id, organization_id)
  )
  WITH CHECK (
    organization_id = vt_current_org()
    AND vt_desafio_publicado_del_operador_dueno(challenge_id, organization_id)
    AND (status <> 'en_shortlist' OR shortlisted_by = vt_current_identity())
  );

-- Operación: lo que tenía por la 0014, sólo para el dueño de las tablas.
DROP POLICY IF EXISTS match_candidate_operacion_con_inquilino ON match_candidate;
CREATE POLICY match_candidate_operacion_con_inquilino ON match_candidate
  TO vt_migrator
  USING      (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());

-- ---------------------------------------------------------------------------
-- 3. `collaboration_invitation`: la dueña LEE sus invitaciones con su estado;
--    sólo el operador dueño escribe lo suyo: envía sobre su desafío publicado
--    a nombre de la persona de la sesión (como la 0095), y actualiza —caducar,
--    responder lo que se envió a sí mismo— sin tocar el contenido (sección 4).
--    La invitada (0089) y quien gestiona (0095) siguen por sus políticas.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS collaboration_invitation_tenant_isolation ON collaboration_invitation;

DROP POLICY IF EXISTS collaboration_invitation_la_lee_su_duena ON collaboration_invitation;
CREATE POLICY collaboration_invitation_la_lee_su_duena ON collaboration_invitation
  FOR SELECT
  USING (organization_id = vt_current_org());

DROP POLICY IF EXISTS collaboration_invitation_la_gestiona_el_operador_dueno ON collaboration_invitation;

DROP POLICY IF EXISTS collaboration_invitation_la_envia_el_operador_dueno ON collaboration_invitation;
CREATE POLICY collaboration_invitation_la_envia_el_operador_dueno ON collaboration_invitation
  FOR INSERT
  WITH CHECK (
    organization_id = vt_current_org()
    AND vt_desafio_publicado_del_operador_dueno(challenge_id, organization_id)
    AND status = 'enviada'
    AND responded_at IS NULL
    AND sent_by = vt_current_identity()
  );

DROP POLICY IF EXISTS collaboration_invitation_la_actualiza_el_operador_dueno ON collaboration_invitation;
CREATE POLICY collaboration_invitation_la_actualiza_el_operador_dueno ON collaboration_invitation
  FOR UPDATE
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

-- ---------------------------------------------------------------------------
-- 4. Disparadores del OPERADOR DUEÑO (H2): lo que la política no ve.
--    Miran sólo lo que escribe, por la aplicación, la organización operador
--    dueña de la fila. NO miran a `vt_migrator` ni a sus miembros (operación:
--    sembrar, corregir, limpiar; ver la política de operación), ni a la dueña
--    que no es operador (no escribe: RLS), ni a quien gestiona lo ajeno (lo
--    mira el disparador de la 0095), ni a la invitada (la 0089/0098).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION match_candidate_el_operador_dueno_solo_decide()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  inquilino uuid := NULLIF(current_setting('vt.organization_id', true), '')::uuid;
BEGIN
  IF inquilino IS NULL
     OR NEW.organization_id IS DISTINCT FROM inquilino
     OR pg_has_role(current_user, 'vt_migrator', 'MEMBER')
     OR NOT public.vt_inquilino_gestiona_el_matching() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NOT public.vt_capacidad_la_lee(NEW.capability_id, NEW.organization_id) THEN
      RAISE EXCEPTION
        'Esa capacidad no es tuya ni está compartida con el ecosistema: no se propone. Propón una '
        'capacidad compartida.'
        USING ERRCODE = 'check_violation',
              CONSTRAINT = 'match_candidate_capacidad_que_la_duena_no_lee',
              TABLE = 'match_candidate';
    END IF;
    IF NEW.created_at IS DISTINCT FROM now() OR NEW.updated_at IS DISTINCT FROM now() THEN
      RAISE EXCEPTION
        'La hora de una propuesta la fija el sistema al guardarla.'
        USING ERRCODE = 'check_violation',
              CONSTRAINT = 'match_candidate_con_su_hora',
              TABLE = 'match_candidate';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.id                  IS DISTINCT FROM OLD.id
     OR NEW.organization_id  IS DISTINCT FROM OLD.organization_id
     OR NEW.challenge_id     IS DISTINCT FROM OLD.challenge_id
     OR NEW.capability_id    IS DISTINCT FROM OLD.capability_id
     OR NEW.origin           IS DISTINCT FROM OLD.origin
     OR NEW.rationale        IS DISTINCT FROM OLD.rationale
     OR NEW.score            IS DISTINCT FROM OLD.score
     OR NEW.created_by       IS DISTINCT FROM OLD.created_by
     OR NEW.created_at       IS DISTINCT FROM OLD.created_at
     OR NEW.desafio_en_matching IS DISTINCT FROM OLD.desafio_en_matching THEN
    RAISE EXCEPTION
      'Quien gestiona el matching decide sobre un candidato, no lo reescribe: la capacidad, el '
      'desafío, el fundamento y quién lo propuso no se cambian.'
      USING ERRCODE = 'check_violation',
            CONSTRAINT = 'match_candidate_quien_gestiona_no_lo_reescribe',
            TABLE = 'match_candidate';
  END IF;

  IF NOT (   (OLD.status = 'propuesto'    AND NEW.status IN ('en_shortlist', 'descartado'))
          OR (OLD.status = 'en_shortlist' AND NEW.status = 'descartado')) THEN
    RAISE EXCEPTION
      'Quien gestiona el matching pone un candidato propuesto en la lista corta o lo descarta. Un '
      'candidato descartado no se rehabilita: se propone de nuevo con su fundamento.'
      USING ERRCODE = 'check_violation',
            CONSTRAINT = 'match_candidate_quien_gestiona_solo_decide',
            TABLE = 'match_candidate';
  END IF;

  IF NEW.updated_at IS DISTINCT FROM now()
     OR (NEW.status = 'en_shortlist' AND NEW.shortlisted_at IS DISTINCT FROM now()) THEN
    RAISE EXCEPTION
      'La hora de una decisión sobre un candidato la fija el sistema al guardarla.'
      USING ERRCODE = 'check_violation',
            CONSTRAINT = 'match_candidate_con_su_hora',
            TABLE = 'match_candidate';
  END IF;

  RETURN NEW;
END
$$;

COMMENT ON FUNCTION match_candidate_el_operador_dueno_solo_decide() IS
  'Disparador de match_candidate (0100, #353; H2 del CONTRA). Cuando escribe, por la aplicación, la '
  'organización operador DUEÑA de la fila: las mismas reglas que match_candidate_quien_gestiona_solo_decide '
  '(0095) pone a quien gestiona lo ajeno —propuesta con una capacidad que la dueña lee y la hora de su '
  'transacción; decidir no reescribe; '
  'sólo propuesto → en_shortlist | descartado y en_shortlist → descartado; con la hora de su transacción—, '
  'con los mismos nombres de restricción. No mira a vt_migrator ni a sus miembros (operación).';

DROP TRIGGER IF EXISTS match_candidate_el_operador_dueno_solo_decide ON match_candidate;
CREATE TRIGGER match_candidate_el_operador_dueno_solo_decide
  BEFORE INSERT OR UPDATE ON match_candidate
  FOR EACH ROW
  EXECUTE FUNCTION match_candidate_el_operador_dueno_solo_decide();

CREATE OR REPLACE FUNCTION collaboration_invitation_el_operador_dueno_no_la_reescribe()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  inquilino uuid := NULLIF(current_setting('vt.organization_id', true), '')::uuid;
BEGIN
  IF inquilino IS NULL
     OR NEW.organization_id IS DISTINCT FROM inquilino
     OR pg_has_role(current_user, 'vt_migrator', 'MEMBER')
     OR NOT public.vt_inquilino_gestiona_el_matching() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NOT public.vt_capacidad_la_lee(NEW.capability_id, NEW.organization_id) THEN
      RAISE EXCEPTION
        'La capacidad de ese candidato ya no es tuya ni está compartida con el ecosistema: no se '
        'invita por ella.'
        USING ERRCODE = 'check_violation',
              CONSTRAINT = 'collaboration_invitation_capacidad_que_la_duena_no_lee',
              TABLE = 'collaboration_invitation';
    END IF;
    IF NEW.sent_at IS DISTINCT FROM now() OR NOT (NEW.expires_at > now()) THEN
      RAISE EXCEPTION
        'Una invitación se envía con la hora en que se envía y vence en el futuro.'
        USING ERRCODE = 'check_violation',
              CONSTRAINT = 'collaboration_invitation_envio_con_su_hora',
              TABLE = 'collaboration_invitation';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.message       IS DISTINCT FROM OLD.message
     OR NEW.sent_by    IS DISTINCT FROM OLD.sent_by
     OR NEW.sent_at    IS DISTINCT FROM OLD.sent_at
     OR NEW.expires_at IS DISTINCT FROM OLD.expires_at THEN
    RAISE EXCEPTION
      'Una invitación enviada no se reescribe: el mensaje, quién la envió, cuándo y su plazo quedan '
      'como se enviaron.'
      USING ERRCODE = 'check_violation',
            CONSTRAINT = 'collaboration_invitation_el_operador_dueno_no_la_reescribe',
            TABLE = 'collaboration_invitation';
  END IF;
  RETURN NEW;
END
$$;

COMMENT ON FUNCTION collaboration_invitation_el_operador_dueno_no_la_reescribe() IS
  'Disparador de collaboration_invitation (0100, #353; H2 del CONTRA). Cuando escribe, por la '
  'aplicación, la organización operador DUEÑA de la fila: envía por una capacidad que lee, con la '
  'hora de su transacción y un plazo futuro (como la 0095), y al actualizar —caducar, responder lo que se envió a sí mismo— no '
  'cambia el mensaje, quién la envió, cuándo ni el plazo. Las reglas de la respuesta son de '
  'collaboration_invitation_la_invitada_solo_responde. No mira a vt_migrator ni a sus miembros.';

-- El NOMBRE del disparador ordena: los BEFORE corren por orden alfabético, y
-- éste tiene que correr DESPUÉS del sello de la 0089
-- (`collaboration_invitation_sella_a_quien_se_invita`, que pone
-- `capability_id` y `invited_organization_id` desde el candidato): `…_sin_…`
-- va detrás de `…_sella_…`. Con el nombre de la función, correría antes y
-- miraría la capacidad que manda la sentencia, no la sellada.
DROP TRIGGER IF EXISTS collaboration_invitation_el_operador_dueno_no_la_reescribe ON collaboration_invitation;
DROP TRIGGER IF EXISTS collaboration_invitation_sin_reescribir_la_del_operador_dueno ON collaboration_invitation;
CREATE TRIGGER collaboration_invitation_sin_reescribir_la_del_operador_dueno
  BEFORE INSERT OR UPDATE ON collaboration_invitation
  FOR EACH ROW
  EXECUTE FUNCTION collaboration_invitation_el_operador_dueno_no_la_reescribe();

-- ---------------------------------------------------------------------------
-- 5. La respuesta de la dueña COMO INVITADA (H1 del CONTRA del 14-10-2026).
--    La función de la 0089/0094/0096/0098, tal cual la dejó la 0098, con UN
--    cambio, marcado «#353 (0100, H1…)»: la dueña que escribe con el alcance de
--    invitación queda bajo las reglas de la invitada. Medido por el CONTRA
--    sobre la 0100 sin esto: la empresa, al responder su autoinvitación,
--    reescribía `message`, `sent_by` y `expires_at` y respondía con el
--    desafío cerrado (`qa/ataquesB.sql`, X-03a y X-03e).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION collaboration_invitation_la_invitada_solo_responde()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  inquilino uuid := NULLIF(current_setting('vt.organization_id', true), '')::uuid;
  -- La identidad de la sesión se lee SÓLO donde hace falta: si el GUC trajera
  -- algo que no es un uuid, la conversión fallaría, y no tiene por qué fallar
  -- una escritura que no responde nada.
  persona   uuid;
  -- I-19 (0098). A quién se invita, leído del candidato al insertar.
  invitada  uuid;
BEGIN
  -- P8, al INSERTAR. Una invitación nace `enviada` y sin respuesta: es lo que
  -- escribe el API. Si nace ya respondida, la respuesta la escribió quien la
  -- crea, que es la organización que invita, y su persona: no puede nacer
  -- diciendo que respondió la invitada.
  IF TG_OP = 'INSERT' THEN
    IF NEW.status IN ('aceptada', 'rechazada') THEN
      IF NEW.responded_side IS DISTINCT FROM 'quien_invita'
         OR inquilino IS DISTINCT FROM NEW.organization_id THEN
        RAISE EXCEPTION
          'Una invitación que nace respondida sólo puede decir que la anotó la organización que '
          'invita, y tiene que escribirla ella.'
          USING ERRCODE = 'check_violation',
                CONSTRAINT = 'collaboration_invitation_lado_de_quien_responde',
                TABLE = 'collaboration_invitation';
      END IF;
      persona := public.vt_current_identity();
      IF persona IS NULL OR NEW.responded_by IS DISTINCT FROM persona THEN
        RAISE EXCEPTION
          'La respuesta a una invitación la registra la persona de la sesión: ni sin identidad, ni '
          'a nombre de otra persona.'
          USING ERRCODE = 'check_violation',
                CONSTRAINT = 'collaboration_invitation_responde_la_persona_de_la_sesion',
                TABLE = 'collaboration_invitation';
      END IF;
      -- Q-5. Y nace con la hora de ESTA transacción: si no, bastaría insertarla
      -- ya respondida para fechar la respuesta cuando se quisiera.
      IF NEW.responded_at IS DISTINCT FROM now() THEN
        RAISE EXCEPTION
          'La respuesta a una invitación lleva la hora en que se da.'
          USING ERRCODE = 'check_violation',
                CONSTRAINT = 'collaboration_invitation_respuesta_con_su_hora',
                TABLE = 'collaboration_invitation';
      END IF;
      -- I-19 (0096, #357). Y EN PLAZO: si no, bastaría insertarla ya aceptada
      -- con el plazo vencido para que la invitada leyera el desafío de una
      -- invitación que dejó vencer.
      IF NOT (NEW.expires_at > now()) THEN
        RAISE EXCEPTION
          'Esa invitación venció: ya no se puede responder.'
          USING ERRCODE = 'check_violation',
                CONSTRAINT = 'collaboration_invitation_no_se_responde_vencida',
                TABLE = 'collaboration_invitation';
      END IF;
      -- I-19 (0098, #357). Y SÓLO SI SE INVITA A SÍ MISMA: una invitación a otra
      -- organización la responde ella. A quién se invita NO se toma de la
      -- sentencia —este disparador corre antes que el del sello, y la columna
      -- todavía es lo que quien inserta quiera decir—: se lee del candidato y de
      -- su capacidad, como lo leerá el sello, con el rol de quien escribe. Si no
      -- se puede leer, no se sabe a quién se invita, y se rechaza.
      SELECT c.organization_id INTO invitada
        FROM public.match_candidate mc
        JOIN public.capability c ON c.id = mc.capability_id
       WHERE mc.id = NEW.candidate_id;
      IF invitada IS NULL OR invitada IS DISTINCT FROM NEW.organization_id THEN
        RAISE EXCEPTION
          'Una invitación a otra organización la responde la organización invitada: quien invita '
          'no registra su respuesta.'
          USING ERRCODE = 'check_violation',
                CONSTRAINT = 'collaboration_invitation_solo_responde_la_invitada',
                TABLE = 'collaboration_invitation';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  -- C-2 (13-10-2026). ANTES de mirar quién escribe: UNA RESPUESTA YA DADA NO SE
  -- REESCRIBE. Una invitación sólo queda `aceptada` o `rechazada` si estaba
  -- `enviada`; y de una que ya lo está no se mueven ni el estado (a la otra
  -- respuesta), ni la hora, ni la nota, ni de qué lado vino, ni qué persona la
  -- registró. Vale para la organización que invita, para la invitada y para
  -- quien escriba sin inquilino.
  --
  -- Hasta ese día este disparador dejaba pasar TODO lo que escribiera la
  -- organización que invita (el `RETURN NEW` de más abajo iba primero), y esa
  -- organización tiene su propia ruta para anotar respuestas: convertía en
  -- `aceptada` la invitación que la invitada acababa de rechazar, o le cambiaba
  -- la nota (medido: `INV-18a` a `INV-18f` en rojo).
  --
  -- Las columnas que NO son la respuesta no se miran aquí: una escritura que
  -- deja la respuesta como estaba pasa, sea de quien sea la fila.
  IF NEW.status IN ('aceptada', 'rechazada')
     AND OLD.status IS DISTINCT FROM 'enviada'
     AND (NEW.status            IS DISTINCT FROM OLD.status
          OR NEW.responded_at   IS DISTINCT FROM OLD.responded_at
          OR NEW.response_note  IS DISTINCT FROM OLD.response_note
          OR NEW.responded_side IS DISTINCT FROM OLD.responded_side
          OR NEW.responded_by   IS DISTINCT FROM OLD.responded_by) THEN
    RAISE EXCEPTION
      'Esa invitación ya no está pendiente: sólo se responde una invitación enviada, y una '
      'respuesta ya dada no se cambia.'
      USING ERRCODE = 'check_violation',
            CONSTRAINT = 'collaboration_invitation_solo_se_responde_la_pendiente',
            TABLE = 'collaboration_invitation';
  END IF;

  -- P8 (concilio del 13-10-2026). EN EL PASO DE `enviada` A UNA RESPUESTA, LA
  -- RESPUESTA QUEDA ATRIBUIDA, y a quien la escribe:
  --   · el lado es el suyo: 'invitada' sólo si el inquilino es la organización
  --     invitada, 'quien_invita' sólo si es la que invita. Ninguna firma por la
  --     otra; sin inquilino no hay lado, y no se responde. Cuando las dos son la
  --     misma —una organización que se invitó a sí misma— valen los dos;
  --   · la persona es la de la sesión. Sin identidad no se responde, y no se
  --     responde a nombre de otra.
  -- Que las dos columnas vengan escritas lo exige además el CHECK
  -- `collaboration_invitation_respuesta_atribuida`.
  IF NEW.status IN ('aceptada', 'rechazada') AND OLD.status = 'enviada' THEN
    IF NOT COALESCE(
             (NEW.responded_side = 'invitada'     AND inquilino = OLD.invited_organization_id)
          OR (NEW.responded_side = 'quien_invita' AND inquilino = OLD.organization_id),
             false) THEN
      RAISE EXCEPTION
        'La respuesta a una invitación dice de qué lado viene, y tiene que ser el de quien la '
        'escribe: la organización invitada o la que invita.'
        USING ERRCODE = 'check_violation',
              CONSTRAINT = 'collaboration_invitation_lado_de_quien_responde',
              TABLE = 'collaboration_invitation';
    END IF;
    persona := public.vt_current_identity();
    IF persona IS NULL OR NEW.responded_by IS DISTINCT FROM persona THEN
      RAISE EXCEPTION
        'La respuesta a una invitación la registra la persona de la sesión: ni sin identidad, ni '
        'a nombre de otra persona.'
        USING ERRCODE = 'check_violation',
              CONSTRAINT = 'collaboration_invitation_responde_la_persona_de_la_sesion',
              TABLE = 'collaboration_invitation';
    END IF;
    -- Q-5 (CONTRA, 13-10-2026). LA HORA ES LA DE ESTA TRANSACCIÓN, PARA LAS DOS
    -- PARTES, no la que diga la sentencia. Hasta ese día sólo se le exigía a la
    -- invitada: por SQL, la organización que invita anotaba una respuesta
    -- fechada treinta días atrás —antes de haberla enviado— o en el futuro
    -- (medido: «aceptado» las dos). La hora es parte de la respuesta, y es además
    -- con lo que la bitácora se casa con la fila.
    IF NEW.responded_at IS DISTINCT FROM now() THEN
      RAISE EXCEPTION
        'La respuesta a una invitación lleva la hora en que se da.'
        USING ERRCODE = 'check_violation',
              CONSTRAINT = 'collaboration_invitation_respuesta_con_su_hora',
              TABLE = 'collaboration_invitation';
    END IF;
    -- I-19 (0096, #357). Y EN PLAZO, TAMBIÉN PARA QUIEN INVITA. Hasta la 0096
    -- sólo se le exigía a la invitada (más abajo): por SQL, la organización que
    -- invita anotaba «aceptada» una invitación vencida, y con eso la invitada
    -- pasaba a leer el desafío (INV-21f, que lo fijaba como límite). El plazo
    -- que tenía y el que queda escrito: ni se responde una vencida alargándola
    -- en la misma sentencia, ni queda respondida fuera de un plazo acortado.
    IF NOT (OLD.expires_at > now()) OR NOT (NEW.expires_at > now()) THEN
      RAISE EXCEPTION
        'Esa invitación venció: ya no se puede responder.'
        USING ERRCODE = 'check_violation',
              CONSTRAINT = 'collaboration_invitation_no_se_responde_vencida',
              TABLE = 'collaboration_invitation';
    END IF;
    -- I-19 (0098, #357). Y EL LADO DE QUIEN INVITA SÓLO EN UNA INVITACIÓN A SÍ
    -- MISMA. Hasta la 0098 bastaba con ser la dueña de la fila: por SQL,
    -- Agrícola dejaba «aceptada» la invitación que había enviado a UBB, y UBB
    -- pasaba a leer el desafío (A1b del CONTRA del 14-10-2026); o alargaba en
    -- una sentencia el plazo de una vencida y la respondía en otra (A2). Aquí
    -- `OLD.invited_organization_id` sí es de fiar: lo selló el motor al insertar
    -- y no se cambia.
    IF NEW.responded_side = 'quien_invita'
       AND OLD.invited_organization_id IS DISTINCT FROM OLD.organization_id THEN
      RAISE EXCEPTION
        'Una invitación a otra organización la responde la organización invitada: quien invita '
        'no registra su respuesta.'
        USING ERRCODE = 'check_violation',
              CONSTRAINT = 'collaboration_invitation_solo_responde_la_invitada',
              TABLE = 'collaboration_invitation';
    END IF;
  END IF;

  -- En lo demás, la organización que invita (o una tarea de mantenimiento sin
  -- inquilino, que RLS ya deja en cero filas para el rol de la aplicación)
  -- sigue bajo las reglas de siempre.
  --
  -- #353 (0100, H1 del CONTRA). SALVO que escriba COMO INVITADA: con el alcance
  -- de invitación declarado. Desde la 0100 la dueña que no es operador ya no
  -- escribe sus invitaciones por la política de la dueña; la que la Secretaría
  -- Técnica le envió por una capacidad suya la responde por la de la INVITADA
  -- (0089), y entonces tiene que quedar bajo las reglas de la invitada: no
  -- reescribe el mensaje, quién la envió ni el plazo, y no responde con el
  -- desafío cerrado. Hasta la 0100 este `IF` la dejaba pasar como dueña.
  IF inquilino IS NULL
     OR (OLD.organization_id = inquilino
         AND current_setting('vt.alcance', true) IS DISTINCT FROM 'invitacion') THEN
    RETURN NEW;
  END IF;

  -- De aquí en adelante escribe OTRA organización, y sólo puede ser la invitada.
  IF OLD.invited_organization_id IS DISTINCT FROM inquilino THEN
    RAISE EXCEPTION
      'Una invitación la responde la organización invitada.'
      USING ERRCODE = 'check_violation',
            CONSTRAINT = 'collaboration_invitation_responde_quien_fue_invitada',
            TABLE = 'collaboration_invitation';
  END IF;

  IF OLD.status <> 'enviada' OR NEW.status NOT IN ('aceptada', 'rechazada') THEN
    RAISE EXCEPTION
      'La organización invitada sólo responde una invitación pendiente: la acepta o la rechaza.'
      USING ERRCODE = 'check_violation',
            CONSTRAINT = 'collaboration_invitation_solo_se_responde_la_pendiente',
            TABLE = 'collaboration_invitation';
  END IF;

  -- (La hora y el plazo de la respuesta ya se comprobaron arriba, para las dos
  -- partes: Q-5 en la 0094, I-19 en la 0096.)

  -- Lo demás es de quien invitó. Se compara columna a columna todo lo que una
  -- respuesta NO toca; lo que no está en la lista es lo que sí toca (`status`,
  -- `responded_at`, `response_note`, `responded_side` y `responded_by`, las dos
  -- últimas ya comprobadas arriba). Las columnas selladas las guarda el otro
  -- disparador.
  IF NEW.id                     IS DISTINCT FROM OLD.id
     OR NEW.candidate_invitable IS DISTINCT FROM OLD.candidate_invitable
     OR NEW.message             IS DISTINCT FROM OLD.message
     OR NEW.sent_by             IS DISTINCT FROM OLD.sent_by
     OR NEW.sent_at             IS DISTINCT FROM OLD.sent_at
     OR NEW.expires_at          IS DISTINCT FROM OLD.expires_at THEN
    RAISE EXCEPTION
      'La organización invitada no modifica la invitación: el mensaje, quién la envió y su plazo '
      'son de la organización que invita.'
      USING ERRCODE = 'check_violation',
            CONSTRAINT = 'collaboration_invitation_la_invitada_no_la_modifica',
            TABLE = 'collaboration_invitation';
  END IF;

  -- Decisión B. Se responde mientras el desafío sigue abierto. La lectura pasa
  -- por RLS con el rol de la invitada: un desafío cerrado ya no lo ve.
  IF NOT EXISTS (SELECT 1 FROM public.challenge d
                  WHERE d.id = OLD.challenge_id AND d.status = 'published') THEN
    RAISE EXCEPTION
      'El desafío de esa invitación ya no está abierto: no hay nada que responder.'
      USING ERRCODE = 'check_violation',
            CONSTRAINT = 'collaboration_invitation_desafio_abierto',
            TABLE = 'collaboration_invitation';
  END IF;

  RETURN NEW;
END
$$;


-- Los comentarios de las dos tablas los reescribe la 0100, la ÚLTIMA que las
-- toca en las dos historias (base desde cero y producción, donde la 0095 llegó
-- después de la 0098). El de `collaboration_invitation` parte del de la 0098 y
-- conserva su texto de I-19; lo que hace quien gestiona el matching (#351) va
-- comentado en cada política suya, y aquí sólo se nombra. MAT-14f/g de
-- `m04-la-secretaria-tecnica-gestiona-el-matching.sql` lo miden.
COMMENT ON TABLE match_candidate IS
  'Candidato de matching (VT-M04-RF-001 a RF-005). RLS forzada: es de la organización DUEÑA DEL '
  'DESAFÍO (0014). Desde la 0100 (#353, L-214) la dueña sólo LEE sus candidatos en lista corta '
  '(«Lista corta e invitaciones»: ni propuestos ni descartados) y no escribe ninguno, salvo que sea '
  'ella misma kind = operador, y entonces con las reglas de quien gestiona el matching (desafío '
  'publicado, persona de la sesión, hora de la transacción; match_candidate_el_operador_dueno_solo_decide). '
  'Quien gestiona el matching de un desafío ajeno (#351, kind = operador, misma región declarada; '
  'sólo con vt.alcance = matching) lo lee, lo propone y decide por sus propias políticas, comentadas '
  'en ellas. La fila conserva organization_id = la dueña del desafío.';

COMMENT ON TABLE collaboration_invitation IS
  'Invitación de colaboración (VT-M04-RF-006/007). RLS forzada: es de la organización que invita '
  '(0014). Desde la 0089, y sólo si el API declara vt.alcance = invitacion, la organización invitada '
  '(invited_organization_id, sellada por el motor) LEE la suya mientras está vigente y la RESPONDE '
  'mientras está enviada y en plazo (DECISIÓN INTERINA I-10, #343); el disparador '
  'collaboration_invitation_la_invitada_solo_responde impide que toque nada más. Toda respuesta '
  'lleva de qué lado vino (responded_side: invitada o quien_invita) y qué persona la registró '
  '(responded_by), comprobados contra quien escribe; desde la 0098 (I-19, #357) el lado quien_invita '
  'sólo vale en una invitación que la organización se hizo a sí misma. Una respuesta llega en plazo '
  'y después del envío (0096). A una respuesta ya dada no se le cambia el estado por la otra '
  'respuesta, ni la hora, ni la nota, ni quién la dio, la escriba quien la escriba. Desde la 0100 '
  '(#353, L-214) la organización que invita la LEE con su estado y no la escribe, salvo que sea ella '
  'misma kind = operador (y entonces sin reescribir lo enviado: '
  'collaboration_invitation_sin_reescribir_la_del_operador_dueno); la que se invitó a sí misma la '
  'responde COMO INVITADA, bajo sus reglas. Quien gestiona el matching (#351) la lee y la envía en '
  'nombre de la dueña por sus propias políticas; no la actualiza. El desafío de una invitación es '
  'siempre de la organización que invita (clave compuesta contra challenge).';

-- ---------------------------------------------------------------------------
-- 6. Postcondición. Aborta —y deshace todo— si el mecanismo no quedó como se
--    describe arriba. Lee el catálogo y llama a la función; no lee filas.
-- ---------------------------------------------------------------------------
DO $postcondicion$
DECLARE
  t           record;
  n           int;
  escritoras  text;
  esperadas   constant text :=
    'collaboration_invitation.collaboration_invitation_la_actualiza_el_operador_dueno:w,'
    'collaboration_invitation.collaboration_invitation_la_envia_el_operador_dueno:a,'
    'collaboration_invitation.collaboration_invitation_la_envia_quien_gestiona_el_matching:a,'
    'collaboration_invitation.collaboration_invitation_la_responde_la_invitada:w,'
    'collaboration_invitation.collaboration_invitation_operacion_con_inquilino:*,'
    'match_candidate.match_candidate_lo_decide_el_operador_dueno:w,'
    'match_candidate.match_candidate_lo_decide_quien_gestiona_el_matching:w,'
    'match_candidate.match_candidate_lo_propone_el_operador_dueno:a,'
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

  -- Las de escritura del operador dueño (H2): las de INSERT y la de UPDATE de
  -- candidatos exigen el desafío PUBLICADO de la organización del inquilino;
  -- la de UPDATE de invitaciones, el tipo; y la identidad de la sesión donde
  -- la 0095 la exige (quién propone, quién sella la lista corta, quién envía).
  SELECT count(*) INTO n
    FROM pg_policy p
   WHERE (p.polname IN ('match_candidate_lo_propone_el_operador_dueno',
                        'collaboration_invitation_la_envia_el_operador_dueno')
          AND p.polqual IS NULL
          AND position('vt_desafio_publicado_del_operador_dueno' IN pg_get_expr(p.polwithcheck, p.polrelid)) > 0
          AND position('vt_current_identity()' IN pg_get_expr(p.polwithcheck, p.polrelid)) > 0)
      OR (p.polname = 'match_candidate_lo_decide_el_operador_dueno'
          AND position('vt_desafio_publicado_del_operador_dueno' IN pg_get_expr(p.polqual, p.polrelid)) > 0
          AND position('vt_desafio_publicado_del_operador_dueno' IN pg_get_expr(p.polwithcheck, p.polrelid)) > 0
          AND position('shortlisted_by = vt_current_identity()' IN pg_get_expr(p.polwithcheck, p.polrelid)) > 0)
      OR (p.polname = 'collaboration_invitation_la_actualiza_el_operador_dueno'
          AND position('vt_inquilino_gestiona_el_matching' IN pg_get_expr(p.polqual, p.polrelid)) > 0
          AND position('vt_inquilino_gestiona_el_matching' IN pg_get_expr(p.polwithcheck, p.polrelid)) > 0);
  IF n <> 4 THEN
    RAISE EXCEPTION '0100: la escritura del operador dueño no exige desafío publicado, tipo e identidad como se describe; lo cumplen %', n;
  END IF;

  -- Sus dos disparadores, habilitados, BEFORE INSERT OR UPDATE y por fila; y
  -- los de la 0095 y la 0089, que siguen.
  SELECT count(*) INTO n
    FROM pg_trigger g
   WHERE NOT g.tgisinternal
     AND g.tgenabled = 'O'
     AND (   (g.tgrelid = 'public.match_candidate'::regclass
              AND g.tgname = 'match_candidate_el_operador_dueno_solo_decide'
              AND g.tgfoid = 'public.match_candidate_el_operador_dueno_solo_decide()'::regprocedure)
          OR (g.tgrelid = 'public.collaboration_invitation'::regclass
              AND g.tgname = 'collaboration_invitation_sin_reescribir_la_del_operador_dueno'
              AND g.tgfoid = 'public.collaboration_invitation_el_operador_dueno_no_la_reescribe()'::regprocedure))
     -- tgtype: 1 = ROW, 2 = BEFORE, 4 = INSERT, 16 = UPDATE.
     AND (g.tgtype & (1 | 2 | 4 | 16)) = (1 | 2 | 4 | 16);
  IF n <> 2 THEN
    RAISE EXCEPTION '0100: los disparadores del operador dueño no quedaron BEFORE INSERT OR UPDATE por fila; coinciden %', n;
  END IF;
  SELECT count(*) INTO n
    FROM pg_trigger g
   WHERE NOT g.tgisinternal AND g.tgenabled = 'O'
     AND g.tgname IN ('match_candidate_quien_gestiona_solo_decide',
                      'collaboration_invitation_la_invitada_solo_responde');
  IF n <> 2 THEN
    RAISE EXCEPTION '0100: faltan disparadores de la 0095 o de la 0089; coinciden %', n;
  END IF;

  -- H1: la dueña que escribe con el alcance de invitación queda bajo las
  -- reglas de la invitada. El reemplazo lleva el cambio y conserva la 0098.
  IF position('IS DISTINCT FROM ''invitacion''' IN
              pg_get_functiondef('public.collaboration_invitation_la_invitada_solo_responde()'::regprocedure)) = 0
     OR position('collaboration_invitation_solo_responde_la_invitada' IN
              pg_get_functiondef('public.collaboration_invitation_la_invitada_solo_responde()'::regprocedure)) = 0 THEN
    RAISE EXCEPTION '0100: collaboration_invitation_la_invitada_solo_responde() no quedó con el cambio H1 sobre la 0098';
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

  -- Las funciones: de invocador, ruta fija; las de las políticas, ejecutables
  -- por la aplicación.
  SELECT count(*) INTO n
    FROM pg_proc p
   WHERE p.oid IN ('public.vt_inquilino_gestiona_el_matching()'::regprocedure,
                   'public.vt_desafio_publicado_del_operador_dueno(uuid, uuid)'::regprocedure,
                   'public.match_candidate_el_operador_dueno_solo_decide()'::regprocedure,
                   'public.collaboration_invitation_el_operador_dueno_no_la_reescribe()'::regprocedure,
                   'public.collaboration_invitation_la_invitada_solo_responde()'::regprocedure)
     AND NOT p.prosecdef
     AND p.proconfig @> ARRAY['search_path=pg_catalog, public, pg_temp'];
  IF n <> 5 THEN
    RAISE EXCEPTION '0100: las funciones de esta migración deberían ser de invocador y con search_path fijo; lo cumplen %', n;
  END IF;
  IF NOT has_function_privilege('vt_app_runtime', 'public.vt_inquilino_gestiona_el_matching()', 'EXECUTE')
     OR NOT has_function_privilege('vt_app_runtime', 'public.vt_desafio_publicado_del_operador_dueno(uuid, uuid)', 'EXECUTE')
     OR NOT has_function_privilege('vt_app_runtime', 'public.vt_current_org()', 'EXECUTE') THEN
    RAISE EXCEPTION '0100: vt_app_runtime no puede ejecutar las funciones de las políticas';
  END IF;

  -- Sin inquilino no gestiona nadie. Esta transacción no lo fija.
  IF NULLIF(current_setting('vt.organization_id', true), '') IS NULL
     AND vt_inquilino_gestiona_el_matching() IS NOT FALSE THEN
    RAISE EXCEPTION '0100: sin inquilino vt_inquilino_gestiona_el_matching() no devuelve falso';
  END IF;
  IF NULLIF(current_setting('vt.organization_id', true), '') IS NULL
     AND vt_desafio_publicado_del_operador_dueno(gen_random_uuid(), gen_random_uuid()) IS NOT FALSE THEN
    RAISE EXCEPTION '0100: sin inquilino vt_desafio_publicado_del_operador_dueno() no devuelve falso';
  END IF;

  -- Los grants de siempre: ni DELETE ni más.
  IF has_table_privilege('vt_app_runtime', 'public.match_candidate', 'DELETE')
     OR has_table_privilege('vt_app_runtime', 'public.collaboration_invitation', 'DELETE') THEN
    RAISE EXCEPTION '0100: vt_app_runtime tiene DELETE sobre las tablas del matching';
  END IF;
END
$postcondicion$;

COMMIT;
