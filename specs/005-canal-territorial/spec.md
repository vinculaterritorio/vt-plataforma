# Feature Specification: Canal territorial de ingesta

**Feature Branch**: `005-canal-territorial`

**Created**: 2026-10-20

**Status**: Enmienda 1.1 (2026-10-20). Aclaraciones cerradas: Q1=A, Q2=A, Q3=A. Esta enmienda añade localización, segmentación y privacidad del contacto. No reabre esas tres aclaraciones.

**Input**: User description: `gobernanza/propuestas/PROPUESTA_CANAL_TERRITORIAL_2026-10-19.md` — un gestor comunal deja entrar una necesidad al flujo que ya existe, sin una segunda plataforma.

Fuente del método: [github/spec-kit](https://github.com/github/spec-kit) (`/speckit.specify`). Esta spec dice qué y por qué. Las tres aclaraciones (Q1, Q2, Q3) se cerraron el 2026-10-20 con la respuesta humana; el cómo está en `plan.md`.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - El gestor comunal deja una necesidad en borrador (Priority: P1)

Una persona de una comuna describe un problema en sus palabras, elige la comuna en un catálogo y deja un contacto de la organización. En unos tres minutos queda una necesidad en borrador, con el texto original intacto. No elige quién más la verá.

**Why this priority**: Sin esta puerta no hay canal. El resto del ciclo (estructurar, validar, convertir, emparejar) ya existe y no se reescribe.

**Independent Test**: Con una comuna del catálogo y un texto, se crea un borrador atribuido a esa organización territorial. Otra organización no lo lee. El texto guardado es el que se escribió.

**Acceptance Scenarios**:

1. **Given** una organización territorial ya registrada y su comuna en el catálogo, **When** el gestor envía el formulario con problema, sector y correo de la organización, **Then** existe una necesidad en borrador, el texto original es el enviado y la visibilidad queda en el valor por defecto, no en el que el gestor marcó como deseo.
2. **Given** el mismo envío sin texto o sin comuna, **When** se intenta guardar, **Then** no se crea la necesidad y el mensaje dice qué falta.
3. **Given** un borrador ya creado, **When** una organización distinta lo pide, **Then** la respuesta es indistinguishable de «no existe».

---

### User Story 2 - Quien valida admite y fija la visibilidad (Priority: P1)

Quien tiene el mandato del piloto revisa el borrador, pide antecedentes si faltan, decide si es admisible y fija quién puede verlo. Sólo entonces el borrador puede seguir el camino ya existente hacia desafío.

**Why this priority**: La propuesta prohíbe que quien ingresa publique. Sin validador no se abre la puerta.

**Independent Test**: Un borrador del canal no pasa a estructurado ni a convertido por acción del gestor. Lo hace quien valida, y la visibilidad resultante es la que esa persona fijó.

**Acceptance Scenarios**:

1. **Given** un borrador nacido del canal, **When** el gestor intenta hacerlo visible o convertirlo, **Then** el sistema se niega.
2. **Given** ese borrador, **When** quien valida lo admite y elige la visibilidad, **Then** el estado y la visibilidad quedan en lo que esa persona decidió, y el deseo del gestor queda sólo como nota.
3. **Given** un borrador incompleto, **When** quien valida lo revisa, **Then** puede dejarlo en borrador y pedir antecedentes, sin archivarlo por el solo hecho de estar incompleto.

---

### User Story 3 - El diagnóstico que ya está en planilla entra como borradores (Priority: P2)

Quien valida carga un archivo con una fila por necesidad, mismas columnas que el formulario. Cada fila válida nace borrador. Una fila que coincide en comuna y sector con un borrador ya ingresado no se duplica: queda marcada como candidata a fusionar, para que una persona decida si es la misma.

**Why this priority**: El diagnóstico de las 21 comunas ya está levantado. Reescribirlo a mano rompe el plazo del piloto. No sustituye al formulario.

**Independent Test**: Un archivo de tres filas, una repetida, produce dos borradores nuevos y una candidata a fusionar, sin borrar la necesidad ya existente.

**Acceptance Scenarios**:

1. **Given** una plantilla con las columnas del formulario, **When** quien valida la carga, **Then** cada fila válida crea un borrador con el texto original de la fila.
2. **Given** una fila que coincide en comuna y sector con un borrador ya existente, **When** se carga, **Then** no se crea un segundo borrador y la fila queda como candidata a fusionar, a decisión humana.
3. **Given** una fila sin comuna o sin texto, **When** se carga, **Then** esa fila se rechaza con el motivo y el resto del archivo sigue.

---

### User Story 4 - La Seremi observa, no ingresa (Priority: P3)

Quien observa el territorio ve agregados y fichas ya autorizadas. No crea necesidades, no valida y no ve datos que el validador no haya abierto.

**Why this priority**: El producto de observación ya tiene una regla propia. Este canal no la amplía ni la vuelve gratuita para siempre.

**Independent Test**: Una sesión de observación no puede crear un borrador por el formulario ni por el archivo, y no recibe el contacto ni el texto que el validador dejó cerrado.

**Acceptance Scenarios**:

1. **Given** una sesión que sólo observa, **When** abre el territorio, **Then** ve lo que su regla de observación ya permite y nada del contacto del gestor.
2. **Given** esa sesión, **When** intenta el formulario o la carga, **Then** el sistema se niega.

### Edge Cases

- Envíos repetidos del mismo formulario en pocos segundos: un solo borrador, no una ráfaga.
- Archivo con miles de filas: la carga dice cuántas entraron, cuántas se rechazaron y cuántas quedaron como candidatas. No corta en silencio.
- Comuna que no está en el catálogo: no se crea la necesidad.
- Texto que nombra a una persona: se guarda como lo escribió el gestor, no se publica, y el validador lo ve antes que nadie.
- Cantidad de afectados igual a cero o ausente: no se muestra como cero en ningún agregado.
- El gestor no tiene cuenta todavía: fuera de esta spec. El formulario exige una cuenta ya vinculada a su organización territorial (Q1=A, FR-006); dar de alta la organización y la membresía es un paso previo de gestión de la plataforma, no del canal.
- El punto en el mapa nombra un lugar (plaza, ruta, establecimiento). Si el texto nombra a una persona, se guarda como lo escribió el gestor y no se publica.
- Falta el consentimiento: el envío no se guarda.
- La región no está en el catálogo, o la comuna no pertenece a esa región: no se crea la necesidad.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El sistema MUST permitir que una organización territorial deje una necesidad en borrador desde un formulario breve, con comuna de catálogo, sector, texto del problema y correo de la organización.
- **FR-002**: El sistema MUST guardar el texto del gestor sin reescribirlo. La estructuración posterior es una sugerencia que una persona acepta, corrige o descarta.
- **FR-003**: El sistema MUST tratar la visibilidad marcada en el formulario como deseo. La visibilidad efectiva la fija quien valida.
- **FR-004**: El sistema MUST nacer cada necesidad del canal en borrador y MUST usar la misma secuencia de estados que el resto de las necesidades. No hay un segundo circuito.
- **FR-005**: El sistema MUST negar al gestor convertir el borrador o ampliar quién lo ve.
- **FR-006**: El sistema MUST atribuir el borrador a la organización territorial de la sesión del gestor: el gestor entra con una cuenta ya vinculada a esa organización, el formulario es una pantalla con sesión y el organizationId lo fija la sesión, nunca el cliente. No hay formulario anónimo ni alta de organización desde el navegador (Q1=A).
- **FR-007**: Quien valida MUST poder admitir, pedir antecedentes o archivar, y MUST fijar la visibilidad en ese acto. En el piloto esa persona pertenece sólo a UNACH-VCM: la Secretaría Técnica no valida. La visibilidad por defecto es la de ecosistema que ya existe; el deseo marcado en el formulario no es la visibilidad vigente; público sólo si UNACH-VCM lo fija (Q2=A).
- **FR-008**: El sistema MUST aceptar un archivo con las mismas columnas del formulario, crear un borrador por fila válida y no duplicar una fila parecida. La carga del archivo entra en esta misma spec. No hay umbral numérico de parecido: misma comuna y mismo sector dejan la fila como candidata a fusionar, una persona decide y no se crea el segundo borrador (Q3=A).
- **FR-009**: El sistema MUST rechazar la fila o el envío inválido con el motivo, sin abortar el resto del archivo.
- **FR-010**: Una organización que no es la dueña ni quien valida MUST recibir la misma respuesta que si la necesidad no existiera.
- **FR-011**: Quien sólo observa MUST NOT crear, validar ni leer el contacto ni el texto cerrado.
- **FR-012**: El sistema MUST NOT publicar un conteo de afectados que permita reconocer a pocas personas. Si no hay dato, no se muestra cero.
- **FR-013**: El sistema MUST NOT ofrecer un ranking de comunas ni una aplicación distinta para comunidades. Los campos de lugar dejan el registro listo para un estudio posterior. El mapa de calor no forma parte de esta spec.
- **FR-014**: El formulario MUST pedir región y comuna del catálogo, en cascada. En el piloto la región parte en Ñuble. La comuna es la clave de segmentación. El código es el del catálogo ya cargado (cinco dígitos, como 16101). La región se deduce de esa comuna.
- **FR-015**: El formulario MUST permitir, sin obligar, el ámbito del lugar (urbano, rural o área indígena), una localidad en texto y un punto geográfico del lugar. El punto y el ámbito describen el territorio donde ocurre la necesidad. MUST NOT usarse para ubicar a una persona. Si se ofrece el punto, el formulario muestra el aviso: «No registrar datos de personas, solo del lugar».
- **FR-016**: El formulario MUST pedir el tipo de beneficiario (personas, familias, organizaciones o el territorio en general) y la urgencia (baja, media o alta). MUST permitir, sin obligar, el programa de levantamiento, el contexto de desde cuándo existe el problema y qué puede aportar la comuna.
- **FR-017**: La asistencia MAY sugerir etiquetas de segundo nivel a partir del texto. Esas etiquetas quedan pendientes hasta que quien valida las confirme. Sin esa confirmación no se tratan como clasificación vigente.
- **FR-018**: El sistema MUST guardar solo, en cada borrador del canal, el instante de creación que la necesidad ya registra y la versión del formulario. Esos dos datos no se piden al gestor.
- **FR-019**: El identificador del registro MUST ser el correo institucional de la organización. El nombre y el cargo de la persona son opcionales. Si se ingresan, MUST guardarse fuera del cuerpo de la necesidad, con el aviso «Opcional, solo para contacto directo sobre este registro». Quien observa y los agregados MUST NOT recibir ese nombre ni ese cargo.
- **FR-020**: El formulario MUST exigir, para poder enviarse, la declaración: «Declaro que esta información se entrega para gestionar necesidades territoriales en VinculaTerritorio y puedo solicitar su actualización o eliminación». Sin esa declaración no hay borrador.
- **FR-021**: La necesidad MUST nacer con visibilidad privada. El deseo del gestor no la cambia. La visibilidad amplia la confirma quien valida, con el defecto de ecosistema ya decidido (Q2=A). La supresión de celdas pequeñas aplica a tableros y exportaciones. El almacenamiento conserva el registro.

### Key Entities

- **Organización territorial**: quien trae el problema de una comuna. No es una universidad, ni una empresa, ni quien observa. Se relaciona con una comuna del catálogo.
- **Necesidad en borrador**: el mismo registro que ya recorre estructurar, admitir y convertir. El canal sólo añade cómo nace.
- **Deseo de visibilidad**: lo que el gestor marcó. No es la visibilidad vigente.
- **Candidata a fusionar**: una fila del archivo que se parece a un borrador ya existente y espera decisión humana.
- **Quien valida**: la persona u organización con mandato para admitir y fijar visibilidad en el piloto.
- **Quien observa**: lee lo ya autorizado. No ingresa.
- **Lugar de la necesidad**: región y comuna del catálogo, más el ámbito, la localidad y el punto cuando existan. Describe el territorio, no a una persona.
- **Programa de levantamiento**: la instancia que originó el registro (el diagnóstico de las 21 comunas, un levantamiento propio u otra). No es un actor que ingresa.
- **Contacto de la persona**: nombre y cargo opcionales, separados de la necesidad. El correo de la organización sigue siendo el identificador del registro.
- **Versión del formulario**: la etiqueta del instrumento con el que se capturó el registro.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Una persona que conoce el problema completa el formulario en menos de tres minutos cuando los datos obligatorios están a mano.
- **SC-002**: El 100 % de los borradores del canal conservan el texto enviado, comprobado contra el valor guardado.
- **SC-003**: El 0 % de los borradores del canal cambia de visibilidad o de estado por acción del gestor.
- **SC-004**: En una carga con filas válidas, inválidas y repetidas, el informe cuadra: válidas creadas + inválidas + candidatas = filas del archivo, y ninguna válida se pierde en silencio.
- **SC-005**: Quien observa no obtiene el correo ni el texto de un borrador que quien valida no abrió.

## Assumptions

- No se construye otra plataforma ni una aplicación móvil. El ciclo necesidad → desafío → emparejamiento → proyecto → indicador se reutiliza.
- El catálogo de comunas por código ya existe y es la única forma de nombrar la comuna.
- La estructuración con asistencia ya existe y sigue siendo optativa: si no responde, el borrador se guarda igual.
- La evidencia adjunta no queda pública al ingresar.
- El nombre y el cargo de la persona no son obligatorios. El contacto obligatorio es el correo de la organización.
- Las metas de 21 comunas, 80 % en cinco días y diez emparejamientos son del piloto de treinta días, no criterios de esta spec para darla por construida.
- La regla comercial (quién paga, plazo de la observación, sublicencias) se firma fuera de esta spec, antes de abrir la puerta. No la decide este documento.
- El plazo para revisar o depurar el nombre y el cargo opcionales queda propuesto en doce meses de inactividad del registro. No hay borrado automático hasta que el protocolo de piloto confirme ese plazo.
- La unidad académica (asignatura, carrera, centro) no se pide en el formulario. La propone el emparejamiento que ya existe.
