/**
 * M10 — Indicadores, de punta a punta con PostgreSQL real.
 *
 * Lo que aquí se mide y NO se puede medir con un doble de `Tx`:
 *
 *  - Que `agregar()` recibe lo que **pg** devuelve, no lo que un test escribe a
 *    mano. `period_start`/`period_end` son columnas `date` y `pg` las entrega
 *    como `Date`, no como `"2026-08-01"`. Todo control que compare esas fechas
 *    como texto se comporta distinto contra la base que contra un doble — y el
 *    de solape se comportaba distinto en las DOS direcciones.
 *  - Que la unicidad de «una definición no se mide dos veces para la misma
 *    ventana» la impone de verdad la tabla, también cuando `organization_id` es
 *    nulo (las de plataforma), donde un UNIQUE corriente no ve duplicados.
 *  - Que lo firmado no se puede editar por detrás.
 *  - Que RLS aísla lo de cada organización, y qué queda de RF-007 cuando quien
 *    compara sólo puede leer lo suyo.
 *  - #332 (I-11): las cifras de plataforma y la comparación entre
 *    organizaciones son del gobierno regional con relación vigente (y de la
 *    plataforma). Del lado que niega lo miden las membresías del corpus; del
 *    lado que permite, una sesión de gobierno regional sembrada con
 *    `pruebas/gobierno-regional.ts`. La matriz completa por rol vive en
 *    `analitica-territorial-http.test.ts`.
 *
 * Requiere `db/migrations/0032_indicadores.sql` aplicada.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { MIN_FUENTE_MEDICION } from "@vt/contracts";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { AppModule } from "./app.module";
import {
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  MEMBERSHIP_MARIA_ST_NUBLE,
  ORG_UNACH,
  ORG_AGRICOLA_LAS_VEGAS,
  ORG_ST_NUBLE,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";
import { sembrarGobiernoRegional, type GobiernoRegional } from "./pruebas/gobierno-regional";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

const SID_UNACH = "5f000000-0000-4000-8000-0000000010a1";
const SID_AGRICOLA = "5f000000-0000-4000-8000-0000000010a2";
const SID_ST_NUBLE = "5f000000-0000-4000-8000-0000000010a3";

/** Códigos propios del archivo: no pisan el catálogo real si alguien lo siembra. */
const COD_CONTEO = "ZQ-M10-CONTEO";
const COD_SOLAPE = "ZQ-M10-SOLAPE";
const COD_PLATAFORMA = "ZQ-M10-PLATAFORMA";
const COD_SIN_NUMERADOR = "ZQ-M10-INCOMPLETA";

interface Agregado {
  ok: boolean;
  reason?: string;
  value?: number;
  parts?: number;
  unit?: string;
}

describe("M10: indicadores por HTTP y contra la tabla", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  /** El gobierno regional con relación vigente: el lado que SÍ lee lo territorial (#332). */
  let gore: GobiernoRegional;

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: {
        cookie: `vt_sid=${sid}`,
        "content-type": "application/json",
        ...(init.headers ?? {}),
      },
    });

  const registrar = (sid: string, cuerpo: Record<string, unknown>) =>
    pedir("/indicators/measurements", sid, { method: "POST", body: JSON.stringify(cuerpo) });

  /**
   * Una definición recién nacida, en «propuesta». Se borra y se vuelve a crear
   * porque una firmada ya no se puede devolver a propuesta —ese es justamente el
   * control que este archivo comprueba— y un `UPDATE` de reinicio dejaría la
   * suite dependiendo de la corrida anterior.
   */
  const definicionLimpia = async (code: string, sobre: { numerador?: string | null } = {}) => {
    await migrador.sinTenant(`DELETE FROM indicator_definition WHERE code = $1`, [code]);
    await migrador.sinTenant(
      `INSERT INTO indicator_definition
         (code, name, formula_numerator, window_label, unit, scope_level, source_ref)
       VALUES ($1, $2, $3, 'Mes', 'conteo', 'organizacion', 'prueba M10')`,
      [code, `Definición de prueba ${code}`, sobre.numerador === undefined ? "nº de cosas" : sobre.numerador],
    );
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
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
    await svc.registerFixture(SID_ST_NUBLE, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_ST_NUBLE,
      membershipId: MEMBERSHIP_MARIA_ST_NUBLE,
    });

    migrador = migradorConTenant(ORG_UNACH, URL_MIGRADOR);
    gore = await sembrarGobiernoRegional({
      migrador,
      sesiones: svc,
      baseUrl,
      marca: `m10gore-${Date.now().toString(36)}`,
    });

    // Las mediciones de organización se borran con el tenant puesto (la política
    // «propia» es FOR ALL). Las de PLATAFORMA no tienen política de borrado a
    // propósito, así que esas se dejan y su inserción es idempotente.
    for (const org of [ORG_UNACH, ORG_AGRICOLA_LAS_VEGAS, ORG_ST_NUBLE]) {
      await migrador.comoOrg(
        org,
        `DELETE FROM indicator_measurement m
          USING indicator_definition d
          WHERE d.id = m.definition_id AND d.code LIKE 'ZQ-M10-%'`,
      );
    }

    // El catálogo NO lleva RLS: va sin tenant, igual que capability_taxonomy.
    await definicionLimpia(COD_CONTEO);
    await definicionLimpia(COD_SOLAPE);
    await definicionLimpia(COD_SIN_NUMERADOR, { numerador: null });
    await migrador.sinTenant(
      `INSERT INTO indicator_definition
         (code, name, formula_numerator, window_label, unit, scope_level, source_ref)
       VALUES ($1, 'Plataforma de prueba M10', 'nº de orgs', 'Mes', 'conteo', 'plataforma', 'prueba M10')
       ON CONFLICT (code) DO NOTHING`,
      [COD_PLATAFORMA],
    );
  });

  afterAll(async () => {
    try {
      for (const org of [ORG_UNACH, ORG_AGRICOLA_LAS_VEGAS, ORG_ST_NUBLE]) {
        await migrador.comoOrg(
          org,
          `DELETE FROM indicator_measurement m
            USING indicator_definition d
            WHERE d.id = m.definition_id AND d.code LIKE 'ZQ-M10-%'`,
        );
      }
      // Lanza si algún paso falla o si queda algo con su marca.
      await gore?.limpiar();
    } finally {
      await migrador.end();
      await app.close();
      await closePool();
    }
  });

  // ==========================================================================
  // Aislamiento: el institucional no ve lo ajeno
  // ==========================================================================
  describe("RLS: cada organización ve lo suyo", () => {
    it("María registra lo de UnACh y Rodrigo lo de Agrícola; ninguna ve la del otro", async () => {
      const a = await registrar(SID_UNACH, {
        code: COD_CONTEO,
        periodStart: "2026-03-01",
        periodEnd: "2026-03-31",
        value: 11,
        sampleSize: 11,
        source: "consulta sobre need (UnACh)",
      });
      expect(a.status, await a.clone().text()).toBe(201);

      const b = await registrar(SID_AGRICOLA, {
        code: COD_CONTEO,
        periodStart: "2026-03-01",
        periodEnd: "2026-03-31",
        value: 7,
        sampleSize: 7,
        source: "consulta sobre need (Agricola)",
      });
      expect(b.status, await b.clone().text()).toBe(201);

      const serieMaria = (await (
        await pedir(`/indicators/definitions/${COD_CONTEO}/series`, SID_UNACH)
      ).json()) as { value: number }[];
      const serieRodrigo = (await (
        await pedir(`/indicators/definitions/${COD_CONTEO}/series`, SID_AGRICOLA)
      ).json()) as { value: number }[];

      // El lado que debe pasar: cada uno ve la suya.
      expect(serieMaria.map((x) => x.value)).toContain(11);
      expect(serieRodrigo.map((x) => x.value)).toContain(7);
      // El lado que debe fallar: no ve la ajena.
      expect(serieMaria.map((x) => x.value)).not.toContain(7);
      expect(serieRodrigo.map((x) => x.value)).not.toContain(11);
    });

    it("#280: una fuente por debajo del mínimo es 400 y dice cuánto pide", async () => {
      const res = await registrar(SID_UNACH, {
        code: COD_CONTEO,
        periodStart: "2026-04-01",
        periodEnd: "2026-04-30",
        value: 3,
        source: ` ${"x".repeat(MIN_FUENTE_MEDICION - 1)} `,
      });
      expect(res.status).toBe(400);
      expect(((await res.json()) as { error: { message: string } }).error.message).toContain(
        `al menos ${MIN_FUENTE_MEDICION} caracteres`,
      );
    });

    it("sin sesión no hay serie", async () => {
      const res = await fetch(`${baseUrl}/api/v1/indicators/definitions/${COD_CONTEO}/series`);
      expect(res.status).toBe(401);
    });
  });

  // ==========================================================================
  // Ámbito de plataforma
  // ==========================================================================
  describe("ámbito de plataforma", () => {
    it("#332: una cifra de plataforma no la lee una membresía", async () => {
      await migrador.sinTenant(
        `INSERT INTO indicator_measurement
           (definition_id, scope_level, organization_id, period_start, period_end,
            value, sample_size, source)
         SELECT id, 'plataforma', NULL, DATE '2026-04-01', DATE '2026-04-30', 5, 5,
                'proceso por lotes'
           FROM indicator_definition WHERE code = $1
         ON CONFLICT DO NOTHING`,
        [COD_PLATAFORMA],
      );

      for (const sid of [SID_UNACH, SID_AGRICOLA, SID_ST_NUBLE]) {
        const serie = (await (
          await pedir(`/indicators/definitions/${COD_PLATAFORMA}/series`, sid)
        ).json()) as { value: number }[];
        expect(serie.map((x) => x.value), sid).not.toContain(5);
      }
    });

    it("la misma ventana de plataforma NO se registra dos veces", async () => {
      // 0015 lo prometía con un UNIQUE que incluía `organization_id`; en esas
      // filas es NULL y en PostgreSQL NULL nunca es igual a NULL, así que la
      // restricción no veía duplicado y el tablero doblaba la cifra. 0032 lo
      // impone con un índice único parcial.
      await expect(
        migrador.sinTenant(
          `INSERT INTO indicator_measurement
             (definition_id, scope_level, organization_id, period_start, period_end,
              value, sample_size, source)
           SELECT id, 'plataforma', NULL, DATE '2026-04-01', DATE '2026-04-30', 5, 5,
                  'proceso por lotes (repetido)'
             FROM indicator_definition WHERE code = $1`,
          [COD_PLATAFORMA],
        ),
      ).rejects.toThrow(/indicator_measurement_plataforma_unica/);
    });

    it("pero OTRA ventana de plataforma sí entra", async () => {
      // El lado que debe pasar: sin él, el índice podría estar prohibiendo
      // cualquier segunda medición de plataforma y se vería igual de verde.
      const otra = await migrador.sinTenant(
        `INSERT INTO indicator_measurement
           (definition_id, scope_level, organization_id, period_start, period_end,
            value, sample_size, source)
         SELECT id, 'plataforma', NULL, DATE '2026-05-01', DATE '2026-05-31', 6, 6,
                'proceso por lotes (mayo)'
           FROM indicator_definition WHERE code = $1
         ON CONFLICT DO NOTHING
         RETURNING id`,
        [COD_PLATAFORMA],
      );
      // 0 filas si ya estaba de una corrida anterior; lo que no puede es fallar.
      expect(otra.rowCount).toBeGreaterThanOrEqual(0);

      const serie = (await (
        await pedir(`/indicators/definitions/${COD_PLATAFORMA}/series`, SID_UNACH)
      ).json()) as { value: number }[];
      expect(serie.map((x) => x.value)).not.toContain(6);
    });

    it("#332: el gobierno regional con relación vigente SÍ lee las cifras de plataforma", async () => {
      // El otro lado del filtro de `serie`: sin él, «nadie lee la plataforma»
      // se vería igual de verde que «sólo la lee quien debe».
      const res = await pedir(`/indicators/definitions/${COD_PLATAFORMA}/series`, gore.sid);
      expect(res.status, await res.clone().text()).toBe(200);
      const serie = (await res.json()) as { value: number; scopeLevel?: string }[];
      expect(serie.map((x) => x.value).sort((a, b) => a - b)).toEqual([5, 6]);
    });

    it("una sesión con contexto no publica a nombre de la plataforma, y se le explica", async () => {
      const res = await registrar(SID_UNACH, {
        code: COD_PLATAFORMA,
        periodStart: "2026-06-01",
        periodEnd: "2026-06-30",
        value: 999,
        source: "intento desde una sesion de usuario",
      });
      const cuerpo = await res.text();
      expect(res.status, cuerpo).toBe(403);
      expect(cuerpo).toMatch(/proceso por lotes/i);
      // Y jamás el detalle de PostgreSQL (B3 §32).
      expect(cuerpo).not.toMatch(/row-level security|indicator_measurement_plataforma/i);
      expect(cuerpo).not.toMatch(/VT_CONFLICT/);
    });
  });

  // ==========================================================================
  // RF-006: agregar con las fechas que devuelve PostgreSQL
  // ==========================================================================
  describe("RF-006: agregación con fechas que vienen de PostgreSQL", () => {
    it("dos ventanas SOLAPADAS de la misma organización no se agregan", async () => {
      // Este par es el que el control NO detectaba contra la base: comparando
      // `String(Date)`, «Sat Aug 15…» > «Mon Aug 31…» por el nombre del día, así
      // que las declaraba disjuntas y sumaba quince días dos veces.
      for (const [ini, fin, valor] of [
        ["2026-08-01", "2026-08-31", 10],
        ["2026-08-15", "2026-09-15", 4],
      ] as const) {
        const r = await registrar(SID_UNACH, {
          code: COD_SOLAPE,
          periodStart: ini,
          periodEnd: fin,
          value: valor,
          sampleSize: valor,
          source: `ventana ${ini}/${fin}`,
        });
        expect(r.status, await r.clone().text()).toBe(201);
      }

      const agg = (await (
        await pedir(`/indicators/definitions/${COD_SOLAPE}/aggregate`, SID_UNACH)
      ).json()) as Agregado;

      expect(agg.ok, `agregó ${agg.value} sumando ventanas que se pisan`).toBe(false);
      expect(agg.reason).toMatch(/solap/i);
    });

    it("dos ventanas DISJUNTAS de la misma organización sí se suman", async () => {
      // El otro lado del mismo defecto: marzo y junio no se pisan, pero
      // «Mon Jun 01…» ≤ «Tue Mar 31…» los declaraba solapados y el tablero se
      // negaba a sumar dos meses perfectamente sumables.
      const junio = await registrar(SID_AGRICOLA, {
        code: COD_CONTEO,
        periodStart: "2026-06-01",
        periodEnd: "2026-06-30",
        value: 3,
        sampleSize: 3,
        source: "junio de Agricola",
      });
      expect(junio.status, await junio.clone().text()).toBe(201);

      const agg = (await (
        await pedir(`/indicators/definitions/${COD_CONTEO}/aggregate`, SID_AGRICOLA)
      ).json()) as Agregado;
      // Marzo (7) + junio (3) de Agrícola.
      expect(agg.ok, agg.reason).toBe(true);
      expect(agg.value).toBe(10);
      expect(agg.parts).toBe(2);
    });

    it("#332: una membresía no agrega las cifras de plataforma", async () => {
      const agg = (await (
        await pedir(`/indicators/definitions/${COD_PLATAFORMA}/aggregate`, SID_ST_NUBLE)
      ).json()) as Agregado;
      expect(agg.ok, agg.reason).toBe(false);
    });

    it("#332: el gobierno regional agrega las dos ventanas de plataforma: abril 5 + mayo 6", async () => {
      // Lo que esta prueba afirmaba antes de #407 con la Secretaría Técnica,
      // ahora con quien puede leer la plataforma.
      const res = await pedir(`/indicators/definitions/${COD_PLATAFORMA}/aggregate`, gore.sid);
      expect(res.status, await res.clone().text()).toBe(200);
      const agg = (await res.json()) as Agregado;
      expect(agg.ok, agg.reason).toBe(true);
      expect(agg.value).toBe(11);
      expect(agg.parts).toBe(2);
    });
  });

  // ==========================================================================
  // RF-001: firmar es un acto con persona y hora, y lo firmado no se toca
  // ==========================================================================
  describe("RF-001: la firma", () => {
    const firmar = (code: string) =>
      migrador.sinTenant(
        `UPDATE indicator_definition
            SET status='firmada', signed_by=$2, signed_at=now()
          WHERE code = $1`,
        [code, MARIA_VT_IDENTITY],
      );

    it("quien no administra la plataforma no firma", async () => {
      const res = await pedir(`/indicators/definitions/${COD_CONTEO}/actions/sign`, SID_UNACH, {
        method: "POST",
      });
      expect(res.status).toBe(403);
    });

    it("el CHECK de equivalencia se rompe por los DOS lados", async () => {
      const code = "ZQ-M10-FIRMA-CHECK";
      await definicionLimpia(code);

      // Lado 1: «firmada» sin quién ni cuándo.
      await expect(
        migrador.sinTenant(`UPDATE indicator_definition SET status='firmada' WHERE code=$1`, [
          code,
        ]),
      ).rejects.toThrow(/firma_coherente/);

      // Lado 2: quién y cuándo sin declararse firmada.
      await expect(
        migrador.sinTenant(
          `UPDATE indicator_definition SET signed_by=$2, signed_at=now() WHERE code=$1`,
          [code, MARIA_VT_IDENTITY],
        ),
      ).rejects.toThrow(/firma_coherente/);

      // Lado 3: los tres juntos → pasa.
      await firmar(code);
      const leida = await migrador.sinTenant(
        `SELECT status, signed_by, signed_at FROM indicator_definition WHERE code=$1`,
        [code],
      );
      expect(leida.rows[0]).toMatchObject({ status: "firmada", signed_by: MARIA_VT_IDENTITY });
      expect((leida.rows[0] as { signed_at: Date | null }).signed_at).toBeTruthy();
    });

    it("una fórmula sin numerador no se firma ni atacando la tabla", async () => {
      await expect(firmar(COD_SIN_NUMERADOR)).rejects.toThrow(/firma_completa/);
    });

    it("lo firmado no se edita por detrás", async () => {
      const code = "ZQ-M10-FIRMA-INMUTABLE";
      await definicionLimpia(code);

      // Mientras es PROPUESTA se edita: para eso está el estado.
      const enPropuesta = await migrador.sinTenant(
        `UPDATE indicator_definition SET formula_numerator='se discute' WHERE code=$1
         RETURNING formula_numerator`,
        [code],
      );
      expect(enPropuesta.rows[0]).toMatchObject({ formula_numerator: "se discute" });

      await firmar(code);

      // Ya firmada: cambiar la fórmula dejaría una serie calculada de dos
      // maneras bajo la misma firma.
      await expect(
        migrador.sinTenant(
          `UPDATE indicator_definition SET formula_numerator='otra cosa' WHERE code=$1`,
          [code],
        ),
      ).rejects.toThrow(/No se edita lo que ya está firmado/);

      // Ni la ventana, que es la otra mitad de «12 al mes».
      await expect(
        migrador.sinTenant(
          `UPDATE indicator_definition SET window_label='Trimestre' WHERE code=$1`,
          [code],
        ),
      ).rejects.toThrow(/No se edita lo que ya está firmado/);

      // Ni borrando la firma para volver a firmarla, que es el desvío obvio.
      await expect(
        migrador.sinTenant(
          `UPDATE indicator_definition
              SET status='propuesta', signed_by=NULL, signed_at=NULL WHERE code=$1`,
          [code],
        ),
      ).rejects.toThrow(/Una firma no se borra/);

      // El nombre SÍ se cambia: 0015 dice que renombrar no debe romper la serie
      // histórica, y no altera el cálculo.
      const renombrada = await migrador.sinTenant(
        `UPDATE indicator_definition SET name='Otro nombre' WHERE code=$1 RETURNING name`,
        [code],
      );
      expect(renombrada.rows[0]).toMatchObject({ name: "Otro nombre" });

      // Y RETIRARLA es la salida prevista: la firma queda registrada.
      const retirada = await migrador.sinTenant(
        `UPDATE indicator_definition SET status='retirada' WHERE code=$1
         RETURNING status, signed_by`,
        [code],
      );
      expect(retirada.rows[0]).toMatchObject({
        status: "retirada",
        signed_by: MARIA_VT_IDENTITY,
      });

      await migrador.sinTenant(`DELETE FROM indicator_definition WHERE code=$1`, [code]);
    });

    it("una definición retirada desaparece del catálogo pero no de la historia", async () => {
      const code = "ZQ-M10-RETIRADA";
      await definicionLimpia(code);
      await migrador.sinTenant(
        `UPDATE indicator_definition SET status='retirada' WHERE code=$1`,
        [code],
      );

      const catalogo = (await (
        await pedir("/indicators/definitions", SID_UNACH)
      ).json()) as { code: string }[];
      expect(catalogo.map((d) => d.code)).not.toContain(code);
      expect(catalogo.map((d) => d.code)).toContain(COD_CONTEO);

      const res = await registrar(SID_UNACH, {
        code,
        periodStart: "2026-07-01",
        periodEnd: "2026-07-31",
        value: 1,
        source: "no deberia entrar",
      });
      expect(res.status).toBe(409);

      await migrador.sinTenant(`DELETE FROM indicator_definition WHERE code=$1`, [code]);
    });
  });

  // ==========================================================================
  // El tablero contra la base: «Cifras de operación» (/indicators, arriba)
  // ==========================================================================
  describe("las cifras del tablero cuadran con lo que hay en la tabla", () => {
    /**
     * Ñuble se usa como tenant limpio: la Secretaría Técnica no origina
     * necesidades en ningún otro archivo de esta suite, así que los conteos son
     * exactamente lo que este test siembra y no «lo que hubiera».
     */
    const sembrarNuble = async () => {
      await migrador.comoOrg(ORG_ST_NUBLE, `DELETE FROM challenge WHERE organization_id = $1`, [
        ORG_ST_NUBLE,
      ]);
      await migrador.comoOrg(ORG_ST_NUBLE, `DELETE FROM need WHERE organization_id = $1`, [
        ORG_ST_NUBLE,
      ]);

      // Una necesidad del MES PASADO, convertida ESTE mes. Es el caso corriente:
      // registrar en agosto y convertir en septiembre.
      const need = (
        // #333 (0085): fila ANTERIOR a la regla — su organización no es una empresa. Ver pruebas/anterior-a-la-regla.ts.
        await migrador.anteriorALaRegla(
          ORG_ST_NUBLE,
          `INSERT INTO need (organization_id, created_by, title, original_text, created_at)
           VALUES ($1, $2, 'ZQ-M10 necesidad del mes pasado', 'texto',
                   date_trunc('month', now()) - interval '20 days')
           RETURNING id`,
          [ORG_ST_NUBLE, MARIA_VT_IDENTITY],
        )
      ).rows[0] as { id: string };

      // «Este mes» tiene que ser además PASADO: la ventana del snapshot acaba en
      // el instante de la petición. Con «día 1 + 1 día» a secas, el día 1 de cada
      // mes el desafío quedaba en el futuro y las dos pruebas de abajo caían en
      // rojo (medido el 01-10-2026, también sobre main).
      await migrador.comoOrg(
        ORG_ST_NUBLE,
        `INSERT INTO challenge (organization_id, created_by, need_id, title, created_at)
         VALUES ($1, $2, $3, 'ZQ-M10 desafio de este mes',
                 LEAST(date_trunc('month', now()) + interval '1 day',
                       now() - interval '5 seconds'))`,
        [ORG_ST_NUBLE, MARIA_VT_IDENTITY, need.id],
      );
    };

    const snapshot = async () => {
      const res = await pedir("/indicators/snapshot", SID_ST_NUBLE);
      expect(res.status, await res.clone().text()).toBe(200);
      const cuerpo = (await res.json()) as {
        indicators: { id: string; numerador: number; denominador: number | null; nCelda: number }[];
      };
      return Object.fromEntries(cuerpo.indicators.map((i) => [i.id, i]));
    };

    it("M-03 y M-04 cuentan lo que cuenta la tabla para el mes", async () => {
      await sembrarNuble();
      const ind = await snapshot();
      // Ninguna necesidad creada este mes; un desafío creado este mes.
      expect(ind["M-03"]!.numerador).toBe(0);
      expect(ind["M-04"]!.numerador).toBe(1);
    });

    it("M-06 no dice «sin pares» cuando hay un par medido", async () => {
      // `nCelda` es el número de casos detrás de la cifra: es lo que gobierna el
      // umbral small-N y lo que la pantalla usa para decidir si escribe «Sin
      // pares en el mes» (apps/web/src/app/(protected)/indicators/page.tsx).
      // Se calculaba con la cohorte de M-05 —necesidades CREADAS en la ventana y
      // convertidas dentro de ella—, que no es la población de la mediana: la
      // mediana toma los desafíos del mes con `need_id`, venga la necesidad de
      // cuando venga. Con una necesidad de agosto convertida en septiembre hay
      // un par y la mediana existe, pero la cohorte es 0 y el tablero tapaba la
      // cifra con «Sin pares en el mes».
      await sembrarNuble();
      const ind = await snapshot();
      expect(ind["M-06"]!.numerador).toBeGreaterThan(0);
      expect(
        ind["M-06"]!.nCelda,
        `la mediana vale ${ind["M-06"]!.numerador} días y el tablero declara ${ind["M-06"]!.nCelda} casos detrás`,
      ).toBe(1);
    });

    it("y sí lo dice cuando de verdad no hay ninguno", async () => {
      // El lado que debe pasar: sin él, poner nCelda = 1 a pelo también pasaría.
      await migrador.comoOrg(ORG_ST_NUBLE, `DELETE FROM challenge WHERE organization_id = $1`, [
        ORG_ST_NUBLE,
      ]);
      const ind = await snapshot();
      expect(ind["M-06"]!.nCelda).toBe(0);
      expect(ind["M-04"]!.numerador).toBe(0);
    });
  });

  // ==========================================================================
  // RF-007: comparaciones autorizadas
  // ==========================================================================
  describe("RF-007: comparación entre organizaciones", () => {
    /*
     * #332 (I-11): comparar entre organizaciones es la analítica del territorio.
     * Una universidad no la recibe: 403, con la misma frase que la observación
     * regional. El umbral k = 5 sigue dentro del servicio, para quien sí puede
     * (gobierno regional con relación vigente, o administración de plataforma).
     */
    it("una universidad no compara entre organizaciones", async () => {
      const res = await pedir(
        `/indicators/definitions/${COD_CONTEO}/comparison?from=2026-03-01&to=2026-03-31`,
        SID_UNACH,
      );
      expect(res.status, await res.clone().text()).toBe(403);
      const cuerpo = (await res.json()) as { error: { code: string; message: string } };
      expect(cuerpo.error.code).toBe("VT_AUTH_FORBIDDEN");
      expect(cuerpo.error.message).toMatch(/gobierno regional/);
    });

    /*
     * P-16, decidida el 28-09-2026 (#245): k = 5. Sin variable rige 5, y una
     * variable menor no lo rebaja. Desde #332 se mide con quien puede comparar.
     */
    const compararComoGore = async (umbral: string | undefined) => {
      const previo = process.env.VT_SMALL_N_THRESHOLD;
      if (umbral === undefined) delete process.env.VT_SMALL_N_THRESHOLD;
      else process.env.VT_SMALL_N_THRESHOLD = umbral;
      try {
        const res = await pedir(
          `/indicators/definitions/${COD_CONTEO}/comparison?from=2026-03-01&to=2026-03-31`,
          gore.sid,
        );
        expect(res.status, await res.clone().text()).toBe(200);
        return (await res.json()) as {
          threshold: number;
          rows: { organizationName: string }[];
          hiddenBySmallN: number;
        };
      } finally {
        if (previo === undefined) delete process.env.VT_SMALL_N_THRESHOLD;
        else process.env.VT_SMALL_N_THRESHOLD = previo;
      }
    };

    it("sin variable de entorno compara con k = 5 (P-16), no con un 400 de decisión pendiente", async () => {
      expect((await compararComoGore(undefined)).threshold).toBe(5);
    });

    it("VT_SMALL_N_THRESHOLD=1 no rebaja k por debajo de 5", async () => {
      expect((await compararComoGore("1")).threshold).toBe(5);
    });

    /**
     * RF-007 («Permitir comparaciones autorizadas», P1) NO está implementado, y
     * este test lo congela con nombre y apellido para que el día que se
     * implemente salga en rojo y haya que venir a decidir.
     *
     * `compararEntreOrganizaciones` corre dentro de `withTenantContext`, así que
     * la RLS de `indicator_measurement` le deja ver sólo la organización del
     * contexto. En marzo midieron UnACh (11, muestra 11) y Agrícola (7, muestra
     * 7), las dos sobre k; el gobierno regional no midió nada. Responde cero
     * filas y `hiddenBySmallN = 0`: quien lo lea concluirá que nadie tiene
     * datos. Qué cifras ajenas ve el gobierno regional, y con qué agregación,
     * es una decisión (I-11 dice «la vista agregada», no cuál).
     */
    it("hoy la comparación sólo devuelve la propia organización: el gobierno regional no ve las de UnACh ni Agrícola", async () => {
      const c = await compararComoGore("1");
      expect(c.rows.map((r) => r.organizationName)).toEqual([]);
      expect(c.hiddenBySmallN, "lo ajeno no cuenta ni como escondido").toBe(0);
      // El supuesto del caso: las dos mediciones ajenas existen en la ventana.
      for (const [org, valor] of [
        [ORG_UNACH, 11],
        [ORG_AGRICOLA_LAS_VEGAS, 7],
      ] as const) {
        const hay = await migrador.comoOrg<{ n: string }>(
          org,
          `SELECT count(*) AS n FROM indicator_measurement m
             JOIN indicator_definition d ON d.id = m.definition_id
            WHERE d.code = $1 AND m.period_start = DATE '2026-03-01' AND m.value = $2`,
          [COD_CONTEO, valor],
        );
        expect(Number(hay.rows[0]?.n), org).toBe(1);
      }
    });
  });
});
