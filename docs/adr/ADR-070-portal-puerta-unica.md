# ADR-070 — Portal de una sola puerta y ciclo de vida de la sesión

- **Estado:** Aceptado
- **Fecha:** 2026-08-31
- **Decisores:** Dueño (elección explícita) · Frontend/Producto · Backend/IAM
- **Requisitos:** VT-INT-IAM-001 (P0) · VT-UX-CTX-001/002 (P0) · VT-IAM-RF-011 · S-001 · S-002 · S-003
- **Relacionados:** ADR-069 (Google vía Auth0) · ADR-045 · ADR-026 · WF-01 · WF-02

## Contexto

Dos problemas distintos que se resuelven juntos porque son el mismo recorrido.

**Uno: no había una puerta.** Cada pantalla pedía la sesión por su cuenta, y quien no la
tenía veía la pantalla, luego el esqueleto, y por último un aviso de que no podía estar
ahí. La expiración se manifestaba como un 401 crudo en medio de una acción. No había
cierre de sesión en ninguna parte de la interfaz.

**Dos: el mock y la spec se contradecían.** `31-acceso-contexto.html` (WF-01) dibuja un
formulario con **correo institucional y contraseña** y anota «Auth0 no se expone». Pero
S-001 exige **Authorization Code + PKCE vía BFF**, que es justamente lo que impide que la
contraseña pase por nuestro código. Literalmente, no se pueden cumplir los dos.

## Decisión

### 1. La puerta es una, y es la pantalla del proveedor con nuestra marca

Se resuelve la contradicción por **Universal Login con dominio propio y plantilla de
marca**: la pantalla vive en `login.vinculaterritorio.cl`, la sirve el tenant, y está
pintada con los tokens del sistema. La persona ve correo, contraseña y «Continuar con
Google» en **una sola pantalla**, y nunca lee la palabra Auth0.

Se cumple el mock (los campos que dibuja existen), se cumple S-001 (sigue siendo
Authorization Code + PKCE) y la contraseña **jamás toca nuestro servidor**.

Se descartó recibir correo y contraseña en un formulario propio y reenviarlos al
proveedor (*Resource Owner Password Grant*): calzaba con el mock al pie de la letra a
cambio de que el backend manejara contraseñas y de perder MFA, detección de credenciales
filtradas y el SSO institucional futuro.

### 2. `/login` deja de ser una pantalla y pasa a ser el punto de entrada

`/login` no dibuja botones cuando no hay nada que decir: **redirige**. Poner ahí un
«Continuar» sería una segunda puerta delante de la puerta — dos pantallas para un solo
acto. Sólo se pinta algo cuando hay algo que comunicar: sesión caducada, acceso fallido,
cuenta sin membresía, o entorno sin acceso habilitado.

Toda ruta protegida sin cookie termina ahí, con la ruta original en `redirect_to`, y se
vuelve exactamente a donde se iba. La guarda está en el middleware de Next, **antes** de
pintar nada.

**La presencia de la cookie no es autoridad.** El middleware no valida: no puede
consultar la sesión, y una cookie caducada llega igual. Quien decide sigue siendo la API,
que responde 401. El middleware sólo evita mostrar una pantalla que no se va a poder usar
(ADR-026: la autoridad nunca es del cliente).

### 3. Entrar y elegir contexto son dos pasos, y ninguno es un callejón

Entrar identifica a la persona; **elegir contexto decide con qué organización trabaja**.
La sesión nace sin contexto y el callback lleva a `/contexto`, que:

- con **una** membresía vigente, la activa y sigue — preguntar algo de respuesta única es
  hacer perder un clic;
- con **varias**, las lista;
- con **ninguna**, lo dice y explica a quién pedirle acceso.

Una membresía revocada no aparece: `GET /contexts` devuelve sólo `active_membership`
(S-003). El mock WF-02 la dibujaba tachada; se prefiere no listarla y explicar en una
nota por qué puede faltar una organización, para no contradecir el contrato de la API.

### 4. La sesión se comporta como un ciclo de vida, no como un booleano

| Momento | Qué ocurre |
|---|---|
| Entrar | Sesión server-side; la cookie lleva un identificador opaco, la base guarda su SHA-256 |
| Trabajar | La caducidad por inactividad se empuja con cada petición; la absoluta no |
| Volver a la pestaña | Se revalida al recuperar el foco: pudo caducar o revocarse mientras tanto |
| Cambiar de contexto | **Rota el identificador**: un sid capturado antes del cambio no sirve después |
| Caducar | Cualquier 401 lleva a `/login?reason=expirada` con la ruta de vuelta, no a un error suelto |
| Salir | Se revoca en el servidor **y** se cierra la sesión del proveedor |

`GET /session` publica `expiresAt` y `absoluteExpiresAt` para que el cliente pueda avisar
antes en vez de romper. El cierre de sesión son dos cierres: si sólo se borrara la cookie,
volver a «Entrar» reingresaría sin pedir nada y la persona creería que cerró sin haber
cerrado.

## Consecuencias

**Positivas.** Una sola pantalla de acceso para todo el portal, con la marca de la
plataforma y sin exponer al proveedor. El recorrido completo —entrar, elegir contexto,
llegar a donde se iba— no tiene pantallas muertas. La expiración deja de ser un error y
pasa a ser un mensaje con una salida.

**Negativas.** El dominio propio de Auth0 es de plan de pago, y la plantilla de marca hay
que mantenerla en el tenant, fuera del repositorio: el sistema de tokens deja de ser la
única fuente para esa pantalla. Se acepta porque la alternativa era manejar contraseñas.

**Pendiente.** La sesión sigue en memoria: `PostgresSessionStore` está escrito contra
`vt_session` (DDL 0004) pero **no ejecutado**, porque vt-api aún no tiene pool y las
credenciales de PostgreSQL no están disponibles (P-25 residual). Mientras siga así, la
sesión no sobrevive a un reinicio ni a un despliegue serverless.

## Verificación

Ejecutada en navegador y por HTTP, con la API y el frontend levantados:

- `/needs` sin cookie → 307 a `/login?redirect_to=%2Fneeds`.
- `/login` sin motivo → 307 a `/api/v1/auth/login?redirect_to=%2Fneeds` → 302 a
  `/authorize` con `code_challenge_method=S256`. Tres saltos, **una sola pantalla**.
- `/login?reason=expirada` → «Tu sesión caducó · Vuelve a entrar; tu trabajo en borrador
  no se perdió», con `role="alert"` y el destino conservado en «Entrar».
- Activar un contexto revocado → 403 `VT_CONTEXT_INVALID`.
- Cambiar de contexto → `Set-Cookie` con un `vt_sid` distinto (rotación).
- `GET /session` → `expiresAt` y `absoluteExpiresAt`.

Sin verificar: el recorrido con un tenant real (bloqueo A6) y la persistencia en
PostgreSQL.
