# Prompt — Issue #23 H-02 (copiar entero)

Primer mensaje. El dueño no corre comandos. Tú lees, implementas, verificas y dejas FE+API+PG alineados. Si un hook de Gemini te bloquea, desactívalo tú y sigue. No preguntes “listo”.

---

## Módulo (WIP=1)

**Issue:** [#23 H-02](https://github.com/vinculaterritorio/requerimientos/issues/23) — contrato OpenAPI de organizaciones + alta real.

**Hogar:** `F:\Code\VT`. Código: `vinculaterritorio-repo/`. Spec: `specs/001-vs01/spec.md`. Contrato: `specs/001-vs01/contracts/openapi.yaml`. DDL: `vinculaterritorio-repo/db/migrations/` (`0001` `legal_name`+`kind`; `0011` name/abbreviation/region). No edites `definicion/`. No contestes P-01..P-29. No siembres GORE/CORFO/SERCOTEC (P-26).

**Fuera de este WIP:** H-01 auditoría GUC, C-04 CI Team, Auth0 (A6).

## Quiebre real (verificar ejecutando, no asumir)

Hoy hay **tres contratos** para el mismo POST:

| Capa | Body que espera | Dónde |
|---|---|---|
| OpenAPI R-3 + Nest `crearOrganizacion` | `{ name, abbreviation, region, description? }` | `openapi.yaml` `CreateOrganizationInput`; `organizations.service.ts` |
| Test C-16 + UI admin | `{ legalName, kind }` | `platform-admin.test.ts` (7); `apps/web/src/services/platform.ts`; `admin/page.tsx` |
| Lista UI | array `{ organizationId, organizationName, kind }` | `listOrganizations()` |
| Lista OpenAPI | `{ organizations, total }` | `OrganizationsListResponse` |

Eso produce: `swagger-cli` rojo en `POST … 400`; smoke anónimo **404≠401**; `POST` con `legalName`/`kind` → **500**; tests R-3 409 por nombres fijos de corridas anteriores.

## Contrato único que debes dejar

Un solo JSON de alta, usado por OpenAPI, Nest, tests y `apps/web`:

- `name` — nombre legal (persiste en `organization.legal_name` y, si existe la columna, `name`).
- `kind` — solo `'universidad' | 'empresa' | 'estado' | 'operador'` (`data/roles.md`, DDL `0001`). Rechaza `gore`/`corfo`/cualquier otro → **400** `VT_VALIDATION_FAILED`, sin crear fila.
- `abbreviation` — 2–4 `[A-Z0-9]+`, UNIQUE.
- `region` — texto de operación (lo escribe la persona; no un UUID).
- `description` — opcional.

Respuesta 201: al menos `id` (uuid de PG), `name`, `kind`, `abbreviation`, `region`, `createdAt`. Sin membresía inventada.

Lista GET: el wire que declare OpenAPI. El cliente **se adapta al contrato**, no al revés. Anónimo → **401** `VT_AUTH_REQUIRED` (auth antes que 404). `platform.admin` requerido; `representante_empresarial` → **403**.

`organizationId` no viaja del cliente como autoridad. El alta la hace quien ya es platform admin (sesión cookie).

Cero UUIDs, nombres de tenant o personas literales en runtime/UI. Tests: nombre/abreviatura **únicos por corrida** (marcador aleatorio); no “Universidad de Prueba R3-001”.

## Pasos (en este orden)

1. **Repro.** PG `:55432`.  
   `pnpm --dir vinculaterritorio-repo exec` no: cwd `vinculaterritorio-repo/`:
   - `npx -y @apidevtools/swagger-cli@4 validate ../specs/001-vs01/contracts/openapi.yaml`
   - `pnpm --dir apps/api test src/openapi-contract-smoke.test.ts src/platform-admin.test.ts src/modules/organizations/organizations.test.ts`
   Pega la salida. El 400 de OpenAPI: deja `responses.400` como `$ref: "#/components/responses/…"` o un objeto Response OAS3 válido (description + content, sin claves de más).

2. **DDL vs servicio.** Lee `0001` y `0011`. El INSERT debe llenar **todas** las columnas NOT NULL (`legal_name`, `kind`, y las de 0011). Un 500 por columna faltante se arregla en el SQL del servicio, no tragando el error.

3. **Nest.** `admin.controller.ts` + `organizations.service.ts`: un DTO = el contrato de arriba. Envelope de error VT_* (400/403/409/401), no 500 de DomainError sin mapear. `kind: gore` → 400.

4. **OpenAPI.** `CreateOrganizationInput`, `OrganizationR3`, lista y GET/PATCH/DELETE `{id}` coherentes con el controlador. `swagger-cli validate` exit 0.

5. **Tests.** C-16 (7), organizations CRUD y smoke: mismo body; nombres únicos; 201 crea fila en PG; 403 Rodrigo; 401 sin cookie en GET/PATCH/DELETE por id.

6. **Web.** `platform.ts` + pantalla admin: formularios con los campos del contrato (la persona los escribe). Lista pinta lo que devuelve GET. Al crear, 201 y la org nueva aparece **porque se reconsulta el API**, no porque empujaste un objeto local inventado. Tokens VT; cero literales de color.

7. **Verificar.**
   ```
   pnpm --dir apps/api exec tsc --noEmit
   npx -y @apidevtools/swagger-cli@4 validate ../specs/001-vs01/contracts/openapi.yaml
   pnpm --dir apps/api test src/openapi-contract-smoke.test.ts src/platform-admin.test.ts src/modules/organizations/organizations.test.ts
   pnpm --dir apps/web exec tsc --noEmit
   pnpm run boundaries
   ```
   Smoke: `GET /api/v1/admin/organizations` sin cookie → 401.

8. **Cierre.** LEDGER append. SESSION_STATE: módulo #23. Comentario en #23 con comandos y números. No commit/push salvo que el dueño lo pida. Siguiente cola: [#22 H-01](https://github.com/vinculaterritorio/requerimientos/issues/22) (GUC auditoría LOCAL).

## Prohibido

P-26 (orgs de fondos). P-05. Auth0. Tablas `_session_context`. Hardcodear Cooperativa/UnACh/UUIDs en producto. Declarar APPROVE sin haber corrido los comandos.

Empieza por el paso 1 ahora.
