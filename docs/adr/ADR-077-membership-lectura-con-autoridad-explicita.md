# ADR-077 · `membership`: la lectura también necesita una autoridad explícita

- **Fecha:** 2026-09-29
- **Estado:** aceptada
- **Origen:** issue #263 (P1), derivada de #254. Migración
  `0075_membership_lectura_con_autoridad_explicita.sql`.
- **Requisitos:** VT-SEC-TEN-001 · VT-SEC-TEN-004 · VT-IAM-RF-003 · VT-M05-RF-004
- **Relación:** **enmienda ADR-076**. Mantiene su decisión sobre la escritura
  (INSERT/UPDATE/DELETE por `vt_current_org()`) y sustituye su decisión sobre
  la lectura (`FOR SELECT USING (true)`), que ADR-076 dejó declarada como
  riesgo residual. Aplica ADR-042 (dos barreras) y ADR-026 (la autoridad nunca
  viene del cliente).

## El problema

Tras la 0073, como `vt_app_runtime` con el inquilino A, un `SELECT` de las
membresías de B devolvía filas (casos C01, C02 y C09 del QA de #254). La única
barrera de lectura era el `WHERE` de cada consulta. ADR-076 lo registró como
trabajo posterior: hacía falta un GUC de identidad y un modelo de
«organizaciones que comparten» para proyectos y reuniones.

## Qué lee `membership` y con qué autoridad

Medido primero con la mutación ingenua (lectura sólo por inquilino) sobre una
base construida como la puerta: **460 pruebas del API en rojo en 54 ficheros**
(ADR-076 decía 224 en 25 sobre el subconjunto de 36 ficheros que miró). Todas
caían a «cero filas, sin error». Cada camino, con la autoridad que se le da:

| Camino | Autoridad |
|---|---|
| Resolución de sesión en cada petición (`session.store.ts` obtener/crear/fijarContexto; `SessionService.getSession`) | identidad, tomada de la fila de `vt_session` por el hash del sid |
| Lista de contextos (`context.controller.ts`), `GET /session` (`membership.repository.ts`), `SessionStarted` (`audit.service.ts`) | identidad de la sesión |
| Derecho de acceso del titular (`datos-personales.service.ts`) | identidad de la sesión |
| Mantenedor `/admin/memberships`, sustitución de operador, capacidades, reuniones «alcanzables», asignación de plataforma (escribe en la organización destino) | inquilino (ya lo tenían) |
| Proyectos: miembros, candidatos y alta de miembro de co-ejecutoras; participantes de reunión de otra institución | inquilino + «co-ejecutora de un proyecto del inquilino» |
| Consola de plataforma: directorio de personas, métricas, auditoría de organizaciones y de membresías, habilitar/deshabilitar | alcance de plataforma verificado |
| `acunar-sesion` (herramienta, no existe en producción) | identidad por la que se acuña |
| Activación de contexto SIN credencial (sólo `AUTH_DEV_LOGIN=true` y fuera de producción) | recorre las organizaciones con su inquilino; ver «Riesgo residual» |

## Decisión

Se retira `membership_se_lee_en_el_plano_de_identidad` y la lectura pasa a
cuatro políticas permisivas (PostgreSQL las suma con OR). Sin ninguna
autoridad fijada, cero filas:

1. **Inquilino:** `organization_id = vt_current_org()`.
2. **Las propias:** `vt_identity_id = vt_current_identity()`. Función nueva,
   gemela de `vt_current_org()` y `VOLATILE` por la misma razón que la 0049.
   El GUC `vt.identity_id` lo fija el API con `set_config(…, true)` —local a la
   transacción, LEARN-007— mediante `withIdentityContext` (`@vt/auth`), y el
   valor sale siempre de la sesión en el servidor.
3. **Co-ejecutoras:** `vt_coejecuta_con_el_inquilino(organization_id)`:
   `EXISTS` sobre `project_organization` ⋈ `project` con
   `project.organization_id = vt_current_org()`. Es exactamente el conjunto que
   RF-004 ya validaba en código. Los equipos y participantes ya guardados caen
   dentro porque sólo se aceptaron si eran de la dueña o de una co-ejecutora, y
   el runtime no puede borrar de `project_organization` (0012).
4. **Plataforma:** `vt_alcance_de_plataforma()`: `vt.alcance = 'plataforma'` **y**
   `vt_current_identity()` en `platform_admin` con la persona habilitada. El
   GUC sólo declara la intención (lo fija `withPlatformContext`, y sólo en
   rutas con `@RequirePolicy('platform.admin')`); la capacidad la verifica la
   base. Un GUC booleano a secas sería un BYPASSRLS con otro nombre.

Las dos autoridades con subconsulta (3 y 4) viven en funciones **plpgsql de
invocador** —no `SECURITY DEFINER`: corren con los permisos y la RLS de quien
consulta, dueño `vt_migrator` sin superusuario ni BYPASSRLS, medido en
`pg_proc`/`pg_roles`—. La primera versión las escribía en línea dentro de la
política, y PostgreSQL replanificaba sus subconsultas en cada sentencia que
toca `membership`: la planificación de la proyección de sesión pasó de
0,18 ms a 0,9-1,4 ms (en caliente); con las funciones, 0,4-0,6 ms. Junto con
la transacción de la sección siguiente, la prueba de carga T-STRESS-L1 (50
`GET /needs` en paralelo, umbral 5 s) había pasado de una mediana de 3,5 s a
6,4 s, por encima del umbral. Una función plpgsql no se integra en el plan del
llamador.

### Por qué la identidad de la sesión sale de `vt_session` y no del código

En `obtener` (cada petición) el API todavía no sabe de quién es la sesión. En
vez de leerla en una ida y vuelta aparte, la misma sentencia `set_config` la
toma de la fila por el hash del sid: la identidad la da la base a partir de la
credencial, no un parámetro que alguien pueda equivocar.

### Coste medido: la sesión de cada petición sigue siendo UNA ida y vuelta

`set_config(…, true)` sólo vive dentro de una transacción. La primera versión
metió la resolución de sesión en una transacción explícita
(`BEGIN · set_config · sentencia · COMMIT`): cuatro idas y vueltas donde había
una, con la conexión del pool ocupada cuatro veces más y el bloqueo de la fila
de `vt_session` alargado hasta el COMMIT. Medido en local (Docker Desktop,
base `vt_b263` construida como la puerta), T-STRESS-L1 alternando cinco
veces antes/después: mediana 3,5 s → 6,4 s.

La versión final manda las dos sentencias —`set_config` con la identidad
tomada de la fila por el hash, y la sentencia de siempre— en **un solo mensaje
del protocolo simple**. PostgreSQL ejecuta las sentencias de un mismo mensaje
como una transacción implícita: el GUC vale para la segunda y muere al
terminar; si algo falla, la transacción implícita se deshace y la conexión
vuelve limpia (medido: tras un error, el GUC sale vacío y la conexión no ve
membresías). El protocolo simple no admite parámetros, así que el hash va en
el texto: es el SHA-256 hexadecimal que calcula el servidor, y se valida
contra `^[0-9a-f]{64}$` antes de escribirlo; cualquier otra forma lanza sin
tocar la base.

Medido con el mismo arnés (1000 resoluciones secuenciales y 2×500
concurrentes, tres pares alternos): p50 secuencial 3,58/4,99/5,65 ms antes y
3,64/5,27/5,63 ms después; cero errores y cero sesiones sin rol en las 3000
concurrentes. El orden de bloqueos no cambia: un solo bloqueo de fila
(`vt_session`), durante lo mismo que antes. `crear` y `fijarContexto`
(raros: ingreso y cambio de contexto) sí usan una transacción explícita.

## Alternativas descartadas

| Alternativa | Por qué no |
|---|---|
| Sólo inquilino | 460 pruebas en rojo, todas en silencio. |
| Un GUC booleano `vt.platform_admin = on` | Confía la capacidad entera a que ninguna ruta lo fije por error. La política 4 lo exige **y** lo verifica contra `platform_admin`. |
| Fijar la identidad dentro de `withTenantContext` para todas las transacciones | Abriría «las propias» en cada consulta de dominio sin que ninguna lo necesite. Se fija sólo donde el camino es del plano de identidad. |
| `SECURITY DEFINER` para las lecturas del plano de identidad | No salta FORCE si el dueño no es superusuario (LEARN-040), y un dueño con BYPASSRLS contradice ADR-043. |
| `set_config` y la lectura en UNA sentencia (CTE) para no abrir transacción | El orden de evaluación dentro de una sentencia no está garantizado; la política podría leer el GUC antes de que se fije. |
| Transacción explícita para la resolución de sesión | Correcta, pero cuadruplica las idas y vueltas del camino que corre en cada petición (medido arriba). Se usa sólo en `crear` y `fijarContexto`. |
| Varias sentencias en un mensaje CON `BEGIN`/`COMMIT` explícitos | Si algo falla a mitad, la conexión vuelve al pool dentro de una transacción abortada. Sin ellos, la transacción implícita se deshace sola (es lo que se hace). |

## Qué cambia hacia fuera

- **Alta de miembro de proyecto / participante de reunión con una membresía de
  una organización SIN relación:** antes 400 (`VT_VALIDATION_FAILED`, «no
  pertenece»), ahora 404, igual que una membresía que no existe. Es deliberado
  y es la regla de S-009 (lo ajeno responde como lo inexistente): el 400
  confirmaba a cualquier inquilino que ese uuid existía en otra organización.
  El mensaje sigue diciendo qué hacer («súmala primero como organización
  participante» / «anótala por su nombre»). La pantalla ofrece sólo candidatos
  de `listarCandidatos`, así que la persona no llega a ese caso.
- Nada más en el contrato: las respuestas de sesión, contextos, exportación y
  consola son las mismas (suite del API, antes y después, en #263).

## Riesgo residual (declarado)

- **Activación de contexto sin credencial en desarrollo** (`AUTH_DEV_LOGIN`):
  no tiene autoridad posible —es entrar como el dueño de una membresía sin
  autenticarse—. Se mantiene recorriendo las organizaciones con su inquilino,
  dentro de una función que comprueba ella misma que el modo desarrollo está
  encendido y fuera de producción. No añade nada a la base.
- **Informes de los guiones de operación** (`seed-demo-operadores*.sql`): los
  recuentos de membresías que imprimen corren sin inquilino ni identidad. Si
  se ejecutan como `vt_migrator` (FORCE lo alcanza), cuentan cero. Como
  superusuario, no cambian.
- **Co-ejecutoras de otro proyecto**: con el inquilino dueño se ven TODAS las
  membresías de una co-ejecutora, no sólo las de un proyecto concreto. Es lo
  que RF-004 necesita para ofrecer candidatos; el control por proyecto y por
  reunión sigue en el servicio (`organizacionesAlcanzables`, `agregarMiembro`).

## Cómo se verifica

- `db/tests/membership-rls.sql` (lo corre `pnpm gate`): 31 veredictos. Sin la
  0075, 13 en FALLA (254-11b, 263-01, 01b, 02, 03, 04, 05b, 05c, 05d, 06b, 06c, 06d y
  06e); con ella, 31 PASA. Los controles 254-08a/08b, 254-11, 263-05a y 263-06a
  comprueban que cada autoridad legítima sigue abriendo lo suyo.
- Mutaciones de control sobre la 0075: plataforma sin comprobar la capacidad
  (`RETURN true OR EXISTS …`, el GUC como interruptor) → 2 FALLA (06b, 06e); «las propias» sin comparar la identidad
  → 5 FALLA. Quitar la condición «proyecto del inquilino» de la política de
  co-ejecutoras **no** cambia ningún veredicto: `project` y
  `project_organization` tienen su propia RLS por inquilino, que la subconsulta
  de la política también respeta. La condición escrita es redundante a
  propósito —dice por sí sola qué autoriza— y la RLS de `project` es la
  segunda barrera. Medido, no supuesto.
- `apps/api/src/portabilidad-http.test.ts` comprueba que no queda ninguna
  política de lectura `qual = true` sobre `membership`.
- `db/huella-rls.txt` no cambia (`membership|1|1`).
