/**
 * M06 de punta a punta con PostgreSQL real.
 *
 * Lo que aquí se mide y no se puede medir con un doble: que un convenio aparece
 * como **vencido sin que nadie haya ejecutado nada**. Su `status` guardado sigue
 * diciendo `vigente`; lo que cambió es la fecha de hoy. Ése es todo el diseño de
 * RF-006, y sólo se ve comparando los dos campos en la misma respuesta.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import {
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  ORG_UNACH,
  ORG_AGRICOLA_LAS_VEGAS,
} from "./mocks/mock-corpus";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID_UNACH = "5f000000-0000-4000-8000-00000000b001";
const SID_AGRICOLA = "5f000000-0000-4000-8000-00000000b002";
const MOTIVO = "Termino anticipado por acuerdo de las partes.";

interface Convenio {
  id: string;
  title: string;
  status: string;
  effectiveStatus: string;
  validUntil: string | null;
}

/** Una fecha desplazada desde hoy, en formato de día. */
const enDias = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

describe("M06: convenios por HTTP", () => {
  let app: INestApplication;
  let baseUrl: string;
  // Con el tenant puesto: vt_migrator es dueño de las tablas, pero `agreement`,
  // `agreement_project` y `project` declaran FORCE ROW LEVEL SECURITY (ADR-043),
  // así que la política le aplica igual. Sin esto el INSERT del proyecto es
  // rechazado y los DELETE de limpieza no alcanzan ninguna fila.
  let migrador: MigradorConTenant;
  let proyectoUnach = "";

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: {
        cookie: `vt_sid=${sid}`,
        "content-type": "application/json",
        ...(init.headers ?? {}),
      },
    });

  const crear = async (sid: string, cuerpo: Record<string, unknown>) =>
    pedir("/agreements", sid, { method: "POST", body: JSON.stringify(cuerpo) });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await app.listen(0);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_UNACH, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
    });
    await svc.registerFixture(SID_AGRICOLA, {
      identityId: RODRIGO_VT_IDENTITY,
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
    });

    // Casi todos los datos de este archivo son de UnACh; el único convenio de
    // Agrícola se limpia con `.comoOrg()` en su propio test.
    migrador = migradorConTenant(ORG_UNACH, URL_MIGRADOR);
    const p = (
      await migrador.query(
        `INSERT INTO project (organization_id, created_by, title)
         VALUES ($1, $2, 'Proyecto amparado') RETURNING id`,
        [ORG_UNACH, MARIA_VT_IDENTITY],
      )
    ).rows[0] as { id: string };
    proyectoUnach = p.id;
  });

  afterAll(async () => {
    await migrador.query(`DELETE FROM agreement WHERE organization_id = $1`, [ORG_UNACH]);
    const proyectoBorrado = await migrador.query(`DELETE FROM project WHERE id = $1`, [
      proyectoUnach,
    ]);
    // Un DELETE que no alcanza ninguna fila no da error: sin esto, un tenant
    // equivocado dejaría la limpieza en silencio y la basura en la base.
    expect(proyectoBorrado.rowCount, "la limpieza tiene que alcanzar el proyecto").toBe(1);
    await migrador.end();
    await app.close();
    await closePool();
  });

  it("nace en borrador: registrar no es firmar (RF-001)", async () => {
    const res = await crear(SID_UNACH, { title: "Convenio marco con la cooperativa" });
    expect(res.status).toBe(201);
    const c = (await res.json()) as Convenio;
    expect(c.status).toBe("borrador");
    expect(c.effectiveStatus).toBe("borrador");
  });

  it("no se activa sin fechas, y con ellas queda vigente (RF-003)", async () => {
    const c = (await (await crear(SID_UNACH, { title: "Con fechas" })).json()) as Convenio;

    const sinFechas = await pedir(`/agreements/${c.id}/actions/activate`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({}),
    });
    expect(sinFechas.status).toBe(400);

    const conFechas = await pedir(`/agreements/${c.id}/actions/activate`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ validFrom: enDias(-30), validUntil: enDias(300) }),
    });
    expect(conFechas.status).toBe(200);
    const activo = (await conFechas.json()) as Convenio;
    expect(activo.status).toBe("vigente");
    expect(activo.effectiveStatus).toBe("vigente");
  });

  it("VENCIDO aparece solo, sin que nadie ejecute nada (RF-006)", async () => {
    // Es el diseño entero del módulo en una aserción: el `status` guardado sigue
    // diciendo `vigente`; lo que cambió es la fecha de hoy.
    const c = (await (await crear(SID_UNACH, { title: "Caducado" })).json()) as Convenio;
    await pedir(`/agreements/${c.id}/actions/activate`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ validFrom: enDias(-400), validUntil: enDias(-10) }),
    });

    const lista = (await (await pedir("/agreements", SID_UNACH)).json()) as Convenio[];
    const caducado = lista.find((x) => x.id === c.id)!;
    expect(caducado.status, "lo guardado no cambia").toBe("vigente");
    expect(caducado.effectiveStatus, "lo que es hoy, sí").toBe("vencido");

    // Y la base sigue sin admitir que se guarde: el CHECK lo impide.
    await expect(
      migrador.query(`UPDATE agreement SET status = 'vencido' WHERE id = $1`, [c.id]),
      "vencido no es un estado guardable",
    ).rejects.toThrow(/agreement_status_check|check constraint/i);
  });

  it("uno que empieza mañana no está vigente todavía", async () => {
    const c = (await (await crear(SID_UNACH, { title: "Futuro" })).json()) as Convenio;
    await pedir(`/agreements/${c.id}/actions/activate`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ validFrom: enDias(10), validUntil: enDias(400) }),
    });
    const lista = (await (await pedir("/agreements", SID_UNACH)).json()) as Convenio[];
    expect(lista.find((x) => x.id === c.id)!.effectiveStatus).toBe("por_comenzar");
  });

  it("terminar manda sobre las fechas y exige motivo", async () => {
    const c = (await (await crear(SID_UNACH, { title: "Para terminar" })).json()) as Convenio;
    await pedir(`/agreements/${c.id}/actions/activate`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ validFrom: enDias(-10), validUntil: enDias(300) }),
    });

    const corto = await pedir(`/agreements/${c.id}/actions/terminate`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ reason: "corto" }),
    });
    expect(corto.status).toBe(400);

    const bien = await pedir(`/agreements/${c.id}/actions/terminate`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ reason: MOTIVO }),
    });
    expect(bien.status).toBe(200);
    const terminado = (await bien.json()) as Convenio;
    // Su ventana llega hasta dentro de 300 días y aun así NO está vigente.
    expect(terminado.effectiveStatus).toBe("terminado");

    expect(
      (
        await pedir(`/agreements/${c.id}/actions/terminate`, SID_UNACH, {
          method: "POST",
          body: JSON.stringify({ reason: MOTIVO }),
        })
      ).status,
    ).toBe(409);
  });

  it("los que vencen pronto se listan; los lejanos no (RF-007)", async () => {
    const pronto = (await (await crear(SID_UNACH, { title: "Vence pronto" })).json()) as Convenio;
    await pedir(`/agreements/${pronto.id}/actions/activate`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ validFrom: enDias(-10), validUntil: enDias(20) }),
    });
    const lejos = (await (await crear(SID_UNACH, { title: "Vence lejos" })).json()) as Convenio;
    await pedir(`/agreements/${lejos.id}/actions/activate`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ validFrom: enDias(-10), validUntil: enDias(500) }),
    });

    const avisos = (await (
      await pedir("/agreements/expiring?days=60", SID_UNACH)
    ).json()) as Convenio[];
    const ids = avisos.map((a) => a.id);
    expect(ids).toContain(pronto.id);
    expect(ids, "500 días no es «pronto»").not.toContain(lejos.id);
  });

  it("un proyecto que no se ve no se relaciona (RF-005)", async () => {
    // El proyecto EXISTE y es de UnACh; desde Agrícola no se ve. Con un uuid
    // inventado el 404 vendría de que no existe.
    const c = (await (await crear(SID_AGRICOLA, { title: "De Agrícola" })).json()) as Convenio;
    const res = await pedir(`/agreements/${c.id}/projects`, SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({ projectId: proyectoUnach }),
    });
    expect(res.status, "la clave foránea lo aceptaría").toBe(404);
    // Este convenio es de Agrícola, no de UnACh: con el tenant por defecto el
    // DELETE no alcanzaría ninguna fila y la limpieza sería un no-op silencioso.
    const borrado = await migrador.comoOrg(
      ORG_AGRICOLA_LAS_VEGAS,
      `DELETE FROM agreement WHERE id = $1`,
      [c.id],
    );
    expect(borrado.rowCount, "la limpieza tiene que alcanzar su fila").toBe(1);
  });

  it("con los dos visibles se relaciona, y se puede desligar", async () => {
    const c = (await (await crear(SID_UNACH, { title: "Con proyecto" })).json()) as Convenio;
    expect(
      (
        await pedir(`/agreements/${c.id}/projects`, SID_UNACH, {
          method: "POST",
          body: JSON.stringify({ projectId: proyectoUnach }),
        })
      ).status,
    ).toBe(201);

    const fila = await migrador.query(
      `SELECT 1 FROM agreement_project WHERE agreement_id = $1 AND project_id = $2`,
      [c.id, proyectoUnach],
    );
    expect(fila.rowCount).toBe(1);

    expect(
      (await pedir(`/agreements/${c.id}/projects/${proyectoUnach}`, SID_UNACH, { method: "DELETE" }))
        .status,
    ).toBe(200);
  });

  it("las partes se listan con su nombre (RF-002)", async () => {
    const c = (await (await crear(SID_UNACH, { title: "Con partes" })).json()) as Convenio;
    const res = await pedir(`/agreements/${c.id}/organizations`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ organizationId: ORG_AGRICOLA_LAS_VEGAS, role: "firmante" }),
    });
    expect(res.status).toBe(201);
    const partes = (await res.json()) as { organizationName: string }[];
    expect(partes[0]!.organizationName, "un uuid no lo lee nadie").toBeTruthy();
  });

  it("el convenio de otra organización no se ve (RLS)", async () => {
    const lista = (await (await pedir("/agreements", SID_AGRICOLA)).json()) as Convenio[];
    expect(lista.every((c) => c.title !== "Convenio marco con la cooperativa")).toBe(true);
  });
});
