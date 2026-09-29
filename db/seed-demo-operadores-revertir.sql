-- =============================================================================
-- Deshace `db/seed-demo-operadores.sql`. Nada más.
--
-- Existe porque una semilla que se corre en PRODUCCIÓN y no se sabe deshacer no
-- es una semilla, es un cambio permanente disfrazado. Y porque la vuelta atrás
-- hay que escribirla y PROBARLA antes de necesitarla, no durante.
--
-- ─────────────────────────────────────────────────────── QUÉ BORRA Y QUÉ NO
--
-- BORRA sólo filas cuyo identificador empieza por `de300000` —el prefijo que la
-- semilla pone a todo lo que crea— y las membresías que apuntan a las dos
-- organizaciones de demostración. Ni una fila preexistente lleva ese prefijo:
-- se comprobó contra producción el 14-09-2026.
--
-- NO BORRA, nunca:
--   · Identidades ni personas. Las escribe el login de Google y no son de nadie
--     más. Borrar una deja huérfano todo lo que esa persona haya creado.
--   · El contenido real de `Cibersecurity For All Spa` (sus cuatro necesidades y
--     cuatro desafíos), ni la membresía real de Cristóbal en esa empresa.
--   · Las filas de `platform_admin`. La capacidad ya concedida se revoca a mano
--     y con intención; que la retirase un script de limpieza sería una sorpresa
--     desagradable en mitad de una demostración.
--
-- Sí limpia `platform_admin_pendiente` de los otorgamientos que la semilla
-- escribió y que NADIE ha consumido todavía (`concedida_a IS NULL`). Un
-- otorgamiento ya consumido se deja: es historia de lo que pasó.
--
-- El orden importa: desafíos antes que necesidades (clave foránea `need_id`),
-- y contenido antes que organizaciones.
-- =============================================================================

\if :{?correo_a}
\else
  \echo 'FALTA -v correo_a=... -v correo_b=... -v correo_c=...'
  \quit
\endif

BEGIN;

--
-- CONTENIDO — bajo contexto de inquilino, organización por organización.
--
-- Un `DELETE FROM need WHERE id LIKE 'de300000%'` a secas borra CERO filas:
-- `need` y `challenge` tienen RLS FORZADA y, sin `vt.organization_id`, la
-- política no deja ver —ni borrar— nada. No falla: informa «DELETE 0» y sigue.
-- Después el borrado de `organization` muere por clave foránea señalando filas
-- que uno cree haber borrado. Medido al probar esta reversión el 14-09-2026;
-- por eso se prueba.
--
-- Se recorren TODAS las organizaciones y no sólo las de demostración: el bloque
-- 6 de la semilla mete dos necesidades en la empresa que ya existía, y ésas
-- también llevan el prefijo y también tienen que irse.
--
DO $limpieza$
DECLARE
  org record;
BEGIN
  FOR org IN SELECT id FROM organization LOOP
    PERFORM set_config('vt.organization_id', org.id::text, true);
    -- El orden lo manda el grafo de claves foráneas: `project.challenge_id`
    -- apunta a `challenge`, y `challenge.need_id` a `need`.
    DELETE FROM project    WHERE id::text LIKE 'de300000%';
    DELETE FROM agreement  WHERE id::text LIKE 'de300000%';
    DELETE FROM capability WHERE id::text LIKE 'de300000%';
    DELETE FROM challenge  WHERE id::text LIKE 'de300000%';
    DELETE FROM need       WHERE id::text LIKE 'de300000%';
  END LOOP;
END
$limpieza$;

-- Las membresías hacia las organizaciones de demostración. Se identifican por la
-- ORGANIZACIÓN y no por el prefijo, porque su propio `id` lo genera la base.
-- Desde 0073 (#254) `membership` también tiene RLS forzada: sin contexto este
-- DELETE borraría cero filas en silencio, igual que el de `need` de arriba.
SELECT set_config('vt.organization_id', 'de300000-0000-4000-8000-000000000001', true);
DELETE FROM membership WHERE organization_id = 'de300000-0000-4000-8000-000000000001';
SELECT set_config('vt.organization_id', 'de300000-0000-4000-8000-000000000002', true);
DELETE FROM membership WHERE organization_id = 'de300000-0000-4000-8000-000000000002';

-- Y las organizaciones, ya vacías.
DELETE FROM organization WHERE id::text LIKE 'de300000%';

-- Otorgamientos pendientes SIN consumir. Los consumidos son historia.
-- Los correos entran por parámetro, igual que en la semilla: la migración 0052
-- dice que no viven en el código y una reversión no es excusa para saltárselo.
DELETE FROM platform_admin_pendiente
 WHERE concedida_a IS NULL
   AND email IN (lower(btrim(:'correo_a')),
                 lower(btrim(:'correo_b')),
                 lower(btrim(:'correo_c')));

COMMIT;

\echo ''
\echo '── Lo que quedó del prefijo de demostración (debe ser 0, 0, 0) ──'
-- `need`, `challenge`, `capability`, `project` y `agreement` no se cuentan aquí:
-- con RLS forzada y sin contexto devuelven 0 siempre, y un 0 que no significa
-- nada es peor que no mirar. Lo que queda de ellas se comprueba volviendo a
-- correr el bloque de arriba: si borró algo, es que quedaba.
SELECT (SELECT count(*) FROM organization WHERE id::text LIKE 'de300000%') AS organizaciones,
       (SELECT count(*) FROM membership
         WHERE organization_id::text LIKE 'de300000%')                     AS membresias,
       (SELECT count(*) FROM platform_admin_pendiente
         WHERE concedida_a IS NULL)                                        AS otorgamientos_sin_consumir;
