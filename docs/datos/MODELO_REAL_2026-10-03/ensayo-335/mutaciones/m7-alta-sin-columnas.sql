-- MUTACIÓN DE CONTROL (#335, ensayo de la fase 2). SÓLO para una base desechable.
-- Qué rompe a propósito: el rol de la aplicación recupera el INSERT sobre la tabla need entera (la forma de la fase 1).
-- Qué casos de casos-335-fase2.sql tienen que cambiar de signo: F5.2a a F5.2e (nacer con visibility, status, version, created_at o updated_at elegidos) pasan de RECHAZA a ACEPTA.
-- Si no cambian, esos casos no sostienen la línea que dicen sostener.
GRANT INSERT ON need TO vt_app_runtime;
