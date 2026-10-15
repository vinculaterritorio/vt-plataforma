-- =============================================================================
-- 0109 — el hito, el entregable y el riesgo de un proyecto son de la
-- organización de su proyecto (#377).
--
-- Origen: hallazgo H-375-1 del constructor de #375 (0108). Sigue el patrón de
-- la 0102 y la 0104 (clave compuesta validando, ventana con recuento que
-- aborta, I-25) y de la 0108 (cable trampa de propietario y de las claves de
-- partida; postcondición por valores exactos de catálogo).
-- Requisitos: VT-SEC-TEN-001/004 (aislamiento entre organizaciones);
-- VT-M05-RF-005 (hitos), VT-M05-RF-006 (entregables) y VT-M05-RF-007 (riesgos).
--
-- ─── QUÉ HABÍA ──────────────────────────────────────────────────────────────
-- `milestone.project_id`, `deliverable.project_id` y `project_risk.project_id`
-- (0012) son claves foráneas LLANAS a `project (id)`. La integridad
-- referencial no pasa por la RLS, así que no exige que el hijo sea de la
-- organización del proyecto. Medido sobre un clon con las 94 migraciones hasta
-- la 0108, como `vt_app_runtime` con el inquilino de la empresa C, que NO ve el
-- proyecto de A (0 filas): C da de alta un hito, un entregable y un riesgo
-- SUYOS en el proyecto de A, y la base acepta los tres (también por UPDATE de
-- `project_id`, por INSERT … ON CONFLICT DO UPDATE y en un INSERT … SELECT con
-- una fila propia y una ajena; suite `db/tests/m05-el-hijo-es-de-su-proyecto.sql`).
-- Hoy no es alcanzable por HTTP: `crearHito`, `crearEntregable` y
-- `registrarRiesgo` (project.service.ts) llaman a `exigirProyecto` (el proyecto
-- visible, y `project` sólo lo ve su organización) y escriben
-- `ctx.organizationId`; `cumplirHito`, `entregarEntregable` y
-- `cambiarEstadoRiesgo` no tocan ni `project_id` ni `organization_id`. Es la
-- segunda barrera la que falta.
--
-- ─── QUÉ HIJOS DE `project` CIERRA Y CUÁLES NO (medido, no supuesto) ────────
-- Las siete claves que apuntan a `project (id)`, medidas en el catálogo:
--   · `milestone`, `deliverable`, `project_risk` (0012): TIENEN
--     `organization_id` NOT NULL y su política `<tabla>_tenant_isolation` lo
--     ata al inquilino al leer y al escribir. Es la organización que ve el hijo,
--     y el API la escribe igual a la del proyecto. Por eso: CLAVE COMPUESTA
--     `(project_id, organization_id)` → `project (id, organization_id)`. Ata
--     también al propietario, al superusuario y al lado referenciado (mover el
--     proyecto de organización con hijos).
--   · `project_organization` y `project_member` (0012): representan a OTRAS
--     organizaciones a propósito (co-ejecutoras, beneficiarias; miembros de
--     ellas, VT-M05-RF-003/004, VT-DAT-008). No se cierran por organización.
--     Su escritura ya la limita la 0084: sólo la dueña del proyecto (política
--     `… la_agrega_la_duena`, medida: C no agrega una parte al proyecto de A,
--     42501 de RLS). Sin barrera para el propietario ni el superusuario.
--   · `agreement_project` (0017) y `funding_application.project_id` (0018):
--     también llanas, y medido que C enlaza el proyecto de A desde SU convenio
--     o SU postulación como `vt_app_runtime`. El API lo impide (comprueba el
--     proyecto visible). NO se cierran aquí: un convenio es multiinstitucional
--     (`agreement_organization`) y una postulación tiene partes con papel
--     `asesor` u `operador` (`funding_application_party`); si un convenio o una
--     postulación de una organización puede amparar el proyecto de OTRA es una
--     decisión de producto, no documentada. Quedan escritas para el dueño.
--
-- Sin rama de alcance (I-27): la RLS de `project` no tiene alcance alguno y la
-- clave no mira la sesión.
--
-- Rechazo: SQLSTATE 23503 y nombre propio
-- (`milestone_misma_organizacion_que_su_proyecto`,
-- `deliverable_misma_organizacion_que_su_proyecto`,
-- `project_risk_misma_organizacion_que_su_proyecto`). No se traduce en el API:
-- no es alcanzable (ver arriba); quien escriba sin `exigirProyecto` recibe un
-- 500, no una referencia cruzada (mismo criterio que la 0104 y la 0108).
--
-- ─── LAS FILAS QUE YA VIOLAN: SE NOMBRAN Y SE ABORTA (I-25) ─────────────────
-- Un hito, entregable o riesgo que YA es de otra organización que su proyecto
-- es lo que esta migración prohíbe: si hay alguno, aborta y los nombra (sólo
-- identificadores: `title`, `description` y `mitigation` pueden llevar datos
-- personales y no salen), sin corregir ni borrar. No hay huérfanos posibles: la
-- clave llana lo impide. Sin `NOT VALID`: hecho por `vt_migrator` bajo RLS
-- forzada, la validación vería cero filas (H-1). Para mirar de verdad, el
-- propietario quita el forzado de las cuatro tablas dentro de la transacción,
-- bajo bloqueo exclusivo (LEARN-061/#339):
--   · `SET LOCAL row_security = off`: lo que la RLS filtraría da ERROR;
--   · `LOCK … ACCESS EXCLUSIVE` con `lock_timeout` de 10 s antes de mover nada;
--   · `NO FORCE`, recuento, clave única, tres claves compuestas validando,
--     `FORCE` otra vez;
--   · postcondición sobre el catálogo que aborta, por valores exactos:
--     `pg_get_constraintdef`, `convalidated`, `confdeltype/confupdtype`,
--     `confmatchtype` y `conindid` de las tres claves; la única; las tres
--     claves llanas de partida intactas (de ellas cuelga el borrado en
--     cascada); y los cuatro disparadores de integridad referencial de cada
--     clave, internos y encendidos (`tgenabled`, CONTRA de #377 H-1).
-- Mientras corre, NADIE lee ni escribe proyectos, hitos, entregables ni
-- riesgos: va RETENIDA (`RETENIDAS.txt`).
--
-- ─── COSTE ACEPTADO ─────────────────────────────────────────────────────────
-- La clave única nueva de `project` es un índice más (dos uuid por proyecto).
-- Mover un proyecto de organización (sólo superusuario: la aplicación no
-- puede, lo rechaza el WITH CHECK de `project_tenant_isolation`) con hitos,
-- entregables o riesgos falla con 23503: se mueven en UNA sentencia (CTE) con
-- sus hijos, y un entregable con evidencia choca además con la 0108. No hay
-- guion: ninguna operación del runbook mueve proyectos.
--
-- ─── LO QUE NO CIERRA ───────────────────────────────────────────────────────
--   · `project_organization`, `project_member`, `agreement_project` y
--     `funding_application.project_id`: ver arriba.
--   · Los sujetos POLIMÓRFICOS con tipo `project` (`meeting`, `audit_event`,
--     `ai_interaction`, `knowledge_asset`): no son claves; la 0105 cubre sólo el
--     tipo `need` y la 0107 los documentos. Fuera de #377.
--   · Las tres claves llanas `<tabla>_project_id_fkey` quedan redundantes en
--     contenido y se conservan: llevan el `ON DELETE CASCADE` del proyecto, y
--     con un id inexistente responde ella, con su nombre.
--
-- ─── LO QUE NO SE HACE ──────────────────────────────────────────────────────
-- Ni SECURITY DEFINER, ni BYPASSRLS, ni `USING (true)`, ni GRANT, ni política,
-- ni disparador. Ninguna tabla ni columna nueva: la huella RLS no cambia.
--
-- ─── CÓMO SE REVIERTE (como dueño de las tablas; no se pierde ningún dato) ──
--   ALTER TABLE milestone    DROP CONSTRAINT IF EXISTS milestone_misma_organizacion_que_su_proyecto;
--   ALTER TABLE deliverable  DROP CONSTRAINT IF EXISTS deliverable_misma_organizacion_que_su_proyecto;
--   ALTER TABLE project_risk DROP CONSTRAINT IF EXISTS project_risk_misma_organizacion_que_su_proyecto;
--   ALTER TABLE project      DROP CONSTRAINT IF EXISTS project_id_org_unica;
-- Si la 0110 está aplicada, se revierte ANTES la 0110 (su «CÓMO SE
-- REVIERTE»): `funding_application_proyecto_misma_organizacion` depende de
-- `project_id_org_unica` y el último DROP fallaría.
--
-- Idempotente: DROP … IF EXISTS antes de cada alta. Con la 0110 aplicada,
-- volver a aplicar la 0109 falla en el DROP de `project_id_org_unica` (tiene
-- dependientes) y no toca nada: se revierte antes la 0110 y se aplican las dos
-- en orden (CONTRA de la 0110, O-2).
-- =============================================================================

BEGIN;

SET LOCAL row_security = off;
SET LOCAL lock_timeout = '10s';

-- ---------------------------------------------------------------------------
-- 0. Cable trampa: quien aplica actúa como propietario de las cuatro tablas, y
--    las cuatro llegan con la RLS habilitada y forzada (esta migración repone
--    el forzado y no debe forzar lo que no lo estaba, N-2). Las claves llanas
--    de partida son exactamente las medidas, y las columnas de la clave son
--    NOT NULL (con un NULL, la clave compuesta MATCH SIMPLE no miraría nada).
-- ---------------------------------------------------------------------------
DO $propietario$
DECLARE
  ajenas     text;
  sin_forzar text;
  vistas     int;
  nulables   text;
BEGIN
  SELECT count(*),
         string_agg(format('%I (de %I)', c.relname, pg_get_userbyid(c.relowner)), ', ' ORDER BY c.relname)
           FILTER (WHERE NOT (pg_has_role(current_user, c.relowner, 'USAGE')
                              OR (SELECT r.rolsuper FROM pg_roles r WHERE r.rolname = current_user))),
         string_agg(c.relname, ', ' ORDER BY c.relname)
           FILTER (WHERE NOT (c.relrowsecurity AND c.relforcerowsecurity))
    INTO vistas, ajenas, sin_forzar
    FROM pg_class c
   WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
     AND c.relname IN ('project', 'milestone', 'deliverable', 'project_risk');
  IF vistas <> 4 THEN
    RAISE EXCEPTION '0109: faltan tablas: se esperaban cuatro en public y hay %.', vistas;
  END IF;
  IF ajenas IS NOT NULL THEN
    RAISE EXCEPTION USING
      ERRCODE = 'insufficient_privilege',
      MESSAGE = format('0109: %s no es propietario de: %s.', current_user, ajenas),
      HINT    = 'Esta migración quita y repone el forzado de RLS: la aplica el propietario de las '
                'tablas o un superusuario, a mano y con su recibo (runbook de migraciones, §4.2).';
  END IF;
  IF sin_forzar IS NOT NULL THEN
    RAISE EXCEPTION '0109: llegan sin la RLS habilitada y forzada: %. No se aplica sobre una postura distinta de la medida.', sin_forzar;
  END IF;

  SELECT string_agg(format('%I.%I', c.relname, a.attname), ', ' ORDER BY c.relname, a.attname) INTO nulables
    FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid
   WHERE c.relnamespace = 'public'::regnamespace
     AND ((c.relname IN ('milestone', 'deliverable', 'project_risk') AND a.attname IN ('project_id', 'organization_id'))
          OR (c.relname = 'project' AND a.attname = 'organization_id'))
     AND NOT a.attnotnull;
  IF nulables IS NOT NULL
     OR (SELECT count(*) FROM pg_attribute a
          WHERE a.attrelid IN ('public.milestone'::regclass, 'public.deliverable'::regclass,
                               'public.project_risk'::regclass, 'public.project'::regclass)
            AND a.attname IN ('project_id', 'organization_id') AND NOT a.attisdropped) <> 7 THEN
    RAISE EXCEPTION '0109: las columnas de la clave no son las medidas (project_id y organization_id NOT NULL en los tres hijos, organization_id NOT NULL en project): %.',
      COALESCE(nulables, 'faltan columnas');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint k
                  WHERE k.conrelid = 'public.milestone'::regclass AND k.conname = 'milestone_project_id_fkey'
                    AND pg_get_constraintdef(k.oid) = 'FOREIGN KEY (project_id) REFERENCES project(id) ON DELETE CASCADE')
     OR NOT EXISTS (SELECT 1 FROM pg_constraint k
                  WHERE k.conrelid = 'public.deliverable'::regclass AND k.conname = 'deliverable_project_id_fkey'
                    AND pg_get_constraintdef(k.oid) = 'FOREIGN KEY (project_id) REFERENCES project(id) ON DELETE CASCADE')
     OR NOT EXISTS (SELECT 1 FROM pg_constraint k
                  WHERE k.conrelid = 'public.project_risk'::regclass AND k.conname = 'project_risk_project_id_fkey'
                    AND pg_get_constraintdef(k.oid) = 'FOREIGN KEY (project_id) REFERENCES project(id) ON DELETE CASCADE')
     OR NOT EXISTS (SELECT 1 FROM pg_constraint k
                  WHERE k.conrelid = 'public.project'::regclass AND k.conname = 'project_pkey'
                    AND pg_get_constraintdef(k.oid) = 'PRIMARY KEY (id)') THEN
    RAISE EXCEPTION USING
      MESSAGE = '0109: las claves de partida (milestone_project_id_fkey, deliverable_project_id_fkey, project_risk_project_id_fkey, project_pkey) no son las medidas (0012).',
      HINT    = 'El recuento supone que todo proyecto apuntado existe (clave llana) y el borrado en cascada cuelga de ellas: si cambiaron, se mide otra vez antes de aplicar.';
  END IF;
END
$propietario$;

LOCK TABLE project, milestone, deliverable, project_risk
  IN ACCESS EXCLUSIVE MODE;

ALTER TABLE project      NO FORCE ROW LEVEL SECURITY;
ALTER TABLE milestone    NO FORCE ROW LEVEL SECURITY;
ALTER TABLE deliverable  NO FORCE ROW LEVEL SECURITY;
ALTER TABLE project_risk NO FORCE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- 1. Los datos, mirados de verdad. Sólo identificadores: `title`,
--    `description` y `mitigation` pueden llevar datos personales y no salen.
-- ---------------------------------------------------------------------------
DO $datos$
DECLARE
  n_hito   int;
  cuales_h text;
  n_ent    int;
  cuales_e text;
  n_rie    int;
  cuales_r text;
  total    int;
BEGIN
  SELECT count(*),
         string_agg(format('hito %s (organización %s) → proyecto %s (organización %s)',
                           v.id, v.organization_id, v.project_id, v.org_proyecto),
                    '; ' ORDER BY v.id) FILTER (WHERE v.n <= 20)
    INTO n_hito, cuales_h
    FROM (SELECT h.id, h.organization_id, h.project_id, p.organization_id AS org_proyecto,
                 row_number() OVER (ORDER BY h.id) AS n
            FROM milestone h JOIN project p ON p.id = h.project_id
           WHERE p.organization_id <> h.organization_id) v;

  SELECT count(*),
         string_agg(format('entregable %s (organización %s) → proyecto %s (organización %s)',
                           v.id, v.organization_id, v.project_id, v.org_proyecto),
                    '; ' ORDER BY v.id) FILTER (WHERE v.n <= 20)
    INTO n_ent, cuales_e
    FROM (SELECT d.id, d.organization_id, d.project_id, p.organization_id AS org_proyecto,
                 row_number() OVER (ORDER BY d.id) AS n
            FROM deliverable d JOIN project p ON p.id = d.project_id
           WHERE p.organization_id <> d.organization_id) v;

  SELECT count(*),
         string_agg(format('riesgo %s (organización %s) → proyecto %s (organización %s)',
                           v.id, v.organization_id, v.project_id, v.org_proyecto),
                    '; ' ORDER BY v.id) FILTER (WHERE v.n <= 20)
    INTO n_rie, cuales_r
    FROM (SELECT r.id, r.organization_id, r.project_id, p.organization_id AS org_proyecto,
                 row_number() OVER (ORDER BY r.id) AS n
            FROM project_risk r JOIN project p ON p.id = r.project_id
           WHERE p.organization_id <> r.organization_id) v;

  IF n_hito + n_ent + n_rie > 0 THEN
    RAISE EXCEPTION USING
      ERRCODE = 'foreign_key_violation',
      MESSAGE = format('0109: %s hito(s), %s entregable(s) y %s riesgo(s) son de otra organización que su proyecto.',
                       n_hito, n_ent, n_rie),
      DETAIL  = concat_ws(' | ', cuales_h, cuales_e, cuales_r),
      HINT    = 'No se corrigen ni se borran aquí. Qué hacer con esas filas lo decide el dueño (I-25). '
                'La migración no aplica nada.';
  END IF;

  SELECT (SELECT count(*) FROM milestone) + (SELECT count(*) FROM deliverable) + (SELECT count(*) FROM project_risk)
    INTO total;
  RAISE NOTICE '0109: % hito(s), entregable(s) y riesgo(s) en total, ninguno de otra organización que su proyecto', total;
END
$datos$;

-- ---------------------------------------------------------------------------
-- 2. La clave única del proyecto y las tres claves compuestas. Con las tablas
--    sin forzar, la validación del motor es real. Validando, nunca NOT VALID
--    (I-25). Sin acción al borrar ni al actualizar: el borrado en cascada sigue
--    viniendo de la clave llana.
-- ---------------------------------------------------------------------------
ALTER TABLE milestone    DROP CONSTRAINT IF EXISTS milestone_misma_organizacion_que_su_proyecto;
ALTER TABLE deliverable  DROP CONSTRAINT IF EXISTS deliverable_misma_organizacion_que_su_proyecto;
ALTER TABLE project_risk DROP CONSTRAINT IF EXISTS project_risk_misma_organizacion_que_su_proyecto;
ALTER TABLE project      DROP CONSTRAINT IF EXISTS project_id_org_unica;

ALTER TABLE project ADD CONSTRAINT project_id_org_unica UNIQUE (id, organization_id);

COMMENT ON CONSTRAINT project_id_org_unica ON project IS
  'Destino de las claves compuestas que exigen que el hito, el entregable y el riesgo de un proyecto '
  'sean de la organización del proyecto (0109, #377). Redundante con la clave primaria en contenido; '
  'necesaria para la clave.';

ALTER TABLE milestone ADD CONSTRAINT milestone_misma_organizacion_que_su_proyecto
  FOREIGN KEY (project_id, organization_id) REFERENCES project (id, organization_id);
ALTER TABLE deliverable ADD CONSTRAINT deliverable_misma_organizacion_que_su_proyecto
  FOREIGN KEY (project_id, organization_id) REFERENCES project (id, organization_id);
ALTER TABLE project_risk ADD CONSTRAINT project_risk_misma_organizacion_que_su_proyecto
  FOREIGN KEY (project_id, organization_id) REFERENCES project (id, organization_id);

COMMENT ON CONSTRAINT milestone_misma_organizacion_que_su_proyecto ON milestone IS
  'Un hito es de la organización de su proyecto: (project_id, organization_id) contra project (id, '
  'organization_id). Sin ella otra organización colgaba un hito suyo de un proyecto ajeno (0109, #377; VT-SEC-TEN-001).';
COMMENT ON CONSTRAINT deliverable_misma_organizacion_que_su_proyecto ON deliverable IS
  'Un entregable es de la organización de su proyecto: (project_id, organization_id) contra project (id, '
  'organization_id). Sin ella otra organización colgaba un entregable suyo de un proyecto ajeno (0109, #377; VT-SEC-TEN-001).';
COMMENT ON CONSTRAINT project_risk_misma_organizacion_que_su_proyecto ON project_risk IS
  'Un riesgo es de la organización de su proyecto: (project_id, organization_id) contra project (id, '
  'organization_id). Sin ella otra organización colgaba un riesgo suyo de un proyecto ajeno (0109, #377; VT-SEC-TEN-001).';

ALTER TABLE project      FORCE ROW LEVEL SECURITY;
ALTER TABLE milestone    FORCE ROW LEVEL SECURITY;
ALTER TABLE deliverable  FORCE ROW LEVEL SECURITY;
ALTER TABLE project_risk FORCE ROW LEVEL SECURITY;
-- De aquí al COMMIT nada lee filas de estas tablas.

-- ---------------------------------------------------------------------------
-- 3. Postcondición sobre el catálogo, por VALORES EXACTOS (nada de LIKE): las
--    cuatro tablas forzadas; la única exacta; cada clave compuesta exacta
--    (`pg_get_constraintdef`, que diría NOT VALID si lo fuera), validada, sin
--    acción, MATCH SIMPLE y atada por `conindid` al índice de la única; las
--    tres llanas de partida intactas (el borrado en cascada); y los cuatro
--    disparadores de integridad referencial de cada una de las seis claves,
--    internos y encendidos (CONTRA de #377, H-1).
-- ---------------------------------------------------------------------------
DO $post$
DECLARE
  sin_forzar text;
  t          text;
BEGIN
  SELECT string_agg(c.relname, ', ' ORDER BY c.relname) INTO sin_forzar
    FROM pg_class c
   WHERE c.relnamespace = 'public'::regnamespace
     AND c.relname IN ('project', 'milestone', 'deliverable', 'project_risk')
     AND NOT (c.relrowsecurity AND c.relforcerowsecurity);
  IF sin_forzar IS NOT NULL THEN
    RAISE EXCEPTION '0109: postcondición: quedaron sin RLS habilitada y forzada: %.', sin_forzar;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint k
                  WHERE k.conrelid = 'public.project'::regclass AND k.conname = 'project_id_org_unica'
                    AND k.contype = 'u'
                    AND pg_get_constraintdef(k.oid) = 'UNIQUE (id, organization_id)') THEN
    RAISE EXCEPTION '0109: postcondición: la clave única project_id_org_unica no es exactamente UNIQUE (id, organization_id).';
  END IF;

  FOREACH t IN ARRAY ARRAY['milestone', 'deliverable', 'project_risk'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_constraint k
                    WHERE k.conrelid = format('public.%I', t)::regclass
                      AND k.conname = t || '_misma_organizacion_que_su_proyecto'
                      AND k.contype = 'f' AND k.convalidated
                      AND k.confrelid = 'public.project'::regclass
                      AND k.confdeltype = 'a' AND k.confupdtype = 'a' AND k.confmatchtype = 's'
                      AND k.conindid = (SELECT u.conindid FROM pg_constraint u
                                         WHERE u.conrelid = 'public.project'::regclass
                                           AND u.conname = 'project_id_org_unica')
                      AND pg_get_constraintdef(k.oid) =
                          'FOREIGN KEY (project_id, organization_id) REFERENCES project(id, organization_id)') THEN
      RAISE EXCEPTION '0109: postcondición: %_misma_organizacion_que_su_proyecto no es exactamente (project_id, organization_id) contra project (id, organization_id), validada y sin acción.', t;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint k
                    WHERE k.conrelid = format('public.%I', t)::regclass
                      AND k.conname = t || '_project_id_fkey'
                      AND k.contype = 'f' AND k.convalidated AND k.confdeltype = 'c'
                      AND pg_get_constraintdef(k.oid) = 'FOREIGN KEY (project_id) REFERENCES project(id) ON DELETE CASCADE') THEN
      RAISE EXCEPTION '0109: postcondición: la clave llana %_project_id_fkey (borrado en cascada) no es la de partida.', t;
    END IF;
    -- Una clave cuyos disparadores de integridad referencial están apagados
    -- (`ALTER TABLE … DISABLE TRIGGER ALL`, sólo superusuario) sigue en el
    -- catálogo, validada, y no mira nada (CONTRA de #377, H-1). Cada clave,
    -- la compuesta y la llana, lleva exactamente cuatro, internos y
    -- encendidos: dos en el hijo (alta y cambio) y dos en project (borrado y
    -- cambio). Medido sobre la puerta del 15-10.
    IF EXISTS (SELECT 1
                 FROM pg_constraint k
                 LEFT JOIN pg_trigger g ON g.tgconstraint = k.oid
                WHERE k.conrelid = format('public.%I', t)::regclass
                  AND k.conname IN (t || '_misma_organizacion_que_su_proyecto', t || '_project_id_fkey')
                GROUP BY k.oid
               HAVING count(g.oid) <> 4
                   OR count(g.oid) FILTER (WHERE g.tgenabled = 'O' AND g.tgisinternal) <> 4
                   OR count(g.oid) FILTER (WHERE g.tgrelid = k.conrelid) <> 2
                   OR count(g.oid) FILTER (WHERE g.tgrelid = 'public.project'::regclass) <> 2) THEN
      RAISE EXCEPTION '0109: postcondición: las claves de % hacia project no tienen sus cuatro disparadores de integridad referencial internos y encendidos.', t;
    END IF;
  END LOOP;
END
$post$;

COMMIT;
