# Los cuatro PR abiertos de `main`, mirados desde esta rama

**08-09-2026.** `origin/main` tiene cuatro PR abiertos. Esta rama
(`integracion/main-a-la-raiz`) ya trae `origin/main` entero, así que la pregunta
útil no es «¿qué hacen?» sino **«¿qué de esto ya está aquí, y qué chocaría?»**.

Escrito para que quien mantiene esos PR no rehaga trabajo hecho, y para que el
próximo merge no vuelva a pelear las mismas líneas.

---

## PR #30 — «C-03: activación de contexto, bifurcación de rowCount vs rows»

**Ya está aquí, y con algo más.** Su arreglo es exactamente el que esta rama
tiene en `packages/auth/src/session.service.ts`: cuando llega un `tx`, el objeto
devuelve el **array de filas** y no un `Result` de `pg`, así que contarlas es la
única forma de saber si el UPDATE tocó algo; sin `tx`, `rowCount === 1`.

Lo que esta rama añade y el PR no tiene: **el sid se guarda hasheado**
(`hashSid`), no en crudo. Tomar el PR tal cual devolvería el almacén de sesiones
a texto plano.

El PR toca `vinculaterritorio-repo/packages/auth/…`, ruta que **ya no existe**
tras la reestructuración de la Fase 2 (PR #32, mezclado el 08-09). Va a
conflictuar con `main` por sí solo, sin necesidad de esta rama.

**Su otra mitad sí era nueva y se ha implementado**: la escritura de B-04
(`last_organization_id`). Pero **no donde el PR la pone**. El PR la mete en
`SessionService.setContext`, y en esta rama ese método lleva escrito «HOY NO LO
LLAMA NADIE» — el controlador usa `rotarYFijar`, porque un UPDATE en sitio no
reemite cookie y deja abierta la fijación de sesión. Aquí vive en
`PostgresSessionStore.fijarContexto`, que es donde ese camino termina, con
prueba propia (4/4; saboteada, 3 de 4 en rojo).

**Recomendación:** cerrar el PR y quedarse con lo de esta rama.

---

## PR #31 — «C-02: retirar la autoridad de tenant en runtime del cliente»

**El arreglo de seguridad ya está aquí, y más a fondo.** El propio cuerpo del PR
dice que la única violación de ADR-026 es que `request-context.middleware.ts`
acepta `x-vt-test-organization` del cliente. En esta rama **ese bloque entero se
retiró**, con el motivo escrito por duplicado: estaba muerto —su propia guarda
exigía un sid bien formado y tres líneas después preguntaba si empezaba por
`mock-test-`, dos cosas que ningún valor cumple— y arreglado habría sido peor,
porque aceptar `x-vt-test-identity` y `-role` deja que cualquiera que alcance el
proceso se declare quien quiera, con sólo `NODE_ENV` como puerta.

Lo único que queda con ese prefijo es `x-vt-test-secret`, que es otra cosa: el
secreto compartido que cierra el controlador de acuñación de sesiones.

**Dos problemas del PR, independientes de esta rama:**

1. Está construido sobre `vinculaterritorio-repo/…`, el árbol **anterior** a la
   Fase 2. Choca con `main` por sí solo.
2. Añade `db/migrations/0011_organization_r3.sql` — **un tercer archivo numerado
   0011**. Ya existían `0011_membresia_de_su_organizacion.sql` (esta rama) y
   `0011_context_table.sql` (main, rechazada aquí). Tres migraciones distintas
   con el mismo número.

**Aparte, su auditoría acierta en algo que esta rama ya resolvió:** describe como
«drift físico» que la base viva tenga `vt_session`, `role_grant` y compañía sin
estar en las migraciones. Aquí no hay tal drift: esas tablas vienen de
`0004_bff_session_google.sql` y `0005_role_grant_ambitos.sql`, que en esta rama
están **activadas** en `db/migrations/`, no aparcadas en `_no_aplicadas/`.

---

## PR #29 — «Nomenclatura de hallazgos de auditoría»

**Se puede traer tal cual.** Añade un solo archivo nuevo, 415 líneas, en
`gobernanza/NOMENCLATURA_HALLAZGOS_AUDITORIA.md`. No toca nada existente.

Y una casualidad afortunada: lo pone en `gobernanza/` **en la raíz**, que es
donde esta rama lo devolvió tras el merge. Contra `main` —que dejó la gobernanza
en `docs/gobernanza/gobernanza/`— caería en otro sitio.

---

## PR #56 — «Crear .env en CI para backend tests»

**No revisado a fondo, y lo digo en vez de fingir que sí.** Son +3385/−326 sobre
más de treinta archivos, entre ellos los siete workflows, `ESTADO.md`, `MAPA.md`
y `README.md`. Revisarlo con seriedad es una sesión propia.

Lo que sí se sabe: su diagnóstico es correcto —los tests del backend fallaban en
CI por falta de entorno— pero **en esta rama el CI se arregló por otro camino**,
y con cosas que ese PR no contempla:

- `vercel/action@v6` **no existe**, y mata el trabajo entero en la fase de
  preparación. Es la causa medida de que el workflow «CI» de `main` esté rojo.
  Aquí se sustituyó por la CLI oficial.
- Se retiró `continue-on-error: true` de los cuatro pasos que lo llevaban. Un
  paso que no puede fallar informa en verde mientras el defecto pasa.
- `AUTH_DEV_LOGIN` bajó a `"false"`. En `main` es inofensivo por accidente
  —ningún código suyo lee la variable—; aquí sí la lee `auth/dev-login.ts`, y lo
  que enciende es activar contexto **sin autenticarse**.
- `security-tests.yml` juzgaba `cross-tenant.sql` por el código de salida de
  `psql`, que es 0 pase lo que pase: el paso salía verde aunque fallaran todas
  las comprobaciones de aislamiento. Ahora lo juzga `juzgar-suite-sql.mjs`.

**Recomendación:** antes de mezclar #56, contrastarlo contra los workflows de
esta rama. Varias de sus intenciones ya están, y al menos una de las suyas
—dejar `AUTH_DEV_LOGIN` en `true`— sería un retroceso aquí.

---

## Lo que esta rama arregla y `main` todavía no

Por si sale antes por otra vía:

- `app/page.tsx` y `app/(protected)/page.tsx` **coexisten en `main`** y las dos
  resuelven a `/`. En el App Router eso no es una preferencia: es error de
  compilación.
- `openapi-contract-smoke.test.ts` sigue con `../../../../specs/`, que tras subir
  `apps/` a la raíz apunta **fuera del repositorio**.
- La migración de bloqueo optimista (su `0012`) **no aplica** sobre un esquema
  con columnas generadas: `BEFORE trigger's WHEN condition cannot reference NEW
  generated columns`. En `main` funciona porque tiene doce migraciones y ninguna
  de ellas añade columnas generadas a `need` ni a `challenge`.
