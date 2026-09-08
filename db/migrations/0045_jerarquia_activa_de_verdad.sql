-- =============================================================================
-- 0045 — Una unidad activa no cuelga de una desactivada.
--
-- CORRECCIÓN de la migración 0038, encontrada por una revisión adversarial el
-- 07-09-2026. La 0038 dice, en su cabecera, que las cinco reglas de VT-US-0013
-- se imponen «aquí, en el motor, y no en un servicio: un servicio se esquiva
-- llamando a otro». La cuarta no estaba.
--
-- ------------------------------------------------------------- LO QUE FALTABA
--
-- El trigger `unit_desactivar_dice_de_las_hijas` sólo mira la transición
-- active -> inactive de LA PROPIA fila. Nadie miraba nunca el estado del PADRE.
-- Reproducido como vt_app_runtime:
--
--     UPDATE unit SET status='inactive' WHERE id=FACULTAD;  -- ERROR, correcto
--     UPDATE unit SET status='inactive' WHERE id=DEPTO;     -- UPDATE 1
--     UPDATE unit SET status='inactive' WHERE id=FACULTAD;  -- UPDATE 1
--     UPDATE unit SET status='active'   WHERE id=DEPTO;     -- UPDATE 1  <-- nadie protesta
--
-- Y colgar una hija NUEVA de un padre apagado también entraba:
--
--     INSERT INTO unit (organization_id, parent_id, name) VALUES (..., FACULTAD, ...);
--     -- INSERT 0 1
--
-- El invariante que la regla 4 existe para establecer lo sostenía UNA línea de
-- `unit.service.ts`, y el encabezado de ese mismo archivo afirmaba lo contrario:
-- «Aquí no vive ninguna de las cinco reglas. Están en el motor».
--
-- ---------------------------------------------- POR QUÉ NO ERA EXPLOTABLE HOY
--
-- Y conviene decirlo para no inflar la gravedad: no hay ruta HTTP de
-- reactivación de unidades, así que por la API no se llegaba. Lo que costaba era
-- el día siguiente: `units/:id/actions/reactivate` es el gemelo natural de
-- `deactivate` —`membership` ya lo tiene— y el día que alguien lo escriba, o
-- corra un importador, o entre por psql, el árbol queda con ramas activas
-- colgando de nodos apagados y **sin un solo error**. Que es exactamente el
-- fallo silencioso que la regla 4 se escribió para impedir.
--
-- --------------------------------------------------- POR QUÉ UN TRIGGER Y NO UN CHECK
--
-- Un CHECK sólo ve la fila que se escribe, y esto es una relación entre dos:
-- hay que mirar al padre. Va BEFORE INSERT OR UPDATE porque las dos puertas
-- estaban abiertas, no sólo la de reactivar.
--
-- Ejecutar como vt_migrator.
-- =============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION unit_no_cuelga_de_una_apagada()
RETURNS trigger
LANGUAGE plpgsql
AS $fn$
DECLARE
  estado_del_padre text;
  nombre_del_padre text;
BEGIN
  -- Sólo interesa lo que queda ACTIVO colgando de alguien. Desactivar ya lo
  -- vigila el trigger de la 0038, y desactivar una hija bajo un padre apagado
  -- es justo lo que hay que poder hacer para ordenar el árbol.
  IF NEW.status <> 'active' OR NEW.parent_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT status, name INTO estado_del_padre, nombre_del_padre
    FROM unit WHERE id = NEW.parent_id;

  IF estado_del_padre = 'inactive' THEN
    RAISE EXCEPTION 'No cuelga una unidad activa de una desactivada: reactiva antes "%"', nombre_del_padre
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS unit_no_cuelga_de_apagada ON unit;
CREATE TRIGGER unit_no_cuelga_de_apagada
  BEFORE INSERT OR UPDATE ON unit
  FOR EACH ROW EXECUTE FUNCTION unit_no_cuelga_de_una_apagada();

-- ---------------------------------------------------------------- EL PREFLIGHT
--
-- Un `SELECT` dentro de una migración NO ve nada: las aplica vt_migrator y `unit`
-- lleva FORCE RLS, así que devuelve cero filas sin error. Está escrito en la
-- 0036 de este repositorio.
--
-- La forma que usa la 0036 —poner un CHECK y quitarlo, porque validarlo recorre
-- la tabla entera— **aquí no vale**: esto es una relación entre dos filas y
-- PostgreSQL no admite subconsultas en un CHECK. Medido al escribir esta
-- migración: «cannot use subquery in check constraint».
--
-- Así que se recorre organización por organización poniendo el tenant, que es la
-- única forma honesta de mirar una tabla con FORCE RLS sin ser superusuario.
-- `organization` no lleva RLS —comprobado: relrowsecurity = f— así que el bucle
-- las ve todas.
--
-- Si esta migración se cae aquí, hay unidades activas bajo padres apagados de
-- antes. Se arreglan a mano —reactivando el padre o desactivando la hija— y se
-- vuelve a aplicar; no se relaja la comprobación.
DO $preflight$
DECLARE
  org record;
  malas integer;
  ejemplo text;
BEGIN
  FOR org IN SELECT id FROM organization LOOP
    PERFORM set_config('vt.organization_id', org.id::text, true);

    SELECT count(*), min(h.name) INTO malas, ejemplo
      FROM unit h
      JOIN unit p ON p.id = h.parent_id
     WHERE h.status = 'active' AND p.status = 'inactive';

    IF malas > 0 THEN
      RAISE EXCEPTION 'Hay % unidad(es) activa(s) colgando de una desactivada (por ejemplo "%"). Arregla el árbol antes de aplicar 0045.', malas, ejemplo;
    END IF;
  END LOOP;
END
$preflight$;

COMMIT;
