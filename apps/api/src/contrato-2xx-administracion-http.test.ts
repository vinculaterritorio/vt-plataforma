/**
 * Tres operaciones de administración sin ningún 2xx medido (#312).
 *
 *   · `POST /admin/memberships/{id}/actions/replace` — sustituir a quien ocupa
 *     un puesto. El servicio tiene su suite (`substitution.service.test.ts`),
 *     pero por HTTP sólo se pedía con un cuerpo inválido: la respuesta que arma
 *     el controlador —siete campos con otros nombres que los de la fila— no se
 *     había comparado nunca con el contrato.
 *   · `GET /admin/memberships/substitutions` — el historial. El smoke lo leía
 *     vacío.
 *   · `PATCH /admin/organizations/{id}` — editar la ficha desde plataforma.
 *     Sólo se probaba que a quien no administra la plataforma se le niega.
 *
 * La sustitución necesita dos personas que no sean de nadie: se siembran aquí
 * con identificadores propios y se retiran al final. María no se toca.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { aislarPlatformAdmin } from "./pruebas/platform-admin-aislado";
import { enOrganizacion } from "./pruebas/en-organizacion";
import { escucharEnLoopback } from "./pruebas/escuchar";
import { exigir2xxConFilas } from "./pruebas/contrato-2xx";
import { MARIA_VT_IDENTITY, MEMBERSHIP_MARIA_UNACH, ORG_UNACH } from "./mocks/mock-corpus";

const SID_MARIA = "5f000000-0000-4000-8000-000000312d01";
const P = (n: string) => `a3120000-0000-4000-8000-0000000000${n}`;
const PERSONA_SALIENTE = P("01");
const IDENT_SALIENTE = P("02");
const MEMB_SALIENTE = P("03");
const PERSONA_SUCESORA = P("04");
const IDENT_SUCESORA = P("05");
const IDENTIDADES = [IDENT_SALIENTE, IDENT_SUCESORA];
/** El puesto que se traspasa. María administra membresías como gestora institucional. */
const ROL = "gestor_regional";
const MOTIVO = "Cambio de titular del puesto (prueba del contrato, #312).";

interface Sustitucion {
  substitutionId: string;
  role: string;
  reason: string;
  performedAt: string;
  outgoingMembershipId: string;
  successorMembershipId: string;
  grantsTransferred: number;
}

describe("#312 · contrato: 2xx al sustituir un puesto, leer el historial y editar una organización", () => {
  let app: INestApplication;
  let baseUrl: string;
  /*
   * UNA conexión, y no es un descuido: `aislarPlatformAdmin` toma un candado
   * de sesión (`pg_advisory_lock`) y hay que soltarlo por la MISMA conexión.
   * Con un pool de varias, el `unlock` saldría por otra y el candado quedaría
   * tomado hasta cerrar el proceso.
   */
  let migrador: Pool;
  let restaurarAdmins: (() => Promise<void>) | undefined;
  const organizaciones: string[] = [];

  const pedir = (ruta: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: {
        cookie: `vt_sid=${SID_MARIA}`,
        "content-type": "application/json",
        ...(init.headers ?? {}),
      },
    });

  /** Deja la base sin rastro de las dos personas de esta prueba. Idempotente. */
  async function retirarPersonas(): Promise<void> {
    // `membership_substitution` y `membership` llevan FORCE ROW LEVEL SECURITY:
    // sin el inquilino estos DELETE no dan error, borran cero filas.
    await enOrganizacion(
      migrador,
      ORG_UNACH,
      `DELETE FROM membership_substitution
        WHERE outgoing_membership_id IN
              (SELECT id FROM membership WHERE vt_identity_id = ANY($1::uuid[]))`,
      [IDENTIDADES],
    );
    await migrador.query(`DELETE FROM role_grant WHERE vt_identity_id = ANY($1::uuid[])`, [
      IDENTIDADES,
    ]);
    await enOrganizacion(
      migrador,
      ORG_UNACH,
      `DELETE FROM membership WHERE vt_identity_id = ANY($1::uuid[]) AND organization_id = $2`,
      [IDENTIDADES, ORG_UNACH],
    );
    await migrador.query(`DELETE FROM vt_identity WHERE id = ANY($1::uuid[])`, [IDENTIDADES]);
    await migrador.query(`DELETE FROM person WHERE id = ANY($1::uuid[])`, [
      [PERSONA_SALIENTE, PERSONA_SUCESORA],
    ]);
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    baseUrl = await escucharEnLoopback(app);

    await app.get(SessionService).registerFixture(SID_MARIA, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
    });

    migrador = new Pool({ connectionString: process.env.DATABASE_MIGRATION_URL!, max: 1 });
    // Editar una organización es de plataforma. María lo es SÓLO mientras dura
    // este fichero: la tabla se repone como estaba al terminar (#149).
    restaurarAdmins = await aislarPlatformAdmin(migrador, [MARIA_VT_IDENTITY]);

    // Por si una corrida anterior murió a medias.
    await retirarPersonas();
    // `person` y `vt_identity` son el plano de identidad global, sin RLS;
    // `membership` se escribe con el inquilino de su organización (0073, #254).
    for (const [persona, identidad, nombre] of [
      [PERSONA_SALIENTE, IDENT_SALIENTE, "Operadora Saliente (prueba)"],
      [PERSONA_SUCESORA, IDENT_SUCESORA, "Operadora Sucesora (prueba)"],
    ] as const) {
      await migrador.query(`INSERT INTO person (id, full_name) VALUES ($1, $2)`, [persona, nombre]);
      await migrador.query(`INSERT INTO vt_identity (id, person_id) VALUES ($1, $2)`, [
        identidad,
        persona,
      ]);
    }
    await enOrganizacion(
      migrador,
      ORG_UNACH,
      `INSERT INTO membership (id, vt_identity_id, organization_id, role, status)
       VALUES ($1, $2, $3, $4, 'active')`,
      [MEMB_SALIENTE, IDENT_SALIENTE, ORG_UNACH, ROL],
    );
  });

  afterAll(async () => {
    try {
      await retirarPersonas();
      for (const id of organizaciones) {
        // `audit_event` referencia la organización y lleva FORCE RLS: se borra
        // antes y con su inquilino, o el DELETE de la organización muere por
        // la clave foránea.
        await enOrganizacion(migrador, id, `DELETE FROM audit_event WHERE organization_id = $1`, [
          id,
        ]);
        await migrador.query(`DELETE FROM organization WHERE id = $1`, [id]);
      }
      const quedan = await migrador.query<{ n: number }>(
        `SELECT (SELECT count(*) FROM organization WHERE id = ANY($1::uuid[]))::int
              + (SELECT count(*) FROM vt_identity WHERE id = ANY($2::uuid[]))::int AS n`,
        [organizaciones, IDENTIDADES],
      );
      expect(quedan.rows[0]!.n, "la limpieza dejó organizaciones o identidades de prueba").toBe(0);
    } finally {
      try {
        await restaurarAdmins?.();
      } finally {
        await migrador.end();
        await app.close();
        await closePool();
      }
    }
  });

  let sustitucion: Sustitucion | undefined;

  it("sustituir un puesto devuelve el acto: quién sale, quién entra, el motivo y cuándo", async () => {
    sustitucion = await exigir2xxConFilas<Sustitucion>(
      "POST",
      "/admin/memberships/{id}/actions/replace",
      await pedir(`/admin/memberships/${MEMB_SALIENTE}/actions/replace`, {
        method: "POST",
        body: JSON.stringify({ successorIdentityId: IDENT_SUCESORA, reason: MOTIVO }),
      }),
      200,
    );
    expect(sustitucion.role).toBe(ROL);
    expect(sustitucion.reason).toBe(MOTIVO);
    expect(sustitucion.outgoingMembershipId).toBe(MEMB_SALIENTE);
    expect(sustitucion.successorMembershipId).not.toBe(MEMB_SALIENTE);
    expect(sustitucion.grantsTransferred, "no había permisos que traspasar").toBe(0);

    // Y ocurrió de verdad: el puesto no quedó vacío en ningún momento.
    const puestos = await enOrganizacion<{ id: string; status: string }>(
      migrador,
      ORG_UNACH,
      `SELECT id, status FROM membership WHERE vt_identity_id = ANY($1::uuid[])`,
      [IDENTIDADES],
    );
    const estado = Object.fromEntries(puestos.rows.map((m) => [m.id, m.status]));
    expect(estado[MEMB_SALIENTE]).toBe("revoked");
    expect(estado[sustitucion.successorMembershipId]).toBe("active");
  });

  it("el historial de sustituciones se lee con filas, y trae la que se acaba de hacer", async () => {
    expect(sustitucion, "depende de la sustitución de la prueba anterior").toBeTruthy();
    const historial = await exigir2xxConFilas<
      { id: string; role: string; reason: string; performedBy: string; outgoingMembershipId: string }[]
    >("GET", "/admin/memberships/substitutions", await pedir("/admin/memberships/substitutions"), 200);
    const fila = historial.find((s) => s.id === sustitucion!.substitutionId);
    expect(fila, "la sustitución recién hecha tiene que estar en el historial").toBeTruthy();
    expect(fila!.outgoingMembershipId).toBe(MEMB_SALIENTE);
    expect(fila!.reason).toBe(MOTIVO);
    expect(fila!.performedBy, "quien la ejecutó sale de la sesión").toBe(MARIA_VT_IDENTITY);
  });

  it("editar la ficha de una organización devuelve su resumen con lo que cambió", async () => {
    const alta = await pedir("/admin/organizations", {
      method: "POST",
      body: JSON.stringify({ legalName: "Cooperativa de prueba del contrato", kind: "empresa" }),
    });
    expect(alta.status, await alta.clone().text()).toBe(201);
    const { organizationId } = (await alta.json()) as { organizationId: string };
    organizaciones.push(organizationId);

    const editada = await exigir2xxConFilas<{
      organizationId: string;
      organizationName: string;
      kind: string;
    }>(
      "PATCH",
      "/admin/organizations/{id}",
      await pedir(`/admin/organizations/${organizationId}`, {
        method: "PATCH",
        body: JSON.stringify({
          legalName: "Cooperativa de prueba del contrato (editada)",
          kind: "operador",
          abbreviation: "CPC",
          description: null,
        }),
      }),
      200,
    );
    expect(editada.organizationId).toBe(organizationId);
    expect(editada.organizationName).toBe("Cooperativa de prueba del contrato (editada)");
    expect(editada.kind).toBe("operador");

    // Lo que no viaja en el resumen también se guardó.
    const ficha = await migrador.query<{ abbreviation: string | null }>(
      `SELECT abbreviation FROM organization WHERE id = $1`,
      [organizationId],
    );
    expect(ficha.rows[0]!.abbreviation).toBe("CPC");
  });
});
