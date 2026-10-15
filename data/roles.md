# Roles de membresía VS-01 (destilado, no inventado)

**Módulo:** T-00 · **Capa:** A2 `data/` · **No es código.** El runtime HTTP sigue emitiendo `admin`/`member` hasta T-01/T-07.
**Fuentes, en orden:** prototipo C1 (`definicion/03_Ejecucion/C1_Diseno/C1_Prototipo_VS-01/prototipo.html` L547–557) → arnés Ñuble (`vinculaterritorio-repo/apps/api/src/demo/mem-db.ts` L48–62) → comentario DDL (`0001_identity_core.sql:51`) → Paquete/C1 Brief perfiles → DMR §14–16 (cadena IAM, ST ≠ OR).
**Regla:** cada id cita origen. Lo que ANX-08/M13 nombra y VS-01 no usa queda en §6 (citado, no implementado). Cero roles nuevos.

> **05-10-2026 (#334).** El dueño enunció una regla de permisos por actor (empresa, universidad, gobierno regional). Está en **§8**, con la matriz actor × recurso × acción. Lo que §1 y §2 decían y esa regla contradice queda **marcado en su sitio**, no borrado. La regla deja ocho preguntas abiertas (#325, **P-32**): ninguna está contestada y este documento no las contesta.

> **07-10-2026 (#333, decisión interina I-4 e I-3).** Rol y tipo de organización **van atados**: `empresa` → `representante_empresarial`; `universidad` → `gestor_institucional`; `operador` y `estado` → `gestor_regional`. El catálogo sigue en tres roles. Lo impone la base para lo nuevo (migración `0085_rol_y_tipo_de_organizacion_van_atados.sql`: dar una membresía, cambiarle el rol, reactivarla; insertar una necesidad sólo en una empresa) y `need.create` mira además el tipo de la organización del contexto. Las filas anteriores que no encajan **no se corrigen solas**: se listan con `docs/operaciones/consulta-membresias-fuera-de-regla.sql`. El **tipo** de una organización tampoco se cambia mientras tenga membresías sin revocar o necesidades (misma migración; `PATCH /admin/organizations/{id}` responde 409): si no, la regla se rodeaba cambiando el tipo. Consecuencia que queda **para el dueño**: en una `empresa` el único rol es `representante_empresarial`, que no administra membresías, ni la ficha, ni la estructura, ni exporta; hoy eso se le pide a quien administra la plataforma. Lo que §1, §3 y §8 decían de «nada ata el rol al tipo» queda marcado en su sitio.

> **15-10-2026 (#355; interina I-29 del concilio de ese día, `gobernanza/gates/CONCILIO_2026-10-15_ACTA_355_314.md` §1; a ratificar).** El **gobierno regional** es una organización `estado` con una **relación de observación** vigente (`regional_observation`, migración `0112_el_gobierno_regional_observa_su_region.sql`), que otorga y revoca **sólo la administración de la plataforma** (`POST /admin/organizations/{id}/regional-observation` y `…/actions/revoke`). No es un rol nuevo ni un valor nuevo de `kind`. Con la relación vigente lee, en sólo lectura, las necesidades `converted` de las empresas que declaran la región **fijada en la relación**, con **ficha mínima** (título, estado, región: `NeedObservada`), sin hijas ni exportación. CORFO, SERCOTEC (otras `estado` sin relación) y la Secretaría Técnica no leen por esta vía. En código: `esOrganismoDelEstado` (tipo y rol) y `esGobiernoRegional` (además la relación) en `apps/api/src/common/actor.ts`. Esto cambia la celda 26 de §8 y el «para el gobierno regional sigue sin hacerlo» de la marca del 13-10 de más abajo; qué organización real es el gobierno regional, y su alta, siguen siendo del dueño.

> **13-10-2026 (#327; decisiones I-5 e I-6, ratificadas por el dueño ese día: `gobernanza/DECISIONES_DUENO_2026-10-13.md`, D-13.1).** Una **universidad** —con `gestor_institucional`— **lista y abre**, en sólo lectura, la necesidad `converted` de una **empresa de su misma región**: migración `0092_la_necesidad_convertida_se_lee_en_su_region.sql`; `GET /needs` y `GET /needs/{id}` dicen de quién es cada necesidad (`organizationName`) y si es de la organización del contexto (`ownedByActiveOrganization`). La región es `organization.region` y tienen que declararla **las dos** organizaciones, **en el listado y en la ficha**: la región sin declarar es acceso cerrado por defecto (D-13.4), y la migración `0093_la_ficha_exige_region_declarada.sql` llevó esa regla a la ficha de la `0083`, que antes abría cuando faltaba. Lo que la ratificación no cubre queda **cerrado por defecto y sin decidir**, y está en **§8.6**: la región sin declarar, quién es «gobierno regional» en la base, si la Secretaría Técnica entra, qué tablas hijas se abren, qué campos viajan y qué estados posteriores a `converted` cuentan. El predicado de actor —rol y tipo atados— vive en un solo sitio: `apps/api/src/common/actor.ts`; el del gobierno regional (`esGobiernoRegional`) está escrito con el aviso de que **no se usa para abrir nada** mientras no se decida quién es, y hoy no lo llama ningún código del API.

Tres capas que no se mezclan:

| Capa | Qué es | Dónde vive |
|---|---|---|
| **A. Membresía** | `membership.role` (snake_case) | DDL `0001:51`; UNIQUE `(vt_identity_id, organization_id, role)` |
| **B. Tipo de org** | `organization.kind` | `'universidad' \| 'empresa' \| 'estado' \| 'operador'` (`0001:41-42`) |
| **C. Función territorial** | Secretaría Técnica | DMR §16: función operacional, **no** es un `membership.role` |

---

## 1. Catálogo canónico VS-01 (`membership.role`)

| id | Etiqueta UI | `organization.kind` esperable | Qué hace en VS-01 | Fuente |
|---|---|---|---|---|
| `gestor_institucional` | Gestor institucional | `universidad` (también aparece en org `empresa` del fixture revocado C1) | **Estructura** la necesidad desde su institución (WF-06/07). No es el origen del ingreso territorial | C1 Brief L36; `prototipo.html:548,556`; `mem-db.ts:58,62`; DDL `0001:51` |
| `gestor_regional` | Gestor regional | `operador` (org que ejerce ST) | Contexto y home inicial; **no** bandeja de admisibilidad (siguiente incremento); **no** ingresa la necesidad | C1 Brief L37; `prototipo.html:549`; `mem-db.ts:59` |
| `representante_empresarial` | Representante empresarial | `empresa` | **Registra/ingresa** la necesidad por su empresa | C1 Brief L35; `prototipo.html:553`; `mem-db.ts:61`. El Paquete dice «Usuario empresarial» — C-11 |

**No es un rol** (persona de prueba, no valor de `membership.role`):

| Nombre en C1 | Qué es | Fuente |
|---|---|---|
| Usuario con múltiples membresías | Caso WF-02: María Fuentes = `gestor_institucional` UnACh **y** `gestor_regional` ST Ñuble | Paquete §III.3; C1 Brief L38; `mem-db.ts:54,58-60` |
| Membresía revocada | `status='revoked'`, no un rol. Activarla → 403 `VT_CONTEXT_INVALID` | C1 `prototipo.html:550` (`inactiva:true`); `mem-db.ts:60`; vista `active_membership` |

**Secretaría Técnica** no entra en esta tabla: es la **función** que ejerce la org `kind=operador`. El string de rol de quien opera en esa org es `gestor_regional`. Flag UI `admin:true` del prototipo (C1 L549) **no es columna DDL**. Ver C-12. Visibilidad «Compartible con ST» = **P-05** (abierta).

> **Marcas del 05-10-2026 sobre esta sección (regla del dueño, §8):**
> - `gestor_institucional`, «**Estructura** la necesidad desde su institución»: **en cuestión, no reemplazado.** La regla dice de la universidad «Las ve; no las crea» y no dice si además estructura la necesidad de una empresa: #325, pregunta 5. Además, la fuente dice más que este destilado: `definicion/03_Ejecucion/C1_Diseno/C1_Brief_WF01-WF10.md:36` es «registra/estructura desde una universidad u otra institución», y aquí se leyó sólo «estructura». Ver C-20.
> - `gestor_regional`, «Contexto y home inicial; no bandeja de admisibilidad»: **reemplazado por la regla del 05-10-2026 si «gobierno regional» incluye a la organización `operador`** (#325, pregunta 3, sin contestar): la regla le da ver necesidades, capacidades y procesos, y el acceso a la analítica. Ver C-21. Aparte de la regla, la frase ya no describe el código: la bandeja de admisibilidad existe desde la migración `0081` (§2).
> - La columna «`organization.kind` esperable» es una expectativa, no un control: nada ata el rol al tipo de organización (#333; #325, pregunta 4).
>
> **Marca del 07-10-2026 (#333).** Lo anterior **ya no describe la base ni el código**: desde la `0085` la columna es un control para toda membresía nueva (I-4), y para una organización `estado` el rol es `gestor_regional` (I-3). «También aparece en org `empresa` del fixture revocado C1» sigue siendo cierto de ESA fila del corpus (§3), que ahora es una membresía anterior a la regla: existe, no se reactiva.

Los tres perfiles de C1 Brief L35–37 ya destilan el acto: industria **registra**; universidad **estructura**; ST **contexto**. No es destil nuevo. La necesidad de ejemplo UnACh en `mem-db.ts:64-65` es placeholder de prototipo, no origen de producto. `data/preguntas-negocio.md` perfil Empresa: la necesidad es de la empresa (Q-E1).

---

## 2. Autorización real (R-1b, C1 Brief L35–37)

PolicyGuard lee `ctx.role` para el **ingreso**: `need.create` solo `representante_empresarial`. `need.update` / `need.convert` / `challenge.create` (PATCH del borrador del desafío): industria (edita su borrador) y `gestor_institucional` (estructura). `need.view` / `challenge.view`: cualquier membresía activa del catálogo, en SU org (RLS).

P-05 intacta: no hay visibilidad ST ni bandeja de admisibilidad. Estructurar una necesidad de Agrícola desde UnACh sigue bloqueado por tenant (no se inventa sharing).

> **Marcas del 05-10-2026 sobre esta sección (regla del dueño, §8).** Los dos párrafos de arriba se conservan como estaban; esto es lo que cambia:
> - «`need.view` […] en SU org (RLS)»: **reemplazado como regla de producto por la del 05-10-2026.** La universidad y el gobierno regional «las ven», y como no las crean, las que ven son de otra organización. Qué necesidades, desde qué estado y hasta dónde: #325, preguntas 1 y 2. El código todavía no lo hace: #327, #328, #329.
> - «`need.update` / `need.convert` […] `gestor_institucional` (estructura)»: **en cuestión** (#325, pregunta 5). Sigue describiendo el código (`policy.guard.ts:250`).
> - «P-05 intacta: no hay visibilidad ST ni bandeja de admisibilidad»: **ya no describe el código, y no por la regla del 05-10.** Desde la migración `0081_admisibilidad_la_revisa_la_secretaria_tecnica.sql` (decisión interina del 02-10-2026, `policy.guard.ts:263-268`) la organización `operador` lee el desafío enviado a revisión y su necesidad de origen, y existe la bandeja (`bandeja.controller.ts:65`). La fila P-05 de `gobernanza/PREGUNTAS_ABIERTAS.md` sigue sin respuesta anotada; aquí no se contesta.
> - «Estructurar una necesidad de Agrícola desde UnACh sigue bloqueado por tenant»: la **escritura** sigue bloqueada. La **lectura** ya no del todo: desde la `0083_la_universidad_lee_la_necesidad_convertida.sql` (decisión del dueño del 02-10-2026) una universidad lee, por id, la necesidad `converted` de una empresa. Si la regla del 05-10 amplía eso a otros estados es la pregunta 1 de #325.
>
> **Marca del 13-10-2026 (#327).** «El código todavía no lo hace: #327…» **ya no vale para la universidad**: lista y abre la necesidad `converted` de una empresa de su misma región (§8.6). Para el **gobierno regional** sigue sin hacerlo, a la espera de una decisión que no es de código (§8.6, D-2). Y la escritura sigue bloqueada para todos, estructurar con IA incluido (I-8): medido por HTTP y en la base (`necesidad-ajena-invariantes-http.test.ts`, A3; `db/tests/cross-tenant.sql`, 327-A4 y 327-A5).

---

## 3. Corpus territorial (únicos fixtures permitidos)

Origen: C1 `CONTEXTOS` + `NOMBRES` (`prototipo.html:547-559`) y `mem-db.ts:48-56`. Producto Ñuble/Biobío. **Cero dato sintético colombiano.**

| org (legal_name) | kind | ecosistema (display) | Personas / roles |
|---|---|---|---|
| Universidad Adventista de Chile | universidad | Ñuble | María Fuentes · `gestor_institucional` |
| Secretaría Técnica Ñuble | operador | Ñuble | María Fuentes · `gestor_regional` |
| Consultora Andes SpA | empresa | — | María Fuentes · `gestor_institucional` **revoked** (fixture VT-IAM-RF-010; no es «Universidad de los Andes») |
| Agrícola Las Vegas Ltda. | empresa | Ñuble | Rodrigo Pérez · `representante_empresarial` |
| Universidad del Biobío | universidad | Biobío | Carla Muñoz · `gestor_institucional` |

> **Marca del 07-10-2026 (#333).** Dos filas del seed no cumplen la regla de la `0085` y se siembran a propósito como **anteriores a ella** (`db/seed-dev.sql`, bloque «Filas anteriores a la regla»): la membresía revocada de María en Consultora Andes de esta tabla (`gestor_institucional` en una `empresa`) y una que esta tabla nunca listó, María como `representante_empresarial` **activa** en la UnACh (`…016`). También la necesidad `…051`, que es de la UnACh. Son el mismo legado que tiene producción; un fixture nuevo cumple la regla.

**Prohibidos** en mocks, seeds y tests (GAPS §1 S-004; `context.controller.ts` actual): Zipaquirá, Cundinamarca, Universidad de los Andes, Ministerio de Salud, `org-andes`, `org-health`, roles `admin` / `member`.

---

## 4. Contrato de no-regresión (T-01 en adelante)

T-00 **no cambia runtime**. Quien implemente T-01 / T-02:

1. **No introduce** `role: "admin"` ni `role: "member"` ni `role: "gestor"` (truncado).
2. Sesión nueva: `role` = uno de los tres ids de §1 **o** ausente/vacío explícito hasta que exista membresía (S-002/T-10). Nunca un default genérico de tutorial SaaS.
3. GET `/contexts` y el chip S-003 muestran la **etiqueta UI** de §1, no el snake_case crudo si hay mapa; el valor persistido es el id.
4. CHECK SQL y retiro de mocks `admin/member` = **T-07** (migración 0004). No se hace en T-00 ni en T-01.

---

## 5. Lo que no es rol de producto

| Nombre | Capa | Fuente |
|---|---|---|
| `vt_migrator`, `vt_app_runtime` | Roles PostgreSQL de conexión | ADR-043; `0003_roles_rls.sql` |
| Auth0 Admin / tenant DV | Autenticación externa | B4; A6. Auth0 autentica; VT autoriza |
| backend / bi / frontend / ui-ux | Concilio de agentes | `AGENTS.md` |
| Sponsor, Tech Lead, IAM Architect | Gobierno de programa | DMR §81–82 |
| `admin` / `member` (HTTP mock) | **Deuda** — no canónico | `context.controller.ts`; GAPS T-07 |

---

## 6. Fuera de slice VS-01 (citado, no implementar)

| Familia | Nombres | Fuente | Cuándo |
|---|---|---|---|
| Financiamiento M13 | beneficiario, asesor, operador, financiador | ANX-01/ANX-08 | Fuera de VS-01 |
| Agentes IA | AI-01..AI-11 (AI-01 sí en S-006 como *agente*, no como `membership.role`) | ANX-09 | AI-01 = S-006/T-08; el resto no |
| Ámbitos IAM | Global · Ecosystem · Organization · Organizational Unit · Project · Object | DMR §15; VT-IAM-RF-006 | P-07 (`unit`) bloquea |
| Actores M01 genéricos | «admins DV», «admins institucionales», «académicos», «especialistas» | ANX-08 | No son enum de `membership.role` |
| Instrumentos públicos Ñuble | GORE, CORFO, SERCOTEC (y pares) | inquietud dueño 2026-09-01; C-13; P-26 | Son **organizaciones** (kind a destilar), no `membership.role`. No seed ni ids `gore`/`corfo`/`sercotec` hasta P-26 |

---

## 7. Contradicciones (no se edita `definicion/`)

- **C-11** — Paquete/C1 Brief: «Usuario empresarial» vs prototipo/`mem-db`: `representante_empresarial`. Destilado usa el segundo (dos fuentes de ejecución coinciden).
- **C-12** — DMR §16 ST = función, OR = org; prototipo etiqueta la org «Secretaría Técnica Ñuble» con rol `gestor_regional` y `admin:true`. Destilado separa las tres.
- **C-13** — Trazabilidad de fondos / gasto ineficiente (dueño) vs Need/Challenge (VS-01) vs financiador M13 (fuera de slice). No se inventan roles de instrumento.
- **C-14** — *Corregida L-065.* No era destil nuevo. El ingreso por industria ya está en C1 Brief L35 / este archivo T-00. Runtime grosero (cualquier membresía crea) = §2, no producto.

- **C-20** — C1 Brief L36 («Gestor institucional — registra/estructura desde una universidad u otra institución») vs regla del dueño del 05-10-2026 («Universidad: las ve; no las crea»). Pendiente (#325, pregunta 5).
- **C-21** — C1 Brief L37 («Secretaría Técnica — contexto y home inicial») vs regla del 05-10-2026 («Gobierno regional»: ve necesidades, capacidades y procesos; accede a la analítica). `definicion/` no tiene un perfil «gobierno regional». Pendiente (#325, pregunta 3; P-05; P-26).

P-05 y P-26 no se contestan aquí. **P-32** (las ocho preguntas de #325) tampoco.

---

## 8. Regla del dueño del 05-10-2026 y matriz actor × recurso × acción (#334)

### 8.1 La regla, literal

Enunciada por el dueño en sesión el **05-10-2026**; recogida en la issue #325. Se copia tal cual:

| Actor | Necesidades | Capacidades | Procesos (matches) | Analítica |
|---|---|---|---|---|
| Empresa | Es la única que las crea | — | — | — |
| Universidad | Las ve; no las crea | Es la única que las crea | — | — |
| Gobierno regional | Las ve | Las ve | Los ve | Es quien accede a los resultados, la presentación y la visualización de los datos |

### 8.2 Las ocho preguntas que deja abiertas (#325) — ninguna contestada

| # | Pregunta |
|---|---|
| 1 | Qué necesidades se ven y desde qué estado (¿todas, o sólo las que la empresa publique?). |
| 2 | Hasta dónde: las de su ecosistema o las de toda la plataforma. |
| 3 | Quién es «gobierno regional»: `organization.kind` `estado`, `operador` o ambos. Toca P-26 y P-05. |
| 4 | Con qué se decide el permiso: `membership.role`, `organization.kind` o los dos atados. |
| 5 | La universidad y la necesidad ajena: sólo la lee o también la estructura. |
| 6 | Capacidades ya creadas por quien no es universidad: se conservan, se congelan o se retiran. Y si la empresa puede ver capacidades. |
| 7 | Matches: qué ve el gobierno (todos los candidatos, o sólo shortlist o invitación) y si la universidad ve los matches donde su capacidad es candidata. |
| 8 | Analítica: si empresa y universidad pierden también los indicadores de su propia organización, o lo exclusivo del gobierno es la vista agregada del territorio. |

### 8.3 Cómo se lee la matriz

- **Regla 05-10.** Entre comillas, lo que el dueño dijo. «(se sigue de …)» marca una consecuencia directa de un «única» dicho de otro actor; no es interpretación de alcance. **«No lo dice»** es que la regla calla sobre esa acción: ahí no se supone nada. Qué significa el «—» de la regla (sin acceso, o sin decir) tampoco está dicho.
- **Código hoy.** Medido el 05-10-2026 sobre `main` `a1ca75d`. `G` = `apps/api/src/guards/policy.guard.ts`; las migraciones se citan por su número (`0003` = `db/migrations/0003_roles_rls.sql`, y así). **El código decide por `membership.role`, no por actor**: `organization.kind` no llega al guard (#333). Por eso cada celda nombra el rol que hoy se *espera* en ese actor (§1): empresa → `representante_empresarial`; universidad → `gestor_institucional`; gobierno regional → `gestor_regional`, que vive en la organización `operador`. Una organización `estado` no tiene rol propio. Esa correspondencia es la pregunta 3 y la 4, no un hecho.
- **«Sin conjunto de roles»** quiere decir que la política está en el catálogo y el guard sólo exige contexto activo con un rol del catálogo (`G:386-389`, `G:563`): la pasa cualquiera de los tres roles.
- **Estado.** `cumple` = el código hace lo que la regla dice, **por rol** (por tipo de organización no lo garantiza nada: #333). `brecha #NNN` = la regla lo dice y el código no lo hace. `TBD · #325-n` = lo decide la pregunta n. `TBD · sin pregunta` = la regla calla **y ninguna de las ocho preguntas lo cubre**; la pregunta concreta va en la celda.

Políticas y reglas RLS que cita la matriz:

| Recurso | Política del guard | RLS |
|---|---|---|
| Necesidades | `need.create` `G:67`, sólo `representante_empresarial` (`G:248`, 403 en `G:517-529`). `need.view` `G:68`, sin conjunto de roles. `need.update` y `need.convert` `G:69-70`, `representante_empresarial` y `gestor_institucional` (`G:250`, 403 en `G:531-547`) | Propia: `0003_roles_rls.sql:52`. Lectura ajena, sólo por id y con alcance declarado por el API: `0081_admisibilidad_la_revisa_la_secretaria_tecnica.sql:321` (quien revisa la admisibilidad lee la necesidad de origen de un desafío enviado; la `0082` lo acota al envío vigente) y `0083_la_universidad_lee_la_necesidad_convertida.sql:141` (una universidad lee la necesidad `converted` de una empresa). **Desde el 13-10-2026 (#327)**, en el listado y con el alcance `region` que declara sólo `GET /needs`: `0092_la_necesidad_convertida_se_lee_en_su_region.sql` (política `need_convertida_la_lee_la_universidad_de_su_region`: una universidad lee la `converted` de una empresa de su misma región, declarada por las dos). `need.visibility` (`0002_need_challenge_audit.sql:37`) no aparece en ninguna política |
| Capacidades | `capability.view` `G:121`, `capability.create` `G:122`, `capability.update` `G:123`: las tres sin conjunto de roles | Propia, leer y escribir: `0013_capacidades.sql:151`. Ajena, sólo lectura y sólo con `visibility = 'ecosistema'`: `0013_capacidades.sql:158`, que no mira `organization.ecosystem_id` (#326) |
| Procesos (matches) | `match.view`: sin conjunto de roles. `match.manage` (buscar compatibles, proponer, lista corta, descartar, invitar, caducar): desde #353, `gestor_regional` en una organización `operador` (`apps/api/src/common/quien-gestiona-el-matching.ts`). `match.respond` (responder una invitación): sin conjunto de roles; responde la invitada (I-19) | Desde la 0100 (#353) la dueña del desafío LEE su lista corta (`en_shortlist`) y sus invitaciones, y sólo escribe si es `operador`; la Secretaría Técnica gestiona lo publicado de su región (0095); la invitada lee y responde la suya (0089) |
| Analítica | `indicator.view` `G:117`, `indicator.record` `G:118`: sin conjunto de roles. Además `GET /indicators/snapshot` va bajo `need.view` (`apps/api/src/controllers/indicators.controller.ts:15`) | Mediciones propias: `0015_indicadores.sql:195`. Las de alcance `plataforma` las lee cualquiera con contexto: `0015_indicadores.sql:204` |

### 8.4 La matriz (36 celdas: 3 actores × 4 recursos × 3 acciones)

| # | Actor | Recurso | Acción | Regla 05-10 | Código hoy | Estado |
|---|---|---|---|---|---|---|
| 1 | Empresa | Necesidades | crear | «Es la única que las crea» | `representante_empresarial` crea (`G:248`; ruta `needs.controller.ts:316`) | cumple |
| 2 | Empresa | Necesidades | ver | No lo dice | Ve las de su organización (`G:68`; `0003:52`). No ve las de otra empresa | TBD · sin pregunta: ¿la empresa ve sólo las suyas o también las de otras empresas? |
| 3 | Empresa | Necesidades | editar | No lo dice | Edita y convierte las de su organización (`G:250`) | TBD · sin pregunta: ¿la empresa sigue editando y convirtiendo las suyas? |
| 4 | Empresa | Capacidades | crear | No las crea (se sigue de «Universidad: es la única que las crea») | Las crea: `capability.create` sin conjunto de roles (`G:122`; ruta `capabilities.controller.ts:34`) | brecha #330 |
| 5 | Empresa | Capacidades | ver | «—» | Ve las suyas y las ajenas con visibilidad `ecosistema` (`G:121`; `0013:151`, `:158`) | TBD · #325-6 |
| 6 | Empresa | Capacidades | editar | «—» | Edita las de su organización (`G:123`; `capabilities.controller.ts:123`, `:139`) | TBD · #325-6 (qué pasa con las ya creadas); construcción en #330 |
| 7 | Empresa | Procesos (matches) | crear | «—» | Desde #353: 403 en `match.manage` (guard) y la base (0100) no le deja escribir candidatos ni invitaciones | **Decidido 13-10-2026 (L-214, P-33): lo gestiona la Secretaría Técnica, no la empresa.** Construido: #351 (0095), #352 (pantalla) y #353 (0100) |
| 8 | Empresa | Procesos (matches) | ver | «—» | Desde la 0100 (#353): sólo los candidatos `en_shortlist` y las invitaciones de su desafío, con su estado; ni propuestos ni descartados, ni por id | **Decidido 13-10-2026 (L-214): la empresa ve la lista corta y las invitaciones de su desafío, sin descartados.** Construido: #353 |
| 9 | Empresa | Procesos (matches) | editar | «—» | Desde #353: 403 (guard) y sin escritura en la base (0100). Responde como INVITADA la invitación a una capacidad suya (I-19) | **Decidido 13-10-2026 (L-214, P-33): ver celda 7** |
| 10 | Empresa | Analítica | crear | «—» | `indicator.record` sin conjunto de roles (`G:118`; `indicators-m10.controller.ts:88`) | TBD · sin pregunta: ¿quién registra mediciones? |
| 11 | Empresa | Analítica | ver | «—» | Ve los indicadores de su organización y los de plataforma (`G:117`; `0015:195`, `:204`) | TBD · #325-8 |
| 12 | Empresa | Analítica | editar | «—» | No hay política de edición aparte de `indicator.record` | TBD · sin pregunta: la misma de la celda 10 |
| 13 | Universidad | Necesidades | crear | «no las crea» | `gestor_institucional` recibe 403 (`G:248`, `G:517-529`) | cumple |
| 14 | Universidad | Necesidades | ver | «Las ve» | Ve las de su organización; de una empresa, sólo la `converted` y sólo por id (`0083:141`). Los listados y la búsqueda no traen ninguna ajena | brecha #327 (con #328 y #329); alcance TBD · #325-1 y #325-2 |
| 15 | Universidad | Necesidades | editar | No lo dice | `gestor_institucional` edita y convierte las de su propia organización (`G:250`); sobre la ajena no escribe (`0003:52`) | TBD · #325-5 |
| 16 | Universidad | Capacidades | crear | «Es la única que las crea» | Las crea, pero no es la única: los otros dos roles también (`G:122`) | brecha #330 (falta la exclusividad) |
| 17 | Universidad | Capacidades | ver | No lo dice | Ve las suyas y las ajenas con visibilidad `ecosistema` (`G:121`; `0013:151`, `:158`) | TBD · sin pregunta: ¿la universidad ve las capacidades de otras universidades? |
| 18 | Universidad | Capacidades | editar | No lo dice | Edita las de su organización (`G:123`) | TBD · sin pregunta: ¿quien es la única que crea es también la única que edita? Construcción en #330 |
| 19 | Universidad | Procesos (matches) | crear | «—» | Desde #353: 403 en `match.manage`; dueña de un desafío, sólo lee su lista corta (0100) | **Decidido 13-10-2026 (L-214, P-33): ver celda 7** |
| 20 | Universidad | Procesos (matches) | ver | «—» | Ve los que busca su organización; no ve aquéllos donde su capacidad es candidata de otra (`0014:174-179`) | TBD · #325-7 |
| 21 | Universidad | Procesos (matches) | editar | «—» | Desde #353: 403 en `match.manage`; responde como invitada las invitaciones que recibe (`match.respond`) | **Decidido 13-10-2026 (L-214, P-33): ver celda 7** |
| 22 | Universidad | Analítica | crear | «—» | `indicator.record` sin conjunto de roles (`G:118`) | TBD · sin pregunta: la misma de la celda 10 |
| 23 | Universidad | Analítica | ver | «—» | Ve los indicadores de su organización y los de plataforma (`G:117`; `0015:195`, `:204`) | TBD · #325-8 |
| 24 | Universidad | Analítica | editar | «—» | No hay política de edición aparte de `indicator.record` | TBD · sin pregunta: la misma de la celda 10 |
| 25 | Gobierno regional | Necesidades | crear | No las crea (se sigue de «Empresa: es la única que las crea») | `gestor_regional` recibe 403 (`G:248`, `G:517-529`) | cumple |
| 26 | Gobierno regional | Necesidades | ver | «Las ve» | Ve las de su organización. La organización `operador` lee además, por id, la necesidad de origen de un desafío que le enviaron a revisión (`0081:321`, `0082`). Ninguna otra | brecha #327 (con #328 y #329); alcance TBD · #325-1, #325-2 y #325-3 |
| 27 | Gobierno regional | Necesidades | editar | No lo dice | `gestor_regional` recibe 403 en `need.update` y `need.convert` (`G:250`, `G:531-547`) | TBD · sin pregunta: ¿el gobierno regional sólo lee? |
| 28 | Gobierno regional | Capacidades | crear | No las crea (se sigue de «Universidad: es la única que las crea») | `gestor_regional` las crea (`G:122`) | brecha #330 |
| 29 | Gobierno regional | Capacidades | ver | «Las ve» | Ve las suyas y las ajenas con visibilidad `ecosistema`; las privadas de otra organización, no (`0013:158`). «Ecosistema» hoy es toda la plataforma (#326) | TBD · #325-2 y #325-3: sin el alcance no se puede decir si esto cumple |
| 30 | Gobierno regional | Capacidades | editar | No lo dice | Edita las de su organización (`G:123`) | TBD · sin pregunta: la misma de la celda 18; construcción en #330 |
| 31 | Gobierno regional | Procesos (matches) | crear | No lo dice | Desde #353: `match.manage` exige `gestor_regional` EN una organización `operador`; en una `estado` (GORE), 403 | **Decidido 13-10-2026 (L-214, P-33): ver celda 7; lo gestiona la Secretaría Técnica (`operador`) y GORE (`estado`, I-2) sólo lee** |
| 32 | Gobierno regional | Procesos (matches) | ver | «Los ve» | Sólo los de su propia organización: del proceso entre una empresa y una universidad no ve nada (`G:119`; `0014:179`, `:183`) | brecha #331; alcance TBD · #325-7 y #325-3 |
| 33 | Gobierno regional | Procesos (matches) | editar | No lo dice | Desde #353: como la celda 31 | **Decidido 13-10-2026 (L-214, P-33): ver celda 7; lo gestiona la Secretaría Técnica (`operador`) y GORE (`estado`, I-2) sólo lee** |
| 34 | Gobierno regional | Analítica | crear | No lo dice | `indicator.record` sin conjunto de roles (`G:118`) | TBD · sin pregunta: la misma de la celda 10 |
| 35 | Gobierno regional | Analítica | ver | «Es quien accede a los resultados, la presentación y la visualización de los datos» | Accede como cualquier otra membresía, y sólo a lo de su organización y a lo de plataforma (`G:117`; `0015:195`, `:204`): ni vista del territorio ni acceso reservado | brecha #332; alcance TBD · #325-8 y #325-3 |
| 36 | Gobierno regional | Analítica | editar | No lo dice | No hay política de edición aparte de `indicator.record` | TBD · sin pregunta: la misma de la celda 10 |

**Cuenta (denominador 36):** cumple 3 (celdas 1, 13 y 25) · brecha 7 (4, 14, 16, 26, 28, 32 y 35) · TBD 26, de las que 8 las decide una pregunta de #325 (5, 6, 8, 11, 15, 20, 23 y 29) y 18 no las cubre ninguna (2, 3, 7, 9, 10, 12, 17, 18, 19, 21, 22, 24, 27, 30, 31, 33, 34 y 36). Las 18 se reducen a seis preguntas distintas: las de las celdas 2, 3, 7, 10, 17–18 y 27.

### 8.5 Lo que la matriz no dice

- **Los tres «cumple» valen por rol.** Una universidad con un `representante_empresarial` crearía necesidades: nada ata rol y tipo de organización (#333; #325, pregunta 4).
  - **Marca del 07-10-2026 (#333).** Ya no: `need.create` exige rol **y** `organization.kind = 'empresa'` (guard) y la base rechaza el INSERT de una necesidad en una organización que no es empresa (`0085`). Las celdas 1, 13 y 25 valen ahora por rol y por tipo. Las demás celdas no cambian con #333.
- **Transversales que no son una celda:** el ecosistema sin entidad (#326) condiciona todo «las ve» con alcance territorial; la acción de publicar una necesidad no existe (#328); la pantalla trata toda necesidad como propia (#329).
- **No está en la matriz porque la regla no lo nombra:** desafíos (`challenge.*`), exportaciones (`need.export`, `challenge.export`, `organization.export`), proyectos, convenios, fondos, membresías y el modo soporte de plataforma (C-16). Siguen como estaban.
- **NO MEDIDO:** qué dice `definicion/` sobre quién crea capacidades, quién ve los matches y quién accede a la analítica. Sólo se buscó en sus ficheros de texto (`.md`, `.csv`); los `.docx` y `.xlsx` no se abrieron. Tampoco el inventario completo de superficies analíticas (lo pide #332).

### 8.6 Marca del 13-10-2026 (#327): necesidades ajenas — qué cambia en la matriz y qué sigue sin decidir

La matriz de §8.4 se conserva como se midió el 05-10. Esto es lo que #327 cambia en ella:

| Celda | Antes | Desde #327 |
|---|---|---|
| 14 · Universidad · Necesidades · ver | brecha #327: de una empresa, sólo la `converted` y sólo por id | **cumple, dentro de lo ratificado:** la lista y la abre, en sólo lectura, cuando está `converted`, es de una **empresa** y las **dos** organizaciones declaran la **misma** `organization.region`. Decide el API con rol y tipo atados (`gestor_institucional` en una `universidad`: `apps/api/src/common/actor.ts`) y la base con el tipo, la región y el estado (migración `0092`) |
| 15 · Universidad · Necesidades · editar | TBD · #325-5 | Sobre la ajena **no escribe**: ni edita, ni convierte, ni adjunta, ni la estructura con IA (I-8). Cada ruta responde 404 |
| 26 · Gobierno regional · Necesidades · ver | brecha #327 | **Sigue siendo brecha, por decisión que falta (D-2).** Cerrado en las dos barreras: el API no declara el alcance de región para una organización `estado`, y la política de la base está escrita en la `0092` y **sin instalar**. Abrirlo es tocar los dos sitios a conciencia |
| 27 · Gobierno regional · Necesidades · editar | TBD · sin pregunta | No escribe (I-12): `gestor_regional` recibe 403 en toda ruta de escritura |
| 2 · Empresa · Necesidades · ver | TBD · sin pregunta | No ve las de otra empresa, ni convertidas ni de su región (I-5: «la empresa ajena no») |

**Lo que la ratificación de I-5 e I-6 no cubre: cerrado por defecto, y a decidir por el dueño.**

| # | Decisión que falta | Qué hace hoy el código (lo más protector) |
|---|---|---|
| D-1 | Si una de las dos organizaciones, o las dos, **no declaran región**, ¿la necesidad ajena se ve? | **No se ve, ni en el listado (`0092`) ni por ficha (`0093`).** El dueño lo dejó sin decidir y cerrado por defecto (D-13.4, 13-10-2026). Hasta la `0093` la ficha de la `0083` abría en ese caso; desde ella la ficha y el listado dicen lo mismo, con un solo criterio (`vt_misma_region_declarada`; medido en `db/tests/la-ficha-exige-region-declarada.sql`). **La `0081` no cambió:** quien revisa la admisibilidad sigue leyendo con la región sin declarar; para quien revisa no hay decisión |
| D-2 | ¿Quién es **«gobierno regional»** en la base? I-2 dice «organización `estado` con relación de observación»; esa relación no existe en el modelo | **Nadie lee**: la política del gobierno regional no se instala. Con sólo `kind = 'estado'` leerían también CORFO y SERCOTEC (I-2: no observan) y, en la copia de producción del 01-10-2026, la **Secretaría Técnica**, que es la única organización `estado` que hay ahí (no hay ninguna `operador`). Producción misma: NO MEDIDA |
| D-3 | ¿La **Secretaría Técnica** (`operador`) entra? | **No.** Sigue leyendo sólo la necesidad de origen de un desafío con envío vigente (`0081`, `0082`) |
| D-4 | ¿Qué **tablas hijas** se abren con la necesidad ajena? | **Ninguna** con el alcance de región: ni documentos, ni desafío, ni historial, ni origen de los campos, ni sugerencias ni consumo de IA. Los documentos los sigue leyendo la universidad **por id** (`0083`) |
| D-5 | ¿Qué **campos** viajan en la lectura ajena? En concreto, el texto original | El listado no lo lleva para nadie. #327 no añade ninguna lectura por ficha; las de la `0081` y la `0083` lo siguen entregando, como antes |
| D-6 | ¿Qué **estados posteriores** a `converted` cuentan? | Sólo `converted`: una necesidad archivada después de convertirse deja de leerse |
| D-7 | ¿Se comparten las convertidas cuya **dueña no es una empresa** (anteriores a la `0085`)? | **No** |

Dos hallazgos que no son de #327 y quedan a la vista: la región que comparan la `0081`, la `0083` (desde la `0093`, con `vt_misma_region_declarada`) y la `0092` es `organization.region`, texto heredado que en la base local no declara ninguna de las 5 organizaciones del corpus (el domicilio vive en `organization.comuna_cut` desde la `0057`); y la lectura por ficha de la `0083` mira sólo el tipo de la organización, no el rol, así que en una universidad la abre también una membresía cuyo rol no es el de su tipo.
