/**
 * Revocar una membresía tiene que cortar el acceso EN EL ACTO.
 *
 * Es el tercer criterio de `VT-US-0014` —«el saliente pierde acceso de forma
 * inmediata»— y también lo que promete el panel cada vez que alguien pulsa
 * «revocar».
 *
 * La forma del defecto ya se vio una vez en este mismo archivo vecino: dos
 * lectores de la misma tabla con reglas distintas, y el que manda es el
 * permisivo. `PostgresSessionStore.obtener` —el que corre en CADA petición—
 * comprobaba `person.deactivated_at` desde el 06-09 y NO comprobaba el estado
 * de la membresía activa; su proyección hace `LEFT JOIN membership` sin filtrar
 * por estado. Consecuencia medida: una membresía revocada seguía proyectando su
 * rol, y quien acababa de ser revocado operaba con su cookie hasta que la sesión
 * caducara sola.
 *
 * Hay una pista de que esto se sabía y quedó a medias: `MotivoRevocacion`
 * declara `"membresia_revocada"` desde que se portó el servicio, y **no lo usa
 * nadie**. Un motivo sin quien lo escriba es una intención sin código.
 *
 * Se prueba por los dos lados, y el segundo importa tanto como el primero: la
 * fila de sesión NO se revoca, se deja de proyectar. Revocar la fila expulsaría
 * a la persona de TODAS sus organizaciones por perder una membresía, y María
 * tiene dos.
 */
import "reflect-metadata";
import { describe, it, expect, afterAll } from "vitest";
import { SessionService, getPool, closePool } from "@vt/auth";
import { sessionStore } from "./session.store";
import { hashHex } from "./pkce";
import { enOrganizacion } from "../pruebas/en-organizacion";
import { ORG_UBB, MEMBERSHIP_CARLA_UBB, CARLA_VT_IDENTITY } from "../mocks/mock-corpus";

const CONTEXTO = {
  identityId: CARLA_VT_IDENTITY,
  organizationId: ORG_UBB,
  membershipId: MEMBERSHIP_CARLA_UBB,
};

const sessionService = new SessionService();
const mios: string[] = [];

/*
 * Desde 0073 (#254) `membership` se escribe sólo con el inquilino de su
 * organización: un UPDATE suelto sobre el pool, sin `vt.organization_id`,
 * afecta a CERO filas sin error y esta prueba dejaba de revocar nada.
 */
const estadoDeLaMembresia = (estado: "active" | "revoked") =>
  enOrganizacion(getPool(), ORG_UBB, `UPDATE membership SET status = $2 WHERE id = $1`, [
    MEMBERSHIP_CARLA_UBB,
    estado,
  ]);

afterAll(async () => {
  await estadoDeLaMembresia("active");
  if (mios.length > 0) {
    await getPool().query(
      `UPDATE vt_session SET revoked_at = now(), revoked_reason = 'admin'
        WHERE sid_hash = ANY($1::text[])`,
      [mios.map(hashHex)],
    );
  }
  await closePool();
});

describe("una membresía revocada deja de dar contexto a la sesión viva", () => {
  it("el middleware deja de verla, y reactivarla la devuelve", async () => {
    const sid = await sessionService.createSession(CARLA_VT_IDENTITY);
    mios.push(sid);
    await sessionStore.fijarContexto(sid, {
      membershipId: CONTEXTO.membershipId,
      organizationId: CONTEXTO.organizationId,
    });

    // Lo que debe pasar antes de tocar nada: si esto ya fuera null, lo de abajo
    // no mediría la revocación sino un fixture roto.
    const antes = await sessionStore.obtener(sid);
    expect(antes, "no la veía ni con la membresía activa").not.toBeNull();
    expect(antes!.role, "sin rol no hay contexto que perder").toBeTruthy();
    expect(antes!.membershipId).toBe(CONTEXTO.membershipId);

    await estadoDeLaMembresia("revoked");

    const despues = await sessionStore.obtener(sid);
    expect(
      despues?.membershipId ?? null,
      "la membresía está revocada y la sesión viva sigue dando su contexto",
    ).toBeNull();
    expect(despues?.role ?? null, "y sigue proyectando su rol").toBeNull();
    expect(despues?.organizationId ?? null, "y su organización").toBeNull();

    // La fila NO se revoca: reactivar la membresía devuelve el contexto. Si se
    // revocara, perder una membresía echaría a la persona de todas las demás.
    await estadoDeLaMembresia("active");
    const reactivada = await sessionStore.obtener(sid);
    expect(reactivada, "revocar la membresía revocó la sesión entera").not.toBeNull();
    expect(reactivada!.role).toBeTruthy();
    expect(reactivada!.membershipId).toBe(CONTEXTO.membershipId);
  });

  it("y la sesión sigue siendo la misma persona: pierde el contexto, no la identidad", async () => {
    const sid = await sessionService.createSession(CARLA_VT_IDENTITY);
    mios.push(sid);
    await sessionStore.fijarContexto(sid, {
      membershipId: CONTEXTO.membershipId,
      organizationId: CONTEXTO.organizationId,
    });

    await estadoDeLaMembresia("revoked");
    const s = await sessionStore.obtener(sid);

    expect(s, "sin sesión no puede elegir otro contexto ni cerrar sesión").not.toBeNull();
    expect(s!.identityId).toBe(CARLA_VT_IDENTITY);
    expect(s!.membershipId).toBeNull();

    await estadoDeLaMembresia("active");
  });
});
