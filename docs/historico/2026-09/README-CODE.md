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

## Verificar de verdad: la etapa 7

Un solo comando construye la base **desde cero**, corre las diez suites SQL de
ataque, la suite de la aplicación, los tipos, el lint y el build del front. Es el
mismo guion que ejecuta GitHub Actions, y por eso se puede probar antes de
subirlo:

```bash
docker run -d --name vt_ci_pg -e POSTGRES_PASSWORD=vt_password_dev -p 55433:5432 postgres:18-alpine
PSQL_BIN="docker exec -i vt_ci_pg psql" PGPORT_APP=55433 bash scripts/verificacion-autoritativa.sh
```

Con `SALTAR_APP=1` comprueba sólo la base, que tarda un minuto.

**Las instrucciones que había aquí antes no funcionaban**, y conviene saber por
qué antes de reescribirlas de memoria:

- sembraban los tenants de prueba conectándose como `vt_migrator`, y `need` lleva
  `FORCE ROW LEVEL SECURITY`, que aplica RLS **también al dueño de la tabla**. El
  `INSERT` es rechazado. El guion se conecta como superusuario y deja que cada
  suite haga su propio `SET ROLE vt_app_runtime`, que es el rol con el que
  quieren medir;
- daban por hecho que las suites comparten base. No pueden: los tenants de prueba
  chocan por clave única con los datos de desarrollo, y las nueve suites de
  módulo usan justamente esos datos de desarrollo. Cada suite corre sobre un clon
  recién hecho, y no es lujo: con base compartida el resultado depende del orden;
- `cross-tenant.sql` imprime `PASA`/`FALLA`, pero las otras nueve **no imprimen
  veredicto**: rotulan bloques y llevan `ON_ERROR_STOP off`, así que `psql`
  termina en 0 pase lo que pase. `scripts/juzgar-suite-sql.mjs` lee la convención
  —lo rotulado «DEBE FALLAR» tiene que ser rechazado por el motor, lo rotulado
  «DEBE PASAR» no— y devuelve un código de salida de verdad.

## Reglas que no se negocian

1. **Ningún activo en cuentas personales.** Repositorio, GCP, Auth0 y dominios pertenecen a Digital Ventures (E1-WP01).
2. **Ningún secreto en el repositorio.** Todo en Secret Manager (VT-SEC-SECRET-001); CI lo verifica.
3. **La aplicación nunca se conecta como `vt_migrator`**, ni las migraciones como `vt_app_runtime` (ADR-043).
4. **Ninguna consulta de dominio sin `RequestContext`** (ADR-026), y ninguna acción sin aserción de política (ADR-027).
5. **La suite cross-tenant en verde es condición de merge.** Una fuga entre tenants es bloqueador absoluto de liberación.
6. **Los ADR no contradicen el baseline.** Apartarse de una decisión congelada exige CR-VT-XXXX.
7. **El esquema sólo avanza** (ADR-072): no hay migraciones de vuelta, y las que
   ya corrieron están selladas. Antes de migrar una base **que ya tiene datos**,
   [`docs/migrar-sobre-datos.md`](docs/migrar-sobre-datos.md): dos migraciones
   pueden fallar por filas previas, con los errores literales y la consulta que
   nombra las filas. Sobre una base desde cero no aplica nada de eso.

## Entorno local

```bash
pnpm install
cp apps/api/.env.example apps/api/.env
pnpm dev      # base de datos + API (3001) + frontend (3000)
```

Entra por <http://localhost:3000>: eso es ahora la **landing publica**. La home de
trabajo se mudo a `/mi-trabajo`; el mapa completo esta en «Rutas de navegacion»,
mas abajo. Detalle, roles de base de datos y diferencias con el stack rector:
[`docs/entorno-local.md`](docs/entorno-local.md).

## Rutas de navegacion

Viene de `origin/main`. La raiz cambio de dueno en este merge: `/` es la landing
publica y la home de trabajo pasa a `/mi-trabajo`. Antes las dos resolvian a `/`.

**Publicas**

- `/` — landing publica.
- `/login` — acceso con Google (OAuth2 PKCE).

**Con sesion**

- `/mi-trabajo` — home de la persona.
- `/contexto` — elegir organizacion activa.
- `/needs`, `/needs/new` — necesidades.
- `/challenges` — desafios (necesidades convertidas).
- `/indicators` — indicadores operacionales.
- `/admin/*` — panel de administracion.

## Arquitectura

Viene de `origin/main`, con las cifras contrastadas contra los `package.json` de
este arbol.

**Stack**

- Frontend: Next.js 16.3.4 + TypeScript + CSS Modules.
- Backend: NestJS 10 + TypeScript.
- Base de datos: PostgreSQL 18 con RLS.
- Autenticacion: OAuth2 PKCE (Google) + cookie HttpOnly SameSite.
- Despliegue: Vercel para el frontend; el backend, por definir.

**Seguridad**

- Multi-tenant obligatorio: RLS en todas las tablas de dominio.
- `RequestContextMiddleware` inyecta el contexto; `PolicyGuard` global autoriza.
- Sesion BFF en `vt_session`, con cookie HttpOnly.
- Helmet para las cabeceras.

**Observabilidad**

- Log JSON centralizado (correlationId, tenant, endpoint, estado, latencia).
- `audit_event` es append-only: una fila que miente no se limpia.
- Sondas de salud: `/api/v1/health/live` y `/api/v1/health/ready`. El README que
  llegaba del remoto anunciaba `/api/v1/health` a secas, que HOY no existe:
  `health.controller.ts` declara `@Controller("health")` con `@Get("live")` y
  `@Get("ready")`, y `main.ts` pone el prefijo `api/v1`. Si se declara `/health`
  en el contrato hace falta ademas un alias `@Get()`.

## Despliegue

Viene de `origin/main`.

- Local: `pnpm dev` levanta base de datos, API (3001) y frontend (3000).
- Vercel: al empujar a `main`, `.github/workflows/ci.yml` corre lint, typecheck,
  tests, fronteras, contraste y validacion del OpenAPI, construye y despliega.
- API en produccion: sin definir. Ver `DEPLOYMENT_PRODUCTION.md`.

**Aviso, y es el motivo de que esta seccion no sustituya a la anterior:** ese
flujo de GitHub Actions **no** ejecuta `scripts/verificacion-autoritativa.sh`, ni
las migraciones desde cero, ni las suites SQL de ataque, ni el sellado, ni
Playwright. En verde se lee como «verificado» y no lo es. La verificacion de
verdad sigue siendo la de «Verificar de verdad: la etapa 7», mas arriba.

## Estructura de carpetas

Viene de `origin/main`, **corregida**: el arbol que traia inventaba
`apps/api/src/services/`, que no existe, y se dejaba fuera `packages/contracts`.
Lo de abajo es lo que devuelve `ls -d apps/api/src/*/ apps/web/src/*/ packages/*/`.

```
vinculaterritorio-repo/
├── apps/
│   ├── api/                  # backend NestJS
│   │   └── src/
│   │       ├── auth/         # OAuth, sesion, almacen de sesion
│   │       ├── controllers/  # endpoints HTTP
│   │       ├── modules/      # dominio: needs, challenges, audit, admin, ai...
│   │       ├── guards/       # PolicyGuard
│   │       ├── request-context/
│   │       ├── db/           # pool y transacciones
│   │       └── common/       # logging y utilidades transversales
│   └── web/                  # frontend Next.js
│       └── src/
│           ├── app/          # App Router (rutas)
│           ├── components/
│           ├── contexts/     # contextos de React (sesion, etc.)
│           ├── services/     # cliente del API
│           └── styles/
├── packages/
│   ├── auth/                 # @vt/auth (SessionService, cookies)
│   ├── contracts/            # @vt/contracts (tipos y codigos de error)
│   └── ui/                   # @vt/ui (componentes y tokens CSS)
├── db/                       # migraciones, semillas y suites SQL
└── .github/workflows/        # ci.yml (ver el aviso de «Despliegue»)
```

## Del README que llegaba del remoto: que se descarto y por que

Se injertaron las cuatro secciones de arriba. El resto de `origin/main` se
descarto, y conviene que quede escrito para que nadie lo reponga de memoria:

- **«143 tests deben pasar».** Se quita el numero y no se sustituye por otro. La
  medicion del plan de este merge da del orden de mil casos entre API y front,
  pero eso lo dice el plan, no una corrida de aqui: el unico numero legitimo es
  el que imprima la suite al ejecutarse. Una cifra baja escrita como meta
  convierte un rojo en una expectativa cumplida.
- **`pwsh docker-setup.ps1` / `bash docker-setup.sh` como primer paso.** Los dos
  guiones existen —en las dos ramas— pero en la **raiz del repositorio padre**,
  no aqui: `git ls-files --with-tree=HEAD | grep docker-setup` los lista sin
  prefijo, y `ls vinculaterritorio-repo/docker-setup.*` no encuentra nada. Tal
  como estaba escrito, ejecutado desde esta carpeta, el primer paso del README
  fallaba. El camino que si funciona es el de «Entorno local».
- **«credenciales de Google OAuth en `/f/Code/VT/.env`».** Un README no apunta a
  donde estan los secretos. Ademas esas credenciales viajaron por WhatsApp y
  siguen sin rotar, asi que el README las estaba difundiendo una vez mas.
- **Propuesta de valor, flujo principal, roles, sistema visual y contacto.** No
  son falsos; son material de presentacion que duplica lo que ya vive en
  `docs/` y en `gobernanza/`, y que aqui solo anade superficie que envejece.
