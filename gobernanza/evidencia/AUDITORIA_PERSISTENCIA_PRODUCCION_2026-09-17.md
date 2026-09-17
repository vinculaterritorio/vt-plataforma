# Auditoría de integración y persistencia — producción, 2026-09-17

**Corte:** 14:05 – 14:40 UTC · **Entorno:** `https://plataforma.vinculaterritorio.cl`
**Orquestación:** Claude Code + tres agentes (datos, API/contrato, observabilidad), en paralelo.
**Herramientas:** Chrome DevTools MCP · `curl` · Railway CLI (sólo lectura) · `psql` vía `ssh vt-pg` (sólo lectura).
**Escrituras en producción emitidas por esta auditoría: NINGUNA.**

---

## Veredicto

**PERSISTENCIA DEMOSTRADA.** Producción **no** está desconectada, y la cadena
completa está acreditada con evidencia independiente en **dos capas a la vez**:
las filas en PostgreSQL y el registro HTTP del propio API.

**Pero hay un P1 que la auditoría destapó y que no tiene que ver con la alarma
original: la API desplegada es de hace 20 horas y no se puede ligar a ningún
commit.** Ocho merges de hoy a `main` —incluido un arreglo de datos— no están en
producción.

---

## Respuesta ejecutiva: qué significa «no hay tablas»

Significa que la consola está mirando otra base. La instancia de Railway tiene
**tres**:

| Base | Tablas | Quién la usa |
|---|---|---|
| `railway` | **0** | nadie — es la base por defecto del servicio, y es a la que se conecta el Data UI |
| **`vt`** | **69 tablas + 2 vistas** | **el producto** |
| `postgres` | — | mantenimiento |

El `DATABASE_URL` del servicio `vinculaterritorio-api` termina en **`/vt`**. La
captura es correcta y benigna. El `relation "pg_stat_statements" does not exist`
es el propio Data UI midiendo esa misma base vacía: la extensión no está
instalada y **no aparece en ninguna consulta de `apps/api`**.

---

## Diagrama de flujo real

```
navegador
  → plataforma.vinculaterritorio.cl        Vercel · proyecto `web` · equipo vt-5419
  → rewrite /api/v1/*                      mismo origen; cookie vt_sid HttpOnly host-only
  → vinculaterritorio-api                  Railway us-west2 · 1 réplica · deployment 87fef02c
      DATABASE_URL ............ «oculto»/vt        DATABASE_RUNTIME_ROLE ... vt_app_runtime
      NODE_ENV ................ production         AUTH_DEV_LOGIN .......... false
      PGSSLMODE ............... disable            VT_TEST_SESSION_SECRET .. ausente
  → PostgreSQL 18.6 · base `vt` · schema public · search_path "$user", public
      69 tablas + 2 vistas · 46 con RLS ACTIVA y 46 con RLS FORCE · 55 políticas
      vt_app_runtime: login=false, bypassrls=false        (ADR-043)
      volumen 0,9 GB de 48,8 GB
  → respuesta JSON
```

Servicios del proyecto: sólo dos, `vinculaterritorio-api` y `Postgres`.
**Trampa operativa:** el servicio enlazado al directorio es **`Postgres`**, no el
API. Quien corra `railway logs` sin `--service vinculaterritorio-api` lee los
logs de la base y concluye que el API no registra nada.

---

## Hipótesis evaluadas

| Hipótesis | A favor | En contra | Estado |
|---|---|---|---|
| 1 · Las migraciones nunca corrieron en Railway | la captura: 0 tablas | `vt` tiene 69 tablas, 2 vistas, 55 políticas y 48 recibos | **REFUTADA** |
| 2 · El API apunta a otra instancia/base | el runbook sustituye el nombre de base (`${DATABASE_URL%/*}/vt`) | `railway variables`: `DATABASE_URL` termina en `/vt`, la base **con** esquema | **REFUTADA** |
| 3 · El API usa demo o memoria | `pool.ts:14` dice que sin `DATABASE_URL` arranca igual | `main.ts:113` hace `SELECT 1` y `process.exit(1)`; `registerFixture` lanza excepción con `NODE_ENV=production`; ninguna ruta productiva importa `src/demo/`; el log muestra 274 peticiones con `userId`/`organizationId` reales | **REFUTADA** |
| 4 · El Data UI mira otra base | `railway` existe y tiene 0 tablas; es la de conexión por defecto | — | **CONFIRMADA** |
| 5 · Combinación | — | las otras tres refutadas por medición | descartada |

---

## Persistencia — la cadena, acreditada por dos vías independientes

**En el registro HTTP del API** (Railway, deployment `87fef02c`, 2026-09-17):

```
14:04:26  GET  /api/v1/session                           200
14:04:27  GET  /api/v1/contexts                          200
14:04:27  POST /api/v1/contexts/actions/activate         200   24 ms
14:04:49  POST /api/v1/needs                             201   62 ms   ← escritura
14:04:50  GET  /api/v1/needs/2dd7192a-…                  200           ← lectura posterior
14:04:50  GET  /api/v1/audit/need/2dd7192a-…             200           ← auditoría
14:05:31  POST /api/v1/needs/2dd7192a-…/actions/convert  201   25 ms
14:05:42  POST /api/v1/auth/logout                       200   52 ms
```

**En PostgreSQL**, consultado por separado 22 minutos después:

```
need 2dd7192a  creada 14:04:49  ·  2 eventos de auditoría asociados  ·  correlation_id presente
```

**Los dos lados coinciden en el mismo identificador de recurso y el mismo
segundo.** Eso es exactamente lo que el prompt exige:
`acción → request → transacción → fila → lectura posterior → auditoría`.

**Volumen:** 148 `vt_session`, 190 `audit_event`, 12 `need`, 11 `membership`,
6 `person`, 3 `organization`, 3 `platform_admin`, 5 `idempotency_record`.

**Tipos auditados:** `ContextSwitched ×88`, `SessionStarted ×77`, `NeedCreated ×5`,
`NeedConverted ×5`, `ChallengeCreated ×5`, `MembershipCreated ×3`.

**Privacidad:** `audit_event` con PII en `detail` → **0** (sin `@`, `password`,
`token`, `cookie`). `data/privacidad.md` §2 se respeta.
`performed_by_ai` → **0** eventos.

**Estado HTTP de toda la vida del despliegue** (274 peticiones registradas):
`200`×245 · `401`×21 · `400`×3 · `404`×3 · `201`×2 · **cero 5xx en tráfico real**.

---

## Aislamiento por inquilino — acreditado en producción

Bajo el **rol real de la aplicación**, no como superusuario:

| Contexto | `need` visibles | `audit_event` visibles |
|---|---|---|
| `vt_app_runtime` **sin** `vt.organization_id` | **0** | **0** |
| Organización A | 7 | — |
| Organización B | 3 | — |
| Organización C | 2 | — |
| Organización C preguntando por filas de A o B | **0** | — |

`current_user = vt_app_runtime`, `rolbypassrls = false`. Los recuentos coinciden
exactamente con los obtenidos como superusuario (7+3+2 = 12). **Default deny
confirmado en producción**, no deducido del código.

---

## Migraciones

**Mecanismo: ninguno automático.** `railway.json` construye con `Dockerfile`,
cuyo `CMD` es `pnpm exec tsx src/main.ts` — **no aplica migraciones**. No existe
`db/migrate.sh` (#69). El despliegue **no falla** si falta una migración, y el
API arranca mientras la base conteste `SELECT 1`.

`vt_schema_migration`: **48 recibos**, el último `0052_platform_admin_varios.sql`.
Y el registro **no cuadra con el árbol, en los dos sentidos**:

| | |
|---|---|
| En el repositorio, **sin recibo** en producción | `0053_indices_de_inquilino`, `0054_registro_de_migraciones`, `0055_sugerencias_de_ia`, `0056_registro_adhoc_obsoleto` |
| Con recibo en producción, **ausentes** del repositorio | `0011_organization_r3.sql`, `0012_optimistic_lock_and_preferences.sql` |

**Pero el esquema sí está aplicado:** `ai_suggestion` (0055) existe,
`schema_migration` (0054) existe, y los **16 índices `%_org_idx`** de 0053 están
puestos. Se aplicaron **a mano, sin escribir recibo**.

**Diferencia de esquema contra el árbol local: una sola tabla**,
`vt_schema_migration`, el registro ad-hoc que sólo existe en producción. Ninguna
tabla falta.

---

## El hallazgo que no venía en la pregunta

**La API desplegada es de hace 20 horas y no se puede ligar a ningún commit.**

| | |
|---|---|
| Deployment activo | `87fef02c-abf3-49b1-913b-c216194e5492` · `SUCCESS` · 1 réplica |
| Creado | **2026-09-16T18:44:29Z** |
| Reinicios | **ninguno** — un solo `Nest application successfully started` |
| Commit / SHA / rama | **no existe ningún campo.** Sólo `imageDigest`. `meta.reason = redeploy`, `meta.cliCaller = claude_code` |

Y se puede **fechar el código desde fuera**, con una huella:

```
GET /api/v1/auth/callback   (sin parámetros)

main hoy .......... 302 → /login?reason=VT_AUTH_PROVIDER_ERROR, 79 bytes
producción ........ 400 → {"error":{"code":"VT_VALIDATION_FAILED",…,"correlationId":"…"}}, 198 bytes
```

Ese JSON es, literalmente, el defecto que el PR **#163** eliminó hoy. Y no es
caché: `X-Vercel-Cache: MISS`, llega a Railway, y el `correlationId` **cambia en
cada petición** — lo genera el proceso vivo.

**Consecuencia:** mezclar a `main` actualiza Vercel pero **no la API** (#70). Hoy
se mezclaron ocho cosas y ninguna está desplegada. Entre ellas **#165**, el
arreglo del tope de la purga de idempotencia, que bajo RLS borraba la tabla de
caducadas entera en una sola petición.

**Alcance real de ese defecto hoy:** `idempotency_record` tiene 5 filas y **0
caducadas**. Está desplegado y **todavía no ha tenido ocasión de morder**. Riesgo
latente, no daño ocurrido.

---

## Matriz de pruebas

| Capa | Prueba | Esperado | Observado | Estado |
|---|---|---|---|---|
| Web | Portada pública | 200 sin errores | 20 peticiones, **ninguna a `/api/v1`**, único error `favicon.ico` 404 (ruido conocido) | ✅ |
| Web | Ruta protegida sin sesión | a la puerta | `/mi-trabajo` → `/login` → Google | ✅ |
| Web | Login OAuth automatizado | — | **Google rechaza el navegador controlado** (`signin/rejected`) | ⛔ AUTH-OAUTH |
| API | `GET /session` sin cookie | 401 con envelope | `VT_AUTH_REQUIRED` + `correlationId` | ✅ |
| API | 5 rutas protegidas | 401 sin fugas | envelope correcto; **cero** nombres de tabla, servicio, traza ni SQL en 22 respuestas | ✅ |
| API | Ruta inexistente | 404 del API, no HTML | JSON `VT_NOT_FOUND`, `content-type: application/json` | ✅ |
| API | `/needs/{uuid}` sin sesión | no revelar existencia | 401 — el guard corta antes de tocar la fila | ✅ |
| API | CORS origen propio | ACAO exacto | `ACAO: https://plataforma…` + `ACAC: true` + `Vary: Origin`; **nunca `*`** | ✅ |
| API | CORS origen ajeno, `null`, sufijo engañoso | sin ACAO | sin ACAO en los tres — el navegador bloquea | ✅ |
| API | Cabeceras de seguridad | presentes | XFO, nosniff, HSTS, CSP, Referrer-Policy, COOP, CORP — no falta ninguna | ✅ |
| API | `POST /test/session` | ausente en producción | **404** · `VT_TEST_SESSION_SECRET` no definida | ✅ correcto |
| Datos | Base del API | la del esquema | `/vt` | ✅ |
| Datos | Tablas en `railway` / `vt` | — | **0** / **69 + 2 vistas** | ✅ |
| Datos | RLS bajo el rol de la app | default deny | 0 sin tenant; 7/3/2 por organización; 0 cruzado | ✅ |
| Datos | Rol de aplicación | NOLOGIN, NOBYPASSRLS | `login=false bypassrls=false` | ✅ |
| Datos | PII en auditoría | 0 | **0** | ✅ |
| Obs. | `[sesión] no se pudo LEER la sesión` | ausente | **0 en la vida entera del despliegue** | ✅ |
| Obs. | `[db] No se pudo asumir el rol` · `[c16]` · `relation … does not exist` | ausentes | **0 cada una** (y las cuatro cadenas existen en el fuente) | ✅ |
| Obs. | Cadena de negocio en logs | completa | `POST /needs 201 → GET /needs 200 → GET /audit 200 → convert 201` | ✅ |
| Obs. | Commit desplegado | identificable | **no existe campo de commit** | ⛔ |
| — | Escritura controlada **nueva** por esta auditoría | — | **no ejecutada** | ⛔ |

---

## Una corrección propia, y por qué importa

A mitad de la auditoría inferí que el 401 de `/session` con un `vt_sid` bien
formado probaba que las tablas existían, porque la consulta une cuatro. **Era
inválido**: `request-context.middleware.ts:136-143` atrapa cualquier error y
devuelve el mismo 401, así que una tabla ausente da la misma respuesta.

Lo que resolvió la ambigüedad fue la capa de observabilidad: la cadena
`[sesión] no se pudo LEER la sesión` **no aparece ni una vez** en la vida entera
del despliegue, y mi petición de las 14:20 figura en el log como
`401 · 0 ms · "Tu sesión no está activa"`, o sea el camino de «no encontrada».
La conclusión resultó correcta; **el razonamiento no lo era**, y el veredicto se
apoya en `psql`, no en aquella sonda.

---

## Hallazgos propuestos

| ID | Prio | Título | Hecho reproducible | Impacto | Criterio de cierre |
|---|---|---|---|---|---|
| **H-01** | **P1** | La API desplegada no se puede ligar a ningún commit, y va 8 merges por detrás | Deployment `87fef02c` del 16-09 18:44Z sin campo de commit; `GET /api/v1/auth/callback` devuelve el envelope que #163 retiró hoy | Se despliega a ciegas. #165 (purga sin tope bajo RLS) está en producción y nadie podía saberlo | Despliegue con identidad de commit consultable, y carril que actualice el API al mezclar (#70) |
| **H-02** | P2 | El registro de migraciones no se puede creer | 48 recibos; 0053–0056 aplicadas sin recibo; 0011/0012 con recibo y sin existir en el repositorio | «Falta aplicar» y «falta anotar» son indistinguibles | Ejecutor versionado con recibo sobre los bytes del blob (#69) |
| **H-03** | P2 | Un fallo de base leyendo la sesión es indistinguible de «no hay sesión» | `request-context.middleware.ts:136-143` | **Obstruyó esta auditoría.** Sólo se resolvió leyendo logs del servidor | Señal que distinga ambos casos sin filtrar detalle, o salud que lo cubra (H-04) |
| **H-04** | P2 | La salud no distingue una base migrada de una vacía | `health.controller.ts:152` hace `SELECT 1 AS uno` | **Habría contestado esta auditoría entera en un segundo** | La salud afirma esquema: migraciones aplicadas frente a esperadas |
| **H-05** | P2 | Un origen CORS no permitido produce **500**, no un rechazo limpio | `OPTIONS /session` con `Origin: https://evil.example.com` → 500 `VT_INTERNAL_ERROR`; `/api/v1/health`, que es público y da 200, **pasa a 500 por el mero hecho de llevar cabecera `Origin`** | Tasa de 5xx inflable desde fuera; 8 líneas `[error-no-controlado]` con cadena controlada por el cliente y `correlationId` vacío | El origen rechazado recibe una respuesta sin ACAO y **sin** 500; `/health` sigue dando 200 |
| **H-06** | P2 | El `correlationId` de aplicación no sale nunca en cabecera, y en un 200 no existe | 22 respuestas: hay `X-Vercel-Id`, `X-Railway-Request-Id`, `X-Hikari-Trace` (infraestructura); cero `X-Correlation-Id` | Sólo es cruzable lo que falla. Una escritura correcta no deja identificador que citar | `correlationId` en cabecera en éxito y error |
| **H-07** | P2 | Tres mensajes distintos para `VT_AUTH_REQUIRED`, y el más extendido no dice qué hacer | `"Tu sesión no está activa…"` · `"Sesión requerida."` · `"No has iniciado sesión…"` | `"Sesión requerida."` lo reciben `/needs`, `/organizations`, `/capabilities`, `/indicators`, `/audit`, `/admin/organizations` — la mayoría de la superficie — y **no dice qué hacer**, contra CLAUDE.md | Un solo texto que diga qué pasó y qué hacer |
| **H-08** | P3 | El 404 del API está en inglés y sin traducir | `"Cannot GET /api/v1/admin/users"` — texto por defecto de Express | CLAUDE.md prohíbe códigos y mensajes sin traducción | 404 con mensaje propio en castellano |
| **H-09** | P3 | CSP y `X-Frame-Options` se contradicen | CSP dice `frame-ancestors 'self'`; XFO dice `DENY` | Gana CSP: el efecto neto es más laxo que lo declarado | Las dos coinciden |
| **H-10** | P3 | `/organizations` y `/capabilities` viven y no están en el contrato | responden 401 (registradas); `openapi.yaml` declara 35 rutas / 42 operaciones y no las incluye | Deriva contrato↔código (#71) | Cada ruta viva con su operación escrita desde el controlador |
| **H-11** | P3 | El Data UI apunta a una base vacía y `pg_stat_statements` no está | `railway` con 0 tablas; extensión ausente | Una captura correcta se lee como catástrofe | Documentado en el runbook, o el Data UI apuntado a `vt` |
| **H-12** | P3 | `PGSSLMODE=disable` entre API y base | `railway variables` | Tráfico sin TLS; **no verificado** si el salto es privado | Acreditar red privada, o subir a `require` |
| **AUTH-OAUTH** | P2 | El navegador automatizado es rechazado por Google | `accounts.google.com/v3/signin/rejected`, «No puedes acceder» | Sin sesión no hay E2E autenticado ni escritura controlada | Sesión humana reutilizada, cuenta técnica aprobada, o entorno con IdP de pruebas |

**No es hallazgo, es corrección al tablero:** `platform_admin` tiene **3 filas**.
El paso que **#68** daba por pendiente —que las otras dos cuentas iniciaran
sesión— **ya ocurrió**.

**Para #75:** `AI_PROVIDER=gemini` está puesta y `ai_suggestion` tiene **0 filas**
con **0** eventos `performed_by_ai`. La asistencia de IA no ha persistido nada en
producción. El `asistencia-ia ok` del health con **0 ms** no lo contradice: no
prueba Gemini real.

---

## Objeción CONTRA

1. **El razonamiento de la sonda de sesión fue inválido** y está corregido arriba.
   Si la capa de observabilidad no hubiera estado disponible, el veredicto se
   habría apoyado en una inferencia rota.
2. **No se puede demostrar que la imagen en producción salió de este árbol.** El
   despliegue no declara commit. Todo lo que se concluye por ausencia en logos
   —«la cadena X no aparece»— supone que el código de la imagen es el del
   repositorio. La huella del callback demuestra lo contrario para al menos un
   fichero: **es código más viejo.**
3. **La persistencia demostrada es de otro, no mía.** La cadena de las 14:04–14:05
   la produjo una persona real. Es más fuerte que una escritura sintética y a la
   vez significa que **no controlé las entradas**.
4. **La verificación SQL se hizo con credencial que evade RLS.** Se compensó
   asumiendo `vt_app_runtime` para la prueba de aislamiento, que es lo que le da
   valor; pero los recuentos globales se leyeron como superusuario.
5. **Muestra pequeña.** 12 necesidades, 3 organizaciones, 0,9 GB de volumen. Nada
   aquí dice cómo se comporta esto con carga.
6. **Ventana de logs corta.** Sólo la vida del despliegue activo (~20 h). Los
   despliegues anteriores están `REMOVED` y sus logos no son accesibles.

---

## Qué no se midió

- Escritura controlada **nueva** por esta auditoría, con su lectura posterior.
- Sesión autenticada conducida por el agente: E2E de UI, paginación,
  `X-Total-Count`, envelopes de 400/409/403 y 500 de dominio real.
- Commit desplegado del API (no existe el dato).
- Si la petición de las 14:20 llegó a consultar la tabla de sesiones (el 401 en
  0 ms es compatible con y sin consulta).
- ~180 rutas Nest no probadas; se probaron 21.
- Si el salto API→base va por red privada.
- Si `CORS_ALLOWED_ORIGINS` contiene más orígenes que el canónico.
- Nada anterior a 2026-09-16T18:44:48Z.

---

## Tres acciones prioritarias

1. **Desplegar la API y darle identidad de commit** (H-01). Producción corre
   código de hace 20 horas que no se puede nombrar, e incluye un defecto de datos
   ya arreglado en `main`. Es lo único de este informe con riesgo real.
2. **Que la salud afirme el esquema** (H-04). El cambio más barato del informe, y
   habría contestado la pregunta entera en un segundo.
3. **Que un origen CORS rechazado no sea un 500** (H-05). Hoy `/health` se cae con
   sólo mandarle una cabecera `Origin`.

---

## Frase inequívoca

**Sí: hoy la plataforma registra y consume datos reales desde PostgreSQL**, y la
cadena escritura → fila → lectura → auditoría está acreditada con evidencia
independiente en la base y en el registro del API. Lo que no está bajo control es
**qué código produce esos datos**: el artefacto desplegado no se puede ligar a un
commit y va ocho merges por detrás de `main`.
