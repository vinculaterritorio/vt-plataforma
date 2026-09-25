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

-- Sin volcado. Medido el 25-09-2026: escribir el nombre «San Carlos» en esta
-- columna no guarda, y la columna ni siquiera está en vt_dev. El nombre sigue
-- en territory. commune_cut nace vacía.

COMMIT;
