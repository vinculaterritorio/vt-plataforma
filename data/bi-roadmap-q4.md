# BI Roadmap Q4 2026 — Resolución de bloqueadores

> **RETIRADO el 28-09-2026 por decisión del dueño (#257).** Este documento
> especificaba el «M10 falso»: `metrics_fact`, `metric_aggregates` y
> `GET`/`POST /api/v1/metrics`. Esas tablas, el controlador, el tablero y su
> prueba E2E se retiraron, y la migración 0072 deshace 0066/0067 en las bases que
> las tuvieran. No se construye sobre esto ni se cita como evidencia. El M10 real
> vive en `indicator_definition` e `indicator_measurement`, con el diccionario
> en `data/metricas.md`. Se conserva sólo como historia.

## Bloqueadores M10
- **BI-01**: M-14 (métricas) vacío → Spec tabla `metrics_fact`
- **BI-07**: M-15 (agregados) vacío → Spec tabla `metric_aggregates`

## Spec: Tabla metrics_fact
```sql
CREATE TABLE metrics_fact (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL (RLS),
  metric_key VARCHAR(100) NOT NULL,
  metric_value NUMERIC NOT NULL,
  measurement_date DATE NOT NULL,
  created_at TIMESTAMP,
  UNIQUE(organization_id, metric_key, measurement_date)
);
ALTER TABLE metrics_fact ENABLE ROW LEVEL SECURITY;
```

## Spec: Tabla metric_aggregates
```sql
CREATE TABLE metric_aggregates (
  organization_id UUID PRIMARY KEY (RLS),
  total_needs INT,
  total_challenges INT,
  total_users INT,
  average_resolution_time INT,
  last_updated TIMESTAMP
);
ALTER TABLE metric_aggregates ENABLE ROW LEVEL SECURITY;
```

## Small-N Guardia
- M-14: No retornar si count < 5 (territorio-level)
- M-15: Agregar `_count_threshold_warning` si datos < 10

## Dependencias
- #99: Small-N threshold en /capabilities (P-16 abierto)
- #47: Risk BAJO hoy, MEDIO en M10

## Estado
- [ ] Crear migraciones 0066, 0067
- [ ] Implementar RLS en metrics_fact, metric_aggregates
- [ ] API endpoints GET /api/v1/metrics, POST /api/v1/metrics
- [ ] Tests: 20+ casos (small-N, aggregation, RLS)
- [ ] Dashboard: M10 pantalla con gráficos

## Timeline
Q4 2026: Spec → Implementación → Tests → Go-live M10

