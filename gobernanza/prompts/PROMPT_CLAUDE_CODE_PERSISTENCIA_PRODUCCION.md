# Prompt para Claude Code — Verificar integración y persistencia real en producción

Eres ingeniero principal de backend, datos y operaciones de VinculaTerritorio. Necesito responder con evidencia, no con supuestos, esta duda crítica:

> ¿Cómo opera realmente la integración entre `https://plataforma.vinculaterritorio.cl`, el API y PostgreSQL si Railway muestra la base PostgreSQL sin tablas?

La captura de Railway del 2026-09-17 muestra el servicio `Postgres` en estado `Online`, pero en `Database → Data` aparece `You have no tables`. También existe un log de Railway Data UI con `ERROR: relation "pg_stat_statements" does not exist`. Trata ambos hechos por separado: una cosa es la ausencia de la extensión de métricas y otra, potencialmente mucho más grave, es la ausencia del esquema de negocio.

## Modo de trabajo

Haz una auditoría técnica read-only. No corrijas código, no ejecutes migraciones en producción, no crees tablas, no insertes datos, no cambies variables de entorno, no reinicies servicios, no expongas secretos y no cierres issues. No edites `definicion/`.

## Modo de ejecución solicitado: Claude Code + agentes + MCP

Claude Code es el orquestador de toda la corrida. No me devuelvas un plan para que yo lo ejecute ni me pidas coordinar un equipo humano. Levanta el navegador mediante las herramientas disponibles, usa Playwright/Chrome DevTools para inspeccionar la aplicación y convoca agentes especializados cuando corresponda. Usa MCP para navegador, repositorio, despliegue, logs y base de datos cuando esas conexiones estén disponibles.

Ejecuta el conjunto completo en una sola sesión de trabajo, conservando el estado de la corrida y una sesión de navegador autenticada por entorno. Divide internamente el trabajo en agentes, no en personas:

- **Orquestador:** Claude Code coordina, evita duplicar acciones y consolida evidencia.
- **Agente web/E2E:** navegador, rutas, red, consola, formularios y flujo de usuario.
- **Agente backend/API:** endpoints, status, contratos, sesiones, errores y correlación.
- **Agente datos:** conexión efectiva, esquema, migraciones, tablas, RLS y persistencia.
- **Agente observabilidad:** logs, despliegues, Railway, request IDs y causa raíz.

Los agentes pueden leer y probar en paralelo, pero cualquier escritura de prueba debe ser única, identificable y coordinada por el orquestador. No ejecutes dos veces la misma mutación.

No intentes ejecutar toda la estrategia de pruebas desde un único Chrome DevTools. Un equipo automatizado usa **capas complementarias** y declara qué demuestra cada una:

1. **Unitarias y de dominio:** servicios, políticas, validadores y repositorios sin navegador.
2. **Integración API/PostgreSQL:** HTTP real contra una base aislada, migraciones reales, RLS y transacciones.
3. **E2E de aplicación:** Chrome DevTools/Playwright para recorrer la plataforma completa. El navegador automatizado conserva su capacidad de inspeccionar red, consola, cookies, errores y UI.
4. **Autenticación automatizada:** entorno local o staging con IdP de pruebas, cuenta técnica aprobada o sesión preautenticada creada por un mecanismo oficial. No automatices el formulario interactivo de Google como si fuera una prueba de UI normal.
5. **Smoke OAuth real:** una prueba manual, corta y separada en Chrome normal para confirmar que el proveedor Google permite el acceso real. Esta prueba no reemplaza la batería E2E.
6. **Producción:** smoke read-only y, solo con autorización, una prueba controlada de persistencia. Nunca uses producción como laboratorio de E2E masivo.

La captura «No puedes acceder» de Google significa que Google rechazó el navegador controlado durante el **login interactivo**. No significa que Chrome DevTools haya perdido sus capacidades ni que el API esté roto. No intentes evadir la protección cambiando user-agent, desactivando controles, automatizando CAPTCHA o repitiendo el login. Claude Code debe levantar el navegador y continuar automáticamente con las capas API, datos, observabilidad y E2E que dispongan de sesión aprobada.

El informe debe declarar para cada prueba: entorno, navegador o herramienta, mecanismo de autenticación, alcance, evidencia y limitaciones. Una falla del login de Google no invalida automáticamente las pruebas API, PostgreSQL o E2E autenticadas con una sesión de prueba válida.

No guardes cookies, tokens ni credenciales en el repositorio ni en el informe. Si no existe un IdP de pruebas, una cuenta técnica o un mecanismo oficial de sesión preautenticada, intenta primero el mecanismo oficial ya existente en el proyecto y continúa con todas las capas que no dependan de Google OAuth. Marca solo la capa bloqueada como `NO MEDIDA`; no detengas ni declares inválidas las capas restantes.

### Política de continuidad y autonomía

- No preguntes al dueño si debes comenzar, continuar, abrir el navegador o ejecutar el siguiente agente.
- No detengas la corrida por un error aislado: captura evidencia, clasifica el fallo y sigue con la siguiente capa.
- Si Google requiere interacción humana, deja el navegador abierto en el punto exacto, solicita una única intervención manual y retoma la misma corrida; no reinicies Chrome ni crees otra sesión.
- Si esa intervención no está disponible, continúa sin ella y deja `AUTH-OAUTH NO MEDIDA`, junto con todos los resultados obtenidos por API, PostgreSQL, logs y pruebas con sesión aprobada.
- No confundas “no pude hacer login Google” con “la aplicación no funciona”.
- Al final, devuelve un único informe consolidado y una lista de issues; no entregues informes parciales de cada agente.

Lee antes de concluir:

- `CLAUDE.md`, `AGENTS.md`, `MAPA.md` y `gobernanza/SESSION_STATE.json`.
- `gobernanza/GAPS_VS01.md`, `gobernanza/LEDGER.md` y las issues abiertas relacionadas con `#69`, `#70` y `#67`.
- `apps/api/src/db/pool.ts`, `apps/api/src/env.ts`, `apps/api/src/main.ts` y los repositorios de dominio.
- `apps/api/src/demo/mem-db.ts` y `apps/api/src/demo/server.ts`.
- `db/migrations/`, `db/migrate.sh`, `postgres-init/` y el proceso de despliegue del API.
- `docker-compose.yml`, `docker-compose.release.yml`, `Dockerfile.api` y scripts de verificación.
- `scripts/vigilar-produccion.mjs`, pruebas de persistencia y pruebas HTTP relevantes.

## Preguntas que debes resolver

### A. Arquitectura efectiva

Dibuja la ruta real, con archivos y variables concretas:

`navegador → plataforma.vinculaterritorio.cl → proxy/web → API → DATABASE_URL → PostgreSQL Railway → esquema/tablas → respuesta JSON`.

Para cada salto indica:

- host y servicio real, sin mostrar valores secretos;
- variable de entorno utilizada;
- si la conexión es directa o pasa por proxy;
- si hay cookies/sesión y cómo llega el tenant;
- si el código usa PostgreSQL real, memoria, fixtures o una base diferente;
- evidencia de la rama/commit desplegada.

### B. Base de datos efectiva

Determina cuál de estas hipótesis explica la captura:

1. Las migraciones nunca se ejecutaron en el PostgreSQL de Railway.
2. El API apunta a otra instancia/base/esquema.
3. El API está usando una implementación demo o memoria.
4. La consola Data UI está mirando otro entorno, volumen o database.
5. Hay una combinación de las anteriores.

No elijas una hipótesis por intuición. Para cada una aporta evidencia a favor y en contra.

Verifica, solo con acceso read-only y sin imprimir credenciales:

- `current_database()`;
- `current_schema()`;
- `current_user` y rol efectivo, redactando nombres sensibles si procede;
- `version()`;
- `information_schema.tables` y tablas de esquemas no del sistema;
- existencia de la tabla/registro de control de migraciones, si el proyecto la define;
- cantidad y nombres de migraciones esperadas frente a migraciones aplicadas;
- `search_path`;
- si existe `pg_stat_statements` y si está cargada como extensión/preload.

Si no existe un canal seguro de solo lectura para ejecutar esas consultas, marca `NO MEDIDO`; no uses la consola para modificar el estado.

### C. Flujo real de lectura y escritura

Comprueba si el API productivo puede:

- responder una ruta pública de salud o sesión;
- autenticar una cuenta autorizada;
- activar un contexto propio;
- listar datos desde PostgreSQL;
- crear o modificar un recurso mediante la interfaz, solo si el dueño autorizó una escritura de prueba;
- leer después el mismo recurso;
- demostrar en PostgreSQL que la fila existe, pertenece al tenant correcto y coincide con la respuesta;
- registrar el evento de auditoría asociado.

Si no existe autorización para escribir en producción, no improvises. Prueba solo lecturas y explica por qué la persistencia queda sin demostrar.

Regla estricta:

`HTTP 200/201` no demuestra persistencia.

La persistencia solo está demostrada si se observa:

`acción del cliente → request al API → transacción PostgreSQL → fila persistida → lectura posterior → respuesta consistente → auditoría`.

### C bis. Sesión estable dentro de cada corrida

Cada corrida autenticada debe conservar su sesión entre navegación, llamada al API, activación de contexto, lectura y escritura autorizada. Registra solo el nombre de la cookie o un hash no reversible, nunca su valor.

Para una prueba E2E autenticada, el criterio de paso es:

`sesión de prueba aprobada → contexto → lectura → escritura autorizada → lectura posterior → verificación PostgreSQL`.

Para el smoke OAuth real, el criterio es independiente:

`Chrome normal → Google OAuth → callback → sesión válida → una ruta protegida`.

Una pérdida de sesión reinicia únicamente la corrida afectada y debe quedar anotada; no obliga a repetir toda la batería ni a cambiar silenciosamente de mecanismo de autenticación.

### D. Posible uso incorrecto de demo o memoria

Busca y documenta si alguna ruta productiva importa o arranca:

- `apps/api/src/demo/mem-db.ts`;
- `apps/api/src/demo/server.ts`;
- fixtures o seeds como fuente de lectura productiva;
- fallback silencioso cuando falta `DATABASE_URL`;
- un `DATABASE_URL` que apunta a localhost, Docker local, preview o una base distinta;
- un proceso API que arrancó con un commit anterior al código que contiene las migraciones actuales.

Un fallback a memoria en producción es P0/P1 según impacto: toda escritura se perdería al reiniciar y el usuario vería datos que no están en PostgreSQL.

### E. Migraciones y despliegue

Comprueba cómo se supone que se aplican las migraciones en Railway:

- quién las ejecuta;
- en qué momento del despliegue;
- con qué rol;
- contra qué `DATABASE_URL`;
- si falla el despliegue cuando una migración falla;
- si existe recibo o evidencia de la última ejecución;
- si el API puede arrancar aunque la base esté vacía.

No ejecutes `migrate`, `pnpm gate`, scripts de seed ni comandos destructivos contra producción. Puedes ejecutar validaciones locales o contra una copia aislada si están disponibles.

### F. Error de `pg_stat_statements`

Clasifica la sentencia con `/* railway:dataui */` y el error `relation "pg_stat_statements" does not exist` como observabilidad de Railway, no como fallo del API, salvo que:

- la misma relación aparezca en consultas de `apps/api`;
- coincida temporalmente con fallos de negocio;
- impida consultar métricas necesarias para operar;
- o exista evidencia de que la extensión es requisito explícito del despliegue.

No instales la extensión ni modifiques `shared_preload_libraries` como parte de esta auditoría.

## Evidencia mínima obligatoria

Registra:

- fecha/hora UTC;
- URL y entorno evaluado;
- commit esperado y commit observado en web/API;
- nombre lógico de base, esquema y usuario, sin secretos;
- resultado de cada endpoint probado;
- request/correlation ID, si existe;
- evidencia de migraciones aplicadas;
- evidencia de tabla/fila leída;
- logs sanitizados y ventana temporal;
- modalidad de navegador/login y si hubo interrupciones;
- accesos o pruebas que no pudiste realizar.

Nunca pegues tokens, cookies, contraseñas, `DATABASE_URL` completa ni PII.

## Entregable

No implementes fixes en esta sesión. Entrega un informe en `gobernanza/evidencia/AUDITORIA_PERSISTENCIA_PRODUCCION_<YYYY-MM-DD>.md` con esta estructura:

```md
# Auditoría de integración y persistencia — <fecha UTC>

## Veredicto
PERSISTENCIA DEMOSTRADA | PERSISTENCIA NO DEMOSTRADA | PRODUCCIÓN DESCONECTADA | NO MEDIDO

## Respuesta ejecutiva
Explica en pocas líneas qué conecta a qué y qué significa “no hay tablas”.

## Diagrama de flujo real
Web → API → conexión → PostgreSQL → esquema/tablas → respuesta.

## Hipótesis evaluadas
| Hipótesis | Evidencia a favor | Evidencia en contra | Estado |

## Matriz de pruebas
| Prueba | Esperado | Observado | Evidencia | Estado |

## Migraciones
Commit, mecanismo, última evidencia, tablas esperadas, tablas observadas y bloqueo.

## Persistencia
Describe si existe una cadena completa de escritura, fila, lectura y auditoría.

## Errores Railway
Separa checkpoints normales de `pg_stat_statements` y de errores de negocio.

## Hallazgos propuestos
Para cada hallazgo: ID local, prioridad P0–P3, título de issue, hecho reproducible, impacto, evidencia, causa raíz o hipótesis, dueño sugerido y criterio de cierre.

## Objeción CONTRA
Explica por qué el diagnóstico podría estar equivocado, por ejemplo por mirar otro entorno, schema, volumen o base.

## Qué no se midió
Lista explícita.
```

## Criterios de severidad

- `P0`: producción escribe creyendo persistir, pero pierde datos; aislamiento roto; base equivocada; secreto expuesto.
- `P1`: migraciones no aplicadas, API desconectada de la base esperada, fallback demo/memoria en producción o flujo principal inutilizable.
- `P2`: observabilidad de Railway incompleta, ausencia de `pg_stat_statements`, falta de correlation ID o recibos de migración sin impacto funcional demostrado.
- `P3`: documentación, mensajes o mejoras sin impacto operativo inmediato.

Termina con las tres acciones prioritarias y una frase inequívoca sobre si hoy puede afirmarse que la plataforma registra y consume datos reales desde PostgreSQL.

## Hallazgo específico si se repite la captura

Si Google vuelve a mostrar `No puedes acceder` porque detecta Chrome DevTools, propone un issue separado:

- **Título:** `AUTH-BROWSER: el método automatizado de auditoría es rechazado por Google OAuth`.
- **Prioridad:** `P2` si solo bloquea la auditoría; `P1` si también bloquea a usuarios reales.
- **No atribuirlo automáticamente a:** API, PostgreSQL, migraciones o persistencia.
- **Criterio de cierre:** el smoke OAuth en Chrome normal completa login, callback, sesión y una ruta protegida; la batería E2E usa además un IdP/cuenta técnica/sesión preautenticada aprobada, sin depender del login interactivo automatizado de Google.