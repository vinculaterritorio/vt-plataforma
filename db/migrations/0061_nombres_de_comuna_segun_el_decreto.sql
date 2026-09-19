-- 0061 · Dos comunas estaban mal escritas — VT-M02-RF-003 (territorio).
--
-- ─────────────────────────────────────────────────────────── CÓMO APARECIERON
--
-- La lista de 346 comunas de la 0057 estaba TRANSCRITA, no recibida. El guardián
-- `scripts/check-territorio.mjs` lo gritaba en verde desde el día uno: los
-- totales y el reparto por región cuadraban, pero nadie había contrastado la
-- ortografía contra el Estado.
--
-- Se bajó la planilla que publica SUBDERE (`CUT_2018_v04.xls`, en
-- `db/territorio/`, con su procedencia anotada) y el contraste fila por fila
-- devolvió CUATRO diferencias. Dos son nuestras y se arreglan aquí; las otras
-- dos son de la planilla y están declaradas en el guardián, con la página del
-- decreto que las desmiente.
--
-- ──────────────────────────────────────────────────── LAS DOS QUE ERAN NUESTRAS
--
-- **06204 «Marchigüe» → «Marchihue».** La planilla y el Decreto Exento 1.115
-- (Diario Oficial 42.161, 21-09-2018, pág. 5 del PDF) escriben los dos
-- «Marchihue». Y no es que se le cayera la tilde a nadie: en esa misma página
-- del decreto están «Doñihue», «Machalí», «Requínoa» y «Chépica». La grafía
-- «Marchigüe» es corriente en la calle y no es la del Estado.
--
-- **16206 «Ránquil» → «Ranquil».** Igual: planilla y decreto coinciden en
-- «Ranquil» sin tilde, en una página donde sí aparecen «Chillán», «Quillón»,
-- «Ñiquén» y «Concepción».
--
-- ───────────────────────────────────────────── POR QUÉ NO SE EDITA LA 0057
--
-- Porque ya está aplicada y SELLADA. Editar una migración aplicada rompe el
-- sello que guarda `schema_migration`, y ese sello existe precisamente para que
-- nadie reescriba el pasado de una base que ya corrió. La corrección es un
-- hecho nuevo y se cuenta como tal.
--
-- ─────────────────────────────────────────────────────────── QUÉ PUEDE ROMPER
--
-- Nada que apunte al nombre: lo que identifica a una comuna es su CUT, y los 346
-- códigos coincidían con la planilla antes y después. Medido: «Marchigüe» y
-- «Ránquil» no aparecían en ningún otro archivo del repositorio.

BEGIN;

UPDATE comuna SET nombre = 'Marchihue' WHERE cut = '06204';
UPDATE comuna SET nombre = 'Ranquil'   WHERE cut = '16206';

/*
 * El oráculo de esta migración, dentro de ella misma: si algún día el CUT
 * cambiara o la fila no existiera, esto NO puede pasar en silencio dejando la
 * base con el nombre viejo. Un UPDATE que no toca nada devuelve 0 filas y
 * PostgreSQL no se queja.
 */
DO $$
DECLARE
  mal integer;
BEGIN
  SELECT count(*) INTO mal
    FROM comuna
   WHERE (cut = '06204' AND nombre <> 'Marchihue')
      OR (cut = '16206' AND nombre <> 'Ranquil');
  IF mal > 0 THEN
    RAISE EXCEPTION 'La correccion de nombres no se aplico: % fila(s) siguen mal', mal;
  END IF;
  IF (SELECT count(*) FROM comuna WHERE cut IN ('06204', '16206')) <> 2 THEN
    RAISE EXCEPTION 'Faltan comunas 06204 o 16206: la 0057 no dejo lo que esta migracion espera';
  END IF;
END $$;

COMMIT;
