-- Semilla de analítica para tableros ECharts (desarrollo / e2e).
-- Alimenta series, embudo, tiempos, calor comuna×sector y calidad de datos
-- sobre el corpus de seed-dev (Agrícola Las Vegas …004, Rodrigo …032).
-- Idempotente: ON CONFLICT DO NOTHING / IDs fijos a1a10000-….
-- Ejecutar como vt_migrator dentro de una transacción (set_config is_local).

BEGIN;

SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000004', true);
SELECT set_config('vt.identity_id', '00000000-0000-4000-8000-000000000032', true);

-- Necesidades en varios meses, comunas y sectores (Ñuble).
INSERT INTO need (
  id, organization_id, created_by, title, description, original_text,
  territory, commune_cut, sector_code, urgency, status, visibility,
  estimated_beneficiaries, created_at, updated_at
) VALUES
  ('a1a10000-0000-4000-8000-000000000001',
   '00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000032',
   'Riego deficitario en San Carlos', 'Falta agua de riego en verano.', 'Falta agua de riego en verano.',
   'San Carlos', '16301', 'medioambiente', 'alta', 'structured', 'private', 120,
   timestamptz '2025-12-05 15:00:00-03', timestamptz '2025-12-05 15:00:00-03'),
  ('a1a10000-0000-4000-8000-000000000002',
   '00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000032',
   'Pérdida de frío en Chillán', 'Cámara de frío insuficiente.', 'Cámara de frío insuficiente.',
   'Chillán', '16101', 'salud', 'media', 'converted', 'private', 40,
   timestamptz '2026-01-12 11:00:00-03', timestamptz '2026-01-20 11:00:00-03'),
  ('a1a10000-0000-4000-8000-000000000003',
   '00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000032',
   'Capacitación digital en Quillón', 'Productores sin acceso a marketplace.', 'Productores sin acceso a marketplace.',
   'Quillón', '16107', 'educacion', 'baja', 'draft', 'private', 80,
   timestamptz '2026-02-03 10:00:00-03', timestamptz '2026-02-03 10:00:00-03'),
  ('a1a10000-0000-4000-8000-000000000004',
   '00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000032',
   'Vivienda rural sin internet', 'Sin conectividad estable.', 'Sin conectividad estable.',
   'Coihueco', '16302', 'vivienda', 'alta', 'structured', 'private', 200,
   timestamptz '2026-03-08 09:00:00-03', timestamptz '2026-03-15 09:00:00-03'),
  ('a1a10000-0000-4000-8000-000000000005',
   '00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000032',
   'Jóvenes sin práctica agrícola', 'Falta cupo de práctica.', 'Falta cupo de práctica.',
   'Bulnes', '16102', 'juventud', 'media', 'converted', 'private', 25,
   timestamptz '2026-04-14 14:00:00-03', timestamptz '2026-04-28 14:00:00-03'),
  ('a1a10000-0000-4000-8000-000000000006',
   '00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000032',
   'Calidad incompleta (sin sector)', 'Histórica sin sector.', 'Histórica sin sector.',
   'Chillán', '16101', NULL, NULL, 'draft', 'private', NULL,
   timestamptz '2026-05-01 12:00:00-03', timestamptz '2026-05-01 12:00:00-03'),
  ('a1a10000-0000-4000-8000-000000000007',
   '00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000032',
   'Texto libre sin comuna', 'Pendiente de normalizar.', 'Pendiente de normalizar.',
   'Valle del Itata', NULL, 'medioambiente', 'media', 'draft', 'private', 15,
   timestamptz '2026-06-10 16:00:00-03', timestamptz '2026-06-10 16:00:00-03'),
  ('a1a10000-0000-4000-8000-000000000008',
   '00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000032',
   'Residuos orgánicos en Chillán Viejo', 'Sin compostaje comunal.', 'Sin compostaje comunal.',
   'Chillán Viejo', '16103', 'medioambiente', 'alta', 'converted', 'private', 300,
   timestamptz '2026-07-22 08:00:00-03', timestamptz '2026-08-01 08:00:00-03'),
  ('a1a10000-0000-4000-8000-000000000009',
   '00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000032',
   'Salud ocupacional en packing', 'Riesgos ergonómicos.', 'Riesgos ergonómicos.',
   'San Carlos', '16301', 'salud', 'alta', 'structured', 'private', 60,
   timestamptz '2026-09-05 13:00:00-03', timestamptz '2026-09-12 13:00:00-03'),
  ('a1a10000-0000-4000-8000-00000000000a',
   '00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000032',
   'Educación financiera rural', 'Sin talleres locales.', 'Sin talleres locales.',
   'Quillón', '16107', 'educacion', 'baja', 'draft', 'private', 90,
   timestamptz '2026-10-18 17:00:00-03', timestamptz '2026-10-18 17:00:00-03')
ON CONFLICT (id) DO NOTHING;

-- Desafíos convertidos (tiempos necesidad → desafío).
INSERT INTO challenge (
  id, organization_id, need_id, created_by, title, objective, status, visibility,
  created_at, updated_at, submitted_at, reviewed_by, reviewed_at
) VALUES
  ('a1a10000-0000-4000-8000-000000000101',
   '00000000-0000-4000-8000-000000000004', 'a1a10000-0000-4000-8000-000000000002',
   '00000000-0000-4000-8000-000000000032',
   'Desafío frío Chillán', 'Reducir merma postcosecha', 'submitted', 'private',
   timestamptz '2026-01-20 11:00:00-03', timestamptz '2026-01-20 11:00:00-03',
   timestamptz '2026-01-22 11:00:00-03', NULL, NULL),
  ('a1a10000-0000-4000-8000-000000000102',
   '00000000-0000-4000-8000-000000000004', 'a1a10000-0000-4000-8000-000000000005',
   '00000000-0000-4000-8000-000000000032',
   'Desafío prácticas agrícolas', 'Abrir cupos de práctica', 'submitted', 'private',
   timestamptz '2026-04-28 14:00:00-03', timestamptz '2026-04-28 14:00:00-03',
   timestamptz '2026-05-05 14:00:00-03', NULL, NULL),
  ('a1a10000-0000-4000-8000-000000000103',
   '00000000-0000-4000-8000-000000000004', 'a1a10000-0000-4000-8000-000000000008',
   '00000000-0000-4000-8000-000000000032',
   'Desafío compostaje Chillán Viejo', 'Planta de compostaje comunal', 'admissible', 'private',
   timestamptz '2026-08-01 08:00:00-03', timestamptz '2026-08-10 08:00:00-03',
   timestamptz '2026-08-03 08:00:00-03',
   '00000000-0000-4000-8000-000000000031', timestamptz '2026-08-10 08:00:00-03')
ON CONFLICT (id) DO NOTHING;

COMMIT;
