# MER real — de la necesidad hacia afuera

> **GENERADO** por `generar.mjs` desde el catálogo de la base `vt_modelo_298` (PostgreSQL 18.6), construida desde cero con `db/migrations`. No se edita a mano.
> Esquemas que no son del sistema: `public`. Tablas: **73** · vistas: 3 · claves foráneas: 159.

Cómo leerlo: cada línea es una clave foránea del catálogo. `||--o{` es uno a muchos obligatorio; `|o--o{` es uno a muchos con la hija nulable; `o|` al final es uno a uno (la columna es única). Las líneas punteadas **no** son claves foráneas: son pares `(subject_type, subject_id)` que nombran una necesidad sin que el motor lo compruebe.

## 1. La necesidad y lo que la toca directamente

```mermaid
erDiagram
  need ||--o{ ai_suggestion : "need_id, organization_id (compuesta)"
  vt_identity |o--o{ challenge : "closed_by"
  vt_identity ||--o{ challenge : "created_by"
  need |o--o{ challenge : "need_id"
  organization ||--o{ challenge : "organization_id"
  vt_identity |o--o{ challenge : "reviewed_by"
  need |o--o{ file_asset : "need_id"
  organization ||--o{ file_asset : "organization_id"
  vt_identity ||--o{ file_asset : "uploaded_by"
  comuna |o--o{ need : "commune_cut"
  vt_identity ||--o{ need : "created_by"
  organization ||--o{ need : "organization_id"
  comuna |o--o{ organization : "comuna_cut"
  need ||..o{ ai_interaction : "subject_id SIN clave foránea y sin CHECK de tipo"
  need ||..o{ audit_event : "subject_id SIN clave foránea y sin CHECK de tipo"
  need ||..o{ field_origin : "subject_id SIN clave foránea"
  need ||..o{ meeting : "subject_id SIN clave foránea"
```

## 2. Cadena de negocio hasta tres saltos (sin pasar por organización, identidad ni persona)

Sin esos tres ejes, lo que queda es por dónde avanza de verdad una necesidad: desafío, clasificación, candidatos, proyecto.

```mermaid
erDiagram
  project ||--o{ agreement_project : "project_id"
  need ||--o{ ai_suggestion : "need_id, organization_id (compuesta)"
  capability_taxonomy |o--o{ capability : "taxonomy_id"
  capability_taxonomy |o--o{ capability_taxonomy : "parent_id"
  need |o--o{ challenge : "need_id"
  challenge ||--o{ challenge_taxonomy : "challenge_id, organization_id (compuesta)"
  capability_taxonomy ||--o{ challenge_taxonomy : "taxonomy_id"
  match_candidate ||--o{ collaboration_invitation : "candidate_id, candidate_invitable (compuesta)"
  region ||--o{ comuna : "region_codigo"
  file_asset |o--o{ deliverable : "evidence_file_id"
  project ||--o{ deliverable : "project_id"
  need |o--o{ file_asset : "need_id"
  project |o--o{ funding_application : "project_id"
  funding_application ||--o{ funding_application_item : "application_id"
  file_asset |o--o{ funding_application_item : "file_id"
  capability ||--o{ match_candidate : "capability_id"
  challenge ||--o{ match_candidate : "challenge_id"
  challenge ||--o{ match_candidate : "challenge_id, desafio_en_matching (compuesta)"
  project ||--o{ milestone : "project_id"
  comuna |o--o{ need : "commune_cut"
  comuna |o--o{ organization_cobertura : "comuna_cut"
  region ||--o{ organization_cobertura : "region_codigo"
  challenge |o--o{ project : "challenge_id"
  project ||--o{ project_member : "project_id"
  project ||--o{ project_organization : "project_id"
  project ||--o{ project_risk : "project_id"
```

## 3. Distancia de cada tabla a `need`

### Por cualquier clave foránea (70 de 73 con camino)

| Saltos desde `need` | Tablas | Cuáles |
|---|---|---|
| 0 | 1 | `need` |
| 1 | 6 | `ai_suggestion`, `challenge`, `comuna`, `file_asset`, `organization`, `vt_identity` |
| 2 | 53 | `agreement`, `agreement_organization`, `ai_interaction`, `audit_event`, `auth_event`, `authentication_identity`, `capability`, `challenge_taxonomy`, `collaboration_invitation`, `deliverable`, `field_origin`, `funding_application`, `funding_application_item`, `funding_application_party`, `funding_call`, `funding_instrument`, `funding_prescreen`, `funding_source`, `idempotency_record`, `identity_link_request`, `indicator_definition`, `indicator_measurement`, `internship_application`, `internship_checkpoint`, `internship_opportunity`, `knowledge_asset`, `knowledge_lesson`, `match_candidate`, `meeting`, `meeting_agreement`, `meeting_minutes`, `membership`, `membership_pendiente`, `membership_substitution`, `milestone`, `organization_cobertura`, `person`, `platform_admin`, `platform_admin_pendiente`, `privacy_request`, `project`, `project_organization`, `project_risk`, `region`, `role_grant`, `security_incident`, `session`, `training_enrollment`, `training_gap`, `training_gap_cluster`, `training_offer`, `unit`, `vt_session` |
| 3 | 10 | `agreement_project`, `ai_agent`, `capability_taxonomy`, `funding_prescreen_criterion`, `internship_assignment`, `internship_requirement`, `meeting_participant`, `project_member`, `training_gap_cluster_member`, `training_offer_gap` |
| sin camino | 3 | `auth_transaction`, `rate_limit_counter`, `schema_migration` |

### Por la cadena de negocio (41 de 73 con camino)

| Saltos desde `need` | Tablas | Cuáles |
|---|---|---|
| 0 | 1 | `need` |
| 1 | 4 | `ai_suggestion`, `challenge`, `comuna`, `file_asset` |
| 2 | 7 | `challenge_taxonomy`, `deliverable`, `funding_application_item`, `match_candidate`, `organization_cobertura`, `project`, `region` |
| 3 | 9 | `agreement_project`, `capability`, `capability_taxonomy`, `collaboration_invitation`, `funding_application`, `milestone`, `project_member`, `project_organization`, `project_risk` |
| 4 | 4 | `agreement`, `funding_application_party`, `funding_call`, `membership` |
| 5 | 8 | `agreement_organization`, `funding_instrument`, `funding_prescreen`, `internship_assignment`, `meeting_agreement`, `meeting_participant`, `membership_substitution`, `vt_session` |
| 6 | 5 | `funding_prescreen_criterion`, `funding_source`, `internship_application`, `internship_checkpoint`, `meeting` |
| 7 | 2 | `internship_opportunity`, `meeting_minutes` |
| 8 | 1 | `internship_requirement` |
| sin camino | 32 | `ai_agent`, `ai_interaction`, `audit_event`, `auth_event`, `auth_transaction`, `authentication_identity`, `field_origin`, `idempotency_record`, `identity_link_request`, `indicator_definition`, `indicator_measurement`, `knowledge_asset`, `knowledge_lesson`, `membership_pendiente`, `organization`, `person`, `platform_admin`, `platform_admin_pendiente`, `privacy_request`, `rate_limit_counter`, `role_grant`, `schema_migration`, `security_incident`, `session`, `training_enrollment`, `training_gap`, `training_gap_cluster`, `training_gap_cluster_member`, `training_offer`, `training_offer_gap`, `unit`, `vt_identity` |

## 4. Referencias sin clave foránea que pueden nombrar una necesidad

| Tabla | Tipos que admite el CHECK | ¿Clave foránea a `need`? |
|---|---|---|
| `ai_interaction` | **sin CHECK: cualquier texto** | no |
| `audit_event` | **sin CHECK: cualquier texto** | no |
| `field_origin` | `need`, `challenge` | no |
| `file_asset` | `meeting`, `project`, `challenge`, `agreement`, `funding_application_item` | sí, además (`need_id`) |
| `funding_prescreen` | `project`, `challenge`, `organization` | no |
| `internship_opportunity` | `challenge`, `project` | no |
| `meeting` | `need`, `challenge`, `project` | no |

## 5. Vistas

- `active_membership`
- `active_role_grant`
- `organization_cobertura_comuna`
