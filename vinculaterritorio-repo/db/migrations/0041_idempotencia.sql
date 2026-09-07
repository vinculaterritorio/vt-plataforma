-- =============================================================================
-- 0041 — Idempotencia: una operación repetida es el mismo hecho, no dos.
--
-- VT-INT-ARCH-004, P0: «garantizar idempotencia cuando una operación repetida
-- represente el mismo hecho». Estaba declarado «a medias» con lo que había
-- medido: hay idempotencia DONDE SE DECIDIÓ —crear una membresía que ya existe
-- revocada reactiva en vez de duplicar, y clasificar dos veces el mismo desafío
-- da 409—, pero no un mecanismo general.
--
-- --------------------------------------------------- POR QUÉ AHORA, Y NO «YA»
--
-- La declaración decía que no había mecanismo general «porque no hay quien
-- llame dos veces: no existe cliente externo». Eso era cierto sobre las
-- integraciones y FALSO sobre el producto: el doble clic existe desde el primer
-- día. Un botón «Registrar necesidad» pulsado dos veces, o una petición que el
-- navegador reintenta al recuperar la red, crea HOY dos necesidades idénticas y
-- ninguna regla lo impide. El requisito no habla de integraciones: habla de
-- «una operación repetida que representa el mismo hecho», y ése es el caso.
--
-- ---------------------------------------------------------------- EL MECANISMO
--
-- Quien llama manda una clave en la cabecera `Idempotency-Key`. La primera vez
-- se RESERVA la clave, se ejecuta, y se guarda la respuesta; la segunda, con la
-- misma clave, se devuelve lo guardado sin volver a ejecutar nada.
--
-- La reserva va ANTES y no después, y ahí está toda la gracia. Guardar sólo al
-- terminar deja fuera justo el caso que motiva esto: dos clics separados por
-- 150 ms, en los que el segundo llega cuando el primero todavía no ha
-- respondido. Con la reserva por delante, el segundo se encuentra la fila ya
-- puesta —`status_code IS NULL`, en curso— y se rechaza con 409 en vez de
-- ejecutarse en paralelo.
--
-- Si la operación falla, la reserva se borra: un error no puede dejar la clave
-- quemada, porque entonces el reintento legítimo —que es para lo que sirve
-- reintentar— chocaría contra su propio intento anterior.
--
-- La clave se guarda con el HASH del cuerpo. Si llega la misma clave con un
-- cuerpo distinto, eso no es un reintento: es un error de quien llama —o alguien
-- reciclando claves—, y se responde 409 en vez de devolver la respuesta de otra
-- operación. Devolverla sería peor que no tener idempotencia.
--
-- --------------------------------------------------------- POR QUÉ EN LA BASE
--
-- Porque el reintento puede llegar a OTRO proceso. Una caché en memoria
-- funciona con un solo servidor y deja de funcionar el día que haya dos, que es
-- justo el día en que los reintentos se vuelven frecuentes. Y porque la reserva
-- de la clave tiene que ser atómica: dos peticiones simultáneas con la misma
-- clave se resuelven con la clave primaria, no con un IF.
--
-- ------------------------------------------------------------------- LA PURGA
--
-- Las filas caducan. `expires_at` lo dice y no hay proceso que las borre
-- todavía: una fila caducada no se lee —la consulta filtra por fecha— pero sigue
-- ocupando sitio. Está anotado así a propósito en vez de inventar un cron que
-- nadie ha decidido dónde corre; la tabla es pequeña y el índice está puesto
-- para que la purga, cuando llegue, sea un DELETE barato.
--
-- Ejecutar como vt_migrator.
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS idempotency_record (
  organization_id uuid NOT NULL REFERENCES organization(id),

  -- La clave la escribe quien llama. Se acota su forma para que no sea un sitio
  -- donde meter texto arbitrario.
  key             text NOT NULL,

  -- Método y ruta. La misma clave en dos rutas distintas son dos operaciones
  -- distintas: sin esto, un cliente que reutilice su contador global vería la
  -- respuesta de una ruta en otra.
  endpoint        text NOT NULL,

  -- Hash del cuerpo, para distinguir un reintento de una reutilización.
  request_hash    text NOT NULL,

  -- NULL en las dos = reservada y en curso. Van juntas o no van.
  status_code     integer,
  response_body   jsonb,

  created_at      timestamptz NOT NULL DEFAULT now(),
  expires_at      timestamptz NOT NULL,

  CONSTRAINT idempotency_record_pk PRIMARY KEY (organization_id, endpoint, key),

  -- Ni vacía ni enorme, y sin espacios: una clave es un identificador.
  CONSTRAINT idempotency_key_es_identificador
    CHECK (key ~ '^[A-Za-z0-9_.:-]{8,200}$'),

  CONSTRAINT idempotency_caduca_despues_de_nacer CHECK (expires_at > created_at),

  CONSTRAINT idempotency_respuesta_entera_o_ninguna
    CHECK ((status_code IS NULL) = (response_body IS NULL))
);

CREATE INDEX IF NOT EXISTS idempotency_caducidad_idx ON idempotency_record (expires_at);

ALTER TABLE idempotency_record ENABLE ROW LEVEL SECURITY;
ALTER TABLE idempotency_record FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS idempotency_tenant_isolation ON idempotency_record;
CREATE POLICY idempotency_tenant_isolation ON idempotency_record
  USING      (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());

-- La organización va en la clave primaria, así que dos tenants pueden usar la
-- misma clave sin verse: la reserva de uno no le niega el paso al otro.
--
-- DELETE sí, y es la excepción del repositorio: esto no es evidencia ni
-- historia, es una reserva con fecha de caducidad. Lo que queda de la operación
-- en sí queda en `audit_event`, que sigue sin poder borrarse.
GRANT SELECT, INSERT, UPDATE, DELETE ON idempotency_record TO vt_app_runtime;

COMMIT;
