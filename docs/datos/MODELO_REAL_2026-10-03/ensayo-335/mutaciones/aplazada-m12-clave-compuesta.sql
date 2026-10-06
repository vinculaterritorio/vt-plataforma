-- MUTACIÓN DE CONTROL (#335, propuesta aplazada). SÓLO para una base desechable con la variante A o B.
-- Qué rompe a propósito: la clave real de field_origin pasa a llevar la organización (la forma que QA midió en la fase 1).
-- Qué casos de casos-335-field-origin.sql tienen que cambiar de signo: G2.c y G2.d (el origen que escribe quien revisa, pendiente de P-32) pasan de ACEPTA a RECHAZA.
ALTER TABLE field_origin DROP CONSTRAINT field_origin_need_existe;
ALTER TABLE field_origin ADD CONSTRAINT field_origin_need_existe FOREIGN KEY (need_id, organization_id) REFERENCES need (id, organization_id) ON DELETE CASCADE;
