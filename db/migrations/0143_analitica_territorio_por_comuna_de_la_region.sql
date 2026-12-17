-- =============================================================================
-- 0143 — analítica territorial del GORE por comuna de la región observada.
--
-- rls-no-aplica: solo CREATE OR REPLACE FUNCTION; no lee filas al migrar.
--
-- QUÉ HABÍA (0142): con vt.alcance = observacion, v_empresas = vt_empresas_que_observa(),
-- que exige organization.region de la empresa = región de la observación. Si la
-- empresa no declara región (caso frecuente en el corpus y en datos), el GORE
-- recibe 0 necesidades aunque las comunas de need sí estén en Ñuble.
--
-- QUÉ CAMBIA: en alcance observacion se itera TODAS las empresas (como plataforma)
-- y se filtran necesidades/desafíos por comuna.region_codigo ∈ regiones observadas
-- (o sin ubicar). No se altera vt_empresas_que_observa ni las políticas de need.
-- =============================================================================

BEGIN;

SET LOCAL lock_timeout = '10s';

CREATE OR REPLACE FUNCTION vt_indicadores_del_territorio_interno(p_meses integer DEFAULT 12)
RETURNS TABLE (
  metrica          text,
  region_codigo    text,
  region           text,
  mes              date,
  valor            numeric,
  n_organizaciones integer,
  n_casos          integer,
  suprimida        boolean
)
LANGUAGE plpgsql
VOLATILE
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_inquilino text := current_setting('vt.organization_id', true);
  v_alcance   text := current_setting('vt.alcance', true);
  v_meses     integer := least(greatest(COALESCE(p_meses, 12), 1), 120);
  v_ultimo    date := date_trunc('month', now() AT TIME ZONE 'America/Santiago')::date;
  v_primero   date;
  v_desde     timestamptz;
  v_hasta     timestamptz;
  v_region    text;
  v_regiones  text[];
  v_empresas  uuid[];
  v_empresa   uuid;
  v_aportes   jsonb := '[]'::jsonb;
  v_parte     jsonb;
BEGIN
  v_primero := (v_ultimo - make_interval(months => v_meses - 1))::date;
  v_desde   := v_primero::timestamp AT TIME ZONE 'America/Santiago';
  v_hasta   := (v_ultimo + interval '1 month')::timestamp AT TIME ZONE 'America/Santiago';

  IF v_alcance = 'plataforma' THEN
    IF NOT public.vt_alcance_de_plataforma() THEN
      RETURN;
    END IF;
    SELECT array_agg(o.id ORDER BY o.id) INTO v_empresas FROM public.organization o WHERE o.kind = 'empresa';
    SELECT array_agg(r.codigo ORDER BY r.orden) INTO v_regiones FROM public.region r;
  ELSIF v_alcance = 'observacion' AND NULLIF(v_inquilino, '') IS NOT NULL THEN
    SELECT ro.region INTO v_region
      FROM public.regional_observation ro
      JOIN public.organization o ON o.id = ro.observer_organization_id
     WHERE ro.observer_organization_id = public.vt_current_org()
       AND ro.revoked_at IS NULL
       AND o.kind = 'estado';
    IF v_region IS NULL THEN
      RETURN;
    END IF;
    SELECT array_agg(r.codigo) INTO v_regiones
      FROM public.region r
     WHERE lower(btrim(v_region)) IN (lower(r.nombre), lower(r.nombre_corto));
    -- Todas las empresas: el filtro territorial va por comuna (abajo), no por
    -- organization.region (vt_empresas_que_observa deja fuera a quien no declara).
    SELECT array_agg(o.id ORDER BY o.id) INTO v_empresas FROM public.organization o WHERE o.kind = 'empresa';
  ELSE
    RETURN;
  END IF;

  v_regiones := COALESCE(v_regiones, '{}'::text[]);

  FOREACH v_empresa IN ARRAY COALESCE(v_empresas, '{}'::uuid[]) LOOP
    PERFORM set_config('vt.organization_id', v_empresa::text, true);
    PERFORM set_config('vt.alcance', '', true);

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
             'metrica', a.metrica, 'region_codigo', a.region_codigo, 'mes', a.mes,
             'organizacion', v_empresa, 'casos', a.casos, 'convertidas', a.convertidas)), '[]'::jsonb)
      INTO v_parte
      FROM (
        SELECT 'M-03'::text AS metrica, cm.region_codigo,
               date_trunc('month', n.created_at AT TIME ZONE 'America/Santiago')::date AS mes,
               count(*)::integer AS casos, 0 AS convertidas
          FROM public.need n
          LEFT JOIN public.comuna cm ON cm.cut = n.commune_cut
         WHERE n.organization_id = v_empresa
           AND n.created_at >= v_desde AND n.created_at < v_hasta
         GROUP BY 2, 3
        UNION ALL
        SELECT 'M-05'::text, cm.region_codigo,
               date_trunc('month', n.created_at AT TIME ZONE 'America/Santiago')::date,
               count(*)::integer,
               count(*) FILTER (WHERE EXISTS (
                 SELECT 1 FROM public.challenge c
                  WHERE c.need_id = n.id AND c.organization_id = v_empresa
                    AND date_trunc('month', c.created_at AT TIME ZONE 'America/Santiago')
                        = date_trunc('month', n.created_at AT TIME ZONE 'America/Santiago')))::integer
          FROM public.need n
          LEFT JOIN public.comuna cm ON cm.cut = n.commune_cut
         WHERE n.organization_id = v_empresa
           AND n.created_at >= v_desde AND n.created_at < v_hasta
         GROUP BY 2, 3
        UNION ALL
        SELECT 'M-04'::text, cm.region_codigo,
               date_trunc('month', c.created_at AT TIME ZONE 'America/Santiago')::date,
               count(*)::integer, 0
          FROM public.challenge c
          LEFT JOIN public.need n ON n.id = c.need_id AND n.organization_id = c.organization_id
          LEFT JOIN public.comuna cm ON cm.cut = n.commune_cut
         WHERE c.organization_id = v_empresa
           AND c.created_at >= v_desde AND c.created_at < v_hasta
         GROUP BY 2, 3
      ) a;
    v_aportes := v_aportes || COALESCE(v_parte, '[]'::jsonb);

    PERFORM set_config('vt.organization_id', COALESCE(v_inquilino, ''), true);
    PERFORM set_config('vt.alcance', COALESCE(v_alcance, ''), true);
  END LOOP;

  PERFORM set_config('vt.organization_id', COALESCE(v_inquilino, ''), true);
  PERFORM set_config('vt.alcance', COALESCE(v_alcance, ''), true);

  RETURN QUERY
    WITH aportes AS (
      SELECT x.metrica, x.region_codigo, x.mes, x.organizacion, x.casos, x.convertidas
        FROM jsonb_to_recordset(v_aportes)
             AS x(metrica text, region_codigo text, mes date, organizacion uuid, casos integer, convertidas integer)
       WHERE x.region_codigo IS NULL OR x.region_codigo = ANY (v_regiones)
    ), celdas_de_region AS (
      SELECT u.codigo, u.orden::integer AS orden
        FROM unnest(v_regiones) WITH ORDINALITY AS u(codigo, orden)
      UNION ALL
      SELECT NULL::text, 1000
    ), rejilla AS (
      SELECT m.metrica, cr.codigo, cr.orden, g.mes::date AS mes
        FROM (VALUES ('M-03'), ('M-04'), ('M-05')) AS m(metrica)
       CROSS JOIN celdas_de_region cr
       CROSS JOIN generate_series(v_primero, v_ultimo, interval '1 month') AS g(mes)
    ), cuenta AS (
      SELECT g.metrica, g.codigo, g.orden, g.mes,
             COALESCE(sum(a.casos), 0)::integer       AS casos,
             COALESCE(sum(a.convertidas), 0)::integer AS convertidas,
             count(DISTINCT a.organizacion) FILTER (WHERE a.casos > 0)::integer AS organizaciones
        FROM rejilla g
        LEFT JOIN aportes a
          ON a.metrica = g.metrica AND a.mes = g.mes AND a.region_codigo IS NOT DISTINCT FROM g.codigo
       GROUP BY g.metrica, g.codigo, g.orden, g.mes
    )
    SELECT c.metrica,
           c.codigo,
           COALESCE((SELECT r.nombre_corto FROM public.region r WHERE r.codigo = c.codigo), 'Sin ubicar'),
           c.mes,
           CASE c.metrica
             WHEN 'M-05' THEN CASE WHEN c.casos = 0 THEN 0 ELSE round(100.0 * c.convertidas / c.casos, 1) END
             ELSE c.casos::numeric
           END,
           c.organizaciones,
           c.casos,
           false
      FROM cuenta c
     ORDER BY c.metrica, c.orden, c.mes;
END
$$;

COMMENT ON FUNCTION vt_indicadores_del_territorio_interno(integer) IS
  'Cifras territoriales internas sin umbral k: mismos agregados que 0117, hora Chile, sin blankear celdas. Observación filtra por comuna de la región.';

ALTER FUNCTION vt_indicadores_del_territorio_interno(integer) OWNER TO vt_migrator;
REVOKE ALL ON FUNCTION vt_indicadores_del_territorio_interno(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vt_indicadores_del_territorio_interno(integer) TO vt_app_runtime;

CREATE OR REPLACE FUNCTION vt_analitica_territorio(p_meses integer DEFAULT 12)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_inquilino text := current_setting('vt.organization_id', true);
  v_alcance   text := current_setting('vt.alcance', true);
  v_meses     integer := least(greatest(COALESCE(p_meses, 12), 1), 120);
  v_ultimo    date := date_trunc('month', now() AT TIME ZONE 'America/Santiago')::date;
  v_primero   date := (v_ultimo - make_interval(months => v_meses - 1))::date;
  v_desde     timestamptz := v_primero::timestamp AT TIME ZONE 'America/Santiago';
  v_hasta     timestamptz := (v_ultimo + interval '1 month')::timestamp AT TIME ZONE 'America/Santiago';
  v_region    text;
  v_regiones  text[];
  v_empresas  uuid[];
  v_empresa   uuid;
  v_univ      uuid[];
  v_u         uuid;
  v_acc       jsonb := '{"needs":[],"challenges":[],"invites":[],"projects":[],"agreements":[],"caps":[]}'::jsonb;
  v_parte     jsonb;
BEGIN
  IF v_alcance = 'plataforma' THEN
    IF NOT public.vt_alcance_de_plataforma() THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'sin_plataforma');
    END IF;
    SELECT array_agg(o.id ORDER BY o.id) INTO v_empresas FROM public.organization o WHERE o.kind = 'empresa';
    SELECT array_agg(r.codigo ORDER BY r.orden) INTO v_regiones FROM public.region r;
  ELSIF v_alcance = 'observacion' AND NULLIF(v_inquilino, '') IS NOT NULL THEN
    SELECT ro.region INTO v_region
      FROM public.regional_observation ro
      JOIN public.organization o ON o.id = ro.observer_organization_id
     WHERE ro.observer_organization_id = public.vt_current_org()
       AND ro.revoked_at IS NULL AND o.kind = 'estado';
    IF v_region IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'sin_observacion');
    END IF;
    SELECT array_agg(r.codigo) INTO v_regiones
      FROM public.region r
     WHERE lower(btrim(v_region)) IN (lower(r.nombre), lower(r.nombre_corto));
    SELECT array_agg(o.id ORDER BY o.id) INTO v_empresas FROM public.organization o WHERE o.kind = 'empresa';
  ELSE
    RETURN jsonb_build_object('ok', false, 'motivo', 'sin_alcance');
  END IF;

  v_regiones := COALESCE(v_regiones, '{}'::text[]);

  FOREACH v_empresa IN ARRAY COALESCE(v_empresas, '{}'::uuid[]) LOOP
    PERFORM set_config('vt.organization_id', v_empresa::text, true);
    PERFORM set_config('vt.alcance', '', true);

    SELECT jsonb_build_object(
      'needs', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id', n.id, 'status', n.status, 'commune_cut', n.commune_cut,
          'sector_code', n.sector_code, 'urgency', n.urgency,
          'created_at', n.created_at, 'beneficiaries', n.estimated_beneficiaries,
          'region_codigo', cm.region_codigo, 'comuna', COALESCE(cm.nombre, 'Sin ubicar')
        ))
        FROM public.need n
        LEFT JOIN public.comuna cm ON cm.cut = n.commune_cut
       WHERE n.organization_id = v_empresa
         AND n.created_at >= v_desde AND n.created_at < v_hasta
         AND (
           v_alcance = 'plataforma'
           OR cm.region_codigo IS NULL
           OR cm.region_codigo = ANY (v_regiones)
         )
      ), '[]'::jsonb),
      'challenges', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id', c.id, 'title', c.title, 'status', c.status, 'need_id', c.need_id,
          'created_at', c.created_at,
          'commune_cut', n.commune_cut, 'sector_code', n.sector_code,
          'urgency', n.urgency, 'beneficiaries', n.estimated_beneficiaries,
          'region_codigo', cm.region_codigo, 'comuna', COALESCE(cm.nombre, 'Sin ubicar'),
          'dias_need_a_desafio', CASE WHEN n.id IS NULL THEN NULL
            ELSE EXTRACT(EPOCH FROM (c.created_at - n.created_at)) / 86400.0 END
        ))
        FROM public.challenge c
        LEFT JOIN public.need n ON n.id = c.need_id AND n.organization_id = c.organization_id
        LEFT JOIN public.comuna cm ON cm.cut = n.commune_cut
       WHERE c.organization_id = v_empresa
         AND c.created_at >= v_desde AND c.created_at < v_hasta
         AND (
           v_alcance = 'plataforma'
           OR cm.region_codigo IS NULL
           OR cm.region_codigo = ANY (v_regiones)
         )
      ), '[]'::jsonb),
      'invites', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id', i.id, 'status', i.status, 'sent_at', i.sent_at,
          'responded_at', i.responded_at,
          'dias_respuesta', CASE WHEN i.responded_at IS NOT NULL
            THEN EXTRACT(EPOCH FROM (i.responded_at - i.sent_at)) / 86400.0 END
        ))
        FROM public.collaboration_invitation i
       WHERE i.organization_id = v_empresa
         AND i.sent_at >= v_desde AND i.sent_at < v_hasta
         AND (
           v_alcance = 'plataforma'
           OR EXISTS (
             SELECT 1 FROM public.need n
             LEFT JOIN public.comuna cm ON cm.cut = n.commune_cut
              WHERE n.organization_id = v_empresa
                AND (cm.region_codigo IS NULL OR cm.region_codigo = ANY (v_regiones))
           )
         )
      ), '[]'::jsonb),
      'projects', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id', p.id, 'status', p.status, 'started_on', p.started_on,
          'closed_at', p.closed_at, 'created_at', p.created_at,
          'dias_ciclo', CASE WHEN p.closed_at IS NOT NULL AND p.started_on IS NOT NULL
            THEN EXTRACT(EPOCH FROM (p.closed_at - p.started_on::timestamptz)) / 86400.0 END
        ))
        FROM public.project p
       WHERE p.organization_id = v_empresa
         AND p.created_at >= v_desde AND p.created_at < v_hasta
         AND (
           v_alcance = 'plataforma'
           OR EXISTS (
             SELECT 1 FROM public.need n
             LEFT JOIN public.comuna cm ON cm.cut = n.commune_cut
              WHERE n.organization_id = v_empresa
                AND (cm.region_codigo IS NULL OR cm.region_codigo = ANY (v_regiones))
           )
         )
      ), '[]'::jsonb),
      'agreements', COALESCE((
        SELECT jsonb_agg(jsonb_build_object('id', a.id, 'status', a.status, 'created_at', a.created_at))
        FROM public.agreement a
       WHERE a.organization_id = v_empresa
         AND a.created_at >= v_desde AND a.created_at < v_hasta
         AND (
           v_alcance = 'plataforma'
           OR EXISTS (
             SELECT 1 FROM public.need n
             LEFT JOIN public.comuna cm ON cm.cut = n.commune_cut
              WHERE n.organization_id = v_empresa
                AND (cm.region_codigo IS NULL OR cm.region_codigo = ANY (v_regiones))
           )
         )
      ), '[]'::jsonb)
    ) INTO v_parte;

    v_acc := jsonb_set(v_acc, '{needs}', (v_acc->'needs') || COALESCE(v_parte->'needs', '[]'::jsonb));
    v_acc := jsonb_set(v_acc, '{challenges}', (v_acc->'challenges') || COALESCE(v_parte->'challenges', '[]'::jsonb));
    v_acc := jsonb_set(v_acc, '{invites}', (v_acc->'invites') || COALESCE(v_parte->'invites', '[]'::jsonb));
    v_acc := jsonb_set(v_acc, '{projects}', (v_acc->'projects') || COALESCE(v_parte->'projects', '[]'::jsonb));
    v_acc := jsonb_set(v_acc, '{agreements}', (v_acc->'agreements') || COALESCE(v_parte->'agreements', '[]'::jsonb));

    PERFORM set_config('vt.organization_id', COALESCE(v_inquilino, ''), true);
    PERFORM set_config('vt.alcance', COALESCE(v_alcance, ''), true);
  END LOOP;

  IF v_alcance = 'plataforma' THEN
    SELECT array_agg(o.id) INTO v_univ FROM public.organization o WHERE o.kind = 'universidad';
  ELSE
    SELECT array_agg(o.id) INTO v_univ
      FROM public.organization o
     WHERE o.kind = 'universidad'
       AND (
         NULLIF(btrim(COALESCE(o.region, '')), '') IS NULL
         OR lower(btrim(o.region)) IN (
              SELECT lower(r.nombre) FROM public.region r WHERE r.codigo = ANY (v_regiones)
              UNION
              SELECT lower(r.nombre_corto) FROM public.region r WHERE r.codigo = ANY (v_regiones)
            )
         OR EXISTS (
              SELECT 1 FROM public.comuna cm
               WHERE cm.cut = o.comuna_cut AND cm.region_codigo = ANY (v_regiones)
            )
       );
  END IF;

  FOREACH v_u IN ARRAY COALESCE(v_univ, '{}'::uuid[]) LOOP
    PERFORM set_config('vt.organization_id', v_u::text, true);
    PERFORM set_config('vt.alcance', '', true);
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
             'id', c.id, 'taxonomy_id', c.taxonomy_id,
             'organization_id', c.organization_id
           )), '[]'::jsonb)
      INTO v_parte
      FROM public.capability c
     WHERE c.organization_id = v_u;
    v_acc := jsonb_set(v_acc, '{caps}', (v_acc->'caps') || COALESCE(v_parte, '[]'::jsonb));
    PERFORM set_config('vt.organization_id', COALESCE(v_inquilino, ''), true);
    PERFORM set_config('vt.alcance', COALESCE(v_alcance, ''), true);
  END LOOP;

  PERFORM set_config('vt.organization_id', COALESCE(v_inquilino, ''), true);
  PERFORM set_config('vt.alcance', COALESCE(v_alcance, ''), true);

  RETURN jsonb_build_object(
    'ok', true,
    'ventana', jsonb_build_object(
      'meses', v_meses,
      'desde', to_char(v_primero, 'YYYY-MM'),
      'hasta', to_char(v_ultimo, 'YYYY-MM'),
      'zona', 'America/Santiago'
    ),
    'regiones', to_jsonb(v_regiones),
    'raw', v_acc
  );
END
$$;

COMMENT ON FUNCTION vt_analitica_territorio(integer) IS
  'Analítica operativa del territorio (JSON). Observación: empresas todas + filtro por comuna de la región observada.';

ALTER FUNCTION vt_analitica_territorio(integer) OWNER TO vt_migrator;
REVOKE ALL ON FUNCTION vt_analitica_territorio(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vt_analitica_territorio(integer) TO vt_app_runtime;

COMMIT;
