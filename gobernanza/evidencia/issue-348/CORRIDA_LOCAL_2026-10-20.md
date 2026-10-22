# #348 — corrida LOCAL del humo autenticado por rol (20-10-2026)

Criterios 1 a 3. El 4 (producción con la cuenta de prueba, D-3) **no se corrió**: es del dueño.
Sin cookies en este documento: vivieron en un directorio fuera del repo y se borraron al terminar.

## Qué se midió y dónde

- **Código medido:** `origin/main` `fb8712f7` más los commits de la rama `claude/348-corrida-local`
  (`1eefefda` y el que trae este documento). El API corrió desde ese árbol con `tsx src/main.ts`,
  sin Docker, en `127.0.0.1:3001`; `/api/v1/health` → `base-de-datos: ok`.
- **Base:** `vt_e2e_mr_348`, desechable, construida con `node scripts/medir-rama-base.mjs crear`
  (103 migraciones, 103 recibos, 74 tablas, `db/seed-dev.sql`). **No se usó `vt_dev`:** le faltan
  los recibos de la `0114` y la `0117` (101 de 103), y la `0117` es la que da las cifras de la
  región al gobierno regional. No se migró. Borrada al terminar.
- **Sesiones:** `apps/api/src/tools/acunar-sesion.cli.ts`, una por clave de `roles_exigidos`:

| Clave | Identidad · organización · rol |
|---|---|
| `gestor_institucional_universidad` | María (…031) · UnACh (…001, universidad) · gestor_institucional |
| `representante_empresarial` | Rodrigo (…032) · Agrícola Las Vegas (…004, empresa) · representante_empresarial |
| `gestor_regional_secretaria` | María (…031) · Secretaría Técnica Ñuble (…002, operador) · gestor_regional |
| `gestor_regional_gore` | fixture `humo348` · organismo `estado` · gestor_regional, con relación de observación otorgada por `POST /admin/organizations/:id/regional-observation` → **201** |
| `administracion_plataforma` | fixture `humo348` en `platform_admin`, con contexto en una empresa propia `humo348` (representante_empresarial) |

  El corpus semilla no trae gobierno regional ni administración de plataforma: se crearon con la marca
  `humo348` y se borraron al terminar (ver Limpieza).

## Resultado

`SMOKE_BASE=http://127.0.0.1:3001 SMOKE_SESIONES=<dir fuera del repo> SMOKE_MODE=tras_redeploy node scripts/smoke-prod-burp-set.mjs` → **salida 0**

```
denominador: la web llama 51 rutas distintas; el set cubre 30; quedan 21 sin cubrir (la mayoría pide el id de una fila propia).
sesión de gestor_institucional_universidad: coincide con lo declarado
rol=gestor_institucional_universidad filas=38 fallos=0 · 26×200 10×403 2×404
sesión de representante_empresarial: coincide con lo declarado
rol=representante_empresarial filas=38 fallos=0 · 26×200 11×403 1×404
sesión de gestor_regional_secretaria: coincide con lo declarado
rol=gestor_regional_secretaria filas=38 fallos=0 · 26×200 11×403 1×404
sesión de gestor_regional_gore: coincide con lo declarado
rol=gestor_regional_gore filas=38 fallos=0 · 28×200 9×403 1×404
sesión de administracion_plataforma: coincide con lo declarado
rol=administracion_plataforma filas=38 fallos=0 · 35×200 1×400 1×403 1×404
origen=http://127.0.0.1:3001 columna=esperado_tras_redeploy roles=5 fallos=0
```

**190 sondeos (38 por rol × 5), 0 fallos.** Cada sesión se comprobó contra `set.sesiones` antes de sondear.

### Matriz medida (estado y código)

| Ruta | univ. | empresa | Secretaría | GORE | plataforma |
|---|---|---|---|---|---|
| `GET /api/v1/session` | 200 | 200 | 200 | 200 | 200 |
| `GET /api/v1/contexts` | 200 | 200 | 200 | 200 | 200 |
| `GET /api/v1/needs?limit=200` | 200 | 200 | 200 | 200 | 200 |
| `GET /api/v1/challenges?limit=200` | 200 | 200 | 200 | 200 | 200 |
| `GET /api/v1/admin/organizations` | 403 VT_AUTH_FORBIDDEN | 403 VT_AUTH_FORBIDDEN | 403 VT_AUTH_FORBIDDEN | 403 VT_AUTH_FORBIDDEN | 200 |
| `GET /api/v1/admin/memberships/audit` | 403 VT_AUTH_FORBIDDEN | 403 VT_AUTH_FORBIDDEN | 403 VT_AUTH_FORBIDDEN | 403 VT_AUTH_FORBIDDEN | 200 |
| `GET /api/v1/admin/metrics` | 403 VT_AUTH_FORBIDDEN | 403 VT_AUTH_FORBIDDEN | 403 VT_AUTH_FORBIDDEN | 403 VT_AUTH_FORBIDDEN | 200 |
| `GET /api/v1/admin/organizations/audit` | 403 VT_AUTH_FORBIDDEN | 403 VT_AUTH_FORBIDDEN | 403 VT_AUTH_FORBIDDEN | 403 VT_AUTH_FORBIDDEN | 200 |
| `GET /api/v1/admin/persons/directory` | 403 VT_AUTH_FORBIDDEN | 403 VT_AUTH_FORBIDDEN | 403 VT_AUTH_FORBIDDEN | 403 VT_AUTH_FORBIDDEN | 200 |
| `GET /api/v1/indicators/snapshot` | 200 | 200 | 200 | 200 | 200 |
| `GET /api/v1/search?q=riego` | 200 | 200 | 200 | 200 | 200 |
| `GET /api/v1/indicators/definitions` | 200 | 200 | 200 | 200 | 200 |
| `GET /api/v1/knowledge/assets?limit=200` | 200 | 200 | 200 | 200 | 200 |
| `GET /api/v1/training/gaps?limit=200` | 200 | 200 | 200 | 200 | 200 |
| `GET /api/v1/training/clusters` | 200 | 200 | 200 | 200 | 200 |
| `GET /api/v1/training/offers` | 200 | 200 | 200 | 200 | 200 |
| `GET /api/v1/internships/opportunities?limit=200` | 200 | 200 | 200 | 200 | 200 |
| `GET /api/v1/funding/instruments` | 200 | 200 | 200 | 200 | 200 |
| `GET /api/v1/funding/calls?open=true&limit=200` | 200 | 200 | 200 | 200 | 200 |
| `GET /api/v1/funding/sources` | 200 | 200 | 200 | 200 | 200 |
| `GET /api/v1/agreements?limit=200` | 200 | 200 | 200 | 200 | 200 |
| `GET /api/v1/projects?limit=200` | 200 | 200 | 200 | 200 | 200 |
| `GET /api/v1/units` | 200 | 200 | 200 | 200 | 200 |
| `GET /api/v1/organizations?limit=50` | 200 | 200 | 200 | 200 | 200 |
| `GET /api/v1/capability-taxonomy` | 200 | 200 | 200 | 200 | 200 |
| `GET /api/v1/capabilities?limit=200` | 200 | 200 | 200 | 200 | 200 |
| `GET /api/v1/work-queue` | 200 | 200 | 200 | 200 | 200 |
| `POST /api/v1/admin/memberships/00000000-0000-4000-8000-000000000001/actions/replace` | 403 VT_AUTH_FORBIDDEN | 403 VT_AUTH_FORBIDDEN | 403 VT_AUTH_FORBIDDEN | 403 VT_AUTH_FORBIDDEN | 400 VT_VALIDATION_FAILED |
| `GET /api/v1/network` | 200 | 200 | 200 | 200 | 200 |
| `GET /api/v1/network/by-region` | 403 VT_AUTH_FORBIDDEN | 403 VT_AUTH_FORBIDDEN | 403 VT_AUTH_FORBIDDEN | 200 | 200 |
| `GET /api/v1/regional-observation/indicators` | 403 VT_AUTH_FORBIDDEN | 403 VT_AUTH_FORBIDDEN | 403 VT_AUTH_FORBIDDEN | 200 | 200 |
| `GET /api/v1/challenges?scope=invited&limit=200` | 200 | 200 | 200 | 200 | 200 |
| `GET /api/v1/meetings?limit=200` | 200 | 200 | 200 | 200 | 200 |
| `GET /api/v1/territorio/regiones` | 200 | 200 | 200 | 200 | 200 |
| `GET /api/v1/admin/memberships/invitations` | 403 VT_AUTH_FORBIDDEN | 403 VT_AUTH_FORBIDDEN | 403 VT_AUTH_FORBIDDEN | 403 VT_AUTH_FORBIDDEN | 200 |
| `GET /api/v1/admin/memberships/substitutions` | 403 VT_AUTH_FORBIDDEN | 403 VT_AUTH_FORBIDDEN | 403 VT_AUTH_FORBIDDEN | 403 VT_AUTH_FORBIDDEN | 200 |
| `PATCH /api/v1/capabilities/00000000-0000-4000-8000-000000000099` | 404 VT_NOT_FOUND | 403 VT_AUTH_FORBIDDEN | 403 VT_AUTH_FORBIDDEN | 403 VT_AUTH_FORBIDDEN | 403 VT_AUTH_FORBIDDEN |

### Aislamiento (criterio 3)

Una fila por rol contra una necesidad de otra organización, comparada con una inexistente
(`…00ff`): mismo estado, mismo código y mismo mensaje (`404 VT_NOT_FOUND`, «La necesidad no existe
o no está disponible.»), sin contar `correlationId`.

| Rol | Ajena | Resultado |
|---|---|---|
| universidad | …052 (Agrícola Las Vegas) | 404 indistinguible |
| empresa | …051 (UnACh) | 404 indistinguible |
| Secretaría | …051 (UnACh) | 404 indistinguible |
| GORE | …051 (UnACh) | 404 indistinguible |
| plataforma | …052 (Agrícola Las Vegas) | 404 indistinguible |

Control positivo, medido a mano con las mismas sesiones: la dueña ve la suya (universidad → …051 **200**;
empresa → …052 **200**). El 404 no es de una fila que no existe.

## Denominador (criterio 1)

`node scripts/denominador-del-humo.mjs` → `web=51 set=42 cubiertas=30 sin_cubrir=21`.
La web de `main` arma 51 rutas distintas; el set tiene 42 filas y cubre 30 de ellas; quedan 21,
que piden el id de una fila propia o son acciones:

```
  /admin/incidents
  /admin/incidents/inc-1/actions/decide-notification
  /admin/incidents/inc-1/actions/set-status
  /admin/memberships
  /admin/platform
  /admin/security
  /audit/exports
  /auth/logout
  /auth/providers
  /challenges/ch-1/actions/review
  /contexts/actions/activate
  /funding/applications/{id}/items/{id}/document
  /indicators/measurements
  /internships/assignments
  /needs/ai/usage
  /needs/x
  /organizations/mine
  /organizations/mine/cobertura
  /regional-observation/challenges
  /regional-observation/challenges/c-1
  /territorio/comunas
```

## Rojos de la primera corrida y qué eran

1. **`administracion_plataforma` sin contexto: 13 de 38 en rojo**, todos `403 VT_CONTEXT_INVALID`
   (necesidades, desafíos, búsqueda, capacidades, bandeja, red, red por región, invitadas, reuniones,
   regiones, invitaciones y sustituciones de membresías, y el aislamiento). **Expectativa del set, no
   defecto:** las políticas de dominio exigen contexto activo (`apps/api/src/guards/policy.guard.ts`,
   `DOMAIN_POLICIES`) y los controladores llaman a `exigirContexto`/`domainCtx`. El set daba 200 a la
   plataforma en esas filas, que es lo que recibe con contexto. Ahora `set.sesiones` exige que la clave
   lleve contexto, y la sesión se acuña así.
2. **22 filas sin `por_rol`** (todas las de `core_vs01` y `diseno_skew_404` salvo las cinco de
   `/admin`): aceptaban `[200,403]` para todos, así que un 200 donde debía 403 no se veía.
   Ahora dicen qué espera cada rol: las `*.view` son de cualquier membresía con contexto (no tienen
   conjunto de roles en `policy.guard.ts`); `actions/replace` es `membership.manage`, que sólo tiene
   la plataforma (`ROLES_DE_ORGANIZACION_QUE_ADMINISTRAN = []`, L-196): 403 para los cuatro roles,
   400 con cuerpo vacío para la plataforma.
3. **El guion no comprobaba de quién era cada cookie** ni que el 404 del aislamiento fuera igual al de
   una inexistente. Añadidos `comprobarSesion` e `indistinguible`, con prueba sin red.

Ningún rol recibió 200 donde debía 403: **cero defectos de producto encontrados.**

## Mutaciones de control (CONTRA)

Cada una sobre el árbol medido, con el set restaurado después (comparado byte a byte) y un minuto
entre corridas por el límite de 300 peticiones por minuto y por identidad:

| Mutación | Salida | Lo que dijo |
|---|---|---|
| M1: la cookie de la Secretaría guardada como `gestor_regional_gore` | **2** | `NO MEDIDO: la sesión de gestor_regional_gore no es la que el set declara (tipo=operador, el set espera estado).` |
| M2: el aislamiento de la universidad apunta a su propia necesidad (…051) | **1** | `FAIL gestor_institucional_universidad GET /api/v1/needs/…051 → 200 ← esperaba 404` |
| M3: el set dice que la empresa debía 403 en `GET /needs` | **1** | `FAIL representante_empresarial GET /api/v1/needs?limit=200 → 200 ← esperaba 403` |
| M4: el control inexistente del aislamiento de la empresa es un proyecto | **1** | `FAIL … → 404 VT_NOT_FOUND ← distinguible: la ajena da «… La necesidad no existe…» y la inexistente «… El proyecto no existe…»` |
| Sin mutación, set restaurado | **0** | 5 roles, 190 sondeos, 0 fallos |

Una corrida seguida de otra sin esperar dio `429 VT_RATE_LIMITED` (María va en dos claves). Es el
límite, no el producto; desde esta rama el guion lo nombra así y un `GET /session` que no responde
200 sale NO MEDIDO con su estado.

## Limpieza

- API detenido por su PID; `:3001` libre y ningún `tsx … main.ts` vivo.
- Directorios de sesiones (fuera del repo) borrados; no queda ninguno.
- Fixtures `humo348`: el borrado fila a fila del guion de limpieza **falló** a medias (borró la relación
  de observación y dejó `regional_observation` forzada, pero tropezó con la clave foránea
  `vt_session_active_membership_id_fkey`: las sesiones van antes que las membresías). Como sólo
  existían en `vt_e2e_mr_348`, el borrado se acredita con `DROP DATABASE … WITH (FORCE)`:
  `node scripts/medir-rama-base.mjs existe vt_e2e_mr_348` → `0`. En `vt` y `vt_dev` no se escribió
  nada (el guion de fixtures abortaba si `current_database()` no era la desechable).

## NO MEDIDO

- **Criterio 4:** producción con la cuenta de prueba (D-3, #243). Espera al dueño.
- Las 21 rutas sin cubrir del denominador (ids de filas propias y acciones).
- La plataforma **sin** contexto: medida una vez (13 filas en 403 `VT_CONTEXT_INVALID`, las de
  `/admin` en 200), pero el set no tiene una clave para ella.
- El humo a través de la web (`SMOKE_BASE` en el origen de Next): se sondeó el API directo, porque
  las rutas del set ya llevan `/api/v1`. El proxy lo mide `pnpm vigilar` en producción.
