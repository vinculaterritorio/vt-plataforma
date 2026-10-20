# #332 — Inventario de la superficie analítica y plan de partición

**Rol:** BI del concilio. **Estado de todo lo que sigue: PROPUESTA.** BI propone y no firma: las fórmulas son de P-03, el umbral es de P-16 y las preguntas de la sección 6 son del dueño (o del concilio, como interinas).
**Árbol medido:** `757633c` (rama `worktree-agent-a65c8e8323afd995f`, salida de `main`), 13-10-2026.
**Cubre:** sólo el primer criterio de aceptación de #332 (el inventario) y el plan para partir el resto. No cambia código del API ni de la web.
**Regla contra la que se dictamina:** I-11 (`gobernanza/DECISIONES_INTERINAS_2026-10-07.md:27`): cada organización ve las cifras de la suya; la vista agregada del territorio es de GORE (organización `estado`, rol `gestor_regional`) y de la administración de plataforma, siempre con k = 5. Con I-1, I-2, I-4, I-6 e I-12, y D-1 y D-2 del mismo documento.

> **Actualizado tras #407 (19-10-2026), rama `claude/332-cobertura-por-rol`.** `byRegion` ya no viaja en `GET /network`: se sirve en `GET /network/by-region` (`network.controller.ts`, `territorioDeLaRed` en `network.service.ts`) bajo `regional.analytics.view`, igual que `GET /indicators/definitions/:code/comparison`. Las dos las ven el gobierno regional con relación de observación vigente (0112) y la administración de la plataforma con contexto; el resto recibe 403 `VT_AUTH_FORBIDDEN` (sin contexto, `VT_CONTEXT_INVALID`). La serie y el agregado ya no entregan filas de ámbito plataforma a una membresía común. Lo mide `apps/api/src/analitica-territorial-http.test.ts`. Las filas marcadas «Actualizado» lo reflejan; el resto conserva la medición de su fecha.


---

## 1. Cómo se construyó el universo

### 1.1 API

- **Universo:** todo decorador de ruta (`@Get`, `@Post`, `@Put`, `@Patch`, `@Delete`) en `apps/api/src/**/*.ts`, sin ficheros `*.test.ts`. Recorrido con un guion de Node sobre el árbol; por cada ruta se leyó el prefijo de `@Controller` y la `@RequirePolicy` contigua.
- **Conteo:** **211 rutas en 33 ficheros** (32 de `controllers/` y `modules/auth/auth.controller.ts`). `docs/architecture/generated/api-inventory.json` dice 210: está una ruta por detrás del árbol; no se regeneró aquí.
- **Criterio de «lleva cifra»**, aplicado a las 211:
  1. agregados SQL en los servicios (`count(`, `sum(`, `avg(`, `percentile`, `GROUP BY`): 25 ficheros con al menos uno;
  2. cabecera `X-Total-Count` en controladores: 13 rutas;
  3. campos numéricos derivados en la respuesta (`score`, `rowCount`, `resumen`, contadores calculados en JavaScript).
- **Resultado:** **37 rutas llevan una cifra** y se leyeron hasta el SQL o el servicio (tablas 2.1 a 2.3). **174 no la llevan** según ese criterio: son altas, cambios de estado, lecturas de una ficha o listados sin total. Esas 174 **no se leyeron línea a línea**; pasaron por la búsqueda y nada más.
- **RLS:** el alcance real se leyó de `db/migrations/` (políticas de `need`, `challenge`, `audit_event`, `indicator_measurement`, `capability`, `internship_opportunity`, `knowledge_asset`, `training_offer`, `training_gap`, `agreement`, `project`) y de `packages/auth/src/db-context.ts`.

### 1.2 Web

- **Universo:** `apps/web/src/app/**/page.tsx` (**34 páginas**), `apps/web/src/components/**/*.tsx` sin pruebas (**62 componentes**) y los otros 4 `.tsx` de `app/` (dos `layout`, `error`, `not-found`). Los 25 componentes de `packages/ui` quedan fuera: son de presentación y no piden datos; **no se revisaron**.
- **Criterio:** expresiones que pintan un número (`.length`, `total*`, `resumen.*`, `nCelda`, `toLocaleString`, `toFixed`, `Math.round`, `%`, `X-Total-Count`), más la lectura de las pantallas que nombra la issue.
- **Resultado:** **23 de 34 páginas** pintan al menos una cifra (por sí mismas o por un componente) y **25 de 62 componentes**. Las 11 páginas y los 37 componentes restantes se clasificaron por la búsqueda, no por lectura completa.
- Los 4 `.tsx` restantes de `app/` no pintan cifras.

### 1.3 Datos (sólo lectura)

Base local `vt` del contenedor `vt_postgres` (`localhost:55432`), en transacción `READ ONLY`, el 13-10-2026:

| Medición | Valor |
|---|---|
| Organizaciones por tipo | 2 `empresa`, 2 `universidad`, 1 `operador`, **0 `estado`** |
| Membresías activas | 3 `representante_empresarial` en empresa; 3 `gestor_institucional` y 1 `representante_empresarial` en universidad; 2 `gestor_regional` en operador |
| `indicator_definition` | 9, todas `propuesta` (7 de ámbito organización, 2 de plataforma) |
| `indicator_measurement` | **0 filas** |
| Organizaciones con comuna / con `region` en texto | 5 de 5 / **0 de 5** |
| Necesidades con comuna | 6 de 18 |
| Necesidades, desafíos, proyectos, convenios, interacciones de IA | 18, 6, 2, 0, 34 |

Producción no se midió.

---

## 2. Inventario del API

«Cualquier membresía» significa: los tres roles del catálogo en cualquier tipo de organización, porque la política no tiene bloque de rol ni de tipo en `policy.guard.ts`. Hoy no hay ninguna organización `estado` en la base local, así que lo que vería GORE es lectura de código, no medición.

### 2.1 Rutas cuya finalidad es una cifra (15)

| # | Ruta · fichero:línea | Qué cifra | Alcance real | Permiso · quién la ve hoy | Small-N | Sin dato | Veredicto I-11 |
|---|---|---|---|---|---|---|---|
| 1 | `GET /indicators/snapshot` · `controllers/indicators.controller.ts:14` → `modules/analytics/snapshot.service.ts:154` | M-03, M-04, M-05, M-06, M-07, M-08, M-12 del mes, y `porTerritorio` (M-03 por comuna) | **Organización.** `withTenantContext` sin `vt.alcance`: las políticas que abren filas ajenas (0081, 0082, 0083) no se activan (`db-context.ts:81-85`) | `need.view` · cualquier membresía | `porTerritorio` agrupa bajo k con complemento (`snapshot.service.ts:476`). En los indicadores `bajoUmbral` sólo avisa: no hay celda ajena | `valor: null` en M-06, M-07, M-08, M-12. `numerador` de M-06 y M-12 va en 0 (`:539`, `:600`): el contrato lo pide numérico. M-05 sin necesidades sale «0 de 0» | **Conforme** (I-1) |
| 2 | `GET /indicators/definitions` · `indicators-m10.controller.ts:57` | Ninguna: catálogo de fórmulas y su estado de firma | Común (tabla sin `organization_id`) | `indicator.view` · cualquier membresía | No aplica | No aplica | **Conforme** |
| 3 | `GET /indicators/definitions/:code/series` · `:97` → `indicator.service.ts:345` | Mediciones registradas de un indicador | **Organización + plataforma.** RLS: las propias (`0015_indicadores.sql:195`) y toda fila con `scope_level = 'plataforma'` (`0015:204`) | `indicator.view` · cualquier membresía | No se aplica | Lista vacía | Propias: **conforme**. Filas de plataforma: **hay que cerrar** (latente: hoy 0 filas y ningún proceso las escribe) |
| 4 | `GET /indicators/definitions/:code/aggregate` · `:116` → `indicator.service.ts:122` | Suma o tasa recompuesta de la serie | El mismo de la fila 3 | `indicator.view` · cualquier membresía | No se aplica | `{ ok: false, reason }`, nunca 0 (`:123-127`) | Igual que la fila 3 |
| 5 | `GET /indicators/definitions/:code/comparison` · `indicators-m10.controller.ts` → `compararEntreOrganizaciones` | Valor por organización, `hiddenBySmallN` | **Por diseño, territorio; en la práctica, organización.** Corre bajo `withTenantContext` y la RLS de `indicator_measurement` sólo deja ver lo propio: RF-007 no está implementado (congelado en `analitica-territorial-http.test.ts` F1 e `indicadores-m10-http.test.ts`) | **Actualizado (#407):** `regional.analytics.view` · gobierno regional con relación vigente y plataforma con contexto; el resto 403 | k = 5, sólo endurecible | `rows: []` con `hiddenBySmallN` | **Cerrado** para la membresía común (403). Lo que ve quien sí puede sigue siendo sólo lo suyo: RF-007 queda abierto |
| 6 | `POST /indicators/measurements` · `:86` → `indicator.service.ts:248` | Escribe una medición de la organización del contexto | Organización (las de plataforma se rechazan, `:294`) | `indicator.record` · cualquier membresía | No aplica | No aplica | Propias: conforme. Si GORE registra: **pregunta 6.4** |
| 7 | `POST /indicators/definitions/:code/actions/sign` · `:76` | Ninguna: firma una fórmula | Plataforma | `platform.admin` | No aplica | No aplica | **Conforme** |
| 8 | `GET /network` · `controllers/network.controller.ts` → `redDelContexto`; **y desde #407** `GET /network/by-region` → `territorioDeLaRed` | `GET /network`: `totalVinculos`, nodos y aristas, **sin `byRegion`**. `GET /network/by-region`: `byRegion` (organizaciones por región) y `umbralSmallN` | `GET /network`: organización (RLS de `agreement` y `project`). `by-region`: **todas las organizaciones del país** (`organization` no lleva RLS) | `GET /network`: `organization.view` · cualquier membresía. **Actualizado (#407):** `by-region`: `regional.analytics.view` · gobierno regional con relación vigente y plataforma con contexto; el resto 403 | `byRegion`: k = 5 con complemento, orden por nombre | `byRegion` bajo k → `total: null`; sin vínculos el territorio se cuenta igual | Red propia: **conforme**. `byRegion`: **cerrado** en lectura literal de I-11 (pregunta 6.2 resuelta así por #407, interina) |
| 9 | `GET /admin/metrics` · `platform-admin.controller.ts:843` → `modules/admin/admin.service.ts:165` | Cuatro conteos brutos de plataforma | Plataforma | `platform.admin` | No aplica: una celda por conteo | 0 es conteo real | **Conforme**. No son M-01 a M-04 y la respuesta lo dice (`admin.service.ts:56`) |
| 10 | `GET /admin/organizations/audit` · `:850` → `admin.service.ts:195` | Miembros activos y necesidades por organización; `meta.total` | Plataforma, una fila por organización | `platform.admin` | k por celda (`:251-252`), **sin complemento**: hueco aceptado por el dueño el 07-10 (`:119-134`) | `null` bajo k, nunca 0 | **Conforme** |
| 11 | `GET /admin/memberships/audit` · `:857` → `admin.service.ts:266` | `meta.total` y una fila por membresía con su organización | Plataforma | `platform.admin` | No: contar las activas reconstruye la celda de la fila 10. Canal aceptado por el dueño (07-10) | 0 es conteo real | **Conforme** |
| 12 | `GET /admin/security` · `:233` → `db/platform-admin.repository.ts:586` | `abiertasAhora`: sesiones abiertas en toda la plataforma | Plataforma | `platform.admin` | No aplica | 0 es conteo real | **Conforme** |
| 13 | `GET /needs/ai/usage` · `controllers/needs.controller.ts:349` → `modules/ai/usage.service.ts:91` | Llamadas, tokens y latencia por agente | Organización (`ai_interaction_propia`, `0022:79`) | `audit.view` · cualquier membresía | No aplica | `tokens: null` cuando no se conoce | **Conforme**. No es M-13 |
| 14 | `GET /work-queue` · `controllers/bandeja.controller.ts:64` | `resumen.total`, `atrasados`, `porVencer` | Organización; **para la organización que revisa (`operador`) incluye los desafíos que otras le enviaron** (`:77`, alcance de admisibilidad) | `need.view` · cualquier membresía | No se aplica | 0 es conteo real | **Conforme** como dato operativo (bandeja ratificada el 07-10). No es agregado del territorio, pero cruza organizaciones: se anota |
| 15 | `GET /audit/:subjectType/:subjectId/times` · `controllers/audit.controller.ts:258` | Tiempo en cada estado de un objeto | Organización (un sujeto visible) | `audit.view` · cualquier membresía | No aplica | 400 para tipos sin transición, no un ciclo vacío | **Conforme** |

### 2.2 Totales de listado: cabecera `X-Total-Count` (13)

| # | Ruta · línea de la cabecera | Qué cuenta (leído del servicio) | ¿Cruza organizaciones? | Small-N | Veredicto |
|---|---|---|---|---|---|
| 16 | `GET /needs` · `needs.controller.ts:308` | `need` bajo `withTenantContext` (`need.service.ts:495`) | No | No aplica | **Conforme** |
| 17 | `GET /challenges` · `challenges.controller.ts:170` | `challenge` con alcance de admisibilidad (`challenge.service.ts:154-161`) | Sólo para la organización que revisa | No | **Conforme** como operativo; mismo apunte que la fila 14 |
| 18 | `GET /projects` · `projects.controller.ts:147` | `project` propio | No | No aplica | **Conforme** |
| 19 | `GET /agreements` · `agreements.controller.ts:154` | `agreement` propio | No | No aplica | **Conforme** |
| 20 | `GET /meetings` · `meetings.controller.ts:132` | `meeting` alcanzable | No | No aplica | **Conforme** |
| 21 | `GET /capabilities` · `capabilities.controller.ts:107` | Sólo con `onlyMine`; entre instituciones se calla siempre (`:85-101`) | No en lo que publica | Callado, más estricto que k | **Conforme** |
| 22 | `GET /organizations` · `organizations.controller.ts:336` | Directorio entero, o recorte territorial | Sí | Con filtro territorial, k y complemento (`modules/network/umbral-territorial.ts:87`); sin filtro publica el total | **Conforme** con la decisión del dueño de #281. El total sin filtro es el número de organizaciones de la plataforma, a cualquier membresía: entra en la **pregunta 6.2** |
| 23 | `GET /internships/opportunities` · `internships.controller.ts:110` | `internship_opportunity` sin filtro (`internship.service.ts:192-197`): propias más publicadas de otras (`0019:237`) | **Sí** | **No** | **Hay que cerrar**: D-2 pide callar los totales entre organizaciones salvo que pasen por `small-n.ts` |
| 24 | `GET /knowledge/assets` · `knowledge.controller.ts:109` | `knowledge_asset` propias más publicadas de otras (`0020:166`) | **Sí** | **No** | **Hay que cerrar** (D-2) |
| 25 | `GET /training/offers` · `training.controller.ts:261` | `training_offer` propias más vigentes de otras (`0021:242`) | **Sí** | **No** | **Hay que cerrar** (D-2) |
| 26 | `GET /training/gaps` · `training.controller.ts:120` | `training_gap` propias más compartidas de otras (`0021:222`; `training.service.ts:205-211`) | **Sí** | **No** | **Hay que cerrar** (D-2) |
| 27 | `GET /funding/calls` · `funding.controller.ts:374` | Convocatorias del catálogo común | No es de ninguna organización | No aplica | **Conforme** |
| 28 | `GET /admin/persons` · `admin-memberships.controller.ts:655` | Personas que casan con la búsqueda | Sí (plataforma) | No | **Conforme**: desde #342 sólo la administra la plataforma (`membership.manage`) |

### 2.3 Otras rutas con un número derivado (9)

| # | Ruta · fichero:línea | Qué cifra | Alcance | Permiso | Veredicto |
|---|---|---|---|---|---|
| 29 | `GET /challenges/:id/compatible-capabilities` · `matching.controller.ts:66` → `match.service.ts:206-214` | `score` por capacidad, ordenado de mayor a menor | Cruza organizaciones: capacidades compartidas de otras | `match.view` · cualquier membresía | **Fuera de I-11** (es proceso: #331, I-10). Se anota: es un orden por valor entre instituciones; la web no pinta el número |
| 30 | `GET /challenges/:id/candidates` · `matching.controller.ts:112` | `score` de cada candidata | Organización | `match.view` | Fuera de I-11; conforme |
| 31 | `GET /training/clusters` · `training.controller.ts:172` → `training.service.ts:519-530` | `members`: brechas por grupo | Organización | `training.view` | **Conforme** |
| 32 | `GET /funding/sources` · `funding.controller.ts:240` → `funding.service.ts:806-816` | `instrumentCount` por fuente | Catálogo común | `funding.view` | **Conforme** |
| 33 | `GET /exports/needs.csv` · `exports.controller.ts:65` | Filas del catálogo; `rowCount` a la bitácora | Organización (`export.service.ts:129`) | `need.export` · `gestor_institucional` y `gestor_regional` | **Conforme**. No exporta ningún agregado |
| 34 | `GET /exports/challenges.csv` · `exports.controller.ts:100` | Igual | Organización | `challenge.export` · los mismos | **Conforme** |
| 35 | `GET /audit/exports` · `audit.controller.ts:232` | `rowCount` de cada exportación | Organización | `audit.view` | **Conforme** |
| 36 | `GET /mi-organizacion/datos` · `portabilidad.controller.ts:41` | Copia completa; tablas y `rowCount` a la bitácora | Organización | `organization.export` · sólo `gestor_institucional` | **Conforme** |
| 37 | `GET /health` · `health.controller.ts:153` | Latencia de cada comprobación | Despliegue | Pública | Fuera de I-11. Es telemetría (M-09, M-10), no analítica de negocio |

**Ninguna exportación saca hoy un agregado ni una vista comparativa.** `listOrganizationsAdmin` no tiene otro llamador (lo fija `admin-tabla-operativa.test.ts`, según la cabecera de `admin.service.ts:115-117`; la prueba no se corrió aquí).

---

## 3. Inventario de la web

### 3.1 Pantallas de analítica y tablero

| # | Pantalla · fichero:línea | Qué cifra | De dónde sale | Quién llega | Veredicto I-11 |
|---|---|---|---|---|---|
| W1 | `/indicators` · `app/(protected)/indicators/page.tsx:125-135` | Tabla de M-03 a M-12 con «Casos considerados» | Fila 1 | Menú «Cifras de operación» a cualquiera con contexto (`components/SideNav.tsx:338-347`) | **Conforme**. El texto dice que son de la organización (`:85`) |
| W2 | `IndicadoresPorTerritorio` · `components/IndicadoresPorTerritorio.tsx:33-92` | Necesidades del mes por comuna; «—» bajo k | Fila 1 | La misma pantalla | **Conforme**. El umbral viene del servidor |
| W3 | `IndicatorCatalog` · `components/IndicatorCatalog.tsx:44-56`, `:96`, `:163-164` | Agregado por indicador; «N de M fórmulas firmadas»; formulario de medición (`:255`) | Filas 2, 4 y 6. Pide el agregado de **todas** las definiciones, también las dos de plataforma | La misma pantalla | Propias: conforme. Las de plataforma: **hay que cerrar** con la fila 3 |
| W4 | `/red` · `components/RedContexto.tsx:135-198`, `:235-239`, `:298-341` | Organizaciones vinculadas, vínculos, regiones con red, convenios y proyectos, **organización más conectada (con nombre)**, densidad | Fila 8. Cinco de las seis se calculan en el navegador | Menú «Red de vínculos» a cualquiera con contexto (`SideNav.tsx:236-243`) | Red propia: conforme. **«Organización más conectada» (`:320-330`) incumple D-1**, que dice que `/red` no la nombra: **hay que cerrar** |
| W5 | Coropleta · `components/CoropletaRegiones.tsx` (montada por `RedContexto.tsx`) | Organizaciones por región de todo el país; «menos de k» | Fila 8, `byRegion` de **`GET /network/by-region`** (ya no de `GET /network`) | **Actualizado (#407):** sólo gobierno regional con relación vigente y plataforma; a los demás el panel dice que el conteo es del gobierno regional, y un fallo del conteo se dice en su panel sin tumbar la red (`RedContexto.tsx`) | **Cerrado** en lectura literal (pregunta 6.2, interina) |
| W6 | Grafo · `components/GrafoVinculos.tsx:380-382` | «Red de N organizaciones y M vínculos» (texto accesible) | Fila 8 | La misma pantalla | **Conforme** |
| W7 | `/admin/dashboard` · `app/(protected)/admin/dashboard/page.tsx:240-265`, `:311-314`, `:450` | Cuatro tarjetas; miembros y necesidades por organización («No se muestra» bajo k); «Total de membresías mostradas» | Filas 9, 10 y 11 | Sólo plataforma: menú (`SideNav.tsx:365-407`) y guarda de la página (`:172`) | **Conforme** |
| W8 | `/admin` · `components/AiUsagePanel.tsx:53-75` | Llamadas, tokens y latencia de IA | Fila 13: es de la organización **del contexto**, no de la plataforma | Sólo plataforma | Conforme. Apunte: una pantalla de plataforma pinta una cifra de una sola organización; el rótulo se revisa en la pieza de web |
| W9 | `/admin/seguridad` · `app/(protected)/admin/seguridad/page.tsx:396` | Sesiones abiertas ahora | Fila 12 | Sólo plataforma | **Conforme** |
| W10 | «Mi trabajo» · `components/WorkQueue.tsx:126` | «N pendientes · N atrasados · N por vencer» | Fila 14 | Cualquiera con contexto | **Conforme** |

### 3.2 Recuentos de listado y contadores de cabecera

Todos pintan el total que manda el API, por `ListaCortada`, o el tamaño de la lista recibida.

| # | Pantalla o componente · línea | Cifra | Ruta | Veredicto |
|---|---|---|---|---|
| W11 | `/needs`, «Mi trabajo» · `components/NeedsList.tsx:237`, `:368` | Necesidades visibles; total | Fila 16 | Conforme |
| W12 | `/challenges` · `components/ChallengesList.tsx:170` | Se pinta sin total (`total={null}`) | Fila 17 | Conforme |
| W13 | `/projects` · `components/ProjectsList.tsx:163` | Total de proyectos | Fila 18 | Conforme |
| W14 | `/agreements` · `components/AgreementsList.tsx:279`, `:308` | Total; «N convenios requieren atención» | Fila 19 | Conforme |
| W15 | `/projects/[id]` · `components/ProjectMeetings.tsx:412` | Total de reuniones | Fila 20 | Conforme |
| W16 | `/capabilities` · `components/CapabilitiesSearch.tsx:209` | Total sólo de las propias | Fila 21 | Conforme |
| W17 | `/organizations` · `app/(protected)/organizations/page.tsx:211-213`, `:243` | «N organizaciones» | Fila 22 | Pregunta 6.2 |
| W18 | `/internships` · `components/InternshipsList.tsx:159` | Total entre organizaciones | Fila 23 | **Hay que cerrar** (D-2) |
| W19 | `/knowledge` · `components/KnowledgeRepository.tsx:195` | Total entre organizaciones | Fila 24 | **Hay que cerrar** (D-2) |
| W20 | `/training` · `components/TrainingOffers.tsx:203`, `components/TrainingGaps.tsx:274` | Totales entre organizaciones | Filas 25 y 26 | **Hay que cerrar** (D-2) |
| W21 | `/funding` · `app/(protected)/funding/page.tsx:301` | Total de convocatorias | Fila 27 | Conforme |
| W22 | `/memberships`, `/admin/memberships` · `memberships/page.tsx:675`, `components/memberships/AddMembershipModal.tsx:225`, `components/SubstituteMembership.tsx:184` | Total de personas encontradas | Fila 28 | Conforme |
| W23 | `/admin/organizations`, `/admin/users` · `admin/organizations/page.tsx:225`, `admin/users/page.tsx:276` | «N organizaciones», «N personas» | Listas de plataforma | Conforme (sólo plataforma) |
| W24 | `/needs/[id]` · `needs/[id]/page.tsx:753`, `:794` | «N movimientos» del historial | Bitácora propia | Conforme |
| W25 | `/challenges/[id]` · `components/ChallengeMatching.tsx:526` | Capacidades compatibles mostradas; el `score` no se pinta | Fila 29 | Fuera de I-11 |
| W26 | Barra superior · `components/BuscadorGlobal.tsx:246` | «N resultados» | `GET /search`, bajo RLS | Conforme |
| W27 | `/projects/[id]` · `components/FundingChecklist.tsx:102-106` | «N de M obligatorios» | Postulación propia | Conforme |

Las cabeceras de página (`PageHeader`) y la barra superior (`TopBar`) no llevan contadores: la búsqueda no encontró ninguno.

---

## 4. Lo que el inventario dice, en una tabla

| Veredicto | API (de 37 rutas con cifra) | Web (de 27 filas) |
|---|---|---|
| Conforme | 26 | 19 |
| Hay que cerrar | 6 (filas 3 y 4 en su parte de plataforma, 23, 24, 25, 26) | 5 (W3 en su parte de plataforma, W4 en una cifra, W18, W19, W20) |
| Hay que cerrar **y** abrir a GORE | 1 (fila 5) | — |
| Depende de una pregunta | 2 (filas 6 y 8; la 22 se cuenta como conforme y va en la misma pregunta) | 2 (W5, W17) |
| Fuera de I-11 | 2 (filas 29 y 37; la 30 se cuenta como conforme) | 1 (W25) |

**Lo que no existe, y es lo principal:** hoy **ninguna ruta entrega un agregado del territorio a nadie**, tampoco a GORE. La única ruta pensada para comparar organizaciones (fila 5) corre bajo la RLS del inquilino y sólo devuelve la medición propia. Lo que I-11 reserva a GORE hay que construirlo, no sólo protegerlo.

### 4.1 Brechas, por gravedad

1. **La vista agregada del territorio no existe.** `compararEntreOrganizaciones` (`modules/indicators/indicator.service.ts:511-526`) lee bajo `withTenantContext`; la política `indicator_measurement_propia` (`db/migrations/0015_indicadores.sql:195-197`) sólo deja las filas propias. En la base local hay 0 mediciones y 0 organizaciones `estado`. No es calculable desde lo que hay sin un camino de lectura nuevo: es hallazgo de D1.
2. **`indicator.view` e `indicator.record` no miran rol ni tipo.** Están en la lista de políticas (`guards/policy.guard.ts:122-123`) y `canActivate` no tiene bloque para ninguna de las dos: los cuatro `GET` y el `POST` de `indicators-m10.controller.ts` (`:57`, `:97`, `:116`, `:134`, `:86`) responden a cualquier membresía. La ruta de comparación (`:134`) queda abierta a quien I-11 no se la da, y las mediciones de plataforma se leen desde cualquier contexto (`0015:204-206`).
3. **`byRegion` da a cualquier membresía un conteo de todo el país.** `network.controller.ts:20` (`organization.view`) y `network.service.ts:139-164`, `:301`, `:355`. Cumple k = 5 con complemento, y el dueño lo decidió vista territorial (#245). I-11, posterior, reserva la vista territorial a GORE. Las dos decisiones chocan: pregunta 6.2.
4. **D-1 y D-2 están decididas y sin aplicar.** `/red` nombra a la organización más conectada (`components/RedContexto.tsx:320-330`); cuatro listados publican su total entre organizaciones sin pasar por `small-n.ts` (`internships.controller.ts:110`, `knowledge.controller.ts:109`, `training.controller.ts:120` y `:261`).
5. **El n del umbral en la comparación lo declara quien registra.** `sample_size` llega en el cuerpo del `POST` (`indicator.service.ts:324`) y es lo único que el filtro mira (`:529`). Un valor mal declarado decide si la celda se publica. Además no hay supresión complementaria: `hiddenBySmallN` con una sola oculta y un total conocido la revela.
6. **El alcance «región» se apoya en una columna vacía.** Las reglas de 0081 y 0083 comparan `organization.region` como texto; en la base local está nula en 5 de 5 organizaciones, que sí tienen comuna. Con región nula la regla casa con cualquiera. Para un agregado territorial el texto no sirve como grano (ADR-061, B-02): hay que ir por `comuna_cut → region_codigo`. Y 12 de 18 necesidades locales no tienen comuna: caerían en «sin ubicar».

---

## 5. Plan de partición

Peso según la regla del backlog de `CLAUDE.md`. La pieza C lleva migración; el número se le pide al integrador (`.claude/orquestacion.json` da `0093` como siguiente libre). Ninguna pieza toca producción.

| Pieza | Qué hace | Ficheros | Migración | Peso · esfuerzo | Depende de | Prueba por los dos lados |
|---|---|---|---|---|---|---|
| **A · Cerrar el permiso** | Política nueva para la analítica territorial (nombre PROPUESTO: `indicator.territory.view`), con rol y tipo atados como en #333. La ruta de comparación pasa a ella. `indicator.view` queda para lo propio. Las filas de plataforma dejan de salir en serie y agregado a quien no tiene la política nueva. `indicator.record` según la pregunta 6.4 | `apps/api/src/guards/policy.guard.ts`; `controllers/indicators-m10.controller.ts`; `modules/indicators/indicator.service.ts`; `packages/contracts` (política y OpenAPI); pruebas del guard y HTTP | No | **M**, subido un nivel por tocar el guard (muy alto). `backend` + `qa` | Pregunta 6.1 | HTTP: empresa, universidad y operador reciben 403 en la comparación y 200 en snapshot, definiciones, serie y agregado propios (I-1 no se rompe). Una `estado` con `gestor_regional` y la plataforma pasan. Mutación: quitar el bloque de rol tumba la suite |
| **B · Aplicar D-1 y D-2** | Los cuatro totales entre organizaciones se callan o pasan por `small-n.ts`. `/red` deja de nombrar a la más conectada | `controllers/internships.controller.ts`, `knowledge.controller.ts`, `training.controller.ts` y sus servicios; `apps/web/src/components/RedContexto.tsx` y su prueba; `ListaCortada` si hace falta el caso sin total | No | **M** (alto). `backend` + `frontend` + `qa` en navegador | Nada | Con una fila ajena publicada, la cabecera no viaja; con sólo filas propias, sí. En `/red`, ningún nombre de organización en las lecturas, con y sin recorte |
| **C · Agregado del territorio para GORE** | Ruta nueva que entrega celdas, no filas: M-03, M-04 y M-05 de la región, con k = 5 y complemento desde `common/small-n.ts`, y `valor: null` sin dato. Camino de lectura que cruce organizaciones sin abrir las filas: función que sólo devuelve agregados, condicionada al tipo del inquilino y a un alcance declarado, como en 0081 | Migración nueva; `db/tests/` (suite SQL propia); `modules/analytics/` (servicio nuevo); controlador y contrato; pruebas HTTP | **Sí** | **L** (muy alto, con RLS: sube a máximo). Plan propio antes. `backend` + `bi` + `qa` en modo CONTRA | A; preguntas 6.1, 6.3 y 6.5; el predicado de «quién es GORE» que fije #327 | SQL: la `estado` de la región ve celdas; otra región, otro tipo y sin alcance declarado, cero filas. Bajo k, `null`; con una sola celda bajo k, se oculta además la menor (ataque por diferencia). HTTP: lo mismo, y 403 al resto |
| **D · Menú y pantallas** | La entrada territorial sólo aparece a GORE y plataforma. Pantalla del agregado con sus estados (cargando, sin dato, bajo umbral, 403). `/indicators` no cambia para nadie. La coropleta, según la pregunta 6.2. Rótulo de W8 | `apps/web/src/services/roles.ts`; `components/SideNav.tsx`; página nueva; `components/RedContexto.tsx`, `CoropletaRegiones.tsx`; servicios y pruebas | No | **M** (alto). `frontend` + `ui-ux` + `qa` en navegador a 1440 y 390, con `axe` | A y C; B antes, porque comparte `RedContexto.tsx` | Por rol en navegador: empresa y universidad no ven la entrada y la URL directa enseña el 403 con qué hacer; GORE la ve. Recorrido por teclado |
| **E · Skill e inventario** | `m10-inventario.json` al día con las rutas y cifras nuevas; V-05 cubre la ruta territorial; V-07 sin huecos nuevos | `.claude/skills/verificar-datos/` (inventario, comprobaciones, pruebas). No se tocan los umbrales de `criterios.yml` | No | **S** (medio). `bi` + `qa` | C y D | La de la propia skill: verde sobre la semilla y rojo con el defecto sembrado; V-11 muta cada control |

**Orden:** A y B en paralelo (no comparten ficheros) → C → D → E.
**No se pisan:** A toca el guard y lo de indicadores; B, otros tres controladores y un componente de `/red`. D espera a B por `RedContexto.tsx`. C y #327 tocan la RLS de `need`: van una detrás de otra, nunca a la vez.

**Sobre el cuarto criterio de la issue («la skill en verde»).** No se puede cumplir tal como está escrito dentro de #332: `SKILL.md` declara V-02, V-04, V-06, V-08 y V-10 como NO MEDIDO por construcción (dependen de D1-1, D1-3 y D2, y `docs/datos/METRICAS.yml` no existe), y «NO MEDIDO nunca cuenta como verde». Es la pregunta 6.6.

---

## 6. Preguntas que no se derivan de I-11

Cada una con la opción interina más protectora y reversible. Decide el dueño, o el concilio como interina.

| # | Pregunta | Por qué no se deriva | Interina que recomienda BI | Para deshacerla |
|---|---|---|---|---|
| 6.1 | **¿Cómo se distingue a GORE de CORFO y SERCOTEC?** | I-2 dice que se distinguen «por relación» de observación. Esa relación no tiene tabla ni columna: la búsqueda de «observador/observación» en `db/migrations`, `apps/api/src` y `packages/contracts` sólo da un estado de proyecto (`0012_proyectos.sql:77`) y un comentario que lo deja pendiente (`0084:28`). Las tres son `estado` con `gestor_regional` | Mientras la relación no exista, **ninguna** organización `estado` recibe la vista territorial salvo la que #327 marque como observadora, con el mismo predicado. No se inventa la columna aquí: brecha de D1, a numerar | Una condición en el guard |
| 6.2 | **¿`byRegion` y el total del directorio son «vista agregada del territorio»?** | El dueño decidió el 28-09 que `byRegion` es vista territorial con k = 5 (#245) y el 06-10 mantuvo el directorio abierto (#281). I-11 es posterior y reserva la vista territorial a GORE. Ninguna dice cuál manda | `byRegion` con números sólo para GORE y plataforma; el resto conserva su red y el mapa sin conteos. El directorio y su total, sin cambio, porque #281 es decisión del dueño y no interina | Una condición en el servicio de la red |
| 6.3 | **¿Qué es n para el umbral en el agregado territorial: casos u organizaciones?** | P-16 dice «celda con n < k». En una región con una sola empresa y 12 necesidades, n = 12 publica la cifra de esa empresa | Las dos: la celda se publica sólo con k o más organizaciones que aportan **y** k o más casos. El valor de k no cambia | Quitar una de las dos condiciones |
| 6.4 | **¿GORE registra mediciones?** | I-12 nombra necesidades, capacidades y procesos; su columna «qué destraba» incluye las celdas 34 y 36 de `data/roles.md` §8 (analítica), pero el texto no | GORE no registra: 403 en `indicator.record` para `estado`. Empresa, universidad y operador siguen registrando las suyas | Una línea en el guard |
| 6.5 | **¿Qué métricas lleva la vista territorial, y con qué grano?** | Las fórmulas son PROPUESTA sin firma (P-03). Las medianas (M-06, M-12) no se agregan desde medianas. `organization.region` está vacía en local; 12 de 18 necesidades no tienen comuna | Sólo conteos y la cohorte: M-03, M-04, M-05, por región obtenida de la comuna del catálogo; lo que no tiene comuna va a «sin ubicar», bajo la misma regla de k. Rotulado PROPUESTA y nunca «resultado atribuible» (BI-07). M-06, M-07, M-08 y M-12 quedan fuera hasta la firma | Añadir métricas a la función |
| 6.6 | **¿Qué significa «skill en verde» para cerrar #332?** | La skill no puede salir verde entera hoy, por construcción | Cerrar con V-05, V-07, V-09 y V-11 en verde y los NO MEDIDO nombrados uno a uno con lo que los desbloquea | Reescribir el criterio |
| 6.7 | **¿La plataforma ve el agregado territorial sin contexto?** | I-11 la incluye; las rutas de dominio exigen contexto y la plataforma puede no tenerlo | Sí, por el camino de plataforma que ya usan `/admin/*`, con el mismo k | Quitar la ruta de plataforma |
| 6.8 | **¿El `sample_size` del umbral puede declararlo quien registra?** | No lo cubre ninguna decisión | En la vista territorial n se calcula en la base, nunca se declara. La comparación de mediciones declaradas no se abre a GORE hasta que se decida | No abrirla es el estado actual |

---

## 7. Lo que no se pudo medir

- **Qué ve una organización `estado` de verdad.** No hay ninguna en la base local; los veredictos sobre GORE salen del código.
- **Producción:** cuántas organizaciones hay por tipo y región, y cuántas celdas alcanzarían k = 5. Con el orden de magnitud que el propio código documenta para el 21-09 (tres organizaciones ubicadas), la vista territorial saldría hoy **toda suprimida**. No se volvió a medir.
- **Ninguna petición HTTP.** No se llamó al API con sesiones por rol: el inventario es lectura de código y de políticas. La columna «quién la ve hoy» no está acreditada por los dos lados; eso es de las piezas A a D.
- **Ninguna suite ni la skill `verificar-datos`** (hay otros agentes en la máquina). Las pruebas que se citan como respaldo no se corrieron.
- **Las 174 rutas, 11 páginas y 37 componentes «sin cifra»** se clasificaron por búsqueda, no por lectura completa. Una cifra calculada sin ninguno de los patrones buscados no aparecería.
- **`packages/ui`** (25 componentes) no se revisó.
- **Qué define la migración 0092 de #327** (reservada, no está en este árbol): de ella depende el predicado de la pregunta 6.1.
- **`definicion/` (ANX-01)**: no se releyeron VT-M10-RF-001 a 008 ni VT-PRIV-AGG-001 en el xlsx; se citan por los comentarios del código.

---

## 8. Entrada de ledger propuesta

La escribe el integrador, no este agente.

> #332, primer criterio: inventario de la superficie analítica sobre `757633c`. 211 rutas revisadas, 37 con cifra; 34 páginas, 23 con cifra; 62 componentes, 25 con cifra. Hoy ninguna ruta entrega un agregado del territorio, tampoco a GORE. `indicator.view` e `indicator.record` sin rol ni tipo. D-1 y D-2 decididas y sin aplicar. Partición en cinco piezas (A y B en paralelo, C con migración). Ocho preguntas con interina recomendada. Sin HTTP, sin suites, sin producción. Dueños: P-03 (fórmulas), P-16 (umbral).
