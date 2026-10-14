# #343 — evidencia de BASE y API: criterio → fichero o prueba → resultado → SHA (13-10-2026)

**Escrita y SIN PUBLICAR.** No se comentó en GitHub ni se cerró nada; la issue
sigue abierta. Cubre la base, el API y el contrato. **La web no es de este
documento:** sus filas dicen «web: pendiente». Cada dato lleva su origen: **M**,
medido ejecutando; **L**, leído en el código o en el catálogo.

> **Leer antes (añadido la tarde del 13-10-2026).** Lo que sigue es la entrega
> `1857c583`, tal como se midió. Después pasaron dos cosas: #343 se integró en
> `origin/main` (mezcla `66ddff12`) con la 0089 de sello `c5b92465`, que por eso
> **ya no se edita**; y el CONTRA revisó esa entrega. Sus hallazgos —Q-2 a Q-5—
> y lo que se hizo con cada uno están al final, en «Vuelta del CONTRA sobre
> `1857c583`». Cuatro datos de más abajo quedaron viejos y allí se corrigen: la
> rama y su mezcla, la suite `m04` (eran 112 veredictos; fueron 119 y, tras el
> segundo CONTRA, son 123), la suite `rf004` (era de bloques, es de veredictos:
> 16) y lo que se sabe del bloqueo de la 0089, que ya está medido. Lo del
> segundo CONTRA está en la última sección.

Cómo queda, en cinco líneas:

- **La invitación guarda quién respondió** (concilio del 13-10, P8): de qué lado
  y qué persona, dentro de la 0089, comprobado por la base contra quien escribe.
  Por el API sale sólo el lado, a las dos partes.
- **La 0089 se volvió a sellar:** `cac63f31…` → `c5b92465…`. No está aplicada en
  ningún sitio que no sea desechable. **Su ensayo del runbook sobre copia de
  producción sigue sin hacerse.**
- **La rama está mezclada con `origin/main`** (`8ed94014`: #327 con la 0092
  retenida y la 0093, #356, el acta). Sin conflictos.
- **Los criterios 1 a 4 están acreditados en base y API;** el 4 en pantalla y el
  5 entero son de la web.
- **Nada de lo no decidido se decidió:** si quien invita puede anotar
  respuestas, reinvitar tras un rechazo o retirar una aceptada sigue abierto.
  Sólo queda atribuido.

| | |
|---|---|
| Issue | #343 — «[P1] La universidad invitada a un desafío publicado no lo ve: 404 en la ficha, lista vacía y nada en Mi trabajo» (P1, peso L) |
| Rama | `worktree-agent-a1b78bf702931b18a`, empujada como `origin/claude/343`. Sin mezclar en `main` |
| Medido sobre | `c00b125e` — la rama con `origin/main` (`8ed94014`) ya mezclado: **80 migraciones** (0089, 0091, 0092 y 0093). El commit que añade este fichero no toca código |
| Base | Propia y desechable (`vt_a343*`): `db/migrations/*.sql` en orden como `vt_migrator`, más `db/seed-dev.sql` y `db/seeds/indicadores-propuestos.sql`; `cross-tenant.sql` sobre un clon sin sembrar más `db/tests/seed-test-tenants.sql`. Contenedor local `vt_postgres` (`127.0.0.1:55432`). De la `vt` local sólo se hicieron lecturas y copias (`CREATE DATABASE … TEMPLATE vt`); `vt_dev`, sólo una lectura |
| Entorno | `node scripts/preflight-entorno.mjs --gate` en LISTO antes de cada corrida citada. Ninguna suite completa |

## Los cinco criterios de la issue

| # | Criterio | Fichero o prueba (base y API) | Resultado | SHA |
|---|---|---|---|---|
| 1 | La invitada ve la invitación en «Mi trabajo» y lee, sólo lectura, el desafío y lo necesario para responder (I-10): el proceso al que fue invitada, no aquél en que su capacidad sólo fue candidata | `0089` (políticas `challenge_lo_lee_la_organizacion_invitada` y `collaboration_invitation_la_lee_la_invitada`); `db/tests/m04-la-invitada-lee-y-responde.sql` INV-03 a INV-08, INV-10, INV-14, INV-16; `m04-la-invitada-lee-y-responde-http.test.ts`: «ANTES de invitar: candidata y en lista corta… no lee el desafío por ninguna ruta», «la INVITADA ve la invitación en su bandeja…», «…y LEE el desafío…», «…Y NADA MÁS…», «la invitación NO entrega la necesidad de origen» (C-5), «…vence a las 22:30 de Chile dice el MISMO día…» | **M:** suite SQL 112 PASA, 0 FALLA; HTTP 34 de 34. Lo necesario para responder es el desafío y la invitación propia: ni candidatos, ni necesidad (404 con el cuerpo de una inexistente), ni documentos, ni historial. **Pantalla — web: pendiente** | `c00b125e` (0089 de sello `c5b92465`) |
| 2 | Acepta o rechaza, con rastro en la bitácora | `match.service.ts` (`responderInvitacion`); INV-09, INV-11, INV-12, INV-18, INV-20; HTTP: «la INVITADA ACEPTA…», «…RASTRO EN LA BITÁCORA…», «RECHAZAR cierra la lectura…», «quien INVITA no pisa la respuesta…» y la carrera (C-2), y los de P8 (abajo) | **M:** acepta y rechaza; el evento `CollaborationInvitationAnswered` va a la bitácora de quien responde, con el desafío como sujeto y `detail = {subjectId, disposition, capabilityId, respondedBy}`; la nota no va a la bitácora. Una respuesta ya dada no se reescribe (409). **Pantalla — web: pendiente** | `623a85df`, `c00b125e` |
| 3 | Políticas `FOR SELECT` acotadas a la invitación vigente; ninguna escritura sobre el desafío ajeno; suite SQL por los dos lados (invitada, no invitada, otra empresa) | `db/tests/m04-la-invitada-lee-y-responde.sql`: INV-05/06 (invitada), INV-07 (no invitada, otra empresa, quien revisa), INV-08 (vigencia), INV-13 (ninguna escritura), INV-19 (candidato cruzado, C-4); `cross-tenant.sql`; HTTP: «NINGUNA ESCRITURA sobre el desafío ajeno…», «la universidad NO invitada y la otra empresa: el mismo 404…» | **M:** 112 PASA, 0 FALLA; `cross-tenant.sql` 59 PASA. La postcondición de la 0089 exige que la política de la invitada sobre `challenge` sea `FOR SELECT` y sin `WITH CHECK`. Huella RLS: 73 tablas, sin cambios | `c00b125e` |
| 4 | La pantalla deja de decir «Visibilidad: Ecosistema» y dice quién puede verlo | API: `Challenge.visibleTo` y `access`; HTTP: «la empresa publica su desafío: la respuesta dice QUIÉN lo lee, no «ecosystem»», «un BORRADOR sólo lo lee su organización: visibleTo lo dice» | **M (API):** `visibleTo` dice dueña, quien revisa y cuántas organizaciones invitadas. **Pantalla — web: pendiente** | `c00b125e` |
| 5 | Recorrido en navegador de punta a punta: empresa publica e invita, universidad responde | `apps/web/e2e/m04-invitada.spec.ts` | **web: pendiente. NO MEDIDO aquí.** Acta, P7: cerrar exige el caso e2e con la dueña invitando por pantalla y viendo la respuesta | — |

## P8 — quién respondió queda en la fila

Origen: `gobernanza/gates/CONCILIO_2026-10-13_ACTA.md`, P8 (cinco de cinco), y
`gobernanza/DECISIONES_DUENO_2026-10-13.md` («La invitación guarda quién
respondió (de qué lado y qué persona), dentro de la 0089 antes de aplicarla»). Es
decisión del concilio **a ratificar** por el dueño.

**En la base** (`collaboration_invitation`), nulas mientras la invitación está
enviada o expirada y obligatorias cuando está aceptada o rechazada:

| Columna | Tipo | Valores | Quién lo guarda |
|---|---|---|---|
| `responded_side` | `text` | `invitada` \| `quien_invita` | CHECK `…_responded_side_check` (los dos valores) y `…_respuesta_atribuida` (atadas al estado) |
| `responded_by` | `uuid` → `vt_identity (id)` | la persona de la sesión | `…_responded_by_fkey` y `…_respuesta_atribuida` |

El disparador `collaboration_invitation_la_invitada_solo_responde` (ahora
`BEFORE INSERT OR UPDATE`) comprueba, para toda escritura: que el lado sea el de
quien escribe (`…_lado_de_quien_responde`), que la persona sea
`vt_current_identity()` (`…_responde_la_persona_de_la_sesion`), que una
invitación que nace respondida sólo diga `quien_invita`, y que lado y persona no
cambien una vez dada la respuesta (`…_solo_se_responde_la_pendiente`).

**En el contrato**, un campo NO personal, el mismo para las dos partes:

| Campo | Esquema | Valores |
|---|---|---|
| `respondedBy` | `CollaborationInvitation` (`actions/invite`, `actions/respond`) | `invited` \| `inviter` \| `null` |
| `respondedBy` | `ReceivedInvitation` (lo que la invitada lee en la ficha y en su lista) | `invited` \| `inviter` \| `null` |
| `invitationRespondedBy` | `MatchCandidate` (la lista de candidatos de quien invita) | `invited` \| `inviter` \| `null` |

`null` mientras no hay respuesta. La persona no sale por ninguna ruta: ni en las
tres de arriba ni en `GET /mi-organizacion/datos`, de donde
`collaboration_invitation.responded_by` queda excluida con motivo declarado. El
evento de bitácora lleva el mismo código en `detail.respondedBy`, con
vocabulario cerrado.

**Las que ya estaban respondidas** no se inventan: la migración las atribuye
leyendo la bitácora (el evento de esa invitación, a su misma hora) y, si de
alguna no puede saberse, ABORTA nombrándola. `vt` y `vt_dev` locales tienen 0
invitaciones (**M**, sólo lectura). Producción: 0 según el ensayo del 09-10
(**L**, `CLAUDE.md`; no vuelto a medir).

## Los sellos de la 0089

Seis en la historia de la rama, que son cuatro versiones de sus sentencias
(**M**, `git log -p` de `SELLOS.txt` y el diff de cada par):

| Sello | Cuándo | Qué |
|---|---|---|
| `1b413d12812dfdd90325cc7a7c85c7f3a31f9b20` | 08-10 | la primera |
| `8dc8092c26c553beee576fdfe976f7374039a5e4` | 08-10 | mismas sentencias. **La única con ensayo del runbook** (09-10) |
| `60f64d35127afbaa51dacf1dbfa9b2734b525b19` | 13-10 | C-4 |
| `cac63f31fb934ff325fdbf69b6166859b6d3699e` | 13-10 | + C-2. La de `origin/claude/343` hasta esta vuelta |
| `6b585c545d81779955c6bdc1e1a2698f06471805` | 13-10 | + P8. No salió de la rama |
| `c5b92465713222b5cf07a949d4f2abec06427f2a` | 13-10 | **vigente.** Mismas sentencias que la anterior; cambia la cabecera |

El quinto sello existió por un error de quien lo selló: la cabecera decía que
el acta del concilio no estaba en el repositorio, sin haber traído el remoto.
Estaba. Se corrigió antes de empujar (`612836d2`).

## Rojo antes, verde ahora

Órdenes: las suites SQL, `docker exec -i vt_postgres psql -U postgres -d <clon>
-f - < db/tests/<suite>.sql`, juzgadas con `node scripts/juzgar-suite-sql.mjs
<suite> <stderr>`; las del API, `npx vitest run <ficheros>` en `apps/api` con
`DATABASE_URL` y `DATABASE_MIGRATION_URL` hacia la base desechable.

| Qué | Antes | Ahora |
|---|---|---|
| `db/tests/m04-la-invitada-lee-y-responde.sql` | sobre la 0089 de sello `cac63f31`: 28 PASA y un ERROR del motor («column "responded_side" … does not exist»), juez exit 1 | 112 PASA, 0 FALLA (eran 93) |
| `db/tests/rf004-no-hay-invitacion-sin-persona.sql` | sobre la 0089 nueva, sin tocar la suite: «9 de 9 bloques», exit 0, **con dos ERROR en la salida** que el juez no veía: (j) no llevaba expectativa | 10 de 10 bloques; (i) falla por la restricción que anota y (j) pasa |
| HTTP: `m04-la-invitada-lee-y-responde-http.test.ts` + `matching-http.test.ts` | con el API anterior sobre la 0089 nueva: `Test Files 2 failed (2) · Tests 17 failed \| 34 passed (51)`; la ruta de responder da 500, «causa=23514» | `Test Files 2 passed (2) · Tests 51 passed (51)` |
| Unitarias: `match.service.test.ts` + `bitacora/detalle.test.ts` | con el servicio y el detalle anteriores: `Tests 7 failed \| 64 passed (71)` | `Tests 71 passed (71)` |
| `check-inventario-personal` | sin `responded_by` en la regla de autoría: exit 1 | exit 0 |
| Mezcla con `origin/main`: 33 ficheros del API | `Test Files 1 failed \| 32 passed (33) · Tests 1 failed \| 956 passed \| 5 skipped (962)` — la prueba C-5 afirmaba el 200 que la 0093 de #327 cerró | `Test Files 33 passed (33) · Tests 957 passed \| 5 skipped (962)` |

Las 5 saltadas son el trinquete de cobertura del contrato
(`contrato-cobertura-de-respuestas.test.ts`), que sólo se exige en corrida
completa.

Los 33 ficheros de la corrida enfocada: m04 HTTP, matching (HTTP y unitaria),
bandeja (HTTP y unitaria), convenios (HTTP y unitaria), desafíos (los cuatro
`m03-*` HTTP y de motor, `challenge.service`, `m03-necesidades-http`),
capacidades (`capacidades-http`, `capability.service`, `taxonomy.service`,
`quien-mantiene-capacidades`, `policy.guard.capability`), contrato (los cinco
más `pruebas/contrato`), portabilidad, datos personales, `bitacora/detalle`, y
lo que trajo `origin/main` (`ultima-membresia-http`,
`necesidad-ajena-invariantes-http`, `necesidad-convertida-en-su-region-http`,
`need.service`, `common/actor`, `auth/auth`).

Suites SQL sobre la base de 80 migraciones (**M**, con el juez):
`m04-la-invitada-lee-y-responde` 112 PASA · `rf004` 10 de 10 ·
`m02-quien-edito-por-ultima-vez` 22 PASA · `m03-admisibilidad-entre-organizaciones`
76 PASA · `m03-admisibilidad-solo-lo-enviado` 22 PASA ·
`actores-publicos-aislamiento` 77 PASA · `bitacora-sin-texto-libre` 6 de 6 ·
`necesidad-convertida-en-su-region` 63 PASA · `la-ficha-exige-region-declarada`
31 PASA · `cross-tenant` 59 PASA. Las otras 23 suites de `db/tests` no se
corrieron.

Estáticos (**M**): `check-migraciones-selladas` 80 selladas y sin cambios ·
`check-migraciones-rls` 0 en falta · huella RLS 73 tablas sin cambios ·
`check-inventario-personal` exit 0 · `check-inventario-organizacion` 2 columnas
excluidas con motivo · `check-boundaries` sin cruces nuevos · `swagger-cli
validate` válido · `tsc --noEmit` (API) 0 · `eslint src` (API) 0 errores, 2
avisos que ya estaban · `pnpm docs:check` VERIFIED_AS_IS, 0 fallos y 0 avisos. El
observador que compara cada 2xx con el OpenAPI validó con filas `POST
…/actions/respond`, `GET /challenges/{id}`, `GET /challenges`, `GET
/challenges/{id}/candidates`, `POST …/actions/invite` y `GET
/mi-organizacion/datos`: 0 campos sin declarar, 0 estados no declarados.

## Mutaciones de control

**Base** (cada una aplicada sobre un clon; la suite SQL entera después):

| Se quita | Casos en rojo |
|---|---|
| comprobar el lado contra quien escribe | INV-12k, INV-12l (y arrastre) |
| …sólo para la dueña | INV-18g, INV-20a (y arrastre) |
| comprobar la persona contra la sesión | INV-12m, INV-12n |
| …sólo para la dueña | INV-20c (y arrastre) |
| sellar lado y persona en una respuesta ya dada | INV-18i, INV-18j, INV-18f, INV-18h |
| mirar la invitación que nace respondida | INV-20h, INV-20i, INV-20j |
| el CHECK que ata lado y persona al estado | INV-20e, INV-20g |
| la clave de la persona a `vt_identity` | INV-20m |
| el CHECK de los dos valores del lado | INV-20k (sólo se alcanza con el disparador apagado) |

**Relleno:** con la coincidencia sólo por desafío, hora y respuesta, una
respuesta de la invitada dada en el mismo instante que una anotación de quien
invita quedó atribuida a quien invita. La migración exige que el evento nombre
al candidato o a la capacidad: con eso, 2 «invitada» y 3 «quien_invita», que es
lo plantado.

**API** (cada una, las dos suites HTTP; verde: 51 de 51):

| Mutación | Resultado |
|---|---|
| la invitada escribe el lado de quien invita | 13 failed \| 38 passed — la rechaza la base |
| el servicio no fija la persona en la sesión | 16 failed \| 35 passed — la rechaza la base |
| el API publica además la persona | 4 failed \| 47 passed |
| la ficha publica la columna sin traducir | 6 failed \| 45 passed |
| el listado de candidatos calla el lado | 5 failed \| 46 passed |
| la copia de la organización entrega la persona | 1 failed \| 50 passed |

## La mezcla

- `733368b3`: el `main` local de entonces (`91ea2eff`: #344 con la 0091, y #337).
  **Un conflicto**, el esperado: `db/migrations/SELLOS.txt`. Las líneas de la
  0089 y la 0091 quedaron en orden numérico, cada una con su sello.
- `40526b0d`: `origin/main` (`8ed94014`), que iba 43 commits por delante del
  `main` local y lo contiene entero (`git merge main` → «Already up to date»).
  **Sin conflictos:** `SELLOS.txt` y `openapi.yaml` se mezclaron solos y están
  enteros los dos lados (`SELLOS.txt` 1 de 1 y 2 de 2; `openapi.yaml` 119 de 119
  y 31 de 31, contado línea a línea contra la base común).

Lo único que la mezcla puso en rojo fue una prueba de esta rama (fila de la
tabla de arriba, `c00b125e`).

## Aplicar la 0089 sobre una base que ya tiene la 0091

Copia de la `vt` local (`CREATE DATABASE vt_a343_copia_vt TEMPLATE vt`), con la
mecánica del runbook (`PSQL_BIN="node scripts/psql-como-migrador.mjs"`,
`VT_DESTINO=copia:vt_a343_copia_vt`) y tratándola como producción:

```
ANTES:   recibos 77 (0089: 0, 0091: 1, 0092: 0, 0093: 0) · organizaciones 5 · personas 4 · membresías 10 · necesidades 18 · desafíos 7 · capacidades 1 · candidatos 0 · invitaciones 0 · eventos 276

$ node scripts/migrar.mjs --aplicar --como-produccion
80 migraciones en disco · 77 ya aplicadas en vt_a343_copia_vt (local.invalid:5432).

Faltan 2, en este orden:
  · 0089_la_invitada_lee_el_desafio_y_responde.sql
  · 0093_la_ficha_exige_region_declarada.sql

Y 1 retenida(s), que en este destino NO se aplican:
  ⏸ retenida: 0092_la_necesidad_convertida_se_lee_en_su_region.sql — espera la web de #329. La libera: se retira esta línea en el mismo commit que integra #329.
NOTICE:  0089: 0 invitación(es) ya respondida(s) atribuida(s) desde la bitácora
NOTICE:  0089: 0 invitación(es) · 0 respondida(s), todas con quién respondió (0 por la invitada, 0 por quien invita) · 0 sin responder, ninguna con atribución
  ✓ 0089_la_invitada_lee_el_desafio_y_responde.sql
  ✓ 0093_la_ficha_exige_region_declarada.sql

✓ 2 migración(es) aplicada(s) y registrada(s).
✓ Al día salvo 1 retenida(s), que NO se aplicaron:
  ⏸ retenida: 0092_la_necesidad_convertida_se_lee_en_su_region.sql — …

$ node scripts/migrar.mjs --como-produccion
80 migraciones en disco · 79 ya aplicadas en vt_a343_copia_vt (local.invalid:5432).
✓ Al día salvo 1 retenida(s), que en este destino NO se aplican: …

DESPUÉS: recibos 79 (0089: 1, 0091: 1, 0092: 0, 0093: 1) · organizaciones 5 · personas 4 · membresías 10 · necesidades 18 · desafíos 7 · capacidades 1 · candidatos 0 · invitaciones 0 · eventos 276
0089 sello del recibo: c5b92465713222b5cf07a949d4f2abec06427f2a
```

(Los avisos «… does not exist, skipping» de los `DROP … IF EXISTS` se quitaron
de la cita.) Sin `--como-produccion`, sobre otra copia: «Faltan 3», aplica 0089,
0092 y 0093, 80 recibos. Y sobre una base con respondidas plantadas que la
bitácora no puede atribuir: `✗ Falló 0089_… Se aplicaron 0 antes que ella`, exit
1, sin recibo de la 0089 ni de la 0093, nombrando las cinco invitaciones.

**Esto NO es el ensayo del runbook:** la `vt` local no tiene los propietarios de
producción, no salió de un respaldo y no se comparó la huella por tabla.

## Lo NO MEDIDO

- La suite completa del API (169 ficheros de prueba; se corrieron 33), `pnpm
  verify`, `pnpm gate` y `pnpm e2e`. El trinquete de cobertura del contrato (5
  pruebas saltadas). Las 23 suites SQL restantes y `scripts/pruebas/**`.
- El navegador, y toda la web: sus tipos, sus pruebas, su lint y su e2e, sobre
  la rama mezclada.
- **El ensayo del runbook de la 0089 con el sello vigente** sobre una copia de
  producción con los propietarios de producción.
- Cuántas invitaciones hay hoy en producción y si alguna está respondida (la
  consulta `docs/operaciones/consulta-invitaciones-vivas.sql`, bloque 4f, está
  lista para correrse allí; es de sólo lectura).
- El 401 de una sesión sin persona, por HTTP (sólo en unitaria: una sesión real
  siempre trae persona).
- La copia de la organización cuando la respuesta la dio la INVITADA (se midió
  con una anotada por quien invita; la exclusión es por columna).
- Qué le pasa a quien esté usando la aplicación mientras se aplica la 0089
  (esperas e interbloqueo): no se midió. Ver hallazgo H-2.
- Cuánto tarda el relleno con muchas invitaciones respondidas: recorre una a
  una. Donde importa hay cero.
- Si `docs/architecture/generated/` refleja las dos columnas: no se regeneró
  (`pnpm docs:inventario` lee una base viva).

## Decisiones abiertas (ninguna se tomó aquí)

| ID | Qué | Cómo está hoy (medido) |
|---|---|---|
| A-1 / C-3 | Si quien invita debe poder registrar una respuesta en nombre de la otra parte, y reinvitar tras un rechazo | Puede. Tras un rechazo reinvita y anota «aceptada»; la invitada vuelve a leer el desafío con una invitación aceptada que no aceptó. Desde P8 esa invitación dice `inviter` a las dos partes, y la que ella rechazó dice `invited` (prueba «ASÍ ESTÁ HOY (A-1…)») |
| N-1 / C-7 | Si una invitación aceptada se puede retirar, y si una respondida se puede reabrir | Por el API, no hay ruta. Por SQL la dueña la devuelve a `enviada` y la responde otra vez; desde P8 sólo como ella: no puede firmarla como la invitada (INV-18g) |
| La nota | Si la nota de la invitada se le entrega a quien invita | Ninguna ruta de matching se la entrega. **Pero viaja en `GET /mi-organizacion/datos`** de quien invita, si tiene quien pueda pedir la copia: la fila es suya y la copia trae `response_note` (**L**; no medido con una nota de la invitada). Hallazgo H-1 |
| C-6 | La organización que revisa la admisibilidad y además es invitada | La ficha se la trae como revisora (`access: admissibility_review`, sin `receivedInvitations`); la lista por invitación y la bandeja sí traen la invitación, y el API le deja responderla (200) con el id que la ficha no le dio. Tras aceptar, la ficha sigue sin decirle nada de su invitación (prueba «ASÍ ESTÁ HOY (C-6…)») |
| C-8 | El historial de la dueña no dice que la invitada respondió | Sin cambios: el evento vive en la bitácora de quien responde |

## Hallazgos de esta vuelta

| ID | Evidencia | Regla | Arreglo mínimo |
|---|---|---|---|
| H-1 | `portabilidad.service.ts`: `SELECT o.*` de `collaboration_invitation` para la organización dueña de la fila; `response_note` la escribe la invitada (**L**) | «La nota» es decisión abierta: hoy ninguna pantalla se la da a quien invita | No se tocó. O se excluye la columna de la copia (una línea en `inventario-organizacion.ts`, como se hizo con `responded_by`) o se decide entregarla |
| H-2 | `0089:…SET LOCAL lock_timeout = '5s'`; la 0091 midió que con 5 s, en un interbloqueo, a quien PostgreSQL aborta puede ser a la petición de una persona, y bajó su espera a la mitad de `deadlock_timeout` (cabecera de la 0091, H-7) | La 0089 toma `ACCESS EXCLUSIVE` sobre cuatro tablas; su comentario decía «se falla pronto en vez de encolar a toda la aplicación» | El comentario ya dice lo exacto. Adoptar la espera de la 0091 es cambiar una sentencia: otro sello y otra medición. No se hizo |
| H-3 | La copia de la organización entrega otras identidades de personas ajenas, p. ej. `challenge.reviewed_by` de quien revisó (**L**, mismo `SELECT o.*`) | Fuera de #343 | Se registra; no se toca |
| H-4 | `db/tests/rf004…sql`, bloque (j): sin expectativa legible, dejó de pasar y el juez dio «9 de 9» | Un bloque que el juez no juzga no es una aserción | Corregido (`77b628d3`). Queda 1 bloque «sin expectativa legible» en esa suite, anterior |
| H-5 | Una base construida con una 0089 de sello anterior no admite `migrar.mjs` (el recibo no casa) | Una migración aplicada no se edita | Las desechables (`vt_ci*`, `vt_e2e`, las de otros agentes) se reconstruyen. Tras integrar, `vt` y `vt_dev` necesitan `migrar.mjs` o `pnpm preflight` dirá NO LISTO en `esquema` |

## Issue nueva propuesta — N-2 (no se abrió; la abre quien integra)

**Título:** Un candidato que otra organización cuelga de un desafío ajeno le
impide a la dueña proponer esa capacidad, y su lista no lo muestra.

**Qué pasa (M, prueba «ASÍ ESTÁ HOY (N-2…)» de
`m04-la-invitada-lee-y-responde-http.test.ts`):** `match_candidate.challenge_id`
es una clave llana a `challenge (id)` (0014) y la integridad referencial no pasa
por RLS. Por SQL, una organización puede colgar un candidato suyo del desafío
publicado de otra. Desde la 0089 eso ya no abre ninguna lectura (C-4: la
invitación sobre ese candidato no entra). Lo que queda: la restricción
`match_candidate_unico` («una capacidad se propone una vez por desafío») no
mira de quién es la fila. La dueña no ve ese candidato; la búsqueda de
compatibles le OFRECE la capacidad como disponible; y al proponerla recibe 409
«Esa capacidad ya está propuesta para este desafío.», con su lista de
candidatos igual que antes: sin ella. Puede repetirlo, con el mismo resultado.

**Criterio:** un candidato sólo cuelga de un desafío de su propia organización,
impuesto por el motor (clave compuesta, como la de la 0089 para la invitación);
recuento con identificadores de los candidatos cruzados que ya existan antes de
imponerla; la consulta `consulta-invitaciones-vivas.sql` ya los cuenta (bloque
4e).

**Clase:** Construcción. Migración sobre una tabla con historia.

## Para la web (no se tocó)

- Campos nuevos: `respondedBy` en la invitación recibida y en la respuesta de
  responder; `invitationRespondedBy` en cada candidato. Valores `invited`,
  `inviter` o `null`. `apps/web/src/services/matching.ts` no los conoce todavía.
- Con eso el texto de una invitación respondida puede decir la verdad en vez de
  callar (C-3): «la respondió la organización invitada» o «la registró la
  organización que invita». Para la invitada importa sobre todo `inviter`: su
  invitación figura aceptada sin que nadie de su organización la haya aceptado.
- El evento `CollaborationInvitationAnswered` trae `detail.respondedBy`.
- Si quien invita debe conservar «Registrar que aceptó» sigue sin decidir: la
  pantalla no debería ni quitarlo ni darlo por bueno.
- Entre la migración y el API nuevo, responder da 500. En local: recrear el
  contenedor del API tras migrar.

---

## Vuelta del CONTRA sobre `1857c583`: Q-2 a Q-5 (13-10-2026, tarde)

**Escrita y SIN PUBLICAR.** Rama `cc/343-relleno`, nacida en `1857c583` y con
`origin/main` (`f674d0f3`) mezclado (`7279ec8c`). No se tocó `apps/web`, ni
producción, ni GitHub.

**Qué cambió de plan.** Mientras se preparaban los arreglos, #343 se integró en
`origin/main` con la 0089 de sello `c5b92465`. Una migración integrada no se
edita, así que nada de esta vuelta toca la 0089:
`git diff origin/main -- db/migrations/0089_*` está vacío, y de `SELLOS.txt`
sólo cambia una línea, la que se añade para la 0094.

**Y qué pasó mientras se medía.** `origin/main` avanzó otra vez, a `c207e5aa`
(LEDGER L-213): **la 0089 y la 0093 ya están aplicadas en producción**, con su
ensayo sobre copia con los propietarios de producción, 0 invitaciones en el
momento de migrar y el API desplegado detrás (`f2ecad0`). Eso no lo hizo ni lo
midió esta rama: se lee en L-213. La rama lo mezcla en `7bcaef82` (sin
conflictos: esos cuatro commits no tocan ningún fichero de aquí) y el commit
siguiente ajusta el runbook y la consulta, que estaban escritos para una 0089
todavía por aplicar. Consecuencias:

- **Q-3 y Q-2 llegan a producción después del hecho.** No hubo daño: con 0
  invitaciones el relleno no atribuyó nada, y L-213 midió 0 transacciones
  ociosas antes de migrar. Lo escrito queda para cualquier base que aún no
  tenga la 0089 (una restauración, una copia de ensayo) y, en una que ya la
  tiene, el bloque (4g) sirve para mirar hacia atrás.
- **A producción le falta sólo la 0094.**

| Hallazgo del CONTRA | Dónde se resolvió |
|---|---|
| Q-5 · quien invita fecha la respuesta cuando quiere | migración nueva, **0094** |
| Q-3 · el relleno de la 0089 atribuye donde no se sabe | precondición: bloque (4g) de la consulta de operaciones y runbook |
| Q-4 · falsos verdes de `rf004`, once «cualquier error vale» de `m04`, y un juez que no sabe cuántos veredictos esperar | las dos suites y `scripts/juzgar-suite-sql.mjs` |
| Q-2 · el bloqueo de la 0089 | runbook (medido y reproducido) |

### El sello de la 0094

`db/migrations/0094_la_respuesta_se_fecha_al_responder.sql` ·
**`ffebe1179e4ae25e49c7168437cdea8620e58a90`**

Un `CREATE OR REPLACE` de la función del disparador de la respuesta
(`collaboration_invitation_la_invitada_solo_responde`). Comparada con la de la
0089 sin comentarios (**M**, `git diff --no-index` de los dos cuerpos): 7 líneas
sólo en la 0089 —la comprobación de la hora, que estaba en el tramo de la
invitada— y 14 sólo en la 0094 —la misma comprobación, dos veces: en la
invitación que nace respondida y al responder, antes de la salida de la
organización que invita—. Nada más cambia. No lee ni toca filas, no bloquea
ninguna tabla, no añade columnas ni políticas. Dueño de la función
`vt_migrator` (ni superusuario ni `BYPASSRLS`), de invocador; la tabla sigue
con `FORCE` (**M**).

**Límite declarado, no cerrado:** a quien invita la base sigue sin pedirle el
PLAZO. Por SQL anota «aceptada» una invitación enviada ya vencida, y con eso la
invitada pasa a leer el desafío. Por el API no se alcanza (su `UPDATE` lleva
`expires_at > now()`, **L**). Lo fija el caso INV-21f. Cerrarlo es parte de lo
que sigue sin decidir de esa ruta (A-1 / C-3).

### SHA → punto → rojo antes / verde ahora

Todo **M**, sobre bases propias y desechables construidas desde
`db/migrations` más el seed, con `preflight --gate` en LISTO antes de cada
corrida.

| SHA | Punto | Rojo antes | Verde ahora |
|---|---|---|---|
| `9abb7f3e` | **Q-5** · migración 0094 y casos INV-21 | `m04` sobre la 0089 sola (80 migraciones): **115 PASA, 4 FALLA**, juez exit 1 — INV-21a (30 días atrás: «aceptado»), INV-21b (en el futuro: «aceptado»), INV-21c (sin hora: la rechazaba el CHECK de la 0014, no el disparador), INV-21d (nace respondida y fechada: «aceptado») | con la 0094 (81): **119 PASA, 0 FALLA** (eran 112). HTTP de m04 y matching: `Test Files 2 passed (2) · Tests 51 passed (51)`, igual que sin ella |
| `4eae1eb3` | **Q-4** · los once casos de `m04` que daban por bueno cualquier error | mutante de la suite, los once ataques sustituidos por una sentencia que no es SQL: **119 PASA, 0 FALLA, exit 0** | el mismo mutante: **108 PASA, 11 FALLA**, exit 1 (INV-01c, d, e, f; INV-02a, b; INV-13e, f, g, i, k). Sin mutar: 119 PASA |
| `f9b55312` | **Q-4** · `rf004` con veredictos | con la suite anterior, **«10 de 10 bloques», exit 0** en cinco situaciones: (j) responde una invitación que no existe (`UPDATE 0`); base sin el CHECK `match_candidate_descarte_con_motivo`; sin `match_candidate_fundamento_no_vacio`; sin `collaboration_invitation_invitable`; y sobre la 0089 sola | las mismas cinco, en rojo: RF004-j1 y j2; RF004-f; RF004-g; RF004-c2 («no lo rechazó nadie [aceptado]»); RF004-i. Sin mutar: **16 PASA, 0 FALLA** |
| `9ae3a13d` | **Q-4** · el juez exige el mínimo declarado | `m04` cortada antes de INV-09: **32 PASA, 0 FALLA, exit 0**, con 87 casos sin correr | la misma: «32 PASA, 0 FALLA · mínimo declarado 119 — … sólo salieron 32 veredicto(s): faltan 87», **exit 1**. `rf004` cortada: «faltan 7», exit 1. Prueba del juez: **30 de 30** |
| `79d36ca2` | **Q-3** · precondición del relleno | la 0089 (`c5b92465`) sobre nueve respondidas plantadas: aborta por tres y, retiradas, **atribuye** R2 (un evento en cada bitácora) y R6a y R6b (un evento para las dos) a `quien_invita`, sin abortar | no cambia la migración: el bloque (4g) de la consulta **lista esas tres** antes de migrar (cuentas 1 y 1; 0 y 0 en bases sin invitaciones) y el runbook dice que con una sola no se migra sin decidirla |
| `b5d5a52f` | **Q-2** · el bloqueo de la 0089 | la 0089 decía «aquí no se cambió ni se midió» | medido y en el runbook: con `challenge` ocupada aborta a los 5,7 s por `lock timeout` y no deja nada; en un interbloqueo, la abortada es la petición de la persona y la migración termina |

Después de esos seis: `65146ab9` (esta sección), `7bcaef82` (la mezcla de
`origin/main` en `c207e5aa`) y el que ajusta runbook, consulta y esta evidencia
a L-213. Ninguno de los tres toca código, migraciones ni suites.

### Lo que se midió al final, sobre `b5d5a52f`

(Los commits posteriores no cambian nada de lo medido aquí: de `origin/main`
entran una prueba e2e, una prueba de la web y gobernanza. La consulta de
operaciones se volvió a correr después de su último ajuste.)

Bases reconstruidas desde cero: **81 migraciones** aplicadas como `vt_migrator`
(`migrar.mjs`: «Al día: no falta ninguna», 81 recibos, el de la 0094 con su
sello).

| Qué | Resultado |
|---|---|
| `db/tests/m04-la-invitada-lee-y-responde.sql` | 119 PASA, 0 FALLA · mínimo declarado 119 |
| `db/tests/rf004-no-hay-invitacion-sin-persona.sql` | 16 PASA, 0 FALLA · mínimo declarado 16 |
| Son las dos suites que nombran `collaboration_invitation` (`git grep`) | — |
| Siete suites más, como muestra, juzgadas con el juez nuevo y con el anterior sobre la misma salida: `cross-tenant` (59 PASA), `m02-quien-edito-por-ultima-vez` (22 PASA), `m03-admisibilidad-entre-organizaciones` (76 PASA), `m12-el-gasto-no-se-edita` (10 de 10 bloques), `plataforma-solo-por-su-funcion` (24 de 24), `archivos-append-only` (2 PASA), `cobertura-territorial` (3 PASA) | las siete en verde, y **el mismo texto y el mismo código** con los dos jueces |
| El juez nuevo frente al anterior, con entradas sintéticas, sobre las 32 suites que no declaran mínimo | 288 comparaciones (192 por veredictos, 96 por bloques): idénticas las 288 |
| API: `m04-la-invitada-lee-y-responde-http.test.ts`, `matching-http.test.ts`, `match.service.test.ts`, `bitacora/detalle.test.ts` | `Test Files 4 passed (4) · Tests 122 passed (122)` |
| `node --test "scripts/pruebas/**/*.test.mjs"` | tests 474 · pass 468 · fail 0 · skipped 6 (los seis, de `contra-small-n`, anteriores) |
| `check-migraciones-selladas` | 81 selladas y sin cambios |
| `check-migraciones-rls` | 9 revisadas · 0 en falta (la 0094 no lee ni toca filas) |
| Huella RLS | 73 tablas, sin cambios |
| `check-inventario-personal`, `check-inventario-organizacion`, `check-trazabilidad`, `docs:check` | exit 0 los cuatro |
| `migrar.mjs --como-produccion` sobre una copia de la `vt` local (77 recibos) | «Faltan 3» (0089, 0093, 0094) y la 0092 retenida; aplica las tres; 80 recibos |
| `migrar.mjs` sobre una base con las 80 de `origin/main` | «Faltan 1» (0094); la aplica; «Al día» |

### Mutaciones de control

| Se muta | Resultado |
|---|---|
| la función de la 0094 no exige la hora al responder | `m04`: 114 PASA, 5 FALLA — INV-12h, INV-12i, INV-21a, INV-21b, INV-21c |
| …ni a la invitación que nace respondida | `m04`: 118 PASA, 1 FALLA — INV-21d |
| la 0094 con el cuerpo de la función de la 0089 | la postcondición aborta: «lo hace en 1» |
| la 0094 con la regla después de la salida de quien invita (el defecto) | la postcondición aborta, por la posición |
| la 0094 sin la 0089, sobre la 0089 de sello `cac63f31`, o aplicada por quien no es dueño de la función | aborta las tres, cada una con su mensaje |
| el API fecha con `clock_timestamp()` en vez de `now()` | 16 failed \| 35 passed con la 0094; 13 failed \| 38 passed sin ella: los tres de más son los del camino de quien invita |
| base donde lo que propone la IA nace en la lista corta | `rf004`: FALLA RF004-0, a, b y c1 (la suite anterior también se ponía roja aquí, por a, b y c) |
| `rf004`: el lado que debe entrar apunta a otra fila | FALLA RF004-d1, d2, d3, d4 y lo que cuelga de ellas |
| la prueba del juez, con el juez anterior | 19 failed \| 11 passed (30) |
| …con `m04` sin su línea de declaración | 1 failed \| 26 passed (27) |
| …con `m04` declarando 118 y 119 sentencias de veredicto | 1 failed \| 29 passed (30) |
| bloque (4g): se añade una organización que se invitó a sí misma, respondida y con su evento | no la lista (cuentas 1 y 1, como antes); (4f) la cuenta como «quien invita» |
| bloque (4g): se retira el evento de R2 en la bitácora de la invitada | el primer listado se vacía (0 y 1) |

### Hallazgos de esta vuelta

| ID | Evidencia | Regla | Arreglo mínimo |
|---|---|---|---|
| H-6 | Sin el CHECK `collaboration_invitation_invitable`, una invitación con `candidate_invitable = false` a un candidato **propuesto** entra (**M**: «aceptado»); la suite del P0 seguía en «10 de 10» | VT-M04-RF-004 (P0): nada llega a invitación sin pasar por la lista corta. La clave foránea compuesta sola no lo impone; la sostiene ese CHECK | Hecho: caso nuevo RF004-c2 (`f9b55312`). El CHECK existe y está intacto; lo que faltaba era quien lo vigilara |
| H-7 | `archivos-append-only.sql` (2 bloques «DEBE FALLAR») y `cobertura-territorial.sql` (4) mezclan bloques rotulados con veredictos. Con sus veredictos en PASA y **ningún** ERROR del motor, el juez da exit 0 en las dos; una suite sólo de bloques, igual de muda, da exit 1 (**M**, salida sintética, con el juez nuevo y con el anterior) | En cuanto una suite imprime un veredicto, el juez deja de juzgar sus bloques: esos ataques no los comprueba nadie | **No se tocó: no es de #343.** O el juez juzga las dos cosas cuando están las dos (puede poner en rojo esas suites: hay que medirlo), o esas dos suites pasan a veredictos como `rf004`. Issue nueva, la abre quien integra |
| H-8 | De las 33 suites de `db/tests`, declaran su mínimo 2 | Una suite que pierde casos se lee igual que una que los pasa todos | **No se tocó.** Cada suite de veredictos puede añadir su línea; la prueba del juez ya exige que el número sea el de sus sentencias de veredicto si usan `… AS resultado;` |
| H-9 | La 0089 no comprueba el plazo a quien invita (por SQL): anota «aceptada» una vencida y la invitada lee el desafío (**M**, INV-21f) | Decisión interina A: vigente = aceptada, o enviada en plazo | **Declarado, no cerrado** (lo pidió así quien coordina). Es una línea en la función; va con la decisión sobre A-1 / C-3, que según L-213 vive en #357 |
| H-10 | La cabecera de la 0094, ya sellada, tiene una línea de comentario de 109 columnas (un ajuste de texto que no se reenvolvió) | Estética; no cambia ninguna sentencia | No se resella por eso |

De la vuelta anterior: **H-2** (el bloqueo de la 0089) deja de estar sin medir
—está en el runbook—; adoptar la espera corta de la 0091 sigue sin hacerse y
sería otra migración. **H-4** queda cerrado del todo: `rf004` ya no tiene
ningún bloque «sin expectativa legible», porque ya no tiene bloques.

### Lo NO MEDIDO en esta vuelta

- `pnpm verify`, `pnpm gate`, `pnpm e2e` y la suite completa del API: no se
  corrieron (las corre quien integra). Del API se corrieron 4 ficheros.
- Las otras 24 suites SQL, con salida real. Su juicio sí se comparó entre el
  juez nuevo y el anterior con entradas sintéticas.
- **El ensayo del runbook de la 0094** sobre una copia de producción: esta rama
  no lo hizo, pero **consta** (corregido tras el segundo CONTRA; antes esta
  línea decía que no). Lo corrió el supervisor el 13-10-2026 sobre una copia del
  respaldo de las 22:21 UTC (sha256 `256192e8…`), como `vt_migrator` y con
  `--como-produccion`: «Faltan 1», 80 recibos, sello `ffebe117…`, mismos conteos
  y misma huella de `need`, y la función a nombre del migrador antes y después.
  El de la 0089 (`c5b92465`) y la 0093 está en L-213, de la sesión principal.
  Lo hecho aquí es local.
- Producción: nada, ni lectura. Que se migró con 0 invitaciones y que tiene la
  0089 aplicada se lee en L-213. Si la 0094 está o no aplicada allí lo dice el
  bloque (5) de la consulta, corrida allí; hoy no puede estarlo: no está en
  `origin/main`.
- La suite `m04` y `rf004` después de mezclar `c207e5aa`: no se repitieron,
  porque esa mezcla no toca la base, el API, las suites ni el juez (`git diff
  --stat`, **M**).
- El interbloqueo en que la abortada es la MIGRACIÓN (si su reloj salta con el
  ciclo ya formado): no se provocó. Por ser una sola transacción quedaría como
  con `lock timeout`, sin nada aplicado; eso último sí está medido.
- La web y el navegador: no son de esta rama.
- Si `apps/web/e2e/m04-invitada.spec.ts` sigue pasando con la 0094: no se
  corrió. Leído tal como queda tras la mezcla de `c207e5aa` (trece pruebas):
  sus escrituras directas de la tabla son una invitación `enviada`, sin
  respuesta, y el borrado de limpieza (**L**); las respuestas van por la
  pantalla, es decir por el API, que fecha con `now()`. La 0094 no las mira.
- `docs/architecture/generated/`: no se regeneró (`pnpm docs:inventario` lee una
  base viva). `docs:check` da VERIFIED_AS_IS.

### Tras integrar

- Las bases construidas antes de esta rama no tienen la 0094: `vt` y `vt_dev`
  necesitan `migrar.mjs`, o `pnpm preflight` dirá NO LISTO en `esquema`. Las
  desechables (`vt_ci*`, `vt_e2e`) se reconstruyen solas.
- **Producción: falta la 0094**, y sólo ella (L-213 dejó 79 recibos, con la 0092
  retenida). No lee ni toca filas y no bloquea ninguna tabla; aborta sola si la
  0089 no estuviera. No cambia el contrato ni el API: no hay nada que desplegar
  por ella. Aplicarla es un acto de producción, con su orden y su ensayo; no es
  de esta rama.
- Hasta que se aplique, en producción sigue siendo cierto Q-5: por SQL, quien
  invita puede fechar su anotación. Por el API no, que escribe `now()`.

---

## Segundo CONTRA (candidato `3db4e6d2`): H-1 a H-4 y H-6 (13-10-2026, noche)

**Escrita y SIN PUBLICAR.** Dictamen del CONTRA: «pasa con arreglos». Cuatro
arreglos acotados sobre la punta `2cdcf46c`, sin tocar la 0094 —su sello sigue
siendo `ffebe1179e4ae25e49c7168437cdea8620e58a90`— ni la 0089, y sin mezclar
`origin/main`. Todo **M** salvo donde dice otra cosa, sobre bases propias y
desechables (80 migraciones y el seed, más la 0094), con `preflight --gate` en
LISTO antes de cada corrida.

| SHA | Punto | Rojo antes | Verde ahora |
|---|---|---|---|
| `8297d4a0` | **H-2** · `m04` no fijaba la regla nueva | con la función de la 0094 cambiada a una tolerancia —W1, ±1 hora; W3, al nacer ±1 día; W4, entre `now()` y el reloj—, `m04` daba **119 de 119** con las tres (medido por el CONTRA; no repetido) | cuatro casos más para quien invita, INV-21h a k (`clock_timestamp()` y `now() - interval '1 microsecond'`, en UPDATE y en INSERT). W1: **119 PASA, 4 FALLA** (h, i, j, k). W3: **121 PASA, 2 FALLA** (j, k). W4: **121 PASA, 2 FALLA** (h, j). Sin mutar: **123 PASA, 0 FALLA · mínimo declarado 123** |
| `6e1f5a42` | **H-3** · el mínimo contaba líneas, no casos | `m04` sin INV-21b y con INV-21a repetido (123 sentencias, 122 casos), su salida real con el juez de `2cdcf46c`: **«123 PASA, 0 FALLA · mínimo declarado 123», exit 0** | la misma salida: «el veredicto de «INV-21a» salió 2 veces» y «sólo salieron 122 veredicto(s) distintos: faltan 1», **exit 1** |
| `77991ff4` | **H-4** · una declaración mal escrita no se leía | `m04` con `-- juez al menos 123 PASA` (sin los dos puntos) y cortada antes de INV-09, con los 32 PASA de ese corte (salida sintética): **«32 PASA, 0 FALLA», exit 0** | «línea 46: parece la declaración del mínimo y no lo es», **exit 1** |
| el que añade esta sección | **H-1** · el runbook no decía cómo se revierte la 0094 · **H-6** · el alcance de su postcondición | con la receta de la cabecera de la 0094 (sólo la función), el `COMMENT ON FUNCTION` sigue diciendo «0094» (medido por el CONTRA y reproducido); y con el recibo puesto, `migrar.mjs` dice «Al día» sobre una base que ya no la tiene | apartado «Cómo se revierte la 0094» en el runbook, ejecutado tal como está escrito sobre una base con `schema_migration` a nombre del superusuario: función y comentario de la 0089, bloque (5) «la 0094 NO está aplicada», el migrador no puede borrar el recibo y el superusuario sí, `migrar.mjs` «Faltan 1», y vuelta a aplicar |

**El juez, sin declaración, igual que antes:** frente al de `origin/main` y al
de `2cdcf46c`, sobre las 32 suites que no declaran nada, con doce entradas
sintéticas cada una —una con un veredicto repetido—: 384 comparaciones contra
cada uno, idénticas. Ninguna línea de `db/tests` casa
`/al\s+menos\s+\d+\s+PASA/i` salvo las dos declaraciones buenas.

**Lo medido al final:** `m04` 123 PASA, 0 FALLA, 123 identificadores distintos;
`rf004` 16 PASA, 0 FALLA, 16 distintos; `m04` sobre la 0089 sola, 115 PASA y 8
FALLA (INV-21a, b, c, d, h, i, j, k);
`node --test scripts/pruebas/juzgar-suite-sql.test.mjs`, 48 de 48 (eran 30);
81 migraciones selladas y sin cambios.

**La prueba del CONTRA** (`juez-contra.test.mjs`, 39 casos) contra el juez de la
rama: 35 pasan y 4 fallan; contra el de `2cdcf46c`, 26 y 13. Los cuatro que
quedan no estaban entre los arreglos pedidos y no se tocaron: un `\echo` que
dice «PASA algo» cuenta como veredicto; un NOTICE con «PASA x» cuenta en el modo
de una sola entrada; un FATAL a media suite, sin declaración y con veredictos ya
impresos, da verde; y un PASA cuyo texto contiene « FALLA » se lee como FALLA
(falso rojo).

**Además, en el texto:** el runbook dice que la postcondición de la 0094
comprueba que la regla está ESCRITA y dónde, no que actúe —eso lo miden las
suites—; y runbook, consulta y esta evidencia dicen ya que el ensayo de la 0094
sobre copia de producción consta (lo corrió el supervisor).

### Lo NO MEDIDO en esta vuelta

- `pnpm verify`, `pnpm gate`, `pnpm e2e` y la suite del API: no se corrieron.
- El «antes» de W1, W3 y W4 (119 de 119): es del CONTRA.
- Las demás suites SQL con salida real, y `scripts/pruebas/**` entero: sólo la
  prueba del juez.
- La vuelta atrás de la 0094 **en producción**, y su orden por `ssh vt-pg`: se
  ejecutó la de la copia (`VT_DESTINO=copia:<base>`), sobre una base desechable.
- El ensayo de la 0094 sobre copia de producción: es del supervisor, no de esta
  rama.
- Si la 0094 está aplicada en producción: no se miró.
