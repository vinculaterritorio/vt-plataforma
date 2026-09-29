-- ════════════════════════════════════════════════════════════════════════════
-- Consultas de producción para el diagnóstico D0 · 28-09-2026
-- docs/datos/DIAGNOSTICO_MADUREZ_2026-09-28.md §6
-- ════════════════════════════════════════════════════════════════════════════
--
-- QUIÉN LAS CORRE: el dueño. El agente no accede a producción.
--
-- CÓMO (desde la raíz del repositorio, contra la base `vt`, nunca `railway`):
--
--   ssh vt-pg 'psql "${DATABASE_URL%/*}/vt" -X -f -' < docs/datos/consultas-produccion.sql > d0-prod.txt
--
-- Sin ON_ERROR_STOP y a propósito. Si producción va atrás en migraciones, una
-- columna o tabla que no exista da error EN ESA consulta y las demás siguen; el
-- error mismo es el dato («commune_cut does not exist» = 0069 sin aplicar).
--
-- QUÉ DEVUELVEN: sólo agregados. Ninguna consulta devuelve una fila por persona,
-- un nombre, un correo, un texto de necesidad o un identificador de
-- organización. Los tipos de evento y los nombres de migración son códigos del
-- programa, no datos de nadie. Aun así, `d0-prod.txt` NO se sube al
-- repositorio tal cual: se copian al diagnóstico las cifras que hagan falta.
--
-- SEGURIDAD: la sesión se pone en sólo lectura antes de la primera consulta.
-- Cualquier escritura fallaría con «cannot execute … in a read-only transaction».
-- Cada consulta tiene 30 s como máximo.
-- ════════════════════════════════════════════════════════════════════════════

SET default_transaction_read_only = on;
SET statement_timeout = '30s';
\pset footer off

-- ─── Q-00 · Con quién y dónde se mide ──────────────────────────────────────
-- ESPERADO: base = vt; super = t o bypassrls = t.
-- SI NO: 46+ tablas llevan FORCE ROW LEVEL SECURITY y, sin tenant fijado, un
-- rol normal ve CERO filas en todas. Las cifras de abajo serían 0 falsos: parar
-- y repetir con el superusuario.
\echo Q-00 identidad
SELECT current_database() AS base, current_user AS usuario,
       r.rolsuper AS super, r.rolbypassrls AS bypassrls,
       current_setting('server_version') AS version
  FROM pg_roles r WHERE r.rolname = current_user;

-- ─── Q-01 · Esquema y contabilidad de migraciones (#69) ────────────────────
-- ESPERADO: tablas ≈ 73–75 según qué se haya desplegado; RLS ≈ 47–49.
-- `registradas` frente a los archivos de db/migrations dice qué falta o sobra.
\echo Q-01 esquema
SELECT (SELECT count(*) FROM pg_tables WHERE schemaname = 'public')        AS tablas,
       (SELECT count(*) FROM pg_views  WHERE schemaname = 'public')        AS vistas,
       (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relrowsecurity)      AS con_rls,
       (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relforcerowsecurity) AS con_force,
       (SELECT count(*) FROM pg_namespace WHERE nspname = 'analytics')     AS esquema_analytics;
\echo Q-01b migraciones registradas (una por fila, para compararlas con db/migrations/)
SELECT count(*) AS registradas FROM schema_migration;
SELECT nombre FROM schema_migration ORDER BY nombre;

-- ─── Q-02 · Volumen de cada tabla del ciclo ────────────────────────────────
-- ESPERADO: órdenes de magnitud pequeños (al 21-09: 3 organizaciones ubicadas,
-- 2 convenios, 2 proyectos; al 17-09: 190 eventos, 0 sugerencias).
-- Es la entrada de la tabla de potencia (D0 §7).
\echo Q-02 volumen
SELECT (SELECT count(*) FROM organization)          AS organizaciones,
       (SELECT count(*) FROM need)                  AS necesidades,
       (SELECT count(*) FROM challenge)             AS desafios,
       (SELECT count(*) FROM match_candidate)       AS candidatos,
       (SELECT count(*) FROM project)               AS proyectos,
       (SELECT count(*) FROM agreement)             AS convenios,
       (SELECT count(*) FROM knowledge_asset)       AS conocimiento,
       (SELECT count(*) FROM capability)            AS capacidades,
       (SELECT count(*) FROM ai_suggestion)         AS sugerencias_ia,
       (SELECT count(*) FROM audit_event)           AS eventos,
       (SELECT count(*) FROM indicator_measurement) AS mediciones;

-- ─── Q-03 · Necesidades por estado ─────────────────────────────────────────
-- ESPERADO: sólo `draft` y `converted`. Ninguna ruta del API escribe
-- `structured` ni `archived` (D0 §1.1). Si aparecen, alguien las escribió a
-- mano en la base: eso es un hallazgo.
\echo Q-03 need por estado
SELECT status, count(*) AS n FROM need GROUP BY status ORDER BY status;

-- ─── Q-04 · Desafíos por estado y marcas de transición ─────────────────────
-- ESPERADO: `con_revision` ≥ admitidos + publicados (lo impone un CHECK).
\echo Q-04 challenge por estado
SELECT status, count(*) AS n,
       count(*) FILTER (WHERE need_id IS NOT NULL)             AS desde_necesidad,
       count(*) FILTER (WHERE reviewed_at IS NOT NULL)         AS con_revision,
       count(*) FILTER (WHERE info_requested_at IS NOT NULL)   AS con_antecedentes,
       count(*) FILTER (WHERE sent_to_matching_at IS NOT NULL) AS a_matching,
       count(*) FILTER (WHERE closed_at IS NOT NULL)           AS cerrados
  FROM challenge GROUP BY status ORDER BY status;

-- ─── Q-05 · Territorio de las necesidades (texto) ──────────────────────────
-- «No normalizado» = no casa con ningún nombre de `comuna`. No es lo mismo que
-- inválido: puede ser una región, un barrio o un nombre sin tilde.
\echo Q-05 need.territory
SELECT count(*)                                                       AS total,
       count(*) FILTER (WHERE territory IS NULL OR btrim(territory) = '') AS sin_territorio,
       count(*) FILTER (WHERE EXISTS (SELECT 1 FROM comuna c
                                       WHERE lower(c.nombre) = lower(btrim(n.territory)))) AS casa_con_comuna,
       count(*) FILTER (WHERE territory IS NOT NULL AND btrim(territory) <> ''
                          AND btrim(territory) !~ '^[0-9]{4,5}$'
                          AND NOT EXISTS (SELECT 1 FROM comuna c
                                           WHERE lower(c.nombre) = lower(btrim(n.territory)))) AS no_normalizado
  FROM need n;

-- ─── Q-06 · Necesidades con un CUT guardado como nombre (VT-06, #217) ───────
-- La web de `main` manda el CUT en `territory` y el API lo guarda como nombre.
-- ESPERADO: 0 en los meses anteriores a ese despliegue; > 0 después, si alguien
-- registró necesidades. Por mes de creación, sin identificar nada.
\echo Q-06 territory con forma de CUT, por mes
SELECT date_trunc('month', created_at)::date AS mes,
       count(*) AS creadas,
       count(*) FILTER (WHERE btrim(territory) ~ '^[0-9]{4,5}$') AS territory_es_cut,
       count(*) FILTER (WHERE btrim(territory) ~ '^[0-9]{4,5}$'
                          AND EXISTS (SELECT 1 FROM comuna c WHERE c.cut = btrim(n.territory))) AS cut_valido
  FROM need n GROUP BY 1 ORDER BY 1;

-- ─── Q-07 · Columnas de CUT en las tres tablas con territorio ──────────────
-- ESPERADO: `invalidos` = 0 siempre (hay FK). `need_cut_nulo` = total de
-- necesidades mientras nadie escriba la columna. Si esta consulta da
-- «column commune_cut does not exist», producción no tiene la 0069.
\echo Q-07 CUT
SELECT (SELECT count(*) FROM need WHERE commune_cut IS NULL)                  AS need_cut_nulo,
       (SELECT count(*) FROM need n WHERE commune_cut IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM comuna c WHERE c.cut = n.commune_cut)) AS need_cut_invalido,
       (SELECT count(*) FROM organization WHERE comuna_cut IS NULL)           AS org_cut_nulo,
       (SELECT count(*) FROM organization o WHERE comuna_cut IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM comuna c WHERE c.cut = o.comuna_cut)) AS org_cut_invalido,
       (SELECT count(*) FROM organization WHERE ecosystem_id IS NULL)         AS org_sin_ecosistema,
       (SELECT count(*) FROM organization_cobertura)                          AS filas_cobertura,
       (SELECT count(*) FROM organization_cobertura oc WHERE comuna_cut IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM comuna c WHERE c.cut = oc.comuna_cut)) AS cobertura_cut_invalido;

-- ─── Q-08 · Conversión necesidad → desafío (M-05 y M-06, plataforma) ───────
-- Dos M-05 a la vez porque el código y el diccionario no coinciden (D0 §2.2):
-- `periodo` = desafíos con need_id / necesidades, por mes; `cohorte` =
-- necesidades del mes que ya tienen desafío. `dias_p50`/`dias_p75` son M-06
-- sin recorte de 90 días. Son cifras de TODA la plataforma: no se publican.
\echo Q-08 conversion
WITH meses AS (
  SELECT date_trunc('month', created_at) AS mes, count(*) AS necesidades,
         count(*) FILTER (WHERE EXISTS (SELECT 1 FROM challenge c WHERE c.need_id = n.id)) AS convertidas_cohorte
    FROM need n GROUP BY 1
), desafios AS (
  SELECT date_trunc('month', created_at) AS mes, count(*) FILTER (WHERE need_id IS NOT NULL) AS desafios_con_need
    FROM challenge GROUP BY 1
)
SELECT m.mes::date, m.necesidades, m.convertidas_cohorte,
       coalesce(d.desafios_con_need, 0) AS desafios_con_need_periodo
  FROM meses m LEFT JOIN desafios d USING (mes) ORDER BY m.mes;
\echo Q-08b dias hasta convertir
SELECT count(*) AS pares,
       round((percentile_cont(0.5)  WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM c.created_at - n.created_at) / 86400.0))::numeric, 2) AS dias_p50,
       round((percentile_cont(0.75) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM c.created_at - n.created_at) / 86400.0))::numeric, 2) AS dias_p75,
       count(*) FILTER (WHERE c.created_at - n.created_at > interval '90 days') AS mas_de_90_dias
  FROM challenge c JOIN need n ON n.id = c.need_id;

-- ─── Q-09 · Cuántas organizaciones tienen actividad (sin decir cuáles) ─────
-- Distribución, no ranking: cuántas organizaciones caen en cada tramo.
\echo Q-09 organizaciones por tramo de necesidades
SELECT CASE WHEN k = 0 THEN '0' WHEN k = 1 THEN '1' WHEN k <= 5 THEN '2-5' ELSE '6+' END AS tramo,
       count(*) AS organizaciones
  FROM (SELECT o.id, (SELECT count(*) FROM need n WHERE n.organization_id = o.id) AS k
          FROM organization o) x
 GROUP BY 1 ORDER BY 1;

-- ─── Q-10 · La bitácora por tipo de evento ─────────────────────────────────
-- ESPERADO: ChallengeSubmitted/Admitted/SentToMatching sólo si alguien recorrió
-- la revisión. `sin_actor` > 0 en Membership* = triggers de la 0064.
\echo Q-10 audit_event por tipo
SELECT event_type, count(*) AS n,
       count(*) FILTER (WHERE performed_by_ai)        AS por_ia,
       count(*) FILTER (WHERE actor_identity IS NULL) AS sin_actor,
       min(occurred_at)::date AS primero, max(occurred_at)::date AS ultimo
  FROM audit_event GROUP BY event_type ORDER BY event_type;

-- ─── Q-11 · ¿Cada marca de la tabla tiene su evento? (criterio d) ──────────
-- ESPERADO: evento ≥ marca en cada par. Si una marca no tiene evento, esa
-- transición no se puede reconstruir desde la bitácora.
\echo Q-11 marcas contra eventos
SELECT 'admitido'   AS transicion,
       (SELECT count(*) FROM challenge WHERE reviewed_at IS NOT NULL) AS marcas,
       (SELECT count(DISTINCT subject_id) FROM audit_event WHERE event_type = 'ChallengeAdmitted') AS con_evento
UNION ALL
SELECT 'a_matching',
       (SELECT count(*) FROM challenge WHERE sent_to_matching_at IS NOT NULL),
       (SELECT count(DISTINCT subject_id) FROM audit_event WHERE event_type = 'ChallengeSentToMatching')
UNION ALL
SELECT 'cerrado_o_rechazado',
       (SELECT count(*) FROM challenge WHERE closed_at IS NOT NULL),
       (SELECT count(DISTINCT subject_id) FROM audit_event WHERE event_type IN ('ChallengeClosed', 'ChallengeRejected'))
UNION ALL
SELECT 'necesidad_convertida',
       (SELECT count(*) FROM need WHERE status = 'converted'),
       (SELECT count(DISTINCT subject_id) FROM audit_event WHERE event_type = 'NeedConverted')
UNION ALL
SELECT 'proyecto_cerrado',
       (SELECT count(*) FROM project WHERE closed_at IS NOT NULL),
       (SELECT count(DISTINCT subject_id) FROM audit_event WHERE event_type = 'ProjectClosed');

-- ─── Q-12 · Texto libre: volumen y forma, nunca contenido ──────────────────
\echo Q-12 texto libre
SELECT count(*) AS necesidades,
       percentile_disc(0.5) WITHIN GROUP (ORDER BY length(description))               AS desc_p50,
       percentile_disc(0.9) WITHIN GROUP (ORDER BY length(description))               AS desc_p90,
       max(length(description))                                                         AS desc_max,
       count(*) FILTER (WHERE original_text IS NOT NULL)                                AS con_original,
       count(*) FILTER (WHERE original_text IS NOT NULL AND original_text <> description) AS original_distinto
  FROM need;
\echo Q-12b sugerencias de IA por tipo
SELECT kind, count(*) AS n FROM ai_suggestion GROUP BY kind ORDER BY kind;

-- ─── Q-13 · Taxonomías: ¿hay etiquetas para D2-3? ──────────────────────────
-- ESPERADO en local: todo 0. Si también es 0 aquí, D2-3 no se puede plantear.
\echo Q-13 taxonomias
SELECT (SELECT count(*) FROM capability_taxonomy)                          AS terminos,
       (SELECT count(*) FROM capability_taxonomy WHERE parent_id IS NULL)  AS raices,
       (SELECT count(*) FROM challenge_taxonomy)                           AS desafios_clasificados,
       (SELECT count(*) FROM capability WHERE taxonomy_id IS NOT NULL)     AS capacidades_clasificadas;

-- ─── Q-14 · Los n de la tabla de potencia (D0 §7) ──────────────────────────
-- «vinculación efectiva» = proyecto nacido de un desafío con ≥ 2 organizaciones
-- distintas (propuesta de D0, sin firma).
\echo Q-14 potencia
SELECT (SELECT count(*) FROM challenge WHERE need_id IS NOT NULL)                         AS conversiones_eventos_d2_1,
       (SELECT count(DISTINCT challenge_id) FROM match_candidate WHERE status = 'en_shortlist') AS desafios_con_shortlist_d2_4,
       (SELECT count(*) FROM project p WHERE p.challenge_id IS NOT NULL
          AND (SELECT count(DISTINCT org) FROM (
                 SELECT p.organization_id AS org
                 UNION SELECT po.organization_id FROM project_organization po WHERE po.project_id = p.id) o) >= 2) AS vinculaciones_efectivas,
       (SELECT count(*) FROM agreement WHERE status = 'vigente')                          AS convenios_vigentes,
       (SELECT count(DISTINCT commune_cut) FROM need WHERE commune_cut IS NOT NULL)       AS comunas_con_necesidad_d2_2;

-- ─── Q-15 · El M10 real en producción ──────────────────────────────────────
-- ESPERADO: 9 definiciones `propuesta` si se sembró el catálogo, 0 si no;
-- 0 firmadas; mediciones sólo si alguien las registró a mano.
\echo Q-15 indicadores
SELECT status, count(*) AS definiciones FROM indicator_definition GROUP BY status ORDER BY status;
SELECT scope_level, count(*) AS mediciones, count(DISTINCT definition_id) AS indicadores
  FROM indicator_measurement GROUP BY scope_level ORDER BY scope_level;
