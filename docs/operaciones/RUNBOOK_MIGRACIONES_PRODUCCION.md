# Runbook · Migraciones en producción (base `vt`)

> Escrito el 02-10-2026 (#302) a partir de lo que se hizo en el despliegue del
> 01-10-2026 (L-171) y de lo que hacen `scripts/migrar.mjs` y
> `scripts/desplegar-api.sh`. Sustituye al paso 3 de
> `RUNBOOK_DESPLIEGUE_2026-09-29.md`, que no decía lo que aquí se dice.

## Por qué existe

El 01-10-2026 la migración `0072_retira_m10_falso.sql` estuvo a punto de dejar
producción a medio migrar. La 0072 borra dos recibos de `schema_migration`. En
producción esa tabla **es del superusuario** y `vt_migrator`, que es el rol con
el que corre `migrar.mjs`, **no puede borrar en ella**. Con el ejecutor como
migrador, la corrida se habría detenido en la 0072 con cuatro migraciones ya
aplicadas.

No lo atrapó la puerta ni el ensayo de `migrar.mjs`. Lo atrapó **aplicar las
migraciones sobre una copia del respaldo con los propietarios de producción**.
Por eso ese paso es obligatorio y no se salta por prisa.

Por qué ni la puerta ni el ensayo lo ven:

- `pnpm gate` construye el esquema sobre una base **vacía**, donde todo lo crea
  y lo posee `vt_migrator`. Ahí la 0072 pasa.
- `node scripts/migrar.mjs` sin `--aplicar` **no ejecuta SQL**: lista qué falta y
  comprueba sellos. No puede ver un permiso que falta.
- En local, `vt_migrator` es dueño de toda la base (`postgres-init/00-vt-roles.sql`).
  En producción hay tablas creadas a mano por el superusuario.

## Quién lo ejecuta

El dueño. Un agente sólo toca producción **con orden expresa del dueño para ese
despliegue**, y la orden queda citada en el asiento del LEDGER (así se hizo el
01-10: L-171 y L-174). Sin esa orden, el agente prepara el ensayo sobre la copia
y entrega el resultado; no sigue.

Las tres trampas de producción de `CLAUDE.md` valen aquí: la base es **`vt`**, no
`railway`; `railway logs` necesita `--service vinculaterritorio-api`; mezclar a
`main` **no** despliega el API.

---

## 1 · Respaldo: el punto de retorno

```bash
ssh vt-pg 'pg_dump --format=custom "${DATABASE_URL%/*}/vt"' > vt-prod-antes-de-<desde>-<hasta>-<fecha>.dump
ls -lh vt-prod-antes-de-*.dump          # que no pese 0 bytes
sha256sum vt-prod-antes-de-*.dump       # se anota en el LEDGER
pg_restore --list vt-prod-antes-de-*.dump | grep -c ' TABLE '   # cuántas tablas trae
```

**Sin `--no-owner`.** El runbook del 29-09 lo pedía; con esa opción el respaldo
pierde quién es dueño de cada tabla, que es justo el dato que hizo fallar la
0072, y el ensayo del paso 3 deja de parecerse a producción.

El respaldo se guarda **fuera del repositorio**. El del 01-10 quedó en
`~/.vinculaterritorio/respaldos/vt-prod-antes-de-0065-0075-20261001.dump`
(sha256 `7073847c…`, 76 tablas, según L-171).

Si el respaldo falla, **no se sigue**.

## 2 · Mirar sin tocar: recibos, dueños y permisos

Todo de sólo lectura. La salida se guarda: es con lo que se compara la copia.

```bash
ssh vt-pg 'psql "${DATABASE_URL%/*}/vt" -X -v ON_ERROR_STOP=1' <<'SQL'
BEGIN READ ONLY;
SELECT current_database(), current_user;                -- debe decir vt
SELECT count(*) AS recibos FROM schema_migration;
SELECT nombre, left(sello, 12) FROM schema_migration ORDER BY nombre DESC LIMIT 15;

-- Qué tablas NO son del migrador. Cada una es un sitio donde una migración
-- que corra como vt_migrator puede quedarse sin permiso.
SELECT tablename, tableowner FROM pg_tables
 WHERE schemaname = 'public' AND tableowner <> 'vt_migrator' ORDER BY 1;

-- Qué puede hacer el migrador sobre el registro de recibos.
SELECT has_table_privilege('vt_migrator', 'public.schema_migration', 'SELECT') AS lee,
       has_table_privilege('vt_migrator', 'public.schema_migration', 'INSERT') AS apunta,
       has_table_privilege('vt_migrator', 'public.schema_migration', 'DELETE') AS borra;
ROLLBACK;
SQL
```

Lo medido el 01-10 (L-171): `schema_migration` es del superusuario y el migrador
no puede borrar en ella; sí apunta recibos (la corrida de `migrar.mjs` dejó 66 de
66). La salida literal de esta consulta no quedó guardada en el repositorio.

## 3 · Ensayo obligatorio sobre una copia con los propietarios de producción

**No es opcional y no lo sustituye nada de lo que hay en verde.** Se restaura el
respaldo del paso 1 en una instancia local **desechable**, nunca en la `vt` del
stack de Docker (se llama igual que la de producción: confirma host y puerto).

1. Una instancia PostgreSQL 18 vacía, con los mismos roles que producción
   (`vt_migrator`, `vt_app_runtime` y el superusuario) creados **antes** de
   restaurar, para que `pg_restore` pueda devolver cada tabla a su dueño.
2. Restaurar como superusuario, **sin `--no-owner`**:

   ```bash
   pg_restore --dbname=<url de superusuario de la copia> --exit-on-error vt-prod-antes-de-*.dump
   ```

3. **Comprobar que la copia es fiel antes de creerle:** correr en la copia las
   dos consultas de dueños y permisos del paso 2. Deben dar **lo mismo** que
   producción. Si en la copia el migrador es dueño de todo, el ensayo no prueba
   nada: se rehace la copia.
4. Leer las migraciones pendientes buscando lo que el migrador puede no poder
   hacer. Es una búsqueda, no un veredicto: lo que decide es el punto 5.

   ```bash
   grep -nEi 'DELETE FROM|TRUNCATE|DROP |ALTER TABLE|OWNER TO|schema_migration' db/migrations/<pendientes>.sql
   ```

5. Aplicar en la copia **exactamente como se piensa aplicar en producción**: el
   mismo rol, el mismo orden, las mismas órdenes.

   ```bash
   DATABASE_MIGRATION_URL=<url de vt_migrator hacia la COPIA> node scripts/migrar.mjs            # ensayo: lista
   DATABASE_MIGRATION_URL=<url de vt_migrator hacia la COPIA> node scripts/migrar.mjs --aplicar
   ```

6. Si una migración falla con `permission denied` o `must be owner`, **ése es el
   hallazgo**. Se decide cómo se aplicará en producción (paso 4), se rehace la
   copia desde el respaldo y se ensaya otra vez con el plan corregido, hasta que
   el plan entero pase de una sola vez.
7. El ensayo termina cuando, en la copia: `migrar.mjs` dice «Al día» —o «Al día
   salvo N retenida(s)», si las hay—, los recibos son tantos como ficheros hay en
   `db/migrations` **menos las retenidas**, y los conteos de datos son los de
   antes (organizaciones, personas, membresías, necesidades).

Si `db/migrations/RETENIDAS.txt` retiene alguna migración, el punto 5 se corre
con `--como-produccion`: ver «Migraciones retenidas», más abajo.

Qué se guarda como evidencia: la salida del punto 3, la del punto 5 y los
conteos del punto 7.

## 4 · Aplicar en producción

Sólo con el ensayo del paso 3 limpio, y **con el mismo plan que pasó en la copia**.

Si entre las pendientes está la `0089` o la `0094`, antes se lee «La 0089 y la
0094 (#343)», más abajo. La 0094 no pide nada. La 0089, sobre una base que aún
no la tenga, lleva una consulta previa que debe dar cero y se aplica con poco
tráfico.

### 4.1 · Lo que el migrador puede hacer: `migrar.mjs`, como `vt_migrator`

```bash
DATABASE_MIGRATION_URL=<url de vt_migrator hacia la base vt> node scripts/migrar.mjs            # ensayo
DATABASE_MIGRATION_URL=<url de vt_migrator hacia la base vt> node scripts/migrar.mjs --aplicar
```

El ejecutor se conecta como **`vt_migrator`**, no como el superusuario: las
tablas nuevas deben quedar a nombre del migrador, como en cualquier otra base.
La base de producción sólo se alcanza a través de `ssh vt-pg`. `migrar.mjs`
toma host, puerto, base y usuario de `DATABASE_MIGRATION_URL` y admite cambiar
el binario con `PSQL_BIN`; la contraseña viaja por `PGPASSWORD`, nunca como
argumento.

> **Medido el 07-10-2026 (L-192).** La base de producción no se alcanza con una
> URL: se entra por `ssh vt-pg` como superusuario y se fija `role = vt_migrator`
> para toda la sesión. Lo hace `scripts/psql-como-migrador.mjs`, que se le pasa a
> `migrar.mjs` como `PSQL_BIN`; la URL sólo sirve para que el ejecutor tenga un
> nombre que imprimir, y no lleva contraseña:
>
> ```bash
> export PSQL_BIN="node scripts/psql-como-migrador.mjs"
> # la copia del paso 3 (misma mecánica que producción):
> VT_DESTINO=copia:<base> DATABASE_MIGRATION_URL=postgresql://vt_migrator@local.invalid/<base> node scripts/migrar.mjs --aplicar
> # producción:
> VT_DESTINO=produccion DATABASE_MIGRATION_URL=postgresql://vt_migrator@vt-pg.invalid/vt node scripts/migrar.mjs            # ensayo
> VT_DESTINO=produccion DATABASE_MIGRATION_URL=postgresql://vt_migrator@vt-pg.invalid/vt node scripts/migrar.mjs --aplicar
> ```
>
> Antes de creerle: `echo 'select current_user, session_user, current_database();' | VT_DESTINO=produccion node scripts/psql-como-migrador.mjs -tA`
> debe decir `vt_migrator|postgres|vt`.
>
> **La copia del paso 3 se crea con `OWNER vt_migrator`.** En producción el dueño
> de la BASE es el migrador, y de ahí le viene poder crear funciones en `public`.
> El 07-10 la primera copia se creó a nombre del superusuario y la 0081 falló con
> `permission denied for schema public`: era la copia la que no era fiel. A las
> consultas de fidelidad del punto 3 se les suma:
> `SELECT has_schema_privilege('vt_migrator','public','CREATE'), (SELECT datdba::regrole FROM pg_database WHERE datname = current_database());`
>
> **Desplegar con el árbol sucio.** Si hay trabajo sin confirmar en el árbol,
> `migrar.mjs` leería también sus migraciones a medio escribir. Se migra y se
> despliega desde un `git worktree add --detach <dir> origin/main` limpio; ahí
> `railway up` necesita `--project <id> --environment production`, porque el
> enlace de Railway es del directorio.

Si `migrar.mjs` se detiene, **no se reintenta a mano**: aplica primero y apunta
después, así que la migración que falló no quedó registrada y las anteriores sí.

### 4.2 · Lo que el migrador no puede hacer: a mano, como superusuario, con su recibo

Es el caso de la 0072 y de cualquier migración futura que borre o modifique
filas de `schema_migration`, o que toque una tabla que no es del migrador.

```bash
ssh vt-pg 'psql "${DATABASE_URL%/*}/vt" -X -v ON_ERROR_STOP=1' < db/migrations/<fichero>.sql
```

Y **en el mismo acto, su recibo**, con el sello de `db/migrations/SELLOS.txt`
(no se calcula a mano ni se pone `'0'`):

```bash
grep '<fichero>.sql' db/migrations/SELLOS.txt        # el sello es la primera columna
ssh vt-pg 'psql "${DATABASE_URL%/*}/vt" -X -v ON_ERROR_STOP=1' <<'SQL'
INSERT INTO schema_migration (nombre, sello) VALUES ('<fichero>.sql', '<sello>');
SQL
```

Sin el recibo, la siguiente corrida de `migrar.mjs` intentaría aplicarla otra
vez. Con un recibo de sello distinto al de `SELLOS.txt`, se negaría a seguir.

Así se hizo el 01-10 (L-171): **0072 a mano como superusuario con su recibo**, y
0065, 0069, 0070, 0071, 0073, 0074 y 0075 con `migrar.mjs` como `vt_migrator`.

### 4.3 · Comprobar los recibos

```bash
ssh vt-pg 'psql "${DATABASE_URL%/*}/vt" -X -tA' <<'SQL'
SELECT count(*) FROM schema_migration;
SQL
git ls-files 'db/migrations/*.sql' | wc -l          # deben coincidir, menos las retenidas
grep -cvE '^\s*(#|$)' db/migrations/RETENIDAS.txt   # cuántas hay retenidas
DATABASE_MIGRATION_URL=<…> node scripts/migrar.mjs   # debe decir «Al día: no falta ninguna», o «Al día salvo N retenida(s)» con las de ese fichero
```

El 01-10 dio 66 de 66. Más las comprobaciones propias de lo que se migró (aquel
día: `membership` con RLS forzada y 7 políticas, sin los triggers de la 0064 ni
las tablas del M10 falso) y los conteos de datos, que deben ser los de antes.

## 5 · Desplegar el API y comprobar que llegó

**Las migraciones van antes que el API.** Si el API nuevo arranca sobre un
esquema viejo, las rutas que usan lo nuevo dan 500.

```bash
git switch main && git pull --ff-only
bash scripts/desplegar-api.sh          # se niega con el árbol sucio o fuera de main
```

`desplegar-api.sh` imprime el punto de retorno, fija `VT_COMMIT`, sube la imagen
y **espera hasta cinco minutos** a que `scripts/vigilar-produccion.mjs` salga en
verde; si no converge, sale con 1. No aplica migraciones.

```bash
pnpm vigilar        # api=<sha>  main=<sha>, iguales; 0 = acreditado, 1 = falla, 2 = no medido
```

El vigía compara el commit de `/health` con el `main` **del remoto**. Si `main`
local tiene commits sin empujar, «al día» no los incluye.

## 6 · Si algo sale mal

- **Falla una migración en producción:** no debería, si el ensayo fue fiel. Se
  para, se anota cuál y con qué error, y se decide con el dueño entre terminar el
  plan o restaurar el respaldo del paso 1. Nada de reintentar a mano.
- **El API arranca mal:** se vuelve al commit anterior con `desplegar-api.sh`
  desde ese commit. Para el panel de Railway valen las reglas de `CLAUDE.md`
  («Limitación escrita, reducida (#237)»).
- **Hay que deshacer la 0094:** «Cómo se revierte la 0094», más abajo. No es
  restaurar el respaldo: es volver a crear una función y su comentario, y borrar
  un recibo.

## 7 · Dejarlo escrito

Un asiento en `gobernanza/LEDGER.md` con: quién dio la orden, el nombre y el
sha256 del respaldo, qué se aplicó a mano y qué con `migrar.mjs`, los recibos
(N de N, y cuáles quedaron retenidas), la salida de `pnpm vigilar` y lo NO
MEDIDO.

## Correcciones del 30-10-2026 (L-252, despliegue de 0099–0127)

**1 · Acceso sin `ssh vt-pg`.** Si la máquina no tiene el alias `vt-pg`, la base
de producción se alcanza por el CLI de Railway: `railway login` (el dueño
autoriza en railway.com/activate), `railway link -p vinculaterritorio-api -s
vinculaterritorio-api`, una clave SSH registrada (`railway ssh keys add < clave.pub`)
y `railway connect postgres --tunnel-only -P 55990`, que deja la base en
`127.0.0.1:55990`. `PSQL_BIN` es entonces un envoltorio que corre
`docker run --rm --network host -i -e PGPASSWORD=… -e PGOPTIONS=-c role=vt_migrator
postgres:18-alpine psql postgresql://postgres@127.0.0.1:55990/vt -X` — el mismo
contrato que `psql-como-migrador.mjs` (stdin tal cual, args a psql, SET ROLE
vt_migrator). La contraseña sale de `railway variables --service postgres --kv`
(`POSTGRES_PASSWORD`), nunca del `.env`: el bloque «PRODUCCIÓN — Vercel +
Railway» de ése está MUERTO (el proyecto Supabase no resuelve por DNS y el
pooler dice «tenant not found»). La base real es `postgres.railway.internal:5432/vt`.

**2 · Dos fidelidades más de la copia, que pg_dump no trae.** El ensayo del paso 3
caza lo que la puerta no ve, pero sólo si la copia reproduce DOS cosas que no
están en el volcado (al 30-10-2026 costaron una corrida fallida en producción):

- **El dueño de la BASE.** En producción `vt` es de `vt_migrator`. Como el
  esquema `public` es de `pg_database_owner`, eso es lo que le da al migrador
  el `CREATE` en `public` (PG 15+ no lo da por defecto). La copia debe crearse
  con `CREATE DATABASE … OWNER TO vt_migrator` ANTES de restaurar; si no, la
  primera migración que cree algo en `public` falla con «permission denied for
  schema public» (pasó con la 0099).
- **El grafo GLOBAL de roles** (membresías y atributos). Producción tenía
  `GRANT vt_app_runtime TO vt_migrator` — una deriva de un bootstrap viejo; la
  casa sólo da `vt_app_runtime TO vt_app` (postgres-init/20-local-roles.sql).
  La 0113 se niega a instalarse mientras esa puerta existe («actúan como
  vt_app_runtime y son… miembros del propietario de organization»), y la copia
  con el grafo local por defecto NO lo ve: el ensayo pasó entero y producción
  falló en la 0113 con 15 migraciones ya aplicadas. Comparar antes de ensayar:
  `SELECT u.rolname, g.rolname FROM pg_auth_members …` contra producción y
  replicar el grafo exacto en la instancia desechable (hoy: contenedor aparte,
  no la `vt` del stack). El plan que pasó fue `REVOKE vt_app_runtime FROM
  vt_migrator` (superusuario, un acto documentado en el LEDGER) y seguir con
  `migrar.mjs`.

---

## Migraciones retenidas

> Añadido el 13-10-2026 (#327). Antes, que una migración no debía aplicarse
> todavía estaba escrito en un documento, y `migrar.mjs` aplicaba, en orden,
> todo lo que no tuviera recibo. Una condición escrita no es un control.

**Qué es.** Una migración puede estar sellada y en `main` y no deber aplicarse
aún en producción, porque depende de algo que todavía no está desplegado.
`db/migrations/RETENIDAS.txt` es la lista, una línea por migración:

```
<fichero>.sql · <motivo> · <qué la libera>
```

**Qué hace `migrar.mjs`.** En producción (`VT_DESTINO=produccion`) una migración
retenida **no se aplica**: se salta nombrándola con su motivo, y las posteriores
que no están retenidas **sí** se aplican (queda un hueco en la numeración). El
ensayo sin `--aplicar` la lista como «retenida». Al terminar dice «Al día salvo N
retenida(s)», y sale con 0. En cualquier otro destino —una base local, la
puerta— se aplican todas.

Se niega a seguir, sin tocar la base, si el fichero nombra una migración que no
existe (un nombre mal escrito no retendría nada) o una que ya está aplicada en
producción (retenerla no la deshace).

**El ensayo del paso 3, con retenidas.** La copia se trata como producción con
`--como-produccion`; sin eso, por ser una copia, las aplicaría todas y el ensayo
no sería el plan de producción:

```bash
VT_DESTINO=copia:<base> DATABASE_MIGRATION_URL=postgresql://vt_migrator@local.invalid/<base> node scripts/migrar.mjs --como-produccion            # ensayo: lista
VT_DESTINO=copia:<base> DATABASE_MIGRATION_URL=postgresql://vt_migrator@local.invalid/<base> node scripts/migrar.mjs --como-produccion --aplicar
```

**Cómo se libera una.** Retirando su línea de `RETENIDAS.txt`, en el mismo
commit que integra aquello que esperaba. No hay otra forma: ni una opción de
`migrar.mjs`, ni aplicarla a mano por el paso 4.2. **Una retenida no se aplica a
mano.**

**Antes de liberarla, otro ensayo: con la retenida aplicada.** Al liberarse, la
migración se aplica **después** de otras de número mayor que ya están en
producción: fuera del orden en que la puerta construye el esquema. Hay que
comprobar que el resultado es el mismo. Sobre una copia fiel de producción (la
del paso 3, con las posteriores ya aplicadas y la retenida no), se aplica la
retenida —`migrar.mjs --aplicar` sin `--como-produccion`, o con la línea ya
retirada— y se comprueba lo de siempre: que pasa de una vez, los recibos y los
conteos de datos. Si la migración retenida y las que se le adelantaron tocan los
mismos objetos, el orden importa y hay que decidirlo antes, no en producción.

**Hoy (13-10-2026, noche).** Está retenida la
`0094_la_respuesta_se_fecha_al_responder.sql`: está sellada, integrada y ensayada,
y espera la autorización del dueño para aplicarse en producción (D-13.10, L-217).
Sin esa línea, la próxima corrida de `migrar.mjs --aplicar` en producción la
aplicaría sin orden. Se libera retirándola en el commit que asiente la
autorización. Antes lo estuvo la
`0092_la_necesidad_convertida_se_lee_en_su_region.sql`, que esperaba la web de
#329: su línea se retiró en el commit que trae esa web. **Retirar la línea no la
aplica**: en producción la `0092` sigue sin aplicar hasta la próxima migración,
que necesita su orden y, antes, el ensayo del párrafo anterior. La `0093`, que es
posterior y ya está en producción, no depende de ella; las dos dejan el mismo
esquema en cualquier orden (medido en local sobre bases desechables; el ensayo
sobre copia de producción con la `0092` aplicada después de la `0093`, NO
MEDIDO).

**Orden obligado para ESTE despliegue (#329; H1 del CONTRA, 13-10-2026).** No es
el orden de siempre (migraciones → API → web): aquí el API va **antes** que la
migración.

1. **El API de #329**, el que responde `originalText: null` y `fieldOrigins: {}`
   a quien lee una necesidad ajena por región (`bash scripts/desplegar-api.sh`,
   y `pnpm vigilar` hasta que `/health` publique su commit).
2. **La migración `0092`**, con su ensayo sobre copia y su orden.
3. **La web de #329.**

Por qué. La `0092` es la que hace que el listado `GET /needs` le entregue a una
universidad los identificadores de las necesidades convertidas de las empresas
de su región. La ficha `GET /needs/{id}` ya se las abría desde la `0083`, pero
sin listado había que conocer el identificador. **Con la `0092` aplicada y el
API anterior**, el listado entrega los identificadores y la ficha responde el
**texto original** de la empresa: justo lo que el concilio del 13-10-2026 decidió
no compartir (interina, D2). El API nuevo antes que la migración cierra esa
ventana; al revés, queda abierta el tiempo que tarde el despliegue.

La web va al final porque es la que enseña bien lo que la `0092` empieza a
servir: con la `0092` aplicada y la web anterior, el listado de una universidad
pinta las necesidades ajenas sin decir de quién son y con «solo tu organización»
al lado. Por eso el paso 3 sigue al 2 sin esperar.

**Cuidado con la trampa 3 de `CLAUDE.md`: empujar `main` despliega la web sola**
(Vercel), antes que el API y que la migración. Que la web de #329 llegue antes
no abre nada —falla cerrado: sólo trata como propia la necesidad que el API
marca con `ownedByActiveOrganization: true`, y el API de producción ya manda
ese campo desde #327 (leído en `needs.controller.ts`; **no medido contra
producción**)—. Lo que no puede invertirse es el 1 y el 2: **nunca la `0092`
con el API anterior**. Si se empuja `main`, lo siguiente es desplegar el API, y
la migración espera a que `pnpm vigilar` lo acredite.

---

## La 0089 y la 0094 (#343)

> Añadido el 13-10-2026. `0089_la_invitada_lee_el_desafio_y_responde.sql` está en
> `origin/main` con el sello `c5b92465713222b5cf07a949d4f2abec06427f2a` y **no se
> edita**. Lo que su CONTRA encontró después va aquí, o en una migración
> posterior: `0094_la_respuesta_se_fecha_al_responder.sql` (sello
> `ffebe1179e4ae25e49c7168437cdea8620e58a90`).

**Dónde está producción (13-10-2026).** Leído a las 01:10 UTC del 14-10: 80
recibos, el último la 0093, con la 0092 ya aplicada (L-216), y el API en
`c55baafe`. **La 0094 no está aplicada y está retenida** (ver «Migraciones
retenidas»). Antes, por L-213, la 0089 y la 0093 **se
aplicaron** así: respaldo de las 19:50 UTC, ensayo previo sobre una copia con los
propietarios de producción y `--como-produccion`, `migrar.mjs` como
`vt_migrator`, 79 recibos (la 0092 retenida, sin recibo), y el API desplegado
detrás (`f2ecad0`). Se migró con **0 invitaciones**: el relleno de la 0089 no
tuvo nada que atribuir, así que lo del apartado 3 no pudo darse allí.

**Queda por aplicar la 0094**, con la orden del dueño: se retira su línea de
`RETENIDAS.txt`, se ensaya sobre una copia fresca de producción y se corre
`migrar.mjs`. El ensayo que consta más abajo se hizo sobre una copia **anterior a
la 0092**; sobre una que ya la tenga, ver el asiento L-217.

### 1 · La 0094: lo que falta

Es un `CREATE OR REPLACE FUNCTION` del disparador de la respuesta: exige que la
hora de una respuesta sea la de su transacción **también a quien invita** (por
SQL, hasta ella, la organización que invita podía fechar su anotación treinta
días atrás o en el futuro; Q-5 del CONTRA).

- **No lee ni toca filas y no toma bloqueo sobre ninguna tabla.** No tiene el
  riesgo de espera ni de interbloqueo de la 0089, ni condición sobre los datos.
- **Exige que la 0089 vigente esté aplicada**, y lo comprueba: sin ella, o sobre
  una 0089 anterior a la que guarda quién respondió, aborta con su mensaje y no
  deja nada.
- **Su postcondición comprueba que la regla está ESCRITA, y dónde; no que
  actúe.** Lee el texto de la función en el catálogo: que la comparación de la
  hora con `now()` aparece dos veces, que la de responder va antes de la salida
  de la organización que invita, que siguen dentro las reglas de la 0089, y que
  el disparador está encendido y ejecuta esa función. Si algo de eso falta,
  aborta. No ejecuta la regla: que de verdad rechace una hora que no es la de la
  transacción —y que sea la igualdad exacta, no una tolerancia— lo miden las
  suites (`db/tests/m04-la-invitada-lee-y-responde.sql`, INV-21a a INV-21k), que
  corren en la puerta.
- **No abre ninguna ventana con el API.** El API ya escribe
  `responded_at = now()` en la sentencia con que responde —el de #343, por sus
  dos caminos, y el de `main` antes de #343 (`match.service.ts`, leído en el
  primer padre de la mezcla `66ddff12`)—. Medido con las dos suites HTTP de
  matching sobre una base con la 0094: 51 de 51, igual que sin ella. No hay que
  desplegar nada por ella.
- La aplica `migrar.mjs`, sin nada a mano. **El ensayo del paso 3 con la 0094
  consta:** lo corrió el supervisor el 13-10-2026 sobre una copia del respaldo de
  las 22:21 UTC (sha256 `256192e8…`), como `vt_migrator` y con
  `--como-produccion`: «Faltan 1», 80 recibos, el de la 0094 con el sello
  `ffebe117…`, los mismos conteos y la misma huella de `need`, y la función a
  nombre del migrador antes y después. Lo midió el supervisor, no la rama que
  escribió este apartado. En local, sobre una base con las 80 migraciones de
  `origin/main`, da lo mismo: «Faltan 1», la aplica, «Al día».
- Para saber si está aplicada en la base que se mire: el bloque (5) de
  `docs/operaciones/consulta-invitaciones-vivas.sql` («la 0094 ESTÁ aplicada» /
  «NO está aplicada»).

Lo que la 0094 **no** cierra, y su cabecera lo dice: a quien invita la base
sigue sin pedirle el plazo. Por SQL puede anotar «aceptada» una invitación ya
vencida, y con eso la invitada pasa a leer el desafío. Por el API no se alcanza.
Queda declarado, a la espera de la decisión sobre esa ruta (#357).

### 2 · Cómo se revierte la 0094

Revertirla es **volver a crear la función de la 0089 y su comentario**. No toca
filas ni tablas y no pide desplegar nada: el API responde igual con la 0094 y
sin ella. Es un acto de producción: lleva la orden del dueño y su asiento.

**La receta de la cabecera de la 0094 se queda corta.** Dice que basta volver a
crear la función de la 0089. Medido (segundo CONTRA de #343, H-1; reproducido):
con sólo eso la función es la de la 0089, pero su `COMMENT ON FUNCTION` sigue
diciendo «(0089; la regla de la hora para las dos partes, 0094)». Van las dos
sentencias.

1. **El SQL, sacado de la 0089 tal cual:** su `CREATE OR REPLACE FUNCTION` y su
   `COMMENT ON FUNCTION`, 188 líneas.

   ```bash
   sed -n '/^CREATE OR REPLACE FUNCTION collaboration_invitation_la_invitada_solo_responde()/,/^\$\$;/p; /^COMMENT ON FUNCTION collaboration_invitation_la_invitada_solo_responde()/,/;$/p' \
     db/migrations/0089_la_invitada_lee_el_desafio_y_responde.sql > volver-a-la-0089.sql
   wc -l volver-a-la-0089.sql        # 188
   grep -c '^CREATE OR REPLACE FUNCTION\|^COMMENT ON FUNCTION' volver-a-la-0089.sql   # 2
   ```

2. **Lo ejecuta el dueño de la función, `vt_migrator`**, en una sola
   transacción y por el mismo camino que `migrar.mjs`
   (`scripts/psql-como-migrador.mjs`). Primero en la copia del paso 3; después
   en producción:

   ```bash
   VT_DESTINO=copia:<base> node scripts/psql-como-migrador.mjs -v ON_ERROR_STOP=1 --single-transaction -f - < volver-a-la-0089.sql
   VT_DESTINO=produccion   node scripts/psql-como-migrador.mjs -v ON_ERROR_STOP=1 --single-transaction -f - < volver-a-la-0089.sql
   ```

   `CREATE OR REPLACE` conserva el dueño de la función y no toca el disparador,
   que sigue encendido sobre ella.

3. **El recibo.** Tras el paso 2 la base ya no tiene la 0094, pero su recibo
   sigue en `schema_migration`, y `migrar.mjs` seguirá diciendo «Al día». Hay
   que borrarlo, y **en producción el migrador no puede**: allí la tabla es del
   superusuario (ver «Por qué existe» y el paso 4.2). Lo borra el superusuario,
   a mano y en el mismo acto:

   ```bash
   ssh vt-pg 'psql "${DATABASE_URL%/*}/vt" -X -v ON_ERROR_STOP=1' <<'SQL'
   DELETE FROM schema_migration WHERE nombre = '0094_la_respuesta_se_fecha_al_responder.sql';
   SQL
   ```

   **Quién lo anota:** quien ejecuta la vuelta atrás, en el asiento del LEDGER
   del paso 7: quién dio la orden, que se volvió a la función de la 0089, y que
   el recibo lo borró el superusuario. Sin recibo, `migrar.mjs` vuelve a listar
   la 0094 como pendiente («Faltan 1») **y la siguiente corrida con `--aplicar`
   la aplicaría otra vez**. Si la vuelta atrás tiene que durar, la 0094 se
   retiene en `db/migrations/RETENIDAS.txt` (ver «Migraciones retenidas»),
   **después** de borrar el recibo: mientras figure aplicada, `migrar.mjs` se
   niega a seguir con ella retenida.

4. **Se comprueba** con el bloque (5) de la consulta de invitaciones, que debe
   decir **«la 0094 NO está aplicada»**:

   ```bash
   ssh vt-pg 'psql -X "${DATABASE_URL%/*}/vt" -f -' < docs/operaciones/consulta-invitaciones-vivas.sql
   ```

Medido el 13-10-2026 sobre una base desechable con `schema_migration` a nombre
del superusuario, como en producción, y la orden de la copia tal como está
escrita arriba:

- tras el paso 2, el bloque (5) dice «la 0094 NO está aplicada», el comentario
  vuelve a ser el de la 0089, la función sigue siendo del migrador y el
  disparador sigue encendido;
- con el recibo todavía puesto, `migrar.mjs` dice «Al día: no falta ninguna»;
- el migrador no puede borrarlo (`permission denied for table
  schema_migration`); el superusuario sí;
- sin el recibo, `migrar.mjs` dice «Faltan 1», la vuelve a aplicar, y el bloque
  (5) dice otra vez «la 0094 ESTÁ aplicada».

En producción no se ha ejecutado. Mientras esté revertida vuelve Q-5: por SQL,
la organización que invita puede fechar su anotación. Por el API, no.

### 3 · La 0089 sobre una base que todavía no la tiene

Vale para lo que no es la producción de hoy: una restauración de un respaldo
anterior al 13-10-2026, una copia de ensayo, cualquier base con datos que aún
no la tenga. Dos cosas que la migración no dice bien de sí misma.

**a) Antes: la consulta de invitaciones, con tres cosas a cero.**

```bash
ssh vt-pg 'psql -X "${DATABASE_URL%/*}/vt" -f -' < docs/operaciones/consulta-invitaciones-vivas.sql
```

Es de sólo lectura (una transacción `READ ONLY` que termina en `ROLLBACK`). Se
corre el día que se migra, después del respaldo:

| Bloque | Qué cuenta | Si no da cero |
|---|---|---|
| (4e) | invitaciones cruzadas: el desafío de su candidato es de otra organización | la 0089 **aborta** y las nombra |
| (4f), columna `no_se_sabe` | respondidas sin UN evento firmado en la bitácora, a su hora | la 0089 **aborta** y las nombra |
| (4g), sus dos cuentas | respondidas con evento en las **dos** bitácoras a la misma hora; y eventos que servirían a **más de una** invitación | la 0089 **no aborta: atribuye** |

**La cabecera de la 0089 afirma que los casos de (4g) abortan, y no es así.**
Dice, textual:

> «Si no lo hay, hay más de uno o no lleva persona, NO SE SABE quién respondió:
> la migración ABORTA y dice cuáles son.»

Medido el 13-10-2026 sobre el sello `c5b92465` (CONTRA de #343, Q-3; vuelto a
medir ese día), en una base sin la 0089 con nueve invitaciones respondidas
plantadas:

- **Un evento en la bitácora de quien invita y otro en la de la invitada, a la
  misma hora.** La migración mira primero la de quien invita; encuentra uno solo
  y firmado, atribuye `quien_invita` y **no mira la otra**. Son dos eventos para
  una respuesta: no se sabe cuál es el suyo.
- **Dos invitaciones respondidas del mismo candidato, a la misma hora y con la
  misma respuesta, y un solo evento.** La migración va fila por fila: cada una
  encuentra «su» evento y las dos quedan atribuidas al mismo, con la misma
  persona.

En los otros tres casos plantados —sin evento, con dos en la misma bitácora, con
el evento sin persona— sí abortó, nombrándolas, y no dejó nada aplicado. Y las
tres bien formadas quedaron como decía su evento.

**Con una sola fila en (4g) no se migra sin decidir cada una** —de qué lado vino,
qué persona la registró y con qué respaldo—, porque la migración no se va a
detener por ella y lo que deje escrito no se distingue después de un dato bueno.
No se «arregla» editando la 0089, y tampoco borrando el evento que estorba: la
bitácora no se toca.

Por el API no se llega a ninguno de los dos casos: cada respuesta es una
transacción, de un solo lado, con su evento. Hacen falta dos transacciones que
empiecen en el mismo microsegundo, o filas escritas a mano. Producción se migró
con 0 invitaciones (L-213): allí no hubo nada que atribuir. Sobre una base ya
migrada, (4g) sigue sirviendo para mirar hacia atrás: lista lo mismo.

**b) El bloqueo: con poco tráfico, y se reintenta.**

La 0089 toma `ACCESS EXCLUSIVE` sobre cuatro tablas —`collaboration_invitation`,
`match_candidate`, `capability` y `challenge`— con `lock_timeout = '5s'`. Su
propio comentario dice que el comportamiento bajo carga «no se cambió ni se
midió». Medido el 13-10-2026 (CONTRA de #343, Q-2; reproducido ese día sobre
bases desechables sin la 0089):

- **Una transacción ociosa tiene `challenge` ocupada.** La migración aborta a los
  cinco segundos (5,7 s de reloj) con `ERROR: canceling statement due to lock
  timeout`, en el `ALTER TABLE challenge NO FORCE ROW LEVEL SECURITY`, y **no
  deja nada**: ninguna columna, ninguna política, las cuatro tablas con su RLS
  forzada, ningún recibo. Mientras espera ya tiene tomadas las otras tres: lo que
  llegue a ellas se encola detrás, hasta esos cinco segundos.
- **Un interbloqueo con una petición de la aplicación** —una que ya leyó
  `challenge` y dos segundos y medio después va a `collaboration_invitation`—. A
  quien PostgreSQL aborta es a **la petición de la persona** (`ERROR: deadlock
  detected`), y la migración termina (3,6 s de reloj). Esa persona recibe un
  error y tiene que repetir lo que estaba haciendo.

Por eso:

1. **Con poco tráfico**, y mirando antes que no haya transacciones ociosas
   (`pg_stat_activity`, `idle in transaction`). No es una recomendación de
   estilo: el segundo caso le cuesta la petición a una persona.
2. **Ante `lock timeout`, se reintenta.** La 0089 es una sola transacción: el
   aborto la deshace entera y no queda recibo, así que `migrar.mjs` la vuelve a
   listar como pendiente. Se vuelve a correr `migrar.mjs --aplicar`, entero y por
   el mismo camino —no la migración suelta, ni a mano—, después de mirar qué
   tenía la tabla ocupada. Es el único caso en que «si `migrar.mjs` se detiene,
   no se reintenta» (4.1) no aplica, y sólo vale para este error.
3. **El API se despliega acto seguido** (paso 5). Desde que la 0089 está
   aplicada, un API anterior a #343 responde **500** al responder o anotar una
   invitación: no escribe las dos columnas (`responded_side`, `responded_by`) que
   la base exige a toda respuesta. Entre una cosa y otra nadie puede responder
   una invitación.

---

## La 0099 (#358): bloquea también las LECTURAS de desafíos

> Añadido el 14-10-2026, por el CONTRA de #358.
> `0099_el_candidato_cuelga_de_un_desafio_de_su_organizacion.sql` abre una
> ventana sin FORCE (`ALTER TABLE … NO FORCE ROW LEVEL SECURITY`) sobre
> `match_candidate` **y `challenge`**, y eso toma **ACCESS EXCLUSIVE** sobre las
> dos hasta el COMMIT.

- Mientras corre, **ninguna lectura ni escritura de `challenge` ni de
  `match_candidate` avanza**: las de la aplicación esperan detrás de la
  migración. Lo midió el CONTRA en `pg_locks`: un `SELECT count(*) FROM
  challenge` concurrente cayó por su propio `lock_timeout`.
- Su `lock_timeout` (la mitad de `deadlock_timeout`) **sólo protege a la
  migración**: si una de las dos tablas ya está ocupada, aborta entera. No
  protege a la aplicación de esperar detrás de ella.
- Con 0 candidatos en producción (13-10-2026; bloque 4e de
  `consulta-invitaciones-vivas.sql`) dura milisegundos. **Se aplica igual fuera
  de horas de uso.**
- Antes de aplicarla, el bloque 4e («Y CUÁLES son») tiene que salir vacío: con
  un solo candidato cruzado la 0099 **aborta** nombrándolo, y no decide nada.

---

## La 0100 (#353): va con la 0099, y con el API de #353 en la misma ventana

> Añadido el 14-10-2026, por el CONTRA de #353 (H3 y H5).
> `0100_la_empresa_lee_su_matching.sql` le quita a la empresa dueña de un
> desafío la escritura de sus candidatos e invitaciones (decisión del dueño,
> L-214), y le deja leer la lista corta y las invitaciones.

- **Nunca sola: con la 0099 o después.** Sin la clave compuesta de la 0099, un
  operador podía colgar un candidato propio de un desafío AJENO (X-08 del
  CONTRA). La 0100 lo cierra también por su lado —el operador dueño sólo escribe
  sobre un desafío PUBLICADO de su organización—, pero la 0099 es la segunda
  barrera, y la sección 0 de la 0100 **aborta** si falta. `migrar.mjs` las
  aplica en orden; esto importa sólo si alguien piensa en aplicarlas sueltas.
- **Migración y API de #353, en la MISMA ventana, migración primero.** Con la
  base migrada y el API anterior: si una empresa responde la invitación que la
  Secretaría Técnica le envió por su propia capacidad, el API viejo la escribe
  por el camino de la dueña y la base la deja en cero filas (409 «ya no admite
  respuesta»); y un `UPDATE` de gestión hecho a mano contra el API viejo
  (proponer, lista corta, descartar, invitar desde la empresa: la pantalla no
  los ofrece) toca cero filas, el API viejo **apunta el evento en la bitácora y
  confirma antes de fallar** (500): queda un evento de algo que no ocurrió. Por
  eso la ventana entre migrar y desplegar se cierra en el acto (paso 5). Al
  revés —API nuevo sobre la base sin migrar— el guard ya da 403 a la empresa,
  pero la base todavía le deja LEER propuestos y descartados.
- **Bloqueo.** Toma `ACCESS EXCLUSIVE` sobre `match_candidate` y
  `collaboration_invitation` (políticas y disparadores), con `lock_timeout` de
  la mitad de `deadlock_timeout` (entre 100 ms y 1 s): si alguna está ocupada,
  aborta entera, sin recibo, y se reintenta por `migrar.mjs`. Fuera de horas de
  uso, como la 0099.
- **Antes, en la copia** (como superusuario, sólo lectura), lo que la dueña
  deja de leer:

  ```sql
  SELECT o.kind, mc.status, count(*) FROM match_candidate mc
    JOIN organization o ON o.id = mc.organization_id GROUP BY 1, 2;
  SELECT o.kind, count(*) FROM collaboration_invitation ci
    JOIN organization o ON o.id = ci.organization_id GROUP BY 1;
  ```

  Y después, con `SET ROLE vt_app_runtime` y el inquilino de una empresa: cero
  `propuesto` y cero `descartado`. Ninguna fila se borra ni se cambia.

---

## De la 0099 a la 0106: una sola ventana, en orden (#358, #353, #368 y #335)

> Añadido el 15-10-2026, pieza 4 de #335 (acta
> `gobernanza/gates/CONCILIO_2026-10-15_ACTA_335.md`, §2, §4 y §5 OBS-2).
> Las ocho están en `RETENIDAS.txt`. Ninguna se aplica en producción sin la
> orden del dueño.

**Orden.** `0099 → 0100 → 0101 → 0102 → 0103 → 0104 → 0105 → 0106`. `migrar.mjs`
las aplica en ese orden; lo que importa es no liberar unas sin las otras:

- la 0100 va con o después de la 0099, y la 0101 con o después de las dos
  (secciones de arriba);
- **las cinco de #335 (0102 a 0106) se liberan juntas, en el mismo commit que
  retira sus cinco líneas de `RETENIDAS.txt`**: la 0103 («una conversión por
  necesidad», I-23) no está completa sin la 0106, que quita a la aplicación el
  `DELETE` sobre `challenge` (H1: borrar el desafío y crear otro esquivaba el
  índice). Tampoco se deja la 0102 sin la 0104, ni la 0105 sin las anteriores.

**Ventana.** Fuera de horas de uso y sin tráfico, con el despliegue del API en
el acto (paso 5):

| Migración | Toma `ACCESS EXCLUSIVE` sobre | Espera como máximo |
|---|---|---|
| 0099 | `match_candidate`, `challenge` | entre 100 ms y 1 s |
| 0100, 0101 | `match_candidate`, `collaboration_invitation` | entre 100 ms y 1 s |
| 0102 | `need`, `challenge` | 10 s |
| 0103 | `challenge` (índice único) | 10 s |
| 0104 | `need`, `file_asset` | 10 s |
| 0105 | `need`, `audit_event`, `ai_interaction`, `field_origin`, `meeting`, `knowledge_asset` | 10 s |
| 0106 | ninguna fila: sólo `REVOKE`/`GRANT` sobre `need` y `challenge` | 10 s |
| 0107 | `file_asset`, `challenge`, `meeting`, `project`, `agreement`, `funding_application`, `funding_application_item` | 10 s |
| 0108 | `file_asset`, `deliverable`, `funding_application`, `funding_application_item` | 10 s |
| 0109 | `project`, `milestone`, `deliverable`, `project_risk` (construye la única `project_id_org_unica`) | 10 s |
| 0110 | `project`, `funding_application`, `agreement`, `agreement_project` | 10 s |
| 0111 | `internship_opportunity`, `internship_application`, `membership` (`membership` la lee cada petición con sesión: mientras corre, nadie entra) | 10 s |
| 0112 | `need` (crea una política; ninguna fila), la tabla nueva `regional_observation` y `SHARE ROW EXCLUSIVE` sobre `organization` (crea el disparador `organization_tipo_no_cambia_si_observa`; mientras espera, nadie escribe organizaciones) | 10 s |
| 0113 | ninguna fila: `REVOKE`/`GRANT` sobre `organization` y `SHARE ROW EXCLUSIVE` (crea el disparador `organization_la_escribe_su_duena_o_la_plataforma`; no frena lecturas, y mientras espera nadie escribe organizaciones). Medido en un clon: `AccessShareLock` y `ShareRowExclusiveLock`, nada más | 10 s |
| 0116 | ninguna: crea una función (`vt_procesos_que_observa`, #331); no lee ni toca filas ni toma candado sobre tablas | — |
| 0117 | ninguna: crea una función (`vt_indicadores_del_territorio`, #332 pieza C); no lee ni toca filas ni toma candado sobre tablas | 10 s (`lock_timeout`, sólo el catálogo) |

Mientras corren, **nadie lee ni escribe necesidades, desafíos, documentos,
proyectos (con sus hitos, entregables y riesgos), postulaciones ni historia**, y durante la 0111 tampoco **prácticas ni membresías** (nadie entra: cada petición con sesión lee `membership`): las lecturas de la aplicación esperan detrás. Si una tabla está
ocupada, la migración aborta entera, sin recibo, y se reintenta. La duración
con tráfico real es NO MEDIDO.

**El API va en la misma ventana, migraciones primero.** El de #335 traduce
`VT_NEED_ALREADY_CONVERTED` (0103) y `knowledge_asset_procedencia_need_valida`
(0105) a respuestas legibles; con la base migrada y el API anterior, esos dos
rechazos salen sin traducir (lo dicen las piezas 1 y 3; no se volvió a medir
para este runbook). Ninguna ruta del API escribe una columna que la 0106
cierre (`need.service.ts`: alta y guardado; `tools/conciliar-territorio.ts`) ni
borra necesidades o desafíos.

## De la 0118 a la 0127: el canal territorial (#005)

> Añadido el 30-10-2026, tras la auditoría funcional que halló 6 rutas de
> `main` ausentes en producción por el API sin desplegar (#70). Este runbook
> cubría la ventana hasta la 0117; el canal territorial llegó después y su
> paso de aplicación no estaba escrito.

**Qué son.** Las diez del canal territorial de ingesta
(`specs/005-canal-territorial`): el quinto tipo de organización
(0118), las columnas del canal en `need` (0119), el registro por una empresa
O una territorial (0120), el catálogo de los seis sectores (0121), la tabla
del mandato del validador (0122), la idempotencia del alta (0123), el alcance
de validación (0124), la carga por planilla (0125), la resolución única de la
candidata (0126) y la dueña sin `visibility` ni mudanza congelada (0127).

**No migran datos de negocio, y por eso no tienen paso 0 propio.** Ninguna
lee ni reescribe filas existentes: crean catálogos sin RLS (`need_sector`,
`canal_validador`, las del canal), añaden columnas con `DEFAULT` que dejan
las filas viejas como `'plataforma'`, y sustituyen funciones de disparador
con `CREATE OR REPLACE`. No hay violaciones que medir a cero antes: cada una
lleva su postcondición y aborta sola si algo no cuadra. Su comprobación es
el ensayo del paso 3 (con `--como-produccion`, que hoy no salta ninguna:
`RETENIDAS.txt` está vacío desde `2ab50c18`).

**Candados.** La 0119 toma `ACCESS EXCLUSIVE` sobre `need` (columnas nuevas,
`lock_timeout` de segundos) y la 0120 y la 0127 sustituyen la función del
disparador de la tabla más transitada del producto; el resto toca catálogo
o tablas nuevas. Misma regla que la ventana anterior: fuera de horas de uso;
si una tabla está ocupada, abortan enteras sin recibo y se reintenta por
`migrar.mjs` entero.

**API en la misma ventana, migraciones primero — y esta ventana incluye las
rutas que hoy fallan en producción.** Las seis rutas sondeables que `main`
declara y producción no sirve (30-10-2026) son
`/canal-territorial/borradores`, `/canal-territorial/candidatas`,
`/territorio/sectores` (canal, 0118-0127),
`/regional-observation/challenges`, `/regional-observation/indicators`
(0116/0117) y `/network/by-region` (0112/0117). Sin el API nuevo ni se ven
(404 marcado); con el API nuevo y la base vieja, las del canal dan 500 (el
controlador lee `origin`, `sector_code` y `desired_visibility`, que la 0119
crea). El orden del paso 5 no cambia: migraciones, y el API en el acto.

## De la 0128 a la 0136: M07 Oleada B (D13 + B1–B5)

> Añadido el 16-12-2026, con el puente B5 sobre Oleada A. Este runbook cubría
> la ventana hasta la 0127 (canal territorial); la Oleada B de prácticas y el
> predicado de anclaje D13 llegaron después y su paso de aplicación no estaba
> escrito.

**Qué son.** Nueve migraciones de M07 Oleada B y del cierre de lectura D13:

| Migración | Qué hace |
|---|---|
| 0128 | El participante lee el proyecto vía `project_organization` (D13): SELECT RLS de `project`/`project_organization`; no abre escritura |
| 0129 | Carreras: catálogo propio de la universidad (`academic_program`) |
| 0130 | Oferta/cupo de prácticas por carrera y período (`internship_supply`, áreas) |
| 0131 | Estudiante + consentimiento (`student_enrollment`) |
| 0132 | Postulación institucional: la universidad postula por su estudiante (cierra D14 A / I-30) |
| 0133 | Plantillas y rúbricas de informe versionadas |
| 0134 | Informe ligado a la asignación, con nota oficial |
| 0135 | AI-06 habilitado como borrador de informe de práctica (M07 B4); catálogo sigue en 11 |
| 0136 | La universidad invitada puede anclar tesis/memorias al desafío (amplía D13) |

**Candados.** Varias toman `ACCESS EXCLUSIVE` o sustituyen funciones/políticas
sobre tablas de prácticas y de proyecto (`lock_timeout` de segundos). Misma
regla que las ventanas anteriores: fuera de horas de uso; si una tabla está
ocupada, abortan enteras sin recibo y se reintenta por `migrar.mjs` entero.
La 0128 reescribe políticas de `project` y `project_organization`; la 0132
reemplaza el cuerpo del disparador de postulación; la 0135 es un `UPDATE` del
catálogo `ai_agent` (sin candado de fila de negocio).

**API en la misma ventana, migraciones primero.** Sin 0128–0136 aplicadas, el
API nuevo de B5 rompería `/internships`: las rutas B1–B5 y los predicados/RLS
de anclaje D13 asumen columnas y políticas nuevas (carreras, oferta, inscripción,
informe, ancla de tesis) y AI-06 `enabled` en el catálogo. El orden del paso 5
no cambia: migraciones, y el API en el acto.

## De la 0137 a la 0141: M07 orden completo (políticas, marco, canales C/A)

> Añadido el 16-12-2026 tras el plan «M07 orden completo» en producción
> (`76ccbebd`, 128 recibos). Respaldos:
> `vt-prod-antes-de-0137-20261216.dump`,
> `vt-prod-antes-de-0138-20261216.dump`,
> `vt-prod-antes-de-0139-0140-20261216.dump` en
> `~/.vinculaterritorio/respaldos/`.

| Migración | Qué hace |
|---|---|
| 0137 | Políticas M07 (`internship_policy`): flags A/B/C y mercado/marco; escritura `platform_admin` |
| 0138 | Marco univ↔empresa (`internship_framework`) + `framework_id` opcional en oportunidad |
| 0139 | `hours_required` / `duration_weeks` en `internship_opportunity` (empresa) |
| 0140 | Trayectoria en `student_enrollment`: `cohort_year`, `program_year`, `expected_graduation_year` |
| 0141 | Disparador de postulación: inscripción univ sólo si postula universidad; canal C empresa en su opp |

**Candados.** 0137–0140 crean tabla/columnas con RLS FORCE; 0141 sustituye
`vt_internship_application_cada_parte` (mismo patrón que 0132). Fuera de horas
de uso; reintento sólo vía `migrar.mjs` entero.

**API en la misma ventana.** Sin 0137 el apply/listados fallan al leer políticas;
sin 0141 el canal C (empresa registra) y el A con inscripción no cuadran con el
disparador D14. Orden: migraciones → `desplegar-api.sh` → health + humo
(`gobernanza/evidencia/m07-conexion-b/`).

### Paso 0, en sólo lectura y en producción, antes de aplicar

Lo exige el acta (I-25): las cinco abortan y NOMBRAN las filas que violan, y no
corrigen nada. Se mide antes, en producción, con
`docs/operaciones/consulta-335-paso-0.sql` (transacción `READ ONLY` que termina
en `ROLLBACK`; sólo identificadores y recuentos), como superusuario y contra la
base `vt`:

```bash
ssh vt-pg 'psql "${DATABASE_URL%/*}/vt" -X -v ON_ERROR_STOP=1' < docs/operaciones/consulta-335-paso-0.sql
```

| Bloque | Para | Tiene que salir |
|---|---|---|
| D1 | 0102: desafíos colgados de una necesidad de otra organización | 0 |
| D2 | 0103: necesidades con más de un desafío | 0 |
| D3 | 0104: documentos de una necesidad de otra organización | 0 |
| D5 | 0105: historia (cinco tablas) que nombra una necesidad de otra organización | `cruzadas` 0 en las cinco; las huérfanas no abortan (I-20) |
| D6 | 0106: propietario de `need` y `challenge`, columnas de `need`, quién concedió qué | ver abajo |
| D7 | 0107 (#374): documentos cuyo sujeto (desafío, reunión, proyecto, convenio, ítem de postulación) es de otra organización, por tipo; los dos CHECK de `file_asset` (`file_asset_subject_type_check` y `file_asset_un_solo_dueno`); propietario y RLS de las siete tablas que toca (`file_asset`, `challenge`, `meeting`, `project`, `agreement`, `funding_application`, `funding_application_item`) | `cruzados` 0 en todos (los huérfanos no abortan, I-20); `el_medido` true en los dos CHECK; las siete con `habilitada` y `forzada` true. Si alguna no es de `vt_migrator`, la 0107 va a mano como superusuario (§4.2) |
| D8 | 0108 (#375): entregables cuya evidencia y ítems de postulación cuyo documento son de otra organización; las tres claves de partida (`deliverable_evidence_file_id_fkey`, `funding_application_item_file_id_fkey`, `file_asset_pkey`); propietario y RLS de las cuatro tablas que toca (`file_asset`, `deliverable`, `funding_application`, `funding_application_item`); informativos: entregables en un proyecto de otra organización, entregables e ítems que apuntan a un documento de necesidad (#375 OBS-1/OBS-2) y filas y tamaño de `file_asset` (la clave única se construye bajo ACCESS EXCLUSIVE) | `cruzados` 0 en las dos; `el_medido` true en las tres claves; las cuatro con `habilitada` y `forzada` true. Si alguna no es de `vt_migrator`, la 0108 va a mano como superusuario (§4.2). Los informativos no abortan la 0108; con entregables o ítems sobre documentos de necesidad, mover esa necesidad aborta y qué hacer lo decide el dueño |
| D9 | 0109 (#377): hitos, entregables y riesgos de otra organización que su proyecto; las cuatro claves de partida (`milestone_project_id_fkey`, `deliverable_project_id_fkey`, `project_risk_project_id_fkey`, `project_pkey`) y las siete columnas NOT NULL de la clave; propietario y RLS de las cuatro tablas que toca (`project`, `milestone`, `deliverable`, `project_risk`); filas y tamaño de `project` (la clave única se construye bajo ACCESS EXCLUSIVE). Para la 0110 (I-28): convenios y postulaciones que enlazan un proyecto de otra organización, sus tres claves llanas de partida, las cuatro políticas de `agreement_project` (las dos que recrea y las de leer y desvincular, que exige intactas) y propietario y RLS de `project`, `funding_application`, `agreement` y `agreement_project` | `cruzados` 0 en los cinco (los dos de convenios y postulaciones no abortan la 0109, sí la 0110); `el_medido` true en las siete claves, las siete columnas y las cuatro políticas, y `politicas` = 4; las tablas con `habilitada` y `forzada` true. Si alguna no es de `vt_migrator`, la 0109 o la 0110 va a mano como superusuario (§4.2) |
| D10 | 0111 (#314 grupo 2, I-30): postulaciones seleccionadas por una identidad sin membresía en la organización que publica y registradas por una sin membresía en la organización postulante; la política `internship_application_partes` (única), las trece columnas, los dos CHECK (`internship_application_status_check`, `internship_application_seleccion_humana`) y la clave de la oportunidad; disparadores de usuario en `internship_application`; propietario y RLS de `internship_application`, `internship_opportunity` y `membership`; informativos: postulaciones por estado y membresías | `violadoras` 0 en las dos; `el_medido` true en la política, las columnas y las tres restricciones, `politicas` = 1 y `disparadores` 0; las tres con `habilitada` y `forzada` true. Si alguna no es de `vt_migrator`, la 0111 va a mano como superusuario (§4.2). Con violadoras, la 0111 aborta y las nombra: qué hacer lo decide el dueño (I-25) |
| D11 | 0112 (#355, I-29): que `regional_observation` no exista y que nadie lleve ya los nombres que crea (sus dos funciones y la política de `need`); la política `need_tenant_isolation` de la 0003; propietario y RLS de `need`, `organization` y `vt_identity`; informativo: organismos del Estado por región declarada | `existe` false, `ocupados` 0, `el_medido` true; `need` con `habilitada` y `forzada` true y `organization` con las dos false. Si alguna no es de `vt_migrator`, la 0112 va a mano como superusuario (§4.2). Aplicada, nadie lee nada nuevo: la relación nace vacía y marcar un gobierno regional real es del dueño |
| D12 | 0113 (#388): propietario y RLS de `organization`; sus trece columnas; quién tiene qué privilegio sobre ella, de tabla y por columna, y quién lo concedió; sus disparadores de usuario; que nadie lleve ya el nombre que crea; y `vt_app_runtime` y quien actúa como él | `organization` de `vt_migrator`, con `habilitada` y `forzada` false; `n` 13 (`id, legal_name, kind, ecosystem_id, created_at, busqueda, abbreviation, region, email, website, description, updated_at, comuna_cut`); `concedio` el propietario en todas las filas de `vt_app_runtime` (hoy: SELECT, INSERT y UPDATE de tabla) y ninguna de escritura a `PUBLIC` ni directa a `vt_app`; `desconocidos` 0; `ocupados` 0; `puerta_del_propietario` false en todas las filas. Si `organization` no es de `vt_migrator`, la 0113 va a mano como superusuario (§4.2); una concesión hecha por otro rol la revoca antes, a mano, quien la hizo (la postcondición de la 0113 aborta y la nombra). **Excepción al orden migraciones → API: el API de #388 se despliega ANTES de aplicar la 0113** (funciona igual sin ella); con el API anterior, la base migrada da 500 en `PATCH /organizations/mine`, `POST /admin/organizations`, `POST /admin/organizations/import` con `aplicar=1` y `PATCH /admin/organizations/:id` |
| D13 | 0116 (#331, I-10/I-34): que la 0112 esté aplicada y su regla `vt_empresas_que_observa` sea la escrita (md5 del cuerpo); que nadie lleve ya el nombre `vt_procesos_que_observa`; las dos políticas por las que la función cuenta con el inquilino de la empresa dueña (`challenge_tenant_isolation`, `collaboration_invitation_la_lee_su_duena`); propietario y RLS de `challenge`, `match_candidate`, `collaboration_invitation`, `regional_observation` y `organization`; informativos: relaciones vigentes y desafíos publicados o cerrados con invitación | `el_medido` true en la regla y en las dos políticas; `ocupados` 0; las cuatro primeras con `habilitada` y `forzada` true y `organization` con las dos false. Si alguna no es de `vt_migrator`, la 0116 va a mano como superusuario (§4.2). Aplicada, nadie cuenta nada nuevo hasta que haya un gobierno regional marcado (alta del dueño), y entonces sólo recuentos suprimidos |
| D14 | 0115 (#391, I-32): que la función del disparador de `organization` sea exactamente la de la 0113 (md5 del cuerpo) o ya la de la 0115; sus disparadores de usuario; las políticas de `organization_cobertura` (sólo las tres de la 0062, o ya las de la 0115) y quién tiene qué privilegio sobre ella; propietario y RLS de `organization` y `organization_cobertura`; informativos: organizaciones con comuna, filas de cobertura por organización y eventos `OrganizationUpdated` y `OrganizationCoverageSet` por quien no administra la plataforma | `el_medido` true en la función y `desconocidos` 0 en disparadores y en políticas; `organization` con `habilitada` y `forzada` false y `organization_cobertura` con las dos true, las dos de `vt_migrator`; `vt_app_runtime` con SELECT, INSERT y DELETE (concedidos por el propietario) y sin UPDATE ni TRUNCATE sobre la cobertura. Si alguna no es de `vt_migrator`, la 0115 va a mano como superusuario (§4.2). Los informativos no abortan: lo ya escrito por una organización (comuna o cobertura) no lo corrige la 0115; si los eventos sin administración no son 0, la administración revisa esas fichas. **Va con el API de #391 o después:** con el API anterior, `PUT /organizations/mine/cobertura` da 500 sobre la base migrada; el API de #391 funciona igual sin la 0115 |
| D15 | 0117 (#332 pieza C, I-11 y propuesta I-35): que la 0112 esté aplicada y su regla `vt_empresas_que_observa` sea la escrita (md5 del cuerpo); que nadie lleve ya el nombre `vt_indicadores_del_territorio`; las dos políticas por las que la función cuenta con el inquilino de cada empresa (`need_tenant_isolation`, `challenge_tenant_isolation`); `need.commune_cut` (0069) y `vt_alcance_de_plataforma` (0075); propietario y RLS de `need`, `challenge`, `regional_observation`, `organization`, `comuna` y `region`; informativos: relaciones vigentes con su región resuelta en el catálogo, y necesidades de empresas de los últimos 12 meses con y sin comuna | `el_medido` true en la regla y en las dos políticas; `ocupados` 0; `commune_cut` y `alcance_de_plataforma` true; las tres primeras con `habilitada` y `forzada` true y las otras tres con las dos false. Si alguna no es de `vt_migrator`, la 0117 va a mano como superusuario (§4.2). Una relación vigente con `region_codigo` vacío sólo verá «sin ubicar»: se corrige la región de la relación (revocar y otorgar) antes de abrir la pantalla. Aplicada, nadie ve nada nuevo hasta que haya un gobierno regional marcado, y entonces sólo celdas suprimidas. **Va con o antes que el API de #332 pieza C:** con el API y sin la 0117, `GET /regional-observation/indicators` da 500 |
| D16 | 0114 (#314 g4c, I-31): propietario de `indicator_definition` y `auth_event`; RLS de `indicator_definition` y su política de lectura de la 0079; sus diecisiete columnas; su único disparador de usuario y el cuerpo de la 0032 (md5); el CHECK de tipos de `auth_event` de la 0076; informativos: firmadas a las que les falta alguna de las cuatro piezas (con sus códigos), definiciones por estado con y sin firma, y filas de `auth_event` | Las dos de `vt_migrator`; `indicator_definition` con `habilitada` y `forzada` true; `el_medido` true en la política, las columnas, el disparador y el CHECK (o `ya_0114` true si ya se aplicó); `de_usuario` 1. Los informativos no abortan: la 0114 no corrige ninguna fila. **La 0114 va ANTES que el API de #314 g4c**: ese API escribe `IndicatorDefinitionSigned` en `auth_event`, y sin la 0114 firmar da 500 (la firma se deshace con el evento). Toma ACCESS EXCLUSIVE sobre `auth_event` (frena ingresos y cambios de contexto mientras recorre la tabla): con muchas filas, ventana sin tráfico |

**Orden de la 0112 y la 0116 (#331, O-4 y O-5 del CONTRA).** Van en este orden, 0112 → 0116, y las dos **antes** de que la administración marque a ningún gobierno regional: con la 0112 sin la 0116, `GET /regional-observation/challenges` de un gobierno regional ya marcado responde 500 (falta la función). Sin la 0112, el API trata la tabla ausente como «sin relación» (comprueba `to_regclass` antes de leerla) y no da 500. En las bases ya migradas la 0116 queda **antes** que la 0114 y la 0115 (número mayor, aplicada primero): si una de las dos cambia lo que su cable trampa comprueba —propietarios, RLS de `organization` o de las tablas del proceso, la regla de la 0112, `challenge_tenant_isolation` o `collaboration_invitation_la_lee_su_duena`—, una nueva aplicación de la 0116 aborta, que es lo que se quiere: se mide otra vez antes de volver a aplicarla.

D6 decide **cómo** se aplica la 0106. Si `need` o `challenge` no son de
`vt_migrator`, las cinco abortan por su cable trampa y van **a mano como
superusuario, con su recibo** (§4.2). Las columnas de `need` tienen que ser
exactamente las catorce que la 0106 clasifica; una de más o de menos la hace
abortar. Y una concesión hecha por un rol que no es el propietario (columna
`concedio`), una de escritura a `PUBLIC`, o una directa a `vt_app` o a otro
miembro de `vt_app_runtime`, también: el propietario no revoca lo que concedió
otro, ni con aviso (N-2). Esa concesión la revoca antes, a mano, quien la hizo.
Y la última consulta de D6 lista `vt_app_runtime` y todo rol que actúa como él
(el de login del API, `vt_app`: si su `SET ROLE` falla, `apps/api/src/db/pool.ts`
sigue con la conexión como ese rol). `puerta_del_propietario` tiene que salir
`false` en todas las filas: uno que sea superusuario, tenga BYPASSRLS o sea
miembro del propietario de `need` o `challenge` borra y reescribe por esa puerta
(A8 del CONTRA de la pieza 4), y la postcondición de la 0106 aborta
nombrándolo. Se corrige antes de la ventana (`REVOKE` de la membresía o
`ALTER ROLE … NOBYPASSRLS`), nunca relajando la regla.

Lo que no sale en 0 no se arregla en la ventana: es del dueño (I-25), y la
ventana se aplaza.

### Después de la 0102 y la 0104: mover una necesidad de organización

> OBS-2 del CONTRA de la pieza 2, corregido por el CONTRA de la pieza 4.
> Medido el 15-10 sobre clones con las 92.

`challenge (need_id, organization_id)` y `file_asset (need_id, organization_id)`
apuntan a `need (id, organization_id)` con claves compuestas, sin acción. Desde
entonces:

- `UPDATE need SET organization_id = …` **suelto** falla con 23503 si la
  necesidad tiene un desafío o un documento, también como superusuario.
- **Se hace SÓLO como superusuario (o un rol con BYPASSRLS)**, con
  `docs/operaciones/mover-necesidad-de-organizacion.sql`. Como propietario no
  sirve, por el `FORCE` (CONTRA de la pieza 4, medido sobre un clon): como
  `vt_migrator` sin inquilino, `UPDATE 0` y luego `COMMIT` sin mover nada (un
  verde falso); con el inquilino de origen, lo rechaza el `WITH CHECK`.

  ```bash
  ssh vt-pg 'psql "${DATABASE_URL%/*}/vt" -X -v necesidad=<uuid> -v nueva=<uuid>' \
    < docs/operaciones/mover-necesidad-de-organizacion.sql
  ```

  En una transacción: apaga `challenge_quien_revisa_solo_decide` («Un desafío
  no cambia de organización»), mueve la necesidad, sus desafíos y sus
  documentos en UNA sentencia (las claves compuestas se comprueban al final de
  ella) y vuelve a encender el disparador. Un `DO` **aborta** si quien lo corre
  no es superusuario ni tiene BYPASSRLS, si la necesidad no existe, si un ítem
  de postulación apunta a un documento de esa necesidad (#375 OBS-2: los nombra
  por id), si un entregable tiene por evidencia un documento de esa necesidad
  (desde la 0108, #375 OBS-1: el `UPDATE` de `file_asset` choca con
  `deliverable_evidencia_misma_organizacion`, 23503; `entregarEntregable`
  admite como evidencia un documento de necesidad), o si alguno de los tres
  `UPDATE` no tocó exactamente lo esperado (1 necesidad, y todos los desafíos y
  documentos contados antes). Qué se hace con esos ítems y esas evidencias lo
  decide el dueño; el guion no los toca. D8 del paso 0 los cuenta. Medido el 15-10 sobre un clon:

  | Quién | Resultado |
  |---|---|
  | superusuario | mueve necesidad, desafío y documento; disparador encendido |
  | `vt_migrator` sin inquilino | aborta («no es superusuario ni tiene BYPASSRLS»); nada se mueve, sin `COMMIT` |
  | `vt_migrator` con el inquilino de origen | aborta igual; sin la comprobación del rol, lo rechaza el `WITH CHECK` |
  | mutación: un `UPDATE` que no toca los documentos | aborta («0 de 1 documento(s)») |

- La otra vía es retirar las dos claves a mano y volver a crearlas, que es una
  migración, no una corrección.
- **La historia no se mueve sola.** Las filas de `audit_event`,
  `ai_interaction`, `field_origin`, `meeting` y `knowledge_asset` que nombran
  la necesidad se quedan con la organización vieja. Moverlas o no es una
  decisión (I-20, I-25), no un paso de este procedimiento.
- La aplicación no puede hacer nada de esto: desde la 0106 no tiene `UPDATE`
  sobre `need.organization_id`.

### Después de la 0109: mover un proyecto de organización

> #377. Medido el 15-10 sobre un clon con las 95 (suite
> `db/tests/m05-el-hijo-es-de-su-proyecto.sql`, casos `377-P.super-*`).

`milestone`, `deliverable` y `project_risk` apuntan a `project (id,
organization_id)` con claves compuestas, sin acción. Desde entonces:

- `UPDATE project SET organization_id = …` **suelto** falla con 23503 si el
  proyecto tiene un hito, un entregable o un riesgo, también como
  superusuario. La aplicación no puede hacerlo en ningún caso: lo rechaza el
  `WITH CHECK` de `project_tenant_isolation`.
- No hay guion: ninguna operación de este runbook mueve proyectos. Si el dueño
  lo ordena, se hace como superusuario en UNA sentencia (CTE) que mueva el
  proyecto y sus tres tipos de hijo, contando antes y abortando si algún
  `UPDATE` no toca exactamente lo contado (el patrón de
  `mover-necesidad-de-organizacion.sql`). Un entregable con evidencia choca
  además con la 0108: la evidencia es de la organización vieja. Desde la 0110
  (I-28), una postulación con ese proyecto también choca
  (`funding_application_proyecto_misma_organizacion`), y un convenio que lo
  ampara no choca pero queda cruzado (el disparador sólo mira al escribir el
  vínculo, I-20): las dos cosas van en la misma sentencia o las decide el
  dueño.
- Mover una NECESIDAD (`mover-necesidad-de-organizacion.sql`) no toca
  proyectos y no choca con la 0109: el proyecto que nació de su desafío se
  queda en su organización (es lo que ya pasaba).
- Borrar un proyecto (sólo propietario o superusuario; la aplicación no tiene
  `DELETE`) sigue borrando sus hijos: la cascada es de la clave llana, que se
  conserva.
- **Revertir o volver a aplicar la 0109 con la 0110 aplicada falla**: la
  clave `funding_application_proyecto_misma_organizacion` de la 0110 depende
  de `project_id_org_unica`. Se revierte antes la 0110 (su «CÓMO SE
  REVIERTE») y después la 0109; para reaplicar, las dos en orden (CONTRA de la
  0110, O-2).

### Después de la 0111: escribir una postulación a mano

> #314 grupo 2, interina I-30. Suite `db/tests/m07-cada-parte-su-transicion.sql`.

El disparador `internship_application_cada_parte_su_transicion` vale también
para `vt_migrator` y para el superusuario:

- **La identidad y el contenido no se cambian** (`id`, `opportunity_id`,
  `applicant_person_id`, `applicant_organization_id`, `registered_by`,
  `motivation`, `created_at`; 23514, `internship_application_inmutable`). Si
  el dueño ordena corregir una (o anonimizar al retirarse, Ley 21.719, cuando
  se abra la postulación), se hace como superusuario en una transacción que
  apaga el disparador (`ALTER TABLE internship_application DISABLE TRIGGER
  internship_application_cada_parte_su_transicion`), corrige contando antes y
  abortando si no toca exactamente lo contado, lo vuelve a encender y deja
  constancia en el LEDGER.
- **Sin inquilino nadie es parte**: un guion que cambie el estado o dé de alta
  fija `vt.organization_id` de la parte que hace el acto (la que publica
  selecciona o descarta; la postulante da de alta y se retira).
- **Sin identidad nadie firma**: dar de alta exige `registered_by =
  vt_current_identity()` y seleccionar `selected_by = vt_current_identity()`
  (y `selected_at`, `created_at` = `now()`): el guion fija además
  `vt.identity_id` de la persona que firma el acto.
- **Por qué `membership` va con ACCESS EXCLUSIVE y no con SHARE**: el
  recuento la lee como propietario, y eso exige quitarle el forzado (`NO
  FORCE`), que toma ACCESS EXCLUSIVE igual. Bajarlo a SHARE sólo valdría
  aplicándola como superusuario, con otra rama y otra postcondición; no se
  hizo (CONTRA de la 0111, mejora opcional). La ventana es la del cuadro de
  arriba.
- Borrar una oportunidad (sólo el propietario) sigue borrando sus
  postulaciones en cascada: `DELETE` no dispara.
- **Revertir**: su «CÓMO SE REVIERTE» (dos `DROP`), sin pérdida de datos. El
  API de #314 g2 no depende de la 0111 para funcionar: la ruta de postular
  está cerrada y seleccionar o descartar ya comprueban la parte.

### Después de la 0105: los guiones sin inquilino

Todo guion que escriba historia de una necesidad (`audit_event`,
`ai_interaction`, `field_origin`, `meeting` o `knowledge_asset` con tipo
`need`) **sin inquilino** se rechaza: el disparador lee `need` con la RLS de
quien escribe, y sin inquilino no ve ninguna necesidad (23503,
`<tabla>_sujeto_need_valido`). Incluye a `vt_migrator`. Un guion de
`scripts/datos/*` que lo necesite fija `vt.organization_id` organización a
organización, como la 0082. Hoy ninguno lo hace: los dos de `scripts/datos/`
(#359) escriben `audit_event` de tipo `membership` y `organization`, no `need`.
El que se escriba después se ensaya antes sobre la copia.

### Después de la 0106: borrar una necesidad o un desafío

La aplicación ya no borra ninguno de los dos (I-21). Si alguna vez hay que
borrar, lo hace el propietario, a mano, con el inquilino de la organización
(por el `FORCE`, sin él no ve ninguna fila) y con su constancia en el LEDGER.
La historia que la nombraba se queda (I-20).

---

### Después de la 0113: corregir una organización a mano

> Añadido el 15-10-2026 (#388, O-1 del CONTRA de #355).

Desde la 0113, `vt_app_runtime` (y `vt_app`) sólo escribe `organization` así:
con el alcance de plataforma verificado (`vt_alcance_de_plataforma()`), el alta
y cualquier columna de la ficha; con el inquilino de la PROPIA organización,
sigla, correo, web, descripción, comuna y `updated_at`. Nombre legal, tipo y
región, sólo la plataforma; `id`, `ecosystem_id` y `created_at`, nadie desde la
aplicación; `DELETE`, nadie.

- **EXCEPCIÓN al orden general (migraciones → API): primero el API, después
  la 0113.** El API de #388 escribe la ficha propia con el inquilino y el
  alta, la importación y la edición de `/admin/organizations` con el alcance
  de plataforma, y funciona igual sobre la base sin la 0113 (medido en el
  CONTRA). Al revés no: con la base migrada y el API anterior dan 500
  `PATCH /organizations/mine`, `POST /admin/organizations`,
  `POST /admin/organizations/import` con `aplicar=1` y
  `PATCH /admin/organizations/:id`. Orden: `bash scripts/desplegar-api.sh`,
  `pnpm vigilar` (el API anuncia el commit de #388) y sólo entonces la 0113.
- **Rechazos traducidos.** Si una escritura llegara a la base sin el inquilino
  o el alcance que corresponde, el API responde 403 con una frase
  (`conLaReglaDeLaBase`), no 500.
- **Corregir a mano** el tipo, la región o el nombre de una organización
  (`scripts/datos/359-*`, una corrección del dueño): como propietario o como
  superusuario, con su recibo. El disparador exime a esos dos; los de la 0085 y
  la 0112 (tipo con historia, tipo de quien observa) siguen mandando.
- **Revertir** (como propietario; no se pierde ningún dato): las líneas de
  «CÓMO SE REVIERTE» de la cabecera de la 0113. El `GRANT` de tabla deja en
  `attacl` las concesiones por columna (redundantes); para dejar el catálogo
  como antes, un `REVOKE INSERT, UPDATE` antes del `GRANT`.

## `vt_schema_migration`: qué es y qué se hace con ella

Producción tiene una tabla `vt_schema_migration(name, sha256, applied_at)` que
**ninguna migración crea**: se hizo a mano en la reconciliación de L-112/L-113,
antes de que existiera `schema_migration` (0054). Por eso no aparece en una base
levantada desde `db/migrations`, y por eso L-171 la anota como «no está en el
repositorio».

Sí está decidida, desde el 16-09-2026 (#117, B-03,
`db/migrations/0056_registro_adhoc_obsoleto.sql`):

- **Se conserva.** Es el único rastro de **cuándo** se aplicó en producción cada
  migración anterior a la 0054; borrarla pierde esa datación y conservarla no
  cuesta nada.
- **No se lee ni se escribe.** El registro vivo es `schema_migration`. La 0056 le
  pone un `COMMENT ON TABLE` que lo dice (`\dt+ vt_schema_migration`).
- **No se compara** su `sha256` con el `sello` de `schema_migration`: uno es del
  contenido del fichero y el otro del blob de git, y difieren para la misma
  migración.

Consecuencias para quien migra: `migrar.mjs` no la mira; un conteo de tablas de
producción da una más que el de una base desde cero; y el respaldo la incluye.
**Borrarla sería una decisión nueva del dueño**, con una migración sellada que
lo haga; hoy no hay ninguna pedida.

## Lo que este runbook no resuelve

- **La causa sigue ahí.** `schema_migration` sigue siendo del superusuario en
  producción. Cualquier migración futura que borre o corrija recibos volverá a
  necesitar el paso 4.2. Dar esa tabla a `vt_migrator`, o concederle `DELETE`, es
  un cambio en producción que decide el dueño; no está hecho ni pedido.
- **NO MEDIDO hoy (02-10-2026):** el estado actual de dueños, permisos y recibos
  de producción. Este runbook se escribió sin credenciales de producción, desde
  L-171, L-174 y el código. La migración `0076` estaba pendiente de aplicar en
  producción según L-174; no hay asiento posterior que diga que se aplicó.
- **El ensayo del paso 3 no está automatizado.** No hay guion que restaure la
  copia y compare dueños; son los pasos de arriba, a mano.

Lección asociada: `docs/agent-memory/lessons/LEARN-053.md`.
