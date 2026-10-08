# Periodo de demostración — tres cuentas operando en producción

> **RETIRADO el 07-10-2026 (#333).** `db/seed-demo-operadores.sql` ya no se
> ejecuta: se detiene en su primera línea con un error. Insertaba necesidades en
> una universidad, y desde la migración `0085` una necesidad sólo la registra una
> empresa. Las órdenes de más abajo que lo aplican quedan como historia del
> 14-09; no las corras. Si el contenido está cargado en producción, retirarlo
> sigue siendo decisión del dueño (D-6, SIM-11) y se hace con
> `db/seed-demo-operadores-revertir.sql`.

Procedimiento para que tres personas entren con su cuenta de Google y muestren
flujos reales del producto, sobre datos de producción y no sobre localhost.

> **Desde el 01-10-2026 (#295):** para dar capacidad de plataforma y membresías
> a una cuenta real se usa [`APROVISIONAR-CUENTAS.md`](APROVISIONAR-CUENTAS.md),
> que otorga por las funciones del producto y deja evento en la bitácora. Las
> membresías que inserta `db/seed-demo-operadores.sql` (bloque 3) **no dejan
> ningún evento**: lo que sigue se conserva como historia del 14-09 y para el
> contenido de demostración, no como forma de dar acceso.

Este documento **no contiene los correos ni ninguna contraseña**. Los pone quien
ejecuta, en la línea de comandos. La migración `0052` lo dice de su propia
tabla: «los correos NO viven en el código».

---

## Lo primero, porque cambia todo el plan

**No se pueden asignar membresías a un correo antes del primer ingreso.**

La identidad se resuelve por `(provider, subject)` de Google — ADR-045 —, no por
dirección de correo. Inventar un `subject` para adelantar trabajo crea una
identidad huérfana: cuando la persona entre de verdad, Google traerá su subject
real, no habrá coincidencia, se aprovisionará una **segunda** identidad, y las
membresías quedarán colgando de la primera. La persona entra, no ve nada, y el
desastre parece un problema de permisos.

Lo único que sí se puede adelantar es la **capacidad de plataforma**, y existe
un mecanismo para eso: `platform_admin_pendiente` (migración `0052`). Se
registra el correo; en el login, si Google afirma ese correo **verificado**, la
identidad recién resuelta recibe la capacidad y la fila queda marcada con quién
y cuándo. Sin verificación no se otorga nada.

De ahí la forma del procedimiento: **sembrar → que entren → volver a sembrar**.

---

## El flujo, en tres pasos

### Paso 1 · Sembrar (antes de que entren)

```bash
# SIEMPRE respaldo antes de tocar producción.
ssh vt-pg 'pg_dump "${DATABASE_URL%/*}/vt" --no-owner --no-acl' \
  > /ruta/fuera/del/repo/prod-vt-$(date +%Y%m%d-%H%M).sql

ssh vt-pg 'psql "${DATABASE_URL%/*}/vt" -v ON_ERROR_STOP=1 \
     -v correo_a=… -v correo_b=… -v correo_c=… \
     -v org_empresa=… -f -' < db/seed-demo-operadores.sql
```

Los cuatro parámetros:

| Parámetro | Quién / qué |
|---|---|
| `correo_a` | Opera universidad **y** empresa. Autor del contenido de ambas. |
| `correo_b` | Gestor **regional** en la Secretaría Técnica, y gestor en la universidad. |
| `correo_c` | Entra por la empresa; también gestor en la universidad. |
| `org_empresa` | `organization.id` de la empresa que **ya existe** en el destino. |

Sin alguno de los cuatro, el script se detiene y no hace nada. Un `-v` que falta
convertiría el correo en cadena vacía y el archivo correría en verde sin enlazar
a nadie: la peor forma de fallar, la silenciosa.

El script deja escritos los tres otorgamientos pendientes y, **para quien ya
tenga identidad**, sus membresías y su contenido. Para quien no, no hace nada:
no falla, no deja filas a medias.

### Paso 2 · Que cada uno entre una vez

Con su cuenta de Google, en <https://www.vinculaterritorio.cl>. Con eso:

- se crea su `vt_identity` con el `subject` real que Google afirma;
- se consume su otorgamiento y recibe la capacidad de plataforma.

El correo tiene que estar **verificado** en Google. Si no lo está, entra igual
pero sin capacidad de plataforma, y no hay nada que arreglar en la base: se
verifica el correo y se vuelve a entrar.

### Paso 3 · Volver a ejecutar el mismo archivo

```bash
ssh vt-pg 'psql "${DATABASE_URL%/*}/vt" -v ON_ERROR_STOP=1 \
     -v correo_a=… -v correo_b=… -v correo_c=… \
     -v org_empresa=… -f -' < db/seed-demo-operadores.sql
```

**El mismo archivo, no otro.** Todo bloque que necesita una identidad la resuelve
con el mismo `JOIN` contra `authentication_identity` por correo verificado, así
que la segunda pasada completa lo de quien acaba de entrar y no toca lo de los
demás. Se puede correr tantas veces como haga falta: medido contra producción el
14-09-2026, la segunda pasada devuelve `INSERT 0 0` en los siete bloques.

El propio script imprime al final quién tiene identidad, quién capacidad de
plataforma y cuántos contextos activos. No hay que declararlo: se lee.

---

## Qué queda montado

Tres organizaciones, que es el triángulo que el producto existe para conectar:

| Organización | Tipo | Contenido |
|---|---|---|
| La empresa que ya existía | `empresa` | Su contenido real **intacto**, más un borrador y una estructurada |
| Universidad Adventista de Chile | `universidad` | 1 borrador · 1 estructurada · 1 convertida · 1 desafío |
| Secretaría Técnica de Vinculación Ñuble | `estado` | 1 borrador · 1 estructurada |

Los estados son distintos a propósito. Una bandeja donde todo está en el mismo
casillero no enseña el flujo: enseña una lista.

Y dos contextos por persona, también a propósito: sin dos, no se puede demostrar
la conmutación de contexto, que es el corazón del modelo — y la regla de que
cambiar de contexto **recalcula** permisos y no otorga nuevos.

---

## Cómo se deshace

```bash
ssh vt-pg 'psql "${DATABASE_URL%/*}/vt" -v ON_ERROR_STOP=1 \
     -v correo_a=… -v correo_b=… -v correo_c=… \
     -f -' < db/seed-demo-operadores-revertir.sql
```

Borra sólo lo que la semilla creó — todo lleva identificadores que empiezan por
`de300000` — y nunca identidades, personas, la capacidad ya concedida ni el
contenido real de la empresa.

Está **probada**, no sólo escrita: al probarla se descubrió que un
`DELETE FROM need` a secas borra cero filas, porque la RLS está forzada y sin
`vt.organization_id` la política no deja ver ni borrar nada. No falla: informa
`DELETE 0` y sigue, y después el borrado de la organización muere por clave
foránea señalando filas que uno cree haber borrado. Por eso la reversión recorre
las organizaciones fijando el contexto en cada una.

---

## Verificar sin fabricar credenciales

No se acuñan sesiones de producción para las cuentas de otra persona. Es
fabricar una credencial de un tercero, y no hace falta: lo que va a devolver el
API se puede leer con la consulta que el propio API ejecuta.

**Anónimo** — las cuatro puertas cierran con JSON, no con HTML:

```bash
for r in /session /contexts /needs /admin/organizations; do
  curl -s -o /dev/null -w "$r %{http_code}\n" https://www.vinculaterritorio.cl/api/v1$r
done
```

**Aislamiento real** — con el rol de la aplicación, no con el de administración:

```sql
DO $v$
DECLARE r record; n int;
BEGIN
  SET LOCAL ROLE vt_app;          -- ← sin esto la comprobación no vale nada
  FOR r IN SELECT id, legal_name FROM organization LOOP
    PERFORM set_config('vt.organization_id', r.id::text, true);
    SELECT count(*) INTO n FROM need;
    RAISE NOTICE '% → % necesidades', r.legal_name, n;
  END LOOP;
END $v$;
```

`SET LOCAL ROLE vt_app` no es un detalle. Por el túnel se conecta como
`postgres`, que es superusuario y tiene `rolbypassrls`: sin cambiar de rol, la
comprobación devuelve **todas** las filas en **todos** los contextos y parece
una fuga de inquilinos que no existe. Pasó el 14-09-2026 y costó un susto.

Medido así el 14-09-2026: 6 · 3 · 2 necesidades por contexto, y **0 sin contexto
activo**.

---

## Lo que este procedimiento no arregla

- **Dos de las cuatro necesidades reales de la empresa tienen el título vacío.**
  Es contenido real de una persona y no me corresponde reescribirlo. Se arregla
  desde el producto, editando cada una.
- **Deriva de esquema en producción**: existe `organization.name` y una tabla
  `vt_schema_migration` que ninguna migración crea. Ambas son inofensivas —la
  columna es anulable y el API lee `legal_name`— pero significan que producción
  no es idéntica a una base creada desde `db/migrations/`.
- **`AUTH0_POST_LOGIN_PATH` vale `C:/Program Files/Git/`** en Railway: una ruta
  de Windows que Git Bash fabricó al fijar la variable. Hoy no rompe nada porque
  el módulo que la lee no está cableado (`app.module.ts` sólo registra
  `modules/auth`, cuyo destino por defecto es `/mi-trabajo`), pero es una trampa
  para quien conecte ese módulo algún día.
