# Plan de construcción — de los tokens a las interfaces

Responde a dos preguntas: **cómo se lleva esto a Claude Code** y **en qué orden se construyen
las interfaces** para no rehacer trabajo.

---

## 1 · Puesta en marcha en el repositorio

```bash
# en la raíz del proyecto destino
cp -r design_handoff_vinculaterritorio/tokens/tokens.css   src/styles/tokens.css
cp    design_handoff_vinculaterritorio/CLAUDE.md            CLAUDE.md
mkdir -p scripts && cp design_handoff_vinculaterritorio/scripts/check-contrast.mjs scripts/
mkdir -p docs/design && cp -r design_handoff_vinculaterritorio/referencias docs/design/
```

En `package.json`:

```json
{
  "scripts": {
    "check:contrast": "node scripts/check-contrast.mjs src/styles/tokens.css",
    "check:a11y": "vitest run --dir src/components --testNamePattern axe"
  }
}
```

`CLAUDE.md` en la raíz es lo que hace que el agente respete el sistema sin que se lo repitas en
cada prompt. `check:contrast` es lo que impide que alguien «ajuste un azul» y rompa el
cumplimiento sin enterarse. Ambos son obligatorios antes de escribir el primer componente.

Importa `tokens.css` una sola vez, en el entrypoint, antes que cualquier estilo de componente.
Si el codebase usa Tailwind, no dupliques valores: genera el tema desde las variables
(`colors: { 'sem-int-rest': 'var(--vt-sem-int-rest)' }`) para que la fuente siga siendo una.

---

## 2 · Orden de construcción

El orden no es alfabético ni por dificultad: es por **quién depende de quién**. Construir una
pantalla antes que el shell, o una tabla antes que el badge, obliga a rehacerla.

### Tanda 0 — Fundaciones de código (antes de cualquier componente)

Tokens, reset base, proveedor de tema (claro/oscuro) y de densidad, utilidades de foco. Sin UI
visible. Termina cuando `check:contrast` pasa en verde en ambos temas.

### Tanda 1 — Átomos (7)

`Button` · `Input` · `Textarea` · `Select` · `Checkbox` · `Radio` · `Status Badge`

Son los que fijan el lenguaje de estados. Empieza por **Button**: sus cinco estados, sus cuatro
variantes (primario, secundario, terciario/texto, destructivo) y su tratamiento de `loading` y
`disabled` son la plantilla que copian todos los demás. Si Button queda bien, los seis siguientes
salen en la mitad de tiempo.

### Tanda 2 — Moléculas (6)

`Combobox` · `Alert` · `Toast` · `Card` · `Skeleton` · `Empty State`

Combobox es el más caro de la tanda: teclado completo (flechas, Home/End, escritura por
tipeo, Esc), `aria-activedescendant`, y **opciones deshabilitadas resueltas contra el ecosistema
del contexto activo**, no contra una lista fija. Hazlo con la lógica de contexto real desde el
principio; convertirlo después es reescribirlo.

### Tanda 3 — Organismos (5)

`Table/List` · `Stepper` · `Timeline` · `Modal` · `Drawer`

**Table es el componente central de este producto** y el que más decisiones arrastra: fila
accionable por enlace real, orden, selección múltiple con barra de acciones, paginación, dos
densidades, comportamiento responsive (a 390px la tabla se convierte en lista de tarjetas, no
en scroll horizontal). Presupuéstalo como tres componentes, no como uno.

### Tanda 4 — Específicos de dominio (3)

`Context Selector (IAM)` · `AI Suggestion Panel` · estados `Error` y `Permission`

Aquí vive la mayor parte de las reglas duras de producto: recálculo de permisos al conmutar
contexto, distinción original/sugerencia, «aplicada con edición», errores que dicen qué hacer.
Escribe primero las pruebas de esas reglas y después el componente.

### Tanda 5 — Shell y pantallas

Primero el **shell**: barra de contexto, navegación lateral colapsable, breadcrumb, área de
contenido. Después, en este orden:

1. **Bandeja «Mi trabajo»** — valida Table en su caso más exigente.
2. **Detalle de necesidad** con panel de IA y timeline de auditoría — valida Tanda 4.
3. **Formulario largo por pasos (WF-08, 7 pasos)** con guardado de borrador — valida Stepper y
   la regla guardar ≠ publicar.
4. **Cambio de contexto**, pantalla completa y drawer, misma construcción.
5. **Estado degradado**: IA caída + permiso denegado por acceso a URL directa.

Cada una en 1440, 1024 y 390. La 5 va al final a propósito: no se puede diseñar bien la caída de
un sistema que todavía no existe.

---

## 3 · Cómo pedírselo a Claude Code

Un componente por sesión, un PR por componente. Prompt tipo:

> Implementa el componente **Table/List** de VinculaTerritorio en `src/components/table/`.
>
> Lee primero `CLAUDE.md` y `src/styles/tokens.css`. La referencia visual es
> `docs/design/referencias/VS-02 01 Sistema de tokens.dc.html` (sección Densidad, tabla en ambos
> modos) — recréala con los patrones de este codebase, no copies el HTML.
>
> Requisitos:
> - Fila accionable mediante un enlace real en la celda de título. Nada de onclick sobre `tr`.
> - Orden por columna, paginación, selección múltiple con barra de acciones flotante (elevación
>   overlay).
> - Densidades comfortable (fila 44) y compact (fila 36) desde `--vt-density-*`.
> - A 390px se convierte en lista de tarjetas; nunca scroll horizontal.
> - Estados: normal, cargando (skeleton), vacío, error, sin permiso.
> - Cero literales de color, cero `--vt-p-*`.
>
> Antes de terminar: corre `npm run check:contrast` y una prueba de recorrido por teclado, y
> escribe la regla de uso («úsalo cuando… / no lo uses para…») en el README del componente.

Tres hábitos que cambian el resultado:

- **Adjunta siempre la referencia HTML**, no una captura. El agente lee mejor código que píxeles.
- **Pide la prueba antes que el componente** cuando hay una regla de producto en juego
  (permisos, «aplicada con edición», guardar ≠ publicar). La regla queda fijada en un test, no
  en una conversación.
- **Cierra cada PR con la definición de terminado** de `CLAUDE.md`. Los siete puntos son
  verificables; no dejes que el agente los declare cumplidos sin ejecutarlos.

---

## 4 · Qué falta del lado del diseño

El código no puede adelantar a las decisiones. Bloqueantes por orden de urgencia:

| # | Decisión | Bloquea |
|---|---|---|
| 1 | **Familia de iconos** (set licenciado, o Lucide/Phosphor si no lo hay) | Toda la Tanda 1. Los glifos actuales son provisionales. |
| 2 | Elección de tema: `prefers-color-scheme` o preferencia persistida en el perfil | Tanda 0 (proveedor de tema) |
| 3 | Densidad por defecto de un usuario nuevo | Tanda 0 |
| 4 | Manual de marca institucional, si existe | Nada aún; entra por la capa tenant sin tocar componentes |
| 5 | Gobierno de rampas de tenant: quién valida y con qué herramienta | Puesta en producción multi-tenant |

Con la 1 resuelta **como default de trabajo (Lucide, L-023; P-20 ratifica)**, la Entrega 3 de pantallas vive en el repo:

`specs/001-vs01-ui/design/30-shell.html` … `34-conversion-historial.html`

La Entrega 2 (anatomía 21 componentes) sigue pendiente como hoja única; los átomos 01–10 cubren familias. CODE-04 recrea 30–34 en Next, no copia el HTML.

---

## 5 · Qué se verifica y cuándo

| Momento | Verificación |
|---|---|
| En cada commit | `check:contrast` en ambos temas |
| En cada componente | `axe` sin violaciones · recorrido por teclado · los 5 estados · las 2 densidades |
| En cada pantalla | 1440 / 1024 / 390 · foco visible en todo el recorrido · objetivos ≥44px en móvil |
| Antes de release | Lectura completa con lector de pantalla de las 5 pantallas · prueba con `prefers-reduced-motion` activo · prueba en escala de grises (ningún significado se pierde) |

La prueba en escala de grises es la más barata y la que más incumplimientos encuentra: si un
estado deja de distinguirse sin color, el componente no cumple.
