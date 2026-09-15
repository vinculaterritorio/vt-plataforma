# G-V1.0-READINESS — corte 2026-09-15 — HEAD `8077e457c63c1bf56b3188f020c8d657966765e9`

> **Qué es esto.** Auditoría de cierre, sólo lectura, ejecutada contra el árbol de
> `F:\Code\VT` y contra el remoto `https://github.com/vinculaterritorio/requerimientos.git`
> el 2026-09-15. No se tocó código de producto, no se abrió ni cerró ninguna issue, no se
> contestó ninguna P-*, no se rotó ningún secreto, no hay commit ni push.
>
> **Sustituye a un borrador previo de las 10:31 de hoy**, conservado íntegro en
> `G-V1.0-READINESS.borrador-10h31.md`. Coincide con él en el veredicto y —por caminos
> distintos— en el global (≈69%); difiere en seis celdas que aquí se re-midieron y en dos
> cifras que aquel repetía de una issue desactualizada. Las diferencias están al final.
>
> **Dos advertencias sobre el corte, para que nadie lea de más:**
> 1. El árbol de trabajo NO está limpio: lleva 23 ficheros modificados y 4 nuevos de una
>    sesión de UI anterior de hoy (listados/filtros/altas de `apps/web`), sin commitear.
>    Todo lo que se midió con el árbol —pruebas unitarias web, `next build`— incluye ese
>    trabajo. Todo lo que se midió con `git`/`gh` es HEAD limpio.
> 2. Docker Desktop no está levantado en esta máquina, así que **nada que necesite
>    PostgreSQL se pudo medir**: ni la puerta autoritativa, ni la suite de la API, ni
>    Playwright. Esas celdas dicen NO MEDIDO y no «probablemente verde».

---

## Veredicto

# NO-GO

No es una opinión sobre la madurez del producto: es que **tres de las cuatro condiciones
de GO están comprobadamente incumplidas hoy**, y la cuarta no se puede comprobar.

| Condición de GO | Estado | Evidencia |
|---|---|---|
| C ≥ 85% | ✗ **38%** | tabla dimensional |
| Suite autoritativa verde | ✗ **no ejecuta desde el 12-09** | último verde `3c98b106` 2026-09-12T07:08Z; 121 corridas posteriores sin arrancar |
| Secretos rotados acreditados | ✗ **NO ACREDITADO** | #95 OPEN; L-125 los comparó byte a byte en la historia |
| Despliegue reproducible | ✗ **roto** | HEAD de `main` con estado Vercel `failure`; #139 OPEN |

---

## Tres cifras

| Cifra | % | Cómo se obtuvo |
|---|---|---|
| **A · Construcción técnica** | **85%** | 30 ficheros `*.controller.ts` (29 en `apps/api/src`, de los cuales uno es arnés de pruebas y **uno está huérfano**, ver D-4) · 204 operaciones HTTP en 157 rutas distintas · 49 migraciones en `db/migrations` + `SELLOS.txt` · 32 `page.tsx` en `apps/web` · 15 componentes en `packages/ui/src/components` (Tandas 1 y 2 completas) · `node scripts/check-boundaries.mjs` → 20 módulos, 12 aristas, **exit 0** |
| **B · Demostrado por pruebas** | **55%** | **CI: cero desde 2026-09-12T07:08Z.** Local hoy, verde: web unitarias **409/409**, boundaries, `check:contrast` (todos los pares AA), `swagger-cli validate` OK, `next build` **exit 0**. Local hoy, **NO MEDIBLE**: suite API (71 fallos, **todos** `ECONNREFUSED 127.0.0.1:55432`, 594 saltados) y Playwright (37 specs, ~256 casos) |
| **C · Preparación go-live** | **38%** | CI muerta (#94) · despliegue web muerto desde el 14-09 ~14:40 (#139) · 3 secretos vivos en la historia sin rotar (#95) · CORS `origin:true`+`credentials:true` (`apps/api/src/main.ts:130-132`) · branch protection **imposible en el plan actual** (HTTP 403) · sin smoke autenticado de producción (#67) · **el propio vigía está caído** |
| **Global ponderado** | **≈69%** | fórmula abajo |
| **Calidad** | **7,0 / 10** | arquitectura y gobernanza altas; operación y seguridad bajas |

**Contra el informe humano del 15-09 (77% / A 83–85 / B 80–82 / C 55–60):** A se confirma
(85 vs 83–85). **B baja de ~81 a 55** y **C baja de ~57 a 38**, y en los dos casos por el
mismo hecho medible que el informe no incorporó: desde el 12-09 no se ejecuta nada en CI y
desde el 14-09 no se despliega nada. Lo que el informe midió a mano el 15-09 pudo ser
cierto ese día en esa máquina; no es demostración reproducible, que es lo que mide B.

---

## Tabla dimensional

| Dimensión | Peso | Avance % | Nota /10 | Evidencia (comando · corrida · path) |
|---|---|---|---|---|
| Funcionalidad / producto E2E | 30% | 82 | 8,0 | 29 controladores de dominio M01–M13 + admin + IA; 32 pantallas; `GET https://www.vinculaterritorio.cl/api/v1/health` → `{"estado":"ok"}` con base a 32 ms. Resta: camino insignia no certificable sin Playwright; defecto vivo F-3 (dos CTA a `/needs/new`) |
| Backend, arquitectura y datos | 15% | 86 | 8,6 | 49 migraciones selladas; RLS + `withTenantContext`; `check-boundaries.mjs` exit 0 (20 módulos, tope 12 aristas). Resta: OpenAPI cubre **34 rutas de ~157** (`specs/001-vs01/contracts/openapi.yaml`, medido hoy); controlador de auth huérfano |
| Frontend, UX y diseño | 15% | 76 | 7,6 | `node scripts/check-contrast.mjs` → todos los pares AA; Tandas 1+2 en `packages/ui`; dirección 40 aplicada (L-126). Resta: #127, #126, #103 abiertas; el arreglo de listados/altas de hoy **no está en HEAD** |
| Pruebas y QA | 15% | 55 | 5,5 | **85 commits / 36 merges entraron a `main` sin una sola corrida de CI** (`git rev-list --count 3c98b106..origin/main`). Suite API: 506 pasan sin base, 71 fallan por falta de base, **594 saltados de 1171**. Web: 409/409 |
| Seguridad, IAM y privacidad | 10% | 50 | 5,0 | `apps/api/src/main.ts:130-132` `origin:true`+`credentials:true` (L-125 lo reprodujo contra producción); #95 sin rotación acreditada; `apps/api/.env` **existe** y gana sobre el `.env` de la raíz (#122, contra regla permanente de `CLAUDE.md`); MFA no administrable (A6). A favor: helmet + HSTS + frameguard (`main.ts:113-127`), `AUTH_DEV_LOGIN` fail-closed por doble condición (`auth/dev-login.ts:26`), `.env` no rastreado |
| DevOps, despliegue y operación | 10% | 30 | 3,0 | HEAD de `main` con Vercel `failure` (`dpl_HDSpFx7FzmLEDVkezTNJJM2B88Ei`); último despliegue con éxito `4ce266e` **2026-09-14T15:47Z**, 11 commits atrás; los 5 workflows fallan en 3-5 s por facturación; `gh api …/branches/main/protection` → **403**; #70 (Railway sin desplegar desde git). A favor: producción responde 200/401 y la API está sana |
| Gobernanza y trazabilidad | 5% | 78 | 7,8 | LEDGER hasta L-126, gates con veredicto, triaje de las 40 issues (L-125) que **ya había encontrado CORS, secretos y CI**: la gobernanza va por delante del código, no por detrás. Resta: `SESSION_STATE.json` dice `main = e6d61a1` y HEAD es `8077e45`; 21 de 40 issues fuera del Project (L-125) |
| **GLOBAL** | **100%** | **≈69%** | **7,0** | `0,30×82 + 0,15×86 + 0,15×76 + 0,15×55 + 0,10×50 + 0,10×30 + 0,05×78 = 24,6 + 12,9 + 11,4 + 8,25 + 5,0 + 3,0 + 3,9 = **69,05**` |

---

## Hallazgos P0

| # | Dimensión | Hecho verificado hoy | Impacto go-live | ¿Decisión humana? |
|---|---|---|---|---|
| **P0-1** | DevOps / QA | **GitHub Actions no arranca ningún job desde 2026-09-12T07:21Z.** Anotación literal: «The job was not started because recent account payments have failed or your spending limit needs to be increased». Comprobado en corridas `34680517458` (12-09), `34699280627` (12-09) y `34896410013` (14-09) | No hay puerta. 85 commits y 36 merges entraron sin verificar. B no puede subir mientras esto siga | **Sí** — facturación (#94) |
| **P0-2** | DevOps | **Producción no despliega desde el 14-09 ~14:40.** HEAD de `main` con estado Vercel `failure`; todos los despliegues, producción *y* vista previa, en Error (#139). `next build` local termina **exit 0**, así que el fallo está en el mapeo ruta→lambda del builder, no en Next | No hay release web. `www` sirve código de `4ce266e` | Ingeniería (#139) |
| **P0-3** | Seguridad | **Tres secretos vivos en la historia de git, sin constancia de rotación**: `GEMINI_API_KEY`, `SUPABASE_JWT_SECRET`, `AUTH0_CLIENT_SECRET` —éste firma el intercambio OIDC de producción—. `HEAD` está limpio; la historia no. No aparece ninguna constancia de rotación en `gobernanza/` | Credenciales quemadas en un repositorio con colaboradores | **Sí** — #95, #17, #16 |
| **P0-4** | Seguridad | **CORS refleja cualquier origen con credenciales**: `apps/api/src/main.ts:130-132`. Hoy no es explotable sólo porque la cookie es `SameSite=Lax`: la protección la da la cookie, no el CORS | Un cambio de `SameSite` lo convierte en robo de sesión entre sitios | Ingeniería |
| **P0-5** | DevOps | **`main` no tiene protección de rama y no puede tenerla**: `gh api …/protection` → 403 «Upgrade to GitHub Pro or make this repository public». Con la CI caída, esto significa que **cualquier push entra sin puerta ni revisión obligatoria** | No hay control de integración | **Sí** — P-11 / #9 |
| **P0-6** | Operación | **El vigía también está caído.** `vigilancia-produccion.yml` existe justo para cazar «producción sirve código viejo» y lleva todo el día fallando en 3 s por lo mismo que P0-1. Ejecutado a mano hoy: portada 200, sesión 401, **estado del HEAD = failure** | El fallo que el vigía debía detectar ocurrió, y lo detectó una persona | Se resuelve con P0-1 |
| **P0-7** | Seguridad / entorno | **`apps/api/.env` existe** (10 KB, 09-09) y gana sobre el `.env` de la raíz, contra la regla permanente de `CLAUDE.md`. No está rastreado por git, pero sí en disco y en el orden de carga | Dos fuentes de verdad para credenciales; riesgo de arrastrar valores viejos | Ingeniería (#122) |
| **P0-8** | Contrato | **OpenAPI describe 34 rutas; el código sirve ~157** (204 operaciones). Medido hoy sobre `specs/001-vs01/contracts/openapi.yaml` y los decoradores de Nest | Todo consumidor externo trabaja contra un contrato que describe el 22% | Ingeniería (#71, cuyo cuerpo dice «40 de 198» y está desactualizado) |
| **P0-9** | QA | **594 de 1171 pruebas de la API se saltan** en una corrida sin base, y otras 71 fallan en vez de saltarse. El mismo motivo produce dos comportamientos distintos según el fichero | La cifra «pruebas que pasan» no significa lo mismo en dos ficheros vecinos | Ingeniería |
| **P0-10** | Producto | **Dos puertas primarias a `/needs/new` en la misma pantalla**: `SideNav.tsx:431` (CTA del shell) y `NeedsList.tsx:233` (barra sobre la tabla). `m03-necesidades.spec.ts:42` exige exactamente una | Defecto de producto vivo + un caso E2E rojo garantizado | Ingeniería |

---

## Desalineación doc ↔ código

| # | Dice | Es | Dónde |
|---|---|---|---|
| **D-1** | `CLAUDE.md`: «`pnpm --dir apps/api test` (7/7)» | **1171 pruebas en 91 ficheros** | `CLAUDE.md` §Verificaciones · corrida local de hoy |
| **D-2** | `SESSION_STATE.json`: «`main = e6d61a1`» | HEAD es `8077e45` (L-126 encima) | `gobernanza/SESSION_STATE.json` |
| **D-3** | #71: «OpenAPI cubre 40 de 198 rutas» | **34 de ~157** (L-125 ya lo había corregido a 34/153/120 y la issue sigue con el número viejo) | issue #71 |
| **D-4** | `apps/api/src/auth/auth.controller.ts` (206 líneas) parece el controlador de autenticación | **Está huérfano**: sólo lo reexporta `auth/index.ts`, que no consume nadie. El vivo es `modules/auth/auth.controller.ts` (473 líneas), registrado en `auth.module.ts:14` | `apps/api/src/auth/` |
| **D-5** | `CLAUDE.md`: «`AUTH_DEV_LOGIN` va en `false` en los tres sitios (`docker-compose.yml`, `ci.yml`, `verificacion-autoritativa.yml`)» | Sólo aparece en `docker-compose.yml:75`. **`ci.yml` no existe**: hay cinco workflows y ninguno se llama así | `.github/workflows/` |

---

## Fallos de suite vivos

Playwright no se ejecutó (sin Docker). Lo que sigue se reconfirmó **leyendo código**, que
para tres de los cuatro casos basta porque la causa es estática.

| Fallo citado el 15-09 | Clase | Estado hoy | Evidencia |
|---|---|---|---|
| Carla no es `platformAdmin` | **Fixture / semilla** | **VIVO** | `SEMILLA.carla` es `gestor_institucional` (`e2e/sesion.ts:34-38`); nada inserta su identidad en `platform_admin` —la semilla sólo toca `platform_admin_pendiente` por correo (`db/seed-demo-operadores.sql:112`)—. El propio spec explica el arreglo en su mensaje de fallo (`cuenta-y-seguridad.spec.ts:166-171`) |
| No aparece la sección MFA | **El mismo fallo, no otro** | **VIVO, derivado** | La sección existe en el producto (`admin/seguridad/page.tsx:257`, `id="seg-mfa"`), pero toda la pantalla está tras `if (!session?.platformAdmin)` (línea 222). Sin el arreglo anterior, este caso no puede pasar. **No es «MFA ausente»: es la misma semilla contada dos veces** |
| Dos «Registrar necesidad» | **Defecto de producto** | **VIVO** | `SideNav.tsx:431` + `NeedsList.tsx:233`, ambos `href="/needs/new"`, ambos visibles para el representante empresarial. `m03-necesidades.spec.ts:42` exige `toHaveCount(1)` y tiene razón: `CLAUDE.md` pide una sola acción primaria |
| H1 de la portada desalineado | **NO RECONFIRMADO** | — | No encontré ninguna aserción sobre el `h1` de `/` en `portada.spec.ts` ni en el resto de la suite (`grep "level: 1"` da diez aciertos, ninguno en la portada). El `h1` vivo es «Las necesidades del territorio, convertidas en desafíos» (`app/page.tsx:100`). O el fallo estaba en otra aserción, o ya no existe |
| Verificación autoritativa | **Infra** | **VIVO** | P0-1 |

**Riesgo añadido, y lo señalo contra mi propio trabajo:** los cuatro specs que la sesión de
UI de hoy modificó (`m06`, `m07`, `m08`, `m11`) **nunca se han ejecutado**, ni en CI ni en
local. Están alineados con los rótulos nuevos por lectura, no por corrida.

---

## Backlog de cierre (alcance congelado)

| # | Paso | Por qué en este orden | Quién |
|---|---|---|---|
| 1 | **Desbloquear facturación de Actions** (#94) | Sin puerta, todo lo demás se declara sin comprobar. Es el único paso que no tiene sustituto | **Dueño** |
| 2 | **Arreglar el despliegue** (#139): retirar o reubicar `/admin/ai-usage` hasta que el builder mapee | Segundo porque hasta que no exista release, «terminado» no llega a nadie | Ingeniería |
| 3 | **Correr la puerta autoritativa entera** con base limpia y publicar el resumen | Es el primer número honesto de B desde el 12-09 | Ingeniería |
| 4 | **Endurecer**: CORS a lista blanca; retirar `apps/api/.env` (#122); comprobar `AUTH_DEV_LOGIN=false` y `NODE_ENV=production` en Railway | Barato, medible, y dos de los tres son de una línea | Ingeniería |
| 5 | **Rotar los tres secretos** y dejar constancia fechada en el LEDGER (#95, #17, #16) | Requiere consolas que el agente no debe tocar | **Dueño** |
| 6 | **Decidir P-11** (plan de GitHub) y activar protección de `main` | Sin esto, el paso 1 se puede volver a perder sin que nadie lo note | **Dueño** |
| 7 | **Alinear semilla E2E** (Carla en `platform_admin`) y **quitar el CTA duplicado** de `/needs` | Convierte dos rojos en dos verdes con causa entendida | Ingeniería |
| 8 | **Sincronizar OpenAPI** con el corte V1 (#71), y corregir el cuerpo de la issue | Contrato antes de abrir a terceros | Ingeniería |
| 9 | **Normalizar UI**: commitear el trabajo de listados/filtros/altas de hoy y cerrar #127/#126/#103 | Ya está hecho y sin commitear; dejarlo fuera del árbol es perderlo | Ingeniería |
| 10 | **Certificar E2E por rol** y **smoke autenticado de producción** (#67) | Es la prueba de que los roles hacen lo que la matriz dice | Ingeniería |
| 11 | **Acta GO / NO-GO definitiva** | Con 1–10 cerrados, C se puede volver a medir | Concilio |

---

## Objeción CONTRA este veredicto

La objeción más fuerte es que **el 69% castiga dos veces el mismo hecho**: la factura de
GitHub tumba a la vez «Pruebas y QA» y «DevOps», que suman el 25% del peso, y ninguna de
las dos mide el producto. Un producto cuyo CI está impagado no es un producto peor que
ayer: es el mismo producto con la luz apagada. Si mañana se paga la factura y la puerta
vuelve verde sin tocar una línea, B y C suben solas y el global se acerca al 77% del
informe humano —lo que sugiere que la cifra del 15-09 no estaba inflada, sino medida antes
de que se fuera la luz—.

Y hay una segunda objeción, contra la propia forma de auditar: **la suite se declaró roja
sin ejecutarla**. Todo lo que aquí se dice de Playwright y de la API sale de leer código y
de anotaciones de CI, no de una corrida. Si alguien levanta Docker y la suite sale 190/192,
esta acta habrá sido injusta con B.

Aun así el veredicto no cambia, y por un motivo que ninguna de las dos objeciones toca:
**no existe hoy un camino comprobable desde un commit hasta producción.** La puerta no
corre, la rama no está protegida, el despliegue falla, y los secretos que firman la sesión
de producción siguen en la historia del repositorio. Se puede tener un producto del 85% y
un go-live del 38% a la vez; es exactamente lo que hay.

---

## Qué NO se midió

| No medido | Por qué | Qué haría falta |
|---|---|---|
| Puerta autoritativa (migraciones desde cero, 9 suites SQL, cross-tenant) | Docker Desktop apagado; `psql` no está en PATH | Levantar Docker y `bash scripts/verificacion-autoritativa.sh` |
| Suite de la API (1171 pruebas) | Lo mismo: 71 fallos, todos `ECONNREFUSED :55432` | Lo mismo |
| Playwright (37 specs, ~256 casos) | Lo mismo | Lo mismo |
| Aislamiento RLS en runtime | Necesita base | Lo mismo |
| Registro de construcción de Vercel del despliegue fallido | Token MCP sin permiso sobre el ámbito `vt-5419` (HTTP 403) | `npx vercel inspect dpl_HDSpFx7… --logs` con sesión del dueño |
| Que Railway sirva el SHA de `main` | Sin acceso a Railway desde aquí; sólo consta que la API responde sana | `railway status` del dueño |
| Rotación real en las consolas de Google / Auth0 / Supabase | Fuera del repositorio, y además prohibido en esta pasada | Constancia fechada del dueño |
| Smoke autenticado de producción (#67) | Requiere credencial real | Set Burp del dueño |
| Cobertura del Project (21/40 issues fuera) | Se cita L-125 sin re-medir | `gh project item-list` |

---

## Diferencias con el borrador de las 10:31

Coincide el veredicto (NO-GO) y coincide el global (≈69%) por caminos distintos. Cambian:

1. **B: 70 → 55.** El borrador lo dejó en «NO MEDIDO, techo 70». Aquí se midió lo medible
   (409/409 web, boundaries, contraste, OpenAPI, build) y se midió **cuánto lleva la puerta
   sin correr**: 85 commits y 36 merges. Eso es un hecho, no un techo.
2. **C: 48 → 38.** El borrador no incorporó que el despliegue lleva 11 commits parado ni
   que el vigía que debía avisarlo también está caído.
3. **DevOps: 40 → 30** y **QA: 70 → 55**, por lo anterior. **Gobernanza: 72 → 78**: L-125 y
   L-126 ya habían encontrado CORS, secretos y CI antes que ninguna auditoría; eso es
   trazabilidad funcionando, y penalizarla sería premiar el silencio.
4. **A: 84 → 85** con inventario re-contado (30 ficheros de controlador, no 31).
5. **OpenAPI:** el borrador repitió «40 de ~198» de la issue #71; la medida de hoy es
   **34 de ~157**, y la discrepancia se anota como desalineación D-3.
6. **Carla y MFA dejan de ser dos hallazgos** y pasan a ser uno con dos síntomas: la
   pantalla de MFA existe en el código y sólo está tras la puerta de `platformAdmin`.
7. **H1 de la portada:** el borrador lo dio por fixture desalineado; aquí no se encontró la
   aserción y se marca NO RECONFIRMADO en vez de heredarla.

---

## Anexo — comandos ejecutados

```
git rev-parse HEAD                                   → 8077e457c63c1bf56b3188f020c8d657966765e9
git log -5 --oneline / git remote -v                 → main, origin requerimientos.git
git rev-list --count 3c98b106..origin/main           → 85   (36 merges)
gh run list --workflow=verificacion-autoritativa.yml → 0 éxitos en las 200 últimas; último verde 2026-09-12T07:08Z
gh run view 34896410013                              → «The job was not started because recent account payments have failed…»
gh api …/branches/main/protection                    → HTTP 403 «Upgrade to GitHub Pro»
gh api …/commits/8077e45/status                      → Vercel: failure, dpl_HDSpFx7FzmLEDVkezTNJJM2B88Ei
gh issue list --state open                           → 41 abiertas
curl https://www.vinculaterritorio.cl/               → 200
curl …/api/v1/session                                → 401   (esperado)
curl …/api/v1/health                                 → {"estado":"ok"} base 32 ms
pnpm --dir apps/web test                             → 409/409 en 40 ficheros
pnpm --dir apps/web build                            → exit 0
pnpm --dir apps/api test                             → 506 pasan · 71 fallan (todas ECONNREFUSED :55432) · 594 saltadas
node scripts/check-boundaries.mjs                    → exit 0, 20 módulos, 12 aristas
node scripts/check-contrast.mjs …/tokens.css         → todos los pares AA
npx swagger-cli validate …/openapi.yaml              → is valid
docker info                                          → no disponible
```

Ningún valor de secreto se leyó, se imprimió ni se copió en este documento.

---

## Addendum L-127 — implementación eng (misma jornada, post-acta)

Tras el NO-GO de solo lectura se ejecutó el backlog de eng del plan (sin declarar GO):

| Fase | Cambio | Evidencia |
|---|---|---|
| F1 | `e2e/m03`: CTA en `main` solamente; `cuenta-y-seguridad`: claim si falta platformAdmin | diff e2e |
| F2 | Eliminada `admin/ai-usage/page.tsx`; panel en `/admin#consumo-ia`; redirect next.config | #139 pendiente deploy Ready |
| F3 | CORS allowlist en `apps/api/src/main.ts` (APP_BASE_URL + CORS_ALLOWED_ORIGINS + localhost no-prod) | ya no `origin: true` |
| F4 | [G-V1.0-COLA-HUMANA.md](G-V1.0-COLA-HUMANA.md) | dueño |
| F5 | [G-V1.0-OPENAPI-F5.md](G-V1.0-OPENAPI-F5.md) | swagger valid; #71 abierta |
| F6 | `ChallengeMatching.module.css` flex-wrap; detalle 100% ancho | convenios |
| F7–F8 | [G-V1.0-CERT-ROLES.md](G-V1.0-CERT-ROLES.md) | Playwright no corrido aquí |

**Veredicto permanece NO-GO** hasta deploy Vercel verde, #94 y rotación #95.
