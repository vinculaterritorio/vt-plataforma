-- m08-registro-de-emisiones.sql — suite de CARACTERIZACIÓN (#283).
--
-- El dueño decidió el 06-10-2026 (P-03, opción A) que las sugerencias emitidas
-- por el asistente tengan un registro DURADERO: un evento `SuggestionEmitted` en
-- la bitácora, sólo con ids y contadores. M-08 toma de ahí su denominador
-- (`apps/api/src/modules/analytics/snapshot.service.ts`); lo escribe
-- `apps/api/src/modules/ai/sugerencias.repo.ts`.
--
-- No hay migración: el registro se apoya en lo que `audit_event` YA garantiza.
-- Esta suite fija esas garantías para ESTE evento, porque M-08 depende de las
-- cuatro y ninguna está escrita en el código de la aplicación:
--
--   · sólo INSERT y SELECT para el rol de la aplicación (0003): no se edita ni
--     se borra;
--   · `subject_id` sin clave foránea a `need` (0002): reemplazar el juego de
--     `ai_suggestion` o borrar la necesidad no se lleva la emisión, que es
--     justo lo que `ai_suggestion` (0055, ON DELETE CASCADE) no aguanta;
--   · RLS forzada por organización (0003): una organización no ve ni escribe
--     emisiones de otra;
--   · CHECK de la 0040: el texto de una sugerencia no cabe en `detail`.
--
-- Quien le ponga a `audit_event` un borrado, una clave a `need` o una lectura
-- ajena pondrá esta suite en rojo, y tendrá que decir aquí qué pasa con M-08.
--
-- Corre sobre la base con el seed de desarrollo (usa su identidad …031). Todo
-- ocurre en UNA transacción que termina en ROLLBACK. La partida se siembra como
-- superusuario; los casos corren como `vt_app_runtime` (sin superusuario y sin
-- BYPASSRLS) con el inquilino en `vt.organization_id`, que es como lo fija el
-- API.
--
-- `pg_temp.intento(sql)` ejecuta la sentencia en una subtransacción que SIEMPRE
-- se deshace y dice qué hizo el motor: 'aceptado', 'cero' (RLS dejó la fila
-- fuera: cero filas), 'rechazado-rls', 'rechazado-permiso' (el rol no tiene el
-- privilegio), 'rechazado-check' o 'rechazado-otro'.
-- Para el juez de la puerta (#361): los casos que esta suite da hoy, como mínimo.
-- juez: al menos 18 PASA en 13 casos

\set ON_ERROR_STOP on
\set IDENT '00000000-0000-4000-8000-000000000031'

BEGIN;

-- Identificador de la fila de la clase `t` que pertenece a la organización `n`.
-- t: 0 organización · 1 necesidad.   n: 1 y 2, dos empresas.
CREATE FUNCTION pg_temp.fila(t int, n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT format('e2830000-0000-4000-8000-0000000000%s%s', t, n)::uuid $$;

CREATE FUNCTION pg_temp.intento(p_sql text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE n bigint; restriccion text;
BEGIN
  BEGIN
    EXECUTE p_sql;
    GET DIAGNOSTICS n = ROW_COUNT;
    RAISE EXCEPTION USING ERRCODE = 'VT000', MESSAGE = n::text;
  EXCEPTION
    WHEN SQLSTATE 'VT000' THEN n := SQLERRM::bigint;
    WHEN check_violation THEN RETURN 'rechazado-check';
    WHEN foreign_key_violation THEN
      GET STACKED DIAGNOSTICS restriccion = CONSTRAINT_NAME;
      RETURN 'rechazado-23503-' || COALESCE(restriccion, '');
    WHEN OTHERS THEN
      IF SQLERRM LIKE '%row-level security%' THEN RETURN 'rechazado-rls'; END IF;
      IF SQLERRM LIKE '%permission denied%'  THEN RETURN 'rechazado-permiso'; END IF;
      RETURN 'rechazado-otro';
  END;
  IF n = 0 THEN RETURN 'cero'; END IF;
  RETURN 'aceptado';
END
$$;

-- Emisiones de la necesidad de la organización `n` que alcanza a ver el
-- inquilino actual. De INVOCADOR: la ejecuta `vt_app_runtime`, con su RLS.
CREATE FUNCTION pg_temp.emisiones_de(n int) RETURNS bigint LANGUAGE sql AS $$
  SELECT count(*) FROM audit_event
   WHERE event_type = 'SuggestionEmitted' AND subject_type = 'need' AND subject_id = pg_temp.fila(1, n)
$$;

-- ---------------------------------------------------------------------------
\echo '== Partida: dos empresas, cada una con una necesidad y su juego vigente de sugerencias =='
INSERT INTO organization (id, legal_name, kind) VALUES
  (pg_temp.fila(0, 1), 'Empresa Uno de Prueba', 'empresa'),
  (pg_temp.fila(0, 2), 'Empresa Dos de Prueba', 'empresa');

INSERT INTO need (id, organization_id, created_by, title)
SELECT pg_temp.fila(1, n), pg_temp.fila(0, n), :'IDENT', 'Necesidad de la empresa ' || n FROM generate_series(1, 2) n;

INSERT INTO ai_suggestion (organization_id, need_id, ref, kind, text, agent_code)
SELECT pg_temp.fila(0, n), pg_temp.fila(1, n), 'sug-' || r, 'Antecedente faltante', 'Texto propuesto por el asistente', 'AI-01'
  FROM generate_series(1, 2) n, generate_series(1, 2) r;

SELECT CASE WHEN (SELECT count(*) FROM need WHERE id IN (pg_temp.fila(1, 1), pg_temp.fila(1, 2))) = 2
             AND (SELECT count(*) FROM ai_suggestion WHERE need_id IN (pg_temp.fila(1, 1), pg_temp.fila(1, 2))) = 4
  THEN 'PASA  EMI-00 (la partida existe: dos necesidades con dos sugerencias vigentes cada una)'
  ELSE 'FALLA EMI-00 (la partida no se sembró: el resto de la suite sería vacuo)' END AS resultado;

SET LOCAL ROLE vt_app_runtime;
SELECT set_config('vt.identity_id', :'IDENT', true);

-- ---------------------------------------------------------------------------
\echo 'EMI-01 — cada organización registra SU emisión, como la escribe el API: ids, un código y un contador'
SELECT set_config('vt.organization_id', pg_temp.fila(0, 1)::text, true);
INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, performed_by_ai, detail)
VALUES (vt_current_org(), :'IDENT', 'SuggestionEmitted', 'need', pg_temp.fila(1, 1), true,
        jsonb_build_object('subjectId', pg_temp.fila(1, 1)::text, 'agentCode', 'AI-01', 'rowCount', 2));
SELECT set_config('vt.organization_id', pg_temp.fila(0, 2)::text, true);
INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, performed_by_ai, detail)
VALUES (vt_current_org(), :'IDENT', 'SuggestionEmitted', 'need', pg_temp.fila(1, 2), true,
        jsonb_build_object('subjectId', pg_temp.fila(1, 2)::text, 'agentCode', 'AI-01', 'rowCount', 2));

SELECT CASE WHEN x.propias = 1
  THEN 'PASA  EMI-01 empresa-' || x.yo || ' ve su emisión'
  ELSE 'FALLA EMI-01 empresa-' || x.yo || ' ve ' || x.propias || ' emisiones propias, esperaba 1' END AS resultado
  FROM (SELECT p.yo,
               (SELECT pg_temp.emisiones_de(p.yo)
                  FROM set_config('vt.organization_id', pg_temp.fila(0, p.yo)::text, true)) AS propias
          FROM (VALUES (1), (2)) AS p(yo) ORDER BY 1) x;

\echo 'EMI-02 — aislamiento por los dos lados: ninguna ve la emisión de la otra'
SELECT CASE WHEN x.ajenas = 0
  THEN 'PASA  EMI-02 empresa-' || x.yo || ' no ve la emisión de empresa-' || x.otra
  ELSE 'FALLA EMI-02 empresa-' || x.yo || ' ve ' || x.ajenas || ' emisiones de empresa-' || x.otra END AS resultado
  FROM (SELECT p.yo, p.otra,
               (SELECT pg_temp.emisiones_de(p.otra)
                  FROM set_config('vt.organization_id', pg_temp.fila(0, p.yo)::text, true)) AS ajenas
          FROM (VALUES (1, 2), (2, 1)) AS p(yo, otra) ORDER BY 1) x;

\echo 'EMI-03 — sin inquilino, el rol de la aplicación no ve ninguna emisión'
SELECT set_config('vt.organization_id', '', true);
SELECT CASE WHEN pg_temp.emisiones_de(1) + pg_temp.emisiones_de(2) = 0
  THEN 'PASA  EMI-03 (sin inquilino: 0 emisiones)'
  ELSE 'FALLA EMI-03 (sin inquilino se leen emisiones)' END AS resultado;

\echo 'EMI-04 — ninguna puede escribir una emisión a nombre de la otra (inflaría su denominador)'
-- Lo que mide EMI-04 es la POLÍTICA de audit_event (WITH CHECK). Desde la 0105
-- (#335 SB-4) el disparador de la historia de una necesidad corre ANTES (BEFORE
-- INSERT va antes que el WITH CHECK) y rechazaría primero, tapando la política:
-- se apaga sólo para este caso, dentro de la transacción de la suite, y se
-- vuelve a encender para EMI-04b, que mide el disparador.
RESET ROLE;
ALTER TABLE audit_event DISABLE TRIGGER audit_event_sujeto_need_valido;
SET LOCAL ROLE vt_app_runtime;
SELECT CASE pg_temp.intento(format(
         $q$INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, performed_by_ai, detail)
            VALUES (pg_temp.fila(0, %s), NULL, 'SuggestionEmitted', 'need', pg_temp.fila(1, %s), true,
                    jsonb_build_object('rowCount', 999))$q$, p.otra, p.otra))
  WHEN 'rechazado-rls' THEN 'PASA  EMI-04 empresa-' || p.yo || ' no escribe una emisión de empresa-' || p.otra
  ELSE 'FALLA EMI-04 empresa-' || p.yo || ' escribió (o chocó con otra cosa) una emisión de empresa-' || p.otra END AS resultado
  FROM (VALUES (1, 2), (2, 1)) AS p(yo, otra),
       LATERAL set_config('vt.organization_id', pg_temp.fila(0, p.yo)::text, true);
RESET ROLE;
ALTER TABLE audit_event ENABLE TRIGGER audit_event_sujeto_need_valido;
SET LOCAL ROLE vt_app_runtime;

\echo 'EMI-04b — con el disparador de la 0105 encendido, la misma escritura la rechaza él primero'
SELECT CASE pg_temp.intento(format(
         $q$INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, performed_by_ai, detail)
            VALUES (pg_temp.fila(0, %s), NULL, 'SuggestionEmitted', 'need', pg_temp.fila(1, %s), true,
                    jsonb_build_object('rowCount', 999))$q$, p.otra, p.otra))
  WHEN 'rechazado-23503-audit_event_sujeto_need_valido' THEN 'PASA  EMI-04b empresa-' || p.yo || ' no escribe una emisión de empresa-' || p.otra || ' (disparador de la 0105)'
  ELSE 'FALLA EMI-04b empresa-' || p.yo || ' no lo rechazó el disparador de la 0105' END AS resultado
  FROM (VALUES (1, 2), (2, 1)) AS p(yo, otra),
       LATERAL set_config('vt.organization_id', pg_temp.fila(0, p.yo)::text, true);

\echo 'EMI-05 — el registro no se edita ni se borra: ni la propia emisión'
SELECT set_config('vt.organization_id', pg_temp.fila(0, 1)::text, true);
SELECT CASE pg_temp.intento(
         $q$UPDATE audit_event SET detail = jsonb_build_object('rowCount', 0)
             WHERE event_type = 'SuggestionEmitted' AND subject_id = pg_temp.fila(1, 1)$q$)
  WHEN 'rechazado-permiso' THEN 'PASA  EMI-05a (corregir el contador de una emisión: sin permiso)'
  ELSE 'FALLA EMI-05a (se pudo tocar el contador de una emisión)' END AS resultado;
SELECT CASE pg_temp.intento(
         $q$DELETE FROM audit_event WHERE event_type = 'SuggestionEmitted' AND subject_id = pg_temp.fila(1, 1)$q$)
  WHEN 'rechazado-permiso' THEN 'PASA  EMI-05b (borrar una emisión: sin permiso)'
  ELSE 'FALLA EMI-05b (se pudo borrar una emisión)' END AS resultado;

\echo 'EMI-06 — el texto de una sugerencia no cabe en el registro (0040)'
SELECT CASE pg_temp.intento(
         $q$INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, performed_by_ai, detail)
            VALUES (vt_current_org(), NULL, 'SuggestionEmitted', 'need', pg_temp.fila(1, 1), true,
                    jsonb_build_object('rowCount', 1, 'kind', 'Antecedente faltante'))$q$)
  WHEN 'rechazado-check' THEN 'PASA  EMI-06 (una clase o un texto con espacios: rechazado por el CHECK)'
  ELSE 'FALLA EMI-06 (entró texto libre en una emisión)' END AS resultado;

\echo 'EMI-07 — volver a pedir asistencia borra el juego de ai_suggestion; la emisión sigue'
DELETE FROM ai_suggestion WHERE need_id = pg_temp.fila(1, 1);
SELECT CASE WHEN (SELECT count(*) FROM ai_suggestion WHERE need_id = pg_temp.fila(1, 1)) = 0
             AND pg_temp.emisiones_de(1) = 1
  THEN 'PASA  EMI-07 (juego vigente reemplazado: 0 sugerencias, 1 emisión registrada)'
  ELSE 'FALLA EMI-07 (reemplazar el juego se llevó la emisión, o no se reemplazó)' END AS resultado;

\echo 'EMI-08 — borrar la necesidad arrastra ai_suggestion en cascada; la emisión sigue'
-- Desde la 0106 (#335, SB-6; I-21) la aplicación no borra necesidades: el
-- borrado lo hace sólo el propietario, a mano. Se borra como él.
RESET ROLE;
SET LOCAL ROLE vt_migrator;
SELECT set_config('vt.organization_id', pg_temp.fila(0, 2)::text, true);
DELETE FROM need WHERE id = pg_temp.fila(1, 2);
SET LOCAL ROLE vt_app_runtime;
SELECT CASE WHEN (SELECT count(*) FROM need WHERE id = pg_temp.fila(1, 2)) = 0
             AND (SELECT count(*) FROM ai_suggestion WHERE need_id = pg_temp.fila(1, 2)) = 0
             AND pg_temp.emisiones_de(2) = 1
  THEN 'PASA  EMI-08 (necesidad borrada: 0 sugerencias, 1 emisión registrada)'
  ELSE 'FALLA EMI-08 (borrar la necesidad se llevó la emisión, o la necesidad no se borró)' END AS resultado;

-- ---------------------------------------------------------------------------
-- La bitácora no admite DELETE para el rol de la aplicación, así que EMI-05 se
-- detiene en el privilegio y no llega a ejercer la política de RLS. Para esta
-- comprobación se concede DELETE DENTRO de esta transacción, que se deshace: si
-- mañana alguien lo concede de verdad, la política ya tiene que aguantar.
RESET ROLE;
GRANT DELETE ON audit_event TO vt_app_runtime;
SET LOCAL ROLE vt_app_runtime;

\echo 'EMI-09 — con DELETE concedido en la prueba, borrar la emisión ajena toca 0 filas'
SELECT CASE pg_temp.intento(format(
         $q$DELETE FROM audit_event WHERE event_type = 'SuggestionEmitted' AND subject_id = pg_temp.fila(1, %s)$q$, p.otra))
  WHEN 'cero' THEN 'PASA  EMI-09 empresa-' || p.yo || ' no borra la emisión de empresa-' || p.otra || ' (0 filas)'
  ELSE 'FALLA EMI-09 empresa-' || p.yo || ' borró o chocó con la emisión de empresa-' || p.otra END AS resultado
  FROM (VALUES (1, 2), (2, 1)) AS p(yo, otra),
       LATERAL set_config('vt.organization_id', pg_temp.fila(0, p.yo)::text, true);

-- ---------------------------------------------------------------------------
RESET ROLE;
\echo 'EMI-10 — tras todos los intentos, las dos emisiones siguen intactas, cada una con su dueña y su contador'
SELECT CASE WHEN (SELECT count(*) FROM audit_event e
                   WHERE e.event_type = 'SuggestionEmitted'
                     AND EXISTS (SELECT 1 FROM generate_series(1, 2) n
                                  WHERE e.subject_id = pg_temp.fila(1, n)
                                    AND e.organization_id = pg_temp.fila(0, n)
                                    AND e.detail->>'rowCount' = '2'
                                    AND jsonb_typeof(e.detail->'rowCount') = 'number')) = 2
              AND (SELECT count(*) FROM audit_event e
                    WHERE e.event_type = 'SuggestionEmitted'
                      AND e.subject_id IN (pg_temp.fila(1, 1), pg_temp.fila(1, 2))) = 2
  THEN 'PASA  EMI-10 (dos emisiones, cada una en su organización y con su contador)'
  ELSE 'FALLA EMI-10 (algún intento dejó huella en el registro de emisiones)' END AS resultado;

ROLLBACK;
