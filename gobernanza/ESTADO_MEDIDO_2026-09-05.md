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

**225 pruebas · 223 pasan · 2 fallan · 20 archivos, 19 en verde.**
`tsc --noEmit` limpio en `apps/api`, `apps/web` y `packages/auth`.

| Archivo | Pruebas | Estado |
|---|---:|---|
| `auth/auth.test.ts` | 46 | verde |
| `spec-acceptance.test.ts` | 30 | verde |
| `boundary.test.ts` | 19 | verde |
| `modules/ai/ai.test.ts` | 19 | verde |
| `modules/needs/need.service.test.ts` | 17 | verde |
| `aceptacion.qa.test.ts` | 12 | verde |
| `app.test.ts` | 12 | verde |
| `auth/fixture-session.test.ts` | 12 | verde |
| `admin-memberships.test.ts` | 8 | verde |
| `platform-admin-wiring.test.ts` | 8 | verde |
| `documents.test.ts` | 7 | verde |
| `modules/auth/oidc.config.test.ts` | 6 | verde |
| `audit-visibility.test.ts` | 4 | verde |
| `stress.test.ts` | 4 | verde |
| `tenant-integrity.test.ts` | 4 | verde |
| `indicators.test.ts` | 3 | verde |
| `platform-admin-degrada.test.ts` | 3 | verde |
| `context-audit.test.ts` | 2 | verde |
| `modules/ai/structure.adapter.test.ts` | 2 | verde |
| **`platform-admin.test.ts`** | 7 | **2 en rojo** |

Recorrido desde que se quitó la exclusión, con la base recreada en cada paso:
**67 → 23 → 17 → 13 → 5 → 3 → 2**. El primer número medía menos cosas que el
último.

### Los 2 en rojo, con su causa localizada

Comparten raíz y no se han tocado a propósito, porque el arreglo está en la ruta
que autentica a todo el mundo y merece su propio cambio con prueba del lado
contrario:

- **(4)** `PostgresSessionStore.obtener` (`session.store.ts:255-274`) no mira
  `person.deactivated_at`, mientras `SessionService.getSession` sí. **Deshabilitar
  a una persona no mata su sesión viva.** Dos lectores de la misma tabla con
  reglas distintas.
- **(6)** Arrastre del (4): pasa en aislamiento.

---

## 3. Los 13 módulos, contra ANX-08

Alcance congelado: **367 requisitos** (152 P0 · 207 P1 · 4 P2 · 4 P0/P1),
**13 módulos**, Scope Freeze desde el 15-08-2026.

| Módulo | RF | Criticidad | Estado medido |
|---|---:|---|---|
| **M01** Organizaciones, usuarios y permisos | 10 | Core crítico | **Parcial** — identidad, roles, RLS, ámbitos, membresías, capacidad de plataforma |
| **M03** Necesidades y desafíos | 10 | Core crítico | **Parcial** — es todo VS-01: borrador → conversión, con filtros y auditoría |
| **M12** Inteligencia artificial | 10 | Core transversal | **Mock** — HITL y kill switch reales; proveedor real sin usar |
| **M09** Comunicación, reuniones, evidencias | 9 | Core de evidencia | **Mínimo** — `file_asset` y auditoría; sin reuniones ni acuerdos |
| **M10** Indicadores y tableros | 9 | Core de impacto | **Esbozo** — `snapshot`; tablero fuera de VS-01 por P-03 |
| **M02** Mapa de capacidades | 8 | P1 | **Cero código** |
| **M04** Matching y equipos | 10 | Core crítico | **Cero código** |
| **M05** Proyectos y portafolios | 13 | Core crítico | **Cero código** |
| **M06** Convenios y alianzas | 8 | P1 | **Cero código** |
| **M07** Prácticas, tesis y empleabilidad | 9 | P1 | **Cero código** |
| **M08** Formación continua | 8 | P1 | **Cero código** |
| **M11** Repositorio y conocimiento | 8 | P1 | **Cero código** |
| **M13** Financiamiento y fomento | 13 | P1 estratégico | **Cero código** |

**Ocho de trece módulos no existen**, y dos de ellos —**M04** matching y **M05**
proyectos— son Core crítico y el corazón del documento institucional.

**Cobertura de backlog: 162 de 367 requisitos** tienen historia ejecutable
(26 de VS-01 + 136 de P0). Los **205 restantes no están escritos**.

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
