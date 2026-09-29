-- V-04 · Fuga entre tenants en un objeto de `analytics`.
-- Variables: :rel (objeto de analytics con columna organization_id) y :org (el tenant A).
-- Como vt_app_runtime y con el tenant A fijado, cuenta lo que se ve de OTROS
-- tenants (debe ser 0) y lo que se ve del propio (el control: si nunca se ve
-- nada propio, la prueba es vacua). ROLLBACK siempre: no deja rastro.
BEGIN;
SET LOCAL ROLE vt_app_runtime;
SELECT set_config('vt.organization_id', :'org', true);
SELECT count(*) FILTER (WHERE organization_id IS DISTINCT FROM :'org'::uuid) AS ajenas,
       count(*) FILTER (WHERE organization_id = :'org'::uuid)                AS propias
  FROM analytics.:"rel";
ROLLBACK;
