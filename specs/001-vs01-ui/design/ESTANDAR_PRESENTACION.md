# Estándar de presentación — pantallas de trabajo

**Vigente:** 16-12-2026 · criterio Cristóbal («un solo estándar; coherencia de plataforma»).  
**Referencia canónica:** Necesidades (`NeedsList` + `PageHeader`).  
**Hoja compartida de lista/tabla:** `apps/web/src/components/NeedsList.module.css`  
(Proyectos, Desafíos, Convenios, Procesos observados y **Prácticas y tesis** la importan; no se duplica).

Tokens: sólo `packages/ui/src/styles/tokens.css` (`--vt-sem-*`, `--vt-space-*`, `--vt-type-*`, `--vt-radius-*`, `--vt-motion-*`, `--vt-density-*`). Cero hex, cero `--vt-p-*` en pantallas.

---

## Orden de lectura (arriba → abajo)

| # | Pieza | Componente / token | Notas |
|---|---|---|---|
| 1 | Sitio + título + bajada | `PageHeader` | Org · territorio; `accion` a la derecha del título si hay CTA de pantalla |
| 2 | Resumen numérico (opcional) | `ResumenCifras` | Compacto; no empuja la lista fuera del primer viewport (sobre todo ≤390 px) |
| 3 | Filtros de vista | `SegmentedFilter` (`@vt/ui`) + `.filtros` | `role="group"`; opción activa = `aria-pressed` |
| 4 | Recuento / aviso de corte | `.recuento` / `ListaCortada` | `--vt-sem-text-secondary`, tabular-nums |
| 5 | Datos | `<table className={styles.table}>` + `CabeceraOrdenable` | Misma cáscara visual en todos los módulos de lista |
| 6 | Vacío | `EmptyState` (`@vt/ui`) | Título + descripción en castellano; sin códigos internos |
| 7 | Alta | `BloqueAlta` o enlace `buttonLinkProps` **debajo** o en toolbar | Formularios de alta no van encima de la lista como bloque permanente |
| 8 | Detalle | Expandir fila / ficha / `Dialog` | Botones `primary` / `secondary` / `tertiary` de `@vt/ui` |

---

## Elementos y correspondencia

### Encabezado y acción principal
- **Componente:** `apps/web/src/components/PageHeader.tsx`
- **Tokens:** tipografía de título vía PageHeader; acción = `Button` o enlace con `buttonLinkProps()` de `@vt/ui`
- **No:** CTA metido en la bajada; no inventar un hero por módulo

### Pestañas / filtros de sección
- **Componente:** `SegmentedFilter` (`packages/ui/.../segmented-filter`)
- **Contenedor:** clase `.filtros` de `NeedsList.module.css`
- **No:** `role="tablist"` casero ni botones sueltos con hueco que parezcan acciones independientes

### Tablas y listas
- **CSS:** `.table` / responsive stacked cards en `NeedsList.module.css`
- **Orden:** `TablaOrdenable` (`CabeceraOrdenable`, `useOrden`)
- **Título de fila:** texto primario (`--vt-sem-text-primary`), peso 600; enlace con subrayado en hover (no azul permanente)
- **Fechas:** `fechaDeCalendario` → `DD-MM-AAAA`; celda con `white-space: nowrap` en escritorio (`.date` / equivalente)
- **Números:** `font-variant-numeric: tabular-nums`

### Badges de estado
- **Componente:** `apps/web/src/components/Badge.tsx` (mismo que Necesidades/Proyectos)
- **Regla:** un tono por estado + texto en castellano con mayúscula; el color no es el único portador
- **Alternativa de design system:** `Badge` de `@vt/ui` cuando el mapeo sea `NeedStatus` / `BadgeTone`; no mezclar dos badges distintos en la misma pantalla

### Formularios
- **Campos:** `Input`, `Select`, `Textarea`, `Checkbox` de `@vt/ui`
- **Contenedor de alta en lista:** `BloqueAlta`
- **Confirmaciones irreversibles:** `Dialog` (`@vt/ui`)
- **Errores:** `Alert` / `FalloDeCarga` — qué pasó y qué hacer; sin stack ni IDs internos

### Dashboard / cifras
- **Componente:** `ResumenCifras` (strip compacto de totales del tenant)
- **Tokens:** superficie `--vt-sem-bg-surface`, borde `--vt-sem-border-subtle`, valor `--vt-type-h2` o `--vt-type-lead` en móvil, rótulo `--vt-type-caption` + `--vt-sem-text-secondary`
- **Small-N:** sin desglose bajo el umbral; aviso en caption

### Estados vacíos
- **Componente:** `EmptyState` de `@vt/ui` (icono Lucide decorativo `aria-hidden`)

### Móvil (≤767 / 390 px)
- Tabla → tarjetas con `data-label` (reglas ya en `NeedsList.module.css`)
- Cabeceras ordenables visibles como controles (`thead:has(th[data-ordenable])`)
- Objetivos táctiles ≥44 px (`--vt-density-control`)
- SegmentedFilter / filtros se apilan; el resumen de cifras usa 2 columnas

---

## Qué no hacer

1. CSS propio de un módulo que **copie** `.table` / `.filtros` / badges / botones.
2. Un look «mejor» sólo en un módulo si el resto queda distinto.
3. Códigos de decisión (D##), UUIDs o códigos internos de plantilla en UI.
4. Gradientes decorativos, sombras sin borde, pills sueltas como filtro.

---

## Deuda de uniformidad (otros módulos)

Se anota en el reporte de entrega M07 con captura; **no** se rediseña en la misma PR salvo que el cambio salga del CSS/componente compartido:

- Listas que aún no importan `NeedsList.module.css`
- Uso mixto de `Badge` local vs `@vt/ui` Badge entre pantallas
- Mi trabajo sin enlace operativo a prácticas en curso
- `/admin/practicas` (plataforma) fuera del patrón de tenant
