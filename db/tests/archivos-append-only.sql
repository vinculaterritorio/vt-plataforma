-- El historial de archivos NO se puede reescribir.
--
-- Cubre la parte de VERSIONES del requisito P0 de almacenamiento. Su
-- identificador NO se escribe aquí a propósito: el barrido de trazabilidad
-- cuenta como cita cualquier mención, y ese requisito pide además abstracción y
-- cifrado, que NO están. Nombrarlo lo daría por cerrado. El enlace vive en
-- `scripts/trazabilidad-declarada.mjs`, que es donde dice qué falta.
--
-- ─────────────────────────────────────────────────────── QUÉ SOSTIENE ESTO
--
-- `file_asset` no tiene columna de versión, y la ausencia es la decisión (0017):
-- la tabla es APPEND-ONLY, así que cada carga se conserva y **el orden por fecha
-- ES el historial**. Un número de versión que nadie sabe cómo rellenar produce
-- una columna llena de unos.
--
-- Ese modelo entero descansa en UNA cosa: que `vt_app_runtime` tenga concedidos
-- sólo `INSERT` y `SELECT`. Medido el 21-09-2026, los tiene. Lo que no había era
-- nada que lo comprobara: una migración futura con un `GRANT UPDATE` volvería el
-- historial reescribible y ninguna puerta se pondría roja.
--
-- ──────────────────────────────── UN GRANT QUE FALTA GRITA; UNA POLÍTICA CALLA
--
-- Conviene no confundirlo con el otro mecanismo de esta base. RLS **esconde**:
-- un DELETE sin inquilino no se rechaza, no encuentra filas y devuelve cero. Un
-- permiso que no está **rechaza**: «permission denied for table». Por eso los
-- dos ataques de abajo son «DEBE FALLAR» y no «DEBE FALLAR EN SILENCIO».
-- Para el juez de la puerta (#361): los casos que esta suite da hoy, como mínimo.
-- juez: al menos 7 PASA
\set ON_ERROR_STOP off
-- #333 (0085): la organización de esta suite es una EMPRESA (Agrícola Las
-- Vegas) y quien sube es su representante. Hasta el 07-10-2026 era la UnACh,
-- pero el archivo cuelga de una necesidad y una necesidad nueva sólo la
-- registra una empresa. A lo que se mide —que el historial de archivos no se
-- reescribe— le da igual de quién sea.
\set EMPRESA '00000000-0000-4000-8000-000000000004'
\set IDENT '00000000-0000-4000-8000-000000000032'
BEGIN;
SET LOCAL ROLE vt_app_runtime;
SELECT set_config('vt.organization_id', :'EMPRESA', true);

INSERT INTO need (id, organization_id, created_by, title, original_text)
VALUES ('a9991111-0000-4000-8000-000000000001', :'EMPRESA', :'IDENT', 'n', 't');

\echo '=== (1) EL LADO QUE DEBE PASAR: se sube una primera versión ==='
INSERT INTO file_asset (id, organization_id, need_id, uploaded_by, file_name, mime_type, size_bytes, content)
VALUES ('f0001111-0000-4000-8000-000000000001', :'EMPRESA', 'a9991111-0000-4000-8000-000000000001',
        :'IDENT', 'convenio.md', 'text/markdown', 3, '\x616263');

\echo ''
\echo '=== (2) EL LADO QUE DEBE PASAR: la segunda carga NO reemplaza a la primera ==='
INSERT INTO file_asset (id, organization_id, need_id, uploaded_by, file_name, mime_type, size_bytes, content)
VALUES ('f0001111-0000-4000-8000-000000000002', :'EMPRESA', 'a9991111-0000-4000-8000-000000000001',
        :'IDENT', 'convenio.md', 'text/markdown', 3, '\x646566');
SELECT CASE WHEN count(*) = 2 THEN 'PASA STO-001-el-historial-se-acumula'
            ELSE 'FALLA STO-001-el-historial-se-acumula: quedan ' || count(*)::text || ' de 2' END AS veredicto
  FROM file_asset WHERE need_id = 'a9991111-0000-4000-8000-000000000001';
\echo '     ^ mismo nombre de archivo, dos filas: el orden por fecha es el historial'

\echo ''
\echo '=== (3) DEBE FALLAR: reescribir el contenido de una carga anterior ==='
SAVEPOINT a;
UPDATE file_asset SET content = '\x000000'
 WHERE id = 'f0001111-0000-4000-8000-000000000001';
\echo '     ^ debe fallar: vt_app_runtime no tiene UPDATE sobre file_asset'
ROLLBACK TO a;

\echo ''
\echo '=== (4) DEBE FALLAR: borrar una carga para que no quede rastro ==='
SAVEPOINT b;
DELETE FROM file_asset WHERE id = 'f0001111-0000-4000-8000-000000000001';
\echo '     ^ debe fallar: vt_app_runtime no tiene DELETE sobre file_asset'
ROLLBACK TO b;

\echo ''
/*
 * (5) LA MISMA PROPIEDAD, MIRADA DIRECTAMENTE — y no sobra con (3) y (4).
 *
 * Aquí había otro caso: contar que tras los dos ataques seguían las dos filas.
 * Era VACUO por construcción, y lo descubrí escribiéndolo: el `ROLLBACK TO`
 * deshace el ataque tanto si el motor lo rechazó como si lo ejecutó, así que el
 * conteo daba 2 siempre. Una aserción que no puede fallar es adorno con forma
 * de prueba.
 *
 * Esto sí puede: le pregunta al catálogo qué permisos tiene el rol. Un
 * `GRANT UPDATE` en una migración futura lo pone rojo aunque nadie vuelva a
 * intentar el ataque, y eso es lo que protege el modelo de versiones.
 */
\echo '=== (5) EL LADO QUE DEBE PASAR: el rol no TIENE update ni delete ==='
SELECT CASE WHEN count(*) = 0 THEN 'PASA STO-001-sin-update-ni-delete'
            ELSE 'FALLA STO-001-sin-update-ni-delete: vt_app_runtime tiene '
                 || string_agg(privilege_type, ', ' ORDER BY privilege_type) END AS veredicto
  FROM information_schema.role_table_grants
 WHERE table_name = 'file_asset'
   AND grantee = 'vt_app_runtime'
   AND privilege_type IN ('UPDATE', 'DELETE');

ROLLBACK;
