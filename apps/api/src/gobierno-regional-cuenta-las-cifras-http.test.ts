/**
 * #332 pieza C — las cifras del territorio por HTTP (migración 0117; I-11 y la
 * propuesta I-35, preguntas 6.1, 6.3, 6.4, 6.5, 6.7 y 6.8 del inventario).
 *
 * La base, caso a caso (otra región, revocada, otros alcances, organizaciones
 * Y casos, complemento, mutaciones de la función), está en
 * `db/tests/m10-el-gobierno-regional-cuenta-las-cifras-de-su-region.sql`. Aquí
 * se mide lo que llega por el camino REAL del API: la relación la otorga la
 * administración por su ruta, la empresa declara su medición por la suya, y
 * cada actor lee con su sesión.
 *
 * La partida usa una región del catálogo (Aysén, «11») porque la celda de
 * región sale de la comuna del catálogo; las necesidades se plantan con el
 * migrador (dueño de las tablas, con el inquilino de cada empresa) porque
 * hacen falta fechas de meses anteriores. La plataforma cuenta TODAS las
 * empresas de la base, así que de ella se miden la forma y las invariantes,
 * no cifras exactas.
 *
 *   G  EL GOBIERNO REGIONAL: 200, su región y «Sin ubicar», 72 celdas, sólo las
 *      claves del contrato y las cifras exactas de la partida.
 *   N  SMALL-N: bajo k → null; sin dato → null (nunca 0); M-05 0 de verdad;
 *      con VT_SMALL_N_THRESHOLD = 6 se endurece; el suelo de la base es K_SMALL_N.
 *   S  6.8: una medición declarada con sampleSize 999 no mueve ninguna celda.
 *   P  LA PLATAFORMA (6.7): 200 sin contexto, 16 regiones y «Sin ubicar».
 *   Q  QUIÉN NO: CORFO, la empresa, la universidad y la Secretaría Técnica →
 *      403 con la misma frase; sin sesión → 401.
 *   R  6.4: un organismo del Estado no registra mediciones (403); la empresa sí.
 *   V  REVOCADA la relación: el gobierno regional recibe 403.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { randomUUID } from "node:crypto";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { K_SMALL_N } from "./common/small-n";
import { MENSAJE_ESTADO_NO_REGISTRA_MEDICIONES, MENSAJE_NO_OBSERVA } from "./common/quien-observa";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { escucharEnLoopback } from "./pruebas/escuchar";
import { aislarPlatformAdmin } from "./pruebas/platform-admin-aislado";

const MARCA = `a332c-${Date.now().toString(36)}`;
const REGION = "Aysén";
const CODIGO = "11";
const COYHAIQUE = "11101";

interface Celda {
  metrica: string;
  regionCodigo: string | null;
  region: string;
  mes: string;
  valor: number | null;
  nOrganizaciones: number | null;
  nCasos: number | null;
  suprimida: boolean;
}
interface Cifras {
  kind: string;
  propuesta: boolean;
  aviso: string;
  ambito: { tipo: string; region: string | null };
  umbralSmallN: number;
  ventana: { tipo: string; desde: string; hasta: string; meses: number };
  metricas: Array<{ id: string; nombre: string; unidad: string; definicion: string }>;
  celdas: Celda[];
}
interface ErrorDelApi {
  error: { code: string; message: string };
}

/** `YYYY-MM` del mes UTC de hace `atras` meses. */
const mes = (atras: number): string => {
  const ahora = new Date();
  const d = new Date(Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth() - atras, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};
/** Un instante del día 2 de ese mes, a mediodía UTC. */
const enElMes = (atras: number): string => `${mes(atras)}-02T12:00:00Z`;

type Actor = "e1" | "e2" | "e3" | "e4" | "e5" | "gore" | "corfo" | "universidad" | "operador";
const REPARTO: ReadonlyArray<{ actor: Actor; tipo: string; rol: string }> = [
  { actor: "e1", tipo: "empresa", rol: "representante_empresarial" },
  { actor: "e2", tipo: "empresa", rol: "representante_empresarial" },
  { actor: "e3", tipo: "empresa", rol: "representante_empresarial" },
  { actor: "e4", tipo: "empresa", rol: "representante_empresarial" },
  { actor: "e5", tipo: "empresa", rol: "representante_empresarial" },
  { actor: "gore", tipo: "estado", rol: "gestor_regional" },
  { actor: "corfo", tipo: "estado", rol: "gestor_regional" },
  { actor: "universidad", tipo: "universidad", rol: "gestor_institucional" },
  { actor: "operador", tipo: "operador", rol: "gestor_regional" },
];
const EMPRESAS: Actor[] = ["e1", "e2", "e3", "e4", "e5"];

describe("#332 C · el gobierno regional cuenta las cifras de su región (0117, I-11 y I-35)", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  let candado: Pool;
  let restaurarPlataforma: (() => Promise<void>) | undefined;
  const org = {} as Record<Actor, string>;
  const sid = {} as Record<Actor, string>;
  const personas: Array<{ persona: string; identidad: string }> = [];
  let admin: { persona: string; identidad: string } | undefined;
  const SID_ADMIN = randomUUID();

  const pedir = (ruta: string, s: string | null, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: { ...(s ? { cookie: `vt_sid=${s}` } : {}), "content-type": "application/json", ...(init.headers ?? {}) },
    });
  const enviar = (ruta: string, s: string, cuerpo: unknown = {}) =>
    pedir(ruta, s, { method: "POST", body: JSON.stringify(cuerpo) });
  const cifras = async (s: string): Promise<Cifras> => {
    const res = await pedir("/regional-observation/indicators", s);
    expect(res.status, await res.clone().text()).toBe(200);
    return (await res.json()) as Cifras;
  };
  const celda = (c: Cifras, metrica: string, region: string | null, atras: number) =>
    c.celdas.find((x) => x.metrica === metrica && x.regionCodigo === region && x.mes === mes(atras));
  const resumen = (x: Celda | undefined) =>
    x ? `${x.valor ?? "-"}|${x.nOrganizaciones ?? "-"}|${x.nCasos ?? "-"}|${x.suprimida}` : "no está";

  const persona = async (nombre: string) => {
    const p = (await migrador.sinTenant<{ id: string }>(`INSERT INTO person (full_name) VALUES ($1) RETURNING id`, [nombre])).rows[0]!.id;
    const i = (await migrador.sinTenant<{ id: string }>(`INSERT INTO vt_identity (person_id) VALUES ($1) RETURNING id`, [p])).rows[0]!.id;
    const x = { persona: p, identidad: i };
    personas.push(x);
    return x;
  };
  const necesidades = async (actor: Actor, n: number, comuna: string | null, atras: number, creadora: string) => {
    for (let i = 0; i < n; i += 1) {
      await migrador.comoOrg(
        org[actor],
        `INSERT INTO need (organization_id, created_by, title, commune_cut, status, created_at)
         VALUES ($1, $2, $3, $4, 'structured', $5)`,
        [org[actor], creadora, `${MARCA} necesidad ${actor} ${i}`, comuna, enElMes(atras)],
      );
    }
  };

  beforeAll(async () => {
    migrador = migradorConTenant("00000000-0000-4000-8000-000000000000", process.env.DATABASE_MIGRATION_URL!);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;
    const sesiones = app.get(SessionService);

    const creadora = await persona(`${MARCA} Creadora Apellido`);
    const lectora = await persona(`${MARCA} Lectora Apellido`);
    for (const r of REPARTO) {
      org[r.actor] = (
        await migrador.sinTenant<{ id: string }>(
          `INSERT INTO organization (legal_name, kind, region) VALUES ($1, $2, $3) RETURNING id`,
          [`${MARCA} ${r.actor}`, r.tipo, REGION],
        )
      ).rows[0]!.id;
      const quien = r.tipo === "empresa" ? creadora : lectora;
      const membresia = (
        await migrador.comoOrg<{ id: string }>(
          org[r.actor],
          `INSERT INTO membership (vt_identity_id, organization_id, role) VALUES ($1, $2, $3) RETURNING id`,
          [quien.identidad, org[r.actor], r.rol],
        )
      ).rows[0]!.id;
      sid[r.actor] = randomUUID();
      await sesiones.registerFixture(sid[r.actor], {
        identityId: quien.identidad,
        organizationId: org[r.actor],
        membershipId: membresia,
        role: r.rol,
      });
    }

    admin = await persona(`${MARCA} Administración Apellido`);
    candado = new Pool({ connectionString: process.env.DATABASE_MIGRATION_URL!, max: 1 });
    restaurarPlataforma = await aislarPlatformAdmin(candado, [admin.identidad]);
    await sesiones.registerFixture(SID_ADMIN, { identityId: admin.identidad, displayName: `${MARCA} Administración` });

    // Mes en curso: una en Coyhaique y una sin comuna por empresa (5 y 5 de 5).
    // Hace un mes: tres en Coyhaique, de tres empresas (bajo k).
    for (const e of EMPRESAS) {
      await necesidades(e, 1, COYHAIQUE, 0, creadora.identidad);
      await necesidades(e, 1, null, 0, creadora.identidad);
    }
    for (const e of ["e1", "e2", "e3"] as Actor[]) await necesidades(e, 1, COYHAIQUE, 1, creadora.identidad);

    // El gobierno regional: la administración le otorga la relación por la ruta.
    const otorgada = await enviar(`/admin/organizations/${org.gore}/regional-observation`, SID_ADMIN);
    expect(otorgada.status, await otorgada.clone().text()).toBe(201);
  });

  afterAll(async () => {
    const fallos: string[] = [];
    const paso = (p: Promise<unknown>) =>
      p.catch((error: unknown) => {
        fallos.push(error instanceof Error ? error.message : String(error));
      });
    const ids = Object.values(org);
    const identidades = personas.map((p) => p.identidad);
    try {
      for (const id of ids) {
        for (const s of [
          `DELETE FROM indicator_measurement WHERE organization_id = $1`,
          `DELETE FROM need WHERE organization_id = $1`,
          `DELETE FROM audit_event WHERE organization_id = $1`,
          `DELETE FROM idempotency_record WHERE organization_id = $1`,
        ]) {
          await paso(migrador.comoOrg(id, s, [id]));
        }
      }
      if (ids.length > 0) {
        await paso(
          migrador.sinTenant(
            `LOCK TABLE regional_observation IN ACCESS EXCLUSIVE MODE;
             ALTER TABLE regional_observation NO FORCE ROW LEVEL SECURITY;
             DELETE FROM regional_observation WHERE observer_organization_id = ANY ('{${ids.join(",")}}'::uuid[]);
             ALTER TABLE regional_observation FORCE ROW LEVEL SECURITY;`,
          ),
        );
      }
      await paso(migrador.sinTenant(`DELETE FROM vt_session WHERE vt_identity_id = ANY($1::uuid[])`, [identidades]));
      for (const id of ids) await paso(migrador.comoOrg(id, `DELETE FROM membership WHERE organization_id = $1`, [id]));
      await paso(migrador.sinTenant(`DELETE FROM organization WHERE id = ANY($1::uuid[])`, [ids]));
    } finally {
      try {
        await restaurarPlataforma?.();
      } finally {
        await paso(migrador.sinTenant(`DELETE FROM vt_identity WHERE id = ANY($1::uuid[])`, [identidades]));
        await paso(migrador.sinTenant(`DELETE FROM person WHERE id = ANY($1::uuid[])`, [personas.map((p) => p.persona)]));
        const restos = await migrador.sinTenant<{ n: string }>(
          `SELECT (SELECT count(*) FROM organization WHERE legal_name LIKE $1)
                + (SELECT count(*) FROM person WHERE full_name LIKE $1) AS n`,
          [`${MARCA}%`],
        );
        const forzada = await migrador.sinTenant<{ f: boolean }>(
          `SELECT relforcerowsecurity AS f FROM pg_class WHERE oid = 'public.regional_observation'::regclass`,
        );
        await candado?.end();
        await migrador.end();
        await app.close();
        await closePool();
        expect(fallos, "la limpieza falló en algún paso").toEqual([]);
        expect(Number(restos.rows[0]?.n ?? -1), "la limpieza dejó organizaciones o personas").toBe(0);
        expect(forzada.rows[0]?.f, "regional_observation tiene que quedar FORZADA").toBe(true);
      }
    }
  });

  it("la migración 0117 está aplicada y su suelo de k es K_SMALL_N", async () => {
    const r = await migrador.sinTenant<{ def: string | null }>(
      `SELECT pg_get_functiondef(to_regprocedure('public.vt_indicadores_del_territorio(integer, integer)')) AS def`,
    );
    const def = r.rows[0]?.def ?? "";
    expect(def, "la 0117 NO está aplicada: este fichero mide esa función").not.toBe("");
    expect(def).toContain(`greatest(COALESCE(p_k, 0), ${K_SMALL_N})`);
  });

  describe("G · el gobierno regional", () => {
    it("G1 · 200 con su región y «Sin ubicar»: 72 celdas y sólo las claves del contrato", async () => {
      const c = await cifras(sid.gore);
      expect(Object.keys(c).sort()).toEqual(["ambito", "aviso", "celdas", "kind", "metricas", "propuesta", "umbralSmallN", "ventana"]);
      expect(c.kind).toBe("territorial");
      expect(c.propuesta).toBe(true);
      expect(c.aviso).toMatch(/PROPUESTA/);
      expect(c.aviso).toMatch(/no son .*resultado atribuible/);
      expect(c.ambito).toEqual({ tipo: "observacion", region: REGION });
      expect(c.umbralSmallN).toBe(K_SMALL_N);
      expect(c.ventana).toEqual({ tipo: "meses", desde: mes(11), hasta: mes(0), meses: 12 });
      expect(c.metricas.map((m) => m.id)).toEqual(["M-03", "M-04", "M-05"]);
      expect(c.celdas).toHaveLength(72);
      expect(new Set(c.celdas.map((x) => x.regionCodigo))).toEqual(new Set([CODIGO, null]));
      expect(new Set(c.celdas.map((x) => x.region))).toEqual(new Set([REGION, "Sin ubicar"]));
      for (const x of c.celdas) {
        expect(Object.keys(x).sort()).toEqual(["mes", "metrica", "nCasos", "nOrganizaciones", "region", "regionCodigo", "suprimida", "valor"]);
      }
      // Ni nombres ni identificadores de organizaciones en la respuesta.
      const texto = JSON.stringify(c);
      expect(texto).not.toContain(MARCA);
      for (const id of Object.values(org)) expect(texto).not.toContain(id);
    });

    it("G2 · las cifras exactas del mes en curso", async () => {
      const c = await cifras(sid.gore);
      expect(resumen(celda(c, "M-03", CODIGO, 0)), "M-03 Aysén").toBe("5|5|5|false");
      expect(resumen(celda(c, "M-03", null, 0)), "M-03 sin ubicar").toBe("5|5|5|false");
      // M-05: 5 necesidades y ninguna convertida: 0 de verdad, con su n.
      expect(resumen(celda(c, "M-05", CODIGO, 0)), "M-05 Aysén").toBe("0|5|5|false");
    });
  });

  describe("N · small-N", () => {
    it("N1 · bajo k de casos (3 de 3 empresas, hace un mes) → null, sin n", async () => {
      expect(resumen(celda(await cifras(sid.gore), "M-03", CODIGO, 1))).toBe("-|-|-|true");
    });

    it("N2 · sin dato → null, nunca 0: M-04 sin desafíos, y un mes vacío", async () => {
      const c = await cifras(sid.gore);
      expect(resumen(celda(c, "M-04", CODIGO, 0))).toBe("-|-|-|true");
      expect(resumen(celda(c, "M-03", CODIGO, 5))).toBe("-|-|-|true");
      for (const x of c.celdas) {
        expect(x.suprimida, `${x.metrica} ${x.region} ${x.mes}`).toBe(x.valor === null);
        if (x.metrica !== "M-05") expect(x.valor, `${x.metrica} ${x.region} ${x.mes}`).not.toBe(0);
        if (!x.suprimida) {
          expect(x.nCasos!).toBeGreaterThanOrEqual(K_SMALL_N);
          expect(x.nOrganizaciones!).toBeGreaterThanOrEqual(K_SMALL_N);
        }
      }
    });

    it("N3 · con VT_SMALL_N_THRESHOLD = 6 se endurece: el 5 de Aysén se esconde", async () => {
      const antes = process.env.VT_SMALL_N_THRESHOLD;
      process.env.VT_SMALL_N_THRESHOLD = "6";
      try {
        const c = await cifras(sid.gore);
        expect(c.umbralSmallN).toBe(6);
        expect(resumen(celda(c, "M-03", CODIGO, 0))).toBe("-|-|-|true");
      } finally {
        if (antes === undefined) delete process.env.VT_SMALL_N_THRESHOLD;
        else process.env.VT_SMALL_N_THRESHOLD = antes;
      }
      expect(resumen(celda(await cifras(sid.gore), "M-03", CODIGO, 0))).toBe("5|5|5|false");
    });
  });

  describe("R · 6.4 y S · 6.8: quién registra mediciones, y que lo declarado no cuenta", () => {
    const medicion = {
      code: "M-03",
      periodStart: `${mes(0)}-01`,
      periodEnd: `${mes(0)}-02`,
      value: 999,
      sampleSize: 999,
      source: "Declarada en la prueba de #332 C",
    };

    it("R1 · el gobierno regional y CORFO (organismos del Estado): 403 al registrar, y la base no cambió", async () => {
      for (const [quien, s, o] of [["el gobierno regional", sid.gore, org.gore], ["CORFO", sid.corfo, org.corfo]] as const) {
        const res = await enviar("/indicators/measurements", s, medicion);
        expect(res.status, quien).toBe(403);
        const cuerpo = (await res.json()) as ErrorDelApi;
        expect(cuerpo.error.code, quien).toBe("VT_AUTH_FORBIDDEN");
        expect(cuerpo.error.message, quien).toBe(MENSAJE_ESTADO_NO_REGISTRA_MEDICIONES);
        const n = await migrador.comoOrg<{ n: string }>(o, `SELECT count(*) AS n FROM indicator_measurement WHERE organization_id = $1`, [o]);
        expect(Number(n.rows[0]!.n), quien).toBe(0);
      }
    });

    it("S1 · la empresa sí registra (201), con sampleSize 999, y ninguna celda se mueve", async () => {
      const antes = await cifras(sid.gore);
      const res = await enviar("/indicators/measurements", sid.e1, medicion);
      expect(res.status, await res.clone().text()).toBe(201);
      const despues = await cifras(sid.gore);
      expect(despues.celdas).toEqual(antes.celdas);
      expect(resumen(celda(despues, "M-03", CODIGO, 0))).toBe("5|5|5|false");
    });
  });

  describe("P · la plataforma, por su camino (6.7)", () => {
    it("P1 · 200 sin contexto: 16 regiones y «Sin ubicar», 612 celdas, con las mismas invariantes", async () => {
      const c = await cifras(SID_ADMIN);
      expect(c.ambito).toEqual({ tipo: "plataforma", region: null });
      expect(c.umbralSmallN).toBe(K_SMALL_N);
      expect(c.celdas).toHaveLength(3 * 17 * 12);
      expect(new Set(c.celdas.map((x) => x.regionCodigo)).size).toBe(17);
      expect(c.celdas.filter((x) => x.regionCodigo === null).every((x) => x.region === "Sin ubicar")).toBe(true);
      for (const x of c.celdas) {
        expect(x.suprimida).toBe(x.valor === null);
        if (!x.suprimida) {
          expect(x.nCasos!).toBeGreaterThanOrEqual(K_SMALL_N);
          expect(x.nOrganizaciones!).toBeGreaterThanOrEqual(K_SMALL_N);
        }
      }
      // La partida está dentro: Aysén del mes en curso tiene al menos sus 5 casos (o está escondida).
      const aysen = celda(c, "M-03", CODIGO, 0)!;
      expect(aysen.suprimida || (aysen.nCasos ?? 0) >= 5).toBe(true);
    });
  });

  describe("Q · quién no", () => {
    it("Q1 · CORFO (sin relación), la empresa, la universidad y la Secretaría Técnica: 403 con la misma frase", async () => {
      for (const [quien, s] of [
        ["CORFO", sid.corfo],
        ["la empresa", sid.e1],
        ["la universidad", sid.universidad],
        ["la Secretaría Técnica", sid.operador],
      ] as const) {
        const res = await pedir("/regional-observation/indicators", s);
        expect(res.status, quien).toBe(403);
        const cuerpo = (await res.json()) as ErrorDelApi;
        expect(cuerpo.error.code, quien).toBe("VT_AUTH_FORBIDDEN");
        expect(cuerpo.error.message, quien).toBe(MENSAJE_NO_OBSERVA);
      }
    });

    it("Q2 · sin sesión: 401", async () => {
      expect((await pedir("/regional-observation/indicators", null)).status).toBe(401);
    });
  });

  describe("V · revocada la relación", () => {
    it("V1 · el gobierno regional recibe 403, como CORFO", async () => {
      const revocada = await enviar(`/admin/organizations/${org.gore}/regional-observation/actions/revoke`, SID_ADMIN);
      expect(revocada.status, await revocada.clone().text()).toBe(200);
      const res = await pedir("/regional-observation/indicators", sid.gore);
      expect(res.status).toBe(403);
      expect(((await res.json()) as ErrorDelApi).error.message).toBe(MENSAJE_NO_OBSERVA);
    });
  });
});
