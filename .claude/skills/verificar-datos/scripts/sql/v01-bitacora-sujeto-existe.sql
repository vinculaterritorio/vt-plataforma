-- contrato: todo evento de necesidad, desafío o proyecto apunta a una fila que existe
-- por qué: integridad referencial. `audit_event.subject_id` es polimórfico y no
--   tiene FK, y el API no borra necesidades, desafíos ni proyectos. Un evento
--   huérfano rompe la reconstrucción del ciclo desde la bitácora (criterio d).
-- devuelve: nº de eventos huérfanos (se espera 0)
SELECT count(*)
  FROM audit_event e
 WHERE (e.subject_type = 'need'      AND NOT EXISTS (SELECT 1 FROM need      x WHERE x.id = e.subject_id))
    OR (e.subject_type = 'challenge' AND NOT EXISTS (SELECT 1 FROM challenge x WHERE x.id = e.subject_id))
    OR (e.subject_type = 'project'   AND NOT EXISTS (SELECT 1 FROM project   x WHERE x.id = e.subject_id));
