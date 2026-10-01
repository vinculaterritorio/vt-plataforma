-- contrato: cada marca de transición de un desafío tiene su evento en la bitácora
-- por qué: la columna guarda sólo la última vez (`info_requested_at` se pisa,
--   rechazar y cerrar comparten `closed_at`); la historia vive en `audit_event`.
--   Una marca sin evento es una transición que no se puede reconstruir.
--   `reviewed_at` la escriben DOS transiciones: admitir y pedir antecedentes
--   (challenge.service.ts). Exigir sólo `ChallengeAdmitted` marcaba en rojo
--   todo desafío al que se le pidieron antecedentes (#288).
-- devuelve: nº de desafíos con alguna marca sin su evento (se espera 0)
SELECT count(*)
  FROM challenge c
 WHERE (c.reviewed_at IS NOT NULL AND NOT EXISTS (
          SELECT 1 FROM audit_event e
           WHERE e.subject_id = c.id AND e.event_type IN ('ChallengeAdmitted', 'ChallengeInfoRequested')))
    OR (c.sent_to_matching_at IS NOT NULL AND NOT EXISTS (
          SELECT 1 FROM audit_event e
           WHERE e.subject_id = c.id AND e.event_type = 'ChallengeSentToMatching'))
    OR (c.closed_at IS NOT NULL AND NOT EXISTS (
          SELECT 1 FROM audit_event e
           WHERE e.subject_id = c.id AND e.event_type IN ('ChallengeClosed', 'ChallengeRejected')));
