# Button

Átomo de acción. Cerrado contra Tanda 0: tokens de `packages/ui/src/styles/tokens.css`, tema vía `data-vt-theme`, densidad vía `--vt-density-*`.

## Úsalo cuando…

- Disparas una acción (guardar, enviar, pedir asistencia, descartar).
- Necesitas jerarquía: primario (una por bloque), secundario, terciario.
- El control debe respetar comfortable / compact y claro / oscuro del documento.

## No lo uses para…

- Navegación a otra vista: usa un `<a>` (o el enlace real de la celda de título en tablas).
- Confirmar lo irreversible: el modal es el que confirma; el Button solo dispara.
- Acción destructiva sin icono + texto: bloqueado por P-20 (Lucide). No hay variante `destructive` todavía.
- Decidir tema por `prefers-color-scheme` o persistir densidad en el perfil (P-17 / P-18).
- Pintar cifras o conteos en el `children` (no es KPI; un número visible necesita M-xx).

## Variantes

| Variante | Uso |
|----------|-----|
| `primary` | Una acción principal del bloque. `--vt-sem-int-*`. |
| `secondary` | Acción alternativa. Superficie sutil + `--vt-sem-border-control`. |
| `tertiary` | Acción de menor peso **sin borde** (texto). Color de enlace. |

TBD: ¿variante destructiva cuando P-20 ratifique iconos? El handoff PLAN pide cuatro variantes; sin glifo el color sería el único portador.

## Densidades

| `size` | Cómo se resuelve |
|--------|------------------|
| `comfortable` (default) | Hereda `--vt-density-control` del documento. Si `<html>` es compact, este size **no** fuerza 40px (Tanda 0 no define reset comfortable). |
| `compact` | `data-vt-density="compact"` **en el botón** (32px). No escribe perfil. |

Bajo 767px los tokens fuerzan control ≥44px también en compact (cubre 390). En 1440 y 1024 el átomo no cambia de layout. P-18 sigue abierta (default de usuario nuevo).

`type` por defecto es `button`. Un submit de formulario se pide explícito (`type="submit"`).

## Tipografía

`--vt-font-ui` (Libre Franklin). Comfortable: 13 (label). Compact: 12.5 (caption).

TBD: ¿la escala del README de handoff (label 13 vs 13.5 de la referencia `.dc.html`) debe ser token `--vt-type-*`? No se inventó capa 3.

## Estados

- **rest / hover / active** — `--vt-sem-int-*` / `subtle-*`.
- **focus-visible** — `outline: var(--vt-ring-width) solid var(--vt-sem-focus-ring); outline-offset: var(--vt-ring-offset)`. Nunca se suprime. En `overflow: hidden` el consumidor añade `.vt-focus-inset`.
- **disabled** — `--vt-sem-int-disabled-*`. Sin opacidad extra (rompería el contraste medido).
- **loading** — `aria-busy="true"` y `aria-disabled="true"`, **no** `disabled` nativo (#338): conserva el foco y sigue en el orden de tabulación, con el aspecto y el cursor de `disabled`. Glifo CSS + el texto del children (el color no va solo). Mientras dura, el botón anula su propio clic: ni `onClick`, ni envío del formulario si es `type="submit"`, ni con ratón, ni con Enter o Espacio, ni con Enter desde un campo (el envío implícito pasa por un clic al botón por defecto). Con `disabled` y `loading` a la vez manda `loading`.

Úsalo `loading` cuando la acción que disparó ESTE botón sigue en curso. No lo uses para apagar un botón que no se puede pulsar todavía (eso es `disabled`), ni escribas `disabled={guardando}` en el botón que guarda: es un `disabled` nativo y suelta el foco. Un `onSubmit` que escriba vuelve temprano si ya está enviando: `requestSubmit()` u otro botón de envío no pasan por éste.

TBD: el giro del glifo usa `--vt-motion-slow` (250ms). ¿Un spinner continuo puede superar 250ms? No se inventó 1s.

## Temas

Siguen `data-vt-theme` en `<html>` (`AppearanceProvider`). P-17 abierta: no se lee `prefers-color-scheme`.

## Verificación

```bash
pnpm --dir packages/ui test
pnpm run check:contrast
```
