# Atlas de datos generado — NO EDITAR A MANO

Generado por `node scripts/inventario-arquitectura.mjs` el 2026-10-20T02:38:13.006Z desde el catálogo de `vt` y `docs/architecture/clusters.json`.
Es el **modelo relacional físico**: tablas, PK, FK, nulabilidad, RLS. El modelo conceptual (MER) y el porqué están en `05-clusters-core.md` y `06-clusters-domain.md`.

**Leyenda común.** Clase en la etiqueta y en el color: núcleo · dominio · puente (PK compuesta sólo de FK) · catálogo · plataforma · externo (tabla de otro clúster).
Flecha = «tiene FK hacia»; el padre queda arriba. Línea sólida = FK NOT NULL; punteada = FK nulable. La cardinalidad y el `ON DELETE` están en la tabla de aristas, no dentro del nodo.

## D00 — Mapa de clústeres

**PREGUNTA:** ¿de qué bloques está hecha la base y cuál depende de cuál?

**CÓMO LEERLO:** cada nodo es un clúster, no una tabla. Flecha A → B = «tablas de A tienen FK hacia tablas de B»; el número es cuántas FK. Arriba queda lo que no depende de nada.

```mermaid
flowchart BT
  D01["D01 Identidad y tenencia<br/>tipo: nucleo · 11 tablas"]:::nucleo
  D02["D02 Sesión y acceso<br/>tipo: nucleo · 5 tablas"]:::nucleo
  D03["D03 Necesidad y desafío<br/>tipo: dominio · 3 tablas"]:::dominio
  D04["D04 Proyectos<br/>tipo: dominio · 6 tablas"]:::dominio
  D05["D05 Capacidades y matching<br/>tipo: dominio · 4 tablas"]:::dominio
  D06["D06 Convenios y reuniones<br/>tipo: dominio · 7 tablas"]:::dominio
  D07["D07 Financiamiento<br/>tipo: dominio · 8 tablas"]:::dominio
  D08["D08 Formación y prácticas<br/>tipo: dominio · 11 tablas"]:::dominio
  D09["D09 Conocimiento e indicadores<br/>tipo: dominio · 4 tablas"]:::dominio
  D10["D10 Territorio<br/>tipo: catalogo · 3 tablas"]:::catalogo
  D11["D11 IA y origen del dato<br/>tipo: dominio · 4 tablas"]:::dominio
  D12["D12 Plataforma<br/>tipo: plataforma · 7 tablas"]:::plataforma
  D01 -->|"1"| D10
  D02 -->|"9"| D01
  D03 -->|"8"| D01
  D03 -->|"1"| D05
  D03 -->|"1"| D10
  D04 -->|"7"| D01
  D04 -->|"1"| D03
  D04 -->|"2"| D12
  D05 -->|"12"| D01
  D05 -->|"4"| D03
  D06 -->|"10"| D01
  D06 -->|"1"| D04
  D07 -->|"8"| D01
  D07 -->|"2"| D04
  D07 -->|"1"| D12
  D08 -->|"18"| D01
  D09 -->|"7"| D01
  D10 -->|"1"| D01
  D11 -->|"4"| D01
  D11 -->|"1"| D03
  D12 -->|"7"| D01
  D12 -->|"2"| D03
  classDef nucleo fill:#E8F1FA,stroke:#1F4E79,color:#1F4E79
  classDef dominio fill:#EAF6EE,stroke:#1E6B3A,color:#1E6B3A
  classDef puente fill:#FFF6E0,stroke:#8A5A00,color:#6B4600,stroke-dasharray:4 2
  classDef catalogo fill:#F4F0FA,stroke:#5B3A8C,color:#5B3A8C
  classDef plataforma fill:#FDECEC,stroke:#8C2F2F,color:#8C2F2F
  classDef externo fill:#F3F4F6,stroke:#4B5563,color:#374151
```

| clúster | tablas | FK internas | FK salientes | RLS FORCE | con organization_id | migraciones de origen |
|---|---|---|---|---|---|---|
| D01 Identidad y tenencia | 11 | 21 | 1 | 3 | 4 | 0001, 0005, 0009, 0038, 0039, 0052, 0060 |
| D02 Sesión y acceso | 5 | 0 | 9 | 0 | 2 | 0004, 0008 |
| D03 Necesidad y desafío | 3 | 3 | 10 | 3 | 3 | 0002, 0036 |
| D04 Proyectos | 6 | 8 | 10 | 6 | 5 | 0012 |
| D05 Capacidades y matching | 4 | 5 | 16 | 4 | 3 | 0013, 0014 |
| D06 Convenios y reuniones | 7 | 5 | 11 | 7 | 4 | 0016, 0017 |
| D07 Financiamiento | 8 | 7 | 11 | 8 | 3 | 0018 |
| D08 Formación y prácticas | 11 | 9 | 18 | 11 | 5 | 0019, 0021 |
| D09 Conocimiento e indicadores | 4 | 2 | 7 | 4 | 2 | 0015, 0020 |
| D10 Territorio | 3 | 3 | 1 | 1 | 1 | 0057, 0062 |
| D11 IA y origen del dato | 4 | 1 | 5 | 3 | 3 | 0022, 0024, 0044, 0055 |
| D12 Plataforma | 7 | 0 | 9 | 4 | 3 | 0002, 0007, 0041, 0042, 0043, 0054, 0058 |

**FUENTE:** `pg_constraint` (contype='f') de la base consultada + `clusters.json`.

## D-FK — Matriz de FK entre clústeres

**PREGUNTA:** ¿qué clúster apunta a cuál, y cuánto?

Fila = clúster que tiene la FK; columna = clúster al que apunta. Diagonal = FK internas.

| desde \ hacia | D01 | D02 | D03 | D04 | D05 | D06 | D07 | D08 | D09 | D10 | D11 | D12 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| D01 | 21 | · | · | · | · | · | · | · | · | 1 | · | · |
| D02 | 9 | · | · | · | · | · | · | · | · | · | · | · |
| D03 | 8 | · | 3 | · | 1 | · | · | · | · | 1 | · | · |
| D04 | 7 | · | 1 | 8 | · | · | · | · | · | · | · | 2 |
| D05 | 12 | · | 4 | · | 5 | · | · | · | · | · | · | · |
| D06 | 10 | · | · | 1 | · | 5 | · | · | · | · | · | · |
| D07 | 8 | · | · | 2 | · | · | 7 | · | · | · | · | 1 |
| D08 | 18 | · | · | · | · | · | · | 9 | · | · | · | · |
| D09 | 7 | · | · | · | · | · | · | · | 2 | · | · | · |
| D10 | 1 | · | · | · | · | · | · | · | · | 3 | · | · |
| D11 | 4 | · | 1 | · | · | · | · | · | · | · | 1 | · |
| D12 | 7 | · | 2 | · | · | · | · | · | · | · | · | · |

**FUENTE:** `generated/fk-inventory.json`.

## D01 — Identidad y tenencia

### Lienzo B — MR físico de D01

**PREGUNTA:** ¿qué tablas tiene Identidad y tenencia, cuál es su PK y hacia dónde apuntan sus FK?

**CÓMO LEERLO:** 11 tablas del clúster y las tablas externos a los que apuntan (gris). Dentro del nodo sólo PK y FK.

```mermaid
flowchart BT
  person["person<br/>tipo: nucleo<br/>PK id"]:::nucleo
  vt_identity["vt_identity<br/>tipo: nucleo<br/>PK id<br/>FK person_id"]:::nucleo
  authentication_identity["authentication_identity<br/>tipo: nucleo<br/>PK id<br/>FK vt_identity_id"]:::nucleo
  organization["organization<br/>tipo: nucleo<br/>PK id<br/>FK comuna_cut"]:::nucleo
  membership["membership<br/>tipo: nucleo<br/>PK id<br/>FK last_organization_id, organization_id, vt_identity_id"]:::nucleo
  membership_pendiente["membership_pendiente<br/>tipo: nucleo<br/>PK id<br/>FK concedida_a, invitada_por, organization_id"]:::nucleo
  membership_substitution["membership_substitution<br/>tipo: nucleo<br/>PK id<br/>FK organization_id, performed_by, outgoing_membership_id, role, successor_membership_id"]:::nucleo
  unit["unit<br/>tipo: nucleo<br/>PK id<br/>FK created_by, organization_id, parent_id"]:::nucleo
  role_grant["role_grant<br/>tipo: nucleo<br/>PK id<br/>FK granted_by, vt_identity_id"]:::nucleo
  platform_admin["platform_admin<br/>tipo: nucleo<br/>PK vt_identity_id<br/>FK granted_by"]:::nucleo
  platform_admin_pendiente["platform_admin_pendiente<br/>tipo: nucleo<br/>PK email<br/>FK concedida_a, registrada_por"]:::nucleo
  comuna["comuna<br/>tipo: externo (D10)"]:::externo
  authentication_identity -->|"vt_identity_id · N : 1"| vt_identity
  membership -->|"2 FK"| organization
  membership -->|"vt_identity_id · N : 1"| vt_identity
  membership_pendiente -->|"2 FK"| vt_identity
  membership_pendiente -->|"organization_id · N : 1"| organization
  membership_substitution -->|"organization_id · N : 1"| organization
  membership_substitution -.->|"performed_by · N : 1"| vt_identity
  membership_substitution -->|"2 FK"| membership
  organization -.->|"comuna_cut · N : 1"| comuna
  platform_admin -->|"2 FK"| vt_identity
  platform_admin_pendiente -.->|"2 FK"| vt_identity
  role_grant -->|"2 FK"| vt_identity
  unit -.->|"created_by · N : 1"| vt_identity
  unit -->|"organization_id · N : 1"| organization
  unit -.->|"parent_id,organization_id · N : 1"| unit
  vt_identity -->|"person_id · 1 : 1"| person
  classDef nucleo fill:#E8F1FA,stroke:#1F4E79,color:#1F4E79
  classDef dominio fill:#EAF6EE,stroke:#1E6B3A,color:#1E6B3A
  classDef puente fill:#FFF6E0,stroke:#8A5A00,color:#6B4600,stroke-dasharray:4 2
  classDef catalogo fill:#F4F0FA,stroke:#5B3A8C,color:#5B3A8C
  classDef plataforma fill:#FDECEC,stroke:#8C2F2F,color:#8C2F2F
  classDef externo fill:#F3F4F6,stroke:#4B5563,color:#374151
```

**FUENTE:** catálogo de `vt` · tablas creadas en 0001_identity_core.sql, 0060_membresia_pendiente.sql, 0039_sustitucion_de_operador.sql, 0038_unidades_organizacionales.sql, 0005_role_grant_ambitos.sql, 0009_platform_admin.sql, 0052_platform_admin_varios.sql.

### Lienzo C — Aristas de D01

Una fila por FK. Esta tabla es lo verificable; el dibujo es la vista.

| desde | columna | hacia | nulable | UNIQUE | ON DELETE | cardinalidad | razonamiento | tabla creada en | confianza |
|---|---|---|---|---|---|---|---|---|---|
| authentication_identity | vt_identity_id | vt_identity | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0001_identity_core.sql | VERIFIED_DB |
| membership | last_organization_id | organization | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0001_identity_core.sql | VERIFIED_DB |
| membership | organization_id | organization | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0001_identity_core.sql | VERIFIED_DB |
| membership | vt_identity_id | vt_identity | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0001_identity_core.sql | VERIFIED_DB |
| membership_pendiente | concedida_a | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0060_membresia_pendiente.sql | VERIFIED_DB |
| membership_pendiente | invitada_por | vt_identity | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0060_membresia_pendiente.sql | VERIFIED_DB |
| membership_pendiente | organization_id | organization | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0060_membresia_pendiente.sql | VERIFIED_DB |
| membership_substitution | organization_id | organization | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0039_sustitucion_de_operador.sql | VERIFIED_DB |
| membership_substitution | performed_by | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0039_sustitucion_de_operador.sql | VERIFIED_DB |
| membership_substitution | outgoing_membership_id,organization_id,role | membership | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0039_sustitucion_de_operador.sql | VERIFIED_DB |
| membership_substitution | successor_membership_id,organization_id,role | membership | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0039_sustitucion_de_operador.sql | VERIFIED_DB |
| organization | comuna_cut | comuna | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0001_identity_core.sql | VERIFIED_DB |
| platform_admin | granted_by | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0009_platform_admin.sql | VERIFIED_DB |
| platform_admin | vt_identity_id | vt_identity | no | sí | NO ACTION | 1 : 1 | FK UNIQUE NOT NULL → 1:1 | 0009_platform_admin.sql | VERIFIED_DB |
| platform_admin_pendiente | concedida_a | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0052_platform_admin_varios.sql | VERIFIED_DB |
| platform_admin_pendiente | registrada_por | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0052_platform_admin_varios.sql | VERIFIED_DB |
| role_grant | granted_by | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0005_role_grant_ambitos.sql | VERIFIED_DB |
| role_grant | vt_identity_id | vt_identity | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0005_role_grant_ambitos.sql | VERIFIED_DB |
| unit | created_by | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0038_unidades_organizacionales.sql | VERIFIED_DB |
| unit | organization_id | organization | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0038_unidades_organizacionales.sql | VERIFIED_DB |
| unit | parent_id,organization_id | unit | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0038_unidades_organizacionales.sql | VERIFIED_DB |
| vt_identity | person_id | person | no | sí | NO ACTION | 1 : 1 | FK UNIQUE NOT NULL → 1:1 | 0001_identity_core.sql | VERIFIED_DB |

### Lienzo D — Fichas de D01

#### `person`

```text
PK        id · 4 columnas · 1 índices
TENANT    no aplica: sin organization_id
CICLO     sin máquina de estados en CHECK
PII       full_name (INFERRED por nombre)
RLS       sin RLS → sin discriminador ni RLS
GRANTS    vt_app_runtime: INSERT,SELECT,UPDATE
ESCRIBEN  3 rutas: POST /api/v1/admin/persons/:id/actions/deactivate; POST /api/v1/admin/persons/:id/actions/reactivate; GET /api/v1/auth/callback
LEEN      53 rutas: GET /api/v1/admin/memberships; POST /api/v1/admin/memberships; POST /api/v1/admin/memberships/:id/actions/revoke; POST /api/v1/admin/memberships/:id/actions/replace; POST /api/v1/admin/memberships/invitations; GET /api/v1/admin/memberships/invitations; …
PÁGINAS   /admin/memberships, /admin/seguridad, /agreements, /capabilities, /capabilities/[id]/editar, /capabilities/new, /challenges/[id], /indicators, /internships, /memberships, /needs/[id], /needs/new, /projects, /projects/[id], /projects/new
ORIGEN    db/migrations/0001_identity_core.sql
```

#### `vt_identity`

```text
PK        id · 3 columnas · 2 índices
TENANT    no aplica: sin organization_id
CICLO     sin máquina de estados en CHECK
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       sin RLS → sin discriminador ni RLS
GRANTS    vt_app_runtime: INSERT,SELECT
ESCRIBEN  1 rutas: GET /api/v1/auth/callback
LEEN      48 rutas: GET /api/v1/admin/memberships; POST /api/v1/admin/memberships; POST /api/v1/admin/memberships/:id/actions/revoke; POST /api/v1/admin/memberships/:id/actions/replace; POST /api/v1/admin/memberships/invitations; GET /api/v1/admin/memberships/invitations; …
PÁGINAS   /admin/memberships, /admin/seguridad, /agreements, /capabilities, /capabilities/[id]/editar, /capabilities/new, /challenges/[id], /indicators, /internships, /memberships, /needs/[id], /needs/new, /projects, /projects/[id], /projects/new
ORIGEN    db/migrations/0001_identity_core.sql
```

#### `authentication_identity`

```text
PK        id · 9 columnas · 4 índices
TENANT    no aplica: sin organization_id
CICLO     sin máquina de estados en CHECK
PII       email, email_verified (INFERRED por nombre)
RLS       sin RLS → sin discriminador ni RLS
GRANTS    vt_app_runtime: INSERT,SELECT,UPDATE
ESCRIBEN  1 rutas: GET /api/v1/auth/callback
LEEN      40 rutas: GET /api/v1/admin/memberships; POST /api/v1/admin/memberships; POST /api/v1/admin/memberships/:id/actions/revoke; POST /api/v1/admin/memberships/:id/actions/replace; POST /api/v1/admin/memberships/invitations; GET /api/v1/admin/memberships/invitations; …
PÁGINAS   /admin/memberships, /admin/seguridad, /capabilities, /capabilities/[id]/editar, /capabilities/new, /challenges/[id], /indicators, /memberships, /needs/[id], /needs/new
ORIGEN    db/migrations/0001_identity_core.sql
```

#### `organization`

```text
PK        id · 13 columnas · 5 índices
TENANT    no aplica: sin organization_id
CICLO     kind: universidad · empresa · estado · operador
PII       email (INFERRED por nombre)
RLS       sin RLS → sin discriminador ni RLS
GRANTS    vt_app_runtime: SELECT
ESCRIBEN  4 rutas: PATCH /api/v1/organizations/mine; POST /api/v1/admin/organizations; POST /api/v1/admin/organizations/import; PATCH /api/v1/admin/organizations/:id
LEEN      69 rutas: POST /api/v1/admin/memberships; POST /api/v1/admin/memberships/:id/actions/replace; POST /api/v1/admin/memberships/invitations; PATCH /api/v1/admin/memberships/:id/role; POST /api/v1/admin/memberships/:id/actions/reactivate; POST /api/v1/agreements/:id/organizations; …
PÁGINAS   /admin/memberships, /agreements, /capabilities, /capabilities/[id]/editar, /capabilities/new, /challenges, /challenges/[id], /funding, /indicators, /internships, /knowledge, /memberships, /mi-trabajo, /needs, /needs/[id], /needs/new, /organizations/[id], /projects, /projects/[id], /projects/new, /red, /training
ORIGEN    db/migrations/0001_identity_core.sql
```

#### `membership`

```text
PK        id · 9 columnas · 6 índices
TENANT    organization_id
CICLO     status: active · suspended · revoked
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · membership_se_borra_en_su_organizacion(DELETE), membership_se_cambia_en_su_organizacion(UPDATE), membership_se_crea_en_su_organizacion(INSERT), membership_se_lee_en_plataforma(SELECT), membership_se_lee_en_su_organizacion(SELECT), membership_se_lee_la_de_coejecutoras(SELECT), membership_se_leen_las_propias(SELECT) → aislada por vt_current_org()
GRANTS    vt_app_runtime: INSERT,SELECT,UPDATE
ESCRIBEN  8 rutas: POST /api/v1/admin/memberships; POST /api/v1/admin/memberships/:id/actions/revoke; POST /api/v1/admin/memberships/:id/actions/replace; PATCH /api/v1/admin/memberships/:id/role; POST /api/v1/admin/memberships/:id/actions/reactivate; POST /api/v1/contexts/actions/activate; …
LEEN      22 rutas: GET /api/v1/admin/memberships; GET /api/v1/audit/:subjectType/:subjectId; POST /api/v1/capabilities; GET /api/v1/mis-datos-personales; POST /api/v1/internships/opportunities/:id/applications; GET /api/v1/meetings; …
PÁGINAS   /admin/memberships, /agreements, /capabilities, /capabilities/[id]/editar, /capabilities/new, /challenges/[id], /internships, /memberships, /needs/[id], /projects, /projects/[id], /projects/new
ORIGEN    db/migrations/0001_identity_core.sql
```

#### `membership_pendiente`

```text
PK        id · 8 columnas · 3 índices
TENANT    organization_id
CICLO     sin máquina de estados en CHECK
PII       email (INFERRED por nombre)
RLS       sin RLS → DISCRIMINADOR SIN RLS
GRANTS    vt_app_runtime: DELETE,INSERT,SELECT,UPDATE
ESCRIBEN  5 rutas: POST /api/v1/admin/memberships/:id/actions/revoke; POST /api/v1/admin/memberships/:id/actions/replace; POST /api/v1/admin/memberships/invitations; DELETE /api/v1/admin/memberships/invitations/:id; GET /api/v1/auth/callback
LEEN      1 rutas: GET /api/v1/admin/memberships/invitations
PÁGINAS   /admin/memberships, /memberships
ORIGEN    db/migrations/0060_membresia_pendiente.sql
```

#### `membership_substitution`

```text
PK        id · 9 columnas · 3 índices
TENANT    organization_id
CICLO     sin máquina de estados en CHECK
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · membership_substitution_tenant_isolation(ALL) → aislada por vt_current_org()
GRANTS    vt_app_runtime: INSERT,SELECT
ESCRIBEN  1 rutas: POST /api/v1/admin/memberships/:id/actions/replace
LEEN      1 rutas: GET /api/v1/admin/memberships/substitutions
PÁGINAS   /admin/memberships, /memberships
ORIGEN    db/migrations/0039_sustitucion_de_operador.sql
```

#### `unit`

```text
PK        id · 8 columnas · 5 índices
TENANT    organization_id
CICLO     status: active · inactive
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · unit_tenant_isolation(ALL) → aislada por vt_current_org()
GRANTS    vt_app_runtime: INSERT,SELECT,UPDATE
ESCRIBEN  2 rutas: POST /api/v1/units; POST /api/v1/units/:id/actions/deactivate
LEEN      2 rutas: POST /api/v1/admin/memberships/:id/actions/replace; GET /api/v1/units
PÁGINAS   /admin/memberships, /memberships, /units
ORIGEN    db/migrations/0038_unidades_organizacionales.sql
```

#### `role_grant`

```text
PK        id · 12 columnas · 3 índices
TENANT    no aplica: sin organization_id
CICLO     status: active · suspended · revoked
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       sin RLS → sin discriminador ni RLS
GRANTS    vt_app_runtime: INSERT,SELECT,UPDATE
ESCRIBEN  1 rutas: POST /api/v1/admin/memberships/:id/actions/replace
LEEN      1 rutas: GET /api/v1/mis-datos-personales
PÁGINAS   /admin/memberships, /memberships
ORIGEN    db/migrations/0005_role_grant_ambitos.sql
```

#### `platform_admin`

```text
PK        vt_identity_id · 4 columnas · 1 índices
TENANT    no aplica: sin organization_id
CICLO     sin máquina de estados en CHECK
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       sin RLS → sin discriminador ni RLS
GRANTS    vt_app_runtime: SELECT
ESCRIBEN  0 rutas
LEEN      3 rutas: POST /api/v1/contexts/actions/activate; GET /api/v1/mis-datos-personales; GET /api/v1/auth/status
PÁGINAS   ninguna alcanzable
ORIGEN    db/migrations/0009_platform_admin.sql
```

#### `platform_admin_pendiente`

```text
PK        email · 5 columnas · 1 índices
TENANT    no aplica: sin organization_id
CICLO     sin máquina de estados en CHECK
PII       email (INFERRED por nombre)
RLS       sin RLS → sin discriminador ni RLS
GRANTS    vt_app_runtime: SELECT
ESCRIBEN  0 rutas
LEEN      1 rutas: GET /api/v1/auth/callback
PÁGINAS   ninguna alcanzable
ORIGEN    db/migrations/0052_platform_admin_varios.sql
```

## D02 — Sesión y acceso

### Lienzo B — MR físico de D02

**PREGUNTA:** ¿qué tablas tiene Sesión y acceso, cuál es su PK y hacia dónde apuntan sus FK?

**CÓMO LEERLO:** 5 tablas del clúster y las tablas externos a los que apuntan (gris). Dentro del nodo sólo PK y FK.

```mermaid
flowchart BT
  vt_session["vt_session<br/>tipo: nucleo<br/>PK id<br/>FK active_membership_id, organization_id, vt_identity_id"]:::nucleo
  session["session<br/>tipo: nucleo<br/>PK sid<br/>FK vt_identity_id"]:::nucleo
  auth_transaction["auth_transaction<br/>tipo: nucleo<br/>PK state_hash"]:::nucleo
  auth_event["auth_event<br/>tipo: nucleo<br/>PK id<br/>FK actor_identity, vt_identity_id"]:::nucleo
  identity_link_request["identity_link_request<br/>tipo: nucleo<br/>PK id<br/>FK candidate_vt_identity_id, resolved_by"]:::nucleo
  vt_identity["vt_identity<br/>tipo: externo (D01)"]:::externo
  membership["membership<br/>tipo: externo (D01)"]:::externo
  organization["organization<br/>tipo: externo (D01)"]:::externo
  auth_event -.->|"2 FK"| vt_identity
  identity_link_request -.->|"2 FK"| vt_identity
  session -->|"vt_identity_id · N : 1"| vt_identity
  vt_session -.->|"2 FK"| membership
  vt_session -.->|"organization_id · N : 1"| organization
  vt_session -->|"vt_identity_id · N : 1"| vt_identity
  classDef nucleo fill:#E8F1FA,stroke:#1F4E79,color:#1F4E79
  classDef dominio fill:#EAF6EE,stroke:#1E6B3A,color:#1E6B3A
  classDef puente fill:#FFF6E0,stroke:#8A5A00,color:#6B4600,stroke-dasharray:4 2
  classDef catalogo fill:#F4F0FA,stroke:#5B3A8C,color:#5B3A8C
  classDef plataforma fill:#FDECEC,stroke:#8C2F2F,color:#8C2F2F
  classDef externo fill:#F3F4F6,stroke:#4B5563,color:#374151
```

**FUENTE:** catálogo de `vt` · tablas creadas en 0004_bff_session_google.sql, 0008_session_store.sql.

### Lienzo C — Aristas de D02

Una fila por FK. Esta tabla es lo verificable; el dibujo es la vista.

| desde | columna | hacia | nulable | UNIQUE | ON DELETE | cardinalidad | razonamiento | tabla creada en | confianza |
|---|---|---|---|---|---|---|---|---|---|
| auth_event | actor_identity | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0004_bff_session_google.sql | VERIFIED_DB |
| auth_event | vt_identity_id | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0004_bff_session_google.sql | VERIFIED_DB |
| identity_link_request | candidate_vt_identity_id | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0004_bff_session_google.sql | VERIFIED_DB |
| identity_link_request | resolved_by | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0004_bff_session_google.sql | VERIFIED_DB |
| session | vt_identity_id | vt_identity | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0008_session_store.sql | VERIFIED_DB |
| vt_session | active_membership_id | membership | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0004_bff_session_google.sql | VERIFIED_DB |
| vt_session | active_membership_id,organization_id | membership | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0004_bff_session_google.sql | VERIFIED_DB |
| vt_session | organization_id | organization | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0004_bff_session_google.sql | VERIFIED_DB |
| vt_session | vt_identity_id | vt_identity | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0004_bff_session_google.sql | VERIFIED_DB |

### Lienzo D — Fichas de D02

#### `vt_session`

```text
PK        id · 12 columnas · 4 índices
TENANT    organization_id
CICLO     sin máquina de estados en CHECK
PII       sid_hash (INFERRED por nombre)
RLS       sin RLS → DISCRIMINADOR SIN RLS
GRANTS    vt_app_runtime: INSERT,SELECT,UPDATE
ESCRIBEN  6 rutas: POST /api/v1/contexts/actions/activate; POST /api/v1/test/session; GET /api/v1/auth/callback; POST /api/v1/auth/logout; GET /api/v1/auth/logout; GET /api/v1/auth/status
LEEN      2 rutas: GET /api/v1/mis-datos-personales; GET /api/v1/admin/security
PÁGINAS   /admin/seguridad
ORIGEN    db/migrations/0004_bff_session_google.sql
```

#### `session`

```text
PK        sid · 8 columnas · 2 índices
TENANT    organization_id
CICLO     sin máquina de estados en CHECK
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       sin RLS → DISCRIMINADOR SIN RLS
GRANTS    vt_app_runtime: DELETE,INSERT,SELECT,UPDATE
ESCRIBEN  0 rutas
LEEN      1 rutas: GET /api/v1/mis-datos-personales
PÁGINAS   ninguna alcanzable
ORIGEN    db/migrations/0008_session_store.sql
```

#### `auth_transaction`

```text
PK        state_hash · 8 columnas · 2 índices
TENANT    no aplica: sin organization_id
CICLO     sin máquina de estados en CHECK
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       sin RLS → sin discriminador ni RLS
GRANTS    vt_app_runtime: DELETE,INSERT,SELECT,UPDATE
ESCRIBEN  2 rutas: GET /api/v1/auth/login; GET /api/v1/auth/callback
LEEN      0 rutas
PÁGINAS   ninguna alcanzable
ORIGEN    db/migrations/0004_bff_session_google.sql
```

#### `auth_event`

```text
PK        id · 8 columnas · 2 índices
TENANT    no aplica: sin organization_id
CICLO     sin máquina de estados en CHECK
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       sin RLS → sin discriminador ni RLS
GRANTS    vt_app_runtime: INSERT,SELECT
ESCRIBEN  2 rutas: POST /api/v1/contexts/actions/activate; GET /api/v1/auth/callback
LEEN      1 rutas: GET /api/v1/mis-datos-personales
PÁGINAS   ninguna alcanzable
ORIGEN    db/migrations/0004_bff_session_google.sql
```

#### `identity_link_request`

```text
PK        id · 12 columnas · 2 índices
TENANT    no aplica: sin organization_id
CICLO     status: pendiente · aprobada · rechazada
PII       email, email_verified (INFERRED por nombre)
RLS       sin RLS → sin discriminador ni RLS
GRANTS    vt_app_runtime: INSERT,SELECT,UPDATE
ESCRIBEN  0 rutas
LEEN      1 rutas: GET /api/v1/mis-datos-personales
PÁGINAS   ninguna alcanzable
ORIGEN    db/migrations/0004_bff_session_google.sql
```

## D03 — Necesidad y desafío

### Lienzo B — MR físico de D03

**PREGUNTA:** ¿qué tablas tiene Necesidad y desafío, cuál es su PK y hacia dónde apuntan sus FK?

**CÓMO LEERLO:** 3 tablas del clúster y las tablas externos a los que apuntan (gris). Dentro del nodo sólo PK y FK.

```mermaid
flowchart BT
  need["need<br/>tipo: dominio<br/>PK id<br/>FK commune_cut, created_by, organization_id"]:::dominio
  challenge["challenge<br/>tipo: dominio<br/>PK id<br/>FK closed_by, created_by, need_id, organization_id, reviewed_by"]:::dominio
  challenge_taxonomy["challenge_taxonomy<br/>tipo: puente<br/>PK challenge_id,taxonomy_id<br/>FK added_by, organization_id"]:::puente
  vt_identity["vt_identity<br/>tipo: externo (D01)"]:::externo
  organization["organization<br/>tipo: externo (D01)"]:::externo
  capability_taxonomy["capability_taxonomy<br/>tipo: externo (D05)"]:::externo
  comuna["comuna<br/>tipo: externo (D10)"]:::externo
  challenge -->|"3 FK"| vt_identity
  challenge -.->|"2 FK"| need
  challenge -->|"organization_id · N : 1"| organization
  challenge_taxonomy -.->|"added_by · N : 1"| vt_identity
  challenge_taxonomy -->|"challenge_id,organization_id · N : 1"| challenge
  challenge_taxonomy -->|"organization_id · N : 1"| organization
  challenge_taxonomy -->|"taxonomy_id · N : 1"| capability_taxonomy
  need -.->|"commune_cut · N : 1"| comuna
  need -->|"created_by · N : 1"| vt_identity
  need -->|"organization_id · N : 1"| organization
  classDef nucleo fill:#E8F1FA,stroke:#1F4E79,color:#1F4E79
  classDef dominio fill:#EAF6EE,stroke:#1E6B3A,color:#1E6B3A
  classDef puente fill:#FFF6E0,stroke:#8A5A00,color:#6B4600,stroke-dasharray:4 2
  classDef catalogo fill:#F4F0FA,stroke:#5B3A8C,color:#5B3A8C
  classDef plataforma fill:#FDECEC,stroke:#8C2F2F,color:#8C2F2F
  classDef externo fill:#F3F4F6,stroke:#4B5563,color:#374151
```

**FUENTE:** catálogo de `vt` · tablas creadas en 0002_need_challenge_audit.sql, 0036_ciclo_del_desafio.sql.

### Lienzo C — Aristas de D03

Una fila por FK. Esta tabla es lo verificable; el dibujo es la vista.

| desde | columna | hacia | nulable | UNIQUE | ON DELETE | cardinalidad | razonamiento | tabla creada en | confianza |
|---|---|---|---|---|---|---|---|---|---|
| challenge | closed_by | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0002_need_challenge_audit.sql | VERIFIED_DB |
| challenge | created_by | vt_identity | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0002_need_challenge_audit.sql | VERIFIED_DB |
| challenge | need_id | need | sí | sí | NO ACTION | 1 : 1 | FK UNIQUE y nulable → 1:1 opcional | 0002_need_challenge_audit.sql | VERIFIED_DB |
| challenge | need_id,organization_id | need | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0002_need_challenge_audit.sql | VERIFIED_DB |
| challenge | organization_id | organization | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0002_need_challenge_audit.sql | VERIFIED_DB |
| challenge | reviewed_by | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0002_need_challenge_audit.sql | VERIFIED_DB |
| challenge_taxonomy | added_by | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0036_ciclo_del_desafio.sql | VERIFIED_DB |
| challenge_taxonomy | challenge_id,organization_id | challenge | no | no | CASCADE | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0036_ciclo_del_desafio.sql | VERIFIED_DB |
| challenge_taxonomy | organization_id | organization | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0036_ciclo_del_desafio.sql | VERIFIED_DB |
| challenge_taxonomy | taxonomy_id | capability_taxonomy | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0036_ciclo_del_desafio.sql | VERIFIED_DB |
| need | commune_cut | comuna | sí | no | SET NULL | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0002_need_challenge_audit.sql | VERIFIED_DB |
| need | created_by | vt_identity | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0002_need_challenge_audit.sql | VERIFIED_DB |
| need | organization_id | organization | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0002_need_challenge_audit.sql | VERIFIED_DB |

### Lienzo D — Fichas de D03

#### `need`

```text
PK        id · 14 columnas · 4 índices
TENANT    organization_id
CICLO     status: draft · structured · converted · archived | visibility: private · ecosystem · public
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · need_convertida_la_lee_la_universidad(SELECT), need_convertida_la_lee_la_universidad_de_su_region(SELECT), need_convertida_la_lee_quien_observa_su_region(SELECT), need_la_lee_quien_revisa_su_desafio(SELECT), need_tenant_isolation(ALL) → aislada por vt_current_org()
GRANTS    vt_app_runtime: SELECT
ESCRIBEN  4 rutas: POST /api/v1/needs; PATCH /api/v1/needs/:id; POST /api/v1/needs/:id/actions/apply-suggestion; POST /api/v1/needs/:id/actions/convert
LEEN      17 rutas: GET /api/v1/search; GET /api/v1/challenges; GET /api/v1/challenges/:id; POST /api/v1/challenges/:id/actions/review; POST /api/v1/needs/:id/documents; GET /api/v1/needs/:id/documents; …
PÁGINAS   /challenges, /challenges/[id], /indicators, /mi-trabajo, /needs, /needs/[id], /needs/new, /projects/[id]
ORIGEN    db/migrations/0002_need_challenge_audit.sql
```

#### `challenge`

```text
PK        id · 24 columnas · 8 índices
TENANT    organization_id
CICLO     status: admissible · published | status: submitted · admissible · published · draft | status: published · published · closed | status: draft · submitted · admissible · published · closed | status: published · private · published · closed · private | visibility: private · ecosystem · public
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · challenge_lo_decide_quien_revisa_admisibilidad(UPDATE), challenge_lo_lee_la_organizacion_invitada(SELECT), challenge_lo_lee_quien_gestiona_el_matching(SELECT), challenge_lo_lee_quien_revisa_admisibilidad(SELECT), challenge_tenant_isolation(ALL) → aislada por vt_current_org()
GRANTS    vt_app_runtime: INSERT,SELECT,UPDATE
ESCRIBEN  8 rutas: POST /api/v1/challenges; PATCH /api/v1/challenges/:id; POST /api/v1/challenges/:id/actions/submit; POST /api/v1/challenges/:id/actions/review; POST /api/v1/challenges/:id/actions/send-to-matching; POST /api/v1/challenges/:id/actions/close; …
LEEN      17 rutas: GET /api/v1/work-queue; GET /api/v1/search; GET /api/v1/challenges; GET /api/v1/challenges/:id; GET /api/v1/challenges/:id/taxonomies; POST /api/v1/challenges/:id/taxonomies; …
PÁGINAS   /agreements, /challenges, /challenges/[id], /indicators, /mi-trabajo, /needs, /needs/[id], /needs/new, /projects, /projects/[id], /projects/new
ORIGEN    db/migrations/0002_need_challenge_audit.sql
```

#### `challenge_taxonomy`

```text
PK        challenge_id,taxonomy_id · 5 columnas · 3 índices
TENANT    organization_id
CICLO     sin máquina de estados en CHECK
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · challenge_taxonomy_la_lee_quien_gestiona_el_matching(SELECT), challenge_taxonomy_tenant_isolation(ALL) → aislada por vt_current_org()
GRANTS    vt_app_runtime: DELETE,INSERT,SELECT
ESCRIBEN  2 rutas: POST /api/v1/challenges/:id/taxonomies; DELETE /api/v1/challenges/:id/taxonomies/:taxonomyId
LEEN      2 rutas: GET /api/v1/challenges/:id/taxonomies; GET /api/v1/challenges/:id/compatible-capabilities
PÁGINAS   /challenges, /challenges/[id], /mi-trabajo, /needs, /needs/[id], /projects/[id]
ORIGEN    db/migrations/0036_ciclo_del_desafio.sql
```

## D04 — Proyectos

### Lienzo B — MR físico de D04

**PREGUNTA:** ¿qué tablas tiene Proyectos, cuál es su PK y hacia dónde apuntan sus FK?

**CÓMO LEERLO:** 6 tablas del clúster y las tablas externos a los que apuntan (gris). Dentro del nodo sólo PK y FK.

```mermaid
flowchart BT
  project["project<br/>tipo: dominio<br/>PK id<br/>FK challenge_id, created_by, organization_id"]:::dominio
  project_member["project_member<br/>tipo: puente<br/>PK project_id,membership_id"]:::puente
  project_organization["project_organization<br/>tipo: puente<br/>PK project_id,organization_id"]:::puente
  project_risk["project_risk<br/>tipo: dominio<br/>PK id<br/>FK project_id, organization_id"]:::dominio
  milestone["milestone<br/>tipo: dominio<br/>PK id<br/>FK project_id, organization_id"]:::dominio
  deliverable["deliverable<br/>tipo: dominio<br/>PK id<br/>FK evidence_file_id, organization_id, project_id"]:::dominio
  file_asset["file_asset<br/>tipo: externo (D12)"]:::externo
  organization["organization<br/>tipo: externo (D01)"]:::externo
  challenge["challenge<br/>tipo: externo (D03)"]:::externo
  vt_identity["vt_identity<br/>tipo: externo (D01)"]:::externo
  membership["membership<br/>tipo: externo (D01)"]:::externo
  deliverable -.->|"2 FK"| file_asset
  deliverable -->|"2 FK"| project
  deliverable -->|"organization_id · N : 1"| organization
  milestone -->|"2 FK"| project
  milestone -->|"organization_id · N : 1"| organization
  project -.->|"challenge_id · N : 1"| challenge
  project -->|"created_by · N : 1"| vt_identity
  project -->|"organization_id · N : 1"| organization
  project_member -->|"membership_id · N : 1"| membership
  project_member -->|"project_id · N : 1"| project
  project_organization -->|"organization_id · N : 1"| organization
  project_organization -->|"project_id · N : 1"| project
  project_risk -->|"2 FK"| project
  project_risk -->|"organization_id · N : 1"| organization
  classDef nucleo fill:#E8F1FA,stroke:#1F4E79,color:#1F4E79
  classDef dominio fill:#EAF6EE,stroke:#1E6B3A,color:#1E6B3A
  classDef puente fill:#FFF6E0,stroke:#8A5A00,color:#6B4600,stroke-dasharray:4 2
  classDef catalogo fill:#F4F0FA,stroke:#5B3A8C,color:#5B3A8C
  classDef plataforma fill:#FDECEC,stroke:#8C2F2F,color:#8C2F2F
  classDef externo fill:#F3F4F6,stroke:#4B5563,color:#374151
```

**FUENTE:** catálogo de `vt` · tablas creadas en 0012_proyectos.sql.

### Lienzo C — Aristas de D04

Una fila por FK. Esta tabla es lo verificable; el dibujo es la vista.

| desde | columna | hacia | nulable | UNIQUE | ON DELETE | cardinalidad | razonamiento | tabla creada en | confianza |
|---|---|---|---|---|---|---|---|---|---|
| deliverable | evidence_file_id | file_asset | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0012_proyectos.sql | VERIFIED_DB |
| deliverable | evidence_file_id,organization_id | file_asset | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0012_proyectos.sql | VERIFIED_DB |
| deliverable | project_id,organization_id | project | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0012_proyectos.sql | VERIFIED_DB |
| deliverable | organization_id | organization | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0012_proyectos.sql | VERIFIED_DB |
| deliverable | project_id | project | no | no | CASCADE | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0012_proyectos.sql | VERIFIED_DB |
| milestone | project_id,organization_id | project | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0012_proyectos.sql | VERIFIED_DB |
| milestone | organization_id | organization | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0012_proyectos.sql | VERIFIED_DB |
| milestone | project_id | project | no | no | CASCADE | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0012_proyectos.sql | VERIFIED_DB |
| project | challenge_id | challenge | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0012_proyectos.sql | VERIFIED_DB |
| project | created_by | vt_identity | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0012_proyectos.sql | VERIFIED_DB |
| project | organization_id | organization | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0012_proyectos.sql | VERIFIED_DB |
| project_member | membership_id | membership | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0012_proyectos.sql | VERIFIED_DB |
| project_member | project_id | project | no | no | CASCADE | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0012_proyectos.sql | VERIFIED_DB |
| project_organization | organization_id | organization | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0012_proyectos.sql | VERIFIED_DB |
| project_organization | project_id | project | no | no | CASCADE | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0012_proyectos.sql | VERIFIED_DB |
| project_risk | project_id,organization_id | project | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0012_proyectos.sql | VERIFIED_DB |
| project_risk | organization_id | organization | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0012_proyectos.sql | VERIFIED_DB |
| project_risk | project_id | project | no | no | CASCADE | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0012_proyectos.sql | VERIFIED_DB |

### Lienzo D — Fichas de D04

#### `project`

```text
PK        id · 14 columnas · 5 índices
TENANT    organization_id
CICLO     status: revision · formulacion · aprobacion · ejecucion · observacion · suspendido · cierre · evaluacion
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · project_tenant_isolation(ALL) → aislada por vt_current_org()
GRANTS    vt_app_runtime: INSERT,SELECT,UPDATE
ESCRIBEN  11 rutas: POST /api/v1/projects; PATCH /api/v1/projects/:id/status; POST /api/v1/projects/:id/actions/close; POST /api/v1/projects/:id/members; POST /api/v1/projects/:id/organizations; POST /api/v1/projects/:id/milestones; …
LEEN      15 rutas: POST /api/v1/admin/memberships/:id/actions/replace; POST /api/v1/agreements/:id/projects; GET /api/v1/agreements/:id/projects; GET /api/v1/work-queue; GET /api/v1/search; POST /api/v1/funding/calls/:id/applications; …
PÁGINAS   /admin/memberships, /agreements, /challenges/[id], /funding, /memberships, /mi-trabajo, /organizations/[id], /projects, /projects/[id], /projects/new, /red
ORIGEN    db/migrations/0012_proyectos.sql
```

#### `project_member`

```text
PK        project_id,membership_id · 4 columnas · 1 índices
TENANT    no aplica: sin organization_id
CICLO     sin máquina de estados en CHECK
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · project_member_lo_agrega_la_duena(INSERT), project_member_lo_cambia_la_duena(UPDATE), project_member_lo_quita_la_duena(DELETE), project_member_se_lee_con_su_proyecto(SELECT) → aislada por vt_current_org()
GRANTS    vt_app_runtime: INSERT,SELECT,UPDATE
ESCRIBEN  1 rutas: POST /api/v1/projects/:id/members
LEEN      1 rutas: GET /api/v1/projects/:id/members
PÁGINAS   /agreements, /challenges/[id], /projects, /projects/[id], /projects/new
ORIGEN    db/migrations/0012_proyectos.sql
```

#### `project_organization`

```text
PK        project_id,organization_id · 4 columnas · 1 índices
TENANT    organization_id
CICLO     sin máquina de estados en CHECK
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · project_organization_la_agrega_la_duena(INSERT), project_organization_la_cambia_la_duena(UPDATE), project_organization_la_quita_la_duena(DELETE), project_organization_se_lee_con_su_proyecto(SELECT) → aislada por vt_current_org()
GRANTS    vt_app_runtime: INSERT,SELECT,UPDATE
ESCRIBEN  1 rutas: POST /api/v1/projects/:id/organizations
LEEN      5 rutas: POST /api/v1/meetings/:id/participants; GET /api/v1/network; POST /api/v1/projects/:id/members; GET /api/v1/projects/:id/organizations; GET /api/v1/projects/:id/candidate-members
PÁGINAS   /agreements, /challenges/[id], /projects, /projects/[id], /projects/new, /red
ORIGEN    db/migrations/0012_proyectos.sql
```

#### `project_risk`

```text
PK        id · 9 columnas · 3 índices
TENANT    organization_id
CICLO     status: abierto · mitigado · materializado · cerrado
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · project_risk_tenant_isolation(ALL) → aislada por vt_current_org()
GRANTS    vt_app_runtime: INSERT,SELECT,UPDATE
ESCRIBEN  2 rutas: POST /api/v1/projects/:id/risks; PATCH /api/v1/risks/:id/status
LEEN      1 rutas: GET /api/v1/projects/:id/risks
PÁGINAS   /agreements, /challenges/[id], /projects, /projects/[id], /projects/new
ORIGEN    db/migrations/0012_proyectos.sql
```

#### `milestone`

```text
PK        id · 7 columnas · 3 índices
TENANT    organization_id
CICLO     sin máquina de estados en CHECK
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · milestone_tenant_isolation(ALL) → aislada por vt_current_org()
GRANTS    vt_app_runtime: INSERT,SELECT,UPDATE
ESCRIBEN  2 rutas: POST /api/v1/projects/:id/milestones; POST /api/v1/milestones/:id/actions/meet
LEEN      1 rutas: GET /api/v1/projects/:id/milestones
PÁGINAS   /agreements, /challenges/[id], /projects, /projects/[id], /projects/new
ORIGEN    db/migrations/0012_proyectos.sql
```

#### `deliverable`

```text
PK        id · 9 columnas · 3 índices
TENANT    organization_id
CICLO     status: pendiente · en_curso · entregado · rechazado
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · deliverable_tenant_isolation(ALL) → aislada por vt_current_org()
GRANTS    vt_app_runtime: INSERT,SELECT,UPDATE
ESCRIBEN  2 rutas: POST /api/v1/projects/:id/deliverables; POST /api/v1/deliverables/:id/actions/deliver
LEEN      1 rutas: GET /api/v1/projects/:id/deliverables
PÁGINAS   /agreements, /challenges/[id], /projects, /projects/[id], /projects/new
ORIGEN    db/migrations/0012_proyectos.sql
```

## D05 — Capacidades y matching

### Lienzo B — MR físico de D05

**PREGUNTA:** ¿qué tablas tiene Capacidades y matching, cuál es su PK y hacia dónde apuntan sus FK?

**CÓMO LEERLO:** 4 tablas del clúster y las tablas externos a los que apuntan (gris). Dentro del nodo sólo PK y FK.

```mermaid
flowchart BT
  capability["capability<br/>tipo: dominio<br/>PK id<br/>FK created_by, last_edited_by, organization_id, subject_person_id, taxonomy_id, validated_by"]:::dominio
  capability_taxonomy["capability_taxonomy<br/>tipo: dominio<br/>PK id<br/>FK parent_id"]:::dominio
  match_candidate["match_candidate<br/>tipo: dominio<br/>PK id<br/>FK capability_id, challenge_id, created_by, organization_id, desafio_en_matching, shortlisted_by"]:::dominio
  collaboration_invitation["collaboration_invitation<br/>tipo: dominio<br/>PK id<br/>FK candidate_id, candidate_invitable, capability_id, challenge_id, organization_id, invited_organization_id, responded_by, sent_by"]:::dominio
  vt_identity["vt_identity<br/>tipo: externo (D01)"]:::externo
  organization["organization<br/>tipo: externo (D01)"]:::externo
  person["person<br/>tipo: externo (D01)"]:::externo
  challenge["challenge<br/>tipo: externo (D03)"]:::externo
  capability -.->|"3 FK"| vt_identity
  capability -->|"organization_id · N : 1"| organization
  capability -.->|"subject_person_id · N : 1"| person
  capability -.->|"taxonomy_id · N : 1"| capability_taxonomy
  capability_taxonomy -.->|"parent_id · N : 1"| capability_taxonomy
  collaboration_invitation -->|"candidate_id,candidate_invitable · N : 1"| match_candidate
  collaboration_invitation -->|"capability_id · N : 1"| capability
  collaboration_invitation -->|"challenge_id,organization_id · N : 1"| challenge
  collaboration_invitation -->|"2 FK"| organization
  collaboration_invitation -.->|"2 FK"| vt_identity
  match_candidate -->|"capability_id · N : 1"| capability
  match_candidate -->|"3 FK"| challenge
  match_candidate -.->|"2 FK"| vt_identity
  match_candidate -->|"organization_id · N : 1"| organization
  classDef nucleo fill:#E8F1FA,stroke:#1F4E79,color:#1F4E79
  classDef dominio fill:#EAF6EE,stroke:#1E6B3A,color:#1E6B3A
  classDef puente fill:#FFF6E0,stroke:#8A5A00,color:#6B4600,stroke-dasharray:4 2
  classDef catalogo fill:#F4F0FA,stroke:#5B3A8C,color:#5B3A8C
  classDef plataforma fill:#FDECEC,stroke:#8C2F2F,color:#8C2F2F
  classDef externo fill:#F3F4F6,stroke:#4B5563,color:#374151
```

**FUENTE:** catálogo de `vt` · tablas creadas en 0013_capacidades.sql, 0014_matching.sql.

### Lienzo C — Aristas de D05

Una fila por FK. Esta tabla es lo verificable; el dibujo es la vista.

| desde | columna | hacia | nulable | UNIQUE | ON DELETE | cardinalidad | razonamiento | tabla creada en | confianza |
|---|---|---|---|---|---|---|---|---|---|
| capability | created_by | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0013_capacidades.sql | VERIFIED_DB |
| capability | last_edited_by | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0013_capacidades.sql | VERIFIED_DB |
| capability | organization_id | organization | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0013_capacidades.sql | VERIFIED_DB |
| capability | subject_person_id | person | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0013_capacidades.sql | VERIFIED_DB |
| capability | taxonomy_id | capability_taxonomy | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0013_capacidades.sql | VERIFIED_DB |
| capability | validated_by | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0013_capacidades.sql | VERIFIED_DB |
| capability_taxonomy | parent_id | capability_taxonomy | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0013_capacidades.sql | VERIFIED_DB |
| collaboration_invitation | candidate_id,candidate_invitable | match_candidate | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0014_matching.sql | VERIFIED_DB |
| collaboration_invitation | capability_id | capability | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0014_matching.sql | VERIFIED_DB |
| collaboration_invitation | challenge_id,organization_id | challenge | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0014_matching.sql | VERIFIED_DB |
| collaboration_invitation | invited_organization_id | organization | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0014_matching.sql | VERIFIED_DB |
| collaboration_invitation | organization_id | organization | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0014_matching.sql | VERIFIED_DB |
| collaboration_invitation | responded_by | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0014_matching.sql | VERIFIED_DB |
| collaboration_invitation | sent_by | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0014_matching.sql | VERIFIED_DB |
| match_candidate | capability_id | capability | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0014_matching.sql | VERIFIED_DB |
| match_candidate | challenge_id | challenge | no | no | CASCADE | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0014_matching.sql | VERIFIED_DB |
| match_candidate | created_by | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0014_matching.sql | VERIFIED_DB |
| match_candidate | challenge_id,organization_id | challenge | no | no | CASCADE | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0014_matching.sql | VERIFIED_DB |
| match_candidate | challenge_id,desafio_en_matching | challenge | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0014_matching.sql | VERIFIED_DB |
| match_candidate | organization_id | organization | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0014_matching.sql | VERIFIED_DB |
| match_candidate | shortlisted_by | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0014_matching.sql | VERIFIED_DB |

### Lienzo D — Fichas de D05

#### `capability`

```text
PK        id · 18 columnas · 6 índices
TENANT    organization_id
CICLO     visibility: institucional · ecosistema
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · capability_ecosistema_lectura(SELECT), capability_propia(ALL) → aislada por vt_current_org()
GRANTS    vt_app_runtime: INSERT,SELECT,UPDATE
ESCRIBEN  4 rutas: POST /api/v1/capabilities; PATCH /api/v1/capabilities/:id; PATCH /api/v1/capabilities/:id/validation; PATCH /api/v1/capabilities/:id/visibility
LEEN      11 rutas: GET /api/v1/search; GET /api/v1/capabilities; GET /api/v1/capabilities/:id; GET /api/v1/challenges; GET /api/v1/challenges/:id; GET /api/v1/mis-datos-personales; …
PÁGINAS   /capabilities, /capabilities/[id]/editar, /capabilities/new, /challenges, /challenges/[id], /mi-trabajo, /needs, /needs/[id], /projects/[id]
ORIGEN    db/migrations/0013_capacidades.sql
```

#### `capability_taxonomy`

```text
PK        id · 5 columnas · 3 índices
TENANT    no aplica: sin organization_id
CICLO     sin máquina de estados en CHECK
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · capability_taxonomy_la_lee_cualquiera(SELECT), capability_taxonomy_la_opera_el_migrador(ALL), capability_taxonomy_se_cambia_en_plataforma(UPDATE), capability_taxonomy_se_crea_en_plataforma(INSERT) → RLS con condición distinta de vt_current_org()
GRANTS    vt_app_runtime: INSERT,SELECT,UPDATE
ESCRIBEN  2 rutas: POST /api/v1/capability-taxonomy; PATCH /api/v1/capability-taxonomy/:id/parent
LEEN      12 rutas: GET /api/v1/audit/:subjectType/:subjectId; POST /api/v1/capabilities; GET /api/v1/capabilities; GET /api/v1/capabilities/:id; PATCH /api/v1/capabilities/:id; PATCH /api/v1/capabilities/:id/validation; …
PÁGINAS   /capabilities, /capabilities/[id]/editar, /capabilities/new, /challenges, /challenges/[id], /memberships, /mi-trabajo, /needs, /needs/[id], /projects/[id]
ORIGEN    db/migrations/0013_capacidades.sql
```

#### `match_candidate`

```text
PK        id · 16 columnas · 6 índices
TENANT    organization_id
CICLO     status: propuesto · en_shortlist · descartado
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · match_candidate_la_duena_lee_su_lista_corta(SELECT), match_candidate_lo_decide_el_operador_dueno(UPDATE), match_candidate_lo_decide_quien_gestiona_el_matching(UPDATE), match_candidate_lo_lee_el_operador_dueno(SELECT), match_candidate_lo_lee_quien_gestiona_el_matching(SELECT), match_candidate_lo_propone_el_operador_dueno(INSERT), match_candidate_lo_propone_quien_gestiona_el_matching(INSERT), match_candidate_operacion_con_inquilino(ALL) → aislada por vt_current_org()
GRANTS    vt_app_runtime: INSERT,SELECT,UPDATE
ESCRIBEN  3 rutas: POST /api/v1/challenges/:id/candidates; POST /api/v1/match-candidates/:id/actions/shortlist; POST /api/v1/match-candidates/:id/actions/discard
LEEN      3 rutas: GET /api/v1/challenges/:id/compatible-capabilities; GET /api/v1/challenges/:id/candidates; POST /api/v1/match-candidates/:id/actions/invite
PÁGINAS   /challenges/[id]
ORIGEN    db/migrations/0014_matching.sql
```

#### `collaboration_invitation`

```text
PK        id · 16 columnas · 7 índices
TENANT    organization_id
CICLO     status: aceptada · rechazada · aceptada · rechazada | status: aceptada · rechazada | status: enviada · aceptada · rechazada · expirada
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · collaboration_invitation_la_actualiza_el_operador_dueno(UPDATE), collaboration_invitation_la_envia_el_operador_dueno(INSERT), collaboration_invitation_la_envia_quien_gestiona_el_matching(INSERT), collaboration_invitation_la_lee_la_invitada(SELECT), collaboration_invitation_la_lee_quien_gestiona_el_matching(SELECT), collaboration_invitation_la_lee_su_duena(SELECT), collaboration_invitation_la_responde_la_invitada(UPDATE), collaboration_invitation_la_vence_quien_gestiona_el_matching(UPDATE), collaboration_invitation_operacion_con_inquilino(ALL) → aislada por vt_current_org()
GRANTS    vt_app_runtime: INSERT,SELECT,UPDATE
ESCRIBEN  4 rutas: POST /api/v1/challenges/:id/collaboration-invitations/actions/expire-overdue; POST /api/v1/match-candidates/:id/actions/invite; POST /api/v1/collaboration-invitations/:id/actions/respond; POST /api/v1/collaboration-invitations/actions/expire-overdue
LEEN      12 rutas: GET /api/v1/work-queue; POST /api/v1/challenges; GET /api/v1/challenges; GET /api/v1/challenges/:id; PATCH /api/v1/challenges/:id; POST /api/v1/challenges/:id/actions/submit; …
PÁGINAS   /challenges, /challenges/[id], /mi-trabajo, /needs, /needs/[id], /projects/[id]
ORIGEN    db/migrations/0014_matching.sql
```

## D06 — Convenios y reuniones

### Lienzo B — MR físico de D06

**PREGUNTA:** ¿qué tablas tiene Convenios y reuniones, cuál es su PK y hacia dónde apuntan sus FK?

**CÓMO LEERLO:** 7 tablas del clúster y las tablas externos a los que apuntan (gris). Dentro del nodo sólo PK y FK.

```mermaid
flowchart BT
  agreement["agreement<br/>tipo: dominio<br/>PK id<br/>FK created_by, organization_id"]:::dominio
  agreement_organization["agreement_organization<br/>tipo: puente<br/>PK agreement_id,organization_id"]:::puente
  agreement_project["agreement_project<br/>tipo: puente<br/>PK agreement_id,project_id"]:::puente
  meeting["meeting<br/>tipo: dominio<br/>PK id<br/>FK created_by, organization_id"]:::dominio
  meeting_agreement["meeting_agreement<br/>tipo: dominio<br/>PK id<br/>FK assignee_membership_id, created_by, meeting_id, organization_id"]:::dominio
  meeting_minutes["meeting_minutes<br/>tipo: dominio<br/>PK id<br/>FK author, meeting_id"]:::dominio
  meeting_participant["meeting_participant<br/>tipo: dominio<br/>PK id<br/>FK meeting_id, membership_id"]:::dominio
  vt_identity["vt_identity<br/>tipo: externo (D01)"]:::externo
  organization["organization<br/>tipo: externo (D01)"]:::externo
  project["project<br/>tipo: externo (D04)"]:::externo
  membership["membership<br/>tipo: externo (D01)"]:::externo
  agreement -.->|"created_by · N : 1"| vt_identity
  agreement -->|"organization_id · N : 1"| organization
  agreement_organization -->|"agreement_id · N : 1"| agreement
  agreement_organization -->|"organization_id · N : 1"| organization
  agreement_project -->|"agreement_id · N : 1"| agreement
  agreement_project -->|"project_id · N : 1"| project
  meeting -.->|"created_by · N : 1"| vt_identity
  meeting -->|"organization_id · N : 1"| organization
  meeting_agreement -.->|"assignee_membership_id · N : 1"| membership
  meeting_agreement -.->|"created_by · N : 1"| vt_identity
  meeting_agreement -->|"meeting_id · N : 1"| meeting
  meeting_agreement -->|"organization_id · N : 1"| organization
  meeting_minutes -.->|"author · N : 1"| vt_identity
  meeting_minutes -->|"meeting_id · N : 1"| meeting
  meeting_participant -->|"meeting_id · N : 1"| meeting
  meeting_participant -.->|"membership_id · N : 1"| membership
  classDef nucleo fill:#E8F1FA,stroke:#1F4E79,color:#1F4E79
  classDef dominio fill:#EAF6EE,stroke:#1E6B3A,color:#1E6B3A
  classDef puente fill:#FFF6E0,stroke:#8A5A00,color:#6B4600,stroke-dasharray:4 2
  classDef catalogo fill:#F4F0FA,stroke:#5B3A8C,color:#5B3A8C
  classDef plataforma fill:#FDECEC,stroke:#8C2F2F,color:#8C2F2F
  classDef externo fill:#F3F4F6,stroke:#4B5563,color:#374151
```

**FUENTE:** catálogo de `vt` · tablas creadas en 0017_convenios.sql, 0016_reuniones_y_acuerdos.sql.

### Lienzo C — Aristas de D06

Una fila por FK. Esta tabla es lo verificable; el dibujo es la vista.

| desde | columna | hacia | nulable | UNIQUE | ON DELETE | cardinalidad | razonamiento | tabla creada en | confianza |
|---|---|---|---|---|---|---|---|---|---|
| agreement | created_by | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0017_convenios.sql | VERIFIED_DB |
| agreement | organization_id | organization | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0017_convenios.sql | VERIFIED_DB |
| agreement_organization | agreement_id | agreement | no | no | CASCADE | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0017_convenios.sql | VERIFIED_DB |
| agreement_organization | organization_id | organization | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0017_convenios.sql | VERIFIED_DB |
| agreement_project | agreement_id | agreement | no | no | CASCADE | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0017_convenios.sql | VERIFIED_DB |
| agreement_project | project_id | project | no | no | CASCADE | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0017_convenios.sql | VERIFIED_DB |
| meeting | created_by | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0016_reuniones_y_acuerdos.sql | VERIFIED_DB |
| meeting | organization_id | organization | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0016_reuniones_y_acuerdos.sql | VERIFIED_DB |
| meeting_agreement | assignee_membership_id | membership | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0016_reuniones_y_acuerdos.sql | VERIFIED_DB |
| meeting_agreement | created_by | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0016_reuniones_y_acuerdos.sql | VERIFIED_DB |
| meeting_agreement | meeting_id | meeting | no | no | CASCADE | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0016_reuniones_y_acuerdos.sql | VERIFIED_DB |
| meeting_agreement | organization_id | organization | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0016_reuniones_y_acuerdos.sql | VERIFIED_DB |
| meeting_minutes | author | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0016_reuniones_y_acuerdos.sql | VERIFIED_DB |
| meeting_minutes | meeting_id | meeting | no | no | CASCADE | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0016_reuniones_y_acuerdos.sql | VERIFIED_DB |
| meeting_participant | meeting_id | meeting | no | no | CASCADE | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0016_reuniones_y_acuerdos.sql | VERIFIED_DB |
| meeting_participant | membership_id | membership | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0016_reuniones_y_acuerdos.sql | VERIFIED_DB |

### Lienzo D — Fichas de D06

#### `agreement`

```text
PK        id · 15 columnas · 4 índices
TENANT    organization_id
CICLO     kind: marco · especifico · carta_intencion · memorandum | status: borrador · vigente · terminado
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · agreement_tenant_isolation(ALL) → aislada por vt_current_org()
GRANTS    vt_app_runtime: INSERT,SELECT,UPDATE
ESCRIBEN  3 rutas: POST /api/v1/agreements; POST /api/v1/agreements/:id/actions/activate; POST /api/v1/agreements/:id/actions/terminate
LEEN      14 rutas: GET /api/v1/agreements; GET /api/v1/agreements/expiring; POST /api/v1/agreements/:id/organizations; GET /api/v1/agreements/:id/organizations; DELETE /api/v1/agreements/:id/organizations/:organizationId; POST /api/v1/agreements/:id/projects; …
PÁGINAS   /agreements, /mi-trabajo, /red
ORIGEN    db/migrations/0017_convenios.sql
```

#### `agreement_organization`

```text
PK        agreement_id,organization_id · 4 columnas · 1 índices
TENANT    organization_id
CICLO     sin máquina de estados en CHECK
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · agreement_organization_tenant_isolation(ALL) → aislada vía padre (agreement)
GRANTS    vt_app_runtime: DELETE,INSERT,SELECT,UPDATE
ESCRIBEN  2 rutas: POST /api/v1/agreements/:id/organizations; DELETE /api/v1/agreements/:id/organizations/:organizationId
LEEN      2 rutas: GET /api/v1/agreements/:id/organizations; GET /api/v1/network
PÁGINAS   /agreements, /red
ORIGEN    db/migrations/0017_convenios.sql
```

#### `agreement_project`

```text
PK        agreement_id,project_id · 3 columnas · 1 índices
TENANT    no aplica: sin organization_id
CICLO     sin máquina de estados en CHECK
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · agreement_project_lo_cambia_la_duena(UPDATE), agreement_project_lo_desvincula_la_duena(DELETE), agreement_project_lo_vincula_la_duena(INSERT), agreement_project_se_lee_con_su_convenio(SELECT) → aislada por vt_current_org()
GRANTS    vt_app_runtime: DELETE,INSERT,SELECT
ESCRIBEN  2 rutas: POST /api/v1/agreements/:id/projects; DELETE /api/v1/agreements/:id/projects/:projectId
LEEN      1 rutas: GET /api/v1/agreements/:id/projects
PÁGINAS   /agreements
ORIGEN    db/migrations/0017_convenios.sql
```

#### `meeting`

```text
PK        id · 12 columnas · 3 índices
TENANT    organization_id
CICLO     visibility: institucional · participantes
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · meeting_tenant_isolation(ALL) → aislada por vt_current_org()
GRANTS    vt_app_runtime: INSERT,SELECT,UPDATE
ESCRIBEN  1 rutas: POST /api/v1/meetings
LEEN      8 rutas: GET /api/v1/meetings; POST /api/v1/meetings/:id/participants; GET /api/v1/meetings/:id/participants; POST /api/v1/meetings/:id/agreements; GET /api/v1/meetings/:id/agreements; POST /api/v1/meetings/:id/minutes; …
PÁGINAS   /projects/[id]
ORIGEN    db/migrations/0016_reuniones_y_acuerdos.sql
```

#### `meeting_agreement`

```text
PK        id · 12 columnas · 4 índices
TENANT    organization_id
CICLO     status: cumplido · incumplido | status: abierto · cumplido · incumplido · cancelado
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · meeting_agreement_tenant_isolation(ALL) → aislada por vt_current_org()
GRANTS    vt_app_runtime: INSERT,SELECT,UPDATE
ESCRIBEN  2 rutas: POST /api/v1/meetings/:id/agreements; POST /api/v1/meeting-agreements/:id/actions/close
LEEN      2 rutas: GET /api/v1/work-queue; GET /api/v1/meetings/:id/agreements
PÁGINAS   /mi-trabajo, /projects/[id]
ORIGEN    db/migrations/0016_reuniones_y_acuerdos.sql
```

#### `meeting_minutes`

```text
PK        id · 6 columnas · 2 índices
TENANT    vía padre (meeting)
CICLO     sin máquina de estados en CHECK
PII       content (INFERRED por nombre)
RLS       FORCE · meeting_minutes_tenant_isolation(ALL) → aislada vía padre (meeting)
GRANTS    vt_app_runtime: INSERT,SELECT
ESCRIBEN  1 rutas: POST /api/v1/meetings/:id/minutes
LEEN      1 rutas: GET /api/v1/meetings/:id/minutes
PÁGINAS   /projects/[id]
ORIGEN    db/migrations/0016_reuniones_y_acuerdos.sql
```

#### `meeting_participant`

```text
PK        id · 7 columnas · 3 índices
TENANT    vía padre (meeting)
CICLO     sin máquina de estados en CHECK
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · meeting_participant_tenant_isolation(ALL) → aislada vía padre (meeting)
GRANTS    vt_app_runtime: INSERT,SELECT,UPDATE
ESCRIBEN  1 rutas: POST /api/v1/meetings/:id/participants
LEEN      7 rutas: GET /api/v1/meetings; GET /api/v1/meetings/:id/participants; POST /api/v1/meetings/:id/agreements; GET /api/v1/meetings/:id/agreements; POST /api/v1/meetings/:id/minutes; GET /api/v1/meetings/:id/minutes; …
PÁGINAS   /projects/[id]
ORIGEN    db/migrations/0016_reuniones_y_acuerdos.sql
```

## D07 — Financiamiento

### Lienzo B — MR físico de D07

**PREGUNTA:** ¿qué tablas tiene Financiamiento, cuál es su PK y hacia dónde apuntan sus FK?

**CÓMO LEERLO:** 8 tablas del clúster y las tablas externos a los que apuntan (gris). Dentro del nodo sólo PK y FK.

```mermaid
flowchart BT
  funding_source["funding_source<br/>tipo: dominio<br/>PK id<br/>FK verified_by"]:::dominio
  funding_instrument["funding_instrument<br/>tipo: dominio<br/>PK id<br/>FK source_id, verified_by"]:::dominio
  funding_call["funding_call<br/>tipo: dominio<br/>PK id<br/>FK instrument_id, verified_by"]:::dominio
  funding_application["funding_application<br/>tipo: dominio<br/>PK id<br/>FK call_id, created_by, organization_id, project_id"]:::dominio
  funding_application_item["funding_application_item<br/>tipo: dominio<br/>PK id<br/>FK application_id, file_id"]:::dominio
  funding_application_party["funding_application_party<br/>tipo: dominio<br/>PK application_id,organization_id,role"]:::dominio
  funding_prescreen["funding_prescreen<br/>tipo: dominio<br/>PK id<br/>FK call_id, created_by, organization_id"]:::dominio
  funding_prescreen_criterion["funding_prescreen_criterion<br/>tipo: dominio<br/>PK id<br/>FK prescreen_id"]:::dominio
  vt_identity["vt_identity<br/>tipo: externo (D01)"]:::externo
  organization["organization<br/>tipo: externo (D01)"]:::externo
  project["project<br/>tipo: externo (D04)"]:::externo
  file_asset["file_asset<br/>tipo: externo (D12)"]:::externo
  funding_application -->|"call_id · N : 1"| funding_call
  funding_application -.->|"created_by · N : 1"| vt_identity
  funding_application -->|"organization_id · N : 1"| organization
  funding_application -.->|"2 FK"| project
  funding_application_item -->|"application_id · N : 1"| funding_application
  funding_application_item -.->|"file_id · N : 1"| file_asset
  funding_application_party -->|"application_id · N : 1"| funding_application
  funding_application_party -->|"organization_id · N : 1"| organization
  funding_call -->|"instrument_id · N : 1"| funding_instrument
  funding_call -.->|"verified_by · N : 1"| vt_identity
  funding_instrument -->|"source_id · N : 1"| funding_source
  funding_instrument -.->|"verified_by · N : 1"| vt_identity
  funding_prescreen -->|"call_id · N : 1"| funding_call
  funding_prescreen -.->|"created_by · N : 1"| vt_identity
  funding_prescreen -->|"organization_id · N : 1"| organization
  funding_prescreen_criterion -->|"prescreen_id · N : 1"| funding_prescreen
  funding_source -.->|"verified_by · N : 1"| vt_identity
  classDef nucleo fill:#E8F1FA,stroke:#1F4E79,color:#1F4E79
  classDef dominio fill:#EAF6EE,stroke:#1E6B3A,color:#1E6B3A
  classDef puente fill:#FFF6E0,stroke:#8A5A00,color:#6B4600,stroke-dasharray:4 2
  classDef catalogo fill:#F4F0FA,stroke:#5B3A8C,color:#5B3A8C
  classDef plataforma fill:#FDECEC,stroke:#8C2F2F,color:#8C2F2F
  classDef externo fill:#F3F4F6,stroke:#4B5563,color:#374151
```

**FUENTE:** catálogo de `vt` · tablas creadas en 0018_financiamiento.sql.

### Lienzo C — Aristas de D07

Una fila por FK. Esta tabla es lo verificable; el dibujo es la vista.

| desde | columna | hacia | nulable | UNIQUE | ON DELETE | cardinalidad | razonamiento | tabla creada en | confianza |
|---|---|---|---|---|---|---|---|---|---|
| funding_application | call_id | funding_call | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0018_financiamiento.sql | VERIFIED_DB |
| funding_application | created_by | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0018_financiamiento.sql | VERIFIED_DB |
| funding_application | organization_id | organization | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0018_financiamiento.sql | VERIFIED_DB |
| funding_application | project_id | project | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0018_financiamiento.sql | VERIFIED_DB |
| funding_application | project_id,organization_id | project | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0018_financiamiento.sql | VERIFIED_DB |
| funding_application_item | application_id | funding_application | no | no | CASCADE | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0018_financiamiento.sql | VERIFIED_DB |
| funding_application_item | file_id | file_asset | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0018_financiamiento.sql | VERIFIED_DB |
| funding_application_party | application_id | funding_application | no | no | CASCADE | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0018_financiamiento.sql | VERIFIED_DB |
| funding_application_party | organization_id | organization | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0018_financiamiento.sql | VERIFIED_DB |
| funding_call | instrument_id | funding_instrument | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0018_financiamiento.sql | VERIFIED_DB |
| funding_call | verified_by | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0018_financiamiento.sql | VERIFIED_DB |
| funding_instrument | source_id | funding_source | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0018_financiamiento.sql | VERIFIED_DB |
| funding_instrument | verified_by | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0018_financiamiento.sql | VERIFIED_DB |
| funding_prescreen | call_id | funding_call | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0018_financiamiento.sql | VERIFIED_DB |
| funding_prescreen | created_by | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0018_financiamiento.sql | VERIFIED_DB |
| funding_prescreen | organization_id | organization | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0018_financiamiento.sql | VERIFIED_DB |
| funding_prescreen_criterion | prescreen_id | funding_prescreen | no | no | CASCADE | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0018_financiamiento.sql | VERIFIED_DB |
| funding_source | verified_by | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0018_financiamiento.sql | VERIFIED_DB |

### Lienzo D — Fichas de D07

#### `funding_source`

```text
PK        id · 7 columnas · 2 índices
TENANT    no aplica: sin organization_id
CICLO     kind: estado · regional · internacional · privado · universidad
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · funding_source_la_cambia_la_secretaria_tecnica(UPDATE), funding_source_la_crea_la_secretaria_tecnica(INSERT), funding_source_la_lee_cualquiera(SELECT), funding_source_la_opera_el_migrador(ALL) → RLS con condición distinta de vt_current_org()
GRANTS    vt_app_runtime: INSERT,SELECT,UPDATE
ESCRIBEN  2 rutas: POST /api/v1/funding/sources; PATCH /api/v1/funding/sources/:id
LEEN      6 rutas: GET /api/v1/funding/sources; GET /api/v1/funding/instruments; POST /api/v1/funding/sources/:id/instruments; POST /api/v1/funding/instruments/:id/calls; PATCH /api/v1/funding/calls/:id; GET /api/v1/funding/calls
PÁGINAS   /challenges/[id], /funding, /organizations/[id], /projects/[id]
ORIGEN    db/migrations/0018_financiamiento.sql
```

#### `funding_instrument`

```text
PK        id · 8 columnas · 3 índices
TENANT    no aplica: sin organization_id
CICLO     sin máquina de estados en CHECK
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · funding_instrument_lo_cambia_la_secretaria_tecnica(UPDATE), funding_instrument_lo_crea_la_secretaria_tecnica(INSERT), funding_instrument_lo_lee_cualquiera(SELECT), funding_instrument_lo_opera_el_migrador(ALL) → RLS con condición distinta de vt_current_org()
GRANTS    vt_app_runtime: INSERT,SELECT,UPDATE
ESCRIBEN  2 rutas: POST /api/v1/funding/sources/:id/instruments; PATCH /api/v1/funding/instruments/:id
LEEN      6 rutas: GET /api/v1/funding/sources; GET /api/v1/funding/instruments; POST /api/v1/funding/instruments/:id/calls; PATCH /api/v1/funding/calls/:id; GET /api/v1/funding/calls; GET /api/v1/funding/applications
PÁGINAS   /challenges/[id], /funding, /organizations/[id], /projects/[id]
ORIGEN    db/migrations/0018_financiamiento.sql
```

#### `funding_call`

```text
PK        id · 11 columnas · 5 índices
TENANT    no aplica: sin organization_id
CICLO     sin máquina de estados en CHECK
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · funding_call_la_cambia_la_secretaria_tecnica(UPDATE), funding_call_la_crea_la_secretaria_tecnica(INSERT), funding_call_la_lee_cualquiera(SELECT), funding_call_la_opera_el_migrador(ALL) → RLS con condición distinta de vt_current_org()
GRANTS    vt_app_runtime: INSERT,SELECT,UPDATE
ESCRIBEN  2 rutas: POST /api/v1/funding/instruments/:id/calls; PATCH /api/v1/funding/calls/:id
LEEN      5 rutas: GET /api/v1/funding/calls; POST /api/v1/funding/calls/:id/prescreens; GET /api/v1/funding/prescreens; POST /api/v1/funding/calls/:id/applications; GET /api/v1/funding/applications
PÁGINAS   /challenges/[id], /funding, /organizations/[id], /projects/[id]
ORIGEN    db/migrations/0018_financiamiento.sql
```

#### `funding_application`

```text
PK        id · 14 columnas · 2 índices
TENANT    organization_id
CICLO     status: presentada · cerrada | status: preparacion · presentada · cerrada
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · funding_application_tenant_isolation(ALL) → aislada por vt_current_org()
GRANTS    vt_app_runtime: INSERT,SELECT,UPDATE
ESCRIBEN  3 rutas: POST /api/v1/funding/calls/:id/applications; POST /api/v1/funding/applications/:id/actions/submit; POST /api/v1/funding/applications/:id/actions/record-result
LEEN      9 rutas: GET /api/v1/funding/applications; POST /api/v1/funding/applications/:id/items; GET /api/v1/funding/applications/:id/items; PATCH /api/v1/funding/applications/:id/items/:itemId; POST /api/v1/funding/applications/:id/items/:itemId/document; GET /api/v1/funding/applications/:id/items/:itemId/document; …
PÁGINAS   /challenges/[id], /funding, /organizations/[id], /projects/[id]
ORIGEN    db/migrations/0018_financiamiento.sql
```

#### `funding_application_item`

```text
PK        id · 8 columnas · 2 índices
TENANT    vía padre (funding_application)
CICLO     sin máquina de estados en CHECK
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · funding_application_item_tenant_isolation(ALL) → aislada vía padre (funding_application)
GRANTS    vt_app_runtime: INSERT,SELECT,UPDATE
ESCRIBEN  3 rutas: POST /api/v1/funding/applications/:id/items; PATCH /api/v1/funding/applications/:id/items/:itemId; POST /api/v1/funding/applications/:id/items/:itemId/document
LEEN      2 rutas: GET /api/v1/funding/applications/:id/items; GET /api/v1/funding/applications/:id/items/:itemId/document
PÁGINAS   /challenges/[id], /funding, /organizations/[id], /projects/[id]
ORIGEN    db/migrations/0018_financiamiento.sql
```

#### `funding_application_party`

```text
PK        application_id,organization_id,role · 4 columnas · 1 índices
TENANT    organization_id
CICLO     sin máquina de estados en CHECK
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · funding_application_party_la_agrega_la_duena(INSERT), funding_application_party_la_cambia_la_duena(UPDATE), funding_application_party_la_quita_la_duena(DELETE), funding_application_party_se_lee_con_su_postulacion(SELECT) → aislada por vt_current_org()
GRANTS    vt_app_runtime: DELETE,INSERT,SELECT
ESCRIBEN  2 rutas: POST /api/v1/funding/applications/:id/parties; DELETE /api/v1/funding/applications/:id/parties/:organizationId/:role
LEEN      1 rutas: GET /api/v1/funding/applications/:id/parties
PÁGINAS   /challenges/[id], /funding, /organizations/[id], /projects/[id]
ORIGEN    db/migrations/0018_financiamiento.sql
```

#### `funding_prescreen`

```text
PK        id · 10 columnas · 3 índices
TENANT    organization_id
CICLO     sin máquina de estados en CHECK
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · funding_prescreen_tenant_isolation(ALL) → aislada por vt_current_org()
GRANTS    vt_app_runtime: INSERT,SELECT
ESCRIBEN  1 rutas: POST /api/v1/funding/calls/:id/prescreens
LEEN      2 rutas: GET /api/v1/funding/prescreens; GET /api/v1/funding/prescreens/:id/criteria
PÁGINAS   /challenges/[id], /funding, /organizations/[id], /projects/[id]
ORIGEN    db/migrations/0018_financiamiento.sql
```

#### `funding_prescreen_criterion`

```text
PK        id · 5 columnas · 2 índices
TENANT    vía padre (funding_prescreen)
CICLO     status: cumplido · faltante · dudoso
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · funding_prescreen_criterion_tenant_isolation(ALL) → aislada vía padre (funding_prescreen)
GRANTS    vt_app_runtime: INSERT,SELECT
ESCRIBEN  1 rutas: POST /api/v1/funding/calls/:id/prescreens
LEEN      1 rutas: GET /api/v1/funding/prescreens/:id/criteria
PÁGINAS   /challenges/[id], /funding, /organizations/[id], /projects/[id]
ORIGEN    db/migrations/0018_financiamiento.sql
```

## D08 — Formación y prácticas

### Lienzo B — MR físico de D08

**PREGUNTA:** ¿qué tablas tiene Formación y prácticas, cuál es su PK y hacia dónde apuntan sus FK?

**CÓMO LEERLO:** 11 tablas del clúster y los clústeres externos a los que apuntan (gris). Dentro del nodo sólo PK y FK.

```mermaid
flowchart BT
  training_offer["training_offer<br/>tipo: dominio<br/>PK id<br/>FK created_by, organization_id"]:::dominio
  training_gap["training_gap<br/>tipo: dominio<br/>PK id<br/>FK created_by, organization_id, scope_organization_id"]:::dominio
  training_gap_cluster["training_gap_cluster<br/>tipo: dominio<br/>PK id<br/>FK created_by, organization_id"]:::dominio
  training_gap_cluster_member["training_gap_cluster_member<br/>tipo: puente<br/>PK cluster_id,gap_id<br/>FK gap_clusterable"]:::puente
  training_offer_gap["training_offer_gap<br/>tipo: puente<br/>PK offer_id,gap_id"]:::puente
  training_enrollment["training_enrollment<br/>tipo: dominio<br/>PK id<br/>FK created_by, offer_id, organization_id, person_id"]:::dominio
  internship_opportunity["internship_opportunity<br/>tipo: dominio<br/>PK id<br/>FK created_by, organization_id"]:::dominio
  internship_requirement["internship_requirement<br/>tipo: dominio<br/>PK id<br/>FK opportunity_id"]:::dominio
  internship_application["internship_application<br/>tipo: dominio<br/>PK id<br/>FK applicant_organization_id, applicant_person_id, opportunity_id, registered_by, selected_by"]:::dominio
  internship_assignment["internship_assignment<br/>tipo: dominio<br/>PK id<br/>FK application_id, application_assignable, tutor_membership_id"]:::dominio
  internship_checkpoint["internship_checkpoint<br/>tipo: dominio<br/>PK id<br/>FK assignment_id, author"]:::dominio
  ext_D01["D01 Identidad y tenencia<br/>tipo: externo (otro clúster)"]:::externo
  internship_application -->|"4 FK"| ext_D01
  internship_application -->|"opportunity_id · N : 1"| internship_opportunity
  internship_assignment -->|"application_id,application_assignable · N : 1"| internship_application
  internship_assignment -.->|"tutor_membership_id · N : 1"| ext_D01
  internship_checkpoint -->|"assignment_id · N : 1"| internship_assignment
  internship_checkpoint -.->|"author · N : 1"| ext_D01
  internship_opportunity -->|"2 FK"| ext_D01
  internship_requirement -->|"opportunity_id · N : 1"| internship_opportunity
  training_enrollment -->|"3 FK"| ext_D01
  training_enrollment -->|"offer_id · N : 1"| training_offer
  training_gap -->|"3 FK"| ext_D01
  training_gap_cluster -->|"2 FK"| ext_D01
  training_gap_cluster_member -->|"gap_id,gap_clusterable · N : 1"| training_gap
  training_gap_cluster_member -->|"cluster_id · N : 1"| training_gap_cluster
  training_offer -->|"2 FK"| ext_D01
  training_offer_gap -->|"gap_id · N : 1"| training_gap
  training_offer_gap -->|"offer_id · N : 1"| training_offer
  classDef nucleo fill:#E8F1FA,stroke:#1F4E79,color:#1F4E79
  classDef dominio fill:#EAF6EE,stroke:#1E6B3A,color:#1E6B3A
  classDef puente fill:#FFF6E0,stroke:#8A5A00,color:#6B4600,stroke-dasharray:4 2
  classDef catalogo fill:#F4F0FA,stroke:#5B3A8C,color:#5B3A8C
  classDef plataforma fill:#FDECEC,stroke:#8C2F2F,color:#8C2F2F
  classDef externo fill:#F3F4F6,stroke:#4B5563,color:#374151
```

**FUENTE:** catálogo de `vt` · tablas creadas en 0021_formacion_continua.sql, 0019_practicas_y_tesis.sql.

### Lienzo C — Aristas de D08

Una fila por FK. Esta tabla es lo verificable; el dibujo es la vista.

| desde | columna | hacia | nulable | UNIQUE | ON DELETE | cardinalidad | razonamiento | tabla creada en | confianza |
|---|---|---|---|---|---|---|---|---|---|
| internship_application | applicant_organization_id | organization | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0019_practicas_y_tesis.sql | VERIFIED_DB |
| internship_application | applicant_person_id | person | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0019_practicas_y_tesis.sql | VERIFIED_DB |
| internship_application | opportunity_id | internship_opportunity | no | no | CASCADE | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0019_practicas_y_tesis.sql | VERIFIED_DB |
| internship_application | registered_by | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0019_practicas_y_tesis.sql | VERIFIED_DB |
| internship_application | selected_by | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0019_practicas_y_tesis.sql | VERIFIED_DB |
| internship_assignment | application_id,application_assignable | internship_application | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0019_practicas_y_tesis.sql | VERIFIED_DB |
| internship_assignment | tutor_membership_id | membership | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0019_practicas_y_tesis.sql | VERIFIED_DB |
| internship_checkpoint | assignment_id | internship_assignment | no | no | CASCADE | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0019_practicas_y_tesis.sql | VERIFIED_DB |
| internship_checkpoint | author | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0019_practicas_y_tesis.sql | VERIFIED_DB |
| internship_opportunity | created_by | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0019_practicas_y_tesis.sql | VERIFIED_DB |
| internship_opportunity | organization_id | organization | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0019_practicas_y_tesis.sql | VERIFIED_DB |
| internship_requirement | opportunity_id | internship_opportunity | no | no | CASCADE | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0019_practicas_y_tesis.sql | VERIFIED_DB |
| training_enrollment | created_by | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0021_formacion_continua.sql | VERIFIED_DB |
| training_enrollment | offer_id | training_offer | no | no | CASCADE | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0021_formacion_continua.sql | VERIFIED_DB |
| training_enrollment | organization_id | organization | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0021_formacion_continua.sql | VERIFIED_DB |
| training_enrollment | person_id | person | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0021_formacion_continua.sql | VERIFIED_DB |
| training_gap | created_by | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0021_formacion_continua.sql | VERIFIED_DB |
| training_gap | organization_id | organization | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0021_formacion_continua.sql | VERIFIED_DB |
| training_gap | scope_organization_id | organization | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0021_formacion_continua.sql | VERIFIED_DB |
| training_gap_cluster | created_by | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0021_formacion_continua.sql | VERIFIED_DB |
| training_gap_cluster | organization_id | organization | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0021_formacion_continua.sql | VERIFIED_DB |
| training_gap_cluster_member | gap_id,gap_clusterable | training_gap | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0021_formacion_continua.sql | VERIFIED_DB |
| training_gap_cluster_member | cluster_id | training_gap_cluster | no | no | CASCADE | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0021_formacion_continua.sql | VERIFIED_DB |
| training_offer | created_by | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0021_formacion_continua.sql | VERIFIED_DB |
| training_offer | organization_id | organization | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0021_formacion_continua.sql | VERIFIED_DB |
| training_offer_gap | gap_id | training_gap | no | no | CASCADE | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0021_formacion_continua.sql | VERIFIED_DB |
| training_offer_gap | offer_id | training_offer | no | no | CASCADE | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0021_formacion_continua.sql | VERIFIED_DB |

### Lienzo D — Fichas de D08

#### `training_offer`

```text
PK        id · 15 columnas · 4 índices
TENANT    organization_id
CICLO     status: borrador · vigente · cerrada | visibility: institucional · ecosistema
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · training_offer_propia(ALL), training_offer_vigente_lectura(SELECT) → aislada por vt_current_org()
GRANTS    vt_app_runtime: INSERT,SELECT,UPDATE
ESCRIBEN  2 rutas: POST /api/v1/training/offers; POST /api/v1/training/offers/:id/actions/publish
LEEN      5 rutas: GET /api/v1/search; GET /api/v1/training/offers; POST /api/v1/training/offers/:id/gaps; POST /api/v1/training/offers/:id/enrollments; GET /api/v1/training/offers/:id/enrollments
PÁGINAS   /training
ORIGEN    db/migrations/0021_formacion_continua.sql
```

#### `training_gap`

```text
PK        id · 15 columnas · 4 índices
TENANT    organization_id
CICLO     status: abierta · en_curso · cubierta · cerrada | visibility: institucional · ecosistema
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · training_gap_compartida_lectura(SELECT), training_gap_propia(ALL) → aislada por vt_current_org()
GRANTS    vt_app_runtime: INSERT,SELECT,UPDATE
ESCRIBEN  3 rutas: POST /api/v1/training/gaps; POST /api/v1/training/gaps/:id/actions/share; POST /api/v1/training/gaps/:id/actions/withdraw
LEEN      4 rutas: GET /api/v1/training/gaps; POST /api/v1/training/clusters/:id/members; GET /api/v1/training/clusters/:id/members; POST /api/v1/training/offers/:id/gaps
PÁGINAS   /training
ORIGEN    db/migrations/0021_formacion_continua.sql
```

#### `training_gap_cluster`

```text
PK        id · 6 columnas · 1 índices
TENANT    organization_id
CICLO     sin máquina de estados en CHECK
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · training_gap_cluster_propio(ALL) → aislada por vt_current_org()
GRANTS    vt_app_runtime: INSERT,SELECT,UPDATE
ESCRIBEN  1 rutas: POST /api/v1/training/clusters
LEEN      4 rutas: GET /api/v1/training/clusters; POST /api/v1/training/clusters/:id/members; GET /api/v1/training/clusters/:id/members; DELETE /api/v1/training/clusters/:id/members/:gapId
PÁGINAS   /training
ORIGEN    db/migrations/0021_formacion_continua.sql
```

#### `training_gap_cluster_member`

```text
PK        cluster_id,gap_id · 4 columnas · 1 índices
TENANT    no aplica: sin organization_id
CICLO     sin máquina de estados en CHECK
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · training_gap_cluster_member_del_grupo(ALL), training_gap_cluster_member_su_brecha_la_retira(DELETE), training_gap_cluster_member_su_brecha_la_ve(SELECT) → aislada por vt_current_org()
GRANTS    vt_app_runtime: DELETE,INSERT,SELECT
ESCRIBEN  3 rutas: POST /api/v1/training/gaps/:id/actions/withdraw; POST /api/v1/training/clusters/:id/members; DELETE /api/v1/training/clusters/:id/members/:gapId
LEEN      2 rutas: GET /api/v1/training/clusters; GET /api/v1/training/clusters/:id/members
PÁGINAS   /training
ORIGEN    db/migrations/0021_formacion_continua.sql
```

#### `training_offer_gap`

```text
PK        offer_id,gap_id · 3 columnas · 1 índices
TENANT    no aplica: sin organization_id
CICLO     sin máquina de estados en CHECK
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · training_offer_gap_de_su_oferta(ALL) → aislada por vt_current_org()
GRANTS    vt_app_runtime: DELETE,INSERT,SELECT
ESCRIBEN  1 rutas: POST /api/v1/training/offers/:id/gaps
LEEN      0 rutas
PÁGINAS   /training
ORIGEN    db/migrations/0021_formacion_continua.sql
```

#### `training_enrollment`

```text
PK        id · 12 columnas · 2 índices
TENANT    organization_id
CICLO     status: inscrita · cursando · abandonada · finalizada
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · training_enrollment_propia(ALL) → aislada por vt_current_org()
GRANTS    vt_app_runtime: INSERT,SELECT,UPDATE
ESCRIBEN  2 rutas: POST /api/v1/training/offers/:id/enrollments; POST /api/v1/training/enrollments/:id/actions/complete
LEEN      2 rutas: GET /api/v1/mis-datos-personales; GET /api/v1/training/offers/:id/enrollments
PÁGINAS   /training
ORIGEN    db/migrations/0021_formacion_continua.sql
```

#### `internship_opportunity`

```text
PK        id · 16 columnas · 4 índices
TENANT    organization_id
CICLO     kind: practica · tesis · memoria · pasantia | status: borrador · publicada · cerrada
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · internship_opportunity_propia(ALL), internship_opportunity_publicada_lectura(SELECT) → aislada por vt_current_org()
GRANTS    vt_app_runtime: INSERT,SELECT,UPDATE
ESCRIBEN  2 rutas: POST /api/v1/internships/opportunities; POST /api/v1/internships/opportunities/:id/actions/publish
LEEN      8 rutas: GET /api/v1/search; GET /api/v1/internships/opportunities; POST /api/v1/internships/opportunities/:id/applications; GET /api/v1/internships/opportunities/:id/applications; POST /api/v1/internships/applications/:id/actions/select; POST /api/v1/internships/applications/:id/actions/discard; …
PÁGINAS   /internships
ORIGEN    db/migrations/0019_practicas_y_tesis.sql
```

#### `internship_requirement`

```text
PK        id · 4 columnas · 1 índices
TENANT    no aplica: sin organization_id
CICLO     sin máquina de estados en CHECK
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · internship_requirement_tenant_isolation(ALL) → aislada por vt_current_org()
GRANTS    vt_app_runtime: DELETE,INSERT,SELECT
ESCRIBEN  0 rutas
LEEN      0 rutas
PÁGINAS   ninguna alcanzable
ORIGEN    db/migrations/0019_practicas_y_tesis.sql
```

#### `internship_application`

```text
PK        id · 13 columnas · 4 índices
TENANT    no aplica: sin organization_id
CICLO     status: postulada · seleccionada · descartada · retirada
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · internship_application_partes(ALL) → aislada por vt_current_org()
GRANTS    vt_app_runtime: INSERT,SELECT,UPDATE
ESCRIBEN  3 rutas: POST /api/v1/internships/opportunities/:id/applications; POST /api/v1/internships/applications/:id/actions/select; POST /api/v1/internships/applications/:id/actions/discard
LEEN      4 rutas: GET /api/v1/mis-datos-personales; GET /api/v1/internships/opportunities/:id/applications; POST /api/v1/internships/applications/:id/assignment; GET /api/v1/internships/assignments
PÁGINAS   /internships
ORIGEN    db/migrations/0019_practicas_y_tesis.sql
```

#### `internship_assignment`

```text
PK        id · 10 columnas · 2 índices
TENANT    vía padre (internship_application)
CICLO     status: completada · interrumpida | status: en_curso · completada · interrumpida
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · internship_assignment_partes(ALL) → aislada vía padre (internship_application)
GRANTS    vt_app_runtime: INSERT,SELECT,UPDATE
ESCRIBEN  2 rutas: POST /api/v1/internships/applications/:id/assignment; POST /api/v1/internships/assignments/:id/actions/close
LEEN      4 rutas: POST /api/v1/internships/applications/:id/actions/discard; GET /api/v1/internships/assignments; POST /api/v1/internships/assignments/:id/checkpoints; GET /api/v1/internships/assignments/:id/checkpoints
PÁGINAS   /internships
ORIGEN    db/migrations/0019_practicas_y_tesis.sql
```

#### `internship_checkpoint`

```text
PK        id · 8 columnas · 2 índices
TENANT    vía padre (internship_assignment)
CICLO     kind: seguimiento · evaluacion_intermedia · evaluacion_final
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · internship_checkpoint_partes(ALL) → aislada vía padre (internship_assignment)
GRANTS    vt_app_runtime: INSERT,SELECT
ESCRIBEN  1 rutas: POST /api/v1/internships/assignments/:id/checkpoints
LEEN      1 rutas: GET /api/v1/internships/assignments/:id/checkpoints
PÁGINAS   ninguna alcanzable
ORIGEN    db/migrations/0019_practicas_y_tesis.sql
```

## D09 — Conocimiento e indicadores

### Lienzo B — MR físico de D09

**PREGUNTA:** ¿qué tablas tiene Conocimiento e indicadores, cuál es su PK y hacia dónde apuntan sus FK?

**CÓMO LEERLO:** 4 tablas del clúster y las tablas externos a los que apuntan (gris). Dentro del nodo sólo PK y FK.

```mermaid
flowchart BT
  knowledge_asset["knowledge_asset<br/>tipo: dominio<br/>PK id<br/>FK created_by, organization_id, published_by"]:::dominio
  knowledge_lesson["knowledge_lesson<br/>tipo: dominio<br/>PK id<br/>FK asset_id, recorded_by"]:::dominio
  indicator_definition["indicator_definition<br/>tipo: dominio<br/>PK id<br/>FK signed_by"]:::dominio
  indicator_measurement["indicator_measurement<br/>tipo: dominio<br/>PK id<br/>FK created_by, definition_id, scope_level, organization_id"]:::dominio
  vt_identity["vt_identity<br/>tipo: externo (D01)"]:::externo
  organization["organization<br/>tipo: externo (D01)"]:::externo
  indicator_definition -.->|"signed_by · N : 1"| vt_identity
  indicator_measurement -.->|"created_by · N : 1"| vt_identity
  indicator_measurement -->|"definition_id,scope_level · N : 1"| indicator_definition
  indicator_measurement -.->|"organization_id · N : 1"| organization
  knowledge_asset -.->|"2 FK"| vt_identity
  knowledge_asset -->|"organization_id · N : 1"| organization
  knowledge_lesson -->|"asset_id · N : 1"| knowledge_asset
  knowledge_lesson -.->|"recorded_by · N : 1"| vt_identity
  classDef nucleo fill:#E8F1FA,stroke:#1F4E79,color:#1F4E79
  classDef dominio fill:#EAF6EE,stroke:#1E6B3A,color:#1E6B3A
  classDef puente fill:#FFF6E0,stroke:#8A5A00,color:#6B4600,stroke-dasharray:4 2
  classDef catalogo fill:#F4F0FA,stroke:#5B3A8C,color:#5B3A8C
  classDef plataforma fill:#FDECEC,stroke:#8C2F2F,color:#8C2F2F
  classDef externo fill:#F3F4F6,stroke:#4B5563,color:#374151
```

**FUENTE:** catálogo de `vt` · tablas creadas en 0020_repositorio_de_conocimiento.sql, 0015_indicadores.sql.

### Lienzo C — Aristas de D09

Una fila por FK. Esta tabla es lo verificable; el dibujo es la vista.

| desde | columna | hacia | nulable | UNIQUE | ON DELETE | cardinalidad | razonamiento | tabla creada en | confianza |
|---|---|---|---|---|---|---|---|---|---|
| indicator_definition | signed_by | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0015_indicadores.sql | VERIFIED_DB |
| indicator_measurement | created_by | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0015_indicadores.sql | VERIFIED_DB |
| indicator_measurement | definition_id,scope_level | indicator_definition | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0015_indicadores.sql | VERIFIED_DB |
| indicator_measurement | organization_id | organization | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0015_indicadores.sql | VERIFIED_DB |
| knowledge_asset | created_by | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0020_repositorio_de_conocimiento.sql | VERIFIED_DB |
| knowledge_asset | organization_id | organization | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0020_repositorio_de_conocimiento.sql | VERIFIED_DB |
| knowledge_asset | published_by | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0020_repositorio_de_conocimiento.sql | VERIFIED_DB |
| knowledge_lesson | asset_id | knowledge_asset | no | no | CASCADE | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0020_repositorio_de_conocimiento.sql | VERIFIED_DB |
| knowledge_lesson | recorded_by | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0020_repositorio_de_conocimiento.sql | VERIFIED_DB |

### Lienzo D — Fichas de D09

#### `knowledge_asset`

```text
PK        id · 20 columnas · 6 índices
TENANT    organization_id
CICLO     kind: informe · metodologia · dato · leccion · publicacion · otro | status: borrador · publicado · retirado | visibility: institucional · ecosistema
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · knowledge_asset_propia(ALL), knowledge_asset_publicada_lectura(SELECT) → aislada por vt_current_org()
GRANTS    vt_app_runtime: INSERT,SELECT
ESCRIBEN  4 rutas: POST /api/v1/knowledge/assets; PATCH /api/v1/knowledge/assets/:id; POST /api/v1/knowledge/assets/:id/actions/publish; POST /api/v1/knowledge/assets/:id/actions/retire
LEEN      5 rutas: GET /api/v1/search; GET /api/v1/knowledge/assets; GET /api/v1/knowledge/assets/:id; POST /api/v1/knowledge/assets/:id/lessons; GET /api/v1/knowledge/assets/:id/lessons
PÁGINAS   /knowledge
ORIGEN    db/migrations/0020_repositorio_de_conocimiento.sql
```

#### `knowledge_lesson`

```text
PK        id · 6 columnas · 2 índices
TENANT    no aplica: sin organization_id
CICLO     sin máquina de estados en CHECK
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · knowledge_lesson_de_su_activo(ALL) → aislada por vt_current_org()
GRANTS    vt_app_runtime: INSERT,SELECT
ESCRIBEN  1 rutas: POST /api/v1/knowledge/assets/:id/lessons
LEEN      1 rutas: GET /api/v1/knowledge/assets/:id/lessons
PÁGINAS   /knowledge
ORIGEN    db/migrations/0020_repositorio_de_conocimiento.sql
```

#### `indicator_definition`

```text
PK        id · 17 columnas · 3 índices
TENANT    no aplica: sin organization_id
CICLO     status: propuesta · firmada · retirada
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · indicator_definition_la_lee_cualquiera(SELECT), indicator_definition_la_opera_el_migrador(ALL), indicator_definition_se_cambia_en_plataforma(UPDATE), indicator_definition_se_crea_en_plataforma(INSERT) → RLS con condición distinta de vt_current_org()
GRANTS    vt_app_runtime: INSERT,SELECT,UPDATE
ESCRIBEN  1 rutas: POST /api/v1/indicators/definitions/:code/actions/sign
LEEN      5 rutas: GET /api/v1/indicators/definitions; POST /api/v1/indicators/measurements; GET /api/v1/indicators/definitions/:code/series; GET /api/v1/indicators/definitions/:code/aggregate; GET /api/v1/indicators/definitions/:code/comparison
PÁGINAS   /indicators
ORIGEN    db/migrations/0015_indicadores.sql
```

#### `indicator_measurement`

```text
PK        id · 13 columnas · 5 índices
TENANT    organization_id
CICLO     sin máquina de estados en CHECK
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · indicator_measurement_plataforma_escritura(INSERT), indicator_measurement_plataforma_lectura(SELECT), indicator_measurement_propia(ALL) → aislada por vt_current_org()
GRANTS    vt_app_runtime: INSERT,SELECT,UPDATE
ESCRIBEN  1 rutas: POST /api/v1/indicators/measurements
LEEN      3 rutas: GET /api/v1/indicators/definitions/:code/series; GET /api/v1/indicators/definitions/:code/aggregate; GET /api/v1/indicators/definitions/:code/comparison
PÁGINAS   /indicators
ORIGEN    db/migrations/0015_indicadores.sql
```

## D10 — Territorio

### Lienzo B — MR físico de D10

**PREGUNTA:** ¿qué tablas tiene Territorio, cuál es su PK y hacia dónde apuntan sus FK?

**CÓMO LEERLO:** 3 tablas del clúster y las tablas externos a los que apuntan (gris). Dentro del nodo sólo PK y FK.

```mermaid
flowchart BT
  region["region<br/>tipo: catalogo<br/>PK codigo"]:::catalogo
  comuna["comuna<br/>tipo: catalogo<br/>PK cut<br/>FK region_codigo"]:::catalogo
  organization_cobertura["organization_cobertura<br/>tipo: catalogo<br/>PK —<br/>FK comuna_cut, organization_id, region_codigo"]:::catalogo
  organization["organization<br/>tipo: externo (D01)"]:::externo
  comuna -->|"region_codigo · N : 1"| region
  organization_cobertura -.->|"comuna_cut · N : 1"| comuna
  organization_cobertura -->|"organization_id · N : 1"| organization
  organization_cobertura -->|"region_codigo · N : 1"| region
  classDef nucleo fill:#E8F1FA,stroke:#1F4E79,color:#1F4E79
  classDef dominio fill:#EAF6EE,stroke:#1E6B3A,color:#1E6B3A
  classDef puente fill:#FFF6E0,stroke:#8A5A00,color:#6B4600,stroke-dasharray:4 2
  classDef catalogo fill:#F4F0FA,stroke:#5B3A8C,color:#5B3A8C
  classDef plataforma fill:#FDECEC,stroke:#8C2F2F,color:#8C2F2F
  classDef externo fill:#F3F4F6,stroke:#4B5563,color:#374151
```

**FUENTE:** catálogo de `vt` · tablas creadas en 0057_territorio_de_chile.sql, 0062_cobertura_territorial.sql.

### Lienzo C — Aristas de D10

Una fila por FK. Esta tabla es lo verificable; el dibujo es la vista.

| desde | columna | hacia | nulable | UNIQUE | ON DELETE | cardinalidad | razonamiento | tabla creada en | confianza |
|---|---|---|---|---|---|---|---|---|---|
| comuna | region_codigo | region | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0057_territorio_de_chile.sql | VERIFIED_DB |
| organization_cobertura | comuna_cut | comuna | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0062_cobertura_territorial.sql | VERIFIED_DB |
| organization_cobertura | organization_id | organization | no | no | CASCADE | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0062_cobertura_territorial.sql | VERIFIED_DB |
| organization_cobertura | region_codigo | region | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0062_cobertura_territorial.sql | VERIFIED_DB |

### Lienzo D — Fichas de D10

#### `region`

```text
PK        codigo · 4 columnas · 4 índices
TENANT    no aplica: sin organization_id
CICLO     sin máquina de estados en CHECK
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       sin RLS → sin discriminador ni RLS
GRANTS    vt_app_runtime: SELECT
ESCRIBEN  0 rutas
LEEN      16 rutas: GET /api/v1/exports/needs.csv; GET /api/v1/needs; POST /api/v1/needs; GET /api/v1/needs/:id; PATCH /api/v1/needs/:id; POST /api/v1/needs/:id/actions/structure-with-ai; …
PÁGINAS   /admin/organizations, /admin/organizations/[id], /challenges/[id], /mi-trabajo, /needs, /needs/[id], /needs/new, /organizations/[id], /red
ORIGEN    db/migrations/0057_territorio_de_chile.sql
```

#### `comuna`

```text
PK        cut · 3 columnas · 2 índices
TENANT    no aplica: sin organization_id
CICLO     sin máquina de estados en CHECK
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       sin RLS → sin discriminador ni RLS
GRANTS    vt_app_runtime: SELECT
ESCRIBEN  0 rutas
LEEN      19 rutas: GET /api/v1/exports/needs.csv; GET /api/v1/indicators/snapshot; GET /api/v1/needs; POST /api/v1/needs; GET /api/v1/needs/:id; PATCH /api/v1/needs/:id; …
PÁGINAS   /admin/organizations, /admin/organizations/[id], /challenges/[id], /indicators, /mi-trabajo, /needs, /needs/[id], /needs/new, /organizations/[id], /red
ORIGEN    db/migrations/0057_territorio_de_chile.sql
```

#### `organization_cobertura`

```text
PK        — · 4 columnas · 3 índices
TENANT    organization_id
CICLO     sin máquina de estados en CHECK
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · cobertura_la_lee_cualquiera(SELECT), cobertura_solo_la_propia_se_escribe(INSERT), cobertura_solo_la_propia_se_retira(DELETE) → aislada por vt_current_org()
GRANTS    vt_app_runtime: DELETE,INSERT,SELECT
ESCRIBEN  1 rutas: PUT /api/v1/organizations/mine/cobertura
LEEN      3 rutas: GET /api/v1/challenges/:id/compatible-capabilities; GET /api/v1/network; GET /api/v1/organizations/mine/cobertura
PÁGINAS   /challenges/[id], /red
ORIGEN    db/migrations/0062_cobertura_territorial.sql
```

## D11 — IA y origen del dato

### Lienzo B — MR físico de D11

**PREGUNTA:** ¿qué tablas tiene IA y origen del dato, cuál es su PK y hacia dónde apuntan sus FK?

**CÓMO LEERLO:** 4 tablas del clúster y las tablas externos a los que apuntan (gris). Dentro del nodo sólo PK y FK.

```mermaid
flowchart BT
  ai_agent["ai_agent<br/>tipo: dominio<br/>PK code"]:::dominio
  ai_interaction["ai_interaction<br/>tipo: dominio<br/>PK id<br/>FK agent_code, organization_id, requested_by"]:::dominio
  ai_suggestion["ai_suggestion<br/>tipo: dominio<br/>PK id<br/>FK need_id, organization_id"]:::dominio
  field_origin["field_origin<br/>tipo: dominio<br/>PK organization_id,subject_type,subject_id,field<br/>FK decided_by"]:::dominio
  organization["organization<br/>tipo: externo (D01)"]:::externo
  vt_identity["vt_identity<br/>tipo: externo (D01)"]:::externo
  need["need<br/>tipo: externo (D03)"]:::externo
  ai_interaction -.->|"agent_code · N : 1"| ai_agent
  ai_interaction -->|"organization_id · N : 1"| organization
  ai_interaction -.->|"requested_by · N : 1"| vt_identity
  ai_suggestion -->|"need_id,organization_id · N : 1"| need
  field_origin -.->|"decided_by · N : 1"| vt_identity
  field_origin -->|"organization_id · N : 1"| organization
  classDef nucleo fill:#E8F1FA,stroke:#1F4E79,color:#1F4E79
  classDef dominio fill:#EAF6EE,stroke:#1E6B3A,color:#1E6B3A
  classDef puente fill:#FFF6E0,stroke:#8A5A00,color:#6B4600,stroke-dasharray:4 2
  classDef catalogo fill:#F4F0FA,stroke:#5B3A8C,color:#5B3A8C
  classDef plataforma fill:#FDECEC,stroke:#8C2F2F,color:#8C2F2F
  classDef externo fill:#F3F4F6,stroke:#4B5563,color:#374151
```

**FUENTE:** catálogo de `vt` · tablas creadas en 0024_catalogo_de_agentes.sql, 0022_registro_de_ia.sql, 0055_sugerencias_de_ia.sql, 0044_origen_del_dato.sql.

### Lienzo C — Aristas de D11

Una fila por FK. Esta tabla es lo verificable; el dibujo es la vista.

| desde | columna | hacia | nulable | UNIQUE | ON DELETE | cardinalidad | razonamiento | tabla creada en | confianza |
|---|---|---|---|---|---|---|---|---|---|
| ai_interaction | agent_code | ai_agent | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0022_registro_de_ia.sql | VERIFIED_DB |
| ai_interaction | organization_id | organization | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0022_registro_de_ia.sql | VERIFIED_DB |
| ai_interaction | requested_by | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0022_registro_de_ia.sql | VERIFIED_DB |
| ai_suggestion | need_id,organization_id | need | no | no | CASCADE | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0055_sugerencias_de_ia.sql | VERIFIED_DB |
| field_origin | decided_by | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0044_origen_del_dato.sql | VERIFIED_DB |
| field_origin | organization_id | organization | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0044_origen_del_dato.sql | VERIFIED_DB |

### Lienzo D — Fichas de D11

#### `ai_agent`

```text
PK        code · 9 columnas · 1 índices
TENANT    no aplica: sin organization_id
CICLO     sin máquina de estados en CHECK
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       sin RLS → sin discriminador ni RLS
GRANTS    vt_app_runtime: SELECT
ESCRIBEN  0 rutas
LEEN      2 rutas: GET /api/v1/needs/ai/usage; POST /api/v1/needs/:id/actions/structure-with-ai
PÁGINAS   /challenges/[id], /mi-trabajo, /needs, /needs/[id], /needs/new
ORIGEN    db/migrations/0024_catalogo_de_agentes.sql
```

#### `ai_interaction`

```text
PK        id · 16 columnas · 4 índices
TENANT    organization_id
CICLO     sin máquina de estados en CHECK
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · ai_interaction_propia(ALL) → aislada por vt_current_org()
GRANTS    vt_app_runtime: INSERT,SELECT
ESCRIBEN  1 rutas: POST /api/v1/needs/:id/actions/structure-with-ai
LEEN      1 rutas: GET /api/v1/needs/ai/usage
PÁGINAS   /challenges/[id], /mi-trabajo, /needs, /needs/[id], /needs/new
ORIGEN    db/migrations/0022_registro_de_ia.sql
```

#### `ai_suggestion`

```text
PK        id · 8 columnas · 4 índices
TENANT    organization_id
CICLO     sin máquina de estados en CHECK
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · ai_suggestion_propia(ALL) → aislada por vt_current_org()
GRANTS    vt_app_runtime: DELETE,INSERT,SELECT,UPDATE
ESCRIBEN  1 rutas: POST /api/v1/needs/:id/actions/structure-with-ai
LEEN      2 rutas: GET /api/v1/needs/:id/suggestions; POST /api/v1/needs/:id/actions/apply-suggestion
PÁGINAS   /challenges/[id], /mi-trabajo, /needs, /needs/[id], /needs/new
ORIGEN    db/migrations/0055_sugerencias_de_ia.sql
```

#### `field_origin`

```text
PK        organization_id,subject_type,subject_id,field · 7 columnas · 1 índices
TENANT    organization_id
CICLO     sin máquina de estados en CHECK
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · field_origin_tenant_isolation(ALL) → aislada por vt_current_org()
GRANTS    vt_app_runtime: INSERT,SELECT,UPDATE
ESCRIBEN  3 rutas: POST /api/v1/needs; PATCH /api/v1/needs/:id; POST /api/v1/needs/:id/actions/apply-suggestion
LEEN      1 rutas: GET /api/v1/needs/:id
PÁGINAS   /challenges/[id], /mi-trabajo, /needs, /needs/[id], /needs/new
ORIGEN    db/migrations/0044_origen_del_dato.sql
```

## D12 — Plataforma

### Lienzo B — MR físico de D12

**PREGUNTA:** ¿qué tablas tiene Plataforma, cuál es su PK y hacia dónde apuntan sus FK?

**CÓMO LEERLO:** 7 tablas del clúster y las tablas externos a los que apuntan (gris). Dentro del nodo sólo PK y FK.

```mermaid
flowchart BT
  audit_event["audit_event<br/>tipo: plataforma<br/>PK id<br/>FK actor_identity, organization_id"]:::plataforma
  file_asset["file_asset<br/>tipo: plataforma<br/>PK id<br/>FK need_id, organization_id, uploaded_by"]:::plataforma
  privacy_request["privacy_request<br/>tipo: plataforma<br/>PK id<br/>FK vt_identity_id"]:::plataforma
  security_incident["security_incident<br/>tipo: plataforma<br/>PK id<br/>FK reported_by"]:::plataforma
  idempotency_record["idempotency_record<br/>tipo: plataforma<br/>PK organization_id,endpoint,key"]:::plataforma
  rate_limit_counter["rate_limit_counter<br/>tipo: plataforma<br/>PK bucket,subject,window_start"]:::plataforma
  schema_migration["schema_migration<br/>tipo: plataforma<br/>PK nombre"]:::plataforma
  vt_identity["vt_identity<br/>tipo: externo (D01)"]:::externo
  organization["organization<br/>tipo: externo (D01)"]:::externo
  need["need<br/>tipo: externo (D03)"]:::externo
  audit_event -.->|"actor_identity · N : 1"| vt_identity
  audit_event -->|"organization_id · N : 1"| organization
  file_asset -.->|"2 FK"| need
  file_asset -->|"organization_id · N : 1"| organization
  file_asset -->|"uploaded_by · N : 1"| vt_identity
  idempotency_record -->|"organization_id · N : 1"| organization
  privacy_request -.->|"vt_identity_id · N : 1"| vt_identity
  security_incident -->|"reported_by · N : 1"| vt_identity
  classDef nucleo fill:#E8F1FA,stroke:#1F4E79,color:#1F4E79
  classDef dominio fill:#EAF6EE,stroke:#1E6B3A,color:#1E6B3A
  classDef puente fill:#FFF6E0,stroke:#8A5A00,color:#6B4600,stroke-dasharray:4 2
  classDef catalogo fill:#F4F0FA,stroke:#5B3A8C,color:#5B3A8C
  classDef plataforma fill:#FDECEC,stroke:#8C2F2F,color:#8C2F2F
  classDef externo fill:#F3F4F6,stroke:#4B5563,color:#374151
```

**FUENTE:** catálogo de `vt` · tablas creadas en 0002_need_challenge_audit.sql, 0007_file_asset.sql, 0058_registro_de_solicitudes_arcop.sql, 0043_incidentes_de_seguridad.sql, 0041_idempotencia.sql, 0042_limite_de_peticiones.sql, 0054_registro_de_migraciones.sql.

### Lienzo C — Aristas de D12

Una fila por FK. Esta tabla es lo verificable; el dibujo es la vista.

| desde | columna | hacia | nulable | UNIQUE | ON DELETE | cardinalidad | razonamiento | tabla creada en | confianza |
|---|---|---|---|---|---|---|---|---|---|
| audit_event | actor_identity | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0002_need_challenge_audit.sql | VERIFIED_DB |
| audit_event | organization_id | organization | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0002_need_challenge_audit.sql | VERIFIED_DB |
| file_asset | need_id | need | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0007_file_asset.sql | VERIFIED_DB |
| file_asset | need_id,organization_id | need | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0007_file_asset.sql | VERIFIED_DB |
| file_asset | organization_id | organization | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0007_file_asset.sql | VERIFIED_DB |
| file_asset | uploaded_by | vt_identity | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0007_file_asset.sql | VERIFIED_DB |
| idempotency_record | organization_id | organization | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0041_idempotencia.sql | VERIFIED_DB |
| privacy_request | vt_identity_id | vt_identity | sí | no | NO ACTION | N : 1 | FK nulable sin UNIQUE → hijo opcional, N del lado hijo | 0058_registro_de_solicitudes_arcop.sql | VERIFIED_DB |
| security_incident | reported_by | vt_identity | no | no | NO ACTION | N : 1 | FK NOT NULL sin UNIQUE → N obligatorio del lado hijo | 0043_incidentes_de_seguridad.sql | VERIFIED_DB |

### Lienzo D — Fichas de D12

#### `audit_event`

```text
PK        id · 10 columnas · 2 índices
TENANT    organization_id
CICLO     sin máquina de estados en CHECK
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · audit_event_decision_de_admisibilidad(INSERT), audit_tenant_isolation(ALL) → aislada por vt_current_org()
GRANTS    vt_app_runtime: INSERT,SELECT
ESCRIBEN  97 rutas: POST /api/v1/admin/memberships; POST /api/v1/admin/memberships/:id/actions/revoke; POST /api/v1/admin/memberships/:id/actions/replace; POST /api/v1/admin/memberships/invitations; DELETE /api/v1/admin/memberships/invitations/:id; PATCH /api/v1/admin/memberships/:id/role; …
LEEN      5 rutas: GET /api/v1/audit/:subjectType/:subjectId; GET /api/v1/audit/exports; GET /api/v1/audit/:subjectType/:subjectId/times; GET /api/v1/indicators/snapshot; GET /api/v1/needs/:id/suggestions
PÁGINAS   /admin/memberships, /agreements, /capabilities, /capabilities/[id]/editar, /capabilities/new, /challenges, /challenges/[id], /funding, /indicators, /internships, /knowledge, /memberships, /mi-trabajo, /needs, /needs/[id], /needs/new, /organizations/[id], /projects, /projects/[id], /projects/new, /training, /units
ORIGEN    db/migrations/0002_need_challenge_audit.sql
```

#### `file_asset`

```text
PK        id · 11 columnas · 5 índices
TENANT    organization_id
CICLO     sin máquina de estados en CHECK
PII       content (INFERRED por nombre)
RLS       FORCE · file_asset_de_necesidad_convertida_lo_lee_la_universidad(SELECT), file_asset_lo_lee_quien_revisa_admisibilidad(SELECT), file_asset_tenant_isolation(ALL) → aislada por vt_current_org()
GRANTS    vt_app_runtime: INSERT,SELECT
ESCRIBEN  3 rutas: POST /api/v1/agreements/:id/documents; POST /api/v1/needs/:id/documents; POST /api/v1/funding/applications/:id/items/:itemId/document
LEEN      8 rutas: GET /api/v1/agreements/:id/documents; GET /api/v1/agreements/:id/documents/:docId/content; GET /api/v1/needs/:id/documents; GET /api/v1/needs/:id/documents/:docId/content; GET /api/v1/funding/applications/:id/items; GET /api/v1/funding/applications/:id/items/:itemId/document; …
PÁGINAS   /agreements, /challenges/[id], /funding, /mi-trabajo, /needs, /needs/[id], /needs/new, /organizations/[id], /projects, /projects/[id], /projects/new
ORIGEN    db/migrations/0007_file_asset.sql
```

#### `privacy_request`

```text
PK        id · 11 columnas · 3 índices
TENANT    no aplica: sin organization_id
CICLO     estado: recibida · en_curso · atendida · rechazada
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       sin RLS → sin discriminador ni RLS
GRANTS    vt_app_runtime: INSERT,SELECT
ESCRIBEN  1 rutas: GET /api/v1/mis-datos-personales
LEEN      0 rutas
PÁGINAS   ninguna alcanzable
ORIGEN    db/migrations/0058_registro_de_solicitudes_arcop.sql
```

#### `security_incident`

```text
PK        id · 19 columnas · 3 índices
TENANT    no aplica: sin organization_id
CICLO     status: abierto · contenido · cerrado
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · security_incident_lo_opera_el_migrador(ALL), security_incident_se_actualiza_en_plataforma(UPDATE), security_incident_se_declara_en_plataforma(INSERT), security_incident_se_lee_en_plataforma(SELECT) → RLS con condición distinta de vt_current_org()
GRANTS    vt_app_runtime: INSERT,SELECT,UPDATE
ESCRIBEN  3 rutas: POST /api/v1/admin/incidents; POST /api/v1/admin/incidents/:id/actions/decide-notification; POST /api/v1/admin/incidents/:id/actions/set-status
LEEN      1 rutas: GET /api/v1/admin/incidents
PÁGINAS   /admin/seguridad
ORIGEN    db/migrations/0043_incidentes_de_seguridad.sql
```

#### `idempotency_record`

```text
PK        organization_id,endpoint,key · 8 columnas · 2 índices
TENANT    organization_id
CICLO     sin máquina de estados en CHECK
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       FORCE · idempotency_tenant_isolation(ALL) → aislada por vt_current_org()
GRANTS    vt_app_runtime: DELETE,INSERT,SELECT,UPDATE
ESCRIBEN  0 rutas
LEEN      0 rutas
PÁGINAS   ninguna alcanzable
ORIGEN    db/migrations/0041_idempotencia.sql
```

#### `rate_limit_counter`

```text
PK        bucket,subject,window_start · 4 columnas · 2 índices
TENANT    no aplica: sin organization_id
CICLO     sin máquina de estados en CHECK
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       sin RLS → sin discriminador ni RLS
GRANTS    vt_app_runtime: DELETE,INSERT,SELECT,UPDATE
ESCRIBEN  0 rutas
LEEN      0 rutas
PÁGINAS   ninguna alcanzable
ORIGEN    db/migrations/0042_limite_de_peticiones.sql
```

#### `schema_migration`

```text
PK        nombre · 3 columnas · 1 índices
TENANT    no aplica: sin organization_id
CICLO     sin máquina de estados en CHECK
PII       ninguna identificada por nombre de columna (INFERRED por nombre)
RLS       sin RLS → sin discriminador ni RLS
GRANTS    vt_app_runtime: ninguno
ESCRIBEN  0 rutas
LEEN      0 rutas
PÁGINAS   ninguna alcanzable
ORIGEN    db/migrations/0054_registro_de_migraciones.sql
```
