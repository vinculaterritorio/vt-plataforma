# VinculaTerritorio — repositorio inicial

Esqueleto listo para el primer push, preparado durante el Día 1 mientras se crean las cuentas de Digital Ventures. **Nada aquí se creó en una cuenta personal**: son archivos locales que se suben una vez exista la organización (E1-WP01).

## Estado

| Artefacto | Estado |
|---|---|
| 10 ADR técnicos formalizados | ✅ `docs/adr/` |
| Migraciones de base de datos | ✅ Aplicadas y verificadas en PostgreSQL 14 local |
| RLS y aislamiento multi-tenant | ✅ **8/8 controles en verde, con control negativo** |
| Regla de fronteras entre módulos | ✅ Script probado en positivo y en negativo |
| CI/CD | ✅ Escrito; se ejecuta cuando exista el repositorio |
| OpenTofu dev/staging | ✅ Escrito; requiere proyecto GCP |
| Aplicaciones web/api/worker | 🔴 Sólo estructura; se implementan en Sprint 0 |

## Primeros pasos cuando existan las cuentas

```bash
# 1. Crear el repositorio bajo la organización de Digital Ventures (nunca personal)
#    Org decidida el 2026-08-25: dv-cl (ver GOBERNANZA_A4_..., §1 ter y §3 bis)
gh repo create dv-cl/vinculaterritorio --private

# 2. Subir este esqueleto
git init && git add . && git commit -m "chore: estructura inicial, ADR y base de datos"
git remote add origin https://github.com/dv-cl/vinculaterritorio.git && git push -u origin main

# 3. Proteger main: exigir PR, checks y CODEOWNERS
gh api -X PUT repos/dv-cl/vinculaterritorio/branches/main/protection \
  -F required_pull_request_reviews.require_code_owner_reviews=true \
  -F required_status_checks.strict=true

# 4. Cargar el backlog VS-01 (51 ítems trazados)
python3 ~/Desktop/VinculaTerritorio/03_Ejecucion/D1_Backlog/D1_carga_github_issues.py --repo dv-cl/vinculaterritorio
```

## Verificar el aislamiento en local

Requiere PostgreSQL. Levanta una instancia efímera propia, sin tocar tu base de datos:

```bash
export PGDATA=/tmp/vtpg PGPORT=54329 SOCK=/tmp/vtsock
mkdir -p "$PGDATA" "$SOCK" && initdb -D "$PGDATA" -U vt_migrator --auth=trust
pg_ctl -D "$PGDATA" -o "-p $PGPORT -k $SOCK -c listen_addresses=''" start
export PGHOST=$SOCK PGUSER=vt_migrator
createdb vt_test
for f in db/migrations/*.sql; do psql -d vt_test -v ON_ERROR_STOP=1 -f "$f"; done
psql -d vt_test -f db/tests/seed-test-tenants.sql
psql -d vt_test -f db/tests/cross-tenant.sql   # debe imprimir 8 PASA y ningún FALLA
pg_ctl -D "$PGDATA" stop && rm -rf "$PGDATA" "$SOCK"
```

## Reglas que no se negocian

1. **Ningún activo en cuentas personales.** Repositorio, GCP, Auth0 y dominios pertenecen a Digital Ventures (E1-WP01).
2. **Ningún secreto en el repositorio.** Todo en Secret Manager (VT-SEC-SECRET-001); CI lo verifica.
3. **La aplicación nunca se conecta como `vt_migrator`**, ni las migraciones como `vt_app_runtime` (ADR-043).
4. **Ninguna consulta de dominio sin `RequestContext`** (ADR-026), y ninguna acción sin aserción de política (ADR-027).
5. **La suite cross-tenant en verde es condición de merge.** Una fuga entre tenants es bloqueador absoluto de liberación.
6. **Los ADR no contradicen el baseline.** Apartarse de una decisión congelada exige CR-VT-XXXX.

## Entorno local

```bash
pnpm install
cp apps/api/.env.example apps/api/.env
pnpm dev      # base de datos + API (3001) + frontend (3000)
```

Entra por <http://localhost:3000>. Detalle, roles de base de datos y diferencias con el
stack rector: [`docs/entorno-local.md`](docs/entorno-local.md).

## CI/CD — GitHub Actions

Cada push a `main` o `dev` ejecuta automáticamente:

1. **Test & Verify** — linter, type checks, tests unitarios e integración, boundary checks, contrast validation
2. **Build** — construcción de todos los paquetes
3. **Deploy to Vercel** — solo en `main` cuando los tests pasan

### Configuración de secrets

Para que el deployment a Vercel funcione, configura en GitHub:

```bash
gh secret set VERCEL_TOKEN --body "<token>"
gh secret set VERCEL_ORG_ID --body "<org-id>"
gh secret set VERCEL_PROJECT_ID --body "<project-id>"
```

Obtén los valores:
- `VERCEL_TOKEN`: crea en https://vercel.com/account/tokens
- `VERCEL_ORG_ID` y `VERCEL_PROJECT_ID`: ejecuta `vercel link` localmente, están en `.vercel/project.json`

### Verificaciones que deben pasar

Antes de mergear a `main`:

- ✅ `pnpm test` (todos los tests pasan)
- ✅ `pnpm run boundaries` (no hay violaciones de módulos)
- ✅ `pnpm run check:contrast` (39/39 contraste AA)
- ✅ `swagger-cli validate` (OpenAPI spec es válida)

Estas verificaciones se ejecutan automáticamente en el CI. Para correr localmente:

```bash
pnpm test
pnpm run boundaries
pnpm run check:contrast
npm install -g @apidevtools/swagger-cli
swagger-cli validate ../specs/001-vs01/contracts/openapi.yaml
```

### Branch protection

Proteger `main` requiere que CI pase antes de mergear:

```bash
gh api -X PUT repos/<owner>/<repo>/branches/main/protection \
  -F required_status_checks.strict=true \
  -F required_status_checks.contexts='["test / Test & Verify","build / Build"]'
```
