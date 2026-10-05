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

Insumos: `BRECHAS.md` (B-03, B-04, B-07), `RECONCILIACION_HEAD_2026-10-05.md`, `experimentos.sql`, `experimentos-HEAD.sql` y sus salidas, de esta misma carpeta. Este documento no los sustituye ni los edita.

Nada de esto contesta P-04, P-05, P-31 ni P-32. Las preguntas que el diseño no puede cerrar están en §8, sin respuesta.

---

## 0. Lo que el revisor tiene que saber antes de leer el resto

Cinco hallazgos de esta pasada cambian cómo se escribiría la migración. Los cinco están medidos.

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

Cada bloque trae: la decisión, lo que se descartó, el esbozo del DDL y los casos de prueba por los dos lados. Los esbozos van rotulados **BORRADOR — NO APLICAR**: sirven para que la revisión sea concreta. Son, literalmente, lo que se aplicó a los clones desechables.

### 4.1 SB-1 · `challenge`: la clave lleva la organización (punto 3 del dictamen)

**Decisión.** Una clave foránea compuesta `(need_id, organization_id)` hacia `need (id, organization_id)`, que ya es única desde `0055_sugerencias_de_ia.sql:73`. Sin `ON DELETE`: una necesidad con desafío sigue sin poder borrarse, como hoy (E5b). Con `need_id` nulo la clave no se evalúa (`MATCH SIMPLE`), así que **el desafío directo no cambia** (K1b, K1c).

**Qué refuerza y qué no autoriza.** La clave dice de quién es el desafío: sólo puede nombrar una necesidad de su propia organización. La lectura entre organizaciones de la 0081 y la 0083 es una política `FOR SELECT`; **leer una necesidad ajena no permite colgarle nada propio.** Medido: la universidad, con el alcance declarado y viendo la necesidad convertida de la empresa (K1k: 1 fila), no puede subirle un documento propio (K3a: RECHAZA, 23503) ni crear un desafío propio sobre ella (K1l: RECHAZA).

**Por qué no rompe las lecturas de la 0081 y la 0083.**

- Las funciones que autorizan la lectura ya exigen que el desafío y la necesidad sean de la misma organización: `vt_necesidad_en_revision` filtra por `c.need_id = p_need_id AND c.organization_id = p_organization_id` (`0082_admisibilidad_solo_lo_enviado.sql:289-290`). La clave convierte ese supuesto en garantía; no lo cambia.
- La 0083 no toca `challenge` (`0083_…:34-35`).
- La decisión de quien revisa es un `UPDATE` de `challenge` que no mueve `need_id` ni `organization_id` (lo impide además `challenge_quien_revisa_solo_decide`, `0081_…:255`, `:283`); la comprobación de la clave no se dispara si sus columnas no cambian.
- Las comprobaciones de integridad referencial al escribir **no pasan por las políticas de quien escribe**: `vt_app_runtime`, con sólo su inquilino fijado, inserta y la clave se comprueba contra la tabla entera (K1a ACEPTA, E1 RECHAZA).

Medido, no sólo razonado: §5.

```sql
-- BORRADOR — NO APLICAR. SB-1 y SB-3 (etapa 1). Ver §7 antes: la validación de estas
-- dos claves, hecha por vt_migrator, NO ve las filas existentes (H-1).
ALTER TABLE challenge ADD CONSTRAINT challenge_need_misma_organizacion
  FOREIGN KEY (need_id, organization_id) REFERENCES need (id, organization_id) NOT VALID;
ALTER TABLE challenge VALIDATE CONSTRAINT challenge_need_misma_organizacion;
```

**Casos de prueba, en palabras.**

| Lado | Caso | Esperado | Medido con el borrador |
|---|---|---|---|
| Válida | La conversión como la hace el API: lee con `FOR UPDATE`, inserta el desafío, marca la necesidad | Acepta | K1a, K1a2 |
| Válida | Desafío directo, `need_id` nulo; y un segundo directo | Acepta los dos | K1b, K1c |
| Huérfana | Desafío con un `need_id` que no existe | Rechaza | K1e (23503) |
| Cruzada | Desafío de B con `need_id` de A, sin alcance | Rechaza | E1, H1b (23503) |
| Cruzada, con lectura abierta | Universidad con alcance, que **sí lee** la necesidad, crea desafío propio sobre ella | Rechaza | K1l |
| Regresión | Lo que la 0081 y la 0083 abren a leer, y lo que no | Igual que en HEAD | §5.1 |

**Residuo que este paso no cierra.** La dueña puede reapuntar un desafío directo a otra necesidad suya, o soltar el vínculo poniendo `need_id` a nulo (K1h, K1i: ACEPTA con el borrador). El API no ofrece ninguna de las dos. Hacer inmutable `need_id` tras el alta sería una línea en el disparador del ciclo; **no está en el borrador ni se midió** (§9, duda 5).

### 4.2 SB-2 · Una conversión por necesidad (punto 4 del dictamen)

**De dónde sale.** La spec lo dice en el criterio de aceptación de S-007: «volver a convertir la misma need → 409 `VT_NEED_ALREADY_CONVERTED`» (`specs/001-vs01/spec.md:53`), y el contrato lo promete (`specs/001-vs01/contracts/openapi.yaml:405`). El origen que S-007 cita es VT-M03-RF-002.

**Lo que la spec no dice.** No dice «una necesidad tiene como máximo un desafío para siempre». Dice que la segunda conversión se rechaza. Las dos frases coinciden mientras la necesidad no salga de `converted`, y hoy no sale: ninguna sentencia del API escribe otro estado después (`need.service.ts:696` es la única que escribe `status`). El índice que se propone es **el espejo exacto del API de hoy**, no una regla nueva.

**Decisión.** Índice único parcial: único sobre `need_id` sólo donde `need_id` no es nulo. Los desafíos directos, todos con `need_id` nulo, quedan fuera del índice y no compiten entre sí (K1b, K1c).

```sql
-- BORRADOR — NO APLICAR. SB-2 (etapa 1).
CREATE UNIQUE INDEX challenge_una_conversion_por_necesidad
  ON challenge (need_id) WHERE need_id IS NOT NULL;
```

**Alternativa que se deja escrita, sin elegirla.** Si una necesidad cuyo desafío se cerró debe poder convertirse otra vez, el índice sería único sólo entre los desafíos **no cerrados** (la condición añadiría `status <> 'closed'`). El resto del modelo ya tolera el plural: `vt_necesidad_en_revision` usa `EXISTS` y la lectura de la ficha toma el más reciente (`need.service.ts:543-547`). Pero el API no tiene camino para reconvertir, y abrirlo es una decisión de producto (§8, pregunta 4). Pasar de una forma a la otra es reemplazar un índice.

**Casos de prueba.**

| Lado | Caso | Esperado | Medido |
|---|---|---|---|
| Válida | Primer desafío de la necesidad | Acepta | E2a, K1a |
| Rechazo | Segundo desafío para la misma necesidad | Rechaza | E2b, K1d (23505) |
| Rechazo, a propósito | Con el primero **cerrado**, un desafío nuevo para la misma necesidad | Rechaza hoy; cambia si el dueño contesta la pregunta 4 | K1g (23505) |
| Válida | Dos desafíos directos | Acepta | K1b, K1c |
| Carrera | Dos conversiones simultáneas | Queda una | §4.6 |

**Datos que lo violarían.** Local: ninguno (§6.1, D2). Si los hubiera, el índice **no se crea** (V3: «could not create unique index»), que es lo correcto: a diferencia de la clave foránea, la construcción de un índice sí ve todas las filas.

**Un índice que sobra después.** `0002_need_challenge_audit.sql:78` crea un índice no único sobre `challenge (need_id)`. Con el parcial quedaría redundante para las búsquedas por una necesidad concreta. No se propone retirarlo en el mismo paso (§7, paso 6).

### 4.3 SB-3 · `file_asset.need_id` (punto 5 del dictamen)

La misma forma y la misma solución que SB-1. El CHECK `file_asset_un_solo_dueno` no cambia: o `need_id` o el par polimórfico. Con `need_id` nulo la clave no se evalúa, así que los documentos de reunión, proyecto, desafío, convenio y postulación siguen igual (K3c).

```sql
-- BORRADOR — NO APLICAR. SB-3 (etapa 1).
ALTER TABLE file_asset ADD CONSTRAINT file_asset_need_misma_organizacion
  FOREIGN KEY (need_id, organization_id) REFERENCES need (id, organization_id) NOT VALID;
ALTER TABLE file_asset VALIDATE CONSTRAINT file_asset_need_misma_organizacion;
```

| Lado | Caso | Esperado | Medido |
|---|---|---|---|
| Válida | La dueña sube un documento a su necesidad | Acepta | K3b |
| Válida | Documento de un desafío, `need_id` nulo | Acepta | K3c |
| Huérfana | `need_id` inexistente | Rechaza (ya hoy) | H4i |
| Cruzada | Documento de B con `need_id` de A | Rechaza | H1a (23503) |
| Cruzada, con lectura abierta | Universidad con alcance sube documento propio a la necesidad que lee | Rechaza | K3a (23503) |
| Regresión | La universidad lee el documento de la convertida y no el del borrador | Igual que en HEAD | H0.2g, H0.2h; K3d |

**Lo que la diferencia de `challenge`.** `file_asset` no admite `UPDATE` ni `DELETE` para el rol de la aplicación. Si en producción existiera un documento cruzado, corregirlo es un acto del propietario de la tabla sobre evidencia append-only: no lo decide la migración (§8, pregunta 6).

### 4.4 SB-4 · Las referencias polimórficas (puntos 1 y 2 del dictamen)

Una clave foránea incondicional no cabe: la columna `subject_id` nombra, según `subject_type`, una necesidad, un desafío, un proyecto, una membresía o el propio inquilino (`export`). En `vt_dev` hay 19 tipos distintos en `audit_event` (§6.1, D6).

#### Las opciones reales

| Opción | Qué es | Coste | Qué rompe o qué no cierra |
|---|---|---|---|
| **O1 · Trigger de validación en la escritura** | Antes de insertar una fila con tipo `need`, el motor comprueba que la necesidad existe **y es de la misma organización**. No crea dependencia: borrar la necesidad después no lo impide ni toca la fila | Dos funciones y cinco triggers. Una búsqueda por clave primaria por cada escritura de tipo `need`. Ningún cambio en el API | No valida lo ya escrito (H-4). Rechaza a quien escriba sin inquilino (K8c). Rompe datos de prueba que nombran necesidades inventadas. No cubre otros tipos |
| **O2 · Columna o tabla puente tipada** | Una columna `need_id` de verdad (como ya hace `file_asset`), o una tabla que una el evento con la necesidad, con clave foránea compuesta | Migración de datos, cambio de la clave primaria de `field_origin`, cambios en al menos cuatro servicios y en el inventario de exportación (`apps/api/src/modules/portabilidad/inventario-organizacion.ts`) | **Obliga a elegir una acción al borrar**, y las tres son una decisión de retención: sin acción, una necesidad con historia no se puede borrar nunca; anular la referencia hace que el motor reescriba una tabla append-only; la cascada destruye auditoría. Es exactamente lo que el dictamen pide no decidir por efecto secundario |
| **O3 · Sólo en el API, con una suite SQL que documente lo que el motor acepta** | No se cambia el esquema. Se escribe la suite de ataque que deja constancia y se añade en el API la comprobación que falta en `knowledge_asset` | Casi nulo | No cierra B-04: sigue habiendo una sola barrera, y para `knowledge_asset` hoy ninguna |
| O4 · CHECK del vocabulario del tipo (complemento) | Lista cerrada de tipos en `audit_event` y `ai_interaction` | Cada módulo nuevo tendría que ampliar el CHECK | 19 tipos en uso, más el nulo. Es de otro alcance que la necesidad |

**Recomendación: O1 para las cinco tablas, ahora.** O2 queda como opción futura **sólo** para las dos operativas (`field_origin`, `meeting`) y sólo cuando la retención esté decidida. O4 no se propone.

**Por qué O1 y no O2 para la evidencia.** La historia tiene que poder sobrevivir a la necesidad, y si lo hace o no es una pregunta de P-04 (`data/privacidad.md:54`: la matriz de retención está vacía). O1 es la única opción que añade una barrera sin contestar esa pregunta: garantiza que la referencia **era verdadera cuando se escribió**, y no dice nada de después. Esa semántica es deliberada y hay que leerla así: no es integridad referencial permanente.

#### Qué garantiza y qué no

| Garantiza | No garantiza |
|---|---|
| Al escribirse, la necesidad existía y era de la organización de la fila | Que siga existiendo |
| Que una organización no escriba historia sobre la necesidad de otra, ni siquiera cuando la lee por la 0081 o la 0083 (K4n, K4o) | Nada sobre las filas anteriores a la migración |
| Que el motivo del rechazo no distinga «no existe» de «es de otra organización»: el mensaje es el mismo | Nada sobre tipos distintos de `need` (H4b y H4f siguen aceptándose) |

#### Las tres decisiones de diseño dentro del trigger

1. **Compara la organización de forma explícita.** Es una función de invocador: lee `need` con la RLS de quien escribe. Con el inquilino a secas eso ya acotaría. Pero bajo `vt.alcance = 'admisibilidad'` la RLS abre necesidades ajenas, y entonces «existe» deja de implicar «es mía». **Mutación de control:** la misma función sin `AND n.organization_id = NEW.organization_id` hace que K4n y K4o pasen de RECHAZA a ACEPTA; restaurada, vuelven a RECHAZA. K4m (cruzada sin alcance) se rechaza en los dos casos, y por eso no sirve como prueba de esa línea: la prueba que la sostiene es K4n.
2. **De invocador, no `SECURITY DEFINER`.** El propietario no es superusuario y las tablas llevan RLS forzada: una función del propietario, sin inquilino, vería cero filas (LEARN-040). Y no hace falta: quien escribe ya puede leer su necesidad.
3. **Sin bloqueo de la fila de la necesidad.** Una clave foránea tomaría un bloqueo para impedir el borrado concurrente. Aquí no se quiere impedir el borrado, así que no se bloquea nada. Consecuencia aceptada: si alguien borra la necesidad en el mismo instante, el evento puede quedar escrito sobre una necesidad que acaba de desaparecer. Es el mismo estado que el diseño ya declara legítimo.

**Nulabilidad dentro del tipo `need`.** Para `audit_event`, tipo `need` sin id se rechaza (K4d): el API siempre lo pasa y en las dos bases locales no hay ninguna fila así (§6.1). Para `ai_interaction` el id nulo **se sigue admitiendo** (K4p), porque la columna es nulable por diseño y la suite `m12-el-gasto-no-se-edita.sql` siembra cinco filas así (líneas 29, 37, 61, 69 y 77). Medido por los dos lados: exigiendo el id también ahí, esa suite cae a 0 de 10 bloques; admitiéndolo, 10 de 10.

```sql
-- BORRADOR — NO APLICAR. SB-4 (etapa 2).
CREATE OR REPLACE FUNCTION vt_sujeto_need_valido() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM need n
    WHERE n.id = NEW.subject_id AND n.organization_id = NEW.organization_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La necesidad a la que se refiere esta fila no existe en esta organización.'
      USING ERRCODE = 'foreign_key_violation',
            TABLE = TG_TABLE_NAME,
            CONSTRAINT = TG_TABLE_NAME || '_sujeto_need_valido';
  END IF;
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION vt_procedencia_need_valida() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM need n
    WHERE n.id = NEW.source_id AND n.organization_id = NEW.organization_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La necesidad de procedencia no existe en esta organización.'
      USING ERRCODE = 'foreign_key_violation',
            TABLE = TG_TABLE_NAME,
            CONSTRAINT = TG_TABLE_NAME || '_procedencia_need_valida';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER audit_event_sujeto_need_valido BEFORE INSERT ON audit_event
  FOR EACH ROW WHEN (NEW.subject_type = 'need') EXECUTE FUNCTION vt_sujeto_need_valido();
CREATE TRIGGER ai_interaction_sujeto_need_valido BEFORE INSERT ON ai_interaction
  FOR EACH ROW WHEN (NEW.subject_type = 'need' AND NEW.subject_id IS NOT NULL)
  EXECUTE FUNCTION vt_sujeto_need_valido();
CREATE TRIGGER field_origin_sujeto_need_valido BEFORE INSERT ON field_origin
  FOR EACH ROW WHEN (NEW.subject_type = 'need') EXECUTE FUNCTION vt_sujeto_need_valido();
CREATE TRIGGER meeting_sujeto_need_valido
  BEFORE INSERT OR UPDATE OF subject_type, subject_id, organization_id ON meeting
  FOR EACH ROW WHEN (NEW.subject_type = 'need') EXECUTE FUNCTION vt_sujeto_need_valido();
CREATE TRIGGER knowledge_asset_procedencia_need_valida BEFORE INSERT ON knowledge_asset
  FOR EACH ROW WHEN (NEW.source_type = 'need') EXECUTE FUNCTION vt_procedencia_need_valida();
```

El código de error es el de una clave foránea y lleva nombre de restricción a propósito: así `traducirRestricciones` (`apps/api/src/common/errores-pg.ts:42`) puede darle un mensaje por tabla el día que haga falta. Sin esa traducción un rechazo sale como 500, que hoy sólo ocurriría por un defecto del propio API.

**Casos de prueba.** Para cada una de las cinco tablas, los tres lados:

| Lado | Caso | Esperado | Medido |
|---|---|---|---|
| Válida | La dueña escribe sobre su necesidad: bitácora, uso de IA, origen (alta y reemplazo), reunión, activo | Acepta | K4a, K4g, K4e, K4f, K4h, K4k |
| Válida, fuera de alcance | Evento sin sujeto; evento con sujeto `export`; activo con procedencia `externo` | Acepta: no es tipo `need` | K4b, K4c, K4l |
| Huérfana | Cada tabla con un id que no existe | Rechaza | H4a, H4c, H4e, H4g, H4h |
| Cruzada | La organización A escribe sobre una necesidad de B | Rechaza | K4m |
| Cruzada, con lectura abierta | La universidad, que lee la necesidad, escribe historia propia sobre ella | Rechaza | K4n, K4o |
| Cambio de sujeto | `UPDATE` de la reunión hacia una necesidad ajena; `UPDATE` que no toca el sujeto | Rechaza; acepta | K4i, K4j |
| Sobrevive | Se borra la necesidad; la historia escrita se queda | La fila sigue | B3 (en HEAD); no se repitió con el borrador (§10) |
| Sin inquilino | El propietario, sin inquilino fijado, escribe un evento de necesidad | Rechaza | K8c |

**El coste que hay que aceptar: K8c.** Una migración futura que necesite escribir historia de necesidades (un relleno) tendrá que fijar el inquilino organización a organización, como ya hace la 0082 (`0082_…:152-153`). Sin eso el trigger la rechaza, que es un rechazo en falso pero seguro.

### 4.5 SB-5 y SB-6 · Las tres invariantes de B-07 (punto 6 del dictamen)

`BRECHAS.md` las enumera por lo que el motor acepta: sobrescribir `original_text` (E3c), pasar `visibility` a `public` por `UPDATE` (E3d) y borrar una necesidad sin hijas (E5a). Son exactamente estas tres:

| # | Invariante, como la dice la spec | Cómo la sostiene hoy el API | Restricción de base que la sostendría | Qué decisión futura podría necesitar relajarla |
|---|---|---|---|---|
| I-1 | «`original_text` inmutable desde que existe» (S-005, `specs/001-vs01/spec.md:38`; VT-AI-01-001) | Sólo el alta lo escribe; ningún `UPDATE` lo lista | **SB-5:** `UPDATE` por columnas para el rol de la aplicación; `original_text` no está entre ellas (K7c, E3c) | (a) Que el original se fije en el primer guardado **con texto**: hoy una necesidad creada sin descripción se queda con el original nulo para siempre (30 de 120 en `vt_dev`, 4 de 18 en `vt`). (b) Rectificación o cancelación de un dato personal dentro del texto (P-04) |
| I-2 | «Guardar jamás cambia `visibility`» (S-005, `spec.md:39`; VT-SEC-VIS-001) | Ninguna sentencia escribe la columna | **SB-5:** `visibility` tampoco está entre las columnas actualizables (E3d, H8c) | La acción explícita de publicar o compartir (#328; P-32, pregunta 1; P-05). Se concede la columna **en la migración que traiga ese acto**, junto con su constancia |
| I-3 | «La Need no se elimina» (S-007, `spec.md:52`) | No hay ruta ni política | **SB-6:** `REVOKE DELETE` al rol de la aplicación (E5a, E5b: 42501) | Retención y derecho de cancelación (P-04, matriz de retención vacía); un archivado con borrado posterior |

**«Guardar no publica» no es «la visibilidad jamás puede cambiar».** Por eso SB-5 **no** es un CHECK `visibility = 'private'` ni un trigger que congele la columna. Lo que se retira es el poder del **guardado ordinario**: la sentencia de `guardarBorrador` corre con el privilegio de `UPDATE` del rol de la aplicación, y ese privilegio deja de alcanzar a `visibility`. Una acción futura de publicar llega con su propia migración, que concede la columna y trae la constancia del acto. El repositorio ya tiene ese patrón dos veces: `knowledge_asset_publicar_es_un_acto` (`0020_…:104-109`) y `challenge_visibilidad_sigue_al_estado` (`0036_ciclo_del_desafio.sql:228-234`). Este diseño no lo adelanta para `need`: cómo sería ese acto es P-32.

**Por qué privilegios y no triggers.** Las tres van por privilegio del rol, que es como el repositorio hace append-only `audit_event`, `file_asset` y la procedencia de `knowledge_asset`.

| | Privilegio (propuesto) | Trigger (alternativa) |
|---|---|---|
| A quién ata | A `vt_app_runtime`: la aplicación | A todos, también al propietario y a una migración |
| Rectificación o cancelación por un procedimiento privilegiado | Sigue siendo posible (K8a) | Imposible sin apagar el trigger: la restricción contestaría una pregunta de privacidad |
| Limpieza de las pruebas del API | No cambia: borran como `vt_migrator` con el inquilino fijado (`apps/api/src/m03-necesidades-http.test.ts:138-151`; 25 ficheros de prueba hacen `DELETE FROM need`) | Las rompe todas |
| Qué se pierde | El propietario puede saltársela | — |

ADR-042 define la segunda barrera contra los errores **de la aplicación**. El rol de la aplicación es el que queda atado. Que el propietario no lo esté es una limitación escrita, no un olvido (§9, duda 3).

```sql
-- BORRADOR — NO APLICAR. SB-5 y SB-6 (etapa 3).
REVOKE UPDATE, DELETE ON need FROM vt_app_runtime;
GRANT UPDATE (title, description, territory, commune_cut, status, version, updated_at)
  ON need TO vt_app_runtime;
```

Las siete columnas son las que el API actualiza hoy, ni una más: `guardarBorrador` (`need.service.ts:623-659`), la conversión (`:696`) y la herramienta de territorio (`apps/api/src/tools/conciliar-territorio.ts:226`). Quedan fuera `id`, `organization_id`, `created_by`, `original_text`, `visibility` y `created_at`; `busqueda` es generada.

**Casos de prueba.**

| Lado | Caso | Esperado | Medido |
|---|---|---|---|
| Válida | El guardado del API, con `RETURNING *` | Acepta | K7a |
| Válida | `SELECT … FOR UPDATE` de la conversión | Acepta | K7b |
| Válida | El reemplazo de sugerencias (`DELETE FROM ai_suggestion`) | Acepta | K7g |
| Rechazo I-1 | Reescribir `original_text`; fijarlo desde nulo | Rechaza | E3c, K7c (42501) |
| Rechazo I-2 | `visibility` a `public` o a `ecosystem` por `UPDATE` | Rechaza | E3d, H8c (42501) |
| Rechazo I-3 | Borrar una necesidad sin hijas; con desafío | Rechaza | E5a, E5b (42501) |
| Adyacente | Reescribir `created_by` u `organization_id` | Rechaza | K7d, K7e |
| **Hueco** | **Nacer** con `visibility = 'public'` | Sigue aceptando | K7f |

**El hueco de K7f.** El privilegio de `UPDATE` no cubre el alta: el rol puede insertar una necesidad que ya nace pública. El API no manda la columna y el valor por defecto es `private`. Cerrarlo exige `INSERT` por columnas, y eso sí tiene radio: la suite `m03-admisibilidad-entre-organizaciones.sql` inserta necesidades con `id` explícito como el rol de la aplicación. **No está en el borrador ni se midió** (§7, paso 6). Hoy además ninguna política lee `need.visibility` (H8d, H8e): el valor no abre nada.

**Lo que cuesta SB-6.** Dos suites miden hoy que la RLS deja el `DELETE` ajeno en cero filas. Sin el privilegio, el motor contesta «permission denied» antes de llegar a la RLS:

- `db/tests/cross-tenant.sql:88-94` (el control de borrado sobre la fila de B): pasa a ser un error fuera de bloque.
- `db/tests/m03-admisibilidad-entre-organizaciones.sql:191`, caso ADM-07e: espera `cero` y recibe `rechazado`. El caso ADM-16c (línea 444) ya tolera las dos respuestas.

Las dos hay que reescribirlas en el mismo cambio, y lo que afirman cambia de «la RLS lo impide» a «el rol no puede borrar necesidades». Para el borrado, la RLS deja de ser lo que se mide.

**Lo que no entra en «las tres».** `created_by` «no se reescribe nunca» (`0002_…:17-18`, VT-DAT-011) queda cubierta de paso por SB-5. El grafo de estados de la necesidad (E3a, E3b) es B-02 y no es de esta issue: con el borrador el motor sigue aceptando una necesidad que nace `converted` sin desafío.

### 4.6 La carrera de conversión (punto 7 del dictamen)

**Cómo la resuelve hoy el API.** Con un **bloqueo pesimista de la fila**, no con la versión. `convertirEnDesafio` lee la necesidad con `SELECT … FOR UPDATE` dentro de la transacción del inquilino (`need.service.ts:685`). La segunda petición espera ese candado; cuando la primera confirma, PostgreSQL le entrega la fila ya confirmada, con `status = 'converted'`, y el servicio responde 409 (`:687-688`). La conversión **no** usa `expectedVersion` ni incrementa `version` (`:696`); el bloqueo optimista de #316 es del guardado, no de la conversión.

Hay una prueba HTTP que lo ataca, `apps/api/src/stress.test.ts:332` («convert simultáneo de misma need → solo 1 gana»). **No se corrió aquí.**

**Qué garantiza la restricción.** El candado protege sólo el camino que lo toma. El índice único protege todos. Medido con dos sesiones simultáneas como `vt_app_runtime`, la primera reteniendo la transacción tres segundos:

| | Con el candado del API | Sin el candado (un camino que lo olvide) |
|---|---|---|
| HEAD, sin índice | 1 desafío; la segunda lee `converted` | **2 desafíos** |
| Con SB-2 | 1 desafío; la segunda lee `converted` | 1 desafío; la segunda espera y recibe 23505 |

Con las dos barreras puestas, la segunda petición nunca llega al índice: el 409 lo sigue dando el servicio y el contrato no cambia. El índice sólo actúa si el servicio falla.

**Un cambio de API que la migración debería traer.** Si el índice llega a actuar, hoy el 23505 saldría como 500. Declarar `challenge_una_conversion_por_necesidad` en `traducirRestricciones` con el código `VT_NEED_ALREADY_CONVERTED` deja la misma respuesta por los dos caminos. Es código de `apps/`: va en la pasada de migración, no en ésta.

---

## 5. Regresiones que la migración tendría que demostrar

### 5.1 Las lecturas de la 0081 y la 0083

Se repitió `experimentos-HEAD.sql`, sin tocarlo, sobre un clon con las tres etapas del borrador, y se comparó línea a línea con `salida-experimentos-HEAD.txt`.

- 53 líneas con veredicto antes y 53 después. **44 idénticas, 9 distintas.**
- Las 9 distintas son las que el diseño busca: H0.3c, H1a, H1b, H4a, H4c, H4e, H4g, H4h y H8c.
- Del bloque H0 (quién lee una necesidad ajena y quién no): 32 líneas, **31 idénticas**. La que cambia es H0.3c, el `DELETE` de la universidad sobre la necesidad que lee: de «0 filas» a «permission denied». Sigue sin borrar; cambia el motivo, por SB-6.
- Todo lo que se abre a leer sigue abierto (H0.2a, H0.2b, H0.2g, H0.6a, H0.7b) y todo lo que no, cerrado.

`experimentos.sql`, también sin tocar: de sus 13 casos, 4 siguen aceptándose (E2a, E3a, E3b, E6) y 9 se rechazan; en HEAD se rechazaban 2 (E1c, E5b).

### 5.2 Las suites de `db/tests`

Las 23 suites, cada una sobre un clon propio y con el juez `scripts/juzgar-suite-sql.mjs`, como las corre la puerta:

| Sobre el clon | En verde | En rojo |
|---|---|---|
| HEAD, sin borrador (control) | 23 de 23 | — |
| Etapas 1 y 2 (claves, índice, triggers) | **23 de 23** | — |
| Etapas 1, 2 y 3 (más los privilegios de `need`) | 21 de 23 | `cross-tenant.sql` (5 PASA y un error en la línea 94) · `m03-admisibilidad-entre-organizaciones.sql` (72 PASA, 1 FALLA: ADM-07e) |

Con las etapas 1 y 2, `m03-admisibilidad-entre-organizaciones.sql` da 73 PASA y 0 FALLA y `m03-admisibilidad-solo-lo-enviado.sql` 22 y 0: **el flujo de admisibilidad en el motor no cambia.** Los dos rojos de la etapa 3 son los que §4.5 anuncia.

Una variante descartada deja un tercer rojo: exigir el id también en `ai_interaction` tumba `m12-el-gasto-no-se-edita.sql` (0 de 10 bloques).

### 5.3 Lo que la migración tiene que demostrar y aquí no se midió

| Regresión | Por qué importa | Estado |
|---|---|---|
| El flujo de conversión por HTTP, con su carrera | Es el camino real | **NO MEDIDO** (`stress.test.ts:332`, `e2e-flujo-principal.test.ts`) |
| Los desafíos directos por HTTP | VT-M03-RF-003 | **NO MEDIDO**; en el motor, K1b y K1c |
| La exportación de datos personales (`GET /mis-datos-personales`) | Alcanza las filas por columnas de identidad (`created_by`, `actor_identity`, `uploaded_by`…), no uniendo con `need`. El borrador no añade tablas ni columnas, así que el inventario (`scripts/check-inventario-personal.mjs`) no debería moverse | **NO MEDIDO** |
| La copia completa de la organización | `inventario-organizacion.ts` lista las tablas por nombre; ninguna cambia de forma | **NO MEDIDO** |
| Lo que lee la bitácora | `GET /audit/{tipo}/{id}` comprueba antes que el sujeto sea visible (`apps/api/src/controllers/audit.controller.ts:66-80`); M-07 y M-12 cuentan eventos de necesidad (`apps/api/src/modules/analytics/snapshot.service.ts:231-284`). Sólo lectura: los triggers son de escritura | **NO MEDIDO** |
| Las pruebas del API que siembran historia sobre necesidades inventadas | Los triggers las rechazarían. Hay 31 `INSERT` directos a esas cinco tablas en ficheros de prueba | **NO MEDIDO** cuántos nombran una necesidad inexistente |
| El asistente con el privilegio por columnas | `apply-suggestion` guarda por `guardarBorrador` (`needs.controller.ts:759`) | **NO MEDIDO** por HTTP; en el motor, K7a |

Todo lo de esta tabla lo mide `pnpm gate` sobre la rama de la migración. Aquí no se corrió.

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
- Las huérfanas de `field_origin` no las puede limpiar el rol de la aplicación: la tabla no le concede `DELETE` (B5).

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

**Consecuencia.** Una clave «validada» por `vt_migrator` no dice nada de las filas anteriores. Los datos se prueban limpios por otra vía (§7).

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

Si D1, D2 o D3 devuelven algo distinto de cero, la restricción correspondiente **no se fuerza**: se dice cuál, con los identificadores, y qué hacer con esas filas es del dueño (§8, pregunta 6).

---

## 7. Plan de aplicación

Seis pasos pequeños. Cada uno es una migración nueva, idempotente y sellada (`git add` del fichero y después `node scripts/check-migraciones-selladas.mjs --sellar`), con su suite de ataque en `db/tests` y el juez. Ninguno se aplica en producción sin el ensayo del runbook y orden del dueño.

| Paso | Qué | ¿Puede ir solo? | ¿Limpiar datos antes? | ¿`NOT VALID`? |
|---|---|---|---|---|
| 0 | Sin migración: correr §6.3 en producción y decidir sobre lo que salga | — | — | — |
| 1 | SB-1: clave compuesta en `challenge` | Sí | Si D1 no es cero | Ver abajo |
| 2 | SB-2: índice único parcial | Sí; no depende del 1 | Si D2 no es cero. El índice no se crea con duplicados: no hay falso verde | No aplica a un índice |
| 3 | SB-3: clave compuesta en `file_asset` | Sí | Si D3 no es cero; y corregir un documento es tocar evidencia | Ver abajo |
| 4 | SB-4: triggers en las cinco tablas | Sí | No: no valida lo ya escrito | No aplica |
| 5 | SB-5 y SB-6: privilegios de `need` | Sí; conviene el último | No | No aplica |
| 6 | Opcional y posterior: retirar las dos claves simples y el índice no único que quedan redundantes; `INSERT` por columnas; `need_id` inmutable en `challenge` | Cada uno aparte | — | — |

**Sobre `NOT VALID` en los pasos 1 y 3.** Sirve para una cosa: poner la clave para las filas **nuevas** cuando existen filas viejas que la violan y su limpieza se aplaza. No sirve para lo que suele usarse, validar más tarde sin bloquear: las tablas son pequeñas, y `VALIDATE CONSTRAINT` hecho por `vt_migrator` da verde sin mirar (W1). Con datos limpios no aporta nada.

**Cómo se prueba que los datos están limpios**, que es lo que la validación no hace. Dos caminos medidos:

- **A · Preflight por organización, dentro de la migración (recomendado).** Antes del `ADD CONSTRAINT`, la migración toma el bloqueo de las dos tablas, recorre las organizaciones fijando el inquilino de cada una y cuenta los desafíos cuya necesidad no ve: bajo el inquilino de la organización, una necesidad ajena es invisible. Si el total no es cero, aborta con los identificadores, como el preflight de `0036_ciclo_del_desafio.sql:132-160`. No toca la postura de RLS. Medido como conteo (W2); **la versión que aborta no se escribió ni se midió.**
- **B · Validar sin el forzado, dentro de la transacción.** Quitar `FORCE` en las dos tablas, añadir la clave y volver a forzar, todo en una transacción (W3, W4). La validación del motor es entonces real. El `ALTER TABLE` retiene un bloqueo exclusivo hasta el final y un fallo lo revierte todo. **Mueve la postura de RLS, aunque sea un instante y bajo bloqueo:** exige revisión de seguridad expresa antes de usarse. No se recomienda como primera opción.

En los dos casos, además: la consulta D1 o D3 como superusuario, en sólo lectura, **antes y después**, en el ensayo y en producción. Es la única comprobación que no depende de ningún supuesto sobre la RLS.

**El ensayo sobre copia** (`docs/operaciones/RUNBOOK_MIGRACIONES_PRODUCCION.md` §3) responde tres cosas que aquí no se saben: si `vt_migrator` es propietario de las ocho tablas en producción y puede hacer el `ALTER TABLE` (§2 del runbook: allá hay tablas creadas a mano por el superusuario); si el preflight encuentra filas; y si el `REVOKE` y el `GRANT` del paso 5 los puede emitir el migrador. Si un paso sólo lo puede dar el superusuario, va a mano con su recibo (§4.2 del runbook).

**Lo que cada migración arrastra fuera de `db/migrations`:**

| Paso | Además del SQL |
|---|---|
| 1, 2, 3 | Suite de ataque nueva con los casos de §4.1 a §4.3 y la carrera; traducción de la restricción del paso 2 a `VT_NEED_ALREADY_CONVERTED`; regenerar el inventario (`pnpm docs:inventario`): las claves foráneas pasan de 159 a 161 |
| 4 | Suite de ataque con los tres lados por tabla **y la mutación de control K4n**; la comprobación que falta en `crearActivo`; revisar los datos de prueba del API |
| 5 | Reescribir `cross-tenant.sql:88-94` y ADM-07e; `pnpm gate` completo, que es quien mide el API con el privilegio por columnas |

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

Fase 1 (diseño) entregada con la objeción incorporada. **Ninguna migración
está autorizada**: faltan el veredicto del supervisor sobre este documento y la
revisión del diseño con los nueve cambios de 13.5 aplicados al cuerpo
(§4 a §7), que este apartado enumera y todavía no reescribe.

**NO MEDIDO por CONTRA:** producción y las bases locales con historia; ninguna
ruta HTTP; la suite del API contra el borrador; las migraciones 0046 y 0025
sobre una base con filas; la clave por columna generada frente a portabilidad e
inventario personal; la reversibilidad de cada paso como `vt_migrator`;
rendimiento.
