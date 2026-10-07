# ADR-042 — Row Level Security como defensa en profundidad

- **Estado:** Aceptado
- **Fecha:** 2026-08-17
- **Decisores:** Data Architect · Security Architect · Tech Lead
- **Origen:** Architecture Baseline V1.0 §30 y §74 (ADR 042)
- **Requisitos:** VT-SEC-TEN-001 · VT-SEC-TEN-004 · VT-SEC-VIS-001

## Contexto

El Policy Engine (ADR-027) autoriza en la aplicación. Pero la aplicación tiene errores: un `WHERE` omitido, un `join` que arrastra filas ajenas, un endpoint nuevo que olvida la aserción. Ninguna de esas equivocaciones puede terminar en una fuga entre organizaciones, porque eso es un bloqueador absoluto de liberación.

La RLS es la **segunda barrera**, no la primera. El Baseline es explícito: RLS como *defensa en profundidad*.

## Alternativas consideradas

| Alternativa | A favor | En contra | Descartada porque |
|---|---|---|---|
| Confiar sólo en la aplicación | Menos piezas | Un solo descuido produce la fuga | Riesgo inaceptable para un bloqueador absoluto |
| Vistas por tenant | Aísla sin RLS | Multiplica objetos y complica migraciones | No escala con muchos tenants |
| **RLS con contexto local a la transacción** | El motor deniega aunque la aplicación falle | Exige que el contexto se fije en cada transacción y que el rol no pueda saltárselo | **Elegida** |

## Decisión

Las tablas con datos de tenant llevan `ENABLE ROW LEVEL SECURITY` y `FORCE ROW LEVEL SECURITY`, con políticas que comparan `organization_id` contra el contexto de la transacción.

El contexto se fija con `set_config('vt.organization_id', $1, true)` — el tercer parámetro en `true` lo hace **local a la transacción**, de modo que no se filtra entre conexiones reutilizadas del pool.

Si el contexto **no** está fijado, `current_setting('vt.organization_id', true)` es `NULL` y la política **no** deja pasar ninguna fila. Fallo seguro por diseño.

El rol de ejecución de la aplicación **no** tiene `BYPASSRLS` (ver ADR-043).

## Consecuencias

**Positivas.** Para que ocurra una fuga tienen que fallar dos capas independientes. La garantía es del motor, no de la disciplina del equipo.

**Negativas.** Cualquier consulta sin contexto devuelve vacío, lo que puede parecer un error de datos. Se mitiga registrando de forma explícita el intento de consulta sin contexto. `FORCE ROW LEVEL SECURITY` aplica también al dueño de la tabla, lo que obliga a que las migraciones corran con un rol distinto.

## Verificación

`db/tests/cross-tenant.sql`, ejecutado en CI contra una base efímera con datos de dos organizaciones. Comprueba: lectura directa por identificador conocido, denegación sin contexto, imposibilidad de actualizar o borrar filas ajenas, e imposibilidad de insertar filas atribuidas a otra organización.

## Nota del 07-10-2026 — FORCE y las migraciones (#339, LEARN-061)

Este ADR dice que `FORCE` «obliga a que las migraciones corran con un rol
distinto», y ADR-043 hace a `vt_migrator` propietario de las tablas. Juntas, las
dos decisiones tienen una consecuencia que no estaba escrita: **el migrador
también queda sujeto a las políticas, y sin inquilino fijado ve 0 filas.** La
validación de una clave foránea es una consulta y pasa por ellas, así que
`ADD CONSTRAINT … FOREIGN KEY` y `VALIDATE CONSTRAINT` terminan con
`convalidated = true` aunque existan filas que la violan; y un `UPDATE` o un
`DELETE` de limpieza tocan 0 filas en silencio. Sólo miente la clave foránea:
índices únicos, `CHECK`, `NOT NULL` y `EXCLUDE` recorren la tabla y fallan con
ruido.

**Regla, desde la migración 0085:** toda migración que añada o valide una clave
foránea, o haga `UPDATE`, `DELETE` o `INSERT … SELECT`, lleva
`SET LOCAL row_security = off`, para que ver 0 filas sea un error y no un
silencio, y termina con una postcondición que aborta. `convalidated` no es
evidencia. La impone `scripts/check-migraciones-rls.mjs`, dentro de `pnpm gate`;
la excepción se escribe en la propia migración (`-- rls-no-aplica: <motivo>`).

Alcance medido sobre las migraciones anteriores: en #339 (5 de 159 claves se
añadieron sobre tablas ya forzadas; `0037` y `0046` señaladas; cero violaciones
en las bases locales `vt` y `vt_dev`; producción sin medir).
