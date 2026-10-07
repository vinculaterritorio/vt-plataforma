-- =============================================================================
-- RETIRADA el 07-10-2026 (#333). ESTE ARCHIVO YA NO SE EJECUTA.
--
-- Por qué. Su bloque de contenido inserta necesidades en la Universidad
-- Adventista de Chile (más abajo, `INSERT INTO need … 'de300000-…-01'`), y desde
-- la migración 0085 (decisión interina I-4) una necesidad sólo la registra una
-- EMPRESA: con la 0085 aplicada el guion aborta a mitad. Y no se «ajusta»
-- moviendo esas necesidades a otra organización: es contenido de demostración
-- pensado para cargarse EN PRODUCCIÓN junto a cuentas reales, decidir de quién
-- serían es inventar datos, y la decisión interina D-6 del 07-10-2026 ya dice
-- que, si está cargado en producción, se retira (SIM-11, pendiente del dueño).
--
-- Qué hace ahora: se detiene AQUÍ, antes de escribir nada, con un error que lo
-- dice (salida distinta de cero). Lo que sigue se conserva sólo como historia
-- de lo que se cargó el 14-09-2026 y para que `seed-demo-operadores-revertir.sql`
-- tenga contra qué leerse.
--
-- Para dar acceso a una cuenta real: docs/operaciones/APROVISIONAR-CUENTAS.md,
-- que otorga por las funciones del producto, exige el rol del tipo de la
-- organización y deja evento en la bitácora.
-- =============================================================================
\set ON_ERROR_STOP on
\echo 'db/seed-demo-operadores.sql está RETIRADA (#333, 07-10-2026): inserta necesidades en una universidad y la migración 0085 ya no lo permite. No se escribió nada. Usa docs/operaciones/APROVISIONAR-CUENTAS.md.'
DO $retirada$
BEGIN
  RAISE EXCEPTION 'db/seed-demo-operadores.sql está RETIRADA (#333): no se ejecuta. No se escribió nada.';
END
$retirada$;
\quit

-- =============================================================================
-- Semilla de OPERACIÓN para el periodo de demostración — tres cuentas Google.
--
-- No es `seed-dev.sql`. Aquel es el corpus de desarrollo con personas
-- inventadas; este enlaza a TRES PERSONAS REALES con la plataforma para que
-- puedan mostrar flujos operativos, y está pensado para correr en producción.
--
-- ─────────────────────────────────────────────── LA TRAMPA QUE ESTE ARCHIVO EVITA
--
-- No se pueden «pegar membresías al correo» antes del primer ingreso. La
-- identidad se resuelve por (provider, subject) de Google —ADR-045—, no por
-- dirección de correo. Inventar un `subject` para adelantar trabajo crea una
-- identidad huérfana que el próximo login de esa persona NO va a encontrar:
-- Google traerá su subject real, no habrá coincidencia, se aprovisionará una
-- SEGUNDA identidad, y las membresías quedarán colgando de la primera. La
-- persona entra y no ve nada, y el desastre parece un fallo de permisos.
--
-- Así que aquí no se crea ni una sola identidad. Se hacen dos cosas distintas:
--
--   · Lo que SÍ se puede adelantar sin identidad: el otorgamiento pendiente de
--     capacidad de plataforma (`platform_admin_pendiente`, migración 0052). Se
--     registra el correo; en el login, si Google afirma ese correo VERIFICADO,
--     la identidad recién resuelta recibe la capacidad y la fila queda marcada.
--
--   · Lo que NO se puede: membresías y contenido. Cuelgan de `vt_identity`, que
--     no existe hasta el primer ingreso.
--
-- ────────────────────────────────────────── POR QUÉ ES UN SOLO ARCHIVO Y NO DOS
--
-- La tentación es partirlo en «parte A» (antes del login) y «parte B» (después).
-- No hace falta y sería peor: dos archivos que hay que correr en orden, con un
-- humano acordándose de cuál toca.
--
-- En vez de eso, TODO bloque que necesita una identidad la resuelve con el mismo
-- `JOIN` contra `authentication_identity` por correo verificado. Si la persona
-- todavía no ha entrado, el JOIN no devuelve filas y ese bloque no hace nada:
-- ni error, ni fila a medias. Cuando entre, se vuelve a correr el MISMO archivo
-- y se completa lo suyo sin tocar lo de los demás.
--
--   Se ejecuta tantas veces como haga falta. Es la propiedad que se buscaba.
--
-- ────────────────────────────────── LOS CORREOS NO VIVEN EN ESTE ARCHIVO
--
-- La migración 0052 lo dice de su propia tabla: «los correos NO viven en el
-- código: los escribe operación con el rol migrador». Se respeta. Las tres
-- direcciones entran como parámetros de psql, así que este archivo se puede
-- versionar sin meter datos personales en el historial de git, y sirve para
-- otro trío de personas sin editar una línea.
--
--   :correo_a   quien opera la universidad y la empresa (dos contextos)
--   :correo_b   quien opera el territorio: gestor regional (dos contextos)
--   :correo_c   quien entra de parte de la empresa (dos contextos)
--   :org_empresa  id de la organización que YA existe en el destino
--
-- ─────────────────────────────────────────────────────────── CÓMO SE EJECUTA
--
--   psql ... -v ON_ERROR_STOP=1 --        -v correo_a=alguien@ejemplo.cl --        -v correo_b=otra@ejemplo.cl --        -v correo_c=tercera@ejemplo.cl --        -v org_empresa=00000000-0000-0000-0000-000000000000 --        -f db/seed-demo-operadores.sql
--
-- El procedimiento con los valores reales está en
-- `docs/operaciones/DEMO-TRES-CUENTAS.md`, que tampoco los escribe: los toma de
-- quien ejecuta.
--
-- Con respaldo previo (`pg_dump`) si el destino es producción. Siempre.
--
-- ──────────────────────────────────────────────────── CÓMO SE DESHACE ESTO
--
-- Todo lo que crea este archivo lleva identificadores que empiezan por
-- `de300000` («demo»). Nada de lo que ya existía los tiene, así que revertir es
-- borrar por ese prefijo —contenido primero, luego membresías, luego
-- organizaciones—. Las identidades y el contenido REAL de las personas no se
-- tocan nunca: este archivo no borra ni actualiza una sola fila preexistente.
-- =============================================================================

-- Sin los cuatro parámetros esto no debe hacer NADA. Un `\set` que falta
-- convertiría los correos en la cadena vacía y el archivo correría en verde sin
-- enlazar a nadie, que es la peor forma de fallar: silenciosa.
\if :{?correo_a}
\else
  \echo 'FALTA -v correo_a=...'
  \quit
\endif
\if :{?correo_b}
\else
  \echo 'FALTA -v correo_b=...'
  \quit
\endif
\if :{?correo_c}
\else
  \echo 'FALTA -v correo_c=...'
  \quit
\endif
\if :{?org_empresa}
\else
  \echo 'FALTA -v org_empresa=...'
  \quit
\endif

BEGIN;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1 · Capacidad de plataforma pendiente (0052)
--
-- Los tres correos. `ON CONFLICT DO NOTHING` cubre tanto el otorgamiento ya
-- registrado como el ya consumido: reclamar dos veces no es un error, es la
-- misma intención escrita otra vez.
--
-- El correo va en minúsculas y sin espacios porque la tabla lo exige por CHECK,
-- y porque el login compara así. `herrera` con «e»: es lo que Google afirma en
-- `authentication_identity`, verificado. Cualquier otra grafía sería un correo
-- distinto que nunca consumiría nada.
-- ─────────────────────────────────────────────────────────────────────────────
INSERT INTO platform_admin_pendiente (email)
SELECT lower(btrim(c)) FROM (VALUES (:'correo_a'), (:'correo_b'), (:'correo_c')) AS v(c)
ON CONFLICT (email) DO NOTHING;


-- ─────────────────────────────────────────────────────────────────────────────
-- 2 · Organizaciones del ecosistema de la demostración
--
-- Son instituciones REALES de Ñuble, no nombres de relleno: la demostración
-- tiene que enseñar el triángulo que el producto existe para conectar —empresa,
-- universidad y Estado—, y con una sola empresa en la base no hay triángulo que
-- enseñar.
--
-- `Cibersecurity For All Spa` ya está en producción con su contenido real y NO
-- se toca. Estas dos se añaden al lado.
--
-- `ecosystem_id` va nulo: la columna existe y no tiene tabla detrás ni una sola
-- fila que la use en producción. Rellenarla con algo inventado sería peor que
-- dejarla como está.
-- ─────────────────────────────────────────────────────────────────────────────
--
-- NO se escribe la columna `name`, y no es un olvido: existe en producción y NO
-- la crea ninguna migración —deriva medida el 14-09-2026, junto con una tabla
-- `vt_schema_migration` heredada—. Es anulable y el API no la lee: lo que se
-- pinta es `legal_name`. Referenciarla aquí ataría este archivo a una base
-- concreta y rompería en cualquiera creada desde las migraciones.
--
INSERT INTO organization (id, legal_name, kind, abbreviation, region) VALUES
  ('de300000-0000-4000-8000-000000000001',
   'Universidad Adventista de Chile', 'universidad', 'UnACh', 'Ñuble'),
  ('de300000-0000-4000-8000-000000000002',
   'Secretaría Técnica de Vinculación Ñuble', 'estado', 'ST Ñuble', 'Ñuble')
ON CONFLICT (id) DO NOTHING;


-- ─────────────────────────────────────────────────────────────────────────────
-- 3 · Membresías — SOLO para quien ya entró alguna vez
--
-- El `JOIN` contra `authentication_identity` es lo que hace seguro este archivo:
-- la identidad se toma de la fila que escribió el propio login de Google, con su
-- `subject` real. Si la persona no ha entrado, no hay fila, no hay membresía, y
-- la siguiente ejecución la recogerá.
--
-- `email_verified` no es adorno: un correo sin verificar no prueba que la
-- persona controle esa dirección, y esto reparte acceso a datos de una
-- organización.
--
-- QUIÉN VE QUÉ, y por qué así:
--
--   Cristóbal  ya es representante_empresarial en Cibersecurity For All Spa (su
--              membresía real, con su contenido real). Se le añade gestor
--              institucional en la universidad: con dos contextos puede
--              demostrar la conmutación, que es el corazón del modelo.
--   Ricardo    gestor regional en la Secretaría Técnica y gestor institucional
--              en la universidad. Otra organización y otro rol que Cristóbal, a
--              propósito: dos cuentas que ven lo mismo no demuestran nada.
--   Mikhail    representante empresarial en la empresa y gestor institucional en
--              la universidad. Es el único que todavía no tiene identidad, así
--              que sus dos filas aparecerán en la ejecución posterior a su
--              primer ingreso.
--
-- El rol va del catálogo cerrado de `membership_role_check`
-- (gestor_institucional · gestor_regional · representante_empresarial). No hay
-- rol de «administrador»: la capacidad de plataforma es otra cosa y vive en
-- `platform_admin` (data/roles.md §1, C-16).
--
-- Desde 0073 (#254) `membership` se ESCRIBE sólo en la organización del
-- contexto, también para su dueño (FORCE). Por eso el deseo va a una tabla
-- temporal y se inserta una organización cada vez, con su set_config delante.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TEMP TABLE deseo_membresia ON COMMIT DROP AS
SELECT * FROM (VALUES
    (:'correo_a', 'de300000-0000-4000-8000-000000000001'::uuid, 'gestor_institucional'),
    (:'correo_b', 'de300000-0000-4000-8000-000000000002'::uuid, 'gestor_regional'),
    (:'correo_b', 'de300000-0000-4000-8000-000000000001'::uuid, 'gestor_institucional'),
    (:'correo_c', 'de300000-0000-4000-8000-000000000001'::uuid, 'gestor_institucional'),
    (:'correo_c', :'org_empresa'::uuid,                          'representante_empresarial')
  ) AS deseo(correo, organizacion, rol);

DO $membresias$
DECLARE org uuid;
BEGIN
  FOR org IN SELECT DISTINCT organizacion FROM deseo_membresia LOOP
    PERFORM set_config('vt.organization_id', org::text, true);
    INSERT INTO membership (vt_identity_id, organization_id, role, status)
    SELECT vi.id, deseo.organizacion, deseo.rol, 'active'
      FROM deseo_membresia deseo
      JOIN authentication_identity ai
        ON lower(btrim(ai.email)) = lower(btrim(deseo.correo))
       AND ai.email_verified
      JOIN vt_identity vi ON vi.id = ai.vt_identity_id
     WHERE deseo.organizacion = org
    ON CONFLICT (vt_identity_id, organization_id, role) DO NOTHING;
  END LOOP;
END
$membresias$;


-- ─────────────────────────────────────────────────────────────────────────────
-- 4 · Contenido de la universidad
--
-- Tres necesidades en TRES estados distintos. El estado es lo que se demuestra:
-- una bandeja donde todo está en el mismo casillero no enseña el flujo, enseña
-- una lista.
--
-- `set_config(..., true)` es LOCAL a esta transacción: sin él, la RLS de `need`
-- devuelve cero filas incluso al rol migrador —medido— y el INSERT tampoco pasa.
--
-- `created_by` sale del mismo JOIN por correo verificado. Si nadie de los tres
-- ha entrado todavía, no se crea contenido: una necesidad tiene autor, y
-- fabricar uno sería inventar quién escribió qué.
--
-- Los títulos son del dominio territorial de Ñuble —agroindustria, secano,
-- forestal— y ninguno afirma un dato que el producto no tenga: son
-- descripciones de necesidad, no cifras.
-- ─────────────────────────────────────────────────────────────────────────────
SELECT set_config('vt.organization_id', 'de300000-0000-4000-8000-000000000001', true);

INSERT INTO need (id, organization_id, created_by, title, description, territory, status, visibility)
SELECT c.id, 'de300000-0000-4000-8000-000000000001'::uuid, autor.id,
       c.titulo, c.descripcion, 'Ñuble', c.estado, 'private'
  FROM (VALUES
    ('de300000-0000-4000-8000-000000000101'::uuid,
     'Pérdidas post-cosecha en productores de frambuesa del secano',
     'Los productores pequeños pierden parte de la cosecha entre la recolección y el punto de acopio por falta de frío intermedio. Hace falta caracterizar dónde ocurre la pérdida antes de proponer una solución.',
     'draft'),
    ('de300000-0000-4000-8000-000000000102'::uuid,
     'Capital humano en competencias digitales para pymes forestales',
     'Las pymes del rubro forestal no encuentran perfiles con formación en trazabilidad digital. Se requiere caracterizar la brecha y contrastarla con la oferta formativa existente en la región.',
     'structured'),
    ('de300000-0000-4000-8000-000000000103'::uuid,
     'Gestión hídrica predial en el secano interior',
     'Los planteles medianos carecen de instrumentos de medición del consumo hídrico predial, lo que impide priorizar inversiones en riego.',
     'converted')
  ) AS c(id, titulo, descripcion, estado)
  CROSS JOIN LATERAL (
    SELECT vi.id
      FROM authentication_identity ai
      JOIN vt_identity vi ON vi.id = ai.vt_identity_id
     WHERE lower(btrim(ai.email)) = lower(btrim(:'correo_a'))
       AND ai.email_verified
     LIMIT 1
  ) AS autor
ON CONFLICT (id) DO NOTHING;

-- El desafío nace de la necesidad convertida, y nace en borrador y privado:
-- convertir no publica. `challenge_visibilidad_sigue_al_estado` lo obliga por
-- CHECK, que es la forma correcta de que una regla de producto no dependa de
-- que alguien se acuerde.
INSERT INTO challenge (id, organization_id, need_id, created_by, title, objective, scope, status, visibility)
SELECT 'de300000-0000-4000-8000-000000000201'::uuid,
       'de300000-0000-4000-8000-000000000001'::uuid,
       'de300000-0000-4000-8000-000000000103'::uuid,
       autor.id,
       'Instrumentación hídrica predial para el secano interior',
       'Definir un conjunto mínimo de mediciones que permita a un plantel mediano priorizar inversiones en riego.',
       'Planteles medianos del secano interior de Ñuble. No incluye obras: el alcance es medición y priorización.',
       'draft', 'private'
  FROM (
    SELECT vi.id
      FROM authentication_identity ai
      JOIN vt_identity vi ON vi.id = ai.vt_identity_id
     WHERE lower(btrim(ai.email)) = lower(btrim(:'correo_a'))
       AND ai.email_verified
     LIMIT 1
  ) AS autor
ON CONFLICT (id) DO NOTHING;


-- ─────────────────────────────────────────────────────────────────────────────
-- 5 · Contenido de la Secretaría Técnica
--
-- Menos volumen y a propósito: el rol regional trabaja sobre lo que el
-- territorio levanta, no sobre una bandeja propia enorme. Dos necesidades en dos
-- estados bastan para que la lista no salga vacía y para que los filtros de
-- estado tengan sobre qué operar.
--
-- El autor es Ricardo, que es quien tiene el contexto regional. Si todavía no ha
-- entrado, no se crea nada aquí y sí en el bloque anterior: cada bloque depende
-- sólo de SU autor.
-- ─────────────────────────────────────────────────────────────────────────────
SELECT set_config('vt.organization_id', 'de300000-0000-4000-8000-000000000002', true);

INSERT INTO need (id, organization_id, created_by, title, description, territory, status, visibility)
SELECT c.id, 'de300000-0000-4000-8000-000000000002'::uuid, autor.id,
       c.titulo, c.descripcion, 'Ñuble', c.estado, 'private'
  FROM (VALUES
    ('de300000-0000-4000-8000-000000000111'::uuid,
     'Catastro de capacidades de laboratorio en instituciones de Ñuble',
     'No existe un inventario común de qué puede analizar cada laboratorio de la región, de modo que las consultas de las empresas se resuelven por contacto personal.',
     'draft'),
    ('de300000-0000-4000-8000-000000000112'::uuid,
     'Trazabilidad de compromisos entre instituciones y empresas',
     'Los acuerdos alcanzados en mesas de trabajo se pierden entre reuniones porque no quedan registrados con responsable ni plazo.',
     'structured')
  ) AS c(id, titulo, descripcion, estado)
  CROSS JOIN LATERAL (
    SELECT vi.id
      FROM authentication_identity ai
      JOIN vt_identity vi ON vi.id = ai.vt_identity_id
     WHERE lower(btrim(ai.email)) = lower(btrim(:'correo_b'))
       AND ai.email_verified
     LIMIT 1
  ) AS autor
ON CONFLICT (id) DO NOTHING;


-- ─────────────────────────────────────────────────────────────────────────────
-- 6 · Contenido de la empresa que ya existe
--
-- Cibersecurity For All Spa tiene cuatro necesidades REALES y las cuatro están
-- en `converted`. Con todo en el mismo estado, el filtro de la bandeja no
-- demuestra nada. Se añaden dos —borrador y estructurada— para que el recorrido
-- del representante empresarial se pueda enseñar entero.
--
-- No se modifica ninguna de las cuatro existentes. Dos de ellas tienen el título
-- vacío; eso es un dato real de la persona y no me corresponde reescribirlo.
-- Queda anotado como hallazgo, no como algo que este archivo arregle.
-- ─────────────────────────────────────────────────────────────────────────────
--
-- El `JOIN organization` no es decoración: esta empresa existe SOLO en
-- producción. Sin él, ensayar este archivo contra una base creada desde las
-- migraciones muere con una violación de clave foránea —pasó en el primer
-- ensayo, 14-09-2026— y el ensayo es justo donde eso tiene que salir barato.
-- Con el JOIN, donde la organización no está, el bloque no hace nada.
--
SELECT set_config('vt.organization_id', :'org_empresa', true);

INSERT INTO need (id, organization_id, created_by, title, description, territory, status, visibility)
SELECT c.id, org.id, autor.id,
       c.titulo, c.descripcion, 'Ñuble', c.estado, 'private'
  FROM (VALUES
    ('de300000-0000-4000-8000-000000000121'::uuid,
     'Respuesta ante incidentes para municipios pequeños',
     'Los equipos municipales no tienen un procedimiento escrito para las primeras dos horas de un incidente, que es cuando se decide el alcance del daño.',
     'draft'),
    ('de300000-0000-4000-8000-000000000122'::uuid,
     'Formación en DevSecOps para equipos de desarrollo regionales',
     'Los equipos que mantienen sistemas públicos regionales incorporan revisiones de seguridad al final del ciclo, cuando corregir cuesta más.',
     'structured')
  ) AS c(id, titulo, descripcion, estado)
  JOIN organization org ON org.id = :'org_empresa'::uuid
  CROSS JOIN LATERAL (
    SELECT vi.id
      FROM authentication_identity ai
      JOIN vt_identity vi ON vi.id = ai.vt_identity_id
     WHERE lower(btrim(ai.email)) = lower(btrim(:'correo_a'))
       AND ai.email_verified
     LIMIT 1
  ) AS autor
ON CONFLICT (id) DO NOTHING;


-- ─────────────────────────────────────────────────────────────────────────────
-- 7 · Capacidades, convenios y proyectos — las tres pantallas que salían vacías
--
-- Medido en producción el 14-09-2026 con el rol de la aplicación: `capability`,
-- `project` y `agreement` estaban a CERO en las tres organizaciones. Son justo
-- las pantallas que el dueño fotografió como precarias, y una pantalla vacía no
-- se puede juzgar: no se distingue «el diseño es pobre» de «no hay nada que
-- enseñar».
--
-- Las tres tablas tienen RLS FORZADA, así que cada bloque fija su contexto.
--
-- LAS CAPACIDADES VAN EN `ecosistema` A PROPÓSITO. `capability_ecosistema_lectura`
-- deja ver las de OTRAS organizaciones cuando están compartidas, y es la única
-- forma de que la demostración enseñe lo que el producto existe para hacer: que
-- una empresa encuentre lo que una universidad sabe hacer. Con todo en
-- `institucional`, cada quien ve sólo lo suyo y no hay vinculación que mostrar.
-- ─────────────────────────────────────────────────────────────────────────────
SELECT set_config('vt.organization_id', 'de300000-0000-4000-8000-000000000001', true);

INSERT INTO capability (id, organization_id, subject_type, title, description, visibility, validation_status, created_by)
SELECT c.id, 'de300000-0000-4000-8000-000000000001'::uuid, 'organizacion',
       c.titulo, c.descripcion, c.visib, c.validacion, autor.id
  FROM (VALUES
    ('de300000-0000-4000-8000-000000000301'::uuid,
     'Diseño hídrico y riego tecnificado',
     'Dimensionamiento de sistemas de riego para predios medianos, con levantamiento en terreno y memoria de cálculo.',
     'ecosistema', 'en_revision'),
    ('de300000-0000-4000-8000-000000000302'::uuid,
     'Laboratorio de análisis de suelos',
     'Caracterización física y química de suelos agrícolas. Capacidad instalada disponible para terceros del ecosistema.',
     'ecosistema', 'declarada'),
    ('de300000-0000-4000-8000-000000000303'::uuid,
     'Formación en trazabilidad digital para cadenas agroalimentarias',
     'Diseño e impartición de programas cortos para equipos técnicos de empresas del territorio.',
     'institucional', 'en_revision')
  ) AS c(id, titulo, descripcion, visib, validacion)
  CROSS JOIN LATERAL (
    SELECT vi.id FROM authentication_identity ai
      JOIN vt_identity vi ON vi.id = ai.vt_identity_id
     WHERE lower(btrim(ai.email)) = lower(btrim(:'correo_a')) AND ai.email_verified LIMIT 1
  ) AS autor
ON CONFLICT (id) DO NOTHING;

/*
 * `validated_at` y `validated_by` NO se escriben arriba: el CHECK
 * `capability_validacion_coherente` exige que existan EXACTAMENTE cuando el
 * estado es «validada» o «rechazada». Se completan aquí, en una sentencia
 * aparte, y por quien NO es el autor — validar lo propio no es validar.
 *
 * Y por eso la capacidad NACE en «en_revision», no en «validada»: el CHECK se
 * evalúa en el INSERT, así que una fila «validada» sin sello ni siquiera llega
 * a escribirse. El estado y el sello suben JUNTOS en esta sentencia. Si la
 * segunda persona todavía no ha entrado, la capacidad se queda en revisión
 * —que es la verdad— y la siguiente pasada la valida.
 */
UPDATE capability c
   SET validation_status = 'validada',
       validated_at = now(),
       validated_by = (SELECT vi.id FROM authentication_identity ai
                         JOIN vt_identity vi ON vi.id = ai.vt_identity_id
                        WHERE lower(btrim(ai.email)) = lower(btrim(:'correo_b'))
                          AND ai.email_verified LIMIT 1)
 WHERE c.id = 'de300000-0000-4000-8000-000000000301'
   AND c.validated_at IS NULL
   AND EXISTS (SELECT 1 FROM authentication_identity ai
                WHERE lower(btrim(ai.email)) = lower(btrim(:'correo_b')) AND ai.email_verified);

-- Un convenio vigente y uno en borrador. El vigente OBLIGA a llevar las dos
-- fechas (`agreement_vigente_con_fechas`); el borrador no, y así se ve en
-- pantalla la diferencia entre lo firmado y lo que aún se negocia.
INSERT INTO agreement (id, organization_id, title, kind, summary, status, signed_on, valid_from, valid_until, created_by)
SELECT a.id, 'de300000-0000-4000-8000-000000000001'::uuid,
       a.titulo, a.tipo, a.resumen, a.estado, a.firmado, a.desde, a.hasta, autor.id
  FROM (VALUES
    ('de300000-0000-4000-8000-000000000401'::uuid,
     'Convenio marco de vinculación con el sector agroindustrial de Ñuble',
     'marco',
     'Marco de colaboración para prácticas, tesis y asistencia técnica con empresas del territorio.',
     'vigente', DATE '2026-03-02', DATE '2026-03-02', DATE '2029-03-01'),
    ('de300000-0000-4000-8000-000000000402'::uuid,
     'Convenio específico de asistencia técnica en gestión hídrica',
     'especifico',
     'Alcance acotado a diagnóstico hídrico predial. En negociación: falta definir contraparte técnica y plazos.',
     'borrador', NULL, NULL, NULL)
  ) AS a(id, titulo, tipo, resumen, estado, firmado, desde, hasta)
  CROSS JOIN LATERAL (
    SELECT vi.id FROM authentication_identity ai
      JOIN vt_identity vi ON vi.id = ai.vt_identity_id
     WHERE lower(btrim(ai.email)) = lower(btrim(:'correo_a')) AND ai.email_verified LIMIT 1
  ) AS autor
ON CONFLICT (id) DO NOTHING;

-- Un proyecto en ejecución colgando del desafío que sembró el bloque 4: así la
-- cadena necesidad → desafío → proyecto se recorre entera en la demostración,
-- que es el argumento del producto. Y otro en formulación SIN desafío, porque
-- esa también es una situación real y la pantalla tiene que saber pintarla.
INSERT INTO project (id, organization_id, challenge_id, created_by, title, summary, status, started_on, deadline)
SELECT p.id, 'de300000-0000-4000-8000-000000000001'::uuid, p.desafio, autor.id,
       p.titulo, p.resumen, p.estado, p.inicio, p.plazo
  FROM (VALUES
    ('de300000-0000-4000-8000-000000000501'::uuid,
     'de300000-0000-4000-8000-000000000201'::uuid,
     'Instrumentación hídrica en seis predios piloto',
     'Instalación de medición y levantamiento de línea base en predios del secano interior.',
     'ejecucion', DATE '2026-08-04', DATE '2026-12-19'),
    ('de300000-0000-4000-8000-000000000502'::uuid,
     NULL,
     'Diagnóstico de brechas digitales en pymes forestales',
     'Formulación en curso. Aún sin desafío asociado: nace de una necesidad todavía estructurándose.',
     'formulacion', NULL, DATE '2027-03-31')
  ) AS p(id, desafio, titulo, resumen, estado, inicio, plazo)
  CROSS JOIN LATERAL (
    SELECT vi.id FROM authentication_identity ai
      JOIN vt_identity vi ON vi.id = ai.vt_identity_id
     WHERE lower(btrim(ai.email)) = lower(btrim(:'correo_a')) AND ai.email_verified LIMIT 1
  ) AS autor
ON CONFLICT (id) DO NOTHING;

-- La empresa declara lo suyo, compartido al ecosistema: sin esto la vinculación
-- que la demostración quiere enseñar iría en una sola dirección.
SELECT set_config('vt.organization_id', :'org_empresa', true);

INSERT INTO capability (id, organization_id, subject_type, title, description, visibility, validation_status, created_by)
SELECT c.id, org.id, 'organizacion', c.titulo, c.descripcion, 'ecosistema', 'declarada', autor.id
  FROM (VALUES
    ('de300000-0000-4000-8000-000000000311'::uuid,
     'Evaluación de postura de seguridad para organizaciones pequeñas',
     'Revisión de configuración, exposición y respuesta ante incidentes, dimensionada para equipos sin área de seguridad.'),
    ('de300000-0000-4000-8000-000000000312'::uuid,
     'Formación en desarrollo seguro para equipos internos',
     'Programa corto orientado a equipos que mantienen sistemas propios.')
  ) AS c(id, titulo, descripcion)
  JOIN organization org ON org.id = :'org_empresa'::uuid
  CROSS JOIN LATERAL (
    SELECT vi.id FROM authentication_identity ai
      JOIN vt_identity vi ON vi.id = ai.vt_identity_id
     WHERE lower(btrim(ai.email)) = lower(btrim(:'correo_a')) AND ai.email_verified LIMIT 1
  ) AS autor
ON CONFLICT (id) DO NOTHING;

COMMIT;


-- ─────────────────────────────────────────────────────────────────────────────
-- 8 · Qué quedó — se imprime siempre, para no declarar sin mirar
-- ─────────────────────────────────────────────────────────────────────────────
\echo ''
\echo '── Cuentas: identidad, capacidad y contextos ──'
SELECT c.correo,
       (ai.vt_identity_id IS NOT NULL)                       AS entro_alguna_vez,
       COALESCE(pa.vt_identity_id IS NOT NULL, false)        AS es_admin_plataforma,
       COALESCE(pend.concedida_a IS NOT NULL, false)         AS otorgamiento_consumido,
       COALESCE((SELECT count(*) FROM membership m
                  WHERE m.vt_identity_id = ai.vt_identity_id
                    AND m.status = 'active'), 0)             AS contextos_activos
  FROM (VALUES (lower(btrim(:'correo_a'))),
               (lower(btrim(:'correo_b'))),
               (lower(btrim(:'correo_c')))) AS c(correo)
  LEFT JOIN authentication_identity ai
    ON lower(btrim(ai.email)) = c.correo AND ai.email_verified
  LEFT JOIN platform_admin pa ON pa.vt_identity_id = ai.vt_identity_id
  LEFT JOIN platform_admin_pendiente pend ON pend.email = c.correo
 ORDER BY c.correo;

\echo ''
\echo '── Contenido por organización (lo que verá cada bandeja) ──'
--
-- Va en un bloque y no en un SELECT normal porque `need` y `challenge` tienen
-- RLS FORZADA: fuera de una transacción con `vt.organization_id` puesto,
-- devuelven cero filas incluso al rol migrador. Un recuento que sale 0 porque
-- no se fijó el contexto es peor que no contar: parece que el seed falló.
--
DO $verificacion$
DECLARE
  org   record;
  bor   int; est int; con int; des int; cap int; pro int; con2 int;
BEGIN
  FOR org IN SELECT id, legal_name, kind FROM organization ORDER BY legal_name LOOP
    PERFORM set_config('vt.organization_id', org.id::text, true);
    SELECT count(*) FILTER (WHERE status = 'draft'),
           count(*) FILTER (WHERE status = 'structured'),
           count(*) FILTER (WHERE status = 'converted')
      INTO bor, est, con
      FROM need WHERE organization_id = org.id;
    SELECT count(*) INTO des FROM challenge   WHERE organization_id = org.id;
    SELECT count(*) INTO cap FROM capability  WHERE organization_id = org.id;
    SELECT count(*) INTO pro FROM project     WHERE organization_id = org.id;
    SELECT count(*) INTO con2 FROM agreement  WHERE organization_id = org.id;
    RAISE NOTICE '% (%)', rpad(org.legal_name, 42), org.kind;
    RAISE NOTICE '    necesidades: % borrador · % estructurada · % convertida', bor, est, con;
    RAISE NOTICE '    desafios: % · capacidades: % · proyectos: % · convenios: %', des, cap, pro, con2;
  END LOOP;
END
$verificacion$;
