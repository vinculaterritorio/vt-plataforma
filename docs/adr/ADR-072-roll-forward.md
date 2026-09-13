# ADR-072 — El esquema sólo avanza: roll-forward, y las migraciones se sellan

- **Estado:** Aceptado
- **Fecha:** 2026-09-06
- **Decisores:** Backend/Datos
- **Requisitos:** VT-NFR-DEP-003 («disponer de rollback o roll-forward seguro»)
- **Relacionados:** ADR-043 (ni migrador ni runtime son superusuario) · `scripts/check-migraciones-selladas.mjs` · `apps/api/src/migraciones-ordenadas.test.ts`

## Contexto

El requisito pide «rollback o roll-forward seguro», con la o inclusiva, y hasta
hoy no había ninguno de los dos escrito como decisión. Las migraciones no traen
vuelta atrás —no hay archivos `down`— y eso estaba así por costumbre, no por
haberlo decidido.

La costumbre acertaba. Lo que faltaba era decirlo y, sobre todo, **sostenerlo con
un control**, porque la parte peligrosa no es la que se ve.

## Decisión

**El esquema sólo avanza.** No hay vuelta atrás de una migración; lo que corrige
una migración es otra migración.

**Y una migración, una vez en el repositorio, no se reescribe.** Lo impone
`scripts/check-migraciones-selladas.mjs`, un paso más de la puerta: cada archivo
de `db/migrations` lleva su sello en `db/migrations/SELLOS.txt`, y la puerta se
pone roja si uno cambia, si desaparece, o si hay uno nuevo sin sellar.

## Por qué no hay `down`

Una vuelta atrás de esquema con datos vivos casi nunca es segura, y el caso
típico lo explica solo: la migración añadió una columna `NOT NULL` y se llenó con
datos reales. El `down` la borra. Los datos no vuelven —ni siquiera están en otro
sitio—, así que «deshacer» es en realidad «perder», y el nombre esconde
exactamente lo que hay que decidir a conciencia.

Escribir `down` que nunca se ejecutan es peor que no tenerlos: dan la sensación
de que existe una salida, y esa sensación se cobra en el peor momento posible,
que es cuando algo ya se rompió.

## Por qué el sello, y por qué era un agujero real

La puerta reconstruye la base **desde cero** en cada corrida. Eso es una
fortaleza, y esconde un agujero: si alguien edita `0012_proyectos.sql`, la puerta
sigue en verde —claro, la base nueva sale con el contenido nuevo—.

Lo que no sale igual es **cualquier base que ya tuviera aplicada la versión
vieja**: la del desarrollador, la de preproducción y, el día que exista, la de
producción. El esquema de dos entornos diverge en silencio y no hay forma de
notarlo hasta que una consulta falla en uno y no en el otro.

Con el sello, editar una migración aplicada deja de ser un descuido posible y
pasa a ser una decisión que hay que escribir: volver a sellar exige explicar en
el commit por qué ninguna base tenía la versión anterior.

## El sello se calcula con `git ls-files -s`, no con un hash del disco

Es la misma lección que el congelado de la aceptación en la fábrica, y aquí es un
caso vivo: los archivos de este repositorio están en CRLF en el árbol de trabajo
y en LF en el índice. Un hash del disco **no coincide entre Windows y Linux**, así
que sellar el disco pondría la puerta roja en todos los PR legítimos —y, peor,
enseñaría a ignorar ese paso—.

`git ls-files -s` devuelve el SHA del blob en el índice, que git normaliza: el
mismo número en las dos plataformas y en CI.

## Lo que esto NO resuelve

- **No hay despliegue todavía**, así que la estrategia está escrita y probada
  contra la puerta, no contra un incidente real. Cuando exista, el
  procedimiento de vuelta atrás de una VERSIÓN de la aplicación (que sí es
  reversible) es otra cosa y no está escrito aquí.
- **Una migración destructiva sigue siendo destructiva.** El sello impide
  reescribirla, no impide escribirla. Lo que protege contra eso es la revisión.
- El control mira el repositorio, **no las bases**: no sabe qué migraciones tiene
  aplicadas cada entorno. Saberlo exige una tabla de migraciones aplicadas, que
  hoy no existe —las aplica un guion con un glob— y que es el siguiente paso
  natural el día que haya más de un entorno vivo.

## Consecuencias

Añadir una migración pasa a tener dos gestos en vez de uno:

    git add db/migrations/00NN_lo_que_sea.sql
    node scripts/check-migraciones-selladas.mjs --sellar

Olvidarlo no rompe nada silenciosamente: la puerta lo dice, y dice cómo.
