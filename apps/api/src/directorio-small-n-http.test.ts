/**
 * El filtro territorial del directorio lleva el umbral small-N — #281 (P-16).
 *
 * DECISIÓN DEL DUEÑO del 06-10-2026 (#281, opción A; interina desde el
 * 02-10-2026). La bandera vive en `modules/network/umbral-territorial.ts`.
 *
 * ─────────────────────────────────────────────────────────── QUÉ SE CIERRA
 *
 * `/network.byRegion` calla el número de una región con menos de k = 5
 * organizaciones, y `GET /organizations?region=XX` lo decía igual: en
 * `X-Total-Count` y en las filas, que se cuentan. Lo mismo a grano de comuna.
 * La supresión de `byRegion` se reconstruía con una petición.
 *
 * ──────────────────────────────────────────── QUÉ SE MIDE, POR LOS DOS LADOS
 *
 *   · bajo k: ni filas ni total, y la respuesta DICE que calla (no es un 0);
 *   · cero y «menos de k» se contestan igual: distinguirlos ya es un conteo;
 *   · lo que `byRegion` esconde como complemento —una región con k o más—
 *     tampoco sale por el filtro: si saliera, la resta volvería a funcionar;
 *   · sobre k el directorio sigue sirviendo filas y total, que es para lo que
 *     existe.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { MARIA_VT_IDENTITY, ORG_UNACH, MEMBERSHIP_MARIA_UNACH } from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";
import { sembrarOrganizaciones, type CeldasSembradas } from "./pruebas/celdas-territoriales";
import { K_SMALL_N } from "./common/small-n";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { sembrarGobiernoRegional, type GobiernoRegional } from "./pruebas/gobierno-regional";

const SID = "eeee2810-2222-4333-8444-555555550281";

/** Chillán y Chillán Viejo (Ñuble, 16); Puerto Montt (Los Lagos, 10); Punta Arenas (Magallanes, 12). */
const CHILLAN = "16101";
const CHILLAN_VIEJO = "16103";
const SAN_CARLOS = "16301";
const CONCEPCION = "08101";
const PUERTO_MONTT = "10101";

type Fila = { id: string; legalName: string; alcance?: string };
type Territorio = { byRegion: { region: string | null; total: number | null }[]; umbralSmallN: number };

describe("GET /organizations con filtro territorial · umbral small-N (#281)", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: Pool;
  let sembradas: CeldasSembradas;
  /** #332: `byRegion` lo lee el gobierno regional con relación vigente (`GET /network/by-region`). */
  let conTenant: MigradorConTenant;
  let gore: GobiernoRegional;

  const pedir = (query: string) =>
    fetch(`${baseUrl}/api/v1/organizations?${query}`, { headers: { cookie: `vt_sid=${SID}` } });

  /** Lo que un cliente puede saber de una respuesta: filas, total y si se calló. */
  const leer = async (query: string) => {
    const r = await pedir(query);
    expect(r.status, query).toBe(200);
    return {
      filas: (await r.json()) as Fila[],
      total: r.headers.get("X-Total-Count"),
      suprimido: r.headers.get("X-Small-N-Suprimido"),
      umbral: r.headers.get("X-Small-N-Umbral"),
    };
  };

  /** La verdad de la base, para saber qué hay DETRÁS de lo que se calla. */
  const enLaBase = async (sql: string, valores: unknown[]): Promise<number> =>
    Number((await migrador.query<{ n: number }>(sql, valores)).rows[0]!.n);
  const enRegion = (codigo: string) =>
    enLaBase(`SELECT count(*)::int AS n FROM organization WHERE left(comuna_cut, 2) = $1`, [codigo]);

  /**
   * Corre `cuerpo` sobre una foto QUIETA de las organizaciones de Ñuble.
   *
   * Dos pruebas de aquí comparan lo que sirve el API con un conteo de TODA la
   * región, y la suite completa corre otros ficheros a la vez sobre la misma
   * base, que insertan y retiran organizaciones. Medido el 02-10-2026: 9 de 9 a
   * solas y 2 fallos dentro de `pnpm verify`, por filas ajenas aparecidas entre
   * el conteo y la lectura. No es un defecto del umbral: la foto se movió. Si
   * la huella de la región cambia mientras se mide, la medición se repite; si
   * no se aquieta en cinco intentos, falla.
   */
  const huellaDeNuble = async (): Promise<string> =>
    (
      await migrador.query<{ h: string }>(
        `SELECT coalesce(md5(string_agg(id::text || ':' || coalesce(comuna_cut, ''), ',' ORDER BY id)), '') AS h
           FROM organization WHERE left(comuna_cut, 2) = '16'`,
      )
    ).rows[0]!.h;
  const conNubleQuieta = async (cuerpo: () => Promise<void>): Promise<void> => {
    let ultimo: unknown = new Error("las organizaciones de Ñuble no se aquietaron en cinco intentos");
    for (let intento = 0; intento < 5; intento += 1) {
      const antes = await huellaDeNuble();
      let fallo: unknown = null;
      try {
        await cuerpo();
      } catch (e) {
        fallo = e;
      }
      if ((await huellaDeNuble()) === antes) {
        if (fallo) throw fallo;
        return;
      }
      ultimo = fallo ?? ultimo;
    }
    throw ultimo;
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    migrador = new Pool({ connectionString: process.env.DATABASE_MIGRATION_URL!, max: 1 });

    /*
     * Ñuble queda con 20 o más (12 en Chillán, 2 en Chillán Viejo, 6 en San
     * Carlos, más el corpus), Biobío con 6 o más y Los Lagos con 2: una región
     * holgada, una justo sobre k y una bajo k. Biobío está para que Ñuble no
     * sea NUNCA la publicada más pequeña: si hace falta un complemento, se
     * lleva a otra.
     */
    sembradas = await sembrarOrganizaciones(migrador, "281", {
      [CHILLAN]: 12,
      [CHILLAN_VIEJO]: 2,
      // El complemento de Chillán Viejo dentro de Ñuble: sin una tercera comuna
      // publicable, la que se escondería con ella es Chillán.
      [SAN_CARLOS]: 6,
      [CONCEPCION]: 5,
      [PUERTO_MONTT]: 2,
    });

    conTenant = migradorConTenant(ORG_UNACH, process.env.DATABASE_MIGRATION_URL!);
    gore = await sembrarGobiernoRegional({
      migrador: conTenant,
      sesiones: app.get(SessionService),
      baseUrl,
      marca: `281gore-${Date.now().toString(36)}`,
      // En Chillán: Ñuble es la región holgada y nunca la publicada más
      // pequeña, así que no mueve qué celdas se callan ni su complemento.
      comuna: CHILLAN,
    });

    await app.get(SessionService).registerFixture(SID, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
      role: "gestor_institucional",
    });
  });

  afterAll(async () => {
    try {
      try {
        await sembradas?.retirar();
      } finally {
        await gore?.limpiar();
      }
    } finally {
      await conTenant?.end();
      await migrador.end();
      await app.close();
      await closePool();
    }
  });

  it("una región con menos de k no entrega filas ni total, y dice que calla", async () => {
    expect(await enRegion("10"), "el supuesto: Los Lagos tiene 2").toBe(2);

    const r = await leer("region=10");

    expect(r.filas, "las filas se cuentan: no pueden salir").toEqual([]);
    expect(r.total, "el total es el número que byRegion calla").toBeNull();
    expect(r.suprimido, "sin marca, una lista vacía se leería como «ninguna»").toBe("true");
    expect(r.umbral).toBe(String(K_SMALL_N));
  });

  it("cero y «menos de k» se contestan IGUAL: distinguirlos ya es contar", async () => {
    expect(await enRegion("12"), "el supuesto: Magallanes está vacía").toBe(0);

    const vacia = await leer("region=12");
    const escasa = await leer("region=10");

    expect(vacia).toEqual(escasa);
    expect(vacia.total, "ni siquiera «0»").toBeNull();
  });

  it("el texto no abre lo que el territorio cierra", async () => {
    const r = await leer("region=10&q=celda");
    expect(r.filas).toEqual([]);
    expect(r.total).toBeNull();
    expect(r.suprimido).toBe("true");
  });

  it("la paginación tampoco: limit y offset no sacan filas de una celda callada", async () => {
    const r = await leer("region=10&limit=1&offset=0");
    expect(r.filas).toEqual([]);
    expect(r.total).toBeNull();
  });

  it("una región con k o más se sirve entera, con su total", async () => {
    await conNubleQuieta(async () => {
      const hay = await enRegion("16");
      expect(hay).toBeGreaterThanOrEqual(20);

      const r = await leer("region=16&limit=200");

      expect(r.suprimido, "sobre k no se calla nada").toBeNull();
      expect(r.total).toBe(String(hay));
      expect(r.filas.length).toBe(hay);
      for (const f of r.filas) expect(f.alcance).toBe("domicilio");
    });
  });

  it("a grano de comuna rige lo mismo: Chillán sale, y Chillán Viejo no se deduce restando", async () => {
    const chillan = await leer(`comuna=${CHILLAN}&limit=200`);
    expect(chillan.suprimido).toBeNull();
    expect(Number(chillan.total)).toBeGreaterThanOrEqual(12);

    // 2 en Chillán Viejo: bajo k.
    const viejo = await leer(`comuna=${CHILLAN_VIEJO}`);
    expect(viejo.filas).toEqual([]);
    expect(viejo.total).toBeNull();
    expect(viejo.suprimido).toBe("true");

    /*
     * Y la resta: región (publicada) menos sus comunas publicadas da lo
     * escondido. Con UNA sola comuna escondida eso la revela exacta, así que
     * dentro de la región lo escondido reúne dos comunas o más que suman k, o
     * la región entera deja de servirse por comuna.
     */
    await conNubleQuieta(async () => {
      const comunas = (
        await migrador.query<{ cut: string; n: number }>(
          `SELECT comuna_cut AS cut, count(*)::int AS n FROM organization
            WHERE left(comuna_cut, 2) = '16' GROUP BY 1`,
        )
      ).rows;
      const escondidas: number[] = [];
      for (const c of comunas) {
        const r = await leer(`comuna=${c.cut}`);
        if (r.suprimido === "true") escondidas.push(Number(c.n));
      }
      expect(escondidas.length, "Chillán Viejo sola se deduciría por diferencia").toBeGreaterThanOrEqual(2);
      expect(escondidas.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(K_SMALL_N);
    });
  });

  it("región y comuna en desacuerdo: tampoco se dice «cero»", async () => {
    const r = await leer(`region=08&comuna=${CHILLAN}`);
    expect(r.filas).toEqual([]);
    expect(r.total).toBeNull();
    expect(r.suprimido).toBe("true");
  });

  it("lo que byRegion esconde, el filtro no lo entrega: ni las celdas bajo k ni su complemento", async () => {
    /*
     * #332: `byRegion` salió de GET /network; ahora es `GET /network/by-region`
     * y lo lee el gobierno regional con relación vigente. La universidad de
     * esta sesión recibe 403 (lado que niega), y la comparación con el
     * directorio se hace con lo que ve el gobierno regional (lado que permite).
     */
    const red = (await (
      await fetch(`${baseUrl}/api/v1/network`, { headers: { cookie: `vt_sid=${SID}` } })
    ).json()) as { byRegion?: unknown };
    expect(red.byRegion, "el conteo ya no viaja en la red propia").toBeUndefined();
    const vedado = await fetch(`${baseUrl}/api/v1/network/by-region`, { headers: { cookie: `vt_sid=${SID}` } });
    expect(vedado.status).toBe(403);

    const res = await fetch(`${baseUrl}/api/v1/network/by-region`, { headers: { cookie: `vt_sid=${gore.sid}` } });
    expect(res.status, await res.clone().text()).toBe(200);
    const territorio = (await res.json()) as Territorio;
    const codigos = new Map(
      (await migrador.query<{ codigo: string; nombre_corto: string }>(`SELECT codigo, nombre_corto FROM region`)).rows.map(
        (f) => [f.nombre_corto, f.codigo],
      ),
    );

    /*
     * `byRegion` sólo nombra regiones del catálogo (una organización sin
     * comuna ni región que case cae en «sin ubicar», `region: null`, que no
     * tiene código con que filtrar). El gobierno regional sembrado va en
     * Chillán, así que suma a Ñuble y no a esa celda.
     */
    const calladas = territorio.byRegion.filter((c) => c.total === null && c.region !== null);
    expect(calladas.length, "el supuesto: byRegion calla alguna región").toBeGreaterThan(0);
    for (const celda of calladas) {
      expect(codigos.has(celda.region!), `${celda.region} es una región del catálogo`).toBe(true);
      const r = await leer(`region=${codigos.get(celda.region!)}`);
      expect(r.total, `${celda.region} está callada en byRegion`).toBeNull();
      expect(r.filas, `${celda.region} está callada en byRegion`).toEqual([]);
    }

    /*
     * Con el corpus limpio el caso se conoce entero: bajo k quedan Los Lagos
     * (2), O'Higgins (1) y la Metropolitana (1), que suman 4 —menos que k—, así
     * que `byRegion` esconde además la publicada más pequeña, Biobío, que tiene
     * 6. Ésa es la celda que importa aquí: tiene k o más y el filtro la entregaba.
     * El bucle de arriba ya corre sin esta condición; sólo el detalle de qué
     * región es el complemento depende de que nadie más haya sembrado.
     */
    const corpusLimpio =
      (await enLaBase(`SELECT count(*)::int AS n FROM organization WHERE id <> $1`, [gore.org])) ===
      5 + sembradas.ids.length;
    if (corpusLimpio) {
      expect(await enRegion("08")).toBe(6);
      expect(calladas.map((c) => c.region)).toContain("Biobío");
      expect((await leer("region=08")).suprimido).toBe("true");
    }
  });

  it("sin filtro territorial el directorio no cambia: filas y total, sin marca", async () => {
    const r = await leer("limit=3");
    expect(r.filas.length).toBe(3);
    expect(Number(r.total)).toBeGreaterThanOrEqual(5);
    expect(r.suprimido).toBeNull();
  });
});
