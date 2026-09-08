-- =============================================================================
-- 0036 — El ciclo de vida del desafío (M03).
--
-- Requisitos de ANX-08 hoja 4 que esta migración vuelve alcanzables:
--   VT-M03-RF-004 P1  ejecutar revisión de admisibilidad
--   VT-M03-RF-005 P1  solicitar antecedentes adicionales
--   VT-M03-RF-006 P1  clasificar Challenges mediante taxonomías
--   VT-M03-RF-007 P1  priorizar sin confundir prioridad con admisibilidad
--   VT-M03-RF-009 P1  enviar Challenge al proceso de matching
--   VT-M03-RF-010 P1  cerrar Challenge manteniendo motivo e historial
--   VT-M03-RF-008 P0  confidencialidad y nivel de visibilidad (se refuerza)
--
-- --------------------------------------------------------------- EL AGUJERO
--
-- `challenge` admite cinco estados desde 0002 y NUNCA sale del primero. El
-- único UPDATE de todo el API es el de title/objective/scope, así que los seis
-- requisitos de arriba no eran «están a medias»: eran inalcanzables. El síntoma
-- visible estaba en la ficha: `locked = row.status !== 'draft'` no se activaba
-- jamás y el texto «Este desafío ya no está en borrador» era código muerto.
--
-- ------------------------------------------------- POR QUÉ UN DISPARADOR Y NO IFS
--
-- Un CHECK sólo ve la fila NUEVA. «De draft no se salta a published» habla de
-- dos filas —la vieja y la nueva—, y eso sólo lo ve un disparador. La lección
-- ya se pagó en M08 (ver la cabecera de 0035): lo que el CHECK no puede mirar
-- no se deja al servicio, porque el servicio se olvida y el motor no.
--
-- El reparto es explícito y está escrito al lado de cada control:
--   · CHECK      → coherencia dentro de la fila (cierre, visibilidad, revisión).
--   · Disparador → todo lo que compara con el estado anterior (el grafo).
--   · FK compuesta → que la clasificación no cruce de organización.
--
-- ------------------------------------------------------------------- EL GRAFO
--
--        draft ──envía a revisión──▶ submitted
--          ▲                          │  │  │
--          └──pide antecedentes───────┘  │  └──inadmisible──▶ closed
--                                        │
--                                 declara admisible
--                                        ▼
--                                   admissible ──envía a matching──▶ published
--                                        │                              │
--          draft ──abandona──▶ closed ◀──┴──────────────────────────────┘
--
-- Ocho aristas y ninguna más. Lo que se deja FUERA, con su motivo:
--
--   · `admissible -> draft` y `published -> draft`. Volver atrás borraría una
--     decisión de admisibilidad sin dejar constancia de que se tomó. La salida
--     de un desafío que ya no sirve es cerrarlo con motivo (RF-010), que sí la
--     deja. Si más adelante hace falta reabrir, será una arista nueva con su
--     propio acto y su propio registro, no un retroceso silencioso.
--   · `draft -> admissible` y `submitted -> published`. Saltarse la revisión es
--     exactamente lo que RF-004 impide; saltarse la publicación explícita es lo
--     que VT-SEC-VIS-001 impide.
--   · Cualquier arista que salga de `closed`. Ver «el cierre es terminal».
--
-- --------------------------------------------- RF-007: LA ORTOGONALIDAD, MEDIDA
--
-- «Priorizar sin confundir prioridad con admisibilidad» no es un campo: es que
-- las dos dimensiones sean independientes. Un desafío urgente puede ser
-- inadmisible y uno admisible puede no correr prisa.
--
-- La forma de imponerlo en el motor no es una restricción que las relacione
-- —eso sería justamente confundirlas—, sino una que PROHÍBA relacionarlas: una
-- misma sentencia no puede tocar `status` y `priority` a la vez. Así no existe
-- ningún camino, ni por servicio ni por psql, en el que declarar admisible
-- arrastre una prioridad o al revés. Cada dimensión tiene su ruta, su evento de
-- auditoría y —el día que el dueño resuelva P-05— su permiso.
--
-- La ausencia de un CHECK no se puede probar; esta prohibición sí, y por los
-- dos lados: el UPDATE que mueve las dos cosas falla, y los dos UPDATE por
-- separado pasan.
--
-- ----------------------------------------------- RF-004: NADIE SE ADMITE A SÍ MISMO
--
-- Quién revisa es P-05 y sigue sin decidirse (apps/web/README.md la lleva como
-- «decision pending»), así que aquí NO se inventa la matriz de roles —la misma
-- postura que policy.guard.ts tomó para M05—. Lo que sí se puede afirmar sin
-- esperar a P-05 es que la revisión de admisibilidad no la hace quien creó el
-- desafío: si la hiciera, RF-004 sería teatro.
--
-- Y tiene que ir por IDENTIDAD, no por rol, porque en este mismo corpus María
-- (…031) tiene DOS membresías activas en UnACh —`gestor_institucional` (…011) y
-- `representante_empresarial` (…016)—. Una regla escrita sobre el rol la
-- esquivaría cambiando de contexto: crea con un sombrero, se admite con el
-- otro. `reviewed_by <> created_by` no se esquiva cambiando de sombrero.
--
-- --------------------------------------------------- RF-010: EL CIERRE ES TERMINAL
--
-- Cerrar exige motivo —CHECK, con longitud mínima como en `project` (0012)— y
-- deja la fila inmutable, igual que la firma de un indicador en 0032. Sin la
-- inmutabilidad el desvío obvio es de dos sentencias: reabrir, editar, volver a
-- cerrar con otro motivo, y el «historial» que pide el requisito sería una foto
-- que se puede retocar. El historial legible vive en `audit_event`, que ya es
-- append-only y ya tiene ruta (`/audit/challenge/:id`).
--
-- ------------------------------------------- RF-009: LO QUE ESTA MIGRACIÓN NO IMPONE
--
-- El motor PODRÍA impedir que `match_candidate` cuelgue de un desafío que nunca
-- se envió a matching —la técnica es la de 0014 y 0021: columna generada sobre
-- `status`, índice único y clave foránea compuesta—. NO se hace aquí, y el
-- motivo es medible: `matching-http.test.ts` monta su desafío en `draft` y le
-- cuelga candidatos, así que la restricción pondría en rojo una suite de M04
-- que no es de este frente. Queda anotado en el informe con el diff exacto.
--
-- Lo que sí impone esta migración es que enviar a matching TENGA consecuencia:
-- `published` obliga a que la visibilidad deje de ser privada (CHECK), y antes
-- de publicar obliga a que lo sea. Eso convierte RF-009 en un acto con efecto
-- observable en vez de una etiqueta.
-- =============================================================================
BEGIN;

-- ---------------------------------------------------------------------------
-- 0. Las filas que ya existen y que esta migración declara imposibles.
--
-- `challenge_admisible_lleva_revision` exige que un desafío admisible o
-- publicado tenga constancia de su revisión. Las filas anteriores a esta
-- migración no pueden tenerla: la columna no existía. Sobre una base vacía no
-- se nota; sobre cualquier base con un desafío publicado, la restricción muere
-- con «is violated by some row» y sin decir cuál.
--
-- Medido el 06-09-2026 aplicándola a `vt_dev`: una fila, publicada y con
-- visibilidad `private` —incoherente también para el otro CHECK— y con dos
-- candidatos de matching y una invitación colgando, así que borrarla arrastraba
-- datos de otros dos módulos.
--
-- No se reconcilia sola a propósito. Inventar un revisor sería inventar el dato
-- que RF-004 existe para exigir, y devolver la fila a borrador cambiaría en
-- silencio algo que alguien ve. La decisión es de quien opera; esto sólo se
-- asegura de que la reciba con los identificadores en la mano.
-- ---------------------------------------------------------------------------
DO $preflight$
BEGIN
  -- Por qué una restricción de prueba y no un SELECT: esta migración la aplica
  -- `vt_migrator`, y `challenge` lleva FORCE ROW LEVEL SECURITY desde 0004. Un
  -- SELECT desde aquí devuelve CERO FILAS aunque la tabla esté llena —sin
  -- tenant en la sesión no hay política que dé acceso—, así que el preflight
  -- evidente no dispara nunca y la migración muere igual, doce pasos más
  -- abajo, con «is violated by some row» y sin decir cuál. Medido: eso es
  -- exactamente lo que pasó al aplicarla a vt_dev el 06-09-2026.
  --
  -- La validación de un CHECK, en cambio, la hace el motor sobre la tabla
  -- entera y no la filtra RLS. Así que se pregunta con una restricción que se
  -- pone y se quita en el acto.
  EXECUTE 'ALTER TABLE challenge ADD CONSTRAINT challenge_preflight_del_ciclo '
          'CHECK (status <> ALL (ARRAY[''admissible'',''published'']))';
  EXECUTE 'ALTER TABLE challenge DROP CONSTRAINT challenge_preflight_del_ciclo';
EXCEPTION WHEN check_violation THEN
  RAISE EXCEPTION USING
    MESSAGE = 'Hay desafíos admisibles o publicados anteriores al ciclo de vida de M03',
    DETAIL  = 'No pueden cumplir challenge_admisible_lleva_revision: se crearon cuando no '
              'había revisión que registrar, ni visibilidad que subir al publicar.',
    HINT    = 'Míralas con un rol que no filtre RLS: '
              'SELECT id, title, status, visibility FROM challenge '
              'WHERE status IN (''admissible'',''published''); '
              'y decide qué es cada una ANTES de migrar: si nunca se revisó, devuélvela a '
              '''draft''; si ya no aplica, ciérrala. Reponer el estado publicado con su '
              'revisión se hace después, con las columnas ya creadas.';
END
$preflight$;

-- ---------------------------------------------------------------------------
-- 1. Las columnas del ciclo.
-- ---------------------------------------------------------------------------
ALTER TABLE challenge
  -- RF-007. Nulable a propósito: «sin priorizar» es un estado legítimo y
  -- distinto de «prioridad baja».
  ADD COLUMN IF NOT EXISTS priority            text,
  -- RF-004. Quién revisó y cuándo. Sin esto, «admisible» no dice quién lo dijo.
  ADD COLUMN IF NOT EXISTS reviewed_by         uuid REFERENCES vt_identity(id),
  ADD COLUMN IF NOT EXISTS reviewed_at         timestamptz,
  -- RF-005. Lo último que se pidió, para que la pantalla lo muestre sin ir a
  -- buscar al historial. El historial completo sigue en `audit_event`.
  ADD COLUMN IF NOT EXISTS info_request        text,
  ADD COLUMN IF NOT EXISTS info_requested_at   timestamptz,
  -- RF-009.
  ADD COLUMN IF NOT EXISTS sent_to_matching_at timestamptz,
  -- RF-010.
  ADD COLUMN IF NOT EXISTS closed_at           timestamptz,
  ADD COLUMN IF NOT EXISTS closed_by           uuid REFERENCES vt_identity(id),
  ADD COLUMN IF NOT EXISTS closure_reason      text;

ALTER TABLE challenge DROP CONSTRAINT IF EXISTS challenge_priority_check;
ALTER TABLE challenge ADD CONSTRAINT challenge_priority_check CHECK (
  priority IS NULL OR priority = ANY (ARRAY['alta','media','baja'])
);

-- RF-010. Las tres columnas del cierre van juntas o no va ninguna, y el motivo
-- tiene que ser un motivo: diez caracteres es el mismo umbral que `project`
-- (0012) y descarta el «ok» y el «.» que convierten el requisito en un trámite.
ALTER TABLE challenge DROP CONSTRAINT IF EXISTS challenge_cierre_coherente;
ALTER TABLE challenge ADD CONSTRAINT challenge_cierre_coherente CHECK (
  (status = 'closed') = (closed_at IS NOT NULL)
  AND (closed_at IS NULL) = (closed_by IS NULL)
  AND (closed_at IS NULL) = (closure_reason IS NULL)
  AND (closure_reason IS NULL OR char_length(btrim(closure_reason)) >= 10)
);

-- RF-004. Nadie firma su propia admisibilidad. Ver la nota larga de la cabecera:
-- va por identidad y no por rol porque una misma persona tiene dos membresías
-- con roles distintos en la misma organización.
ALTER TABLE challenge DROP CONSTRAINT IF EXISTS challenge_revision_no_es_autorrevision;
ALTER TABLE challenge ADD CONSTRAINT challenge_revision_no_es_autorrevision CHECK (
  reviewed_by IS NULL OR reviewed_by <> created_by
);

-- Y «admisible» sin constancia de la revisión sería una palabra. `published`
-- entra también porque se llega a él desde `admissible` y no se puede perder.
ALTER TABLE challenge DROP CONSTRAINT IF EXISTS challenge_admisible_lleva_revision;
ALTER TABLE challenge ADD CONSTRAINT challenge_admisible_lleva_revision CHECK (
  status <> ALL (ARRAY['admissible','published'])
  OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)
);

-- RF-005. Media solicitud no es solicitud, y una solicitud de antecedentes que
-- no dice qué falta no sirve para nada.
ALTER TABLE challenge DROP CONSTRAINT IF EXISTS challenge_antecedentes_coherentes;
ALTER TABLE challenge ADD CONSTRAINT challenge_antecedentes_coherentes CHECK (
  (info_request IS NULL) = (info_requested_at IS NULL)
  AND (info_request IS NULL OR char_length(btrim(info_request)) >= 10)
);

-- RF-008 (P0) + RF-009. La visibilidad sigue al estado, en las dos direcciones:
-- mientras no se publica es privada, y publicado deja de serlo. Sin la segunda
-- mitad, «enviar a matching» sería cambiar una etiqueta sin que nadie más
-- pudiera ver nada; sin la primera, un borrador podría estar en el ecosistema.
ALTER TABLE challenge DROP CONSTRAINT IF EXISTS challenge_visibilidad_sigue_al_estado;
ALTER TABLE challenge ADD CONSTRAINT challenge_visibilidad_sigue_al_estado CHECK (
  (status <> 'published' OR visibility <> 'private')
  -- `closed` no aparece: un desafío cerrado conserva la visibilidad que tenía.
  -- Uno cerrado por inadmisible nunca se publicó y sigue siendo privado; uno
  -- cerrado después de publicarse no se vuelve a ocultar.
  AND (status = ANY (ARRAY['published','closed']) OR visibility = 'private')
);

-- RF-009. El sello de «esto se envió a matching» sólo existe si se envió.
ALTER TABLE challenge DROP CONSTRAINT IF EXISTS challenge_matching_sellado;
ALTER TABLE challenge ADD CONSTRAINT challenge_matching_sellado CHECK (
  (status <> 'published' OR sent_to_matching_at IS NOT NULL)
  AND (sent_to_matching_at IS NULL OR status = ANY (ARRAY['published','closed']))
);

-- Listar «lo urgente de esta organización» sin recorrer la tabla.
CREATE INDEX IF NOT EXISTS challenge_org_priority_idx ON challenge (organization_id, priority);

-- ---------------------------------------------------------------------------
-- 2. El grafo, en el motor.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION challenge_ciclo_de_vida()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  arista text;
BEGIN
  -- (a) RF-010. Cerrado es terminal, y terminal quiere decir que la fila entera
  -- deja de moverse. Si sólo se bloqueara `status`, el rodeo serían dos
  -- sentencias: editar el motivo del cierre y dejarlo como si siempre hubiera
  -- sido ese.
  IF OLD.status = 'closed' THEN
    RAISE EXCEPTION
      'Un desafío cerrado no se modifica: «%» se cerró el %. El cierre conserva su motivo '
      'y su historial; lo que haya que retomar se registra como un desafío nuevo.',
      OLD.title, OLD.closed_at
      USING ERRCODE = 'raise_exception';
  END IF;

  -- (b) RF-007. Prioridad y admisibilidad no viajan en la misma sentencia. Ver
  -- la nota de la cabecera: esto es lo que hace que las dos dimensiones sean
  -- ortogonales de verdad y no sólo en la intención de quien escribió el
  -- servicio.
  IF NEW.status IS DISTINCT FROM OLD.status AND NEW.priority IS DISTINCT FROM OLD.priority THEN
    RAISE EXCEPTION
      'Prioridad y admisibilidad son dimensiones distintas y no se cambian en la misma '
      'operación: se intentó pasar de «%» a «%» y de prioridad % a % a la vez. Prioriza '
      'por su ruta y resuelve la admisibilidad por la suya.',
      OLD.status, NEW.status, COALESCE(OLD.priority, 'sin definir'),
      COALESCE(NEW.priority, 'sin definir')
      USING ERRCODE = 'raise_exception';
  END IF;

  -- Editar el borrador, priorizar o corregir cualquier otra cosa no es una
  -- transición y no tiene por qué pasar por el grafo.
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  arista := OLD.status || '->' || NEW.status;

  -- (c) Las ocho aristas legítimas. Cualquier otra combinación de los cinco
  -- estados del CHECK de 0002 se rechaza aquí.
  IF arista <> ALL (ARRAY[
        'draft->submitted',        -- se envía a revisión
        'submitted->draft',        -- RF-005: se piden antecedentes
        'submitted->admissible',   -- RF-004: se declara admisible
        'submitted->closed',       -- RF-004: se declara inadmisible y se cierra
        'admissible->published',   -- RF-009: se envía a matching
        'admissible->closed',      -- RF-010
        'published->closed',       -- RF-010
        'draft->closed'])          -- RF-010: se abandona el borrador
  THEN
    RAISE EXCEPTION
      'Un desafío no pasa de «%» a «%». Las transiciones posibles desde «%» están en la '
      'migración 0036; volver atrás no es una de ellas porque borraría una decisión ya '
      'tomada sin dejar constancia.',
      OLD.status, NEW.status, OLD.status
      USING ERRCODE = 'raise_exception';
  END IF;

  -- (d) Lo que cada arista exige. Un CHECK no puede pedirlo: son condiciones
  -- sobre el PASO, no sobre la fila resultante.

  -- RF-003. «Suficientemente estructurado» se mide aquí y no al crear: un
  -- desafío nace como se pueda, pero no se manda a revisar sin objetivo ni
  -- alcance. Medirlo al crear habría roto los fixtures de M13 y M04, que
  -- insertan desafíos sólo con título; medirlo aquí no rompe nada y es donde
  -- la exigencia tiene sentido, porque es lo que hay que revisar.
  IF arista = 'draft->submitted'
     AND (NEW.objective IS NULL OR btrim(NEW.objective) = ''
          OR NEW.scope IS NULL OR btrim(NEW.scope) = '')
  THEN
    RAISE EXCEPTION
      'Un desafío se envía a revisión con objetivo y alcance escritos: sin ellos no hay '
      'nada que revisar y la revisión de admisibilidad sería un trámite.'
      USING ERRCODE = 'raise_exception';
  END IF;

  -- RF-005. Devolver a borrador ES pedir antecedentes. Se exige que la
  -- solicitud sea NUEVA —no vale la de la vuelta anterior— y por eso se compara
  -- con `OLD.info_requested_at` y no con NULL.
  IF arista = 'submitted->draft'
     AND (NEW.info_request IS NULL
          OR NEW.info_requested_at IS NULL
          OR NEW.info_requested_at IS NOT DISTINCT FROM OLD.info_requested_at)
  THEN
    RAISE EXCEPTION
      'Devolver un desafío a borrador es pedir antecedentes: hay que decir cuáles. Sin el '
      'texto de la solicitud, quien lo recibe ve su desafío de vuelta y no sabe qué falta.'
      USING ERRCODE = 'raise_exception';
  END IF;

  -- RF-004. La constancia de la revisión tiene que ser de ESTA revisión. Sin la
  -- comparación con OLD, un desafío devuelto a borrador y reenviado se declara
  -- admisible reusando la firma de la revisión anterior.
  IF arista = 'submitted->admissible'
     AND (NEW.reviewed_at IS NULL OR NEW.reviewed_at IS NOT DISTINCT FROM OLD.reviewed_at)
  THEN
    RAISE EXCEPTION
      'Declarar admisible exige dejar constancia de quién revisó y cuándo, en esta misma '
      'revisión. Reusar la constancia de una revisión anterior no es revisar.'
      USING ERRCODE = 'raise_exception';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS challenge_el_ciclo_lo_manda_el_motor ON challenge;
CREATE TRIGGER challenge_el_ciclo_lo_manda_el_motor
  BEFORE UPDATE ON challenge
  FOR EACH ROW
  EXECUTE FUNCTION challenge_ciclo_de_vida();

-- ---------------------------------------------------------------------------
-- 3. RF-006 — la clasificación.
--
-- Se reusa `capability_taxonomy` y NO se crea un árbol propio. 0013 la creó
-- COMPARTIDA y sin organización justamente para que no hubiera trece taxonomías
-- con nombres parecidos, y clasificar el problema y la capacidad con el mismo
-- vocabulario es lo que hace comparable a los dos: es la materia prima de
-- VT-M04-RF-001, «buscar capacidades compatibles con un Challenge». Dos árboles
-- distintos harían esa comparación imposible el día que se quiera automatizar.
--
-- Tabla de unión y no una columna: el requisito dice «taxonomías», en plural, y
-- un desafío real cruza más de una categoría.
-- ---------------------------------------------------------------------------

-- La clave que hace posible la foránea compuesta de abajo. `id` ya es PRIMARY
-- KEY, así que este índice no añade unicidad nueva: añade la PAREJA sobre la
-- que se puede apoyar una foránea.
CREATE UNIQUE INDEX IF NOT EXISTS challenge_id_organizacion_unico
  ON challenge (id, organization_id);

CREATE TABLE IF NOT EXISTS challenge_taxonomy (
  challenge_id    uuid NOT NULL,
  taxonomy_id     uuid NOT NULL REFERENCES capability_taxonomy(id),
  -- Copia del tenant del desafío. No es redundancia: es lo que permite que RLS
  -- filtre esta tabla sin ir a buscar el desafío, y la foránea compuesta de
  -- abajo es lo que impide que la copia mienta.
  organization_id uuid NOT NULL REFERENCES organization(id),
  added_by        uuid REFERENCES vt_identity(id),
  added_at        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (challenge_id, taxonomy_id),
  -- El control de tenant, en el motor. Sin la pareja, una organización podría
  -- clasificar el desafío de otra: RLS la dejaría escribir la fila porque
  -- `organization_id` sería el suyo, y la foránea simple a `challenge(id)` no
  -- mira de quién es el desafío. Con la pareja, el motor exige que el desafío
  -- SEA de esa organización.
  CONSTRAINT challenge_taxonomy_es_de_su_desafio
    FOREIGN KEY (challenge_id, organization_id)
    REFERENCES challenge (id, organization_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS challenge_taxonomy_nodo_idx ON challenge_taxonomy (taxonomy_id);

ALTER TABLE challenge_taxonomy ENABLE ROW LEVEL SECURITY;
ALTER TABLE challenge_taxonomy FORCE  ROW LEVEL SECURITY;

-- `DROP … IF EXISTS` antes del CREATE, como en el resto del archivo: una
-- migración que no se puede volver a aplicar sobre una base que ya la tiene se
-- descubre a mitad, con la mitad de arriba puesta y la de abajo no.
DROP POLICY IF EXISTS challenge_taxonomy_tenant_isolation ON challenge_taxonomy;
CREATE POLICY challenge_taxonomy_tenant_isolation ON challenge_taxonomy
  USING      (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());

-- Sin UPDATE: una etiqueta se pone o se quita. Cambiarla en sitio dejaría el
-- historial diciendo que siempre estuvo la nueva.
GRANT SELECT, INSERT, DELETE ON challenge_taxonomy TO vt_app_runtime;

-- El cierre congela también la clasificación. Si no, «cerrado con su historial»
-- convive con una clasificación que se puede reescribir después, y el informe
-- de por qué se cerró deja de cuadrar con las etiquetas que lo acompañan.
CREATE OR REPLACE FUNCTION challenge_taxonomy_no_toca_cerrado()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  estado text;
BEGIN
  SELECT status INTO estado
    FROM challenge
   WHERE id = COALESCE(NEW.challenge_id, OLD.challenge_id);

  IF NOT FOUND THEN
    -- Al borrar el desafío, el CASCADE llega aquí cuando la fila padre ya no se
    -- ve: eso es limpieza legítima y se deja pasar.
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    -- En un INSERT, en cambio, no encontrarlo NO es «no existe»: este SELECT
    -- pasa por RLS, así que devuelve cero filas —y no un error— tanto si la
    -- transacción no fijó `vt.organization_id` como si el desafío es de OTRA
    -- organización. Las dos son la misma señal desde aquí dentro y las dos
    -- tienen que parar el INSERT. Callarse dejaría el control escrito y sin
    -- ejecutar, que es el peor de los dos mundos.
    --
    -- Medido: sin este RAISE, clasificar el desafío de otra organización pasaba
    -- de largo por el disparador y sólo lo frenaba la foránea compuesta de más
    -- arriba; con él lo frenan las dos, y el mensaje dice qué mirar.
    RAISE EXCEPTION
      'No se pudo leer el desafío % para clasificarlo: o no es de tu organización, o la '
      'transacción no fijó el contexto de organización. En los dos casos RLS devuelve cero '
      'filas y no un error.', NEW.challenge_id
      USING ERRCODE = 'raise_exception';
  END IF;

  IF estado = 'closed' THEN
    RAISE EXCEPTION
      'Un desafío cerrado no se reclasifica: su clasificación es parte de lo que quedó '
      'registrado al cerrarlo.'
      USING ERRCODE = 'raise_exception';
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS challenge_taxonomy_el_cierre_congela ON challenge_taxonomy;
CREATE TRIGGER challenge_taxonomy_el_cierre_congela
  BEFORE INSERT OR DELETE ON challenge_taxonomy
  FOR EACH ROW
  EXECUTE FUNCTION challenge_taxonomy_no_toca_cerrado();

COMMIT;
