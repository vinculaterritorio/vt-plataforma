# ADR-076 · `membership`: RLS que acota la escritura por organización y declara abierta la lectura

- **Fecha:** 2026-09-29
- **Estado:** aceptada. **La decisión sobre la LECTURA está enmendada por ADR-077** (#263, migración 0075): ya no es `USING (true)`.
- **Origen:** issue #254 (P1). Migración `0073_membership_rls_escritura_por_organizacion.sql`.
- **Requisitos:** VT-SEC-TEN-001 · VT-SEC-TEN-004 · VT-IAM-RF-003
- **Relación:** aplica ADR-042 (RLS como segunda barrera) a una tabla que había
  quedado fuera; no lo contradice. Precedente de políticas partidas por
  operación: `organization_cobertura` (0062).

## El problema

`membership` no tenía RLS. Medido el 29-09-2026 sobre una base desechable con
las 63 migraciones: como `vt_app_runtime`, con el contexto de la organización
…001, `UPDATE membership … WHERE organization_id = <…004>` dio `UPDATE 1`, y
sin contexto alguno también. La única barrera era el `WHERE organization_id`
de cada consulta de la API. ADR-042 exige dos capas independientes.

## Lo que la lectura sin inquilino sostiene

Antes de activar RLS se midieron todos los caminos que leen o escriben la tabla
(QA de #254, casos R01..R16). La **lectura** cruza organizaciones, o ocurre sin
inquilino, por diseño:

| Camino | Inquilino en la base |
|---|---|
| Resolución de sesión en cada petición (`session.store.ts`, `session.service.ts`) | ninguno |
| Lista de contextos para elegir organización (`context.controller.ts`) | ninguno |
| Proyectos multi-institucionales: miembros y candidatos de co-ejecutoras (`project.service.ts`, RF-004) | el de la dueña, leyendo otras |
| Reuniones con participantes de otra organización (`meeting.service.ts`) | el propio, leyendo otras |
| Consola de plataforma y métricas (`platform-admin.repository.ts`, `admin.service.ts`) | ninguno |
| Derecho de acceso del titular (`datos-personales.service.ts`) | todas las del titular |

Medido con una mutación: con la política de lectura por inquilino
(`USING (organization_id = vt_current_org())`), de los 36 ficheros de prueba
del API que tocan membresías, sesión o contexto, **25 ficheros y 224 pruebas
caen**, todos a cero filas y sin error.

## Decisión

`ENABLE` + `FORCE ROW LEVEL SECURITY` con políticas partidas por operación:

- **INSERT, UPDATE, DELETE:** `organization_id = vt_current_org()`, en `USING` y
  `WITH CHECK`. Sin inquilino, cero filas o rechazo (fallo seguro). Con el
  inquilino A, nada de B. Tampoco se puede mudar una fila de A a B.
- **SELECT:** `USING (true)`, declarado y no implícito. `membership` es el plano
  de identidad (ADR-045) y su exposición no crece: `person`, `vt_identity` y
  `organization` ya se leen sin RLS desde 0003.

Cada camino de **escritura** de la API fija ahora el inquilino de la
organización AFECTADA, derivado siempre en el servidor (ADR-026):

| Camino | Inquilino que fija |
|---|---|
| `/admin/memberships` (alta, revocar, reactivar, rol, invitaciones) | el del contexto de la sesión |
| Activar contexto: `fijarContexto` recuerda la última organización | el de la membresía ya validada contra la identidad |
| Ingreso con invitación (`concederMembresiasPendientes`) | el de cada invitación, leída de la base |
| Plataforma asigna una organización (`asignarMembresia`) | el de la organización destino, tras `platform.admin` |
| Sustitución de operador | ya corría bajo `withTenantContext` |

No se usa `OR vt_current_org() IS NULL` en ninguna política de escritura: eso
dejaría abierto el UPDATE sin inquilino, que es justo el camino real de un
`withTx` que olvida el tenant (caso C08 del QA).

## Alternativas descartadas

| Alternativa | Por qué no |
|---|---|
| Lectura por inquilino, sin más | Rompe los seis caminos de arriba en silencio (medido: 224 pruebas). |
| GUC de identidad `vt.identity_id` + GUC de plataforma para acotar también la lectura | Es la dirección correcta a medio plazo, pero exige convertir en transacción la resolución de sesión de CADA petición —`context.controller.ts` documenta que eso cambia el orden de bloqueos medido en 6989e0d y hay que volver a medirlo con concurrencia— y no resuelve proyectos ni reuniones, que leen membresías AJENAS a la identidad y al inquilino. Haría falta además un predicado de «organizaciones que comparten proyecto o reunión» dentro de la política. |
| Función `SECURITY DEFINER` como escape para la lectura | No salta FORCE si el dueño no es superusuario (LEARN-040), y un dueño con BYPASSRLS contradice ADR-043. |
| `USING (true)` en todo, confiando en el `WHERE` | Es la situación de partida: el defecto de #254. |

## Riesgo residual (declarado)

- **Lectura cruzada.** Con el inquilino A, un `SELECT` sobre membresías de B
  sigue devolviendo filas (casos C01, C02 y C09 del QA). El aislamiento de
  lectura lo sigue haciendo el `WHERE organization_id` de cada consulta, como
  hasta ahora. Cerrarlo necesita el GUC de identidad y un modelo de
  «organizaciones que comparten» para proyectos y reuniones: se registra como
  trabajo posterior, no se decide aquí.
- **FORCE alcanza al dueño.** `vt_migrator` no es superusuario: los seeds y
  fixtures que escriben membresías fijan antes `vt.organization_id`
  (`seed-dev.sql`, `seed-demo-operadores*.sql`, fixtures del API). Una
  migración futura que actualice `membership` en bloque tendrá que recorrer las
  organizaciones con `set_config`, como ya hace `0045`.

## Cómo se verifica

- `db/tests/membership-rls.sql` (lo corre `pnpm gate`): 16 veredictos. Sin la
  0073, 7 en FALLA (escritura cruzada con inquilino, sin inquilino, WITH CHECK,
  FORCE sobre el dueño y postura). Los controles de lo que tiene que seguir
  funcionando —sesión, lista de contextos, `fijarContexto`, mantenedor,
  invitación— pasan con y sin ella.
- `db/huella-rls.txt`: `membership|1|1`.
- `apps/api/src/portabilidad-http.test.ts` comprueba que la lectura sigue
  abierta (`pg_policies`, `cmd = SELECT`, `qual = true`): si alguien la acota,
  esa prueba avisa de que el aislamiento de la exportación ya no depende sólo
  del `WHERE`.
