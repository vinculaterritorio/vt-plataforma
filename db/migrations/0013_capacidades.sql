-- =============================================================================
-- 0013 — Mapa de capacidades (M02)
--
-- Requisitos que materializa, según ANX-08 hoja 4 (los identificadores salen de
-- ahí, no de memoria):
--   VT-M02-RF-001 capacidades de organización, unidad o persona -> capability
--   VT-DAT-012 taxonomías comunes gobernadas y extensibles -> capability_taxonomy:
--     COMÚN (sin organization_id ni RLS: una por institución haría imposible
--     comparar, que es su único fin), GOBERNADA (se administra desde plataforma,
--     no desde cada organización) y EXTENSIBLE DE FORMA CONTROLADA (es un árbol
--     con código estable, y nace vacía porque las categorías son producto)
--   VT-M02-RF-002 taxonomía común                               -> capability_taxonomy
--   VT-M02-RF-003 búsqueda estructurada                         -> índices + servicio
--   VT-M02-RF-005 estado de validación                          -> validation_status
--   VT-M02-RF-006 perfil profesional ≠ datos personales         -> ver «PRIVACIDAD»
--   VT-M02-RF-007 visibilidad institucional/regional/autorizada -> visibility + RLS
--   VT-M02-RF-008 disponibilidad (P2)                           -> availability, nullable
--
-- RF-004 (búsqueda semántica asistida por IA) no toca el esquema: es M12 sobre
-- estas mismas filas.
--
-- ----------------------------------------------------------------- LO QUE NO ESTÁ
--
-- **`regional` NO se implementa como nivel de visibilidad, y es a propósito.**
-- RF-007 pide institucional, regional o autorizada. «Regional» necesita saber
-- qué organizaciones comparten región, y lo único que hay para eso es
-- `organization.ecosystem_id`: una columna **sin tabla detrás, sin clave foránea
-- y NULA en las cinco organizaciones del seed** (medido el 05-09-2026). Añadir
-- un tercer valor que en la práctica se comportara como uno de los otros dos
-- sería una etiqueta que promete un límite que no impone.
--
-- Ese error ya está en el repositorio y conviene nombrarlo: `need.visibility` y
-- `challenge.visibility` aceptan 'private', 'ecosystem' y 'public', y la política
-- RLS de ambas tablas **ignora el campo por completo** —`organization_id =
-- vt_current_org()` y nada más—. Hoy son decoración. Aquí no.
--
-- Queda como pregunta para el dueño: modelar `ecosystem` como tabla con
-- pertenencia explícita, o retirar «regional» del requisito vía CR.
--
-- ------------------------------------------------------------------ PRIVACIDAD
--
-- `person.full_name` es CL-2 (`data/privacidad.md`), y `membership.*` revela
-- afiliación laboral. Una capacidad de persona visible fuera de su organización
-- diría «tal persona identificada trabaja aquí y sabe de esto», que es
-- exactamente el dato que RF-006 manda separar.
--
-- Por eso el esquema NO guarda nombre ni contacto: guarda `subject_person_id`, y
-- quién puede resolverlo a un nombre lo decide la capa de servicio. La fila que
-- cruza el tenant lleva organización, título y taxonomía; la persona, no.
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------- taxonomía
-- Jerárquica y COMPARTIDA: una taxonomía por organización no serviría para
-- buscar entre organizaciones, que es el motivo de existir de M02. No lleva
-- `organization_id` ni RLS, igual que `organization` y `person`.
--
-- Nace VACÍA. Qué categorías tiene el ecosistema de Ñuble es una decisión de
-- producto que el backlog congelado no trae, y llenarla aquí sería inventarla.
CREATE TABLE IF NOT EXISTS capability_taxonomy (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code       text NOT NULL UNIQUE,
  label      text NOT NULL,
  parent_id  uuid REFERENCES capability_taxonomy(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  -- Un nodo que es su propio padre cuelga cualquier recorrido del árbol. El
  -- ciclo largo (a→b→a) no lo puede impedir un CHECK; lo impide el servicio.
  CONSTRAINT capability_taxonomy_no_autopadre CHECK (parent_id IS DISTINCT FROM id)
);

CREATE INDEX IF NOT EXISTS capability_taxonomy_parent_idx
  ON capability_taxonomy (parent_id);

-- --------------------------------------------------------------- capacidades
CREATE TABLE IF NOT EXISTS capability (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organization(id),

  -- RF-001: el sujeto es la organización entera, una unidad suya, o una persona.
  subject_type      text NOT NULL,
  -- Sólo cuando el sujeto es una persona. NO se guarda su nombre: se guarda la
  -- referencia, y resolverla a un nombre es una decisión de la capa de servicio.
  subject_person_id uuid REFERENCES person(id),
  -- Sólo cuando el sujeto es una unidad. Texto libre: no hay tabla de unidades
  -- y no se inventa una para esto.
  subject_unit      text,

  title       text NOT NULL,
  description text,
  taxonomy_id uuid REFERENCES capability_taxonomy(id),

  -- RF-005. `declarada` es el estado de entrada: alguien dice tenerla y nadie
  -- lo ha comprobado todavía. Que sea el DEFAULT importa: una capacidad no se
  -- estrena validada.
  validation_status text NOT NULL DEFAULT 'declarada',
  validated_at      timestamptz,
  validated_by      uuid REFERENCES vt_identity(id),

  -- RF-007, con los dos niveles que hoy se pueden imponer. Ver la cabecera.
  visibility  text NOT NULL DEFAULT 'institucional',

  -- RF-008 (P2). Texto libre y nulable: el requisito dice «cuando sea útil».
  availability text,

  created_by uuid REFERENCES vt_identity(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT capability_subject_type_check
    CHECK (subject_type = ANY (ARRAY['organizacion','unidad','persona'])),
  CONSTRAINT capability_validation_status_check
    CHECK (validation_status = ANY (ARRAY['declarada','en_revision','validada','rechazada'])),
  CONSTRAINT capability_visibility_check
    CHECK (visibility = ANY (ARRAY['institucional','ecosistema'])),

  -- El sujeto y su dato van juntos o no van. Sin esto caben filas que dicen
  -- «capacidad de una persona» sin persona, o «de la organización» con una
  -- persona colgando que nadie mira y que aun así es un dato personal guardado
  -- sin motivo.
  CONSTRAINT capability_sujeto_coherente CHECK (
    (subject_type = 'persona')      = (subject_person_id IS NOT NULL) AND
    (subject_type = 'unidad')       = (subject_unit IS NOT NULL)
  ),

  -- RF-005: validada o rechazada exigen constancia de quién y cuándo. Sin esto,
  -- «validada» es una palabra sin responsable.
  CONSTRAINT capability_validacion_coherente CHECK (
    (validation_status IN ('validada','rechazada'))
      = (validated_at IS NOT NULL AND validated_by IS NOT NULL)
  )
);

-- RF-003, búsqueda estructurada: por organización, por taxonomía y por estado.
CREATE INDEX IF NOT EXISTS capability_org_idx      ON capability (organization_id, validation_status);
CREATE INDEX IF NOT EXISTS capability_taxonomy_idx ON capability (taxonomy_id);
CREATE INDEX IF NOT EXISTS capability_person_idx   ON capability (subject_person_id)
  WHERE subject_person_id IS NOT NULL;
-- La búsqueda entre organizaciones sólo mira las compartidas: índice parcial.
CREATE INDEX IF NOT EXISTS capability_ecosistema_idx ON capability (taxonomy_id, validation_status)
  WHERE visibility = 'ecosistema';

-- ---------------------------------------------------------------------- RLS
ALTER TABLE capability ENABLE ROW LEVEL SECURITY;
ALTER TABLE capability FORCE  ROW LEVEL SECURITY;

-- DOS políticas, y son distintas a propósito. PostgreSQL las combina con OR
-- para el mismo comando, así que la de escritura tiene que ser la restrictiva:
--
--   1. Sobre lo propio: leer y escribir sin condiciones.
CREATE POLICY capability_propia ON capability
  USING      (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());

--   2. Sobre lo ajeno: SÓLO SELECT, y sólo lo compartido. FOR SELECT no lleva
--      WITH CHECK, así que esta política no puede abrir ninguna escritura: una
--      organización jamás escribe en la fila de otra por mucho que la vea.
CREATE POLICY capability_ecosistema_lectura ON capability
  FOR SELECT
  USING (visibility = 'ecosistema' AND organization_id <> vt_current_org());

-- ------------------------------------------------------------------- grants
-- Sin DELETE, como el resto: una capacidad que dejó de estar se marca
-- 'rechazada', y así queda el rastro de que existió.
GRANT SELECT, INSERT, UPDATE ON capability          TO vt_app_runtime;
GRANT SELECT, INSERT, UPDATE ON capability_taxonomy TO vt_app_runtime;

COMMIT;
