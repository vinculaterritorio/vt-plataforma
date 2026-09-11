# Comentario para Issue #23 H-02 (contrato OpenAPI de organizaciones)

## Resumen

Un solo JSON de alta, usado por OpenAPI, Nest, tests y `apps/web`:

`{ name, kind, abbreviation, region, description? }`

- `kind` solo `universidad` | `empresa` | `estado` | `operador`. `gore` → 400 `VT_VALIDATION_FAILED`, sin fila.
- INSERT llena `legal_name`, `kind`, `name`, `abbreviation`, `region` (DDL 0001 + 0011).
- 201: `id`, `name`, `kind`, `abbreviation`, `region`, `createdAt`. Sin membresía inventada.
- GET lista: `{ organizations, total }`. El cliente se adapta.
- Anónimo GET/PATCH/DELETE `{id}` → 401 `VT_AUTH_REQUIRED`. Rodrigo → 403.

`AdminModule` quedó importado en `AppModule` (antes el CRUD HTTP no se registraba).

## Comandos (cwd `vinculaterritorio-repo/`)

```
npx -y @apidevtools/swagger-cli@4 validate ../specs/001-vs01/contracts/openapi.yaml
# → valid

pnpm --dir apps/api exec tsc --noEmit
# → 0

pnpm --dir apps/web exec tsc --noEmit
# → 0

pnpm --dir apps/api test src/openapi-contract-smoke.test.ts src/platform-admin.test.ts src/modules/organizations/organizations.test.ts
# → 70 passed (70) · 3 files

pnpm run boundaries
# → 8 módulos, sin cruces
```

GET `/api/v1/admin/organizations` sin cookie: **401** (smoke + C-16). `:3001` no estaba arriba en el host; la prueba HTTP es Nest de vitest contra PG `:55432`.

Nombres/abreviaturas únicos por corrida. Cero seed GORE/CORFO/SERCOTEC. Ledger **L-090**. Sin commit/push.

Siguiente cola: #24 H-03 (#22 H-01 ya cerrado en paralelo por Antigravity).
