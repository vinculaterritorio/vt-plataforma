# Contrato: carga por archivo

**Feature**: Canal territorial de ingesta · sirve a US3 y a FR-008, FR-009 · spec: [../spec.md](../spec.md) · decisiones: Q3=A, research R5

**Quién carga**: la organización con mandato en `canal_validador` (misma autoridad que la validación). El gestor territorial no carga archivos.

## Formato del archivo

- Texto CSV con las **mismas columnas del formulario** (enmienda 1.1): `regionCode`, `communeCut`, `sectorCode`, `beneficiaryKind`, `urgency`, `title`, `description`, `contactEmail`, `consent`, y las opcionales `areaKind`, `localityLabel`, `geoLat`, `geoLng`, `collectionProgram`, `contextNote`, `counterpartOffer`, `estimatedBeneficiaries`, `desiredVisibility`. El nombre y el cargo no viajan en el archivo.
- Separador `;` (Excel en español), comillas, `\r\n`, BOM UTF-8 aceptado — mismo parser que la ingesta de organizaciones (`apps/api/src/modules/organizaciones/ingesta.ts`).
- Tope de filas: el mismo criterio de `FILAS_MAXIMAS` de la ingesta existente; un archivo de miles de filas informa, no corta en silencio.

## POST /canal-territorial/imports

**Modo ensayo por defecto** (como la ingesta de organizaciones): valida y reporta sin escribir. `?aplicar=1` ejecuta.

**Request**: `{ "csv": "<texto del archivo>" }`

**Reglas fila a fila** (FR-008, FR-009, Q3=A):

1. Columnas inválidas o comuna/texto/correo/sector ausentes o fuera de catálogo → `rechazada` con el motivo; el resto del archivo sigue.
2. Sin organización territorial para la comuna de la fila → `rechazada` con el motivo (el alta de organizaciones es previa al canal, R7).
3. Coincide la comuna y el sector con un borrador existente de esa organización → `candidata` (`candidata_de` = ese borrador). **No se crea el segundo borrador**; no hay umbral numérico de parecido.
4. En caso contrario → se crea el borrador (`origin = 'canal_archivo'`, dueña = la organización territorial de la comuna, `status = 'draft'`, `visibility = 'private'`, texto original de la fila) y la fila queda `creada`.

En modo ensayo, la regla 4 no escribe: reporta qué se crearía. Las candidatas se evalúan igual en ambos modos (no dependen de escribir).

Eso incluye las filas del **mismo archivo** (#470): una fila con la misma organización, comuna y sector que otra anterior del archivo que fue `creada` es `candidata` en los dos modos. En los dos modos el motivo nombra la fila («Misma comuna y sector que la fila N de este archivo.»), así que ensayo y aplicado dan el mismo `resultado` y el mismo `motivo` fila a fila. Aplicando, `candidata_de` es el borrador que creó esa fila; en ensayo no existe todavía, así que va vacío. Antes, el ensayo de un archivo de 400 filas que aplicado crea 6 decía `creadas: 400`.

Por lo mismo, una fila que el ensayo da por buena no puede tumbar la carga al aplicarla: `estimatedBeneficiaries` llega a una columna `integer`, y una cifra mayor que 2147483647 es `rechazada` con su motivo en los dos modos (antes, el ensayo la daba por `creada` y aplicar respondía 500 sin cargar nada).

En el informe (`GET /canal-territorial/imports/:id`), `resolucion` sólo tiene valor en las candidatas de un lote aplicado; en las demás filas, y en las candidatas de un ensayo, es `null`.

**Response 200/201**:

```json
{
  "importId": "…",
  "ensayo": true,
  "filas": 128,
  "creadas": 120,
  "rechazadas": 5,
  "candidatas": 3
}
```

**El informe cuadra** (SC-004): `creadas + rechazadas + candidatas = filas`. Ninguna fila válida se pierde en silencio.

**Errores**: 401 sin sesión · 403 sin mandato · 400 con el motivo si el CSV no parsea (encabezado inválido, archivo vacío, tope de filas excedido).

## GET /canal-territorial/imports/:id

El reporte persistente del lote (`canal_carga` + `canal_carga_fila`): totales y, fila a fila, `resultado`, `motivo`, `need_id` o `candidata_de`, y `resolucion` si aplica. Sólo para quien tiene mandato; para los demás, 404 indistinguible.
