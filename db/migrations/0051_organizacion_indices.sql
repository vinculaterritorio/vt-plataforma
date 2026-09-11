-- 0051_organizacion_indices.sql
--
-- Lo único que valía la pena del `0011_organization_r3.sql` de `origin/main`.
--
-- Esa migración se rechaza entera —el porqué está en
-- `docs/corridas/2026-09-10-reconciliacion-migraciones.md`— porque duplica la
-- `0050` con tres decisiones peores: añade `name` al lado de `legal_name`, exige
-- que la sigla tenga entre 2 y 4 caracteres (rechazaría «UnACh»), y no tiene ni
-- `email` ni `website`.
--
-- Pero traía dos cosas que esta rama no tenía y que sí son buenas ideas:
--
--   · La sigla es única. Dos organizaciones con la misma sigla en un selector
--     son indistinguibles para quien elige, y elegir la equivocada asigna
--     trabajo a la institución que no era.
--   · La región se consulta para filtrar, y sin índice eso es un recorrido
--     completo de la tabla cada vez.
--
-- El índice de la sigla es PARCIAL (`WHERE ... IS NOT NULL`) a propósito: sin
-- eso, una segunda organización sin sigla chocaría contra la primera, y quedarse
-- sin poder crear organizaciones por no haberles puesto sigla sería un defecto
-- peor que el que se arregla.

BEGIN;

CREATE UNIQUE INDEX IF NOT EXISTS organizacion_sigla_unica
  ON organization (abbreviation)
  WHERE abbreviation IS NOT NULL;

CREATE INDEX IF NOT EXISTS organizacion_region
  ON organization (region);

COMMIT;
