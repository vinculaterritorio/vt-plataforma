# MR real — esquema relacional físico, tabla por tabla

> **GENERADO — no editar a mano.** `node docs/datos/MODELO_REAL_2026-10-02/generar.mjs`.
> Base medida: `vt` en el contenedor local `vt_postgres` (socket local, PostgreSQL 18.6, sesión de sólo lectura = on), el 02-10-2026.
> Catálogo: `docs/architecture/generated/` (`pnpm docs:inventario`). Producción **no** se consultó.

Orden: saltos de clave foránea desde `need`, luego alfabético. Cada tabla trae columnas, claves, restricciones, RLS y filas medidas.

**Denominador:** 73 tablas · 675 columnas · 159 claves foráneas · 209 CHECK · 48 con RLS (48 con FORCE) · 65 políticas · 11 triggers · 3 vistas.

## `need`

Saltos desde `need`: 0 · clúster D03 · **10 filas** · 4 índices · RLS: ENABLE + FORCE · `need_tenant_isolation` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `organization_id` | uuid | no |  |
| `created_by` | uuid | no |  |
| `title` | text | no |  |
| `description` | text | no | `''::text` |
| `original_text` | text | sí |  |
| `territory` | text | sí |  |
| `status` | text | no | `'draft'::text` |
| `visibility` | text | no | `'private'::text` |
| `created_at` | timestamp with time zone | no | `now()` |
| `updated_at` | timestamp with time zone | no | `now()` |
| `busqueda` | tsvector | sí | `to_tsvector('spanish'::regconfig, translate(((COALESCE(title, ''::text) \|\| ' '::text) \|…` |
| `version` | integer | no | `0` |
| `commune_cut` | text | sí |  |

- **PK:** `(id)`
- **Únicas:** `need_id_org_unica` (id, organization_id)
- **FK salientes:**
  - `need_commune_cut_fkey`: (commune_cut) REFERENCES comuna(cut) ON DELETE SET NULL
  - `need_created_by_fkey`: (created_by) REFERENCES vt_identity(id)
  - `need_organization_id_fkey`: (organization_id) REFERENCES organization(id)
- **FK entrantes (3):** `ai_suggestion.need_id,organization_id`, `challenge.need_id`, `file_asset.need_id`
- **CHECK (2):**
  - `need_status_check`: `((status = ANY (ARRAY['draft'::text, 'structured'::text, 'converted'::text, 'archived'::text])))`
  - `need_visibility_check`: `((visibility = ANY (ARRAY['private'::text, 'ecosystem'::text, 'public'::text])))`
- **Políticas:**
  - `need_tenant_isolation` (ALL) USING `(organization_id = vt_current_org())` WITH CHECK `(organization_id = vt_current_org())`
- **Privilegios de `vt_app_runtime`:** DELETE,INSERT,SELECT,UPDATE

## `ai_suggestion`

Saltos desde `need`: 1 · clúster D11 · **21 filas** · 4 índices · RLS: ENABLE + FORCE · `ai_suggestion_propia` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `organization_id` | uuid | no |  |
| `need_id` | uuid | no |  |
| `ref` | text | no |  |
| `kind` | text | no |  |
| `text` | text | no |  |
| `agent_code` | text | sí |  |
| `created_at` | timestamp with time zone | no | `now()` |

- **PK:** `(id)`
- **Únicas:** `ai_suggestion_ref_unica` (need_id, ref)
- **FK salientes:**
  - `ai_suggestion_need_fk`: (need_id, organization_id) REFERENCES need(id, organization_id) ON DELETE CASCADE
- **Políticas:**
  - `ai_suggestion_propia` (ALL) USING `(organization_id = vt_current_org())` WITH CHECK `(organization_id = vt_current_org())`
- **Privilegios de `vt_app_runtime`:** DELETE,INSERT,SELECT,UPDATE

## `challenge`

Saltos desde `need`: 1 · clúster D03 · **1 filas** · 7 índices · RLS: ENABLE + FORCE · `challenge_tenant_isolation` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `organization_id` | uuid | no |  |
| `need_id` | uuid | sí |  |
| `created_by` | uuid | no |  |
| `title` | text | no |  |
| `objective` | text | sí |  |
| `scope` | text | sí |  |
| `status` | text | no | `'draft'::text` |
| `visibility` | text | no | `'private'::text` |
| `created_at` | timestamp with time zone | no | `now()` |
| `updated_at` | timestamp with time zone | no | `now()` |
| `priority` | text | sí |  |
| `reviewed_by` | uuid | sí |  |
| `reviewed_at` | timestamp with time zone | sí |  |
| `info_request` | text | sí |  |
| `info_requested_at` | timestamp with time zone | sí |  |
| `sent_to_matching_at` | timestamp with time zone | sí |  |
| `closed_at` | timestamp with time zone | sí |  |
| `closed_by` | uuid | sí |  |
| `closure_reason` | text | sí |  |
| `matchable` | boolean | sí | `(status = ANY (ARRAY['published'::text, 'closed'::text]))` |
| `busqueda` | tsvector | sí | `to_tsvector('spanish'::regconfig, translate(((((COALESCE(title, ''::text) \|\| ' '::text) …` |
| `version` | integer | no | `0` |

- **PK:** `(id)`
- **Únicas:** `challenge_id_matchable_uq` (id, matchable) · `challenge_id_organizacion_unico` (id, organization_id)
- **FK salientes:**
  - `challenge_closed_by_fkey`: (closed_by) REFERENCES vt_identity(id)
  - `challenge_created_by_fkey`: (created_by) REFERENCES vt_identity(id)
  - `challenge_need_id_fkey`: (need_id) REFERENCES need(id)
  - `challenge_organization_id_fkey`: (organization_id) REFERENCES organization(id)
  - `challenge_reviewed_by_fkey`: (reviewed_by) REFERENCES vt_identity(id)
- **FK entrantes (4):** `challenge_taxonomy.challenge_id,organization_id`, `match_candidate.challenge_id`, `match_candidate.challenge_id,desafio_en_matching`, `project.challenge_id`
- **CHECK (9):**
  - `challenge_admisible_lleva_revision`: `(((status <> ALL (ARRAY['admissible'::text, 'published'::text])) OR ((reviewed_by IS NOT NULL) AND (reviewed_at IS NOT NULL))))`
  - `challenge_antecedentes_coherentes`: `((((info_request IS NULL) = (info_requested_at IS NULL)) AND ((info_request IS NULL) OR (char_length(btrim(info_request)) >= 10))))`
  - `challenge_cierre_coherente`: `((((status = 'closed'::text) = (closed_at IS NOT NULL)) AND ((closed_at IS NULL) = (closed_by IS NULL)) AND ((closed_at IS NULL) = (closure_reason IS NULL)) AND ((closure_reason IS NULL) OR (char_length(btrim(closure_reason)) >= 10))))`
  - `challenge_matching_sellado`: `((((status <> 'published'::text) OR (sent_to_matching_at IS NOT NULL)) AND ((sent_to_matching_at IS NULL) OR (status = ANY (ARRAY['published'::text, 'closed'::text])))))`
  - `challenge_priority_check`: `(((priority IS NULL) OR (priority = ANY (ARRAY['alta'::text, 'media'::text, 'baja'::text]))))`
  - `challenge_revision_no_es_autorrevision`: `(((reviewed_by IS NULL) OR (reviewed_by <> created_by)))`
  - `challenge_status_check`: `((status = ANY (ARRAY['draft'::text, 'submitted'::text, 'admissible'::text, 'published'::text, 'closed'::text])))`
  - `challenge_visibilidad_sigue_al_estado`: `((((status <> 'published'::text) OR (visibility <> 'private'::text)) AND ((status = ANY (ARRAY['published'::text, 'closed'::text])) OR (visibility = 'private'::text))))`
  - `challenge_visibility_check`: `((visibility = ANY (ARRAY['private'::text, 'ecosystem'::text, 'public'::text])))`
- **Triggers:** `challenge_el_ciclo_lo_manda_el_motor` → `challenge_ciclo_de_vida()`
- **Políticas:**
  - `challenge_tenant_isolation` (ALL) USING `(organization_id = vt_current_org())` WITH CHECK `(organization_id = vt_current_org())`
- **Privilegios de `vt_app_runtime`:** DELETE,INSERT,SELECT,UPDATE

## `comuna`

Saltos desde `need`: 1 · clúster D10 · **346 filas** · 2 índices · RLS: sin RLS

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `cut` | text | no |  |
| `nombre` | text | no |  |
| `region_codigo` | text | no |  |

- **PK:** `(cut)`
- **FK salientes:**
  - `comuna_region_codigo_fkey`: (region_codigo) REFERENCES region(codigo) ON UPDATE CASCADE
- **FK entrantes (3):** `need.commune_cut`, `organization.comuna_cut`, `organization_cobertura.comuna_cut`
- **CHECK (2):**
  - `comuna_cut_check`: `((cut ~ '^[0-9]{5}$'::text))`
  - `comuna_cut_empieza_por_su_region`: `(("left"(cut, 2) = region_codigo))`
- **Privilegios de `vt_app_runtime`:** SELECT

## `file_asset`

Saltos desde `need`: 1 · clúster D12 · **1 filas** · 4 índices · RLS: ENABLE + FORCE · `file_asset_tenant_isolation` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `organization_id` | uuid | no |  |
| `need_id` | uuid | sí |  |
| `uploaded_by` | uuid | no |  |
| `file_name` | text | no |  |
| `mime_type` | text | no |  |
| `size_bytes` | integer | no |  |
| `content` | bytea | no |  |
| `created_at` | timestamp with time zone | no | `now()` |
| `subject_type` | text | sí |  |
| `subject_id` | uuid | sí |  |

- **PK:** `(id)`
- **FK salientes:**
  - `file_asset_need_id_fkey`: (need_id) REFERENCES need(id)
  - `file_asset_organization_id_fkey`: (organization_id) REFERENCES organization(id)
  - `file_asset_uploaded_by_fkey`: (uploaded_by) REFERENCES vt_identity(id)
- **FK entrantes (2):** `deliverable.evidence_file_id`, `funding_application_item.file_id`
- **CHECK (3):**
  - `file_asset_size_bytes_check`: `(((size_bytes > 0) AND (size_bytes <= 10485760)))`
  - `file_asset_subject_type_check`: `(((subject_type IS NULL) OR (subject_type = ANY (ARRAY['meeting'::text, 'project'::text, 'challenge'::text, 'agreement'::text, 'funding_application_item'::text]))))`
  - `file_asset_un_solo_dueno`: `((((need_id IS NOT NULL) AND (subject_type IS NULL) AND (subject_id IS NULL)) OR ((need_id IS NULL) AND (subject_type IS NOT NULL) AND (subject_id IS NOT NULL))))`
- **Políticas:**
  - `file_asset_tenant_isolation` (ALL) USING `(organization_id = vt_current_org())` WITH CHECK `(organization_id = vt_current_org())`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT

## `organization`

Saltos desde `need`: 1 · clúster D01 · **5 filas** · 5 índices · RLS: sin RLS

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `legal_name` | text | no |  |
| `kind` | text | no |  |
| `ecosystem_id` | uuid | sí |  |
| `created_at` | timestamp with time zone | no | `now()` |
| `busqueda` | tsvector | sí | `to_tsvector('spanish'::regconfig, translate(COALESCE(legal_name, ''::text), 'ñÑ'::text, 'n…` |
| `abbreviation` | text | sí |  |
| `region` | text | sí |  |
| `email` | text | sí |  |
| `website` | text | sí |  |
| `description` | text | sí |  |
| `updated_at` | timestamp with time zone | no | `now()` |
| `comuna_cut` | text | sí |  |

- **PK:** `(id)`
- **Únicas:** `organizacion_sigla_unica` (abbreviation) parcial
- **FK salientes:**
  - `organization_comuna_cut_fkey`: (comuna_cut) REFERENCES comuna(cut)
- **FK entrantes (39):** `agreement.organization_id`, `agreement_organization.organization_id`, `ai_interaction.organization_id`, `audit_event.organization_id`, `capability.organization_id`, `challenge.organization_id`, `challenge_taxonomy.organization_id`, `collaboration_invitation.organization_id`, `deliverable.organization_id`, `field_origin.organization_id`, `file_asset.organization_id`, `funding_application.organization_id`, `funding_application_party.organization_id`, `funding_prescreen.organization_id`, `idempotency_record.organization_id`, `indicator_measurement.organization_id`, `internship_application.applicant_organization_id`, `internship_opportunity.organization_id`, `knowledge_asset.organization_id`, `match_candidate.organization_id`, `meeting.organization_id`, `meeting_agreement.organization_id`, `membership.last_organization_id`, `membership.organization_id`, `membership_pendiente.organization_id`, `membership_substitution.organization_id`, `milestone.organization_id`, `need.organization_id`, `organization_cobertura.organization_id`, `project.organization_id`, `project_organization.organization_id`, `project_risk.organization_id`, `training_enrollment.organization_id`, `training_gap.organization_id`, `training_gap.scope_organization_id`, `training_gap_cluster.organization_id`, `training_offer.organization_id`, `unit.organization_id`, `vt_session.organization_id`
- **CHECK (7):**
  - `organization_abbreviation_len`: `(((abbreviation IS NULL) OR ((char_length(abbreviation) >= 1) AND (char_length(abbreviation) <= 32))))`
  - `organization_description_len`: `(((description IS NULL) OR ((char_length(description) >= 1) AND (char_length(description) <= 2000))))`
  - `organization_email_forma`: `(((email IS NULL) OR (email ~~ '%_@_%'::text)))`
  - `organization_email_len`: `(((email IS NULL) OR ((char_length(email) >= 3) AND (char_length(email) <= 254))))`
  - `organization_kind_check`: `((kind = ANY (ARRAY['universidad'::text, 'empresa'::text, 'estado'::text, 'operador'::text])))`
  - `organization_region_len`: `(((region IS NULL) OR ((char_length(region) >= 1) AND (char_length(region) <= 120))))`
  - `organization_website_len`: `(((website IS NULL) OR ((char_length(website) >= 3) AND (char_length(website) <= 400))))`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT,UPDATE

## `vt_identity`

Saltos desde `need`: 1 · clúster D01 · **4 filas** · 2 índices · RLS: sin RLS

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `person_id` | uuid | no |  |
| `created_at` | timestamp with time zone | no | `now()` |

- **PK:** `(id)`
- **Únicas:** `vt_identity_person_id_key` (person_id)
- **FK salientes:**
  - `vt_identity_person_id_fkey`: (person_id) REFERENCES person(id)
- **FK entrantes (57):** `agreement.created_by`, `ai_interaction.requested_by`, `audit_event.actor_identity`, `auth_event.actor_identity`, `auth_event.vt_identity_id`, `authentication_identity.vt_identity_id`, `capability.created_by`, `capability.validated_by`, `challenge.closed_by`, `challenge.created_by`, `challenge.reviewed_by`, `challenge_taxonomy.added_by`, `collaboration_invitation.sent_by`, `field_origin.decided_by`, `file_asset.uploaded_by`, `funding_application.created_by`, `funding_call.verified_by`, `funding_instrument.verified_by`, `funding_prescreen.created_by`, `funding_source.verified_by`, `identity_link_request.candidate_vt_identity_id`, `identity_link_request.resolved_by`, `indicator_definition.signed_by`, `indicator_measurement.created_by`, `internship_application.registered_by`, `internship_application.selected_by`, `internship_checkpoint.author`, `internship_opportunity.created_by`, `knowledge_asset.created_by`, `knowledge_asset.published_by`, `knowledge_lesson.recorded_by`, `match_candidate.created_by`, `match_candidate.shortlisted_by`, `meeting.created_by`, `meeting_agreement.created_by`, `meeting_minutes.author`, `membership.vt_identity_id`, `membership_pendiente.concedida_a`, `membership_pendiente.invitada_por`, `membership_substitution.performed_by`, `need.created_by`, `platform_admin.granted_by`, `platform_admin.vt_identity_id`, `platform_admin_pendiente.concedida_a`, `platform_admin_pendiente.registrada_por`, `privacy_request.vt_identity_id`, `project.created_by`, `role_grant.granted_by`, `role_grant.vt_identity_id`, `security_incident.reported_by`, `session.vt_identity_id`, `training_enrollment.created_by`, `training_gap.created_by`, `training_gap_cluster.created_by`, `training_offer.created_by`, `unit.created_by`, `vt_session.vt_identity_id`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT

## `agreement`

Saltos desde `need`: 2 · clúster D06 · **0 filas** · 4 índices · RLS: ENABLE + FORCE · `agreement_tenant_isolation` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `organization_id` | uuid | no |  |
| `title` | text | no |  |
| `kind` | text | no | `'marco'::text` |
| `summary` | text | sí |  |
| `signed_on` | date | sí |  |
| `valid_from` | date | sí |  |
| `valid_until` | date | sí |  |
| `status` | text | no | `'borrador'::text` |
| `terminated_on` | date | sí |  |
| `termination_note` | text | sí |  |
| `created_by` | uuid | sí |  |
| `created_at` | timestamp with time zone | no | `now()` |
| `updated_at` | timestamp with time zone | no | `now()` |
| `busqueda` | tsvector | sí | `to_tsvector('spanish'::regconfig, translate(((COALESCE(title, ''::text) \|\| ' '::text) \|…` |

- **PK:** `(id)`
- **FK salientes:**
  - `agreement_created_by_fkey`: (created_by) REFERENCES vt_identity(id)
  - `agreement_organization_id_fkey`: (organization_id) REFERENCES organization(id)
- **FK entrantes (2):** `agreement_organization.agreement_id`, `agreement_project.agreement_id`
- **CHECK (5):**
  - `agreement_kind_check`: `((kind = ANY (ARRAY['marco'::text, 'especifico'::text, 'carta_intencion'::text, 'memorandum'::text])))`
  - `agreement_status_check`: `((status = ANY (ARRAY['borrador'::text, 'vigente'::text, 'terminado'::text])))`
  - `agreement_terminacion_coherente`: `(((status = 'terminado'::text) = ((terminated_on IS NOT NULL) AND (length(btrim(COALESCE(termination_note, ''::text))) >= 10))))`
  - `agreement_vigencia_ordenada`: `(((valid_until IS NULL) OR (valid_from IS NULL) OR (valid_until >= valid_from)))`
  - `agreement_vigente_con_fechas`: `(((status <> 'vigente'::text) OR ((valid_from IS NOT NULL) AND (valid_until IS NOT NULL))))`
- **Políticas:**
  - `agreement_tenant_isolation` (ALL) USING `(organization_id = vt_current_org())` WITH CHECK `(organization_id = vt_current_org())`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT,UPDATE

## `agreement_organization`

Saltos desde `need`: 2 · clúster D06 · **0 filas** · 1 índices · RLS: ENABLE + FORCE · `agreement_organization_tenant_isolation` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `agreement_id` | uuid | no |  |
| `organization_id` | uuid | no |  |
| `role` | text | no | `'firmante'::text` |
| `added_at` | timestamp with time zone | no | `now()` |

- **PK:** `(agreement_id, organization_id)`
- **FK salientes:**
  - `agreement_organization_agreement_id_fkey`: (agreement_id) REFERENCES agreement(id) ON DELETE CASCADE
  - `agreement_organization_organization_id_fkey`: (organization_id) REFERENCES organization(id)
- **CHECK (1):**
  - `agreement_organization_role_check`: `((role = ANY (ARRAY['firmante'::text, 'adherente'::text, 'patrocinador'::text])))`
- **Políticas:**
  - `agreement_organization_tenant_isolation` (ALL) USING `(EXISTS ( SELECT 1 FROM agreement a WHERE (a.id = agreement_organization.agreement_id)))` WITH CHECK `(EXISTS ( SELECT 1 FROM agreement a WHERE (a.id = agreement_organization.agreement_id)))`
- **Privilegios de `vt_app_runtime`:** DELETE,INSERT,SELECT,UPDATE

## `ai_interaction`

Saltos desde `need`: 2 · clúster D11 · **27 filas** · 4 índices · RLS: ENABLE + FORCE · `ai_interaction_propia` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `organization_id` | uuid | no |  |
| `requested_by` | uuid | sí |  |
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
| `created_at` | timestamp with time zone | no | `now()` |
| `agent_code` | text | sí |  |
| `prompt_version` | text | sí |  |

- **PK:** `(id)`
- **FK salientes:**
  - `ai_interaction_agente_del_catalogo`: (agent_code) REFERENCES ai_agent(code)
  - `ai_interaction_organization_id_fkey`: (organization_id) REFERENCES organization(id)
  - `ai_interaction_requested_by_fkey`: (requested_by) REFERENCES vt_identity(id)
- **CHECK (4):**
  - `ai_interaction_consumo_no_negativo`: `((((prompt_tokens IS NULL) OR (prompt_tokens >= 0)) AND ((output_tokens IS NULL) OR (output_tokens >= 0)) AND ((total_tokens IS NULL) OR (total_tokens >= 0)) AND ((latency_ms IS NULL) OR (latency_ms >= 0))))`
  - `ai_interaction_outcome_check`: `((outcome = ANY (ARRAY['ok'::text, 'no_disponible'::text])))`
  - `ai_interaction_proveedor_dicho`: `(((length(btrim(provider)) >= 1) AND (length(btrim(model)) >= 1)))`
  - `ai_interaction_purpose_catalogado`: `((purpose = ANY (ARRAY['AI-01'::text, 'AI-02'::text, 'AI-03'::text, 'AI-04'::text, 'AI-05'::text, 'AI-06'::text, 'AI-07'::text, 'AI-08'::text, 'AI-09'::text, 'AI-10'::text, 'AI-11'::text]))) NOT VALID`
- **Políticas:**
  - `ai_interaction_propia` (ALL) USING `(organization_id = vt_current_org())` WITH CHECK `(organization_id = vt_current_org())`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT

## `audit_event`

Saltos desde `need`: 2 · clúster D12 · **92 filas** · 2 índices · RLS: ENABLE + FORCE · `audit_tenant_isolation` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | bigint | no | `nextval('audit_event_id_seq'::regclass)` |
| `organization_id` | uuid | no |  |
| `actor_identity` | uuid | sí |  |
| `event_type` | text | no |  |
| `subject_type` | text | sí |  |
| `subject_id` | uuid | sí |  |
| `performed_by_ai` | boolean | no | `false` |
| `detail` | jsonb | no | `'{}'::jsonb` |
| `correlation_id` | text | sí |  |
| `occurred_at` | timestamp with time zone | no | `now()` |

- **PK:** `(id)`
- **FK salientes:**
  - `audit_event_actor_identity_fkey`: (actor_identity) REFERENCES vt_identity(id)
  - `audit_event_organization_id_fkey`: (organization_id) REFERENCES organization(id)
- **CHECK (1):**
  - `audit_event_detail_sin_texto_libre`: `(audit_detail_sin_texto_libre(detail))`
- **Políticas:**
  - `audit_tenant_isolation` (ALL) USING `(organization_id = vt_current_org())` WITH CHECK `(organization_id = vt_current_org())`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT

## `auth_event`

Saltos desde `need`: 2 · clúster D02 · **17 filas** · 2 índices · RLS: sin RLS

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | bigint | no | `nextval('auth_event_id_seq'::regclass)` |
| `event_type` | text | no |  |
| `vt_identity_id` | uuid | sí |  |
| `connection` | text | sí |  |
| `outcome_code` | text | sí |  |
| `correlation_id` | text | sí |  |
| `occurred_at` | timestamp with time zone | no | `now()` |
| `actor_identity` | uuid | sí |  |

- **PK:** `(id)`
- **FK salientes:**
  - `auth_event_actor_identity_fkey`: (actor_identity) REFERENCES vt_identity(id)
  - `auth_event_vt_identity_id_fkey`: (vt_identity_id) REFERENCES vt_identity(id)
- **CHECK (2):**
  - `auth_event_actor_solo_en_otorgamiento`: `(((actor_identity IS NULL) OR (event_type = 'PlatformAdminGranted'::text)))`
  - `auth_event_event_type_check`: `((event_type = ANY (ARRAY['LoginStarted'::text, 'LoginSucceeded'::text, 'LoginFailed'::text, 'IdentityLinked'::text, 'LinkRequested'::text, 'ContextSwitched'::text, 'SessionRevoked'::text, 'PlatformGrantNotApplied'::text, 'PlatformAdminGranted'::text])))`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT

## `authentication_identity`

Saltos desde `need`: 2 · clúster D01 · **6 filas** · 4 índices · RLS: sin RLS

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `vt_identity_id` | uuid | no |  |
| `provider` | text | no |  |
| `subject` | text | no |  |
| `email` | text | sí |  |
| `email_verified` | boolean | no | `false` |
| `linked_at` | timestamp with time zone | no | `now()` |
| `connection` | text | sí |  |
| `last_authenticated_at` | timestamp with time zone | sí |  |

- **PK:** `(id)`
- **Únicas:** `authentication_identity_provider_subject_key` (provider, subject)
- **FK salientes:**
  - `authentication_identity_vt_identity_id_fkey`: (vt_identity_id) REFERENCES vt_identity(id)
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT,UPDATE

## `capability`

Saltos desde `need`: 2 · clúster D05 · **0 filas** · 6 índices · RLS: ENABLE + FORCE · `capability_ecosistema_lectura` (SELECT), `capability_propia` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `organization_id` | uuid | no |  |
| `subject_type` | text | no |  |
| `subject_person_id` | uuid | sí |  |
| `subject_unit` | text | sí |  |
| `title` | text | no |  |
| `description` | text | sí |  |
| `taxonomy_id` | uuid | sí |  |
| `validation_status` | text | no | `'declarada'::text` |
| `validated_at` | timestamp with time zone | sí |  |
| `validated_by` | uuid | sí |  |
| `visibility` | text | no | `'institucional'::text` |
| `availability` | text | sí |  |
| `created_by` | uuid | sí |  |
| `created_at` | timestamp with time zone | no | `now()` |
| `updated_at` | timestamp with time zone | no | `now()` |
| `busqueda` | tsvector | sí | `to_tsvector('spanish'::regconfig, translate(((COALESCE(title, ''::text) \|\| ' '::text) \|…` |

- **PK:** `(id)`
- **FK salientes:**
  - `capability_created_by_fkey`: (created_by) REFERENCES vt_identity(id)
  - `capability_organization_id_fkey`: (organization_id) REFERENCES organization(id)
  - `capability_subject_person_id_fkey`: (subject_person_id) REFERENCES person(id)
  - `capability_taxonomy_id_fkey`: (taxonomy_id) REFERENCES capability_taxonomy(id)
  - `capability_validated_by_fkey`: (validated_by) REFERENCES vt_identity(id)
- **FK entrantes (1):** `match_candidate.capability_id`
- **CHECK (5):**
  - `capability_subject_type_check`: `((subject_type = ANY (ARRAY['organizacion'::text, 'unidad'::text, 'persona'::text])))`
  - `capability_sujeto_coherente`: `((((subject_type = 'persona'::text) = (subject_person_id IS NOT NULL)) AND ((subject_type = 'unidad'::text) = (subject_unit IS NOT NULL))))`
  - `capability_validacion_coherente`: `(((validation_status = ANY (ARRAY['validada'::text, 'rechazada'::text])) = ((validated_at IS NOT NULL) AND (validated_by IS NOT NULL))))`
  - `capability_validation_status_check`: `((validation_status = ANY (ARRAY['declarada'::text, 'en_revision'::text, 'validada'::text, 'rechazada'::text])))`
  - `capability_visibility_check`: `((visibility = ANY (ARRAY['institucional'::text, 'ecosistema'::text])))`
- **Políticas:**
  - `capability_ecosistema_lectura` (SELECT) USING `((visibility = 'ecosistema'::text) AND (organization_id <> vt_current_org()))`
  - `capability_propia` (ALL) USING `(organization_id = vt_current_org())` WITH CHECK `(organization_id = vt_current_org())`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT,UPDATE

## `challenge_taxonomy`

Saltos desde `need`: 2 · clúster D03 · **0 filas** · 3 índices · RLS: ENABLE + FORCE · `challenge_taxonomy_tenant_isolation` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `challenge_id` | uuid | no |  |
| `taxonomy_id` | uuid | no |  |
| `organization_id` | uuid | no |  |
| `added_by` | uuid | sí |  |
| `added_at` | timestamp with time zone | no | `now()` |

- **PK:** `(challenge_id, taxonomy_id)`
- **FK salientes:**
  - `challenge_taxonomy_added_by_fkey`: (added_by) REFERENCES vt_identity(id)
  - `challenge_taxonomy_es_de_su_desafio`: (challenge_id, organization_id) REFERENCES challenge(id, organization_id) ON DELETE CASCADE
  - `challenge_taxonomy_organization_id_fkey`: (organization_id) REFERENCES organization(id)
  - `challenge_taxonomy_taxonomy_id_fkey`: (taxonomy_id) REFERENCES capability_taxonomy(id)
- **Triggers:** `challenge_taxonomy_el_cierre_congela` → `challenge_taxonomy_no_toca_cerrado()`
- **Políticas:**
  - `challenge_taxonomy_tenant_isolation` (ALL) USING `(organization_id = vt_current_org())` WITH CHECK `(organization_id = vt_current_org())`
- **Privilegios de `vt_app_runtime`:** DELETE,INSERT,SELECT

## `collaboration_invitation`

Saltos desde `need`: 2 · clúster D05 · **0 filas** · 4 índices · RLS: ENABLE + FORCE · `collaboration_invitation_tenant_isolation` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `organization_id` | uuid | no |  |
| `candidate_id` | uuid | no |  |
| `candidate_invitable` | boolean | no | `true` |
| `message` | text | sí |  |
| `status` | text | no | `'enviada'::text` |
| `sent_by` | uuid | sí |  |
| `sent_at` | timestamp with time zone | no | `now()` |
| `expires_at` | timestamp with time zone | no |  |
| `responded_at` | timestamp with time zone | sí |  |
| `response_note` | text | sí |  |

- **PK:** `(id)`
- **FK salientes:**
  - `collaboration_invitation_candidato_en_shortlist`: (candidate_id, candidate_invitable) REFERENCES match_candidate(id, invitable)
  - `collaboration_invitation_organization_id_fkey`: (organization_id) REFERENCES organization(id)
  - `collaboration_invitation_sent_by_fkey`: (sent_by) REFERENCES vt_identity(id)
- **CHECK (4):**
  - `collaboration_invitation_invitable`: `(candidate_invitable)`
  - `collaboration_invitation_respuesta_coherente`: `(((status = ANY (ARRAY['aceptada'::text, 'rechazada'::text])) = (responded_at IS NOT NULL)))`
  - `collaboration_invitation_status_check`: `((status = ANY (ARRAY['enviada'::text, 'aceptada'::text, 'rechazada'::text, 'expirada'::text])))`
  - `collaboration_invitation_vence_despues`: `((expires_at > sent_at))`
- **Políticas:**
  - `collaboration_invitation_tenant_isolation` (ALL) USING `(organization_id = vt_current_org())` WITH CHECK `(organization_id = vt_current_org())`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT,UPDATE

## `deliverable`

Saltos desde `need`: 2 · clúster D04 · **0 filas** · 3 índices · RLS: ENABLE + FORCE · `deliverable_tenant_isolation` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `project_id` | uuid | no |  |
| `organization_id` | uuid | no |  |
| `title` | text | no |  |
| `description` | text | sí |  |
| `status` | text | no | `'pendiente'::text` |
| `evidence_file_id` | uuid | sí |  |
| `delivered_at` | timestamp with time zone | sí |  |
| `created_at` | timestamp with time zone | no | `now()` |

- **PK:** `(id)`
- **FK salientes:**
  - `deliverable_evidence_file_id_fkey`: (evidence_file_id) REFERENCES file_asset(id)
  - `deliverable_organization_id_fkey`: (organization_id) REFERENCES organization(id)
  - `deliverable_project_id_fkey`: (project_id) REFERENCES project(id) ON DELETE CASCADE
- **CHECK (2):**
  - `deliverable_entrega_coherente`: `(((status = 'entregado'::text) = (delivered_at IS NOT NULL)))`
  - `deliverable_status_check`: `((status = ANY (ARRAY['pendiente'::text, 'en_curso'::text, 'entregado'::text, 'rechazado'::text])))`
- **Políticas:**
  - `deliverable_tenant_isolation` (ALL) USING `(organization_id = vt_current_org())` WITH CHECK `(organization_id = vt_current_org())`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT,UPDATE

## `field_origin`

Saltos desde `need`: 2 · clúster D11 · **19 filas** · 1 índices · RLS: ENABLE + FORCE · `field_origin_tenant_isolation` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `organization_id` | uuid | no |  |
| `subject_type` | text | no |  |
| `subject_id` | uuid | no |  |
| `field` | text | no |  |
| `origin` | text | no |  |
| `decided_by` | uuid | sí |  |
| `decided_at` | timestamp with time zone | no | `now()` |

- **PK:** `(organization_id, subject_type, subject_id, field)`
- **FK salientes:**
  - `field_origin_decided_by_fkey`: (decided_by) REFERENCES vt_identity(id)
  - `field_origin_organization_id_fkey`: (organization_id) REFERENCES organization(id)
- **CHECK (3):**
  - `field_origin_campo_es_identificador`: `((field ~ '^[a-z_]{2,40}$'::text))`
  - `field_origin_origen_check`: `((origin = ANY (ARRAY['manual'::text, 'ia'::text, 'ia_editado'::text])))`
  - `field_origin_sujeto_check`: `((subject_type = ANY (ARRAY['need'::text, 'challenge'::text])))`
- **Políticas:**
  - `field_origin_tenant_isolation` (ALL) USING `(organization_id = vt_current_org())` WITH CHECK `(organization_id = vt_current_org())`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT,UPDATE

## `funding_application`

Saltos desde `need`: 2 · clúster D07 · **0 filas** · 2 índices · RLS: ENABLE + FORCE · `funding_application_tenant_isolation` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `organization_id` | uuid | no |  |
| `call_id` | uuid | no |  |
| `project_id` | uuid | sí |  |
| `title` | text | no |  |
| `status` | text | no | `'preparacion'::text` |
| `submitted_on` | date | sí |  |
| `submission_ref` | text | sí |  |
| `official_result` | text | sí |  |
| `result_source_url` | text | sí |  |
| `result_verified_on` | date | sí |  |
| `created_by` | uuid | sí |  |
| `created_at` | timestamp with time zone | no | `now()` |
| `updated_at` | timestamp with time zone | no | `now()` |

- **PK:** `(id)`
- **FK salientes:**
  - `funding_application_call_id_fkey`: (call_id) REFERENCES funding_call(id)
  - `funding_application_created_by_fkey`: (created_by) REFERENCES vt_identity(id)
  - `funding_application_organization_id_fkey`: (organization_id) REFERENCES organization(id)
  - `funding_application_project_id_fkey`: (project_id) REFERENCES project(id)
- **FK entrantes (2):** `funding_application_item.application_id`, `funding_application_party.application_id`
- **CHECK (5):**
  - `funding_application_presentacion_coherente`: `(((status = ANY (ARRAY['presentada'::text, 'cerrada'::text])) = (submitted_on IS NOT NULL)))`
  - `funding_application_result_check`: `(((official_result IS NULL) OR (official_result = ANY (ARRAY['adjudicado'::text, 'no_adjudicado'::text, 'desistido'::text]))))`
  - `funding_application_result_url_check`: `(((result_source_url IS NULL) OR (result_source_url ~ '^https?://'::text)))`
  - `funding_application_resultado_verificado`: `(((official_result IS NOT NULL) = ((result_source_url IS NOT NULL) AND (result_verified_on IS NOT NULL))))`
  - `funding_application_status_check`: `((status = ANY (ARRAY['preparacion'::text, 'presentada'::text, 'cerrada'::text])))`
- **Políticas:**
  - `funding_application_tenant_isolation` (ALL) USING `(organization_id = vt_current_org())` WITH CHECK `(organization_id = vt_current_org())`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT,UPDATE

## `funding_application_item`

Saltos desde `need`: 2 · clúster D07 · **0 filas** · 2 índices · RLS: ENABLE + FORCE · `funding_application_item_tenant_isolation` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `application_id` | uuid | no |  |
| `label` | text | no |  |
| `required` | boolean | no | `true` |
| `done` | boolean | no | `false` |
| `file_id` | uuid | sí |  |
| `note` | text | sí |  |
| `updated_at` | timestamp with time zone | no | `now()` |

- **PK:** `(id)`
- **FK salientes:**
  - `funding_application_item_application_id_fkey`: (application_id) REFERENCES funding_application(id) ON DELETE CASCADE
  - `funding_application_item_file_id_fkey`: (file_id) REFERENCES file_asset(id)
- **CHECK (1):**
  - `funding_application_item_label`: `((length(btrim(label)) >= 3))`
- **Políticas:**
  - `funding_application_item_tenant_isolation` (ALL) USING `(EXISTS ( SELECT 1 FROM funding_application a WHERE (a.id = funding_application_item.application_id)))` WITH CHECK `(EXISTS ( SELECT 1 FROM funding_application a WHERE (a.id = funding_application_item.application_id)))`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT,UPDATE

## `funding_application_party`

Saltos desde `need`: 2 · clúster D07 · **0 filas** · 1 índices · RLS: ENABLE + FORCE · `funding_application_party_tenant_isolation` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `application_id` | uuid | no |  |
| `organization_id` | uuid | no |  |
| `role` | text | no |  |
| `added_at` | timestamp with time zone | no | `now()` |

- **PK:** `(application_id, organization_id, role)`
- **FK salientes:**
  - `funding_application_party_application_id_fkey`: (application_id) REFERENCES funding_application(id) ON DELETE CASCADE
  - `funding_application_party_organization_id_fkey`: (organization_id) REFERENCES organization(id)
- **CHECK (1):**
  - `funding_application_party_role_check`: `((role = ANY (ARRAY['beneficiario'::text, 'asesor'::text, 'operador'::text, 'financiador'::text])))`
- **Políticas:**
  - `funding_application_party_tenant_isolation` (ALL) USING `(EXISTS ( SELECT 1 FROM funding_application a WHERE (a.id = funding_application_party.application_id)))` WITH CHECK `(EXISTS ( SELECT 1 FROM funding_application a WHERE (a.id = funding_application_party.application_id)))`
- **Privilegios de `vt_app_runtime`:** DELETE,INSERT,SELECT

## `funding_call`

Saltos desde `need`: 2 · clúster D07 · **1 filas** · 5 índices · RLS: sin RLS

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `instrument_id` | uuid | no |  |
| `name` | text | no |  |
| `opens_on` | date | sí |  |
| `closes_on` | date | sí |  |
| `amount_max` | numeric(14,2) | sí |  |
| `currency` | text | no | `'CLP'::text` |
| `official_url` | text | no |  |
| `verified_on` | date | no |  |
| `created_at` | timestamp with time zone | no | `now()` |
| `verified_by` | uuid | sí |  |

- **PK:** `(id)`
- **Únicas:** `funding_call_unico` (instrument_id, name)
- **FK salientes:**
  - `funding_call_instrument_id_fkey`: (instrument_id) REFERENCES funding_instrument(id)
  - `funding_call_verified_by_fkey`: (verified_by) REFERENCES vt_identity(id)
- **FK entrantes (2):** `funding_application.call_id`, `funding_prescreen.call_id`
- **CHECK (4):**
  - `funding_call_monto_positivo`: `(((amount_max IS NULL) OR (amount_max > (0)::numeric)))`
  - `funding_call_url_check`: `((official_url ~ '^https?://'::text))`
  - `funding_call_ventana_ordenada`: `(((closes_on IS NULL) OR (opens_on IS NULL) OR (closes_on >= opens_on)))`
  - `funding_call_verificacion_no_futura`: `((verified_on <= CURRENT_DATE))`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT,UPDATE

## `funding_instrument`

Saltos desde `need`: 2 · clúster D07 · **1 filas** · 3 índices · RLS: sin RLS

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `source_id` | uuid | no |  |
| `name` | text | no |  |
| `description` | text | sí |  |
| `official_url` | text | no |  |
| `verified_on` | date | no |  |
| `created_at` | timestamp with time zone | no | `now()` |
| `verified_by` | uuid | sí |  |

- **PK:** `(id)`
- **Únicas:** `funding_instrument_unico` (source_id, name)
- **FK salientes:**
  - `funding_instrument_source_id_fkey`: (source_id) REFERENCES funding_source(id)
  - `funding_instrument_verified_by_fkey`: (verified_by) REFERENCES vt_identity(id)
- **FK entrantes (1):** `funding_call.instrument_id`
- **CHECK (2):**
  - `funding_instrument_url_check`: `((official_url ~ '^https?://'::text))`
  - `funding_instrument_verificacion_no_futura`: `((verified_on <= CURRENT_DATE))`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT,UPDATE

## `funding_prescreen`

Saltos desde `need`: 2 · clúster D07 · **0 filas** · 3 índices · RLS: ENABLE + FORCE · `funding_prescreen_tenant_isolation` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `organization_id` | uuid | no |  |
| `call_id` | uuid | no |  |
| `subject_type` | text | no |  |
| `subject_id` | uuid | no |  |
| `origin` | text | no |  |
| `outcome` | text | no |  |
| `rationale` | text | no |  |
| `created_by` | uuid | sí |  |
| `created_at` | timestamp with time zone | no | `now()` |

- **PK:** `(id)`
- **FK salientes:**
  - `funding_prescreen_call_id_fkey`: (call_id) REFERENCES funding_call(id)
  - `funding_prescreen_created_by_fkey`: (created_by) REFERENCES vt_identity(id)
  - `funding_prescreen_organization_id_fkey`: (organization_id) REFERENCES organization(id)
- **FK entrantes (1):** `funding_prescreen_criterion.prescreen_id`
- **CHECK (4):**
  - `funding_prescreen_fundamento`: `((length(btrim(rationale)) >= 20))`
  - `funding_prescreen_origin_check`: `((origin = ANY (ARRAY['manual'::text, 'ia'::text])))`
  - `funding_prescreen_outcome_check`: `((outcome = ANY (ARRAY['probable'::text, 'improbable'::text, 'requiere_revision'::text])))`
  - `funding_prescreen_subject_check`: `((subject_type = ANY (ARRAY['project'::text, 'challenge'::text, 'organization'::text])))`
- **Políticas:**
  - `funding_prescreen_tenant_isolation` (ALL) USING `(organization_id = vt_current_org())` WITH CHECK `(organization_id = vt_current_org())`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT

## `funding_source`

Saltos desde `need`: 2 · clúster D07 · **3 filas** · 2 índices · RLS: sin RLS

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `name` | text | no |  |
| `kind` | text | no |  |
| `official_url` | text | no |  |
| `verified_on` | date | no |  |
| `verified_by` | uuid | sí |  |
| `created_at` | timestamp with time zone | no | `now()` |

- **PK:** `(id)`
- **Únicas:** `funding_source_name_key` (name)
- **FK salientes:**
  - `funding_source_verified_by_fkey`: (verified_by) REFERENCES vt_identity(id)
- **FK entrantes (1):** `funding_instrument.source_id`
- **CHECK (3):**
  - `funding_source_kind_check`: `((kind = ANY (ARRAY['estado'::text, 'regional'::text, 'internacional'::text, 'privado'::text, 'universidad'::text])))`
  - `funding_source_url_check`: `((official_url ~ '^https?://'::text))`
  - `funding_source_verificacion_no_futura`: `((verified_on <= CURRENT_DATE))`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT,UPDATE

## `idempotency_record`

Saltos desde `need`: 2 · clúster D12 · **22 filas** · 2 índices · RLS: ENABLE + FORCE · `idempotency_tenant_isolation` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `organization_id` | uuid | no |  |
| `key` | text | no |  |
| `endpoint` | text | no |  |
| `request_hash` | text | no |  |
| `status_code` | integer | sí |  |
| `response_body` | jsonb | sí |  |
| `created_at` | timestamp with time zone | no | `now()` |
| `expires_at` | timestamp with time zone | no |  |

- **PK:** `(organization_id, endpoint, key)`
- **FK salientes:**
  - `idempotency_record_organization_id_fkey`: (organization_id) REFERENCES organization(id)
- **CHECK (3):**
  - `idempotency_caduca_despues_de_nacer`: `((expires_at > created_at))`
  - `idempotency_key_es_identificador`: `((key ~ '^[A-Za-z0-9_.:-]{8,200}$'::text))`
  - `idempotency_respuesta_entera_o_ninguna`: `(((status_code IS NULL) = (response_body IS NULL)))`
- **Políticas:**
  - `idempotency_tenant_isolation` (ALL) USING `(organization_id = vt_current_org())` WITH CHECK `(organization_id = vt_current_org())`
- **Privilegios de `vt_app_runtime`:** DELETE,INSERT,SELECT,UPDATE

## `identity_link_request`

Saltos desde `need`: 2 · clúster D02 · **0 filas** · 2 índices · RLS: sin RLS

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `provider` | text | no |  |
| `subject` | text | no |  |
| `connection` | text | sí |  |
| `email` | text | sí |  |
| `email_verified` | boolean | no | `false` |
| `candidate_vt_identity_id` | uuid | sí |  |
| `reason` | text | no |  |
| `status` | text | no | `'pendiente'::text` |
| `requested_at` | timestamp with time zone | no | `now()` |
| `resolved_at` | timestamp with time zone | sí |  |
| `resolved_by` | uuid | sí |  |

- **PK:** `(id)`
- **Únicas:** `identity_link_request_unica_pendiente` (provider, subject, status)
- **FK salientes:**
  - `identity_link_request_candidate_vt_identity_id_fkey`: (candidate_vt_identity_id) REFERENCES vt_identity(id)
  - `identity_link_request_resolved_by_fkey`: (resolved_by) REFERENCES vt_identity(id)
- **CHECK (2):**
  - `identity_link_request_reason_check`: `((reason = ANY (ARRAY['correo_no_verificado'::text, 'correo_en_conflicto'::text, 'sin_membresia'::text])))`
  - `identity_link_request_status_check`: `((status = ANY (ARRAY['pendiente'::text, 'aprobada'::text, 'rechazada'::text])))`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT,UPDATE

## `indicator_definition`

Saltos desde `need`: 2 · clúster D09 · **9 filas** · 3 índices · RLS: sin RLS

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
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
| `status` | text | no | `'propuesta'::text` |
| `signed_by` | uuid | sí |  |
| `signed_at` | timestamp with time zone | sí |  |
| `created_at` | timestamp with time zone | no | `now()` |
| `updated_at` | timestamp with time zone | no | `now()` |

- **PK:** `(id)`
- **Únicas:** `indicator_definition_code_key` (code) · `indicator_definition_id_scope_uq` (id, scope_level)
- **FK salientes:**
  - `indicator_definition_signed_by_fkey`: (signed_by) REFERENCES vt_identity(id)
- **FK entrantes (1):** `indicator_measurement.definition_id,scope_level`
- **CHECK (5):**
  - `indicator_definition_firma_coherente`: `((((signed_by IS NULL) = (signed_at IS NULL)) AND ((status <> 'firmada'::text) OR (signed_by IS NOT NULL)) AND ((status <> 'propuesta'::text) OR (signed_by IS NULL))))`
  - `indicator_definition_firma_completa`: `(((status <> 'firmada'::text) OR ((formula_numerator IS NOT NULL) AND (window_label IS NOT NULL))))`
  - `indicator_definition_scope_check`: `((scope_level = ANY (ARRAY['organizacion'::text, 'plataforma'::text])))`
  - `indicator_definition_status_check`: `((status = ANY (ARRAY['propuesta'::text, 'firmada'::text, 'retirada'::text])))`
  - `indicator_definition_unit_check`: `((unit = ANY (ARRAY['conteo'::text, 'tasa'::text, 'porcentaje'::text, 'duracion_dias'::text, 'minutos'::text])))`
- **Triggers:** `indicator_definition_firmada_es_inmutable_trg` → `indicator_definition_firmada_es_inmutable()`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT,UPDATE

## `indicator_measurement`

Saltos desde `need`: 2 · clúster D09 · **0 filas** · 5 índices · RLS: ENABLE + FORCE · `indicator_measurement_plataforma_escritura` (INSERT), `indicator_measurement_plataforma_lectura` (SELECT), `indicator_measurement_propia` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `definition_id` | uuid | no |  |
| `scope_level` | text | no |  |
| `organization_id` | uuid | sí |  |
| `period_start` | date | no |  |
| `period_end` | date | no |  |
| `value` | numeric | no |  |
| `denominator` | numeric | sí |  |
| `sample_size` | integer | sí |  |
| `source` | text | no |  |
| `computed_at` | timestamp with time zone | no | `now()` |
| `created_by` | uuid | sí |  |
| `created_at` | timestamp with time zone | no | `now()` |

- **PK:** `(id)`
- **Únicas:** `indicator_measurement_unica` (definition_id, organization_id, period_start, period_end) · `indicator_measurement_plataforma_unica` (definition_id, period_start, period_end) parcial
- **FK salientes:**
  - `indicator_measurement_created_by_fkey`: (created_by) REFERENCES vt_identity(id)
  - `indicator_measurement_nivel_de_su_definicion`: (definition_id, scope_level) REFERENCES indicator_definition(id, scope_level)
  - `indicator_measurement_organization_id_fkey`: (organization_id) REFERENCES organization(id)
- **CHECK (5):**
  - `indicator_measurement_ambito_coherente`: `(((scope_level = 'organizacion'::text) = (organization_id IS NOT NULL)))`
  - `indicator_measurement_fuente_no_vacia`: `((length(btrim(source)) >= 3))`
  - `indicator_measurement_muestra_no_negativa`: `(((sample_size IS NULL) OR (sample_size >= 0)))`
  - `indicator_measurement_scope_check`: `((scope_level = ANY (ARRAY['organizacion'::text, 'plataforma'::text])))`
  - `indicator_measurement_ventana_coherente`: `((period_end >= period_start))`
- **Políticas:**
  - `indicator_measurement_plataforma_escritura` (INSERT) USING `—` WITH CHECK `((scope_level = 'plataforma'::text) AND (vt_current_org() IS NULL))`
  - `indicator_measurement_plataforma_lectura` (SELECT) USING `(scope_level = 'plataforma'::text)`
  - `indicator_measurement_propia` (ALL) USING `(organization_id = vt_current_org())` WITH CHECK `(organization_id = vt_current_org())`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT,UPDATE

## `internship_application`

Saltos desde `need`: 2 · clúster D08 · **0 filas** · 4 índices · RLS: ENABLE + FORCE · `internship_application_partes` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `opportunity_id` | uuid | no |  |
| `applicant_person_id` | uuid | no |  |
| `applicant_organization_id` | uuid | no |  |
| `registered_by` | uuid | sí |  |
| `motivation` | text | sí |  |
| `status` | text | no | `'postulada'::text` |
| `selected_by` | uuid | sí |  |
| `selected_at` | timestamp with time zone | sí |  |
| `assignable` | boolean | sí | `(status = 'seleccionada'::text)` |
| `rejected_reason` | text | sí |  |
| `created_at` | timestamp with time zone | no | `now()` |
| `updated_at` | timestamp with time zone | no | `now()` |

- **PK:** `(id)`
- **Únicas:** `internship_application_unica` (opportunity_id, applicant_person_id) · `internship_application_id_assignable_uq` (id, assignable)
- **FK salientes:**
  - `internship_application_applicant_organization_id_fkey`: (applicant_organization_id) REFERENCES organization(id)
  - `internship_application_applicant_person_id_fkey`: (applicant_person_id) REFERENCES person(id)
  - `internship_application_opportunity_id_fkey`: (opportunity_id) REFERENCES internship_opportunity(id) ON DELETE CASCADE
  - `internship_application_registered_by_fkey`: (registered_by) REFERENCES vt_identity(id)
  - `internship_application_selected_by_fkey`: (selected_by) REFERENCES vt_identity(id)
- **FK entrantes (1):** `internship_assignment.application_id,application_assignable`
- **CHECK (3):**
  - `internship_application_descarte_con_motivo`: `(((status = 'descartada'::text) = (rejected_reason IS NOT NULL)))`
  - `internship_application_seleccion_humana`: `(((status = 'seleccionada'::text) = ((selected_by IS NOT NULL) AND (selected_at IS NOT NULL))))`
  - `internship_application_status_check`: `((status = ANY (ARRAY['postulada'::text, 'seleccionada'::text, 'descartada'::text, 'retirada'::text])))`
- **Políticas:**
  - `internship_application_partes` (ALL) USING `((applicant_organization_id = vt_current_org()) OR (EXISTS ( SELECT 1 FROM internship_opportunity o WHERE ((o.id = internship_application.opportunity_id) AND (o.organization_id = vt_current_org())))))` WITH CHECK `((applicant_organization_id = vt_current_org()) OR (EXISTS ( SELECT 1 FROM internship_opportunity o WHERE ((o.id = internship_application.opportunity_id) AND (o.organization_id = vt_current_org())))))`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT,UPDATE

## `internship_checkpoint`

Saltos desde `need`: 2 · clúster D08 · **0 filas** · 2 índices · RLS: ENABLE + FORCE · `internship_checkpoint_partes` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `assignment_id` | uuid | no |  |
| `occurred_on` | date | no |  |
| `kind` | text | no | `'seguimiento'::text` |
| `summary` | text | no |  |
| `score` | integer | sí |  |
| `author` | uuid | sí |  |
| `created_at` | timestamp with time zone | no | `now()` |

- **PK:** `(id)`
- **FK salientes:**
  - `internship_checkpoint_assignment_id_fkey`: (assignment_id) REFERENCES internship_assignment(id) ON DELETE CASCADE
  - `internship_checkpoint_author_fkey`: (author) REFERENCES vt_identity(id)
- **CHECK (3):**
  - `internship_checkpoint_kind_check`: `((kind = ANY (ARRAY['seguimiento'::text, 'evaluacion_intermedia'::text, 'evaluacion_final'::text])))`
  - `internship_checkpoint_resumen`: `((length(btrim(summary)) >= 10))`
  - `internship_checkpoint_score`: `(((score IS NULL) OR ((score >= 1) AND (score <= 7))))`
- **Políticas:**
  - `internship_checkpoint_partes` (ALL) USING `(EXISTS ( SELECT 1 FROM internship_assignment s WHERE (s.id = internship_checkpoint.assignment_id)))` WITH CHECK `(EXISTS ( SELECT 1 FROM internship_assignment s WHERE (s.id = internship_checkpoint.assignment_id)))`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT

## `internship_opportunity`

Saltos desde `need`: 2 · clúster D08 · **0 filas** · 4 índices · RLS: ENABLE + FORCE · `internship_opportunity_propia` (ALL), `internship_opportunity_publicada_lectura` (SELECT)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `organization_id` | uuid | no |  |
| `kind` | text | no |  |
| `title` | text | no |  |
| `description` | text | sí |  |
| `subject_type` | text | sí |  |
| `subject_id` | uuid | sí |  |
| `vacancies` | integer | no | `1` |
| `starts_on` | date | sí |  |
| `ends_on` | date | sí |  |
| `applications_close_on` | date | sí |  |
| `status` | text | no | `'borrador'::text` |
| `created_by` | uuid | sí |  |
| `created_at` | timestamp with time zone | no | `now()` |
| `updated_at` | timestamp with time zone | no | `now()` |
| `busqueda` | tsvector | sí | `to_tsvector('spanish'::regconfig, translate(((COALESCE(title, ''::text) \|\| ' '::text) \|…` |

- **PK:** `(id)`
- **FK salientes:**
  - `internship_opportunity_created_by_fkey`: (created_by) REFERENCES vt_identity(id)
  - `internship_opportunity_organization_id_fkey`: (organization_id) REFERENCES organization(id)
- **FK entrantes (2):** `internship_application.opportunity_id`, `internship_requirement.opportunity_id`
- **CHECK (7):**
  - `internship_opportunity_fechas`: `(((ends_on IS NULL) OR (starts_on IS NULL) OR (ends_on >= starts_on)))`
  - `internship_opportunity_kind_check`: `((kind = ANY (ARRAY['practica'::text, 'tesis'::text, 'memoria'::text, 'pasantia'::text])))`
  - `internship_opportunity_publicada_con_plazo`: `(((status <> 'publicada'::text) OR (applications_close_on IS NOT NULL)))`
  - `internship_opportunity_status_check`: `((status = ANY (ARRAY['borrador'::text, 'publicada'::text, 'cerrada'::text])))`
  - `internship_opportunity_subject_check`: `(((subject_type IS NULL) OR (subject_type = ANY (ARRAY['challenge'::text, 'project'::text]))))`
  - `internship_opportunity_subject_coherente`: `(((subject_type IS NULL) = (subject_id IS NULL)))`
  - `internship_opportunity_vacantes`: `((vacancies >= 1))`
- **Políticas:**
  - `internship_opportunity_propia` (ALL) USING `(organization_id = vt_current_org())` WITH CHECK `(organization_id = vt_current_org())`
  - `internship_opportunity_publicada_lectura` (SELECT) USING `((status = 'publicada'::text) AND (organization_id <> vt_current_org()))`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT,UPDATE

## `knowledge_asset`

Saltos desde `need`: 2 · clúster D09 · **0 filas** · 6 índices · RLS: ENABLE + FORCE · `knowledge_asset_propia` (ALL), `knowledge_asset_publicada_lectura` (SELECT)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `organization_id` | uuid | no |  |
| `kind` | text | no |  |
| `title` | text | no |  |
| `summary` | text | sí |  |
| `visibility` | text | no | `'institucional'::text` |
| `status` | text | no | `'borrador'::text` |
| `topics` | text[] | no | `'{}'::text[]` |
| `source_type` | text | sí |  |
| `source_id` | uuid | sí |  |
| `source_note` | text | sí |  |
| `published_at` | timestamp with time zone | sí |  |
| `published_by` | uuid | sí |  |
| `publication_rationale` | text | sí |  |
| `retired_at` | timestamp with time zone | sí |  |
| `retired_reason` | text | sí |  |
| `created_by` | uuid | sí |  |
| `created_at` | timestamp with time zone | no | `now()` |
| `updated_at` | timestamp with time zone | no | `now()` |
| `busqueda` | tsvector | sí | `to_tsvector('spanish'::regconfig, translate(((COALESCE(title, ''::text) \|\| ' '::text) \|…` |

- **PK:** `(id)`
- **FK salientes:**
  - `knowledge_asset_created_by_fkey`: (created_by) REFERENCES vt_identity(id)
  - `knowledge_asset_organization_id_fkey`: (organization_id) REFERENCES organization(id)
  - `knowledge_asset_published_by_fkey`: (published_by) REFERENCES vt_identity(id)
- **FK entrantes (1):** `knowledge_lesson.asset_id`
- **CHECK (10):**
  - `knowledge_asset_borrador_nunca_se_publico`: `(((status <> 'borrador'::text) OR (published_at IS NULL)))`
  - `knowledge_asset_kind_check`: `((kind = ANY (ARRAY['informe'::text, 'metodologia'::text, 'dato'::text, 'leccion'::text, 'publicacion'::text, 'otro'::text])))`
  - `knowledge_asset_procedencia_coherente`: `(((source_type IS NULL) = (source_id IS NULL)))`
  - `knowledge_asset_publicar_es_un_acto`: `(((status <> 'publicado'::text) OR ((published_at IS NOT NULL) AND (published_by IS NOT NULL) AND (publication_rationale IS NOT NULL) AND (length(btrim(publication_rationale)) >= 20))))`
  - `knowledge_asset_retirar_es_un_acto`: `(((status = 'retirado'::text) = ((retired_at IS NOT NULL) AND (retired_reason IS NOT NULL) AND (length(btrim(retired_reason)) >= 20))))`
  - `knowledge_asset_solo_se_retira_lo_publicado`: `(((status <> 'retirado'::text) OR (published_at IS NOT NULL)))`
  - `knowledge_asset_source_type_check`: `(((source_type IS NULL) OR (source_type = ANY (ARRAY['project'::text, 'challenge'::text, 'need'::text, 'meeting'::text, 'externo'::text]))))`
  - `knowledge_asset_status_check`: `((status = ANY (ARRAY['borrador'::text, 'publicado'::text, 'retirado'::text])))`
  - `knowledge_asset_titulo_util`: `((length(btrim(title)) >= 3))`
  - `knowledge_asset_visibility_check`: `((visibility = ANY (ARRAY['institucional'::text, 'ecosistema'::text])))`
- **Políticas:**
  - `knowledge_asset_propia` (ALL) USING `(organization_id = vt_current_org())` WITH CHECK `(organization_id = vt_current_org())`
  - `knowledge_asset_publicada_lectura` (SELECT) USING `((status = 'publicado'::text) AND (visibility = 'ecosistema'::text) AND (organization_id <> vt_current_org()))`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT

## `knowledge_lesson`

Saltos desde `need`: 2 · clúster D09 · **0 filas** · 2 índices · RLS: ENABLE + FORCE · `knowledge_lesson_de_su_activo` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `asset_id` | uuid | no |  |
| `statement` | text | no |  |
| `context` | text | sí |  |
| `recorded_by` | uuid | sí |  |
| `recorded_at` | timestamp with time zone | no | `now()` |

- **PK:** `(id)`
- **FK salientes:**
  - `knowledge_lesson_asset_id_fkey`: (asset_id) REFERENCES knowledge_asset(id) ON DELETE CASCADE
  - `knowledge_lesson_recorded_by_fkey`: (recorded_by) REFERENCES vt_identity(id)
- **CHECK (1):**
  - `knowledge_lesson_dice_algo`: `((length(btrim(statement)) >= 10))`
- **Políticas:**
  - `knowledge_lesson_de_su_activo` (ALL) USING `(EXISTS ( SELECT 1 FROM knowledge_asset a WHERE ((a.id = knowledge_lesson.asset_id) AND (a.organization_id = vt_current_org()))))` WITH CHECK `(EXISTS ( SELECT 1 FROM knowledge_asset a WHERE ((a.id = knowledge_lesson.asset_id) AND (a.organization_id = vt_current_org()))))`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT

## `match_candidate`

Saltos desde `need`: 2 · clúster D05 · **0 filas** · 6 índices · RLS: ENABLE + FORCE · `match_candidate_tenant_isolation` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `organization_id` | uuid | no |  |
| `challenge_id` | uuid | no |  |
| `capability_id` | uuid | no |  |
| `origin` | text | no |  |
| `rationale` | text | no |  |
| `score` | numeric(5,4) | sí |  |
| `status` | text | no | `'propuesto'::text` |
| `shortlisted_by` | uuid | sí |  |
| `shortlisted_at` | timestamp with time zone | sí |  |
| `invitable` | boolean | sí | `(status = 'en_shortlist'::text)` |
| `discarded_reason` | text | sí |  |
| `created_by` | uuid | sí |  |
| `created_at` | timestamp with time zone | no | `now()` |
| `updated_at` | timestamp with time zone | no | `now()` |
| `desafio_en_matching` | boolean | no | `true` |

- **PK:** `(id)`
- **Únicas:** `match_candidate_unico` (challenge_id, capability_id) · `match_candidate_id_invitable_uq` (id, invitable)
- **FK salientes:**
  - `match_candidate_capability_id_fkey`: (capability_id) REFERENCES capability(id)
  - `match_candidate_challenge_id_fkey`: (challenge_id) REFERENCES challenge(id) ON DELETE CASCADE
  - `match_candidate_created_by_fkey`: (created_by) REFERENCES vt_identity(id)
  - `match_candidate_desafio_enviado`: (challenge_id, desafio_en_matching) REFERENCES challenge(id, matchable)
  - `match_candidate_organization_id_fkey`: (organization_id) REFERENCES organization(id)
  - `match_candidate_shortlisted_by_fkey`: (shortlisted_by) REFERENCES vt_identity(id)
- **FK entrantes (1):** `collaboration_invitation.candidate_id,candidate_invitable`
- **CHECK (6):**
  - `match_candidate_desafio_en_matching_verdadero`: `(desafio_en_matching)`
  - `match_candidate_descarte_con_motivo`: `(((status = 'descartado'::text) = (discarded_reason IS NOT NULL)))`
  - `match_candidate_fundamento_no_vacio`: `((length(btrim(rationale)) >= 10))`
  - `match_candidate_origin_check`: `((origin = ANY (ARRAY['manual'::text, 'ia'::text])))`
  - `match_candidate_shortlist_con_persona`: `(((status = 'en_shortlist'::text) = ((shortlisted_by IS NOT NULL) AND (shortlisted_at IS NOT NULL))))`
  - `match_candidate_status_check`: `((status = ANY (ARRAY['propuesto'::text, 'en_shortlist'::text, 'descartado'::text])))`
- **Políticas:**
  - `match_candidate_tenant_isolation` (ALL) USING `(organization_id = vt_current_org())` WITH CHECK `(organization_id = vt_current_org())`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT,UPDATE

## `meeting`

Saltos desde `need`: 2 · clúster D06 · **0 filas** · 3 índices · RLS: ENABLE + FORCE · `meeting_tenant_isolation` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `organization_id` | uuid | no |  |
| `title` | text | no |  |
| `held_at` | timestamp with time zone | no |  |
| `modality` | text | no | `'presencial'::text` |
| `place` | text | sí |  |
| `subject_type` | text | sí |  |
| `subject_id` | uuid | sí |  |
| `visibility` | text | no | `'institucional'::text` |
| `created_by` | uuid | sí |  |
| `created_at` | timestamp with time zone | no | `now()` |
| `updated_at` | timestamp with time zone | no | `now()` |

- **PK:** `(id)`
- **FK salientes:**
  - `meeting_created_by_fkey`: (created_by) REFERENCES vt_identity(id)
  - `meeting_organization_id_fkey`: (organization_id) REFERENCES organization(id)
- **FK entrantes (3):** `meeting_agreement.meeting_id`, `meeting_minutes.meeting_id`, `meeting_participant.meeting_id`
- **CHECK (4):**
  - `meeting_modality_check`: `((modality = ANY (ARRAY['presencial'::text, 'remota'::text, 'mixta'::text])))`
  - `meeting_subject_check`: `(((subject_type IS NULL) OR (subject_type = ANY (ARRAY['need'::text, 'challenge'::text, 'project'::text]))))`
  - `meeting_subject_coherente`: `(((subject_type IS NULL) = (subject_id IS NULL)))`
  - `meeting_visibility_check`: `((visibility = ANY (ARRAY['institucional'::text, 'participantes'::text])))`
- **Políticas:**
  - `meeting_tenant_isolation` (ALL) USING `(organization_id = vt_current_org())` WITH CHECK `(organization_id = vt_current_org())`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT,UPDATE

## `meeting_agreement`

Saltos desde `need`: 2 · clúster D06 · **0 filas** · 4 índices · RLS: ENABLE + FORCE · `meeting_agreement_tenant_isolation` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `organization_id` | uuid | no |  |
| `meeting_id` | uuid | no |  |
| `description` | text | no |  |
| `assignee_membership_id` | uuid | sí |  |
| `due_on` | date | sí |  |
| `status` | text | no | `'abierto'::text` |
| `completed_at` | timestamp with time zone | sí |  |
| `completion_note` | text | sí |  |
| `created_by` | uuid | sí |  |
| `created_at` | timestamp with time zone | no | `now()` |
| `updated_at` | timestamp with time zone | no | `now()` |

- **PK:** `(id)`
- **FK salientes:**
  - `meeting_agreement_assignee_membership_id_fkey`: (assignee_membership_id) REFERENCES membership(id)
  - `meeting_agreement_created_by_fkey`: (created_by) REFERENCES vt_identity(id)
  - `meeting_agreement_meeting_id_fkey`: (meeting_id) REFERENCES meeting(id) ON DELETE CASCADE
  - `meeting_agreement_organization_id_fkey`: (organization_id) REFERENCES organization(id)
- **CHECK (3):**
  - `meeting_agreement_cierre_coherente`: `(((status = ANY (ARRAY['cumplido'::text, 'incumplido'::text])) = (completed_at IS NOT NULL)))`
  - `meeting_agreement_descripcion`: `((length(btrim(description)) >= 10))`
  - `meeting_agreement_status_check`: `((status = ANY (ARRAY['abierto'::text, 'cumplido'::text, 'incumplido'::text, 'cancelado'::text])))`
- **Políticas:**
  - `meeting_agreement_tenant_isolation` (ALL) USING `(organization_id = vt_current_org())` WITH CHECK `(organization_id = vt_current_org())`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT,UPDATE

## `meeting_minutes`

Saltos desde `need`: 2 · clúster D06 · **0 filas** · 2 índices · RLS: ENABLE + FORCE · `meeting_minutes_tenant_isolation` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `meeting_id` | uuid | no |  |
| `version` | integer | no |  |
| `content` | text | no |  |
| `author` | uuid | sí |  |
| `created_at` | timestamp with time zone | no | `now()` |

- **PK:** `(id)`
- **Únicas:** `meeting_minutes_unica` (meeting_id, version)
- **FK salientes:**
  - `meeting_minutes_author_fkey`: (author) REFERENCES vt_identity(id)
  - `meeting_minutes_meeting_id_fkey`: (meeting_id) REFERENCES meeting(id) ON DELETE CASCADE
- **CHECK (2):**
  - `meeting_minutes_contenido`: `((length(btrim(content)) >= 10))`
  - `meeting_minutes_version_positiva`: `((version >= 1))`
- **Políticas:**
  - `meeting_minutes_tenant_isolation` (ALL) USING `(EXISTS ( SELECT 1 FROM meeting m WHERE (m.id = meeting_minutes.meeting_id)))` WITH CHECK `(EXISTS ( SELECT 1 FROM meeting m WHERE (m.id = meeting_minutes.meeting_id)))`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT

## `membership`

Saltos desde `need`: 2 · clúster D01 · **9 filas** · 6 índices · RLS: ENABLE + FORCE · `membership_se_borra_en_su_organizacion` (DELETE), `membership_se_cambia_en_su_organizacion` (UPDATE), `membership_se_crea_en_su_organizacion` (INSERT), `membership_se_lee_en_plataforma` (SELECT), `membership_se_lee_en_su_organizacion` (SELECT), `membership_se_lee_la_de_coejecutoras` (SELECT), `membership_se_leen_las_propias` (SELECT)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `vt_identity_id` | uuid | no |  |
| `organization_id` | uuid | no |  |
| `role` | text | no |  |
| `status` | text | no | `'active'::text` |
| `valid_from` | timestamp with time zone | no | `now()` |
| `valid_until` | timestamp with time zone | sí |  |
| `last_organization_id` | uuid | sí |  |
| `last_used_at` | timestamp with time zone | sí |  |

- **PK:** `(id)`
- **Únicas:** `membership_puesto` (id, organization_id, role) · `membership_unique` (vt_identity_id, organization_id, role) · `membership_id_org_uq` (id, organization_id)
- **FK salientes:**
  - `membership_last_organization_id_fkey`: (last_organization_id) REFERENCES organization(id)
  - `membership_organization_id_fkey`: (organization_id) REFERENCES organization(id)
  - `membership_vt_identity_id_fkey`: (vt_identity_id) REFERENCES vt_identity(id)
- **FK entrantes (8):** `internship_assignment.tutor_membership_id`, `meeting_agreement.assignee_membership_id`, `meeting_participant.membership_id`, `membership_substitution.outgoing_membership_id,organization_id,role`, `membership_substitution.successor_membership_id,organization_id,role`, `project_member.membership_id`, `vt_session.active_membership_id`, `vt_session.active_membership_id,organization_id`
- **CHECK (3):**
  - `check_role_canonical`: `((role = ANY (ARRAY['gestor_institucional'::text, 'gestor_regional'::text, 'representante_empresarial'::text])))`
  - `membership_role_check`: `((role = ANY (ARRAY['gestor_institucional'::text, 'gestor_regional'::text, 'representante_empresarial'::text])))`
  - `membership_status_check`: `((status = ANY (ARRAY['active'::text, 'suspended'::text, 'revoked'::text])))`
- **Triggers:** `membership_vuelve_y_cierra_traspaso` → `membership_reactivada_cierra_sustitucion()`
- **Políticas:**
  - `membership_se_borra_en_su_organizacion` (DELETE) USING `(organization_id = vt_current_org())`
  - `membership_se_cambia_en_su_organizacion` (UPDATE) USING `(organization_id = vt_current_org())` WITH CHECK `(organization_id = vt_current_org())`
  - `membership_se_crea_en_su_organizacion` (INSERT) USING `—` WITH CHECK `(organization_id = vt_current_org())`
  - `membership_se_lee_en_plataforma` (SELECT) USING `vt_alcance_de_plataforma()`
  - `membership_se_lee_en_su_organizacion` (SELECT) USING `(organization_id = vt_current_org())`
  - `membership_se_lee_la_de_coejecutoras` (SELECT) USING `vt_coejecuta_con_el_inquilino(organization_id)`
  - `membership_se_leen_las_propias` (SELECT) USING `(vt_identity_id = vt_current_identity())`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT,UPDATE

## `membership_pendiente`

Saltos desde `need`: 2 · clúster D01 · **0 filas** · 3 índices · RLS: sin RLS (tiene `organization_id`)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `organization_id` | uuid | no |  |
| `email` | text | no |  |
| `role` | text | no |  |
| `invitada_por` | uuid | no |  |
| `creada_en` | timestamp with time zone | no | `now()` |
| `concedida_a` | uuid | sí |  |
| `concedida_en` | timestamp with time zone | sí |  |

- **PK:** `(id)`
- **Únicas:** `membresia_pendiente_viva_unica` (organization_id, role) parcial con expresión
- **FK salientes:**
  - `membership_pendiente_concedida_a_fkey`: (concedida_a) REFERENCES vt_identity(id)
  - `membership_pendiente_invitada_por_fkey`: (invitada_por) REFERENCES vt_identity(id)
  - `membership_pendiente_organization_id_fkey`: (organization_id) REFERENCES organization(id)
- **CHECK (3):**
  - `membresia_pendiente_concesion_entera`: `(((concedida_a IS NULL) = (concedida_en IS NULL)))`
  - `membresia_pendiente_correo_con_forma`: `(((email ~~ '%_@_%'::text) AND ((char_length(email) >= 3) AND (char_length(email) <= 254))))`
  - `membresia_pendiente_rol_conocido`: `((role = ANY (ARRAY['gestor_institucional'::text, 'gestor_regional'::text, 'representante_empresarial'::text])))`
- **Privilegios de `vt_app_runtime`:** DELETE,INSERT,SELECT,UPDATE

## `membership_substitution`

Saltos desde `need`: 2 · clúster D01 · **0 filas** · 3 índices · RLS: ENABLE + FORCE · `membership_substitution_tenant_isolation` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `organization_id` | uuid | no |  |
| `outgoing_membership_id` | uuid | no |  |
| `successor_membership_id` | uuid | no |  |
| `role` | text | no |  |
| `reason` | text | no |  |
| `performed_by` | uuid | sí |  |
| `performed_at` | timestamp with time zone | no | `now()` |
| `vigente` | boolean | no | `true` |

- **PK:** `(id)`
- **Únicas:** `sustitucion_una_viva_por_saliente` (outgoing_membership_id) parcial
- **FK salientes:**
  - `membership_substitution_organization_id_fkey`: (organization_id) REFERENCES organization(id)
  - `membership_substitution_performed_by_fkey`: (performed_by) REFERENCES vt_identity(id)
  - `sustitucion_saliente_es_del_puesto`: (outgoing_membership_id, organization_id, role) REFERENCES membership(id, organization_id, role)
  - `sustitucion_sucesor_es_del_puesto`: (successor_membership_id, organization_id, role) REFERENCES membership(id, organization_id, role)
- **CHECK (2):**
  - `sustitucion_motivo_no_vacio`: `((length(btrim(reason)) > 0))`
  - `sustitucion_no_es_a_si_misma`: `((outgoing_membership_id <> successor_membership_id))`
- **Políticas:**
  - `membership_substitution_tenant_isolation` (ALL) USING `(organization_id = vt_current_org())` WITH CHECK `(organization_id = vt_current_org())`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT

## `milestone`

Saltos desde `need`: 2 · clúster D04 · **0 filas** · 3 índices · RLS: ENABLE + FORCE · `milestone_tenant_isolation` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `project_id` | uuid | no |  |
| `organization_id` | uuid | no |  |
| `title` | text | no |  |
| `planned_on` | date | no |  |
| `met_on` | date | sí |  |
| `created_at` | timestamp with time zone | no | `now()` |

- **PK:** `(id)`
- **FK salientes:**
  - `milestone_organization_id_fkey`: (organization_id) REFERENCES organization(id)
  - `milestone_project_id_fkey`: (project_id) REFERENCES project(id) ON DELETE CASCADE
- **Políticas:**
  - `milestone_tenant_isolation` (ALL) USING `(organization_id = vt_current_org())` WITH CHECK `(organization_id = vt_current_org())`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT,UPDATE

## `organization_cobertura`

Saltos desde `need`: 2 · clúster D10 · **0 filas** · 3 índices · RLS: ENABLE + FORCE · `cobertura_la_lee_cualquiera` (SELECT), `cobertura_solo_la_propia_se_escribe` (INSERT), `cobertura_solo_la_propia_se_retira` (DELETE)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `organization_id` | uuid | no |  |
| `region_codigo` | text | no |  |
| `comuna_cut` | text | sí |  |
| `creada_en` | timestamp with time zone | no | `now()` |

- **PK:** **no tiene**
- **Únicas:** `organization_cobertura_unica` (organization_id, region_codigo, comuna_cut)
- **FK salientes:**
  - `organization_cobertura_comuna_cut_fkey`: (comuna_cut) REFERENCES comuna(cut)
  - `organization_cobertura_organization_id_fkey`: (organization_id) REFERENCES organization(id) ON DELETE CASCADE
  - `organization_cobertura_region_codigo_fkey`: (region_codigo) REFERENCES region(codigo)
- **CHECK (1):**
  - `cobertura_comuna_es_de_su_region`: `(((comuna_cut IS NULL) OR ("left"(comuna_cut, 2) = region_codigo)))`
- **Políticas:**
  - `cobertura_la_lee_cualquiera` (SELECT) USING `true`
  - `cobertura_solo_la_propia_se_escribe` (INSERT) USING `—` WITH CHECK `(organization_id = vt_current_org())`
  - `cobertura_solo_la_propia_se_retira` (DELETE) USING `(organization_id = vt_current_org())`
- **Privilegios de `vt_app_runtime`:** DELETE,INSERT,SELECT

## `person`

Saltos desde `need`: 2 · clúster D01 · **4 filas** · 1 índices · RLS: sin RLS

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `full_name` | text | no |  |
| `created_at` | timestamp with time zone | no | `now()` |
| `deactivated_at` | timestamp with time zone | sí |  |

- **PK:** `(id)`
- **FK entrantes (4):** `capability.subject_person_id`, `internship_application.applicant_person_id`, `training_enrollment.person_id`, `vt_identity.person_id`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT,UPDATE

## `platform_admin`

Saltos desde `need`: 2 · clúster D01 · **1 filas** · 1 índices · RLS: sin RLS

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `vt_identity_id` | uuid | no |  |
| `granted_at` | timestamp with time zone | no | `now()` |
| `granted_by` | uuid | sí |  |
| `origen` | text | sí |  |

- **PK:** `(vt_identity_id)`
- **FK salientes:**
  - `platform_admin_granted_by_fkey`: (granted_by) REFERENCES vt_identity(id)
  - `platform_admin_vt_identity_id_fkey`: (vt_identity_id) REFERENCES vt_identity(id)
- **CHECK (3):**
  - `platform_admin_granted_by_con_origen`: `(((granted_by IS NULL) OR (origen IS NOT NULL)))`
  - `platform_admin_origen_check`: `((origen = ANY (ARRAY['pendiente'::text, 'reclamo'::text])))`
  - `platform_admin_reclamo_es_propio`: `(((origen IS DISTINCT FROM 'reclamo'::text) OR (granted_by = vt_identity_id)))`
- **Privilegios de `vt_app_runtime`:** DELETE,INSERT,SELECT

## `platform_admin_pendiente`

Saltos desde `need`: 2 · clúster D01 · **0 filas** · 1 índices · RLS: sin RLS

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `email` | text | no |  |
| `creado_en` | timestamp with time zone | no | `now()` |
| `concedida_a` | uuid | sí |  |
| `concedida_en` | timestamp with time zone | sí |  |
| `registrada_por` | uuid | sí |  |

- **PK:** `(email)`
- **FK salientes:**
  - `platform_admin_pendiente_concedida_a_fkey`: (concedida_a) REFERENCES vt_identity(id)
  - `platform_admin_pendiente_registrada_por_fkey`: (registrada_por) REFERENCES vt_identity(id)
- **CHECK (2):**
  - `platform_admin_pendiente_consumo`: `(((concedida_a IS NULL) = (concedida_en IS NULL)))`
  - `platform_admin_pendiente_email_forma`: `(((email = lower(btrim(email))) AND (email ~ '^[^@[:space:]]+@[^@[:space:]]+$'::text)))`
- **Privilegios de `vt_app_runtime`:** SELECT

## `privacy_request`

Saltos desde `need`: 2 · clúster D12 · **0 filas** · 3 índices · RLS: sin RLS

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `vt_identity_id` | uuid | sí |  |
| `nombre_o_correo_declarado` | text | sí |  |
| `derecho` | text | no |  |
| `canal` | text | no | `'portal'::text` |
| `estado` | text | no | `'atendida'::text` |
| `solicitada_en` | timestamp with time zone | no | `now()` |
| `respondida_en` | timestamp with time zone | sí |  |
| `responder_antes_de` | timestamp with time zone | sí |  |
| `correlation_id` | text | sí |  |
| `detalle` | jsonb | no | `'{}'::jsonb` |

- **PK:** `(id)`
- **FK salientes:**
  - `privacy_request_vt_identity_id_fkey`: (vt_identity_id) REFERENCES vt_identity(id)
- **CHECK (5):**
  - `privacy_request_canal_conocido`: `((canal = ANY (ARRAY['portal'::text, 'correo'::text, 'presencial'::text, 'otro'::text])))`
  - `privacy_request_derecho_conocido`: `((derecho = ANY (ARRAY['acceso'::text, 'rectificacion'::text, 'cancelacion'::text, 'oposicion'::text, 'portabilidad'::text, 'bloqueo'::text])))`
  - `privacy_request_detalle_sin_texto_libre`: `(audit_detail_sin_texto_libre(detalle))`
  - `privacy_request_estado_conocido`: `((estado = ANY (ARRAY['recibida'::text, 'en_curso'::text, 'atendida'::text, 'rechazada'::text])))`
  - `privacy_request_tiene_titular`: `(((vt_identity_id IS NOT NULL) OR (length(btrim(COALESCE(nombre_o_correo_declarado, ''::text))) >= 3)))`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT

## `project`

Saltos desde `need`: 2 · clúster D04 · **0 filas** · 4 índices · RLS: ENABLE + FORCE · `project_tenant_isolation` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `organization_id` | uuid | no |  |
| `challenge_id` | uuid | sí |  |
| `created_by` | uuid | no |  |
| `title` | text | no |  |
| `summary` | text | sí |  |
| `status` | text | no | `'revision'::text` |
| `started_on` | date | sí |  |
| `deadline` | date | sí |  |
| `closed_at` | timestamp with time zone | sí |  |
| `closure_note` | text | sí |  |
| `created_at` | timestamp with time zone | no | `now()` |
| `updated_at` | timestamp with time zone | no | `now()` |
| `busqueda` | tsvector | sí | `to_tsvector('spanish'::regconfig, translate(((COALESCE(title, ''::text) \|\| ' '::text) \|…` |

- **PK:** `(id)`
- **FK salientes:**
  - `project_challenge_id_fkey`: (challenge_id) REFERENCES challenge(id)
  - `project_created_by_fkey`: (created_by) REFERENCES vt_identity(id)
  - `project_organization_id_fkey`: (organization_id) REFERENCES organization(id)
- **FK entrantes (7):** `agreement_project.project_id`, `deliverable.project_id`, `funding_application.project_id`, `milestone.project_id`, `project_member.project_id`, `project_organization.project_id`, `project_risk.project_id`
- **CHECK (2):**
  - `project_cierre_coherente`: `((((closed_at IS NULL) AND (closure_note IS NULL)) OR ((closed_at IS NOT NULL) AND (closure_note IS NOT NULL) AND (char_length(btrim(closure_note)) >= 10))))`
  - `project_status_check`: `((status = ANY (ARRAY['revision'::text, 'formulacion'::text, 'aprobacion'::text, 'ejecucion'::text, 'observacion'::text, 'suspendido'::text, 'cierre'::text, 'evaluacion'::text])))`
- **Políticas:**
  - `project_tenant_isolation` (ALL) USING `(organization_id = vt_current_org())` WITH CHECK `(organization_id = vt_current_org())`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT,UPDATE

## `project_organization`

Saltos desde `need`: 2 · clúster D04 · **0 filas** · 1 índices · RLS: ENABLE + FORCE · `project_organization_tenant_isolation` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `project_id` | uuid | no |  |
| `organization_id` | uuid | no |  |
| `role` | text | no |  |
| `added_at` | timestamp with time zone | no | `now()` |

- **PK:** `(project_id, organization_id)`
- **FK salientes:**
  - `project_organization_organization_id_fkey`: (organization_id) REFERENCES organization(id)
  - `project_organization_project_id_fkey`: (project_id) REFERENCES project(id) ON DELETE CASCADE
- **CHECK (1):**
  - `project_organization_role_check`: `((role = ANY (ARRAY['coejecutora'::text, 'beneficiaria'::text, 'financiadora'::text, 'colaboradora'::text])))`
- **Políticas:**
  - `project_organization_tenant_isolation` (ALL) USING `(EXISTS ( SELECT 1 FROM project p WHERE (p.id = project_organization.project_id)))` WITH CHECK `(EXISTS ( SELECT 1 FROM project p WHERE (p.id = project_organization.project_id)))`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT,UPDATE

## `project_risk`

Saltos desde `need`: 2 · clúster D04 · **0 filas** · 3 índices · RLS: ENABLE + FORCE · `project_risk_tenant_isolation` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `project_id` | uuid | no |  |
| `organization_id` | uuid | no |  |
| `description` | text | no |  |
| `likelihood` | text | no |  |
| `impact` | text | no |  |
| `mitigation` | text | sí |  |
| `status` | text | no | `'abierto'::text` |
| `created_at` | timestamp with time zone | no | `now()` |

- **PK:** `(id)`
- **FK salientes:**
  - `project_risk_organization_id_fkey`: (organization_id) REFERENCES organization(id)
  - `project_risk_project_id_fkey`: (project_id) REFERENCES project(id) ON DELETE CASCADE
- **CHECK (3):**
  - `project_risk_impact_check`: `((impact = ANY (ARRAY['bajo'::text, 'medio'::text, 'alto'::text])))`
  - `project_risk_likelihood_check`: `((likelihood = ANY (ARRAY['baja'::text, 'media'::text, 'alta'::text])))`
  - `project_risk_status_check`: `((status = ANY (ARRAY['abierto'::text, 'mitigado'::text, 'materializado'::text, 'cerrado'::text])))`
- **Políticas:**
  - `project_risk_tenant_isolation` (ALL) USING `(organization_id = vt_current_org())` WITH CHECK `(organization_id = vt_current_org())`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT,UPDATE

## `region`

Saltos desde `need`: 2 · clúster D10 · **16 filas** · 4 índices · RLS: sin RLS

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `codigo` | text | no |  |
| `nombre` | text | no |  |
| `nombre_corto` | text | no |  |
| `orden` | smallint | no |  |

- **PK:** `(codigo)`
- **Únicas:** `region_nombre_corto_key` (nombre_corto) · `region_nombre_key` (nombre) · `region_orden_key` (orden)
- **FK entrantes (2):** `comuna.region_codigo`, `organization_cobertura.region_codigo`
- **CHECK (2):**
  - `region_codigo_check`: `((codigo ~ '^[0-9]{2}$'::text))`
  - `region_orden_check`: `(((orden >= 1) AND (orden <= 16)))`
- **Privilegios de `vt_app_runtime`:** SELECT

## `role_grant`

Saltos desde `need`: 2 · clúster D01 · **0 filas** · 3 índices · RLS: sin RLS

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `vt_identity_id` | uuid | no |  |
| `role` | text | no |  |
| `scope_type` | text | no |  |
| `scope_id` | uuid | sí |  |
| `effect` | text | no | `'allow'::text` |
| `valid_from` | timestamp with time zone | no | `now()` |
| `valid_until` | timestamp with time zone | sí |  |
| `status` | text | no | `'active'::text` |
| `granted_by` | uuid | sí |  |
| `reason` | text | sí |  |
| `created_at` | timestamp with time zone | no | `now()` |

- **PK:** `(id)`
- **Únicas:** `role_grant_unico` (vt_identity_id, role, scope_type, scope_id, effect)
- **FK salientes:**
  - `role_grant_granted_by_fkey`: (granted_by) REFERENCES vt_identity(id)
  - `role_grant_vt_identity_id_fkey`: (vt_identity_id) REFERENCES vt_identity(id)
- **CHECK (4):**
  - `role_grant_ambito_coherente`: `(((scope_type = 'global'::text) = (scope_id IS NULL)))`
  - `role_grant_effect_check`: `((effect = ANY (ARRAY['allow'::text, 'deny'::text])))`
  - `role_grant_scope_type_check`: `((scope_type = ANY (ARRAY['global'::text, 'ecosystem'::text, 'organization'::text, 'unit'::text, 'project'::text, 'object'::text])))`
  - `role_grant_status_check`: `((status = ANY (ARRAY['active'::text, 'suspended'::text, 'revoked'::text])))`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT,UPDATE

## `security_incident`

Saltos desde `need`: 2 · clúster D12 · **0 filas** · 3 índices · RLS: sin RLS

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `detected_at` | timestamp with time zone | no |  |
| `severity` | text | no |  |
| `title` | text | no |  |
| `scope` | text | no |  |
| `impact` | text | no |  |
| `actions` | text | no |  |
| `affected_organizations` | uuid[] | no | `'{}'::uuid[]` |
| `status` | text | no | `'abierto'::text` |
| `closed_at` | timestamp with time zone | sí |  |
| `closure_note` | text | sí |  |
| `reported_by` | uuid | no |  |
| `created_at` | timestamp with time zone | no | `now()` |
| `updated_at` | timestamp with time zone | no | `now()` |
| `decision_de_notificar` | text | no | `'pendiente'::text` |
| `notificada_agencia_en` | timestamp with time zone | sí |  |
| `notificados_titulares_en` | timestamp with time zone | sí |  |
| `notificar_antes_de` | timestamp with time zone | sí |  |
| `motivo_de_la_decision` | text | sí |  |

- **PK:** `(id)`
- **FK salientes:**
  - `security_incident_reported_by_fkey`: (reported_by) REFERENCES vt_identity(id)
- **CHECK (9):**
  - `incidente_campos_con_contenido`: `(((length(btrim(title)) >= 8) AND (length(btrim(scope)) >= 8) AND (length(btrim(impact)) >= 8) AND (length(btrim(actions)) >= 8)))`
  - `incidente_cierre_entero`: `((((status = 'cerrado'::text) = (closed_at IS NOT NULL)) AND ((closed_at IS NULL) = (closure_note IS NULL))))`
  - `incidente_decision_con_respaldo`: `((((decision_de_notificar <> 'notificada'::text) OR (notificada_agencia_en IS NOT NULL)) AND ((decision_de_notificar <> 'no_corresponde'::text) OR (length(btrim(COALESCE(motivo_de_la_decision, ''::text))) >= 20))))`
  - `incidente_decision_conocida`: `((decision_de_notificar = ANY (ARRAY['pendiente'::text, 'no_corresponde'::text, 'notificada'::text])))`
  - `incidente_detectado_antes_de_registrarse`: `((detected_at <= created_at))`
  - `incidente_nota_de_cierre_util`: `(((closure_note IS NULL) OR (length(btrim(closure_note)) >= 20)))`
  - `incidente_notificacion_resuelta`: `(((status <> 'cerrado'::text) OR (decision_de_notificar <> 'pendiente'::text)))`
  - `security_incident_severity_check`: `((severity = ANY (ARRAY['baja'::text, 'media'::text, 'alta'::text, 'critica'::text])))`
  - `security_incident_status_check`: `((status = ANY (ARRAY['abierto'::text, 'contenido'::text, 'cerrado'::text])))`
- **Triggers:** `security_incident_no_se_reescribe` → `security_incident_cerrado_no_se_edita()`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT,UPDATE

## `session`

Saltos desde `need`: 2 · clúster D02 · **0 filas** · 2 índices · RLS: sin RLS (tiene `organization_id`)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `sid` | uuid | no |  |
| `vt_identity_id` | uuid | no |  |
| `organization_id` | uuid | sí |  |
| `membership_id` | uuid | sí |  |
| `role` | text | sí |  |
| `created_at` | timestamp with time zone | no | `now()` |
| `expires_at` | timestamp with time zone | no |  |
| `last_seen_at` | timestamp with time zone | sí |  |

- **PK:** `(sid)`
- **FK salientes:**
  - `session_vt_identity_id_fkey`: (vt_identity_id) REFERENCES vt_identity(id)
- **Privilegios de `vt_app_runtime`:** DELETE,INSERT,SELECT,UPDATE

## `training_enrollment`

Saltos desde `need`: 2 · clúster D08 · **0 filas** · 2 índices · RLS: ENABLE + FORCE · `training_enrollment_propia` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `offer_id` | uuid | no |  |
| `organization_id` | uuid | no |  |
| `person_label` | text | no |  |
| `person_id` | uuid | sí |  |
| `status` | text | no | `'inscrita'::text` |
| `completed_on` | date | sí |  |
| `result` | text | sí |  |
| `result_note` | text | sí |  |
| `created_by` | uuid | sí |  |
| `created_at` | timestamp with time zone | no | `now()` |
| `updated_at` | timestamp with time zone | no | `now()` |

- **PK:** `(id)`
- **FK salientes:**
  - `training_enrollment_created_by_fkey`: (created_by) REFERENCES vt_identity(id)
  - `training_enrollment_offer_id_fkey`: (offer_id) REFERENCES training_offer(id) ON DELETE CASCADE
  - `training_enrollment_organization_id_fkey`: (organization_id) REFERENCES organization(id)
  - `training_enrollment_person_id_fkey`: (person_id) REFERENCES person(id)
- **CHECK (4):**
  - `training_enrollment_finalizada_con_resultado`: `(((status = 'finalizada'::text) = ((completed_on IS NOT NULL) AND (result IS NOT NULL))))`
  - `training_enrollment_persona_dicha`: `((length(btrim(person_label)) >= 2))`
  - `training_enrollment_result_check`: `(((result IS NULL) OR (result = ANY (ARRAY['aprobada'::text, 'reprobada'::text, 'sin_evaluacion'::text]))))`
  - `training_enrollment_status_check`: `((status = ANY (ARRAY['inscrita'::text, 'cursando'::text, 'abandonada'::text, 'finalizada'::text])))`
- **Triggers:** `training_enrollment_finalizada_es_final` → `training_enrollment_finalizada_no_se_reescribe()`
- **Políticas:**
  - `training_enrollment_propia` (ALL) USING `(organization_id = vt_current_org())` WITH CHECK `(organization_id = vt_current_org())`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT,UPDATE

## `training_gap`

Saltos desde `need`: 2 · clúster D08 · **0 filas** · 4 índices · RLS: ENABLE + FORCE · `training_gap_compartida_lectura` (SELECT), `training_gap_propia` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `organization_id` | uuid | no |  |
| `title` | text | no |  |
| `description` | text | sí |  |
| `scope_type` | text | no | `'empresa'::text` |
| `scope_organization_id` | uuid | sí |  |
| `scope_label` | text | sí |  |
| `headcount` | integer | no | `1` |
| `priority` | text | no | `'media'::text` |
| `visibility` | text | no | `'institucional'::text` |
| `status` | text | no | `'abierta'::text` |
| `clusterable` | boolean | sí | `(visibility = 'ecosistema'::text)` |
| `created_by` | uuid | sí |  |
| `created_at` | timestamp with time zone | no | `now()` |
| `updated_at` | timestamp with time zone | no | `now()` |

- **PK:** `(id)`
- **Únicas:** `training_gap_agrupable_uk` (id, clusterable)
- **FK salientes:**
  - `training_gap_created_by_fkey`: (created_by) REFERENCES vt_identity(id)
  - `training_gap_organization_id_fkey`: (organization_id) REFERENCES organization(id)
  - `training_gap_scope_organization_id_fkey`: (scope_organization_id) REFERENCES organization(id)
- **FK entrantes (2):** `training_gap_cluster_member.gap_id,gap_clusterable`, `training_offer_gap.gap_id`
- **CHECK (8):**
  - `training_gap_ambito_es_uno`: `((((scope_type = 'empresa'::text) AND (scope_organization_id IS NOT NULL) AND (scope_label IS NULL)) OR ((scope_type = ANY (ARRAY['sector'::text, 'territorio'::text])) AND (scope_label IS NOT NULL) AND (scope_organization_id IS NULL))))`
  - `training_gap_ecosistema_no_senala_a_terceros`: `(((visibility <> 'ecosistema'::text) OR (scope_type <> 'empresa'::text) OR (scope_organization_id = organization_id)))`
  - `training_gap_headcount_positivo`: `((headcount >= 1))`
  - `training_gap_priority_check`: `((priority = ANY (ARRAY['baja'::text, 'media'::text, 'alta'::text])))`
  - `training_gap_scope_type_check`: `((scope_type = ANY (ARRAY['empresa'::text, 'sector'::text, 'territorio'::text])))`
  - `training_gap_status_check`: `((status = ANY (ARRAY['abierta'::text, 'en_curso'::text, 'cubierta'::text, 'cerrada'::text])))`
  - `training_gap_titulo_util`: `((length(btrim(title)) >= 3))`
  - `training_gap_visibility_check`: `((visibility = ANY (ARRAY['institucional'::text, 'ecosistema'::text])))`
- **Triggers:** `training_gap_al_retirar_se_deshacen_los_grupos` → `training_gap_retirada_deshace_agrupaciones()`
- **Políticas:**
  - `training_gap_compartida_lectura` (SELECT) USING `((visibility = 'ecosistema'::text) AND (organization_id <> vt_current_org()))`
  - `training_gap_propia` (ALL) USING `(organization_id = vt_current_org())` WITH CHECK `(organization_id = vt_current_org())`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT,UPDATE

## `training_gap_cluster`

Saltos desde `need`: 2 · clúster D08 · **0 filas** · 1 índices · RLS: ENABLE + FORCE · `training_gap_cluster_propio` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `organization_id` | uuid | no |  |
| `title` | text | no |  |
| `rationale` | text | sí |  |
| `created_by` | uuid | sí |  |
| `created_at` | timestamp with time zone | no | `now()` |

- **PK:** `(id)`
- **FK salientes:**
  - `training_gap_cluster_created_by_fkey`: (created_by) REFERENCES vt_identity(id)
  - `training_gap_cluster_organization_id_fkey`: (organization_id) REFERENCES organization(id)
- **FK entrantes (1):** `training_gap_cluster_member.cluster_id`
- **CHECK (1):**
  - `training_gap_cluster_titulo_util`: `((length(btrim(title)) >= 3))`
- **Políticas:**
  - `training_gap_cluster_propio` (ALL) USING `(organization_id = vt_current_org())` WITH CHECK `(organization_id = vt_current_org())`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT,UPDATE

## `training_offer`

Saltos desde `need`: 2 · clúster D08 · **0 filas** · 4 índices · RLS: ENABLE + FORCE · `training_offer_propia` (ALL), `training_offer_vigente_lectura` (SELECT)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `organization_id` | uuid | no |  |
| `title` | text | no |  |
| `description` | text | sí |  |
| `modality` | text | no | `'presencial'::text` |
| `hours` | integer | sí |  |
| `level` | text | sí |  |
| `starts_on` | date | sí |  |
| `ends_on` | date | sí |  |
| `visibility` | text | no | `'ecosistema'::text` |
| `status` | text | no | `'borrador'::text` |
| `created_by` | uuid | sí |  |
| `created_at` | timestamp with time zone | no | `now()` |
| `updated_at` | timestamp with time zone | no | `now()` |
| `busqueda` | tsvector | sí | `to_tsvector('spanish'::regconfig, translate(((COALESCE(title, ''::text) \|\| ' '::text) \|…` |

- **PK:** `(id)`
- **FK salientes:**
  - `training_offer_created_by_fkey`: (created_by) REFERENCES vt_identity(id)
  - `training_offer_organization_id_fkey`: (organization_id) REFERENCES organization(id)
- **FK entrantes (2):** `training_enrollment.offer_id`, `training_offer_gap.offer_id`
- **CHECK (6):**
  - `training_offer_fechas_coherentes`: `(((starts_on IS NULL) OR (ends_on IS NULL) OR (ends_on >= starts_on)))`
  - `training_offer_horas_positivas`: `(((hours IS NULL) OR (hours >= 1)))`
  - `training_offer_modality_check`: `((modality = ANY (ARRAY['presencial'::text, 'online'::text, 'mixta'::text])))`
  - `training_offer_status_check`: `((status = ANY (ARRAY['borrador'::text, 'vigente'::text, 'cerrada'::text])))`
  - `training_offer_titulo_util`: `((length(btrim(title)) >= 3))`
  - `training_offer_visibility_check`: `((visibility = ANY (ARRAY['institucional'::text, 'ecosistema'::text])))`
- **Políticas:**
  - `training_offer_propia` (ALL) USING `(organization_id = vt_current_org())` WITH CHECK `(organization_id = vt_current_org())`
  - `training_offer_vigente_lectura` (SELECT) USING `((status = 'vigente'::text) AND (visibility = 'ecosistema'::text) AND (organization_id <> vt_current_org()))`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT,UPDATE

## `unit`

Saltos desde `need`: 2 · clúster D01 · **0 filas** · 5 índices · RLS: ENABLE + FORCE · `unit_tenant_isolation` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `organization_id` | uuid | no |  |
| `parent_id` | uuid | sí |  |
| `name` | text | no |  |
| `depth` | integer | no | `1` |
| `status` | text | no | `'active'::text` |
| `created_by` | uuid | sí |  |
| `created_at` | timestamp with time zone | no | `now()` |

- **PK:** `(id)`
- **Únicas:** `unit_id_por_organizacion` (id, organization_id) · `unit_nombre_unico_entre_hermanas` (organization_id) con expresión
- **FK salientes:**
  - `unit_created_by_fkey`: (created_by) REFERENCES vt_identity(id)
  - `unit_organization_id_fkey`: (organization_id) REFERENCES organization(id)
  - `unit_padre_de_la_misma_organizacion`: (parent_id, organization_id) REFERENCES unit(id, organization_id)
- **FK entrantes (1):** `unit.parent_id,organization_id`
- **CHECK (5):**
  - `unit_no_es_su_propio_padre`: `((parent_id IS DISTINCT FROM id))`
  - `unit_nombre_no_vacio`: `((length(btrim(name)) > 0))`
  - `unit_profundidad_controlada`: `(((depth >= 1) AND (depth <= 5)))`
  - `unit_raiz_es_nivel_uno`: `(((parent_id IS NULL) = (depth = 1)))`
  - `unit_status_check`: `((status = ANY (ARRAY['active'::text, 'inactive'::text])))`
- **Triggers:** `unit_desactivar_mira_las_hijas` → `unit_desactivar_dice_de_las_hijas()`, `unit_no_cuelga_de_apagada` → `unit_no_cuelga_de_una_apagada()`, `unit_no_se_mueve` → `unit_jerarquia_no_se_mueve()`, `unit_profundidad` → `unit_calcula_profundidad()`
- **Políticas:**
  - `unit_tenant_isolation` (ALL) USING `(organization_id = vt_current_org())` WITH CHECK `(organization_id = vt_current_org())`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT,UPDATE

## `vt_session`

Saltos desde `need`: 2 · clúster D02 · **35 filas** · 4 índices · RLS: sin RLS (tiene `organization_id`)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `sid_hash` | text | no |  |
| `vt_identity_id` | uuid | no |  |
| `active_membership_id` | uuid | sí |  |
| `organization_id` | uuid | sí |  |
| `connection` | text | sí |  |
| `created_at` | timestamp with time zone | no | `now()` |
| `last_seen_at` | timestamp with time zone | no | `now()` |
| `idle_expires_at` | timestamp with time zone | no |  |
| `absolute_expires_at` | timestamp with time zone | no |  |
| `revoked_at` | timestamp with time zone | sí |  |
| `revoked_reason` | text | sí |  |

- **PK:** `(id)`
- **Únicas:** `vt_session_sid_hash_key` (sid_hash)
- **FK salientes:**
  - `vt_session_active_membership_id_fkey`: (active_membership_id) REFERENCES membership(id)
  - `vt_session_membresia_de_su_org`: (active_membership_id, organization_id) REFERENCES membership(id, organization_id)
  - `vt_session_organization_id_fkey`: (organization_id) REFERENCES organization(id)
  - `vt_session_vt_identity_id_fkey`: (vt_identity_id) REFERENCES vt_identity(id)
- **CHECK (2):**
  - `vt_session_contexto_coherente`: `(((active_membership_id IS NULL) = (organization_id IS NULL)))`
  - `vt_session_revoked_reason_check`: `((revoked_reason = ANY (ARRAY['logout'::text, 'rotacion'::text, 'membresia_revocada'::text, 'expiracion'::text, 'admin'::text])))`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT,UPDATE

## `agreement_project`

Saltos desde `need`: 3 · clúster D06 · **0 filas** · 1 índices · RLS: ENABLE + FORCE · `agreement_project_tenant_isolation` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `agreement_id` | uuid | no |  |
| `project_id` | uuid | no |  |
| `linked_at` | timestamp with time zone | no | `now()` |

- **PK:** `(agreement_id, project_id)`
- **FK salientes:**
  - `agreement_project_agreement_id_fkey`: (agreement_id) REFERENCES agreement(id) ON DELETE CASCADE
  - `agreement_project_project_id_fkey`: (project_id) REFERENCES project(id) ON DELETE CASCADE
- **Políticas:**
  - `agreement_project_tenant_isolation` (ALL) USING `(EXISTS ( SELECT 1 FROM agreement a WHERE (a.id = agreement_project.agreement_id)))` WITH CHECK `(EXISTS ( SELECT 1 FROM agreement a WHERE (a.id = agreement_project.agreement_id)))`
- **Privilegios de `vt_app_runtime`:** DELETE,INSERT,SELECT

## `ai_agent`

Saltos desde `need`: 3 · clúster D11 · **11 filas** · 1 índices · RLS: sin RLS

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `code` | text | no |  |
| `name` | text | no |  |
| `purpose` | text | no |  |
| `enabled` | boolean | no | `true` |
| `provider` | text | sí |  |
| `model` | text | sí |  |
| `hitl_level` | text | no |  |
| `prompt_version` | text | sí |  |
| `created_at` | timestamp with time zone | no | `now()` |

- **PK:** `(code)`
- **FK entrantes (1):** `ai_interaction.agent_code`
- **CHECK (5):**
  - `ai_agent_code_de_anx09`: `((code = ANY (ARRAY['AI-01'::text, 'AI-02'::text, 'AI-03'::text, 'AI-04'::text, 'AI-05'::text, 'AI-06'::text, 'AI-07'::text, 'AI-08'::text, 'AI-09'::text, 'AI-10'::text, 'AI-11'::text])))`
  - `ai_agent_hitl_de_anx09`: `((hitl_level = ANY (ARRAY['HITL-1'::text, 'HITL-1/2'::text, 'HITL-2'::text, 'HITL-2/3'::text])))`
  - `ai_agent_model_dicho`: `(((model IS NULL) OR (length(btrim(model)) >= 1)))`
  - `ai_agent_nombre_dicho`: `(((length(btrim(name)) >= 1) AND (length(btrim(purpose)) >= 1)))`
  - `ai_agent_provider_normalizado`: `(((provider IS NULL) OR ((length(btrim(provider)) >= 1) AND (provider = lower(btrim(provider))))))`
- **Privilegios de `vt_app_runtime`:** SELECT

## `capability_taxonomy`

Saltos desde `need`: 3 · clúster D05 · **0 filas** · 3 índices · RLS: sin RLS

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `code` | text | no |  |
| `label` | text | no |  |
| `parent_id` | uuid | sí |  |
| `created_at` | timestamp with time zone | no | `now()` |

- **PK:** `(id)`
- **Únicas:** `capability_taxonomy_code_key` (code)
- **FK salientes:**
  - `capability_taxonomy_parent_id_fkey`: (parent_id) REFERENCES capability_taxonomy(id)
- **FK entrantes (3):** `capability.taxonomy_id`, `capability_taxonomy.parent_id`, `challenge_taxonomy.taxonomy_id`
- **CHECK (1):**
  - `capability_taxonomy_no_autopadre`: `((parent_id IS DISTINCT FROM id))`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT,UPDATE

## `funding_prescreen_criterion`

Saltos desde `need`: 3 · clúster D07 · **0 filas** · 2 índices · RLS: ENABLE + FORCE · `funding_prescreen_criterion_tenant_isolation` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `prescreen_id` | uuid | no |  |
| `label` | text | no |  |
| `status` | text | no |  |
| `note` | text | sí |  |

- **PK:** `(id)`
- **FK salientes:**
  - `funding_prescreen_criterion_prescreen_id_fkey`: (prescreen_id) REFERENCES funding_prescreen(id) ON DELETE CASCADE
- **CHECK (2):**
  - `funding_prescreen_criterion_label`: `((length(btrim(label)) >= 3))`
  - `funding_prescreen_criterion_status_check`: `((status = ANY (ARRAY['cumplido'::text, 'faltante'::text, 'dudoso'::text])))`
- **Políticas:**
  - `funding_prescreen_criterion_tenant_isolation` (ALL) USING `(EXISTS ( SELECT 1 FROM funding_prescreen p WHERE (p.id = funding_prescreen_criterion.prescreen_id)))` WITH CHECK `(EXISTS ( SELECT 1 FROM funding_prescreen p WHERE (p.id = funding_prescreen_criterion.prescreen_id)))`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT

## `internship_assignment`

Saltos desde `need`: 3 · clúster D08 · **0 filas** · 2 índices · RLS: ENABLE + FORCE · `internship_assignment_partes` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `application_id` | uuid | no |  |
| `application_assignable` | boolean | no | `true` |
| `tutor_membership_id` | uuid | sí |  |
| `starts_on` | date | no |  |
| `ends_on` | date | sí |  |
| `status` | text | no | `'en_curso'::text` |
| `closing_note` | text | sí |  |
| `created_at` | timestamp with time zone | no | `now()` |
| `updated_at` | timestamp with time zone | no | `now()` |

- **PK:** `(id)`
- **Únicas:** `internship_assignment_unica` (application_id)
- **FK salientes:**
  - `internship_assignment_de_seleccionada`: (application_id, application_assignable) REFERENCES internship_application(id, assignable)
  - `internship_assignment_tutor_membership_id_fkey`: (tutor_membership_id) REFERENCES membership(id)
- **FK entrantes (1):** `internship_checkpoint.assignment_id`
- **CHECK (4):**
  - `internship_assignment_assignable`: `(application_assignable)`
  - `internship_assignment_cierre_coherente`: `(((status = ANY (ARRAY['completada'::text, 'interrumpida'::text])) = (length(btrim(COALESCE(closing_note, ''::text))) >= 10)))`
  - `internship_assignment_fechas`: `(((ends_on IS NULL) OR (ends_on >= starts_on)))`
  - `internship_assignment_status_check`: `((status = ANY (ARRAY['en_curso'::text, 'completada'::text, 'interrumpida'::text])))`
- **Políticas:**
  - `internship_assignment_partes` (ALL) USING `(EXISTS ( SELECT 1 FROM internship_application a WHERE (a.id = internship_assignment.application_id)))` WITH CHECK `(EXISTS ( SELECT 1 FROM internship_application a WHERE (a.id = internship_assignment.application_id)))`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT,UPDATE

## `internship_requirement`

Saltos desde `need`: 3 · clúster D08 · **0 filas** · 1 índices · RLS: ENABLE + FORCE · `internship_requirement_tenant_isolation` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `opportunity_id` | uuid | no |  |
| `label` | text | no |  |
| `mandatory` | boolean | no | `true` |

- **PK:** `(id)`
- **FK salientes:**
  - `internship_requirement_opportunity_id_fkey`: (opportunity_id) REFERENCES internship_opportunity(id) ON DELETE CASCADE
- **CHECK (1):**
  - `internship_requirement_label`: `((length(btrim(label)) >= 3))`
- **Políticas:**
  - `internship_requirement_tenant_isolation` (ALL) USING `(EXISTS ( SELECT 1 FROM internship_opportunity o WHERE (o.id = internship_requirement.opportunity_id)))` WITH CHECK `(EXISTS ( SELECT 1 FROM internship_opportunity o WHERE ((o.id = internship_requirement.opportunity_id) AND (o.organization_id = vt_current_org()))))`
- **Privilegios de `vt_app_runtime`:** DELETE,INSERT,SELECT

## `meeting_participant`

Saltos desde `need`: 3 · clúster D06 · **0 filas** · 3 índices · RLS: ENABLE + FORCE · `meeting_participant_tenant_isolation` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` |
| `meeting_id` | uuid | no |  |
| `membership_id` | uuid | sí |  |
| `external_label` | text | sí |  |
| `role` | text | no | `'asistente'::text` |
| `attended` | boolean | no | `true` |
| `added_at` | timestamp with time zone | no | `now()` |

- **PK:** `(id)`
- **Únicas:** `meeting_participant_unico` (meeting_id, membership_id)
- **FK salientes:**
  - `meeting_participant_meeting_id_fkey`: (meeting_id) REFERENCES meeting(id) ON DELETE CASCADE
  - `meeting_participant_membership_id_fkey`: (membership_id) REFERENCES membership(id)
- **CHECK (2):**
  - `meeting_participant_identificado`: `((((membership_id IS NOT NULL) AND (external_label IS NULL)) OR ((membership_id IS NULL) AND (length(btrim(COALESCE(external_label, ''::text))) >= 2))))`
  - `meeting_participant_role_check`: `((role = ANY (ARRAY['convoca'::text, 'asistente'::text, 'invitado'::text, 'contraparte'::text])))`
- **Políticas:**
  - `meeting_participant_tenant_isolation` (ALL) USING `(EXISTS ( SELECT 1 FROM meeting m WHERE (m.id = meeting_participant.meeting_id)))` WITH CHECK `(EXISTS ( SELECT 1 FROM meeting m WHERE (m.id = meeting_participant.meeting_id)))`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT,UPDATE

## `project_member`

Saltos desde `need`: 3 · clúster D04 · **0 filas** · 1 índices · RLS: ENABLE + FORCE · `project_member_tenant_isolation` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `project_id` | uuid | no |  |
| `membership_id` | uuid | no |  |
| `role` | text | no |  |
| `added_at` | timestamp with time zone | no | `now()` |

- **PK:** `(project_id, membership_id)`
- **FK salientes:**
  - `project_member_membership_id_fkey`: (membership_id) REFERENCES membership(id)
  - `project_member_project_id_fkey`: (project_id) REFERENCES project(id) ON DELETE CASCADE
- **CHECK (1):**
  - `project_member_role_check`: `((role = ANY (ARRAY['responsable'::text, 'participante'::text, 'tutor'::text, 'contraparte'::text])))`
- **Políticas:**
  - `project_member_tenant_isolation` (ALL) USING `(EXISTS ( SELECT 1 FROM project p WHERE (p.id = project_member.project_id)))` WITH CHECK `(EXISTS ( SELECT 1 FROM project p WHERE (p.id = project_member.project_id)))`
- **Privilegios de `vt_app_runtime`:** INSERT,SELECT,UPDATE

## `training_gap_cluster_member`

Saltos desde `need`: 3 · clúster D08 · **0 filas** · 1 índices · RLS: ENABLE + FORCE · `training_gap_cluster_member_del_grupo` (ALL), `training_gap_cluster_member_su_brecha_la_retira` (DELETE), `training_gap_cluster_member_su_brecha_la_ve` (SELECT)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `cluster_id` | uuid | no |  |
| `gap_id` | uuid | no |  |
| `gap_clusterable` | boolean | no | `true` |
| `added_at` | timestamp with time zone | no | `now()` |

- **PK:** `(cluster_id, gap_id)`
- **FK salientes:**
  - `training_gap_cluster_member_brecha_compartida`: (gap_id, gap_clusterable) REFERENCES training_gap(id, clusterable)
  - `training_gap_cluster_member_cluster_id_fkey`: (cluster_id) REFERENCES training_gap_cluster(id) ON DELETE CASCADE
- **CHECK (1):**
  - `training_gap_cluster_member_solo_compartidas`: `(gap_clusterable)`
- **Políticas:**
  - `training_gap_cluster_member_del_grupo` (ALL) USING `(EXISTS ( SELECT 1 FROM training_gap_cluster c WHERE ((c.id = training_gap_cluster_member.cluster_id) AND (c.organization_id = vt_current_org()))))` WITH CHECK `(EXISTS ( SELECT 1 FROM training_gap_cluster c WHERE ((c.id = training_gap_cluster_member.cluster_id) AND (c.organization_id = vt_current_org()))))`
  - `training_gap_cluster_member_su_brecha_la_retira` (DELETE) USING `(EXISTS ( SELECT 1 FROM training_gap g WHERE ((g.id = training_gap_cluster_member.gap_id) AND (g.organization_id = vt_current_org()))))`
  - `training_gap_cluster_member_su_brecha_la_ve` (SELECT) USING `(EXISTS ( SELECT 1 FROM training_gap g WHERE ((g.id = training_gap_cluster_member.gap_id) AND (g.organization_id = vt_current_org()))))`
- **Privilegios de `vt_app_runtime`:** DELETE,INSERT,SELECT

## `training_offer_gap`

Saltos desde `need`: 3 · clúster D08 · **0 filas** · 1 índices · RLS: ENABLE + FORCE · `training_offer_gap_de_su_oferta` (ALL)

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `offer_id` | uuid | no |  |
| `gap_id` | uuid | no |  |
| `linked_at` | timestamp with time zone | no | `now()` |

- **PK:** `(offer_id, gap_id)`
- **FK salientes:**
  - `training_offer_gap_gap_id_fkey`: (gap_id) REFERENCES training_gap(id) ON DELETE CASCADE
  - `training_offer_gap_offer_id_fkey`: (offer_id) REFERENCES training_offer(id) ON DELETE CASCADE
- **Políticas:**
  - `training_offer_gap_de_su_oferta` (ALL) USING `(EXISTS ( SELECT 1 FROM training_offer o WHERE ((o.id = training_offer_gap.offer_id) AND (o.organization_id = vt_current_org()))))` WITH CHECK `(EXISTS ( SELECT 1 FROM training_offer o WHERE ((o.id = training_offer_gap.offer_id) AND (o.organization_id = vt_current_org()))))`
- **Privilegios de `vt_app_runtime`:** DELETE,INSERT,SELECT

## `auth_transaction`

Saltos desde `need`: ∞ · clúster D02 · **1 filas** · 2 índices · RLS: sin RLS

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `state_hash` | text | no |  |
| `code_verifier` | text | no |  |
| `nonce_hash` | text | no |  |
| `connection` | text | sí |  |
| `redirect_to` | text | sí |  |
| `created_at` | timestamp with time zone | no | `now()` |
| `expires_at` | timestamp with time zone | no |  |
| `consumed_at` | timestamp with time zone | sí |  |

- **PK:** `(state_hash)`
- **Privilegios de `vt_app_runtime`:** DELETE,INSERT,SELECT,UPDATE

## `rate_limit_counter`

Saltos desde `need`: ∞ · clúster D12 · **3 filas** · 2 índices · RLS: sin RLS

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `bucket` | text | no |  |
| `subject` | text | no |  |
| `window_start` | timestamp with time zone | no |  |
| `hits` | integer | no | `0` |

- **PK:** `(bucket, subject, window_start)`
- **CHECK (2):**
  - `rate_limit_hits_no_negativo`: `((hits >= 0))`
  - `rate_limit_sujeto_sin_espacios`: `((subject ~ '^[A-Za-z0-9_.:-]{1,200}$'::text))`
- **Privilegios de `vt_app_runtime`:** DELETE,INSERT,SELECT,UPDATE

## `schema_migration`

Saltos desde `need`: ∞ · clúster D12 · **67 filas** · 1 índices · RLS: sin RLS

| Columna | Tipo | Nulo | Por defecto |
|---|---|---|---|
| `nombre` | text | no |  |
| `sello` | text | no |  |
| `aplicada_en` | timestamp with time zone | no | `now()` |

- **PK:** `(nombre)`
- **Privilegios de `vt_app_runtime`:** ninguno

## Vistas

### `active_membership`

8 filas · opciones: security_invoker=true

```sql
SELECT id,
    vt_identity_id,
    organization_id,
    role,
    status,
    valid_from,
    valid_until
   FROM membership
  WHERE status = 'active'::text AND valid_from <= now() AND (valid_until IS NULL OR valid_until > now());
```

### `active_role_grant`

8 filas · opciones: ninguna (**sin `security_invoker`**: se evalúa con los privilegios de su dueño)

```sql
SELECT g.vt_identity_id,
    g.role,
    g.scope_type,
    g.scope_id,
    g.effect
   FROM role_grant g
  WHERE g.status = 'active'::text AND g.valid_from <= now() AND (g.valid_until IS NULL OR g.valid_until > now())
UNION ALL
 SELECT m.vt_identity_id,
    m.role,
    'organization'::text AS scope_type,
    m.organization_id AS scope_id,
    'allow'::text AS effect
   FROM active_membership m;
```

### `organization_cobertura_comuna`

0 filas · opciones: security_invoker=true

```sql
SELECT DISTINCT oc.organization_id,
    c.cut AS comuna_cut,
    c.region_codigo
   FROM organization_cobertura oc
     JOIN comuna c ON oc.comuna_cut IS NOT NULL AND c.cut = oc.comuna_cut OR oc.comuna_cut IS NULL AND c.region_codigo = oc.region_codigo;
```

