---
description: "Task list for the diagnóstico pyme feature (cuestionario de empresa)"
---

# Tasks: Diagnóstico pyme — cuestionario de empresa anterior al párrafo

**Input**: Design documents from `/specs/006-diagnostico-pyme/`

**Prerequisites**: plan.md, spec.md (aclaraciones Q1–Q5 cerradas por defecto el 23-10) · `gobernanza/propuestas/ESPECIFICACION_DIAGNOSTICO_PYME_2026-10-23.md`

**Tests**: incluidas (pruebas de página de la web), como piden los criterios SC-001…SC-004, recorribles por una persona.

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

**Reglas transversales** (de la constitución y el plan): `pnpm preflight` LISTO antes de cualquier suite y una sola suite pesada a la vez. Nada se despliega ni migra en producción. No hay migraciones en esta feature: cero tabla nueva, cero columna. Las pruebas usan servicios simulados (patrón de `apps/web/vitest.config.ts`), no seeds: cero dato sintético. El modelo no recibe nombre ni tipo de organización en ninguna tarea (VT-AI-PRIV-001). `definicion/` no se toca.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependencies)
- **[Story]**: US1…US3 map to spec.md user stories
- Every task carries its file path

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: el texto de las preguntas vive en código (Q1); una sola fuente para componente y pruebas.

- [x] T001 [P] Crear `apps/web/src/components/diagnostico-pyme/preguntas.ts` con las ocho preguntas en código como puesto inicial (qué produce · dónde está el problema · a quién vende y a quién no llega · desde cuándo · qué ya intentó · qué puede poner ella · qué resultado busca —el «resultado que busca» va marcado como semilla del objetivo—), exportando el tipo de la pregunta y la lista. FR-001, Q1. Sin i18n: textos en español del producto, como el resto de `NeedForm`.

**Checkpoint**: las preguntas importables desde `NeedForm` y desde sus pruebas.

---

## Phase 2: User Story 1 - La empresa escribe guiada su problema (Priority: P1) 🎯 MVP

**Goal**: el bloque se ofrece sólo a `kind='empresa'` y sólo mientras la descripción esté vacía (Q3); las respuestas se guardan como texto visible de la persona sin asistencia; la comuna del problema es opcional y del catálogo (Q2). FR-001, FR-002, FR-005, FR-006.

**Independent Test**: una sesión de empresa sin descripción ve el bloque, contesta y guarda; el borrador se lee en sus palabras y no publica (escenarios 1–3 de US1).

- [x] T002 [US1] En `apps/web/src/components/NeedForm.tsx`, renderizar el bloque de preguntas antes del párrafo de descripción (bloque único, todas a la vez, Q4), condicionado a: organización del contexto `kind='empresa'` y descripción vacía (Q3). El tipo de la organización se lee de la sesión (`workingOrganization(session).organizationKind`), nunca de un prop del cliente. FR-001.
- [x] T003 [US1] En `NeedForm.tsx`, componer la descripción desde las respuestas al guardar: cada respuesta es frase visible de la persona; el guardado sigue el endpoint existente (crear/actualizar borrador) y funciona sin pedir asistencia; el «resultado que busca» queda además en estado del componente como semilla del objetivo. La escala, si se declara, queda dentro del párrafo: no columna, no verificación, no comparación. FR-002, FR-004, FR-006.
- [x] T004 [US1] Comuna del problema: el selector territorial existente queda **opcional** (Q2) y su código va a `communeCut` como hoy (`NeedForm.tsx:167-182`); el cuestionario no pide domicilio ni cobertura (FR-007, I-32).
- [x] T005 [P] [US1] Pruebas de página en `apps/web/src/app/(protected)/needs/new/page.test.tsx` (o el test existente de la pantalla de alta): el bloque aparece sólo con descripción vacía y `kind='empresa'`; no aparece para otra organización ni para quien lee una necesidad ajena; si la descripción queda vacía tras editar, el bloque vuelve (Q3). FR-001, FR-008.
- [x] T006 [P] [US1] Prueba de los dos textos distintos (SC-001, SC-002): dos recorridos con respuestas de un predio y de una empresa grande producen dos descripciones distintas, y en el borrador guardado se lee, en palabras de ella, qué produce y a quién no llega. Servicios simulados, sin datos sintéticos persistidos.
- [x] T007 [US1] `axe` sin violaciones sobre el bloque de preguntas (patrón `jest-axe` ya usado en la web), incluida la etiqueta de cada campo.

**Checkpoint**: US1 cerrada — la pyme escribe guiada y guarda un borrador reconocible, sin tocar API ni base.

---

## Phase 3: User Story 2 - El asistente propone sobre ese texto (Priority: P2)

**Goal**: sin cambios de código en el asistente; se ata con una prueba de regreso el borrador-nacido-del-cuestionario al flujo HITL existente. FR-003, FR-010.

**Independent Test**: pedir asistencia sobre el borrador de T003 produce propuestas de las cuatro clases; aplicar/edita/descartar deja constancia y el original intacto.

- [x] T008 [US2] Prueba en `apps/web/src/app/(protected)/needs/[id]/page.test.tsx` (o el test del asistente): sobre una necesidad creada desde el cuestionario, pedir asistencia devuelve sugerencias de las cuatro clases (`gemini.adapter.ts:50-55`); aplicar cambia el campo elegido y conserva el original; descartar no toca nada. Verificar en el doble del puerto que la entrada del modelo sigue siendo contexto mínimo: título, descripción, territorio y adjuntos —ni nombre ni tipo de organización (VT-AI-PRIV-001, FR-010).

**Checkpoint**: US2 cerrada — el HITL existente cubre el texto del cuestionario; el modelo sigue sin recibir organización.

---

## Phase 4: User Story 3 - Convertir sin publicar; la universidad lee (Priority: P2)

**Goal**: la semilla del objetivo pre-rellena el paso de conversión, editable; convertir no publica; la lectura regional no cambia. FR-004, FR-008, FR-009.

**Independent Test**: convertir el borrador de T003 con una sesión universitaria de la misma región: el desafío nace `draft`+`private` y la universidad lee el texto sin poder estructurarlo.

- [x] T009 [US3] Pasar la semilla del objetivo desde la pantalla de la necesidad a `apps/web/src/components/ConvertStepper.tsx`: pre-rellena el campo objetivo como **propuesta editable** (misma regla que el objetivo del asistente, `ConvertStepper.tsx:33-45`); si la persona ya editó el objetivo, la semilla no lo pisa.
- [x] T010 [US3] Pruebas de conversión: convertir con semilla produce desafío `draft`+`private` con el objetivo elegido por la persona (SC-003); sin semilla el paso queda como hoy. La lectura de la convertida por otra organización de la región sigue la regla existente (I-6, I-8) y no se prueba de nuevo aquí: no cambió nada (SC-004 se recorre a mano en la aceptación).

**Checkpoint**: US3 cerrada — la empresa convierte sin publicar y la universidad de su región puede leer.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [x] T011 Revisión de textos de la UI: el bloque enuncia que guardar no publica y quién ve el borrador (constitución IV), en el tono de `NeedForm.tsx:285-287`.
- [ ] T012 `pnpm preflight` LISTO y suites de la web en verde (una a la vez, candado); recorrido humano de los cuatro criterios SC-001…SC-004 con dos perfiles distintos (predio y empresa grande).

## Dependencies & Execution Order

### Phase Dependencies

- Phase 1 (T001) → Phase 2 (T002–T007): el bloque consume las preguntas de T001.
- Phase 3 (T008) y Phase 4 (T009–T010) dependen de T003 (el borrador guardado con texto y semilla).
- Phase 5 cierra.

### Within Each User Story

- T002 antes que T003 (primero se muestra, luego se guarda); T004 paralelo a T003 (mismo fichero, distinto bloque: coordinar).
- T005 y T006 pueden ir en paralelo entre sí; T007 paralelo a ambas (mismo fichero de test, distintos `describe`).

### Parallel Opportunities

- T001 ∥ nada (primera). T005 ∥ T006 ∥ T007. T008 ∥ T009 (ficheros distintos: asistente vs stepper).

## Implementation Strategy

### MVP First (User Story 1)

T001→T002→T003(+T004) entregan la P1 completa: la pyme escribe guiada y guarda. Es la única historia que construye superficie nueva; US2 y US3 son ataduras con pruebas de regreso sobre mecanismos existentes.

### Subsequent Slices

US2 (T008) atada al HITL; US3 (T009–T010) atada a la conversión. Ninguna abre API, base o asistente: si una tarea los pide, se detiene y se vuelve al plan.
