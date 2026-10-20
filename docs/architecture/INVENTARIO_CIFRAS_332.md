# Inventario de cifras — #332, parte (a)

**Qué es:** el inventario de toda ruta del API y toda pantalla que muestra una cifra, con su alcance real, la política que la protege y quién la ve hoy. Lo pide el criterio de aceptación (a) de #332.
**Base:** árbol `main` en `12eca87a` (14-10-2026), leído archivo por archivo. **No se ejecutó nada**: ni HTTP ni SQL ni pruebas. Todo lo que sigue sale de leer el código y las migraciones. Lo que solo se puede comprobar ejecutando va en «No medido».
**Rescate:** viene del PR #362, cerrado sin mezclar (etiqueta `rescate/pr362-lucid-gates-20261014`). El rol BI del concilio del 14-10 lo contrastó contra `main` en `487ea159`: comprobó 10 filas al azar y las 10 coinciden. Se aplicaron sus tres correcciones (§5.1 y §5.3 citan la relación de observación del acta de #355, y la brecha B-xx se sustituye por #355).
**Rol:** BI del concilio, sin firma. P-03 está huérfana: este documento no define ninguna métrica ni decide nada. Toda fórmula citada sigue siendo `PROPUESTA` mientras P-03 no la firme. Las decisiones que hacen falta se nombran y quedan para el dueño.

> **Actualizado tras #407 (19-10-2026), rama `claude/332-cobertura-por-rol`.** `byRegion` ya no viaja en `GET /network`: se sirve en `GET /network/by-region` (`network.controller.ts`, `territorioDeLaRed` en `network.service.ts`) bajo `regional.analytics.view`, igual que `GET /indicators/definitions/:code/comparison`. Las dos las ven el gobierno regional con relación de observación vigente (0112) y la administración de la plataforma con contexto; el resto recibe 403 `VT_AUTH_FORBIDDEN` (sin contexto, `VT_CONTEXT_INVALID`). La serie y el agregado ya no entregan filas de ámbito plataforma a una membresía común. Lo mide `apps/api/src/analitica-territorial-http.test.ts`. Las filas marcadas «Actualizado» lo reflejan; el resto conserva la medición de su fecha.


> El hallazgo de #332 citaba `policy.guard.ts` «cerca de la línea 95». En `12eca87a`, `indicator.view` e `indicator.record` están en `apps/api/src/guards/policy.guard.ts:126-127`. Entre las líneas 598 y 790 no hay ninguna rama `requiredPolicy === "indicator.*"`: basta con el contexto activo (`:542-545`), y `canActivate` termina en `return true` (`:790`). El hallazgo se sostiene; solo cambió la línea.

---

## 0. Cómo leer las columnas

**Quién la ve hoy.** Es el producto de dos factores: la política y la correspondencia entre rol y tipo de organización. La correspondencia la fija la migración 0085, en `db/migrations/0085_rol_y_tipo_de_organizacion_van_atados.sql:117-120`:

| `organization.kind` | rol que corresponde |
|---|---|
| `empresa` | `representante_empresarial` |
| `universidad` | `gestor_institucional` |
| `operador` (Secretaría Técnica) | `gestor_regional` |
| `estado` (GORE, CORFO, SERCOTEC… sin distinción en la base) | `gestor_regional` |

El catálogo de roles tiene tres: `policy.guard.ts:439-443`. No existe un rol `corfo` (P-26). La 0085 impide crear membresías nuevas con un rol que no corresponde a su tipo, pero **no corrige las que ya existen** (`policy.guard.ts:350-355`). Por eso «empresa → representante» describe la regla, no una garantía sobre los datos actuales.

**Cualquier membresía activa.** Quiere decir que la política entra en el caso general del guard: `organizationId`, `membershipId` y un rol del catálogo (`policy.guard.ts:542-545`), sin mirar rol ni tipo. En la práctica, los cuatro tipos de organización.

**Plataforma.** Es `ctx.platformAdmin` (`policy.guard.ts:505-516`). Es otro eje distinto del rol (LEARN-003): no es un tipo de organización.

**Alcance.** Lo que de verdad devuelve la consulta con la RLS vigente:
- *organización activa*: solo filas de `organization_id = vt_current_org()`;
- *organización activa + compartido*: añade filas de otras organizaciones que alguna política de lectura cruzada abre;
- *plataforma entera*: todas las organizaciones.

Las políticas cruzadas de `need` y `challenge` (0081, 0082, 0089, 0092) **solo se abren si la transacción declara `vt.alcance`**. Lo declaran `packages/auth/src/db-context.ts:117`, `:158` y `apps/api/src/modules/needs/lectura-de-la-region.ts:123`. Una consulta bajo `withTenantContext` a secas no lo declara.

**Vacío.** Qué devuelve la ruta cuando no hay casos: `null` (sin valor), `0`, o un motivo en texto.

**M-xx.** El ID de `data/metricas.md` al que corresponde la cifra. `—` quiere decir que no tiene ID. Según el protocolo de BI, una cifra sin ID no debería pintarse.

---

## 1. Analítica explícita (la superficie de #332)

### S-01 · `GET /indicators/snapshot` → pantalla `/indicators` («Cifras de operación»)

| Campo | Valor (evidencia) |
|---|---|
| Ruta API | `apps/api/src/controllers/indicators.controller.ts:14-19` → `snapshotOperacional` en `apps/api/src/modules/analytics/snapshot.service.ts:154-625` |
| Pantalla | `apps/web/src/app/(protected)/indicators/page.tsx` (tabla `:72`, territorio `:145-147`, catálogo M10 `:165`). Entrada de menú: `apps/web/src/components/SideNav.tsx:338-346`, que solo pide `hasTenant` y no mira el rol |
| Cifras | M-03 y M-04: conteo del mes (`:170-186`, `:500-524`). M-05: cohorte, numerador/denominador (`:188-199`, `:525-535`). M-06: mediana en días (`:222-234`, `:536-551`). M-07: % (`:263-285`, `:552-570`). M-08: % con desglose (`:336-394`, `:571-595`). M-12: mediana en días (`:414-441`, `:596-612`). `porTerritorio`: necesidades del mes por comuna (`:458-490`) |
| Alcance | **Organización activa**. `withTenantContext` (`:155`) sin declarar `vt.alcance`. Las tablas leídas (`need`, `challenge`, `audit_event`) solo dejan pasar lo propio: `db/migrations/0003_roles_rls.sql:52-62`. `porTerritorio` es territorial **solo dentro de lo propio**: agrupa por comuna las necesidades de la organización activa, no las del territorio. El propio contrato lo declara: `ambito: { organizationId }`, `grano: "organizacion+tiempo"` (`:165-166`) |
| Política | `@RequirePolicy("need.view")` (`indicators.controller.ts:15`), **no** `indicator.view`. `need.view` acepta a «cualquier membresía activa del catálogo» (`policy.guard.ts:20`), y no hay rama que la restrinja en `:598-790` |
| Quién la ve hoy | Cualquier membresía activa: empresa, universidad, operador y estado. El modo soporte (*act-as*) también incluye `need.view` en su lista de lectura (`policy.guard.ts:574`), aunque hoy no se puede alcanzar (`:224-228`) |
| Small-N | k = 5 (`apps/api/src/common/small-n.ts:34`). En las M-xx **solo avisa**: `bajoUmbral` marca la cifra y la cifra se publica igual (`snapshot.service.ts:65-69`, `:511`, `:523`, `:534`, `:550`, `:566`, `:587`, `:610`). La cabecera lo justifica porque «es del propio contexto» (`:4-7`). `porTerritorio` sí agrupa por debajo de k, y el grupo sale con `total: null` si ni agrupado llega a k (`:476-490`) |
| Vacío | M-06 y M-12: `valor: null` y `numerador: 0` (`:539-545`, `:600-603`). M-07 y M-08: `valor: null` cuando el denominador es 0 (`:112-113`). M-03 y M-04: `0`, que es un conteo verdadero. **M-05 no tiene `valor`**: con 0 necesidades creadas la pantalla escribe «0 de 0» (`apps/web/src/services/indicators.ts:108-109`) y no un «sin valor» |
| M-xx | M-03, M-04, M-05, M-06, M-07, M-08 y M-12, todas `PROPUESTA` (`:57`, `:115-116`). `porTerritorio` es un desglose de M-03 y no tiene ID propio |

### S-02 · `GET /indicators/definitions` → catálogo en `/indicators`

| Campo | Valor |
|---|---|
| Ruta API | `apps/api/src/controllers/indicators-m10.controller.ts:57-64` → `listarDefiniciones` (`apps/api/src/modules/indicators/indicator.service.ts:237-246`) |
| Pantalla | `apps/web/src/components/IndicatorCatalog.tsx:86-90`. Pinta «N de M fórmulas firmadas», un conteo calculado en el navegador (`:135`, `:162-164`) |
| Cifras | Ningún valor medido. Sí muestra `freshnessHours` por definición y el conteo de definiciones firmadas |
| Alcance | **Plataforma**. `indicator_definition` no tiene `organization_id` y su política de lectura es `indicator_definition_la_lee_cualquiera` (`db/migrations/0079_tablas_de_plataforma_segunda_barrera.sql:160`) |
| Política | `indicator.view` (`policy.guard.ts:126`): cualquier membresía activa |
| Quién la ve hoy | Los cuatro tipos de organización, cualquier rol |
| Small-N / vacío | No aplica. Una lista vacía sale como `[]` |
| M-xx | — (es el catálogo de las M-xx) |

### S-03 · `GET /indicators/definitions/:code/aggregate` → tarjeta por indicador en `/indicators`

| Campo | Valor |
|---|---|
| Ruta API | `indicators-m10.controller.ts:116-128` → `serie` (`indicator.service.ts:345-385`) + `agregar` (`:122-215`) |
| Pantalla | `IndicatorCatalog.tsx:92-101`, una petición por definición |
| Cifras | Suma (conteos) o tasa recompuesta, Σnum/Σden (`:177-212`) |
| Alcance | **Organización activa + mediciones de plataforma**. `withTenantContext` (`:352`) más dos políticas de RLS: `indicator_measurement_propia` (`db/migrations/0015_indicadores.sql:195-197`) e `indicator_measurement_plataforma_lectura`, que deja leer a cualquiera con contexto las filas `scope_level = 'plataforma'` (`:204-206`). Las definiciones M-01 y M-02 son `scope_level 'plataforma'` (`db/seeds/indicadores-propuestos.sql:36`, `:43`). No hay alcance territorial: el CHECK solo admite `organizacion` y `plataforma` (`0015_indicadores.sql:148`) |
| Política | `indicator.view`: cualquier membresía activa |
| Quién la ve hoy | Los cuatro tipos, cualquier rol |
| Small-N | **No aplica** |
| Vacío | `{ ok: false, reason }`, nunca 0 (`indicator.service.ts:123-127`). Con denominador 0, también motivo (`:199-201`) |
| M-xx | Las del catálogo (M-01…M-08, M-12), todas `PROPUESTA` salvo firma |

### S-04 · `GET /indicators/definitions/:code/series`

| Campo | Valor |
|---|---|
| Ruta API | `indicators-m10.controller.ts:97-109` → `serie` (`indicator.service.ts:345-385`) |
| Pantalla | **Ninguna**. `getSeries` existe en `apps/web/src/services/indicator-catalog.ts:110-122` y ningún componente lo importa |
| Cifras | La serie de mediciones: `value`, `denominator`, `sampleSize` |
| Alcance | Igual que S-03: organización activa + plataforma |
| Política / quién | `indicator.view`: cualquier membresía activa |
| Small-N | No aplica |
| Vacío | `[]`. `value: null` se conserva como `null` (`indicators-m10.controller.ts:47-48`) |

### S-05 · `GET /indicators/definitions/:code/comparison`

| Campo | Valor |
|---|---|
| Ruta API | `indicators-m10.controller.ts:134-149` → `compararEntreOrganizaciones` (`indicator.service.ts:459-555`) |
| Pantalla | **Ninguna**. `getComparison` (`indicator-catalog.ts:135-140`) no tiene consumidores, y su comentario («Falla con 400 mientras el umbral small-N no esté fijado», `:135`) ya no describe el API: k = 5 está fijado (`indicator.service.ts:500-509`) |
| Cifras | Valor por organización, en orden alfabético y sin ranking (`:528-532`, `ranked: false` en `:546`) |
| Alcance real | **Organización activa, aunque se llame «entre organizaciones»**. La consulta corre bajo `withTenantContext` (`:511`), y la RLS de `indicator_measurement` solo deja ver lo propio y lo de plataforma (S-03). El `JOIN organization` (`:520`) descarta las filas de plataforma, que tienen `organization_id` NULL. Resultado: a lo sumo vuelve **una** fila, la de la propia organización. Ninguna sesión puede comparar entre instituciones hoy |
| Política / quién | **Actualizado (#407):** `regional.analytics.view` (`indicators-m10.controller.ts`, segunda llave en `compararEntreOrganizaciones`): gobierno regional con relación vigente y plataforma con contexto; el resto 403. Hasta #407, `indicator.view` |
| Small-N | k = 5, solo endurecible (`:509`). Se ocultan las filas con `sample_size` nulo o menor que k (`:529`) y se informa `hiddenBySmallN` (`:545`) |
| Vacío | `rows: []` con `hiddenBySmallN`. Un código inexistente da 404 (`:515`) |

### S-06 · `POST /indicators/measurements` (escribe las cifras que muestra S-03)

| Campo | Valor |
|---|---|
| Ruta API | `indicators-m10.controller.ts:86-95` → `registrarMedicion` (`indicator.service.ts:248-342`) |
| Pantalla | Formulario en `/indicators`: `IndicatorCatalog.tsx:235-255`. Se muestra a toda sesión con contexto, sin condición de rol |
| Alcance | Escribe en la organización activa (`:319`). Una medición de plataforma no se puede escribir desde una sesión (`0015_indicadores.sql:223-225`) |
| Política | `indicator.record` (`policy.guard.ts:127`): cualquier membresía activa |
| Quién | Los cuatro tipos, cualquier rol. Por ejemplo, una empresa puede registrar una medición de M-05 de sí misma, y S-03 la mostrará |

### S-07 · `GET /network` → pantalla `/red` («Red de vínculos»)

| Campo | Valor |
|---|---|
| Ruta API | `apps/api/src/controllers/network.controller.ts:19-25` → `redDelContexto` (`apps/api/src/modules/network/network.service.ts:246-360`) |
| Pantalla | `apps/web/src/app/(protected)/red/page.tsx:53` → `apps/web/src/components/RedContexto.tsx`. Entrada de menú: `SideNav.tsx:236-242`, solo `hasTenant` |
| Cifras API | `totalVinculos`, conteo (`network.service.ts`). **Actualizado (#407):** `byRegion` y `umbralSmallN` ya **no** van en `GET /network`: salen de `GET /network/by-region` (`territorioDeLaRed`) |
| Cifras calculadas en el navegador | `nOrgs`, `nVinculos`, `nConv`, `nProy`, `regionesConRed`, `masConectada` (organización con más vínculos y su grado) y `densidad` (`RedContexto.tsx:135-197`; `masConectada` se pinta en `:324-326`) |
| Alcance | `totalVinculos`, aristas y nodos: **organización activa**, porque `agreement` y `project` aíslan por inquilino (`db/migrations/0017_convenios.sql:147`, `0012_proyectos.sql:179`). `byRegion`: **plataforma entera**, porque `organization` no tiene RLS (`network.service.ts:13-15`, `:99-101`) |
| Política | `GET /network`: `organization.view`, cualquier membresía activa. **Actualizado (#407):** `GET /network/by-region`: `regional.analytics.view` |
| Quién la ve hoy | La red propia, los cuatro tipos. **Actualizado (#407):** el conteo por región, sólo el gobierno regional con relación vigente y la plataforma con contexto; el resto recibe 403 y la pantalla lo explica |
| Small-N | `byRegion`: k = 5, con supresión complementaria. Por debajo de k sale `total: null` (`network.service.ts:103-112`, `:139-163`). Las cifras del navegador no aplican umbral; son de la red propia |
| Vacío | Sin vínculos: `nodes: []`, `edges: []`, `totalVinculos: 0`; el conteo de `by-region` se calcula igual. `densidad` es `null` con 0 nodos (`RedContexto.tsx`) |
| M-xx | — Ninguna de estas cifras tiene ID |

---

## 2. Paneles de plataforma y de administración

### S-08 · `GET /admin/metrics` → `/admin/dashboard`, «Conteos de la plataforma»

| Campo | Valor |
|---|---|
| Ruta API | `apps/api/src/controllers/platform-admin.controller.ts:843-848` → `calculatePlatformMetrics` (`apps/api/src/modules/admin/admin.service.ts:165-189`) |
| Pantalla | `apps/web/src/app/(protected)/admin/dashboard/page.tsx:235-266`, cuatro tarjetas |
| Cifras | `totalNeeds`, `totalChallenges`, `totalUsers` (identidades distintas con alguna membresía) y `totalOrganizations`. Son conteos brutos, sin ventana (`admin.service.ts:56-75`) |
| Alcance | **Plataforma entera**. El código fija el inquilino organización por organización para no saltarse la RLS (`:171-179`) |
| Política | `platform.admin` |
| Quién la ve hoy | Solo `platformAdmin` (página `:114`, `:172`; menú `SideNav.tsx:362-410`) |
| Small-N | No aplica: son totales de plataforma y no comparan instituciones |
| Vacío | `0`, que es un conteo verdadero |
| M-xx | **—**. El servidor declara de forma explícita que no equivalen a M-01…M-04 (`noEquivaleA`, `admin.service.ts:69-74`) |

### S-09 · `GET /admin/organizations/audit` → `/admin/dashboard`, tabla «Organizaciones»

| Campo | Valor |
|---|---|
| Ruta API | `platform-admin.controller.ts:850-855` → `listOrganizationsAdmin` (`admin.service.ts:195-258`) |
| Pantalla | `admin/dashboard/page.tsx:293-314`. Muestra «No se muestra» cuando la celda llega `null` |
| Cifras | Por organización: `totalMembers` (membresías activas) y `totalNeeds`. Además `meta.total` (número de organizaciones) |
| Alcance | Plataforma entera, celda por organización |
| Política / quién | `platform.admin`: solo plataforma |
| Small-N | **Sí**: por debajo de k, `null` (`admin.service.ts:244-253`). Decisión del dueño del 06-10-2026, #282 |
| Vacío | `null` (suprimido) |
| M-xx | — |

### S-10 · `GET /admin/memberships/audit` → `/admin/dashboard`, tabla de membresías y «Total de membresías mostradas»

| Campo | Valor |
|---|---|
| Ruta API | `platform-admin.controller.ts:857-862` → `auditMemberships` (`admin.service.ts:263-318`). Primera página de 100 |
| Pantalla | `admin/dashboard/page.tsx:156-160` filtra por rol y **por organización** en el navegador, y `:450` pinta «Total de membresías mostradas: N» |
| Alcance | Plataforma entera, fila a fila |
| Política / quién | `platform.admin`: solo plataforma |
| Small-N | **No.** Al filtrar por una organización, el contador del navegador da el número exacto de membresías que S-09 suprime cuando es menor que k. Afecta a todos los estados, no solo a las activas |
| Vacío | `0` |
| M-xx | — |

### S-11 · `GET /admin/security` → `/admin/seguridad`

| Campo | Valor |
|---|---|
| Ruta API | `platform-admin.controller.ts:233-300`. `sesion.abiertasAhora` viene de `contarSesionesAbiertas` (`apps/api/src/db/platform-admin.repository.ts:586-596`); además devuelve los TTL de sesión en segundos |
| Alcance | Plataforma entera: sesiones vivas de todo el despliegue |
| Política / quién | `platform.admin`: solo plataforma |
| Small-N / vacío | No aplica / `0` |
| M-xx | — Es telemetría operativa |

### S-12 · `GET /needs/ai/usage` → `/admin`, sección «Consumo de IA»

| Campo | Valor |
|---|---|
| Ruta API | `apps/api/src/controllers/needs.controller.ts:368-392` → `listarInteracciones` (`apps/api/src/modules/ai/usage.service.ts`, `withTenantContext` y `count`/`sum` sobre `ai_interaction`) |
| Pantalla | `apps/web/src/app/(protected)/admin/page.tsx:82` (`AiUsagePanel`). **La pantalla** solo se muestra a `platformAdmin` (`:28`) |
| Cifras | `calls` (conteo), `tokens` (suma) y `latencyTotalMs` (suma), por agente, proveedor, modelo y resultado |
| Alcance | Organización activa |
| Política | `audit.view` (`policy.guard.ts:144`): cualquier membresía activa. **El API no está restringido a plataforma**: solo lo está la pantalla |
| Quién la ve hoy | Pantalla: plataforma con contexto. API: los cuatro tipos, cualquier rol |
| Small-N | No aplica |
| Vacío | `tokens` y `latencyTotalMs` vienen `null` cuando no se informan, nunca 0 (`needs.controller.ts:385-387`). Sin interacciones: `usage: []` |
| M-xx | Parcial de M-13: cuenta tokens, no costo. M-13 está en `REQUIERE-BRECHA` (`data/metricas.md:24`) |

### S-13 · `GET /work-queue` → `/mi-trabajo` (la portada de trabajo)

| Campo | Valor |
|---|---|
| Ruta API | `apps/api/src/controllers/bandeja.controller.ts:72-112` |
| Pantalla | `apps/web/src/components/WorkQueue.tsx:139-141`: «N pendientes · N atrasados · N por vencer» |
| Cifras | `resumen.total`, `atrasados` y `porVencer`, calculados sobre la misma lista que se devuelve (`:104-111`) |
| Alcance | **Organización activa + compartido**. Incluye los desafíos que otra organización envió a revisión, con alcance de admisibilidad (`:84`), y las invitaciones recibidas, con alcance de invitación (`:88`) |
| Política | `need.view`: cualquier membresía activa |
| Small-N / vacío | No aplica / `0`, que es verdadero: no hay pendientes |
| M-xx | — Es un contador operativo, no un indicador |

> **Portada pública con KPI:** no existe en este repositorio. La raíz `/` es marketing y vive en `vt-landing` (CLAUDE.md, «Producción»). `apps/web/src/app` no tiene `page.tsx` en la raíz.

---

## 3. Contadores de listado (`X-Total-Count`)

Cada listado devuelve el total en la cabecera `X-Total-Count`. Una pantalla que lo lea pinta un número.

| # | Ruta API (controlador:línea) | Política (quién) | Alcance real | Small-N | ¿La web lo pinta? |
|---|---|---|---|---|---|
| S-14 | `GET /needs`: `needs.controller.ts:280-320` | `need.view` (cualquiera) | Organización activa. **Para una universidad, además** las necesidades `converted` de empresas de su región (`conLasDeLaRegion`, `:305`; `lectura-de-la-region.ts:73-74`; `db/migrations/0092_la_necesidad_convertida_se_lee_en_su_region.sql:190-195`) | No | Sí: `apps/web/src/components/NeedsList.tsx:280-284` («…contando las de otras organizaciones») |
| S-15 | `GET /challenges` (y `?scope=invited`): `challenges.controller.ts:303-362` | `challenge.view` (cualquiera) | Organización activa. **Para quien revisa la admisibilidad** (`operador`), además los desafíos enviados por otras organizaciones (`conRevision`, `:340-345`; `db/migrations/0082_admisibilidad_solo_lo_enviado.sql:305-313`). Con `scope=invited`, los de otras organizaciones que la invitaron (`:325-335`) | No | **No**. El servicio no lee la cabecera (`apps/web/src/services/challenges.ts:159-164`; `ChallengesList.tsx:388` pasa `total={null}`) |
| S-16 | `GET /capabilities`: `capabilities.controller.ts:58-111` | `capability.view` (cualquiera) | La lista: propia + `visibility='ecosistema'` ajenas (`db/migrations/0013_capacidades.sql:158-160`). **El total solo se da con `onlyMine`**; entre instituciones sale `null` siempre (`:85-101`) | Más estricto que small-N: siempre se calla | Sí: `CapabilitiesSearch.tsx:548` |
| S-17 | `GET /organizations`: `organizations.controller.ts:117-325` | `organization.view` (cualquiera) | **Plataforma entera**: `organization` no tiene RLS | Solo con filtro de región o comuna: por debajo de k, `total: null` y sin filas (`:203-212`). Sin filtro, el total es exacto | Sí: `apps/web/src/services/organizations.ts:73` |
| S-18 | `GET /projects`: `projects.controller.ts:129-150` | `project.view` (cualquiera) | Organización activa (`0012_proyectos.sql:179`) | No | Sí: `services/projects.ts:90` |
| S-19 | `GET /agreements`: `agreements.controller.ts:134-160` | `agreement.view` (cualquiera) | Organización activa (`0017_convenios.sql:147`) | No | Sí: `services/agreements.ts:52` |
| S-20 | `GET /training/gaps` y `GET /training/offers`: `training.controller.ts:104-128`, `:243-265` | `training.view` (cualquiera) | Propia + compartidas en el ecosistema (`0021_formacion_continua.sql:222-224`, `:242-246`) | No | Sí: `services/training.ts:84`, `:163`; `TrainingGaps.tsx:109` |
| S-21 | `GET /knowledge/assets`: `knowledge.controller.ts:86-113` | `knowledge.view` (cualquiera) | Propia + publicadas del ecosistema (`0020_repositorio_de_conocimiento.sql:166-170`) | No | El servicio lo lee (`services/knowledge.ts:67`); que se pinte: NO MEDIDO |
| S-22 | `GET /internships/opportunities`: `internships.controller.ts:90-114` | `internship.view` (cualquiera) | Propia + publicadas (`0019_practicas_y_tesis.sql:237-239`) | No | El servicio lo lee (`services/internships.ts:67`); que se pinte: NO MEDIDO |
| S-23 | `GET /funding/calls`: `funding.controller.ts:351-379` | `funding.view` (cualquiera) | Plataforma: catálogo común (`0088_…_secretaria_tecnica.sql:202-203`, `USING (true)`) | No | El servicio lo lee (`services/funding.ts:148`); que se pinte: NO MEDIDO |
| S-24 | `GET /meetings`: `meetings.controller.ts:114-137` | `meeting.view` (cualquiera) | Organización activa (`0016_reuniones_y_acuerdos.sql:214`) | No | El servicio lo lee (`services/meetings.ts:73`); que se pinte: NO MEDIDO |
| S-25 | `GET /admin/persons`: `admin-memberships.controller.ts:623-650` | `membership.manage` (solo plataforma, `policy.guard.ts:604`) | Plataforma: buscador de personas | No | Sí: `SubstituteMembership.tsx:83` |

En todos estos totales el vacío es `0`, y es verdadero: la lista está vacía. La excepción es S-16 entre instituciones, que da `null`, y S-17 con filtro bajo k, que también da `null`.

---

## 4. Otras cifras por objeto, exportaciones y técnicas

| # | Superficie | Cifra | Alcance | Política (quién) | Vacío / small-N |
|---|---|---|---|---|---|
| S-26 | `GET /challenges/:id/compatible-capabilities` (`apps/api/src/controllers/matching.controller.ts:96-111`) | `score` por capacidad | Capacidades del ecosistema, de otras organizaciones (`0013_capacidades.sql:158`) | `match.view` (cualquiera; `policy.guard.ts:128`) | **`score` nulo se convierte en `0`** (`matching.controller.ts:109`) |
| S-27 | `GET /challenges`, campo `invitadas` por fila (`challenges.controller.ts:346-361`) | Organizaciones invitadas por desafío | Desafíos propios | `challenge.view` (cualquiera) | `0` |
| S-28 | `GET /audit/:subjectType/:subjectId/times` (`apps/api/src/controllers/audit.controller.ts:258-300`) | Duración por estado de un objeto | El objeto, si es visible para quien pregunta (`:278`) | `audit.view` (cualquiera) | Tipo sin transiciones medidas: 400, no un ciclo vacío (`:270-279`) |
| S-29a | `GET /exports/needs.csv` (`apps/api/src/controllers/exports.controller.ts:65-98`) | Filas, sin agregados | Organización activa: llama a `listarNecesidades` **sin** `conLasDeLaRegion` (comentario en `needs.controller.ts:301-303`) | `need.export`: `gestor_institucional` y `gestor_regional` (`policy.guard.ts:319`, `:657-670`) | No aplica |
| S-29b | `GET /exports/challenges.csv` (`exports.controller.ts:100-112`) | Filas | Organización activa (sin `conRevision`) | `challenge.export`: los mismos roles que S-29a | No aplica |
| S-29c | `GET /mi-organizacion/datos` (`apps/api/src/controllers/portabilidad.controller.ts:41-42`) | Copia completa de la organización | Organización activa | `organization.export`: solo `gestor_institucional` (`policy.guard.ts:335`, `:641-655`) | No aplica |
| S-29d | `GET /audit/exports` (`audit.controller.ts:232-243`) | Lista de exportaciones hechas | Organización activa | `audit.view` (cualquiera) | `[]` |
| S-30 | `GET /health` (`apps/api/src/controllers/health.controller.ts:153`; `latenciaMs` en `:163`, `:206-213`, `:225`) | Latencia de la base en ms; la de asistencia IA es siempre `0` (`:225`: no llama al proveedor, #75) | Despliegue | **Pública, sin sesión** | **`latenciaMs: 0`** cuando no hay base configurada (`:163`), y siempre en asistencia IA (`:225`). No es M-10, que es el p95 |
| — | Ruta `/metrics` | No existe. El controlador que devolvía cifras fijas se retiró junto con sus tablas: `db/migrations/0072_retira_m10_falso.sql:1-8`. No hay `prom-client` en `apps/` ni en `packages/` | — | — | — |

**Total: 30 superficies numeradas, de S-01 a S-30.** S-29 cuenta como una sola, con cuatro rutas. Más una ausencia acreditada: `/metrics`.

---

## 5. Brecha contra la regla del dueño (05-10-2026)

La regla dice que **el gobierno regional** es quien accede a los resultados y a la visualización de los datos. La empresa crea necesidades. La universidad ve necesidades y es la única que crea capacidades.

### 5.1 Brecha previa: la base no puede decir quién es «gobierno regional»

Según la decisión interina I-2 (`gobernanza/DECISIONES_INTERINAS_2026-10-07.md:18`), GORE es una organización `kind = estado` **con relación de observación**. CORFO y SERCOTEC también son `estado`, pero no observan. **Esa relación no existe en el modelo**, y la 0092 lo deja escrito con lo medido (`0092_…_region.sql:200-216`):
- `estado` y `operador` llevan el mismo rol, `gestor_regional` (`0085_…:119-120`);
- en la copia local de producción del 01-10-2026, la única organización `estado` era la Secretaría Técnica.

**Consecuencia:** ninguna política puede hoy restringir la analítica «al gobierno regional» sin tocar también a CORFO, SERCOTEC y la Secretaría Técnica. Es una brecha de D1: falta la relación de observación. **La forma ya está recomendada:** el concilio del 14-10-2026 (`gobernanza/gates/CONCILIO_2026-10-14_ACTA.md`, #355) propone la opción B, una relación propia de observación que escribe sólo la administración de la plataforma (no una columna de `organization`), con región declarada en las dos partes y después de #359. La brecha se sigue en **#355**; **aquí no se inventa el campo**. Lo que sigue abierto es **el dato** —qué organización real es el GORE; no hay ninguna medida en producción— y la ratificación del dueño.

### 5.2 Superficies que hoy ven actores que, según la regla, no deberían

| Superficie | Quién la ve y no debería | Evidencia |
|---|---|---|
| **S-01** snapshot M-03…M-12 + `porTerritorio` | Empresa, universidad y Secretaría Técnica, con cualquier rol | `indicators.controller.ts:15` (`need.view`); `policy.guard.ts:20`; menú `SideNav.tsx:338-346` sin condición de rol |
| **S-02 / S-03 / S-04 / S-05** catálogo, agregados, serie y comparación M10 | Los cuatro tipos | `policy.guard.ts:126` sin rama de rol; `indicators-m10.controller.ts:58`, `:98`, `:117`, `:135` |
| **S-06** registrar mediciones | Los cuatro tipos **escriben** cifras que S-03 muestra | `policy.guard.ts:127`; `IndicatorCatalog.tsx:235-255` sin condición |
| **S-07** red y coropleta (`byRegion`, que cubre la plataforma entera, en `GET /network/by-region` desde #407) | Red: los cuatro tipos. Coropleta: gobierno regional con relación vigente y plataforma | `network.controller.ts` (`organization.view` y `regional.analytics.view`); `SideNav.tsx` |
| **S-12** consumo de IA | Los cuatro tipos, **por el API**. La pantalla ya está limitada a plataforma | `needs.controller.ts:369` (`audit.view`) frente a `admin/page.tsx:28` |

**Advertencia para quien implemente la parte (b):** restringir solo `indicator.view` **no cierra S-01**, que cuelga de `need.view`. Y `need.view` no se puede restringir sin quitarle el listado de necesidades a la universidad, que la regla sí le da. S-01 necesita su propia política. Tampoco cierra S-07, que cuelga de `organization.view`, ni S-12, que cuelga de `audit.view`.

S-08…S-11 son de `platform.admin`. Plataforma es otro eje que el rol y la regla del 05-10 no la nombra. **Si la administración de plataforma ve analítica o no es pregunta para el dueño**; este inventario no la marca como brecha.

### 5.3 La brecha inversa: el gobierno regional no ve el territorio

Aunque se restrinja todo a GORE, **hoy no existe ninguna cifra territorial entre organizaciones que GORE pueda ver**:
- S-01 calcula solo sobre la organización activa (`snapshot.service.ts:155`, `:165`). Para una organización `estado`, M-03 cuenta sus propias necesidades, que son normalmente 0 porque `need.create` exige `empresa` (`policy.guard.ts:344-366`). M-12 cuenta sus propios desafíos admitidos, no los que revisó.
- S-05 «comparación» devuelve como mucho la fila propia (§1, S-05).
- La política que daría a GORE lectura de las necesidades convertidas de su región está **escrita y no ejecutada** (`0092_…_region.sql:217-224`).

Es decir, el destinatario de la regla no tiene hoy nada que ver. Construirlo exige: la relación de observación de #355 con un GORE real (5.1) —y, como criterio de aceptación del CONTRA del 14-10, un segundo organismo `estado` que reciba 0 filas, y la región declarada en las dos partes—, declarar el grano territorial (ADR-061; el territorio canónico depende de B-02) y aplicar k = 5 a cada celda (P-16).

### 5.4 Small-N que no se aplica, o vacío que sale como 0

| Superficie | Qué pasa | Evidencia | Gravedad |
|---|---|---|---|
| **S-10** | Filtrar por organización en el navegador reconstruye el número exacto de membresías que S-09 suprime por debajo de k. La decisión #282 queda sin efecto en la misma pantalla | `admin/dashboard/page.tsx:156-160`, `:450` frente a `admin.service.ts:251` | Media (solo plataforma, pero contradice una decisión del dueño) |
| **S-01** M-xx | Por debajo de k se publica igual, con `bajoUmbral` como aviso. Está justificado porque solo cubre la organización propia (`snapshot.service.ts:4-7`). **Dejaría de valer** si el snapshot pasara a ser territorial para GORE | `:65-69`, `:511` | Baja hoy; alta si cambia el alcance |
| **S-03 / S-04** | Sin umbral sobre `sample_size` (S-05 sí lo aplica) | `indicator.service.ts:122-215`, `:345-385` | Baja: hoy solo cubren lo propio y lo de plataforma |
| **S-14 / S-15** | Los totales que suman filas de otras organizaciones (universidad en su región, Secretaría Técnica en revisión) no tienen umbral. Las filas también se ven, así que el total no revela nada que la lista no muestre | `needs.controller.ts:305-320`; `challenges.controller.ts:340-345` | Baja |
| **S-17** | Sin filtro territorial, el total de organizaciones de la plataforma es exacto. El directorio ya lista todos los nombres (`network.service.ts:96-98`) | `organizations.controller.ts:315-321` | Baja |
| **S-26** | `score` nulo se convierte en `0`: una capacidad sin puntaje se ve como «compatibilidad 0» | `matching.controller.ts:109` | Media |
| **S-30** | `latenciaMs: 0` cuando no hay base configurada, y siempre en asistencia IA: «0 ms» no es una latencia medida | `health.controller.ts:163`, `:225` | Baja (técnica; el estado `caido` va al lado) |
| **S-01** M-05 | Sin `valor`: con 0 necesidades creadas la pantalla escribe «0 de 0», no «sin valor» | `services/indicators.ts:108-109` | Baja |
| **S-07** `masConectada` | Nombra a la organización con más vínculos y su grado: una posición de ranking calculada en el navegador. La regla 5 de `data/dimensiones.md` §2 y el RF-008 de M10 prohíben ordenar por valor en comparaciones. Que esto aplique dentro de la red propia lo decide P-16 | `RedContexto.tsx:150-160`, `:324-326` | A decidir |

---

## 6. No medido

Nada de lo que sigue se pudo acreditar leyendo el código. Para afirmarlo hace falta ejecutar o consultar.

1. **Datos de producción.** No se consultó la base `vt`. Queda sin acreditar:
   - si `indicator_measurement` tiene filas, propias o de plataforma, que S-03 esté mostrando hoy;
   - cuántas organizaciones `estado` hay y cuál es GORE;
   - si quedan membresías con un rol que no corresponde a su tipo (`policy.guard.ts:350-355`).
2. **Comportamiento HTTP.** No se ejecutó ninguna ruta ni prueba. Las afirmaciones de «quién la ve» salen del guard y de la RLS leídos, no de una sesión real por rol. Existen pruebas que lo cubren en parte (`apps/api/src/indicadores-m10-http.test.ts`, `network-http.test.ts`, `admin-cifras-plataforma.test.ts`), y no se corrieron.
3. **Si se pintan** los totales de `knowledge`, `internships`, `funding` y `meetings`. El servicio web lee la cabecera; no se siguió hasta el componente.
4. **`GET /audit/:subjectType/:subjectId/times`.** No se leyó qué pantalla lo consume ni cómo pinta un estado sin fin.
5. **Columnas de las exportaciones CSV** (`COLUMNAS_NECESIDAD`, `COLUMNAS_DESAFIO`) y contenido de `GET /mi-organizacion/datos`: no se revisó si llevan alguna cifra agregada.
6. **`GET /admin/persons/directory`** (`platform-admin.controller.ts:667-668`): no se revisó si devuelve un total.
7. **`vt-landing`** (portada de marketing): fuera de este repositorio; no se inventarió.
8. **Pantallas de detalle** (`/needs/[id]`, `/challenges/[id]`, `/projects/[id]`, `/organizations/[id]`): no se recorrieron línea a línea en busca de contadores. Los contadores de listado sí (§3).
9. **Contrato OpenAPI:** no se contrastó si declara estas cifras con la misma forma (`null` frente a `0`).

---

## 7. Lo que queda para quien decide (no se contesta aquí)

| Pregunta | Dueño |
|---|---|
| ¿Qué organización real es el GORE, y qué viaja a quien observa? (la forma, relación de observación, la recomendó el concilio del 14-10 en #355) | Dueño / P-26 |
| ¿Ve la administración de plataforma analítica de dominio (S-08…S-11)? | Dueño |
| ¿Con qué política propia se restringe S-01, sabiendo que `need.view` no puede cerrarse? | Dueño (rol) + seguridad |
| ¿Criterio único para totales entre organizaciones: callar siempre, callar bajo k o publicar? (pendiente desde #315, `capabilities.controller.ts:85-95`) | P-16 |
| Firma de las fórmulas M-03…M-12 | P-03 |
| Grano territorial y semántica ecosistema ≡ región para una vista GORE | Dueño + B-02 |
