# Runbook · Desplegar a producción lo integrado el 28 y 29-09-2026

> Escrito el 29-09-2026 (#257, #258, #244/#245), con `main` en las migraciones 0065–0073.

> **Corrección del 02-10-2026 (#302).** Este runbook se ejecutó el 01-10 (L-171) y
> tres cosas no salieron como aquí se escribe:
>
> 1. **El paso 3 no dice que `vt_migrator` no puede borrar recibos.** En producción
>    `schema_migration` es del superusuario; la 0072 borra dos recibos y, aplicada
>    por `migrar.mjs` como migrador, detiene la corrida a mitad. La 0072 se aplicó
>    a mano como superusuario **con su recibo**, y el resto con `migrar.mjs`.
> 2. **Falta el ensayo sobre una copia del respaldo con los propietarios de
>    producción**, que es lo que atrapó el fallo. El `--no-owner` del paso 1 lo
>    impide.
> 3. **«El agente no toca producción»** fue cierto hasta el 01-10, cuando se hizo
>    por orden expresa del dueño.
>
> Para migrar producción se sigue **`RUNBOOK_MIGRACIONES_PRODUCCION.md`**. Este
> fichero queda como registro de lo que se planeó el 29-09.

**Quién lo ejecuta:** el dueño. El agente no toca producción.
**Qué despliega:** el API de `main`. La web ya sale sola con cada mezcla (Vercel).
**Por qué hace falta:** según L-155, producción corre `e243c6e`. Hasta desplegar sigue sirviendo:

- el controlador de cifras inventadas (`/metrics`, #257);
- el alta duplicada de organizaciones y `dev-login` (#257);
- el 500 al revocar o reactivar membresías (#252);
- `membership` sin RLS de escritura (#254, 0073).

Con el despliegue llega también `/health` con el commit del API (#237).

Las tres trampas de producción de `CLAUDE.md` valen aquí:
- la base es **`vt`**, no `railway`;
- `railway logs` necesita `--service vinculaterritorio-api`;
- mezclar a `main` **no** despliega el API.

---

## 0 · Antes de nada: revocar la clave de Gemini (E-3)

La clave expuesta el 23-09 sigue en el historial de git (`83bdcce`). Quitarla del árbol no la anula. Se revoca en la consola de Google Cloud, se genera otra y se carga como variable del servicio en Railway. Nunca en un archivo del repositorio.

## 1 · Respaldo: el punto de retorno

```bash
ssh vt-pg 'pg_dump --format=custom --no-owner "${DATABASE_URL%/*}/vt"' > vt-antes-de-0065-0072.dump
ls -lh vt-antes-de-0065-0072.dump      # que no pese 0 bytes
```

Si el respaldo falla, **no se sigue**.

## 2 · Mirar sin tocar qué tiene producción

Todo es de sólo lectura.

```bash
ssh vt-pg 'psql "${DATABASE_URL%/*}/vt" -X -v ON_ERROR_STOP=1' <<'SQL'
BEGIN READ ONLY;
SELECT current_database();                                          -- debe decir vt
SELECT nombre, left(sello, 12) FROM schema_migration
 WHERE nombre >= '0060' ORDER BY nombre;                            -- recibos
SELECT to_regclass('public.metrics_fact')      AS metrics_fact,
       to_regclass('public.metric_aggregates') AS metric_aggregates;   -- M10 falso
SELECT count(*) AS unicidad_0065 FROM pg_constraint
 WHERE conname = 'vt_session_identity_context_unique';
SELECT count(*) AS triggers_0064 FROM pg_trigger
 WHERE tgname IN ('audit_membership_status_changed', 'audit_membership_revoked');
SELECT count(*) AS columna_0069 FROM information_schema.columns
 WHERE table_name = 'need' AND column_name = 'commune_cut';
SELECT relrowsecurity AS rls_0073, relforcerowsecurity AS force_0073
  FROM pg_class WHERE oid = 'public.membership'::regclass;
ROLLBACK;
SQL
```

Qué se espera, según lo medido el 28-09 (cabeceras de 0070 y L-154):

| Comprobación | Esperado | Si sale otra cosa |
|---|---|---|
| `unicidad_0065` | 0 | Nada: 0065 y 0070 la quitan |
| `triggers_0064` | 2 (0064 aplicada) | 0071 los retira |
| `metrics_fact` / `metric_aggregates` | `NULL` | Si existen, 0072 las borra |
| Recibos `0066`/`0067` con sello `0` | ninguno | Ver el paso 3 |
| `rls_0073` / `force_0073` | `f` / `f` | 0073 los pone en `t` |

## 3 · Aplicar las migraciones que falten

Primero, en ensayo: dice qué haría y no escribe.

```bash
DATABASE_MIGRATION_URL=<url de vt_migrator hacia la base vt> node scripts/migrar.mjs
```

Debe listar, en este orden, las que falten de: 0065 (ya no hace nada), 0069, 0070, 0071, 0072 y 0073. Si además hay otras anteriores pendientes, van por delante, en orden de nombre.

**Si `migrar.mjs` se niega** con «la base dice que se aplicó y el repositorio ya no la tiene» por `0066_metrics_fact.sql` o `0067_metric_aggregates.sql`, esos ficheros escribían su propio recibo con sello `'0'`. En ese caso se aplica **sólo** la 0072 a mano, que borra las tablas y esos dos recibos, y se vuelve al ensayo:

```bash
ssh vt-pg 'psql "${DATABASE_URL%/*}/vt" -X -v ON_ERROR_STOP=1' < db/migrations/0072_retira_m10_falso.sql
```

Con el ensayo limpio, se aplica de verdad:

```bash
DATABASE_MIGRATION_URL=<…> node scripts/migrar.mjs --aplicar
```

## 4 · Desplegar el API

```bash
git switch main && git pull --ff-only
bash scripts/desplegar-api.sh          # se niega con el árbol sucio o fuera de main
```

Apunta el punto de retorno que imprime.

## 5 · Comprobar que llegó

```bash
pnpm vigilar
```

Desde #237 el vigía lee el commit del API en `/health` (campo `commit`) y usa los logs de Railway sólo de respaldo. Debe decir `api=<sha>  main=<sha>` con los dos iguales, y `✓ el API corre el HEAD de main`.

Es el **primer despliegue con el commit horneado en la imagen** (`apps/api/.vt-commit`). Si `/health` dice `desconocido`, Railway no pasó `VT_COMMIT` como argumento de construcción. Eso está NO MEDIDO en `CLAUDE.md` y hay que anotarlo.

## 6 · Si algo sale mal

- **Falla una migración:** `migrar.mjs` aplica primero y apunta después, así que la que falló no queda registrada. Se restaura el respaldo del paso 1 y se abre una issue con el error. Nada de reintentar a mano.
- **El API arranca mal:** se vuelve al commit anterior con `desplegar-api.sh` desde ese commit. Desde el panel de Railway valen las reglas de `CLAUDE.md` («Limitación escrita, reducida (#237)»):
  - Un rollback que **reutiliza** una imagen construida después de #237 dice su commit de verdad.
  - Un «Redeploy» que **reconstruye** código viejo hornea la `VT_COMMIT` que tenga el servicio en ese momento. Hay que fijarla al commit correcto **antes** de reconstruir; fijarla después no lo corrige.

## Antes de firmar M-05 en el producto (P-03)

El seed de indicadores es `ON CONFLICT DO NOTHING`. En una base ya sembrada, como producción, la definición de M-05 conserva el texto viejo, que es un cociente de periodo. Antes de firmarla hay que dejarla como cohorte (decisión del 28-09, #244), mientras siga en estado `propuesta`:

```sql
UPDATE indicator_definition
   SET formula_numerator   = 'need creadas en la ventana que tienen un challenge (need_id) creado en la misma ventana',
       formula_denominator = 'need creadas en la ventana'
 WHERE code = 'M-05' AND status = 'propuesta';
```
