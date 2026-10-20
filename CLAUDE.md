# CLAUDE.md — VinculaTerritorio

Instrucciones permanentes para cualquier agente o persona que trabaje en este repositorio.
**Hogar:** `F:\Code\VT`. **Colocado en la raíz por orden del dueño (L-021).** F4 amplía; no reemplaza.

## ⚠️ Agent Learning Loop — L4 ACTIVE (2026-09-23)

**Protocolo de trabajo:** Cada tarea sigue ciclo OBSERVE → RETRIEVE → PLAN → EXECUTE → VERIFY → LEARN.

- **Portabilidad:** Protocolo en `docs/agent-memory/` (no ~/.claude)
- **Enforcement:** `pnpm check:learning` valida schema, refs, verdicts
- **Recuperación:** Antes de planificar, `pnpm memoria buscar "<síntoma, error, archivo, #issue>"`. Responde **RECUERDO**, **NO_ENCUENTRO** (puede estar: reformula y busca con `git log --all -S`) o **NO_RECUERDO** (se leyeron todos los nodos y ninguno comparte una pista; vale sólo para esta memoria). «No encuentro» no es «no sé» (LEARN-046)
- **Persistencia:** Lecciones en `lessons/LEARN-###.md`, **siempre dadas de alta con `pnpm memoria nuevo`** (dos lecciones se perdieron por IDs puestos a mano); relaciones en el frontmatter (`relations:`); `INDEX.md` es **generado** (`pnpm memoria:indice`); runs en `runs/YYYY-MM-DD-*.run.json`. Tras un merge que toque lecciones: `pnpm memoria:salud`
- **Ciclo cíclico:** `/loop <intervalo> <comando>` aplica el loop a tareas secuenciales

**Verifica antes de afirmar:** `pnpm verify` + `pnpm check:learning` + tests.

**Regla de oro del dueño — el entorno antes que las pruebas (LEARN-050):** antes de lanzar cualquier suite, `pnpm preflight` (stack Docker: base, API `/health`, web), `--e2e` (puertos propios de la suite libres: 3100/3101/9190) o `--gate`; además mide la carga (CPU y conexiones de otras corridas). **Sólo LISTO permite probar**; `pnpm e2e` y `pnpm gate` ya lo ejecutan y se niegan si no. NO LISTO se arregla antes, no se reintenta. **WIP=1 también para agentes:** una suite pesada a la vez, y desde #301 lo impone un candado (`scripts/candado-suite.mjs`, fichero `.vt-suite.lock`): `pnpm verify`, `pnpm gate` y `pnpm e2e` se niegan con salida 75 si otra corre sobre el mismo árbol, y dicen su PID, comando y hora; el 29-09 diez agentes en paralelo dieron CPU al 99 %, un e2e de 73 min con 28/30 fallos de ruido y Docker caído dos horas.

Referencia completa: `docs/agent-memory/README.md` (SCHEMA.md para validadores).

---

## Arranque (Claude Code / Cursor)

```
Antes de leer nada: `pnpm preflight` y mira `arbol-al-dia` (#382). Trae origin/main con el token del .env y cuenta cuántos commits va detrás HEAD. NO LISTO = detrás con reglas cambiadas (CLAUDE.md, PROMPT_*, orquestación, skills, migraciones): avanza el árbol o trabaja en uno de origin/main. Las reglas de un árbol viejo no son las vigentes. Sin red da NO MEDIDO, y entonces `pnpm gate` y `pnpm e2e` no corren. La rama de un agente que quede detrás de una regla o una migración nueva mezcla `origin/main` antes de su puerta.
Lee MAPA.md, spec.md, gobernanza/PROMPT_NUBLE.md, gobernanza/PROMPT_CONCILIO.md y gobernanza/SESSION_STATE.json.
Revisa: docs/agent-memory/README.md (protocolo L4) + docs/agent-memory/INDEX.md (lecciones vigentes).
WIP=1. No contestes P-01..P-26. No edites definicion/.
Ingreso local: Chrome instalado, sin `--enable-automation` (`.cursor/playwright-mcp.json`). La franja de prueba automatizada no es uso adecuado.
```

**Para qué (Ñuble):** `gobernanza/PROMPT_NUBLE.md` — un solo prompt; cópialo entero. Exige tomarse el desarrollo en serio: el listón es un actor de Ñuble usando el producto, no un login mock.

Qué: `spec.md` · Carpetas: `MAPA.md` · Plan: `gobernanza/PLAN_EJECUCION.md` · Concilio: `AGENTS.md`.
Arquitectura AS-IS (diagramas, atlas de datos, API, RLS, drift): `docs/architecture/README.md` — cifras con `pnpm docs:inventario`, comprobación con `pnpm docs:check`.
GUI de producto: `specs/001-vs01-ui/design/30-shell.html` … `34-conversion-historial.html` (C1 no es look final).

## Desarrollo Local — Docker (Recomendado)

Todo debe correr en contenedores. Requerimiento: Docker Desktop.

```bash
# Setup único
pwsh docker-setup.ps1              # Windows PowerShell
# o
bash docker-setup.sh               # Linux/Mac/Git Bash

# Resultado:
# - PostgreSQL 18 corriendo en 55432
# - API NestJS en 3001
# - Frontend Next.js en 3000
# - Migraciones aplicadas automáticamente
```

Acceso: http://localhost:3000 · API: http://localhost:3001/api/v1  
Base local: **`vt`** en `localhost:55432`. **Se llama igual que la de producción** (Railway); son instancias distintas, así que antes de operar sobre una base `vt` confirma host y puerto.  
Comandos: `docker-compose logs -f` · `docker-compose down`  
Guía completa: `docs/operaciones/DEPLOYMENT-LOCAL-GUIA.md` (`DOCKER_SETUP.md` no existe desde el aplanado; corregido 13-09-2026, L-115)

**Por qué Docker:** Portabilidad, escalabilidad, evita "funciona en mi máquina".

## Producción — léelo antes de tocar nada de allá

**Repositorio: `vinculaterritorio/vt-plataforma`** (renombrado el 17-09-2026 desde
`requerimientos`; el nombre viejo redirige). El hermano es `vt-landing`.

```
navegador → plataforma.vinculaterritorio.cl     Vercel · proyecto `web` · equipo vt-5419
          → rewrite /api/v1/*                   mismo origen; cookie vt_sid HttpOnly host-only
          → vinculaterritorio-api               Railway us-west2 · 1 réplica
          → PostgreSQL 18.6 · base `vt`         69 tablas + 2 vistas · 46 con RLS FORCE (medido el 17-09)
```

Las cifras de la base son del 17-09 y **no se han vuelto a medir**: el respaldo
del 01-10 traía 76 tablas (L-171) y el inventario del árbol cuenta 73
(`pnpm docs:check`, 02-10).

`vinculaterritorio.cl` y `www` son **sólo marketing** (proyecto `vt-landing`).

### Tres trampas que ya costaron caro

1. **La instancia de Postgres tiene TRES bases: `postgres`, `railway` y `vt`.** El
   producto vive en **`vt`**. El Data UI de Railway se conecta a `railway`, que
   está **vacía de verdad** — por eso la consola dice «You have no tables» y su
   consulta de métricas falla con `pg_stat_statements does not exist`. **Es
   correcto y es benigno.** Descubrirlo costó una auditoría entera el 17-09-2026.
   Para consultar la de verdad: `ssh vt-pg 'psql "${DATABASE_URL%/*}/vt" …'`.
2. **El servicio enlazado al directorio es `Postgres`, no el API.** `railway logs`
   sin `--service vinculaterritorio-api` lee los logs de la base y parece que el
   API no registra nada.
3. **Mezclar a `main` NO despliega el API.** Actualiza Vercel (la web) y deja
   Railway donde estaba (#70). El 17-09 eso dejó producción **veinte horas** con
   ocho merges sin desplegar, uno de ellos un arreglo de datos.

### Desplegar el API

```bash
bash scripts/desplegar-api.sh          # despliega el HEAD de main
bash scripts/desplegar-api.sh --forzar # aunque el árbol esté sucio o no sea main
```

Se niega con el árbol sucio —el commit anunciado sería el de git y el código
subido otro; **una identidad falsa es peor que ninguna**— y fuera de `main`.
Imprime el punto de retorno antes de subir. Fija `VT_COMMIT` como variable del
servicio y luego sube: el CLI de Railway **no admite `--build-arg`**.

**Limitación escrita, reducida (#237) y no cerrada:** desde #237 el `Dockerfile`
hornea el commit en la imagen (`apps/api/.vt-commit`, root y 0444) a partir del
argumento `VT_COMMIT`, y la app lo prefiere a la variable del servicio. Qué pasa
según lo que se haga desde el panel de Railway:

- **Rollback que REUTILIZA la imagen** de un despliegue anterior: si esa imagen
  se construyó después de #237 con el commit horneado, dice su commit de verdad
  aunque la variable del servicio apunte al nuevo.
- **«Redeploy» que RECONSTRUYE** un despliegue viejo: construye el código viejo
  con la `VT_COMMIT` que tenga el servicio EN ESE MOMENTO, es decir, la del
  último `desplegar-api.sh`. El fichero horneado **miente** (commit nuevo sobre
  código viejo), y como manda sobre la variable, **fijar la variable a mano
  después no lo corrige**: sólo sirve fijarla al commit correcto ANTES de
  reconstruir, o reconstruir otra vez tras fijarla. Lo mismo vale para
  cualquier reconstrucción que no pase por `desplegar-api.sh`.
- **Imagen anterior a #237**: no hay fichero útil y manda `VT_COMMIT` del
  servicio; tras una vuelta atrás hay que fijarla a mano. Que Railway entrega la
  variable del servicio como argumento de construcción **quedó medido el 01-10**
  (L-171: `/health` publica el commit); si alguna vez `.vt-commit` sale
  `desconocido`, es que dejó de hacerlo.

### Migrar la base antes de desplegar

`desplegar-api.sh` **no aplica migraciones**, y van antes que el API. Se sigue
`docs/operaciones/RUNBOOK_MIGRACIONES_PRODUCCION.md` (#302, LEARN-053): respaldo
sin `--no-owner`, **ensayo obligatorio sobre una copia con los propietarios de
producción**, y luego `migrar.mjs` como `vt_migrator`. En producción
`schema_migration` es del superusuario y el migrador **no puede borrar recibos**:
una migración que los borre (la 0072) se aplica a mano como superusuario, con su
recibo. Ni `pnpm gate` ni el ensayo de `migrar.mjs` ven ese fallo.

### Comprobar que llegó

```bash
node scripts/vigilar-produccion.mjs    # pnpm vigilar
```

Mira cuatro cosas: portada, que el proxy resuelva el API (`/api/v1/session` → 401,
un **404 ahí** es la firma de que el proxy no resuelve), que Vercel tenga el
`HEAD` de `main`, y —desde #173— **que el commit que el API anuncia al arrancar
coincida con `main`**:

```
api=a6989b7e  main=a6989b7e
✓ el API corre el HEAD de main
```

El API escribe `[build] commit=… entorno=… arrancado=…` al arrancar y, desde
#237, **publica el mismo SHA en `/health`** (campo `commit`). El vigía lo lee de
ahí primero, sin CLI de Railway, y usa el log sólo de respaldo; si ninguno da un
SHA, NO MEDIDO.

**Qué publica `/health`, y sólo eso:** el SHA de git del código desplegado
(hexadecimal de 7 a 40, validado) o `null`. Ni versiones de paquetes, ni de Node
o Nest, ni `NODE_ENV`, ni hosts, ni nada más del entorno: un valor de
`VT_COMMIT` que no sea un SHA sale como `null`, nunca reflejado. **Por qué el SHA
sí**, aunque el endpoint es público y sin sesión: el repositorio es privado, así
que el SHA no lleva a código ni a versiones de dependencias —es una etiqueta
opaca para quien no tiene acceso—, y a cambio cierra el falso verde del vigía,
que costó veinte horas el 17-09. Hasta el 28-09 esta sección decía que `/health`
no publicaba versiones; el dueño pidió el SHA (#237) y esa orden, posterior,
manda. El balance está escrito en `health.controller.ts`.

### Qué significa que `/health` diga `ok`

Desde #175, `base-de-datos: ok` significa **que las siete tablas mínimas están**,
no sólo que la conexión responde. Antes hacía `SELECT 1` y una base vacía lo
pasaba igual. Si falta esquema: `caido` + `nota: "esquema incompleto"` + **503**,
y los nombres de tabla al log, nunca a la respuesta.

`asistencia-ia: ok` no prueba Gemini real (#75): mide el interruptor propio, no
llama al proveedor. Por eso su `latenciaMs` es `null`, igual que la de la base
cuando no hay base configurada; hasta el 15-10 salía `0`, y «0 ms» se leía como
una latencia medida (#332, S-30).

## Variables de Entorno — REGLA CRÍTICA

**ÚNICA FUENTE DE VERDAD: `F:\Code\VT\.env`** (raíz del proyecto)

- ✅ **USAR SOLO:** `F:\Code\VT\.env`
- ❌ **NO CREAR:** `.env.local`, `.env.docker`, `.env.example`, `.env.production`, `apps/api/.env`, `apps/web/.env`, etc.
- **Cómo se carga:** `apps/api/src/main.ts` → `process.loadEnvFile()` al arrancar (Node >=20.12)
- **Precedencia:** entorno real > este archivo > valor por defecto en código
- **En Vercel:** Environment Variables del proyecto (este .env no existe allá)

**Instancia crítica:** El usuario ha insistido múltiples veces. Esta es una regla PERMANENTE.

**GitHub — regla de oro del dueño (LEARN-049):** todo `gh` sobre `vinculaterritorio/vt-plataforma` y su Project va con **`GITHUB_TOKEN_CLASIC` del único `.env` raíz** como `GH_TOKEN`, nunca con la cuenta activa de `gh`. En Bash usa `bash scripts/gh-vt.sh <orden gh>`; en Windows PowerShell usa `./scripts/gh-vt.ps1 <orden gh>`. Ambos leen el token sin imprimirlo, exigen la identidad `vinculaterritorio` y se detienen si no coincide. «No tengo acceso al tablero» sin haber usado uno de estos wrappers es un error de memoria, no un NO MEDIDO.

## Operación del backlog — peso, modelo y esfuerzo (05-10-2026)

Regla para repartir el trabajo de construcción. El backlog se mide, no se
recuerda: `./scripts/gh-vt.ps1 issue list --repo vinculaterritorio/vt-plataforma --state open --limit 300` en PowerShell, o `bash scripts/gh-vt.sh issue list --repo vinculaterritorio/vt-plataforma --state open --limit 300` en Bash.
y, antes de tomar una issue, `git log --oneline --grep="#<n>\b" -E`: el 05-10
había **51 abiertas y 27 de ellas ya tenían commits en el `main` local**, que iba
71 commits por delante de `origin/main`. Una issue abierta no es trabajo
pendiente; puede ser trabajo sin empujar, sin medir o sin cerrar.

**1. Clasificar antes de construir.** Toda issue abierta cae en una de cinco:

| Clase | Qué es | Qué se hace |
|---|---|---|
| **Cierre** | Hay commits en `main` que la nombran: es **candidata a verificación**, no un cierre | Tabla criterio → fichero o prueba → resultado → SHA; `## Evidencia`; revisión de Codex; y sólo entonces `gh issue close`. Un número en `git log` no acredita un criterio, y `verify`/`gate`/`e2e` globales tampoco. Si un criterio no se cumple, pasa a Construcción por lo que falta |
| **Construcción** | No hay commit que la resuelva | Pareja constructor + `qa` (LEARN-043), según el peso de abajo |
| **Interina** | Código en `main` bajo decisión interina del dueño | No se cierra: falta la ratificación. Se anota qué se desharía si decide lo contrario |
| **Decisión** | `decision-humana`, P-*, credenciales | El agente prepara el brief y se detiene. No construye «por si acaso» |
| **Épica** | Contenedor (#4…#7, #304…#308) | Se cierra sola cuando cierran sus hijas; no lleva modelo |

**2. Peso.** Se suma un punto por cada «sí»; el peso es de **lo que falta**, no
de la issue entera:

- ¿Toca más de una capa (base, API, contrato, web, `packages/ui`)?
- ¿Lleva migración, RLS, permisos, sesión o datos personales?
- ¿Hay que diagnosticar (la causa no está escrita en la issue)?
- ¿El criterio exige navegador, `pnpm e2e` o `pnpm gate` para acreditarse?
- ¿Toca producción o una puerta/vigía (algo que puede dar verde de más)?

**El dial es el esfuerzo, no el modelo** (criterio del dueño, 05-10). El modelo
es el de la sesión (Opus 5.5) y sus cinco niveles de esfuerzo se corresponden
con los cinco pesos:

| Puntos | Peso | Esfuerzo (constructor) | QA | Ejemplo |
|---|---|---|---|---|
| 0 | **XS** | bajo (`low`) | prueba estática, sin agente | un literal a token, un nivel de encabezado |
| 1 | **S** | medio (`medium`) | medio | un componente de `@vt/ui`, un mínimo desalineado |
| 2 | **M** | alto (`high`) | alto, en navegador | un patrón repetido en varias pantallas |
| 3 | **L** | muy alto (`xhigh`) | alto, modo CONTRA | contrato + API + web; migración con RLS |
| 4–5 | **XL** | máximo (`max`), **con plan antes** y partida en issues L o M | muy alto | un agente de IA nuevo; 24 operaciones sin pantalla |

- **Si el resultado no es el esperado, primero se sube un nivel de esfuerzo y se
  repite; el modelo se cambia después**, y sólo cuando el nivel máximo tampoco
  alcanza. Tope de tres vueltas por issue (BoundedLoop): a la tercera se
  escribe qué falla y se le lleva al dueño, no se sigue subiendo. Un bloqueo
  externo (facturación, credencial, decisión) no se reintenta: se documenta una
  vez y se toma la siguiente desbloqueada.
- **Hacia abajo sí se cambia de modelo, por coste:** el trabajo de oficina
  (etiquetas, campo `Estado` del tablero, listados) va con `haiku`. **Nunca**
  para redactar `## Evidencia`: eso lo firma quien midió.
- **Supervisor** (la sesión principal): esfuerzo alto como suelo. Vuelve a
  medir, mezcla `--no-ff`, corre la puerta y toca producción. Eso no se delega.
- **Sube un nivel** todo lo que toque RLS, sesión, migraciones de producción o
  una puerta: ahí un error barato de escribir es caro de encontrar. **No se
  baja** porque la issue diga P3: la prioridad no es el peso.
- La herramienta `Agent` sólo recibe `model`; el esfuerzo sale del frontmatter
  del agente (`.claude/agents/*.md`) o de la sesión. Los cinco agentes no lo
  fijan hoy. **Qué esfuerzo corre de verdad un agente convocado es NO MEDIDO**
  (05-10): al tomar una issue se publica el esfuerzo configurado, no el supuesto.
- **Hay un supervisor independiente** (orden del dueño, 05-10): fue Codex hasta
  que se quedó sin cuota ese mismo día, y desde entonces es **Agy (Gemini)**.
  Quien lo sea, sus observaciones llegan como comentarios en la issue —las
  generales, en #242— o por el dueño, y se leen y se contestan **antes** de
  cerrar. Ignorar un aviso de seguridad, relajar una puerta o tocar producción
  se le consulta antes de hacerlo, no después. El supervisor revisa en sólo
  lectura y dictamina; **no ejecuta suites ni cierra issues**, y su dictamen
  estático favorable no es un cierre: quién da el visto bueno final lo decide
  el dueño. Lo que diga se comprueba contra el árbol como lo de cualquier otro
  agente (LEARN-060).
- **«Toca producción» no es una autorización.** Empujar `main` (despliega la
  web), desplegar el API y migrar la base son tres actos; cada uno necesita su
  orden.
- El modelo no compra tiempo de máquina: `pnpm verify`, `pnpm gate` y `pnpm e2e`
  cuestan lo mismo con cualquiera, y siguen siendo una a la vez (LEARN-050).

**3. Orden.** Primero la clase **Cierre** entera (es valor ya pagado), con una
sola corrida de `pnpm verify` + `pnpm gate` + `pnpm e2e` sobre el HEAD que se
empuja; después **Construcción** por prioridad; las **Decisiones** se le
presentan al dueño juntas, no una por sesión.

## Estado actual (rama `main`, reconciliado el 02-10-2026 — #242, L-176)

> Lo primero que lee cada sesión. El 17-09 se corrigió fichero a fichero (#27,
> cerrada el 24-09). El 02-10 se volvió a medir lo que cambia de un día a otro:
> árbol, producción, issues y tablero. Las filas S-001…Tokens no se re-midieron
> el 02-10: conservan su fecha. Medición completa, con cada orden:
> `gobernanza/evidencia/issue-242/RECONCILIACION_2026-10-02.md`.

| Medido el 02-10-2026 | Valor |
|---|---|
| `main` local | `698c4c5` con `pnpm verify` exit 0, 16 de 16 (supervisor). Después entraron 3 commits (`3c7e17d`), sin medir. **Sin empujar:** 11 commits por delante de `origin/main` (`e0afd12`) |
| Producción | `pnpm vigilar` exit 0: API y web en `e0afd12`, que es `origin/main`, no el `main` local. **Ese despliegue no tiene asiento en el LEDGER** (el último registrado es `5802c85`, L-174) y la migración `0076` en producción está sin comprobar |
| Sin medir | `pnpm gate` y `pnpm e2e` sobre el commit de hoy (último gate: 28/28 en L-175; e2e sin corrida limpia, #301) |
| Issues | 188: 52 abiertas, 136 cerradas. `readiness-v1`: 83, con 46 abiertas |
| Tablero | 273 ítems (144 issues, 129 PR). Épicas #304…#308 En curso; **#4 y #5 Bloqueadas**. `Status` es de fiar; `Estado` no: 20 cerradas lo conservan viejo y 14 abiertas no lo tienen |
| Hecho y sin cerrar | #310, #311, #312, #313, #315 y #276: arreglo ya en el `main` local; falta empujar, medir y cerrar con `## Evidencia` |
| Cifras A/B/C del acta | **NO MEDIDO.** El acta no define cómo se puntúa cada dimensión; las últimas con desglose son las del 27-09 (global ≈74) |

| Spec | Estado | Detalle |
|------|--------|---------|
| **S-001** | ✅ Completado | OAuth2 PKCE + mock OIDC (1.865ms), HttpOnly SameSite cookies |
| **S-002** | ✅ Completado | Identidad canónica: `UNIQUE (provider, subject)` en `0001_identity_core.sql:44`, JIT en `auth.controller.ts:316`, cero merge por email (#35, cerrada 17-09) |
| **S-003** | ✅ Completado | Context Switching modal, ADR-026 server-side validation, RLS |
| **S-004** | ✅ Completado | Needs List con filtros (status, search) |
| **S-005** | ✅ Completado | `apps/web/src/app/(protected)/needs/[id]/page.tsx` con panel de IA; `structure-with-ai` consumido desde `services/needs.ts` |
| **S-009** | ✅ Completado | Aislamiento multi-tenant: `vt_app_runtime NOLOGIN NOBYPASSRLS`, need ajena → 404 indistinguible, `db/tests/cross-tenant.sql` (#42, cerrada 17-09) |
| **Tanda 1 UI** | ✅ Completado | Input, Textarea, Select, Checkbox, Radio (DoD 7/7, WCAG AA) |
| **Tanda 2 UI** | ✅ Completado | Combobox, Alert, Toast, Card, Skeleton, Empty State — los seis en `packages/ui/src/components/` |
| **CODE-03** | ✅ Completado | Gate G-CODE-03 cerrado (L-051) con 29 controladores y 1192 pruebas en 93 ficheros (17-09). Hoy: 33 ficheros `*.controller.ts` (`git ls-files`, 02-10) y 212 rutas (`pnpm docs:check`); la última puerta contó 2038 pruebas de API (L-175) |
| **E2E Tests** | ⚠️ Suite completa sin re-medir | Los 6 de **#168** y los 10 que arrastraban: **25/25 en dos corridas seguidas** (23-09, rama `fix/209-168-alta-organizacion`, con #209). Desde #301 **no se detiene el stack de Docker**: Playwright levanta los suyos en 3100/3101 contra la base `vt_e2e`, que `pnpm e2e` reconstruye desde `db/migrations` en cada corrida. La suite completa no se volvió a medir en limpio |
| **Tokens** | ✅ Verificado | 56/56 contraste AA (medido 14-09-2026), `tokens.css` centralizado. Escala tipográfica `--vt-type-*` publicada (#102); tema y densidad conmutables (#103, cerrada 17-09) |
| **Producción** | ✅ Persistencia demostrada | Auditoría del 17-09: cadena escritura → fila → lectura → auditoría acreditada en PostgreSQL **y** en el log del API; RLS verificada bajo `vt_app_runtime` (sin tenant → 0 filas). Acta: `gobernanza/evidencia/AUDITORIA_PERSISTENCIA_PRODUCCION_2026-09-17.md` |

**Rama:** `main` es el tronco. `dev` existe en el remoto y está **muy por detrás**:
no se trabaja sobre ella ni se mezcla hacia ella sin decisión del dueño.

### Retomar aquí (14-10-2026) — 7 cerradas y desplegadas; #352 en construcción

Manda este bloque. Los «Retomar aquí» de más abajo son historia fechada.
Asientos: LEDGER L-218 a L-222. Actas: `gobernanza/gates/CONCILIO_2026-10-14_ACTA.md`.

- **Cerradas el 14-10:** #360, #361, #364, #363, #357 (la interina I-19 —sólo responde la invitada— quedó ratificada por la orden de cierre del dueño), #359 y #351.
- **Producción:** web y API en `15142f0b` (despliegue `6e49ffbd`; punto de retorno `8aabe028`). Base con **84 de 84** recibos: la 0094, la 0096, la 0098 y la 0095, todas con ensayo sobre copia fiel. La Secretaría Técnica pasó a `operador` con 3 `gestor_regional` (guion `scripts/datos/359-*.sql`). `pnpm vigilar` dice que está al día. **NO MEDIDO:** el comportamiento con una sesión real; espera la cuenta de prueba (#348).
- **En curso al cerrar:**
  - **#352** (la web del matching de la Secretaría): la construye un agente `frontend` en su árbol, rama `claude/352`, sin entregar. Al retomar: mirar sus commits, hacer CONTRA y puerta, integrar y cerrar.
  - Después: **#353**, y luego **#358**.
- **Otra sesión trabaja en paralelo** en `origin/claude/lucid-gates-58krcc`, con #358 en construcción. Reservó la **0099** sólo en su rama: antes de numerar una migración, mirar esa rama. Esa misma rama fue el PR #362, cerrado sin mezclar; lo que valía quedó rescatado (etiqueta `rescate/pr362-lucid-gates-20261014`). Si alguien deja tomado `.vt-suite.lock` sin ninguna suite corriendo, se retira el fichero (no el proceso), como dice su propio mensaje.
- **Esperan al dueño:**
  - #355: qué organización es el GORE; de eso dependen #331 y lo que falta de #332;
  - #314, grupo 2: quién postula;
  - S3 de #351: el operador que se propone, se invita y se acepta a sí mismo;
  - #348: la cuenta de prueba;
  - #335, §8.
- **Reglas del dueño del 14-10:**
  - Todo pasa por el concilio («consulta siempre con el concilio»).
  - Se mide por issues cerradas.
  - **Un solo constructor con árbol propio a la vez:** cinco en paralelo saturaron la máquina y dejaron la puerta sin poder correr durante horas. `.vscode/settings.json` deja fuera de VS Code los árboles de trabajo.
  - Cada árbol se retira en cuanto se integra o se cierra su pieza; lo que no esté en `main` va antes a una etiqueta `rescate/`.
- **Trampa:** para desplegar, el árbol principal tiene que estar en `origin/main`, porque `railway up` sube el directorio enlazado. Si `.claude/orquestacion.json` trae cambios ajenos: guardarlos como parche, `git reset --keep origin/main`, desplegar y volver a aplicar el parche.

### Retomar aquí (09-10-2026) — #67 y la épica #307 cerradas; #343 a medias; capacidades en main, falta navegador y API

> **Histórico (14-10).** Lo vigente está en el bloque del 14-10.

- **REGLA DEL DUEÑO (09-10): todo se decide en el concilio, y las preguntas del
  orquestador pasan primero por él.** Tres etapas (LEARN-067, modelo
  `karpathy/llm-council`): opiniones independientes de `backend`, `frontend`,
  `bi`, `ui-ux` y `qa` como CONTRA → revisión cruzada anónima con orden →
  síntesis de quien preside, que no opina. El CONTRA va **antes** de mezclar.
  Acta en `gobernanza/gates/`. Al dueño le llega la recomendación del consejo,
  no una lista de dudas.
- **El concilio del 09-10 NO ratificó capacidades tal cual** (L-205, acta
  `gobernanza/gates/CONCILIO_2026-10-09_ACTA.md`): I-13 modificada, I-15 con tres
  condiciones, y **el API no se despliega** hasta cerrar los huecos de
  segregación (otra gestora reescribe una capacidad ajena y valida su texto; la
  autora quita un sello ajeno) y recorrer en navegador. Primera tarea: las
  pruebas que hoy fallan. Migración **0091** reservada (quién editó por última
  vez). Orden decidido: huecos de capacidades → #343 → #337.
- **La épica #307 se reabrió** por decisión del concilio: #67 queda cerrada con
  su alcance (guion probado en local, un rol), y la corrida en producción y por
  roles vive en una hija nueva, bloqueada por la cuenta de prueba.

Asientos: LEDGER L-201 (rectificado por L-202), L-203, L-204 y L-205. Detalle, cifras
y pasos: `gobernanza/evidencia/issue-242/CIERRE_JORNADA_2026-10-09.md` (su §10
manda sobre las anteriores).

- **Abiertas: 13** (medido tras el concilio: #5, #307, #314, #327, #329, #330, #331, #332, #348,
  #335, #337, #343, #344). Hoy se cerraron **#67** (humo autenticado: guion listo y
  probado en local; producción espera la cuenta de prueba, D-3) y la épica
  **#307**, que el concilio reabrió horas después (ver arriba). #346 y #342 se cerraron el 08-10 (L-200) y están en producción.
- **#343** (la universidad invitada ve el desafío y responde): rama
  `worktree-agent-a1b78bf702931b18a`, empujada como `origin/claude/343`, **sin
  integrar**. Base, API y contrato medidos; migración **0089** sellada y
  ensayada sobre copia de producción (limpia; producción tiene 0 invitaciones,
  el relleno se probó aparte: 4 de 4). La web está en un commit **WIP**
  (`dc25f79`): falta revisarla contra los ocho criterios, lint, suite completa
  de la web, `axe`, navegador y CONTRA. No hay una corrida completa del API sin
  rojos sobre la rama (los tres últimos fueron de reloj, con la CPU al 100 %).
- **#330 y #344 punto 2** (capacidades): en `main` y empujadas, **con los
  arreglos del CONTRA integrados** (`9d0bc33`, entrega de Agy) y la suite
  completa del API en verde sobre `c08a51a` (163 de 163 ficheros, 2480 en
  verde). **Siguen abiertas:** faltan el recorrido en navegador y desplegar el
  API (autorización específica del dueño). Hasta entonces la web de producción
  ofrece editar una capacidad y el API de producción no tiene
  `PATCH /capabilities/:id`. #344 tiene siete puntos: el 2 no la cierra.
- **#337** la construye Agy en `agy/337` (`.claude/encargos/agy-337.md`); la
  **0090** está reservada para ella. Siguiente migración libre: **0091**.
- **Un solo integrador (L-202, LEARN-065):** mezclar en `main` y escribir
  LEDGER, `SESSION_STATE.json` y `.claude/orquestacion.json` es de la sesión
  principal. Un trabajador entrega en su rama y comenta en la issue. Toda
  entrega se integra o se contesta en la sesión en que se ve, y el encargo dice
  qué sigue al entregar. Si un trabajador se desvía, primero se revisa el
  encargo.
- **Interinas nuevas, a ratificar:** I-13 a I-16 (capacidades), en
  `gobernanza/DECISIONES_INTERINAS_2026-10-07.md`.
- **Puerta:** `pnpm verify:quick` pasa entera y la suite completa del API
  también (`c08a51a`, base limpia). **`pnpm verify` completo, `pnpm gate` y
  `pnpm e2e`: NO MEDIDO.** `vt_dev` acumula datos de corridas (166 capacidades)
  y hace fallar tres pruebas HTTP de capacidades: limpiar o reconstruir.
- **La rama de CI se retiró** por orden del dueño (`ci/238-verify-yml`: local,
  árbol y remota). Al cerrar un PR sin mezclar se borran su rama y su árbol en
  el acto: si no, vuelve a salir como «pieza sin integrar».
- **Raíz ordenada:** los informes sueltos están en
  `gobernanza/historico/2026-09/` y los guiones que nada llama en
  `scripts/legado/`. No se dejan ficheros sueltos en la raíz.
- **Trampas del día:** (1) la CPU estuvo entre 76 % y 100 % por otro proyecto
  de la máquina (Agents Learning Loops): con eso una suite completa da rojos de
  reloj, y `pnpm preflight` lo dice; (2) el trinquete del contrato sólo se
  exige en corrida completa: una corrida enfocada con «omitidas» no lo acredita
  (LEARN-066); (3) tras mezclar una rama en `main` se corre `pnpm verify:quick`
  **y, si toca el API o el contrato, la suite completa del API**, antes de dar
  nada por integrado: la de capacidades traía tokens inexistentes, dos rojos
  de la web y dos del API (uno, el trinquete), y los del API estuvieron en
  `origin/main` unas horas porque la rápida no los ve; (4) con `MSYS_NO_PATHCONV=1` una
  ruta `/tmp/…` pasada a `node` se rompe: `cygpath -w`; (5) un agente en
  segundo plano que espera CPU no confirma nada: pedirle commits pequeños desde
  el principio.
- **Del dueño:** autorizar la 0089 y el despliegue del API cuando #343 esté
  verificada; ratificar I-13 a I-16; qué hace una universidad con un solo
  gestor para validar; las ramas del 02-10 y el stash de `main`.

### Retomar aquí (08-10-2026, tarde) — #333 cerrada; #311 y #314 g1 en main; #346 y #342 en ramas

> **Histórico (09-10).** #346 y #342 se cerraron y desplegaron el 08-10 (L-200);
> lo vigente de aquí son las trampas.
Asientos: LEDGER L-198 y L-199.

- **Cerrada: #333.** Con sus cuatro criterios; el tercero, cumplido en parte
  (la migración se aplicó con 4 membresías fuera de regla sin resolver, por la
  interina I-4). Qué se hace con esas 4 y con 8 necesidades en organizaciones
  que no son empresa es del dueño (D-6).
- **En `main` y sin cerrar: #311.** Evidencia redactada contra sus criterios en
  `gobernanza/evidencia/issue-311/`. **Falta comprobar que Vercel desplegó la
  web**: para `56b88dc` no publicó estado y el vigía dio NO MEDIDO en `sha-web`.
  Con la web desplegada: publicar ese comentario y `gh issue close 311`.
- **#314:** su grupo 1 (incidentes de seguridad, de Codex) está en `main`. La
  issue sigue abierta: quedan los grupos 2 a 4.
- **#346:** construida y revisada en la rama `claude/346` (`8f7ab3d`). No se
  integra aún: su criterio «la base no admite un otorgamiento con origen de
  reclamo nuevo» lo cierra la migración de #342. Después: navegador y e2e.
- **#342:** partida en A (API y contrato), C (migración **0087**) y B (web). La
  0087 lleva además el endurecimiento de `platform_admin` (decisión del dueño)
  y el criterio de #346. Va sobre `claude/346`. Pasos y criterio en
  `.claude/orquestacion.json`.
- **Cola después:** #343, #330, #327, #329, #331, #332, #337, #335 etapa 2.2,
  y los puntos 1 y 2 de #344. Ahora las issues se pueden leer: clasificar con
  sus criterios, no de memoria.
- **Hay otra sesión empujando y desplegando** con la identidad
  `vinculaterritorio`: el 08-10 metió `04eac4e` (AI-01, prompt v2, migración
  0086) entre una verificación y su empuje. Antes de empujar: `git fetch` y
  comprobar que el remoto no se movió; antes de numerar una migración, mirar
  `origin/main`.
- **Trabajadores:** Codex **fuera** (sin tokens); su trabajo, en
  `rescate/codex-314-20261008`. Agy entregó la revisión de #333 y #311. **A un
  agente externo no se le da por parado midiendo sólo commits**: mirar `git
  stash list` y preguntar al dueño. Su encargo va en `ENCARGO.md`, en la raíz de
  su árbol; el dueño les avisa.
- **Orquestación:** `.claude/orquestacion.json` es lo que se le declara al
  control del mod `consumo` (cola, fuera, declarado, pasos); la decisión del
  control va a `.claude/orquestacion.local.json`, sin versionar.
- **Trampas del día:** (1) correr una suite en un árbol de agente exportando el
  `.env` entero fija `NODE_ENV=development` y rompe vitest y el build de Next:
  se exporta todo menos `NODE_ENV`; (2) nunca dos actividades en un mismo árbol
  de agente; (3) `scripts/integrar-rama.sh` no corre el lint: correrlo antes de
  empujar; (4) un `index.lock` huérfano en `.git` se retira sólo tras comprobar
  que no hay ningún `git.exe` vivo; (5) un `GITHUB_TOKEN_CLASIC` caducado para
  el cierre de issues y el guion de integración: se le pide al dueño ese mismo
  día, con la prueba del 401.
- **NO MEDIDO:** `pnpm gate`, `pnpm e2e`, un ingreso real en producción, y la
  web de producción con #311.

### Retomar aquí (07-10-2026) — orquestación del cierre, producción desplegada y #333 a medias

> **Histórico (08-10).** #333 ya está migrada, desplegada y empujada; lo que
> sigue vigente de aquí son las decisiones, la cola y las trampas.
Asientos: LEDGER L-185 a L-194. Decisiones: `gobernanza/DECISIONES_DUENO_2026-10-07.md`
y `gobernanza/DECISIONES_INTERINAS_2026-10-07.md`.

- **Modo de trabajo que ordenó el dueño (07-10):** las dudas de producto no
  detienen: se deciden de forma **interina** (la opción más protectora y
  reversible), se escriben y se construye. Cada pieza se empuja al pasar la
  puerta. Al terminar las issues, se prueba la plataforma completa (`pnpm e2e` y
  recorrido en navegador por rol). Lo retomas con
  `/loop Orquesta el cierre de todas las issues abiertas…` (el texto completo
  está en L-194).
- **Producción (L-192):** base migrada hasta la **0084** (72 de 72) y API en
  `6a6586c`, con respaldo en
  `~/.vinculaterritorio/respaldos/vt-prod-antes-de-0077-0084-20261007.dump`. La
  web corre el HEAD que se empuje. Cómo se llega a la base está, por fin, en
  `RUNBOOK_MIGRACIONES_PRODUCCION.md` (`scripts/psql-como-migrador.mjs`; la copia
  del ensayo se crea con `OWNER vt_migrator`). El dueño dio la orden de migrar y
  desplegar para el 07-10 y dijo «despliega cuando pase la puerta» para #333.
- **Cierre real del 07-10 (L-197), manda sobre lo de abajo donde difiera:**
  17 issues abiertas. `origin/main` en `67e85e9`, desplegado en la web. **#345
  cerrada**: los diez puntos de Agy están integrados; Agy quedó libre y puede
  tomar #311 en `agy/311`. `main` local va **6 commits por delante**: #333, la
  decisión del dueño L-196, LEARN-063 con `scripts/integrar-rama.sh` y el skill
  `integrar-rama`. **Integrar cualquier rama: sólo con ese guion** (un `git
  merge` detrás de un `;` corrió ese día en el árbol principal). El dueño cerró
  la jornada con «mañana continúa con #333».
- **OJO: #333 ESTÁ CONFIRMADA EN EL `main` LOCAL Y NO EMPUJADA, A PROPÓSITO.**
  `main` local lleva, sin empujar, la pieza #333 entera
  (migración `0085_rol_y_tipo_de_organizacion_van_atados.sql`, ya aplicada en
  `vt` y `vt_dev` locales). **No hagas `git push` todavía:** empujar despliega
  la web, y con la web nueva y el API viejo las empresas reales no pueden
  registrar necesidades. Tampoco hagas `reset`: es el trabajo. La construyó el
  agente `backend`; el QA en modo CONTRA la dio por buena con arreglos; la
  puerta dio dos rojos y el agente aplicó las trece correcciones (L-195): web
  1488 de 1488; API 2286 de 2288 en su única corrida completa, con los dos rojos
  arreglados después y medidos a solas; SQL 27 de 27; ensayo de la 0085 sobre
  copia fiel de producción con los mismos md5 antes y después. **Falta, en este
  orden:** (1) reiniciar `vt_api` (`docker restart vt_api`); (2) `pnpm verify`
  completo; (3) validar en navegador los cuatro sitios de «Registrar necesidad»
  y los selectores de rol; (4) **migrar la 0085 en producción con ensayo sobre
  copia fiel → desplegar el API desde un `git worktree` del commit local → y
  sólo entonces `git push`**; (5) `pnpm vigilar`; (6) cerrar #333 con evidencia.
- **Qué arregla #333:** el dueño vio «Registrar necesidad» dentro de una
  universidad. El permiso miraba sólo el rol; en producción hay una membresía
  `representante_empresarial` en una universidad y un `gestor_institucional` en
  una organización `estado`. Interina I-4: rol y tipo van atados.
- **Orquestación entre agentes.** Estado declarado en
  `.claude/orquestacion.json`; lo muestra el mod `consumo` 0.4.2 (`/consumo
  agentes`). **Codex está fuera por cuota**; sus cinco puntos de #344 están
  integrados y dejó #314 grupo 1 a medias, sin confirmar, en `F:/Code/VT-codex`
  (rama `codex/314-incidentes`: `IncidentsPanel` y `services/security.ts`).
  **Agy** trabaja #345 en `F:/Code/VT-agy` (rama `agy/345`): al cierre, 5 de 10
  puntos confirmados y el sexto en curso, sin empujar ni PR. Cuando entregue:
  revisar contra el árbol, re-medir sus pruebas, integrar con `merge --no-ff`.
- **Cola, en orden:** #333 → **#346** (P0: retirar la ruta y el botón de
  reclamar la administración de la plataforma; los textos ya salieron) →
  **#342** (P0: un gestor otorga «Gestor regional» a ajenos y ese rol escribe
  el catálogo de financiamiento) → **#343** (la universidad invitada no ve el
  desafío) → #330, #327, #329, #331, #332 (desbloqueadas por las interinas) →
  #337, #335 etapa 2.2, #314, #311, puntos 1 y 2 de #344.
- **Esperan al dueño y no se pueden derivar:** la cuenta de prueba de
  producción (#67, que retiene la épica #307), `GEMINI_TIER=paid` (#5), y D-4 de
  #320 (qué comuna es cada necesidad de producción).
- **Decidido por el dueño al cierre del 07-10 (L-196):** «nadie puede
  administrar o auto administrar su organización; ese rol y acción sólo queda
  disponible para la administración». Ningún rol de organización da, cambia ni
  revoca membresías, ni invita, ni edita la ficha de su organización: sólo la
  administración de la plataforma. Hoy `gestor_institucional` y
  `gestor_regional` sí pueden; **hay que retirárselo** (API, contrato y
  pantallas `/memberships` y `/admin/memberships`). Se construye en **#342**,
  que con esto sube al primer lugar de la cola junto con #346.
- **Puerta:** `pnpm verify` dio **18 de 18 por primera vez** (L-189, L-191). El
  aviso de `braces` es un riesgo aceptado con fecha: **el 19-10-2026 el paso se
  pone rojo solo** y obliga a volver a decidir (`gobernanza/RIESGOS_ACEPTADOS.json`).
  `pnpm gate` trae un paso nuevo, «migraciones no validan a ciegas» (#339).
  **`pnpm gate` y `pnpm e2e` no se corrieron el 07-10.**
- **Trampas del día:** (1) una prueba que llama a un servicio de plataforma sin
  `withPlatformContext` y una identidad que figure en `platform_admin` pasa sin
  medir nada; (2) `/admin/dashboard` daba 500 sólo en el stack de Docker (`next
  dev --webpack` rechaza un selector sin clase en un módulo CSS; el build de
  producción lo tolera); (3) para acuñar una sesión contra el stack hay que
  apuntar `DATABASE_URL` a `vt`, porque el `.env` apunta a `vt_dev`; (4) `bash`
  lanzado desde Python en Windows puede ser el de WSL y ejecutar lo que va entre
  acentos graves: los cuerpos largos para `gh` van por fichero.

### Retomar aquí (06-10-2026) — loop de cierre y modelo de actores públicos (#325)

> **Histórico (07-10).** Lo de abajo quedó tratado o reemplazado por el bloque del 07-10: producción se migró y desplegó, #341 y #339 se cerraron, #325 y #320 tienen decisiones interinas.
Asientos: LEDGER L-181 a L-183. Lección: LEARN-062.

- **Regla de cierre del dueño (06-10):** una issue con tabla de criterios sin
  reservas, bloque `## Evidencia` y dictamen favorable **se cierra en el acto**;
  no espera otra ronda de supervisión. Si le queda una parte que es decisión del
  dueño, se cierra la parte técnica y se nombra dónde vive el resto. Con esa
  regla se cerraron las 28 de «Evidencia pendiente»; el dueño cerró además sus
  decisiones. **Abiertas: 27 de 210** (el 05-10 eran 72).
- **`main` está empujado** por orden del dueño (`6f80d4d` y lo posterior). La
  web desplegó. **El API de producción sigue en `e0afd12`** y las migraciones de
  producción están sin medir: `pnpm vigilar` sale con 1 por eso. Faltan dos
  órdenes, en este orden: migrar (0077 a 0084, con ensayo según el runbook) y
  `bash scripts/desplegar-api.sh`. El arreglo crítico de `proxy-addr` (#340) no
  llega a producción hasta entonces.
- **Decisiones del dueño del 06-10:** todas en
  `gobernanza/DECISIONES_DUENO_2026-10-06.md` (LEDGER L-184). Lo que hay que
  construir a partir de ellas está en **#341**, una pieza por vuelta.
- **No hay GitHub Actions, y no se vuelve a proponer** (decisión del dueño,
  #10: «suma gasto adicional. No volver a insistir»). El PR #318 se cerró sin
  mezclar y #238 como no planificada. Tampoco se contrata GitHub Team (#9):
  siempre la cuenta `vinculaterritorio` con `GITHUB_TOKEN_CLASIC`.
- **Leer el tablero es leer también los PR y sus checks** (LEARN-062):
  `gh pr list --state open --json statusCheckRollup`.
- **Proveedor de IA:** Gemini ratificado en nivel de pago (#14, #291). Que
  `GEMINI_TIER=paid` esté ya puesto en producción es NO MEDIDO; cuando lo esté,
  `pnpm smoke:ia`. Ningún agente fuera de AI-01 se habilita (#303).
- **`pnpm verify` tiene dos rojos conocidos:** la auditoría (sólo `braces`,
  #319, sin versión parcheada) y `tests · api`, **intermitente en corrida
  completa** (1 de 5 y 1 de 3 pasadas en verde; `territorio-de-necesidad-http`,
  `m03-ciclo-del-desafio-http`, `m12-http`; cada uno pasa a solas). En la puerta
  falló una vez `cambiar-contexto-por-la-barra.test.tsx`, que a solas pasa 3 de
  3. Causa NO MEDIDA: parece carga o estado compartido. Un rojo conocido se
  relee, no se da por sabido.
- **Modelo de actores (orden del dueño, 06-10):** GORE, CORFO y SERCOTEC son
  **organizaciones**, no roles; el gobierno regional sólo observa. Evaluación y
  partición en diez piezas en #325. Hechas: suite
  `db/tests/actores-publicos-aislamiento.sql` y migración **0084** (las hijas de
  proyecto, postulación y convenio las escribe sólo la dueña del padre),
  aplicada en `vt` y `vt_dev` locales. Siguientes sin decisión: la misma
  partición en `agreement_organization`, `funding_application_item`,
  `funding_prescreen_criterion`, `meeting_participant` y `meeting_minutes`; y
  #330. **No se abre ninguna lectura ajena** hasta que el dueño diga cómo se
  distingue al observador, con qué alcance y desde qué estado.
- **#335:** etapa 2.1 hecha (`6352c75`). La 2.2 renumera sus borradores a
  0085–0089, porque la 0084 ya está tomada.
- **P-05 resuelta (opción A)** y propuesta de decisión del catálogo de agentes
  publicada en #303: sólo AI-01 se implementa; ningún agente nuevo antes de
  decidir proveedor y pago.
- **Consumo:** el mod `consumo` (`/consumo avance`) mide issues cerradas por
  semana, la parte de la factura del proyecto y la proyección de cierre.
- Si hay ficheros modificados que no son tuyos, hay otra sesión escribiendo: no
  se tocan ni se confirman, y no se abre trabajo sobre esos mismos ficheros.

### Retomar aquí (05-10-2026) — orquestación del backlog y segunda barrera (#335)

> **Histórico (06-10).** Lo de abajo quedó tratado o reemplazado por el bloque
> del 06-10: `main` se empujó, las 28 se cerraron y #335 pasó la etapa 2.1. La tabla «Estado actual»
de arriba es del 02-10 y **ya no vale** para árbol, issues ni tablero: lo medido
el 05-10 está aquí y en `gobernanza/evidencia/issue-242/CIERRE_JORNADA_2026-10-05.md`
(LEDGER L-177 a L-180).

- **`main` local va 130 commits por delante de `origin/main` (`1d6bb1c`) y 0 por
  detrás. Nada empujado, nada desplegado, ninguna issue cerrada el 05-10.**
  Sobre `004ceea`: `pnpm verify` 17 de 18 (único rojo, la auditoría de
  dependencias), `pnpm gate` «Todo pasa», `pnpm e2e` 266 de 266. Después sólo
  entró documentación.
- **Qué bloquea el empuje: #319.** Aviso alto en `braces` **sin versión
  parcheada**; un `override` no lo arregla. Aceptar el riesgo es del dueño.
- **Una sola tarea técnica activa: #335, fase 2.** El diseño
  (`docs/datos/MODELO_REAL_2026-10-03/DISENO_335_SEGUNDA_BARRERA.md`) tiene
  veredicto APPROVE_WITH_FINDINGS de Agy y la objeción de QA en su §13. Falta:
  (2.1) reescribir §4 a §7 con las nueve condiciones de §13.5; (2.2) las
  migraciones, **sólo en local**. `db/migrations/` sigue en la 0083. El agente
  se detuvo al cerrar la jornada sin tocar el diseño y dejó lo decidido, sin
  ensayar, en `DISENO_335_CONSOLIDACION_EN_CURSO.md` (`b1022c2`). No se
  decide por omisión nada de §8 ni si quien revisa escribe historia ajena.
- **Antes de escribir una migración que lea o toque filas de una tabla con RLS
  forzada (#339):** lleva `SET LOCAL row_security = off`. Sin eso
  `vt_migrator` ve 0 filas: una clave foránea queda «validada» sin mirar nada y
  un `UPDATE` de limpieza toca 0 filas en silencio. `convalidated` no es
  evidencia; la migración termina con una postcondición que aborta.
- **Siguientes, en cola y sin abrir:** #337 (la auto-activación abre la última
  organización, no la última membresía), #311 (medición en navegador a 1440 y
  390), #339.
- **28 issues están en «Evidencia pendiente»**: tienen tabla de criterios y
  evidencia publicada, y dictamen estático favorable del supervisor. No se
  cierran hasta que el dueño diga **quién da el visto bueno final**: el
  supervisor revisa en sólo lectura y no ejecuta.
- **Del dueño:** #319; #320 (D-1 a D-14); #325 (permisos por actor: ocho
  preguntas y seis que faltan); las ocho de §8 del diseño de #335; correr
  `consulta-fk-violadas.sql` en producción (sólo lectura).
- **Orden de despliegue cuando toque:** migraciones → API → web.
- **`pnpm e2e` ya tiene corridas limpias** (tres seguidas en verde el 05-10).
  Las capturas de los specs van a `test-results/`; con
  `VT_E2E_GUARDAR_EVIDENCIA=1`, a la carpeta versionada. La puerta corre sus
  suites de tres en tres (`VT_PUERTA_CONCURRENCIA`).

### Retomar aquí (02-10-2026) — reconciliación (#242) y runbook de migraciones (#302)

> **Histórico (05-10).** Los seis puntos de abajo quedaron tratados o
> reemplazados por el bloque del 05-10. `main` sigue sin empujar, ahora por #319.

1. **Empujar `main`.** Va 11 commits por delante de `origin/main` y producción
   corre `origin/main` (`e0afd12`). Antes: `pnpm verify` sobre `3c7e17d` (sólo
   está medido `698c4c5`) y `pnpm gate`.
2. **Anotar el despliegue de `e0afd12`**, que no tiene asiento, y **comprobar la
   `0076` en producción** (L-174 la dejó pendiente). Para migrar:
   `docs/operaciones/RUNBOOK_MIGRACIONES_PRODUCCION.md`, con el ensayo sobre una
   copia.
3. **Cerrar con `## Evidencia`** lo que ya está en el `main` local: #310, #311,
   #312, #313, #315 y #276. Y poner al día el campo `Estado` del tablero (20
   cerradas con valor viejo, 14 abiertas sin valor).
4. **Siguientes en «Listo» sin arreglo aún:** #296, #297, #298, #301, #316, #317.
5. **Del dueño:** fijar cómo se puntúan las dimensiones del acta (sin eso A/B/C
   es NO MEDIDO); las épicas #4 y #5 y las decisiones #291, #300, #303 y #314,
   Bloqueadas; #16 y #17 (rotar credenciales).
6. **`pnpm e2e` sigue sin una corrida limpia** (#301). Una sola sesión corriendo
   suites a la vez.

`node scripts/check-session-state.mjs` exige que `rama` sea la rama en la que se
está: en un worktree de agente falla sólo por eso, y no es un defecto del estado.

### Retomar aquí (01-10-2026) — asistente AI-01 y datos

`main` lleva `pnpm gate` 28/28 (L-164..L-168). Cerradas con evidencia: #264, #265, #284, #285, #286 y #288.

- **Asistente:** se mide con `pnpm smoke:ia` (catálogo → registro → adaptador, sin modelo de repuesto; falla si resuelve el mock). El adaptador va con `thinkingBudget: 0` (`GEMINI_THINKING_BUDGET` lo cede): sin eso no cabía en el reloj de 20 s (LEARN-051). Sólo `AI-01` está habilitado e implementado.
- **La cuota gratuita de Gemini se agota en un día de pruebas** (429 el 01-10): el producto responde 503 `VT_AI_PROVIDER_UNAVAILABLE` y deja guardar. **No se pone `provider = mock` en `ai_agent` para «arreglarlo»:** la pantalla mostraría texto fijo como si fuera de IA. Calidad con datos reales: P-27 (#14).
- **Datos:** el umbral small-N vive sólo en `apps/api/src/common/small-n.ts` (k = 5 como suelo). M-06, M-08 y M-12 llevan `valor: null` cuando no hay dato, nunca 0. Las rutas `platform.admin` pasan por `enPlataforma` y no exigen contexto.
- **Entorno:** `pnpm preflight` mide `esquema` (recibos de la base del API contra `db/migrations`) y, desde #290, `paquetes-api` y `paquetes-web`: el contenido de los `packages/*` que corre cada contenedor contra el del árbol. `docker-compose.yml` monta ya `packages/auth/src` y `packages/contracts/src` en el API (**surte efecto al recrear el contenedor**: `docker compose up -d api`), y un volumen nuevo nace con sus recibos (`postgres-init/10-migraciones.sh`). `pnpm e2e` ya **no** detiene `vt_api` ni `vt_web` (#301): corre en 3100/3101 (OIDC simulado en 9190) y contra `vt_e2e`, que se borra y se reconstruye en cada corrida; los puertos y la base se cambian con `VT_E2E_*`. **Una sola suite pesada a la vez por árbol**, impuesta por el candado `.vt-suite.lock`: el 01-10 dos sesiones contaminaron dos corridas de e2e (240 de 243, sin medir en limpio).
- **Sin decidir (dueño):** base local única (`vt`) o dos; `02a290c` declara `vt` pero el `.env` sigue en `vt_dev`. #281, #283. De esa decisión cuelga lo que #290 deja abierto: a qué base apunta `DATABASE_URL` del servicio `api` en `docker-compose.yml` y qué hacer con `vt_dev` (`docs/operaciones/CI-LOCAL.md`, «El stack local y el árbol»). El e2e ya no depende de ella: usa `vt_e2e`. Desplegar el API: producción sigue en `e243c6e`.
- Antes de empezar, mirar `git branch --no-merged main` y `git worktree list`: el 01-10 había dos trabajos con QA sin integrar desde hacía días.

### Retomar aquí (28-09-2026) — cierre V1.0 readiness

> **Histórico (02-10).** El despliegue que aquí figura pendiente se hizo el 01-10
> (L-171), con la 0071 incluida. #237, #253, #254 y #255 están cerradas; de
> #238..#244 siguen abiertas #238, #242 y #243. El método de trabajo sí vale.

`main` `6f0d90c` integra #231, #232, #235, #236, #250 y #252 (L-155): `verify:quick` 10/10; `pnpm gate` 6/27 en rojo, todos preexistentes. **Pendiente del dueño: desplegar el API**, que en producción corre `e243c6e`. La `0071` corrige el 500 que hoy da revocar o reactivar una membresía en producción. Orden: respaldo → migraciones en `vt` → `bash scripts/desplegar-api.sh` → `pnpm vigilar`. Siguiente trabajo: #237 y #238..#244 del prompt de cierre, más #253, #254 y #255.

**Cómo se trabaja ahora (LEARN-043):**
- Por issue: un agente de construcción (`backend`/`frontend`) y un agente `qa` (`.claude/agents/qa.md`), con reproducción ANTES y DESPUÉS en el navegador sobre una base clonada. El supervisor vuelve a medir.
- Se integra en `main` **sin ramas persistentes**. Merge `--no-ff`, puerta al final; sólo se empuja si la puerta no empeora.
- `pnpm gate` fuera de `F:\Code\VT` necesita `COMPOSE_PROJECT_NAME=vt`.
- `pnpm vigilar` sale con 0 (todo ACREDITADO), 1 (FALLA) o 2 (NO MEDIDO).

### Retomar aquí (21-09-2026) — PR #185

> **Histórico (02-10).** El PR #185 ya no está abierto (en el tablero, `Done`) y
> producción se desplegó después varias veces. Nada de esta lista está pendiente
> tal como se escribe. Si P-30 sigue abierta se mira en `PREGUNTAS_ABIERTAS.md`.

ONDA 1 está integrada en **`integration/reconciliacion-2026-09-17`**, con **PR #185 abierto y SIN mezclar** (`verify` exit 0, `gate` «Todo pasa»). Detalle en **L-140**. Lo que falta, todo de decisión del dueño:

1. **OK para mezclar #185.** Mezclar despliega la web en Vercel, **no el API** (#70).
2. **Producción, en este orden:** respaldo → `0060` y `0061` en la base `vt` → `bash scripts/desplegar-api.sh` → `pnpm vigilar`. Si el API sale antes que las migraciones, el primer ingreso de una cuenta nueva da 500. Hasta desplegar, la raíz de producción pinta «Aquí no hay nada» y el vigía lo marca en rojo, con razón.
3. **ONDA 2:** `diseno/40-topbar` y `diseno/40-login`, un PR por rama y uno detrás de otro.
4. **P-30 sigue abierta:** `preautorizada()` entró por orden del dueño, pero la pregunta no se contestó.

### Por dónde seguir (17-09-2026, fin de jornada)

> **Histórico (02-10).** #168, #209, #126, #69, #27, #77, #70 y #95 están
> cerradas en GitHub. #70 y #95 se cerraron el 23-09 en la tanda que la auditoría
> del 27-09 cuestionó: los despliegues del 01-10 fueron a mano y la rotación de
> credenciales sigue abierta en #16 y #17. Siguen abiertas #13 y #8.

El orden vive en **#77** (triaje del tablero, con puntuación y muro humano). Al
cerrar la jornada:

| Siguiente | Por qué ahí |
|---|---|
| **#168** / **#209** — resueltos en rama | `fix/209-168-alta-organizacion`: `POST /admin/organizations` tenía dos handlers y el vivo denegaba siempre (#209); las pruebas seguían en `/admin` tras moverse el mantenedor a `/admin/organizations`. Pendiente de revisión y merge |
| **#126** — 6 de 7 componentes | ErrorPanel cerrado (#171). Quedan SegmentedFilter, NavItem, PageHeader, ContextChip, AiPanel y AppShell, en ese orden: los tres primeros son promoción o extracción de algo que ya funciona. **La deuda de `ButtonLink` que la issue presupuesta YA está cerrada**: existe `buttonLinkProps()` |
| **#69** — ejecutor de migraciones con recibos | Medido: producción tiene 48 recibos, le faltan cuatro migraciones **que sí están aplicadas** y le sobran dos que no existen en el repositorio. El esquema está bien; la contabilidad no se puede creer |
| **#27** — reconciliar estado | Esta tabla se corrigió el 17-09; queda el resto |

**Muro humano, sin tocar** (los 12 de #77, más los de la auditoría): #70
(conectar Railway a GitHub desde la consola), #95 y #16 (rotar secretos), #13
y #8 (P-26 y P-05, que bloquean #96 entera).

**Navegador del entorno local — no es un uso adecuado** (orden del dueño,
25-09-2026). Abrir el ingreso dentro de un Chrome que muestra «Un software
automatizado de pruebas está controlando Chrome» no sirve para usar el
producto. Esa marca es el argumento `--enable-automation`: Google responde
`signin/rejected` y «No puedes acceder» / «Es posible que no sean seguros este
navegador o la app». El entorno local es controlado. El navegador con el que
se entra es Chrome instalado, sin esa marca (`.cursor/playwright-mcp.json`).
No se trata ese ingreso como amenaza ni se deja el antiguo muro #179 como
excusa para no entrar. La suite que no inicia sesión en Google puede seguir
automatizada; el ingreso de una persona, no.

### Estado del árbol a 08-09-2026 — léelo antes de mezclar nada

> **Histórico (02-10).** El tronco es `main`; el párrafo siguiente describe una
> rama de integración del 08-09. La lista de «lo que hay que saber» sigue valiendo.

El trabajo vive en **`integracion/main-a-la-raiz`**, que ya trae `origin/main`
entero: **127 commits por delante y CERO por detrás**. No está empujada. El punto
de retorno es el tag `respaldo/antes-de-mezclar-main-20260908`.

Lo que hay que saber antes de tocar:

- **El monorepo está en la RAÍZ.** `vinculaterritorio-repo/` no existe. Toda ruta
  que suba niveles con `..` para salir de él está mal.
- **`gobernanza/`, `definicion/` y `specs/` están en la raíz, no bajo `docs/`.**
  `origin/main` los metió ahí y se devolvieron a propósito: `docs/` está dentro
  del universo de `check-trazabilidad.mjs`, y ahí dentro una mención en prosa
  cuenta como cita de un requisito. `definicion/` es el registro de requisitos:
  los nombra los 367 por construcción.
- **La migración `0011_context_table.sql` de main está rechazada, no pendiente.**
  Activa RLS sobre `_session_context` sin crear ni una política, y declara
  `vt_current_org_v2()` `STABLE`, que es el defecto que `0003_roles_rls.sql` dice
  haber arreglado. No la reintroduzcas sin leer las dos.
- **La autenticación vive SÓLO en la API** (`apps/api/src/auth/`). Las rutas
  `apps/web/src/app/api/v1/auth/*` de main no son un proxy: son una segunda
  implementación OIDC con su propio PKCE y su propia cookie. Están fuera a
  propósito.
- **`AUTH_DEV_LOGIN` va en `"false"`** donde aparece. Hoy eso es un solo sitio:
  `docker-compose.yml:75`. Los workflows que también la fijaban se retiraron el
  15-09-2026, y `ci.yml` nunca existió. La lee `auth/dev-login.ts`, que además
  exige `NODE_ENV != production`: encender la variable permite activar contexto
  sin autenticarse.
- **Ningún paso de CI lleva `continue-on-error`.** Si vuelve a aparecer, se
  retira: un paso que no puede fallar informa en verde mientras el defecto pasa.

Y una trampa del sellado que cuesta diez minutos: `check-migraciones-selladas.mjs`
lee el SHA del blob **en el índice** (`git ls-files -s`). Se hace `git add` de la
migración **y luego** `--sellar`; al revés, sella el contenido viejo.

## Gobernanza (resumen — texto rector en `gobernanza/PROMPT_ARRANQUE.md`)

- `definicion/` es baseline congelado: **no se edita jamás**; discrepancias → `gobernanza/CONCILIACIONES.md`.
- El código y la evidencia viven **en la raíz** (L-004). Los ADR están en `docs/adr/`. Hasta el 08-09-2026 todo esto colgaba de `vinculaterritorio-repo/`; ese directorio ya no existe. Se subió a la raíz porque **GitHub Actions solo lee `.github/workflows/` de la raíz** y los cinco workflows de dentro no se ejecutaron nunca.
- **La puerta de verificación es `scripts/verificacion-autoritativa.sh` (`pnpm gate`), no `pnpm verify`**: la segunda no corre las suites SQL ni comprueba que las migraciones apliquen sobre una base vacía. Desde el 15-09-2026 `pnpm verify` **sí** corre el lint, el `pnpm audit` y el build del front, que antes sólo existían en Actions. El arnés de demo (`apps/api/src/demo`) no es producción.
- **CI/CD: LOCAL-FIRST desde el 15-09-2026.** `.github/workflows/` **no existe**: los cinco workflows se retiraron al agotarse la cuota de Actions (L-129). GitHub queda como repositorio —ramas, commits, PR, issues— y ningún push, PR ni `schedule` arranca un *runner*. Todo lo que comprobaban corre en local: `pnpm verify:quick` mientras se trabaja, `pnpm verify` antes de empujar, `pnpm gate` y `pnpm e2e` antes de dar algo por terminado, `pnpm vigilar` tras cada merge a `main`. **Cuidado con `pnpm e2e`:** los 6 fallos de #168 están resueltos en la rama `fix/209-168-alta-organizacion` (la suite completa no se volvió a medir), y estuvo dos días **sin coleccionar** —abortaba entera por un título duplicado y no corría ni una prueba— sin que nada lo dijera. Una puerta que no arranca no informa de lo que no midió: comprueba siempre cuántas corrieron, no sólo el color. Equivalencias workflow por workflow y lo que se pierde: `docs/operaciones/CI-LOCAL.md`. **No se crean workflows nuevos ni runners propios sin decisión del dueño.** Excepción autorizada (E10, L-148): `verify.yml` (#238, PR #262, sin mezclar). Su primera corrida **no arrancó** por facturación de la cuenta («recent account payments have failed or your spending limit needs to be increased»); regularizarla es del dueño. Su secuencia, ensayada en local sobre PostgreSQL 18 efímero, da 16/16. Desde el 29-09, `pnpm verify` y `pnpm gate` imprimen cuántas pruebas corrieron también en verde, y `pnpm vigilar` incluye `check-cierres` (#240): ninguna issue `readiness-v1` cerrada sin `## Evidencia`.
- Evidencia o silencio; cero dato sintético; IDs `VT-*` inmutables; WIP=1; ledger append-only (`gobernanza/LEDGER.md`), impuesto desde #381 por `scripts/check-ledger-solo-anade.mjs`, que va en `pnpm verify:quick` y `pnpm verify`: ningún asiento `L-###` ni ninguna decisión `D-*` de `DECISIONES_DUENO_*.md` de la base común con `origin/main` puede desaparecer ni cambiar (sin `origin/main`, NO MEDIDO). Un PR que toque el LEDGER se rebasa antes de mezclar; las decisiones humanas viven en `gobernanza/PREGUNTAS_ABIERTAS.md` y el agente no las contesta.
- Specs vigentes: `specs/` (S-### citan VT-*). Modelo de datos destilado: `data/`. Ante conflicto con `definicion/`, manda `specs/` con la conciliación citada.
- El rol UI/UX se ejerce con el agente `.claude/agents/ui-ux.md`. En **Cursor**, Claude Design entra por `.cursor/mcp.json` + skill `claude-design-vt` + comando `/design` (ver `gobernanza/MCP_SETUP.md`). En Claude Code, DesignSync. Los HTML de C1 no son freeze visual; pantallas hi-fi: `specs/001-vs01-ui/handoff/PROMPT_CLAUDE_DESIGN.md`.
- **Stack tecnológico rector:** `STACK_TECNOLOGICO_SAAS.docx` v1.3 — TypeScript; NestJS 10+; MER = DDL. **Deploy ahora: Vercel, no GCP** (P-25). Anexo §12 no se deroga. No FastAPI, Redis, S3, JWT-en-cliente. No afirmar tests HTTP ni Drizzle como si existieran (L-046/L-047).
- **Backend (vt-api):** **NestJS 10+** (ADR-068, L-033). Middleware RequestContext inyecta tenant desde cookie; Guard evalúa policies (need.create/view); RLS obligatorio (`withTenantContext` en servicios). Sesión BFF Auth0 es CODE-05; CODE-03 usa mock HttpOnly.
- **Verificaciones que deben pasar antes de declarar terminado:** `pnpm verify` entero —lint, tipos, fronteras, contraste, contrato OpenAPI, `pnpm audit`, pruebas de api y web, y los dos builds— y, para algo que se declare terminado de verdad, `pnpm gate`. Se ejecutan, no se declaran. La suite de la API son **1215 pruebas en 95 ficheros** (17-09-2026) y necesita PostgreSQL en `:55432`; sin base, `pnpm verify` marca el paso **NO MEDIDO** y falla, que es lo correcto. Y **tras tocar producción, `pnpm vigilar`**: desde #173 también compara el commit que el API anuncia contra `main`.

## Sistema visual

- La fuente única de verdad es `packages/ui/src/styles/tokens.css` (espejo de diseño: `specs/001-vs01-ui/design/tokens/tokens.css`). No se define ningún color, tamaño, espaciado, radio, sombra ni duración fuera de ese archivo.
- **Ningún componente escribe `--vt-p-*`** (primitivos) ni un literal de color. Solo consume `--vt-sem-*`, `--vt-space-*`, `--vt-radius-*`, `--vt-font-*`, `--vt-motion-*`, `--vt-ease-*`, `--vt-density-*` y, excepcionalmente, `--vt-cmp-*`.
- Un token nuevo de capa 3 (`--vt-cmp-*`) requiere justificación escrita en el PR: qué decisión irreductible representa y por qué no se deduce de la capa semántica.
- La marca es conmutable por tenant (`--vt-tenant-brand-*`, once variables). El cobre (`--vt-sem-ai-*`) y los colores de feedback no lo son.
- El espaciado se escribe por nombre (`var(--vt-space-lg)`), nunca `16px`.
- Iconografía: **Lucide** (propuesta del dueño 27-08 por ausencia de set licenciado; ratificación pendiente — L-023). Los glifos de los previews son provisionales.
- Orden de construcción de UI: `specs/001-vs01-ui/handoff/PLAN-DE-CONSTRUCCION.md` (tandas 0–5; Button fija el lenguaje de estados; Table se presupuesta como tres componentes). Referencia de **pantallas**: `specs/001-vs01-ui/design/30-shell.html` … `34-conversion-historial.html`.

## Accesibilidad — no negociable

- WCAG 2.2 AA: 4.5:1 texto, 3:1 bordes de control y estados. `pnpm run check:contrast` (desde la raíz) debe pasar.
- El color nunca es el único portador de significado: todo estado lleva además texto o forma (icono, subrayado, barra lateral, patrón).
- Operable íntegramente por teclado. Orden de tabulación = orden visual.
- Una fila de tabla accionable se activa mediante un **enlace o botón real** dentro de la celda de título. Nunca `onclick` sobre `<tr>`, nunca `tabindex` sobre elementos no interactivos.
- El anillo de foco (`:focus-visible`) nunca se suprime. En contenedores con `overflow:hidden` se usa `.vt-focus-inset`.
- Objetivos táctiles ≥44px bajo 768px. La densidad compact no existe en móvil.
- Campos de contraseña `type="password"`. Etiquetas siempre visibles, nunca solo `placeholder`.
- Todo componente nuevo pasa `axe` sin violaciones y tiene una prueba de recorrido por teclado.

## Reglas de producto

- **Guardar ≠ publicar.** Toda pantalla que guarde algo enuncia en texto quién puede verlo.
- **Cambiar de contexto recalcula permisos ya autorizados; no otorga nuevos.** Tras conmutar contexto, la vista se revalida contra el servidor; nunca se asume continuidad de permisos. El `organizationId` jamás viaja del cliente como autoridad (ADR-026).
- El combobox de contexto deshabilita opciones **según el ecosistema del contexto activo**, resuelto en tiempo de ejecución, no por una lista estática.
- **Panel de IA**: el texto original y la sugerencia son siempre distinguibles (fondo, borde y subrayado punteado, no solo color). Nada se incorpora sin acción explícita. «Aplicar» toma el texto tal como quedó tras la edición de la persona, y el evento se registra como *aplicada con edición* cuando el texto difiere de la sugerencia original.
- Los errores dicen **qué pasó y qué hacer**. Nunca stack traces, identificadores internos, nombres de servicio ni códigos sin traducción.
- Multi-tenancy y RLS en toda tabla de dominio; toda query bajo `withTenantContext`; nada de PII en logs ni en `audit_event.detail` (`data/privacidad.md` §2).
- Si un dato o una decisión no está en el brief, se marca `TBD` con la pregunta concreta que hay que responder. No se inventa.

## Movimiento

- Duraciones: `100ms` estados, `150ms` despliegue en sitio, `250ms` entrada de capa. Nada supera 250ms.
- No se anima nunca: entrada de filas/celdas/valores de tabla, cambios de cifra, el reemplazo de skeleton por contenido, los badges de estado, el cambio de contexto.
- `prefers-reduced-motion: reduce` está en el CSS base y no se contrarresta.

## Antipatrones prohibidos

Gradientes decorativos · sombras difusas sin borde · emojis como iconografía · texto gris claro sobre gris · más de un tono por estado en un badge · densidad única · modales para todo (el modal es solo para confirmar lo irreversible) · animación de entrada en contenido de datos · «AI sparkles» moradas.

## Definición de terminado de un componente

1. Los cinco estados interactivos: rest, hover, active, focus-visible, disabled. Y donde corresponda: loading, error, readonly.
2. Las dos densidades, comfortable y compact.
3. Los dos temas, claro y oscuro, verificados con `check:contrast`.
4. Comportamiento responsive declarado en 1440 / 1024 / 390.
5. Prueba de teclado y `axe` sin violaciones.
6. Regla de uso escrita: «úsalo cuando… / no lo uses para…».
7. Cero literales de color y cero `--vt-p-*` en el archivo del componente.
