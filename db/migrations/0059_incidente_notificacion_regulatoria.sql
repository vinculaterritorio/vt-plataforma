-- 0059 · Un incidente no se cierra sin decir si hubo que notificarlo.
--
-- ─────────────────────────────────────────────────────────────── POR QUÉ EXISTE
--
-- `data/privacidad.md` §4 lo dice con todas las letras al mapear la Ley 21.719:
-- «El runbook de incidente **no incluye** paso de notificación regulatoria». La
-- tabla `security_incident` (migración 0043) guarda cuándo se detectó, qué
-- alcance tuvo, qué impacto, qué se hizo y cuándo se cerró — y NADA sobre si se
-- avisó a la Agencia de Protección de Datos o a las personas afectadas.
--
-- Eso significa que hoy un incidente con datos personales dentro se puede cerrar,
-- archivar y olvidar sin que nadie haya decidido nunca si había que notificarlo.
-- No es que se decida mal: es que no hay dónde anotar que se decidió.
--
-- ────────────────────────────────── LO QUE ESTA MIGRACIÓN DECIDE, Y LO QUE NO
--
-- **NO decide si un incidente hay que notificarlo.** Eso depende de si hubo datos
-- personales, de cuántos, de qué categoría y del riesgo para las personas, y es un
-- juicio jurídico: P-04, con nombre y apellido en el corpus. Aquí sólo se registra
-- la decisión que alguien tomó.
--
-- **NO fija el plazo legal.** `notificar_antes_de` admite NULL y NO se calcula:
-- no hay `DEFAULT now() + interval '…'` porque ese intervalo es una cifra de la
-- norma. Mismo criterio que `privacy_request.responder_antes_de` en la 0058.
--
-- **SÍ hace cumplir una cosa, y es la que no necesita abogado:** que no se pueda
-- CERRAR un incidente mientras la decisión siga pendiente. Se puede decidir que no
-- corresponde notificar —es una decisión legítima y queda anotada—, pero no se
-- puede cerrar sin decidir. Esa es la diferencia entre un registro y un formulario.

BEGIN;

ALTER TABLE security_incident
  -- Qué se decidió. `pendiente` es el estado de partida: nadie ha mirado aún.
  ADD COLUMN IF NOT EXISTS decision_de_notificar text NOT NULL DEFAULT 'pendiente',
  -- Cuándo se avisó a la Agencia, si se avisó.
  ADD COLUMN IF NOT EXISTS notificada_agencia_en timestamptz,
  -- Cuándo se avisó a las personas afectadas, cuando procede avisarlas.
  ADD COLUMN IF NOT EXISTS notificados_titulares_en timestamptz,
  -- SIN DEFAULT y a propósito: el plazo es una cifra jurídica sin decidir (P-04).
  ADD COLUMN IF NOT EXISTS notificar_antes_de timestamptz,
  -- Por qué se decidió lo que se decidió. Obligatoria cuando se dice que NO
  -- corresponde: «no corresponde» sin motivo es indistinguible de «nadie miró».
  ADD COLUMN IF NOT EXISTS motivo_de_la_decision text;

ALTER TABLE security_incident
  DROP CONSTRAINT IF EXISTS incidente_decision_conocida;
ALTER TABLE security_incident
  ADD CONSTRAINT incidente_decision_conocida CHECK (
    decision_de_notificar IN ('pendiente', 'no_corresponde', 'notificada')
  );

/*
 * El control que da sentido a todo lo demás.
 *
 * Un incidente CERRADO no puede tener la decisión en `pendiente`. Se puede cerrar
 * habiendo decidido que no correspondía notificar —con su motivo escrito— y se
 * puede cerrar habiendo notificado. Lo que no se puede es cerrar sin haber mirado.
 *
 * Y la simetría: `notificada` exige una fecha de aviso a la Agencia, porque decir
 * que se notificó sin decir cuándo no sirve para demostrar nada; `no_corresponde`
 * exige un motivo de al menos veinte caracteres, el mismo listón que ya pide la
 * nota de cierre en la 0043.
 */
ALTER TABLE security_incident
  DROP CONSTRAINT IF EXISTS incidente_notificacion_resuelta;
ALTER TABLE security_incident
  ADD CONSTRAINT incidente_notificacion_resuelta CHECK (
    status <> 'cerrado' OR decision_de_notificar <> 'pendiente'
  );

ALTER TABLE security_incident
  DROP CONSTRAINT IF EXISTS incidente_decision_con_respaldo;
ALTER TABLE security_incident
  ADD CONSTRAINT incidente_decision_con_respaldo CHECK (
    (decision_de_notificar <> 'notificada' OR notificada_agencia_en IS NOT NULL)
    AND (
      decision_de_notificar <> 'no_corresponde'
      OR length(btrim(coalesce(motivo_de_la_decision, ''))) >= 20
    )
  );

CREATE INDEX IF NOT EXISTS security_incident_sin_decidir_idx
  ON security_incident (detected_at DESC)
  WHERE decision_de_notificar = 'pendiente';

COMMENT ON COLUMN security_incident.decision_de_notificar IS
  'Que se decidio sobre notificar (Ley 21.719). NO lo decide el sistema: lo registra. Un incidente cerrado no puede quedarse en pendiente.';
COMMENT ON COLUMN security_incident.notificar_antes_de IS
  'Plazo legal para notificar. SIN default: la cifra es juridica y esta sin decidir (P-04), igual que privacy_request.responder_antes_de.';

/*
 * El permiso, que es la mitad que se olvida. Las columnas nuevas de una tabla que
 * el rol ya podia leer y escribir NO necesitan GRANT nuevo --el permiso es de
 * tabla, no de columna-- y se deja dicho para que nadie lo busque: la 0057 costo
 * un 500 en produccion por lo contrario, crear una tabla sin GRANT.
 */

COMMIT;
