/**
 * La membresía activa de una sesión pertenece a la organización de esa sesión.
 *
 * `vt_session_contexto_coherente` (migración 0004) sólo exige que
 * `organization_id` y `active_membership_id` estén los dos o ninguno, y su
 * comentario afirmaba «nunca media membresía». Era falso: el par
 * (organización A, membresía de organización B) pasaba el CHECK, y con él el
 * PolicyGuard real concede `need.create`, `need.update`, `need.convert` y
 * `challenge.create` sobre el tenant A **sin capacidad de plataforma**. RLS no
 * lo frena: fija `vt.organization_id` a lo que diga la sesión, no la membresía.
 *
 * Ninguna capa por debajo del guard comprueba la pertenencia. Por eso el
 * invariante vive ahora en el motor (migración 0011), donde no se puede olvidar.
 *
 * Se prueba por los dos lados: el par legítimo tiene que seguir entrando.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Pool } from "pg";
import {
  MARIA_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  ORG_UNACH,
  ORG_AGRICOLA_LAS_VEGAS,
} from "./mocks/mock-corpus";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID_HASH = "0".repeat(64);

describe("integridad de tenant: la membresía es de la organización de la sesión", () => {
  let migrador: Pool;

  const sembrarSesion = (organizationId: string | null, membershipId: string | null) =>
    migrador.query(
      `INSERT INTO vt_session
         (sid_hash, vt_identity_id, active_membership_id, organization_id,
          idle_expires_at, absolute_expires_at)
       VALUES ($1, $2, $3, $4, now() + interval '1 hour', now() + interval '1 hour')`,
      [SID_HASH, MARIA_VT_IDENTITY, membershipId, organizationId],
    );

  beforeAll(async () => {
    migrador = new Pool({ connectionString: URL_MIGRADOR, max: 1 });
  });

  afterAll(async () => {
    await migrador.query(`DELETE FROM vt_session WHERE sid_hash = $1`, [SID_HASH]);
    await migrador.end();
  });

  it("el par legítimo entra: la membresía es de esa organización", async () => {
    // MEMBERSHIP_MARIA_UNACH pertenece a ORG_UNACH. Este es el caso normal y no
    // puede romperse: si se rompiera, nadie podría abrir contexto.
    await expect(sembrarSesion(ORG_UNACH, MEMBERSHIP_MARIA_UNACH)).resolves.toBeDefined();
    await migrador.query(`DELETE FROM vt_session WHERE sid_hash = $1`, [SID_HASH]);
  });

  it("el par incoherente lo rechaza la base, no el código", async () => {
    // Sesión sobre Agrícola con una membresía de UnACh: lo que el CHECK aceptaba.
    await expect(
      sembrarSesion(ORG_AGRICOLA_LAS_VEGAS, MEMBERSHIP_MARIA_UNACH),
    ).rejects.toThrow(/vt_session_membresia_de_su_org/);
  });

  it("la sesión sin contexto sigue siendo válida", async () => {
    // Autenticada y todavía sin contexto elegido (WF-02). Con MATCH SIMPLE la FK
    // compuesta no comprueba nada si hay NULL, y de eso se encarga el CHECK de 0004.
    await expect(sembrarSesion(null, null)).resolves.toBeDefined();
    await migrador.query(`DELETE FROM vt_session WHERE sid_hash = $1`, [SID_HASH]);
  });

  it("media organización sin membresía la sigue rechazando el CHECK de 0004", async () => {
    await expect(sembrarSesion(ORG_UNACH, null)).rejects.toThrow(
      /vt_session_contexto_coherente/,
    );
  });
});
