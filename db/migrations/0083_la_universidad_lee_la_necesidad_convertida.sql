-- 0083_la_universidad_lee_la_necesidad_convertida.sql
--
-- ─── DECISIÓN DEL DUEÑO (02-10-2026) ─────────────────────────────────────────
-- Al revisar qué faltaba antes de desplegar, el dueño decidió «integrarla
-- también»: una UNIVERSIDAD puede LEER la necesidad CONVERTIDA de una EMPRESA,
-- y sus documentos, aunque el desafío nacido de ella siga en borrador. No es
-- una decisión interina del supervisor, como las de la 0081 y la 0082: es del
-- dueño, y sólo él la cambia.
--
-- Medido el 02-10-2026 en la aplicación local: una empresa registra una
-- necesidad y la convierte en desafío, que queda en borrador. El representante
-- de la universidad abre esa ficha y recibe 404: la 0081 sólo abre la necesidad
-- a la Secretaría Técnica, y sólo con el desafío enviado. Convertir ya es un
-- acto explícito; la universidad tiene que poder leer lo convertido para seguir
-- el recorrido.
--
-- Requisitos: VT-M03-RF-008 (P0, confidencialidad), VT-SEC-TEN-001/004
-- (aislamiento).
--
-- ─── QUÉ SE ABRE, Y NADA MÁS ────────────────────────────────────────────────
--   · quien lee es una organización `kind = 'universidad'`;
--   · la dueña es una organización `kind = 'empresa'`;
--   · la necesidad está en estado `converted`;
--   · si AMBAS declaran `organization.region`, tienen que coincidir (la misma
--     regla territorial de la 0081; hoy el piloto las tiene todas nulas);
--   · sólo LECTURA (`FOR SELECT`) de `need` y de los `file_asset` de ESA
--     necesidad;
--   · y sólo cuando el API declara el alcance en la transacción
--     (`vt.alcance = 'admisibilidad'`). Hoy lo declaran, para `need` y
--     `file_asset`, tres rutas y las tres por id: leer una necesidad, listar
--     sus documentos y descargar uno. Sin alcance declarado, cero filas ajenas.
--
-- ─── QUÉ NO SE ABRE ─────────────────────────────────────────────────────────
--   · El DESAFÍO: ninguna política de `challenge` cambia. El borrador sigue
--     siendo sólo de su organización, y la universidad tampoco lee el enviado.
--   · Ninguna ESCRITURA: no hay política de INSERT, UPDATE ni DELETE nueva.
--   · La BITÁCORA de la dueña (`audit_event`), las sugerencias de IA, el origen
--     de los campos, la clasificación: ninguna de esas tablas se toca.
--   · Una necesidad en `draft`, `structured` o `archived`, ni sus documentos.
--   · Nada a otra EMPRESA, ni a la Secretaría Técnica (que sigue leyendo sólo
--     con ENVÍO VIGENTE: 0082), ni a un organismo público.
--   · Listados, búsqueda, exportación, indicadores y bandeja: no declaran el
--     alcance para `need` ni `file_asset`, así que no traen nada ajeno.
--
-- ─── CÓMO CONVIVE CON LA 0081 Y LA 0082 ─────────────────────────────────────
-- NO se tocan `need_la_lee_quien_revisa_su_desafio` ni
-- `file_asset_lo_lee_quien_revisa_admisibilidad`, ni las funciones
-- `vt_organizaciones_en_revision`, `vt_necesidad_en_revision` y
-- `vt_desafio_en_revision` que la 0082 endureció. La lectura de la universidad
-- va en DOS POLÍTICAS NUEVAS, permisivas y `FOR SELECT`: PostgreSQL las suma
-- (OR) a las que ya hay. Así esta migración no puede deshacer la 0082 —no
-- reescribe ni una línea suya— y revertirla es retirar lo que añade.
--
-- La regla (quién lee a quién) vive en UNA función,
-- `vt_empresas_que_lee_la_universidad()`, con la forma de la 0081: devuelve la
-- lista de organizaciones y en la política va envuelta en `(SELECT f())::uuid[]`
-- para que el motor la evalúe una vez por sentencia y `organization_id = ANY(…)`
-- sirva de condición de índice. Sin alcance declarado devuelve `'{}'` sin
-- consultar nada: es el camino de casi todas las transacciones.
--
-- ─── LO QUE NO SE HACE ──────────────────────────────────────────────────────
-- Ni SECURITY DEFINER, ni BYPASSRLS, ni `USING (true)`, ni un GRANT. Las
-- funciones son de INVOCADOR y STABLE por lo mismo que en la 0081 (leen
-- `current_setting` directamente; no llaman a `vt_current_org()`, que es
-- VOLATILE). Ninguna tabla ni columna nueva: la huella RLS no cambia.
--
-- ─── CÓMO SE REVIERTE ───────────────────────────────────────────────────────
-- Estas cuatro sentencias devuelven `need` y `file_asset` exactamente al estado
-- de la 0082 (no se pierde ningún dato: aquí no hay columnas ni filas):
--
--   DROP POLICY IF EXISTS file_asset_de_necesidad_convertida_lo_lee_la_universidad ON file_asset;
--   DROP POLICY IF EXISTS need_convertida_la_lee_la_universidad ON need;
--   DROP FUNCTION IF EXISTS vt_necesidad_convertida_que_lee_la_universidad(uuid, uuid);
--   DROP FUNCTION IF EXISTS vt_empresas_que_lee_la_universidad();
--
-- En ese orden: las políticas dependen de las funciones. La pantalla debe
-- dejar entonces de decir que las universidades leen la necesidad convertida.
--
-- Idempotente: CREATE OR REPLACE y DROP POLICY IF EXISTS antes de cada CREATE.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. La decisión, en un solo sitio: las empresas cuyo contenido convertido lee
--    el inquilino, si es una universidad y el API declaró el alcance.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION vt_empresas_que_lee_la_universidad() RETURNS uuid[]
LANGUAGE sql STABLE AS $$
  SELECT CASE
    WHEN current_setting('vt.alcance', true) IS DISTINCT FROM 'admisibilidad'
      THEN '{}'::uuid[]
    ELSE COALESCE((
      SELECT array_agg(duena.id)
        FROM organization lectora
        JOIN organization duena ON duena.id <> lectora.id
       WHERE lectora.id = NULLIF(current_setting('vt.organization_id', true), '')::uuid
         AND lectora.kind = 'universidad'
         AND duena.kind = 'empresa'
         -- El territorio sólo restringe cuando las DOS lo declaran (como la 0081).
         AND (lectora.region IS NULL
              OR duena.region IS NULL
              OR lower(btrim(lectora.region)) = lower(btrim(duena.region)))
    ), '{}'::uuid[])
  END
$$;

COMMENT ON FUNCTION vt_empresas_que_lee_la_universidad() IS
  'DECISIÓN DEL DUEÑO (02-10-2026): empresas cuyas necesidades convertidas lee el inquilino. '
  'Vacío salvo que el API declare vt.alcance = admisibilidad Y el inquilino sea kind = universidad; '
  'sólo incluye organizaciones kind = empresa y, si ambas tienen region, de la misma. No incluye '
  'al propio inquilino, ni a la Secretaría Técnica, ni a otra universidad (0083).';

-- El documento no trae el estado de su necesidad: se mira la necesidad. La
-- condición va escrita aquí entera y no confiada a la RLS de `need` (que además
-- la aplica el motor): la función dice por sí sola qué autoriza. No hay
-- recursión: la política de `need` no llama a esta función.
CREATE OR REPLACE FUNCTION vt_necesidad_convertida_que_lee_la_universidad(
  p_need_id uuid,
  p_organization_id uuid
) RETURNS boolean
LANGUAGE plpgsql STABLE AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1
      FROM need n
     WHERE n.id = p_need_id
       AND n.organization_id = p_organization_id
       AND n.status = 'converted'
       AND n.organization_id = ANY (vt_empresas_que_lee_la_universidad()));
END
$$;

COMMENT ON FUNCTION vt_necesidad_convertida_que_lee_la_universidad(uuid, uuid) IS
  '¿Es una necesidad en estado converted de una empresa que el inquilino, universidad, lee? '
  'Autoridad de lectura de los documentos de esa necesidad (0083).';

-- ---------------------------------------------------------------------------
-- 2. `need`: sólo lectura, sólo lo convertido, sólo de una empresa.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS need_convertida_la_lee_la_universidad ON need;
CREATE POLICY need_convertida_la_lee_la_universidad ON need
  FOR SELECT
  USING (
    status = 'converted'
    AND organization_id = ANY ((SELECT vt_empresas_que_lee_la_universidad())::uuid[])
  );

-- ---------------------------------------------------------------------------
-- 3. `file_asset`: sólo lectura de los documentos de ESA necesidad. Los de un
--    desafío (`subject_type = 'challenge'`) no llevan `need_id` y quedan fuera.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS file_asset_de_necesidad_convertida_lo_lee_la_universidad ON file_asset;
CREATE POLICY file_asset_de_necesidad_convertida_lo_lee_la_universidad ON file_asset
  FOR SELECT
  USING (
    need_id IS NOT NULL
    AND organization_id = ANY ((SELECT vt_empresas_que_lee_la_universidad())::uuid[])
    AND vt_necesidad_convertida_que_lee_la_universidad(need_id, organization_id)
  );

COMMENT ON TABLE need IS
  'Necesidad. RLS forzada: es de su organización (0003). Sólo si el API declara '
  'vt.alcance = admisibilidad la leen además: quien revisa la admisibilidad de un desafío con '
  'envío vigente nacido de ella (0081, 0082) y, DECISIÓN DEL DUEÑO del 02-10-2026, una universidad '
  'cuando la necesidad es de una empresa y está convertida (0083). Nadie más la escribe.';

COMMIT;
