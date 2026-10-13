-- CONSULTA_REGION_SIN_DECLARAR_ANTES_DE_LA_0093.sql
--
-- SÓLO LECTURA. Dice, ANTES de aplicar la migración 0093, a quién le quita
-- acceso: cuántas organizaciones no declaran región y cuántas fichas de
-- necesidad convertida dejarían de abrirse. No escribe nada: corre entera en
-- una transacción `READ ONLY` que termina en ROLLBACK.
--
-- ─── QUÉ MIDE ───────────────────────────────────────────────────────────────
-- La 0083 abre a una universidad, por ficha, la necesidad convertida de una
-- empresa y sus documentos cuando «si AMBAS declaran región, coinciden»: abre
-- también si alguna no la declara. La 0093 exige que las DOS la declaren (no
-- nula y no en blanco) y que coincidan (decisión del dueño D-13.4,
-- 13-10-2026). Aquí se comparan las dos reglas, par por par.
--
-- ─── CÓMO SE EJECUTA ────────────────────────────────────────────────────────
-- Como el paso 2 de `RUNBOOK_MIGRACIONES_PRODUCCION.md`, y con las mismas
-- reglas: lo ejecuta el dueño, o un agente con su orden expresa. La base de
-- producción es `vt`, no `railway`.
--
--   ssh vt-pg 'psql "${DATABASE_URL%/*}/vt" -X -v ON_ERROR_STOP=1' \
--     < docs/operaciones/CONSULTA_REGION_SIN_DECLARAR_ANTES_DE_LA_0093.sql
--
-- En una copia local (la del ensayo del paso 3):
--
--   docker exec -i vt_postgres psql -U postgres -d <copia> -X -v ON_ERROR_STOP=1 \
--     < docs/operaciones/CONSULTA_REGION_SIN_DECLARAR_ANTES_DE_LA_0093.sql
--
-- COMO SUPERUSUARIO, no como `vt_migrator`: `need` y `file_asset` tienen RLS
-- forzada y el migrador, sin inquilino, vería 0 filas; el recuento saldría
-- limpio sin haber mirado nada (#339, LEARN-061). Por eso la primera sentencia
-- es `SET LOCAL row_security = off`: con un rol que no puede saltarse la RLS,
-- la consulta FALLA en vez de mentir.
--
-- No imprime nombres de organizaciones ni de personas: recuentos, los textos de
-- región tal como están escritos, e identificadores de organización.
--
-- ─── CÓMO SE LEE ────────────────────────────────────────────────────────────
--   · Bloque 3, «fichas que se cierran» = 0  →  la 0093 no le quita nada a
--     nadie en esta base.
--   · Si no es 0: el bloque 4 dice qué organizaciones tienen que declarar
--     región para conservar la lectura. Declararla es un dato de la ficha de la
--     organización, que edita la administración de la plataforma; decidir si se
--     declara antes de aplicar la 0093 es del dueño.
--   · Bloque 2: si la misma región aparece escrita de dos formas («Ñuble» y
--     «Región de Ñuble»), para la regla son regiones DISTINTAS. Es texto libre.
--
-- Medido el 13-10-2026 sobre la copia local de producción del 01-10-2026
-- (`vt_tmp_prodcopia`): 3 organizaciones, las 3 declaran la misma región, 0
-- fichas se cierran. Producción misma: NO MEDIDA.

\set ON_ERROR_STOP on
\pset format aligned
\pset tuples_only off

BEGIN READ ONLY;
SET LOCAL row_security = off;

\echo
\echo '== 0. Dónde se está mirando =='
SELECT current_database() AS base, current_user AS rol,
       (SELECT count(*) FROM schema_migration) AS recibos,
       EXISTS (SELECT 1 FROM schema_migration WHERE nombre LIKE '0093%') AS la_0093_ya_esta_aplicada;

\echo
\echo '== 1. Organizaciones que NO declaran región, por tipo =='
SELECT kind AS tipo,
       count(*) AS organizaciones,
       count(*) FILTER (WHERE region IS NULL) AS region_nula,
       count(*) FILTER (WHERE region IS NOT NULL AND btrim(region) = '') AS region_en_blanco,
       count(*) FILTER (WHERE NULLIF(btrim(region), '') IS NOT NULL) AS la_declaran
  FROM organization
 GROUP BY kind
 ORDER BY kind;

\echo
\echo '== 2. Las regiones declaradas, tal como están escritas (texto libre: dos formas de escribir la misma son dos regiones) =='
SELECT lower(btrim(region)) AS region_como_se_compara,
       count(*) AS organizaciones,
       count(DISTINCT region) AS formas_de_escribirla,
       count(*) FILTER (WHERE kind = 'universidad') AS universidades,
       count(*) FILTER (WHERE kind = 'empresa') AS empresas
  FROM organization
 WHERE NULLIF(btrim(region), '') IS NOT NULL
 GROUP BY lower(btrim(region))
 ORDER BY 1;

\echo
\echo '== 3. Fichas de necesidad convertida: cuántas se abren hoy (0083) y cuántas se abrirán con la 0093 =='
WITH pares AS (
  SELECT u.id AS universidad, e.id AS empresa,
         -- La regla de la 0083, líneas 100-102.
         (u.region IS NULL OR e.region IS NULL
          OR lower(btrim(u.region)) = lower(btrim(e.region))) AS abre_hoy,
         -- La regla de la 0093 (`vt_misma_region_declarada`), escrita aquí entera
         -- porque esta consulta corre ANTES de que la función exista.
         (NULLIF(btrim(u.region), '') IS NOT NULL
          AND NULLIF(btrim(e.region), '') IS NOT NULL
          AND lower(btrim(u.region)) = lower(btrim(e.region))) AS abre_con_la_0093
    FROM organization u
    JOIN organization e ON e.id <> u.id
   WHERE u.kind = 'universidad' AND e.kind = 'empresa'
), fichas AS (
  SELECT p.universidad, p.abre_hoy, p.abre_con_la_0093, n.id AS necesidad,
         (SELECT count(*) FROM file_asset f WHERE f.need_id = n.id) AS documentos
    FROM pares p
    JOIN need n ON n.organization_id = p.empresa AND n.status = 'converted'
)
SELECT (SELECT count(*) FROM pares) AS pares_universidad_empresa,
       (SELECT count(*) FROM need n JOIN organization e ON e.id = n.organization_id
         WHERE n.status = 'converted' AND e.kind = 'empresa') AS necesidades_convertidas_de_empresas,
       count(*) FILTER (WHERE abre_hoy) AS fichas_que_se_abren_hoy,
       count(*) FILTER (WHERE abre_con_la_0093) AS fichas_que_se_abriran,
       count(*) FILTER (WHERE abre_hoy AND NOT abre_con_la_0093) AS fichas_que_se_cierran,
       count(DISTINCT necesidad) FILTER (WHERE abre_hoy AND NOT abre_con_la_0093) AS necesidades_afectadas,
       count(DISTINCT universidad) FILTER (WHERE abre_hoy AND NOT abre_con_la_0093) AS universidades_afectadas,
       COALESCE(sum(documentos) FILTER (WHERE abre_hoy AND NOT abre_con_la_0093), 0) AS documentos_que_dejan_de_abrirse,
       -- Tiene que ser 0: la 0093 sólo cierra, nunca abre.
       count(*) FILTER (WHERE abre_con_la_0093 AND NOT abre_hoy) AS fichas_que_se_abririan_de_mas
  FROM fichas;

\echo
\echo '== 4. Qué organizaciones tendrían que declarar región para no perder la lectura (sin nombres) =='
SELECT o.id AS organizacion, o.kind AS tipo,
       CASE WHEN o.region IS NULL THEN 'nula' ELSE 'en blanco' END AS region,
       CASE o.kind
         WHEN 'universidad' THEN 'deja de abrir toda necesidad convertida ajena'
         ELSE 'sus necesidades convertidas dejan de abrirse a las universidades'
       END AS efecto,
       CASE o.kind
         WHEN 'empresa' THEN (SELECT count(*) FROM need n WHERE n.organization_id = o.id AND n.status = 'converted')
       END AS necesidades_convertidas_suyas
  FROM organization o
 WHERE o.kind IN ('universidad', 'empresa')
   AND NULLIF(btrim(o.region), '') IS NULL
 ORDER BY o.kind, o.id;

\echo
\echo '== 5. Con qué compara la base: `lower()` sobre letras no ASCII depende del ctype =='
SELECT d.datcollate, d.datctype,
       lower('Ñ') = 'ñ' AS lower_baja_la_enie,
       lower(btrim('  ÑUBLE ')) = lower(btrim('Ñuble')) AS mayusculas_y_bordes_coinciden
  FROM pg_database d
 WHERE d.datname = current_database();

ROLLBACK;
