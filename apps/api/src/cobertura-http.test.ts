/**
 * La cobertura territorial por HTTP — ADR-075, migración 0062.
 *
 * `organization.comuna_cut` dice dónde ESTÁ una organización. Esto dice dónde
 * OPERA, que es la pregunta que hace la búsqueda territorial. Lo que se mide
 * aquí son cuatro cosas que, de fallar, no se verían desde la pantalla:
 *
 *  1. **Que escriba en la organización del CONTEXTO.** El cuerpo no lleva
 *     identificador de organización a propósito (ADR-026): si lo llevara, el
 *     guard diría que sí —esta persona gestiona SU organización— y la escritura
 *     caería en otra.
 *  2. **Que la normalización llegue hasta la base**, y no sólo hasta la función
 *     pura que la prueba de unidad ya cubre.
 *  3. **Que lo subsumido se DIGA.** Un servidor que descarta parte de lo que le
 *     mandaron y contesta como si nada enseña a desconfiar de lo que devuelve.
 *  4. **Que quien no administra no escriba.** Sin este caso, un guard mal puesto
 *     pasaría las tres de arriba.
 *
 * QUIÉN LA DECLARA — #342 (L-196, decisión del dueño del 07-10-2026). Hasta
 * #342 la declaraba la gestora de la organización. Ningún rol de organización
 * lo hace ya (`organization.manage` es de la plataforma): María la declara
 * aquí porque administra la PLATAFORMA —se la sienta en `platform_admin` en
 * `beforeAll`— y tiene la UnACh como contexto. LEERLA sigue siendo de
 * cualquiera con contexto (`organization.view`).
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { aislarPlatformAdmin } from "./pruebas/platform-admin-aislado";
import {
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
  CARLA_VT_IDENTITY,
  ORG_UNACH,
  ORG_UBB,
  ORG_AGRICOLA_LAS_VEGAS,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_CARLA_UBB,
  MEMBERSHIP_RODRIGO_AGRICOLA,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

const SID_MARIA = "eeee1111-2222-4333-8444-5555555500d1";
const SID_RODRIGO = "eeee1111-2222-4333-8444-5555555500d2";
/** Gestora institucional de la UBB, sin capacidad de plataforma: el rol que la declaraba hasta #342. */
const SID_CARLA = "eeee1111-2222-4333-8444-5555555500d3";

/** Ñuble y Biobío. Chillán es de Ñuble; Concepción, de Biobío. */
const NUBLE = "16";
const BIOBIO = "08";
const CHILLAN = "16101";
const CONCEPCION = "08101";

describe("GET/PUT /organizations/mine/cobertura", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: Pool;
  let restaurarAdmins: (() => Promise<void>) | undefined;

  const fijar = (sid: string, cobertura: unknown) =>
    fetch(`${baseUrl}/api/v1/organizations/mine/cobertura`, {
      method: "PUT",
      headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json" },
      body: JSON.stringify({ cobertura }),
    });

  const leer = (sid: string) =>
    fetch(`${baseUrl}/api/v1/organizations/mine/cobertura`, {
      headers: { cookie: `vt_sid=${sid}` },
    });

  const enLaBase = async (orgId: string) =>
    (
      await migrador.query(
        `SELECT region_codigo, comuna_cut FROM organization_cobertura
          WHERE organization_id = $1 ORDER BY region_codigo, comuna_cut NULLS FIRST`,
        [orgId],
      )
    ).rows as { region_codigo: string; comuna_cut: string | null }[];

  /*
   * La limpieza va con el inquilino PUESTO, organización por organización. La
   * 0062 lleva FORCE ROW LEVEL SECURITY y la política del DELETE exige
   * `organization_id = vt_current_org()`: sin inquilino el DELETE no falla,
   * borra cero filas. Medido el 05-10-2026: esta limpieza era un no-op, la
   * cobertura «toda Ñuble» de UnACh sobrevivía a la corrida y
   * `directorio-small-n-http.test.ts` fallaba 2 de 9, dentro de `pnpm verify`
   * y a solas. Es el mismo defecto que `directorio-alcance-http.test.ts` anotó
   * el 21-09. Por eso al final se COMPRUEBA que no quedó nada: una limpieza
   * que no limpia tiene que fallar en voz alta.
   */
  const limpiar = async () => {
    // La UBB también (#342): es la de la gestora que NO debe poder escribirla.
    const orgs = [ORG_UNACH, ORG_AGRICOLA_LAS_VEGAS, ORG_UBB];
    const c = await migrador.connect();
    try {
      for (const orgId of orgs) {
        await c.query("BEGIN");
        await c.query("SELECT set_config('vt.organization_id', $1, true)", [orgId]);
        await c.query("DELETE FROM organization_cobertura WHERE organization_id = $1", [orgId]);
        await c.query("COMMIT");
      }
      const quedan = await c.query(
        "SELECT count(*)::int AS n FROM organization_cobertura WHERE organization_id = ANY($1::uuid[])",
        [orgs],
      );
      if (quedan.rows[0].n !== 0) {
        throw new Error(`la limpieza de cobertura dejó ${quedan.rows[0].n} fila(s)`);
      }
    } catch (e) {
      await c.query("ROLLBACK").catch(() => undefined);
      throw e;
    } finally {
      c.release();
    }
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    migrador = new Pool({ connectionString: URL_MIGRADOR, max: 1 });
    // #342: administra la plataforma María, y sólo ella. El candado queda tomado
    // hasta `afterAll` (#149).
    restaurarAdmins = await aislarPlatformAdmin(migrador, [MARIA_VT_IDENTITY]);

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_CARLA, {
      identityId: CARLA_VT_IDENTITY,
      organizationId: ORG_UBB,
      membershipId: MEMBERSHIP_CARLA_UBB,
      role: "gestor_institucional",
    });
    await svc.registerFixture(SID_MARIA, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
      role: "gestor_institucional",
    });
    await svc.registerFixture(SID_RODRIGO, {
      identityId: RODRIGO_VT_IDENTITY,
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });

    /*
     * La base limpia ANTES, no sólo después: si una corrida anterior murió a
     * mitad, sus filas harían pasar o fallar a ésta por motivos que no son
     * suyos. Una prueba que depende de cómo terminó la anterior no mide.
     */
    await limpiar();
  });

  afterAll(async () => {
    try {
      await limpiar();
    } finally {
      try {
        await restaurarAdmins?.();
      } finally {
        await migrador.end();
        await app.close();
        await closePool();
      }
    }
  });

  it("quien administra la plataforma declara la cobertura, y queda en la organización del contexto", async () => {
    const r = await fijar(SID_MARIA, [
      { regionCodigo: NUBLE, comunaCut: CHILLAN },
      { regionCodigo: BIOBIO, comunaCut: null },
    ]);
    expect(r.status).toBe(200);

    expect(await enLaBase(ORG_UNACH)).toEqual([
      { region_codigo: BIOBIO, comuna_cut: null },
      { region_codigo: NUBLE, comuna_cut: CHILLAN },
    ]);
    // Y NO en la ajena: el cuerpo no lleva organización y el contexto manda.
    expect(await enLaBase(ORG_AGRICOLA_LAS_VEGAS)).toEqual([]);
  });

  it("la lee de vuelta", async () => {
    const r = await leer(SID_MARIA);
    expect(r.status).toBe(200);
    const cuerpo = (await r.json()) as { cobertura: unknown[] };
    expect(cuerpo.cobertura).toHaveLength(2);
  });

  it("reemplaza entero: mandar menos deja menos", async () => {
    const r = await fijar(SID_MARIA, [{ regionCodigo: NUBLE, comunaCut: CHILLAN }]);
    expect(r.status).toBe(200);
    expect(await enLaBase(ORG_UNACH)).toEqual([{ region_codigo: NUBLE, comuna_cut: CHILLAN }]);
  });

  it("la región entera subsume a su comuna, y LO DICE", async () => {
    const r = await fijar(SID_MARIA, [
      { regionCodigo: NUBLE, comunaCut: null },
      { regionCodigo: NUBLE, comunaCut: CHILLAN },
    ]);
    expect(r.status).toBe(200);

    const cuerpo = (await r.json()) as {
      cobertura: unknown[];
      subsumidas: { regionCodigo: string; comunaCut: string }[];
    };
    expect(cuerpo.cobertura).toHaveLength(1);
    expect(cuerpo.subsumidas).toEqual([{ regionCodigo: NUBLE, comunaCut: CHILLAN }]);

    // Y la base tiene una fila, no dos: la normalización llega hasta el motor.
    expect(await enLaBase(ORG_UNACH)).toEqual([{ region_codigo: NUBLE, comuna_cut: null }]);
  });

  it("una comuna que no es de la región declarada no entra, y lo explica", async () => {
    const antes = await enLaBase(ORG_UNACH);
    const r = await fijar(SID_MARIA, [{ regionCodigo: NUBLE, comunaCut: CONCEPCION }]);

    expect(r.status).toBe(400);
    const cuerpo = (await r.json()) as { error: { code: string; message: string } };
    expect(cuerpo.error.code).toBe("VT_VALIDATION_FAILED");
    expect(cuerpo.error.message).toContain(CONCEPCION);
    // Y no escribió nada: una petición rechazada no deja media cobertura.
    expect(await enLaBase(ORG_UNACH)).toEqual(antes);
  });

  it("una región inventada tampoco", async () => {
    const r = await fijar(SID_MARIA, [{ regionCodigo: "99", comunaCut: null }]);
    expect(r.status).toBe(400);
  });

  /*
   * EL LADO QUE DEBE FALLAR.
   *
   * Sin este caso, un `@RequirePolicy` mal puesto —o quitado— pasaría todas las
   * de arriba: María administra la plataforma y seguiría pudiendo. Lo que aquí
   * se fija es que NINGÚN rol de organización declara dónde opera la suya
   * (#342, L-196): ni Rodrigo, que representa a una empresa, ni Carla, gestora
   * institucional de la UBB, que hasta #342 sí podía. Las dos peticiones son
   * válidas —es la misma que María hace arriba con 200—.
   */
  it("ningún rol de organización declara la cobertura de la suya: 403, también una gestora", async () => {
    for (const [sid, organizacion] of [
      [SID_RODRIGO, ORG_AGRICOLA_LAS_VEGAS],
      [SID_CARLA, ORG_UBB],
    ] as const) {
      const r = await fijar(sid, [{ regionCodigo: BIOBIO, comunaCut: null }]);

      expect(r.status).toBe(403);
      expect(((await r.json()) as { error: { code: string; message: string } }).error).toMatchObject({
        code: "VT_AUTH_FORBIDDEN",
        message:
          "La ficha de una organización y su cobertura las mantiene la administración de la plataforma, " +
          "no la propia organización. Si hay un dato que corregir, " +
          "pídeselo a quien administra la plataforma.",
      });
      expect(await enLaBase(organizacion)).toEqual([]);
      // Leerla sí: es de cualquiera con contexto.
      expect((await leer(sid)).status).toBe(200);
    }
  });
});
