/**
 * GD-1a — documentos de la necesidad: tests HTTP reales (Nest efímera + fetch,
 * patrón admin-memberships.test.ts; PG real :55432/vt_dev).
 *
 * LIMPIEZA: los file_asset creados por esta suite se ELIMINAN en afterAll como
 * postgres (superusuario BYPASSRLS): vt_app_runtime NO tiene DELETE sobre
 * file_asset (0007, append-only — correcto) y a vt_migrator lo ciega FORCE RLS
 * sin set_config (DEPLOY_LOCAL R2-F1). Los audit_event DocumentAttached se
 * QUEDAN: la auditoría es append-only (VT-SEC-AUD-001), no se limpia evidencia.
 *
 * Decisión documentada (>10 MiB): multer corta en 11 MiB (413 técnico) y el
 * HANDLER valida el tope de negocio de 10 MiB → un archivo de 10 MiB + 1 byte
 * responde 400 VT_VALIDATION_FAILED con mensaje claro (test 3).
 */
import "reflect-metadata";
import { createHash } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { SessionService, closePool, withTx, withTenantContext } from "@vt/auth";
import { AppModule } from "./app.module";
import {
  ORG_UNACH,
  ORG_AGRICOLA_LAS_VEGAS,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  NEED_MIEL_AGRICOLA,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

/** uuids canónicos de vt_identity del seed (db/seed-dev.sql NN=31..33) —
 *  registerFixture exige uuid (FK física session.vt_identity_id, 0008). */
const MARIA_VT_IDENTITY = "00000000-0000-4000-8000-000000000031";
const RODRIGO_VT_IDENTITY = "00000000-0000-4000-8000-000000000032";
const CARLA_VT_IDENTITY = "00000000-0000-4000-8000-000000000033";

const MD_NAME = "informe-proyecto-miel-gd1a.md";
const MD_BYTES = Buffer.from(
  "# Informe del proyecto de miel\n\nAntecedentes de trazabilidad de origen (GD-1a).\n",
  "utf8",
);

/**
 * La limpieza conecta con privilegios. Estaba codificada a mano y SIN
 * contrasena, asi que moria en "SASL: client password must be a string" en
 * cuanto el servidor pedia SCRAM -que es lo que hace el Postgres del
 * docker-compose para conexiones de host-. El fallo salia en el teardown, no en
 * las aserciones: la suite reportaba el archivo en ROJO con todos sus tests en
 * verde, y dejaba filas sin limpiar en una base compartida, que es de donde
 * viene parte de la inestabilidad entre corridas.
 *
 * Sale del entorno: test-setup.ts ya exige DATABASE_MIGRATION_URL y aborta sin
 * ella, asi que la cadena vive en un solo sitio y con la clave que toque.
 */
const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

describe("GD-1a: /needs/:id/documents (HTTP real, PG real)", () => {
  let app: INestApplication;
  let baseUrl: string;
  let sessionService: SessionService;
  /** ids de file_asset creados — se limpian en afterAll como postgres. */
  const createdIds: string[] = [];

  const SID_RODRIGO = "bbbb1111-2222-4333-8444-666666660001";
  const SID_MARIA = "bbbb1111-2222-4333-8444-666666660002";
  const SID_SIN_CONTEXTO = "bbbb1111-2222-4333-8444-666666660003";

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    const address = app.getHttpServer().address() as { port: number };
    baseUrl = `http://127.0.0.1:${address.port}`;
    sessionService = app.get(SessionService);

    // Rodrigo con contexto Agrícola (representante_empresarial → need.update).
    await sessionService.registerFixture(SID_RODRIGO, {
      identityId: RODRIGO_VT_IDENTITY,
      displayName: "Rodrigo Pérez",
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });
    // María con contexto UnACh: la need …052 (Agrícola) le es AJENA.
    await sessionService.registerFixture(SID_MARIA, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
      role: "gestor_institucional",
    });
    // Carla SIN contexto activo → el PolicyGuard corta con 403.
    await sessionService.registerFixture(SID_SIN_CONTEXTO, {
      identityId: CARLA_VT_IDENTITY,
      displayName: "Carla Muñoz",
    });
  });

  afterAll(async () => {
    // Limpieza declarada: DELETE de MIS ids como postgres (BYPASSRLS).
    // vt_app no puede (sin DELETE — correcto, 0007); vt_migrator queda ciego
    // por FORCE RLS (R2-F1). audit_event se queda: append-only.
    if (createdIds.length > 0) {
      const admin = new Pool({
        connectionString: URL_MIGRADOR,
        max: 1,
      });
      try {
        await admin.query(`DELETE FROM file_asset WHERE id = ANY($1::uuid[])`, [createdIds]);
      } finally {
        await admin.end();
      }
    }
    await app.close();
    await closePool();
  });

  const postMultipart = (path: string, sid: string, name: string, mime: string, bytes: Buffer) => {
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(bytes)], { type: mime }), name);
    return fetch(`${baseUrl}/api/v1${path}`, {
      method: "POST",
      headers: { cookie: `vt_sid=${sid}` },
      body: form,
    });
  };
  const get = (path: string, sid: string) =>
    fetch(`${baseUrl}/api/v1${path}`, { headers: { cookie: `vt_sid=${sid}` } });

  it("(1) Rodrigo adjunta un .md a SU need → 201 + fila en PG + DocumentAttached sin file_name", async () => {
    const res = await postMultipart(
      `/needs/${NEED_MIEL_AGRICOLA}/documents`,
      SID_RODRIGO,
      MD_NAME,
      "text/markdown",
      MD_BYTES,
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as any;
    createdIds.push(body.id);
    expect(body.fileName).toBe(MD_NAME);
    expect(body.mimeType).toBe("text/markdown");
    expect(body.sizeBytes).toBe(MD_BYTES.length);
    expect(body.createdAt).toBeTruthy();
    expect(body.content).toBeUndefined(); // el wire jamás lleva bytes

    // Fila en PG bajo el tenant Agrícola (RLS): uploaded_by = uuid canónico.
    const filas = await withTx((tx) =>
      withTenantContext(
        tx,
        { organizationId: ORG_AGRICOLA_LAS_VEGAS } as any,
        async (t) =>
          (await t.query(
            `SELECT organization_id, need_id, uploaded_by, file_name, mime_type, size_bytes
               FROM file_asset WHERE id = $1`,
            [body.id],
          )) as any[],
      ),
    );
    expect(filas.length).toBe(1);
    expect(filas[0].organization_id).toBe(ORG_AGRICOLA_LAS_VEGAS);
    expect(filas[0].need_id).toBe(NEED_MIEL_AGRICOLA);
    expect(filas[0].uploaded_by).toBe(RODRIGO_VT_IDENTITY);
    expect(filas[0].file_name).toBe(MD_NAME);
    expect(Number(filas[0].size_bytes)).toBe(MD_BYTES.length);

    // Evidencia: DocumentAttached en la MISMA tx; detail SOLO IDs/códigos.
    const events = await withTx((tx) =>
      withTenantContext(
        tx,
        { organizationId: ORG_AGRICOLA_LAS_VEGAS } as any,
        async (t) =>
          (await t.query(
            `SELECT event_type, subject_type, subject_id, detail FROM audit_event
              WHERE event_type = 'DocumentAttached' AND detail->>'fileAssetId' = $1`,
            [body.id],
          )) as any[],
      ),
    );
    expect(events.length).toBe(1);
    expect(events[0].subject_type).toBe("need");
    expect(events[0].subject_id).toBe(NEED_MIEL_AGRICOLA);
    expect(events[0].detail.fileAssetId).toBe(body.id);
    expect(events[0].detail.needId).toBe(NEED_MIEL_AGRICOLA);
    expect(events[0].detail.organizationId).toBe(ORG_AGRICOLA_LAS_VEGAS);
    expect(events[0].detail.mimeType).toBe("text/markdown");
    expect(events[0].detail.sizeBytes).toBe(MD_BYTES.length);
    // file_name JAMÁS en el detail (puede llevar PII — privacidad.md §2.2).
    const raw = JSON.stringify(events[0].detail);
    expect(raw).not.toContain(MD_NAME);
    expect(raw).not.toContain("informe-proyecto");
    expect(events[0].detail.fileName).toBeUndefined();
  });

  it("(2) mime fuera de la whitelist → 400 VT_VALIDATION_FAILED con mensaje claro", async () => {
    const res = await postMultipart(
      `/needs/${NEED_MIEL_AGRICOLA}/documents`,
      SID_RODRIGO,
      "malicia.html",
      "text/html",
      Buffer.from("<html></html>", "utf8"),
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as any;
    expect(body.error.code).toBe("VT_VALIDATION_FAILED");
    expect(body.error.message).toMatch(/PDF|texto|Markdown|PNG|JPEG/);
    // Nada quedó en PG.
    const filas = await withTx((tx) =>
      withTenantContext(
        tx,
        { organizationId: ORG_AGRICOLA_LAS_VEGAS } as any,
        async (t) =>
          (await t.query(`SELECT id FROM file_asset WHERE file_name = 'malicia.html'`, [])) as any[],
      ),
    );
    expect(filas.length).toBe(0);
  });

  it("(3) 10 MiB + 1 byte → 400 VT_VALIDATION_FAILED (decisión: multer corta recién en 11 MiB; el tope de negocio 10 MiB lo valida el handler)", async () => {
    const big = Buffer.alloc(10_485_761, 0x61); // 'a' × (10 MiB + 1)
    const res = await postMultipart(
      `/needs/${NEED_MIEL_AGRICOLA}/documents`,
      SID_RODRIGO,
      "gigante.txt",
      "text/plain",
      big,
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as any;
    expect(body.error.code).toBe("VT_VALIDATION_FAILED");
    expect(body.error.message).toMatch(/10 MB/);
  });

  it("(4) María/UnACh lista documentos de la need …052 (ajena) → 404 indistinguible", async () => {
    const res = await get(`/needs/${NEED_MIEL_AGRICOLA}/documents`, SID_MARIA);
    expect(res.status).toBe(404);
    const body = (await res.json()) as any;
    expect(body.error.code).toBe("VT_NOT_FOUND");
    // Mismo mensaje que una need inexistente: no se revela que existe (B3 §33).
    const ghost = await get(
      `/needs/00000000-0000-4000-8000-0000000000ff/documents`,
      SID_MARIA,
    );
    expect(ghost.status).toBe(404);
    expect(((await ghost.json()) as any).error.message).toBe(body.error.message);
    // Y el contenido del doc de Rodrigo tampoco es alcanzable para María.
    const contentRes = await get(
      `/needs/${NEED_MIEL_AGRICOLA}/documents/${createdIds[0]}/content`,
      SID_MARIA,
    );
    expect(contentRes.status).toBe(404);
  });

  it("(5) descarga: bytes idénticos (sha256) + Content-Type y Content-Disposition correctos", async () => {
    const res = await get(
      `/needs/${NEED_MIEL_AGRICOLA}/documents/${createdIds[0]}/content`,
      SID_RODRIGO,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/markdown");
    const disposition = res.headers.get("content-disposition") ?? "";
    expect(disposition).toContain("attachment");
    expect(disposition).toContain(MD_NAME);
    const bytes = Buffer.from(await res.arrayBuffer());
    const hash = (b: Buffer) => createHash("sha256").update(b).digest("hex");
    expect(hash(bytes)).toBe(hash(MD_BYTES));
    expect(bytes.length).toBe(MD_BYTES.length);
  });

  /*
   * VT-INT-SEC-001, por la ruta de verdad.
   *
   * La función que mira los bytes tiene su propia suite —los dos lados de cada
   * regla— y aquí se prueba lo que aquélla no puede: que el controlador la
   * LLAMA. Una comprobación escrita y no cableada es la forma más silenciosa de
   * no tener una comprobación.
   */
  it("(5-bis) un ejecutable diciendo que es PNG no se guarda, y nada queda en PG", async () => {
    const antes = await withTx((tx) =>
      tx.query(`SELECT count(*)::text AS n FROM file_asset`),
    );

    const res = await postMultipart(
      `/needs/${NEED_MIEL_AGRICOLA}/documents`,
      SID_RODRIGO,
      "informe.png",
      "image/png",
      Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]),
    );
    expect(res.status).toBe(400);

    const despues = await withTx((tx) =>
      tx.query(`SELECT count(*)::text AS n FROM file_asset`),
    );
    // Contra la foto de antes y no contra cero: otras pruebas de este archivo
    // dejan las suyas, y exigir cero mediría que la tabla esté impoluta.
    expect(JSON.stringify(despues)).toBe(JSON.stringify(antes));
  });

  it("(5-ter) EL LADO QUE DEBE PASAR: un PNG de verdad sí entra", async () => {
    const png = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.from("bytes de relleno del cuerpo del png", "utf8"),
    ]);
    const res = await postMultipart(
      `/needs/${NEED_MIEL_AGRICOLA}/documents`,
      SID_RODRIGO,
      "grafico.png",
      "image/png",
      png,
    );
    expect(res.status, await res.clone().text()).toBe(201);
    createdIds.push(((await res.json()) as { id: string }).id);
  });

  it("(6) sesión SIN contexto activo → 403 VT_CONTEXT_INVALID del guard", async () => {
    const res = await get(`/needs/${NEED_MIEL_AGRICOLA}/documents`, SID_SIN_CONTEXTO);
    expect(res.status).toBe(403);
    const body = (await res.json()) as any;
    expect(body.error.code).toBe("VT_CONTEXT_INVALID");
  });

  it("(7) GD-1b: estructurar con IA menciona adjuntos y no filtra el nombre de archivo", async () => {
    const res = await fetch(
      `${baseUrl}/api/v1/needs/${NEED_MIEL_AGRICOLA}/actions/structure-with-ai`,
      { method: "POST", headers: { cookie: `vt_sid=${SID_RODRIGO}` } },
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      suggestions: { suggestionId: string; text: string }[];
    };
    const sug3 = body.suggestions.find((s) => s.suggestionId === "sug-3");
    expect(sug3?.text).toMatch(/adjunto/i);
    expect(JSON.stringify(body)).not.toContain(MD_NAME);
  });
});
