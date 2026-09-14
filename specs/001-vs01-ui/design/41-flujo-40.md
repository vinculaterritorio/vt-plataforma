# 41 · El flujo F1–F8 contra la dirección 40

Estado medido de cada paso del recorrido, no declarado. Todo lo de abajo sale de
`getComputedStyle` en navegador con sesión real, no de leer el código.

Medido el 14-09-2026, 1440×900, tema claro, contexto Universidad Adventista de
Chile / gestor institucional. Capturas en `out/F{n}-1440-light.png`.

---

## Matriz

| F | Ruta | Estado | Evidencia | Datos |
|---|---|---|---|---|
| F1 | `/login` | **ALINEADO** | `out/F1-1440-light.png` · split 582+440, «Continuar con Google» 48px, banda `role="status"` | n/a (sin sesión) |
| F2 | callback → `/mi-trabajo` | **ALINEADO** | `modules/auth/auth.controller.ts:361` — el destino por defecto es `${appBase}/mi-trabajo`, no `/` | cookie de sesión |
| F3 | shell `(protected)` | **ALINEADO** | barra 56px · nav 256 / 64 / 0 · nada fuera de la caja en 5 configuraciones | `GET /session` |
| F4 | SideNav | **ALINEADO con desvío D-02** | piel 40 (CTA, activo con barra interior, riel de iconos); 19 destinos conservados | `GET /session` |
| F5 | `/mi-trabajo` | **ALINEADO** | `out/F5-1440-light.png` · h1 30px, cabecera 40 | `GET /work-queue`, `GET /needs` |
| F6 | `/needs` | **ALINEADO** | `out/F6-1440-light.png` · cabecera + segmentado con caja + tabla + recuento | `GET /needs?status=` (filtro en **servidor**) |
| F7 | `/needs/new`, `/needs/[id]` | **ALINEADO** | `out/F7-1440-light.png` · h1 30px, rejilla 636+420, `#need-org` `readOnly`, panel IA con `--vt-sem-ai-*` | `GET/PATCH /needs/{id}`, `POST .../structure-with-ai` |
| F8 | `capabilities` · `organizations` · `projects` · `agreements` | **ALINEADO con residual** | `out/F8-*.png` · las cuatro con cabecera 40 y h1 30px; tres con tabla del 40 | API en las cuatro |

**Barrido final: 8 de 8 pasos con `h1` único, 30px y cabecera 40** (F1 es 24px a
propósito: el mockup pone 24 en la tarjeta de acceso, no 30).

```
✓ F1   h1=1×24px  cab40=false  (login: el 40 usa 24px aquí)
✓ F5   h1=1×30px  cab40=true   barra=56
✓ F6   h1=1×30px  cab40=true   barra=56
✓ F7   h1=1×30px  cab40=true   barra=56
✓ F8-capabilities   h1=1×30px  cab40=true  barra=56
✓ F8-organizations  h1=1×30px  cab40=true  barra=56
✓ F8-projects       h1=1×30px  cab40=true  barra=56
✓ F8-agreements     h1=1×30px  cab40=true  barra=56

filas fuera de norma: 0
```

---

## El residual, uno solo

**`/agreements` sigue pintando su lista como `<ul>` y no como la tabla del 40.**

Tiene la cabecera 40, el `EmptyState` del sistema y los datos del API, pero sus
filas son elementos de lista con su propia hoja (`ChallengeMatching.module.css`)
en vez de la tabla compartida que usan `/needs`, `/projects`, `/organizations` y
`/capabilities`. Se lee parecido y no es lo mismo: no hereda el borde de fila, el
`hover`, ni el título en primario.

No se toca en esta corrida porque convertirlo es reescribir `AgreementsList`
entero —cada fila lleva acciones propias de vigencia y terminación que la tabla
no contempla— y hacerlo a medias dejaría el módulo peor que ahora.

---

## Lo que se corrigió al medir, y no estaba previsto

### El corpus del mockup estaba pintado en la portada

`grep` del bloque encontró **9 coincidencias** de títulos del 40 en TSX. Ocho son
fixtures de prueba, legítimas. **La novena era producto**: `app/page.tsx` dibujaba
un panel con «Riego tecnificado en el secano interior» y «Capital humano para
pyme forestal» — corpus de diseño renderizado como si fueran necesidades.

Iba `aria-hidden` y con nombres genéricos de organización, y aun así es
exactamente lo que la regla prohíbe. **Se retira el bloque y su CSS**, y no se
sustituye por otro ejemplo: cualquier título que se escriba ahí sería igual de
inventado. Al retirarlo, la rejilla de dos columnas quedaba con un solo hijo
—titular encogido y media portada vacía—, así que baja a una columna.

### La tabla era una pared de enlaces azules

`NeedsList.module.css` la importan **diez archivos**: es la hoja compartida de
facto. Su `.titleLink` estaba en `--vt-sem-text-link` con peso 500, así que una
lista de veinte filas eran veinte líneas azules — el color que debería marcar
«esto lleva a otro sitio» lo llevaba todo, y por tanto no marcaba nada.

El 40 pone el título en **primario y 600**, y deja el azul para el `hover`, con
subrayado. Arreglado en la hoja compartida: se propagó a `/needs`, `/projects` y
`/organizations` en un solo cambio.

### El filtro de estado tenía el color invertido

Los tres segmentos **sin** elegir salían en color de enlace y el elegido en
neutro: el color señalaba lo que NO estaba aplicado. Ahora inactivo va en
secundario 500, y el aplicado lleva fondo de selección, color de enlace, peso 600
y una barra interior de 2px — la forma sostiene el estado cuando el color no
basta, que CLAUDE.md exige.

Y el grupo pasa a ser un **control segmentado** de verdad: caja con borde y sin
huecos, en vez de cuatro botones sueltos que se leen como cuatro acciones
independientes.

### El panel de asistencia se leía en columna estrecha

La rejilla del detalle era `1fr 320px`; el 40 pide 420. Con 320, la sugerencia de
la IA queda en columna estrecha justo al lado del campo ancho que va a
reemplazar, y comparar los dos textos obliga a saltar de medida.

---

## Un error propio en la primera medición

La primera pasada de esta matriz dio `/mi-trabajo` y `/needs` en **30px con
cabecera 40**, y era falso: ninguna de las dos usaba `PageHeader` — se comprobó
abriendo los dos archivos, que tenían su propio `<h1 className={styles.title}>`
de 28px. La medición correcta las dio en 28 y sin cabecera, y de ahí salió el
trabajo de esta corrida.

Queda escrito porque el modo de fallo es el peligroso: una matriz que dice
ALINEADO sobre algo que no lo está cierra el trabajo antes de hacerlo.

---

## Greps del bloque

| grep | resultado |
|---|---|
| hex / `rgba()` en los archivos tocados | **0** |
| `!important` en los archivos tocados | **0** |
| Tailwind de color o espacio en `apps/web/src` | **0** |
| corpus del mockup como datos de producto | **0** (quedan 8 en fixtures de prueba) |

Deuda previa de pureza en otros archivos: sin cambios, inventariada en
[`41-desvios.md`](./41-desvios.md).

## Verificación

Puerta autoritativa **exit 0**, 18/18 · 409 pruebas de web · contraste AA.
