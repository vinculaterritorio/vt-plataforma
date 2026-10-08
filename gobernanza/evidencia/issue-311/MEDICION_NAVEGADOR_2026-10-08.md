# #311 · carga y fallo de carga accesibles — medición en navegador (08-10-2026)

> **Sin publicar.** Es el bloque de evidencia de #311. No se pudo dejar en
> GitHub: `GITHUB_TOKEN_CLASIC` responde 401. La issue **sigue abierta**.
> Tampoco se pudo leer su cuerpo: los criterios de la tabla salen del LEDGER
> («le falta la medición en navegador a 1440 y 390 con axe») y de los commits
> `8ce19e9` y `d3b3f33`. Antes de cerrar, contrastar con los criterios escritos.

## Criterios

| Criterio | Cómo se midió | Resultado | SHA |
|---|---|---|---|
| El estado de carga se anuncia (`role="status"`) | 29 pantallas con las peticiones retenidas, a 1440 y a 390 | 25 de 25 que cargan algo al entrar lo anuncian, tras el arreglo de `/admin/seguridad`. Las otras 4 son formularios que no cargan nada al entrar | este commit |
| El fallo dice qué pasó y qué hacer (`role="alert"`) | Las mismas 29 con respuesta 500, a 1440 y a 390 | 25 de 25 avisan, con el qué («No se pudieron cargar…») y el qué hacer («Espera un momento e inténtalo de nuevo», «Vuelve a cargar la página») | `9f937d6` |
| axe sin violaciones en esos estados | axe-core 4.13.0, reglas WCAG 2.0/2.1/2.2 A y AA, sobre `<main>` | 0 violaciones en las 116 mediciones (29 × 2 anchos × 2 estados) | `9f937d6` |
| Nada desborda a 390 en esos estados | `scrollWidth` frente al ancho de la ventana | 0 de 58 | `9f937d6` |

## Evidencia

Medido por la sesión principal con Chrome 154 instalado, sin marca de
automatización (`.cursor/playwright-mcp.json`), contra el stack local, que sirve
`F:/Code/VT`. Sesión de la administración de la plataforma en el contexto de la
Secretaría Técnica. La sesión y los contextos se dejaron pasar (sin ellos no hay
Shell); el resto de las lecturas del API se retuvo (carga) o respondió 500
(fallo). El guion es `.playwright-mcp/medir-311-*.js` (carpeta sin versionar).

**Pantallas (29):** `/admin`, `/admin/dashboard`, `/admin/memberships`,
`/admin/organizations`, `/admin/organizations/[id]`, `/admin/seguridad`,
`/admin/users`, `/agreements`, `/capabilities`, `/capabilities/new`,
`/challenges`, `/challenges/[id]`, `/cuenta`, `/funding`, `/indicators`,
`/internships`, `/knowledge`, `/memberships`, `/needs`, `/needs/[id]`,
`/needs/new`, `/organizations`, `/organizations/[id]`, `/projects`,
`/projects/[id]`, `/projects/new`, `/red`, `/training`, `/units`.

| Ancho | Estado | Anuncian | No anuncian | axe | Desbordan |
|---|---|---|---|---|---|
| 1440 | carga | 24 de 29 | `/admin/seguridad` (**defecto**) y 4 formularios | 0 | 0 |
| 1440 | fallo | 24 de 29, y `/admin/dashboard` al repetirla | 4 formularios | 0 | 0 |
| 390 | carga | 24 de 29 | `/admin/seguridad` (**defecto**) y 4 formularios | 0 | 0 |
| 390 | fallo | 25 de 29 | 4 formularios | 0 | 0 |

- **Los 4 formularios** (`/capabilities/new`, `/cuenta`, `/needs/new`,
  `/projects/new`) sólo usan `<Cargando>` mientras llega la sesión; al entrar
  pintan el formulario y no hay carga ni fallo de carga que anunciar. No es un
  defecto. Su carga de sesión no se midió (la sesión se dejó pasar): **NO MEDIDO**.
- **`/admin/dashboard` a 1440 en fallo** salió sin aviso en la pasada general
  porque a los 2,6 s aún decía «Cargando tu sesión…». Repetida con 6 s de
  espera: avisa («No se pudieron cargar los datos del panel…»), axe 0.

### El defecto que encontró la medición, y su arreglo

`/admin/seguridad` pintaba «Consultando la postura de seguridad…» en un `<p>`
sin `role`: cargaba en silencio. Se le escapó a `d3b3f33`. Arreglo en este
commit: pasa a `<Cargando variante="linea">`.

- Prueba `apps/web/src/app/(protected)/admin/seguridad/postura-cargando.test.tsx`:
  con el código anterior, **2 fallan de 2**; con el arreglo, **2 pasan de 2**.
- En navegador, tras reiniciar `vt_web`: a 1440 y a 390 hay un
  `role="status"` con ese texto, axe 0, sin desborde.
- Tipos de la web: exit 0. Lint de la web: 0 errores, 5 avisos (el tope).

## Hallazgos fuera del alcance de #311 (no arreglados)

Aparecieron al medir los objetivos táctiles a 390. Son de la pantalla ya
cargada, no del estado de carga ni del de fallo:

| Pantalla | Elemento | Medido | Regla |
|---|---|---|---|
| `/capabilities` | Casilla «Sólo las de mi organización» (`@vt/ui` Checkbox) | Casilla 24×24 y etiqueta de 24 de alto; el contenedor mide 44 pero no responde al toque | 44 px bajo 768 |
| `/admin/organizations` | «Elige el archivo…» (importar) | 134×40 | 44 px bajo 768 |
| `/admin/dashboard` | Enlace «Inicio» de la miga | 33×22 | 44 px bajo 768 |

Además, con datos cargados a 390, en `/admin/dashboard` y `/admin/organizations`
se midieron cajas de 436 y 448 px de ancho. Si eso desborda la ventana con datos
es **NO MEDIDO**: el desborde sólo se midió en carga y en fallo.

## El trabajo de Agy, rescatado

Agy trabajaba en #311 cuando la sesión principal le retiró el encargo: no había
confirmado nada y se la dio por parada midiendo sólo commits. A las 10:51 guardó
su trabajo en un stash (`issue-311-hallazgos-y-arreglos-previos`), que queda
intacto y además en la referencia `rescate/agy-311-20261008`. Se incorpora aquí:

- `SessionGuard`: mientras carga la sesión hay un `<h1>` accesible, además del
  `role="status"`. Es el estado que la medición de arriba dejó como NO MEDIDO.
- `BuscadorGlobal` y `Shell`: alto mínimo por el token `--vt-density-control`.
- Prueba `SessionGuard.test.tsx` (con jest-axe): sin el arreglo de
  `SessionGuard.tsx`, **1 falla de 3**; con él, **3 pasan de 3**. Con las de
  `Shell` y `BuscadorGlobal`: 19 de 19. Tipos exit 0; lint 0 errores.
- **NO MEDIDO en navegador** por la sesión principal: lo de Agy se midió con
  pruebas, no con el Chrome del proyecto.

## NO MEDIDO

- `pnpm verify`, `pnpm gate` y `pnpm e2e` sobre este commit.
- Las pantallas que usan `<Cargando>` desde un componente y no desde su
  `page.tsx` (52 ficheros lo usan; se midieron las 29 páginas que lo importan).
- Teclado y lector de pantalla real: se midió que el rol existe, no cómo lo lee
  un lector.
- Tema oscuro y densidad compacta.
- Choque posible al integrar: `codex/314-incidentes` toca el mismo
  `admin/seguridad/page.tsx` (otras líneas).
