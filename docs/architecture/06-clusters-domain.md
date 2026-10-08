# 06 — MER conceptual: dominio y plataforma (D04–D12)

Lienzo A de cada clúster. Lienzos B–D (MR físico, aristas, fichas): [`generated/ATLAS.md`](generated/ATLAS.md). Mismas reglas y leyenda que [05](05-clusters-core.md): cardinalidad sólo desde FK reales; N:M como relación.

**LEYENDA (erDiagram).** `||` exactamente uno · `|o` cero o uno · `o{` cero o muchos · `}o--o{` muchos a muchos.

Las entidades de otro clúster (ORGANIZACION, IDENTIDAD, MEMBRESIA, PERSONA, NECESIDAD, DESAFIO, PROYECTO, ARCHIVO) aparecen sólo cuando hay FK hacia ellas.

---

## D04 — Proyectos

### PREGUNTA

¿Cómo se organiza un proyecto, quién participa y de dónde viene?

### CÓMO LEERLO

Un proyecto lo lidera una organización y puede venir de un desafío (FK nulable). Otras organizaciones y personas (por su membresía) participan en relaciones N:M. Hitos, entregables y riesgos cuelgan del proyecto y se borran con él (`ON DELETE CASCADE`).

### DIAGRAMA

```mermaid
erDiagram
  DESAFIO |o--o{ PROYECTO : "se ejecuta como"
  ORGANIZACION ||--o{ PROYECTO : "lidera"
  PROYECTO }o--o{ ORGANIZACION : "participa"
  PROYECTO }o--o{ MEMBRESIA : "integra"
  PROYECTO ||--o{ HITO : "tiene"
  PROYECTO ||--o{ ENTREGABLE : "compromete"
  PROYECTO ||--o{ RIESGO : "registra"
  ARCHIVO |o--o{ ENTREGABLE : "evidencia"
```

### TABLA DE HECHOS

| Entidad | Tabla | Ciclo (CHECK) | Evidencia |
|---|---|---|---|
| PROYECTO | `project` | revision · formulacion · aprobacion · ejecucion · observacion · suspendido · cierre · evaluacion | VERIFIED_DB |
| participa (N:M) | `project_organization` | rol: coejecutora · beneficiaria · financiadora · colaboradora | VERIFIED_DB |
| integra (N:M) | `project_member` | rol: responsable · participante · tutor · contraparte | VERIFIED_DB |
| HITO | `milestone` | — | VERIFIED_DB |
| ENTREGABLE | `deliverable` | pendiente · en_curso · entregado · rechazado | VERIFIED_DB |
| RIESGO | `project_risk` | abierto · mitigado · materializado · cerrado | VERIFIED_DB |

**FUENTE:** [`generated/ATLAS.md` § D04](generated/ATLAS.md) · `db/migrations/0012`

---

## D05 — Capacidades y matching

### PREGUNTA

¿Cómo se ofrece una capacidad y cómo se convierte en candidata para un desafío?

### CÓMO LEERLO

La capacidad es de una organización y puede referirse a una persona. Un candidato une un desafío con una capacidad y tiene ciclo propio (por eso es entidad y no sólo relación). La invitación a colaborar nace de un candidato.

### DIAGRAMA

```mermaid
erDiagram
  ORGANIZACION ||--o{ CAPACIDAD : "ofrece"
  PERSONA |o--o{ CAPACIDAD : "es sujeto de"
  CATEGORIA |o--o{ CAPACIDAD : "clasifica"
  CATEGORIA |o--o{ CATEGORIA : "cuelga de"
  DESAFIO ||--o{ CANDIDATO : "recibe"
  CAPACIDAD ||--o{ CANDIDATO : "se propone como"
  ORGANIZACION ||--o{ CANDIDATO : "gestiona"
  CANDIDATO ||--o{ INVITACION_A_COLABORAR : "se invita"
```

### TABLA DE HECHOS

| Entidad | Tabla | Ciclo (CHECK) | Evidencia |
|---|---|---|---|
| CAPACIDAD | `capability` | visibilidad: institucional · ecosistema | VERIFIED_DB |
| CATEGORIA | `capability_taxonomy` | jerarquía por `parent_id` (nulable); catálogo común: RLS FORCE desde `0079`, lectura abierta y escritura sólo con alcance de plataforma | VERIFIED_DB |
| CANDIDATO | `match_candidate` | propuesto · en_shortlist · descartado; sólo de desafío enviado (0037) | VERIFIED_DB |
| INVITACION_A_COLABORAR | `collaboration_invitation` | enviada · aceptada · rechazada · expirada | VERIFIED_DB |

**FUENTE:** [`generated/ATLAS.md` § D05](generated/ATLAS.md) · `db/migrations/0013`, `0014`, `0037`

---

## D06 — Convenios y reuniones

### PREGUNTA

¿Qué formaliza un convenio y qué deja una reunión?

### CÓMO LEERLO

Dos grupos que sólo se tocan a través de organización, proyecto y membresía. Las partes de un convenio y los proyectos que cubre son N:M. Actas, acuerdos y participantes dependen de la reunión y se borran con ella.

### DIAGRAMA

```mermaid
erDiagram
  ORGANIZACION ||--o{ CONVENIO : "registra"
  CONVENIO }o--o{ ORGANIZACION : "es parte"
  CONVENIO }o--o{ PROYECTO : "cubre"
  ORGANIZACION ||--o{ REUNION : "convoca"
  REUNION ||--o{ ACUERDO : "adopta"
  REUNION ||--o{ ACTA : "se documenta en"
  REUNION ||--o{ PARTICIPANTE : "reúne"
  MEMBRESIA |o--o{ PARTICIPANTE : "asiste como"
  MEMBRESIA |o--o{ ACUERDO : "responde por"
```

### TABLA DE HECHOS

| Entidad | Tabla | Ciclo (CHECK) | Evidencia |
|---|---|---|---|
| CONVENIO | `agreement` | borrador · vigente · terminado; tipo: marco · especifico · carta_intencion · memorandum | VERIFIED_DB |
| es parte (N:M) | `agreement_organization` | rol: firmante · adherente · patrocinador | VERIFIED_DB |
| cubre (N:M) | `agreement_project` | — | VERIFIED_DB |
| REUNION | `meeting` | visibilidad: institucional · participantes | VERIFIED_DB |
| ACUERDO | `meeting_agreement` | abierto · cumplido · incumplido · cancelado | VERIFIED_DB |
| ACTA | `meeting_minutes` | — | VERIFIED_DB |
| PARTICIPANTE | `meeting_participant` | rol: convoca · asistente · invitado · contraparte; membresía nulable (externos) | VERIFIED_DB |

**FUENTE:** [`generated/ATLAS.md` § D06](generated/ATLAS.md) · `db/migrations/0016`, `0017`

---

## D07 — Financiamiento

### PREGUNTA

¿Cómo se pasa del catálogo común de fondos a la postulación de una organización?

### CÓMO LEERLO

Arriba el catálogo común (fuente → instrumento → convocatoria), sin organización. Abajo lo de cada organización: precalificación y postulación, con sus ítems, socios y criterios.

### DIAGRAMA

```mermaid
erDiagram
  FUENTE ||--o{ INSTRUMENTO : "ofrece"
  INSTRUMENTO ||--o{ CONVOCATORIA : "abre"
  CONVOCATORIA ||--o{ POSTULACION : "recibe"
  CONVOCATORIA ||--o{ PRECALIFICACION : "se evalúa en"
  ORGANIZACION ||--o{ POSTULACION : "presenta"
  ORGANIZACION ||--o{ PRECALIFICACION : "hace"
  PROYECTO |o--o{ POSTULACION : "financia"
  POSTULACION ||--o{ ITEM : "incluye"
  ARCHIVO |o--o{ ITEM : "respalda"
  POSTULACION }o--o{ ORGANIZACION : "suma socio"
  PRECALIFICACION ||--o{ CRITERIO : "evalúa"
```

### TABLA DE HECHOS

| Entidad | Tabla | Ciclo (CHECK) | Evidencia |
|---|---|---|---|
| FUENTE | `funding_source` | tipo: estado · regional · internacional · privado · universidad; catálogo común, que lee cualquiera; escribe sólo `gestor_regional` de una organización `operador` (servicio, y RLS forzada desde la `0088`, #342) | VERIFIED_DB + `funding.service.ts` |
| INSTRUMENTO | `funding_instrument` | catálogo común | VERIFIED_DB |
| CONVOCATORIA | `funding_call` | catálogo común | VERIFIED_DB |
| POSTULACION | `funding_application` | preparacion · presentada · cerrada | VERIFIED_DB |
| ITEM | `funding_application_item` | — | VERIFIED_DB |
| suma socio (N:M) | `funding_application_party` | rol: beneficiario · asesor · operador · financiador | VERIFIED_DB |
| PRECALIFICACION | `funding_prescreen` | resultado: probable · improbable · requiere_revision | VERIFIED_DB |
| CRITERIO | `funding_prescreen_criterion` | cumplido · faltante · dudoso | VERIFIED_DB |

**FUENTE:** [`generated/ATLAS.md` § D07](generated/ATLAS.md) · `db/migrations/0018`, `0023`, `0033`

---

## D08a — Formación

### PREGUNTA

¿Cómo se conectan las brechas de formación con las ofertas y las matrículas?

### CÓMO LEERLO

Brechas y ofertas son de una organización; una oferta atiende varias brechas y una brecha puede estar en varios grupos (dos N:M). La matrícula es de una oferta y puede nombrar a una persona.

### DIAGRAMA

```mermaid
erDiagram
  ORGANIZACION ||--o{ BRECHA : "detecta"
  ORGANIZACION |o--o{ BRECHA : "es alcance de"
  ORGANIZACION ||--o{ OFERTA : "publica"
  ORGANIZACION ||--o{ GRUPO_DE_BRECHAS : "agrupa"
  OFERTA }o--o{ BRECHA : "atiende"
  GRUPO_DE_BRECHAS }o--o{ BRECHA : "contiene"
  OFERTA ||--o{ MATRICULA : "recibe"
  PERSONA |o--o{ MATRICULA : "se inscribe"
```

### TABLA DE HECHOS

| Entidad | Tabla | Ciclo (CHECK) | Evidencia |
|---|---|---|---|
| BRECHA | `training_gap` | abierta · en_curso · cubierta · cerrada | VERIFIED_DB |
| OFERTA | `training_offer` | borrador · vigente · cerrada | VERIFIED_DB |
| GRUPO_DE_BRECHAS | `training_gap_cluster` | — | VERIFIED_DB |
| contiene (N:M) | `training_gap_cluster_member` | trigger: retirar deshace los grupos | VERIFIED_DB |
| atiende (N:M) | `training_offer_gap` | — | VERIFIED_DB |
| MATRICULA | `training_enrollment` | inscrita · cursando · abandonada · finalizada; finalizada es definitiva (trigger) | VERIFIED_DB |

**FUENTE:** [`generated/ATLAS.md` § D08](generated/ATLAS.md) · `db/migrations/0021`, `0025`, `0035`

## D08b — Prácticas y tesis

### PREGUNTA

¿Qué recorre una práctica desde la oportunidad hasta el seguimiento?

### CÓMO LEERLO

Una oportunidad recibe postulaciones de personas (en nombre de una organización); una postulación seleccionada se asigna, con tutor opcional; la asignación acumula seguimientos.

### DIAGRAMA

```mermaid
erDiagram
  ORGANIZACION ||--o{ OPORTUNIDAD : "ofrece"
  OPORTUNIDAD ||--o{ REQUISITO : "exige"
  OPORTUNIDAD ||--o{ POSTULACION_A_PRACTICA : "recibe"
  PERSONA ||--o{ POSTULACION_A_PRACTICA : "postula"
  ORGANIZACION ||--o{ POSTULACION_A_PRACTICA : "respalda"
  POSTULACION_A_PRACTICA ||--o{ ASIGNACION : "se asigna"
  MEMBRESIA |o--o{ ASIGNACION : "tutoriza"
  ASIGNACION ||--o{ SEGUIMIENTO : "acumula"
```

### TABLA DE HECHOS

| Entidad | Tabla | Ciclo (CHECK) | Evidencia |
|---|---|---|---|
| OPORTUNIDAD | `internship_opportunity` | borrador · publicada · cerrada; tipo: practica · tesis · memoria · pasantia | VERIFIED_DB |
| REQUISITO | `internship_requirement` | — ; ninguna ruta la lee ni la escribe (UNKNOWN si se usa) | VERIFIED_DB + inventario |
| POSTULACION_A_PRACTICA | `internship_application` | postulada · seleccionada · descartada · retirada | VERIFIED_DB |
| ASIGNACION | `internship_assignment` | en_curso · completada · interrumpida | VERIFIED_DB |
| SEGUIMIENTO | `internship_checkpoint` | tipo: seguimiento · evaluacion_intermedia · evaluacion_final; se escribe con `internship.view` (DD-013) | VERIFIED_DB |

La cardinalidad POSTULACION → ASIGNACION se dibuja 1:N porque ninguna constraint no parcial la limita a una; si el negocio exige una sola, no está en el esquema.

**FUENTE:** [`generated/ATLAS.md` § D08](generated/ATLAS.md) · `db/migrations/0019`

---

## D09 — Conocimiento e indicadores

### PREGUNTA

¿Qué conocimiento y qué mediciones guarda cada organización?

### CÓMO LEERLO

Dos grupos independientes. La definición de indicador es común (sin organización); la medición puede ser de una organización o no (FK nulable).

### DIAGRAMA

```mermaid
erDiagram
  ORGANIZACION ||--o{ ACTIVO_DE_CONOCIMIENTO : "publica"
  ACTIVO_DE_CONOCIMIENTO ||--o{ LECCION : "deja"
  DEFINICION_DE_INDICADOR ||--o{ MEDICION : "se mide en"
  ORGANIZACION |o--o{ MEDICION : "reporta"
  IDENTIDAD |o--o{ DEFINICION_DE_INDICADOR : "firma"
```

### TABLA DE HECHOS

| Entidad | Tabla | Ciclo (CHECK) | Evidencia |
|---|---|---|---|
| ACTIVO_DE_CONOCIMIENTO | `knowledge_asset` | borrador · publicado · retirado | VERIFIED_DB |
| LECCION | `knowledge_lesson` | — | VERIFIED_DB |
| DEFINICION_DE_INDICADOR | `indicator_definition` | propuesta · firmada · retirada; firmada es inmutable (trigger); común: RLS FORCE desde `0079`, lectura abierta y escritura sólo con alcance de plataforma | VERIFIED_DB |
| MEDICION | `indicator_measurement` | — | VERIFIED_DB |

**FUENTE:** [`generated/ATLAS.md` § D09](generated/ATLAS.md) · `db/migrations/0015`, `0020`, `0032`

---

## D10 — Territorio

### PREGUNTA

¿Dónde está una organización y dónde trabaja?

### CÓMO LEERLO

Región y comuna son catálogo. El domicilio es una comuna (opcional); la cobertura es otra cosa: dónde opera, por región o por comuna.

### DIAGRAMA

```mermaid
erDiagram
  REGION ||--o{ COMUNA : "contiene"
  COMUNA |o--o{ ORGANIZACION : "es domicilio de"
  ORGANIZACION ||--o{ COBERTURA : "declara"
  REGION ||--o{ COBERTURA : "abarca"
  COMUNA |o--o{ COBERTURA : "precisa"
```

### TABLA DE HECHOS

| Entidad | Tabla | Evidencia |
|---|---|---|
| REGION | `region` | catálogo; semilla 0057; sólo SELECT para el runtime |
| COMUNA | `comuna` | catálogo; nombres según decreto (0061) |
| COBERTURA | `organization_cobertura` | RLS FORCE: lectura para cualquiera, escritura sólo la propia (3 políticas, 0062); vista `organization_cobertura_comuna` |

**FUENTE:** [`generated/ATLAS.md` § D10](generated/ATLAS.md) · `db/migrations/0057`, `0061`, `0062`

---

## D11 — IA y origen del dato

### PREGUNTA

¿Qué rastro deja la IA y cómo se sabe de dónde vino cada campo?

### CÓMO LEERLO

La sugerencia cuelga de la necesidad (y se borra con ella). La interacción registra la llamada al agente. El origen de campo dice si un valor lo puso una persona o se aplicó desde una sugerencia. **No hay FK entre agente y sugerencia.**

### DIAGRAMA

```mermaid
erDiagram
  AGENTE_IA |o--o{ INTERACCION_IA : "atiende"
  ORGANIZACION ||--o{ INTERACCION_IA : "consume"
  NECESIDAD ||--o{ SUGERENCIA_IA : "recibe"
  ORGANIZACION ||--o{ ORIGEN_DE_CAMPO : "registra"
  IDENTIDAD |o--o{ ORIGEN_DE_CAMPO : "decide"
```

### TABLA DE HECHOS

| Entidad | Tabla | Ciclo (CHECK) | Evidencia |
|---|---|---|---|
| AGENTE_IA | `ai_agent` | catálogo; sólo SELECT | VERIFIED_DB |
| INTERACCION_IA | `ai_interaction` | resultado: ok · no_disponible | VERIFIED_DB |
| SUGERENCIA_IA | `ai_suggestion` | FK compuesta `(need_id, organization_id)` → `need`, `ON DELETE CASCADE` | VERIFIED_DB |
| ORIGEN_DE_CAMPO | `field_origin` | — | VERIFIED_DB |

**FUENTE:** [`generated/ATLAS.md` § D11](generated/ATLAS.md) · `db/migrations/0022`, `0024`, `0044`, `0055`

---

## D12 — Plataforma

### PREGUNTA

¿Qué tablas transversales sostienen la operación y a qué se atan?

### CÓMO LEERLO

No son negocio. Auditoría, archivos e idempotencia son por organización; privacidad e incidentes, por identidad; contador de peticiones y recibos de migración no se atan a nada.

### DIAGRAMA

```mermaid
erDiagram
  ORGANIZACION ||--o{ EVENTO_DE_AUDITORIA : "acumula"
  IDENTIDAD |o--o{ EVENTO_DE_AUDITORIA : "actúa en"
  ORGANIZACION ||--o{ ARCHIVO : "guarda"
  IDENTIDAD ||--o{ ARCHIVO : "sube"
  NECESIDAD |o--o{ ARCHIVO : "adjunta"
  ORGANIZACION ||--o{ REGISTRO_DE_IDEMPOTENCIA : "reintenta con"
  IDENTIDAD |o--o{ SOLICITUD_DE_PRIVACIDAD : "ejerce"
  IDENTIDAD ||--o{ INCIDENTE : "reporta"
```

### TABLA DE HECHOS

| Entidad | Tabla | Ciclo (CHECK) | Evidencia |
|---|---|---|---|
| EVENTO_DE_AUDITORIA | `audit_event` | append-only por grants (INSERT, SELECT) | VERIFIED_DB |
| ARCHIVO | `file_asset` | contenido en `bytea` dentro de PostgreSQL: no hay almacenamiento externo | VERIFIED_DB |
| REGISTRO_DE_IDEMPOTENCIA | `idempotency_record` | lo usa el interceptor global `IdempotenciaInterceptor` (`app.module.ts:277`), sin ruta propia | VERIFIED_CODE |
| SOLICITUD_DE_PRIVACIDAD | `privacy_request` | recibida · en_curso · atendida · rechazada | VERIFIED_DB |
| INCIDENTE | `security_incident` | abierto · contenido · cerrado; cerrado no se edita (trigger) | VERIFIED_DB |
| contador | `rate_limit_counter` | sin FK; lo usa el middleware `guards/limite-de-peticiones.middleware.ts` | VERIFIED_DB + VERIFIED_CODE |
| recibo | `schema_migration` | sin FK; 71 filas en `vt_dev` el 05-10-2026 (58 tras la reconstrucción del 23-09, DD-010) | VERIFIED_DB |

**FUENTE:** [`generated/ATLAS.md` § D12](generated/ATLAS.md) · `db/migrations/0002`, `0007`, `0041`, `0042`, `0043`, `0054`, `0058`, `0059`
