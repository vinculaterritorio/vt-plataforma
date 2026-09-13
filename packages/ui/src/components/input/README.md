# Input

Campo de entrada de texto con soporte para múltiples tipos, estados (rest, hover, focus, disabled, error, readonly), dos densidades y validación en vivo.

## Uso

```tsx
import { Input } from '@vinculaterritorio/ui';

export function MyForm() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setEmail(value);
    
    // Validación en vivo
    if (!value.includes('@')) {
      setError('El correo debe contener @');
    } else {
      setError('');
    }
  };

  return (
    <Input
      id="email-input"
      type="email"
      label="Correo institucional"
      value={email}
      onChange={handleChange}
      error={error}
      placeholder="nombre@institucion.cl"
    />
  );
}
```

## Props

- **label**: `string` — Etiqueta siempre visible (obligatoria para accesibilidad; nunca usar solo placeholder).
- **type**: `'text' | 'email' | 'password' | 'tel' | 'number' | 'search' | 'url'` — Tipo de input (defecto: `'text'`).
- **variant**: `'primary' | 'secondary' | 'tertiary'` — Variante visual (defecto: `'primary'`).
  - **primary**: Borde de control de color brand, fondo blanco.
  - **secondary**: Fondo sutil, borde neutral.
  - **tertiary**: Sin borde visible hasta hover.
- **size**: `'comfortable' | 'compact'` — Densidad (defecto: `'comfortable'`).
  - **comfortable**: 40px de altura (móvil: 44px por accesibilidad).
  - **compact**: 32px de altura (móvil: forzado a 44px).
- **error**: `string` — Mensaje de error. Si está presente, el input muestra estado error con `aria-invalid="true"`.
- **loading**: `boolean` — Si es `true`, el input se deshabilita y muestra spinner (defecto: `false`).
- **disabled**: `boolean` — Inhabilita el input (defecto: `false`).
- **readOnly**: `boolean` — Campo de solo lectura con indicación visual (defecto: `false`).
- **clearable**: `boolean` — Muestra botón para limpiar el contenido (defecto: `false`). Disponible solo para tipos `search`, `email` y cuando hay contenido.
- **onClear**: `() => void` — Callback al hacer clic en el botón de limpiar.
- **icon**: `React.ReactNode` — Ícono opcional a la izquierda del input.
- **placeholder**: `string` — Texto de ayuda (no reemplaza la etiqueta).

Hereda todas las propiedades estándar de `HTMLInputElement` excepto `size`.

## Variantes

### Primary (defecto)
Borde de control con cambios sutiles en hover. Para campos que esperan entrada activa.

```tsx
<Input label="Correo" variant="primary" type="email" />
```

### Secondary
Fondo sutil con borde más visible. Para campos de entrada secundaria.

```tsx
<Input label="Búsqueda" variant="secondary" type="search" clearable />
```

### Tertiary
Sin borde visible, solo en hover. Para campos integrados en contexto abierto.

```tsx
<Input label="Filtro" variant="tertiary" type="text" />
```

## Densidades

### Comfortable (defecto, 40px)
Para formularios estándar y lecturas confortables.

```tsx
<Input label="Descripción" size="comfortable" />
```

### Compact (32px)
Para interfaces densas (tablas, dashboards). En móvil se fuerza a 44px por accesibilidad.

```tsx
<Input label="Filtro rápido" size="compact" />
```

## Estados

### Rest
Estado normal sin interacción.

```tsx
<Input label="Nombre" />
```

### Hover
Al pasar el mouse (solo en desktop).

### Focus
Al recibir el foco. Muestra anillo azul (`focus-ring`).

```tsx
<Input label="Email" autoFocus />
```

### Disabled
Campo deshabilitado, grisáceo, no responde a interacción.

```tsx
<Input label="Campo bloqueado" disabled />
```

### Error
Borde rojo, fondo rojo-50, mensaje de error debajo. `aria-invalid="true"`.

```tsx
<Input label="Teléfono" error="Formato inválido (ej: +56912345678)" />
```

### Readonly
Campo de solo lectura. Recibe foco pero no se puede editar. Fondo sunken.

```tsx
<Input label="ID generado" readOnly value="VT-2024-001" />
```

## Casos de uso

**Úsalo cuando…**
- Necesitas capturar texto, email, teléfono, número o URL de una sola línea.
- Debes validar en vivo (error en rojo + texto descriptivo).
- El usuario espera un campo de entrada editable con etiqueta visible.
- Necesitas soportar múltiples densidades para diferentes contextos.
- Requieres clearing button para búsqueda o filtros (tipo `search`, `email`).

**No lo uses para…**
- Múltiples líneas → usa `<Textarea>`.
- Opciones predefinidas → usa `<Select>`.
- Lógica de selección con búsqueda → usa `<Combobox>`.
- Valores booleanos → usa `<Checkbox>` o `<Radio>`.

## Accesibilidad

- **Etiqueta siempre visible**: Nunca confíes en solo placeholder. El `<label>` es obligatorio.
- **aria-invalid**: Se establece automáticamente cuando hay error.
- **aria-describedby**: Vincula el error al input cuando está presente.
- **Contraste**: 4.5:1 (texto), 3:1 (bordes). Verificado con `pnpm run check:contrast`.
- **Keyboard**: Totalmente operable por Tab, Enter/Type, Clear button accesible.
- **Focus visible**: Anillo azul nunca suprimido. En contenedores con `overflow:hidden` usa `.vt-focus-inset`.
- **Móvil**: Objetivos táctiles ≥44px, densidad forced a comfortable.

## Comportamiento responsive

- **1440px**: Ambas densidades disponibles.
- **1024px**: Ambas densidades disponibles.
- **390px (móvil)**: Densidad compact se fuerza a comfortable (44px). Font-size se incrementa a 16px para evitar zoom en iOS.

## Temas

Soporta automáticamente claro y oscuro vía tokens semánticos (`--vt-sem-*`). Ningún literal de color en el CSS.

### Claro
- Fondo: blanco (`--vt-sem-bg-surface`)
- Texto: gris muy oscuro (`--vt-sem-text-primary`)
- Borde: gris neutral (`--vt-sem-border-control`)
- Focus: azul brand (`--vt-sem-focus-ring`)

### Oscuro
- Fondo: gris oscuro (`--vt-sem-bg-surface`)
- Texto: blanco (`--vt-sem-text-primary`)
- Borde: gris oscuro elevado
- Focus: azul brand más claro

## Tipos de input soportados

- `text`: Texto general.
- `email`: Correo electrónico con validación HTML5.
- `password`: Contraseña (valor enmascarado). Etiqueta siempre visible.
- `tel`: Teléfono con sugerencias de formato según navegador.
- `number`: Número con spinner (navegador lo proporciona).
- `search`: Texto con clearing button (si `clearable={true}`).
- `url`: URL con validación HTML5.

## Ejemplos

### Formulario básico
```tsx
<form onSubmit={handleSubmit}>
  <Input
    id="name"
    label="Nombre completo"
    type="text"
    placeholder="Ej: Juan Pérez"
    required
  />
  <Input
    id="email"
    label="Correo institucional"
    type="email"
    placeholder="nombre@institucion.cl"
    required
  />
  <Input
    id="password"
    label="Contraseña"
    type="password"
    required
  />
  <button type="submit">Registrarse</button>
</form>
```

### Con validación en vivo
```tsx
const [password, setPassword] = useState('');
const [strengthError, setStrengthError] = useState('');

const validatePassword = (value: string) => {
  if (value.length < 8) {
    setStrengthError('Mínimo 8 caracteres');
  } else if (!/[A-Z]/.test(value)) {
    setStrengthError('Debe contener mayúsculas');
  } else if (!/\d/.test(value)) {
    setStrengthError('Debe contener números');
  } else {
    setStrengthError('');
  }
};

<Input
  id="password"
  label="Contraseña"
  type="password"
  value={password}
  onChange={(e) => {
    setPassword(e.target.value);
    validatePassword(e.target.value);
  }}
  error={strengthError}
/>
```

### Con clearing button (búsqueda)
```tsx
const [query, setQuery] = useState('');

<Input
  id="search"
  label="Buscar necesidades"
  type="search"
  value={query}
  onChange={(e) => setQuery(e.target.value)}
  clearable={true}
  onClear={() => setQuery('')}
  placeholder="Ej: agua potable"
/>
```

### Estados deshabilitado y readonly
```tsx
<Input
  id="reference"
  label="Número de referencia"
  type="text"
  value="VT-2024-12345"
  readOnly
/>

<Input
  id="disabled-field"
  label="Este campo está bloqueado"
  type="text"
  disabled
/>
```

### Con loading
```tsx
const [isLoading, setIsLoading] = useState(false);

const handleVerify = async () => {
  setIsLoading(true);
  await verifyEmail(email);
  setIsLoading(false);
};

<Input
  id="email"
  label="Correo a verificar"
  type="email"
  value={email}
  loading={isLoading}
  disabled={isLoading}
/>
```

## Especificaciones de tokens

- **Espaciado**: `--vt-space-xs`, `--vt-space-sm`, `--vt-space-md`
- **Radios**: `--vt-radius-sm` (bordes), `--vt-radius-xs` (botón clear)
- **Colores semánticos**: `--vt-sem-bg-*`, `--vt-sem-text-*`, `--vt-sem-border-*`, `--vt-sem-int-*`, `--vt-sem-fb-danger-*`
- **Tipografía**: `--vt-font-body`, `--vt-font-ui`
- **Movimiento**: `--vt-motion-fast` (100ms)
- **Densidad**: `--vt-density-control` (40px comfortable, 32px compact)

Ningún token primitivo (`--vt-p-*`) se escribe en este componente. Todos los estilos se derivan de la capa 2 (semántica).

## Testing

```bash
# Pruebas unitarias + accesibilidad
pnpm run test input

# Verificar contraste WCAG AA
pnpm run check:contrast

# Recorrido por teclado
# Abre en navegador y prueba: Tab, Enter, Escape
```

## WCAG 2.2 AA Compliance

- ✅ **4.5:1 contraste** de texto sobre fondos.
- ✅ **3:1 contraste** de bordes de control.
- ✅ **Operabilidad por teclado**: Tab, Focus, Clear button.
- ✅ **Focus visible**: Anillo nunca suprimido.
- ✅ **aria-invalid** y **aria-describedby** para errores.
- ✅ **Etiquetas asociadas** (`<label for>`).
- ✅ **Objetivos ≥44px** en móvil.
- ✅ **prefers-reduced-motion** respetado.

## Cambios recientes

- **v1.0.0**: Implementación inicial (L-038). Herencia de Button (variantes, densidades, tokens). Soporta error, readonly, loading, clearing button, validación en vivo.
