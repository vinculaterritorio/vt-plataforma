# #327 — evidencia: criterio → fichero o prueba → resultado → SHA (13-10-2026)

**Escrita y SIN PUBLICAR.** No se comentó en GitHub ni se cerró nada; la issue
sigue abierta. De los seis criterios, **dos no se cumplen como están escritos**
(el 3 y el 4) y aquí se dice por qué. Cada dato lleva su origen: **M**, medido
ejecutando; **L**, leído en el código o en el catálogo.

| | |
|---|---|
| Issue | #327 — «La universidad y el gobierno regional no pueden leer ninguna necesidad ajena: RLS sólo por organización y need.visibility sin uso» (P1, peso L) |
| Rama | `worktree-agent-a84408df3e8805324`. Sin mezclar en `main`, sin empujar |
| Medido sobre | `86ee642e` — la rama con el `main` local (`13ee3d77`) ya mezclado: 78 migraciones. Los commits que añaden este fichero no tocan código; `docs:check` y `check:learning` corrieron con él ya añadido |
| Base | Propia y desechable (`vt_a327*`), construida desde `db/migrations` de la rama con `scripts/migrar.mjs` («78 migración(es) aplicada(s) y registrada(s)») más `db/seed-dev.sql`. Instancia local, PostgreSQL 18.6 en `127.0.0.1:55432`. Nunca `vt`, `vt_dev` ni producción. Borrada al terminar |
| Entorno | `pnpm preflight --gate` en LISTO antes de cada corrida de pruebas. `tsc` corrió con la CPU saturada: es determinista y no depende del reloj |

## Qué se entrega

- **Base.** Migración `0092_la_necesidad_convertida_se_lee_en_su_region.sql`
  (sello `288977f4cd55ac66c07d1ae6a98b85dcdba33711`): una función de regla,
  `vt_empresas_cuya_necesidad_convertida_lee(text)`, y una política `FOR SELECT`
  sobre `need`. Ni tabla ni columna nueva.
- **API.** `GET /needs` trae a la universidad las necesidades `converted` de
  empresas de su misma región. Cada fila dice de quién es (`organizationName`) y
  si es de la organización activa (`ownedByActiveOrganization`).
  `GET /needs/{id}` no cambia: sigue por la regla de la `0083`.
- **Contrato y roles.** `specs/001-vs01/contracts/openapi.yaml` (`listNeeds`,
  `getNeed`, esquema `Need`) y `data/roles.md` §8.6.
- **Pruebas.** `db/tests/cross-tenant.sql` (bloque #327),
  `db/tests/necesidad-convertida-en-su-region.sql`,
  `apps/api/src/necesidad-ajena-invariantes-http.test.ts`,
  `apps/api/src/necesidad-convertida-en-su-region-http.test.ts`, y casos nuevos
  en `common/actor.test.ts` y `modules/needs/need.service.test.ts`.

Decisiones que mandan: I-4 (rol y tipo atados), I-8 e I-12 (quien lee no
escribe), e I-5 e I-6, **ratificadas** por el dueño el 13-10-2026
(`gobernanza/DECISIONES_DUENO_2026-10-13.md`, D-13.1). La región sin declarar
quedó sin decisión y cerrada por defecto (D-13.4).

## Los seis criterios de la issue

Todos los resultados están medidos sobre `86ee642e`. La columna SHA dice qué
commits llevan el cambio.

| # | Criterio (literal) | Fichero o prueba | Resultado | SHA |
|---|---|---|---|---|
| 1 | Política nueva **sólo de lectura** (`FOR SELECT`, sin `WITH CHECK`) sobre `need`, con el alcance que fije #325 (preguntas 1, 2 y 3). La de escritura no se toca: nadie escribe en la fila de otra organización | `db/migrations/0092_…sql`: política `need_convertida_la_lee_la_universidad_de_su_region` y una postcondición que aborta si no es de sólo lectura o si `need_tenant_isolation` cambió. **M** `pg_policy` sobre `need`: 4 políticas, 3 de lectura sin `WITH CHECK`; la única que escribe es la del inquilino (0003). **M** `cross-tenant.sql`: 327-A4 (12 de 12: nadie la modifica, le cambia el estado, se la apropia ni la borra), 327-A5 (12 de 12: nadie crea a nombre de otra), 327-A6, 327-A7. **M** suite propia: 327-A-ESC-1 a 10. **M** HTTP, A3: cada ruta de escritura sobre la ajena responde 403 o 404, estructurar con IA incluido, y nada cambia | **Cumple, con el alcance ratificado.** Las preguntas 1 y 2 de #325 las fijan I-5 e I-6 (desde `converted`; la región). La 3 —quién es gobierno regional— sigue sin respuesta: para él no hay política | `a93fe5b0`, `86bc690a` |
| 2 | `GET /needs` y `GET /needs/{id}` sirven las compartidas a los roles autorizados y distinguen en la respuesta lo propio de lo ajeno | `controllers/needs.controller.ts`, `modules/needs/need.service.ts`, `modules/needs/lectura-de-la-region.ts`. **M** HTTP de región: R1 (la universidad la lista; la fila dice que es ajena y de quién), R2 (filtros y total), R7 (lo que lista lo abre, en sólo lectura), R9 (para la dueña no cambia nada), R5, R6 y D1 a D3 (el total no cuenta más que la página), L1 a L5 (la llave del API). **M** `need.service.test.ts` T8a a T8e; `actor.test.ts` | **Cumple para quien está autorizado hoy:** la universidad con `gestor_institucional`. Dos reservas: la ficha no es de #327, es la regla de la `0083`, que mira sólo el tipo y abre si falta una región (C1, C2: todo lo que se lista se puede abrir, no al revés); y el gobierno regional no recibe nada (criterio 4) | `cb3f8af1`, `a21bb566`, `558ea721`, `0553ac1b` |
| 3 | Una necesidad `private` de otra organización sigue respondiendo el **mismo 404** que una inexistente (S-009) | **M** lectura suelta como `vt_app_runtime` sobre la base de tenants: `need.visibility` vale `private` en 4 de 4, y la Universidad U, con el alcance de región, lee «Necesidad convertida de C [converted, private]». **L** ningún camino del API escribe `need.visibility` (el servicio de necesidades no la escribe; el único `SET visibility` del ciclo es sobre `challenge`) | **NO se cumple como está escrito.** Ver abajo | — |
| 4 | `db/tests/cross-tenant.sql` cubre los dos lados por cada actor: empresa ajena no la ve; universidad y gobierno sí, y sólo dentro del alcance decidido | **M** `cross-tenant.sql`, 59 PASA y 0 FALLA, 53 de #327: empresa ajena no (327-A1, 6 de 6; 327-R2); universidad sí y sólo eso (327-R1: una necesidad ajena, y es ésa; 327-A2 sin alcance, 0; 327-A3 el borrador, 0 con cualquier alcance); organismo del Estado **no** (327-D1); operador no (327-D2) | **NO se cumple como está escrito:** falta «gobierno sí». Ver abajo | `a6e46223`, `a858cda7`, `8a90c9eb` |
| 5 | La lectura de una necesidad ajena no expone datos personales de quien la creó (`data/privacidad.md` §2) | **M** HTTP de invariantes: A4 (la ficha ajena no lleva el id ni el nombre de quien la creó, ni el id de su organización, ni su historial), A4b (ninguna fila del listado lleva una clave que identifique a una persona). **M** HTTP de región: D5 (ni el historial ni las sugerencias), R7 (sin el desafío). **M** suite propia: 327-D-HIJ (ninguna tabla hija se abre con el alcance de región) | **Cumple en lo que #327 añade** (el listado). Reserva sin decidir: por ficha (`0083`, anterior a #327) la universidad recibe el texto original y los documentos, que son texto libre de la empresa (C3) | `5d660dfb`, `cb3f8af1` |
| 6 | Contrato OpenAPI y `data/roles.md` al día | **M** `swagger-cli validate`: válido. **M** `contrato-openapi.test.ts` (router contra contrato, en los dos sentidos): 3 de 3. **M** `openapi-contract-smoke.test.ts`: 216 de 216. **L** `data/roles.md` §8.6: celdas 2, 14, 15, 26 y 27, y las decisiones D-1 a D-7 | **Cumple.** El trinquete de cobertura de respuestas del contrato es NO MEDIDO (sólo se exige con la suite entera); #327 no añade operaciones | `251014ee`, `a21bb566` |

### Por qué el criterio 3 no se cumple como está escrito

El criterio supone que `need.visibility` separa lo que se comparte de lo que no.
No es así, ni antes ni después de #327: la columna nace `private`
(`0002_need_challenge_audit.sql:37`), ninguna de las cuatro políticas de `need`
la nombra (**M**, catálogo) y ningún camino del API la cambia (**L**). **Toda**
necesidad que crea el API es `private`, también la convertida que la universidad
de su región sí lee (qué valores hay en producción: NO MEDIDO). Tomado al pie de
la letra, el criterio prohíbe justo lo que la issue pide.

Lo sustituye la decisión I-5, ratificada (D-13.1): una necesidad ajena se lee
**desde que está `converted` y sólo dentro de la misma región**. Lo que sí se
cumple, y está medido, es la intención del criterio (S-009): toda necesidad
ajena **fuera de ese alcance** responde el mismo 404, con el mismo cuerpo, que
una que no existe.

| Caso fuera del alcance | Prueba (HTTP) |
|---|---|
| Borrador o estructurada, para cada actor | A1; R4 |
| Otra empresa, de la misma región o sin región | A2; R5 |
| Universidad de otra región | R3 |
| Secretaría Técnica (`operador`) | D2 |
| Organismo del Estado | D3 |
| Archivada después de convertirse | D4, D4b |

Qué hacer con `need.visibility` —retirarla, o darle un significado— no se
decidió aquí.

### Por qué el criterio 4 no se cumple como está escrito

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
porque es lo que hay.

Qué haría la base con esa política instalada sí está medido, dentro de una
transacción que se deshace: bloque 327-G de
`db/tests/necesidad-convertida-en-su-region.sql`, 13 de 13. Su último veredicto
(327-G-13) dice lo que la base no distingue: otro organismo del Estado de la
región leería exactamente lo mismo.

## Mediciones sobre `86ee642e`

| Qué | Orden | Resultado |
|---|---|---|
| Sellos | `node scripts/check-migraciones-selladas.mjs` | «78 migraciones selladas y sin cambios.» |
| RLS de las migraciones | `node scripts/check-migraciones-rls.mjs` | «revisadas: 6 · con excepción escrita: 1 · en falta: 0» |
| Entre tenants | `psql … -f - < db/tests/cross-tenant.sql`, juzgada con `node scripts/juzgar-suite-sql.mjs` (base: migraciones + `seed-test-tenants.sql`) | **59 PASA, 0 FALLA** |
| Suite de la `0092` | lo mismo con `db/tests/necesidad-convertida-en-su-region.sql` (base: migraciones + `seed-dev.sql`) | **63 PASA, 0 FALLA** (R 12, D 23, G 13, A 12, C 1, y 2 de condiciones previas) |
| Suite de la `0091`, que trae `main` | lo mismo con `db/tests/m02-quien-edito-por-ultima-vez.sql` | **22 PASA, 0 FALLA** |
| API, enfocadas | `pnpm --dir apps/api exec vitest run` con 13 ficheros y `DATABASE_URL` y `DATABASE_MIGRATION_URL` del proceso apuntando a `vt_a327_app` | **Test Files 13 passed (13) · Tests 490 passed (490)** |
| Contrato | `pnpm dlx @apidevtools/swagger-cli validate specs/001-vs01/contracts/openapi.yaml` | válido |
| Tipos | `pnpm --dir apps/api typecheck` | 0 errores |
| Lint | `pnpm --dir apps/api lint` (`eslint src --max-warnings 2`) | salida 0: 0 errores, 2 avisos, los dos en ficheros que esta rama no toca (`esquema-minimo.test.ts`, `identidad-de-build.ts`) |
| Documentación de arquitectura | `pnpm docs:check` | salida 0: «ESTADO DOCUMENTAL: VERIFIED_AS_IS», 0 fallos duros y 0 avisos; 210 rutas, ninguna fuera del contrato ni sin implementación |
| Protocolo de aprendizaje | `pnpm check:learning` | salida 0: «All validations passed» |

Los 13 ficheros de vitest, por lado:

| Lado | Fichero | Pruebas |
|---|---|---|
| Necesidades (#327) | `common/actor.test.ts` | 8 |
| | `modules/needs/need.service.test.ts` | 33 |
| | `necesidad-ajena-invariantes-http.test.ts` | 10 |
| | `necesidad-convertida-en-su-region-http.test.ts` | 25 |
| Capacidades (#344, de `main`) | `capacidades-http.test.ts` | 46 |
| | `modules/capabilities/capability.service.test.ts` | 68 |
| | `guards/policy.guard.capability.test.ts` | 36 |
| | `common/quien-mantiene-capacidades.test.ts` | 5 |
| Contrato | `contrato-openapi.test.ts` | 3 |
| | `pruebas/contrato.test.ts` | 28 |
| | `openapi-contract-smoke.test.ts` | 216 |
| | `conformidad-contrato-http.test.ts` | 7 |
| | `contrato-identificador-y-sesion.test.ts` | 5 |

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
activada y forzada. La función de la regla es de `vt_migrator`, sin
`SECURITY DEFINER` y `STABLE`.

## Lo NO MEDIDO

- **La suite completa del API y el trinquete de cobertura del contrato.** Las
  490 pruebas de arriba son 13 ficheros; el trinquete sólo se exige en corrida
  completa.
- **`pnpm verify`, `pnpm gate` y `pnpm e2e`** sobre esta rama.
- **El navegador.** Ningún recorrido por rol; la web no es de esta issue (#329).
- **El ensayo de la `0092` sobre una copia de producción** con los propietarios
  de producción (`docs/operaciones/RUNBOOK_MIGRACIONES_PRODUCCION.md`), y
  producción misma: nada se consultó ni se aplicó allí (D-13.5).
- **El `ctype` de producción.** La región se compara con `lower(btrim(…))`; en
  local (`en_US.utf8`) `lower('Ñ')` da «ñ», y con `COLLATE "C"` no baja.
- **El tiempo del listado** después de que la llave pasara a
  `conLecturaDeLaRegion`: son dos idas más a la base por llamada, sólo para la
  universidad. La medida anterior (60.002 necesidades, 23,9 ms la página) es de
  antes de ese cambio.

## Decisiones del dueño que faltan

Ninguna se tomó aquí. En cada una el código hace lo más protector. Las siete
primeras están también en `data/roles.md` §8.6 (D-1 a D-7).

| # | Decisión | Qué hace hoy el código |
|---|---|---|
| 1 | Si una organización, o las dos, **no declaran región**, ¿la necesidad ajena se ve? (D-13.4: sin decisión) | No se lista. **La `0083` sí la abre por ficha** en ese mismo caso: las dos reglas difieren y la `0083` no se tocó |
| 2 | **Quién es «gobierno regional»** en la base | Nadie lee: ni política instalada ni alcance declarado. `esGobiernoRegional` (`apps/api/src/common/actor.ts`) existe y no lo llama ningún código del API |
| 3 | ¿Entra la **Secretaría Técnica** (`operador`)? | No. Sigue leyendo sólo con envío vigente (`0081`, `0082`) |
| 4 | ¿Qué **tablas hijas** se abren? | Ninguna con el alcance de región |
| 5 | ¿Qué **campos** viajan en una lectura ajena? En concreto, el **texto original** y los **documentos** | El listado no lleva el texto original para nadie. Por ficha (`0083`) la universidad recibe los dos, como antes de #327 |
| 6 | ¿Qué **estados posteriores** a `converted` cuentan? | Sólo `converted`: archivada, deja de leerse |
| 7 | ¿Se comparten las convertidas cuya **dueña no es una empresa**? | No |
| 8 | ¿La región se compara por el **texto libre** de `organization.region` o por el catálogo (`comuna_cut`, `organization_cobertura`)? | Por el texto: «Región de Ñuble» y «Ñuble» no coinciden, y queda cerrado (327-D-REG-6) |
| 9 | ¿La **ficha** debe atar rol y tipo, como el listado? | Por ficha la `0083` mira sólo el tipo: en una universidad la abre también una membresía cuyo rol no es el de su tipo (C2) |
| 10 | ¿Qué se hace con **`need.visibility`**, que no gobierna nada? | Nada |

## Condición de despliegue

**El API de esta rama no se despliega sobre una base con la `0092` sin la web de
#329.**

- La `0092` sola es inerte: sin el API nuevo nadie declara `vt.alcance = 'region'`
  y la política no devuelve nada. El API nuevo sobre una base sin la `0092`
  tampoco cambia nada. Las dos juntas hacen que `GET /needs` entregue a la
  universidad necesidades de otras organizaciones.
- La web de hoy no las distinguiría. **L**: `apps/web/src/components/NeedsList.tsx`
  no usa `ownedByActiveOrganization` ni `organizationName`, y el rótulo de
  «Quién puede verlo» de cada fila (`apps/web/src/services/labels.ts:122-139`)
  empieza por «Tu organización». La universidad vería las ajenas mezcladas con
  las propias y rotuladas como suyas. Leído en el código; no medido en navegador.
- Qué necesita #329 del contrato: `ownedByActiveOrganization` (falso en la
  ajena) y `organizationName` (de quién es), en cada fila de `GET /needs`. El
  listado nunca lleva `originalText`. Sobre la ajena, toda ruta de escritura
  responde 403 o 404.
- No hay autorización para empujar, desplegar ni migrar (D-13.5).

## Cómo se deshace

Con una migración nueva, en este orden (la política depende de la función). No
hay datos que deshacer:

```sql
DROP POLICY IF EXISTS need_convertida_la_lee_la_universidad_de_su_region ON need;
DROP FUNCTION IF EXISTS vt_empresas_cuya_necesidad_convertida_lee(text);
```

El API deja entonces de traer ajenas en el listado sin tocar una línea. Los dos
campos pueden quedarse en el listado: para la dueña dicen la verdad, todas las
filas son suyas (A4c).

## Dos cosas de la historia de la rama

- **La `0092` se selló dos veces.** Sello anterior
  `3c2c491f520f99b36142a72bad16d89e14361d2f`; vigente
  `288977f4cd55ac66c07d1ae6a98b85dcdba33711` (`86bc690a`). Entre los dos blobs
  cambian 8 líneas por 8, todas de comentario: quitando las líneas de
  comentario quedan las mismas 112 de SQL, con el mismo sha256, y la función
  instalada tiene la misma huella antes y después. Se pudo editar porque ninguna
  base tenía la versión anterior: la `0092` sólo existe en esta rama, y de las
  23 bases de la instancia local ninguna tiene su recibo ni su función.
- **La mezcla con `main` tuvo un conflicto**, `db/migrations/SELLOS.txt`: se
  conservaron las dos líneas, la `0091` antes que la `0092`, cada una con su
  sello. `openapi.yaml` se mezcló solo, con los dos lados enteros (`86ee642e`).
