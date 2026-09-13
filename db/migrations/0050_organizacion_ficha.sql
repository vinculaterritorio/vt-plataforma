-- 0050_organizacion_ficha.sql
--
-- La organización pasa de tener sólo un nombre legal a tener una ficha.
--
-- POR QUÉ
-- -------
-- Hoy `organization` es `id, legal_name, kind, ecosystem_id, created_at,
-- busqueda`. Se puede crear y listar, y nada más: no hay nada que editar porque
-- no hay nada que guardar. Esta migración añade los campos que convierten el
-- directorio en una ficha, y con ellos el CRUD deja de ser teórico.
--
-- TRES DECISIONES, Y LO QUE CUESTAN SI ESTUVIERON MAL
-- ---------------------------------------------------
-- 1. NO se añade `name`. `origin/main` la añadió AL LADO de `legal_name`, y dos
--    nombres para la misma cosa es como empiezan los datos que se contradicen:
--    el día que uno se edita y el otro no, ninguna pantalla sabe cuál enseñar.
--    `legal_name` sigue siendo el canónico y el único. `abbreviation` sí entra,
--    porque es OTRA cosa —la sigla— y no compite con el nombre.
--    Si estuvo mal: añadir `name` después es una migración de una línea; separar
--    dos nombres que ya divergieron es trabajo de limpieza de datos.
--
-- 2. `ecosystem_id` NO se toca. Es de esta rama y de ninguna otra, y el servicio
--    de `origin/main` no la escribe nunca. Una ficha nueva no es motivo para
--    revisar a qué ecosistema pertenece una organización.
--
-- 3. Todo lo nuevo es OPCIONAL. Ninguna columna es NOT NULL sin defecto: hay
--    cinco organizaciones vivas en desarrollo y las que haya en producción, y
--    una migración que exige datos que nadie ha escrito todavía no se puede
--    aplicar sin inventarlos. `updated_at` sí lleva defecto, porque el momento
--    de la migración es una respuesta honesta a «cuándo se tocó por última vez».
--
-- QUÉ NO HACE
-- -----------
-- No añade RLS ni políticas: `organization` es el directorio del ecosistema y se
-- lee entre organizaciones a propósito —de eso trata el producto—. Quién puede
-- ESCRIBIR lo decide el guard del API, como en `POST /admin/organizations`.

BEGIN;

ALTER TABLE organization
  ADD COLUMN IF NOT EXISTS abbreviation TEXT,
  ADD COLUMN IF NOT EXISTS region       TEXT,
  ADD COLUMN IF NOT EXISTS email        TEXT,
  ADD COLUMN IF NOT EXISTS website      TEXT,
  ADD COLUMN IF NOT EXISTS description  TEXT,
  ADD COLUMN IF NOT EXISTS updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- Los CHECK son la única defensa que no depende de que el API se acuerde. Se
-- comprueban por los dos lados en `db/tests/`: el valor que debe entrar y el
-- que debe rebotar.
ALTER TABLE organization
  ADD CONSTRAINT organization_abbreviation_len CHECK (abbreviation IS NULL OR char_length(abbreviation) BETWEEN 1 AND 32),
  ADD CONSTRAINT organization_region_len       CHECK (region       IS NULL OR char_length(region)       BETWEEN 1 AND 120),
  ADD CONSTRAINT organization_email_len        CHECK (email        IS NULL OR char_length(email)        BETWEEN 3 AND 254),
  ADD CONSTRAINT organization_website_len      CHECK (website      IS NULL OR char_length(website)      BETWEEN 3 AND 400),
  ADD CONSTRAINT organization_description_len  CHECK (description  IS NULL OR char_length(description)  BETWEEN 1 AND 2000);

-- Un correo sin arroba no es un correo. No se valida más que eso a propósito:
-- la expresión "completa" para direcciones de correo rechaza direcciones
-- válidas, y aquí el coste de un falso rechazo es que alguien no pueda guardar
-- su ficha.
ALTER TABLE organization
  ADD CONSTRAINT organization_email_forma CHECK (email IS NULL OR email LIKE '%_@_%');

-- EL PERMISO, que es la mitad que se olvida.
--
-- `vt_app_runtime` tenía SELECT e INSERT sobre `organization` —por eso el alta
-- funcionaba— y NO tenía UPDATE. Añadir columnas no añade el permiso de
-- escribirlas: el primer PATCH contra la ficha devolvió «permission denied for
-- table organization» y un 500. Se vio ejecutando, no leyendo, y es el modelo
-- de permisos haciendo exactamente su trabajo: aquí nada se concede solo.
GRANT UPDATE ON organization TO vt_app_runtime;

COMMIT;
