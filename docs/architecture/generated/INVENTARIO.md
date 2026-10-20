# Inventario generado — NO EDITAR A MANO

Generado por `node scripts/inventario-arquitectura.mjs` el 2026-10-20T02:38:13.006Z. Base consultada: `vt` (PostgreSQL 18.6).

Todo lo de este archivo sale de código, migraciones o catálogo. La explicación curada vive en `docs/architecture/0*.md`.

## Denominadores

```json
{
  "generated_at": "2026-10-20T02:38:13.006Z",
  "database": {
    "name": "vt",
    "version": "18.6"
  },
  "api": {
    "controllers_with_decorator": 37,
    "routes_total": 219,
    "routes_registered_prod": 218,
    "routes_test_only": 1,
    "routes_not_registered": 0,
    "by_method": {
      "GET": 100,
      "POST": 95,
      "DELETE": 6,
      "PATCH": 17,
      "PUT": 1
    },
    "with_policy": 206,
    "public_by_design": 12,
    "checked_in_controller": 0,
    "open_unjustified": [],
    "duplicated_routes": [],
    "distinct_policies": [
      "agreement.manage",
      "agreement.view",
      "audit.view",
      "capability.create",
      "capability.update",
      "capability.view",
      "challenge.create",
      "challenge.export",
      "challenge.review",
      "challenge.view",
      "funding.manage",
      "funding.view",
      "indicator.record",
      "indicator.view",
      "internship.apply",
      "internship.manage",
      "internship.view",
      "knowledge.manage",
      "knowledge.publish",
      "knowledge.view",
      "match.manage",
      "match.respond",
      "match.view",
      "meeting.manage",
      "meeting.view",
      "membership.manage",
      "membership.view",
      "need.convert",
      "need.create",
      "need.export",
      "need.update",
      "need.view",
      "organization.export",
      "organization.manage",
      "organization.view",
      "platform.admin",
      "project.create",
      "project.update",
      "project.view",
      "regional.analytics.view",
      "regional.observe",
      "self.data.view",
      "training.manage",
      "training.view",
      "unit.manage",
      "unit.view"
    ],
    "openapi_ops": 218,
    "implemented_documented": 218,
    "implemented_undocumented": 0,
    "documented_not_implemented": [],
    "persistence_traced": 215,
    "persistence_unknown": 4,
    "writes_audit_traced": 97,
    "referenced_in_tests": 211,
    "used_by_web": 194,
    "web_calls_without_route": []
  },
  "db": {
    "tables": 74,
    "views": 3,
    "columns": 689,
    "foreign_keys": 175,
    "fk_nullable": 76,
    "fk_one_to_one": 3,
    "unique_indexes": 114,
    "check_constraints": 215,
    "functions": 59,
    "security_definer": [
      "membership_reactivada_cierra_sustitucion",
      "vt_conceder_plataforma_pendiente"
    ],
    "triggers": 36,
    "indexes": 218,
    "roles": [
      {
        "name": "postgres",
        "super": true,
        "bypassrls": true,
        "login": true,
        "member_of": [
          "vt_migrator"
        ]
      },
      {
        "name": "vt_app",
        "super": false,
        "bypassrls": false,
        "login": true,
        "member_of": [
          "vt_app_runtime"
        ]
      },
      {
        "name": "vt_app_runtime",
        "super": false,
        "bypassrls": false,
        "login": false,
        "member_of": null
      },
      {
        "name": "vt_migrator",
        "super": false,
        "bypassrls": false,
        "login": true,
        "member_of": null
      }
    ],
    "migrations_applied": 100,
    "tables_without_endpoint": 4,
    "tables_not_referenced_in_code": []
  },
  "rls": {
    "tables": 74,
    "rls_enabled": 55,
    "force_rls": 55,
    "with_organization_id": 38,
    "policies": 132,
    "isolated_by_vt_current_org": 42,
    "isolated_via_parent": 7,
    "by_classification": {
      "aislada por vt_current_org()": 42,
      "aislada vía padre (agreement)": 1,
      "sin discriminador ni RLS": 16,
      "RLS con condición distinta de vt_current_org()": 6,
      "aislada vía padre (funding_application)": 1,
      "aislada vía padre (funding_prescreen)": 1,
      "aislada vía padre (internship_application)": 1,
      "aislada vía padre (internship_assignment)": 1,
      "aislada vía padre (meeting)": 2,
      "DISCRIMINADOR SIN RLS": 3
    },
    "discriminator_without_rls": [
      "membership_pendiente",
      "session",
      "vt_session"
    ],
    "rls_other_condition": [
      "capability_taxonomy",
      "funding_call",
      "funding_instrument",
      "funding_source",
      "indicator_definition",
      "security_incident"
    ],
    "rls_without_policies": []
  },
  "migrations": {
    "files": 101,
    "duplicated_numbers": [
      "0004",
      "0005"
    ],
    "missing_numbers": [
      6,
      26,
      27,
      28,
      29,
      30,
      31,
      34,
      66,
      67,
      68,
      77,
      78,
      80,
      90,
      97,
      114
    ],
    "tables_ever_created": 74,
    "tables_expected_after_replay": 74,
    "tables_dropped_or_renamed": [],
    "expected_missing_in_db": [],
    "in_db_not_in_migrations": [],
    "objects_expected_missing_in_db": {
      "policies": [
        "cobertura_la_declara_la_plataforma",
        "cobertura_la_retira_la_plataforma"
      ],
      "functions": [],
      "triggers": [],
      "views": []
    },
    "objects_in_db_not_in_migrations": {
      "policies": [
        "cobertura_solo_la_propia_se_escribe",
        "cobertura_solo_la_propia_se_retira"
      ],
      "functions": [],
      "triggers": [],
      "views": []
    },
    "files_without_receipt": [
      "0115_la_comuna_y_la_cobertura_las_escribe_la_plataforma.sql"
    ],
    "receipts_without_file": [],
    "with_dynamic_sql": [
      "0036_ciclo_del_desafio.sql",
      "0100_la_empresa_lee_su_matching.sql"
    ]
  },
  "web": {
    "pages": 35,
    "layouts": 2,
    "protected_pages": 32,
    "distinct_api_calls": 193,
    "pages_without_api_calls": [
      "/admin/dashboard",
      "/admin",
      "/admin/users",
      "/cuenta",
      "/organizations",
      "/auth/callback",
      "/contexto",
      "/login"
    ]
  },
  "runtime": {
    "env_vars": 35,
    "external_hosts": [
      "accounts.google.com",
      "generativelanguage.googleapis.com",
      "sin-configurar.invalid",
      "www.institucion.cl"
    ],
    "async_mechanisms": 0
  },
  "traceability": {
    "tables_with_writer_route": 62,
    "tables_only_read": [
      "ai_agent",
      "comuna",
      "identity_link_request",
      "platform_admin",
      "platform_admin_pendiente",
      "region",
      "regional_observation",
      "session"
    ],
    "tables_without_route": [
      "idempotency_record",
      "internship_requirement",
      "rate_limit_counter",
      "schema_migration"
    ],
    "tables_reaching_a_page": 62,
    "routes_used_by_no_page": 25,
    "pages_calling_unknown_route": []
  },
  "atlas": {
    "clusters": 12,
    "unassigned": [
      "regional_observation"
    ],
    "duplicated": [],
    "assigned_not_in_db": []
  }
}
```

## API — rutas

| método | ruta | política | acceso | OpenAPI | tablas (grafo estático) | audit | web | test | origen |
|---|---|---|---|---|---|---|---|---|---|
| GET | `/api/v1/admin/incidents` | platform.admin | sesión + política | sí | authentication_identity, person, security_incident, vt_identity | — | sí | sí | apps/api/src/controllers/incidents.controller.ts:70 |
| POST | `/api/v1/admin/incidents` | platform.admin | sesión + política | sí | authentication_identity, person, security_incident, vt_identity | — | sí | sí | apps/api/src/controllers/incidents.controller.ts:62 |
| POST | `/api/v1/admin/incidents/:id/actions/decide-notification` | platform.admin | sesión + política | sí | authentication_identity, person, security_incident, vt_identity | — | sí | sí | apps/api/src/controllers/incidents.controller.ts:89 |
| POST | `/api/v1/admin/incidents/:id/actions/set-status` | platform.admin | sesión + política | sí | authentication_identity, person, security_incident, vt_identity | — | sí | sí | apps/api/src/controllers/incidents.controller.ts:110 |
| GET | `/api/v1/admin/memberships` | membership.view | sesión + política | sí | authentication_identity, membership, person, vt_identity | — | sí | sí | apps/api/src/controllers/admin-memberships.controller.ts:140 |
| POST | `/api/v1/admin/memberships` | membership.manage | sesión + política | sí | audit_event, authentication_identity, membership, organization, person, vt_identity | sí | sí | sí | apps/api/src/controllers/admin-memberships.controller.ts:152 |
| POST | `/api/v1/admin/memberships/:id/actions/reactivate` | membership.manage | sesión + política | sí | audit_event, authentication_identity, membership, organization, person, vt_identity | sí | sí | sí | apps/api/src/controllers/admin-memberships.controller.ts:585 |
| POST | `/api/v1/admin/memberships/:id/actions/replace` | membership.manage | sesión + política | sí | audit_event, authentication_identity, membership, membership_pendiente, membership_substitution, organization, person, project, role_grant, unit, vt_identity | sí | sí | sí | apps/api/src/controllers/admin-memberships.controller.ts:291 |
| POST | `/api/v1/admin/memberships/:id/actions/revoke` | membership.manage | sesión + política | sí | audit_event, authentication_identity, membership, membership_pendiente, person, vt_identity | sí | sí | sí | apps/api/src/controllers/admin-memberships.controller.ts:240 |
| PATCH | `/api/v1/admin/memberships/:id/role` | membership.manage | sesión + política | sí | audit_event, authentication_identity, membership, organization, person, vt_identity | sí | sí | sí | apps/api/src/controllers/admin-memberships.controller.ts:505 |
| GET | `/api/v1/admin/memberships/audit` | platform.admin | sesión + política | sí | authentication_identity, membership, organization, person, vt_identity | — | sí | sí | apps/api/src/controllers/platform-admin.controller.ts:1113 |
| GET | `/api/v1/admin/memberships/invitations` | membership.manage | sesión + política | sí | authentication_identity, membership_pendiente, person, vt_identity | — | sí | sí | apps/api/src/controllers/admin-memberships.controller.ts:440 |
| POST | `/api/v1/admin/memberships/invitations` | membership.manage | sesión + política | sí | audit_event, authentication_identity, membership_pendiente, organization, person, vt_identity | sí | sí | sí | apps/api/src/controllers/admin-memberships.controller.ts:324 |
| DELETE | `/api/v1/admin/memberships/invitations/:id` | membership.manage | sesión + política | sí | audit_event, authentication_identity, membership_pendiente, person, vt_identity | sí | sí | sí | apps/api/src/controllers/admin-memberships.controller.ts:455 |
| GET | `/api/v1/admin/memberships/substitutions` | membership.manage | sesión + política | sí | authentication_identity, membership_substitution, person, vt_identity | — | sí | sí | apps/api/src/controllers/admin-memberships.controller.ts:483 |
| GET | `/api/v1/admin/metrics` | platform.admin | sesión + política | sí | authentication_identity, challenge, membership, need, organization, person, vt_identity | — | sí | sí | apps/api/src/controllers/platform-admin.controller.ts:1020 |
| GET | `/api/v1/admin/organizations` | platform.admin | sesión + política | sí | organization | — | sí | sí | apps/api/src/controllers/platform-admin.controller.ts:210 |
| POST | `/api/v1/admin/organizations` | platform.admin | sesión + política | sí | audit_event, authentication_identity, comuna, organization, person, vt_identity | sí | sí | sí | apps/api/src/controllers/platform-admin.controller.ts:315 |
| GET | `/api/v1/admin/organizations/:id` | platform.admin | sesión + política | sí | comuna, organization, region | — | sí | sí | apps/api/src/controllers/platform-admin.controller.ts:1064 |
| PATCH | `/api/v1/admin/organizations/:id` | platform.admin | sesión + política | sí | audit_event, authentication_identity, comuna, membership, need, organization, person, vt_identity | sí | sí | sí | apps/api/src/controllers/platform-admin.controller.ts:503 |
| POST | `/api/v1/admin/organizations/:id/actions/act-as` | platform.admin | sesión + política | sí | organization | — | sí | sí | apps/api/src/controllers/platform-admin.controller.ts:666 |
| GET | `/api/v1/admin/organizations/:id/regional-observation` | platform.admin | sesión + política | sí | authentication_identity, organization, person, regional_observation, vt_identity | — | sí | sí | apps/api/src/controllers/platform-admin.controller.ts:722 |
| POST | `/api/v1/admin/organizations/:id/regional-observation` | platform.admin | sesión + política | sí | audit_event, authentication_identity, person, vt_identity | sí | sí | sí | apps/api/src/controllers/platform-admin.controller.ts:760 |
| POST | `/api/v1/admin/organizations/:id/regional-observation/actions/revoke` | platform.admin | sesión + política | sí | audit_event, authentication_identity, person, vt_identity | sí | sí | sí | apps/api/src/controllers/platform-admin.controller.ts:768 |
| GET | `/api/v1/admin/organizations/audit` | platform.admin | sesión + política | sí | authentication_identity, membership, need, organization, person, vt_identity | — | sí | sí | apps/api/src/controllers/platform-admin.controller.ts:1027 |
| POST | `/api/v1/admin/organizations/import` | platform.admin | sesión + política | sí | audit_event, authentication_identity, comuna, organization, person, vt_identity | sí | sí | sí | apps/api/src/controllers/platform-admin.controller.ts:417 |
| GET | `/api/v1/admin/persons` | membership.manage | sesión + política | sí | authentication_identity, person, vt_identity | — | sí | sí | apps/api/src/controllers/admin-memberships.controller.ts:625 |
| POST | `/api/v1/admin/persons/:id/actions/assign-organization` | platform.admin | sesión + política | sí | audit_event, authentication_identity, membership, organization, person, vt_identity | sí | sí | sí | apps/api/src/controllers/platform-admin.controller.ts:881 |
| POST | `/api/v1/admin/persons/:id/actions/deactivate` | platform.admin | sesión + política | sí | active_membership, authentication_identity, organization, person, vt_identity | — | sí | sí | apps/api/src/controllers/platform-admin.controller.ts:992 |
| POST | `/api/v1/admin/persons/:id/actions/reactivate` | platform.admin | sesión + política | sí | active_membership, authentication_identity, organization, person, vt_identity | — | sí | sí | apps/api/src/controllers/platform-admin.controller.ts:999 |
| GET | `/api/v1/admin/persons/directory` | platform.admin | sesión + política | sí | active_membership, authentication_identity, organization, person, vt_identity | — | sí | sí | apps/api/src/controllers/platform-admin.controller.ts:844 |
| GET | `/api/v1/admin/security` | platform.admin | sesión + política | sí | vt_session | — | sí | sí | apps/api/src/controllers/platform-admin.controller.ts:244 |
| GET | `/api/v1/agreements` | agreement.view | sesión + política | sí | agreement | — | sí | sí | apps/api/src/controllers/agreements.controller.ts:136 |
| POST | `/api/v1/agreements` | agreement.manage | sesión + política | sí | agreement, audit_event | sí | sí | sí | apps/api/src/controllers/agreements.controller.ts:116 |
| POST | `/api/v1/agreements/:id/actions/activate` | agreement.manage | sesión + política | sí | agreement, audit_event | sí | sí | sí | apps/api/src/controllers/agreements.controller.ts:178 |
| POST | `/api/v1/agreements/:id/actions/terminate` | agreement.manage | sesión + política | sí | agreement, audit_event | sí | sí | sí | apps/api/src/controllers/agreements.controller.ts:193 |
| GET | `/api/v1/agreements/:id/documents` | agreement.view | sesión + política | sí | agreement, file_asset | — | sí | sí | apps/api/src/controllers/agreements.controller.ts:354 |
| POST | `/api/v1/agreements/:id/documents` | agreement.manage | sesión + política | sí | agreement, audit_event, file_asset | sí | — | sí | apps/api/src/controllers/agreements.controller.ts:339 |
| GET | `/api/v1/agreements/:id/documents/:docId/content` | agreement.view | sesión + política | sí | agreement, file_asset | — | sí | sí | apps/api/src/controllers/agreements.controller.ts:363 |
| GET | `/api/v1/agreements/:id/organizations` | agreement.view | sesión + política | sí | agreement, agreement_organization, organization | — | sí | sí | apps/api/src/controllers/agreements.controller.ts:237 |
| POST | `/api/v1/agreements/:id/organizations` | agreement.manage | sesión + política | sí | agreement, agreement_organization, audit_event, organization | sí | sí | sí | apps/api/src/controllers/agreements.controller.ts:211 |
| DELETE | `/api/v1/agreements/:id/organizations/:organizationId` | agreement.manage | sesión + política | sí | agreement, agreement_organization, audit_event, organization | sí | sí | sí | apps/api/src/controllers/agreements.controller.ts:257 |
| GET | `/api/v1/agreements/:id/projects` | agreement.view | sesión + política | sí | agreement, agreement_project, project | — | sí | sí | apps/api/src/controllers/agreements.controller.ts:315 |
| POST | `/api/v1/agreements/:id/projects` | agreement.manage | sesión + política | sí | agreement, agreement_project, project | — | sí | sí | apps/api/src/controllers/agreements.controller.ts:277 |
| DELETE | `/api/v1/agreements/:id/projects/:projectId` | agreement.manage | sesión + política | sí | agreement, agreement_project | — | sí | sí | apps/api/src/controllers/agreements.controller.ts:298 |
| GET | `/api/v1/agreements/expiring` | agreement.view | sesión + política | sí | agreement | — | sí | sí | apps/api/src/controllers/agreements.controller.ts:166 |
| GET | `/api/v1/audit/:subjectType/:subjectId` | audit.view | sesión + política | sí | audit_event, capability_taxonomy, membership, organization, person, vt_identity | — | sí | sí | apps/api/src/controllers/audit.controller.ts:124 |
| GET | `/api/v1/audit/:subjectType/:subjectId/times` | audit.view | sesión + política | sí | audit_event, person, vt_identity | — | — | sí | apps/api/src/controllers/audit.controller.ts:260 |
| GET | `/api/v1/audit/exports` | audit.view | sesión + política | sí | audit_event | — | sí | sí | apps/api/src/controllers/audit.controller.ts:234 |
| GET | `/api/v1/auth/callback` | — | pública por diseño | sí | active_membership, audit_event, auth_event, auth_transaction, authentication_identity, membership, membership_pendiente, organization, person, platform_admin_pendiente, vt_identity, vt_session | sí | — | sí | apps/api/src/modules/auth/auth.controller.ts:393 |
| GET | `/api/v1/auth/login` | — | pública por diseño | sí | auth_transaction | — | — | sí | apps/api/src/modules/auth/auth.controller.ts:303 |
| GET | `/api/v1/auth/logout` | — | pública por diseño | sí | vt_session | — | — | sí | apps/api/src/modules/auth/auth.controller.ts:735 |
| POST | `/api/v1/auth/logout` | — | pública por diseño | sí | vt_session | — | sí | sí | apps/api/src/modules/auth/auth.controller.ts:692 |
| GET | `/api/v1/auth/providers` | — | pública por diseño | sí | UNKNOWN | — | sí | sí | apps/api/src/modules/auth/auth.controller.ts:285 |
| GET | `/api/v1/auth/status` | — | pública por diseño | sí | authentication_identity, membership, organization, person, platform_admin, vt_identity, vt_session | — | — | sí | apps/api/src/modules/auth/auth.controller.ts:740 |
| GET | `/api/v1/capabilities` | capability.view | sesión + política | sí | active_membership, capability, capability_taxonomy, organization, person | — | sí | — | apps/api/src/controllers/capabilities.controller.ts:60 |
| POST | `/api/v1/capabilities` | capability.create | sesión + política | sí | active_membership, audit_event, capability, capability_taxonomy, membership, organization, person, vt_identity | sí | sí | — | apps/api/src/controllers/capabilities.controller.ts:35 |
| GET | `/api/v1/capabilities/:id` | capability.view | sesión + política | sí | active_membership, capability, capability_taxonomy, organization, person | — | sí | sí | apps/api/src/controllers/capabilities.controller.ts:115 |
| PATCH | `/api/v1/capabilities/:id` | capability.update | sesión + política | sí | active_membership, audit_event, capability, capability_taxonomy, organization, person | sí | sí | sí | apps/api/src/controllers/capabilities.controller.ts:131 |
| PATCH | `/api/v1/capabilities/:id/validation` | capability.update | sesión + política | sí | active_membership, audit_event, capability, capability_taxonomy, organization, person | sí | sí | sí | apps/api/src/controllers/capabilities.controller.ts:152 |
| PATCH | `/api/v1/capabilities/:id/visibility` | capability.update | sesión + política | sí | active_membership, audit_event, capability, capability_taxonomy, organization, person | sí | sí | sí | apps/api/src/controllers/capabilities.controller.ts:168 |
| GET | `/api/v1/capability-taxonomy` | capability.view | sesión + política | sí | authentication_identity, capability_taxonomy, person, vt_identity | — | sí | — | apps/api/src/controllers/capability-taxonomy.controller.ts:56 |
| POST | `/api/v1/capability-taxonomy` | platform.admin | sesión + política | sí | authentication_identity, capability_taxonomy, person, vt_identity | — | — | — | apps/api/src/controllers/capability-taxonomy.controller.ts:72 |
| PATCH | `/api/v1/capability-taxonomy/:id/parent` | platform.admin | sesión + política | sí | authentication_identity, capability_taxonomy, person, vt_identity | — | — | sí | apps/api/src/controllers/capability-taxonomy.controller.ts:79 |
| GET | `/api/v1/challenges` | challenge.view | sesión + política | sí | capability, challenge, collaboration_invitation, need, organization | — | sí | sí | apps/api/src/controllers/challenges.controller.ts:361 |
| POST | `/api/v1/challenges` | challenge.create | sesión + política | sí | audit_event, challenge, collaboration_invitation | sí | sí | sí | apps/api/src/controllers/challenges.controller.ts:344 |
| GET | `/api/v1/challenges/:id` | challenge.view | sesión + política | sí | capability, challenge, collaboration_invitation, need, organization | — | sí | sí | apps/api/src/controllers/challenges.controller.ts:430 |
| PATCH | `/api/v1/challenges/:id` | challenge.create | sesión + política | sí | audit_event, challenge, collaboration_invitation | sí | sí | sí | apps/api/src/controllers/challenges.controller.ts:444 |
| POST | `/api/v1/challenges/:id/actions/close` | challenge.create | sesión + política | sí | audit_event, challenge, collaboration_invitation | sí | sí | sí | apps/api/src/controllers/challenges.controller.ts:505 |
| POST | `/api/v1/challenges/:id/actions/review` | challenge.review | sesión + política | sí | audit_event, challenge, collaboration_invitation, need | sí | sí | sí | apps/api/src/controllers/challenges.controller.ts:476 |
| POST | `/api/v1/challenges/:id/actions/send-to-matching` | challenge.create | sesión + política | sí | audit_event, challenge, collaboration_invitation | sí | sí | sí | apps/api/src/controllers/challenges.controller.ts:495 |
| POST | `/api/v1/challenges/:id/actions/submit` | challenge.create | sesión + política | sí | audit_event, challenge, collaboration_invitation | sí | sí | sí | apps/api/src/controllers/challenges.controller.ts:458 |
| GET | `/api/v1/challenges/:id/candidates` | match.view | sesión + política | sí | capability, challenge, collaboration_invitation, match_candidate, organization | — | sí | sí | apps/api/src/controllers/matching.controller.ts:198 |
| POST | `/api/v1/challenges/:id/candidates` | match.manage | sesión + política | sí | audit_event, capability, challenge, match_candidate, organization | sí | sí | sí | apps/api/src/controllers/matching.controller.ts:153 |
| POST | `/api/v1/challenges/:id/collaboration-invitations/actions/expire-overdue` | match.manage | sesión + política | sí | challenge, collaboration_invitation | — | sí | sí | apps/api/src/controllers/matching.controller.ts:189 |
| GET | `/api/v1/challenges/:id/compatible-capabilities` | match.manage | sesión + política | sí | capability, capability_taxonomy, challenge, challenge_taxonomy, match_candidate, organization, organization_cobertura | — | sí | sí | apps/api/src/controllers/matching.controller.ts:132 |
| PATCH | `/api/v1/challenges/:id/priority` | challenge.create | sesión + política | sí | audit_event, challenge, collaboration_invitation | sí | sí | sí | apps/api/src/controllers/challenges.controller.ts:521 |
| GET | `/api/v1/challenges/:id/taxonomies` | challenge.view | sesión + política | sí | capability_taxonomy, challenge, challenge_taxonomy | — | sí | sí | apps/api/src/controllers/challenges.controller.ts:534 |
| POST | `/api/v1/challenges/:id/taxonomies` | challenge.create | sesión + política | sí | audit_event, capability_taxonomy, challenge, challenge_taxonomy | sí | sí | sí | apps/api/src/controllers/challenges.controller.ts:544 |
| DELETE | `/api/v1/challenges/:id/taxonomies/:taxonomyId` | challenge.create | sesión + política | sí | audit_event, capability_taxonomy, challenge, challenge_taxonomy | sí | sí | sí | apps/api/src/controllers/challenges.controller.ts:559 |
| POST | `/api/v1/collaboration-invitations/:id/actions/respond` | match.respond | sesión + política | sí | audit_event, challenge, collaboration_invitation, organization | sí | sí | sí | apps/api/src/controllers/matching.controller.ts:276 |
| POST | `/api/v1/collaboration-invitations/actions/expire-overdue` | match.manage | sesión + política | sí | collaboration_invitation | — | — | sí | apps/api/src/controllers/matching.controller.ts:299 |
| GET | `/api/v1/contexts` | — | pública por diseño | sí | active_membership, organization | — | sí | sí | apps/api/src/controllers/context.controller.ts:144 |
| POST | `/api/v1/contexts/actions/activate` | — | pública por diseño | sí | active_membership, audit_event, auth_event, membership, organization, person, platform_admin, vt_identity, vt_session | sí | sí | sí | apps/api/src/controllers/context.controller.ts:155 |
| POST | `/api/v1/deliverables/:id/actions/deliver` | project.update | sesión + política | sí | audit_event, deliverable, file_asset, project | sí | sí | sí | apps/api/src/controllers/projects.controller.ts:400 |
| GET | `/api/v1/exports/challenges.csv` | challenge.export | sesión + política | sí | audit_event, challenge, need, organization | sí | — | sí | apps/api/src/controllers/exports.controller.ts:102 |
| GET | `/api/v1/exports/needs.csv` | need.export | sesión + política | sí | audit_event, comuna, need, organization, region | sí | — | sí | apps/api/src/controllers/exports.controller.ts:67 |
| GET | `/api/v1/funding/applications` | funding.view | sesión + política | sí | funding_application, funding_call, funding_instrument | — | sí | sí | apps/api/src/controllers/funding.controller.ts:438 |
| POST | `/api/v1/funding/applications/:id/actions/record-result` | funding.manage | sesión + política | sí | audit_event, funding_application | sí | sí | sí | apps/api/src/controllers/funding.controller.ts:467 |
| POST | `/api/v1/funding/applications/:id/actions/submit` | funding.manage | sesión + política | sí | audit_event, funding_application | sí | sí | sí | apps/api/src/controllers/funding.controller.ts:451 |
| GET | `/api/v1/funding/applications/:id/items` | funding.view | sesión + política | sí | file_asset, funding_application, funding_application_item | — | sí | sí | apps/api/src/controllers/funding.controller.ts:501 |
| POST | `/api/v1/funding/applications/:id/items` | funding.manage | sesión + política | sí | funding_application, funding_application_item | — | sí | sí | apps/api/src/controllers/funding.controller.ts:485 |
| PATCH | `/api/v1/funding/applications/:id/items/:itemId` | funding.manage | sesión + política | sí | funding_application, funding_application_item | — | sí | sí | apps/api/src/controllers/funding.controller.ts:518 |
| GET | `/api/v1/funding/applications/:id/items/:itemId/document` | funding.view | sesión + política | sí | file_asset, funding_application, funding_application_item | — | sí | sí | apps/api/src/controllers/funding.controller.ts:571 |
| POST | `/api/v1/funding/applications/:id/items/:itemId/document` | funding.manage | sesión + política | sí | audit_event, file_asset, funding_application, funding_application_item | sí | sí | sí | apps/api/src/controllers/funding.controller.ts:552 |
| GET | `/api/v1/funding/applications/:id/parties` | funding.view | sesión + política | sí | funding_application, funding_application_party, organization | — | sí | sí | apps/api/src/controllers/funding.controller.ts:619 |
| POST | `/api/v1/funding/applications/:id/parties` | funding.manage | sesión + política | sí | funding_application, funding_application_party, organization | — | sí | sí | apps/api/src/controllers/funding.controller.ts:593 |
| DELETE | `/api/v1/funding/applications/:id/parties/:organizationId/:role` | funding.manage | sesión + política | sí | funding_application, funding_application_party | — | sí | sí | apps/api/src/controllers/funding.controller.ts:635 |
| GET | `/api/v1/funding/calls` | funding.view | sesión + política | sí | funding_call, funding_instrument, funding_source | — | sí | sí | apps/api/src/controllers/funding.controller.ts:353 |
| PATCH | `/api/v1/funding/calls/:id` | funding.manage | sesión + política | sí | audit_event, funding_call, funding_instrument, funding_source | sí | sí | sí | apps/api/src/controllers/funding.controller.ts:331 |
| POST | `/api/v1/funding/calls/:id/applications` | funding.manage | sesión + política | sí | audit_event, funding_application, funding_call, project | sí | sí | sí | apps/api/src/controllers/funding.controller.ts:424 |
| POST | `/api/v1/funding/calls/:id/prescreens` | funding.manage | sesión + política | sí | audit_event, funding_call, funding_prescreen, funding_prescreen_criterion | sí | sí | sí | apps/api/src/controllers/funding.controller.ts:384 |
| GET | `/api/v1/funding/instruments` | funding.view | sesión + política | sí | funding_instrument, funding_source | — | sí | sí | apps/api/src/controllers/funding.controller.ts:276 |
| PATCH | `/api/v1/funding/instruments/:id` | funding.manage | sesión + política | sí | audit_event, funding_instrument | sí | sí | sí | apps/api/src/controllers/funding.controller.ts:302 |
| POST | `/api/v1/funding/instruments/:id/calls` | funding.manage | sesión + política | sí | audit_event, funding_call, funding_instrument, funding_source | sí | sí | sí | apps/api/src/controllers/funding.controller.ts:317 |
| GET | `/api/v1/funding/prescreens` | funding.view | sesión + política | sí | funding_call, funding_prescreen | — | sí | sí | apps/api/src/controllers/funding.controller.ts:398 |
| GET | `/api/v1/funding/prescreens/:id/criteria` | funding.view | sesión + política | sí | funding_prescreen, funding_prescreen_criterion | — | sí | sí | apps/api/src/controllers/funding.controller.ts:413 |
| GET | `/api/v1/funding/sources` | funding.view | sesión + política | sí | funding_instrument, funding_source | — | sí | sí | apps/api/src/controllers/funding.controller.ts:242 |
| POST | `/api/v1/funding/sources` | funding.manage | sesión + política | sí | audit_event, funding_source | sí | sí | sí | apps/api/src/controllers/funding.controller.ts:252 |
| PATCH | `/api/v1/funding/sources/:id` | funding.manage | sesión + política | sí | audit_event, funding_source | sí | sí | sí | apps/api/src/controllers/funding.controller.ts:262 |
| POST | `/api/v1/funding/sources/:id/instruments` | funding.manage | sesión + política | sí | audit_event, funding_instrument, funding_source | sí | sí | sí | apps/api/src/controllers/funding.controller.ts:288 |
| GET | `/api/v1/health` | — | pública por diseño | sí | UNKNOWN | — | — | sí | apps/api/src/controllers/health.controller.ts:159 |
| GET | `/api/v1/health/live` | — | pública por diseño | sí | UNKNOWN | — | — | sí | apps/api/src/controllers/health.controller.ts:97 |
| GET | `/api/v1/health/ready` | — | pública por diseño | sí | UNKNOWN | — | — | sí | apps/api/src/controllers/health.controller.ts:102 |
| GET | `/api/v1/indicators/definitions` | indicator.view | sesión + política | sí | indicator_definition | — | sí | sí | apps/api/src/controllers/indicators-m10.controller.ts:59 |
| POST | `/api/v1/indicators/definitions/:code/actions/sign` | platform.admin | sesión + política | sí | authentication_identity, indicator_definition, person, vt_identity | — | — | sí | apps/api/src/controllers/indicators-m10.controller.ts:79 |
| GET | `/api/v1/indicators/definitions/:code/aggregate` | indicator.view | sesión + política | sí | indicator_definition, indicator_measurement, regional_observation | — | sí | sí | apps/api/src/controllers/indicators-m10.controller.ts:118 |
| GET | `/api/v1/indicators/definitions/:code/comparison` | regional.analytics.view | sesión + política | sí | indicator_definition, indicator_measurement, organization, regional_observation | — | sí | sí | apps/api/src/controllers/indicators-m10.controller.ts:143 |
| GET | `/api/v1/indicators/definitions/:code/series` | indicator.view | sesión + política | sí | indicator_definition, indicator_measurement, regional_observation | — | sí | sí | apps/api/src/controllers/indicators-m10.controller.ts:99 |
| POST | `/api/v1/indicators/measurements` | indicator.record | sesión + política | sí | indicator_definition, indicator_measurement | — | sí | sí | apps/api/src/controllers/indicators-m10.controller.ts:89 |
| GET | `/api/v1/indicators/snapshot` | need.view | sesión + política | sí | audit_event, authentication_identity, challenge, comuna, need, person, vt_identity | — | sí | sí | apps/api/src/controllers/indicators.controller.ts:16 |
| POST | `/api/v1/internships/applications/:id/actions/discard` | internship.manage | sesión + política | sí | internship_application, internship_assignment, internship_opportunity | — | sí | sí | apps/api/src/controllers/internships.controller.ts:203 |
| POST | `/api/v1/internships/applications/:id/actions/select` | internship.manage | sesión + política | sí | audit_event, internship_application, internship_opportunity | sí | sí | sí | apps/api/src/controllers/internships.controller.ts:192 |
| POST | `/api/v1/internships/applications/:id/assignment` | internship.manage | sesión + política | sí | audit_event, internship_application, internship_assignment, internship_opportunity | sí | sí | sí | apps/api/src/controllers/internships.controller.ts:221 |
| GET | `/api/v1/internships/assignments` | internship.view | sesión + política | sí | internship_application, internship_assignment, internship_opportunity, person | — | sí | sí | apps/api/src/controllers/internships.controller.ts:235 |
| POST | `/api/v1/internships/assignments/:id/actions/close` | internship.manage | sesión + política | sí | internship_assignment | — | — | sí | apps/api/src/controllers/internships.controller.ts:277 |
| GET | `/api/v1/internships/assignments/:id/checkpoints` | internship.view | sesión + política | sí | internship_assignment, internship_checkpoint | — | — | sí | apps/api/src/controllers/internships.controller.ts:261 |
| POST | `/api/v1/internships/assignments/:id/checkpoints` | internship.view | sesión + política | sí | internship_assignment, internship_checkpoint | — | — | sí | apps/api/src/controllers/internships.controller.ts:246 |
| GET | `/api/v1/internships/opportunities` | internship.view | sesión + política | sí | internship_opportunity, organization | — | sí | sí | apps/api/src/controllers/internships.controller.ts:115 |
| POST | `/api/v1/internships/opportunities` | internship.manage | sesión + política | sí | audit_event, internship_opportunity, organization | sí | sí | sí | apps/api/src/controllers/internships.controller.ts:97 |
| POST | `/api/v1/internships/opportunities/:id/actions/publish` | internship.manage | sesión + política | sí | audit_event, internship_opportunity, organization | sí | sí | sí | apps/api/src/controllers/internships.controller.ts:142 |
| GET | `/api/v1/internships/opportunities/:id/applications` | internship.view | sesión + política | sí | internship_application, internship_opportunity, organization, person | — | sí | sí | apps/api/src/controllers/internships.controller.ts:181 |
| POST | `/api/v1/internships/opportunities/:id/applications` | internship.apply | sesión + política | sí | internship_application, internship_opportunity, membership, organization, person, vt_identity | — | sí | sí | apps/api/src/controllers/internships.controller.ts:166 |
| GET | `/api/v1/knowledge/assets` | knowledge.view | sesión + política | sí | knowledge_asset, organization | — | sí | sí | apps/api/src/controllers/knowledge.controller.ts:88 |
| POST | `/api/v1/knowledge/assets` | knowledge.manage | sesión + política | sí | audit_event, knowledge_asset | sí | sí | sí | apps/api/src/controllers/knowledge.controller.ts:70 |
| GET | `/api/v1/knowledge/assets/:id` | knowledge.view | sesión + política | sí | knowledge_asset, organization | — | — | sí | apps/api/src/controllers/knowledge.controller.ts:117 |
| PATCH | `/api/v1/knowledge/assets/:id` | knowledge.manage | sesión + política | sí | knowledge_asset | — | — | sí | apps/api/src/controllers/knowledge.controller.ts:127 |
| POST | `/api/v1/knowledge/assets/:id/actions/publish` | knowledge.publish | sesión + política | sí | audit_event, knowledge_asset | sí | sí | sí | apps/api/src/controllers/knowledge.controller.ts:143 |
| POST | `/api/v1/knowledge/assets/:id/actions/retire` | knowledge.publish | sesión + política | sí | audit_event, knowledge_asset | sí | sí | sí | apps/api/src/controllers/knowledge.controller.ts:158 |
| GET | `/api/v1/knowledge/assets/:id/lessons` | knowledge.view | sesión + política | sí | knowledge_asset, knowledge_lesson | — | sí | sí | apps/api/src/controllers/knowledge.controller.ts:190 |
| POST | `/api/v1/knowledge/assets/:id/lessons` | knowledge.manage | sesión + política | sí | audit_event, knowledge_asset, knowledge_lesson | sí | sí | sí | apps/api/src/controllers/knowledge.controller.ts:176 |
| POST | `/api/v1/match-candidates/:id/actions/discard` | match.manage | sesión + política | sí | audit_event, collaboration_invitation, match_candidate | sí | sí | sí | apps/api/src/controllers/matching.controller.ts:227 |
| POST | `/api/v1/match-candidates/:id/actions/invite` | match.manage | sesión + política | sí | audit_event, capability, collaboration_invitation, match_candidate, organization | sí | sí | sí | apps/api/src/controllers/matching.controller.ts:245 |
| POST | `/api/v1/match-candidates/:id/actions/shortlist` | match.manage | sesión + política | sí | audit_event, capability, match_candidate, organization | sí | sí | sí | apps/api/src/controllers/matching.controller.ts:216 |
| POST | `/api/v1/meeting-agreements/:id/actions/close` | meeting.manage | sesión + política | sí | audit_event, meeting, meeting_agreement, meeting_participant, membership | sí | sí | sí | apps/api/src/controllers/meetings.controller.ts:222 |
| GET | `/api/v1/meetings` | meeting.view | sesión + política | sí | meeting, meeting_participant, membership | — | sí | — | apps/api/src/controllers/meetings.controller.ts:116 |
| POST | `/api/v1/meetings` | meeting.manage | sesión + política | sí | audit_event, meeting | sí | sí | — | apps/api/src/controllers/meetings.controller.ts:97 |
| GET | `/api/v1/meetings/:id/agreements` | meeting.view | sesión + política | sí | meeting, meeting_agreement, meeting_participant, membership | — | sí | sí | apps/api/src/controllers/meetings.controller.ts:181 |
| POST | `/api/v1/meetings/:id/agreements` | meeting.manage | sesión + política | sí | audit_event, meeting, meeting_agreement, meeting_participant, membership | sí | sí | sí | apps/api/src/controllers/meetings.controller.ts:167 |
| GET | `/api/v1/meetings/:id/minutes` | meeting.view | sesión + política | sí | meeting, meeting_minutes, meeting_participant, membership | — | sí | sí | apps/api/src/controllers/meetings.controller.ts:208 |
| POST | `/api/v1/meetings/:id/minutes` | meeting.manage | sesión + política | sí | audit_event, meeting, meeting_minutes, meeting_participant, membership | sí | sí | sí | apps/api/src/controllers/meetings.controller.ts:192 |
| GET | `/api/v1/meetings/:id/participants` | meeting.view | sesión + política | sí | meeting, meeting_participant, membership, organization, person, vt_identity | — | sí | sí | apps/api/src/controllers/meetings.controller.ts:156 |
| POST | `/api/v1/meetings/:id/participants` | meeting.manage | sesión + política | sí | meeting, meeting_participant, membership, organization, person, project_organization, vt_identity | — | sí | sí | apps/api/src/controllers/meetings.controller.ts:142 |
| GET | `/api/v1/mi-organizacion/datos` | organization.export | sesión + política | sí | audit_event | sí | — | sí | apps/api/src/controllers/portabilidad.controller.ts:43 |
| POST | `/api/v1/milestones/:id/actions/meet` | project.update | sesión + política | sí | audit_event, milestone, project | sí | sí | sí | apps/api/src/controllers/projects.controller.ts:384 |
| GET | `/api/v1/mis-datos-personales` | self.data.view | sesión + política | sí | auth_event, authentication_identity, capability, identity_link_request, internship_application, membership, organization, person, platform_admin, privacy_request, role_grant, session, training_enrollment, vt_identity, vt_session | — | — | sí | apps/api/src/controllers/datos-personales.controller.ts:63 |
| GET | `/api/v1/needs` | need.view | sesión + política | sí | comuna, need, organization, region | — | sí | sí | apps/api/src/controllers/needs.controller.ts:314 |
| POST | `/api/v1/needs` | need.create | sesión + política | sí | audit_event, comuna, field_origin, need, region | sí | sí | sí | apps/api/src/controllers/needs.controller.ts:374 |
| GET | `/api/v1/needs/:id` | need.view | sesión + política | sí | challenge, comuna, field_origin, need, organization, region, regional_observation | — | sí | sí | apps/api/src/controllers/needs.controller.ts:438 |
| PATCH | `/api/v1/needs/:id` | need.update | sesión + política | sí | audit_event, comuna, field_origin, need, region | sí | sí | sí | apps/api/src/controllers/needs.controller.ts:501 |
| POST | `/api/v1/needs/:id/actions/apply-suggestion` | need.update | sesión + política | sí | ai_suggestion, audit_event, comuna, field_origin, need, region | sí | sí | sí | apps/api/src/controllers/needs.controller.ts:769 |
| POST | `/api/v1/needs/:id/actions/convert` | need.convert | sesión + política | sí | audit_event, challenge, need | sí | sí | sí | apps/api/src/controllers/needs.controller.ts:881 |
| POST | `/api/v1/needs/:id/actions/structure-with-ai` | need.update | sesión + política | sí | ai_agent, ai_interaction, ai_suggestion, audit_event, comuna, file_asset, need, region | sí | sí | sí | apps/api/src/controllers/needs.controller.ts:543 |
| GET | `/api/v1/needs/:id/documents` | need.view | sesión + política | sí | authentication_identity, file_asset, need, person, vt_identity | — | sí | sí | apps/api/src/controllers/documents.controller.ts:165 |
| POST | `/api/v1/needs/:id/documents` | need.update | sesión + política | sí | audit_event, authentication_identity, file_asset, need, person, vt_identity | sí | — | sí | apps/api/src/controllers/documents.controller.ts:131 |
| GET | `/api/v1/needs/:id/documents/:docId/content` | need.view | sesión + política | sí | authentication_identity, file_asset, need, person, vt_identity | — | sí | sí | apps/api/src/controllers/documents.controller.ts:181 |
| GET | `/api/v1/needs/:id/suggestions` | need.update | sesión + política | sí | ai_suggestion, audit_event, comuna, need, region | — | sí | sí | apps/api/src/controllers/needs.controller.ts:745 |
| GET | `/api/v1/needs/ai/usage` | audit.view | sesión + política | sí | ai_agent, ai_interaction | — | — | sí | apps/api/src/controllers/needs.controller.ts:406 |
| GET | `/api/v1/network` | organization.view | sesión + política | sí | agreement, agreement_organization, comuna, organization, organization_cobertura, project, project_organization, region | — | sí | sí | apps/api/src/controllers/network.controller.ts:28 |
| GET | `/api/v1/network/by-region` | regional.analytics.view | sesión + política | sí | comuna, organization, region, regional_observation | — | sí | sí | apps/api/src/controllers/network.controller.ts:43 |
| GET | `/api/v1/organizations` | organization.view | sesión + política | sí | comuna, organization, organization_cobertura_comuna, region | — | sí | sí | apps/api/src/controllers/organizations.controller.ts:120 |
| GET | `/api/v1/organizations/:id` | organization.view | sesión + política | sí | comuna, organization, region | — | sí | sí | apps/api/src/controllers/organizations.controller.ts:354 |
| PATCH | `/api/v1/organizations/mine` | organization.manage | sesión + política | sí | audit_event, organization | sí | sí | sí | apps/api/src/controllers/organizations.controller.ts:426 |
| GET | `/api/v1/organizations/mine/cobertura` | organization.view | sesión + política | sí | organization_cobertura | — | sí | sí | apps/api/src/controllers/organizations.controller.ts:528 |
| PUT | `/api/v1/organizations/mine/cobertura` | organization.manage | sesión + política | sí | audit_event, comuna, organization_cobertura, region | sí | sí | sí | apps/api/src/controllers/organizations.controller.ts:549 |
| GET | `/api/v1/projects` | project.view | sesión + política | sí | project | — | sí | sí | apps/api/src/controllers/projects.controller.ts:131 |
| POST | `/api/v1/projects` | project.create | sesión + política | sí | audit_event, challenge, project | sí | sí | sí | apps/api/src/controllers/projects.controller.ts:108 |
| GET | `/api/v1/projects/:id` | project.view | sesión + política | sí | project | — | sí | sí | apps/api/src/controllers/projects.controller.ts:155 |
| POST | `/api/v1/projects/:id/actions/close` | project.update | sesión + política | sí | audit_event, project | sí | sí | sí | apps/api/src/controllers/projects.controller.ts:181 |
| GET | `/api/v1/projects/:id/candidate-members` | project.update | sesión + política | sí | membership, organization, person, project, project_organization, vt_identity | — | sí | sí | apps/api/src/controllers/projects.controller.ts:279 |
| GET | `/api/v1/projects/:id/deliverables` | project.view | sesión + política | sí | deliverable, project | — | sí | sí | apps/api/src/controllers/projects.controller.ts:337 |
| POST | `/api/v1/projects/:id/deliverables` | project.update | sesión + política | sí | audit_event, deliverable, project | sí | sí | sí | apps/api/src/controllers/projects.controller.ts:323 |
| GET | `/api/v1/projects/:id/members` | project.view | sesión + política | sí | membership, organization, person, project, project_member, vt_identity | — | sí | sí | apps/api/src/controllers/projects.controller.ts:262 |
| POST | `/api/v1/projects/:id/members` | project.update | sesión + política | sí | audit_event, membership, project, project_member, project_organization | sí | sí | sí | apps/api/src/controllers/projects.controller.ts:198 |
| GET | `/api/v1/projects/:id/milestones` | project.view | sesión + política | sí | milestone, project | — | sí | sí | apps/api/src/controllers/projects.controller.ts:313 |
| POST | `/api/v1/projects/:id/milestones` | project.update | sesión + política | sí | audit_event, milestone, project | sí | sí | sí | apps/api/src/controllers/projects.controller.ts:299 |
| GET | `/api/v1/projects/:id/organizations` | project.view | sesión + política | sí | organization, project, project_organization | — | sí | sí | apps/api/src/controllers/projects.controller.ts:245 |
| POST | `/api/v1/projects/:id/organizations` | project.update | sesión + política | sí | audit_event, organization, project, project_organization | sí | sí | sí | apps/api/src/controllers/projects.controller.ts:225 |
| GET | `/api/v1/projects/:id/risks` | project.view | sesión + política | sí | project, project_risk | — | sí | sí | apps/api/src/controllers/projects.controller.ts:363 |
| POST | `/api/v1/projects/:id/risks` | project.update | sesión + política | sí | audit_event, project, project_risk | sí | sí | sí | apps/api/src/controllers/projects.controller.ts:349 |
| PATCH | `/api/v1/projects/:id/status` | project.update | sesión + política | sí | audit_event, project | sí | sí | sí | apps/api/src/controllers/projects.controller.ts:164 |
| GET | `/api/v1/regional-observation/challenges` | regional.observe | sesión + política | sí | regional_observation | — | sí | sí | apps/api/src/controllers/regional-observation.controller.ts:36 |
| GET | `/api/v1/regional-observation/challenges/:id` | regional.observe | sesión + política | sí | regional_observation | — | sí | sí | apps/api/src/controllers/regional-observation.controller.ts:44 |
| PATCH | `/api/v1/risks/:id/status` | project.update | sesión + política | sí | audit_event, project, project_risk | sí | sí | sí | apps/api/src/controllers/projects.controller.ts:417 |
| GET | `/api/v1/search` | need.view | sesión + política | sí | agreement, capability, challenge, internship_opportunity, knowledge_asset, need, organization, project, training_offer | — | sí | sí | apps/api/src/controllers/busqueda.controller.ts:31 |
| GET | `/api/v1/session` | — | pública por diseño | sí | authentication_identity, membership, organization, person, vt_identity | — | sí | sí | apps/api/src/controllers/session.controller.ts:25 |
| GET | `/api/v1/territorio/comunas` | organization.view | sesión + política | sí | comuna, region | — | sí | sí | apps/api/src/controllers/territorio.controller.ts:46 |
| GET | `/api/v1/territorio/regiones` | organization.view | sesión + política | sí | region | — | sí | sí | apps/api/src/controllers/territorio.controller.ts:38 |
| POST | `/api/v1/test/session` | — | sólo pruebas | no | authentication_identity, vt_session | — | — | sí | apps/api/src/controllers/test-session.controller.ts:87 |
| GET | `/api/v1/training/clusters` | training.view | sesión + política | sí | training_gap_cluster, training_gap_cluster_member | — | sí | sí | apps/api/src/controllers/training.controller.ts:174 |
| POST | `/api/v1/training/clusters` | training.manage | sesión + política | sí | audit_event, training_gap_cluster | sí | sí | sí | apps/api/src/controllers/training.controller.ts:163 |
| GET | `/api/v1/training/clusters/:id/members` | training.view | sesión + política | sí | organization, training_gap, training_gap_cluster, training_gap_cluster_member | — | sí | sí | apps/api/src/controllers/training.controller.ts:203 |
| POST | `/api/v1/training/clusters/:id/members` | training.manage | sesión + política | sí | audit_event, training_gap, training_gap_cluster, training_gap_cluster_member | sí | sí | sí | apps/api/src/controllers/training.controller.ts:184 |
| DELETE | `/api/v1/training/clusters/:id/members/:gapId` | training.manage | sesión + política | sí | audit_event, training_gap_cluster, training_gap_cluster_member | sí | sí | sí | apps/api/src/controllers/training.controller.ts:213 |
| POST | `/api/v1/training/enrollments/:id/actions/complete` | training.manage | sesión + política | sí | audit_event, training_enrollment | sí | sí | sí | apps/api/src/controllers/training.controller.ts:322 |
| GET | `/api/v1/training/gaps` | training.view | sesión + política | sí | organization, training_gap | — | sí | sí | apps/api/src/controllers/training.controller.ts:106 |
| POST | `/api/v1/training/gaps` | training.manage | sesión + política | sí | audit_event, training_gap | sí | sí | sí | apps/api/src/controllers/training.controller.ts:89 |
| POST | `/api/v1/training/gaps/:id/actions/share` | training.manage | sesión + política | sí | audit_event, training_gap | sí | sí | sí | apps/api/src/controllers/training.controller.ts:133 |
| POST | `/api/v1/training/gaps/:id/actions/withdraw` | training.manage | sesión + política | sí | audit_event, training_gap, training_gap_cluster_member | sí | sí | sí | apps/api/src/controllers/training.controller.ts:150 |
| GET | `/api/v1/training/offers` | training.view | sesión + política | sí | organization, training_offer | — | sí | sí | apps/api/src/controllers/training.controller.ts:245 |
| POST | `/api/v1/training/offers` | training.manage | sesión + política | sí | audit_event, training_offer | sí | sí | sí | apps/api/src/controllers/training.controller.ts:228 |
| POST | `/api/v1/training/offers/:id/actions/publish` | training.manage | sesión + política | sí | audit_event, training_offer | sí | sí | sí | apps/api/src/controllers/training.controller.ts:270 |
| GET | `/api/v1/training/offers/:id/enrollments` | training.view | sesión + política | sí | training_enrollment, training_offer | — | sí | sí | apps/api/src/controllers/training.controller.ts:311 |
| POST | `/api/v1/training/offers/:id/enrollments` | training.manage | sesión + política | sí | audit_event, training_enrollment, training_offer | sí | sí | sí | apps/api/src/controllers/training.controller.ts:297 |
| POST | `/api/v1/training/offers/:id/gaps` | training.manage | sesión + política | sí | audit_event, training_gap, training_offer, training_offer_gap | sí | sí | sí | apps/api/src/controllers/training.controller.ts:280 |
| GET | `/api/v1/units` | unit.view | sesión + política | sí | unit | — | sí | — | apps/api/src/controllers/units.controller.ts:37 |
| POST | `/api/v1/units` | unit.manage | sesión + política | sí | audit_event, unit | sí | sí | — | apps/api/src/controllers/units.controller.ts:47 |
| POST | `/api/v1/units/:id/actions/deactivate` | unit.manage | sesión + política | sí | audit_event, unit | sí | sí | sí | apps/api/src/controllers/units.controller.ts:60 |
| GET | `/api/v1/work-queue` | need.view | sesión + política | sí | agreement, challenge, collaboration_invitation, meeting_agreement, organization, project | — | sí | sí | apps/api/src/controllers/bandeja.controller.ts:74 |

## API — rutas por política

| política | rutas | GET | escritura | rutas |
|---|---|---|---|---|
| (sin política: pública por diseño) | 12 | 10 | 2 | GET /auth/callback<br>GET /auth/login<br>GET /auth/logout<br>POST /auth/logout<br>GET /auth/providers<br>GET /auth/status<br>GET /contexts<br>POST /contexts/actions/activate<br>GET /health<br>GET /health/live<br>GET /health/ready<br>GET /session |
| (sin política: sólo pruebas) | 1 | 0 | 1 | POST /test/session |
| agreement.manage | 8 | 0 | 8 | POST /agreements<br>POST /agreements/:id/actions/activate<br>POST /agreements/:id/actions/terminate<br>POST /agreements/:id/documents<br>POST /agreements/:id/organizations<br>DELETE /agreements/:id/organizations/:organizationId<br>POST /agreements/:id/projects<br>DELETE /agreements/:id/projects/:projectId |
| agreement.view | 6 | 6 | 0 | GET /agreements<br>GET /agreements/:id/documents<br>GET /agreements/:id/documents/:docId/content<br>GET /agreements/:id/organizations<br>GET /agreements/:id/projects<br>GET /agreements/expiring |
| audit.view | 4 | 4 | 0 | GET /audit/:subjectType/:subjectId<br>GET /audit/:subjectType/:subjectId/times<br>GET /audit/exports<br>GET /needs/ai/usage |
| capability.create | 1 | 0 | 1 | POST /capabilities |
| capability.update | 3 | 0 | 3 | PATCH /capabilities/:id<br>PATCH /capabilities/:id/validation<br>PATCH /capabilities/:id/visibility |
| capability.view | 3 | 3 | 0 | GET /capabilities<br>GET /capabilities/:id<br>GET /capability-taxonomy |
| challenge.create | 8 | 0 | 8 | POST /challenges<br>PATCH /challenges/:id<br>POST /challenges/:id/actions/close<br>POST /challenges/:id/actions/send-to-matching<br>POST /challenges/:id/actions/submit<br>PATCH /challenges/:id/priority<br>POST /challenges/:id/taxonomies<br>DELETE /challenges/:id/taxonomies/:taxonomyId |
| challenge.export | 1 | 1 | 0 | GET /exports/challenges.csv |
| challenge.review | 1 | 0 | 1 | POST /challenges/:id/actions/review |
| challenge.view | 3 | 3 | 0 | GET /challenges<br>GET /challenges/:id<br>GET /challenges/:id/taxonomies |
| funding.manage | 15 | 0 | 15 | POST /funding/applications/:id/actions/record-result<br>POST /funding/applications/:id/actions/submit<br>POST /funding/applications/:id/items<br>PATCH /funding/applications/:id/items/:itemId<br>POST /funding/applications/:id/items/:itemId/document<br>POST /funding/applications/:id/parties<br>DELETE /funding/applications/:id/parties/:organizationId/:role<br>PATCH /funding/calls/:id<br>POST /funding/calls/:id/applications<br>POST /funding/calls/:id/prescreens<br>PATCH /funding/instruments/:id<br>POST /funding/instruments/:id/calls<br>POST /funding/sources<br>PATCH /funding/sources/:id<br>POST /funding/sources/:id/instruments |
| funding.view | 9 | 9 | 0 | GET /funding/applications<br>GET /funding/applications/:id/items<br>GET /funding/applications/:id/items/:itemId/document<br>GET /funding/applications/:id/parties<br>GET /funding/calls<br>GET /funding/instruments<br>GET /funding/prescreens<br>GET /funding/prescreens/:id/criteria<br>GET /funding/sources |
| indicator.record | 1 | 0 | 1 | POST /indicators/measurements |
| indicator.view | 3 | 3 | 0 | GET /indicators/definitions<br>GET /indicators/definitions/:code/aggregate<br>GET /indicators/definitions/:code/series |
| internship.apply | 1 | 0 | 1 | POST /internships/opportunities/:id/applications |
| internship.manage | 6 | 0 | 6 | POST /internships/applications/:id/actions/discard<br>POST /internships/applications/:id/actions/select<br>POST /internships/applications/:id/assignment<br>POST /internships/assignments/:id/actions/close<br>POST /internships/opportunities<br>POST /internships/opportunities/:id/actions/publish |
| internship.view | 5 | 4 | 1 | GET /internships/assignments<br>GET /internships/assignments/:id/checkpoints<br>POST /internships/assignments/:id/checkpoints<br>GET /internships/opportunities<br>GET /internships/opportunities/:id/applications |
| knowledge.manage | 3 | 0 | 3 | POST /knowledge/assets<br>PATCH /knowledge/assets/:id<br>POST /knowledge/assets/:id/lessons |
| knowledge.publish | 2 | 0 | 2 | POST /knowledge/assets/:id/actions/publish<br>POST /knowledge/assets/:id/actions/retire |
| knowledge.view | 3 | 3 | 0 | GET /knowledge/assets<br>GET /knowledge/assets/:id<br>GET /knowledge/assets/:id/lessons |
| match.manage | 7 | 1 | 6 | POST /challenges/:id/candidates<br>POST /challenges/:id/collaboration-invitations/actions/expire-overdue<br>GET /challenges/:id/compatible-capabilities<br>POST /collaboration-invitations/actions/expire-overdue<br>POST /match-candidates/:id/actions/discard<br>POST /match-candidates/:id/actions/invite<br>POST /match-candidates/:id/actions/shortlist |
| match.respond | 1 | 0 | 1 | POST /collaboration-invitations/:id/actions/respond |
| match.view | 1 | 1 | 0 | GET /challenges/:id/candidates |
| meeting.manage | 5 | 0 | 5 | POST /meeting-agreements/:id/actions/close<br>POST /meetings<br>POST /meetings/:id/agreements<br>POST /meetings/:id/minutes<br>POST /meetings/:id/participants |
| meeting.view | 4 | 4 | 0 | GET /meetings<br>GET /meetings/:id/agreements<br>GET /meetings/:id/minutes<br>GET /meetings/:id/participants |
| membership.manage | 10 | 3 | 7 | POST /admin/memberships<br>POST /admin/memberships/:id/actions/reactivate<br>POST /admin/memberships/:id/actions/replace<br>POST /admin/memberships/:id/actions/revoke<br>PATCH /admin/memberships/:id/role<br>GET /admin/memberships/invitations<br>POST /admin/memberships/invitations<br>DELETE /admin/memberships/invitations/:id<br>GET /admin/memberships/substitutions<br>GET /admin/persons |
| membership.view | 1 | 1 | 0 | GET /admin/memberships |
| need.convert | 1 | 0 | 1 | POST /needs/:id/actions/convert |
| need.create | 1 | 0 | 1 | POST /needs |
| need.export | 1 | 1 | 0 | GET /exports/needs.csv |
| need.update | 5 | 1 | 4 | PATCH /needs/:id<br>POST /needs/:id/actions/apply-suggestion<br>POST /needs/:id/actions/structure-with-ai<br>POST /needs/:id/documents<br>GET /needs/:id/suggestions |
| need.view | 7 | 7 | 0 | GET /indicators/snapshot<br>GET /needs<br>GET /needs/:id<br>GET /needs/:id/documents<br>GET /needs/:id/documents/:docId/content<br>GET /search<br>GET /work-queue |
| organization.export | 1 | 1 | 0 | GET /mi-organizacion/datos |
| organization.manage | 2 | 0 | 2 | PATCH /organizations/mine<br>PUT /organizations/mine/cobertura |
| organization.view | 6 | 6 | 0 | GET /network<br>GET /organizations<br>GET /organizations/:id<br>GET /organizations/mine/cobertura<br>GET /territorio/comunas<br>GET /territorio/regiones |
| platform.admin | 24 | 9 | 15 | GET /admin/incidents<br>POST /admin/incidents<br>POST /admin/incidents/:id/actions/decide-notification<br>POST /admin/incidents/:id/actions/set-status<br>GET /admin/memberships/audit<br>GET /admin/metrics<br>GET /admin/organizations<br>POST /admin/organizations<br>GET /admin/organizations/:id<br>PATCH /admin/organizations/:id<br>POST /admin/organizations/:id/actions/act-as<br>GET /admin/organizations/:id/regional-observation<br>POST /admin/organizations/:id/regional-observation<br>POST /admin/organizations/:id/regional-observation/actions/revoke<br>GET /admin/organizations/audit<br>POST /admin/organizations/import<br>POST /admin/persons/:id/actions/assign-organization<br>POST /admin/persons/:id/actions/deactivate<br>POST /admin/persons/:id/actions/reactivate<br>GET /admin/persons/directory<br>GET /admin/security<br>POST /capability-taxonomy<br>PATCH /capability-taxonomy/:id/parent<br>POST /indicators/definitions/:code/actions/sign |
| project.create | 1 | 0 | 1 | POST /projects |
| project.update | 11 | 1 | 10 | POST /deliverables/:id/actions/deliver<br>POST /milestones/:id/actions/meet<br>POST /projects/:id/actions/close<br>GET /projects/:id/candidate-members<br>POST /projects/:id/deliverables<br>POST /projects/:id/members<br>POST /projects/:id/milestones<br>POST /projects/:id/organizations<br>POST /projects/:id/risks<br>PATCH /projects/:id/status<br>PATCH /risks/:id/status |
| project.view | 7 | 7 | 0 | GET /projects<br>GET /projects/:id<br>GET /projects/:id/deliverables<br>GET /projects/:id/members<br>GET /projects/:id/milestones<br>GET /projects/:id/organizations<br>GET /projects/:id/risks |
| regional.analytics.view | 2 | 2 | 0 | GET /indicators/definitions/:code/comparison<br>GET /network/by-region |
| regional.observe | 2 | 2 | 0 | GET /regional-observation/challenges<br>GET /regional-observation/challenges/:id |
| self.data.view | 1 | 1 | 0 | GET /mis-datos-personales |
| training.manage | 11 | 0 | 11 | POST /training/clusters<br>POST /training/clusters/:id/members<br>DELETE /training/clusters/:id/members/:gapId<br>POST /training/enrollments/:id/actions/complete<br>POST /training/gaps<br>POST /training/gaps/:id/actions/share<br>POST /training/gaps/:id/actions/withdraw<br>POST /training/offers<br>POST /training/offers/:id/actions/publish<br>POST /training/offers/:id/enrollments<br>POST /training/offers/:id/gaps |
| training.view | 5 | 5 | 0 | GET /training/clusters<br>GET /training/clusters/:id/members<br>GET /training/gaps<br>GET /training/offers<br>GET /training/offers/:id/enrollments |
| unit.manage | 2 | 0 | 2 | POST /units<br>POST /units/:id/actions/deactivate |
| unit.view | 1 | 1 | 0 | GET /units |

## API — rutas duplicadas (mismo método y ruta)

Ninguna.

## API — en OpenAPI y sin implementación

Ninguna.

## BD — tablas

| tabla | PK | cols | organization_id | RLS | FORCE | políticas | clasificación | grants vt_app_runtime | endpoints que la tocan |
|---|---|---|---|---|---|---|---|---|---|
| agreement | id | 15 | sí | sí | sí | 1 | aislada por vt_current_org() | INSERT,SELECT,UPDATE | 17 |
| agreement_organization | agreement_id,organization_id | 4 | sí | sí | sí | 1 | aislada vía padre (agreement) | DELETE,INSERT,SELECT,UPDATE | 4 |
| agreement_project | agreement_id,project_id | 3 | — | sí | sí | 4 | aislada por vt_current_org() | DELETE,INSERT,SELECT | 3 |
| ai_agent | code | 9 | — | — | — | 0 | sin discriminador ni RLS | SELECT | 2 |
| ai_interaction | id | 16 | sí | sí | sí | 1 | aislada por vt_current_org() | INSERT,SELECT | 2 |
| ai_suggestion | id | 8 | sí | sí | sí | 1 | aislada por vt_current_org() | DELETE,INSERT,SELECT,UPDATE | 3 |
| audit_event | id | 10 | sí | sí | sí | 2 | aislada por vt_current_org() | INSERT,SELECT | 102 |
| auth_event | id | 8 | — | — | — | 0 | sin discriminador ni RLS | INSERT,SELECT | 3 |
| auth_transaction | state_hash | 8 | — | — | — | 0 | sin discriminador ni RLS | DELETE,INSERT,SELECT,UPDATE | 2 |
| authentication_identity | id | 9 | — | — | — | 0 | sin discriminador ni RLS | INSERT,SELECT,UPDATE | 41 |
| capability | id | 18 | sí | sí | sí | 2 | aislada por vt_current_org() | INSERT,SELECT,UPDATE | 15 |
| capability_taxonomy | id | 5 | — | sí | sí | 4 | RLS con condición distinta de vt_current_org() | INSERT,SELECT,UPDATE | 14 |
| challenge | id | 24 | sí | sí | sí | 5 | aislada por vt_current_org() | INSERT,SELECT,UPDATE | 25 |
| challenge_taxonomy | challenge_id,taxonomy_id | 5 | sí | sí | sí | 2 | aislada por vt_current_org() | DELETE,INSERT,SELECT | 4 |
| collaboration_invitation | id | 16 | sí | sí | sí | 9 | aislada por vt_current_org() | INSERT,SELECT,UPDATE | 16 |
| comuna | cut | 3 | — | — | — | 0 | sin discriminador ni RLS | SELECT | 19 |
| deliverable | id | 9 | sí | sí | sí | 1 | aislada por vt_current_org() | INSERT,SELECT,UPDATE | 3 |
| field_origin | organization_id,subject_type,subject_id,field | 7 | sí | sí | sí | 1 | aislada por vt_current_org() | INSERT,SELECT,UPDATE | 4 |
| file_asset | id | 11 | sí | sí | sí | 3 | aislada por vt_current_org() | INSERT,SELECT | 11 |
| funding_application | id | 14 | sí | sí | sí | 1 | aislada por vt_current_org() | INSERT,SELECT,UPDATE | 12 |
| funding_application_item | id | 8 | — | sí | sí | 1 | aislada vía padre (funding_application) | INSERT,SELECT,UPDATE | 5 |
| funding_application_party | application_id,organization_id,role | 4 | sí | sí | sí | 4 | aislada por vt_current_org() | DELETE,INSERT,SELECT | 3 |
| funding_call | id | 11 | — | sí | sí | 4 | RLS con condición distinta de vt_current_org() | INSERT,SELECT,UPDATE | 7 |
| funding_instrument | id | 8 | — | sí | sí | 4 | RLS con condición distinta de vt_current_org() | INSERT,SELECT,UPDATE | 8 |
| funding_prescreen | id | 10 | sí | sí | sí | 1 | aislada por vt_current_org() | INSERT,SELECT | 3 |
| funding_prescreen_criterion | id | 5 | — | sí | sí | 1 | aislada vía padre (funding_prescreen) | INSERT,SELECT | 2 |
| funding_source | id | 7 | — | sí | sí | 4 | RLS con condición distinta de vt_current_org() | INSERT,SELECT,UPDATE | 8 |
| idempotency_record | organization_id,endpoint,key | 8 | sí | sí | sí | 1 | aislada por vt_current_org() | DELETE,INSERT,SELECT,UPDATE | 0 |
| identity_link_request | id | 12 | — | — | — | 0 | sin discriminador ni RLS | INSERT,SELECT,UPDATE | 1 |
| indicator_definition | id | 17 | — | sí | sí | 4 | RLS con condición distinta de vt_current_org() | INSERT,SELECT,UPDATE | 6 |
| indicator_measurement | id | 13 | sí | sí | sí | 3 | aislada por vt_current_org() | INSERT,SELECT,UPDATE | 4 |
| internship_application | id | 13 | — | sí | sí | 1 | aislada por vt_current_org() | INSERT,SELECT,UPDATE | 7 |
| internship_assignment | id | 10 | — | sí | sí | 1 | aislada vía padre (internship_application) | INSERT,SELECT,UPDATE | 6 |
| internship_checkpoint | id | 8 | — | sí | sí | 1 | aislada vía padre (internship_assignment) | INSERT,SELECT | 2 |
| internship_opportunity | id | 16 | sí | sí | sí | 2 | aislada por vt_current_org() | INSERT,SELECT,UPDATE | 10 |
| internship_requirement | id | 4 | — | sí | sí | 1 | aislada por vt_current_org() | DELETE,INSERT,SELECT | 0 |
| knowledge_asset | id | 20 | sí | sí | sí | 2 | aislada por vt_current_org() | INSERT,SELECT | 9 |
| knowledge_lesson | id | 6 | — | sí | sí | 1 | aislada por vt_current_org() | INSERT,SELECT | 2 |
| match_candidate | id | 16 | sí | sí | sí | 8 | aislada por vt_current_org() | INSERT,SELECT,UPDATE | 6 |
| meeting | id | 12 | sí | sí | sí | 1 | aislada por vt_current_org() | INSERT,SELECT,UPDATE | 9 |
| meeting_agreement | id | 12 | sí | sí | sí | 1 | aislada por vt_current_org() | INSERT,SELECT,UPDATE | 4 |
| meeting_minutes | id | 6 | — | sí | sí | 1 | aislada vía padre (meeting) | INSERT,SELECT | 2 |
| meeting_participant | id | 7 | — | sí | sí | 1 | aislada vía padre (meeting) | INSERT,SELECT,UPDATE | 8 |
| membership | id | 9 | sí | sí | sí | 7 | aislada por vt_current_org() | INSERT,SELECT,UPDATE | 30 |
| membership_pendiente | id | 8 | sí | — | — | 0 | DISCRIMINADOR SIN RLS | DELETE,INSERT,SELECT,UPDATE | 6 |
| membership_substitution | id | 9 | sí | sí | sí | 1 | aislada por vt_current_org() | INSERT,SELECT | 2 |
| milestone | id | 7 | sí | sí | sí | 1 | aislada por vt_current_org() | INSERT,SELECT,UPDATE | 3 |
| need | id | 14 | sí | sí | sí | 5 | aislada por vt_current_org() | SELECT | 21 |
| organization | id | 13 | — | — | — | 0 | sin discriminador ni RLS | SELECT | 73 |
| organization_cobertura |  | 4 | sí | sí | sí | 3 | aislada por vt_current_org() | DELETE,INSERT,SELECT | 4 |
| person | id | 4 | — | — | — | 0 | sin discriminador ni RLS | INSERT,SELECT,UPDATE | 56 |
| platform_admin | vt_identity_id | 4 | — | — | — | 0 | sin discriminador ni RLS | SELECT | 3 |
| platform_admin_pendiente | email | 5 | — | — | — | 0 | sin discriminador ni RLS | SELECT | 1 |
| privacy_request | id | 11 | — | — | — | 0 | sin discriminador ni RLS | INSERT,SELECT | 1 |
| project | id | 14 | sí | sí | sí | 1 | aislada por vt_current_org() | INSERT,SELECT,UPDATE | 26 |
| project_member | project_id,membership_id | 4 | — | sí | sí | 4 | aislada por vt_current_org() | INSERT,SELECT,UPDATE | 2 |
| project_organization | project_id,organization_id | 4 | sí | sí | sí | 4 | aislada por vt_current_org() | INSERT,SELECT,UPDATE | 6 |
| project_risk | id | 9 | sí | sí | sí | 1 | aislada por vt_current_org() | INSERT,SELECT,UPDATE | 3 |
| rate_limit_counter | bucket,subject,window_start | 4 | — | — | — | 0 | sin discriminador ni RLS | DELETE,INSERT,SELECT,UPDATE | 0 |
| region | codigo | 4 | — | — | — | 0 | sin discriminador ni RLS | SELECT | 16 |
| regional_observation | id | 7 | — | sí | sí | 4 | aislada por vt_current_org() | INSERT,SELECT | 8 |
| role_grant | id | 12 | — | — | — | 0 | sin discriminador ni RLS | INSERT,SELECT,UPDATE | 2 |
| schema_migration | nombre | 3 | — | — | — | 0 | sin discriminador ni RLS |  | 0 |
| security_incident | id | 19 | — | sí | sí | 4 | RLS con condición distinta de vt_current_org() | INSERT,SELECT,UPDATE | 4 |
| session | sid | 8 | sí | — | — | 0 | DISCRIMINADOR SIN RLS | DELETE,INSERT,SELECT,UPDATE | 1 |
| training_enrollment | id | 12 | sí | sí | sí | 1 | aislada por vt_current_org() | INSERT,SELECT,UPDATE | 4 |
| training_gap | id | 15 | sí | sí | sí | 2 | aislada por vt_current_org() | INSERT,SELECT,UPDATE | 7 |
| training_gap_cluster | id | 6 | sí | sí | sí | 1 | aislada por vt_current_org() | INSERT,SELECT,UPDATE | 5 |
| training_gap_cluster_member | cluster_id,gap_id | 4 | — | sí | sí | 3 | aislada por vt_current_org() | DELETE,INSERT,SELECT | 5 |
| training_offer | id | 15 | sí | sí | sí | 2 | aislada por vt_current_org() | INSERT,SELECT,UPDATE | 7 |
| training_offer_gap | offer_id,gap_id | 3 | — | sí | sí | 1 | aislada por vt_current_org() | DELETE,INSERT,SELECT | 1 |
| unit | id | 8 | sí | sí | sí | 1 | aislada por vt_current_org() | INSERT,SELECT,UPDATE | 4 |
| vt_identity | id | 3 | — | — | — | 0 | sin discriminador ni RLS | INSERT,SELECT | 49 |
| vt_session | id | 12 | sí | — | — | 0 | DISCRIMINADOR SIN RLS | INSERT,SELECT,UPDATE | 8 |

## BD — claves foráneas

| desde | columna | hacia | nulable | UNIQUE | ON DELETE | cardinalidad |
|---|---|---|---|---|---|---|
| agreement | created_by | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| agreement | organization_id | organization | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| agreement_organization | agreement_id | agreement | no | no | CASCADE | 1..N : 1 (hijo obligatorio) |
| agreement_organization | organization_id | organization | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| agreement_project | agreement_id | agreement | no | no | CASCADE | 1..N : 1 (hijo obligatorio) |
| agreement_project | project_id | project | no | no | CASCADE | 1..N : 1 (hijo obligatorio) |
| ai_interaction | agent_code | ai_agent | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| ai_interaction | organization_id | organization | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| ai_interaction | requested_by | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| ai_suggestion | need_id,organization_id | need | no | no | CASCADE | 1..N : 1 (hijo obligatorio) |
| audit_event | actor_identity | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| audit_event | organization_id | organization | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| auth_event | actor_identity | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| auth_event | vt_identity_id | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| authentication_identity | vt_identity_id | vt_identity | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| capability | created_by | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| capability | last_edited_by | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| capability | organization_id | organization | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| capability | subject_person_id | person | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| capability | taxonomy_id | capability_taxonomy | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| capability | validated_by | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| capability_taxonomy | parent_id | capability_taxonomy | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| challenge | closed_by | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| challenge | created_by | vt_identity | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| challenge | need_id | need | sí | sí | NO ACTION | 0..1 : 1 (1:1 opcional) |
| challenge | need_id,organization_id | need | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| challenge | organization_id | organization | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| challenge | reviewed_by | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| challenge_taxonomy | added_by | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| challenge_taxonomy | challenge_id,organization_id | challenge | no | no | CASCADE | 1..N : 1 (hijo obligatorio) |
| challenge_taxonomy | organization_id | organization | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| challenge_taxonomy | taxonomy_id | capability_taxonomy | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| collaboration_invitation | candidate_id,candidate_invitable | match_candidate | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| collaboration_invitation | capability_id | capability | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| collaboration_invitation | challenge_id,organization_id | challenge | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| collaboration_invitation | invited_organization_id | organization | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| collaboration_invitation | organization_id | organization | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| collaboration_invitation | responded_by | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| collaboration_invitation | sent_by | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| comuna | region_codigo | region | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| deliverable | evidence_file_id | file_asset | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| deliverable | evidence_file_id,organization_id | file_asset | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| deliverable | project_id,organization_id | project | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| deliverable | organization_id | organization | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| deliverable | project_id | project | no | no | CASCADE | 1..N : 1 (hijo obligatorio) |
| field_origin | decided_by | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| field_origin | organization_id | organization | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| file_asset | need_id | need | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| file_asset | need_id,organization_id | need | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| file_asset | organization_id | organization | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| file_asset | uploaded_by | vt_identity | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| funding_application | call_id | funding_call | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| funding_application | created_by | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| funding_application | organization_id | organization | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| funding_application | project_id | project | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| funding_application | project_id,organization_id | project | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| funding_application_item | application_id | funding_application | no | no | CASCADE | 1..N : 1 (hijo obligatorio) |
| funding_application_item | file_id | file_asset | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| funding_application_party | application_id | funding_application | no | no | CASCADE | 1..N : 1 (hijo obligatorio) |
| funding_application_party | organization_id | organization | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| funding_call | instrument_id | funding_instrument | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| funding_call | verified_by | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| funding_instrument | source_id | funding_source | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| funding_instrument | verified_by | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| funding_prescreen | call_id | funding_call | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| funding_prescreen | created_by | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| funding_prescreen | organization_id | organization | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| funding_prescreen_criterion | prescreen_id | funding_prescreen | no | no | CASCADE | 1..N : 1 (hijo obligatorio) |
| funding_source | verified_by | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| idempotency_record | organization_id | organization | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| identity_link_request | candidate_vt_identity_id | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| identity_link_request | resolved_by | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| indicator_definition | signed_by | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| indicator_measurement | created_by | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| indicator_measurement | definition_id,scope_level | indicator_definition | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| indicator_measurement | organization_id | organization | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| internship_application | applicant_organization_id | organization | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| internship_application | applicant_person_id | person | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| internship_application | opportunity_id | internship_opportunity | no | no | CASCADE | 1..N : 1 (hijo obligatorio) |
| internship_application | registered_by | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| internship_application | selected_by | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| internship_assignment | application_id,application_assignable | internship_application | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| internship_assignment | tutor_membership_id | membership | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| internship_checkpoint | assignment_id | internship_assignment | no | no | CASCADE | 1..N : 1 (hijo obligatorio) |
| internship_checkpoint | author | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| internship_opportunity | created_by | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| internship_opportunity | organization_id | organization | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| internship_requirement | opportunity_id | internship_opportunity | no | no | CASCADE | 1..N : 1 (hijo obligatorio) |
| knowledge_asset | created_by | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| knowledge_asset | organization_id | organization | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| knowledge_asset | published_by | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| knowledge_lesson | asset_id | knowledge_asset | no | no | CASCADE | 1..N : 1 (hijo obligatorio) |
| knowledge_lesson | recorded_by | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| match_candidate | capability_id | capability | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| match_candidate | challenge_id | challenge | no | no | CASCADE | 1..N : 1 (hijo obligatorio) |
| match_candidate | created_by | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| match_candidate | challenge_id,organization_id | challenge | no | no | CASCADE | 1..N : 1 (hijo obligatorio) |
| match_candidate | challenge_id,desafio_en_matching | challenge | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| match_candidate | organization_id | organization | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| match_candidate | shortlisted_by | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| meeting | created_by | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| meeting | organization_id | organization | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| meeting_agreement | assignee_membership_id | membership | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| meeting_agreement | created_by | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| meeting_agreement | meeting_id | meeting | no | no | CASCADE | 1..N : 1 (hijo obligatorio) |
| meeting_agreement | organization_id | organization | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| meeting_minutes | author | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| meeting_minutes | meeting_id | meeting | no | no | CASCADE | 1..N : 1 (hijo obligatorio) |
| meeting_participant | meeting_id | meeting | no | no | CASCADE | 1..N : 1 (hijo obligatorio) |
| meeting_participant | membership_id | membership | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| membership | last_organization_id | organization | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| membership | organization_id | organization | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| membership | vt_identity_id | vt_identity | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| membership_pendiente | concedida_a | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| membership_pendiente | invitada_por | vt_identity | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| membership_pendiente | organization_id | organization | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| membership_substitution | organization_id | organization | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| membership_substitution | performed_by | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| membership_substitution | outgoing_membership_id,organization_id,role | membership | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| membership_substitution | successor_membership_id,organization_id,role | membership | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| milestone | project_id,organization_id | project | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| milestone | organization_id | organization | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| milestone | project_id | project | no | no | CASCADE | 1..N : 1 (hijo obligatorio) |
| need | commune_cut | comuna | sí | no | SET NULL | 0..N : 0..1 (hijo opcional) |
| need | created_by | vt_identity | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| need | organization_id | organization | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| organization | comuna_cut | comuna | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| organization_cobertura | comuna_cut | comuna | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| organization_cobertura | organization_id | organization | no | no | CASCADE | 1..N : 1 (hijo obligatorio) |
| organization_cobertura | region_codigo | region | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| platform_admin | granted_by | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| platform_admin | vt_identity_id | vt_identity | no | sí | NO ACTION | 1 : 1 |
| platform_admin_pendiente | concedida_a | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| platform_admin_pendiente | registrada_por | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| privacy_request | vt_identity_id | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| project | challenge_id | challenge | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| project | created_by | vt_identity | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| project | organization_id | organization | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| project_member | membership_id | membership | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| project_member | project_id | project | no | no | CASCADE | 1..N : 1 (hijo obligatorio) |
| project_organization | organization_id | organization | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| project_organization | project_id | project | no | no | CASCADE | 1..N : 1 (hijo obligatorio) |
| project_risk | project_id,organization_id | project | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| project_risk | organization_id | organization | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| project_risk | project_id | project | no | no | CASCADE | 1..N : 1 (hijo obligatorio) |
| regional_observation | granted_by | vt_identity | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| regional_observation | observer_organization_id | organization | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| regional_observation | revoked_by | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| role_grant | granted_by | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| role_grant | vt_identity_id | vt_identity | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| security_incident | reported_by | vt_identity | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| session | vt_identity_id | vt_identity | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| training_enrollment | created_by | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| training_enrollment | offer_id | training_offer | no | no | CASCADE | 1..N : 1 (hijo obligatorio) |
| training_enrollment | organization_id | organization | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| training_enrollment | person_id | person | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| training_gap | created_by | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| training_gap | organization_id | organization | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| training_gap | scope_organization_id | organization | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| training_gap_cluster | created_by | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| training_gap_cluster | organization_id | organization | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| training_gap_cluster_member | gap_id,gap_clusterable | training_gap | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| training_gap_cluster_member | cluster_id | training_gap_cluster | no | no | CASCADE | 1..N : 1 (hijo obligatorio) |
| training_offer | created_by | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| training_offer | organization_id | organization | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| training_offer_gap | gap_id | training_gap | no | no | CASCADE | 1..N : 1 (hijo obligatorio) |
| training_offer_gap | offer_id | training_offer | no | no | CASCADE | 1..N : 1 (hijo obligatorio) |
| unit | created_by | vt_identity | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| unit | organization_id | organization | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |
| unit | parent_id,organization_id | unit | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| vt_identity | person_id | person | no | sí | NO ACTION | 1 : 1 |
| vt_session | active_membership_id | membership | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| vt_session | active_membership_id,organization_id | membership | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| vt_session | organization_id | organization | sí | no | NO ACTION | 0..N : 0..1 (hijo opcional) |
| vt_session | vt_identity_id | vt_identity | no | no | NO ACTION | 1..N : 1 (hijo obligatorio) |

## BD — políticas RLS

| tabla | política | cmd | roles | USING | WITH CHECK |
|---|---|---|---|---|---|
| agreement | agreement_tenant_isolation | ALL | public | (organization_id = vt_current_org()) | (organization_id = vt_current_org()) |
| agreement_organization | agreement_organization_tenant_isolation | ALL | public | (EXISTS ( SELECT 1    FROM agreement a   WHERE (a.id = agreement_organization.agreement_id))) | (EXISTS ( SELECT 1    FROM agreement a   WHERE (a.id = agreement_organization.agreement_id))) |
| agreement_project | agreement_project_lo_cambia_la_duena | UPDATE | public | (EXISTS ( SELECT 1    FROM agreement a   WHERE ((a.id = agreement_project.agreement_id) AND (a.organization_id = vt_current_org())))) | ((EXISTS ( SELECT 1    FROM agreement a   WHERE ((a.id = agreement_project.agreement_id) AND (a.organization_id = vt_current_org())))) AND (EXISTS ( SELECT 1    FROM project p   WHERE ((p.id = agreement_project.project_id) AND (p.organization_id = vt_current_org()))))) |
| agreement_project | agreement_project_lo_desvincula_la_duena | DELETE | public | (EXISTS ( SELECT 1    FROM agreement a   WHERE ((a.id = agreement_project.agreement_id) AND (a.organization_id = vt_current_org())))) |  |
| agreement_project | agreement_project_lo_vincula_la_duena | INSERT | public |  | ((EXISTS ( SELECT 1    FROM agreement a   WHERE ((a.id = agreement_project.agreement_id) AND (a.organization_id = vt_current_org())))) AND (EXISTS ( SELECT 1    FROM project p   WHERE ((p.id = agreement_project.project_id) AND (p.organization_id = vt_current_org()))))) |
| agreement_project | agreement_project_se_lee_con_su_convenio | SELECT | public | (EXISTS ( SELECT 1    FROM agreement a   WHERE (a.id = agreement_project.agreement_id))) |  |
| ai_interaction | ai_interaction_propia | ALL | public | (organization_id = vt_current_org()) | (organization_id = vt_current_org()) |
| ai_suggestion | ai_suggestion_propia | ALL | public | (organization_id = vt_current_org()) | (organization_id = vt_current_org()) |
| audit_event | audit_event_decision_de_admisibilidad | INSERT | public |  | ((organization_id = ANY (( SELECT vt_organizaciones_en_revision() AS vt_organizaciones_en_revision)::uuid[])) AND (subject_type = 'challenge'::text) AND (event_type = ANY (ARRAY['ChallengeAdmitted'::text, 'ChallengeInfoRequested'::text, 'ChallengeRejected'::text])) AND (performed_by_ai = false) AND (actor_identity = vt_current_identity()) AND ((detail ->> 'reviewerOrganizationId'::text) = (vt_current_org())::text) AND vt_desafio_recien_decidido(subject_id, organization_id)) |
| audit_event | audit_tenant_isolation | ALL | public | (organization_id = vt_current_org()) | (organization_id = vt_current_org()) |
| capability | capability_ecosistema_lectura | SELECT | public | ((visibility = 'ecosistema'::text) AND (organization_id <> vt_current_org())) |  |
| capability | capability_propia | ALL | public | (organization_id = vt_current_org()) | (organization_id = vt_current_org()) |
| capability_taxonomy | capability_taxonomy_la_lee_cualquiera | SELECT | public | true |  |
| capability_taxonomy | capability_taxonomy_la_opera_el_migrador | ALL | vt_migrator | true | true |
| capability_taxonomy | capability_taxonomy_se_cambia_en_plataforma | UPDATE | public | vt_alcance_de_plataforma() | vt_alcance_de_plataforma() |
| capability_taxonomy | capability_taxonomy_se_crea_en_plataforma | INSERT | public |  | vt_alcance_de_plataforma() |
| challenge | challenge_lo_decide_quien_revisa_admisibilidad | UPDATE | public | ((status = 'submitted'::text) AND (organization_id = ANY (( SELECT vt_organizaciones_en_revision() AS vt_organizaciones_en_revision)::uuid[]))) | ((organization_id = ANY (( SELECT vt_organizaciones_en_revision() AS vt_organizaciones_en_revision)::uuid[])) AND (status = ANY (ARRAY['admissible'::text, 'draft'::text, 'closed'::text]))) |
| challenge | challenge_lo_lee_la_organizacion_invitada | SELECT | public | ((status = 'published'::text) AND (sent_to_matching_at IS NOT NULL) AND (id = ANY (( SELECT vt_desafios_con_invitacion_vigente() AS vt_desafios_con_invitacion_vigente)::uuid[]))) |  |
| challenge | challenge_lo_lee_quien_gestiona_el_matching | SELECT | public | ((status = 'published'::text) AND (sent_to_matching_at IS NOT NULL) AND (organization_id = ANY (( SELECT vt_organizaciones_cuyo_matching_gestiona() AS vt_organizaciones_cuyo_matching_gestiona)::uuid[]))) |  |
| challenge | challenge_lo_lee_quien_revisa_admisibilidad | SELECT | public | ((organization_id = ANY (( SELECT vt_organizaciones_en_revision() AS vt_organizaciones_en_revision)::uuid[])) AND (((status <> 'draft'::text) AND (submitted_at IS NOT NULL)) OR ((info_requested_at = now()) AND (reviewed_at = now()) AND (reviewed_by = vt_current_identity())))) |  |
| challenge | challenge_tenant_isolation | ALL | public | (organization_id = vt_current_org()) | (organization_id = vt_current_org()) |
| challenge_taxonomy | challenge_taxonomy_la_lee_quien_gestiona_el_matching | SELECT | public | ((organization_id = ANY (( SELECT vt_organizaciones_cuyo_matching_gestiona() AS vt_organizaciones_cuyo_matching_gestiona)::uuid[])) AND vt_desafio_en_matching_gestionado(challenge_id, organization_id)) |  |
| challenge_taxonomy | challenge_taxonomy_tenant_isolation | ALL | public | (organization_id = vt_current_org()) | (organization_id = vt_current_org()) |
| collaboration_invitation | collaboration_invitation_la_actualiza_el_operador_dueno | UPDATE | public | ((organization_id = vt_current_org()) AND ( SELECT vt_inquilino_gestiona_el_matching() AS vt_inquilino_gestiona_el_matching)) | ((organization_id = vt_current_org()) AND ( SELECT vt_inquilino_gestiona_el_matching() AS vt_inquilino_gestiona_el_matching)) |
| collaboration_invitation | collaboration_invitation_la_envia_el_operador_dueno | INSERT | public |  | ((organization_id = vt_current_org()) AND vt_desafio_publicado_del_operador_dueno(challenge_id, organization_id) AND (status = 'enviada'::text) AND (responded_at IS NULL) AND (sent_by = vt_current_identity())) |
| collaboration_invitation | collaboration_invitation_la_envia_quien_gestiona_el_matching | INSERT | public |  | ((organization_id = ANY (( SELECT vt_organizaciones_cuyo_matching_gestiona() AS vt_organizaciones_cuyo_matching_gestiona)::uuid[])) AND vt_desafio_en_matching_gestionado(challenge_id, organization_id) AND (status = 'enviada'::text) AND (responded_at IS NULL) AND (sent_by = vt_current_identity())) |
| collaboration_invitation | collaboration_invitation_la_lee_la_invitada | SELECT | public | ((invited_organization_id = ( SELECT vt_organizacion_invitada() AS vt_organizacion_invitada)) AND (vt_invitacion_vigente(status, expires_at) OR ((status = 'rechazada'::text) AND (responded_at = now())))) |  |
| collaboration_invitation | collaboration_invitation_la_lee_quien_gestiona_el_matching | SELECT | public | ((organization_id = ANY (( SELECT vt_organizaciones_cuyo_matching_gestiona() AS vt_organizaciones_cuyo_matching_gestiona)::uuid[])) AND vt_desafio_en_matching_gestionado(challenge_id, organization_id)) |  |
| collaboration_invitation | collaboration_invitation_la_lee_su_duena | SELECT | public | (organization_id = vt_current_org()) |  |
| collaboration_invitation | collaboration_invitation_la_responde_la_invitada | UPDATE | public | ((invited_organization_id = ( SELECT vt_organizacion_invitada() AS vt_organizacion_invitada)) AND (status = 'enviada'::text) AND (expires_at > now())) | ((invited_organization_id = ( SELECT vt_organizacion_invitada() AS vt_organizacion_invitada)) AND (status = ANY (ARRAY['aceptada'::text, 'rechazada'::text])) AND (responded_at = now())) |
| collaboration_invitation | collaboration_invitation_la_vence_quien_gestiona_el_matching | UPDATE | public | ((organization_id = ANY (( SELECT vt_organizaciones_cuyo_matching_gestiona() AS vt_organizaciones_cuyo_matching_gestiona)::uuid[])) AND vt_desafio_en_matching_gestionado(challenge_id, organization_id) AND (status = 'enviada'::text) AND (expires_at <= now())) | ((organization_id = ANY (( SELECT vt_organizaciones_cuyo_matching_gestiona() AS vt_organizaciones_cuyo_matching_gestiona)::uuid[])) AND vt_desafio_en_matching_gestionado(challenge_id, organization_id) AND (status = 'expirada'::text) AND (expires_at <= now()) AND (responded_at IS NULL)) |
| collaboration_invitation | collaboration_invitation_operacion_con_inquilino | ALL | vt_migrator | (organization_id = vt_current_org()) | (organization_id = vt_current_org()) |
| deliverable | deliverable_tenant_isolation | ALL | public | (organization_id = vt_current_org()) | (organization_id = vt_current_org()) |
| field_origin | field_origin_tenant_isolation | ALL | public | (organization_id = vt_current_org()) | (organization_id = vt_current_org()) |
| file_asset | file_asset_de_necesidad_convertida_lo_lee_la_universidad | SELECT | public | ((need_id IS NOT NULL) AND (organization_id = ANY (( SELECT vt_empresas_que_lee_la_universidad() AS vt_empresas_que_lee_la_universidad)::uuid[])) AND vt_necesidad_convertida_que_lee_la_universidad(need_id, organization_id)) |  |
| file_asset | file_asset_lo_lee_quien_revisa_admisibilidad | SELECT | public | ((organization_id = ANY (( SELECT vt_organizaciones_en_revision() AS vt_organizaciones_en_revision)::uuid[])) AND (((need_id IS NOT NULL) AND vt_necesidad_en_revision(need_id, organization_id)) OR ((subject_type = 'challenge'::text) AND vt_desafio_en_revision(subject_id, organization_id)))) |  |
| file_asset | file_asset_tenant_isolation | ALL | public | (organization_id = vt_current_org()) | (organization_id = vt_current_org()) |
| funding_application | funding_application_tenant_isolation | ALL | public | (organization_id = vt_current_org()) | (organization_id = vt_current_org()) |
| funding_application_item | funding_application_item_tenant_isolation | ALL | public | (EXISTS ( SELECT 1    FROM funding_application a   WHERE (a.id = funding_application_item.application_id))) | (EXISTS ( SELECT 1    FROM funding_application a   WHERE (a.id = funding_application_item.application_id))) |
| funding_application_party | funding_application_party_la_agrega_la_duena | INSERT | public |  | (EXISTS ( SELECT 1    FROM funding_application a   WHERE ((a.id = funding_application_party.application_id) AND (a.organization_id = vt_current_org())))) |
| funding_application_party | funding_application_party_la_cambia_la_duena | UPDATE | public | (EXISTS ( SELECT 1    FROM funding_application a   WHERE ((a.id = funding_application_party.application_id) AND (a.organization_id = vt_current_org())))) | (EXISTS ( SELECT 1    FROM funding_application a   WHERE ((a.id = funding_application_party.application_id) AND (a.organization_id = vt_current_org())))) |
| funding_application_party | funding_application_party_la_quita_la_duena | DELETE | public | (EXISTS ( SELECT 1    FROM funding_application a   WHERE ((a.id = funding_application_party.application_id) AND (a.organization_id = vt_current_org())))) |  |
| funding_application_party | funding_application_party_se_lee_con_su_postulacion | SELECT | public | (EXISTS ( SELECT 1    FROM funding_application a   WHERE (a.id = funding_application_party.application_id))) |  |
| funding_call | funding_call_la_cambia_la_secretaria_tecnica | UPDATE | public | vt_inquilino_mantiene_el_catalogo_de_financiamiento() | vt_inquilino_mantiene_el_catalogo_de_financiamiento() |
| funding_call | funding_call_la_crea_la_secretaria_tecnica | INSERT | public |  | vt_inquilino_mantiene_el_catalogo_de_financiamiento() |
| funding_call | funding_call_la_lee_cualquiera | SELECT | public | true |  |
| funding_call | funding_call_la_opera_el_migrador | ALL | vt_migrator | true | true |
| funding_instrument | funding_instrument_lo_cambia_la_secretaria_tecnica | UPDATE | public | vt_inquilino_mantiene_el_catalogo_de_financiamiento() | vt_inquilino_mantiene_el_catalogo_de_financiamiento() |
| funding_instrument | funding_instrument_lo_crea_la_secretaria_tecnica | INSERT | public |  | vt_inquilino_mantiene_el_catalogo_de_financiamiento() |
| funding_instrument | funding_instrument_lo_lee_cualquiera | SELECT | public | true |  |
| funding_instrument | funding_instrument_lo_opera_el_migrador | ALL | vt_migrator | true | true |
| funding_prescreen | funding_prescreen_tenant_isolation | ALL | public | (organization_id = vt_current_org()) | (organization_id = vt_current_org()) |
| funding_prescreen_criterion | funding_prescreen_criterion_tenant_isolation | ALL | public | (EXISTS ( SELECT 1    FROM funding_prescreen p   WHERE (p.id = funding_prescreen_criterion.prescreen_id))) | (EXISTS ( SELECT 1    FROM funding_prescreen p   WHERE (p.id = funding_prescreen_criterion.prescreen_id))) |
| funding_source | funding_source_la_cambia_la_secretaria_tecnica | UPDATE | public | vt_inquilino_mantiene_el_catalogo_de_financiamiento() | vt_inquilino_mantiene_el_catalogo_de_financiamiento() |
| funding_source | funding_source_la_crea_la_secretaria_tecnica | INSERT | public |  | vt_inquilino_mantiene_el_catalogo_de_financiamiento() |
| funding_source | funding_source_la_lee_cualquiera | SELECT | public | true |  |
| funding_source | funding_source_la_opera_el_migrador | ALL | vt_migrator | true | true |
| idempotency_record | idempotency_tenant_isolation | ALL | public | (organization_id = vt_current_org()) | (organization_id = vt_current_org()) |
| indicator_definition | indicator_definition_la_lee_cualquiera | SELECT | public | true |  |
| indicator_definition | indicator_definition_la_opera_el_migrador | ALL | vt_migrator | true | true |
| indicator_definition | indicator_definition_se_cambia_en_plataforma | UPDATE | public | vt_alcance_de_plataforma() | vt_alcance_de_plataforma() |
| indicator_definition | indicator_definition_se_crea_en_plataforma | INSERT | public |  | vt_alcance_de_plataforma() |
| indicator_measurement | indicator_measurement_plataforma_escritura | INSERT | public |  | ((scope_level = 'plataforma'::text) AND (vt_current_org() IS NULL)) |
| indicator_measurement | indicator_measurement_plataforma_lectura | SELECT | public | (scope_level = 'plataforma'::text) |  |
| indicator_measurement | indicator_measurement_propia | ALL | public | (organization_id = vt_current_org()) | (organization_id = vt_current_org()) |
| internship_application | internship_application_partes | ALL | public | ((applicant_organization_id = vt_current_org()) OR (EXISTS ( SELECT 1    FROM internship_opportunity o   WHERE ((o.id = internship_application.opportunity_id) AND (o.organization_id = vt_current_org()))))) | ((applicant_organization_id = vt_current_org()) OR (EXISTS ( SELECT 1    FROM internship_opportunity o   WHERE ((o.id = internship_application.opportunity_id) AND (o.organization_id = vt_current_org()))))) |
| internship_assignment | internship_assignment_partes | ALL | public | (EXISTS ( SELECT 1    FROM internship_application a   WHERE (a.id = internship_assignment.application_id))) | (EXISTS ( SELECT 1    FROM internship_application a   WHERE (a.id = internship_assignment.application_id))) |
| internship_checkpoint | internship_checkpoint_partes | ALL | public | (EXISTS ( SELECT 1    FROM internship_assignment s   WHERE (s.id = internship_checkpoint.assignment_id))) | (EXISTS ( SELECT 1    FROM internship_assignment s   WHERE (s.id = internship_checkpoint.assignment_id))) |
| internship_opportunity | internship_opportunity_propia | ALL | public | (organization_id = vt_current_org()) | (organization_id = vt_current_org()) |
| internship_opportunity | internship_opportunity_publicada_lectura | SELECT | public | ((status = 'publicada'::text) AND (organization_id <> vt_current_org())) |  |
| internship_requirement | internship_requirement_tenant_isolation | ALL | public | (EXISTS ( SELECT 1    FROM internship_opportunity o   WHERE (o.id = internship_requirement.opportunity_id))) | (EXISTS ( SELECT 1    FROM internship_opportunity o   WHERE ((o.id = internship_requirement.opportunity_id) AND (o.organization_id = vt_current_org())))) |
| knowledge_asset | knowledge_asset_propia | ALL | public | (organization_id = vt_current_org()) | (organization_id = vt_current_org()) |
| knowledge_asset | knowledge_asset_publicada_lectura | SELECT | public | ((status = 'publicado'::text) AND (visibility = 'ecosistema'::text) AND (organization_id <> vt_current_org())) |  |
| knowledge_lesson | knowledge_lesson_de_su_activo | ALL | public | (EXISTS ( SELECT 1    FROM knowledge_asset a   WHERE ((a.id = knowledge_lesson.asset_id) AND (a.organization_id = vt_current_org())))) | (EXISTS ( SELECT 1    FROM knowledge_asset a   WHERE ((a.id = knowledge_lesson.asset_id) AND (a.organization_id = vt_current_org())))) |
| match_candidate | match_candidate_la_duena_lee_su_lista_corta | SELECT | public | ((organization_id = vt_current_org()) AND (status = 'en_shortlist'::text)) |  |
| match_candidate | match_candidate_lo_decide_el_operador_dueno | UPDATE | public | ((organization_id = vt_current_org()) AND vt_desafio_publicado_del_operador_dueno(challenge_id, organization_id)) | ((organization_id = vt_current_org()) AND vt_desafio_publicado_del_operador_dueno(challenge_id, organization_id) AND ((status <> 'en_shortlist'::text) OR (shortlisted_by = vt_current_identity()))) |
| match_candidate | match_candidate_lo_decide_quien_gestiona_el_matching | UPDATE | public | ((organization_id = ANY (( SELECT vt_organizaciones_cuyo_matching_gestiona() AS vt_organizaciones_cuyo_matching_gestiona)::uuid[])) AND vt_desafio_en_matching_gestionado(challenge_id, organization_id)) | ((organization_id = ANY (( SELECT vt_organizaciones_cuyo_matching_gestiona() AS vt_organizaciones_cuyo_matching_gestiona)::uuid[])) AND vt_desafio_en_matching_gestionado(challenge_id, organization_id) AND ((status <> 'en_shortlist'::text) OR (shortlisted_by = vt_current_identity()))) |
| match_candidate | match_candidate_lo_lee_el_operador_dueno | SELECT | public | ((organization_id = vt_current_org()) AND ( SELECT vt_inquilino_gestiona_el_matching() AS vt_inquilino_gestiona_el_matching)) |  |
| match_candidate | match_candidate_lo_lee_quien_gestiona_el_matching | SELECT | public | ((organization_id = ANY (( SELECT vt_organizaciones_cuyo_matching_gestiona() AS vt_organizaciones_cuyo_matching_gestiona)::uuid[])) AND vt_desafio_en_matching_gestionado(challenge_id, organization_id)) |  |
| match_candidate | match_candidate_lo_propone_el_operador_dueno | INSERT | public |  | ((organization_id = vt_current_org()) AND vt_desafio_publicado_del_operador_dueno(challenge_id, organization_id) AND (status = 'propuesto'::text) AND (created_by = vt_current_identity())) |
| match_candidate | match_candidate_lo_propone_quien_gestiona_el_matching | INSERT | public |  | ((organization_id = ANY (( SELECT vt_organizaciones_cuyo_matching_gestiona() AS vt_organizaciones_cuyo_matching_gestiona)::uuid[])) AND vt_desafio_en_matching_gestionado(challenge_id, organization_id) AND (status = 'propuesto'::text) AND (created_by = vt_current_identity())) |
| match_candidate | match_candidate_operacion_con_inquilino | ALL | vt_migrator | (organization_id = vt_current_org()) | (organization_id = vt_current_org()) |
| meeting | meeting_tenant_isolation | ALL | public | (organization_id = vt_current_org()) | (organization_id = vt_current_org()) |
| meeting_agreement | meeting_agreement_tenant_isolation | ALL | public | (organization_id = vt_current_org()) | (organization_id = vt_current_org()) |
| meeting_minutes | meeting_minutes_tenant_isolation | ALL | public | (EXISTS ( SELECT 1    FROM meeting m   WHERE (m.id = meeting_minutes.meeting_id))) | (EXISTS ( SELECT 1    FROM meeting m   WHERE (m.id = meeting_minutes.meeting_id))) |
| meeting_participant | meeting_participant_tenant_isolation | ALL | public | (EXISTS ( SELECT 1    FROM meeting m   WHERE (m.id = meeting_participant.meeting_id))) | (EXISTS ( SELECT 1    FROM meeting m   WHERE (m.id = meeting_participant.meeting_id))) |
| membership | membership_se_borra_en_su_organizacion | DELETE | public | (organization_id = vt_current_org()) |  |
| membership | membership_se_cambia_en_su_organizacion | UPDATE | public | (organization_id = vt_current_org()) | (organization_id = vt_current_org()) |
| membership | membership_se_crea_en_su_organizacion | INSERT | public |  | (organization_id = vt_current_org()) |
| membership | membership_se_lee_en_plataforma | SELECT | public | vt_alcance_de_plataforma() |  |
| membership | membership_se_lee_en_su_organizacion | SELECT | public | (organization_id = vt_current_org()) |  |
| membership | membership_se_lee_la_de_coejecutoras | SELECT | public | vt_coejecuta_con_el_inquilino(organization_id) |  |
| membership | membership_se_leen_las_propias | SELECT | public | (vt_identity_id = vt_current_identity()) |  |
| membership_substitution | membership_substitution_tenant_isolation | ALL | public | (organization_id = vt_current_org()) | (organization_id = vt_current_org()) |
| milestone | milestone_tenant_isolation | ALL | public | (organization_id = vt_current_org()) | (organization_id = vt_current_org()) |
| need | need_convertida_la_lee_la_universidad | SELECT | public | ((status = 'converted'::text) AND (organization_id = ANY (( SELECT vt_empresas_que_lee_la_universidad() AS vt_empresas_que_lee_la_universidad)::uuid[]))) |  |
| need | need_convertida_la_lee_la_universidad_de_su_region | SELECT | public | ((status = 'converted'::text) AND (organization_id = ANY (( SELECT vt_empresas_cuya_necesidad_convertida_lee('universidad'::text) AS vt_empresas_cuya_necesidad_convertida_lee)::uuid[]))) |  |
| need | need_convertida_la_lee_quien_observa_su_region | SELECT | public | ((status = 'converted'::text) AND (organization_id = ANY (( SELECT vt_empresas_que_observa() AS vt_empresas_que_observa)::uuid[]))) |  |
| need | need_la_lee_quien_revisa_su_desafio | SELECT | public | ((organization_id = ANY (( SELECT vt_organizaciones_en_revision() AS vt_organizaciones_en_revision)::uuid[])) AND vt_necesidad_en_revision(id, organization_id)) |  |
| need | need_tenant_isolation | ALL | public | (organization_id = vt_current_org()) | (organization_id = vt_current_org()) |
| organization_cobertura | cobertura_la_lee_cualquiera | SELECT | public | true |  |
| organization_cobertura | cobertura_solo_la_propia_se_escribe | INSERT | public |  | (organization_id = vt_current_org()) |
| organization_cobertura | cobertura_solo_la_propia_se_retira | DELETE | public | (organization_id = vt_current_org()) |  |
| project | project_tenant_isolation | ALL | public | (organization_id = vt_current_org()) | (organization_id = vt_current_org()) |
| project_member | project_member_lo_agrega_la_duena | INSERT | public |  | (EXISTS ( SELECT 1    FROM project p   WHERE ((p.id = project_member.project_id) AND (p.organization_id = vt_current_org())))) |
| project_member | project_member_lo_cambia_la_duena | UPDATE | public | (EXISTS ( SELECT 1    FROM project p   WHERE ((p.id = project_member.project_id) AND (p.organization_id = vt_current_org())))) | (EXISTS ( SELECT 1    FROM project p   WHERE ((p.id = project_member.project_id) AND (p.organization_id = vt_current_org())))) |
| project_member | project_member_lo_quita_la_duena | DELETE | public | (EXISTS ( SELECT 1    FROM project p   WHERE ((p.id = project_member.project_id) AND (p.organization_id = vt_current_org())))) |  |
| project_member | project_member_se_lee_con_su_proyecto | SELECT | public | (EXISTS ( SELECT 1    FROM project p   WHERE (p.id = project_member.project_id))) |  |
| project_organization | project_organization_la_agrega_la_duena | INSERT | public |  | (EXISTS ( SELECT 1    FROM project p   WHERE ((p.id = project_organization.project_id) AND (p.organization_id = vt_current_org())))) |
| project_organization | project_organization_la_cambia_la_duena | UPDATE | public | (EXISTS ( SELECT 1    FROM project p   WHERE ((p.id = project_organization.project_id) AND (p.organization_id = vt_current_org())))) | (EXISTS ( SELECT 1    FROM project p   WHERE ((p.id = project_organization.project_id) AND (p.organization_id = vt_current_org())))) |
| project_organization | project_organization_la_quita_la_duena | DELETE | public | (EXISTS ( SELECT 1    FROM project p   WHERE ((p.id = project_organization.project_id) AND (p.organization_id = vt_current_org())))) |  |
| project_organization | project_organization_se_lee_con_su_proyecto | SELECT | public | (EXISTS ( SELECT 1    FROM project p   WHERE (p.id = project_organization.project_id))) |  |
| project_risk | project_risk_tenant_isolation | ALL | public | (organization_id = vt_current_org()) | (organization_id = vt_current_org()) |
| regional_observation | regional_observation_la_lee_su_observadora | SELECT | public | (observer_organization_id = vt_current_org()) |  |
| regional_observation | regional_observation_se_lee_en_plataforma | SELECT | public | vt_alcance_de_plataforma() |  |
| regional_observation | regional_observation_se_otorga_en_plataforma | INSERT | public |  | vt_alcance_de_plataforma() |
| regional_observation | regional_observation_se_revoca_en_plataforma | UPDATE | public | vt_alcance_de_plataforma() | vt_alcance_de_plataforma() |
| security_incident | security_incident_lo_opera_el_migrador | ALL | vt_migrator | true | true |
| security_incident | security_incident_se_actualiza_en_plataforma | UPDATE | public | vt_alcance_de_plataforma() | vt_alcance_de_plataforma() |
| security_incident | security_incident_se_declara_en_plataforma | INSERT | public |  | vt_alcance_de_plataforma() |
| security_incident | security_incident_se_lee_en_plataforma | SELECT | public | vt_alcance_de_plataforma() |  |
| training_enrollment | training_enrollment_propia | ALL | public | (organization_id = vt_current_org()) | (organization_id = vt_current_org()) |
| training_gap | training_gap_compartida_lectura | SELECT | public | ((visibility = 'ecosistema'::text) AND (organization_id <> vt_current_org())) |  |
| training_gap | training_gap_propia | ALL | public | (organization_id = vt_current_org()) | (organization_id = vt_current_org()) |
| training_gap_cluster | training_gap_cluster_propio | ALL | public | (organization_id = vt_current_org()) | (organization_id = vt_current_org()) |
| training_gap_cluster_member | training_gap_cluster_member_del_grupo | ALL | public | (EXISTS ( SELECT 1    FROM training_gap_cluster c   WHERE ((c.id = training_gap_cluster_member.cluster_id) AND (c.organization_id = vt_current_org())))) | (EXISTS ( SELECT 1    FROM training_gap_cluster c   WHERE ((c.id = training_gap_cluster_member.cluster_id) AND (c.organization_id = vt_current_org())))) |
| training_gap_cluster_member | training_gap_cluster_member_su_brecha_la_retira | DELETE | public | (EXISTS ( SELECT 1    FROM training_gap g   WHERE ((g.id = training_gap_cluster_member.gap_id) AND (g.organization_id = vt_current_org())))) |  |
| training_gap_cluster_member | training_gap_cluster_member_su_brecha_la_ve | SELECT | public | (EXISTS ( SELECT 1    FROM training_gap g   WHERE ((g.id = training_gap_cluster_member.gap_id) AND (g.organization_id = vt_current_org())))) |  |
| training_offer | training_offer_propia | ALL | public | (organization_id = vt_current_org()) | (organization_id = vt_current_org()) |
| training_offer | training_offer_vigente_lectura | SELECT | public | ((status = 'vigente'::text) AND (visibility = 'ecosistema'::text) AND (organization_id <> vt_current_org())) |  |
| training_offer_gap | training_offer_gap_de_su_oferta | ALL | public | (EXISTS ( SELECT 1    FROM training_offer o   WHERE ((o.id = training_offer_gap.offer_id) AND (o.organization_id = vt_current_org())))) | (EXISTS ( SELECT 1    FROM training_offer o   WHERE ((o.id = training_offer_gap.offer_id) AND (o.organization_id = vt_current_org())))) |
| unit | unit_tenant_isolation | ALL | public | (organization_id = vt_current_org()) | (organization_id = vt_current_org()) |

## BD — funciones (sin las de extensiones)

| función | args | SECURITY DEFINER | volatilidad | lenguaje |
|---|---|---|---|---|
| audit_detail_sin_texto_libre | d jsonb | no | i | sql |
| challenge_ciclo_de_vida |  | no | v | plpgsql |
| challenge_need_id_inmutable |  | no | v | plpgsql |
| challenge_quien_revisa_solo_decide |  | no | v | plpgsql |
| challenge_sella_el_envio |  | no | v | plpgsql |
| challenge_taxonomy_no_toca_cerrado |  | no | v | plpgsql |
| collaboration_invitation_el_operador_dueno_no_la_reescribe |  | no | v | plpgsql |
| collaboration_invitation_la_invitada_solo_responde |  | no | v | plpgsql |
| collaboration_invitation_sella_a_quien_se_invita |  | no | v | plpgsql |
| collaboration_invitation_su_envio_lo_revisa_la_base |  | no | v | plpgsql |
| indicator_definition_firmada_es_inmutable |  | no | v | plpgsql |
| match_candidate_el_operador_dueno_solo_decide |  | no | v | plpgsql |
| match_candidate_quien_gestiona_solo_decide |  | no | v | plpgsql |
| membership_reactivada_cierra_sustitucion |  | SÍ | v | plpgsql |
| security_incident_cerrado_no_se_edita |  | no | v | plpgsql |
| training_enrollment_finalizada_no_se_reescribe |  | no | v | plpgsql |
| training_gap_retirada_deshace_agrupaciones |  | no | v | plpgsql |
| unit_calcula_profundidad |  | no | v | plpgsql |
| unit_desactivar_dice_de_las_hijas |  | no | v | plpgsql |
| unit_jerarquia_no_se_mueve |  | no | v | plpgsql |
| unit_no_cuelga_de_una_apagada |  | no | v | plpgsql |
| vt_agreement_project_proyecto_valido |  | no | v | plpgsql |
| vt_alcance_de_plataforma |  | no | v | plpgsql |
| vt_capacidad_la_lee | p_capability_id uuid, p_organization_id uuid | no | s | plpgsql |
| vt_coejecuta_con_el_inquilino | p_organization_id uuid | no | v | plpgsql |
| vt_conceder_plataforma_pendiente | p_identidad uuid, p_correo text, p_correo_verificado boolean | SÍ | v | plpgsql |
| vt_current_identity |  | no | v | sql |
| vt_current_org |  | no | v | sql |
| vt_desafio_en_matching_gestionado | p_challenge_id uuid, p_organization_id uuid | no | s | plpgsql |
| vt_desafio_en_revision | p_challenge_id uuid, p_organization_id uuid | no | s | plpgsql |
| vt_desafio_publicado_del_operador_dueno | p_challenge_id uuid, p_organization_id uuid | no | s | plpgsql |
| vt_desafio_recien_decidido | p_challenge_id uuid, p_organization_id uuid | no | s | plpgsql |
| vt_desafios_con_invitacion_vigente |  | no | s | sql |
| vt_empresas_cuya_necesidad_convertida_lee | p_tipo_lector text | no | s | sql |
| vt_empresas_que_lee_la_universidad |  | no | s | sql |
| vt_empresas_que_observa |  | no | s | sql |
| vt_file_asset_sujeto_valido |  | no | v | plpgsql |
| vt_funding_application_item_documento_valido |  | no | v | plpgsql |
| vt_inquilino_gestiona_el_matching |  | no | s | sql |
| vt_inquilino_mantiene_el_catalogo_de_financiamiento |  | no | v | plpgsql |
| vt_internship_application_cada_parte |  | no | v | plpgsql |
| vt_invitacion_vigente | p_status text, p_expires_at timestamp with time zone | no | s | sql |
| vt_membership_rol_corresponde_al_tipo |  | no | v | plpgsql |
| vt_misma_region_declarada | p_una text, p_otra text | no | i | sql |
| vt_necesidad_convertida_que_lee_la_universidad | p_need_id uuid, p_organization_id uuid | no | s | plpgsql |
| vt_necesidad_en_revision | p_need_id uuid, p_organization_id uuid | no | s | plpgsql |
| vt_need_la_registra_una_empresa |  | no | v | plpgsql |
| vt_organizacion_invitada |  | no | s | sql |
| vt_organizaciones_cuyo_matching_gestiona |  | no | s | sql |
| vt_organizaciones_en_revision |  | no | s | sql |
| vt_organization_la_escribe_su_duena_o_la_plataforma |  | no | v | plpgsql |
| vt_organization_tipo_no_cambia_con_historia |  | no | v | plpgsql |
| vt_organization_tipo_no_cambia_si_observa |  | no | v | plpgsql |
| vt_platform_admin_sin_reclamo_nuevo |  | no | v | plpgsql |
| vt_procedencia_need_valida |  | no | v | plpgsql |
| vt_procesos_que_observa | p_k integer | no | v | plpgsql |
| vt_regional_observation_valida |  | no | v | plpgsql |
| vt_rol_que_corresponde_al_tipo | p_kind text | no | i | sql |
| vt_sujeto_need_valido |  | no | v | plpgsql |

## BD — triggers

| tabla | trigger | función |
|---|---|---|
| agreement_project | agreement_project_proyecto_valido | vt_agreement_project_proyecto_valido |
| ai_interaction | ai_interaction_sujeto_need_valido | vt_sujeto_need_valido |
| audit_event | audit_event_sujeto_need_valido | vt_sujeto_need_valido |
| challenge | challenge_el_ciclo_lo_manda_el_motor | challenge_ciclo_de_vida |
| challenge | challenge_need_id_inmutable | challenge_need_id_inmutable |
| challenge | challenge_quien_revisa_solo_decide | challenge_quien_revisa_solo_decide |
| challenge | challenge_sella_el_envio | challenge_sella_el_envio |
| challenge_taxonomy | challenge_taxonomy_el_cierre_congela | challenge_taxonomy_no_toca_cerrado |
| collaboration_invitation | collaboration_invitation_la_invitada_solo_responde | collaboration_invitation_la_invitada_solo_responde |
| collaboration_invitation | collaboration_invitation_sella_a_quien_se_invita | collaboration_invitation_sella_a_quien_se_invita |
| collaboration_invitation | collaboration_invitation_sin_reescribir_la_del_operador_dueno | collaboration_invitation_el_operador_dueno_no_la_reescribe |
| collaboration_invitation | collaboration_invitation_su_envio_lo_revisa_la_base | collaboration_invitation_su_envio_lo_revisa_la_base |
| field_origin | field_origin_sujeto_need_valido | vt_sujeto_need_valido |
| file_asset | file_asset_sujeto_valido | vt_file_asset_sujeto_valido |
| funding_application_item | funding_application_item_documento_valido | vt_funding_application_item_documento_valido |
| indicator_definition | indicator_definition_firmada_es_inmutable_trg | indicator_definition_firmada_es_inmutable |
| internship_application | internship_application_cada_parte_su_transicion | vt_internship_application_cada_parte |
| knowledge_asset | knowledge_asset_procedencia_need_valida | vt_procedencia_need_valida |
| match_candidate | match_candidate_el_operador_dueno_solo_decide | match_candidate_el_operador_dueno_solo_decide |
| match_candidate | match_candidate_quien_gestiona_solo_decide | match_candidate_quien_gestiona_solo_decide |
| meeting | meeting_sujeto_need_valido | vt_sujeto_need_valido |
| membership | membership_rol_corresponde_al_tipo | vt_membership_rol_corresponde_al_tipo |
| membership | membership_vuelve_y_cierra_traspaso | membership_reactivada_cierra_sustitucion |
| need | need_la_registra_una_empresa | vt_need_la_registra_una_empresa |
| organization | organization_la_escribe_su_duena_o_la_plataforma | vt_organization_la_escribe_su_duena_o_la_plataforma |
| organization | organization_tipo_no_cambia_con_historia | vt_organization_tipo_no_cambia_con_historia |
| organization | organization_tipo_no_cambia_si_observa | vt_organization_tipo_no_cambia_si_observa |
| platform_admin | platform_admin_sin_reclamo_nuevo | vt_platform_admin_sin_reclamo_nuevo |
| regional_observation | regional_observation_valida | vt_regional_observation_valida |
| security_incident | security_incident_no_se_reescribe | security_incident_cerrado_no_se_edita |
| training_enrollment | training_enrollment_finalizada_es_final | training_enrollment_finalizada_no_se_reescribe |
| training_gap | training_gap_al_retirar_se_deshacen_los_grupos | training_gap_retirada_deshace_agrupaciones |
| unit | unit_desactivar_mira_las_hijas | unit_desactivar_dice_de_las_hijas |
| unit | unit_no_cuelga_de_apagada | unit_no_cuelga_de_una_apagada |
| unit | unit_no_se_mueve | unit_jerarquia_no_se_mueve |
| unit | unit_profundidad | unit_calcula_profundidad |

## BD — vistas

| vista | opciones |
|---|---|
| active_membership | security_invoker=true |
| active_role_grant |  |
| organization_cobertura_comuna | security_invoker=true |

## BD — roles

| rol | superusuario | BYPASSRLS | login | miembro de |
|---|---|---|---|---|
| postgres | true | true | true | vt_migrator |
| vt_app | false | false | true | vt_app_runtime |
| vt_app_runtime | false | false | false |  |
| vt_migrator | false | false | true |  |

## Migraciones

| archivo | crea tablas | retira | renombra | políticas +/− | funciones | triggers | RLS enable/force | SQL dinámico |
|---|---|---|---|---|---|---|---|---|
| 0001_identity_core.sql | person, vt_identity, authentication_identity, organization, membership |  |  | 0/0 |  |  | 0/0 |  |
| 0002_need_challenge_audit.sql | need, challenge, audit_event |  |  | 0/0 |  |  | 0/0 |  |
| 0003_roles_rls.sql |  |  |  | 3/0 | vt_current_org |  | 3/3 |  |
| 0004_bff_session_google.sql | identity_link_request, vt_session, auth_transaction, auth_event |  |  | 0/0 |  |  | 0/0 |  |
| 0004_roles_check_grants.sql |  |  |  | 0/0 |  |  | 0/0 |  |
| 0005_membership_admin_grants.sql |  |  |  | 0/0 |  |  | 0/0 |  |
| 0005_role_grant_ambitos.sql | role_grant |  |  | 0/0 |  |  | 0/0 |  |
| 0007_file_asset.sql | file_asset |  |  | 1/0 |  |  | 1/1 |  |
| 0008_session_store.sql | session |  |  | 0/0 |  |  | 0/0 |  |
| 0009_platform_admin.sql | platform_admin |  |  | 0/0 |  |  | 0/0 |  |
| 0010_organization_create.sql |  |  |  | 0/0 |  |  | 0/0 |  |
| 0011_membresia_de_su_organizacion.sql |  |  |  | 0/0 |  |  | 0/0 |  |
| 0012_proyectos.sql | project, project_organization, project_member, milestone, deliverable, project_risk |  |  | 6/0 |  |  | 6/6 |  |
| 0013_capacidades.sql | capability_taxonomy, capability |  |  | 2/0 |  |  | 1/1 |  |
| 0014_matching.sql | match_candidate, collaboration_invitation |  |  | 2/0 |  |  | 2/2 |  |
| 0015_indicadores.sql | indicator_definition, indicator_measurement |  |  | 3/0 |  |  | 1/1 |  |
| 0016_reuniones_y_acuerdos.sql | meeting, meeting_participant, meeting_agreement, meeting_minutes |  |  | 4/0 |  |  | 4/4 |  |
| 0017_convenios.sql | agreement, agreement_organization, agreement_project |  |  | 3/0 |  |  | 3/3 |  |
| 0018_financiamiento.sql | funding_source, funding_instrument, funding_call, funding_prescreen, funding_prescreen_criterion, funding_application, funding_application_item, funding_application_party |  |  | 5/0 |  |  | 5/5 |  |
| 0019_practicas_y_tesis.sql | internship_opportunity, internship_requirement, internship_application, internship_assignment, internship_checkpoint |  |  | 6/0 |  |  | 5/5 |  |
| 0020_repositorio_de_conocimiento.sql | knowledge_asset, knowledge_lesson |  |  | 3/0 |  |  | 2/2 |  |
| 0021_formacion_continua.sql | training_gap, training_gap_cluster, training_gap_cluster_member, training_offer, training_offer_gap, training_enrollment |  |  | 8/0 |  |  | 6/6 |  |
| 0022_registro_de_ia.sql | ai_interaction |  |  | 1/0 |  |  | 1/1 |  |
| 0023_catalogo_de_financiamiento.sql |  |  |  | 0/0 |  |  | 0/0 |  |
| 0024_catalogo_de_agentes.sql | ai_agent |  |  | 0/0 |  |  | 0/0 |  |
| 0025_formacion_resultados_y_retirada.sql |  |  |  | 0/0 | training_enrollment_finalizada_no_se_reescribe | training_enrollment_finalizada_es_final | 0/0 |  |
| 0032_indicadores.sql |  |  |  | 0/0 | indicator_definition_firmada_es_inmutable | indicator_definition_firmada_es_inmutable_trg | 0/0 |  |
| 0033_financiamiento_documentos.sql |  |  |  | 0/0 |  |  | 0/0 |  |
| 0035_formacion_retirar_del_ecosistema.sql |  |  |  | 2/0 | training_gap_retirada_deshace_agrupaciones | training_gap_al_retirar_se_deshacen_los_grupos | 0/0 |  |
| 0036_ciclo_del_desafio.sql | challenge_taxonomy |  |  | 1/1 | challenge_ciclo_de_vida, challenge_taxonomy_no_toca_cerrado | challenge_el_ciclo_lo_manda_el_motor, challenge_taxonomy_el_cierre_congela | 1/1 | sí |
| 0037_candidato_solo_de_desafio_enviado.sql |  |  |  | 0/0 |  |  | 0/0 |  |
| 0038_unidades_organizacionales.sql | unit |  |  | 1/1 | unit_calcula_profundidad, unit_jerarquia_no_se_mueve, unit_desactivar_dice_de_las_hijas | unit_profundidad, unit_no_se_mueve, unit_desactivar_mira_las_hijas | 1/1 |  |
| 0039_sustitucion_de_operador.sql | membership_substitution |  |  | 1/1 |  |  | 1/1 |  |
| 0040_bitacora_sin_texto_libre.sql |  |  |  | 0/0 | audit_detail_sin_texto_libre |  | 0/0 |  |
| 0041_idempotencia.sql | idempotency_record |  |  | 1/1 |  |  | 1/1 |  |
| 0042_limite_de_peticiones.sql | rate_limit_counter |  |  | 0/0 |  |  | 0/0 |  |
| 0043_incidentes_de_seguridad.sql | security_incident |  |  | 0/0 | security_incident_cerrado_no_se_edita | security_incident_no_se_reescribe | 0/0 |  |
| 0044_origen_del_dato.sql | field_origin |  |  | 1/1 |  |  | 1/1 |  |
| 0045_jerarquia_activa_de_verdad.sql |  |  |  | 0/0 | unit_no_cuelga_de_una_apagada | unit_no_cuelga_de_apagada | 0/0 |  |
| 0046_una_sustitucion_por_vez.sql |  |  |  | 0/0 | membership_reactivada_cierra_sustitucion | membership_vuelve_y_cierra_traspaso | 0/0 |  |
| 0047_busqueda_global.sql |  |  |  | 0/0 |  |  | 0/0 |  |
| 0048_bloqueo_optimista_y_ultimo_contexto.sql |  |  |  | 0/0 |  |  | 0/0 |  |
| 0049_vt_current_org_volatile.sql |  |  |  | 0/0 | vt_current_org |  | 0/0 |  |
| 0050_organizacion_ficha.sql |  |  |  | 0/0 |  |  | 0/0 |  |
| 0051_organizacion_indices.sql |  |  |  | 0/0 |  |  | 0/0 |  |
| 0052_platform_admin_varios.sql | platform_admin_pendiente |  |  | 0/0 |  |  | 0/0 |  |
| 0053_indices_de_inquilino.sql |  |  |  | 0/0 |  |  | 0/0 |  |
| 0054_registro_de_migraciones.sql | schema_migration |  |  | 0/0 |  |  | 0/0 |  |
| 0055_sugerencias_de_ia.sql | ai_suggestion |  |  | 1/0 |  |  | 1/1 |  |
| 0056_registro_adhoc_obsoleto.sql |  |  |  | 0/0 |  |  | 0/0 |  |
| 0057_territorio_de_chile.sql | region, comuna |  |  | 0/0 |  |  | 0/0 |  |
| 0058_registro_de_solicitudes_arcop.sql | privacy_request |  |  | 0/0 |  |  | 0/0 |  |
| 0059_incidente_notificacion_regulatoria.sql |  |  |  | 0/0 |  |  | 0/0 |  |
| 0060_membresia_pendiente.sql | membership_pendiente |  |  | 0/0 |  |  | 0/0 |  |
| 0061_nombres_de_comuna_segun_el_decreto.sql |  |  |  | 0/0 |  |  | 0/0 |  |
| 0062_cobertura_territorial.sql | organization_cobertura |  |  | 3/3 |  |  | 1/1 |  |
| 0063_membership_role_constraint.sql |  |  |  | 0/0 |  |  | 0/0 |  |
| 0064_audit_membership_triggers.sql |  |  |  | 0/0 | audit_membership_update, audit_membership_delete | audit_membership_status_changed, audit_membership_revoked | 0/0 |  |
| 0065_vt_session_unique_context.sql |  |  |  | 0/0 |  |  | 0/0 |  |
| 0069_need_territory_structured.sql |  |  |  | 0/0 |  |  | 0/0 |  |
| 0070_vt_session_sin_unicidad_de_contexto.sql |  |  |  | 0/0 |  |  | 0/0 |  |
| 0071_retirar_triggers_de_auditoria_de_membresia.sql |  |  |  | 0/0 |  |  | 0/0 |  |
| 0072_retira_m10_falso.sql |  | metric_aggregates, metrics_fact |  | 0/0 |  |  | 0/0 |  |
| 0073_membership_rls_escritura_por_organizacion.sql |  |  |  | 4/4 |  |  | 1/1 |  |
| 0074_auth_event_otorgamiento_no_aplicado.sql |  |  |  | 0/0 |  |  | 0/0 |  |
| 0075_membership_lectura_con_autoridad_explicita.sql |  |  |  | 4/5 | vt_current_identity, vt_coejecuta_con_el_inquilino, vt_alcance_de_plataforma |  | 0/0 |  |
| 0076_platform_admin_quien_otorgo.sql |  |  |  | 0/0 |  |  | 0/0 |  |
| 0079_tablas_de_plataforma_segunda_barrera.sql |  |  |  | 12/12 |  |  | 3/3 |  |
| 0081_admisibilidad_la_revisa_la_secretaria_tecnica.sql |  |  |  | 5/5 | vt_organizaciones_en_revision, vt_desafio_en_revision, vt_necesidad_en_revision, vt_desafio_recien_decidido, challenge_quien_revisa_solo_decide | challenge_quien_revisa_solo_decide | 0/0 |  |
| 0082_admisibilidad_solo_lo_enviado.sql |  |  |  | 1/1 | challenge_sella_el_envio, vt_desafio_en_revision, vt_necesidad_en_revision | challenge_sella_el_envio | 0/0 |  |
| 0083_la_universidad_lee_la_necesidad_convertida.sql |  |  |  | 2/2 | vt_empresas_que_lee_la_universidad, vt_necesidad_convertida_que_lee_la_universidad |  | 0/0 |  |
| 0084_el_hijo_lo_escribe_la_duena_del_padre.sql |  |  |  | 16/20 |  |  | 0/0 |  |
| 0085_rol_y_tipo_de_organizacion_van_atados.sql |  |  |  | 0/0 | vt_rol_que_corresponde_al_tipo, vt_membership_rol_corresponde_al_tipo, vt_need_la_registra_una_empresa, vt_organization_tipo_no_cambia_con_historia | membership_rol_corresponde_al_tipo, need_la_registra_una_empresa, organization_tipo_no_cambia_con_historia | 0/0 |  |
| 0086_ai01_prompt_v2_redaccion_mejorada.sql |  |  |  | 0/0 |  |  | 0/0 |  |
| 0087_la_plataforma_solo_se_otorga_por_su_funcion.sql |  |  |  | 0/0 | vt_conceder_plataforma_pendiente, vt_platform_admin_sin_reclamo_nuevo | platform_admin_sin_reclamo_nuevo | 0/0 |  |
| 0088_el_catalogo_de_financiamiento_lo_escribe_la_secretaria_tecnica.sql |  |  |  | 12/12 | vt_inquilino_mantiene_el_catalogo_de_financiamiento |  | 3/3 |  |
| 0089_la_invitada_lee_el_desafio_y_responde.sql |  |  |  | 3/3 | vt_invitacion_vigente, vt_organizacion_invitada, vt_desafios_con_invitacion_vigente, collaboration_invitation_sella_a_quien_se_invita, collaboration_invitation_la_invitada_solo_responde | collaboration_invitation_sella_a_quien_se_invita, collaboration_invitation_la_invitada_solo_responde | 0/4 |  |
| 0091_quien_edito_por_ultima_vez_una_capacidad.sql |  |  |  | 0/0 |  |  | 0/2 |  |
| 0092_la_necesidad_convertida_se_lee_en_su_region.sql |  |  |  | 1/1 | vt_empresas_cuya_necesidad_convertida_lee |  | 0/0 |  |
| 0093_la_ficha_exige_region_declarada.sql |  |  |  | 0/0 | vt_misma_region_declarada, vt_empresas_que_lee_la_universidad |  | 0/0 |  |
| 0094_la_respuesta_se_fecha_al_responder.sql |  |  |  | 0/0 | collaboration_invitation_la_invitada_solo_responde |  | 0/0 |  |
| 0095_el_matching_lo_gestiona_la_secretaria_tecnica.sql |  |  |  | 7/7 | vt_organizaciones_cuyo_matching_gestiona, vt_desafio_en_matching_gestionado, vt_capacidad_la_lee, match_candidate_quien_gestiona_solo_decide, collaboration_invitation_su_envio_lo_revisa_la_base | match_candidate_quien_gestiona_solo_decide, collaboration_invitation_su_envio_lo_revisa_la_base | 0/0 |  |
| 0096_la_respuesta_llega_en_plazo_y_despues_del_envio.sql |  |  |  | 0/0 | collaboration_invitation_la_invitada_solo_responde |  | 0/1 |  |
| 0098_solo_responde_la_invitada.sql |  |  |  | 0/0 | collaboration_invitation_la_invitada_solo_responde |  | 0/0 |  |
| 0099_el_candidato_cuelga_de_un_desafio_de_su_organizacion.sql |  |  |  | 0/0 |  |  | 0/2 |  |
| 0100_la_empresa_lee_su_matching.sql |  |  |  | 9/13 | vt_inquilino_gestiona_el_matching, vt_desafio_publicado_del_operador_dueno, match_candidate_el_operador_dueno_solo_decide, collaboration_invitation_el_operador_dueno_no_la_reescribe, collaboration_invitation_la_invitada_solo_responde | match_candidate_el_operador_dueno_solo_decide, collaboration_invitation_sin_reescribir_la_del_operador_dueno | 0/0 | sí |
| 0101_la_secretaria_tecnica_vence_lo_que_envia.sql |  |  |  | 1/1 | collaboration_invitation_la_invitada_solo_responde, collaboration_invitation_el_operador_dueno_no_la_reescribe |  | 0/0 |  |
| 0102_el_desafio_es_de_la_organizacion_de_su_necesidad.sql |  |  |  | 0/0 | challenge_need_id_inmutable | challenge_need_id_inmutable | 0/2 |  |
| 0103_una_conversion_por_necesidad.sql |  |  |  | 0/0 |  |  | 0/1 |  |
| 0104_el_documento_es_de_la_organizacion_de_su_necesidad.sql |  |  |  | 0/0 |  |  | 0/2 |  |
| 0105_la_historia_de_una_necesidad_es_de_su_organizacion.sql |  |  |  | 0/0 | vt_sujeto_need_valido, vt_procedencia_need_valida | audit_event_sujeto_need_valido, ai_interaction_sujeto_need_valido, field_origin_sujeto_need_valido, meeting_sujeto_need_valido, knowledge_asset_procedencia_need_valida, audit_event_sujeto_need_valido, ai_interaction_sujeto_need_valido, field_origin_sujeto_need_valido, meeting_sujeto_need_valido, knowledge_asset_procedencia_need_valida | 0/6 |  |
| 0106_la_aplicacion_no_borra_ni_reescribe_el_original.sql |  |  |  | 0/0 |  |  | 0/0 |  |
| 0107_el_documento_es_de_la_organizacion_de_su_sujeto.sql |  |  |  | 0/0 | vt_file_asset_sujeto_valido | file_asset_sujeto_valido, file_asset_sujeto_valido | 0/7 |  |
| 0108_el_documento_apuntado_es_de_la_organizacion_que_apunta.sql |  |  |  | 0/0 | vt_funding_application_item_documento_valido | funding_application_item_documento_valido, funding_application_item_documento_valido | 0/4 |  |
| 0109_el_hijo_del_proyecto_es_de_su_organizacion.sql |  |  |  | 0/0 |  |  | 0/4 |  |
| 0110_convenio_y_postulacion_enlazan_un_proyecto_propio.sql |  |  |  | 2/2 | vt_agreement_project_proyecto_valido | agreement_project_proyecto_valido, agreement_project_proyecto_valido | 0/4 |  |
| 0111_cada_parte_de_una_postulacion_solo_su_transicion.sql |  |  |  | 0/0 | vt_internship_application_cada_parte | internship_application_cada_parte_su_transicion, internship_application_cada_parte_su_transicion | 0/3 |  |
| 0112_el_gobierno_regional_observa_su_region.sql | regional_observation |  |  | 5/5 | vt_regional_observation_valida, vt_organization_tipo_no_cambia_si_observa, vt_empresas_que_observa | regional_observation_valida, organization_tipo_no_cambia_si_observa, regional_observation_valida, organization_tipo_no_cambia_si_observa | 1/1 |  |
| 0113_la_organizacion_la_escribe_su_duena_o_la_plataforma.sql |  |  |  | 0/0 | vt_organization_la_escribe_su_duena_o_la_plataforma | organization_la_escribe_su_duena_o_la_plataforma, organization_la_escribe_su_duena_o_la_plataforma | 0/0 |  |
| 0115_la_comuna_y_la_cobertura_las_escribe_la_plataforma.sql |  |  |  | 2/4 | vt_organization_la_escribe_su_duena_o_la_plataforma | organization_la_escribe_su_duena_o_la_plataforma | 0/0 |  |
| 0116_el_gobierno_regional_cuenta_los_procesos_de_su_region.sql |  |  |  | 0/0 | vt_procesos_que_observa |  | 0/0 |  |

## Front — páginas

| ruta | grupo | llamadas API alcanzables (imports ≤4 niveles) | archivo |
|---|---|---|---|
| /admin | (protected) | — | apps/web/src/app/(protected)/admin/page.tsx |
| /admin/dashboard | (protected) | — | apps/web/src/app/(protected)/admin/dashboard/page.tsx |
| /admin/memberships | (protected) | DELETE /api/v1/admin/memberships/invitations/:p<br>GET /api/v1/admin/memberships<br>GET /api/v1/admin/memberships/invitations<br>GET /api/v1/admin/memberships/substitutions<br>GET /api/v1/admin/persons<br>PATCH /api/v1/admin/memberships/:p/role<br>POST /api/v1/admin/memberships<br>POST /api/v1/admin/memberships/:p/actions/reactivate<br>POST /api/v1/admin/memberships/:p/actions/replace<br>POST /api/v1/admin/memberships/:p/actions/revoke<br>POST /api/v1/admin/memberships/invitations | apps/web/src/app/(protected)/admin/memberships/page.tsx |
| /admin/organizations | (protected) | GET /api/v1/territorio/comunas<br>GET /api/v1/territorio/regiones | apps/web/src/app/(protected)/admin/organizations/page.tsx |
| /admin/organizations/[id] | (protected) | GET /api/v1/territorio/comunas<br>GET /api/v1/territorio/regiones | apps/web/src/app/(protected)/admin/organizations/[id]/page.tsx |
| /admin/seguridad | (protected) | GET /api/v1/admin/incidents<br>GET /api/v1/admin/security<br>POST /api/v1/admin/incidents<br>POST /api/v1/admin/incidents/:p/actions/decide-notification<br>POST /api/v1/admin/incidents/:p/actions/set-status | apps/web/src/app/(protected)/admin/seguridad/page.tsx |
| /admin/users | (protected) | — | apps/web/src/app/(protected)/admin/users/page.tsx |
| /agreements | (protected) | ? /api/v1/agreements/:p/documents/:p/content<br>DELETE /api/v1/agreements/:p/organizations/:p<br>DELETE /api/v1/agreements/:p/projects/:p<br>GET /api/v1/agreements<br>GET /api/v1/agreements/:p/documents<br>GET /api/v1/agreements/:p/organizations<br>GET /api/v1/agreements/:p/projects<br>GET /api/v1/agreements/expiring<br>GET /api/v1/projects<br>GET /api/v1/projects/:p<br>GET /api/v1/projects/:p/candidate-members<br>GET /api/v1/projects/:p/deliverables<br>GET /api/v1/projects/:p/members<br>GET /api/v1/projects/:p/milestones<br>GET /api/v1/projects/:p/organizations<br>GET /api/v1/projects/:p/risks<br>PATCH /api/v1/projects/:p/status<br>PATCH /api/v1/risks/:p/status<br>POST /api/v1/agreements<br>POST /api/v1/agreements/:p/actions/activate<br>POST /api/v1/agreements/:p/actions/terminate<br>POST /api/v1/agreements/:p/organizations<br>POST /api/v1/agreements/:p/projects<br>POST /api/v1/deliverables/:p/actions/deliver<br>POST /api/v1/milestones/:p/actions/meet<br>POST /api/v1/projects<br>POST /api/v1/projects/:p/actions/close<br>POST /api/v1/projects/:p/deliverables<br>POST /api/v1/projects/:p/members<br>POST /api/v1/projects/:p/milestones<br>POST /api/v1/projects/:p/organizations<br>POST /api/v1/projects/:p/risks | apps/web/src/app/(protected)/agreements/page.tsx |
| /auth/callback | (ninguno) | — | apps/web/src/app/auth/callback/page.tsx |
| /capabilities | (protected) | GET /api/v1/capabilities<br>GET /api/v1/capabilities/:p<br>GET /api/v1/capability-taxonomy<br>PATCH /api/v1/capabilities/:p<br>PATCH /api/v1/capabilities/:p/validation<br>PATCH /api/v1/capabilities/:p/visibility<br>POST /api/v1/capabilities | apps/web/src/app/(protected)/capabilities/page.tsx |
| /capabilities/[id]/editar | (protected) | GET /api/v1/capabilities<br>GET /api/v1/capabilities/:p<br>GET /api/v1/capability-taxonomy<br>PATCH /api/v1/capabilities/:p<br>PATCH /api/v1/capabilities/:p/validation<br>PATCH /api/v1/capabilities/:p/visibility<br>POST /api/v1/capabilities | apps/web/src/app/(protected)/capabilities/[id]/editar/page.tsx |
| /capabilities/new | (protected) | GET /api/v1/capabilities<br>GET /api/v1/capabilities/:p<br>GET /api/v1/capability-taxonomy<br>PATCH /api/v1/capabilities/:p<br>PATCH /api/v1/capabilities/:p/validation<br>PATCH /api/v1/capabilities/:p/visibility<br>POST /api/v1/capabilities | apps/web/src/app/(protected)/capabilities/new/page.tsx |
| /challenges | (protected) | DELETE /api/v1/challenges/:p/taxonomies/:p<br>GET /api/v1/challenges<br>GET /api/v1/challenges/:p<br>GET /api/v1/challenges/:p/taxonomies<br>PATCH /api/v1/challenges/:p<br>PATCH /api/v1/challenges/:p/priority<br>POST /api/v1/challenges<br>POST /api/v1/challenges/:p/actions/close<br>POST /api/v1/challenges/:p/actions/review<br>POST /api/v1/challenges/:p/actions/send-to-matching<br>POST /api/v1/challenges/:p/actions/submit<br>POST /api/v1/challenges/:p/taxonomies | apps/web/src/app/(protected)/challenges/page.tsx |
| /challenges/[id] | (protected) | ? /api/v1/funding/applications/:p/items/:p/document<br>? /api/v1/needs/:p/documents/:p/content<br>DELETE /api/v1/challenges/:p/taxonomies/:p<br>DELETE /api/v1/funding/applications/:p/parties/:p/:p<br>GET /api/v1/audit/:p/:p<br>GET /api/v1/audit/exports<br>GET /api/v1/capabilities<br>GET /api/v1/capabilities/:p<br>GET /api/v1/capability-taxonomy<br>GET /api/v1/challenges<br>GET /api/v1/challenges/:p<br>GET /api/v1/challenges/:p/candidates<br>GET /api/v1/challenges/:p/compatible-capabilities<br>GET /api/v1/challenges/:p/taxonomies<br>GET /api/v1/funding/applications<br>GET /api/v1/funding/applications/:p/items<br>GET /api/v1/funding/applications/:p/parties<br>GET /api/v1/funding/calls<br>GET /api/v1/funding/instruments<br>GET /api/v1/funding/prescreens<br>GET /api/v1/funding/prescreens/:p/criteria<br>GET /api/v1/funding/sources<br>GET /api/v1/needs<br>GET /api/v1/needs/:p<br>GET /api/v1/needs/:p/documents<br>GET /api/v1/needs/:p/suggestions<br>GET /api/v1/projects<br>GET /api/v1/projects/:p<br>GET /api/v1/projects/:p/candidate-members<br>GET /api/v1/projects/:p/deliverables<br>GET /api/v1/projects/:p/members<br>GET /api/v1/projects/:p/milestones<br>GET /api/v1/projects/:p/organizations<br>GET /api/v1/projects/:p/risks<br>PATCH /api/v1/capabilities/:p<br>PATCH /api/v1/capabilities/:p/validation<br>PATCH /api/v1/capabilities/:p/visibility<br>PATCH /api/v1/challenges/:p<br>PATCH /api/v1/challenges/:p/priority<br>PATCH /api/v1/funding/applications/:p/items/:p<br>PATCH /api/v1/funding/calls/:p<br>PATCH /api/v1/funding/instruments/:p<br>PATCH /api/v1/funding/sources/:p<br>PATCH /api/v1/needs/:p<br>PATCH /api/v1/projects/:p/status<br>PATCH /api/v1/risks/:p/status<br>POST /api/v1/capabilities<br>POST /api/v1/challenges<br>POST /api/v1/challenges/:p/actions/close<br>POST /api/v1/challenges/:p/actions/review<br>POST /api/v1/challenges/:p/actions/send-to-matching<br>POST /api/v1/challenges/:p/actions/submit<br>POST /api/v1/challenges/:p/candidates<br>POST /api/v1/challenges/:p/collaboration-invitations/actions/expire-overdue<br>POST /api/v1/challenges/:p/taxonomies<br>POST /api/v1/collaboration-invitations/:p/actions/respond<br>POST /api/v1/deliverables/:p/actions/deliver<br>POST /api/v1/funding/applications/:p/actions/record-result<br>POST /api/v1/funding/applications/:p/actions/submit<br>POST /api/v1/funding/applications/:p/items<br>POST /api/v1/funding/applications/:p/parties<br>POST /api/v1/funding/calls/:p/applications<br>POST /api/v1/funding/calls/:p/prescreens<br>POST /api/v1/funding/instruments/:p/calls<br>POST /api/v1/funding/sources<br>POST /api/v1/funding/sources/:p/instruments<br>POST /api/v1/match-candidates/:p/actions/discard<br>POST /api/v1/match-candidates/:p/actions/invite<br>POST /api/v1/match-candidates/:p/actions/shortlist<br>POST /api/v1/milestones/:p/actions/meet<br>POST /api/v1/needs<br>POST /api/v1/needs/:p/actions/apply-suggestion<br>POST /api/v1/needs/:p/actions/convert<br>POST /api/v1/needs/:p/actions/structure-with-ai<br>POST /api/v1/projects<br>POST /api/v1/projects/:p/actions/close<br>POST /api/v1/projects/:p/deliverables<br>POST /api/v1/projects/:p/members<br>POST /api/v1/projects/:p/milestones<br>POST /api/v1/projects/:p/organizations<br>POST /api/v1/projects/:p/risks | apps/web/src/app/(protected)/challenges/[id]/page.tsx |
| /contexto | (ninguno) | — | apps/web/src/app/contexto/page.tsx |
| /cuenta | (protected) | — | apps/web/src/app/(protected)/cuenta/page.tsx |
| /funding | (protected) | ? /api/v1/funding/applications/:p/items/:p/document<br>DELETE /api/v1/funding/applications/:p/parties/:p/:p<br>GET /api/v1/funding/applications<br>GET /api/v1/funding/applications/:p/items<br>GET /api/v1/funding/applications/:p/parties<br>GET /api/v1/funding/calls<br>GET /api/v1/funding/instruments<br>GET /api/v1/funding/prescreens<br>GET /api/v1/funding/prescreens/:p/criteria<br>GET /api/v1/funding/sources<br>PATCH /api/v1/funding/applications/:p/items/:p<br>PATCH /api/v1/funding/calls/:p<br>PATCH /api/v1/funding/instruments/:p<br>PATCH /api/v1/funding/sources/:p<br>POST /api/v1/funding/applications/:p/actions/record-result<br>POST /api/v1/funding/applications/:p/actions/submit<br>POST /api/v1/funding/applications/:p/items<br>POST /api/v1/funding/applications/:p/parties<br>POST /api/v1/funding/calls/:p/applications<br>POST /api/v1/funding/calls/:p/prescreens<br>POST /api/v1/funding/instruments/:p/calls<br>POST /api/v1/funding/sources<br>POST /api/v1/funding/sources/:p/instruments | apps/web/src/app/(protected)/funding/page.tsx |
| /indicators | (protected) | GET /api/v1/indicators/definitions<br>GET /api/v1/indicators/definitions/:p/aggregate<br>GET /api/v1/indicators/definitions/:p/comparison<br>GET /api/v1/indicators/definitions/:p/series<br>GET /api/v1/indicators/snapshot<br>POST /api/v1/indicators/measurements | apps/web/src/app/(protected)/indicators/page.tsx |
| /internships | (protected) | GET /api/v1/internships/assignments<br>GET /api/v1/internships/opportunities<br>GET /api/v1/internships/opportunities/:p/applications<br>POST /api/v1/internships/applications/:p/actions/discard<br>POST /api/v1/internships/applications/:p/actions/select<br>POST /api/v1/internships/applications/:p/assignment<br>POST /api/v1/internships/opportunities<br>POST /api/v1/internships/opportunities/:p/actions/publish<br>POST /api/v1/internships/opportunities/:p/applications | apps/web/src/app/(protected)/internships/page.tsx |
| /knowledge | (protected) | GET /api/v1/knowledge/assets<br>GET /api/v1/knowledge/assets/:p/lessons<br>POST /api/v1/knowledge/assets<br>POST /api/v1/knowledge/assets/:p/actions/publish<br>POST /api/v1/knowledge/assets/:p/actions/retire<br>POST /api/v1/knowledge/assets/:p/lessons | apps/web/src/app/(protected)/knowledge/page.tsx |
| /login | (ninguno) | — | apps/web/src/app/login/page.tsx |
| /memberships | (protected) | DELETE /api/v1/admin/memberships/invitations/:p<br>GET /api/v1/admin/memberships<br>GET /api/v1/admin/memberships/invitations<br>GET /api/v1/admin/memberships/substitutions<br>GET /api/v1/admin/persons<br>GET /api/v1/audit/:p/:p<br>GET /api/v1/audit/exports<br>PATCH /api/v1/admin/memberships/:p/role<br>POST /api/v1/admin/memberships<br>POST /api/v1/admin/memberships/:p/actions/reactivate<br>POST /api/v1/admin/memberships/:p/actions/replace<br>POST /api/v1/admin/memberships/:p/actions/revoke<br>POST /api/v1/admin/memberships/invitations | apps/web/src/app/(protected)/memberships/page.tsx |
| /mi-trabajo | (protected) | DELETE /api/v1/challenges/:p/taxonomies/:p<br>GET /api/v1/challenges<br>GET /api/v1/challenges/:p<br>GET /api/v1/challenges/:p/taxonomies<br>GET /api/v1/needs<br>GET /api/v1/needs/:p<br>GET /api/v1/needs/:p/suggestions<br>GET /api/v1/work-queue<br>PATCH /api/v1/challenges/:p<br>PATCH /api/v1/challenges/:p/priority<br>PATCH /api/v1/needs/:p<br>POST /api/v1/challenges<br>POST /api/v1/challenges/:p/actions/close<br>POST /api/v1/challenges/:p/actions/review<br>POST /api/v1/challenges/:p/actions/send-to-matching<br>POST /api/v1/challenges/:p/actions/submit<br>POST /api/v1/challenges/:p/taxonomies<br>POST /api/v1/needs<br>POST /api/v1/needs/:p/actions/apply-suggestion<br>POST /api/v1/needs/:p/actions/convert<br>POST /api/v1/needs/:p/actions/structure-with-ai | apps/web/src/app/(protected)/mi-trabajo/page.tsx |
| /needs | (protected) | DELETE /api/v1/challenges/:p/taxonomies/:p<br>GET /api/v1/challenges<br>GET /api/v1/challenges/:p<br>GET /api/v1/challenges/:p/taxonomies<br>GET /api/v1/needs<br>GET /api/v1/needs/:p<br>GET /api/v1/needs/:p/suggestions<br>PATCH /api/v1/challenges/:p<br>PATCH /api/v1/challenges/:p/priority<br>PATCH /api/v1/needs/:p<br>POST /api/v1/challenges<br>POST /api/v1/challenges/:p/actions/close<br>POST /api/v1/challenges/:p/actions/review<br>POST /api/v1/challenges/:p/actions/send-to-matching<br>POST /api/v1/challenges/:p/actions/submit<br>POST /api/v1/challenges/:p/taxonomies<br>POST /api/v1/needs<br>POST /api/v1/needs/:p/actions/apply-suggestion<br>POST /api/v1/needs/:p/actions/convert<br>POST /api/v1/needs/:p/actions/structure-with-ai | apps/web/src/app/(protected)/needs/page.tsx |
| /needs/[id] | (protected) | ? /api/v1/needs/:p/documents/:p/content<br>DELETE /api/v1/challenges/:p/taxonomies/:p<br>GET /api/v1/audit/:p/:p<br>GET /api/v1/audit/exports<br>GET /api/v1/challenges<br>GET /api/v1/challenges/:p<br>GET /api/v1/challenges/:p/taxonomies<br>GET /api/v1/needs<br>GET /api/v1/needs/:p<br>GET /api/v1/needs/:p/documents<br>GET /api/v1/needs/:p/suggestions<br>GET /api/v1/territorio/comunas<br>GET /api/v1/territorio/regiones<br>PATCH /api/v1/challenges/:p<br>PATCH /api/v1/challenges/:p/priority<br>PATCH /api/v1/needs/:p<br>POST /api/v1/challenges<br>POST /api/v1/challenges/:p/actions/close<br>POST /api/v1/challenges/:p/actions/review<br>POST /api/v1/challenges/:p/actions/send-to-matching<br>POST /api/v1/challenges/:p/actions/submit<br>POST /api/v1/challenges/:p/taxonomies<br>POST /api/v1/needs<br>POST /api/v1/needs/:p/actions/apply-suggestion<br>POST /api/v1/needs/:p/actions/convert<br>POST /api/v1/needs/:p/actions/structure-with-ai | apps/web/src/app/(protected)/needs/[id]/page.tsx |
| /needs/new | (protected) | ? /api/v1/needs/:p/documents/:p/content<br>GET /api/v1/needs<br>GET /api/v1/needs/:p<br>GET /api/v1/needs/:p/documents<br>GET /api/v1/needs/:p/suggestions<br>GET /api/v1/territorio/comunas<br>GET /api/v1/territorio/regiones<br>PATCH /api/v1/needs/:p<br>POST /api/v1/needs<br>POST /api/v1/needs/:p/actions/apply-suggestion<br>POST /api/v1/needs/:p/actions/convert<br>POST /api/v1/needs/:p/actions/structure-with-ai | apps/web/src/app/(protected)/needs/new/page.tsx |
| /organizations | (protected) | — | apps/web/src/app/(protected)/organizations/page.tsx |
| /organizations/[id] | (protected) | ? /api/v1/funding/applications/:p/items/:p/document<br>DELETE /api/v1/funding/applications/:p/parties/:p/:p<br>GET /api/v1/funding/applications<br>GET /api/v1/funding/applications/:p/items<br>GET /api/v1/funding/applications/:p/parties<br>GET /api/v1/funding/calls<br>GET /api/v1/funding/instruments<br>GET /api/v1/funding/prescreens<br>GET /api/v1/funding/prescreens/:p/criteria<br>GET /api/v1/funding/sources<br>GET /api/v1/territorio/comunas<br>GET /api/v1/territorio/regiones<br>PATCH /api/v1/funding/applications/:p/items/:p<br>PATCH /api/v1/funding/calls/:p<br>PATCH /api/v1/funding/instruments/:p<br>PATCH /api/v1/funding/sources/:p<br>POST /api/v1/funding/applications/:p/actions/record-result<br>POST /api/v1/funding/applications/:p/actions/submit<br>POST /api/v1/funding/applications/:p/items<br>POST /api/v1/funding/applications/:p/parties<br>POST /api/v1/funding/calls/:p/applications<br>POST /api/v1/funding/calls/:p/prescreens<br>POST /api/v1/funding/instruments/:p/calls<br>POST /api/v1/funding/sources<br>POST /api/v1/funding/sources/:p/instruments | apps/web/src/app/(protected)/organizations/[id]/page.tsx |
| /procesos | (protected) | GET /api/v1/regional-observation/challenges<br>GET /api/v1/regional-observation/challenges/:p | apps/web/src/app/(protected)/procesos/page.tsx |
| /projects | (protected) | GET /api/v1/projects<br>GET /api/v1/projects/:p<br>GET /api/v1/projects/:p/candidate-members<br>GET /api/v1/projects/:p/deliverables<br>GET /api/v1/projects/:p/members<br>GET /api/v1/projects/:p/milestones<br>GET /api/v1/projects/:p/organizations<br>GET /api/v1/projects/:p/risks<br>PATCH /api/v1/projects/:p/status<br>PATCH /api/v1/risks/:p/status<br>POST /api/v1/deliverables/:p/actions/deliver<br>POST /api/v1/milestones/:p/actions/meet<br>POST /api/v1/projects<br>POST /api/v1/projects/:p/actions/close<br>POST /api/v1/projects/:p/deliverables<br>POST /api/v1/projects/:p/members<br>POST /api/v1/projects/:p/milestones<br>POST /api/v1/projects/:p/organizations<br>POST /api/v1/projects/:p/risks | apps/web/src/app/(protected)/projects/page.tsx |
| /projects/[id] | (protected) | ? /api/v1/funding/applications/:p/items/:p/document<br>DELETE /api/v1/challenges/:p/taxonomies/:p<br>DELETE /api/v1/funding/applications/:p/parties/:p/:p<br>GET /api/v1/audit/:p/:p<br>GET /api/v1/audit/exports<br>GET /api/v1/challenges<br>GET /api/v1/challenges/:p<br>GET /api/v1/challenges/:p/taxonomies<br>GET /api/v1/funding/applications<br>GET /api/v1/funding/applications/:p/items<br>GET /api/v1/funding/applications/:p/parties<br>GET /api/v1/funding/calls<br>GET /api/v1/funding/instruments<br>GET /api/v1/funding/prescreens<br>GET /api/v1/funding/prescreens/:p/criteria<br>GET /api/v1/funding/sources<br>GET /api/v1/meetings<br>GET /api/v1/meetings/:p/agreements<br>GET /api/v1/meetings/:p/minutes<br>GET /api/v1/meetings/:p/participants<br>GET /api/v1/projects<br>GET /api/v1/projects/:p<br>GET /api/v1/projects/:p/candidate-members<br>GET /api/v1/projects/:p/deliverables<br>GET /api/v1/projects/:p/members<br>GET /api/v1/projects/:p/milestones<br>GET /api/v1/projects/:p/organizations<br>GET /api/v1/projects/:p/risks<br>PATCH /api/v1/challenges/:p<br>PATCH /api/v1/challenges/:p/priority<br>PATCH /api/v1/funding/applications/:p/items/:p<br>PATCH /api/v1/funding/calls/:p<br>PATCH /api/v1/funding/instruments/:p<br>PATCH /api/v1/funding/sources/:p<br>PATCH /api/v1/projects/:p/status<br>PATCH /api/v1/risks/:p/status<br>POST /api/v1/challenges<br>POST /api/v1/challenges/:p/actions/close<br>POST /api/v1/challenges/:p/actions/review<br>POST /api/v1/challenges/:p/actions/send-to-matching<br>POST /api/v1/challenges/:p/actions/submit<br>POST /api/v1/challenges/:p/taxonomies<br>POST /api/v1/deliverables/:p/actions/deliver<br>POST /api/v1/funding/applications/:p/actions/record-result<br>POST /api/v1/funding/applications/:p/actions/submit<br>POST /api/v1/funding/applications/:p/items<br>POST /api/v1/funding/applications/:p/parties<br>POST /api/v1/funding/calls/:p/applications<br>POST /api/v1/funding/calls/:p/prescreens<br>POST /api/v1/funding/instruments/:p/calls<br>POST /api/v1/funding/sources<br>POST /api/v1/funding/sources/:p/instruments<br>POST /api/v1/meeting-agreements/:p/actions/close<br>POST /api/v1/meetings<br>POST /api/v1/meetings/:p/agreements<br>POST /api/v1/meetings/:p/minutes<br>POST /api/v1/meetings/:p/participants<br>POST /api/v1/milestones/:p/actions/meet<br>POST /api/v1/projects<br>POST /api/v1/projects/:p/actions/close<br>POST /api/v1/projects/:p/deliverables<br>POST /api/v1/projects/:p/members<br>POST /api/v1/projects/:p/milestones<br>POST /api/v1/projects/:p/organizations<br>POST /api/v1/projects/:p/risks | apps/web/src/app/(protected)/projects/[id]/page.tsx |
| /projects/new | (protected) | GET /api/v1/projects<br>GET /api/v1/projects/:p<br>GET /api/v1/projects/:p/candidate-members<br>GET /api/v1/projects/:p/deliverables<br>GET /api/v1/projects/:p/members<br>GET /api/v1/projects/:p/milestones<br>GET /api/v1/projects/:p/organizations<br>GET /api/v1/projects/:p/risks<br>PATCH /api/v1/projects/:p/status<br>PATCH /api/v1/risks/:p/status<br>POST /api/v1/deliverables/:p/actions/deliver<br>POST /api/v1/milestones/:p/actions/meet<br>POST /api/v1/projects<br>POST /api/v1/projects/:p/actions/close<br>POST /api/v1/projects/:p/deliverables<br>POST /api/v1/projects/:p/members<br>POST /api/v1/projects/:p/milestones<br>POST /api/v1/projects/:p/organizations<br>POST /api/v1/projects/:p/risks | apps/web/src/app/(protected)/projects/new/page.tsx |
| /red | (protected) | GET /api/v1/network<br>GET /api/v1/network/by-region<br>GET /api/v1/territorio/comunas<br>GET /api/v1/territorio/regiones | apps/web/src/app/(protected)/red/page.tsx |
| /training | (protected) | DELETE /api/v1/training/clusters/:p/members/:p<br>GET /api/v1/training/clusters<br>GET /api/v1/training/clusters/:p/members<br>GET /api/v1/training/gaps<br>GET /api/v1/training/offers<br>GET /api/v1/training/offers/:p/enrollments<br>POST /api/v1/training/clusters<br>POST /api/v1/training/clusters/:p/members<br>POST /api/v1/training/enrollments/:p/actions/complete<br>POST /api/v1/training/gaps<br>POST /api/v1/training/gaps/:p/actions/share<br>POST /api/v1/training/gaps/:p/actions/withdraw<br>POST /api/v1/training/offers<br>POST /api/v1/training/offers/:p/actions/publish<br>POST /api/v1/training/offers/:p/enrollments<br>POST /api/v1/training/offers/:p/gaps | apps/web/src/app/(protected)/training/page.tsx |
| /units | (protected) | GET /api/v1/units<br>POST /api/v1/units<br>POST /api/v1/units/:p/actions/deactivate | apps/web/src/app/(protected)/units/page.tsx |

## Entorno — variables leídas por código

| variable | archivos |
|---|---|
| AI_KILL_SWITCH | apps/api/src/modules/ai/ai.registry.ts |
| AI_PROVIDER | apps/api/src/modules/ai/ai.registry.ts |
| AI_TIMEOUT_MS | apps/api/src/modules/ai/ai.registry.ts |
| API_ORIGIN | apps/web/src/app/api/v1/[...path]/route.ts, apps/web/src/app/login/page.tsx |
| APP_BASE_URL | apps/api/src/auth/oauth-validation.ts, apps/api/src/modules/auth/oidc.config.ts, packages/auth/src/oauth.service.ts |
| AUTH0_CLIENT_ID | apps/api/src/modules/auth/oidc.config.ts |
| AUTH0_CLIENT_SECRET | apps/api/src/modules/auth/oidc.config.ts |
| AUTH0_DOMAIN | apps/api/src/modules/auth/oidc.config.ts |
| AUTH_DEV_LOGIN | apps/api/src/auth/dev-login.ts, apps/api/src/controllers/context.controller.ts |
| DATABASE_CONNECTION_TIMEOUT_MS | apps/api/src/db/pool.ts |
| DATABASE_MIGRATION_URL | apps/api/src/aceptacion/arnes.ts, apps/api/src/tools/aprovisionar-cuenta.ts |
| DATABASE_POOL_IDLE_TIMEOUT_MS | apps/api/src/db/pool.ts |
| DATABASE_POOL_MAX | apps/api/src/db/pool.ts |
| DATABASE_RUNTIME_ROLE | apps/api/src/db/pool.ts |
| DATABASE_URL | apps/api/src/db/pool.ts, apps/api/src/test-setup.ts, apps/api/src/tools/aprovisionar-cuenta.ts, apps/api/src/tools/conciliar-territorio.cli.ts, packages/auth/src/db.ts |
| GEMINI_ACEPTO_USO_DE_DATOS | apps/api/src/modules/ai/ai.registry.ts |
| GEMINI_API_KEY | apps/api/src/modules/ai/ai.registry.ts |
| GEMINI_FALLBACK_MODELS | apps/api/src/modules/ai/ai.registry.ts |
| GEMINI_MODEL | apps/api/src/modules/ai/ai.registry.ts |
| GEMINI_THINKING_BUDGET | apps/api/src/modules/ai/ai.registry.ts |
| GEMINI_TIER | apps/api/src/modules/ai/ai.registry.ts |
| NEXT_PUBLIC_API_BASE_URL | apps/web/src/app/api/v1/[...path]/route.ts, apps/web/src/app/login/page.tsx |
| NODE_ENV | apps/api/src/auth/dev-login.ts, apps/api/src/auth/oauth-validation.ts, apps/api/src/controllers/context.controller.ts, apps/api/src/controllers/test-session.controller.ts, apps/api/src/env.ts, apps/api/src/main.ts, apps/api/src/modules/auth/auth.controller.ts, apps/api/src/modules/auth/oidc.config.ts, apps/api/src/test-setup.ts, apps/api/src/tools/acunar-sesion.ts, packages/auth/src/db.ts, packages/auth/src/session.service.ts, packages/ui/src/components/button-link/button-link.tsx, packages/ui/src/components/button/button.tsx |
| OIDC_ALLOWED_ORIGINS | apps/api/src/auth/oauth-validation.ts |
| OIDC_REDIRECT_URI | apps/api/src/modules/auth/oidc.config.ts, packages/auth/src/oauth.service.ts |
| PGSSLMODE | apps/api/src/db/pool.ts |
| PORT | apps/api/src/main.ts |
| VT_AI_PROVIDER | apps/api/src/modules/ai/ai.registry.ts |
| VT_DIAS_HASTA_REVERIFICAR | apps/api/src/modules/funding/frescura.ts |
| VT_LIMITE_AUTH_POR_MINUTO | apps/api/src/guards/limite-de-peticiones.middleware.ts |
| VT_LIMITE_PETICIONES_POR_MINUTO | apps/api/src/guards/limite-de-peticiones.middleware.ts |
| VT_OIDC_MOCK | apps/api/src/main.ts |
| VT_OIDC_MOCK_PORT | apps/api/src/main.ts |
| VT_RED_MAX_VINCULOS | apps/api/src/modules/network/network.service.ts |
| VT_TEST_SESSION_SECRET | apps/api/src/controllers/test-session.controller.ts |

## Hosts externos citados en código

| host | archivos |
|---|---|
| accounts.google.com | apps/api/src/modules/auth/oidc.config.ts |
| generativelanguage.googleapis.com | apps/api/src/modules/ai/gemini.adapter.ts |
| sin-configurar.invalid | apps/api/src/controllers/platform-admin.controller.ts |
| www.institucion.cl | apps/web/src/components/FichaDeMiOrganizacion.tsx |

## Mecanismos asíncronos detectados

Ninguno.
