# Diseño de la segunda barrera de la necesidad (#335) — sin migración

| | |
|---|---|
| Fecha | 05-10-2026 |
| HEAD medido | `main` en `87d134cfd049fe6b272c984c0862c5a1efcb8cc5` (`87d134c`), 71 migraciones en `db/migrations`. Mientras se medía, otra sesión llevó `main` a `65540b5` (gobernanza); `git diff --stat 87d134c 65540b5 -- db apps packages` no devuelve nada |
| Qué es | **Un diseño.** Resuelve el dictamen del supervisor sobre B-03, B-04 y B-07 (`BRECHAS.md`) antes de escribir DDL |
| Qué NO es | No hay migración, ni fichero en `db/`, ni línea en `SELLOS.txt`, ni cambio en `apps/`. **Nada está aplicado en ninguna base que quede en pie** |
| Dónde se midió | Clones desechables `vt_d335_*` de `vt_ci_modulos` y `vt_ci_tenants` (contenedor `vt_postgres`, `127.0.0.1:55432`, PostgreSQL 18.6), **borrados al terminar** (control: 0 bases `vt_d335%`). Datos existentes: `vt` y `vt_dev` locales, en `BEGIN READ ONLY` |
| Producción | **NO MEDIDO.** Ni esquema, ni datos, ni propietarios. La consulta que el dueño tendría que correr está en §6.3 |
| No se corrió | `pnpm verify`, `pnpm gate`, `pnpm e2e`, ni la suite del API. Lo que se dice del API sale de leer el código en `87d134c` |
| Consolidación (06-10-2026) | §4, §5 y §7 reescritos con las nueve condiciones de §13.5, sobre un ensayo del DDL fuera del árbol: bases `vt_335_*` construidas desde las 71 migraciones de `803ab82` y borradas al terminar (control: 0 bases `vt_335%`). Sigue sin haber migración sellada, fichero en `db/` ni cambio en `apps/`. Guiones y salidas: `ensayo-335/` |

Insumos: `BRECHAS.md` (B-03, B-04, B-07), `RECONCILIACION_HEAD_2026-10-05.md`, `experimentos.sql`, `experimentos-HEAD.sql` y sus salidas, de esta misma carpeta. Este documento no los sustituye ni los edita.

Nada de esto contesta P-04, P-05, P-31 ni P-32. Las preguntas que el diseño no puede cerrar están en §8, sin respuesta.

---

## 0. Lo que el revisor tiene que saber antes de leer el resto

Cinco hallazgos de esta pasada cambian cómo se escribiría la migración. Los cinco están medidos.

> **Consolidación del 06-10-2026.** Esta sección es de la fase 1 y se conserva. Tres cosas suyas ya no valen, y mandan §4 a §7: (a) H-2: el disparador ya no compara la organización siempre; con el alcance de revisión declarado sigue aceptando, pendiente de P-32 (§4.4). (b) El remedio de H-1: el recomendado es validar sin el forzado dentro de la transacción (§4.0), no el preflight por organización. (c) En la tabla resumida: SB-1 lleva además `need_id` inmutable; SB-2 es único sólo entre desafíos no cerrados; SB-4 cubre también `UPDATE`; SB-5 cubre también el alta.

| # | Hallazgo | Evidencia | Consecuencia para el diseño |
|---|---|---|---|
| H-1 | **Una clave foránea que añade `vt_migrator` sale «validada» aunque haya filas que la violan.** `need`, `challenge` y `file_asset` llevan RLS forzada; la validación corre como el propietario, sin inquilino, y ve cero filas | V1, W1 (§6.2): `convalidated = true` con un desafío cruzado dentro de la tabla. El índice único sí ve todas las filas (V3) | `VALIDATE CONSTRAINT` no es evidencia. Hace falta un preflight que pase **por** la RLS, organización a organización, o validar con un rol al que la RLS no aplica (§7) |
| H-2 | **Bajo `vt.alcance = 'admisibilidad'` la RLS deja ver necesidades ajenas.** Un trigger que sólo compruebe «la necesidad existe» aceptaría una referencia cruzada | Mutación de control K4n, K4o (§4.4): sin comparar la organización, ACEPTA; comparándola, RECHAZA | El trigger compara `organization_id` de forma explícita. No se apoya en que la RLS acote al inquilino |
| H-3 | **«Una conversión por necesidad» y «lo que haya que retomar se registra como un desafío nuevo» chocan** si el índice único es incondicional | `0036_ciclo_del_desafio.sql:262-263`; caso K1g: con el primer desafío cerrado, el segundo se rechaza | Es coherente con el API de hoy (la necesidad queda `converted` para siempre). Si el dueño quiere reconversión tras un cierre, el índice cambia de forma (§8, pregunta 4) |
| H-4 | **En `vt_dev` la historia ya está huérfana:** 706 de 1.163 eventos de bitácora de necesidad, 115 de 193 usos de IA y 4.495 de 4.743 orígenes de campo nombran una necesidad que no existe. En `vt`, cero | §6.1 | Ninguna validación retroactiva sobre las polimórficas pasa en `vt_dev`. La propuesta valida **al escribir**, no lo que ya está |
| H-5 | **Tres suites SQL de `db/tests` cambian de resultado**, y se sabe cuáles | §5.2: con las etapas 1 y 2, 23 de 23 en verde; con la 3, 21 de 23 | La migración de la etapa 3 tiene que tocar `cross-tenant.sql:88-94` y el caso ADM-07e en el mismo cambio |

### Tabla de propuestas, resumida

| Referencia | Propuesta | Riesgo principal |
|---|---|---|
| `challenge.need_id` | SB-1: clave foránea **compuesta** `(need_id, organization_id)` → `need (id, organization_id)`, sin acción al borrar | La validación en falso de H-1 |
| `challenge.need_id` | SB-2: **índice único parcial** sobre `need_id` donde no es nulo | Cierra la reconversión tras un cierre (H-3) |
| `file_asset.need_id` | SB-3: la misma clave compuesta | H-1; y una fila cruzada existente no la puede corregir el rol de la aplicación (tabla append-only) |
| `audit_event`, `ai_interaction`, `field_origin`, `meeting`, `knowledge_asset` (par tipo + id) | SB-4: **trigger de validación en la escritura**, de invocador, que compara la organización y no impide el borrado posterior | No valida lo ya escrito; rechaza a quien escriba sin inquilino; pruebas con necesidades inventadas |
| `need.original_text`, `need.visibility`, `need.created_by` | SB-5: `UPDATE` **por columnas** para `vt_app_runtime`; esas tres quedan fuera | Una columna nueva que el API actualice y nadie conceda es un 500 |
| `need` (borrado) | SB-6: `REVOKE DELETE` a `vt_app_runtime` | Dos suites cambian de expectativa (H-5) |
| `ai_suggestion.need_id` | Nada: ya es compuesta | — |
| ids dentro de `jsonb` | Nada: se queda sólo en el API (§3) | — |

---

## 1. Qué impide hoy cada cosa, y dónde

Todo lo que sigue es lectura de código en `87d134c`. Ninguna ruta se atacó por HTTP.

| Invariante | Dónde lo impide el API | Qué hace el motor hoy |
|---|---|---|
| El desafío nacido de una necesidad es de la misma organización | `convertirEnDesafio` lee la necesidad bajo `withTenantContext` y escribe `ctx.organizationId` (`apps/api/src/modules/needs/need.service.ts:681-692`) | Acepta el cruzado (E1, H1b) |
| Una conversión por necesidad | La misma función toma `SELECT … FOR UPDATE` y rechaza si `status = 'converted'` (`need.service.ts:685-688`) | Acepta el segundo desafío (E2b) |
| El desafío directo no nombra necesidad | `crearDesafio` escribe `need_id` `NULL` literal (`apps/api/src/modules/challenges/challenge.service.ts:107-108`) | — |
| El documento es de la organización de su necesidad | La subida comprueba `needVisible` con alcance propio y escribe `ctx.organizationId` (`apps/api/src/controllers/documents.controller.ts:143-145`; `apps/api/src/db/file-asset.repository.ts:86-90`) | Acepta el cruzado (H1a) |
| La bitácora nombra una necesidad que existe | Los llamadores pasan el id de una necesidad que acaban de leer o crear (`need.service.ts:292`, `:675`, `:698`; `needs.controller.ts:522`, `:594`, `:771`; `documents.controller.ts:266-277`) | Acepta una inexistente y un tipo que no es tabla (H4a, H4b) |
| El uso de IA nombra una necesidad que existe | `registrarInteraccion` recibe el id de la ruta ya validada (`apps/api/src/modules/ai/usage.service.ts:57`; `needs.controller.ts:555`, `:614`) | Acepta (H4e, H4f) |
| El origen de un campo es de una necesidad que existe | `marcarOrigen` se llama tras leer o crear la necesidad (`apps/api/src/modules/needs/origen-del-dato.ts:82`; `needs.controller.ts:325`, `:424`, `:780`) | Acepta (H4c) |
| La reunión cuelga de algo que existe | `SELECT 1 FROM <tabla> WHERE id = $1` bajo RLS antes del alta (`apps/api/src/modules/meetings/meeting.service.ts:204-212`) | Acepta (H4g) |
| La procedencia de un activo existe | **Nadie.** `crearActivo` valida el tipo y que tipo e id vengan juntos, y nada más (`apps/api/src/modules/knowledge/knowledge.service.ts:143-171`) | Acepta (H4h) |
| `original_text` no se reescribe | Sólo el alta lo escribe (`need.service.ts:275-284`); `guardarBorrador` no lo lista (`:617-642`) | Acepta el `UPDATE` (E3c) |
| Guardar no cambia `visibility` | Ninguna sentencia del API escribe `need.visibility`; nace `private` por el valor por defecto de `0002_need_challenge_audit.sql:37` | Acepta el `UPDATE` (E3d, H8c) |
| La necesidad no se borra | No existe la ruta ni la política: `need.create`, `need.view`, `need.update`, `need.convert` y `need.export` son las cinco (`apps/api/src/guards/policy.guard.ts:67-77`); ningún `@Delete` en `needs.controller.ts` | `vt_app_runtime` tiene `DELETE` (`0003_roles_rls.sql:28`) y el motor acepta (E5a) |

La fila de `knowledge_asset` responde un «no medido» de la reconciliación: el API **no** comprueba que la necesidad de procedencia exista. Es la única de las cinco referencias polimórficas sin ninguna barrera.

---

## 2. Operativo o evidencia: la separación que pide el dictamen

No todas las referencias a una necesidad son lo mismo. La propuesta de cada una sale de esta clasificación.

- **Operativa:** el producto la lee para funcionar y la fila se puede corregir. Si la necesidad desaparece, la fila pierde sentido.
- **Evidencia histórica:** constancia de algo que ocurrió. Sólo de alta para el rol de la aplicación. Tiene que poder sobrevivir a la necesidad, y qué pasa con ella entonces es una decisión de retención (§8), no un efecto de una restricción.

| Referencia | Clase | Por qué |
|---|---|---|
| `challenge.need_id` | Operativa | Vínculo de negocio vivo (VT-M03-RF-002). Lo leen la conversión, los indicadores y las políticas de la 0081 |
| `file_asset.need_id` | Evidencia documental | `0007_file_asset.sql:42-44`: «Evidencia documental APPEND-ONLY»; su retiro es «una decisión FUTURA del dueño» |
| `ai_suggestion.need_id` | Operativa, efímera | `0055_sugerencias_de_ia.sql:55-61`: «borrador de trabajo con la vida de una sesión de edición». Por eso su cascada es legítima y no es el patrón a copiar |
| `audit_event` | Evidencia histórica | VT-SEC-AUD-001; sin `UPDATE` ni `DELETE` para el rol (`0003_roles_rls.sql:30-31`) |
| `ai_interaction` | Evidencia histórica | `0022_registro_de_ia.sql:26-31`: «Sin UPDATE y sin DELETE […] se corrige añadiendo» |
| `field_origin` | Operativa | `0044_origen_del_dato.sql:35-40`: guarda de dónde vino «lo que hay AHORA»; cada aplicación reemplaza la fila. Sin `DELETE` para el rol |
| `meeting` | Operativa | Se edita; el sujeto es opcional (`0016_reuniones_y_acuerdos.sql:88-90`). Sus actas sí son de sólo alta |
| `knowledge_asset.source_*` | Evidencia de procedencia | VT-M11-RF-008: se fija al crear y no está en el `GRANT UPDATE` por columnas (`0020_repositorio_de_conocimiento.sql:182-190`) |

---

## 3. Tabla de referencias

Una fila por referencia a `need`. «Motor hoy» cita los casos de `salida-experimentos-HEAD.txt`. La columna de propuesta remite a §4.

| # | Referencia | Clase | Organización: ¿la lleva?, ¿coincide con la de la necesidad? | Nulabilidad | Quién la escribe | Motor hoy | Propuesta |
|---|---|---|---|---|---|---|---|
| 1 | `challenge.need_id` | Operativa | Sí (`organization_id` NOT NULL). Debe coincidir; hoy sólo lo asegura el API | Nulable: `NULL` es el desafío directo (VT-M03-RF-003) | `need.service.ts:690`; `challenge.service.ts:107` (siempre `NULL`) | Clave simple. Acepta cruzado (E1) y duplicado (E2b); rechaza inexistente | **SB-1** clave compuesta con la organización · **SB-2** índice único parcial |
| 2 | `file_asset.need_id` | Evidencia documental | Sí. Debe coincidir | Nulable: o `need_id` o el par, nunca los dos (`file_asset_un_solo_dueno`) | `file-asset.repository.ts:86` | Clave simple. Acepta cruzado (H1a); rechaza inexistente (H4i) | **SB-3** clave compuesta con la organización |
| 3 | `ai_suggestion.need_id` | Operativa, efímera | Sí, y el motor ya lo impone | NOT NULL | `apps/api/src/modules/ai/sugerencias.repo.ts:131` | Compuesta, `ON DELETE CASCADE`. Rechaza cruzado (E1c) | **Nada.** Ya es el patrón. Su cascada no se toca ni se copia |
| 4 | `audit_event (subject_type, subject_id)` | Evidencia histórica | Sí. Para sujeto `need` siempre es la de la necesidad (el API escribe `ctx.organizationId`). La única escritura entre organizaciones es de sujeto `challenge` (`0081_…:353-364`) | Los dos nulables (eventos de sesión, `audit.service.ts:154`) | `need.service.ts:118`; `audit.service.ts:53`, `:204` | Sin clave ni CHECK. Acepta inexistente y tipo inventado (H4a, H4b) | **SB-4** trigger de validación en la escritura. Con tipo `need`, el id es obligatorio |
| 5 | `ai_interaction (subject_type, subject_id)` | Evidencia histórica | Sí. Coincide | `subject_type` NOT NULL; `subject_id` nulable por diseño (`usage.service.ts:42`) | `usage.service.ts:57` | Sin clave ni CHECK. Acepta (H4e, H4f) | **SB-4**, sólo cuando el id viene: un id nulo se sigue admitiendo |
| 6 | `field_origin (subject_type, subject_id)` | Operativa | Sí, y está en la clave primaria. Coincide | NOT NULL los dos | `origen-del-dato.ts:82` (alta o reemplazo) | CHECK del tipo (`need`, `challenge`). Acepta inexistente (H4c) | **SB-4** |
| 7 | `meeting (subject_type, subject_id)` | Operativa | Sí. Coincide: el API busca el sujeto bajo la RLS del inquilino | Nulables, los dos a la vez (`meeting_subject_coherente`) | `meeting.service.ts:222` | CHECK del tipo. Acepta inexistente (H4g) | **SB-4**, también al cambiar el sujeto por `UPDATE` |
| 8 | `knowledge_asset (source_type, source_id)` | Evidencia de procedencia | Sí. **Nadie comprueba que coincida** | Nulables, los dos a la vez | `knowledge.service.ts:156` | CHECK del tipo (cinco valores). Acepta inexistente (H4h) | **SB-4**, y además la comprobación que falta en el API |
| 9 | `meeting_participant`, `meeting_agreement`, `meeting_minutes` | — | Heredan de `meeting` por clave foránea | — | — | No nombran la necesidad | **Nada.** La referencia vive en `meeting` |
| 10 | `audit_event.detail` (`jsonb`) | Evidencia histórica | — | — | `audit.service.ts:62` (`subjectId` en todo evento); `documents.controller.ts:272-273` (`needId`, `organizationId`) | El catálogo no lo ve | **Nada: se queda sólo en el API.** Es una copia del sujeto dentro de la propia evidencia; la valida `validarDetalle` en la forma, no en la existencia. Atarla al motor exigiría extraer la clave del documento en un trigger por cada tipo de evento |
| 11 | `idempotency_record.response_body`, `privacy_request.detalle` (`jsonb`) | — | — | — | — | — | **NO MEDIDO** qué ids llevan. Fuera de este diseño (§10) |

Sobre la fila 10, medido en §6.1: en `vt_dev` las claves `subjectId` (7.487 eventos) y `needId` (168) existen en `audit_event.detail`; en `vt`, 168 y 23. Son las dos claves que pueden llevar un id de necesidad.

Un dato que no es de integridad pero conviene tener a la vista: un activo de conocimiento publicado con visibilidad de ecosistema lo lee otra organización (`0020_…:166-170`), con su `source_id`. Si la procedencia es una necesidad, viaja el **identificador** de una necesidad ajena, no su contenido. No se propone nada aquí; queda anotado en §10.

---

## 4. Las propuestas, una a una

> **Consolidado el 06-10-2026** con las nueve condiciones de §13.5, sobre un ensayo del DDL fuera del árbol. Lo que aquí se dice medido se midió ese día en bases desechables `vt_335_*`, construidas desde las 71 migraciones de `803ab82` y ya borradas. Lo que no se midió va rotulado NO MEDIDO.

El DDL ya no se copia en este documento. Son los ficheros de `ensayo-335/ddl/`, rotulados **borrador del ensayo**: literalmente lo que se aplicó. No están sellados ni viven en `db/migrations`.

Los casos son los de `ensayo-335/casos-335-fase2.sql` (F1 a F5), corridos sobre la base tal cual y sobre una copia con los cinco borradores (`salidas/casos.antes.txt`, `salidas/casos.despues.txt`):

| 112 veredictos | ACEPTA | RECHAZA |
|---|---|---|
| HEAD | 103 | 9 |
| Con 0084 a 0088 | 57 | 55 |

Cambian 61 líneas: 46 pasan de ACEPTA a RECHAZA, 4 siguen rechazándose por otro motivo y 11 son pasos de deshacer que ya no tienen qué deshacer. **Ninguna pasa de RECHAZA a ACEPTA.**

Cada línea del diseño tiene una mutación de control que la quita (`ensayo-335/mutaciones/`). Las once cambiaron exactamente los casos que anuncian y ninguno más (`salidas/mutaciones.txt`):

| Mutación | Qué quita | Casos que cambian |
|---|---|---|
| m1 | La función deja de comparar la organización | 1: F4.8b |
| m2 | Con el alcance declarado, acepta sin mirar la necesidad | 6: F4.5a a F4.5e, F4.6h |
| m3 | Compara la organización siempre (la forma de la fase 1) | 6: F4.6a a F4.6e, F4.6g |
| m4 | `need_id` deja de ser inmutable | 10: F1.h, F1.k, F1.m y F1.t aceptan; F1.i lee el borrador; F1.s cambia de motivo; cuatro pasos de deshacer |
| m5 | Índice incondicional (fase 1) | 1: F2.d |
| m6 | Disparador de `field_origin` sólo en `INSERT` (fase 1) | 3: F4.7a, F4.7d y un deshacer |
| m7 | `INSERT` sobre la tabla `need` entera (fase 1) | 5: F5.2a a F5.2e |
| m8 | Sin la clave compuesta de `challenge` | 2: F1.o, F1.q |
| m9 | Sin la clave compuesta de `file_asset` | 2: F3.d, F3.e |
| m10 | `ai_interaction` exige el id | 1: F4.2c |
| m11 | Disparadores de `audit_event` y `knowledge_asset` sólo en `INSERT` | 4: F4.7l, F4.7n y dos deshacer |

### 4.0 La forma de todo paso (condiciones 1 y 3 de §13.5)

Cada migración es una transacción, en este orden:

1. `SET LOCAL row_security = off` y `SET LOCAL lock_timeout = '10s'`. El primero es el cable trampa: una lectura que la RLS filtraría da error en vez de cero filas. El segundo acota la espera del bloqueo; no estaba en el borrador del 05-10.
2. Comprobación de propietario, con una excepción que dice de quién es la tabla (N-2).
3. Si el paso valida una clave o tiene que nombrar filas: `LOCK TABLE … IN ACCESS EXCLUSIVE MODE` y `NO FORCE ROW LEVEL SECURITY` en las tablas implicadas.
4. Recuento de violaciones **con identificadores**. Si hay alguna, excepción que las nombra. No corrige nada.
5. El cambio, idempotente (`DROP … IF EXISTS` y alta; `CREATE OR REPLACE`).
6. `FORCE ROW LEVEL SECURITY` otra vez.
7. Postcondición sobre el catálogo, que aborta. `convalidated` no se usa como evidencia.

El preflight organización a organización (camino A de la fase 1) queda como red adicional y no se escribió: dentro de esta ventana el recuento ve la tabla entera.

Medido con `ensayo-335/prueba-migraciones.sh`: **0 fallan | 59 pasan** (`salidas/prueba-migraciones.txt`).

| Qué se probó | Resultado |
|---|---|
| 0084 con un desafío cruzado entre 51 | Aborta, nombra el desafío, y la huella del volcado de esquema es la misma antes y después. Las dos tablas siguen forzadas y la fila sigue ahí |
| La forma ingenua (`ADD CONSTRAINT` a secas, como `vt_migrator`) | Entra con la fila dentro y queda `convalidated = t`: el falso verde de H-1 |
| El borrador sin el recuento | Aborta igual, por la validación real de la clave (23503) |
| El borrador sin el `NO FORCE` de `need` | Error del cable trampa («query would be affected by row-level security policy»), con y sin recuento |
| Sin `NO FORCE`, sin cable trampa y sin recuento | Entra con la fila dentro: hacen falta los tres |
| Sin reponer el `FORCE` | La postcondición aborta y la tabla sigue forzada |
| 0086 con un documento cruzado | Aborta, lo nombra y no lo toca. La ingenua entra |
| 0085 con dos desafíos vivos de una necesidad | Aborta y nombra la necesidad y sus desafíos. Un `CREATE UNIQUE INDEX` a secas también falla, pero bajo RLS forzada el motor dice sólo «Duplicate keys exist», sin la clave |
| N-2: la tabla es de otro propietario, en los cinco pasos | Los cinco abortan diciendo de quién es. Esquema idéntico |
| Las cinco sobre datos válidos (102 necesidades, 50 desafíos con necesidad, 50 documentos) | Aplican como `vt_migrator`, las ocho tablas quedan forzadas y no se pierde ninguna fila |
| La ventana sin forzar | Dentro, el propietario ve las 102 necesidades. Otra sesión ve el catálogo con `need` forzada y su `SELECT` se queda esperando el bloqueo. Al terminar, `vt_migrator` sin inquilino vuelve a ver 0 filas |

El paso mueve la postura de RLS, pero ninguna otra sesión lo ve: el cambio de catálogo no está confirmado y el bloqueo exclusivo dura hasta el final. Es la última fila de la tabla.

Además: las cinco aplicadas dos veces seguidas sobre base vacía salen con 0 las dos veces; la huella RLS coincide con `db/huella-rls.txt` (73 tablas) antes y después; siguen siendo 73 tablas y 3 vistas.

### 4.1 SB-1 · `challenge`: la clave lleva la organización y `need_id` es del alta (0084)

**Decisión.** Clave foránea compuesta `(need_id, organization_id)` hacia `need (id, organization_id)`, sin acción al borrar, **y en el mismo paso `need_id` inmutable** (condición 2; N-1). Con `need_id` nulo la clave no se evalúa: el desafío directo no cambia.

**Por qué van juntas.** Sin la inmutabilidad, la dueña reapunta un desafío enviado a un borrador suyo y quien revisa lee ese borrador, porque la lectura de la 0081 sigue a `challenge.need_id`. Medido en HEAD: F1.h acepta y F1.i lee 1 fila.

**Por qué no rompe las lecturas de la 0081 y la 0083.** `vt_necesidad_en_revision` ya filtra por la misma organización (`0082_admisibilidad_solo_lo_enviado.sql:289-290`); la 0083 no toca `challenge`; la decisión de quien revisa no mueve `need_id` ni `organization_id`; y la comprobación de la clave al escribir no pasa por las políticas de quien escribe. Medido en §5.

**El disparador.** `BEFORE UPDATE`, con `WHEN (NEW.need_id IS DISTINCT FROM OLD.need_id)`. Rechaza todo cambio, también de nulo a un valor. Ata a todos los roles, también al propietario: corregir un vínculo exige apagarlo, que es un acto deliberado. Lleva código de `CHECK` y nombre de restricción (`challenge_need_id_inmutable`) para que el API pueda traducirlo; los otros disparadores de `challenge` usan P0001.

| Lado | Caso | HEAD | Con la 0084 |
|---|---|---|---|
| Válida | La conversión como la hace el API (F1.a a F1.c); desafío directo (F1.d); editar sin tocar `need_id` (F1.f); escribir el mismo valor (F1.g) | Acepta | Acepta |
| Huérfana | `need_id` inexistente (F1.e) | Rechaza | Rechaza |
| Cruzada | La empresa C sobre una necesidad de A, sin alcance (F1.o) | Acepta | Rechaza (23503) |
| Cruzada, con lectura abierta | La universidad lee la convertida (F1.p: 1 fila) y crea un desafío propio sobre ella (F1.q) | Acepta | Rechaza (23503) |
| Inmutable | Reapuntar el enviado a un borrador (F1.h); soltar el vínculo (F1.k); colgar un directo (F1.m); el propietario con inquilino (F1.t) | Acepta | Rechaza (23514) |
| Inmutable | Quien revisa reapunta al decidir (F1.s) | Rechaza | Rechaza |
| Consecuencia | El operador lee el borrador (F1.i) | 1 fila | 0 filas |

**Residuo.** La clave simple `challenge_need_id_fkey` y el índice no único sobre `challenge (need_id)` de `0002_need_challenge_audit.sql:78` quedan redundantes. Retirarlos es posterior y aparte.

### 4.2 SB-2 · A lo sumo un desafío vivo por necesidad (0085, forma provisional)

**De dónde sale.** El criterio de aceptación de S-007: «volver a convertir la misma need → 409 `VT_NEED_ALREADY_CONVERTED`» (`specs/001-vs01/spec.md:53`; `specs/001-vs01/contracts/openapi.yaml:405`; origen VT-M03-RF-002). La spec no dice «una necesidad tiene como máximo un desafío para siempre».

**Decisión, provisional por resolución del supervisor (06-10).** Índice único parcial sobre `need_id` **sólo entre los desafíos no cerrados** (`need_id IS NOT NULL AND status <> 'closed'`). No contesta la pregunta 4 de §8: la 0036 dice que «lo que haya que retomar se registra como un desafío nuevo» (`0036_ciclo_del_desafio.sql:262-263`) y el índice no lo cierra. El API sigue respondiendo 409, porque la necesidad queda `converted` y eso lo comprueba el servicio.

**Reversa.** Si el dueño decide que no hay reconversión, se reemplaza por el índice incondicional. Si para entonces hay dos desafíos de una necesidad, la creación falla con ruido.

**El nombre cambia.** `challenge_un_desafio_vivo_por_necesidad`, no `challenge_una_conversion_por_necesidad`: con esta forma el índice no impone una conversión por necesidad, y un nombre que dice más de lo que hace es lo que 13.5 punto 2 pedía evitar. La traducción en el API (§7) usa el nombre nuevo.

**Depende de la 0084.** Cerrado es terminal (`challenge_ciclo_de_vida`) y `need_id` no cambia: con las dos cosas, «a lo sumo un desafío vivo por necesidad» no tiene rodeo.

| Caso | HEAD | Con la 0085 |
|---|---|---|
| Segundo desafío vivo sobre la misma necesidad (F2.a) | Acepta | Rechaza (23505) |
| Con el primero **cerrado**, un desafío nuevo (F2.d) | Acepta | **Acepta**: es la forma provisional |
| Y con ése vivo, un tercero (F2.e) | Acepta | Rechaza (23505) |
| Desafíos directos (F2.f) | Acepta | Acepta |

**Por qué este paso también quita el forzado.** El borrador del 05-10 lo proponía «sólo para nombrar los duplicados». Se ensayó primero sin tocar el forzado, suponiendo que el motor nombraría la clave duplicada. Medido que no: bajo RLS forzada dice «Duplicate keys exist» y nada más. Con un índice no hay falso verde; lo que falta es el nombre, y el recuento lo da.

### 4.3 SB-3 · `file_asset.need_id` (0086)

La misma forma que la 0084, sin el disparador. El `CHECK` `file_asset_un_solo_dueno` no cambia.

| Caso | HEAD | Con la 0086 |
|---|---|---|
| La dueña sube un documento a su necesidad (F3.a); documento de un desafío, `need_id` nulo (F3.b) | Acepta | Acepta |
| `need_id` inexistente (F3.c) | Rechaza | Rechaza |
| Documento de C sobre una necesidad de A (F3.d) | Acepta | Rechaza (23503) |
| La universidad sube un documento propio a la convertida que lee (F3.e) | Acepta | Rechaza (23503) |

`file_asset` es evidencia de sólo alta. Si en una base existe un documento cruzado, la migración aborta y lo nombra; no lo corrige ni lo borra (§8, pregunta 6).

### 4.4 SB-4 · Las referencias por tipo + id (0087)

Una clave incondicional no cabe: `subject_id` nombra, según `subject_type`, una necesidad, un desafío, un proyecto, una membresía o el propio inquilino.

| Opción | Qué es | Qué cuesta o qué no cierra |
|---|---|---|
| **O1 · Disparador de validación al escribir** | El motor comprueba que la necesidad nombrada existe y está al alcance de quien escribe. No crea dependencia | No valida lo ya escrito. Rechaza a quien escriba sin inquilino. No cubre otros tipos |
| O2 · Columna generada y clave real | Una columna `need_id` generada desde el par, con clave foránea. Medido viable sin tocar el API ni la clave primaria (N-3): la fase 1 sobreestimaba el coste | El coste no es la migración: es que **obliga a elegir una acción al borrar**, y eso es la pregunta 1 de §8 |
| O3 · Sólo en el API | No se cambia el esquema | No cierra B-04 |
| O4 · `CHECK` del vocabulario del tipo | Lista cerrada de tipos | 19 tipos en uso; es de otro alcance |

**Decisión.** O1 para las cinco tablas. O2 queda escrita y ensayada para `field_origin` como **propuesta aplazada** (§4.7). `meeting` se queda con el disparador: una clave sin acción haría imborrable una necesidad con reunión y una cascada se llevaría la reunión con sus actas, que son de sólo alta.

**La regla.** La necesidad tiene que ser **visible para quien escribe** (la función es de invocador y lee `need` con su RLS) y, además, o es de la organización de la fila, o la transacción declaró `vt.alcance = 'admisibilidad'`. La fase 1 comparaba la organización siempre, y con eso contestaba por omisión la pregunta 8 de §8 (N-8). Resolución del supervisor (06-10): se sigue aceptando lo que HEAD acepta.

| Caso | Qué | Esperado | Medido | Qué lo sostiene |
|---|---|---|---|---|
| 1 | Cruzada **sin** alcance: el operador escribe filas propias sobre una necesidad de A | Rechaza | F4.4a a F4.4e, las cinco tablas (HEAD las aceptaba) | La RLS de `need`: sin alcance no hay necesidad ajena visible. Para quien no está sujeto a la RLS, la comparación de organización: F4.8b, que m1 vuelve ACEPTA |
| 2 | Cruzada **con** alcance sobre una necesidad **no legible** (un borrador) | Rechaza | F4.5a a F4.5e y F4.6h | Que la función mire aunque haya alcance: m2 las vuelve ACEPTA |
| 3 | Cruzada **con** alcance sobre una **legible** | Acepta. **Sigue aceptándose, pendiente de P-32** | F4.6a a F4.6e (operador) y F4.6g (universidad) | La rama del alcance: m3 las vuelve RECHAZA |

Dicho sin adornos: para el rol de la aplicación, hoy, la comparación de organización es redundante con la RLS (m1 sólo cambia F4.8b). Se queda porque ata a quien no está sujeto a la RLS y a cualquier política de lectura futura que no exija el alcance.

**El caso 3 es lo que el motor acepta, no una función del producto.** Leído en el código, no atacado por HTTP: `withAdmissibilityReviewContext` retira el alcance al terminar (`packages/auth/src/db-context.ts:121-122`) y las tres rutas que lo declaran para `need` y `file_asset` sólo leen (`needs.controller.ts:381-392`, `documents.controller.ts:163-192`). Hoy ninguna ruta escribe historia sobre una necesidad ajena. La reversa, si P-32 dice que no: borrar la segunda mitad del `OR` de las dos funciones.

Lo que sigue sin abrirse: una fila a nombre de la **dueña** escrita por quien revisa (F4.6f: la rechaza la RLS de la tabla, 42501).

**Cobertura.** `INSERT` y también `UPDATE` del tipo, del id o de la organización, en las cinco (condición 4, mínimo). En `field_origin` y `meeting` el rol de la aplicación puede actualizar esas columnas: F4.7a, F4.7d, F4.7f y F4.7h pasan de ACEPTA a RECHAZA. En las otras tres hoy no puede; el disparador no depende de que siga sin poder (F4.7l, F4.7n, como propietario). El borrador del 05-10 lo pedía sólo para dos tablas.

**Nulabilidad.** `audit_event` de tipo `need` sin id se rechaza (F4.2e). `ai_interaction` sin id se sigue admitiendo (F4.2c): la columna es nulable por diseño y `m12-el-gasto-no-se-edita.sql` siembra cinco filas así. Lo que no es de tipo `need` no cambia (F4.2a, F4.2b, F4.2d).

**Otras decisiones.** De invocador, no `SECURITY DEFINER` (LEARN-040). Sin bloqueo de la fila de la necesidad. El mensaje no distingue «no existe» de «no está a tu alcance». Código de clave foránea y nombre de restricción (`<tabla>_sujeto_need_valido`, `knowledge_asset_procedencia_need_valida`) para `traducirRestricciones` (`apps/api/src/common/errores-pg.ts:42`).

**No es integridad referencial.** Garantiza que la referencia era verdadera cuando se escribió. Medido con los disparadores puestos (F4.9): el propietario borra una necesidad con historia y quedan las cinco filas nombrándola, una por tabla. Qué pasa con ellas es la pregunta 1 de §8.

**Coste aceptado.** Quien escriba sin inquilino es rechazado (F4.8a). Una migración de relleno tendrá que fijarlo organización a organización, como la 0082 (`0082_…:152-153`).

### 4.5 SB-5 y SB-6 · Los privilegios de `need` (0088)

| # | Invariante, como la dice la spec | Qué la sostiene en la base | Qué decisión futura podría relajarla |
|---|---|---|---|
| I-1 | «`original_text` inmutable desde que existe» (S-005, `specs/001-vs01/spec.md:38`; VT-AI-01-001) | `UPDATE` por columnas: `original_text` no está | El original de una necesidad que nació sin texto (§8, pregunta 5); rectificación o cancelación (P-04) |
| I-2 | «Guardar jamás cambia `visibility`» (S-005, `spec.md:39`; VT-SEC-VIS-001) | `visibility` no está ni en el `UPDATE` ni en el `INSERT` | El acto de publicar o compartir (#328; P-32; P-05): se concede en la migración que traiga ese acto |
| I-3 | «La Need no se elimina» (S-007, `spec.md:52`) | Sin `DELETE` para el rol de la aplicación | Retención y cancelación (P-04) |

**Decisión.** `REVOKE INSERT, UPDATE, DELETE` sobre la tabla y `GRANT` por columnas:

- `UPDATE`: `title`, `description`, `territory`, `commune_cut`, `status`, `version`, `updated_at`. Las siete que el API actualiza (`need.service.ts:623-659`, `:696`; `apps/api/src/tools/conciliar-territorio.ts:226`).
- `INSERT` (condición 5; N-5): `organization_id`, `created_by`, `title`, `description`, `original_text`, `territory`, `commune_cut`, las siete del alta (`need.service.ts:275-284`), más `id`. El API no manda `id`; las suites de `db/tests` siembran con id fijo como el rol de la aplicación.
- Cerradas en los dos: `visibility`, `created_at`; `busqueda` es generada. `status`, `version` y `updated_at` se actualizan pero no se eligen al nacer.

«Guardar no publica» no es «la visibilidad jamás puede cambiar»: no es un `CHECK` ni un disparador que congele la columna. Y son privilegios, no disparadores, porque ADR-042 define la segunda barrera contra los errores de la aplicación: un disparador ataría también a un procedimiento de rectificación y contestaría una pregunta de privacidad.

| Lado | Caso | HEAD | Con la 0088 |
|---|---|---|---|
| Válida | El alta del API con `RETURNING *` (F5.1a); con id fijo (F5.1b); el guardado (F5.1c); `SELECT … FOR UPDATE` (F5.1d); el reemplazo de sugerencias (F5.1e) | Acepta | Acepta |
| Alta | Nacer con `visibility`, `status`, `version`, `created_at` o `updated_at` elegidos (F5.2a a F5.2e) | Acepta | Rechaza (42501) |
| Guardado | Reescribir `original_text`, `visibility`, `created_by`, `created_at`, `id` (F5.3a a F5.3c, F5.3e, F5.3f) | Acepta | Rechaza (42501) |
| Puerta trasera | `INSERT … ON CONFLICT DO UPDATE SET original_text, visibility` (F5.3g) | Acepta | Rechaza (42501) |
| Borrado | Sin hijas (F5.4a) | Acepta | Rechaza (42501) |

**Lo que este paso no cierra.**

- `UPDATE (status)` sigue concedido porque la conversión lo usa: una necesidad pasa a `converted` sin desafío y vuelve a `draft` (F5.5a, F5.5b). Es B-02, fuera de esta issue.
- `created_by` tiene que poder escribirse en el alta: una necesidad puede nacer con el autor de otra persona (F5.2f). Que sea la identidad de la sesión lo garantiza sólo el API. Que no se reescriba después (`0002_…:17-18`, VT-DAT-011) sí queda cubierto.
- No ata al propietario: reescribe `original_text` y borra (F5.5c, F5.5d). Limitación escrita, no olvido.

**N-2, medido con más alcance del que traía.** Sobre una tabla ajena, `REVOKE` y `GRANT` a secas, como `vt_migrator`:

| El migrador, sobre la tabla ajena… | Resultado |
|---|---|
| no tiene ningún privilegio | Error («permission denied»). Ruidoso |
| tiene privilegios sin opción de concesión | Sale con 0 y 36 avisos. El rol conserva `DELETE`, `UPDATE (original_text)` e `INSERT (visibility)` |
| tiene privilegios **con** opción de concesión | Sale con 0 y **cero avisos**. El rol conserva lo mismo: sólo se revoca lo que uno mismo concedió |

En los dos falsos verdes, la 0088 aborta: por la comprobación de propietario, y sin ella, por la postcondición. Ésta mira el privilegio **efectivo**, columna por columna, de `vt_app_runtime` y de todo rol que sea miembro suyo (quedan fuera los superusuarios y quien pueda actuar como propietario). Aborta también con un `GRANT` directo a `vt_app`, con un `GRANT` a `PUBLIC` y con una columna de `need` que la migración no conoce. Aplicada por el superusuario sobre la tabla ajena, entra y revoca.

**La puerta (condición 6; N-6).** La postcondición sólo corre al aplicar. Una columna futura de `need` necesita una suite en `db/tests` con la lista concedida y la cerrada. **No está escrita ni medida:** es de la etapa 2.2.

**Lo que cuesta, medido.** Dos suites cambian (§5.2). Las dos llevan `ON_ERROR_STOP on` y se detienen en el primer error:

- `db/tests/cross-tenant.sql:88-94`: el `DELETE` sobre la fila de B da «permission denied». Lo que se mide para el rol de la aplicación deja de ser la política y pasa a ser el privilegio.
- `db/tests/m03-admisibilidad-entre-organizaciones.sql`: `:387-390` y `:400-401` insertan con `status`, y la suite se para ahí con 50 de sus 73 veredictos; `:191` (ADM-07e) espera `cero` y recibe `rechazado`.

Reescritas en una copia fuera del árbol (el alta sin `status` más un `UPDATE`; ADM-07e espera el rechazo; el borrado ajeno espera 42501 y la política se sigue midiendo con el propietario, que conserva el `DELETE` y por `FORCE` está sujeto a ella): sobre los borradores, 0 fallan | 2 pasan (7 PASA y 73 PASA); sobre HEAD, 2 fallan | 0 pasan, que es lo que deben.

**N-7, leído y no ejecutado.** `apps/api/src/stress.test.ts:170-200` borra desafíos y necesidades con el rol de la aplicación dentro de un `try/catch` que sólo escribe en consola. Con la 0088 esa limpieza falla en silencio. La frase de la fase 1 («las pruebas borran como `vt_migrator`») era falsa para ese fichero.

### 4.6 La carrera de conversión

Medida en la fase 1 y reproducida por QA con dos conexiones; **no repetida el 06-10**. El API la resuelve con un bloqueo pesimista de la fila: `convertirEnDesafio` lee con `SELECT … FOR UPDATE` (`need.service.ts:685`) y la segunda petición recibe la fila ya `converted` (`:687-688`).

| | Con el candado del API | Sin el candado |
|---|---|---|
| HEAD, sin índice | 1 desafío | **2 desafíos** |
| Con el índice | 1 desafío | 1 desafío; la segunda espera y recibe 23505 |

Esas cifras se midieron con el índice incondicional. Con la forma provisional el resultado es el mismo mientras ninguno de los dos desafíos esté cerrado, que es el caso de la carrera; eso es un razonamiento, no una medición.

Si el índice llega a actuar, hoy el 23505 saldría como 500. La traducción a `VT_NEED_ALREADY_CONVERTED` es código de `apps/` y va en la etapa 2.2 (§7).

### 4.7 Propuesta aplazada · La clave real de `field_origin`

**No entra en la etapa 2.2** (resolución del supervisor, 06-10). Tanto la cascada como «sin acción» contestan la pregunta 1 de §8 por efecto secundario, y §8 nombra los orígenes de campo. Queda **lista para aplicar, pendiente de esa pregunta**: `ensayo-335/ddl/aplazada_field_origin_clave_real_A_cascada.sql` y `…_B_sin_accion.sql`. No tiene número asignado.

**Qué es.** Columna generada almacenada `need_id` (el `subject_id` cuando el tipo es `need`), clave foránea **simple** hacia `need (id)` e índice parcial. La misma forma de §4.0. No lleva la organización: la compuesta rechazaría la fila que el caso 3 de §4.4 sigue aceptando (mutación m12: G2.c y G2.d pasan a RECHAZA). De la organización se sigue ocupando el disparador de la 0087, que va primero; la clave queda detrás (con m6, G2.b la rechaza la clave).

Medido con `ensayo-335/casos-335-field-origin.sql` (`salidas/origen.*.txt`). Las dos variantes aplican como `vt_migrator`, y lo que hace el API no cambia (G1.a a G1.d).

| | A · `ON DELETE CASCADE` | B · sin acción |
|---|---|---|
| Borrar una necesidad con orígenes (el propietario, con el inquilino de la dueña) | Se borra y se lleva sus orígenes (G3.b; G3.c: 0) | Rechaza (23503). Hay que borrar antes los orígenes (G3.d, G3.e) |
| Si otra organización escribió un origen sobre ella (el caso pendiente de P-32) | **La cascada borra también la fila de la otra organización** (G3.i: 0) | El propietario, con el inquilino de la dueña, no ve esa fila: la necesidad no se puede borrar (G3.h rechaza; G3.i: 1) |
| Qué contesta de la pregunta 1 | «Los orígenes se eliminan con la necesidad» | «La necesidad no se borra mientras tenga orígenes» |
| Las 23 suites de `db/tests` | 2 fallan \| 21 pasan: los dos de la 0088 | Igual |
| `check-inventario-organizacion` y `check-inventario-personal` | Salida 0, mismas cifras que en HEAD | Igual |
| Exportación de portabilidad | `SELECT o.*` trae la columna nueva (G1.g). Por HTTP, **NO MEDIDO** | Igual |
| `pnpm docs:inventario` (en una copia fuera del árbol) | Columnas 676 → 677, claves 161 → 162, índices 211 → 212; `docs:check` sigue en VERIFIED_AS_IS | **NO MEDIDO** |
| Las pruebas del API que borran necesidades (25 ficheros) | **NO MEDIDO** | **NO MEDIDO** |
| Una base con orígenes huérfanos (`vt_dev`: 4.495, §6.1) | El paso lleva el recuento que aborta; **NO MEDIDO** con una huérfana sembrada | Igual |

Sin ninguna de las dos, `field_origin` queda con el disparador de la 0087 en `INSERT` y en `UPDATE`, y la huérfana sobrevive al borrado (G3.c: 1).

---

## 5. Regresiones

### 5.1 Las lecturas de la 0081 y la 0083

`experimentos-HEAD.sql`, sin tocarlo, antes y después de los cinco borradores (`ensayo-335/salidas/exp-HEAD.despues.txt`). La corrida de «antes» es idéntica a la parte 2 de `salida-experimentos-HEAD.txt`.

- 53 líneas con veredicto antes y 53 después. **44 idénticas, 9 distintas:** H0.3c, H1a, H1b, H4a, H4c, H4e, H4g, H4h y H8c. Las mismas nueve de la fase 1.
- Del bloque H0 (quién lee una necesidad ajena): 32 líneas, **31 idénticas**. Cambia H0.3c, el `DELETE` de la universidad: de «0 filas» a «permission denied». Sigue sin borrar.

`experimentos.sql`, sin tocarlo: antes, 11 ACEPTA y 2 RECHAZA; después, 3 ACEPTA (E2a, E3b, E6) y 10 RECHAZA. Frente a la fase 1 deja de aceptarse E3a, nacer `converted` sin desafío, por el alta por columnas.

### 5.2 Las suites de `db/tests`

Las 23, cada una sobre un clon propio y con el juez, como las corre la puerta (`ensayo-335/suites.sh`):

| Sobre | Fallan | Pasan | En rojo |
|---|---|---|---|
| HEAD | 0 | 23 | — |
| 0084 a 0087 | 0 | 23 | — |
| 0084 a 0088 | 2 | 21 | `cross-tenant.sql` (5 PASA, error en la línea 94) · `m03-admisibilidad-entre-organizaciones.sql` (50 PASA, 1 FALLA, error en la línea 390) |
| 0084 a 0088 más la variante A | 2 | 21 | Los mismos dos |
| 0084 a 0088 más la variante B | 2 | 21 | Los mismos dos |

Los dos rojos son los previstos. Lo que la fase 1 no había visto es la parada en la línea 390: entonces eran 72 PASA y 1 FALLA, y con el alta por columnas la suite no llega al final. `m03-admisibilidad-solo-lo-enviado.sql` da 22 PASA en las cinco filas.

Las tres primeras filas se midieron con la 0085 en su primera redacción, que creaba el mismo índice sin quitar el forzado; con la redacción final se midieron las dos últimas y la prueba de migraciones. No se repitieron las tres primeras.

### 5.3 El API

**No se corrió la suite.** Se corrió un subconjunto de 41 de sus 155 ficheros (`ensayo-335/api-ficheros.txt`): los 25 que borran necesidades, los que insertan directo en las cinco tablas y los de documentos, conocimiento, reuniones, conversión e IA.

| Corrida | Ficheros | Tests |
|---|---|---|
| HEAD, un proceso y una base | 0 fallan \| 41 pasan | 0 failed \| 833 passed \| 1 skipped |
| HEAD, la misma otra vez | 2 fallan \| 39 pasan | 2 failed \| 831 passed \| 1 skipped |
| 0084 a 0088, un proceso y una base, dos veces | 0 fallan \| 41 pasan, las dos | 0 failed \| 833 passed \| 1 skipped |
| HEAD, un clon por fichero | 1 falla \| 40 pasan | 1 failed \| 832 passed \| 1 skipped |
| 0084 a 0088, un clon por fichero | **NO MEDIDO** | |

Cómo se lee. En un proceso y una base el resultado depende del orden: HEAD dio 41 de 41 y 39 de 41 sobre bases idénticas. Así que «41 de 41 con los borradores, dos veces» dice que ninguno de esos ficheros se puso rojo, y no más. La comparación limpia, un clon por fichero, sólo se hizo para HEAD, y deja un rojo que no es de este diseño: `territorio-de-necesidad-http.test.ts` (T-7) falla en HEAD solo y sobre una base recién hecha. **Que el API responda igual con los cinco borradores sigue NO MEDIDO.**

| Regresión | Estado |
|---|---|
| La conversión por HTTP con su carrera (`stress.test.ts:332`) | Pasó dentro de las corridas de un proceso; sin comparación limpia |
| La exportación de portabilidad por HTTP con la columna generada | **NO MEDIDO** |
| El API con cualquiera de las dos variantes de §4.7 | **NO MEDIDO** |
| La suite completa, `pnpm verify`, `pnpm gate`, `pnpm e2e` | **NO MEDIDO**: son del supervisor |

---

## 6. Datos existentes

### 6.1 Bases locales (sólo lectura)

Medido el 05-10-2026 como superusuario del contenedor, en `BEGIN READ ONLY`, sobre `vt` y `vt_dev` (las dos con 71 recibos). Las dos son locales: `127.0.0.1:55432`.

| Consulta | `vt` | `vt_dev` | Qué restricción tocaría |
|---|---|---|---|
| Necesidades | 18 (12 `draft`, 6 `converted`) | 120 (112 `draft`, 8 `converted`) | — |
| Desafíos; con `need_id`; directos | 6; 6; 0 | 8; 8; 0 | — |
| D1 · Desafío con necesidad de otra organización | **0** | **0** | SB-1 |
| D2 · Necesidades con más de un desafío | **0** | **0** | SB-2 |
| D3 · Documento con necesidad de otra organización | **0** de 23 | **0** de 108 | SB-3 |
| D4 · Necesidad `converted` sin desafío; no `converted` con desafío | 0; 0 | 0; 0 | (B-02, fuera) |
| D5 · `audit_event` de necesidad: total; sin id; huérfanas; cruzadas | 118; 0; **0**; 0 | 1.163; 0; **706**; 0 | SB-4, si validara lo ya escrito |
| D5 · `ai_interaction` de necesidad: total; sin id; huérfanas; cruzadas | 33; 0; **0**; 0 | 193; 0; **115**; 0 | ídem |
| D5 · `field_origin` de necesidad: total; huérfanas; cruzadas | 37; **0**; 0 | 4.743; **4.495**; 0 | ídem |
| D5 · `meeting` y `knowledge_asset` con sujeto necesidad | 0 y 0 | 0 y 0 | ídem |
| D7 · Necesidades con `visibility` distinta de `private` | **0** | **0** | SB-5 |
| D7 · Necesidades con `original_text` nulo | 4 de 18 | 30 de 120 | (I-1, pregunta 5) |

**Lectura.**

- **Ninguna fila local viola SB-1, SB-2, SB-3 ni SB-5.** Las tres claves y el índice entrarían en las dos bases.
- **`vt_dev` tiene 5.316 referencias huérfanas** en tres tablas (706 + 115 + 4.495). No son un defecto del producto: las pruebas del API borran sus necesidades al terminar, como `vt_migrator`, y la historia se queda (`m03-necesidades-http.test.ts:139-140` lo dice de `field_origin`). `vt` no tiene ninguna. SB-4 no las toca porque valida al escribir.
- Las huérfanas de `field_origin` no las puede limpiar el rol de la aplicación: la tabla no le concede `DELETE` (B5). Con la propuesta aplazada de §4.7, esas 4.495 hacen abortar el paso en `vt_dev`.

Para repetirlo. Las consultas son de sólo lectura; hay que correrlas con un rol al que la RLS no aplique, o darán cero (V0):

```sql
BEGIN READ ONLY;
-- D1
SELECT count(*) FROM challenge c JOIN need n ON n.id = c.need_id
 WHERE c.organization_id <> n.organization_id;
-- D2
SELECT need_id, count(*) FROM challenge WHERE need_id IS NOT NULL
 GROUP BY 1 HAVING count(*) > 1;
-- D3
SELECT count(*) FROM file_asset f JOIN need n ON n.id = f.need_id
 WHERE f.organization_id <> n.organization_id;
-- D5, una por tabla (audit_event, ai_interaction, field_origin, meeting; en knowledge_asset, source_*)
SELECT count(*)                                                                   AS total,
       count(*) FILTER (WHERE e.subject_id IS NULL)                               AS sin_id,
       count(*) FILTER (WHERE e.subject_id IS NOT NULL AND n.id IS NULL)          AS huerfanas,
       count(*) FILTER (WHERE n.id IS NOT NULL AND n.organization_id <> e.organization_id) AS cruzadas
  FROM audit_event e LEFT JOIN need n ON n.id = e.subject_id
 WHERE e.subject_type = 'need';
-- D7
SELECT count(*) FILTER (WHERE visibility <> 'private') AS no_privadas,
       count(*) FILTER (WHERE original_text IS NULL)    AS sin_original,
       count(*)                                         AS total
  FROM need;
ROLLBACK;
```

### 6.2 La validación no ve lo que la RLS esconde (H-1)

Medido en un clon de `vt_ci_modulos` sembrado, como superusuario, con tres filas que las restricciones declaran imposibles: un desafío de B sobre una necesidad de A, dos desafíos para una misma necesidad y un documento de B sobre una necesidad de A. Después, todo como `vt_migrator`, propietario de las tablas, sin superusuario y sin `BYPASSRLS`:

| Caso | Qué se hizo | Resultado |
|---|---|---|
| V0 | Contar los desafíos cruzados con un `SELECT` | **0** (la RLS forzada no le deja ver nada) |
| V1 | `ADD CONSTRAINT … FOREIGN KEY` en `challenge`, validando | **Entra. `convalidated = true`.** La fila cruzada sigue dentro |
| V4 | Lo mismo en `file_asset` | **Entra, validada** |
| W1 | `NOT VALID` y después `VALIDATE CONSTRAINT` | **`convalidated = true`** |
| V3 | `CREATE UNIQUE INDEX` con los duplicados dentro | Falla: «could not create unique index». El índice sí ve todo |
| V5 | El mismo `SELECT` de V0 como superusuario | 1 |
| W2 | Contar organización a organización, fijando el inquilino de cada una (el patrón de `0082_…:152-153`) | **1**: lo detecta |
| W3 | Dentro de una transacción: quitar el forzado de RLS en `need` y `challenge`, añadir la clave, volver a forzar | La clave **falla con 23503** y nombra la fila. Tras el fallo las dos tablas siguen forzadas y la clave no existe |
| W4 | Lo mismo con los datos ya limpios | La clave entra validada y las dos tablas quedan forzadas |

**Por qué pasa.** La validación de una clave foránea es una consulta que corre como quien ejecuta el `ALTER TABLE`. El motor da por hecho que el propietario no está sujeto a la RLS; con `FORCE ROW LEVEL SECURITY` sí lo está. Sin inquilino, ve cero filas y no encuentra ninguna violación. Es la trampa que `0036_ciclo_del_desafio.sql:134-144` describe para un `SELECT`, y aquí alcanza a la validación de una clave.

**Lo que no falla.** La comprobación **al escribir** sí es real: las inserciones cruzadas se rechazan (E1, H1a, K3a). El falso verde es sólo sobre las filas que ya estaban.

**Consecuencia.** Una clave «validada» por `vt_migrator` no dice nada de las filas anteriores. Los datos se prueban limpios por otra vía: la forma de §4.0, ensayada el 06-10.

### 6.3 Producción: NO MEDIDO

No se consultó producción. No se sabe si existen filas cruzadas, duplicadas o huérfanas, ni quién es propietario de `need`, `challenge` y `file_asset` allí. Las cifras de L-174 (16 necesidades) son del 01-10 y no se repitieron.

Lo que el dueño tendría que correr, **sólo lectura**, antes de autorizar cualquier paso. Va como el superusuario de la instancia porque `vt_migrator` vería cero filas (V0):

```bash
ssh vt-pg 'psql "${DATABASE_URL%/*}/vt" -X -v ON_ERROR_STOP=1' <<'SQL'
BEGIN READ ONLY;
SELECT current_database(), current_user, inet_server_port();
-- Propietarios y forzado de RLS: decide si H-1 aplica igual allá
SELECT c.relname, pg_get_userbyid(c.relowner) AS propietario, c.relrowsecurity, c.relforcerowsecurity
  FROM pg_class c
 WHERE c.relnamespace = 'public'::regnamespace
   AND c.relname IN ('need','challenge','file_asset','audit_event','ai_interaction','field_origin','meeting','knowledge_asset');
-- Y las consultas D1, D2, D3, D5 y D7 de §6.1, tal cual
ROLLBACK;
SQL
```

Además, `consulta-fk-violadas.sql`, clave por clave, mirando que `ve_todo` salga verdadera (§13.3).

Si D1, D2 o D3 devuelven algo distinto de cero, la restricción correspondiente **no se fuerza**: se dice cuál, con los identificadores, y qué hacer con esas filas es del dueño (§8, pregunta 6).

---

## 7. Plan de aplicación

Cinco migraciones, de la 0084 a la 0088, más una sexta **aplazada**. El siguiente número libre es 0084 (0077, 0078 y 0080 faltan por diseño; la última es la 0083). Un paso, una migración: `migrar.mjs` aplica en orden y se detiene en el primer fallo. Cada una es idempotente y se sella (`git add` del fichero y **después** `node scripts/check-migraciones-selladas.mjs --sellar`), con su suite de ataque en `db/tests` y el juez. Ninguna se aplica en producción sin el ensayo del runbook y orden del dueño.

| Migración | Qué | Quita y repone el forzado en | Postcondición que aborta |
|---|---|---|---|
| 0084 | `challenge`: clave compuesta hacia `need`, y `need_id` inmutable | `need`, `challenge` | Las dos forzadas; la clave con su definición exacta; el disparador encendido, `BEFORE UPDATE` por fila |
| 0085 | `challenge`: índice único parcial entre desafíos no cerrados (provisional, §4.2) | `challenge`, sólo para nombrar los duplicados | El índice existe, es único y válido y tiene el predicado exacto; `challenge` forzada |
| 0086 | `file_asset`: clave compuesta hacia `need` | `need`, `file_asset` | Como la 0084 |
| 0087 | Disparadores de validación en las cinco tablas, en `INSERT` y en `UPDATE` del sujeto | Ninguna: no lee filas | Los cinco existen, encendidos, `BEFORE` por fila, en `INSERT` y `UPDATE` de tres columnas, con función de invocador |
| 0088 | `need`: `INSERT` y `UPDATE` por columnas; sin `DELETE` | Ninguna | El privilegio efectivo, columna por columna, de `vt_app_runtime` y de sus miembros; toda columna clasificada |
| Aplazada | `field_origin`: clave real, variante A o B (§4.7) | `need`, `field_origin` | **No entra en la etapa 2.2.** Pendiente de la pregunta 1 de §8 |

**Orden.** La 0084 antes que la 0085: sin `need_id` inmutable el índice no impide nada. La 0088 la última: es la que cambia suites. Hasta que el dueño conteste la pregunta 1, `field_origin` queda con el mínimo de 13.5 punto 4, que es el disparador de la 0087.

**Paso 0, sin migración.** Correr en producción, en sólo lectura, la consulta de §6.3 y `consulta-fk-violadas.sql`. Si D1, D2 o D3 no dan cero, el paso correspondiente abortará nombrando las filas; qué hacer con ellas es del dueño (§8, pregunta 6).

**`NOT VALID` no se usa.** Con datos limpios no aporta nada, y `VALIDATE CONSTRAINT` hecho por `vt_migrator` da verde sin mirar (W1).

**Lo que cada migración arrastra fuera de `db/migrations`** (etapa 2.2):

| Paso | Además del SQL |
|---|---|
| 0084 | Suite con los casos F1 por los dos lados y las mutaciones m4 y m8 |
| 0085 | Suite con F2 y m5. En `convertirEnDesafio` (`need.service.ts:681-700`), envolver el `INSERT` en `traducirRestricciones` con `challenge_un_desafio_vivo_por_necesidad` hacia `VT_NEED_ALREADY_CONVERTED`. La carrera sin candado, con dos conexiones, va como prueba del API: no cabe en una suite de una sola sesión |
| 0086 | Suite con F3 y m9 |
| 0087 | Suite con los tres casos de §4.4 por tabla y m1, m2, m3, m6, m10 y m11. En `crearActivo` (`knowledge.service.ts:143-171`), traducir `knowledge_asset_procedencia_need_valida`: hoy no hay comprobación previa y el rechazo saldría como 500 |
| 0088 | Reescribir `cross-tenant.sql:88-94` y, en `m03-admisibilidad-entre-organizaciones.sql`, `:191`, `:387-390` y `:400-401` (§4.5). Suite nueva de la puerta con la lista concedida y la cerrada (N-6). En `stress.test.ts:170-200`, limpiar con el propietario y no tragarse el error (N-7) |
| Todas | `pnpm docs:inventario`. Medido en una copia fuera del árbol: claves foráneas 159 → 161, anulables 69 → 71, índices únicos 109 → 110, funciones 24 → 27, disparadores 13 → 19, índices 210 → 211; `docs:check` sigue en VERIFIED_AS_IS. `db/huella-rls.txt` y el conteo de 73 tablas de la puerta no cambian |

**Bases locales.** Antes de aplicar, `consulta-fk-violadas.sql` sobre `vt` y `vt_dev`, mirando que `ve_todo` salga verdadera: **no se ha corrido**. En la fase 1 ninguna fila violaba las tres claves ni el índice en ninguna de las dos (§6.1). La aplazada abortaría en `vt_dev` por sus 4.495 orígenes huérfanos.

**Producción.** El ensayo sobre copia (`docs/operaciones/RUNBOOK_MIGRACIONES_PRODUCCION.md` §3) responde lo que aquí no se sabe: quién es propietario de las ocho tablas, si el recuento encuentra filas, y si algún rol miembro de `vt_app_runtime` tiene concesiones propias. Donde la tabla no sea de `vt_migrator`, el paso aborta diciéndolo y va a mano como superusuario, con su recibo (§4.2 del runbook); medido que la 0088 aplicada por el superusuario sobre una tabla ajena entra y revoca.

**Fuera de la etapa 2.2.** La aplazada de §4.7. Retirar las dos claves simples y el índice no único que quedan redundantes. La clave de la 0037 y el `UPDATE` de la 0046 (§13.3; #339). La nota en ADR-042 y ADR-043 (N-9).

---

## 8. Decisiones que NO son técnicas

Preguntas. Ninguna se contesta aquí.

1. **Retención de la historia.** Cuando una necesidad deja de existir, ¿qué pasa con su bitácora, su registro de uso de IA, sus orígenes de campo, sus reuniones y la procedencia de sus activos: se conservan apuntando a nada (lo que hoy hace el motor), se conservan con una constancia de que la necesidad se retiró, o se eliminan con ella? Depende de la matriz de retención, vacía (`data/privacidad.md:54`; A4-OI-011; P-04). Dueño: Legal + Privacy.
2. **Borrado de una necesidad.** ¿Una necesidad se puede borrar alguna vez? ¿Quién, por qué acto y con qué constancia? La spec sólo dice que la conversión no la elimina. Hoy el API no lo permite y el motor sí, salvo que tenga desafío o documento. SB-6 lo cierra para la aplicación y no dice nada del resto.
3. **Derecho de cancelación y rectificación sobre el texto.** `need.title`, `description` y `original_text` son CL-2 y pueden llevar datos personales incidentales (`data/privacidad.md:15`). ¿«Inmutable» cede ante una solicitud de rectificación o cancelación? De esa respuesta depende que I-1 pueda ser alguna vez un trigger y no sólo un privilegio. P-04.
4. **Reconversión.** Si el desafío nacido de una necesidad se cierra (abandonado o inadmisible), ¿la necesidad puede convertirse otra vez? Hoy no hay camino: queda `converted` para siempre. De la respuesta depende la forma del índice de SB-2.
5. **El original de una necesidad que nació sin texto.** ¿El texto original es el del alta, aunque esté vacío, o el del primer guardado con contenido? Hoy es lo primero, y esas necesidades tienen el original nulo. Producto.
6. **Filas que ya violen una restricción en producción.** Si las hay: ¿se corrigen, se conservan con la restricción sólo para lo nuevo, o se retiran? Un documento cruzado es evidencia append-only.
7. **La acción de publicar o compartir una necesidad.** Qué es, quién la ejecuta y qué constancia deja. SB-5 deja la columna cerrada al guardado y abierta a esa decisión. P-32 (pregunta 1), P-05, #328.
8. **Quién lee la historia de una necesidad ajena.** La 0081 y la 0083 abren la necesidad y sus documentos, no su bitácora ni sus orígenes de campo (`0081_…:92-93`, `0083_…:37-38`). Si eso cambia, SB-4 no lo impide: es de escritura. P-32.

---

## 9. Dónde dudo yo de este diseño

Para el revisor en modo CONTRA: por aquí es por donde atacaría.

1. **SB-4 no es integridad referencial.** Un trigger que valida al escribir y no ata después se puede leer como media barrera. Lo sostengo porque la otra mitad es la decisión de retención; si el revisor cree que al menos `field_origin`, que es operativa y derivada, debería ir con clave de verdad (O2), es una objeción razonable.
2. **La mutación de control cubre una sola línea.** K4n prueba la comparación de organización. No hice una mutación equivalente para la cláusula `WHEN` de cada trigger ni para el caso de `UPDATE` en `meeting` más allá de K4i.
3. **Los privilegios no atan al propietario.** `vt_migrator` puede reescribir `original_text` (K8a) y borrar necesidades. Lo defiendo con ADR-042, pero quien entienda «inmutable» como «nadie» dirá que B-07 no queda cerrada.
4. **H-1 puede tener más alcance del que medí.** Si la validación de una clave es ciega para el propietario, las claves compuestas que migraciones anteriores añadieron a tablas con historia podrían estar validadas en falso. **No lo medí.** Merece issue propia.
5. **`challenge.need_id` sigue siendo mutable por la dueña** (K1h, K1i). «Conserva el vínculo con la necesidad de origen» no queda garantizado por el motor. Lo dejé fuera por no ampliar el disparador del ciclo sin medir sus suites.
6. **El preflight recomendado (camino A) no está escrito.** Medí que el conteo por organización detecta la fila; no medí la migración completa con el bloqueo, el preflight que aborta y la clave. La pieza más delicada del plan es la menos ensayada.
7. **No toqué HTTP.** Todo es motor. Que el API siga respondiendo igual con las tres etapas es una inferencia de leer el código, y el privilegio por columnas es justo el tipo de cambio que rompe una sentencia que nadie recordaba.
8. **`audit_event` con tipo `need` y sin id se rechaza.** Lo decidí con cero filas en dos bases locales. Producción no está medida: si allá hay un escritor que lo hace, sería un 500.
9. **Elegí el índice incondicional en SB-2** apoyándome en que el API no reconvierte. Si la pregunta 4 se contesta «sí», el índice propuesto es un obstáculo, no una barrera.

**Tras la consolidación del 06-10.** La 1 queda como propuesta aplazada, con sus dos variantes medidas (§4.7). La 2 se cubre con once mutaciones (§4). La 5 se cierra: `need_id` es inmutable (§4.1). La 6 se sustituye: el camino escrito y ensayado es el B (§4.0, 59 comprobaciones). La 9 se resuelve con la forma provisional (§4.2). Siguen en pie la 3, la 4 (#339), la 7 y la 8. Dudas nuevas:

10. **No hay comparación limpia del API contra los borradores** (§5.3). Dos corridas en verde de 41 ficheros no la sustituyen: el mismo método dio dos resultados distintos sobre HEAD.
11. **Las preguntas 1 y 8 de §8 se tocan.** El caso 3 de §4.4 deja a quien revisa escribir filas propias sobre la necesidad que lee; con la variante A de §4.7, borrar esa necesidad se las llevaría, y con la B la haría imborrable para su dueña.
12. **Los guiones de `ensayo-335/` no se han vuelto a correr desde el repositorio.** Corrieron fuera del árbol; al entrar sólo se les cambiaron las rutas.
13. **Parte de lo medido es anterior a la redacción final de la 0085** (§5.2). El índice que crea es el mismo, pero no se repitió.

---

## 10. Lo que este diseño NO cubre

- **B-02, el grafo de estados de la necesidad.** El motor sigue aceptando una necesidad que nace `converted` sin desafío (E3a) y que una convertida vuelva a `draft` (E3b). Importa más desde la 0083, porque `converted` abre la lectura a la universidad. No es de #335.
- **Tipos distintos de `need`** en las referencias polimórficas: `challenge`, `project` y el resto. El mismo patrón serviría; no se diseñó ni se midió.
- **Los ids dentro de `jsonb`** (§3, filas 10 y 11).
- **El identificador de una necesidad que viaja en un activo de conocimiento publicado** (§3).
- **La comprobación que falta en el API** para la procedencia de `knowledge_asset`: se anota; arreglarla es código.
- **`INSERT` por columnas en `need`** (K7f) y **`need_id` inmutable en `challenge`** (K1h, K1i).
- **El acto de publicar una necesidad.** No se adelanta ningún mecanismo.
- **Los índices que faltan** en las claves foráneas (B-10, #336). Las dos claves nuevas se apoyan en índices que ya existen para la comprobación al escribir; el coste al borrar una necesidad no se midió.
- **Ninguna migración, ninguna suite nueva en `db/tests`, ningún cambio en `apps/`.**

**Tras la consolidación del 06-10.** El `INSERT` por columnas en `need` y `need_id` inmutable en `challenge` dejan de estar fuera: son parte de la 0088 y de la 0084 (§4.5, §4.1). La última línea sigue valiendo: no hay migración, ni suite en `db/tests`, ni cambio en `apps/`.

## 11. NO MEDIDO

- **Producción**, entera: esquema, datos, propietarios, si la 0079, la 0081, la 0082 y la 0083 están aplicadas.
- **HTTP.** Ninguna ruta. Ni `pnpm verify`, ni `pnpm gate`, ni `pnpm e2e`, ni un solo fichero de la suite del API.
- **Las pruebas del API contra el borrador:** cuántas siembran historia sobre necesidades inexistentes, y si alguna inserta dos desafíos para una necesidad.
- **La migración real de cada paso:** el preflight que aborta, el sellado, el ensayo con propietarios de producción.
- **El alcance de H-1 sobre claves ya existentes** en el repositorio.
- **La historia que sobrevive al borrado, con los triggers puestos.** B3 se midió en HEAD; con el borrador el caso K8b quedó bloqueado por una clave de otra prueba y no se repitió.
- **Rendimiento.** Ningún plan de consulta; el coste del trigger por escritura es una búsqueda por clave primaria, no una cifra medida.
- **`idempotency_record.response_body` y `privacy_request.detalle`:** qué ids llevan.
- **La interacción de la idempotencia** (interceptor global) con una conversión repetida.
- **Las bases `vt_e2e`, `vt_ci` y las demás locales:** sólo se leyeron `vt` y `vt_dev`.
- **`definicion/`** no se recorrió; los requisitos se citan por los identificadores que ya llevan las migraciones y la spec.

### 11.1 Tras el ensayo del 06-10-2026

Dejan de ser NO MEDIDO: la migración de cada paso con su recuento que aborta (§4.0); la historia que sobrevive al borrado con los disparadores puestos (F4.9); `check-inventario-organizacion` y `check-inventario-personal` contra el esquema con los borradores y con cada variante (§4.7).

Siguen NO MEDIDO, o lo son ahora:

- **Producción**, entera. Y `consulta-fk-violadas.sql` sobre `vt` y `vt_dev`.
- **El API contra los borradores, con comparación limpia** (§5.3), y el API con cualquiera de las dos variantes de §4.7. Ninguna ruta HTTP.
- **`pnpm verify`, `pnpm gate`, `pnpm e2e` y la suite completa del API** con los borradores.
- **La suite de la puerta para los privilegios por columna** (N-6): no está escrita.
- **La aplazada sobre una base con orígenes huérfanos:** el recuento que aborta está en el fichero; no se ejercitó.
- **Cómo se revierte cada paso.** Las sentencias están en la cabecera de cada borrador; ninguna se ejecutó.
- **Con la redacción final de la 0085:** los 112 casos, las once mutaciones, `experimentos-HEAD.sql` y las suites sobre 0084 a 0087 y 0084 a 0088 (§5.2).
- **Los guiones de `ensayo-335/` desde su sitio en el repositorio**, y `pnpm docs:inventario` sobre el árbol: se midió en una copia.
- **La carrera de conversión** con el índice en su forma provisional (§4.6). **Rendimiento.**

## 12. Cómo se midió

Todo sobre el contenedor local `vt_postgres` (`127.0.0.1:55432`, PostgreSQL 18.6). Los clones se crearon con `CREATE DATABASE … TEMPLATE vt_ci_modulos` (o `vt_ci_tenants` para `cross-tenant.sql`) y se borraron al terminar.

| Qué | Cómo | Dónde está el guion |
|---|---|---|
| E0…E6, H0…H8 antes y después | `experimentos.sql` y `experimentos-HEAD.sql`, sin editar, sobre un clon con el borrador; comparación con `salida-experimentos-HEAD.txt` | En esta carpeta |
| El borrador | Las tres etapas de §4, aplicadas como `vt_migrator` | Copiado literal en §4 |
| K1…K8 (43 casos) | Como `vt_app_runtime`, en una transacción revertida, con el inquilino y el alcance fijados como lo hace `packages/auth/src/db-context.ts` | **No se entregó.** Los casos están descritos en las tablas de §4 |
| B1…B5 (borrado en HEAD) | Igual, sobre un clon sin borrador | No se entregó |
| V0…V5, W1…W4 (validación) | Siembra como superusuario; el resto como `vt_migrator` | No se entregó; §6.2 describe cada caso |
| La carrera | Dos sesiones de `psql` simultáneas, con y sin el índice, con y sin `FOR UPDATE` | No se entregó; §4.6 |
| Las 23 suites | Un clon por suite, `psql` como superusuario y `node scripts/juzgar-suite-sql.mjs <archivo> <stderr>` | Las suites, en `db/tests` |
| Datos locales | Las consultas de §6.1 | Copiadas en §6.1 |

El encargo pedía un solo documento, y por eso los guiones de los casos K, B, V y W no están en el repositorio: vivieron en un directorio temporal. Si la revisión los quiere repetibles, el sitio natural es esta carpeta, junto a `experimentos-HEAD.sql`.

Lo que **B3** midió, por ser la respuesta directa al punto 2 del dictamen. En HEAD, como `vt_app_runtime`:

| Caso | Resultado |
|---|---|
| B1 · Borrar una necesidad que tiene un documento | RECHAZA (23503, `file_asset_need_id_fkey`) |
| B2 · Borrar una necesidad que sólo tiene historia y sugerencias | ACEPTA |
| B3 · Qué queda nombrándola | `ai_suggestion` 0 (se fue en cascada) · `audit_event` 1 · `field_origin` 1 · `ai_interaction` 1 · `meeting` 1 · `knowledge_asset` 1 |
| B4 · Borrar el evento huérfano | RECHAZA (42501) |
| B5 · Borrar el origen de campo huérfano | RECHAZA (42501) |

Es decir: hoy una necesidad sin desafío ni documento **se puede borrar con el rol de la aplicación**, aunque el API no lo ofrezca; se lleva sus sugerencias y deja cinco clases de filas apuntando a nada, que ese mismo rol ya no puede retirar. Y `GET /audit/need/{id}` deja de servir esa historia, porque exige que el sujeto sea visible. La historia existe y el producto ya no la enseña.

### 12.1 El ensayo del 06-10-2026

Los guiones que la fase 1 no entregó están ahora en `ensayo-335/`, con una cabecera que dice cómo se corren y contra qué base (`lib.sh`). Corrieron desde una carpeta fuera del árbol, sobre bases `vt_335_*` construidas desde `db/migrations` y sembradas como lo hace la puerta.

| Qué | Con qué | Salida |
|---|---|---|
| Los cinco borradores y las dos variantes | `ddl/`, aplicados con `aplicar.sh` como `vt_migrator` | — |
| F1 a F5 (112 veredictos), antes y después | `casos-335-fase2.sql` | `salidas/casos.antes.txt`, `salidas/casos.despues.txt` |
| Once mutaciones de control | `mutar.sh`, `mutaciones/m1…m11` | `salidas/mutaciones.txt` |
| La prueba de las propias migraciones (59) | `prueba-migraciones.sh`, `siembra-valida.sql` | `salidas/prueba-migraciones.txt` |
| Las 23 suites, en cinco estados del esquema | `suites.sh` | `salidas/suites-*.txt` |
| `experimentos-HEAD.sql` con los borradores | El fichero de esta carpeta, sin tocar | `salidas/exp-HEAD.despues.txt` |
| La propuesta aplazada, sin ella y con cada variante | `casos-335-field-origin.sql`, `mutaciones/aplazada-m12…` | `salidas/origen.*.txt`, `salidas/mutaciones-aplazada.txt` |
| El subconjunto del API | `api.sh`, `api-ficheros.txt` | Sólo las cifras de §5.3 |

No están en el repositorio: las copias reescritas de las dos suites de §4.5, que son trabajo de la etapa 2.2 sobre `db/tests`, y la copia del árbol sobre la que se midió `pnpm docs:inventario`.

---

## 13. Objeción de QA (CONTRA) y respuesta técnica — 05-10-2026

Ataque de un agente `qa` en modo CONTRA sobre este documento en `67aaf2b`, con
bases desechables `vt_contra_335_*` construidas desde las 71 migraciones
(PostgreSQL 18.6) y ya borradas. No tocó `vt`, `vt_dev`, `vt_e2e` ni producción.
Sus guiones y salidas están en `F:/Code/qa-335/`, **fuera del repositorio**.

### 13.1 La objeción, textual

> «El diseño no cae, pero no está listo para que nadie escriba una migración.
> H-1 es real y más ancho de lo que el diseño dice. El remedio recomendado
> (camino A) es el más débil de los dos. Hay dos huecos que el diseño manda a un
> "paso 6 opcional" y que vacían SB-2 y SB-5. El paso 5 puede dar verde sin
> haber revocado nada.»

### 13.2 Veredicto por propuesta

| Propuesta | Veredicto de CONTRA | Caso que lo sostiene |
|---|---|---|
| H-1, validación ciega | se sostiene, con más alcance | reproducido de forma independiente; también miente con una clave **simple** y una necesidad inexistente |
| Remedio A, preflight por organización | se sostiene con cambios | detecta la fila cruzada y la huérfana, pero bajo RLS no puede probar que recorrió todas las filas: red adicional, no prueba |
| Remedio B, `NO FORCE` dentro de la transacción | se sostiene, y debería ser el recomendado | con `SET LOCAL row_security = off` como cable trampa: sucio → error 23503 real; si se olvida un `NO FORCE` → error; limpio → validada y forzada |
| SB-1, clave compuesta en `challenge` | se sostiene con cambios | la clave funciona; falta `need_id` inmutable en el mismo paso (N-1) |
| SB-2, índice único parcial | **no se sostiene tal como está** | soltar el vínculo e insertar otro desafío sobre la misma necesidad se acepta |
| SB-3, clave compuesta en `file_asset` | se sostiene | lecturas de 0081 y 0083 intactas; mismo H-1 al validar |
| SB-4, trigger en `audit_event`, `ai_interaction`, `knowledge_asset` | se sostiene | media barrera declarada; el hueco de borrado, medido |
| SB-4, trigger en `field_origin` | **no se sostiene** | el trigger es sólo de `INSERT` y el rol tiene `UPDATE`: acepta apuntar a una necesidad inexistente. Una clave real es viable (N-3) |
| SB-4, trigger en `meeting` | se sostiene con cambios | cubre `UPDATE`; una clave real también es viable: elegir el trigger es una decisión, no una imposibilidad |
| SB-5, `UPDATE` por columnas | se sostiene con cambios | las siete columnas coinciden con las que actualiza el API; falta control en la puerta (N-6) y postcondición (N-2) |
| SB-6, `REVOKE DELETE` | se sostiene con cambios | no rompe ninguna obligación legal implementada; la afirmación sobre las pruebas es falsa en un fichero (N-7) |
| §4.6, carrera de conversión | se sostiene | reproducida con dos conexiones reales |
| §5, regresiones | se sostiene | 31 de 32 líneas de H0 idénticas; suites 23 de 23 en HEAD y 21 de 23 con las tres etapas, los mismos dos rojos previstos |

### 13.3 H-1, reproducido y con su alcance medido

Con un desafío de una organización apuntando a la necesidad de otra ya dentro
de la tabla, y `vt_migrator` sin inquilino (ve 0 filas):

- `ADD CONSTRAINT … FOREIGN KEY` → `ALTER TABLE`, y `convalidated = t`.
- `NOT VALID` seguido de `VALIDATE CONSTRAINT` → `convalidated = t`.
- La misma clave como superusuario → error 23503, nombrando la fila.

Tres casos que este documento no traía:

- **No es sólo de claves compuestas:** una clave simple hacia `need(id)` con un
  desafío cuya necesidad no existe queda validada igual.
- **Fijar «un» inquilino no lo arregla:** con el del desafío, la validación
  falla; con el de la necesidad, pasa en falso.
- **`SET LOCAL row_security = off` como `vt_migrator` convierte el falso verde
  en error** («query would be affected by row-level security policy»).

**Por qué sólo miente la clave foránea.** Índices únicos, `CHECK`, `NOT NULL` y
`EXCLUDE` los comprueba el motor recorriendo la tabla, sin pasar por políticas:
con datos ocultos que los violan, fallan con ruido (medido en los cinco). La
validación de una clave foránea es una consulta SQL y sí pasa por ellas. Lo
mismo cualquier `SELECT`, `UPDATE` o `DELETE` de datos que escriba una
migración: sin inquilino, un `UPDATE` de limpieza toca 0 filas en silencio.

**Alcance sobre las claves que ya existen** (aplicando las 71 migraciones una a
una): de 159 claves foráneas, 13 se añadieron a una tabla que ya existía, y 5
de ellas sobre tablas con RLS forzada en ese momento. Ninguna de las 5 fijó
inquilino ni limpió antes.

| Clave | Migración | ¿Pudo quedar validada en falso? |
|---|---|---|
| `match_candidate_desafio_enviado` | `0037_candidato_solo_de_desafio_enviado.sql:59-62` | **Sí.** La columna nace `NOT NULL DEFAULT true` sobre filas previas: un candidato anterior a la 0037 sobre un desafío no publicado ni cerrado viola la clave |
| `ai_interaction_agente_del_catalogo` | `0024…:160` | no: la columna nace nula |
| `challenge_reviewed_by_fkey`, `challenge_closed_by_fkey` | `0036…:170`, `:180` | no: nacen nulas |
| `need_commune_cut_fkey` | `0069…:12` | no: nace nula |

**Una sola clave existente con riesgo real: la de la 0037.** En una base
construida desde cero no hay filas y no hay daño; el daño posible está en bases
con historia, y **no se midió ninguna** (ni las locales ni producción). De la
misma familia, leído y no ejecutado: `0046_una_sustitucion_por_vez.sql:128`
hace un `UPDATE` sobre una tabla forzada sin inquilino, y en una base con
historia actualizaría 0 filas en silencio.

La consulta de sólo lectura para el dueño, clave por clave, está junto a este
documento: `consulta-fk-violadas.sql` (escrita por QA; no se corrió contra
ninguna base con historia). Con un rol sujeto a RLS da error, no ceros.
Hay que mirar que la columna `ve_todo` salga verdadera: `postgres-init/00-vt-roles.sql:9`
declara `ALTER ROLE postgres SET role = vt_migrator`, y donde eso esté activo
el «superusuario» mediría a ciegas.

### 13.4 Hallazgos nuevos de CONTRA, por gravedad

- **N-1 (alta) · SB-2 no impone «una conversión por necesidad», y reapuntar
  abre un borrador a quien revisa.** Con el borrador de DDL puesto, la dueña
  puede reapuntar un desafío enviado a otra necesidad suya en borrador, y
  entonces quien revisa la admisibilidad **lee ese borrador**, porque la
  lectura de la 0081 sigue a `challenge.need_id`. También puede soltar el
  vínculo y crear un desafío nuevo sobre la necesidad ya convertida.
- **N-2 (alta) · El paso de privilegios puede dar verde sin revocar nada.** Si
  `need` no es del migrador (el runbook dice que en producción hay tablas del
  superusuario), `REVOKE` emite sólo un aviso («no privileges could be
  revoked»), el guion sale con 0 y `migrar.mjs` apuntaría el recibo. Después,
  el rol de la aplicación sigue pudiendo borrar y reescribir el texto original.
- **N-3 (media) · `field_origin`: el trigger no cubre `UPDATE`, y una clave
  real es viable** con una columna generada (`need_id` cuando el tipo es
  `need`) y clave compuesta hacia `need`, sin tocar el API ni la clave
  primaria. La tabla O2 de este documento sobreestimaba el coste.
- **N-4 (media) · El hueco del trigger, medido:** la dueña escribe las cinco
  clases de fila, el propietario borra la necesidad, y quedan las cinco
  huérfanas.
- **N-5 (media) · El alta sigue abierta más allá de la visibilidad:** el rol
  puede insertar una necesidad que nace pública, o que nace convertida con el
  texto original y el autor de otra persona; y la universidad, con alcance, lee
  la que nació convertida sin desafío.
- **N-6 (media) · No existe control en la puerta para privilegios por
  columna:** una columna futura de `need` que el API actualice sin `GRANT`
  sería un error en producción que ninguna suite ve.
- **N-7 (baja) · «Las pruebas borran como `vt_migrator`» es falso en
  `apps/api/src/stress.test.ts:189`:** borra con el rol de la aplicación,
  dentro de un `try/catch` que sólo escribe en consola. Con SB-6 la limpieza
  fallaría en silencio. Leído, no ejecutado.
- **N-8 (baja) · El trigger decide algo que este documento dice no decidir:**
  quien revisa y lee la necesidad con alcance no puede guardar registros
  propios sobre ella (en HEAD sí). Es la pregunta 8 de §8, contestada de hecho.
- **N-9 (baja) · ADR-043 dice que `vt_app_runtime` tiene `SELECT, INSERT,
  UPDATE, DELETE` «sobre las tablas».** SB-5 y SB-6 son coherentes con ADR-042
  y contradicen esa letra. Y ADR-042 dice que FORCE «obliga a que las
  migraciones corran con un rol distinto» mientras ADR-043 hace propietario al
  migrador: esa tensión es la raíz de H-1.

### 13.5 Respuesta técnica

Se aceptan las nueve condiciones de CONTRA. Lo que cambia en este diseño antes
de que nadie escriba una migración:

1. **§7, validación.** El camino recomendado pasa a ser el B: `SET LOCAL
   row_security = off`, bloqueo, `NO FORCE` en las tablas implicadas, `ADD
   CONSTRAINT`, `FORCE`, y postcondición sobre `relforcerowsecurity`, todo en
   una transacción. El preflight por organización (camino A) queda como red
   adicional. **Regla general que sale de aquí:** toda migración que lea o
   toque filas de una tabla con RLS forzada lleva ese `SET LOCAL`, para que
   ver 0 filas sea un error y no un resultado.
2. **SB-1 y SB-2.** `challenge.need_id` inmutable tras el alta entra en el
   mismo paso. Sin eso, SB-2 no puede titularse «una conversión por necesidad».
   Deja de ser el «paso 6 opcional».
3. **Postcondiciones que abortan en cada paso.** Cada migración termina con una
   comprobación del dato o del privilegio (`has_table_privilege`,
   `has_column_privilege`, recuento de violaciones como rol que lo ve todo) y
   lanza excepción si no se cumple. `convalidated` no es evidencia.
4. **`field_origin`.** Clave real por columna generada en vez de trigger; como
   mínimo, trigger también en `UPDATE OF subject_type, subject_id`. Se corrige
   la tabla O2. Queda por medir su efecto en la exportación de portabilidad y
   en `check-inventario-personal`.
5. **Alta de `need`.** `INSERT` por columnas dentro del paso de privilegios, o
   se declara que las invariantes sólo valen para `UPDATE`. No es opcional.
6. **Puerta.** Una suite SQL que exija que toda columna de `need` esté en la
   lista concedida o en la lista cerrada, en el mismo cambio que SB-5.
7. **Código.** Corregir la afirmación sobre las pruebas (`stress.test.ts:189`)
   y envolver la conversión en la traducción de restricciones, para que la
   violación del índice único sea un 409 legible y no un 500.
8. **Fuera de esta issue.** Issue propia para la clave de la 0037 y el `UPDATE`
   de la 0046, con la consulta del dueño; nota en ADR-042 y ADR-043.
9. **Repetibilidad.** Los guiones de los casos entran al repositorio junto a
   `experimentos-HEAD.sql` antes de la pasada de migración.

**Lo que no se acepta sin decisión:** N-8. Que quien revisa pueda o no escribir
historia sobre la necesidad ajena es la pregunta 8 de §8 (P-32); el trigger no
debe contestarla por omisión. Hasta que se decida, el diseño lo declara como
efecto conocido, no como regla.

### 13.6 Estado de la fase

Fase 1 (diseño) entregada con la objeción incorporada; dictamen del supervisor
independiente: APPROVE_WITH_FINDINGS, con tres condiciones. Fase 2, etapa 2.1,
hecha el 06-10-2026: el cuerpo recoge los nueve cambios de 13.5 y el DDL está
ensayado fuera del árbol (13.7). **Ninguna migración está sellada ni aplicada.**
La etapa 2.2 espera la orden del supervisor.

**NO MEDIDO por CONTRA:** producción y las bases locales con historia; ninguna
ruta HTTP; la suite del API contra el borrador; las migraciones 0046 y 0025
sobre una base con filas; la clave por columna generada frente a portabilidad e
inventario personal; la reversibilidad de cada paso como `vt_migrator`;
rendimiento.

### 13.7 Nota de consolidación — 06-10-2026

Los apartados 13.1 a 13.5 se conservan como acta. Dónde quedó cada una de las
nueve condiciones de 13.5:

| # | Condición | Dónde está | Estado |
|---|---|---|---|
| 1 | Validar sin el forzado, con cable trampa y postcondición | §4.0, §7 | Escrita y medida: 0 fallan \| 59 pasan |
| 2 | `challenge.need_id` inmutable en el mismo paso que la clave | §4.1 (0084) | Escrita y medida |
| 3 | Postcondiciones que abortan en cada paso | §4.0; los siete borradores | Escrita y medida |
| 4 | `field_origin` | §4.4 (disparador también en `UPDATE`); §4.7 | El mínimo, en la 0087. La clave real, aplazada por resolución del supervisor |
| 5 | Alta de `need` por columnas | §4.5 (0088) | Escrita y medida |
| 6 | Suite de la puerta para los privilegios por columna | §4.5, §7 | Especificada. **No escrita:** etapa 2.2 |
| 7 | Código: la conversión traducida; la afirmación sobre las pruebas | §7; §4.5 (N-7) | La afirmación, corregida. El código, etapa 2.2 |
| 8 | Fuera de esta issue: la 0037, la 0046, ADR-042 y ADR-043 | §7 | #339. La nota en los ADR, pendiente |
| 9 | Guiones repetibles en el repositorio | `ensayo-335/`, §12.1 | Entregados; no vueltos a correr desde ahí |

Las tres condiciones del supervisor independiente: (a) el texto se consolidó
antes de sellar nada; (b) N-1 va en el mismo paso que la clave; (c) N-2 tiene
postcondición que aborta, medida en tres escenarios, uno de ellos sin un solo
aviso (§4.5).

Tres resoluciones del supervisor (06-10) sobre las decisiones provisionales.
Ninguna contesta una pregunta de §8: fijan la forma y su reversa.

- **Pregunta 4:** índice único sólo entre desafíos no cerrados (§4.2).
- **Pregunta 8 (N-8):** se sigue aceptando lo que HEAD acepta, con el caso
  rotulado «sigue aceptándose, pendiente de P-32» (§4.4, caso 3).
- **Pregunta 1:** la clave real de `field_origin` no entra en la etapa 2.2.
  Queda ensayada en dos variantes, con lo que cuesta cada una (§4.7).

En qué se apartó lo ensayado del borrador del 05-10, y por qué:

- La 0085 se probó primero sin quitar el forzado; el motor no nombra la clave
  duplicada bajo RLS forzada, así que se volvió a lo que el borrador decía.
- El índice se llama `challenge_un_desafio_vivo_por_necesidad`: la forma
  provisional no impone una conversión por necesidad.
- Los cinco disparadores cubren `UPDATE`, no sólo los de dos tablas.
- Todo paso lleva `lock_timeout` y comprobación de propietario, no sólo los
  que quitan el forzado.
- La sexta migración no lleva número: no está en el plan de la etapa 2.2.

El borrador de trabajo `DISENO_335_CONSOLIDACION_EN_CURSO.md` se retira en el
mismo commit que esta nota: lo que decidía está aquí, medido o rotulado.
