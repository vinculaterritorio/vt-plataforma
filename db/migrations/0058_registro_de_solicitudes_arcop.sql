-- 0058 · El registro de solicitudes de derechos (ARCOP) — Ley 21.719.
--
-- ─────────────────────────────────────────────────────────────── POR QUÉ EXISTE
--
-- La Ley 21.719 entra en vigencia el 01-12-2026 y no basta con atender una
-- solicitud: hay que poder DEMOSTRAR que se atendió, cuándo y qué se entregó. Sin
-- un registro, la única prueba de que alguien ejerció su derecho de acceso es que
-- alguien se acuerde.
--
-- ───────────────────────────────── POR QUÉ NO VA EN `audit_event`, QUE YA EXISTE
--
-- Se intentó, y la base lo impidió por dos razones buenas, las dos medidas
-- ejecutando el 19-09-2026:
--
--   1. `audit_event.organization_id` es **NOT NULL** con clave foránea a
--      `organization`. Una solicitud de derechos NO es de ningún inquilino: es de
--      una persona. No hay organización honesta que poner.
--
--   2. `audit_event` tiene **RLS forzada por organización**. Si se le pusiera la
--      última organización activa de la persona, los administradores de ESA
--      institución podrían leer que esta persona ejerció un derecho. Una
--      institución que no tiene nada que ver con la solicitud se enteraría de
--      ella. Sería una fuga creada por el propio mecanismo de cumplimiento.
--
-- Así que tabla aparte, y SIN RLS por organización a propósito: esto no es dato
-- de inquilino y no debe verlo ninguno.
--
-- ────────────────────────────── LO QUE ESTA MIGRACIÓN **NO** DECIDE, Y NO ES POCO
--
-- **El plazo legal de respuesta.** `responder_antes_de` existe, admite NULL y NO
-- se calcula: no hay `DEFAULT now() + interval '...'` porque ese intervalo es una
-- cifra jurídica y no la fija un agente. Es A4-OI-011 / P-04 y es de un abogado.
-- Mientras esté sin decidir, las filas se escriben con NULL y
-- `scripts/check-inventario-personal.mjs` lo grita sin ponerse rojo, que es el
-- mismo gesto del gate `procedencia`: no detecta una mentira, impide el silencio.
--
-- **Qué se entrega por cada derecho.** Hoy sólo `acceso` está implementado
-- (`GET /mis-datos-personales`). Los otros cinco están en el catálogo porque la
-- ley los nombra, y una columna que sólo admite el caso implementado obliga a
-- migrar de nuevo el día que se implemente el segundo.
--
-- **Quién es el titular cuando no tiene cuenta.** `vt_identity_id` admite NULL
-- —ocho columnas del esquema guardan el nombre o el correo de personas sin
-- cuenta— y `nombre_o_correo_declarado` guarda lo que esa persona dijo ser. Es
-- texto libre de un dato personal, y **el nombre de la columna no es cosmético**:
-- `check-inventario-personal.mjs` descubre columnas personales por su nombre, y
-- `identificador_declarado` —como se llamaba al escribirla— no encajaba en el
-- patrón. Habría entrado en la base sin que el control la pidiera clasificar. Se
-- renombró para que el patrón la vea, y además lleva un COMMENT que dice «DATO
-- PERSONAL», que es el segundo camino por el que el control la descubre.

BEGIN;

CREATE TABLE IF NOT EXISTS privacy_request (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Quién lo pide. NULL cuando no tiene cuenta: ver la nota de arriba.
  vt_identity_id          uuid REFERENCES vt_identity (id),
  nombre_o_correo_declarado text,

  -- Cuál de los derechos. El catálogo de la ley, completo, aunque sólo uno esté
  -- implementado: los nombres son los de la norma y no los que nos convengan.
  derecho                 text NOT NULL,

  -- Cómo llegó. `portal` es el único automático hoy; los demás son una persona
  -- registrando lo que recibió por otra vía.
  canal                   text NOT NULL DEFAULT 'portal',

  estado                  text NOT NULL DEFAULT 'atendida',

  solicitada_en           timestamptz NOT NULL DEFAULT now(),
  respondida_en           timestamptz,

  -- SIN DEFAULT y a propósito. El plazo es una cifra legal sin decidir (P-04).
  responder_antes_de      timestamptz,

  correlation_id          text,

  -- Mismo contrato que `audit_event.detail`: ids, códigos y contadores. Nunca el
  -- contenido de lo entregado — eso haría del registro una segunda copia de los
  -- datos personales que la solicitud entregó, y la fuga la crearía el control.
  detalle                 jsonb NOT NULL DEFAULT '{}'::jsonb,

  CONSTRAINT privacy_request_derecho_conocido CHECK (
    derecho IN ('acceso', 'rectificacion', 'cancelacion', 'oposicion', 'portabilidad', 'bloqueo')
  ),
  CONSTRAINT privacy_request_canal_conocido CHECK (
    canal IN ('portal', 'correo', 'presencial', 'otro')
  ),
  CONSTRAINT privacy_request_estado_conocido CHECK (
    estado IN ('recibida', 'en_curso', 'atendida', 'rechazada')
  ),
  -- Quien pide es una identidad O un identificador declarado. Nunca ninguno de
  -- los dos: una solicitud sin titular no se puede atender ni auditar.
  CONSTRAINT privacy_request_tiene_titular CHECK (
    vt_identity_id IS NOT NULL OR length(btrim(coalesce(nombre_o_correo_declarado, ''))) >= 3
  ),
  -- El mismo contrato de contenido que la bitácora, reutilizando su función: una
  -- segunda definición de «sin texto libre» se desincronizaría de la primera.
  CONSTRAINT privacy_request_detalle_sin_texto_libre CHECK (
    audit_detail_sin_texto_libre(detalle)
  )
);

CREATE INDEX IF NOT EXISTS privacy_request_titular_idx
  ON privacy_request (vt_identity_id, solicitada_en DESC);
CREATE INDEX IF NOT EXISTS privacy_request_pendientes_idx
  ON privacy_request (estado, solicitada_en)
  WHERE estado IN ('recibida', 'en_curso');

COMMENT ON TABLE privacy_request IS
  'Registro de solicitudes de derechos del titular (Ley 21.719). Sin RLS por organizacion a proposito: no es dato de inquilino y ningun inquilino debe verlo.';
COMMENT ON COLUMN privacy_request.nombre_o_correo_declarado IS
  'DATO PERSONAL en texto libre (correo o nombre) de quien no tiene cuenta. Clasificado en apps/api/src/modules/privacidad/inventario-personal.ts.';
COMMENT ON COLUMN privacy_request.responder_antes_de IS
  'Plazo legal de respuesta. SIN default: la cifra es juridica y esta sin decidir (A4-OI-011 / P-04).';

/*
 * El permiso, que es la mitad que se olvida —y la migración 0057 lo aprendió
 * ejecutando: crear la tabla no la hace legible, `vt_app_runtime` no hereda nada
 * de quien migra, y el API devuelve 500 «permission denied» la primera vez.
 *
 * INSERT y SELECT. No UPDATE ni DELETE desde la aplicación: un registro de
 * cumplimiento que la aplicación puede reescribir no prueba nada. Cambiar el
 * estado de una solicitud abierta hará falta, y entonces se concede UPDATE sobre
 * las columnas concretas, en una migración que se pueda leer en un diff.
 */
GRANT INSERT, SELECT ON privacy_request TO vt_app_runtime;

COMMIT;
