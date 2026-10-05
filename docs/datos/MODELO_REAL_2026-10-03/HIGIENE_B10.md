# Higiene B-10 — inventario clasificado, sin arreglo (#336)

| | |
|---|---|
| Fecha | 05-10-2026 |
| Árbol | `main` en `93d44b0`, 71 migraciones en `db/migrations` |
| Base leída | `vt_dev` local (`127.0.0.1:55432`, contenedor `vt_postgres`, PostgreSQL 18.6), con 71 recibos de 71. **Sólo `SELECT`** sobre `pg_catalog`, `information_schema` y tres `count(*)` |
| Qué es | La preparación de B-10 de `BRECHAS.md`: qué es cada punto, quién lo usa y con qué se solapa |
| Qué NO es | Un arreglo, una migración ni una lista de índices por crear. No se tocó `db/` |

`BRECHAS.md` y `VEREDICTO.md` son el registro de la auditoría del 03-10 (`e0afd12`, 67 migraciones) y no se cambian. Esto es lo medido dos días después, con 71. La reconciliación de B-01…B-10 contra el HEAD la lleva otro documento de esta carpeta (`RECONCILIACION_…md`, otro encargo); aquí no se repite.

## Lo primero: 92 claves sin índice es un dato de catálogo, no 92 defectos

Que una clave foránea no tenga un índice que empiece por sus columnas dice una sola cosa: dos operaciones **podrían** recorrer la tabla entera — buscar las hijas de un padre (`WHERE hija.fk = …`) y comprobar la clave al borrar el padre o cambiarle la clave. Si eso cuesta algo depende de cuántas filas hay, de si alguien hace esa búsqueda y de si el padre se borra. Nada de eso lo dice el catálogo.

**Añadir un índice exige antes, por cada uno:** un `EXPLAIN (ANALYZE, BUFFERS)` de la consulta real, bajo `vt_app_runtime` y con el contexto de organización fijado, sobre un volumen representativo; y el coste que ese índice añade a cada `INSERT` y `UPDATE` de la tabla. **Ninguna de las dos cosas está medida aquí.** Las bases locales tienen datos de desarrollo y pruebas: un plan sacado de ellas no es evidencia de rendimiento, y no se sacó ninguno.

## 1 · Claves foráneas sin índice de apoyo: 92 de 159

Misma definición que Q13 de `consultas.sql`: no existe un índice **no parcial** cuyas primeras *n* columnas sean exactamente las *n* de la clave. El recuento de hoy coincide con el del 03-10 (92 de 159): las cuatro migraciones que entraron después (`0079`, `0081`, `0082`, `0083`) no añadieron claves foráneas ni índices (159 y 210 en los dos cortes).

| Clase | Cuántas | Qué significa |
|---|---|---|
| (i) El código o una política RLS filtra por esa columna | **13** | Hay una consulta o una política con nombre y línea. Son las que valdría la pena **medir**; no las que hay que indexar |
| (ii-a) Ya la sirve otro índice | **12** | La definición estricta de Q13 las cuenta, pero la búsqueda tiene índice: una clave compuesta cuya primera columna encabeza otro índice, o un índice parcial sobre la propia columna |
| (ii-b) Sólo integridad | **65** | Ninguna consulta del producto busca por la columna, y el producto no borra la tabla padre |
| (iii) Dudosas | **2** | El uso existe pero no decide por sí solo |
| **Total** | **92** | de 159 |

Cómo se buscó el uso: `grep` de predicados (`columna =`, `= columna`, `IN`, `= ANY`, `IS [NOT] NULL`) en `apps/api/src` y `packages/auth/src`, sin pruebas ni `demo/`, y lectura de cada acierto; más el texto de las 84 políticas (`pg_policies`) y de las funciones `vt_*` que usan. **Límite del método:** es lectura estática. Un filtro armado por partes lejos del nombre de la tabla se escapa a la primera pasada — así se escapó `need.commune_cut`, que apareció en una segunda búsqueda por `condiciones.push` —, y SQL construido fuera de TypeScript no se ve. La clase (ii-b) es «no se encontró uso», no «se demostró que no lo hay».

Una unión hacia el padre (`JOIN padre p ON p.id = hija.fk`) **no** cuenta como uso: la resuelve la clave primaria del padre, no un índice sobre la hija. La mayoría de los aciertos de la primera pasada eran de ese tipo.

### (i) Con consulta o política que filtra por la columna — 13

| # | Tabla.columna → padre | Quién filtra por ella | Índices que la tocan hoy | Nota |
|---|---|---|---|---|
| 1 | `membership.organization_id` → `organization` | Código: `apps/api/src/db/admin-membership.repository.ts:68` (`WHERE m.organization_id = $1`), `apps/api/src/modules/projects/project.service.ts:892` (`= ANY($1::uuid[])`). RLS: las cuatro políticas de tenant de `membership` (`db/migrations/0073_membership_rls_escritura_por_organizacion.sql:71`, `:75`, `:83`; `0075_membership_lectura_con_autoridad_explicita.sql:79`) | `membership_unique (vt_identity_id, organization_id, role)`, `membership_id_org_uq (id, organization_id)`, `membership_puesto (id, organization_id, role)`: ninguno empieza por ella | La más usada de las 13. Ver la nota sobre RLS de abajo |
| 2 | `need.commune_cut` → `comuna` | Código: `apps/api/src/modules/needs/need.service.ts:400` (filtro de comuna del listado). `apps/api/src/tools/conciliar-territorio.ts:203` y `:227` usan `IS NULL` (herramienta, no ruta) | ninguno | Nombrada en B-10. `ON DELETE SET NULL`; `comuna` es semilla y el producto no la borra |
| 3 | `funding_application.project_id` → `project` | Código: `apps/api/src/modules/funding/funding.service.ts:594` (`WHERE a.project_id = $1`, filtro opcional) | ninguno | |
| 4 | `internship_application.applicant_person_id` → `person` | Código: `apps/api/src/modules/privacidad/datos-personales.service.ts:347` (exportación de datos personales) | `internship_application_unica (opportunity_id, applicant_person_id)`: no empieza por ella | Consulta de frecuencia baja por diseño |
| 5 | `training_enrollment.person_id` → `person` | Código: `apps/api/src/modules/privacidad/datos-personales.service.ts:336` | ninguno | Ídem |
| 6 | `vt_session.vt_identity_id` → `vt_identity` | Código: `apps/api/src/modules/privacidad/datos-personales.service.ts:274` (todas las sesiones de la identidad, también las revocadas) | `vt_session_identity_idx (vt_identity_id) WHERE revoked_at IS NULL` (parcial) | El parcial sirve al camino caliente (sesiones vivas); no a esta lectura, que no lleva el predicado |
| 7 | `training_gap_cluster_member.(gap_id, gap_clusterable)` → `training_gap` | Código: `apps/api/src/modules/training/training.service.ts:341` (`DELETE … WHERE gap_id = $1`) | `training_gap_cluster_member_pkey (cluster_id, gap_id)`: no empieza por ella | |
| 8 | `project_organization.organization_id` → `organization` | RLS: función `vt_coejecuta_con_el_inquilino()` (`db/migrations/0075_membership_lectura_con_autoridad_explicita.sql:111`, `WHERE po.organization_id = p_organization_id`), que usa la política `membership_se_lee_la_de_coejecutoras` (`0075…:144`) | `project_organization_pkey (project_id, organization_id)`: no empieza por ella | Se evalúa por fila de `membership` leída. En el código, las lecturas son por `project_id` (`project.service.ts:371`, `:814`, `:872`) |
| 9 | `internship_application.applicant_organization_id` → `organization` | RLS: política `internship_application_partes` (`db/migrations/0019_practicas_y_tesis.sql:247`), `applicant_organization_id = vt_current_org() OR EXISTS (…)` | ninguno | Sólo RLS, y dentro de un `OR` |
| 10 | `training_enrollment.organization_id` → `organization` | RLS: política `training_enrollment_propia` (`db/migrations/0021_formacion_continua.sql:256`) | ninguno | Sólo RLS |
| 11 | `training_gap_cluster.organization_id` → `organization` | RLS: política `training_gap_cluster_propio` (`db/migrations/0021_formacion_continua.sql:226`) | ninguno | Sólo RLS |
| 12 | `session.vt_identity_id` → `vt_identity` | Código: `apps/api/src/modules/privacidad/datos-personales.service.ts:254` | ninguno | Tabla de legado: **la lleva #317** (§3). No se recomienda nada aparte |
| 13 | `identity_link_request.candidate_vt_identity_id` → `vt_identity` | Código: `apps/api/src/modules/privacidad/datos-personales.service.ts:284` | ninguno | Tabla sin escritor: **la lleva #317**. Ídem |

**Nota sobre las que sólo usa la RLS (9, 10, 11, y la parte de RLS de la 1).** El predicado de esas políticas es `organization_id = vt_current_org()`, y `vt_current_org()` es `VOLATILE` desde `0049_vt_current_org_volatile.sql` (`provolatile = 'v'` en `pg_proc`, medido hoy). Una función volátil no puede ser condición de índice: se evalúa fila a fila. Es decir, un índice sobre esas columnas **podría no servir en absoluto** a la política; sólo serviría a una consulta que además filtre por la columna con un parámetro. Es una razón más para no proponer nada sin un `EXPLAIN`: en estas cuatro el índice puede ser puro coste de escritura.

**Las políticas RLS con subconsulta** (`EXISTS` hacia la tabla padre: `agreement_organization`, `agreement_project`, `funding_application_party`, `project_member`, `project_organization`, `meeting_participant`, `internship_assignment`, `training_offer_gap`, `training_gap_cluster_member`) correlacionan por la columna que encabeza la clave primaria o un índice único de la tabla hija y buscan al padre por su `id`. Ninguna de esas columnas está entre las 92.

### (ii-a) Ya la sirve otro índice — 12

| Tabla | Columnas | Hacia | Qué la sirve ya |
|---|---|---|---|
| `capability` | `subject_person_id` | `person` | índice parcial `capability_person_idx (subject_person_id) WHERE subject_person_id IS NOT NULL`: sirve a toda igualdad |
| `match_candidate` | `challenge_id, desafio_en_matching` | `challenge` | la primera columna (`challenge_id`) encabeza `match_candidate_unico` y `match_candidate_challenge_idx` |
| `collaboration_invitation` | `candidate_id, candidate_invitable` | `match_candidate` | `collaboration_invitation_candidate_idx (candidate_id)` |
| `indicator_measurement` | `definition_id, scope_level` | `indicator_definition` | `definition_id` encabeza `indicator_measurement_unica` e `indicator_measurement_definicion_idx` |
| `indicator_measurement` | `organization_id` | `organization` | índice parcial `indicator_measurement_org_idx (organization_id, period_start) WHERE organization_id IS NOT NULL` |
| `internship_assignment` | `application_id, application_assignable` | `internship_application` | `internship_assignment_unica (application_id)` |
| `challenge_taxonomy` | `challenge_id, organization_id` | `challenge` | `challenge_id` encabeza `challenge_taxonomy_pkey`; además `challenge_taxonomy_org_idx (organization_id)` |
| `unit` | `parent_id, organization_id` | `unit` | `unit_padre_idx (parent_id)` |
| `membership_substitution` | `outgoing_membership_id, organization_id, role` | `membership` | índice parcial `sustitucion_una_viva_por_saliente (outgoing_membership_id) WHERE vigente`; el único lector por esa columna es el trigger de `0046_una_sustitucion_por_vez.sql:97`, con ese predicado |
| `ai_suggestion` | `need_id, organization_id` | `need` | `ai_suggestion_need_idx (need_id)` y `ai_suggestion_ref_unica (need_id, ref)` |
| `membership_pendiente` | `organization_id` | `organization` | índice parcial `membresia_pendiente_viva_unica (organization_id, role) WHERE concedida_a IS NULL`; las consultas del código llevan ese mismo predicado (`apps/api/src/db/membresia-pendiente.repository.ts:87`, `:140`) |
| `organization_cobertura` | `comuna_cut` | `comuna` | índice parcial `organization_cobertura_por_comuna (comuna_cut) WHERE comuna_cut IS NOT NULL` |

Siete son claves compuestas de las que se usan como candado de coherencia (la segunda columna repite un dato del padre); la búsqueda real es por la primera, que tiene índice. Cinco tienen un índice parcial sobre la propia columna, que Q13 descarta por definición.

### (ii-b) Sólo integridad — 65

Ninguna consulta encontrada busca por la columna. La comprobación al borrar el padre no ocurre en el producto: los únicos `DELETE FROM` de `apps/api/src` y `packages/auth/src` (sin pruebas) son sobre `agreement_organization`, `agreement_project`, `ai_suggestion`, `auth_transaction`, `challenge_taxonomy`, `funding_application_party`, `idempotency_record`, `membership_pendiente`, `organization_cobertura`, `rate_limit_counter` y `training_gap_cluster_member`. **Ninguna de esas es padre de una de las 92.**

| Tabla padre | Cuántas | Columnas (tabla.columna) |
|---|---|---|
| `vt_identity` | 47 | `need.created_by`, `challenge.closed_by`, `challenge.created_by`, `challenge.reviewed_by`, `audit_event.actor_identity`, `identity_link_request.resolved_by`, `auth_event.actor_identity`, `role_grant.granted_by`, `file_asset.uploaded_by`, `platform_admin.granted_by`, `project.created_by`, `capability.created_by`, `capability.validated_by`, `match_candidate.created_by`, `match_candidate.shortlisted_by`, `collaboration_invitation.sent_by`, `indicator_definition.signed_by`, `indicator_measurement.created_by`, `meeting_agreement.created_by`, `meeting_minutes.author`, `agreement.created_by`, `funding_source.verified_by`, `funding_instrument.verified_by`, `funding_call.verified_by`, `funding_prescreen.created_by`, `funding_application.created_by`, `internship_opportunity.created_by`, `internship_application.registered_by`, `internship_application.selected_by`, `internship_checkpoint.author`, `knowledge_asset.created_by`, `knowledge_asset.published_by`, `knowledge_lesson.recorded_by`, `training_gap.created_by`, `training_gap_cluster.created_by`, `training_offer.created_by`, `training_enrollment.created_by`, `ai_interaction.requested_by`, `challenge_taxonomy.added_by`, `unit.created_by`, `membership_substitution.performed_by`, `security_incident.reported_by`, `field_origin.decided_by`, `platform_admin_pendiente.concedida_a`, `platform_admin_pendiente.registrada_por`, `membership_pendiente.concedida_a`, `membership_pendiente.invitada_por` |
| `membership` | 7 | `vt_session.active_membership_id`, `vt_session.(active_membership_id, organization_id)`, `project_member.membership_id`, `meeting_participant.membership_id`, `meeting_agreement.assignee_membership_id`, `internship_assignment.tutor_membership_id`, `membership_substitution.(successor_membership_id, organization_id, role)` |
| `organization` | 5 | `membership.last_organization_id`, `vt_session.organization_id`, `agreement_organization.organization_id`, `funding_application_party.organization_id`, `training_gap.scope_organization_id` |
| `file_asset` | 2 | `deliverable.evidence_file_id`, `funding_application_item.file_id` |
| `funding_call` | 2 | `funding_prescreen.call_id`, `funding_application.call_id` |
| `project` | 1 | `agreement_project.project_id` (`ON DELETE CASCADE`) |
| `training_gap` | 1 | `training_offer_gap.gap_id` (`ON DELETE CASCADE`) |

Tres precisiones:

- **`need.created_by`**, que B-10 nombra junto a `commune_cut`: está aquí. Ninguna consulta filtra necesidades por autor; el único `created_by = …` del código es sobre `meeting` (clase iii).
- **47 de las 65 son columnas de «quién lo hizo»** hacia `vt_identity`. Se escriben y se muestran uniendo hacia el padre; nadie pregunta «todo lo que hizo esta identidad» por ellas. Si algún día la exportación de datos personales las recorre, cambian de clase. `…_pendiente.concedida_a` aparece en el código sólo como `concedida_a IS NULL` (estado «viva»), no como búsqueda por identidad.
- **Las dos con `CASCADE`** (`agreement_project.project_id`, `training_offer_gap.gap_id`) serían las primeras en notarlo si el producto borrara proyectos o brechas. Hoy no hay ningún `DELETE FROM project` ni `DELETE FROM training_gap` en el código.

### (iii) Dudosas — 2

| Tabla.columna → padre | Por qué duda |
|---|---|
| `meeting.created_by` → `vt_identity` | Sí se filtra por ella (`apps/api/src/modules/meetings/meeting.service.ts:135`), pero como una rama de un `OR` de tres (`visibility <> 'participantes' OR created_by = $n OR EXISTS (…)`). Un `OR` así rara vez se resuelve por índice |
| `internship_requirement.opportunity_id` → `internship_opportunity` (`ON DELETE CASCADE`) | La tabla no tiene ninguna ruta que la lea ni la escriba: **la lleva #317**. Clasificar su clave antes de decidir si la tabla se queda no tiene sentido |

### Hipótesis sin medir — NO APLICAR

Sólo para que quien mida sepa qué forma tendría lo que hay que comparar. No es una recomendación ni el texto de una migración. Para las 13 de (i), la forma mínima sería un índice simple por la columna (`CREATE INDEX IF NOT EXISTS <tabla>_<columna>_idx ON <tabla> (<columna>)`), parcial `WHERE <columna> IS NOT NULL` en las nulables (`need.commune_cut`, `funding_application.project_id`, `training_enrollment.person_id`). Reservas que ya se conocen sin medir:

- las filas 9, 10 y 11 sólo las usa una política con función volátil: el índice podría no usarse nunca;
- las filas 12 y 13 son de tablas cuyo destino decide #317;
- la fila 1 (`membership`) ya tiene seis índices (`pg_index`, hoy) y se actualiza en cada cambio de contexto (`apps/api/src/auth/session.store.ts:505`): es donde el coste de escritura de un índice más pesa antes.

## 2 · `organization_cobertura` no tiene clave primaria

**Qué es.** La tabla de `db/migrations/0062_cobertura_territorial.sql:44-55`: dónde declara operar una organización. Tres columnas de dato — `organization_id` (obligatoria, `ON DELETE CASCADE`), `region_codigo` (obligatoria) y `comuna_cut` (**nulable**: nula significa «toda la región») — más `creada_en`. Es la única de las 73 tablas sin clave primaria (Q15, repetida hoy). No tiene `id`.

**Qué hace las veces de clave.** El índice único `organization_cobertura_unica (organization_id, region_codigo, comuna_cut) NULLS NOT DISTINCT` (`0062…:57-59`). No puede declararse clave primaria tal cual: una clave primaria exige todas sus columnas `NOT NULL` y `comuna_cut` lleva significado en su nulo.

**Quién la usa.**

| Uso | Dónde |
|---|---|
| Lee la cobertura de una organización | `apps/api/src/db/cobertura.repository.ts:51` |
| La reemplaza entera: `DELETE … WHERE organization_id = $1` y un `INSERT` por entrada | `apps/api/src/db/cobertura.repository.ts:110`, `:116` |
| Emparejamiento por territorio | `apps/api/src/modules/matching/match.service.ts:192` |
| Red de actores | `apps/api/src/modules/network/network.service.ts:342` |
| Vista `organization_cobertura_comuna` | `db/migrations/0062_cobertura_territorial.sql:106` |
| Inventario de portabilidad | `apps/api/src/modules/portabilidad/inventario-organizacion.ts` |

Nadie direcciona una fila suelta: no hay ruta por identificador de fila, ninguna tabla la referencia (sin clave primaria no puede haber clave foránea hacia ella por ese camino) y el código no hace `UPDATE`. En `vt_dev` tiene 0 filas.

**Qué cuesta que no la tenga.** Hoy, nada medido. Lo que se pierde es potencial: no se puede referenciar una fila desde otra tabla, y con la identidad de réplica por defecto (`relreplident = 'd'`, medido) una replicación lógica rechazaría sus `DELETE`. Si producción usa publicaciones: NO MEDIDO.

**Solapamiento.** Ninguno: no está en #317 ni en D-7/D-8 de #320. Es el único punto de B-10 que no tiene ya quien lo lleve.

**Opciones.**

| Opción | Coste | Riesgo |
|---|---|---|
| A · Se queda así y se documenta el porqué (este apartado; una línea en la ficha de D10) | ninguno | ninguno conocido |
| B · Clave sustituta: columna `id uuid` con valor por defecto y `PRIMARY KEY`, conservando el índice único | una migración nueva, sellada y ensayada sobre copia; reescribe la tabla | bajo con pocas filas; el volumen de producción está sin medir |
| C · Cambiar el modelo para que `comuna_cut` no sea nula (un centinela para «toda la región») y promover el índice único a clave primaria | migración más cambio en `cobertura.repository.ts`, la vista y el CHECK `cobertura_comuna_es_de_su_region` | medio: toca la semántica del nulo, que `0062` eligió a propósito |

**Recomendación: A.** La unicidad que importa ya la garantiza el motor, y no hay consumidor de una clave. B se justifica el día que algo necesite apuntar a una fila o entre replicación lógica; C no se justifica por higiene.

## 3 · `session` conserva `organization_id` y `membership_id` sin clave foránea y sin escritor

**Qué es.** La tabla de sesión de `db/migrations/0008_session_store.sql`; el camino caliente es `vt_session`. Ocho columnas (`\d session`, hoy): `sid` (clave primaria), `vt_identity_id` (la única con clave foránea), `organization_id`, `membership_id`, `role`, `created_at`, `expires_at`, `last_seen_at`. Las dos que nombra B-10 son `uuid` nulables sin restricción alguna: pueden apuntar a una organización o a una membresía que no existe.

**Quién la usa.**

| Uso | Dónde |
|---|---|
| Único lector del producto: exportación de datos personales (lee `organization_id` y `role`) | `apps/api/src/modules/privacidad/datos-personales.service.ts:253` |
| La declaran los inventarios | `apps/api/src/modules/privacidad/inventario-personal.ts:219`, `apps/api/src/modules/portabilidad/inventario-organizacion.ts:176` |
| La escriben sólo pruebas | `apps/api/src/spec-acceptance.test.ts:204`, `apps/web/e2e/release-real.spec.ts:15` |
| La leen una prueba y un guion de depuración | `apps/api/src/auth/fixture-session.test.ts:76`, `apps/api/debug-session.mjs:20` |
| Escritor en el producto | **ninguno** (el camino caliente es `vt_session`; DD-008 de `docs/architecture/DOC-DRIFT.md`) |

`vt_app_runtime` conserva `DELETE, INSERT, SELECT, UPDATE` sobre ella. En `vt_dev` tiene 1 fila hoy (la `vt` local tenía 0 el 02-10, según DOC-DRIFT); con dos pruebas que insertan, esa fila es lo esperable en una base de desarrollo, pero su origen no se trazó.

**Solapamiento: total con #317.** La tabla, su único lector y su falta de escritor son el segundo punto de #317, y `docs/architecture/DOC-DRIFT.md` («Higiene (#317)», fila `session (legado)`) ya dejó la decisión: **se queda** mientras tenga lectores y pruebas que la escriben; retirarla es primero quitar esos usos y después una migración. No se añade otra recomendación. Lo único que B-10 suma es el dato de las dos columnas sin clave foránea, y se resuelve con la tabla: ponerle claves foráneas a una tabla que nadie escribe no arregla nada.

## 4 · `membership.role` lleva dos CHECK equivalentes

**Qué es.** `membership_role_check` (de `0004`) y `check_role_canonical` (de `0063`), con la misma definición, letra por letra, hoy en `vt_dev`: `CHECK (role = ANY (ARRAY['gestor_institucional', 'gestor_regional', 'representante_empresarial']))`.

**Quién los usa.** El motor, en cada escritura de `membership`, dos veces. Ningún código nombra ninguno de los dos (DOC-DRIFT, misma tabla).

**Solapamiento: total.** Es DD-014, el tercer punto de #317 y la decisión **D-7 de #320** («quitarlo en la próxima tanda de migraciones; no merece un despliegue propio»). El ensayo ya está hecho y escrito en DOC-DRIFT. No se añade nada.

## 5 · Tres tablas sin ninguna clave foránea, por diseño

Repetido hoy con Q15: las mismas tres, ni sale ni llega ninguna clave.

| Tabla | Qué es | Quién la usa | Por qué no tiene claves |
|---|---|---|---|
| `auth_transaction` | El estado efímero de un ingreso en curso (`state_hash`, `code_verifier`, `nonce_hash`) | El flujo de ingreso; las vencidas las borra `apps/api/src/db/auth-transaction.repository.ts:75` | Existe antes de que haya identidad: no tiene a quién apuntar |
| `rate_limit_counter` | Contadores del límite de peticiones | `apps/api/src/guards/limite-de-peticiones.middleware.ts` | Su clave es texto (`bucket`, `subject`), no un identificador de otra tabla |
| `schema_migration` | Los recibos de las migraciones | `scripts/migrar.mjs`; `vt_app_runtime` no tiene ningún permiso sobre ella | Es contabilidad del esquema, no dato del producto |

**Solapamiento:** ninguno. **Recomendación:** ninguna; B-10 las lista como constatación.

## Resumen de solapamientos

| Punto de B-10 | Quién lo lleva |
|---|---|
| 92 de 159 claves sin índice | Nadie todavía. Este inventario; la pasada de medición no está abierta |
| — de ellas, `session.vt_identity_id`, `identity_link_request.candidate_vt_identity_id`, `internship_requirement.opportunity_id` | #317 (dependen de si la tabla se queda) |
| `organization_cobertura` sin clave primaria | Nadie. Recomendación aquí: se queda, documentado |
| `session` con dos columnas sin clave foránea y sin escritor | #317 |
| Dos CHECK en `membership.role` | #317 y D-7 de #320 |
| Tres tablas sin clave foránea | No requiere dueño |

D-8 de #320 (`GET /admin/platform` devuelve la cuenta de administradores) no tiene relación con B-10.

## NO MEDIDO

- **Rendimiento.** Ningún plan de consulta, ningún tiempo, ningún coste de escritura.
- **Producción.** Ni el esquema (¿las mismas 92?) ni el volumen por tabla. Sin volumen no se puede decir cuál de las 13 importa.
- **Uso en ejecución.** Las clases salen de leer el código, no de `pg_stat_user_indexes` ni de `pg_stat_statements` (que en producción no está instalado, según `CLAUDE.md`).
- **`definicion/`**: no se contrastó si algún requisito exige una búsqueda que hoy no existe (p. ej. «mis necesidades» por autor).
- **El origen de la fila de `session` en `vt_dev`.**

## Cómo se repite

Todo es de sólo lectura. Sobre cualquier base con las migraciones aplicadas:

```bash
docker exec -i vt_postgres psql -U postgres -d vt_dev -X -f - < consulta.sql
```

**Las 92, con lo necesario para clasificarlas** (Q13 de `consultas.sql` más cuatro columnas):

```sql
WITH fk AS (
  SELECT k.conrelid, k.confrelid, k.conname, k.conkey, k.confdeltype,
         (SELECT string_agg(a.attname, ',' ORDER BY u.ord)
            FROM unnest(k.conkey) WITH ORDINALITY u(attnum, ord)
            JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = u.attnum) AS columnas
    FROM pg_constraint k
   WHERE k.contype = 'f' AND k.connamespace = 'public'::regnamespace)
SELECT fk.conrelid::regclass AS tabla, fk.conname, fk.columnas, fk.confrelid::regclass AS hacia,
       fk.confdeltype AS on_delete,                       -- a = NO ACTION, c = CASCADE, n = SET NULL
       -- ¿la primera columna de la clave encabeza algún índice no parcial? (clase ii-a)
       EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = fk.conrelid AND i.indpred IS NULL
                  AND (i.indkey::int2[])[0] = fk.conkey[1]) AS primera_columna_lidera,
       -- índices que tocan alguna de sus columnas, con [parcial] donde toque
       (SELECT string_agg(i.indexrelid::regclass
                 || CASE WHEN i.indpred IS NOT NULL
                         THEN ' [parcial: ' || pg_get_expr(i.indpred, i.indrelid) || ']' ELSE '' END, '; ')
          FROM pg_index i WHERE i.indrelid = fk.conrelid AND i.indkey::int2[] && fk.conkey) AS indices_que_tocan
  FROM fk
 WHERE NOT EXISTS (
     SELECT 1 FROM pg_index i
      WHERE i.indrelid = fk.conrelid AND i.indpred IS NULL
        AND (i.indkey::int2[])[0:cardinality(fk.conkey) - 1] @> fk.conkey
        AND fk.conkey @> (i.indkey::int2[])[0:cardinality(fk.conkey) - 1])
 ORDER BY 1, 2;

-- denominador
SELECT count(*) FROM pg_constraint WHERE contype = 'f' AND connamespace = 'public'::regnamespace;
```

**Políticas y funciones que filtran por una columna** (para la clase i):

```sql
SELECT tablename, policyname, cmd, qual, with_check
  FROM pg_policies WHERE schemaname = 'public' ORDER BY 1, 2;

SELECT proname, provolatile, prosrc
  FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname LIKE 'vt\_%';
```

**Sin clave primaria, sin ninguna clave foránea, y los CHECK de `membership.role`:**

```sql
SELECT 'sin clave primaria' AS hallazgo, c.relname
  FROM pg_class c WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace
   AND NOT EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = c.oid AND k.contype = 'p')
UNION ALL
SELECT 'sin ninguna FK', c.relname
  FROM pg_class c WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace
   AND NOT EXISTS (SELECT 1 FROM pg_constraint k WHERE k.contype = 'f' AND c.oid IN (k.conrelid, k.confrelid))
 ORDER BY 1, 2;

SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint
 WHERE conrelid = 'membership'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) ILIKE '%role%';

SELECT relreplident FROM pg_class WHERE relname = 'organization_cobertura';
```

**El uso en el código** (segunda pasada, la que encontró `need.commune_cut`):

```bash
grep -rnE '\b(<columna>)[[:space:]]*(=|IN )[[:space:]]*(\$|ANY|\()' apps/api/src packages/auth/src --include=*.ts \
  | grep -v '\.test\.\|/demo/\|/pruebas/' | grep -v 'SET \|EXCLUDED'
grep -rnoE 'DELETE FROM [a-z_]+' apps/api/src packages/auth/src --include=*.ts | grep -v '\.test\.\|/demo/\|/pruebas/'
```
