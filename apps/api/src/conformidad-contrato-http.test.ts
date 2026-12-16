/**
 * #285 — conformidad con el contrato de #71, por HTTP y contra PostgreSQL real.
 *
 *   H-71-02 · las columnas `date` salen como día AAAA-MM-DD en convenios,
 *             prácticas, formación e indicadores (antes, instante UTC).
 *   H-71-03 · invitar sin identidad resoluble responde VT_AUTH_FORBIDDEN, un
 *             código del enum (antes VT_FORBIDDEN, fuera de él).
 *   H-71-04 · desactivar una unidad responde 200 (antes 201).
 *   H-71-10 · GET /challenges manda X-Total-Count, X-Limit y X-Offset.
 *
 * Cada `it` falla con el código anterior (comprobado revirtiéndolo). Las fechas
 * se eligen en diciembre y a principio de mes a propósito: con el instante
 * viejo, «2026-12-01» salía «2026-12-01T03:00:00.000Z» con el proceso en Chile.
 *
 * Datos: todo lo creado se borra en `afterAll`, por id.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { aislarPlatformAdmin } from "./pruebas/platform-admin-aislado";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import {
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  ORG_UNACH,
  ORG_AGRICOLA_LAS_VEGAS,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

/*
 * H-71-03 necesita que la identidad deje de resolverse ENTRE `domainCtx` —que
 * la resuelve primero y, si no, responde 401— y la segunda resolución dentro de
 * `invitar`. Es la única forma de llegar a esa rama; en producción sólo pasa si
 * la identidad desaparece a mitad de petición. Se intercepta SÓLO
 * `resolveIdentity`: deja pasar `control.pasan` llamadas reales y a partir de
 * ahí devuelve null. Fuera de ese `it`, `pasan` es infinito.
 */
const control = vi.hoisted(() => ({ pasan: Number.POSITIVE_INFINITY }));
vi.mock("./db/identity.repository", async (original) => {
  const real = await original<typeof import("./db/identity.repository")>();
  return {
    ...real,
    resolveIdentity: async (id: string) => {
      if (control.pasan <= 0) return null;
      control.pasan -= 1;
      return real.resolveIdentity(id);
    },
  };
});

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID_MARIA = "28500000-0000-4000-8000-000000000001"; // UnACh, gestora
const SID_RODRIGO = "28500000-0000-4000-8000-000000000002"; // Agrícola, representante
const DIA = /^\d{4}-\d{2}-\d{2}$/;
const CODIGO_INDICADOR = "ZQ-285-CONTEO";

type Fila = Record<string, string>;

describe("#285: conformidad con el contrato de #71", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  const creados = { convenio: "", oferta: "", oportunidad: "", unidad: "", necesidad: "", desafio: "" };

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json", ...(init.headers ?? {}) },
    });
  const post = (ruta: string, sid: string, cuerpo: unknown = {}) =>
    pedir(ruta, sid, { method: "POST", body: JSON.stringify(cuerpo) });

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

    // Un desafío propio, para que el total de /challenges no sea cero.
    const need = (
      // #333 (0085): fila ANTERIOR a la regla — su organización no es una empresa. Ver pruebas/anterior-a-la-regla.ts.
      await migrador.anteriorALaRegla(
        ORG_UNACH,
        `INSERT INTO need (organization_id, created_by, title, original_text)
         VALUES ($1, $2, 'ZQ-285 necesidad', 'texto') RETURNING id`,
        [ORG_UNACH, MARIA_VT_IDENTITY],
      )
    ).rows[0] as { id: string };
    creados.necesidad = need.id;
    creados.desafio = (
      (
        await migrador.query(
          `INSERT INTO challenge (organization_id, created_by, need_id, title)
           VALUES ($1, $2, $3, 'ZQ-285 desafío') RETURNING id`,
          [ORG_UNACH, MARIA_VT_IDENTITY, need.id],
        )
      ).rows[0] as { id: string }
    ).id;

    await migrador.sinTenant(`DELETE FROM indicator_definition WHERE code = $1`, [CODIGO_INDICADOR]);
    await migrador.sinTenant(
      `INSERT INTO indicator_definition
         (code, name, formula_numerator, window_label, unit, scope_level, source_ref)
       VALUES ($1, 'Definición de prueba #285', 'nº de cosas', 'Mes', 'conteo', 'organizacion', 'prueba #285')`,
      [CODIGO_INDICADOR],
    );
  });

  afterAll(async () => {
    try {
      control.pasan = Number.POSITIVE_INFINITY;
      if (creados.oportunidad) {
        const agricola = (sql: string, p: unknown[]) => migrador.comoOrg(ORG_AGRICOLA_LAS_VEGAS, sql, p);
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
      if (creados.oferta) {
        await migrador.query(`DELETE FROM training_enrollment WHERE offer_id = $1`, [creados.oferta]);
        await migrador.query(`DELETE FROM training_offer WHERE id = $1`, [creados.oferta]);
      }
      if (creados.convenio) await migrador.query(`DELETE FROM agreement WHERE id = $1`, [creados.convenio]);
      if (creados.unidad) await migrador.query(`DELETE FROM unit WHERE id = $1`, [creados.unidad]);
      await migrador.query(`DELETE FROM challenge WHERE id = $1`, [creados.desafio]);
      await migrador.query(`DELETE FROM need WHERE id = $1`, [creados.necesidad]);
    } finally {
      await migrador?.end();
      await app?.close();
      await closePool();
    }
  });

  // ==========================================================================
  // H-71-02 · las fechas de calendario salen como día
  // ==========================================================================
  it("H-71-02 convenios: signedOn, validFrom y validUntil salen como el día guardado", async () => {
    const res = await post("/agreements", SID_MARIA, {
      title: "ZQ-285 convenio",
      signedOn: "2026-11-15",
      validFrom: "2026-12-01",
      validUntil: "2027-11-30",
    });
    expect(res.status, await res.clone().text()).toBe(201);
    const c = (await res.json()) as Fila;
    creados.convenio = c.id!;
    expect([c.signedOn, c.validFrom, c.validUntil]).toEqual(["2026-11-15", "2026-12-01", "2027-11-30"]);

    // Y en el listado, que es lo que pinta la pantalla.
    const lista = (await (await pedir("/agreements?limit=200", SID_MARIA)).json()) as Fila[];
    const suyo = lista.find((x) => x.id === creados.convenio)!;
    expect(suyo.validFrom).toBe("2026-12-01");
  });

  it("H-71-02 formación: la oferta y la participación finalizada salen con su día", async () => {
    const res = await post("/training/offers", SID_MARIA, {
      title: "ZQ-285 oferta",
      startsOn: "2026-12-01",
      endsOn: "2026-12-15",
    });
    expect(res.status, await res.clone().text()).toBe(201);
    const o = (await res.json()) as Fila;
    creados.oferta = o.id!;
    expect([o.startsOn, o.endsOn]).toEqual(["2026-12-01", "2026-12-15"]);

    expect((await post(`/training/offers/${creados.oferta}/actions/publish`, SID_MARIA)).status).toBe(200);
    const inscrita = await post(`/training/offers/${creados.oferta}/enrollments`, SID_MARIA, {
      personLabel: "Persona de la prueba #285",
    });
    expect(inscrita.status, await inscrita.clone().text()).toBe(201);
    const { id } = (await inscrita.json()) as Fila;
    const fin = await post(`/training/enrollments/${id}/actions/complete`, SID_MARIA, {
      result: "aprobada",
      completedOn: "2026-12-01",
    });
    expect(fin.status, await fin.clone().text()).toBe(200);
    expect(((await fin.json()) as Fila).completedOn).toBe("2026-12-01");
  });

  it("H-71-02 prácticas: oportunidad, plazo, asignación y seguimiento salen con su día", async () => {
    const creada = await post("/internships/opportunities", SID_RODRIGO, {
      kind: "practica",
      title: "ZQ-285 práctica",
      startsOn: "2026-12-01",
      endsOn: "2027-03-01",
    });
    expect(creada.status, await creada.clone().text()).toBe(201);
    const o = (await creada.json()) as Fila;
    creados.oportunidad = o.id!;
    expect([o.startsOn, o.endsOn]).toEqual(["2026-12-01", "2027-03-01"]);

    const publicada = await post(`/internships/opportunities/${creados.oportunidad}/actions/publish`, SID_RODRIGO, {
      applicationsCloseOn: "2099-12-01",
    });
    expect(publicada.status).toBe(200);
    expect(((await publicada.json()) as Fila).applicationsCloseOn).toBe("2099-12-01");

    // B2 · D14: inscripción + alta como lo haría el servicio.
    const { asegurarInscripcionEstudiante } = await import("./pruebas/asegurar-inscripcion-estudiante");
    const personaMaria = (
      await migrador.sinTenant<{ id: string }>(
        `SELECT person_id AS id FROM vt_identity WHERE id = $1`,
        [MARIA_VT_IDENTITY],
      )
    ).rows[0]!.id;
    await asegurarInscripcionEstudiante(migrador, ORG_UNACH, personaMaria, MARIA_VT_IDENTITY);
    const sembrada = await migrador.comoOrgEIdentidad<{ id: string }>(
      ORG_UNACH,
      MARIA_VT_IDENTITY,
      `INSERT INTO internship_application
         (opportunity_id, applicant_person_id, applicant_organization_id, registered_by, motivation)
       SELECT $1, vi.person_id, $2, vi.id, $4 FROM vt_identity vi WHERE vi.id = $3
       RETURNING id`,
      [creados.oportunidad, ORG_UNACH, MARIA_VT_IDENTITY, "Postulación de la prueba #285."],
    );
    expect(sembrada.rows).toHaveLength(1);
    const postulacion = sembrada.rows[0];
    expect((await post(`/internships/applications/${postulacion!.id}/actions/select`, SID_RODRIGO)).status).toBe(
      200,
    );

    const asignada = await post(`/internships/applications/${postulacion!.id}/assignment`, SID_RODRIGO, {
      startsOn: "2026-12-01",
      endsOn: "2027-03-01",
    });
    expect(asignada.status, await asignada.clone().text()).toBe(201);
    const a = (await asignada.json()) as Fila;
    expect([a.startsOn, a.endsOn]).toEqual(["2026-12-01", "2027-03-01"]);

    const seguimiento = await post(`/internships/assignments/${a.id}/checkpoints`, SID_RODRIGO, {
      occurredOn: "2026-12-01",
      kind: "seguimiento",
      summary: "Observación de la prueba #285 en terreno.",
    });
    expect(seguimiento.status, await seguimiento.clone().text()).toBe(201);
    expect(((await seguimiento.json()) as Fila).occurredOn).toBe("2026-12-01");

    const lista = (await (await pedir(`/internships/assignments/${a.id}/checkpoints`, SID_RODRIGO)).json()) as Fila[];
    expect(lista.map((x) => x.occurredOn)).toEqual(["2026-12-01"]);
    const asignaciones = (await (await pedir("/internships/assignments", SID_RODRIGO)).json()) as Fila[];
    for (const x of asignaciones) expect(x.startsOn, "asignaciones: startsOn").toMatch(DIA);
  });

  it("H-71-02 indicadores: la ventana de la medición y de la serie salen como día", async () => {
    const res = await post("/indicators/measurements", SID_MARIA, {
      code: CODIGO_INDICADOR,
      periodStart: "2026-12-01",
      periodEnd: "2026-12-31",
      value: 3,
      sampleSize: 3,
      source: "prueba #285",
    });
    expect(res.status, await res.clone().text()).toBe(201);
    const m = (await res.json()) as Fila;
    expect([m.periodStart, m.periodEnd]).toEqual(["2026-12-01", "2026-12-31"]);

    const serie = (await (
      await pedir(`/indicators/definitions/${CODIGO_INDICADOR}/series`, SID_MARIA)
    ).json()) as Fila[];
    expect(serie.map((x) => x.periodStart)).toEqual(["2026-12-01"]);
  });

  // ==========================================================================
  // H-71-04, H-71-10, H-71-03
  // ==========================================================================
  it("H-71-04: desactivar una unidad responde 200, como el resto de las acciones", async () => {
    const u = await post("/units", SID_MARIA, { name: `ZQ-285 unidad ${Date.now()}` });
    expect(u.status, await u.clone().text()).toBe(201);
    creados.unidad = ((await u.json()) as Fila).id!;
    const res = await post(`/units/${creados.unidad}/actions/deactivate`, SID_MARIA);
    expect(res.status).toBe(200);
    expect(((await res.json()) as Fila).status).toBe("inactive");

    /*
     * Y el listado la trae, también desactivada (#312). Hasta el 05-10-2026
     * `GET /units` sólo se pedía sin ninguna unidad: respondía `[]`, que no
     * compara ni un ítem con el contrato.
     */
    const lista = await pedir("/units", SID_MARIA);
    expect(lista.status).toBe(200);
    const unidades = (await lista.json()) as Fila[];
    expect(unidades.find((x) => x.id === creados.unidad)?.status).toBe("inactive");
  });

  it("H-71-10: GET /challenges manda X-Total-Count, X-Limit y X-Offset como los demás listados", async () => {
    const pagina = await pedir("/challenges?limit=1&offset=0", SID_MARIA);
    expect(pagina.status).toBe(200);
    expect(pagina.headers.get("X-Limit")).toBe("1");
    expect(pagina.headers.get("X-Offset")).toBe("0");
    const total = Number(pagina.headers.get("X-Total-Count") ?? "no vino");
    expect(Number.isInteger(total), "X-Total-Count ausente o no numérico").toBe(true);
    // El total cuenta lo MISMO que la lista entera: lo que RLS deja ver.
    const todos = (await (await pedir("/challenges?limit=200", SID_MARIA)).json()) as unknown[];
    expect(todos.length).toBeLessThan(200);
    expect(total).toBe(todos.length);
    expect(total).toBeGreaterThanOrEqual(1); // al menos el de este archivo
  });

  /*
   * #342 (L-196): invitar es de quien administra la plataforma, así que la
   * rama que esta prueba mide —la del controlador, cuando la identidad deja de
   * resolverse a mitad de petición— sólo se alcanza con esa capacidad. Sin
   * sentar a María, el guard responde antes con el MISMO estado y el MISMO
   * código, y la prueba pasaba sin medir nada (visto al construir #342). Por
   * eso se sienta aquí, y por eso se afirma además el MENSAJE: el de la rama,
   * no el del guard.
   */
  it("H-71-03: sin identidad resoluble, invitar responde VT_AUTH_FORBIDDEN, un código del enum", async () => {
    const candado = new Pool({ connectionString: URL_MIGRADOR, max: 1 });
    const restaurarAdmins = await aislarPlatformAdmin(candado, [MARIA_VT_IDENTITY]);
    control.pasan = 1; // la de `domainCtx` pasa; la de `invitar`, no
    try {
      const res = await post("/admin/memberships/invitations", SID_MARIA, {
        email: "zq-285@example.org",
        role: "gestor_institucional",
      });
      expect(res.status).toBe(403);
      const { error } = (await res.json()) as { error: { code: string; message: string } };
      expect(error.code).toBe("VT_AUTH_FORBIDDEN");
      expect(error.message).toBe("No se pudo identificar a quien invita.");
    } finally {
      control.pasan = Number.POSITIVE_INFINITY;
      try {
        await restaurarAdmins();
      } finally {
        await candado.end();
      }
    }
    // Y no quedó invitación: la rama corta antes de escribir.
    const queda = await migrador.sinTenant(`SELECT 1 FROM membership_pendiente WHERE email = $1`, [
      "zq-285@example.org",
    ]);
    expect(queda.rowCount).toBe(0);
  });
});
