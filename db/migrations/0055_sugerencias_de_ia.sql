-- 0055_sugerencias_de_ia.sql
--
-- Lo que la IA propuso, guardado, para que el servidor pueda comprobar si la
-- persona lo editó en vez de creerle al navegador.
--
-- ────────────────────────────────────────────────────────── QUÉ ESTABA MAL
--
-- `POST /needs/:id/actions/apply-suggestion` recibía `disposition` del CLIENTE y
-- la escribía tal cual en `audit_event`. Medido el 13-09-2026 contra la API
-- local, con sesión real de gestora institucional:
--
--   POST … {"suggestionId":"sug-1",
--           "finalText":"ESTO LO ESCRIBI YO ENTERO, LA IA NO PROPUSO NADA PARECIDO",
--           "disposition":"applied"}                                   → 200
--
--   audit_event → SuggestionApplied, performed_by_ai = true,
--                 detail {"disposition": "applied", "suggestionId": "sug-1"}
--
-- La bitácora quedó afirmando que se aplicó una sugerencia de la IA sobre un
-- texto que la IA nunca escribió. No hacía falta trampa: bastaba con que el
-- cliente se equivocara.
--
-- `CLAUDE.md` lo pide del otro modo —«el evento se registra como *aplicada con
-- edición* cuando el texto DIFIERE de la sugerencia original»—, y esa frase sólo
-- se puede cumplir si alguien conserva la sugerencia original. Nadie la
-- conservaba: `structureWithAi` la devolvía por HTTP y la olvidaba.
--
-- La consecuencia no es de higiene. Este producto se vende con «cada cambio
-- registrado, quién, cuándo, por qué, 100% trazable» escrito en su propia
-- portada. Un campo de la bitácora cuyo valor lo decide el navegador no es
-- trazabilidad: es lo que el navegador dijo.
--
-- ────────────────────────────────────────────────────── QUÉ GUARDA, Y POR QUÉ
--
-- El texto propuesto y de qué necesidad es. Con eso el servidor compara y
-- DEDUCE la disposición en vez de aceptarla.
--
-- NO hay columna `field`. El destino de cada clase se DERIVA del `kind` con el
-- mapa cerrado `CAMPO_POR_CLASE` (apps/api/src/modules/ai/ai.port.ts). Es una
-- decisión de producto, y si mañana cambia debe aplicarse también a lo que ya
-- está guardado en vez de quedar congelada en filas viejas que mandarían sobre
-- la regla nueva.
--
-- `ref` es el identificador que viaja al cliente y vuelve (`sug-1`, `sug-2`…).
-- No es único por sí solo —se repite en cada petición—, así que la clave es
-- (need_id, ref) y la más reciente gana: pedir asistencia otra vez reemplaza el
-- juego anterior, que es justo lo que espera quien pulsa el botón dos veces.
--
-- ────────────────────────────────────────────────────────── LO QUE NO GUARDA
--
-- Ni el prompt, ni los adjuntos, ni el texto de la persona. Sólo lo que el
-- modelo devolvió, que ya se le enseñó en pantalla a quien lo pidió. El texto
-- final vive en `need.description`, donde ya vivía.
--
-- ───────────────────────────────────────────────── POR QUÉ ADMITE UPDATE Y DELETE
--
-- A diferencia de `ai_interaction` (0022), esto NO es la bitácora: es un
-- borrador de trabajo con la vida de una sesión de edición. Pedir asistencia de
-- nuevo tiene que poder pisar el juego anterior, y una necesidad borrada no
-- debe dejar sugerencias colgando. La evidencia inmutable sigue estando en
-- `audit_event`, que no admite ninguna de las dos.

BEGIN;

-- La pareja que la clave foránea compuesta necesita como destino.
--
-- `need` sólo tenía `PRIMARY KEY (id)`, así que no se podía apuntar a
-- (id, organization_id) desde ninguna parte. Es el mismo patrón que 0036 usa
-- contra `challenge (id, organization_id)` y por el mismo motivo: que el tenant
-- lo imponga el motor y no un servicio que puede olvidarse. No cambia nada
-- semánticamente —`id` ya es único, así que la pareja lo es por construcción—:
-- sólo la hace referenciable.
ALTER TABLE need ADD CONSTRAINT need_id_org_unica UNIQUE (id, organization_id);

CREATE TABLE IF NOT EXISTS ai_suggestion (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID        NOT NULL,
  need_id         UUID        NOT NULL,
  ref             TEXT        NOT NULL,
  kind            TEXT        NOT NULL,
  text            TEXT        NOT NULL,
  agent_code      TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- Clave foránea COMPUESTA: el motor impone que la sugerencia y la necesidad
  -- vivan en la misma organización. Sin la pareja, un servicio con un bug podría
  -- colgar una sugerencia de la necesidad de otro inquilino y la RLS de esta
  -- tabla no lo vería —mira su propia columna, no la de la necesidad—.
  CONSTRAINT ai_suggestion_need_fk
    FOREIGN KEY (need_id, organization_id)
    REFERENCES need (id, organization_id)
    ON DELETE CASCADE,

  -- Un `ref` por necesidad: pedir asistencia otra vez reemplaza, no acumula.
  CONSTRAINT ai_suggestion_ref_unica UNIQUE (need_id, ref)
);

CREATE INDEX IF NOT EXISTS ai_suggestion_org_idx  ON ai_suggestion (organization_id);
CREATE INDEX IF NOT EXISTS ai_suggestion_need_idx ON ai_suggestion (need_id);

ALTER TABLE ai_suggestion ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_suggestion FORCE  ROW LEVEL SECURITY;

CREATE POLICY ai_suggestion_propia ON ai_suggestion
  USING      (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());

GRANT SELECT, INSERT, UPDATE, DELETE ON ai_suggestion TO vt_app_runtime;

COMMIT;
