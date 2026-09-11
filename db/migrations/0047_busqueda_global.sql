-- 0047 · Búsqueda global transversal — VT-CORE-RF-002.
--
-- «Búsqueda global transversal sobre objetos autorizados». Hasta hoy cada módulo
-- buscaba lo suyo y no había forma de preguntar «¿dónde está esto?» sin saber
-- antes en qué pantalla mirar.
--
-- ───────────────────────────────────── LA MITAD DIFÍCIL YA ESTABA RESUELTA
--
-- «Sobre objetos autorizados» es la parte que suele salir mal, y aquí no hay
-- nada que escribir: las nueve tablas de abajo —menos una, ver el final— llevan
-- RLS con FORCE, así que una consulta que las una **hereda la autorización de
-- cada una**. Cuatro de ellas (capability, knowledge_asset, training_offer,
-- internship_opportunity) tienen además una segunda política que deja ver lo
-- que otras organizaciones PUBLICARON: eso también se hereda, y es lo correcto
-- —el ecosistema es el producto—. Lo privado de otro sigue sin aparecer, y hay
-- una prueba que lo comprueba desde el otro tenant.
--
-- ─────────────────────────────────────────── POR QUÉ NO SE HIZO CON `ILIKE`
--
-- La declaración de trazabilidad de VT-CORE-RF-002 decía que hacerlo «con ILIKE
-- sobre trece tablas sería prometer lo que no aguanta», y tenía razón: `ILIKE
-- '%riego%'` no usa índice, no encuentra «riegos» buscando «riego», y ordena por
-- nada. Esto usa `tsvector` con índice GIN, que es búsqueda de texto de verdad y
-- viene en PostgreSQL sin extensión ninguna.
--
-- Las columnas son `GENERATED ALWAYS AS ... STORED`: se recalculan solas cuando
-- cambia el texto, no hay disparador que mantener y **no se pueden escribir a
-- mano**, así que el índice no puede desincronizarse del dato. Es el mismo patrón
-- que `challenge.matchable` (0037).
--
-- ──────────────────────────────────────────────── LA EÑE, QUE NO ES UN DETALLE
--
-- Medido antes de escribir esto: el lematizador español quita las tildes de las
-- vocales —«arándanos» se indexa como `arandan` y se encuentra escribiendo
-- «arandano»— pero **no toca la eñe**. «Ñuble» se indexaba como `ñubl` y buscar
-- «nuble» devolvía cero. Ñuble es la región para la que existe este producto
-- entero.
--
-- La solución es `translate(texto, 'ñÑ', 'nN')` ANTES de indexar, y el mismo
-- `translate` sobre lo que se escribe en el buscador. Así «ñuble» y «nuble»
-- encuentran lo mismo.
--
-- El precio, dicho en voz alta: **«año» y «ano» pasan a ser la misma palabra**.
-- Es un falso positivo en un buscador, no un dato mal guardado; el texto de la
-- fila no se toca, sólo su índice. Y en el vocabulario de este producto —
-- necesidades, desafíos, convenios, capacidades— la colisión no tiene ningún
-- caso real, mientras que no encontrar Ñuble los tiene todos.
--
-- La alternativa «correcta» era la extensión `unaccent`, y se descartó: su
-- función no es IMMUTABLE, así que no cabe en una columna calculada sin
-- envolverla en otra que MIENTA declarándose inmutable. Una mentira al
-- planificador para ahorrarse un `translate` no vale la pena.
--
-- ────────────────────────────────────────────────────── LAS NUEVE, Y POR QUÉ
--
-- Son los nueve objetos que tienen pantalla propia y texto que alguien
-- escribiría en un buscador. Lo que NO entra: tablas de apoyo (criterios,
-- hitos, riesgos), catálogos de plataforma (instrumentos, fuentes) y todo lo
-- que es registro y no objeto de trabajo (bitácora, incidentes, mediciones).
-- Un buscador que devuelve piezas sueltas de otra cosa es ruido.

BEGIN;

-- Necesidad
ALTER TABLE need ADD COLUMN IF NOT EXISTS busqueda tsvector
  GENERATED ALWAYS AS (to_tsvector('spanish',
    translate(coalesce(title, '') || ' ' || coalesce(description, ''), 'ñÑ', 'nN'))) STORED;
CREATE INDEX IF NOT EXISTS need_busqueda_idx ON need USING gin (busqueda);

-- Desafío
ALTER TABLE challenge ADD COLUMN IF NOT EXISTS busqueda tsvector
  GENERATED ALWAYS AS (to_tsvector('spanish',
    translate(coalesce(title, '') || ' ' || coalesce(objective, '') || ' ' || coalesce(scope, ''),
              'ñÑ', 'nN'))) STORED;
CREATE INDEX IF NOT EXISTS challenge_busqueda_idx ON challenge USING gin (busqueda);

-- Proyecto
ALTER TABLE project ADD COLUMN IF NOT EXISTS busqueda tsvector
  GENERATED ALWAYS AS (to_tsvector('spanish',
    translate(coalesce(title, '') || ' ' || coalesce(summary, ''), 'ñÑ', 'nN'))) STORED;
CREATE INDEX IF NOT EXISTS project_busqueda_idx ON project USING gin (busqueda);

-- Convenio
ALTER TABLE agreement ADD COLUMN IF NOT EXISTS busqueda tsvector
  GENERATED ALWAYS AS (to_tsvector('spanish',
    translate(coalesce(title, '') || ' ' || coalesce(summary, ''), 'ñÑ', 'nN'))) STORED;
CREATE INDEX IF NOT EXISTS agreement_busqueda_idx ON agreement USING gin (busqueda);

-- Capacidad
ALTER TABLE capability ADD COLUMN IF NOT EXISTS busqueda tsvector
  GENERATED ALWAYS AS (to_tsvector('spanish',
    translate(coalesce(title, '') || ' ' || coalesce(description, ''), 'ñÑ', 'nN'))) STORED;
CREATE INDEX IF NOT EXISTS capability_busqueda_idx ON capability USING gin (busqueda);

-- Activo de conocimiento
ALTER TABLE knowledge_asset ADD COLUMN IF NOT EXISTS busqueda tsvector
  GENERATED ALWAYS AS (to_tsvector('spanish',
    translate(coalesce(title, '') || ' ' || coalesce(summary, ''), 'ñÑ', 'nN'))) STORED;
CREATE INDEX IF NOT EXISTS knowledge_asset_busqueda_idx ON knowledge_asset USING gin (busqueda);

-- Oferta de formación
ALTER TABLE training_offer ADD COLUMN IF NOT EXISTS busqueda tsvector
  GENERATED ALWAYS AS (to_tsvector('spanish',
    translate(coalesce(title, '') || ' ' || coalesce(description, ''), 'ñÑ', 'nN'))) STORED;
CREATE INDEX IF NOT EXISTS training_offer_busqueda_idx ON training_offer USING gin (busqueda);

-- Oportunidad de práctica
ALTER TABLE internship_opportunity ADD COLUMN IF NOT EXISTS busqueda tsvector
  GENERATED ALWAYS AS (to_tsvector('spanish',
    translate(coalesce(title, '') || ' ' || coalesce(description, ''), 'ñÑ', 'nN'))) STORED;
CREATE INDEX IF NOT EXISTS internship_opportunity_busqueda_idx
  ON internship_opportunity USING gin (busqueda);

-- Organización. LA EXCEPCIÓN, y por eso va la última y con su propio comentario:
-- `organization` NO lleva RLS —medido: `relrowsecurity = false`—. Es el
-- directorio del ecosistema y su pantalla `/organizations` ya la ve cualquiera
-- que entre. Incluirla en el buscador no abre nada que no estuviera abierto; lo
-- que sí sería un error es dar por hecho que aquí también «lo autoriza RLS».
-- No lo autoriza RLS: lo autoriza que el directorio es público dentro del
-- producto, que es una decisión de la 0002 y no de esta migración.
ALTER TABLE organization ADD COLUMN IF NOT EXISTS busqueda tsvector
  GENERATED ALWAYS AS (to_tsvector('spanish',
    translate(coalesce(legal_name, ''), 'ñÑ', 'nN'))) STORED;
CREATE INDEX IF NOT EXISTS organization_busqueda_idx ON organization USING gin (busqueda);

COMMIT;
