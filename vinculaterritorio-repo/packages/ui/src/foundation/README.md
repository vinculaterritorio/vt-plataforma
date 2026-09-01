# Foundation (Tanda 0)

Tokens, reset, foco, proveedor de tema y densidad. Sin UI visible.

## Úsalo cuando…

- Montas el árbol de `vt-web` y necesitas `data-vt-theme` / `data-vt-density` en `<html>`.
- Un componente de tandas posteriores lee tema o densidad vía `useAppearance()`.

## No lo uses para…

- Un conmutador visible de tema o densidad (eso es producto, Tanda 5 / ajustes; P-17 y P-18 siguen abiertas).
- Decidir el tema según `prefers-color-scheme` (cerraría P-17).
- Guardar la preferencia en el perfil de persona (P-17 pregunta si el perfil es la fuente; hoy solo hay `localStorage` de dispositivo).
- Consumir `--vt-p-*` desde un componente.

## Defaults provisionales (no son decisión)

| Atributo | Valor hasta P-17 / P-18 | TBD |
|---|---|---|
| Tema | `light` | ¿Sistema (`prefers-color-scheme`) o preferencia de perfil? |
| Densidad | `comfortable` | ¿Default de un usuario nuevo? |

Bajo 768px los tokens fuerzan densidad comfortable y control ≥44px aunque el atributo sea `compact`.

## Foco

El anillo vive en `tokens.css`: `:focus-visible` con `--vt-sem-focus-ring`. En `overflow: hidden` usar `.vt-focus-inset`. No suprimir `:focus-visible`.

## Tipografía

Familias: `--vt-font-ui` (Libre Franklin) y `--vt-font-mono` (IBM Plex Mono). Escala del README de handoff: display 32, title 24, heading 19, subheading 16, body 14.5, label 13, overline 11, caption 12.5, mono 12.5.

TBD: los `@font-face` de `apps/web` cubren 400/600/700; falta el peso 500 pedido por el handoff. No se descarga desde CDN en runtime.

## Fuente única de tokens

`packages/ui/src/styles/tokens.css`. El entrypoint de Next la importa una vez, antes de `fonts.css` y `globals.css`. No hay copia en `apps/web/src/styles/tokens.css`.
