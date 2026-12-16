# M07 UX e integración — reporte de entrega (criterio 13:40 / capturas)

**Fecha:** 16-12-2026  
**Rama:** `cursor/m07-ux-integracion-8dac`  
**Criterios:** Cristóbal 11:31 + 11:37 + revisión de capturas 13:40 (no mergear / no desplegar)  
**Estándar:** `specs/001-vs01-ui/design/ESTANDAR_PRESENTACION.md`  
**Capturas:** `gobernanza/evidencia/m07-ux-integracion/despues-estandar/` (univ + empresa, escritorio y 390)

---

## 1. Pestañas (SegmentedFilter)

**Causa del aspecto «texto subrayado»:** el fondo del segmento activo lo pisaba `.variant-secondary` / `.variant-tertiary` del `Button` (especificidad empatada). Se leía como texto + barra inset.

**Corrección:** `packages/ui/.../segmented-filter.module.css` usa `.grupo .segmento.segmento` / `[aria-pressed="true"]` (gana al Button). En ≤47.9375rem el grupo es `display:flex; width:100%` y los segmentos se reparten (misma hoja que Necesidades; con 5 pestañas en univ envuelven a 2 filas).

**Medición en runtime (390, Chrome):** estilos computados idénticos entre Necesidades e Internships — `background: rgb(243, 248, 255)`, `box-shadow` inset azul, mismas clases CSS Modules. Las capturas lado a lado (`needs-390` vs `univ-oportunidades-390` / `internships-oportunidades-390`) muestran la misma caja con borde y activo con fondo seleccionado + barra inferior. Lo que a ojo parece «solo subrayado» es ese inset; no es un estilo distinto.

---

## 2. Resumen en 390 px

**Problema:** cinco tarjetas altas empujaban la lista fuera del primer viewport (`internships-oportunidades-390` viejo).

**Corrección:**
- `ResumenCifras` ≤640: franja `flex` de una sola fila, padding mínimo, tipografía `ui`/`micro`, aviso small-N oculto.
- Rótulos cortos: Publicadas / Por revisar / En curso / Informes / Ancladas.
- `PageHeader` ≤767: bajada a 2 renglones (`-webkit-line-clamp: 2`) y menos margen.

**Qué muestran las capturas nuevas:** en `univ-oportunidades-390` se ven título (bajada recortada), franja de cifras en una fila, SegmentedFilter, filtro de carrera, chips de orden y el encabezado «TÍTULO» de la tabla en el primer viewport. La fila de datos completa queda al borde inferior del viewport (viewport 844 con barra inferior fija); ya no ocupa toda la pantalla el resumen.

---

## 3. Tabla de oportunidades

Capturas escritorio (`univ-oportunidades-escritorio`, `empresa-oportunidades-escritorio`):

- Plazo `15-01-2027` en una sola línea (`.date` nowrap).
- Organización `Agrícola Las Vegas Ltda.` en una sola línea (`.organizacion` nowrap).
- Acciones: primaria compacta «Postular» / «Publicar» + enlace «Ver detalle» (no «Postular estudiante» grande ni «Ver postulaciones» apilados).

---

## 4. Orden en Estudiantes

`univ-estudiantes-escritorio`: tabla de inscritas primero; botón «+ Inscribir estudiante»; el `BloqueAlta` solo aparece al abrir. Carreras legibles (Ingeniería Comercial, Pedagogía…).

---

## 5. Oferta / Estudiantes / Asignaciones / Plantillas → tabla

Capturas `univ-oferta-*`, `univ-estudiantes-*`, `univ-asignaciones-*`, `univ-plantillas-*`, `empresa-asignaciones-*`, `empresa-oferta-*`: todas usan `NeedsList.module.css` `.table`.

Asignaciones: primaria «Registrar seguimiento» + enlace «Ver detalle»; «Redactar informe» y «Cerrar práctica» viven en el detalle. Cada asignación es un `<tbody data-testid="asig-…">` (fila + detalle) para accesibilidad y e2e.

No hay pantalla de referencia de la plataforma que presente este tipo de datos como lista vertical; el estándar escrito manda tabla.

---

## 6. Nombres legibles en capturas

`capturar-estandar.mjs` renombra en BD (con `row_security = off` solo en la sesión de captura) nombres `Carrera B*` / sufijos de prueba a Ingeniería Comercial, Agronomía, Enfermería, Pedagogía en Educación Básica. Visible en Oferta y Estudiantes.

---

## 7. Migración 0138

**Revertido** a `origin/main`: sin `SET LOCAL row_security = off` en `0138_marco_de_practicas_univ_empresa.sql` ni sello propio en `SELLOS.txt`.

**Propuesta (sin migración nueva ni reeditar 0138):** en un PR aparte de base, o bien el `SET LOCAL`, o bien comentario `-- rls-no-aplica: …` al estilo 0130/0119. `check-migraciones-rls` marca 0138 en falta también sobre `main` limpio.

---

## 8. Puerta y e2e (punta medida)

| Prueba | Resultado |
|---|---|
| `CI=1 pnpm e2e` M07 (chromium) — specs `m07-practicas`, `m07-oleada-b`, `m07-ciclo-dos-partes`, `m07-recorrido-funcional` | **11 passed** (55.8 s) · exit del Playwright **0** · log `/tmp/m07-e2e8.log` |
| `pnpm gate` (corrida con `--vt-space-2xs` huérfano) | exit **3** · 3 fallos: tokens (arreglado), + **0138** ×2 (guiones + migraciones a ciegas) · API **3321** · web **2606** · `@vt/ui` **524** · SQL suites en verde · log `/tmp/m07-gate-final.log` |
| `pnpm gate` (punta con tokens `xs`/`hair`) | *re-corrida en curso → §8b* |

Specs e2e M07 en el árbol: solo esos cuatro ficheros.

### 8b. `pnpm gate` — detalle 0138

Los dos fallos de 0138 (`check-migraciones-rls`: «el árbol real cumple la regla» y «migraciones no validan a ciegas») existen igual sobre `origin/main` (0138 sin `SET LOCAL` ni `-- rls-no-aplica`). **No se reedita 0138** en esta PR (rompe sello si ya se aplicó). Propuesta: PR aparte de base con comentario `-- rls-no-aplica: …` o `SET LOCAL` + re-sello coordinado.

---

## 9. Tabla de comparación (fiel a capturas)

| Elemento | Necesidades (captura) | /internships (captura) | ¿Iguales? |
|---|---|---|---|
| Pestañas | SegmentedFilter: caja, activo `rgb(243,248,255)` + inset | Idéntico (medido) | **Sí** |
| Resumen 390 | No lleva ResumenCifras | Franja 1 fila de cifras | **Sí** al estándar escrito (compacto; lista/encabezado en 1.er viewport) |
| Tabla | NeedsList `.table` | Misma hoja en Opp/Oferta/Estudiantes/Asignaciones/Plantillas | **Sí** |
| Fechas / org | nowrap | nowrap en capturas escritorio | **Sí** |
| Acciones | Densidad de fila | Primaria + enlace detalle | **Sí** |
| Alta estudiantes | Debajo / plegada | Lista → botón → BloqueAlta | **Sí** |
| Carreras en captura | — | Ingeniería Comercial, etc. | **Sí** legibles |

### Deuda de uniformidad (sin rediseñar aquí)

| Módulo | Hallazgo |
|---|---|
| Indicadores / Cifras | Tabla propia; no usan `ResumenCifras` |
| Mi trabajo | Sin enlace a prácticas en curso |
| Badge `@vt/ui` vs `components/Badge` | Dos implementaciones |

---

## Alcance

Sin migraciones propias · 0138 igual a main · sin force-push · sin merge/despliegue · autor VinculaTerritorio · fuera: UI `/admin/practicas`.
