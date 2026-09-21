# ADR-075 — Multirregionalidad: el domicilio y la cobertura son dos cosas

**Fecha:** 2026-09-21 · **Estado:** aceptada · **Cierra:** decisión 1 de `DECISIONES_PENDIENTES_2026-09-05.md` · **Cumple:** `VT-REQ-ARCH-002` (P0 de arquitectura)

> **Por qué aquí no se nombran los requisitos que esta ADR sólo DESBLOQUEA.**
> `check-trazabilidad.mjs` cuenta como cita cualquier mención dentro del universo,
> y `docs/` está dentro. Nombrar aquí la búsqueda interregional autorizada o la
> autorización de ámbito los habría contado como implementados —no lo están— y el
> registro diría que el proyecto está más cerca del final de lo que está. Sus
> declaraciones siguen vivas, con el motivo actualizado: el límite territorial ya
> existe, lo que falta es la autorización para cruzarlo.

## Contexto

`VT-REQ-ARCH-002` —«la multirregionalidad debe ser estructural desde V1.0»— lleva declarado como **NO ESTÁ, y es P0 de arquitectura** desde que se levantó el registro. Su motivo avisa de lo que cuesta postergarlo: *«cuanto más tarde se decida, más caro sale, porque "estructural" significa que atraviesa el esquema»*.

**Dos cosas de ese motivo ya no son ciertas y hay que decirlo antes de seguir.** Decía «no existe modelo de región», y la migración **0057** (18-09-2026) creó **16 regiones y 346 comunas con el CUT oficial del Estado**, contrastadas contra la planilla de SUBDERE. Y decía que bloqueaba a cuatro requisitos funcionales; hoy sólo quedan declarados **dos** —la búsqueda interregional autorizada y la autorización de ámbito—: los otros se cerraron por su cuenta. Una declaración cuyo motivo envejece es una mentira que se sostiene sola, así que se reescribe con esta ADR.

Lo que la 0057 **no** dio es la relación. `organization.comuna_cut` es **una** clave foránea, y su propio comentario la define como «Comuna oficial (CUT)»: es un domicilio. Medido hoy en producción, las tres organizaciones existentes están en Chillán, Ñuble — y con este modelo no podrían estar en ningún otro sitio a la vez.

La pregunta llegó del dueño, y es la correcta: *¿una empresa puede tener más comunas o regiones?*

## Decisión 1 — Sí, y son DOS conceptos, no uno con varios valores

| | responde | cardinalidad |
|---|---|---|
| **domicilio** | ¿dónde está la sede? | una comuna |
| **cobertura** | ¿dónde opera? | muchas comunas o regiones |

Fundirlos en una sola lista es lo que haría caro el cambio siguiente. El mapa necesita **un punto** por organización —una sede es un lugar, no una nube— y la búsqueda territorial necesita **un área**. Con una única lista de comunas habría que elegir cuál de las N es «la sede», y esa elección se volvería implícita y arbitraria.

**Lo que cuesta si está mal:** si resultara que el domicilio no le importa a nadie, sobra una columna que ya existe y no estorba. Si se hubieran fundido y resultara que sí importa, habría que reconstruirlo desde datos que ya no distinguen.

## Decisión 2 — La forma: `comuna_cut` se queda, y nace `organization_cobertura`

```sql
CREATE TABLE organization_cobertura (
  organization_id uuid    NOT NULL REFERENCES organization (id) ON DELETE CASCADE,
  region_codigo   text    NOT NULL REFERENCES region (codigo),
  comuna_cut      text             REFERENCES comuna (cut),   -- NULL = toda la región
  PRIMARY KEY (organization_id, region_codigo, comuna_cut)
);
```

**`comuna_cut` NULL significa «toda la región»**, y es la diferencia entre un modelo usable y uno que no lo es: una organización de alcance nacional son **16 filas**, no 346. Sin ese NULL, «todo Chile» sería un dato que nadie mantiene al día.

`organization.comuna_cut` **no se toca**: pasa a llamarse domicilio en la documentación y sigue siendo lo que ya es. No hay migración de datos existentes, que es la parte cara y la que este proyecto ya sabe que falla sobre datos reales.

La consulta «¿quién opera en esta comuna?» se sirve con una vista que expande las filas de región a sus comunas. Se escribe como vista y no a mano en cada servicio por el mismo motivo por el que existe `check-boundaries`: una regla repetida en cinco sitios es cinco sitios donde puede divergir.

## Decisión 3 — Qué pinta `/red`, como política declarada

**Default: el domicilio.** Un punto por organización, donde está su sede. La cobertura **no** se pinta como puntos.

**Por qué:** un grafo con una organización repetida en dieciséis comunas deja de ser legible, y el mapa dejaría de responder «quién hay aquí» para responder «quién dice llegar hasta aquí», que es otra pregunta.

**Lo que cuesta si está mal:** el mapa subrepresenta el alcance. Una consultora de Santiago que trabaja en Ñuble no aparece en Ñuble. Se corrige encendiendo la otra rama, que se implementa igual: realzar por cobertura al filtrar por territorio, sin mover el punto.

**Las dos ramas se implementan y se prueban.** Una política con una sola rama probada es una suposición disfrazada de opción.

## Decisión 4 — Qué devuelve el filtro territorial, como política declarada

**Default: domicilio ∪ cobertura, marcando cuál es cuál.**

**Por qué:** quien busca «quién puede ayudarme en Quirihue» quiere las dos, y ocultar las de cobertura convertiría el filtro en un directorio de sedes. Pero mezclarlas sin marca haría creer que hay más presencia local de la que hay.

**Lo que cuesta si está mal:** si sólo se quisiera presencia local, hoy sale de más y se distingue por la marca; el arreglo es filtrar, no recalcular.

## Decisión 5 — Quién LEE y quién ESCRIBE no son la misma respuesta

Quien puede editar la ficha de su organización (`organization.manage`). La cobertura es una afirmación **sobre uno mismo**, no una asignación: no la reparte la plataforma.

**Corregido al implementarlo (21-09-2026).** Esta ADR decía «RLS con FORCE, como el resto de las tablas de inquilino». Aplicar ese patrón por inercia habría roto lo único que la tabla existe para hacer: «¿quién opera en mi comuna?» son organizaciones AJENAS, y con `USING (organization_id = vt_current_org())` ese SELECT devuelve **cero filas y ningún error**. Medido saboteando la política en la suite: «se ven 0 de 2».

Así que las políticas van **partidas por operación**: `FOR SELECT USING (true)` —como `organization`, que es `0|0` por lo mismo— y `FOR INSERT` / `FOR DELETE` con `vt_current_org()`. Sin GRANT de UPDATE: una cobertura se declara o se retira.

`region` y `comuna` siguen sin RLS: son el catálogo del Estado, público y el mismo para todos.

## Lo que esta ADR NO hace

**No autoriza colaboración interregional.** El requisito que pide que cruzar un límite de ámbito requiera autorización dice, en su motivo, que autorizar cruzar un límite que no existe sería teatro. Con esto el límite **existe**; la autorización es el paso siguiente y tiene su propia decisión —quién la concede y por cuánto tiempo—. Su declaración sigue viva a propósito: nombrar aquí su identificador lo habría contado como hecho.

## Plan

1. Migración **0062**: la tabla, su RLS, sus índices y la vista de expansión.
2. API: leer y escribir la cobertura en la ficha propia; el filtro territorial de la decisión 4.
3. Front: la cobertura en la ficha; el realce en `/red`.
4. Pruebas **por los dos lados** de cada control, y una por cada rama de las decisiones 3 y 4.
5. Quitar la declaración de `VT-REQ-ARCH-002` —hecho con la 0062, que ya lo cita— y actualizar el motivo de las dos que quedan: decían «no existe modelo de región» y eso dejó de ser cierto.

## Cómo se comprueba que esto no es teatro

La puerta autoritativa ya cuenta tablas y guarda la huella RLS: una tabla nueva sin política se ve. Y el número de comunas y regiones está fijado a mano con trinquete, así que ampliar el catálogo exige escribir el motivo en el mismo commit.
