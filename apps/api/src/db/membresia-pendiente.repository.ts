/**
 * Invitaciones a una organización por correo — VT-M01-RF-007, migración 0060.
 *
 * ───────────────────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * Una membresía sólo se le puede dar a una identidad QUE YA EXISTE, y una
 * identidad sólo existe cuando esa persona ya entró por el proveedor. El orden que
 * eso impone es el contrario al que hace falta: la persona entra, no ve nada
 * porque no tiene membresía, avisa a alguien, ese alguien la añade, y recarga.
 *
 * Aquí se invierte: quien administra pre-autoriza por correo, y la membresía se
 * materializa sola en el primer ingreso.
 *
 * ────────────────────────────────── LA REGLA QUE SE HEREDA DE LA MIGRACIÓN 0052
 *
 * SÓLO UN CORREO VERIFICADO POR EL PROVEEDOR materializa una invitación. Lo dice
 * mejor el comentario de `concederPlataformaPendiente`, que hace esto mismo para
 * la capacidad de plataforma: «un correo sin verificar no prueba que la persona
 * controle esa dirección».
 *
 * Sin esa regla, una invitación a `gerencia@unach.cl` se la quedaría quien
 * consiguiera que su proveedor afirmara ese correo sin comprobarlo.
 */
import { getPool } from "@vt/auth";
import type { Tx } from "@vt/auth";
import { rolCorrespondeAlTipo } from "@vt/contracts";
import { isUuid } from "./membership.repository";

/** Lo que UNA llamada concedió. Vacío es «no había nada», no un fallo. */
export interface MembresiaConcedida {
  membershipId: string;
  organizationId: string;
  role: string;
}

export interface InvitacionPendiente {
  id: string;
  organizationId: string;
  email: string;
  role: string;
  invitadaPor: string;
  creadaEn: string;
}

/**
 * La fecha de la fila, en ISO 8601 y en UTC, como el resto del API.
 *
 * Aquí hubo `String(f.creada_en)`: `pg` entrega un `Date`, y `String()` de un
 * `Date` es «Thu Oct 01 2026 20:13:34 GMT-0300 (hora de verano de Chile)», un
 * texto que depende de la zona y del idioma del servidor y que el contrato
 * (`format: date-time`) no admite (#312). Un texto que no es una fecha no se
 * disfraza de una: se lanza, que es un 500 con su traza y no un dato falso.
 */
function fechaIso(valor: unknown): string {
  const fecha = valor instanceof Date ? valor : new Date(String(valor));
  if (Number.isNaN(fecha.getTime())) throw new Error("membership_pendiente.creada_en no es una fecha");
  return fecha.toISOString();
}

const filas = <T>(r: unknown): T[] =>
  Array.isArray(r) ? (r as T[]) : ((r as { rows?: T[] }).rows ?? []);

/**
 * Los correos que esta identidad tiene registrados, en minúsculas.
 *
 * Existe para una sola cosa: impedir que alguien se invite a sí mismo. Y mira
 * TODOS sus correos, no sólo los verificados --uno sin verificar hoy puede estarlo
 * mañana, y entonces la invitación se materializaría--.
 */
export async function correosDeIdentidad(vtIdentityId: string | null): Promise<string[]> {
  if (!vtIdentityId || !isUuid(vtIdentityId)) return [];
  const res = await getPool().query(
    `SELECT lower(email) AS email FROM authentication_identity
      WHERE vt_identity_id = $1 AND email IS NOT NULL`,
    [vtIdentityId],
  );
  return res.rows.map((r: { email: string }) => r.email);
}

/** Las que siguen sin conceder en esta organización, de la más reciente. */
export async function listarPendientes(
  tx: Tx,
  organizationId: string,
): Promise<InvitacionPendiente[]> {
  const res = await tx.query(
    `SELECT id, organization_id, email, role, invitada_por, creada_en
       FROM membership_pendiente
      WHERE organization_id = $1 AND concedida_a IS NULL
      ORDER BY creada_en DESC`,
    [organizationId],
  );
  return filas<Record<string, unknown>>(res).map((f) => ({
    id: String(f.id),
    organizationId: String(f.organization_id),
    email: String(f.email),
    role: String(f.role),
    invitadaPor: String(f.invitada_por),
    creadaEn: fechaIso(f.creada_en),
  }));
}

/** Crea la invitación. El único índice la protege de duplicarse viva. */
export async function invitar(
  tx: Tx,
  input: { organizationId: string; email: string; role: string; invitadaPor: string },
): Promise<InvitacionPendiente> {
  const res = await tx.query(
    `INSERT INTO membership_pendiente (organization_id, email, role, invitada_por)
     VALUES ($1, $2, $3, $4)
     RETURNING id, organization_id, email, role, invitada_por, creada_en`,
    [input.organizationId, input.email, input.role, input.invitadaPor],
  );
  const f = filas<Record<string, unknown>>(res)[0];
  if (!f) throw new Error("membership_pendiente INSERT vacío");
  return {
    id: String(f.id),
    organizationId: String(f.organization_id),
    email: String(f.email),
    role: String(f.role),
    invitadaPor: String(f.invitada_por),
    creadaEn: fechaIso(f.creada_en),
  };
}

/**
 * Retira una invitación sin usar.
 *
 * El `AND concedida_a IS NULL` no sobra: una ya concedida es historia, y borrarla
 * dejaría una membresía viva sin constancia de cómo llegó. Devuelve `false`
 * cuando no había nada que retirar --que desde fuera es lo mismo que «no existe»,
 * y así una organización no puede sondear las invitaciones de otra--.
 */
export async function retirar(
  tx: Tx,
  organizationId: string,
  id: string,
): Promise<boolean> {
  if (!isUuid(id)) return false;
  const res = await tx.query(
    `DELETE FROM membership_pendiente
      WHERE id = $1 AND organization_id = $2 AND concedida_a IS NULL
      RETURNING id`,
    [id, organizationId],
  );
  return filas<unknown>(res).length > 0;
}

/**
 * Retira las invitaciones VIVAS que prometen de nuevo un puesto que se acaba de
 * quitar. Devuelve los ids retirados, para que quien revoca deje constancia de
 * cada uno.
 *
 * ──────────────────────────────────────────────────── EL AGUJERO QUE ESTO CIERRA
 *
 * `concederMembresiasPendientes` reactiva una membresía REVOCADA --`ON CONFLICT
 * DO UPDATE`--, y es a propósito: a quien se le revocó y se le vuelve a invitar,
 * `DO NOTHING` le consumía la invitación sin darle nada. Pero esa misma regla,
 * con una invitación ANTERIOR a la revocación, deshace la revocación: alguien
 * invita a un correo que ya es miembro (el alta por correo no lo comprueba),
 * otra persona le revoca, y en su siguiente ingreso la invitación vieja lo
 * vuelve a poner dentro. Sin que nadie lo decida y sin que la bitácora diga más
 * que «membresía por invitación».
 *
 * Revocar tiene que retirar las promesas vivas de ESE puesto --misma
 * organización, mismo rol, cualquiera de los correos de esa identidad-- en la
 * MISMA transacción que revoca. Volver a invitar DESPUÉS sigue funcionando: esa
 * invitación sí es una decisión nueva.
 *
 * Sólo el mismo rol: una invitación viva a OTRO rol es una promesa distinta que
 * alguien escribió y que se ve en la lista de pendientes; quitarla aquí sería
 * decidir por quien la hizo.
 */
export async function retirarInvitacionesDelPuesto(
  tx: Tx,
  membershipId: string,
): Promise<string[]> {
  if (!isUuid(membershipId)) return [];
  const res = await tx.query(
    `DELETE FROM membership_pendiente p
      USING membership m
      WHERE m.id = $1
        AND p.organization_id = m.organization_id
        AND p.role = m.role
        AND p.concedida_a IS NULL
        AND lower(p.email) IN (
              SELECT lower(a.email) FROM authentication_identity a
               WHERE a.vt_identity_id = m.vt_identity_id AND a.email IS NOT NULL)
      RETURNING p.id`,
    [membershipId],
  );
  return filas<{ id: string }>(res).map((f) => String(f.id));
}

/**
 * Materializa en el ingreso las invitaciones de esta persona.
 *
 * Devuelve QUÉ concedió esta llamada --no sólo cuántas--, porque quien la invoca
 * tiene que poder dejar constancia en la bitácora de CADA organización. Se parece
 * a `concederPlataformaPendiente`: mismas condiciones, mismo silencio cuando no
 * hay nada que hacer.
 *
 * ─────────────────────────────────────────────────── POR QUÉ NO USA `Tx`
 *
 * Porque corre en el ingreso, donde todavía no hay contexto de inquilino y la
 * transacción la lleva este código. Es lo mismo que hace la 0052, y por el mismo
 * motivo: el resto de la aplicación habla con la base DENTRO de un tenant, y esto
 * ocurre justo antes de que exista uno.
 *
 * ──────────────────────────────────────────────── POR QUÉ TODO EN UNA TRANSACCIÓN
 *
 * Se marca la invitación como concedida y se crea la membresía a la vez. Si se
 * hicieran por separado, una caída en medio dejaría la invitación consumida sin
 * membresía --y la persona entraría a un producto vacío con su invitación ya
 * gastada, que es el peor de los dos fallos posibles--.
 */
export async function concederMembresiasPendientes(
  vtIdentityId: string,
  email: string | null | undefined,
  emailVerified: boolean,
): Promise<MembresiaConcedida[]> {
  // Sin verificación no se concede nada. Ver la nota de la cabecera.
  if (!isUuid(vtIdentityId) || !emailVerified) return [];
  const correo = email?.trim().toLowerCase();
  if (!correo) return [];

  const client = await getPool().connect();
  try {
    await client.query("BEGIN");

    /*
     * `FOR UPDATE SKIP LOCKED`: dos ingresos simultáneos de la misma persona
     * --dos pestañas, o un reintento-- no pueden consumir la misma invitación
     * dos veces. El que llega segundo no espera: se la salta y no crea nada.
     */
    /*
     * `o.kind` viaja con cada invitación (#333, I-4). `FOR UPDATE OF p`: sólo se
     * bloquea la invitación, no la organización.
     */
    const pendientes = await client.query(
      `SELECT p.id, p.organization_id, p.role, o.kind
         FROM membership_pendiente p
         JOIN organization o ON o.id = p.organization_id
        WHERE lower(p.email) = $1 AND p.concedida_a IS NULL
        FOR UPDATE OF p SKIP LOCKED`,
      [correo],
    );

    const concedidas: MembresiaConcedida[] = [];
    for (const p of pendientes.rows as {
      id: string;
      organization_id: string;
      role: string;
      kind: string;
    }[]) {
      /*
       * #333: una invitación cuyo rol no es el del tipo de su organización NO se
       * concede, y tampoco se consume. Se salta AQUÍ y no se deja que la rechace
       * la base: el disparador de la 0085 abortaría la transacción entera, y con
       * ella las OTRAS invitaciones de la persona, que sí son válidas —un ingreso
       * tras otro, para siempre—. Queda viva y a la vista de quien invitó, que
       * puede retirarla; el ingreso deja constancia en la bitácora de esa
       * organización (`registrarInvitacionesFueraDeRegla`).
       *
       * Hoy sólo puede haberlas anteriores a la regla: el alta por correo ya la
       * exige (`exigirRolDelTipo`).
       */
      if (!rolCorrespondeAlTipo(p.role, p.kind)) continue;
      /*
       * `DO UPDATE` Y NO `DO NOTHING`, y la diferencia es un agujero entero.
       *
       * La persona puede tener ya esa membresía por dos motivos muy distintos: se
       * la dieron a mano entre la invitación y el ingreso --y entonces no hay nada
       * que hacer-- o SE LA REVOCARON y ahora se la vuelven a invitar. Con
       * `DO NOTHING`, el segundo caso consume la invitación y NO LE DA NADA: la
       * persona entra, sigue sin ver su organización, y su invitación ya está
       * gastada. Un fallo mudo y sin forma de reintentarlo.
       *
       * Se reactiva igual que lo hace el producto --`setMembershipStatus`: poner
       * `active` y limpiar `valid_until`, conservando el `valid_from` original como
       * historia del alta-- y no de otra forma inventada aquí.
       */
      /*
       * #254 (0073): `membership` se escribe sólo en la organización de
       * `vt.organization_id`. Aquí todavía no hay inquilino de sesión, así que
       * se fija el de la INVITACIÓN —leída de la base, no del cliente—, una por
       * una: cada vuelta puede ser de otra organización. Sin esto el INSERT
       * sería rechazado por WITH CHECK y la persona entraría sin su membresía.
       */
      await client.query("SELECT set_config('vt.organization_id', $1, true)", [
        p.organization_id,
      ]);
      const m = await client.query(
        `INSERT INTO membership (vt_identity_id, organization_id, role, status)
         VALUES ($1, $2, $3, 'active')
         ON CONFLICT (vt_identity_id, organization_id, role) DO UPDATE
            SET status = 'active', valid_until = NULL
         RETURNING id`,
        [vtIdentityId, p.organization_id, p.role],
      );
      await client.query(
        `UPDATE membership_pendiente
            SET concedida_a = $2, concedida_en = now()
          WHERE id = $1`,
        [p.id, vtIdentityId],
      );
      concedidas.push({
        membershipId: String(m.rows[0]?.id ?? ""),
        organizationId: p.organization_id,
        role: p.role,
      });
    }

    await client.query("COMMIT");
    return concedidas;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
}

/** Una invitación viva, sin el correo: lo justo para dejar constancia de ella. */
export interface InvitacionSinAplicar {
  invitacionId: string;
  organizationId: string;
  role: string;
}

/**
 * Las invitaciones VIVAS de este correo --las que el ingreso iba a conceder--,
 * para dejar constancia cuando `concederMembresiasPendientes` falla (#253).
 *
 * Mismas condiciones que la concesión: sin correo verificado no hay nada que la
 * concesión fuera a hacer, así que tampoco nada de lo que avisar. Lee FUERA de
 * la transacción que falló --esa ya se deshizo-- y sin `FOR UPDATE`: sólo
 * cuenta, no consume. No devuelve el correo: quien la llama escribe en la
 * bitácora, y ahí el correo no entra (data/privacidad.md §2).
 */
export async function invitacionesVivasDe(
  email: string | null | undefined,
  emailVerified: boolean,
  opciones: { soloFueraDeRegla?: boolean } = {},
): Promise<InvitacionSinAplicar[]> {
  if (!emailVerified) return [];
  const correo = email?.trim().toLowerCase();
  if (!correo) return [];
  const res = await getPool().query(
    `SELECT p.id, p.organization_id, p.role, o.kind
       FROM membership_pendiente p
       JOIN organization o ON o.id = p.organization_id
      WHERE lower(p.email) = $1 AND p.concedida_a IS NULL
      ORDER BY p.creada_en`,
    [correo],
  );
  return filas<Record<string, unknown>>(res)
    // #333: con `soloFueraDeRegla`, las que el ingreso se saltó porque su rol no
    // corresponde al tipo de la organización. El filtro es el MISMO predicado
    // que usa `concederMembresiasPendientes`, para que no puedan discrepar.
    .filter(
      (f) =>
        !opciones.soloFueraDeRegla ||
        !rolCorrespondeAlTipo(String(f.role), f.kind == null ? null : String(f.kind)),
    )
    .map((f) => ({
      invitacionId: String(f.id),
      organizationId: String(f.organization_id),
      role: String(f.role),
    }));
}
