# Prompt — Claude Code: diseño roto en índices / formularios de listado

Copia entero como primer mensaje. WIP=1 de UI: **alinear pantallas de listado y alta** al shell y al design system. No es un rediseño de marca ni un módulo de producto nuevo.

---

## Contexto

Hogar: `F:\Code\VT`. App: `apps/web`. Tokens: `packages/ui/src/styles/tokens.css`. Componentes: `@vt/ui` (Button, Input, Textarea, Select, Checkbox, Empty State si existe). Referencia de shell y pantallas: `specs/001-vs01-ui/design/30-shell.html` … y listados que ya se ven bien (p. ej. Necesidades). Checklist: `.claude/agents/ui-ux.md`. **Prohibido Tailwind.** Cero literales de color; solo `--vt-sem-*`, `--vt-space-*`, `--vt-radius-*`, `--vt-font-*`, `--vt-density-*`. DoD de componente: 7 puntos en `CLAUDE.md`. No edites `definicion/`. No contestes P-*.

Evidencia del dueño (producción `www.vinculaterritorio.cl`, sesión real con org «Cybersecurity For All Spa»): el diseño **se rompe** en varias rutas — controles nativos del navegador, filas de filtros desalineadas, formularios de alta en una sola franja horizontal, empty states con CTA duplicado, y en la landing el header se solapa.

## Quiebre (traducido de las capturas)

Patrones rotos (repiten en varias pantallas; arrégalos de una vez, no con CSS suelto por página):

1. **Controles nativos** — `<input>`, `<select>`, `<button>`, `<ul>` azul subrayado sin `@vt/ui` / CSS modules de tokens. Se ve «HTML crudo» dentro de un shell pulido.
2. **Fila de filtros** — label + campo con alturas distintas; «Buscar» queda más abajo que los `Select`; checkbox a la derecha sin alinear a la línea base de controles.
3. **Formulario de alta en una sola fila** — Input + Select + Textarea + botón en flex horizontal: el textarea empuja labels, el botón estira a altura absurda, campos quedan estrechos («Ámbito», «Cuál»).
4. **Empty state** — mucho vacío; CTA «Crear…» en el header **y** otra vez dentro del vacío (Proyectos). Una sola acción primaria.
5. **Landing `/`** — en el header, «Cómo funciona» y «Iniciar sesión» se solapan / colisionan.

Rutas observadas (revisa el código actual; producción puede ir detrás del árbol):

| Ruta | Síntoma |
|---|---|
| `/` (landing) | Nav: enlace y botón de login se pisan |
| `/needs/new` | Formulario usable pero ancho/jerarquía flojos; no es el peor |
| `/capabilities` | Filtros: Buscar desalineado vs De quién / Validación |
| `/organizations` | Buscador + botón nativos; lista como viñetas azules |
| `/projects` | Filtros torcidos; empty con **dos** «Crear un proyecto» |
| `/agreements` | Alta inferior: Input + Tipo + Fecha + Resumen(textarea) + botón en una fila rota |
| `/funding` | Buscar + botón + toggle desalineados; empty flotando |
| `/internships` | Formulario «Nueva oportunidad» al pie, estilo nativo, desconectado |
| `/training` | «Nueva brecha» / «Nueva oferta»: 5–6 campos en una fila; botón gris |
| `/knowledge` | Tema/Buscar y Nuevo activo/Tipo/Crear: inputs y botones nativos |

Referencia de **bien**: shell (SideNav + TopBar), listado de Necesidades, botón «+ Registrar necesidad». Todo lo de arriba debe sentirse de la misma familia.

## Contrato de UI que debes dejar

- Toda interacción de listado/alta usa **Button, Input, Textarea, Select, Checkbox** de `@vt/ui` (o el Empty State de Tanda 2 si ya está en el paquete). Nada de apariencia de control del SO.
- **Toolbar de filtros:** una sola fila (o wrap limpio bajo 1024) con `align-items` coherente: misma densidad de control (`--vt-density-control`), labels visibles encima, gap por `--vt-space-*`. En móvil (<768) apilar; objetivos táctiles ≥44px.
- **Alta / «nuevo» en la misma página:** no meter Textarea en la misma franja que inputs de una línea. Patrón: bloque con título, grid 1–2 columnas (1440), textarea a ancho completo, acciones al pie (primario a la derecha o según shell ya usado en `/needs/new`). Si el alta es secundaria al empty, un solo CTA que lleve al bloque o a `/…/new`.
- **Empty state:** un mensaje + una frase + **como máximo un** botón primario. Si ya hay CTA en el header de página, el empty no lo duplica (enlace textual o nada).
- **Tablas / listas:** fila accionable = enlace o botón real en la celda de título (nunca `onclick` en `<tr>`). Misma plantilla visual que Necesidades/Proyectos si ya existe componente compartido.
- **Landing:** nav sin solape a 1440 / 1024 / 390; gap y wrap; el botón no tapa el enlace.
- Guardar ≠ publicar y copy de producto: no los reescribas salvo que un control roto los oculte.
- `organizationId` no viaja del cliente. No inventes columnas que la API no devuelve.

## Pasos

1. Inventario: abre cada ruta de la tabla en código (`apps/web/src/app/(protected)/…` y landing). Lista qué archivos usan `<input`/`<select`/`<button` nativos o CSS sin tokens.
2. Extrae o reutiliza un patrón compartido si hace falta (p. ej. `ListFilters`, `InlineCreate` prohibido en fila única con textarea) — solo si evita copiar el mismo bug 8 veces. No crees un design system paralelo.
3. Arregla **organizations, knowledge, agreements, training, internships, funding, projects, capabilities** y la **landing**. `/needs/new` solo si queda fuera de familia tras el resto.
4. Verifica en 1440 / 1024 / 390 (o Playwright viewports). Tema claro; si tocas tokens, `pnpm run check:contrast`.
5. `pnpm --dir apps/web exec tsc --noEmit` · tests web que existan · `pnpm run check:contrast` desde la raíz si tocaste tokens.
6. Entrega: diff + lista ruta→antes/después. No commit/push salvo que el dueño lo pida.

## Fuera de alcance

Auth0, P-05/P-26, Gemini, CI, cambiar tokens de marca, inventar datos en tablas, “mejorar” copy de negocio, Tailwind, emojis como iconos.

## Objeción obligatoria (una frase)

¿Alguna pantalla sigue con control nativo del navegador a la vista? ¿Hay dos CTA primarios para la misma acción? ¿Hay literales de color?

Empieza por el inventario del paso 1 y luego `/organizations` + `/knowledge` (los más crudos); después formularios de alta en fila y filtros; al final la landing.
