/**
 * #296 — El territorio de una necesidad es una COMUNA del catálogo, no un texto.
 *
 * Por HTTP y con PostgreSQL real. Los códigos territoriales (CUT) de la prueba
 * se LEEN del catálogo `comuna` de la base; aquí sólo se escribe el nombre con
 * el que se buscan. Un CUT escrito a mano ya salió mal dos veces el 01-10-2026
 * (16101 es Chillán y 16110 no existe; San Carlos es otro), que es justo el
 * defecto que esta issue cierra.
 *
 * Lo que se mide:
 *
 *  T-1  Escritura con CUT: se guarda en `need.commune_cut` y `territory` pasa a
 *       ser el nombre OFICIAL, mande lo que mande el cliente en `territory`.
 *  T-2  CUT inexistente o mal formado: 400 `VT_VALIDATION_FAILED` con
 *       `details[0].field = "communeCut"`. Nunca 500 (la clave foránea lo
 *       rechazaría con 23503 si se llegara a la base).
 *  T-3  `communeCut: null` limpia.
 *  T-4  Cliente antiguo (sólo `territory`): igual que antes.
 *  T-5  Lectura: ficha y listado traen `communeCut` y los derivados.
 *  T-6  Aislamiento: la necesidad ajena sigue siendo un 404.
 *  T-7  Indicadores: `porTerritorio` agrupa por CUT; «Chillán» y «Chillan» con
 *       el mismo CUT son UNA celda, y la celda DICE su CUT.
 *  T-8  Filtros del listado: por comuna (CUT) y por si el territorio tiene
 *       código, es texto sin conciliar o no se indicó.
 *  T-9  Exportación CSV: el código de la comuna y su región salen en columnas
 *       propias, y la descarga respeta los mismos filtros.
 *  T-10 El supuesto que hace equivalentes «agrupar por nombre oficial» y
 *       «agrupar por CUT»: en el catálogo no hay dos comunas con el mismo nombre.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { afirmarSinResiduos, borrarOrganizacionesSembradas } from "./pruebas/sin-residuos";
import { escucharEnLoopback } from "./pruebas/escuchar";
import {
  MARIA_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  ORG_UNACH,
  RODRIGO_VT_IDENTITY,
} from "./mocks/mock-corpus";
import { OTROS_TERRITORIOS } from "./modules/analytics/snapshot.service";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

/** Dos organizaciones propias: la de escritura y la del snapshot, que así sale exacto. */
const ORG = "c2960000-0000-4000-8000-000000000001";
const ORG_SNAPSHOT = "c2960000-0000-4000-8000-000000000002";
const MEMBRESIA = "c2960000-0000-4000-8000-000000000011";
const MEMBRESIA_SNAPSHOT = "c2960000-0000-4000-8000-000000000012";
const SID = "c2960000-0000-4000-8000-0000000000a1";
const SID_SNAPSHOT = "c2960000-0000-4000-8000-0000000000a2";
const SID_AJENA = "c2960000-0000-4000-8000-0000000000a3";
/** Quien exporta: `need.export` no lo tiene el representante empresarial. */
const MEMBRESIA_GESTOR = "c2960000-0000-4000-8000-000000000013";
const SID_GESTOR = "c2960000-0000-4000-8000-0000000000a4";

const RUN = `t296-${Date.now().toString(36)}`;

interface Necesidad {
  id: string;
  territory: string | null;
  communeCut: string | null;
  communeName: string | null;
  regionCode: string | null;
  regionName: string | null;
  version: number;
}
interface CuerpoDeError {
  error: { code: string; message: string; details?: { field?: string }[] };
}
interface Comuna {
  cut: string;
  nombre: string;
  region_codigo: string;
  region_nombre: string;
}

describe("#296: el territorio de la necesidad es una comuna del catálogo", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  let chillan: Comuna;
  let sanCarlos: Comuna;
  let cutInexistente: string;
  const creadas: string[] = [];

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json", ...(init.headers ?? {}) },
    });

  /** Sector válido del catálogo: calidad en origen (dueño 17-12-2026). */
  const SECTOR = "salud";
  const crear = async (cuerpo: Record<string, unknown>, sid = SID) => {
    const res = await pedir("/needs", sid, {
      method: "POST",
      body: JSON.stringify({
        title: `${RUN} necesidad`,
        description: "texto de origen",
        ...cuerpo,
      }),
    });
    return res;
  };
  /** 400 de validación que nombra la comuna (compartido por T-2 y T-4). */
  const esperar400 = async (res: Response, campo = "communeCut") => {
    const cuerpo = (await res.json()) as CuerpoDeError;
    expect(res.status, JSON.stringify(cuerpo)).toBe(400);
    expect(cuerpo.error.code).toBe("VT_VALIDATION_FAILED");
    expect(cuerpo.error.details?.[0]?.field).toBe(campo);
    return cuerpo;
  };

  /** Alta válida de empresa: comuna del catálogo + sector (salvo que el cuerpo los anule a propósito). */
  const crearBien = async (cuerpo: Record<string, unknown> = {}) => {
    const res = await crear({ communeCut: sanCarlos.cut, sectorCode: SECTOR, ...cuerpo });
    expect(res.status, await res.clone().text()).toBe(201);
    const n = (await res.json()) as Necesidad;
    creadas.push(n.id);
    return n;
  };
  const guardar = (id: string, cuerpo: Record<string, unknown>, sid = SID) =>
    pedir(`/needs/${id}`, sid, { method: "PATCH", body: JSON.stringify(cuerpo) });

  const enBase = async (id: string) =>
    (
      await migrador.query<{ territory: string | null; commune_cut: string | null }>(
        `SELECT territory, commune_cut FROM need WHERE id = $1`,
        [id],
      )
    ).rows[0]!;

  const comunaPorNombre = async (nombre: string): Promise<Comuna> => {
    const r = await migrador.sinTenant<Comuna>(
      `SELECT c.cut, c.nombre, c.region_codigo, r.nombre_corto AS region_nombre
         FROM comuna c JOIN region r ON r.codigo = c.region_codigo
        WHERE c.nombre = $1`,
      [nombre],
    );
    expect(r.rows, `el catálogo debe traer exactamente una comuna «${nombre}»`).toHaveLength(1);
    return r.rows[0]!;
  };

  beforeAll(async () => {
    migrador = migradorConTenant(ORG, URL_MIGRADOR);
    for (const [org, membresia, nombre] of [
      [ORG, MEMBRESIA, "Prueba #296 territorio"],
      [ORG_SNAPSHOT, MEMBRESIA_SNAPSHOT, "Prueba #296 snapshot"],
    ] as const) {
      await migrador.comoOrg(
        org,
        `INSERT INTO organization (id, legal_name, kind) VALUES ($1, $2, 'empresa')
         ON CONFLICT (id) DO NOTHING`,
        [org, nombre],
      );
      await migrador.comoOrg(
        org,
        `INSERT INTO membership (id, vt_identity_id, organization_id, role)
         VALUES ($1, $2, $3, 'representante_empresarial') ON CONFLICT (id) DO NOTHING`,
        [membresia, RODRIGO_VT_IDENTITY, org],
      );
    }

    chillan = await comunaPorNombre("Chillán");
    sanCarlos = await comunaPorNombre("San Carlos");
    // Un código con la forma correcta que el catálogo NO tiene: se busca, no se supone.
    cutInexistente = (
      await migrador.sinTenant<{ cut: string }>(
        `SELECT lpad(g::text, 5, '0') AS cut FROM generate_series(99999, 90000, -1) g
          WHERE NOT EXISTS (SELECT 1 FROM comuna c WHERE c.cut = lpad(g::text, 5, '0')) LIMIT 1`,
      )
    ).rows[0]!.cut;

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    baseUrl = await escucharEnLoopback(app);

    const svc = app.get(SessionService);
    await svc.registerFixture(SID, {
      identityId: RODRIGO_VT_IDENTITY,
      organizationId: ORG,
      membershipId: MEMBRESIA,
      role: "representante_empresarial",
    });
    await svc.registerFixture(SID_SNAPSHOT, {
      identityId: RODRIGO_VT_IDENTITY,
      organizationId: ORG_SNAPSHOT,
      membershipId: MEMBRESIA_SNAPSHOT,
      role: "representante_empresarial",
    });
    // #333 (0085): una gestora institucional en una EMPRESA es una membresía
    // ANTERIOR a la regla (ahí el rol es representante_empresarial). La prueba
    // la necesita para medir qué puede y qué no puede el gestor sobre la
    // necesidad de esa organización. Ver pruebas/anterior-a-la-regla.ts.
    await migrador.anteriorALaRegla(
      ORG,
      `INSERT INTO membership (id, vt_identity_id, organization_id, role)
       VALUES ($1, $2, $3, 'gestor_institucional') ON CONFLICT (id) DO NOTHING`,
      [MEMBRESIA_GESTOR, MARIA_VT_IDENTITY, ORG],
    );
    await svc.registerFixture(SID_GESTOR, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG,
      membershipId: MEMBRESIA_GESTOR,
      role: "gestor_institucional",
    });
    await svc.registerFixture(SID_AJENA, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
      role: "gestor_institucional",
    });
  });

  afterAll(async () => {
    // Todo lo de las dos organizaciones de prueba, y ellas mismas con su
    // bitácora (#404): hasta el 19-10 se quedaban, con nombre sin marca de
    // corrida, y tumbaban VT-SEC-SDLC-001. Sin `.catch`: un borrado que falla
    // pone el fichero en rojo y dice qué clave foránea falta.
    for (const org of [ORG, ORG_SNAPSHOT]) {
      await migrador.comoOrg(org, `DELETE FROM field_origin WHERE organization_id = $1`, [org]);
      await migrador.comoOrg(org, `DELETE FROM need WHERE organization_id = $1`, [org]);
      await migrador.sinTenant(`DELETE FROM vt_session WHERE organization_id = $1`, [org]);
      await migrador.comoOrg(org, `DELETE FROM membership WHERE organization_id = $1`, [org]);
    }
    await borrarOrganizacionesSembradas(migrador, [ORG, ORG_SNAPSHOT]);
    await afirmarSinResiduos(migrador, "territorio-de-necesidad-http", { organizaciones: [ORG, ORG_SNAPSHOT] });
    await migrador.end();
    await app.close();
    await closePool();
  });

  describe("T-1: escribir con CUT guarda el código y deriva el nombre", () => {
    it("POST con communeCut: commune_cut en la base y territory = nombre oficial", async () => {
      const n = await crearBien({ communeCut: sanCarlos.cut });

      expect(n.communeCut).toBe(sanCarlos.cut);
      expect(n.territory).toBe(sanCarlos.nombre);
      expect(await enBase(n.id)).toEqual({ territory: sanCarlos.nombre, commune_cut: sanCarlos.cut });
    });

    it("si vienen los dos y no casan, manda el CUT: el texto del cliente no se guarda", async () => {
      const n = await crearBien({ communeCut: sanCarlos.cut, territory: "Chillan" });

      expect(n.communeCut).toBe(sanCarlos.cut);
      expect(n.territory, "territory sale del catálogo, no del cuerpo").toBe(sanCarlos.nombre);
      expect(await enBase(n.id)).toEqual({ territory: sanCarlos.nombre, commune_cut: sanCarlos.cut });
    });

    it("PATCH con communeCut cambia la comuna y el nombre con ella", async () => {
      const n = await crearBien({ communeCut: sanCarlos.cut });
      const res = await guardar(n.id, { communeCut: chillan.cut, territory: "otra cosa" });

      expect(res.status, await res.clone().text()).toBe(200);
      const guardada = (await res.json()) as Necesidad;
      expect(guardada.communeCut).toBe(chillan.cut);
      expect(guardada.territory).toBe(chillan.nombre);
      expect(await enBase(n.id)).toEqual({ territory: chillan.nombre, commune_cut: chillan.cut });
    });

    it("el territorio puesto por CUT queda marcado como escrito a mano (VT-M12-RF-010)", async () => {
      const n = await crearBien({ communeCut: chillan.cut });
      const ficha = (await (await pedir(`/needs/${n.id}`, SID)).json()) as {
        fieldOrigins: Record<string, string>;
      };
      expect(ficha.fieldOrigins.territory).toBe("manual");
    });
  });

  describe("T-2: un CUT que no vale es un 400 con el campo, nunca un 500", () => {

    it("POST con un CUT bien formado que no está en el catálogo", async () => {
      const antes = (await migrador.query(`SELECT count(*)::int AS n FROM need`)).rows[0]!.n;
      const cuerpo = await esperar400(
        await crear({ communeCut: cutInexistente, sectorCode: SECTOR }),
      );
      // El valor rechazado no se devuelve: sería darle al cliente un sitio donde pintarse.
      expect(JSON.stringify(cuerpo)).not.toContain(cutInexistente);
      const despues = (await migrador.query(`SELECT count(*)::int AS n FROM need`)).rows[0]!.n;
      expect(despues, "un 400 no deja fila").toBe(antes);
    });

    it("PATCH con un CUT inexistente no cambia nada", async () => {
      const n = await crearBien({ communeCut: sanCarlos.cut });
      await esperar400(await guardar(n.id, { communeCut: cutInexistente, title: "no debe guardarse" }));
      expect(await enBase(n.id)).toEqual({ territory: sanCarlos.nombre, commune_cut: sanCarlos.cut });
    });

    for (const [nombre, valor] of [
      ["cuatro dígitos", "1630"],
      ["letras", "abcde"],
      ["un número y no una cadena", 16301],
      ["una lista", ["16301"]],
      ["un nombre de comuna", "San Carlos"],
    ] as const) {
      it(`POST con ${nombre}`, async () => {
        await esperar400(await crear({ communeCut: valor, sectorCode: SECTOR }));
      });
    }
  });

  describe("T-3: communeCut null limpia", () => {
    it("una necesidad con comuna queda sin comuna y sin el nombre que salía de ella", async () => {
      const n = await crearBien({ communeCut: sanCarlos.cut });
      const res = await guardar(n.id, { communeCut: null });

      expect(res.status, await res.clone().text()).toBe(200);
      const guardada = (await res.json()) as Necesidad;
      expect(guardada.communeCut).toBeNull();
      expect(guardada.communeName).toBeNull();
      expect(guardada.regionCode).toBeNull();
      expect(guardada.territory).toBeNull();
      expect(await enBase(n.id)).toEqual({ territory: null, commune_cut: null });
    });

    it("una necesidad antigua SIN comuna conserva su texto libre: null no borra lo que no puso", async () => {
      // Histórico: se crea con calidad en origen y luego se deja como texto libre.
      const n = await crearBien();
      await guardar(n.id, { communeCut: null, territory: "Valle del Itata" });
      const res = await guardar(n.id, { communeCut: null });

      expect(res.status).toBe(200);
      expect(await enBase(n.id)).toEqual({ territory: "Valle del Itata", commune_cut: null });
    });

    it("null con un texto al lado: queda el texto, sin comuna", async () => {
      const n = await crearBien({ communeCut: sanCarlos.cut });
      const res = await guardar(n.id, { communeCut: null, territory: "Valle del Itata" });

      expect(res.status).toBe(200);
      expect(await enBase(n.id)).toEqual({ territory: "Valle del Itata", commune_cut: null });
    });
  });

  describe("T-4: calidad en origen y cliente que aún manda territory", () => {
    it("POST sin communeCut: 400 con el campo (calidad en origen)", async () => {
      const cuerpo = await esperar400(await crear({ sectorCode: SECTOR, territory: "Chillan" }));
      expect(cuerpo.error.details?.[0]?.field).toBe("communeCut");
    });

    it("POST sin sectorCode: 400 con el campo (calidad en origen)", async () => {
      const cuerpo = await esperar400(await crear({ communeCut: sanCarlos.cut }), "sectorCode");
      expect(cuerpo.error.details?.[0]?.field).toBe("sectorCode");
    });

    it("POST con comuna y sector: territory libre no sustituye el nombre oficial del CUT", async () => {
      const n = await crearBien({ territory: "  Chillan  " });

      expect(n.communeCut).toBe(sanCarlos.cut);
      expect(n.territory).toBe(sanCarlos.nombre);
      expect(await enBase(n.id)).toEqual({ territory: sanCarlos.nombre, commune_cut: sanCarlos.cut });
    });

    it("PATCH sólo con un texto DISTINTO: cambia el texto y suelta el código, que ya no lo describe", async () => {
      const n = await crearBien({ communeCut: sanCarlos.cut });
      const res = await guardar(n.id, { territory: "sector norte" });

      expect(res.status).toBe(200);
      // Antes conservaba el código: la ficha decía «sector norte» y el snapshot
      // seguía contando San Carlos.
      expect(await enBase(n.id)).toEqual({ territory: "sector norte", commune_cut: null });
    });

    it("PATCH sólo con el MISMO nombre oficial: no pierde el código", async () => {
      const n = await crearBien({ communeCut: sanCarlos.cut });
      const res = await guardar(n.id, { territory: sanCarlos.nombre });

      expect(res.status).toBe(200);
      expect(await enBase(n.id)).toEqual({ territory: sanCarlos.nombre, commune_cut: sanCarlos.cut });
    });

    it("PATCH que no nombra el territorio no lo toca (guardado progresivo)", async () => {
      const n = await crearBien({ communeCut: sanCarlos.cut });
      const res = await guardar(n.id, { title: `${RUN} otro título` });

      expect(res.status).toBe(200);
      expect(await enBase(n.id)).toEqual({ territory: sanCarlos.nombre, commune_cut: sanCarlos.cut });
    });
  });

  describe("el título cumple el tope que promete el contrato (dictamen BE, H-01)", () => {
    it("301 caracteres: 400 con el campo, y no se crea nada", async () => {
      const res = await crear({
        title: "x".repeat(301),
        description: `${RUN} título largo`,
        communeCut: sanCarlos.cut,
        sectorCode: SECTOR,
      });
      expect(res.status).toBe(400);
      const cuerpo = (await res.json()) as { error: { code: string; details?: { field?: string }[] } };
      expect(cuerpo.error.code).toBe("VT_VALIDATION_FAILED");
      expect(cuerpo.error.details?.[0]?.field).toBe("title");
    });

    it("300 caracteres exactos sí entran", async () => {
      const res = await crear({
        title: "y".repeat(300),
        description: `${RUN} título justo`,
        communeCut: sanCarlos.cut,
        sectorCode: SECTOR,
      });
      expect(res.status).toBe(201);
      if (res.status === 201) {
        const n = (await res.json()) as Necesidad;
        creadas.push(n.id);
      }
    });
  });

  describe("T-5: la lectura trae el código y lo que se deriva del catálogo", () => {
    it("GET /needs/:id con comuna: communeCut, communeName, regionCode y regionName", async () => {
      const n = await crearBien({ communeCut: sanCarlos.cut });
      const res = await pedir(`/needs/${n.id}`, SID);

      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({
        territory: sanCarlos.nombre,
        communeCut: sanCarlos.cut,
        communeName: sanCarlos.nombre,
        regionCode: sanCarlos.region_codigo,
        regionName: sanCarlos.region_nombre,
      });
    });

    it("GET /needs/:id sin comuna: los cuatro en null y territory como estaba", async () => {
      const n = await crearBien();
      await guardar(n.id, { communeCut: null, territory: "Valle del Itata" });
      expect(await (await pedir(`/needs/${n.id}`, SID)).json()).toMatchObject({
        territory: "Valle del Itata",
        communeCut: null,
        communeName: null,
        regionCode: null,
        regionName: null,
      });
    });

    it("el listado trae los mismos campos en cada fila", async () => {
      const conComuna = await crearBien({ communeCut: chillan.cut });
      const sinComuna = await crearBien();
      await guardar(sinComuna.id, { communeCut: null, territory: "Valle del Itata" });
      const res = await pedir(`/needs?limit=200`, SID);

      expect(res.status).toBe(200);
      const filas = (await res.json()) as Necesidad[];
      expect(filas.find((f) => f.id === conComuna.id)).toMatchObject({
        territory: chillan.nombre,
        communeCut: chillan.cut,
        communeName: chillan.nombre,
        regionCode: chillan.region_codigo,
        regionName: chillan.region_nombre,
      });
      expect(filas.find((f) => f.id === sinComuna.id)).toMatchObject({
        territory: "Valle del Itata",
        communeCut: null,
        communeName: null,
        regionCode: null,
        regionName: null,
      });
    });
  });

  describe("T-6: el aislamiento por organización no cambia", () => {
    it("la necesidad de otra organización es un 404 al leer y al guardar su comuna", async () => {
      const n = await crearBien({ communeCut: sanCarlos.cut });

      const lectura = await pedir(`/needs/${n.id}`, SID_AJENA);
      expect(lectura.status).toBe(404);

      const escritura = await guardar(n.id, { communeCut: chillan.cut }, SID_AJENA);
      expect(escritura.status).toBe(404);
      expect(await enBase(n.id), "la escritura ajena no cambió la fila").toEqual({
        territory: sanCarlos.nombre,
        commune_cut: sanCarlos.cut,
      });
    });

    it("con un CUT inexistente sobre una necesidad ajena tampoco se distingue: 404", async () => {
      const n = await crearBien({ communeCut: sanCarlos.cut });
      const res = await guardar(n.id, { communeCut: cutInexistente }, SID_AJENA);
      expect(res.status, "un 400 aquí diría que la necesidad existe").toBe(404);
    });
  });

  describe("T-7: porTerritorio agrupa por comuna, no por cómo se escribió", () => {
    it("«Chillán» y «Chillan» con el mismo CUT son UNA celda; el texto sin comuna sigue aparte", async () => {
      const sembrar = (territory: string | null, cut: string | null, cuantas: number) =>
        migrador.comoOrg(
          ORG_SNAPSHOT,
          `INSERT INTO need (organization_id, created_by, title, territory, commune_cut)
           SELECT $1, $2, $3 || ' ' || g, $4, $5 FROM generate_series(1, $6::int) g`,
          [ORG_SNAPSHOT, RODRIGO_VT_IDENTITY, `${RUN} snapshot`, territory, cut, cuantas],
        );
      // Tres y tres: cada grafía sola queda bajo k = 5 y juntas lo superan.
      await sembrar("Chillán", chillan.cut, 3);
      await sembrar("Chillan", chillan.cut, 3);
      // Texto libre sin comuna: se agrupa por texto, como siempre.
      await sembrar("Valle del Itata", null, 5);
      // Dos celdas bajo k, una con comuna y otra sin territorio: van al grupo.
      await sembrar(sanCarlos.nombre, sanCarlos.cut, 2);
      await sembrar(null, null, 3);

      const res = await pedir(`/indicators/snapshot`, SID_SNAPSHOT);
      expect(res.status, await res.clone().text()).toBe(200);
      const { porTerritorio } = (await res.json()) as {
        porTerritorio: { territorio: string; communeCut: string | null; total: number | null }[];
      };

      // Vista interna: totales reales por etiqueta, sin agrupar bajo k.
      expect(porTerritorio).toEqual(
        expect.arrayContaining([
          { territorio: chillan.nombre, communeCut: chillan.cut, total: 6 },
          { territorio: "Valle del Itata", communeCut: null, total: 5 },
          { territorio: sanCarlos.nombre, communeCut: sanCarlos.cut, total: 2 },
          { territorio: "Sin territorio", communeCut: null, total: 3 },
        ]),
      );
      expect(porTerritorio.some((c) => c.territorio === OTROS_TERRITORIOS)).toBe(false);
    });
  });

  describe("T-8: el listado se filtra por comuna (CUT) y por el tipo de territorio", () => {
    let conComuna: Necesidad;
    let otraComuna: Necesidad;
    let texto: Necesidad;
    let sinNada: Necesidad;

    beforeAll(async () => {
      conComuna = await crearBien({ title: `${RUN} filtro san carlos`, communeCut: sanCarlos.cut });
      otraComuna = await crearBien({ title: `${RUN} filtro chillan`, communeCut: chillan.cut });
      texto = await crearBien({ title: `${RUN} filtro texto` });
      await guardar(texto.id, { communeCut: null, territory: "Valle del Itata" });
      texto = { ...texto, communeCut: null, territory: "Valle del Itata" };
      sinNada = await crearBien({ title: `${RUN} filtro nada` });
      await guardar(sinNada.id, { communeCut: null, territory: null });
      sinNada = { ...sinNada, communeCut: null, territory: null };
    });

    const listar = async (consulta: string) => {
      const res = await pedir(`/needs?limit=200&${consulta}`, SID);
      expect(res.status, await res.clone().text()).toBe(200);
      const filas = (await res.json()) as Necesidad[];
      return { ids: filas.map((f) => f.id), filas, total: Number(res.headers.get("x-total-count")) };
    };

    it("?communeCut= trae sólo las de esa comuna, y el total cuenta lo mismo", async () => {
      const r = await listar(`communeCut=${sanCarlos.cut}`);
      expect(r.ids).toContain(conComuna.id);
      expect(r.ids).not.toContain(otraComuna.id);
      expect(r.ids).not.toContain(texto.id);
      expect(r.filas.every((f) => f.communeCut === sanCarlos.cut)).toBe(true);
      expect(r.total).toBe(r.ids.length);
    });

    it("?territorio=comuna | texto | ninguno parten el listado sin solaparse", async () => {
      const comuna = await listar("territorio=comuna");
      const libre = await listar("territorio=texto");
      const ninguno = await listar("territorio=ninguno");

      expect(comuna.ids).toEqual(expect.arrayContaining([conComuna.id, otraComuna.id]));
      expect(comuna.filas.every((f) => f.communeCut !== null)).toBe(true);
      expect(libre.ids).toContain(texto.id);
      expect(libre.filas.every((f) => f.communeCut === null && (f.territory ?? "").trim() !== "")).toBe(true);
      expect(ninguno.ids).toContain(sinNada.id);
      expect(ninguno.filas.every((f) => f.communeCut === null && !f.territory)).toBe(true);

      const todas = await listar("");
      expect(comuna.total + libre.total + ninguno.total).toBe(todas.total);
    });

    it("un CUT mal formado o que no está en el catálogo es 400 con el campo, no una lista vacía", async () => {
      for (const malo of ["1610", "abcde", cutInexistente]) {
        const res = await pedir(`/needs?communeCut=${malo}`, SID);
        expect(res.status, malo).toBe(400);
        const cuerpo = (await res.json()) as CuerpoDeError;
        expect(cuerpo.error.code).toBe("VT_VALIDATION_FAILED");
        expect(cuerpo.error.details?.[0]?.field).toBe("communeCut");
        // Dice qué hacer y no devuelve el valor rechazado.
        expect(cuerpo.error.message).toMatch(/lista/);
        expect(cuerpo.error.message).not.toContain(malo);
      }
    });

    it("un tipo de territorio que no existe es 400 con el campo", async () => {
      const res = await pedir(`/needs?territorio=region`, SID);
      expect(res.status).toBe(400);
      const cuerpo = (await res.json()) as CuerpoDeError;
      expect(cuerpo.error.details?.[0]?.field).toBe("territorio");
    });
  });

  describe("T-9: la exportación CSV lleva el código de comuna y su región", () => {
    const descargar = async (consulta = "") => {
      const res = await pedir(`/exports/needs.csv${consulta}`, SID_GESTOR);
      expect(res.status, await res.clone().text()).toBe(200);
      const lineas = (await res.text()).replace(/^\uFEFF/, "").split("\r\n").filter(Boolean);
      return { cabecera: lineas[0]!, filas: lineas.slice(1) };
    };

    it("la cabecera declara comuna_cut, region_codigo y region junto al territorio", async () => {
      const { cabecera } = await descargar();
      expect(cabecera.split(",")).toEqual([
        "id", "titulo", "descripcion", "territorio", "comuna_cut", "region_codigo", "region",
        "estado", "visibilidad", "creada_en", "actualizada_en",
      ]);
    });

    it("la fila con comuna trae su CUT y su región; la de texto libre, las tres vacías", async () => {
      const conComuna = await crearBien({ title: `${RUN} csv comuna`, communeCut: sanCarlos.cut });
      const texto = await crearBien({ title: `${RUN} csv texto` });
      await guardar(texto.id, { communeCut: null, territory: "Valle del Itata" });
      const { filas } = await descargar();

      const deComuna = filas.find((l) => l.startsWith(conComuna.id))!;
      expect(deComuna).toContain(
        `,${sanCarlos.nombre},${sanCarlos.cut},${sanCarlos.region_codigo},${sanCarlos.region_nombre},draft,`,
      );
      const deTexto = filas.find((l) => l.startsWith(texto.id))!;
      expect(deTexto).toContain(",Valle del Itata,,,,draft,");
    });

    it("la descarga respeta el filtro de comuna: se lleva lo que se está mirando", async () => {
      const { filas } = await descargar(`?communeCut=${chillan.cut}`);
      expect(filas.length).toBeGreaterThan(0);
      expect(filas.every((l) => l.includes(`,${chillan.cut},`))).toBe(true);
    });
  });

  describe("T-10: agrupar por nombre oficial ES agrupar por CUT", () => {
    it("el catálogo no tiene dos comunas con el mismo nombre", async () => {
      const r = await migrador.sinTenant<{ nombre: string }>(
        `SELECT nombre FROM comuna GROUP BY nombre HAVING count(*) > 1`,
      );
      expect(r.rows, "porTerritorio etiqueta por nombre: dos comunas homónimas se fundirían").toEqual([]);
    });
  });
});
