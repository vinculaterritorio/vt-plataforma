# Diagnóstico de madurez analítica — D0 · 28-09-2026

**Fase:** D0 del prompt `gobernanza/PROMPT_DATOS_NIVEL2.md` v2. Sólo lectura: no se tocó esquema, código de producto ni producción.
**Rama:** medido en `datos/n2-d0-diagnostico`, creada desde `main` en `666c336` dentro de un worktree aparte. Se integra por la rama `datos/n2-d0`, rehecha el 29-09 sobre `main`.
**Base medida:** `vt_n2_modulos`, en el contenedor `vt_postgres` (:55432). La creó `pnpm gate` corrido sobre `main` con `BASE=vt_n2`: 62 migraciones sobre base vacía, más `db/seed-dev.sql` y `db/seeds/indicadores-propuestos.sql`. **Son datos sintéticos de desarrollo.** Donde se usa otra base, se dice.
**Estado de la puerta al medir:** **roja, 8 fallos** sobre `main` (detalle en §0).

**Veredicto:** **nivel 1 con piezas del 2.** La hipótesis del prompt se sostiene y D0 no la falsa. De los seis criterios del nivel 2, ninguno se cumple entero: tres son parciales, dos no se cumplen y uno está `NO MEDIDO` (§8).


> **Actualización del 29-09-2026.** E-1 y E-2 ya se cumplen. El M10 falso y `POST /organizations` salieron (#257, PR #259), y `pnpm gate` da 28/28 en `main` (`db951b0`). P-03 y P-16 quedaron decididas por el dueño (#244, #245, PR #268); aplicarlas en el API es #264 y #265. **El veredicto de madurez no cambia:** D0 mide la capa de datos, y ninguna de esas entregas la añadió. Lo que cambia es que **D1 ya puede empezar**. La lección de este D0 se registró como **LEARN-048**, porque LEARN-039 ya existía en `main`.
---

## 0 · Condiciones de entrada

| # | Condición | Medido el 28-09 | Evidencia |
|---|---|---|---|
| E-1 | `pnpm gate` verde en `main` | **No: 8 fallos.** Son los mismos 8 de la auditoría del 27-09, porque `main` no se ha movido desde `666c336` | `PSQL_BIN="docker exec -i vt_postgres psql" PGPORT_APP=55432 BASE=vt_n2 pnpm gate` → `EXIT=8`. Rojos: esquema completo (75 tablas, se esperaban 73) · huella RLS (`metrics_fact` y `metric_aggregates` con `1\|0`) · pruebas de los guiones · memoria de aprendizaje · inventario de organización (2 tablas sin clasificar) · migraciones selladas · rutas sin pantalla (`GET`/`POST /api/v1/metrics`) · tests (API: **45 ✗ / 883 ✓ / 527 omitidas de 1455; 58 de 118 ficheros en rojo**). En verde: 62 migraciones, 16/16 suites SQL, trazabilidad (0 sin trazar), contraste, build del front |
| E-2 | M10 falso retirado | **No.** Los seis artefactos siguen versionados en `main` | `git ls-tree -r main`: `apps/api/src/controllers/metrics.controller.ts`, `apps/web/e2e/metrics.spec.ts`, `apps/web/src/components/dashboard/MetricsDashboard.{tsx,module.css}`, `db/migrations/0066_metrics_fact.sql`, `db/migrations/0067_metric_aggregates.sql` |
| E-3 | Clave de Gemini revocada | `NO MEDIDO`: es un acto del dueño en GCP | En `main`, «sin credenciales dentro» sale verde porque `check-secretos` no reconoce el formato `AQ.` (auditoría 27-09, hallazgo 1). La rama de la puerta se lo enseña, pero sin commitear |
| E-4 | PostgreSQL local con semilla | Sí, con una salvedad: **no existe `vt_dev`**. Hay `vt`, `vt_ci`, `vt_ci_modulos` y `vt_ci_tenants`, más las `vt_n2*` que dejó esta corrida | `SELECT datname FROM pg_database`. La base `vt` (la de docker-compose) tiene **75 tablas**, el catálogo territorial (16 regiones y 346 comunas) y **ningún dato de dominio** (0 organizaciones, 0 necesidades). Su `schema_migration` registra sólo **2** migraciones, `0066` y `0067`: su contabilidad no dice qué tiene (#69) |
| E-5 | Variables | No hay `.env` en la raíz ni `DATABASE_URL` en el entorno de esta sesión. La puerta las exporta ella misma | `ls .env` → no existe · `env \| grep DATABASE_URL` → vacío |

**Estado al 29-09:** E-1 **sí** (28/28 en `main` `db951b0`) · E-2 **sí** (#257) · E-3 sigue pendiente del dueño; la clave ya no está en el árbol (#258), pero sigue en el historial · E-4 existe `vt_dev`, copia de `vt_ci_modulos` creada para la E2E · E-5 sin cambios.

**Consecuencia (28-09):** E-1 y E-2 fallan, así que **D1 no empieza**. Este D0 y la skill `verificar-datos` (§6 del prompt) no cambian esquema ni código de producto, y se entregan igual. La skill **no se cablea** en `pnpm verify` ni en `pnpm gate`, por el motivo que se explica en `docs/datos/ISSUES_PROPUESTAS.md` → D1-4.

---

## 1 · Inventario analítico

### 1.1 Conceptos → tablas reales

| Concepto | Tablas | Notas medidas |
|---|---|---|
| **Necesidad** | `need` | `status` ∈ {`draft`,`structured`,`converted`,`archived`} (CHECK). **El API sólo escribe `draft` (por defecto) y `converted`** (`apps/api/src/modules/needs/need.service.ts:413`). No hay una sola ruta de código que ponga `structured` ni `archived`: `grep "UPDATE need"` da dos resultados, el genérico de edición (`:386`, que no toca `status`) y la conversión |
| **Actor** (= organización, nunca persona) | `organization` (sin RLS, es directorio), `membership` (sin RLS), `unit` | `organization.ecosystem_id` no tiene FK (brecha B-01 de `data/modelo-logico.md`) y en la semilla vale NULL en 5 de 5 |
| **Vinculación** — PROPUESTA de D0 | No es una tabla. Hay tres grados, y se propone medirlos por separado: | — |
| · *propuesta* | `match_candidate` (`challenge_id` → organización demandante; `capability_id` → `capability.organization_id`, la oferente) con `status = 'en_shortlist'` | Pre-vinculación: alguien la eligió, pero todavía no hay trabajo conjunto |
| · *efectiva* ← **se propone como medida principal** | `project` con `challenge_id` no nulo **y** ≥ 2 organizaciones distintas entre `project.organization_id` y `project_organization.organization_id` | Es el tramo desafío → proyecto de VT-TST-E2E-001 |
| · *formal* | `agreement` con `status = 'vigente'` + `agreement_organization` | Un convenio puede existir sin desafío ni proyecto, así que no entra en el embudo: se reporta aparte |
| **Territorio** | `region` (16) · `comuna` (346, `cut` PK) · `need.territory` (texto) · `need.commune_cut` · `organization.comuna_cut` · `organization.region` (texto heredado) · `organization_cobertura` (`region_codigo`, `comuna_cut`) · vista `organization_cobertura_comuna` | Las **cuatro** columnas de CUT/código tienen FK: `need.commune_cut → comuna`, `organization.comuna_cut → comuna`, `organization_cobertura.{region_codigo → region, comuna_cut → comuna}`. Un CUT inválido es **imposible por construcción** mientras existan esas FK |
| **Evento** | `audit_event` (append-only, RLS + FORCE, `detail` sólo ids y códigos) | Detalle en §1.3 |
| **Resultado → conocimiento** | `deliverable` (`delivered_at`), `milestone`, `knowledge_asset` (`source_type`/`source_id`, `published_at`, `retired_at`) | `knowledge_asset.source_id` es polimórfico y no tiene FK |

### 1.2 Columnas de tiempo por transición

| Transición | Columna en la tabla | Evento en `audit_event` | Observación |
|---|---|---|---|
| Necesidad creada | `need.created_at` | `NeedCreated` | — |
| Necesidad editada | `need.updated_at` (se sobrescribe) | `NeedUpdated` | La columna guarda sólo la última edición |
| Necesidad → estructurada | — | — | **La transición no existe en el código** |
| Necesidad → convertida | ninguna propia; `challenge.created_at` del desafío con `need_id` | `NeedConverted` + `ChallengeCreated` (la misma transacción, `need.service.ts:413-415`) | M-06 se calcula como `challenge.created_at − need.created_at` |
| Necesidad → archivada | — | — | **No existe en el código.** La «tasa de abandono» del prompt no se puede calcular |
| Desafío enviado a revisión | **ninguna** (`submitted` no tiene `submitted_at`) | `ChallengeSubmitted`, con `detail {from,to}` | Sólo la bitácora lo sabe |
| Desafío admitido | `challenge.reviewed_at` | `ChallengeAdmitted` | — |
| Se piden antecedentes | `challenge.info_requested_at` (se sobrescribe; el estado vuelve a `draft`) | `ChallengeInfoRequested` | Con idas y vueltas, la columna guarda sólo la última |
| Desafío rechazado | `challenge.closed_at` | `ChallengeRejected` | **Rechazar y cerrar escriben la misma columna.** Sólo el tipo de evento los distingue |
| Desafío a matching | `challenge.sent_to_matching_at` | `ChallengeSentToMatching` | Pasa a `published` + `visibility='ecosystem'` |
| Desafío cerrado | `challenge.closed_at` | `ChallengeClosed` | — |
| Candidato propuesto / en shortlist / descartado | `match_candidate.created_at` / `shortlisted_at` / — | `MatchCandidateProposed` / `…Shortlisted` / `…Discarded` | Descartar no tiene marca de tiempo propia |
| Proyecto creado / cambia de estado / cerrado | `project.created_at` / — / `project.closed_at` | `ProjectCreated` / `ProjectStatusChanged` / `ProjectClosed` | Los estados intermedios del proyecto sólo quedan en la bitácora |
| Entregable entregado | `deliverable.delivered_at` | `DeliverableDelivered` | — |
| Conocimiento publicado / retirado | `knowledge_asset.published_at` / `retired_at` | `KnowledgeAsset{Created,Published,Retired}` | — |
| Convenio registrado / vigente / terminado | `agreement.created_at` / `valid_from` (fecha) / `terminated_on` (fecha) | `Agreement{Registered,Activated,Terminated}` | **Ojo:** `AgreementRecorded` y `AgreementClosed` son acuerdos **de reunión** (`subject_type = 'meeting'`), no convenios. Un filtro `event_type LIKE 'Agreement%'` los mezclaría |

### 1.3 Cobertura de `audit_event`

**Por código** (fuente primaria): todas las transiciones del ciclo que existen en el código dejan evento. Las de `challenge` pasan por `anotar()` (`apps/api/src/modules/challenges/challenge.service.ts:265`) con `detail = {from, to}`, que es suficiente para reconstruir el ciclo de un desafío sin leer la tabla. Las de necesidad pasan por `audit()` en `need.service.ts:187,393,414-415`. Las de matching, proyectos, conocimiento y convenios, por sus servicios (`match.service.ts:239,283,338`; `project.service.ts:128,264,304`; `knowledge.service.ts:163,224,263`; `agreement.service.ts:234,299,341`).

**Lo que la bitácora NO cubre:** las transiciones de necesidad a `structured` y a `archived`, porque el código no las tiene.

**Membresía:** en `main`, la migración `0064_audit_membership_triggers.sql` escribe `MembershipStatusChanged` y `MembershipRevoked` **por trigger**, con `actor_identity` NULL. Es la lección del prompt: da 500 en los flujos entre contextos. En la rama de la puerta, `0070` retira esos triggers y el servicio sigue emitiendo sus propios eventos.

**Medición empírica.** Es una muestra de lo que el código emite de verdad, no del uso real:

| Base | Qué es | Eventos | Tipos distintos |
|---|---|---|---|
| `vt_n2` | Residuo de la suite de la API corrida hoy sobre `main` | 61 | 18 |
| `vt_ci` | Residuo de una corrida anterior sobre el árbol **sin commitear** de `fix/puerta-verde` (con 0065 arreglada y 0070) | 326 | 68 |

En `main` la suite sólo recorre 18 tipos porque 58 ficheros caen por el defecto de 0065 (reingreso). `NeedCreated` (37), `NeedConverted` (4), `ChallengeCreated` (4), `ProjectCreated` (25) y `SuggestionAppliedWithEdits` (2) aparecen en `vt_ci`. `ChallengeSubmitted`/`Admitted`/`SentToMatching` **no aparecen en ninguna de las dos**, aunque el código los emite: las pruebas que recorren la revisión, o no corrieron, o revirtieron su transacción. Que el ciclo del desafío se pueda reconstruir desde la bitácora está demostrado por código, **no por datos**.

---

## 2 · El M10 real

Cada número que llega a una pantalla, con su SQL y el lugar donde está escrita su definición. `metricas.md` = `data/metricas.md`; `ind_def` = fila de `indicator_definition` sembrada por `db/seeds/indicadores-propuestos.sql` (9 filas: M-01…M-08 y M-12, **todas `propuesta`, 0 firmadas**; 0 mediciones).

### 2.1 Endpoints

| Endpoint | Política | SQL (dónde) | Pantalla | Definición |
|---|---|---|---|---|
| `GET /indicators/snapshot` | `need.view` | `apps/api/src/modules/analytics/snapshot.service.ts:64-139`, bajo `withTenantContext` | `/indicators`, tabla «Cifras de operación» | Ver §2.2, KPI por KPI |
| `GET /indicators/definitions` | `indicator.view` | `SELECT * FROM indicator_definition WHERE status <> 'retirada'` (`indicator.service.ts:242-250`) | `IndicatorCatalog` | `ind_def` |
| `POST /indicators/definitions/:code/actions/sign` | `platform.admin` | `UPDATE indicator_definition SET status='firmada', signed_by, signed_at` (`:357-388`) | **Ninguna.** `IndicatorCatalog` sólo pinta el estado | — |
| `POST /indicators/measurements` | `indicator.record` | `INSERT INTO indicator_measurement` con `source` obligatorio (`:253-322`) | Formulario de `IndicatorCatalog` | El **valor lo escribe una persona**, con su fuente. No se calcula |
| `GET …/:code/series` | `indicator.view` | `SELECT m.*, d.code … FROM indicator_measurement m JOIN indicator_definition d` (`:325-354`) | **Ninguna.** `getSeries` existe en `apps/web/src/services/indicator-catalog.ts` y sólo lo usa el mock de `IndicatorCatalog.test.tsx` | — |
| `GET …/:code/aggregate` | `indicator.view` | `serie()` + `agregar()` en TypeScript (`:115-210`): reglas de compatibilidad, sin sumar medianas y sin promediar tasas | `IndicatorCatalog`, una llamada por definición | Reglas de `data/dimensiones.md` §2 |
| `GET …/:code/comparison` | `indicator.view` | Sin `VT_SMALL_N_THRESHOLD`, 400 que nombra P-16 (`:431-449`). Con umbral, `SELECT … FROM indicator_measurement` bajo RLS (`:452-463`) | **Ninguna** (`getComparison`, igual que `getSeries`) | VT-M10-RF-007/008 |
| `GET /network` | `organization.view` | `apps/api/src/modules/network/network.service.ts`: aristas por convenio y proyecto bajo RLS (`:130-201`); nodos desde `organization` (`:254-267`); **`byRegion` cuenta TODAS las organizaciones del país por región** (`:95-105`) | `/red`: `GrafoVinculos`, `CoropletaRegiones` | **Sin métrica.** Ni «organizaciones por región» ni «vínculos» tienen un M-xx |
| `GET/PUT /organizations/mine/cobertura` | — | `organization_cobertura` | `CoberturaTerritorial` (ficha de organización) | Dato de dominio, no métrica |

`check-rutas-huerfanas.mjs` da `series`, `comparison` y `sign` por alcanzadas: compara el trozo estable del camino, hasta el primer parámetro (`scripts/check-rutas-huerfanas.mjs:149-150`), y `/indicators/definitions` lo menciona `listDefinitions`. El propio guion se declara heurístico (`:20`). Resultado: **tres rutas del M10 sin pantalla pasan la puerta**.

El contrato OpenAPI (`specs/001-vs01/contracts/openapi.yaml:586`) declara **sólo `/indicators/snapshot`**. Las seis rutas de `IndicatorsM10Controller` y `/network` no están declaradas (#71).

### 2.2 El snapshot, KPI por KPI

| KPI | Lo que calcula el código | Lo que dice el diccionario | ¿Coinciden? |
|---|---|---|---|
| M-03 | `count(*)` de `need` con `created_at` en el mes UTC en curso, hasta ahora | `metricas.md`: «Nº de need creadas en la ventana»; la exclusión de archivadas está pendiente | Sí. Las archivadas se informan aparte, en el predicado |
| M-04 | `count(*)` de `challenge` creados en el mes | Igual | Sí |
| M-05 | **Cohorte:** necesidades creadas en el mes que tienen un desafío creado **también** en el mes, sobre necesidades creadas en el mes (`:82-93`) | `metricas.md` e `ind_def`: «challenge con `need_id` creados en la ventana / need creadas en la ventana», un cociente **de periodo** | **No.** El código lo dice abiertamente («No es "challenges del mes / needs del mes"») y el contrato OpenAPI lo nombra «M-05-cohorte», pero el diccionario no se actualizó. Son dos números distintos con el mismo ID |
| M-06 | Mediana de `challenge.created_at − need.created_at`, en días, para los desafíos **creados en el mes** con `need_id` (`:116-128`). Sin recorte de >90 días. **Sin pares devuelve `numerador: 0`** (`:190`) | Mediana en pares vinculados; umbral de outliers a firmar | Casi. El 0 sin pares contradice la regla del propio M10 («una lista vacía NO es cero», `indicator.service.ts:117-119`). La pantalla lo tapa («Sin pares en el mes» cuando `nCelda = 0`), pero **el API publica 0** |
| M-08 | **Conteo** de `SuggestionApplied` + `SuggestionAppliedWithEdits` + `SuggestionDiscarded` en el mes | `ind_def`: **`porcentaje`**, «Nº por disposición / total de sugerencias emitidas» | **No.** El código dice que «ese evento no existe», pero desde `0055` las sugerencias emitidas están en `ai_suggestion` (`apps/api/src/modules/ai/sugerencias.repo.ts:103`). El denominador ya se puede calcular |
| M-07 | **No se sirve** («no hay evento de emisión IA», cabecera de `snapshot.service.ts`) | `ind_def`: tasa, `audit_event` de asistencia IA / need creadas | **Desfasado.** `AiAssistanceRequested` se emite con `performed_by_ai = true` (`apps/api/src/controllers/needs.controller.ts:467`) |
| M-01, M-02 | No se sirven | Nivel `plataforma`. `registrarMedicion` prohíbe escribirlos desde una sesión (`indicator.service.ts:291-299`) | No hay proceso por lotes que los calcule. Quedan vacíos |
| M-12 | No se sirve | `metricas.md`: `VS-02+`, «mediana submitted→admissible», requiere B-05. `ind_def`: igual | **El diccionario está atrasado:** `challenge.reviewed_at` existe y `ChallengeSubmitted` lleva `occurred_at`, así que ya es calculable **desde la bitácora**. El prompt lo propone como `reviewed_at − created_at`, que **no es la misma magnitud**: incluye el tiempo de redacción. Decide P-03 |

**Cobertura del diccionario sobre el M10 real:** de los 7 números o conjuntos que llegan a pantalla (5 KPI del snapshot, `byRegion` y el conteo de vínculos del grafo), **5 tienen M-xx y 2 no**. De esos 5, **2 divergen de su definición** (M-05 y M-08). Además, ninguna pantalla muestra series ni comparaciones.

### 2.3 Restos del M10 falso, a retirar (sin analizar)

`apps/api/src/controllers/metrics.controller.ts` · `apps/web/src/components/dashboard/MetricsDashboard.tsx` · `MetricsDashboard.module.css` · `apps/web/e2e/metrics.spec.ts` · `db/migrations/0066_metrics_fact.sql` · `db/migrations/0067_metric_aggregates.sql`. Tablas `metrics_fact` y `metric_aggregates` con RLS sin FORCE. No se citan como evidencia de nada.

---

## 3 · Consultas analíticas sobre el OLTP

| Pregunta | Respuesta | Evidencia |
|---|---|---|
| ¿Corren bajo `withTenantContext`? | **Sí, todas las del M10 real**: snapshot, las cinco de `indicator.service.ts` y `redDelContexto` | `snapshot.service.ts:50`; `indicator.service.ts:243,258,332,362,452`; `network.service.ts:169` |
| ¿Quién ve comparaciones entre instituciones? | **Nadie, de hecho.** Sin umbral, 400. Con umbral, la política `indicator_measurement_propia` (`organization_id = vt_current_org()`) sólo deja ver la propia organización: la comparación devuelve una fila y `hiddenBySmallN = 0`. **VT-M10-RF-007 no está implementado**, y una prueba lo deja escrito | `pg_policies` sobre `indicator_measurement`; `apps/api/src/indicadores-m10-http.test.ts:597-653` (el `it.skip` y la prueba que congela el hueco) |
| ¿Se aplica small-N? | **En el M10, sí**: falla cerrado sin k (`indicator.service.ts:224-230`, sin valor por defecto). **En `/network`, no**: `byRegion` publica el número de organizaciones de todo el país por región, sin umbral. El código lo defiende porque «no enseña nada que `GET /organizations` no enseñe ya» (`network.service.ts:86-91`). `data/privacidad.md` §3 dice «**toda** vista comparativa interinstitucional **o territorial** pasa por un filtro de tamaño de celda». Por la letra de la regla, es una celda territorial publicada sin k | ver refs |
| ¿Qué permisos protegen escribir un número? | `indicator.view` e `indicator.record` están en el **caso general** del guard: basta una membresía activa, sin rol. Cualquier miembro, incluido `representante_empresarial`, puede registrar una medición de su organización con el valor que quiera, siempre que diga una fuente | `apps/api/src/guards/policy.guard.ts:97-98` y la lista de políticas «de contexto» que la rodea |
| ¿Qué sale del alcance de una organización? | `organization` (directorio, sin RLS) · `organization_cobertura` (política SELECT `true`) · `indicator_definition` (catálogo, sin RLS) · mediciones de nivel `plataforma` (SELECT `scope_level='plataforma'`) · `/network.byRegion` · el listado de `/capabilities` entre instituciones, sin total (#99, LEARN-037) | `pg_policies`; huella RLS |
| ¿Los tableros leen el OLTP como warehouse? | **Sí.** El snapshot consulta `need`, `challenge` y `audit_event` en vivo. Su cabecera lo admite («no es warehouse M10»), y VT-INT-BI-001 lo prohíbe como destino | `snapshot.service.ts:1-5` |

**Para D1-1: un esquema nuevo fuera de `public` escapa hoy a los tres controles de RLS de la puerta.**

- `contar_tablas` filtra `schemaname='public'` (`scripts/verificacion-autoritativa.sh:332-333`).
- `huella_rls` filtra `nspname='public'` (`:351`).
- `roles-adr043.test.ts` filtra `relnamespace = 'public'::regnamespace` (`apps/api/src/roles-adr043.test.ts:68-83`).

Un `analytics.fact_necesidad` sin RLS pasaría los tres en verde. Y el test no comprueba lo que dice el prompt («toda tabla con `organization_id` lleva RLS y FORCE»): comprueba «toda tabla **con RLS** tiene FORCE». Hay 40 tablas con `organization_id`, y cuatro no tienen RLS por diseño (`membership`, `membership_pendiente`, `session`, `vt_session`: se leen antes de resolver el contexto).

---

## 4 · Calidad (semilla local, `vt_n2_modulos`, **sintética**)

| Medida | Resultado | Consulta (resumida) |
|---|---|---|
| Necesidades | 2, las dos `draft` | `SELECT status, count(*) FROM need GROUP BY 1` |
| Título o descripción vacíos | 0 / 2 | `btrim(title) = ''`, `btrim(description) = ''` |
| Sin `territory` | 0 / 2 | `territory IS NULL OR btrim(territory) = ''` |
| `territory` no normalizado (no casa con `lower(comuna.nombre)`) | 0 / 2 («San Carlos», «Quillón») | `NOT EXISTS (SELECT 1 FROM comuna c WHERE lower(c.nombre) = lower(btrim(n.territory)))` |
| `need.commune_cut` nulo | **2 / 2 (100 %)** | Nadie lo escribe (`need.service.ts:156-165`: «`commune_cut` no se escribe») |
| `organization.comuna_cut` nulo | 0 / 5 | — |
| `organization_cobertura` | 0 filas | — |
| CUT inválidos, en las tres tablas | 0, **y no puede haber otro valor**: hay FK a `comuna(cut)` y `region(codigo)` | `pg_constraint` (§1.1) |
| Nombres de comuna repetidos | 0 de 346: normalizar por nombre no es ambiguo | `GROUP BY lower(nombre) HAVING count(*) > 1` |
| Duplicados probables de necesidad (misma org + mismo título normalizado) | 0 | — |
| Organizaciones con el mismo nombre normalizado | 0 | — |
| Huérfanos | 0 posibles en `challenge.need_id`, `project.challenge_id`, `match_candidate.challenge_id`, `ai_suggestion.need_id` (hay FK). **Sin FK:** `audit_event.subject_id`, `knowledge_asset.source_id` y `organization.ecosystem_id` pueden quedar colgando | `pg_constraint` |
| `unaccent` | **No instalada** (hay `pgcrypto` y `pg_trgm`). «Quillon» sin tilde no casaría con «Quillón» | `pg_extension` |

**Riesgo de VT-06 que la semilla no ve.** En `main`, la web manda el **CUT** como `territory` (`apps/web/src/app/(protected)/needs/new/page.tsx:122`) y el API lo guarda como si fuera el nombre (`need.service.ts:162-165`). En producción, toda necesidad creada desde ese despliegue puede tener `territory = '16207'` en vez de un nombre. `consultas-produccion.sql` lo cuenta (Q-06). El árbol sin commitear de la puerta corrige el envío (`nombreDeComunaElegida`), pero **sigue sin escribir `commune_cut`**: eso es #217.

---

## 5 · Texto libre

| Medida | Semilla |
|---|---|
| `need.description`, longitud | 104 y 34 caracteres |
| `need.original_text`, longitud | 104 y 34. En las dos es **idéntico** a `description`: la semilla no simula la estructuración |
| `ai_suggestion` | 0 filas |
| `capability_taxonomy` | **0 filas, y no tiene semilla en ningún archivo** (`grep capability_taxonomy db/seeds db/seed-dev.sql`: sólo aparece en migraciones) |
| `challenge_taxonomy` | 0 filas |
| `capability` | 0 filas |

D2-3 (TF-IDF contra taxonomía) no tiene **ni una etiqueta** en ninguna base local. Si producción tampoco tiene taxonomía poblada, la pregunta no se puede plantear: primero hay que poblar el vocabulario, y eso es decisión de producto.

---

## 6 · Producción — `NO MEDIDO`

El agente no accede a producción. `docs/datos/consultas-produccion.sql` trae 16 consultas (Q-00…Q-15) **de sólo agregados**, con el resultado esperado de cada una, para que el dueño las corra con:

```bash
ssh vt-pg 'psql "${DATABASE_URL%/*}/vt" -X -f -' < docs/datos/consultas-produccion.sql > d0-prod.txt
```

- **Sólo lectura, comprobado:** la sesión fija `default_transaction_read_only = on`. Un `INSERT` añadido al final falla con `cannot execute INSERT in a read-only transaction`, probado contra `vt_n2_modulos`.
- **Sin `ON_ERROR_STOP`, a propósito:** si producción va atrás en migraciones, una columna que no exista rompe sólo su consulta.
- **Las 16 corren sin error** sobre el esquema de `main`.
- **Q-00 va primero** porque con FORCE RLS un rol sin BYPASSRLS vería 0 filas en todo, y esos ceros serían falsos.
- **`d0-prod.txt` no se sube:** se copian las cifras al diagnóstico.

Lo último medido por otros, **no re-medido hoy**: al 17-09, 190 eventos de auditoría y 0 sugerencias de IA (auditoría de persistencia). Al 21-09, 3 organizaciones ubicadas, 2 convenios, 2 proyectos y 0 filas de partes (comentario en `network.service.ts:75-80`).

---

## 7 · Potencia estadística

Calculado con α = 0,05 bilateral y potencia 0,80 (z = 1,960 y 0,842). Fórmulas, para rehacerlo a mano:

- **Eventos para log-rank 1:1 (Schoenfeld):** d = (z₀,₉₇₅ + z₀,₈₀)² / (0,25 · ln(HR)²).
- **Semiancho h de una proporción** con p = 0,5: n = z₀,₉₇₅² · 0,25 / h². Para precision@5 se divide entre 5 recomendaciones por desafío, y se duplica con un efecto de diseño de 2.
- **Dos proporciones** (0,30 contra 0,10): n = [z₀,₉₇₅ · √(2·p̄(1−p̄)) + z₀,₈₀ · √(p₁(1−p₁) + p₀(1−p₀))]² / (p₁ − p₀)².
- **Coeficiente de variación de una tasa de Poisson:** CV = 1/√eventos.

| Pregunta | n que exige | n disponible | ¿Alcanza? |
|---|---|---|---|
| D2-1 · Kaplan-Meier + log-rank, dos grupos 1:1 | **66 conversiones** (eventos) para detectar HR = 2 · 191 para HR = 1,5 · 27 para HR = 3 (Schoenfeld) | Semilla: 0 conversiones. Producción: 2 proyectos al 21-09; necesidades convertidas `NO MEDIDO` | **No** |
| D2-1 · Cox con región (15 variables indicadoras) | 150–300 eventos (10–20 por parámetro) | Ídem | **No** |
| D2-2 · Tasa por comuna con bayes empírico | ≈ 12 eventos por comuna para CV ≤ 0,30 → ≈ 4.150 necesidades si se quiere cubrir las 346. El bayes empírico baja la exigencia, pero no la anula | Semilla: 2. Además depende de #217 y de la licencia de INE/CASEN | **No** |
| D2-3 · Clasificación contra taxonomía | Regla práctica: ≥ 20–50 ejemplos etiquetados por clase | 0 etiquetas, 0 clases | **No se puede plantear** |
| D2-4 · precision@5 contra azar | ≥ 20 desafíos con vinculación conocida para un IC de ±0,10 (≥ 39 con efecto de diseño 2). Distinguir p@5 = 0,30 de 0,10 exige ≈ 13 desafíos | Semilla: 0 `match_candidate`, 0 proyectos | **No** |

**Conclusión:** con lo medible hoy, **ninguna pregunta de D2 tiene n suficiente**. Sobre la semilla sólo cabe una prueba de humo del método, rotulada «SEMILLA — sin valor inferencial». Criterio (f): `NO MEDIDO` en producción y **No** en local.

---

## 8 · Veredicto por criterio

| Criterio del nivel 2 | Veredicto | Por qué |
|---|---|---|
| **(a)** Capa analítica separada del OLTP sin romper RLS | **No** | No existe esquema `analytics`: sólo `public`. El snapshot lee el OLTP en vivo. RLS sí se respeta (`withTenantContext` en todo el M10), pero no hay capa separada |
| **(b)** Diccionario versionado que cubre el 100 % del M10 real | **Parcial** | Existen `data/metricas.md` (15 métricas) e `indicator_definition` (9), y los 5 KPI del snapshot tienen ID. Pero `byRegion` y los vínculos no tienen métrica; M-05 y M-08 divergen de su definición; y M-07 y M-12 están atrasados respecto de lo que ya se puede calcular. No es legible por máquina ni hay control que detecte la deriva |
| **(c)** Contratos de calidad en `pnpm verify` y `pnpm gate` | **Parcial** | Hay contratos **de esquema**: FK de CUT, CHECK de estados y de coherencia (`challenge`, `indicator_definition`, `agreement`), 16 suites SQL de ataque e inventarios personal y de organización. **No hay contratos sobre los datos**: completitud, frescura o normalización de `territory` |
| **(d)** Ciclo de vida instrumentado | **Parcial** | El ciclo del desafío se reconstruye desde `audit_event` con `{from,to}`, y convenios, proyectos y conocimiento dejan evento. Pero `submitted` no tiene columna; rechazar y cerrar comparten `closed_at`; la necesidad no tiene `structured` ni `archived` en código; y la cobertura empírica no está demostrada (§1.3) |
| **(e)** Supresión small-N con k parametrizado, fallando cerrado | **Parcial** | El M10 falla cerrado sin k (`VT_SMALL_N_THRESHOLD`, sin valor por defecto) y `/capabilities` no publica total (#99). **`/network.byRegion` publica celdas territoriales entre instituciones sin k.** No hay una función única de supresión |
| **(f)** ≥ 2 análisis inferenciales reproducibles con IC, sobre datos reales | **No** (local) · `NO MEDIDO` (producción) | Cero análisis. §7: ningún n alcanza |

**Nivel acreditado: 1 con piezas del 2.** Hay conteos en pantalla y definiciones parcialmente explícitas; las reglas de agregación de VT-M10-RF-006 y la firma son piezas de nivel 2 que funcionan. La hipótesis era verdadera: se continúa.

---

## 9 · Lo que el prompt suponía y la medición corrige

1. **«Toda tabla con `organization_id` lleva RLS y FORCE (lo comprueba `roles-adr043.test.ts`)».** El test comprueba RLS ⇒ FORCE, y sólo en `public`. Cuatro tablas con `organization_id` no tienen RLS, a propósito. Para D1-1, esto obliga a extender los tres controles al esquema nuevo **en el mismo commit** de la migración.
2. **«Tasa de abandono: `archived` sin desafío / `archived`».** No hay ruta de código que archive una necesidad. La métrica no se puede calcular hasta que exista la transición, y que exista es decisión de producto.
3. **«Tiempo de revisión = M-12 (`challenge.reviewed_at − created_at`)».** El diccionario define M-12 como `submitted → admissible`. Son magnitudes distintas. La del diccionario ya se puede calcular desde la bitácora; decide P-03.
4. **«Tasa de conversión = M-05».** El M-05 que se sirve es una cohorte y el del diccionario un cociente de periodo. Hay que elegir uno y renombrar el otro (P-03).
5. **«La semilla tiene 2 necesidades, 0 desafíos, 0 proyectos, 5 organizaciones y 0 mediciones».** Confirmado en `vt_n2_modulos`. Además: 0 capacidades, 0 taxonomías, 0 sugerencias, 0 eventos.
6. **E-4, «las pruebas esperan `vt_dev`».** `vt_dev` no existe en esta máquina. La puerta no la necesita: crea las suyas.
7. **«Siguiente número libre: 0071».** Correcto si se integra la rama de la puerta (0070). En `main` hay un hueco en 0068 que nunca existió. **No se debe rellenar:** una base con 0069 aplicada vería llegar una migración anterior.

---

## 10 · Hallazgos nuevos, fuera del nivel de madurez

Ninguno se arregló aquí (D0 es de sólo lectura). Van como propuesta en `docs/datos/ISSUES_PROPUESTAS.md` → «Hallazgos de D0».

- **H-D0-1.** El API publica `M-06 = 0` cuando no hay pares (`snapshot.service.ts:190`).
- **H-D0-2.** RF-007: la comparación entre organizaciones sólo ve la propia (`indicadores-m10-http.test.ts:597-653`).
- **H-D0-3.** `/network.byRegion` publica celdas territoriales entre instituciones sin k.
- **H-D0-4.** `indicator.record` no comprueba rol.
- **H-D0-5.** `series`, `comparison` y `sign` no tienen pantalla, pero `check-rutas-huerfanas` los da por alcanzados.
- **H-D0-6.** Las rutas del M10 no están en OpenAPI (#71).
- **H-D0-7.** `AgreementRecorded`/`AgreementClosed` son de reunión y comparten prefijo con los de convenio.
- **H-D0-8.** La base `vt` local registra 2 migraciones de 75 tablas (#69).
- **H-D0-9.** Un esquema fuera de `public` escapa a los controles de RLS (§3).

---

## 11 · Primera corrida de la skill `verificar-datos`

Reporte: `.claude/skills/verificar-datos/reportes/2026-09-28-8769316.md`. Se midió la base `vt_n2_verificar` (clon de `vt_n2_modulos`) con el API de `main` levantado en local, en :3101, contra esa base. **Veredicto: ROJO**, y es el punto de partida honesto.

| Criterio | Resultado |
|---|---|
| V-01 contratos SQL | ✓ 5/5 |
| V-03 CUT inválidos | ✓ 0 |
| V-05 small-N | ✗ **4 celdas de `/network.byRegion` publicadas con k nulo** (H-D0-3). La comparación falla cerrada (400 que nombra P-16) |
| V-07 cobertura del diccionario | ✗ **82 % (9/11)**: `byRegion` y `totalVinculos` no tienen métrica |
| V-09 latencia P95 | ✓ los 6 GET del M10 entre 5 y 11 ms (n = 20) |
| V-11 mutación | ✓ 8/8: anular cada control tumba la suite de 41 pruebas |
| V-02, V-04, V-06, V-08, V-10 | NO MEDIDO: esperan D1-1, D1-3 o D2 |

Los dos rojos no se iteraron: los dos se resuelven con una decisión del dueño (P-16 y P-03), no con código.

## 12 · Decisiones del dueño que desbloquean

| Decisión | Qué desbloquea | Estado (29-09) |
|---|---|---|
| Retirar el M10 falso y `POST /organizations` (E-1, E-2) | Poner la puerta en verde → D1 | **Hecho** (#257, PR #259) |
| **P-03:** dueño de las métricas; firma; M-05 cohorte o periodo; M-12 con qué magnitud; M-08 conteo o porcentaje | D1-3, V-06, V-07 | **Decidida** (#244): el dueño del proyecto, M-05 cohorte, M-08 porcentaje, M-12 enviado → admisible. En el API: #264 |
| **P-16:** valor de k y si `byRegion` (organizaciones, personas jurídicas) entra en la regla | D1-5, V-05, H-D0-3 | **Decidida** (#245): k = 5, incluido `byRegion`. En el API: #265 |
| ¿Existen las transiciones de necesidad a `structured` y `archived`? | Métrica de abandono | Abierta |
| Quién puede registrar mediciones (`indicator.record`) | H-D0-4 | Abierta |
| Quién puede comparar entre organizaciones (RF-007) | H-D0-2 | Abierta |
| P-27 (proveedor de IA) · M-14 y M-15 · Python sí o no · INE/CASEN · extracción de producción · prioridad de #217 | D2 entero | Abierta; #217 avanzó (nombre de comuna, PR #261) |
