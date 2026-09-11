# Reconciliar dos líneas de migraciones — 10-09-2026

`diseno/direccion-a` va por **44 migraciones**; `origin/main`, por **12**. No son
dos versiones de lo mismo: son dos líneas distintas que comparten las diez
primeras y divergen a partir de la `0011`.

Este documento es el paso 1 del plan de fusión: decidir qué pasa con cada
colisión **antes** de tocar git.

## Las dos colisiones

| nº | `origin/main` | `diseno/direccion-a` |
|----|---------------|----------------------|
| 0011 | `organization_r3.sql` — la ficha de organización | `membresia_de_su_organizacion.sql` — FK de seguridad |
| 0012 | `optimistic_lock_and_preferences.sql` | `proyectos.sql` |

Comparten número y no tienen nada que ver entre sí.

## Decisión, y lo que cuesta si estuvo mal

### `0011` — se conserva el nuestro, se rechaza el suyo

El nuestro **no es negociable**: es la clave foránea que garantiza que la
membresía activa pertenezca a la organización de la sesión. Su propio comentario
dice por qué existe — «sin esto, un par incoherente daba escritura sobre un
tenant ajeno sin capacidad de plataforma». Es un arreglo de escalada entre
inquilinos.

El suyo queda **superseded por la `0050`**, que hace lo mismo con tres
diferencias deliberadas:

- **No añade `name`.** `origin/main` la pone AL LADO de `legal_name` y rellena
  una con la otra. Dos nombres para la misma cosa es como empiezan los datos que
  se contradicen: el día que uno se edita y el otro no, ninguna pantalla sabe
  cuál enseñar.
- **La sigla admite 1–32 caracteres**, no 2–4. La suya rechazaría «UnACh», que
  tiene cinco. Un CHECK que rechaza siglas reales no protege nada.
- **Añade `email` y `website`**, que la suya no tiene, con validación de forma.

Lo que SÍ vale la pena de la suya y esta rama no tenía: el índice único sobre
`abbreviation` y el índice sobre `region`. Entran en la `0051`.

*Si esta decisión estuvo mal:* añadir `name` después es una migración de una
línea. Separar dos nombres que ya divergieron es limpieza de datos a mano.

### `0012` — se conserva el nuestro, se rechaza el suyo

El `0012` de `origin/main` y nuestra **`0048`** son la misma migración con dos
nombres. Columna por columna:

```
last_organization_id · last_used_at · version (×2)
```

No hay nada que reconciliar: es trabajo duplicado. Se rechaza el suyo y nuestro
`0012_proyectos.sql` conserva su número.

## Consecuencia para el repositorio: no hay que renumerar nada

Al rechazar los dos archivos de `origin/main`, las colisiones desaparecen. La
línea de esta rama sigue intacta del `0001` al `0050`, y la `0051` sólo añade lo
que valía la pena de la suya.

**Ninguna migración de esta rama cambia.** El sello sigue válido.

## Consecuencia para PRODUCCIÓN: esto sí es decisión del dueño

Y es la parte que no se resuelve con git.

La única base que tiene aplicados el `0011` y el `0012` de `origin/main` es
**producción** — la que hay detrás de Vercel y Railway. Ni la base de desarrollo
ni la de CI los han visto: las dos se construyen desde cero con la línea de esta
rama.

Sobre una base que aplicó el `0012` de `origin/main`, nuestra **`0048` FALLA**:
añade las mismas columnas y no lleva `IF NOT EXISTS`. Y nuestra `0050` chocaría
con el CHECK de sigla de su `0011`.

No se arregla con otra migración numerada, porque el orden es alfabético y la
`0051` correría DESPUÉS de las que fallan. Las salidas son dos:

1. **Reconstruir la base de producción** desde cero con las 44 migraciones. Es
   limpio y es lo que hacen CI y desarrollo todos los días. Cuesta los datos que
   haya. Hoy son de prueba; el día que no lo sean, esta puerta se cierra.
2. **Un guion de reconciliación previo**, fuera de la numeración, que deje esa
   base en el estado que la línea de esta rama espera: quitar las columnas y
   restricciones de su `0011` y su `0012`, y entonces aplicar de la `0011`
   nuestra en adelante.

**No se elige aquí.** Depende de si esa base tiene datos que alguien quiera
conservar, y eso lo sabe el dueño. Lo que sí se deja escrito es que la fusión
del repositorio **no migra ninguna base**: son dos operaciones, y la segunda no
la hace git.
