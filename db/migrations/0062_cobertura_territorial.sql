-- 0062 · Dónde OPERA una organización, que no es dónde está — VT-REQ-ARCH-002.
--
-- ──────────────────────────────────────────────────────────── QUÉ RESUELVE
--
-- `organization.comuna_cut` (0057) es UNA comuna: el domicilio. Con eso, una
-- consultora de Santiago que trabaja en Ñuble no existe para quien busca en
-- Ñuble, y una universidad con tres sedes tiene que elegir cuál miente menos.
--
-- La decisión y su porqué están en `docs/adr/ADR-075`. Aquí va sólo el esquema.
--
-- ───────────────────────────────────────────── POR QUÉ `comuna_cut` ADMITE NULL
--
-- Una fila con `comuna_cut` NULL significa **toda la región**. Es la diferencia
-- entre un modelo que se mantiene y uno que no: alcance nacional son DIECISÉIS
-- filas, no trescientas cuarenta y seis. Sin ese NULL, «todo Chile» sería un
-- dato que nadie actualiza y que envejece en silencio.
--
-- Por eso la unicidad es un índice con `NULLS NOT DISTINCT` y no una clave
-- primaria: en una PK las columnas son NOT NULL por definición, y dos filas con
-- NULL se considerarían distintas entre sí, que es justo lo que hay que impedir.
--
-- ──────────────────────────────────────── POR QUÉ LA LECTURA NO LLEVA INQUILINO
--
-- **Esta tabla NO usa la política de aislamiento por inquilino, y es deliberado.**
--
-- El patrón de este repositorio para una tabla de organización es
-- `USING (organization_id = vt_current_org())`. Aplicarlo aquí por inercia
-- habría roto lo único que esta tabla existe para hacer: la búsqueda territorial
-- pregunta «¿QUIÉN cubre mi comuna?», y la respuesta son organizaciones AJENAS.
-- Con aislamiento por inquilino ese SELECT devolvería **cero filas y ningún
-- error**, que es el síntoma que se lee como «no hay nadie» en vez de como «no
-- puedo verlo». Ya pasó en este proyecto y costó tiempo.
--
-- Se sigue a `organization`, que es `0|0` por el mismo motivo: el directorio es
-- público para quien tiene sesión, y la autorización vive en la aplicación
-- (`organization.view`).
--
-- Pero la ESCRITURA sí es de cada uno: la cobertura es una afirmación sobre uno
-- mismo, no un reparto. Por eso las políticas van por operación — leer todos,
-- escribir sólo lo propio— en vez de una sola `FOR ALL`.

BEGIN;

CREATE TABLE IF NOT EXISTS organization_cobertura (
  organization_id uuid        NOT NULL REFERENCES organization (id) ON DELETE CASCADE,
  region_codigo   text        NOT NULL REFERENCES region (codigo),
  comuna_cut      text                 REFERENCES comuna (cut),
  creada_en       timestamptz NOT NULL DEFAULT now(),

  -- El CUT empieza por el código de su región. Sin esto se podría declarar
  -- cobertura de la comuna de Arica diciendo que es de Ñuble, y la vista de
  -- abajo devolvería una fila que no existe en el territorio.
  CONSTRAINT cobertura_comuna_es_de_su_region
    CHECK (comuna_cut IS NULL OR left(comuna_cut, 2) = region_codigo)
);

CREATE UNIQUE INDEX IF NOT EXISTS organization_cobertura_unica
  ON organization_cobertura (organization_id, region_codigo, comuna_cut)
  NULLS NOT DISTINCT;

-- Los dos sentidos de la pregunta: «¿dónde opera ésta?» y «¿quién opera aquí?».
CREATE INDEX IF NOT EXISTS organization_cobertura_por_comuna
  ON organization_cobertura (comuna_cut) WHERE comuna_cut IS NOT NULL;
CREATE INDEX IF NOT EXISTS organization_cobertura_por_region
  ON organization_cobertura (region_codigo);

COMMENT ON TABLE organization_cobertura IS
  'Dónde OPERA una organización (ADR-075). El domicilio es organization.comuna_cut y es otra cosa. Una fila con comuna_cut NULL cubre la region entera.';

ALTER TABLE organization_cobertura ENABLE ROW LEVEL SECURITY;
ALTER TABLE organization_cobertura FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cobertura_la_lee_cualquiera ON organization_cobertura;
CREATE POLICY cobertura_la_lee_cualquiera ON organization_cobertura
  FOR SELECT USING (true);

DROP POLICY IF EXISTS cobertura_solo_la_propia_se_escribe ON organization_cobertura;
CREATE POLICY cobertura_solo_la_propia_se_escribe ON organization_cobertura
  FOR INSERT WITH CHECK (organization_id = vt_current_org());

DROP POLICY IF EXISTS cobertura_solo_la_propia_se_retira ON organization_cobertura;
CREATE POLICY cobertura_solo_la_propia_se_retira ON organization_cobertura
  FOR DELETE USING (organization_id = vt_current_org());

-- Sin UPDATE, y sin GRANT de UPDATE: una cobertura se declara o se retira.
-- Cambiar en sitio la comuna de una fila dejaría el registro diciendo que
-- siempre se cubrió la nueva.
GRANT SELECT, INSERT, DELETE ON organization_cobertura TO vt_app_runtime;

/*
 * La expansión, en UN sitio.
 *
 * «¿Quién opera en esta comuna?» tiene que mirar las filas de comuna Y las de
 * región. Escribir ese OR en cada servicio serían cinco sitios donde puede
 * divergir; escrito una vez, diverge en ninguno.
 *
 * `security_invoker` para que la vista no sea una puerta trasera: sin ella una
 * vista corre con los permisos de quien la definió —`vt_migrator`— y saltarse
 * las políticas de la tabla sería tan fácil como consultarla por aquí.
 *
 * `DISTINCT` porque una organización puede declarar la región entera y además
 * una comuna suya. No se prohíbe en el esquema: la fila de región subsume a la
 * de comuna y quitarla es trabajo de quien escribe, no del motor. Lo que no
 * puede pasar es que la redundancia salga duplicada al leer.
 */
CREATE OR REPLACE VIEW organization_cobertura_comuna
  WITH (security_invoker = true) AS
  SELECT DISTINCT oc.organization_id, c.cut AS comuna_cut, c.region_codigo
    FROM organization_cobertura oc
    JOIN comuna c
      ON (oc.comuna_cut IS NOT NULL AND c.cut = oc.comuna_cut)
      OR (oc.comuna_cut IS NULL AND c.region_codigo = oc.region_codigo);

GRANT SELECT ON organization_cobertura_comuna TO vt_app_runtime;

COMMIT;
