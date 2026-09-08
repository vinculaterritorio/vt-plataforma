# Handoff: VinculaTerritorio VS-01 — sistema visual y construcción de interfaces

## Overview

VinculaTerritorio (VS-01) es una plataforma SaaS multi-tenant para la gestión de necesidades
y desafíos territoriales en ecosistemas de innovación regional en Chile. Usuarios: gestores
institucionales, secretarías técnicas regionales, consultoras. Sesiones largas, alta densidad
de datos, contexto organizacional conmutable (IAM), asistencia de IA acotada.

Este paquete contiene **el sistema de diseño de la v2** — tres capas de tokens, tipografía,
espaciado, elevación, densidad, movimiento, foco y modo oscuro — más el plan de construcción
de los 21 componentes y las 5 pantallas que aún no están implementadas.

El ZIP de direcciones de color/tipografía (`UI mockups, color directions and typography.zip`)
vive aquí (T-00; antes estaba suelto en la raíz). Catálogo de roles de producto: `data/roles.md`.

Estado a la fecha del handoff:

| Entrega | Contenido | Estado |
|---|---|---|
| 1 — Sistema | Tokens (3 capas + tenant), tipografía, espaciado, elevación, radios, densidad, movimiento, foco, modo oscuro, contraste medido | **Completa** — en `referencias/` y `tokens/tokens.css` |
| 2 — Componentes | 21 componentes con anatomía, estados y reglas de uso | Pendiente (bloqueada por la familia de iconos) |
| 3 — Pantallas | Shell + 5 pantallas en 1440 / 1024 / 390 | Pendiente |

## About the Design Files

Los archivos `.dc.html` de `referencias/` son **referencias de diseño escritas en HTML**:
prototipos que muestran el aspecto y el comportamiento buscados, no código de producción para
copiar. La tarea es **recrear estos diseños en el entorno del codebase destino** (React, Vue,
SwiftUI, lo que exista) usando sus patrones y librerías establecidos. Si todavía no hay
entorno, elige el marco adecuado al proyecto e impleméntalos ahí.

La excepción es `tokens/tokens.css`: ese archivo **sí es código de producción**. Es la fuente
única de verdad del sistema visual y se consume tal cual (o se transpila a la forma que use el
codebase — objeto JS, tema de Tailwind, variables de Sass — manteniendo los mismos nombres).

## Fidelity

**Alta fidelidad (hifi).** Los colores, tipografías, tamaños, interlineados, radios, sombras y
razones de contraste son finales y están medidos, no estimados. Recréalos con exactitud.

Dos salvedades:

1. La **iconografía es provisional**. Los especímenes usan glifos de texto (`◐ ● ✦`) como
   marcador de posición. La familia de iconos es una decisión abierta (ver TBD).
2. Los **componentes y las pantallas** todavía no existen como diseño. Lo que hay es el sistema
   y las reglas; el plan de construcción está en `PLAN-DE-CONSTRUCCION.md`.

## Design Tokens

Fuente única: `tokens/tokens.css`. Nomenclatura de tres capas, y la regla que las ordena:

```
--vt-p-<familia>-<paso>        Capa 1 · primitivo.  PROHIBIDO en componentes.
--vt-tenant-brand-<paso>       Capa 1b · marca conmutable por organización.
--vt-sem-<rol>                 Capa 2 · semántico.  Lo único que consume un componente.
--vt-cmp-<componente>-<parte>  Capa 3 · componente.  Solo con decisión irreductible.
```

### Rampas primitivas (11 pasos, generadas en OkLCh a luminosidad perceptual fija)

| Familia | 50 | 300 | 500 | 600 | 700 | 900 | 950 |
|---|---|---|---|---|---|---|---|
| neutral (h266 c.018) | `#F8F8FA` | `#C9CDD6` | `#888E99` | `#6B707B` | `#545962` | `#2F3238` | `#1E2025` (+ `1000 #111316`) |
| brand (h266 c.155) | `#F2F9FF` | `#ACCCFF` | `#6188EB` | `#4569C9` | `#3352A7` | `#192D65` | `#0E1D46` |
| accent · cobre (h55) | `#FFF5EC` | `#FFBC8F` | `#CD732B` | `#AC5500` | `#8D3F00` | `#532100` | `#391400` |
| success | `#F0FCF3` | `#9FDFB4` | `#43A46B` | `#1B854F` | `#006B3B` | `#003D1E` | `#002912` |
| warning | `#FFF7EB` | `#EEC785` | `#B88300` | `#986400` | `#7C4E00` | `#492A00` | `#311B00` |
| danger | `#FFF3F0` | `#FFB0A3` | `#E05E52` | `#BD3E35` | `#9C2923` | `#5D110E` | `#400806` |
| info | `#EEFAFF` | `#96D4FF` | `#3294DC` | `#0075BB` | `#005D9B` | `#00345D` | `#002240` |

El paso significa lo mismo en todas las familias: **600** relleno interactivo, **700** texto
sobre blanco, **300** texto sobre oscuro, **50/100** superficie teñida, **500** borde de control
y anillo de foco.

### Semánticos — los 40 tokens que usan los componentes

Están todos en `tokens/tokens.css` con su valor claro y su valor oscuro. Los grupos son:
`bg-*` (canvas, sunken, surface, raised, overlay, scrim) · `text-*` (primary, secondary,
tertiary, disabled, on-fill, link) · `border-*` (subtle, default, strong, control) ·
`int-*` (rest, hover, active, on-fill, subtle-rest/hover/active, selected-bg/border,
disabled-bg/text/border) · `focus-ring` · `fb-{success,warning,danger,info}-{surface,border,text,solid}`
· `ai-{surface,border,text,marker}` · `elev-{raised,overlay,modal,popover}`.

### Tipografía

Familias: `Libre Franklin` (UI, pesos 400/500/600/700) e `IBM Plex Mono` (IDs, códigos, cifras
en columna, pesos 400/500/600). Fallbacks declarados en `--vt-font-ui` y `--vt-font-mono`.
Carga por CDN de Google Fonts (decisión del cliente); si la red del organismo bloquea CDN
externos, autoalojar los `.woff2` sin cambiar los tokens.

| Rol | px / peso / interlineado / tracking | Uso |
|---|---|---|
| display | 32 / 700 / 1.12 / −0.022em | Acceso y portada de ecosistema. Nunca dentro de la app. |
| title | 24 / 700 / 1.2 / −0.018em | Título de pantalla. Uno por vista, siempre el `h1`. |
| heading | 19 / 600 / 1.3 / −0.01em | Sección, cabecera de card, título de modal. |
| subheading | 16 / 600 / 1.35 / 0 | Grupo de campos, paso del stepper. |
| body | 14.5 / 400 / 1.6 / 0 · compact 13.5 / 1.5 | Prosa y celdas. Measure 68ch; formulario 44ch. |
| label | 13 / 600 / 1.35 / 0 | Etiqueta de campo, siempre visible. |
| overline | 11 / 600 / 1 / +0.07em, mayúsculas | Cabecera de columna, microetiqueta. Máx. 3 palabras. |
| caption | 12.5 / 400 / 1.45 / 0 | Ayuda, marca de tiempo, enunciado de visibilidad. |
| mono | 12.5 / 500 / 1.35 / 0, `tabular-nums` | Identificadores, códigos, cifras comparables, RUT. |

### Espaciado, radios, medidas

Escala base 4, **siempre por nombre**: `hair 2 · xs 4 · sm 8 · md 12 · lg 16 · xl 24 · 2xl 32 ·
3xl 48 · 4xl 64`. `sm` separa elementos de un grupo, `lg` grupos dentro de una card, `xl`
secciones, `3xl` bandas de pantalla.

Radios: `xs 4` badge · `sm 6` control · `md 8` card · `lg 12` modal · `pill 999` chip.
Bordes: 1px en todo; **2px queda reservado al anillo de foco** y a nada más.
Medidas: prose `68ch`, formulario `44ch`, ayuda `56ch`. La tabla es la excepción y ocupa el
ancho disponible.

### Elevación — 5 niveles, sombra y borde siempre juntos

`0 flat` (sin sombra, borde subtle: tabla, lista, contenido en card) · `1 raised` (card, panel,
barra fija — nivel por defecto) · `2 overlay` (drawer, panel de IA anclado, barra de selección
múltiple) · `3 modal` (solo con scrim y foco atrapado, solo para lo irreversible) ·
`4 popover` (combobox abierto, menú de fila, selector de contexto; sin scrim, cierra con Esc).

En modo oscuro la sombra casi no se percibe: **el nivel lo lleva la luminosidad de la
superficie** (`#111316 → #18191E → #222429 → #2C2F35`).

### Densidad

Dos modos reales, conmutados con `[data-vt-density="compact"]`:

| | fila | control | celda | cuerpo |
|---|---|---|---|---|
| comfortable | 44px | 40px | 12/14 | 14.5px |
| compact | 36px | 32px | 7/10 | 13.5px |

Es preferencia de la persona, se persiste por usuario y **no** por dispositivo. Bajo 768px el
sistema fuerza comfortable y objetivos de 44px ignorando la preferencia (ya está en el CSS).

### Movimiento

`fast 100ms` cambios de color por estado · `base 150ms` despliegue en sitio · `slow 250ms`
entrada de capa. Curvas: `standard .2,0,.38,1` · `enter 0,0,.35,1` · `exit .4,0,1,1` (la salida
dura la mitad). `prefers-reduced-motion` es obligatorio y ya está en el CSS base.

**No se anima jamás**: entrada de filas, celdas o valores de tabla; cambios de cifra; el
reemplazo de skeleton por contenido; los badges de estado; el cambio de contexto organizacional.

### Foco

`outline: 2px solid var(--vt-sem-focus-ring); outline-offset: 2px` — **el mismo token en claro y
en oscuro**. El desplazamiento de 2px no es estético: hace que el anillo se apoye en la
superficie de fondo y no en el relleno del control, donde mediría 1.51:1. En contenedores con
`overflow:hidden` se usa la clase `.vt-focus-inset` (box-shadow equivalente), nunca se recorta.

## Reglas duras — criterio de aceptación de cualquier PR

Están en `CLAUDE.md` en formato consumible por el agente. Resumen:

1. WCAG 2.2 AA mínimo: 4.5:1 en texto, 3:1 en bordes de control y estados. Nunca color como
   único portador de significado.
2. Operable por teclado íntegramente. Las filas accionables son **enlace o botón real**, jamás
   `onclick` sobre `<tr>`.
3. Objetivos táctiles ≥44px en móvil.
4. Campos de contraseña `type="password"`.
5. El combobox deshabilita opciones según el ecosistema del contexto activo, no por lista
   estática.
6. Panel de IA: original y sugerencia siempre distinguibles; nada se incorpora sin acción
   explícita; «Aplicar» toma el texto **editado por la persona**; el evento se registra como
   *aplicada con edición*.
7. Guardar ≠ publicar. La visibilidad se enuncia siempre, en texto.
8. Cambiar de contexto **recalcula** permisos ya autorizados; no otorga nuevos.
9. Los errores dicen qué pasó y qué hacer. Nunca stack traces ni información interna.
10. Ningún componente consume un token primitivo.

## Contraste medido

`scripts/check-contrast.mjs` recalcula los pares críticos leyendo `tokens.css` y falla con
código distinto de cero si alguno cae bajo su umbral. Correrlo en CI es lo que mantiene la
promesa de «medido, no estimado» cuando alguien ajuste un token o entre una marca de tenant
nueva. Valores actuales (claro / oscuro): texto primario 12.85 / 17.54 · secundario 7.04 / 11.68
· terciario 4.97 / 8.55 · etiqueta sobre relleno 5.10 / 11.37 · borde de control 3.29 / 5.65 ·
anillo de foco 3.37 / 5.52.

## Multi-tenant

La marca vive en su propia capa (`--vt-tenant-brand-*`). Un tenant sobrescribe **once
variables** en el `:root` de su instancia y nada más. Contrato de admisión de una rampa nueva:

- generada en OkLCh a las mismas 11 luminosidades;
- paso 600 ≥ 4.5:1 contra blanco;
- paso 300 ≥ 4.5:1 contra `#111316`;
- paso 500 ≥ 3:1 contra blanco **y** contra `#111316` (es el anillo de foco).

Si una marca institucional no cumple, se ajusta la luminosidad, no el tono. El cobre y los
colores de feedback **no** son conmutables: el cobre identifica la asistencia de IA en todos los
tenants y los de feedback son semántica de sistema, no identidad.

## Assets

Ninguno binario. Las fuentes vienen de Google Fonts:
`https://fonts.googleapis.com/css2?family=Libre+Franklin:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600&display=swap`.
La familia de iconos está sin decidir; los glifos actuales son provisionales.

## Files

```
design_handoff_vinculaterritorio/
├── README.md                        este archivo
├── CLAUDE.md                        reglas para el agente en el repositorio destino
├── PLAN-DE-CONSTRUCCION.md          cómo construir los 21 componentes y las 5 pantallas
├── tokens/tokens.css                CÓDIGO DE PRODUCCIÓN — fuente única del sistema visual
├── scripts/check-contrast.mjs       verificación de contraste para CI
└── referencias/
    ├── VS-02 01 Sistema de tokens.dc.html          sistema completo, ambos temas
    └── VS-02 Direcciones cromaticas y tipografia.dc.html   decisión de marca y tipografía
```

Los `.dc.html` se abren directamente en el navegador.

## TBD — decisiones abiertas

1. **Manual de marca institucional** (GORE, Corfo, secretaría técnica): sin respuesta. Si
   aparece, entra por la capa tenant; el contrato de admisión ya está escrito.
2. **Gobierno de rampas de tenant**: quién valida una marca nueva y con qué herramienta. Sin
   esto la capa tenant es una puerta abierta a incumplimientos.
3. **Elección de tema**: ¿respeta `prefers-color-scheme` o es preferencia explícita persistida
   en el perfil? Afecta al shell.
4. **Iconografía**: familia no decidida. **Bloquea la Entrega 2.**
5. **Densidad por defecto** para un usuario nuevo: comfortable o compact, según si el perfil
   dominante es gestor ocasional o secretaría técnica diaria.
