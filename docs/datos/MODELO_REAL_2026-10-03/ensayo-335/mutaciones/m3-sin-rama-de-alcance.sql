-- MUTACIÓN DE CONTROL (#335, ensayo de la fase 2). SÓLO para una base desechable.
-- Qué rompe a propósito: la función compara la organización siempre (la forma de la fase 1, que contestaba P-32 por omisión).
-- Qué casos de casos-335-fase2.sql tienen que cambiar de signo: F4.6a a F4.6e y F4.6g (CASO 3: «sigue aceptándose, pendiente de P-32») pasan de ACEPTA a RECHAZA.
-- Si no cambian, esos casos no sostienen la línea que dicen sostener.
CREATE OR REPLACE FUNCTION vt_sujeto_need_valido() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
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
  PERFORM 1 FROM public.need n WHERE n.id = NEW.source_id AND n.organization_id = NEW.organization_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La necesidad de procedencia no existe o no está al alcance de quien escribe.'
      USING ERRCODE = 'foreign_key_violation', TABLE = TG_TABLE_NAME,
            CONSTRAINT = TG_TABLE_NAME || '_procedencia_need_valida';
  END IF;
  RETURN NEW;
END
$$;
