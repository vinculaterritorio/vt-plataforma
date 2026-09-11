-- =============================================================================
-- 0014 — Matching y equipos (M04)
--
-- Requisitos, según ANX-08 hoja 4:
--   VT-M04-RF-001 P1  buscar capacidades compatibles con un Challenge
--   VT-M04-RF-002 P1  generar Match manual o asistido por IA -> origin
--   VT-M04-RF-003 P1  registrar fundamento explicable        -> rationale NOT NULL
--   VT-M04-RF-004 P0  NO incorporar candidatos automáticamente por una
--                     recomendación                          -> ver «EL CONTROL»
--   VT-M04-RF-005 P1  shortlist de candidatos                -> status + sello humano
--   VT-M04-RF-006 P1  invitaciones de colaboración           -> collaboration_invitation
--   VT-M04-RF-007 P1  aceptación, rechazo o expiración       -> status + CHECK
--   VT-M04-RF-008 P1  equipos multiinstitucionales           -> M05, ya existente
--   VT-M04-RF-010 P1  volver a matching sin aceptación suficiente -> no hay estado
--                     terminal en el desafío; se generan más candidatos
--
-- --------------------------------------------------------------- EL CONTROL
--
-- RF-004 es el ÚNICO P0 de este módulo, y no se deja a la capa de servicio.
--
-- Un candidato nace 'propuesto'. Pasar a 'en_shortlist' exige `shortlisted_by` y
-- `shortlisted_at`: lo impone un CHECK, así que no hay shortlist sin una persona
-- y una hora. Y una invitación SÓLO puede colgar de un candidato que esté en
-- shortlist: lo impone una clave foránea compuesta contra una columna generada.
--
-- El efecto es que **ninguna recomendación puede llegar a ser una invitación sin
-- que alguien la haya puesto en shortlist**. No hay orden de INSERT, ni bug de
-- servicio, ni script de migración de datos que se lo salte: lo rechaza el motor.
--
-- La técnica es la misma que `vt_session_membresia_de_su_org` (0011): índice
-- único sobre (id, columna_generada) y clave foránea compuesta desde la tabla
-- hija, que lleva la columna fijada por un CHECK.
--
-- ----------------------------------------------------------------- LO QUE NO ESTÁ
--
-- **RF-009 —«ampliar búsqueda interregional sólo cuando esté autorizada»— no se
-- implementa**, por la misma razón que «regional» en 0013: no hay modelo de
-- región. `organization.ecosystem_id` es una columna sin tabla detrás y nula en
-- todas las filas. Una autorización para cruzar un límite que no existe sería
-- teatro. Hoy la búsqueda alcanza lo que la organización tiene y lo que otras
-- han compartido con el ecosistema, que es lo que `capability_ecosistema_lectura`
-- permite; ni más ni menos.
--
-- RF-002 en su mitad de IA y RF-001 en su mitad semántica son M12 sobre estas
-- mismas filas: no tocan el esquema.
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------- candidatos
CREATE TABLE IF NOT EXISTS match_candidate (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- La organización DUEÑA DEL DESAFÍO, no la de la capacidad. Es quien busca, y
  -- es la que tiene que poder ver y gobernar sus candidatos.
  organization_id uuid NOT NULL REFERENCES organization(id),
  challenge_id    uuid NOT NULL REFERENCES challenge(id) ON DELETE CASCADE,
  capability_id   uuid NOT NULL REFERENCES capability(id),

  -- RF-002. 'ia' no es una etiqueta decorativa: es lo que permite auditar
  -- después cuántos candidatos propuso la máquina y cuántos sobrevivieron a una
  -- persona.
  origin text NOT NULL,

  -- RF-003. NOT NULL a propósito: un match sin fundamento explicable no se puede
  -- discutir, y lo que no se puede discutir no se puede rechazar con argumentos.
  rationale text NOT NULL,
  -- Lo que la IA haya puntuado, si puntuó. Nulable: un match manual no tiene.
  score numeric(5,4),

  status text NOT NULL DEFAULT 'propuesto',

  -- RF-004: el sello humano. Sin persona y hora no hay shortlist.
  shortlisted_by uuid REFERENCES vt_identity(id),
  shortlisted_at timestamptz,
  -- Columna GENERADA: es la que hace posible la clave foránea de abajo. No se
  -- escribe a mano y no se puede mentir.
  invitable boolean GENERATED ALWAYS AS (status = 'en_shortlist') STORED,

  discarded_reason text,
  created_by uuid REFERENCES vt_identity(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT match_candidate_origin_check
    CHECK (origin = ANY (ARRAY['manual','ia'])),
  CONSTRAINT match_candidate_status_check
    CHECK (status = ANY (ARRAY['propuesto','en_shortlist','descartado'])),

  -- Un fundamento vacío es lo mismo que no tenerlo, y NOT NULL no lo impide.
  CONSTRAINT match_candidate_fundamento_no_vacio
    CHECK (length(btrim(rationale)) >= 10),

  -- RF-004, primera mitad. Estar en shortlist EQUIVALE a tener sello humano.
  -- Es una equivalencia y no una implicación: así tampoco queda un sello
  -- colgando en un candidato que se descartó después.
  CONSTRAINT match_candidate_shortlist_con_persona CHECK (
    (status = 'en_shortlist') = (shortlisted_by IS NOT NULL AND shortlisted_at IS NOT NULL)
  ),

  -- Descartar sin decir por qué deja un hueco que nadie puede revisar.
  CONSTRAINT match_candidate_descarte_con_motivo CHECK (
    (status = 'descartado') = (discarded_reason IS NOT NULL)
  ),

  -- El mismo desafío no propone dos veces la misma capacidad.
  CONSTRAINT match_candidate_unico UNIQUE (challenge_id, capability_id)
);

-- Soporte de la clave foránea compuesta que impone RF-004.
CREATE UNIQUE INDEX IF NOT EXISTS match_candidate_id_invitable_uq
  ON match_candidate (id, invitable);

CREATE INDEX IF NOT EXISTS match_candidate_challenge_idx
  ON match_candidate (challenge_id, status);
CREATE INDEX IF NOT EXISTS match_candidate_capability_idx
  ON match_candidate (capability_id);

-- -------------------------------------------------------------- invitaciones
CREATE TABLE IF NOT EXISTS collaboration_invitation (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organization(id),
  candidate_id    uuid NOT NULL,

  -- RF-004, segunda mitad. Siempre `true` por el CHECK, y la clave foránea
  -- compuesta de abajo la contrasta contra `match_candidate.invitable`. Efecto:
  -- **no se puede invitar a un candidato que no está en shortlist**, y como la
  -- shortlist exige sello humano, ninguna recomendación llega sola hasta aquí.
  candidate_invitable boolean NOT NULL DEFAULT true,

  message   text,
  status    text NOT NULL DEFAULT 'enviada',
  sent_by   uuid REFERENCES vt_identity(id),
  sent_at   timestamptz NOT NULL DEFAULT now(),
  -- RF-007. La expiración es una fecha, no un estado que alguien deba recordar
  -- poner: se calcula comparando con `now()`, y `status='expirada'` sólo la
  -- materializa.
  expires_at   timestamptz NOT NULL,
  responded_at timestamptz,
  response_note text,

  CONSTRAINT collaboration_invitation_status_check
    CHECK (status = ANY (ARRAY['enviada','aceptada','rechazada','expirada'])),

  -- RF-007: una respuesta tiene fecha. 'expirada' no la lleva porque no la
  -- respondió nadie: la marcó el paso del tiempo.
  CONSTRAINT collaboration_invitation_respuesta_coherente CHECK (
    (status IN ('aceptada','rechazada')) = (responded_at IS NOT NULL)
  ),

  CONSTRAINT collaboration_invitation_vence_despues
    CHECK (expires_at > sent_at),

  CONSTRAINT collaboration_invitation_invitable
    CHECK (candidate_invitable),

  -- Aquí vive el control. Apunta al índice único (id, invitable).
  CONSTRAINT collaboration_invitation_candidato_en_shortlist
    FOREIGN KEY (candidate_id, candidate_invitable)
    REFERENCES match_candidate (id, invitable)
);

CREATE INDEX IF NOT EXISTS collaboration_invitation_candidate_idx
  ON collaboration_invitation (candidate_id);
CREATE INDEX IF NOT EXISTS collaboration_invitation_pendientes_idx
  ON collaboration_invitation (expires_at)
  WHERE status = 'enviada';

-- ---------------------------------------------------------------------- RLS
ALTER TABLE match_candidate          ENABLE ROW LEVEL SECURITY;
ALTER TABLE match_candidate          FORCE  ROW LEVEL SECURITY;
ALTER TABLE collaboration_invitation ENABLE ROW LEVEL SECURITY;
ALTER TABLE collaboration_invitation FORCE  ROW LEVEL SECURITY;

-- Aislamiento estricto por la organización que BUSCA. La organización invitada
-- no ve el candidato ni la invitación por esta vía, y es deliberado: qué
-- alternativas evaluó una institución antes de invitar es información suya. Lo
-- que la invitada tiene que ver —que la han invitado— es un incremento aparte y
-- necesita su propia decisión de producto sobre qué se le muestra.
CREATE POLICY match_candidate_tenant_isolation ON match_candidate
  USING      (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());

CREATE POLICY collaboration_invitation_tenant_isolation ON collaboration_invitation
  USING      (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());

-- ------------------------------------------------------------------- grants
-- Sin DELETE: un candidato descartado se marca, no se borra. Saber qué se
-- descartó y por qué es la mitad del valor de RF-010 —volver a matching—.
GRANT SELECT, INSERT, UPDATE ON match_candidate          TO vt_app_runtime;
GRANT SELECT, INSERT, UPDATE ON collaboration_invitation TO vt_app_runtime;

COMMIT;
