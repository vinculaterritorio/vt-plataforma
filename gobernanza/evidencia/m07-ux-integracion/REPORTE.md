# M07 UX e integración — reporte de entrega

**Fecha:** 16-12-2026  
**Rama:** `cursor/m07-ux-integracion-8dac`  
**Alcance:** puntos 1–5 del encargo (informe usable, cáscara, dashboard, integración VS-01, ciencia de datos sin migraciones).  
**Fuera de alcance respetado:** #477–#480 (sólo se absorbió lo ya en `main`), `/admin/practicas`, PR #471. Sin migraciones propias, sin tocar RLS ni `definicion/`.

---

## Mediciones

| Prueba | Resultado | Nota |
|---|---|---|
| `CI=1 pnpm e2e e2e/m07-recorrido-funcional.spec.ts e2e/m07-oleada-b.spec.ts --project=chromium` | **4/4 passed** (exit 0) | Ciclo por pantalla: plantilla → redactar → editar → revisar → firmar (contenido se conserva); B4 IA proponer/aceptar; B5 ancla; operador; 390 px |
| HTTP API `practicas-ia-b4-http` + `snapshot` + `busqueda/consulta` | **32/32 passed** | D23 sin `aceptar` no persiste; con `aceptar: true` sí; PRAC-* en snapshot; ficha oportunidad en búsqueda |
| Stack local | API host `:3001` + web `:3000` + Postgres Docker `:55432` | La red bridge Docker API↔Postgres falló en este VM (`nc` timeout); se midió con API en host contra `127.0.0.1:55432` |
| `pnpm gate` | Ver asiento de corrida al cierre del PR | Se corrigieron rojos propios (OpenAPI `aceptar`, token `--vt-type-h2`, rutas SIN_PANTALLA, lint, `updated_by` autoría de 0137) |

---

## 1. Informe usable + plantillas

- `InternshipReportEditor`: secciones de la plantilla, rúbrica con criterios/pesos, borrador IA (propuesta → Aceptar/Descartar), casilla «Revisé y hago mío este contenido», Firmar en lectura sin sobrescribir.
- API `draft-with-ai`: sin `aceptar: true` no escribe; con `aceptar: true` crea/actualiza con `aiAssisted`.
- `InternshipTemplateEditor`: secciones, criterios, pesos; D21 (vigente no se edita → nueva versión / publicar desde editor).
- e2e deja de hacer PATCH del informe por API: todo por pantalla.

## 2. Cáscara visual y ergonomía

- Pestañas con `role="tablist"` / `SegmentedFilter`-like; tabla de oportunidades con columnas; badges de estado; botones primary/secondary/tertiary de `@vt/ui`.
- Textos de usuario (sin códigos D20/D21/D22/D24 en UI).
- CSS propio `InternshipsList.module.css` con tokens (`--vt-type-h2`, semánticos).
- Móvil 390 px cubierto en e2e (`14-movil-390-practicas.png`).

## 3. Dashboard por rol

- `InternshipsDashboard` al inicio de `/internships`: oportunidades publicadas, postulaciones pendientes, prácticas en curso, informes en borrador (conteos del contexto cargado).

## 4. Integración

- Ancla a desafío/proyecto visible y enlazada en oportunidad y asignación.
- Búsqueda global: ficha de oportunidad → `/internships?oportunidad=`.
- D25: oferta / estudiantes / plantillas sólo con gestor institucional universidad; operador/estado en solo lectura.

## 5. Ciencia de los datos (lo hecho sin migración)

En gobernanza, «ciencia de datos» = capa analítica/BI (C-17, nivel 2). Hoy el producto está en **nivel 1** (snapshot operacional).

**Implementado en esta corrida (sin migraciones, con RLS y small-N):**

- Indicadores `PRAC-01`…`PRAC-04` en el snapshot de Cifras de operación (conteos del propio tenant):
  - PRAC-01 oportunidades publicadas del mes
  - PRAC-02 prácticas en curso (stock)
  - PRAC-03 informes en borrador
  - PRAC-04 oportunidades publicadas ancladas a desafío o proyecto
- Rotulados **propuesta** (no están en `data/metricas.md` / P-03).
- Títulos en `apps/web/src/services/indicators.ts`.

### Propuesta pendiente (exige migración o decisión del dueño)

| Ítem | Por qué no se hizo aquí | Qué haría falta |
|---|---|---|
| Métricas firmadas en `data/metricas.md` (P-03) | Decisión humana | Ratificar PRAC-* o códigos M-##; diccionario versionado |
| Indicador «proyectos nacidos de una práctica» (§7 Oleada B) | No hay trazabilidad durable sin columna/evento | Migración + evento de auditoría + predicado; o decisión de no medir |
| Esquema `analytics` separado del OLTP (criterio nivel 2a) | Migraciones + diseño RLS | `PROMPT_DATOS_NIVEL2.md`; no debilitar RLS |
| Desglose inter-org / regional de prácticas | Riesgo small-N y PII | k=5, agregación regional con umbral; P-16 si aplica |
| Inferencia / IC (nivel 2f) | Fuera de reportería descriptiva | Análisis reproducibles sobre datos reales tras P-03 |

---

## Auditoría previa (informe.md) vs código

Hallazgos P0 confirmados en el estado anterior a esta rama (capturas en `antes/`). Tras el cambio:

| Hallazgo | Estado |
|---|---|
| P0 informe sólo horas / contenido fijo / firmar sobrescribe | **Corregido** (editor + e2e) |
| P0 e2e editaba por API | **Corregido** |
| P1 pestañas/botones/tabla/códigos D## | **Corregido** |
| P1 sin dashboard | **Corregido** |
| P2 búsqueda / ancla | **Corregido** |
| Ciencia de datos completa nivel 2 | **Parcial**: PRAC-* en cifras; resto propuesto |

---

## Evidencia (rutas)

### Antes (revisión del dueño / auditoría)
- `gobernanza/evidencia/m07-ux-integracion/antes/univ-01-oportunidades-escritorio.png`
- `…/antes/univ-01-oportunidades-movil.png`
- `…/antes/univ-04-plantillas-escritorio.png`
- `…/antes/emp-07-redactar-informe.png`
- `…/antes/ref-emp-needs-escritorio.png`

### Después (e2e Chromium, ciclo completo)
- `gobernanza/evidencia/m07-ux-integracion/despues/` — 28 capturas del recorrido (univ, empresa, operador, informe, IA, anclas, 390 px)
- Destacadas: `b3-formulario-informe.png`, `b3-informe-firmado.png`, `b4-borrador-ia.png`, `07-univ-ve-oferta.png`, `13-operador-practicas.png`, `14-movil-390-practicas.png`

### Comparación lado a lado
- `gobernanza/evidencia/m07-ux-integracion/comparacion/*-lado-a-lado.png`

---

## Pendiente explícito

1. Ratificar PRAC-* (P-03) o pasarlas a M-## en el diccionario.
2. Indicador «proyectos nacidos de práctica» + eventual esquema `analytics` (migraciones).
3. Red Docker bridge en este entorno cloud: API↔Postgres timeout; documentado, no es defecto del producto.
4. Canales multicanal #477–#480 y `/admin/practicas`: fuera de alcance.
