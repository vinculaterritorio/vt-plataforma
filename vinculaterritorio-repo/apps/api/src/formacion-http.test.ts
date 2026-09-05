/**
 * M08 de punta a punta con PostgreSQL real y dos organizaciones.
 *
 * La pregunta difícil del módulo es RF-003: «agregar brechas compatibles de
 * VARIAS organizaciones». Agrupar la brecha de una empresa con la de otra revela
 * que ambas tienen ese hueco, y eso no lo decide quien agrupa. Aquí se comprueba
 * que agrupar una brecha que su dueña NO compartió se rechaza, y que agrupar la
 * que sí compartió funciona: sin las dos mitades, la primera se cumpliría no
 * dejando agrupar nunca.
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
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  ORG_UNACH,
  ORG_AGRICOLA_LAS_VEGAS,
} from "./mocks/mock-corpus";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID_AGRICOLA = "5f000000-0000-4000-8000-00000000f301"; // tiene las brechas
const SID_UNACH = "5f000000-0000-4000-8000-00000000f302"; // agrupa y forma

interface Brecha {
  id: string;
  scopeType: string;
  scopeLabel: string | null;
  visibility: string;
  clusterable: boolean;
}
interface Oferta {
  id: string;
  status: string;
}
interface Participacion {
  id: string;
  status: string;
  result: string | null;
}

describe("M08: formación continua por HTTP", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: Pool;
  let compartida = "";
  let reservada = "";
  let grupo = "";
  let oferta = "";
  let participacion = "";

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: {
        cookie: `vt_sid=${sid}`,
        "content-type": "application/json",
        ...(init.headers ?? {}),
      },
    });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await app.listen(0);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;
    migrador = new Pool({ connectionString: URL_MIGRADOR, max: 1 });

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_AGRICOLA, {
      identityId: RODRIGO_VT_IDENTITY,
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
    });
    await svc.registerFixture(SID_UNACH, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
    });
  });

  afterAll(async () => {
    // En orden de dependencia: los vínculos primero. Borrar de golpe deja el
    // archivo en rojo con todos los tests en verde, que ya pasó aquí.
    await migrador.query(`DELETE FROM training_gap_cluster_member WHERE cluster_id IN (
      SELECT id FROM training_gap_cluster WHERE organization_id = $1)`, [ORG_UNACH]);
    await migrador.query(`DELETE FROM training_gap_cluster WHERE organization_id = $1`, [
      ORG_UNACH,
    ]);
    await migrador.query(`DELETE FROM training_offer_gap WHERE offer_id IN (
      SELECT id FROM training_offer WHERE organization_id = $1)`, [ORG_UNACH]);
    await migrador.query(`DELETE FROM training_enrollment WHERE organization_id = $1`, [
      ORG_UNACH,
    ]);
    await migrador.query(`DELETE FROM training_offer WHERE organization_id = $1`, [ORG_UNACH]);
    await migrador.query(`DELETE FROM training_gap WHERE organization_id = ANY($1)`, [
      [ORG_AGRICOLA_LAS_VEGAS, ORG_UNACH],
    ]);
    await migrador.end();
    await app.close();
    await closePool();
  });

  it("una brecha tiene UN ámbito, no dos (RF-002)", async () => {
    const dosAmbitos = await pedir("/training/gaps", SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({
        title: "Las dos cosas",
        scopeType: "sector",
        scopeLabel: "Agroindustria",
        scopeOrganizationId: ORG_AGRICOLA_LAS_VEGAS,
      }),
    });
    expect(dosAmbitos.status).toBe(400);

    const res = await pedir("/training/gaps", SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({
        title: "Manejo de cadena de frío",
        scopeType: "sector",
        scopeLabel: "Agroindustria",
        headcount: 12,
        visibility: "ecosistema",
      }),
    });
    expect(res.status).toBe(201);
    const b = (await res.json()) as Brecha;
    compartida = b.id;
    expect(b.clusterable).toBe(true);
  });

  it("una brecha que no se comparte no es agrupable", async () => {
    const res = await pedir("/training/gaps", SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({
        title: "Uso interno del ERP",
        scopeType: "empresa",
        scopeOrganizationId: ORG_AGRICOLA_LAS_VEGAS,
        visibility: "institucional",
      }),
    });
    expect(res.status).toBe(201);
    const b = (await res.json()) as Brecha;
    reservada = b.id;
    expect(b.clusterable).toBe(false);
  });

  it("agrupar sólo alcanza a lo que su dueña compartió (RF-003)", async () => {
    const g = await pedir("/training/clusters", SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ title: "Cadena de frío en Ñuble" }),
    });
    expect(g.status).toBe(201);
    grupo = ((await g.json()) as { id: string }).id;

    // El lado que debe fallar: la reservada ni siquiera se ve desde aquí, así
    // que la respuesta es no-encontrado, no «prohibido» (B3 §33).
    const noComparte = await pedir(`/training/clusters/${grupo}/members`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ gapId: reservada }),
    });
    expect(noComparte.status).toBe(404);

    // El lado que debe pasar: sin él, lo anterior se cumpliría no dejando
    // agrupar nunca.
    const comparte = await pedir(`/training/clusters/${grupo}/members`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ gapId: compartida }),
    });
    expect(comparte.status).toBe(201);
  });

  it("y una brecha PROPIA sin compartir tampoco se agrupa, pero lo explica", async () => {
    // Este caso es el unico que alcanza la comprobacion de `clusterable`: la
    // ajena sin compartir ni se ve, asi que ahi el 404 lo produce RLS. Sin este
    // test la comprobacion era codigo muerto —lo delato el sabotaje: quitarla
    // dejaba los 7 tests en verde—.
    //
    // Y tiene que ser 400, no 404: un no-encontrado mentiria sobre una fila que
    // quien pregunta tiene delante en su propia lista.
    const mia = await pedir("/training/gaps", SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        title: "Excel avanzado para la unidad de vinculacion",
        scopeType: "empresa",
        scopeOrganizationId: ORG_UNACH,
        visibility: "institucional",
      }),
    });
    expect(mia.status).toBe(201);
    const propiaReservada = ((await mia.json()) as Brecha).id;

    const res = await pedir(`/training/clusters/${grupo}/members`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ gapId: propiaReservada }),
    });
    expect(res.status).toBe(400);
    const cuerpo = (await res.json()) as { error?: { message?: string } };
    expect(cuerpo.error?.message ?? "").toContain("compartida");
  });

  it("buscar oferta encuentra la vigente ajena y no el borrador ajeno (RF-004)", async () => {
    const o = await pedir("/training/offers", SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        title: "Diplomado en cadena de frío",
        modality: "mixta",
        hours: 120,
      }),
    });
    expect(o.status).toBe(201);
    oferta = ((await o.json()) as Oferta).id;

    const enBorrador = await pedir("/training/offers", SID_AGRICOLA);
    const antes = (await enBorrador.json()) as Oferta[];
    expect(antes.some((x) => x.id === oferta)).toBe(false);

    const pub = await pedir(`/training/offers/${oferta}/actions/publish`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({}),
    });
    expect(pub.status).toBe(200);

    const despues = await pedir("/training/offers", SID_AGRICOLA);
    const lista = (await despues.json()) as Oferta[];
    expect(lista.some((x) => x.id === oferta)).toBe(true);
  });

  it("relacionar la oferta con la brecha que atiende (RF-005)", async () => {
    const res = await pedir(`/training/offers/${oferta}/gaps`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ gapId: compartida }),
    });
    expect(res.status).toBe(201);
  });

  it("finalizar una participación exige decir cómo terminó (RF-007, RF-008)", async () => {
    const i = await pedir(`/training/offers/${oferta}/enrollments`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ personLabel: "Ana Soto" }),
    });
    expect(i.status).toBe(201);
    const p = (await i.json()) as Participacion;
    participacion = p.id;
    expect(p.status).toBe("inscrita");

    const sinResultado = await pedir(
      `/training/enrollments/${participacion}/actions/complete`,
      SID_UNACH,
      { method: "POST", body: JSON.stringify({}) },
    );
    expect(sinResultado.status).toBe(400);

    const conResultado = await pedir(
      `/training/enrollments/${participacion}/actions/complete`,
      SID_UNACH,
      { method: "POST", body: JSON.stringify({ result: "aprobada" }) },
    );
    expect(conResultado.status).toBe(200);
    const f = (await conResultado.json()) as Participacion;
    expect(f.status).toBe("finalizada");
    expect(f.result).toBe("aprobada");
  });

  it("quién se formó es de quien inscribió, aunque la oferta sea pública", async () => {
    // Que una oferta se vea no hace pública su lista de participantes: son
    // personas identificables.
    const propia = await pedir(`/training/offers/${oferta}/enrollments`, SID_UNACH);
    expect(((await propia.json()) as unknown[]).length).toBe(1);

    const ajena = await pedir(`/training/offers/${oferta}/enrollments`, SID_AGRICOLA);
    expect(((await ajena.json()) as unknown[]).length).toBe(0);
  });
});
