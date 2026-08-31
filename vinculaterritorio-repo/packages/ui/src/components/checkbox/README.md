# Checkbox

Customizable checkbox component for single or multiple selections with built-in accessibility.

## Usage

```tsx
import { Checkbox } from '@vt/ui';

export function MyForm() {
  const [checked, setChecked] = useState(false);

  return (
    <Checkbox
      id="agree"
      label="I agree to the terms"
      checked={checked}
      onChange={(e) => setChecked(e.target.checked)}
    />
  );
}
```

## Props

- `label`: Optional label text displayed next to checkbox
- `error`: Error message to display
- `helperText`: Helper text below the checkbox
- `indeterminate`: Show indeterminate state (partial selection)
- `disabled`: Disable the checkbox
- `checked`: Controlled checked state
- `onChange`: Callback when state changes

## States

- **rest**: Unchecked state with border
- **hover**: Border and background change on hover (when not disabled)
- **active**: Active press state
- **focus-visible**: Focus ring outline around the checkbox
- **disabled**: Disabled state with reduced opacity and cursor change
- **checked**: Filled background with checkmark
- **indeterminate**: Filled background with minus sign (partial selection)
- **error**: Red border indicating validation error

## Themes

Both light and dark themes are supported and pass WCAG 2.2 AA contrast requirements.

## Accessibility

- Full keyboard support: Tab, Space to toggle, Shift+Tab
- Label always associated with checkbox via `htmlFor`
- Errors set `aria-invalid` and link to error text with `aria-describedby`
- Checkmark is `aria-hidden` (visual only)
- `prefers-reduced-motion` respected
- Mobile targets ≥44px (automatically scales to 24px with 44px touch area)

## Mobile Behavior

On screens < 768px:
- Checkbox grows from 20px to 24px
- Touch target area remains ≥44px
- Density forced to comfortable

## Rules

**Use Checkbox when:**
- Users can select zero, one, or multiple options from a list
- Independent selection is required (options don't exclude each other)
- Showing state that can be on/off (e.g., "Subscribe to newsletter")
- You need an indeterminate state for "select all" / "deselect all"

**Don't use Checkbox for:**
- Mutually exclusive options (use Radio instead)
- Simple yes/no toggle (use Toggle component)
- Modal confirmation (use confirmation dialog)
- Toggle application features (use Switch)
