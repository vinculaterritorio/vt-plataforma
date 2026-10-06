-- MUTACIÓN DE CONTROL (#335, ensayo de la fase 2). SÓLO para una base desechable.
-- Qué rompe a propósito: con el alcance declarado, la función acepta sin mirar si la necesidad es legible.
-- Qué casos de casos-335-fase2.sql tienen que cambiar de signo: F4.5a a F4.5e y F4.6h (CASO 2: con alcance sobre una necesidad NO legible) pasan de RECHAZA a ACEPTA.
-- Si no cambian, esos casos no sostienen la línea que dicen sostener.
CREATE OR REPLACE FUNCTION vt_sujeto_need_valido() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('vt.alcance', true) = 'admisibilidad' THEN RETURN NEW; END IF;
  PERFORM 1 FROM public.need n WHERE n.id = NEW.subject_id AND n.organization_id = NEW.organization_id;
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
  IF current_setting('vt.alcance', true) = 'admisibilidad' THEN RETURN NEW; END IF;
  PERFORM 1 FROM public.need n WHERE n.id = NEW.source_id AND n.organization_id = NEW.organization_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La necesidad de procedencia no existe o no está al alcance de quien escribe.'
      USING ERRCODE = 'foreign_key_violation', TABLE = TG_TABLE_NAME,
            CONSTRAINT = TG_TABLE_NAME || '_procedencia_need_valida';
  END IF;
  RETURN NEW;
END
$$;
