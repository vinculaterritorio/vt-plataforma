-- seed-dev.sql — Corpus territorial C1 Ñuble/Biobío para desarrollo local (T-03)
-- Fuente ÚNICA: data/roles.md §3 + apps/api/src/mocks/mock-corpus.ts (UUIDs) +
-- apps/api/src/demo/mem-db.ts:48-67 (las DOS needs literales del arnés).
-- Cero dato sintético fuera del corpus. Cero Zipaquirá. Cero títulos inventados.
--
-- Ejecutar como vt_migrator:
--   psql -h 127.0.0.1 -p 55432 -U vt_migrator -d vt -v ON_ERROR_STOP=1 -f db/seed-dev.sql
-- Idempotente: ON CONFLICT DO NOTHING sobre PKs deterministas.
--
-- UUIDs deterministas (convención mock-corpus.ts 00000000-0000-4000-8000-0000000000NN):
--   01..06 organizaciones · 11..17 membresías · 21..23 person · 31..33 vt_identity ·
--   41..45 authentication_identity · 51..52 needs del arnés.
--
-- SEED FIXTURE (no es lógica S-002, prohibido merge por email — ADR-045):
--   El mock OIDC local (:9090) emite subs google-oauth2|* (T-QA: tres personas).
--   Según DDL 0001 se divide en el primer '|':
--     María   google-oauth2|123456  → provider='google-oauth2', subject='123456'
--     Rodrigo google-oauth2|rodrigo → subject='rodrigo'
--     Carla   google-oauth2|carla   → subject='carla'
--   email queda NULL: la sesión no lo necesita y no se siembra PII innecesaria.

BEGIN;

-- ── Organizaciones (roles.md §3, kind por capa B) ────────────────────────────
-- ── Organizaciones, UBICADAS ────────────────────────────────────────────────
--
-- El `comuna_cut` se añadió el 19-09-2026, y hasta entonces estas cinco filas
-- nacían sin territorio. Consecuencia que no se ve leyendo: el catálogo de la
-- migración 0057 —16 regiones y 346 comunas con el código oficial del Estado—
-- existía, `network.service.ts` ya resolvía la región por él, y el mapa de /red
-- salía ENTERO en «sin ubicar» para cualquiera que levantara el proyecto. Un
-- producto cuya pantalla más grande aparece vacía en el primer arranque se juzga
-- por eso, no por la consulta que hay detrás.
--
-- SON DATOS DE PRUEBA, no un registro. Las comunas se eligieron para que el mapa
-- enseñe algo de un país —cinco puntos en una sola región no dicen nada de un
-- producto nacional— y NADIE las ha contrastado contra ningún registro oficial de
-- domicilios. Los CUT sí están verificados contra la tabla `comuna`, que es lo
-- único que esta línea puede prometer.
INSERT INTO organization (id, legal_name, kind, comuna_cut) VALUES
  ('00000000-0000-4000-8000-000000000001', 'Universidad Adventista de Chile', 'universidad', '16101'),
  ('00000000-0000-4000-8000-000000000002', 'Secretaría Técnica Ñuble',        'operador',    '16101'),
  ('00000000-0000-4000-8000-000000000003', 'Consultora Andes SpA',            'empresa',     '13101'),
  ('00000000-0000-4000-8000-000000000004', 'Agrícola Las Vegas Ltda.',        'empresa',     '06110'),
  ('00000000-0000-4000-8000-000000000005', 'Universidad del Biobío',          'universidad', '08101'),
  ('00000000-0000-4000-8000-000000000006', 'Corporación Territorial de Chillán', 'territorial', '16101')
ON CONFLICT (id) DO UPDATE SET comuna_cut = EXCLUDED.comuna_cut;

-- ── Organización territorial del canal (#005, Q1=A del 20-10-2026) ────────────
--
-- La …006 es la organización territorial de desarrollo: el «actor territorial»
-- del canal territorial de ingesta, sobre la misma comuna del corpus (16101,
-- Chillán — el CUT está verificado contra `comuna` por la FK, que es lo único
-- que esta línea puede prometer, igual que las cinco de arriba). El tipo
-- `territorial` y su rol (`gestor_regional`) los añade la migración 0118;
-- sin ella aplicada este INSERT aborta en el CHECK — el seed va detrás de la
-- migración, no delante.
--
-- El gestor comunal del piloto es Carla (…033): entra con el mock OIDC como
-- las demás personas del corpus y su membresía …017 cumple la regla de la
-- 0085 tal como la amplió la 0118. Los nombres son DATO DE PRUEBA, no un
-- registro: la organización real de cada comuna la da de alta la
-- administración de la plataforma por los caminos de siempre (0113).

-- ── Personas + identidad canónica + mecanismo de acceso ──────────────────────
INSERT INTO person (id, full_name) VALUES
  ('00000000-0000-4000-8000-000000000021', 'María Fuentes'),
  ('00000000-0000-4000-8000-000000000022', 'Rodrigo Pérez'),
  ('00000000-0000-4000-8000-000000000023', 'Carla Muñoz')
ON CONFLICT (id) DO NOTHING;

INSERT INTO vt_identity (id, person_id) VALUES
  ('00000000-0000-4000-8000-000000000031', '00000000-0000-4000-8000-000000000021'),
  ('00000000-0000-4000-8000-000000000032', '00000000-0000-4000-8000-000000000022'),
  ('00000000-0000-4000-8000-000000000033', '00000000-0000-4000-8000-000000000023')
ON CONFLICT (id) DO NOTHING;

INSERT INTO authentication_identity (id, vt_identity_id, provider, subject, email_verified) VALUES
  ('00000000-0000-4000-8000-000000000041', '00000000-0000-4000-8000-000000000031', 'google-oauth2', '123456',  true),
  -- 042/043 conservan los subs mock-oidc ORIGINALES; las variantes google
  -- viven como ALIAS en 044/045 (bloque L-057). Un DO UPDATE aquí colisiona
  -- con el UNIQUE (provider,subject) de ese bloque — no reintroducirlo.
  ('00000000-0000-4000-8000-000000000042', '00000000-0000-4000-8000-000000000032', 'mock-oidc', 'user-rodrigo-perez', true),
  ('00000000-0000-4000-8000-000000000043', '00000000-0000-4000-8000-000000000033', 'mock-oidc', 'user-carla-munoz',   true)
ON CONFLICT (id) DO NOTHING;

-- ── Membresías (roles.md §3; catálogo §1; Andes = fixture revocada VT-IAM-RF-010) ──
-- Desde 0073 (#254) `membership` tiene FORCE RLS y se ESCRIBE sólo en la
-- organización del contexto, también para su dueño: un INSERT por organización,
-- con su set_config delante. Las filas y sus ids no cambian.
--
-- Aquí van las que cumplen la regla de la 0085 (#333, I-4): el rol es el del
-- tipo de su organización. Las dos que no la cumplen, …013 y …016, están más
-- abajo, en «Filas anteriores a la regla», con su porqué.
SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000001', true);
INSERT INTO membership (id, vt_identity_id, organization_id, role, status) VALUES
  ('00000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000031', '00000000-0000-4000-8000-000000000001', 'gestor_institucional',      'active')
ON CONFLICT (id) DO NOTHING;
SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000002', true);
INSERT INTO membership (id, vt_identity_id, organization_id, role, status) VALUES
  ('00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000031', '00000000-0000-4000-8000-000000000002', 'gestor_regional',           'active')
ON CONFLICT (id) DO NOTHING;
SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000004', true);
INSERT INTO membership (id, vt_identity_id, organization_id, role, status) VALUES
  ('00000000-0000-4000-8000-000000000014', '00000000-0000-4000-8000-000000000032', '00000000-0000-4000-8000-000000000004', 'representante_empresarial', 'active')
ON CONFLICT (id) DO NOTHING;
SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000005', true);
INSERT INTO membership (id, vt_identity_id, organization_id, role, status) VALUES
  ('00000000-0000-4000-8000-000000000015', '00000000-0000-4000-8000-000000000033', '00000000-0000-4000-8000-000000000005', 'gestor_institucional',      'active')
ON CONFLICT (id) DO NOTHING;
SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000006', true);
INSERT INTO membership (id, vt_identity_id, organization_id, role, status) VALUES
  ('00000000-0000-4000-8000-000000000017', '00000000-0000-4000-8000-000000000033', '00000000-0000-4000-8000-000000000006', 'gestor_regional',           'active')
ON CONFLICT (id) DO NOTHING;

-- ── FILAS ANTERIORES A LA REGLA DE #333 (I-4) ────────────────────────────────
--
-- Tres filas del corpus NO cumplen «rol y tipo de organización van atados» ni
-- «una necesidad la registra una empresa»:
--
--   · …016  María, representante_empresarial ACTIVA en la UnACh (universidad);
--   · …013  María, gestor_institucional REVOCADA en Consultora Andes (empresa).
--           Es el fixture de membresía revocada de C1 (data/roles.md §3);
--   · …051  la necesidad de la frambuesa, que es de la UnACh.
--
-- La migración 0085 impide CREAR filas así y NO corrige las que ya hay: se
-- listan y decide una persona. Eso es lo que tiene producción (medido el
-- 07-10-2026 sobre la copia del 01-10: una membresía activa
-- universidad/representante_empresarial, otra estado/gestor_institucional y 8
-- necesidades de organizaciones que no son empresa) y lo que ya tenía toda base
-- local sembrada antes de la 0085.
--
-- Se siembran para que un entorno nuevo tenga ESE MISMO legado: lo que hay que
-- poder comprobar aquí es qué pasa con él (la membresía …016 ya no ofrece ni
-- consigue registrar una necesidad; no se reactiva ni se traspasa; sigue
-- pudiendo revocarse), y eso no se mide sin una fila que no encaje.
--
-- CÓMO. Los dos disparadores de la 0085 se apagan SÓLO alrededor de estas tres
-- sentencias y se vuelven a encender en la misma transacción; el bloque del
-- final del archivo aborta si alguno quedó apagado. DISABLE TRIGGER exige ser
-- dueño de la tabla: el rol de la aplicación no puede hacerlo.
--
-- NO ES UN PATRÓN PARA COPIAR. Una fila NUEVA del corpus cumple la regla y va
-- arriba, con los disparadores encendidos. Si el dueño decide qué hacer con el
-- legado (corregirlo o retirarlo), este bloque se borra entero.
ALTER TABLE membership DISABLE TRIGGER membership_rol_corresponde_al_tipo;
ALTER TABLE need       DISABLE TRIGGER need_la_registra_una_empresa;

SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000001', true);
INSERT INTO membership (id, vt_identity_id, organization_id, role, status) VALUES
  ('00000000-0000-4000-8000-000000000016', '00000000-0000-4000-8000-000000000031', '00000000-0000-4000-8000-000000000001', 'representante_empresarial', 'active')
ON CONFLICT (id) DO NOTHING;
SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000003', true);
INSERT INTO membership (id, vt_identity_id, organization_id, role, status) VALUES
  ('00000000-0000-4000-8000-000000000013', '00000000-0000-4000-8000-000000000031', '00000000-0000-4000-8000-000000000003', 'gestor_institucional',      'revoked')
ON CONFLICT (id) DO NOTHING;

-- La necesidad LITERAL del arnés (mem-db.ts:65-67) que pertenece a la UnACh.
-- FORCE RLS aplica también al owner (0003): se fija vt.organization_id antes
-- del INSERT para satisfacer WITH CHECK dentro de esta transacción.
SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000001', true);
INSERT INTO need (id, organization_id, created_by, title, description, original_text, territory, status, visibility) VALUES
  ('00000000-0000-4000-8000-000000000051',
   '00000000-0000-4000-8000-000000000001',
   '00000000-0000-4000-8000-000000000031',
   'Pérdidas post-cosecha en productores de frambuesa',
   'Los productores pierden fruta porque no alcanzan a enfriarla ni a llevarla a tiempo al centro de acopio.',
   'Los productores pierden fruta porque no alcanzan a enfriarla ni a llevarla a tiempo al centro de acopio.',
   'San Carlos', 'draft', 'private')
ON CONFLICT (id) DO NOTHING;

ALTER TABLE membership ENABLE TRIGGER membership_rol_corresponde_al_tipo;
ALTER TABLE need       ENABLE TRIGGER need_la_registra_una_empresa;

-- ── Mandato del validador del piloto (#005, FR-007, Q2=A) ────────────────────
--
-- En el piloto valida sólo UNACH-VCM: la Secretaría Técnica no valida. El
-- mandato es UNA FILA de `canal_validador` (0122): cambiar el validador es
-- cambiar la fila, no el código. El seed la crea sobre la organización del
-- corpus (…001). En producción la fila la firma la plataforma cuando se
-- protocolice el piloto — el UUID de UNACH allá es otro y por eso esta fila
-- NO puede vivir en la migración.
INSERT INTO canal_validador (organization_id) VALUES
  ('00000000-0000-4000-8000-000000000001')
ON CONFLICT (organization_id) DO NOTHING;

-- ── La otra need LITERAL del arnés (mem-db.ts:65-67): de una empresa ─────────
-- Ésta cumple la regla y entra con el disparador encendido.
SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000004', true);
INSERT INTO need (id, organization_id, created_by, title, description, original_text, territory, status, visibility) VALUES
  ('00000000-0000-4000-8000-000000000052',
   '00000000-0000-4000-8000-000000000004',
   '00000000-0000-4000-8000-000000000032',
   'Trazabilidad de origen en miel',
   'Sólo Agrícola Las Vegas debe verla',
   'Sólo Agrícola Las Vegas debe verla',
   'Quillón', 'draft', 'private')
ON CONFLICT (id) DO NOTHING;

-- ── Catálogo de financiamiento M13 (VT-M13-RF-001 a RF-004) ──────────────────
-- Sin esto el módulo no se puede ENSEÑAR: toda pre-evaluación y toda postulación
-- cuelgan de una convocatoria, y hasta 0023 el catálogo sólo podía nacer dentro
-- de un archivo de test.
--
-- Estas tres tablas NO llevan organization_id ni RLS (0018): son catálogo común.
-- Por eso este bloque no necesita `set_config('vt.organization_id', ...)`, a
-- diferencia de las needs de arriba.
--
-- LAS URL ESTÁN COMPROBADAS, no copiadas de memoria. Se pidieron el 05-09-2026
-- siguiendo redirecciones y con User-Agent de navegador, y por eso este bloque
-- dice `www.corfo.gob.cl` y no `www.corfo.cl`: el segundo redirige al primero.
-- Dos cosas que enseñó esa comprobación y que conviene no olvidar:
--   · `https://anid.cl/concursos/fondef-idea/` devuelve HTTP 200 con el título
--     «Página no encontrada»: un 200 no prueba que la página exista. Se miró el
--     <title> de cada una.
--   · `https://www.corfo.gob.cl/sites/cpp/convocatorias` da 404; la buena es
--     `/sites/cpp/programasyconvocatorias/`.
--
-- CORFO y ANID entran como fuente y SIN instrumento a propósito. No es un
-- descuido: no se verificó una URL propia de ningún instrumento suyo, y RF-003
-- dice que una fila sin fuente comprobable es un rumor. Darlas de alta es
-- exactamente el trabajo que la pantalla /funding le deja a la Secretaría
-- Técnica, así que el seed las deja a medias a la vista.

-- Los nombres van COMPLETOS y no como sigla. Dos razones, y la segunda se
-- descubrió ejecutando: `funding_source.name` es UNIQUE, y
-- `db/tests/m13-preevaluacion-no-es-decision.sql` siembra su propia fila
-- llamada «CORFO». Con la sigla aquí, esa suite aborta en su PRIMER INSERT
-- —«duplicate key value violates unique constraint funding_source_name_key»— y
-- se lleva por delante sus doce comprobaciones. El nombre legal también es lo
-- correcto por sí solo: es lo que aparece en las bases de una convocatoria.
INSERT INTO funding_source (id, name, kind, official_url, verified_on) VALUES
  ('00000000-0000-4000-8000-000000000061', 'Corporación de Fomento de la Producción (CORFO)',   'estado', 'https://www.corfo.gob.cl/sites/cpp/', DATE '2026-09-05'),
  ('00000000-0000-4000-8000-000000000062', 'Agencia Nacional de Investigación y Desarrollo (ANID)', 'estado', 'https://anid.cl/',              DATE '2026-09-05'),
  ('00000000-0000-4000-8000-000000000063', 'Servicio de Cooperación Técnica (SERCOTEC)',        'estado', 'https://www.sercotec.cl/',            DATE '2026-09-05')
ON CONFLICT (id) DO NOTHING;

-- RF-002: el INSTRUMENTO es la figura permanente; la convocatoria es una
-- apertura concreta. «Capital Semilla» es lo primero.
INSERT INTO funding_instrument (id, source_id, name, description, official_url, verified_on) VALUES
  ('00000000-0000-4000-8000-000000000071',
   '00000000-0000-4000-8000-000000000063',
   'Capital Semilla',
   'Cofinanciamiento de Sercotec para poner en marcha un negocio. Es la figura permanente: cada apertura va como convocatoria aparte.',
   'https://www.sercotec.cl/programas/', DATE '2026-09-05')
ON CONFLICT (id) DO NOTHING;

-- La apertura concreta. `opens_on` y `closes_on` van en NULL A PROPÓSITO: no se
-- comprobó ninguna de las dos fechas, y una fecha de cierre inventada es
-- justamente el rumor que RF-003 persigue. Con las dos en NULL la convocatoria
-- sale igual en `GET /funding/calls?open=true` —la ventana no la excluye—, así
-- que el módulo se puede enseñar; y la fecha la pone la Secretaría Técnica desde
-- la pantalla el día que vaya a mirarla, que es lo que RF-001 le pide.
INSERT INTO funding_call (id, instrument_id, name, opens_on, closes_on, amount_max, currency, official_url, verified_on) VALUES
  ('00000000-0000-4000-8000-000000000081',
   '00000000-0000-4000-8000-000000000071',
   'Capital Semilla Economía Circular FNDR',
   NULL, NULL, NULL, 'CLP',
   'https://www.sercotec.cl/convocatoria/capital-semilla-economia-circular-fndr/', DATE '2026-09-05')
ON CONFLICT (id) DO NOTHING;

-- ── Postcondición del legado de #333 ─────────────────────────────────────────
-- El bloque «Filas anteriores a la regla» apagó dos disparadores. Si alguno
-- sigue apagado al llegar aquí, la semilla ABORTA y no deja nada: una base de
-- desarrollo con la segunda barrera de la 0085 apagada daría por buenas las
-- pruebas que la miden.
DO $$
DECLARE
  apagados text;
BEGIN
  SELECT string_agg(c.relname || '.' || t.tgname, ', ') INTO apagados
    FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
   WHERE t.tgname IN ('membership_rol_corresponde_al_tipo', 'need_la_registra_una_empresa')
     AND t.tgenabled <> 'O';
  IF apagados IS NOT NULL THEN
    RAISE EXCEPTION 'seed-dev: quedó apagado % (disparadores de la 0085)', apagados;
  END IF;
  IF (SELECT count(*) FROM pg_trigger
       WHERE tgname IN ('membership_rol_corresponde_al_tipo', 'need_la_registra_una_empresa')) <> 2 THEN
    RAISE EXCEPTION 'seed-dev: faltan los disparadores de la 0085; aplica las migraciones antes de sembrar';
  END IF;
END
$$;

COMMIT;

-- L-057 (concurrencia de sesiones): el mock OIDC circuló con dos variantes de
-- sub para Rodrigo/Carla (mock-oidc|user-… del seed original y google-oauth2|…
-- de la sesión paralela). Se registran ALIAS para que ambas resuelvan a la
-- misma vt_identity — solo dev; el provisioning canónico es T-10 (S-002).
INSERT INTO authentication_identity (id, vt_identity_id, provider, subject, email_verified) VALUES
  ('00000000-0000-4000-8000-000000000044', '00000000-0000-4000-8000-000000000032', 'google-oauth2', 'rodrigo', true),
  ('00000000-0000-4000-8000-000000000045', '00000000-0000-4000-8000-000000000033', 'google-oauth2', 'carla',   true)
ON CONFLICT (id) DO NOTHING;
