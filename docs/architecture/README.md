# Arquitectura AS-IS — VinculaTerritorio

**Estado documental:** `REVIEWABLE` (lo calcula `node scripts/check-docs-arquitectura.mjs`; detalle en [00](00-status.md)). **Base de las cifras:** `vt_dev` local, 23-09-2026.

Se lee por diagramas. Cada diagrama responde una pregunta, tiene ≤ 12 nodos y termina en una tabla de hechos con su fuente. Lo mecánico (listas de rutas, tablas, FK, políticas, fichas) se **genera**; lo que explica se **cura**.

## Quiero entender…

| Letra | Tema | Documento |
|---|---|---|
| A | visión general, estado y cobertura | [00 — estado](00-status.md) |
| B | el sistema y sus externos | [01 — contexto e integraciones](01-system-context.md) |
| C | las piezas desplegables y los componentes de la API | [02 — contenedores y componentes](02-containers.md) |
| D | las entidades de negocio (≠ tablas ≠ DTO) | [03 — dominio](03-domain-model.md) |
| E | el modelo conceptual (MER) | [05 — núcleo D01–D03](05-clusters-core.md) · [06 — dominio D04–D12](06-clusters-domain.md) |
| F | el modelo relacional (MR) y las aristas | [`generated/ATLAS.md`](generated/ATLAS.md) (lienzos B y C) |
| G | el esquema físico completo | [04 — atlas](04-data-atlas.md) · `generated/db-inventory.json` |
| H | qué significa cada tabla (diccionario compacto) | [`generated/ATLAS.md`](generated/ATLAS.md) (lienzo D, una ficha por tabla) |
| I | quién ve qué en la base (RLS) | [07 — RLS, roles, auditoría](07-rls-security.md) |
| J | cómo se entra | [08 §A — autenticación](08-auth-authz.md) |
| K | quién puede hacer qué | [08 §C — autorización](08-auth-authz.md) |
| L | la API y su contrato | [09 — API](09-api-endpoints.md) · [`generated/INVENTARIO.md`](generated/INVENTARIO.md) |
| M | el front | [11 — frontend](11-frontend.md) |
| N | integraciones externas | [01 § integraciones](01-system-context.md) |
| O | un caso de uso hasta la fila | [10 — flujos y D-CADENA](10-flows.md) |
| P | qué deja rastro | [07 § auditoría](07-rls-security.md) · [10 § escrituras sin audit](10-flows.md) |
| Q | cómo evolucionó el esquema | [04 § evolución](04-data-atlas.md) |
| R | qué no coincide con lo escrito | [DOC-DRIFT](DOC-DRIFT.md) |
| S | cuánto está cubierto | [00 § inventario](00-status.md) |
| T | por dónde puede servirse un dato fijo o simulado fuera de las pruebas | [DATOS-SIMULADOS](DATOS-SIMULADOS.md) (tabla generada de `scripts/caminos-simulados.registro.json`; la comprueba `scripts/check-caminos-simulados.mjs`) |

## Recorrer en las dos direcciones

- **Negocio → fila:** [03](03-domain-model.md) (entidad) → [10](10-flows.md) (ruta, handler, servicio, tabla, auditoría) → ficha de la tabla en `generated/ATLAS.md`.
- **Fila → caso de uso:** ficha de la tabla en `generated/ATLAS.md` (`ESCRIBEN`, `LEEN`, `PÁGINAS`) → ruta en `generated/INVENTARIO.md` (archivo:línea) → página en [11](11-frontend.md).

## Generado vs curado

| Generado (no editar a mano) | Curado |
|---|---|
| `generated/summary.json`, `INVENTARIO.md`, `ATLAS.md`, `*-inventory.json`, `traceability.json` | `00`–`11`, `DOC-DRIFT.md`, `clusters.json` (asignación de tablas a clústeres) |

```bash
node scripts/inventario-arquitectura.mjs      # regenera generated/ desde código, migraciones y catálogo
node scripts/check-docs-arquitectura.mjs      # puerta: links, endpoints, FK, nulabilidad, ≤12 nodos → estado
```

Para otra base: `VT_INV_PSQL="psql <url> -At" node scripts/inventario-arquitectura.mjs`.

## Gramática visual

| Clase | Uso |
|---|---|
| núcleo | identidad, organización, membresía, sesión |
| dominio | tablas y entidades de negocio |
| puente | tabla N:M (PK compuesta sólo de FK); sólo en el MR |
| catálogo | listas de referencia (territorio, taxonomías) |
| plataforma | auditoría, archivos, idempotencia, límite, recibos |
| externo | sistema fuera del repositorio, o tabla de otro clúster |

Flecha sólida = FK NOT NULL; punteada = FK nulable. En MR y D00 la flecha significa «tiene FK hacia» y el padre queda arriba.
