# ADR-074 — Paginación: cuándo indexar y qué se promete sobre el total

**Fecha:** 2026-09-16 · **Estado:** aceptada · **Cierra:** #117 (B-01 y B-04)

## Contexto

#93 paginó cinco listados y #98 les puso desempate al `ORDER BY`, que era el defecto que sí producía datos incorrectos en pantalla. Al cerrar #98 quedaron vivas dos preguntas que no producen un dato incorrecto hoy, pero que el día que se manifiesten no se van a parecer a su causa:

- **B-01** — ninguno de los cinco listados tiene el índice compuesto que pediría un `ORDER BY … LIMIT/OFFSET`. Los nueve índices que creó la 0053 son de tablas **disjuntas** de las que paginan.
- **B-04** — en `READ COMMITTED`, el `count(*)` de `X-Total-Count` y la página son dos instantáneas distintas. Con escritura concurrente el total puede no cuadrar con lo que trae la página.

## Decisión 1 — No se crean índices de paginación todavía

Medido el 16-09-2026 contra `vt_dev`, con `EXPLAIN (ANALYZE, COSTS)` sobre las consultas reales de los servicios:

| tabla | filas | plan | tiempo | páginas leídas |
|---|---|---|---|---|
| `capability` | 65 | `Seq Scan` + `Sort` (top-N heapsort) | 0,17 ms | 3 |
| `knowledge_asset` | 40 | `Seq Scan` + `Sort` (quicksort) | 0,19 ms | 3 |
| `training_gap` | 0 | — | — | — |
| `internship_opportunity` | 0 | — | — | — |
| `funding_call` | 1 | — | — | — |

Las tablas enteras caben en **tres páginas de disco**. Un índice no puede mejorar eso: el planificador lo ignoraría y elegiría el mismo `Seq Scan`, porque leer tres páginas secuenciales es más barato que bajar por un árbol. Lo que sí haría el índice es cobrar en cada `INSERT` y en cada `UPDATE`, y ocupar sitio.

Es el mismo argumento que la 0053 escribió para no usar `CONCURRENTLY`, y sigue valiendo.

**Un índice que no se usa no es neutral: es coste sin contrapartida.** Crear los cinco «por si acaso» sería optimizar contra una medición que dice lo contrario.

### Cuándo revisar

No «cuando parezca lento» — para entonces ya lo fue para alguien. Se revisa cuando **cualquiera** de las cinco tablas pase de **5.000 filas**, que es el orden en que el planificador empieza a preferir un índice para un `ORDER BY … LIMIT` selectivo. La comprobación es una consulta, no un proyecto:

```sql
select relname, n_live_tup from pg_stat_user_tables
 where relname in ('capability','knowledge_asset','training_gap',
                   'internship_opportunity','funding_call')
 order by n_live_tup desc;
```

Al revisar, **medir primero con `EXPLAIN` y crear después**, en ese orden, y no al revés.

`capability` tiene además un problema que ningún índice resuelve: ordena por `o.legal_name`, columna de **otra** tabla. Eso obliga a materializar y ordenar el resultado del join. Si esa tabla crece, el arreglo no es un índice sino cambiar el orden a una columna propia, o desnormalizar el nombre — y eso es un cambio de producto, no de esquema.

## Decisión 2 — `X-Total-Count` se acepta como aproximado bajo escritura concurrente

No se sube el nivel de aislamiento a `REPEATABLE READ` en el camino de listado. Se **acepta por escrito** que el total puede no cuadrar con la página cuando alguien escribe a la vez, y se declara en el contrato.

Razones:

1. **El desajuste es de una fila y dura un instante.** Quien pagina ve «200 de 213» cuando ya son 214. La siguiente petición lo corrige. No hay decisión de nadie que dependa de esa diferencia.
2. **`REPEATABLE READ` tiene un precio real y peor:** los listados pasan a poder fallar con `could not serialize access`, un error que hoy no existe en esa ruta y que habría que traducir a algo que una persona entienda (regla de producto: los errores dicen qué pasó y qué hacer). Cambiar un desajuste invisible por un error visible es empeorar.
3. **Estos volúmenes no lo justifican:** ver la tabla de arriba.

Lo que no era defendible —y es lo que esta ADR corrige— es **no haberlo decidido**: que el comportamiento fuera un accidente del nivel de aislamiento por defecto en vez de una promesa escrita.

### Qué se promete, entonces

El total es **exacto en ausencia de escritura concurrente** y **aproximado** en su presencia. Nunca es una cota inferior de lo paginable ni una superior: es un conteo con los mismos filtros, tomado un instante antes o después de la página.

### Dónde NO queda escrito todavía, y por qué

Lo natural sería declararlo en `specs/001-vs01/contracts/openapi.yaml`, junto a
la cabecera. **No se hace, a propósito.** El contrato hoy no declara paginación
de ninguna forma, y eso no es un olvido: `scripts/check-paginacion.mjs:115-135`
lo comprueba y se pone **rojo si el contrato empieza a declararla**, con este
texto dentro:

> El día que el dueño elija forma y se escriba en el contrato —con su control de
> cambio—, esto se pondrá rojo, y lo correcto entonces es BORRAR esta
> comprobación, no invertirla.

Hay **dos** formas de paginar en uso —cabeceras en los cinco listados de #93,
`{data, meta}` en `admin.service.ts`— y cuál es la canónica no está decidido
(BI-P93-04, #71). Escribir `X-Total-Count` en el contrato ahora sería elegir por
el dueño y romper una puerta a la vez.

Así que la promesa vive, por ahora, en esta ADR y en el comentario que la cita
en los seis controladores que ponen la cabecera. **Cuando se unifique la forma y
se lleve al contrato, este párrafo caduca** y hay que borrar esa comprobación de
`check-paginacion.mjs`.

## Lo que esta ADR NO decide

- El **umbral small-N** de `/capabilities`, que es **P-16** y es decisión humana (#99). Que el total sea aproximado no tiene nada que ver con que un total de 1 identifique a una persona: son dos problemas distintos sobre el mismo número.
- Qué forma de paginación es la canónica —cabeceras o `{data, meta}`—, que sigue abierto (BI-P93-04, #71).
