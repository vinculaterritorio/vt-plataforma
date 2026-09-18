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
    await app.listen(0);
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
