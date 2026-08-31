# Textarea

Multi-line text input component for longer-form user input.

## Usage

```tsx
import { Textarea } from '@vt/ui';

export function MyForm() {
  const [value, setValue] = useState('');
  const [error, setError] = useState('');

  return (
    <Textarea
      id="feedback"
      label="Your Feedback"
      value={value}
      onChange={(e) => setValue(e.target.value)}
      placeholder="Tell us what you think..."
      maxLength={500}
      rows={5}
    />
  );
}
```

## Props

- `variant`: "primary" | "secondary" | "tertiary" (default: "primary")
- `size`: "comfortable" (5 rows) | "compact" (4 rows) (default: "comfortable")
- `label`: Optional label text
- `error`: Error message to display
- `helpText`: Helper text below the input
- `maxLength`: Maximum number of characters
- `rows`: Number of visible rows
- `loading`: Show loading state
- `disabled`: Disable the textarea
- `readOnly`: Make textarea read-only

## States

- **rest**: Default state with border and placeholder
- **hover**: Border changes on hover (interactive states)
- **focus**: Active focus with ring outline
- **disabled**: Disabled state with reduced opacity and cursor change
- **error**: Red border and error message
- **readonly**: Background changes, no resize, not interactive
- **loading**: Spinner indicator in top-right corner

## Densities

- **comfortable** (default): 5 rows, full padding
- **compact**: 4 rows, reduced padding

Mobile forces comfortable density and 44px min-height for accessibility.

## Themes

Both light and dark themes are supported and pass WCAG 2.2 AA contrast requirements.

## Accessibility

- Always provide a `label` or use `aria-label`
- Errors set `aria-invalid` and link to error text with `aria-describedby`
- Full keyboard navigation: Tab, Shift+Tab, Enter
- `prefers-reduced-motion` respected
- Mobile targets ≥44px

## Rules

**Use Textarea when:**
- Collecting longer-form text (descriptions, feedback, comments)
- Multi-line input is necessary
- Text length may exceed a single line

**Don't use Textarea for:**
- Single-line input (use Input instead)
- Passwords or sensitive data
- Read-only content
- Code snippets (use code block component)
