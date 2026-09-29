-- contrato: no hay dos organizaciones con el mismo nombre normalizado
-- por qué: unicidad. Dos filas para la misma institución parten sus
--   necesidades en dos actores y rompen cualquier conteo por organización.
--   Si una coincidencia es legítima, se revisa a mano: el contrato no se afloja.
-- devuelve: nº de nombres repetidos (se espera 0)
SELECT count(*)
  FROM (SELECT lower(btrim(legal_name))
          FROM organization
         GROUP BY 1
        HAVING count(*) > 1) repetidos;
