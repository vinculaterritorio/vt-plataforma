# 41 · Desvíos respecto de la dirección 40

Registro de todo lo que el producto hace **distinto** del mockup
`40-direccion-saas-calida.html`, con el motivo. Si algo no está aquí y difiere,
es un defecto, no una decisión.

Abierto el 14-09-2026. Se actualiza en cada paso.

---

## Cómo se obtuvo la referencia

El mockup no es una página: es un documento de Claude Design. Su cuerpo va dentro
de `<x-dc>` con plantillas `{{ }}`, y quien lo convierte en DOM es `support.js`,
que espera `window.React` y `window.ReactDOM` ya cargados — los inyecta el visor
de Claude Design, no el archivo. Abrirlo a pelo da una página en blanco.

`capturar-referencia.mjs` inyecta las dos UMD interceptando el HTML, **sin tocar
el archivo en disco**: es la fuente de verdad y tiene que seguir siendo byte a
byte lo que devuelve el proyecto de diseño.

Resultado: **10 secciones montadas, 0 errores de página, 16 capturas** en `ref/`
(claro y `-dark`).

Dos nombres que la orden pedía y que no existen como sección propia en el
mockup, porque van dentro de otra: `s3b-shell-390` (está dentro de
`03b Shell 1024 vacío y 390`) y `s6-detalle` (dentro de `06 Lista y detalle`).
Se capturan con la sección que los contiene.

---

## Rutas cubiertas

Inventario del 14-09-2026: **32 `page.tsx` + 2 `layout.tsx` = 34 archivos**.

```
/                                   /(protected)/challenges
/login                              /(protected)/challenges/[id]
/contexto                           /(protected)/capabilities
/(protected)/layout                 /(protected)/capabilities/new
/(protected)/mi-trabajo             /(protected)/projects
/(protected)/needs                  /(protected)/projects/new
/(protected)/needs/new              /(protected)/projects/[id]
/(protected)/needs/[id]             /(protected)/agreements
/(protected)/cuenta                 /(protected)/organizations
/(protected)/memberships            /(protected)/internships
/(protected)/units                  /(protected)/training
/(protected)/indicators             /(protected)/knowledge
/(protected)/funding                /(protected)/meetings
/(protected)/admin                  /(protected)/admin/users
/(protected)/admin/dashboard        /(protected)/admin/seguridad
/(protected)/admin/ai-usage         /(protected)/admin/memberships
/(protected)/admin/organizations    (+ layout raíz)
```

**Hallazgo del inventario:** hay **0 `error.tsx`, 0 `not-found.tsx` y 0
`loading.tsx`** en todo `apps/web/src/app`. El paso 10 de la orden —conectar el
diálogo de error accionable a cada uno— **no tiene dónde conectarse**: esos
archivos hay que crearlos. Mientras no existan, cualquier excepción no capturada
la pinta la pantalla por defecto de Next, que en desarrollo muestra el mensaje
crudo. Pendiente, no hecho.

---

## Desvíos deliberados

### D-01 · El rótulo del buscador no dice «Buscar en {organización}»

**Mockup:** placeholder `Buscar en UnACh`.
**Producto:** etiqueta visible `Buscar`, marcador `Necesidades, desafíos,
organizaciones, capacidades…`.

Medido sobre `pg_policy`, no deducido:

| política | efecto |
|---|---|
| `capability_ecosistema_lectura` | `visibility='ecosistema' AND organization_id <> vt_current_org()` |
| `training_offer_vigente_lectura` | ídem para ofertas publicadas |
| `organization` | `relrowsecurity = f` — **sin RLS en absoluto** |

O sea: la búsqueda SÍ encuentra capacidades compartidas y ofertas publicadas de
otras organizaciones, y encuentra instituciones del ecosistema entero. No es un
fallo de aislamiento —son cuatro políticas escritas a propósito, y `need` y
`challenge` siguen estrictamente aislados—: lo que sería falso es la etiqueta.

Este rótulo ya se corrigió **dos veces** en direcciones opuestas («Buscar en
todo» prometía de más; «Buscar en {org}» promete de menos). De las nueve fuentes
de `RUTA_DEL_TIPO`, unas están aisladas y otras son del ecosistema, y ninguna
frase corta las describe sin mentir en algún caso. El rótulo deja de intentarlo.

**Regla que manda:** conflicto 2 de la orden — lo que el servidor niega no se
promete en pantalla.

### D-02 · El menú lateral tiene 19 destinos, no 5

**Mockup:** «una acción y cuatro lugares» (Mi trabajo · Necesidades · Desafíos ·
Historial) + sección Cuenta.
**Producto:** 15 destinos, 19 con capacidad de plataforma.

El mockup se escribió contra el alcance de **VS-01** y él mismo lista como fuera
de alcance el matching, el impacto y las métricas. El producto tiene hoy
convenios, proyectos, capacidades, formación, financiamiento, prácticas y
conocimiento **cableados y probados**. Recortar a cinco no es un cambio de look:
deja módulos que funcionan sin puerta por la que entrar.

Lo que **sí** se aplica del mockup es la piel del ítem: alto por densidad,
icono 18px, activo con `int-selected-bg` y barra interior de 3px, y el orden por
frecuencia de uso.

### D-03 · A 390 no hay buscador

**Mockup:** el marco de 390 lleva marca + chip de contexto y nada más.
**Producto:** igual — se retiran buscador y botón de salir.

Un campo de 300px no cabe en 390 junto a la marca y el contexto. Forzarlo es lo
que hacía que **catorce elementos** se salieran de la caja de 56px y el botón de
salir flotara encima de las migas de la página (medido antes del arreglo).

**Lo que se pierde:** la búsqueda no está disponible bajo 768px. Es una pérdida
de función real y queda anotada aquí, no disimulada.
**Lo que no se pierde:** la salida. El avatar sigue llevando a `/cuenta`, que la
tiene.

### D-04 · No hay botón de notificaciones

**Mockup:** botón 40×40 entre el buscador y el avatar.
**Producto:** no existe.

No hay endpoint de notificaciones en el contrato. Un icono de campana que no
lleva a ninguna parte es exactamente lo que la orden prohíbe inventar.

### D-05 · El botón de cerrar sesión se conserva en la barra

**Mockup:** no lo pinta; en su alcance la salida vive dentro de la cuenta.
**Producto:** lo conserva (icono solo bajo 1024, oculto bajo 768).

`vs01-aceptacion.spec.ts` lo exige desde la barra, y en una máquina compartida
—que es el caso de la demostración— cerrar sesión en un clic no es un lujo.

---

## Deuda previa que el gate de pureza destapa

El gate (b) y (d) de la orden piden **0 líneas** en todo el repositorio. No es el
caso, y **ninguna** es de los pasos de esta corrida:

| archivo | literales de color | `!important` |
|---|---|---|
| `components/OtroContextoLoPermite.module.css` | 8 | — |
| `app/(protected)/units/page.module.css` | 5 | — |
| `app/layout.tsx` | 2 | — |
| `components/SubstituteMembership.tsx` | 1 | — |
| `components/ChallengeLifecycle.module.css` | 1 | — |
| `app/(protected)/indicators/page.tsx` | 1 | — |
| `app/(protected)/admin/dashboard/page.module.css` | — | 1 |
| `packages/ui/src/styles/tokens.css` | (fuente de verdad, exenta) | 2 |

`OtroContextoLoPermite.module.css` es el peor y ya estaba señalado en el acta
L-123: usa un espacio de nombres de tokens **que no existe** (`--color-*`,
`--space-4`) y por eso cae a siete literales fijos de modo claro — en tema
oscuro es una caja blanca sobre lienzo negro.

**Nota sobre una excepción que todavía NO existe:** cuando el login se rehaga con
«Continuar con Google», la «G» de la marca llevará sus cuatro hexadecimales
oficiales —las normas de Google los exigen exactos y un token semántico nuestro
los cambiaría con el tema—. Será la única excepción legítima del producto. Hoy no
está: el `page.tsx` del login sigue siendo la tarjeta anterior.

## Rojo previo en la suite

`accesibilidad.spec.ts › /login no empeora` falla con
`page.addScriptTag: This document requires 'TrustedScript' assignment`: axe no
puede inyectarse en `/login` por una política de Trusted Types.

**No es de esta corrida** — comprobado guardando los cambios aparte
(`git stash`) y volviendo a ejecutar: falla idéntico. Las otras 20 rutas de esa
suite pasan.

---

## Estado por paso

| paso | qué | estado |
|---|---|---|
| 0 | Referencia + inventario | **hecho** — 16 capturas, 34 archivos |
| 1 | Tokens + tema + densidad + fuentes | parcial (ajeno): `AppearanceProvider` y boot script ya en `layout.tsx` |
| 2–5 | Button · Field · Badge · Card/EmptyState | parcial: `Button` 4×6 y `EmptyState` cableado; `Card`/`ListRow`/`TbdSlot` sin extraer |
| 6 | **AppShell** | **hecho** — ver evidencia abajo |
| 7 | PageHeader | parcial: existe y está en 4 pantallas; falta en `/mi-trabajo` y el resto |
| 8 | DataTable + SegmentedFilter | parcial: filtro segmentado en `/needs`; sin extraer a `@vt/ui` |
| 9 | AiPanel | existe y consume `--vt-sem-ai-*`; sin extraer a `@vt/ui` |
| 10 | Error accionable | **hecho (raíz)** — `error.tsx` y `not-found.tsx` creados; falta por segmento |
| 11 | Migrar rutas | **login PENDIENTE** (ver nota abajo) · `/mi-trabajo` pendiente · 4 listados con plantilla parcial |
| 12 | Borrar código muerto | pendiente |

### Evidencia del paso 6

Medido en navegador, `/mi-trabajo` con sesión real, cinco configuraciones:

```
1440 claro   barra=56  lateral=256  fuera de caja=0  desborde-h=no
1440 oscuro  barra=56  lateral=256  fuera de caja=0  desborde-h=no
1100 claro   barra=56  lateral=64   fuera de caja=0  desborde-h=no   ← riel
 390 claro   barra=56  lateral=0    fuera de caja=0  desborde-h=no
 390 oscuro  barra=56  lateral=0    fuera de caja=0  desborde-h=no
```

19 destinos conservados en los tres anchos · ítem activo con `aria-current`
· tira inferior con ítems de 44px · capturas en `out/p6-*.png`.

Pureza del paso: **0** literales de color y **0** `!important` en los cinco
archivos tocados. 404 pruebas de unidad en verde; 50 de 51 e2e, con el rojo
previo de `/login` documentado arriba.

### Evidencia del paso 10

No existía **ni un** `error.tsx` en las 32 rutas, así que cualquier excepción la
pintaba la pantalla por defecto de Next: en desarrollo, mensaje crudo y traza.

`/ruta-que-no-existe-en-absoluto` → **HTTP 404**, una sola región `role="alert"`,
«Aquí no hay nada» con **Qué pasó** y **Qué hacer**, en claro y en oscuro.
Capturas `out/p10-404-*.png`.

La prueba no comprueba que se pinte, comprueba que **no filtre**: se le pasa un
error realista de servidor —`PostgresError`, nombre de la política RLS,
`need.service.ts:214`, un `organization_id` ajeno y el `digest`— y se afirma que
ninguna de esas siete cadenas aparece en el texto de la pantalla. Sí va a la
consola, que es donde la ve quien depura.

`not-found` **no distingue** «no existe» de «no puedes verlo», y hay una prueba
que lo fija: la API contesta 404 a la necesidad de otra organización justamente
para no confirmar que existe (B3 §33); decir «no tienes permiso» aquí desharía
esa decisión en la última línea del recorrido.

**Pendiente:** `error.tsx` por segmento y `loading.tsx`. Hoy sólo hay raíz.

### Nota sobre el login

El bloque 1 (login split con «Continuar con Google», banda de sesión caducada y
panel de marca) **se implementó y se verificó** en navegador a 1440 claro, 1440
oscuro y 390 —split de 582+440, botón de 48px, banda `role="status"`— y después
**otra sesión de agente que trabajaba el mismo árbol revirtió los dos archivos**
(`page.tsx` y `page.module.css`) a la versión anterior, a las 12:44:30. No queda
nada de ese trabajo. Se rehará; se anota aquí para que el estado del paso 11 no
se lea como «nunca se intentó».

### Lo que falta medir y no se declara

- `verify-ui.mjs` sobre las 34 rutas × 2 anchos × 2 temas: **no escrito todavía**.
- `contact-sheet.png`: **no generado**.
- Comparación píxel a píxel de cada sección contra su `ref/`: sólo se ha hecho
  para el shell, y a ojo sobre la captura, no con métrica automática.
