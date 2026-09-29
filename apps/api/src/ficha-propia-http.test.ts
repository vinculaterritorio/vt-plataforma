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
 *  3. **Que una comuna inventada no entre.** La clave foránea la cazaría, pero
 *     como 500: quien corrige su ficha leería que el producto está roto.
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
import { escucharEnLoopback } from "./pruebas/escuchar";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

const SID_MARIA = "eeee1111-2222-4333-8444-5555555500c1";
const SID_RODRIGO = "eeee1111-2222-4333-8444-5555555500c2";

/** Chillán. Es de Ñuble, y la UnACh está ahí de verdad. */
const CUT_CHILLAN = "16101";

describe("PATCH /organizations/mine", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: Pool;
  let ajena: typeof antes;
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
      await borrarEventos(ORG_UNACH);
      await borrarEventos(ORG_AGRICOLA_LAS_VEGAS);
      const ahora = (await ficha(ORG_UNACH)) as typeof antes;
      expect(ahora.legal_name, "el corpus no quedó como estaba").toBe(antes.legal_name);
      expect(ahora.comuna_cut).toBe(antes.comuna_cut);
      const ajenaAhora = (await ficha(ORG_AGRICOLA_LAS_VEGAS)) as typeof antes;
      expect(ajenaAhora.website, "la organización ajena no quedó como estaba").toBe(
        ajena.website,
      );
    } finally {
      await migrador.end();
      await app.close();
      await closePool();
    }
  });

  it("quien no gestiona la organización no edita su ficha: 403", async () => {
    const r = await editar(SID_RODRIGO, { website: "https://no.deberia.invalid" });
    expect(r.status).toBe(403);
    const f = (await ficha(ORG_AGRICOLA_LAS_VEGAS)) as typeof antes;
    expect(f.website).not.toBe("https://no.deberia.invalid");
  });

  it("edita su propia ficha, y deja constancia", async () => {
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

  it("pone la comuna que faltaba, que es lo que la sacaba del mapa", async () => {
    await migrador.query(`UPDATE organization SET comuna_cut = NULL WHERE id = $1`, [ORG_UNACH]);

    const r = await editar(SID_MARIA, { comunaCut: CUT_CHILLAN });
    expect(r.status).toBe(200);

    const f = (await ficha(ORG_UNACH)) as typeof antes;
    expect(f.comuna_cut).toBe(CUT_CHILLAN);
  });

  it("una comuna inventada se rechaza con 400, no con un 500 de la clave foránea", async () => {
    const r = await editar(SID_MARIA, { comunaCut: "99999" });
    expect(r.status).toBe(400);
    expect(JSON.stringify(await r.json())).toMatch(/No existe ninguna comuna con el código 99999/);
    // Y la que tenía sigue puesta: el rechazo no borró nada.
    const f = (await ficha(ORG_UNACH)) as typeof antes;
    expect(f.comuna_cut).toBe(CUT_CHILLAN);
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
