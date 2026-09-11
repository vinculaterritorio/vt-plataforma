-- =============================================================================
-- 0017 — Convenios y alianzas (M06)
--
-- Requisitos, según ANX-08 hoja 4:
--   VT-M06-RF-001 registrar Agreement            -> agreement
--   VT-M06-RF-002 múltiples organizaciones       -> agreement_organization
--   VT-M06-RF-003 registrar vigencia             -> valid_from / valid_until
--   VT-M06-RF-004 documentos y versiones         -> file_asset, ver «DOCUMENTOS»
--   VT-M06-RF-005 relacionar proyectos           -> agreement_project
--   VT-M06-RF-006 medir activos e inactivos      -> ver «VENCIDO NO SE GUARDA»
--   VT-M06-RF-007 alertar vencimientos           -> índice + servicio
--   VT-M06-RF-008 compromisos específicos (P2)   -> no implementado, ver abajo
--
-- ------------------------------------------------------- VENCIDO NO SE GUARDA
--
-- `status` admite `borrador`, `vigente` y `terminado`. **NO admite `vencido`**, y
-- un CHECK lo impide.
--
-- El motivo es que «vencido» no es un estado: es una comparación con la fecha de
-- hoy. Guardarlo obliga a que alguien ejecute algo para que sea cierto, y el día
-- que nadie lo ejecute el sistema dirá «vigente» de un convenio caducado hace
-- meses. Eso es peor que no tener el campo: es una mentira con aspecto de dato.
-- Se deriva al leer, comparando `valid_until` con `now()`.
--
-- **Y sí es distinto de lo que se hizo con las invitaciones en 0014**, donde
-- `expirada` sí se materializa. La diferencia es real: la caducidad de una
-- invitación es un hecho terminal —la ventana se cerró y no vuelve a abrirse—,
-- mientras que un convenio vencido puede renovarse mañana y volver a estar
-- vigente. Un estado que puede desandarse no se guarda.
--
-- `terminado` sí se guarda: eso lo decide una persona, no el calendario.
--
-- --------------------------------------------------------------- DOCUMENTOS
--
-- RF-004 pide «documentos y versiones». Los documentos van en `file_asset`, que
-- 0016 generalizó, con `subject_type = 'agreement'`.
--
-- Las versiones **no llevan columna propia**: `file_asset` es append-only —no
-- tiene concedidos DELETE ni UPDATE— así que cada carga se conserva y el orden
-- por fecha ES el historial. Añadir un número de versión que nadie sabe cómo
-- rellenar produciría una columna llena de unos.
--
-- Lo que NO se modela es la adenda, que es una figura jurídica distinta de «otro
-- archivo». Modelarla exige decidir qué relación tiene con el convenio original
-- —lo sustituye, lo amplía, lo prorroga— y eso es decisión de negocio.
--
-- RF-008 (P2, «compromisos específicos cuando corresponda») tampoco: «cuando
-- corresponda» no dice cuándo, y ya existe `meeting_agreement` para compromisos
-- con responsable y fecha. Duplicarlo aquí sin saber en qué se diferencian daría
-- dos sitios donde buscar lo mismo.
-- =============================================================================

BEGIN;

-- Los convenios entran como sujeto válido de archivo (extiende el CHECK de 0016).
ALTER TABLE file_asset DROP CONSTRAINT IF EXISTS file_asset_subject_type_check;
ALTER TABLE file_asset ADD CONSTRAINT file_asset_subject_type_check
  CHECK (subject_type IS NULL
         OR subject_type = ANY (ARRAY['meeting','project','challenge','agreement']));

-- ----------------------------------------------------------------- convenios
CREATE TABLE IF NOT EXISTS agreement (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- La organización que lo REGISTRA y lo gobierna. Las demás partes van en
  -- `agreement_organization`; ésta es además quien lo ve por RLS.
  organization_id uuid NOT NULL REFERENCES organization(id),

  title text NOT NULL,
  kind  text NOT NULL DEFAULT 'marco',
  summary text,

  -- RF-003. `signed_on` es cuándo se firmó; la vigencia es otra cosa y puede
  -- empezar después.
  signed_on   date,
  valid_from  date,
  valid_until date,

  status text NOT NULL DEFAULT 'borrador',
  -- Sólo para `terminado`: por qué se cortó antes de tiempo.
  terminated_on date,
  termination_note text,

  created_by uuid REFERENCES vt_identity(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT agreement_kind_check
    CHECK (kind = ANY (ARRAY['marco','especifico','carta_intencion','memorandum'])),

  -- Ver «VENCIDO NO SE GUARDA». La ausencia de 'vencido' es el punto.
  CONSTRAINT agreement_status_check
    CHECK (status = ANY (ARRAY['borrador','vigente','terminado'])),

  CONSTRAINT agreement_vigencia_ordenada
    CHECK (valid_until IS NULL OR valid_from IS NULL OR valid_until >= valid_from),

  -- Un convenio vigente sin fechas no se puede medir ni alertar, que son RF-006
  -- y RF-007. En borrador puede faltarle todo.
  CONSTRAINT agreement_vigente_con_fechas CHECK (
    status <> 'vigente' OR (valid_from IS NOT NULL AND valid_until IS NOT NULL)
  ),

  -- Terminar es una decisión con fecha y motivo. Sin ellos, «terminado» no dice
  -- ni cuándo dejó de valer ni por qué. Diez caracteres, los mismos que la nota
  -- de cierre de un proyecto (0012): con cinco cabe «corto», que no explica nada.
  CONSTRAINT agreement_terminacion_coherente CHECK (
    (status = 'terminado')
    = (terminated_on IS NOT NULL AND length(btrim(coalesce(termination_note,''))) >= 10)
  )
);

-- RF-007: los que vencen pronto y siguen vigentes. Índice parcial porque es la
-- única consulta que importa de las vencidas.
CREATE INDEX IF NOT EXISTS agreement_vence_idx ON agreement (valid_until)
  WHERE status = 'vigente';
CREATE INDEX IF NOT EXISTS agreement_org_idx ON agreement (organization_id, status);

-- ------------------------------------------------------------------- partes
CREATE TABLE IF NOT EXISTS agreement_organization (
  agreement_id    uuid NOT NULL REFERENCES agreement(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES organization(id),
  role      text NOT NULL DEFAULT 'firmante',
  added_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (agreement_id, organization_id),
  CONSTRAINT agreement_organization_role_check
    CHECK (role = ANY (ARRAY['firmante','adherente','patrocinador']))
);

-- ------------------------------------------------------- convenios ↔ proyectos
-- RF-005. La tabla intermedia y no una columna en `project`: un proyecto puede
-- ampararse en más de un convenio, y un convenio cubre varios proyectos.
CREATE TABLE IF NOT EXISTS agreement_project (
  agreement_id uuid NOT NULL REFERENCES agreement(id) ON DELETE CASCADE,
  project_id   uuid NOT NULL REFERENCES project(id)   ON DELETE CASCADE,
  linked_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (agreement_id, project_id)
);

-- ---------------------------------------------------------------------- RLS
ALTER TABLE agreement              ENABLE ROW LEVEL SECURITY;
ALTER TABLE agreement              FORCE  ROW LEVEL SECURITY;
ALTER TABLE agreement_organization ENABLE ROW LEVEL SECURITY;
ALTER TABLE agreement_organization FORCE  ROW LEVEL SECURITY;
ALTER TABLE agreement_project      ENABLE ROW LEVEL SECURITY;
ALTER TABLE agreement_project      FORCE  ROW LEVEL SECURITY;

CREATE POLICY agreement_tenant_isolation ON agreement
  USING      (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());

-- Las dos tablas puente se filtran por su convenio, que ya está aislado. Mismo
-- patrón que `project_member` en 0012.
CREATE POLICY agreement_organization_tenant_isolation ON agreement_organization
  USING      (EXISTS (SELECT 1 FROM agreement a WHERE a.id = agreement_id))
  WITH CHECK (EXISTS (SELECT 1 FROM agreement a WHERE a.id = agreement_id));

CREATE POLICY agreement_project_tenant_isolation ON agreement_project
  USING      (EXISTS (SELECT 1 FROM agreement a WHERE a.id = agreement_id))
  WITH CHECK (EXISTS (SELECT 1 FROM agreement a WHERE a.id = agreement_id));

-- ------------------------------------------------------------------- grants
-- Sin DELETE: un convenio no se borra, se termina. Borrar el registro de algo
-- que se firmó es exactamente lo que un módulo de convenios no debe permitir.
GRANT SELECT, INSERT, UPDATE ON agreement TO vt_app_runtime;
-- UPDATE en `agreement_organization` porque cambiar el papel de una parte
-- —firmante a adherente— es legitimo, y se hace con ON CONFLICT DO UPDATE. Sin
-- el, la insercion repetida da «permission denied» y la ruta responde 500. Lo
-- caz el test por HTTP: un `tx` falso no comprueba permisos.
GRANT SELECT, INSERT, UPDATE, DELETE ON agreement_organization TO vt_app_runtime;
GRANT SELECT, INSERT, DELETE ON agreement_project TO vt_app_runtime;
-- Las dos puente SÍ llevan DELETE: relacionar un proyecto por error y no poder
-- deshacerlo dejaría una relación falsa para siempre, y ahí no hay nada firmado
-- que proteger.

COMMIT;
