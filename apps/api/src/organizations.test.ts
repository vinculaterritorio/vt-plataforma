/**
 * Directorio de organizaciones — lo que RF-003 necesita para ser operable.
 *
 * Relacionar organizaciones con un proyecto exige poder encontrarlas, y el unico
 * listado que existia -/admin/organizations- pide `platform.admin`. Un gestor
 * institucional no puede llamarlo, asi que la pantalla habria tenido que pedir un
 * uuid a mano, que no es una pantalla.
 *
 * Devuelve solo id y nombre legal. `organization` no esta bajo RLS a proposito
 * (plano de identidad global, ADR-045): el ecosistema es publico entre sus
 * miembros. Lo que sigue protegido por RLS es todo lo que cuelga de cada una.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import {
  MARIA_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  ORG_UNACH,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";
import { Pool } from "pg";
import {
  NUBLE_Y_BIOBIO_PUBLICABLES,
  sembrarOrganizaciones,
  type CeldasSembradas,
} from "./pruebas/celdas-territoriales";

const SID = "5f000000-0000-4000-8000-00000000f001";
const SID_SIN_CONTEXTO = "5f000000-0000-4000-8000-00000000f002";

describe("GET /organizations", () => {
  let app: INestApplication;
  let baseUrl: string;

  const pedir = (ruta: string, sid: string) =>
    fetch(`${baseUrl}/api/v1${ruta}`, { headers: { cookie: `vt_sid=${sid}` } });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    const svc = app.get(SessionService);
    await svc.registerFixture(SID, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
    });
    await svc.registerFixture(SID_SIN_CONTEXTO, { identityId: MARIA_VT_IDENTITY });
  });

  afterAll(async () => {
    await app.close();
    await closePool();
  });

  it("lista organizaciones con nombre, no solo identificadores", async () => {
    const res = await pedir("/organizations", SID);
    expect(res.status).toBe(200);
    const filas = (await res.json()) as { id: string; legalName: string }[];
    expect(filas.length).toBeGreaterThan(1);
    expect(filas.every((o) => typeof o.legalName === "string" && o.legalName.length > 0)).toBe(true);
  });

  it("no devuelve nada mas que id y nombre", async () => {
    // El directorio es para elegir una contraparte, no para inspeccionar el
    // ecosistema. Cada campo extra es una decision que nadie tomo.
    const filas = (await (await pedir("/organizations", SID)).json()) as Record<string, unknown>[];
    expect(Object.keys(filas[0]!).sort()).toEqual(["id", "legalName"]);
  });

  it("el filtro por texto acota, y no es una lista vacia por accidente", async () => {
    const todas = (await (await pedir("/organizations", SID)).json()) as { legalName: string }[];
    const objetivo = todas[0]!.legalName.slice(0, 6);
    const filtradas = (await (await pedir(
      `/organizations?q=${encodeURIComponent(objetivo)}`,
      SID,
    )).json()) as { legalName: string }[];

    expect(filtradas.length).toBeGreaterThan(0);
    expect(filtradas.length).toBeLessThanOrEqual(todas.length);
    expect(filtradas.every((o) => o.legalName.toLowerCase().includes(objetivo.toLowerCase()))).toBe(
      true,
    );
  });

  it("un texto que no existe da lista vacia, no un error", async () => {
    const res = await pedir("/organizations?q=zzzzzzzznoexiste", SID);
    expect(res.status).toBe(200);
    expect((await res.json()) as unknown[]).toEqual([]);
  });

  it("encuentra pese a la ene: buscar 'nuble' halla 'Secretaria Tecnica Nuble'", async () => {
    // Un `legal_name ILIKE '%nuble%'` NO lo encuentra —la Ñ no es 'n'— y a
    // escala nacional ademas hace scan secuencial. El tsvector con indice GIN
    // (columna `busqueda`, misma normalizacion de la eñe que indexa) si.
    const filas = (await (await pedir("/organizations?q=nuble", SID)).json()) as {
      legalName: string;
    }[];
    expect(filas.some((o) => /Ñuble/.test(o.legalName))).toBe(true);
  });

  it("sin contexto activo el guard deniega", async () => {
    // El directorio no es publico: hace falta una membresia vigente y un
    // contexto elegido, igual que el resto del dominio (ADR-027).
    expect((await pedir("/organizations", SID_SIN_CONTEXTO)).status).toBe(403);
  });

  it("sin sesion es 401", async () => {
    const res = await fetch(`${baseUrl}/api/v1/organizations`);
    expect(res.status).toBe(401);
  });

  // ------------------------------------------------- el tope deja de ser mudo

  it("dice CUANTAS hay, no solo cuantas devuelve", async () => {
    // Sin esta cabecera, cincuenta de cincuenta y cincuenta de ochenta se leen
    // igual. El front ya sabia leerla (`getConTotal`) y el API no la emitia.
    const res = await pedir("/organizations?limit=1", SID);
    expect(res.status).toBe(200);
    const filas = (await res.json()) as unknown[];
    expect(filas.length).toBe(1);

    const total = Number(res.headers.get("X-Total-Count"));
    expect(Number.isFinite(total)).toBe(true);
    // El lado que da valor al control: hay MAS de las devueltas, y se dice.
    expect(total).toBeGreaterThan(filas.length);
    expect(res.headers.get("X-Limit")).toBe("1");
    expect(res.headers.get("X-Offset")).toBe("0");
  });

  it("el total cuenta con el MISMO filtro, no el total de la tabla", async () => {
    // Un total que ignorase el filtro seria peor que no dar ninguno: pareceria
    // una respuesta y diria que faltan filas que no existen.
    const todas = Number(
      (await pedir("/organizations?limit=1", SID)).headers.get("X-Total-Count"),
    );
    const res = await pedir("/organizations?q=zzzz-no-existe-zzzz", SID);
    expect((await res.json()) as unknown[]).toEqual([]);
    expect(Number(res.headers.get("X-Total-Count"))).toBe(0);
    expect(todas).toBeGreaterThan(0);
  });

  it("offset pagina de verdad: la segunda pagina no repite la primera", async () => {
    const a = (await (await pedir("/organizations?limit=1&offset=0", SID)).json()) as {
      id: string;
    }[];
    const b = (await (await pedir("/organizations?limit=1&offset=1", SID)).json()) as {
      id: string;
    }[];
    expect(a[0]!.id).not.toBe(b[0]!.id);
  });

  // ------------------------------------------------------ la ficha de una sola

  it("la ficha de una organizacion se pide, no se busca dentro del listado", async () => {
    const res = await pedir(`/organizations/${ORG_UNACH}`, SID);
    expect(res.status).toBe(200);
    const ficha = (await res.json()) as Record<string, unknown>;
    expect(ficha.id).toBe(ORG_UNACH);
    expect(typeof ficha.legalName).toBe("string");
    // Los campos de ficha existen aunque esten vacios: `null` es «no se lleno»,
    // y ausente seria «esta pantalla no lo sabe».
    for (const clave of ["abbreviation", "region", "email", "website", "description"]) {
      expect(clave in ficha).toBe(true);
    }
  });

  // ─────────────────────────────── El filtro territorial (catálogo 0057)

  it("la ficha resuelve la región por el CATÁLOGO, no por el texto libre", async () => {
    /*
     * El corpus tiene comunas y NO tiene `region` en texto. Antes del 19-09-2026
     * esta ficha leía la columna de texto, así que las cinco organizaciones salían
     * ubicadas en el mapa y VACÍAS aquí: dos pantallas del mismo producto en
     * desacuerdo sobre dónde está una institución.
     */
    const ficha = (await (await pedir(`/organizations/${ORG_UNACH}`, SID)).json()) as {
      region: string | null;
      comuna: string | null;
      comunaCut: string | null;
    };
    expect(ficha.comunaCut).toBe("16101");
    expect(ficha.comuna).toBe("Chillán");
    // Y la región sale del catálogo aunque `organization.region` esté vacía.
    expect(ficha.region).toBe("Ñuble");
  });

  /*
   * EL FILTRO TERRITORIAL LLEVA UMBRAL — decisión del dueño del 06-10-2026, #281.
   *
   * Con el corpus a secas (cinco organizaciones en todo el país) ningún recorte
   * por región o comuna llega a k = 5 y el directorio lo calla. Estas pruebas
   * miden que el filtro FILTRA, así que ponen organizaciones suficientes para
   * que Ñuble y Biobío sean publicables; que lo que no llega a k se calla se
   * mide en `directorio-small-n-http.test.ts`.
   */
  describe("filtro territorial, sobre celdas publicables", () => {
  let migrador: Pool;
  let sembradas: CeldasSembradas;
  const enLaBase = async (donde: string, valores: unknown[]): Promise<number> =>
    Number(
      (await migrador.query<{ n: number }>(`SELECT count(*)::int AS n FROM organization WHERE ${donde}`, valores))
        .rows[0]!.n,
    );

  beforeAll(async () => {
    migrador = new Pool({ connectionString: process.env.DATABASE_MIGRATION_URL!, max: 1 });
    sembradas = await sembrarOrganizaciones(migrador, "directorio", NUBLE_Y_BIOBIO_PUBLICABLES);
  });

  afterAll(async () => {
    await sembradas?.retirar();
    await migrador.end();
  });

  it("filtra por región, y el TOTAL se cuenta con el mismo filtro", async () => {
    const res = await pedir("/organizations?region=16&limit=200", SID);
    expect(res.status).toBe(200);
    const filas = (await res.json()) as { id: string; legalName: string }[];
    // UnACh y Secretaría Técnica Ñuble, del corpus, más las sembradas.
    const hay = await enLaBase(`left(comuna_cut, 2) = $1`, ["16"]);
    expect(hay).toBeGreaterThanOrEqual(18);
    expect(filas.length).toBe(hay);
    expect(filas.map((f) => f.legalName).join(" ")).toMatch(/Adventista/);
    expect(filas.map((f) => f.legalName).join(" ")).not.toMatch(/Biobío/);
    /*
     * El total con el MISMO filtro. Es el defecto clásico de este sitio: un total
     * calculado sobre otra condición no es un error visible --sale un número y
     * nadie sospecha-- y aquí esa cifra es lo que dice si lo devuelto son todas.
     */
    expect(res.headers.get("X-Total-Count")).toBe(String(hay));
  });

  it("filtra por comuna, que es la precisión que la región no da", async () => {
    const res = await pedir("/organizations?comuna=16101&limit=200", SID);
    const filas = (await res.json()) as unknown[];
    const enChillan = await enLaBase(`comuna_cut = $1`, ["16101"]);
    // Menos que la región entera: San Carlos también es Ñuble y no entra.
    expect(enChillan).toBeLessThan(await enLaBase(`left(comuna_cut, 2) = $1`, ["16"]));
    expect(filas.length).toBe(enChillan);
    const otra = await pedir("/organizations?comuna=08101&limit=200", SID);
    expect(((await otra.json()) as unknown[]).length).toBe(await enLaBase(`comuna_cut = $1`, ["08101"]));
  });

  it("el texto y el territorio se combinan, no se pisan", async () => {
    // «universidad» hay dos, pero sólo una en Ñuble.
    const soloTexto = await pedir("/organizations?q=universidad", SID);
    expect(((await soloTexto.json()) as unknown[]).length).toBe(2);
    const conRegion = await pedir("/organizations?q=universidad&region=16", SID);
    const filas = (await conRegion.json()) as { legalName: string }[];
    expect(filas.length).toBe(1);
    expect(filas[0]!.legalName).toMatch(/Adventista/);
    expect(conRegion.headers.get("X-Total-Count")).toBe("1");
  });

  it("región y comuna en desacuerdo no dan filas, y no gana una en silencio", async () => {
    // Chillán (Ñuble) pedida dentro de Biobío: ninguna de las dos se impone.
    const res = await pedir("/organizations?region=08&comuna=16101", SID);
    expect(res.status).toBe(200);
    expect(((await res.json()) as unknown[]).length).toBe(0);
    // Desde #281 un recorte vacío se calla igual que uno bajo k: ni «0».
    expect(res.headers.get("X-Total-Count")).toBeNull();
    expect(res.headers.get("X-Small-N-Suprimido")).toBe("true");
  });
  });

  it("una región inventada es 400, NO una lista vacía", async () => {
    /*
     * Contestar «cero organizaciones» a la región 99 afirma algo sobre el país que
     * no es verdad: no es que no haya ninguna, es que esa región no existe.
     */
    const res = await pedir("/organizations?region=99", SID);
    expect(res.status).toBe(400);
    expect((await res.json()).error.message).toMatch(/territorio\/regiones/);
  });

  it("y una comuna mal formada también, con el mensaje que dice dónde mirar", async () => {
    const res = await pedir("/organizations?comuna=16-101", SID);
    expect(res.status).toBe(400);
    expect((await res.json()).error.message).toMatch(/5 dígitos/);
  });

  it("un id que no existe es 404, no una ficha vacia", async () => {
    const res = await pedir("/organizations/00000000-0000-4000-8000-999999999999", SID);
    expect(res.status).toBe(404);
  });

  it("un id que no es uuid es 404 y no un 500 del motor", async () => {
    // Sin la comprobacion previa, `$1::uuid` revienta con 22P02 y el cliente ve
    // «error interno» cuando lo que pasa es que pidio algo que no existe.
    const res = await pedir("/organizations/no-soy-un-uuid", SID);
    expect(res.status).toBe(404);
  });

  it("sin contexto activo no se ve el directorio ni la ficha", async () => {
    expect((await pedir("/organizations", SID_SIN_CONTEXTO)).status).not.toBe(200);
    expect((await pedir(`/organizations/${ORG_UNACH}`, SID_SIN_CONTEXTO)).status).not.toBe(200);
  });

  // ------------------------------------------------------------ quien escribe

  it("editar la ficha NO es de cualquiera con contexto", async () => {
    // Maria es gestora institucional, no administradora de plataforma. El lado
    // que debe fallar, y sin el los demas no prueban nada.
    const res = await fetch(`${baseUrl}/api/v1/admin/organizations/${ORG_UNACH}`, {
      method: "PATCH",
      headers: { cookie: `vt_sid=${SID}`, "content-type": "application/json" },
      body: JSON.stringify({ region: "Nuble" }),
    });
    expect(res.status).toBe(403);
  });
});
