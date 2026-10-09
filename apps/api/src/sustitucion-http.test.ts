/**
 * La sustitución de un puesto, por HTTP — VT-M01-RF-009 (#312).
 *
 * `modules/organizations/substitution.service.test.ts` mide el servicio contra
 * la base. Esto mide lo que el servicio no ve: la ruta, la política, la forma
 * de las dos respuestas y el corte entre organizaciones.
 *
 * Hasta el 05-10-2026 ninguna suite recibía un 200 de
 * `POST /admin/memberships/{id}/actions/replace`, y
 * `GET /admin/memberships/substitutions` sólo se pedía sin historial: respondía
 * `[]`, que no compara ni un ítem con el contrato. Aquí las dos responden con
 * su fila y la envoltura de `fetch` (`pruebas/contrato-en-fetch.ts`) las compara
 * con el esquema; lo que se afirma a mano es el efecto en la base.
 *
 * QUIÉN SUSTITUYE — #342 (L-196, decisión del dueño del 07-10-2026). Hasta
 * #342 sustituía la gestora de la organización. Ningún rol de organización lo
 * hace ya: María sustituye aquí porque administra la PLATAFORMA —se la sienta
 * en `platform_admin` en `beforeAll`— y tiene la UnACh como contexto. La
 * persona saliente, que es gestora institucional de la UnACh y no administra
 * la plataforma, ya no puede organizar su propio relevo: 403.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { aislarPlatformAdmin } from "./pruebas/platform-admin-aislado";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import {
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
  ORG_UNACH,
  ORG_AGRICOLA_LAS_VEGAS,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_RODRIGO_AGRICOLA,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

const SID_MARIA = "dddd1111-2222-4333-8444-555555531201";
const SID_RODRIGO = "dddd1111-2222-4333-8444-555555531202";
/** La persona saliente, con su puesto de gestora institucional de la UnACh como contexto. */
const SID_SALIENTE = "dddd1111-2222-4333-8444-555555531203";

/** Todo propio y con ids fijos: se limpia por ellos y no se toca el corpus. */
const P = (n: string) => `00000000-0000-4000-8000-0000003120${n}`;
const PERSONA_SALIENTE = P("01");
const IDENT_SALIENTE = P("02");
const MEMB_SALIENTE = P("03");
const PERSONA_SUCESORA = P("04");
const IDENT_SUCESORA = P("05");
const IDENTIDADES = [IDENT_SALIENTE, IDENT_SUCESORA];
const PERSONAS = [PERSONA_SALIENTE, PERSONA_SUCESORA];

// #333 (0085): el puesto que se traspasa es el de la UnACh, una universidad:
// gestor_institucional. Antes era representante_empresarial, que ahí ya no se da.
const ROL = "gestor_institucional";
const MOTIVO = "Prueba HTTP 312: relevo del puesto por término de contrato.";

interface Sustitucion {
  substitutionId: string;
  role: string;
  reason: string;
  performedAt: string;
  outgoingMembershipId: string;
  successorMembershipId: string;
  grantsTransferred: number;
}

describe("sustitución de un puesto (HTTP)", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  /** Una sola conexión: el candado de `platform_admin` es de sesión (#149). */
  let candado: Pool;
  let restaurarAdmins: (() => Promise<void>) | undefined;

  const sustituir = (sid: string, membershipId: string, cuerpo: unknown) =>
    fetch(`${baseUrl}/api/v1/admin/memberships/${membershipId}/actions/replace`, {
      method: "POST",
      headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json" },
      body: JSON.stringify(cuerpo),
    });

  const historial = (sid: string) =>
    fetch(`${baseUrl}/api/v1/admin/memberships/substitutions`, {
      headers: { cookie: `vt_sid=${sid}` },
    });

  /** Cuántas filas de esta suite hay en la base, sumando todas las organizaciones. */
  const residuo = async (): Promise<number> => {
    // `membership`, `membership_substitution` y `audit_event` llevan RLS forzada:
    // se pregunta a cada organización con su inquilino.
    const conInquilino = await migrador.leerEnCadaOrganizacion<{ n: number }>(
      `SELECT (SELECT count(*) FROM membership
                WHERE vt_identity_id = ANY($1::uuid[]) AND organization_id = vt_current_org())::int
            + (SELECT count(*) FROM membership_substitution WHERE reason = $2)::int
            + (SELECT count(*) FROM audit_event
                WHERE event_type = 'MembershipSubstituted' AND subject_id = $3)::int AS n`,
      [IDENTIDADES, MOTIVO, MEMB_SALIENTE],
    );
    const sinInquilino = await migrador.sinTenant<{ n: number }>(
      `SELECT (SELECT count(*) FROM vt_identity WHERE id = ANY($1::uuid[]))::int
            + (SELECT count(*) FROM person WHERE id = ANY($2::uuid[]))::int AS n`,
      [IDENTIDADES, PERSONAS],
    );
    return conInquilino.reduce((suma, fila) => suma + fila.n, 0) + sinInquilino.rows[0]!.n;
  };

  /*
   * Con el inquilino de UnACh, que es donde vive todo lo sembrado. Un DELETE
   * sin él sobre una tabla con FORCE ROW LEVEL SECURITY borra CERO filas y no
   * da error (ver `limpiar` en cobertura-http.test.ts): por eso el `afterAll`
   * cuenta lo que quedó con `residuo()`.
   */
  const limpiar = async () => {
    // La sesión de la saliente apunta a su membresía: va antes que ella.
    await migrador.sinTenant(`DELETE FROM vt_session WHERE vt_identity_id = ANY($1::uuid[])`, [IDENTIDADES]);
    await migrador.sinTenant(`DELETE FROM rate_limit_counter WHERE subject = ANY($1::text[])`, [IDENTIDADES]);
    await migrador.query(
      `DELETE FROM audit_event WHERE event_type = 'MembershipSubstituted' AND subject_id = $1`,
      [MEMB_SALIENTE],
    );
    await migrador.query(`DELETE FROM membership_substitution WHERE reason = $1`, [MOTIVO]);
    await migrador.sinTenant(`DELETE FROM role_grant WHERE vt_identity_id = ANY($1::uuid[])`, [
      IDENTIDADES,
    ]);
    await migrador.enCadaOrganizacionDe(
      "vt_identity_id = ANY($1::uuid[])",
      [IDENTIDADES],
      `DELETE FROM membership
        WHERE vt_identity_id = ANY($1::uuid[]) AND organization_id = vt_current_org()`,
    );
    await migrador.sinTenant(`DELETE FROM vt_identity WHERE id = ANY($1::uuid[])`, [IDENTIDADES]);
    await migrador.sinTenant(`DELETE FROM person WHERE id = ANY($1::uuid[])`, [PERSONAS]);
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    migrador = migradorConTenant(ORG_UNACH, process.env.DATABASE_MIGRATION_URL!);
    // Lo que una corrida cortada a la mitad haya dejado.
    await limpiar();

    for (const [persona, identidad, nombre] of [
      [PERSONA_SALIENTE, IDENT_SALIENTE, "Prueba 312 Saliente"],
      [PERSONA_SUCESORA, IDENT_SUCESORA, "Prueba 312 Sucesora"],
    ] as const) {
      await migrador.sinTenant(`INSERT INTO person (id, full_name) VALUES ($1, $2)`, [persona, nombre]);
      await migrador.sinTenant(`INSERT INTO vt_identity (id, person_id) VALUES ($1, $2)`, [
        identidad,
        persona,
      ]);
    }
    await migrador.query(
      `INSERT INTO membership (id, vt_identity_id, organization_id, role, status)
       VALUES ($1, $2, $3, $4, 'active')`,
      [MEMB_SALIENTE, IDENT_SALIENTE, ORG_UNACH, ROL],
    );

    // #342: administra la plataforma María, y sólo ella.
    candado = new Pool({ connectionString: process.env.DATABASE_MIGRATION_URL!, max: 1 });
    restaurarAdmins = await aislarPlatformAdmin(candado, [MARIA_VT_IDENTITY]);

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_MARIA, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
      role: "gestor_institucional",
    });
    await svc.registerFixture(SID_RODRIGO, {
      identityId: RODRIGO_VT_IDENTITY,
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });
    await svc.registerFixture(SID_SALIENTE, {
      identityId: IDENT_SALIENTE,
      organizationId: ORG_UNACH,
      membershipId: MEMB_SALIENTE,
      role: ROL,
    });
  });

  afterAll(async () => {
    try {
      await limpiar();
      expect(await residuo(), "la limpieza dejó filas de esta suite").toBe(0);
    } finally {
      try {
        await restaurarAdmins?.();
      } finally {
        await candado?.end();
        await migrador.end();
        await app.close();
        await closePool();
      }
    }
  });

  /*
   * #342 (L-196). No sustituye el representante —como antes— ni la gestora
   * institucional de la MISMA organización, que hasta #342 sí podía y aquí
   * intenta organizar su propio relevo. Su petición es válida: con permiso, se
   * haría (es el 200 de más abajo, con la sesión de plataforma).
   */
  it("quien no administra la plataforma no sustituye: 403, tampoco la gestora de esa organización, y el puesto sigue ocupado", async () => {
    for (const sid of [SID_RODRIGO, SID_SALIENTE]) {
      const res = await sustituir(sid, MEMB_SALIENTE, {
        successorIdentityId: IDENT_SUCESORA,
        reason: MOTIVO,
      });
      expect(res.status).toBe(403);
      expect(((await res.json()) as { error: { code: string; message: string } }).error).toMatchObject({
        code: "VT_AUTH_FORBIDDEN",
        message:
          "Las membresías de una organización las administra la administración de la plataforma, " +
          "no la propia organización. Si hay que dar, cambiar o retirar un acceso, " +
          "pídeselo a quien administra la plataforma.",
      });
      // El historial de sustituciones tampoco es suyo.
      expect((await historial(sid)).status).toBe(403);
    }
    const m = await migrador.query(`SELECT status FROM membership WHERE id = $1`, [MEMB_SALIENTE]);
    expect(m.rows[0].status).toBe("active");
    const sucesora = await migrador.leerEnCadaOrganizacion(
      `SELECT 1 FROM membership WHERE vt_identity_id = $1 AND organization_id = vt_current_org()`,
      [IDENT_SUCESORA],
    );
    expect(sucesora, "el 403 no puede haber dado un puesto a nadie").toHaveLength(0);
  });

  it("el puesto de OTRA organización es 404, el mismo que uno que no existe, y no lo toca", async () => {
    const ajeno = await sustituir(SID_MARIA, MEMBERSHIP_RODRIGO_AGRICOLA, {
      successorIdentityId: IDENT_SUCESORA,
      reason: MOTIVO,
    });
    const inexistente = await sustituir(SID_MARIA, P("ff"), {
      successorIdentityId: IDENT_SUCESORA,
      reason: MOTIVO,
    });
    expect(ajeno.status).toBe(404);
    expect(inexistente.status).toBe(404);
    const cuerpoAjeno = (await ajeno.json()) as { error: { code: string; message: string } };
    const cuerpoInexistente = (await inexistente.json()) as { error: { code: string; message: string } };
    expect(cuerpoAjeno.error.code).toBe("VT_NOT_FOUND");
    expect(cuerpoAjeno.error.message, "distinguirlos diría que ahí hay un puesto").toBe(
      cuerpoInexistente.error.message,
    );

    const rodrigo = await migrador.comoOrg(
      ORG_AGRICOLA_LAS_VEGAS,
      `SELECT status FROM membership WHERE id = $1`,
      [MEMBERSHIP_RODRIGO_AGRICOLA],
    );
    expect(rodrigo.rows[0].status).toBe("active");
    const sucesora = await migrador.leerEnCadaOrganizacion(
      `SELECT 1 FROM membership WHERE vt_identity_id = $1 AND organization_id = vt_current_org()`,
      [IDENT_SUCESORA],
    );
    expect(sucesora, "el 404 no puede haber dado un puesto a nadie").toHaveLength(0);
  });

  it("sin motivo o sin sucesor es 400, y nada cambia", async () => {
    expect((await sustituir(SID_MARIA, MEMB_SALIENTE, { successorIdentityId: IDENT_SUCESORA })).status).toBe(400);
    expect((await sustituir(SID_MARIA, MEMB_SALIENTE, { reason: MOTIVO })).status).toBe(400);
    const m = await migrador.query(`SELECT status FROM membership WHERE id = $1`, [MEMB_SALIENTE]);
    expect(m.rows[0].status).toBe("active");
  });

  let hecha: Sustitucion;

  it("sustituye: 200 con el acto, el sucesor queda activo en el mismo rol y el saliente revocado", async () => {
    const res = await sustituir(SID_MARIA, MEMB_SALIENTE, {
      successorIdentityId: IDENT_SUCESORA,
      reason: MOTIVO,
    });
    expect(res.status, await res.clone().text()).toBe(200);
    hecha = (await res.json()) as Sustitucion;
    expect(hecha).toMatchObject({
      role: ROL,
      reason: MOTIVO,
      outgoingMembershipId: MEMB_SALIENTE,
      grantsTransferred: 0,
    });

    const puestos = await migrador.query<{ id: string; vt_identity_id: string; role: string; status: string }>(
      `SELECT id, vt_identity_id, role, status FROM membership
        WHERE vt_identity_id = ANY($1::uuid[]) ORDER BY vt_identity_id`,
      [IDENTIDADES],
    );
    expect(puestos.rows).toEqual([
      { id: MEMB_SALIENTE, vt_identity_id: IDENT_SALIENTE, role: ROL, status: "revoked" },
      { id: hecha.successorMembershipId, vt_identity_id: IDENT_SUCESORA, role: ROL, status: "active" },
    ]);

    // Deja constancia, con identificadores y sin el motivo: es texto de una persona.
    const eventos = await migrador.query<{ actor_identity: string; detail: unknown }>(
      `SELECT actor_identity, detail FROM audit_event
        WHERE event_type = 'MembershipSubstituted' AND subject_id = $1`,
      [MEMB_SALIENTE],
    );
    expect(eventos.rowCount).toBe(1);
    expect(eventos.rows[0]!.actor_identity, "quien sustituye sale de la sesión").toBe(MARIA_VT_IDENTITY);
    expect(JSON.stringify(eventos.rows[0]!.detail)).not.toContain("término de contrato");
  });

  it("y el historial la trae, con quién la hizo; desde otra organización no se ve", async () => {
    const res = await historial(SID_MARIA);
    expect(res.status).toBe(200);
    const filas = (await res.json()) as {
      id: string;
      reason: string;
      performedAt: string;
      outgoingMembershipId: string;
      successorMembershipId: string;
      performedBy: string;
    }[];
    const mia = filas.find((f) => f.id === hecha.substitutionId);
    expect(mia, "la sustitución recién hecha no aparece en el historial").toBeDefined();
    expect(mia).toMatchObject({
      reason: MOTIVO,
      outgoingMembershipId: MEMB_SALIENTE,
      successorMembershipId: hecha.successorMembershipId,
      performedBy: MARIA_VT_IDENTITY,
    });
    expect(mia!.performedAt, "la misma fecha en las dos respuestas").toBe(hecha.performedAt);

    // Rodrigo no administra: 403. Y la fila no existe para su organización.
    expect((await historial(SID_RODRIGO)).status).toBe(403);
    const desdeAgricola = await migrador.comoOrg(
      ORG_AGRICOLA_LAS_VEGAS,
      `SELECT 1 FROM membership_substitution WHERE id = $1`,
      [hecha.substitutionId],
    );
    expect(desdeAgricola.rowCount, "la RLS tiene que ocultarla a otra organización").toBe(0);
  });

  it("un puesto ya revocado no se sustituye otra vez: 409", async () => {
    const res = await sustituir(SID_MARIA, MEMB_SALIENTE, {
      successorIdentityId: IDENT_SUCESORA,
      reason: MOTIVO,
    });
    expect(res.status).toBe(409);
    const historia = await migrador.query(
      `SELECT count(*)::int AS n FROM membership_substitution WHERE reason = $1`,
      [MOTIVO],
    );
    expect(historia.rows[0].n).toBe(1);
  });
});
