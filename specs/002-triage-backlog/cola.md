# Cola recomendada — WIP=1

Cinco, en orden. **Sólo la primera es cortable ahora**; las demás entran cuando
la anterior cierra. El criterio de orden es el que pidió el dueño: impacto en
demo y producción — autenticación, datos de las tres cuentas, dirección 40 sobre
pantallas rotas, CI, seguridad.

---

## 1 · Rotar los tres secretos vivos — **#17**, con **#16** y **#95** dentro

**No lo hace un agente. Lo hace el dueño, y debería ser hoy.**

Tres secretos siguen en la historia de git con el mismo valor que corre en
producción: `GEMINI_API_KEY` (#95), `SUPABASE_JWT_SECRET` y
`AUTH0_CLIENT_SECRET` (#16/#17). El tercero firma el intercambio OIDC de
producción **ahora mismo**: quien lo tenga puede suplantar el flujo de acceso
del producto.

Va primero porque es lo único de la lista que es **activamente peligroso**, y
porque su coste es de minutos: revocar, reponer en `.env` y en Railway,
redesplegar, comprobar `/health/ready`. Ni una línea de código.

Dos correcciones que ahorran un intento fallido:

- El paso 2 de **#16** dice «reemplazar en Vercel env vars». Está **caducado**: el intercambio OIDC lo hace la API en **Railway** (`oidc.config.ts:102`), no el front.
- La clave de Gemini **no se busca con `AIza`**. El formato nuevo empieza por `AQ.A` y ocupa 53 bytes.

La purga de la historia es una decisión aparte y posterior. Rotar primero; la
historia deja de importar en cuanto los valores mueren.

---

## 2 · Cerrar el CORS — la cabeza cortable de **#26**

La única de todo el triaje que está **rota en producción y comprobada**:
`www.vinculaterritorio.cl` refleja hoy cualquier `Origin` con
`Access-Control-Allow-Credentials: true` (`apps/api/src/main.ts:130-132`,
`origin: true`).

Va segunda porque es media hora de trabajo, es de código, no depende de nadie, y
hoy **la protección la está dando la cookie** (`SameSite=Lax`), no el CORS. Eso
es un solo cambio de distancia: el día que alguien necesite `SameSite=None` para
un embebido, el agujero se abre solo y nadie lo relacionará con esto.

Alcance del corte: allowlist explícita por entorno, prueba que falle si vuelve
`origin: true`, y **partir #26 en tres** — CORS (hecho aquí), directorio global
de personas (R-2, decisión de producto), small-N (pasa a #99). Dos de sus cinco
frentes ya están hechos y enterrados dentro; sacarlos a la luz es parte del
valor.

---

## 3 · El `.env` fantasma — **#122**

Bloquea la honestidad de todo lo demás. Hoy `apps/api/.env` gana sobre el de la
raíz en las pruebas y **es lo único que impide que la suite llame a Gemini de
pago con la clave de producción**: en un clon limpio, sin ese fichero,
`pnpm --dir apps/api test` ya la llamaría.

Va tercera y no primera porque no es peligroso *hoy* —el fichero está—, pero sí
lo es el día que alguien clone. Y el orden importa: **primero** `test-setup.ts`
fuerza en código `AI_PROVIDER=mock`, **después** se borra el fichero. Al revés
se factura.

Incluye `.dockerignore`, porque el fichero **viaja horneado en la imagen**.

---

## 4 · El interruptor de tema y densidad — **#103**

Pequeña y desbloquea mucho. El cableado ya está (`layout.tsx:101,104`) y la
hidratación se cerró en #130, pero **no hay ningún control en pantalla**: el
tema oscuro y la densidad compacta sólo se alcanzan editando `localStorage`.

Mientras eso siga así, los puntos **2 y 3** de la definición de terminado —«las
dos densidades» y «los dos temas»— **no los puede ejercer una persona en ningún
componente**, presente o futuro. O sea: bloquea el DoD de los siete componentes
de #126 antes de empezarlos.

Sitio natural: bloque «Preferencias» en `/cuenta`, que es además como lo llama la
dirección 40. Incluye decidir si se respeta `prefers-color-scheme` y una prueba
que falle si alguien vuelve a fijar el atributo a mano.

---

## 5 · El shell §03 y `/mi-trabajo` — la casilla más visible de **#127**

Es la queja del dueño en su forma más pura: la pantalla donde se empieza a
trabajar sigue con `<h1>` a mano, sin `PageHeader`, sin `EmptyState`, y el hueco
TBD de UI-03 no está marcado como tal.

Va quinta y no antes porque arrastra dos defectos de shell que conviene arreglar
en el mismo corte y que no son cosméticos: **el riel de 64px a ≤1024 no existe**
—`SideNav` salta de 240px, no 256, a la tira inferior en 1023px— y con
`Shell.module.css:16` en `overflow:hidden` quedan **275px de navegación
inalcanzables con ratón** en un portátil de 1024×768. Tocar la altura de la barra
superior (66px reales contra los 56 de la dirección) mueve el `min-height` del
menú, así que las tres cosas van juntas o ninguna.

---

## Por qué **no** las otras

| Descartada | Por qué no ahora |
|---|---|
| **#94** (CI) | Es facturación pura. No hay trabajo técnico que hacer, y arrastra a #20, que además está bajo orden de no cerrarse |
| **#20** | Su cableado ya está bien; lo único que falta es una corrida verde, que depende de #94 |
| **#126** (7 componentes) | **0 de 7** y hace falta una decisión previa: ¿se cumplen en `packages/ui`, o la issue se reescribe para admitir `apps/web`, que es donde aterrizaron `PageHeader` y `EnlaceAccion`? Empezar sin resolver eso garantiza rehacerlo |
| **#42** y **#35** | No son trabajo: son **cierres propuestos**. Ver `cierres-propuestos.md` |
| **#99** / **#47** | El mecanismo está bien identificado pero el **valor** del umbral es P-16, sin firmar. Se puede preparar el código, no habilitarlo |
| **#69**, **#70**, **#71**, **#117** | Deuda real y bien medida, sin impacto en la demo. Entran después del bloque de arriba |
| **#67** | Es la llave de casi toda la verificación de producción, pero sólo la abre el dueño dejando el `vt_sid` fuera del repo |
| Las 18 bloqueadas | Ver `bloqueos-humanos.md`. Ninguna se «trabaja»: se decide |

## Una recomendación de gobernanza, fuera de la cola

**21 de las 40 abiertas no están en el Project.** Un tablero que refleja menos de
la mitad del trabajo no es un tablero: es una segunda lista que hay que
reconciliar a mano, y por eso nadie la mira. O se meten las 21, o se retira el
board y la fuente de verdad pasan a ser las issues. Las dos opciones son mejores
que la de hoy.
