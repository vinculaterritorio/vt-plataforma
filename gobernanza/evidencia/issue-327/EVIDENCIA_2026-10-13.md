# #327 — evidencia: criterio → fichero o prueba → resultado → SHA (13-10-2026)

**Escrita y SIN PUBLICAR.** No se comentó en GitHub ni se cerró nada; la issue
sigue abierta. Cada dato lleva su origen: **M**, medido ejecutando; **L**, leído
en el código o en el catálogo.

Cómo queda, en cuatro líneas:

- **La ficha ya cumple «cerrado por defecto».** La migración `0093` exige región
  declarada por las dos organizaciones, como el listado (decisión del dueño
  D-13.4).
- **La `0092` queda RETENIDA** hasta que la web de #329 esté integrada, y no por
  una nota: `scripts/migrar.mjs` no la aplica en producción.
- **El criterio 4 («gobierno sí») NO se cumple** y pasa a una issue nueva de
  decisión: cómo se identifica al gobierno regional en los datos. Aquí no se
  abrió; la abre quien integra.
- **El criterio 3 lo sustituye I-5,** ratificada: lo que decide es el estado y
  la región, no `need.visibility`.

| | |
|---|---|
| Issue | #327 — «La universidad y el gobierno regional no pueden leer ninguna necesidad ajena: RLS sólo por organización y need.visibility sin uso» (P1, peso L) |
| Rama | `worktree-agent-a84408df3e8805324`. Sin mezclar en `main`, sin empujar |
| Medido sobre | `4889eb86` — la rama con el `main` local (`13ee3d77`) ya mezclado: 79 migraciones. El commit que actualiza este fichero no toca código |
| Base | Propia y desechable (`vt_a327*`), construida desde `db/migrations` de la rama con `scripts/migrar.mjs` («79 migración(es) aplicada(s) y registrada(s)») más `db/seed-dev.sql`. Instancia local, PostgreSQL 18.6 en `127.0.0.1:55432`. Nunca `vt`, `vt_dev` ni producción; de `vt` y de la copia local de producción sólo se leyeron recuentos. Borrada al terminar |
| Entorno | `pnpm preflight --gate` en LISTO antes de cada corrida de pruebas cuyo resultado se cita |

## Qué se entrega

- **Base.**
  - `0092_la_necesidad_convertida_se_lee_en_su_region.sql` (sello
    `288977f4cd55ac66c07d1ae6a98b85dcdba33711`): el LISTADO. Una función de regla
    y una política `FOR SELECT` sobre `need`. **Retenida.**
  - `0093_la_ficha_exige_region_declarada.sql` (sello
    `06de86958287caf7d61a8b075489aa7f0dc53c08`): la FICHA. Crea el criterio
    `vt_misma_region_declarada(text, text)` y redefine con él la regla de la
    `0083`. No edita la `0083` ni toca ninguna política.
  - `db/migrations/RETENIDAS.txt`: la lista de lo que no se aplica todavía en
    producción. Entra con la `0092`.
- **API.** `GET /needs` trae a la universidad las necesidades `converted` de
  empresas de su misma región. Cada fila dice de quién es (`organizationName`) y
  si es de la organización activa (`ownedByActiveOrganization`).
  `GET /needs/{id}` no cambia de código: la regla de la ficha vive en la base.
- **Guiones.** `scripts/migrar.mjs` salta las retenidas en producción.
- **Contrato y roles.** `specs/001-vs01/contracts/openapi.yaml` (`listNeeds`,
  `getNeed`, esquema `Need`) y `data/roles.md` §8.6.
- **Operación.** `docs/operaciones/CONSULTA_REGION_SIN_DECLARAR_ANTES_DE_LA_0093.sql`
  y el apartado «Migraciones retenidas» de
  `docs/operaciones/RUNBOOK_MIGRACIONES_PRODUCCION.md`.
- **Pruebas.** `db/tests/cross-tenant.sql` (bloque #327),
  `db/tests/necesidad-convertida-en-su-region.sql`,
  `db/tests/la-ficha-exige-region-declarada.sql`,
  `apps/api/src/necesidad-ajena-invariantes-http.test.ts`,
  `apps/api/src/necesidad-convertida-en-su-region-http.test.ts`,
  `scripts/pruebas/migrar-retenidas.test.mjs`, y casos nuevos en
  `common/actor.test.ts`, `modules/needs/need.service.test.ts` y
  `scripts/pruebas/migrar.test.mjs`.

Decisiones que mandan: I-4 (rol y tipo atados), I-8 e I-12 (quien lee no
escribe); I-5 e I-6, **ratificadas** por el dueño el 13-10-2026
(`gobernanza/DECISIONES_DUENO_2026-10-13.md`, D-13.1); y D-13.4: la región sin
declarar queda sin decisión y **cerrada por defecto**. Llevar D-13.4 a la ficha
fue decisión del concilio de ese día, según la orden de sesión; **su acta no
constaba en `gobernanza/gates/` al escribir esto.**

## Los seis criterios de la issue

Todos los resultados están medidos sobre `4889eb86`. La columna SHA dice qué
commits llevan el cambio.

| # | Criterio (literal) | Fichero o prueba | Resultado | SHA |
|---|---|---|---|---|
| 1 | Política nueva **sólo de lectura** (`FOR SELECT`, sin `WITH CHECK`) sobre `need`, con el alcance que fije #325 (preguntas 1, 2 y 3). La de escritura no se toca: nadie escribe en la fila de otra organización | `db/migrations/0092_…sql`: política `need_convertida_la_lee_la_universidad_de_su_region` y una postcondición que aborta si no es de sólo lectura o si `need_tenant_isolation` cambió. **M** `pg_policy` sobre `need`: 4 políticas, 3 de lectura sin `WITH CHECK`; la única que escribe es la del inquilino (0003). **M** `cross-tenant.sql`: 327-A4 (12 de 12: nadie la modifica, le cambia el estado, se la apropia ni la borra), 327-A5 (12 de 12: nadie crea a nombre de otra), 327-A6, 327-A7. **M** suite de la `0092`: 327-A-ESC-1 a 10. **M** HTTP, A3: cada ruta de escritura sobre la ajena responde 403 o 404, estructurar con IA incluido, y nada cambia | **Cumple, con el alcance ratificado.** Las preguntas 1 y 2 de #325 las fijan I-5 e I-6 (desde `converted`; la región). La 3 —quién es gobierno regional— sigue sin respuesta: para él no hay política | `a93fe5b0`, `86bc690a` |
| 2 | `GET /needs` y `GET /needs/{id}` sirven las compartidas a los roles autorizados y distinguen en la respuesta lo propio de lo ajeno | `controllers/needs.controller.ts`, `modules/needs/need.service.ts`, `modules/needs/lectura-de-la-region.ts`; `0093` para la ficha. **M** HTTP de región: R1 (la universidad la lista; la fila dice que es ajena y de quién), R2 (filtros y total), R7 (lo que lista lo abre, en sólo lectura), R9 (para la dueña no cambia nada), R5, R6 y D1 a D3 (el total no cuenta más que la página), L1 a L5 (la llave del API), **F1 a F7 (la ficha exige región declarada)**. **M** suite de la `0093`: F93-L, la ficha y el listado responden lo mismo en 12 de 12 pares. **M** `need.service.test.ts` T8a a T8e; `actor.test.ts` | **Cumple para quien está autorizado hoy:** la universidad con `gestor_institucional`. La ficha y el listado dicen ya lo mismo sobre la región. Reservas: por ficha la `0083` mira sólo el tipo, no el rol (C2); y el gobierno regional no recibe nada (criterio 4) | `cb3f8af1`, `a21bb566`, `558ea721`, `0553ac1b`, `91dd9d2f` |
| 3 | Una necesidad `private` de otra organización sigue respondiendo el **mismo 404** que una inexistente (S-009) | **M** lectura suelta como `vt_app_runtime` sobre la base de tenants: `need.visibility` vale `private` en 4 de 4, y la Universidad U, con el alcance de región, lee «Necesidad convertida de C [converted, private]». **L** ningún camino del API escribe `need.visibility` (el servicio de necesidades no la escribe; el único `SET visibility` del ciclo es sobre `challenge`) | **Sustituido por I-5, ratificada.** Como está escrito no se cumple ni puede cumplirse. Ver abajo | — |
| 4 | `db/tests/cross-tenant.sql` cubre los dos lados por cada actor: empresa ajena no la ve; universidad y gobierno sí, y sólo dentro del alcance decidido | **M** `cross-tenant.sql`, 59 PASA y 0 FALLA, 53 de #327: empresa ajena no (327-A1, 6 de 6; 327-R2); universidad sí y sólo eso (327-R1: una necesidad ajena, y es ésa; 327-A2 sin alcance, 0; 327-A3 el borrador, 0 con cualquier alcance); organismo del Estado **no** (327-D1); operador no (327-D2) | **NO se cumple:** falta «gobierno sí». **Pasa a una issue nueva de decisión.** Ver abajo | `a6e46223`, `a858cda7`, `8a90c9eb` |
| 5 | La lectura de una necesidad ajena no expone datos personales de quien la creó (`data/privacidad.md` §2) | **M** HTTP de invariantes: A4 (la ficha ajena no lleva el id ni el nombre de quien la creó, ni el id de su organización, ni su historial), A4b (ninguna fila del listado lleva una clave que identifique a una persona). **M** HTTP de región: D5 (ni el historial ni las sugerencias), R7 (sin el desafío). **M** suite de la `0092`: 327-D-HIJ (ninguna tabla hija se abre con el alcance de región) | **Cumple en lo que #327 añade** (el listado). Reserva sin decidir: por ficha (`0083`, anterior a #327) la universidad de la misma región recibe el texto original y los documentos, que son texto libre de la empresa (C3) | `5d660dfb`, `cb3f8af1` |
| 6 | Contrato OpenAPI y `data/roles.md` al día | **M** `swagger-cli validate`: válido. **M** `contrato-openapi.test.ts` (router contra contrato, en los dos sentidos): 3 de 3. **M** `openapi-contract-smoke.test.ts`: 216 de 216. **L** `data/roles.md` §8.6: celdas 2, 14, 15, 26 y 27, y las decisiones D-1 a D-7, con la `0093` en D-1 | **Cumple.** El trinquete de cobertura de respuestas del contrato es NO MEDIDO (sólo se exige con la suite entera); #327 no añade operaciones | `251014ee`, `a21bb566`, `91dd9d2f` |

### Criterio 3: sustituido por I-5

El criterio supone que `need.visibility` separa lo que se comparte de lo que no.
No es así, ni antes ni después de #327: la columna nace `private`
(`0002_need_challenge_audit.sql:37`), ninguna de las políticas de `need` la
nombra (**M**, catálogo) y ningún camino del API la cambia (**L**). **Toda**
necesidad que crea el API es `private`, también la convertida que la universidad
de su región sí lee (qué valores hay en producción: NO MEDIDO). Tomado al pie de
la letra, el criterio prohíbe justo lo que la issue pide.

Lo sustituye la decisión I-5, ratificada (D-13.1): una necesidad ajena se lee
**desde que está `converted` y sólo dentro de la misma región**. Lo que sí se
cumple, y está medido, es la intención del criterio (S-009): toda necesidad
ajena **fuera de ese alcance** responde el mismo 404, con el mismo cuerpo, que
una que no existe. Desde la `0093` eso incluye la región sin declarar.

| Caso fuera del alcance | Prueba (HTTP) |
|---|---|
| Borrador o estructurada, para cada actor | A1; R4 |
| Otra empresa, de la misma región o sin región | A2; R5 |
| Universidad de otra región | R3; F2 |
| Quien lee, la dueña o ninguna declaran región; o las dos en blanco | F3, F4, F5, F6 |
| Secretaría Técnica (`operador`) | D2 |
| Organismo del Estado | D3 |
| Archivada después de convertirse | D4, D4b |

Qué hacer con `need.visibility` —retirarla, o darle un significado— no se
decidió aquí.

### Criterio 4: no se cumple, y pasa a una issue nueva de decisión

Falta «gobierno sí». Nadie ha decidido **quién es gobierno regional en los
datos**: I-2 dice «organización `estado` con relación de observación», y esa
relación no existe en el modelo. Con sólo `kind = 'estado'` leerían también
CORFO y SERCOTEC, y en la copia local de producción del 01-10-2026 la única
organización `estado` es la Secretaría Técnica, que es justo quien queda fuera
(`0092`, bloque «GOBIERNO REGIONAL»).

Por eso está cerrado en las dos barreras: la base no instala su política (queda
escrita y comentada en la `0092`) y el API no declara el alcance para una
organización `estado`. `cross-tenant.sql` afirma lo contrario de lo que pide el
criterio —327-D1: «Organismo E (gobierno regional): 0 necesidades ajenas»—
porque es lo que hay. En esta entrega no se instaló ni se declaró nada para el
gobierno regional.

Qué haría la base con esa política instalada sí está medido, dentro de una
transacción que se deshace: bloque 327-G de
`db/tests/necesidad-convertida-en-su-region.sql`, 13 de 13. Su último veredicto
(327-G-13) dice lo que la base no distingue: otro organismo del Estado de la
región leería exactamente lo mismo.

**La pregunta de la issue nueva:** cómo se identifica al gobierno regional en
los datos —un tipo de organización propio, una marca en la organización, o la
«relación de observación» de I-2 como tabla— y desde cuándo. Sin eso, el
criterio 4 no puede cumplirse sin darle la lectura a quien no debe.

## La ficha ya cumple «cerrado por defecto» (migración `0093`)

**Qué había.** `0083…sql:100-102` abría a la universidad, por id, la necesidad
convertida de cualquier empresa en cuanto una de las dos no declaraba región:
`lectora.region IS NULL OR duena.region IS NULL OR …`. Con su texto original y
sus documentos. Y con las dos regiones en blanco las daba por la misma.

**M, antes de la `0093`** (`db/tests/la-ficha-exige-region-declarada.sql` sobre
la base sin ella): 13 PASA, 9 FALLA. La universidad leyó **la necesidad y su
documento** con la dueña sin región (F93-F-3), con ella misma sin región
(F-4), con ninguna (F-5) y con las dos en blanco (F-6). Por HTTP: «expected 200
to be 404» en los cuatro casos.

**Qué hace.** Crea `vt_misma_region_declarada(text, text)` —verdad sólo con las
dos declaradas, no nulas ni en blanco, e iguales; nunca NULL— y redefine con él
`vt_empresas_que_lee_la_universidad()`. No edita la `0083`. Las dos políticas de
la `0083` (`need` y `file_asset`) llaman a esa regla, así que la necesidad y sus
documentos se cierran a la vez.

**¿Una sola función para la ficha y el listado? No, y por qué.** La regla del
listado (`0092`) lleva la comparación escrita dentro y está sellada. Redefinirla
desde la `0093` tampoco vale: la `0093` tiene que poder aplicarse en producción
antes que la `0092` (retenida), y la `0092`, al aplicarse después, volvería a
dejar su versión; el esquema final dependería del orden. El criterio vive en la
`0093` y lo usa la ficha; el listado conserva su copia. Las ata una prueba:
**M** F93-L, 12 pares universidad–empresa, la ficha y el listado responden lo
mismo en los 12. Cuando la `0092` esté aplicada en todas partes, una migración
nueva puede hacer que su regla llame al criterio.

**Independiente de la `0092`, M:** aplicada sin ella (78 migraciones en orden de
nombre, saltándola) pasa su postcondición y su suite da 30 PASA, 0 FALLA.
Aplicando después la `0092`, el catálogo es idéntico al de la base construida
en orden de nombre: 101 funciones, 109 políticas y 73 tablas, con sus cuerpos,
dueños, permisos y comentarios. Las dos migraciones conmutan.

**A quién le quita acceso.** A la universidad cuando ella o la empresa no
declaran `organization.region`, o cuando las dos la tienen en blanco.

- **M** Copia local de producción del 01-10-2026: 3 de 3 organizaciones
  declaran la misma región; la consulta de `docs/operaciones/` dice 5 fichas que
  se abren hoy, 5 que se abrirán, **0 que se cierran**. Producción misma: NO
  MEDIDA.
- **M** Base local `vt` (seed de desarrollo): 0 de 5 organizaciones declaran
  región. **Ahí la lectura de la `0083` queda cerrada para todas**: quien
  pruebe en local que una universidad abre la necesidad de una empresa tiene que
  declarar antes la misma región en las dos.

**La `0081` no se tocó.** `vt_organizaciones_en_revision()`
(`0081…sql:117-119`) tiene la misma rama `region IS NULL OR …`: quien revisa la
admisibilidad sigue leyendo aunque no se declare región. Para quien revisa no
hay decisión. **M:** la huella de esa función es la misma antes y después de la
`0093` (`ed57240a…`); la suite lo afirma (F93-C-1: ninguna declara y el operador
lee la necesidad y su documento; F93-C-2: sólo quien revisa declara, y lee); y
los catorce bloques de la `0081` y la `0082` en
`m03-admisibilidad-entre-organizaciones.sql` siguen en verde.

**Qué más dependía de la rama que se cierra, M con la `0093`:**

- La suite de la `0083` (`m03-admisibilidad-entre-organizaciones.sql`): con la
  `0093` y sin tocarla, 71 PASA y 2 FALLA (ADM-15a, ADM-15d: su partida no
  declaraba región). Ahora la declara, y mide también el lado «sin declarar»
  (ADM-18c, d, e): 76 PASA, 0 FALLA.
- Su par por HTTP (`m03-admisibilidad-entre-organizaciones-http.test.ts`): 2
  fallos con la `0093` y sin tocarla. Ahora el recorrido declara la región de la
  empresa y las dos universidades y repone lo que había.
- Las 32 suites de `db/tests`, como las corre la puerta: 0 en rojo.
- 25 ficheros del API (necesidades, desafíos, documentos, admisibilidad,
  contrato, organizaciones): 682 en verde y 1 omitida, que ya lo estaba.

## La `0092` queda retenida hasta #329

**Por qué.** Con la `0092` y el API de esta rama, `GET /needs` entrega a la
universidad necesidades de otras organizaciones, y la web de hoy no las
distingue. **L:** `apps/web/src/components/NeedsList.tsx` no usa
`ownedByActiveOrganization` ni `organizationName`, y el rótulo de «Quién puede
verlo» de cada fila (`apps/web/src/services/labels.ts:122-139`) empieza por «Tu
organización». Leído en el código; no medido en navegador.

**El control.** `db/migrations/RETENIDAS.txt` nombra la `0092`, con su motivo y
con qué la libera. `scripts/migrar.mjs`, con `VT_DESTINO=produccion` —que es
como se migra allá—, no la aplica: la salta nombrándola, aplica las posteriores
(la `0093`) y termina diciendo «Al día salvo 1 retenida(s)», con salida 0. En
cualquier otro destino —una base local, la puerta— se aplican todas. Con
`--como-produccion` una copia se trata como producción, para el ensayo.

**M, con el ejecutor de verdad y PostgreSQL**, sobre una base desechable tratada
como producción: «Faltan 78» y «1 retenida(s)»; 78 aplicadas; 78 recibos, sin el
de la `0092` y con el de la `0093`. Al liberarla, se aplica después de la `0093`
y el catálogo queda idéntico al de la base en orden de nombre.

**M, el estado en que quedaría producción** (base sin la `0092` y con la
`0093`). `cross-tenant.sql` da 58 PASA y 1 FALLA, y la única es 327-R1, el
listado: «Universidad U ve 0 necesidad(es) ajena(s) con el alcance de región».
El API de esta rama sobre esa base: los tres ficheros que no dependen del
listado (invariantes, necesidades y documentos), 47 de 47. En el de región caen
sólo las 9 pruebas que piden el listado —la universidad declara el alcance y lee
0 ajenas— y la ficha (bloque F) sigue en verde. Es decir: con la `0092`
retenida, el API de esta rama no entrega nada ajeno en `GET /needs`.

**Cómo se libera.** Retirando su línea de `RETENIDAS.txt` en el mismo commit que
integra #329. No hay otra forma, y no se aplica a mano. Antes: el ensayo sobre
copia que describe el runbook («Migraciones retenidas»).

**Lo que el control no cubre.** `VT_DESTINO` lo declara quien ejecuta. El único
camino que hoy llega a producción (`scripts/psql-como-migrador.mjs`, por `ssh
vt-pg`) lo exige; quien aplique una migración a mano no pasa por `migrar.mjs`.

**Qué necesita #329 del contrato:** `ownedByActiveOrganization` (falso en la
ajena) y `organizationName` (de quién es), en cada fila de `GET /needs`. El
listado nunca lleva `originalText`. Sobre la ajena, toda ruta de escritura
responde 403 o 404. Y un texto que corregir: «…las universidades, que la leen
sin poder cambiarla» promete de más desde la `0093`; son sólo las de la misma
región declarada.

No hay autorización para empujar, desplegar ni migrar (D-13.5).

## Mediciones sobre `4889eb86`

| Qué | Orden | Resultado |
|---|---|---|
| Sellos | `node scripts/check-migraciones-selladas.mjs` | «79 migraciones selladas y sin cambios.» |
| RLS de las migraciones | `node scripts/check-migraciones-rls.mjs` | «revisadas: 7 · con excepción escrita: 1 · en falta: 0» |
| Entre tenants | `psql … -f - < db/tests/cross-tenant.sql`, juzgada con `node scripts/juzgar-suite-sql.mjs` (base: migraciones + `seed-test-tenants.sql`) | **59 PASA, 0 FALLA** |
| Suite de la `0092` | lo mismo con `db/tests/necesidad-convertida-en-su-region.sql` (base: migraciones + `seed-dev.sql`) | **63 PASA, 0 FALLA** |
| Suite de la `0093` | lo mismo con `db/tests/la-ficha-exige-region-declarada.sql` | **31 PASA, 0 FALLA** |
| Suite de la `0081` a la `0083` | lo mismo con `db/tests/m03-admisibilidad-entre-organizaciones.sql` | **76 PASA, 0 FALLA** |
| Todas las suites de `db/tests` | las 32, una a una, como la puerta | **0 en rojo** |
| API, enfocadas | `pnpm --dir apps/api exec vitest run` con 14 ficheros (necesidades, admisibilidad, documentos y contrato) y `DATABASE_URL` y `DATABASE_MIGRATION_URL` del proceso apuntando a `vt_a327_app` | **Test Files 14 passed (14) · Tests 408 passed (408)** |
| API, búsqueda de dependientes | lo mismo con 25 ficheros | Test Files 25 passed (25) · Tests 682 passed, 1 skipped (683) |
| Guiones | `node --test "scripts/pruebas/**/*.test.mjs"` | tests 444 · pass 438 · fail 0 · skipped 6 (las seis ya se omitían) |
| Contrato | `pnpm dlx @apidevtools/swagger-cli validate specs/001-vs01/contracts/openapi.yaml` | válido |
| Tipos | `pnpm --dir apps/api typecheck` | 0 errores |
| Lint | `pnpm --dir apps/api lint` (`eslint src --max-warnings 2`) | salida 0: 0 errores, 2 avisos, los dos en ficheros que esta rama no toca (`esquema-minimo.test.ts`, `identidad-de-build.ts`) |
| Documentación de arquitectura | `pnpm docs:check` | salida 0: «ESTADO DOCUMENTAL: VERIFIED_AS_IS», 0 fallos duros y 0 avisos |

La búsqueda de dependientes (las 32 suites y los 25 ficheros) y las pruebas de
los guiones se corrieron justo antes de confirmar `91dd9d2f` y `4889eb86`;
después de ellas sólo cambiaron comentarios y una descripción del contrato, y
los 14 ficheros y las cuatro suites de arriba se volvieron a correr sobre
`4889eb86`.

Rojo antes y verde ahora de las dos piezas de la última vuelta:

| Pieza | Prueba | Antes | Ahora |
|---|---|---|---|
| `0093` | `la-ficha-exige-region-declarada.sql` | sin la `0093`: 13 PASA, 9 FALLA | 31 PASA, 0 FALLA |
| `0093` | HTTP de región, bloque F | sin la `0093`: 5 failed, 27 passed (32) | 32 passed (32) |
| Retenidas | `scripts/pruebas/migrar-retenidas.test.mjs` | con el guion de antes: 12 tests, 4 pass, 8 fail; a la «base» le llegaba la retenida | 12 pass |
| Retenidas | las dos de `migrar` juntas, con tres mutaciones del guion | sin la comprobación del destino, 6 en rojo; sin la de existencia, 2; con el bucle sin consultar el plan, 2 | 46 pass, 0 fail |

`pg_policy` sobre `need`, en la base que usaron las pruebas del API y después de
correrlas:

```
need_convertida_la_lee_la_universidad              | SELECT | sin WITH CHECK
need_convertida_la_lee_la_universidad_de_su_region | SELECT | sin WITH CHECK
need_la_lee_quien_revisa_su_desafio                | SELECT | sin WITH CHECK
need_tenant_isolation                              | ALL    | con WITH CHECK
políticas (de cualquier tabla) que llaman a la regla de la 0092: 1 → need, con 'universidad'
políticas cuyo nombre o condición nombra al gobierno regional o al tipo estado: 0
```

Las 109 políticas de toda la base (tabla, nombre, orden, permisiva y huella de
sus dos condiciones) son idénticas a las de una base recién migrada y nunca
usada: ninguna prueba crea, borra ni altera una política. `need` tiene RLS
activada y forzada. La regla de la `0092` es de `vt_migrator`, sin
`SECURITY DEFINER` y `STABLE`. Y las organizaciones del corpus quedaron como
estaban: 5, ninguna con región.

## Lo NO MEDIDO

- **La suite completa del API y el trinquete de cobertura del contrato.** Lo
  medido son ficheros elegidos; puede quedar alguna prueba que dependiera de que
  la ficha abriese con la región sin declarar y no esté entre los 25 mirados.
- **`pnpm verify`, `pnpm gate` y `pnpm e2e`** sobre esta rama. De los recorridos
  e2e sólo se leyó el código: ninguno abre, como universidad, la ficha de la
  necesidad convertida de una empresa.
- **El navegador.** Ningún recorrido por rol; la web no es de esta issue (#329).
- **El ensayo de la `0092` y de la `0093` sobre una copia de producción** con
  los propietarios de producción (runbook, paso 3), y producción misma: nada se
  consultó ni se aplicó allí (D-13.5). La consulta de región sin declarar se
  probó en local; **no se ejecutó en producción**.
- **El `ctype` de producción.** La región se compara con `lower(btrim(…))`; en
  local (`en_US.utf8`) `lower('Ñ')` da «ñ», y con `COLLATE "C"` no baja.
- **El tiempo del listado** después de que la llave pasara a
  `conLecturaDeLaRegion`: son dos idas más a la base por llamada, sólo para la
  universidad. La medida anterior (60.002 necesidades, 23,9 ms la página) es de
  antes de ese cambio.

## Decisiones del dueño que faltan

Ninguna se tomó aquí. En cada una el código hace lo más protector. De la 2 a la
7 están también en `data/roles.md` §8.6 (D-2 a D-7).

| # | Decisión | Qué hace hoy el código |
|---|---|---|
| 1 | **Ratificar que D-13.4 alcanza a la ficha de la `0083`**, que el dueño decidió el 02-10 («sólo él la cambia»). El concilio lo decidió el 13-10; su acta no consta todavía | La `0093` la cierra con la región sin declarar. Se revierte con una migración nueva, escrita en su cabecera |
| 2 | **Quién es «gobierno regional»** en la base: issue nueva de decisión (criterio 4) | Nadie lee: ni política instalada ni alcance declarado. `esGobiernoRegional` (`apps/api/src/common/actor.ts`) existe y no lo llama ningún código del API |
| 3 | ¿Entra la **Secretaría Técnica** (`operador`)? | No. Sigue leyendo sólo con envío vigente (`0081`, `0082`) |
| 4 | ¿Qué **tablas hijas** se abren? | Ninguna con el alcance de región |
| 5 | ¿Qué **campos** viajan en una lectura ajena? En concreto, el **texto original** y los **documentos** | El listado no lleva el texto original para nadie. Por ficha (`0083`) la universidad de la misma región recibe los dos, como antes de #327 |
| 6 | ¿Qué **estados posteriores** a `converted` cuentan? | Sólo `converted`: archivada, deja de leerse |
| 7 | ¿Se comparten las convertidas cuya **dueña no es una empresa**? | No |
| 8 | **Quien revisa la admisibilidad (`0081`) con la región sin declarar:** ¿se cierra también? | Sigue abriendo. No se tocó: cerrarlo en una base donde nadie declara región deja el envío a revisión sin quien lo lea |
| 9 | ¿La región se compara por el **texto libre** de `organization.region` o por el catálogo (`comuna_cut`, `organization_cobertura`)? | Por el texto: «Región de Ñuble» y «Ñuble» no coinciden, y queda cerrado (327-D-REG-6, F93-F-10b) |
| 10 | ¿La **ficha** debe atar rol y tipo, como el listado? | Por ficha la `0083` mira sólo el tipo: en una universidad la abre también una membresía cuyo rol no es el de su tipo (C2) |
| 11 | ¿Qué se hace con **`need.visibility`**, que no gobierna nada? | Nada |
| 12 | **Declarar la región de las organizaciones** antes de aplicar la `0093` donde falte: quién y cuándo | La consulta de `docs/operaciones/` dice cuáles. En la copia de producción del 01-10 no falta ninguna; en el seed de desarrollo, todas |

## Orden de despliegue, cuando se autorice

1. **La `0093` puede ir sola y primero.** No depende de la `0092`, del API ni de
   la web. Antes: la consulta de región sin declarar (sólo lectura) y el ensayo
   sobre copia del runbook.
2. **El API de esta rama** sobre una base sin la `0092` no entrega nada ajeno en
   el listado: el alcance que declara no lo conoce ninguna política.
3. **La `0092` no se aplica** mientras figure en `RETENIDAS.txt`. Se libera en el
   commit que integra la web de #329.

## Cómo se deshace

Con migraciones nuevas, nunca editando las selladas. No hay datos que deshacer.

- **El listado (`0092`):**

  ```sql
  DROP POLICY IF EXISTS need_convertida_la_lee_la_universidad_de_su_region ON need;
  DROP FUNCTION IF EXISTS vt_empresas_cuya_necesidad_convertida_lee(text);
  ```

  El API deja entonces de traer ajenas en el listado sin tocar una línea. Los dos
  campos pueden quedarse en el listado: para la dueña dicen la verdad, todas las
  filas son suyas (A4c).
- **La ficha (`0093`):** devolver `vt_empresas_que_lee_la_universidad()` al cuerpo
  de la `0083` y retirar `vt_misma_region_declarada`; las dos sentencias están
  escritas en la cabecera de la `0093`.
- **La retención:** retirar la línea de `RETENIDAS.txt`.

## De la historia de la rama

- **La `0092` se selló dos veces.** Sello anterior
  `3c2c491f520f99b36142a72bad16d89e14361d2f`; vigente
  `288977f4cd55ac66c07d1ae6a98b85dcdba33711` (`86bc690a`). Entre los dos blobs
  cambian 8 líneas por 8, todas de comentario: quitando las líneas de
  comentario quedan las mismas 112 de SQL, con el mismo sha256, y la función
  instalada tiene la misma huella antes y después. Se pudo editar porque ninguna
  base tenía la versión anterior.
- **La mezcla con `main` tuvo un conflicto**, `db/migrations/SELLOS.txt`: se
  conservaron las dos líneas, la `0091` antes que la `0092`, cada una con su
  sello. `openapi.yaml` se mezcló solo, con los dos lados enteros (`86ee642e`).
- **El número `0093`** estaba libre en `main`, en `origin/main`, en todas las
  ramas y en todos los árboles de trabajo. Su reserva no constaba escrita en
  `.claude/orquestacion.json` (decía `siguiente_libre: 0093`): la asienta quien
  integra.
- **Dos suites de `main` cambiaron** porque fijaban la regla que se cierra: la
  de la `0083` en SQL y su par por HTTP. Las dos declaran ahora la región de su
  partida.
