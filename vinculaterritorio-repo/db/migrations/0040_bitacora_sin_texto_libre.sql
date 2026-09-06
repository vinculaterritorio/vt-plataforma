-- =============================================================================
-- 0040 — La bitácora no admite texto libre, y ahora lo impone el motor.
--
-- `data/privacidad.md` §2, punto 2, es taxativo:
--
--     `audit_event.detail`: contrato de contenido = {ids, códigos, contadores};
--     prohibido texto libre. ✔️ Implementado en CODE-05.
--
-- Ese ✔️ era falso. Medido el 06-09-2026: `challenge.service.ts` escribía en
-- `detail` el TÍTULO del desafío (tres veces), la nota de solicitud de
-- antecedentes, el motivo del rechazo y el del cierre. Todo texto escrito por
-- una persona, y todo dentro del campo que el documento de privacidad declara
-- seguro «porque sólo contiene IDs».
--
-- Lo que había en su lugar era una prueba que busca JWT, correos y secretos por
-- patrón. Eso caza un correo; no caza «rechazado porque Juan Pérez ya presentó
-- lo mismo el año pasado», que es exactamente el dato personal que el contrato
-- existe para mantener fuera.
--
-- Y VT-NFR-OBS-004, «minimizar datos sensibles y secretos en telemetría»: la
-- bitácora ES telemetría de negocio, y esta restricción es lo que la mantiene
-- mínima. `auth_event` va por el mismo camino y desde antes: no tiene columnas
-- para correo, sub, token, IP ni user-agent, así que no hay dónde ponerlos.
--
-- ------------------------------------------------------- POR QUÉ EN EL MOTOR
--
-- Un contrato sobre lo que se escribe no lo puede sostener quien escribe: hay
-- doce sitios que llaman a la bitácora y mañana habrá trece. La regla va en la
-- base, que es por donde pasan todos.
--
-- ------------------------------------------------------------ LA REGLA, Y POR QUÉ
--
-- Un identificador, un código y un contador **no llevan espacios**. Una frase,
-- sí. La regla es esa, y es deliberadamente tosca: cualquier cosa más fina
-- —listas de claves permitidas, longitudes máximas— se discute caso por caso y
-- acaba cediendo. Ésta se explica en una línea y no admite negociación.
--
-- No mira dentro de objetos anidados. El contrato es plano —ids, códigos,
-- contadores— y anidar ya sería salirse de él; si algún día hace falta anidar,
-- se amplía esta función con su motivo.
--
-- Los datos existentes: ninguna fila de las bases de desarrollo ni de las suites
-- viola la regla, porque el único servicio que la violaba escribía texto que
-- TAMBIÉN estaba en su columna de dominio —`challenge.info_request` y
-- `challenge.closure_reason`—, así que quitarlo de la bitácora no pierde nada.
--
-- Ejecutar como vt_migrator.
-- =============================================================================

BEGIN;

/**
 * IMMUTABLE porque un CHECK lo exige, y lo es de verdad: depende sólo de su
 * argumento. `jsonb_each_text` sobre el jsonb no mira ninguna tabla ni el reloj.
 */
CREATE OR REPLACE FUNCTION audit_detail_sin_texto_libre(d jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $fn$
  SELECT d IS NULL
      OR NOT EXISTS (
           SELECT 1 FROM jsonb_each_text(d) AS kv(clave, valor)
            WHERE kv.valor ~ '[[:space:]]'
         );
$fn$;

ALTER TABLE audit_event DROP CONSTRAINT IF EXISTS audit_event_detail_sin_texto_libre;
ALTER TABLE audit_event ADD  CONSTRAINT audit_event_detail_sin_texto_libre
  CHECK (audit_detail_sin_texto_libre(detail));

COMMIT;
