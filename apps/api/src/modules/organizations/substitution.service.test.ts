/**
 * VT-M01-RF-009 (P0) — la sustitución, medida contra PostgreSQL de verdad.
 *
 * Y es VT-TST-SEC-OPER-001 (P0), «probar sustitución de Operador Regional y
 * revocación de permisos»: el registro de la línea base lo ata a VT-TST-P0-004,
 * que es la fila del backlog que estas pruebas ejecutan.
 *
 * `VT-US-0014` pide cinco cosas y `VT-TST-P0-004` las mide. Aquí están las
 * cinco, y cada una con su lado que debe fallar. Va contra la base y no contra
 * un `tx` de mentira a propósito: tres de los cinco criterios los impone el
 * motor —las dos claves foráneas compuestas del puesto, y la proyección de la
 * sesión— y un doble no los ejerce.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { withTx, SessionService, getPool, closePool } from "@vt/auth";
import type { RequestContext } from "@vt/contracts";
import { sustituirOperador, listarSustituciones } from "./substitution.service";
import { sessionStore } from "../../auth/session.store";
import { hashHex } from "../../auth/pkce";
import { ORG_UNACH } from "../../mocks/mock-corpus";
import { migradorConTenant, type MigradorConTenant } from "../../pruebas/migrador-con-tenant";

const P = (n: string) => `00000000-0000-4000-8000-0000000009${n}`;
const PERSONA_SALIENTE = P("01");
const IDENT_SALIENTE = P("02");
const MEMB_SALIENTE = P("03");
const PERSONA_SUCESORA = P("04");
const IDENT_SUCESORA = P("05");
const PERSONA_AJENA = P("06");
const IDENT_AJENA = P("07");
const MEMB_OTRO_ROL = P("08");

// #333 (0085): el puesto que se traspasa es el de la UnACh, una universidad:
// gestor_institucional. Antes era gestor_regional, que ahí ya no se da.
const ROL = "gestor_institucional";
const ctx = {
  identityId: IDENT_AJENA,
  organizationId: ORG_UNACH,
  correlationId: "sustitucion-test",
} as unknown as RequestContext;

/**
 * Sembrar y limpiar van por el MIGRADOR, no por el pool de la aplicación.
 *
 * `vt_app_runtime` no tiene DELETE sobre `membership_substitution` —una
 * sustitución es historia, no se borra— y el primer intento de limpiar así
 * murió con «permission denied», que es el GRANT haciendo su trabajo. Lo que
 * mide la prueba sí corre por el camino de la aplicación: `withTx`.
 */
let migrador: MigradorConTenant;
// Sin inquilino ni identidad. Desde la 0075 (#263) NO sirve para leer
// `membership`: las comprobaciones de estado van por `migrador.query`, con el
// inquilino de la UnACh, que es donde vive la membresía saliente.
const sql = (texto: string, params: unknown[] = []) => getPool().query(texto, params);
const sessionService = new SessionService();
const sids: string[] = [];

async function sembrar() {
  for (const [persona, ident, nombre] of [
    [PERSONA_SALIENTE, IDENT_SALIENTE, "Operadora Saliente"],
    [PERSONA_SUCESORA, IDENT_SUCESORA, "Operadora Sucesora"],
    [PERSONA_AJENA, IDENT_AJENA, "Quien Ejecuta"],
  ] as const) {
    await sql(`INSERT INTO person (id, full_name) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING`, [
      persona,
      nombre,
    ]);
    await sql(`INSERT INTO vt_identity (id, person_id) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING`, [
      ident,
      persona,
    ]);
  }
  // Con el inquilino de UnACh: desde 0073 (#254) membership se escribe sólo en
  // la organización del contexto, y `sql` va por el pool del runtime sin él.
  await migrador.comoOrg(
    ORG_UNACH,
    `INSERT INTO membership (id, vt_identity_id, organization_id, role, status)
     VALUES ($1, $2, $3, $4, 'active')
     ON CONFLICT (id) DO UPDATE SET status = 'active', valid_until = NULL`,
    [MEMB_SALIENTE, IDENT_SALIENTE, ORG_UNACH, ROL],
  );
}

/** F1: el correo del saliente, y la invitación viva a su puesto. */
const CORREO_SALIENTE = "saliente-f1@sustitucion-prueba.invalid";

async function limpiar() {
  await migrador.sinTenant(`DELETE FROM membership_pendiente WHERE lower(email) = $1`, [
    CORREO_SALIENTE,
  ]);
  await migrador.sinTenant(`DELETE FROM authentication_identity WHERE vt_identity_id = $1`, [
    IDENT_SALIENTE,
  ]);
  await migrador.query(`DELETE FROM membership_substitution WHERE reason LIKE 'prueba%'`);
  await migrador.sinTenant(`DELETE FROM role_grant WHERE vt_identity_id = ANY($1::uuid[])`, [
    [IDENT_SALIENTE, IDENT_SUCESORA],
  ]);
  // Las sesiones apuntan a la membresía activa con clave foránea: sin soltar
  // ese puntero primero, el DELETE de abajo muere con
  // «violates foreign key constraint vt_session_active_membership_id_fkey».
  await migrador.sinTenant(
    `UPDATE vt_session SET active_membership_id = NULL, organization_id = NULL
      WHERE vt_identity_id = ANY($1::uuid[])`,
    [[IDENT_SALIENTE, IDENT_SUCESORA, IDENT_AJENA]],
  );
  // Una vez por organización (0073, #254): con `sinTenant` este DELETE borraba
  // cero filas en silencio.
  await migrador.enCadaOrganizacionDe(
    "vt_identity_id = ANY($1::uuid[])",
    [[IDENT_SALIENTE, IDENT_SUCESORA, IDENT_AJENA]],
    `DELETE FROM membership
      WHERE vt_identity_id = ANY($1::uuid[]) AND organization_id = vt_current_org()`,
  );
  if (sids.length > 0) {
    await sql(
      `UPDATE vt_session SET revoked_at = now(), revoked_reason = 'admin'
        WHERE sid_hash = ANY($1::text[])`,
      [sids.map(hashHex)],
    );
  }
}

beforeAll(async () => {
  migrador = migradorConTenant(ORG_UNACH, process.env.DATABASE_MIGRATION_URL!);
  await limpiar();
  await sembrar();
});

afterAll(async () => {
  await limpiar();
  // Las sesiones de esta prueba se BORRAN aquí, con el migrador. La aplicación
  // no puede —una sesión es evidencia y sólo se revoca— pero estas tres son
  // fixtures de una corrida, no evidencia de nada, y sus identidades no se
  // pueden borrar mientras existan.
  await migrador.sinTenant(`DELETE FROM vt_session WHERE vt_identity_id = ANY($1::uuid[])`, [
    [IDENT_SALIENTE, IDENT_SUCESORA, IDENT_AJENA],
  ]);
  await migrador.sinTenant(`DELETE FROM auth_event WHERE vt_identity_id = ANY($1::uuid[])`, [
    [IDENT_SALIENTE, IDENT_SUCESORA, IDENT_AJENA],
  ]);
  // Y los eventos de auditoría de ESTA corrida. Que haya que borrarlos para
  // poder borrar la identidad no es un estorbo: es el criterio 4 en persona
  // —`audit_event.actor_identity` es una clave foránea, así que borrar a alguien
  // borraría la historia de lo que hizo, y la base no deja—. La aplicación no
  // puede hacer esto: `vt_app_runtime` no tiene DELETE sobre la bitácora.
  await migrador.query(`DELETE FROM audit_event WHERE actor_identity = ANY($1::uuid[])`, [
    [IDENT_SALIENTE, IDENT_SUCESORA, IDENT_AJENA],
  ]);
  await migrador.sinTenant(`DELETE FROM vt_identity WHERE id = ANY($1::uuid[])`, [
    [IDENT_SALIENTE, IDENT_SUCESORA, IDENT_AJENA],
  ]);
  await migrador.sinTenant(`DELETE FROM person WHERE id = ANY($1::uuid[])`, [
    [PERSONA_SALIENTE, PERSONA_SUCESORA, PERSONA_AJENA],
  ]);
  await migrador.end();
  await closePool();
});

const sustituir = (input: Record<string, unknown>, membershipId = MEMB_SALIENTE) =>
  withTx((tx) => sustituirOperador(tx, ctx, membershipId, input));

describe("VT-US-0014 · lo que NO se puede hacer, que es lo que protege la continuidad", () => {
  it("sin motivo escrito no hay sustitución, y el saliente sigue en su puesto", async () => {
    for (const reason of ["", "   ", undefined]) {
      await expect(
        sustituir({ successorIdentityId: IDENT_SUCESORA, reason }),
        String(reason),
      ).rejects.toMatchObject({ code: "VT_VALIDATION_FAILED" });
    }
    const m = await migrador.query(`SELECT status FROM membership WHERE id = $1`, [MEMB_SALIENTE]);
    expect(m.rows[0].status, "se revocó al saliente sin llegar a designar sucesor").toBe("active");
  });

  it("sin sucesor designado tampoco, que es el criterio 1 por su lado malo", async () => {
    await expect(sustituir({ reason: "prueba sin sucesor" })).rejects.toMatchObject({
      code: "VT_VALIDATION_FAILED",
    });
    const m = await migrador.query(`SELECT status FROM membership WHERE id = $1`, [MEMB_SALIENTE]);
    expect(m.rows[0].status).toBe("active");
  });

  it("un sucesor que no existe deja al saliente intacto: nada a medias", async () => {
    await expect(
      sustituir({ successorIdentityId: P("99"), reason: "prueba fantasma" }),
    ).rejects.toMatchObject({ code: "VT_NOT_FOUND" });
    const m = await migrador.query(`SELECT status FROM membership WHERE id = $1`, [MEMB_SALIENTE]);
    expect(m.rows[0].status, "revocó al saliente designando a nadie").toBe("active");
  });

  it("nadie se sustituye a sí misma: eso es revocar con otro nombre", async () => {
    await expect(
      sustituir({ successorIdentityId: IDENT_SALIENTE, reason: "prueba espejo" }),
    ).rejects.toMatchObject({ code: "VT_CONFLICT" });
  });

  it("una membresía de otra organización es 404 y no 403 (B3 §33)", async () => {
    await migrador.comoOrg(
      "00000000-0000-4000-8000-000000000004",
      `INSERT INTO membership (id, vt_identity_id, organization_id, role, status)
       VALUES ($1, $2, $3, 'representante_empresarial', 'active')
       ON CONFLICT (id) DO NOTHING`,
      [MEMB_OTRO_ROL, IDENT_AJENA, "00000000-0000-4000-8000-000000000004"],
    );
    await expect(
      sustituir({ successorIdentityId: IDENT_SUCESORA, reason: "prueba ajena" }, MEMB_OTRO_ROL),
    ).rejects.toMatchObject({ code: "VT_NOT_FOUND" });
  });
});

describe("VT-US-0014 · el traspaso, y los cinco criterios a la vez", () => {
  it("cumple los cinco y no toca ni una línea de autoría", async () => {
    /*
     * Criterio 4, la foto de antes. La autoría del saliente NO puede moverse.
     *
     * Se cuenta con el MIGRADOR, que fija el tenant. Con el pool de la
     * aplicación y sin tenant, `audit_event` está bajo RLS y devuelve CERO
     * filas sin error: el aserto daba 0 antes y 0 después y no medía nada.
     * Se vio saboteando —atribuyendo el evento al saliente— y comprobando que
     * la prueba seguía verde.
     */
    const antesAutoria = await migrador.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM audit_event WHERE actor_identity = $1`,
      [IDENT_SALIENTE],
    );

    // Criterio 3, la sesión viva del saliente, abierta antes del traspaso.
    const sid = await sessionService.createSession(IDENT_SALIENTE);
    sids.push(sid);
    await sessionStore.fijarContexto(sid, {
      membershipId: MEMB_SALIENTE,
      organizationId: ORG_UNACH,
    });
    expect(
      (await sessionStore.obtener(sid))?.role,
      "el fixture no dio contexto: lo de abajo no mediría nada",
    ).toBe(ROL);

    /*
     * F1, la foto de antes: el saliente tiene correo y una invitación VIVA a su
     * mismo puesto. Sustituir lo revoca, y si la invitación sobreviviera, su
     * siguiente ingreso lo devolvería al puesto que acaba de traspasar.
     */
    await migrador.sinTenant(
      `INSERT INTO authentication_identity (vt_identity_id, provider, subject, email, email_verified)
       VALUES ($1, 'google-oauth2', 'prueba-f1-saliente', $2, true)`,
      [IDENT_SALIENTE, CORREO_SALIENTE],
    );
    await migrador.sinTenant(
      `INSERT INTO membership_pendiente (organization_id, email, role, invitada_por)
       VALUES ($1, $2, $3, $4)`,
      [ORG_UNACH, CORREO_SALIENTE, ROL, IDENT_AJENA],
    );

    const r = await sustituir({
      successorIdentityId: IDENT_SUCESORA,
      reason: "prueba de traspaso: se marcha al sector privado",
    });

    // F1 · la promesa vieja al puesto traspasado ya no existe.
    const promesa = await migrador.sinTenant<{ n: number }>(
      `SELECT count(*)::int AS n FROM membership_pendiente
        WHERE lower(email) = $1 AND concedida_a IS NULL`,
      [CORREO_SALIENTE],
    );
    expect(
      promesa.rows[0]!.n,
      "la invitación viva al puesto sobrevivió a la sustitución",
    ).toBe(0);

    // 1 y 2 · el sucesor ocupa el MISMO puesto, activo.
    expect(r.successor.role).toBe(ROL);
    expect(r.successor.organization_id).toBe(ORG_UNACH);
    expect(r.successor.status).toBe("active");
    expect(r.successor.vt_identity_id).toBe(IDENT_SUCESORA);

    // 3 · el saliente, fuera. Y su sesión viva deja de dar contexto EN EL ACTO.
    expect(r.outgoing.status).toBe("revoked");
    const sesion = await sessionStore.obtener(sid);
    expect(sesion, "revocó la sesión entera en vez de quitarle el contexto").not.toBeNull();
    expect(sesion!.membershipId, "el saliente conserva el contexto tras ser sustituido").toBeNull();
    expect(sesion!.role).toBeNull();

    // 4 · la autoría, intacta.
    const despuesAutoria = await migrador.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM audit_event WHERE actor_identity = $1`,
      [IDENT_SALIENTE],
    );
    expect(
      despuesAutoria.rows[0]!.n,
      "el evento de la sustitución se atribuyó a quien fue sustituido",
    ).toBe(antesAutoria.rows[0]!.n);

    // Y el acto SÍ quedó atribuido a quien lo ejecutó, que es la otra mitad.
    const delEjecutor = await migrador.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM audit_event
        WHERE actor_identity = $1 AND event_type = 'MembershipSubstituted'`,
      [IDENT_AJENA],
    );
    expect(delEjecutor.rows[0]!.n, "la sustitución no dejó evento de auditoría").toBe(1);

    // 5 · el acto, con motivo y con los dos puestos.
    const historial = await withTx((tx) => listarSustituciones(tx, ctx));
    const fila = historial.find((h) => h.id === r.substitution.id)!;
    expect(fila, "la sustitución no quedó registrada").toBeTruthy();
    expect(String(fila.reason)).toContain("sector privado");
    expect(fila.outgoing_membership_id).toBe(MEMB_SALIENTE);
    expect(fila.successor_membership_id).toBe(r.successor.id);
    expect(fila.performed_by).toBe(IDENT_AJENA);
  });

  it("un puesto ya traspasado no se traspasa dos veces", async () => {
    await expect(
      sustituir({ successorIdentityId: IDENT_AJENA, reason: "prueba repetida" }),
    ).rejects.toThrow();
  });
});
