# Documentación técnica — VinculaTerritorio

Punto de entrada. La arquitectura AS-IS vive en [`architecture/`](architecture/README.md): se lee por diagramas, lo mecánico se genera desde el código y el catálogo, y una puerta (`node scripts/check-docs-arquitectura.mjs`) dice si la documentación representa el código.

| Quiero entender… | Voy a… |
|---|---|
| **Agent Learning Loop (L4)** — ciclos autónomos que capturan lecciones y las reutilizan | [**agent-memory/**](agent-memory/README.md) · ciclos OBSERVE→RETRIEVE→PLAN→EXECUTE→VERIFY→LEARN, harness congelado, 10+ lecciones activas, run receipts auditados |
| el estado y la cobertura de esta documentación | [00 — estado](architecture/00-status.md) |
| el sistema y sus integraciones | [01 — contexto](architecture/01-system-context.md) |
| las aplicaciones y sus componentes | [02 — contenedores](architecture/02-containers.md) |
| las entidades de negocio (≠ tablas) | [03 — dominio](architecture/03-domain-model.md) |
| la base en conjunto | [04 — atlas](architecture/04-data-atlas.md) |
| un bloque de tablas (MER) | [05 — núcleo](architecture/05-clusters-core.md) · [06 — dominio](architecture/06-clusters-domain.md) |
| el MR, las aristas y la ficha de una tabla | [generated/ATLAS.md](architecture/generated/ATLAS.md) |
| quién ve qué en la base | [07 — RLS](architecture/07-rls-security.md) |
| cómo se entra / quién puede qué | [08 — authn/authz](architecture/08-auth-authz.md) |
| la API y su contrato | [09 — API](architecture/09-api-endpoints.md) · [inventario de rutas](architecture/generated/INVENTARIO.md) |
| un caso de uso hasta la fila | [10 — flujos](architecture/10-flows.md) |
| el front | [11 — frontend](architecture/11-frontend.md) |
| qué no coincide con lo escrito | [DOC-DRIFT](architecture/DOC-DRIFT.md) |
| por qué se decidió así | [adr/](adr/README.md) |
| operaciones y despliegue | [operaciones/](operaciones/) |
| modelo destilado (puede estar STALE) | [`../data/`](../data/) |

**Fuente de verdad:** código + `db/migrations/` + catálogo de PostgreSQL. No `definicion/` (congelado, sólo lectura) ni documentos que citen `vinculaterritorio-repo/` sin contrastar.
