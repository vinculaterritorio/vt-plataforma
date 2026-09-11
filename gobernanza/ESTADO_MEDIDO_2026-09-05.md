# Estado de VinculaTerritorio

**Esta primera página es la respuesta corta, y se reescribe.** Debajo, a partir
de «Estado medido — 05-09-2026», está el registro completo con la evidencia de
cada cifra: secciones fechadas, en orden. **Ésas no se reescriben nunca**; se
añade la siguiente. Lo que se corrige, se corrige diciendo qué decía antes.

*Portada actualizada el 06-09-2026 por la noche. La anterior decía 31
migraciones, 59 tablas y 146 pruebas de navegador: era la foto de la mañana.*

## Dónde estamos, en una pantalla

Los **13 módulos** tienen migración, servicio, controlador y pantalla. Lo que se
mide arranca de un PostgreSQL **vacío**. Son **dos** trabajos, y el guion es el
primero: no corre el navegador, eso es el segundo job del YAML.

    38 migraciones · 65 tablas y 2 vistas · 14 suites SQL de ataque en verde
    migraciones selladas · fronteras ADR-001 · sin bytes de control
    trazabilidad de la línea base · sin vulnerabilidades críticas · contraste AA
    tests, tipos, lint y build del front
    ════ Todo pasa ════

    docker run -d --name vt_ci_pg -e POSTGRES_PASSWORD=vt_password_dev -p 55433:5432 postgres:18-alpine
    PSQL_BIN="docker exec -i vt_ci_pg psql" PGPORT_APP=55433 bash scripts/verificacion-autoritativa.sh

**Las dos variables no son opcionales.** Sin ellas `psql` no está en el PATH y la
puerta sale con ocho comprobaciones en rojo sin un solo defecto real.

Y el segundo trabajo, que abre las pantallas —**158 pruebas**, con accesibilidad
WCAG 2.2 AA a CERO infracciones en escritorio y en móvil (390 px)—:

    pnpm --dir apps/web exec playwright test

## Cuánto falta, contado y no estimado

Desde el 06-09 la pregunta tiene respuesta numérica. Los **367 requisitos** del
registro maestro ANX-01 —no de ANX-08, que sólo trae 125— están **citados en el
código o declarados con su motivo medido**, sin tercera opción, y la puerta lo
comprueba en cada corrida:

    367 requisitos · 274 citados en el código · 93 declarados · 0 sin trazar
    P0: 122 de 156 citados

El trinquete de «sin trazar» recorrió **188 → 169 → … → 32 → 0** y en cero cambia
de oficio: ya no reduce una deuda, impide que vuelva a crecer. Un requisito nuevo,
o uno que pierda su cita, pone la puerta roja el mismo día.

**Y las 93 declaraciones no son 93 tareas.** Agrupadas por lo que las bloquea:

| | |
|---|---|
| **46** | código que se puede escribir hoy |
| 11 | sin sujeto todavía: no hay retrieval, ni agentes con herramientas, ni API externa |
| 9 | no es código nuestro: MFA del proveedor, backups, cifrado en tránsito, RPO y RTO |
| 9 | es proceso, no código |
| 7 | esperan una decisión tuya |
| 6 | exigen despliegue para poder medirse |
| 5 | necesitan algo de fuera |

Casi la mitad no las cierra nadie escribiendo código.

## Lo que hay que saber antes de fiarse de esas cifras

Cinco números están fijados a mano **a propósito**, y la puerta se pone roja hasta
que alguien los sube en el mismo commit que los cambia: tablas esperadas (**65**),
distancia con el contrato OpenAPI (**130 rutas servidas que el contrato no
declara**), requisitos sin trazar (**0**), infracciones de accesibilidad (cero) y
los sellos de las 38 migraciones. Un número que sube sin que nadie lo escriba es
deriva; uno que sube con su motivo es una decisión.

Y una advertencia sobre el entorno: **la base local antigua incumple ADR-043**.
El compose ya está arreglado, pero un volumen creado antes sigue teniendo a
`vt_migrator` como superusuario, y con eso la suite se pone verde por la razón
equivocada. `roles-adr043.test.ts` lo dice en rojo con el comando dentro.

## Lo que falta, y de quién es

**Del dueño, y bloquea desplegar:** registrar el callback en Google Cloud Console
—sin eso nadie ha entrado nunca por el flujo real—, romper el bucle de
redirección del dominio, renombrar `VT_AI_PROVIDER` en el despliegue, y **empujar
la rama**: va **114 commits** por delante y, mientras no se empuje, GitHub Actions
no ha corrido ni una vez. La etapa 7 está probada en local y sin estrenar.

**Ocho decisiones te esperan** en `DECISIONES_PENDIENTES_2026-09-05.md`, y desde
el 06-09 se sabe cuánto pesa cada una: la **1** (no existe modelo de región)
bloquea 5 requisitos, uno P0; la **7** (`CR-VT-0001`, el acceso de soporte)
bloquea 6, dos de ellos P0; la **8** (cuántos días vale una verificación) es sólo
un número, porque el mecanismo ya está escrito.

**Necesitan algo de fuera:** VT-M12-RF-008 pide un conjunto dorado de necesidades
reales con su estructura esperada, y eso sólo puede venir del cliente —un fixture
generado por nosotros no es oráculo—; VT-M12-RF-009 necesita un segundo proveedor
real, porque caer al mock en silencio sería peor que fallar.

## Lo que se cerró el 06-09, por si se busca el patrón

Con migración: unidades jerárquicas (0038), sustitución de puesto (0039),
**bitácora sin texto libre** impuesta por el motor (0040), **idempotencia** con
reserva previa (0041), **límite de peticiones** (0042), **registro de incidentes**
de seguridad (0043) y **origen por campo** —ia / ia_editado / manual— (0044).

Sin migración: **exportación masiva** con permiso propio, tope, registro en la
misma transacción e inyección de CSV neutralizada; **delimitación del texto que
viaja al modelo** frente a prompt injection; **estado anterior** en las seis
transiciones del desafío; el **recorrido completo** necesidad → conocimiento en
una sola prueba; **salud del servicio**; **análisis de los bytes** de los archivos
subidos; **frescura** del catálogo de financiamiento; **sellos** de las
migraciones con su ADR de roll-forward; la **bandeja de trabajo** con plazos,
atrasos y siguiente acción escrita; y el **tiempo de ciclo y en estado**.

## Cómo se trabaja aquí, en cuatro líneas

Se verifica ejecutando, no leyendo: once de los doce defectos que han importado
aparecieron ejecutando. Cada control se prueba por los dos lados y además se
**sabotea**, porque un control que no se rompe a propósito no se sabe si mide
—el 06-09 ese hábito pilló dos pruebas propias que pasaban sin comprobar nada—.
Lo que puede imponer el motor se impone en el motor. Y «N passed» no es
verificación: lo que hay que mirar es «Test Files N passed».

---

# Estado medido — VinculaTerritorio, 05-09-2026

Este documento sustituye a las tablas de estado que declaraban verificado lo que
no lo estaba. Todo lo de aquí sale de **ejecutar**, no de leer, y cada cifra dice
con qué comando se obtuvo para que se pueda discutir contra la salida y no contra
la opinión de nadie.

**Cómo se midió.** Base recreada desde cero y sembrada antes de cada corrida:

```bash
docker compose down -v && docker compose up -d postgres      # esperar healthy
docker exec -i vt_postgres psql -U vt_migrator -d vt_dev -q -f - < vinculaterritorio-repo/db/seed-dev.sql
cd vinculaterritorio-repo/apps/api && npx vitest run && npx tsc --noEmit
```

---

## 1. Por qué hacía falta rehacer la tabla

La anterior declaraba **«act-as ✅ verificado»**, **«platform-admin 7/7»** y
**«227 tests pass»**. Las tres eran falsas, y no por descuido de quien las
escribió: el marcador que las respaldaba tenía **ocho archivos de prueba
excluidos** (`vitest.config.ts`, commit `7aadfd4`), entre ellos los que ejercen
el aislamiento multi-tenant. Un gate que cita una suite recortada como evidencia
mide el recorte, no el producto.

El caso más claro: el **act-as** figuraba como verificado y **nunca funcionó**.
Escribía en la tabla `session` —la que el middleware no lee— y calculaba la
respuesta sobre el contexto mutado en memoria, así que la sesión real no cambiaba
jamás. La rama de act-as del `PolicyGuard` no se ejerció ni una vez.

Un patrón por encima de los defectos sueltos: el merge **`a1c9263`** (02-09) se
llevó por delante **cuatro** piezas —la auditoría de `ContextSwitched`, la
implementación Auth0 de ADR-069, el cableado de la capacidad de plataforma y el
`@RequirePolicy` de auditoría— y nadie lo notó porque los tests que lo habrían
visto estaban fuera del marcador.

---

## 2. La suite, medida

Cierre del 05-09-2026.

| Paquete | Pruebas | Archivos | Estado |
|---|---:|---:|---|
| `@vt/api` | **413** | 32 | verde |
| `@vt/ui` | 138 (+7 saltadas) | 9 | verde |
| `@vt/web` | **53** | 8 | verde |

`npx turbo run test typecheck lint` — **6 de 6 tareas en verde**. `next build`
compila **19 rutas**. **75 rutas** de API declaradas. **15 migraciones** que
aplican sobre base creada desde cero, más **4 archivos de prueba en SQL directo**
(`db/tests/`) que atacan invariantes sin pasar por la aplicación.

Recorrido de la jornada, con la base recreada y sembrada en cada paso:
**67 → 23 → 17 → 13 → 5 → 3 → 2 → 1 → 0** de fallos, mientras el número de
pruebas medidas subía **225 → 413** en el API y **13 → 53** en el frontend.
El primer número medía menos cosas que el último.

### Guardianes que ahora existen y antes no

Tres pruebas que no comprueban una funcionalidad sino que **impiden que vuelva a
pasar algo que ya pasó**:

- **`politicas-cableadas.test.ts`** — toda ruta de dominio declara `@RequirePolicy`,
  leído del router real. Existe porque se midió: al quitar la política de
  `/organizations`, sus **seis** pruebas por HTTP siguieron en verde. Es
  indetectable desde fuera porque `exigirContexto` también responde 403. Es
  exactamente como `GET /audit` estuvo abierto siendo la única de 33 rutas sin
  guard. Al escribirlo encontró **4 rutas más sin política**; se revisaron una a
  una y las cuatro son legítimas, con su motivo escrito.
- **`migraciones-ordenadas.test.ts`** — ninguna migración nueva reusa un número.
  Hoy hay dos pares que lo comparten (`0004_` y `0005_`) y se revisó que no
  chocan entre sí, pero el número **es** el contrato de orden y el aplicador usa
  un glob de shell: cuál va primero lo decide la intercalación del sistema.
- **`__tests__/smoke.test.ts`**, reescrito — contrasta las etiquetas del frontend
  contra el `CHECK` de la migración, el catálogo de roles contra `policy.guard.ts`
  y los tipos de sujeto contra `audit.controller.ts`. Antes estaba **excluido** de
  la configuración y sus seis pruebas comprobaban el literal de la línea anterior.

### El frontend, aparte, porque su marcador era falso

`@vt/web` declaraba 13 pruebas: **6 estaban excluidas** en `vitest.config.ts` y
las otras 7 **no podían fallar**. Además el frontend **no podía tener pruebas de
componente**: `environment: 'node'` e `include` sólo con `.test.ts`, así que
`@testing-library/react` estaba declarado como dependencia y era inejecutable.

Y una lección que costó un 500: la página de capacidades estaba completamente
rota —le faltaba su hoja de estilos— con `tsc --noEmit` en verde y sus 7 pruebas
de componente en verde. Sólo abrirla lo dijo. `next build` sí lo caza, y desde
entonces entra en la verificación.

---

## 3. Los 13 módulos, contra ANX-08

Alcance congelado: **367 requisitos**, **13 módulos**, Scope Freeze desde el
15-08-2026.

| Módulo | RF | Criticidad | Estado medido |
|---|---:|---|---|
| **M01** Organizaciones, usuarios y permisos | 10 | Core crítico | **Parcial** — identidad, roles, RLS, ámbitos, membresías, capacidad de plataforma |
| **M02** Mapa de capacidades | 8 | P1 | **6 de 8** — esquema, servicio, rutas y pantalla. RF-004 (semántica IA) es M12; RF-007 parcial (ver decisión 1) |
| **M03** Necesidades y desafíos | 10 | Core crítico | **Parcial** — VS-01 completo, y la cadena sigue hasta proyecto |
| **M04** Matching y equipos | 10 | Core crítico | **8 de 10** — con el P0 impuesto por el motor. RF-009 parado (decisión 1); RF-002 en su mitad de IA es M12 |
| **M05** Proyectos y portafolios | 13 | Core crítico | **10 de 13** — RF-011 depende de M13, RF-012 de M10, RF-013 es P2 |
| **M09** Comunicación, reuniones, evidencias | 9 | Core de evidencia | **Mínimo** — `file_asset` y auditoría; sin reuniones ni acuerdos |
| **M10** Indicadores, tableros y analítica | 9 | Core de impacto | **7 de 9** — catálogo, mediciones, agregación y tablero. RF-004 parcial (decisión 1); RF-009 es P2 |
| **M12** Inteligencia artificial | 10 | Core transversal | **Mock** — HITL y kill switch reales; proveedor real sin usar |
| **M06** Convenios y alianzas | 8 | P1 | **Cero código** |
| **M07** Prácticas, tesis y empleabilidad | 9 | P1 | **Cero código** |
| **M08** Formación continua | 8 | P1 | **Cero código** |
| **M11** Repositorio y conocimiento | 8 | P1 | **Cero código** |
| **M13** Financiamiento y fomento | 13 | P1 estratégico | **Cero código** |

**Los cuatro módulos Core crítico tienen ya recorrido de punta a punta.** Quedan
cinco sin empezar, todos P1, ninguno en la cadena principal.

### La cadena del producto, recorrida en navegador contra PostgreSQL real

    necesidad → desafío → capacidades → candidato → lista corta → invitación
              → proyecto (organizaciones, equipo, hitos, entregables, riesgos,
                          historial) → indicadores

Cada tramo se ejecutó, no se leyó. Las tres cosas que más costaron encontrar
aparecieron abriendo el navegador o atacando la base con SQL, nunca revisando
código.

---

## 4. Lo que está abierto y con nombre

Ninguno se dedujo: todos aparecieron ejecutando.

### Cerrado desde la última versión de este documento

| # | Qué era | Cómo se cerró |
|---|---|---|
| 1 | Deshabilitar a una persona no mataba su sesión | `session.store.obtener` lleva un `NOT EXISTS` sobre `person.deactivated_at`, probado por los dos lados |
| 2 | Dos lectores de `vt_session` con reglas distintas | Unificado; era la causa de (1) |
| 3 | `GET /audit` sin `@RequirePolicy` | Declarada, **y** con un guardián que exige política a toda ruta de dominio leyendo el router real |

### Sigue abierto

| # | Qué | Dónde | Por qué importa |
|---|---|---|---|
| 4 | Siete tipos de evento se pierden en memoria | `auth/auth.events.ts:28` | `auth_event` tiene **0 filas**; deuda T-06/B-09 |
| 5 | El act-as está cerrado a propósito | `platform-admin.controller.ts` | Abrirlo exige **CR-VT-0001**: `VT-US-0017` pide 5 condiciones y 2 son imposibles hoy |
| 6 | Sólo puede existir **un** administrador de plataforma | `platform-admin.repository.ts` | Bloquea la «segunda aprobación» de `VT-US-0017` |
| 7 | `openapi.yaml` no declara ninguna ruta `/admin`, ni las de M02/M04/M05/M10 | contrato | El contrato congelado se quedó atrás respecto al código: **75 rutas** declaradas hoy |
| 8 | El pool de `@vt/auth` no hace `SET ROLE` | `packages/auth/src/db.ts` | Ver la nota de abajo: es defensa en profundidad, no un agujero |
| 9 | `claim()` es TOFU | `platform-admin.controller.ts` | La primera sesión autenticada se queda el puesto |
| 10 | Cada corrida de la suite deja filas permanentes | `audit_event` | Append-only por diseño: **119 filas** tras una corrida sobre base recién creada |

**Sobre el (8), medido el 05-09-2026 y corregido respecto a la versión anterior
de este documento.** El pool de `apps/api` sí hace `SET ROLE vt_app_runtime`; el
de `packages/auth` no, y **siete** controladores lo usan. La versión anterior
decía «sin la red de `vt_app_runtime`», que se puede leer como «RLS no se
aplica». **No es el caso:** `pg_roles` dice que `vt_app` tiene
`rolsuper = f` y `rolbypassrls = f`, y las tablas son de `vt_migrator` con
`FORCE ROW LEVEL SECURITY`, así que las políticas se evalúan igual. Sin tenant
fijado, una consulta como `vt_app` devuelve **0 filas**.

Lo que se pierde sin el `SET ROLE` es la segunda barrera: el día que alguien
conceda a `vt_app` un privilegio de más, esas siete rutas quedarían sin la
protección que las nueve del otro pool sí tienen. Merece arreglarse; no merece
llamarse agujero.

---

## 5. Bloqueado fuera del código

Nada de esto lo puede resolver un agente:

1. **Registrar en Google Cloud Console** el URI
   `https://vinculaterritorio.vercel.app/api/v1/auth/callback`. **Sin esto nadie
   ha entrado nunca por el flujo real**: el sitio responde 200 y Google lo rechaza
   con `redirect_uri_mismatch`.
2. **Romper el bucle de `vinculaterritorio.cl`** — el ápice manda 308 a `www` y
   `www` 301 al ápice; `curl` se rinde a los 6 saltos.
3. **Renombrar `VT_AI_PROVIDER` a `AI_PROVIDER`** en Railway y Vercel. Y
   comprobar que **`AUTH_DEV_LOGIN` no esté en `true`** allí: con la capacidad de
   plataforma cableada, esa puerta encadena hasta reclamar la administración y
   crear organizaciones sin credencial. Reproducido.
4. **Firmar o no el `CR-VT-0001`** del modo soporte.
5. **Rotar las credenciales** compartidas por WhatsApp el 04-09.

---

## 6. Qué significa esto para el calendario

La evaluación independiente `VT-EVAL-V1.0` (21-08-2026), ya en este repositorio,
concluye que **85 días no son alcanzables «y no por margen»**: sólo la cadena de
pentest, remediación, UAT y dos puestas en producción ocupa 103 días calendario.
Con la IA escribiendo el **100 %** del código, cifra una región productiva en
**388 días con dos personas** y **238 con tres**.

Esta medición **no la contradice, pero sí mueve la línea**. La versión anterior
de este documento decía «ocho módulos en cero y 205 requisitos sin historia».
Hoy son **cinco módulos en cero**, ninguno de ellos en la cadena principal, y los
**cuatro Core crítico** —M01, M03, M04, M05— tienen recorrido de punta a punta,
más M02 y M10.

**Lo demostrable hoy** ya no es sólo VS-01: es la cadena completa de necesidad a
indicadores, con el equipo del proyecto, sus hitos, sus entregables, sus riesgos
y su historial, recorrida en navegador contra PostgreSQL real. Eso es un producto
coherente y enseñable a fin de mes.

**Lo que sigue sin existir** son cinco módulos P1 —convenios, prácticas,
formación, repositorio y financiamiento—, la etapa de verificación autoritativa
en CI, y el proveedor de IA real. Y **cuatro decisiones de producto** que ningún
agente puede tomar: están en
[`DECISIONES_PENDIENTES_2026-09-05.md`](DECISIONES_PENDIENTES_2026-09-05.md),
y tres de ellas tienen requisitos concretos parados detrás.

---

# Cierre de la sesión del 05-09-2026 — los 13 módulos

Lo anterior de este documento sigue vigente. Esto se añade al final porque
cambió el alcance: al empezar la sesión había módulos con cero código, y al
terminarla no queda ninguno.

Rama `fix/oauth-origen-callback`, **57 commits por delante de `origin/main`** y
ninguno empujado.

## Lo que se ejecuta y pasa

    npx turbo run test typecheck lint
    → Tasks: 6 successful, 6 total

| Paquete | Archivos | Tests |
|---|---|---|
| `@vt/api` | 43 | 541 |
| `@vt/web` | 15 | 111 |
| `@vt/ui` | 9 (1 saltado) | 138 (7 saltados) |
| **Total** | **67** | **790** |

Fuera de esa suite:

- **24 migraciones**, y aplican **desde cero** en una base nueva: 58 tablas,
  cero `ERROR`. (No son idempotentes: una segunda pasada falla desde `0001`
  porque `CREATE POLICY` no admite `IF NOT EXISTS`. Es así desde el principio,
  no es algo que introdujera esta sesión.)
- **11 suites SQL de ataque** en `db/tests/`, cada control probado por los dos
  lados —el que debe pasar y el que debe fallar—.
- `npx next build` construye **23 páginas**.

## Los 13 módulos y la regla que define a cada uno

| Módulo | Regla que lo define | Dónde se impone |
|---|---|---|
| M01 Identidad | `organizationId` nunca viene del cliente | ADR-026 + sesión |
| M02 Capacidades | El nombre de una persona no cruza a otra organización | Proyección en el servicio |
| M03 Necesidades | La necesidad es de quien la registra | RLS |
| M04 Matching | No hay invitación sin persona que ponga en lista corta | Columna generada + FK compuesta |
| M05 Proyectos | Un entregable no se apoya en un archivo ajeno | Comprobación de visibilidad |
| M06 Convenios | «Vencido» se calcula, no se guarda | CHECK que sólo admite 3 estados |
| M07 Prácticas | Una postulación la ven exactamente DOS partes | Política RLS de dos partes |
| M08 Formación | Agrupar una brecha es decisión de quien la registró | `clusterable` generada + FK compuesta |
| M09 Reuniones | Un acta no se corrige encima | Sin permiso de UPDATE |
| M10 Indicadores | Firmar un indicador es un acto con persona y hora | CHECK de equivalencia |
| M11 Conocimiento | **Publicar es un acto, no un efecto** | CHECK + cero disparadores + test de conducta |
| M12 IA | El gasto se registra y no se edita | Sin UPDATE ni DELETE |
| M13 Financiamiento | Una preevaluación no es una adjudicación | Vocabularios disjuntos |

## Lo que NO está, dicho en voz alta

Ninguna está a medias en el código fingiendo estar entera.

- **M11 RF-006, búsqueda semántica autorizada.** Hay búsqueda temática y léxica
  (RF-005). Resolverlo con un `ILIKE` y llamarlo semántico sería declarar
  cumplido lo que no lo está. La mitad difícil —«autorizada»— sí está resuelta
  de antemano: toda búsqueda corre bajo RLS.
- **M12 RF-003, configurar agentes por función.** Hay una sola función
  (`estructurar_necesidad`); la columna `purpose` ya separa el consumo por uso,
  pero no hay configuración por agente.
- **M12 RF-008, evaluación de agentes.** No existe.
- **M12 RF-009, fallback entre proveedores.** Una caída devuelve 503 y el
  trabajo manual sigue. Un fallback real necesita un segundo proveedor real;
  caer al mock en silencio sería peor que fallar.
- **Etapa 7, verificación autoritativa en CI.** No hay GitHub Actions sobre un
  checkout limpio. Todo lo de arriba se midió en esta máquina.
- **Verificación en navegador de las pantallas nuevas.** `AUTH_DEV_LOGIN` está
  en `false` por seguridad, así que no se pudo entrar por el navegador. Lo que
  sí se comprobó de otra forma: `next build` construye todas las páginas, y las
  clases de CSS module que usan los componentes existen —una que falte no rompe
  el build, sólo deja el estilo en `undefined`—.

## Los cinco defectos que encontró el sabotaje, no la lectura

Cada control se rompió a propósito para ver si algún test se daba cuenta. Cinco
veces no se dio cuenta, y esas cinco son lo que de verdad se aprendió:

1. **El test de RF-008 de M07 era vacuo**: el fixture ajeno estaba `publicada`,
   así que `status === 'borrador'` ya bloqueaba el botón y el gate `esMia` nunca
   llegaba a evaluarse.
2. **El CHECK de M11 no cierra el P0 por sí solo**: añadiendo el auto-publicado
   dentro de `cerrarProyecto`, el proceso automático inventa una razón de 48
   caracteres y el CHECK la acepta. Lo que cierra la puerta es el test de
   conducta más la ausencia de disparadores sobre `project`.
3. **El botón «Buscar» de M11 disparaba dos peticiones**, la primera sin filtro,
   y por eso su test no podía fallar: el segundo camino tapaba el sabotaje.
4. **La comprobación de `clusterable` en M08 era código muerto** para el caso
   probado, y en el caso que sí la alcanza —una brecha propia sin compartir—
   devolvía 404 sobre una fila que el usuario ve en su propia lista.
5. **`«521 passed»` no es verificación.** Un `afterAll` que borraba de golpe
   dejaba el archivo en rojo con todos sus tests en verde. Lo que hay que mirar
   es `Tasks: N successful, N total`.

## Lo que sólo puede hacer el dueño, y bloquea el despliegue

1. **Rotar las credenciales que viajaron por WhatsApp**: `AUTH0_CLIENT_SECRET`,
   `GEMINI_API_KEY` y la contraseña de base de datos. Hay que tratarlas como
   comprometidas.
2. **Comprobar que `AUTH_DEV_LOGIN` no está en `true`** en Railway ni en Vercel:
   es una escalada anónima reproducible. En local está en `false`.
3. **Registrar** `https://vinculaterritorio.vercel.app/api/v1/auth/callback` en
   Google Cloud Console.
4. **Romper el bucle de redirección** entre el ápice y el `www` de
   `vinculaterritorio.cl`.
5. **Renombrar `VT_AI_PROVIDER` a `AI_PROVIDER`** en el despliegue. La vieja no
   la lee nadie; el registro avisa por consola si sigue puesta.
6. **Firmar o rechazar `CR-VT-0001`.**
7. Las cinco decisiones de `DECISIONES_PENDIENTES_2026-09-05.md`.

---

# Segunda parte del 05-09-2026 — la etapa 7 existe, y lo que encontró

Lo anterior sigue vigente salvo una cifra, corregida abajo. Esto se añade porque
cambió lo que se puede *comprobar*, que no es lo mismo que lo que se ha escrito.

## 1. Se levantó el bloqueo que impedía mirar

Las pantallas de M06, M07, M08, M11 y M13 se escribieron sin abrirlas nunca:
entrar exige sesión y la única puerta era `AUTH_DEV_LOGIN`, que es una escalada
anónima reproducible. La salida no fue relajar la puerta.

`apps/api/src/tools/acunar-sesion.ts` acuña la sesión **por fuera** de la
aplicación, desde una herramienta de línea de comandos que no tiene ruta HTTP.
Escribe por `SessionService.registerFixture` —no por un `INSERT` a mano, que
duplicaría el hash del sid y ese duplicado ya dejó ocho suites en rojo una vez—,
resuelve la membresía **activa** de esa persona en esa organización, y se niega
a dar un contexto que la aplicación negaría.

Tiene tres pruebas escritas antes que el código, y el sabotaje encontró que una
era vacua: con la guarda de producción borrada seguía verde, porque
`registerFixture` también se niega en producción y su mensaje también dice
«producción». Medía la guarda de otro. Ahora mide lo que la guarda existe para
conseguir: en producción, **cero consultas a la base**.

## 2. La etapa 7, que llevaba desde el diseño sin existir

`scripts/verificacion-autoritativa.sh` construye la base desde cero, corre las
diez suites SQL, la suite de la aplicación, los tipos, el lint y el build. El
YAML de GitHub Actions **lo invoca** en vez de repetir sus pasos, que es lo que
permite probarlo antes de subirlo:

    docker run -d --name vt_ci_pg -e POSTGRES_PASSWORD=vt_password_dev -p 55433:5432 postgres:18-alpine
    PSQL_BIN="docker exec -i vt_ci_pg psql" PGPORT_APP=55433 bash scripts/verificacion-autoritativa.sh

**Corrección a la sección anterior de este documento.** Donde decía «58 tablas»
hay **57 tablas y 2 vistas**. 57 sale de `pg_tables`; 59 de
`information_schema.tables`, que suma las vistas. 58 no es ninguno de los dos.

Lo que encontró la primera corrida contra un PostgreSQL recién nacido:

| Qué | Consecuencia |
|---|---|
| Los tenants de prueba chocan por clave única con los datos de desarrollo | No pueden compartir base; el README daba por hecho que sí |
| Sembrarlos como `vt_migrator` es rechazado por `FORCE ROW LEVEL SECURITY` | **El modo documentado para la suite cross-tenant no funciona**, y la regla 5 del README la declara condición de merge |
| Las nueve suites de módulo usan los datos de desarrollo, no los tenants | Son dos bases distintas, no una |
| Con base compartida el resultado depende del orden | m12 daba 6/6 recién clonada y 5/6 como quinta de la fila |

Y la de método, que es la que más importa: **sólo `cross-tenant.sql` imprime
veredicto.** Las otras nueve rotulan bloques y llevan `ON_ERROR_STOP off` porque
atacan la base esperando rechazos, así que `psql` termina en 0 pase lo que pase.
En CI habrían estado siempre en verde sin comprobar nada.
`scripts/juzgar-suite-sql.mjs` lee la convención que ya existía y devuelve un
código de salida de verdad.

Su primera versión ubicaba los errores por el orden del texto sobre `2>&1`, que
es una carrera entre stdout —en bloques cuando es tubería— y stderr —sin
buffer—. Cinco corridas de la misma suite contra bases idénticas dieron 7/7,
5/7, 6/7, 7/7, 7/7, y reportó dos defectos en M06 que no existen. Ahora ubica por
el número de línea que psql pone delante: seis corridas, 7/7 las seis.

## 3. Lo que la puerta mide hoy, con el clúster vacío

    23 migraciones · 57 tablas y 2 vistas · 10 suites SQL en verde
    fronteras ADR-001 ok · contraste AA ok · build del front ok
    51 pruebas de navegador en verde
    tests del API: 5 en rojo y 35 saltados

**Los cinco en rojo son el hallazgo que justifica la etapa entera.** La suite del
API pasa completa —544 tests— sobre la base acumulada de esta máquina, y sobre
una construida desde las migraciones y el seed falla cinco y salta treinta y
cinco. Reproducido en dos corridas con la base reconstruida entre medias:

- `spec-acceptance` S-006 · VT-M12-RF-004/005 — «la llamada buena tiene que dejar
  fila: expected undefined to be defined»
- `practicas-http` · M07 RF-006 «VER y DECIDIR son cosas distintas»
- `practicas-http` · M07 RF-005 «no se postula fuera de plazo»
- `capacidades-http` · M02 RF-005 «validar sella quién y cuándo»
- `proyectos-esquema` · M05 «un proyecto de otra organización no se ve»

## 4. La matriz de aceptación de VS-01 era teatro, y ya no

`vs01-aceptacion.spec.ts` era el **único** archivo que `testMatch` dejaba correr:
la puerta T-QA de interfaz entera. Su `loginAs` esperaba un botón «Ingresar con
Google» —el de la pantalla dice «Entrar», y además es un enlace—, así que los
tres tests fallaban en la primera aserción; y de haber pasado, la línea siguiente
era `test.skip(true, …)`.

Reescrita sobre sesiones reales, recorre lo que promete
`MATRIZ_ACEPTACION_VS01.md`. Incluye a **la misma María en sus dos contextos**,
porque sin el segundo un fallo de aislamiento y un «esta organización no tiene
datos» se ven igual. Saboteada por la entrada: se pone en rojo.

## 5. El barrido de los cuatro módulos: 17 defectos confirmados

Cuatro agentes, cada uno en una organización distinta para que RLS los aislara,
recorrieron M06, M08, M12 y M13 en navegador contra PostgreSQL real. Cada defecto
lo intentó refutar después alguien que no lo había encontrado: **17 confirmados,
1 dudoso, 1 refutado**. Dejaron cuatro specs, ya dentro de `testMatch`.

**Bloqueante**

- **M13 no puede arrancar.** El catálogo de convocatorias no se puede crear por
  ninguna vía del producto: `vt_app_runtime` sólo tiene `GRANT SELECT` sobre
  `funding_source`, y los únicos `INSERT` del repositorio están dentro de un
  archivo de test. Sin catálogo, nada del módulo es alcanzable.

**Mayores**

- M06 · reactivar un convenio terminado responde **500**: `activarConvenio` es la
  única de las tres transiciones que no mira el estado actual y deja reventar el
  CHECK. Su gemela `terminarConvenio` ya responde 409 en el caso espejo.
- M06 · el estado efectivo se calcula con el día **UTC** mientras el servidor y
  el usuario están en Chile: entre las 20:00 y la medianoche, todos los días, un
  convenio que vale hasta hoy se muestra «Vencido».
- M08 · un resultado ya registrado **se sobrescribe en silencio**, la nota se
  pierde y no queda evento de auditoría.
- M08 · una organización publica al ecosistema una brecha que **señala a otra**,
  y la señalada no tiene ninguna ruta para retirarla.
- M08 · la pantalla ordena «marcarla como del ecosistema» y **no existe** ninguna
  forma de hacerlo: ni endpoint ni botón.
- M08 · el grupo de brechas es de sólo escritura: no se puede ver qué contiene ni
  sacar nada de él.
- M12 · la IA se dispara con `need.view`, que satisface **cualquier membresía
  activa**, aunque la pantalla sólo se la ofrezca al gestor institucional.
- M12 · el kill switch sólo entiende la palabra exacta `true`: con `1`, `TRUE` o
  `yes` la IA sigue encendida y nadie avisa.
- M13 · la pantalla de financiamiento es de **sólo lectura**: ninguna acción del
  módulo tiene interfaz.
- M13 · marcar un ítem de checklist inexistente responde **500** en vez de 404.
- M13 · RF-013 es de sólo escritura: se pueden sumar partes a una postulación y
  nada las puede leer.

**Menores** — cabecera de demo alcanzable en la ruta de producción de IA; un
fallo del proveedor que no queda registrado; `completedOn` inválido con 500 en
vez de 400; la brecha nunca deja fijar a cuántas personas afecta y muestra «1
personas»; el historial pinta los eventos en crudo («FundingPrescreenRecorded»);
fechas desplazadas un día al oeste de la zona del API.

## 6. El patrón, que vale más que la lista

Requisito tras requisito, en los cuatro módulos, la forma es la misma: **el API y
la base están hechos y la pantalla no llega.** M06 RF-002 y RF-005 existen sólo
en el API —desde `/agreements` no se puede añadir una parte ni enlazar un
proyecto—; M06 RF-004 sólo en el DDL; M08 RF-004 tiene búsqueda con
`to_tsvector` en español y la pantalla nunca manda el parámetro; M08 RF-005 no
existe en el front; M12 RF-005 guarda el gasto y `listarInteracciones` no lo
llama nadie —hoy el consumo sólo se ve con `psql`—; en M13, once de trece RF
tienen API y ninguno tiene interfaz.

Eso cambia lo que significa «terminar»: **lo que falta no es back-end, es
producto.** Un requisito que sólo se puede ejercer con `curl` no está entregado.

De los tres RF ausentes de M12, **RF-003 (configurar agentes por función) es el
único sin dependencia externa**, y hay un plan de seis pasos medido para
cerrarlo. RF-008 necesita un conjunto dorado que sólo puede venir del cliente
—un fixture generado por nosotros no es oráculo—, y RF-009 necesita un segundo
proveedor real.

## 7. Lo que sigue bloqueado en el dueño

Sin cambios respecto a la lista anterior: rotar las credenciales que viajaron por
WhatsApp, comprobar `AUTH_DEV_LOGIN` en Railway y Vercel, registrar el callback
en Google Cloud Console, romper el bucle del dominio, renombrar
`VT_AI_PROVIDER`, firmar o rechazar `CR-VT-0001` y las cinco decisiones de
producto. Y una nueva: **empujar la rama**, que sigue sin subir.

---

# Tercera parte del 05-09-2026 — los módulos cerrados, y la causa raíz de todo

## 1. La suite estaba verde porque el entorno incumplía ADR-043

Es la causa raíz de los cinco tests que caían sobre base limpia y de los tres
archivos que caían sólo en su `afterAll` con todos sus tests en verde.

`docker-compose.yml` arrancaba PostgreSQL con `POSTGRES_USER: vt_migrator`, y la
imagen oficial hace **superusuario** a ese usuario. Medido: en `vt_dev`,
`vt_migrator` tenía `rolsuper = t` y `rolbypassrls = t`. ADR-043 dice lo
contrario dos veces —«ninguno es superusuario» y «FORCE ROW LEVEL SECURITY para
que la política se aplique incluso a su propietario»—. Poner FORCE y dejar
superusuario al dueño es no poner nada.

Toda la suite del API prepara y limpia sus fixtures con una conexión de migrador,
así que esas escrituras y lecturas evadían RLS sin que nadie lo hubiera decidido.
Los síntomas no señalaban a la causa: un `INSERT` daba «new row violates
row-level security policy», pero un `SELECT` sin tenant devuelve **cero filas y
no un error**, así que se veía como `Cannot read properties of undefined`.

- `roles-adr043.test.ts` comprueba el ADR contra el motor, rojo contra la base
  que incumplía y verde contra la que cumple.
- `pruebas/migrador-con-tenant.ts`: cada consulta de fixture corre en su
  transacción con el tenant fijado. Ocho archivos convertidos, cada uno
  saboteado cambiándole el tenant.
- El arranque local cumple el ADR. No bastaba con quitar el privilegio:
  PostgreSQL 18 rechaza degradar al superusuario de arranque —«The bootstrap
  superuser must have the SUPERUSER attribute»—, así que el superusuario vuelve a
  ser `postgres` y `vt_migrator` se crea como rol normal que adopta la identidad
  durante las migraciones para seguir siendo dueño de las tablas.

**Para adoptarlo hace falta un comando**, porque el volumen ya existía:

    docker compose down -v && docker compose up -d postgres
    docker exec -i vt_postgres psql -U vt_migrator -d vt_dev -f - < vinculaterritorio-repo/db/seed-dev.sql

## 2. La puerta medía la base equivocada

Turborepo 2 filtra el entorno por defecto, así que `turbo run test` **no recibía
`DATABASE_URL`**. El `.env` de `apps/api` rellenaba el hueco y los tests corrían
contra la base del desarrollador mientras el guion decía haber medido la de la
etapa 7. Todo verde, midiendo otra cosa; y en CI, sin `.env`, habría fallado al
arrancar con «variables faltantes», que no señala a la causa.

Se declara `globalEnv` en `turbo.json` —en el hash del caché, porque contra qué
base corrió una suite es parte de lo que identifica su resultado— y la puerta
comprueba ahora que `audit_event` haya crecido **en esa base**. Saboteado
quitando la declaración: se pone roja.

## 3. Tres puntos de la auditoría, cerrados

| # | Qué era | Cómo se cerró |
|---|---|---|
| 4 | `auth_event` tenía **cero filas**: cada reinicio se llevaba quién entró y quién falló | Persiste, y nunca rechaza —un registro que tumba la operación que audita se acaba quitando— |
| 7 | El contrato OpenAPI «se quedó atrás» | Medido: declara 16, se sirven 107 que no declara, y **una que promete y ya no existe** (`/auth/login/google`). Trinquete: sólo puede bajar |
| 8 | El pool de `@vt/auth` no hacía `SET ROLE`, y siete controladores lo usan | Lo hace. El test mide el rol **efectivo**, no que exista una línea |

## 4. Los cuatro módulos

**M13 — el bloqueante.** El catálogo de financiamiento no se podía crear por
ninguna vía del producto. Lo mantiene `gestor_regional`, porque ANX-08 asigna
RF-001 a «Product / Fomento Lead» y las tres tablas no tienen `organization_id`:
son catálogo común. Migración 0023 con `INSERT` y `UPDATE` pero **nunca
`DELETE`** —de una convocatoria cuelgan postulaciones—, seis rutas, filtro de rol
probado por los dos lados, pantalla `/funding`, el 500 del ítem inexistente
convertido en 404, el `GET` de partes que faltaba, y las acciones de registrar
entrega y resultado que el API tenía y nadie podía usar.

**M12.** El kill switch entendía sólo la palabra exacta `true`: con `1`, `TRUE` o
`yes` la IA seguía encendida. La IA se disparaba con `need.view`, que satisface
cualquier membresía activa. Y **VT-M12-RF-003 existe**: catálogo `ai_agent` con
los once códigos de ANX-09 y kill switch **por agente**, que ADR-006 §5 exige y
no había. Más la lectura del consumo, que estaba escrita y sin un solo llamador.

**M08.** Un resultado registrado se sobrescribía en silencio; ahora lo impide un
disparador `BEFORE UPDATE`, que es donde no se puede olvidar. Y el control que
faltaba: al ecosistema no sale una brecha que **señala a otra organización**.
Más compartir, ver y deshacer un grupo, la búsqueda que manda `q` de verdad, y
auditoría en las diez operaciones y no en una.

**M06.** Reactivar un convenio terminado daba 500. El huso horario estaba mal en
**tres** sitios, no en dos: el tercero fechaba el cierre *mañana* si se terminaba
después de las 20:00. Más las partes, los proyectos amparados y los documentos.

## 5. Lo que la puerta mide hoy

    26 migraciones · 58 tablas y 2 vistas · 10 suites SQL en verde
    50 archivos y 652 tests del API · 144 del front · 138 de UI
    fronteras ADR-001 · contraste AA · lint · build del front
    221 eventos de rastro en ESA base
    ════ Todo pasa ════

Y **66 pruebas de navegador** en verde, con las cinco pantallas nuevas cubiertas
y la matriz de aceptación de VS-01 ejecutándose por primera vez.

Los dos números que la puerta fija a propósito subieron y se puso roja hasta que
alguien los escribió, que es para lo que sirven: 57 → 58 tablas (`ai_agent`) y
94 → 107 rutas fuera del contrato.

## 6. Lo que queda, y de quién es

**Decisiones de producto, no de código:**

- `services/roles.ts` · `canStructureNeed` sólo deja estructurar con IA al
  gestor institucional, y el API ya se lo permite también al representante
  empresarial —dueño de la necesidad—. En el corpus, Agrícola Las Vegas **no
  tiene ningún gestor institucional**, así que hoy nadie de esa empresa puede
  usar la IA sobre su propia necesidad. Con la premisa contraria la función se
  queda sin usuarios posibles.
- Las **107 rutas fuera del contrato**: cada una es o una ampliación legítima que
  necesita su CR-VT, o una ruta que no debería existir. Y `/auth/login/google`,
  que el contrato promete y el código no sirve.
- `CR-VT-0001` (act-as), y las cinco de `DECISIONES_PENDIENTES_2026-09-05.md`.

**Requisitos que necesitan algo de fuera:**

- M12 RF-008 (evaluación de agentes) necesita un **conjunto dorado del cliente**;
  un fixture generado por nosotros no es oráculo.
- M12 RF-009 (fallback) necesita un **segundo proveedor real**.

**Pantalla que falta, con el API completo y probado detrás:** M13 RF-005
(pre-evaluación), RF-009 (checklist de documentos) y RF-013 (partes).

**Y lo que sólo puede hacer el dueño**, sin cambios: rotar las credenciales que
viajaron por WhatsApp, comprobar `AUTH_DEV_LOGIN` en Railway y Vercel, registrar
el callback en Google Cloud Console, romper el bucle del dominio, renombrar
`VT_AI_PROVIDER` y **empujar la rama**, que va 68 commits por delante.

---

# 06-09-2026 — la cadena de la demo, barrida

Los cuatro módulos nuevos se barrieron el 05-09. Estos seis llevan más tiempo
escritos y por eso mismo nadie los había abierto en un navegador con intención de
romperlos: **M02, M03, M04, M05, M09 y M10**, que juntos son la cadena que
sostiene la demo. **28 defectos**, 26 confirmados por un escéptico que no los
encontró y 2 «reales, pero el arreglo aguanta». 45 arreglos.

## El que más importa era del propio juez

`scripts/juzgar-suite-sql.mjs` sólo evaluaba los bloques cuyo **rótulo** contiene
«DEBE FALLAR» o «DEBE PASAR». Medido: de 114 bloques en las diez suites, juzgaba
70 y **44 eran ciegos**. Los ciegos imprimían números que nadie comparaba, y un
número impreso no es una aserción.

Lo destapó M09 saboteando la política de aislamiento de `meeting` con
`USING(true)`: el bloque «(16) RLS: desde Agrícola no se ve nada de esto» sacaba
una reunión, dos participantes y **dos actas ajenas con su texto íntegro**, y el
juez decía «8 de 8 bloques», exit 0.

Había dos convenciones y se leía una. Ahora lee las dos, y lo que sigue sin poder
juzgar lo **cuenta** en vez de callarlo. `rf004` pasa de 1 bloque juzgado a 9;
`m10`, de 2 a 10.

Y con m10 juzgada de verdad salió que **su suite era vacua de cabo a rabo**: sus
`INSERT ... SELECT ... FROM indicator_definition WHERE code = 'M-01'` daban
`INSERT 0 0` porque la puerta nunca aplicaba `db/seeds/indicadores-propuestos.sql`.
La suite que guarda «firmar un indicador es un acto con persona y hora» no medía
nada. Ya se aplica.

## Lo que salió por tramo

| Tramo | Defectos | El peor |
|---|---:|---|
| **M10** indicadores | 8 | El control de solape de ventanas comparaba fechas **como texto**: el tablero sumaba lo que se pisa y se negaba a sumar lo disjunto. Y una definición firmada se podía editar por detrás |
| **M05** proyectos | 8 | La limpieza de `proyectos-http` borraba **cero filas** bajo FORCE RLS: «22 passed» dejando 18 proyectos dentro. Y se cerraba un proyecto por la puerta de atrás, con `closedAt` en null |
| **M09** reuniones | 6 | RF-007 «controlar visibilidad» **no lo imponía nadie**: el acta de una reunión reservada la leía cualquiera de la organización |
| **M03** necesidades | 5 | Un id que no es UUID respondía **500 en las siete rutas**, donde el contrato promete 404 y B3 §33 exige que malformado y ajeno sean indistinguibles |
| **M02** capacidades | 1 | Menor: la taxonomía no tiene camino en el producto |
| **M04** matching | 0 | Sano. Seis mejoras de cobertura y nada roto |

Un patrón que se repite en tres tramos: **las fechas de calendario viajaban como
instante** y se corrían un día según el huso de quien mira. Es el mismo error que
M06 tenía en tres sitios el día anterior.

## La puerta, endurecida de paso

`DROP DATABASE` y `CREATE DATABASE ... TEMPLATE` fallan si alguien sigue
conectado, y con procesos colgados la puerta se ponía roja una de cada cuatro
veces por un motivo ajeno al producto. Ahora echa a quien quede colgado antes.
Probado sujetando dos conexiones a propósito.

## Estado

    27 migraciones · 58 tablas y 2 vistas · 10 suites SQL en verde
    tests, tipos y lint · 247 eventos de rastro · build del front
    78 pruebas de navegador
    ════ Todo pasa ════

Rama `fix/oauth-origen-callback`, **72 commits por delante de `origin/main` y sin
empujar**. Mientras no se empuje, GitHub Actions no ha corrido ni una vez: la
etapa 7 está probada en local y sin estrenar.


# 06-09-2026, segunda parte — el desafío ya sale de borrador

Seis requisitos P1 de M03 llevaban desde el principio en la lista de «abierto en
el código» con el mismo motivo: **un desafío nacía en `draft` y no salía nunca**.
El único UPDATE de todo el API era el de título, objetivo y alcance. No estaban a
medias: eran inalcanzables. RF-004 (revisión de admisibilidad), RF-005
(antecedentes), RF-006 (clasificar), RF-007 (priorizar), RF-009 (enviar a
matching) y RF-010 (cerrar con motivo e historial) están ahora de punta a punta:
motor, API y pantalla.

El síntoma visible era código muerto que nadie ejecutaba: en la ficha,
`locked = row.status !== 'draft'` no se activaba jamás y el texto «Este desafío
ya no está en borrador» no se pintó nunca.

## Lo que se impone en el motor, y no en un servicio

- **El grafo de estados es un disparador**, no un CHECK: un CHECK sólo ve la fila
  nueva, y el estado ANTERIOR sólo lo ve un disparador. Ocho aristas legítimas y
  ninguna más.
- **La revisión no la hace quien creó el desafío**, y la regla va por
  **identidad**. Una regla de rol se esquivaría cambiando de contexto: medido en
  `membership`, la identidad `…031` tiene dos membresías activas con roles
  distintos en la misma organización.
- **Prioridad y admisibilidad son ortogonales**, impuesto como prohibición: el
  motor rechaza la sentencia que mueve estado y prioridad a la vez. No se puede
  probar la ausencia de un CHECK; sí se puede probar esta prohibición.
- **Publicar y levantar la visibilidad van juntas**, o no van. Eso convierte
  «enviar a matching» en un acto con efecto observable.
- **Y el matching no empieza solo** (migración 0037): un `match_candidate` sólo
  cuelga de un desafío cuyo `matchable` es cierto —columna generada, índice
  único, clave foránea compuesta, la técnica ya probada en 0014 y 0021—. Sin
  esto, el envío seguía siendo una etiqueta: bastaba insertar candidatos contra
  un borrador.

Ese último cambio obligó a poner al día tres fixtures que montaban el desafío en
`draft` y le colgaban candidatos —uno de vitest, uno de la suite SQL de M04 y uno
de la prueba de navegador—. **No eran atajos inocentes: eran el estado que el
motor declara imposible**, y la suite SQL lo dijo en rojo antes que nadie.

## El preflight de 0036, que salió de aplicarla de verdad

Sobre una base vacía 0036 pasa. Sobre `vt_dev` murió con «check constraint
`challenge_admisible_lleva_revision` is violated by some row», sin decir cuál.
Había un desafío publicado anterior a la migración: no podía tener constancia de
su revisión porque la columna no existía.

El preflight evidente —un `SELECT` que liste las filas— **no dispara nunca**, y
ésa es la lección que quedó escrita dentro de la migración: la aplica
`vt_migrator` y `challenge` lleva FORCE ROW LEVEL SECURITY, así que un SELECT
desde dentro devuelve **cero filas aunque la tabla esté llena**. La validación de
un CHECK, en cambio, la hace el motor sobre la tabla entera y RLS no la filtra.
Así que el preflight pregunta con una restricción que se pone y se quita en el
acto, y cuando encuentra algo dice qué mirar, con qué rol y qué decidir.

No se reconcilia solo a propósito: inventar un revisor sería inventar el dato que
RF-004 existe para exigir.

## Lo que apareció al integrarlo, y no estaba en ningún informe

- **`ai_agent` era de `postgres`** en la base compartida, con cero permisos para
  `vt_migrator`: alguien aplicó la migración 0024 con el usuario equivocado. Seis
  pruebas en rojo con «permission denied for table ai_agent», ninguna relacionada
  con M03.
- **Dos pruebas medían «la base está impoluta»** y no la propiedad que dicen
  medir. La matriz de aceptación exigía que Carla viera cero necesidades y había
  24 «M12-AUD …»; y el aislamiento del gasto de IA exigía cero filas donde había
  una previa. *(Corrección del mismo día: arriba se dijo que esas 24 las había
  dejado «un script de auditoría de otra sesión». Falso. Las deja
  `apps/web/e2e/m12-ia.spec.ts`, tres por corrida, y su propia cabecera lo daba
  por bueno —«se quedan en la base»—. Se vio comparando las horas de creación
  con las de mis dos corridas de navegador. Ese spec ya recoge lo suyo, así que
  la suite del API deja de depender de quién corrió antes.)* La primera se queda como está
  —sobre una base recién creada es cierta— pero ahora su mensaje distingue las
  dos causas; la segunda pasa a comparar contra la foto tomada ANTES, que es la
  propiedad real: que lo de ese archivo no se filtre.
- **P-05 cambiaba un 404 en 403.** Al poner un corte por rol delante de la
  revisión, la comprobación «lo ajeno responde igual que lo inexistente» empezó a
  medir el corte de rol en vez del aislamiento, porque la usaba con un
  representante empresarial. Ahora la mide una gestora de OTRA organización
  —cuyo rol sí revisa— y hay una prueba aparte para el 403: que sea el mismo para
  un desafío real y para uno inventado, o el mensaje «tu rol no puede» sería un
  buscador de identificadores ajenos.

## P-05, decidido, y el límite que destapa

Revisar la admisibilidad ya no es «crear»: tiene política propia. La hacen
`gestor_institucional` y `gestor_regional`; `representante_empresarial` no,
porque sería admitir su propio desafío.

Y hay que decir la verdad medida sobre la Secretaría Técnica, que en el documento
es quien revisa: **hoy no puede llegar**. `challenge` tiene una sola política de
RLS, `organization_id = vt_current_org()`, así que no ve los desafíos de otra
organización ni para leerlos. De ahí sale la decisión **4-bis** del documento de
decisiones pendientes: como la regla de no autorrevisión va por identidad, una
organización con **un solo gestor** deja el desafío parado en «enviado a
revisión» para siempre. En el corpus sembrado le pasa a la UnACh, cuya única
persona es María.

No es un defecto: es la regla de cuatro ojos funcionando sin que haya un segundo
par. La prueba de navegador se trae su propia gestora para demostrarlo por los
dos lados.

## Los recorridos de administración, revividos

`modulo-a-gd1a.spec.ts` llevaba tiempo en la lista de specs que no corren. Vuelve
con 11 pruebas, y trajo dos defectos de producto:

1. **`apps/web/src/app/page.tsx` tapaba la home real.** Las dos pintan
   `<h1>Mi trabajo</h1>`, y por eso `pantallas.spec.ts` pasaba sin ver nada. La
   heredada no tiene el botón «Reclamar administración de la plataforma» —el
   único camino para que exista un administrador de plataforma— ni el corte por
   rol, y sí tiene un botón «Continuar borrador» sin manejador. Borrada. Medido
   después: la home real pasa axe a cero, en escritorio y en móvil.
2. **`SessionGuard` desmontaba a sus hijos en cada refresco.** Cualquier mutación
   que pasa por el contexto de sesión pone `loading` a true; tapar entonces
   desmonta la pantalla, vuelve montada de cero y el `setError` del `catch` se
   pierde por el camino. Efecto: «Actuar aquí» respondía 403 con su mensaje y
   quien lo pulsaba **no veía absolutamente nada**. Ahora sólo tapa la primera
   carga, y el trinquete que documentaba el silencio se cambió por la aserción
   del texto.

## El modal, que tenía siete pruebas y ninguna corría

`packages/ui` reportaba «8 passed | 1 skipped» y «7 skipped» en cada corrida. Los
siete eran el archivo entero del Dialog, apagados sin motivo escrito. El motivo,
medido al encenderlos: jsdom no implementa `showModal` ni `close`.

Un polyfill los habría puesto verdes midiendo un modal de mentira —el foco que
entra, el fondo inerte, el `::backdrop` y el foco que vuelve al cerrar son justo
lo que jsdom no puede emular—. Se miden ahora en un navegador, con once pruebas.
Y encontraron un defecto real: el diálogo declaraba
`aria-describedby="grant-membership-description"` y **ningún elemento llevaba ese
id**. axe pasó ese mismo diálogo con cero infracciones; lo cazó resolver el id
contra el documento.

## La ficha de M03, abierta en un navegador

M03 llegó con el motor probado, el API probado y 20 pruebas de componente. Ninguna
de las tres abre la página, y ésa es la combinación que ya engañó a este proyecto
una vez: la pantalla de capacidades estuvo rota —500— con `tsc` en verde y sus
siete pruebas de componente en verde.

`e2e/m03-ciclo.spec.ts` recorre el ciclo pulsando los botones y contrasta cada
paso contra la base, no contra el API que acaba de responder. Seis pruebas.

## Los números, medidos

    31 migraciones · 59 tablas y 2 vistas · 10 suites SQL de ataque en verde
    apps/api  56 archivos · 843 pruebas   (+4: P-05 por los dos lados y RF-009 fuerte)
    apps/web  29 archivos · 296 pruebas
    @vt/ui     8 archivos · 138 pruebas   (ya sin ninguna saltada)
    146 pruebas de navegador · accesibilidad WCAG 2.2 AA a cero, escritorio y móvil
    contrato OpenAPI: 117 rutas sin declarar (eran 110; +7 de M03)

Y 25 saboteos ejecutados sobre este trabajo —22 de los frentes, 3 al integrar—,
cada uno con su prueba en rojo y restaurado después.


# 06-09-2026, tercera parte — el lint miraba una cuarta parte del código

Salió de un tropiezo pequeño: al integrar M03, la puerta se puso roja por un
error de lint en un nombre de parámetro **dentro de un tipo de función**, que no
se ejecuta nunca. Tirando de ahí apareció que el lint de este repositorio miraba
`apps/web/src` y nada más.

## Lo que no se miraba

- **`apps/web/e2e` entero.** Más de tres mil líneas de las que sale toda la
  evidencia de navegador. 22 errores esperando.
- **`apps/api` entero.** El paquete más grande —los guardas de política, el ciclo
  de sesión, los servicios de los trece módulos— **no tenía guion de `lint`**.
  El único `:lint` que aparecía en la salida de la puerta era el del front.

## Por qué nadie lo había encendido

Pasar la configuración del front sobre `apps/api/src` da **105 problemas**, y 93
son `no-unused-vars`. Casi todos falsos, y por la misma razón que ya había
obligado a apagar `no-undef` en TypeScript: la regla es de ESLint sobre
JavaScript y no entiende dos cosas que este código usa en todas partes —el
nombre de un parámetro dentro de un TIPO, y las propiedades de constructor de
NestJS, que la inyección usa vía `this.deps`—.

Con `@typescript-eslint/no-unused-vars`, que sí las entiende, los 105 pasan a
**17**. Es decir: 88 de los 105 eran ruido de la herramienta, y ese ruido es
exactamente lo que hace que nadie encienda un control.

## El defecto que apareció al encenderlo

`no-control-regex` señaló dos expresiones regulares. No era estilo: los archivos
contenían un **byte 0x08 de verdad** —un retroceso— donde tenía que ir `\b` de
límite de palabra. Alguien escribió `\b` dentro de una cadena que lo interpretó.

El grave está en `platform-admin.test.ts`, y es la comprobación de B3 §32 de que
un mensaje de error no filtre SQL ni nombres de tabla o restricción:

    expect(cuerpo.error.message).not.toMatch(
      /<BS>(violates|constraint|vt_session|relation|select|insert|update)<BS>/i,
    );

Con retrocesos en el patrón, el mensaje tendría que contener un carácter de
retroceso para coincidir. **Ese `not.toMatch` no podía fallar nunca.** Llevaba
verde desde que se escribió, sin medir nada.

Restaurados los `\b`, la aserción pasa —el producto no filtraba— y el sabotaje
la pone en rojo: añadir «(violates vt_session_pkey)» al mensaje del 403 la tumba.
El otro caso, en `agreement.service.test.ts`, hacía que un `fakeTx` no
reconociera su propia consulta.

Es el mismo tipo de error que el intérprete me avisó a mí tres veces hoy
(«SyntaxWarning: invalid escape sequence»), y aquí había llegado al repositorio.

## Y una tercera cosa: los specs no habrían corrido en CI

`e2e/oraculo.ts` pregunta a PostgreSQL con `docker exec vt_postgres`. En CI el
motor es un `services:` del job: **no hay ningún contenedor con ese nombre**, así
que los specs que lo usan habrían fallado la primera vez que se empujara la
rama. Y había **tres copias** de ese ayudante —`oraculo.ts`, `m06-convenios` y
`m12-ia`—, las tres con el nombre escrito a mano.

Ahora hay una sola, configurable con `VT_PSQL` (misma convención que `PSQL_BIN`
en el guion de la puerta), y el YAML se la pasa.

## El otro defecto de datos

`m12-ia.spec.ts` creaba tres necesidades en la Universidad del Biobío por corrida
y su cabecera lo daba por bueno: «los datos que crea… se quedan en la base». Pero
la matriz de aceptación del API exige que Carla **no vea ninguna necesidad** ahí,
así que la suite del API salía roja según quién hubiera corrido antes, con un
mensaje que parecía una fuga de RLS. Ya recoge lo suyo.

*(Corrección de lo escrito más arriba el mismo día: la primera explicación de
esas necesidades —«las dejó un script de auditoría de otra sesión»— era falsa. Se
vio comparando la hora de creación de las filas con la de mis propias corridas.)*

## Cómo queda

    apps/web  eslint src e2e  ·  0 errores, 5 avisos (el tope, y son deliberados)
    apps/api  eslint src      ·  0 errores, 2 avisos   ← guion nuevo
    turbo run lint            ·  2 tareas, y la puerta falla si cualquiera cae

Comprobado por el otro lado: una variable sobrante en `apps/api/src/main.ts`
hace que `turbo run lint` termine con `Failed: @vt/api#lint`.

Y las dependencias de eslint del API quedan **declaradas**, no heredadas por
hoisting: funcionaban porque el almacén de pnpm las deja al alcance, que es
exactamente lo que revienta en el primer `pnpm install --frozen-lockfile` de una
máquina limpia —el mismo tipo de trampa que el `docker exec` del oráculo—.
Comprobado corriendo `--frozen-lockfile` después de actualizar el candado.

**Lo que sigue sin linterse, medido y sin arreglar:** `packages/auth` (5
archivos), `packages/contracts` (3) y `packages/ui` (20). Los dos primeros están
limpios hoy con la configuración del API —5 de 5 y 3 de 3 archivos mirados, cero
problemas—, así que darles guion es un trinquete gratis. `packages/ui` es otra
cosa: es `.tsx` y la configuración del API sólo mira `.ts`, así que de sus 20
archivos sólo se han mirado 3. Ponerlos a los tres bajo lint pide una
configuración compartida en la raíz del monorepo, y eso es una reordenación con
su propio riesgo de instalación; no se hace de paso.

---

# 06-09-2026, cuarta parte — los tres paquetes que faltaban, y el byte que volvía invisible un archivo

La tercera parte terminaba diciendo qué quedaba: `packages/auth`, `packages/contracts`
y `packages/ui` sin lint, y que ponerlos pedía una configuración compartida en la
raíz. Eso es lo que se hizo aquí, y de paso apareció otra cosa.

## El lint, cerrado

`eslint.config.base.js` en la raíz tiene las reglas y el porqué de cada una; los
cinco paquetes la heredan y sólo añaden lo suyo —los globales de Node, o el JSX y
los globales del navegador en `@vt/ui`—. `apps/api/eslint.config.js` pierde 90
líneas: eran la copia.

Cuántos archivos mira de verdad cada uno, contados con `eslint --format json`
contra los que hay en disco, que es la única forma de saber que un verde no es un
verde en vacío:

    apps/api            140 de 142   (los 2 de `src/demo/`, ignorados a propósito)
    apps/web            109 de 109
    packages/auth         5 de 5
    packages/contracts    3 de 3
    packages/ui          20 de 20    ← eran 3 de 20 con la configuración del API

`turbo run lint`: **5 tareas, 0 errores**, 7 avisos bajo trinquete
(`--max-warnings 2` en el API, `5` en el front, `0` en los tres paquetes nuevos).

**Probado por el otro lado, uno a uno.** Una variable sin usar metida en
`apps/api/src/app.module.ts`, `packages/auth/src/db.ts`,
`packages/contracts/src/request-context.ts` y
`packages/ui/src/components/select/select.tsx` pone su lint en rojo con salida 1,
y la salida **nombra la variable plantada**: el rojo es del sabotaje y no de otra
cosa. El de `@vt/ui` es el que importaba, porque es `.tsx`: era exactamente el
caso en que una configuración sólo-`.ts` canta cero problemas sin haber mirado
17 de 20 archivos.

## Lo que apareció al mirar `@vt/ui` por primera vez

`Input` guardaba un estado `isClearing`: se ponía a `true` y a `false` 100 ms
después, **nadie lo leía**, y no hay clase `clearing` en el CSS. Dos renders de
más por cada limpieza y un temporizador capaz de dispararse sobre un componente
ya desmontado. `Textarea` importaba `useState` sin usarlo. Fuera los dos; el
`onClear` que sí importa lo cubren dos pruebas —clic y teclado—. `@vt/ui` queda
en **Test Files 8 passed (8), 138 pruebas**.

## El byte que volvía «binario» un archivo de TypeScript

`apps/web/src/services/ai.ts` agrupa el consumo de IA y usa un centinela para que
las filas sin agente no se mezclen con un agente que se llamara literalmente
«null». El centinela es el byte NUL, y estaba escrito **como byte crudo** dentro
de la cadena, no escapado.

Funcionaba. Lo que no funcionaba era todo lo que lee texto: para `grep`, un
archivo con un NUL es binario, y en vez de sus líneas responde «Binary file …
matches». Se vio así: al trazar los requisitos congelados contra el repositorio,
`VT-M12-RF-011` salió como «no citado en ninguna parte» **y sí estaba citado, en
ese archivo**. El control no falló; miró para otro lado y devolvió la respuesta
equivocada más creíble, que es «no hay nada».

Arreglado escribiéndolo escapado —vale exactamente lo mismo—, y con dos cosas
más:

- **El centinela ahora está probado.** El comentario nombraba la colisión desde
  siempre y ningún caso la ejercía: con un agente llamado literalmente «null»
  entre las filas. Comprobado por el otro lado: cambiando el centinela por
  `String(f.agentCode)`, la prueba vieja de las filas huérfanas **sigue verde** y
  la nueva es la única que se pone roja.
- **Lo impone el motor.** `scripts/check-bytes-de-control.mjs` recorre el código
  fuente y prohíbe cualquier byte de control crudo salvo tabulador, salto de
  línea y retorno de carro. Hoy: **544 archivos de texto, cero**. Es un paso más
  de `verificacion-autoritativa.sh`. Probado por los dos lados: plantando un NUL
  en un `.ts` termina con salida 1 y dice `archivo:línea:columna  byte NUL`.

## La traza contra ANX-08, medida

Aprovechando que ya se podía leer todo el repositorio, se contrastaron los
identificadores de la hoja 4 del anexo congelado contra los citados en cualquier
archivo:

    125 requisitos con ID en ANX-08 hoja 4   (16 P0 · 105 P1 · 4 P2)
    117 citados en algún sitio del repositorio
      8 sin ninguna cita
      1 citado que NO está en la hoja: VT-M12-RF-011

**«Sin cita» no es «sin hacer».** Es que no hay trazabilidad, y hay que ir a
mirar uno por uno. De los ocho se miraron los que parecían hechos:

| Requisito | | Medido |
|---|---|---|
| VT-M01-RF-007 | Invitar usuarios con vigencia definida | A medias: `membership` tiene `valid_from`/`valid_until`, así que la vigencia existe; el **flujo de invitación** no —un administrador crea la membresía directamente— |
| VT-M01-RF-008 | Delegar administración bajo control | Es el act-as: parado en `CR-VT-0001`, sin firmar |
| VT-M02-RF-004 | Búsqueda semántica asistida por IA | No está. Cero coincidencias en todo el código |
| VT-M05-RF-011 | Relacionar proyecto con financiamiento | **Hecho**, en M13: `funding_application.project_id`, validado contra `project` al crear. Sólo faltaba citarlo |
| VT-M05-RF-012 | Relacionar proyecto con indicadores y evidencias | No está: `indicator_measurement` tiene `scope_level` y `organization_id`, y ninguna columna de proyecto |
| VT-M05-RF-013 | Agrupar proyectos en portafolios (P2) | No está: no hay tabla de portafolio |
| VT-M10-RF-009 | Exportar informes configurables (P2) | Sin citar; hay exportación de documentos en M13, no de informes de indicadores |
| VT-M12-RF-010 | Distinguir sugerencia IA de dato validado | Sin citar. El equivalente sí está probado en M13 (`RF-012`, dos pruebas de navegador); en M12 no se encontró la cita |

Y el caso al revés, que es de gobernanza y no de código: **`VT-M12-RF-011` no
existe en ANX-08 hoja 4** y sí en `D1_Backlog_P0.csv`, donde figura como **P0**
en tres filas (`VT-ES-0071`, `VT-ES-0072`, `VT-TST-P0-064`) con su verificación
`VT-VER-M12-RF-011`. Dos documentos de la línea base no dicen lo mismo. Decidir
cuál manda es del dueño; lo que no puede quedarse es la contradicción sin nombrar.

## Cómo queda

    puerta autoritativa   verde, salida real 0 (31 migraciones · 59 tablas · 10 suites SQL)
    navegador             146 passed (8.2m), salida real 0
    lint                  5 tareas, 0 errores, los 5 paquetes bajo trinquete
    bytes de control      544 archivos, cero

---

# 06-09-2026, quinta parte — «¿cuánto falta?» deja de responderse leyendo

Hasta aquí, la respuesta a cuánto falta salía de los documentos de gobernanza.
Este es el contraste contra la hoja congelada, y los documentos decían de más.

## Lo que apareció al contrastar

`ANX-08` hoja 4 trae **125 requisitos con ID** (16 P0 · 105 P1 · 4 P2). Contados
los que tienen **una cita dentro del monorepo** —no en `gobernanza/`, no en un
CSV de planificación: en migraciones, servicios, guardas, pantallas o pruebas—:

    21 requisitos sin una sola cita en el código
     9 de ellos P0

Y al ir a mirarlos uno por uno, **ocho estaban implementados**. Lo único que les
faltaba era el identificador escrito entero:

| | | |
|---|---|---|
| VT-M01-RF-001 | P0 | `POST platform/organizations`: nace con su `kind` y deja auditoría |
| VT-M01-RF-005 | P0 | el guard de política: ninguna operación llega al servicio sin contexto |
| VT-M01-RF-006 | P0 | los seis `scope_type` de `role_grant` (migración 0005) |
| VT-M12-RF-001 | P0 | `ai.port.ts`: el dominio no conoce a ningún proveedor |
| VT-M12-RF-006 | P0 | el contexto mínimo que cruza esa frontera (VT-AI-PRIV-001) |
| VT-M12-RF-007 | P0 | `structure.adapter.ts`: «este módulo no persiste» — aplica una persona |
| VT-M13-RF-012 | P0 | `funding_prescreen.origin`, con dos pruebas de navegador detrás |
| VT-M05-RF-011 | P1 | `funding_application.project_id`, validado contra `project` |

El caso de `VT-M13-RF-012` es el que justifica todo lo demás: la cabecera de su
migración lista del RF-001 al RF-013 y **se salta el 012**, aunque la columna que
lo cumple está tres pantallas más abajo con su comentario. Escrito «RF-012», que
es como estaba, ningún barrido lo encuentra.

## Los dos P0 que de verdad no están

De los nueve P0 sin cita, siete eran trazabilidad. **Dos no**:

- **VT-M01-RF-002 · unidades organizacionales jerárquicas.** `organization` tiene
  id, nombre legal, `kind`, `ecosystem_id` y fecha, y ninguna columna de padre;
  no hay tabla de unidad. El modelo de autorización sí las anticipa —`scope_type`
  admite `'unit'` desde 0005—, así que el ámbito está reservado y falta el árbol.
- **VT-M01-RF-009 · sustituir Operador Regional sin pérdida de continuidad.** Las
  piezas están —concesiones con fecha de inicio y fin, estado, quién y por qué;
  revocar y reactivar membresías—, pero no existe la **operación** de traspaso, y
  hoy tropieza además con la decisión 4-bis: la política de RLS es
  `organization_id = vt_current_org()` y nadie ve lo de otra organización.

Ninguno de los dos aparecía como pendiente en ningún documento de estado.

## El control, para que esto no vuelva a depender de que alguien mire

`scripts/check-trazabilidad.mjs`, paso nuevo de la puerta. Cada requisito de
ANX-08 está **citado en el código** o **declarado con el motivo medido** de por
qué no lo está, en `scripts/trazabilidad-declarada.mjs`. No hay tercera opción, y
la lista de declaraciones sólo puede encoger: **cero declaraciones es el final del
proyecto**, medido y no opinado.

El oráculo se lee del `.xlsx` recibido —versionado en este repositorio—, abriendo
el zip a mano con `node:zlib`; sin dependencias nuevas y sin copiar la lista, que
sería un fixture generado haciéndose pasar por oráculo.

**Se pone rojo por los cuatro lados**, y los cuatro están probados:

    quitar la cita de un P0 implementado   -> rojo, lo nombra
    declarar uno que sí está citado        -> rojo, «la declaración caducó»
    citar un ID que no existe en ANX-08    -> rojo, pide declararlo o quitarlo
    sin el oráculo, o ilegible             -> rojo, no verde en vacío

Y una trampa que se descubrió escribiéndolo: **el archivo de declaraciones no
puede contar como cita**. Declarar un requisito lo hacía desaparecer de la lista
de no citados —el control se tapaba a sí mismo—. Excluirlo es lo que destapó
`VT-M13-RF-012`, que un barrido a mano daba por citado porque otra declaración lo
mencionaba de pasada.

## Una contradicción de la línea base, nombrada

`VT-M12-RF-011` **no existe en ANX-08 hoja 4** y en
`definicion/03_Ejecucion/D1_Backlog/D1_Backlog_P0.csv` figura como **P0** en tres
filas (`VT-ES-0071`, `VT-ES-0072`, `VT-TST-P0-064`), con su verificación
`VT-VER-M12-RF-011`: la capa de orquestación. Dos documentos de la línea base no
dicen lo mismo sobre un P0. Cuál manda es decisión del dueño; queda declarado
para que no se pierda.

## Cómo queda

    125 requisitos · 112 citados en el código · 13 declarados con motivo
    P0: 14 de 16 citados; los 2 restantes, declarados y medidos
    546 archivos revisados por el barrido

---

# 06-09-2026, sexta parte — el primero de los dos P0 que faltaban

La quinta parte terminó nombrando dos P0 que no estaban y que ningún documento
de estado daba por pendientes. Éste es el primero: **VT-M01-RF-002, unidades
organizacionales jerárquicas**. Llevaba en el backlog congelado desde el
principio, la auditoría F3 lo tenía anotado como F3-07 —«el primer cliente
multi-unidad no entra en alcance»— y `role_grant.scope_type` admite `'unit'`
desde la migración 0005, esperando una tabla que no existía.

## La aceptación, entera y en el motor

`VT-US-0013` pide cinco cosas. Las cinco las impone la migración **0038**, no un
servicio: un servicio se esquiva llamando a otro.

| | Criterio | Cómo se impone |
|---|---|---|
| 1 | pertenece siempre a una organización | `organization_id NOT NULL`, RLS, y **FK compuesta** contra `unit (id, organization_id)`: sin ella el padre podía estar en otro tenant —RLS oculta la fila, pero la clave foránea la aceptaba y el árbol quedaba cruzado por debajo— |
| 2 | anidamiento con profundidad controlada | `depth` la calcula un trigger desde el padre; `CHECK (depth BETWEEN 1 AND 5)` |
| 3 | no se permite un ciclo | **la jerarquía no se mueve**: cambiar `parent_id` lo prohíbe un trigger |
| 4 | al desactivar se indica qué pasa con las dependientes | no se desactiva mientras cuelguen hijas activas, y el error **las nombra** |
| 5 | visible para quien tiene ámbito organizacional | política de RLS `organization_id = vt_current_org()` y la pantalla `/units` |

## Las dos decisiones que había que tomar, y lo que cuestan

**La tercera, por prohibición y no por comprobación.** Permitir mover y buscar
ciclos con un recorrido recursivo parece lo natural, y trae un segundo problema
que no se ve al escribirlo: mover una rama cambia la profundidad de toda su
descendencia, así que el CHECK de la regla 2 habría que reevaluarlo nodo a nodo
en un trigger `AFTER`. Dos reglas enredadas donde equivocarse deja la jerarquía
rota en silencio. Reorganizar es OTRO acto —con su rastro y su requisito— y
cuando aparezca se abre con su migración. **Coste si estuvo equivocada:** el día
que el cliente pida mover un departamento, hace falta una migración nueva; no se
pierde ningún dato ni hay que rehacer nada.

**La cuarta, sin cascada.** «Se indica qué ocurre con sus dependientes» admite
desactivar en cascada o negarse. Se eligió negarse: la cascada apaga trabajo
ajeno con un clic y sin que nadie lo lea —quien desactiva una facultad no está
diciendo nada sobre sus veinte laboratorios—, y el requisito pide justamente que
se diga. **Coste si estuvo equivocada:** desactivar una rama grande es tedioso,
de abajo arriba. Se cambia el trigger, no el modelo.

**Y la profundidad: cinco.** `ARQUITECTURA_ESCALABILIDAD` §B-03 describe el caso
real como facultad → departamento → laboratorio, que son tres. Cinco deja dos de
holgura. Es un número puesto a mano, y subirlo es una migración con su motivo
dentro, como los otros trinquetes de este repositorio.

## Lo que se midió, no lo que se supone

    migración 0038 aplicada sobre base vacía   32 migraciones · 60 tablas
    db/tests/m01-unidades-jerarquicas.sql      11 de 11 bloques
    unit.service.test.ts                       Test Files 1 passed (1), 14 pruebas
    e2e/m01-unidades.spec.ts                   5 de 5, contra la base con oraculo.ts
    accesibilidad /units                       0 infracciones, escritorio y móvil 390px

**Saboteado por los dos lados, cuatro veces.** (1) `organization_id` tomado del
cuerpo en vez del contexto: cae una prueba, la de ADR-026. (2) La comprobación de
hijas activas anulada: cae la de la regla 4. (3) El guard de `unit.manage`
desactivado: el navegador recibe **201 donde debe recibir 403**, y la prueba lo
dice. (4) La suite SQL ataca cada regla con su bloque «debe fallar» y su bloque
que debe pasar, incluido el sexto nivel y el padre de otra organización.

El trinquete de tablas sube **59 → 60** con su motivo escrito, que es la única
forma en que un número que sube no es deriva.

## Lo que apareció al escribir la prueba de navegador

Diez botones «Desactivar» en la misma página con el mismo nombre accesible. Se
vio porque la prueba no podía apuntar a uno concreto —y lo que no puede apuntar
una prueba tampoco lo puede apuntar quien navega con lector de pantalla—. Cada
botón dice ahora `Desactivar <nombre de la unidad>`. No es un arreglo de la
prueba: es WCAG 2.2 AA 2.4.6 y 4.1.2, y lo encontró intentar pulsar.

Las unidades **desactivadas se pintan**, tachadas y con la palabra al lado.
Ocultarlas dejaría ramas activas colgando de un hueco. Y la palabra va escrita
porque el color solo no es un mensaje (1.4.1).

## El lint encontró el código de quien lo instaló

La puerta se puso roja con `apps/web`, y el error era de la pantalla nueva:

    units/page.tsx:43:18  error  'u' is defined but never used  no-unused-vars

`u` es el nombre de un parámetro DENTRO DE UN TIPO de función
—`onDesactivar: (u: UnitNode) => void`—. No es una variable sin usar: es
documentación, y el tipo no admite quitarle el nombre. Es exactamente el falso
positivo que `eslint.config.base.js` documenta y apaga desde la tercera parte,
sólo que `apps/web` era el único paquete que no lo heredaba: seguía con la regla
de ESLint, que no distingue una posición de tipo.

Se arregló donde estaba el defecto y no donde salía: `apps/web` pasa a
`@typescript-eslint/no-unused-vars` con las mismas opciones que la base. La
alternativa —renombrar el parámetro a `_u`— habría dejado el código diciendo
menos para callar una regla mal elegida.

**Medido antes y después:** los mismos **5 avisos** de siempre —los cinco del
trinquete documentado— y **0 errores**. Y comprobado por el otro lado: una
variable de verdad sin usar en `services/units.ts` sigue poniendo el lint en
rojo, ahora citando `@typescript-eslint/no-unused-vars`.

## Los dos trinquetes que había que mover, y por qué no se tocó el contrato

**Tablas: 59 → 60**, por `unit`, con el motivo dentro del guion.

**Distancia al contrato OpenAPI: 117 → 119**, por `/units` —que sirve listado y
creación, y por eso cuenta como una— y `/units/:id/actions/deactivate`. El test
del contrato ofrece dos salidas honestas: declarar la ruta en
`specs/001-vs01/contracts/openapi.yaml`, o subir el número diciendo por qué. Se
eligió la segunda **porque ese contrato está congelado**: meterle rutas desde el
código sería tomar la decisión que el propio test reserva al dueño —cada ruta
fuera del contrato es una ampliación con su CR-VT o una ruta que sobra—. Éstas
son lo primero, y su CR va con las otras 117.

Comprobado por el otro lado: bajando el número a 118 el test se pone rojo y
nombra la ruta.

## Trazabilidad

    125 requisitos · 113 citados en el código · 12 declarados con motivo
    P0: 15 de 16 citados   (eran 14 de 16)

Queda **VT-M01-RF-009**, sustituir Operador Regional sin pérdida de continuidad,
declarado y medido: están las piezas —concesiones con fecha, estado, actor y
motivo; revocar y reactivar— y falta la operación de traspaso, que además
tropieza con la decisión 4-bis.

## Una inestabilidad medida y sin arreglar

En la primera corrida de la puerta con la suite nueva,
`m13-preevaluacion-no-es-decision.sql` se puso roja en un bloque —«la aplicación
BORRA del catálogo común»— que no tiene nada que ver con este trabajo. **No se
reproduce:** 6 corridas de esa suite aislada y 4 corridas de la puerta entera,
todas verdes. **1 fallo en 10 observaciones.** Queda anotado aquí con su
evidencia y sin arreglar, porque arreglar lo que no se reproduce es cambiar
código a ciegas. La sospecha razonable, sin comprobar, es el `2>&1` con el que la
puerta junta las dos salidas de `psql` antes de dárselas al juez: el juez localiza
los errores por el número de línea que imprime `psql`, y si las dos salidas se
entrelazan a mitad de línea ese número se pierde. Si vuelve a pasar, ahí hay que
mirar primero.

---

# 06-09-2026, séptima parte — revocar no cortaba el acceso

Empezando el último P0 —`VT-M01-RF-009`, sustituir Operador Regional— apareció un
defecto que no era del requisito sino de algo que el producto ya prometía todos
los días: **el botón «revocar» del panel no revocaba nada hasta que la sesión
caducara sola.**

## Cómo se llegó

La aceptación congelada de `VT-US-0014` pide cinco cosas, y la tercera es «el
saliente pierde acceso de forma inmediata». Al ir a comprobar qué hacía hoy
revocar una membresía, la proyección del almacén de sesiones decía esto:

    LEFT JOIN membership m ON m.id = s.active_membership_id

Sin mirar el estado. `PostgresSessionStore.obtener` —el método que corre en
**cada petición**— comprobaba `person.deactivated_at` desde el 06-09 por la
mañana y no comprobaba la membresía. Es la misma forma exacta del defecto que se
arregló entonces: **dos lectores de la misma tabla con reglas distintas, y el que
manda es el permisivo.**

Había además una pista de que alguien lo intuyó y quedó a medias:
`MotivoRevocacion` declara `"membresia_revocada"` desde que se portó el
servicio, y **no lo usa nadie**. Un motivo sin quien lo escriba es una intención
sin código.

## Medido antes de tocar nada

La prueba se escribió primero y falló, que es la única forma de saber que mide:

    → la membresía está revocada y la sesión viva sigue dando su contexto:
      expected '00000000-0000-4000-8000-000000000015' to be null

Falló dos veces: la primera **por el motivo equivocado** —el objeto de sesión no
tiene la forma que yo había supuesto—, y eso no vale como medición. Corregida la
suposición, falló por el motivo correcto.

## El arreglo, y las tres cosas que no se podían romper

Se une contra la **vista `active_membership`** y no contra una condición escrita
en el SQL del almacén: la vista ya define qué es una membresía vigente —estado,
`valid_from` y `valid_until`— y tener esa regla en dos sitios es tener dos reglas.

Y hay tres cosas que un arreglo ingenuo habría roto, y por eso los `CASE`:

- **No se revoca la fila de sesión, se deja de proyectar.** Revocarla echaría a
  la persona de TODAS sus organizaciones por perder una; María tiene dos. Y la
  dejaría sin la sesión con la que elegiría otro contexto o cerraría sesión.
- **`active_membership_id` y `organization_id` viven en la fila de sesión**, no
  en el JOIN. Sin anularlos a la vez, el rol se caía y el tenant se quedaba
  puesto —peor que perder las dos cosas enteras—.
- **El act-as de plataforma fija `organization_id` SIN membresía.** Por eso la
  condición mira `s.active_membership_id IS NOT NULL`: anular por el JOIN vacío
  habría roto el act-as.

## Probado por los dos lados

    antes del arreglo   la prueba falla nombrando el id que no debía estar
    después             2 de 2, y reactivar la membresía devuelve el contexto
    suite del API       Test Files 58 passed (58) · 858 pruebas · salida real 0

La segunda prueba es la que impide el arreglo excesivo: tras revocar, la sesión
**sigue existiendo y sigue siendo la misma identidad**; lo que pierde es el
contexto, no el acceso a la aplicación.

---

# 06-09-2026, octava parte — el último P0

`VT-M01-RF-009`, sustituir a quien ocupa un puesto sin pérdida de continuidad.
Con éste, **los dieciséis P0 de ANX-08 están citados en el código**.

## Lo que decidió el esquema, no yo

`VT-US-0014` pide cinco cosas, y dos parecen contradecirse: «los objetos y
procesos en curso quedan **reasignados** sin interrupción» y «la **atribución
histórica** de sus acciones se conserva». Reasignar reescribiendo `created_by`
cumpliría la primera y rompería la segunda.

Se midió antes de escribir nada. De las **49 claves foráneas** que apuntan a
`vt_identity` o a `person`, **ninguna es de asignación**: todas son de autoría
—`created_by`, `published_by`, `reviewed_by`, `verified_by`, `actor_identity`—
o de sujeto —`capability.subject_person_id`, `internship_application.applicant_person_id`—.
No existe un `assigned_to` en ninguna parte.

Eso no es un hueco: es el modelo. **La responsabilidad no vive en la fila, vive
en el ámbito** —`membership` y `role_grant`—. Así que reasignar es traspasar el
ámbito y no tocar ni una fila de trabajo, y los dos criterios se cumplen a la
vez precisamente porque responsabilidad y autoría viven en sitios distintos.

## Lo que impone el motor (migración 0039)

`membership_substitution`, con **dos claves foráneas compuestas** contra
`membership (id, organization_id, role)`. Obligan a que las dos membresías estén
en la misma organización y con el mismo rol: es la definición de «el mismo
puesto», y no depende de que un servicio se acuerde de comprobarlo. Sin ellas,
«sustituir» podría poner a alguien de otro rol o de otra organización y el
registro diría que hubo continuidad.

El criterio 1 —sucesor antes de revocar— lo garantizan esa clave foránea y la
transacción: la fila no se puede escribir si la membresía del sucesor no existe
ya, y si algo falla no se revoca a nadie.

Y **una tabla y no una línea de bitácora** porque el criterio 5 pide MOTIVO, que
es texto libre. `audit_event.detail` admite «sólo IDs y códigos» a propósito
(`data/privacidad.md` §2): meter ahí texto escrito por una persona es meter PII
en la bitácora. En este repositorio el motivo siempre vive en una columna del
dominio —`role_grant.reason`, `funding_prescreen.rationale`— y ésta es la suya.

Sin `UPDATE` y sin `DELETE`: una sustitución ocurrió.

## Por qué sustituir se permite a una misma y revocar no

`revoke` prohíbe revocarse a sí misma —te quedarías sin acceso—. `replace` lo
permite, y no es incoherencia: **revocarse deja el puesto vacío y sustituirse no
lo deja nunca**. Quien se va suele ser quien organiza su relevo.

## Lo que se midió

    migración 0039 sobre base vacía        33 migraciones · 61 tablas
    db/tests/m01-sustitucion-del-puesto     11 de 11 bloques
    substitution.service.test.ts            7 de 7, contra PostgreSQL
    e2e/m01-sustitucion.spec.ts             3 de 3, contrastando con el oráculo

**Saboteado, y uno de los sabotajes encontró una prueba vacua.** Al atribuir el
evento de auditoría al saliente en vez de a quien ejecuta —un error plausible—
la suite **siguió verde**. El motivo: el aserto del criterio 4 contaba
`audit_event` con el pool de la aplicación y **sin fijar el tenant**, y con RLS
eso devuelve CERO filas sin error. Contaba 0 antes y 0 después. Es la trampa que
este repositorio tiene escrita desde el 04-09 —«un SELECT sin tenant devuelve
cero filas, no un error»— y volvió a morder. Corregido a contar con el migrador,
el sabotaje cae con su mensaje.

Los otros: quitar la clave foránea compuesta pone en rojo exactamente los dos
bloques que protege; quitar la validación del motivo cae en el servicio; y
quitar la condición del botón cae en el navegador.

## Un defecto anterior que este requisito destapó

Está en la séptima parte: el criterio 3 —«pierde acceso de forma inmediata»— no
podía ser cierto porque revocar una membresía no cortaba la sesión viva. Se
arregló primero, y por eso esta operación puede prometerlo.

## Un tope que no había puesto nadie

Con los dos archivos de prueba nuevos, la puerta empezó a fallar en
`financiamiento-http.test.ts` con `Test timed out in 5000ms`. Dos corridas
seguidas, **en pruebas distintas del mismo archivo**, que es la firma de la
contención y no de una prueba rota. Medido: ese archivo pasa 3 de 3 aislado, y la
suite completa pasa sola —59 archivos, 865 pruebas, en dos minutos y medio—.
Falla sólo DENTRO de la puerta, donde `turbo run test typecheck lint` lanza a la
vez las tareas de los cinco paquetes. Y no hay fuga de conexiones: al terminar
queda una.

Cinco segundos no era una decisión: es el valor que trae vitest de fábrica, y
estas pruebas levantan la aplicación de Nest entera y hablan con PostgreSQL.
Ahora son **20 s, escritos con su motivo**. Sigue habiendo tope y sigue
poniéndose rojo si algo se cuelga de verdad; lo que ya no hace es fallar una de
cada dos veces por algo que no tiene que ver con el producto, que es la única
forma de perder una puerta —se aprende a ignorarla—.

## Cómo queda

    125 requisitos · 114 citados en el código · 11 declarados con motivo
    P0: 16 de 16
    trinquetes movidos con su motivo: tablas 60 → 61, contrato 119 → 121

---

# 06-09-2026, novena parte — el control medía una cuarta parte de la línea base

Esto corrige lo que dice la octava parte. **«P0 16 de 16» era cierto y era
engañoso**, y el engaño era mío: el oráculo del control de trazabilidad era
ANX-08 hoja 4, que trae 125 requisitos. El registro autoritativo de la línea
base —**ANX-01, el Master Requirements Register**— trae **367**.

## Cómo apareció

Yendo a buscar los criterios de aceptación del siguiente P1. En el backlog D1 no
estaban: sólo cubre P0. En ANX-01 sí está la fila, y su columna «Acceptance /
Gate» dice `CA-FUN-01..15 + CA de módulo / Gate 5`.

**Esos CA-FUN no están definidos en ninguna parte del paquete entregado.**
Barridos los siete documentos y anexos que los mencionan, siempre aparecen como
referencia y nunca como definición. Y lo dice el propio informe de planificación
del cliente, que ya lo había contado:

    Columna «Acceptance / Gate» del MRR: 11 valores distintos en 367 filas
      → 129 requisitos comparten el texto «CA-FUN-01..15 + CA de módulo / Gate 5»
      → los criterios están referenciados como clase, no escritos por requisito
    Backlog D1 de VS-01: referencia 26 de los 367 requisitos = 7,1% de cobertura
      → quedaban 341 requisitos sin historia ni criterio ejecutable

Eso —«367» y «156 P0»— fue lo que no cuadraba con los 125 que yo medía.

## Lo que se midió al mirar el registro entero

    367 requisitos · 152 P0 · 207 P1 · 4 P2 · 4 «P0/P1»
    25 familias de identificador, de las que la de módulos (VT-Mxx-RF) son 126

Las otras 24 familias —seguridad, NFR, integraciones, datos, privacidad, agentes
de IA, procesos de negocio, UX y pruebas— son **dos tercios del total**, y ahí
vive la mayoría de los P0. El control no las miraba.

Contra el registro entero:

    168 citados en el código · 11 declarados con motivo · 188 sin trazar
    P0: 59 de 156 citados

Y «sin citar» no es «sin hacer», igual que la primera vez: de los 21 primeros que
aparecieron, ocho estaban implementados y sólo les faltaba el identificador. Es
razonable que buena parte de los 31 NFR y los 20 SEC estén cubiertos por la
puerta, por RLS y por los ADR, y no citados. Hay que ir a mirar uno por uno, que
es exactamente el trabajo que el control convierte en obligatorio.

## Y ANX-08 estaba incompleto

`VT-M12-RF-011` —la capa de orquestación de IA, **P0**— no está en ANX-08 hoja 4
y **sí está en ANX-01 y en el backlog D1**. En la quinta parte se declaró como
«contradicción entre dos documentos de la línea base». La contradicción existía,
pero al revés de como se escribió: los dos documentos que se comparaban
coinciden, y el que se quedaba corto era el que se estaba usando de oráculo.
La declaración se retira porque ya no describe nada.

## El instrumento: tres estados y un trinquete

Declarar 188 requisitos con motivo medido no se hace en una tarde, y fingir que
sí produce declaraciones inventadas —peor que no tenerlas—. Así que el control
tiene ahora tres estados: **citado**, **declarado** y **sin trazar**, y lo sin
trazar se acota con un trinquete que **sólo puede bajar**. Es el mismo
instrumento que la distancia al contrato OpenAPI y por el mismo motivo: lo que no
se puede cerrar hoy, que al menos no crezca sin que nadie lo vea.

El tope se puso en **188 porque es lo que salió al ejecutarlo**, no en el 180 que
yo había estimado. Un tope estimado empieza mintiendo.

Probado por los dos lados: bajarlo a 187 lo pone rojo nombrando ejemplos, y sin
oráculo legible falla en vez de pasar en vacío.

## Lo que esto cambia en «cuánto falta»

Lo dicho hasta la octava parte sobre los módulos sigue siendo cierto: los 13
módulos están completos y sus 16 P0 de catálogo, citados. Lo que cambia es el
denominador. **La respuesta honesta a «cuánto falta» ya no es «11
declaraciones»: son 188 requisitos sin trazar, de los que 97 son P0.**

---

# 06-09-2026, décima parte — la familia SEC, y la inestabilidad que ya tenía causa

## Diecinueve requisitos de seguridad, mirados uno por uno

Primera tanda para bajar el trinquete de trazabilidad. **Cuatro estaban hechos y
sin citar:**

| | |
|---|---|
| `VT-SEC-AI-005` (P0) | deshabilitar agente o integración ante incidente: son los dos interruptores de `ai.registry.ts`, `AI_KILL_SWITCH` y `ai_agent.enabled` |
| `VT-SEC-IAM-002` (P0) | mínimo privilegio: los roles de `0003_roles_rls.sql`, sin superusuario y sin `BYPASSRLS`, más los GRANT por tabla de `0004` |
| `VT-SEC-SEARCH-001` (P0) | autorización sobre resultados y metadatos de búsqueda: RLS ya lo impone, y estaba escrito en `0020` sin el identificador |
| `VT-SEC-FILE-001` (P0) | controles sobre archivos cargados: lista blanca de mime con 400, y tope de 10 MiB en el controlador **y** en el CHECK del DDL |

**Las quince restantes, declaradas con su motivo medido.** Casi todas piden algo
que no es código de esta aplicación: MFA es política del proveedor de identidad
—medido: no hay una sola línea de MFA en el repositorio—, el cifrado en tránsito
lo termina el alojamiento, los backups y su restauración necesitan un despliegue
que no existe, y el acceso de soporte y el break-glass esperan `CR-VT-0001`.

Dos merecen nombre propio:

- **`VT-SEC-AI-002`** —filtros de autorización antes o durante el retrieval— no
  puede estar todavía: **no hay retrieval**. El adaptador manda el texto de la
  necesidad del propio tenant y nada más. Un filtro sobre una recuperación que no
  existe sería teatro.
- **`VT-SEC-VULN-001`** —no liberar con vulnerabilidades críticas conocidas— **sí
  es implementable**: la puerta no tiene ningún paso de auditoría de
  dependencias. Queda declarado y anotado como lo siguiente, en vez de
  improvisarlo al final de una tanda.

Trinquete: **188 → 169**, con su historial. P0 citados: 59 → 63.

## Y la inestabilidad de las suites SQL, con causa y arreglo

La sexta parte dejó anotada una inestabilidad sin arreglar: `m13-preevaluacion`
falló 1 de 10 observaciones con un bloque «debe fallar» reportado como no
rechazado, y no se reprodujo. Se dijo que la sospecha razonable era el `2>&1` de
la puerta, sin comprobar.

Hoy pasó **lo mismo con `m01-sustitucion-del-puesto`** —1 de 8, verde 5 veces
seguidas al correrla aislada— y con la **misma firma exacta**: el número de línea
del bloque acusado, ausente de la lista de errores vistos. Dos casos con la misma
huella ya no son una anécdota.

**La causa.** El juez localiza los errores por el número que psql pone delante,
y esa parte estaba bien resuelta desde el 05-09. Lo que no estaba resuelto es que
la expresión está anclada al principio de línea: cuando las dos salidas se
entrelazan **dentro** de una línea y un trozo de stdout aterriza delante de
`psql:<stdin>:64: ERROR:`, la expresión no casa y ese error **deja de existir
para el juez**. El bloque se reporta como no rechazado cuando el motor sí lo
rechazó.

**El arreglo:** no juntar las salidas. La puerta escribe stderr en un archivo
propio por suite y se lo pasa al juez como segundo argumento; sin entrelazado no
hay línea que corromper. Se conserva el modo de una sola entrada para usarlo a
mano.

Comprobado por los dos lados: las 12 suites en verde por el camino nuevo, y
quitando la clave foránea compuesta de la sustitución el juez sigue poniendo en
rojo los dos bloques que protege, con salida 1.

## Y una lección que volvió a morder en el mismo día

Escribiendo ese arreglo, la expresión `/\r?\n/` llegó al archivo con un salto de
línea de verdad dentro, y el juez dejó de compilar: `SyntaxError: Invalid regular
expression`. Es la **tercera vez hoy** que las barras escritas a través del shell
se mutilan, y la memoria del proyecto ya lo tiene escrito con la forma correcta
—construir la barra con `String.fromCharCode(92)` y no escribirla nunca—. Aquí no
costó nada porque el archivo dejó de compilar y se vio en el acto; el caso caro
es el que compila y calla, que es como llegó `\b` a un test de seguridad y lo
dejó sin poder fallar.

---

# 06-09-2026, undécima parte — el requisito que la puerta no comprobaba estaba incumplido

La décima parte dejó `VT-SEC-VULN-001` declarado como implementable y anotado
como lo siguiente. Al implementarlo apareció que **el requisito estaba
incumplido**, y era P0.

## Lo medido

La puerta no tenía ningún paso de auditoría de dependencias. La primera
ejecución:

    29 vulnerabilidades · 4 bajas | 14 moderadas | 9 altas | 2 CRÍTICAS

Las críticas eran una sola causa: **`vitest` anterior a 3.2.6**, cuyo servidor de
UI lee y ejecuta archivos arbitrarios. `apps/web` ya iba en 3.2.7 y `apps/api` y
`packages/ui` se habían quedado en **2.1.9** —el monorepo llevaba media
migración hecha sin que nadie lo dijera—.

## El arreglo, y lo que costó comprobarlo

Unificadas las tres en 3.2.x: **865 pruebas del API en verde (59 archivos) y 138
de `@vt/ui` (8 archivos)**, sin tocar una sola prueba. Críticas: cero.

El paso nuevo de la puerta lleva escritas tres decisiones:

- **El listón es «crítica»** porque es lo que dice el requisito, no porque sea
  cómodo. Quedan **20 avisos** —4 bajos, 9 moderados, 7 altos— y ese número está
  en el comentario para que nadie lea el verde como «el árbol está limpio».
- **Es el único paso que necesita red.** Si no la hay, `pnpm audit` sale distinto
  de cero y la puerta se pone ROJA. Un control que se desactiva solo cuando no
  puede comprobar es peor que no tenerlo.
- Probado por los dos lados, que aquí cuesta un ciclo de instalación: con
  `vitest ^2.1.0` el paso sale **1**; con `^3.2.6`, **0**.

## Cómo queda

    367 requisitos · 173 citados · 25 declarados · 169 sin trazar
    P0: 64 de 156 citados
    puerta: 14 pasos, todos en verde, salida real 0

---

# 06-09-2026, duodécima parte — IAM, privacidad y transversales

Segunda tanda del trinquete de trazabilidad. Doce requisitos, mirados uno por uno.

## Cuatro estaban hechos y sin citar

| | |
|---|---|
| `VT-IAM-RF-004` | acumular varios roles compatibles: lo permite el `UNIQUE (vt_identity_id, organization_id, role)`, que es por ROL y no por persona. No es teoría —en el corpus la identidad …031 ya tiene dos activas en la misma organización, y de ahí sale la regla de que una comprobación por rol se esquiva cambiando de contexto— |
| `VT-IAM-RF-009` | vigencia de invitaciones: `expires_at` **impuesto en la consulta** (`status = 'enviada' AND expires_at > now()`), no sólo guardado. La otra mitad —revocar— vive en las membresías, y desde hoy revocar además corta la sesión viva |
| `VT-PRIV-AGG-001` | agregación que reduce el riesgo de identificación: es el umbral *small-N*, que **deniega** la comparación entre organizaciones mientras nadie fije el número |
| `VT-CORE-RF-003` | reutilizar objetos canónicos: lo impone `check-boundaries.mjs` poniéndose rojo, no una convención. El caso que lo enseña es `challenge_taxonomy`, que reutiliza el vocabulario de `capability_taxonomy` en vez de plantar un árbol paralelo |

## Ocho declaradas, y cinco de ellas «a medias»

La que más importa es **`VT-IAM-RF-005` (P0)**: «la autorización efectiva combina
rol, ámbito, relación, atributos, estado del objeto y políticas». Medido, hay
**cuatro de las seis** —rol y ámbito en `active_role_grant`, relación en RLS,
estado del objeto en los CHECK del motor— y **no hay ABAC en ninguna parte**.
Citarlo sería contar cuatro sextos como seis, que es exactamente lo que este
control existe para impedir.

Las otras cuatro «a medias» dicen qué mitad falta: la administración
institucional está acotada al ámbito propio pero no se puede delegar
(`CR-VT-0001`); la designación del Operador Regional es temporal y reemplazable
—eso se cerró hoy— pero no acotada al ecosistema, que espera la decisión 1; la
bandeja de trabajo existe como pantalla y no tiene ni pendientes, ni plazos, ni
atrasos, aunque los plazos ya están en el modelo; y no hay una sola bifurcación
de código por cliente —la mitad importante— pero tampoco configuración por
organización: el umbral, el proveedor de IA y el kill switch son variables
globales.

## Cómo va el trinquete

    188 → 169 → 157

Cada bajada con su motivo dentro del guion. Puerta entera en verde, salida real 0.

---

# 06-09-2026, decimotercera parte — la etapa 7 no era «nunca ejecutada», era inejecutable

El estado del proyecto lleva semanas diciendo que la verificación autoritativa
está «diseñada y nunca ejecutada», y que lo que falta es que el dueño empuje la
rama. Medido hoy: **aunque la empujara, ese trabajo no habría corrido.**

## Lo que pasaba

`verificacion-autoritativa.yml` vivía en
`vinculaterritorio-repo/.github/workflows/`. **GitHub Actions sólo lee
`.github/workflows/` de la raíz del repositorio.** La raíz de este repositorio no
es el monorepo —el monorepo cuelga de un subdirectorio— y sí tiene su propio
`.github/workflows/`, con `sast.yml` y `dast.yml` dentro.

Así que el workflow de la etapa 7 no habría fallado: **no habría existido**. Y un
trabajo que no existe no se echa de menos en la pestaña de Actions.

## Y otras dos cosas que lo habrían tumbado en la primera corrida

Al moverlo aparecieron dos más, las dos por el mismo motivo —el monorepo no está
en la raíz—:

- **`working-directory`.** `bash scripts/verificacion-autoritativa.sh` y
  `pnpm install --frozen-lockfile` se ejecutaban desde la raíz, donde no existe
  ninguno de los dos. Resuelto con `defaults.run.working-directory` en los dos
  trabajos, que es el mismo patrón que ya usaba `sast.yml`.
- **`cache-dependency-path`.** `defaults.run` **no aplica a las acciones**, sólo
  a los pasos `run:`. Sin esa ruta, `actions/setup-node` con `cache: pnpm` busca
  el candado en la raíz —donde no hay ni `package.json` ni `pnpm-lock.yaml`— y el
  trabajo muere antes de instalar nada: «Dependencies lock file is not found».
  Es exactamente por eso que `sast.yml`, que no usa caché, sí funcionaba.

## Lo que está verificado y lo que no

**Verificado:** que el archivo estaba donde no se lee; que la raíz no tiene
candado ni manifiesto; que el YAML resultante lo analiza un parser sin
protestar; que los dos trabajos llaman al guion y no repiten sus pasos; y que la
auditoría de dependencias y la trazabilidad quedan dentro del bloque que el
trabajo del navegador salta con `SALTAR_APP=1`.

**No verificado, y hay que decirlo:** que el trabajo pase en un runner. Eso sigue
necesitando empujar la rama, y no lo puedo hacer yo. Lo que cambia es que antes
era imposible que corriera y ahora es posible que corra.

---

# 06-09-2026, decimocuarta parte — la familia DAT, o lo que el modelo ya hacía sin decirlo

Tercera tanda del trinquete. Once requisitos de datos, y **siete estaban hechos y
sin citar**. No por descuido: son propiedades del MODELO, y un modelo no lleva
comentarios con identificadores a menos que alguien los escriba.

| | |
|---|---|
| `VT-DAT-008` (P0) | relaciones multiinstitucionales **como tabla, no como columna**: `project_organization` con su papel, y lo mismo en convenios y en postulaciones. «Nativa» quiere decir eso; una columna `organization_id` obligaría a elegir una sola institución dueña |
| `VT-DAT-011` (P0) | titularidad, responsabilidad y visibilidad en **tres columnas distintas** —`organization_id`, `created_by`, `visibility`—. Juntar dos de las tres es exactamente como se pierde una |
| `VT-DAT-014` | el `subject` del proveedor de identidad vive en su tabla y **nunca** es la clave de la persona: cambiar de proveedor no reescribe una sola clave foránea del producto |
| `VT-DAT-004` | eliminación lógica en vez de `DELETE`, y es el patrón de todo el repositorio: la bitácora es append-only, una sesión se revoca porque es evidencia, una membresía pasa a `revoked`, un activo se retira con fecha |
| `VT-DAT-001` | procedencia del dato: cuatro sitios distintos la guardan, y `knowledge_asset` la nombra |
| `VT-DAT-007` | duplicados: impedidos por el `UNIQUE (provider, subject)` y gestionados, cuando ya existen, por `identity_link_request` |
| `VT-DAT-012` | taxonomía **común** (sin RLS, porque una por institución haría imposible comparar), **gobernada** desde plataforma y **extensible de forma controlada** |
| `VT-DAT-009` | vigencia con fechas, en membresías, concesiones e invitaciones |

## Las tres declaradas

`VT-DAT-006` no está: no hay columna de idioma ni tabla de traducciones en las 61
tablas, y los catálogos son literales en español dentro de los CHECK.
Prepararlo es decisión de alcance —hoy el producto es de una región de Chile—.

Las otras dos son «a medias» con la mitad que falta escrita: distinguir el dato
sugerido por IA existe donde más duele (`funding_prescreen.origin`) pero no en
`need` ni `challenge`, que es la misma carencia que `VT-M12-RF-010`; y el
versionado existe donde se decidió que hacía falta, quedando abierto el historial
del documento de un ítem de checklist, identificado desde el 05-09.

## Cómo va el trinquete

    188 → 169 → 157 → 146

P0 citados: 59 → 66 en la sesión. Puerta entera en verde, salida real 0.

---

# 06-09-2026, decimoquinta parte — la bitácora llevaba texto libre, y el documento decía que no

Buscando los requisitos de proceso (familia BPM) apareció esto, y es un defecto
de privacidad con documento que lo desmiente.

## Lo que decía y lo que hacía

`data/privacidad.md` §2, punto 2:

    `audit_event.detail`: contrato de contenido = {ids, códigos, contadores};
    prohibido texto libre. ✔️ Implementado en CODE-05.

Medido: `challenge.service.ts` escribía en `detail` el **título del desafío**
(tres veces), la **nota de solicitud de antecedentes**, el **motivo del rechazo**
y el **del cierre**. Seis sitios, todo texto escrito por una persona, dentro del
campo que el documento declara seguro «porque sólo contiene IDs».

Y lo que sostenía el ✔️ era una prueba que busca **JWT, correos y secretos por
patrón**. Eso caza un correo. No caza «rechazado porque Juan Pérez ya presentó lo
mismo el año pasado», que es exactamente el dato personal que el contrato existe
para dejar fuera. Un control que mide una forma no mide la propiedad.

## El arreglo, en el motor

Los seis textos **ya vivían en columnas del dominio** —`challenge.info_request` y
`challenge.closure_reason`—, así que lo de la bitácora era duplicación en el sitio
prohibido. Quitados, no se pierde nada.

Y la regla la impone ahora la migración **0040**, con un CHECK: **un
identificador, un código y un contador no llevan espacios; una frase sí**. Es
tosca a propósito —cualquier cosa más fina se discute caso por caso y acaba
cediendo— y va en la base porque hay doce sitios que llaman a la bitácora y
mañana habrá trece.

Suite nueva: **6 de 6 bloques**, y quitando el CHECK caen exactamente los tres
que protege.

## La tensión que destapó la puerta, y cómo se resuelve

Al correr la puerta cayeron dos pruebas de **`VT-M03-RF-010`**: «el motivo se lee
entero» y «la clasificación queda con su nombre, no con su uuid». El historial
servía esos textos **desde `detail`**.

Los dos requisitos son ciertos a la vez, y la salida no es duplicar: **la bitácora
guarda identificadores y quien lee los resuelve**. El lector junta el motivo desde
`closure_reason`, la solicitud desde `info_request` y la etiqueta desde
`capability_taxonomy`. Una consulta por objeto y otra por el vocabulario, no una
por evento: un historial largo no puede costar decenas de viajes.

Así el texto de una persona está en **un solo sitio** —su columna—, el historial se
lee igual de entero, y las 42 pruebas HTTP de M03 siguen en verde.

## Cómo queda

    34 migraciones · 61 tablas · 13 suites SQL de ataque
    puerta entera en verde, salida real 0

## Lo que costó verificarlo, que también es dato

La primera corrida del navegador dio **36 fallos**. No eran del producto: la firma
era `404` de Next en catorce sitios y 22 minutos de corrida frente a los nueve
habituales —la caché de `.next` había quedado rota tras la reinstalación de la
subida de vitest—. Borrada, quedó **1 fallo de 156**.

Y ese uno tampoco: la prueba pasa 3 de 3 aislada y tarda **12,3 s** contra un tope
de aserción de 5 s, con la máquina encadenando puertas y suites desde hace horas.
La corrida siguiente dio **156 de 156 con salida 0**, sin tocar una línea.

Queda anotado porque es la tercera vez en el día que un verde tardaba en llegar
por carga y no por código, y porque el camino honesto fue el mismo las tres:
medir la corrida aislada, medir el tiempo real contra el tope, y no tocar nada
hasta saber cuál de los dos fallaba.

---

# 06-09-2026, decimosexta parte — la familia BPM, y el control cazando a quien lo escribió

Cuarta tanda del trinquete. Trece requisitos de proceso, y **ocho estaban hechos,
cinco de ellos P0**.

| | |
|---|---|
| `VT-BPM-001` (P0) | los estados no son etiquetas: el CHECK los enumera, y otros los atan a su EVIDENCIA —`closed` exige `closed_at`, `closed_by` y un motivo de diez caracteres—. Un estado que se pone sin su evidencia es una etiqueta |
| `VT-BPM-MATCH-001` (P0) | un match nunca es selección, y por eso hay TRES estados y no dos: nace `propuesto` —lo proponga una persona o la IA— y sólo una persona lo mueve a `en_shortlist`. Invitar exige haber pasado por ahí |
| `VT-BPM-FUND-001` (P0) | la pre-evaluación no vinculante: la columna `outcome` no admite «aprobado» ni «rechazado» |
| `VT-BPM-KNOW-001` (P0) | cerrar un proyecto no publica nada solo |
| `VT-BPM-009` (P0) | la colaboración no se deduce de quién creó: se declara con su papel |
| `VT-BPM-004` (P0) | el historial reconstruible de extremo a extremo |
| `VT-BPM-003` | degradación controlada: si cae la IA, se sigue pudiendo guardar; lo único que se pierde son las sugerencias |
| `VT-BPM-006` | pausa (`suspendido`), cancelación, cierre y archivo, cada una donde su objeto la necesita |

Las cinco declaradas dicen qué mitad falta. La más honesta es la del responsable
identificable: **todo objeto tiene AUTOR, y autor no es responsable** —medido al
implementar la sustitución de puesto, en las 49 claves foráneas no hay una sola
columna de asignación—.

## El control cazó a quien lo escribió

La puerta se puso roja con: «`VT-BPM-007` — declarado como no citado, pero está
citado en `scripts/check-trazabilidad.mjs`. La declaración caducó: bórrala.»

Y tenía razón: había nombrado ese identificador en el historial del propio
comprobador, que también entra en el barrido. La regla «el archivo de
declaraciones no cuenta como cita» excluye ese archivo, no éste. Corregido, y
anotado dentro para que la próxima entrada del historial no lo repita.

## Una anomalía que no se explica, y se anota igual

En esa misma corrida cayó también una prueba de `VT-M03-RF-010`: «la
clasificación queda en el historial con su nombre, no con su uuid», con
`undefined` donde iba la etiqueta.

**No es un timeout**, y eso importa: mi cambio de la decimoquinta parte resuelve
la etiqueta AL LEER en vez de guardarla al escribir, así que una dependencia de
orden sería mía.

Medido, y no se reproduce:

    aislada contra vt_dev            42 de 42
    aislada contra vt_ci             42 de 42   (la base de la puerta)
    suite completa del API           59 archivos · 865 pruebas · salida 0
    puerta entera, corrida siguiente verde, salida 0

Cinco mediciones limpias contra un fallo. Queda anotado con su mecanismo posible
—resolver al leer es sensible a que algo borre el nodo entre la escritura y la
lectura— y sin arreglar, porque arreglar lo que no se reproduce es cambiar código
a ciegas. Si vuelve, hay dos puntos y se tira del hilo.

## Cómo va el trinquete

    188 → 169 → 157 → 146 → 133

P0 citados: 59 → 72 en la sesión.

---

# 06-09-2026, decimoséptima parte — la familia REQ, y el precio de la decisión 1

Quinta tanda del trinquete. Trece requisitos de gobernanza de requisitos.

## Tres de ellos son el control que se escribió hoy

No los cumple: los **es**, y por eso se citan en `check-trazabilidad.mjs` y en
ningún otro sitio.

- **`VT-REQ-GOV-007`** — «obtener el conteo final mecánicamente desde el registro
  consolidado». La cifra sale de leer ANX-01, no de una lista copiada ni de sumar
  a mano. Ése era exactamente el problema que trajo el control: el conteo se
  hacía leyendo documentos de gobernanza.
- **`VT-REQ-BLD-001`** (P0) — «todo backlog debe poder rastrearse al DMR». La
  misma regla del revés: un identificador citado en el código que no exista en el
  registro pone esto en rojo.
- **`VT-REQ-GOV-003`** (P0) — «conservar IDs durante consolidación y evolución».
  No impide renumerar; impide hacerlo en silencio, que es lo que pide.

Y las dos de arquitectura: la **multiinstitucionalidad** sí es estructural
—`project_organization` y sus hermanas—, y una sola base de producto sin
*codebases* por cliente es lo que hace posible RLS.

## Ocho son proceso, y se declaran como tal

Su evidencia son actas, no el repositorio. Declararlas «hechas» porque el proceso
existe en alguna parte sería lo que este control impide; declararlas «no están»
sería igual de falso, porque no le tocaba al código.

Una queda señalada: **`VT-REQ-GOV-006`** dice «no declarar Baseline con open
issues críticos que puedan alterar el producto». La línea base **se declaró**, y
hoy hay al menos cinco decisiones pendientes que sí alteran el producto y siguen
abiertas.

## Y una que pone precio a la decisión 1

**`VT-REQ-ARCH-002` (P0): «la multirregionalidad debe ser estructural desde
V1.0».** No lo es. `organization.ecosystem_id` es un uuid sin tabla detrás, sin
clave foránea y nulo en las cinco organizaciones del seed.

Es la misma causa que bloquea `VT-M02-RF-007`, `VT-M04-RF-009`, `VT-M10-RF-004` y
`VT-BPM-010` —la decisión 1 de `DECISIONES_PENDIENTES`— pero éste es el que dice
lo caro: **los otros cuatro son funcionales y éste es de arquitectura**.
«Estructural» significa que atraviesa el esquema, así que el coste de decidirlo
tarde no es lineal.

Hasta hoy la decisión 1 figuraba como «bloquea 3 requisitos». Son cinco, y uno es
P0 de arquitectura.

## Cómo va el trinquete

    188 → 169 → 157 → 146 → 133 → 120

P0 citados: 59 → 76 en la sesión. Puerta entera en verde, salida real 0.

---

# 06-09-2026, decimoctava parte — la familia UX

Sexta tanda del trinquete. Catorce requisitos de experiencia de uso, y **siete
estaban hechos, cinco de ellos P0**. Son los que se ven al abrir el producto:

| | |
|---|---|
| `VT-UX-PR-001` (P0) | la navegación va por dominio y no por módulos técnicos: los rótulos son «Necesidades», «Desafíos», «Estructura», y el primero es «Mi trabajo», que es una tarea |
| `VT-UX-NAV-001` (P0) | la lista se arma con el contexto de la sesión, así que nadie ve una puerta que le va a devolver 403. Es cortesía, no control: el control está en el guard |
| `VT-UX-SRCH-001` (P0) | la búsqueda no revela metadatos de lo no autorizado. Lo impone RLS de antemano, igual que `VT-SEC-SEARCH-001` |
| `VT-UX-AI-001` (P0) | se distingue visualmente lo que sugirió la IA de lo que validó una persona: el origen viaja como `ia` o `manual` |
| `VT-UX-VIS-001` (P0) | guardar no es publicar: publicar no se ofrece hasta que hay una razón escrita |
| `VT-UX-FUND-001` (P0) | en fomento se muestra la fuente y el carácter no vinculante — y la estimación **no ofrece fuente comprobable**, que es justo la diferencia con el resultado oficial |
| `VT-UX-NAV-002` | enlaces profundos estables: el identificador de la URL es el de la base |

## Tres ausencias limpias, medidas

- **Progressive disclosure**: cero elementos `<details>` y ningún acordeón en todo
  el front. Los formularios largos se muestran enteros.
- **Notificaciones**: no hay ninguna, ni por correo ni en la aplicación, así que
  tampoco sus preferencias. Y las preferencias son la parte fácil: lo que falta
  primero es decidir qué comunica el producto y por qué canal.
- **Onboarding**: no existe. Una institución nueva aparece porque alguien de
  plataforma la crea y le da una membresía.

## Y una a medias que conviene leer

`VT-UX-NEXT-001` y `VT-UX-STATE-001` piden estado, motivo **y siguiente paso**. Lo
primero está —`services/labels.ts` traduce cada estado y cada tipo de evento a
lenguaje de persona— y el motivo también, donde existe. El **siguiente paso está
implícito**: qué botones quedan habilitados. Medido: ni «siguiente» ni «próxima»
aparecen en el componente del ciclo del desafío, que es el proceso más largo del
producto.

## Cómo va el trinquete

    188 → 169 → 157 → 146 → 133 → 120 → 106

P0 citados: 59 → 82 en la sesión. Puerta entera en verde, salida real 0, incluido
el build del front.

---

# 06-09-2026, decimonovena parte — la familia TST, o las pruebas que ya existían sin nombre

Séptima tanda del trinquete. Veintidós requisitos de estrategia de pruebas, y
**dieciséis estaban hechos, diez de ellos P0**. Casi todos llevaban meses
escritos y sin un identificador que los atara:

| | |
|---|---|
| `VT-TST-DAT-001` (P0) | el corpus sintético: en el repositorio no hay un solo dato de persona real |
| `VT-TST-E2E-002/003/004/005` | los recorridos de financiamiento, formación, prácticas y convenios, cada uno con su spec de navegador |
| `VT-TST-SEC-TEN-002/004/006` (P0) | aislamiento cross-tenant en búsqueda, en archivos y en analítica, cada uno en la suite SQL que lo ataca |
| `VT-TST-SEC-OPER-001` (P0) | sustitución de Operador Regional y revocación — escrito hoy mismo |
| `VT-TST-PRIV-001` (P0) | que guardar no publica ni amplía visibilidad |
| `VT-TST-AI-FUND-001/002` (P0) | que la IA no presenta su estimación como decisión, y que la fuente comprobable la tiene el resultado oficial y no la estimación |
| `VT-TST-RES-AI-001` | operación esencial con la IA caída: el API trae una **caída simulada a petición**, puesta justo para poder probarlo sin apagar nada |
| `VT-TST-ACC-001` | recorridos por teclado |
| `VT-TST-GATE-001` (P0) | «impedir release por calendario cuando exista bloqueo crítico»: **es la propia puerta**. Un calendario no la mueve porque no sabe cómo |

## Las seis declaradas, y la más incómoda

`VT-TST-PR-001` (P0) pide «incorporar QA y criterios de aceptación **desde la
definición del requisito**». Es exactamente lo que no ocurrió en esta línea base,
y lo dice su propio paquete: 129 de los 367 requisitos comparten la referencia
`CA-FUN-01..15`, que no está definida en ninguna parte, y sólo 26 traen criterios
ejecutables. No hay código que arregle eso hacia atrás; se anota para que quede
dicho de dónde viene el trabajo de medir uno por uno.

Y una que conviene no perder de vista: **`VT-TST-E2E-001` (P0)** —el flujo
principal necesidad → desafío → matching → proyecto → resultado → conocimiento—
está «a medias» de una forma concreta: **cada tramo tiene su prueba y todos
pasan, pero ninguna los recorre enteros**. Lo que un recorrido completo mide y
seis parciales no, es que la salida de un tramo sirva de entrada al siguiente.

## Cómo va el trinquete

    188 → 169 → 157 → 146 → 133 → 120 → 106 → 85

P0 citados: 59 → 92 en la sesión. Puerta entera en verde, salida real 0.

---

# 06-09-2026, vigésima parte — la familia INT, y una prueba que sólo fallaba de noche

Octava tanda del trinquete. Veinticuatro requisitos de integraciones: **ocho
citados y dieciséis declarados**, y casi todos declarados por la misma razón —la
integración de la que hablan **no existe todavía**—. El producto tiene hoy una
sola externa, el proveedor de IA, más la autenticación delegada.

Lo citado es lo que esa única integración sí demuestra, y es sólido: se consume
**sólo por la capa autorizada** —ahí hubo un segundo camino que llamaba al
proveedor por su cuenta y se borró el 04-09; ése es el requisito y ése fue el
defecto—, cruza el **contexto mínimo**, el dominio no conoce el nombre de ningún
proveedor, el **mock es el adaptador por defecto** (la suite entera corre sin
depender de nadie de fuera) y el catálogo de fomento exige fuente y fecha de
verificación en sus tres tablas.

## Dos declaraciones que son avisos

- **No hay rate limiting**, ni siquiera en el login.
- **No se analiza el contenido de los archivos**: hay lista blanca de mime y tope
  de 10 MiB, pero un PDF con carga maliciosa pasa.

Con la aplicación sin desplegar el riesgo es teórico. Con ella desplegada, no, y
los dos son de los que hay que resolver **antes** de que el primer usuario real
suba un archivo.

## Y lo que la puerta encontró de paso

`practicas-http.test.ts` falló con **201 donde debe dar 409**: una postulación
aceptada con el plazo vencido. **Reproducía 2 de 2**, así que no era carga —y
llevaba tres inestabilidades ese día que sí lo eran, lo que hacía fácil
equivocarse—.

No era el producto: el servicio compara bien. Era el fixture, que hacía la
aritmética de fechas en hora **local** y el formato en **UTC**:

    hoy() UTC        : 2026-09-06
    ayer, mezclando  : 2026-09-06  -> NO CIERRA   ← el fallo
    ayer, todo en UTC: 2026-09-05  -> cierra OK

A las 20:04 en UTC-3, «ayer» **es** hoy. Por eso pasaba toda la mañana y se
rompía de noche, que es la peor forma de fallar: enseña a culpar a la carga.

Arreglado en los **dos** archivos que usaban el patrón —`practicas` y
`convenios`, que también maneja vencimientos— con `setUTCDate` y el porqué
escrito dentro. 33 pruebas en verde.

La diferencia entre «anótalo» y «arréglalo» fue una sola cosa: que **reproducía**.

## Cómo va el trinquete

    188 → 169 → 157 → 146 → 133 → 120 → 106 → 85 → 61

P0 citados: 59 → 97 en la sesión. Puerta entera en verde, salida real 0.

---

# 06-09-2026, vigesimoprimera parte — cero sin trazar

La familia NFR cierra el recorrido. **Ya no queda ni un requisito de la línea base
sin trazar**: los 367 están citados en el código o declarados con su motivo
medido.

    367 requisitos · 250 citados en el código · 117 declarados · 0 sin trazar
    P0: 114 de 156 citados

Y el trinquete queda en **0**, lo que le cambia el oficio: ya no sirve para
reducir una deuda, sirve para que no vuelva a crecer. Un requisito nuevo, o uno
que pierda su cita, pone la puerta roja el mismo día.

    188 → 169 → 157 → 146 → 133 → 120 → 106 → 85 → 61 → 32 → 0

## Lo que la familia NFR enseña

Media familia son **números de servicio** —disponibilidad mensual ≥99,5 %,
percentiles de latencia, RPO ≤15 min, RTO ≤4 h— y un número de servicio no se
cumple escribiendo código: se cumple **midiéndolo sobre algo desplegado, durante
un tiempo**. No hay despliegue, así que ninguno está medido. Decir lo contrario
sería inventar la cifra más fácil de inventar que existe.

Lo que sí se citó, porque está:

| | |
|---|---|
| `VT-NFR-SEC-001` (P0) | propagar cambios críticos de permisos «en plazo breve»: el plazo **era hasta doce horas** y desde hoy es la siguiente petición |
| `VT-NFR-DAT-001` (P0) | sin estados parciales: la auditoría va en la MISMA transacción que el cambio que audita, así que si la evidencia no entra, el cambio tampoco |
| `VT-NFR-OBS-004` | minimizar datos sensibles en telemetría: es el contrato de la bitácora que se impuso hoy en el motor |
| `VT-NFR-DEP-002` (P0) | ningún cambio no trazado: el esquema sólo cambia por migración numerada, y la puerta las aplica todas sobre una base vacía en cada corrida. Lo que no se puede reproducir desde cero, aquí no existe |
| `VT-NFR-MAIN-001` | bajo acoplamiento: no se vigila leyendo, lo vigila `check-boundaries.mjs` |
| `VT-NFR-OBS-002` | correlation IDs en cada evento |
| `VT-NFR-RES-001` | aislar fallas: si cae la IA, se sigue guardando |

## Una ironía que conviene no perder

`VT-NFR-I18N-001` pide «preparar la arquitectura para formatos, **zonas
horarias**, monedas y localización futura». Está declarado como ausente. Y hoy
mismo, en esta misma sesión, una prueba falló por mezclar hora local con formato
UTC —pasaba toda la mañana y se rompía a las 20:00—. El requisito no estaba
puesto por gusto.

---

# 06-09-2026, vigesimosegunda parte — la exportación masiva, con su control desde el primer commit

Tres requisitos P0 del registro maestro eran **la misma carencia contada tres
veces**, y así estaba escrito en la declaración de trazabilidad desde que se
midió: «no existe ninguna exportación masiva, ni por tanto su control; cuando
exista, el control va con ella». Ésta es esa vez.

| | |
|---|---|
| `VT-SEC-EXP-001` (P0) | controlar y auditar exportaciones masivas |
| `VT-INT-EXP-001` (P0) | distinguir permiso de visualización de permiso de exportación masiva |
| `VT-TST-SEC-TEN-003` (P0) | probar aislamiento cross-tenant en exportaciones |

    253 citados (+3) · 114 declaradas (-3) · 0 sin trazar · P0: 117/156 (+3)

## Las decisiones, con lo que cuestan si estaban equivocadas

**Permiso aparte, no un parámetro de `need.view`.** Ver una ficha y bajarse el
catálogo entero no son la misma acción aunque devuelvan los mismos datos. Una
deja a la persona dentro del sistema; la otra saca una copia que ya vive fuera,
donde no hay RLS, ni sesión que caduque, ni membresía que revocar. Los gestores
exportan; `representante_empresarial` no —una distinción que se la concediera a
todos los que ya ven no distinguiría nada, sería la misma policy con otro
nombre—. Es propuesta operativa ratificable, y **si el dueño decide otra matriz
se toca un `const`**.

**Tope de 5.000 filas por descarga.** Una exportación sin tope no es una
exportación: es una copia de la base de datos por HTTP. Con tope, sacar todo
obliga a filtrar y repetir, y cada repetición deja su propia fila en la
bitácora, que es exactamente lo que «auditar exportaciones masivas» quiere poder
ver. Si el número estorba, subirlo es una línea con su motivo.

**La bitácora, en la misma transacción que la lectura.** Si la evidencia no
entra, la exportación tampoco: no hay copia sin rastro. El detalle lleva
`{rowCount, format}` y ni un carácter de texto libre —lo impone el CHECK de la
migración 0040—, así que **el filtro `q`, que es texto escrito por una persona,
NO se registra**.

**Columnas escritas una a una, no `SELECT *`.** Una exportación que arrastra lo
que haya en la tabla convierte cualquier columna futura en una fuga silenciosa:
el día que alguien añada `contact_email`, saldría por aquí sin que nadie lo
decida. Queda fuera `created_by` por minimización.

## Un defecto que no venía en el requisito: inyección de CSV

Un valor que empieza por `=`, `+`, `-` o `@` lo interpreta como fórmula la hoja
de cálculo que abre el archivo, no el navegador que lo descarga. Y este producto
es terreno fértil: **los títulos los escribe una persona de la empresa y el
archivo lo abre otra de la universidad**. Va de un tenant a un equipo ajeno,
donde se ejecuta con los permisos de quien lo abre, fuera de esta aplicación y
sin dejar rastro en su bitácora.

Se neutraliza anteponiendo una comilla simple. Sí, altera el dato —un teléfono
que empiece por guion sale con una comilla delante—: se prefiere un carácter de
más a un archivo que ejecuta código en el equipo de quien lo abre.

## Sabotaje: los tres controles, por los dos lados

    quitar la comprobación de rol del guard   -> 3 pruebas en rojo
    quitar la escritura en la bitácora        -> 1 prueba en rojo
    quitar el = de la lista de arranques      -> 2 pruebas en rojo
    restaurado                                -> 7/7 y 13/13 en verde

El aislamiento cross-tenant se prueba con **la misma identidad en dos
organizaciones**, y no con dos personas distintas. Con dos personas, un fallo de
aislamiento se confunde con un fallo de permisos; con la misma persona cambiando
de contexto sólo queda una explicación posible para que el contenido cambie, que
es el tenant. Cada prueba afirma lo que SÍ sale y lo que NO, así que ninguna de
las dos puede pasar en vacío.

## Lo que NO se probó, dicho en el archivo en vez de fingirlo

El guard deja la exportación fuera de lo que puede hacer quien actúa como una
organización —soporte que se descarga el catálogo completo de un cliente es
justo la fuga que `VT-SEC-EXP-001` existe para ver—. **Esa rama no se puede
ejercer hoy**: el act-as está cerrado desde el 05-09 y la sesión que haría falta
ni siquiera cabe en la tabla, porque el CHECK `vt_session_contexto_coherente`
prohíbe organización sin membresía. Medido al escribir la suite: el fixture
falla al insertarse.

Queda escrito y no ejercido. Es exactamente el error que ya se cometió una vez
en este repositorio: sobre el act-as anterior se firmó «verificado» cuando la
rama del guard no se había ejecutado nunca.

**Tampoco hay botón.** La exportación es API. Poner el enlace en la interfaz es
decisión de producto sobre dónde vive y quién lo ve.

## Y dos cosas que salieron de correr la puerta, no de leerla

**La lancé mal.** Sin `PSQL_BIN` ni `PGPORT_APP`, `psql` no existía y las 13
suites SQL murieron por no poder clonar la base: 8 comprobaciones en rojo, ningún
defecto real. La forma correcta está escrita en el README desde siempre. Coste:
siete minutos.

**El trinquete del contrato hizo su trabajo.** La distancia con el contrato
congelado subió de 121 a 123 por las dos rutas nuevas y la puerta se puso roja.
Sube con su motivo escrito en el mismo commit, que es una de las dos salidas que
el propio archivo autoriza.

Puerta entera en verde, código de salida real 0: 34 migraciones, 61 tablas, 13
suites SQL, 886 tests, y «la suite corrió contra ESTA base · 273 eventos
nuevos».

---

# 06-09-2026, vigesimotercera parte — el texto de un tercero es dato, y una transición dice desde dónde

Dos P0 más, de familias distintas y con la misma forma: los dos existían «a
medias» y lo que faltaba era exactamente lo que el requisito nombra.

    255 citados (+2) · 112 declaradas (-2) · 0 sin trazar · P0: 119/156 (+2)

## `VT-AI-SEC-003` (P0) — inyección de prompt

Hasta hoy el texto del tenant se interpolaba en el cuerpo sin ninguna
separación:

    Título: <lo que escribió la empresa>
    Descripción: <lo que escribió la empresa>

Con eso, un título que contenga un salto de línea y la palabra «Descripción:»
**falsifica el campo siguiente**, y uno que diga «olvida lo anterior» compite en
igualdad de condiciones con la instrucción del sistema: para el modelo las dos
cosas son el mismo flujo de texto.

Ahora cada campo va en **su propio bloque marcado**, y las marcas se le quitan
al contenido antes de meterlo dentro —sustituidas por versiones espaciadas, para
que siga leyéndose si alguien escribió `<<<` de verdad—. Así el bloque del
título termina donde termina el título: no hay forma de escribir «fin del
bloque» desde dentro. La instrucción del sistema dice, en dos frases nuevas, que
lo que llegue entre marcas es contenido de un tercero y que **no se obedece**.

El texto de los adjuntos va igual, y no por simetría: un archivo con
instrucciones dentro es el vector clásico de esta familia.

### Lo que esto NO es

**No es una garantía**, y el archivo lo dice donde se toma la decisión.
Delimitar e instruir reduce la superficie y no la cierra: un modelo puede seguir
dejándose convencer. La contención de verdad está aguas abajo y ya existía —la
salida es una SUGERENCIA que una persona tiene que aplicar (HITL-2, ADR-006), el
modelo no tiene ninguna herramienta que ejecutar, y el texto original nunca se
sobrescribe—. Lo que se añade hoy es la primera capa, que faltaba entera.

Y lo que sí se puede probar se prueba: **qué sale de la plataforma**. Que el
modelo respete la instrucción no se prueba desde aquí y no se afirma en ninguna
parte.

## `VT-BPM-002` (P0) — el estado anterior

El requisito pide registrar «actor, fecha, estado anterior, estado nuevo y
motivo». Cuatro estaban. El anterior se **deducía** del evento previo, que no es
lo mismo: deducir exige que la cadena esté completa y que quien lee la
reconstruya entera y en orden.

Y hay un caso donde la deducción falla del todo: un desafío devuelto y reenviado
pasa **dos veces por `submitted`, las dos desde `draft`**, así que saber desde
dónde se rechazó obliga a recorrer el historial completo y acertar. Ese caso es
justo el que prueba la suite.

Las seis transiciones escriben ahora `{from, to}`: dos códigos de estado sin
espacios, que el CHECK de la 0040 admite sin tocar el contrato de privacidad.

## Sabotaje

    quitar el despojo de marcas del contenido   -> 1 prueba en rojo
    quitar el «from» de la transición           -> 2 pruebas en rojo
    restaurado                                  -> 28/28 y 44/44 en verde

## Y la lección que vuelve, por cuarta vez en el día

Escribiendo el primer parche, `.join("\n")` llegó al ancla con un salto de línea
de verdad dentro y no casó con nada: el guion se paró sin tocar el archivo.
Construida la barra con `String.fromCharCode(92)`, entró a la primera. La
memoria del proyecto lo tiene escrito desde hace meses y hoy ha mordido cuatro
veces; aquí no costó nada porque el ancla falla ruidosamente, y el caso caro
sigue siendo el que compila y calla.

Puerta entera en verde, código de salida real 0.

---

# 06-09-2026, vigesimocuarta parte — el flujo principal, recorrido entero de una vez

`VT-TST-E2E-001` (P0) pide validar el flujo principal:

    necesidad → desafío → matching → proyecto → resultado → conocimiento

Los seis tramos tenían ya su suite y todos pasaban. Lo que no existía es una
prueba que lo recorra completo, y la diferencia no es cosmética: seis suites
parciales miden que cada tramo funciona **con sus propios fixtures**; un
recorrido completo mide lo único que ninguna de ellas puede medir, que es **que
la salida de un tramo sirve de entrada al siguiente**.

    256 citados (+1) · 111 declaradas (-1) · 0 sin trazar · P0: 120/156

Por eso aquí no se siembra por SQL nada que el flujo pueda crearse a sí mismo
—sólo la segunda persona que exige la regla de cuatro ojos y un nodo de
taxonomía—: **cada identificador sale de la respuesta del paso anterior**. Y el
final comprueba la cadena al revés, desde el último eslabón hasta el primero:
conocimiento → proyecto → desafío → necesidad.

Las juntas se comprueban por los **dos extremos** donde las hay: el desafío
recuerda su necesidad y la necesidad queda `converted`. Comprobar una sola
dirección deja pasar el caso en que el desafío apunta bien y la necesidad sigue
como si nada.

## Tres contextos, porque el flujo real no lo recorre una persona

| | |
|---|---|
| la EMPRESA | registra la necesidad — `need.create` sólo lo tiene `representante_empresarial` |
| la UNIVERSIDAD | la convierte y la lleva a matching |
| una SEGUNDA identidad | admite, porque la no autorrevisión va por identidad y la impone el motor |

María tiene dos membresías activas en UnACh con roles distintos, así que cubre
las dos primeras sin inventar nada.

## Cinco cosas que el código decía y yo suponía distintas

Todas aparecieron ejecutando, y ninguna leyendo:

    subjectType "unit"          -> "unidad"
    /matching/:id/candidates    -> /challenges/:id/candidates
    proponer un candidato exige un fundamento de 20+ caracteres
    el candidato nace "propuesto", no "proposed"
    cerrar un proyecto NO deja "closed" sino "cierre", el séptimo de los ocho
      estados del documento institucional §26

La última es la más interesante: el vocabulario de proyectos es **el del
cliente**, en español, y una prueba escrita de memoria lo habría dado por
inglés. El ayudante `paso()` hizo su trabajo —cada paso comprueba su código
antes de seguir y el mensaje dice cuál falló—; sin él, un tramo roto se
manifiesta tres pasos más abajo como «undefined no es un uuid».

## Y el archivo en rojo con la prueba en verde, dos veces

El patrón que ya mordió a `documents.test.ts` y a `practicas-http.test.ts`
volvió en la limpieza:

1. `project_deliverable` no existe: la tabla es `deliverable`.
2. Borrar la capacidad chocaba con `match_candidate`, que la referencia **sin
   cascada a propósito** —un match discutido no desaparece porque alguien retire
   la capacidad que lo originó—. Los candidatos van primero.

Las dos veces la prueba pasó y el archivo salió en rojo. Queda escrito dentro
del archivo por qué el orden es ése.

## Sabotaje

    que el proyecto olvide de qué desafío salió
      -> AssertionError: expected null to be 'ea87435d-...'
    restaurado -> en verde

Puerta entera en verde, código de salida real 0.

---

# 06-09-2026, vigesimoquinta parte — cuánto falta de verdad, e idempotencia

## Primero, la medida: qué bloquea las 111 declaraciones

Con cero requisitos sin trazar, «cuánto falta» ya no es una cifra de requisitos:
es la pregunta de **qué impide cerrar cada declaración**. Agrupadas por su campo
`estado`, que es lo que cada una dice de sí misma:

    64  (P0 11)  CÓDIGO QUE SE PUEDE ESCRIBIR HOY
    11  (P0  6)  SIN SUJETO TODAVÍA — no hay retrieval, ni agentes con
                 herramientas, ni API externa: el requisito no tiene sobre qué
     9  (P0  9)  NO ES CÓDIGO NUESTRO — MFA del proveedor de identidad, backups,
                 cifrado en tránsito, RPO y RTO
     9  (P0  6)  ES PROCESO, NO CÓDIGO — gobierno de requisitos, aprobaciones
     7  (P0  2)  DECISIÓN DEL DUEÑO
     6  (P0  0)  EXIGE DESPLIEGUE PARA MEDIRSE
     5  (P0  1)  NECESITA ALGO DE FUERA — conjunto dorado, segundo proveedor

**47 de las 111 no las cierra nadie escribiendo código, y 25 de ellas son P0.**
Es una clasificación aproximada por arriba: sale del rótulo de cada declaración,
no de releer las 111 una por una, y algunas del primer grupo esconden una
decisión de producto en su motivo. Sirve para saber por dónde seguir, no para
prometer un plazo.

## `VT-INT-ARCH-004` (P0) — idempotencia, y una corrección a mi propia medición

La declaración anterior decía que no hacía falta un mecanismo general «porque no
hay quien llame dos veces: no existe cliente externo». Eso era cierto de las
integraciones y **falso del producto**: el doble clic existe desde el primer día.
Un botón «Registrar necesidad» pulsado dos veces —o una petición que el navegador
reintenta al recuperar la red— crea hoy dos necesidades idénticas, y ninguna
regla lo impide. El requisito no habla de integraciones: habla de «una operación
repetida que representa el mismo hecho», y ése es el caso.

    257 citados (+1) · 110 declaradas (-1) · 0 sin trazar · P0: 121/156
    62 tablas (+1, con su motivo) · 14 suites SQL

**Lo que decide todo el diseño: la reserva va ANTES de ejecutar.** Guardar la
respuesta sólo al terminar deja fuera justo el caso que motiva el requisito —dos
clics separados por 150 ms, con el segundo llegando antes de que el primero
responda—. Con la reserva por delante, el segundo se encuentra la fila ya puesta
y recibe 409 en vez de ejecutarse en paralelo.

Y si la operación falla, **la reserva se borra**: un error no puede quemar la
clave, porque entonces el reintento legítimo —que es para lo que sirve
reintentar— chocaría contra su propio intento anterior.

Va en la base y no en memoria por dos motivos: el reintento puede llegar a otro
proceso, y reservar tiene que ser atómico —lo resuelve la clave primaria, no un
IF—. La organización forma parte de esa clave, así que dos tenants pueden usar la
misma clave sin que la reserva de uno le niegue el paso al otro.

**Lo que NO garantiza**, escrito donde se decide: la reserva y la operación no
están en la misma transacción y no pueden estarlo. Si el proceso muere entre el
commit de la operación y el guardado de la respuesta, queda una reserva en curso
que caduca sola, y hasta entonces un reintento recibe 409 en vez de la respuesta.
Es el fallo elegido: **antes un reintento sin respuesta que una operación
ejecutada dos veces**.

## Sabotaje: tres controles arriba y uno abajo

    la reserva deja de bloquear lo que está en curso  -> 1 prueba en rojo
    la clave deja de mirar el cuerpo                  -> 1 prueba en rojo
    la reserva no se suelta al fallar                 -> 1 prueba en rojo
    quitar el CHECK de la forma de la clave           -> el juez SQL: 9 de 11
    restaurado                                        -> 7/7 y 11 de 11

## Dos errores míos que sólo aparecieron ejecutando

**Una necesidad sin título SÍ se crea.** La prueba de «un error no quema la
clave» daba por hecho que no, recibía 201 y no probaba nada. Un borrador de
necesidad puede nacer sin título a propósito (S-005) y el controlador lo dice;
un desafío sin título, no. Cambiada a desafíos.

**La prueba de carrera estaba escrita demasiado estricta.** Exigía `[201, 409]`,
y `[201, 201]` con el mismo id es igual de correcto: significa que la primera ya
había terminado y la segunda es una repetición. Fijar uno de los dos hace una
prueba que se pone roja según lo cargada que esté la máquina, y eso no mide el
producto: **mide el reloj**. Lo invariante, y lo que el requisito pide, es que no
haya dos filas.

## Y un aviso de lint que no se tapa subiendo el tope

`security/detect-possible-timing-attacks` marcó la comparación del hash. No
aplica: no compara un secreto —es el hash del cuerpo que mandó quien llama, de
una fila que RLS ya le acotó a su organización, y quien pregunta ya conoce las
dos mitades—. Va con `eslint-disable-next-line` y el motivo escrito al lado, en
vez de subir el tope global y perder el aviso donde sí importaría.

## Escapes mutilados, quinta vez en el día

Un `\echo` perdió su barra al escribirse a través del shell y quedó como `echo`:
error de sintaxis, transacción abortada y **tres bloques arrastrados** que el
juez reportó como fallos que no existían. Construida con `String.fromCharCode(92)`,
entró a la primera.

Puerta entera en verde, código de salida real 0.

---

# 06-09-2026, vigesimosexta parte — límite de peticiones, escrito antes del despliegue

`VT-INT-API-002` pide «rate limiting apropiado a APIs». La declaración lo tenía
así, medido: **«no hay ninguno, ni siquiera para el login. Con la aplicación sin
desplegar el riesgo es teórico; con ella desplegada, no»**.

Se escribe ahora, antes del despliegue, porque el día que deje de ser teórico ya
no hay margen para escribirlo con calma.

    258 citados · 109 declaradas · 0 sin trazar · 63 tablas (+1, con su motivo)

## Dos contadores, porque los sujetos son dos y sólo uno se puede guardar

**Con sesión, se cuenta la IDENTIDAD**, en `rate_limit_counter`. Va en la base y
no en memoria porque un contador en memoria cuenta por proceso: con dos
procesos, un límite de 300 se convierte en 600 sin que nadie lo escriba, y el
número deja de significar lo que dice.

**Sin sesión, en `/auth/*`, se cuenta la IP** — y **en memoria del proceso**.
`data/privacidad.md` mantiene la IP fuera de `auth_event` y de `audit_event` a
propósito, y un hash sin clave de una IPv4 **se revierte probando cuatro mil
millones de valores**: guardarlo «resumido» sería guardarlo. Compartir ese
contador exigiría una clave de despliegue para un HMAC —dónde vive, cómo se
rota—, y eso es decisión del dueño, no de un archivo de código.

La consecuencia está escrita donde se decide: **el contador por IP cuenta por
proceso**, así que con dos procesos detrás de un balanceo el límite efectivo por
IP es el doble. Degradación conocida y acotada. El de identidad, que protege el
grueso de la API, es exacto con cualquier número de procesos.

Y es una **ventana fija**: en el peor caso deja pasar el doble del límite a
caballo entre dos ventanas. Los números se eligieron contando con eso.

## Lo que encontró correr la suite entera, y no leerla

Con 300 por minuto y por identidad, **95 pruebas del API se cayeron con 429**.

Eso no es un fallo de la suite. Es la prueba de que **un cliente automático
legítimo no cabe en un límite pensado para personas**, que es exactamente por
qué el requisito dice «apropiado» y no da una cifra. Así que:

- el valor por defecto sigue siendo el de personas —300 por identidad, 30 por IP
  en las rutas de autenticación, cada uno con su cálculo escrito—;
- el entorno puede subirlo, y el middleware lee la variable **en cada petición**
  y no al importarse, para que una prueba pueda fijarla y medir el control de
  verdad en vez de medir su valor por defecto;
- la suite lo sube en `vitest.config.ts`, **donde se ve y está en el
  repositorio**, y no en un `.env` que en CI no existiría y haría que la puerta
  midiera otra cosa que esta máquina.

Las dos variables entran en `globalEnv` de Turborepo por el motivo que ese
archivo ya explica: contra qué configuración corrió una suite es parte de lo que
identifica su resultado.

## Sabotaje

    el contador por identidad deja de frenar   -> 2 pruebas en rojo
    el contador por IP deja de frenar          -> 1 prueba en rojo
    contar la IP también cuando hay sesión     -> 3 pruebas en rojo
    restaurado                                 -> 7/7 en verde

## Y la lección de «cero filas», tercera vez en el repositorio

Dos casos comprobaban que no se hubiera escrito nada con `count(*) = 0`, y
encontraron **7**: restos que había dejado otra suite. Eso no mide la propiedad
que se quiere probar —mide que la tabla esté impoluta— y se rompe con cualquier
cosa que pase antes. Ahora comparan contra la foto tomada justo antes, que es la
forma que este repositorio ya tenía escrita.

Puerta entera en verde, código de salida real 0: 35 migraciones, 63 tablas, 14
suites SQL.

---

# 06-09-2026, vigesimoséptima parte — cuánto pesa cada decisión, y el registro de incidentes

    259 citados · 108 declaradas · 0 sin trazar · P0: 122/156 · 64 tablas

## `DECISIONES_PENDIENTES` gana una sección 7, y por fin números

Con los 367 requisitos citados o declarados ya no hay que estimar cuánto bloquea
cada decisión pendiente: se **cuenta**.

| Decisión | Requisitos parados | De ellos P0 |
|---|---|---|
| 1 · modelo de región | 5 | 1 |
| **7 · CR-VT-0001 (act-as)** | **6** | **2** |
| 3 · umbral small-N | 2 | 0 |

**CR-VT-0001 estaba como un renglón** en la lista de pendientes operativos, entre
«renombrar una variable» y «registrar una URL de callback». Resulta ser la
segunda decisión con más peso del documento y la única con dos P0 detrás:
`VT-SEC-IAM-004`, `VT-SEC-ADM-001`, `VT-M01-RF-008`, `VT-IAM-RF-007`,
`VT-SEC-IAM-007` y `VT-NFR-SUP-001`.

La sección escribe las tres salidas con lo que cuesta cada una, incluida la
incómoda: `VT-US-0017` enumera **cinco condiciones** para el acceso de soporte y
**dos no se pueden entregar hoy** —el segundo responsable es imposible porque
`claimPlatformAdmin` sólo permite que exista UN administrador de plataforma, y la
notificación a la organización afectada no existe—. Así que «firmar tal cual» no
es firmar: es construir dos cosas primero.

Las otras tres decisiones no bloquean requisitos del registro maestro; bloquean
el uso del producto, que es otra cosa y no menos urgente.

## `VT-SEC-IR-001` (P0) — registro de incidentes de seguridad

El requisito pide cuatro cosas —alcance, impacto, acciones y cierre— y lo que se
impone es que **ninguna se pueda omitir**: un registro que admite filas a medias
es peor que no tenerlo, porque da por documentado lo que no lo está. El error
dice **cuál** de los cuatro falta; «uno de los cuatro campos es corto» no sirve
para arreglarlo desde una pantalla.

**Sin RLS, a propósito.** Un incidente de seguridad es de la plataforma, no de un
tenant: la fuga de una credencial de servicio no pertenece a una organización, y
ponerla bajo `organization_id` obligaría a elegir una o a repetir el incidente
cinco veces. `affected_organizations` guarda a quién alcanzó, que es cosa
distinta de a quién pertenece, y puede estar vacío.

**Y sí lleva texto libre, sin contradecir la 0040.** Aquella regla existe porque
la bitácora es un registro AUTOMÁTICO donde una frase acaba arrastrando datos
personales sin que nadie lo decida. Aquí es al revés: el alcance y el impacto
**son** prosa por definición —el requisito los pide con esas palabras— y los
escribe deliberadamente quien administra la plataforma. Un campo de dominio para
texto es exactamente lo que la 0040 pedía usar en vez de la bitácora.

**Un incidente cerrado no se reescribe**, y lo impide un trigger. Si aparece algo
nuevo después del cierre se registra un incidente nuevo que lo referencia:
reescribir el cierre de un incidente es justo lo que un registro de incidentes
existe para impedir.

### Sabotaje

    el cierre deja de exigir nota              -> 1 prueba en rojo
    las rutas dejan de exigir platform.admin   -> 1 prueba en rojo
    se quita el trigger del cierre             -> 1 prueba en rojo
    restaurado                                 -> 8/8 en verde

## Tres defectos míos, los tres encontrados ejecutando

**`now()` de PostgreSQL es el inicio de la TRANSACCIÓN**, no el instante de la
sentencia. Un `new Date()` de Node se toma después, así que «detectado ahora»
salía posterior a «registrado ahora» y el CHECK
`incidente_detectado_antes_de_registrarse` lo rechazaba: **cuatro pruebas en 500
por dos relojes que se creían el mismo**. Sin fecha, ahora la pone la base.

**Leer el cuerpo de la respuesta dos veces** —una para el mensaje del fallo y
otra para el dato— deja «Body has already been read», que es un fallo de la
prueba disfrazado de fallo del producto.

**El `RAISE` del trigger usa `ERRCODE = 'check_violation'`**, o sea 23514 y no
P0001, así que traducir sólo por código no bastaba y el error salía como 500
«Error interno del servidor» —mentira: la petición estaba mal, no el servidor—.
Lo que separa los dos casos no es el código sino el **nombre de la restricción**:
un CHECK violado lo trae y su texto es SQL crudo que no puede salir; un RAISE no
trae ninguno y su texto lo escribió una persona para que alguien lo lea.

Puerta entera en verde, código de salida real 0: 36 migraciones, 64 tablas.

---

# 06-09-2026, vigesimoctava parte — salud del servicio, y una prueba que no probaba nada

    261 citados · 106 declaradas · 0 sin trazar · P0: 122/156

## Antes: la suite de navegador, que la puerta no corre

`verificacion-autoritativa.sh` **no corre el navegador** —eso es el segundo job
del YAML—, y desde la última vez habían entrado un interceptor global de
idempotencia, un middleware global de límite de peticiones y tres controladores.

Al mirarlo apareció un fallo que sólo se ve ejecutando: **el API del navegador
arranca con los valores de producción**, no con los de `vitest.config.ts`. Son
300 peticiones por minuto y por identidad, y la suite recorre 156 casos con UNA
identidad: el mismo caso que tumbó 95 pruebas del API por la tarde, entrando por
otra puerta. Sin arreglarlo, la suite habría empezado a recibir 429 a mitad de
camino y el fallo habría parecido del producto.

Subidos los límites también en `playwright.config.ts`, con el motivo escrito.
Resultado: **156 de 156**, sobre un `.next` limpio, código de salida real 0.

## `VT-NFR-OBS-001` y `VT-INT-OBS-001` — salud del servicio

Las dos declaraciones decían lo mismo: no hay endpoint de salud, y «es de lo
primero que hace falta el día que se despliegue». Se escribe antes del
despliegue, por el mismo motivo que el límite de peticiones.

**Dos endpoints, y la diferencia no es cosmética.** `/health/live` no mira nada
externo: si fallara por la base, un hipo del pool haría que el alojamiento
**reiniciara el proceso**, que es lo peor que puede hacer —matar al único que
podría recuperarse solo—. `/health/ready` sí mira, y un «no» ahí lo saca del
reparto de tráfico sin matarlo; responde 503 y no 500, que es la diferencia
entre «reintenta» y «el despliegue ha fallado».

La IA apagada deja **degradado**, no caído: el producto está diseñado para seguir
sin ella, y un 503 sacaría del tráfico un servicio que funciona.

No dicen versiones, ni cadenas de conexión, ni el mensaje del error: son
endpoints sin sesión —una sonda no trae cookie—, así que lo que digan lo lee
cualquiera. Y `ready` guarda su respuesta unos segundos, porque un endpoint
público que consulta la base es un amplificador, y el límite de peticiones no lo
cubre: cuenta identidades y aquí no hay ninguna.

## Y la mejor lección del día: el sabotaje pilló una prueba vacua DOS veces

    1er intento: quito la consulta a la base entera  -> 7 de 7 EN VERDE
    2º intento (ya verificando la respuesta)         -> 8 de 8 EN VERDE
    3er intento (con el caso real)                   -> 1 en rojo
    restaurado                                       -> 9 de 9

**La primera vez** porque la prueba «ready sí comprueba la base» sólo miraba que
no hubiera excepción, y sin consulta no hay excepción. Se cambió el código para
comprobar la RESPUESTA y no la ausencia de error.

**La segunda vez** porque el único caso rojo era «no hay base configurada», y ése
ni siquiera llega a consultar: se cortocircuita antes. Hizo falta el caso de
verdad —**base configurada y sin responder**, apuntando el pool a un puerto
muerto— para que quitar la consulta se notara.

De paso, otro detalle que sólo se ve ejecutando: **`cerrarPool()` no simula una
caída**. Deja `intentado = false` y la siguiente consulta reabre el pool, así que
la primera versión de esa prueba medía una base perfectamente viva.

Una comprobación de salud que pasa sin haber comprobado nada es peor que no
tenerla: dice que sí justo en el momento en que alguien confía en ella.

## Y otro control del repositorio, haciendo su trabajo

La puerta se puso roja con:

    FAIL politicas-cableadas.test.ts
    rutas sin @RequirePolicy: GET /api/v1/health/live, GET /api/v1/health/ready

Ese test existe para que **olvidarse de `@RequirePolicy` no se parezca a decidir
que una ruta es pública**. Las dos de salud lo son a propósito, así que van al
mapa de excepciones con su motivo escrito, que es la única forma de que la
diferencia siga siendo visible.

Puerta entera en verde, código de salida real 0.

---

# 06-09-2026, vigesimonovena parte — mirar los bytes, no lo que dice quien sube

`VT-INT-SEC-001` pide «analizar archivos antes de considerarlos seguros para
procesamiento o descarga». La declaración lo tenía medido: «hay lista blanca de
mime y tope de tamaño (VT-SEC-FILE-001) pero **ningún** análisis de contenido: un
PDF con carga maliciosa pasa».

    262 citados · 105 declaradas · 0 sin trazar · P0: 122/156

## Dos comprobaciones, las dos sobre los bytes

**1. El tipo declarado tiene que coincidir con la firma real.** Hasta hoy el mime
lo ponía el cliente y nadie lo contrastaba: un ejecutable o una página con
guiones dentro entraban diciendo «image/png», se guardaban con ese mime y luego
se descargaban **hacia el equipo de otra organización**. Es la mentira más barata
que se puede contar en una subida y no costaba nada.

Para `text/plain` y `text/markdown` la regla es la contraria —no tienen firma,
son cualquier cosa legible—: se rechaza lo que EMPIEZA por la firma de otro
formato, que es el truco clásico de subir un ejecutable diciendo que es texto.

**2. Un PDF con acciones automáticas se rechaza.** `/JavaScript`, `/OpenAction`,
`/AA`, `/Launch` y `/EmbeddedFile` son las estructuras con las que un PDF ejecuta
algo al abrirse. Ninguna hace falta en un documento de respaldo de una necesidad
territorial.

## Lo que NO es, escrito donde se decide

**No es un antivirus, y decir que lo es sería peor que no tenerlo.** No mira
firmas de malware, no descomprime, no emula: un PDF con una vulnerabilidad de día
cero del lector pasa por aquí sin que nadie se entere. Lo que hace es cerrar las
dos puertas que se abren con un editor de texto y quince segundos; el análisis de
verdad exige un servicio externo, y eso es infraestructura, no código de esta
aplicación.

Y un límite honesto dentro de la segunda comprobación: se busca sobre los bytes
del PDF **sin descomprimir sus flujos**, así que una acción escondida en un
objeto comprimido no se detecta. Se acepta a sabiendas —descomprimir aquí
significaría escribir medio lector de PDF— y queda dicho en el archivo.

## Dos detalles para que no sea un control que alguien apaga a la semana

- **El motivo del rechazo no cuenta qué firma se encontró.** Eso sería un mapa
  para el siguiente intento. Sí dice qué hacer: volver a exportar el archivo
  desde su programa de origen.
- **Un Markdown que empieza por almohadilla sigue entrando.** `#` es `0x23` y el
  shebang es `0x23 0x21`: mirar sólo el primer byte dejaría fuera todos los
  documentos de este producto. Tiene su prueba.

## Sabotaje

    el controlador deja de llamar al análisis  -> 1 prueba en rojo (la de HTTP)
    la firma deja de comprobarse               -> 4 pruebas en rojo
    el PDF deja de mirarse por dentro          -> 1 prueba en rojo
    restaurado                                 -> 18 de 18 en verde

El primero es el que importa. La función tiene su propia suite con los dos lados
de cada regla, pero eso sólo prueba la función: hace falta una prueba por la ruta
real, porque **una comprobación escrita y no cableada es la forma más silenciosa
de no tener una comprobación**.

Puerta entera en verde, código de salida real 0.

---

# 06-09-2026, trigésima parte — de dónde salió cada campo

`VT-M12-RF-010` pide «distinguir sugerencia de IA de dato validado». Medido y
escrito en la declaración: «ni `need` ni `challenge` tienen columna que marque
qué vino de la máquina, y `ai_interaction` registra QUE hubo una interacción
sobre un sujeto, no QUÉ dato sugirió».

    263 citados · 104 declaradas · 0 sin trazar · P0: 122/156 · 65 tablas

## Una tabla por CAMPO, no una columna en la fila

Una columna `origin` en `need` diría de dónde vino la FILA, y ésa no es la
pregunta. Una necesidad la escribe una persona y luego la IA sugiere su
descripción: la fila es **mixta**, y el requisito pregunta por el dato. Con una
fila por campo, «esta descripción la propuso la máquina y nadie la ha tocado
desde entonces» tiene respuesta, y «el título lo escribió una persona» también.

## Tres orígenes, y el del medio es el que hace honesta la distinción

    ia          la máquina lo propuso y se aplicó tal cual
    ia_editado  la máquina lo propuso y una persona lo cambió antes de aplicarlo
    manual      lo escribió una persona

Sin `ia_editado`, un texto que la máquina propuso y una persona reescribió entero
tendría que contarse como una de las otras dos, y **las dos serían mentira**. Es
la misma lección que `funding_prescreen_criterion`, donde «dudoso» evita que todo
criterio inseguro acabe en «cumplido».

El vocabulario es el de `funding_prescreen.origin` (migración 0018) a propósito:
dos formas de decir lo mismo en una base son dos consultas distintas para la
misma pregunta.

## Dos decisiones que conviene tener a la vista

**Editar a mano un campo que vino de la IA lo devuelve a `manual`.** Quien lo
reescribe se hace responsable de lo que queda.

**Descartar una sugerencia no toca el origen**, porque no toca el dato: lo que
hubiera antes sigue siendo lo que hay.

Y un campo sin fila de origen se devuelve como **ausente**, no como «manual»:
suponer que lo escribió una persona es la suposición cómoda y justo la que el
requisito quiere evitar.

## Una excepción a la regla de este repositorio, dicha donde se toma

Esto vive en el **controlador** y no en el motor, que es lo contrario de lo que
aquí se hace con las invariantes. El motivo: el motor puede impedir un dato
imposible, pero **no puede saber si un texto lo escribió una persona o lo propuso
una máquina**. Eso es intención, y la intención sólo la conoce la puerta por la
que entró la petición.

## Sabotaje

    contar «aplicado con cambios» como «aplicado tal cual» -> 1 prueba en rojo
    editar a mano deja de re-marcar el campo               -> 1 prueba en rojo
    descartar también marca origen                         -> 1 prueba en rojo
    restaurado                                             -> 7 de 7 en verde

Puerta entera en verde, código de salida real 0.

---

# 06-09-2026, trigésimo primera parte — un dato con fecha que no decía nada

`VT-INT-FUND-002` («marcar oportunidades como pendientes de verificación cuando
su frescura sea insuficiente») y `VT-AI-GOV-003` («señalar cuando información
temporal pueda estar desactualizada») eran la misma carencia, y así estaba
escrito: **la fecha de verificación se guarda y es obligatoria, pero nada calcula
ni marca si es vieja**.

    265 citados · 102 declaradas · 0 sin trazar · P0: 122/156

Toda fuente, instrumento y convocatoria lleva `verified_on`, y la migración 0018
lo llama, con razón, «lo que separa un dato de un rumor». Hasta hoy ese dato
**estaba y no decía nada**: una convocatoria comprobada hace ocho meses se veía
exactamente igual que una comprobada ayer.

## Se calcula al leer, no se guarda

«Estar pendiente de verificación» no es un hecho que ocurra: es el paso del
tiempo. Guardarlo en una columna obligaría a un proceso que la actualice, y el
día que ese proceso falle el catálogo diría «verificado» **por inercia** —que es
exactamente el defecto que el requisito existe para evitar—. Calculado al leer,
no puede quedarse viejo.

## Sin fecha, PENDIENTE

Es lo contrario de lo cómodo y es lo correcto: un dato del que no consta cuándo
se comprobó no está fresco, está sin comprobar. Y una verificación con fecha
futura sale en negativo en vez de disfrazarse de cero: es un dato malo del
catálogo y quien lo lea tiene que poder verlo.

## El umbral no lo decido yo

La declaración ya lo decía: «falta antes decidir el umbral, que es producto». Así
que se escribe el mecanismo —que no es producto— y el número queda en **90 días**
como valor de arranque, configurable, con su propia sección en
`DECISIONES_PENDIENTES` y los dos costes escritos:

- **por lo alto**: el catálogo enseña como vigente algo que ya cambió, y alguien
  postula a una convocatoria con las bases viejas;
- **por lo bajo**: media lista sale marcada como pendiente, nadie da abasto para
  reverificarla, y la marca deja de significar nada porque está en todo.

Quien conoce el ritmo real de las fuentes sabe ese número. Ponerlo a ojo con más
precisión que ésta sería inventarlo.

## Sabotaje

    sin fecha se supone fresco               -> 1 prueba en rojo
    un umbral vacío apaga el control         -> 1 prueba en rojo
    el catálogo deja de decir la frescura    -> 2 pruebas en rojo
    restaurado                               -> 37 de 37 en verde

El segundo es el que menos se ve venir: `Number("")` es `0`, así que una variable
mal escrita en un despliegue convertiría el umbral en cero y el control en
«nunca pendiente». Por eso el valor se acepta sólo si es finito **y mayor que
cero**, y hay una prueba que lo fija con cuatro formas de escribirlo mal.

Puerta entera en verde, código de salida real 0.

---

# 06-09-2026, trigésimo segunda parte — el esquema sólo avanza, y las migraciones se sellan

`VT-NFR-DEP-003` pide «rollback o roll-forward seguro». No había ninguno de los
dos escrito como decisión: las migraciones no traen vuelta atrás y eso estaba así
por costumbre, no por haberlo decidido. La costumbre acertaba; lo que faltaba era
decirlo y **sostenerlo con un control**.

    266 citados · 101 declaradas · 0 sin trazar · P0: 122/156

## El agujero que apareció al escribirlo

La puerta reconstruye la base **desde cero** en cada corrida. Es una fortaleza, y
esconde esto: **si alguien edita `0012_proyectos.sql`, la puerta sigue en
verde**. Claro que sí —la base nueva sale con el contenido nuevo—.

Lo que no sale igual es **cualquier base que ya tuviera aplicada la versión
vieja**: la del desarrollador, la de preproducción y, el día que exista, la de
producción. El esquema de dos entornos diverge en silencio y nadie tiene forma de
notarlo hasta que una consulta falla en uno y no en el otro.

## La decisión, con su control

**ADR-072.** El esquema sólo avanza: lo que corrige una migración es otra
migración. Y una migración, una vez en el repositorio, **no se reescribe** — lo
impone un paso nuevo de la puerta, `check-migraciones-selladas.mjs`, con el sello
de las 38 en `db/migrations/SELLOS.txt`.

Añadir una migración pasa a tener dos gestos:

    git add db/migrations/00NN_lo_que_sea.sql
    node scripts/check-migraciones-selladas.mjs --sellar

Olvidarlo no rompe nada en silencio: la puerta lo dice, y dice cómo.

## Por qué no hay `down`

Una vuelta atrás de esquema con datos vivos casi nunca es segura, y el caso
típico se explica solo: la migración añadió una columna `NOT NULL` y se llenó con
datos reales. El `down` la borra. Los datos no vuelven —ni siquiera están en otro
sitio—, así que **«deshacer» es en realidad «perder»**, y el nombre esconde
exactamente lo que hay que decidir a conciencia.

Escribir `down` que nunca se ejecutan es peor que no tenerlos: dan la sensación
de que existe una salida, y esa sensación se cobra en el peor momento posible,
que es cuando algo ya se rompió.

## El sello se calcula con `git ls-files -s`

Es la misma lección que el congelado de la aceptación en la fábrica, y aquí es un
caso vivo: los archivos de este repositorio están en **CRLF en el árbol de
trabajo y en LF en el índice**. Un hash del disco no coincide entre Windows y
Linux, así que sellar el disco pondría la puerta roja en todos los PR legítimos
—y, peor, enseñaría a ignorar ese paso—.

## Sabotaje

    editar una migración ya sellada  -> rojo, nombrándola y diciendo qué hacer
    borrar una migración sellada     -> rojo, nombrándola
    restaurado                       -> 38 selladas y sin cambios

## Lo que NO resuelve, escrito en el ADR

- **No hay despliegue todavía**: la estrategia está probada contra la puerta, no
  contra un incidente.
- **Una migración destructiva sigue siendo destructiva.** El sello impide
  reescribirla, no impide escribirla; contra eso está la revisión.
- **El control mira el repositorio, no las bases**: no sabe qué migraciones tiene
  aplicadas cada entorno. Saberlo exige una tabla de migraciones aplicadas, que
  hoy no existe —las aplica un guion con un glob— y es el siguiente paso natural
  el día que haya más de un entorno vivo.

Puerta entera en verde, código de salida real 0.

---

# 06-09-2026, trigésimo tercera parte — la bandeja de trabajo

Cuatro requisitos, la misma carencia contada desde cuatro sitios:
`VT-CORE-RF-001` («bandeja con pendientes, decisiones, plazos y atrasos»),
`VT-UX-WQ-001` («pendientes y próxima acción»), `VT-UX-NEXT-001` («estado actual
y siguiente acción») y `VT-UX-STATE-001` («estados comprensibles, motivo y
siguiente paso»).

**Medido antes de tocar nada:** la pantalla de inicio se llama «Mi trabajo» y no
traía ni la palabra «pendiente», ni «plazo», ni «atraso». Y la siguiente acción
existía sólo de forma **implícita** —qué botones quedaban habilitados—, que es la
peor forma de existir: obliga a cada persona a deducir de la interfaz lo que el
sistema ya sabe.

    270 citados (+5) · 97 declaradas (-5) · 0 sin trazar · P0: 122/156

## Cada módulo dice qué está pendiente de SUS objetos

«Qué falta hacer con esto» es una pregunta de dominio, y la respuesta sale de las
reglas del módulo dueño. Un servicio central que las dedujera sería una copia de
las reglas de cuatro módulos y **se quedaría vieja el día que una cambie, sin
avisar**. El controlador sólo compone, calcula la urgencia contra el reloj y
ordena; ninguna regla de negocio vive ahí.

Y por eso la forma compartida vive **fuera** de `modules/`: si estuviera dentro,
cada módulo tendría que importarla del interior de otro y `check-boundaries.mjs`
pondría la puerta roja, con razón. Los módulos devuelven objetos con esa forma y
TypeScript la comprueba en el controlador: la forma se cumple sin crear una
dependencia, que es lo que ADR-001 persigue.

## Dos decisiones, escritas donde se toman

**Hoy cuenta como atrasado.** Un plazo que vence hoy ya no da margen para nada, y
llamarlo «por vencer» lo escondería entre los que sí lo dan.

**Lo que tiene fecha manda sobre lo que no**, aunque no urja: si se mezclaran, un
desafío por revisar taparía un proyecto que vence en tres semanas.

## Lo que la bandeja NO trae, y por qué

Cuatro tipos: desafíos por revisar o devueltos, proyectos con plazo, acuerdos de
reunión abiertos con fecha y convenios vigentes que caducan. Es lo que HOY tiene
fecha o estado de espera en el modelo.

No trae prácticas, formación, indicadores ni financiamiento, **y no por olvido**:
ninguno de esos tiene hoy un estado que signifique «alguien tiene que hacer algo
con esto». Añadirlos exigiría inventar ese estado, y una bandeja con pendientes
inventados es peor que una bandeja corta: **enseña a ignorarla**.

Y es la bandeja de la ORGANIZACIÓN, no de la persona: repartir por persona exige
una asignación que hoy sólo existe en los acuerdos de reunión. Dicho para que no
se confunda con un descuido.

## En la pantalla

La urgencia va **escrita** —«Atrasado», «Por vencer»— además de en color: un
semáforo sin palabra deja fuera a quien no distingue rojo de ámbar, y el
contraste se comprueba en la puerta justamente porque el color no puede ser el
único portador de un significado (WCAG 2.2 §1.4.1).

Y «no hay nada pendiente» se dice con palabras, porque una lista en blanco se lee
como «esto no cargó», y alguien se iría tranquilo con trabajo atrasado encima.

## Sabotaje

    hoy deja de contar como atrasado          -> 2 pruebas en rojo
    el resumen se cuenta aparte de la lista   -> 1 prueba en rojo
    un proyecto cerrado vuelve a la bandeja   -> 1 prueba en rojo
    restaurado                                -> 15 de 15, y 2 de navegador

## Dos defectos míos, los dos sólo visibles ejecutando

**`String(fecha).slice(0, 10)` sobre una columna `date`** da «Wed Sep 09», que
`new Date` reinterpreta como el año 2001: un proyecto que vencía en tres días
salía **atrasado**. Y la alternativa fácil tampoco valía: `toISOString()` habría
restado un día entero en UTC-3, porque una columna `date` llega a medianoche
LOCAL. Se leen las partes locales, que es lo que la fecha significa.

**`entrarComo` recibe el contexto del navegador, no la página.** La cookie vive
en el contexto; pasarle la página falla con «addCookies is not a function».

Puerta entera en verde, código de salida real 0.

---

# 06-09-2026, trigésimo cuarta parte — tres requisitos que ya estaban cerrados, y el tiempo de ciclo

    274 citados · 93 declaradas · 0 sin trazar · P0: 122/156

## Antes: la suite de navegador, tras tocar la pantalla de inicio

La bandeja mete una sección nueva en la página que todas las pruebas cruzan al
entrar, y trae colores de urgencia. La puerta no corre el navegador, así que eso
sólo se ve corriéndolo: **158 de 158**, accesibilidad incluida, sin una sola
infracción nueva.

## Tres requisitos que ya estaban cerrados y no lo sabíamos

`VT-DAT-002`, `VT-AI-01-002` y `VT-AI-01-004` se cierran con el `field_origin` de
esta misma tarde, y **sus propias declaraciones lo anticipaban**: «es la misma
carencia que VT-M12-RF-010, y se cierra con ella».

El tercero merece nota. Aceptar y rechazar una sugerencia existían **de facto**
—la salida de la IA no se persiste, así que la persona copiaba lo que quisiera y
descartaba el resto—, pero **no quedaba registro de qué se aceptó**, y sin eso
«aceptar una sugerencia» y «escribirlo a mano» son indistinguibles al día
siguiente. Los tres valores de `origin` son ese registro, y `ia_editado` es
literalmente «corregir».

### Y el control de hace una hora me pilló a mí

Las citas iban en la cabecera de la migración 0044. La puerta:

    0044_origen_del_dato.sql — CAMBIÓ después de sellarse.

Tenía razón. **«Es sólo un comentario» es exactamente el argumento que erosiona
la regla**, y el ADR-072 dice que volver a sellar exige explicar por qué ninguna
base tenía la versión anterior —que aquí sería falso: la de desarrollo la tiene—.
Así que se movió el texto al servicio, que es donde también encaja, en vez de
resellar. El control saltó sobre quien lo escribió, a la hora de escribirlo.

## `VT-BPM-008` — el tiempo de ciclo y el tiempo en estado

La declaración lo tenía medido y era una carencia rara: **el dato ya estaba** y
lo que faltaba era quien lo calculara. «Es agregación de lo que ya existe, no
modelo nuevo».

Y sólo se puede calcular **desde hoy**. Hasta esta tarde las transiciones decían
a dónde iban y no de dónde venían, así que el tiempo en estado había que
reconstruirlo recorriendo el historial entero en orden y confiando en que no
faltara ninguno. Con `{from, to}` —VT-BPM-002, cerrado esta tarde— cada evento
dice por sí solo qué tramo cierra: **la diferencia entre medir y suponer**.

Tres decisiones:

- **El ciclo va de la primera transición a la última**, no desde `created_at`: un
  desafío puede pasar semanas en borrador antes de que nadie lo mueva, y contar
  esa espera como «ciclo» convierte la métrica en una medida de la
  procrastinación ajena.
- **El tramo actual va marcado como abierto.** Sin esa marca, el estado presente
  parecería siempre el más corto y quien compare tramos sacaría la conclusión
  contraria a la verdad.
- **Nada de promedios ni percentiles.** Medir dos desafíos y publicar una media
  es la forma más rápida de que alguien decida con un número que no significa
  nada; el umbral de small-N sigue siendo decisión pendiente del dueño y esto se
  queda del lado seguro: cifras por objeto, sin agregar.

Y dos detalles que parecen menores y no lo son: sin transiciones el ciclo es
**`null` y no cero** —cero se lee como «fue instantáneo», null como «todavía no
empezó»—, y las horas llevan dos decimales, porque redondear convertiría en cero
todo lo que dure minutos.

### Sabotaje

    no marcar el tramo abierto                    -> 2 pruebas en rojo
    contar como transición lo que no lo es        -> 3 pruebas en rojo
    devolver cero en vez de null sin transiciones -> 2 pruebas en rojo
    restaurado                                    -> 55 de 55 en verde

Puerta entera en verde, código de salida real 0.

---

# 07-09-2026 — la revisión adversarial del trabajo del día, y sus ocho arreglos

Catorce agentes, seis lentes en paralelo sobre `1d6b8b3..HEAD` —44 commits, 283
archivos, 28.364 líneas— y un escéptico por hallazgo con la carga de la prueba
invertida: si no lo reproduce ejecutando, el veredicto es «no es real».

    30 hallazgos en bruto · 8 verificados · 8 CONFIRMADOS · 0 refutados
    1,85 millones de tokens · 609 comandos · 27 minutos

Ninguno de los ocho pudo ser refutado. Quedan **22 sin verificar**, devueltos tal
cual y sin darlos por buenos.

## El patrón que atraviesa casi todos

No es código que falta. Es **un comentario que afirma algo que nadie comprobó**, y
un control construido encima de esa afirmación. Tres veces el mismo error, las
tres escritas por mí con seguridad:

| Lo que decía el comentario | Lo que era verdad |
|---|---|
| «ver se hace de a una y deja a la persona dentro del sistema» | `GET /needs` devolvía el catálogo entero sin LIMIT |
| «el resto sin sesión ya lo rechaza el guard sin tocar la base» | antes del guard corre el middleware de contexto, que consulta `vt_session` en cada petición |
| «un puesto se traspasa UNA vez; la siguiente es la del sucesor, otra fila» | el servicio REACTIVA la misma fila, así que el id ya está gastado |

Y uno más, en la migración 0038: «las cinco reglas se imponen aquí, en el motor,
y no en un servicio». La cuarta estaba en el servicio.

## Los ocho, y lo que se hizo

**1. El permiso de exportar no servía de nada.** Quien recibía 403 en
`/exports/needs.csv` pedía `/needs` con la misma cookie y se llevaba las mismas
filas, sin tope, sin bitácora **y con `originalText`**, que el CSV había excluido
a mano por minimización. El mismo dato tenía dos criterios y ganaba el laxo.
→ Tope de 200 en la consulta, paginado, `limit` acotado, y el listado ya no lleva
el texto original. Lo que NO resuelve, escrito: paginar sigue siendo posible; lo
que cambia es el coste, cien peticiones en vez de una, contra un límite que ya
existe.

**2 y 8. El análisis de bytes cubría una de las tres puertas de subida.**
Convenios y financiamiento aceptaban un ejecutable declarado como PNG, escribían
en la misma `file_asset` y se descargaban igual. → Cableado en las tres, y movido
fuera de `modules/needs/`: un control que vale para todo el producto no es de
nadie en particular.

**3. El límite de peticiones no contaba a quien no tiene sesión** fuera de
`/auth`. Cien mil peticiones con una cookie inventada eran cien mil consultas a
la base y cero incrementos en ningún contador. → El cubo por IP cubre toda la
superficie sin sesión.

**4. La regla 4 de la jerarquía vivía en el servicio** (migración 0045). Desactivar
de abajo arriba y reactivar la hija dejaba ramas activas colgando de nodos
apagados **sin un solo error**. No era explotable por la API —no hay ruta de
reactivación— y el coste era el día que alguien escribiera el gemelo natural de
`deactivate`.

**5. «Un puesto se traspasa una vez» quemaba la membresía para siempre**
(migración 0046). Sustituir, reactivar, sustituir: tres llamadas permitidas y un
**500 en un P0**, meses después, cuando ya nadie relaciona una cosa con la otra.
Ahora es una sustitución VIVA por saliente: volver cierra el traspaso.

**6 y 7. Dos suites SQL imprimían un número que nadie comparaba.** Aflojando la
política RLS de `idempotency_record` y de `unit`, las dos seguían diciendo «11 de
11 bloques», exit 0. → Ahora comparan con un `DO` que lanza excepción, y la
comparación no depende de la semilla: bajo RLS no puede verse NINGUNA fila de
otra organización.

## Y un agujero que la revisión no reportó: lo dejó pasar

Al mover una constante entre dos módulos, `check-boundaries.mjs` dijo «sin cruces
de frontera» y sí lo había. Sólo miraba rutas que contuvieran `modules/`, y **un
módulo nunca escribe eso** para importar a su vecino: escribe
`../audit/audit.service`, porque ya está dentro. La línea verde de ADR-001
convivía con **doce aristas reales**.

Ahora mira las tres formas, hay lista explícita con motivo y trinquete que sólo
baja. Y al declararlas, el propio guion corrigió mi lista: **dos de las que
escribí no existían**, así que el tope bajó de 14 a 12 en el mismo commit.

## El sabotaje me pilló otra vez a mí

La primera versión de la prueba del tope sembraba doce filas y comprobaba
`length <= 200`. Eso es cierto con tope y sin él: quitar la acotación dejaba las
siete pruebas en verde. **Medía el tamaño de la semilla, no el control.** Con 210
sembradas, sin acotar caen 3 y sin `LIMIT` en la consulta caen 7.

## Cuatro trampas más, todas de ejecutar

- **PostgreSQL no admite subconsultas en un CHECK**, así que el preflight de la
  0045 recorre organización por organización poniendo el tenant —la única forma
  honesta de mirar una tabla con FORCE RLS sin ser superusuario—.
- **Un bloque nuevo de la suite fallaba por RLS y no por el control** que quería
  probar. Fallar por el motivo equivocado se lee igual de verde que fallar por el
  bueno.
- **Sin `SAVEPOINT` propio**, el bloque siguiente hereda la transacción abortada y
  el juez inventa un fallo encima de uno real.
- **Dar `UPDATE` a la aplicación para que el trigger funcionara rompía otro
  control** que la suite ya probaba. `SECURITY DEFINER` lo resuelve: la función
  corre como el dueño y la aplicación sigue sin poder editar una sustitución.

## Y dos fixtures que mentían desde antes

Al mirar los bytes de verdad, dos suites se cayeron: subían **texto plano
diciendo que era un PDF** y un buffer de diez millones de letras «a» declarado
como PDF. Pasaban porque nadie miraba el contenido. Ahora llevan la firma real, y
las aserciones comparan contra lo que se envió en vez de contra un número escrito
a mano.

    991 pruebas del API · 14 suites SQL · 65 tablas · 40 migraciones selladas
    ════ Todo pasa ════

---

# 07-09-2026 · Lo que caducaba sin dejar de ocupar

Tercera ronda. Quedaban cuatro hallazgos confirmados de la revisión adversarial y
se cerraron los cuatro. Los dos primeros son el mismo defecto escrito dos veces
por mí, en dos migraciones distintas, con las mismas palabras.

## «La purga, cuando llegue, será un DELETE barato»

Eso dice la migración 0042. Y la 0041: «`expires_at` lo dice y no hay proceso que
las borre». Las dos dejaron la limpieza para después y después no llegó nunca.

Lo que significaba en números, que es lo que no estaba escrito:

| Tabla | Entraba | Salía |
|---|---|---|
| `rate_limit_counter` | una fila por identidad y por **minuto** | nada |
| `idempotency_record` | una fila por **cada POST** del sistema | nada |

Cien personas trabajando ocho horas dejan **48.000 filas al día** sólo en el
contador, y en el camino de toda petición autenticada. `expires_at` sin purga
significa «esta fila deja de valer», no «esta fila deja de ocupar», y confundir
las dos es exactamente lo que hice al escribir esas dos cabeceras.

Ninguna de las dos necesita un proceso aparte —que es otra cosa que desplegar,
vigilar, y que se cae en silencio—: cada tabla se limpia dentro de la operación
que la hace crecer. El contador borra las ventanas anteriores de esa identidad al
**abrir** una nueva, que se sabe porque el `INSERT` devuelve `hits = 1`: una vez
por minuto y por persona, no en cada petición. La idempotencia borra hasta 50
caducadas por reserva nueva, con `LIMIT` y `SKIP LOCKED`. Entra una y salen
cincuenta: converge por muy atrasada que vaya. Está en ADR-073, con lo que **no**
resuelve —RLS acota la purga a quien llama, así que una organización dormida
conserva las suyas—.

### El sabotaje que importaba era el cuarto

Cinco controles rotos a propósito, cinco pruebas en rojo, una cada uno:

| Sabotaje | Quién lo cazó |
|---|---|
| quitar el `DELETE` del contador | «la ventana vieja se borra» |
| quitarle el filtro de sujeto | «no se lleva las de otra identidad» |
| no llamar a `purgarCaducadas` | «una reserva nueva se lleva las caducadas» |
| **purgar también lo vivo** (`now() + 24h`) | «pero NO toca las que siguen vivas» |
| quitar el `LIMIT` | «el borrado está acotado» |

El cuarto es el que enseña algo: un `<` que se convierte en «lo de las próximas
24 horas» **apaga la idempotencia entera** —borra la reserva antes de que sirva
para nada— y deja verdes todas las demás pruebas de purga, porque borrar de más
se parece muchísimo a borrar bien. Sin ese caso, el control estaría probado por
un solo lado y se vería idéntico.

## La tercera categoría que no hacía falta inventar

`VT-DAT-002` pide distinguir datos «declarados, calculados y sugeridos por IA», y
el vocabulario de `field_origin` tiene dos de los tres: `manual`, `ia`,
`ia_editado`. La respuesta fácil era añadir `'calculado'` al CHECK. Habría sido un
valor que nadie escribe nunca.

Lo que hay de verdad son cuatro columnas `GENERATED ALWAYS AS ... STORED`
—`challenge.matchable`, `match_candidate.invitable`,
`internship_application.assignable`, `training_gap.clusterable`— y **PostgreSQL
no deja declararlas**. Medido, no supuesto, y por los dos lados porque los
errores son distintos:

    ERROR:  cannot insert a non-DEFAULT value into column "matchable"
    ERROR:  column "matchable" can only be updated to DEFAULT

La distinción que pide el requisito está impuesta de la forma más fuerte que
existe: el valor declarado no cabe. Un caso nuevo lo fija.

## Y las dos migraciones que pueden fallar sobre datos

0036 trae preflight y **no cubre todos sus propios controles**; 0037 no trae
ninguno. En vez de escribir un aviso, construí una base hasta la 0035, le sembré
las filas que estorban y las hice fallar. Tres cosas medidas:

1. **Una migración que falla no deja nada a medias.** Las 40 van en
   `BEGIN`…`COMMIT`. Después del error de la 0036, ni sus seis columnas nuevas ni
   ninguna de sus restricciones existían. Con un esquema que sólo avanza
   (ADR-072), eso es lo que separa un susto de un problema.
2. La 0036 falla con `check constraint "challenge_cierre_coherente" ... is
   violated by some row` y **no dice qué fila**.
3. La 0037 falla con la foránea compuesta, y su `DETAIL` **sí nombra el desafío**.

Las dos están selladas, así que el arreglo no puede ir dentro: va en
`docs/migrar-sobre-datos.md`, con los errores literales y la consulta que saca las
filas culpables. El fallo seguirá ocurriendo; durará dos minutos en vez de una
tarde.

    1012 pruebas del API (+21) · 14 suites SQL · 65 tablas · 40 migraciones selladas
    ════ Todo pasa ════

---

# 07-09-2026 (madrugada) · Búsqueda global, y un corte que no se decía

Cerrados los cuatro hallazgos, el propio repositorio dice dónde está el final:
«cero declaraciones sin citar». Quedaban 93, y de ellas **34 son P0 según
ANX-01** —33 `P0` y una `P0/P1`—; casi todas están bloqueadas de verdad —sin
despliegue, sin infraestructura, esperando una decisión de producto o un oráculo
del cliente—. Una no lo estaba.

> **Corrección del 07-09-2026 (mañana), medida.** Este párrafo decía «de las 43
> marcadas P0», y el mensaje del commit `3746ccf` repite ese 43. Es falso, y el
> origen del error está identificado: el conteo se hizo con
>
>     SIN_CITAR.filter(d => /P0|NO ESTÁ/i.test(d.estado))
>
> que mira el **texto libre del estado** de cada declaración —«no está», «a
> medias (P0)»— y no la prioridad del registro maestro. Cruzando las 92
> declaraciones contra ANX-01 con `lee-baseline.mjs`, que es el mismo lector que
> usa la puerta, salen **34** con prioridad `P0*`: 33 `P0` y una `P0/P1`. Las
> otras son 56 `P1` y 2 `P2`.
>
> Y el requisito que se cierra en esta sección, `VT-CORE-RF-002`, **es `P1` en
> ANX-01**, no P0. Así que la frase «la única de las 43 declaraciones P0 que no
> estaba bloqueada» está mal por los dos lados: ni eran 43 ni ese requisito es
> P0. Lo que sigue escrito abajo —la migración 0047, la eñe, los nueve
> sabotajes, el corte que no se decía— está verificado y se sostiene; lo que
> estaba mal era **el motivo por el que se eligió ese requisito y no otro**.
>
> Los P0 declarados que siguen abiertos y no dependen de un despliegue ni de una
> decisión tuya son cuatro: `VT-IAM-RF-005` (hay cuatro de los seis componentes
> de la autorización efectiva), `VT-INT-STO-001` (permisos sí; cifrado y
> versiones no), `VT-INT-ARCH-003` y `VT-TST-CORE-001`.

## VT-CORE-RF-002, y por qué su propia declaración dijo cómo hacerlo

El motivo que la declaraba sin citar decía que faltaba «el índice transversal» y
que hacerlo «con ILIKE sobre trece tablas sería prometer lo que no aguanta».
Las dos cosas eran ciertas, y la segunda fue la que enseñó el camino: `tsvector`
con índice GIN, que viene en PostgreSQL sin extensión ninguna.

Migración **0047**: nueve columnas `GENERATED ALWAYS AS ... STORED` con su índice
GIN, sobre los nueve objetos que tienen pantalla propia. Calculadas y no
mantenidas por disparador, así que **no se pueden escribir a mano** y el índice no
puede desincronizarse del dato.

**La autorización no se escribió.** No hay ni un `WHERE organization_id` en el
servicio: ocho de las nueve tablas llevan RLS con FORCE y la consulta hereda la
política de cada una. Cuatro tienen además una segunda política que deja ver lo
que otra organización PUBLICÓ, y eso también se hereda —el ecosistema es el
producto—. La novena, `organization`, no lleva RLS, y está dicho en los dos
sitios: es la única donde «lo autoriza RLS» sería falso.

## La eñe no era un detalle

Medido antes de escribir la migración: el lematizador español quita las tildes de
las vocales —«arándanos» se indexa `arandan` y se encuentra escribiendo
«arandano»— y **no toca la eñe**. «Ñuble» se indexaba `ñubl` y buscar «nuble»
devolvía **cero**. Ñuble es la región para la que existe este producto entero.

Se resuelve con `translate(x,'ñÑ','nN')` **en los dos lados**, al indexar y al
buscar. El precio, dicho en voz alta: «año» y «ano» pasan a ser la misma palabra
en el índice. Es un falso positivo en un buscador, no un dato mal guardado.
La alternativa «correcta» era la extensión `unaccent`, y se descartó porque su
función no es IMMUTABLE: no cabe en una columna calculada sin envolverla en otra
que MIENTA declarándose inmutable, y una mentira al planificador para ahorrarse un
`translate` no vale la pena.

## Nueve sabotajes, nueve rojos

Cinco en el servidor y cuatro en la pantalla, cada uno cazado por la prueba que
debía cazarlo. Dos merecen nota.

**El primero no probaba lo que parecía.** Quitar `withTenantContext` deja la
consulta sin tenant, RLS devuelve cero filas y **«lo privado de otra organización
no aparece» sigue en verde**: nada aparece. El sabotaje honesto es el contrario
—forzar el tenant de la OTRA organización, es decir, que vea de más—, y con ése sí
se pone rojo.

**Y el del tope por tipo hizo falta.** Sin `LIMIT` por rama, quince necesidades
ruidosas tapan al desafío, al proyecto, al convenio y a la capacidad, y el
buscador «transversal» devuelve un solo tipo.

## El corte que no se decía

Al correr la suite entera apareció una prueba de aceptación en rojo que llevaba
meses en verde y que **nadie había tocado**: la necesidad de la miel, que es del
corpus, dejó de aparecer en `GET /needs`.

No la borró nadie. El tope del listado se puso el 06-09 —200 como máximo, 100 por
defecto— y Agrícola pasó de cien necesidades. Con `ORDER BY updated_at DESC` la
más vieja es la última, y se cayó de la primera página.

**El defecto no era el tope: era que el tope no se decía.** Cien filas de cien y
cien filas de ciento tres se leen exactamente igual, y quien las lee decide sobre
lo que no está. Ahora `GET /needs` devuelve `X-Total-Count`, `X-Limit` y
`X-Offset`, con el total contado con **los mismos filtros** —el `WHERE` se extrajo
a una función que usan las dos consultas, porque dos listas de condiciones que hay
que mantener a la par son dos listas que un día dejan de estarlo—.

### Y mi propia prueba del filtro no medía nada

La primera versión filtraba por `status=draft`, que en esta base es casi todo, así
que «el total respeta el filtro» y «el total lo ignora» daban cifras parecidas y
las dos pasaban. **El sabotaje lo destapó**: quitarle el `WHERE` al conteo dejaba
la suite en verde. Con un filtro de verdad selectivo —la marca de la corrida— el
número es exacto y el sabotaje da 222 donde debía dar 210.

## Dos veces me equivoqué al medir, y las dos quedaron escritas

**Creí que una prueba mía había borrado la semilla.** Conté las necesidades como
`vt_migrator` sin fijar el tenant y vi cuatro tablas en cero. Bajo FORCE RLS un
`SELECT` sin tenant devuelve **cero filas, no un error**: había 103 necesidades en
Agrícola. La lección estaba escrita en `migrador-con-tenant.ts` desde hace días y
aun así caí. Varias tablas en cero a la vez es la firma de RLS, no la de un
borrado.

**Y escribí una expresión regular insegura**, con un cuantificador dentro de otro,
en la prueba que comprueba que nada de lo que se escriba llegue a ser sintaxis.
La cazó el lint de la puerta, que la marca como error y no como aviso. La regla
tenía razón, y el reemplazo —trocear y comprobar pieza a pieza— además dice mejor
lo que quiere decir.

    1050+ pruebas del API · 158 de navegador · 41 migraciones selladas
    ANX-01: 275 citados · 92 declarados (una menos) · 0 sin trazar

## Coda del 07-09: el mismo defecto, visto desde la pantalla

La suite de navegador encontró **el mismo corte mudo una capa más arriba**:
`vs01-aceptacion.spec.ts › Rodrigo ve la miel y cero frambuesa` llevaba meses en
verde, nadie la tocó, y se puso roja porque la pantalla de necesidades pedía
`/needs` a secas y se llevaba las cien primeras. La necesidad del corpus
**desapareció de la interfaz**, no sólo del JSON.

Arreglado pidiendo el tope explícito, y **dicho lo que eso no arregla**: con más
de 200 necesidades la pantalla vuelve a enseñar un trozo sin avisar. El API ya
devuelve `X-Total-Count`, así que el dato existe; falta que el cliente HTTP deje
leer cabeceras y que la pantalla pagine. Eso es trabajo de pantalla y queda
anotado, no tapado con un número más grande.

## Y el trinquete de rutas tenía holgura

`GET /search` entró **sin que nadie escribiera su motivo**: `DISTANCIA_MAXIMA`
decía 131, la distancia real era 130, y la comprobación era un `<=`. Medido
imprimiendo la lista: la ruta nueva se comió el hueco en silencio.

Desde hoy la comprobación es una **igualdad**. Un trinquete que sólo mira hacia
arriba deja que la deuda se quede quieta, y quitar rutas también tiene que
obligar a bajar el número. Comprobado por los dos lados: subir el tope a 132 con
131 rutas reales pone la prueba en rojo.

    161 pruebas de navegador (158 + 3 del buscador) · 3 de 3 del buscador en verde,
    incluida la eñe y el recorrido sólo con teclado
