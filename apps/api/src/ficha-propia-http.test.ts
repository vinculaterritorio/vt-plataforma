/**
 * La ficha de MI organización, por HTTP — VT-M01-RF-002.
 *
 * Hasta hoy editar una ficha exigía `platform.admin`: una universidad no podía
 * corregir su propio correo ni poner la comuna que le faltaba. Y la comuna era
 * peor que un trámite —`FichaOrganizacion` no la incluía—, así que una
 * organización creada sin ella no podía recibirla NUNCA, por ninguna ruta, y se
 * quedaba en «sin ubicar» del mapa nacional para siempre.
 *
 * Lo que se mide aquí no es que «funcione». Son tres cosas que, de fallar, no se
 * verían:
 *
 *  1. **Que escriba en la organización del CONTEXTO y sólo en ésa.** Si el
 *     identificador viniera del cliente, el guard diría que sí —esta persona
 *     gestiona SU organización— y la escritura caería en otra.
 *  2. **Que el nombre legal y el tipo NO se puedan cambiar por aquí.**
 *     `legal_name` no es único en la base: renombrarse a voluntad permite adoptar
 *     el nombre de otra institución.
 *  3. **Que la comuna no se cambie por aquí** (#391, I-32): es de autoridad,
 *     como la región, y la cambia la administración desde su ficha.
 *
 * QUIÉN LA EDITA — #342 (L-196, decisión del dueño del 07-10-2026): «nadie
 * puede administrar o auto administrar su organización». Esta ruta nació para
 * que la gestora de una organización mantuviera su ficha; el dueño decidió lo
 * contrario, y ningún rol de organización la edita ya. La ruta sigue, y sigue
 * escribiendo en la organización del contexto: la usa quien administra la
 * PLATAFORMA con esa organización como contexto. María lo hace aquí porque se
 * la sienta en `platform_admin` en `beforeAll`. Hasta #391 era además la única
 * ruta que ponía la comuna; desde #391 la pone `PATCH /admin/organizations/:id`.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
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

const SID_MARIA = "eeee1111-2222-4333-8444-5555555500c1";
const SID_RODRIGO = "eeee1111-2222-4333-8444-5555555500c2";
/** Gestora institucional de la UBB, sin capacidad de plataforma: el rol que la editaba hasta #342. */
const SID_CARLA = "eeee1111-2222-4333-8444-5555555500c3";

/** Chillán. Es de Ñuble, y la UnACh está ahí de verdad. */
const CUT_CHILLAN = "16101";

describe("PATCH /organizations/mine", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: Pool;
  let restaurarAdmins: (() => Promise<void>) | undefined;
  let ajena: typeof antes;
  let ubb: typeof antes;
  let antes: {
    legal_name: string;
    kind: string;
    abbreviation: string | null;
    email: string | null;
    website: string | null;
    description: string | null;
    comuna_cut: string | null;
  };

  const editar = (sid: string, body: unknown) =>
    fetch(`${baseUrl}/api/v1/organizations/mine`, {
      method: "PATCH",
      headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    });

  const ficha = async (id: string) =>
    (
      await migrador.query(
        `SELECT legal_name, kind, abbreviation, email, website, description, comuna_cut
           FROM organization WHERE id = $1`,
        [id],
      )
    ).rows[0];

  const borrarEventos = async (orgId: string) => {
    const c = await migrador.connect();
    try {
      await c.query(`SELECT set_config('vt.organization_id', $1, false)`, [orgId]);
      await c.query(
        `DELETE FROM audit_event WHERE organization_id = $1 AND event_type = 'OrganizationUpdated'`,
        [orgId],
      );
    } finally {
      c.release();
    }
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    migrador = new Pool({ connectionString: URL_MIGRADOR, max: 1 });
    // El estado ORIGINAL, para devolverlo entero al final. Restaurar a un valor
    // inventado deja el corpus distinto de como estaba y pone verde a otra suite.
    antes = (await ficha(ORG_UNACH)) as typeof antes;
    /*
     * También la AJENA, y no sobra: esta suite afirma que Rodrigo NO puede
     * escribir en ella. El día que pueda --porque alguien rompa el guard-- la
     * prueba se pone roja, sí, pero además deja el corpus escrito, y a partir de
     * ahí se queda roja para siempre aunque el guard ya esté arreglado. Medido:
     * pasó exactamente eso al sabotear la política para comprobar que podía
     * ponerse roja.
     */
    ajena = (await ficha(ORG_AGRICOLA_LAS_VEGAS)) as typeof antes;
    ubb = (await ficha(ORG_UBB)) as typeof antes;

    // #342: administra la plataforma María, y sólo ella. El candado queda tomado
    // hasta `afterAll` (#149).
    restaurarAdmins = await aislarPlatformAdmin(migrador, [MARIA_VT_IDENTITY]);

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_CARLA, {
      identityId: CARLA_VT_IDENTITY,
      organizationId: ORG_UBB,
      membershipId: MEMBERSHIP_CARLA_UBB,
      role: "gestor_institucional",
    });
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
    await borrarEventos(ORG_UNACH);
  });

  afterAll(async () => {
    try {
      await migrador.query(
        `UPDATE organization
            SET legal_name = $2, kind = $3, abbreviation = $4, email = $5,
                website = $6, description = $7, comuna_cut = $8
          WHERE id = $1`,
        [
          ORG_UNACH,
          antes.legal_name,
          antes.kind,
          antes.abbreviation,
          antes.email,
          antes.website,
          antes.description,
          antes.comuna_cut,
        ],
      );
      await migrador.query(
        `UPDATE organization SET website = $2, abbreviation = $3, email = $4,
                description = $5, comuna_cut = $6
          WHERE id = $1`,
        [
          ORG_AGRICOLA_LAS_VEGAS,
          ajena.website,
          ajena.abbreviation,
          ajena.email,
          ajena.description,
          ajena.comuna_cut,
        ],
      );
      // La UBB igual que la Agrícola: si el guard se rompe, Carla la escribe.
      await migrador.query(
        `UPDATE organization SET website = $2, abbreviation = $3, email = $4,
                description = $5, comuna_cut = $6
          WHERE id = $1`,
        [ORG_UBB, ubb.website, ubb.abbreviation, ubb.email, ubb.description, ubb.comuna_cut],
      );
      await borrarEventos(ORG_UNACH);
      await borrarEventos(ORG_AGRICOLA_LAS_VEGAS);
      await borrarEventos(ORG_UBB);
      const ahora = (await ficha(ORG_UNACH)) as typeof antes;
      expect(ahora.legal_name, "el corpus no quedó como estaba").toBe(antes.legal_name);
      expect(ahora.comuna_cut).toBe(antes.comuna_cut);
      const ajenaAhora = (await ficha(ORG_AGRICOLA_LAS_VEGAS)) as typeof antes;
      expect(ajenaAhora.website, "la organización ajena no quedó como estaba").toBe(
        ajena.website,
      );
      expect(((await ficha(ORG_UBB)) as typeof antes).website, "la UBB no quedó como estaba").toBe(
        ubb.website,
      );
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
   * #342 (L-196). No la edita el representante —como antes— ni la gestora
   * institucional, que hasta #342 mantenía la ficha de su organización. Las dos
   * peticiones son válidas: con permiso, cambiarían la web (es lo que hace la
   * sesión de plataforma en la prueba siguiente).
   */
  it("ningún rol de organización edita la ficha de la suya: 403, también una gestora, y dice quién lo hace", async () => {
    for (const [sid, organizacion] of [
      [SID_RODRIGO, ORG_AGRICOLA_LAS_VEGAS],
      [SID_CARLA, ORG_UBB],
    ] as const) {
      const r = await editar(sid, { website: "https://no.deberia.invalid" });
      expect(r.status).toBe(403);
      expect(((await r.json()) as { error: { code: string; message: string } }).error).toMatchObject({
        code: "VT_AUTH_FORBIDDEN",
        message:
          "La ficha de una organización y su cobertura las mantiene la administración de la plataforma, " +
          "no la propia organización. Si hay un dato que corregir, " +
          "pídeselo a quien administra la plataforma.",
      });
      const f = (await ficha(organizacion)) as typeof antes;
      expect(f.website).not.toBe("https://no.deberia.invalid");
    }
  });

  it("quien administra la plataforma edita la ficha de la organización de su contexto, y deja constancia", async () => {
    const r = await editar(SID_MARIA, {
      abbreviation: "UnACh",
      email: "contacto@unach.invalid",
      website: "https://www.unach.invalid",
      description: "Universidad de prueba, ficha mantenida por ella misma.",
    });
    expect(r.status).toBe(200);

    const f = (await ficha(ORG_UNACH)) as typeof antes;
    expect(f.abbreviation).toBe("UnACh");
    expect(f.email).toBe("contacto@unach.invalid");
    expect(f.website).toBe("https://www.unach.invalid");

    const c = await migrador.connect();
    try {
      await c.query(`SELECT set_config('vt.organization_id', $1, false)`, [ORG_UNACH]);
      const ev = await c.query(
        `SELECT detail FROM audit_event
          WHERE organization_id = $1 AND event_type = 'OrganizationUpdated'`,
        [ORG_UNACH],
      );
      expect(ev.rowCount).toBe(1);
      // Cuántos campos se tocaron, nunca sus valores: la bitácora no lleva texto libre.
      expect(ev.rows[0].detail.rowCount).toBe(4);
      expect(JSON.stringify(ev.rows[0].detail)).not.toContain("unach.invalid");
    } finally {
      c.release();
    }
  });

  /*
   * #391 (I-32, migración 0115): la comuna es de AUTORIDAD, como la región. La
   * leen la afinidad territorial del matching y el umbral del directorio, así
   * que ya no se pone desde la ficha propia: la cambia `PATCH
   * /admin/organizations/:id` (platform-admin.test.ts). Hasta #391 esta ruta
   * era la única que la ponía.
   *
   * OJO: esta prueba es del contrato del API, no de la barrera. Con el API de
   * #391 pasa también sobre una base SIN la 0115, porque la petición no llega a
   * la base. La barrera la acredita la suite SQL
   * `db/tests/la-comuna-y-la-cobertura-las-escribe-la-plataforma.sql`.
   */
  it("la comuna ya no se cambia por aquí: 400 con la petición ENTERA, aunque venga con otros campos", async () => {
    await migrador.query(`UPDATE organization SET comuna_cut = $2 WHERE id = $1`, [ORG_UNACH, CUT_CHILLAN]);
    const antesDe = (await ficha(ORG_UNACH)) as typeof antes;

    for (const cuerpo of [
      { comunaCut: "16103" },
      { comunaCut: null },
      { comunaCut: "16103", website: "https://comuna-colada.invalid" },
    ]) {
      const r = await editar(SID_MARIA, cuerpo);
      expect(r.status, JSON.stringify(cuerpo)).toBe(400);
      const cuerpoDeError = (await r.json()) as { error: { code: string; message: string } };
      expect(cuerpoDeError.error.code).toBe("VT_VALIDATION_FAILED");
      expect(cuerpoDeError.error.message).toMatch(/la cambia la administración de la plataforma/);
      expect(cuerpoDeError.error.message).not.toMatch(/comuna_cut|42501|organization_/);
    }

    const f = (await ficha(ORG_UNACH)) as typeof antes;
    expect(f.comuna_cut, "la comuna no se movió").toBe(CUT_CHILLAN);
    expect(f.website, "ni lo que venía con ella: no se guarda la mitad").toBe(antesDe.website);
  });

  it("el NOMBRE LEGAL y el TIPO no se cambian por aquí, y se ignoran en silencio no: 400", async () => {
    /*
     * Mandar SÓLO campos que esta ruta no admite tiene que fallar. Si se
     * aceptara con 200 sin tocar nada, la pantalla de encima heredaría la
     * mentira: «guardado» sobre un cambio que no ocurrió.
     */
    const r = await editar(SID_MARIA, { legalName: "Universidad Suplantada", kind: "empresa" });
    expect(r.status).toBe(400);

    const f = (await ficha(ORG_UNACH)) as typeof antes;
    expect(f.legal_name).toBe(antes.legal_name);
    expect(f.kind).toBe(antes.kind);
  });

  it("un correo sin arroba se rechaza antes de llegar al motor", async () => {
    const r = await editar(SID_MARIA, { email: "esto no es un correo" });
    expect(r.status).toBe(400);
    expect(JSON.stringify(await r.json())).toMatch(/arroba/);
  });

  it("mandar null borra el campo; no mandarlo lo deja como estaba", async () => {
    await editar(SID_MARIA, { abbreviation: "UnACh", website: "https://www.unach.invalid" });
    const r = await editar(SID_MARIA, { abbreviation: null });
    expect(r.status).toBe(200);

    const f = (await ficha(ORG_UNACH)) as typeof antes;
    expect(f.abbreviation, "null tenía que borrarlo").toBeNull();
    expect(f.website, "lo que no se mandó no se toca").toBe("https://www.unach.invalid");
  });
});
