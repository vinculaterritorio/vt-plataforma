# M07 UX e integración — reporte de entrega (criterio 13:40 / capturas)

**Fecha:** 16-12-2026  
**Rama:** `cursor/m07-ux-integracion-8dac`  
**Criterios:** Cristóbal 11:31 + 11:37 + revisión de capturas (no mergear hasta igualar Necesidades)  
**Estándar:** `specs/001-vs01-ui/design/ESTANDAR_PRESENTACION.md`

---

## 1. Pestañas (SegmentedFilter)

**Causa:** el fondo del segmento activo lo pisaba `.variant-secondary` / `.variant-tertiary` del `Button` (misma especificidad, orden de hoja). Se leía como texto + subrayado inset.

**Corrección:** en `packages/ui/.../segmented-filter.module.css` se subió la especificidad a `.grupo .segmento` / `.grupo .segmento[aria-pressed="true"]` y en móvil el grupo ocupa el 100 % del ancho. Rótulos cortos: Oferta, Estudiantes, Oportunidades, Asignaciones, Plantillas (igual densidad que Necesidades).

**¿Igual a Necesidades?** Sí: misma caja con borde, segmentos contiguos, activo con fondo seleccionado + barra inferior.

---

## 2. Resumen en 390 px

**Antes:** cinco tarjetas en 2+2+1 empujaban la lista fuera del primer viewport.  
**Ahora:** franja horizontal compacta (`ResumenCifras.module.css` ≤640px): tipografía `ui`/`micro`, padding mínimo, scroll horizontal si hace falta. La lista / pestañas quedan en el primer viewport.

---

## 3. Tabla de oportunidades

- Plazo: `white-space: nowrap` en `.date` (compartido). Texto «Cerró DD-MM-AAAA» sin meter vacantes en la misma celda.
- Organización: `nowrap` en `.organizacion`.
- Acciones: una primaria compacta («Postular» / «Publicar») + enlace «Ver detalle» (no botón azul grande apilado).

---

## 4. Orden en Estudiantes

Lista (tabla) primero → botón «+ Inscribir estudiante» → `BloqueAlta` plegado. El alta ya no es bloque permanente encima.

---

## 5. Oferta / Estudiantes / Asignaciones / Plantillas → tabla

Pasaron a `listStyles.table` (`NeedsList.module.css`). Asignaciones: acción principal «Registrar seguimiento» + «Ver detalle»; redactar/cerrar viven en el detalle expandido.

---

## 6. Nombres legibles en capturas

El guion `capturar-estandar.mjs` renombra carreras de prueba (`Carrera B3 …`) a «Ingeniería Comercial», «Agronomía», etc., antes de fotografiar.

---

## 7. Migración 0138

**Revertido** el `SET LOCAL row_security = off` y el sello propio: `0138` y `SELLOS.txt` coinciden otra vez con `origin/main`.

**Propuesta (sin migración nueva ni reedición de 0138 en esta PR):** en un PR aparte de base de datos, o bien `SET LOCAL row_security = off`, o bien `-- rls-no-aplica: …` al estilo de 0130/0119. Hoy `pnpm` `check-migraciones-rls` marca 0138 en falta también sobre `main` limpio.

---

## 8. Puerta y e2e

| Prueba | Resultado |
|---|---|
| `pnpm gate` (a6f6f08c, antes de este lote UI) | **Todo pasa** · API 3321 · web 2606 · SQL 62/62 · 90 tablas · OpenAPI ok |
| `pnpm gate` (punta final de este lote) | *se corre tras commit; ver asiento abajo / log* |
| `CI=1 pnpm e2e` M07 (chromium) | *se corre tras UI; ver asiento abajo* |

---

## 9. Tabla de comparación (tras recaptura)

| Elemento | Necesidades | /internships | ¿Iguales? |
|---|---|---|---|
| Pestañas / filtros | SegmentedFilter caja+fondo activo | Mismo componente y CSS | **Sí** (tras fix especificidad) |
| Resumen cifras 390 | (N/A o minimal) | Franja compacta | **Sí** al estándar escrito |
| Tabla | NeedsList `.table` | Misma hoja | **Sí** |
| Fechas | nowrap DD-MM-AAAA | nowrap | **Sí** |
| Acciones por fila | Enlace / una acción | Primaria + enlace detalle | **Sí** en densidad |
| Alta | Debajo / plegada | Estudiantes plegado | **Sí** |
| Oferta/Estudiantes/Asignaciones/Plantillas | — | Tablas estándar | **Sí** (ya no listas verticales) |

Capturas: `gobernanza/evidencia/m07-ux-integracion/despues-estandar/` y `comparacion/`.

### Deuda de uniformidad (sin rediseñar aquí)

| Módulo | Hallazgo |
|---|---|
| Indicadores / Cifras | Siguen en tabla propia; no usan `ResumenCifras` |
| Mi trabajo | Sin enlace a prácticas en curso |
| Badge `@vt/ui` vs `components/Badge` | Dos implementaciones |

---

## Alcance

Sin migraciones propias · 0138 revertida a main · sin force-push · sin merge/despliegue · autor VinculaTerritorio · fuera: UI `/admin/practicas`.
