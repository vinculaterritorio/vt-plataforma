-- =============================================================================
-- 0095 — la Secretaría Técnica GESTIONA el matching de los desafíos publicados
--        de su región (#351; decisión del dueño del 13-10-2026, L-214).
--        Acceso ADITIVO: aquí no se le quita nada a nadie.
--
-- QUÉ HABÍA. Medido el 14-10-2026 sobre una base construida desde las 83
-- migraciones (hasta la 0094), como `vt_app_runtime`, y otra vez sobre `main`
-- con la 0096 y la 0098 (#357):
--   · `match_candidate` tiene UNA política, la de la organización que busca
--     (`match_candidate_tenant_isolation`, 0014:179).
--   · `collaboration_invitation` tiene TRES: la de la organización que invita
--     (0014:183) y las dos de la invitada (0089:1071 y :1082). La 0094, la 0096
--     y la 0098 sólo reescribieron la función de su disparador; no añadieron
--     políticas.
--   · `challenge` tiene cuatro: la del inquilino (0003), las dos de quien revisa
--     la admisibilidad (0081, 0082) y la de la invitada (0089).
-- La organización `operador` (la Secretaría Técnica) LEE un desafío publicado
-- de una empresa sólo bajo `vt.alcance = 'admisibilidad'` (0082 lo cuenta entre
-- lo que tiene un envío vigente), y no ve NI UN candidato ni una invitación: con
-- el alcance de admisibilidad, 0 y 0 (INV-04b de la suite de la 0089). Por las
-- rutas, `GET /challenges/<id>/candidates` le responde 404.
--
-- LA DECISIÓN DEL DUEÑO (13-10-2026, L-214;
-- `gobernanza/propuestas/PROPUESTA_QUIEN_GESTIONA_EL_MATCHING.md`):
--   · ¿Quién inicia y gestiona el matching de un desafío ya admisible y enviado
--     a matching por su empresa? «A · Secretaría Técnica».
--   · Si el operador es también oferente: «Sin regla por ahora».
--   · Qué ve la empresa: «Lista corta e invitaciones». Eso es #353 (el corte),
--     NO esta migración.
--   · La empresa conserva el acto de abrir su desafío (`send-to-matching`,
--     VT-M03-RF-008, P0): esta migración no le da al operador ninguna escritura
--     sobre `challenge`.
--
-- Requisitos: VT-M04-RF-001 a RF-007 (matching, lista corta, invitaciones),
-- VT-M04-RF-004 (P0, ninguna recomendación llega sola a invitación),
-- VT-M03-RF-008 (P0, confidencialidad), VT-SEC-TEN-001/004 (aislamiento),
-- VT-SEC-AUD-001 (bitácora: la escribe el API, ver más abajo).
--
-- ─── QUÉ SE HACE ────────────────────────────────────────────────────────────
-- Con el patrón de la 0081 (la admisibilidad la revisa el operador): un ALCANCE
-- DECLARADO por el API, `vt.alcance = 'matching'`, y una función que dice a qué
-- organizaciones alcanza, `vt_organizaciones_cuyo_matching_gestiona()`. Con él,
-- y sólo con él, la organización que gestiona:
--   · LEE el desafío PUBLICADO de esas organizaciones (y su clasificación, que
--     es con lo que el API puntúa las capacidades compatibles);
--   · LEE, PROPONE y DECIDE (lista corta, descarte) sobre sus candidatos;
--   · LEE e INVITA sobre ellos.
-- Las filas que escribe conservan `organization_id` = la DUEÑA del desafío: lo
-- exige la clave compuesta `collaboration_invitation_desafio_fkey`
-- `(challenge_id, organization_id) → challenge (id, organization_id)` de la
-- 0089, y es lo que mantiene a la empresa leyendo todo lo de su desafío por su
-- política de siempre.
--
-- «PUBLICADO» quiere decir `status = 'published'`. Un borrador, uno en
-- revisión, uno admisible que su empresa todavía no abrió y uno cerrado NO se
-- alcanzan por esta vía. Lo cerrado es la misma lectura que la decisión B de la
-- 0089 hace para la invitada: cerrar es el acto con que la dueña da por
-- terminada la búsqueda.
--
-- ─── LA FUNCIÓN DE ALCANCE (forma de la 0081, alcance propio) ───────────────
-- Vacía salvo que el API declare `vt.alcance = 'matching'` y el inquilino sea
-- `organization.kind = 'operador'`; la MISMA REGIÓN, DECLARADA por las dos
-- (`vt_misma_region_declarada()`, 0093: decisión del dueño D-13.4, «región no
-- declarada… acceso cerrado por defecto»); nunca el propio inquilino. Sin
-- alcance declarado: cero filas ajenas (fallo seguro).
--
-- POR QUÉ NO LA REGLA DE LA 0081 (CONTRA del 14-10-2026, H1). La primera
-- versión de esta migración copiaba la de la 0081 —«si alguna no declara
-- región, se permite»—. Medido por el CONTRA: un operador de región 'Biobío'
-- alcanzaba el desafío publicado de una organización SIN región (SQL: 1 fila e
-- INSERT aceptado; HTTP: 200). D-13.4 dice lo contrario, y la 0093 ya lo había
-- aplicado a la universidad. Aquí se aplica desde el principio: un operador sin
-- región no gestiona nada, y nadie gestiona a una organización sin región.
-- (La 0081 sigue como está: no es de esta migración.)
--
-- No se reutiliza `admisibilidad`: ese valor lo declaran siete operaciones del
-- API (listados, bandeja, ficha), y abrirles además los candidatos y las
-- invitaciones habría cambiado el alcance de rutas que nadie revisó para esto
-- —es la razón por la que la 0089 tampoco lo reutilizó—. El GUC lleva un solo
-- valor: una transacción gestiona el matching, revisa la admisibilidad o lee
-- como invitada, no dos cosas a la vez. Las suites lo comprueban en los dos
-- sentidos (MAT-01 y MAT-13).
--
-- ─── LO QUE NO SE ABRE, Y POR QUÉ (medido antes de abrir) ───────────────────
--   · `need` y `file_asset`: la pantalla del desafío la lee el operador por la
--     ficha (`GET /challenges/<id>`), que declara el alcance de ADMISIBILIDAD, y
--     ésa ya le abre la necesidad de origen y sus documentos de un desafío
--     publicado (0081, 0082: publicado tiene envío vigente). Las rutas de
--     matching no los leen: `buscarCompatibles` hacía un LEFT JOIN a `need`
--     cuyo resultado (`need_territory`) no salía por ninguna respuesta, y desde
--     #351 lee del desafío sólo el título.
--   · La bitácora ajena: ni lectura ni escritura. Los eventos de lo que hace el
--     operador van a SU bitácora (organización que actuó + persona), con el
--     desafío como sujeto. Ver «SUPUESTOS» abajo.
--   · ESCRITURA sobre `collaboration_invitation`: sólo INSERT. Ni anotar una
--     respuesta ni caducar. Responder es de la INVITADA y de nadie más
--     (interina I-19, #357, que la 0098 exige también en la base): el operador
--     no responde por nadie, y no hay política de UPDATE que lo deje intentarlo.
--     Lo que pide el criterio de #351 —proponer, lista corta, descartar,
--     invitar— no lo necesita. La materialización del vencimiento es cosmética:
--     la vigencia se calcula con el reloj (0014, 0089).
--   · Escritura sobre `challenge`: ninguna. Abrir el desafío a matching sigue
--     siendo de la empresa (RF-008, P0).
--   · DELETE: ninguno. `vt_app_runtime` no lo tiene sobre estas tablas (0014).
--
-- ─── H1 DEL CONCILIO DEL 14-10-2026: LO QUE ENVÍA EL OPERADOR ───────────────
-- La invitación que envía el operador queda con `organization_id` = la EMPRESA
-- (lo exige la clave compuesta de la 0089). Con eso la empresa era, para la
-- base, «quien invita», y hasta la 0096 quien invita podía anotar la respuesta
-- de la invitada: la empresa habría registrado la respuesta de una invitación
-- que no envió. La 0098 lo cierra para TODA invitación a otra organización: el
-- lado `quien_invita` sólo vale en una invitación que la organización se hizo
-- a sí misma. Esta migración no reescribe esa regla: se apoya en ella. Lo mide
-- MAT-19 de `db/tests/m04-la-secretaria-tecnica-gestiona-el-matching.sql`: la
-- empresa no responde lo que el operador envió en su nombre, el operador
-- tampoco, y la invitada sí.
--
-- ─── EL ORDEN: ESTA MIGRACIÓN CONMUTA CON LA 0096 Y LA 0098 ─────────────────
-- El número 0095 es anterior a la 0096 y la 0098, que entraron antes en `main`
-- (#357). Una base desde cero las aplica por nombre (0095, 0096, 0098); en
-- producción, donde ésta entra RETENIDA (`RETENIDAS.txt`), llega DESPUÉS de las
-- dos. `migrar.mjs` admite el hueco (aplica lo que falta, por nombre). Para que
-- las dos historias den el mismo esquema, esta migración sólo crea y comenta
-- objetos SUYOS —cinco funciones (dos de disparador), dos disparadores y siete
-- políticas— y no reescribe nada compartido: ni una función anterior, ni el
-- comentario de una tabla. Medido el 14-10-2026 con `pg_dump --schema-only` de las dos
-- historias: la primera versión de esta migración comentaba la tabla
-- `collaboration_invitation`, y en el orden de producción su texto pisaba el de
-- la 0098 con el límite que la 0098 retiró («la dueña… la responde otra vez»).
-- Era la única diferencia. Lo que hace aquí cada objeto va en su COMMENT ON
-- POLICY / FUNCTION; los comentarios de las cuatro tablas son los que dejaron
-- las migraciones anteriores.
--
-- ─── RF-004 (P0) NO SE TOCA ─────────────────────────────────────────────────
-- La clave compuesta `collaboration_invitation_candidato_en_shortlist` (0014)
-- vale para quien sea que inserte: el operador no invita a un candidato que no
-- está en lista corta. Además, para lo que escribe el operador:
--   · un candidato que propone NACE `propuesto` (no puede nacer en lista corta);
--   · el sello de la lista corta es la persona de la SESIÓN
--     (`shortlisted_by = vt_current_identity()`), y la de la propuesta y la
--     invitación también (`created_by`, `sent_by`). Es la regla de la 0081 —la
--     decisión queda a nombre de quien la toma— aplicada al matching;
--   · y la HORA la pone la base (H3 del CONTRA, 14-10-2026): ver abajo.
-- `db/tests/rf004-no-hay-invitacion-sin-persona.sql` sigue sin cambios.
--
-- ─── EL DISPARADOR: EL OPERADOR DECIDE, NO REESCRIBE ────────────────────────
-- Una política no ve la fila vieja. Lo que el operador NO puede mover al
-- actualizar un candidato ajeno lo impone
-- `match_candidate_quien_gestiona_solo_decide`, como
-- `challenge_quien_revisa_solo_decide` en la 0081:
--   · el contenido es de quien lo propuso: capacidad, desafío, organización,
--     origen, fundamento, puntaje, autor y fecha;
--   · sólo tres transiciones: propuesto → en_shortlist, propuesto → descartado,
--     en_shortlist → descartado. Rehabilitar un descarte es proponer de nuevo
--     (lo dice el servicio desde la 0014).
-- La empresa dueña sigue bajo las reglas de siempre: el disparador no mira lo
-- que escribe el inquilino dueño de la fila (punto 5 de #351).
--
-- ─── LO QUE SE ENVÍA A NOMBRE DE LA EMPRESA LO VE LA EMPRESA (H2) ───────────
-- Medido por el CONTRA el 14-10-2026: el operador proponía una capacidad SUYA
-- con `visibility = 'institucional'`. La fila quedaba con `organization_id` =
-- la empresa, y la empresa no la veía en su lista: `listarCandidatos` cruza
-- `capability` con la RLS de la empresa, y una institucional ajena no pasa.
-- Regla del concilio: en el camino de quien gestiona, la base RECHAZA proponer
-- —o invitar por— una capacidad que la organización dueña del desafío no puede
-- leer. Qué puede leer es lo que ya dicen las dos políticas de `capability`
-- (0013): la PROPIA (`capability_propia`) y la COMPARTIDA con el ecosistema
-- (`capability_ecosistema_lectura`). No hay una visibilidad nueva: se repite esa
-- regla, por escrito, en `vt_capacidad_la_lee(capacidad, organizacion)`.
-- Lo que NO se prohíbe: que el operador proponga una capacidad PROPIA que la
-- empresa sí lee (compartida con el ecosistema). Eso es la regla de conflicto
-- operador-oferente, que el dueño dejó «sin regla por ahora» (S3).
--   · al proponer:  23514 `match_candidate_capacidad_que_la_duena_no_lee`
--   · al invitar:   23514 `collaboration_invitation_capacidad_que_la_duena_no_lee`
--     (una capacidad compartida al proponerla y retirada después).
--
-- ─── LA HORA LA PONE LA BASE (H3) ───────────────────────────────────────────
-- Medido por el CONTRA el 14-10-2026: el operador ponía en lista corta con
-- `shortlisted_at = '2001-01-01'` y `updated_at = '1999-01-01'`, e invitaba con
-- `sent_at = '2001-01-01', expires_at = '2001-01-02'`: la invitación NACÍA
-- vencida. Como `reviewed_at` en la 0081 y `responded_at` en la 0089/0094, en
-- el camino de quien gestiona cada hora es la de SU transacción (`now()`):
--   · proponer:     `created_at` y `updated_at`        → `match_candidate_con_su_hora`
--   · lista corta:  `shortlisted_at` y `updated_at`     → `match_candidate_con_su_hora`
--   · descartar:    `updated_at`                        → `match_candidate_con_su_hora`
--   · invitar:      `sent_at = now()` y `expires_at > now()`
--                                                       → `collaboration_invitation_envio_con_su_hora`
-- El API escribe ya `now()` en la misma sentencia (o lo deja al DEFAULT): por
-- sus rutas no se alcanza, y si un camino futuro pasara una hora como
-- parámetro, sale traducido (409 con qué hacer), no como 500.
--
-- ─── POR QUÉ `STABLE`, CON LA 0003, LA 0049 Y LA 0081 A LA VISTA ────────────
-- Lo mismo que en la 0081 y la 0089: las funciones leen GUC que el API fija
-- ANTES de la sentencia y una tabla bajo la instantánea de la sentencia; no se
-- pliegan al planificar. Leen `current_setting` directamente y no llaman a
-- `vt_current_org()`, que es VOLATILE (0049). En las políticas la función de
-- organizaciones va envuelta en `(SELECT f())`: una evaluación por sentencia.
--
-- ─── SIN RECURSIÓN ENTRE POLÍTICAS ──────────────────────────────────────────
-- `vt_desafio_en_matching_gestionado()` lee `challenge`, cuya política de la
-- invitada (0089) lee `collaboration_invitation`, que desde aquí tiene una
-- política que llama a esa función. El ciclo NO se recorre porque cada función
-- mira primero su alcance y sale sin leer ninguna tabla si no es el suyo: con
-- `matching`, `vt_desafios_con_invitacion_vigente()` devuelve `'{}'` sin leer
-- `collaboration_invitation`; con `invitacion`, la función de aquí devuelve
-- `false` sin leer `challenge`. Lo prueba la suite (MAT-01 y MAT-13 leen con
-- los dos alcances) y la prueba HTTP de la 0089 sigue en verde.
--
-- ─── LO QUE LA SUITE NO PUEDE ACREDITAR POR SEPARADO (medido el 14-10-2026) ─
-- `db/tests/m04-la-secretaria-tecnica-gestiona-el-matching.sql` pone en rojo
-- cada condición de esta migración con su mutación, MENOS una: quitar
-- `status = 'published'` de `vt_desafio_en_matching_gestionado()` deja la
-- suite en verde. Es redundante, y se dice: la función lee `challenge` con el
-- rol de quien consulta, y con el alcance de matching la única política de
-- `challenge` que deja ver un desafío ajeno es la de abajo, que ya exige
-- `published`. Se conserva para que la función diga por sí sola qué autoriza
-- (la regla de la 0081) y por si un día otra política abre más.
-- Y una que no acreditaba y ahora sí (rescate de #351, 14-10-2026): quitar
-- `kind = 'operador'` de `vt_organizaciones_cuyo_matching_gestiona()` dejaba la
-- suite en verde, porque la universidad y la empresa ajena con que se probaba
-- no declaraban región y la regla territorial las dejaba fuera igual. MAT-21 lo
-- mide con una universidad, una empresa y un organismo del Estado de la MISMA
-- región: con la mutación, 13 FALLA.
--
-- ─── SUPUESTOS, ACEPTADOS POR EL CONCILIO DEL 14-10-2026 (S1, S2) ──────────
--   S1. La bitácora de lo que hace el operador vive en la del OPERADOR, no en la
--       de la empresa. Así no se abre ninguna escritura entre organizaciones en
--       `audit_event` (la 0081 sí la abrió, para tres eventos de admisibilidad).
--       Consecuencia: el historial del desafío que lee la empresa no muestra
--       esos actos. Si el dueño quiere que sí, es una política de INSERT como la
--       `audit_event_decision_de_admisibilidad` de la 0081.
--   S2. A qué organizaciones alcanza: a TODAS las de su región salvo la propia,
--       como la 0081 (no sólo `kind = 'empresa'`): un desafío lo puede presentar
--       también una universidad.
--   S3. «Sin regla por ahora» si el operador es también oferente: el operador
--       puede proponer e invitar una capacidad PROPIA que la empresa lee
--       (compartida). Riesgo anotado, no resuelto aquí. La que la empresa NO lee
--       se rechaza (H2, arriba): eso no es la regla de conflicto, es que lo que
--       se escribe a nombre de la empresa lo vea la empresa.
--   (S4 dejó de ser supuesto: la región la decide D-13.4. Ver arriba.)
--
-- ─── DEUDA ANOTADA, NO RESUELTA AQUÍ (H4 del CONTRA) ────────────────────────
-- Esta regla se apoya en `organization.kind` y `organization.region`, y
-- `vt_app_runtime` tiene UPDATE sobre `organization` (0050) sin RLS que lo
-- acote. Es deuda anterior a esta migración —la 0081, la 0088 y la 0093 se
-- apoyan en lo mismo— y el concilio la manda aparte.
--
-- ─── LO QUE NO SE HACE ──────────────────────────────────────────────────────
-- Ni SECURITY DEFINER, ni BYPASSRLS, ni `USING (true)`, ni un GRANT sobre una
-- tabla (LEARN-040). Las funciones son de INVOCADOR, con la ruta de búsqueda
-- fijada. Ninguna tabla nueva, ninguna columna, ningún dato: la huella RLS no
-- cambia y no se toca ninguna fila (LEARN-061: nada que validar a ciegas). No
-- se toca ninguna política ni función anterior, ni el comentario de ninguna
-- tabla: la de la empresa dueña (0014), las de la invitada (0089), las de quien
-- revisa (0081, 0082) y el disparador de la respuesta (0094, 0096, 0098)
-- quedan igual.
--
-- ─── CÓMO SE REVIERTE (como dueño de las tablas, en una transacción) ────────
--   DROP POLICY IF EXISTS challenge_lo_lee_quien_gestiona_el_matching ON challenge;
--   DROP POLICY IF EXISTS challenge_taxonomy_la_lee_quien_gestiona_el_matching ON challenge_taxonomy;
--   DROP POLICY IF EXISTS match_candidate_lo_lee_quien_gestiona_el_matching ON match_candidate;
--   DROP POLICY IF EXISTS match_candidate_lo_propone_quien_gestiona_el_matching ON match_candidate;
--   DROP POLICY IF EXISTS match_candidate_lo_decide_quien_gestiona_el_matching ON match_candidate;
--   DROP POLICY IF EXISTS collaboration_invitation_la_lee_quien_gestiona_el_matching ON collaboration_invitation;
--   DROP POLICY IF EXISTS collaboration_invitation_la_envia_quien_gestiona_el_matching ON collaboration_invitation;
--   DROP TRIGGER IF EXISTS match_candidate_quien_gestiona_solo_decide ON match_candidate;
--   DROP FUNCTION IF EXISTS match_candidate_quien_gestiona_solo_decide();
--   DROP TRIGGER IF EXISTS collaboration_invitation_su_envio_lo_revisa_la_base ON collaboration_invitation;
--   DROP FUNCTION IF EXISTS collaboration_invitation_su_envio_lo_revisa_la_base();
--   DROP FUNCTION IF EXISTS vt_capacidad_la_lee(uuid, uuid);
--   DROP FUNCTION IF EXISTS vt_desafio_en_matching_gestionado(uuid, uuid);
--   DROP FUNCTION IF EXISTS vt_organizaciones_cuyo_matching_gestiona();
-- No pierde datos: lo que el operador escribió es de la empresa y ella lo sigue
-- leyendo.
--
-- Idempotente: CREATE OR REPLACE, y DROP … IF EXISTS antes de cada alta.
-- =============================================================================

BEGIN;

-- CREATE POLICY y CREATE TRIGGER toman ACCESS EXCLUSIVE sobre cuatro tablas
-- (`challenge`, `challenge_taxonomy`, `match_candidate`,
-- `collaboration_invitation`). La espera es la de la 0091 —la mitad de
-- `deadlock_timeout`—: si alguien las tiene ocupadas, la migración aborta entera
-- antes que encolar a la aplicación detrás.
SET LOCAL lock_timeout = '500ms';

-- ---------------------------------------------------------------------------
-- 0. Quién migra. Si no es el dueño de las cuatro tablas (ni superusuario), se
--    dice de quién son antes de que un CREATE POLICY falle a medias.
-- ---------------------------------------------------------------------------
DO $propietario$
DECLARE
  t     text;
  dueno oid;
BEGIN
  FOREACH t IN ARRAY ARRAY['challenge', 'challenge_taxonomy', 'match_candidate', 'collaboration_invitation'] LOOP
    SELECT c.relowner INTO dueno FROM pg_class c WHERE c.oid = ('public.' || t)::regclass;
    IF NOT (pg_has_role(current_user, dueno, 'USAGE')
            OR (SELECT r.rolsuper FROM pg_roles r WHERE r.rolname = current_user)) THEN
      RAISE EXCEPTION '0095: la tabla % es de % y quien migra es %: esta migración la aplica el dueño de las tablas',
        t, pg_get_userbyid(dueno), current_user;
    END IF;
  END LOOP;
END
$propietario$;

-- ---------------------------------------------------------------------------
-- 1. La decisión del dueño, en un solo sitio: a qué organizaciones alcanza.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION vt_organizaciones_cuyo_matching_gestiona() RETURNS uuid[]
LANGUAGE sql
STABLE
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT CASE
    -- Sin alcance declarado no se consulta nada: es el camino de casi todas
    -- las transacciones, y tiene que costar lo que cuesta leer un GUC.
    WHEN current_setting('vt.alcance', true) IS DISTINCT FROM 'matching'
      THEN '{}'::uuid[]
    ELSE COALESCE((
      SELECT array_agg(duena.id)
        FROM public.organization gestora
        JOIN public.organization duena ON duena.id <> gestora.id
       WHERE gestora.id = NULLIF(current_setting('vt.organization_id', true), '')::uuid
         -- DECISIÓN DEL DUEÑO (L-214): gestiona el operador.
         AND gestora.kind = 'operador'
         -- DECISIÓN DEL DUEÑO D-13.4: la misma región, DECLARADA por las dos.
         -- Sin región, acceso cerrado (0093).
         AND public.vt_misma_region_declarada(gestora.region, duena.region)
    ), '{}'::uuid[])
  END
$$;

COMMENT ON FUNCTION vt_organizaciones_cuyo_matching_gestiona() IS
  'DECISIÓN DEL DUEÑO (13-10-2026, L-214, #351): organizaciones cuyo matching gestiona el inquilino. '
  'Vacío salvo que el API declare vt.alcance = matching Y el inquilino sea kind = operador; las dos '
  'tienen que DECLARAR la misma región (vt_misma_region_declarada, 0093; D-13.4: sin región, acceso '
  'cerrado). No incluye al propio inquilino.';

-- ¿Es ese desafío uno PUBLICADO de esa organización, y gestiona el inquilino
-- su matching? plpgsql y no SQL en línea, por lo medido en la 0075 y la 0081:
-- una subconsulta escrita en la política se replanifica en cada consulta. Sólo
-- se llama para filas que ya pasaron la condición de organización.
--
-- La condición de alcance va PRIMERO y sale sin leer ninguna tabla: es lo que
-- corta el ciclo `challenge` → `collaboration_invitation` → esta función →
-- `challenge` cuando la transacción declaró otro alcance (ver la cabecera).
CREATE OR REPLACE FUNCTION vt_desafio_en_matching_gestionado(p_challenge_id uuid, p_organization_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF current_setting('vt.alcance', true) IS DISTINCT FROM 'matching' THEN
    RETURN false;
  END IF;
  -- La condición entera, escrita aquí y no confiada a la RLS de `challenge`: la
  -- función dice por sí sola qué autoriza. La RLS la aplica además el motor.
  RETURN EXISTS (
    SELECT 1
      FROM public.challenge c
     WHERE c.id = p_challenge_id
       AND c.organization_id = p_organization_id
       AND c.status = 'published'
       AND c.sent_to_matching_at IS NOT NULL
       AND c.organization_id = ANY (public.vt_organizaciones_cuyo_matching_gestiona()));
END
$$;

COMMENT ON FUNCTION vt_desafio_en_matching_gestionado(uuid, uuid) IS
  '¿Es un desafío PUBLICADO de esa organización y gestiona el inquilino su matching (vt.alcance = '
  'matching)? Autoridad de lectura y escritura del operador sobre candidatos, invitaciones y '
  'clasificación de ese desafío (0095, #351). Comprueba también el par desafío-organización: un '
  'candidato cruzado (0014 lo admite por SQL) no lo alcanza.';

GRANT EXECUTE ON FUNCTION vt_organizaciones_cuyo_matching_gestiona()             TO vt_app_runtime;
GRANT EXECUTE ON FUNCTION vt_desafio_en_matching_gestionado(uuid, uuid)          TO vt_app_runtime;

-- H2. ¿Puede esa organización leer esa capacidad? La regla de las dos políticas
-- de `capability` (0013), escrita una vez: la propia, o la compartida con el
-- ecosistema. Lee `capability` con el rol de quien llama (el operador): una
-- capacidad que el operador no ve —la institucional de un tercero— da falso, y
-- entonces se rechaza igual (falla cerrado).
CREATE OR REPLACE FUNCTION vt_capacidad_la_lee(p_capability_id uuid, p_organization_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1
      FROM public.capability k
     WHERE k.id = p_capability_id
       AND (k.organization_id = p_organization_id        -- capability_propia (0013)
            OR k.visibility = 'ecosistema'));             -- capability_ecosistema_lectura (0013)
END
$$;

COMMENT ON FUNCTION vt_capacidad_la_lee(uuid, uuid) IS
  '¿Lee esa organización esa capacidad según las políticas de capability (0013): la propia o la '
  'compartida con el ecosistema? Lo que quien gestiona el matching escribe a nombre de la dueña de '
  'un desafío tiene que poder verlo la dueña (0095, H2 del CONTRA).';

GRANT EXECUTE ON FUNCTION vt_capacidad_la_lee(uuid, uuid)                        TO vt_app_runtime;

-- ---------------------------------------------------------------------------
-- 2. `challenge`: sólo LECTURA, sólo publicado.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS challenge_lo_lee_quien_gestiona_el_matching ON challenge;
CREATE POLICY challenge_lo_lee_quien_gestiona_el_matching ON challenge
  FOR SELECT
  USING (
    status = 'published'
    AND sent_to_matching_at IS NOT NULL
    AND organization_id = ANY ((SELECT vt_organizaciones_cuyo_matching_gestiona())::uuid[])
  );

-- ---------------------------------------------------------------------------
-- 3. `challenge_taxonomy`: sólo LECTURA. Es con lo que `buscarCompatibles`
--    puntúa (40 % del puntaje, match.service.ts): sin ella, al operador le
--    saldrían las mismas capacidades en otro orden que a la empresa.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS challenge_taxonomy_la_lee_quien_gestiona_el_matching ON challenge_taxonomy;
CREATE POLICY challenge_taxonomy_la_lee_quien_gestiona_el_matching ON challenge_taxonomy
  FOR SELECT
  USING (
    organization_id = ANY ((SELECT vt_organizaciones_cuyo_matching_gestiona())::uuid[])
    AND vt_desafio_en_matching_gestionado(challenge_id, organization_id)
  );

-- ---------------------------------------------------------------------------
-- 4. `match_candidate`: LEE, PROPONE y DECIDE.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS match_candidate_lo_lee_quien_gestiona_el_matching ON match_candidate;
CREATE POLICY match_candidate_lo_lee_quien_gestiona_el_matching ON match_candidate
  FOR SELECT
  USING (
    organization_id = ANY ((SELECT vt_organizaciones_cuyo_matching_gestiona())::uuid[])
    AND vt_desafio_en_matching_gestionado(challenge_id, organization_id)
  );

-- Nace `propuesto` y a nombre de la persona de la sesión. Ponerlo en lista
-- corta es otro acto (RF-004, RF-005).
DROP POLICY IF EXISTS match_candidate_lo_propone_quien_gestiona_el_matching ON match_candidate;
CREATE POLICY match_candidate_lo_propone_quien_gestiona_el_matching ON match_candidate
  FOR INSERT
  WITH CHECK (
    organization_id = ANY ((SELECT vt_organizaciones_cuyo_matching_gestiona())::uuid[])
    AND vt_desafio_en_matching_gestionado(challenge_id, organization_id)
    AND status = 'propuesto'
    AND created_by = vt_current_identity()
  );

-- Lista corta y descarte. El sello de la lista corta es la persona de la
-- sesión. Qué columnas NO se mueven lo impone el disparador de abajo.
DROP POLICY IF EXISTS match_candidate_lo_decide_quien_gestiona_el_matching ON match_candidate;
CREATE POLICY match_candidate_lo_decide_quien_gestiona_el_matching ON match_candidate
  FOR UPDATE
  USING (
    organization_id = ANY ((SELECT vt_organizaciones_cuyo_matching_gestiona())::uuid[])
    AND vt_desafio_en_matching_gestionado(challenge_id, organization_id)
  )
  WITH CHECK (
    organization_id = ANY ((SELECT vt_organizaciones_cuyo_matching_gestiona())::uuid[])
    AND vt_desafio_en_matching_gestionado(challenge_id, organization_id)
    AND (status <> 'en_shortlist' OR shortlisted_by = vt_current_identity())
  );

CREATE OR REPLACE FUNCTION match_candidate_quien_gestiona_solo_decide()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  inquilino uuid := NULLIF(current_setting('vt.organization_id', true), '')::uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- La dueña de la fila (o una tarea sin inquilino) propone como siempre.
    IF inquilino IS NULL OR NEW.organization_id = inquilino THEN
      RETURN NEW;
    END IF;
    -- Propone OTRA organización: la que gestiona el matching.
    -- H2: lo que propone a nombre de la dueña, la dueña tiene que poder verlo.
    IF NOT public.vt_capacidad_la_lee(NEW.capability_id, NEW.organization_id) THEN
      RAISE EXCEPTION
        'Esa capacidad no está compartida con la organización dueña del desafío: no la vería entre sus '
        'candidatos. Proponla cuando esté compartida con el ecosistema, o propón otra.'
        USING ERRCODE = 'check_violation',
              CONSTRAINT = 'match_candidate_capacidad_que_la_duena_no_lee',
              TABLE = 'match_candidate';
    END IF;
    -- H3: la hora la pone la base.
    IF NEW.created_at IS DISTINCT FROM now() OR NEW.updated_at IS DISTINCT FROM now() THEN
      RAISE EXCEPTION
        'La hora de una propuesta la fija el sistema al guardarla.'
        USING ERRCODE = 'check_violation',
              CONSTRAINT = 'match_candidate_con_su_hora',
              TABLE = 'match_candidate';
    END IF;
    RETURN NEW;
  END IF;

  -- UPDATE. La dueña de la fila (o una tarea de mantenimiento sin inquilino,
  -- que RLS ya deja en cero filas para el rol de la aplicación) sigue bajo las
  -- reglas de siempre.
  IF inquilino IS NULL OR OLD.organization_id = inquilino THEN
    RETURN NEW;
  END IF;

  -- De aquí en adelante escribe OTRA organización: la que gestiona el matching.
  -- El contenido es de quien propuso. Se compara columna a columna todo lo que
  -- decidir NO toca; lo que no está en la lista es lo que sí toca (estado,
  -- sello de lista corta, motivo de descarte y `updated_at`). `invitable` es
  -- generada.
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

  -- H3: la hora de la decisión es la de ESTA transacción.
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

COMMENT ON FUNCTION match_candidate_quien_gestiona_solo_decide() IS
  'Disparador de match_candidate (0095, #351). Cuando escribe una organización que no es la dueña '
  'del candidato —sólo puede ser la que gestiona el matching, con vt.alcance = matching—: al '
  'PROPONER, la capacidad tiene que poder leerla la dueña (vt_capacidad_la_lee) y las horas son '
  'now(); al DECIDIR, no cambia el contenido (capacidad, desafío, organización, origen, fundamento, '
  'puntaje, autor, fecha), sólo mueve propuesto → en_shortlist | descartado y en_shortlist → '
  'descartado, y updated_at (y shortlisted_at en la lista corta) son now(). A la dueña no la mira.';

DROP TRIGGER IF EXISTS match_candidate_quien_gestiona_solo_decide ON match_candidate;
CREATE TRIGGER match_candidate_quien_gestiona_solo_decide
  BEFORE INSERT OR UPDATE ON match_candidate
  FOR EACH ROW
  EXECUTE FUNCTION match_candidate_quien_gestiona_solo_decide();

-- ---------------------------------------------------------------------------
-- 5. `collaboration_invitation`: LEE e INVITA. Sin UPDATE (ver la cabecera).
--
-- El desafío de la invitación lo sella el disparador de la 0089 al insertar
-- —lo que mande la sentencia se ignora—, y RLS comprueba el WITH CHECK sobre la
-- fila YA sellada (los disparadores BEFORE corren antes). La clave compuesta
-- de la 0089 garantiza además que ese desafío es de `organization_id`.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS collaboration_invitation_la_lee_quien_gestiona_el_matching ON collaboration_invitation;
CREATE POLICY collaboration_invitation_la_lee_quien_gestiona_el_matching ON collaboration_invitation
  FOR SELECT
  USING (
    organization_id = ANY ((SELECT vt_organizaciones_cuyo_matching_gestiona())::uuid[])
    AND vt_desafio_en_matching_gestionado(challenge_id, organization_id)
  );

-- Nace `enviada`, sin respuesta y a nombre de la persona de la sesión.
DROP POLICY IF EXISTS collaboration_invitation_la_envia_quien_gestiona_el_matching ON collaboration_invitation;
CREATE POLICY collaboration_invitation_la_envia_quien_gestiona_el_matching ON collaboration_invitation
  FOR INSERT
  WITH CHECK (
    organization_id = ANY ((SELECT vt_organizaciones_cuyo_matching_gestiona())::uuid[])
    AND vt_desafio_en_matching_gestionado(challenge_id, organization_id)
    AND status = 'enviada'
    AND responded_at IS NULL
    AND sent_by = vt_current_identity()
  );

-- H2 y H3 al invitar. Corre DESPUÉS del sello de la 0089 (orden alfabético:
-- `…_su_envio…` > `…_sella…`), así que `capability_id` ya es el del candidato.
-- Sólo mira lo que escribe OTRA organización que la dueña de la invitación.
CREATE OR REPLACE FUNCTION collaboration_invitation_su_envio_lo_revisa_la_base()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  inquilino uuid := NULLIF(current_setting('vt.organization_id', true), '')::uuid;
BEGIN
  IF inquilino IS NULL OR NEW.organization_id = inquilino THEN
    RETURN NEW;
  END IF;
  IF NOT public.vt_capacidad_la_lee(NEW.capability_id, NEW.organization_id) THEN
    RAISE EXCEPTION
      'La capacidad de ese candidato ya no está compartida con la organización dueña del desafío: no '
      'se invita en su nombre por algo que ella no puede ver.'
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
END
$$;

COMMENT ON FUNCTION collaboration_invitation_su_envio_lo_revisa_la_base() IS
  'Disparador de collaboration_invitation (0095, #351). Cuando inserta una organización que no es la '
  'dueña de la invitación —la que gestiona el matching—: la capacidad tiene que poder leerla la dueña '
  '(vt_capacidad_la_lee), sent_at es now() y expires_at queda en el futuro.';

DROP TRIGGER IF EXISTS collaboration_invitation_su_envio_lo_revisa_la_base ON collaboration_invitation;
CREATE TRIGGER collaboration_invitation_su_envio_lo_revisa_la_base
  BEFORE INSERT ON collaboration_invitation
  FOR EACH ROW
  EXECUTE FUNCTION collaboration_invitation_su_envio_lo_revisa_la_base();

-- ---------------------------------------------------------------------------
-- 6. Qué hace cada política, en la política y no en la tabla. Los comentarios
--    de `challenge`, `challenge_taxonomy`, `match_candidate` y
--    `collaboration_invitation` son de las migraciones que los escribieron y
--    esta no los reescribe: con ella RETENIDA, en producción llega después de
--    la 0096 y la 0098, y un COMMENT ON TABLE aquí pisaría el suyo (ver «EL
--    ORDEN» en la cabecera).
-- ---------------------------------------------------------------------------
COMMENT ON POLICY challenge_lo_lee_quien_gestiona_el_matching ON challenge IS
  'DECISIÓN DEL DUEÑO (13-10-2026, L-214, #351; 0095). Sólo si el API declara vt.alcance = matching: '
  'la organización que gestiona el matching (kind = operador; D-13.4, misma región declarada por las '
  'dos) LEE el desafío PUBLICADO y enviado a matching de esa organización. No lo escribe: abrirlo a '
  'matching sigue siendo de su empresa (VT-M03-RF-008).';

COMMENT ON POLICY challenge_taxonomy_la_lee_quien_gestiona_el_matching ON challenge_taxonomy IS
  '0095 (#351). Sólo si el API declara vt.alcance = matching: quien gestiona el matching LEE la '
  'clasificación del desafío publicado cuyo matching gestiona, que es con lo que se puntúan las '
  'capacidades compatibles. No la escribe.';

COMMENT ON POLICY match_candidate_lo_lee_quien_gestiona_el_matching ON match_candidate IS
  '0095 (#351). Sólo si el API declara vt.alcance = matching: quien gestiona el matching (kind = '
  'operador, misma región declarada) LEE los candidatos del desafío publicado de esa organización. '
  'La fila conserva organization_id = la dueña del desafío.';

COMMENT ON POLICY match_candidate_lo_propone_quien_gestiona_el_matching ON match_candidate IS
  '0095 (#351). Sólo si el API declara vt.alcance = matching: quien gestiona el matching PROPONE un '
  'candidato en el desafío publicado, a nombre de la dueña del desafío (organization_id) y de la '
  'persona de la sesión (created_by). Nace propuesto: la lista corta es otro acto (VT-M04-RF-004). '
  'Una capacidad que la dueña no lee y una hora que no es la de la transacción las rechaza el '
  'disparador match_candidate_quien_gestiona_solo_decide.';

COMMENT ON POLICY match_candidate_lo_decide_quien_gestiona_el_matching ON match_candidate IS
  '0095 (#351). Sólo si el API declara vt.alcance = matching: quien gestiona el matching DECIDE '
  'sobre un candidato del desafío publicado (lista corta con el sello de la persona de la sesión, '
  'descarte). Qué columnas no mueve y qué transiciones hace lo impone el disparador '
  'match_candidate_quien_gestiona_solo_decide. A la empresa dueña no la mira.';

COMMENT ON POLICY collaboration_invitation_la_lee_quien_gestiona_el_matching ON collaboration_invitation IS
  '0095 (#351). Sólo si el API declara vt.alcance = matching: quien gestiona el matching LEE las '
  'invitaciones del desafío publicado cuyo matching gestiona.';

COMMENT ON POLICY collaboration_invitation_la_envia_quien_gestiona_el_matching ON collaboration_invitation IS
  '0095 (#351). Sólo si el API declara vt.alcance = matching: quien gestiona el matching ENVÍA una '
  'invitación en nombre de la dueña del desafío publicado (organization_id = la dueña; sent_by = la '
  'persona de la sesión; nace enviada y sin respuesta). No hay política de UPDATE para quien '
  'gestiona: no la responde ni la caduca. Responder es sólo de la invitada (I-19, #357), y la 0098 '
  'impide que la dueña, que figura como quien invita, responda por otra organización (H1 del '
  'concilio del 14-10-2026). El disparador collaboration_invitation_su_envio_lo_revisa_la_base exige '
  'una capacidad que la dueña lee y la hora de la transacción.';

-- ---------------------------------------------------------------------------
-- 7. Postcondición. Aborta —y deshace todo— si el mecanismo no quedó como se
--    describe arriba. Lee el catálogo y llama a las funciones; no lee filas.
-- ---------------------------------------------------------------------------
DO $postcondicion$
DECLARE
  t record;
  n int;
BEGIN
  -- Las cuatro tablas siguen habilitadas y forzadas.
  FOR t IN
    SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
      FROM pg_class c
     WHERE c.oid IN ('public.challenge'::regclass, 'public.challenge_taxonomy'::regclass,
                     'public.match_candidate'::regclass, 'public.collaboration_invitation'::regclass)
  LOOP
    IF NOT (t.relrowsecurity AND t.relforcerowsecurity) THEN
      RAISE EXCEPTION '0095: % no tiene ENABLE y FORCE ROW LEVEL SECURITY', t.relname;
    END IF;
  END LOOP;

  -- Las siete políticas, permisivas, con su comando y nada más.
  --   polcmd: r = SELECT · a = INSERT · w = UPDATE.
  SELECT count(*) INTO n
    FROM pg_policy p
   WHERE p.polpermissive
     AND (   (p.polrelid = 'public.challenge'::regclass
              AND p.polname = 'challenge_lo_lee_quien_gestiona_el_matching' AND p.polcmd = 'r'
              AND p.polwithcheck IS NULL)
          OR (p.polrelid = 'public.challenge_taxonomy'::regclass
              AND p.polname = 'challenge_taxonomy_la_lee_quien_gestiona_el_matching' AND p.polcmd = 'r'
              AND p.polwithcheck IS NULL)
          OR (p.polrelid = 'public.match_candidate'::regclass
              AND p.polname = 'match_candidate_lo_lee_quien_gestiona_el_matching' AND p.polcmd = 'r')
          OR (p.polrelid = 'public.match_candidate'::regclass
              AND p.polname = 'match_candidate_lo_propone_quien_gestiona_el_matching' AND p.polcmd = 'a')
          OR (p.polrelid = 'public.match_candidate'::regclass
              AND p.polname = 'match_candidate_lo_decide_quien_gestiona_el_matching' AND p.polcmd = 'w')
          OR (p.polrelid = 'public.collaboration_invitation'::regclass
              AND p.polname = 'collaboration_invitation_la_lee_quien_gestiona_el_matching' AND p.polcmd = 'r')
          OR (p.polrelid = 'public.collaboration_invitation'::regclass
              AND p.polname = 'collaboration_invitation_la_envia_quien_gestiona_el_matching' AND p.polcmd = 'a'));
  IF n <> 7 THEN
    RAISE EXCEPTION '0095: deberían quedar siete políticas de quien gestiona el matching con su comando; coinciden %', n;
  END IF;

  -- Ninguna política de quien gestiona sobre `challenge` escribe, y ninguna
  -- sobre `collaboration_invitation` actualiza ni borra.
  SELECT count(*) INTO n
    FROM pg_policy p
   WHERE p.polname LIKE '%quien\_gestiona\_el\_matching'
     AND (   (p.polrelid IN ('public.challenge'::regclass, 'public.challenge_taxonomy'::regclass) AND p.polcmd <> 'r')
          OR (p.polrelid = 'public.collaboration_invitation'::regclass AND p.polcmd NOT IN ('r', 'a'))
          OR p.polcmd IN ('d', '*'));
  IF n <> 0 THEN
    RAISE EXCEPTION '0095: quien gestiona el matching tiene % política(s) de más (escritura sobre el desafío, actualización de invitaciones o borrado)', n;
  END IF;

  -- Lo que hace cada una va comentado en ella (6), no en la tabla.
  SELECT count(*) INTO n
    FROM pg_policy p
   WHERE p.polname LIKE '%quien\_gestiona\_el\_matching'
     AND obj_description(p.oid, 'pg_policy') IS NOT NULL;
  IF n <> 7 THEN
    RAISE EXCEPTION '0095: las siete políticas de quien gestiona el matching deberían llevar su comentario; lo llevan %', n;
  END IF;

  -- Las políticas de siempre siguen en su sitio: esta migración no le quita
  -- nada a la dueña (0014) ni a la invitada (0089).
  SELECT count(*) INTO n
    FROM pg_policy p
   WHERE (p.polrelid = 'public.match_candidate'::regclass AND p.polname = 'match_candidate_tenant_isolation' AND p.polcmd = '*')
      OR (p.polrelid = 'public.collaboration_invitation'::regclass AND p.polname = 'collaboration_invitation_tenant_isolation' AND p.polcmd = '*')
      OR (p.polrelid = 'public.collaboration_invitation'::regclass AND p.polname = 'collaboration_invitation_la_lee_la_invitada' AND p.polcmd = 'r')
      OR (p.polrelid = 'public.collaboration_invitation'::regclass AND p.polname = 'collaboration_invitation_la_responde_la_invitada' AND p.polcmd = 'w');
  IF n <> 4 THEN
    RAISE EXCEPTION '0095: faltan políticas anteriores de match_candidate o collaboration_invitation; coinciden %', n;
  END IF;

  -- Los dos disparadores: por fila, ANTES, encendidos, con su función.
  --   tgtype: 1 = por fila · 2 = BEFORE · 4 = INSERT · 16 = UPDATE.
  SELECT count(*) INTO n
    FROM pg_trigger g
    JOIN pg_proc p ON p.oid = g.tgfoid
   WHERE NOT g.tgisinternal
     AND g.tgenabled = 'O'
     AND (g.tgtype & 1) = 1 AND (g.tgtype & 2) = 2 AND (g.tgtype & 4) = 4
     AND (   (g.tgrelid = 'public.match_candidate'::regclass
              AND (g.tgtype & 16) = 16
              AND g.tgname = 'match_candidate_quien_gestiona_solo_decide'
              AND p.proname = 'match_candidate_quien_gestiona_solo_decide')
          OR (g.tgrelid = 'public.collaboration_invitation'::regclass
              AND g.tgname = 'collaboration_invitation_su_envio_lo_revisa_la_base'
              AND p.proname = 'collaboration_invitation_su_envio_lo_revisa_la_base'));
  IF n <> 2 THEN
    RAISE EXCEPTION '0095: los disparadores de quien gestiona el matching no quedaron instalados y encendidos; hay %', n;
  END IF;

  -- H1 (D-13.4): la regla territorial es la de la 0093, no la de la 0081.
  IF position('vt_misma_region_declarada' IN pg_get_functiondef('public.vt_organizaciones_cuyo_matching_gestiona()'::regprocedure)) = 0 THEN
    RAISE EXCEPTION '0095: vt_organizaciones_cuyo_matching_gestiona() no exige región declarada por las dos (D-13.4)';
  END IF;

  -- Las cinco funciones: de invocador y con la ruta de búsqueda fijada.
  SELECT count(*) INTO n
    FROM pg_proc p
   WHERE p.pronamespace = 'public'::regnamespace
     AND p.proname IN ('vt_organizaciones_cuyo_matching_gestiona', 'vt_desafio_en_matching_gestionado',
                       'vt_capacidad_la_lee', 'match_candidate_quien_gestiona_solo_decide',
                       'collaboration_invitation_su_envio_lo_revisa_la_base')
     AND NOT p.prosecdef
     AND p.proconfig @> ARRAY['search_path=pg_catalog, public, pg_temp'];
  IF n <> 5 THEN
    RAISE EXCEPTION '0095: las cinco funciones deberían ser de invocador y con search_path fijo; lo cumplen %', n;
  END IF;

  -- Sin alcance declarado no se gestiona nada. Esta transacción no lo declara.
  IF vt_organizaciones_cuyo_matching_gestiona() <> '{}'::uuid[]
     OR vt_desafio_en_matching_gestionado(gen_random_uuid(), gen_random_uuid()) IS NOT FALSE THEN
    RAISE EXCEPTION '0095: sin vt.alcance = matching las funciones de alcance no devuelven vacío';
  END IF;

  -- Corren con el rol de quien consulta: ese rol tiene que poder ejecutarlas.
  -- Se comprueba el privilegio, no la ausencia de error (LEARN-061).
  IF NOT (has_function_privilege('vt_app_runtime', 'public.vt_organizaciones_cuyo_matching_gestiona()', 'EXECUTE')
      AND has_function_privilege('vt_app_runtime', 'public.vt_desafio_en_matching_gestionado(uuid, uuid)', 'EXECUTE')
      AND has_function_privilege('vt_app_runtime', 'public.vt_capacidad_la_lee(uuid, uuid)', 'EXECUTE')
      AND has_function_privilege('vt_app_runtime', 'public.vt_misma_region_declarada(text, text)', 'EXECUTE')
      AND has_function_privilege('vt_app_runtime', 'public.vt_current_identity()', 'EXECUTE')) THEN
    RAISE EXCEPTION '0095: vt_app_runtime no puede ejecutar las funciones de alcance del matching';
  END IF;
END
$postcondicion$;

COMMIT;
