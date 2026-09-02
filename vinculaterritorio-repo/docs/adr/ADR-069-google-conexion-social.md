# ADR-069 — Google como conexión social de Auth0, no como proveedor aparte

- **Estado:** Aceptado
- **Fecha:** 2026-08-31
- **Decisores:** Dueño (elección explícita) · Backend/Datos · IAM
- **Requisitos:** VT-INT-IAM-001 (P0) · VT-IAM-RF-001 · VT-IAM-RF-002 · S-001 · S-002
- **Relacionados:** ADR-045 (identidad canónica) · ADR-026 (RequestContext) · ADR-042 (RLS) · Anexo §12 del STACK

## Contexto

Se pidió acceso con Google. Había dos maneras de dárselo:

1. **Conexión social del tenant Auth0.** VinculaTerritorio sigue hablando con un solo
   emisor; Google queda detrás, junto a lo que venga después (SAML institucional, MFA).
2. **OIDC directo contra `accounts.google.com`.** Un segundo emisor en el sistema.

La segunda desbloqueaba antes —no exige tener el tenant listo (A6)— pero deroga el
Anexo §12 del STACK («Auth0 autentica / VT autoriza»), obliga a reimplementar en casa
lo que el tenant ya resuelve, y multiplica por dos las rutas de verificación de token
que hay que auditar.

## Decisión

Google entra como **conexión social** (`google-oauth2`) del tenant Auth0.

Consecuencias concretas en el código:

- `authentication_identity.provider = 'auth0'` y `subject` = el `sub` completo que emite
  el tenant (`google-oauth2|1174…`). El emisor es uno solo; **el mecanismo concreto se
  guarda en la columna nueva `connection`** (DDL 0004).
- El botón «Continuar con Google» es la ruta `GET /api/v1/auth/login/google`, que añade
  `connection=google-oauth2` a `/authorize`. La conexión **no** se acepta por query: hay
  una ruta por mecanismo, porque dejar que el cliente elija con qué se autentica es
  dejarle elegir la puerta.
- El flujo es Authorization Code + PKCE (S256) por BFF. El navegador no ve tokens: recibe
  una cookie opaca (`HttpOnly`, `SameSite=Lax`, `Secure` en producción) y el ID token
  muere en el proceso de la API.
- **No se pide `offline_access`.** El BFF no vuelve a llamar al proveedor después del
  callback, así que no hay refresh token que custodiar; la vida de la sesión es la de
  `vt_session`, no la del token del proveedor.
- La vinculación con una identidad existente sigue exactamente las reglas de ADR-045:
  sólo con **correo verificado por el proveedor** y coincidencia exacta. Con Google el
  `email_verified` es fiable para cuentas de Workspace y Gmail, pero se comprueba en cada
  acceso; no se asume.

## Consecuencias

**Positivas.** Añadir mañana el SSO de una universidad no toca ni una línea de este
código: es una conexión más en el tenant. MFA, detección de credenciales filtradas y
bloqueo por fuerza bruta vienen del tenant y no se reimplementan. Hay un solo emisor
que verificar, y por tanto un solo camino que auditar.

**Negativas.** El acceso queda atado al bloqueo A6: sin tenant aprovisionado,
`/api/v1/auth/*` responde `503 VT_AUTH_UNAVAILABLE` con un mensaje que dice qué falta.
Se acepta: un segundo emisor habría desbloqueado la demo a cambio de una deuda de
seguridad permanente.

**Dependencia externa.** Se añade Google como subencargado del tratamiento junto a
Auth0. `data/privacidad.md` §transferencias internacionales ya registra que Auth0
procesa fuera de Chile; Google entra en la misma fila y el mapa de flujos CL-2/CL-3
sigue pendiente antes del Gate H.

## Verificación

`apps/api/src/auth/auth.test.ts` — 46 casos que se ejecutan, no se declaran:

- La URL de `/authorize` lleva `code_challenge_method=S256`, `connection=google-oauth2`
  y no lleva `offline_access`.
- Un ID token con payload manipulado, `alg: none`, emisor distinto, audiencia distinta,
  expirado, con `kid` desconocido o con nonce de otra ventana **no abre sesión**.
- El `state` se consume una sola vez: reproducir el callback falla.
- Las reglas de ADR-045: correo verificado vincula; correo sin verificar deja solicitud
  para revisión humana; correo en dos identidades no elige.
- `auth_event` no contiene correo, `sub`, token ni nombre.

Pendiente de verificación con tenant real (A6): el canje contra `/oauth/token` y la
lectura del JWKS remoto están cubiertos por dobles en las pruebas, no por una llamada
a Auth0.

## Configuración

`docs/auth0-google-setup.md`.
