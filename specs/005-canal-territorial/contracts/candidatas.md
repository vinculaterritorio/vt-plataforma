# Contrato: candidatas a fusionar

**Feature**: Canal territorial de ingesta · sirve a US3 y a FR-008 (Q3=A) · spec: [../spec.md](../spec.md)

Una fila del archivo que coincide en comuna y sector con un borrador existente queda como **candidata a fusionar**: no se creó un segundo borrador y una persona decide si era la misma necesidad.

## GET /canal-territorial/candidatas

Candidatas `pendientes` con su contexto: fila cruda (columnas del formulario), el borrador existente (`candidata_de`) con título, sector, comuna y fecha, y el lote del que vienen. Sólo para la organización con mandato; para los demás, 404 indistinguible.

**Sólo de lotes aplicados** (#470). La candidata de un ensayo no tiene nada que fusionar —su fila no se cargó— y se lee en el informe del lote (`GET /canal-territorial/imports/:id`). Como lo normal es ensayar y después aplicar el mismo archivo, sin este filtro cada candidata real salía dos veces en la cola.

## POST /canal-territorial/candidatas/:id

**Request**: `{ "resolucion": "fusionar" | "descartar" }`

| Resolución | Efecto |
|---|---|
| `fusionar` | la candidata queda `fusionada` vinculada a `candidata_de`: nada se copia ni se borra; quien valida enriquece el borrador existente por el camino ordinario de edición (sólo en `draft`) |
| `descartar` | la candidata queda `descartada`; si la fila era una necesidad distinta, se ingresa a mano por el formulario |

**Errores**: 401 · 404 para quien no tiene mandato, para una candidatura que no existe, para la fila de un ensayo o para una fila que no es candidata —creada o rechazada— (indistinguibles entre sí) · 409 si otra persona ya la resolvió.
