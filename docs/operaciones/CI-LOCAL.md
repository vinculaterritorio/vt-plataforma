# CI/CD STATUS: LOCAL-FIRST — GITHUB ACTIONS DESHABILITADO

**Desde el 15-09-2026.** GitHub se usa **sólo** como repositorio: ramas, commits, pull
requests e issues. Ningún push, ningún PR y ninguna programación horaria dispara un
*runner* de GitHub. La cuota mensual de Actions se agotó y cada ejecución generaba cargo.

No se ha sustituido por otro servicio de CI/CD, no se ha configurado ningún *runner*
propio y no se ha creado ningún workflow alternativo. **`.github/workflows/` ya no
existe.**

**Nada de lo que se comprobaba se ha eliminado.** Todo se ejecuta en local, y este
documento dice exactamente dónde fue a parar cada cosa.

---

## Cómo se trabaja ahora

```bash
# Mientras se programa, cada pocos minutos
pnpm verify:quick

# Antes de hacer commit o push
pnpm verify

git add -A && git commit && git push
```

Y una vez que la rama está en `main`:

```bash
pnpm vigilar        # ¿responde producción? ¿está al día con main?
```

Códigos de salida de `pnpm vigilar` (#236): **0** sólo si todas las comprobaciones
están ACREDITADAS; **1** si alguna FALLA; **2** si ninguna falla pero algo quedó NO
MEDIDO —`gh` o `railway` sin sesión, directorio no enlazado con `railway link`, log
del API sin la línea `[build]`, una ruta que no contestó—. Con cualquier NO MEDIDO la
última línea es `NO ACREDITADO: …` y nunca «al día». Un 2 no es un fallo de producción:
es que el vigía no pudo mirar, y eso no se da por bueno.

El commit del API se lee con `railway logs --environment production --filter "[build] commit="`
desde el directorio donde se corre el vigía: tiene que estar enlazado (`railway link`).
Sin el filtro, las propias peticiones del vigía empujaban la marca de arranque fuera de
las últimas líneas del log.

**Límites conocidos, sin tapar:** `sha-web` lee el estado que Vercel publicó para el
commit en GitHub, **no qué despliegue sirve hoy el dominio**: una vuelta atrás desde el
panel de Vercel no se ve. Lo mismo con Railway: una vuelta atrás desde su panel deja
`VT_COMMIT` apuntando al commit nuevo con la imagen vieja (ver `CLAUDE.md`). La solución
de fondo es #237 (SHA verificable del API).

---

## Los dos comandos que importan

### `pnpm verify:quick` — mientras se trabaja

| Comprueba | Comando real |
|---|---|
| Lint de `apps/api`, `apps/web` y `packages/ui` | `turbo run lint` |
| Tipos de `apps/api` y `apps/web` | `turbo run typecheck` |
| Fronteras entre módulos (ADR-001) | `node scripts/check-boundaries.mjs` |
| Contraste WCAG 2.2 AA de los tokens | `node scripts/check-contrast.mjs …` |
| Pruebas de `apps/web` y `packages/ui` | `vitest run` |

No toca la base de datos, no construye nada y aprovecha el caché de turbo: repetirlo sin
cambios tarda segundos. **Dice al final lo que NO ha comprobado**, para que un verde de
aquí no se confunda con un verde de la puerta.

### `pnpm verify` — antes de empujar

Todo lo anterior, **y además**:

| Comprueba | Comando real | Venía de |
|---|---|---|
| Contrato OpenAPI | `swagger-cli validate specs/001-vs01/contracts/openapi.yaml` | `swagger-validate.yml` |
| Dependencias con vulnerabilidad alta o crítica | `pnpm audit --audit-level=high` | `sast.yml` |
| Pruebas de `apps/api` | `pnpm --dir apps/api test` | `verificacion-autoritativa.yml` |
| Build de la API | `pnpm --dir apps/api build` | ídem |
| Build del front | `pnpm --dir apps/web build` | ídem |

**Se detiene en el primer fallo** y devuelve código de salida distinto de cero. Con
`pnpm verify --seguir` los enseña todos de una vez.

**Las pruebas de la API necesitan PostgreSQL** en `127.0.0.1:55432`. Si no responde, el
paso se marca **NO MEDIDO** y la puerta falla: no se pinta en verde lo que no se ha
ejecutado.

```bash
docker compose up -d postgres
```

---

## Las dos puertas profundas, que siguen pidiendo Docker

Estas ya existían y no han cambiado; sólo dejaron de ejecutarse solas.

| Comando | Qué hace | Cuánto tarda |
|---|---|---|
| `pnpm gate` | `scripts/verificacion-autoritativa.sh`: construye el esquema **desde cero**, comprueba el número exacto de tablas y vistas, corre las diez suites SQL de `db/tests` —incluida la de aislamiento entre inquilinos— y levanta la aplicación | ~8 min |
| `pnpm e2e` | Playwright: las 37 suites de navegador | ~10 min |

`pnpm gate` necesita un PostgreSQL efímero, igual que el que le daba Actions:

```bash
docker run -d --name vt_ci_pg -e POSTGRES_PASSWORD=vt_password_dev -p 55433:5432 postgres:18-alpine
PSQL_BIN="docker exec -i vt_ci_pg psql" PGPORT_APP=55433 pnpm gate
```

> **`pnpm verify` NO es `pnpm gate`.** La primera no corre las suites SQL ni comprueba
> que las migraciones apliquen sobre una base vacía. Antes de declarar algo terminado,
> la que manda sigue siendo `pnpm gate`.

---

## El gancho de pre-push (opcional)

```bash
pnpm hooks:instalar                    # activa .githooks/pre-push
git config --unset core.hooksPath      # lo desactiva
```

Corre `verify:quick` antes de cada push. **No corre la puerta entera a propósito:** un
gancho de cinco minutos se acaba saltando con `--no-verify`, y entonces no protege nada.

---

## Qué era cada workflow retirado

| Workflow | Disparador | Qué ejecutaba | Dónde vive ahora |
|---|---|---|---|
| `contrast.yml` | push y PR a `dev`/`main` | `pnpm run check:contrast` | `pnpm verify:quick` |
| `sast.yml` | push y PR a `main`/`dev` | `eslint src` en web, `pnpm audit --audit-level=high`, `tsc --noEmit` en api, `typecheck` en web | `pnpm verify:quick` (lint y tipos) · `pnpm verify` (audit) |
| `swagger-validate.yml` | push y PR a `main` que tocaran el contrato | `swagger-cli validate` | `pnpm verify` |
| `verificacion-autoritativa.yml` | **push a cualquier rama**, PR y manual | Dos trabajos con PostgreSQL 18 de servicio: `scripts/verificacion-autoritativa.sh` (base desde cero, suites SQL, aplicación) y `playwright test` con artefacto de rastro si fallaba | `pnpm gate` y `pnpm e2e` |
| `vigilancia-produccion.yml` | **`schedule` cada 30 min** y manual | `curl` a la portada y a `/api/v1/session`, y estado del despliegue del HEAD de `main` | `pnpm vigilar` |

Recuperar cualquiera de ellos, si algún día se paga la cuota:

```bash
git checkout 0fb28f8 -- .github/workflows/
```

---

## Despliegue: no dependía de Actions, y sigue sin depender

**Ningún workflow desplegaba nada.** Se comprobó antes de retirarlos: la única mención a
Vercel en los cinco archivos era el vigía *leyendo* el estado del despliegue.

| Qué | Cómo se despliega | ¿Le afecta retirar Actions? |
|---|---|---|
| Front (`apps/web`) | Integración Git nativa de Vercel: Vercel escucha los push a `main` por su cuenta | **No.** Sigue igual, para bien y para mal —hoy está roto por la issue #139— |
| API (`apps/api`) | Railway, por CLI del dueño (issue #70: no despliega desde git) | **No** |
| Base de datos | `node scripts/migrar.mjs` (desde el 19-09-2026; antes, a mano vía `ssh vt-pg`) | **No** |

> Vercel tiene su **propia** cuota, independiente de los minutos de Actions. Retirar los
> workflows no reduce ni aumenta el consumo de Vercel.

---

## Lo que se pierde, dicho sin adornos

1. **Nadie comprueba por ti.** La puerta ya no corre sola en un checkout limpio: corre en
   la máquina de quien se acuerde de correrla. Un push sin `pnpm verify` entra sin
   verificar y nada lo impide —`main` tampoco tiene protección de rama (P-11)—.
2. **La vigilancia de producción dejó de ser automática.** Era lo único que cazaba «el
   sitio sirve código viejo» sin que nadie preguntara; ahora hay que ejecutar
   `pnpm vigilar`. El 11-09-2026 ese fallo costó nueve horas sin que nadie se enterara.
3. **Se comprueba en una sola máquina, y con su estado.** El valor de la puerta
   autoritativa era precisamente construir la base desde cero en un sitio limpio. En
   local arrastra lo que dejaron las corridas anteriores, salvo que se use el contenedor
   efímero del ejemplo de arriba.

Esto es temporal y reversible: es una decisión de coste, no de ingeniería.
