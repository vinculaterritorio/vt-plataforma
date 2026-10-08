/**
 * 0052 — varias identidades con capacidad de plataforma y otorgamiento
 * pendiente por correo verificado. PG real; limpia SOLO lo que inserta y
 * devuelve `platform_admin` a como estaba.
 *
 * Los dos lados de cada control: se otorga con correo verificado y pendiente,
 * y NO se otorga sin verificación, sin fila pendiente o por segunda vez. Y con
 * la tabla VACÍA tampoco: el reclamo de primer ingreso, que era la excepción,
 * se retiró en #346.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Pool } from "pg";
import { closePool } from "@vt/auth";
import { concederPlataformaPendiente, isPlatformAdmin } from "./db/platform-admin.repository";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

const PERSONA_A = "00000000-0000-4000-8000-00000000c521";
const PERSONA_B = "00000000-0000-4000-8000-00000000c522";
const IDENTIDAD_A = "00000000-0000-4000-8000-00000000c531";
const IDENTIDAD_B = "00000000-0000-4000-8000-00000000c532";
const CORREO_PENDIENTE = "prueba-0052-pendiente@vt.invalid";
const CORREO_SIN_VERIFICAR = "prueba-0052-sin-verificar@vt.invalid";

describe("0052: varias personas con capacidad de plataforma", () => {
  let migrador: Pool;
  let previas: { vt_identity_id: string; granted_at: Date; granted_by: string | null; origen: string | null }[] = [];

  const limpiar = async () => {
    await migrador.query(
      `DELETE FROM platform_admin_pendiente WHERE email IN ($1, $2)`,
      [CORREO_PENDIENTE, CORREO_SIN_VERIFICAR],
    );
    await migrador.query(`DELETE FROM platform_admin WHERE vt_identity_id IN ($1, $2)`, [
      IDENTIDAD_A,
      IDENTIDAD_B,
    ]);
    // 0076: la concesión deja `PlatformAdminGranted`, que referencia la identidad.
    await migrador.query(`DELETE FROM auth_event WHERE vt_identity_id IN ($1, $2)`, [
      IDENTIDAD_A,
      IDENTIDAD_B,
    ]);
    await migrador.query(`DELETE FROM vt_identity WHERE id IN ($1, $2)`, [IDENTIDAD_A, IDENTIDAD_B]);
    await migrador.query(`DELETE FROM person WHERE id IN ($1, $2)`, [PERSONA_A, PERSONA_B]);
  };

  beforeAll(async () => {
    migrador = new Pool({ connectionString: URL_MIGRADOR, max: 1 });
    await migrador.query("SELECT pg_advisory_lock(909001)");
    previas = (await migrador.query("SELECT vt_identity_id, granted_at, granted_by, origen FROM platform_admin")).rows;
    await limpiar();
    await migrador.query(
      `INSERT INTO person (id, full_name) VALUES ($1, 'Prueba 0052 A'), ($2, 'Prueba 0052 B')`,
      [PERSONA_A, PERSONA_B],
    );
    await migrador.query(`INSERT INTO vt_identity (id, person_id) VALUES ($1, $2), ($3, $4)`, [
      IDENTIDAD_A,
      PERSONA_A,
      IDENTIDAD_B,
      PERSONA_B,
    ]);
  });

  afterAll(async () => {
    try {
      await limpiar();
      await migrador.query("DELETE FROM platform_admin");
      for (const fila of previas) {
        await migrador.query(
          `INSERT INTO platform_admin (vt_identity_id, granted_at, granted_by, origen) VALUES ($1, $2, $3, $4)
           ON CONFLICT (vt_identity_id) DO NOTHING`,
          [fila.vt_identity_id, fila.granted_at, fila.granted_by, fila.origen],
        );
      }
    } finally {
      await migrador.query("SELECT pg_advisory_unlock(909001)");
      await migrador.end();
      await closePool();
    }
  });

  it("admite dos identidades con capacidad de plataforma a la vez (sin singleton)", async () => {
    await migrador.query(`INSERT INTO platform_admin (vt_identity_id) VALUES ($1)`, [IDENTIDAD_A]);
    await migrador.query(`INSERT INTO platform_admin (vt_identity_id) VALUES ($1)`, [IDENTIDAD_B]);
    expect(await isPlatformAdmin(IDENTIDAD_A)).toBe(true);
    expect(await isPlatformAdmin(IDENTIDAD_B)).toBe(true);
    await migrador.query(`DELETE FROM platform_admin WHERE vt_identity_id IN ($1, $2)`, [
      IDENTIDAD_A,
      IDENTIDAD_B,
    ]);
  });

  /*
   * Este caso medía que el reclamo de primer ingreso (`claimPlatformAdmin`)
   * seguía cerrado con alguien ya dentro, tras quitar el singleton. El reclamo
   * se retiró entero en #346 —orden del dueño del 07-10-2026: la capacidad no
   * se reclama, se otorga—. Que sin pendiente no se otorga CON alguien dentro
   * lo miden los casos de más abajo; lo que faltaba es el estado en el que el
   * reclamo valía: la tabla VACÍA. Ahí tampoco: la única función que da la
   * capacidad sigue pidiendo su fila pendiente.
   */
  it("con la tabla vacía y sin otorgamiento pendiente, nadie recibe la capacidad", async () => {
    // La tabla es de este fichero hasta `afterAll` (candado 909001), que
    // repone lo que había.
    await migrador.query(`DELETE FROM platform_admin`);
    expect(await concederPlataformaPendiente(IDENTIDAD_B, "nadie-0052@vt.invalid", true)).toBe(false);
    expect(await isPlatformAdmin(IDENTIDAD_B)).toBe(false);
    const quedan = await migrador.query(`SELECT count(*)::int AS n FROM platform_admin`);
    expect(quedan.rows[0].n).toBe(0);
  });

  it("con correo verificado y pendiente, otorga y marca el consumo", async () => {
    await migrador.query(`INSERT INTO platform_admin_pendiente (email) VALUES ($1)`, [
      CORREO_PENDIENTE,
    ]);
    // Mayúsculas y espacios del IdP no impiden el cruce: se normaliza.
    const otorgado = await concederPlataformaPendiente(
      IDENTIDAD_A,
      `  ${CORREO_PENDIENTE.toUpperCase()} `,
      true,
    );
    expect(otorgado).toBe(true);
    expect(await isPlatformAdmin(IDENTIDAD_A)).toBe(true);
    const fila = (
      await migrador.query(
        `SELECT concedida_a, concedida_en FROM platform_admin_pendiente WHERE email = $1`,
        [CORREO_PENDIENTE],
      )
    ).rows[0];
    expect(fila.concedida_a).toBe(IDENTIDAD_A);
    expect(fila.concedida_en).not.toBeNull();
  });

  it("un otorgamiento consumido no se vuelve a usar con otra identidad", async () => {
    expect(await concederPlataformaPendiente(IDENTIDAD_B, CORREO_PENDIENTE, true)).toBe(false);
    expect(await isPlatformAdmin(IDENTIDAD_B)).toBe(false);
  });

  it("sin verificación del correo NO otorga ni consume", async () => {
    await migrador.query(`INSERT INTO platform_admin_pendiente (email) VALUES ($1)`, [
      CORREO_SIN_VERIFICAR,
    ]);
    expect(await concederPlataformaPendiente(IDENTIDAD_B, CORREO_SIN_VERIFICAR, false)).toBe(false);
    expect(await isPlatformAdmin(IDENTIDAD_B)).toBe(false);
    const fila = (
      await migrador.query(`SELECT concedida_a FROM platform_admin_pendiente WHERE email = $1`, [
        CORREO_SIN_VERIFICAR,
      ])
    ).rows[0];
    expect(fila.concedida_a).toBeNull();
  });

  it("un correo que no está pendiente no otorga nada", async () => {
    expect(
      await concederPlataformaPendiente(IDENTIDAD_B, "nadie-0052@vt.invalid", true),
    ).toBe(false);
    expect(await isPlatformAdmin(IDENTIDAD_B)).toBe(false);
  });

  it("el runtime no puede crear otorgamientos: solo operación (migrador)", async () => {
    const { getPool } = await import("@vt/auth");
    await expect(
      getPool().query(`INSERT INTO platform_admin_pendiente (email) VALUES ('x-0052@vt.invalid')`),
    ).rejects.toThrow();
  });
});
