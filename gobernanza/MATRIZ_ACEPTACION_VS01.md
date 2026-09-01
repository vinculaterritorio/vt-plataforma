# Matriz de aceptación VS-01 (T-QA)

Contrato ejecutable del gate T-QA. Personas = corpus `data/roles.md` §3 (no admin/member).
Harness HTTP: `vinculaterritorio-repo/apps/api/src/aceptacion.qa.test.ts`.
Harness UI: `vinculaterritorio-repo/apps/web/e2e/vs01-aceptacion.spec.ts`.
Stack: PG `:55432` `vt_dev` · API Nest (puerto de prueba o `:3001`) · mock OIDC · web `:3000`.

Fuera de T-QA: IA HITL, conversión en UI, CHECK 0004, Auth0 real, PolicyGuard rico (P-05).
P-05: no pintar «Compartible con ST».

## Personas

| Persona | Sub OIDC | Rol(es) | Tras login | GET /needs | Negativo |
|---|---|---|---|---|---|
| María Fuentes | `google-oauth2\|123456` | `gestor_institucional` UnACh + `gestor_regional` ST Ñuble | chip «Elegir contexto»; contexts = 2 activas (revocada excluida) | UnACh: solo frambuesa/San Carlos. ST: `[]` | activate Andes SpA → 403 `VT_CONTEXT_INVALID` |
| Rodrigo Pérez | `google-oauth2\|rodrigo` | `representante_empresarial` Agrícola | 1 contexto | solo miel/Quillón; **cero** frambuesa | GET need UnACh → 404 |
| Carla Muñoz | `google-oauth2\|carla` | `gestor_institucional` UBB | 1 contexto | `[]` | no ve Agrícola ni UnACh |

UUIDs: `apps/api/src/mocks/mock-corpus.ts` / `db/seed-dev.sql`.

## Flujo HTTP (OpenAPI manda)

Por cada persona:

1. `GET /auth/login?login_hint=<sub>` → OIDC → callback → cookie `vt_sid` HttpOnly SameSite=Lax.
2. `GET /session` 200: `displayName` = `person.full_name` del seed (no «Mock User»); `activeContext: null` hasta activate.
3. `GET /contexts` array plano; ids uuid del seed; revocada ausente.
4. `POST /contexts/actions/activate` `{membershipId}` → 200 Session; `organizationId` del body **ignorado** (ADR-026).
5. `GET /needs` array plano (no `{total,needs}`); aislamiento por tenant.
6. `POST /needs` 201 `draft`+`private`; `GET /needs/{id}`; `PATCH` no cambia `originalText` ni `visibility`.
7. Sin cookie → **401** `VT_AUTH_REQUIRED` (no 400).
8. Logout → cookie muerta (`GET /session` 401).

Convertir (si el endpoint existe): `POST /needs/{id}/actions/convert` 201 + `GET /challenges/{id}` 200. La pantalla `/challenges` placeholder no bloquea.

## Flujo UI (mismo login — no cookie inventada)

`:3000/login` → botones del corpus → chip pinta **Etiqueta UI** (`services/roles.ts`) → lista coherente con el paso 5 → CTA `/needs/new` **no 404** → crear borrador y volver a verlo. Sin contexto: botón «Elegir contexto» (CU-1).
