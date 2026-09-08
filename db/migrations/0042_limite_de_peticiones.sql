-- =============================================================================
-- 0042 — Límite de peticiones: el contador que se comparte entre procesos.
--
-- VT-INT-API-002: «aplicar rate limiting apropiado a APIs». La declaración de
-- trazabilidad decía, medido: «no hay ninguno, ni siquiera para el login. Con la
-- aplicación sin desplegar el riesgo es teórico; con ella desplegada, no».
--
-- Se escribe AHORA, antes del despliegue, porque el día que deje de ser teórico
-- ya no hay margen para escribirlo con calma.
--
-- ---------------------------------------------------- POR QUÉ UNA TABLA Y NO UN MAPA
--
-- Un contador en memoria cuenta por proceso. Con dos procesos, un límite de 300
-- se convierte en 600 sin que nadie lo escriba en ninguna parte, y el número que
-- pone la puerta deja de significar lo que dice. El contador que manda va donde
-- todos lo ven.
--
-- Es una ventana fija y no un cubo con goteo: en el peor caso deja pasar el
-- doble del límite a caballo entre dos ventanas. Se acepta a sabiendas —la
-- alternativa cuesta más estado y más consultas—, y el límite se elige contando
-- con ello.
--
-- ------------------------------------------------------- QUÉ NO ENTRA AQUÍ: LA IP
--
-- `subject` guarda SIEMPRE un identificador de identidad, nunca una dirección
-- IP, ni en claro ni resumida. `data/privacidad.md` mantiene la IP fuera de
-- `auth_event` y de `audit_event` a propósito, y un contador no es motivo para
-- abrirle una puerta trasera: un hash sin clave de una IPv4 se revierte
-- probando cuatro mil millones de valores, así que guardarlo «resumido» sería
-- guardarlo.
--
-- El límite por IP de las rutas de autenticación —que no tienen identidad
-- todavía— vive en memoria del proceso, y su limitación está escrita donde se
-- implementa. Compartirlo exigiría una clave de despliegue que nadie ha
-- decidido, y eso es decisión del dueño, no de este archivo.
--
-- --------------------------------------------------------------------- SIN RLS
--
-- Como `person`, `vt_identity` y `membership`: esto no es dato de un tenant. Una
-- identidad con membresías en tres organizaciones tiene UN límite, no tres, y
-- una petición se cuenta antes de saber en qué organización está actuando.
--
-- Ejecutar como vt_migrator.
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS rate_limit_counter (
  -- Qué se está limitando: 'api' hoy, y sitio para más sin migración nueva.
  bucket       text NOT NULL,

  -- El sujeto contado. Ver «QUÉ NO ENTRA AQUÍ».
  subject      text NOT NULL,

  -- Inicio de la ventana, truncado por la aplicación. Forma parte de la clave:
  -- así la ventana siguiente es una fila nueva y no hay que reiniciar nada.
  window_start timestamptz NOT NULL,

  hits         integer NOT NULL DEFAULT 0,

  CONSTRAINT rate_limit_counter_pk PRIMARY KEY (bucket, subject, window_start),
  CONSTRAINT rate_limit_sujeto_sin_espacios CHECK (subject ~ '^[A-Za-z0-9_.:-]{1,200}$'),
  CONSTRAINT rate_limit_hits_no_negativo CHECK (hits >= 0)
);

-- Para la purga de ventanas viejas, que es un DELETE por rango.
CREATE INDEX IF NOT EXISTS rate_limit_ventana_idx ON rate_limit_counter (window_start);

-- DELETE concedido por lo mismo que en `idempotency_record`: esto no es
-- evidencia ni historia, es un contador con fecha de caducidad. Lo que sí queda
-- es el rechazo, si se decide auditarlo, y eso va a `audit_event`, que sigue sin
-- poder borrarse.
GRANT SELECT, INSERT, UPDATE, DELETE ON rate_limit_counter TO vt_app_runtime;

COMMIT;
