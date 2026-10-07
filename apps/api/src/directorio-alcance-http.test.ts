/**
 * El filtro territorial devuelve domicilio Y cobertura — decisión 4 de ADR-075.
 *
 * ─────────────────────────────────────────────────────────── QUÉ SE ARREGLA
 *
 * Hasta hoy «¿quién hay en Chillán?» miraba sólo `comuna_cut`: DÓNDE ESTÁ la
 * organización. Una consultora de otra comuna que declara operar en Chillán no
 * existía para quien la busca — y ése es justo el caso que el producto quiere
 * resolver.
 *
 * ──────────────────────────────────────── LAS DOS RAMAS, LAS DOS PROBADAS
 *
 * La política vive en `territorio/alcance.ts` y tiene dos respuestas. Aquí se
 * ejercitan las dos sobre los MISMOS datos, que es lo único que demuestra que
 * cambiar la política cambia el resultado. Con sólo la del default, la otra rama
 * sería código que nadie ha visto correr.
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
  ORG_UNACH,
  ORG_AGRICOLA_LAS_VEGAS,
  MEMBERSHIP_MARIA_UNACH,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";
import {
  NUBLE_Y_BIOBIO_PUBLICABLES,
  sembrarOrganizaciones,
  type CeldasSembradas,
} from "./pruebas/celdas-territoriales";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID = "eeee1111-2222-4333-8444-5555555500e1";

/** Chillán. La UnACh está ahí; la agrícola, no. */
const CHILLAN = "16101";
const NUBLE = "16";

type FilaDelDirectorio = { id: string; legalName: string; alcance?: string };

describe("GET /organizations?comuna= · domicilio y cobertura", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: Pool;
  let comunaOriginalUnach: string | null;
  let sembradas: CeldasSembradas;
  const alcanceOriginal = process.env.VT_ALCANCE_TERRITORIAL;


  /*
   * La cobertura se siembra con el inquilino PUESTO, y no es un rodeo: la 0062
   * lleva FORCE ROW LEVEL SECURITY, así que la política del INSERT alcanza
   * también al dueño de la tabla. Sin esto el fixture muere con «new row
   * violates row-level security policy», que es el motor haciendo su trabajo.
   */
  const sembrarCobertura = async (orgId: string, region: string, cut: string | null) => {
    const c = await migrador.connect();
    try {
      await c.query("SELECT set_config('vt.organization_id', $1, false)", [orgId]);
      await c.query(
        `INSERT INTO organization_cobertura (organization_id, region_codigo, comuna_cut)
         VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [orgId, region, cut],
      );
    } finally {
      c.release();
    }
  };

  /*
   * Y LA LIMPIEZA TAMBIÉN, por un motivo peor que el del INSERT.
   *
   * Un `INSERT` sin inquilino FALLA en voz alta. Un `DELETE` sin inquilino no:
   * la política no lo rechaza, simplemente no encuentra filas que borrar y
   * devuelve cero. Medido aquí el 21-09-2026: la limpieza del tercer caso era un
   * no-op, la fila sobrevivía a la corrida, y en la SIGUIENTE el primer caso
   * veía «ambas» donde esperaba «domicilio». Una prueba que depende de cómo
   * terminó la anterior no mide.
   */
  const limpiarCobertura = async (orgId: string) => {
    const c = await migrador.connect();
    try {
      await c.query("SELECT set_config('vt.organization_id', $1, false)", [orgId]);
      await c.query("DELETE FROM organization_cobertura WHERE organization_id = $1", [orgId]);
    } finally {
      c.release();
    }
  };

  const buscar = async (query: string): Promise<FilaDelDirectorio[]> => {
    const r = await fetch(`${baseUrl}/api/v1/organizations?${query}`, {
      headers: { cookie: `vt_sid=${SID}` },
    });
    expect(r.status).toBe(200);
    return (await r.json()) as FilaDelDirectorio[];
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    migrador = new Pool({ connectionString: URL_MIGRADOR, max: 1 });

    comunaOriginalUnach = (
      await migrador.query(`SELECT comuna_cut FROM organization WHERE id = $1`, [ORG_UNACH])
    ).rows[0]?.comuna_cut ?? null;
    await migrador.query(`UPDATE organization SET comuna_cut = $2 WHERE id = $1`, [
      ORG_UNACH,
      CHILLAN,
    ]);

    /*
     * La agrícola NO está en Chillán y declara que OPERA allí. Ésa es la fila
     * que separa las dos ramas: con `solo_domicilio` no sale, con el default sí.
     */
    await limpiarCobertura(ORG_AGRICOLA_LAS_VEGAS);
    await limpiarCobertura(ORG_UNACH);
    await sembrarCobertura(ORG_AGRICOLA_LAS_VEGAS, NUBLE, CHILLAN);

    /*
     * Desde el 02-10-2026 (#281, decisión del dueño del 06-10) el filtro territorial
     * lleva el umbral small-N: con las dos o tres organizaciones del corpus,
     * Chillán se calla y aquí no habría alcance que mirar. Se siembran las
     * suficientes para que la celda sea publicable; lo que se mide sigue siendo
     * lo mismo, cómo sale marcada cada fila.
     */
    sembradas = await sembrarOrganizaciones(migrador, "alcance", NUBLE_Y_BIOBIO_PUBLICABLES);

    const svc = app.get(SessionService);
    await svc.registerFixture(SID, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
      role: "gestor_institucional",
    });
  });

  afterAll(async () => {
    try {
      if (alcanceOriginal === undefined) delete process.env.VT_ALCANCE_TERRITORIAL;
      else process.env.VT_ALCANCE_TERRITORIAL = alcanceOriginal;
      await sembradas?.retirar();
      await limpiarCobertura(ORG_AGRICOLA_LAS_VEGAS);
      await limpiarCobertura(ORG_UNACH);
      await migrador.query(`UPDATE organization SET comuna_cut = $2 WHERE id = $1`, [
        ORG_UNACH,
        comunaOriginalUnach,
      ]);
    } finally {
      await migrador.end();
      await app.close();
      await closePool();
    }
  });

  it("por defecto salen las dos, y cada una dice de dónde le viene", async () => {
    delete process.env.VT_ALCANCE_TERRITORIAL;

    const filas = await buscar(`comuna=${CHILLAN}`);
    const porId = new Map(filas.map((f) => [f.id, f]));

    expect(porId.get(ORG_UNACH)?.alcance).toBe("domicilio");
    expect(porId.get(ORG_AGRICOLA_LAS_VEGAS)?.alcance).toBe("cobertura");
  });

  it("LA OTRA RAMA: con solo_domicilio, la de cobertura desaparece", async () => {
    process.env.VT_ALCANCE_TERRITORIAL = "solo_domicilio";

    const ids = (await buscar(`comuna=${CHILLAN}`)).map((f) => f.id);

    expect(ids).toContain(ORG_UNACH);
    expect(ids).not.toContain(ORG_AGRICOLA_LAS_VEGAS);
  });

  it("quien está Y opera en la misma comuna sale como «ambas»", async () => {
    delete process.env.VT_ALCANCE_TERRITORIAL;
    await sembrarCobertura(ORG_UNACH, NUBLE, CHILLAN);

    const filas = await buscar(`comuna=${CHILLAN}`);
    expect(filas.find((f) => f.id === ORG_UNACH)?.alcance).toBe("ambas");

    await limpiarCobertura(ORG_UNACH);
  });

  /*
   * SIN FILTRO NO HAY MARCA, y no es un descuido.
   *
   * El listado del directorio promete exactamente dos campos y hay una prueba
   * que lo fija. `alcance` sin filtro no significa nada --¿alcance respecto de
   * qué?-- y un campo que a veces miente es peor que uno que a veces no está.
   */
  it("sin filtro territorial no viaja el alcance", async () => {
    delete process.env.VT_ALCANCE_TERRITORIAL;

    const filas = await buscar("limit=5");

    expect(filas.length).toBeGreaterThan(0);
    for (const f of filas) expect(f.alcance).toBeUndefined();
  });
});
