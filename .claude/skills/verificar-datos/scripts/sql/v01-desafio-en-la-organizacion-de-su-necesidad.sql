-- contrato: un desafío nacido de una necesidad pertenece a la MISMA organización
-- por qué: `challenge.need_id` tiene una FK simple, no compuesta con
--   `organization_id`, así que el motor no lo impide. Un par cruzado mezclaría
--   dos tenants en M-05 y M-06.
-- devuelve: nº de violaciones (se espera 0)
SELECT count(*)
  FROM challenge c
  JOIN need n ON n.id = c.need_id
 WHERE c.organization_id <> n.organization_id;
