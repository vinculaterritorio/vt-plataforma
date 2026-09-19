/**
 * Una organización puede declarar SU COMUNA, y la red la usa.
 *
 * ──────────────────────────────────────────────────────────────── QUÉ CIERRA
 *
 * El catálogo territorial (migración 0057) no sirve de nada si nadie puede
 * colgarse de él. Hasta aquí una organización sólo tenía `region`, texto libre:
 * quien escribía «Ñuble» y quien escribía «Región de Ñuble» quedaban en sitios
 * distintos, y el que escribía «ñuble» con minúscula o «Nuble» sin tilde
 * desaparecía del mapa —la coropleta lo contaba como «sin ubicar»—.
 *
 * Con `comuna_cut` el territorio deja de ser una cadena y pasa a ser una clave
 * foránea contra las 346 comunas del Estado. Y la red lo usa: si la organización
 * declaró comuna, su región sale del catálogo y no del texto que alguien escribió.
 *
 * Las dos mitades se prueban aquí, porque una sin la otra no vale: poder
 * declararla y que eso CAMBIE lo que se pinta.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import type { AddressInfo } from "node:net";
import { getPool, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { acunarSesion } from "./tools/acunar-sesion";
import { CARLA_VT_IDENTITY, ORG_UBB, MEMBERSHIP_CARLA_UBB } from "./mocks/mock-corpus";

/** Chillán Viejo (Ñuble). Una comuna real, con su CUT real. */
const CHILLAN_VIEJO = "16103";

describe("una organización declara su comuna", () => {
  let app: INestApplication;
  let baseUrl: string;
  let sid: string;
  const creadas: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await app.listen(0);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;

    // El alta de organización es de plataforma; Carla es la administradora.
    await getPool().query(
      `INSERT INTO platform_admin (vt_identity_id) VALUES ($1) ON CONFLICT DO NOTHING`,
      [CARLA_VT_IDENTITY],
    );
    const s = await acunarSesion({
      identityId: CARLA_VT_IDENTITY,
      organizationId: ORG_UBB,
      membershipId: MEMBERSHIP_CARLA_UBB,
      ttlSeconds: 600,
    });
    sid = s.sid;
  });

  afterAll(async () => {
    for (const id of creadas) {
      await getPool().query(`DELETE FROM organization WHERE id = $1`, [id]).catch(() => undefined);
    }
    await app.close();
    await closePool();
  });

  const crear = (body: unknown) =>
    fetch(`${baseUrl}/api/v1/admin/organizations`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: `vt_sid=${sid}` },
      body: JSON.stringify(body),
    });

  it("se crea con su comuna y la respuesta la trae", async () => {
    const res = await crear({
      legalName: "Cooperativa de prueba territorial",
      kind: "empresa",
      comunaCut: CHILLAN_VIEJO,
    });
    expect(res.status).toBe(201);
    const org = (await res.json()) as { organizationId: string; comunaCut?: string };
    creadas.push(org.organizationId);
    expect(org.comunaCut).toBe(CHILLAN_VIEJO);

    const { rows } = await getPool().query(
      `SELECT comuna_cut FROM organization WHERE id = $1`,
      [org.organizationId],
    );
    expect((rows[0] as { comuna_cut: string }).comuna_cut).toBe(CHILLAN_VIEJO);
  });

  it("sin comuna se crea igual: es opcional, no se inventa una", async () => {
    // Las organizaciones que ya existen no tienen comuna, y obligar aquí
    // dejaría el alta rota para quien todavía no la sabe.
    const res = await crear({ legalName: "Sin territorio declarado", kind: "empresa" });
    expect(res.status).toBe(201);
    const org = (await res.json()) as { organizationId: string; comunaCut?: string | null };
    creadas.push(org.organizationId);
    expect(org.comunaCut ?? null).toBeNull();
  });

  it("una comuna que no existe se rechaza con 400, no con un 500 de la base", async () => {
    // Sin validación, la clave foránea lo cazaría igual... y saldría como «Error
    // interno del servidor», que le dice a quien rellena el formulario que el
    // producto está roto en vez de que se equivocó de código.
    const res = await crear({
      legalName: "Comuna inventada",
      kind: "empresa",
      comunaCut: "99999",
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe("VT_VALIDATION_FAILED");
    expect(body.error.message).toMatch(/comuna/i);
  });

  it("un CUT con forma inválida se rechaza igual", async () => {
    const res = await crear({ legalName: "Forma mala", kind: "empresa", comunaCut: "16-103" });
    expect(res.status).toBe(400);
  });

  it("LA RED usa la región del catálogo, no el texto libre", async () => {
    /*
     * Esta es la mitad que hace útil a la otra. Se crea una organización con
     * comuna de Ñuble y con el texto libre EN BLANCO —que es como nacen todas
     * ahora— y se comprueba que la red le atribuye «Ñuble» igualmente.
     *
     * Antes, sin texto, la coropleta la contaba como «sin ubicar»: existía en el
     * país y no aparecía en el mapa.
     */
    const res = await crear({
      legalName: "Vivero del Itata de prueba",
      kind: "empresa",
      comunaCut: CHILLAN_VIEJO,
    });
    const org = (await res.json()) as { organizationId: string };
    creadas.push(org.organizationId);

    const { rows } = await getPool().query(
      `SELECT o.region AS texto_libre,
              (SELECT r.nombre FROM comuna c JOIN region r ON r.codigo = c.region_codigo
                WHERE c.cut = o.comuna_cut) AS del_catalogo
         FROM organization o WHERE o.id = $1`,
      [org.organizationId],
    );
    const fila = rows[0] as { texto_libre: string | null; del_catalogo: string | null };
    expect(fila.texto_libre).toBeNull(); // nadie escribió nada
    expect(fila.del_catalogo).toMatch(/Ñuble/); // y aun así el país la ubica
  });
});
