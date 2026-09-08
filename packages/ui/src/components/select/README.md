# Select

Native HTML select wrapper with custom styling and accessibility features.

## Usage

```tsx
import { Select } from '@vt/ui';

export function MyForm() {
  const [value, setValue] = useState('');

  const options = [
    { value: 'opt1', label: 'Option 1' },
    { value: 'opt2', label: 'Option 2' },
    { value: 'opt3', label: 'Option 3', disabled: true },
  ];

  return (
    <Select
      id="category"
      label="Select Category"
      value={value}
      onChange={(e) => setValue(e.target.value)}
      options={options}
      placeholder="Choose an option..."
    />
  );
}
```

## Props

- `variant`: "primary" | "secondary" | "tertiary" (default: "primary")
- `size`: "comfortable" (40px) | "compact" (32px) (default: "comfortable")
- `label`: Optional label text
- `error`: Error message to display
- `helpText`: Helper text below the select
- `placeholder`: Placeholder text (becomes first disabled option)
- `options`: Array of `{ value, label, disabled? }`
- `disabled`: Disable the select
- `readOnly`: Make select read-only

## States

- **rest**: Default state with border and options closed
- **hover**: Border changes on hover
- **focus**: Active focus with ring outline
- **open**: Dropdown is visible (native browser handling)
- **disabled**: Disabled state with reduced opacity
- **error**: Red border and error message
- **readonly**: Background changes, not interactive

## Densities

- **comfortable** (default): 40px height
- **compact**: 32px height

Mobile forces comfortable density and 44px min-height for accessibility.

## Themes

Both light and dark themes are supported and pass WCAG 2.2 AA contrast requirements.

## Accessibility

- Uses native `<select>` element for full keyboard support
- Always provide a `label`
- Disabled options are marked as `disabled`
- Errors set `aria-invalid` and link to error text
- Full keyboard navigation: Tab, Shift+Tab, Arrow keys, Enter/Space
- `prefers-reduced-motion` respected
- Mobile targets ≥44px

## Notes

This component uses the native HTML `<select>` element, which provides:
- Native OS appearance and behavior (respects platform conventions)
- Full keyboard accessibility
- Mobile-friendly with native picker on iOS/Android

For advanced use cases requiring search/filter, dynamic options based on context,
or custom styling of individual options, use the **Combobox** component (Tanda 2).

## Rules

**Use Select when:**
- Presenting a static or server-fetched list of options
- The number of options is reasonable (typically <10)
- Native browser behavior is acceptable
- You want simplicity and accessibility by default

**Don't use Select for:**
- Dynamic filtering/search (use Combobox instead)
- Context-aware option filtering (Combobox in Tanda 2)
- Hundreds of options (use Combobox with virtualization)
- Custom styling of individual options
