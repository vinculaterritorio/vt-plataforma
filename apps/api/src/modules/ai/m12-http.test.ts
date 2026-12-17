/**
 * M12 por HTTP real y PostgreSQL real — los defectos que sólo se ven ejecutando.
 *
 * Patrón de `spec-acceptance.test.ts`: app Nest efímera, `fetch` de verdad,
 * evidencia leída de la base con una conexión que NO es la de la aplicación.
 *
 * Qué fija, y por los dos lados cada cosa:
 *
 *  1. VT-M12-RF-002 — el permiso de rol llega a la herramienta. Un gestor
 *     regional, que en la pantalla no ve el botón, recibe 403 y NO deja fila de
 *     consumo. Los dos roles que sí estructuran reciben 200.
 *  2. La cabecera `x-demo-ia-caida` sólo existe dentro de las suites (#297):
 *     vitest o el arnés de Playwright. En desarrollo, en ensayo y en
 *     producción se ignora; con NODE_ENV=production la petición responde 200.
 *  3. VT-M12-RF-003 — el kill switch por agente. Con `ai_agent.enabled=false`
 *     la llamada responde 503, deja fila `outcome='no_disponible'` y GUARDAR
 *     SIGUE FUNCIONANDO. Con el agente borrado del catálogo hay error de
 *     configuración explícito y jamás una respuesta del mock.
 *  4. VT-M12-RF-005 — el consumo se puede LEER. Era escritura sin lectura:
 *     `listarInteracciones` llevaba desde el principio exportado y sin llamador.
 *
 * Base: la del módulo (127.0.0.1:55433). Las filas propias llevan la marca de la
 * corrida y se borran al final; `audit_event` no se toca (append-only).
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "../../app.module";
import { migradorConTenant, type MigradorConTenant } from "../../pruebas/migrador-con-tenant";
import {
  ORG_UNACH,
  ORG_ST_NUBLE,
  ORG_AGRICOLA_LAS_VEGAS,
  ORG_UBB,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_MARIA_ST_NUBLE,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  MEMBERSHIP_CARLA_UBB,
  NEED_FRAMBUESA_UNACH,
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
  CARLA_VT_IDENTITY,
} from "../../mocks/mock-corpus";
import { caidaSimuladaPedida } from "../../controllers/needs.controller";
import type { Request } from "express";
import { escucharEnLoopback } from "../../pruebas/escuchar";

const RUN = `m12-http-${Date.now().toString(36)}`;

/** Sesiones fixture. Mismo mecanismo que spec-acceptance.test.ts. */
const SID_RODRIGO = "beef1200-0001-4000-8000-000000000001"; // representante_empresarial
const SID_MARIA_ST = "beef1200-0002-4000-8000-000000000002"; // gestor_regional (ST Ñuble)
const SID_MARIA_UNACH = "beef1200-0003-4000-8000-000000000003"; // gestor_institucional
const SID_CARLA = "beef1200-0004-4000-8000-000000000004"; // gestor_institucional (UBB)
const SID_SIN_CONTEXTO = "beef1200-0005-4000-8000-000000000005"; // sesión sin contexto elegido

/** El consumo que la UBB ya tenía antes de que este archivo llamara a nada. */
let usoDeLaUbbAlEmpezar: unknown[] = [];

describe("M12 — IA por HTTP real (RF-002, RF-003, RF-005)", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;

  /** Necesidad de Agrícola (la crea su representante, como en la vida real). */
  let needAgricola: string;
  /** Necesidad puesta a mano en la Secretaría Técnica: allí sólo hay gestor regional. */
  let needSt: string;

  const post = (path: string, sid: string, headers: Record<string, string> = {}) =>
    fetch(`${baseUrl}/api/v1${path}`, {
      method: "POST",
      headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json", ...headers },
      body: null,
    });
  const get = (path: string, sid: string) =>
    fetch(`${baseUrl}/api/v1${path}`, { headers: { cookie: `vt_sid=${sid}` } });
  const patch = (path: string, sid: string, body: unknown) =>
    fetch(`${baseUrl}/api/v1${path}`, {
      method: "PATCH",
      headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    });

  /** Filas de consumo de UNA necesidad, leídas fuera de la aplicación. */
  const consumoDe = async (needId: string, org: string) => {
    const { rows } = await migrador.comoOrg<Record<string, unknown>>(
      org,
      `SELECT purpose, agent_code, prompt_version, provider, model, outcome, total_tokens
         FROM ai_interaction WHERE subject_id = $1 ORDER BY created_at ASC`,
      [needId],
    );
    return rows;
  };

  const habilitarAgente = (enabled: boolean) =>
    migrador.sinTenant("UPDATE ai_agent SET enabled = $1 WHERE code = 'AI-01'", [enabled]);

  beforeAll(async () => {
    migrador = migradorConTenant(ORG_AGRICOLA_LAS_VEGAS, process.env.DATABASE_MIGRATION_URL!);

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    const sessions = app.get(SessionService);
    await sessions.registerFixture(SID_RODRIGO, {
      identityId: RODRIGO_VT_IDENTITY,
      displayName: "Rodrigo Pérez",
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });
    await sessions.registerFixture(SID_SIN_CONTEXTO, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
    });
    await sessions.registerFixture(SID_MARIA_ST, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
      organizationId: ORG_ST_NUBLE,
      membershipId: MEMBERSHIP_MARIA_ST_NUBLE,
      role: "gestor_regional",
    });
    await sessions.registerFixture(SID_MARIA_UNACH, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
      role: "gestor_institucional",
    });
    await sessions.registerFixture(SID_CARLA, {
      identityId: CARLA_VT_IDENTITY,
      displayName: "Carla Muñoz",
      organizationId: ORG_UBB,
      membershipId: MEMBERSHIP_CARLA_UBB,
      role: "gestor_institucional",
    });

    // La de Agrícola, por la puerta: la industria registra (C1 Brief L35).
    const creada = await fetch(`${baseUrl}/api/v1/needs`, {
      method: "POST",
      headers: { cookie: `vt_sid=${SID_RODRIGO}`, "content-type": "application/json" },
      body: JSON.stringify({
        title: `[${RUN}] Trazabilidad de la miel`,
        description: `Marcador ${RUN}: las colmenas pierden trazabilidad del origen floral.`,
        // Calidad en origen (17-12-2026): comuna del catálogo (Quillón) y sector.
        communeCut: "16107",
        sectorCode: "salud",
      }),
    });
    expect(creada.status).toBe(201);
    needAgricola = ((await creada.json()) as { id: string }).id;

    // La de la Secretaría Técnica va por SQL a propósito: allí no hay ningún
    // representante empresarial, así que la pantalla no ofrece crearla. Sirve
    // para aislar el ROL del tenant — el gestor regional mira SU organización y
    // aun así no debe poder disparar la IA.
    // #333 (0085): fila ANTERIOR a la regla — su organización no es una empresa. Ver pruebas/anterior-a-la-regla.ts.
    const { rows } = await migrador.anteriorALaRegla<{ id: string }>(
      ORG_ST_NUBLE,
      `INSERT INTO need (organization_id, created_by, title, description, territory)
       VALUES ($1, $2, $3, $4, 'Ñuble') RETURNING id`,
      [ORG_ST_NUBLE, MARIA_VT_IDENTITY, `[${RUN}] Cartera regional`, `Marcador ${RUN}.`],
    );
    needSt = rows[0]!.id;

    // Lo que la UBB ya tenía ANTES de que este archivo pidiera nada. La
    // comparación de más abajo es contra esta foto y no contra cero: el
    // 06-09-2026 esa lista traía una fila de 24 llamadas que dejó un script de
    // auditoría en la base compartida, y el test se puso rojo diciendo «una
    // organización vio el gasto de otra», que era mentira. Lo que hay que
    // probar es que lo de ESTE archivo no se filtra, no que la base esté
    // impoluta; medido contra cero, el test confundía basura con fuga.
    usoDeLaUbbAlEmpezar = (
      (await (await get("/needs/ai/usage", SID_CARLA)).json()) as { usage: unknown[] }
    ).usage;
  });

  afterAll(async () => {
    await habilitarAgente(true);
    // El dueño de la tabla sí puede borrar; la aplicación no (0022). Sólo lo
    // de esta corrida, y por id exacto.
    for (const [org, id] of [
      [ORG_AGRICOLA_LAS_VEGAS, needAgricola],
      [ORG_ST_NUBLE, needSt],
    ] as const) {
      if (!id) continue;
      await migrador
        .comoOrg(org, "DELETE FROM ai_interaction WHERE subject_id = $1", [id]);
      await migrador.comoOrg(org, "DELETE FROM need WHERE id = $1", [id]);
    }
    await migrador
      .comoOrg(ORG_UNACH, "DELETE FROM ai_interaction WHERE subject_id = $1", [
        NEED_FRAMBUESA_UNACH,
      ]);
    await migrador.end();
    await app.close();
    await closePool();
  });

  // ───────────────────────────────────────────────────────────────── RF-002
  describe("RF-002 · el permiso de rol llega a la herramienta", () => {
    it("gestor regional: 403 y CERO consumo, aunque la necesidad sea de su organización", async () => {
      const antes = await consumoDe(needSt, ORG_ST_NUBLE);
      expect(antes).toHaveLength(0);

      const res = await post(`/needs/${needSt}/actions/structure-with-ai`, SID_MARIA_ST);
      expect(res.status, "el gestor regional disparó la IA").toBe(403);
      expect(((await res.json()) as any).error.code).toBe("VT_AUTH_FORBIDDEN");

      // La prueba de que no llegó a la herramienta no es el código HTTP: es que
      // no hay fila. Con `need.view` la había, y con tokens del tenant.
      expect(await consumoDe(needSt, ORG_ST_NUBLE), "se gastó IA pese al 403").toHaveLength(0);
    });

    it("representante empresarial (dueño de la necesidad): 200 y una fila de consumo", async () => {
      const res = await post(`/needs/${needAgricola}/actions/structure-with-ai`, SID_RODRIGO);
      expect(res.status).toBe(200);
      const cuerpo = (await res.json()) as { suggestions: { text: string }[] };
      expect(cuerpo.suggestions.length).toBeGreaterThan(0);
      expect(cuerpo.suggestions[0]!.text, "la sugerencia no deriva de ESTA necesidad").toContain(
        RUN,
      );

      const filas = await consumoDe(needAgricola, ORG_AGRICOLA_LAS_VEGAS);
      expect(filas).toHaveLength(1);
      expect(filas[0]!.outcome).toBe("ok");

      // Persistencia en ai_suggestion (0055)
      const sugerenciasPersistidas = await migrador.comoOrg(
        ORG_AGRICOLA_LAS_VEGAS,
        `SELECT * FROM ai_suggestion WHERE need_id = $1`,
        [needAgricola],
      );
      expect(sugerenciasPersistidas.rows.length).toBeGreaterThan(0);
      expect(sugerenciasPersistidas.rows[0].agent_code).toBe("AI-01");

      // Auditoría con linaje completo (agentCode, model, provider, latencyMs)
      const eventosAudit = await migrador.comoOrg(
        ORG_AGRICOLA_LAS_VEGAS,
        `SELECT * FROM audit_event WHERE subject_id = $1 AND event_type = 'AiAssistanceRequested'`,
        [needAgricola],
      );
      expect(eventosAudit.rows.length).toBeGreaterThan(0);
      const ev = eventosAudit.rows[0];
      expect(ev.detail).toMatchObject({
        agentCode: "AI-01",
        provider: "mock",
        model: "fijo",
      });
      expect(typeof ev.detail.latencyMs).toBe("number");
    });

    it("gestor institucional: 200 — es quien estructura (C1 Brief L36)", async () => {
      const res = await post(
        `/needs/${NEED_FRAMBUESA_UNACH}/actions/structure-with-ai`,
        SID_MARIA_UNACH,
      );
      expect(res.status).toBe(200);
    });

    it("sesión sin contexto elegido: 403 VT_CONTEXT_INVALID y CERO consumo", async () => {
      // Hay identidad, pero no organización ni rol: no hay contra qué evaluar
      // `need.update`. María tiene membresías vigentes; lo que falta es elegir.
      const antes = (await consumoDe(NEED_FRAMBUESA_UNACH, ORG_UNACH)).length;
      const res = await post(
        `/needs/${NEED_FRAMBUESA_UNACH}/actions/structure-with-ai`,
        SID_SIN_CONTEXTO,
      );
      expect(res.status).toBe(403);
      expect(((await res.json()) as any).error.code).toBe("VT_CONTEXT_INVALID");
      expect(await consumoDe(NEED_FRAMBUESA_UNACH, ORG_UNACH), "se gastó IA sin contexto").toHaveLength(antes);
    });
  });

  // ───────────────────────────────────────────────────────────────── RF-003
  describe("RF-003 · el agente del catálogo decide", () => {
    it("la fila de consumo lleva el código del agente y la versión del prompt", async () => {
      const filas = await consumoDe(needAgricola, ORG_AGRICOLA_LAS_VEGAS);
      const ok = filas.find((f) => f.outcome === "ok")!;
      expect(ok, "no hay llamada correcta que mirar").toBeDefined();
      // Antes era el literal 'estructurar_necesidad', que no cruzaba con nada.
      expect(ok.purpose).toBe("AI-01");
      expect(ok.agent_code).toBe("AI-01");
      expect(ok.prompt_version).toBe("v2");
      expect(ok.provider).toBe("mock");
      // El mock no gasta y no se inventa un cero: NULL es «no lo sabemos».
      expect(ok.total_tokens).toBeNull();
    });

    it("agente deshabilitado: 503, fila 'no_disponible', y GUARDAR sigue funcionando", async () => {
      await habilitarAgente(false);
      try {
        const res = await post(`/needs/${needAgricola}/actions/structure-with-ai`, SID_RODRIGO);
        expect(res.status, "el agente deshabilitado atendió igual").toBe(503);
        expect(((await res.json()) as any).error.code).toBe("VT_AI_PROVIDER_UNAVAILABLE");

        const caida = (await consumoDe(needAgricola, ORG_AGRICOLA_LAS_VEGAS)).find(
          (f) => f.outcome === "no_disponible",
        );
        expect(caida, "apagar el agente no dejó constancia").toBeDefined();
        expect(caida!.total_tokens, "una caída no consumió: NULL, no cero").toBeNull();

        // ADR-006 / VT-AI-ARCH-003: la IA no disponible NO impide trabajar.
        const guardado = await patch(`/needs/${needAgricola}`, SID_RODRIGO, {
          title: `[${RUN}] Trazabilidad de la miel (guardada sin IA)`,
        });
        expect(guardado.status, "apagar el agente bloqueó el guardado").toBe(200);
      } finally {
        await habilitarAgente(true);
      }
    });

    it("y vuelto a habilitar responde otra vez: el interruptor va en los dos sentidos", async () => {
      const res = await post(`/needs/${needAgricola}/actions/structure-with-ai`, SID_RODRIGO);
      expect(res.status).toBe(200);
    });

    it("agente fuera del catálogo: error de configuración, jamás una respuesta del mock", async () => {
      // Se borra AI-01 del catálogo y se deshace en el `finally`. Es destructivo
      // a propósito: la alternativa —confiar en que el servicio lanzaría el
      // error— es justo lo que no prueba nada.
      //
      // Antes hay que soltar las referencias, porque `agent_code` tiene clave
      // foránea. Y hay que hacerlo organización por organización: `ai_interaction`
      // declara FORCE ROW LEVEL SECURITY, así que un UPDATE sin `vt.organization_id`
      // no da error — no toca NINGUNA fila, y el DELETE de después falla con una
      // violación de foránea que parece otra cosa. Lo aprendimos al correr este
      // archivo detrás de spec-acceptance, que deja sus propias filas.
      const ORGS = [ORG_UNACH, ORG_ST_NUBLE, ORG_AGRICOLA_LAS_VEGAS, ORG_UBB] as const;
      const soltadas: { org: string; id: string }[] = [];
      try {
        for (const org of ORGS) {
          const { rows } = await migrador.comoOrg<{ id: string }>(
            org,
            "UPDATE ai_interaction SET agent_code = NULL WHERE agent_code = 'AI-01' RETURNING id",
          );
          for (const fila of rows) soltadas.push({ org, id: fila.id });
        }
        await migrador.sinTenant("DELETE FROM ai_agent WHERE code = 'AI-01'");

        const res = await post(`/needs/${needAgricola}/actions/structure-with-ai`, SID_RODRIGO);
        // Ni 200 con sugerencias del mock, ni 500 con la traza dentro.
        expect(res.status, "cayó al mock en vez de decir que está mal montado").toBe(503);
        const cuerpo = (await res.json()) as any;
        expect(cuerpo.error.code).toBe("VT_AI_PROVIDER_UNAVAILABLE");
        expect(cuerpo.suggestions, "devolvió sugerencias sin agente").toBeUndefined();

        // Y la llamada queda registrada: `agent_code` a NULL porque su clave
        // foránea no tiene a dónde apuntar, `purpose` diciendo qué se pidió.
        const ultima = (await consumoDe(needAgricola, ORG_AGRICOLA_LAS_VEGAS)).at(-1)!;
        expect(ultima.outcome).toBe("no_disponible");
        expect(ultima.purpose).toBe("AI-01");
        expect(ultima.agent_code).toBeNull();
      } finally {
        await migrador.sinTenant(
          `INSERT INTO ai_agent (code, name, purpose, enabled, hitl_level, prompt_version)
           VALUES ('AI-01','Estructuración de necesidades/desafíos',
                   'Need/Challenge estructurado; faltantes; categorías; duplicados sugeridos',
                   true,'HITL-1/2','v2')
           ON CONFLICT (code) DO NOTHING`,
        );
        // Se devuelven las referencias que se aflojaron para poder borrarlo,
        // cada una en el tenant del que salió.
        for (const fila of soltadas) {
          await migrador.comoOrg(
            fila.org,
            "UPDATE ai_interaction SET agent_code = 'AI-01' WHERE id = $1",
            [fila.id],
          );
        }
      }
    });
  });

  // ────────────────────────────────────────── la cabecera de demo, en su sitio
  describe("La caída simulada sólo existe dentro de las suites (#297)", () => {
    it("el lector de la cabecera: suites sí; desarrollo, ensayo y producción no", () => {
      const conCabecera = { headers: { "x-demo-ia-caida": "1" } } as unknown as Request;
      const sinCabecera = { headers: {} } as unknown as Request;
      const antes = { nodo: process.env.NODE_ENV, arnes: process.env.VT_ARNES_DE_PRUEBAS };
      const poner = (nodo: string, arnes?: string) => {
        process.env.NODE_ENV = nodo;
        if (arnes === undefined) delete process.env.VT_ARNES_DE_PRUEBAS;
        else process.env.VT_ARNES_DE_PRUEBAS = arnes;
      };
      try {
        // Las dos formas de ser una suite: vitest y el arnés de Playwright.
        poner("test");
        expect(caidaSimuladaPedida(conCabecera), "vitest debe poder ejercitar el camino degradado").toBe(true);
        expect(caidaSimuladaPedida(sinCabecera)).toBe(false);
        poner("development", "true");
        expect(caidaSimuladaPedida(conCabecera), "el arnés de Playwright también").toBe(true);

        // Fuera de las suites, ningún entorno la escucha. Antes de #297 bastaba
        // con no ser producción, y una base local o de ensayo aceptaba caídas
        // inventadas en un registro que no se puede corregir.
        for (const nodo of ["development", "staging", ""]) {
          poner(nodo);
          expect(caidaSimuladaPedida(conCabecera), `NODE_ENV="${nodo}" escuchó la cabecera`).toBe(false);
        }

        // Y producción nunca, diga lo que diga la otra variable.
        poner("production");
        expect(caidaSimuladaPedida(conCabecera), "producción escuchó la cabecera").toBe(false);
        poner("production", "true");
        expect(caidaSimuladaPedida(conCabecera), "producción con la variable del arnés").toBe(false);
      } finally {
        poner(antes.nodo ?? "", antes.arnes);
        if (antes.nodo === undefined) delete process.env.NODE_ENV;
      }
    });

    it("con NODE_ENV=production la petición responde 200 y NO inventa una caída", async () => {
      const antesFilas = (await consumoDe(needAgricola, ORG_AGRICOLA_LAS_VEGAS)).length;
      const antes = process.env.NODE_ENV;
      let res: Response;
      try {
        process.env.NODE_ENV = "production";
        res = await post(`/needs/${needAgricola}/actions/structure-with-ai`, SID_RODRIGO, {
          "x-demo-ia-caida": "1",
        });
      } finally {
        process.env.NODE_ENV = antes;
      }
      expect(res.status, "producción aceptó la caída inventada").toBe(200);

      const despues = await consumoDe(needAgricola, ORG_AGRICOLA_LAS_VEGAS);
      expect(despues).toHaveLength(antesFilas + 1);
      expect(despues.at(-1)!.outcome, "se escribió una caída falsa e imborrable").toBe("ok");
    });

    it("dentro de la suite sigue sirviendo para ejercitar el camino degradado", async () => {
      const res = await post(`/needs/${needAgricola}/actions/structure-with-ai`, SID_RODRIGO, {
        "x-demo-ia-caida": "1",
      });
      expect(res.status).toBe(503);
      expect(((await res.json()) as any).error.code).toBe("VT_AI_PROVIDER_UNAVAILABLE");
    });
  });

  // ───────────────────────────────────────────────────────────────── RF-005
  describe("RF-005 · el consumo se puede leer, no sólo escribir", () => {
    it("GET /needs/ai/usage devuelve lo que gastó ESTA organización, por agente", async () => {
      const res = await get("/needs/ai/usage", SID_RODRIGO);
      expect(res.status).toBe(200);
      const { usage } = (await res.json()) as {
        usage: {
          agentCode: string | null;
          provider: string;
          outcome: string;
          calls: number;
          tokens: number | null;
        }[];
      };

      const ok = usage.find((u) => u.outcome === "ok" && u.agentCode === "AI-01");
      expect(ok, "el gasto propio no aparece en su propio registro").toBeDefined();
      expect(ok!.provider).toBe("mock");
      expect(ok!.calls).toBeGreaterThanOrEqual(1);
      // El mock no declara tokens. La suma de NULLs es NULL y así se devuelve:
      // convertirla a 0 diría «no costó nada», que no es lo que se sabe.
      expect(ok!.tokens).toBeNull();

      const caidas = usage.find((u) => u.outcome === "no_disponible");
      expect(caidas, "las caídas también son consumo y también se leen").toBeDefined();
    });

    it("y NO devuelve lo de otra organización: eso lo decide RLS, no un filtro", async () => {
      // Carla es de la Universidad del Biobío, que en esta base no ha pedido
      // ayuda ninguna vez. Si viera las llamadas de Agrícola, el aislamiento
      // estaría en el JavaScript y no en la política.
      const res = await get("/needs/ai/usage", SID_CARLA);
      expect(res.status).toBe(200);
      const { usage } = (await res.json()) as { usage: unknown[] };
      expect(usage, "una organización vio el gasto de otra").toEqual(usoDeLaUbbAlEmpezar);
    });

    it("cada fila trae el NOMBRE del agente, no sólo su código", async () => {
      // «AI-01» no le dice nada a quien paga. El nombre está en el catálogo de
      // ANX-09 (`ai_agent`, migración 0024) y el endpoint no lo unía, así que la
      // pantalla habría tenido que llevar una TERCERA copia de los once nombres
      // —después de la unión de TypeScript y del CHECK del motor— y separarse de
      // ellas en el primer cambio. El catálogo no tiene RLS y `vt_app_runtime`
      // sólo tiene SELECT sobre él: unirlo no abre nada.
      const res = await get("/needs/ai/usage", SID_RODRIGO);
      expect(res.status).toBe(200);
      const { usage } = (await res.json()) as {
        usage: { agentCode: string | null; agentName: string | null }[];
      };

      const ai01 = usage.find((u) => u.agentCode === "AI-01");
      expect(ai01, "no hay consumo de AI-01 que mirar").toBeDefined();
      expect(ai01!.agentName).toBe("Estructuración de necesidades/desafíos");
    });

    it("una fila sin agente NO se inventa un nombre", async () => {
      // Las filas anteriores a 0024 tienen `agent_code` NULL y salen agrupadas
      // ahí a propósito, en vez de atribuirse a un agente que en su momento no
      // existía. El nombre tiene que llegar en NULL igual que el código: un
      // «Desconocido» inventado en el servidor sería un dato que nadie escribió.
      await migrador.comoOrg(
        ORG_AGRICOLA_LAS_VEGAS,
        `INSERT INTO ai_interaction
           (organization_id, requested_by, purpose, agent_code, subject_type, subject_id,
            provider, model, outcome)
         VALUES ($1, $2, 'AI-01', NULL, 'need', $3, 'mock', 'mock-1', 'ok')`,
        [ORG_AGRICOLA_LAS_VEGAS, RODRIGO_VT_IDENTITY, needAgricola],
      );

      const { usage } = (await (await get("/needs/ai/usage", SID_RODRIGO)).json()) as {
        usage: { agentCode: string | null; agentName: string | null }[];
      };
      const huerfana = usage.find((u) => u.agentCode === null);
      expect(huerfana, "la fila sin agente desapareció del agregado").toBeDefined();
      expect(huerfana!.agentName).toBeNull();
    });

    it("sin sesión no hay registro de consumo que valga", async () => {
      const res = await fetch(`${baseUrl}/api/v1/needs/ai/usage`);
      expect(res.status).toBe(401);
    });
  });
});
