# Feature Specification: Diagnóstico pyme — cuestionario de empresa anterior al párrafo

**Feature Branch**: `006-diagnostico-pyme`

**Created**: 2026-10-23

**Status**: Draft (specify, 23-10-2026). Propuesta aceptada el 23-10: [`PROPUESTA_DIAGNOSTICO_PYME_2026-10-23.md`](../../gobernanza/propuestas/PROPUESTA_DIAGNOSTICO_PYME_2026-10-23.md). Su sección 4 (fuente con ficha) es vuelta siguiente: no es alcance de esta spec. **Aclaraciones cerradas por defecto: Q1–Q5** (23-10, respuestas en la sección de abajo y en [`ESPECIFICACION_DIAGNOSTICO_PYME_2026-10-23.md`](../../gobernanza/propuestas/ESPECIFICACION_DIAGNOSTICO_PYME_2026-10-23.md); el dueño puede reabrir cualquiera).

**Input**: User description: `gobernanza/propuestas/PROPUESTA_DIAGNOSTICO_PYME_2026-10-23.md` — una pyme que no sabe nombrar su problema llega a un desafío propio, reconocible por ella, que la universidad de su región puede leer, sin una segunda plataforma y sin que un modelo ni un archivo externo le pongan la dolencia.

Esta spec dice qué y porqué. El circuito necesidad → desafío → invitación se reutiliza tal como está (S-005 y S-007, `specs/001-vs01/spec.md:38,52-53`); no hay segundo circuito. Lo nuevo de esta vuelta es la puerta de entrada de la empresa.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - La empresa escribe guiada su problema, en sus palabras (Priority: P1)

Una persona con `representante_empresarial` en una organización `kind='empresa'` contesta, antes del párrafo y sólo la primera vez: qué produce o vende · dónde está el problema (no el domicilio ni la cobertura) · a quién vende hoy y a quién no llega · desde cuándo · qué ya intentó · qué puede poner ella · qué resultado busca. Esas frases se ven, se guardan como su texto y se pueden guardar sin pedir asistencia. Si declara escala, queda dentro del párrafo.

**Why this priority**: es toda la brecha que cierra esta vuelta. Sin ella, la pyme que «quiere vender más y no sabe por qué» sigue sin tener cómo nombrar su problema; con ella, el resto del circuito (asistente, conversión, lectura regional) ya existe y no se reescribe.

**Independent Test**: una pyme agrícola recorre el cuestionario y guarda; el borrador se lee en sus palabras —qué produce y a quién no llega— y el guardado no publica.

**Acceptance Scenarios**:

1. **Given** una sesión de empresa sin descripción, **When** la persona contesta y guarda sin pedir asistencia, **Then** existe una necesidad `draft` cuya descripción incorpora sus frases.
2. **Given** dos recorridos, uno de un predio y otro de una empresa grande, **When** ambos guardan, **Then** los dos textos son distintos: no terminan los dos en «quiero vender más».
3. **Given** una sesión de organización no empresa, **When** entra al formulario, **Then** el cuestionario no se ofrece (la territorial ya tiene su puerta del canal, `specs/005-canal-territorial/contracts/formulario.md:40-57`).
4. **Given** una necesidad con descripción ya guardada, **When** se abre de nuevo, **Then** las preguntas no reaparecen; quien lee una necesidad ajena tampoco las ve.

---

### User Story 2 - El asistente propone sobre ese texto, y la persona dispone (Priority: P2)

Sobre el texto guardado corre el asistente con las cuatro clases que ya tiene —«Síntesis del problema», «Objetivo esperado», «Antecedente faltante», «Capacidad potencialmente necesaria»— (`apps/api/src/modules/ai/gemini.adapter.ts:50-55`). La persona aplica, edita o descarta; el texto original no se reescribe (`gemini.adapter.ts:57-60`).

**Why this priority**: mejora el relato ya escrito por la persona. No puede sustituirlo: las frases son de ella antes de llamar al asistente, y el HITL existente (S-006, `specs/001-vs01/spec.md:45`) no cubre un relato que el modelo hubiera compuesto.

**Independent Test**: pedir asistencia sobre un borrador creado desde el cuestionario produce propuestas de las cuatro clases; aplicar una cambia el campo elegido y deja constancia; descartar no toca nada.

**Acceptance Scenarios**:

1. **Given** un borrador con texto del cuestionario, **When** se pide asistencia, **Then** las sugerencias llegan clasificadas en las cuatro clases y nada cambia sin acción explícita.
2. **Given** una propuesta aplicada, **When** se revisa el historial, **Then** consta el acto de la persona (`applied` / `applied_edited` / `discarded`) y el original se conserva.

---

### User Story 3 - Convertir sin publicar; la universidad de la región lee (Priority: P2)

La empresa convierte su necesidad en desafío: el resultado que ella escribió es la semilla del objetivo (viaja al paso 3 del stepper, `apps/web/src/components/ConvertStepper.tsx:173-181`). El desafío nace `draft`+`private`; nada se publica (`spec.md:52-53`). Una universidad de la misma región lee la convertida (I-6, alcance región, `gobernanza/DECISIONES_INTERINAS_2026-10-07.md:22`); lee y no estructura la necesidad de la empresa (I-8, `:24`).

**Why this priority**: es el cierre del gesto del dueño —el problema reconocible abre el diálogo con la academia— y usa la conversión y la lectura regional ya construidas.

**Independent Test**: convertir el borrador de la US1 y leerlo con una sesión universitaria de la misma región.

**Acceptance Scenarios**:

1. **Given** el borrador de la US1, **When** la persona convierte, **Then** el desafío nace `draft`+`private` y la necesidad queda vinculada, no eliminada.
2. **Given** el desafío convertido, **When** una universidad de la región lo lee, **Then** lee el texto de la empresa; no puede estructurarlo (I-8).

---

### Edge Cases

- ¿Qué pasa si la persona guarda a medias y vuelve días después? El borrador sigue siendo editable mientras es `draft` (S-005); las preguntas no reaparecen porque la descripción ya existe.
- ¿Qué pasa si la persona declara escala? Queda dentro del párrafo: no es columna, no se verifica, no se compara (la ficha no la tiene, `db/migrations/0050_organizacion_ficha.sql:40-46`).
- ¿Qué pasa si el asistente está caído? El guardado manual sigue completo (ruta manual VT-AI-ARCH-003, `spec.md:45`).
- ¿Qué pasa si la fila de una futura fuente nombra empresa, RUT o venta? No se convierte en su necesidad (fuera de esta spec; §4 de la propuesta).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El cuestionario se ofrece sólo a organizaciones `kind='empresa'` y sólo mientras la descripción esté vacía (condición de estado, Q3). Las preguntas viven en código (Q1).
- **FR-002**: Las respuestas se guardan como texto visible de la persona; se puede guardar sin pedir asistencia. Guardar primero; la asistencia corre después sobre el borrador (Q5).
- **FR-003**: El asistente corre después, sobre ese texto, con las cuatro clases existentes; propone y la persona dispone; el original no se reescribe.
- **FR-004**: El resultado que ella escribió viaja como semilla del objetivo al paso de conversión.
- **FR-005**: La comuna del problema es **opcional** (Q2); cuando se elige, sale del catálogo y va al territorio de la necesidad (selector de `NeedForm`, `apps/web/src/components/NeedForm.tsx:175-181`).
- **FR-006**: La escala declarada queda dentro del párrafo: no columna, no verificación, no comparación.
- **FR-007**: Domicilio y cobertura no se piden en el cuestionario: los escribe la administración (I-32, `gobernanza/DECISIONES_INTERINAS_2026-10-07.md:186`; el domicilio no es el lugar del problema, `db/migrations/0062_cobertura_territorial.sql:44-68`).
- **FR-008**: Quien lee una necesidad ajena no ve el cuestionario; la universidad lee la convertida y no la estructura (I-8).
- **FR-009**: Guardar no publica: la necesidad guardada nace y sigue privada (constitución IV, `.specify/memory/constitution.md:37-44`).
- **FR-010**: El modelo no recibe nombre ni tipo de organización ni la estructura del cuestionario: contexto mínimo VT-AI-PRIV-001 (`apps/api/src/modules/ai/ai.port.ts:27-29`).

### Key Entities

- **Necesidad (existente)**: la misma fila y máquina de estados de S-005; el cuestionario sólo cambia cómo nace su descripción. No hay tabla nueva para las respuestas: son el texto de la persona.
- **Ficha de la organización (existente, sin cambios)**: nombre, sigla, domicilio, cobertura, correo, sitio, descripción (`db/migrations/0050_organizacion_ficha.sql:40-46`); ni rubro ni tramo se añaden.

## Success Criteria *(mandatory)*

- **SC-001**: Dos recorridos —un predio y una empresa grande— producen dos textos distintos; ninguno termina en «quiero vender más» a secas.
- **SC-002**: En el borrador guardado se lee, en palabras de ella, qué produce y a quién no llega.
- **SC-003**: Convertir no publica: el desafío nace `draft`+`private`.
- **SC-004**: Una universidad de su región lee ese mismo texto cuando está convertido.

## Aclaraciones (cerradas por defecto el 23-10)

Cinco preguntas, ni una más. Cada una cerrada por defecto según la regla del dueño; todas reabribles. Las respuestas mandan sobre los textos anteriores de esta spec.

- **Q1 · ¿Quién fija y mantiene las preguntas?** → **Van en código**; las ocho de la propuesta son el puesto inicial. Cambiarlas es cambio de producto, no una pantalla de administración.
- **Q2 · ¿La comuna del problema es obligatoria o puede guardarse sin ubicar?** → **Opcional**, coherente con el guardado progresivo de S-005 (`spec.md:38`) y con el alta de organización.
- **Q3 · ¿Si la descripción queda vacía después, reaparece el cuestionario?** → Se muestra **mientras la descripción esté vacía** (condición de estado, no de historia).
- **Q4 · ¿Cómo se presenta?** → **Bloque único dentro de NeedForm, antes del párrafo, todas a la vez.** Sin stepper nuevo.
- **Q5 · ¿Guardar primero y asistir después, o asistir sobre el texto aún no guardado?** → **Guardar primero**; el asistente corre sobre el borrador guardado, como hoy.

## Assumptions

- El instrumento es para `kind='empresa'` por alcance de esta vuelta; la territorial registra por el canal desde la 0120 (`db/migrations/0120_una_necesidad_la_registra_una_empresa_o_una_territorial.sql:50`).
- El formulario no se limita a Ñuble; el caso de recorrido es una pyme de Ñuble.
- No se inventa rubro (Q-G1 queda parcial, `data/preguntas-negocio.md:12`); no hay corpus histórico en el repo y el corpus sintético del piloto sólo vale en base desechable (`scripts/carga/corpus-piloto.sql:1-8`).
- La vuelta siguiente —fuente con ficha (licencia, periodo, grano), pregunta citada, carga del diagnóstico— se describe en la propuesta §4 y no se construye aquí.
- Las preguntas no se congelan en número; las ocho de la propuesta son el piso de la primera vuelta.
