# Tanda 2 UI Components — Guía de Uso

Componentes de Tanda 2 implementados para VS-01: **Combobox**, **Alert**, **Toast**, **Card**, **Skeleton**, **EmptyState**.

## 1. Combobox

### Cuándo usar
- Seleccionar un valor de una lista grande de opciones con búsqueda
- Permitir filtrado en tiempo real
- Reemplazar Select cuando hay más de 10–15 opciones

### Cuándo NO usar
- Para 3–5 opciones (usa Select en su lugar)
- Cuando no necesitas búsqueda (usa Select)
- Para entradas de texto libre (usa Input)

### Propiedades
```tsx
<Combobox
  label="Selecciona territorio"
  options={[
    { value: "t1", label: "Ñuble" },
    { value: "t2", label: "Bio Bío" },
  ]}
  value={selectedValue}
  onValueChange={(val) => setSelectedValue(val)}
  placeholder="Buscar territorio..."
  error={errorMessage}
  clearable
  size="comfortable" // o "compact"
/>
```

### Estados
- **rest** (default)
- **focus** (borde y ring con brand-600)
- **disabled**
- **error** (borde y error message rojo)

### Densidades
- **comfortable** (40px default)
- **compact** (32px, datos masivos)

---

## 2. Alert

### Cuándo usar
- Notificar al usuario de estados (éxito, advertencia, error, información)
- Dentro de una página, no en notificación flotante
- Cuando necesitas que el usuario reconozca el mensaje antes de continuar

### Cuándo NO usar
- Para notificaciones efímeras (usa Toast)
- Para confirmaciones peligrosas (usa Dialog)
- Para simples tooltips (usa title o Tooltip)

### Propiedades
```tsx
<Alert
  variant="success" // "success" | "warning" | "danger" | "info"
  title="Guardado"
  description="Tu cambio se aplicó correctamente"
  action={{
    label: "Deshacer",
    onClick: () => undo(),
  }}
  dismissible
  onDismiss={() => setShowAlert(false)}
  size="comfortable" // o "compact"
  returnFocusTo={botonGuardarRef} // opcional: adónde va el foco al cerrar
  headingLevel={3} // 3 por defecto | 2 | 4 | "none": ver «Nivel del título»
/>
```

### Nivel del título (issues 255 y 337)
El título es un encabezado, y su nivel lo decide el sitio donde cae el aviso:
- `3` (por defecto): dentro de una sección que ya tiene su `<h2>`;
- `2`: justo debajo del `<h1>` de la página;
- `"none"`: el aviso va **antes** del `<h1>` de la página —los que pinta el `Shell`
  por encima del contenido—. Ahí no hay nivel bueno: con `h2` queda un apartado
  por delante del título de la pantalla y quien navega por encabezados lo
  encuentra antes que la página. El título se pinta igual, como párrafo, y el
  aviso se sigue anunciando entero por su `role`.

`axe` no marca un `h2` puesto antes del `h1` (sólo mira que no se salte un nivel
al bajar): que pase `axe` no dice que el nivel esté bien elegido.

### Foco al cerrar (issue 270)
El botón de cerrar desaparece con el aviso; antes el foco caía a `<body>`.
Ahora, al cerrar con el botón (clic, Enter o Espacio), el foco va a:
1. `returnFocusTo` si se pasa (elemento o ref) y sigue en el documento;
2. si no, el elemento que tenía el foco antes de entrar al aviso;
3. si no, el antepasado más cercano con `tabindex` (p. ej. el contenedor de avisos de `useAvisoConFoco`);
4. si no, `main#contenido`, y si no existe, el primer `<main>` (se le da `tabindex="-1"` si no tenía).

Sólo se mueve si el foco estaba dentro del aviso o perdido en `<body>`. El aviso
**nunca toma el foco al montarse**: si una pantalla quiere llevar el foco al aviso
tras una acción, lo hace ella (`useAvisoConFoco`). Escape no cierra: un Alert no
es modal; Escape es del Dialog.

### Variantes
- **success** (verde, ✓)
- **warning** (ámbar, ⚠)
- **danger** (rojo, ✕)
- **info** (azul, ℹ)

---

## 3. Toast

### Cuándo usar
- Notificaciones transitivas (auto-dismiss tras 5s)
- Confirmación de acciones (guardado, eliminado, etc.)
- En flujos de interacción rápida
- Múltiples toasts simultáneos (posición superior derecha)

### Cuándo NO usar
- Para información que debe permanecer visible
- Advertencias críticas (usa Alert)
- Para requerir acción del usuario (usa Dialog)

### Propiedades
```tsx
<Toast
  id="t-001"
  variant="success"
  title="Cambios guardados"
  description="Tu necesidad se actualizó"
  duration={5000} // ms, 0 para no auto-dismiss
  action={{
    label: "Deshacer",
    onClick: () => undo(),
  }}
  onDismiss={(id) => removeToast(id)}
/>
```

### Implementación común (con manager)
```tsx
const [toasts, setToasts] = useState<Toast[]>([]);

const addToast = (t) => setToasts([...toasts, t]);
const removeToast = (id) => setToasts(toasts.filter(t => t.id !== id));

// En render:
<div className="toast-container">
  {toasts.map(t => (
    <Toast key={t.id} {...t} onDismiss={removeToast} />
  ))}
</div>
```

---

## 4. Card

### Cuándo usar
- Contenedor para secciones de contenido
- Separación visual sin diálogo
- Agrupación de información relacionada

### Cuándo NO usar
- Para layouts simples (usa div)
- Para popovers (usa Popover)

### Propiedades
```tsx
<Card variant="elevated"> {/* "default" | "elevated" | "outlined" */}
  <h3>Título</h3>
  <p>Contenido</p>
</Card>
```

### Variantes
- **default** (sin decoración)
- **elevated** (sombra suave, `--vt-sem-elev-raised`)
- **outlined** (borde sutil)

---

## 5. Skeleton

### Cuándo usar
- Placeholder de carga mientras se obtienen datos
- Mostrar la forma del contenido que se espera

### Cuándo NO usar
- Para giros sin contenido (usa spinner)
- Para mensajes de estado (usa EmptyState)

### Propiedades
```tsx
<Skeleton variant="text" width="200px" height="14px" />
<Skeleton variant="circular" width="40px" height="40px" />
<Skeleton variant="rectangular" width="100%" height="100px" />
```

### Variantes
- **text** (14px alto, radio xs)
- **circular** (40px × 40px, para avatares)
- **rectangular** (100px alto, para imágenes)

### Nota
La animación shimmer se deshabilita en `prefers-reduced-motion: reduce`.

---

## 6. EmptyState

### Cuándo usar
- Página vacía (sin elementos en tabla)
- Resultado sin matches en búsqueda
- Primer acceso (onboarding)
- Error sin recuperación inmediata

### Cuándo NO usar
- Para estado de carga (usa Skeleton)
- Para notificaciones transitorias (usa Toast)

### Propiedades
```tsx
<EmptyState
  icon={<IconDocuments />}
  title="Sin necesidades"
  description="Crea tu primera necesidad para comenzar"
  action={{
    label: "Crear necesidad",
    onClick: () => openForm(),
  }}
  headingLevel={2} // obligatorio (#279): 2 bajo el h1, 3 bajo un h2 de sección
  size="comfortable" // o "compact"
/>
```

### Estructura
Icono (si se proporciona) → Título → Descripción → CTA.

---

## Accesibilidad (WCAG 2.2 AA)

✅ **Todos los componentes pasan**:
- Contraste de 4.5:1 para texto, 3:1 para bordes
- Operables íntegramente por teclado (Tab, Enter, Space, Escape)
- Etiquetas visible y `aria-label` o `aria-describedby`
- `role` correcto en cada elemento
- Sin `aria-label` sin role
- Tests axe sin violaciones

✅ **Densidad responsive**:
- Móvil (≤767px): solo comfortable, 44px mín objetivos táctiles
- Tablet (768–1024px): compact disponible, 40px comfortable
- Desktop (1440px+): ambas densidades, 40px comfortable / 32px compact

✅ **Tema (light/dark)**:
- Ambos tema verificados con `check:contrast`
- Tokens `--vt-sem-*` únicos, sin primitivos (`--vt-p-*`)
- Sin literales de color

✅ **Movimiento**:
- Duraciones: 100ms (fast), 150ms (base), 250ms (slow)
- Respeta `prefers-reduced-motion: reduce`

---

## Token Rules (Obligatorio)

Ningún componente escribe:
- ❌ `--vt-p-*` (primitivos: solo CAPA 1)
- ❌ `--vt-font-body` (no existe, usa `--vt-font-ui`)
- ❌ `--vt-ease-out` (usa `--vt-ease-standard`, `--vt-ease-enter`, `--vt-ease-exit`)
- ❌ Literales de color (`#...`, `rgb()`, `hsl()`)

Solo permitido:
- ✅ `--vt-sem-*` (semánticos)
- ✅ `--vt-space-*` (espaciado)
- ✅ `--vt-radius-*` (bordes)
- ✅ `--vt-font-ui`, `--vt-font-mono`
- ✅ `--vt-motion-*`, `--vt-ease-*`
- ✅ `--vt-density-*` (densidad)
- ✅ `--vt-border-*`, `--vt-ring-*`

---

## Verificación antes de merge

```bash
# Tests unitarios + axe
pnpm --dir packages/ui test

# Contraste WCAG AA
pnpm run check:contrast

# TypeScript
pnpm run typecheck

# Build
pnpm run build
```

Todos deben pasar antes de mergear a `dev`.
