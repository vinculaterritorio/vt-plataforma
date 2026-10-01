/**
 * #284 — lo que el contrato de #71 midió como 500 (y lo que la QA de #223 y de
 * #229 añadió), por HTTP y contra PostgreSQL real.
 *
 * Cada `it` es un hallazgo del contrato (H-71-05, -06, -09) o de una QA, y cada
 * uno falla con el código anterior: se comprobó revirtiendo el arreglo. Lo que
 * se prueba es la RESPUESTA —estado, código del envelope y que el mensaje diga
 * qué hacer—, no la implementación: da igual que el 404 lo ponga un pipe o el
 * servicio. La conformidad de #285 (fechas, códigos, cabeceras) vive en
 * `conformidad-contrato-http.test.ts`.
 *
 * Datos: todo lo que se crea aquí se borra en `afterAll`, por id. La auditoría
 * se queda —es append-only por diseño— y no la cuenta ninguna otra suite.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { aislarPlatformAdmin } from "./pruebas/platform-admin-aislado";
import {
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  ORG_UNACH,
  ORG_AGRICOLA_LAS_VEGAS,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID_MARIA = "28400000-0000-4000-8000-000000000001"; // UnACh, gestora, y admin de plataforma
const SID_RODRIGO = "28400000-0000-4000-8000-000000000002"; // Agrícola, representante
const NO_UUID = "no-es-un-uuid";
const CODIGO_INDICADOR = "ZQ-284-CONTEO";

/**
 * Las 70 operaciones que el contrato de #71 declaraba con 500 por un id de ruta
 * malformado (hallazgo H-71-09), copiadas del contrato de ese commit, más la de
 * taxonomía (H-71-06), que tenía el mismo defecto sin anotarlo.
 */
const CON_ID_DE_RUTA = [
  "GET /projects/{id}",
  "PATCH /projects/{id}/status",
  "POST /projects/{id}/actions/close",
  "POST /projects/{id}/members",
  "GET /projects/{id}/members",
  "GET /projects/{id}/candidate-members",
  "POST /projects/{id}/organizations",
  "GET /projects/{id}/organizations",
  "POST /projects/{id}/milestones",
  "GET /projects/{id}/milestones",
  "POST /projects/{id}/deliverables",
  "GET /projects/{id}/deliverables",
  "POST /projects/{id}/risks",
  "GET /projects/{id}/risks",
  "POST /milestones/{id}/actions/meet",
  "POST /deliverables/{id}/actions/deliver",
  "PATCH /risks/{id}/status",
  "POST /agreements/{id}/projects",
  "PATCH /funding/sources/{id}",
  "POST /funding/sources/{id}/instruments",
  "PATCH /funding/instruments/{id}",
  "POST /funding/instruments/{id}/calls",
  "PATCH /funding/calls/{id}",
  "POST /funding/calls/{id}/prescreens",
  "GET /funding/prescreens/{id}/criteria",
  "POST /funding/calls/{id}/applications",
  "POST /funding/applications/{id}/actions/submit",
  "POST /funding/applications/{id}/actions/record-result",
  "POST /funding/applications/{id}/items",
  "GET /funding/applications/{id}/items",
  "PATCH /funding/applications/{id}/items/{itemId}",
  "POST /funding/applications/{id}/parties",
  "GET /funding/applications/{id}/parties",
  "DELETE /funding/applications/{id}/parties/{organizationId}/{role}",
  "POST /internships/opportunities/{id}/actions/publish",
  "POST /internships/opportunities/{id}/applications",
  "GET /internships/opportunities/{id}/applications",
  "POST /internships/applications/{id}/actions/select",
  "POST /internships/applications/{id}/actions/discard",
  "POST /internships/applications/{id}/assignment",
  "POST /internships/assignments/{id}/checkpoints",
  "GET /internships/assignments/{id}/checkpoints",
  "POST /internships/assignments/{id}/actions/close",
  "POST /training/gaps/{id}/actions/share",
  "POST /training/gaps/{id}/actions/withdraw",
  "POST /training/clusters/{id}/members",
  "GET /training/clusters/{id}/members",
  "DELETE /training/clusters/{id}/members/{gapId}",
  "POST /training/offers/{id}/actions/publish",
  "POST /training/offers/{id}/gaps",
  "POST /training/offers/{id}/enrollments",
  "GET /training/offers/{id}/enrollments",
  "POST /training/enrollments/{id}/actions/complete",
  "GET /knowledge/assets/{id}",
  "PATCH /knowledge/assets/{id}",
  "POST /knowledge/assets/{id}/actions/publish",
  "POST /knowledge/assets/{id}/actions/retire",
  "POST /knowledge/assets/{id}/lessons",
  "GET /knowledge/assets/{id}/lessons",
  "GET /challenges/{id}/compatible-capabilities",
  "POST /challenges/{id}/candidates",
  "GET /challenges/{id}/candidates",
  "POST /match-candidates/{id}/actions/shortlist",
  "POST /match-candidates/{id}/actions/discard",
  "POST /match-candidates/{id}/actions/invite",
  "POST /collaboration-invitations/{id}/actions/respond",
  "POST /units/{id}/actions/deactivate",
  "POST /admin/memberships/{id}/actions/replace",
  "POST /admin/incidents/{id}/actions/decide-notification",
  "POST /admin/incidents/{id}/actions/set-status",
  "PATCH /capability-taxonomy/{id}/parent",
  // 01-10-2026: la lectura de sugerencias vigentes, que nació con el guardián.
  // Ojo con lo que mide esta lista: una ruta que NO existe también responde 404
  // VT_NOT_FOUND, así que aquí sólo se caza el 500. Que la ruta exista y haga lo
  // suyo lo mide `modules/ai/sugerencias-lectura-http.test.ts`.
  "GET /needs/{id}/suggestions",
] as const;

interface Envelope {
  error: { code: string; message: string };
}

describe("#284: entradas inválidas responden 4xx que dicen qué hacer, no 500", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  let crudo: Pool;
  let restaurarAdmins: (() => Promise<void>) | undefined;

  // Lo creado, para borrarlo por id.
  const creados = {
    proyecto: "",
    convenio: "",
    oportunidad: "",
    necesidad: "",
    desafio: "",
    capacidad: "",
    nodo: "",
  };

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: {
        cookie: `vt_sid=${sid}`,
        "content-type": "application/json",
        ...(init.headers ?? {}),
      },
    });
  const post = (ruta: string, sid: string, cuerpo: unknown = {}) =>
    pedir(ruta, sid, { method: "POST", body: JSON.stringify(cuerpo) });
  const envelope = async (res: Response) => (await res.json()) as Envelope;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    baseUrl = await escucharEnLoopback(app);

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_MARIA, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
      role: "gestor_institucional",
    });
    await svc.registerFixture(SID_RODRIGO, {
      identityId: RODRIGO_VT_IDENTITY,
      displayName: "Rodrigo Pérez",
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });

    migrador = migradorConTenant(ORG_UNACH, URL_MIGRADOR);
    crudo = new Pool({ connectionString: URL_MIGRADOR, max: 1 });
    // María administra la plataforma mientras corre el archivo (taxonomía,
    // catálogo de financiamiento, incidentes). Se repone en afterAll (#149).
    restaurarAdmins = await aislarPlatformAdmin(crudo, [MARIA_VT_IDENTITY]);

    // Un desafío de UnACh que NO se envió a matching (borrador) y una capacidad
    // de la misma casa: el caso de H-71-05 de matching.
    const need = (
      await migrador.query(
        `INSERT INTO need (organization_id, created_by, title, original_text)
         VALUES ($1, $2, 'ZQ-284 necesidad', 'texto') RETURNING id`,
        [ORG_UNACH, MARIA_VT_IDENTITY],
      )
    ).rows[0] as { id: string };
    creados.necesidad = need.id;
    const ch = (
      await migrador.query(
        `INSERT INTO challenge (organization_id, created_by, need_id, title)
         VALUES ($1, $2, $3, 'ZQ-284 desafío en borrador') RETURNING id`,
        [ORG_UNACH, MARIA_VT_IDENTITY, need.id],
      )
    ).rows[0] as { id: string };
    creados.desafio = ch.id;
    const cap = (
      await migrador.query(
        `INSERT INTO capability (organization_id, subject_type, title, visibility)
         VALUES ($1, 'organizacion', 'ZQ-284 capacidad', 'ecosistema') RETURNING id`,
        [ORG_UNACH],
      )
    ).rows[0] as { id: string };
    creados.capacidad = cap.id;

    // Una definición de indicador en propuesta, sólo de este archivo.
    await migrador.sinTenant(`DELETE FROM indicator_definition WHERE code = $1`, [CODIGO_INDICADOR]);
    await migrador.sinTenant(
      `INSERT INTO indicator_definition
         (code, name, formula_numerator, window_label, unit, scope_level, source_ref)
       VALUES ($1, 'Definición de prueba #284', 'nº de cosas', 'Mes', 'conteo', 'organizacion', 'prueba #284')`,
      [CODIGO_INDICADOR],
    );
  });

  afterAll(async () => {
    try {
      if (creados.oportunidad) {
        const agricola = (sql: string, p: unknown[]) =>
          migrador.comoOrg(ORG_AGRICOLA_LAS_VEGAS, sql, p);
        await agricola(
          `DELETE FROM internship_checkpoint WHERE assignment_id IN (
             SELECT s.id FROM internship_assignment s
               JOIN internship_application a ON a.id = s.application_id
              WHERE a.opportunity_id = $1)`,
          [creados.oportunidad],
        );
        await agricola(
          `DELETE FROM internship_assignment WHERE application_id IN (
             SELECT id FROM internship_application WHERE opportunity_id = $1)`,
          [creados.oportunidad],
        );
        await agricola(`DELETE FROM internship_opportunity WHERE id = $1`, [creados.oportunidad]);
      }
      await migrador.query(
        `DELETE FROM indicator_measurement WHERE definition_id IN (
           SELECT id FROM indicator_definition WHERE code = $1)`,
        [CODIGO_INDICADOR],
      );
      await migrador.sinTenant(`DELETE FROM indicator_definition WHERE code = $1`, [CODIGO_INDICADOR]);
      if (creados.proyecto) {
        await migrador.query(`DELETE FROM milestone WHERE project_id = $1`, [creados.proyecto]);
        await migrador.query(`DELETE FROM project WHERE id = $1`, [creados.proyecto]);
      }
      if (creados.convenio) await migrador.query(`DELETE FROM agreement WHERE id = $1`, [creados.convenio]);
      await migrador.query(`DELETE FROM match_candidate WHERE challenge_id = $1`, [creados.desafio]);
      await migrador.query(`DELETE FROM challenge WHERE id = $1`, [creados.desafio]);
      await migrador.query(`DELETE FROM need WHERE id = $1`, [creados.necesidad]);
      await migrador.query(`DELETE FROM capability WHERE id = $1`, [creados.capacidad]);
      if (creados.nodo) {
        await migrador.sinTenant(`DELETE FROM capability_taxonomy WHERE id = $1`, [creados.nodo]);
      }
    } finally {
      await restaurarAdmins?.();
      await crudo?.end();
      await migrador?.end();
      await app?.close();
      await closePool();
    }
  });

  // ==========================================================================
  // #284 · H-71-09: un id de ruta que no es uuid es el 404 de B3 §33, no un 500
  // ==========================================================================
  it("H-71-09: las 72 operaciones con id de ruta responden 404 VT_NOT_FOUND a un id malformado", async () => {
    const quinientos: string[] = [];
    const otros: string[] = [];
    for (const op of CON_ID_DE_RUTA) {
      const [verbo, plantilla] = op.split(" ") as [string, string];
      const ruta = plantilla.replace("{role}", "postulante").replace(/\{[^}]+\}/g, NO_UUID);
      const res = await pedir(ruta, SID_MARIA, {
        method: verbo,
        ...(verbo === "GET" || verbo === "DELETE" ? {} : { body: "{}" }),
      });
      if (res.status >= 500) quinientos.push(`${op} → ${res.status}`);
      else if (res.status !== 404) otros.push(`${op} → ${res.status}`);
      else {
        const { error } = await envelope(res);
        if (error.code !== "VT_NOT_FOUND") otros.push(`${op} → 404 con ${error.code}`);
      }
    }
    expect(quinientos, "un id malformado no es un error del servidor").toEqual([]);
    expect(otros, "y es el 404 indistinguible de B3 §33").toEqual([]);
    // 72 peticiones en serie: con la base compartida por otra corrida pasaron de
    // los 20 s por defecto (medido el 29-09). El tope es holgura, no la medida.
  }, 90_000);

  it("H-71-09: el mensaje del 404 dice qué hacer y no filtra nada del esquema", async () => {
    const res = await pedir(`/projects/${NO_UUID}`, SID_MARIA);
    expect(res.status).toBe(404);
    const { error } = await envelope(res);
    expect(error.message).toMatch(/Revisa el enlace|vuelve al listado/);
    expect(error.message).not.toMatch(/uuid|22P02|syntax/i);
  });

  it("H-71-09: el guard corre antes que el pipe; sin sesión sigue siendo 401", async () => {
    const res = await fetch(`${baseUrl}/api/v1/projects/${NO_UUID}`);
    expect(res.status).toBe(401);
  });

  it("H-71-09: un sucesor que no es uuid en la sustitución es 404, y no se toca la membresía", async () => {
    const res = await post(`/admin/memberships/${MEMBERSHIP_MARIA_UNACH}/actions/replace`, SID_MARIA, {
      reason: "Prueba de #284: el sucesor no es un id válido.",
      successorIdentityId: NO_UUID,
    });
    expect(res.status).toBe(404);
    expect((await envelope(res)).error.code).toBe("VT_NOT_FOUND");
    // comoOrg y no sinTenant: desde 0073 (#254) membership está bajo FORCE RLS
    // también para vt_migrator, y sin inquilino la lectura devuelve cero filas.
    const m = (
      await migrador.comoOrg(ORG_UNACH, `SELECT status FROM membership WHERE id = $1`, [
        MEMBERSHIP_MARIA_UNACH,
      ])
    ).rows[0] as { status: string };
    expect(m.status).toBe("active");
  });

  // ==========================================================================
  // #284 · H-71-05 y QA de #223: cuerpos inválidos con 400/409 que dicen qué hacer
  // ==========================================================================
  describe("proyectos", () => {
    it("crear el proyecto de la prueba", async () => {
      const res = await post("/projects", SID_MARIA, { title: "ZQ-284 proyecto" });
      expect(res.status, await res.clone().text()).toBe(201);
      creados.proyecto = ((await res.json()) as { id: string }).id;
    });

    it("H-71-05: un hito con plannedOn que no es fecha es 400, no 500", async () => {
      const res = await post(`/projects/${creados.proyecto}/milestones`, SID_MARIA, {
        title: "Hito",
        plannedOn: "mañana",
      });
      expect(res.status).toBe(400);
      const { error } = await envelope(res);
      expect(error.code).toBe("VT_VALIDATION_FAILED");
      expect(error.message).toMatch(/aaaa-mm-dd/);
    });

    it("H-71-05: cumplir un hito con metOn que no es fecha es 400, y vacío es hoy", async () => {
      const hito = await post(`/projects/${creados.proyecto}/milestones`, SID_MARIA, {
        title: "Hito válido",
        plannedOn: "2026-12-01",
      });
      expect(hito.status).toBe(201);
      const { id } = (await hito.json()) as { id: string };

      const malo = await post(`/milestones/${id}/actions/meet`, SID_MARIA, { metOn: "ayer" });
      expect(malo.status).toBe(400);
      expect((await envelope(malo)).error.code).toBe("VT_VALIDATION_FAILED");

      const vacio = await post(`/milestones/${id}/actions/meet`, SID_MARIA, { metOn: "" });
      expect(vacio.status, await vacio.clone().text()).toBe(200);
    });

    it("QA #223: organizationId vacío al sumar una organización es 400 que nombra el campo", async () => {
      const res = await post(`/projects/${creados.proyecto}/organizations`, SID_MARIA, {
        organizationId: "",
        role: "coejecutora",
      });
      expect(res.status).toBe(400);
      const { error } = await envelope(res);
      expect(error.code).toBe("VT_VALIDATION_FAILED");
      expect(error.message).toContain("organizationId");
    });

    it("QA #223: membershipId vacío al sumar una persona es 400 que nombra el campo", async () => {
      const res = await post(`/projects/${creados.proyecto}/members`, SID_MARIA, {
        membershipId: "",
        role: "participante",
      });
      expect(res.status).toBe(400);
      const { error } = await envelope(res);
      expect(error.code).toBe("VT_VALIDATION_FAILED");
      expect(error.message).toContain("membershipId");
    });

    /*
     * QA de #229: el doble clic en «Cerrar proyecto». Para que la carrera no
     * dependa de la suerte del planificador, se SOSTIENE la fila con un
     * `FOR UPDATE` desde otra conexión: las dos peticiones leen «abierto», las
     * dos llegan al UPDATE y se quedan esperando el candado. Al soltarlo, gana
     * una. Sin `AND closed_at IS NULL` ganaban las dos (medido: dos 200 y dos
     * ProjectClosed).
     */
    it("QA #229: dos cierres simultáneos dan un 200 y un 409, y un solo ProjectClosed", async () => {
      const candado = await crudo.connect();
      let liberado = false;
      try {
        await candado.query("BEGIN");
        await candado.query("SELECT set_config('vt.organization_id', $1, true)", [ORG_UNACH]);
        const sostenida = await candado.query(`SELECT id FROM project WHERE id = $1 FOR UPDATE`, [
          creados.proyecto,
        ]);
        expect(sostenida.rowCount, "la fila del proyecto no se pudo sostener").toBe(1);

        const cerrar = () =>
          post(`/projects/${creados.proyecto}/actions/close`, SID_MARIA, {
            closureNote: "Cierre de la prueba #284: se cumplió lo comprometido.",
          });
        const enVuelo = Promise.all([cerrar(), cerrar()]);

        // Esperar a que las DOS estén bloqueadas en el candado, no un tiempo fijo.
        let esperando = 0;
        for (let intento = 0; intento < 100 && esperando < 2; intento++) {
          await new Promise((r) => setTimeout(r, 50));
          esperando = Number(
            (await migrador.sinTenant(`SELECT count(*)::int AS n FROM pg_locks WHERE NOT granted`))
              .rows[0]!.n,
          );
        }
        expect(esperando, "las dos peticiones no llegaron a esperar el candado").toBeGreaterThanOrEqual(2);

        await candado.query("COMMIT");
        liberado = true;
        const estados = (await enVuelo).map((r) => r.status).sort();
        expect(estados).toEqual([200, 409]);
      } finally {
        if (!liberado) await candado.query("ROLLBACK").catch(() => undefined);
        candado.release();
      }

      const eventos = (
        await migrador.query(
          `SELECT count(*)::int AS n FROM audit_event
            WHERE event_type = 'ProjectClosed' AND subject_id = $1`,
          [creados.proyecto],
        )
      ).rows[0] as { n: number };
      expect(eventos.n, "un solo cierre en la bitácora").toBe(1);
    });
  });

  describe("convenios", () => {
    it("crear el convenio de la prueba", async () => {
      const res = await post("/agreements", SID_MARIA, { title: "ZQ-284 convenio" });
      expect(res.status, await res.clone().text()).toBe(201);
      creados.convenio = ((await res.json()) as { id: string }).id;
    });

    it("QA #223 / H-71-09: sin projectId, o vacío, es 400 que nombra el campo", async () => {
      for (const cuerpo of [{}, { projectId: "" }]) {
        const res = await post(`/agreements/${creados.convenio}/projects`, SID_MARIA, cuerpo);
        expect(res.status, JSON.stringify(cuerpo)).toBe(400);
        expect((await envelope(res)).error.message).toContain("projectId");
      }
      const malformado = await post(`/agreements/${creados.convenio}/projects`, SID_MARIA, {
        projectId: NO_UUID,
      });
      expect(malformado.status).toBe(404);
    });

    it("QA #223: organizationId vacío al sumar una parte es 400 que nombra el campo", async () => {
      const res = await post(`/agreements/${creados.convenio}/organizations`, SID_MARIA, {
        organizationId: "",
        role: "firmante",
      });
      expect(res.status).toBe(400);
      expect((await envelope(res)).error.message).toContain("organizationId");
    });
  });

  describe("formación", () => {
    it("H-71-05: una prioridad fuera del catálogo es 400 y nombra las válidas", async () => {
      const res = await post("/training/gaps", SID_MARIA, {
        title: "ZQ-284 brecha",
        scopeType: "sector",
        scopeLabel: "agroindustria",
        priority: "urgentisima",
      });
      expect(res.status).toBe(400);
      const { error } = await envelope(res);
      expect(error.code).toBe("VT_VALIDATION_FAILED");
      expect(error.message).toMatch(/baja, media, alta/);
    });

    it("H-71-05: una visibilidad de oferta fuera del catálogo es 400 y nombra las válidas", async () => {
      const res = await post("/training/offers", SID_MARIA, {
        title: "ZQ-284 oferta",
        visibility: "publica",
      });
      expect(res.status).toBe(400);
      const { error } = await envelope(res);
      expect(error.code).toBe("VT_VALIDATION_FAILED");
      expect(error.message).toMatch(/institucional, ecosistema/);
    });
  });

  describe("prácticas", () => {
    let postulacion = "";

    it("crear y publicar la oportunidad de la prueba", async () => {
      const creada = await post("/internships/opportunities", SID_RODRIGO, {
        kind: "practica",
        title: "ZQ-284 práctica",
      });
      expect(creada.status, await creada.clone().text()).toBe(201);
      creados.oportunidad = ((await creada.json()) as { id: string }).id;
      const publicada = await post(
        `/internships/opportunities/${creados.oportunidad}/actions/publish`,
        SID_RODRIGO,
        { applicationsCloseOn: "2099-12-31" },
      );
      expect(publicada.status).toBe(200);
    });

    it("H-71-05: la segunda asignación de la misma postulación es 409, no 500", async () => {
      const persona = (await migrador.sinTenant(`SELECT id FROM person ORDER BY id LIMIT 1`))
        .rows[0] as { id: string };
      const p = await post(`/internships/opportunities/${creados.oportunidad}/applications`, SID_MARIA, {
        applicantPersonId: persona.id,
        motivation: "Postulación de la prueba #284.",
      });
      expect(p.status, await p.clone().text()).toBe(201);
      // Responde la LISTA de postulaciones de la oportunidad; ésta es la única.
      const lista = (await p.json()) as { id: string }[];
      expect(lista).toHaveLength(1);
      postulacion = lista[0]!.id;
      expect((await post(`/internships/applications/${postulacion}/actions/select`, SID_RODRIGO)).status).toBe(
        200,
      );

      const primera = await post(`/internships/applications/${postulacion}/assignment`, SID_RODRIGO, {
        startsOn: "2026-12-01",
      });
      expect(primera.status, await primera.clone().text()).toBe(201);

      const segunda = await post(`/internships/applications/${postulacion}/assignment`, SID_RODRIGO, {
        startsOn: "2026-12-02",
      });
      expect(segunda.status).toBe(409);
      const { error } = await envelope(segunda);
      expect(error.code).toBe("VT_CONFLICT");
      expect(error.message).toMatch(/ya tiene una asignación/);
      expect(error.message).not.toMatch(/internship_assignment/);
    });
  });

  describe("matching y taxonomía", () => {
    it("H-71-05: proponer sobre un desafío que no se envió a matching es 409 con qué hacer", async () => {
      const res = await post(`/challenges/${creados.desafio}/candidates`, SID_MARIA, {
        capabilityId: creados.capacidad,
        origin: "manual",
        rationale: "Tiene planta de frío cerca y experiencia documentada en berries.",
      });
      expect(res.status).toBe(409);
      const { error } = await envelope(res);
      expect(error.code).toBe("VT_CONFLICT");
      expect(error.message).toMatch(/no se envió a matching/);
    });

    it("sin capabilityId es 400, no el 500 de `WHERE id = ''`", async () => {
      const res = await post(`/challenges/${creados.desafio}/candidates`, SID_MARIA, {
        origin: "manual",
        rationale: "Tiene planta de frío cerca y experiencia documentada en berries.",
      });
      expect(res.status).toBe(400);
      expect((await envelope(res)).error.code).toBe("VT_VALIDATION_FAILED");
    });

    it("H-71-06: mover una categoría bajo un padre inexistente es 404, no 500", async () => {
      const nodo = await post("/capability-taxonomy", SID_MARIA, {
        code: `zq-284-${Date.now()}`,
        label: "Categoría de la prueba #284",
      });
      expect(nodo.status, await nodo.clone().text()).toBe(201);
      creados.nodo = ((await nodo.json()) as { id: string }).id;

      for (const parentId of [randomUUID(), NO_UUID]) {
        const res = await pedir(`/capability-taxonomy/${creados.nodo}/parent`, SID_MARIA, {
          method: "PATCH",
          body: JSON.stringify({ parentId }),
        });
        expect(res.status, parentId).toBe(404);
        expect((await envelope(res)).error.message).toMatch(/categoría padre no existe/);
      }
    });
  });

  describe("indicadores", () => {
    const medicion = {
      code: CODIGO_INDICADOR,
      periodStart: "2026-03-01",
      periodEnd: "2026-03-31",
      value: 3,
      sampleSize: 3,
      source: "prueba #284",
    };

    it("la primera medición de la ventana entra", async () => {
      const res = await post("/indicators/measurements", SID_MARIA, medicion);
      expect(res.status, await res.clone().text()).toBe(201);
    });

    it("QA #223: registrar dos veces la misma ventana es 409 con qué hacer, no 500", async () => {
      const res = await post("/indicators/measurements", SID_MARIA, medicion);
      expect(res.status).toBe(409);
      const { error } = await envelope(res);
      expect(error.code).toBe("VT_CONFLICT");
      expect(error.message).toMatch(/ya tiene una medición registrada/);
      expect(error.message).not.toMatch(/indicator_measurement/);
    });

    it("una ventana que no es fecha es 400", async () => {
      const res = await post("/indicators/measurements", SID_MARIA, {
        ...medicion,
        periodStart: "marzo",
      });
      expect(res.status).toBe(400);
    });
  });
});
