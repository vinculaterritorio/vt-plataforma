/**
 * Las invitaciones por correo, por HTTP — VT-M01-RF-007.
 *
 * Aquí no se mide que «funcione»: se miden los cortes que la BASE NO PUEDE poner,
 * porque para ponerlos hay que saber QUIÉN está pidiendo la operación.
 *
 *  1. **Que alguien se invite a sí mismo.** La regla «no puedes otorgarte
 *     membresías a ti mismo» ya existe en el alta directa. Sin este corte se
 *     esquivaría por la puerta de al lado: invitarse al propio correo y volver a
 *     entrar. Una regla que se cumple en una ruta y no en la otra no es una regla.
 *
 *  2. **Que una organización toque las invitaciones de otra.** El 404 tiene que ser
 *     el MISMO que el de «no existe»: distinguirlos le diría a quien pregunta que
 *     ahí hay algo suyo que no puede tocar.
 *
 *  3. **Que invite quien no administra.** 403, con el mismo guardia que el resto.
 *
 * Y los dos lados de cada uno: el que debe pasar y el que debe fallar.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import {
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
  ORG_UNACH,
  ORG_AGRICOLA_LAS_VEGAS,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_RODRIGO_AGRICOLA,
} from "./mocks/mock-corpus";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

const SID_MARIA = "dddd1111-2222-4333-8444-5555555500b1";
const SID_RODRIGO = "dddd1111-2222-4333-8444-5555555500b2";

/** Un sufijo propio: se limpia por él y no se toca nada del corpus. */
const MARCA = "@invitacion-prueba.invalid";
const CORREO_DE_MARIA = "maria-0060" + MARCA;

describe("invitaciones por correo (HTTP)", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: Pool;

  const invitar = (sid: string, body: unknown) =>
    fetch(`${baseUrl}/api/v1/admin/memberships/invitations`, {
      method: "POST",
      headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    });

  const listar = (sid: string) =>
    fetch(`${baseUrl}/api/v1/admin/memberships/invitations`, {
      headers: { cookie: `vt_sid=${sid}` },
    });

  const retirar = (sid: string, id: string) =>
    fetch(`${baseUrl}/api/v1/admin/memberships/invitations/${id}`, {
      method: "DELETE",
      headers: { cookie: `vt_sid=${sid}` },
    });

  /*
   * `audit_event` lleva FORCE ROW LEVEL SECURITY y eso le aplica TAMBIÉN a
   * `vt_migrator` (ADR-043): sin fijar el inquilino, el DELETE borra CERO filas
   * en silencio y el fallo aparece después, disfrazado de otra cosa.
   */
  const borrarEventosDe = async (orgId: string) => {
    const c = await migrador.connect();
    try {
      await c.query(`SELECT set_config('vt.organization_id', $1, false)`, [orgId]);
      await c.query(
        `DELETE FROM audit_event
          WHERE organization_id = $1
            AND event_type IN ('MembershipInvited', 'MembershipInvitationWithdrawn')`,
        [orgId],
      );
    } finally {
      c.release();
    }
  };

  const limpiar = async () => {
    await borrarEventosDe(ORG_UNACH);
    await borrarEventosDe(ORG_AGRICOLA_LAS_VEGAS);
    await migrador.query(`DELETE FROM membership_pendiente WHERE email LIKE $1`, [`%${MARCA}`]);
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await app.listen(0);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    migrador = new Pool({ connectionString: URL_MIGRADOR, max: 1 });

    /*
     * María no trae correo en el corpus, y sin correo el corte de auto-invitación
     * no se puede EJERCITAR: pasaría por no coincidir nada, que es verde por el
     * motivo equivocado. Se le pone uno y se le quita al final.
     */
    await migrador.query(
      `UPDATE authentication_identity SET email = $2
        WHERE vt_identity_id = $1 AND provider = 'google-oauth2'`,
      [MARIA_VT_IDENTITY, CORREO_DE_MARIA],
    );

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
    await limpiar();
  });

  afterAll(async () => {
    try {
      await limpiar();
      await migrador.query(
        `UPDATE authentication_identity SET email = NULL
          WHERE vt_identity_id = $1 AND provider = 'google-oauth2'`,
        [MARIA_VT_IDENTITY],
      );
      // El oráculo de la limpieza: si quedara algo, la siguiente corrida mentiría.
      const resto = await migrador.query<{ n: string }>(
        `SELECT count(*)::text AS n FROM membership_pendiente WHERE email LIKE $1`,
        [`%${MARCA}`],
      );
      expect(resto.rows[0]!.n).toBe("0");
    } finally {
      await migrador.end();
      await app.close();
      await closePool();
    }
  });

  it("quien no administra no invita: 403", async () => {
    const r = await invitar(SID_RODRIGO, {
      email: "quien-sea" + MARCA,
      role: "representante_empresarial",
    });
    expect(r.status).toBe(403);
  });

  it("invita, y la invitacion aparece en la lista de SU organizacion", async () => {
    const r = await invitar(SID_MARIA, {
      email: "nueva" + MARCA,
      role: "representante_empresarial",
    });
    expect(r.status).toBe(201);
    const creada = (await r.json()) as { id: string; email: string; organizationId: string };
    expect(creada.email).toBe("nueva" + MARCA);
    expect(creada.organizationId).toBe(ORG_UNACH);

    const lista = (await (await listar(SID_MARIA)).json()) as { id: string }[];
    expect(lista.some((i) => i.id === creada.id)).toBe(true);

    // Y dejó constancia: la invitación es una promesa de acceso.
    const c = await migrador.connect();
    try {
      await c.query(`SELECT set_config('vt.organization_id', $1, false)`, [ORG_UNACH]);
      const ev = await c.query(
        `SELECT detail FROM audit_event
          WHERE event_type = 'MembershipInvited' AND subject_id = $1`,
        [creada.id],
      );
      expect(ev.rowCount).toBe(1);
      // El correo NO está en la bitácora: es dato personal y vive en su columna.
      expect(JSON.stringify(ev.rows[0].detail)).not.toContain(MARCA);
    } finally {
      c.release();
    }
  });

  it("la misma invitacion viva dos veces: 409", async () => {
    const r = await invitar(SID_MARIA, {
      email: "NUEVA" + MARCA.toUpperCase(),
      role: "representante_empresarial",
    });
    expect(r.status).toBe(409);
  });

  it("nadie se invita a si mismo: 409", async () => {
    const r = await invitar(SID_MARIA, {
      email: CORREO_DE_MARIA,
      role: "gestor_institucional",
    });
    expect(r.status).toBe(409);
    const hay = await migrador.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM membership_pendiente WHERE lower(email) = $1`,
      [CORREO_DE_MARIA],
    );
    expect(hay.rows[0]!.n).toBe("0");
  });

  it("un rol inventado y un correo sin forma: 400 los dos", async () => {
    expect((await invitar(SID_MARIA, { email: "x" + MARCA, role: "gore" })).status).toBe(400);
    expect(
      (await invitar(SID_MARIA, { email: "sin-arroba", role: "gestor_regional" })).status,
    ).toBe(400);
  });

  it("una invitacion de OTRA organizacion no se puede retirar: 404, el mismo que no existe", async () => {
    const ajena = await migrador.query<{ id: string }>(
      `INSERT INTO membership_pendiente (organization_id, email, role, invitada_por)
       VALUES ($1, $2, 'representante_empresarial', $3) RETURNING id`,
      [ORG_AGRICOLA_LAS_VEGAS, "ajena" + MARCA, RODRIGO_VT_IDENTITY],
    );
    const idAjena = ajena.rows[0]!.id;

    expect((await retirar(SID_MARIA, idAjena)).status).toBe(404);
    expect((await retirar(SID_MARIA, "00000000-0000-4000-8000-0000000000ff")).status).toBe(404);

    // Y sigue ahí: el 404 no fue un borrado silencioso.
    const sigue = await migrador.query(`SELECT 1 FROM membership_pendiente WHERE id = $1`, [
      idAjena,
    ]);
    expect(sigue.rowCount).toBe(1);
  });

  it("retira la suya, y desaparece de la lista", async () => {
    const lista = (await (await listar(SID_MARIA)).json()) as { id: string; email: string }[];
    const mia = lista.find((i) => i.email === "nueva" + MARCA)!;
    expect(mia).toBeDefined();

    expect((await retirar(SID_MARIA, mia.id)).status).toBe(200);

    const despues = (await (await listar(SID_MARIA)).json()) as { id: string }[];
    expect(despues.some((i) => i.id === mia.id)).toBe(false);
  });
});
