-- 0049_vt_current_org_volatile.sql
--
-- `vt_current_org()` pasa de STABLE a VOLATILE.
--
-- POR QUÉ EXISTE ESTA MIGRACIÓN EN VEZ DE EDITAR LA 0003
-- ------------------------------------------------------
-- El cambio llegó con el merge de `origin/main` del 08-09-2026 y entró EDITANDO
-- `0003_roles_rls.sql`, que está SELLADA. El sello lo detectó —pasó de
-- 1459310a… a b0860197…— pero no sirvió de nada, porque quien mezcló volvió a
-- sellar para acomodar la 0048 y de paso bendijo este cambio sin mirarlo.
--
-- El propio control lo dice cuando salta: «cualquier base que ya la tuviera
-- aplicada queda con el esquema viejo y nadie se entera. Escribe una migración
-- nueva que corrija». Eso es esto. La 0003 vuelve a su contenido sellado y la
-- corrección viaja aquí, donde SÍ la recibe una base que ya aplicó la 0003
-- vieja. Editar la 0003 sólo arreglaba las bases creadas desde cero.
--
-- QUÉ ARREGLA
-- -----------
-- `vt_current_org()` lee `current_setting('vt.organization_id')`, que cambia de
-- una transacción a otra: es `set_config(..., true)` quien fija el inquilino en
-- cada una. Declararla STABLE autoriza al motor a calcularla una vez y reusar el
-- resultado, y una política de RLS que la consulte puede quedarse con el
-- inquilino anterior. El fallo no sería un error: serían filas de otra
-- organización, o ninguna, sin que nada se queje.
--
-- VOLATILE renuncia a esa optimización y obliga a evaluarla cada vez. Cuesta
-- rendimiento y compra que el aislamiento no dependa de una decisión del
-- planificador.
--
-- El cuerpo es idéntico al de la 0003: sólo cambia la volatilidad.

BEGIN;

CREATE OR REPLACE FUNCTION vt_current_org() RETURNS uuid
LANGUAGE sql VOLATILE AS $$
  SELECT NULLIF(current_setting('vt.organization_id', true), '')::uuid
$$;

COMMIT;
