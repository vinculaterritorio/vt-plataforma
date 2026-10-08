/**
 * Búsqueda global por HTTP — VT-CORE-RF-002.
 *
 * La conversión del texto tiene su propia suite sin base de datos
 * (`busqueda/consulta.test.ts`). Aquí está lo que sólo se puede comprobar contra
 * PostgreSQL: que encuentra de verdad, que **hereda la autorización** de cada
 * tabla en vez de reimplementarla, y que ningún tipo tapa a los demás.
 *
 * El caso que más importa es el del ecosistema. Una capacidad de OTRA
 * organización marcada `ecosistema` **sí** tiene que salir —el ecosistema es el
 * producto— y una `institucional` de esa misma organización **no**. Las dos
 * dependen de la misma política de RLS, así que si el buscador se saltara la
 * política una saldría de más y la otra saldría igual: probar sólo la que debe
 * salir no distinguiría un buscador correcto de uno que lo enseña todo.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { AppModule } from "./app.module";
import { POR_TIPO } from "./busqueda/consulta";
import {
  MARIA_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_MARIA_ST_NUBLE,
  ORG_UNACH,
  ORG_ST_NUBLE,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID = "b0000000-0000-4000-8000-00000000b501"; // UnACh
const SID_AJENO = "b0000000-0000-4000-8000-00000000b502"; // Secretaría Técnica Ñuble
const MARCA = `busq${Date.now().toString(36)}`; // sin guion: entra entero en un token

interface Item {
  tipo: string;
  etiqueta: string;
  id: string;
  titulo: string;
  contexto: string | null;
  enlace: string | null;
}

describe("VT-CORE-RF-002 · búsqueda global transversal", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;

  const buscar = async (q: string, sid = SID) => {
    const res = await fetch(`${baseUrl}/api/v1/search?q=${encodeURIComponent(q)}`, {
      headers: { cookie: `vt_sid=${sid}` },
    });
    expect(res.status, await res.clone().text()).toBe(200);
    return (await res.json()) as { items: Item[]; consulta: string | null; minimo: number };
  };

  const titulos = (items: Item[]) => items.map((i) => i.titulo);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    migrador = migradorConTenant(ORG_UNACH, URL_MIGRADOR);

    // Cinco tipos distintos con la misma palabra dentro: eso es lo que hace que
    // «transversal» signifique algo y no «busca en necesidades».
    // #333 (0085): fila ANTERIOR a la regla — su organización no es una empresa. Ver pruebas/anterior-a-la-regla.ts.
    await migrador.anteriorALaRegla(
      ORG_UNACH,
      `INSERT INTO need (organization_id, created_by, title, description)
       VALUES ($1, $2, $3, 'Reducir el consumo de agua en la temporada')`,
      [ORG_UNACH, MARIA_VT_IDENTITY, `${MARCA} riego tecnificado para arándanos`],
    );
    await migrador.query(
      `INSERT INTO challenge (organization_id, created_by, title, objective, scope, status)
       VALUES ($1, $2, $3, 'objetivo', 'alcance', 'draft')`,
      [ORG_UNACH, MARIA_VT_IDENTITY, `${MARCA} desafío de riego en Ñuble`],
    );
    await migrador.query(
      `INSERT INTO project (organization_id, created_by, title, summary, status)
       VALUES ($1, $2, $3, 'resumen del proyecto', 'ejecucion')`,
      [ORG_UNACH, MARIA_VT_IDENTITY, `${MARCA} proyecto de riego`],
    );
    await migrador.query(
      `INSERT INTO agreement (organization_id, title, status, kind)
       VALUES ($1, $2, 'borrador', 'marco')`,
      [ORG_UNACH, `${MARCA} convenio de riego`],
    );
    await migrador.query(
      `INSERT INTO capability (organization_id, subject_type, title, visibility)
       VALUES ($1, 'organizacion', $2, 'institucional')`,
      [ORG_UNACH, `${MARCA} capacidad de riego`],
    );

    /*
     * Y lo de la OTRA organización, que es donde se mide la autorización:
     * una necesidad suya (privada por RLS), una capacidad suya `ecosistema` —que
     * SÍ debe verse— y otra `institucional` —que no—.
     */
    // #333 (0085): fila ANTERIOR a la regla — su organización no es una empresa. Ver pruebas/anterior-a-la-regla.ts.
    await migrador.anteriorALaRegla(
      ORG_ST_NUBLE,
      `INSERT INTO need (organization_id, created_by, title, description)
       VALUES ($1, $2, $3, 'lo de la Secretaría Técnica')`,
      [ORG_ST_NUBLE, MARIA_VT_IDENTITY, `${MARCA} riego ajeno y privado`],
    );
    await migrador.comoOrg(
      ORG_ST_NUBLE,
      `INSERT INTO capability (organization_id, subject_type, title, visibility)
       VALUES ($1, 'organizacion', $2, 'ecosistema')`,
      [ORG_ST_NUBLE, `${MARCA} riego ajeno compartido`],
    );
    await migrador.comoOrg(
      ORG_ST_NUBLE,
      `INSERT INTO capability (organization_id, subject_type, title, visibility)
       VALUES ($1, 'organizacion', $2, 'institucional')`,
      [ORG_ST_NUBLE, `${MARCA} riego ajeno reservado`],
    );

    const svc = app.get(SessionService);
    await svc.registerFixture(SID, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
      role: "gestor_institucional",
    });
    await svc.registerFixture(SID_AJENO, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_ST_NUBLE,
      membershipId: MEMBERSHIP_MARIA_ST_NUBLE,
      role: "gestor_regional",
    });
  });

  afterAll(async () => {
    for (const org of [ORG_UNACH, ORG_ST_NUBLE]) {
      for (const tabla of ["need", "challenge", "project", "agreement", "capability"]) {
        await migrador.comoOrg(org, `DELETE FROM ${tabla} WHERE title LIKE $1`, [`${MARCA}%`]);
      }
    }
    await migrador.end();
    await app.close();
    await closePool();
  });

  it("EL LADO QUE DEBE PASAR: encuentra por una palabra del texto", async () => {
    const r = await buscar(`${MARCA} arándanos`);
    expect(titulos(r.items)).toContain(`${MARCA} riego tecnificado para arándanos`);
  });

  it("y es TRANSVERSAL: una consulta, cinco tipos de objeto", async () => {
    const r = await buscar(`${MARCA} riego`);
    const mios = r.items.filter((i) => i.titulo.startsWith(MARCA));
    expect([...new Set(mios.map((i) => i.tipo))].sort()).toEqual([
      "agreement",
      "capability",
      "challenge",
      "need",
      "project",
    ]);
    // Cada uno con su nombre en castellano y su enlace, que es lo que hace que
    // el resultado sirva para algo.
    for (const i of mios) {
      expect(i.etiqueta, i.tipo).toBeTruthy();
      expect(i.enlace, i.tipo).toMatch(/^\//);
    }
  });

  it("«nuble» encuentra «Ñuble», que es la región de este producto", async () => {
    // Medido antes de escribir la 0047: el lematizador español quita las tildes
    // de las vocales pero NO la eñe. Sin el `translate` de los dos lados, esto
    // devuelve cero.
    const sin = await buscar(`${MARCA} nuble`);
    const con = await buscar(`${MARCA} ñuble`);
    for (const r of [sin, con]) {
      expect(titulos(r.items)).toContain(`${MARCA} desafío de riego en Ñuble`);
    }
  });

  it("encuentra mientras se escribe, sin esperar a la palabra entera", async () => {
    const r = await buscar(`${MARCA} arand`);
    expect(titulos(r.items)).toContain(`${MARCA} riego tecnificado para arándanos`);
  });

  it("y encuentra el singular buscando el plural: es texto, no subcadenas", async () => {
    // «riegos» no aparece literalmente en ninguna fila; el lematizador lo lleva a
    // la misma raíz que «riego». Un ILIKE con comodines devolvería cero.
    const r = await buscar(`${MARCA} riegos`);
    expect(r.items.filter((i) => i.titulo.startsWith(MARCA)).length).toBeGreaterThan(0);
  });

  it("lo privado de otra organización NO aparece", async () => {
    const r = await buscar(`${MARCA} riego`);
    expect(titulos(r.items)).not.toContain(`${MARCA} riego ajeno y privado`);
  });

  it("pero lo que otra organización COMPARTIÓ sí, y lo que no compartió no", async () => {
    // Las dos capacidades son de la misma organización ajena y sólo se
    // diferencian en `visibility`. Si el buscador se saltara RLS, saldrían las
    // dos; si lo aplicara de más, no saldría ninguna.
    const t = titulos((await buscar(`${MARCA} ajeno`)).items);
    expect(t).toContain(`${MARCA} riego ajeno compartido`);
    expect(t).not.toContain(`${MARCA} riego ajeno reservado`);
  });

  it("y desde la otra organización se ve lo suyo, que es la otra mitad", async () => {
    // Sin esto, «no aparece lo ajeno» podría estar en verde porque el buscador no
    // encuentra nada de nada.
    const t = titulos((await buscar(`${MARCA} riego`, SID_AJENO)).items);
    expect(t).toContain(`${MARCA} riego ajeno y privado`);
    expect(t).not.toContain(`${MARCA} riego tecnificado para arándanos`);
  });

  it("ningún tipo tapa a los demás: hay tope POR tipo", async () => {
    const extra = POR_TIPO + 5;
    // #333 (0085): fila ANTERIOR a la regla — su organización no es una empresa. Ver pruebas/anterior-a-la-regla.ts.
    await migrador.anteriorALaRegla(
      ORG_UNACH,
      `INSERT INTO need (organization_id, created_by, title, description)
       SELECT $1, $2, $3 || ' ruidosa ' || i, 'sembrada para el tope por tipo'
         FROM generate_series(1, $4) AS i`,
      [ORG_UNACH, MARIA_VT_IDENTITY, `${MARCA} riego`, extra],
    );

    const r = await buscar(`${MARCA} riego`);
    const necesidades = r.items.filter((i) => i.tipo === "need");
    expect(necesidades.length).toBeLessThanOrEqual(POR_TIPO);
    // Y los otros cuatro tipos siguen ahí: es justo lo que el tope por tipo
    // existe para conseguir.
    const tipos = new Set(r.items.filter((i) => i.titulo.startsWith(MARCA)).map((i) => i.tipo));
    expect(tipos.size).toBeGreaterThanOrEqual(5);
  });

  it("sin texto no es un error: es cero, y lo dice", async () => {
    const r = await buscar("");
    expect(r.items).toHaveLength(0);
    expect(r.consulta).toBeNull();
    expect(r.minimo).toBe(2);
  });

  it("lo que alguien escriba no llega a ser sintaxis ni rompe nada", async () => {
    const r = await buscar("'; DROP TABLE need; --");
    expect(Array.isArray(r.items)).toBe(true);
    // La tabla sigue ahí. Si el texto llegara crudo al parser de tsquery, esto
    // habría sido un 500 mucho antes de llegar a un DROP; el 200 es la prueba.
    const quedan = await migrador.query(`SELECT count(*)::text AS n FROM need`);
    expect(Number((quedan.rows[0] as { n: string }).n)).toBeGreaterThan(0);
  });

  it("sin sesión no hay buscador", async () => {
    const res = await fetch(`${baseUrl}/api/v1/search?q=riego`);
    expect(res.status).toBe(401);
  });
});
