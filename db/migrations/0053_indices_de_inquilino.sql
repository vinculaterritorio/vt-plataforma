-- 0053_indices_de_inquilino.sql
--
-- Nueve tablas tenían `organization_id`, RLS filtrando por esa columna en CADA
-- consulta, y ningún índice por ella.
--
-- ─────────────────────────────────────────────────────────── CÓMO SE MIDIÓ
--
-- No se dedujo leyendo. Se pidió el plan a Postgres, con RLS activo y sin WHERE
-- en la consulta —o sea dejando que el predicado lo ponga la política—:
--
--   need               (con índice)   Index Scan using need_organization_id_status_idx
--   funding_prescreen  (sin índice)   Seq Scan
--                                       Filter: organization_id = current_setting(...)
--
-- Los dos lados. El índice se usa y su ausencia cuesta un barrido.
--
-- ────────────────────────────────────── Y POR QUÉ NO ERA OBVIO QUE SIRVIERAN
--
-- `vt_current_org()` es VOLATILE A PROPÓSITO —con STABLE, Postgres cachea el
-- resultado y RLS se rompe cuando `set_config` cambia de inquilino a mitad de
-- transacción— y una función volátil en el predicado puede impedir que el
-- planificador use el índice. Se comprobó antes de escribir esto: no lo impide.
-- Si algún día se toca esa volatilidad, este archivo es una de las cosas que
-- hay que volver a medir.
--
-- ──────────────────────────────── HOY NO SE USAN, Y ESO NO ES UN DEFECTO
--
-- Con las tablas al tamaño de hoy el planificador sigue eligiendo Seq Scan, y
-- hace bien: barrer 38 filas es más barato que abrir un índice. Que existan no
-- cambia nada AHORA; cambia el día que la tabla crezca, y entonces ya está.
--
-- Para no dejarlo en fe, se comprobó que son USABLES —que el predicado de RLS
-- casa con ellos— forzando `enable_seqscan = off`. Las nueve:
--
--   Index Only Scan using funding_prescreen_org_idx
--   Index Only Scan using file_asset_org_idx
--   Index Only Scan using deliverable_org_idx
--   … y las seis restantes igual.
--
-- Sin esa comprobación, un índice que nunca se usa y un índice que NO PUEDE
-- usarse se ven exactamente igual.
--
-- ──────────────────────────────────────────────────── POR QUÉ NO «CONCURRENTLY»
--
-- Medido el 12-09-2026, las nueve tablas juntas no llegan a 120 filas: la mayor
-- es `file_asset` con 64 y cuatro están vacías. Un `CREATE INDEX` normal bloquea
-- milisegundos. `CONCURRENTLY` no puede ir en transacción y, si falla a mitad,
-- deja un índice INVÁLIDO que hay que tirar a mano. Añadir ese modo de fallo
-- para no bloquear 64 filas sería pagar por algo que no pasa.
--
-- El día que estas tablas sean grandes, crear un índice nuevo SÍ querrá
-- `CONCURRENTLY`, y entonces será otra migración con esa decisión tomada a la
-- vista de los tamaños de entonces.

CREATE INDEX IF NOT EXISTS challenge_taxonomy_org_idx       ON challenge_taxonomy       (organization_id);
CREATE INDEX IF NOT EXISTS collaboration_invitation_org_idx ON collaboration_invitation (organization_id);
CREATE INDEX IF NOT EXISTS deliverable_org_idx              ON deliverable              (organization_id);
CREATE INDEX IF NOT EXISTS file_asset_org_idx               ON file_asset               (organization_id);
CREATE INDEX IF NOT EXISTS funding_prescreen_org_idx        ON funding_prescreen        (organization_id);
CREATE INDEX IF NOT EXISTS match_candidate_org_idx          ON match_candidate          (organization_id);
CREATE INDEX IF NOT EXISTS meeting_agreement_org_idx        ON meeting_agreement        (organization_id);
CREATE INDEX IF NOT EXISTS milestone_org_idx                ON milestone                (organization_id);
CREATE INDEX IF NOT EXISTS project_risk_org_idx             ON project_risk             (organization_id);
