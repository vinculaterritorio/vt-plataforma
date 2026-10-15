-- =============================================================================
-- 0116 — el gobierno regional CUENTA los procesos de su región: de cada desafío
--        publicado o cerrado de una empresa de la región que observa y que
--        llegó a invitación, el título, el estado, la región, sus dos fechas y
--        cuántas invitaciones hay en cada estado, con small-N. Sin abrir
--        ninguna fila de `challenge`, `match_candidate` ni
--        `collaboration_invitation` a su lectura directa (#331).
--
-- ─── DE DÓNDE SALE ──────────────────────────────────────────────────────────
-- #331 (el gobierno regional ve los procesos, sin escribir), sobre la relación
-- de la 0112 (#355, interina I-29). La profundidad la fijan dos interinas, y se
-- aplica la INTERSECCIÓN, que es la más protectora:
--   · I-10 (`gobernanza/DECISIONES_INTERINAS_2026-10-07.md`, la que #325 dejó
--     para #331, pregunta 5 del brief; P-32 pregunta 7 sigue sin contestar):
--     «GORE ve sólo los [procesos] que llegaron a invitación (el desafío, la
--     invitación y su estado), nunca los candidatos que una institución evaluó
--     y descartó» (`0014_matching.sql:172`: las alternativas que evalúa una
--     institución son información suya).
--   · I-34 (quien preside, 15-10-2026): de los desafíos PUBLICADOS o CERRADOS
--     de su región, título, estado, región y fechas de estado; de invitaciones,
--     sólo RECUENTOS por estado con small-N; ni nombres, ni textos, ni
--     personas, ni documentos, ni historia, ni exportación.
-- Por I-10, de los CANDIDATOS no sale nada, ni recuentos: un recuento de
-- «propuestos» o «descartados» es la evaluación de la institución, aunque sea
-- un número. Si el dueño decide otra profundidad (P-32, 7), se añade.
-- Requisitos: VT-M03-RF-008 (P0, confidencialidad), VT-SEC-TEN-001/004.
--
-- ─── POR QUÉ UNA FUNCIÓN Y NO POLÍTICAS ─────────────────────────────────────
-- Una política `FOR SELECT` sobre `challenge` o `collaboration_invitation`
-- abriría la FILA entera al gobierno regional: `objective`, `scope`,
-- `closure_reason`, `message`, `response_note`, la organización invitada y la
-- capacidad. La base no puede recortar columnas por inquilino (los permisos de
-- columna son por rol, y el rol es uno). Lo único que separaría «cuenta» de
-- «lee» sería el API, y eso deja una sola llave. Con la función, la base
-- decide QUÉ sale: sólo las columnas de arriba y los recuentos ya suprimidos.
-- Ninguna política se crea ni se toca, y el gobierno regional sigue leyendo 0
-- filas de las tres tablas por SELECT directo.
--
-- `vt_procesos_que_observa(p_k)`: plpgsql, de INVOCADOR (sin SECURITY
-- DEFINER: el dueño, `vt_migrator`, no es superusuario y FORCE RLS lo
-- alcanzaría igual) y VOLATILE. Lo que hace:
--   1. Nada, salvo que la transacción declare `vt.alcance = 'observacion'` y
--      tenga inquilino.
--   2. Las empresas observadas las da `vt_empresas_que_observa()` (0112) CON EL
--      CONTEXTO DE QUIEN LLAMA: inquilino `kind = 'estado'`, relación VIGENTE,
--      región fijada en la relación igual a la declarada por la empresa. Es la
--      misma llave que abre las necesidades convertidas; no se escribe otra.
--   3. Por cada una, fija el inquilino de ESA empresa y vacía el alcance
--      (`set_config(…, true)`, local a la transacción), cuenta sus desafíos e
--      invitaciones con la RLS de la dueña (`challenge_tenant_isolation`,
--      `collaboration_invitation_la_lee_su_duena`, que el cable trampa exige
--      exactas) y REPONE el inquilino y el alcance de quien llama. Es el modo
--      de leer de la 0085 y del disparador de la 0112. No concede nada que el
--      rol no pudiera hacer: `vt_app_runtime` ya fija el GUC que quiera (es el
--      API quien lo fija); lo que añade es que la base, y no el API, decide lo
--      que sale. Si algo falla a medias, la transacción (o el SAVEPOINT) se
--      deshace y con ella los GUC.
--   4. Devuelve sólo desafíos `published` o `closed`, enviados a matching
--      (`sent_to_matching_at` no nulo) y con al menos una invitación (I-10).
--   5. small-N (P-16, `data/privacidad.md` §3): k = max(p_k, 5). El API pasa
--      `umbralSmallN()` (`apps/api/src/common/small-n.ts`, la única fuente de
--      k del API); la base conserva el SUELO de 5 como segunda llave —un API
--      que pasara 0 o 1 no desactiva la protección—, y un trinquete del API
--      compara ese literal con `K_SMALL_N`. Cada celda con n < k sale NULL
--      (también el 0: «nunca 0 por vacío», y un 0 publicado diría cuántas
--      hay). El TOTAL sale sólo si alcanza k Y NO HAY NINGUNA CELDA ESCONDIDA.
--      Con una sola escondida se despeja restando; y con varias tampoco basta
--      que sumen k o más (la regla que llevaba la primera versión, R-1 del
--      CONTRA de #331): cada escondida está acotada entre 0 y k−1, así que el
--      total y esas cotas las reconstruyen. Medido con k = 5: 5/4/4/5 publicaba
--      5/-/-/5/18 y se deducen 4 y 4; 4/4/4/4 publicaba -/-/-/-/16 y se deducen
--      las cuatro; 5/5/3/2 publicaba 5/5/-/-/15 y se deduce que ninguna es 0.
--      Lo mismo cierra pedir con otro k y restar (O-1).
--
-- ─── DOS LLAVES ─────────────────────────────────────────────────────────────
-- El API declara `observacion` sólo para un organismo del Estado con el rol de
-- su tipo y relación vigente (`conLecturaDeLaRegion`, `esGobiernoRegional`) y
-- sólo en la ruta de observación. La base comprueba por su cuenta tipo,
-- relación, región, estado del desafío y que llegó a invitación, y suprime.
-- Llamada desde CORFO, desde la Secretaría Técnica, desde una universidad, con
-- la relación revocada o con otro alcance: 0 filas.
--
-- ─── LO QUE NO SE HACE ──────────────────────────────────────────────────────
-- Ni SECURITY DEFINER, ni BYPASSRLS, ni `USING (true)`, ni política nueva. No
-- toca la 0112 ni su función. No escribe nada: la función no tiene ni un
-- INSERT/UPDATE/DELETE, y el gobierno regional sigue sin escribir candidatos ni
-- invitaciones (políticas de la 0100: sólo quien gestiona el matching).
--
-- ─── #339 / LEARN-061 ───────────────────────────────────────────────────────
-- No lee ni toca filas al aplicarse: crea una función. No toma candado sobre
-- ninguna tabla. NO lleva `SET LOCAL row_security = off` (no lo necesita, y
-- con él PostgreSQL 18 valida los cuerpos SQL contra la RLS, como en la 0112).
--
-- ─── TBD DEL DUEÑO (O-3 del CONTRA de #331) ─────────────────────────────────
-- El TÍTULO del desafío sale tal cual, y es texto libre que escribe la empresa:
-- puede llevar un nombre de persona, de cliente o un dato confidencial. I-34
-- lo incluye; si el gobierno regional ha de ver el título, otro rótulo o
-- ninguno es decisión del dueño. Pregunta concreta: «¿el gobierno regional ve
-- el título que escribió la empresa, o sólo un identificador y el estado?».
--
-- ─── PRODUCCIÓN ─────────────────────────────────────────────────────────────
-- Exige la 0112 (la relación y `vt_empresas_que_observa`). Va RETENIDA detrás
-- de la 0113 (`RETENIDAS.txt`), con el paso 0 D13. En las bases ya migradas
-- queda ANTES que la 0114 y la 0115 (su número es mayor, pero se aplicó
-- primero): si una de las dos cambia lo que este cable trampa comprueba
-- (propietarios, RLS de organization y de las tablas del proceso, la regla de
-- la 0112 o las dos políticas por las que cuenta), una nueva aplicación de la
-- 0116 aborta, y eso es lo que se quiere (O-5). Orden: 0112 → 0116, las dos
-- antes de que la administración marque a ningún gobierno regional (O-4). Con 0 relaciones vigentes
-- devuelve 0 filas a todo el mundo: nadie cuenta nada hasta que se marque un
-- gobierno regional real (alta del dueño).
--
-- ─── CÓMO SE REVIERTE ───────────────────────────────────────────────────────
-- Revocar la relación (cuenta 0 al instante), o, con una migración nueva:
--   DROP FUNCTION IF EXISTS vt_procesos_que_observa(integer);
-- Lo ya contado no se deshace: por eso sólo salen recuentos suprimidos.
--
-- Idempotente: CREATE OR REPLACE, REVOKE/GRANT repetibles.
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 0. Cable trampa: propietario de lo que lee; RLS forzada en las tres tablas
--    del proceso; `organization` sin RLS; la 0112 aplicada y exacta; y las dos
--    políticas por las que la función cuenta con el inquilino de la dueña,
--    exactas (si cambiaran, la función contaría otra cosa).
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
     AND c.relname IN ('challenge', 'collaboration_invitation', 'match_candidate', 'organization', 'regional_observation');
  IF vistas <> 5 THEN
    RAISE EXCEPTION '0116: faltan tablas: se esperaban challenge, collaboration_invitation, match_candidate, organization y regional_observation (la 0112) y hay %.', vistas;
  END IF;
  IF ajenas IS NOT NULL THEN
    RAISE EXCEPTION USING
      ERRCODE = 'insufficient_privilege',
      MESSAGE = format('0116: %s no es propietario de: %s.', current_user, ajenas),
      HINT    = 'La aplica el propietario o un superusuario, a mano y con su recibo (runbook de migraciones, §4.2).';
  END IF;

  IF EXISTS (SELECT 1 FROM pg_class c
              WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
                AND c.relname IN ('challenge', 'collaboration_invitation', 'match_candidate', 'regional_observation')
                AND NOT (c.relrowsecurity AND c.relforcerowsecurity)) THEN
    RAISE EXCEPTION '0116: challenge, collaboration_invitation, match_candidate o regional_observation llegan sin la RLS habilitada y forzada.';
  END IF;
  IF (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = 'public.organization'::regclass) THEN
    RAISE EXCEPTION '0116: organization lleva RLS: la regla de la 0112 podría no ver la fila del inquilino ni la de la empresa.';
  END IF;

  IF to_regprocedure('public.vt_empresas_que_observa()') IS NULL
     OR NOT EXISTS (SELECT 1 FROM pg_proc p
                     WHERE p.oid = to_regprocedure('public.vt_empresas_que_observa()')
                       AND NOT p.prosecdef AND p.provolatile = 's'
                       AND md5(p.prosrc) = 'f7f50b40011504f425cda5f4540b063c') THEN
    RAISE EXCEPTION '0116: vt_empresas_que_observa no es la de la 0112 (o falta): esta migración exige la 0112 tal como se escribió.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policy p
                  WHERE p.polrelid = 'public.challenge'::regclass AND p.polname = 'challenge_tenant_isolation'
                    AND p.polcmd = '*' AND p.polpermissive AND p.polroles = '{0}'::oid[]
                    AND pg_get_expr(p.polqual, p.polrelid) = '(organization_id = vt_current_org())'
                    AND pg_get_expr(p.polwithcheck, p.polrelid) = '(organization_id = vt_current_org())') THEN
    RAISE EXCEPTION '0116: challenge_tenant_isolation ya no es la política de la 0003. Se mide otra vez antes de aplicar.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy p
                  WHERE p.polrelid = 'public.collaboration_invitation'::regclass
                    AND p.polname = 'collaboration_invitation_la_lee_su_duena'
                    AND p.polcmd = 'r' AND p.polpermissive AND p.polroles = '{0}'::oid[]
                    AND pg_get_expr(p.polqual, p.polrelid) = '(organization_id = vt_current_org())'
                    AND p.polwithcheck IS NULL) THEN
    RAISE EXCEPTION '0116: collaboration_invitation_la_lee_su_duena ya no es la escrita. Se mide otra vez antes de aplicar.';
  END IF;
END
$propietario$;

-- ---------------------------------------------------------------------------
-- 1. La función.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION vt_procesos_que_observa(p_k integer)
RETURNS TABLE (
  challenge_id            uuid,
  title                   text,
  status                  text,
  region                  text,
  published_at            timestamptz,
  closed_at               timestamptz,
  invitaciones_enviadas   integer,
  invitaciones_aceptadas  integer,
  invitaciones_rechazadas integer,
  invitaciones_expiradas  integer,
  invitaciones_total      integer
)
LANGUAGE plpgsql
VOLATILE
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_inquilino text := current_setting('vt.organization_id', true);
  v_alcance   text := current_setting('vt.alcance', true);
  v_k         integer := greatest(COALESCE(p_k, 0), 5);
  v_empresas  uuid[];
  v_empresa   uuid;
BEGIN
  IF v_alcance IS DISTINCT FROM 'observacion' OR NULLIF(v_inquilino, '') IS NULL THEN
    RETURN;
  END IF;

  -- Con el contexto de QUIEN LLAMA: tipo, relación vigente y región (0112).
  v_empresas := public.vt_empresas_que_observa();

  FOREACH v_empresa IN ARRAY v_empresas LOOP
    PERFORM set_config('vt.organization_id', v_empresa::text, true);
    PERFORM set_config('vt.alcance', '', true);

    RETURN QUERY
      WITH cuenta AS (
        SELECT c.id, c.title, c.status, btrim(o.region) AS region,
               c.sent_to_matching_at, c.closed_at,
               count(i.id) FILTER (WHERE i.status = 'enviada')::integer   AS enviadas,
               count(i.id) FILTER (WHERE i.status = 'aceptada')::integer  AS aceptadas,
               count(i.id) FILTER (WHERE i.status = 'rechazada')::integer AS rechazadas,
               count(i.id) FILTER (WHERE i.status = 'expirada')::integer  AS expiradas,
               count(i.id)::integer                                       AS total
          FROM public.challenge c
          JOIN public.organization o ON o.id = c.organization_id
          JOIN public.collaboration_invitation i
            ON i.challenge_id = c.id AND i.organization_id = c.organization_id
         WHERE c.organization_id = v_empresa
           AND c.status IN ('published', 'closed')
           AND c.sent_to_matching_at IS NOT NULL
         GROUP BY c.id, c.title, c.status, o.region, c.sent_to_matching_at, c.closed_at
      ), escondidas AS (
        SELECT cu.*,
               ((cu.enviadas < v_k)::int + (cu.aceptadas < v_k)::int
                + (cu.rechazadas < v_k)::int + (cu.expiradas < v_k)::int) AS n_escondidas
          FROM cuenta cu
      )
      SELECT e.id, e.title, e.status, e.region, e.sent_to_matching_at, e.closed_at,
             CASE WHEN e.enviadas   >= v_k THEN e.enviadas   END,
             CASE WHEN e.aceptadas  >= v_k THEN e.aceptadas  END,
             CASE WHEN e.rechazadas >= v_k THEN e.rechazadas END,
             CASE WHEN e.expiradas  >= v_k THEN e.expiradas  END,
             CASE WHEN e.total >= v_k AND e.n_escondidas = 0 THEN e.total END
        FROM escondidas e;

    PERFORM set_config('vt.organization_id', v_inquilino, true);
    PERFORM set_config('vt.alcance', v_alcance, true);
  END LOOP;

  -- Repone también si no hubo ninguna empresa (no cambió nada, pero no cuesta).
  PERFORM set_config('vt.organization_id', v_inquilino, true);
  PERFORM set_config('vt.alcance', v_alcance, true);
  RETURN;
END
$$;

COMMENT ON FUNCTION vt_procesos_que_observa(integer) IS
  'Procesos que cuenta el gobierno regional (#331, I-10 e I-34): de los desafíos published/closed, enviados '
  'a matching y con al menos una invitación, de las empresas que observa (vt_empresas_que_observa, 0112, con '
  'el contexto de quien llama y vt.alcance = observacion), el título, el estado, la región, sus fechas y '
  'cuántas invitaciones hay por estado, con small-N k = max(p_k, 5); el total sólo sin ninguna celda escondida. '
  'De invocador: cuenta con el inquilino de cada empresa y repone el de quien llama. Ningún candidato.';

ALTER FUNCTION vt_procesos_que_observa(integer) OWNER TO vt_migrator;
REVOKE ALL ON FUNCTION vt_procesos_que_observa(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vt_procesos_que_observa(integer) TO vt_app_runtime;

-- ---------------------------------------------------------------- postcondición
-- Por VALORES EXACTOS (nada de LIKE). Lee el catálogo; no lee filas.
DO $post$
DECLARE
  f regprocedure := to_regprocedure('public.vt_procesos_que_observa(integer)');
  n int;
BEGIN
  IF f IS NULL OR NOT EXISTS (
       SELECT 1 FROM pg_proc p
        WHERE p.oid = f
          AND p.prolang = (SELECT oid FROM pg_language WHERE lanname = 'plpgsql')
          AND NOT p.prosecdef AND p.provolatile = 'v' AND p.proretset
          AND p.proconfig = '{"search_path=pg_catalog, public, pg_temp"}'::text[]
          AND pg_get_userbyid(p.proowner) = 'vt_migrator'
          AND pg_get_function_result(p.oid) =
              'TABLE(challenge_id uuid, title text, status text, region text, published_at timestamp with time zone, '
              'closed_at timestamp with time zone, invitaciones_enviadas integer, invitaciones_aceptadas integer, '
              'invitaciones_rechazadas integer, invitaciones_expiradas integer, invitaciones_total integer)'
          AND md5(p.prosrc) = '4c213bee5baae0e3e58f25c87333e601') THEN
    RAISE EXCEPTION '0116: postcondición: vt_procesos_que_observa no es exactamente la escrita (cuerpo, forma, columnas o propietario).';
  END IF;

  IF NOT has_function_privilege('vt_app_runtime', f, 'EXECUTE') THEN
    RAISE EXCEPTION '0116: postcondición: vt_app_runtime no puede ejecutar vt_procesos_que_observa.';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc p, aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) a
              WHERE p.oid = f AND a.grantee = 0 AND a.privilege_type = 'EXECUTE') THEN
    RAISE EXCEPTION '0116: postcondición: PUBLIC conserva EXECUTE sobre vt_procesos_que_observa.';
  END IF;

  -- Ninguna política usa la función: no abre filas, sólo cuenta.
  SELECT count(*) INTO n
    FROM pg_depend d
   WHERE d.classid = 'pg_policy'::regclass AND d.refclassid = 'pg_proc'::regclass AND d.refobjid = f;
  IF n <> 0 THEN
    RAISE EXCEPTION '0116: postcondición: % política(s) usan vt_procesos_que_observa.', n;
  END IF;

  -- Las políticas de las tres tablas del proceso son las que había: esta
  -- migración no abre ninguna fila a la lectura directa.
  IF (SELECT string_agg(p.polname, ',' ORDER BY p.polname) FROM pg_policy p WHERE p.polrelid = 'public.challenge'::regclass)
       IS DISTINCT FROM 'challenge_lo_decide_quien_revisa_admisibilidad,challenge_lo_lee_la_organizacion_invitada,'
                        'challenge_lo_lee_quien_gestiona_el_matching,challenge_lo_lee_quien_revisa_admisibilidad,'
                        'challenge_tenant_isolation'
     OR (SELECT string_agg(p.polname, ',' ORDER BY p.polname) FROM pg_policy p WHERE p.polrelid = 'public.match_candidate'::regclass)
       IS DISTINCT FROM 'match_candidate_la_duena_lee_su_lista_corta,match_candidate_lo_decide_el_operador_dueno,'
                        'match_candidate_lo_decide_quien_gestiona_el_matching,match_candidate_lo_lee_el_operador_dueno,'
                        'match_candidate_lo_lee_quien_gestiona_el_matching,match_candidate_lo_propone_el_operador_dueno,'
                        'match_candidate_lo_propone_quien_gestiona_el_matching,match_candidate_operacion_con_inquilino'
     OR (SELECT string_agg(p.polname, ',' ORDER BY p.polname) FROM pg_policy p WHERE p.polrelid = 'public.collaboration_invitation'::regclass)
       IS DISTINCT FROM 'collaboration_invitation_la_actualiza_el_operador_dueno,collaboration_invitation_la_envia_el_operador_dueno,'
                        'collaboration_invitation_la_envia_quien_gestiona_el_matching,collaboration_invitation_la_lee_la_invitada,'
                        'collaboration_invitation_la_lee_quien_gestiona_el_matching,collaboration_invitation_la_lee_su_duena,'
                        'collaboration_invitation_la_responde_la_invitada,collaboration_invitation_la_vence_quien_gestiona_el_matching,'
                        'collaboration_invitation_operacion_con_inquilino' THEN
    RAISE EXCEPTION '0116: postcondición: las políticas de challenge, match_candidate o collaboration_invitation no son las medidas.';
  END IF;
END
$post$;

COMMIT;
