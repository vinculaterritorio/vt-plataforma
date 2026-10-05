# Consolidación del diseño de #335 — borrador de trabajo, incompleto

> **Borrador de trabajo, incompleto; el diseño vigente es
> `DISENO_335_SEGUNDA_BARRERA.md` con su §13.** Este fichero guarda lo leído y
> lo decidido en la sesión del 05-10-2026 que iba a consolidar §4 a §7, cortada
> por cierre de jornada antes de escribir una sola línea en aquel documento.
> Nada de lo que sigue está aplicado, ni medido de nuevo, ni revisado.

| | |
|---|---|
| Fecha | 05-10-2026 |
| `main` al cortar | `5165691` |
| Etapa 2.1 (consolidar §4 a §7) | **No hecha.** `DISENO_335_SEGUNDA_BARRERA.md` está como en HEAD |
| Etapa 2.2 (migraciones) | **No empezada.** Nada en `db/`, nada en `apps/`, ninguna base desechable creada en esta sesión |
| Qué hay aquí | Decisiones de diseño tomadas al leer §13 y los guiones de QA, sin ensayar. Son propuestas para quien retome |

## 1. Qué se leyó

- §13 entero (objeción de CONTRA, N-1 a N-9, las nueve condiciones de 13.5).
- De `F:/Code/qa-335/` (fuera del repositorio): `h1.sql`, `c.sql` y `c.out`,
  `caminoB.sql`, `caminoB-mutante.sql`, `fkreal.sql` y `fkreal.out`,
  `carrera.sh`, `carrera-siembra.sql`, `alcance.sh`, `noowner.sql`,
  `noowner.out`, `noowner3.sql`, `construir.sh`. **No se leyeron** `p2.sql`,
  `p2b.sql`, `p2c.sql` ni sus salidas.
- `consulta-fk-violadas.sql`, `scripts/migrar.mjs` (cabecera),
  `scripts/check-migraciones-selladas.mjs` (cabecera), LEARN-054, el control de
  huella RLS de la puerta (`scripts/verificacion-autoritativa.sh:355-367`) y la
  exportación de portabilidad (`apps/api/src/modules/portabilidad/`).

Tres datos de esa lectura que condicionan la construcción:

1. La puerta corre **toda** `db/tests/*.sql` sola (bucle de
   `verificacion-autoritativa.sh`), cada suite en un clon propio de
   `vt_ci_modulos`, conectada como superusuario y bajando a `vt_app_runtime`.
   Una suite nueva no se registra en ningún sitio: basta el fichero. Ese arnés
   es de una sola sesión de `psql`: la carrera con dos conexiones no cabe ahí.
2. `apps/api/src/stress.test.ts:170-200` borra desafíos y necesidades con el
   rol de la aplicación (`pgTenant`) dentro de un `try/catch` que sólo escribe
   en consola. Confirma N-7.
3. La exportación de portabilidad arma la lista de columnas desde
   `information_schema.columns` (`portabilidad.service.ts:200`). Una columna
   generada nueva en `field_origin` **saldría en la exportación**. No se midió
   si eso rompe `scripts/check-inventario-organizacion.mjs` o alguna prueba.

## 2. Decisiones de diseño que se iban a escribir en §4 a §7

Ninguna está ensayada. Las que dependen de una pregunta del dueño van en §3.

### 2.1 Un paso, una migración; seis pasos

El siguiente número libre es **0084** (faltan 0077, 0078 y 0080 por diseño; el
último es 0083). Orden propuesto, pensado para que la clave que puede chocar
con datos locales vaya la última y no bloquee a las demás (`migrar.mjs` aplica
en orden y se detiene en el primer fallo):

| Migración | Qué | Camino B | Postcondición que aborta |
|---|---|---|---|
| 0084 | `challenge`: clave compuesta `(need_id, organization_id)` hacia `need`, **y `need_id` inmutable** en el mismo paso | Sí: `need`, `challenge` | Las dos tablas con RLS habilitada y forzada; la clave existe y apunta a `need`; el disparador de inmutabilidad existe y está activo |
| 0085 | `challenge`: índice único parcial (forma provisional, §3) | Sí, sólo para nombrar los duplicados antes; el índice no lo necesita | El índice existe, es único y válido; `challenge` forzada |
| 0086 | `file_asset`: clave compuesta hacia `need` | Sí: `need`, `file_asset` | Como la 0084 |
| 0087 | Disparadores de validación en `audit_event`, `ai_interaction`, `meeting`, `knowledge_asset` y `field_origin` (éste en `INSERT` **y** `UPDATE OF subject_type, subject_id, organization_id`) | No lee filas; lleva el `SET LOCAL` igual | Los cinco disparadores existen y están activos |
| 0088 | Privilegios de `need`: `REVOKE UPDATE, DELETE, INSERT`; `GRANT UPDATE` e `INSERT` por columnas | No | `has_table_privilege` y `has_column_privilege` columna por columna, para `vt_app_runtime` y para todo rol que sea miembro suyo; toda columna de `need` clasificada |
| 0089 | `field_origin`: clave real por columna generada | Sí: `need`, `field_origin` | Como la 0084 |

Así, donde la 0089 no pueda entrar por datos, la 0087 ya deja en `field_origin`
el mínimo aceptado en 13.5 (disparador también en `UPDATE`).

### 2.2 La plantilla del camino B

Para todo paso que valide una clave o lea filas de una tabla forzada, en este
orden y dentro de un único `BEGIN`/`COMMIT`:

1. `SET LOCAL row_security = off` — el cable trampa: una consulta que la RLS
   filtraría da error en vez de cero filas.
2. Comprobación de propietario **con excepción explícita**: si alguna de las
   tablas implicadas no es de `current_user` y `current_user` no es
   superusuario, se aborta diciendo cuál (N-2).
3. `LOCK TABLE … IN ACCESS EXCLUSIVE MODE` sobre las tablas implicadas.
4. `NO FORCE ROW LEVEL SECURITY` en todas ellas.
5. **Recuento de violaciones con identificadores**, que ahora sí ve la tabla
   entera; si hay alguna, excepción con los ids. Sustituye con ventaja al
   preflight organización a organización, que queda descrito como red
   adicional pero no hace falta dentro de esta ventana.
6. `DROP CONSTRAINT IF EXISTS` y `ADD CONSTRAINT` (idempotente; la validación
   es real porque el propietario ya no está sujeto a la RLS).
7. `FORCE ROW LEVEL SECURITY` en todas.
8. Postcondición sobre `pg_class` (`relrowsecurity` y `relforcerowsecurity`),
   sobre la restricción y sobre lo demás que el paso cree. `convalidated` no
   se usa como evidencia.

Tras el paso 7 cualquier lectura de esas tablas daría error por el paso 1: es
deliberado, nada debe leerlas ya.

### 2.3 `need_id` inmutable (N-1)

Disparador propio, `BEFORE UPDATE` en `challenge`, con
`WHEN (NEW.need_id IS DISTINCT FROM OLD.need_id)`: rechaza todo cambio, también
de nulo a un valor (un desafío directo ya enviado reapuntado a una necesidad en
borrador la abriría a quien revisa). Ata a todos los roles. Comprobado por
búsqueda que nada en `apps/api/src`, `db/tests`, las semillas ni `scripts`
escribe `need_id` en un `UPDATE`.

### 2.4 Las polimórficas y N-8

**N-8 obliga a deshacer lo que el diseño llamaba H-2.** El borrador comparaba
la organización siempre, y con eso quien lee una necesidad ajena por la 0081 o
la 0083 dejaba de poder escribir filas propias sobre ella, cosa que HEAD
acepta. El supervisor pidió no decidirlo por omisión. La función quedaría así,
en palabras: la necesidad tiene que ser **visible para quien escribe** y,
además, o es de la organización de la fila, **o la transacción declaró
`vt.alcance = 'admisibilidad'`**. Sin alcance, la cruzada se sigue rechazando;
con alcance, sólo pasa la que las políticas dejan leer. El caso se fija con una
prueba rotulada «sigue aceptándose, pendiente de P-32».

Consecuencia que hay que escribir en §4.4: la mutación de control K4n cambia de
signo. Los casos que sostienen el disparador pasan a ser tres: cruzada sin
alcance (rechaza), cruzada con alcance sobre una necesidad **no legible**
(rechaza), cruzada con alcance sobre una legible (acepta).

- **`audit_event`:** con tipo `need`, el id es obligatorio. **`ai_interaction`:**
  el id nulo se sigue admitiendo (la suite `m12-el-gasto-no-se-edita.sql`
  siembra cinco filas así).
- **`meeting`: disparador, no clave real.** Una clave sin acción haría
  imborrable una necesidad con reunión, y una cascada se llevaría la reunión
  con sus actas, que son de sólo alta. Las dos contestan la pregunta 1 de §8
  por efecto secundario. El disparador cubre `INSERT` y `UPDATE` del sujeto.
- **`field_origin`: clave real, pero simple.** Columna generada `need_id`
  (el `subject_id` cuando el tipo es `need`) y clave hacia `need (id)`, más un
  índice parcial sobre esa columna. **No compuesta con la organización**, a
  diferencia de lo que QA midió en `fkreal.sql`: la compuesta rechazaría el
  caso N-8. La organización la sigue cuidando el disparador de la 0087.
- Las cinco llevan `ERRCODE` de clave foránea y nombre de restricción, para que
  `traducirRestricciones` pueda dar un mensaje.

### 2.5 Privilegios de `need` (N-5, N-6)

- `UPDATE` por columnas: `title`, `description`, `territory`, `commune_cut`,
  `status`, `version`, `updated_at`.
- `INSERT` por columnas: las siete que escribe el API (`organization_id`,
  `created_by`, `title`, `description`, `original_text`, `territory`,
  `commune_cut`) **más `id`**. El API no manda `id`, pero cinco suites de
  `db/tests` siembran necesidades con id fijo como el rol de la aplicación;
  conceder `id` no debilita ninguna invariante. Fuera quedan `status`,
  `visibility`, `version`, `created_at` y `updated_at`.
- **Límite que hay que escribir sin adornos:** cerrar `status` en el alta no
  impide una necesidad `converted` sin desafío, porque `UPDATE (status)` sigue
  concedido: es B-02, fuera de esta issue. Lo que el `INSERT` por columnas
  cierra de verdad es nacer con `visibility` distinta de `private`. El «autor
  ajeno» de N-5 tampoco lo cierra un privilegio: `created_by` tiene que poder
  escribirse en el alta.
- Dos líneas de `m03-admisibilidad-entre-organizaciones.sql` (387 y 400)
  insertan con `status`: habría que reescribirlas como alta más `UPDATE`.
- Suite nueva para la puerta: lista concedida y lista cerrada escritas en el
  fichero; cada columna de `need` tiene que estar en una de las dos, y el
  privilegio real tiene que coincidir.

### 2.6 Código del API

- `convertirEnDesafio`: envolver el `INSERT` en `traducirRestricciones`, con el
  nombre del índice único hacia `VT_NEED_ALREADY_CONVERTED`.
- `crearActivo` (`knowledge.service.ts`): traducir la restricción del
  disparador a un error legible; hoy no hay comprobación previa.
- `stress.test.ts`: la limpieza tiene que borrar con el propietario y dejar de
  tragarse el error.
- La carrera sin candado, con dos conexiones: como prueba del API, no como
  suite SQL.

### 2.7 Pruebas de la propia migración

No caben en `db/tests` (la suite corre sobre una base ya migrada y no puede
aplicar un fichero). Irían como guion repetible junto a `experimentos-HEAD.sql`:
base construida hasta la 0083, fila violadora sembrada, y comprobar que cada
paso **aborta** y deja el esquema como estaba; y el caso N-2, con la tabla a
nombre de otro propietario.

## 3. Decisiones provisionales donde el DDL depende del dueño

Ninguna contesta la pregunta. Son la forma que menos cierra, con su vuelta
atrás.

| Pregunta de §8 | Forma provisional | Por qué | Cómo se revierte |
|---|---|---|---|
| 4 · ¿Una necesidad cuyo desafío se cerró puede volver a convertirse? | Índice único **sólo entre desafíos no cerrados** (`need_id` no nulo y `status <> 'closed'`) | No cierra lo que la 0036 deja escrito («lo que haya que retomar se registra como un desafío nuevo»). El API sigue respondiendo 409: la necesidad queda `converted` | Reemplazar por el índice incondicional. Si para entonces hay dos desafíos de una necesidad, la creación falla con ruido |
| 1 · Retención de la historia | `field_origin` con `ON DELETE CASCADE`; ninguna otra tabla con acción al borrar | No es auditoría: guarda el origen del valor **actual**, y sin necesidad no hay valor. Con «sin acción», 25 ficheros de prueba que borran necesidades dejarían de poder limpiar. **Es la decisión más discutible de las tres** y toca una tabla que §8 nombra | Cambiar la clave a «sin acción» en una migración nueva |
| 8 · ¿Quien lee una necesidad ajena escribe historia sobre ella? | Se sigue aceptando, como en HEAD (§2.4) | Orden del supervisor: no decidir por omisión | Quitar la rama del alcance en la función del disparador |

## 4. Lo visto en `vt_dev` que afecta a las restricciones

Medido en la fase 1 (§6.1 del diseño), **no repetido hoy**:

- 0 filas violan las claves de `challenge` y `file_asset` ni el índice único.
- **4.495 de 4.743 filas de `field_origin` de tipo `need` nombran una necesidad
  que no existe.** Con la clave real de la 0089, esa migración **aborta** en
  `vt_dev`. No se propone borrarlas a ciegas: son restos de las pruebas del API
  (borran la necesidad como `vt_migrator` y dejan el origen). Opciones para
  quien decida: limpieza por migración aparte, sólo de filas de tipo `need` sin
  necesidad; o reconstruir `vt_dev`; o dejar `vt_dev` sin la 0089.
- 706 eventos de bitácora y 115 usos de IA huérfanos: no afectan, los
  disparadores validan al escribir.
- `vt` (la del stack): 0 huérfanas en todo; las seis migraciones entrarían.
- La consulta `consulta-fk-violadas.sql` **no se corrió** sobre ninguna de las
  dos. Hay que correrla antes de aplicar nada, mirando que `ve_todo` salga
  verdadera.

## 5. Orden en que se seguiría

1. Leer `p2.sql`, `p2b.sql` y `p2c.sql` de QA, que quedaron sin leer.
2. Escribir las seis migraciones **fuera del árbol** y ensayarlas sobre un clon
   de `vt_ci_modulos`: las 23 suites, `experimentos-HEAD.sql` antes y después,
   y los casos de §2.4. Medir la columna generada frente a
   `check-inventario-organizacion.mjs`, `check-inventario-personal.mjs` y
   `pnpm docs:inventario`. Si rompe algo que no se resuelva, `field_origin` se
   queda con el disparador y se dice.
3. Con eso medido, reescribir §4 a §7 de `DISENO_335_SEGUNDA_BARRERA.md`,
   añadir la nota de consolidación al final de §13 y meter los guiones de los
   casos junto a `experimentos-HEAD.sql`. Un commit. **Borrar este fichero en
   ese mismo commit.**
4. Etapa 2.2, un commit por migración con sus suites: `git add` del fichero y
   **después** `--sellar`. Reescribir `cross-tenant.sql:88-94` y ADM-07e junto
   a la 0088.
5. Correr `consulta-fk-violadas.sql` sobre `vt` y `vt_dev`, guardar la salida,
   aplicar con `migrar.mjs` como `vt_migrator`. En `vt_dev`, parar antes de la
   0089 y preguntar.
6. Código del API (§2.6), un commit.
7. Suite del API contra una base desechable, `pnpm verify:quick` y `pnpm gate`
   una vez. `pnpm docs:inventario` y `pnpm docs:check`. Commit de documentación.

## 6. NO MEDIDO en esta sesión

Todo lo de §2 y §3. No se creó ninguna base, no se escribió ningún DDL y no se
corrió ninguna suite. Las cifras de `vt_dev` son las de la fase 1.
