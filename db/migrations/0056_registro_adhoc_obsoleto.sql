-- 0056_registro_adhoc_obsoleto.sql
--
-- Dos registros de migraciones, y solo uno vivo (B-03 de #117).
--
-- ─────────────────────────────────────────────────────────────── QUE PASABA
--
-- Produccion conserva `vt_schema_migration(name, sha256, applied_at)`, creada a
-- mano durante la reconciliacion de L-112/L-113. Esta HUERFANA: nadie la lee ni
-- la escribe. Su unica mencion en todo el repositorio es un comentario en
-- `scripts/db-local.sh:81`. El unico escritor real es
-- `scripts/verificacion-autoritativa.sh:210`, que inserta en la canonica
-- `schema_migration` que creo la 0054.
--
-- El dano no es hoy, es cuando alguien la consulte. A partir de esta migracion
-- la ad-hoc dice de menos, asi que quien la mire concluira que produccion esta
-- atrasada y re-aplicara migraciones ya aplicadas. Y si compara su `sha256` con
-- el `sello` de la canonica dara por distinta una migracion identica: son
-- hashes de cosas distintas —`sha256` del contenido del fichero frente al del
-- blob en el indice de git— y nada lo advierte.
--
-- ────────────────────────────────────────────────────── POR QUE NO SE BORRA
--
-- Porque es el unico rastro de CUANDO se aplico cada migracion en produccion.
-- La canonica se sembro despues; sus `applied_at` no son los reales para lo
-- anterior a la 0054. Borrarla perderia esa datacion para siempre, y el coste
-- de conservarla es cero: una tabla que nadie consulta no molesta a nadie.
--
-- Lo que si hace falta es que lo DIGA. Un `COMMENT ON TABLE` sale en `\dt+`, en
-- cualquier cliente grafico y en la mayoria de las herramientas de esquema:
-- aparece justo donde va a mirar quien se este equivocando.
--
-- ─────────────────────────────────────────────────────────── POR QUE EL GUARD
--
-- `vt_schema_migration` NO existe en desarrollo: se creo solo en produccion, a
-- mano. Comprobado el 16-09-2026 contra `vt_dev`:
--   select to_regclass('vt_schema_migration') → NULL
-- Sin el `IF EXISTS` esta migracion fallaria en toda base que no sea produccion,
-- incluida la que `verify.sh` levanta desde cero para comprobar que el conjunto
-- aplica limpio. Una migracion que solo funciona en un sitio no es una
-- migracion.

DO $$
BEGIN
  IF to_regclass('public.vt_schema_migration') IS NOT NULL THEN
    COMMENT ON TABLE public.vt_schema_migration IS
      'OBSOLETA desde 2026-09-16 (#117, B-03). Registro ad-hoc creado a mano en '
      'la reconciliacion de produccion (L-112/L-113). Nadie la lee ni la escribe: '
      'el registro vivo es `schema_migration` (0054), que es el que actualiza '
      'scripts/verificacion-autoritativa.sh. NO COMPARAR su `sha256` con el '
      '`sello` de `schema_migration`: el primero es del contenido del fichero y '
      'el segundo del blob en el indice de git, asi que difieren para la MISMA '
      'migracion. Se conserva solo porque es el unico rastro de cuando se aplico '
      'cada migracion anterior a la 0054.';
  END IF;
END
$$;
