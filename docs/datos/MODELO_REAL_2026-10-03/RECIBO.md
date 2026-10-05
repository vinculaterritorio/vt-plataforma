# Recibo — modelo de datos real, de la necesidad hacia afuera (#298)

| | |
|---|---|
| Fecha | 03-10-2026 |
| Árbol | `main` en `e0afd12` |
| Base medida | `vt_modelo_298`, creada vacía y con las 67 de 67 migraciones de `db/migrations` aplicadas en orden de nombre (PostgreSQL 18.6, contenedor `vt_postgres`) |
| Alcance | Sólo lectura. No se cambió código, migraciones ni datos. Los experimentos van en una transacción que termina en `ROLLBACK` (0 filas después) |

## Cómo se repite

```bash
D=docs/datos/MODELO_REAL_2026-10-03
bash $D/construir-base.sh                                   # base vacía + migraciones
docker exec -i vt_postgres psql -U postgres -d vt_modelo_298 -X -f - < $D/consultas.sql
docker exec -i vt_postgres psql -U postgres -d vt_modelo_298 -X -f - < $D/experimentos.sql
node $D/generar.mjs                                         # MER_REAL.md y MR_REAL.md
bash $D/construir-base.sh --borrar                          # deja el entorno como estaba
```

Las salidas de esta corrida están en `salida-consultas.txt` y `salida-experimentos.txt`.

## Cobertura, con denominador

| Qué | Medido | De |
|---|---|---|
| Migraciones aplicadas sobre base vacía | 67 | 67 |
| Tablas con ficha en `MR_REAL.md` (el generador falla si falta una) | 73 | 73 |
| Tablas con distancia a `need` calculada | 73 | 73 (70 con camino, 3 sin ninguna clave foránea) |
| Claves foráneas recorridas | 159 | 159 |
| Tablas con `organization_id` revisadas por RLS | 38 | 38 |
| Claves entre tablas con tenant, clasificadas simple o compuesta | 25 | 25 |
| Esquemas que no son del sistema | 1 (`public`) | 1 |
| Casos del motor ejecutados | 13 (11 acepta, 2 rechaza) más un control | — |
| Catálogo local `vt` comparado con la base limpia | 73 tablas idénticas; mismas cifras de claves, RLS, políticas y CHECK | — |

## Los tres modelos que se compararon

| Modelo | Fuente leída |
|---|---|
| Pretendido | `specs/001-vs01/spec.md`, `data/modelo-logico.md`, `data/roles.md`, `data/preguntas-negocio.md`, `data/metricas.md`, `gobernanza/PROMPT_NUBLE.md`, `gobernanza/PREGUNTAS_ABIERTAS.md` |
| Declarado | `docs/architecture/03-domain-model.md`, `04-data-atlas.md`, `DOC-DRIFT.md`, `generated/summary.json` |
| Real | catálogo de `vt_modelo_298`; código en `apps/api/src/modules/needs`, `modules/challenges` y `guards/policy.guard.ts` para saber qué regla cuida el API |

## NO MEDIDO

- **Producción.** Ni el esquema ni los datos. El agente no accede a producción (`docs/datos/consultas-produccion.sql` lo fija). Para medirla, el dueño corre `consultas.sql` en sólo lectura: `ssh vt-pg 'psql "${DATABASE_URL%/*}/vt" -X -f -' < docs/datos/MODELO_REAL_2026-10-03/consultas.sql`. **`experimentos.sql` no se corre nunca en producción**: aunque revierte, escribe dentro de la transacción.
- **Los datos reales de las necesidades.** Sólo agregados de la base local (28 necesidades, todas en `draft`, 0 con `commune_cut`). La cifra de producción citada en B-05 es de L-174, no de esta corrida.
- **`definicion/` módulo por módulo.** Se leyó lo que cita la spec sobre la necesidad; no se recorrieron los 367 requisitos ni el catálogo de entidades de los 13 módulos.
- **Caminos por HTTP.** Que el API impide lo que el motor acepta (B-03, B-07) se dedujo leyendo el código, no atacando la ruta. No se corrió ninguna suite: ni `pnpm gate` ni `pnpm e2e`.
- **Cómo lee otra organización un desafío publicado** (B-08): `challenge` tiene una sola política de tenant; el mecanismo de lectura cruzada no se trazó.
- **`file_asset.need_id` entre tenants.** Tiene la misma forma que `challenge.need_id` (Q12), pero el caso no se ejecutó.
- **Rendimiento.** Las 92 claves sin índice son un dato de catálogo; no se midió ningún plan de consulta.
- **Los cinco clústeres que no tocan la necesidad** (formación, prácticas, financiamiento, conocimiento, indicadores) tienen ficha en el MR, pero no se dictaminó su modelo.

## Observado de paso

- `pnpm docs:check` sale con 1 por un endpoint citado en `docs/architecture/00-status.md` que no existe en el código (`GET /api/v1/auth/login/google`, #287). Es anterior a esta issue y no se tocó.
- `pnpm memoria buscar "#298"` devolvió NO_RECUERDO (63 de 63 nodos leídos). La lección más cercana fue LEARN-048 (un esquema fuera de `public` escapa a los controles de RLS); por eso Q01 enumera los esquemas antes de medir nada.
