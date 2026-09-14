# Levantar el entorno local

```bash
pnpm install
# Las variables van en el .env de la RAÍZ, y sólo ahí (regla permanente de CLAUDE.md).
# Qué variables existen: docs/operaciones/VARIABLES-DE-ENTORNO.md
pnpm dev
```

Y entra por **<http://localhost:3000>**.

Eso levanta tres cosas:

| Pieza | Dónde | Quién la visita |
|---|---|---|
| PostgreSQL | `127.0.0.1:55432` | Nadie a mano; `pnpm db psql` si hace falta |
| `vt-api` | `localhost:3001` | Nadie directamente |
| `vt-web` | `localhost:3000` | **Tú** |

El navegador habla sólo con el 3000. Next reescribe `/api/v1` hacia la API para que la
cookie de sesión (`HttpOnly`, `SameSite=Lax`) viaje en el mismo origen; por eso
`APP_BASE_URL` es el 3000 y `PORT` el 3001.

## La base de datos

`pnpm db` gestiona un clúster **propio del proyecto** en `~/.vinculaterritorio/pgdata`,
aparte del PostgreSQL que puedas tener en el 5432. Es deliberado: el proyecto no depende
de una instalación que no controla, no pelea por el puerto, y borrarlo no se lleva nada
más por delante.

```bash
pnpm db            # init + start + migraciones + datos de desarrollo
pnpm db status     # versión, tablas, sesiones vigentes
pnpm db psql       # sesión interactiva como vt_migrator
pnpm db stop
pnpm db reset      # BORRA el clúster y lo rehace
```

Autenticación `trust`, escuchando **sólo** en `127.0.0.1`, sin contraseña: es un clúster
de desarrollo con datos sintéticos en un puerto no estándar, y así no hay credencial que
perder ni que versionar por error. No lo uses fuera de tu máquina.

### Roles

Son tres y no es burocracia (ADR-043):

| Rol | Para qué |
|---|---|
| `vt_migrator` | Dueño del esquema. Sólo aplica `db/migrations/*.sql` |
| `vt_app_runtime` | `NOLOGIN NOBYPASSRLS`. Rol **efectivo** de la aplicación: no puede hacer DDL ni evadir RLS |
| `vt_app` | Rol de login, miembro de `vt_app_runtime` |

El pool hace `SET ROLE vt_app_runtime` al abrir cada conexión. Sin eso, una conexión
abierta con un rol privilegiado atravesaría las políticas sin que nadie se entere.

### Datos sembrados

`db/seed-dev.sql` crea la situación que dibuja WF-02: una persona con **dos** membresías
vigentes (para que la pantalla de contexto tenga algo que preguntar) y **una revocada**,
para comprobar que no aparece y no otorga permisos.

Ojo con el nombre: **`db/seed-dev.sql`, no `db/seeds/dev.sql`**. Eran dos semillas
distintas y `scripts/db-local.sh` llegó a usar la equivocada —la de `db/seeds/` no
trae las identidades `…031/032/033` del corpus—. La de `db/seeds/` se retiró en el
merge del 08-09-2026; ahí sólo queda `indicadores-propuestos.sql`.

## Entrar al portal

Mientras no exista el tenant de Auth0 (bloqueo A6), `/login` no puede llevarte a ninguna
parte: te lo dirá en pantalla. Para recorrer el producto, `apps/api/.env` trae
`AUTH_DEV_LOGIN=true`, que permite activar un contexto sin autenticarse:

```bash
MID=$(pnpm -s db psql -c "select id from active_membership limit 1" -tA)
curl -c /tmp/vt.txt -X POST http://localhost:3000/api/v1/contexts/actions/activate \
  -H 'content-type: application/json' -d "{\"membershipId\":\"$MID\"}"
```

**Es un agujero de autenticación**, y existe sólo porque no hay otra puerta todavía.
Ponlo en `false` en cuanto haya tenant. Con `NODE_ENV=production` el código lo ignora.

## Diferencias con el stack rector, dichas y no escondidas

| Qué | Rector | Local hoy | Por qué |
|---|---|---|---|
| PostgreSQL | 18 | **14.19** | Es lo único instalado. El esquema aplica igual, pero no es la misma versión |
| Autenticación | Auth0 | **`AUTH_DEV_LOGIN`** | Bloqueo A6 |

Las dos son deuda, no decisiones.

## Antes de dar algo por terminado

```bash
pnpm verify          # tipos, tests, fronteras, contraste AA, contrato OpenAPI, build
pnpm verify --e2e    # además, con `pnpm dev` levantado en otra terminal:
                     #   barrido de todas las rutas + acceso por rol y por spec
```

El barrido (`scripts/probe-rutas.mjs`) abre **cada** ruta con una sesión válida y falla
si el HTTP no es 200, si la consola registra un error o un aviso de React/Next, o si un
enlace de navegación no lleva a ninguna parte. Un aviso de deprecación cuenta como fallo:
hoy es un aviso y en la próxima versión mayor es una pantalla en blanco.

La sonda de acceso (`scripts/probe-acceso.mjs`) abre una sesión por persona sembrada y
golpea los endpoints del contrato, incluidos los cruzados —activar el contexto de otro,
leer la necesidad y la auditoría de otra organización—, comparando contra lo que el
contrato exige.

Probar sólo el camino que uno acaba de construir no es probar la aplicación.

## Si algo falla

| Lo que ves | Qué pasa |
|---|---|
| `could not bind IPv4 address` al arrancar la base | Ya hay algo en el 55432; `pnpm db status` |
| `/login` dice «el acceso todavía no está habilitado» | Correcto: falta el tenant (A6) |
| `GET /session` responde 401 y la cookie existe | La sesión caducó o se revocó; el portal te manda a `/login` con el motivo |
| La API arranca pero las sesiones se pierden al reiniciar | Falta `DATABASE_URL`: sin ella el almacén es en memoria. `pnpm db status` la imprime |
| `permission denied for view active_membership` | Falta aplicar `0004`: `pnpm db migrate` |
