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

Actualizado al cierre del 05-09-2026, tras el trabajo de M05.

| Paquete | Pruebas | Archivos | Estado |
|---|---:|---:|---|
| `@vt/api` | **320** | 26 | verde |
| `@vt/ui` | 138 (+7 saltadas) | 9 | verde |
| `@vt/web` | **29** | 5 | verde |

`npx turbo run test typecheck lint` — **6 de 6 tareas en verde**. `next build`
compila **16 rutas**.

Recorrido de la mañana, con la base recreada y sembrada en cada paso:
**67 → 23 → 17 → 13 → 5 → 3 → 2 → 1 → 0**, mientras el número de pruebas
medidas subía **225 → 320**. El primer número medía menos cosas que el último.

Los **2 en rojo** que este documento describía —`session.store.obtener` sin
mirar `person.deactivated_at`— están cerrados: la consulta lleva ahora un
`NOT EXISTS` sobre `person`, probado por los dos lados.

### El frontend, aparte, porque su marcador era falso

`@vt/web` declaraba 13 pruebas. De esas, **6 estaban excluidas** en
`vitest.config.ts` y **las otras 7 no podían fallar**: comprobaban el literal
escrito en la línea anterior (`const statuses = [...4]` seguido de
`expect(statuses).toHaveLength(4)`). Una ya era falsa —afirmaba que los tipos de
sujeto de auditoría son dos—.

Además el frontend **no podía tener pruebas de componente**: `environment: 'node'`
e `include` sólo con `.test.ts`, así que `@testing-library/react` estaba
declarado como dependencia y era inejecutable. Hoy hay 29 pruebas reales, la
configuración usa jsdom, y las de contrato leen el código del API y las
migraciones en vez de repetirlo de memoria.

---

## 3. Los 13 módulos, contra ANX-08

Alcance congelado: **367 requisitos** (152 P0 · 207 P1 · 4 P2 · 4 P0/P1),
**13 módulos**, Scope Freeze desde el 15-08-2026.

| Módulo | RF | Criticidad | Estado medido |
|---|---:|---|---|
| **M01** Organizaciones, usuarios y permisos | 10 | Core crítico | **Parcial** — identidad, roles, RLS, ámbitos, membresías, capacidad de plataforma |
| **M03** Necesidades y desafíos | 10 | Core crítico | **Parcial** — VS-01 completo, y desde hoy la cadena sigue hasta proyecto |
| **M12** Inteligencia artificial | 10 | Core transversal | **Mock** — HITL y kill switch reales; proveedor real sin usar |
| **M09** Comunicación, reuniones, evidencias | 9 | Core de evidencia | **Mínimo** — `file_asset` y auditoría; sin reuniones ni acuerdos |
| **M10** Indicadores y tableros | 9 | Core de impacto | **Esbozo** — `snapshot`; tablero fuera de VS-01 por P-03 |
| **M02** Mapa de capacidades | 8 | P1 | **Cero código** |
| **M04** Matching y equipos | 10 | Core crítico | **Cero código** |
| **M05** Proyectos y portafolios | 13 | Core crítico | **10 de 13 RF ejecutándose** — ver §3.1 |
| **M06** Convenios y alianzas | 8 | P1 | **Cero código** |
| **M07** Prácticas, tesis y empleabilidad | 9 | P1 | **Cero código** |
| **M08** Formación continua | 8 | P1 | **Cero código** |
| **M11** Repositorio y conocimiento | 8 | P1 | **Cero código** |
| **M13** Financiamiento y fomento | 13 | P1 estratégico | **Cero código** |

**Siete de trece módulos no existen.** El que faltaba y más pesaba, **M05**, ya
no: se recorre entero desde el navegador. El otro Core crítico ausente sigue
siendo **M04** (matching y equipos).

**Cobertura de backlog: 172 de 367 requisitos** tienen historia ejecutable
(26 de VS-01 + 136 de P0 + 10 de M05). Los **195 restantes no están escritos**.

### 3.1 M05, requisito a requisito

Los identificadores salen de **ANX-08, hoja 4** del catálogo congelado, no de
memoria. Se comprobó ahí después de haber etiquetado mal un commit: RF-003 no es
«ver el proyecto», es «relacionar múltiples organizaciones».

| RF | Qué pide ANX-08 | Estado |
|---|---|---|
| RF-001 | Crear Project desde Challenge | ✅ servicio, ruta y **botón en la ficha del desafío** |
| RF-002 | Crear Project por otras rutas | ✅ `/projects/new` |
| RF-003 | Relacionar múltiples organizaciones | ✅ ver abajo |
| RF-004 | Asignar responsables y participantes | ✅ con candidatos por proyecto |
| RF-005 | Gestionar hitos | ✅ `planned_on` ≠ `met_on` |
| RF-006 | Gestionar entregables | ✅ evidencia validada en el servicio |
| RF-007 | Registrar riesgos | ✅ |
| RF-008 | Cambiar estados según flujo | ✅ los 8 estados; cerrado sólo pasa a evaluación |
| RF-009 | Pausar y reactivar | ✅ |
| RF-010 | Cierre formal | ✅ exige nota de cierre |
| RF-011 | Relacionar con financiamiento | ⛔ depende de **M13**, que no existe |
| RF-012 | Relacionar con indicadores y evidencias | ⛔ depende de **M10**, que es un esbozo |
| RF-013 | Agrupar en portafolios | ⛔ P2, no empezado |

**RF-003 merece su propio párrafo.** La tabla `project_organization` existía con
su política RLS, y `agregarMiembro` consultaba las co-ejecutoras desde el primer
commit de M05. Lo que no existía era **nadie que escribiera en ella**: ninguna
ruta, ningún servicio. El conjunto de organizaciones permitidas nunca crecía más
allá de la dueña, así que esa rama estaba **muerta en producción** y sólo se
ejercitaba con un `tx` falso en una prueba unitaria. Hoy se recorre por HTTP:
antes de sumar Agrícola su gente da 400; se suma como co-ejecutora; la misma
llamada da 201.

Y el mismo hueco tenía una segunda mitad en la pantalla: el selector de personas
usaba `/admin/memberships`, que devuelve sólo la organización **activa**, así que
esa rama tampoco era alcanzable por una persona —sólo por `curl`—. **Un permiso
que ninguna pantalla puede ejercer es un permiso que no existe.**

---

## 4. Lo que está abierto y con nombre

Ninguno de estos se dedujo: todos aparecieron ejecutando.

| # | Qué | Dónde | Por qué importa |
|---|---|---|---|
| 1 | Deshabilitar a una persona no mata su sesión | `session.store.ts:255-274` | Único control de revocación del panel; hoy no revoca |
| 2 | Dos lectores de `vt_session` con reglas distintas | `session.store.ts` vs `session.service.ts` | Causa de (1); arreglo de fondo |
| 3 | `GET /audit/:tipo/:id` sin `@RequirePolicy` | `audit.controller.ts` | Único handler de dominio sin política, contra ADR-027 «denegar por defecto» |
| 4 | Siete tipos de evento se pierden en memoria | `auth/auth.events.ts:28` | `auth_event` tiene **0 filas**; deuda T-06/B-09 |
| 5 | El act-as está cerrado a propósito | `platform-admin.controller.ts` | Abrirlo exige **CR-VT-0001**: `VT-US-0017` pide 5 condiciones y 2 son imposibles hoy |
| 6 | Solo puede existir **un** administrador de plataforma | `platform-admin.repository.ts` | Bloquea la «segunda aprobación» de `VT-US-0017` |
| 7 | `openapi.yaml` no declara ninguna ruta `/admin` | contrato | Todo ese módulo vive fuera del contrato congelado |
| 8 | El pool de `@vt/auth` no hace `SET ROLE` | `packages/auth/src/db.ts` | 5 controladores escriben por ahí sin la red de `vt_app_runtime` |
| 9 | `claim()` es TOFU | `platform-admin.controller.ts` | La primera sesión autenticada se queda el puesto |
| 10 | Cada corrida de la suite deja filas permanentes | `audit_event` | Append-only: la evidencia de un tenant crece con cada `vitest run` |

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

La evaluación independiente `VT-EVAL-V1.0` (21-08-2026), que ya estaba en este
repo, concluye que **85 días no son alcanzables «y no por margen»**: solo la
cadena de pentest, remediación, UAT y dos puestas en producción ocupa 103 días
calendario. Con la IA escribiendo el **100%** del código, cifra una región
productiva en **388 días con dos personas** y **238 con tres**.

Con ocho módulos en cero y 205 requisitos sin historia, esta medición no la
contradice: la confirma.

**Lo alcanzable a corto plazo es VS-01 funcionando de punta a punta** —entrar con
Google, elegir contexto, redactar una necesidad, estructurarla con IA con humano
en el circuito, convertirla en desafío y ver el historial—, que es un producto
coherente y demostrable. No es el sistema del documento institucional: ahí no hay
matching, ni proyectos, ni tablero.
