---
id: LEARN-061
date: 2026-10-05
task: "Diseño de la segunda barrera de la necesidad (#335) y su ataque en modo CONTRA: una clave foránea añadida como vt_migrator quedó validada con una fila que la violaba"
component: "db/migrations, scripts/migrar.mjs, rol vt_migrator, FORCE ROW LEVEL SECURITY"
type: RULE
memory: falla
title: "Bajo RLS forzada, el migrador valida una clave foránea sin ver las filas: convalidated no es evidencia"
status: ACTIVE
confidence: HIGH
tags:
  - rls
  - migraciones
  - postgres
  - claves-foraneas
  - falso-verde
  - multi-tenant
symptoms:
  - "ALTER TABLE … ADD CONSTRAINT … FOREIGN KEY termina sin error en una migración y hay filas que violan la clave"
  - "pg_constraint.convalidated es true y una consulta como superusuario encuentra filas huérfanas o cruzadas entre organizaciones"
  - "un UPDATE o DELETE de limpieza dentro de una migración dice UPDATE 0 en una base con historia"
  - "un SELECT de comprobación previa dentro de una migración devuelve 0 filas"
  - "REVOKE emite «no privileges could be revoked» y la migración sale con 0"
references:
  - "file:docs/datos/MODELO_REAL_2026-10-03/DISENO_335_SEGUNDA_BARRERA.md"
  - "file:docs/datos/MODELO_REAL_2026-10-03/consulta-fk-violadas.sql"
  - "file:db/migrations/0037_candidato_solo_de_desafio_enviado.sql"
  - "file:scripts/migrar.mjs"
supersedes: []
relations:
  related_to:
    - LEARN-040
    - LEARN-007
    - LEARN-053
---

# Bajo RLS forzada, el migrador valida una clave foránea sin ver las filas: convalidated no es evidencia

## Observation

`vt_migrator` es dueño de las tablas y, por `FORCE ROW LEVEL SECURITY`, está
sujeto a sus políticas. Sin inquilino fijado ve 0 filas. La validación de una
clave foránea es una consulta SQL y pasa por las políticas, así que
`ADD CONSTRAINT … FOREIGN KEY` y `VALIDATE CONSTRAINT` terminan bien aunque la
tabla tenga filas que violan la clave.

## Evidence

- Reproducido dos veces, por el autor del diseño y por un `qa` en modo CONTRA,
  en bases desechables con PostgreSQL 18.6: con un desafío de una organización
  apuntando a la necesidad de otra ya dentro de la tabla, la clave añadida como
  `vt_migrator` queda `convalidated = t`; la misma clave como superusuario
  falla con 23503 nombrando la fila.
- Pasa también con una clave simple y una fila huérfana, no sólo con claves
  compuestas. Fijar «un» inquilino no lo arregla: con el de un lado falla, con
  el del otro pasa en falso.
- Índices únicos, `CHECK`, `NOT NULL` y `EXCLUDE` los comprueba el motor
  recorriendo la tabla y fallan con ruido (medidos los cinco).
- `SET LOCAL row_security = off` como `vt_migrator` convierte el falso verde
  en error: «query would be affected by row-level security policy».
- Alcance: de 159 claves foráneas, 5 se añadieron sobre tablas ya forzadas sin
  fijar inquilino; una puede haber quedado validada en falso
  (`match_candidate_desafio_enviado`, 0037). En las bases locales `vt` y
  `vt_dev` el supervisor midió cero violaciones. Producción, sin medir (#339).
- De la misma familia: un `REVOKE` sobre una tabla que no es del migrador emite
  sólo un aviso y el guion sale con 0.

## Lesson

En este esquema, «la migración aplicó sin error» no dice que el dato cumpla la
restricción: dice que el migrador no vio nada que la incumpliera, y no ve nada.
Lo mismo vale para cualquier `SELECT`, `UPDATE` o `DELETE` de datos escrito en
una migración. La puerta no lo detecta porque aplica sobre una base vacía.

## Rule

Toda migración que lea o toque filas de una tabla con RLS forzada lleva
`SET LOCAL row_security = off`, para que ver 0 filas sea un error. Para validar
una clave: transacción con ese `SET LOCAL`, bloqueo, `NO FORCE` en las tablas
implicadas, `ADD CONSTRAINT`, `FORCE`, y una postcondición que aborte. Cada
paso termina comprobando el dato o el privilegio (`has_table_privilege`,
`has_column_privilege`), nunca `convalidated` ni la ausencia de error.

## Confidence Justification

Alta: dos reproducciones independientes con órdenes y salidas guardadas, y el
contraste con el superusuario y con los otros tipos de restricción.

## Invalidation Criteria

Si las migraciones pasaran a correr con un rol no sujeto a RLS (lo que ADR-042
dice y ADR-043 no hace), la validación volvería a ser real y la regla del
`SET LOCAL` sobraría.
