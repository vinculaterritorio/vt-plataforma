-- Reconciliación: llevar una base de la línea de `origin/main` a la de
-- `diseno/direccion-a` SIN perder datos.
--
-- 11-09-2026.
--
-- PARA QUÉ
-- --------
-- La base de producción se construyó con las 12 migraciones de `origin/main`.
-- Esta rama va por 45 y comparten sólo las diez primeras. Aplicar la línea de
-- aquí encima de aquélla NO funciona tal cual, y este guion quita exactamente
-- los tres estorbos —ni uno más—, para poder aplicar el resto.
--
-- NO ES UNA MIGRACIÓN y por eso no lleva número: corre ANTES que ellas, una vez,
-- y sólo sobre una base que venga de `origin/main`. Sobre una base de esta línea
-- no hace nada (todo va con IF EXISTS).
--
-- NO BORRA NINGÚN DATO. Se conserva hasta la columna `name`, que este código no
-- usa: quitarla sería tirar lo que alguien escribió allá.
--
-- CÓMO SE MIDIÓ
-- -------------
-- No se dedujo leyendo. Se levantó una base vacía, se le aplicaron las 12
-- migraciones de `origin/main`, y encima se corrió la línea entera de esta rama
-- anotando qué fallaba. De 36 migraciones, falló UNA. Los otros dos estorbos no
-- hacen fallar ninguna migración: dejan la base aceptando el esquema y
-- rechazando datos válidos, que es peor porque no se ve hasta que alguien usa
-- la aplicación.

BEGIN;

-- ---------------------------------------------------------------- ESTORBO 1
-- `organization_name_not_empty` ROMPE EL ALTA DE ORGANIZACIONES.
--
-- `origin/main` añadió la columna `name` al lado de `legal_name` y un CHECK que
-- exige que no esté vacía. El código de esta rama inserta `legal_name` y `kind`
-- y nunca escribe `name`, así que `length(COALESCE(NULL,'')) > 0` es falso y el
-- INSERT rebota.
--
-- Medido: `POST /admin/organizations` contra el esquema de `origin/main` da
-- ERROR organization_name_not_empty; contra el de esta rama, funciona. Es un
-- defecto que no se ve hasta que alguien intenta crear una organización EN
-- PRODUCCIÓN.
--
-- Se quita el CHECK, no la columna: los datos de `name` se quedan donde están.
ALTER TABLE organization DROP CONSTRAINT IF EXISTS organization_name_not_empty;

-- ---------------------------------------------------------------- ESTORBO 2
-- `organization_abbreviation_length` RECHAZA SIGLAS REALES.
--
-- Exige entre 2 y 4 caracteres. «UnACh» tiene cinco. La `0050` de esta rama
-- declara su propio CHECK —1 a 32— y los dos CONVIVEN: una sigla tiene que
-- cumplir ambos, así que manda el más estrecho y la sigla de la Universidad
-- Adventista de Chile no se puede guardar.
--
-- Medido: con las dos líneas aplicadas, insertar «UnACh» da ERROR
-- organization_abbreviation_length. La migración no falló; sólo dejó la base
-- rechazando un dato correcto.
ALTER TABLE organization DROP CONSTRAINT IF EXISTS organization_abbreviation_length;

-- ---------------------------------------------------------------- ESTORBO 3
-- Índices duplicados.
--
-- La `0051` de esta rama crea `organizacion_sigla_unica` y `organizacion_region`.
-- Los de `origin/main` hacen lo mismo con otro nombre. Dos índices iguales no
-- rompen nada: cuestan escritura en cada INSERT y confunden a quien mire el
-- esquema y no sepa cuál manda.
--
-- El de `name` NO se toca: esa columna se conserva, y su índice con ella.
DROP INDEX IF EXISTS idx_organization_abbreviation_unique;
DROP INDEX IF EXISTS idx_organization_region;

COMMIT;

-- ---------------------------------------------------------------------------
-- Y UNA MIGRACIÓN QUE HAY QUE SALTAR, QUE NO SE ARREGLA AQUÍ
-- ---------------------------------------------------------------------------
--
-- `0048_bloqueo_optimista_y_ultimo_contexto.sql` es la ÚNICA que falla sobre
-- una base de `origin/main`, porque su `0012_optimistic_lock_and_preferences`
-- ya añadió esas columnas:
--
--     column "last_organization_id" of relation "membership" already exists
--
-- Se comprobó que son las mismas, no parecidas:
--
--     membership   last_organization_id:uuid  last_used_at:timestamptz   IGUALES
--     need         version:integer                                       IGUALES
--     challenge    version:integer                                       IGUALES
--
-- Así que saltarla deja el MISMO esquema. No se toca la `0048` —está sellada, y
-- editar una migración sellada es el defecto que la `0049` existe para
-- corregir—: se salta al aplicar, y queda escrito aquí por qué.
--
-- El procedimiento completo está en
-- `docs/corridas/2026-09-10-reconciliacion-migraciones.md`.
