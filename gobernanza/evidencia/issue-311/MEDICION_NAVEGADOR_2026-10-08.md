# #311 · carga y fallo de carga accesibles — evidencia (08-10-2026)

> Comentario de cierre de #311, contra los cuatro criterios escritos en la issue.
> Se publica cuando Vercel haya desplegado la web con el arreglo.

## Criterios

Los cuatro de la issue, contrastados el 08-10-2026.

| Criterio de la issue | Fichero o prueba | Resultado | SHA |
|---|---|---|---|
| Un componente `Cargando` con `role="status"`, reutilizado; `SessionGuard` pinta el marco del shell en vez de texto suelto | `apps/web/src/components/Cargando.tsx`; `SessionGuard.tsx` y `SessionGuard.test.tsx`; navegador con la sesión retenida | **Cumple.** 52 ficheros usan `<Cargando>`. Con `/api/v1/session` retenida, a 1440 y a 390: `role="status"` «Cargando tu sesión…», encabezado accesible, axe 0 sobre toda la página | `00d48d9` |
| `loading && !session` en barra y pantallas: cambiar de contexto no desmonta nada | El patrón en las páginas (`if (loading && !session) return <Cargando />`); `cambiar-contexto-por-la-barra.test.tsx` | **Cumple por pruebas.** Suite de la web 1549 de 1549. **NO MEDIDO en navegador** | 56b88dc |
| Selector de archivo con rótulo propio y «Subiendo…» mientras sube | `apps/web/src/components/NeedForm.tsx` («Subiendo…» / «Adjuntar archivo»), de `cade036` | **Cumple por código y pruebas. NO MEDIDO en navegador:** se intentó en `/needs/new` y ahí no hay selector; no se repitió en la pantalla que lo tiene | `cade036` |
| `axe` sin violaciones y medición en navegador a 1440 y 390 | Chrome 154 instalado, sin marca de automatización; axe-core 4.13.0, reglas WCAG 2.0/2.1/2.2 A y AA | **Cumple.** 29 pantallas × 2 anchos × 2 estados (carga y fallo) = 116 mediciones, más `/mi-trabajo`, `/contexto` y la carga de sesión: **0 violaciones**, nada desborda | `a242268` |

## Evidencia

Medido por la sesión principal contra el stack local. La sesión y los contextos se dejaron pasar; el resto de las lecturas del API se retuvo (carga) o respondió 500 (fallo).

| Ancho | Estado | Anuncian | No anuncian | axe | Desbordan |
|---|---|---|---|---|---|
| 1440 | carga | 24 de 29 | `/admin/seguridad` (**defecto, arreglado**) y 4 formularios | 0 | 0 |
| 1440 | fallo | 25 de 29 | 4 formularios | 0 | 0 |
| 390 | carga | 24 de 29 | `/admin/seguridad` (**defecto, arreglado**) y 4 formularios | 0 | 0 |
| 390 | fallo | 25 de 29 | 4 formularios | 0 | 0 |

- **Los 4 formularios** (`/capabilities/new`, `/cuenta`, `/needs/new`, `/projects/new`) no cargan nada al entrar: no hay estado que anunciar. No es un defecto.
- **El defecto que encontró la medición:** `/admin/seguridad` pintaba «Consultando la postura de seguridad…» en un párrafo sin rol; se le había escapado a `d3b3f33`. Pasa a `<Cargando variante="linea">` (`a242268`). Prueba `postura-cargando.test.tsx`: 2 fallan de 2 con el código anterior, 2 pasan de 2 con el arreglo. En navegador, a los dos anchos: `role="status"` con ese texto, axe 0.
- **Los avisos de fallo dicen qué pasó y qué hacer** en las 25 pantallas que cargan algo: «No se pudieron cargar…», «Espera un momento e inténtalo de nuevo», «Vuelve a cargar la página».
- **Trabajo de Agy, incorporado** (`00d48d9`): `SessionGuard` con encabezado accesible mientras carga la sesión, y alto mínimo en `BuscadorGlobal` y `Shell`. Su prueba falla 1 de 3 sin el arreglo y pasa 3 de 3 con él.
- **`pnpm verify`** sobre `56b88dc`: exit 0, 17 de 17. Web 1549 de 1549; ui 523; API 2288 pasan y 1 omitida; guiones 404.

### Revisión independiente (Agy, 08-10): APPROVE_WITH_FINDINGS

`gobernanza/evidencia/issue-333/REVISION_AGY_2026-10-08.md`. Sus hallazgos sobre esta issue, contestados:

| Hallazgo | Respuesta |
|---|---|
| `/mi-trabajo` y `/contexto` quedaron fuera de las 29 | **Medidas** a 1440 y 390. `/mi-trabajo`: en carga anuncia «Cargando tus pendientes…» y «Cargando necesidades…»; en fallo avisa con el qué y el qué hacer; axe 0. `/contexto`: axe 0 y sin desborde; su propia carga (la lista de contextos) no se retuvo: **NO MEDIDO** |
| La carga de sesión no se midió en navegador | **Medida** con la sesión retenida, a los dos anchos: estado anunciado, encabezado accesible, axe 0 |
| `postura-cargando.test.tsx` no corre axe ni cubre el fallo | **Cierto y sin hacer.** La prueba mide el rol; axe se midió en navegador. Queda como mejora de la prueba, no del producto |
| Objetivos táctiles por debajo de 44 px | De acuerdo con dejarlos fuera: ver abajo |

## Lo que no cierra esta issue

Aparecieron al medir a 390 y son de la pantalla ya cargada, no de sus estados de carga o fallo. **No se arreglaron** y no tienen issue:

| Pantalla | Elemento | Medido |
|---|---|---|
| `/capabilities` | Casilla «Sólo las de mi organización» (`@vt/ui` Checkbox) | Casilla y etiqueta de 24 de alto; el contenedor mide 44 pero no responde al toque |
| `/admin/organizations` | «Elige el archivo…» | 134×40 |
| `/admin/dashboard` | Enlace «Inicio» de la miga | 33×22 |

**NO MEDIDO:** `pnpm gate` y `pnpm e2e`; teclado y lector de pantalla real (se midió que el rol existe, no cómo lo lee un lector); tema oscuro y densidad compacta; los criterios 2 y 3 en navegador.
