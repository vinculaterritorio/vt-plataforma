# Radio & RadioGroup

Radio button component for mutually exclusive selection within a group, plus a RadioGroup wrapper for semantic HTML.

## Usage

### Individual Radio (typically wrapped in RadioGroup)

```tsx
import { Radio, RadioGroup } from '@vt/ui';

export function MyForm() {
  const [value, setValue] = useState('option1');

  return (
    <RadioGroup
      legend="Select one option"
      value={value}
      onChange={(e) => setValue(e.target.value)}
    >
      <Radio
        id="opt1"
        name="group1"
        value="option1"
        label="Option 1"
        checked={value === 'option1'}
      />
      <Radio
        id="opt2"
        name="group1"
        value="option2"
        label="Option 2"
        checked={value === 'option2'}
      />
      <Radio
        id="opt3"
        name="group1"
        value="option3"
        label="Option 3"
        checked={value === 'option3'}
        disabled
      />
    </RadioGroup>
  );
}
```

## Props

### Radio

- `label`: Optional label text displayed next to radio button
- `error`: Error message to display
- `helperText`: Helper text below the radio button
- `disabled`: Disable the radio button
- `checked`: Controlled checked state
- `onChange`: Callback when state changes
- `name`: Group name (required for associating radios)

### RadioGroup

- `legend`: Required legend text describing the group
- `children`: Radio components
- `error`: Group-level error message
- `helperText`: Helper text below all radios
- `disabled`: Disable the entire group

## States

### Radio

- **rest**: Unchecked state with border
- **hover**: Border and background change on hover (when not disabled)
- **active**: Active press state
- **focus-visible**: Focus ring outline around the radio button
- **disabled**: Disabled state with reduced opacity and cursor change
- **checked**: Filled background with dot indicator

## Themes

Both light and dark themes are supported and pass WCAG 2.2 AA contrast requirements.

## Accessibility

### Radio

- Full keyboard support: Tab, Shift+Tab, Arrow keys to navigate within group, Space to select
- Label always associated with radio via `htmlFor`
- Errors set `aria-invalid` and link to error text with `aria-describedby`
- Dot indicator is `aria-hidden` (visual only)
- `prefers-reduced-motion` respected
- Mobile targets ≥44px

### RadioGroup

- Uses semantic `<fieldset>` and `<legend>` for grouping
- Legend is always visible (assistive tech requirement)
- Provides group-level error messaging
- Manages group accessibility context

## Mobile Behavior

On screens < 768px:
- Radio button grows from 20px to 24px
- Touch target area remains ≥44px
- Density forced to comfortable
- Legend and option labels increase to 16px

## Rules

**Use Radio when:**
- Users must select exactly one option from a set
- Options are mutually exclusive (selecting one deselects others)
- The number of options is reasonable (typically 2-7)
- You need semantic HTML with `<fieldset>` and `<legend>`

**Use RadioGroup when:**
- Grouping multiple radio buttons semantically
- You need to manage group state or error handling
- Providing a legend that describes the purpose of the group

**Don't use Radio for:**
- Multiple selection (use Checkbox instead)
- Zero-or-one selection (use Checkbox instead)
- Simple yes/no (use Toggle component)
- Dynamic content selection (use Select for simple cases or Combobox for advanced)
