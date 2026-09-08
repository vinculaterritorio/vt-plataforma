-- =============================================================================
-- 0015 — Indicadores y mediciones (M10)
--
-- Requisitos, según ANX-08 hoja 4:
--   VT-M10-RF-001 P1  definiciones canónicas   -> indicator_definition
--   VT-M10-RF-002 P1  registrar mediciones     -> indicator_measurement
--   VT-M10-RF-003 P1  fuente de cada medición  -> source NOT NULL
--   VT-M10-RF-004 P1  ámbito temporal/institucional/regional -> ver «ÁMBITO»
--   VT-M10-RF-006 P1  agregar sólo lo compatible -> ver «COMPATIBILIDAD»
--   VT-M10-RF-007/008 comparaciones y rankings -> servicio, ver su cabecera
--
-- ------------------------------------------------- LAS FÓRMULAS NO ESTÁN FIRMADAS
--
-- `data/metricas.md` es taxativo: «toda definición de abajo es **PROPUESTA del
-- agente pendiente de firma del dueño de analítica (P-03)** — no es baseline
-- hasta esa firma». Trece fórmulas escritas, cero firmadas.
--
-- Por eso las definiciones son DATO y no código, y llevan `status`:
-- `propuesta` es el estado de entrada y el DEFAULT. Firmar exige quién y cuándo,
-- por CHECK. Una definición propuesta se puede consultar y medir —hace falta
-- para poder discutirla— pero la capa de servicio no la presenta como si
-- estuviera acordada, y ese es el control que M10 necesita de verdad: un tablero
-- que rotula una propuesta como cifra oficial es peor que no tener tablero.
--
-- El seed de las trece va en `db/seeds/indicadores-propuestos.sql`, marcadas
-- como propuestas y con la cita de dónde sale cada una.
--
-- ------------------------------------------------------------------- ÁMBITO
--
-- RF-004 pide ámbito «temporal, institucional o regional». Hay dos, no tres, y
-- es la tercera vez que esta misma ausencia aparece —«regional» en 0013,
-- interregional en 0014—: no existe modelo de región. `data/dimensiones.md` §3.1
-- lo deja abierto (provincia/CUT) y su propio mini-gate acogió la objeción de
-- que «declarar territorio dimensión canónica cuando la columna real es texto
-- libre es prometer lo que el modelo no soporta (patrón X-01)».
--
-- Igual que `unidad` (brecha B-03) y `ecosistema` (B-01): sin tabla, sin nivel.
-- Quedan `organizacion` y `plataforma`, que son los dos que hoy se pueden
-- calcular sin mentir. El ámbito TEMPORAL sí está completo: toda medición lleva
-- su ventana explícita.
--
-- ------------------------------------------------------------ COMPATIBILIDAD
--
-- `data/dimensiones.md` §2, regla 2: «el ámbito viaja con la medición; nada
-- global implícito». Aquí se impone estructuralmente con la misma técnica de
-- 0011 y 0014: el nivel de la medición tiene que ser EL MISMO que el de su
-- definición, contrastado por clave foránea compuesta. No se puede registrar una
-- medición de plataforma contra una definición de organización, que es
-- exactamente el error que hace que dos cifras incomparables acaben sumadas.
--
-- La regla 1 —sumar sólo dentro del mismo grano— y la 3 —no repartir un agregado
-- hacia abajo— viven en el servicio: dependen de la consulta, no de la fila.
-- =============================================================================

BEGIN;

-- ------------------------------------------------------------- definiciones
CREATE TABLE IF NOT EXISTS indicator_definition (
  id   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Código estable tipo M-01. Es lo que cita `data/metricas.md`, y cambiar el
  -- nombre no debe romper una serie histórica.
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  description text,

  -- Las cuatro piezas que el contrato de F1 exige a cada métrica. Nulables
  -- porque una definición puede estar a medias mientras se discute: lo que NO
  -- puede es estar a medias y firmada (ver el CHECK de abajo).
  formula_numerator   text,
  formula_denominator text,
  exclusions text,
  window_label text,
  freshness_hours integer,

  unit text NOT NULL,
  scope_level text NOT NULL,

  -- De dónde sale. Sin esto, dentro de un año nadie sabrá si una definición la
  -- pidió la Estrategia o se la inventó alguien.
  source_ref text,

  status    text NOT NULL DEFAULT 'propuesta',
  signed_by uuid REFERENCES vt_identity(id),
  signed_at timestamptz,

  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT indicator_definition_unit_check
    CHECK (unit = ANY (ARRAY['conteo','tasa','porcentaje','duracion_dias','minutos'])),
  CONSTRAINT indicator_definition_scope_check
    CHECK (scope_level = ANY (ARRAY['organizacion','plataforma'])),
  CONSTRAINT indicator_definition_status_check
    CHECK (status = ANY (ARRAY['propuesta','firmada','retirada'])),

  -- Firmar deja constancia. «Firmada» sin responsable es una palabra.
  CONSTRAINT indicator_definition_firma_coherente CHECK (
    (status = 'firmada') = (signed_by IS NOT NULL AND signed_at IS NOT NULL)
  ),

  -- No se firma una fórmula incompleta. Mientras es propuesta puede faltarle
  -- todo; al firmarla tiene que tener al menos numerador y ventana, que es lo
  -- mínimo para que dos personas calculen el mismo número.
  CONSTRAINT indicator_definition_firma_completa CHECK (
    status <> 'firmada'
    OR (formula_numerator IS NOT NULL AND window_label IS NOT NULL)
  )
);

-- Soporte de la clave foránea compuesta que impone «el ámbito viaja».
CREATE UNIQUE INDEX IF NOT EXISTS indicator_definition_id_scope_uq
  ON indicator_definition (id, scope_level);

-- --------------------------------------------------------------- mediciones
CREATE TABLE IF NOT EXISTS indicator_measurement (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  definition_id uuid NOT NULL,

  -- Copia del nivel de la definición, contrastada por la clave foránea
  -- compuesta de abajo. No es redundancia: es lo que impide que una medición de
  -- plataforma acabe colgando de una definición de organización.
  scope_level text NOT NULL,

  -- La organización medida. Va junto y no en su lugar: `organization_id` es
  -- quién PUEDE VERLA (RLS), y en las de plataforma es nula.
  organization_id uuid REFERENCES organization(id),

  -- RF-004, ámbito temporal. Explícito y siempre: «nada global implícito».
  period_start date NOT NULL,
  period_end   date NOT NULL,

  value numeric NOT NULL,
  -- Para las tasas: guardar el denominador permite reagregar sin mentir. Sin él,
  -- promediar porcentajes de poblaciones distintas da un número que no existe.
  denominator numeric,
  -- RF-007/008: cuántas unidades hay detrás. Sin esto no se puede aplicar el
  -- umbral small-N y una comparación entre dos organizaciones puede identificar
  -- a una persona.
  sample_size integer,

  -- RF-003. NOT NULL: una cifra sin fuente no se puede auditar ni rehacer.
  source text NOT NULL,
  computed_at timestamptz NOT NULL DEFAULT now(),
  created_by  uuid REFERENCES vt_identity(id),
  created_at  timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT indicator_measurement_scope_check
    CHECK (scope_level = ANY (ARRAY['organizacion','plataforma'])),

  -- Regla 2 de dimensiones.md §2: el ámbito viaja con la medición. Una de
  -- organización dice cuál; una de plataforma no puede señalar a ninguna, o
  -- sería una medición de organización disfrazada.
  CONSTRAINT indicator_measurement_ambito_coherente CHECK (
    (scope_level = 'organizacion') = (organization_id IS NOT NULL)
  ),

  CONSTRAINT indicator_measurement_ventana_coherente
    CHECK (period_end >= period_start),

  CONSTRAINT indicator_measurement_fuente_no_vacia
    CHECK (length(btrim(source)) >= 3),

  -- Un tamaño de muestra negativo no existe; cero sí (una ventana sin casos).
  CONSTRAINT indicator_measurement_muestra_no_negativa
    CHECK (sample_size IS NULL OR sample_size >= 0),

  -- Aquí se impone la compatibilidad: mismo nivel que su definición.
  CONSTRAINT indicator_measurement_nivel_de_su_definicion
    FOREIGN KEY (definition_id, scope_level)
    REFERENCES indicator_definition (id, scope_level),

  -- Una definición no se mide dos veces para el mismo ámbito y ventana. Sin
  -- esto, dos cálculos del mismo mes se suman y el tablero dobla la cifra.
  CONSTRAINT indicator_measurement_unica
    UNIQUE (definition_id, organization_id, period_start, period_end)
);

CREATE INDEX IF NOT EXISTS indicator_measurement_definicion_idx
  ON indicator_measurement (definition_id, period_start);
CREATE INDEX IF NOT EXISTS indicator_measurement_org_idx
  ON indicator_measurement (organization_id, period_start)
  WHERE organization_id IS NOT NULL;

-- ---------------------------------------------------------------------- RLS
--
-- `indicator_definition` NO lleva RLS: el catálogo es común, como
-- `capability_taxonomy`. Que existan definiciones distintas por organización
-- haría imposible comparar, que es lo único para lo que sirve un indicador.
--
-- `indicator_measurement` sí, con DOS políticas:
ALTER TABLE indicator_measurement ENABLE ROW LEVEL SECURITY;
ALTER TABLE indicator_measurement FORCE  ROW LEVEL SECURITY;

--   1. Las propias: leer y escribir.
CREATE POLICY indicator_measurement_propia ON indicator_measurement
  USING      (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());

--   2. Las de PLATAFORMA: cualquiera con contexto las LEE. Son agregados sin
--      organización detrás —«hay N organizaciones activas»— y no revelan de
--      quién es cada cifra. FOR SELECT: nadie las escribe desde el contexto de
--      su organización, o cualquier institución podría publicar una cifra a
--      nombre de toda la plataforma.
CREATE POLICY indicator_measurement_plataforma_lectura ON indicator_measurement
  FOR SELECT
  USING (scope_level = 'plataforma');

--   3. Escribirlas: SÓLO SIN TENANT FIJADO.
--
--      Esta política existe por algo que se midió y no se dedujo. Con las dos
--      primeras, una medición de plataforma era IMPOSIBLE de escribir: la
--      política propia exige `organization_id = vt_current_org()` y esas filas
--      lo llevan nulo, y la de lectura no aporta WITH CHECK. M-01 y M-02 —las
--      dos métricas de plataforma del catálogo— nunca habrían podido
--      registrarse. Fallaba cerrado, que es lo correcto, pero dejaba la mitad
--      del módulo muerta.
--
--      La condición dice lo que de verdad pasa: una cifra de plataforma se
--      calcula en un proceso por lotes que no actúa a nombre de ninguna
--      organización, y por eso no fija tenant. Una petición de la aplicación
--      SIEMPRE lo fija (`withTenantContext`), así que esta puerta no se abre
--      desde una sesión de usuario.
CREATE POLICY indicator_measurement_plataforma_escritura ON indicator_measurement
  FOR INSERT
  WITH CHECK (scope_level = 'plataforma' AND vt_current_org() IS NULL);

-- ------------------------------------------------------------------- grants
-- Sin DELETE: una medición equivocada se corrige registrando la siguiente, y la
-- anterior queda. Borrar una cifra que alguien ya citó reescribe el pasado.
GRANT SELECT, INSERT, UPDATE ON indicator_definition  TO vt_app_runtime;
GRANT SELECT, INSERT, UPDATE ON indicator_measurement TO vt_app_runtime;

COMMIT;
