# Deployment a Producción — VinculaTerritorio

> **Revisado el 18-09-2026.** Lo que sigue está MEDIDO contra producción ese día,
> salvo lo que se marca explícitamente como no verificado. La versión anterior de
> este documento afirmaba tres cosas que ya no eran ciertas —el despliegue
> automático, el dominio de producción y el repositorio— y este documento es el
> que alguien sigue mientras despliega: equivocarse aquí no cuesta un diff, cuesta
> una sesión perdida buscando por qué no pasa nada.

## Dónde vive producción HOY

| Qué | Dónde | Medido el 18-09-2026 |
|---|---|---|
| **Portal (la aplicación)** | `https://plataforma.vinculaterritorio.cl` | `/login` responde **307** y termina en `accounts.google.com` con `redirect_uri=https://plataforma.vinculaterritorio.cl/api/v1/auth/callback` |
| **Portada pública** | `https://www.vinculaterritorio.cl` | **200**. `/login` ahí da **404**: la portada y el portal son dos cosas |
| **API** | Tras el portal, en `/api/v1/*` | 17 rutas dan 401 sin sesión y dos rutas inventadas dan 404 → el proxy alcanza al API |

**`https://vinculaterritorio.vercel.app` YA NO ES PRODUCCIÓN.** Medido: `/login`
devuelve una página de 404 y su caché traía `Age: 706194` (8,17 días). Si alguien
configura Google o Vercel apuntando ahí, el ingreso quedará roto sin un error que
lo explique. La versión anterior de este documento lo daba como el dominio bueno
en cinco sitios.

## NO hay despliegue automático — y es una decisión, no una avería

El documento anterior decía «Push a `main` activa `.github/workflows/ci.yml`. **No
requiere intervención**». Eso es falso desde el **15-09-2026**: el commit
`ad9390a` («ci: retirar GitHub Actions y bajar la puerta a la maquina») borró
`.github/workflows/` entero porque **la cuota mensual de Actions se agotó y cada
push generaba cargo**. Hoy el repositorio no tiene ni un workflow — comprobado:
`git ls-files | grep '^\.github/'` devuelve cero.

Ese commit dejó escrito que **ningún control se elimina**, sólo cambia de sitio:

| Lo que era un workflow | Dónde se corre ahora |
|---|---|
| `contrast.yml` | `pnpm verify:quick` |
| `sast.yml` | `pnpm verify:quick` (lint, tipos) y `pnpm verify` (`pnpm audit`) |
| `swagger-validate.yml` | `pnpm verify` |
| `verificacion-autoritativa.yml` | `pnpm gate` y `pnpm e2e` (piden Docker) |
| `vigilancia-produccion.yml` | `pnpm vigilar`, a mano |

**Consecuencia operativa, dicha en voz alta:** empujar a `main` NO despliega nada
y NO verifica nada. Lo que verifica es la puerta, y corre en la máquina de quien
empuja. Eso es P-11 en la auditoría (GitHub Team para branch protection y CI
obligatoria) y sigue abierto.

## Acción 1 · Google Cloud Console (humano)

**URL:** https://console.cloud.google.com

1. **APIs & Services** → **Credentials**
2. OAuth 2.0 Client ID: `1000810742199-k0e80vkoeb9ior22o5snt4d5li68i428`
3. En **Authorized redirect URIs** tiene que estar **el dominio de producción**:
   ```
   https://plataforma.vinculaterritorio.cl/api/v1/auth/callback
   ```
   Medido el 18-09: el portal ya redirige a Google con exactamente ese
   `redirect_uri`, así que este paso está hecho. Se deja escrito porque es lo
   primero que se rompe si el dominio cambia.
4. **GUARDAR**

## Acción 2 · Vercel Dashboard (humano)

> **NO VERIFICADO.** El proyecto en Vercel no se puede comprobar desde fuera sin
> acceso a la cuenta. Lo que sí se sabe: el repositorio de GitHub pasó a llamarse
> **`vinculaterritorio/vt-plataforma`** (antes `requerimientos`), y el nombre del
> proyecto en Vercel **no cambia solo** por eso. Entra por
> https://vercel.com/dashboard y confirma cuál es el proyecto conectado a este
> repositorio antes de tocar nada; el enlace directo que había aquí
> (`vercel.com/vinculaterritorio/requerimientos`) puede haber dejado de resolver.

1. **Settings** → **Environment Variables**
2. Las variables van con **el dominio de producción**, no con el de `vercel.app`:

   ```
   AUTH0_CLIENT_ID=1000810742199-k0e80vkoeb9ior22o5snt4d5li68i428.apps.googleusercontent.com
   AUTH0_CLIENT_SECRET=«REVOCADO-Y-PENDIENTE-DE-ROTAR»  # ver docs/operaciones/SECRETO-FILTRADO.md
   AUTH0_DOMAIN=https://accounts.google.com
   AUTH0_GOOGLE_CONNECTION=google-oauth2
   AUTH0_SCOPE=openid profile email
   AUTH_ALLOW_JIT_PROVISIONING=true
   APP_BASE_URL=https://plataforma.vinculaterritorio.cl
   OIDC_REDIRECT_URI=https://plataforma.vinculaterritorio.cl/api/v1/auth/callback
   AUTH0_POST_LOGIN_PATH=/
   GEMINI_API_KEY=«REVOCADA-Y-PENDIENTE-DE-ROTAR» # ver docs/operaciones/SECRETO-FILTRADO.md
   GEMINI_MODEL=gemini-2.5-flash
   VT_AI_PROVIDER=gemini
   NODE_ENV=production
   ```

3. `DATABASE_URL`: **sigue sin decidirse el host** (P-25). Cuatro documentos
   proponen cuatro proveedores distintos y ninguno está elegido.
4. **GUARDAR y REDEPLOY** — el redeploy es manual: no hay workflow que lo dispare.

## Acción 3 · Desplegar

No hay automatismo. El despliegue del front se lanza desde Vercel (o con su CLI)
y el del API está pendiente de decisión (#70: hoy Railway sólo por CLI a mano).

## Las migraciones, con `scripts/migrar.mjs` (desde el 19-09-2026)

Hasta esa fecha las 52 migraciones se aplicaban **a mano por `ssh vt-pg`**, que
falla de tres formas que nadie ve hasta que es tarde: se salta una, se aplica dos
veces, o se aplica una versión del archivo distinta de la que se revisó.

```bash
# 1. ENSAYO. No escribe nada: dice qué faltaría y se va.
DATABASE_MIGRATION_URL='postgres://…' node scripts/migrar.mjs

# 2. Y sólo entonces, de verdad:
DATABASE_MIGRATION_URL='postgres://…' node scripts/migrar.mjs --aplicar
```

**Se niega a aplicar nada** si un archivo no tiene sello, si el que hay en disco no
es el sellado, o si una migración YA APLICADA cambió después: eso último significa
que esa base y este repositorio dejaron de contar la misma historia, y aplicar lo
que falte encima sólo entierra la divergencia.

La contraseña viaja por `PGPASSWORD` al proceso hijo y **nunca como argumento**: en
Linux la lista de procesos la puede leer cualquiera desde `/proc`.

Verificado ejecutando contra PostgreSQL el 19-09-2026: sobre una base vacía aplica
las 52 y deja **71 tablas** —el mismo número que exige la puerta— con 52 registradas;
la segunda corrida no hace nada; con el registro de dos migraciones borrado detecta
exactamente esas dos; y con un sello alterado sale **exit 1 sin tocar la base**.

> **Esto NO sustituye a la puerta.** `pnpm gate` comprueba que el esquema se puede
> construir desde CERO; el runner comprueba que una base con datos se puede poner al
> día. Son dos preguntas distintas y hacen falta las dos.

**Antes de desplegar, la puerta:**

```bash
docker run -d --name vt_ci_pg -e POSTGRES_PASSWORD=vt_password_dev -p 55433:5432 postgres:18-alpine
PSQL_BIN="docker exec -i vt_ci_pg psql" PGPORT_APP=55433 bash scripts/verificacion-autoritativa.sh
```

Las dos variables NO son opcionales: sin ellas `psql` no está en el PATH y la
puerta sale con ocho comprobaciones en rojo sin un solo defecto real.

Y **para el navegador**, que la puerta no corre:

```bash
pnpm --dir apps/web exec playwright test
```

> Si la puerta falla en «bases de las suites» con `source database "vt_ci" is
> being accessed by other users`, es que hay un servidor de desarrollo con la base
> tomada. Párralo: la puerta necesita clonar `vt_ci` y ese rojo no es del código.

## Navegación post-despliegue

**Públicas:**
- `/` → portada (vive en `apps/landing`; en `apps/web` esa ruta da 404 a propósito)
- `/login` → redirige a Google

**Protegidas (requieren sesión):**
- `/mi-trabajo` → inicio de la persona
- `/red` → mapa y grafo de vínculos del contexto
- `/contexto`, `/needs`, `/challenges`, `/indicators`, `/organizations`
- `/admin/*` → plataforma

## Notas

- Vercel lee las variables de su panel, no del `.env` del repositorio.
- El `.env` de la RAÍZ es el modelo vigente; `apps/api/.env` es un intruso que
  `check-env-unico` marca. `apps/web/.env.local` SÍ debe existir: Next sólo
  autocarga el `.env` del directorio de la app.
- **No fijar aquí el número de pruebas.** La versión anterior decía «143 tests» y
  hoy son más de mil setecientas entre API y front; un número en un documento se
  pudre solo. El que manda es el que imprime la puerta al correr.
