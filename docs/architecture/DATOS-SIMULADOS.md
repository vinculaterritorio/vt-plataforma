# Datos fijos y simulados fuera de las pruebas — inventario (#297)

> Orden del dueño, 01-10-2026: «No debes usar mock, se espera realidad. Está prohibido usar datos hardcodeados.»

Este documento responde una pregunta: **¿por dónde puede el producto en ejecución —no sus pruebas— servir un dato simulado o fijo?** La tabla de abajo se genera de `scripts/caminos-simulados.registro.json`, que es lo que comprueba `node scripts/check-caminos-simulados.mjs` en cada `pnpm verify`. El documento y el control no pueden decir cosas distintas: si la tabla difiere del registro, el control falla.

## Universo y denominador (02-10-2026)

| Qué | Cuánto |
|---|---|
| Carpetas leídas | `apps/api/src`, `apps/web/src`, `packages/auth/src`, `packages/contracts/src`, `packages/ui/src` |
| Ficheros leídos | 710 |
| De ellos, fuera de las pruebas | 445 |
| Con alguna marca de dato simulado | 25, más el directorio `apps/api/src/demo/` (8 ficheros) |
| Caminos declarados | 11: 8 vivos en el código, 1 ya retirado, 2 en `db/` |
| Sin declarar | 0 |

«Fuera de las pruebas» es todo lo que no es `*.test.ts(x)`, `__tests__/`, `src/pruebas/` ni el fichero de arranque de vitest. `packages/ui/src` (75 ficheros fuera de pruebas) y `packages/contracts/src` (5) se leen y no tienen ninguna marca. Las cifras son las que imprime el control el día de la fecha; la línea final de cada corrida trae las vigentes.

## Qué se busca

| Marca | Qué significa |
|---|---|
| `fichero-simulado` | El nombre o la carpeta dice que es simulado: `mock`, `demo`, `fake`, `fixture`, `stub`, `dummy`, `simulad…`, o un `test-…` que no es una prueba |
| `importa-simulado` | Un fichero del producto importa uno de ésos: es por donde el dato simulado llega |
| `termino-simulado` | Un identificador o una cadena nombra algo simulado (`"mock"`, `x-demo-…`, `registerFixture`, `caidaSimulada…`) |
| `uuid-literal` | Un identificador escrito a mano |
| `correo-literal` | Una dirección de correo escrita a mano (el `placeholder` de un campo no cuenta: enseña el formato, no es un dato) |
| `host-local` | Un `localhost` o `127.0.0.1`: valor de conexión por defecto |
| `interruptor` | Una variable de entorno que abre un camino simulado: `AUTH_DEV_LOGIN`, `VT_OIDC_MOCK`, `VT_ARNES_DE_PRUEBAS`, `VT_TEST_SESSION_SECRET` |

Los comentarios no cuentan. El número de apariciones por fichero es **exacto**: una más es un camino nuevo y falla; una menos también falla, para que el registro no afirme lo que ya no existe. Cada fichero restringido declara además la **guarda** que lo restringe (`exige`), y si ese texto desaparece el control falla aunque las marcas sigan igual.

## Tabla por hallazgo

<!-- tabla-generada:inicio (node scripts/check-caminos-simulados.mjs --escribir) -->

| ID | Qué es | Dónde | ¿Alcanzable en producción? | Decisión | Por qué |
|---|---|---|---|---|---|
| SIM-01 | Adaptador simulado de IA: devuelve sugerencias de texto fijo con la forma de las de un modelo (incluye prosa de borrador de informe M07) | `apps/api/src/modules/ai/mock.adapter.ts` — fichero-simulado×1, importa-simulado×1, termino-simulado×2<br>`apps/api/src/modules/ai/borrador-informe-mock.ts` — fichero-simulado×1<br>`apps/api/src/modules/ai/ai.registry.ts` — importa-simulado×1, termino-simulado×5, interruptor×1<br>`apps/api/src/tools/smoke-asistente.cli.ts` — termino-simulado×6 | no | restringido | Sólo lo instancia `ai.registry` y sólo si `adaptadorDePruebasPermitido()`: NODE_ENV=test (vitest) o VT_ARNES_DE_PRUEBAS=true (Playwright), y nunca con NODE_ENV=production (#292). `borrador-informe-mock.ts` lo importa sólo el adaptador simulado: genera prosa de AI-06 en el arnés, no en producción. Fuera de las suites, pedir el proveedor `mock` —por la variable o por la fila de `ai_agent`— es un error de configuración y la respuesta es 503 «asistencia no disponible», no texto fijo. `pnpm smoke:ia` falla si el catálogo resuelve el simulado. Retirado en #297: `modules/ai/index.ts` ya no lo reexporta. Lo que este control NO ve es la fila `provider = 'mock'` en la base; de eso responde el registro en ejecución. |
| SIM-02 | Cabecera `x-demo-ia-caida`: finge que el proveedor de IA está caído y deja una fila de caída en dos registros que no admiten corrección | `apps/api/src/controllers/needs.controller.ts` — termino-simulado×7 | no | restringido | Hasta #297 bastaba con no estar en producción: en la base local o en una de ensayo, cualquiera con sesión podía escribir caídas que no ocurrieron. Ahora sólo se escucha dentro de las suites, con la misma regla que SIM-01 (`adaptadorDePruebasPermitido`). Para enseñar el camino degradado en una demostración se usa el interruptor real (`AI_KILL_SWITCH` o `ai_agent.enabled`). |
| SIM-03 | Arnés de demostración `apps/api/src/demo`: servidor HTTP propio (puerto 8787) con base en memoria y datos sembrados a mano | `apps/api/src/demo/` (el directorio entero) | no | pendiente del dueño | Es otro proceso: hay que arrancarlo a mano con `tsx src/demo/server.ts`, y ningún fichero del producto lo importa (si alguno lo hiciera, este control lo marca como `importa-simulado`). Pero el `Dockerfile` copia `apps/api` entero, así que viaja en la imagen de producción, y la orden del 01-10 dice «prohibido usar datos hardcodeados». ¿Se borra el arnés, que `CLAUDE.md` y los agentes `backend` y `frontend` citan como referencia, o se conserva y se deja fuera de la imagen? No es retirable sin decidirlo: borrarlo cambia documentos de gobierno y sacarlo de la imagen toca el `Dockerfile` del despliegue. |
| SIM-04 | Proveedor de identidad simulado (OIDC local en el puerto 9090) y el «modo mock» que el API y la web informan cuando el emisor es de bucle local | `apps/api/src/modules/auth/oidc-mock.server.ts` — fichero-simulado×1, termino-simulado×23, host-local×6<br>`apps/api/src/main.ts` — importa-simulado×1, termino-simulado×5, host-local×1, interruptor×1<br>`apps/api/src/modules/auth/oidc.config.ts` — termino-simulado×1, host-local×5<br>`apps/api/src/modules/auth/auth.controller.ts` — termino-simulado×9<br>`apps/api/src/controllers/platform-admin.controller.ts` — termino-simulado×5, interruptor×1<br>`packages/auth/src/index.ts` — termino-simulado×1<br>`packages/auth/src/oauth.service.ts` — termino-simulado×2, host-local×4<br>`apps/web/src/app/(protected)/admin/seguridad/page.tsx` — termino-simulado×2<br>`apps/web/src/app/(protected)/cuenta/page.tsx` — termino-simulado×1<br>`apps/web/src/services/security.ts` — termino-simulado×1 | no | restringido | El servidor sólo arranca con VT_OIDC_MOCK=1 y NODE_ENV distinto de production. En producción `resolveOidcConfig` se niega a arrancar si el emisor es de bucle local o si las credenciales son las de desarrollo, así que `oidcIsLocalMock()` no puede ser cierto allí. El resto de las marcas es el producto DICIENDO en qué modo está («Simulado (entorno de pruebas)» en /admin/seguridad y en /cuenta): informa, no simula. |
| SIM-05 | Entrada de desarrollo sin autenticar (`AUTH_DEV_LOGIN`): abre sesión como una persona ya sembrada, sin comprobar nada | `apps/api/src/auth/dev-login.ts` — interruptor×1<br>`apps/api/src/controllers/context.controller.ts` — interruptor×1 | no | restringido | Exige AUTH_DEV_LOGIN=true Y NODE_ENV distinto de production, en los dos sitios que la leen. No crea personas ni membresías, y cada uso queda en `auth_event` con su propio código. La variable va en "false" en `docker-compose.yml`. Sigue siendo un agujero de autenticación fuera de producción, y su propio fichero dice que «desaparece en cuanto el login real funcione». No se retiró aquí: cuatro suites del API la ejercitan y quitarla es decidir que el entorno local sólo se recorre con Google. |
| SIM-06 | Sesiones acuñadas para pruebas: `POST /test/session`, `SessionService.registerFixture` y la herramienta `acunar-sesion` | `apps/api/src/controllers/test-session.controller.ts` — fichero-simulado×1, interruptor×3<br>`apps/api/src/app.module.ts` — importa-simulado×1<br>`packages/auth/src/session.service.ts` — termino-simulado×2<br>`apps/api/src/tools/acunar-sesion.ts` — termino-simulado×1<br>`apps/api/src/aceptacion/arnes.ts` — termino-simulado×2 | no | restringido | La ruta sólo se registra si hay VT_TEST_SESSION_SECRET y NODE_ENV no es production: sin secreto responde 404, no 403. `registerFixture` lanza en producción. La herramienta de línea de comandos exige tener la máquina y la base. Las sesiones que crean son filas reales de `vt_session` para identidades que ya existen: no inventan personas ni membresías. |
| SIM-07 | Corpus de identificadores de las suites que vive fuera de ellas: los UUID de `db/seed-dev.sql` y un catálogo de regiones para jsdom | `apps/api/src/mocks/mock-corpus.ts` — fichero-simulado×1, uuid-literal×18<br>`apps/web/src/mocks/catalogo-territorial.ts` — fichero-simulado×1 | no | justificado | Sólo los importan ficheros de prueba; medido: ningún fichero del producto los importa, y si uno lo hiciera este control lo marca como `importa-simulado` sin declarar. No se movieron bajo una carpeta de pruebas porque `mock-corpus.ts` lo importan 78 suites del API que otras ramas están tocando a la vez: es un cambio mecánico que conviene hacer solo. `test-session.controller.ts` lo nombra en un comentario, no lo importa. |
| SIM-08 | Valores de conexión por defecto escritos en el código: la base local, los orígenes de CORS y las redirecciones a localhost | `packages/auth/src/db.ts` — host-local×1<br>`apps/api/src/cors.ts` — host-local×2<br>`apps/api/src/auth/oauth-validation.ts` — host-local×2 | no | restringido | Los tres se apagan con NODE_ENV=production: sin DATABASE_URL el pool se niega a conectarse a la base local en vez de asumirla, y los orígenes y las redirecciones a localhost sólo se admiten fuera de producción. Sin la variable, fuera de producción el API se conecta a `127.0.0.1:55432/vt`, que es la base local del dueño: es la razón por la que las suites se redirigen a una base desechable. |
| SIM-09 | `MOCK_MEMBERSHIPS`: tres membresías inventadas («Organización Ejemplo») que `context.controller.ts` servía cuando no había base | — | no | retirado | Retiradas en #317 (commit cbdd8f8). Fuera de producción eran alcanzables: sin DATABASE_URL y con AUTH_DEV_LOGIN=true, pedir `membership-1` devolvía una sesión en una organización que no existe. Hoy, sin base, la lista es vacía y la respuesta 403. Queda la fila para que el inventario cuente lo que hubo; el control falla si un identificador así reaparece en ese fichero. |
| SIM-10 | `db/seed-dev.sql`: el corpus de desarrollo (cinco organizaciones, personas e identidades inventadas, dos necesidades) | `db/seed-dev.sql` (fuera del universo que se lee) | no | justificado | Lo cargan `scripts/db-local.sh seed` y la puerta (`verificacion-autoritativa.sh`) sobre bases locales o desechables; ni el `Dockerfile`, ni `desplegar-api.sh`, ni el arranque del API lo aplican. Es un fichero SQL fuera del código que este control lee: que no esté cargado en una base concreta no se puede comprobar desde aquí, se mide en esa base. |
| SIM-11 | `db/seed-demo-operadores.sql`: contenido de demostración (organizaciones, necesidades, desafíos, capacidades, convenios y un proyecto) escrito para cargarse EN PRODUCCIÓN junto a tres cuentas reales | `db/seed-demo-operadores.sql` (fuera del universo que se lee)<br>`db/seed-demo-operadores-revertir.sql` (fuera del universo que se lee) | sí | pendiente del dueño | Su cabecera dice que está pensado para correr en producción y `docs/operaciones/DEMO-TRES-CUENTAS.md` describe cómo. Si se aplicó, hay en producción necesidades y organizaciones que nadie registró, mezcladas con las reales en listados e indicadores. No se midió si está cargado: este trabajo no tiene acceso a producción. Existe `db/seed-demo-operadores-revertir.sql`. ¿Se revierte ese contenido en producción ahora que rige «se espera realidad», o se conserva marcado como demostración mientras dure el piloto? |

<!-- tabla-generada:fin -->

## Qué se retiró o se restringió con #297

- **SIM-02** — la cabecera `x-demo-ia-caida` dejó de escucharse fuera de las suites. Antes bastaba con no estar en producción.
- **SIM-01** — `modules/ai/index.ts` ya no reexporta el adaptador simulado.
- **SIM-09** — las membresías inventadas ya estaban retiradas (#317); quedan inventariadas.

Lo demás ya estaba restringido a fuera de producción antes de este inventario; lo que se añade es que la restricción queda **vigilada**: quitar la guarda pone la puerta en rojo.

## Decisiones que quedan para el dueño

El control las imprime en cada corrida; no las da por resueltas.

- **SIM-03** — ¿se borra el arnés `apps/api/src/demo`, o se conserva y se deja fuera de la imagen?
- **SIM-11** — ¿se revierte en producción el contenido de `db/seed-demo-operadores.sql`? **No se midió si está cargado**: este inventario se hizo sin acceso a producción.

Y dos que el inventario deja escritas como restringidas pero que la orden del 01-10 invita a reabrir: la entrada de desarrollo sin autenticar (**SIM-05**) y mover el corpus de identificadores de las suites bajo una carpeta de pruebas (**SIM-07**).

## Lo que este control no puede ver

- **Un valor fijo sin ninguna de estas marcas.** Un `return [{ nombre: "…" }]` con un nombre cualquiera no lleva `mock` en ninguna parte. De eso responden la revisión y las pruebas que comparan con la base.
- **Lo que hay en una base.** Una fila `provider = 'mock'` en `ai_agent`, o un seed cargado donde no debe. Lo primero lo corta el registro de IA en ejecución (responde 503, no texto fijo) y lo mide `pnpm smoke:ia`; lo segundo se mide en esa base.
- **Si una guarda es correcta.** Sólo comprueba que el texto que la escribe sigue en el fichero.
- **Una variable de entorno nueva** que abra un camino simulado: la lista de interruptores es cerrada y hay que ampliarla a mano.

## Cómo se mantiene

```bash
node scripts/check-caminos-simulados.mjs               # comprueba; sale 1 si hay algo sin declarar
node scripts/check-caminos-simulados.mjs --inventario  # lista cada fichero con sus marcas
node scripts/check-caminos-simulados.mjs --escribir    # regenera la tabla de este documento
```

Si el control falla por un camino nuevo, las salidas son las de la issue: **retirarlo**, **restringirlo** a las suites (y declarar su guarda), o **justificarlo** por escrito en el registro. Declararlo sin decisión no pasa: el registro exige el porqué.
