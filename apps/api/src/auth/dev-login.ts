/**
 * Entrada de desarrollo — SÓLO mientras no exista el tenant (bloqueo A6).
 *
 * El portal tiene una sola puerta y esa puerta es el proveedor de identidad. Sin
 * tenant no hay puerta, y sin puerta no hay forma de recorrer el producto. Esto es
 * una puerta de servicio: abre sesión como una persona ya sembrada, **sin
 * comprobar nada**, porque no hay nada que comprobar.
 *
 * Es un agujero de autenticación y se comporta como tal:
 *  - exige `AUTH_DEV_LOGIN=true` **y** `NODE_ENV != production`;
 *  - no acepta crear personas ni membresías: sólo entra como algo que ya existe;
 *  - cada uso queda en `auth_event` con su propio código, distinguible de un
 *    acceso real, para que nadie confunda una sesión de servicio con una legítima.
 *
 * Desaparece en cuanto el login real funcione. No es una funcionalidad.
 */
import { consultar, hayBaseDeDatos } from "../db/pool";

export interface PersonaDeDesarrollo {
  identityId: string;
  displayName: string;
  contextos: number;
}

export function entradaDeDesarrolloHabilitada(): boolean {
  return process.env.AUTH_DEV_LOGIN === "true" && process.env.NODE_ENV !== "production";
}

/** Personas sembradas con al menos una membresía vigente. */
export async function personasDeDesarrollo(): Promise<PersonaDeDesarrollo[]> {
  if (!entradaDeDesarrolloHabilitada() || !hayBaseDeDatos()) return [];

  return consultar<PersonaDeDesarrollo>(
    `SELECT i.id            AS "identityId",
            p.full_name     AS "displayName",
            count(m.id)::int AS contextos
       FROM vt_identity i
       JOIN person p ON p.id = i.person_id
       LEFT JOIN active_membership m ON m.vt_identity_id = i.id
      WHERE p.deactivated_at IS NULL
      GROUP BY i.id, p.full_name
      ORDER BY p.full_name`,
  );
}

/** Comprueba que la identidad existe antes de abrir sesión como ella. */
export async function existeIdentidad(identityId: string): Promise<string | null> {
  if (!/^[0-9a-f-]{36}$/i.test(identityId)) return null;
  const filas = await consultar<{ full_name: string }>(
    `SELECT p.full_name FROM vt_identity i JOIN person p ON p.id = i.person_id WHERE i.id = $1`,
    [identityId],
  );
  return filas[0]?.full_name ?? null;
}
