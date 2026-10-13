# #337 · la auto-activación abre la última MEMBRESÍA — evidencia (13-10-2026)

> **Escrita, no publicada.** Cuando se terminó de escribir, #337 ya figuraba
> **cerrada** en GitHub (13-10-2026, 16:50 UTC) sobre su SEGUNDA vuelta
> (`569ddba5`), integrada en `origin/main` por el merge `e72f9b05` (LEDGER
> L-208). **La tercera vuelta —ocho arreglos del CONTRA sobre esa entrega— está
> sólo en esta rama: ni integrada ni desplegada.** Qué se hace con ella lo
> decide quien integra.

Rama `worktree-agent-ab410f6c3fe493975`, árbol propio de un agente `backend`.
Tres vueltas: construcción (hasta `debd9ece`), arreglos del CONTRA (hasta
`569ddba5`) y esta tercera (hasta el commit que añade este fichero). La rama
lleva `main` local mezclada dos veces, sin conflictos: `91ea2eff` (`5b29ce1b`)
y, cuando `main` avanzó con dos commits de gobernanza, `3f0fcdaf`
(`3bf83f72`). Queda 0 commits por detrás de `main`.

La evidencia con la que se cerró la issue está en
`gobernanza/evidencia/issue-337-evidencia.md` y `issue-337-cierre.md`; es de
otra sesión y describe la segunda vuelta. Este fichero no la sustituye: añade
la tercera y dice qué midió este agente y qué no.

Cada resultado lleva su origen: **M** = medido ejecutando en este árbol, contra
una base desechable (`vt_a337` en `localhost:55432`, construida desde
`db/migrations`, 77 de 77); **E** = escrito y no ejecutado por este agente;
**L** = leído en el LEDGER de `origin/main`, no medido aquí.

## Criterios de la issue

| # | Criterio | Fichero o prueba | Resultado | SHA |
|---|---|---|---|---|
| a | El servidor recuerda la última membresía y `GET /contexts` marca `lastUsed` en la correcta | `apps/api/src/auth/session.store.ts` (regla `ULTIMA_MEMBRESIA_USADA`), `controllers/context.controller.ts`, `session.controller.ts`, `support.ts`; contrato: `Session.lastMembershipId`, `Session.lastMembershipAvailable`, `ContextOption.lastUsed`. Prueba: `apps/api/src/ultima-membresia-http.test.ts` | **M: 16 de 16.** Dos membresías en la misma organización, en los dos sentidos; revocada, suspendida, vencida y reactivada; empate; fecha futura (dos casos); otra identidad no la ve; orden declarado. Controles: dos mutaciones de la regla dan `2 failed \| 14 passed (16)` cada una | `e8f8fe83`, `ba6f2ea4`, `f0c1eb1f` |
| b | La auto-activación abre esa membresía y, si ya no está activa, no abre ninguna y pide elegir | `apps/web/src/contexts/SessionContext.tsx`, `components/AvisoDeUltimoContexto.tsx`, `components/Shell.tsx`, `services/session.ts`. Pruebas: `__tests__/ultimo-contexto.test.tsx`, `components/AvisoDeUltimoContexto.test.tsx` | **M: 32 de 32 y 24 de 24.** Abre la que marca el servidor y no «la primera de esa organización»; revocada entre la sesión y la lista; rechazada al activar; dos marcas; sin otras membresías; a mitad de sesión; otra persona en la pestaña; elección a mano antes, durante y fallida; `/contexto` y `/auth/callback` | `4ae13c1a`, `cfbaeb86`, `744892e7`, `acac681c`, `b977f3bb`, `781c3f5b`, `3c68b29b`, `ff16c562` |
| c | Pruebas HTTP y e2e con una persona con dos membresías en la misma organización; `contexto-respuestas-tardias.spec.ts` afirma la membresía | HTTP: la de (a). e2e: `apps/web/e2e/auto-activate-last-context.spec.ts` (persona propia con dos membresías en la UnACh) y `contexto-respuestas-tardias.spec.ts` (sale como representante, afirma membresía, rol y chip) | **HTTP: M.** **e2e: E** para este agente —Playwright los colecciona (`playwright test --list`: 313 pruebas en 35 ficheros; 6 y 5 de estos dos) y no los corrió—. **L:** L-208 declara el primero 6 de 6 en Chromium sobre `569ddba5`. Con los cambios de la tercera vuelta no se ha corrido | `90a19dc2`, `5994d3a4`, `bf489cfc`, `31457116`, `fdb61420`, `d84e78ca` |
| d | Si hace falta columna, migración sellada y ensayo sobre una copia | — | **No hizo falta.** El dato ya estaba: `fijarContexto` escribe `membership.last_used_at` desde la 0048. Ningún commit de #337 toca `db/` (M: `git log --grep='#337' --no-merges -- db/` → 0). La 0090 reservada no se usó | — |
| e | Revisar `e2e/auto-activate-last-context.spec.ts` | Reescrito sobre una sesión real (`sesion.ts`, `oraculo.ts`); entra en `testMatch` (`playwright.config.ts`) y sale de `NO_CORREN` (`src/__tests__/specs-declarados.test.ts`) | **M** que está declarado y se colecciona (`specs-declarados` 6 de 6; `--list` 6 pruebas). El spec: **E** para este agente; **L** 6 de 6 sobre `569ddba5` (L-208) | `90a19dc2`, `31457116`, `fdb61420`, `d84e78ca` |

## Hallazgos de las tres vueltas

«Rojo antes» es la prueba nueva sobre el código sin el arreglo; se da el conteo
que imprimió vitest.

| ID | Qué | Prueba | Rojo antes → verde | SHA |
|---|---|---|---|---|
| H2 | Perder el contexto a mitad de sesión abría «el último» de otra sesión | `ultimo-contexto.test.tsx` | `2 failed \| 14 passed (16)` → 16 | `cfbaeb86` |
| H3 | Elegir a mano mientras volaba la lista: se encolaba «el último» detrás | ídem (tres caminos) | `2 failed \| 16 passed (18)` → 21 | `744892e7`, `569ddba5` |
| H4 | En `/auth/callback` el proveedor abría el último por detrás | ídem, con la página de verdad | `1 failed \| 19 passed (20)` → 20 | `acac681c` |
| H5, H6 | El e2e pasaba con el defecto; el vigía de «nunca» no tenía control positivo | e2e (E) y unitaria | mutación del vigía: `1 failed \| 19 passed (20)` | `5994d3a4`, `bf489cfc` |
| H7 | Una fecha de último uso en el futuro fijaba la membresía | `ultima-membresia-http.test.ts` | `1 failed \| 14 passed (15)` → 15 | `ba6f2ea4` |
| H8 | A quien administra la plataforma sin membresías se la mandaba a pedirse acceso | `AvisoDeUltimoContexto.test.tsx` | `4 failed \| 17 passed (21)` → 21 | `b977f3bb` |
| H10, H-3 | Tres textos de L-196; `/contexto` rotulaba con el identificador del rol | `ContextSwitcher`, `contexto/page`, `mi-trabajo/page` | `3 failed \| 18 passed (21)`; `2 failed \| 1 passed (3)` | `07e90f8b`, `0efa497f` |
| — | El aviso ponía un encabezado antes del `h1` | `alert.test.tsx`, `AvisoDeUltimoContexto.test.tsx` | `1 failed \| 41 passed (42)`; `3 failed \| 21 passed (24)` | `9903bc99` |
| N3 | Si en la pestaña entra OTRA persona se le decía que «su» membresía dejó de estar vigente; y heredaba el candado, el aviso y la lista en vuelo de la anterior | `ultimo-contexto.test.tsx`, siete casos | `7 failed \| 21 passed (28)` → 28. Siete mutaciones, una por cada cosa que se repone o se comprueba: todas ponen rojo algún caso (entre 1 y 3 cada una) | `781c3f5b` |
| N6 | Un intento a mano que FALLABA antes de arrancar el efecto quedaba en la línea base y se abría «el último» después | ídem, tres casos | `2 failed \| 1 passed \| 28 skipped (31)` → 31. Seis mutaciones: todas ponen rojo algún caso (1 o 2 cada una) | `3c68b29b` |
| N4 | Cuatro textos de la web y dos del API mandaban a «quien administra tu institución» | `__tests__/quien-da-acceso.test.ts` (barrido de `apps/web/src`), `login/motivos.test.ts`, `auth/callback/page.test.tsx`; API `auth/auth.test.ts` | web `2 de 14`, `2 de 14` y `2 de 2` rojas → 14, 14 y 2; API `47 tests \| 1 failed` → 47 | `f29a2073` |
| N5 | `AvisoDeIngreso` también ponía un `h2` antes del `h1` | `AvisoDeIngreso.test.tsx` | `14 tests \| 2 failed` → 14 | `1d127bd8` |
| N7 | Un uso real antiguo frente a una fecha futura: se escribe lo que hace el código | `ultima-membresia-http.test.ts` | Caracterización: verde al escribirse (16). Control: las dos mutaciones de la regla la ponen roja | `f0c1eb1f` |
| N2 | «Recargar es llegar»: se escribe y se fija, no se cambia | `ultimo-contexto.test.tsx` | Caracterización: verde al escribirse (32) | `ff16c562` |
| S2 | La limpieza del spec callaba y dejaba a la persona sembrada con sus eventos | `e2e/administracion.ts` (`retirarSinRastro`, `rastroDe`) | Medido sin Playwright, abajo | `fdb61420` |
| S4 | axe sólo miraba `critical` | `e2e/auto-activate-last-context.spec.ts` | **E** | `d84e78ca` |

### S2, medido sin Playwright

Con las funciones de verdad de `apps/web/e2e/administracion.ts` y el oráculo
apuntando a `vt_a337` (`VT_PG_BASE`, `VT_PG_CONTENEDOR`), después de que la
persona sembrada entrara y activara tres veces por el API de verdad
(`registerFixture` + `POST /contexts/actions/activate`):

| Momento | Qué queda de la persona |
|---|---|
| Antes de limpiar | `audit_event=3, auth_event=3, membership=2, person=1, vt_identity=1, vt_session=6` |
| Tras `retirarSembradas` (lo que usaba el spec) | `audit_event=3, auth_event=3, person=1, vt_identity=1` — el defecto |
| Tras `retirarSinRastro` | nada; 0 persona, 0 identidad; ninguna fila por ninguna clave foránea a `vt_identity` o `person` |
| `retirarSinRastro` con otra fila colgando de la identidad | LANZA con `identity_link_request_candidate_vt_identity_id_fkey` y no borra a medias (`membership=2` sigue) |

`retirarSembradas` no se tocó: la usan otros cuatro specs que siembran
administradoras, y lo que ellas firman cuelga de su identidad por más sitios.

## Medido sobre el árbol ya mezclado con `main`

`git merge main` (`91ea2eff`) entró **sin conflictos** (`5b29ce1b`). `main` ya
no estaba en `13ee3d77`: traía además la segunda vuelta de esta misma issue
(`e72f9b05`) y el merge de `origin/main`. Trae la migración 0091, así que la
base desechable se reconstruyó antes de medir. El segundo merge (`3f0fcdaf`)
es posterior a estas comprobaciones y no se repitieron: sólo trae gobernanza,
ni una línea de código.

Cada corrida, detrás de `pnpm preflight --gate` en LISTO; con NO LISTO no se
corrió. Una excepción, por un encadenado mal escrito: una corrida de un solo
fichero (`cambiar-contexto-por-la-barra.test.tsx`) salió con NO LISTO. Dio 8 de
8 y **no se cuenta** en nada de lo que sigue.

| Comprobación | Orden | Resultado |
|---|---|---|
| Tipos | `pnpm --dir apps/api run typecheck`, ídem `apps/web` y `packages/ui` | salida 0 las tres |
| Lint de la web | `pnpm --dir apps/web run lint` (tope 5) | 0 errores, 5 avisos: los cinco de antes, ninguno en ficheros de #337 (`e2e/axe.ts` ×2, `e2e/m13-financiamiento.spec.ts`, `e2e/modulo-a-gd1a.spec.ts`, `src/__tests__/smoke.test.ts`) |
| Lint de `ui` y del API | `pnpm --dir packages/ui run lint`; `pnpm --dir apps/api run lint` (tope 2) | salida 0; 0 errores, 2 avisos de antes (`esquema-minimo.test.ts`, `identidad-de-build.ts`) |
| API, 29 ficheros | los dos de contexto (`ultima-membresia-http`, `b04-ultimo-contexto-http`), sesión, acceso, contrato y vecinos | `Test Files 29 passed (29)` · `Tests 593 passed (593)` |
| Web, 18 ficheros | los de #337, `specs-declarados` y los vecinos del proveedor de sesión | `Test Files 18 passed (18)` · `Tests 260 passed (260)`, **4 de 4 corridas**, con la corrección de abajo. Antes de ella: 2 de 2 corridas con un rojo |
| `packages/ui` | `alert.test.tsx` | `Tests 42 passed (42)` |
| Contrato | `pnpm dlx @apidevtools/swagger-cli validate specs/001-vs01/contracts/openapi.yaml` | `is valid` |
| Navegador, sólo listar | `pnpm --dir apps/web exec playwright test --list` | `Total: 313 tests in 35 files`; 6 de `auto-activate-last-context.spec.ts` y 5 de `contexto-respuestas-tardias.spec.ts`. `administracion.ts` es un ayudante: no tiene pruebas propias |

### Un rojo intermitente que apareció al medir, y su causa

`src/__tests__/cambiar-contexto-por-la-barra.test.tsx` (de #321) dio un rojo en
las dos primeras corridas del conjunto de la web, cada vez en una prueba de
foco distinta; a solas, 4 de 4 en verde. `CLAUDE.md` ya lo traía como
intermitente desde el 06-10, con la causa sin medir.

**Causa, medida:** al elegir una opción, el selector se cierra desde la
continuación de una promesa, fuera de todo `act`. El diálogo sale del DOM en el
commit y el foco lo devuelve un efecto que corre después. La prueba afirmaba el
foco en cuanto el diálogo desaparecía: instrumentada, dijo `BODY` al instante y
`CHIP` 50 ms después. El producto hace lo que debe; la prueba miraba antes de
tiempo.

Se corrigió la prueba, no el producto (`6f070ed9`, **fuera de los diez puntos
del encargo**): las tres pruebas de foco esperan a que el foco llegue, con el
patrón que ya usaba la de `/memberships` en el mismo fichero. Controles: sin la
devolución del foco en el selector, `3 failed | 5 passed (8)`; sin la red del
`Shell`, `1 failed | 7 passed (8)`.

**Sin atribuir.** Con el proveedor de esta vuelta el hueco se vio en 3 de 6
corridas del conjunto; con el de `569ddba5`, en 0 de 3. Son pocas muestras y el
mecanismo no depende del proveedor —en los dos es un único commit—, pero no
queda demostrado que esta vuelta no lo haga más probable.

## No medido

- **Los specs de navegador, por este agente: nunca.** `pnpm e2e` no se corrió
  desde aquí en ninguna de las tres vueltas (en ésta, otra sesión lo tenía
  tomado). **L:** L-208 declara `auto-activate-last-context.spec.ts` 6 de 6 en
  Chromium sobre `569ddba5`; en este árbol queda el rastro de una corrida ajena
  de las 12:59 (`apps/web/test-results/.last-run.json` con `passed` y cinco
  capturas del spec). Eso es la SEGUNDA vuelta. **Sobre la tercera no lo ha
  corrido nadie**, y S2 y S4 tocan justo ese spec: su `afterAll` nuevo y el
  filtro de axe con `serious` no se han ejercido en un navegador.
- **Ningún recorrido en navegador** hecho por este agente, de ningún rol.
- `pnpm verify`, `pnpm gate`, y las suites completas del API y de la web sobre
  esta rama. Sólo corridas enfocadas. (**L:** L-209 declara `pnpm verify` 17 de
  17 sobre `91ea2ef`, que contiene la segunda vuelta.)
- **El trinquete del contrato** (`VALIDADAS`): sólo se exige en corrida
  completa. Los campos nuevos están declarados y `swagger-cli` valida, pero que
  ninguna respuesta lleve un campo sin declarar no se acreditó.
- **Producción:** si hay filas de `membership` con `last_used_at` en el futuro o
  empatadas por identidad. Con cualquiera de las dos el servidor no dice
  «última» y la persona elige; no rompe nada, pero no se contó.
- El aviso con contraste real: jsdom no lo calcula, y `check:contrast` mide
  tokens, no la pantalla armada.

## Condición de orden: el API antes que la web

La web nueva decide con `lastMembershipId` y `lastMembershipAvailable`, que un
API anterior a #337 no manda. Ausentes significan «no se sabe», y con «no se
sabe» no se abre ningún contexto: **con web nueva y API viejo a la persona se
le pide elegir contexto en cada ingreso** (M en unitaria: «con un API anterior
a #337… se pide elegir»). No se añadió un respaldo por organización, por
instrucción: sería volver al defecto. Es una degradación segura, y molesta.

**L**, sin medir desde este árbol: según L-208 la segunda vuelta se empujó a
`origin/main` a las 13:23 —lo que despliega la web— con el API de producción
retenido en `37b8883d`; según L-209 el API se desplegó después, con `d4df3eb`.
Entre uno y otro, producción habría estado con web nueva y API viejo, que es
la degradación descrita. La tercera vuelta no añade esa condición: no pide al
API ningún campo nuevo (lo único suyo que toca el API es el texto de N4), así
que su web puede desplegarse sobre el API que ya lleva la segunda.

Lo que hoy está en `origin/main` es la segunda vuelta: los defectos N3, N6, N4
y N5 de la tabla de arriba siguen ahí hasta que esta rama se integre.

## Procedencia: otras corridas dentro de este árbol

Este agente no lanzó ninguna de estas tres, y quedan en el árbol:

| Hora (13-10) | Rastro | Qué es |
|---|---|---|
| 12:59 | `apps/web/test-results/.last-run.json` (`passed`), `evidencia-issue-337/*.png` | Playwright sobre `auto-activate-last-context.spec.ts` |
| 13:15–13:16 | `.suite-stderr/*.err` | Las suites SQL de la puerta, por sus nombres (`cross-tenant`, `idempotencia`…) |
| 13:19–13:20 | `apps/web/.next/` | Un `next build` |

A las 12:59 el árbol estaba limpio en `569ddba5` hasta donde se puede fechar
(la segunda vuelta se confirmó a las 12:09). Las otras dos caen en la ventana
en que la tercera vuelta tenía cambios SIN CONFIRMAR —su primer commit es de
las 13:26—: lo que midieran no corresponde a ningún commit.

## Decisiones abiertas

No se construyó ninguna. Van al concilio.

1. **N2 — «recargar es llegar».** Quien perdió su contexto a mitad de sesión ve
   «no abrimos otro por ti»; si recarga, llega, y se le abre el último que usó
   en otra sesión. Fijado con prueba. Cambiarlo exige recordar entre cargas que
   ese contexto se perdió: fuera de la pestaña, o que lo diga el servidor.
2. **N8 — un cambio de rol sobre la misma membresía conserva la memoria.** La
   última membresía se recuerda por su identificador. Si la administración le
   cambia el rol, sigue siendo «la última» y se abre sola con el rol nuevo.
   Hallazgo del CONTRA; no se volvió a medir aquí.
3. **El aviso a quien administra la plataforma sin membresías** sale en cada
   carga: cerrarlo no se recuerda. Si debe recordarse, y dónde.
4. **Misma persona, sesión nueva.** N3 se arregló para OTRA identidad. Si la
   misma persona cierra sesión y vuelve a entrar en otra pestaña, y regresa a
   la primera antes de elegir contexto, ésta dice que su membresía «dejó de
   estar vigente» cuando lo que cambió fue la sesión. **M**, en unitaria
   desechable: la pantalla dice «La membresía con la que estabas trabajando
   dejó de estar vigente…» mientras el servidor contesta, para esa misma
   membresía, `lastMembershipAvailable: true`. No abre nada —pide elegir—, pero
   la frase es falsa. La sesión no trae nada que distinga «otra sesión» de «la
   misma sin contexto»; con lo que ya trae sólo se puede saber que ESA
   membresía sigue vigente. Qué decir entonces, y si esa pestaña debe tratarse
   como una llegada, es decisión de producto.
5. **Tres avisos de fallo** de `app/login/motivos.ts` siguen diciendo «avisa a
   quien administra tu institución». No hablan de conceder acceso, y por eso
   quedaron fuera de N4; la prueba los cuenta para que no crezcan. Si deben
   apuntar a la administración de la plataforma es decisión de texto.
6. **`membership.last_organization_id`** se sigue escribiendo y ya no lo lee
   nadie (ni su índice parcial). Retirarlo es otra issue.
