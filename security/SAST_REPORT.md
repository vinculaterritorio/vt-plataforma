# Evaluación de seguridad de código fuente — VinculaTerritorio

**Informe** `CH-SAST-2026-VT-001` · **Marco** CHSecurity · **Fecha** 2026-09-15
**Clasificación** Confidencial · **Modalidad** SAST L1 *audit-only* (sin ejecución del código del target, sin DAST)

> Este informe describe el estado del código evaluado en un commit concreto, con un
> alcance y una metodología declarados. No es una garantía de seguridad. Que no haya
> hallazgos en un área no demuestra que no existan vulnerabilidades en ella.

---

## 1. Baseline — cómo repetir exactamente este análisis

| | |
|---|---|
| Repositorio | `F:\Code\VT` |
| Remoto | `https://github.com/vinculaterritorio/requerimientos.git` |
| Visibilidad | **PRIVATE** — verificado con `gh repo view vinculaterritorio/requerimientos --json visibility` |
| Commit evaluado | `ad9390ae517d2bd2e25cb5fc968e2e77116334bf` |
| Rama | `main` |
| Fecha del commit | 2026-09-15 11:13:52 -0300 |
| Asunto | `ci: retirar GitHub Actions y bajar la puerta a la maquina` |
| Árbol de trabajo | Limpio salvo `security/` (los entregables de esta evaluación, no versionados) |
| Archivos versionados | 1.121 |
| LOC `.ts/.tsx/.js/.mjs` | 110.663 |
| Commits en el historial | 562 |

El reconocimiento comenzó sobre `0fb28f85`. Durante la sesión el dueño commiteó el retiro
de los workflows de GitHub Actions, y el análisis se congeló sobre el commit resultante
`ad9390ae`. Se deja escrito porque un informe que no dice sobre qué árbol corrió no es
reproducible.

Para repetirlo: `git checkout ad9390ae` y después `.\security\run-sast.ps1`.

### Herramientas — versión y resultado bruto

| Herramienta | Versión | Resultado bruto | Evidencia |
|---|---|---|---|
| Semgrep | 1.174.0 | 1.146 reglas · 972 archivos · **33 coincidencias** · exit 0 | `SAST_EVIDENCE/semgrep.sarif.json` |
| ESLint + `eslint-plugin-security` | 10.10.0 / 4.0.1 | **0 errores, 7 avisos** | `SAST_EVIDENCE/eslint-*.json` |
| pnpm audit | pnpm 9.12.0 (corepack) | 924 deps · **12 advisories / 14 vulnerabilidades** | `SAST_EVIDENCE/pnpm-audit.json` |
| git grep / git log -S | 2.55.0.windows.3 | ver §5 | `SAST_EVIDENCE/baseline-git.txt` |
| CHSecurity `40_sast_analysis` | repo `F:\C4A\chsecurity` | 7 hallazgos agregados por CWE (2.ª ejecución) | `proyectos/certificaciones/vinculaterritorio/resultados.json` |
| Revisión manual (HITL) | — | 8 hipótesis refutadas, 6 hallazgos originados | este documento |

**No disponibles** en esta máquina, y por tanto no ejecutadas: gitleaks, trufflehog, trivy,
osv-scanner, CodeQL CLI, snyk. Bandit no aplica (el target no tiene Python en producción).

### Política de red aplicada

Ni una línea de código fuente salió de la máquina. Lo único que salió: la **descarga de
reglas** de semgrep desde su registry, con telemetría apagada (`--metrics=off`), y la
consulta de `pnpm audit` al registry npm con el **árbol de dependencias**. Autorizado
explícitamente por el dueño antes de ejecutar. Cero GitHub Actions, cero workflows, cero
despliegue, cero minutos de CI.

---

## 2. Arquitectura detectada

Monorepo pnpm (`vinculaterritorio`), Node ≥22, Turborepo, 4 workspaces.

| Componente | Stack |
|---|---|
| `apps/api` | **NestJS 10** + Express · `helmet` · `pg` (SQL crudo, sin ORM) · `jsonwebtoken` · `cls-hooked` |
| `apps/web` | **Next.js 16.3** App Router + React 19 · un único API route (`/api/v1/[...path]`, proxy BFF) · `middleware.ts` |
| `packages/auth` | OIDC/OAuth (`jose`) · `session.service.ts` · `db-context.ts` |
| `packages/contracts` · `packages/ui` | Contratos compartidos · tokens y componentes |
| Datos | **PostgreSQL con RLS real**: `SET ROLE vt_app_runtime` por conexión + `set_config('vt.organization_id', …, true)` LOCAL por transacción |
| AuthN | **Auth0 OIDC** (BFF, ADR-069) + **PKCE** + cookie `vt_sid` HttpOnly/SameSite=Lax/Secure |
| AuthZ | `PolicyGuard` global (`APP_GUARD`) + membresías por organización + capacidad `platform.admin` |
| Superficie | 29 controllers · 20 módulos de dominio · 71 migraciones SQL |
| Infra | Docker (4 imágenes) · Vercel (web) · Railway (api) · GCP staging vía OpenTofu |

---

## 3. Resultado

```
SAST SECURITY GATE
Repository:              F:\Code\VT
Commit:                  ad9390ae517d2bd2e25cb5fc968e2e77116334bf
Branch:                  main
Critical:                0
High:                    1
Medium:                  7
Low:                     4
Info:                    1
False Positives Rejected: 41
Security Gate:           FAIL
```

**Por qué FAIL.** Existe un hallazgo **High confirmado y no mitigado**: `VT-SAST-001`, dos
credenciales con su valor completo dentro de un archivo versionado. La única mitigación que
cuenta —rotar la credencial— no se ha ejecutado, y limpiar el archivo no la sustituye. En
cuanto se rote, el gate pasa a **PASS WITH OBSERVATIONS**: ningún otro hallazgo justifica
bloquear la versión.

**Severidad y confianza van separadas.** Un hallazgo puede ser High con confianza Media, y
eso se dice. Ninguna severidad se asignó por el nombre de la regla que la detectó.

---

## 4. Hallazgos

> Detalle completo, campo por campo, en `SAST_FINDINGS.json`. Aquí va lo que hace falta
> para decidir. Ningún número de línea de este informe está inventado: todos salen de un
> comando que está citado junto al hallazgo.

### VT-SAST-001 · HIGH · confianza ALTA (exposición) / MEDIA (explotabilidad)

**Secreto de firma JWT de Supabase y contraseña de base de datos en claro, en un archivo versionado.**

`docs/historico/2026-09/DEPLOYMENT_PROCEDURE.md:30-31` · CWE-798, CWE-540 · OWASP A07:2021

En la línea 30 vive `SUPABASE_JWT_SECRET` con sus 88 caracteres base64 completos: es el
secreto con el que se **firman** los JWT de ese proyecto Supabase, de modo que quien lo
tiene puede acuñar un token válido para cualquier usuario y cualquier rol, incluido
`service_role`. En la línea 31, `DATABASE_URL` con usuario, contraseña de 16 caracteres y
host del pooler, en claro. El archivo está versionado (`git ls-files` lo devuelve) y está
en el árbol de HEAD.

Lo que convierte esto en un hallazgo y no en un descuido: en **ese mismo archivo**,
`AUTH0_CLIENT_SECRET` y `GEMINI_API_KEY` **sí** fueron sustituidos por marcadores de
revocación el 09-09 y el 13-09. La remediación del incidente documentado en
`docs/operaciones/SECRETO-FILTRADO.md` limpió las dos credenciales con prefijo reconocible
y dejó intactas las dos que no lo tienen. La causa está en `VT-SAST-002`.

Evidencia (valores enmascarados; no se reproducen completos en ningún entregable):

```
docs/historico/2026-09/DEPLOYMENT_PROCEDURE.md:30
  SUPABASE_JWT_SECRET="W0nV70c2uteY****REDACTED****pw=="      (88 chars base64)
docs/historico/2026-09/DEPLOYMENT_PROCEDURE.md:31
  DATABASE_URL="postgres://postgres.xqhynzwcbzbzjwbokkym:****REDACTED****@aws-0-us-east-1.pooler.supabase.com:6543/postgres?…"
```

Dos precisiones que bajan el riesgo respecto de lo que dice el registro interno del equipo:

- El repositorio es **privado** (verificado). `SECRETO-FILTRADO.md` afirma que el secreto
  «sigue siendo público»; no lo es. Sobreestimar la exposición desgasta la credibilidad del
  registro igual que subestimarla.
- `git grep supabase` **no devuelve una sola referencia** en `apps/`, `packages/` ni `db/`:
  Supabase parece ser un stack anterior, ya abandonado. Si ese proyecto fue eliminado, el
  impacto técnico es nulo y queda sólo la exposición histórica.

Y una que lo mantiene alto: no se puede saber quién copió el repositorio en estos meses, y
**comprobar si el proyecto Supabase sigue vivo exige tocarlo**, lo que está fuera de alcance.
Por eso la confianza sobre la explotabilidad es MEDIA y no ALTA.

*CVSS v4.0* `AV:N/AC:L/AT:N/PR:L/UI:N/VC:H/VI:H/VA:H/SC:N/SI:N/SA:N` — banda **HIGH**.
No se fija un numérico definitivo: el factor que decide el impacto no es verificable dentro
del alcance. Bajo «proyecto vivo» el vector cae en banda HIGH; bajo «proyecto eliminado» el
impacto técnico es nulo.

**Qué hacer, en este orden:**

1. **Rotar antes que limpiar.** Determinar si el proyecto `xqhynzwcbzbzjwbokkym` existe. Si
   existe: rotar el JWT secret y la contraseña de la base, hoy. Si no se usa: eliminar el
   proyecto, que es la rotación definitiva.
2. Sustituir ambos valores por marcadores, con la misma forma que ya se usó para las otras dos.
3. Actualizar `SECRETO-FILTRADO.md`. Hoy afirma que «se comprobó el resto del repositorio».
   Se comprobó con una puerta que no podía ver estas formas, y esa frase es exactamente la
   razón por la que nadie volvió a mirar.
4. **No** reescribir el historial como reparación. El propio documento del equipo ya lo dice
   y tiene razón: no alcanza a las copias distribuidas.

---

### VT-SAST-002 · MEDIUM · confianza ALTA

**La puerta de secretos sólo reconoce credenciales con prefijo, y es ciega justo a las dos formas que sobrevivieron.**

`scripts/check-secretos.mjs:43` · CWE-693 · OWASP A05:2021

La puerta detecta `GOCSPX-`, `AIza`, `sk-`, `ghp_`, `AKIA` y cabeceras de clave privada.
La decisión es consciente y está bien argumentada en el propio archivo: «no intenta adivinar
una contraseña» porque eso es indecidible y una puerta ruidosa se apaga. **El argumento es
correcto; la conclusión se queda corta.** Hay dos formas que no son indecidibles y hoy no se
miran: un secreto base64 de ≥40 caracteres asignado a una variable cuyo nombre contiene
`SECRET`, y una URL de conexión con contraseña embebida. Son exactamente las dos de
`VT-SAST-001`.

La prueba de que el hueco es real: `DEPLOYMENT_PROCEDURE.md` **pasa la puerta hoy**, con dos
credenciales dentro.

Arreglo: dos patrones más, y un caso de prueba por cada uno en
`scripts/pruebas/check-secretos.test.mjs` —incluido un caso **negativo** con un marcador de
documentación (`USER:PASSWORD@host`), para que el arreglo no acabe siendo borrar las guías.

---

### VT-SAST-003 · MEDIUM · confianza ALTA

**Las imágenes de contenedor borran el lockfile e instalan sin fijar versiones.**

`Dockerfile.api:19` y `Dockerfile.web:19` · CWE-1357, CWE-494 · OWASP A08:2021

```
RUN rm -f pnpm-lock.yaml && pnpm install --no-optional
```

El comentario que lo acompaña —«regenerar en Alpine sin problemas»— describe un problema
real de plataforma, pero la solución elegida elimina el único artefacto que garantiza que la
imagen contenga las dependencias auditadas. Cada build resuelve el rango semver contra el
registry en ese momento: una versión nueva y comprometida de cualquier dependencia
transitiva entra sola. Anula además, dentro de la imagen, los cuatro overrides de seguridad
de `package.json`.

`Dockerfile` (producción, Railway) **no** tiene este defecto: usa `--frozen-lockfile`,
correctamente. El problema está en las imágenes que construye `docker-compose.yml`.

---

### VT-SAST-004 · MEDIUM · confianza ALTA

**Los cuatro contenedores corren como root.**

`Dockerfile`, `Dockerfile.api`, `Dockerfile.web`, `Dockerfile.postgres` · CWE-250 · OWASP A04:2021

Medido: `grep -c '^USER'` devuelve **0** en los cuatro. Sobre la imagen de producción es
donde más importa: cualquier ejecución de código que se consiga en el proceso Node arranca
ya con uid 0, y desaparece la barrera entre «comprometer la aplicación» y «comprometer el
contenedor». No es una vía de entrada — es un multiplicador de impacto.

`node:22-alpine` ya trae un usuario `node` sin privilegios creado. Activarlo es una línea.

**Dato colateral que conviene mirar:** el `Dockerfile` de producción dice en su cabecera
«El typecheck lo cubre CI (sast.yml)». `sast.yml` se retiró en el commit que estamos
certificando. El control compensatorio que esa imagen declara ya no existe.

---

### VT-SAST-005 · MEDIUM · confianza ALTA

**El origen web —el que pinta HTML y guarda la cookie— se sirve sin ninguna cabecera de seguridad.**

`apps/web/next.config.js`, `apps/web/vercel.json`, `apps/web/src/middleware.ts` · CWE-1021, CWE-693 · OWASP A05:2021

`helmet` está bien configurado en `apps/api/src/main.ts:113`: CSP, HSTS con `preload`,
`frameguard: deny`, `noSniff`, `referrerPolicy`. Pero se aplica a la **API**, que responde
JSON. El origen que sirve HTML, ejecuta JavaScript y sobre el que vive `vt_sid` es
`apps/web`, y ahí no hay ninguna: `next.config.js` no define `headers()`, `vercel.json` no
define cabeceras, y `middleware.ts` sólo redirige. Verificado: el grep de
`headers()|Content-Security-Policy|X-Frame-Options|Strict-Transport` sobre los tres archivos
no devuelve nada.

En la práctica: la aplicación se puede embeber en un iframe de cualquier origen
(*clickjacking* sobre acciones de sesión), no hay CSP que limite el daño de un XSS futuro, y
no hay HSTS emitida por la aplicación.

Al escribir la CSP hay que resolver el script inline de apariencia
(`layout.tsx:101`) con **nonce**, no con `unsafe-inline`. Y conviene empezar en
`Content-Security-Policy-Report-Only` para medir qué rompe, en vez de adivinar.

---

### VT-SAST-006 · MEDIUM · confianza ALTA (hueco) / el impacto depende de una condición

**La capacidad de administrador de plataforma se toma por orden de llegada, desde un endpoint sin política declarada.**

`apps/api/src/controllers/platform-admin.controller.ts:167` · CWE-1188, CWE-284 · OWASP A01:2021

La cobertura de autorización de este repositorio es, medida, muy buena: `PolicyGuard` está
registrado como `APP_GUARD` global y de 28 controladores **todos** declaran `@RequirePolicy`
en cada handler, salvo cuatro casos deliberados (`context`, `health`, `session`,
`test-session`). El único hueco en un controlador **privilegiado** está aquí: 13 handlers,
11 políticas.

Uno de los dos sin política es informativo. El otro es
`POST /api/v1/admin/platform/actions/claim`, que **concede** la capacidad de administrador
de plataforma. Lo único que exige es `requireCtx(req)` —una sesión válida— y que la tabla
`platform_admin` esté vacía. No exige membresía en ninguna organización, ni rol, ni
invitación. El primero que llegue con una sesión se queda con el control cross-tenant.
Y `GET /admin/platform` devuelve `{claimed: false}` a cualquiera con sesión, es decir,
**anuncia que la ventana está abierta**.

**Lo que intenté refutar y no pude refutar:** que hubiera una condición de carrera.
`claimPlatformAdmin` usa `pg_advisory_lock` + `INSERT … WHERE NOT EXISTS` en la misma
conexión. Es atómico. Ese ataque no existe, y queda registrado como refutado.

**Lo que sí queda:** que el control de autorización de un endpoint que reparte poder
cross-tenant sea una omisión y no una decisión escrita. En una instancia ya reclamada la
respuesta es 409 y no hay nada que explotar; en el arranque de una instancia nueva, o en
cualquier entorno recreado desde cero (staging, demo, restauración), sí lo hay.

El repositorio **ya tiene** el mecanismo correcto para esto: `platform_admin_pendiente`
(migración 0052), que exige correo **verificado** por el proveedor. El endpoint `claim` es un
camino paralelo y más débil hacia el mismo sitio.

---

### VT-SAST-007 · MEDIUM · confianza ALTA

**El alta automática de identidades (JIT) está implementada dos veces, con valores por defecto opuestos.**

`apps/api/src/db/identity.repository.ts:42-47` vs `apps/api/src/auth/oidc.config.ts:78` · CWE-1188, CWE-710

La misma decisión de seguridad —si un login correcto crea una identidad nueva— se resuelve
en dos sitios con criterios distintos:

```ts
// oidc.config.ts:78  → sin variable, FALSE
allowJitProvisioning: env.AUTH_ALLOW_JIT_PROVISIONING === "true",

// identity.repository.ts:42-47  → sin variable, TRUE salvo en producción declarada
export function isJitProvisioningEnabled(): boolean {
  const raw = process.env.AUTH_ALLOW_JIT_PROVISIONING;
  if (raw === "false" || raw === "0") return false;
  if (raw === "true"  || raw === "1") return true;
  return process.env.NODE_ENV !== "production";
}
```

Un despliegue sin `NODE_ENV`, o con `NODE_ENV=development` —que es exactamente lo que fija
`docker-compose.yml:53` para el servicio api— activa el alta automática por omisión.

El equipo ya identificó la consecuencia: el propio `docker-compose.yml` lleva escrito «con
esa variable cualquiera entra sin credencial». La observación es correcta; lo que quedó
pendiente es que el arreglo se aplicó al compose y no al valor por defecto del código.

Por sí solo el impacto es bajo: RLS impide que una identidad sin membresía vea nada. La
severidad viene de que **encadena con VT-SAST-006**: identidad automática + endpoint `claim`
sin política = cualquier cuenta de Google puede reclamar una instancia sin reclamar.

Arreglo: una sola función, y que el valor por defecto sea el seguro en todos los entornos.
Deducir una decisión de seguridad de `NODE_ENV` convierte una variable de empaquetado en un
control de acceso.

---

### VT-SAST-008 · MEDIUM · confianza ALTA (existencia) / REQUIERE VALIDACIÓN (alcanzabilidad)

**14 vulnerabilidades conocidas en dependencias: 0 critical, 0 high, 11 moderate, 3 low.** *(SCA, no SAST)*

`pnpm-lock.yaml` · CWE-1395 · OWASP A06:2021 · 924 dependencias auditadas

Las que importan en producción:

| Paquete | Versión | CVE | Vía |
|---|---|---|---|
| `@nestjs/core` | 10.4.22 | CVE-2026-35515 | directa |
| `qs` | 6.14.2 | CVE-2026-8723, CVE-2026-82562, CVE-2026-82417 | `platform-express` → `body-parser` |
| `file-type` | 20.4.1 | CVE-2026-31808, CVE-2026-32630 | `@nestjs/common` |
| `body-parser` | 1.20.4 | CVE-2026-12590 | `platform-express` |

El resto (`ajv`, `webpack`, `vitest`/`@vitest/mocker`) entra sólo por herramientas de build
y prueba.

**Por qué esto no se veía:** el gate de CI retirado usaba `--audit-level=high`. Estas 14
pasaban en verde. No aparecieron hoy; es que el umbral no las miraba. Bajar el umbral local
a `moderate` es la mitad del arreglo; la otra mitad es subir NestJS a 11.1.18+, que es un
salto de major y merece su propia rama.

---

### VT-SAST-009 · LOW — `infra/envs/staging/main.tf:21`

Cloud SQL de staging sin `require_ssl`. El bloque **sí** hace lo importante
(`ipv4_enabled = false` + `private_network`, sin IP pública, ADR-043), así que el riesgo real
es bajo: queda la defensa en profundidad dentro de la VPC. CWE-319.

### VT-SAST-010 · LOW — `pnpm-workspace.yaml:1`

Sin `minimumReleaseAge`, sin `trustPolicy: no-downgrade`, sin `blockExoticSubdeps`. Las tres
defensas de cadena de suministro que pnpm ofrece, ninguna activa. Exigen pnpm ≥ 10.26. CWE-829.

### VT-SAST-011 · LOW — `postgres-init/00-vt-roles.sql:41`, `20-local-roles.sql:34`

`vt_migrator` (con `CREATEROLE`) y `vt_app` se crean con `'vt_password_dev'`, literal y
versionada. Coherente con un entorno local, y el nombre lo declara. El riesgo no es local:
es que nada impide que estos scripts corran sobre una instancia alcanzable. CWE-1393.

### VT-SAST-012 · LOW — `package.json:34`

Los cuatro overrides de seguridad (`multer`, `glob`, `picomatch`, `tmp`) **dejan de leerse
con pnpm ≥ 10**; la propia herramienta lo avisa. Hoy no hay exposición: `packageManager` fija
`pnpm@9.12.0`, corepack lo respeta (verificado) y el lockfile ya lleva las versiones
corregidas. El riesgo es futuro y silencioso: el día que se suba pnpm —que es lo que hace
falta para VT-SAST-010— las cuatro remediaciones desaparecen sin que nada falle. Moverlos a
`pnpm-workspace.yaml` **antes** de subir de versión. CWE-1104.

### VT-SAST-013 · INFO — `apps/api/src/main.ts:116`

`styleSrc` incluye `'unsafe-inline'`. Sobre la API el efecto es nulo: responde JSON. Se
registra porque esa CSP es la plantilla natural de la que saldrá la del frontend
(VT-SAST-005), y ahí sí tendría consecuencia. `scriptSrc` está correctamente en `'self'`.

---

## 5. Secretos

Búsqueda sobre archivos versionados (`git grep`) y sobre los 562 commits del historial
(`git log -S`), con una lista acotada de formas. **Ningún valor se reproduce completo en
ningún entregable.**

| Forma | Commits en historial | Veredicto |
|---|---|---|
| `SUPABASE_JWT_SECRET` base64 | presente en HEAD | **VT-SAST-001 — real, pendiente de rotar** |
| `postgres://usuario:contraseña@` (Supabase) | presente en HEAD | **VT-SAST-001 — real, pendiente de rotar** |
| `GOCSPX-` | 8 | Ya remediado (09-09-2026). Marcador en HEAD. **Rotación declarada pendiente** en `SECRETO-FILTRADO.md` |
| `GEMINI_API_KEY` | — | Ya remediado (13-09-2026). Marcador en HEAD. Rotación pendiente |
| `AKIA`, `ghp_`, `BEGIN RSA PRIVATE KEY` | 3, 1, 1 | **Falsos positivos**: son los patrones que busca la propia puerta, sus casos de prueba, y una cadena dentro de un informe generado de Playwright |
| `postgresql://…` en docs y scripts | 12 | Marcadores (`USER:PASSWORD`, `vt_app:PASSWORD`, `neon_user:PASSWORD`) — correctos, deben seguir pasando |
| `vt_password_dev` | presente | **VT-SAST-011** — credencial de desarrollo declarada, no secreto de producción |

Los 7 archivos `.env` en disco (incluido uno de 17 KB en la raíz y `apps/api/.env`) **no
están versionados**: `.gitignore` los cubre y `git ls-files` lo confirma. Su contenido no se
abrió: no forma parte del alcance.

**Necesidad de rotación** — sólo lo puede hacer el dueño:

| Credencial | Urgencia | Dónde |
|---|---|---|
| `SUPABASE_JWT_SECRET` | **Ahora**, si el proyecto existe | Panel de Supabase → API → JWT Settings |
| Contraseña de BD Supabase | **Ahora**, si el proyecto existe | Panel de Supabase → Database |
| `AUTH0_CLIENT_SECRET` | Pendiente desde el 09-09-2026 | Google Cloud Console → Credentials → Reset secret |
| `GEMINI_API_KEY` | Pendiente desde el 13-09-2026 | Google AI Studio |

---

## 6. Deduplicación y validación adversarial

```
52 resultados brutos  →  normalización  →  deduplicación  →  validación HITL  →  13 hallazgos
   (33 semgrep + 7 eslint + 12 advisories)                                        41 rechazados
```

Ejemplos de deduplicación con trazabilidad conservada:

- Los 3 resultados de semgrep sobre `pnpm-workspace.yaml:1` (tres reglas distintas del mismo
  paquete de reglas) → un solo hallazgo `VT-SAST-010`.
- `dockerfile.security.missing-user` disparó sólo en `Dockerfile:19`; la revisión manual
  encontró que **los cuatro** Dockerfile tienen el mismo defecto → un hallazgo con cuatro
  ubicaciones, no cuatro hallazgos.
- Las 26 coincidencias de `support.js` son **tres copias del mismo archivo** en `docs/` y
  `specs/` → una sola refutación.

### Lo que se intentó refutar y se refutó

Todo hallazgo Critical/High candidato pasó por revisión manual con el objetivo explícito de
tumbarlo. Estos ocho no sobrevivieron, y se documentan porque un informe que sólo cuenta lo
que encontró no permite juzgar cuánto buscó:

| Hipótesis | Por qué se rechaza |
|---|---|
| **Inyección SQL** en 9 sitios con interpolación de identificadores | Los nombres de tabla salen de mapas cerrados (`TABLA[subjectType]` con `if (!tabla) return false`) o de tipos union literal. Los constructores de `WHERE` sólo concatenan fragmentos con marcadores `$1..$n`; los valores van **siempre** parametrizados y `status` se valida contra el enum antes de usarse |
| **Inyección de fórmulas CSV** en la exportación | Ya neutralizada: `ARRANQUES_PELIGROSOS = ['=','+','-','@',TAB,CR]` con comilla simple antepuesta, más comillado RFC 4180 correcto |
| **Open redirect** vía `redirect_to` | Validado en **tres** capas independientes. Exigen `/` inicial, rechazan `//`, rechazan `\`, y el controlador de `modules/auth` añade el rechazo de todo carácter < 0x20 |
| **SSRF** en el proxy BFF | El origen sale de `API_ORIGIN` (entorno, no petición) y los segmentos pasan por `encodeURIComponent`. `redirect: 'manual'` |
| **SSRF** en el adaptador Gemini | Host literal fijo; sólo el nombre del modelo es variable y va codificado |
| **Confusión de algoritmo** en el `id_token` | Lista blanca explícita antes de verificar; `alg:none` y HS256 quedan fuera por diseño. Se validan `iss`, `aud`, `azp` y `nonce` |
| **Condición de carrera** en el reclamo de plataforma | `pg_advisory_lock` + `INSERT … WHERE NOT EXISTS`. Atómico |
| **XSS** vía `dangerouslySetInnerHTML` | El contenido es una constante estática de `@vt/ui`; no hay dato de usuario en el flujo |

Más 26 coincidencias de semgrep en archivos que no se empaquetan ni se sirven
(`support.js` de referencia de diseño ×3, `stress.test.ts`) y 7 avisos de ESLint, todos en
código de prueba o arnés e2e.

---

## 7. Lo que está bien hecho

Un informe que sólo lista defectos da una imagen falsa de este código. Lo siguiente se
verificó leyendo el código, no asumiendo:

- **Aislamiento multi-tenant real.** RLS con `SET ROLE vt_app_runtime` por conexión y
  `set_config('vt.organization_id', …, true)` LOCAL por transacción. Sin esa llamada no pasa
  ninguna fila: **falla cerrado, no en silencio**. Hay pruebas dedicadas de fuga de GUC entre
  transacciones (`audit-guc-leak.test.ts`).
- **Autorización con denegación por defecto** y cobertura medida de 1:1 en 27 de 28
  controladores.
- **Verificación de `id_token` correcta**: lista blanca de algoritmos, `iss`, `aud`, `azp`,
  `nonce`, JWKS remoto.
- **Sesiones**: `randomBytes(32)`, se guarda el SHA-256 y no el valor, y desactivar a una
  persona le **quita la sesión**, no sólo el permiso.
- **CORS** con lista de permitidos explícita y `credentials: true`; nunca `origin: true`.
- **Exportación masiva** con permiso propio separado del de lectura, tope de filas,
  neutralización de fórmulas y bitácora en la **misma transacción** que la lectura: no hay
  copia sin rastro.
- **Comparación en tiempo constante** en el secreto de acuñación de sesiones de prueba, y
  **404 en lugar de 403** cuando la ruta no está configurada.
- **Limitador de peticiones por identidad**, no por IP, para no castigar a una oficina tras
  NAT.
- El repositorio **documenta sus propios incidentes** con doctrina de rotación correcta.
  `VT-SAST-001` es un fallo de aplicación de esa doctrina, no de la doctrina.

---

## 8. Limitaciones de esta evaluación

1. **Fallo de herramienta, corregido y documentado.** La primera ejecución del módulo
   `40_sast_analysis` de CHSecurity devolvió `PASS — No se encontraron vulnerabilidades.
   Engines: certengine-regex`, más «0 rutas, 0 middlewares» y «0 dependencias auditadas».
   Ese PASS no era un resultado: el módulo invoca el binario como `semgrep` a secas
   (`framework/sast_core.py:1062`), no lo encontró en el PATH del subproceso, y degradó al
   motor de expresiones regulares **sin declarar la degradación**. Con `.venv/Scripts` en el
   PATH la segunda ejecución sí usó `Semgrep OSS` y produjo 7 hallazgos agregados. Un control
   que puede pasar porque su motor no arrancó no protege de nada; queda escrito para quien lo
   corra la próxima vez.
2. **Las severidades del módulo de CHSecurity no son las de este informe, a propósito.** El
   módulo asigna severidad y CVSS por el **nombre de la regla**: clasifica «crítico / 9.0» la
   ausencia de `USER` en el Dockerfile, y «alto / 7.5» tres coincidencias de *prototype
   pollution* que viven en un runtime de referencia dentro de `docs/` que no se empaqueta ni
   se sirve. Aquí las severidades son las de la validación manual. La salida cruda del módulo
   se conserva en `resultados.json` para que la diferencia sea auditable.
3. **Sin CodeQL**: no hay análisis de flujo interprocedural con motor dedicado. El
   seguimiento `source → sink` viene de semgrep y de lectura manual, y esa es una cobertura
   menor.
4. **Sin escáner de secretos dedicado** (gitleaks, trufflehog no instalados). La búsqueda en
   el historial usó una lista acotada de formas: cobertura parcial y deliberadamente acotada.
5. **Sin DAST**: ningún hallazgo está confirmado por explotación. Los marcados CONFIRMADO lo
   están por lectura de código y comando reproducible.
6. Los 62 `*.test.ts` de `apps/api/src` se leyeron como **controles compensatorios**, no como
   objetivo de hallazgos.
7. No se abrió el contenido de ningún `.env`: sólo se verificó que no estén versionados.
8. **Ausencia de hallazgos no demuestra ausencia de vulnerabilidades.**

---

## 9. Entregables

| Archivo | Qué es |
|---|---|
| `security/SAST_REPORT.md` | Este documento |
| `security/SAST_SUMMARY.md` | Resumen ejecutivo y acciones priorizadas |
| `security/SAST_FINDINGS.json` | Catálogo completo, campo por campo. **Derivado**: lo genera `build_findings.py`, no se edita a mano |
| `security/build_findings.py` | Generador del JSON |
| `security/run-sast.ps1` | Repite el análisis localmente. `0 = PASS · 1 = FAIL · 2 = ERROR DE EJECUCIÓN` |

**El script está verificado ejecutándose, no sólo escrito.** Ejecución completa del
2026-09-15 11:52 sobre `ad9390ae`, reproduciendo las cuatro capas con los mismos números que
este informe:

```
-- Semgrep (SARIF)              33 coincidencias brutas
-- ESLint                       errores: 0
-- Secretos                     2 (DEPLOYMENT_PROCEDURE.md:30 y :31, valores no impresos)
-- Dependencias (SCA)           critical=0 high=0 moderate=11 low=3
-- SAST SECURITY GATE           FAIL      (exit 1)
```

Llegar ahí costó tres intentos, y los tres fallos quedaron documentados **dentro del script**
porque los tres eran del tipo que no se parece a un fallo:

1. `2>` sobre un ejecutable nativo en PowerShell 5.1 convierte cada línea de stderr en
   `NativeCommandError`; con `$ErrorActionPreference='Stop'` eso aborta el script aunque el
   programa haya salido con 0. Semgrep escribió el SARIF entero (2,28 MB) y el script salió
   con 2, dejando además el log de stderr vacío. Resuelto con `Start-Process`.
2. `Get-Command pnpm` resuelve aquí a un script de shell sin extensión que `Start-Process` no
   puede lanzar (`%1 no es una aplicación Win32 válida`). Resuelto usando el shim `pnpm.cmd`.
3. La primera versión de la comprobación de secretos daba **14 avisos de los que 13 eran
   marcadores de documentación**, y encima no detectaba la línea 30. Es exactamente el
   defecto contra el que avisa `check-secretos.mjs` en su cabecera: una puerta ruidosa se
   apaga. Resuelto filtrando por forma —≥12 caracteres con minúscula, mayúscula y dígito—,
   que deja pasar `USER:PASSWORD` y `vt_password_dev` y atrapa las dos reales.

El modo `-Offline` no habría detectado nunca los dos primeros: salta justo esos pasos.
| `security/SAST_EVIDENCE/` | Salidas crudas: SARIF de semgrep, JSON de ESLint, JSON de pnpm audit, baseline git, logs de error de las herramientas |

Registro de la certificación en CHSecurity:
`F:\C4A\chsecurity\proyectos\certificaciones\vinculaterritorio\` (`scope.json`,
`resultados.json`, `threat-intel-research.json`).

---

*CHSecurity · CH-SAST-2026-VT-001 · commit `ad9390ae` · 2026-09-15*
