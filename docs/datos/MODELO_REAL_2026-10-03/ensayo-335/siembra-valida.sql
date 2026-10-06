-- Datos VÁLIDOS en cantidad para la prueba de las migraciones del ensayo de #335.
-- Se aplica como superusuario sobre una copia DESECHABLE (vt_335_*) que ya lleva
-- las semillas de desarrollo. Ninguna fila viola las restricciones del diseño:
-- las violadoras las siembra cada caso de prueba-migraciones.sh, de una en una.
INSERT INTO need (organization_id, created_by, title, status)
  SELECT o.id, (SELECT id FROM vt_identity ORDER BY id LIMIT 1), 'Ensayo 335 · ' || g,
         CASE WHEN g % 2 = 0 THEN 'converted' ELSE 'draft' END
    FROM organization o, generate_series(1, 20) g;

INSERT INTO challenge (organization_id, need_id, created_by, title)
  SELECT n.organization_id, n.id, n.created_by, 'Desafío de ' || n.title
    FROM need n
   WHERE n.title LIKE 'Ensayo 335 · %' AND n.status = 'converted';

INSERT INTO challenge (organization_id, need_id, created_by, title)
  SELECT o.id, NULL, (SELECT id FROM vt_identity ORDER BY id LIMIT 1), 'Directo 335'
    FROM organization o;

INSERT INTO file_asset (organization_id, need_id, uploaded_by, file_name, mime_type, size_bytes, content)
  SELECT n.organization_id, n.id, n.created_by, 'doc.txt', 'text/plain', 1, decode('00', 'hex')
    FROM need n
   WHERE n.title LIKE 'Ensayo 335 · %' AND n.status = 'draft';
