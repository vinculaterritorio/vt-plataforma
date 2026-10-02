# Brechas del modelo de datos real — con evidencia y severidad (#298)

Base medida: `vt` local (contenedor `vt_postgres`, 127.0.0.1:55432, PostgreSQL 18.6), sólo lectura, el 02-10-2026 a las 11:20. Producción **no** se consultó. `Qnn` remite a [`consultas.sql`](consultas.sql) y su salida guardada en [`consultas.salida.txt`](consultas.salida.txt). Aquí no se arregla nada: cada brecha dice qué pasa, qué lo prueba y qué le hace a las cifras.

**Severidad:** ALTA = impide confiar en una cifra que el producto ya muestra o promete · MEDIA = la cifra es correcta hoy porque el código lo cuida, no porque el modelo lo obligue, o falta el dato para una pregunta declarada · BAJA = higiene; no altera ninguna cifra.

| ID | Brecha | Severidad | Issue |
|---|---|---|---|
| BR-01 | El territorio de la necesidad admite texto sin comuna y una sola comuna | ALTA | #296 |
| BR-02 | La visibilidad de necesidad y desafío no impone nada; la vinculación ocurre dentro de una sola organización | ALTA | sin issue |
| BR-03 | «Ecosistema» no es una entidad | ALTA | sin issue |
| BR-04 | 17 claves simples entre tablas con organización: nada obliga a que madre e hija sean del mismo inquilino | MEDIA | sin issue |
| BR-05 | 9 referencias por par tipo/id sin integridad; 2 de ellas sin lista de tipos | MEDIA | sin issue |
| BR-06 | El ciclo de vida de la necesidad no está en el modelo | MEDIA | sin issue |
| BR-07 | La necesidad no se clasifica ni se ata a una unidad | MEDIA | sin issue |
| BR-08 | Las sugerencias emitidas no tienen registro duradero | MEDIA | #283 (decisión) |
| BR-09 | No hay capa analítica: los indicadores se calculan al vuelo sobre las tablas operacionales | MEDIA | sin issue |
| BR-10 | Tablas sin segunda barrera en la base | MEDIA | #300 (decisión); `membership_pendiente`, sin issue |
| BR-11 | Higiene: una tabla de legado, tres objetos sin uso, restricción duplicada, tabla sin clave primaria | BAJA | #317 en parte |
| BR-12 | 92 de 159 claves foráneas sin índice que las cubra | BAJA | sin issue |
| BR-13 | `updated_at` sin trigger en 20 tablas; bloqueo optimista sólo en 2 | BAJA | sin issue |
| BR-14 | Dos vocabularios de visibilidad | BAJA | sin issue |
| BR-15 | El modelo declarado va por detrás del real | BAJA | sin issue (DD-002 abierto) |

---

## BR-01 · El territorio de la necesidad admite texto sin comuna y una sola comuna — ALTA · #296

**Qué pasa.** `need` tiene dos columnas de territorio: `commune_cut` (clave a `comuna`, **nulable**, `ON DELETE SET NULL`) y `territory` (texto, nulable, sin CHECK). El API escribe el código cuando recibe `communeCut`, pero **sigue aceptando `territory` solo**, sin comuna (`apps/api/src/modules/needs/need.service.ts:184-185` lo declara y `:507-509` lo hace). El indicador territorial agrupa por nombre de comuna y, si no hay, por el texto tal cual (`apps/api/src/modules/analytics/snapshot.service.ts:360-363`).

**Evidencia.**
- Q11: de 10 necesidades, 3 con CUT, 0 con texto sin CUT, **7 sin territorio alguno**. En esta base no queda texto libre (la conciliación de #296 ya se aplicó en local), así que la dispersión no se puede mostrar aquí: Q12 y Q13 salen vacías.
- Q09: `need_commune_cut_fkey` nulable; Q24: `commune_cut` sin índice.
- Q14: el catálogo está completo: 16 regiones, 346 comunas, 0 comunas sin región. Q37: 0 nombres de comuna repetidos, así que agrupar por nombre no mezcla comunas hoy.
- Producción (**no medido aquí**; comentario de #296 del 01-10-2026): 13 de 16 necesidades con texto libre, 12 sin coincidencia con ninguna comuna.

**Qué le hace a las cifras.** Toda necesidad sin CUT cae en «Sin territorio» o en una celda con el texto que alguien escribió; con k = 5, esas celdas pequeñas se van al grupo «otros». Una necesidad que abarca varias comunas o una región entera no se puede expresar: hay una sola columna y el nivel región sólo existe derivado de la comuna.

**Decisión abierta del dueño (no se contesta aquí).** ¿Rechazar `territory` sin `communeCut`? Si se rechaza: toda necesidad nueva lleva código, y un cliente antiguo que mande sólo texto recibe un error. Si se sigue aceptando: seguirán naciendo celdas de texto que hay que conciliar a mano.

## BR-02 · La visibilidad no impone nada; la vinculación ocurre dentro de una sola organización — ALTA · sin issue

**Qué pasa.** `need.visibility` y `challenge.visibility` admiten `private`, `ecosystem` y `public` (CHECK), y al publicar un desafío el servicio escribe `visibility = 'ecosystem'` (`apps/api/src/modules/challenges/challenge.service.ts:444`). Pero cada tabla tiene **una sola política**, la del inquilino: `organization_id = vt_current_org()`. Ninguna organización distinta de la dueña puede leer una necesidad ni un desafío, diga lo que diga la columna. El propio código lo nombra: «la política RLS de ambas tablas ignora el campo por completo. Hoy son decoración» (`apps/api/src/modules/meetings/meeting.service.ts:117-119`).

La cadena sigue igual hacia afuera: `match_candidate` y `collaboration_invitation` son del inquilino que busca. La invitación **no tiene columna de destinataria** y la responde la misma organización que la envió (`apps/api/src/modules/matching/match.service.ts:497-520`, bajo `exigirPropia`). La organización dueña de la capacidad no tiene ninguna fila dirigida a ella.

**Evidencia.** Q05 (políticas de `need`, `challenge`, `match_candidate`, `collaboration_invitation`: una cada una, todas de inquilino). Q10: las 10 necesidades son `private`. `MR_REAL.md` → `collaboration_invitation` (11 columnas, ninguna es la organización invitada). Medido en catálogo y código; **no** se ejercitó en ejecución con dos organizaciones.

**Qué le hace a las cifras.** Cualquier número de «vinculación», «invitaciones aceptadas» o «desafíos publicados al ecosistema» cuenta lo que una organización anotó sobre sí misma, no un acto de la contraparte. Mientras «vinculación» no tenga definición firmada (M-14, M-15), ninguna cifra de ese tipo se sostiene en el modelo.

## BR-03 · «Ecosistema» no es una entidad — ALTA · sin issue

**Qué pasa.** `organization.ecosystem_id` es un `uuid` sin clave foránea: no existe tabla de ecosistemas (brecha B-01 de `data/modelo-logico.md`, abierta desde el inicio). Cinco tablas comparten con «el ecosistema» (`capability`, `knowledge_asset`, `training_gap`, `training_offer`, `internship_opportunity` por estado) y su política de lectura es `visibility = 'ecosistema' AND organization_id <> vt_current_org()`: es decir, **todas las demás organizaciones de la plataforma**. `role_grant.scope_type` admite `ecosystem` con un `scope_id` que no puede apuntar a nada.

**Evidencia.** Q22 (`organization.ecosystem_id` sin FK); Q15 (0 de 5 organizaciones con valor); Q05 (las políticas `*_ecosistema_lectura`, `*_compartida_lectura`, `*_publicada_lectura`, `*_vigente_lectura`); `apps/api/src/modules/capabilities/capability.service.ts:36-41` («una columna sin tabla detrás y nula en todas las filas»).

**Qué le hace a las cifras.** Con un solo territorio piloto no se nota. Con un segundo territorio, lo compartido «con el ecosistema» se ve desde el otro, y ningún agregado puede acotarse a un ecosistema: sólo a una organización o a toda la plataforma. La dimensión Organización de `data/dimensiones.md` (unidad → organización → ecosistema → plataforma) tiene un nivel sin tabla.

**Decisión abierta del dueño (no se contesta aquí; `data/dimensiones.md` §3.2).** ¿Ecosistema ≡ región? Si es 1:1 con la región: el ecosistema se deriva del catálogo `region` que ya existe y `organization.ecosystem_id` sobra. Si no lo es (subregional o plurirregional): hace falta la tabla, la clave, y que las cinco políticas acoten por ella.

## BR-04 · Claves simples entre tablas con organización — MEDIA · sin issue

**Qué pasa.** 17 claves foráneas de una sola columna unen dos tablas que tienen ambas `organization_id` (por ejemplo `challenge.need_id → need`, `file_asset.need_id → need`, `project.challenge_id → challenge`, `match_candidate.capability_id → capability`). El motor comprueba que la madre exista, **no que sea de la misma organización**, y esa comprobación no pasa por RLS (el código lo midió: `apps/api/src/modules/matching/match.service.ts:11-16`). El patrón que sí lo obliga ya existe en el esquema: 6 claves compuestas `(id, organization_id)` en 5 tablas (`ai_suggestion`, `challenge_taxonomy`, `unit`, `vt_session`, `membership_substitution`).

**Evidencia.** Q18: 17 claves; 0 filas con organización distinta. Pero sólo 3 de las 17 tienen filas en esta base (`challenge.need_id` 1, `file_asset.need_id` 1, `vt_session.active_membership_id`): para las otras 14 el «0» es vacío, no una comprobación. Q19: las 11 claves compuestas. Q17: 0 desafíos cuya necesidad sea de otra organización.

**Qué le hace a las cifras.** Hoy nada: el servicio valida antes de escribir. El modelo no lo garantiza, y una fila cruzada haría que la tasa de conversión de una organización contara la necesidad de otra.

## BR-05 · Referencias por par tipo/id sin integridad — MEDIA · sin issue

**Qué pasa.** 9 tablas apuntan a su sujeto con un par `*_type` / `*_id` sin clave foránea (`MER_REAL.md` §2). En 7 un CHECK acota los tipos; en `audit_event` y `ai_interaction` **no hay CHECK**: `subject_type` es texto libre. A la necesidad apuntan así `field_origin`, `meeting`, `knowledge_asset`, `ai_interaction` y `audit_event`. `audit_event.event_type` tampoco tiene lista (Q28).

Un caso ya escrito en el código: el evento `CollaborationInvitationAnswered` declara sujeto de tipo `challenge` y escribe en `subject_id` **el id del candidato** (`apps/api/src/modules/matching/match.service.ts:526-528`); los otros cuatro eventos del mismo fichero escriben el id del desafío (`:300`, `:344`, `:401`, `:476`).

**Evidencia.** Q20 (los 9 pares y sus CHECK); Q21 (0 huérfanas en esta base, sobre 27 interacciones, 92 eventos, 19 orígenes de campo y 1 archivo); Q28 (9 columnas de tipo o estado sin CHECK).

**Qué le hace a las cifras.** M-07, M-08 y M-12 se calculan contando eventos de `audit_event` por `event_type` y `subject_type`. Un tipo mal escrito o un id del tipo equivocado no falla: simplemente no se cuenta. La bitácora de un desafío no mostrará la respuesta a su invitación.

## BR-06 · El ciclo de vida de la necesidad no está en el modelo — MEDIA · sin issue

**Qué pasa.** El CHECK de `need.status` admite cuatro estados. El código escribe dos: `draft` (por defecto) y `converted` (`apps/api/src/modules/needs/need.service.ts:549`). Ninguna sentencia escribe `structured` ni `archived`; sí se filtran (`snapshot.service.ts:131`, `admin.service.ts:254`). La tabla no guarda cuándo ocurrió ninguna transición: sólo `created_at` y `updated_at`. La fecha de conversión se deduce del `created_at` del desafío o de la bitácora.

**Evidencia.** Q10: 9 `draft`, 1 `converted`, 0 en los otros dos estados. Q36: de 10 necesidades, **2 no tienen evento `NeedCreated`** en la bitácora. Q31: los tipos de evento que existen para necesidades. Propuesta previa sin issue: D1-2 en `docs/datos/ISSUES_PROPUESTAS.md`.

**Qué le hace a las cifras.** «Necesidades activas» (M-03 sin archivadas) es igual a «todas», porque nada se archiva. No se puede medir cuántas necesidades se estructuraron sin convertirse, ni una tasa de abandono. Lo que se reconstruya desde la bitácora pierde las necesidades que no tienen evento.

## BR-07 · La necesidad no se clasifica ni se ata a una unidad — MEDIA · sin issue

**Qué pasa.** El desafío se clasifica (`challenge_taxonomy` → `capability_taxonomy`); la necesidad no tiene ninguna clasificación, sector ni tema. Y el catálogo `capability_taxonomy` está vacío y sin semilla. `unit` (unidad organizacional, requisito P0 VT-M01-RF-002) existe pero es una isla: su única clave entrante es de sí misma; ni `membership`, ni `need`, ni `capability` la referencian (`capability.subject_unit` es texto).

**Evidencia.** Q38: `capability_taxonomy` 0 filas, `unit` 0 filas. Q03: `unit` 1 clave entrante (la suya). `MR_REAL.md` → `need` (14 columnas, ninguna de clasificación).

**Qué le hace a las cifras.** «¿Qué tipos de necesidad existen?» y «¿de qué unidad viene?» no se responden desde el modelo. La compatibilidad desafío–capacidad por categoría no puede dar resultados mientras el catálogo esté vacío.

## BR-08 · Las sugerencias emitidas no tienen registro duradero — MEDIA · #283

**Qué pasa.** `ai_suggestion` guarda sólo el juego vigente de cada necesidad: pedir asistencia otra vez borra el anterior (`apps/api/src/modules/ai/sugerencias.repo.ts:128`) y borrar la necesidad lo arrastra (`ON DELETE CASCADE`).

**Evidencia.** Q09 (`ai_suggestion_need_fk … ON DELETE CASCADE`); Q03 (21 sugerencias vigentes); Q31 (16 eventos `AiAssistanceRequested`; 11 eventos de disposición: 9 aplicadas, 1 aplicada con edición, 1 descartada).

**Qué le hace a las cifras.** El denominador de M-08 (sugerencias emitidas) pierde las reemplazadas.

**Decisión del dueño (#283; no se contesta aquí).** Opción A, registro duradero: el denominador queda completo, a cambio de una migración y un evento más por consulta. Opción B, aceptar el sesgo: no cuesta nada y M-08 queda como «sobre el juego vigente», que sobrestima la proporción de sugerencias dispuestas.

## BR-09 · No hay capa analítica — MEDIA · sin issue

**Qué pasa.** Todo vive en `public`; no hay esquema ni vistas de análisis. `GET /indicators/snapshot` calcula sobre `need`, `challenge` y `audit_event` en cada petición (`apps/api/src/modules/analytics/snapshot.service.ts:132`, `:153`, `:360`). El par definición/medición existe pero no es de donde salen las cifras: 9 definiciones, 0 mediciones. `indicator_measurement` no lleva dimensión territorial.

**Evidencia.** Q02 («esquemas con tablas fuera de public»: 0); Q38. Requisito que lo pide: VT-INT-BI-001 («los tableros no leen la OLTP como warehouse»); conciliación C-17 en `gobernanza/CONCILIACIONES.md`. Propuesta previa sin issue: D1-1 en `docs/datos/ISSUES_PROPUESTAS.md`.

**Qué le hace a las cifras.** Con el volumen actual, nada: son correctas respecto de las tablas. No hay serie histórica (una cifra de ayer no se puede volver a obtener si los datos cambian) ni un lugar único donde viva cada fórmula.

## BR-10 · Tablas sin segunda barrera — MEDIA · #300 y sin issue

**Qué pasa.** 25 de 73 tablas no tienen RLS. La mayoría son catálogos comunes o tablas de identidad, a propósito. Tres llevan `organization_id` sin política: `vt_session` y `session` (se accede por identificador de sesión) y **`membership_pendiente`**, que es dato de una organización y el rol de ejecución puede leerla, escribirla y borrarla entera. #300 cubre `security_incident`, `capability_taxonomy` e `indicator_definition`; a `membership_pendiente` no la nombra.

**Evidencia.** Q06 (las 25, con sus privilegios); Q02 (48 con RLS, las 48 con FORCE; 65 políticas).

**Decisión del dueño (#300; no se contesta aquí).** Opción A, política en la base: dos barreras, a cambio de una migración. Opción B, aceptar una sola barrera y escribirlo en el ADR: sin costo, y un fallo del guard deja escribir.

## BR-11 · Higiene — BAJA · #317 en parte

| Objeto | Qué pasa | Evidencia | Issue |
|---|---|---|---|
| `session` | Legado de la migración 0008; 0 filas; nada la escribe; `organization_id` y `membership_id` sin clave | Q30, Q22, `INVENTARIO_TABLAS.md` | #317 |
| `identity_link_request` | Nada la escribe | `INVENTARIO_TABLAS.md` | #317 |
| `internship_requirement` | Ni se lee ni se escribe | `INVENTARIO_TABLAS.md` | #317 |
| `membership.role` | Dos CHECK idénticos | Q26, Q27 | #317 |
| `active_role_grant` (vista) | Ningún código la lee; única vista sin `security_invoker` | Q04, `INVENTARIO_TABLAS.md` | sin issue |
| `training_offer_gap` | Se escribe y ningún `FROM`/`JOIN` la lee | `INVENTARIO_TABLAS.md` | sin issue |
| `organization_cobertura` | Sin clave primaria | Q23 | sin issue |
| `organization.region` | Texto libre junto a `comuna_cut`; 0 de 5 la usan | Q15 | sin issue; toca #281 |

`organization.region` importa para #281 (no se contesta aquí): el directorio filtra por región. Si la región se deduce de `comuna_cut`, el recuento por región es exacto y reconstruible; si se lee del texto, depende de cómo se escribió.

## BR-12 · Claves foráneas sin índice — BAJA · sin issue

92 de 159 claves no tienen un índice que empiece por sus columnas (Q24). Entre ellas `need.commune_cut` y `need.created_by`. Con 10 necesidades no cuesta nada; agrupar por comuna a escala recorrerá la tabla.

## BR-13 · `updated_at` sin trigger; bloqueo optimista sólo en dos tablas — BAJA · sin issue

20 tablas tienen `updated_at` (Q29) y ninguna tiene un trigger que lo mantenga: lo pone cada sentencia del servicio. Sólo `need` y `challenge` tienen `version` para rechazar una escritura sobre datos viejos. Una sentencia que olvide `updated_at = now()` deja la fecha mintiendo sin que nada falle.

## BR-14 · Dos vocabularios de visibilidad — BAJA · sin issue

`need` y `challenge`: `private` · `ecosystem` · `public`. `capability`, `knowledge_asset`, `training_gap`, `training_offer`: `institucional` · `ecosistema`. `meeting`: `institucional` · `participantes`. Un filtro común de visibilidad tiene que conocer los tres (consulta de catálogo sobre los CHECK de `visibility`; ver `MR_REAL.md`).

## BR-15 · El modelo declarado va por detrás del real — BAJA · sin issue

| Documento | Dice | Medido hoy (Q02) |
|---|---|---|
| `data/modelo-logico.md` | 8 entidades (marcado STALE) | 73 tablas |
| `docs/architecture/00-status.md:21,38` | 155 claves, 58 políticas (sobre `vt_dev`, 23-09) | 159 claves, 65 políticas |
| `docs/architecture/04-data-atlas.md:33,38,39` | 155 claves, 47 tablas con RLS, 58 políticas | 159 · 48 · 65 |
| `docs/architecture/07-rls-security.md:46,51,60` | 47 con RLS, 58 políticas, `membership` sin RLS | 48, 65, `membership` con RLS FORCE y 7 políticas |
| `CLAUDE.md:72` | Producción: 69 tablas + 2 vistas, 46 con FORCE | **NO MEDIDO** (DD-002 sigue abierto) |

Lo generado (`docs/architecture/generated/`) sí coincide con el catálogo: `pnpm docs:inventario` no cambió ninguna cifra de base de datos y `pnpm docs:check` da 0 fallos. Lo atrasado es la prosa curada.

### Brechas del modelo pretendido (`data/modelo-logico.md` §5), a hoy

| Brecha original | Estado medido |
|---|---|
| B-01 tabla `ecosystem` | Abierta → BR-03 |
| B-02 territorio controlado | A medias → BR-01 |
| B-03 `unit` | La tabla existe (0038) y nada la referencia → BR-07 |
| B-04 último contexto | Cerrada: `membership.last_organization_id`, `last_used_at` |
| B-05 `challenge_assessment` | No hay tabla; la revisión vive en columnas de `challenge` (`reviewed_by`, `reviewed_at`) con dos CHECK |
| B-06 `updated_at` y concurrencia | A medias → BR-13 |
| B-07 outbox transaccional | No hay tabla; la auditoría es síncrona |
| B-08 entidades de M02, M04–M13 | Existen como tablas (clústeres D04 a D11 de `MER_REAL.md` §4); 47 de las 73 tablas están vacías en esta base (Q39) |
| B-09 eventos de sesión | Cerrada: `auth_event` y `SessionStarted` en `audit_event` |

El contraste contra el catálogo de entidades por módulo de `definicion/` (ANX-08, hoja de cálculo) es **NO MEDIDO**.
