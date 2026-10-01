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
| Capacidad de plataforma | otorgamiento pendiente (migración `0052`); se aplica en el **siguiente ingreso** con correo verificado, también si la persona ya tenía identidad | la fila de `platform_admin_pendiente`: cuándo se registró, a quién y cuándo se concedió. **Sin actor y sin evento**: ver «Lo que no se puede» |

Todos los eventos llevan `origin: ops.aprovisionar-cuenta` y el `correlation_id`
que la corrida imprime, para distinguirlos de lo hecho con sesión.

## Tras reconstruir la base local (el caso del dueño)

Una base recién reconstruida no tiene a nadie real que administre la
plataforma, así que el primer actor se tiene que otorgar a sí mismo en dos
tiempos. Es **la misma orden las dos veces**:

1. `… --correo <correo> --plataforma --membresia <organizationId>:<rol> --actor <correo> --aplicar`
   Deja pendiente la capacidad de plataforma. Las membresías salen «NO SE HIZO»:
   todavía no hay actor con autoridad. Salida `3`.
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

- **Quién otorgó la capacidad de plataforma.** `platform_admin_pendiente` no
  tiene columna de actor y `audit_event` exige una organización, que la
  plataforma no tiene. Queda cuándo y a quién, no quién.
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
