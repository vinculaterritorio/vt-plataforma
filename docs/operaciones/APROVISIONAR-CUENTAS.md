# Aprovisionar cuentas reales — plataforma y membresías, con rastro

Una persona real necesita dos cosas para usar el producto: **identidad** (la crea
su propio ingreso, nunca nosotros) y al menos una **membresía**. Quien además
opera la plataforma necesita la **capacidad de plataforma**. Este documento dice
cómo se dan las dos últimas sin escribir SQL a mano (#295).

Este documento **no contiene correos ni identificadores**: los pone quien
ejecuta. Los ejemplos llevan marcadores (`<correo>`, `<organizationId>`).

## Por qué no SQL a mano

El 01-10-2026 se insertaron tres membresías con `INSERT INTO membership` en la
base local. Funcionó, y no quedó **ni un evento** en `audit_event`: nadie puede
responder quién dio ese acceso ni cuándo. La herramienta otorga por las mismas
funciones que las rutas del producto y deja los mismos eventos.

## La orden

Desde `apps/api`:

```bash
pnpm exec tsx src/tools/aprovisionar-cuenta.cli.ts \
  --correo <correo> [--plataforma] \
  [--membresia <organizationId>:<rol>]... \
  --actor <correo-de-quien-otorga> [--aplicar]
```

- **Sin `--aplicar` es un ensayo**: dice qué haría y no escribe. Mismo criterio
  que `scripts/migrar.mjs`.
- **Roles**: `gestor_institucional`, `gestor_regional`,
  `representante_empresarial`. No hay rol por defecto. Otro valor, o una
  organización que no existe, detiene la corrida entera sin escribir nada.
- **`--actor`** es quien otorga las membresías. Tiene que haber entrado ya, con
  correo verificado, y **administrar la plataforma**: la misma autoridad que
  exige la ruta del producto. No existe un actor «de sistema» y no se inventa.
  Sin actor válido, las membresías quedan pospuestas (salida `3`) y se dice por
  qué.
- **Idempotente**: correrla dos veces no duplica ni cambia nada, y lo dice.
- La primera línea de la salida dice **contra qué base** corre (`host:puerto/base`).
  Léela antes de añadir `--aplicar`. La base sale de `DATABASE_URL` y
  `DATABASE_MIGRATION_URL` del entorno del proceso, o del `.env` de la raíz.
- El correo sale **enmascarado** (`a***@dominio`) y nunca entra en la bitácora.

Para varias cuentas, un fichero **que no se versiona**:

```bash
pnpm exec tsx src/tools/aprovisionar-cuenta.cli.ts --desde <ruta-fuera-del-repo.json> [--aplicar]
```

```json
{ "actor": "<correo>",
  "cuentas": [
    { "correo": "<correo>", "plataforma": true,
      "membresias": [ { "organizationId": "<organizationId>", "rol": "<rol>" } ] }
  ] }
```

## Qué hace en cada caso, y qué rastro deja

| Caso | Mecanismo del producto | Rastro |
|---|---|---|
| Membresía, la persona **ya entró** | el de «asignar organización» del directorio de personas | `MembershipCreated` (o `MembershipReactivated` si estaba revocada) en la organización afectada, con actor |
| Membresía, la persona **aún no entra** | invitación por correo (migración `0060`) | `MembershipInvited` con actor; al entrar con correo verificado, `MembershipGrantedByInvitation` |
| Capacidad de plataforma | otorgamiento pendiente (migración `0052`); se aplica en el **siguiente ingreso** con correo verificado, también si la persona ya tenía identidad | la fila de `platform_admin_pendiente` guarda **quién la registró** (`registrada_por`, el `--actor`); al concederse, `platform_admin.granted_by` y `origen = pendiente`, y el evento `PlatformAdminGranted` en `auth_event` con ese actor (migración `0076`) |

Los eventos de membresía llevan `origin: ops.aprovisionar-cuenta` y el
`correlation_id` que la corrida imprime, para distinguirlos de lo hecho con
sesión.

### Quién otorgó la capacidad de plataforma (migración `0076`, H-295-01)

Decisión del dueño del 01-10-2026: otorgar la capacidad de plataforma deja
registrado **quién** la otorgó y **un evento**.

- **Al registrar el pendiente**, la herramienta escribe `registrada_por` con la
  identidad de `--actor`, si ese actor puede otorgar (ya entró, correo
  verificado, administra la plataforma). Sin actor válido el pendiente se
  registra igual, con `registrada_por` vacío, y la salida lo avisa con
  «SIN ACTOR válido»: es el caso del primer administrador de una base nueva,
  que no tiene a nadie antes. Fuera de ese caso, da siempre `--actor`.
- **Al entrar la persona**, el ingreso copia ese actor a
  `platform_admin.granted_by`, marca `origen = pendiente` y escribe
  `PlatformAdminGranted` en `auth_event`, **en la misma transacción**: si el
  evento no entra, la capacidad tampoco, y se reintenta en el siguiente ingreso.
- **Ese acto ya no lo escribe el API: lo hace la base (migración `0087`, #342).**
  El rol de la aplicación no tiene `INSERT` ni `DELETE` sobre `platform_admin`,
  ni puede reabrir un pendiente consumido. El ingreso llama a
  `vt_conceder_plataforma_pendiente()`, que sólo consume un pendiente **vivo**
  —el que deja esta herramienta, con el rol migrador— y hace las cuatro cosas
  de arriba de una vez. Consecuencias para quien opera: (1) **no hay otra forma
  de dar la capacidad desde el producto**; (2) **retirarla** es borrar la fila
  de `platform_admin` con el rol migrador, o deshabilitar a la persona; (3) la
  base ya no admite una fila nueva con `origen = reclamo`, la escriba quien la
  escriba.
- **El reclamo del primer administrador ya no existe (#346).** Hasta el
  08-10-2026, con la tabla vacía, la primera identidad que llamaba a
  `POST /admin/platform/actions/claim` se quedaba el puesto: `origen = reclamo`,
  `granted_by` = la propia identidad y el mismo evento con ella como actor.
  Orden del dueño del 07-10: «esto jamás debe y puede ser un ofrecimiento
  real». Se retiraron la ruta, el botón de «Mi trabajo» y `GET /admin/platform`,
  que decía si el puesto estaba libre. **El primer administrador nace igual que
  los demás: con esta herramienta** (más abajo, «Tras reconstruir la base
  local»). Una fila reclamada antes de esa fecha sigue siendo válida y
  `--verificar` la sigue nombrando; nada nuevo se escribe con esa vía.
- **El evento va en `auth_event`**, no en `audit_event`: la plataforma no
  pertenece a ninguna organización y `audit_event` exige una. Lleva a quién
  (`vt_identity_id`), quién (`actor_identity`) y la vía (`outcome_code`:
  `VT_PLATFORM_GRANT_PENDIENTE`; `VT_PLATFORM_GRANT_RECLAMO` sólo en eventos
  anteriores a #346). Identificadores y un código; nunca el correo.

Para leerlo: `--verificar` (abajo), o en la base

```sql
SELECT vt_identity_id, actor_identity, outcome_code, occurred_at
  FROM auth_event WHERE event_type = 'PlatformAdminGranted' ORDER BY occurred_at;
```

## Tras reconstruir la base local (el caso del dueño)

Una base recién reconstruida no tiene a nadie real que administre la
plataforma, así que el primer actor se tiene que otorgar a sí mismo en dos
tiempos. Es **la misma orden las dos veces**:

1. `… --correo <correo> --plataforma --membresia <organizationId>:<rol> --actor <correo> --aplicar`
   Deja pendiente la capacidad de plataforma. Las membresías salen «NO SE HIZO»:
   todavía no hay actor con autoridad. Salida `3`. Este pendiente queda **sin
   registro de quién** (el actor aún no puede otorgar) y la salida lo avisa: es
   el único caso en que eso es correcto.
2. Entrar al producto (o volver a entrar) con esa cuenta: el ingreso concede la
   capacidad.
3. La misma orden otra vez. Ahora el actor administra la plataforma y las
   membresías se crean con su evento. Salida `0`.

## Verificar

```bash
pnpm exec tsx src/tools/aprovisionar-cuenta.cli.ts --correo <correo> --verificar
```

Sólo lee. Lista si existe la identidad, la capacidad de plataforma
(`vigente` / `pendiente` / `no`), cada membresía con su estado, las invitaciones
vivas y **qué membresías no tienen evento de alta en la bitácora**.

Junto a la capacidad de plataforma dice **quién la otorgó**, por identificador
de identidad (nunca por correo):

- `otorgada por la identidad <id> (pendiente)`: la registró ese actor;
- `reclamo del primer administrador (la propia persona)`: sólo en una
  capacidad obtenida antes de #346, cuando el puesto se podía reclamar;
- `otorgada por: sin registro de quién (…)`: un pendiente anterior a la `0076`
  o registrado sin actor;
- `otorgada por: sin registro (anterior a 0076)`: la capacidad se dio antes de
  que existiera dónde anotarlo. No se rellena hacia atrás: no se inventa un
  actor para algo que nadie registró.

## Regularizar membresías sin rastro

Una membresía insertada a mano aparece en `--verificar` como
`SIN RASTRO de alta`. Pedirla de nuevo no la toca (`ya existía SIN RASTRO`): no
se fabrica un `MembershipCreated` con fecha de hoy para algo que pasó antes.
Hay dos salidas, y la decide una persona:

- **Regularizar**: la misma orden con `--regularizar --aplicar`. En una sola
  transacción revoca el otorgamiento sin rastro y lo vuelve a otorgar, con
  `MembershipRevoked` y `MembershipReactivated` y su actor. La fila es la misma
  y nadie la ve caída.
- **Retirar**: revocarla desde Administración → Membresías de esa organización
  (deja `MembershipRevoked`). No se borra: una membresía se revoca, no se elimina.

## Lo que no se puede hacer con rastro hoy

- **Saber quién otorgó una capacidad de plataforma anterior a la `0076`.** Las
  filas que ya existían quedan sin actor y sin vía, y no tienen evento. Desde la
  `0076` sí queda (ver arriba).
- **Un evento al REGISTRAR el pendiente.** El rastro de ese momento es la fila
  (`creado_en`, `registrada_por`); el evento se escribe cuando la capacidad se
  concede de verdad, en el ingreso.
- **Dejar membresías pendientes sin un actor que ya exista.** La invitación
  guarda quién invitó y ese dato es obligatorio. Por eso el primer actor de una
  base nueva necesita los dos tiempos de arriba.
- **Volver a dar la capacidad de plataforma a quien se le retiró.** La
  herramienta no lo hace: es deshacer una decisión.

## Producción

No se ejecuta contra producción sin decisión del dueño, respaldo previo y
confirmar la línea `destino:` en un ensayo. La escritura del otorgamiento
pendiente usa el rol migrador (`DATABASE_MIGRATION_URL`), que es lo que la
migración `0052` prevé; todo lo demás va por el rol de la aplicación, con RLS.

La migración `0076` va **antes** que el API que la usa: con el API nuevo sobre
el esquema viejo, el ingreso no concede la capacidad (la persona entra con el
aviso `VT_PLATFORM_GRANT_NOT_APPLIED` y se reintenta) y el reclamo falla. Al
revés no pasa nada: el API anterior sigue funcionando sobre el esquema nuevo.
