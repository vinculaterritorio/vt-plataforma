-- =============================================================================
-- 0091 — Quién editó por última vez el contenido de una capacidad (#344 punto 2)
--
-- Origen: acta del concilio del 09-10-2026
-- (`gobernanza/gates/CONCILIO_2026-10-09_ACTA.md`, P3a y «Lo que se hace» 2),
-- interina I-15 con sus tres condiciones. Materializa VT-M02-RF-005 (estado de
-- validación con responsable): el sello de «validada» o «rechazada» lo pone una
-- persona distinta de quien escribió lo que se sella.
--
-- ─── EL HUECO ───────────────────────────────────────────────────────────────
-- Hasta hoy la segregación sólo comparaba `created_by`. Otra gestora de la misma
-- universidad podía reescribir entera una capacidad ajena y validar su propio
-- texto: la base no guardaba quién había escrito lo que se estaba sellando.
--
-- ─── QUÉ AÑADE ──────────────────────────────────────────────────────────────
-- `capability.updated_by`, nulable, con clave foránea a `vt_identity`, como
-- `created_by` y `validated_by`.
--
-- La escribe SÓLO la edición de contenido (`actualizarCapacidad`), y sólo cuando
-- algún valor cambia de verdad. Validar, rechazar, pedir revisión o cambiar la
-- visibilidad NO la tocan —aunque sí mueven `updated_at`—: lo que la regla
-- necesita saber es quién escribió el texto, no quién tocó la fila.
--
-- ─── LAS FILAS QUE YA EXISTEN: NULL, Y QUÉ SIGNIFICA ────────────────────────
-- Quedan en NULL = «no consta que nadie la editara después de registrarla».
-- No se rellena con `created_by` ni con nadie:
--   · La ruta de edición (`PATCH /capabilities/:id`) entró con #344 y, según el
--     acta (P5), el API de producción todavía no la tiene: para esas filas
--     NULL sería además lo cierto. No se midió aquí contra producción.
--   · Rellenar con la autora no añadiría ninguna protección —a ella ya la
--     excluye `created_by`— y afirmaría un hecho que no ocurrió.
--   · Con NULL la regla se apoya sólo en la autora, que es lo que había. No
--     abre nada que hoy esté cerrado.
-- Una capacidad nueva también nace con NULL: registrar no es editar.
--
-- Lo que NULL no arregla, y queda escrito: una capacidad SIN autora
-- (`created_by IS NULL`) sigue sin poder validarse desde la aplicación (I-14).
--
-- ─── #339 / LEARN-061 ───────────────────────────────────────────────────────
-- `capability` lleva FORCE ROW LEVEL SECURITY. Esta migración NO lee ni escribe
-- filas: añade una columna nulable sin valor por defecto, que deja todas las
-- existentes en NULL por construcción, y la clave foránea de una columna recién
-- nacida no tiene nada que validar. La postcondición mira sólo el catálogo.
--
-- Lleva igual `SET LOCAL row_security = off`: si una sentencia llegara a quedar
-- afectada por una política, tiene que abortar en voz alta y no ver cero filas.
--
-- ─── PERMISOS ───────────────────────────────────────────────────────────────
-- Ninguno nuevo. `vt_app_runtime` tiene SELECT, INSERT y UPDATE sobre la tabla
-- entera (0013), y eso alcanza a la columna nueva. Las dos políticas de
-- `capability` no se tocan: el concilio dejó para el dueño cualquier cambio de
-- RLS aquí.
--
-- ─── ORDEN DE DESPLIEGUE ────────────────────────────────────────────────────
-- Esta migración ANTES que el API de #344 punto 2.
--   · API anterior sobre la base migrada: no nombra la columna; sigue igual.
--   · API nuevo sobre la base sin migrar: toda edición con cambios falla (la
--     columna no existe, 42703) y sale como error interno. Leer no falla.
--
-- ─── VUELTA ATRÁS (como dueño de la tabla) ──────────────────────────────────
--   ALTER TABLE capability DROP COLUMN updated_by;
-- y el API anterior. Se pierde quién editó cada capacidad desde la migración.
--
-- Idempotente: ADD COLUMN IF NOT EXISTS. Aplicada dos veces no cambia nada, y
-- no borra lo que la aplicación haya escrito entre una y otra.
-- =============================================================================

BEGIN;

-- ALTER TABLE toma ACCESS EXCLUSIVE sobre `capability` un instante. Si alguien
-- la tiene ocupada, se falla pronto en vez de encolar a la aplicación detrás.
SET LOCAL lock_timeout = '5s';

-- #339: ver la cabecera.
SET LOCAL row_security = off;

ALTER TABLE capability
  ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES vt_identity(id);

COMMENT ON COLUMN capability.updated_by IS
  'Identidad que editó por última vez el CONTENIDO de la capacidad (0091, #344). NULL: no consta edición posterior al registro. No la mueven validar, pedir revisión ni cambiar la visibilidad.';

-- ────────────────────────────────────────────────────────── postcondición
-- Sólo catálogo. Aborta la transacción entera si la columna no quedó como la
-- regla del servicio la necesita.
DO $$
DECLARE
  v_tipo      text;
  v_nulable   boolean;
  v_defecto   text;
  v_fk        integer;
BEGIN
  SELECT format_type(a.atttypid, a.atttypmod), NOT a.attnotnull, pg_get_expr(d.adbin, d.adrelid)
    INTO v_tipo, v_nulable, v_defecto
    FROM pg_attribute a
    LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
   WHERE a.attrelid = 'public.capability'::regclass
     AND a.attname = 'updated_by'
     AND NOT a.attisdropped;

  IF v_tipo IS NULL THEN
    RAISE EXCEPTION '0091: capability.updated_by no existe tras la migración';
  END IF;
  IF v_tipo <> 'uuid' THEN
    RAISE EXCEPTION '0091: capability.updated_by es %, se esperaba uuid', v_tipo;
  END IF;
  IF NOT v_nulable THEN
    RAISE EXCEPTION '0091: capability.updated_by es NOT NULL; las filas anteriores no tienen editor que poner';
  END IF;
  IF v_defecto IS NOT NULL THEN
    RAISE EXCEPTION '0091: capability.updated_by tiene valor por defecto (%); NULL tiene que significar «no consta»', v_defecto;
  END IF;

  SELECT count(*)
    INTO v_fk
    FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
   WHERE c.conrelid = 'public.capability'::regclass
     AND c.confrelid = 'public.vt_identity'::regclass
     AND c.contype = 'f'
     AND c.convalidated
     AND a.attname = 'updated_by';

  IF v_fk <> 1 THEN
    RAISE EXCEPTION '0091: capability.updated_by debería tener una clave foránea a vt_identity y tiene %', v_fk;
  END IF;

  IF NOT has_column_privilege('vt_app_runtime', 'public.capability', 'updated_by', 'SELECT')
     OR NOT has_column_privilege('vt_app_runtime', 'public.capability', 'updated_by', 'UPDATE') THEN
    RAISE EXCEPTION '0091: vt_app_runtime no puede leer o escribir capability.updated_by';
  END IF;
END
$$;

COMMIT;
