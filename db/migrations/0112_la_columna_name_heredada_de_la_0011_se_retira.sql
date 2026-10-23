-- 0112 (bis) — la columna `organization.name` heredada de la antigua 0011 se
--        retira. Hallazgo del ensayo del 23-10-2026 sobre una copia fiel de
--        producción, antes de liberar las retenidas.
--
-- Qué pasó. La `0011_organization_r3.sql` del 07-09 (L-084) añadía a
-- `organization` las columnas name, abbreviation, region, description y
-- updated_at. Esa migración salió del árbol; las otras cuatro columnas
-- volvieron por migraciones posteriores, `name` no. Producción la conserva:
-- es la única base donde existe. Nada la lee ni la escribe (ni el API, ni una
-- vista, ni una función, ni una restricción): el nombre de una organización es
-- `legal_name`.
--
-- Por qué ahora y por qué aquí. La 0113 termina con una postcondición que
-- exige que cada columna de `organization` esté declarada «de la ficha» o
-- «cerrada» —una columna sin clasificar es una columna que nadie sabe quién
-- escribe—, y en producción aborta con «columnas de organization sin
-- clasificar: name». El control tiene razón: la columna sobra. Esta migración
-- lleva el número 0112 para ordenar justo antes de la 0113 (el árbol ya repite
-- números: 0004 y 0005). En toda base que no sea producción no hace nada.
--
-- No pierde datos. Medido en la copia: 3 organizaciones, 1 con `name`, igual a
-- su `legal_name`. Si en el momento de aplicarla alguna fila tuviera un `name`
-- distinto de su `legal_name`, la migración aborta y lo dice, en vez de
-- borrarlo.
--
-- Sin `SET LOCAL row_security = off`: organization no lleva RLS (medido en la
-- copia de producción y en vt_dev), y esa sentencia, el día que la llevara
-- forzada, abortaría la migración en vez de ayudarla.

DO $$
DECLARE
  distintas integer;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_attribute
     WHERE attrelid = 'public.organization'::regclass
       AND attname = 'name' AND NOT attisdropped
  ) THEN
    RETURN;
  END IF;

  EXECUTE 'SELECT count(*) FROM public.organization
            WHERE name IS NOT NULL AND name IS DISTINCT FROM legal_name'
     INTO distintas;
  IF distintas > 0 THEN
    RAISE EXCEPTION '0112 bis: % organización(es) tienen un name distinto de su legal_name; no se borra. Decidir qué nombre vale antes de seguir.', distintas;
  END IF;

  ALTER TABLE public.organization DROP COLUMN name;
END
$$;
