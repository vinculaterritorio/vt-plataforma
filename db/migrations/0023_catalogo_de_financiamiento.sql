-- =============================================================================
-- 0023 — El catálogo de financiamiento se puede MANTENER (M13, VT-M13-RF-001)
--
-- 0018 creó funding_source / funding_instrument / funding_call y les dio
-- `GRANT SELECT` a vt_app_runtime, nada más. El efecto medido: el catálogo no
-- se podía crear por NINGUNA vía del producto —los únicos INSERT del
-- repositorio vivían dentro de un archivo de test—, y sin catálogo once de las
-- trece RF del módulo son inalcanzables porque toda pre-evaluación y toda
-- postulación cuelgan de una convocatoria. El spec e2e lo decía con esas
-- palabras y se detenía.
--
-- --------------------------------------------------------- QUIÉN LO MANTIENE
--
-- ANX-08 hoja 4 asigna VT-M13-RF-001 «Mantener fuentes de financiamiento» a
-- «Product / Fomento Lead». En el modelo de roles de VT eso es la Secretaría
-- Técnica de Ñuble, cuyo rol de membresía es `gestor_regional`: es regional y
-- no pertenece a ninguna de las organizaciones que consumen el catálogo.
--
-- Las tres tablas NO llevan organization_id a propósito (0018): son catálogo
-- global, de lectura para todas las organizaciones. Lo que no puede pasar es
-- que una organización cualquiera escriba en un catálogo que ven todas.
--
-- Eso el motor NO lo puede imponer: PostgreSQL sólo conoce `vt.organization_id`
-- (ADR-042) y no conoce membership.role, así que las tres tablas se ven iguales
-- venga la escritura de quien venga. Por eso el GRANT es a vt_app_runtime a
-- secas y el filtro por rol vive en funding.service.ts —`exigirGestorRegional`—
-- y está probado por los dos lados. Aquí se deja escrito para que nadie
-- concluya, leyendo sólo este archivo, que el GRANT era el control.
--
-- Lo que el motor SÍ puede imponer va abajo, y va abajo por eso.
-- =============================================================================

BEGIN;

-- ------------------------------------------------------------- lo que sí impone
-- RF-003: «cuándo se comprobó». Una fecha de verificación en el FUTURO no es un
-- dato impreciso, es una imposibilidad: nadie comprobó mañana.
--
-- Sí, CURRENT_DATE no es IMMUTABLE. PostgreSQL acepta igualmente el CHECK
-- (medido el 05-09-2026 sobre 17.x: `ALTER TABLE ... ADD CONSTRAINT` devolvió
-- ALTER TABLE, un INSERT con CURRENT_DATE + 1 devolvió «violates check
-- constraint» y uno con CURRENT_DATE pasó). Y es seguro ante una restauración,
-- que es el riesgo real de un CHECK no inmutable: la condición es MONÓTONA
-- —`verified_on <= CURRENT_DATE`, una vez cierta, sigue cierta mañana—, así que
-- una fila válida al escribirse no puede volverse inválida al restaurarse.
-- Con una condición del tipo contrario (`>= CURRENT_DATE`) esto sería una bomba
-- y no se debe copiar sin pensarlo.
ALTER TABLE funding_source
  ADD CONSTRAINT funding_source_verificacion_no_futura
  CHECK (verified_on <= CURRENT_DATE);

ALTER TABLE funding_instrument
  ADD CONSTRAINT funding_instrument_verificacion_no_futura
  CHECK (verified_on <= CURRENT_DATE);

ALTER TABLE funding_call
  ADD CONSTRAINT funding_call_verificacion_no_futura
  CHECK (verified_on <= CURRENT_DATE);

-- RF-002 y RF-004. El instrumento ya tenía UNIQUE (source_id, name); la
-- convocatoria no tenía ninguno. Dos aperturas con el mismo nombre bajo el mismo
-- instrumento es exactamente la ambigüedad que RF-002 separa en dos tablas para
-- evitar: «postulamos al Voucher 2026» dejaría de decir a cuál.
ALTER TABLE funding_call
  ADD CONSTRAINT funding_call_unico UNIQUE (instrument_id, name);

-- RF-003, la otra mitad: de dónde salió lo sabe la fila, pero quién fue a
-- mirarlo sólo lo sabía `funding_source.verified_by`. Un instrumento y una
-- convocatoria son igual de citables y necesitan la misma trazabilidad.
-- Nullable a propósito: las filas que ya existan no se pueden inventar un autor.
ALTER TABLE funding_instrument
  ADD COLUMN IF NOT EXISTS verified_by uuid REFERENCES vt_identity(id);
ALTER TABLE funding_call
  ADD COLUMN IF NOT EXISTS verified_by uuid REFERENCES vt_identity(id);

-- RF-004. Buscar por nombre de convocatoria e instrumento es la consulta del
-- módulo (`buscarConvocatorias` hace ILIKE sobre las dos). Un índice de trigramas
-- es lo que evita el seq-scan cuando el catálogo deje de tener seis filas.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS funding_call_nombre_trgm_idx
  ON funding_call USING gin (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS funding_instrument_nombre_trgm_idx
  ON funding_instrument USING gin (name gin_trgm_ops);

-- ------------------------------------------------------------------- grants
-- Sin esto no hay alta posible y el módulo no arranca: era el bloqueante.
--
-- UPDATE sí: una convocatoria cambia de fecha de cierre y de `verified_on` cada
-- vez que alguien vuelve a mirar la página oficial; sin UPDATE la única forma de
-- corregir un cierre sería crear una convocatoria duplicada, que es justo lo que
-- el UNIQUE de arriba prohíbe.
--
-- DELETE NO. Una convocatoria de la que ya cuelga una pre-evaluación o una
-- postulación es el contexto de esas filas; borrarla dejaría a alguien sin saber
-- a qué postuló. La FK ya lo impediría en ese caso, pero el GRANT lo dice
-- también para las que aún no tienen hijos: el catálogo se corrige, no se borra.
GRANT INSERT, UPDATE ON funding_source, funding_instrument, funding_call
  TO vt_app_runtime;

COMMIT;
