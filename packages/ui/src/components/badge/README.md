# Status Badge

Etiqueta no interactiva que nombra estados reales del modelo de datos (CHECK del DDL, D1 §1.6-1.7)
y estados de visibilidad. Referencia visual: `specs/001-vs01-ui/design/06-feedback.html`.

## Uso

```tsx
import { Badge } from '@vt/ui';

// Estados de need — tono y etiqueta se deducen del status
<Badge status="draft" />        // Borrador (warning)
<Badge status="structured" />   // Estructurada (info)
<Badge status="converted" />    // Convertida (success)
<Badge status="archived" />     // Archivada (neutral)

// Estados genéricos de visibilidad — tono explícito + texto
<Badge tone="neutral">No publicado</Badge>
<Badge tone="neutral">Privada</Badge>
<Badge tone="danger">Revocada</Badge>
```

## Props

- `status`: `"draft" | "structured" | "converted" | "archived"` — deduce tono y etiqueta por defecto.
- `tone`: `"neutral" | "info" | "success" | "warning" | "danger"` — tono explícito (prevalece sobre `status`).
- `size`: `"comfortable"` (default) | `"compact"`.
- `children`: texto visible; obligatorio si no se pasa `status`.

## Reglas duras

- **Un solo tono por estado**: surface, border y texto salen de la misma familia
  `--vt-sem-fb-*` (o neutral). Nunca se mezclan familias en un badge.
- **El color nunca es el único portador**: el texto siempre es visible y cada tono
  lleva un glifo de forma distinta (`◌ ◑ ● ◐ ○`, `aria-hidden`). Los glifos son
  provisionales — iconografía Lucide pendiente de ratificación (L-023 / P-20).
- **Nunca se anima** (CLAUDE.md §Movimiento: los badges de estado no se animan).
- **No es interactivo**: sin `tabindex`, sin hover/active/focus. Los cinco estados
  interactivos del DoD no aplican por definición del componente (elemento estático);
  sus "estados" son los cinco tonos.

## Densidades y temas

- `comfortable` (11px) y `compact` (10.5px). Bajo 768px ambas convergen (compact no existe en móvil).
- Claro y oscuro vía tokens `--vt-sem-*`; los pares de feedback están cubiertos por `check:contrast`.

## Responsive

1440 / 1024: sin cambios (contenido inline). 390: sube a 11.5px por legibilidad;
no es objetivo táctil porque no es interactivo.

## Reglas de uso

**Úsalo cuando:**
- Muestras el estado de una entidad (necesidad, desafío, invitación) que existe en el DDL.
- Comunicas visibilidad: «No publicado», «Privada» (guardar ≠ publicar).

**No lo uses para:**
- Acciones o navegación (usa Button o un enlace real).
- Conteos o cifras (no es un counter).
- Filtros interactivos o chips seleccionables.
- Texto libre sin correspondencia con un estado del modelo de datos.
