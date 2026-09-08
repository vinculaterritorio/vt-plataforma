# ADR-073 · Las tablas de servicio se purgan solas, colgadas del tráfico

- **Fecha:** 2026-09-07
- **Estado:** aceptada
- **Sustituye a:** nada. **Corrige:** los comentarios de las migraciones 0041 y
  0042, que quedaron desfasados y **no se pueden editar** (ver más abajo).

## El problema

Dos tablas no guardan hechos del dominio, sino estado de servicio, y las dos se
escribían sin que nadie las vaciara nunca:

| Tabla | Entra | Salía |
|---|---|---|
| `rate_limit_counter` (0042) | una fila por identidad y por **minuto** | nada |
| `idempotency_record` (0041) | una fila por **cada POST** del sistema | nada |

Las dos migraciones lo dejaron escrito y las dos lo dejaron para después. 0042:
«la purga, cuando llegue, será un DELETE barato». 0041: «`expires_at` lo dice y
no hay proceso que las borre». Una revisión adversarial señaló lo que eso
significa en números: cien personas trabajando ocho horas dejan **48.000 filas
al día** sólo en el contador, en el camino de toda petición autenticada.

`expires_at` sin purga significa «esta fila deja de valer», no «esta fila deja de
ocupar». Son cosas distintas y sólo se parecen en el papel.

## La decisión

**Cada tabla se purga a sí misma, dentro de la operación que la hace crecer.**
No hay proceso programado, no hay cron y no hay servicio aparte.

- `rate_limit_counter`: al **abrir** una ventana nueva —y sólo entonces: se sabe
  porque el `INSERT` devolvió `hits = 1`— se borran las ventanas anteriores de
  esa misma identidad. Es O(1), va por la clave primaria y ocurre una vez por
  minuto y por persona, no en cada petición.
- `idempotency_record`: al crear una **reserva nueva** se borran hasta
  `PURGA_POR_RESERVA` (50) filas ya caducadas, con `ORDER BY expires_at`,
  `FOR UPDATE SKIP LOCKED` y `LIMIT`. Entra una y salen hasta cincuenta, así que
  converge por muy atrasada que vaya la tabla.

## Por qué no un proceso aparte

Un barrido programado es otra cosa que desplegar, otra que vigilar y otra que se
cae en silencio —y cuando se cae, lo que se ve es exactamente lo que se veía
antes de este ADR: una tabla que crece—. Colgado del tráfico, se ejecuta cuando
la tabla crece y no se ejecuta cuando no crece, que es justo la forma que tiene
el problema.

El precio es que el borrado va dentro de la petición de alguien. De ahí el
`LIMIT`: sin él, la primera reserva de un lunes arrastraría el borrado de todo un
fin de semana dentro de la espera de una persona.

## Lo que esto NO resuelve

**RLS acota la purga a la organización que llama.** Cada una limpia la suya. Una
organización que deje de usar el sistema conserva sus filas hasta que vuelva:
**no crecen** —dejaron de entrar, y las que hay caducan igual—, pero ahí siguen
ocupando. Limpiarlas es trabajo del motor con una tarea programada del propio
PostgreSQL, no de una petición HTTP de otra organización. Queda anotado; hoy no
hace falta.

## Por qué esto está en un ADR y no en las migraciones

Los comentarios de 0041 y 0042 siguen diciendo que la purga no existe, y **son
falsos desde hoy**. No se corrigen porque las dos migraciones están **selladas**
(`db/migrations/SELLOS.txt`, `scripts/check-migraciones-selladas.mjs`): una
migración que ya corrió no cambia, ni siquiera en un comentario, porque el sello
no distingue un comentario de un `DROP TABLE` y esa es exactamente su virtud.

El coste de esta decisión, si está equivocada: alguien lee 0041, cree que no hay
purga y escribe una segunda. Contra eso está este ADR y están los comentarios de
`limite-de-peticiones.middleware.ts` y `idempotencia.interceptor.ts`, que es
donde vive el código que la hace.

## Cómo se comprueba

Seis pruebas, todas por los dos lados, y las seis se verificaron **rompiendo el
control y viéndolas ponerse rojas**:

| Sabotaje | Quién lo caza |
|---|---|
| quitar el `DELETE` del contador | «al abrirse la ventana nueva, la vieja se borra» |
| quitarle el filtro de sujeto | «y no se lleva por delante las de otra identidad» |
| no llamar a `purgarCaducadas` | «una reserva nueva se lleva las que ya caducaron» |
| purgar también lo vivo (`now() + 24h`) | «pero NO toca las que siguen vivas» |
| quitar el `LIMIT` | «el borrado está acotado» |

El cuarto es el que importa de verdad: un `<` que se convierte en «lo de las
próximas 24 horas» **apaga la idempotencia entera** y deja verdes todas las demás
pruebas de purga, porque borrar de más se parece mucho a borrar bien.
