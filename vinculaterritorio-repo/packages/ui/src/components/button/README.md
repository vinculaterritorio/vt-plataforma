# Button

Componente de botón interactivo con estados completos y dos densidades.

## Uso

```tsx
import { Button } from "@vt/ui/button";

export function Example() {
  return (
    <>
      <Button>Primary</Button>
      <Button variant="secondary">Secondary</Button>
      <Button variant="tertiary">Tertiary</Button>
      <Button size="compact">Compact</Button>
      <Button loading>Loading...</Button>
      <Button disabled>Disabled</Button>
    </>
  );
}
```

## Variantes

| Variante | Uso |
|----------|-----|
| `primary` | Acción principal; atrae la atención. Usa `--vt-sem-int-*` (azul marca). |
| `secondary` | Acción secundaria; borde de control. Usa `--vt-sem-int-subtle-*` + borde. |
| `tertiary` | Acción terciaria o de texto; máxima ligereza. Color de enlace. |

**No usar:** destructivo/peligroso sin iconografía (bloqueado por P-20). Pendiente Lucide.

## Densidades

| Densidad | Altura | Caso de uso |
|----------|--------|------------|
| `comfortable` | 40px | Escritorio y tablets; espacios amplios. |
| `compact` | 32px | Espacios reducidos. En móvil (<768px) fuerza 44px mínimo para accesibilidad táctil. |

## Estados

Todos implementados y verificados:

- **rest:** estado base.
- **hover:** cambio de fondo; indica interactividad.
- **active:** presecionado; feedback visual inmediato.
- **focus-visible:** anillo de 2px con offset 2px; obligatorio para teclado.
- **disabled:** opacidad reducida; cursor no-permitido; no responde a clicks.
- **loading:** spinner giratorio + disabled automático.

## Accesibilidad

- ✅ WCAG 2.2 AA: todos los estados cumplen 4.5:1 (texto), 3:1 (bordes).
- ✅ Anillo de foco nunca suprimido; offset 2px fuera del botón.
- ✅ Operable por teclado: Tab, Enter, Space.
- ✅ Móvil: objetivos táctiles ≥44px bajo 768px (regla WCAG).
- ✅ `prefers-reduced-motion: reduce` respetado.
- ✅ Cero literales de color; solo variables de tokens (`--vt-sem-*`).

## Temas

Automáticos según preferencia del sistema (`prefers-color-scheme`):
- **Claro:** contrastes verificados sobre canvas `#ffffff` (L-022).
- **Oscuro:** contrastes verificados sobre canvas `#111316` (L-022).

Ambos temas pasan **39/39 pares AA** en `check:contrast`.

## Verificación

```bash
# Tests de accesibilidad + axe + interactividad
pnpm --dir packages/ui test

# Verificar contraste de tokens en ambos temas
pnpm run check:contrast
```

## Regla de uso

### Úsalo cuando…
- Necesitas disparar una acción (enviar, guardar, borrar, navegar).
- El flujo requiere jerarquía visual (primario destaca; secundario/terciario son opcionales).
- El espacio es reducido (compact, 32px).

### No lo uses para…
- Texto enlazado (usa `<a>`).
- Acciones sin confirmación (usa Modal si es destructivo).
- Paginación simple (usa números / prev-next directos).

## Próximas fases

- **Tanda 1:** Input, Textarea, Select, Checkbox, Radio, Status Badge (heredan lenguaje de estados de Button).
- **P-20 (abierto):** Iconografía Lucide → desbloquea ícono+badge en todas las variantes.
