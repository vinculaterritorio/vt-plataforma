# M07 UX e integración — reporte (revisión tip f2ea2ee8 → tip actual)

**Fecha:** 17-12-2026  
**Rama:** `cursor/m07-ux-integracion-8dac`  
**PR:** #482 (sin merge)  
**Alcance:** defectos de la revisión independiente sobre f2ea2ee8. Sin merge / sin despliegue / sin tocar 0138.

---

## Defectos de la revisión y estado

| # | Defecto | Estado |
|---|---|---|
| 1 | Anillo de foco SegmentedFilter recortado | **Corregido:** anillo `inset` en `:focus-visible`; e2e comprueba sombra inset visible |
| 2 | Prosa IA (verbos, gramática, nombres, atribución) | **Corregido** + pruebas con textos reales de suelos/inventario/calidad |
| 3 | ENOENT `gobierno-regional-dev.sql` en e2e-entorno | **Corregido** (el árbol temporal escribe el seed) |
| 4 | Financiamiento RF-003 + SegmentedFilter | **Corregido:** «comprobadas el DD-MM-AAAA»; filtro «Todas / Sólo abiertas»; búsqueda en vivo sin botón Buscar; aserción m13 restaurada |
| 5 | Canal validación: panel encima de la tabla | **Corregido:** grilla sin solape (captura `despues-review/canal-validacion-escritorio.png`) |
| 6 | Red: 403 by-region + data-dim | **Corregido:** no pide by-region sin permiso; e2e `data-dim > 0` con GORE |
| 7 | `plataforma-funciones` sólo montaje | **Reescrito:** canal alta/validación/candidatas; procesos/cifras GORE; admin con `platform_admin` (Carla) |
| 8 | Orgs / Formación / Desafíos / Prácticas 390 | **Corregido:** línea de org; toolbar con gap; copy vacío; pestañas con scroll y rótulos enteros; `enlaceAccion` ≥24 px |
| 9 | 0138 | **No tocada** (único rojo de guiones) |

## Diálogo de firma de indicadores

Montar `{abierta && <ConfirmarFirma…>}` bajo StrictMode de `next dev` cancelaba al instante (evento `close` del desmontaje). Queda montado con `open={abierta !== null}`, como `/memberships`.

## Resultados medidos

| Corrida | Resultado | Log |
|---|---|---|
| `CI=1 pnpm e2e` completo | **362 passed** / 0 failed | `/opt/cursor/artifacts/e2e-completo-review.log` |
| `node --test scripts/pruebas/*.test.mjs` | **794 pass / 1 fail** (sólo 0138) | `/opt/cursor/artifacts/guiones-pruebas.log` |
| Humo a11y + funciones + m13 + red (post CSS) | ver logs smoke | `/opt/cursor/artifacts/e2e-smoke-*.log` |

## Capturas (después)

Carpeta: `gobernanza/evidencia/m07-ux-integracion/despues-review/`  
Espejo en `/opt/cursor/artifacts/m07-rev-*.png` y `m07-fn-*.png` (admin / canal del e2e funcional).

Incluye: foco SegmentedFilter (Borrador), canal validación (escritorio+390), financiamiento, formación, organizaciones, desafíos, prácticas 390, admin prácticas e indicadores (escritorio+390).

Antes de referencia: `antes/`, `antes-estandar/`.
