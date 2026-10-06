-- MUTACIÓN DE CONTROL (#335, ensayo de la fase 2). SÓLO para una base desechable.
-- Qué rompe a propósito: la función deja de comparar la organización: basta con que la necesidad sea visible.
-- Qué casos de casos-335-fase2.sql tienen que cambiar de signo: F4.8b (quien no está sujeto a la RLS, sin alcance) pasa de RECHAZA a ACEPTA. Para el rol de la aplicación no cambia nada: sin alcance, su RLS ya implica la misma organización.
-- Si no cambian, esos casos no sostienen la línea que dicen sostener.
CREATE OR REPLACE FUNCTION vt_sujeto_need_valido() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM public.need n WHERE n.id = NEW.subject_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La necesidad a la que se refiere esta fila no existe o no está al alcance de quien escribe.'
      USING ERRCODE = 'foreign_key_violation', TABLE = TG_TABLE_NAME,
            CONSTRAINT = TG_TABLE_NAME || '_sujeto_need_valido';
  END IF;
  RETURN NEW;
END
$$;
CREATE OR REPLACE FUNCTION vt_procedencia_need_valida() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM public.need n WHERE n.id = NEW.source_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La necesidad de procedencia no existe o no está al alcance de quien escribe.'
      USING ERRCODE = 'foreign_key_violation', TABLE = TG_TABLE_NAME,
            CONSTRAINT = TG_TABLE_NAME || '_procedencia_need_valida';
  END IF;
  RETURN NEW;
END
$$;
