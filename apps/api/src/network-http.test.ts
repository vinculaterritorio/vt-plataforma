/**
 * La red de vínculos del contexto — grafo y coropleta, por HTTP y con RLS real.
 *
 * `GET /network` devuelve la red que el contexto activo PUEDE ver: sus
 * organizaciones y las vinculadas a ellas por convenios (`agreement_organization`,
 * FORCE RLS) y proyectos (`project_organization`). Lo que aquí se mide y un `tx`
 * falso no puede: que RLS acota la red al tenant —otra organización no ve la mía—,
 * porque son las políticas del motor las que lo imponen, no el servicio.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import {
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  ORG_UNACH,
  ORG_ANDES_SPA,
  ORG_UBB,
  ORG_AGRICOLA_LAS_VEGAS,
} from "./mocks/mock-corpus";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID_UNACH = "5f000000-0000-4000-8000-00000000e001";
const SID_AGRICOLA = "5f000000-0000-4000-8000-00000000e002";

interface Nodo {
  id: string;
  nombre: string;
  kind: string;
  region: string | null;
}
interface Arista {
  desde: string;
  hasta: string;
  tipo: "convenio" | "proyecto";
}
interface Red {
  nodes: Nodo[];
  edges: Arista[];
  byRegion: { region: string | null; total: number }[];
  totalVinculos: number;
  truncado: boolean;
}

describe("GET /network: la red de vínculos del contexto", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  const limpiar: { tabla: string; org: string; ids: string[] }[] = [];

  const pedir = (sid: string) =>
    fetch(`${baseUrl}/api/v1/network`, { headers: { cookie: `vt_sid=${sid}` } });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await app.listen(0);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_UNACH, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
    });
    await svc.registerFixture(SID_AGRICOLA, {
      identityId: RODRIGO_VT_IDENTITY,
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
    });

    migrador = migradorConTenant(ORG_UNACH, URL_MIGRADOR);

    // Región a las tres organizaciones que entran en la red (organization NO
    // lleva RLS: se leen sus nombres y regiones aunque sean de otro tenant, que
    // es legítimo —son las partes de MI convenio, sé con quién lo firmé—).
    await migrador.comoOrg(ORG_UNACH, `UPDATE organization SET region = 'Ñuble' WHERE id = $1`, [ORG_UNACH]);
    await migrador.comoOrg(ORG_UNACH, `UPDATE organization SET region = 'Biobío' WHERE id = $1`, [ORG_UBB]);
    await migrador.comoOrg(ORG_UNACH, `UPDATE organization SET region = 'Ñuble' WHERE id = $1`, [ORG_ANDES_SPA]);

    // Convenio de UnACh con Andes como adherente → arista UNACH↔ANDES.
    const conv = (
      await migrador.query(
        `INSERT INTO agreement (organization_id, title, created_by)
         VALUES ($1, 'Convenio marco UnACh–Andes', $2) RETURNING id`,
        [ORG_UNACH, MARIA_VT_IDENTITY],
      )
    ).rows[0] as { id: string };
    await migrador.query(
      `INSERT INTO agreement_organization (agreement_id, organization_id, role)
       VALUES ($1, $2, 'adherente')`,
      [conv.id, ORG_ANDES_SPA],
    );
    limpiar.push({ tabla: "agreement", org: ORG_UNACH, ids: [conv.id] });

    // Proyecto de UnACh con UBB co-ejecutora → arista UNACH↔UBB.
    const proy = (
      await migrador.query(
        `INSERT INTO project (organization_id, created_by, title)
         VALUES ($1, $2, 'Riego tecnificado en el secano') RETURNING id`,
        [ORG_UNACH, MARIA_VT_IDENTITY],
      )
    ).rows[0] as { id: string };
    await migrador.query(
      `INSERT INTO project_organization (project_id, organization_id, role)
       VALUES ($1, $2, 'coejecutora')`,
      [proy.id, ORG_UBB],
    );
    limpiar.push({ tabla: "project", org: ORG_UNACH, ids: [proy.id] });
  });

  afterAll(async () => {
    for (const { tabla, org, ids } of limpiar.reverse()) {
      for (const id of ids) {
        await migrador.comoOrg(org, `DELETE FROM ${tabla} WHERE id = $1`, [id]).catch(() => undefined);
      }
    }
    await migrador.comoOrg(ORG_UNACH, `UPDATE organization SET region = NULL WHERE id = ANY($1)`, [
      [ORG_UNACH, ORG_UBB, ORG_ANDES_SPA],
    ]).catch(() => undefined);
    await app.close();
    await closePool();
  });

  it("el grafo trae los nodos y las aristas de la red visible", async () => {
    const res = await pedir(SID_UNACH);
    expect(res.status).toBe(200);
    const red = (await res.json()) as Red;

    const ids = red.nodes.map((n) => n.id);
    expect(ids, "la propia organización es un nodo").toContain(ORG_UNACH);
    expect(ids, "la parte del convenio").toContain(ORG_ANDES_SPA);
    expect(ids, "la co-ejecutora del proyecto").toContain(ORG_UBB);

    // Cada nodo lleva nombre, kind y región para pintarlo.
    const unach = red.nodes.find((n) => n.id === ORG_UNACH)!;
    expect(unach.nombre).toMatch(/adventista/i);
    expect(unach.kind).toBe("universidad");
    expect(unach.region).toBe("Ñuble");

    const par = (a: string, b: string) =>
      red.edges.some(
        (e) => (e.desde === a && e.hasta === b) || (e.desde === b && e.hasta === a),
      );
    expect(par(ORG_UNACH, ORG_ANDES_SPA), "arista de convenio").toBe(true);
    expect(par(ORG_UNACH, ORG_UBB), "arista de proyecto").toBe(true);
  });

  it("byRegion cuenta las organizaciones de la red por región", async () => {
    const res = await pedir(SID_UNACH);
    const red = (await res.json()) as Red;
    const porRegion = Object.fromEntries(red.byRegion.map((r) => [r.region, r.total]));
    // UnACh y Andes en Ñuble, UBB en Biobío.
    expect(porRegion["Ñuble"]).toBe(2);
    expect(porRegion["Biobío"]).toBe(1);
  });

  it("el tope recorta los vínculos pero DICE cuántos hay (truncado), sin corte mudo", async () => {
    // Sin tope, la red se devolvía entera y una respuesta llegó a 22 MB. Este
    // archivo siembra 2 vínculos para UnACh; con el tope en 1, uno se recorta,
    // pero la respuesta declara el total real y que recortó: nada en silencio.
    const antes = process.env.VT_RED_MAX_VINCULOS;
    process.env.VT_RED_MAX_VINCULOS = "1";
    try {
      const red = (await (await pedir(SID_UNACH)).json()) as Red;
      expect(red.totalVinculos).toBeGreaterThanOrEqual(2);
      expect(red.edges.length).toBe(1);
      expect(red.truncado).toBe(true);
    } finally {
      if (antes === undefined) delete process.env.VT_RED_MAX_VINCULOS;
      else process.env.VT_RED_MAX_VINCULOS = antes;
    }
  });

  it("con tope holgado no recorta y lo declara (truncado=false, edges=total)", async () => {
    const antes = process.env.VT_RED_MAX_VINCULOS;
    process.env.VT_RED_MAX_VINCULOS = "1000";
    try {
      const red = (await (await pedir(SID_UNACH)).json()) as Red;
      expect(red.truncado).toBe(false);
      expect(red.edges.length).toBe(red.totalVinculos);
    } finally {
      if (antes === undefined) delete process.env.VT_RED_MAX_VINCULOS;
      else process.env.VT_RED_MAX_VINCULOS = antes;
    }
  });

  it("RLS aísla: otra organización sin vínculos no ve la red de UnACh", async () => {
    const res = await pedir(SID_AGRICOLA);
    expect(res.status).toBe(200);
    const red = (await res.json()) as Red;
    // Agrícola no comparte convenio ni proyecto con UnACh: su red no incluye
    // ninguna arista hacia Andes ni UBB.
    const ids = red.nodes.map((n) => n.id);
    expect(ids, "no ve Andes, que es del convenio ajeno").not.toContain(ORG_ANDES_SPA);
    expect(ids, "no ve UBB, que es del proyecto ajeno").not.toContain(ORG_UBB);
    expect(
      red.edges.length,
      "sin vínculos sembrados, Agrícola no tiene aristas",
    ).toBe(0);
  });

  /*
   * ───────────────── LOS CO-FIRMANTES TAMBIÉN ESTÁN VINCULADOS (18-09-2026)
   *
   * Hasta hoy una arista era «dueño → parte», así que la red de un contexto salía
   * SIEMPRE en estrella: las contrapartes nunca se tocaban entre sí aunque
   * compartieran el mismo convenio. Decisión del dueño: si dos organizaciones
   * firman el mismo convenio, están vinculadas, y eso se dibuja.
   *
   * No abre nada: las dos ya salían en la respuesta como nodos, y el convenio que
   * las une es uno que este contexto YA puede ver —lo filtra su RLS, que no se
   * toca—. Lo que cambia es el significado de la línea, y con él las cifras.
   */
  it("dos co-firmantes del MISMO convenio quedan unidos entre sí", async () => {
    const conv = (
      await migrador.query(
        `INSERT INTO agreement (organization_id, title, created_by)
         VALUES ($1, 'Convenio a tres bandas', $2) RETURNING id`,
        [ORG_UNACH, MARIA_VT_IDENTITY],
      )
    ).rows[0] as { id: string };
    await migrador.query(
      `INSERT INTO agreement_organization (agreement_id, organization_id, role)
       VALUES ($1, $2, 'firmante'), ($1, $3, 'adherente')`,
      [conv.id, ORG_ANDES_SPA, ORG_UBB],
    );
    limpiar.push({ tabla: "agreement", org: ORG_UNACH, ids: [conv.id] });

    const red = (await (await pedir(SID_UNACH)).json()) as Red;
    const par = (a: string, b: string) =>
      red.edges.some(
        (e) => (e.desde === a && e.hasta === b) || (e.desde === b && e.hasta === a),
      );
    // Las tres parejas del convenio, no sólo las dos que salen del dueño.
    expect(par(ORG_UNACH, ORG_ANDES_SPA), "dueño con la primera parte").toBe(true);
    expect(par(ORG_UNACH, ORG_UBB), "dueño con la segunda parte").toBe(true);
    expect(par(ORG_ANDES_SPA, ORG_UBB), "las dos partes ENTRE SÍ").toBe(true);
  });

  it("la misma pareja no se dibuja dos veces por el mismo convenio", async () => {
    const red = (await (await pedir(SID_UNACH)).json()) as Red;
    const claves = red.edges.map((e) => [e.desde, e.hasta].sort().join("|") + "·" + e.tipo);
    expect(new Set(claves).size, "aristas duplicadas").toBe(claves.length);
  });
});
