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
 *
 * QUIÉN INVITA — #342 (L-196, decisión del dueño del 07-10-2026). Hasta #342
 * invitaba la gestora de la organización. Ningún rol de organización invita
 * ya: María invita aquí porque administra la PLATAFORMA —se la sienta en
 * `platform_admin` en `beforeAll`— y tiene la UnACh como contexto. El corte 3
 * mide ahora los dos que no pueden: el representante y una gestora
 * institucional sin esa capacidad.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { enOrganizacion } from "./pruebas/en-organizacion";
import { concederMembresiasPendientes } from "./db/membresia-pendiente.repository";
import { aislarPlatformAdmin } from "./pruebas/platform-admin-aislado";
import {
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
  CARLA_VT_IDENTITY,
  ORG_UNACH,
  ORG_UBB,
  ORG_AGRICOLA_LAS_VEGAS,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_CARLA_UBB,
  MEMBERSHIP_RODRIGO_AGRICOLA,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

const SID_MARIA = "dddd1111-2222-4333-8444-5555555500b1";
const SID_RODRIGO = "dddd1111-2222-4333-8444-5555555500b2";
/** Gestora institucional de la UBB, sin capacidad de plataforma: el rol que invitaba hasta #342. */
const SID_CARLA = "dddd1111-2222-4333-8444-5555555500b3";

/** Un sufijo propio: se limpia por él y no se toca nada del corpus. */
const MARCA = "@invitacion-prueba.invalid";
const CORREO_DE_MARIA = "maria-0060" + MARCA;

/*
 * F1: alguien que YA es miembro, con su correo. Todo suyo y con ids propios: se
 * revoca a esta persona y no a nadie del corpus, que otras pruebas necesitan
 * activo en la corrida siguiente.
 */
const PERSONA_F1 = "00000000-0000-4000-8000-0000000f1a01";
const IDENT_F1 = "00000000-0000-4000-8000-0000000f1a02";
const MEMB_F1 = "00000000-0000-4000-8000-0000000f1a03";
const CORREO_F1 = "miembro-f1" + MARCA;

describe("invitaciones por correo (HTTP)", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: Pool;
  let restaurarAdmins: (() => Promise<void>) | undefined;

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

  /*
   * Desde 0073 (#254) membership se escribe sólo con el inquilino de su
   * organización, también para vt_migrator: sin él, el INSERT del fixture lo
   * rechaza WITH CHECK y el DELETE de la limpieza borra cero filas sin error.
   */
  const enUnach = (sql: string, params: unknown[]) =>
    enOrganizacion(migrador, ORG_UNACH, sql, params);

  const limpiar = async () => {
    await borrarEventosDe(ORG_UNACH);
    await borrarEventosDe(ORG_AGRICOLA_LAS_VEGAS);
    await migrador.query(`DELETE FROM membership_pendiente WHERE email LIKE $1`, [`%${MARCA}`]);
    // F1: la revocación deja su propio evento, con el puesto como sujeto.
    const c = await migrador.connect();
    try {
      await c.query(`SELECT set_config('vt.organization_id', $1, false)`, [ORG_UNACH]);
      await c.query(
        `DELETE FROM audit_event WHERE event_type = 'MembershipRevoked' AND subject_id = $1`,
        [MEMB_F1],
      );
    } finally {
      c.release();
    }
    await enUnach(`DELETE FROM membership WHERE id = $1`, [MEMB_F1]);
    await migrador.query(`DELETE FROM authentication_identity WHERE vt_identity_id = $1`, [IDENT_F1]);
    await migrador.query(`DELETE FROM vt_identity WHERE id = $1`, [IDENT_F1]);
    await migrador.query(`DELETE FROM person WHERE id = $1`, [PERSONA_F1]);
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    migrador = new Pool({ connectionString: URL_MIGRADOR, max: 1 });
    // #342: administra la plataforma María, y sólo ella. El candado queda tomado
    // hasta `afterAll` (#149).
    restaurarAdmins = await aislarPlatformAdmin(migrador, [MARIA_VT_IDENTITY]);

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
    await svc.registerFixture(SID_CARLA, {
      identityId: CARLA_VT_IDENTITY,
      organizationId: ORG_UBB,
      membershipId: MEMBERSHIP_CARLA_UBB,
      role: "gestor_institucional",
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
      try {
        await restaurarAdmins?.();
      } finally {
        await migrador.end();
        await app.close();
        await closePool();
      }
    }
  });

  /*
   * #342 (L-196): invitar es de la administración de la plataforma. No invita
   * el representante —como antes— ni la gestora institucional, que hasta #342
   * sí invitaba. Las dos peticiones son válidas: con permiso, crearían la
   * invitación. Y ninguna la crea.
   */
  it("quien no administra la plataforma no invita: 403, tampoco una gestora, y no queda invitación", async () => {
    for (const [sid, rol] of [
      [SID_RODRIGO, "representante_empresarial"],
      [SID_CARLA, "gestor_institucional"],
    ] as const) {
      const r = await invitar(sid, { email: "quien-sea" + MARCA, role: rol });
      expect(r.status).toBe(403);
      expect(((await r.json()) as { error: { code: string; message: string } }).error).toMatchObject({
        code: "VT_AUTH_FORBIDDEN",
        message:
          "Las membresías de una organización las administra la administración de la plataforma, " +
          "no la propia organización. Si hay que dar, cambiar o retirar un acceso, " +
          "pídeselo a quien administra la plataforma.",
      });
      // Tampoco ve las invitaciones pendientes de su organización, ni las retira.
      expect((await listar(sid)).status).toBe(403);
      expect((await retirar(sid, "00000000-0000-4000-8000-0000000000ff")).status).toBe(403);
    }
    const hay = await migrador.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM membership_pendiente WHERE email = $1`,
      ["quien-sea" + MARCA],
    );
    expect(hay.rows[0]!.n).toBe("0");
  });

  it("invita, y la invitacion aparece en la lista de SU organizacion", async () => {
    // #333 (0085): en la UnACh, una universidad, se invita con el rol de una
    // universidad. Con representante_empresarial el API responde 400.
    const r = await invitar(SID_MARIA, {
      email: "nueva" + MARCA,
      role: "gestor_institucional",
    });
    expect(r.status).toBe(201);
    const creada = (await r.json()) as {
      id: string;
      email: string;
      organizationId: string;
      creadaEn: string;
    };
    expect(creada.email).toBe("nueva" + MARCA);
    expect(creada.organizationId).toBe(ORG_UNACH);

    const lista = (await (await listar(SID_MARIA)).json()) as { id: string; creadaEn: string }[];
    expect(lista.some((i) => i.id === creada.id)).toBe(true);

    /*
     * La fecha sale en ISO 8601, como todas las del API (#312). Salía como
     * `Date.toString()` —«Thu Oct 01 2026 20:13:34 GMT-0300 (hora de verano de
     * Chile)»—, un texto que depende de la zona y del idioma del servidor y que
     * el contrato (`format: date-time`) no admite. Se afirma aquí con su valor,
     * y además lo compara con el contrato la envoltura de `fetch`.
     */
    const enLaBase = await migrador.query<{ creada_en: Date }>(
      `SELECT creada_en FROM membership_pendiente WHERE id = $1`,
      [creada.id],
    );
    const iso = enLaBase.rows[0]!.creada_en.toISOString();
    expect(creada.creadaEn, "POST: creadaEn no es la fecha ISO de la fila").toBe(iso);
    expect(
      lista.find((i) => i.id === creada.id)!.creadaEn,
      "GET: creadaEn no es la fecha ISO de la fila",
    ).toBe(iso);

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
      role: "gestor_institucional",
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

  /*
   * F1 · Una invitación ANTERIOR a una revocación no puede deshacerla.
   *
   * El ingreso reactiva una membresía revocada si hay invitación viva al mismo
   * puesto --a propósito: es lo que permite volver a invitar a quien se le quitó
   * el acceso--. Pero si la invitación ya estaba ahí cuando se revocó, la regla
   * deshace la revocación en el siguiente ingreso, sin que nadie lo decida. Por
   * eso revocar retira esas promesas en la misma transacción.
   */
  it("revocar retira la invitacion viva a ese puesto: la promesa vieja no devuelve a nadie", async () => {
    await migrador.query(`INSERT INTO person (id, full_name) VALUES ($1, 'Prueba F1 miembro')`, [
      PERSONA_F1,
    ]);
    await migrador.query(`INSERT INTO vt_identity (id, person_id) VALUES ($1, $2)`, [
      IDENT_F1,
      PERSONA_F1,
    ]);
    await migrador.query(
      `INSERT INTO authentication_identity (vt_identity_id, provider, subject, email, email_verified)
       VALUES ($1, 'google-oauth2', 'prueba-f1-miembro', $2, true)`,
      [IDENT_F1, CORREO_F1],
    );
    await enUnach(
      `INSERT INTO membership (id, vt_identity_id, organization_id, role, status)
       VALUES ($1, $2, $3, 'gestor_institucional', 'active')`,
      [MEMB_F1, IDENT_F1, ORG_UNACH],
    );

    // El alta por correo acepta a quien ya es miembro: es la primera mitad.
    const inv = await invitar(SID_MARIA, { email: CORREO_F1, role: "gestor_institucional" });
    expect(inv.status).toBe(201);
    const { id: invitacionId } = (await inv.json()) as { id: string };

    const rev = await fetch(`${baseUrl}/api/v1/admin/memberships/${MEMB_F1}/actions/revoke`, {
      method: "POST",
      headers: { cookie: `vt_sid=${SID_MARIA}`, "content-type": "application/json" },
      body: null,
    });
    expect(rev.status).toBe(200);

    const viva = await migrador.query(`SELECT 1 FROM membership_pendiente WHERE id = $1`, [
      invitacionId,
    ]);
    expect(viva.rowCount, "revocar dejó viva la invitación al mismo puesto").toBe(0);

    // Y el siguiente ingreso de esa persona NO la devuelve: esto es lo que se protege.
    expect(await concederMembresiasPendientes(IDENT_F1, CORREO_F1, true)).toEqual([]);
    const m = await migrador.query<{ status: string }>(
      `SELECT status FROM membership WHERE id = $1`,
      [MEMB_F1],
    );
    expect(m.rows[0]!.status).toBe("revoked");

    // La retirada no es un borrado mudo: deja su constancia, sin el correo.
    const c = await migrador.connect();
    try {
      await c.query(`SELECT set_config('vt.organization_id', $1, false)`, [ORG_UNACH]);
      const ev = await c.query(
        `SELECT detail FROM audit_event
          WHERE event_type = 'MembershipInvitationWithdrawn' AND subject_id = $1`,
        [invitacionId],
      );
      expect(ev.rowCount).toBe(1);
      expect(JSON.stringify(ev.rows[0].detail)).not.toContain(MARCA);
    } finally {
      c.release();
    }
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
