# Inventario de tablas y vistas con veredicto

> **GENERADO — no editar a mano.** `node docs/datos/MODELO_REAL_2026-10-02/generar.mjs`.
> Base medida: `vt` en el contenedor local `vt_postgres` (socket local, PostgreSQL 18.6, sesión de sólo lectura = on), el 02-10-2026.
> Catálogo: `docs/architecture/generated/` (`pnpm docs:inventario`). Producción **no** se consultó.

**Cobertura: 73 de 73 tablas y 3 de 3 vistas con veredicto.** correcta: 40 · con reparo: 32 · sin uso: 3 · legado: 1.

Tablas con cero filas en la base local: 47 de 73. Una tabla vacía en local no está «sin uso»: «sin uso» es que ningún código de `apps/api` ni de `packages` la escribe ni la lee.

Propósito, veredicto, reparo e issue son **curados** (`tablas.json`). Todo lo demás sale del catálogo, del recuento y de una búsqueda de `INSERT INTO` / `UPDATE … SET` / `DELETE FROM` / `FROM` / `JOIN` sobre el código que no es de prueba. La búsqueda es estática: no ve SQL cuyo nombre de tabla se arma en tiempo de ejecución (esas menciones van en «nombra»).

| Tabla | Clúster | Saltos | Filas | PK | RLS | Rutas que escriben / leen | Veredicto | Issue |
|---|---|---|---|---|---|---|---|---|
| `need` | D03 | 0 | 10 | `id` | FORCE · 1 | 4 / 13 | con reparo | #296 (BR-01); el resto, sin issue |
| `ai_suggestion` | D11 | 1 | 21 | `id` | FORCE · 1 | 1 / 3 | con reparo | #283 |
| `challenge` | D03 | 1 | 1 | `id` | FORCE · 1 | 8 / 15 | con reparo | sin issue |
| `comuna` | D10 | 1 | 346 | `cut` | no | 0 / 17 | correcta | — |
| `file_asset` | D12 | 1 | 1 | `id` | FORCE · 1 | 3 / 8 | con reparo | sin issue |
| `organization` | D01 | 1 | 5 | `id` | no | 4 / 46 | con reparo | sin issue; el directorio por región depende de #281 |
| `vt_identity` | D01 | 1 | 4 | `id` | no | 1 / 45 | correcta | — |
| `agreement` | D06 | 2 | 0 | `id` | FORCE · 1 | 3 / 14 | correcta | — |
| `agreement_organization` | D06 | 2 | 0 | `agreement_id,organization_id` | FORCE · 1 | 2 / 2 | correcta | — |
| `ai_interaction` | D11 | 2 | 27 | `id` | FORCE · 1 | 1 / 1 | con reparo | sin issue |
| `audit_event` | D12 | 2 | 92 | `id` | FORCE · 1 | 93 / 5 | con reparo | sin issue |
| `auth_event` | D02 | 2 | 17 | `id` | no | 3 / 1 | correcta | — |
| `authentication_identity` | D01 | 2 | 6 | `id` | no | 1 / 38 | correcta | — |
| `capability` | D05 | 2 | 0 | `id` | FORCE · 2 | 3 / 7 | con reparo | sin issue |
| `challenge_taxonomy` | D03 | 2 | 0 | `challenge_id,taxonomy_id` | FORCE · 1 | 2 / 2 | con reparo | sin issue |
| `collaboration_invitation` | D05 | 2 | 0 | `id` | FORCE · 1 | 3 / 2 | con reparo | sin issue |
| `deliverable` | D04 | 2 | 0 | `id` | FORCE · 1 | 2 / 1 | con reparo | sin issue |
| `field_origin` | D11 | 2 | 19 | `organization_id,subject_type,subject_id,field` | FORCE · 1 | 3 / 1 | con reparo | sin issue |
| `funding_application` | D07 | 2 | 0 | `id` | FORCE · 1 | 3 / 9 | con reparo | sin issue |
| `funding_application_item` | D07 | 2 | 0 | `id` | FORCE · 1 | 3 / 2 | correcta | — |
| `funding_application_party` | D07 | 2 | 0 | `application_id,organization_id,role` | FORCE · 1 | 2 / 1 | correcta | — |
| `funding_call` | D07 | 2 | 1 | `id` | no | 2 / 5 | correcta | — |
| `funding_instrument` | D07 | 2 | 1 | `id` | no | 2 / 6 | correcta | — |
| `funding_prescreen` | D07 | 2 | 0 | `id` | FORCE · 1 | 1 / 1 | con reparo | sin issue |
| `funding_source` | D07 | 2 | 3 | `id` | no | 2 / 6 | correcta | — |
| `idempotency_record` | D12 | 2 | 22 | `organization_id,endpoint,key` | FORCE · 1 | 0 / 0 | correcta | — |
| `identity_link_request` | D02 | 2 | 0 | `id` | no | 0 / 1 | sin uso | #317 |
| `indicator_definition` | D09 | 2 | 9 | `id` | no | 1 / 5 | con reparo | #300 |
| `indicator_measurement` | D09 | 2 | 0 | `id` | FORCE · 3 | 1 / 3 | con reparo | sin issue |
| `internship_application` | D08 | 2 | 0 | `id` | FORCE · 1 | 3 / 4 | correcta | — |
| `internship_checkpoint` | D08 | 2 | 0 | `id` | FORCE · 1 | 1 / 1 | correcta | — |
| `internship_opportunity` | D08 | 2 | 0 | `id` | FORCE · 2 | 2 / 7 | con reparo | sin issue |
| `knowledge_asset` | D09 | 2 | 0 | `id` | FORCE · 2 | 4 / 4 | con reparo | sin issue |
| `knowledge_lesson` | D09 | 2 | 0 | `id` | FORCE · 1 | 1 / 1 | correcta | — |
| `match_candidate` | D05 | 2 | 0 | `id` | FORCE · 1 | 3 / 2 | con reparo | sin issue |
| `meeting` | D06 | 2 | 0 | `id` | FORCE · 1 | 1 / 8 | con reparo | sin issue |
| `meeting_agreement` | D06 | 2 | 0 | `id` | FORCE · 1 | 2 / 2 | correcta | — |
| `meeting_minutes` | D06 | 2 | 0 | `id` | FORCE · 1 | 1 / 1 | correcta | — |
| `membership` | D01 | 2 | 9 | `id` | FORCE · 7 | 8 / 20 | con reparo | #317 (CHECK duplicado) |
| `membership_pendiente` | D01 | 2 | 0 | `id` | no | 5 / 1 | con reparo | sin issue (#300 no la nombra) |
| `membership_substitution` | D01 | 2 | 0 | `id` | FORCE · 1 | 1 / 1 | correcta | — |
| `milestone` | D04 | 2 | 0 | `id` | FORCE · 1 | 2 / 1 | correcta | — |
| `organization_cobertura` | D10 | 2 | 0 | **sin PK** | FORCE · 3 | 1 / 3 | con reparo | sin issue |
| `person` | D01 | 2 | 4 | `id` | no | 3 / 50 | correcta | — |
| `platform_admin` | D01 | 2 | 1 | `vt_identity_id` | no | 2 / 4 | correcta | — |
| `platform_admin_pendiente` | D01 | 2 | 0 | `email` | no | 1 / 0 | correcta | — |
| `privacy_request` | D12 | 2 | 0 | `id` | no | 1 / 0 | correcta | — |
| `project` | D04 | 2 | 0 | `id` | FORCE · 1 | 11 / 15 | con reparo | sin issue |
| `project_organization` | D04 | 2 | 0 | `project_id,organization_id` | FORCE · 1 | 1 / 5 | correcta | — |
| `project_risk` | D04 | 2 | 0 | `id` | FORCE · 1 | 2 / 1 | correcta | — |
| `region` | D10 | 2 | 16 | `codigo` | no | 0 / 14 | correcta | — |
| `role_grant` | D01 | 2 | 0 | `id` | no | 1 / 1 | con reparo | sin issue |
| `security_incident` | D12 | 2 | 0 | `id` | no | 3 / 1 | con reparo | #300 |
| `session` | D02 | 2 | 0 | `sid` | no | 0 / 1 | legado | #317 |
| `training_enrollment` | D08 | 2 | 0 | `id` | FORCE · 1 | 2 / 2 | correcta | — |
| `training_gap` | D08 | 2 | 0 | `id` | FORCE · 2 | 3 / 4 | con reparo | sin issue |
| `training_gap_cluster` | D08 | 2 | 0 | `id` | FORCE · 1 | 1 / 4 | correcta | — |
| `training_offer` | D08 | 2 | 0 | `id` | FORCE · 2 | 2 / 4 | con reparo | sin issue |
| `unit` | D01 | 2 | 0 | `id` | FORCE · 1 | 2 / 2 | con reparo | sin issue |
| `vt_session` | D02 | 2 | 35 | `id` | no | 6 / 2 | correcta | — |
| `agreement_project` | D06 | 3 | 0 | `agreement_id,project_id` | FORCE · 1 | 2 / 1 | correcta | — |
| `ai_agent` | D11 | 3 | 11 | `code` | no | 0 / 2 | con reparo | #303 |
| `capability_taxonomy` | D05 | 3 | 0 | `id` | no | 2 / 11 | con reparo | #300 (barrera); el catálogo vacío, sin issue |
| `funding_prescreen_criterion` | D07 | 3 | 0 | `id` | FORCE · 1 | 1 / 1 | correcta | — |
| `internship_assignment` | D08 | 3 | 0 | `id` | FORCE · 1 | 2 / 2 | correcta | — |
| `internship_requirement` | D08 | 3 | 0 | `id` | FORCE · 1 | 0 / 0 | sin uso | #317 |
| `meeting_participant` | D06 | 3 | 0 | `id` | FORCE · 1 | 1 / 7 | correcta | — |
| `project_member` | D04 | 3 | 0 | `project_id,membership_id` | FORCE · 1 | 1 / 1 | correcta | — |
| `training_gap_cluster_member` | D08 | 3 | 0 | `cluster_id,gap_id` | FORCE · 3 | 3 / 2 | correcta | — |
| `training_offer_gap` | D08 | 3 | 0 | `offer_id,gap_id` | FORCE · 1 | 1 / 0 | con reparo | sin issue |
| `auth_transaction` | D02 | ∞ | 1 | `state_hash` | no | 2 / 0 | correcta | — |
| `rate_limit_counter` | D12 | ∞ | 3 | `bucket,subject,window_start` | no | 0 / 0 | correcta | — |
| `schema_migration` | D12 | ∞ | 67 | `nombre` | no | 0 / 0 | correcta | — |
| `active_membership` (vista) | — | — | 8 | — | security_invoker | — | correcta | — |
| `active_role_grant` (vista) | — | — | 8 | — | **sin security_invoker** | — | sin uso | sin issue |
| `organization_cobertura_comuna` (vista) | — | — | 0 | — | security_invoker | — | correcta | — |

## Fichas

### `need` — con reparo

- **Propósito:** La necesidad territorial que registra una organización: título, descripción, texto original, territorio, estado y visibilidad. Es el origen de toda la cadena.
- **Claves:** PK `id` · 3 FK salientes (`commune_cut`→`comuna`, `created_by`→`vt_identity`, `organization_id`→`organization`) · 3 entrantes
- **RLS:** ENABLE + FORCE · `need_tenant_isolation` (ALL) · privilegios de `vt_app_runtime`: DELETE,INSERT,SELECT,UPDATE
- **Filas (local):** 10
- **Escribe (`apps/api`):** `apps/api/src/modules/needs/need.service.ts:274` (INSERT) · `apps/api/src/modules/needs/need.service.ts:519` (UPDATE) · `apps/api/src/modules/needs/need.service.ts:549` (UPDATE) · `apps/api/src/tools/conciliar-territorio.ts:226` (UPDATE) (4 sitios)
- **Lee (`apps/api`):** `apps/api/src/db/file-asset.repository.ts:51` · `apps/api/src/modules/admin/admin.service.ts:93` · `apps/api/src/modules/admin/admin.service.ts:149` · `apps/api/src/modules/admin/admin.service.ts:253` · `apps/api/src/modules/analytics/snapshot.service.ts:132` · `apps/api/src/modules/analytics/snapshot.service.ts:153` · … (17 sitios)
- **Rutas:** 4 escriben, 13 leen, 6 páginas la alcanzan
- **Reparo:** BR-01 (el territorio sigue aceptándose como texto sin comuna y sólo admite una comuna), BR-02 (`visibility` no impone nada), BR-06 (dos de sus cuatro estados no los escribe nadie y ninguna transición guarda su fecha), BR-07 (sin clasificación ni unidad).
- **Issue:** #296 (BR-01); el resto, sin issue

### `ai_suggestion` — con reparo

- **Propósito:** Juego vigente de sugerencias del asistente para una necesidad. Clave compuesta `(need_id, organization_id)`: se borra con la necesidad.
- **Claves:** PK `id` · 1 FK salientes (`need_id,organization_id`→`need`) · 0 entrantes
- **RLS:** ENABLE + FORCE · `ai_suggestion_propia` (ALL) · privilegios de `vt_app_runtime`: DELETE,INSERT,SELECT,UPDATE
- **Filas (local):** 21
- **Escribe (`apps/api`):** `apps/api/src/modules/ai/sugerencias.repo.ts:128` (DELETE) · `apps/api/src/modules/ai/sugerencias.repo.ts:131` (INSERT) (2 sitios)
- **Lee (`apps/api`):** `apps/api/src/modules/ai/sugerencias.repo.ts:172` · `apps/api/src/modules/ai/sugerencias.repo.ts:267` · `apps/api/src/modules/analytics/snapshot.service.ts:274` (3 sitios)
- **Rutas:** 1 escriben, 3 leen, 5 páginas la alcanzan
- **Reparo:** BR-08: pedir asistencia otra vez borra el juego anterior (`sugerencias.repo.ts:128`); el denominador de M-08 pierde lo reemplazado. `agent_code` es texto sin clave hacia `ai_agent`.
- **Issue:** #283

### `challenge` — con reparo

- **Propósito:** El desafío en que se convierte una necesidad (o que se crea directo): objetivo, alcance, prioridad, revisión de admisibilidad, envío a matching y cierre.
- **Claves:** PK `id` · 5 FK salientes (`closed_by`→`vt_identity`, `created_by`→`vt_identity`, `need_id`→`need`, `organization_id`→`organization`, `reviewed_by`→`vt_identity`) · 4 entrantes
- **RLS:** ENABLE + FORCE · `challenge_tenant_isolation` (ALL) · privilegios de `vt_app_runtime`: DELETE,INSERT,SELECT,UPDATE
- **Filas (local):** 1
- **Escribe (`apps/api`):** `apps/api/src/modules/challenges/challenge.service.ts:55` (INSERT) · `apps/api/src/modules/challenges/challenge.service.ts:153` (UPDATE) · `apps/api/src/modules/challenges/challenge.service.ts:341` (UPDATE) · `apps/api/src/modules/challenges/challenge.service.ts:392` (UPDATE) · `apps/api/src/modules/challenges/challenge.service.ts:404` (UPDATE) · `apps/api/src/modules/challenges/challenge.service.ts:419` (UPDATE) · … (10 sitios)
- **Lee (`apps/api`):** `apps/api/src/controllers/audit.controller.ts:273` · `apps/api/src/modules/admin/admin.service.ts:94` · `apps/api/src/modules/analytics/snapshot.service.ts:140` · `apps/api/src/modules/analytics/snapshot.service.ts:151` · `apps/api/src/modules/analytics/snapshot.service.ts:185` · `apps/api/src/modules/analytics/snapshot.service.ts:320` · … (17 sitios)
- **Rutas:** 8 escriben, 15 leen, 12 páginas la alcanzan
- **Reparo:** BR-02 (`visibility` pasa a `ecosystem` al publicar y ninguna política deja leerlo a otra organización), BR-04 (`need_id` es clave simple: nada obliga a que necesidad y desafío sean de la misma organización).
- **Issue:** sin issue

### `comuna` — correcta

- **Propósito:** Catálogo oficial de comunas por Código Único Territorial. CHECK: cinco dígitos y los dos primeros son su región.
- **Claves:** PK `cut` · 1 FK salientes (`region_codigo`→`region`) · 3 entrantes
- **RLS:** sin RLS · privilegios de `vt_app_runtime`: SELECT
- **Filas (local):** 346
- **Escribe (`apps/api`):** ninguno
- **Lee (`apps/api`):** `apps/api/src/controllers/organizations.controller.ts:192` · `apps/api/src/controllers/organizations.controller.ts:342` · `apps/api/src/controllers/organizations.controller.ts:456` · `apps/api/src/controllers/organizations.controller.ts:584` · `apps/api/src/db/platform-admin.repository.ts:438` · `apps/api/src/db/platform-admin.repository.ts:452` · … (14 sitios)
- **Rutas:** 0 escriben, 17 leen, 13 páginas la alcanzan
- **Issue:** —

### `file_asset` — con reparo

- **Propósito:** Documento adjunto, con el contenido dentro de la base (`bytea`, tope 10 MB). Cuelga de una necesidad por clave foránea o de otro objeto por par tipo/id.
- **Claves:** PK `id` · 3 FK salientes (`need_id`→`need`, `organization_id`→`organization`, `uploaded_by`→`vt_identity`) · 2 entrantes
- **RLS:** ENABLE + FORCE · `file_asset_tenant_isolation` (ALL) · privilegios de `vt_app_runtime`: INSERT,SELECT
- **Filas (local):** 1
- **Escribe (`apps/api`):** `apps/api/src/db/file-asset.repository.ts:70` (INSERT) · `apps/api/src/modules/agreements/agreement-document.service.ts:142` (INSERT) · `apps/api/src/modules/funding/funding-document.service.ts:200` (INSERT) (3 sitios)
- **Lee (`apps/api`):** `apps/api/src/db/file-asset.repository.ts:98` · `apps/api/src/db/file-asset.repository.ts:127` · `apps/api/src/db/file-asset.repository.ts:170` · `apps/api/src/modules/agreements/agreement-document.service.ts:192` · `apps/api/src/modules/agreements/agreement-document.service.ts:224` · `apps/api/src/modules/funding/funding-document.service.ts:270` · … (8 sitios)
- **Rutas:** 3 escriben, 8 leen, 11 páginas la alcanzan
- **Reparo:** BR-05 (cinco tipos de sujeto sin integridad referencial; sólo la necesidad tiene clave), BR-04 (`need_id` es clave simple).
- **Issue:** sin issue

### `organization` — con reparo

- **Propósito:** La organización, que es el inquilino: razón social, tipo, ficha pública y comuna de domicilio. La leen todas las organizaciones (directorio).
- **Claves:** PK `id` · 1 FK salientes (`comuna_cut`→`comuna`) · 39 entrantes
- **RLS:** sin RLS · privilegios de `vt_app_runtime`: INSERT,SELECT,UPDATE
- **Filas (local):** 5
- **Escribe (`apps/api`):** `apps/api/src/db/platform-admin.repository.ts:487` (INSERT) · `apps/api/src/db/platform-admin.repository.ts:574` (UPDATE) (2 sitios)
- **Lee (`apps/api`):** `apps/api/src/auth/session.store.ts:313` · `apps/api/src/controllers/context.controller.ts:126` · `apps/api/src/controllers/context.controller.ts:411` · `apps/api/src/controllers/organizations.controller.ts:290` · `apps/api/src/controllers/organizations.controller.ts:302` · `apps/api/src/controllers/organizations.controller.ts:341` · … (47 sitios)
- **Rutas:** 4 escriben, 46 leen, 17 páginas la alcanzan
- **Reparo:** BR-03 (`ecosystem_id` no apunta a ninguna tabla y está vacío en todas las filas); BR-11 (`region` en texto libre convive con `comuna_cut`, de la que la región ya se deduce).
- **Issue:** sin issue; el directorio por región depende de #281

### `vt_identity` — correcta

- **Propósito:** Identidad canónica de una persona en la plataforma (una por persona). De ella cuelgan 57 claves de autoría.
- **Claves:** PK `id` · 1 FK salientes (`person_id`→`person`) · 57 entrantes
- **RLS:** sin RLS · privilegios de `vt_app_runtime`: INSERT,SELECT
- **Filas (local):** 4
- **Escribe (`apps/api`):** `apps/api/src/db/identity.repository.ts:167` (INSERT) (1 sitio)
- **Lee (`apps/api`):** `apps/api/src/auth/dev-login.ts:37` · `apps/api/src/auth/dev-login.ts:50` · `apps/api/src/auth/session.store.ts:310` · `apps/api/src/auth/session.store.ts:441` · `apps/api/src/db/admin-membership.repository.ts:66` · `apps/api/src/db/admin-membership.repository.ts:126` · … (22 sitios) · en `packages`: `packages/auth/src/session.service.ts:118` (1 sitio)
- **Rutas:** 1 escriben, 45 leen, 13 páginas la alcanzan
- **Issue:** —

### `agreement` — correcta

- **Propósito:** Convenio de una organización (marco, específico, carta, memorándum) con ciclo borrador → vigente → terminado.
- **Claves:** PK `id` · 2 FK salientes (`created_by`→`vt_identity`, `organization_id`→`organization`) · 2 entrantes
- **RLS:** ENABLE + FORCE · `agreement_tenant_isolation` (ALL) · privilegios de `vt_app_runtime`: INSERT,SELECT,UPDATE
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/agreements/agreement.service.ts:224` (INSERT) · `apps/api/src/modules/agreements/agreement.service.ts:298` (UPDATE) · `apps/api/src/modules/agreements/agreement.service.ts:339` (UPDATE) (3 sitios)
- **Lee (`apps/api`):** `apps/api/src/modules/agreements/agreement.service.ts:191` · `apps/api/src/modules/agreements/agreement.service.ts:548` · `apps/api/src/modules/agreements/agreement.service.ts:583` · `apps/api/src/modules/agreements/agreement.service.ts:628` · `apps/api/src/modules/agreements/agreement.service.ts:652` · `apps/api/src/modules/network/network.service.ts:189` · … (7 sitios)
- **Rutas:** 3 escriben, 14 leen, 3 páginas la alcanzan
- **Issue:** —

### `agreement_organization` — correcta

- **Propósito:** Partes de un convenio y su papel (N:M).
- **Claves:** PK `agreement_id,organization_id` · 2 FK salientes (`agreement_id`→`agreement`, `organization_id`→`organization`) · 0 entrantes
- **RLS:** ENABLE + FORCE · `agreement_organization_tenant_isolation` (ALL) · privilegios de `vt_app_runtime`: DELETE,INSERT,SELECT,UPDATE
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/agreements/agreement.service.ts:383` (INSERT) · `apps/api/src/modules/agreements/agreement.service.ts:444` (DELETE) (2 sitios)
- **Lee (`apps/api`):** `apps/api/src/modules/agreements/agreement.service.ts:601` · `apps/api/src/modules/network/network.service.ts:191` (2 sitios)
- **Rutas:** 2 escriben, 2 leen, 2 páginas la alcanzan
- **Issue:** —

### `ai_interaction` — con reparo

- **Propósito:** Registro de cada llamada a un agente: propósito, sujeto, proveedor, modelo, resultado, tokens y latencia. Sin texto.
- **Claves:** PK `id` · 3 FK salientes (`agent_code`→`ai_agent`, `organization_id`→`organization`, `requested_by`→`vt_identity`) · 0 entrantes
- **RLS:** ENABLE + FORCE · `ai_interaction_propia` (ALL) · privilegios de `vt_app_runtime`: INSERT,SELECT
- **Filas (local):** 27
- **Escribe (`apps/api`):** `apps/api/src/modules/ai/usage.service.ts:57` (INSERT) (1 sitio)
- **Lee (`apps/api`):** `apps/api/src/modules/ai/usage.service.ts:112` (1 sitio)
- **Rutas:** 1 escriben, 1 leen, 4 páginas la alcanzan
- **Reparo:** BR-05: `subject_type` sin CHECK y `subject_id` sin clave. Guarda tokens, no costo (M-13).
- **Issue:** sin issue

### `audit_event` — con reparo

- **Propósito:** Bitácora de negocio, de sólo inserción para el rol de ejecución. De ella se reconstruyen el ciclo del desafío, M-07, M-08 y M-12.
- **Claves:** PK `id` · 2 FK salientes (`actor_identity`→`vt_identity`, `organization_id`→`organization`) · 0 entrantes
- **RLS:** ENABLE + FORCE · `audit_tenant_isolation` (ALL) · privilegios de `vt_app_runtime`: INSERT,SELECT
- **Filas (local):** 92
- **Escribe (`apps/api`):** `apps/api/src/modules/audit/audit.service.ts:52` (INSERT) · `apps/api/src/modules/audit/audit.service.ts:153` (INSERT) · `apps/api/src/modules/audit/audit.service.ts:203` (INSERT) · `apps/api/src/modules/challenges/challenge.service.ts:62` (INSERT) · `apps/api/src/modules/challenges/challenge.service.ts:290` (INSERT) · `apps/api/src/modules/needs/need.service.ts:117` (INSERT) (6 sitios)
- **Lee (`apps/api`):** `apps/api/src/modules/ai/sugerencias.repo.ts:270` · `apps/api/src/modules/analytics/snapshot.service.ts:225` · `apps/api/src/modules/analytics/snapshot.service.ts:231` · `apps/api/src/modules/analytics/snapshot.service.ts:277` · `apps/api/src/modules/analytics/snapshot.service.ts:323` · `apps/api/src/modules/analytics/snapshot.service.ts:331` · … (9 sitios)
- **Rutas:** 93 escriben, 5 leen, 24 páginas la alcanzan
- **Reparo:** BR-05: `event_type` y `subject_type` sin CHECK y `subject_id` sin clave; un evento escribe como sujeto de tipo `challenge` el id de un candidato (`match.service.ts:526-528`). BR-06: es la única fuente de fechas de transición.
- **Issue:** sin issue

### `auth_event` — correcta

- **Propósito:** Bitácora de accesos y cambios de contexto (sólo inserción y lectura).
- **Claves:** PK `id` · 2 FK salientes (`actor_identity`→`vt_identity`, `vt_identity_id`→`vt_identity`) · 0 entrantes
- **RLS:** sin RLS · privilegios de `vt_app_runtime`: INSERT,SELECT
- **Filas (local):** 17
- **Escribe (`apps/api`):** `apps/api/src/auth/auth.events.ts:92` (INSERT) · `apps/api/src/db/platform-admin.repository.ts:72` (INSERT) (2 sitios)
- **Lee (`apps/api`):** `apps/api/src/modules/privacidad/datos-personales.service.ts:273` (1 sitio)
- **Rutas:** 3 escriben, 1 leen, 0 páginas la alcanzan
- **Issue:** —

### `authentication_identity` — correcta

- **Propósito:** Credencial externa con la que entra una identidad. `UNIQUE (provider, subject)`.
- **Claves:** PK `id` · 1 FK salientes (`vt_identity_id`→`vt_identity`) · 0 entrantes
- **RLS:** sin RLS · privilegios de `vt_app_runtime`: INSERT,SELECT,UPDATE
- **Filas (local):** 6
- **Escribe (`apps/api`):** `apps/api/src/db/identity.repository.ts:173` (INSERT) (1 sitio)
- **Lee (`apps/api`):** `apps/api/src/controllers/test-session.controller.ts:122` · `apps/api/src/db/identity.repository.ts:76` · `apps/api/src/db/membresia-pendiente.repository.ts:57` · `apps/api/src/db/membresia-pendiente.repository.ts:170` · `apps/api/src/db/platform-admin.repository.ts:277` · `apps/api/src/modules/privacidad/datos-personales.service.ts:201` · … (7 sitios)
- **Rutas:** 1 escriben, 38 leen, 6 páginas la alcanzan
- **Reparo:** `provider` es texto sin CHECK (Q28); hoy hay un solo proveedor.
- **Issue:** —

### `capability` — con reparo

- **Propósito:** Capacidad que ofrece una organización, una unidad o una persona, con validación y visibilidad (institucional o ecosistema).
- **Claves:** PK `id` · 5 FK salientes (`created_by`→`vt_identity`, `organization_id`→`organization`, `subject_person_id`→`person`, `taxonomy_id`→`capability_taxonomy`, `validated_by`→`vt_identity`) · 1 entrantes
- **RLS:** ENABLE + FORCE · `capability_ecosistema_lectura` (SELECT), `capability_propia` (ALL) · privilegios de `vt_app_runtime`: INSERT,SELECT,UPDATE
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/capabilities/capability.service.ts:223` (INSERT) · `apps/api/src/modules/capabilities/capability.service.ts:422` (UPDATE) · `apps/api/src/modules/capabilities/capability.service.ts:467` (UPDATE) (3 sitios)
- **Lee (`apps/api`):** `apps/api/src/modules/capabilities/capability.service.ts:144` · `apps/api/src/modules/capabilities/capability.service.ts:333` · `apps/api/src/modules/capabilities/capability.service.ts:361` · `apps/api/src/modules/capabilities/capability.service.ts:392` · `apps/api/src/modules/matching/match.service.ts:207` · `apps/api/src/modules/matching/match.service.ts:252` · … (9 sitios)
- **Rutas:** 3 escriben, 7 leen, 3 páginas la alcanzan
- **Reparo:** BR-03 («ecosistema» equivale hoy a todas las demás organizaciones de la plataforma); BR-07 (`subject_unit` es texto, no clave a `unit`).
- **Issue:** sin issue

### `challenge_taxonomy` — con reparo

- **Propósito:** Clasificación de un desafío en categorías del catálogo (N:M). Clave compuesta: es de la organización de su desafío.
- **Claves:** PK `challenge_id,taxonomy_id` · 4 FK salientes (`added_by`→`vt_identity`, `challenge_id,organization_id`→`challenge`, `organization_id`→`organization`, `taxonomy_id`→`capability_taxonomy`) · 0 entrantes
- **RLS:** ENABLE + FORCE · `challenge_taxonomy_tenant_isolation` (ALL) · privilegios de `vt_app_runtime`: DELETE,INSERT,SELECT
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/challenges/challenge.service.ts:561` (INSERT) · `apps/api/src/modules/challenges/challenge.service.ts:597` (DELETE) (2 sitios)
- **Lee (`apps/api`):** `apps/api/src/modules/challenges/challenge.service.ts:330` · `apps/api/src/modules/challenges/challenge.service.ts:588` · `apps/api/src/modules/matching/match.service.ts:171` · `apps/api/src/modules/matching/match.service.ts:175` (4 sitios)
- **Rutas:** 2 escriben, 2 leen, 3 páginas la alcanzan
- **Reparo:** BR-07: el catálogo al que apunta (`capability_taxonomy`) no tiene términos ni semilla.
- **Issue:** sin issue

### `collaboration_invitation` — con reparo

- **Propósito:** Invitación a colaborar sobre un candidato en lista corta, con su respuesta.
- **Claves:** PK `id` · 3 FK salientes (`candidate_id,candidate_invitable`→`match_candidate`, `organization_id`→`organization`, `sent_by`→`vt_identity`) · 0 entrantes
- **RLS:** ENABLE + FORCE · `collaboration_invitation_tenant_isolation` (ALL) · privilegios de `vt_app_runtime`: INSERT,SELECT,UPDATE
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/matching/match.service.ts:465` (INSERT) · `apps/api/src/modules/matching/match.service.ts:517` (UPDATE) · `apps/api/src/modules/matching/match.service.ts:543` (UPDATE) (3 sitios)
- **Lee (`apps/api`):** `apps/api/src/modules/matching/match.service.ts:374` · `apps/api/src/modules/matching/match.service.ts:444` · `apps/api/src/modules/matching/match.service.ts:584` (3 sitios)
- **Rutas:** 3 escriben, 2 leen, 1 páginas la alcanzan
- **Reparo:** BR-02: no tiene columna de destinataria y la política es sólo del inquilino que invita; la respuesta la anota la misma organización que envió (`match.service.ts:497-520`).
- **Issue:** sin issue

### `deliverable` — con reparo

- **Propósito:** Entregable de un proyecto, con archivo de evidencia opcional.
- **Claves:** PK `id` · 3 FK salientes (`evidence_file_id`→`file_asset`, `organization_id`→`organization`, `project_id`→`project`) · 0 entrantes
- **RLS:** ENABLE + FORCE · `deliverable_tenant_isolation` (ALL) · privilegios de `vt_app_runtime`: INSERT,SELECT,UPDATE
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/projects/project.service.ts:558` (INSERT) · `apps/api/src/modules/projects/project.service.ts:612` (UPDATE) (2 sitios)
- **Lee (`apps/api`):** `apps/api/src/modules/projects/project.service.ts:587` · `apps/api/src/modules/projects/project.service.ts:638` (2 sitios)
- **Rutas:** 2 escriben, 1 leen, 5 páginas la alcanzan
- **Reparo:** BR-04: `evidence_file_id` es clave simple hacia `file_asset`; el propio código anota que la comprobación de clave no atraviesa RLS (`match.service.ts:11-16`).
- **Issue:** sin issue

### `field_origin` — con reparo

- **Propósito:** De dónde vino cada campo de una necesidad o desafío: escrito a mano, de la IA, o de la IA y editado.
- **Claves:** PK `organization_id,subject_type,subject_id,field` · 2 FK salientes (`decided_by`→`vt_identity`, `organization_id`→`organization`) · 0 entrantes
- **RLS:** ENABLE + FORCE · `field_origin_tenant_isolation` (ALL) · privilegios de `vt_app_runtime`: INSERT,SELECT,UPDATE
- **Filas (local):** 19
- **Escribe (`apps/api`):** `apps/api/src/modules/needs/origen-del-dato.ts:82` (INSERT) (1 sitio)
- **Lee (`apps/api`):** `apps/api/src/modules/needs/origen-del-dato.ts:104` (1 sitio)
- **Rutas:** 3 escriben, 1 leen, 4 páginas la alcanzan
- **Reparo:** BR-05: el sujeto va por par tipo/id, sin clave; no se borra con la necesidad.
- **Issue:** sin issue

### `funding_application` — con reparo

- **Propósito:** Postulación de una organización a una convocatoria, opcionalmente para un proyecto.
- **Claves:** PK `id` · 4 FK salientes (`call_id`→`funding_call`, `created_by`→`vt_identity`, `organization_id`→`organization`, `project_id`→`project`) · 2 entrantes
- **RLS:** ENABLE + FORCE · `funding_application_tenant_isolation` (ALL) · privilegios de `vt_app_runtime`: INSERT,SELECT,UPDATE
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/funding/funding.service.ts:441` (INSERT) · `apps/api/src/modules/funding/funding.service.ts:485` (UPDATE) · `apps/api/src/modules/funding/funding.service.ts:544` (UPDATE) (3 sitios)
- **Lee (`apps/api`):** `apps/api/src/modules/funding/funding-document.service.ts:165` · `apps/api/src/modules/funding/funding.service.ts:457` · `apps/api/src/modules/funding/funding.service.ts:581` (3 sitios)
- **Rutas:** 3 escriben, 9 leen, 4 páginas la alcanzan
- **Reparo:** BR-04: `project_id` es clave simple entre dos tablas con organización.
- **Issue:** sin issue

### `funding_application_item` — correcta

- **Propósito:** Ítem documental de una postulación, con archivo opcional.
- **Claves:** PK `id` · 2 FK salientes (`application_id`→`funding_application`, `file_id`→`file_asset`) · 0 entrantes
- **RLS:** ENABLE + FORCE · `funding_application_item_tenant_isolation` (ALL) · privilegios de `vt_app_runtime`: INSERT,SELECT,UPDATE
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/funding/funding-document.service.ts:220` (UPDATE) · `apps/api/src/modules/funding/funding.service.ts:611` (INSERT) · `apps/api/src/modules/funding/funding.service.ts:629` (UPDATE) (3 sitios)
- **Lee (`apps/api`):** `apps/api/src/modules/funding/funding-document.service.ts:164` · `apps/api/src/modules/funding/funding.service.ts:667` (2 sitios)
- **Rutas:** 3 escriben, 2 leen, 4 páginas la alcanzan
- **Issue:** —

### `funding_application_party` — correcta

- **Propósito:** Organizaciones socias de una postulación y su papel.
- **Claves:** PK `application_id,organization_id,role` · 2 FK salientes (`application_id`→`funding_application`, `organization_id`→`organization`) · 0 entrantes
- **RLS:** ENABLE + FORCE · `funding_application_party_tenant_isolation` (ALL) · privilegios de `vt_app_runtime`: DELETE,INSERT,SELECT
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/funding/funding.service.ts:695` (INSERT) · `apps/api/src/modules/funding/funding.service.ts:741` (DELETE) (2 sitios)
- **Lee (`apps/api`):** `apps/api/src/modules/funding/funding.service.ts:721` (1 sitio)
- **Rutas:** 2 escriben, 1 leen, 4 páginas la alcanzan
- **Issue:** —

### `funding_call` — correcta

- **Propósito:** Catálogo común de convocatorias de un instrumento.
- **Claves:** PK `id` · 2 FK salientes (`instrument_id`→`funding_instrument`, `verified_by`→`vt_identity`) · 2 entrantes
- **RLS:** sin RLS · privilegios de `vt_app_runtime`: INSERT,SELECT,UPDATE
- **Filas (local):** 1
- **Escribe (`apps/api`):** `apps/api/src/modules/funding/funding.service.ts:1038` (INSERT) · `apps/api/src/modules/funding/funding.service.ts:1119` (UPDATE) (2 sitios)
- **Lee (`apps/api`):** `apps/api/src/modules/funding/funding.service.ts:222` · `apps/api/src/modules/funding/funding.service.ts:247` · `apps/api/src/modules/funding/funding.service.ts:270` · `apps/api/src/modules/funding/funding.service.ts:279` · `apps/api/src/modules/funding/funding.service.ts:392` · `apps/api/src/modules/funding/funding.service.ts:582` · … (7 sitios)
- **Rutas:** 2 escriben, 5 leen, 4 páginas la alcanzan
- **Issue:** —

### `funding_instrument` — correcta

- **Propósito:** Catálogo común de instrumentos de una fuente.
- **Claves:** PK `id` · 2 FK salientes (`source_id`→`funding_source`, `verified_by`→`vt_identity`) · 1 entrantes
- **RLS:** sin RLS · privilegios de `vt_app_runtime`: INSERT,SELECT,UPDATE
- **Filas (local):** 1
- **Escribe (`apps/api`):** `apps/api/src/modules/funding/funding.service.ts:919` (INSERT) · `apps/api/src/modules/funding/funding.service.ts:973` (UPDATE) (2 sitios)
- **Lee (`apps/api`):** `apps/api/src/modules/funding/funding.service.ts:223` · `apps/api/src/modules/funding/funding.service.ts:248` · `apps/api/src/modules/funding/funding.service.ts:271` · `apps/api/src/modules/funding/funding.service.ts:583` · `apps/api/src/modules/funding/funding.service.ts:768` · `apps/api/src/modules/funding/funding.service.ts:791` · … (8 sitios)
- **Rutas:** 2 escriben, 6 leen, 4 páginas la alcanzan
- **Issue:** —

### `funding_prescreen` — con reparo

- **Propósito:** Precalificación de un proyecto, desafío u organización frente a una convocatoria (par tipo/id).
- **Claves:** PK `id` · 3 FK salientes (`call_id`→`funding_call`, `created_by`→`vt_identity`, `organization_id`→`organization`) · 1 entrantes
- **RLS:** ENABLE + FORCE · `funding_prescreen_tenant_isolation` (ALL) · privilegios de `vt_app_runtime`: INSERT,SELECT
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/funding/funding.service.ts:334` (INSERT) (1 sitio)
- **Lee (`apps/api`):** `apps/api/src/modules/funding/funding.service.ts:391` (1 sitio)
- **Rutas:** 1 escriben, 1 leen, 4 páginas la alcanzan
- **Reparo:** BR-05: el sujeto no tiene clave foránea.
- **Issue:** sin issue

### `funding_source` — correcta

- **Propósito:** Catálogo común de fuentes de financiamiento.
- **Claves:** PK `id` · 1 FK salientes (`verified_by`→`vt_identity`) · 1 entrantes
- **RLS:** sin RLS · privilegios de `vt_app_runtime`: INSERT,SELECT,UPDATE
- **Filas (local):** 3
- **Escribe (`apps/api`):** `apps/api/src/modules/funding/funding.service.ts:826` (INSERT) · `apps/api/src/modules/funding/funding.service.ts:874` (UPDATE) (2 sitios)
- **Lee (`apps/api`):** `apps/api/src/modules/funding/funding.service.ts:224` · `apps/api/src/modules/funding/funding.service.ts:249` · `apps/api/src/modules/funding/funding.service.ts:272` · `apps/api/src/modules/funding/funding.service.ts:770` · `apps/api/src/modules/funding/funding.service.ts:792` · `apps/api/src/modules/funding/funding.service.ts:851` · … (7 sitios)
- **Rutas:** 2 escriben, 6 leen, 4 páginas la alcanzan
- **Reparo:** Sin RLS a propósito (catálogo común); una sola barrera, la del servicio.
- **Issue:** —

### `idempotency_record` — correcta

- **Propósito:** Respuesta guardada por clave de idempotencia, por organización y ruta. La usa un interceptor global.
- **Claves:** PK `organization_id,endpoint,key` · 1 FK salientes (`organization_id`→`organization`) · 0 entrantes
- **RLS:** ENABLE + FORCE · `idempotency_tenant_isolation` (ALL) · privilegios de `vt_app_runtime`: DELETE,INSERT,SELECT,UPDATE
- **Filas (local):** 22
- **Escribe (`apps/api`):** `apps/api/src/interceptors/idempotencia.interceptor.ts:149` (DELETE) · `apps/api/src/interceptors/idempotencia.interceptor.ts:350` (INSERT) · `apps/api/src/interceptors/idempotencia.interceptor.ts:377` (UPDATE) · `apps/api/src/interceptors/idempotencia.interceptor.ts:422` (UPDATE) · `apps/api/src/interceptors/idempotencia.interceptor.ts:435` (DELETE) (5 sitios)
- **Lee (`apps/api`):** `apps/api/src/interceptors/idempotencia.interceptor.ts:144` · `apps/api/src/interceptors/idempotencia.interceptor.ts:365` (2 sitios)
- **Rutas:** 0 escriben, 0 leen, 0 páginas la alcanzan
- **Issue:** —

### `identity_link_request` — sin uso

- **Propósito:** Solicitud de unir una credencial externa a una identidad existente.
- **Claves:** PK `id` · 2 FK salientes (`candidate_vt_identity_id`→`vt_identity`, `resolved_by`→`vt_identity`) · 0 entrantes
- **RLS:** sin RLS · privilegios de `vt_app_runtime`: INSERT,SELECT,UPDATE
- **Filas (local):** 0
- **Escribe (`apps/api`):** ninguno
- **Lee (`apps/api`):** `apps/api/src/modules/privacidad/datos-personales.service.ts:283` (1 sitio)
- **Rutas:** 0 escriben, 1 leen, 0 páginas la alcanzan
- **Reparo:** BR-11: ninguna ruta ni servicio la escribe; sólo la lee la exportación de datos personales.
- **Issue:** #317

### `indicator_definition` — con reparo

- **Propósito:** Definición común de un indicador (fórmula, unidad, nivel, estado de firma); firmada es inmutable (trigger).
- **Claves:** PK `id` · 1 FK salientes (`signed_by`→`vt_identity`) · 1 entrantes
- **RLS:** sin RLS · privilegios de `vt_app_runtime`: INSERT,SELECT,UPDATE
- **Filas (local):** 9
- **Escribe (`apps/api`):** `apps/api/src/modules/indicators/indicator.service.ts:408` (UPDATE) (1 sitio)
- **Lee (`apps/api`):** `apps/api/src/modules/indicators/indicator.service.ts:229` · `apps/api/src/modules/indicators/indicator.service.ts:241` · `apps/api/src/modules/indicators/indicator.service.ts:368` · `apps/api/src/modules/indicators/indicator.service.ts:477` (4 sitios)
- **Rutas:** 1 escriben, 5 leen, 1 páginas la alcanzan
- **Reparo:** BR-10: sin RLS y con INSERT/UPDATE para el rol de ejecución. BR-09: 9 definiciones y 0 mediciones.
- **Issue:** #300

### `indicator_measurement` — con reparo

- **Propósito:** Medición registrada de un indicador para un periodo, de una organización o de la plataforma.
- **Claves:** PK `id` · 3 FK salientes (`created_by`→`vt_identity`, `definition_id,scope_level`→`indicator_definition`, `organization_id`→`organization`) · 0 entrantes
- **RLS:** ENABLE + FORCE · `indicator_measurement_plataforma_escritura` (INSERT), `indicator_measurement_plataforma_lectura` (SELECT), `indicator_measurement_propia` (ALL) · privilegios de `vt_app_runtime`: INSERT,SELECT,UPDATE
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/indicators/indicator.service.ts:311` (INSERT) (1 sitio)
- **Lee (`apps/api`):** `apps/api/src/modules/indicators/indicator.service.ts:367` · `apps/api/src/modules/indicators/indicator.service.ts:476` (2 sitios)
- **Rutas:** 1 escriben, 3 leen, 1 páginas la alcanzan
- **Reparo:** BR-09: vacía; los indicadores que hoy se pintan se calculan al vuelo sobre las tablas operacionales, no salen de aquí. No lleva dimensión territorial.
- **Issue:** sin issue

### `internship_application` — correcta

- **Propósito:** Postulación de una persona a una oportunidad, en nombre de una organización.
- **Claves:** PK `id` · 5 FK salientes (`applicant_organization_id`→`organization`, `applicant_person_id`→`person`, `opportunity_id`→`internship_opportunity`, `registered_by`→`vt_identity`, `selected_by`→`vt_identity`) · 1 entrantes
- **RLS:** ENABLE + FORCE · `internship_application_partes` (ALL) · privilegios de `vt_app_runtime`: INSERT,SELECT,UPDATE
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/internships/internship.service.ts:267` (INSERT) · `apps/api/src/modules/internships/internship.service.ts:325` (UPDATE) · `apps/api/src/modules/internships/internship.service.ts:359` (UPDATE) (3 sitios)
- **Lee (`apps/api`):** `apps/api/src/modules/internships/internship.service.ts:256` · `apps/api/src/modules/internships/internship.service.ts:294` · `apps/api/src/modules/internships/internship.service.ts:379` · `apps/api/src/modules/internships/internship.service.ts:552` · `apps/api/src/modules/privacidad/datos-personales.service.ts:346` (5 sitios)
- **Rutas:** 3 escriben, 4 leen, 1 páginas la alcanzan
- **Issue:** —

### `internship_checkpoint` — correcta

- **Propósito:** Seguimiento o evaluación de una asignación.
- **Claves:** PK `id` · 2 FK salientes (`assignment_id`→`internship_assignment`, `author`→`vt_identity`) · 0 entrantes
- **RLS:** ENABLE + FORCE · `internship_checkpoint_partes` (ALL) · privilegios de `vt_app_runtime`: INSERT,SELECT
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/internships/internship.service.ts:488` (INSERT) (1 sitio)
- **Lee (`apps/api`):** `apps/api/src/modules/internships/internship.service.ts:504` (1 sitio)
- **Rutas:** 1 escriben, 1 leen, 0 páginas la alcanzan
- **Issue:** —

### `internship_opportunity` — con reparo

- **Propósito:** Oportunidad de práctica, tesis, memoria o pasantía, opcionalmente ligada a un desafío o proyecto (par tipo/id).
- **Claves:** PK `id` · 2 FK salientes (`created_by`→`vt_identity`, `organization_id`→`organization`) · 2 entrantes
- **RLS:** ENABLE + FORCE · `internship_opportunity_propia` (ALL), `internship_opportunity_publicada_lectura` (SELECT) · privilegios de `vt_app_runtime`: INSERT,SELECT,UPDATE
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/internships/internship.service.ts:120` (INSERT) · `apps/api/src/modules/internships/internship.service.ts:167` (UPDATE) (2 sitios)
- **Lee (`apps/api`):** `apps/api/src/modules/internships/internship.service.ts:94` · `apps/api/src/modules/internships/internship.service.ts:187` · `apps/api/src/modules/internships/internship.service.ts:206` · `apps/api/src/modules/internships/internship.service.ts:228` · `apps/api/src/modules/internships/internship.service.ts:298` · `apps/api/src/modules/internships/internship.service.ts:553` · … (7 sitios)
- **Rutas:** 2 escriben, 7 leen, 1 páginas la alcanzan
- **Reparo:** BR-05: el sujeto no tiene clave foránea.
- **Issue:** sin issue

### `knowledge_asset` — con reparo

- **Propósito:** Activo de conocimiento de una organización, con origen opcional en un proyecto, desafío, necesidad o reunión (par tipo/id).
- **Claves:** PK `id` · 3 FK salientes (`created_by`→`vt_identity`, `organization_id`→`organization`, `published_by`→`vt_identity`) · 1 entrantes
- **RLS:** ENABLE + FORCE · `knowledge_asset_propia` (ALL), `knowledge_asset_publicada_lectura` (SELECT) · privilegios de `vt_app_runtime`: INSERT,SELECT
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/knowledge/knowledge.service.ts:148` (INSERT) · `apps/api/src/modules/knowledge/knowledge.service.ts:216` (UPDATE) · `apps/api/src/modules/knowledge/knowledge.service.ts:260` (UPDATE) · `apps/api/src/modules/knowledge/knowledge.service.ts:303` (UPDATE) (4 sitios)
- **Lee (`apps/api`):** `apps/api/src/modules/knowledge/knowledge.service.ts:107` · `apps/api/src/modules/knowledge/knowledge.service.ts:376` · `apps/api/src/modules/knowledge/knowledge.service.ts:401` · `apps/api/src/modules/knowledge/knowledge.service.ts:424` · `apps/api/src/modules/search/search.service.ts:68` (5 sitios)
- **Rutas:** 4 escriben, 4 leen, 1 páginas la alcanzan
- **Reparo:** BR-05 (origen sin clave foránea; admite `need`); BR-03 («ecosistema»).
- **Issue:** sin issue

### `knowledge_lesson` — correcta

- **Propósito:** Lección aprendida asociada a un activo.
- **Claves:** PK `id` · 2 FK salientes (`asset_id`→`knowledge_asset`, `recorded_by`→`vt_identity`) · 0 entrantes
- **RLS:** ENABLE + FORCE · `knowledge_lesson_de_su_activo` (ALL) · privilegios de `vt_app_runtime`: INSERT,SELECT
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/knowledge/knowledge.service.ts:454` (INSERT) (1 sitio)
- **Lee (`apps/api`):** `apps/api/src/modules/knowledge/knowledge.service.ts:470` (1 sitio)
- **Rutas:** 1 escriben, 1 leen, 1 páginas la alcanzan
- **Issue:** —

### `match_candidate` — con reparo

- **Propósito:** Candidato que une un desafío enviado a matching con una capacidad; nace propuesto y sólo una persona lo pasa a la lista corta.
- **Claves:** PK `id` · 6 FK salientes (`capability_id`→`capability`, `challenge_id`→`challenge`, `created_by`→`vt_identity`, `challenge_id,desafio_en_matching`→`challenge`, `organization_id`→`organization`, `shortlisted_by`→`vt_identity`) · 1 entrantes
- **RLS:** ENABLE + FORCE · `match_candidate_tenant_isolation` (ALL) · privilegios de `vt_app_runtime`: INSERT,SELECT,UPDATE
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/matching/match.service.ts:276` (INSERT) · `apps/api/src/modules/matching/match.service.ts:332` (UPDATE) · `apps/api/src/modules/matching/match.service.ts:389` (UPDATE) (3 sitios)
- **Lee (`apps/api`):** `apps/api/src/modules/matching/match.service.ts:211` · `apps/api/src/modules/matching/match.service.ts:258` · `apps/api/src/modules/matching/match.service.ts:579` (3 sitios)
- **Rutas:** 3 escriben, 2 leen, 1 páginas la alcanzan
- **Reparo:** BR-04: `capability_id` y `challenge_id` son claves simples; que la capacidad sea visible lo comprueba el servicio, no la base.
- **Issue:** sin issue

### `meeting` — con reparo

- **Propósito:** Reunión de una organización, opcionalmente sobre una necesidad, un desafío o un proyecto (par tipo/id).
- **Claves:** PK `id` · 2 FK salientes (`created_by`→`vt_identity`, `organization_id`→`organization`) · 3 entrantes
- **RLS:** ENABLE + FORCE · `meeting_tenant_isolation` (ALL) · privilegios de `vt_app_runtime`: INSERT,SELECT,UPDATE
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/meetings/meeting.service.ts:222` (INSERT) (1 sitio)
- **Lee (`apps/api`):** `apps/api/src/modules/meetings/meeting.service.ts:155` · `apps/api/src/modules/meetings/meeting.service.ts:576` · `apps/api/src/modules/meetings/meeting.service.ts:603` (3 sitios)
- **Rutas:** 1 escriben, 8 leen, 1 páginas la alcanzan
- **Reparo:** BR-05: el sujeto no tiene clave foránea.
- **Issue:** sin issue

### `meeting_agreement` — correcta

- **Propósito:** Acuerdo tomado en una reunión, con responsable y estado.
- **Claves:** PK `id` · 4 FK salientes (`assignee_membership_id`→`membership`, `created_by`→`vt_identity`, `meeting_id`→`meeting`, `organization_id`→`organization`) · 0 entrantes
- **RLS:** ENABLE + FORCE · `meeting_agreement_tenant_isolation` (ALL) · privilegios de `vt_app_runtime`: INSERT,SELECT,UPDATE
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/meetings/meeting.service.ts:410` (INSERT) · `apps/api/src/modules/meetings/meeting.service.ts:471` (UPDATE) (2 sitios)
- **Lee (`apps/api`):** `apps/api/src/modules/meetings/meeting.service.ts:453` · `apps/api/src/modules/meetings/meeting.service.ts:620` · `apps/api/src/modules/meetings/meeting.service.ts:654` (3 sitios)
- **Rutas:** 2 escriben, 2 leen, 2 páginas la alcanzan
- **Issue:** —

### `meeting_minutes` — correcta

- **Propósito:** Acta de una reunión.
- **Claves:** PK `id` · 2 FK salientes (`author`→`vt_identity`, `meeting_id`→`meeting`) · 0 entrantes
- **RLS:** ENABLE + FORCE · `meeting_minutes_tenant_isolation` (ALL) · privilegios de `vt_app_runtime`: INSERT,SELECT
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/meetings/meeting.service.ts:519` (INSERT) (1 sitio)
- **Lee (`apps/api`):** `apps/api/src/modules/meetings/meeting.service.ts:511` · `apps/api/src/modules/meetings/meeting.service.ts:636` (2 sitios)
- **Rutas:** 1 escriben, 1 leen, 1 páginas la alcanzan
- **Issue:** —

### `membership` — con reparo

- **Propósito:** Pertenencia de una identidad a una organización con un rol y un ciclo (activa, suspendida, revocada). Guarda el último contexto usado.
- **Claves:** PK `id` · 3 FK salientes (`last_organization_id`→`organization`, `organization_id`→`organization`, `vt_identity_id`→`vt_identity`) · 8 entrantes
- **RLS:** ENABLE + FORCE · `membership_se_borra_en_su_organizacion` (DELETE), `membership_se_cambia_en_su_organizacion` (UPDATE), `membership_se_crea_en_su_organizacion` (INSERT), `membership_se_lee_en_plataforma` (SELECT), `membership_se_lee_en_su_organizacion` (SELECT), `membership_se_lee_la_de_coejecutoras` (SELECT), `membership_se_leen_las_propias` (SELECT) · privilegios de `vt_app_runtime`: INSERT,SELECT,UPDATE
- **Filas (local):** 9
- **Escribe (`apps/api`):** `apps/api/src/auth/session.store.ts:504` (UPDATE) · `apps/api/src/db/admin-membership.repository.ts:138` (INSERT) · `apps/api/src/db/admin-membership.repository.ts:159` (UPDATE) · `apps/api/src/db/membresia-pendiente.repository.ts:254` (INSERT) · `apps/api/src/db/platform-admin.repository.ts:377` (UPDATE) · `apps/api/src/db/platform-admin.repository.ts:386` (INSERT) · … (10 sitios)
- **Lee (`apps/api`):** `apps/api/src/auth/session.store.ts:304` · `apps/api/src/db/admin-membership.repository.ts:65` · `apps/api/src/db/admin-membership.repository.ts:94` · `apps/api/src/db/admin-membership.repository.ts:113` · `apps/api/src/db/membership.repository.ts:84` · `apps/api/src/db/membership.repository.ts:108` · … (24 sitios) · en `packages`: `packages/auth/src/session.service.ts:120` (1 sitio)
- **Rutas:** 8 escriben, 20 leen, 9 páginas la alcanzan
- **Reparo:** BR-11: dos CHECK idénticos sobre `role` (`membership_role_check` y `check_role_canonical`). No hay clave hacia `unit`: una membresía no pertenece a ninguna unidad (BR-07).
- **Issue:** #317 (CHECK duplicado)

### `membership_pendiente` — con reparo

- **Propósito:** Invitación a una organización para un correo que aún no ha entrado; la concede el primer ingreso.
- **Claves:** PK `id` · 3 FK salientes (`concedida_a`→`vt_identity`, `invitada_por`→`vt_identity`, `organization_id`→`organization`) · 0 entrantes
- **RLS:** sin RLS (tiene `organization_id`) · privilegios de `vt_app_runtime`: DELETE,INSERT,SELECT,UPDATE
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/db/membresia-pendiente.repository.ts:92` (INSERT) · `apps/api/src/db/membresia-pendiente.repository.ts:124` (DELETE) · `apps/api/src/db/membresia-pendiente.repository.ts:163` (DELETE) · `apps/api/src/db/membresia-pendiente.repository.ts:262` (UPDATE) (4 sitios)
- **Lee (`apps/api`):** `apps/api/src/db/identity.repository.ts:136` · `apps/api/src/db/membresia-pendiente.repository.ts:71` · `apps/api/src/db/membresia-pendiente.repository.ts:221` · `apps/api/src/db/membresia-pendiente.repository.ts:310` · `apps/api/src/tools/aprovisionar-cuenta.ts:453` (5 sitios)
- **Rutas:** 5 escriben, 1 leen, 2 páginas la alcanzan
- **Reparo:** BR-10: tiene `organization_id` y no tiene RLS; `vt_app_runtime` puede leer, escribir y borrar. La separa sólo el código.
- **Issue:** sin issue (#300 no la nombra)

### `membership_substitution` — correcta

- **Propósito:** Traspaso de un puesto entre dos membresías de la misma organización y rol (dos claves compuestas lo obligan).
- **Claves:** PK `id` · 4 FK salientes (`organization_id`→`organization`, `performed_by`→`vt_identity`, `outgoing_membership_id,organization_id,role`→`membership`, `successor_membership_id,organization_id,role`→`membership`) · 0 entrantes
- **RLS:** ENABLE + FORCE · `membership_substitution_tenant_isolation` (ALL) · privilegios de `vt_app_runtime`: INSERT,SELECT
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/organizations/substitution.service.ts:200` (INSERT) (1 sitio)
- **Lee (`apps/api`):** `apps/api/src/modules/organizations/substitution.service.ts:267` (1 sitio)
- **Rutas:** 1 escriben, 1 leen, 2 páginas la alcanzan
- **Issue:** —

### `milestone` — correcta

- **Propósito:** Hito de un proyecto.
- **Claves:** PK `id` · 2 FK salientes (`organization_id`→`organization`, `project_id`→`project`) · 0 entrantes
- **RLS:** ENABLE + FORCE · `milestone_tenant_isolation` (ALL) · privilegios de `vt_app_runtime`: INSERT,SELECT,UPDATE
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/projects/project.service.ts:474` (INSERT) · `apps/api/src/modules/projects/project.service.ts:515` (UPDATE) (2 sitios)
- **Lee (`apps/api`):** `apps/api/src/modules/projects/project.service.ts:505` · `apps/api/src/modules/projects/project.service.ts:537` (2 sitios)
- **Rutas:** 2 escriben, 1 leen, 5 páginas la alcanzan
- **Issue:** —

### `organization_cobertura` — con reparo

- **Propósito:** Dónde opera una organización: una región entera o una comuna. La leen todas; sólo la propia se escribe.
- **Claves:** PK **no tiene** · 3 FK salientes (`comuna_cut`→`comuna`, `organization_id`→`organization`, `region_codigo`→`region`) · 0 entrantes
- **RLS:** ENABLE + FORCE · `cobertura_la_lee_cualquiera` (SELECT), `cobertura_solo_la_propia_se_escribe` (INSERT), `cobertura_solo_la_propia_se_retira` (DELETE) · privilegios de `vt_app_runtime`: DELETE,INSERT,SELECT
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/db/cobertura.repository.ts:110` (DELETE) · `apps/api/src/db/cobertura.repository.ts:116` (INSERT) (2 sitios)
- **Lee (`apps/api`):** `apps/api/src/db/cobertura.repository.ts:51` · `apps/api/src/modules/matching/match.service.ts:192` · `apps/api/src/modules/network/network.service.ts:322` (3 sitios)
- **Rutas:** 1 escriben, 3 leen, 8 páginas la alcanzan
- **Reparo:** BR-11: no tiene clave primaria (la unicidad la da un índice `NULLS NOT DISTINCT`). Vacía en local.
- **Issue:** sin issue

### `person` — correcta

- **Propósito:** La persona real: nombre y marca de desactivación. Único lugar con el nombre.
- **Claves:** PK `id` · 0 FK salientes (ninguna) · 4 entrantes
- **RLS:** sin RLS · privilegios de `vt_app_runtime`: INSERT,SELECT,UPDATE
- **Filas (local):** 4
- **Escribe (`apps/api`):** `apps/api/src/db/identity.repository.ts:161` (INSERT) · `apps/api/src/db/platform-admin.repository.ts:403` (UPDATE) · `apps/api/src/db/platform-admin.repository.ts:404` (UPDATE) (3 sitios)
- **Lee (`apps/api`):** `apps/api/src/auth/dev-login.ts:38` · `apps/api/src/auth/dev-login.ts:50` · `apps/api/src/auth/session.store.ts:311` · `apps/api/src/auth/session.store.ts:442` · `apps/api/src/db/admin-membership.repository.ts:67` · `apps/api/src/db/admin-membership.repository.ts:185` · … (24 sitios) · en `packages`: `packages/auth/src/session.service.ts:119` (1 sitio)
- **Rutas:** 3 escriben, 50 leen, 14 páginas la alcanzan
- **Issue:** —

### `platform_admin` — correcta

- **Propósito:** Quién administra la plataforma (una fila por identidad) y quién lo otorgó.
- **Claves:** PK `vt_identity_id` · 2 FK salientes (`granted_by`→`vt_identity`, `vt_identity_id`→`vt_identity`) · 0 entrantes
- **RLS:** sin RLS · privilegios de `vt_app_runtime`: DELETE,INSERT,SELECT
- **Filas (local):** 1
- **Escribe (`apps/api`):** `apps/api/src/db/platform-admin.repository.ts:102` (INSERT) · `apps/api/src/db/platform-admin.repository.ts:171` (INSERT) (2 sitios)
- **Lee (`apps/api`):** `apps/api/src/db/platform-admin.repository.ts:17` · `apps/api/src/db/platform-admin.repository.ts:27` · `apps/api/src/db/platform-admin.repository.ts:104` · `apps/api/src/modules/privacidad/datos-personales.service.ts:242` · `apps/api/src/tools/aprovisionar-cuenta.ts:430` (5 sitios)
- **Rutas:** 2 escriben, 4 leen, 0 páginas la alcanzan
- **Issue:** —

### `platform_admin_pendiente` — correcta

- **Propósito:** Administración de plataforma prometida a un correo que aún no ha entrado.
- **Claves:** PK `email` · 2 FK salientes (`concedida_a`→`vt_identity`, `registrada_por`→`vt_identity`) · 0 entrantes
- **RLS:** sin RLS · privilegios de `vt_app_runtime`: SELECT
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/db/platform-admin.repository.ts:180` (UPDATE) · `apps/api/src/tools/aprovisionar-cuenta.ts:606` (INSERT) (2 sitios)
- **Lee (`apps/api`):** `apps/api/src/db/identity.repository.ts:139` · `apps/api/src/db/platform-admin.repository.ts:159` · `apps/api/src/db/platform-admin.repository.ts:213` · `apps/api/src/tools/aprovisionar-cuenta.ts:421` (4 sitios)
- **Rutas:** 1 escriben, 0 leen, 0 páginas la alcanzan
- **Issue:** —

### `privacy_request` — correcta

- **Propósito:** Solicitud de derechos sobre datos personales (acceso, rectificación, etc.) y su estado.
- **Claves:** PK `id` · 1 FK salientes (`vt_identity_id`→`vt_identity`) · 0 entrantes
- **RLS:** sin RLS · privilegios de `vt_app_runtime`: INSERT,SELECT
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/controllers/datos-personales.controller.ts:87` (INSERT) (1 sitio)
- **Lee (`apps/api`):** `apps/api/src/modules/privacidad/datos-personales.service.ts:301` (1 sitio)
- **Rutas:** 1 escriben, 0 leen, 0 páginas la alcanzan
- **Issue:** —

### `project` — con reparo

- **Propósito:** Proyecto que lidera una organización, con ciclo de ocho estados; puede venir de un desafío.
- **Claves:** PK `id` · 3 FK salientes (`challenge_id`→`challenge`, `created_by`→`vt_identity`, `organization_id`→`organization`) · 7 entrantes
- **RLS:** ENABLE + FORCE · `project_tenant_isolation` (ALL) · privilegios de `vt_app_runtime`: INSERT,SELECT,UPDATE
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/projects/project.service.ts:122` (INSERT) · `apps/api/src/modules/projects/project.service.ts:266` (UPDATE) · `apps/api/src/modules/projects/project.service.ts:315` (UPDATE) · `apps/api/src/modules/projects/project.service.ts:445` (UPDATE) (4 sitios)
- **Lee (`apps/api`):** `apps/api/src/modules/agreements/agreement.service.ts:479` · `apps/api/src/modules/agreements/agreement.service.ts:537` · `apps/api/src/modules/funding/funding.service.ts:434` · `apps/api/src/modules/network/network.service.ts:193` · `apps/api/src/modules/organizations/substitution.service.ts:172` · `apps/api/src/modules/projects/project.service.ts:90` · … (10 sitios)
- **Rutas:** 11 escriben, 15 leen, 11 páginas la alcanzan
- **Reparo:** BR-04: `challenge_id` es clave simple entre dos tablas con organización.
- **Issue:** sin issue

### `project_organization` — correcta

- **Propósito:** Organizaciones que participan en un proyecto y con qué papel (N:M). Es lo que abre lectura de membresías a coejecutoras.
- **Claves:** PK `project_id,organization_id` · 2 FK salientes (`organization_id`→`organization`, `project_id`→`project`) · 0 entrantes
- **RLS:** ENABLE + FORCE · `project_organization_tenant_isolation` (ALL) · privilegios de `vt_app_runtime`: INSERT,SELECT,UPDATE
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/projects/project.service.ts:786` (INSERT) (1 sitio)
- **Lee (`apps/api`):** `apps/api/src/modules/meetings/meeting.service.ts:263` · `apps/api/src/modules/network/network.service.ts:195` · `apps/api/src/modules/projects/project.service.ts:371` · `apps/api/src/modules/projects/project.service.ts:812` · `apps/api/src/modules/projects/project.service.ts:872` (5 sitios)
- **Rutas:** 1 escriben, 5 leen, 6 páginas la alcanzan
- **Issue:** —

### `project_risk` — correcta

- **Propósito:** Riesgo de un proyecto y su estado.
- **Claves:** PK `id` · 2 FK salientes (`organization_id`→`organization`, `project_id`→`project`) · 0 entrantes
- **RLS:** ENABLE + FORCE · `project_risk_tenant_isolation` (ALL) · privilegios de `vt_app_runtime`: INSERT,SELECT,UPDATE
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/projects/project.service.ts:665` (INSERT) · `apps/api/src/modules/projects/project.service.ts:704` (UPDATE) (2 sitios)
- **Lee (`apps/api`):** `apps/api/src/modules/projects/project.service.ts:698` · `apps/api/src/modules/projects/project.service.ts:728` (2 sitios)
- **Rutas:** 2 escriben, 1 leen, 5 páginas la alcanzan
- **Issue:** —

### `region` — correcta

- **Propósito:** Catálogo de las 16 regiones.
- **Claves:** PK `codigo` · 0 FK salientes (ninguna) · 2 entrantes
- **RLS:** sin RLS · privilegios de `vt_app_runtime`: SELECT
- **Filas (local):** 16
- **Escribe (`apps/api`):** ninguno
- **Lee (`apps/api`):** `apps/api/src/controllers/organizations.controller.ts:184` · `apps/api/src/controllers/organizations.controller.ts:343` · `apps/api/src/controllers/organizations.controller.ts:577` · `apps/api/src/modules/needs/need.service.ts:234` · `apps/api/src/modules/network/network.service.ts:146` · `apps/api/src/modules/network/network.service.ts:149` · … (10 sitios)
- **Rutas:** 0 escriben, 14 leen, 12 páginas la alcanzan
- **Issue:** —

### `role_grant` — con reparo

- **Propósito:** Rol otorgado a una identidad sobre un ámbito (global, ecosistema, organización, unidad, proyecto, objeto).
- **Claves:** PK `id` · 2 FK salientes (`granted_by`→`vt_identity`, `vt_identity_id`→`vt_identity`) · 0 entrantes
- **RLS:** sin RLS · privilegios de `vt_app_runtime`: INSERT,SELECT,UPDATE
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/organizations/substitution.service.ts:175` (INSERT) · `apps/api/src/modules/organizations/substitution.service.ts:180` (UPDATE) (2 sitios)
- **Lee (`apps/api`):** `apps/api/src/modules/organizations/substitution.service.ts:117` · `apps/api/src/modules/organizations/substitution.service.ts:165` · `apps/api/src/modules/privacidad/datos-personales.service.ts:234` (3 sitios)
- **Rutas:** 1 escriben, 1 leen, 2 páginas la alcanzan
- **Reparo:** BR-05: `scope_id` no tiene clave hacia nada; el ámbito `ecosystem` nombra una entidad que no existe (BR-03). `role` sin CHECK. La vista que lo consolida no la lee nadie.
- **Issue:** sin issue

### `security_incident` — con reparo

- **Propósito:** Incidente de seguridad y su notificación regulatoria; cerrado no se edita (trigger).
- **Claves:** PK `id` · 1 FK salientes (`reported_by`→`vt_identity`) · 0 entrantes
- **RLS:** sin RLS · privilegios de `vt_app_runtime`: INSERT,SELECT,UPDATE
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/audit/incident.service.ts:150` (INSERT) · `apps/api/src/modules/audit/incident.service.ts:221` (UPDATE) · `apps/api/src/modules/audit/incident.service.ts:258` (UPDATE) (3 sitios)
- **Lee (`apps/api`):** `apps/api/src/modules/audit/incident.service.ts:172` (1 sitio)
- **Rutas:** 3 escriben, 1 leen, 1 páginas la alcanzan
- **Reparo:** BR-10: sin RLS y con INSERT/UPDATE para el rol de ejecución; la protege sólo el guard.
- **Issue:** #300

### `session` — legado

- **Propósito:** Almacén de sesiones de la migración 0008, anterior a `vt_session`.
- **Claves:** PK `sid` · 1 FK salientes (`vt_identity_id`→`vt_identity`) · 0 entrantes
- **RLS:** sin RLS (tiene `organization_id`) · privilegios de `vt_app_runtime`: DELETE,INSERT,SELECT,UPDATE
- **Filas (local):** 0
- **Escribe (`apps/api`):** ninguno
- **Lee (`apps/api`):** `apps/api/src/modules/privacidad/datos-personales.service.ts:253` (1 sitio)
- **Rutas:** 0 escriben, 1 leen, 0 páginas la alcanzan
- **Reparo:** BR-11: nada la escribe; sólo la lee la exportación de datos personales. `organization_id` y `membership_id` sin clave foránea.
- **Issue:** #317

### `training_enrollment` — correcta

- **Propósito:** Matrícula en una oferta; finalizada es definitiva (trigger).
- **Claves:** PK `id` · 4 FK salientes (`created_by`→`vt_identity`, `offer_id`→`training_offer`, `organization_id`→`organization`, `person_id`→`person`) · 0 entrantes
- **RLS:** ENABLE + FORCE · `training_enrollment_propia` (ALL) · privilegios de `vt_app_runtime`: INSERT,SELECT,UPDATE
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/training/training.service.ts:753` (INSERT) · `apps/api/src/modules/training/training.service.ts:822` (UPDATE) (2 sitios)
- **Lee (`apps/api`):** `apps/api/src/modules/privacidad/datos-personales.service.ts:335` · `apps/api/src/modules/training/training.service.ts:792` · `apps/api/src/modules/training/training.service.ts:849` (3 sitios)
- **Rutas:** 2 escriben, 2 leen, 1 páginas la alcanzan
- **Issue:** —

### `training_gap` — con reparo

- **Propósito:** Brecha de formación que declara una organización; puede compartirse con el ecosistema.
- **Claves:** PK `id` · 3 FK salientes (`created_by`→`vt_identity`, `organization_id`→`organization`, `scope_organization_id`→`organization`) · 2 entrantes
- **RLS:** ENABLE + FORCE · `training_gap_compartida_lectura` (SELECT), `training_gap_propia` (ALL) · privilegios de `vt_app_runtime`: INSERT,SELECT,UPDATE
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/training/training.service.ts:167` (INSERT) · `apps/api/src/modules/training/training.service.ts:270` (UPDATE) · `apps/api/src/modules/training/training.service.ts:340` (UPDATE) (3 sitios)
- **Lee (`apps/api`):** `apps/api/src/modules/training/training.service.ts:199` · `apps/api/src/modules/training/training.service.ts:220` · `apps/api/src/modules/training/training.service.ts:247` · `apps/api/src/modules/training/training.service.ts:315` · `apps/api/src/modules/training/training.service.ts:403` · `apps/api/src/modules/training/training.service.ts:470` · … (7 sitios)
- **Rutas:** 3 escriben, 4 leen, 1 páginas la alcanzan
- **Reparo:** BR-03: «ecosistema» equivale a todas las demás organizaciones.
- **Issue:** sin issue

### `training_gap_cluster` — correcta

- **Propósito:** Grupo de brechas que arma una organización.
- **Claves:** PK `id` · 2 FK salientes (`created_by`→`vt_identity`, `organization_id`→`organization`) · 1 entrantes
- **RLS:** ENABLE + FORCE · `training_gap_cluster_propio` (ALL) · privilegios de `vt_app_runtime`: INSERT,SELECT,UPDATE
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/training/training.service.ts:369` (INSERT) (1 sitio)
- **Lee (`apps/api`):** `apps/api/src/modules/training/training.service.ts:395` · `apps/api/src/modules/training/training.service.ts:462` · `apps/api/src/modules/training/training.service.ts:488` · `apps/api/src/modules/training/training.service.ts:517` (4 sitios)
- **Rutas:** 1 escriben, 4 leen, 1 páginas la alcanzan
- **Issue:** —

### `training_offer` — con reparo

- **Propósito:** Oferta de formación continua de una organización.
- **Claves:** PK `id` · 2 FK salientes (`created_by`→`vt_identity`, `organization_id`→`organization`) · 2 entrantes
- **RLS:** ENABLE + FORCE · `training_offer_propia` (ALL), `training_offer_vigente_lectura` (SELECT) · privilegios de `vt_app_runtime`: INSERT,SELECT,UPDATE
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/training/training.service.ts:568` (INSERT) · `apps/api/src/modules/training/training.service.ts:610` (UPDATE) (2 sitios)
- **Lee (`apps/api`):** `apps/api/src/modules/search/search.service.ts:69` · `apps/api/src/modules/training/training.service.ts:601` · `apps/api/src/modules/training/training.service.ts:649` · `apps/api/src/modules/training/training.service.ts:682` · `apps/api/src/modules/training/training.service.ts:702` · `apps/api/src/modules/training/training.service.ts:740` (6 sitios)
- **Rutas:** 2 escriben, 4 leen, 1 páginas la alcanzan
- **Reparo:** BR-03: «ecosistema» equivale a todas las demás organizaciones.
- **Issue:** sin issue

### `unit` — con reparo

- **Propósito:** Unidad organizacional jerárquica dentro de una organización (cuatro triggers cuidan la jerarquía).
- **Claves:** PK `id` · 3 FK salientes (`created_by`→`vt_identity`, `organization_id`→`organization`, `parent_id,organization_id`→`unit`) · 1 entrantes
- **RLS:** ENABLE + FORCE · `unit_tenant_isolation` (ALL) · privilegios de `vt_app_runtime`: INSERT,SELECT,UPDATE
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/organizations/unit.service.ts:98` (INSERT) · `apps/api/src/modules/organizations/unit.service.ts:150` (UPDATE) (2 sitios)
- **Lee (`apps/api`):** `apps/api/src/modules/organizations/substitution.service.ts:171` · `apps/api/src/modules/organizations/unit.service.ts:64` · `apps/api/src/modules/organizations/unit.service.ts:86` · `apps/api/src/modules/organizations/unit.service.ts:128` · `apps/api/src/modules/organizations/unit.service.ts:134` (5 sitios)
- **Rutas:** 2 escriben, 2 leen, 3 páginas la alcanzan
- **Reparo:** BR-07: es una isla. Sólo se referencia a sí misma: ni membresía, ni necesidad, ni capacidad apuntan a una unidad (`capability.subject_unit` es texto).
- **Issue:** sin issue

### `vt_session` — correcta

- **Propósito:** Sesión del navegador: hash del identificador, identidad y, si hay contexto activo, membresía y organización (clave compuesta: la membresía es de esa organización).
- **Claves:** PK `id` · 4 FK salientes (`active_membership_id`→`membership`, `active_membership_id,organization_id`→`membership`, `organization_id`→`organization`, `vt_identity_id`→`vt_identity`) · 0 entrantes
- **RLS:** sin RLS (tiene `organization_id`) · privilegios de `vt_app_runtime`: INSERT,SELECT,UPDATE
- **Filas (local):** 35
- **Escribe (`apps/api`):** `apps/api/src/auth/session.store.ts:388` (INSERT) · `apps/api/src/auth/session.store.ts:425` (UPDATE) · `apps/api/src/auth/session.store.ts:499` (UPDATE) · `apps/api/src/auth/session.store.ts:533` (UPDATE) (4 sitios) · en `packages`: `packages/auth/src/session.service.ts:146` (UPDATE) · `packages/auth/src/session.service.ts:174` (UPDATE) · `packages/auth/src/session.service.ts:200` (INSERT) · … (6 sitios)
- **Lee (`apps/api`):** `apps/api/src/auth/session.store.ts:363` · `apps/api/src/auth/session.store.ts:369` · `apps/api/src/db/platform-admin.repository.ts:641` · `apps/api/src/modules/privacidad/datos-personales.service.ts:263` (4 sitios) · en `packages`: `packages/auth/src/session.service.ts:117` · `packages/auth/src/session.service.ts:131` (2 sitios)
- **Rutas:** 6 escriben, 2 leen, 1 páginas la alcanzan
- **Reparo:** Tiene `organization_id` sin RLS; se accede por hash, nunca por organización.
- **Issue:** —

### `agreement_project` — correcta

- **Propósito:** Proyectos que cubre un convenio (N:M).
- **Claves:** PK `agreement_id,project_id` · 2 FK salientes (`agreement_id`→`agreement`, `project_id`→`project`) · 0 entrantes
- **RLS:** ENABLE + FORCE · `agreement_project_tenant_isolation` (ALL) · privilegios de `vt_app_runtime`: DELETE,INSERT,SELECT
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/agreements/agreement.service.ts:483` (INSERT) · `apps/api/src/modules/agreements/agreement.service.ts:510` (DELETE) (2 sitios)
- **Lee (`apps/api`):** `apps/api/src/modules/agreements/agreement.service.ts:536` (1 sitio)
- **Rutas:** 2 escriben, 1 leen, 1 páginas la alcanzan
- **Issue:** —

### `ai_agent` — con reparo

- **Propósito:** Catálogo de agentes de IA declarados (código, proveedor, si está habilitado).
- **Claves:** PK `code` · 0 FK salientes (ninguna) · 1 entrantes
- **RLS:** sin RLS · privilegios de `vt_app_runtime`: SELECT
- **Filas (local):** 11
- **Escribe (`apps/api`):** ninguno
- **Lee (`apps/api`):** `apps/api/src/modules/ai/agentes.service.ts:75` · `apps/api/src/modules/ai/usage.service.ts:113` (2 sitios)
- **Rutas:** 0 escriben, 2 leen, 4 páginas la alcanzan
- **Reparo:** Once declarados; cuántos tienen implementación es materia de #303, no del modelo.
- **Issue:** #303

### `capability_taxonomy` — con reparo

- **Propósito:** Catálogo jerárquico común de categorías, para capacidades y desafíos.
- **Claves:** PK `id` · 1 FK salientes (`parent_id`→`capability_taxonomy`) · 3 entrantes
- **RLS:** sin RLS · privilegios de `vt_app_runtime`: INSERT,SELECT,UPDATE
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/capabilities/taxonomy.service.ts:111` (INSERT) · `apps/api/src/modules/capabilities/taxonomy.service.ts:144` (UPDATE) (2 sitios)
- **Lee (`apps/api`):** `apps/api/src/controllers/audit.controller.ts:280` · `apps/api/src/modules/capabilities/capability.service.ts:216` · `apps/api/src/modules/capabilities/capability.service.ts:336` · `apps/api/src/modules/capabilities/capability.service.ts:364` · `apps/api/src/modules/capabilities/capability.service.ts:395` · `apps/api/src/modules/capabilities/taxonomy.service.ts:42` · … (15 sitios)
- **Rutas:** 2 escriben, 11 leen, 7 páginas la alcanzan
- **Reparo:** BR-07: cero términos y sin semilla; BR-10: sin RLS y con INSERT/UPDATE para el rol de ejecución.
- **Issue:** #300 (barrera); el catálogo vacío, sin issue

### `funding_prescreen_criterion` — correcta

- **Propósito:** Criterio evaluado en una precalificación.
- **Claves:** PK `id` · 1 FK salientes (`prescreen_id`→`funding_prescreen`) · 0 entrantes
- **RLS:** ENABLE + FORCE · `funding_prescreen_criterion_tenant_isolation` (ALL) · privilegios de `vt_app_runtime`: INSERT,SELECT
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/funding/funding.service.ts:357` (INSERT) (1 sitio)
- **Lee (`apps/api`):** `apps/api/src/modules/funding/funding.service.ts:408` (1 sitio)
- **Rutas:** 1 escriben, 1 leen, 4 páginas la alcanzan
- **Issue:** —

### `internship_assignment` — correcta

- **Propósito:** Asignación de una postulación seleccionada, con tutor opcional.
- **Claves:** PK `id` · 2 FK salientes (`application_id,application_assignable`→`internship_application`, `tutor_membership_id`→`membership`) · 1 entrantes
- **RLS:** ENABLE + FORCE · `internship_assignment_partes` (ALL) · privilegios de `vt_app_runtime`: INSERT,SELECT,UPDATE
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/internships/internship.service.ts:421` (INSERT) · `apps/api/src/modules/internships/internship.service.ts:535` (UPDATE) (2 sitios)
- **Lee (`apps/api`):** `apps/api/src/modules/internships/internship.service.ts:449` · `apps/api/src/modules/internships/internship.service.ts:551` (2 sitios)
- **Rutas:** 2 escriben, 2 leen, 1 páginas la alcanzan
- **Issue:** —

### `internship_requirement` — sin uso

- **Propósito:** Requisito de una oportunidad de práctica.
- **Claves:** PK `id` · 1 FK salientes (`opportunity_id`→`internship_opportunity`) · 0 entrantes
- **RLS:** ENABLE + FORCE · `internship_requirement_tenant_isolation` (ALL) · privilegios de `vt_app_runtime`: DELETE,INSERT,SELECT
- **Filas (local):** 0
- **Escribe (`apps/api`):** ninguno
- **Lee (`apps/api`):** ninguno
- **Nombra (SQL armado o listas):** `apps/api/src/modules/portabilidad/inventario-organizacion.ts:295` · `apps/api/src/modules/privacidad/inventario-personal.ts:399` (2 sitios)
- **Rutas:** 0 escriben, 0 leen, 0 páginas la alcanzan
- **Reparo:** BR-11: con RLS, política y privilegios, y ninguna sentencia del código la lee ni la escribe.
- **Issue:** #317

### `meeting_participant` — correcta

- **Propósito:** Asistente a una reunión: una membresía o una etiqueta de externo.
- **Claves:** PK `id` · 2 FK salientes (`meeting_id`→`meeting`, `membership_id`→`membership`) · 0 entrantes
- **RLS:** ENABLE + FORCE · `meeting_participant_tenant_isolation` (ALL) · privilegios de `vt_app_runtime`: INSERT,SELECT,UPDATE
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/meetings/meeting.service.ts:338` (INSERT) (1 sitio)
- **Lee (`apps/api`):** `apps/api/src/modules/meetings/meeting.service.ts:137` · `apps/api/src/modules/meetings/meeting.service.ts:379` (2 sitios)
- **Rutas:** 1 escriben, 7 leen, 1 páginas la alcanzan
- **Issue:** —

### `project_member` — correcta

- **Propósito:** Personas (por su membresía) que integran un proyecto (N:M).
- **Claves:** PK `project_id,membership_id` · 2 FK salientes (`membership_id`→`membership`, `project_id`→`project`) · 0 entrantes
- **RLS:** ENABLE + FORCE · `project_member_tenant_isolation` (ALL) · privilegios de `vt_app_runtime`: INSERT,SELECT,UPDATE
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/projects/project.service.ts:385` (INSERT) (1 sitio)
- **Lee (`apps/api`):** `apps/api/src/modules/projects/project.service.ts:839` (1 sitio)
- **Rutas:** 1 escriben, 1 leen, 5 páginas la alcanzan
- **Issue:** —

### `training_gap_cluster_member` — correcta

- **Propósito:** Brechas dentro de un grupo (N:M); sólo brechas compartidas (clave compuesta).
- **Claves:** PK `cluster_id,gap_id` · 2 FK salientes (`gap_id,gap_clusterable`→`training_gap`, `cluster_id`→`training_gap_cluster`) · 0 entrantes
- **RLS:** ENABLE + FORCE · `training_gap_cluster_member_del_grupo` (ALL), `training_gap_cluster_member_su_brecha_la_retira` (DELETE), `training_gap_cluster_member_su_brecha_la_ve` (SELECT) · privilegios de `vt_app_runtime`: DELETE,INSERT,SELECT
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/training/training.service.ts:333` (DELETE) · `apps/api/src/modules/training/training.service.ts:428` (INSERT) · `apps/api/src/modules/training/training.service.ts:496` (DELETE) (3 sitios)
- **Lee (`apps/api`):** `apps/api/src/modules/training/training.service.ts:469` · `apps/api/src/modules/training/training.service.ts:518` (2 sitios)
- **Rutas:** 3 escriben, 2 leen, 1 páginas la alcanzan
- **Issue:** —

### `training_offer_gap` — con reparo

- **Propósito:** Brechas que atiende una oferta (N:M).
- **Claves:** PK `offer_id,gap_id` · 2 FK salientes (`gap_id`→`training_gap`, `offer_id`→`training_offer`) · 0 entrantes
- **RLS:** ENABLE + FORCE · `training_offer_gap_de_su_oferta` (ALL) · privilegios de `vt_app_runtime`: DELETE,INSERT,SELECT
- **Filas (local):** 0
- **Escribe (`apps/api`):** `apps/api/src/modules/training/training.service.ts:712` (INSERT) (1 sitio)
- **Lee (`apps/api`):** ninguno
- **Rutas:** 1 escriben, 0 leen, 1 páginas la alcanzan
- **Reparo:** BR-11: se escribe (`training.service.ts:712`) y ningún `FROM`/`JOIN` del código la lee; sólo la exportación de la organización la nombra.
- **Issue:** sin issue

### `auth_transaction` — correcta

- **Propósito:** Transacción de ingreso en curso (state, PKCE); se consume una vez en el retorno del proveedor.
- **Claves:** PK `state_hash` · 0 FK salientes (ninguna) · 0 entrantes
- **RLS:** sin RLS · privilegios de `vt_app_runtime`: DELETE,INSERT,SELECT,UPDATE
- **Filas (local):** 1
- **Escribe (`apps/api`):** `apps/api/src/db/auth-transaction.repository.ts:66` (INSERT) · `apps/api/src/db/auth-transaction.repository.ts:75` (DELETE) · `apps/api/src/db/auth-transaction.repository.ts:88` (UPDATE) (3 sitios)
- **Lee (`apps/api`):** ninguno
- **Rutas:** 2 escriben, 0 leen, 0 páginas la alcanzan
- **Issue:** —

### `rate_limit_counter` — correcta

- **Propósito:** Contador de peticiones por cubo, sujeto y ventana. La usa un middleware global.
- **Claves:** PK `bucket,subject,window_start` · 0 FK salientes (ninguna) · 0 entrantes
- **RLS:** sin RLS · privilegios de `vt_app_runtime`: DELETE,INSERT,SELECT,UPDATE
- **Filas (local):** 3
- **Escribe (`apps/api`):** `apps/api/src/guards/limite-de-peticiones.middleware.ts:197` (INSERT) · `apps/api/src/guards/limite-de-peticiones.middleware.ts:210` (DELETE) (2 sitios)
- **Lee (`apps/api`):** ninguno
- **Rutas:** 0 escriben, 0 leen, 0 páginas la alcanzan
- **Issue:** —

### `schema_migration` — correcta

- **Propósito:** Recibo de cada migración aplicada. La escribe el ejecutor (`scripts/migrar.mjs`), no el API.
- **Claves:** PK `nombre` · 0 FK salientes (ninguna) · 0 entrantes
- **RLS:** sin RLS · privilegios de `vt_app_runtime`: ninguno
- **Filas (local):** 67
- **Escribe (`apps/api`):** ninguno
- **Lee (`apps/api`):** ninguno
- **Nombra (SQL armado o listas):** `apps/api/src/modules/privacidad/inventario-personal.ts:413` (1 sitio)
- **Rutas:** 0 escriben, 0 leen, 0 páginas la alcanzan
- **Issue:** —

### `active_membership` (vista) — correcta

- **Propósito:** Membresías vigentes ahora (activas y dentro de su plazo). `security_invoker`.
- **Filas (local):** 8
- **Escribe (`apps/api`):** ninguno
- **Lee (`apps/api`):** `apps/api/src/auth/dev-login.ts:39` · `apps/api/src/auth/session.store.ts:312` · `apps/api/src/controllers/context.controller.ts:125` · `apps/api/src/controllers/context.controller.ts:417` · `apps/api/src/db/platform-admin.repository.ts:306` · `apps/api/src/modules/audit/audit.service.ts:117` (6 sitios) · en `packages`: `packages/auth/src/session.service.ts:177` (1 sitio)
- **Issue:** —

### `active_role_grant` (vista) — sin uso

- **Propósito:** Unión de roles otorgados vigentes y membresías vigentes.
- **Filas (local):** 8
- **Escribe (`apps/api`):** ninguno
- **Lee (`apps/api`):** ninguno
- **Nombra (SQL armado o listas):** ninguno
- **Reparo:** BR-11: ningún código la lee, y es la única vista sin `security_invoker`.
- **Issue:** sin issue

### `organization_cobertura_comuna` (vista) — correcta

- **Propósito:** Cobertura desplegada a comunas: una región entera se expande a todas sus comunas. `security_invoker`.
- **Filas (local):** 0
- **Escribe (`apps/api`):** ninguno
- **Lee (`apps/api`):** `apps/api/src/controllers/organizations.controller.ts:253` (1 sitio)
- **Issue:** —

