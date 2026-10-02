-- 0079_tablas_de_plataforma_segunda_barrera.sql
-- #300 (P2, H-286-A): segunda barrera en la base para las tablas de plataforma.
--
-- DECISIÓN INTERINA del 02-10-2026, #300. La tomó el supervisor por orden del
-- dueño («decisiones en favor de la construcción de la plataforma»), eligiendo
-- la opción A de la issue: construir la barrera. El dueño puede ratificarla o
-- cambiarla. Cómo se revierte, al final de esta cabecera.
--
-- Requisitos: VT-SEC-IAM-001 (default deny), VT-SEC-IR-001 (registro de
-- incidentes), VT-M02-RF-002 (taxonomía común), VT-M10-RF-001 (definición
-- firmada de indicadores). ADR-042 (dos barreras), ADR-043 (FORCE también para
-- el dueño), ADR-077 (alcance de plataforma verificado por la base).
--
-- ─── EL HALLAZGO ────────────────────────────────────────────────────────────
-- QA de #286, 01-10-2026: `security_incident`, `capability_taxonomy` e
-- `indicator_definition` no tenían RLS y `vt_app_runtime` tiene INSERT y UPDATE
-- sobre las tres. Lo único que las protegía era el guard del API
-- (`@RequirePolicy("platform.admin")`): con el guard mutado, una sesión sin esa
-- capacidad creó un incidente. ADR-042 pide dos barreras y había una.
--
-- ─── QUÉ SE HACE ────────────────────────────────────────────────────────────
-- Las tres pasan a RLS habilitada y FORZADA, con políticas explícitas. La
-- autoridad es la que ya existe desde la 0075: `vt_alcance_de_plataforma()`,
-- verdadera sólo si el API declaró `vt.alcance = 'plataforma'` (lo fija
-- `withPlatformContext`, que `enPlataforma` usa tras el guard) Y la identidad
-- de `vt.identity_id` figura en `platform_admin` con la persona habilitada. El
-- GUC declara la intención; la capacidad la comprueba la base. Un GUC solo
-- sería un interruptor con otro nombre.
--
--   · `security_incident` — LEER, CREAR y ACTUALIZAR exigen la autoridad. Un
--     incidente es de la plataforma (0043): fuera de la administración de
--     plataforma no hay quien deba leerlo, y lleva texto libre por diseño.
--
--   · `capability_taxonomy` e `indicator_definition` — CREAR y ACTUALIZAR
--     exigen la autoridad. LEER queda abierto a cualquier transacción, y no es
--     un descuido: son CATÁLOGOS que el dominio consulta desde el contexto de
--     cualquier organización —clasificar un desafío o una capacidad, el
--     emparejamiento, pintar un indicador, registrar una medición, el historial
--     de un desafío— y desde rutas sin organización. Medido leyendo cada
--     consulta de `apps/api/src/modules`: cerrar la lectura dejaría sin
--     vocabulario a todo M02, M03, M04 y M10. No contienen datos de ninguna
--     organización; lo que el hallazgo describe es la ESCRITURA.
--
--   · Operación (`vt_migrator`) conserva el acceso completo, con política
--     propia y nombrada. Tampoco es un descuido, y es la decisión de esta
--     migración que más conviene revisar: con FORCE el dueño de la tabla queda
--     bajo RLS, y sin esta política dejaría de poder sembrar el catálogo de
--     indicadores (`scripts/db-local.sh seed` aplica
--     `db/seeds/indicadores-propuestos.sql` como `vt_migrator`), las
--     migraciones futuras no podrían añadir nodos al vocabulario, y las
--     pruebas del API no podrían preparar ni LIMPIAR sus datos —un DELETE sin
--     política no falla, borra cero filas, y la suite dejaría basura sin
--     avisar—. Es el mismo reparto que `platform_admin_pendiente` (0052): la
--     escribe operación con el migrador, el runtime no. La aplicación NUNCA se
--     conecta como `vt_migrator` (ADR-043; lo comprueba `roles-adr043.test.ts`),
--     así que la barrera que faltaba —la del rol de la aplicación— queda
--     entera. La alternativa más estricta es retirar esta política y que
--     operación declare la autoridad como cualquiera; exige reescribir los
--     fixtures de ocho ficheros de prueba y el sembrado. Queda escrita en el
--     informe de #300.
--
-- ─── LO QUE NO SE HACE ──────────────────────────────────────────────────────
-- Ni BYPASSRLS, ni SECURITY DEFINER (LEARN-040), ni cambios de GRANT:
-- `vt_app_runtime` conserva INSERT, SELECT y UPDATE y sigue sin DELETE. Los
-- permisos dicen QUÉ puede hacer el rol; las políticas, CUÁNDO.
-- `vt_alcance_de_plataforma()` no se toca.
--
-- ─── ESCRITURAS Y LECTURA ───────────────────────────────────────────────────
-- Un UPDATE con WHERE y un RETURNING exigen además que la fila pase una
-- política de SELECT. En `security_incident` la de lectura pide la misma
-- autoridad que la de escritura; en los catálogos la lectura está abierta. Las
-- claves foráneas no pasan por RLS: `capability.taxonomy_id`,
-- `challenge_taxonomy.taxonomy_id` e `indicator_measurement.definition_id`
-- siguen validándose igual.
--
-- ─── QUIÉN ESCRIBE HOY, MEDIDO ──────────────────────────────────────────────
-- Las siete rutas `platform.admin` de #286, todas por `enPlataforma`:
-- incidentes (declarar, listar, decidir notificación, cambiar estado),
-- taxonomía (crear nodo, mover nodo) y firma de una definición. Ningún otro
-- camino del API escribe estas tablas.
--
-- ─── ORDEN DE DESPLIEGUE ────────────────────────────────────────────────────
-- Esta migración exige un API que ya use `enPlataforma` en esas siete rutas
-- (#286, en `main` desde el 01-10-2026). Sobre un API anterior —que escribía
-- sin declarar el alcance—, declarar un incidente, crear un nodo o firmar un
-- indicador fallarían con «new row violates row-level security policy». Así
-- que: primero el API de #286, después esta migración.
--
-- ─── CÓMO SE REVIERTE ───────────────────────────────────────────────────────
-- Con otra migración (nunca editando ésta):
--   ALTER TABLE <tabla> NO FORCE ROW LEVEL SECURITY;
--   ALTER TABLE <tabla> DISABLE ROW LEVEL SECURITY;
-- para las tres, y las líneas correspondientes de `db/huella-rls.txt` de
-- vuelta a `|0|0`. Las políticas pueden quedarse: sin RLS habilitada no actúan.
--
-- Idempotente: ENABLE/FORCE lo son, y cada política va con DROP POLICY IF
-- EXISTS antes de su CREATE POLICY.

BEGIN;

-- ───────────────────────────────────────────────────────── security_incident
ALTER TABLE security_incident ENABLE ROW LEVEL SECURITY;
ALTER TABLE security_incident FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS security_incident_se_lee_en_plataforma ON security_incident;
CREATE POLICY security_incident_se_lee_en_plataforma ON security_incident
  FOR SELECT USING (vt_alcance_de_plataforma());

DROP POLICY IF EXISTS security_incident_se_declara_en_plataforma ON security_incident;
CREATE POLICY security_incident_se_declara_en_plataforma ON security_incident
  FOR INSERT WITH CHECK (vt_alcance_de_plataforma());

DROP POLICY IF EXISTS security_incident_se_actualiza_en_plataforma ON security_incident;
CREATE POLICY security_incident_se_actualiza_en_plataforma ON security_incident
  FOR UPDATE USING (vt_alcance_de_plataforma()) WITH CHECK (vt_alcance_de_plataforma());

DROP POLICY IF EXISTS security_incident_lo_opera_el_migrador ON security_incident;
CREATE POLICY security_incident_lo_opera_el_migrador ON security_incident
  FOR ALL TO vt_migrator USING (true) WITH CHECK (true);

COMMENT ON TABLE security_incident IS
  'Incidentes de seguridad de la PLATAFORMA (VT-SEC-IR-001, 0043). RLS forzada desde la 0079 '
  '(#300, interina): el rol de la aplicación sólo los lee, declara y actualiza con el alcance '
  'de plataforma verificado contra platform_admin (vt_alcance_de_plataforma, ADR-077). '
  'Operación (vt_migrator) conserva el acceso con política propia. Sin DELETE desde runtime.';

-- ─────────────────────────────────────────────────────── capability_taxonomy
ALTER TABLE capability_taxonomy ENABLE ROW LEVEL SECURITY;
ALTER TABLE capability_taxonomy FORCE  ROW LEVEL SECURITY;

-- Catálogo: lo lee cualquier contexto. Ver la cabecera.
DROP POLICY IF EXISTS capability_taxonomy_la_lee_cualquiera ON capability_taxonomy;
CREATE POLICY capability_taxonomy_la_lee_cualquiera ON capability_taxonomy
  FOR SELECT USING (true);

DROP POLICY IF EXISTS capability_taxonomy_se_crea_en_plataforma ON capability_taxonomy;
CREATE POLICY capability_taxonomy_se_crea_en_plataforma ON capability_taxonomy
  FOR INSERT WITH CHECK (vt_alcance_de_plataforma());

DROP POLICY IF EXISTS capability_taxonomy_se_cambia_en_plataforma ON capability_taxonomy;
CREATE POLICY capability_taxonomy_se_cambia_en_plataforma ON capability_taxonomy
  FOR UPDATE USING (vt_alcance_de_plataforma()) WITH CHECK (vt_alcance_de_plataforma());

DROP POLICY IF EXISTS capability_taxonomy_la_opera_el_migrador ON capability_taxonomy;
CREATE POLICY capability_taxonomy_la_opera_el_migrador ON capability_taxonomy
  FOR ALL TO vt_migrator USING (true) WITH CHECK (true);

COMMENT ON TABLE capability_taxonomy IS
  'Vocabulario común de capacidades y desafíos (VT-M02-RF-002, 0013). RLS forzada desde la '
  '0079 (#300, interina): se LEE desde cualquier contexto —es catálogo— y sólo se crea o '
  'cambia con el alcance de plataforma verificado contra platform_admin. Operación '
  '(vt_migrator) conserva el acceso con política propia.';

-- ────────────────────────────────────────────────────── indicator_definition
ALTER TABLE indicator_definition ENABLE ROW LEVEL SECURITY;
ALTER TABLE indicator_definition FORCE  ROW LEVEL SECURITY;

-- Catálogo: lo lee cualquier contexto. Ver la cabecera.
DROP POLICY IF EXISTS indicator_definition_la_lee_cualquiera ON indicator_definition;
CREATE POLICY indicator_definition_la_lee_cualquiera ON indicator_definition
  FOR SELECT USING (true);

DROP POLICY IF EXISTS indicator_definition_se_crea_en_plataforma ON indicator_definition;
CREATE POLICY indicator_definition_se_crea_en_plataforma ON indicator_definition
  FOR INSERT WITH CHECK (vt_alcance_de_plataforma());

DROP POLICY IF EXISTS indicator_definition_se_cambia_en_plataforma ON indicator_definition;
CREATE POLICY indicator_definition_se_cambia_en_plataforma ON indicator_definition
  FOR UPDATE USING (vt_alcance_de_plataforma()) WITH CHECK (vt_alcance_de_plataforma());

DROP POLICY IF EXISTS indicator_definition_la_opera_el_migrador ON indicator_definition;
CREATE POLICY indicator_definition_la_opera_el_migrador ON indicator_definition
  FOR ALL TO vt_migrator USING (true) WITH CHECK (true);

COMMENT ON TABLE indicator_definition IS
  'Definiciones de indicador (VT-M10-RF-001, 0015). RLS forzada desde la 0079 (#300, '
  'interina): se LEE desde cualquier contexto —es catálogo— y sólo se crea, firma o cambia '
  'con el alcance de plataforma verificado contra platform_admin. Operación (vt_migrator) '
  'conserva el acceso con política propia.';

COMMIT;
