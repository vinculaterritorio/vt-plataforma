# Brechas del modelo de datos real, de la necesidad hacia afuera (#298)

Cada brecha compara tres cosas: lo **pretendido** (`definicion/`, `specs/`, `data/`), lo **declarado** (`docs/architecture/`) y lo **real** (catálogo de PostgreSQL construido desde `db/migrations`). La evidencia cita un bloque de `consultas.sql` (Q01…Q16) o un caso de `experimentos.sql` (E0…E6). Nada de esto se arregla aquí: la issue es de sólo lectura.

Severidad: **ALTA** impide que el modelo haga lo que el producto dice que hace; **MEDIA** el producto funciona, pero la regla vive sólo en el API o el dato no se puede creer sin más; **BAJA** higiene y documentación.

| # | Brecha | Severidad | Quién decide |
|---|---|---|---|
| B-01 | Una necesidad no puede salir de su organización | ALTA | Dueño (P-05) |
| B-02 | El ciclo de la necesidad tiene cuatro estados y usa dos | MEDIA | Producto |
| B-03 | El vínculo necesidad → desafío no lleva el tenant ni es único | MEDIA | Técnica |
| B-04 | La historia de la necesidad cuelga de referencias sin clave foránea | MEDIA | Técnica |
| B-05 | El territorio admite texto y código que se contradicen | MEDIA | Técnica (#297) |
| B-06 | No hay dónde guardar el rubro | MEDIA | Producto |
| B-07 | Tres invariantes de la necesidad viven sólo en el API | BAJA | Técnica |
| B-08 | «Ecosistema» es un valor de visibilidad sin entidad detrás | BAJA | Dueño (P-31) |
| B-09 | Tres documentos describen un modelo que ya no es el real | BAJA | Técnica |
| B-10 | Higiene: índices, clave primaria y una tabla residual | BAJA | Técnica |

---

## B-01 · Una necesidad no puede salir de su organización — ALTA

**Pretendido.** La industria registra la necesidad, la universidad la estructura y la Secretaría Técnica la tiene a la vista (`data/roles.md` §1; `gobernanza/PROMPT_NUBLE.md`). `data/preguntas-negocio.md` Q-S1 pregunta por la cartera regional.

**Real.**
- `need` tiene una sola política: `organization_id = vt_current_org()` (Q05). Con el tenant de otra organización fijado, la necesidad no existe (E0: 0 filas).
- `need.visibility` admite `private`, `ecosystem` y `public` (Q03), pero ninguna política la lee: de las siete tablas con columna `visibility`, cuatro tienen una política que abre lectura según su valor (`capability`, `knowledge_asset`, `training_gap`, `training_offer`); `need` y `challenge` no.
- Ningún código del producto escribe `need.visibility`: nace `private` y así se queda.
- No hay tabla que relacione una necesidad con otra organización. A un salto de `need` sólo están `ai_suggestion`, `challenge`, `file_asset`, `comuna`, `organization` y `vt_identity` (Q06, Q07).

**Consecuencia.** El rol que estructura (`gestor_institucional`) sólo alcanza necesidades de su propia organización, y en su organización no puede crearlas (`need.create` es sólo del representante empresarial, `policy.guard.ts:449`). La frase «la universidad estructura la necesidad de la industria» no tiene camino en los datos. La primera vez que algo de la necesidad cruza de organización es después de convertirla, publicarla como desafío y pasar por el matching.

**Ya se sabía.** `data/roles.md:42` lo dice: «Estructurar una necesidad de Agrícola desde UnACh sigue bloqueado por tenant (no se inventa sharing)». Es la decisión **P-05**, abierta. Esta auditoría no la contesta: mide que el modelo de hoy implementa la respuesta «nadie más la ve».

## B-02 · El ciclo de la necesidad tiene cuatro estados y usa dos — MEDIA

**Pretendido y declarado.** `draft → structured → converted → archived` (`data/modelo-logico.md` §1.6; `docs/architecture/03-domain-model.md`).

**Real.** El CHECK admite los cuatro (Q03, Q16). El producto sólo escribe uno: `UPDATE need SET status = 'converted'` (`need.service.ts:549`). Ninguna sentencia fuera de las pruebas escribe `structured` ni `archived`. En la base local, 28 de 28 necesidades están en `draft`.

**Consecuencia.** «Estructurada» —el estado que debería decir que la universidad hizo su parte— no ocurre nunca. M-03 excluye las `archived`, que no pueden existir. El motor, además, no conoce transiciones: acepta una necesidad que nace `converted` sin desafío (E3a) y que una convertida vuelva a `draft` (E3b). `challenge` sí tiene un trigger de ciclo de vida (`challenge_ciclo_de_vida`); `need` no tiene ninguno (Q05, Q14).

## B-03 · El vínculo necesidad → desafío no lleva el tenant ni es único — MEDIA

**Real.** `challenge.need_id` es una clave foránea simple a `need(id)` (Q06). El motor acepta un desafío de la organización B que apunta a una necesidad de A (E1), y dos desafíos para la misma necesidad (E2b). La clave única `need (id, organization_id)` existe y `ai_suggestion` la usa: el mismo intento sobre `ai_suggestion` se rechaza (E1c). `file_asset.need_id` tiene la misma forma simple (Q12; no se ejecutó el caso).

**Por qué no es ALTA.** El API lo impide hoy: la conversión lee la necesidad bajo RLS y con `FOR UPDATE` (`need.service.ts:538`), y la creación directa de un desafío fija `need_id` en `NULL` (`challenge.service.ts:55`). No se encontró camino por HTTP. Es defensa en profundidad: de las 25 claves entre tablas que llevan ambas `organization_id`, 6 son compuestas y 19 simples (Q12).

## B-04 · La historia de la necesidad cuelga de referencias sin clave foránea — MEDIA

**Real.** Cuatro tablas nombran una necesidad con un par `(subject_type, subject_id)` sin clave foránea: `audit_event`, `ai_interaction`, `field_origin` y `meeting` (Q09, Q10). En las dos primeras ni siquiera hay un CHECK sobre el tipo: admite cualquier texto. El motor acepta un evento de auditoría y un origen de campo sobre una necesidad que no existe (E4a, E4b).

**Consecuencia.** El historial (S-008), el origen de cada campo y el uso de la IA no se pueden unir a la necesidad con garantía del motor, y M-07 y M-12 se calculan sobre `audit_event`. Mientras nadie borre necesidades el riesgo es bajo; el runtime tiene el privilegio de borrarlas (B-07).

## B-05 · El territorio admite texto y código que se contradicen — MEDIA

**Real.** `need.commune_cut` es nulable, con clave foránea a `comuna(cut)` y sin índice (Q03, Q04, Q13). `need.territory` es texto libre. Nada en el motor los ata: acepta el código de una comuna con el nombre de otra (E6). El API sí los mantiene coherentes desde #296.

**Datos.** Base local: 0 de 28 necesidades con `commune_cut`. Producción: no medida aquí; L-174 anotó, en sólo lectura, 16 necesidades, 13 con texto libre y 1 que casa con una comuna. La conciliación de las filas anteriores es #297.

## B-06 · No hay dónde guardar el rubro — MEDIA

**Pretendido.** Q-G1: «¿cuántas necesidades se registraron y cuántas avanzaron a desafío, por comuna **y por rubro**?». La spec S-005 deja «área/categoría» y «contacto/responsable» como vacío por decidir.

**Real.** Ninguna de las 675 columnas del esquema se llama rubro, sector, área, categoría ni contacto. Lo más cercano es `organization.kind` (cuatro valores) y la taxonomía de desafíos (`challenge_taxonomy`), que clasifica el desafío, no la necesidad.

**Consecuencia.** La mitad «por rubro» de Q-G1 no se puede responder para necesidades que no llegaron a desafío.

## B-07 · Tres invariantes de la necesidad viven sólo en el API — BAJA

El motor acepta que `original_text` se sobrescriba (E3c), que `visibility` pase a `public` por un UPDATE (E3d) y que una necesidad sin hijas se borre (E5a): `vt_app_runtime` tiene `DELETE` sobre `need` (Q05). La spec dice que el texto original es inmutable, que guardar no publica y que la necesidad no se elimina. Ningún código del producto hace ninguna de las tres cosas; `updated_at` y `version` los mantiene el servicio (`need.service.ts:519`), no un trigger.

## B-08 · «Ecosistema» es un valor de visibilidad sin entidad detrás — BAJA

`organization.ecosystem_id` es un `uuid` sin clave foránea y no existe la tabla (Q09). Es la brecha que `data/modelo-logico.md` ya llamaba B-01, sin cambio. Aun así `ecosystem` es un valor válido de `need.visibility` y `challenge.visibility`, y publicar un desafío lo fija (`challenge.service.ts:444`). Cómo lee ese desafío otra organización, con una sola política de tenant sobre `challenge`: **no medido** aquí. El modelo de regiones es la decisión P-31.

## B-09 · Tres documentos describen un modelo que ya no es el real — BAJA

| Documento | Dice | Catálogo (Q01, Q02) |
|---|---|---|
| `docs/architecture/04-data-atlas.md`, «CUENTA» (fechada 23-09) | 155 claves foráneas, 47 tablas con RLS, 58 políticas, 670 columnas, 205 CHECK, 13 triggers, 58 migraciones | 159, 48, 65, 675, 209, 11 y 67 |
| `docs/architecture/03-domain-model.md` | `need` tiene 13 columnas | 14 (`commune_cut`) |
| `data/modelo-logico.md` (marcado STALE) y `spec.md` | 8 entidades; falta `version` | 73 tablas; `need.version` existe |

`docs/architecture/generated/summary.json` (01-10) sí coincide con el catálogo en todas las cifras. `pnpm docs:check` no detecta las cifras viejas del atlas: hoy falla por otra cosa (un endpoint citado en `00-status.md`, #287).

## B-10 · Higiene — BAJA

- 92 de 159 claves foráneas no tienen un índice que empiece por sus columnas (Q13); entre ellas `need.created_by` y `need.commune_cut`.
- `organization_cobertura` no tiene clave primaria (Q15).
- `session` conserva `organization_id` y `membership_id` sin clave foránea y sin escritor en el código (Q09; DOC-DRIFT DD-008).
- `membership.role` lleva dos CHECK equivalentes (DD-014).
- Tres tablas no tienen ninguna clave foránea, por diseño: `auth_transaction`, `rate_limit_counter`, `schema_migration` (Q15).

---

## Lo que está bien y conviene no romper

- Catálogo local `vt` y base construida desde cero: las mismas 73 tablas y las mismas cifras de claves, RLS, políticas y CHECK. Un solo esquema, `public`.
- `need` lleva tenant y autor obligatorios con clave foránea, RLS forzada, bloqueo optimista (`version`) y código de comuna contra un catálogo oficial.
- La cadena de negocio existe por claves foráneas reales: necesidad → desafío → clasificación, candidatos y proyecto → convenios y postulaciones (MER §2).
- `ai_suggestion` usa la clave compuesta con el tenant: es el patrón que B-03 echa de menos en `challenge` y `file_asset`.
- 48 de 48 tablas con RLS la tienen forzada; de las 38 con `organization_id`, las 3 sin RLS son de sesión y alta (`session`, `vt_session`, `membership_pendiente`), anteriores al contexto (Q11).
