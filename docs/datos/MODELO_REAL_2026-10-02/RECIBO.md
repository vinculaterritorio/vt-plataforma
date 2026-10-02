# Recibo — veredicto del modelo de datos real (#298)

**Fecha:** 02-10-2026 · **Rol:** BI/datos · **Épica:** EP-3 (#306)

## Qué se midió y dónde

| | |
|---|---|
| Base | `vt` en el contenedor local `vt_postgres` (`127.0.0.1:55432`), PostgreSQL 18.6 |
| Modo | Sólo lectura: sesión con `default_transaction_read_only=on` (Q01 lo imprime). Sólo `SELECT` y catálogo. Ni DDL ni DML |
| Rol | `postgres` del contenedor: los recuentos no pasan por RLS |
| Hora | Q01: 2026-10-02 11:20 (Santiago) |
| Código | Árbol de la rama, partiendo de `main` `698c4c5` |
| Producción | **No se consultó** |

**La base estaba viva mientras se medía.** Entre dos corridas separadas por minutos, `audit_event` pasó de 88 a 92 filas y `ai_suggestion` de 16 a 21: otra sesión usaba la aplicación. Las cifras son una foto; `consultas.salida.txt` y los tres ficheros generados son de la misma hora.

## Cobertura

| Denominador | Medido | Cubierto |
|---|---|---|
| Tablas de `public` | 73 (Q02) | **73 de 73** con propósito, claves, RLS, filas, quién escribe y lee, y veredicto |
| Vistas | 3 | 3 de 3 |
| Claves foráneas | 159 | 159 en `MR_REAL.md`; las 6 que tocan `need`, una a una en `MER_REAL.md` §2 |
| Políticas RLS | 65 | 65 (Q05 y `MR_REAL.md`) |
| Migraciones | 67 ficheros en `db/migrations/` | 67 recibos (Q33); 0 objetos esperados ausentes y 0 sin migración (`summary.json` → `migrations`) |

El número de tablas que pide la épica («73 de 73») coincide con el medido hoy.

Veredictos — tablas: 38 correctas, 32 con reparo, 2 sin uso, 1 de legado. Vistas: 2 correctas, 1 sin uso.

## Comprobaciones ejecutadas

| Orden | Salida |
|---|---|
| `pnpm docs:inventario` | 0 — ninguna cifra de base de datos cambió respecto de lo versionado; sólo `generated_at` y `referenced_in_tests` (196 → 200) |
| `pnpm docs:check` | 0 — `REVIEWABLE`, 0 fallos duros, 0 avisos; 73 de 73 tablas citadas en la documentación curada |
| `psql … < consultas.sql` (39 consultas, `ON_ERROR_STOP=1`) | 0 |
| `node docs/datos/MODELO_REAL_2026-10-02/generar.mjs` | 0 — 73 de 73 y 3 de 3 |
| `node docs/datos/MODELO_REAL_2026-10-02/generar.mjs --comprobar` | 0 — lo escrito coincide con el catálogo y con el recuento de ese momento |
| `node scripts/check-trazabilidad.mjs` | 0 |

`pnpm verify`, `pnpm gate` y `pnpm e2e` **no se corrieron**: los corre el supervisor.

`generar.mjs --comprobar` compara también el número de filas. Sobre una base en uso dará desfase en cuanto alguien escriba; eso no es un fallo del documento sino el paso del tiempo. Para repetir: regenerar.

## Qué es generado y qué es curado

| Fichero | Origen |
|---|---|
| `MER_REAL.md`, `MR_REAL.md`, `INVENTARIO_TABLAS.md` | Generados por `generar.mjs` desde el catálogo, el recuento y el código |
| `consultas.salida.txt` | Salida literal de `consultas.sql` |
| `tablas.json` | Curado: propósito, veredicto, reparo e issue por tabla. El generador falla si falta o sobra una |
| `VEREDICTO.md`, `BRECHAS.md`, este recibo | Curados; cada cifra remite a una consulta o a un fichero:línea |

## NO MEDIDO

1. **Producción.** Ni tablas, ni políticas, ni filas, ni recibos. Las dos cifras de producción que aparecen en `BRECHAS.md` (BR-01) vienen de un comentario de #296 y están rotuladas. `CLAUDE.md:72` sigue diciendo «69 tablas + 2 vistas · 46 con FORCE» para producción: no se pudo confirmar ni desmentir (DD-002).
2. **Los datos de 47 tablas.** Están vacías en esta base (Q39). Para ellas el veredicto es sobre la estructura. En particular, la comprobación de inquilino cruzado (Q18) sólo tuvo filas en 3 de 17 relaciones, y toda la cadena de matching (`match_candidate`, `collaboration_invitation`, `capability`, `project`) está en cero (Q35).
3. **La dispersión del territorio en texto libre.** En esta base no queda ninguna necesidad con texto sin código (Q11), así que Q12 y Q13 salen vacías. El defecto se demuestra por estructura y por código, no por datos locales.
4. **BR-02 en ejecución.** Que otra organización no puede leer un desafío publicado ni una invitación se dedujo de las políticas del catálogo y del código; no se probó con dos sesiones.
5. **Aislamiento bajo el rol de la aplicación.** Se consultó como `postgres`. No se repitieron las pruebas de RLS bajo `vt_app_runtime`.
6. **El modelo pretendido completo.** Se contrastó contra `data/modelo-logico.md` y `specs/001-vs01/data-model.md` (brechas B-01 a B-09). El catálogo de entidades por módulo de `definicion/` (ANX-08, hoja de cálculo) no se leyó.
7. **Validez de los diagramas.** Los `erDiagram` de `MER_REAL.md` no se pasaron por un analizador de Mermaid (no hay uno instalado en el repositorio). Usan las mismas formas que los de `docs/architecture/`.
8. **Rendimiento.** BR-12 cuenta índices ausentes; no se midió ningún plan de consulta ni tiempo.
9. **Calidad del contenido.** No se leyó el texto de ninguna necesidad ni dato personal alguno; sólo recuentos y estructura.

## Límites del método

- **Quién escribe y quién lee** sale de una búsqueda estática de `INSERT INTO`, `UPDATE … SET`, `DELETE FROM`, `FROM` y `JOIN` en 172 ficheros de `apps/api/src` y `packages/*/src` que no son de prueba. No ve SQL cuyo nombre de tabla se arma en ejecución (por ejemplo la exportación de la organización, que recorre una lista de tablas) ni tablas en una lista separada por comas tras `FROM`. Por eso `schema_migration` aparece sin escritor: la escribe `scripts/migrar.mjs`, fuera de lo buscado.
- **«Sin uso»** significa que esa búsqueda y el grafo de rutas de `docs/architecture/generated/traceability.json` no encuentran ni lector ni escritor. No es una prueba de ejecución.
- **Los saltos desde `need`** se cuentan sin dirección sobre claves foráneas. Casi todo queda a dos saltos por `organization` y `vt_identity`; no mide cercanía de negocio.

## No se hizo, a propósito

- No se tocó código de `apps/` ni `packages/`, ni migraciones. Los defectos se describen (por ejemplo `match.service.ts:526-528`).
- No se contestó ninguna decisión del dueño (#281, #282, #283, #300, ecosistema ≡ región, rechazar territorio sin comuna): se enuncia la consecuencia de cada opción.
- No se corrigió la prosa atrasada de `docs/architecture/` (BR-15) ni `CLAUDE.md`.
- No se creó ni comentó ni cerró ningún issue. Los reparos «sin issue» quedan propuestos en `BRECHAS.md`.
- No se dio de alta un recibo en `docs/agent-memory/runs/` ni una lección: queda para quien integre.
