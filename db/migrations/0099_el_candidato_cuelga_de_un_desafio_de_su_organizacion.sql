-- =============================================================================
-- 0099 — un candidato sólo cuelga de un desafío de SU organización (#358).
--
-- QUÉ HABÍA. `match_candidate.challenge_id` es una clave foránea LLANA a
-- `challenge (id)` (0014:56), y la integridad referencial no pasa por RLS: por
-- SQL, una organización podía colgar un candidato SUYO del desafío publicado de
-- OTRA, que no puede leer. Desde la 0089 eso ya no abre ninguna lectura (la
-- invitación sobre ese candidato la rechaza `collaboration_invitation_desafio_fkey`,
-- compuesta). Lo que quedaba, medido por la prueba HTTP «ASÍ ESTÁ HOY (N-2…)»
-- de `apps/api/src/m04-la-invitada-lee-y-responde-http.test.ts`:
--   · `match_candidate_unico` —«una capacidad se propone una vez por desafío»,
--     `UNIQUE (challenge_id, capability_id)`— no mira de quién es la fila;
--   · la dueña del desafío no ve ese candidato (RLS sólo le enseña los suyos);
--   · la búsqueda de compatibles le OFRECE la capacidad como disponible;
--   · al proponerla recibe 409 «Esa capacidad ya está propuesta para este
--     desafío.», y su lista sigue igual que antes, sin ella.
-- Es decir: una tercera organización podía, con una fila invisible, impedirle a
-- la dueña proponer una capacidad para su propio desafío.
--
-- Requisitos: VT-M04-RF-001 (buscar capacidades compatibles con un desafío),
-- VT-M04-RF-002 (proponer candidatos), VT-SEC-TEN-001/004 (aislamiento). La
-- columna `match_candidate.organization_id` ya decía desde la 0014:53 que es
-- «la organización DUEÑA DEL DESAFÍO, no la de la capacidad»; esta migración no
-- añade ninguna columna: hace que el motor imponga lo que esa línea afirma.
--
-- ─── LA REGLA SIGUE VALIENDO CON #351 (L-214) ───────────────────────────────
-- La decisión de modelo de #351-#353 (el matching lo gestiona la Secretaría
-- Técnica) NO cambia de quién es el candidato: la 0095 de #351 —todavía fuera de
-- `main`, en la etiqueta `rescate/pr362-lucid-gates-20261014`— deja que el
-- operador LEA, PROPONGA y DECIDA sobre candidatos ajenos, pero las filas que
-- escribe conservan `organization_id` = la DUEÑA del desafío (su política
-- `match_candidate_lo_propone_quien_gestiona_el_matching` exige
-- `vt_desafio_en_matching_gestionado(challenge_id, organization_id)`, que es
-- `c.id = challenge_id AND c.organization_id = organization_id`). Toda fila que
-- la 0095 deja escribir cumple esta clave. Las dos se pueden aplicar en
-- cualquier orden: esta no crea ni cambia políticas ni funciones, y la 0095 no
-- toca restricciones.
--
-- ─── EL MECANISMO: LA CLAVE COMPUESTA DE LA 0036 Y LA 0089 ──────────────────
-- `match_candidate_desafio_de_su_organizacion`:
--   (challenge_id, organization_id) → challenge (id, organization_id)
--   ON DELETE CASCADE
-- sobre el índice único `challenge_id_organizacion_unico` (0036:381), el mismo
-- en que se apoyan `challenge_taxonomy_es_de_su_desafio` (0036) y
-- `collaboration_invitation_desafio_fkey` (0089). Si no existiera se crea aquí
-- (`IF NOT EXISTS`): `id` ya es PRIMARY KEY, así que no añade unicidad nueva,
-- sólo la PAREJA en que se apoya la foránea.
--
-- `ON DELETE CASCADE`, como la clave llana de la 0014 que sigue en su sitio: un
-- desafío borrado se lleva sus candidatos por las dos, igual que antes. `ON
-- UPDATE` queda en NO ACTION: cambiar la organización de un desafío con
-- candidatos se rechaza, que es lo protector; ninguna ruta del API lo hace.
--
-- La clave LLANA `match_candidate_challenge_id_fkey` (0014) NO se retira:
-- queda redundante, pero retirarla no protege nada más y cambiaría el nombre de
-- la restricción que hoy dispara un desafío inexistente.
--
-- ─── `match_candidate_unico` NO CAMBIA, y por qué basta con la clave ────────
-- Con la clave compuesta, todas las filas de un mismo `challenge_id` llevan el
-- MISMO `organization_id` —el de la dueña del desafío—. Por eso
-- `UNIQUE (challenge_id, capability_id)` y
-- `UNIQUE (challenge_id, organization_id, capability_id)` admiten exactamente
-- las mismas filas: añadirle la organización no cambia qué entra y obligaría a
-- renombrar una restricción que el API traduce por su nombre
-- (`match.service.ts`, «Esa capacidad ya está propuesta para este desafío.»).
-- Al revés sería peor: con la organización dentro y SIN la clave, la fila
-- cruzada dejaría de estorbar a la dueña pero seguiría existiendo, y el mismo
-- desafío tendría la misma capacidad propuesta dos veces. Lo que se corrige es
-- que la fila cruzada no exista.
--
-- ─── LAS QUE YA EXISTEN: SE CUENTAN, Y SI HAY ALGUNA SE ABORTA ──────────────
-- Medido en producción el 13-10-2026 (sólo lectura, bloque 4e de
-- `docs/operaciones/consulta-invitaciones-vivas.sql`): 0 candidatos sobre un
-- desafío de otra organización, 0 candidatos en total. NO vuelto a medir para
-- esta migración (aquí no hay acceso a producción).
--
-- La clave entra `NOT VALID` —desde ese instante vale para toda fila que se
-- escriba— y antes de validarla se buscan, CON SUS IDENTIFICADORES, los
-- candidatos que la violarían. Si hay uno, la migración ABORTA nombrando cada
-- candidato, su organización, el desafío y la dueña del desafío. No se borra ni
-- se reasigna nada: un candidato cruzado puede llevar invitaciones o una lista
-- corta con sello de una persona, y qué se hace con cada uno lo decide quien
-- tiene los datos. Sólo con el recuento en cero se valida.
--
-- ─── LEARN-061 / #339 ───────────────────────────────────────────────────────
-- `match_candidate` y `challenge` llevan RLS forzada: con ella el migrador vería
-- cero filas, el recuento saldría limpio sin mirar nada y la validación quedaría
-- `convalidated` en falso. Por eso: `SET LOCAL row_security = off` (una lectura
-- filtrada da error en vez de cero filas) y una ventana sin FORCE sobre las dos
-- tablas mientras se cuenta y se valida. Nadie más la ve: `ALTER TABLE` toma un
-- bloqueo exclusivo hasta el COMMIT, y un ROLLBACK la deshace. La postcondición
-- comprueba que las dos vuelven a quedar forzadas y que la clave quedó como se
-- describe. `convalidated` no se usa como evidencia: la evidencia es el recuento.
--
-- ─── LO QUE NO SE HACE ──────────────────────────────────────────────────────
-- Ni SECURITY DEFINER, ni BYPASSRLS, ni `USING (true)`, ni un GRANT, ni una
-- política ni una función. Ninguna tabla nueva: la huella RLS no cambia.
--
-- ─── CÓMO SE REVIERTE (como dueño de las tablas, en una transacción) ────────
--   ALTER TABLE match_candidate
--     DROP CONSTRAINT IF EXISTS match_candidate_desafio_de_su_organizacion;
-- No pierde datos. El índice `challenge_id_organizacion_unico` es de la 0036 y
-- se queda.
--
-- Idempotente: DROP … IF EXISTS antes del alta, CREATE … IF NOT EXISTS.
-- =============================================================================

BEGIN;

-- BLOQUEOS. `ALTER TABLE … NO FORCE ROW LEVEL SECURITY` toma ACCESS EXCLUSIVE
-- sobre `match_candidate` Y sobre `challenge`, y los conserva hasta el COMMIT.
-- Mientras la migración corre, NADIE lee ni escribe desafíos ni candidatos: las
-- lecturas de `challenge` de la aplicación también esperan detrás de ella
-- (medido por el CONTRA de #358 en `pg_locks`: un `SELECT count(*) FROM
-- challenge` concurrente cayó por su propio lock_timeout). Con 0 candidatos en
-- producción (13-10-2026) eso dura milisegundos, pero se aplica fuera de horas
-- de uso (RUNBOOK_MIGRACIONES_PRODUCCION.md, «La 0099»).
--
-- La espera de abajo es la de la 0091 y la 0096 —la mitad de `deadlock_timeout`,
-- entre 100 ms y 1 s— y SÓLO protege a la migración: si alguien ya tiene
-- ocupada una de las dos tablas, la migración aborta entera en vez de quedarse
-- esperando. No evita que, una vez tomados los bloqueos, la aplicación espere
-- detrás de ella hasta el COMMIT.
DO $espera$
DECLARE
  detector_ms bigint;
BEGIN
  detector_ms := (extract(epoch FROM current_setting('deadlock_timeout')::interval) * 1000)::bigint;
  PERFORM set_config('lock_timeout', least(1000, greatest(100, detector_ms / 2))::text || 'ms', true);
END
$espera$;
-- El cable trampa de LEARN-061: una lectura que la RLS filtraría da error en
-- vez de cero filas.
SET LOCAL row_security = off;

-- ---------------------------------------------------------------------------
-- 0. Quién migra. Si no es el dueño de las dos tablas (ni superusuario), se
--    dice de quién son antes de que un ALTER falle a medias.
-- ---------------------------------------------------------------------------
DO $propietario$
DECLARE
  t     text;
  dueno oid;
BEGIN
  FOREACH t IN ARRAY ARRAY['match_candidate', 'challenge'] LOOP
    SELECT c.relowner INTO dueno FROM pg_class c WHERE c.oid = ('public.' || t)::regclass;
    IF NOT (pg_has_role(current_user, dueno, 'USAGE')
            OR (SELECT r.rolsuper FROM pg_roles r WHERE r.rolname = current_user)) THEN
      RAISE EXCEPTION '0099: la tabla % es de % y quien migra es %: esta migración la aplica el dueño de las tablas',
        t, pg_get_userbyid(dueno), current_user;
    END IF;
  END LOOP;
END
$propietario$;

-- La pareja en que se apoya la clave. Existe desde la 0036; si no, se crea.
CREATE UNIQUE INDEX IF NOT EXISTS challenge_id_organizacion_unico
  ON challenge (id, organization_id);

-- ---------------------------------------------------------------------------
-- 1. La ventana sin FORCE. Ver la nota LEARN-061 de la cabecera.
-- ---------------------------------------------------------------------------
ALTER TABLE match_candidate NO FORCE ROW LEVEL SECURITY;
ALTER TABLE challenge       NO FORCE ROW LEVEL SECURITY;

-- NOT VALID: entra sin recorrer la tabla, y desde aquí vale para toda fila que
-- se escriba. Las que ya estaban se cuentan abajo, y sólo entonces se valida.
ALTER TABLE match_candidate
  DROP CONSTRAINT IF EXISTS match_candidate_desafio_de_su_organizacion;
ALTER TABLE match_candidate
  ADD CONSTRAINT match_candidate_desafio_de_su_organizacion
  FOREIGN KEY (challenge_id, organization_id)
  REFERENCES challenge (id, organization_id) ON DELETE CASCADE
  NOT VALID;

COMMENT ON CONSTRAINT match_candidate_desafio_de_su_organizacion ON match_candidate IS
  'Un candidato es de la organización DUEÑA del desafío del que cuelga: (challenge_id, organization_id) '
  'contra challenge (id, organization_id). Sin ella una organización colgaba un candidato suyo, '
  'invisible para la dueña, del desafío de otra, y por match_candidate_unico le impedía proponer esa '
  'capacidad (0099, #358; VT-M04-RF-002).';

-- ---------------------------------------------------------------------------
-- 2. El recuento, con identificadores. Con uno solo, se aborta.
-- ---------------------------------------------------------------------------
DO $recuento$
DECLARE
  cruzados text;
BEGIN
  SELECT string_agg(
           format('candidato %s (de la organización %s) sobre el desafío %s (de la organización %s)',
                  mc.id, mc.organization_id, mc.challenge_id, d.organization_id),
           '; ' ORDER BY mc.id)
    INTO cruzados
    FROM match_candidate mc
    JOIN challenge d ON d.id = mc.challenge_id
   WHERE d.organization_id IS DISTINCT FROM mc.organization_id;
  IF cruzados IS NOT NULL THEN
    RAISE EXCEPTION '0099: hay candidatos colgados de un desafío de OTRA organización, y no se decide aquí qué se hace con ellos (pueden llevar invitaciones o el sello de una lista corta): %. Con datos reales, decide cada uno antes de migrar; en una base de prueba, reconstrúyela o bórralos.',
      cruzados;
  END IF;
  RAISE NOTICE '0099: % candidato(s), ninguno sobre un desafío de otra organización',
    (SELECT count(*) FROM match_candidate);
END
$recuento$;

-- Con el recuento en cero, la validación no puede encontrar nada; si lo
-- encontrara, aborta y deshace todo.
ALTER TABLE match_candidate
  VALIDATE CONSTRAINT match_candidate_desafio_de_su_organizacion;

ALTER TABLE match_candidate FORCE ROW LEVEL SECURITY;
ALTER TABLE challenge       FORCE ROW LEVEL SECURITY;

-- El tramo que lee filas termina aquí; lo que sigue es catálogo.
SET LOCAL row_security = on;

-- ---------------------------------------------------------------------------
-- 3. Postcondición. Aborta —y deshace todo— si la clave o las tablas no
--    quedaron como se describe arriba. Lee el catálogo: las filas ya se
--    contaron dentro de la ventana.
-- ---------------------------------------------------------------------------
DO $postcondicion$
DECLARE
  t record;
  n int;
BEGIN
  FOR t IN
    SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
      FROM pg_class c
     WHERE c.oid IN ('public.match_candidate'::regclass, 'public.challenge'::regclass)
  LOOP
    IF NOT (t.relrowsecurity AND t.relforcerowsecurity) THEN
      RAISE EXCEPTION '0099: % no tiene ENABLE y FORCE ROW LEVEL SECURITY', t.relname;
    END IF;
  END LOOP;

  SELECT count(*) INTO n
    FROM pg_constraint k
   WHERE k.conrelid = 'public.match_candidate'::regclass
     AND k.conname = 'match_candidate_desafio_de_su_organizacion'
     AND k.contype = 'f'
     AND k.convalidated
     AND k.confdeltype = 'c'
     AND k.confrelid = 'public.challenge'::regclass
     AND (SELECT array_agg(a.attname::text ORDER BY u.ord)
            FROM unnest(k.conkey) WITH ORDINALITY AS u(attnum, ord)
            JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = u.attnum)
         = ARRAY['challenge_id', 'organization_id']
     AND (SELECT array_agg(a.attname::text ORDER BY u.ord)
            FROM unnest(k.confkey) WITH ORDINALITY AS u(attnum, ord)
            JOIN pg_attribute a ON a.attrelid = k.confrelid AND a.attnum = u.attnum)
         = ARRAY['id', 'organization_id'];
  IF n <> 1 THEN
    RAISE EXCEPTION '0099: match_candidate_desafio_de_su_organizacion debería ser (challenge_id, organization_id) contra challenge (id, organization_id), validada y ON DELETE CASCADE: el candidato es de la dueña del desafío';
  END IF;

  -- La unicidad de siempre sigue en su sitio: el API la traduce por su nombre.
  SELECT count(*) INTO n
    FROM pg_constraint k
   WHERE k.conrelid = 'public.match_candidate'::regclass
     AND k.conname = 'match_candidate_unico'
     AND k.contype = 'u';
  IF n <> 1 THEN
    RAISE EXCEPTION '0099: falta match_candidate_unico en match_candidate';
  END IF;
END
$postcondicion$;

COMMIT;
