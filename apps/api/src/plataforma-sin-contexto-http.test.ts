/**
 * #286 (H-71-07) — las rutas `platform.admin` no exigen contexto de organización.
 *
 * Siete rutas llevaban `@RequirePolicy("platform.admin")` y ADEMÁS llamaban a
 * `exigirContexto(req)`: quien administra la plataforma, con sesión pero sin
 * organización elegida, recibía `VT_CONTEXT_INVALID` en operaciones que no son
 * de ninguna organización. Las tres tablas que tocan —`security_incident`,
 * `capability_taxonomy`, `indicator_definition`— no tienen `organization_id` ni
 * RLS: el inquilino no decidía nada, sólo estorbaba.
 *
 * Contexto (organización) y autoridad (puesto) son dos ejes (LEARN-003). Aquí
 * se miden los dos, por separado:
 *
 *   · autoridad SIN contexto  → respuesta de negocio (2xx, 400, 404, 409);
 *   · contexto SIN autoridad  → 403 VT_AUTH_FORBIDDEN, igual que antes;
 *   · ni lo uno ni lo otro    → 403 VT_AUTH_FORBIDDEN;
 *   · sin sesión              → 401 VT_AUTH_REQUIRED.
 *
 * Y que quien firma o reporta queda escrito: sin contexto, la identidad sigue
 * saliendo de la sesión (ADR-026), no de un inquilino.
 *
 * Datos: todo lo creado lleva la marca de esta corrida y se borra en `afterAll`.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import { MAX_ETIQUETA_TAXONOMIA } from "@vt/contracts";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { aislarPlatformAdmin } from "./pruebas/platform-admin-aislado";
import { escucharEnLoopback } from "./pruebas/escuchar";
import {
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
  CARLA_VT_IDENTITY,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  ORG_AGRICOLA_LAS_VEGAS,
} from "./mocks/mock-corpus";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
/** Administra la plataforma y NO eligió organización. */
const SID_PLATAFORMA = "28600000-0000-4000-8000-000000000001";
/** Tiene contexto y membresía reales, y NO administra la plataforma. */
const SID_CON_CONTEXTO = "28600000-0000-4000-8000-000000000002";
/** Ni contexto ni plataforma. */
const SID_SIN_NADA = "28600000-0000-4000-8000-000000000003";

const MARCA = `zq286-${Date.now().toString(36)}`;
const CODIGO_INDICADOR = `ZQ-286-${Date.now().toString(36).toUpperCase()}`;
const NO_EXISTE = "28600000-0000-4000-8000-00000000dead";

const INCIDENTE = {
  severity: "media",
  title: `${MARCA} acceso declarado desde plataforma`,
  scope: "una cuenta de administración, sin datos de ninguna organización",
  impact: "ninguno comprobado: se detectó antes de que se usara",
  actions: "sesión revocada y revisión de los accesos del día",
};

interface Respuesta {
  status: number;
  cuerpo: Record<string, any>;
  texto: string;
}

describe("#286 · H-71-07: plataforma sin contexto de organización", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: Pool;
  let restaurarAdmins: (() => Promise<void>) | undefined;

  const pedir = async (
    metodo: string,
    ruta: string,
    sid: string | null,
    cuerpo?: unknown,
  ): Promise<Respuesta> => {
    const res = await fetch(`${baseUrl}/api/v1${ruta}`, {
      method: metodo,
      headers: {
        "content-type": "application/json",
        ...(sid ? { cookie: `vt_sid=${sid}` } : {}),
      },
      ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo) }),
    });
    // El cuerpo se lee UNA vez (ver incidentes-http.test.ts).
    const texto = await res.text();
    let json: Record<string, any> = {};
    try {
      json = texto ? JSON.parse(texto) : {};
    } catch {
      /* se conserva `texto` para el mensaje del fallo */
    }
    return { status: res.status, cuerpo: json, texto };
  };

  /**
   * Las siete rutas del inventario, con una petición VÁLIDA de forma: lo que se
   * mide en los casos de denegación es quién la manda, no qué manda.
   */
  const RUTAS: { nombre: string; metodo: string; ruta: () => string; cuerpo?: unknown }[] = [
    { nombre: "POST /admin/incidents", metodo: "POST", ruta: () => "/admin/incidents", cuerpo: INCIDENTE },
    { nombre: "GET /admin/incidents", metodo: "GET", ruta: () => "/admin/incidents" },
    {
      nombre: "POST /admin/incidents/:id/actions/decide-notification",
      metodo: "POST",
      ruta: () => `/admin/incidents/${NO_EXISTE}/actions/decide-notification`,
      cuerpo: { decision: "pendiente" },
    },
    {
      nombre: "POST /admin/incidents/:id/actions/set-status",
      metodo: "POST",
      ruta: () => `/admin/incidents/${NO_EXISTE}/actions/set-status`,
      cuerpo: { status: "contenido" },
    },
    {
      nombre: "POST /capability-taxonomy",
      metodo: "POST",
      ruta: () => "/capability-taxonomy",
      cuerpo: { code: `${MARCA}.denegado`, label: "No debe crearse" },
    },
    {
      nombre: "PATCH /capability-taxonomy/:id/parent",
      metodo: "PATCH",
      ruta: () => `/capability-taxonomy/${NO_EXISTE}/parent`,
      cuerpo: { parentId: null },
    },
    {
      nombre: "POST /indicators/definitions/:code/actions/sign",
      metodo: "POST",
      ruta: () => `/indicators/definitions/${CODIGO_INDICADOR}/actions/sign`,
    },
  ];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    baseUrl = await escucharEnLoopback(app);

    migrador = new Pool({ connectionString: URL_MIGRADOR, max: 1 });
    restaurarAdmins = await aislarPlatformAdmin(migrador, [MARIA_VT_IDENTITY]);

    const svc = app.get(SessionService);
    // Sin `organizationId` ni `membershipId`: es el caso de la issue.
    await svc.registerFixture(SID_PLATAFORMA, { identityId: MARIA_VT_IDENTITY });
    await svc.registerFixture(SID_CON_CONTEXTO, {
      identityId: RODRIGO_VT_IDENTITY,
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });
    await svc.registerFixture(SID_SIN_NADA, { identityId: CARLA_VT_IDENTITY });

    await migrador.query(
      // Completa (#314 G4c, I-31): sin las seis piezas la firma es 400.
      `INSERT INTO indicator_definition
         (code, name, formula_numerator, formula_denominator, exclusions, window_label,
          freshness_hours, unit, scope_level, source_ref)
       VALUES ($1, 'Definición de prueba #286', 'nº de cosas', 'nº de casos', 'las de prueba', 'Mes',
               24, 'tasa', 'organizacion', 'prueba #286')`,
      [CODIGO_INDICADOR],
    );
  });

  afterAll(async () => {
    try {
      await migrador.query(`DELETE FROM security_incident WHERE title LIKE $1`, [`${MARCA}%`]);
      // Primero las hijas: `parent_id` referencia a la misma tabla.
      await migrador.query(
        `DELETE FROM capability_taxonomy WHERE code LIKE $1 AND parent_id IS NOT NULL`,
        [`${MARCA}%`],
      );
      await migrador.query(`DELETE FROM capability_taxonomy WHERE code LIKE $1`, [`${MARCA}%`]);
      await migrador.query(`DELETE FROM indicator_definition WHERE code = $1`, [CODIGO_INDICADOR]);
    } finally {
      // Si no se llama, el candado 909001 queda tomado y la siguiente suite se cuelga.
      await restaurarAdmins?.();
      await migrador.end();
      await app.close();
      await closePool();
    }
  });

  it("la premisa: la sesión de plataforma NO tiene contexto y la otra NO es de plataforma", async () => {
    const plataforma = await pedir("GET", "/session", SID_PLATAFORMA);
    expect(plataforma.status, plataforma.texto).toBe(200);
    expect(plataforma.cuerpo.platformAdmin).toBe(true);
    expect(plataforma.cuerpo.activeContext).toBeNull();
    expect(plataforma.cuerpo.actingOrganization).toBeNull();

    const conContexto = await pedir("GET", "/session", SID_CON_CONTEXTO);
    expect(conContexto.status, conContexto.texto).toBe(200);
    expect(conContexto.cuerpo.platformAdmin).toBe(false);
    expect(conContexto.cuerpo.activeContext?.organizationId).toBe(ORG_AGRICOLA_LAS_VEGAS);
  });

  describe("autoridad de plataforma SIN contexto: responde el negocio", () => {
    let incidenteId = "";

    it("incidentes: registra (201), lista (200), decide (200) y cambia el estado (200)", async () => {
      const alta = await pedir("POST", "/admin/incidents", SID_PLATAFORMA, INCIDENTE);
      expect(alta.status, alta.texto).toBe(201);
      incidenteId = alta.cuerpo.id;

      // Quién lo reportó sale de la sesión, aunque no haya inquilino.
      const fila = await migrador.query(
        `SELECT reported_by FROM security_incident WHERE id = $1`,
        [incidenteId],
      );
      expect(fila.rows[0]?.reported_by).toBe(MARIA_VT_IDENTITY);

      const lista = await pedir("GET", "/admin/incidents", SID_PLATAFORMA);
      expect(lista.status, lista.texto).toBe(200);
      expect((lista.cuerpo as unknown as { id: string }[]).some((i) => i.id === incidenteId)).toBe(true);

      const decision = await pedir(
        "POST",
        `/admin/incidents/${incidenteId}/actions/decide-notification`,
        SID_PLATAFORMA,
        { decision: "no_corresponde", reason: "sin datos personales, verificado contra el inventario" },
      );
      expect(decision.status, decision.texto).toBe(200);
      expect(decision.cuerpo.notificationDecision).toBe("no_corresponde");

      const estado = await pedir(
        "POST",
        `/admin/incidents/${incidenteId}/actions/set-status`,
        SID_PLATAFORMA,
        { status: "contenido" },
      );
      expect(estado.status, estado.texto).toBe(200);
      expect(estado.cuerpo.status).toBe("contenido");
    });

    it("incidentes: los 4xx son los del negocio (400 y 404), no el de contexto", async () => {
      const sinTitulo = await pedir("POST", "/admin/incidents", SID_PLATAFORMA, {
        ...INCIDENTE,
        title: "",
      });
      expect(sinTitulo.status, sinTitulo.texto).toBe(400);
      expect(sinTitulo.cuerpo.error?.code).toBe("VT_VALIDATION_FAILED");

      const noExiste = await pedir(
        "POST",
        `/admin/incidents/${NO_EXISTE}/actions/set-status`,
        SID_PLATAFORMA,
        { status: "contenido" },
      );
      expect(noExiste.status, noExiste.texto).toBe(404);
      expect(noExiste.cuerpo.error?.code).toBe("VT_NOT_FOUND");
    });

    it("taxonomía: crea (201) y traslada (200); un nodo inexistente es 404", async () => {
      const raiz = await pedir("POST", "/capability-taxonomy", SID_PLATAFORMA, {
        code: `${MARCA}.raiz`,
        label: "Raíz de prueba #286",
      });
      expect(raiz.status, raiz.texto).toBe(201);

      const hoja = await pedir("POST", "/capability-taxonomy", SID_PLATAFORMA, {
        code: `${MARCA}.hoja`,
        label: "Hoja de prueba #286",
      });
      expect(hoja.status, hoja.texto).toBe(201);
      expect(hoja.cuerpo.parentId).toBeNull();

      const traslado = await pedir(
        "PATCH",
        `/capability-taxonomy/${hoja.cuerpo.id}/parent`,
        SID_PLATAFORMA,
        { parentId: raiz.cuerpo.id },
      );
      expect(traslado.status, traslado.texto).toBe(200);
      expect(traslado.cuerpo.parentId).toBe(raiz.cuerpo.id);

      // #423: colgar la raíz de su hoja cerraría un ciclo. El API lo rechaza
      // y el padre de la raíz sigue siendo null.
      const ciclo = await pedir(
        "PATCH",
        `/capability-taxonomy/${raiz.cuerpo.id}/parent`,
        SID_PLATAFORMA,
        { parentId: hoja.cuerpo.id },
      );
      expect(ciclo.status, ciclo.texto).toBe(400);
      expect(ciclo.cuerpo.error?.message).toMatch(/ciclo/);
      const padre = await migrador.query(
        `SELECT parent_id FROM capability_taxonomy WHERE id = $1`,
        [raiz.cuerpo.id],
      );
      expect(padre.rows[0]?.parent_id).toBeNull();

      const repetido = await pedir("POST", "/capability-taxonomy", SID_PLATAFORMA, {
        code: `${MARCA}.raiz`,
        label: "Otra vez",
      });
      expect(repetido.status, repetido.texto).toBe(409);

      const noExiste = await pedir(
        "PATCH",
        `/capability-taxonomy/${NO_EXISTE}/parent`,
        SID_PLATAFORMA,
        { parentId: null },
      );
      expect(noExiste.status, noExiste.texto).toBe(404);
      expect(noExiste.cuerpo.error?.code).toBe("VT_NOT_FOUND");
    });

    /*
     * #314 G4a (I-31): la etiqueta es un rótulo de filtro con tope. Antes cabía
     * el cuerpo entero de la petición en un catálogo que ve todo el ecosistema.
     */
    it("taxonomía: una etiqueta por encima de MAX_ETIQUETA_TAXONOMIA es 400 y no deja fila; justo en el tope, 201", async () => {
      const largo = await pedir("POST", "/capability-taxonomy", SID_PLATAFORMA, {
        code: `${MARCA}.larga`,
        label: "e".repeat(MAX_ETIQUETA_TAXONOMIA + 1),
      });
      expect(largo.status, largo.texto).toBe(400);
      expect(largo.cuerpo.error?.message).toContain(`hasta ${MAX_ETIQUETA_TAXONOMIA} caracteres`);
      const filas = await migrador.query(`SELECT 1 FROM capability_taxonomy WHERE code = $1`, [`${MARCA}.larga`]);
      expect(filas.rowCount).toBe(0);

      const justo = await pedir("POST", "/capability-taxonomy", SID_PLATAFORMA, {
        code: `${MARCA}.justa`,
        label: "e".repeat(MAX_ETIQUETA_TAXONOMIA),
      });
      expect(justo.status, justo.texto).toBe(201);
    });

    /*
     * La octava ruta, que el inventario de #286 no traía porque su policy no es
     * `platform.admin`. Crear y trasladar piden ids de nodos (`parentId`, `:id`),
     * y esos ids sólo salen de este listado: quien podía escribir el árbol sin
     * contexto no podía verlo (403 VT_CONTEXT_INVALID, medido el 02-10-2026).
     */
    it("taxonomía: quien escribe el árbol sin contexto también lo LEE (200), con lo que acaba de crear", async () => {
      const lista = await pedir("GET", "/capability-taxonomy", SID_PLATAFORMA);
      expect(lista.status, lista.texto).toBe(200);
      const nodos = lista.cuerpo as unknown as { id: string; code: string; parentId: string | null }[];
      const raiz = nodos.find((n) => n.code === `${MARCA}.raiz`);
      const hoja = nodos.find((n) => n.code === `${MARCA}.hoja`);
      expect(raiz, lista.texto).toBeDefined();
      // El traslado del caso anterior se ve desde aquí: es el mismo árbol.
      expect(hoja?.parentId).toBe(raiz?.id);
    });

    it("indicador: firma (200) y la firma lleva la identidad de la sesión; repetir es 409", async () => {
      const firma = await pedir(
        "POST",
        `/indicators/definitions/${CODIGO_INDICADOR}/actions/sign`,
        SID_PLATAFORMA,
      );
      expect(firma.status, firma.texto).toBe(200);
      expect(firma.cuerpo.status).toBe("firmada");

      const fila = await migrador.query(
        `SELECT signed_by FROM indicator_definition WHERE code = $1`,
        [CODIGO_INDICADOR],
      );
      expect(fila.rows[0]?.signed_by).toBe(MARIA_VT_IDENTITY);

      const otraVez = await pedir(
        "POST",
        `/indicators/definitions/${CODIGO_INDICADOR}/actions/sign`,
        SID_PLATAFORMA,
      );
      expect(otraVez.status, otraVez.texto).toBe(409);

      const noExiste = await pedir(
        "POST",
        `/indicators/definitions/ZQ-286-NO-EXISTE/actions/sign`,
        SID_PLATAFORMA,
      );
      expect(noExiste.status, noExiste.texto).toBe(404);
    });

    it("ninguna de las siete rutas responde VT_CONTEXT_INVALID", async () => {
      for (const r of RUTAS) {
        // La de alta de taxonomía, con un código propio para no chocar con el 409.
        const cuerpo =
          r.nombre === "POST /capability-taxonomy"
            ? { code: `${MARCA}.barrido`, label: "Barrido #286" }
            : r.cuerpo;
        const res = await pedir(r.metodo, r.ruta(), SID_PLATAFORMA, cuerpo);
        expect(res.cuerpo.error?.code, `${r.nombre} → ${res.status} ${res.texto}`).not.toBe(
          "VT_CONTEXT_INVALID",
        );
        expect([401, 403], `${r.nombre} → ${res.status} ${res.texto}`).not.toContain(res.status);
        expect(res.status, `${r.nombre} → ${res.status} ${res.texto}`).toBeLessThan(500);
      }
    });
  });

  describe("el lado contrario: sin autoridad de plataforma, 403", () => {
    it("con contexto y membresía reales, las siete rutas siguen en 403 VT_AUTH_FORBIDDEN", async () => {
      for (const r of RUTAS) {
        const res = await pedir(r.metodo, r.ruta(), SID_CON_CONTEXTO, r.cuerpo);
        expect(res.status, `${r.nombre} → ${res.texto}`).toBe(403);
        expect(res.cuerpo.error?.code, r.nombre).toBe("VT_AUTH_FORBIDDEN");
      }
    });

    it("sin contexto y sin plataforma, 403 VT_AUTH_FORBIDDEN: quitar el contexto no abrió la puerta", async () => {
      for (const r of RUTAS) {
        const res = await pedir(r.metodo, r.ruta(), SID_SIN_NADA, r.cuerpo);
        expect(res.status, `${r.nombre} → ${res.texto}`).toBe(403);
        expect(res.cuerpo.error?.code, r.nombre).toBe("VT_AUTH_FORBIDDEN");
      }
    });

    it("sin sesión, 401 VT_AUTH_REQUIRED", async () => {
      for (const r of RUTAS) {
        const res = await pedir(r.metodo, r.ruta(), null, r.cuerpo);
        expect(res.status, `${r.nombre} → ${res.texto}`).toBe(401);
        expect(res.cuerpo.error?.code, r.nombre).toBe("VT_AUTH_REQUIRED");
      }
    });

    /*
     * LEER la taxonomía no es de plataforma: es de quien tiene contexto, O de
     * quien administra la plataforma. Abrirla a la autoridad no la abrió a nadie
     * más, y no se la quitó a quien ya la tenía.
     */
    it("leer la taxonomía: con contexto 200 como siempre; sin contexto ni plataforma, 403 VT_CONTEXT_INVALID; sin sesión, 401", async () => {
      const conContexto = await pedir("GET", "/capability-taxonomy", SID_CON_CONTEXTO);
      expect(conContexto.status, conContexto.texto).toBe(200);
      expect(Array.isArray(conContexto.cuerpo)).toBe(true);

      const sinNada = await pedir("GET", "/capability-taxonomy", SID_SIN_NADA);
      expect(sinNada.status, sinNada.texto).toBe(403);
      expect(sinNada.cuerpo.error?.code).toBe("VT_CONTEXT_INVALID");

      const sinSesion = await pedir("GET", "/capability-taxonomy", null);
      expect(sinSesion.status, sinSesion.texto).toBe(401);
      expect(sinSesion.cuerpo.error?.code).toBe("VT_AUTH_REQUIRED");
    });

    it("la puerta se abrió para ESA ruta, no para la policy: las capacidades siguen pidiendo contexto", async () => {
      // `GET /capabilities` lleva la misma policy (`capability.view`) y sí es de
      // inquilino: si el arreglo hubiera ido a la policy, esto daría 200.
      const res = await pedir("GET", "/capabilities", SID_PLATAFORMA);
      expect(res.status, res.texto).toBe(403);
      expect(res.cuerpo.error?.code).toBe("VT_CONTEXT_INVALID");
    });

    it("nada de lo denegado dejó fila", async () => {
      const taxonomia = await migrador.query(
        `SELECT count(*)::int AS n FROM capability_taxonomy WHERE code = $1`,
        [`${MARCA}.denegado`],
      );
      expect(taxonomia.rows[0]?.n).toBe(0);
      const incidentes = await migrador.query(
        `SELECT count(DISTINCT reported_by)::int AS n, min(reported_by::text) AS quien
           FROM security_incident WHERE title LIKE $1`,
        [`${MARCA}%`],
      );
      // Sólo los que registró la sesión de plataforma.
      expect(incidentes.rows[0]?.n).toBe(1);
      expect(incidentes.rows[0]?.quien).toBe(MARIA_VT_IDENTITY);
    });
  });
});
