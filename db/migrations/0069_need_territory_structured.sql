-- 0069_need_territory_structured.sql
-- Agregar campo commune_cut (CUT de la comuna) a need.
-- VT-06: Territorio estructurado usando CUT oficial (Codigo Unico Territorial).
-- La columna territory se mantiene por backward-compatibility por ahora.
-- Ejecutar como vt_migrator.

BEGIN;

-- Agregar columna nueva: CUT de la comuna (5 digitos, referencia oficial)
-- El CUT es el Codigo Unico Territorial del Estado (SUBDERE).
ALTER TABLE need
ADD COLUMN commune_cut text REFERENCES comuna(cut) ON DELETE SET NULL;

-- Migracion de datos: intentar mapear territorio anterior a comunas por nombre.
-- Busqueda case-insensitive por nombre de comuna.
-- Si no encuentra → queda NULL (requiere correccion manual o UI).
UPDATE need n
SET commune_cut = c.cut
FROM comuna c
WHERE n.territory IS NOT NULL
  AND LOWER(c.nombre) = LOWER(n.territorio);

-- Indice para queries rapidas (lookups por territorio)
CREATE INDEX ON need (commune_cut);

COMMIT;
