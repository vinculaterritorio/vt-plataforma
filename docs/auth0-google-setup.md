# Configurar el acceso con Google — paso a paso

Google entra **como conexión social del tenant Auth0**, no como proveedor aparte
(ADR-069). Hay entonces dos consolas que tocar, en este orden: primero Google, que
entrega un client ID y un secreto; después Auth0, que los consume; al final, las
variables de entorno de la aplicación.

Tiempo: unos 20 minutos si el tenant ya existe.

> **Estado hoy:** las variables de abajo no están puestas en ningún entorno (bloqueo
> A6). Mientras falten, `GET /api/v1/auth/status` responde `{"disponible": false}` y
> las rutas de acceso devuelven `503 VT_AUTH_UNAVAILABLE`. La aplicación arranca igual.

---

## Antes de empezar: apunta estos tres valores

Los vas a necesitar en todos los pasos. Sustituye por los tuyos.

| Valor | Ejemplo | De dónde sale |
|---|---|---|
| Dominio del tenant | `vt-dev.us.auth0.com` | Auth0 → Settings → Domain |
| Origen público de la app | `http://localhost:3000` en local; la URL de Vercel en staging | Tú lo eliges |
| URL de callback de VT | `<origen>/api/v1/auth/callback` | Se deriva del anterior |

La URL de callback tiene que coincidir **carácter por carácter** en los tres sitios
donde aparece: Auth0, la variable `APP_BASE_URL` y lo que el navegador visita. Una
barra final de más es el motivo más frecuente de `callback URL mismatch`.

---

## Parte 1 — Google Cloud Console

En Google no se configura VinculaTerritorio: se configura **Auth0 como cliente OAuth**.
Es el punto que más confusión causa. Google habla con Auth0; Auth0 habla con nosotros.
Por eso la URI de redirección que se registra aquí termina en `auth0.com`, no en el
dominio de la aplicación.

> La consola cambió de nombres: lo que antes estaba en **APIs y servicios → Pantalla de
> consentimiento de OAuth** hoy vive en **Google Auth Platform**, con secciones Descripción
> general / Personalización (Branding) / Público (Audience) / Clientes (Clients) / Acceso
> a los datos (Data Access). Abajo se nombran las dos.

### 1.1 Proyecto

1. Entra a <https://console.cloud.google.com/> con una cuenta que pueda crear proyectos.
2. Selector de proyecto (arriba, junto al logo) → **Nuevo proyecto**.
3. Nombre, por ejemplo `vinculaterritorio-auth`; organización, la de la institución si
   existe. **Crear**, y asegúrate de quedar dentro de ese proyecto: el selector debe
   mostrarlo. Todo lo demás se crea dentro del proyecto activo, y crear las credenciales
   en el proyecto equivocado es el error silencioso más común de esta parte.

### 1.2 Público (audiencia)

**Google Auth Platform → Público** (antes: Pantalla de consentimiento → Tipo de usuario).

- **Interno**: sólo cuentas del mismo Google Workspace. Es lo más restrictivo y lo
  preferible cuando todas las personas usuarias son de una institución con Workspace.
  No necesita verificación de Google ni lista de personas de prueba.
- **Externo**: cualquier cuenta de Google, incluidas las de Gmail. Nace en modo
  **Prueba**, donde sólo entran los correos que agregues a *Usuarios de prueba* (tope
  100); para abrirlo hay que pulsar **Publicar aplicación**.

Si eliges Externo y aún no sabes quiénes entrarán, deja modo Prueba y agrega tu propio
correo: alcanza para verificar el circuito completo. La elección entre Interno y Externo
es una decisión de política de acceso, no técnica; está anotada como P-26.

### 1.3 Personalización

**Google Auth Platform → Personalización** (antes: los campos de la pantalla de
consentimiento).

1. **Nombre de la aplicación**: lo lee la persona en la pantalla «… quiere acceder a tu
   cuenta de Google». Pon el nombre del producto, no el del proyecto interno.
2. **Correo de asistencia** y **datos de contacto del desarrollador**: obligatorios;
   Google escribe ahí si algo pasa con el cliente.
3. **Dominios autorizados**: normalmente **no hay que tocarlo**. La propia consola
   avisa en la pantalla del cliente que «los dominios de los URI que agregues a
   continuación se incorporarán automáticamente a tu pantalla de consentimiento de OAuth
   como dominios autorizados»: al registrar el URI del tenant en el paso 1.5, `auth0.com`
   aparece aquí solo. Si agregas alguno a mano, que sea un dominio propio ya verificado
   en Search Console; uno sin verificar bloquea el guardado.
4. **Logotipo**: opcional, y conviene omitirlo al principio. Subir un logotipo en modo
   Externo dispara el proceso de verificación de marca de Google, que tarda días.

### 1.4 Acceso a los datos (scopes)

**Google Auth Platform → Acceso a los datos → Agregar o quitar permisos**.

Marca exactamente estos tres, y ninguno más:

```
openid
https://www.googleapis.com/auth/userinfo.email
https://www.googleapis.com/auth/userinfo.profile
```

Son los permisos «no sensibles»: no exigen verificación de Google ni auditoría de
seguridad. En cuanto pidas uno sensible (Drive, Calendar, Gmail) entras en un proceso de
revisión de semanas. **`email` no es opcional para nosotros**: es la única llave con la
que un acceso de Google se vincula a una identidad ya existente en la plataforma
(ADR-045 §1). Sin correo verificado, cada acceso crearía una persona nueva.

### 1.5 Cliente OAuth

**Google Auth Platform → Clientes → Crear cliente** (antes: APIs y servicios →
Credenciales → Crear credenciales → ID de cliente de OAuth).

La consola abre el formulario con este texto: *«Un ID de cliente se usa con el fin de
identificar una sola app para los servidores de OAuth de Google. Si la app se ejecuta en
varias plataformas, cada una necesitará su propio ID de cliente»*. Para nosotros la app
es **una sola**: el tenant de Auth0. Por eso basta un cliente, aunque VinculaTerritorio
tenga web y, más adelante, otras superficies — todas entran por el mismo tenant.

Rellena el formulario así, campo por campo:

#### Tipo de aplicación

```
Aplicación web
```

No «Aplicación de escritorio», «Android» ni «iOS»: quien canjea el código por tokens es
un servidor que guarda un secreto. Ese tipo es el único que ofrece el bloque de *URIs de
redireccionamiento* que necesitamos.

#### Nombre

```
Client VT
```

La consola aclara que *«este nombre solo se usa para identificar al cliente en la consola
y no se mostrará a los usuarios finales»*. Es etiqueta interna: ponle algo que distinga
el entorno cuando haya más de uno (`Client VT`, `Client VT — staging`, `Client VT — prod`).
El nombre que sí ve la persona es el de **Personalización** (paso 1.3).

#### Orígenes autorizados de JavaScript

> *Para usar con solicitudes de un navegador.*

| Campo | Valor |
|---|---|
| URI 1 | `https://vt-dev.us.auth0.com` |

Sustituye por tu dominio de Auth0 (**Settings → Domain**). Sin ruta, sin barra final y
con `https://`.

**Si ves «Origen no válido: El URI no debe estar vacío»**, es que la fila `URI 1`
apareció en blanco: o la rellenas, o la eliminas con el icono de papelera del extremo
derecho. El formulario no guarda con una fila vacía.

Y un matiz que ahorra confusión: en nuestro flujo **este bloque es opcional**. Los
orígenes de JavaScript sólo hacen falta cuando el navegador pide tokens directamente, y
aquí no lo hace nunca — el intercambio ocurre servidor a servidor entre Auth0 y Google
(y entre nuestro BFF y Auth0). Se registra igual porque es lo que documenta Auth0 y
porque no cuesta nada; si prefieres dejarlo vacío, borra la fila en vez de dejarla en
blanco.

#### URIs de redireccionamiento autorizados

> *Para usar con solicitudes de un servidor web.*

| Campo | Valor |
|---|---|
| URI 1 | `https://vt-dev.us.auth0.com/login/callback` |

**Este bloque sí es obligatorio.** Es el único campo del formulario que Google usa para
decidir si acepta o rechaza el login, y el que provoca la mitad de los fallos de esta
guía. Tres reglas:

1. Termina en **`auth0.com`**, no en el dominio de VinculaTerritorio. Google le devuelve
   el control a Auth0, no a nosotros. Nuestro callback
   (`<APP_BASE_URL>/api/v1/auth/callback`) se registra en **Auth0**, no aquí (paso 2.1).
2. La ruta es exactamente **`/login/callback`**.
3. Comparación literal: `http` vs `https`, una barra final de más o un subdominio distinto
   son URIs diferentes para Google.

Si en Auth0 configuraste un *custom domain* (`login.vinculaterritorio.cl`), usa **ése** en
los dos bloques: Google compara la URL exacta que le llega, y la que llega es la del
dominio por el que entró la persona.

Cuando tengas varios entornos, agrega una fila por cada uno con **Agregar URI** — un solo
cliente puede cubrirlos todos, siempre que el tenant sea el mismo. Tenants distintos
(dev y producción de Auth0 son tenants distintos) piden clientes distintos.

#### Crear

Google muestra el **ID de cliente** y el **secreto de cliente**, y ofrece descargar el
JSON. Guárdalos donde guardes los secretos: el secreto no se vuelve a mostrar completo,
aunque siempre puedes generar otro desde la misma pantalla.

**Estos dos valores NO van al `.env` de VinculaTerritorio.** Van pegados en Auth0
(paso 2.2). Lo que sí va al `.env` es el client ID y el secreto **de Auth0**, que son
otros y salen del paso 2.1. Confundirlos produce un `invalid_client` que no dice cuál de
los dos pares está mal.

Resumen de a dónde va cada cosa:

| Valor | Nace en | Se pega en |
|---|---|---|
| ID y secreto del cliente `Client VT` | Google (paso 1.5) | Auth0 → conexión Google (paso 2.2) |
| `https://<tenant>.auth0.com/login/callback` | — | Google → URIs de redireccionamiento (paso 1.5) |
| Client ID y secreto de la aplicación de Auth0 | Auth0 (paso 2.1) | `.env`: `AUTH0_CLIENT_ID`, `AUTH0_CLIENT_SECRET` |
| `<APP_BASE_URL>/api/v1/auth/callback` | — | Auth0 → Allowed Callback URLs (paso 2.1) |

### 1.6 Propagación

Los cambios de cliente OAuth pueden tardar unos minutos en propagarse, y en algún caso
horas. Si acabas de crear el cliente y Auth0 responde `invalid_client` o
`redirect_uri_mismatch`, espera y reintenta antes de tocar nada más.

---

## Parte 2 — Auth0

### 2.1 Aplicación

1. Si no hay tenant, créalo (**Create Tenant**). La región elegida forma el dominio y
   no se puede cambiar después.
2. **Applications → Applications → Create Application**.
3. Nombre `VinculaTerritorio Web`, tipo **Regular Web Application**. Es el tipo
   correcto: el intercambio del código ocurre en el servidor con `client_secret`, no
   en el navegador.
4. En **Settings**, rellena:

   | Campo | Valor |
   |---|---|
   | Allowed Callback URLs | `http://localhost:3000/api/v1/auth/callback` (añade la de staging separada por coma) |
   | Allowed Logout URLs | `http://localhost:3000` |
   | Allowed Web Origins | `http://localhost:3000` |

5. **Advanced Settings → Grant Types:** deja `Authorization Code` marcado. Desmarca
   `Implicit`, `Password` y `Client Credentials`. **`Refresh Token` puede quedar
   desmarcado**: el BFF no pide `offline_access` ni guarda refresh tokens (ADR-069).
6. **Advanced Settings → Endpoints:** anota que el JWKS está en
   `https://<dominio>/.well-known/jwks.json`. La API lo lee sola; no hay que copiarlo.
7. Guarda. Copia **Domain**, **Client ID** y **Client Secret**.

### 2.2 Conexión con Google

1. **Authentication → Social → Create Connection → Google**.
2. Pega el **Client ID** y el **Client Secret** del paso 1.3.
   > Si dejas los campos vacíos, Auth0 usa sus *development keys*. Funcionan para
   > probar y **no sirven para producción**: son compartidas, muestran el nombre de
   > Auth0 en la pantalla de consentimiento y Auth0 puede rotarlas. Antes de exponer
   > el entorno a personas reales, pon las llaves propias.
3. **Attributes / Permissions:** marca `Email address` y `Basic Profile`. La dirección
   de correo es imprescindible: es la única llave con la que se vincula un acceso de
   Google a una identidad ya existente (ADR-045).
4. Guarda. Comprueba el **nombre** de la conexión: por defecto es `google-oauth2`. Si
   lo cambias, pon el nuevo en `AUTH0_GOOGLE_CONNECTION`.
   > Restringir a un dominio institucional no se hace aquí. Si quieres que sólo entren
   > cuentas `@universidad.cl`, o eliges audiencia **Interna** en Google (paso 1.2), o
   > lo impones en el tenant. Lo que **no** sirve es filtrar por el correo del ID token
   > en nuestro código y llamarlo restricción: para entonces la sesión ya se abrió.
5. Pestaña **Applications** de la conexión: activa el interruptor de
   `VinculaTerritorio Web`. Sin esto, `/authorize` responde
   `connection is not enabled for the client`.
6. Opcional: en **Authentication → Database**, desactiva
   `Username-Password-Authentication` para esa aplicación si el acceso va a ser sólo
   con Google. Deja la base de datos activa si además habrá cuentas locales.

### 2.3 La pantalla de acceso con la marca de la plataforma

Esto es lo que convierte la pantalla del tenant en **la puerta del producto** (ADR-070).
Sin ello la persona ve una pantalla ajena en mitad del acceso.

1. **Branding → Universal Login**: elige la experiencia **New**. Es la única que admite
   la plantilla y las variables de estilo.
2. **Branding → Universal Login → Customize**: fija color de acción, color de fondo,
   tipografía, radio de borde y logotipo **con los valores de**
   `packages/ui/src/styles/tokens.css`. No inventes un color aquí: cópialo del token que
   ya rige el resto del producto (`--vt-sem-int-rest` para la acción,
   `--vt-sem-bg-surface` para la superficie, `--vt-radius-sm` para el radio).
3. **Textos**: en *Branding → Custom Text*, cambia los rótulos por los del mock WF-01 —
   «Correo institucional», «Contraseña», «Continuar». El título de la pantalla es el
   nombre del producto, no el del tenant.
4. **Dominio propio**: *Branding → Custom Domains* → `login.vinculaterritorio.cl`. Añade
   el registro DNS que indique Auth0 y espera la verificación.
   > Requiere plan de pago. Sin dominio propio todo funciona igual, pero la barra de
   > direcciones dirá `…auth0.com` durante el acceso, que es exactamente lo que
   > queríamos evitar.
5. **Si activas el dominio propio**, tres cosas cambian de valor:
   - `AUTH0_DOMAIN` en el `.env` pasa a ser `login.vinculaterritorio.cl`;
   - en Google, el URI de redireccionamiento de `Client VT` pasa a
     `https://login.vinculaterritorio.cl/login/callback` (paso 1.5);
   - las Allowed Callback URLs de Auth0 **no cambian**: siguen apuntando a nuestra app.

Lo que **no** se hace: replicar el formulario en nuestra `/login`. La contraseña no pasa
por nuestro servidor (ADR-070 §1).

### 2.4 Comprobación en Auth0

**Authentication → Social → Google → Try Connection**. Debe terminar en la página
«It works!» de Auth0. Si falla aquí, el problema está entre Google y Auth0 (parte 1),
no en VinculaTerritorio.

---

## Parte 3 — Variables de entorno

Todas las variables del backend —servidor, base de datos, autenticación y sesión—
viven en un solo archivo: el `.env` de la **raíz** (regla permanente de
`CLAUDE.md`). No hay plantilla que copiar; la lista de variables está en
`docs/operaciones/VARIABLES-DE-ENTORNO.md`. `apps/api/src/main.ts` lo carga con `process.loadEnvFile()`,
que es de Node y **no pisa** lo que ya venga del entorno real: en Vercel mandan las
Environment Variables del proyecto y el archivo ni siquiera existe. El `.env` está en
`.gitignore`; la plantilla, no.

Las cuatro obligatorias para el acceso:

```bash
AUTH0_DOMAIN=vt-dev.us.auth0.com
AUTH0_CLIENT_ID=<Client ID de 2.1>
AUTH0_CLIENT_SECRET=<Client Secret de 2.1>
APP_BASE_URL=http://localhost:3000
AUTH0_GOOGLE_CONNECTION=google-oauth2

# Falso por defecto: en B2B el acceso lo da una membresía, no tener cuenta de Google.
AUTH_ALLOW_JIT_PROVISIONING=false
```

En Vercel, las mismas como **Environment Variables** del proyecto, con
`APP_BASE_URL` apuntando a la URL del despliegue. `AUTH0_CLIENT_SECRET` va como
*secret*, nunca con prefijo `NEXT_PUBLIC_`.

### 3.1 Puertos en local

`http://localhost` es un origen perfectamente válido, pero conviene tener claro **cuál
de los dos puertos** va en cada campo, porque no es el mismo.

| Pieza | Puerto | Quién la ve |
|---|---|---|
| `apps/web` (`next dev`) | **3000** | El navegador. Es el origen público. |
| `apps/api` (`PORT` del `.env`) | **3001** | Nadie directamente: Next le reescribe `/api/v1`. |

De ahí que en el `.env` **`APP_BASE_URL` no coincida con `PORT`**:

```bash
PORT=3001                            # dónde escucha esta API
APP_BASE_URL=http://localhost:3000   # por dónde entra el navegador
```

Y por eso lo que se registra en Auth0 es el 3000, nunca el 3001:

```
Allowed Callback URLs   http://localhost:3000/api/v1/auth/callback
Allowed Logout URLs     http://localhost:3000
Allowed Web Origins     http://localhost:3000
```

Si dejas la API en el 3000 chocará con `next dev`; el que arranque segundo fallará con
`EADDRINUSE`. Levantar la API sola en el 3000 para probar con `curl` sí es válido: lo que
no funciona entonces es el circuito completo, porque `/auth/callback` es una pantalla de
Next y en ese puerto no hay Next que la sirva.

### 3.2 Mismo origen para la cookie

`apps/web` llama a `/api/v1/...` con `credentials: 'include'`. Para que la cookie
`vt_sid` viaje, la API tiene que responder **en el mismo origen** que la aplicación.
Con la API en otro host, `apps/web/next.config.js` la reescribe, leyendo `API_ORIGIN` de `apps/web/.env.local`:

```js
async rewrites() {
  const api = process.env.API_ORIGIN;
  return api ? [{ source: '/api/v1/:path*', destination: `${api}/api/v1/:path*` }] : [];
}
```

Si prefieres exponer la API en su propio dominio, entonces `SameSite=Lax` no basta y
habrá que decidir dominio padre común o `SameSite=None`; esa decisión no está tomada
y no se toma aquí.

---

## Parte 4 — Verificación

Levanta las dos piezas, cada una en su terminal:

```bash
pnpm --dir apps/api dev    # http://localhost:3001
pnpm --dir apps/web dev    # http://localhost:3000  ← por aquí entra el navegador
```

Los pasos 1 y 2 se pueden hacer contra cualquiera de los dos puertos: contra el 3001 se
prueba la API sola; contra el 3000 se prueba además que la reescritura de Next funciona,
que es lo que de verdad importa para la cookie.

1. **El entorno se reconoce configurado:**
   ```bash
   curl -s http://localhost:3000/api/v1/auth/status
   # {"disponible":true,"mecanismos":[{"id":"google",...}]}
   ```
   Si responde `{"disponible":false,...}`, falta alguna de las cuatro variables
   obligatorias; si no responde nada, la reescritura no está tomando `API_ORIGIN`.
2. **El inicio redirige a Google con PKCE:**
   ```bash
   curl -si "http://localhost:3000/api/v1/auth/login/google" | grep -i ^location
   # location: https://vt-dev.us.auth0.com/authorize?...&connection=google-oauth2
   #           &code_challenge_method=S256&...
   ```
   Comprueba que el `redirect_uri` de esa URL dice **3000**, no 3001: es el que tiene
   que coincidir con la Allowed Callback URL de Auth0.
3. **El circuito completo,** en el navegador: abre `/login`, pulsa «Continuar con
   Google», elige la cuenta. Debes volver a `/auth/callback?status=ok` y de ahí a la
   aplicación.
4. **La cookie es correcta:** en DevTools → Application → Cookies, `vt_sid` debe estar
   marcada `HttpOnly` y `SameSite=Lax` (y `Secure` en un entorno https).
   `document.cookie` en la consola **no** debe mostrarla.
5. **La sesión responde:**
   ```bash
   curl -s http://localhost:3000/api/v1/session -b "vt_sid=<valor>"
   # {"identityId":"…","displayName":"…","activeContext":null}
   ```
   `activeContext: null` es lo esperado: acceder no otorga contexto, elegirlo es S-003.

---

## Fallos frecuentes

| Lo que ves | Causa | Qué hacer |
|---|---|---|
| Google: `Origen no válido: El URI no debe estar vacío` | La fila `URI 1` de Orígenes autorizados de JavaScript quedó en blanco | Rellénala con `https://<tenant>.auth0.com` o elimina la fila; el bloque es opcional en este flujo (paso 1.5) |
| Google: `Error 400: redirect_uri_mismatch` | El URI de redireccionamiento del cliente no es exactamente `https://<tenant>.auth0.com/login/callback` | Paso 1.5. Revisa esquema, subdominio y barra final; con custom domain de Auth0, usa ése |
| `503 VT_AUTH_UNAVAILABLE` | Falta alguna de las cuatro variables obligatorias | El texto del error nombra cuál |
| Auth0: `Callback URL mismatch` | La URL de Allowed Callback URLs no coincide exacto con `APP_BASE_URL` + `/api/v1/auth/callback` | Iguálalas, atención a la barra final y a http/https |
| Auth0: `connection is not enabled for the client` | Falta activar la conexión Google en la aplicación | Paso 2.2.5 |
| La pantalla de Google dice «Auth0» | Están las *development keys* | Paso 2.2.2 |
| Vuelve a `/auth/callback?status=error&code=VT_AUTH_STATE_INVALID` | El enlace de acceso caducó (10 min), se reutilizó, o la petición salió de otra ventana | Volver a `/login` |
| Vuelve con `VT_AUTH_NO_MEMBERSHIP` | La cuenta autenticó bien pero no tiene identidad en la plataforma y el aprovisionamiento automático está apagado | Crear la membresía, o `AUTH_ALLOW_JIT_PROVISIONING=true` si esa es la política |
| Vuelve con `VT_AUTH_LINK_PENDING` | El correo coincide con una identidad existente pero sin verificar, o coincide con dos | Queda una fila en `identity_link_request` para que la resuelva una persona (ADR-045 §2) |
| Accede, pero `GET /session` responde 401 | La cookie no viaja: orígenes distintos | Parte 3.1 |

---

## Lo que este flujo deliberadamente no hace

- **No guarda tokens de Auth0.** No se pide `offline_access`; el ID token se verifica y
  se descarta. La vida de la sesión es la de `vt_session`, no la del token del proveedor.
- **No manda tokens al navegador.** El cliente recibe una cookie opaca (Anexo §12).
- **No acepta la conexión por query string.** Hay una ruta por mecanismo; que el cliente
  elija con qué se autentica es que elija la puerta.
- **No vincula por correo sin verificar.** Vincular de más es un fallo de seguridad;
  vincular de menos es una molestia (ADR-045).
- **No otorga contexto al acceder.** La sesión nace sin organización activa; elegirla es
  S-003 y se revalida contra el servidor (ADR-026).
