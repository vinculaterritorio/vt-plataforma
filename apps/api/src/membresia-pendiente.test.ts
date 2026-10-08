/**
 * 0060 — invitaciones a una organizacion por correo, y el aprovisionamiento que
 * las hace existir. PostgreSQL real; limpia SOLO lo que inserta.
 *
 * Los dos lados de cada control:
 *  - se concede con correo verificado, y NO se concede sin verificar ni dos veces;
 *  - una membresia REVOCADA se reactiva, que es el agujero que `DO NOTHING` dejaba;
 *  - con el JIT apagado (el valor de PRODUCCION) una invitacion viva SI abre la
 *    puerta, y su ausencia NO. Esta ultima es la que impide que toda la funcion
 *    nazca muerta en produccion mientras en desarrollo parece funcionar.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Pool } from "pg";
import { closePool } from "@vt/auth";
import { concederMembresiasPendientes } from "./db/membresia-pendiente.repository";
import { resolveOrProvisionIdentity } from "./db/identity.repository";
import { registrarMembresiasPorInvitacion } from "./auth/auth.events";
import { enOrganizacion } from "./pruebas/en-organizacion";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

const ORG = "00000000-0000-4000-8000-00000000c601";
const PERSONA = "00000000-0000-4000-8000-00000000c611";
const IDENTIDAD = "00000000-0000-4000-8000-00000000c621";
const ORG_VIEJA = "00000000-0000-4000-8000-00000000c602";
const INVITANTE_P = "00000000-0000-4000-8000-00000000c612";
const INVITANTE = "00000000-0000-4000-8000-00000000c622";

const CORREO = "prueba-0060-invitada@vt.invalid";
const CORREO_NUEVA = "prueba-0060-sin-cuenta@vt.invalid";
const SUB_NUEVA = "google|prueba-0060-sin-cuenta";
const ROL = "gestor_institucional";

describe("0060: invitar por correo a quien todavia no ha entrado", () => {
  let migrador: Pool;
  let jitPrevio: string | undefined;

  const invitar = async (correo: string) =>
    migrador.query(
      `INSERT INTO membership_pendiente (organization_id, email, role, invitada_por)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [ORG, correo, ROL, INVITANTE],
    );

  /*
   * `audit_event` lleva FORCE ROW LEVEL SECURITY y eso le aplica TAMBIEN a
   * `vt_migrator` (ADR-043): sin fijar el inquilino, el DELETE no falla --borra
   * CERO filas en silencio-- y luego el DELETE de la organizacion choca contra la
   * clave foranea con un error que parece de otra cosa.
   */
  /*
   * Desde 0073 (#254) membership se escribe sólo con el inquilino de su
   * organización, también para vt_migrator: sin él, el INSERT lo rechaza WITH
   * CHECK y el UPDATE/DELETE afectan a cero filas sin error.
   */
  const enOrg = (orgId: string, sql: string, params: unknown[]) =>
    enOrganizacion(migrador, orgId, sql, params);

  const borrarEventosDe = async (orgId: string) => {
    const c = await migrador.connect();
    try {
      await c.query(`SELECT set_config('vt.organization_id', $1, false)`, [orgId]);
      await c.query(`DELETE FROM audit_event WHERE organization_id = $1`, [orgId]);
    } finally {
      c.release();
    }
  };

  const eventosDe = async (orgId: string, tipo: string) => {
    const c = await migrador.connect();
    try {
      await c.query(`SELECT set_config('vt.organization_id', $1, false)`, [orgId]);
      const r = await c.query(
        `SELECT id FROM audit_event WHERE organization_id = $1 AND event_type = $2`,
        [orgId, tipo],
      );
      return r.rowCount ?? 0;
    } finally {
      c.release();
    }
  };

  const limpiar = async () => {
    await borrarEventosDe(ORG);
    await borrarEventosDe(ORG_VIEJA);
    await migrador.query(`DELETE FROM membership_pendiente WHERE organization_id = ANY($1)`, [
      [ORG, ORG_VIEJA],
    ]);
    for (const org of [ORG, ORG_VIEJA]) {
      await enOrg(org, `DELETE FROM membership WHERE organization_id = $1`, [org]);
    }
    await migrador.query(
      `DELETE FROM authentication_identity WHERE subject LIKE 'prueba-0060-%'`,
    );
    await migrador.query(
      `DELETE FROM vt_identity WHERE person_id IN (SELECT id FROM person WHERE full_name LIKE 'Prueba 0060%')`,
    );
    await migrador.query(`DELETE FROM person WHERE full_name LIKE 'Prueba 0060%'`);
    await migrador.query(`DELETE FROM organization WHERE id = ANY($1)`, [[ORG, ORG_VIEJA]]);
  };

  beforeAll(async () => {
    migrador = new Pool({ connectionString: URL_MIGRADOR, max: 1 });
    await migrador.query("SELECT pg_advisory_lock(909060)");
    jitPrevio = process.env.AUTH_ALLOW_JIT_PROVISIONING;
    await limpiar();
    await migrador.query(
      `INSERT INTO organization (id, legal_name, kind) VALUES
         ($1, 'Prueba 0060 Organizacion', 'universidad'),
         ($2, 'Prueba 0060 Organizacion vieja', 'empresa')`,
      [ORG, ORG_VIEJA],
    );
    await migrador.query(
      `INSERT INTO person (id, full_name) VALUES ($1, 'Prueba 0060 invitada'), ($2, 'Prueba 0060 invitante')`,
      [PERSONA, INVITANTE_P],
    );
    await migrador.query(`INSERT INTO vt_identity (id, person_id) VALUES ($1, $2), ($3, $4)`, [
      IDENTIDAD,
      PERSONA,
      INVITANTE,
      INVITANTE_P,
    ]);
  });

  afterAll(async () => {
    try {
      await limpiar();
    } finally {
      if (jitPrevio === undefined) delete process.env.AUTH_ALLOW_JIT_PROVISIONING;
      else process.env.AUTH_ALLOW_JIT_PROVISIONING = jitPrevio;
      await migrador.query("SELECT pg_advisory_unlock(909060)");
      await migrador.end();
      await closePool();
    }
  });

  // Con el inquilino de ORG: desde la 0075 (#263) `membership` tampoco se
  // LEE sin autoridad, y sin ella esto devolvería siempre `undefined`.
  const membresia = async () =>
    (
      await enOrg(
        ORG,
        `SELECT status, valid_until FROM membership
          WHERE vt_identity_id = $1 AND organization_id = $2 AND role = $3`,
        [IDENTIDAD, ORG, ROL],
      )
    ).rows[0] as { status: string; valid_until: Date | null } | undefined;

  it("sin correo verificado no concede nada, y la invitacion sigue viva", async () => {
    await invitar(CORREO);
    expect(await concederMembresiasPendientes(IDENTIDAD, CORREO, false)).toEqual([]);
    expect(await membresia()).toBeUndefined();
    const viva = await migrador.query(
      `SELECT 1 FROM membership_pendiente WHERE lower(email) = $1 AND concedida_a IS NULL`,
      [CORREO],
    );
    expect(viva.rowCount).toBe(1);
  });

  it("con correo verificado concede la membresia y marca la invitacion", async () => {
    expect(await concederMembresiasPendientes(IDENTIDAD, CORREO, true)).toHaveLength(1);
    expect((await membresia())?.status).toBe("active");
    const usada = await migrador.query(
      `SELECT concedida_a, concedida_en FROM membership_pendiente WHERE lower(email) = $1`,
      [CORREO],
    );
    expect(usada.rows[0].concedida_a).toBe(IDENTIDAD);
    expect(usada.rows[0].concedida_en).not.toBeNull();
  });

  it("una segunda vez no concede nada: la invitacion ya es historia", async () => {
    expect(await concederMembresiasPendientes(IDENTIDAD, CORREO, true)).toEqual([]);
  });

  it("reactiva una membresia REVOCADA en vez de tragarse la invitacion", async () => {
    await enOrg(
      ORG,
      `UPDATE membership SET status = 'revoked', valid_until = now()
        WHERE vt_identity_id = $1 AND organization_id = $2 AND role = $3`,
      [IDENTIDAD, ORG, ROL],
    );
    expect((await membresia())?.status).toBe("revoked");

    await invitar(CORREO);
    expect(await concederMembresiasPendientes(IDENTIDAD, CORREO, true)).toHaveLength(1);

    const tras = await membresia();
    expect(tras?.status).toBe("active");
    // Con `ON CONFLICT DO NOTHING` esto seguiria en 'revoked' y con fecha de fin:
    // la invitacion consumida y la persona sin ver nada.
    expect(tras?.valid_until).toBeNull();
  });

  it("la constancia cae en la organizacion que CONCEDIO, no en la mas antigua", async () => {
    /*
     * El caso que importa: esta persona ya pertenece a otra organizacion, y con
     * una fecha de alta ANTERIOR. `registrarEventoSesion` elige el inquilino solo
     * --la primera membresia activa por `valid_from`-- y habria escrito el evento
     * en ORG_VIEJA: la institucion que dio el acceso no lo veria en su bitacora, y
     * otra que no tuvo nada que ver se encontraria un evento ajeno. Por eso existe
     * `registrarEventoDeOrganizacion`, al que se le DA la organizacion.
     */
    await enOrg(
      ORG_VIEJA,
      `INSERT INTO membership (vt_identity_id, organization_id, role, status, valid_from)
       VALUES ($1, $2, 'representante_empresarial', 'active', '2020-01-01T00:00:00Z')`,
      [IDENTIDAD, ORG_VIEJA],
    );

    await invitar(CORREO);
    const concedidas = await concederMembresiasPendientes(IDENTIDAD, CORREO, true);
    expect(concedidas).toHaveLength(1);
    expect(concedidas[0]!.organizationId).toBe(ORG);

    await registrarMembresiasPorInvitacion(IDENTIDAD, concedidas);

    expect(await eventosDe(ORG, "MembershipGrantedByInvitation")).toBe(1);
    expect(await eventosDe(ORG_VIEJA, "MembershipGrantedByInvitation")).toBe(0);
  });

  describe("con el aprovisionamiento automatico APAGADO (el valor de produccion)", () => {
    beforeAll(() => {
      process.env.AUTH_ALLOW_JIT_PROVISIONING = "false";
    });

    const identidadDe = async (sub: string) =>
      (
        await migrador.query(`SELECT 1 FROM authentication_identity WHERE subject = $1`, [
          sub.split("|")[1],
        ])
      ).rowCount ?? 0;

    it("sin invitacion viva no se crea identidad: la puerta sigue cerrada", async () => {
      const r = await resolveOrProvisionIdentity(SUB_NUEVA, {
        email: CORREO_NUEVA,
        emailVerified: true,
      });
      expect(r).toBeNull();
      expect(await identidadDe(SUB_NUEVA)).toBe(0);
    });

    it("con invitacion viva pero correo SIN verificar, tampoco", async () => {
      await invitar(CORREO_NUEVA);
      const r = await resolveOrProvisionIdentity(SUB_NUEVA, {
        email: CORREO_NUEVA,
        emailVerified: false,
      });
      expect(r).toBeNull();
      expect(await identidadDe(SUB_NUEVA)).toBe(0);
    });

    it("con invitacion viva y correo verificado, entra", async () => {
      const r = await resolveOrProvisionIdentity(SUB_NUEVA, {
        email: CORREO_NUEVA,
        name: "Prueba 0060 sin cuenta",
        emailVerified: true,
      });
      expect(r).not.toBeNull();
      expect(await identidadDe(SUB_NUEVA)).toBe(1);

      // Y desde ahí el ingreso le da su membresía, que es el viaje completo.
      expect(
        await concederMembresiasPendientes(r!.vtIdentityId, CORREO_NUEVA, true),
      ).toHaveLength(1);
    });
  });
});
