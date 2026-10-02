---
id: LEARN-052
date: 2026-10-01
task: "Llevar la marca de la landing (vinculaterritorio.cl) a la plataforma: tokens, Manrope, isotipo y foto en el acceso"
component: "packages/ui/src/styles/tokens.css, scripts/check-contrast.mjs, apps/web/src/components/Marca.tsx, apps/web/e2e/accesibilidad.spec.ts"
type: LESSON
memory: episodica
title: "Un token usado como texto sobre un fondo que check:contrast no mide falla en axe con el guion en verde (marca de la landing)"
status: ACTIVE
confidence: MEDIUM
tags:
  - tokens
  - contraste
  - accesibilidad
  - marca
  - landing
  - tipografia
  - isotipo
  - falso-verde
symptoms:
  - "check:contrast en verde 56/56 y axe marca color-contrast en una pantalla"
  - "un color de la landing no pasa AA al ponerlo sobre el lienzo de la plataforma"
  - "con la tipografía nueva un texto que cabía pasa a truncarse con el mismo max-width en ch"
  - "en móvil un elemento de la barra superior desaparece tras ensanchar la marca"
  - "playwright falla en todas las pruebas con Chromium distribution msedge is not found"
references:
  - "packages/ui/src/styles/tokens.css"
  - "scripts/check-contrast.mjs"
  - "apps/web/src/components/Marca.module.css"
  - "apps/web/src/components/TopBar.module.css"
  - "apps/web/e2e/accesibilidad.spec.ts"
  - "specs/001-vs01-ui/design/41-desvios.md"
  - "gobernanza/evidencia/marca-landing-20261001/recibo.json"
supersedes: []
relations:
  related_to:
    - LEARN-042
    - LEARN-050
---

# Un token usado como texto sobre un fondo que check:contrast no mide falla en axe con el guion en verde (marca de la landing)

## Observation

Al llevar la marca de la landing a la plataforma, «Territorio» del wordmark se
pintó con `--vt-sem-int-rest` (#0066FF), que es como lo pinta la landing.
`pnpm check:contrast` daba 56/56 y `pnpm verify` 16/16. `accesibilidad.spec.ts`
falló en `/login` con `color-contrast`: la landing lo pone sobre blanco (4.83:1)
y el panel de acceso es LIENZO (#EDF0F8), donde da ~4.2:1. El par «int-rest como
texto sobre lienzo» no está en la lista de `check-contrast.mjs`.

Tres efectos más del mismo cambio, ninguno visible en `verify`:

- `max-width` en `ch` cambia de ancho real con la fuente: el `0` de Manrope es
  más estrecho en proporción, y `22ch` dejó de alojar «Universidad Adventista de
  Chile» (23,6ch medidos) a 1440.
- La marca con isotipo mide 151px a 390 frente a ~104 del texto solo; el
  buscador dejó de caber en la primera fila de la barra y cayó a la recortada.
- En macOS `playwright.config.ts` pide `channel: "msedge"` y fallan las 50
  pruebas antes de medir nada; con `CI=1` usa el Chromium de Playwright.

## Evidence

`gobernanza/evidencia/marca-landing-20261001/recibo.json` y sus capturas
antes/después a 1440, 1024 y 390 en claro y oscuro. e2e: 48/50 antes del arreglo
(los dos rojos, `/login?reason=cerrada` y `/login?reason=VT_AUTH_NO_MEMBERSHIP`),
50/50 después.

## Lesson

Conservar la luminosidad OkLCh de cada paso al cambiar matiz y croma mantiene
los pares YA medidos, y nada más. Un color de otra marca trae consigo el fondo
sobre el que esa marca lo usa; al cambiar de fondo hay que volver a medir.

## Rule

Un texto de color de marca usa `--vt-sem-text-link`, que tiene medidos lienzo y
superficie, y no `--vt-sem-int-rest`, que sólo está medido como relleno. Tras
cambiar tokens o tipografía se corre `accesibilidad.spec.ts` además de
`check:contrast`, y se miran las capturas a 390: el guion de tokens no ve ni
pantallas ni anchos.

## Confidence Justification

MEDIUM: medido una vez, en un cambio, con axe y con capturas. No se añadió el
par a `check-contrast.mjs`, así que la regla depende de quien escriba el CSS.

## Invalidation Criteria

Deja de valer si `check-contrast.mjs` incorpora los pares de `int-rest` como
texto sobre lienzo, o si el lienzo vuelve a ser blanco.
