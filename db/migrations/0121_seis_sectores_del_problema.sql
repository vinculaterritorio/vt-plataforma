-- =============================================================================
-- 0121 — los seis sectores del problema en el catálogo. Canal territorial
--        (#005, T005, FR-001; la tabla la crea la 0119 vacía a propósito).
--
-- DE DÓNDE SALE la lista: la propuesta §5.1 (selector de taxonomía del
-- formulario: salud, educación, vivienda, medioambiente, personas mayores,
-- juventud…). Es el catálogo inicial que el piloto necesita; ampliarlo es
-- dato (lo escribe la plataforma), no migración.
--
-- QUÉ HACE. INSERT idempotente de los seis códigos. Los códigos van en
-- español, sin acentos ni espacios — son clave estable, lo que la fila dice
-- en pantalla es `name`. Postcondición: exactamente esos seis, ni más ni
-- menos, y el rol de la aplicación los lee.
--
-- Idempotente: ON CONFLICT (code) DO NOTHING. Ejecutar como vt_migrator.
-- =============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';

INSERT INTO need_sector (code, name) VALUES
  ('salud',           'Salud'),
  ('educacion',       'Educación'),
  ('vivienda',        'Vivienda'),
  ('medioambiente',   'Medioambiente'),
  ('personas_mayores','Personas mayores'),
  ('juventud',        'Juventud')
ON CONFLICT (code) DO NOTHING;

-- ------------------------------------------------------------ postcondición
DO $$
DECLARE
  n int;
BEGIN
  SELECT count(*) INTO n FROM need_sector;
  IF n <> 6 THEN
    RAISE EXCEPTION '0121: need_sector debe tener exactamente 6 sectores y tiene %', n;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM need_sector WHERE code = 'salud')
  OR NOT EXISTS (SELECT 1 FROM need_sector WHERE code = 'educacion')
  OR NOT EXISTS (SELECT 1 FROM need_sector WHERE code = 'vivienda')
  OR NOT EXISTS (SELECT 1 FROM need_sector WHERE code = 'medioambiente')
  OR NOT EXISTS (SELECT 1 FROM need_sector WHERE code = 'personas_mayores')
  OR NOT EXISTS (SELECT 1 FROM need_sector WHERE code = 'juventud') THEN
    RAISE EXCEPTION '0121: falta alguno de los seis sectores del catálogo';
  END IF;
  IF NOT has_table_privilege('vt_app_runtime', 'public.need_sector', 'SELECT') THEN
    RAISE EXCEPTION '0121: vt_app_runtime no puede leer need_sector';
  END IF;
END
$$;

COMMIT;
