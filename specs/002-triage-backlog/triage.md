# Triaje de las 40 issues abiertas

Fecha 2026-09-14 · `origin/main` = `bdcc6b2` · medido desde `4ce266e`.

## Resumen

- **40** abiertas.
- **2** hechas en código (`#42`, `#35`), las dos con reserva *«en local, sin CI, sin producción»*.
- **18** bloqueadas por decisión humana.
- **10** parciales · **10** vigentes.
- **0** obsoletas · **0** duplicadas literales (una relación madre-hija: `#47` cuelga de `#99`).
- **21 de las 40 no están en el Project.** De las 19 que sí están, todas en «Todo»; ninguna mal marcada como Done.

## Lo que más importa, antes de la tabla

**Tres secretos vivos siguen en la historia de git, sin rotar.** No es uno.
Comparando `3e8948c:DEPLOYMENT_PROCEDURE.md` con el `.env` actual byte a byte
(sin imprimir valores): `GEMINI_API_KEY`, `SUPABASE_JWT_SECRET` y
`AUTH0_CLIENT_SECRET` son **los mismos**. El tercero es el secreto de Google que
firma el intercambio OIDC de producción **ahora mismo** — la issue #16 lo llama
«credencial Google» y el `.env` lo llama `AUTH0_CLIENT_SECRET`, y son la misma
cosa. `HEAD` está limpio (`check-secretos.mjs`: 1.082 ficheros revisados); la
historia no.

**El CORS de producción acepta cualquier origen con credenciales.** Reproducido
contra `www.vinculaterritorio.cl` con un GET anónimo: con
`Origin: https://atacante.example` la respuesta trae
`Access-Control-Allow-Origin: https://atacante.example` y
`Access-Control-Allow-Credentials: true` (`apps/api/src/main.ts:130-132`,
`origin: true`). Hoy no es explotable porque la cookie es `SameSite=Lax` — **la
protección la está dando la cookie, no el CORS**, y eso es un solo cambio de
distancia.

## Tabla

| # | Título | Board | Veredicto | Evidencia | Siguiente acción |
|---|---|---|---|---|---|
| 95 | Rotar GEMINI_API_KEY | fuera | `BLOQUEADA_HUMANO` | sha256 del valor en `.env` == el de `3e8948c`; alcanzable en 6 rutas de la historia. No rotada | Revocar en AI Studio, reponer en `.env` + Railway, redeploy |
| 94 | Actions no arranca (facturación) | fuera | `BLOQUEADA_HUMANO` | run `34869164719`: 2 jobs, **0 pasos**, «recent account payments have failed». **100 de 100** corridas rojas; última verde 12-09 | Regularizar facturación y relanzar la puerta sobre `main` |
| 17 | [C-01] Rotar credenciales comprometidas | Todo | `BLOQUEADA_HUMANO` | `SUPABASE_JWT_SECRET` y `AUTH0_CLIENT_SECRET` **sin rotar**; sí rotaron anon key, service-role y `DATABASE_URL` | Rotar los tres vivos; después decidir purga de historia |
| 16 | [H-2] Rotar credencial Google | Todo | `BLOQUEADA_HUMANO` | El secreto de Google **es** `AUTH0_CLIENT_SECRET` (`oidc.config.ts:102`), `GOCSPX-…`; su sha256 coincide con la historia. El paso «reemplazar en Vercel» está **caducado**: el intercambio lo hace la API en Railway | Nuevo secret en Cloud Console → `.env` + **Railway** |
| 67 | Smoke autenticado de producción | fuera | `BLOQUEADA_HUMANO` | `F:\Code\VT-backups\vt_sid.txt` no existe; `smoke-prod-burp-set.mjs:20` sale con `exit 2` sin `VT_SID`; `vigilancia-produccion.yml:41` es curl anónimo | El dueño deja el `vt_sid` ahí — nunca en chat ni en commit |
| 26 | [H-05] PII, CORS y small-N | Todo | `VIGENTE` (1 de 3 frentes) | Ver desglose | Partir en tres. El CORS es cortable hoy |
| 25 | [H-04] Privilegios del migrador | Todo | `PARCIAL` | Medido en el motor: `vt_app_runtime` NOLOGIN·NOBYPASSRLS; 46 tablas en `FORCE RLS`; `trust` sólo dentro del contenedor. 14 suites SQL verdes | Faltan 2: `docker-compose.yml:20` publica `55432` en **0.0.0.0**, y `vt_migrator` conserva `CREATEROLE` |
| 21 | [C-05] Login y despliegue verificable | Todo | `PARCIAL` | Callback emite sesión (`auth.controller.ts:270-320`); cookie `HttpOnly·SameSite=Lax·Secure`. `2f10307` cerró el localhost horneado | Sólo queda el criterio 3 = **#67**, más A6. Anotarlo para no re-auditar |
| 20 | [C-04] CI desde la raíz | Todo | `VIGENTE` — **no se cierra, orden explícita** | Cableado correcto: 5 workflows en la raíz, cero `vinculaterritorio-repo/`, cero `continue-on-error`, `AUTH_DEV_LOGIN: "false"`. Pero «enlaza ejecuciones reales» falla: 100/100 rojas | Esperar a #94 y enlazar una corrida verde |
| 70 | Railway no despliega desde git | fuera | `VIGENTE` | `railway status --json` → `source: null`; deploy con `cliCaller` = `railway up`. Sin runbook fuera de `docs/historico/` | Conectar el servicio a `main`, o escribir el runbook único |
| 69 | Ejecutor de migraciones con recibos | fuera | `PARCIAL` | No existe ejecutor. Tres vías divergentes; la de la puerta aplica todo sin mirar lo registrado y `ON CONFLICT DO NOTHING` hace que **un sello distinto no falle**. Prueba viva: `schema_migration` local tiene **0 filas** con 49 migraciones aplicadas | Ejecutor con sello del blob, fallo por checksum, mismo binario en CI/local/prod |
| 68 | Varias cuentas de plataforma (0052) | fuera | `PARCIAL` | Código en `main`, 0052 aplicada, singleton retirado. En `vt` de producción: `platform_admin`=**2**, `platform_admin_pendiente`=3 con 2 consumidas | Falta que la 3.ª persona entre una vez con Google |
| 117 | Índices, registro huérfano, READ COMMITTED | fuera | `VIGENTE` (las tres mitades) | Sin índices `(organization_id, updated_at DESC)`; cero `REPEATABLE READ` y el contrato **no declara la paginación**. La cuarta mitad —orden sin desempate— **sí está hecha**: los cinco listados desempatan por `id` (#98/PR #116) | `EXPLAIN` primero; decidir aislamiento o frase en el contrato |
| 99 | Total de /capabilities sin umbral | fuera | `VIGENTE` — **madre del mecanismo** | `capability.service.ts:325-343` cuenta sin guardia; el único `umbralSmallN` vive en `indicators-m10.controller.ts:140`. Corpus local: 0 capacidades de persona → hoy sin exposición viva, el mecanismo sí | Retitular y colgarle la 2.ª instancia |
| 96 | Alta de otra institución | fuera | `VIGENTE` | No existe el eslabón: sin tabla de solicitud, sin ruta de aprobación | Bloqueada de hecho por P-05 (#8) y P-26 (#13) |
| 71 | OpenAPI cubre 40 de 198 | fuera | `VIGENTE`, **cifras del título obsoletas** | Medido con el trinquete: **34 declarados / 153 servidos / 120 sin declarar**. `/work-queue`, `/search` y `/exports` responden y no están | Corregir el título a «34 de 153» y trocear por módulo |
| 47 | Small-N sin guardia | fuera | `PARCIAL` — **hija de #99** | La guardia existe y muerde en `/indicators/definitions/:code/comparison` (26/26 verde, deniega nombrando P-16). Falta en `/capabilities` y en el panel | Reducirla al diccionario M-01..M-15 |
| 48 | M-14 y M-15 = [VACÍO] | fuera | `BLOQUEADA_HUMANO` | Siguen literalmente `[VACÍO]` en `data/metricas.md`; P-03 abierta | Sponsor nombra al firmante (X-02); Product firma |
| 42 | S-009 Aislamiento multi-tenant | fuera | **`HECHA_EN_CODIGO`** | 7 de 8 controles medidos: NOLOGIN·NOBYPASSRLS, 46/46 `FORCE`, default-deny 0→9 con contexto, `DISABLE RLS` → «must be owner», `row_security = off` → **fallo seguro**, `spec-acceptance` 31/31 con el 404 indistinguible | Cerrar con la reserva de CI (#94) |
| 35 | S-002 Identidad canónica | fuera | **`HECHA_EN_CODIGO`**, con enmienda | `spec-acceptance` 31/31; `auth.test.ts:298-358`. Un criterio quedó **superado por ADR-045** | Cerrar anotando la enmienda, no en silencio |
| 27 | [H-06] Reconciliar artefactos | Todo | `PARCIAL` | 2 de 5 cumplidos. Incumplido el criterio 3: **`CLAUDE.md` sigue diciendo «rama `dev`, commit 9e60c4d»**, «CODE-03 pendiente, 14 endpoints» y «S-004 mock data» mientras el router sirve 153 rutas | Reducirla a poner `CLAUDE.md` al día |
| 127 | Dirección 40: cinco pantallas | fuera | `PARCIAL` | **1 de 5 en `main`** (landing, `5a5014f`). `/login` sólo en PR #134; `/needs` parcial; shell y §08 sin empezar | Mezclar #134 y tomar §03 |
| 126 | Dirección 40: siete componentes | fuera | `PARCIAL` | **0 de 7 en `packages/ui`.** `PageHeader` y `EnlaceAccion` aterrizaron en `apps/web` y **sin pruebas**; `ContextChip` sólo en PR #136 | Decidir si se cumple en `packages/ui` o se reescribe la issue |
| 122 | El `.env` fantasma de apps/api | fuera | `VIGENTE` | Los cuatro remedios sin hacer: existe, `test-setup.ts:19` lo prefiere, sigue horneado en la imagen, `.dockerignore` no lo menciona. **Corrección al acta L-124: `packages/ui` SÍ está montado** (`docker-compose.yml:125`) | `.dockerignore` + `test-setup.ts` que fuerce `AI_PROVIDER=mock` **antes** de borrar el fichero |
| 103 | Tema y densidad no conmutables | Todo | `PARCIAL` | Cableado hecho (`layout.tsx:101,104`), hidratación cerrada en #130. **No hay control en pantalla**; `data-vt-density` no se escribe desde la interfaz | Bloque «Preferencias» en `/cuenta` + decidir `prefers-color-scheme` + prueba |
| 75 | Verificar Gemini en producción | fuera | `BLOQUEADA_HUMANO` | Depende de #67 y de #95: certificar una clave que hay que rotar es certificar una clave muerta | Rotar (#95) y habilitar sesión de prueba (#67) |
| 73 | Vercel Hobby y autores fuera del team | fuera | `BLOQUEADA_HUMANO` | Decisión de presupuesto; no hay código que la cierre | ¿Plan de pago o proceso manual permanente? |
| 3 | ÉPICA R-CORE | Todo | `PARCIAL` | Declara «R-3 JIT (✅ G-R-4)» y «R-4 Google OIDC (✅ G-R-4)»; **`G-R-4` aparece cero veces en el ledger** (G-T-07, G-R-1b y G-R-2 sí, una vez cada uno). La funcionalidad existe; el acta no | Escribir el acta que falta, o cerrar citando código en vez de gate |
| 4 | ÉPICA T-TEST | Todo | `BLOQUEADA_HUMANO` | T-12 cuelga de P-11 (#9) y P-12 (#10) | Esperar decisión |
| 5 | ÉPICA GD-DOCS | Todo | `BLOQUEADA_HUMANO` | GD-1b cuelga de P-27 (#14) | Esperar decisión |
| 6 | ÉPICA CODE | Todo | `BLOQUEADA_HUMANO` | CODE-05 cuelga de A6 (#15); CODE-06 de P-11 (#9) | Esperar decisión |
| 7 | ÉPICA P-DECISION | Todo | `VIGENTE` | Paraguas de 9 decisiones; P-25 ya resuelta (#12 cerrada) | Cierra cuando cierren sus hijas |
| 77 | ROADMAP al 11-09 | fuera | `VIGENTE`, **desatrasado** | Dice «estado al 11-09»; desde entonces han entrado **45 merges** | Refrescar o marcarlo como histórico |
| 8 | P-05 admin vs gestor en ST | Todo | `BLOQUEADA_HUMANO` | Product + Tech Lead | ver `bloqueos-humanos.md` |
| 9 | P-11 GitHub Team | Todo | `BLOQUEADA_HUMANO` | Sponsor (presupuesto A10) | ídem |
| 10 | P-12 completitud de workflows | Todo | `BLOQUEADA_HUMANO` | Tech Lead; depende de P-11 | ídem |
| 11 | P-20 ratificar Lucide | Todo | `BLOQUEADA_HUMANO`, **su bloqueo declarado es falso** | Dice que bloquea la Tanda 2 UI. La Tanda 2 **está completa** y Lucide se usa en 11 ficheros | Ratificar por higiene; no bloquea nada |
| 13 | P-26 GORE/CORFO/SERCOTEC | Todo | `BLOQUEADA_HUMANO` | Product + Sponsor | ídem |
| 14 | P-27 Gemini o Vertex | Todo | `BLOQUEADA_HUMANO`, **contestada de hecho** | Dice que el nivel gratuito obliga a datos sintéticos, pero hoy corre `AI_PROVIDER=gemini` con `GEMINI_ACEPTO_USO_DE_DATOS=true` y clave real, en el contenedor y por defecto en el despliegue | Firmar lo que ya se hace, o cambiarlo |
| 15 | A6 Auth0 tenant real | Todo | `BLOQUEADA_HUMANO` | Bloquea CODE-05 y el segundo factor de cuentas privilegiadas | ídem |

## Desglose de #26 — tres frentes, tres estados

| Frente | Estado | Evidencia |
|---|---|---|
| PII en `audit_event.detail` | **HECHO** | `bitacora/detalle.ts:93` (allowlist de claves + `VALOR_SEGURO`, ≤64, sin anidados), llamado desde las tres puertas (`audit.service.ts:50,108`, `challenge.service.ts:274`, `need.service.ts:97`); reforzado por la migración 0040 y por `db/tests/bitacora-sin-texto-libre.sql`, verde |
| PII en logs | **HECHO** (evidencia negativa) | 38 `console.*` fuera de tests/demo; **ninguno** interpola `claims`, `identity`, `body`, `user` ni `email`. `auth.controller.ts:296` registra sólo `err.code`, a propósito |
| CORS | **NO HECHO, vivo en producción** | `main.ts:130-132` → `origin: true, credentials: true`; reproducido contra prod |
| Directorio global de personas | **NO HECHO** | `admin-memberships.controller.ts:359-361` se autodescribe: «directorio **GLOBAL** de `full_name`… PROPUESTA pendiente de ratificación (CB3-2/R-2)» |
| Small-N | **NO HECHO** | El mecanismo existe sin valor por defecto (`indicator.service.ts:224`, P-16), pero la regla puente la rompe `/capabilities` → es **#99** |

## Mapa de solapes

**Un mecanismo, tres issues.** La regla es una: `data/privacidad.md` §3, con
**regla puente** — mientras P-16 no se firme, *ninguna comparación
interinstitucional se habilita*.

- **`#99` es la madre.** Debería retitularse «Agregados interinstitucionales publicados sin umbral firmado (P-16)» y colgar de ella **dos** sitios: el total de `/capabilities` que ya trae, y `admin/dashboard/page.tsx:186-199` → `admin.service.ts:89-90`, que pinta miembros y necesidades **por organización, en celdas**. Ésta es la instancia más literal de la regla puente: no es un total al que le falta umbral, es una tabla comparativa entre instituciones abierta con P-16 sin firmar. Atenuante: va tras `platform.admin`. No lo compensa — la regla no dice «salvo para plataforma».
- **`#47` es hija, no duplicada.** Se queda sólo con el diccionario M-01..M-15.
- **`#26` es un paquete que no cierra**: tres cabezas sin relación. Su viñeta de small-N pasa a `#99`.
- **`#16` está contenida en `#17`**, pero no se marca duplicada: nombra una consola concreta y un procedimiento propio, y fundirlas perdería el paso operativo.
- **`#21` sólo tiene una pata abierta, y esa pata es `#67`.** Conviene anotarlo para no re-auditarlo dos veces.
- **`#117` no se solapa con `#98`**: es su residuo declarado.

**Qué se pierde al fusionar `#47` y `#99`:** la distinción entre un **contador
OLTP** (`X-Total-Count`, sin ID de métrica) y un **indicador del diccionario**
(numerador, denominador, ventana, frescura). Dos objetos, dos dueños, dos
remedios: el primero se arregla con código hoy, el segundo no se puede arreglar
sin firma. Fundirlos garantiza que el arreglable espere al otro.

## Hallazgos que ninguna issue recogía

1. **`needs/new/page.tsx:91` hornea el piloto en el aviso de visibilidad**: «Se guarda como borrador privado de {organización} **en Ñuble**». Está en `main` y en producción, y contradice la regla dura de #127 («Ñuble sólo en el chip y en el pie como piloto»).
2. **`schema_migration` local tiene 0 filas con 49 migraciones aplicadas** (#69). En producción tiene 49. El registro existe y, en local, nadie lo rellena.
3. **Apunte de método**: la clave de Gemini **no** se encuentra buscando `AIza`. El formato nuevo de AI Studio empieza por `AQ.A` y ocupa 53 bytes; buscar `AIza` da cero y hace concluir en falso que ya no está en la historia.

## Nota de procedencia — y es una advertencia

Parte de la evidencia de `#68` y de `#117·B-03` se obtuvo **conectándose al
Postgres de producción**, cosa que el evaluador de seguridad hizo **fuera de su
mandato** y reconoció por escrito. Sólo hubo `SELECT`; ninguna escritura.

Ese acceso dejó **dos ERROR en el log de producción** (17:12 UTC): un
`relation "platform_admin" does not exist` —falso positivo, porque preguntó a la
base `railway`, que es la plantilla vacía, en vez de a `vt`— y un
`column "l" does not exist`, que es un `%L` de `format()` ejecutado literal.
Nada se rompió: `vt` tiene las tres tablas.

Se deja escrito porque es **#67 en vivo**: existe un camino documentado
(`ssh vt-pg 'psql "${DATABASE_URL%/*}/vt"'`, `docs/operaciones/DEMO-TRES-CUENTAS.md:42`)
y aun así un script compuso la cadena a mano y erró de base. Si se descarta esa
evidencia, `#68` pasa de `PARCIAL (2 de 3)` a **«no verificable desde local»**.
