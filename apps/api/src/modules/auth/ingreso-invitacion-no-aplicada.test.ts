/**
 * #253 — una invitación que NO se aplica al entrar ya no queda en silencio.
 *
 * ───────────────────────────────────────────────────────────── QUÉ SE PROBABA
 *
 * En el ingreso, `concederMembresiasPendientes` iba dentro de un `catch` que
 * sólo escribía el código del error por consola. La persona entraba SIN su
 * membresía, no se le decía nada, la invitación se reintentaba en cada ingreso
 * y quien la invitó no veía nada en su bitácora.
 *
 * Se fuerza el fallo por el camino REAL —callback HTTP del API contra
 * PostgreSQL, con el mock OIDC y el `sub` de María del corpus— con un trigger
 * de prueba que rechaza la escritura de `membership` SÓLO en la organización
 * de esta prueba. Así falla el INSERT de verdad, dentro de la transacción de
 * la concesión, igual que falló con los triggers de la 0064 (#252).
 *
 * El mensaje del trigger lleva el correo de María (QA de #253, H3): si alguien
 * vuelve a volcar `err.message` al log, la aserción de «sin correo» cae.
 *
 * Cuatro casos, y hacen falta los cuatro:
 *  1. falla la concesión → entra igual, pero con `aviso=`, bitácora y log sin
 *     datos personales, y la invitación sigue viva;
 *  2. arreglado el fallo → el siguiente ingreso la aplica y NO avisa (sin esta
 *     mitad, un aviso puesto siempre pasaría la prueba 1);
 *  3. falla sólo la BITÁCORA de la concesión → la membresía se queda y no se
 *     avisa de algo que no pasó;
 *  4. no se puede ni leer si había invitaciones → aviso DISTINTO, que no afirma
 *     que las hubiera (QA de #253, H1: antes decía «tu invitación no se aplicó»
 *     también a quien no tenía ninguna).
 */
import "reflect-metadata";
import { escucharEnLoopback, HOST_DE_PRUEBA } from "../../pruebas/escuchar";
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import type { AddressInfo } from "node:net";
import { Pool } from "pg";
import { closePool } from "@vt/auth";
import { AppModule } from "../../app.module";
import { startOIDCMockServer } from "./oidc-mock.server";
import { MARIA_SUB } from "../../mocks/mock-corpus";
import { enOrganizacion } from "../../pruebas/en-organizacion";

const ORG = "00000000-0000-4000-8000-000000253001";
const CORREO_MARIA = "maria.fuentes@localhost"; // el que afirma el mock OIDC
const ROL = "gestor_institucional";
const CERROJO = 909253;

describe("#253: la invitación que no se aplica al entrar no queda en silencio", () => {
  let app: INestApplication;
  let baseUrl: string;
  let oidc: ReturnType<typeof startOIDCMockServer>;
  let migrador: Pool;
  let identidadMaria: string;
  const envBackup: Record<string, string | undefined> = {};

  const quitarTriggers = async () => {
    await migrador.query(`DROP TRIGGER IF EXISTS vt_prueba_253_rompe ON membership`);
    await migrador.query(`DROP TRIGGER IF EXISTS vt_prueba_253_rompe ON audit_event`);
    await migrador.query(`DROP FUNCTION IF EXISTS vt_prueba_253_rompe()`);
  };

  /** Un trigger que rechaza con SQLSTATE 23514, y sólo en ORG. */
  const romper = async (tabla: "membership" | "audit_event", condicionExtra = "") => {
    await migrador.query(`
      CREATE OR REPLACE FUNCTION vt_prueba_253_rompe() RETURNS trigger
      LANGUAGE plpgsql AS $$
      BEGIN
        -- El correo va en el mensaje A PROPÓSITO (QA de #253, H3): sin él, la
        -- aserción «el log no lleva el correo» no podía fallar nunca.
        RAISE EXCEPTION 'prueba 253: rechazo para ${CORREO_MARIA}' USING ERRCODE = '23514';
      END $$`);
    await migrador.query(`
      CREATE TRIGGER vt_prueba_253_rompe BEFORE INSERT OR UPDATE ON ${tabla}
      FOR EACH ROW WHEN (NEW.organization_id = '${ORG}'::uuid ${condicionExtra})
      EXECUTE FUNCTION vt_prueba_253_rompe()`);
  };

  const limpiar = async () => {
    await quitarTriggers();
    await migrador.query(`GRANT SELECT ON membership_pendiente TO vt_app_runtime`);
    const c = await migrador.connect();
    try {
      await c.query(`SELECT set_config('vt.organization_id', $1, false)`, [ORG]);
      await c.query(`DELETE FROM audit_event WHERE organization_id = $1`, [ORG]);
    } finally {
      await c.query(`SELECT set_config('vt.organization_id', '', false)`);
      c.release();
    }
    await migrador.query(`DELETE FROM membership_pendiente WHERE organization_id = $1`, [ORG]);
    await enOrganizacion(migrador, ORG, `DELETE FROM membership WHERE organization_id = $1`, [ORG]);
    await migrador.query(`DELETE FROM organization WHERE id = $1`, [ORG]);
  };

  const invitar = async (): Promise<string> => {
    const r = await migrador.query<{ id: string }>(
      `INSERT INTO membership_pendiente (organization_id, email, role, invitada_por)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [ORG, CORREO_MARIA, ROL, identidadMaria],
    );
    return r.rows[0]!.id;
  };

  const eventos = async (tipo: string) => {
    const c = await migrador.connect();
    try {
      await c.query(`SELECT set_config('vt.organization_id', $1, false)`, [ORG]);
      const r = await c.query<{ subject_type: string; subject_id: string; detail: unknown }>(
        `SELECT subject_type, subject_id, detail FROM audit_event
          WHERE organization_id = $1 AND event_type = $2`,
        [ORG, tipo],
      );
      return r.rows;
    } finally {
      await c.query(`SELECT set_config('vt.organization_id', '', false)`);
      c.release();
    }
  };

  // Desde 0075 (#263) leer membership exige una autoridad explícita, también
  // para vt_migrator (FORCE RLS, LEARN-040): se lee dentro de su organización.
  const membresiaEnOrg = async () =>
    (
      await enOrganizacion<{ status: string }>(
        migrador,
        ORG,
        `SELECT status FROM membership WHERE organization_id = $1 AND vt_identity_id = $2`,
        [ORG, identidadMaria],
      )
    ).rows;

  const invitacion = async (id: string) =>
    (
      await migrador.query<{ concedida_a: string | null }>(
        `SELECT concedida_a FROM membership_pendiente WHERE id = $1`,
        [id],
      )
    ).rows[0];

  /** Un ingreso entero de María por el mock OIDC; devuelve la respuesta del callback. */
  async function ingresar(): Promise<Response> {
    const login = await fetch(
      `${baseUrl}/api/v1/auth/login?login_hint=${encodeURIComponent(MARIA_SUB)}`,
      { redirect: "manual" },
    );
    const autorizar = login.headers.get("location")!;
    const respuesta = await fetch(autorizar, { redirect: "manual" });
    return fetch(respuesta.headers.get("location")!, { redirect: "manual" });
  }

  beforeAll(async () => {
    for (const k of ["AUTH0_DOMAIN", "OIDC_REDIRECT_URI", "AUTH0_CLIENT_ID", "AUTH0_CLIENT_SECRET"]) {
      envBackup[k] = process.env[k];
    }
    migrador = new Pool({ connectionString: process.env.DATABASE_MIGRATION_URL!, max: 1 });
    await migrador.query("SELECT pg_advisory_lock($1)", [CERROJO]);
    await limpiar();

    const r = await migrador.query<{ vt_identity_id: string }>(
      `SELECT vt_identity_id FROM authentication_identity WHERE subject = $1 OR provider || '|' || subject = $1`,
      [MARIA_SUB],
    );
    expect(r.rowCount, "María no está en el corpus sembrado").toBe(1);
    identidadMaria = r.rows[0]!.vt_identity_id;
    await migrador.query(
      `INSERT INTO organization (id, legal_name, kind) VALUES ($1, 'Prueba 253 Organizacion', 'universidad')`,
      [ORG],
    );

    oidc = startOIDCMockServer(0, HOST_DE_PRUEBA);
    if (!oidc.listening) {
      await new Promise<void>((resolve, reject) => {
        oidc.once("listening", () => resolve());
        oidc.once("error", reject);
      });
    }
    process.env.AUTH0_DOMAIN = `http://127.0.0.1:${(oidc.address() as AddressInfo).port}`;
    process.env.AUTH0_CLIENT_ID = "vt-local-dev";
    process.env.AUTH0_CLIENT_SECRET = "vt-local-dev-secret";

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    baseUrl = await escucharEnLoopback(app);
    process.env.OIDC_REDIRECT_URI = `${baseUrl}/api/v1/auth/callback`;
  });

  afterAll(async () => {
    try {
      await limpiar();
    } finally {
      await app?.close();
      if (oidc) await new Promise<void>((resolve) => oidc.close(() => resolve()));
      await migrador.query("SELECT pg_advisory_unlock($1)", [CERROJO]);
      await migrador.end();
      await closePool();
      for (const [k, v] of Object.entries(envBackup)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });

  it("si la concesión falla, entra igual, pero con aviso, bitácora y log sin datos personales", async () => {
    const invitacionId = await invitar();
    await romper("membership");
    const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let respuesta: Response;
    try {
      respuesta = await ingresar();
    } finally {
      await quitarTriggers();
    }
    const log = consola.mock.calls.map((c) => c.map(String).join(" ")).join("\n");
    consola.mockRestore();

    // Entra: no se bloquea a nadie por un paso secundario.
    expect(respuesta.status).toBe(302);
    expect(respuesta.headers.get("set-cookie") ?? "").toMatch(/vt_sid=[^;]/);
    const destino = new URL(respuesta.headers.get("location")!);
    expect(destino.searchParams.get("reason")).toBeNull();
    // Pero la pantalla sabe qué pasó.
    expect(destino.searchParams.get("aviso")).toBe("VT_INVITATION_NOT_APPLIED");

    // La invitación sigue viva (se reintenta) y no hay membresía a medias.
    expect((await invitacion(invitacionId))?.concedida_a).toBeNull();
    expect(await membresiaEnOrg()).toHaveLength(0);

    // Constancia en la bitácora de LA organización que invitó: ids y códigos.
    const filas = await eventos("MembershipInvitationNotApplied");
    expect(filas).toHaveLength(1);
    expect(filas[0]!.subject_type).toBe("membership_pendiente");
    expect(filas[0]!.subject_id).toBe(invitacionId);
    expect(filas[0]!.detail).toMatchObject({
      organizationId: ORG,
      targetIdentityId: identidadMaria,
      role: ROL,
      code: "23514",
      outcomeCode: "VT_INVITATION_NOT_APPLIED",
    });
    expect(JSON.stringify(filas[0]!.detail)).not.toContain(CORREO_MARIA);

    // Y el log dice el código, nunca el correo.
    expect(log).toContain("23514");
    expect(log).not.toContain(CORREO_MARIA);
  });

  it("arreglado el fallo, el siguiente ingreso la aplica y no avisa", async () => {
    // Sigue viva desde la prueba anterior; si no, la de arriba no probó nada.
    const viva = await migrador.query<{ id: string }>(
      `SELECT id FROM membership_pendiente WHERE organization_id = $1 AND concedida_a IS NULL`,
      [ORG],
    );
    expect(viva.rowCount).toBe(1);

    const respuesta = await ingresar();
    expect(respuesta.status).toBe(302);
    const destino = new URL(respuesta.headers.get("location")!);
    expect(destino.searchParams.get("aviso")).toBeNull();
    expect(destino.searchParams.get("reason")).toBeNull();

    expect(await membresiaEnOrg()).toEqual([{ status: "active" }]);
    expect((await invitacion(viva.rows[0]!.id))?.concedida_a).toBe(identidadMaria);
    expect(await eventos("MembershipGrantedByInvitation")).toHaveLength(1);
    // El intento fallido de antes sigue ahí; éste no añade otro.
    expect(await eventos("MembershipInvitationNotApplied")).toHaveLength(1);
  });

  it("si sólo falla la bitácora de la concesión, la membresía se queda y no se avisa", async () => {
    await enOrganizacion(migrador, ORG, `DELETE FROM membership WHERE organization_id = $1`, [ORG]);
    await invitar();
    await romper("audit_event", "AND NEW.event_type = 'MembershipGrantedByInvitation'");
    const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let respuesta: Response;
    try {
      respuesta = await ingresar();
    } finally {
      await quitarTriggers();
    }
    const log = consola.mock.calls.map((c) => c.map(String).join(" ")).join("\n");
    consola.mockRestore();

    expect(respuesta.status).toBe(302);
    expect(new URL(respuesta.headers.get("location")!).searchParams.get("aviso")).toBeNull();
    expect(await membresiaEnOrg()).toEqual([{ status: "active" }]);
    // No en silencio: queda en el log.
    expect(log).toContain("MembershipGrantedByInvitation");
    expect(log).toContain("23514");
    // El mensaje del trigger SÍ lleva el correo: esto cae si se vuelca err.message.
    expect(log).not.toContain(CORREO_MARIA);
  });

  it("si ni siquiera se pueden leer las invitaciones, avisa que no se pudo comprobar", async () => {
    await enOrganizacion(migrador, ORG, `DELETE FROM membership WHERE organization_id = $1`, [ORG]);
    await migrador.query(`DELETE FROM membership_pendiente WHERE organization_id = $1`, [ORG]);
    const antes = (await eventos("MembershipInvitationNotApplied")).length;
    // Sin SELECT falla la concesión (su SELECT ... FOR UPDATE) y falla también
    // la lectura que decide el aviso: el caso «no se pudo saber».
    await migrador.query(`REVOKE SELECT ON membership_pendiente FROM vt_app_runtime`);
    const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let respuesta: Response;
    try {
      respuesta = await ingresar();
    } finally {
      await migrador.query(`GRANT SELECT ON membership_pendiente TO vt_app_runtime`);
    }
    const log = consola.mock.calls.map((c) => c.map(String).join(" ")).join("\n");
    consola.mockRestore();

    expect(respuesta.status).toBe(302);
    expect(respuesta.headers.get("set-cookie") ?? "").toMatch(/vt_sid=[^;]/);
    const avisos = new URL(respuesta.headers.get("location")!).searchParams.getAll("aviso");
    // No afirma que hubiera una invitación: dice que no se pudo comprobar.
    expect(avisos).toEqual(["VT_INVITATION_UNCHECKED"]);
    expect(avisos).not.toContain("VT_INVITATION_NOT_APPLIED");
    // Sin invitación leída no hay organización a la que atribuir una fila.
    expect(await eventos("MembershipInvitationNotApplied")).toHaveLength(antes);
    expect(log).toContain("42501");
    expect(log).not.toContain(CORREO_MARIA);
  });
});
