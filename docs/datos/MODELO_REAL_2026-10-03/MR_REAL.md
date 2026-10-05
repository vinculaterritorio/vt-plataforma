# MR real — las 73 tablas, ordenadas por cercanía a la necesidad

> **GENERADO** por `generar.mjs` desde el catálogo de la base `vt_modelo_298` (PostgreSQL 18.6), construida desde cero con `db/migrations`. No se edita a mano.
> Esquemas que no son del sistema: `public`. Tablas: **73** · vistas: 3 · claves foráneas: 159.

Orden: primero la cadena de negocio (saltos desde `need` sin pasar por organización, identidad ni persona), después lo que sólo se alcanza por tenencia, al final lo que no tiene camino. Los CHECK completos están en el catálogo (`consultas.sql`, Q03 y Q16); aquí va su número.

### `need`

D03 Necesidad y desafío · RLS FORCE, 1 política(s) · saltos a `need`: 0 (cualquier FK), 0 (negocio) · 1 UNIQUE, 2 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `organization_id` | uuid | no | FK→`organization`(id) |
| `created_by` | uuid | no | FK→`vt_identity`(id) |
| `title` | text | no |  |
| `description` | text | no |  |
| `original_text` | text | sí |  |
| `territory` | text | sí |  |
| `status` | text | no |  |
| `visibility` | text | no |  |
| `created_at` | timestamp with time zone | no |  |
| `updated_at` | timestamp with time zone | no |  |
| `busqueda` | tsvector | sí | generada |
| `version` | integer | no |  |
| `commune_cut` | text | sí | FK→`comuna`(cut) SET NULL |

- `need_id_org_unica`: UNIQUE (id, organization_id)

### `ai_suggestion`

D11 IA y origen del dato · RLS FORCE, 1 política(s) · saltos a `need`: 1 (cualquier FK), 1 (negocio) · 1 UNIQUE, 0 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `organization_id` | uuid | no | FK→`need`(id, organization_id) compuesta CASCADE |
| `need_id` | uuid | no | FK→`need`(id, organization_id) compuesta CASCADE |
| `ref` | text | no |  |
| `kind` | text | no |  |
| `text` | text | no |  |
| `agent_code` | text | sí |  |
| `created_at` | timestamp with time zone | no |  |

- `ai_suggestion_ref_unica`: UNIQUE (need_id, ref)

### `challenge`

D03 Necesidad y desafío · RLS FORCE, 1 política(s) · saltos a `need`: 1 (cualquier FK), 1 (negocio) · 0 UNIQUE, 9 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `organization_id` | uuid | no | FK→`organization`(id) |
| `need_id` | uuid | sí | FK→`need`(id) |
| `created_by` | uuid | no | FK→`vt_identity`(id) |
| `title` | text | no |  |
| `objective` | text | sí |  |
| `scope` | text | sí |  |
| `status` | text | no |  |
| `visibility` | text | no |  |
| `created_at` | timestamp with time zone | no |  |
| `updated_at` | timestamp with time zone | no |  |
| `priority` | text | sí |  |
| `reviewed_by` | uuid | sí | FK→`vt_identity`(id) |
| `reviewed_at` | timestamp with time zone | sí |  |
| `info_request` | text | sí |  |
| `info_requested_at` | timestamp with time zone | sí |  |
| `sent_to_matching_at` | timestamp with time zone | sí |  |
| `closed_at` | timestamp with time zone | sí |  |
| `closed_by` | uuid | sí | FK→`vt_identity`(id) |
| `closure_reason` | text | sí |  |
| `matchable` | boolean | sí | generada |
| `busqueda` | tsvector | sí | generada |
| `version` | integer | no |  |

### `comuna`

D10 Territorio · sin RLS · saltos a `need`: 1 (cualquier FK), 1 (negocio) · 0 UNIQUE, 2 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `cut` | text | no | PK |
| `nombre` | text | no |  |
| `region_codigo` | text | no | FK→`region`(codigo) |

### `file_asset`

D12 Plataforma · RLS FORCE, 1 política(s) · saltos a `need`: 1 (cualquier FK), 1 (negocio) · 0 UNIQUE, 3 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `organization_id` | uuid | no | FK→`organization`(id) |
| `need_id` | uuid | sí | FK→`need`(id) |
| `uploaded_by` | uuid | no | FK→`vt_identity`(id) |
| `file_name` | text | no |  |
| `mime_type` | text | no |  |
| `size_bytes` | integer | no |  |
| `content` | bytea | no |  |
| `created_at` | timestamp with time zone | no |  |
| `subject_type` | text | sí |  |
| `subject_id` | uuid | sí |  |

### `challenge_taxonomy`

D03 Necesidad y desafío · RLS FORCE, 1 política(s) · saltos a `need`: 2 (cualquier FK), 2 (negocio) · 0 UNIQUE, 0 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `challenge_id` | uuid | no | PK · FK→`challenge`(id, organization_id) compuesta CASCADE |
| `taxonomy_id` | uuid | no | PK · FK→`capability_taxonomy`(id) |
| `organization_id` | uuid | no | FK→`challenge`(id, organization_id) compuesta CASCADE · FK→`organization`(id) |
| `added_by` | uuid | sí | FK→`vt_identity`(id) |
| `added_at` | timestamp with time zone | no |  |

### `deliverable`

D04 Proyectos · RLS FORCE, 1 política(s) · saltos a `need`: 2 (cualquier FK), 2 (negocio) · 0 UNIQUE, 2 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `project_id` | uuid | no | FK→`project`(id) CASCADE |
| `organization_id` | uuid | no | FK→`organization`(id) |
| `title` | text | no |  |
| `description` | text | sí |  |
| `status` | text | no |  |
| `evidence_file_id` | uuid | sí | FK→`file_asset`(id) |
| `delivered_at` | timestamp with time zone | sí |  |
| `created_at` | timestamp with time zone | no |  |

### `funding_application_item`

D07 Financiamiento · RLS FORCE, 1 política(s) · saltos a `need`: 2 (cualquier FK), 2 (negocio) · 0 UNIQUE, 1 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `application_id` | uuid | no | FK→`funding_application`(id) CASCADE |
| `label` | text | no |  |
| `required` | boolean | no |  |
| `done` | boolean | no |  |
| `file_id` | uuid | sí | FK→`file_asset`(id) |
| `note` | text | sí |  |
| `updated_at` | timestamp with time zone | no |  |

### `match_candidate`

D05 Capacidades y matching · RLS FORCE, 1 política(s) · saltos a `need`: 2 (cualquier FK), 2 (negocio) · 1 UNIQUE, 6 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `organization_id` | uuid | no | FK→`organization`(id) |
| `challenge_id` | uuid | no | FK→`challenge`(id) CASCADE · FK→`challenge`(id, matchable) compuesta |
| `capability_id` | uuid | no | FK→`capability`(id) |
| `origin` | text | no |  |
| `rationale` | text | no |  |
| `score` | numeric(5,4) | sí |  |
| `status` | text | no |  |
| `shortlisted_by` | uuid | sí | FK→`vt_identity`(id) |
| `shortlisted_at` | timestamp with time zone | sí |  |
| `invitable` | boolean | sí | generada |
| `discarded_reason` | text | sí |  |
| `created_by` | uuid | sí | FK→`vt_identity`(id) |
| `created_at` | timestamp with time zone | no |  |
| `updated_at` | timestamp with time zone | no |  |
| `desafio_en_matching` | boolean | no | FK→`challenge`(id, matchable) compuesta |

- `match_candidate_unico`: UNIQUE (challenge_id, capability_id)

### `organization_cobertura`

D10 Territorio · RLS FORCE, 3 política(s) · saltos a `need`: 2 (cualquier FK), 2 (negocio) · 0 UNIQUE, 1 CHECK · **sin clave primaria**

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `organization_id` | uuid | no | FK→`organization`(id) CASCADE |
| `region_codigo` | text | no | FK→`region`(codigo) |
| `comuna_cut` | text | sí | FK→`comuna`(cut) |
| `creada_en` | timestamp with time zone | no |  |

### `project`

D04 Proyectos · RLS FORCE, 1 política(s) · saltos a `need`: 2 (cualquier FK), 2 (negocio) · 0 UNIQUE, 2 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `organization_id` | uuid | no | FK→`organization`(id) |
| `challenge_id` | uuid | sí | FK→`challenge`(id) |
| `created_by` | uuid | no | FK→`vt_identity`(id) |
| `title` | text | no |  |
| `summary` | text | sí |  |
| `status` | text | no |  |
| `started_on` | date | sí |  |
| `deadline` | date | sí |  |
| `closed_at` | timestamp with time zone | sí |  |
| `closure_note` | text | sí |  |
| `created_at` | timestamp with time zone | no |  |
| `updated_at` | timestamp with time zone | no |  |
| `busqueda` | tsvector | sí | generada |

### `region`

D10 Territorio · sin RLS · saltos a `need`: 2 (cualquier FK), 2 (negocio) · 3 UNIQUE, 2 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `codigo` | text | no | PK |
| `nombre` | text | no |  |
| `nombre_corto` | text | no |  |
| `orden` | smallint | no |  |

- `region_nombre_corto_key`: UNIQUE (nombre_corto)
- `region_nombre_key`: UNIQUE (nombre)
- `region_orden_key`: UNIQUE (orden)

### `agreement_project`

D06 Convenios y reuniones · RLS FORCE, 1 política(s) · saltos a `need`: 3 (cualquier FK), 3 (negocio) · 0 UNIQUE, 0 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `agreement_id` | uuid | no | PK · FK→`agreement`(id) CASCADE |
| `project_id` | uuid | no | PK · FK→`project`(id) CASCADE |
| `linked_at` | timestamp with time zone | no |  |

### `capability`

D05 Capacidades y matching · RLS FORCE, 2 política(s) · saltos a `need`: 2 (cualquier FK), 3 (negocio) · 0 UNIQUE, 5 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `organization_id` | uuid | no | FK→`organization`(id) |
| `subject_type` | text | no |  |
| `subject_person_id` | uuid | sí | FK→`person`(id) |
| `subject_unit` | text | sí |  |
| `title` | text | no |  |
| `description` | text | sí |  |
| `taxonomy_id` | uuid | sí | FK→`capability_taxonomy`(id) |
| `validation_status` | text | no |  |
| `validated_at` | timestamp with time zone | sí |  |
| `validated_by` | uuid | sí | FK→`vt_identity`(id) |
| `visibility` | text | no |  |
| `availability` | text | sí |  |
| `created_by` | uuid | sí | FK→`vt_identity`(id) |
| `created_at` | timestamp with time zone | no |  |
| `updated_at` | timestamp with time zone | no |  |
| `busqueda` | tsvector | sí | generada |

### `capability_taxonomy`

D05 Capacidades y matching · sin RLS · saltos a `need`: 3 (cualquier FK), 3 (negocio) · 1 UNIQUE, 1 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `code` | text | no |  |
| `label` | text | no |  |
| `parent_id` | uuid | sí | FK→`capability_taxonomy`(id) |
| `created_at` | timestamp with time zone | no |  |

- `capability_taxonomy_code_key`: UNIQUE (code)

### `collaboration_invitation`

D05 Capacidades y matching · RLS FORCE, 1 política(s) · saltos a `need`: 2 (cualquier FK), 3 (negocio) · 0 UNIQUE, 4 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `organization_id` | uuid | no | FK→`organization`(id) |
| `candidate_id` | uuid | no | FK→`match_candidate`(id, invitable) compuesta |
| `candidate_invitable` | boolean | no | FK→`match_candidate`(id, invitable) compuesta |
| `message` | text | sí |  |
| `status` | text | no |  |
| `sent_by` | uuid | sí | FK→`vt_identity`(id) |
| `sent_at` | timestamp with time zone | no |  |
| `expires_at` | timestamp with time zone | no |  |
| `responded_at` | timestamp with time zone | sí |  |
| `response_note` | text | sí |  |

### `funding_application`

D07 Financiamiento · RLS FORCE, 1 política(s) · saltos a `need`: 2 (cualquier FK), 3 (negocio) · 0 UNIQUE, 5 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `organization_id` | uuid | no | FK→`organization`(id) |
| `call_id` | uuid | no | FK→`funding_call`(id) |
| `project_id` | uuid | sí | FK→`project`(id) |
| `title` | text | no |  |
| `status` | text | no |  |
| `submitted_on` | date | sí |  |
| `submission_ref` | text | sí |  |
| `official_result` | text | sí |  |
| `result_source_url` | text | sí |  |
| `result_verified_on` | date | sí |  |
| `created_by` | uuid | sí | FK→`vt_identity`(id) |
| `created_at` | timestamp with time zone | no |  |
| `updated_at` | timestamp with time zone | no |  |

### `milestone`

D04 Proyectos · RLS FORCE, 1 política(s) · saltos a `need`: 2 (cualquier FK), 3 (negocio) · 0 UNIQUE, 0 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `project_id` | uuid | no | FK→`project`(id) CASCADE |
| `organization_id` | uuid | no | FK→`organization`(id) |
| `title` | text | no |  |
| `planned_on` | date | no |  |
| `met_on` | date | sí |  |
| `created_at` | timestamp with time zone | no |  |

### `project_member`

D04 Proyectos · RLS FORCE, 1 política(s) · saltos a `need`: 3 (cualquier FK), 3 (negocio) · 0 UNIQUE, 1 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `project_id` | uuid | no | PK · FK→`project`(id) CASCADE |
| `membership_id` | uuid | no | PK · FK→`membership`(id) |
| `role` | text | no |  |
| `added_at` | timestamp with time zone | no |  |

### `project_organization`

D04 Proyectos · RLS FORCE, 1 política(s) · saltos a `need`: 2 (cualquier FK), 3 (negocio) · 0 UNIQUE, 1 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `project_id` | uuid | no | PK · FK→`project`(id) CASCADE |
| `organization_id` | uuid | no | PK · FK→`organization`(id) |
| `role` | text | no |  |
| `added_at` | timestamp with time zone | no |  |

### `project_risk`

D04 Proyectos · RLS FORCE, 1 política(s) · saltos a `need`: 2 (cualquier FK), 3 (negocio) · 0 UNIQUE, 3 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `project_id` | uuid | no | FK→`project`(id) CASCADE |
| `organization_id` | uuid | no | FK→`organization`(id) |
| `description` | text | no |  |
| `likelihood` | text | no |  |
| `impact` | text | no |  |
| `mitigation` | text | sí |  |
| `status` | text | no |  |
| `created_at` | timestamp with time zone | no |  |

### `agreement`

D06 Convenios y reuniones · RLS FORCE, 1 política(s) · saltos a `need`: 2 (cualquier FK), 4 (negocio) · 0 UNIQUE, 5 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `organization_id` | uuid | no | FK→`organization`(id) |
| `title` | text | no |  |
| `kind` | text | no |  |
| `summary` | text | sí |  |
| `signed_on` | date | sí |  |
| `valid_from` | date | sí |  |
| `valid_until` | date | sí |  |
| `status` | text | no |  |
| `terminated_on` | date | sí |  |
| `termination_note` | text | sí |  |
| `created_by` | uuid | sí | FK→`vt_identity`(id) |
| `created_at` | timestamp with time zone | no |  |
| `updated_at` | timestamp with time zone | no |  |
| `busqueda` | tsvector | sí | generada |

### `funding_application_party`

D07 Financiamiento · RLS FORCE, 1 política(s) · saltos a `need`: 2 (cualquier FK), 4 (negocio) · 0 UNIQUE, 1 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `application_id` | uuid | no | PK · FK→`funding_application`(id) CASCADE |
| `organization_id` | uuid | no | PK · FK→`organization`(id) |
| `role` | text | no | PK |
| `added_at` | timestamp with time zone | no |  |

### `funding_call`

D07 Financiamiento · sin RLS · saltos a `need`: 2 (cualquier FK), 4 (negocio) · 1 UNIQUE, 4 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `instrument_id` | uuid | no | FK→`funding_instrument`(id) |
| `name` | text | no |  |
| `opens_on` | date | sí |  |
| `closes_on` | date | sí |  |
| `amount_max` | numeric(14,2) | sí |  |
| `currency` | text | no |  |
| `official_url` | text | no |  |
| `verified_on` | date | no |  |
| `created_at` | timestamp with time zone | no |  |
| `verified_by` | uuid | sí | FK→`vt_identity`(id) |

- `funding_call_unico`: UNIQUE (instrument_id, name)

### `membership`

D01 Identidad y tenencia · RLS FORCE, 7 política(s) · saltos a `need`: 2 (cualquier FK), 4 (negocio) · 2 UNIQUE, 3 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `vt_identity_id` | uuid | no | FK→`vt_identity`(id) |
| `organization_id` | uuid | no | FK→`organization`(id) |
| `role` | text | no |  |
| `status` | text | no |  |
| `valid_from` | timestamp with time zone | no |  |
| `valid_until` | timestamp with time zone | sí |  |
| `last_organization_id` | uuid | sí | FK→`organization`(id) |
| `last_used_at` | timestamp with time zone | sí |  |

- `membership_puesto`: UNIQUE (id, organization_id, role)
- `membership_unique`: UNIQUE (vt_identity_id, organization_id, role)

### `agreement_organization`

D06 Convenios y reuniones · RLS FORCE, 1 política(s) · saltos a `need`: 2 (cualquier FK), 5 (negocio) · 0 UNIQUE, 1 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `agreement_id` | uuid | no | PK · FK→`agreement`(id) CASCADE |
| `organization_id` | uuid | no | PK · FK→`organization`(id) |
| `role` | text | no |  |
| `added_at` | timestamp with time zone | no |  |

### `funding_instrument`

D07 Financiamiento · sin RLS · saltos a `need`: 2 (cualquier FK), 5 (negocio) · 1 UNIQUE, 2 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `source_id` | uuid | no | FK→`funding_source`(id) |
| `name` | text | no |  |
| `description` | text | sí |  |
| `official_url` | text | no |  |
| `verified_on` | date | no |  |
| `created_at` | timestamp with time zone | no |  |
| `verified_by` | uuid | sí | FK→`vt_identity`(id) |

- `funding_instrument_unico`: UNIQUE (source_id, name)

### `funding_prescreen`

D07 Financiamiento · RLS FORCE, 1 política(s) · saltos a `need`: 2 (cualquier FK), 5 (negocio) · 0 UNIQUE, 4 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `organization_id` | uuid | no | FK→`organization`(id) |
| `call_id` | uuid | no | FK→`funding_call`(id) |
| `subject_type` | text | no |  |
| `subject_id` | uuid | no |  |
| `origin` | text | no |  |
| `outcome` | text | no |  |
| `rationale` | text | no |  |
| `created_by` | uuid | sí | FK→`vt_identity`(id) |
| `created_at` | timestamp with time zone | no |  |

### `internship_assignment`

D08 Formación y prácticas · RLS FORCE, 1 política(s) · saltos a `need`: 3 (cualquier FK), 5 (negocio) · 1 UNIQUE, 4 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `application_id` | uuid | no | FK→`internship_application`(id, assignable) compuesta |
| `application_assignable` | boolean | no | FK→`internship_application`(id, assignable) compuesta |
| `tutor_membership_id` | uuid | sí | FK→`membership`(id) |
| `starts_on` | date | no |  |
| `ends_on` | date | sí |  |
| `status` | text | no |  |
| `closing_note` | text | sí |  |
| `created_at` | timestamp with time zone | no |  |
| `updated_at` | timestamp with time zone | no |  |

- `internship_assignment_unica`: UNIQUE (application_id)

### `meeting_agreement`

D06 Convenios y reuniones · RLS FORCE, 1 política(s) · saltos a `need`: 2 (cualquier FK), 5 (negocio) · 0 UNIQUE, 3 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `organization_id` | uuid | no | FK→`organization`(id) |
| `meeting_id` | uuid | no | FK→`meeting`(id) CASCADE |
| `description` | text | no |  |
| `assignee_membership_id` | uuid | sí | FK→`membership`(id) |
| `due_on` | date | sí |  |
| `status` | text | no |  |
| `completed_at` | timestamp with time zone | sí |  |
| `completion_note` | text | sí |  |
| `created_by` | uuid | sí | FK→`vt_identity`(id) |
| `created_at` | timestamp with time zone | no |  |
| `updated_at` | timestamp with time zone | no |  |

### `meeting_participant`

D06 Convenios y reuniones · RLS FORCE, 1 política(s) · saltos a `need`: 3 (cualquier FK), 5 (negocio) · 1 UNIQUE, 2 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `meeting_id` | uuid | no | FK→`meeting`(id) CASCADE |
| `membership_id` | uuid | sí | FK→`membership`(id) |
| `external_label` | text | sí |  |
| `role` | text | no |  |
| `attended` | boolean | no |  |
| `added_at` | timestamp with time zone | no |  |

- `meeting_participant_unico`: UNIQUE (meeting_id, membership_id)

### `membership_substitution`

D01 Identidad y tenencia · RLS FORCE, 1 política(s) · saltos a `need`: 2 (cualquier FK), 5 (negocio) · 0 UNIQUE, 2 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `organization_id` | uuid | no | FK→`organization`(id) · FK→`membership`(id, organization_id, role) compuesta · FK→`membership`(id, organization_id, role) compuesta |
| `outgoing_membership_id` | uuid | no | FK→`membership`(id, organization_id, role) compuesta |
| `successor_membership_id` | uuid | no | FK→`membership`(id, organization_id, role) compuesta |
| `role` | text | no | FK→`membership`(id, organization_id, role) compuesta · FK→`membership`(id, organization_id, role) compuesta |
| `reason` | text | no |  |
| `performed_by` | uuid | sí | FK→`vt_identity`(id) |
| `performed_at` | timestamp with time zone | no |  |
| `vigente` | boolean | no |  |

### `vt_session`

D02 Sesión y acceso · sin RLS · saltos a `need`: 2 (cualquier FK), 5 (negocio) · 1 UNIQUE, 2 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `sid_hash` | text | no |  |
| `vt_identity_id` | uuid | no | FK→`vt_identity`(id) |
| `active_membership_id` | uuid | sí | FK→`membership`(id) · FK→`membership`(id, organization_id) compuesta |
| `organization_id` | uuid | sí | FK→`membership`(id, organization_id) compuesta · FK→`organization`(id) |
| `connection` | text | sí |  |
| `created_at` | timestamp with time zone | no |  |
| `last_seen_at` | timestamp with time zone | no |  |
| `idle_expires_at` | timestamp with time zone | no |  |
| `absolute_expires_at` | timestamp with time zone | no |  |
| `revoked_at` | timestamp with time zone | sí |  |
| `revoked_reason` | text | sí |  |

- `vt_session_sid_hash_key`: UNIQUE (sid_hash)

### `funding_prescreen_criterion`

D07 Financiamiento · RLS FORCE, 1 política(s) · saltos a `need`: 3 (cualquier FK), 6 (negocio) · 0 UNIQUE, 2 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `prescreen_id` | uuid | no | FK→`funding_prescreen`(id) CASCADE |
| `label` | text | no |  |
| `status` | text | no |  |
| `note` | text | sí |  |

### `funding_source`

D07 Financiamiento · sin RLS · saltos a `need`: 2 (cualquier FK), 6 (negocio) · 1 UNIQUE, 3 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `name` | text | no |  |
| `kind` | text | no |  |
| `official_url` | text | no |  |
| `verified_on` | date | no |  |
| `verified_by` | uuid | sí | FK→`vt_identity`(id) |
| `created_at` | timestamp with time zone | no |  |

- `funding_source_name_key`: UNIQUE (name)

### `internship_application`

D08 Formación y prácticas · RLS FORCE, 1 política(s) · saltos a `need`: 2 (cualquier FK), 6 (negocio) · 1 UNIQUE, 3 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `opportunity_id` | uuid | no | FK→`internship_opportunity`(id) CASCADE |
| `applicant_person_id` | uuid | no | FK→`person`(id) |
| `applicant_organization_id` | uuid | no | FK→`organization`(id) |
| `registered_by` | uuid | sí | FK→`vt_identity`(id) |
| `motivation` | text | sí |  |
| `status` | text | no |  |
| `selected_by` | uuid | sí | FK→`vt_identity`(id) |
| `selected_at` | timestamp with time zone | sí |  |
| `assignable` | boolean | sí | generada |
| `rejected_reason` | text | sí |  |
| `created_at` | timestamp with time zone | no |  |
| `updated_at` | timestamp with time zone | no |  |

- `internship_application_unica`: UNIQUE (opportunity_id, applicant_person_id)

### `internship_checkpoint`

D08 Formación y prácticas · RLS FORCE, 1 política(s) · saltos a `need`: 2 (cualquier FK), 6 (negocio) · 0 UNIQUE, 3 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `assignment_id` | uuid | no | FK→`internship_assignment`(id) CASCADE |
| `occurred_on` | date | no |  |
| `kind` | text | no |  |
| `summary` | text | no |  |
| `score` | integer | sí |  |
| `author` | uuid | sí | FK→`vt_identity`(id) |
| `created_at` | timestamp with time zone | no |  |

### `meeting`

D06 Convenios y reuniones · RLS FORCE, 1 política(s) · saltos a `need`: 2 (cualquier FK), 6 (negocio) · 0 UNIQUE, 4 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `organization_id` | uuid | no | FK→`organization`(id) |
| `title` | text | no |  |
| `held_at` | timestamp with time zone | no |  |
| `modality` | text | no |  |
| `place` | text | sí |  |
| `subject_type` | text | sí |  |
| `subject_id` | uuid | sí |  |
| `visibility` | text | no |  |
| `created_by` | uuid | sí | FK→`vt_identity`(id) |
| `created_at` | timestamp with time zone | no |  |
| `updated_at` | timestamp with time zone | no |  |

### `internship_opportunity`

D08 Formación y prácticas · RLS FORCE, 2 política(s) · saltos a `need`: 2 (cualquier FK), 7 (negocio) · 0 UNIQUE, 7 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `organization_id` | uuid | no | FK→`organization`(id) |
| `kind` | text | no |  |
| `title` | text | no |  |
| `description` | text | sí |  |
| `subject_type` | text | sí |  |
| `subject_id` | uuid | sí |  |
| `vacancies` | integer | no |  |
| `starts_on` | date | sí |  |
| `ends_on` | date | sí |  |
| `applications_close_on` | date | sí |  |
| `status` | text | no |  |
| `created_by` | uuid | sí | FK→`vt_identity`(id) |
| `created_at` | timestamp with time zone | no |  |
| `updated_at` | timestamp with time zone | no |  |
| `busqueda` | tsvector | sí | generada |

### `meeting_minutes`

D06 Convenios y reuniones · RLS FORCE, 1 política(s) · saltos a `need`: 2 (cualquier FK), 7 (negocio) · 1 UNIQUE, 2 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `meeting_id` | uuid | no | FK→`meeting`(id) CASCADE |
| `version` | integer | no |  |
| `content` | text | no |  |
| `author` | uuid | sí | FK→`vt_identity`(id) |
| `created_at` | timestamp with time zone | no |  |

- `meeting_minutes_unica`: UNIQUE (meeting_id, version)

### `internship_requirement`

D08 Formación y prácticas · RLS FORCE, 1 política(s) · saltos a `need`: 3 (cualquier FK), 8 (negocio) · 0 UNIQUE, 1 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `opportunity_id` | uuid | no | FK→`internship_opportunity`(id) CASCADE |
| `label` | text | no |  |
| `mandatory` | boolean | no |  |

### `organization`

D01 Identidad y tenencia · sin RLS · saltos a `need`: 1 (cualquier FK), — (negocio) · 0 UNIQUE, 7 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `legal_name` | text | no |  |
| `kind` | text | no |  |
| `ecosystem_id` | uuid | sí |  |
| `created_at` | timestamp with time zone | no |  |
| `busqueda` | tsvector | sí | generada |
| `abbreviation` | text | sí |  |
| `region` | text | sí |  |
| `email` | text | sí |  |
| `website` | text | sí |  |
| `description` | text | sí |  |
| `updated_at` | timestamp with time zone | no |  |
| `comuna_cut` | text | sí | FK→`comuna`(cut) |

### `vt_identity`

D01 Identidad y tenencia · sin RLS · saltos a `need`: 1 (cualquier FK), — (negocio) · 1 UNIQUE, 0 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `person_id` | uuid | no | FK→`person`(id) |
| `created_at` | timestamp with time zone | no |  |

- `vt_identity_person_id_key`: UNIQUE (person_id)

### `ai_interaction`

D11 IA y origen del dato · RLS FORCE, 1 política(s) · saltos a `need`: 2 (cualquier FK), — (negocio) · 0 UNIQUE, 4 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `organization_id` | uuid | no | FK→`organization`(id) |
| `requested_by` | uuid | sí | FK→`vt_identity`(id) |
| `purpose` | text | no |  |
| `subject_type` | text | no |  |
| `subject_id` | uuid | sí |  |
| `provider` | text | no |  |
| `model` | text | no |  |
| `outcome` | text | no |  |
| `prompt_tokens` | integer | sí |  |
| `output_tokens` | integer | sí |  |
| `total_tokens` | integer | sí |  |
| `latency_ms` | integer | sí |  |
| `created_at` | timestamp with time zone | no |  |
| `agent_code` | text | sí | FK→`ai_agent`(code) |
| `prompt_version` | text | sí |  |

### `audit_event`

D12 Plataforma · RLS FORCE, 1 política(s) · saltos a `need`: 2 (cualquier FK), — (negocio) · 0 UNIQUE, 1 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | bigint | no | PK |
| `organization_id` | uuid | no | FK→`organization`(id) |
| `actor_identity` | uuid | sí | FK→`vt_identity`(id) |
| `event_type` | text | no |  |
| `subject_type` | text | sí |  |
| `subject_id` | uuid | sí |  |
| `performed_by_ai` | boolean | no |  |
| `detail` | jsonb | no |  |
| `correlation_id` | text | sí |  |
| `occurred_at` | timestamp with time zone | no |  |

### `auth_event`

D02 Sesión y acceso · sin RLS · saltos a `need`: 2 (cualquier FK), — (negocio) · 0 UNIQUE, 2 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | bigint | no | PK |
| `event_type` | text | no |  |
| `vt_identity_id` | uuid | sí | FK→`vt_identity`(id) |
| `connection` | text | sí |  |
| `outcome_code` | text | sí |  |
| `correlation_id` | text | sí |  |
| `occurred_at` | timestamp with time zone | no |  |
| `actor_identity` | uuid | sí | FK→`vt_identity`(id) |

### `authentication_identity`

D01 Identidad y tenencia · sin RLS · saltos a `need`: 2 (cualquier FK), — (negocio) · 1 UNIQUE, 0 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `vt_identity_id` | uuid | no | FK→`vt_identity`(id) |
| `provider` | text | no |  |
| `subject` | text | no |  |
| `email` | text | sí |  |
| `email_verified` | boolean | no |  |
| `linked_at` | timestamp with time zone | no |  |
| `connection` | text | sí |  |
| `last_authenticated_at` | timestamp with time zone | sí |  |

- `authentication_identity_provider_subject_key`: UNIQUE (provider, subject)

### `field_origin`

D11 IA y origen del dato · RLS FORCE, 1 política(s) · saltos a `need`: 2 (cualquier FK), — (negocio) · 0 UNIQUE, 3 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `organization_id` | uuid | no | PK · FK→`organization`(id) |
| `subject_type` | text | no | PK |
| `subject_id` | uuid | no | PK |
| `field` | text | no | PK |
| `origin` | text | no |  |
| `decided_by` | uuid | sí | FK→`vt_identity`(id) |
| `decided_at` | timestamp with time zone | no |  |

### `idempotency_record`

D12 Plataforma · RLS FORCE, 1 política(s) · saltos a `need`: 2 (cualquier FK), — (negocio) · 0 UNIQUE, 3 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `organization_id` | uuid | no | PK · FK→`organization`(id) |
| `key` | text | no | PK |
| `endpoint` | text | no | PK |
| `request_hash` | text | no |  |
| `status_code` | integer | sí |  |
| `response_body` | jsonb | sí |  |
| `created_at` | timestamp with time zone | no |  |
| `expires_at` | timestamp with time zone | no |  |

### `identity_link_request`

D02 Sesión y acceso · sin RLS · saltos a `need`: 2 (cualquier FK), — (negocio) · 1 UNIQUE, 2 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `provider` | text | no |  |
| `subject` | text | no |  |
| `connection` | text | sí |  |
| `email` | text | sí |  |
| `email_verified` | boolean | no |  |
| `candidate_vt_identity_id` | uuid | sí | FK→`vt_identity`(id) |
| `reason` | text | no |  |
| `status` | text | no |  |
| `requested_at` | timestamp with time zone | no |  |
| `resolved_at` | timestamp with time zone | sí |  |
| `resolved_by` | uuid | sí | FK→`vt_identity`(id) |

- `identity_link_request_unica_pendiente`: UNIQUE (provider, subject, status)

### `indicator_definition`

D09 Conocimiento e indicadores · sin RLS · saltos a `need`: 2 (cualquier FK), — (negocio) · 1 UNIQUE, 5 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `code` | text | no |  |
| `name` | text | no |  |
| `description` | text | sí |  |
| `formula_numerator` | text | sí |  |
| `formula_denominator` | text | sí |  |
| `exclusions` | text | sí |  |
| `window_label` | text | sí |  |
| `freshness_hours` | integer | sí |  |
| `unit` | text | no |  |
| `scope_level` | text | no |  |
| `source_ref` | text | sí |  |
| `status` | text | no |  |
| `signed_by` | uuid | sí | FK→`vt_identity`(id) |
| `signed_at` | timestamp with time zone | sí |  |
| `created_at` | timestamp with time zone | no |  |
| `updated_at` | timestamp with time zone | no |  |

- `indicator_definition_code_key`: UNIQUE (code)

### `indicator_measurement`

D09 Conocimiento e indicadores · RLS FORCE, 3 política(s) · saltos a `need`: 2 (cualquier FK), — (negocio) · 1 UNIQUE, 5 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `definition_id` | uuid | no | FK→`indicator_definition`(id, scope_level) compuesta |
| `scope_level` | text | no | FK→`indicator_definition`(id, scope_level) compuesta |
| `organization_id` | uuid | sí | FK→`organization`(id) |
| `period_start` | date | no |  |
| `period_end` | date | no |  |
| `value` | numeric | no |  |
| `denominator` | numeric | sí |  |
| `sample_size` | integer | sí |  |
| `source` | text | no |  |
| `computed_at` | timestamp with time zone | no |  |
| `created_by` | uuid | sí | FK→`vt_identity`(id) |
| `created_at` | timestamp with time zone | no |  |

- `indicator_measurement_unica`: UNIQUE (definition_id, organization_id, period_start, period_end)

### `knowledge_asset`

D09 Conocimiento e indicadores · RLS FORCE, 2 política(s) · saltos a `need`: 2 (cualquier FK), — (negocio) · 0 UNIQUE, 10 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `organization_id` | uuid | no | FK→`organization`(id) |
| `kind` | text | no |  |
| `title` | text | no |  |
| `summary` | text | sí |  |
| `visibility` | text | no |  |
| `status` | text | no |  |
| `topics` | text[] | no |  |
| `source_type` | text | sí |  |
| `source_id` | uuid | sí |  |
| `source_note` | text | sí |  |
| `published_at` | timestamp with time zone | sí |  |
| `published_by` | uuid | sí | FK→`vt_identity`(id) |
| `publication_rationale` | text | sí |  |
| `retired_at` | timestamp with time zone | sí |  |
| `retired_reason` | text | sí |  |
| `created_by` | uuid | sí | FK→`vt_identity`(id) |
| `created_at` | timestamp with time zone | no |  |
| `updated_at` | timestamp with time zone | no |  |
| `busqueda` | tsvector | sí | generada |

### `knowledge_lesson`

D09 Conocimiento e indicadores · RLS FORCE, 1 política(s) · saltos a `need`: 2 (cualquier FK), — (negocio) · 0 UNIQUE, 1 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `asset_id` | uuid | no | FK→`knowledge_asset`(id) CASCADE |
| `statement` | text | no |  |
| `context` | text | sí |  |
| `recorded_by` | uuid | sí | FK→`vt_identity`(id) |
| `recorded_at` | timestamp with time zone | no |  |

### `membership_pendiente`

D01 Identidad y tenencia · sin RLS · saltos a `need`: 2 (cualquier FK), — (negocio) · 0 UNIQUE, 3 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `organization_id` | uuid | no | FK→`organization`(id) |
| `email` | text | no |  |
| `role` | text | no |  |
| `invitada_por` | uuid | no | FK→`vt_identity`(id) |
| `creada_en` | timestamp with time zone | no |  |
| `concedida_a` | uuid | sí | FK→`vt_identity`(id) |
| `concedida_en` | timestamp with time zone | sí |  |

### `person`

D01 Identidad y tenencia · sin RLS · saltos a `need`: 2 (cualquier FK), — (negocio) · 0 UNIQUE, 0 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `full_name` | text | no |  |
| `created_at` | timestamp with time zone | no |  |
| `deactivated_at` | timestamp with time zone | sí |  |

### `platform_admin`

D01 Identidad y tenencia · sin RLS · saltos a `need`: 2 (cualquier FK), — (negocio) · 0 UNIQUE, 3 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `vt_identity_id` | uuid | no | PK · FK→`vt_identity`(id) |
| `granted_at` | timestamp with time zone | no |  |
| `granted_by` | uuid | sí | FK→`vt_identity`(id) |
| `origen` | text | sí |  |

### `platform_admin_pendiente`

D01 Identidad y tenencia · sin RLS · saltos a `need`: 2 (cualquier FK), — (negocio) · 0 UNIQUE, 2 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `email` | text | no | PK |
| `creado_en` | timestamp with time zone | no |  |
| `concedida_a` | uuid | sí | FK→`vt_identity`(id) |
| `concedida_en` | timestamp with time zone | sí |  |
| `registrada_por` | uuid | sí | FK→`vt_identity`(id) |

### `privacy_request`

D12 Plataforma · sin RLS · saltos a `need`: 2 (cualquier FK), — (negocio) · 0 UNIQUE, 5 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `vt_identity_id` | uuid | sí | FK→`vt_identity`(id) |
| `nombre_o_correo_declarado` | text | sí |  |
| `derecho` | text | no |  |
| `canal` | text | no |  |
| `estado` | text | no |  |
| `solicitada_en` | timestamp with time zone | no |  |
| `respondida_en` | timestamp with time zone | sí |  |
| `responder_antes_de` | timestamp with time zone | sí |  |
| `correlation_id` | text | sí |  |
| `detalle` | jsonb | no |  |

### `role_grant`

D01 Identidad y tenencia · sin RLS · saltos a `need`: 2 (cualquier FK), — (negocio) · 1 UNIQUE, 4 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `vt_identity_id` | uuid | no | FK→`vt_identity`(id) |
| `role` | text | no |  |
| `scope_type` | text | no |  |
| `scope_id` | uuid | sí |  |
| `effect` | text | no |  |
| `valid_from` | timestamp with time zone | no |  |
| `valid_until` | timestamp with time zone | sí |  |
| `status` | text | no |  |
| `granted_by` | uuid | sí | FK→`vt_identity`(id) |
| `reason` | text | sí |  |
| `created_at` | timestamp with time zone | no |  |

- `role_grant_unico`: UNIQUE (vt_identity_id, role, scope_type, scope_id, effect)

### `security_incident`

D12 Plataforma · sin RLS · saltos a `need`: 2 (cualquier FK), — (negocio) · 0 UNIQUE, 9 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `detected_at` | timestamp with time zone | no |  |
| `severity` | text | no |  |
| `title` | text | no |  |
| `scope` | text | no |  |
| `impact` | text | no |  |
| `actions` | text | no |  |
| `affected_organizations` | uuid[] | no |  |
| `status` | text | no |  |
| `closed_at` | timestamp with time zone | sí |  |
| `closure_note` | text | sí |  |
| `reported_by` | uuid | no | FK→`vt_identity`(id) |
| `created_at` | timestamp with time zone | no |  |
| `updated_at` | timestamp with time zone | no |  |
| `decision_de_notificar` | text | no |  |
| `notificada_agencia_en` | timestamp with time zone | sí |  |
| `notificados_titulares_en` | timestamp with time zone | sí |  |
| `notificar_antes_de` | timestamp with time zone | sí |  |
| `motivo_de_la_decision` | text | sí |  |

### `session`

D02 Sesión y acceso · sin RLS · saltos a `need`: 2 (cualquier FK), — (negocio) · 0 UNIQUE, 0 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `sid` | uuid | no | PK |
| `vt_identity_id` | uuid | no | FK→`vt_identity`(id) |
| `organization_id` | uuid | sí |  |
| `membership_id` | uuid | sí |  |
| `role` | text | sí |  |
| `created_at` | timestamp with time zone | no |  |
| `expires_at` | timestamp with time zone | no |  |
| `last_seen_at` | timestamp with time zone | sí |  |

### `training_enrollment`

D08 Formación y prácticas · RLS FORCE, 1 política(s) · saltos a `need`: 2 (cualquier FK), — (negocio) · 0 UNIQUE, 4 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `offer_id` | uuid | no | FK→`training_offer`(id) CASCADE |
| `organization_id` | uuid | no | FK→`organization`(id) |
| `person_label` | text | no |  |
| `person_id` | uuid | sí | FK→`person`(id) |
| `status` | text | no |  |
| `completed_on` | date | sí |  |
| `result` | text | sí |  |
| `result_note` | text | sí |  |
| `created_by` | uuid | sí | FK→`vt_identity`(id) |
| `created_at` | timestamp with time zone | no |  |
| `updated_at` | timestamp with time zone | no |  |

### `training_gap`

D08 Formación y prácticas · RLS FORCE, 2 política(s) · saltos a `need`: 2 (cualquier FK), — (negocio) · 1 UNIQUE, 8 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `organization_id` | uuid | no | FK→`organization`(id) |
| `title` | text | no |  |
| `description` | text | sí |  |
| `scope_type` | text | no |  |
| `scope_organization_id` | uuid | sí | FK→`organization`(id) |
| `scope_label` | text | sí |  |
| `headcount` | integer | no |  |
| `priority` | text | no |  |
| `visibility` | text | no |  |
| `status` | text | no |  |
| `clusterable` | boolean | sí | generada |
| `created_by` | uuid | sí | FK→`vt_identity`(id) |
| `created_at` | timestamp with time zone | no |  |
| `updated_at` | timestamp with time zone | no |  |

- `training_gap_agrupable_uk`: UNIQUE (id, clusterable)

### `training_gap_cluster`

D08 Formación y prácticas · RLS FORCE, 1 política(s) · saltos a `need`: 2 (cualquier FK), — (negocio) · 0 UNIQUE, 1 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `organization_id` | uuid | no | FK→`organization`(id) |
| `title` | text | no |  |
| `rationale` | text | sí |  |
| `created_by` | uuid | sí | FK→`vt_identity`(id) |
| `created_at` | timestamp with time zone | no |  |

### `training_offer`

D08 Formación y prácticas · RLS FORCE, 2 política(s) · saltos a `need`: 2 (cualquier FK), — (negocio) · 0 UNIQUE, 6 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `organization_id` | uuid | no | FK→`organization`(id) |
| `title` | text | no |  |
| `description` | text | sí |  |
| `modality` | text | no |  |
| `hours` | integer | sí |  |
| `level` | text | sí |  |
| `starts_on` | date | sí |  |
| `ends_on` | date | sí |  |
| `visibility` | text | no |  |
| `status` | text | no |  |
| `created_by` | uuid | sí | FK→`vt_identity`(id) |
| `created_at` | timestamp with time zone | no |  |
| `updated_at` | timestamp with time zone | no |  |
| `busqueda` | tsvector | sí | generada |

### `unit`

D01 Identidad y tenencia · RLS FORCE, 1 política(s) · saltos a `need`: 2 (cualquier FK), — (negocio) · 1 UNIQUE, 5 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `id` | uuid | no | PK |
| `organization_id` | uuid | no | FK→`organization`(id) · FK→`unit`(id, organization_id) compuesta |
| `parent_id` | uuid | sí | FK→`unit`(id, organization_id) compuesta |
| `name` | text | no |  |
| `depth` | integer | no |  |
| `status` | text | no |  |
| `created_by` | uuid | sí | FK→`vt_identity`(id) |
| `created_at` | timestamp with time zone | no |  |

- `unit_id_por_organizacion`: UNIQUE (id, organization_id)

### `ai_agent`

D11 IA y origen del dato · sin RLS · saltos a `need`: 3 (cualquier FK), — (negocio) · 0 UNIQUE, 5 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `code` | text | no | PK |
| `name` | text | no |  |
| `purpose` | text | no |  |
| `enabled` | boolean | no |  |
| `provider` | text | sí |  |
| `model` | text | sí |  |
| `hitl_level` | text | no |  |
| `prompt_version` | text | sí |  |
| `created_at` | timestamp with time zone | no |  |

### `training_gap_cluster_member`

D08 Formación y prácticas · RLS FORCE, 3 política(s) · saltos a `need`: 3 (cualquier FK), — (negocio) · 0 UNIQUE, 1 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `cluster_id` | uuid | no | PK · FK→`training_gap_cluster`(id) CASCADE |
| `gap_id` | uuid | no | PK · FK→`training_gap`(id, clusterable) compuesta |
| `gap_clusterable` | boolean | no | FK→`training_gap`(id, clusterable) compuesta |
| `added_at` | timestamp with time zone | no |  |

### `training_offer_gap`

D08 Formación y prácticas · RLS FORCE, 1 política(s) · saltos a `need`: 3 (cualquier FK), — (negocio) · 0 UNIQUE, 0 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `offer_id` | uuid | no | PK · FK→`training_offer`(id) CASCADE |
| `gap_id` | uuid | no | PK · FK→`training_gap`(id) CASCADE |
| `linked_at` | timestamp with time zone | no |  |

### `auth_transaction`

D02 Sesión y acceso · sin RLS · saltos a `need`: — (cualquier FK), — (negocio) · 0 UNIQUE, 0 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `state_hash` | text | no | PK |
| `code_verifier` | text | no |  |
| `nonce_hash` | text | no |  |
| `connection` | text | sí |  |
| `redirect_to` | text | sí |  |
| `created_at` | timestamp with time zone | no |  |
| `expires_at` | timestamp with time zone | no |  |
| `consumed_at` | timestamp with time zone | sí |  |

### `rate_limit_counter`

D12 Plataforma · sin RLS · saltos a `need`: — (cualquier FK), — (negocio) · 0 UNIQUE, 2 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `bucket` | text | no | PK |
| `subject` | text | no | PK |
| `window_start` | timestamp with time zone | no | PK |
| `hits` | integer | no |  |

### `schema_migration`

D12 Plataforma · sin RLS · saltos a `need`: — (cualquier FK), — (negocio) · 0 UNIQUE, 0 CHECK

| Columna | Tipo | Nulable | Claves |
|---|---|---|---|
| `nombre` | text | no | PK |
| `sello` | text | no |  |
| `aplicada_en` | timestamp with time zone | no |  |
