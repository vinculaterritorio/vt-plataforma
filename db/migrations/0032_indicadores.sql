-- =============================================================================
-- 0032 — Indicadores (M10): tres controles que 0015 declaró y no impuso, y un
--        CHECK suyo que cerraba la única salida prevista
--
-- Los cuatro se encontraron ejecutando contra PostgreSQL, no leyendo el DDL.
--
-- ------------------------------------------- 1. LA UNICIDAD NO CUBRÍA PLATAFORMA
--
-- 0015 escribió:
--
--     CONSTRAINT indicator_measurement_unica
--       UNIQUE (definition_id, organization_id, period_start, period_end)
--
-- con el comentario «Sin esto, dos cálculos del mismo mes se suman y el tablero
-- dobla la cifra». Para las mediciones de organización funciona, porque el CHECK
-- `indicator_measurement_ambito_coherente` obliga a que `organization_id` NO sea
-- nulo. Para las de PLATAFORMA obliga a lo contrario: ese campo es nulo siempre.
--
-- Y en PostgreSQL, dentro de un UNIQUE, NULL nunca es igual a NULL: la
-- restricción no ve duplicado ninguno. Insertar dos veces la misma ventana de
-- M-01 se aceptaba sin queja, y `agregar()` las sumaba: «10 organizaciones
-- activas» donde hay 5. Justo el efecto que el comentario decía evitar, y en las
-- únicas filas que TODAS las organizaciones leen (política
-- `indicator_measurement_plataforma_lectura`).
--
-- Se arregla con un índice único PARCIAL, que es la forma de decir «una por
-- ventana» cuando la columna que sobra es nula. No se toca la restricción
-- existente: sigue cubriendo su mitad, y las dos juntas cubren la tabla.
--
-- ----------------------------------- 2. UNA FIRMA QUE SE PODÍA EDITAR POR DETRÁS
--
-- 0015 protege la COHERENCIA de la firma (`firma_coherente`: firmada ⇔ hay quién
-- y cuándo) y su COMPLETITUD (`firma_completa`: no se firma sin numerador ni
-- ventana). No protege lo único que hace que firmar signifique algo: que lo
-- firmado no cambie después.
--
--     UPDATE indicator_definition SET formula_numerator = 'otra cosa'
--      WHERE code = 'M-05';   -- estando firmada: se aceptaba
--
-- La fila quedaba con `status='firmada'` y el `signed_at` original, pero con una
-- fórmula que esa persona nunca vio. La serie histórica de esa métrica pasaba a
-- estar calculada con dos definiciones distintas bajo la misma firma.
--
-- El trigger de abajo congela la SUSTANCIA de una definición firmada: lo que
-- cambia el número. `name`, `description` y `source_ref` siguen siendo
-- editables, porque 0015 ya dice que «cambiar el nombre no debe romper una serie
-- histórica» y ninguno de los tres altera el cálculo.
--
-- Y bloquea el desvío obvio: volver de `firmada` a `propuesta` para editar y
-- volver a firmar. Eso borra `signed_by` y `signed_at` —el CHECK de coherencia
-- lo exige— y con ellos la constancia de que alguien firmó. Una firma no se
-- borra; el indicador se RETIRA, que es el estado que 0015 previó para eso y que
-- este trigger deja pasar.
--
-- ------------------------ 3. EL CHECK DE EQUIVALENCIA CERRABA LA ÚNICA SALIDA
--
-- 0015 escribió la equivalencia en los dos sentidos:
--
--     CHECK ((status = 'firmada') = (signed_by IS NOT NULL AND signed_at IS NOT NULL))
--
-- El sentido «firmada ⇒ hay quién y cuándo» es el que protege algo. El
-- recíproco, «hay firma ⇒ el estado es firmada», no estaba pensado: convierte
-- `retirada` en un estado incompatible con haber sido firmado.
--
--     UPDATE indicator_definition SET status='retirada' WHERE code='ZQ-REPRO';
--     ERROR: new row ... violates check constraint "indicator_definition_firma_coherente"
--
-- Retirar un indicador firmado exigía borrarle la firma en el mismo UPDATE, es
-- decir, borrar la constancia de que alguien la había firmado. `retirada` es el
-- estado que la propia 0015 previó para dejar de usar una definición sin
-- reescribir la serie, y para las definiciones firmadas —las únicas cuya serie
-- alguien puede citar— era inalcanzable.
--
-- El CHECK nuevo dice las tres cosas que 0015 quería decir, sin la cuarta que no
-- quería: quién y cuándo van juntos; «firmada» exige los dos; y una «propuesta»
-- no puede llevar firma. `retirada` puede llevarla (se retiró algo firmado) o no
-- (se retiró una propuesta que nunca se firmó).
--
-- Un control probado por un solo lado puede estar roto y se ve igual, así que
-- las puertas —editar la sustancia firmada, desfirmar, retirar conservando la
-- firma, renombrar, y editar mientras es propuesta— están cubiertas por los dos
-- lados en `apps/api/src/indicadores-m10-http.test.ts`.
-- =============================================================================

BEGIN;

-- --------------------------------------------------------- 1. unicidad real
CREATE UNIQUE INDEX IF NOT EXISTS indicator_measurement_plataforma_unica
  ON indicator_measurement (definition_id, period_start, period_end)
  WHERE organization_id IS NULL;

-- ------------------------------------------ 3. la equivalencia, sin la cuarta
ALTER TABLE indicator_definition
  DROP CONSTRAINT IF EXISTS indicator_definition_firma_coherente;

ALTER TABLE indicator_definition
  ADD CONSTRAINT indicator_definition_firma_coherente CHECK (
    -- Media firma no es firma.
    (signed_by IS NULL) = (signed_at IS NULL)
    -- «Firmada» sin responsable es una palabra (0015, literal).
    AND (status <> 'firmada' OR signed_by IS NOT NULL)
    -- Una propuesta con firma sería una firma sin efecto.
    AND (status <> 'propuesta' OR signed_by IS NULL)
  );

-- ------------------------------------------------- 2. lo firmado no se toca
CREATE OR REPLACE FUNCTION indicator_definition_firmada_es_inmutable()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.status <> 'firmada' THEN
    RETURN NEW;   -- mientras es propuesta se discute y se edita: para eso está.
  END IF;

  -- La firma no se borra ni se cambia, por ninguna vía. Sin esto, el desvío
  -- obvio a todo lo de abajo son dos UPDATE: desfirmar, editar, volver a firmar.
  IF NEW.signed_by IS DISTINCT FROM OLD.signed_by
     OR NEW.signed_at IS DISTINCT FROM OLD.signed_at
  THEN
    RAISE EXCEPTION
      'Una firma no se borra: % la firmó % el %. Para dejar de usar el indicador, retíralo '
      '(status = ''retirada''), que conserva la constancia.',
      OLD.code, OLD.signed_by, OLD.signed_at
      USING ERRCODE = 'raise_exception';
  END IF;

  IF NEW.code                IS DISTINCT FROM OLD.code
     OR NEW.formula_numerator   IS DISTINCT FROM OLD.formula_numerator
     OR NEW.formula_denominator IS DISTINCT FROM OLD.formula_denominator
     OR NEW.exclusions          IS DISTINCT FROM OLD.exclusions
     OR NEW.window_label        IS DISTINCT FROM OLD.window_label
     OR NEW.freshness_hours     IS DISTINCT FROM OLD.freshness_hours
     OR NEW.unit                IS DISTINCT FROM OLD.unit
     OR NEW.scope_level         IS DISTINCT FROM OLD.scope_level
  THEN
    RAISE EXCEPTION
      'No se edita lo que ya está firmado: % lleva la firma de % desde %. Cambiar la fórmula por '
      'detrás dejaría una serie histórica calculada de dos maneras bajo la misma firma.',
      OLD.code, OLD.signed_by, OLD.signed_at
      USING ERRCODE = 'raise_exception';
  END IF;

  -- Salida prevista: retirar. Cualquier otro estado sería desfirmar, y eso ya
  -- lo cortó el primer control.
  IF NEW.status NOT IN ('firmada', 'retirada') THEN
    RAISE EXCEPTION
      'Una firma no se borra: % está firmada. Para dejar de usarla, retírala (status = ''retirada'').',
      OLD.code
      USING ERRCODE = 'raise_exception';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS indicator_definition_firmada_es_inmutable_trg
  ON indicator_definition;

CREATE TRIGGER indicator_definition_firmada_es_inmutable_trg
  BEFORE UPDATE ON indicator_definition
  FOR EACH ROW
  EXECUTE FUNCTION indicator_definition_firmada_es_inmutable();

COMMIT;
