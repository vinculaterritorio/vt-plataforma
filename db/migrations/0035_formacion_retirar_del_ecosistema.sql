-- =============================================================================
-- 0035 — Retirar una brecha del ecosistema (M08, VT-M08-RF-002 y RF-003).
--
-- Compartir existía desde 0021 y retirar no, y el motivo estaba escrito: al
-- bajar la visibilidad, las agrupaciones que OTRAS organizaciones hicieron con
-- esa brecha dejan de ser legítimas —el grupo la agrupó porque estaba
-- publicada—, y RLS no le enseña esas filas a la dueña, así que no podía ni
-- saber cuántas hay. La brecha se quedaba compartida para siempre.
--
-- ------------------------------------------------- POR QUÉ ARRASTRAR Y NO NEGARSE
--
-- Había dos salidas y ésta no es la cómoda, es la que dice el requisito.
--
-- La otra era negarse a retirar mientras hubiera agrupaciones. Eso le da a QUIEN
-- AGRUPA un veto sobre la decisión de la dueña, y 0021 dice literalmente lo
-- contrario: «quién no sabe hacer qué […] no la decide quien agrupa». Bastaría
-- que una tercera organización metiera la brecha en un grupo para dejar
-- publicada a perpetuidad una información comercial que su dueña quiere
-- retirar. El control se volvería contra la persona a la que protege.
--
-- Arrastrar, además, es lo que este repositorio ya decidió una vez: 0025 tuvo
-- que bajar la visibilidad de las brechas que señalaban a terceros y lo primero
-- que hizo fue borrar sus filas de `training_gap_cluster_member`, con el motivo
-- escrito al lado. Aquello fue a mano y para los datos que había; esto es la
-- regla permanente, y va en el motor para que no dependa de que el servicio se
-- acuerde.
--
-- Lo que la dueña obtiene es un número —cuántas agrupaciones se deshicieron— y
-- nada más. Ni de quién eran ni en qué grupo estaban: eso es de otras.
--
-- ------------------------------------------------------- POR QUÉ HACEN FALTA DOS COSAS
--
-- (1) El disparador. La foránea compuesta de 0021 apunta a
--     `(id, clusterable)`, y `clusterable` es GENERATED sobre `visibility`, así
--     que bajar la visibilidad de una brecha agrupada revienta. Medido sobre
--     esta misma base:
--
--       ERROR: update or delete on table "training_gap" violates foreign key
--       constraint "training_gap_cluster_member_brecha_compartida"
--
--     Va BEFORE y no AFTER: en un disparador BEFORE las filas que estorban se
--     borran ANTES de que la comprobación de la foránea se encole, así que
--     cuando ésta mira ya no hay nada que la viole.
--
--     Y la condición se escribe sobre `visibility`, NO sobre `clusterable`,
--     que es lo que pide el cuerpo. Las columnas generadas se calculan DESPUÉS
--     de los disparadores BEFORE, así que dentro del disparador `NEW.clusterable`
--     vale NULL —medido con un RAISE NOTICE: «OLD.clusterable=t
--     NEW.clusterable=<NULL>»—. En el WHEN ni siquiera se deja escribir:
--
--       ERROR: BEFORE trigger's WHEN condition cannot reference NEW generated
--       columns
--
--     que al menos es un error a la cara. En el cuerpo no lo sería: un `IF
--     NEW.clusterable` silencioso no se cumpliría nunca y el control estaría
--     escrito, se leería bien y no se ejecutaría jamás.
--
-- (2) Las políticas. Sin ellas el disparador no borra nada: `DELETE FROM
--     training_gap_cluster_member` corre con el tenant de la DUEÑA, y la única
--     política de esa tabla es la del dueño del GRUPO. Medido: la dueña ve 0
--     miembros y borra 0 filas, y entonces la foránea vuelve a reventar. Un
--     SELECT sin alcance devuelve cero filas y no un error.
--
--     Y hacen falta LAS DOS, no sólo la de DELETE. Medido también: con la
--     política de DELETE puesta y sin la de SELECT, `DELETE … WHERE gap_id = $1`
--     responde «DELETE 0» sin quejarse, porque leer la fila para decidir a quién
--     alcanza el WHERE pasa por las políticas de SELECT. Ese es el peor de los
--     dos mundos: silencio.
--
-- ------------------------------------------------------------- QUÉ SE ABRE, EXACTAMENTE
--
-- La dueña de una brecha pasa a ver y a poder borrar las filas de
-- `training_gap_cluster_member` **cuya brecha es suya**, y sólo ésas. Lo que
-- eso le enseña es: cuántas veces está agrupada, y unos uuid de grupo opacos.
-- No puede llegar al grupo —`training_gap_cluster` sigue mostrando sólo los
-- propios— ni a los otros miembros de ese grupo, porque la política se cierra
-- sobre `gap_id`. Aprende cuántas, nunca de quién, que es justo lo que hay que
-- decirle para que entienda qué deshizo.
--
-- No se abre INSERT ni UPDATE, y por eso son dos políticas por comando en vez de
-- un `FOR ALL`: con `FOR ALL` el `USING` haría también de `WITH CHECK` y la
-- dueña de una brecha podría METERLA en el grupo de cualquiera.
-- =============================================================================
BEGIN;

-- ---------------------------------------------------------------------------
-- (2) Primero las políticas: el disparador de abajo depende de ellas.
-- ---------------------------------------------------------------------------
CREATE POLICY training_gap_cluster_member_su_brecha_la_ve ON training_gap_cluster_member
  FOR SELECT
  USING (EXISTS (SELECT 1 FROM training_gap g
                  WHERE g.id = gap_id AND g.organization_id = vt_current_org()));

CREATE POLICY training_gap_cluster_member_su_brecha_la_retira ON training_gap_cluster_member
  FOR DELETE
  USING (EXISTS (SELECT 1 FROM training_gap g
                  WHERE g.id = gap_id AND g.organization_id = vt_current_org()));

-- ---------------------------------------------------------------------------
-- (1) El disparador.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION training_gap_retirada_deshace_agrupaciones()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  -- `OLD.id` y no `NEW.id`: el id no cambia, pero leerlo del viejo deja claro
  -- que lo que se limpia son las agrupaciones de la fila tal como estaba.
  DELETE FROM training_gap_cluster_member WHERE gap_id = OLD.id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS training_gap_al_retirar_se_deshacen_los_grupos ON training_gap;
CREATE TRIGGER training_gap_al_retirar_se_deshacen_los_grupos
  BEFORE UPDATE ON training_gap
  FOR EACH ROW
  WHEN (OLD.visibility = 'ecosistema' AND NEW.visibility IS DISTINCT FROM 'ecosistema')
  EXECUTE FUNCTION training_gap_retirada_deshace_agrupaciones();

COMMIT;
