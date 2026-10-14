-- =============================================================================
-- 359 — la Secretaría Técnica de producción pasa de `estado` a `operador`.
--
-- NO ES UNA MIGRACIÓN y no va a `db/migrations/`: es una corrección de datos
-- de UNA fila de producción. Una migración corre también sobre bases vacías,
-- donde este id no existe (concilio del 14-10-2026, #359, acta
-- `gobernanza/gates/CONCILIO_2026-10-14_ACTA.md`). Su inverso, con sus
-- límites, es `359-inverso-operador-a-estado.sql`, en este mismo directorio.
--
-- ─── POR QUÉ ────────────────────────────────────────────────────────────────
-- La revisión de admisibilidad entre organizaciones exige `kind = 'operador'`
-- (0081, `vt_organizaciones_en_revision`). En producción no hay ninguna
-- organización `operador`: la Secretaría Técnica es `estado`. Cuando una
-- empresa envíe un desafío a revisión, nadie podrá leerlo ni decidirlo.
--
-- ─── QUIÉN LO CORRE Y CÓMO ──────────────────────────────────────────────────
-- El dueño, con su autorización expresa para este acto. Un agente sólo lo corre
-- sobre una COPIA (runbook de migraciones, paso 3). Se corre como
-- SUPERUSUARIO: las cuentas de antes y después tienen que ver TODAS las filas,
-- y como `vt_migrator` la RLS forzada las recortaría sin avisar (LEARN-061). Un
-- rol sujeto a RLS aborta en el primer paso.
--
--   copia (vt_postgres local, base desechable):
--     docker exec -i vt_postgres psql -U postgres -d <copia> -X \
--       -v reactivar=<id>,<id> -v conservar=<id>,<id> -v actor=<id> \
--       -f - < scripts/datos/359-secretaria-tecnica-a-operador.sql
--   producción (base `vt`, NUNCA `railway`):
--     ssh vt-pg 'psql "${DATABASE_URL%/*}/vt" -X -v reactivar=<id>,<id> -v conservar=<id>,<id> -v actor=<id> -f -' \
--       < scripts/datos/359-secretaria-tecnica-a-operador.sql
--
-- Sin `-v confirmar=si` termina en ROLLBACK: corre entero, con todas sus
-- comprobaciones, y no deja nada escrito. Con `-v confirmar=si`, COMMIT.
--
-- ─── LAS VARIABLES ──────────────────────────────────────────────────────────
--   reactivar  OBLIGATORIA, y puede ir vacía (`-v reactivar=`). Los id de las
--              membresías que vuelven a la vida, separados por coma. Lo decide
--              el dueño. Cada una tiene que ser de esta organización y tener el
--              rol del tipo nuevo (0085: `operador` → `gestor_regional`); si no,
--              aborta nombrándola.
--   conservar  Los id de las necesidades, desafíos, capacidades e invitaciones
--              de colaboración de esta organización que el dueño decidió dejar
--              COMO ESTÁN, a su nombre. Si la organización tiene alguno que no
--              esté en la lista, aborta nombrándolo (objeción CONTRA del acta).
--              Si nombra uno que no es de ella, aborta también. Sin la variable
--              no se conserva nada: con datos, aborta.
--   actor      OBLIGATORIA. La identidad (`vt_identity.id`) de quien firma el
--              acto en la bitácora. Tiene que figurar en `platform_admin` con la
--              persona habilitada.
--   confirmar  `si` para COMMIT. Cualquier otra cosa, o nada: ROLLBACK.
--
-- ─── LO QUE HACE, EN UNA SOLA TRANSACCIÓN ───────────────────────────────────
--   1. Comprueba quién corre (sin RLS), los parámetros, que la organización
--      exista y sea `estado`, que no tenga invitaciones de membresía vivas, y
--      que todo lo que escribió esté resuelto en `conservar`.
--   2. Fotografía lo que cuelga de la organización: cuántas filas hay en cada
--      tabla con clave foránea hacia `organization` (salvo `audit_event` y
--      `vt_session`, que se escriben solas mientras tanto) y una huella md5 de
--      sus necesidades, desafíos, capacidades e invitaciones, fila entera.
--   3. REVOCA todas sus membresías sin revocar (suspender no basta: el
--      disparador de la 0085 cuenta todo lo que no es `revoked`). Nunca DELETE.
--      Igual que `POST /admin/memberships/:id/actions/revoke`: `status` y nada más.
--   4. Cambia `kind` a `operador`.
--   5. Reactiva SÓLO las de `reactivar`: `status = 'active'` y `valid_until`
--      abierto, igual que `…/actions/reactivate`. El disparador de la 0085
--      vuelve a comprobar el rol contra el tipo nuevo.
--   6. Deja en `audit_event` un evento por acto —`MembershipRevoked`,
--      `OrganizationUpdated`, `MembershipReactivated`—, en la bitácora de la
--      organización, firmado por `actor` y con `correlation_id`
--      `datos-359:operador`. El detalle lleva sólo identificadores y códigos de
--      la lista blanca (`apps/api/src/bitacora/detalle.ts`).
--   7. Postcondición, que aborta y deshace todo si: `kind` no es `operador`;
--      queda alguna membresía viva cuyo rol no case con la regla de la 0085;
--      las vivas no son exactamente las de `reactivar`; cambió algún conteo o
--      alguna huella del paso 2; no están los eventos que tocan; o el
--      disparador de la 0085 no quedó encendido.
--
-- ─── LAS NECESIDADES Y EL DISPARADOR DE LA 0085 ─────────────────────────────
-- `organization_tipo_no_cambia_con_historia` (0085:240-288) impide cambiar el
-- tipo mientras la organización tenga membresías sin revocar o NECESIDADES.
-- Las membresías se resuelven revocándolas (paso 3). Las necesidades no se
-- resuelven con nada que no sea borrarlas o mudarlas, y eso no lo hace este
-- guion. Si el dueño decide CONSERVARLAS (sus id en `conservar`), el guion
-- apaga ESE disparador sólo para el UPDATE del tipo y lo vuelve a encender en
-- la misma sentencia de plpgsql; la postcondición comprueba que quedó
-- encendido. Se puede porque el guion sólo admite `estado` ↔ `operador`, y en
-- los dos lados vale lo mismo que el disparador protege: el rol que
-- corresponde es `gestor_regional` y ninguno de los dos registra necesidades
-- (0085, `vt_need_la_registra_una_empresa`). Las necesidades siguen siendo de
-- una organización que no es empresa, como antes, y siguen sin compartirse
-- (0083 y 0092 sólo leen las de una empresa). Antes del UPDATE se comprueba a
-- mano la otra mitad del disparador: cero membresías sin revocar.
--
-- ─── LO QUE NO HACE ─────────────────────────────────────────────────────────
--   · No borra ni muda ninguna fila. No toca necesidades, desafíos,
--     capacidades, documentos ni la bitácora anterior.
--   · No cierra sesiones. La sesión vuelve a leer la membresía en cada
--     petición (`apps/api/src/auth/session.store.ts`, `SIN_MEMBRESIA_VIVA`): la
--     revocada pierde el contexto en la siguiente y la reactivada lo recupera,
--     ya con el tipo nuevo.
--   · No reemite como `gestor_regional` a quien tenía otro rol: eso es una
--     membresía nueva, por el API, si el dueño lo decide.
--   · No decide nada: lo que hay que decidir son las variables.
--
-- ─── BLOQUEOS ───────────────────────────────────────────────────────────────
-- Toma la fila de la organización y las de sus membresías FOR UPDATE, y si hay
-- que conservar necesidades, SHARE ROW EXCLUSIVE sobre `organization` hasta el
-- COMMIT (el ALTER TABLE del disparador). `lock_timeout` de 5 s: si algo tiene
-- las filas ocupadas, aborta pronto en vez de encolar a la aplicación. Con poco
-- tráfico. Ante `lock timeout`, se vuelve a correr entero.
--
-- La parte de base —todo lo que lee y escribe— es la pieza entre las marcas
-- `>>> 359:cambio` y `<<< 359:cambio`. Es la MISMA, byte a byte, en el inverso y
-- en una suite de `db/tests/` (pendiente: no se integró), que la ejecutaría
-- sobre una organización plantada; lo comprobaría
-- `scripts/pruebas/guion-359-es-el-de-la-suite.test.mjs`. Lo que cambia entre
-- este archivo y el inverso es sólo `desde` y `hacia`.
-- =============================================================================

\set ON_ERROR_STOP on

-- La Secretaría Técnica de producción (medido el 14-10-2026, en sólo lectura:
-- `gobernanza/evidencia/issue-359/MEDICION_2026-10-14.md`).
\set org 'de300000-0000-4000-8000-000000000002'
\set desde 'estado'
\set hacia 'operador'

\if :{?reactivar}
\else
  DO $$ BEGIN RAISE EXCEPTION '359: falta -v reactivar=<id>,<id> (las membresías que vuelven a la vida; vacía, -v reactivar=, si ninguna). No se ha tocado nada.'; END $$;
\endif
\if :{?actor}
\else
  DO $$ BEGIN RAISE EXCEPTION '359: falta -v actor=<vt_identity.id> (quién firma el acto en la bitácora; tiene que estar en platform_admin). No se ha tocado nada.'; END $$;
\endif
\if :{?conservar}
\else
  \set conservar ''
\endif
\if :{?confirmar}
\else
  \set confirmar 'no'
\endif
SELECT (:'confirmar' = 'si') AS confirmado \gset

BEGIN;

SELECT set_config('vt359.organizacion', :'org',       true) AS organizacion,
       set_config('vt359.desde',        :'desde',     true) AS desde,
       set_config('vt359.hacia',        :'hacia',     true) AS hacia,
       set_config('vt359.reactivar',    :'reactivar', true) AS reactivar,
       set_config('vt359.conservar',    :'conservar', true) AS conservar,
       set_config('vt359.actor',        :'actor',     true) AS actor;

\echo '== antes: tipo y membresías de la organización =='
SELECT o.id, o.kind, o.region FROM organization o WHERE o.id = :'org';
SELECT m.id, m.role, m.status, m.valid_until, m.last_used_at
  FROM membership m WHERE m.organization_id = :'org' ORDER BY m.role, m.id;

-- >>> 359:cambio
DO $guion$
DECLARE
  v_org         uuid;
  v_desde       text;
  v_hacia       text;
  v_reactivar   uuid[];
  v_conservar   uuid[];
  v_actor       uuid;
  v_correlacion text;
  v_rol         text;
  v_kind        text;
  v_sin_rls     boolean;
  v_lista       text;
  v_datos       uuid[];
  v_necesidades bigint;
  v_consulta    text;
  v_antes       jsonb;
  v_despues     jsonb;
  v_revocadas   integer := 0;
  v_reactivadas integer := 0;
  v_eventos     bigint;
  v_inquilino_previo text;
  v_alcance_previo   text;
  m             record;
BEGIN
  -- 1. Quién corre. Sin RLS, o los conteos no valen: como `vt_migrator`, dueño
  --    de las tablas y sujeto a FORCE, vería sólo lo que dejen las políticas
  --    (LEARN-061).
  --
  --    NO se fija `row_security = off`, y es a propósito (medido sobre la copia
  --    de producción el 14-10-2026): al superusuario no le cambia nada, y a un
  --    disparador SECURITY DEFINER cuyo dueño NO es superusuario lo hace
  --    fallar. Reactivar dispara `membership_reactivada_cierra_sustitucion`
  --    (de `vt_migrator`), que actualiza `membership_substitution`, forzada:
  --    con `row_security = off` aborta con «query would be affected by
  --    row-level security policy», y sin inquilino actualizaría 0 filas en
  --    silencio. Por eso se fija el inquilino de la organización, como hace el
  --    API (`enSuOrganizacion`) al revocar y reactivar.
  SELECT r.rolsuper OR r.rolbypassrls INTO v_sin_rls
    FROM pg_catalog.pg_roles r WHERE r.rolname = current_user;
  IF v_sin_rls IS NOT TRUE THEN
    RAISE EXCEPTION '359: el guion se corre como superusuario; % está sujeto a la RLS y sus conteos no valdrían. No se ha tocado nada.', current_user;
  END IF;
  PERFORM set_config('lock_timeout', '5s', true);

  -- 2. Parámetros.
  v_org   := nullif(btrim(coalesce(current_setting('vt359.organizacion', true), '')), '')::uuid;
  v_desde := nullif(btrim(coalesce(current_setting('vt359.desde', true), '')), '');
  v_hacia := nullif(btrim(coalesce(current_setting('vt359.hacia', true), '')), '');
  IF v_org IS NULL THEN
    RAISE EXCEPTION '359: falta la organización. No se ha tocado nada.';
  END IF;
  PERFORM set_config('vt.organization_id', v_org::text, true);
  IF NOT coalesce((v_desde, v_hacia) IN (('estado', 'operador'), ('operador', 'estado')), false) THEN
    RAISE EXCEPTION '359: este guion sólo pasa de estado a operador o de operador a estado, y se pidió de % a %. No se ha tocado nada.',
      coalesce(v_desde, 'nada'), coalesce(v_hacia, 'nada');
  END IF;
  IF current_setting('vt359.reactivar', true) IS NULL THEN
    RAISE EXCEPTION '359: falta la lista de membresías a reactivar (puede ir vacía, pero tiene que decirse). No se ha tocado nada.';
  END IF;
  v_reactivar := ARRAY(SELECT DISTINCT btrim(x)::uuid
                         FROM unnest(string_to_array(current_setting('vt359.reactivar', true), ',')) x
                        WHERE btrim(x) <> '' ORDER BY 1);
  v_conservar := ARRAY(SELECT DISTINCT btrim(x)::uuid
                         FROM unnest(string_to_array(coalesce(current_setting('vt359.conservar', true), ''), ',')) x
                        WHERE btrim(x) <> '' ORDER BY 1);
  v_actor := nullif(btrim(coalesce(current_setting('vt359.actor', true), '')), '')::uuid;
  IF v_actor IS NULL OR NOT EXISTS (
       SELECT 1
         FROM public.platform_admin pa
         JOIN public.vt_identity vi ON vi.id = pa.vt_identity_id
         JOIN public.person pe      ON pe.id = vi.person_id
        WHERE pa.vt_identity_id = v_actor
          AND pe.deactivated_at IS NULL) THEN
    RAISE EXCEPTION '359: quien firma (%) no administra la plataforma o no está habilitada. No se ha tocado nada.', coalesce(v_actor::text, 'nadie');
  END IF;
  v_correlacion := 'datos-359:' || v_hacia;
  v_rol := public.vt_rol_que_corresponde_al_tipo(v_hacia);

  -- 3. La organización, tomada para esta transacción.
  SELECT o.kind INTO v_kind FROM public.organization o WHERE o.id = v_org FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION '359: no existe la organización %. No se ha tocado nada.', v_org;
  END IF;
  IF v_kind IS DISTINCT FROM v_desde THEN
    RAISE EXCEPTION '359: la organización % es de tipo % y el guion parte de %: no se aplica (¿ya se corrió?). No se ha tocado nada.', v_org, v_kind, v_desde;
  END IF;

  -- 4. Una invitación de membresía viva devolvería un puesto con el rol que
  --    tenía al invitarse. Se resuelve antes, por el API.
  SELECT string_agg(mp.id::text, ', ' ORDER BY mp.id) INTO v_lista
    FROM public.membership_pendiente mp
   WHERE mp.organization_id = v_org AND mp.concedida_a IS NULL;
  IF v_lista IS NOT NULL THEN
    RAISE EXCEPTION '359: la organización tiene invitaciones de membresía sin conceder: %. Retíralas o concédelas antes. No se ha tocado nada.', v_lista;
  END IF;

  -- 5. Lo que la organización escribió (objeción CONTRA del acta): nada cambia
  --    de tipo sin que el dueño lo haya resuelto, fila por fila.
  WITH datos AS (
    SELECT 'need' AS tabla, t.id FROM public.need t WHERE t.organization_id = v_org
    UNION ALL
    SELECT 'challenge', t.id FROM public.challenge t WHERE t.organization_id = v_org
    UNION ALL
    SELECT 'capability', t.id FROM public.capability t WHERE t.organization_id = v_org
    UNION ALL
    SELECT 'collaboration_invitation', t.id FROM public.collaboration_invitation t
     WHERE v_org IN (t.organization_id, t.invited_organization_id)
  )
  SELECT string_agg(d.tabla || ' ' || d.id, ', ' ORDER BY d.tabla, d.id) FILTER (WHERE d.id <> ALL (v_conservar)),
         coalesce(array_agg(d.id), '{}')
    INTO v_lista, v_datos
    FROM datos d;
  IF v_lista IS NOT NULL THEN
    RAISE EXCEPTION '359: la organización tiene datos que nadie ha resuelto: %. Si el dueño decide conservarlos como están, van en -v conservar=<id>,<id>. No se ha tocado nada.', v_lista;
  END IF;
  SELECT string_agg(x::text, ', ' ORDER BY x) INTO v_lista
    FROM unnest(v_conservar) x WHERE x <> ALL (v_datos);
  IF v_lista IS NOT NULL THEN
    RAISE EXCEPTION '359: conservar nombra filas que no son datos de esta organización: %. No se ha tocado nada.', v_lista;
  END IF;
  SELECT count(*) INTO v_necesidades FROM public.need t WHERE t.organization_id = v_org;

  -- 5b. Sólo al volver de `operador` (el inverso): un desafío ajeno que espera
  --     la revisión de esta organización se quedaría sin quien lo decida, que
  --     es el defecto de #359. Se pregunta a la misma función que abre la
  --     lectura (0081), con el inquilino y el alcance de esta organización, y
  --     se reponen los que había.
  IF v_desde = 'operador' THEN
    v_inquilino_previo := current_setting('vt.organization_id', true);
    v_alcance_previo   := current_setting('vt.alcance', true);
    PERFORM set_config('vt.organization_id', v_org::text, true), set_config('vt.alcance', 'admisibilidad', true);
    SELECT string_agg(c.id::text, ', ' ORDER BY c.id) INTO v_lista
      FROM public.challenge c
     WHERE c.status = 'submitted' AND c.organization_id = ANY (public.vt_organizaciones_en_revision());
    PERFORM set_config('vt.organization_id', coalesce(v_inquilino_previo, ''), true),
            set_config('vt.alcance', coalesce(v_alcance_previo, ''), true);
    IF v_lista IS NOT NULL THEN
      RAISE EXCEPTION '359: hay desafíos enviados a revisión que esta organización revisa: %. Sin ella como operador pueden quedarse sin quien los decida: que se decidan antes, o que el dueño diga qué hacer. No se ha tocado nada.', v_lista;
    END IF;
  END IF;

  -- 6. Las que se reactivan: de esta organización y con el rol del tipo nuevo.
  SELECT string_agg(x::text, ', ' ORDER BY x) INTO v_lista
    FROM unnest(v_reactivar) x
   WHERE NOT EXISTS (SELECT 1 FROM public.membership mm WHERE mm.id = x AND mm.organization_id = v_org);
  IF v_lista IS NOT NULL THEN
    RAISE EXCEPTION '359: reactivar nombra membresías que no son de esta organización: %. No se ha tocado nada.', v_lista;
  END IF;
  SELECT string_agg(mm.id || ' (' || mm.role || ')', ', ' ORDER BY mm.id) INTO v_lista
    FROM public.membership mm
   WHERE mm.id = ANY (v_reactivar) AND mm.role IS DISTINCT FROM v_rol;
  IF v_lista IS NOT NULL THEN
    RAISE EXCEPTION '359: en una organización % el rol es %, y estas membresías no lo tienen: %. Se quedan revocadas; si el dueño quiere a esas personas, se les da una membresía nueva por el API. No se ha tocado nada.', v_hacia, v_rol, v_lista;
  END IF;

  -- 7. La foto de antes: una cuenta por clave foránea hacia la organización y
  --    una huella de cada fila de lo que escribió.
  SELECT format('SELECT jsonb_object_agg(k, v) FROM (%s) s',
                string_agg(format('SELECT %L AS k, (SELECT count(*) FROM %I.%I WHERE %I = $1)::text AS v',
                                  fk.tabla || '.' || fk.columna, fk.esquema, fk.tabla, fk.columna),
                           ' UNION ALL ' ORDER BY fk.tabla, fk.columna)
                || $huellas$
                   UNION ALL SELECT 'huella.need', (SELECT md5(coalesce(string_agg(t::text, '|' ORDER BY t.id), '')) FROM public.need t WHERE t.organization_id = $1)
                   UNION ALL SELECT 'huella.challenge', (SELECT md5(coalesce(string_agg(t::text, '|' ORDER BY t.id), '')) FROM public.challenge t WHERE t.organization_id = $1)
                   UNION ALL SELECT 'huella.capability', (SELECT md5(coalesce(string_agg(t::text, '|' ORDER BY t.id), '')) FROM public.capability t WHERE t.organization_id = $1)
                   UNION ALL SELECT 'huella.collaboration_invitation', (SELECT md5(coalesce(string_agg(t::text, '|' ORDER BY t.id), '')) FROM public.collaboration_invitation t WHERE $1 IN (t.organization_id, t.invited_organization_id))
                $huellas$)
    INTO v_consulta
    FROM (SELECT n.nspname AS esquema, cl.relname AS tabla, a.attname AS columna
            FROM pg_catalog.pg_constraint c
            JOIN pg_catalog.pg_class cl     ON cl.oid = c.conrelid
            JOIN pg_catalog.pg_namespace n  ON n.oid = cl.relnamespace
            JOIN pg_catalog.pg_attribute a  ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
           WHERE c.contype = 'f'
             AND c.confrelid = 'public.organization'::regclass
             AND array_length(c.conkey, 1) = 1
             AND c.conrelid NOT IN ('public.audit_event'::regclass, 'public.vt_session'::regclass)) fk;
  EXECUTE v_consulta INTO v_antes USING v_org;

  -- 8. Revocar todas las que no están revocadas. Como el API: el estado y nada más.
  FOR m IN
    SELECT mm.id, mm.vt_identity_id
      FROM public.membership mm
     WHERE mm.organization_id = v_org AND mm.status <> 'revoked'
     ORDER BY mm.id
       FOR UPDATE
  LOOP
    UPDATE public.membership SET status = 'revoked' WHERE id = m.id AND organization_id = v_org;
    INSERT INTO public.audit_event
           (organization_id, actor_identity, event_type, subject_type, subject_id, performed_by_ai, detail, correlation_id)
    VALUES (v_org, v_actor, 'MembershipRevoked', 'membership', m.id, false,
            jsonb_build_object('subjectId', m.id, 'membershipId', m.id, 'organizationId', v_org,
                               'targetIdentityId', m.vt_identity_id),
            v_correlacion);
    v_revocadas := v_revocadas + 1;
  END LOOP;

  -- 9. El tipo. La mitad «membresías» del disparador de la 0085, a mano: si
  --    quedara una viva, el disparador apagado no lo vería.
  IF EXISTS (SELECT 1 FROM public.membership mm WHERE mm.organization_id = v_org AND mm.status <> 'revoked') THEN
    RAISE EXCEPTION '359: quedó una membresía sin revocar antes de cambiar el tipo. No se ha tocado nada.';
  END IF;
  IF v_necesidades > 0 THEN
    -- Necesidades que el dueño decidió conservar (paso 5): ver la cabecera.
    ALTER TABLE public.organization DISABLE TRIGGER organization_tipo_no_cambia_con_historia;
    UPDATE public.organization SET kind = v_hacia, updated_at = now() WHERE id = v_org;
    ALTER TABLE public.organization ENABLE TRIGGER organization_tipo_no_cambia_con_historia;
  ELSE
    UPDATE public.organization SET kind = v_hacia, updated_at = now() WHERE id = v_org;
  END IF;
  INSERT INTO public.audit_event
         (organization_id, actor_identity, event_type, subject_type, subject_id, performed_by_ai, detail, correlation_id)
  VALUES (v_org, v_actor, 'OrganizationUpdated', 'organization', v_org, false,
          jsonb_build_object('subjectId', v_org, 'organizationId', v_org, 'kind', v_hacia,
                             'previous', v_desde, 'rowCount', 1),
          v_correlacion);

  -- 10. Reactivar sólo las de la lista. Como el API: activa y sin fin de
  --     vigencia. El disparador de la 0085 vuelve a mirar el rol.
  FOR m IN
    SELECT mm.id, mm.vt_identity_id
      FROM public.membership mm
     WHERE mm.id = ANY (v_reactivar) AND mm.organization_id = v_org
     ORDER BY mm.id
  LOOP
    UPDATE public.membership SET status = 'active', valid_until = NULL WHERE id = m.id AND organization_id = v_org;
    INSERT INTO public.audit_event
           (organization_id, actor_identity, event_type, subject_type, subject_id, performed_by_ai, detail, correlation_id)
    VALUES (v_org, v_actor, 'MembershipReactivated', 'membership', m.id, false,
            jsonb_build_object('subjectId', m.id, 'membershipId', m.id, 'organizationId', v_org,
                               'targetIdentityId', m.vt_identity_id),
            v_correlacion);
    v_reactivadas := v_reactivadas + 1;
  END LOOP;

  -- 11. Postcondición. Cualquier fallo deshace todo lo anterior.
  SELECT o.kind INTO v_kind FROM public.organization o WHERE o.id = v_org;
  IF v_kind IS DISTINCT FROM v_hacia THEN
    RAISE EXCEPTION '359: postcondición: la organización quedó de tipo %, no %. Se deshace todo.', v_kind, v_hacia;
  END IF;
  SELECT string_agg(mm.id || ' (' || mm.role || ')', ', ' ORDER BY mm.id) INTO v_lista
    FROM public.membership mm
   WHERE mm.organization_id = v_org AND mm.status <> 'revoked'
     AND mm.role IS DISTINCT FROM public.vt_rol_que_corresponde_al_tipo(v_kind);
  IF v_lista IS NOT NULL THEN
    RAISE EXCEPTION '359: postcondición: quedan membresías vivas fuera de la regla de la 0085: %. Se deshace todo.', v_lista;
  END IF;
  IF EXISTS (SELECT 1 FROM public.membership mm
              WHERE mm.organization_id = v_org AND mm.status <> 'revoked' AND mm.id <> ALL (v_reactivar))
     OR EXISTS (SELECT 1 FROM unnest(v_reactivar) x
                  LEFT JOIN public.membership mm ON mm.id = x
                 WHERE mm.status IS DISTINCT FROM 'active' OR mm.valid_until IS NOT NULL) THEN
    RAISE EXCEPTION '359: postcondición: las membresías vivas no son exactamente las de reactivar. Se deshace todo.';
  END IF;
  EXECUTE v_consulta INTO v_despues USING v_org;
  IF v_despues IS DISTINCT FROM v_antes THEN
    SELECT string_agg(k || ' ' || coalesce(v_antes ->> k, 'nada') || ' → ' || coalesce(v_despues ->> k, 'nada'), ', ' ORDER BY k)
      INTO v_lista
      FROM (SELECT jsonb_object_keys(v_antes) AS k UNION SELECT jsonb_object_keys(v_despues)) ks
     WHERE (v_antes -> k) IS DISTINCT FROM (v_despues -> k);
    RAISE EXCEPTION '359: postcondición: cambiaron datos que no debía tocar: %. Se deshace todo.', v_lista;
  END IF;
  SELECT count(*) INTO v_eventos
    FROM public.audit_event e
   WHERE e.organization_id = v_org AND e.correlation_id = v_correlacion
     AND e.occurred_at = now() AND e.actor_identity = v_actor;
  IF v_eventos <> v_revocadas + 1 + v_reactivadas THEN
    RAISE EXCEPTION '359: postcondición: hay % eventos de este acto en la bitácora y tenía que haber %. Se deshace todo.',
      v_eventos, v_revocadas + 1 + v_reactivadas;
  END IF;
  IF EXISTS (SELECT 1
               FROM public.audit_event e, jsonb_object_keys(e.detail) k
              WHERE e.organization_id = v_org AND e.correlation_id = v_correlacion AND e.occurred_at = now()
                AND k NOT IN ('subjectId', 'membershipId', 'organizationId', 'targetIdentityId', 'kind', 'previous', 'rowCount')) THEN
    RAISE EXCEPTION '359: postcondición: un evento de este acto lleva una clave fuera de la lista blanca. Se deshace todo.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_trigger g
                  WHERE g.tgrelid = 'public.organization'::regclass
                    AND g.tgname = 'organization_tipo_no_cambia_con_historia'
                    AND g.tgenabled = 'O') THEN
    RAISE EXCEPTION '359: postcondición: el disparador organization_tipo_no_cambia_con_historia no quedó encendido. Se deshace todo.';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_class c
              WHERE c.oid IN ('public.membership'::regclass, 'public.need'::regclass, 'public.challenge'::regclass,
                              'public.capability'::regclass, 'public.audit_event'::regclass)
                AND NOT (c.relrowsecurity AND c.relforcerowsecurity)) THEN
    RAISE EXCEPTION '359: postcondición: una de las tablas tocadas perdió su RLS forzada. Se deshace todo.';
  END IF;
END
$guion$;
-- <<< 359:cambio

\echo '== después: tipo, membresías y eventos de este acto =='
SELECT o.id, o.kind, o.region FROM organization o WHERE o.id = :'org';
SELECT m.id, m.role, m.status, m.valid_until
  FROM membership m WHERE m.organization_id = :'org' ORDER BY m.role, m.id;
SELECT e.event_type, e.subject_type, e.subject_id, e.detail
  FROM audit_event e
 WHERE e.organization_id = :'org' AND e.correlation_id = 'datos-359:' || :'hacia' AND e.occurred_at = now()
 ORDER BY e.id;

\if :confirmado
COMMIT;
\echo '== 359: COMMIT. La organización quedó con el tipo nuevo. =='
\else
ROLLBACK;
\echo '== 359: ROLLBACK (ensayo): pasó todas las comprobaciones y no quedó nada escrito. Para escribir, -v confirmar=si =='
\endif
