-- =============================================================================
-- 0089 — la organización INVITADA lee el desafío al que la invitaron, y
--        responde su invitación (#343; decisión interina I-10 del 07-10-2026).
--
-- QUÉ HABÍA. Medido el 08-10-2026 sobre una base construida desde las 74
-- migraciones (hasta la 0086), como `vt_app_runtime`:
--   · `challenge` tiene tres políticas: la del inquilino (0003) y las dos de
--     quien revisa la admisibilidad (0081, 0082). Ninguna abre el desafío
--     publicado a nadie más.
--   · `collaboration_invitation` y `match_candidate` tienen UNA cada una: la de
--     la organización que busca. La 0014 lo dejó escrito: «lo que la invitada
--     tiene que ver —que la han invitado— es un incremento aparte».
--   · Enviar a matching pone `challenge.visibility = 'ecosystem'`, y ninguna
--     política consulta esa columna: es una etiqueta.
-- Resultado, visto en el navegador el 07-10-2026: la empresa invita a una
-- universidad y la universidad no se entera nunca. `GET /challenges/<id>` le
-- responde 404 y «Mi trabajo» dice que no hay nada pendiente. Y quien
-- «responde» la invitación es la propia empresa, en nombre de la invitada.
--
-- Requisitos: VT-M04-RF-006 (invitaciones de colaboración), VT-M04-RF-007
-- (aceptación, rechazo o expiración), VT-IAM-RF-009 (invitaciones y accesos
-- temporales expiran o se revocan), VT-M03-RF-008 (P0, confidencialidad),
-- VT-SEC-TEN-001/004 (aislamiento).
--
-- ─── DECISIONES INTERINAS (#343, 08-10-2026), A RATIFICAR POR EL DUEÑO ───────
-- Se toma en cada una la lectura MÁS PROTECTORA. Todas son reversibles sin
-- perder datos (ver «CÓMO SE REVIERTE»).
--
--   A. «Invitación vigente» es: `aceptada`, o `enviada` con `expires_at` en el
--      futuro. La vigencia se compara con el reloj: una `enviada` vencida no
--      lee aunque nadie la haya pasado a `expirada` (0014: «la expiración es
--      una fecha, no un estado que alguien deba recordar poner»).
--        · enviada y en plazo ............ lee, y puede responder
--        · aceptada ...................... lee (no caduca: el plazo era para
--                                          responder)
--        · rechazada ..................... NO lee
--        · expirada, o enviada vencida ... NO lee
--      La regla vive en UNA función, `vt_invitacion_vigente()`.
--
--   B. La invitada lee el desafío sólo mientras está `published`. Cerrarlo es
--      el acto con que su dueña da por terminada la búsqueda, y corta todas
--      las lecturas por invitación a la vez. Lo que el dueño puede querer
--      distinto: que quien aceptó siga leyendo el desafío cerrado (basta con
--      quitar `status = 'published'` de la política de abajo).
--
--   C. «Lo necesario para responder» es el DESAFÍO y la INVITACIÓN propia. NO
--      se abren por la invitación: la necesidad de origen, los documentos, la
--      clasificación, la bitácora de la dueña, ni `match_candidate` —el
--      fundamento, el puntaje y los demás candidatos son de quien busca
--      (0014:174, I-10)—. La universidad ya lee la necesidad convertida de una
--      empresa por la 0083, que es decisión del dueño y no cambia.
--
--   D. La invitada lee SU invitación, nunca las de otras organizaciones al
--      mismo desafío: a quién más se invitó es información de la dueña.
--
--   E. La invitada RESPONDE su invitación. Es la única escritura que esta
--      migración abre sobre una fila ajena, y hace falta: sin ella «aceptar o
--      rechazar» es imposible, porque la invitación es una fila de la
--      organización que invita. Acotada como la decisión de admisibilidad de
--      la 0081: sólo de `enviada` y en plazo a `aceptada` o `rechazada`, sólo
--      sobre un desafío publicado, y sin tocar nada más. NINGUNA escritura
--      sobre el desafío, la necesidad, el candidato ni la bitácora ajena.
--
--   F. La lectura por invitación NO lleva condición territorial. La 0081 y la
--      0083 exigen la misma región cuando las dos organizaciones la declaran
--      porque abren la lectura a TODA organización de un tipo. Aquí no hay
--      «toda»: la invitación nombra a UNA organización y la decidió una
--      persona, con el sello de la lista corta (RF-004). Si el dueño quiere que
--      tampoco se invite fuera de la región, eso va en qué capacidades se
--      pueden proponer como candidatas (#330), no en quién lee una invitación
--      ya hecha. En producción las organizaciones sí declaran región (medido
--      el 08-10-2026 sobre la copia local); en el seed de desarrollo, no.
--
-- ─── EL MECANISMO: UN SELLO QUE PONE EL MOTOR ───────────────────────────────
-- `collaboration_invitation` no decía a quién se invitaba: había que deducirlo
-- por `candidate_id → match_candidate.capability_id → capability`, y la
-- invitada no lee `match_candidate`. Una política que lo cruzara necesitaría
-- SECURITY DEFINER (LEARN-040: no salta FORCE RLS, el dueño no es superusuario)
-- o abrir `match_candidate`, que es lo que la decisión C no quiere.
--
-- LEARN-056: una lectura entre organizaciones se escribe sobre el HECHO que la
-- autoriza, en una columna que sólo escribe la transición que lo produce. Aquí
-- el hecho es «se invitó a ESTA organización, a ESTE desafío, por ESTA
-- capacidad», y ocurre al insertar la invitación. Tres columnas:
--
--   invited_organization_id   la dueña de la capacidad, al invitar
--   challenge_id              el desafío del candidato
--   capability_id             la capacidad del candidato
--
-- Las pone un disparador al INSERTAR —lo que mande la sentencia se ignora— y
-- no se cambian después, las escriba quien las escriba. Por eso el API anterior
-- a esta migración sigue pudiendo invitar sin saber que existen.
--
-- Origen documental de las tres: VT-M04-RF-006 y VT-M04-RF-007, por la decisión
-- interina I-10 y la pregunta 7 de #325 (`data/roles.md` §8.2).
--
-- El disparador lee `match_candidate` y `capability` con el rol de quien
-- invita. Una capacidad que su dueña dejó de compartir ya no se ve, y la
-- invitación se RECHAZA con un mensaje: no se invita por una capacidad
-- retirada. Falla cerrado; antes de la 0089 esa invitación entraba.
--
-- ─── EL DESAFÍO DE UNA INVITACIÓN ES DE QUIEN INVITA (C-4, 13-10-2026) ──────
-- El sello copia el desafío del CANDIDATO, y `match_candidate.challenge_id` es
-- una clave llana a `challenge (id)` (0014): la integridad referencial no pasa
-- por RLS, así que una organización puede colgar un candidato suyo del desafío
-- publicado de otra sin poder leerlo. Hasta esta migración eso no abría nada.
-- Con ella sí: la invitación sobre ese candidato quedaba sellada con el desafío
-- AJENO, y la política de `challenge` se lo abría a la organización invitada.
-- Medido el 13-10-2026 sobre la primera versión de esta migración (sello
-- 8dc8092c), como `vt_app_runtime`: Andes cuelga un candidato del desafío de
-- Agrícola con la capacidad compartida de UBB, invita, y UBB lee el desafío de
-- Agrícola, que nunca la invitó (`INV-19c` de la suite, en rojo).
--
-- Lo cierra la clave `collaboration_invitation_desafio_fkey`, que ahora es
-- COMPUESTA: `(challenge_id, organization_id) → challenge (id, organization_id)`.
-- La invitación cruzada no entra, la escriba quien la escriba, y el relleno de
-- abajo se niega a sellar una que ya exista. Se corrigió aquí y no en una
-- migración nueva porque ésta no se había aplicado en ninguna base que no fuera
-- desechable (LEARN-039). Que `match_candidate` admita el candidato cruzado NO
-- se corrige aquí: es de la 0014, por sí solo no abre ninguna lectura, y pide
-- su propia migración sobre una tabla con historia.
--
-- ─── UNA RESPUESTA YA DADA NO SE REESCRIBE (C-2, 13-10-2026) ────────────────
-- La decisión E abre a la invitada la respuesta de su invitación, y la
-- organización que invita conserva su ruta de antes para anotar la que le
-- dieron por otro medio: son dos manos sobre la misma fila. La primera versión
-- de esta migración (sello 8dc8092c) sólo vigilaba a la invitada. Lo que
-- escribiera la organización que invita pasaba entero, así que podía dejar en
-- `aceptada` la invitación que la invitada había rechazado, o cambiarle la nota
-- y la hora. Medido el 13-10-2026 como `vt_app_runtime` (`INV-18` de la suite,
-- seis casos en rojo), y por el API cuando la invitada respondía entre la
-- lectura y la escritura de la otra parte.
--
-- Ahora el disparador `collaboration_invitation_la_invitada_solo_responde`
-- empieza por una regla que NO mira quién escribe: una invitación sólo queda
-- `aceptada` o `rechazada` si estaba `enviada`, y a una respuesta ya dada no se
-- le cambia el estado por la otra respuesta, ni la hora, ni la nota.
--
-- LO QUE ESA REGLA NO IMPIDE, y se dice: que la organización dueña de la
-- invitación la saque de `aceptada` o `rechazada` hacia `enviada` o
-- `expirada`. Eso no escribe una respuesta y ninguna ruta del API lo hace, pero
-- por SQL deja reabrirla y responderla otra vez en dos sentencias. Si una
-- invitación aceptada se puede retirar es decisión del dueño (C-7 de #343), y
-- prohibir aquí esa salida la tomaría por él; dos fixtures de
-- `apps/api/src/matching-http.test.ts` la usan para simular un vencimiento.
-- Tampoco se le pide el plazo a la organización que invita: lo comprueba el API
-- en la misma sentencia con que escribe.
--
-- ─── POR QUÉ UN ALCANCE DECLARADO, Y PROPIO ─────────────────────────────────
-- Como en la 0081: las políticas nuevas sólo se abren si el API declara
-- `vt.alcance = 'invitacion'` en la transacción. Sin declararlo nada cambia
-- para nadie: los listados, la exportación, los indicadores, la búsqueda y la
-- copia de la organización siguen sin traer nada ajeno.
--
-- No se reutiliza `admisibilidad`: ese valor ya lo declaran siete operaciones
-- del API, y abrirles además lo invitado habría cambiado el alcance de rutas
-- que nadie revisó para esto. El GUC lleva un solo valor: una transacción lee
-- como quien revisa o como invitada, no las dos cosas a la vez.
--
-- ─── POR QUÉ `STABLE`, CON LA 0003 Y LA 0049 A LA VISTA ─────────────────────
-- Las tres funciones son STABLE por lo mismo que las de la 0081, y de verdad
-- lo son: leen GUC que el API fija ANTES de la sentencia, `now()` (fijo en la
-- transacción) y, una de ellas, una tabla bajo la instantánea de la sentencia.
-- Ninguna se pliega al planificar (eso es IMMUTABLE). Leen `current_setting`
-- directamente y no llaman a `vt_current_org()`, que es VOLATILE (0049).
--
-- En las políticas van envueltas en `(SELECT f())`: el motor las evalúa una vez
-- por sentencia. `challenge.id = ANY (…)` es condición de índice sobre la clave
-- primaria.
--
-- LO QUE CUESTA A QUIEN NO DECLARA NADA, que es casi todo el mundo. Medido el
-- 08-10-2026 con 30.000 desafíos ajenos y 200 propios, como inquilino corriente
-- (mediana de 21 ejecuciones; tres pasadas alternadas con y sin esta migración,
-- en una máquina compartida con otras cargas):
--   · listar y contar `challenge`: 19 a 21 ms con la 0089, 14 a 28 ms sin ella.
--     La diferencia no se distingue del ruido. El plan es el que ya dejó la
--     0081 —recorrer la tabla y filtrar— con un InitPlan más.
--   · leer UN desafío por id: de 0,23–0,35 ms a 0,38–0,40 ms. Ése sí es
--     sistemático: el InitPlan nuevo cuesta del orden de 0,1 ms por consulta.
--
-- No hay recursión entre políticas: la de `challenge` consulta
-- `collaboration_invitation`, y las de `collaboration_invitation` no consultan
-- ninguna tabla.
--
-- ─── LEARN-061 / #339 ───────────────────────────────────────────────────────
-- Esta migración SÍ toca filas: rellena las tres columnas de las invitaciones
-- que ya existen y añade tres claves foráneas. Lleva `SET LOCAL row_security =
-- off` —bajo RLS forzada el migrador vería cero filas y el relleno no haría
-- nada, en silencio— y abre una ventana sin FORCE sobre las cuatro tablas que
-- el relleno y la validación leen. La ventana no la ve nadie más: `ALTER TABLE`
-- toma un bloqueo exclusivo que dura hasta el COMMIT, y un ROLLBACK la deshace.
-- Antes de imponer NOT NULL y las claves cuenta, con identificadores, las filas
-- que no las cumplirían. `convalidated` no se usa como evidencia.
--
-- ─── LO QUE NO SE HACE ──────────────────────────────────────────────────────
-- Ni SECURITY DEFINER, ni BYPASSRLS, ni `USING (true)`, ni un GRANT sobre una
-- tabla. Las funciones son de INVOCADOR. Ninguna tabla nueva: la huella RLS no
-- cambia. No se toca ninguna política ni función de la 0081, la 0082 o la 0083.
-- No se retira que la organización que invita anote la respuesta: esa ruta
-- sigue sobre una invitación pendiente, y qué hacer con ella es del dueño. Lo
-- único que pierde es pisar una respuesta ya dada (C-2).
--
-- ─── CÓMO SE REVIERTE (como dueño de las tablas, en una transacción) ────────
-- (a) Sólo la decisión, dejando el sello (no pierde datos):
--       DROP POLICY IF EXISTS challenge_lo_lee_la_organizacion_invitada ON challenge;
--       DROP POLICY IF EXISTS collaboration_invitation_la_responde_la_invitada ON collaboration_invitation;
--       DROP POLICY IF EXISTS collaboration_invitation_la_lee_la_invitada ON collaboration_invitation;
--       DROP TRIGGER IF EXISTS collaboration_invitation_la_invitada_solo_responde ON collaboration_invitation;
--       DROP FUNCTION IF EXISTS collaboration_invitation_la_invitada_solo_responde();
--       DROP FUNCTION IF EXISTS vt_desafios_con_invitacion_vigente();
--       DROP FUNCTION IF EXISTS vt_organizacion_invitada();
--       DROP FUNCTION IF EXISTS vt_invitacion_vigente(text, timestamptz);
--     Sólo la respuesta de la invitada (decisión E): las líneas 2, 4 y 5.
-- (b) Además, retirar el sello:
--       DROP TRIGGER IF EXISTS collaboration_invitation_sella_a_quien_se_invita ON collaboration_invitation;
--       DROP FUNCTION IF EXISTS collaboration_invitation_sella_a_quien_se_invita();
--       ALTER TABLE collaboration_invitation
--         DROP COLUMN IF EXISTS invited_organization_id,
--         DROP COLUMN IF EXISTS challenge_id,
--         DROP COLUMN IF EXISTS capability_id;
--     (b) sin (a) no se puede: las políticas y una función leen las columnas.
--
-- Idempotente: ADD COLUMN IF NOT EXISTS, DROP … IF EXISTS antes de cada alta,
-- CREATE OR REPLACE, y el relleno sólo escribe donde falta el sello.
-- =============================================================================

BEGIN;

-- ALTER TABLE y CREATE POLICY toman ACCESS EXCLUSIVE. Si alguien tiene una de
-- las tablas ocupada, se falla pronto en vez de encolar a toda la aplicación.
SET LOCAL lock_timeout = '5s';
-- El cable trampa de LEARN-061: una lectura que la RLS filtraría da error en
-- vez de cero filas.
SET LOCAL row_security = off;

-- ---------------------------------------------------------------------------
-- 0. Quién migra. Si no es el dueño de las cuatro tablas (ni superusuario), se
--    dice de quién son antes de que un ALTER falle a medias.
-- ---------------------------------------------------------------------------
DO $propietario$
DECLARE
  t     text;
  dueno oid;
BEGIN
  FOREACH t IN ARRAY ARRAY['collaboration_invitation', 'match_candidate', 'capability', 'challenge'] LOOP
    SELECT c.relowner INTO dueno FROM pg_class c WHERE c.oid = ('public.' || t)::regclass;
    IF NOT (pg_has_role(current_user, dueno, 'USAGE')
            OR (SELECT r.rolsuper FROM pg_roles r WHERE r.rolname = current_user)) THEN
      RAISE EXCEPTION '0089: la tabla % es de % y quien migra es %: esta migración la aplica el dueño de las tablas',
        t, pg_get_userbyid(dueno), current_user;
    END IF;
  END LOOP;
END
$propietario$;

-- Si la migración se vuelve a ejecutar, el relleno no puede tropezar con los
-- disparadores que ella misma creó.
DROP TRIGGER IF EXISTS collaboration_invitation_sella_a_quien_se_invita ON collaboration_invitation;
DROP TRIGGER IF EXISTS collaboration_invitation_la_invitada_solo_responde ON collaboration_invitation;

-- ---------------------------------------------------------------------------
-- 1. El sello: a quién, a qué desafío y por qué capacidad.
-- ---------------------------------------------------------------------------
ALTER TABLE collaboration_invitation
  ADD COLUMN IF NOT EXISTS invited_organization_id uuid,
  ADD COLUMN IF NOT EXISTS challenge_id            uuid,
  ADD COLUMN IF NOT EXISTS capability_id           uuid;

COMMENT ON COLUMN collaboration_invitation.invited_organization_id IS
  'La organización INVITADA: la dueña de la capacidad del candidato cuando se envió la invitación. '
  'La pone el disparador collaboration_invitation_sella_a_quien_se_invita y no se cambia. Es lo que '
  'autoriza a esa organización a leer su invitación y, con ella vigente, el desafío (0089, DECISIÓN '
  'INTERINA I-10; VT-M04-RF-006).';
COMMENT ON COLUMN collaboration_invitation.challenge_id IS
  'El desafío al que se invita: el del candidato. Copia sellada por el motor; evita que la política '
  'de lectura de challenge tenga que atravesar match_candidate, que la invitada no lee (0089). Es '
  'siempre de la organización que invita: lo impone la clave compuesta '
  'collaboration_invitation_desafio_fkey, contra challenge (id, organization_id).';
COMMENT ON COLUMN collaboration_invitation.capability_id IS
  'La capacidad por la que se invita: la del candidato. Copia sellada por el motor; le dice a la '
  'invitada cuál de sus capacidades motivó la invitación sin abrirle match_candidate (0089).';

-- ---------------------------------------------------------------------------
-- 2. La ventana sin FORCE. Ver la nota LEARN-061 de la cabecera.
-- ---------------------------------------------------------------------------
ALTER TABLE collaboration_invitation NO FORCE ROW LEVEL SECURITY;
ALTER TABLE match_candidate          NO FORCE ROW LEVEL SECURITY;
ALTER TABLE capability               NO FORCE ROW LEVEL SECURITY;
ALTER TABLE challenge                NO FORCE ROW LEVEL SECURITY;

-- Las invitaciones que ya existen. Todas tienen candidato (clave foránea desde
-- la 0014), el candidato tiene capacidad y la capacidad tiene dueña: el sello
-- se puede poner siempre. Sólo se escribe donde falta.
UPDATE collaboration_invitation i
   SET invited_organization_id = c.organization_id,
       challenge_id            = mc.challenge_id,
       capability_id           = mc.capability_id
  FROM match_candidate mc
  JOIN capability c ON c.id = mc.capability_id
 WHERE mc.id = i.candidate_id
   AND (i.invited_organization_id IS NULL OR i.challenge_id IS NULL OR i.capability_id IS NULL);

-- Lo que el relleno no pudo sellar, y lo que las claves de abajo rechazarían,
-- CON IDENTIFICADORES. No corrige nada: aborta y dice qué mirar.
DO $recuento$
DECLARE
  sin_sello text;
  huerfanas text;
  cruzadas  text;
BEGIN
  SELECT string_agg(i.id::text, ', ' ORDER BY i.id) INTO sin_sello
    FROM collaboration_invitation i
   WHERE i.invited_organization_id IS NULL OR i.challenge_id IS NULL OR i.capability_id IS NULL;
  IF sin_sello IS NOT NULL THEN
    RAISE EXCEPTION '0089: hay invitaciones cuyo candidato o cuya capacidad no se pudieron leer, y quedan sin sello: %',
      sin_sello;
  END IF;

  SELECT string_agg(i.id::text, ', ' ORDER BY i.id) INTO huerfanas
    FROM collaboration_invitation i
   WHERE NOT EXISTS (SELECT 1 FROM organization o WHERE o.id = i.invited_organization_id)
      OR NOT EXISTS (SELECT 1 FROM challenge   d WHERE d.id = i.challenge_id)
      OR NOT EXISTS (SELECT 1 FROM capability  k WHERE k.id = i.capability_id);
  IF huerfanas IS NOT NULL THEN
    RAISE EXCEPTION '0089: hay invitaciones selladas contra una organización, un desafío o una capacidad que no existe: %',
      huerfanas;
  END IF;

  -- C-4. Una invitación cuyo candidato cuelga del desafío de OTRA organización
  -- (0014 no lo impide). Sellarla abriría ese desafío a quien ella nombra: no
  -- se sella. La clave de abajo la rechazaría igual; aquí se dice cuáles son.
  SELECT string_agg(i.id::text, ', ' ORDER BY i.id) INTO cruzadas
    FROM collaboration_invitation i
   WHERE NOT EXISTS (SELECT 1 FROM challenge d
                      WHERE d.id = i.challenge_id AND d.organization_id = i.organization_id);
  IF cruzadas IS NOT NULL THEN
    RAISE EXCEPTION '0089: hay invitaciones sobre un desafío que no es de la organización que invita (su candidato cuelga de un desafío ajeno): %. Sellarlas abriría ese desafío a la organización que nombran.',
      cruzadas;
  END IF;
END
$recuento$;

-- NOT NULL lo comprueba el motor recorriendo la tabla, sin RLS de por medio.
ALTER TABLE collaboration_invitation
  ALTER COLUMN invited_organization_id SET NOT NULL,
  ALTER COLUMN challenge_id            SET NOT NULL,
  ALTER COLUMN capability_id           SET NOT NULL;

-- Las tres claves, dentro de la ventana: su validación es una consulta, y con
-- las tablas forzadas no vería las filas.
ALTER TABLE collaboration_invitation DROP CONSTRAINT IF EXISTS collaboration_invitation_invitada_fkey;
ALTER TABLE collaboration_invitation
  ADD CONSTRAINT collaboration_invitation_invitada_fkey
  FOREIGN KEY (invited_organization_id) REFERENCES organization (id);

-- C-4. COMPUESTA, con la organización: el desafío de una invitación es de la
-- organización que invita, y lo impone el motor. Es la técnica de la 0036
-- (`challenge_taxonomy_es_de_su_desafio`, contra el mismo índice único
-- `challenge_id_organizacion_unico`). Con la clave llana `(challenge_id)` que
-- esta migración llevaba al principio, una tercera organización colgaba un
-- candidato suyo del desafío publicado de otra, invitaba sobre él y la política
-- de `challenge` se lo abría a la invitada (medido el 13-10-2026, INV-19c).
ALTER TABLE collaboration_invitation DROP CONSTRAINT IF EXISTS collaboration_invitation_desafio_fkey;
ALTER TABLE collaboration_invitation
  ADD CONSTRAINT collaboration_invitation_desafio_fkey
  FOREIGN KEY (challenge_id, organization_id) REFERENCES challenge (id, organization_id);

ALTER TABLE collaboration_invitation DROP CONSTRAINT IF EXISTS collaboration_invitation_capacidad_fkey;
ALTER TABLE collaboration_invitation
  ADD CONSTRAINT collaboration_invitation_capacidad_fkey
  FOREIGN KEY (capability_id) REFERENCES capability (id);

ALTER TABLE collaboration_invitation FORCE ROW LEVEL SECURITY;
ALTER TABLE match_candidate          FORCE ROW LEVEL SECURITY;
ALTER TABLE capability               FORCE ROW LEVEL SECURITY;
ALTER TABLE challenge                FORCE ROW LEVEL SECURITY;

-- El cable trampa cubría el tramo que toca filas, y ese tramo termina aquí. De
-- aquí en adelante sólo hay funciones, disparadores, políticas y una
-- postcondición sobre el catálogo. Se retira porque crear una función
-- `LANGUAGE sql` valida su cuerpo, es decir, lo planifica: con el cable puesto
-- y la tabla otra vez forzada, `CREATE FUNCTION vt_desafios_con_invitacion_vigente`
-- aborta con «query would be affected by row-level security policy» (medido el
-- 08-10-2026 al ensayar esta migración). El cable hizo lo que debía.
SET LOCAL row_security = on;

-- La lectura de la invitada entra por su organización; las otras dos sirven a
-- las claves de arriba cuando se borra un desafío o una capacidad.
CREATE INDEX IF NOT EXISTS collaboration_invitation_invitada_idx
  ON collaboration_invitation (invited_organization_id, challenge_id);
CREATE INDEX IF NOT EXISTS collaboration_invitation_desafio_idx
  ON collaboration_invitation (challenge_id);
CREATE INDEX IF NOT EXISTS collaboration_invitation_capacidad_idx
  ON collaboration_invitation (capability_id);

-- ---------------------------------------------------------------------------
-- 3. Las decisiones interinas, cada una en un solo sitio.
-- ---------------------------------------------------------------------------

-- Decisión A. Qué invitación está vigente.
CREATE OR REPLACE FUNCTION vt_invitacion_vigente(p_status text, p_expires_at timestamptz)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT COALESCE(
    p_status = 'aceptada' OR (p_status = 'enviada' AND p_expires_at > now()),
    false)
$$;

COMMENT ON FUNCTION vt_invitacion_vigente(text, timestamptz) IS
  'DECISIÓN INTERINA (#343, 08-10-2026, a ratificar por el dueño): una invitación está vigente si '
  'está aceptada, o enviada y con el plazo en el futuro. Rechazada, expirada o enviada con el plazo '
  'vencido no lo está. Es lo que mantiene abierta la lectura de la organización invitada (0089).';

-- El inquilino, sólo si la transacción declaró el alcance de invitación.
CREATE OR REPLACE FUNCTION vt_organizacion_invitada() RETURNS uuid
LANGUAGE sql
STABLE
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT CASE
    -- Sin alcance declarado no hay invitada: es el camino de casi todas las
    -- transacciones, y tiene que costar lo que cuesta leer un GUC.
    WHEN current_setting('vt.alcance', true) IS DISTINCT FROM 'invitacion' THEN NULL::uuid
    ELSE NULLIF(current_setting('vt.organization_id', true), '')::uuid
  END
$$;

COMMENT ON FUNCTION vt_organizacion_invitada() IS
  'El inquilino, si el API declaró vt.alcance = invitacion en la transacción; NULL si no. Con NULL '
  'ninguna política de la 0089 deja pasar una fila: sin declarar el alcance nadie lee como invitada.';

-- Decisiones A y D. Los desafíos AJENOS a los que el inquilino tiene una
-- invitación vigente. La condición va escrita aquí entera y no confiada a la
-- RLS de `collaboration_invitation` (que además la aplica el motor): la función
-- dice por sí sola qué autoriza. Lo que NO comprueba es de quién es el desafío
-- de cada invitación: que es de la organización que la envió lo impone la clave
-- compuesta `collaboration_invitation_desafio_fkey` (C-4), y esta función
-- descansa en ella.
CREATE OR REPLACE FUNCTION vt_desafios_con_invitacion_vigente() RETURNS uuid[]
LANGUAGE sql
STABLE
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT CASE
    WHEN current_setting('vt.alcance', true) IS DISTINCT FROM 'invitacion' THEN '{}'::uuid[]
    ELSE COALESCE((
      SELECT array_agg(DISTINCT i.challenge_id)
        FROM public.collaboration_invitation i
       WHERE i.invited_organization_id = NULLIF(current_setting('vt.organization_id', true), '')::uuid
         AND i.organization_id <> i.invited_organization_id
         AND public.vt_invitacion_vigente(i.status, i.expires_at)
    ), '{}'::uuid[])
  END
$$;

COMMENT ON FUNCTION vt_desafios_con_invitacion_vigente() IS
  'DECISIÓN INTERINA (#343, I-10): desafíos de OTRA organización a los que el inquilino tiene una '
  'invitación vigente. Vacío salvo que el API declare vt.alcance = invitacion. Autoridad de lectura '
  'del desafío para la organización invitada (0089).';

-- Las políticas y los disparadores las llaman con el rol de quien consulta.
GRANT EXECUTE ON FUNCTION vt_invitacion_vigente(text, timestamptz) TO vt_app_runtime;
GRANT EXECUTE ON FUNCTION vt_organizacion_invitada()               TO vt_app_runtime;
GRANT EXECUTE ON FUNCTION vt_desafios_con_invitacion_vigente()     TO vt_app_runtime;

-- ---------------------------------------------------------------------------
-- 4. El sello lo pone el motor, y no se cambia.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION collaboration_invitation_sella_a_quien_se_invita()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_desafio   uuid;
  v_capacidad uuid;
  v_invitada  uuid;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    -- Tampoco cambia de quién es la invitación ni de qué candidato cuelga. Con
    -- una sola política lo primero lo impedía el WITH CHECK del inquilino; con
    -- la de la invitada, ella podría moverla a otra organización.
    IF NEW.organization_id            IS DISTINCT FROM OLD.organization_id
       OR NEW.candidate_id            IS DISTINCT FROM OLD.candidate_id
       OR NEW.invited_organization_id IS DISTINCT FROM OLD.invited_organization_id
       OR NEW.challenge_id            IS DISTINCT FROM OLD.challenge_id
       OR NEW.capability_id           IS DISTINCT FROM OLD.capability_id THEN
      RAISE EXCEPTION
        'A quién se invitó, a qué desafío y por qué capacidad lo fija el sistema al enviar la '
        'invitación: no se cambia después.'
        USING ERRCODE = 'check_violation',
              CONSTRAINT = 'collaboration_invitation_destino_sellado',
              TABLE = 'collaboration_invitation';
    END IF;
    RETURN NEW;
  END IF;

  -- INSERT. Se deriva del candidato; lo que traiga la sentencia en las tres
  -- columnas se ignora. Las dos lecturas pasan por RLS con el rol de quien
  -- invita: no encontrar la fila NO es «no existe», y las dos veces se rechaza.
  SELECT mc.challenge_id, mc.capability_id INTO v_desafio, v_capacidad
    FROM public.match_candidate mc
   WHERE mc.id = NEW.candidate_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION
      'No se pudo leer el candidato de esa invitación: o no es de tu organización, o la '
      'transacción no fijó el contexto de organización.'
      USING ERRCODE = 'check_violation',
            CONSTRAINT = 'collaboration_invitation_candidato_legible',
            TABLE = 'collaboration_invitation';
  END IF;

  SELECT c.organization_id INTO v_invitada
    FROM public.capability c
   WHERE c.id = v_capacidad;
  IF NOT FOUND THEN
    RAISE EXCEPTION
      'La capacidad de ese candidato ya no está disponible para tu organización: quien la '
      'ofrecía dejó de compartirla. No se invita por una capacidad retirada.'
      USING ERRCODE = 'check_violation',
            CONSTRAINT = 'collaboration_invitation_capacidad_visible',
            TABLE = 'collaboration_invitation';
  END IF;

  NEW.challenge_id            := v_desafio;
  NEW.capability_id           := v_capacidad;
  NEW.invited_organization_id := v_invitada;
  RETURN NEW;
END
$$;

COMMENT ON FUNCTION collaboration_invitation_sella_a_quien_se_invita() IS
  'Pone invited_organization_id, challenge_id y capability_id al insertar una invitación, leyéndolos '
  'del candidato y de su capacidad con el rol de quien invita, y rechaza cualquier cambio posterior '
  'de esas columnas, de organization_id y de candidate_id (0089).';

CREATE TRIGGER collaboration_invitation_sella_a_quien_se_invita
  BEFORE INSERT OR UPDATE ON collaboration_invitation
  FOR EACH ROW
  EXECUTE FUNCTION collaboration_invitation_sella_a_quien_se_invita();

-- ---------------------------------------------------------------------------
-- 5. Decisión E. La invitada sólo responde; y nadie reescribe una respuesta.
--
-- Qué columnas mueve una escritura no lo puede mirar una política (no ve la
-- fila vieja): lo impone este disparador, como en la 0081. Tiene dos partes:
--   · la primera vale para TODA escritura, sea de quien sea la fila (C-2): una
--     respuesta ya dada no se reescribe;
--   · el resto, sólo cuando quien escribe NO es la organización que invita.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION collaboration_invitation_la_invitada_solo_responde()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  inquilino uuid := NULLIF(current_setting('vt.organization_id', true), '')::uuid;
BEGIN
  -- C-2 (13-10-2026). ANTES de mirar quién escribe: UNA RESPUESTA YA DADA NO SE
  -- REESCRIBE. Una invitación sólo queda `aceptada` o `rechazada` si estaba
  -- `enviada`; y de una que ya lo está no se mueven ni el estado (a la otra
  -- respuesta), ni la hora, ni la nota. Vale para la organización que invita,
  -- para la invitada y para quien escriba sin inquilino.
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
     AND (NEW.status           IS DISTINCT FROM OLD.status
          OR NEW.responded_at  IS DISTINCT FROM OLD.responded_at
          OR NEW.response_note IS DISTINCT FROM OLD.response_note) THEN
    RAISE EXCEPTION
      'Esa invitación ya no está pendiente: sólo se responde una invitación enviada, y una '
      'respuesta ya dada no se cambia.'
      USING ERRCODE = 'check_violation',
            CONSTRAINT = 'collaboration_invitation_solo_se_responde_la_pendiente',
            TABLE = 'collaboration_invitation';
  END IF;

  -- En lo demás, la organización que invita (o una tarea de mantenimiento sin
  -- inquilino, que RLS ya deja en cero filas para el rol de la aplicación)
  -- sigue bajo las reglas de siempre.
  IF inquilino IS NULL OR OLD.organization_id = inquilino THEN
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

  IF NOT (OLD.expires_at > now()) THEN
    RAISE EXCEPTION
      'Esa invitación venció: ya no se puede responder.'
      USING ERRCODE = 'check_violation',
            CONSTRAINT = 'collaboration_invitation_no_se_responde_vencida',
            TABLE = 'collaboration_invitation';
  END IF;

  -- La respuesta lleva la hora de ESTA transacción, no la que diga la sentencia.
  IF NEW.responded_at IS DISTINCT FROM now() THEN
    RAISE EXCEPTION
      'La respuesta a una invitación lleva la hora en que se da.'
      USING ERRCODE = 'check_violation',
            CONSTRAINT = 'collaboration_invitation_respuesta_con_su_hora',
            TABLE = 'collaboration_invitation';
  END IF;

  -- Lo demás es de quien invitó. Se compara columna a columna todo lo que una
  -- respuesta NO toca; lo que no está en la lista es lo que sí toca (`status`,
  -- `responded_at`, `response_note`). Las columnas selladas las guarda el otro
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

COMMENT ON FUNCTION collaboration_invitation_la_invitada_solo_responde() IS
  'Disparador de collaboration_invitation (0089). PARA TODA ESCRITURA, la haga quien la haga (C-2 de '
  '#343): una invitación sólo queda aceptada o rechazada si estaba enviada, y a una respuesta ya '
  'dada no se le cambia el estado por la otra respuesta, ni la hora, ni la nota. ADEMÁS (DECISIÓN '
  'INTERINA E), cuando quien escribe no es la organización que invita, sólo puede ser la invitada, '
  'y sólo pasa una invitación enviada y en plazo a aceptada o rechazada, con la hora de la '
  'transacción, sobre un desafío publicado, y sin tocar ninguna otra columna.';

-- Por orden alfabético corre ANTES que el del sello: los dos miran la fila
-- vieja y ninguno depende del otro.
CREATE TRIGGER collaboration_invitation_la_invitada_solo_responde
  BEFORE UPDATE ON collaboration_invitation
  FOR EACH ROW
  EXECUTE FUNCTION collaboration_invitation_la_invitada_solo_responde();

-- ---------------------------------------------------------------------------
-- 6. `collaboration_invitation`: la invitada LEE la suya y la RESPONDE.
-- ---------------------------------------------------------------------------

-- LECTURA. Sólo la vigente… con una excepción de un instante, la misma de la
-- 0081: PostgreSQL exige que la fila NUEVA de un UPDATE con RETURNING también
-- pase la política de lectura, y una invitación recién rechazada ya no está
-- vigente. La segunda rama sólo se cumple dentro de la transacción que la
-- rechazó (`= now()`); al confirmar, la invitada deja de leerla.
DROP POLICY IF EXISTS collaboration_invitation_la_lee_la_invitada ON collaboration_invitation;
CREATE POLICY collaboration_invitation_la_lee_la_invitada ON collaboration_invitation
  FOR SELECT
  USING (
    invited_organization_id = (SELECT vt_organizacion_invitada())
    AND (vt_invitacion_vigente(status, expires_at)
         OR (status = 'rechazada' AND responded_at = now()))
  );

-- ESCRITURA. Sólo sobre una invitación enviada y en plazo, y sólo hacia las dos
-- respuestas. Sin INSERT ni DELETE para la invitada.
DROP POLICY IF EXISTS collaboration_invitation_la_responde_la_invitada ON collaboration_invitation;
CREATE POLICY collaboration_invitation_la_responde_la_invitada ON collaboration_invitation
  FOR UPDATE
  USING (
    invited_organization_id = (SELECT vt_organizacion_invitada())
    AND status = 'enviada'
    AND expires_at > now()
  )
  WITH CHECK (
    invited_organization_id = (SELECT vt_organizacion_invitada())
    AND status IN ('aceptada', 'rechazada')
    AND responded_at = now()
  );

-- ---------------------------------------------------------------------------
-- 7. `challenge`: sólo lectura, sólo publicado, sólo con invitación vigente.
--
-- `sent_to_matching_at` es el sello del acto con que la dueña lo abrió a que se
-- le buscaran capacidades (0036); `published` sólo se alcanza por ahí y sólo se
-- sale de él cerrando. No hay política de INSERT, UPDATE ni DELETE nueva.
--
-- TRES CONDICIONES DE ESTA MIGRACIÓN SON REDUNDANTES, y se dice porque la suite
-- `db/tests/m04-la-invitada-lee-y-responde.sql` no puede acreditarlas por
-- separado (medido el 08-10-2026 y otra vez el 13-10-2026: quitar cada una
-- deja la suite sin ninguna FALLA):
--   · `sent_to_matching_at IS NOT NULL`, aquí: el CHECK `challenge_matching_sellado`
--     (0036) ya impide una fila publicada sin sello. Se conserva por si ese
--     CHECK se retira un día.
--   · `organization_id <> invited_organization_id`, en
--     `vt_desafios_con_invitacion_vigente()`. ES REDUNDANTE SÓLO DESDE EL
--     13-10-2026, y por la clave compuesta de C-4: el desafío de una invitación
--     es de quien invita, así que una invitación que una organización se hace
--     a sí misma sólo nombra un desafío propio, que ya lee por la política del
--     inquilino. Mientras la clave fue llana NO lo era, aunque esta cabecera lo
--     dijera: con un candidato colgado del desafío de otra, a una organización
--     le bastaba invitarse a sí misma para leerlo, y esta condición era lo
--     único que lo impedía (medido: quitarla ponía `INV-19f` en rojo). Se
--     conserva como segunda barrera de esa lectura.
--   · el estado final y la hora en el WITH CHECK de la respuesta: los comprueba
--     además el disparador, que es el que la suite acredita.
-- Las demás condiciones tienen cada una su mutación en rojo.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS challenge_lo_lee_la_organizacion_invitada ON challenge;
CREATE POLICY challenge_lo_lee_la_organizacion_invitada ON challenge
  FOR SELECT
  USING (
    status = 'published'
    AND sent_to_matching_at IS NOT NULL
    AND id = ANY ((SELECT vt_desafios_con_invitacion_vigente())::uuid[])
  );

COMMENT ON TABLE collaboration_invitation IS
  'Invitación de colaboración (VT-M04-RF-006/007). RLS forzada: es de la organización que invita '
  '(0014). Desde la 0089, y sólo si el API declara vt.alcance = invitacion, la organización invitada '
  '(invited_organization_id, sellada por el motor) LEE la suya mientras está vigente y la RESPONDE '
  'mientras está enviada y en plazo (DECISIÓN INTERINA I-10, #343); el disparador '
  'collaboration_invitation_la_invitada_solo_responde impide que toque nada más, y que nadie —tampoco '
  'la organización que invita— reescriba una respuesta ya dada. El desafío de una invitación es '
  'siempre de la organización que invita (clave compuesta contra challenge).';

COMMENT ON TABLE challenge IS
  'Desafío (VT-ES-0018). RLS forzada: es de su organización (0003). Desde la 0081, y sólo si el '
  'API declara vt.alcance = admisibilidad, la organización que revisa (INTERINA: kind = operador, '
  'misma región si ambas la declaran) LEE los que tienen un envío vigente (INTERINA 0082: '
  'submitted_at no nulo; un borrador cerrado sin enviar no se comparte) y DECIDE sobre los '
  'enviados; el disparador challenge_quien_revisa_solo_decide impide que toque el contenido o la '
  'dueña, y challenge_sella_el_envio que nadie escriba el sello a mano. Desde la 0089, y sólo si el '
  'API declara vt.alcance = invitacion, lo LEE además la organización con una invitación vigente, '
  'mientras está publicado (INTERINA I-10, #343); no lo escribe.';

-- ---------------------------------------------------------------------------
-- 8. Postcondición. Aborta —y deshace todo— si el mecanismo no quedó como se
--    describe arriba. Lee el catálogo y llama a las funciones; los datos ya se
--    contaron dentro de la ventana.
-- ---------------------------------------------------------------------------
DO $postcondicion$
DECLARE
  t record;
  n int;
BEGIN
  -- Las cuatro tablas de la ventana vuelven a estar forzadas.
  FOR t IN
    SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
      FROM pg_class c
     WHERE c.oid IN ('public.collaboration_invitation'::regclass, 'public.match_candidate'::regclass,
                     'public.capability'::regclass, 'public.challenge'::regclass)
  LOOP
    IF NOT (t.relrowsecurity AND t.relforcerowsecurity) THEN
      RAISE EXCEPTION '0089: % no tiene ENABLE y FORCE ROW LEVEL SECURITY', t.relname;
    END IF;
  END LOOP;

  -- El sello: tres columnas obligatorias con su clave.
  SELECT count(*) INTO n
    FROM pg_attribute a
   WHERE a.attrelid = 'public.collaboration_invitation'::regclass
     AND a.attname IN ('invited_organization_id', 'challenge_id', 'capability_id')
     AND a.attnotnull AND NOT a.attisdropped;
  IF n <> 3 THEN
    RAISE EXCEPTION '0089: collaboration_invitation debería tener tres columnas de sello NOT NULL; tiene %', n;
  END IF;
  SELECT count(*) INTO n
    FROM pg_constraint k
   WHERE k.conrelid = 'public.collaboration_invitation'::regclass
     AND k.contype = 'f'
     AND k.conname IN ('collaboration_invitation_invitada_fkey', 'collaboration_invitation_desafio_fkey',
                       'collaboration_invitation_capacidad_fkey');
  IF n <> 3 THEN
    RAISE EXCEPTION '0089: faltan claves foráneas del sello en collaboration_invitation; hay %', n;
  END IF;
  -- C-4. La del desafío es COMPUESTA, con la organización, en los dos lados y
  -- en ese orden. Con la clave llana una invitación podía nombrar el desafío de
  -- otra organización, y la política de más abajo se lo abría a la invitada.
  SELECT count(*) INTO n
    FROM pg_constraint k
   WHERE k.conrelid = 'public.collaboration_invitation'::regclass
     AND k.conname = 'collaboration_invitation_desafio_fkey'
     AND k.contype = 'f'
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
    RAISE EXCEPTION '0089: collaboration_invitation_desafio_fkey debería ser (challenge_id, organization_id) contra challenge (id, organization_id): el desafío de una invitación es de quien invita';
  END IF;

  -- La regla de vigencia, caso por caso.
  IF vt_invitacion_vigente('aceptada',  now() - interval '1 year') IS NOT TRUE
  OR vt_invitacion_vigente('enviada',   now() + interval '1 hour') IS NOT TRUE
  OR vt_invitacion_vigente('enviada',   now())                     IS NOT FALSE
  OR vt_invitacion_vigente('enviada',   now() - interval '1 hour') IS NOT FALSE
  OR vt_invitacion_vigente('rechazada', now() + interval '1 hour') IS NOT FALSE
  OR vt_invitacion_vigente('expirada',  now() + interval '1 hour') IS NOT FALSE
  OR vt_invitacion_vigente(NULL,        now() + interval '1 hour') IS NOT FALSE
  OR vt_invitacion_vigente('enviada',   NULL)                      IS NOT FALSE THEN
    RAISE EXCEPTION '0089: vt_invitacion_vigente no devuelve la tabla de la decisión interina A';
  END IF;

  -- Sin alcance declarado nadie es invitada. Esta transacción no lo declara.
  IF vt_organizacion_invitada() IS NOT NULL
  OR vt_desafios_con_invitacion_vigente() <> '{}'::uuid[] THEN
    RAISE EXCEPTION '0089: sin vt.alcance = invitacion las funciones de alcance no devuelven vacío';
  END IF;

  -- `collaboration_invitation`: la del inquilino (0014) más las dos de la
  -- invitada, las tres permisivas, y la invitada sin INSERT ni DELETE.
  SELECT count(*) INTO n
    FROM pg_policy p
   WHERE p.polrelid = 'public.collaboration_invitation'::regclass
     AND p.polpermissive
     AND (   (p.polname = 'collaboration_invitation_tenant_isolation'        AND p.polcmd = '*')
          OR (p.polname = 'collaboration_invitation_la_lee_la_invitada'      AND p.polcmd = 'r')
          OR (p.polname = 'collaboration_invitation_la_responde_la_invitada' AND p.polcmd = 'w'));
  IF n <> 3 THEN
    RAISE EXCEPTION '0089: collaboration_invitation debería tener sus tres políticas con su comando; coinciden %', n;
  END IF;
  SELECT count(*) INTO n
    FROM pg_policy p
   WHERE p.polrelid = 'public.collaboration_invitation'::regclass
     AND p.polname LIKE 'collaboration\_invitation\_la\_%\_la\_invitada'
     AND p.polcmd NOT IN ('r', 'w');
  IF n <> 0 THEN
    RAISE EXCEPTION '0089: la organización invitada tiene % política(s) que no son de lectura ni de respuesta', n;
  END IF;

  -- `challenge`: la política de la invitada es de LECTURA y nada más.
  SELECT count(*) INTO n
    FROM pg_policy p
   WHERE p.polrelid = 'public.challenge'::regclass
     AND p.polname = 'challenge_lo_lee_la_organizacion_invitada'
     AND p.polcmd = 'r'
     AND p.polpermissive
     AND p.polwithcheck IS NULL;
  IF n <> 1 THEN
    RAISE EXCEPTION '0089: challenge_lo_lee_la_organizacion_invitada no quedó como una política FOR SELECT';
  END IF;

  -- Los dos disparadores: por fila, ANTES, encendidos y con su función.
  --   tgtype: 1 = por fila · 2 = BEFORE · 4 = INSERT · 16 = UPDATE.
  SELECT count(*) INTO n
    FROM pg_trigger g
    JOIN pg_proc p ON p.oid = g.tgfoid
   WHERE g.tgrelid = 'public.collaboration_invitation'::regclass
     AND NOT g.tgisinternal
     AND g.tgenabled = 'O'
     AND g.tgattr::text = ''
     AND (g.tgtype & 1) = 1 AND (g.tgtype & 2) = 2 AND (g.tgtype & 16) = 16
     AND (   (g.tgname = 'collaboration_invitation_sella_a_quien_se_invita'
              AND p.proname = 'collaboration_invitation_sella_a_quien_se_invita'
              AND (g.tgtype & 4) = 4)
          OR (g.tgname = 'collaboration_invitation_la_invitada_solo_responde'
              AND p.proname = 'collaboration_invitation_la_invitada_solo_responde'
              AND (g.tgtype & 4) = 0));
  IF n <> 2 THEN
    RAISE EXCEPTION '0089: los dos disparadores de collaboration_invitation no quedaron instalados y encendidos; hay %', n;
  END IF;

  -- Las funciones son de invocador y con la ruta de búsqueda fijada.
  SELECT count(*) INTO n
    FROM pg_proc p
   WHERE p.pronamespace = 'public'::regnamespace
     AND p.proname IN ('vt_invitacion_vigente', 'vt_organizacion_invitada',
                       'vt_desafios_con_invitacion_vigente',
                       'collaboration_invitation_sella_a_quien_se_invita',
                       'collaboration_invitation_la_invitada_solo_responde')
     AND NOT p.prosecdef
     AND p.proconfig @> ARRAY['search_path=pg_catalog, public, pg_temp'];
  IF n <> 5 THEN
    RAISE EXCEPTION '0089: las cinco funciones deberían ser de invocador y con search_path fijo; lo cumplen %', n;
  END IF;

  -- Corren con el rol de quien consulta: ese rol tiene que poder ejecutarlas y
  -- leer lo que los disparadores consultan. Se comprueba el privilegio, no la
  -- ausencia de error (LEARN-061).
  IF NOT (has_function_privilege('vt_app_runtime', 'public.vt_invitacion_vigente(text, timestamptz)', 'EXECUTE')
      AND has_function_privilege('vt_app_runtime', 'public.vt_organizacion_invitada()', 'EXECUTE')
      AND has_function_privilege('vt_app_runtime', 'public.vt_desafios_con_invitacion_vigente()', 'EXECUTE')) THEN
    RAISE EXCEPTION '0089: vt_app_runtime no puede ejecutar las funciones de alcance de la invitación';
  END IF;
  IF NOT (has_table_privilege('vt_app_runtime', 'public.match_candidate', 'SELECT')
      AND has_table_privilege('vt_app_runtime', 'public.capability', 'SELECT')
      AND has_table_privilege('vt_app_runtime', 'public.challenge', 'SELECT')
      AND has_table_privilege('vt_app_runtime', 'public.collaboration_invitation', 'SELECT')
      AND has_table_privilege('vt_app_runtime', 'public.collaboration_invitation', 'UPDATE')) THEN
    RAISE EXCEPTION '0089: vt_app_runtime no puede leer match_candidate, capability o challenge, o no puede leer y responder collaboration_invitation';
  END IF;
END
$postcondicion$;

COMMIT;
