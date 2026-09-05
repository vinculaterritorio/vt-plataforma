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
