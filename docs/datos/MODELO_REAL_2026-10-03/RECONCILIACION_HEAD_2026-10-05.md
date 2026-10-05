# Reconciliación de B-01…B-10 contra HEAD (#306)

| | |
|---|---|
| Fecha | 05-10-2026 |
| HEAD medido | `main` en `93d44b039e885fca0f1913ad722523120059b948` (`93d44b0`) |
| Base medida | `vt_reconc_306`, creada vacía, con **71 de 71** migraciones de `db/migrations` aplicadas en orden de nombre (PostgreSQL local, contenedor `vt_postgres`). Borrada al terminar |
| Corte que se reconcilia | Auditoría del 03-10-2026 (#298): `RECIBO.md` declara «`main` en `e0afd12`», 67 de 67 migraciones. El commit que la contiene es `1d6bb1c`, hijo directo de `e0afd12`; los dos tienen las mismas 67 |
| Alcance | **Catálogo completo y validación selectiva de invariantes de la necesidad.** No es una validación integral del comportamiento de las 73 tablas, ni de HTTP, ni de producción |

Este documento **no sustituye** al corte del 03-10: `VEREDICTO.md`, `BRECHAS.md`, `RECIBO.md`, `consultas.sql`, `experimentos.sql` y sus dos salidas quedan como estaban. Aquí se dice dónde está **hoy** cada brecha. Que una brecha tenga issue no la da por resuelta: la columna «dónde vive» es un puntero, no un estado.

Nada de esto contesta P-05, P-31 ni P-32. Las clasificaciones dicen qué hace el motor y qué hace el API; quién debe poder ver o escribir qué es del dueño.

## Cómo se midió

```bash
D=docs/datos/MODELO_REAL_2026-10-03
# Base desechable: los pasos de construir-base.sh con otro nombre de base (el script no se editó).
docker exec -i vt_postgres psql -U postgres -d vt_reconc_306 -X -f - < $D/consultas.sql        # → salida-consultas-HEAD.txt
docker exec -i vt_postgres psql -U postgres -d vt_reconc_306 -X -f - < $D/experimentos.sql     # → salida-experimentos-HEAD.txt, parte 1
docker exec -i vt_postgres psql -U postgres -d vt_reconc_306 -X -f - < $D/experimentos-HEAD.sql # → salida-experimentos-HEAD.txt, parte 2
```

| Fichero | Qué es |
|---|---|
| `salida-consultas-HEAD.txt` | `consultas.sql` tal como está, sobre el HEAD. Las 16 consultas corren sin error |
| `salida-experimentos-HEAD.txt` | Parte 1 (líneas 1–99): `experimentos.sql` tal como está. Parte 2 (líneas 101–226): `experimentos-HEAD.sql` |
| `experimentos-HEAD.sql` | Casos **añadidos** (H0, H1, H4, H5, H8) y catálogo de sólo lectura (R1…R4). Transacción revertida; el control Z del final lee 0 filas en `need`, `organization`, `challenge`, `audit_event` y `file_asset` (salida, línea 225) |

En adelante, «consultas:N» y «experimentos:N» son la línea N de esas dos salidas.

**Los dos ficheros originales corren igual.** Ninguna consulta ni caso dejó de correr por un cambio de esquema. Los 14 resultados de `experimentos.sql` (E0 a E6) son los mismos del 03-10, uno por uno. Un dato de forma: `salida-experimentos.txt` del 03-10 está condensada (una línea por caso) y la orden que `RECIBO.md` documenta produce la salida completa de `psql`; la comparación se hizo caso por caso, no byte a byte.

### Qué entró entre los dos cortes

Cuatro migraciones, las cuatro fechadas el **02-10-2026** en `git log`: son anteriores a la fecha de la auditoría, pero no estaban en el árbol que la auditoría midió (`e0afd12` es del 01-10).

| Migración | Qué hace, en lo que toca a esta carpeta |
|---|---|
| `0079_tablas_de_plataforma_segunda_barrera.sql` | RLS forzada en `security_incident`, `capability_taxonomy` e `indicator_definition`. No toca `need` |
| `0081_admisibilidad_la_revisa_la_secretaria_tecnica.sql` | Lectura entre organizaciones para quien revisa la admisibilidad: políticas nuevas en `challenge`, `need`, `file_asset` y `audit_event`, y un disparador en `challenge` |
| `0082_admisibilidad_solo_lo_enviado.sql` | `challenge.submitted_at`, el CHECK `challenge_envio_sellado`, el disparador `challenge_sella_el_envio`, y endurece las funciones de la 0081 (exigen envío vigente) |
| `0083_la_universidad_lee_la_necesidad_convertida.sql` | Lectura de la necesidad `converted` de una empresa por una universidad, y de sus documentos |

Denominadores de Q01 (consultas:4-16), 03-10 → HEAD: tablas 73 → 73 · columnas 675 → **676** · claves foráneas 159 → 159 · CHECK 209 → **210** · índices 210 → 210 · triggers 11 → **13** · tablas con RLS, todas forzadas 48 → **51** · políticas 65 → **84** · esquemas, 1 (`public`). En `need`: mismas 14 columnas, mismas restricciones e índices, ningún trigger; políticas 1 → **3**.

Commits de código: 108 en `git log 1d6bb1c..HEAD`.

## Resumen

| # | Estado el 03-10 | Estado en HEAD | Clasificación | Dónde vive |
|---|---|---|---|---|
| B-01 | Una sola política en `need`; nadie de fuera la lee | Tres políticas. Dos nuevas, sólo `SELECT` y sólo con alcance declarado: quien revisa (operador) lee la necesidad de un desafío con envío vigente; la universidad lee la `converted` de una empresa. Nadie de fuera escribe; nadie lee borradores; `kind = estado` no lee nada | **CAMBIÓ** (lectura limitada, en el esquema). Lo que falta: **NO DECIDIBLE** sin el dueño | P-32 / #325 (preguntas 1, 2, 3 y 5) · #327 · #328 · P-05 |
| B-02 | CHECK con cuatro estados; el producto escribe uno | Igual: E3a y E3b aceptan; el API sólo escribe `converted` | **SIGUE IGUAL** | Sin issue propia entre las listadas; la roza la pregunta 1 de #325 («¿desde qué estado?») |
| B-03 | `challenge.need_id` simple y sin unicidad | Igual: E1 y E2b aceptan. Medido además `file_asset.need_id` entre organizaciones: acepta (H1a) | **SIGUE IGUAL** en el motor · impedido **SÓLO EN EL API** | #335 |
| B-04 | Cuatro tablas con referencia sin clave foránea | Igual. Son **cinco**: `knowledge_asset` también admite `need` y la auditoría no la contó | **SIGUE IGUAL** (el conteo se corrige, el esquema no cambió) | #335 |
| B-05 | El motor acepta código y texto que se contradicen; el API los mantiene coherentes | Igual en los dos lados: E6 acepta; el API deriva el texto del código, y sigue guardando texto sin código | **SIGUE IGUAL** en el esquema · coherencia **SÓLO EN EL API** · rechazar el texto sin código: **NO DECIDIBLE** | #296 · #320 (D-4, D-5) |
| B-06 | Ninguna columna para rubro | Igual: 0 de 676 columnas | **SIGUE IGUAL** | Sin issue entre las listadas |
| B-07 | Texto original, visibilidad y borrado: sólo los cuida el API | Igual: E3c, E3d y E5a aceptan | **SIGUE IGUAL** en el motor · **SÓLO EN EL API** | #335 |
| B-08 | `organization.ecosystem_id` sin tabla | Igual (H8a, H8b). Nuevo: las políticas de la 0081 y la 0083 acotan por `organization.region`, texto libre, y no por ecosistema | **SIGUE IGUAL** · **NO DECIDIBLE** sin el dueño | #326 · P-31 · #325 (pregunta 2) |
| B-09 | Tres documentos con cifras viejas; `summary.json` al día | En el HEAD confirmado los tres siguen igual y `summary.json` dejó de coincidir | **SIGUE IGUAL**, y se ensanchó | #336, parte A |
| B-10 | 92 de 159 claves sin índice; una tabla sin clave primaria; residuos | Igual: 92 de 159, y lo demás | **SIGUE IGUAL** | #336, parte B · #317 · #320 (D-7) |

Ninguna brecha queda **RESUELTA EN EL ESQUEMA**. Una cambió (B-01); nueve siguen igual.

---

## B-01 · Una necesidad no puede salir de su organización

**03-10.** `need` tenía una política, `organization_id = vt_current_org()`. `BRECHAS.md` concluía que la frase «la universidad estructura la necesidad de la industria» «no tiene camino en los datos».

**HEAD.** Hay un camino de **lectura**, estrecho, y ninguno de escritura. `need` tiene tres políticas (consultas:68-70):

| Política | Orden | Migración:línea |
|---|---|---|
| `need_tenant_isolation` | `ALL` | sin cambio |
| `need_la_lee_quien_revisa_su_desafio` | `SELECT` | `0081_admisibilidad_la_revisa_la_secretaria_tecnica.sql:321`; su función `vt_necesidad_en_revision`, reescrita en `0082_admisibilidad_solo_lo_enviado.sql:282` |
| `need_convertida_la_lee_la_universidad` | `SELECT` | `0083_la_universidad_lee_la_necesidad_convertida.sql:141`; su función `vt_empresas_que_lee_la_universidad`, en `:87` |

Las dos nuevas son permisivas y `FOR SELECT`: el motor las suma a la primera para leer, y no existen para `INSERT`, `UPDATE` ni `DELETE`.

### Quién lee qué, y con qué condiciones

Las dos exigen que la transacción declare `vt.alcance = 'admisibilidad'`. Sin eso sus funciones devuelven una lista vacía.

| Quién lee (inquilino) | Qué lee | Condiciones, todas a la vez |
|---|---|---|
| Organización `kind = 'operador'` (0081 la llama decisión interina, a ratificar) | La necesidad **de origen** de un desafío | Hay un desafío con `need_id` de esa necesidad, de la misma organización que la necesidad, con `status <> 'draft'` y `submitted_at` no nulo · la dueña es otra organización · si las dos declaran `organization.region`, coinciden (sin mayúsculas ni espacios) |
| Organización `kind = 'universidad'` (0083 la llama decisión del dueño del 02-10) | La necesidad en `status = 'converted'` | La dueña es `kind = 'empresa'` · es otra organización · misma regla de región |

En el API el alcance lo declara una sola lectura de necesidades, `obtenerNecesidadParaLeer` (`apps/api/src/modules/needs/need.service.ts:529`), que usa la ruta de leer una necesidad por id (`apps/api/src/controllers/needs.controller.ts:392`), y las dos de documentos de una necesidad, listar y descargar (`apps/api/src/controllers/documents.controller.ts:173` y `:191`). El listado, la búsqueda, la exportación y los indicadores usan `withTenantContext` y no declaran alcance.

### Evidencia, por los dos lados (experimentos-HEAD.sql, bloque H0)

Lo que **sí** se abre:

| Caso | Resultado | Línea |
|---|---|---|
| H0.2a universidad, con alcance, lee la `converted` de la empresa con el desafío en borrador | 1 fila | experimentos:110 |
| H0.2b lo mismo con el desafío ya enviado | 1 fila | experimentos:111 |
| H0.2g lee el documento de esa necesidad | 1 fila | experimentos:116 |
| H0.6a operador, con alcance, lee la necesidad de un desafío enviado | 1 fila | experimentos:137 |
| H0.7b universidad de la misma región que la empresa | 1 fila | experimentos:150 |

Lo que **no** se abre:

| Caso | Resultado | Línea |
|---|---|---|
| H0.1 universidad **sin** alcance declarado | 0 filas | experimentos:107 |
| H0.2c, d, e universidad lee la `draft`, la `structured`, la `archived` | 0 filas cada una | experimentos:112-114 |
| H0.2f universidad lee la `converted` de **otra universidad** | 0 filas | experimentos:115 |
| H0.2h documento de la necesidad en borrador | 0 filas | experimentos:117 |
| H0.2i universidad lee los desafíos de la empresa, borrador o enviado | 0 filas | experimentos:118 |
| H0.3a, b universidad hace `UPDATE` sobre la necesidad que sí lee (título; estado) | 0 filas tocadas | experimentos:120-121 |
| H0.3c `DELETE` de esa necesidad | 0 filas tocadas | experimentos:122 |
| H0.3d `INSERT` de una necesidad a nombre de la empresa | RECHAZA, 42501 | experimentos:123 |
| H0.3e, f escribe en la bitácora o en el origen de campos de la empresa | RECHAZA, 42501 | experimentos:124-125 |
| H0.3g lee la bitácora de la empresa | 0 filas | experimentos:126 |
| H0.4a, b **otra empresa**, con y sin alcance | 0 filas | experimentos:129, 131 |
| H0.5 organización `kind = 'estado'`, con alcance | 0 filas | experimentos:134 |
| H0.6b, c operador lee la `converted` con desafío en borrador, y la `draft` | 0 filas | experimentos:138-139 |
| H0.6d operador hace `UPDATE` sobre la necesidad que sí lee | 0 filas tocadas | experimentos:140 |
| H0.6e operador sin alcance | 0 filas | experimentos:142 |
| H0.7a universidad de otra región, con las dos regiones declaradas | 0 filas | experimentos:148 |
| H0.8b tras todos los intentos, la necesidad conserva título y estado | 1 fila | experimentos:154 |

El control E0 del original sigue dando 0 (experimentos:18) porque su necesidad está en `draft` y no declara alcance: el caso original no ejerce ninguna de las dos políticas nuevas, y por eso hacía falta H0.

Lo fijan dos suites que **no se corrieron aquí**: `db/tests/m03-admisibilidad-entre-organizaciones.sql` (ADM-15 en adelante, para la 0083) y `apps/api/src/m03-admisibilidad-entre-organizaciones-http.test.ts` (`:319` lectura, `:396` «la universidad NO ESCRIBE»).

### Lo que no cambió

- **Escritura de la universidad sobre la necesidad ajena: no existe.** Ni en el motor (H0.3) ni en el API: las rutas que escriben usan `obtenerNecesidad`, bajo `withTenantContext`. «La universidad estructura la necesidad de la industria» sigue sin camino.
- **Lectura de borradores: no existe** para nadie de fuera.
- **Lectura por el gobierno regional:** una organización `kind = 'estado'` no lee ninguna necesidad ajena (H0.5). Una `kind = 'operador'` lee sólo la de un desafío con envío vigente. Cuál de los dos es «gobierno regional» es la pregunta 3 de #325.
- **`need.visibility` sigue sin gobernar nada.** Ninguna política de `need` ni de `challenge` la lee; de las siete tablas con esa columna, las mismas cuatro del 03-10 tienen política que la usa. Con `visibility = 'ecosystem'` puesta a mano, ni otra empresa ni la universidad leen el borrador (H8d, H8e; experimentos:181, 183). Ninguna sentencia del API escribe esa columna en `need`.
- **No hay tabla que relacione una necesidad con otra organización** (Q06, consultas:76-81: las mismas seis aristas).

### Dónde vive, y cómo se relacionan las preguntas

- **P-05** (`gobernanza/PREGUNTAS_ABIERTAS.md:11`) pregunta por «Compartible con Secretaría Técnica» en WF-05: si se retira de VS-01 o se adelanta la policy. La 0081 implementa una lectura para el operador que su propio encabezado declara **interina, a ratificar**. P-05 sigue abierta; este documento no la da por contestada.
- **P-32 / #325** (`gobernanza/PREGUNTAS_ABIERTAS.md:36`) lleva el alcance de lectura y escritura de universidad y gobierno regional: qué necesidades se ven y desde qué estado (1), hasta dónde (2), quién es «gobierno regional» (3), si la universidad además estructura (5).
- **#327** y **#328** son la construcción, bloqueadas por #325.

**Dato para quien lleve esas issues.** #325 y #327 dicen estar medidas contra `1d6bb1c`, que no contenía la 0081 ni la 0083. Dos frases suyas no describen el HEAD: «`need` tiene una sola regla RLS […] Ninguna migración posterior añade otra» (#327) y «hoy se cumple sólo "la empresa crea necesidades"» (#325). En HEAD la universidad ya lee un subconjunto —lo convertido, de una empresa, por id—, por una migración que se declara decisión del dueño del 02-10. Si la regla del 05-10 confirma, ensancha o reemplaza ese subconjunto es parte de la pregunta 1 de #325: no se resuelve aquí.

**Clasificación: CAMBIÓ.** Lo abierto está en el esquema, con el API declarando el alcance. Lo que queda de la brecha es **NO DECIDIBLE** sin el dueño.

## B-02 · El ciclo de la necesidad tiene cuatro estados y usa dos

**HEAD.** El CHECK admite los mismos cuatro (consultas:39, 344). `need` no tiene triggers (Q05 no lista ninguno; R3, experimentos:215). El motor sigue aceptando una necesidad que nace `converted` sin desafío (E3a, experimentos:52) y que una convertida vuelva a `draft` (E3b, experimentos:57).

En el API, la única sentencia que escribe `need.status` es la conversión (`apps/api/src/modules/needs/need.service.ts:696`); `structured` y `archived` siguen sin escritor. El guardado rechaza una necesidad `converted` o `archived` (`need.service.ts:570` y `:588`); ese control ya estaba en `e0afd12`.

Un efecto nuevo de B-01 sobre esta brecha: `converted` es ahora el estado que abre la lectura a la universidad, y el motor acepta fijarlo sin que exista desafío (E3a). El API no ofrece ese camino.

**Clasificación: SIGUE IGUAL.**

## B-03 · El vínculo necesidad → desafío no lleva el tenant ni es único

Qué acepta hoy el motor:

| Caso | Resultado | Línea |
|---|---|---|
| E1 / H1b desafío de B con `need_id` de A | ACEPTA | experimentos:24, 158 |
| E2b segundo desafío para la misma necesidad | ACEPTA | experimentos:46 |
| **H1a** documento (`file_asset`) de B con `need_id` de A — `RECIBO.md` lo dejó sin ejecutar | ACEPTA | experimentos:157 |
| E1c sugerencia de IA de B sobre la necesidad de A (clave compuesta) | RECHAZA, 23503 | experimentos:30 |

Formas de las tres claves que llegan a `need` (R1, experimentos:186-188; Q12, consultas:184-187): `challenge_need_id_fkey` simple, `file_asset_need_id_fkey` simple, `ai_suggestion_need_fk` compuesta. De las 25 claves entre tablas con `organization_id`, 6 compuestas y 19 simples, como el 03-10.

En el API: la conversión lee la necesidad bajo RLS con `FOR UPDATE` y rechaza la ya convertida (`need.service.ts:685` y `:687`); la creación directa fija `need_id` en `NULL` (`apps/api/src/modules/challenges/challenge.service.ts:107-108`).

Dos cosas nuevas alrededor, que no cierran la brecha:

- El disparador `challenge_quien_revisa_solo_decide` impide que **quien revisa desde otra organización** cambie `need_id` (`0081_…:283`). A la dueña no le aplica.
- Un desafío de B que apunte a la necesidad de A **no** abre esa necesidad a quien revisa: `vt_necesidad_en_revision` exige que el desafío sea de la misma organización que la necesidad (`0082_…:289-290`).

**Clasificación: SIGUE IGUAL** en el motor; impedido **SÓLO EN EL API**. Sin prueba HTTP localizada que ataque el vínculo cruzado: **no medido**.

## B-04 · La historia de la necesidad cuelga de referencias sin clave foránea

`BRECHAS.md` contó cuatro tablas. Son **cinco**: `knowledge_asset (source_type, source_id)` admite `'need'` en su CHECK. El patrón de Q10 busca los prefijos `subject`, `entity`, `target`, `owner` y `object`, no `source`; la columna sí aparecía en Q09 el 03-10 (consultas:115 hoy). No es un cambio de esquema: es una omisión del conteo.

### Toda referencia a `need` — insumo de #335

Fuentes: Q06, Q09, Q10, y R1…R4 de `experimentos-HEAD.sql` (experimentos:184-221). «Append-only» se lee de los privilegios de `vt_app_runtime` (R3): no hay triggers ni reglas que lo impongan en estas tablas.

| Tabla | Columna(s) | ¿Clave foránea a `need`? | ¿Polimórfica? | Tipo acotado por CHECK | Nulable | Privilegios del runtime | Qué acepta el motor |
|---|---|---|---|---|---|---|---|
| `ai_suggestion` | `need_id`, `organization_id` | Sí, compuesta, `ON DELETE CASCADE` | No | — | No | SELECT, INSERT, UPDATE, DELETE | Rechaza necesidad de otra organización (E1c) |
| `challenge` | `need_id` | Sí, simple | No | — | Sí | SELECT, INSERT, UPDATE, DELETE | Necesidad de otra organización (E1); dos por necesidad (E2b) |
| `file_asset` | `need_id` | Sí, simple | No | — | Sí; o `need_id` o el par, nunca los dos (`file_asset_un_solo_dueno`) | SELECT, INSERT — **append-only** | Necesidad de otra organización (H1a); rechaza una inexistente (H4i) |
| `file_asset` | `subject_type`, `subject_id` | No | Sí | Sí; **no** admite `need` | Sí | ídem | Rechaza `subject_type = 'need'` (H4j): la necesidad sólo entra por `need_id` |
| `audit_event` | `subject_type`, `subject_id` | **No** | Sí | **No**: cualquier texto | Sí | SELECT, INSERT — **append-only** | Necesidad inexistente (E4a, H4a); un tipo que no es ninguna tabla (H4b) |
| `ai_interaction` | `subject_type`, `subject_id` | **No** | Sí | **No**: cualquier texto (`subject_type` es NOT NULL) | `subject_id` sí | SELECT, INSERT — **append-only** | Necesidad inexistente (H4e); un tipo que no es ninguna tabla (H4f) |
| `field_origin` | `subject_type`, `subject_id` | **No** | Sí | Sí: `need`, `challenge` | No; forman parte de la clave primaria | SELECT, INSERT, UPDATE — no append-only | Necesidad inexistente (E4b, H4c); rechaza otro tipo (H4d) |
| `meeting` | `subject_type`, `subject_id` | **No** | Sí | Sí: `need`, `challenge`, `project` | Sí, los dos a la vez | SELECT, INSERT, UPDATE — no append-only | Necesidad inexistente (H4g) |
| `knowledge_asset` | `source_type`, `source_id` | **No** | Sí | Sí: `project`, `challenge`, `need`, `meeting`, `externo` | Sí, los dos a la vez | SELECT, INSERT; UPDATE sólo de 11 columnas, que **no** incluyen `source_type` ni `source_id` — la procedencia es de sólo alta | Necesidad inexistente (H4h) |
| `meeting_participant`, `meeting_agreement`, `meeting_minutes` | — | Indirecta: cuelgan de `meeting` por clave foránea | No | — | — | las dos primeras con UPDATE; `meeting_minutes` SELECT, INSERT — **append-only** | No nombran la necesidad; heredan la referencia de `meeting` |
| `audit_event.detail`, `idempotency_record.response_body`, `privacy_request.detalle` | `jsonb` | No | — | — | — | — | Un id de necesidad dentro del documento no lo ve el catálogo. **No medido** qué claves escribe el API ahí |

Lo que escribe el API con `subject_type = 'need'`: la bitácora (`need.service.ts:292`, `:675`, `:698`), el origen de campos (`apps/api/src/modules/needs/origen-del-dato.ts:82`), el uso de IA (`apps/api/src/modules/ai/usage.service.ts:57`) y las reuniones, que sacan la tabla de un mapa cerrado (`apps/api/src/modules/meetings/meeting.service.ts:64` y `:204`). Si `knowledge_asset` comprueba que la necesidad de procedencia existe: **no medido**.

Sin cambio: `vt_app_runtime` conserva `DELETE` sobre `need` (consultas:71).

**Clasificación: SIGUE IGUAL.**

## B-05 · El territorio admite texto y código que se contradicen

**En la base** nada cambió desde el 03-10: ninguna de las cuatro migraciones toca `need.commune_cut` ni `need.territory`. Qué impone y qué no:

| Caso | Resultado | Línea |
|---|---|---|
| H5a `commune_cut` con un código que no está en el catálogo | RECHAZA, 23503 (`need_commune_cut_fkey`) | experimentos:172 |
| E6 / H5b código de una comuna y texto de otra | ACEPTA | experimentos:95, 173 |
| H5c texto libre y código nulo | ACEPTA | experimentos:174 |
| H5d código válido y texto nulo | ACEPTA | experimentos:175 |

La única restricción es la clave foránea al catálogo (consultas:41). No hay CHECK, columna generada ni trigger que derive `territory` de `commune_cut`. `need.commune_cut` sigue sin índice (consultas:210).

**En el API** la coherencia existe y ya existía en `e0afd12`; el trabajo de #296 entró el 01-10, antes del corte:

- Con código, el texto se **deriva** del catálogo y el que mande el cliente se descarta: al crear (`need.service.ts:286-287`) y al guardar (`:626-629`).
- Si llega sólo un texto distinto sobre una necesidad con código, el código se suelta (`:641`).
- Las lecturas no confían en el texto guardado: unen el catálogo en cada consulta (`:234-235`).
- **Sigue aceptando `territory` en texto libre sin código** (`:185-186`, `:634-636`; prueba `apps/api/src/boundary.test.ts:268`). El propio fichero dice que rechazarlo «es una decisión de producto» (`:245`).

Lo que cambió en el API desde el corte es de lectura: el listado filtra por código de comuna y distingue las necesidades con comuna, con sólo texto y sin territorio (`:331-333`, `:394-400`).

**Dónde vive.** `BRECHAS.md` remite la conciliación de las filas anteriores a #297; hoy #297 trata de otra cosa (inventario de datos fijos y simulados). La conciliación está en #296 y en #320: **D-4** (en producción, 12 de 13 necesidades con texto libre no casan con ninguna comuna; lo dice la issue, no esta corrida) y **D-5** (si el API rechaza el texto sin código).

**Clasificación: SIGUE IGUAL** en el esquema; coherencia **SÓLO EN EL API**; el rechazo del texto sin código, **NO DECIDIBLE** sin D-5.

## B-06 · No hay dónde guardar el rubro

Ninguna de las 676 columnas se llama rubro, sector, área, categoría, contacto, industria ni giro (consulta al catálogo de esta corrida, sin bloque propio en las salidas). La columna que entró es `challenge.submitted_at`.

**Clasificación: SIGUE IGUAL.** Sin issue entre las listadas; una búsqueda de «rubro» en las issues del repositorio no devolvió ninguna.

## B-07 · Tres invariantes de la necesidad viven sólo en el API

| Caso | Resultado | Línea |
|---|---|---|
| E3c `original_text` se sobrescribe | ACEPTA | experimentos:62 |
| E3d `visibility` pasa a `public` por UPDATE | ACEPTA | experimentos:67 |
| H8c `visibility` pasa a `ecosystem` por UPDATE | ACEPTA | experimentos:179 |
| E5a borrar una necesidad sin hijas | ACEPTA | experimentos:84 |
| E5b borrar la que tiene desafíos | RECHAZA, 23503 | experimentos:89 |

`need` sigue sin triggers; `updated_at` y `version` los mantiene el servicio (`need.service.ts:659`). Desde #316 la versión va además en el `WHERE` del `UPDATE` (`:656`): es del API, no del motor.

**Clasificación: SIGUE IGUAL** en el motor; **SÓLO EN EL API**.

## B-08 · «Ecosistema» es un valor de visibilidad sin entidad detrás

- No existe la tabla (H8a, experimentos:177). `organization.ecosystem_id` sigue siendo un `uuid` sin clave foránea (consultas:117) y acepta un valor que no nombra nada (H8b, experimentos:178).
- `ecosystem` sigue siendo un valor válido de `need.visibility` (consultas:40) y publicar un desafío lo fija (`challenge.service.ts:585`).
- **Nuevo.** La 0081 lo deja escrito: «NO se inventa la entidad "ecosistema"» (`0081_…:34`). En su lugar, las dos funciones que abren lectura acotan por `organization.region`, texto libre y nulable, y sólo cuando las dos organizaciones la declaran (`0081_…:117-119`, `0083_…:100-102`; H0.7a y H0.7b). Con las dos nulas, que según esas migraciones es el estado del piloto, la lectura no tiene límite territorial. Es un sustituto de hecho de «mismo ecosistema», no la entidad.
- `challenge` tiene tres políticas (inquilino, y lectura y decisión de quien revisa) y ninguna lee `visibility`. Cómo lee un desafío publicado una organización que no lo revisa sigue **no medido**.

**Clasificación: SIGUE IGUAL.** Vive en #326 (bloqueada por la pregunta 2 de #325) y en P-31. **NO DECIDIBLE** sin el dueño.

## B-09 · Tres documentos describen un modelo que ya no es el real

Medido sobre el **HEAD confirmado** (`git show HEAD:…`), no sobre el árbol de trabajo:

| Documento, en `93d44b0` | Dice | Catálogo de HEAD (Q01, Q02) |
|---|---|---|
| `docs/architecture/04-data-atlas.md`, «CUENTA» (fechada 23-09) | 670 columnas, 155 claves foráneas, 205 CHECK, 47 tablas con RLS | 676, 159, 210 y 51 |
| `docs/architecture/03-domain-model.md` | `need` tiene 13 columnas | 14 |
| `docs/architecture/generated/summary.json` | 675 columnas, 209 CHECK, 11 triggers | 676, 210 y 13 |
| `data/modelo-logico.md` | Sigue marcado STALE (8 entidades) | 73 tablas |

El 03-10 `summary.json` coincidía con el catálogo; en el HEAD confirmado ya no, porque entraron cuatro migraciones y no se regeneró.

Hay cambios **sin confirmar** de otra sesión sobre `docs/architecture/` (parte A de #336, en curso). No se evaluaron ni se tocaron: no están en el HEAD.

**Clasificación: SIGUE IGUAL** en el HEAD confirmado, y se ensanchó.

## B-10 · Higiene

- 92 de 159 claves foráneas sin índice que empiece por sus columnas (Q13, consultas:205 en adelante): la misma cifra. Entre ellas `need.commune_cut` y `need.created_by`.
- `organization_cobertura` sin clave primaria (consultas:329).
- `session.organization_id` y `session.membership_id` sin clave foránea (consultas:119-120).
- `membership.role` con dos CHECK equivalentes, `check_role_canonical` y `membership_role_check` (consulta al catálogo de esta corrida).
- Tres tablas sin ninguna clave foránea: `auth_transaction`, `rate_limit_counter`, `schema_migration` (consultas:330-332).

**Clasificación: SIGUE IGUAL.** Vive en #336 parte B (diagnóstico, sin instalar índices), #317 y #320 D-7 (el CHECK duplicado).

---

## Mapa: dónde vive hoy cada brecha

| Brecha | Issue | Pregunta o decisión del dueño |
|---|---|---|
| B-01 | #327 (lectura), #328 (cambiar la visibilidad) — bloqueadas | P-32 / #325, preguntas 1, 2, 3 y 5 · P-05 (visibilidad de la Secretaría Técnica) |
| B-02 | sin issue propia entre las listadas | #325, pregunta 1 |
| B-03 | #335 | — |
| B-04 | #335 | — (retención de la historia: la plantea #335) |
| B-05 | #296 | #320: D-4 y D-5 |
| B-06 | sin issue entre las listadas | — |
| B-07 | #335 | — |
| B-08 | #326 — bloqueada | #325, pregunta 2 · P-31 |
| B-09 | #336, parte A | — |
| B-10 | #336, parte B · #317 | #320: D-7 |

#297, que `BRECHAS.md` cita para B-05, no lleva hoy la conciliación de territorio.

## NO MEDIDO

- **Producción.** Ni esquema ni datos. Si la 0079, la 0081, la 0082 y la 0083 están aplicadas allá no se comprobó aquí.
- **HTTP.** Ninguna ruta se atacó. Lo que se dice del API sale de leer el código en `93d44b0` y de localizar pruebas, no de correrlas. No se corrió `pnpm verify`, `pnpm gate`, `pnpm e2e`, la suite del API ni las suites SQL de `db/tests`: otra sesión tenía el candado.
- **Las bases locales `vt`, `vt_dev` y `vt_e2e`.** No se leyeron. Las cifras de datos del 03-10 (28 necesidades, todas `draft`, 0 con `commune_cut`) no se repitieron; tampoco que el catálogo de `vt` coincida hoy con la base limpia.
- **`MER_REAL.md` y `MR_REAL.md` contra HEAD.** `generar.mjs` no se corrió: sobrescribiría el corte del 03-10. Las fichas de esos dos ficheros son de 67 migraciones.
- **Comportamiento de las 73 tablas.** Sólo `need` y lo que la nombra. Los clústeres de formación, prácticas, financiamiento, conocimiento e indicadores siguen sin dictamen.
- **La 0079** más allá de su efecto en los denominadores.
- **Escritura de quien revisa sobre el desafío** (las políticas y el disparador de `challenge` de la 0081 y la 0082): fuera de las diez brechas.
- **Cómo lee un desafío publicado una organización que no lo revisa** (B-08).
- **Qué ids de necesidad lleva `audit_event.detail`** y las otras dos columnas `jsonb`.
- **Si `knowledge_asset` valida en el API** que la procedencia `need` exista.
- **Rendimiento.** Ningún plan de consulta; las 92 claves sin índice son un dato de catálogo.
- **`definicion/`** no se recorrió.
- **Búsqueda de issues.** Para B-02 y B-06 se miraron las issues listadas en el encargo y dos búsquedas por texto; no es un recorrido de las issues del repositorio.
