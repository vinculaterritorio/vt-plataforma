# MER real — de la necesidad hacia afuera

> **GENERADO — no editar a mano.** `node docs/datos/MODELO_REAL_2026-10-02/generar.mjs`.
> Base medida: `vt` en el contenedor local `vt_postgres` (socket local, PostgreSQL 18.6, sesión de sólo lectura = on), el 02-10-2026.
> Catálogo: `docs/architecture/generated/` (`pnpm docs:inventario`). Producción **no** se consultó.

Modelo entidad-relación **tal como lo sostiene el catálogo**: sólo aparece una relación si hay una clave foránea que la obliga. La cardinalidad se deduce de la clave: columna NOT NULL → exactamente una madre (`||`); nulable → cero o una (`|o`); columna única → a lo sumo una hija (`o|`); si no, cero o muchas (`o{`). Una tabla cuya clave primaria son sólo dos claves foráneas se dibuja como relación N:M. Lo que el esquema **no** obliga (referencias por par tipo/id, columnas sin clave) va en tablas aparte: no son relaciones, son convenciones del código.

**Denominador:** 73 tablas, 3 vistas, 159 claves foráneas (69 nulables, 11 compuestas).

## 1. Anillos: a cuántos saltos de clave foránea queda cada tabla de `need`

| Saltos | Tablas | Cuáles |
|---|---|---|
| 0 | 1 | `need` |
| 1 | 6 | `ai_suggestion`, `challenge`, `comuna`, `file_asset`, `organization`, `vt_identity` |
| 2 | 53 | `agreement`, `agreement_organization`, `ai_interaction`, `audit_event`, `auth_event`, `authentication_identity`, `capability`, `challenge_taxonomy`, `collaboration_invitation`, `deliverable`, `field_origin`, `funding_application`, `funding_application_item`, `funding_application_party`, `funding_call`, `funding_instrument`, `funding_prescreen`, `funding_source`, `idempotency_record`, `identity_link_request`, `indicator_definition`, `indicator_measurement`, `internship_application`, `internship_checkpoint`, `internship_opportunity`, `knowledge_asset`, `knowledge_lesson`, `match_candidate`, `meeting`, `meeting_agreement`, `meeting_minutes`, `membership`, `membership_pendiente`, `membership_substitution`, `milestone`, `organization_cobertura`, `person`, `platform_admin`, `platform_admin_pendiente`, `privacy_request`, `project`, `project_organization`, `project_risk`, `region`, `role_grant`, `security_incident`, `session`, `training_enrollment`, `training_gap`, `training_gap_cluster`, `training_offer`, `unit`, `vt_session` |
| 3 | 10 | `agreement_project`, `ai_agent`, `capability_taxonomy`, `funding_prescreen_criterion`, `internship_assignment`, `internship_requirement`, `meeting_participant`, `project_member`, `training_gap_cluster_member`, `training_offer_gap` |
| ∞ | 3 | `auth_transaction`, `rate_limit_counter`, `schema_migration` |

«∞» = ninguna cadena de claves foráneas la une con `need`. El salto 2 es tan ancho porque `organization` y `vt_identity` son madres de casi todo: estar a dos saltos por esa vía no dice que la tabla tenga que ver con la necesidad. La lectura útil es la del apartado 3.

## 2. La necesidad y su primer anillo

```mermaid
erDiagram
  need ||--o{ ai_suggestion : "need_id,organization_id"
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
```

| Hija | Columnas | Madre | ¿Nulable? | ¿Única? | Al borrar la madre | Cardinalidad |
|---|---|---|---|---|---|---|
| `ai_suggestion` | `need_id,organization_id` | `need` | no | no | CASCADE | 1..N : 1 (hijo obligatorio) |
| `challenge` | `need_id` | `need` | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| `file_asset` | `need_id` | `need` | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| `need` | `commune_cut` | `comuna` | sí | no | SET NULL | 0..N : 0..1 (hijo opcional) |
| `need` | `created_by` | `vt_identity` | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| `need` | `organization_id` | `organization` | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |

### Lo que apunta a la necesidad **sin** clave foránea

| Tabla | Par de columnas | Tipos que admite el CHECK | ¿Admite `need`? |
|---|---|---|---|
| `ai_interaction` | `subject_type` / `subject_id` | **sin CHECK: cualquier texto** | por convención del código |
| `audit_event` | `subject_type` / `subject_id` | **sin CHECK: cualquier texto** | por convención del código |
| `field_origin` | `subject_type` / `subject_id` | need · challenge | sí |
| `file_asset` | `subject_type` / `subject_id` | meeting · project · challenge · agreement · funding_application_item | no |
| `funding_prescreen` | `subject_type` / `subject_id` | project · challenge · organization | no |
| `internship_opportunity` | `subject_type` / `subject_id` | challenge · project | no |
| `knowledge_asset` | `source_type` / `source_id` | project · challenge · need · meeting · externo | sí |
| `meeting` | `subject_type` / `subject_id` | need · challenge · project | sí |
| `role_grant` | `scope_type` / `scope_id` | global · ecosystem · organization · unit · project · object | no |

Ninguna de estas filas tiene integridad referencial: si la necesidad se borra, la fila queda apuntando a nada, y el motor no impide escribir un `subject_id` que no exista o que sea de otro tipo.

## 3. De la necesidad al proyecto: la cadena que sí sostiene el esquema

```mermaid
erDiagram
  challenge }o--o{ capability_taxonomy : "N:M vía challenge_taxonomy"
  agreement }o--o{ project : "N:M vía agreement_project"
  capability_taxonomy |o--o{ capability : "taxonomy_id"
  capability_taxonomy |o--o{ capability_taxonomy : "parent_id"
  need |o--o{ challenge : "need_id"
  match_candidate ||--o{ collaboration_invitation : "candidate_id,candidate_invitable"
  project |o--o{ funding_application : "project_id"
  capability ||--o{ match_candidate : "capability_id"
  challenge ||--o{ match_candidate : "challenge_id"
  challenge ||--o{ match_candidate : "challenge_id,desafio_en_matching"
  challenge |o--o{ project : "challenge_id"
  project ||--o{ project_organization : "project_id"
```

| Hija | Columnas | Madre | ¿Nulable? | Al borrar la madre |
|---|---|---|---|---|
| `agreement_project` | `agreement_id` | `agreement` | no | CASCADE |
| `agreement_project` | `project_id` | `project` | no | CASCADE |
| `capability` | `taxonomy_id` | `capability_taxonomy` | sí | NO ACTION |
| `capability_taxonomy` | `parent_id` | `capability_taxonomy` | sí | NO ACTION |
| `challenge` | `need_id` | `need` | sí | NO ACTION |
| `challenge_taxonomy` | `challenge_id,organization_id` | `challenge` | no | CASCADE |
| `challenge_taxonomy` | `taxonomy_id` | `capability_taxonomy` | no | NO ACTION |
| `collaboration_invitation` | `candidate_id,candidate_invitable` | `match_candidate` | no | NO ACTION |
| `funding_application` | `project_id` | `project` | sí | NO ACTION |
| `match_candidate` | `capability_id` | `capability` | no | NO ACTION |
| `match_candidate` | `challenge_id` | `challenge` | no | CASCADE |
| `match_candidate` | `challenge_id,desafio_en_matching` | `challenge` | no | NO ACTION |
| `project` | `challenge_id` | `challenge` | sí | NO ACTION |
| `project_organization` | `project_id` | `project` | no | CASCADE |

## 4. Por clúster (los 12 de `docs/architecture/clusters.json`)

### D01 — Identidad y tenencia (11 tablas)

```mermaid
erDiagram
  vt_identity ||--o{ authentication_identity : "vt_identity_id"
  organization |o--o{ membership : "last_organization_id"
  organization ||--o{ membership : "organization_id"
  vt_identity ||--o{ membership : "vt_identity_id"
  vt_identity |o--o{ membership_pendiente : "concedida_a"
  vt_identity ||--o{ membership_pendiente : "invitada_por"
  organization ||--o{ membership_pendiente : "organization_id"
  organization ||--o{ membership_substitution : "organization_id"
  vt_identity |o--o{ membership_substitution : "performed_by"
  membership ||--o{ membership_substitution : "outgoing_membership_id,organization_id,role"
  membership ||--o{ membership_substitution : "successor_membership_id,organization_id,role"
  vt_identity |o--o{ platform_admin : "granted_by"
  vt_identity ||--o| platform_admin : "vt_identity_id"
  vt_identity |o--o{ platform_admin_pendiente : "concedida_a"
  vt_identity |o--o{ platform_admin_pendiente : "registrada_por"
  vt_identity |o--o{ role_grant : "granted_by"
  vt_identity ||--o{ role_grant : "vt_identity_id"
  vt_identity |o--o{ unit : "created_by"
  organization ||--o{ unit : "organization_id"
  unit |o--o{ unit : "parent_id,organization_id"
  person ||--o| vt_identity : "person_id"
```

Claves hacia otros clústeres: `comuna` ×1.

### D02 — Sesión y acceso (5 tablas)

```mermaid
erDiagram

  vt_session
  session
  auth_transaction
  auth_event
  identity_link_request
```

Sin relación dentro del clúster: `vt_session`, `session`, `auth_transaction`, `auth_event`, `identity_link_request`.
Claves hacia otros clústeres: `vt_identity` ×6, `membership` ×2, `organization` ×1.

### D03 — Necesidad y desafío (3 tablas)

```mermaid
erDiagram
  need |o--o{ challenge : "need_id"
  challenge ||--o{ challenge_taxonomy : "challenge_id,organization_id"
```

Claves hacia otros clústeres: `vt_identity` ×5, `organization` ×3, `capability_taxonomy` ×1, `comuna` ×1.

### D04 — Proyectos (6 tablas)

```mermaid
erDiagram
  project ||--o{ deliverable : "project_id"
  project ||--o{ milestone : "project_id"
  project ||--o{ project_member : "project_id"
  project ||--o{ project_organization : "project_id"
  project ||--o{ project_risk : "project_id"
```

Claves hacia otros clústeres: `organization` ×5, `file_asset` ×1, `challenge` ×1, `vt_identity` ×1, `membership` ×1.

### D05 — Capacidades y matching (4 tablas)

```mermaid
erDiagram
  capability_taxonomy |o--o{ capability : "taxonomy_id"
  capability_taxonomy |o--o{ capability_taxonomy : "parent_id"
  match_candidate ||--o{ collaboration_invitation : "candidate_id,candidate_invitable"
  capability ||--o{ match_candidate : "capability_id"
```

Claves hacia otros clústeres: `vt_identity` ×5, `organization` ×3, `challenge` ×2, `person` ×1.

### D06 — Convenios y reuniones (7 tablas)

```mermaid
erDiagram
  agreement ||--o{ agreement_organization : "agreement_id"
  agreement ||--o{ agreement_project : "agreement_id"
  meeting ||--o{ meeting_agreement : "meeting_id"
  meeting ||--o{ meeting_minutes : "meeting_id"
  meeting ||--o{ meeting_participant : "meeting_id"
```

Claves hacia otros clústeres: `vt_identity` ×4, `organization` ×4, `membership` ×2, `project` ×1.

### D07 — Financiamiento (8 tablas)

```mermaid
erDiagram
  funding_call ||--o{ funding_application : "call_id"
  funding_application ||--o{ funding_application_item : "application_id"
  funding_application ||--o{ funding_application_party : "application_id"
  funding_instrument ||--o{ funding_call : "instrument_id"
  funding_source ||--o{ funding_instrument : "source_id"
  funding_call ||--o{ funding_prescreen : "call_id"
  funding_prescreen ||--o{ funding_prescreen_criterion : "prescreen_id"
```

Claves hacia otros clústeres: `vt_identity` ×5, `organization` ×3, `project` ×1, `file_asset` ×1.

### D08 — Formación y prácticas (11 tablas)

```mermaid
erDiagram
  training_gap_cluster }o--o{ training_gap : "N:M vía training_gap_cluster_member"
  training_offer }o--o{ training_gap : "N:M vía training_offer_gap"
  internship_opportunity ||--o{ internship_application : "opportunity_id"
  internship_application ||--o{ internship_assignment : "application_id,application_assignable"
  internship_assignment ||--o{ internship_checkpoint : "assignment_id"
  internship_opportunity ||--o{ internship_requirement : "opportunity_id"
  training_offer ||--o{ training_enrollment : "offer_id"
```

Puentes N:M: `training_gap_cluster_member`, `training_offer_gap`.
Claves hacia otros clústeres: `vt_identity` ×8, `organization` ×7, `person` ×2, `membership` ×1.

### D09 — Conocimiento e indicadores (4 tablas)

```mermaid
erDiagram
  indicator_definition ||--o{ indicator_measurement : "definition_id,scope_level"
  knowledge_asset ||--o{ knowledge_lesson : "asset_id"
```

Claves hacia otros clústeres: `vt_identity` ×5, `organization` ×2.

### D10 — Territorio (3 tablas)

```mermaid
erDiagram
  region ||--o{ comuna : "region_codigo"
  comuna |o--o{ organization_cobertura : "comuna_cut"
  region ||--o{ organization_cobertura : "region_codigo"
```

Claves hacia otros clústeres: `organization` ×1.

### D11 — IA y origen del dato (4 tablas)

```mermaid
erDiagram
  ai_agent |o--o{ ai_interaction : "agent_code"
  ai_suggestion
  field_origin
```

Sin relación dentro del clúster: `ai_suggestion`, `field_origin`.
Claves hacia otros clústeres: `organization` ×2, `vt_identity` ×2, `need` ×1.

### D12 — Plataforma (7 tablas)

```mermaid
erDiagram

  audit_event
  file_asset
  privacy_request
  security_incident
  idempotency_record
  rate_limit_counter
  schema_migration
```

Sin relación dentro del clúster: `audit_event`, `file_asset`, `privacy_request`, `security_incident`, `idempotency_record`, `rate_limit_counter`, `schema_migration`.
Claves hacia otros clústeres: `vt_identity` ×4, `organization` ×3, `need` ×1.

