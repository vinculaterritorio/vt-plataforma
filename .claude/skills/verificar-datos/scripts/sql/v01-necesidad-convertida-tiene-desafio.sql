-- contrato: toda necesidad `converted` tiene al menos un desafío que la cita
-- por qué: la conversión escribe las dos cosas en la misma transacción
--   (apps/api/src/modules/needs/need.service.ts, convertirEnDesafio). Una
--   convertida sin desafío es un dato roto o escrito a mano, y cuenta en M-05.
-- devuelve: nº de violaciones (se espera 0)
SELECT count(*)
  FROM need n
 WHERE n.status = 'converted'
   AND NOT EXISTS (SELECT 1 FROM challenge c WHERE c.need_id = n.id);
