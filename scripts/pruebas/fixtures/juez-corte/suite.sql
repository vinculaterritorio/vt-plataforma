-- Suite mínima para #361: corta su propia conexión a media corrida.
SELECT 'PASA  C-1 (antes del corte)' AS resultado;
SELECT pg_terminate_backend(pg_backend_pid());
SELECT 'PASA  C-2 (después del corte: no sale)' AS resultado;
