/**
 * #332 (I-11) — quién ve la analítica AGREGADA del territorio, por HTTP.
 *
 * Dos rutas, una sola regla (`regional.analytics.view`):
 *   · `GET /network/by-region` — el conteo de organizaciones por región;
 *   · `GET /indicators/definitions/:code/comparison` — la comparación entre
 *     organizaciones de M10.
 *
 * Las ve el gobierno regional —un organismo del Estado con `gestor_regional` Y
 * con la relación de observación VIGENTE (0112, #355)— y la administración de
 * la plataforma. Dos llaves: el guard (`policy.guard.ts`) descarta a quien no
 * es organismo del Estado ni plataforma; el servicio (`puedeVerAgregadosTerritoriales`,
 * en `territorioDeLaRed` y en `compararEntreOrganizaciones`) lee en la base la
 * relación vigente. CORFO —un organismo del Estado con el rol de su tipo y sin
 * relación— pasa la primera y sólo lo para la segunda: es el caso que se pone
 * en rojo si alguien quita la llave del servicio (mutación medida en #332).
 *
 *   Q  QUIÉN NO: universidad, empresa, CORFO, un organismo del Estado sin
 *      relación, la Secretaría Técnica (`operador` + `gestor_regional`) y una
 *      membresía con un rol que no es el de su tipo → 403 con la frase de
 *      `common/quien-observa.ts`, en las dos rutas.
 *   P  PLATAFORMA: con contexto, 200 en las dos; sin contexto, el guard pide
 *      contexto (VT_CONTEXT_INVALID), que NO es un «no tienes permiso».
 *   G  EL GOBIERNO REGIONAL: 200 en las dos; small-N con k = 5 como suelo.
 *   F  RF-007 NO ESTÁ IMPLEMENTADO: la comparación corre bajo
 *      `withTenantContext` con la RLS propia, así que quien compara sólo ve SU
 *      organización. Se congela con nombre para que el día que se implemente
 *      salga en rojo y haya que venir a decidir qué se muestra.
 *   R  REVOCADA: el mismo gobierno regional, tras revocar, 403 en las dos.
 *      Va al final: revocar cambia el estado de la partida.
 *
 * Limpieza: `p.limpiar()` y `gore.limpiar()` lanzan si un paso falla o si queda
 * algo; las mediciones y la definición de esta corrida se borran antes y se
 * comprueba que no queda ninguna.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { escucharEnLoopback } from "./pruebas/escuchar";
import { sembrarPartidaDeRegion, type PartidaDeRegion } from "./pruebas/partida-de-region";
import { sembrarGobiernoRegional, type GobiernoRegional } from "./pruebas/gobierno-regional";
import { K_SMALL_N } from "./common/small-n";

const MARCA = `a332t-${Date.now().toString(36)}`;
/** La frase del 403, única fuente `common/quien-observa.ts`. */
const FRASE = "Esta vista es del gobierno regional que observa su región.";
const COD = `${MARCA}-COMP`;
const COD_SMALL = `${MARCA}-SMALL`;
const PERIODO = "from=2026-09-01&to=2026-09-30";

interface Territorio {
  byRegion: { region: string | null; total: number | null }[];
  umbralSmallN: number;
}
interface Comparacion {
  rows: { organizationId: string; organizationName: string; value: number; sampleSize: number | null }[];
  hiddenBySmallN: number;
  threshold: number;
  ranked: boolean;
}
interface ErrorDelApi {
  error: { code: string; message: string };
}

describe("#332 · la analítica del territorio es del gobierno regional y de la plataforma", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  let p: PartidaDeRegion;
  let gore: GobiernoRegional;

  const pedir = (ruta: string, sid: string) =>
    fetch(`${baseUrl}/api/v1${ruta}`, { headers: { cookie: `vt_sid=${sid}` } });
  const comparar = (sid: string, codigo = COD) =>
    pedir(`/indicators/definitions/${codigo}/comparison?${PERIODO}`, sid);
  const territorio = (sid: string) => pedir("/network/by-region", sid);
  const ok = async <T>(res: Response): Promise<T> => {
    expect(res.status, await res.clone().text()).toBe(200);
    return (await res.json()) as T;
  };
  const conUmbral = async <T>(valor: string | undefined, cuerpo: () => Promise<T>): Promise<T> => {
    const previo = process.env.VT_SMALL_N_THRESHOLD;
    if (valor === undefined) delete process.env.VT_SMALL_N_THRESHOLD;
    else process.env.VT_SMALL_N_THRESHOLD = valor;
    try {
      return await cuerpo();
    } finally {
      if (previo === undefined) delete process.env.VT_SMALL_N_THRESHOLD;
      else process.env.VT_SMALL_N_THRESHOLD = previo;
    }
  };
  /** Las dos rutas responden 403 con el código y la frase del gobierno regional. */
  const noLaVe = async (sid: string, quien: string) => {
    for (const [ruta, res] of [
      ["by-region", await territorio(sid)],
      ["comparison", await comparar(sid)],
    ] as const) {
      const texto = await res.text();
      expect(res.status, `${quien} · ${ruta}: ${texto}`).toBe(403);
      const cuerpo = JSON.parse(texto) as ErrorDelApi;
      expect(cuerpo.error.code, `${quien} · ${ruta}`).toBe("VT_AUTH_FORBIDDEN");
      expect(cuerpo.error.message, `${quien} · ${ruta}`).toContain(FRASE);
      // Un 403 no dice nada de lo que hay detrás: ni cifras ni nombres.
      expect(texto, `${quien} · ${ruta}`).not.toMatch(/byRegion|hiddenBySmallN|rows/);
    }
  };

  const medir = (org: string, codigo: string, valor: number, muestra: number) =>
    migrador.comoOrg(
      org,
      `INSERT INTO indicator_measurement
         (definition_id, scope_level, organization_id, period_start, period_end, value, sample_size, source)
       SELECT id, 'organizacion', $2, DATE '2026-09-01', DATE '2026-09-30', $3, $4, $5
         FROM indicator_definition WHERE code = $1`,
      [codigo, org, valor, muestra, `${MARCA} medición de la analítica territorial`],
    );

  beforeAll(async () => {
    migrador = migradorConTenant("00000000-0000-4000-8000-000000000000", process.env.DATABASE_MIGRATION_URL!);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    const sesiones = app.get(SessionService);
    p = await sembrarPartidaDeRegion(migrador, sesiones, MARCA);
    gore = await sembrarGobiernoRegional({ migrador, sesiones, baseUrl, marca: MARCA, conPlataforma: true });

    for (const [codigo, nombre] of [
      [COD, "Comparación de la analítica territorial"],
      [COD_SMALL, "Comparación con muestra pequeña"],
    ] as const) {
      await migrador.sinTenant(
        `INSERT INTO indicator_definition
           (code, name, formula_numerator, window_label, unit, scope_level, source_ref)
         VALUES ($1, $2, 'nº de lotes', 'Mes', 'conteo', 'organizacion', $3)`,
        [codigo, `${MARCA} ${nombre}`, `${MARCA} prueba #332`],
      );
    }
    // Tres organizaciones midieron lo mismo en la misma ventana, todas con
    // muestra suficiente; y el gobierno regional, además, una muestra pequeña.
    await medir(gore.org, COD, 42, 6);
    await medir(p.org.universidad, COD, 99, 6);
    await medir(gore.empresaDeLaPlataforma!, COD, 77, 6);
    await medir(gore.org, COD_SMALL, 7, 2);
  });

  afterAll(async () => {
    const fallos: unknown[] = [];
    const paso = async (cuerpo: () => Promise<unknown>) => {
      try {
        await cuerpo();
      } catch (error) {
        fallos.push(error);
      }
    };
    try {
      for (const org of Object.values(p?.org ?? {})) {
        await paso(() =>
          migrador.comoOrg(
            org,
            `DELETE FROM indicator_measurement WHERE definition_id IN
               (SELECT id FROM indicator_definition WHERE code LIKE $1)`,
            [`${MARCA}-%`],
          ),
        );
      }
      if (p) await paso(() => p.limpiar());
      if (gore) await paso(() => gore.limpiar());
      await paso(() => migrador.sinTenant(`DELETE FROM indicator_definition WHERE code LIKE $1`, [`${MARCA}-%`]));
      await paso(async () => {
        // Las mediciones no se cuentan sin inquilino (RLS: daría 0 siempre). Si
        // quedara alguna, la organización no se habría podido borrar y
        // `limpiar` habría lanzado; la definición sí se cuenta aquí.
        const quedan = await migrador.sinTenant<{ n: string }>(
          `SELECT count(*) AS n FROM indicator_definition WHERE code LIKE $1`,
          [`${MARCA}-%`],
        );
        expect(Number(quedan.rows[0]?.n), "quedaron definiciones de la corrida").toBe(0);
      });
    } finally {
      await migrador.end();
      await app.close();
      await closePool();
    }
    if (fallos.length > 0) {
      const texto = (e: unknown) => (e instanceof Error ? e.message : String(e));
      throw new Error(`la limpieza de ${MARCA} falló en ${fallos.length} paso(s): ${fallos.map(texto).join("; ")}`);
    }
  });

  describe("Q · quién no la ve", () => {
    it("Q1 · CORFO (organismo del Estado con gestor_regional, sin relación): 403 en las dos rutas", async () => {
      // Pasa el guard —es `estado` con el rol de su tipo— y la para el servicio,
      // que lee la relación en la base. Quitar esa segunda llave lo pone en rojo.
      await noLaVe(p.sid.otroOrganismoDelEstado, "CORFO");
      await noLaVe(p.sid.organismoDelEstado, "organismo del Estado sin relación");
    });

    it("Q2 · la Secretaría Técnica (operador + gestor_regional): 403 en las dos rutas", async () => {
      await noLaVe(p.sid.operador, "Secretaría Técnica");
    });

    it("Q3 · universidad, empresa y una membresía con rol ajeno a su tipo: 403 en las dos rutas", async () => {
      await noLaVe(p.sid.universidad, "universidad");
      await noLaVe(p.sid.empresa, "empresa");
      await noLaVe(p.sid.universidadConRolAjeno, "universidad con rol de empresa");
    });

    it("Q4 · y la red propia sigue siendo de todos (I-1): GET /network no cambia", async () => {
      for (const sid of [p.sid.universidad, p.sid.empresa, p.sid.otroOrganismoDelEstado, p.sid.operador]) {
        const red = await ok<Record<string, unknown>>(await pedir("/network", sid));
        expect(red, "el conteo territorial ya no viaja en la red propia").not.toHaveProperty("byRegion");
      }
    });
  });

  describe("P · la administración de la plataforma", () => {
    it("P1 · con contexto: 200 en by-region, con el territorio y k = 5", async () => {
      const t = await ok<Territorio>(await territorio(gore.sidPlataformaConContexto!));
      expect(t.umbralSmallN).toBe(K_SMALL_N);
      expect(t.byRegion.length).toBeGreaterThan(0);
      // Ninguna celda publica un número bajo k: o lo calla (null) o es k o más.
      for (const c of t.byRegion) {
        expect(c.total === null || c.total >= K_SMALL_N, `${c.region}: ${c.total}`).toBe(true);
      }
    });

    it("P2 · con contexto: 200 en la comparación, y sólo con la fila de SU organización (RF-007 no implementado)", async () => {
      const c = await ok<Comparacion>(await comparar(gore.sidPlataformaConContexto!));
      expect(c.rows.map((r) => r.value)).toEqual([77]);
      expect(c.rows[0]!.organizationId).toBe(gore.empresaDeLaPlataforma);
      expect(c.hiddenBySmallN).toBe(0);
      expect(c.ranked).toBe(false);
    });

    it("P3 · sin contexto el guard pide contexto: VT_CONTEXT_INVALID, no «no tienes permiso»", async () => {
      // Lo que la web distingue (`services/network.ts`): sólo el 403 de permiso
      // se convierte en «no hay territorio»; éste es otro error y se dice.
      for (const res of [await territorio(gore.sidPlataforma!), await comparar(gore.sidPlataforma!)]) {
        expect(res.status).toBe(403);
        expect(((await res.json()) as ErrorDelApi).error.code).toBe("VT_CONTEXT_INVALID");
      }
    });
  });

  describe("G · el gobierno regional con relación vigente", () => {
    it("G1 · by-region: 200 con el conteo y k = 5", async () => {
      const t = await ok<Territorio>(await territorio(gore.sid));
      expect(t.umbralSmallN).toBe(K_SMALL_N);
      expect(t.byRegion.length).toBeGreaterThan(0);
      expect(Object.keys(t).sort(), "ningún campo totaliza el territorio (#395)").toEqual(["byRegion", "umbralSmallN"]);
    });

    it("G2 · comparación: 200, k = 5, sin ranking", async () => {
      const c = await ok<Comparacion>(await comparar(gore.sid));
      expect(c.threshold).toBe(K_SMALL_N);
      expect(c.ranked).toBe(false);
    });

    it("G3 · small-N: la celda con muestra 2 no se publica y se DECLARA escondida", async () => {
      const c = await ok<Comparacion>(await comparar(gore.sid, COD_SMALL));
      expect(c.rows, "la celda bajo umbral no se publica").toEqual([]);
      expect(c.hiddenBySmallN, "y se dice cuántas se escondieron").toBe(1);
    });

    it("G4 · sin variable rige k = 5; VT_SMALL_N_THRESHOLD=1 no lo rebaja; =7 lo endurece", async () => {
      await conUmbral(undefined, async () => {
        const c = await ok<Comparacion>(await comparar(gore.sid, COD_SMALL));
        expect(c.threshold).toBe(5);
        expect(c.hiddenBySmallN).toBe(1);
      });
      await conUmbral("1", async () => {
        const c = await ok<Comparacion>(await comparar(gore.sid, COD_SMALL));
        expect(c.threshold, "un umbral menor no rebaja el suelo").toBe(5);
        expect(c.rows, "y la muestra de 2 sigue sin publicarse").toEqual([]);
        expect(c.hiddenBySmallN).toBe(1);
        const t = await ok<Territorio>(await territorio(gore.sid));
        expect(t.umbralSmallN).toBe(5);
      });
      await conUmbral("7", async () => {
        const c = await ok<Comparacion>(await comparar(gore.sid));
        expect(c.threshold).toBe(7);
        expect(c.rows, "la muestra de 6 queda bajo 7").toEqual([]);
        expect(c.hiddenBySmallN).toBe(1);
      });
    });
  });

  describe("F · RF-007 no está implementado (congelado)", () => {
    it("F1 · el gobierno regional sólo ve SU fila: ni la de la universidad ni la de la empresa, aunque midieron lo mismo", async () => {
      /*
       * NO aprueba el comportamiento: lo congela. La comparación corre bajo
       * `withTenantContext` (indicator.service.ts) y la RLS de
       * `indicator_measurement` deja ver sólo la organización del contexto. La
       * universidad (99) y la empresa (77) tienen muestra suficiente y no
       * aparecen, ni como escondidas: `hiddenBySmallN` es 0. Quien lea esta
       * respuesta concluirá que sólo el gobierno regional tiene datos. El día
       * que RF-007 se implemente, esto sale en rojo y hay que decidir aquí qué
       * cifras ajenas ve y con qué agregación.
       */
      const c = await ok<Comparacion>(await comparar(gore.sid));
      expect(c.rows.map((r) => [r.organizationId, r.value])).toEqual([[gore.org, 42]]);
      expect(c.rows[0]!.organizationName).toBe(gore.nombre);
      expect(JSON.stringify(c)).not.toContain(p.nombre.universidad);
      expect(JSON.stringify(c)).not.toMatch(/Empresa de la administración/);
      expect(c.hiddenBySmallN, "lo ajeno no cuenta ni como escondido").toBe(0);
    });
  });

  describe("R · revocada la relación", () => {
    it("R1 · el mismo gobierno regional deja de ver las dos rutas", async () => {
      await gore.revocar();
      await noLaVe(gore.sid, "gobierno regional revocado");
    });
  });
});
