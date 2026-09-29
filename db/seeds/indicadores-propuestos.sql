-- =============================================================================
-- Catálogo de indicadores — LAS TRECE ENTRAN COMO PROPUESTAS, NINGUNA FIRMADA
--
-- Salen de `data/metricas.md` (D2), que dice literalmente: «toda definición de
-- abajo es PROPUESTA del agente pendiente de firma del dueño de analítica
-- (P-03) — no es baseline hasta esa firma».
--
-- Este archivo las traslada a la base SIN cambiarles el estado. Firmar es un
-- acto de una persona con nombre y fecha, y la migración 0015 lo exige por
-- CHECK. Si alguien quiere ver una de estas cifras rotulada como oficial en un
-- tablero, primero tiene que firmarla.
--
-- Las que `data/metricas.md` marca [VACÍO] —M-14 «empresas atendidas» y M-15
-- «resultado atribuible»— NO se cargan. No es un olvido: no tienen fórmula
-- porque falta una decisión de negocio previa, y una fila con el numerador
-- vacío daría a entender que sólo falta calcularla.
--
-- Las de TELEMETRÍA (M-09, M-10) tampoco: no salen de esta base de datos, salen
-- de Cloud Monitoring. Cargarlas aquí prometería una serie que nadie escribe.
--
-- Quedan nueve. Es lo que hoy se puede medir sin inventar nada.
--
-- Idempotente: se puede volver a ejecutar sin duplicar ni pisar una firma.
-- =============================================================================

BEGIN;

INSERT INTO indicator_definition
  (code, name, description, formula_numerator, formula_denominator, exclusions,
   window_label, freshness_hours, unit, scope_level, source_ref)
VALUES
  ('M-01', 'Organizaciones activas',
   'Cuántas organizaciones tienen al menos una membresía vigente.',
   'Nº de organization con >= 1 membresía activa', NULL,
   'Organizaciones de prueba (fixtures)',
   'Corte mensual', 24, 'conteo', 'plataforma',
   'Estrategia §11.25 · data/metricas.md M-01'),

  ('M-02', 'Usuarios activos (MAU)',
   'Personas distintas con actividad de sesión en la ventana.',
   'Nº distinto de actor_identity con >= 1 audit_event de sesión', NULL,
   'Usuarios de prueba; performed_by_ai = true',
   '30 días móviles', 24, 'conteo', 'plataforma',
   'Estrategia §11.25 · data/metricas.md M-02'),

  ('M-03', 'Necesidades registradas',
   'Necesidades creadas en la ventana.',
   'Nº de need creadas en la ventana', NULL,
   'Pendiente decidir si se excluyen las archivadas',
   'Mes / acumulado', 24, 'conteo', 'organizacion',
   'Estrategia §11.25 · data/metricas.md M-03'),

  ('M-04', 'Desafíos creados',
   'Desafíos creados en la ventana.',
   'Nº de challenge creados', NULL, NULL,
   'Mes / acumulado', 24, 'conteo', 'organizacion',
   'Estrategia §11.25 · data/metricas.md M-04'),

  ('M-05', 'Tasa de conversión necesidad → desafío',
   'Qué proporción de necesidades llega a ser un desafío.',
   'need creadas en la ventana que tienen un challenge (need_id) creado en la misma ventana (cohorte, P-03 del 28-09-2026)',
   'need creadas en la ventana',
   'Desafíos creados directos (need_id nulo) no cuentan; van sólo a M-04',
   'Mes', 24, 'tasa', 'organizacion',
   'Estrategia §11.26 · data/metricas.md M-05'),

  ('M-06', 'Tiempo de conversión necesidad → desafío',
   'Mediana de días entre registrar una necesidad y convertirla.',
   'Mediana de challenge.created_at - need.created_at en pares vinculados', NULL,
   'Pares con conversión > 90 días — umbral pendiente de firma',
   'Mes', 24, 'duracion_dias', 'organizacion',
   'Estrategia §11.26 · data/metricas.md M-06'),

  ('M-07', 'Uso de asistencia de IA',
   'Con qué frecuencia se usa la asistencia al registrar necesidades.',
   'Nº de audit_event de asistencia IA', 'Nº de need creadas',
   NULL, 'Mes', 24, 'tasa', 'organizacion',
   'Estrategia §11.25 · data/metricas.md M-07'),

  ('M-08', 'Disposición de las sugerencias de IA',
   'Qué se hace con lo que sugiere la IA: aplicar, editar o descartar. ' ||
   'Es la métrica que dice si la asistencia sirve o estorba.',
   'Nº de sugerencias por disposición', 'Total de sugerencias emitidas',
   'Sesiones de prueba', 'Mes', 24, 'porcentaje', 'organizacion',
   'WF-10 · B4 §128 · data/metricas.md M-08'),

  ('M-12', 'Tiempo de revisión de admisibilidad',
   'Mediana entre enviar un desafío y declararlo admisible.',
   'Mediana de submitted -> admissible', NULL, NULL,
   'Mes', 24, 'duracion_dias', 'organizacion',
   'Estrategia §11.26 · data/metricas.md M-12 (ChallengeSubmitted → reviewed_at, P-03 del 28-09-2026)')

ON CONFLICT (code) DO NOTHING;

COMMIT;
