-- =============================================================================
-- 0043 — Registro de incidentes de seguridad.
--
-- VT-SEC-IR-001 (P0): «registrar incidentes de seguridad relevantes con alcance,
-- impacto, acciones y cierre». La declaración de trazabilidad decía, medido: «no
-- existe registro de incidentes: `audit_event` y `auth_event` registran hechos
-- del producto, no incidentes. Es un proceso con su tabla, y hoy no hay ni una
-- ni otro».
--
-- Esto es la tabla. El proceso —quién declara un incidente, en cuánto tiempo, a
-- quién se avisa— es del dueño, y esta migración no lo inventa: se limita a
-- garantizar que, cuando alguien lo escriba, no pueda escribirlo a medias.
--
-- ------------------------------------------------------ POR QUÉ NO LLEVA RLS
--
-- Un incidente de seguridad es de la PLATAFORMA, no de un tenant. La fuga de una
-- credencial de servicio o un fallo del proveedor de identidad no pertenecen a
-- una organización, y ponerlos bajo `organization_id` obligaría a elegir una
-- —o a repetir el incidente cinco veces—. Se registra una vez, y quien lo lee
-- es quien administra la plataforma (C-16).
--
-- `affected_organizations` guarda a quién alcanzó, que es cosa distinta de a
-- quién pertenece. Es un array y puede estar vacío: un incidente puede no haber
-- alcanzado a nadie y seguir siendo un incidente.
--
-- --------------------------------------------- POR QUÉ AQUÍ SÍ HAY TEXTO LIBRE
--
-- `audit_event.detail` no admite texto libre desde la migración 0040, y esto no
-- lo contradice: aquella regla existe porque la bitácora es un registro
-- automático de hechos del producto, donde una frase escrita por una persona
-- acaba arrastrando datos personales sin que nadie lo decida. Aquí es al revés:
-- el alcance, el impacto y las acciones **son** prosa por definición —el
-- requisito los pide con esas palabras— y los escribe deliberadamente quien
-- administra la plataforma. Un campo de dominio para texto es exactamente lo
-- que la 0040 pedía usar en vez de la bitácora.
--
-- -------------------------------------------------------------- EL CIERRE
--
-- Cerrar exige nota, como cerrar un proyecto o un desafío. Y un incidente
-- cerrado **no se edita**: lo impide un trigger, no una regla de servicio. Si
-- aparece algo nuevo después del cierre, se registra un incidente nuevo que lo
-- referencia; reescribir el cierre de un incidente de seguridad es exactamente
-- lo que un registro de incidentes existe para impedir.
--
-- Sin DELETE, como todo lo que es evidencia en este repositorio.
--
-- Ejecutar como vt_migrator.
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS security_incident (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Cuándo se detectó, que no es cuándo se registró (`created_at`). La
  -- diferencia entre las dos es un dato del proceso, y se pierde si sólo se
  -- guarda una.
  detected_at   timestamptz NOT NULL,

  severity      text NOT NULL CHECK (severity IN ('baja','media','alta','critica')),

  title         text NOT NULL,
  scope         text NOT NULL,   -- alcance
  impact        text NOT NULL,   -- impacto
  actions       text NOT NULL,   -- acciones tomadas

  affected_organizations uuid[] NOT NULL DEFAULT '{}',

  status        text NOT NULL DEFAULT 'abierto'
                CHECK (status IN ('abierto','contenido','cerrado')),

  closed_at     timestamptz,
  closure_note  text,

  reported_by   uuid NOT NULL REFERENCES vt_identity(id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),

  -- Los cuatro que el requisito nombra, y ninguno vacío: un incidente sin
  -- alcance ni impacto escritos no informa nada y ocupa sitio como si sí.
  CONSTRAINT incidente_campos_con_contenido CHECK (
    length(btrim(title))   >= 8 AND
    length(btrim(scope))   >= 8 AND
    length(btrim(impact))  >= 8 AND
    length(btrim(actions)) >= 8
  ),

  -- El cierre es entero o no es: fecha y nota van juntas, y sólo con el estado
  -- 'cerrado'. Sin esto, un incidente podría figurar cerrado sin decir cómo.
  CONSTRAINT incidente_cierre_entero CHECK (
    (status = 'cerrado') = (closed_at IS NOT NULL)
    AND (closed_at IS NULL) = (closure_note IS NULL)
  ),
  CONSTRAINT incidente_nota_de_cierre_util CHECK (
    closure_note IS NULL OR length(btrim(closure_note)) >= 20
  ),

  -- Detectarlo después de registrarlo es imposible; permitirlo deja fechas que
  -- nadie puede interpretar más tarde.
  CONSTRAINT incidente_detectado_antes_de_registrarse CHECK (detected_at <= created_at)
);

CREATE INDEX IF NOT EXISTS security_incident_abiertos_idx
  ON security_incident (detected_at DESC) WHERE status <> 'cerrado';

-- ------------------------------------------------------------------ el cierre
CREATE OR REPLACE FUNCTION security_incident_cerrado_no_se_edita()
RETURNS trigger
LANGUAGE plpgsql
AS $fn$
BEGIN
  IF OLD.status = 'cerrado' THEN
    RAISE EXCEPTION 'Un incidente cerrado no se edita: registra uno nuevo que lo referencie'
      USING ERRCODE = 'check_violation';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS security_incident_no_se_reescribe ON security_incident;
CREATE TRIGGER security_incident_no_se_reescribe
  BEFORE UPDATE ON security_incident
  FOR EACH ROW EXECUTE FUNCTION security_incident_cerrado_no_se_edita();

GRANT SELECT, INSERT, UPDATE ON security_incident TO vt_app_runtime;

COMMIT;
