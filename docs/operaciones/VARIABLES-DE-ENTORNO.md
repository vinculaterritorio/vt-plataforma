# Variables de entorno de VinculaTerritorio

> **Regla permanente (`CLAUDE.md`): la única fuente de verdad es `F:\Code\VT\.env`,
> en la raíz.** No existen `.env.local`, `.env.docker`, `.env.example`,
> `.env.production`, `apps/api/.env` ni `apps/web/.env`. Este documento **no es una
> plantilla**: es la lista de qué variables existen y para qué sirve cada una. No
> se copia a ninguna parte.

**Cómo se cargan.** `apps/api/src/main.ts` lee el `.env` de la raíz al arrancar,
resolviendo la ruta desde `__dirname` para que no dependa de dónde se lanzó el
proceso. `docker compose` lee ese mismo `.env` por su cuenta —es el
comportamiento por defecto de Compose— y de ahí saca la única variable que
interpola el `docker-compose.yml`.

**Precedencia.** Entorno real del proceso (si trae valor) > `.env` de la raíz >
valor por defecto en el código. Un valor vacío en el entorno **no** apaga nada:
el `.env` de la raíz lo rellena, porque una plantilla sin llenar no es la
decisión de nadie. Para apagar una variable hay que quitarla del `.env`, no
vaciarla.

**En Vercel y Railway** no existe este archivo: las variables se configuran en el
proyecto.

Este documento nació de `apps/api/.env.example` el 14-09-2026 (#72). El fichero
se retiró porque su sola existencia contradecía la regla: una plantilla junto a
la instrucción de copiarla es una segunda fuente esperando a divergir.

---

```dotenv
# =============================================================================
# vt-api — configuración del servidor backend
# =============================================================================
#
# Referencia de variables.
# El .env real NO se versiona (está en .gitignore); esta plantilla sí.
# Mantén las dos en paralelo: si agregas una variable aquí, agrégala allá.
#
# Cómo se carga:
#   apps/api/src/main.ts llama a process.loadEnvFile() al arrancar. Es de Node
#   (>=20.12) y **no pisa** lo que ya exista en el entorno real. En Vercel mandan
#   las Environment Variables del proyecto y este archivo no existe allá.
#   Precedencia:  entorno real  >  este archivo  >  valor por defecto del código.
#
# Cada variable está marcada:
#   [LEÍDA]     el código la lee hoy; cambiarla cambia el comportamiento.
#   [DECLARADA] está aquí porque el contrato la necesita, pero **todavía no hay
#               lector**: vt-api no tiene pool ni driver de PostgreSQL (P-25
#               residual). Ponerle un valor no conecta nada. No se declara como
#               funcionando lo que no lo está.
#
# Ninguna de estas líneas trae un secreto real. Los que faltan se obtienen así:
#   autenticación → docs/auth0-google-setup.md
#   base de datos → el host todavía no está decidido (P-25)
# =============================================================================


# -----------------------------------------------------------------------------
# 1. Servidor
# -----------------------------------------------------------------------------

# [LEÍDA] main.ts. La API queda en http://localhost:$PORT/api/v1
#
# 3001 y no 3000 a propósito: `next dev` ocupa el 3000, y el origen público de cara
# al navegador es el de Next, no el de la API (ver APP_BASE_URL). Si levantas la API
# sola, para probar con curl, cualquier puerto sirve.
PORT=3001

# [LEÍDA] Decide tres cosas: el flag Secure de la cookie de sesión, si se admite
# la sesión de desarrollo, y el nivel de detalle de los errores.
# Valores: development | test | production
NODE_ENV=development

# [DECLARADA] Nivel de log. Todavía no hay logger estructurado en vt-api.
# Valores previstos: error | warn | info | debug
LOG_LEVEL=debug


# -----------------------------------------------------------------------------
# 2. Base de datos — PostgreSQL 18 + RLS
# -----------------------------------------------------------------------------
#
# Dos URLs a propósito, porque son dos roles distintos (ADR-043):
#
#   vt_app_runtime  NOLOGIN NOBYPASSRLS. Es el que usa la aplicación. No puede
#                   ejecutar DDL ni desactivar RLS: si el código se equivoca, las
#                   políticas siguen puestas.
#   vt_migrator     Dueño de las tablas. Sólo para aplicar db/migrations/*.sql.
#                   La aplicación NUNCA debe conectarse con este rol.
#
# Toda consulta de dominio va dentro de withTenantContext (packages/auth), que
# fija vt.organization_id LOCAL a la transacción. Sin esa llamada las políticas
# no dejan pasar ninguna fila: el fallo es seguro, no silencioso.
#
# El host todavía NO está decidido (P-25 residual: ¿dónde corre PostgreSQL?).
# Abajo va lo local; deja en blanco lo de staging hasta que se decida — este
# archivo no elige proveedor.

# [DECLARADA] Conexión de la aplicación.
# vt_app_runtime es NOLOGIN: el rol que conecta es vt_app, y SET ROLE lo asume.
# El puerto es el que publica docker-compose (55432), no el 5432 del contenedor.
DATABASE_URL=postgresql://vt_app:vt_password_dev@localhost:55432/vt

# [DECLARADA] Conexión de migraciones. Sólo la usan los scripts, nunca el runtime.
DATABASE_MIGRATION_URL=postgresql://vt_migrator:vt_password_dev@localhost:55432/vt

# [DECLARADA] TLS. En local suele ser 'disable'; contra un host gestionado,
# 'require' como mínimo y 'verify-full' si hay CA que verificar.
# 
# ⚠️ H-12 ADVERTENCIA DE PRODUCCIÓN:
# En producción DEBE ser 'require' o 'verify-full', NO 'disable'.
# El tráfico entre API y BD atraviesa redes externas sin TLS si se deja en disable.
# Verificar en Railway que DATABASE_URL use SSL: postgresql://...?sslmode=require
PGSSLMODE=disable

# [DECLARADA] Pool. En serverless conviene un pool chico o un pooler delante:
# cada instancia abre sus propias conexiones y PostgreSQL las cuenta todas.
DATABASE_POOL_MAX=10
DATABASE_POOL_IDLE_TIMEOUT_MS=30000
DATABASE_CONNECTION_TIMEOUT_MS=5000


# -----------------------------------------------------------------------------
# 3. Autenticación — OIDC por BFF (Auth0 con Google como conexión social)
# -----------------------------------------------------------------------------
#
# Paso a paso para conseguir estos valores: docs/auth0-google-setup.md
# Decisión de arquitectura: ADR-069.
#
# Si falta cualquiera de las CUATRO obligatorias, la API arranca igual pero
# /api/v1/auth/* responde 503 VT_AUTH_UNAVAILABLE nombrando la que falta.

# [LEÍDA] Obligatoria. Dominio del tenant, sin https:// y sin barra final.
# Auth0 → Settings → Domain.  Ej.: vt-dev.us.auth0.com
AUTH0_DOMAIN=

# [LEÍDA] Obligatoria. Client ID de la aplicación "Regular Web Application".
AUTH0_CLIENT_ID=

# [LEÍDA] Obligatoria. Client Secret de esa aplicación.
# Es un secreto: no se commitea, no lleva prefijo NEXT_PUBLIC_, no viaja al
# navegador. Si se filtró alguna vez, rótalo en Auth0 antes que nada.
AUTH0_CLIENT_SECRET=

# [LEÍDA] Obligatoria. Origen público de la aplicación, sin barra final.
# De aquí sale el redirect_uri, que debe coincidir CARÁCTER POR CARÁCTER con la
# Allowed Callback URL configurada en Auth0.
#
# OJO: es el origen por el que entra el NAVEGADOR, no el puerto de esta API. En local
# eso es Next (3000), que reescribe /api/v1 hacia la API (3001) para que la cookie
# HttpOnly SameSite=Lax viaje en el mismo origen. Por eso APP_BASE_URL != PORT.
# Requiere API_ORIGIN=http://localhost:3001 en apps/web/.env.local
APP_BASE_URL=http://localhost:3000

# [LEÍDA] Sólo si el callback no cuelga de APP_BASE_URL.
# Por defecto: $APP_BASE_URL/api/v1/auth/callback
# AUTH0_REDIRECT_URI=

# [LEÍDA] Nombre de la conexión social de Google en el tenant. 'google-oauth2' es
# el que crea Auth0 por defecto; cámbialo sólo si la creaste con otro nombre.
AUTH0_GOOGLE_CONNECTION=google-oauth2

# [LEÍDA] Sin offline_access a propósito: el BFF no vuelve al proveedor tras el
# callback, así que no hay refresh token que custodiar (ADR-069).
AUTH0_SCOPE=openid profile email

# [LEÍDA] Ruta interna a la que vuelve la persona tras acceder.
AUTH0_POST_LOGIN_PATH=/

# [LEÍDA] A dónde vuelve tras cerrar sesión. Por defecto, APP_BASE_URL.
# Debe estar en Allowed Logout URLs de Auth0.
# AUTH0_POST_LOGOUT_URL=

# [LEÍDA] ¿El primer acceso correcto de una cuenta desconocida crea identidad
# canónica? Falso: en B2B el acceso lo concede una membresía, no tener cuenta de
# Google. Con false, quien no tenga membresía previa ve "tu cuenta no pertenece a
# ninguna organización". Decisión humana pendiente: P-26.
AUTH_ALLOW_JIT_PROVISIONING=false


# -----------------------------------------------------------------------------
# 4. Sesión del BFF
# -----------------------------------------------------------------------------
#
# La cookie vt_sid lleva un identificador opaco; el servidor guarda su SHA-256.
# No hay tokens en el navegador ni en la base (Anexo §12 del STACK).

# [LEÍDA] Caducidad por inactividad. Cada petición la empuja hacia adelante.
SESSION_IDLE_TTL_SECONDS=3600

# [LEÍDA] Caducidad absoluta. No se empuja: pasado esto hay que volver a acceder.
SESSION_ABSOLUTE_TTL_SECONDS=43200

# [LEÍDA] Vida de la transacción de login (state + PKCE) entre /auth/login y
# /auth/callback. Diez minutos es holgado para un login humano.
LOGIN_TRANSACTION_TTL_SECONDS=600


# -----------------------------------------------------------------------------
# 5. Desarrollo
# -----------------------------------------------------------------------------

# [LEÍDA] Reproduce el comportamiento anterior a CODE-05: activar un contexto sin
# haberse autenticado. Es lo que necesitan la demo y la colección Postman
# mientras no haya tenant (bloqueo A6).
#
# ES UN AGUJERO DE AUTENTICACIÓN. Sólo funciona con NODE_ENV != production, y
# aun así déjalo en false salvo mientras pruebas. Hallazgo R-02/C-03.
AUTH_DEV_LOGIN=false



# -----------------------------------------------------------------------------
# 6. Asistencia de IA (S-006, ADR-006)
# -----------------------------------------------------------------------------
#
# Sin tocar nada, el asistente es un mock con texto fijo: ningún proveedor se
# enciende solo. Guía completa: docs/gemini-setup.md
#
# LO IMPORTANTE ANTES DE ENCENDERLO: la API de Gemini tiene dos superficies con
# términos de datos distintos. En el **nivel gratuito** (clave de Google AI Studio)
# la documentación de Google dice que el contenido enviado **se usa para mejorar sus
# productos**. En el nivel de pago y en Vertex AI, no. Por eso el nivel gratuito
# exige declararlo explícitamente y sólo debe verse con datos sintéticos.

# [LEÍDA] gemini. Es la ÚNICA variable que elige proveedor. Ausente = la
# asistencia no está disponible (503), NO un proveedor simulado (#292). El valor
# `mock` sólo lo aceptan las suites automáticas (NODE_ENV=test, o el arnés de
# Playwright con VT_ARNES_DE_PRUEBAS=true); en cualquier otro proceso es una
# configuración rota. En producción nunca.
# VT_AI_PROVIDER existió y NO se leía: el despliegue la ponía en "gemini" y la
# asistencia corría en mock. Se eliminó el 04-09-2026; si sigue en el entorno,
# la API avisa por consola y la ignora.
AI_PROVIDER=gemini

# [LEÍDA] Corta la asistencia en caliente, sin desplegar (ADR-006 §5).
AI_KILL_SWITCH=false

# [LEÍDA] Un proveedor lento no puede colgar la pantalla.
AI_TIMEOUT_MS=20000

# [LEÍDA] Clave de Google AI Studio (https://aistudio.google.com/apikey).
GEMINI_API_KEY=

# [LEÍDA] La lista de modelos vigentes está en la documentación de Google.
# (gemini-2.5-* dejó de aceptar usuarios nuevos: 404 medido el 01-10-2026.)
GEMINI_MODEL=gemini-3.5-flash

# [LEÍDA] Modelos REALES de Gemini, separados por coma, a los que se pasa en
# orden cuando el principal responde 429 (cuota), 503 (saturado) o 404
# (retirado). El nivel gratuito da 20 peticiones al día POR MODELO: sin esta
# lista la asistencia se apaga a media mañana. Sólo nombres `gemini-*`; nunca
# el simulado. El linaje guarda el modelo que contestó.
GEMINI_FALLBACK_MODELS=gemini-3.6-flash,gemini-3-flash-preview,gemini-3.5-flash-lite,gemini-3.1-flash-lite

# [LEÍDA] Tokens de razonamiento por llamada. Ausente = 0 (apagado, que es lo
# que cabe en AI_TIMEOUT_MS); `auto` = decide el modelo; un entero = ese tope.
GEMINI_THINKING_BUDGET=

# [LEÍDA] free | paid. Determina si el contenido enviado alimenta al proveedor.
GEMINI_TIER=free

# [LEÍDA] Obligatoria en `free`. Ponerla en true es afirmar que lo que se envía es
# sintético y puede acabar en manos del proveedor. Con datos reales de una
# institución: nivel de pago o Vertex AI.
GEMINI_ACEPTO_USO_DE_DATOS=false

# =============================================================================
# Nota: apps/web tiene su propia variable
# =============================================================================
# La cookie de sesión es HttpOnly y SameSite=Lax: sólo viaja si la API responde
# en el MISMO ORIGEN que la aplicación. Si la API corre aparte, en
# apps/web/.env.local:
#
#   API_ORIGIN=http://localhost:3000
#
# next.config.js reescribe /api/v1/* hacia ahí. Sin eso, se accede bien pero
# GET /session responde 401 porque la cookie no se envía.
# =============================================================================
```

---

## Variables de las suites — no van en el `.env`

Se pasan en la orden (`VT_E2E_WEB_PORT=4100 pnpm e2e`). Tienen valor por defecto y
lo normal es no tocarlas. Detalle en `docs/operaciones/CI-LOCAL.md`.

| Variable | Por defecto | Quién la lee | Para qué |
|---|---|---|---|
| `VT_E2E_WEB_PORT` | `3100` | `scripts/e2e-entorno.mjs`, `apps/web/e2e/entorno.ts` | Puerto de la web que levanta Playwright. 3000 se rechaza: es el del stack de uso |
| `VT_E2E_API_PORT` | `3101` | ídem | Puerto del API de la suite. 3001 se rechaza |
| `VT_E2E_OIDC_PORT` | `9190` | ídem | Puerto del proveedor de identidad simulado de la suite. 9090 se rechaza |
| `VT_E2E_BASE` | `vt_e2e` | `scripts/e2e-entorno.mjs` | Base propia de la suite; se **borra** y se reconstruye en cada corrida, así que tiene que empezar por `vt_e2e` |
| `VT_E2E_PG_PORT` | `55432` | ídem | Puerto publicado del PostgreSQL local |
| `VT_E2E_REUTILIZAR` | (apagada) | `apps/web/playwright.config.ts`, preflight | `1`: reutiliza servidores ya levantados en los puertos de la suite, con el entorno de quien los lanzó |
| `VT_E2E_BASE_AJENA` | (apagada) | `apps/web/e2e/arnes-listo.ts` | `1`: deja correr Playwright contra una base que no sea `vt_e2e*` ni `vt_ci*` |
| `VT_OIDC_MOCK_PORT` | `9090` | `apps/api/src/main.ts` | Puerto del OIDC simulado cuando `VT_OIDC_MOCK=1`. La suite lo fija al de `VT_E2E_OIDC_PORT` |
| `VT_CANDADO_SUITE` | `<raíz>/.vt-suite.lock` | `scripts/candado-suite.mjs` | Ruta del candado de suite pesada; cámbiala para compartirlo entre árboles |
