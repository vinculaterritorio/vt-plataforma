-- 0060 · Invitar a alguien que todavía no ha entrado — VT-M01-RF-007.
--
-- ─────────────────────────────────────────────────────────────── POR QUÉ EXISTE
--
-- Hoy sólo se puede dar una membresía a una identidad QUE YA EXISTE, y una
-- identidad sólo existe cuando esa persona ya entró por el proveedor. Medido:
-- `createMembership` exige `vtIdentityId` y comprueba `identityExists`, y el
-- buscador de la pantalla busca sobre `vt_identity`.
--
-- El orden que eso impone es al revés del que hace falta para abrir un país: la
-- persona entra, no ve nada porque no tiene membresía, avisa a alguien, ese
-- alguien la añade, y recarga. Multiplicado por el equipo de cada institución de
-- Chile, eso no es un flujo: es un cuello de botella con forma de correo.
--
-- Con esto, quien administra su organización pre-autoriza por CORREO, y la
-- membresía se materializa sola en el primer ingreso de esa persona.
--
-- ────────────────────────────────────── EL PRECEDENTE, Y LO QUE SE COPIA DE ÉL
--
-- `platform_admin_pendiente` (migración 0052) ya hace esto para la capacidad de
-- plataforma, y trae la propiedad que de verdad importa: **sólo un correo
-- VERIFICADO por el proveedor materializa la concesión**. Su comentario lo dice
-- mejor de lo que yo lo diría: «un correo sin verificar no prueba que la persona
-- controle esa dirección».
--
-- Sin esa regla, invitar a `gerencia@unach.cl` se lo quedaría quien consiguiera
-- que su proveedor afirmara ese correo sin comprobarlo. Aquí se hereda entera, y
-- se hace cumplir en el código del ingreso (0052 lo hace igual: el CHECK no puede
-- ver qué afirmó el IdP).
--
-- ─────────────────────────────────────────────── LO QUE ESTA TABLA SÍ IMPIDE
--
-- **Que una invitación sobreviva a su uso.** `concedida_a` se llena al
-- materializarla y desde ese momento la fila es historia, no permiso.
--
-- **Que la misma persona sea invitada dos veces al mismo rol de la misma
-- organización.** Un índice único parcial sobre las que siguen sin conceder: dos
-- invitaciones vivas iguales no son más invitación, son dos filas que consumir.
--
-- **Que se invite a un rol que no existe.** El mismo catálogo que `membership`.
--
-- Lo que NO impide y se hace cumplir arriba: que alguien se invite a sí mismo.
-- Eso necesita saber quién está pidiéndolo, y la base no lo sabe.

BEGIN;

CREATE TABLE IF NOT EXISTS membership_pendiente (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organization (id),

  -- A quién se invita. Es un DATO PERSONAL en texto libre de alguien que puede
  -- no tener cuenta todavía: está clasificado en el inventario.
  email           text NOT NULL,

  role            text NOT NULL,

  -- Quién invitó. Se guarda para poder responder «¿quién le dio acceso?».
  invitada_por    uuid NOT NULL REFERENCES vt_identity (id),
  creada_en       timestamptz NOT NULL DEFAULT now(),

  -- Se llenan al materializarla, y a partir de ahí la fila es historia.
  concedida_a     uuid REFERENCES vt_identity (id),
  concedida_en    timestamptz,

  CONSTRAINT membresia_pendiente_rol_conocido CHECK (
    role IN ('gestor_institucional', 'gestor_regional', 'representante_empresarial')
  ),
  -- Un correo con forma de correo. El mismo listón que `organization.email`: no
  -- valida que exista, impide que entre una cadena que no es una dirección.
  CONSTRAINT membresia_pendiente_correo_con_forma CHECK (
    email LIKE '%_@_%' AND char_length(email) BETWEEN 3 AND 254
  ),
  -- Concedida es las dos cosas o ninguna: una fila con destinatario y sin fecha
  -- no se puede auditar, y una con fecha y sin destinatario no dice a quién.
  CONSTRAINT membresia_pendiente_concesion_entera CHECK (
    (concedida_a IS NULL) = (concedida_en IS NULL)
  )
);

/*
 * Dos invitaciones VIVAS iguales no son más invitación: son dos filas que
 * consumir, y la segunda quedaría colgando para siempre. El índice es PARCIAL
 * porque las ya concedidas son historia y puede haber varias: alguien entra, se
 * le revoca la membresía, y se le vuelve a invitar.
 *
 * El correo se normaliza a minúsculas para comparar --`Maria@X.cl` y `maria@x.cl`
 * son la misma persona-- y el ingreso busca igual, en minúsculas.
 */
CREATE UNIQUE INDEX IF NOT EXISTS membresia_pendiente_viva_unica
  ON membership_pendiente (organization_id, lower(email), role)
  WHERE concedida_a IS NULL;

CREATE INDEX IF NOT EXISTS membresia_pendiente_por_correo
  ON membership_pendiente (lower(email))
  WHERE concedida_a IS NULL;

COMMENT ON TABLE membership_pendiente IS
  'Invitaciones a una organizacion por correo (VT-M01-RF-007). Se materializan en el ingreso SOLO con correo verificado por el IdP, igual que platform_admin_pendiente (0052).';
COMMENT ON COLUMN membership_pendiente.email IS
  'DATO PERSONAL en texto libre de alguien que puede no tener cuenta. Clasificado en apps/api/src/modules/privacidad/inventario-personal.ts.';

/*
 * El permiso. La aplicación las CREA, las LEE y las REVOCA --revocar es borrar
 * una invitación que aún no se usó, no un UPDATE-- y las MARCA como concedidas.
 *
 * DELETE aquí sí, a diferencia de `membership`: una invitación sin usar no es un
 * hecho histórico, es una promesa que se retira. La que ya se concedió no se
 * puede borrar porque el código nunca lo pide; si hiciera falta impedirlo de
 * verdad, sería una política de fila y no un GRANT.
 */
GRANT SELECT, INSERT, UPDATE, DELETE ON membership_pendiente TO vt_app_runtime;

COMMIT;
