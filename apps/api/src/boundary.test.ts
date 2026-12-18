/**
 * T-BOUNDARY — Tests de edge cases y validación de límites.
 * Verifica comportamiento en fronteras: tamaños, tipos, enums, métodos no soportados, RLS.
 *
 * Suite de tests:
 *  - Tamaños extremos: título 0 chars (400), 500 chars (200), 5000 chars (400)
 *  - Description: null (válido), vacío, 100k chars
 *  - Territory: null (válido), fuera del catálogo
 *  - Organization: crear con org ajena → 403 + RLS check
 *  - Memberships: listar con membershipId ajeno → 404 vs RLS silencio
 *  - Convert: need ya convertida → 409
 *  - HTTP: método no soportado → 405
 *  - Enums: role con valores inválidos → 400
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { SessionService, closePool, withTx, withTenantContext, type Tx } from "@vt/auth";
import type { RequestContext } from "@vt/contracts";
import { AppModule } from "./app.module";
import {
  ORG_AGRICOLA_LAS_VEGAS,
  ORG_UBB,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  MEMBERSHIP_CARLA_UBB,
  RODRIGO_VT_IDENTITY,
  CARLA_VT_IDENTITY,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

const RUN = `boundary-${Date.now().toString(36)}`;
type Row = Record<string, unknown>;

const pgTenant = <T>(organizationId: string, fn: (t: Tx) => Promise<T>): Promise<T> =>
  withTx((tx) => withTenantContext(tx, { organizationId } as unknown as RequestContext, fn));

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

describe("T-BOUNDARY — Validación de límites y edge cases", () => {
  let app: INestApplication;
  let baseUrl: string;
  let sessionService: SessionService;

  const createdNeeds: { id: string; orgId: string }[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);

    const address = app.getHttpServer().address() as { port: number };
    baseUrl = `http://127.0.0.1:${address.port}`;

    sessionService = app.get(SessionService);

    // Sesión para Rodrigo (Agrícola)
    await sessionService.registerFixture("33333333-3333-4333-8333-333333333333", {
      identityId: RODRIGO_VT_IDENTITY,
      displayName: "Rodrigo Boundary",
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });

    // Sesión para Carla (UBB)
    await sessionService.registerFixture("44444444-4444-4444-8444-444444444444", {
      identityId: CARLA_VT_IDENTITY,
      displayName: "Carla Boundary",
      organizationId: ORG_UBB,
      membershipId: MEMBERSHIP_CARLA_UBB,
      role: "gestor_institucional",
    });
  });

  afterAll(async () => {
    const orgs = new Set(createdNeeds.map((n) => n.orgId));
    if (orgs.size > 0) {
      const migrator = new Pool({
        connectionString: URL_MIGRADOR,
        max: 1,
      });
      const client = await migrator.connect();
      try {
        for (const orgId of orgs) {
          const needIds = createdNeeds.filter((n) => n.orgId === orgId).map((n) => n.id);
          if (needIds.length > 0) {
            await client.query("BEGIN");
            await client.query("SELECT set_config('vt.organization_id', $1, true)", [orgId]);
            // Eliminar challenges vinculados primero (FK)
            await client.query("DELETE FROM challenge WHERE need_id = ANY($1::uuid[])", [needIds]);
            // Luego eliminar las needs
            await client.query("DELETE FROM need WHERE id = ANY($1::uuid[])", [needIds]);
            await client.query("COMMIT");
          }
        }
      } finally {
        client.release();
        await migrator.end();
      }
    }
    await app.close();
    await closePool();
  });

  // ────────────────────────────────────────────────────────── Tamaños
  describe("Tamaños extremos de campo", () => {
    it("B-SIZE-1: title vacío (0 chars) → 400 o acepta default", async () => {
      const res = await fetch(`${baseUrl}/api/v1/needs`, {
        method: "POST",
        headers: {
          cookie: "vt_sid=33333333-3333-4333-8333-333333333333",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          // Calidad en origen: comuna del catálogo (San Carlos) y sector.
          communeCut: "16301", sectorCode: "salud",
          title: "",
          description: "Con title vacío",
        }),
      });
      // Contrato: vacío se interpreta como default, aceptado (title ?? "")
      expect([200, 201, 400]).toContain(res.status);
    });

    // El contrato fija `NeedDraftInput.title maxLength: 300`. Hasta el 01-10-2026
    // estas dos pruebas afirmaban lo contrario —500 caracteres «válido», y 5.000
    // «puede aceptar o rechazar»— y nada en el servidor lo acotaba (dictamen BE, H-01).
    const postTitulo = (title: string) =>
      fetch(`${baseUrl}/api/v1/needs`, {
        method: "POST",
        headers: {
          cookie: "vt_sid=33333333-3333-4333-8333-333333333333",
          "content-type": "application/json",
        },
        body: JSON.stringify({ communeCut: "16301", sectorCode: "salud", title, description: "Límite del título" }),
      });

    it("B-SIZE-2: title de 300 caracteres (el tope del contrato) → 201, guardado entero", async () => {
      const enElLimite = "A".repeat(300);
      const res = await postTitulo(enElLimite);
      expect(res.status).toBe(201);
      const body = (await res.json()) as any;
      if (body.id) createdNeeds.push({ id: body.id, orgId: ORG_AGRICOLA_LAS_VEGAS });
      expect(body.title).toBe(enElLimite);
    });

    it("B-SIZE-3: title de 301 y de 5000 caracteres → 400 con el campo, y no se crea nada", async () => {
      for (const largo of [301, 5000]) {
        const res = await postTitulo("X".repeat(largo));
        expect(res.status, `título de ${largo}`).toBe(400);
        const body = (await res.json()) as { error: { code: string; details?: { field?: string }[] } };
        expect(body.error.code).toBe("VT_VALIDATION_FAILED");
        expect(body.error.details?.[0]?.field).toBe("title");
      }
    });

    it("B-SIZE-4: description null (válido) → acepta default vacío", async () => {
      const res = await fetch(`${baseUrl}/api/v1/needs`, {
        method: "POST",
        headers: {
          cookie: "vt_sid=33333333-3333-4333-8333-333333333333",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          // Calidad en origen: comuna del catálogo (San Carlos) y sector.
          communeCut: "16301", sectorCode: "salud",
          title: `[${RUN}] Description null test`,
          description: null,
        }),
      });
      expect(res.status).toBe(201);
      const body = (await res.json()) as any;
      createdNeeds.push({ id: body.id, orgId: ORG_AGRICOLA_LAS_VEGAS });
      expect(body.description).toBe(""); // default vacío
    });

    it("B-SIZE-5: description vacío explícito → 201", async () => {
      const res = await fetch(`${baseUrl}/api/v1/needs`, {
        method: "POST",
        headers: {
          cookie: "vt_sid=33333333-3333-4333-8333-333333333333",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          // Calidad en origen: comuna del catálogo (San Carlos) y sector.
          communeCut: "16301", sectorCode: "salud",
          title: `[${RUN}] Empty description`,
          description: "",
        }),
      });
      expect(res.status).toBe(201);
      const body = (await res.json()) as any;
      createdNeeds.push({ id: body.id, orgId: ORG_AGRICOLA_LAS_VEGAS });
    });

    it("B-SIZE-6: description 100k chars (muy largo) → aceptado o rechazado", async () => {
      const hugeDescription = "Lorem ipsum ".repeat(8334); // ~100k chars
      const res = await fetch(`${baseUrl}/api/v1/needs`, {
        method: "POST",
        headers: {
          cookie: "vt_sid=33333333-3333-4333-8333-333333333333",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          // Calidad en origen: comuna del catálogo (San Carlos) y sector.
          communeCut: "16301", sectorCode: "salud",
          title: `[${RUN}] Huge description test`,
          description: hugeDescription,
        }),
      });
      expect([201, 400, 413]).toContain(res.status);
      if (res.status === 201) {
        const body = (await res.json()) as any;
        createdNeeds.push({ id: body.id, orgId: ORG_AGRICOLA_LAS_VEGAS });
      }
    });
  });

  // ────────────────────────────────────────────────────────── Territory
  describe("Territory — campo flexible", () => {
    it("B-TERR-1: territory null (válido) → acepta", async () => {
      const res = await fetch(`${baseUrl}/api/v1/needs`, {
        method: "POST",
        headers: {
          cookie: "vt_sid=33333333-3333-4333-8333-333333333333",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          // Calidad en origen: comuna del catálogo (San Carlos) y sector.
          communeCut: "16301", sectorCode: "salud",
          title: `[${RUN}] Territory null`,
          description: "Sin territorio",
          territory: null,
        }),
      });
      expect(res.status).toBe(201);
      const body = (await res.json()) as any;
      createdNeeds.push({ id: body.id, orgId: ORG_AGRICOLA_LAS_VEGAS });
      expect(body.territory).toBeNull();
    });

    it("B-TERR-2: territory vacío → acepta", async () => {
      const res = await fetch(`${baseUrl}/api/v1/needs`, {
        method: "POST",
        headers: {
          cookie: "vt_sid=33333333-3333-4333-8333-333333333333",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          // Calidad en origen: comuna del catálogo (San Carlos) y sector.
          communeCut: "16301", sectorCode: "salud",
          title: `[${RUN}] Territory empty`,
          territory: "",
        }),
      });
      expect(res.status).toBe(201);
      const body = (await res.json()) as any;
      createdNeeds.push({ id: body.id, orgId: ORG_AGRICOLA_LAS_VEGAS });
    });

    it("B-TERR-3: territory valor fuera del catálogo → sigue siendo text, aceptado (B-02)", async () => {
      const res = await fetch(`${baseUrl}/api/v1/needs`, {
        method: "POST",
        headers: {
          cookie: "vt_sid=33333333-3333-4333-8333-333333333333",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          // Calidad en origen: comuna del catálogo (San Carlos) y sector.
          communeCut: "16301", sectorCode: "salud",
          title: `[${RUN}] Territory unknown`,
          description: "Territorio no definido en catálogo",
          territory: "Planeta Marte",
        }),
      });
      expect(res.status).toBe(201);
      const body = (await res.json()) as any;
      createdNeeds.push({ id: body.id, orgId: ORG_AGRICOLA_LAS_VEGAS });
      expect(body.territory).toBe("Planeta Marte");
    });
  });

  // ────────────────────────────────────────────────────────── Organización
  describe("Organization — ADR-026, RLS", () => {
    it("B-ORG-1: POST /needs con organizationId ajena en body → se ignora, need en org del contexto", async () => {
      const res = await fetch(`${baseUrl}/api/v1/needs`, {
        method: "POST",
        headers: {
          cookie: "vt_sid=33333333-3333-4333-8333-333333333333",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          // Calidad en origen: comuna del catálogo (San Carlos) y sector.
          communeCut: "16301", sectorCode: "salud",
          title: `[${RUN}] Organization override attempt`,
          description: "Intento de crear en otra org",
          organizationId: ORG_UBB, // se ignora
        }),
      });
      expect(res.status).toBe(201);
      const body = (await res.json()) as any;
      createdNeeds.push({ id: body.id, orgId: ORG_AGRICOLA_LAS_VEGAS });

      // Verificar física en PG: la need está en Agrícola, no en UBB
      const enAgricola = (await pgTenant(ORG_AGRICOLA_LAS_VEGAS, async (t) =>
        t.query("SELECT organization_id FROM need WHERE id = $1", [body.id]),
      )) as Row[];
      expect(enAgricola.length).toBe(1);

      const enUbb = (await pgTenant(ORG_UBB, async (t) =>
        t.query("SELECT id FROM need WHERE id = $1", [body.id]),
      )) as Row[];
      expect(enUbb.length).toBe(0); // RLS: no la ve
    });
  });

  // ────────────────────────────────────────────────────────── Memberships
  describe("Memberships — aislamiento", () => {
    it("B-MEM-1: GET /admin/memberships con sesión sin contexto → 403", async () => {
      const sidNoContext = "99999999-9999-4999-8999-999999999999";
      await sessionService.registerFixture(sidNoContext, {
        identityId: RODRIGO_VT_IDENTITY,
        displayName: "Rodrigo",
        // sin organizationId ni membershipId
      });

      const res = await fetch(`${baseUrl}/api/v1/admin/memberships`, {
        headers: { cookie: `vt_sid=${sidNoContext}` },
      });
      expect(res.status).toBe(403);
    });

    it("B-MEM-2: GET /admin/memberships con rol representante_empresarial → 403", async () => {
      const res = await fetch(`${baseUrl}/api/v1/admin/memberships`, {
        headers: { cookie: "vt_sid=33333333-3333-4333-8333-333333333333" },
      });
      expect(res.status).toBe(403);
      const body = (await res.json()) as any;
      expect(body.error.code).toBe("VT_AUTH_FORBIDDEN");
    });
  });

  // ────────────────────────────────────────────────────────── Convert
  describe("Convert — race conditions y validación", () => {
    it("B-CONV-1: convert de need ya convertida → 409 VT_NEED_ALREADY_CONVERTED", async () => {
      // 1. Crear una need
      const createRes = await fetch(`${baseUrl}/api/v1/needs`, {
        method: "POST",
        headers: {
          cookie: "vt_sid=33333333-3333-4333-8333-333333333333",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          // Calidad en origen: comuna del catálogo (San Carlos) y sector.
          communeCut: "16301", sectorCode: "salud",
          title: `[${RUN}] Need para doble convert`,
          description: "Se convertirá y luego intentará reconvertirse",
        }),
      });
      const need = (await createRes.json()) as any;
      const needId = need.id;
      createdNeeds.push({ id: needId, orgId: ORG_AGRICOLA_LAS_VEGAS });

      // 2. Convertir una vez (debe funcionar)
      const conv1 = await fetch(`${baseUrl}/api/v1/needs/${needId}/actions/convert`, {
        method: "POST",
        headers: {
          cookie: "vt_sid=33333333-3333-4333-8333-333333333333",
          "content-type": "application/json",
        },
        body: JSON.stringify({}),
      });
      expect(conv1.status).toBe(201);

      // 3. Intentar convertir nuevamente (debe fallar)
      const conv2 = await fetch(`${baseUrl}/api/v1/needs/${needId}/actions/convert`, {
        method: "POST",
        headers: {
          cookie: "vt_sid=33333333-3333-4333-8333-333333333333",
          "content-type": "application/json",
        },
        body: JSON.stringify({}),
      });
      expect(conv2.status).toBe(409);
      const body = (await conv2.json()) as any;
      expect(body.error.code).toBe("VT_NEED_ALREADY_CONVERTED");
    });
  });

  // ────────────────────────────────────────────────────────── HTTP Methods
  describe("HTTP Methods — no permitidos", () => {
    it("B-HTTP-1: DELETE /needs/{id} → 404 (endpoint no existe)", async () => {
      // Crear una need
      const createRes = await fetch(`${baseUrl}/api/v1/needs`, {
        method: "POST",
        headers: {
          cookie: "vt_sid=33333333-3333-4333-8333-333333333333",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          // Calidad en origen: comuna del catálogo (San Carlos) y sector.
          communeCut: "16301", sectorCode: "salud",
          title: `[${RUN}] Need para DELETE attempt`,
        }),
      });
      const need = (await createRes.json()) as any;
      const needId = need.id;
      createdNeeds.push({ id: needId, orgId: ORG_AGRICOLA_LAS_VEGAS });

      const res = await fetch(`${baseUrl}/api/v1/needs/${needId}`, {
        method: "DELETE",
        headers: { cookie: "vt_sid=33333333-3333-4333-8333-333333333333" },
      });
      // Endpoint no existe para DELETE
      expect([404, 405]).toContain(res.status);
    });

    it("B-HTTP-2: PUT /needs/{id} → 404 (PATCH es el método, no PUT)", async () => {
      // Usar una need existente del seed o crear una
      const createRes = await fetch(`${baseUrl}/api/v1/needs`, {
        method: "POST",
        headers: {
          cookie: "vt_sid=33333333-3333-4333-8333-333333333333",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          // Calidad en origen: comuna del catálogo (San Carlos) y sector.
          communeCut: "16301", sectorCode: "salud",
          title: `[${RUN}] Need para PUT attempt`,
        }),
      });
      const need = (await createRes.json()) as any;
      const needId = need.id;
      createdNeeds.push({ id: needId, orgId: ORG_AGRICOLA_LAS_VEGAS });

      const res = await fetch(`${baseUrl}/api/v1/needs/${needId}`, {
        method: "PUT",
        headers: {
          cookie: "vt_sid=33333333-3333-4333-8333-333333333333",
          "content-type": "application/json",
        },
        body: JSON.stringify({ title: "Intento PUT" }),
      });
      // Endpoint no existe para PUT
      expect([404, 405]).toContain(res.status);
    });
  });

  // ────────────────────────────────────────────────────────── Enums
  describe("Enums y validación de valores", () => {
    it("B-ENUM-1: status inválido en GET /needs?status=unknown → 400 VT_VALIDATION_FAILED", async () => {
      const res = await fetch(`${baseUrl}/api/v1/needs?status=colombiana`, {
        headers: { cookie: "vt_sid=33333333-3333-4333-8333-333333333333" },
      });
      expect(res.status).toBe(400);
      const body = (await res.json()) as any;
      expect(body.error.code).toBe("VT_VALIDATION_FAILED");
    });

    it("B-ENUM-2: status válido en GET /needs?status=draft → 200 (solo drafts)", async () => {
      const res = await fetch(`${baseUrl}/api/v1/needs?status=draft`, {
        headers: { cookie: "vt_sid=33333333-3333-4333-8333-333333333333" },
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(Array.isArray(body)).toBe(true);
      body.forEach((need: any) => {
        expect(need.status).toBe("draft");
      });
    });
  });

  // ────────────────────────────────────────────────────────── RLS Edge Cases
  describe("RLS — casos de borde", () => {
    it("B-RLS-1: Carla (UBB) no puede ver need de Rodrigo (Agrícola) por ID → 404 indistinguible", async () => {
      // Crear una need en Agrícola
      const createRes = await fetch(`${baseUrl}/api/v1/needs`, {
        method: "POST",
        headers: {
          cookie: "vt_sid=33333333-3333-4333-8333-333333333333",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          // Calidad en origen: comuna del catálogo (San Carlos) y sector.
          communeCut: "16301", sectorCode: "salud",
          title: `[${RUN}] RLS test need`,
          description: "Agrícola only",
        }),
      });
      const need = (await createRes.json()) as any;
      const needId = need.id;
      createdNeeds.push({ id: needId, orgId: ORG_AGRICOLA_LAS_VEGAS });

      // Carla intenta acceder
      const res = await fetch(`${baseUrl}/api/v1/needs/${needId}`, {
        headers: { cookie: "vt_sid=44444444-4444-4444-8444-444444444444" },
      });
      expect(res.status).toBe(404);
      const body = (await res.json()) as any;
      expect(body.error.code).toBe("VT_NOT_FOUND"); // indistinguible
    });

    it("B-RLS-2: GET /audit/need/{id} de otra org → 404 indistinguible, igual que el objeto", async () => {
      // Pedía 200 con [] mientras B-RLS-1, justo encima, exige 404 indistinguible
      // para LA MISMA need y el MISMO par de actores. Dos tests adyacentes con
      // políticas opuestas. Manda el contrato: openapi.yaml:227-246 declara 404
      // para /audit/{subjectType}/{subjectId} desde el 27-08-2026, cinco días
      // antes de que existiera este test, y describe ese 404 como «no existe o no
      // autorizado (indistinguibles por política — B3 §33)».
      //
      // La baseline congelada no fija códigos HTTP: un barrido de ANX-01 y ANX-02
      // (368 filas cada uno) no devuelve ni una mención a 404 ni a lista vacía.
      // Por eso esto no exige CR-VT: no cambia alcance, autorización ni regla de
      // negocio —el ajeno no ve nada en ninguna de las dos formas—, solo alinea
      // el envoltorio HTTP con el resto de la API.
      // Crear una need en Agrícola
      const createRes = await fetch(`${baseUrl}/api/v1/needs`, {
        method: "POST",
        headers: {
          cookie: "vt_sid=33333333-3333-4333-8333-333333333333",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          // Calidad en origen: comuna del catálogo (San Carlos) y sector.
          communeCut: "16301", sectorCode: "salud",
          title: `[${RUN}] Audit RLS test`,
        }),
      });
      const need = (await createRes.json()) as any;
      const needId = need.id;
      createdNeeds.push({ id: needId, orgId: ORG_AGRICOLA_LAS_VEGAS });

      // Carla pide el historial de la need de Rodrigo
      const res = await fetch(`${baseUrl}/api/v1/audit/need/${needId}`, {
        headers: { cookie: "vt_sid=44444444-4444-4444-8444-444444444444" },
      });
      expect(res.status).toBe(404);
      const body = (await res.json()) as any;
      expect(body.error.code).toBe("VT_NOT_FOUND"); // indistinguible, igual que B-RLS-1
    });
  });
});
