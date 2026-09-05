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
