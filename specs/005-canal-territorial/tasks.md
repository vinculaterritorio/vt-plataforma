---
description: "Task list for the canal territorial de ingesta feature"
---

# Tasks: Canal territorial de ingesta

**Input**: Design documents from `/specs/005-canal-territorial/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: incluidas (pruebas HTTP del API y pruebas SQL), como pide la especificación (SC-002…SC-005 son criterios medibles verificables sólo ejecutando).

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

**Reglas transversales** (de la constitución y el plan): `pnpm preflight` LISTO antes de cualquier suite y una sola suite pesada a la vez. Ninguna migración se numera hasta que su constructor verifique la siguiente libre contra `origin/main`. Nada se despliega ni migra en producción. Cero datos sintéticos: los seeds son de desarrollo sobre catálogos reales (CUT).

**Enmienda 1.1 (2026-10-20):** localización, segmentación y contacto disociado están en `spec.md` (FR-014…FR-021) y en `data-model.md`. No abren una tarea paralela ni un número nuevo. Cuando se construya T003, las columnas y las tablas `canal_contacto` y `need_tag` van en ese mismo corte. El formulario de T011 y la carga de T020 leen el contrato ya enmendado. El mapa de calor no se construye en T001–T030.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependencies)
- **[Story]**: US1…US4 map to spec.md user stories
- Every task carries its file path

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: scaffolding de la feature sobre el repo existente; sin esto nada de lo demás corre en local.

- [x] T001 [P] Crear en `db/seed-dev.sql` la organización territorial de desarrollo sobre una comuna real del catálogo CUT (16101) con su membresía `gestor_regional`, siguiendo el patrón de organizaciones ya sembradas, para que US1–US4 sean validables en local.

**Checkpoint**: el entorno de desarrollo puede representar a los tres roles del piloto (gestor, validador UNACH, observador `estado`).

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: base de datos, contratos y permisos. ⚠️ Ninguna historia de usuario arranca hasta que esta fase cierre.

- [x] T002 Extender la regla rol↔tipo a `territorial` en un solo corte: migración nueva sin numerar en `db/migrations/` (CHECK `organization_kind_check` con el quinto valor; `CREATE OR REPLACE` de `vt_rol_que_corresponde_al_tipo` con `territorial → gestor_regional`; postcondición que comprueba las cinco filas) y su espejo en `packages/contracts/src/tipo-de-organizacion.ts` (`TIPOS_DE_ORGANIZACION`, `ROL_POR_TIPO_DE_ORGANIZACION`, `TIPO_DE_ORGANIZACION_EN_FRASE`). FR-006. Ambas partes entran juntas: la prueba E1 de `apps/api/src/rol-y-tipo-de-organizacion-http.test.ts` compara tipo por tipo y se pone en rojo si espejo y base divergen.
- [x] T003 Migración sin numerar en `db/migrations/` con las cinco columnas nuevas de `need` (`origin` con CHECK `('plataforma','canal_formulario','canal_archivo')` DEFAULT `'plataforma'`; `desired_visibility` anulable con CHECK contra `('private','ecosystem','public')`; `sector_code` REFERENCES `need_sector`; `contact_email` anulable; `estimated_beneficiaries` entero anulable `>= 0`), grants columnares a `vt_app_runtime` siguiendo el patrón de la 0106 y RLS de `need` re-forzada al cerrar (patrón 0104/0105). FR-001, FR-003, FR-004. Incluye la prueba SQL en `db/tests/` de que las filas existentes quedan con `origin = 'plataforma'`.
- [x] T004 Migración sin numerar en `db/migrations/` que sustituye el disparador `need_la_registra_una_empresa` (0085) por uno que admite el alta cuando el dueño es `empresa` o `territorial` (mismo espíritu ADR-042: mira a la organización, no a la membresía; mensaje actualizado; postcondición; `DROP TRIGGER IF EXISTS` del viejo) y su prueba SQL en `db/tests/`: INSERT en organización territorial OK, en universidad rechazado. FR-006.
- [x] T005 [P] Catálogo `need_sector` en la migración de T003 o en una propia sin numerar: tabla con `code`/`name`, RLS de catálogo (lectura a cualquier sesión, escritura sólo plataforma, patrón 0057) y seed con los seis sectores de la propuesta §5.1 (salud, educación, vivienda, medioambiente, personas mayores, juventud). FR-001.
- [x] T006 Tabla `canal_validador` (organization_id PK, desde, vigente) con RLS (lectura con sesión; escritura sólo plataforma) y seed del piloto con la Universidad Adventista de Chile, en la misma migración sin numerar. FR-007. El mandato es dato, no código.
- [x] T007 Extender el `PolicyGuard` en `apps/api/src/common/` (junto a la política existente de `need.create`): `need.create` acepta organización `empresa` o `territorial`; permiso nuevo `need.validate` que exige membresía en la organización con mandato vigente en `canal_validador`. FR-006, FR-007.

**Checkpoint**: foundation ready — una sesión territorial puede existir con su rol, y la base admite el alta del canal. Recién aquí arrancan las historias.

---

## Phase 3: User Story 1 - El gestor deja una necesidad en borrador (Priority: P1) 🎯 MVP

**Goal**: el formulario con sesión crea el borrador del canal; el texto se preserva; el deseo no gobierna; la sesión manda en la atribución. FR-001, FR-002, FR-003, FR-006.

**Independent Test**: con la organización territorial de T001, `POST /needs` con comuna/sector/texto/correo crea un borrador dueño de esa organización, `origin = 'canal_formulario'`, `visibility = 'private'`, texto verbatim; otra organización lo pide y recibe 404 indistinguible (escenario 1 de US1).

- [x] T008 [P] [US1] Extender el input y `crearNecesidad` en `apps/api/src/modules/needs/need.service.ts` (+ tipos en `packages/contracts/src/api-types.ts`): aceptar `sectorCode`, `contactEmail`, `estimatedBeneficiaries`, `desiredVisibility`; derivar `origin` de `ctx.organizationKind` (`canal_formulario` sólo para `territorial`); validar CUT contra `comuna`, sector contra `need_sector`, correo con formato; 400 diciendo qué falta; preservar `description` verbatim en `original_text`. FR-001, FR-002, FR-003.
- [x] T009 [US1] Idempotencia del alta por cabecera `Idempotency-Key` en `apps/api/src/controllers/needs.controller.ts`: con la misma clave, el segundo POST devuelve el borrador ya creado (201 idéntico) sin crear otro; sin cabecera, cada POST crea. Caso de borde «un solo borrador, no una ráfaga».
- [x] T010 [P] [US1] Pruebas HTTP en `apps/api/src/canal-formulario-territorial-http.test.ts`: 201 con atribución y origen correctos; 400 por comuna/sector/correo ausentes o fuera de catálogo; 403 para organización no autorizada; 404 indistinguible para ajena; `desired_visibility` guardado y `visibility` sigue `private`; idempotencia (T009); texto verbatim (SC-002).
- [x] T011 [P] [US1] Página del formulario en `apps/web/src/app/(protected)/canal-territorial/nueva/page.tsx` con su servicio en `apps/web/src/services/canal-territorial.ts`, reutilizando el selector Región→Comuna de `apps/web/src/components/NeedForm.tsx`; si la sesión no es territorial, la vista no se ofrece (sin fuga de existencia).
- [x] T012 [US1] Recorrido en navegador (Chrome instalado, sin `--enable-automation`) con el gestor: alta en menos de tres minutos con los datos a mano (SC-001), borrador visible en «sus» necesidades con el texto tal cual, y evidencia antes/después publicada.

**Checkpoint**: US1 funciona sola y es medible (SC-001, SC-002).

---

## Phase 4: User Story 2 - Quien valida admite y fija la visibilidad (Priority: P1)

**Goal**: la cola de validación y el acto de validar; público sólo si UNACH-VCM lo fija; el gestor jamás convierte ni amplía. FR-003, FR-005, FR-007, FR-010.

**Independent Test**: con un borrador de US1, la sesión UNACH lo ve en su cola y lo admite (defecto `ecosystem`); una sesión sin mandato recibe 404 en cola y en el acto; el gestor es negado al convertir y a ampliar visibilidad (escenarios 1–3 de US2).

- [x] T013 [US2] `GET /canal-territorial/borradores` en el controlador nuevo `apps/api/src/controllers/canal-territorial.controller.ts` (cola por mandato, ficha mínima con el deseo como nota, `contactEmail` sólo en ficha individual), sirviendo la consulta en `apps/api/src/modules/needs/`. FR-007, FR-010.
- [x] T014 [US2] `POST /needs/:id/validacion` en el mismo controlador/servicio: `admitir` (`draft → structured`, `visibility` defecto `ecosystem`, `public` sólo explícito, FR-003/Q2=A), `pedir_antecedentes` (constancia en `audit_event` sin PII, sigue `draft`), `archivar` (`draft → archived`); 404 indistinguible para sin mandato o necesidad no del canal; 409 si ya fue decidida. FR-007, FR-010.
- [x] T015 [US2] Extender la política de conversión (junto a T007) para que la organización con mandato convierta necesidades del canal en `structured` por el camino existente (`convertirEnDesafio`); al gestor territorial se lo niega siempre (FR-005).
- [x] T016 [P] [US2] Pruebas HTTP en `apps/api/src/validacion-del-canal-http.test.ts`: cola visible sólo con mandato; los tres actos y sus efectos; defecto `ecosystem`; `public` sólo explícito; 404 indistinguible; 409 en doble decisión; FR-005 negado al gestor (SC-003).
- [x] T017 [US2] Página de validación en `apps/web/src/app/(protected)/canal-territorial/validacion/page.tsx` (cola, ficha con deseo como nota, los tres actos con el selector de visibilidad en la admisión).

**Checkpoint**: US1+US2 cierran el circuito nace→se valida→sigue el camino existente.

---

## Phase 5: User Story 3 - El diagnóstico en planilla entra como borradores (Priority: P2)

**Goal**: la carga por archivo con informe que cuadra y deduplicación sin umbral, a decisión humana. FR-008, FR-009, Q3=A, SC-004.

**Independent Test**: el CSV de tres filas de `contracts/carga.md` produce, aplicado, 1 creada + 1 rechazada con motivo + 1 candidata; en ensayo no escribe nada y el informe cuadra igual (escenarios 1–3 de US3).

- [x] T018 [US3] Parser del CSV en `apps/api/src/modules/organizaciones/ingesta.ts` extraído a función reutilizable o replicado con el mismo comportamiento en el módulo del canal: separador `;`, BOM UTF-8, comillas, `\r\n`, tope de filas, encabezado normalizado. FR-008, FR-009.
- [x] T019 [US3] Tablas `canal_carga` y `canal_carga_fila` (data-model.md) con RLS (dueño: inquilino de la organización validadora) en migración sin numerar. Soporta el informe que SC-004 exige.
- [x] T020 [US3] `POST /canal-territorial/imports` (ensayo por defecto, `?aplicar=1` escribe) en `canal-territorial.controller.ts` + servicio: validación fila a fila (columnas, comuna en catálogo, sector, correo, texto), resolución de la organización dueña por `(kind='territorial', comuna_cut)`, deduplicación misma comuna + mismo sector contra borrador existente → `candidata` sin crear el segundo borrador (Q3=A), informe `creadas + rechazadas + candidatas = filas`. FR-008, FR-009.
- [x] T021 [US3] `GET /canal-territorial/imports/:id` con el reporte fila a fila (`resultado`, `motivo`, `need_id`/`candidata_de`, `resolucion`). 404 indistinguible para quien no tiene mandato.
- [x] T022 [P] [US3] Pruebas HTTP en `apps/api/src/carga-del-canal-http.test.ts`: el caso de las tres filas en ensayo y aplicado; informe que cuadra (SC-004); rechazo con motivo sin abortar el resto (FR-009); fila sin organización territorial para su comuna rechazada con motivo; tope de filas informado, no cortado en silencio.
- [x] T023 [P] [US3] Página de carga en `apps/web/src/app/(protected)/canal-territorial/carga/page.tsx` (subida, modo ensayo/aplicar, informe fila a fila).

**Checkpoint**: US3 funciona sola sobre la base de US1 (necesita borradores existentes para chocar candidatas).

---

## Phase 6: Candidatas a fusionar (US3) y observación (US4)

**Goal**: la decisión humana de la candidata queda resuelta; la Seremi siguió intacta. FR-008, FR-011, FR-012, SC-005.

**Independent Test**: la candidata de US3 se resuelve (`fusionar` la vincula, `descartar` la cierra, 409 si otra persona ya decidió); la sesión `estado` no ve el contacto ni el texto cerrado, no filtra por comuna y es negada al formulario, la carga y la validación.

- [x] T024 [US3] `GET /canal-territorial/candidatas` y `POST /canal-territorial/candidatas/:id` ({`resolucion`: `fusionar`|`descartar`}) en `canal-territorial.controller.ts` + servicio: `fusionar` vincula sin copiar ni borrar; 404 indistinguible; 409 en doble resolución. FR-008.
- [x] T025 [P] [US3] Pruebas HTTP en `apps/api/src/candidatas-del-canal-http.test.ts`: listar con contexto, resolver ambas, 409, 404 para sin mandato.
- [x] T026 [US3] Página de candidatas en `apps/web/src/app/(protected)/canal-territorial/candidatas/page.tsx` (fila cruda junto al borrador existente, decisión humana explícita).
- [x] T027 [US4] Pruebas HTTP de regresión de la observación en `apps/api/src/observacion-del-canal-http.test.ts`: el `estado` sigue sin filtro por comuna (error vigente de `condicionesDeListado`) y con ficha mínima; un borrador del canal en `draft` es invisible para él hasta la admisión con `ecosystem`/`public`; el `contact_email` no aparece en su ficha; `estimated_beneficiaries` ausente nunca se muestra como 0 (FR-011, FR-012, SC-005). Ningún endpoint del canal acepta la sesión `estado`.

**Checkpoint**: las cuatro historias verifican de forma independiente y juntas.

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: cierre transversal de la feature.

- [x] T028 [P] Validar `quickstart.md` historia por historia contra el entorno local y dejar la evidencia de cada escenario (US1–US4) con los comandos y resultados.
- [x] T029 [P] Revisar que `specs/001-vs01/contracts/openapi.yaml` congelado no se haya tocado y documentar en el PR las rutas nuevas del canal (no se añaden al YAML congelado; la web consume tipos de `@vt/contracts`).
- [x] T030 Correr la puerta completa (`pnpm gate`) sobre el HEAD de la rama y dejar el resultado; atar los issues a la evidencia. Puerta en `80e813c6`: «Todo pasa». SQL 57/57. API 3233 passed, 16 skipped (217 ficheros). Web 2578 (159). UI 524 (26). Landing 14 (3).

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: sin dependencias; único task [P] entre sí.
- **Foundational (Phase 2)**: bloquea a todas las historias. T002/T003/T004/T006 son migraciones que comparten el mismo árbol: se construyen en secuencia sobre la misma migración sin numerar o en migraciones sucesivas, cada una con su postcondición. T005 puede ir en paralelo si vive en su propia migración. T007 depende de T006 (la tabla del mandato).
- **User Stories**: US1 (Phase 3) primero — es el MVP y desbloquea datos para US2 y US3. US2 (Phase 4) y US3 (Phase 5) pueden progresar en paralelo si hay capacidad, pero comparten el controlador del canal, así que conviene secuencial. US4 (Phase 6) es mayormente verificación.
- **Polish (Phase 7)**: al final.

### Within Each User Story

- Pruebas junto a la implementación que las cubre (mismo phase, marcadas [P] cuando tocan ficheros distintos).
- Servidor antes que pantalla; la pantalla se niega a ofrecer lo que el servidor ya niega.

### Parallel Opportunities

- T001 ∥ (T002–T007) — seed de desarrollo no toca migraciones de la regla.
- T005 ∥ T006 ∥ T007 (con la salvedad de que T007 consulta la tabla de T006: mismo constructor o secuencia corta).
- T008 ∥ T011 (service vs página) · T010 ∥ T011 · T016 ∥ T017 · T022 ∥ T023 ∥ T025 ∥ T026 · T028 ∥ T029.
- Con un solo constructor (WIP=1 y regla del dueño), el orden lineal T001→T030 es el camino; el paralelismo es entre agentes distintos si el dueño los habilita.

---

## Implementation Strategy

### MVP First (User Story 1)

1. Fases 1–2 (Setup + Foundational) → base de datos y permisos listos.
2. Phase 3 (US1) → formulario del canal que crea borradores atribuidos, con idempotencia.
3. **STOP and VALIDATE**: quickstart US1 independiente; evidencia SC-001/SC-002.
4. Recién entonces US2 (validación), US3 (archivo) y US4 (observación).

### Incremental Delivery

Cada historia entrega valor solo: US1 abre la puerta del canal; US2 la gobierna; US3 trae el diagnóstico de las 21 comunas sin re-escritura; US4 certifica que la observación quedó intacta.

---

## Notes

- Formato estricto: `- [ ] T### [P?] [US#] Descripción con ruta`. Todo task atado a FR o historia.
- Fuera de alcance (prohibido por la spec y la instrucción de esta corrida): ranking de comunas, aplicación móvil, segunda plataforma, analítica nueva, nivel de visibilidad «comuna», alta de organizaciones desde el navegador, formulario anónimo.
- Los números de migración se asignan al construir, nunca en este documento (regla del dueño: verificar `origin/main` antes de numerar).
