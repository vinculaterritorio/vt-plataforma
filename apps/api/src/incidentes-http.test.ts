/**
 * Registro de incidentes de seguridad — VT-SEC-IR-001 (P0), por HTTP.
 *
 * El requisito pide cuatro cosas: alcance, impacto, acciones y cierre. Lo que
 * se prueba aquí es que **ninguna se pueda omitir**, porque un registro de
 * incidentes que admite filas a medias es peor que no tenerlo: da por
 * documentado lo que no lo está.
 *
 * Y las dos reglas que lo hacen un registro y no una lista: sólo lo escribe
 * quien administra la plataforma, y **un incidente cerrado no se reescribe**.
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
  MEMBERSHIP_MARIA_UNACH,
  RODRIGO_VT_IDENTITY,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  ORG_UNACH,
  ORG_AGRICOLA_LAS_VEGAS,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID_PLATAFORMA = "1c100000-0000-4000-8000-00000000f001";
const SID_CUALQUIERA = "1c100000-0000-4000-8000-00000000f002";
const MARCA = `inc-${Date.now().toString(36)}`;

const BASE = {
  severity: "alta",
  title: `${MARCA} credencial en un canal equivocado`,
  scope: "el .env del entorno de desarrollo, con la clave del proveedor de identidad",
  impact: "quien tuviera el mensaje pudo firmar tokens hasta la rotacion",
  actions: "rotacion de la clave y revision de los accesos de las ultimas 72 horas",
};

interface Incidente {
  id: string;
  status: string;
  closureNote: string | null;
  closedAt: string | null;
  notificationDecision: string;
  notifiedAgencyAt: string | null;
  notifyBefore: string | null;
  decisionReason: string | null;
}

describe("VT-SEC-IR-001 · registro de incidentes de seguridad", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: Pool;
  /** Repone `platform_admin` como estaba; se llama en afterAll (#149). */
  let restaurarAdmins: () => Promise<void>;

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json", ...(init.headers ?? {}) },
    });

  /**
   * Decide la notificación, que desde la migración 0059 es PASO PREVIO al cierre.
   *
   * Se añade a las pruebas que ya existían porque el contrato cambió a propósito:
   * un incidente no se cierra sin haber mirado si había que notificarlo. No es
   * ajustar una prueba para que pase: es que el flujo tiene un paso más, y ése es
   * justamente el agujero que `data/privacidad.md` §4 señalaba.
   */
  const decidirNoCorresponde = (id: string) =>
    pedir(`/admin/incidents/${id}/actions/decide-notification`, SID_PLATAFORMA, {
      method: "POST",
      body: JSON.stringify({
        decision: "no_corresponde",
        reason: "sin datos personales involucrados, verificado contra el inventario",
      }),
    });

  const registrar = (over: Record<string, unknown> = {}, sid = SID_PLATAFORMA) =>
    pedir("/admin/incidents", sid, { method: "POST", body: JSON.stringify({ ...BASE, ...over }) });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    migrador = new Pool({ connectionString: URL_MIGRADOR, max: 1 });
    restaurarAdmins = await aislarPlatformAdmin(migrador, [MARIA_VT_IDENTITY]);

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_PLATAFORMA, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
      role: "gestor_institucional",
    });
    await svc.registerFixture(SID_CUALQUIERA, {
      identityId: RODRIGO_VT_IDENTITY,
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });
  });

  afterAll(async () => {
    await migrador.query(`DELETE FROM security_incident WHERE title LIKE $1`, [`${MARCA}%`]);
    await restaurarAdmins();
    await migrador.end();
    await app.close();
    await closePool();
  });

  it("EL LADO QUE DEBE PASAR: quien administra la plataforma registra y lee", async () => {
    const res = await registrar();
    // El cuerpo se lee UNA vez: leerlo para el mensaje del fallo y otra vez
    // para el dato deja «Body has already been read», que es un fallo de la
    // prueba disfrazado de fallo del producto. Medido al escribirla.
    const cuerpo = await res.text();
    expect(res.status, cuerpo).toBe(201);
    const inc = JSON.parse(cuerpo) as Incidente;
    expect(inc.status).toBe("abierto");

    const lista = (await (await pedir("/admin/incidents", SID_PLATAFORMA)).json()) as Incidente[];
    expect(lista.some((i) => i.id === inc.id)).toBe(true);
  });

  // ──────────── Notificación regulatoria (Ley 21.719, migración 0059)

  it("un incidente nace SIN decidir si hay que notificarlo, y lo dice", async () => {
    /*
     * `data/privacidad.md` §4 señalaba el hueco: «el runbook de incidente NO
     * incluye paso de notificación regulatoria». La tabla guardaba qué pasó y qué
     * se hizo, y nada sobre si se avisó a la Agencia. Un incidente con datos
     * personales dentro se podía cerrar y archivar sin que nadie decidiera nunca.
     */
    const i = (await (await registrar()).json()) as Incidente;
    expect(i.notificationDecision).toBe("pendiente");
    expect(i.notifiedAgencyAt).toBeNull();
    /*
     * Y el plazo sale VACÍO, que es lo correcto: la cifra es jurídica y está sin
     * decidir (P-04). El día que alguien le ponga un default, esta línea se pondrá
     * roja y sabrá que acaba de tomar una decisión legal.
     */
    expect(i.notifyBefore).toBeNull();
  });

  it("NO se puede cerrar un incidente con la decisión pendiente", async () => {
    // Es lo único que el sistema hace cumplir sin abogado: se puede decidir que no
    // corresponde, pero no se puede cerrar sin haberlo mirado.
    const i = (await (await registrar()).json()) as Incidente;
    const res = await pedir(`/admin/incidents/${i.id}/actions/set-status`, SID_PLATAFORMA, {
      method: "POST",
      body: JSON.stringify({ status: "cerrado", closureNote: "se contuvo y se revisaron los accesos" }),
    });
    expect(res.status).toBe(400);

    const lista = (await (await pedir("/admin/incidents", SID_PLATAFORMA)).json()) as Incidente[];
    const sigue = lista.find((x) => x.id === i.id)!;
    expect(sigue.status, "se cerró pese al rechazo").not.toBe("cerrado");
  });

  it("decir que no corresponde EXIGE un motivo: sin él es «nadie lo miró»", async () => {
    const i = (await (await registrar()).json()) as Incidente;
    const res = await pedir(`/admin/incidents/${i.id}/actions/decide-notification`, SID_PLATAFORMA, {
      method: "POST",
      body: JSON.stringify({ decision: "no_corresponde", reason: "no" }),
    });
    expect(res.status).toBe(400);
    expect((await res.json()).error.message).toMatch(/motivo/i);
  });

  it("decir que se notificó EXIGE la fecha: sin ella no se demuestra nada", async () => {
    const i = (await (await registrar()).json()) as Incidente;
    const res = await pedir(`/admin/incidents/${i.id}/actions/decide-notification`, SID_PLATAFORMA, {
      method: "POST",
      body: JSON.stringify({ decision: "notificada" }),
    });
    expect(res.status).toBe(400);
    expect((await res.json()).error.message).toMatch(/fecha/i);
  });

  it("con la decisión tomada, el incidente SÍ se cierra", async () => {
    // El lado que debe pasar. Sin él, el control podría estar rechazándolo todo.
    const i = (await (await registrar()).json()) as Incidente;
    const decidido = await pedir(
      `/admin/incidents/${i.id}/actions/decide-notification`,
      SID_PLATAFORMA,
      {
        method: "POST",
        body: JSON.stringify({
          decision: "no_corresponde",
          reason: "sin datos personales involucrados, verificado contra el inventario",
        }),
      },
    );
    expect(decidido.status).toBe(200);
    expect(((await decidido.json()) as Incidente).notificationDecision).toBe("no_corresponde");

    const cerrado = await pedir(`/admin/incidents/${i.id}/actions/set-status`, SID_PLATAFORMA, {
      method: "POST",
      body: JSON.stringify({ status: "cerrado", closureNote: "se contuvo y se revisaron los accesos" }),
    });
    expect(cerrado.status).toBe(200);
    expect(((await cerrado.json()) as Incidente).status).toBe("cerrado");
  });

  it("y una decisión inventada no entra", async () => {
    const i = (await (await registrar()).json()) as Incidente;
    const res = await pedir(`/admin/incidents/${i.id}/actions/decide-notification`, SID_PLATAFORMA, {
      method: "POST",
      body: JSON.stringify({ decision: "ya_veremos" }),
    });
    expect(res.status).toBe(400);
  });

  it("una membresía normal no registra incidentes ni los ve", async () => {
    expect((await registrar({}, SID_CUALQUIERA)).status).toBe(403);
    expect((await pedir("/admin/incidents", SID_CUALQUIERA)).status).toBe(403);
  });

  it("los cuatro campos del requisito son obligatorios, y el error dice cuál falta", async () => {
    for (const [campo, esperado] of [
      ["scope", /alcance/i],
      ["impact", /impacto/i],
      ["actions", /acciones/i],
      ["title", /título/i],
    ] as const) {
      const res = await registrar({ [campo]: "corto" });
      expect(res.status, campo).toBe(400);
      const cuerpo = (await res.json()) as { error: { message: string } };
      // Decir «uno de los cuatro campos es muy corto» no sirve para arreglarlo.
      expect(cuerpo.error.message, campo).toMatch(esperado);
    }
  });

  it("una severidad inventada no entra", async () => {
    expect((await registrar({ severity: "apocaliptica" })).status).toBe(400);
  });

  it("la detección no puede ser futura", async () => {
    const manana = new Date(Date.now() + 86_400_000).toISOString();
    const res = await registrar({ detectedAt: manana });
    expect(res.status).toBe(400);
    const cuerpo = (await res.json()) as { error: { message: string } };
    expect(cuerpo.error.message).toMatch(/futura/i);
  });

  it("cerrar sin nota no cierra", async () => {
    const inc = (await (await registrar()).json()) as Incidente;
    const res = await pedir(`/admin/incidents/${inc.id}/actions/set-status`, SID_PLATAFORMA, {
      method: "POST",
      body: JSON.stringify({ status: "cerrado" }),
    });
    expect(res.status).toBe(400);

    const lista = (await (await pedir("/admin/incidents", SID_PLATAFORMA)).json()) as Incidente[];
    expect(lista.find((i) => i.id === inc.id)?.status).toBe("abierto");
  });

  it("EL LADO QUE DEBE PASAR: decidida la notificación, cierra y queda la fecha", async () => {
    const inc = (await (await registrar()).json()) as Incidente;
    // Paso previo desde la 0059: ver `decidirNoCorresponde`.
    expect((await decidirNoCorresponde(inc.id)).status).toBe(200);
    const res = await pedir(`/admin/incidents/${inc.id}/actions/set-status`, SID_PLATAFORMA, {
      method: "POST",
      body: JSON.stringify({
        status: "cerrado",
        closureNote: "clave rotada, sin accesos anomalos en el periodo revisado",
      }),
    });
    expect(res.status, await res.clone().text()).toBe(200);
    const cerrado = (await res.json()) as Incidente;
    expect(cerrado.status).toBe("cerrado");
    expect(cerrado.closedAt).not.toBeNull();
    expect(cerrado.closureNote).toContain("clave rotada");
  });

  it("un incidente cerrado NO se reescribe, y lo impide el motor", async () => {
    const inc = (await (await registrar()).json()) as Incidente;
    // Decidir primero: sin eso no llega a cerrarse y el caso mediría otra cosa.
    await decidirNoCorresponde(inc.id);
    await pedir(`/admin/incidents/${inc.id}/actions/set-status`, SID_PLATAFORMA, {
      method: "POST",
      body: JSON.stringify({ status: "cerrado", closureNote: "contenido y cerrado sin impacto" }),
    });

    // Reabrirlo por la puerta del servicio: lo rechaza el trigger, no una regla
    // de servicio, así que tampoco se puede por otra puerta.
    const res = await pedir(`/admin/incidents/${inc.id}/actions/set-status`, SID_PLATAFORMA, {
      method: "POST",
      body: JSON.stringify({ status: "abierto" }),
    });
    // 409 y no 500: el RAISE del trigger se traduce. Sin traducirlo, una
    // petición mal hecha se contaba como avería del servidor.
    expect(res.status).toBe(409);

    // Y por SQL directo tampoco, ni siquiera desde el rol que migra.
    await expect(
      migrador.query(`UPDATE security_incident SET impact = 'otra cosa' WHERE id = $1`, [inc.id]),
    ).rejects.toThrow(/no se edita/i);
  });
});
