-- Migración 0072: retira las tablas del M10 falso (0066 y 0067).
--
-- Decisión del dueño del 28-09-2026 (#257). 0066 y 0067 crearon `metrics_fact`
-- y `metric_aggregates` para un controlador (`/api/v1/metrics`) que devolvía
-- cifras fijas. Las tablas tenían RLS sin FORCE, nunca se sellaron y nada del
-- producto las leía. El M10 real vive en `indicator_definition`,
-- `indicator_measurement` y el snapshot; no se toca.
--
-- Los ficheros 0066 y 0067 salen del repositorio. Esta migración deja igual a
-- cualquier base que llegara a aplicarlos:
--
--  · DROP sin CASCADE: nada depende de estas tablas. Si algo dependiera, que
--    falle en voz alta en vez de arrastrarlo en silencio.
--  · 0066 y 0067 escribían su PROPIO recibo en `schema_migration` con sello
--    '0'. Con los ficheros fuera, `scripts/migrar.mjs` se niega a seguir ante
--    un recibo sin fichero, así que se borran aquí. Sólo esos dos y sólo con
--    sello '0': un recibo con sello real lo escribió quien aplicó, y ése no se
--    toca.
--
-- En una base que nunca los tuvo, no hace nada.

BEGIN;

DROP TABLE IF EXISTS metric_aggregates;
DROP TABLE IF EXISTS metrics_fact;

DELETE FROM schema_migration
 WHERE nombre IN ('0066_metrics_fact.sql', '0067_metric_aggregates.sql')
   AND sello = '0';

COMMIT;
