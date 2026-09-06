-- =============================================================================
-- 0037 — Un candidato sólo cuelga de un desafío que se envió a matching.
--
-- VT-M03-RF-009 P1, la mitad que 0036 dejó fuera.
--
-- --------------------------------------------------------------- EL AGUJERO
--
-- 0036 convirtió «enviar a matching» en un acto con efecto: la ruta sube el
-- estado a `published` y la visibilidad a `ecosystem` a la vez, y el CHECK
-- `challenge_visibilidad_sigue_al_estado` no deja hacer una sin la otra. Pero
-- nada impedía que `match_candidate` colgara de un desafío en borrador. El
-- requisito dice que el desafío se ENVÍA al proceso de matching; sin esto, el
-- proceso podía empezar por su cuenta sobre algo que nadie envió, y el envío
-- volvía a ser una etiqueta.
--
-- No se aplicó dentro de 0036 porque el arreglo obliga a tocar un fixture de
-- M04 (`matching-http.test.ts` montaba su desafío en `draft` y le colgaba
-- candidatos), y ese archivo es de otro módulo.
--
-- --------------------------------------------------------------- LA TÉCNICA
--
-- La misma de 0014 (`invitable`) y 0021 (`clusterable`), que ya está probada
-- aquí y no inventa nada: una columna GENERADA que no se puede escribir a mano,
-- un índice único que la hace referenciable, y una clave foránea COMPUESTA
-- contra ella. El resultado no depende de que ningún servicio se acuerde: la
-- fila no entra.
--
-- `closed` entra en la definición de `matchable` junto a `published` porque un
-- desafío que se cerró después de haberse enviado no puede perder sus
-- candidatos. El grafo de 0036 sólo llega a `closed` desde estados legítimos,
-- así que esto no abre una puerta lateral: un borrador no se cierra con
-- candidatos porque no puede tenerlos.
-- =============================================================================
BEGIN;

-- Columna GENERADA: no se escribe a mano y no se puede mentir.
ALTER TABLE challenge
  ADD COLUMN IF NOT EXISTS matchable boolean
    GENERATED ALWAYS AS (status = ANY (ARRAY['published','closed'])) STORED;

-- Soporte de la clave foránea compuesta.
CREATE UNIQUE INDEX IF NOT EXISTS challenge_id_matchable_uq
  ON challenge (id, matchable);

-- Siempre `true` por el CHECK; la foránea compuesta la contrasta contra
-- `challenge.matchable`. Efecto: no se puede recomendar sobre un desafío que
-- nadie envió a matching.
ALTER TABLE match_candidate
  ADD COLUMN IF NOT EXISTS desafio_en_matching boolean NOT NULL DEFAULT true;

ALTER TABLE match_candidate
  DROP CONSTRAINT IF EXISTS match_candidate_desafio_en_matching_verdadero;
ALTER TABLE match_candidate
  ADD CONSTRAINT match_candidate_desafio_en_matching_verdadero
  CHECK (desafio_en_matching);

ALTER TABLE match_candidate
  DROP CONSTRAINT IF EXISTS match_candidate_desafio_enviado;
ALTER TABLE match_candidate
  ADD CONSTRAINT match_candidate_desafio_enviado
  FOREIGN KEY (challenge_id, desafio_en_matching)
  REFERENCES challenge (id, matchable);

COMMIT;
