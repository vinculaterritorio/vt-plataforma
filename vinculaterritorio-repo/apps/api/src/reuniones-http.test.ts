/**
 * M09 de punta a punta con PostgreSQL real.
 *
 * Lo que aquí se mide y no se puede medir con un `tx` falso: que el nombre de
 * una persona de OTRA organización no sale por la consulta. `person` no está
 * bajo RLS, así que el recorte lo hace un `CASE WHEN` dentro del SQL; con un
 * doble, ese SQL nunca se ejecuta y el test no probaría nada.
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
const SID_UNACH = "5f000000-0000-4000-8000-00000000a001";
const SID_AGRICOLA = "5f000000-0000-4000-8000-00000000a002";

interface Reunion {
  id: string;
  title: string;
  subjectType: string | null;
}
interface Participante {
  fullName: string | null;
  externalLabel: string | null;
  organizationName: string | null;
  role: string;
}

describe("M09: reuniones por HTTP", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  let proyecto = "";

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: {
        cookie: `vt_sid=${sid}`,
        "content-type": "application/json",
        ...(init.headers ?? {}),
      },
    });

  const crearReunion = async (sid: string, cuerpo: Record<string, unknown>) =>
    pedir("/meetings", sid, { method: "POST", body: JSON.stringify(cuerpo) });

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

    // Todo lo que preparan y limpian estos fixtures es de UnACh: el proyecto, sus
    // reuniones y su co-ejecución. `project_organization` no lleva tenant propio
    // y su política mira al proyecto, así que la fila de Agrícola también entra
    // con el tenant de UnACh puesto.
    migrador = migradorConTenant(ORG_UNACH, URL_MIGRADOR);

    // Un proyecto de UnACh con Agrícola como co-ejecutora: es lo que hace
    // alcanzable a Rodrigo desde una reunión de UnACh.
    const p = (
      await migrador.query(
        `INSERT INTO project (organization_id, created_by, title)
         VALUES ($1, $2, 'Proyecto con reuniones') RETURNING id`,
        [ORG_UNACH, MARIA_VT_IDENTITY],
      )
    ).rows[0] as { id: string };
    proyecto = p.id;
    await migrador.query(
      `INSERT INTO project_organization (project_id, organization_id, role)
       VALUES ($1, $2, 'coejecutora')`,
      [proyecto, ORG_AGRICOLA_LAS_VEGAS],
    );
  });

  afterAll(async () => {
    await migrador.query(`DELETE FROM meeting WHERE organization_id = $1`, [ORG_UNACH]);
    await migrador.query(`DELETE FROM project WHERE id = $1`, [proyecto]);
    await migrador.end();
    await app.close();
    await closePool();
  });

  it("una reunión cuelga de un proyecto visible (RF-001, RF-002)", async () => {
    const res = await crearReunion(SID_UNACH, {
      title: "Kickoff con la cooperativa",
      heldAt: "2026-09-01T15:00:00.000Z",
      subjectType: "project",
      subjectId: proyecto,
    });
    expect(res.status).toBe(201);
    expect(((await res.json()) as Reunion).subjectType).toBe("project");
  });

  it("y de un proyecto que no se ve, no (RF-002)", async () => {
    // El proyecto EXISTE y es de UnACh: desde Agrícola no se ve. Con un uuid
    // inventado el 404 vendría de que no existe y el test no probaría nada.
    const res = await crearReunion(SID_AGRICOLA, {
      title: "Intrusa",
      heldAt: "2026-09-01T15:00:00.000Z",
      subjectType: "project",
      subjectId: proyecto,
    });
    expect(res.status).toBe(404);
  });

  it("RF-003: el nombre de alguien de otra organización NO se resuelve", async () => {
    // Rodrigo es alcanzable —Agrícola co-ejecuta el proyecto— así que se puede
    // ANOTAR que asistió. Lo que no sale es su nombre: `person.full_name` es
    // CL-2 y el sistema no revela nombres que quien pregunta no supiera ya.
    const reunion = (await (
      await crearReunion(SID_UNACH, {
        title: "Con la co-ejecutora",
        heldAt: "2026-09-02T15:00:00.000Z",
        subjectType: "project",
        subjectId: proyecto,
      })
    ).json()) as Reunion;

    const propio = await pedir(`/meetings/${reunion.id}/participants`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ membershipId: MEMBERSHIP_MARIA_UNACH, role: "convoca" }),
    });
    expect(propio.status).toBe(201);

    const ajeno = await pedir(`/meetings/${reunion.id}/participants`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ membershipId: MEMBERSHIP_RODRIGO_AGRICOLA }),
    });
    expect(ajeno.status, "es alcanzable: co-ejecuta el proyecto").toBe(201);

    const lista = (await ajeno.json()) as Participante[];
    const dePropia = lista.find((p) => p.role === "convoca")!;
    const deAjena = lista.find((p) => p.role === "asistente")!;

    expect(dePropia.fullName, "de mi organización, sí").toBeTruthy();
    expect(deAjena.fullName, "de otra organización, no").toBeNull();
    expect(deAjena.organizationName, "pero sí de dónde venía").toBeTruthy();
    expect(JSON.stringify(lista)).not.toMatch(/Rodrigo/i);
  });

  it("una membresía NO alcanzable se rechaza: sería un traductor de uuid a nombre", async () => {
    // Sin proyecto que las relacione, Carla de la UBB no es alcanzable desde una
    // reunión de UnACh.
    const suelta = (
      // `membership` no está bajo RLS: sin tenant, para poder ver una de fuera.
      await migrador.sinTenant<{ id: string }>(
        `SELECT id FROM membership WHERE organization_id NOT IN ($1, $2) LIMIT 1`,
        [ORG_UNACH, ORG_AGRICOLA_LAS_VEGAS],
      )
    ).rows[0] as { id: string } | undefined;
    expect(suelta?.id, "hace falta una membresía de otra organización").toBeTruthy();

    const reunion = (await (
      await crearReunion(SID_UNACH, { title: "Suelta", heldAt: "2026-09-03T15:00:00.000Z" })
    ).json()) as Reunion;

    const res = await pedir(`/meetings/${reunion.id}/participants`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ membershipId: suelta!.id }),
    });
    expect(res.status).toBe(400);
    expect(((await res.json()) as any).error.message).toMatch(/nombre/i);
  });

  it("quien no tiene cuenta se anota por su nombre (RF-003)", async () => {
    const reunion = (await (
      await crearReunion(SID_UNACH, { title: "Con la comunidad", heldAt: "2026-09-04T15:00:00.000Z" })
    ).json()) as Reunion;

    const res = await pedir(`/meetings/${reunion.id}/participants`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        externalLabel: "Presidenta de la cooperativa",
        role: "contraparte",
      }),
    });
    expect(res.status).toBe(201);
    const lista = (await res.json()) as Participante[];
    expect(lista[0]!.externalLabel).toBe("Presidenta de la cooperativa");
    expect(lista[0]!.fullName).toBeNull();
  });

  it("acuerdos: nacen abiertos, se cierran con fecha y no dos veces (RF-004, RF-009)", async () => {
    const reunion = (await (
      await crearReunion(SID_UNACH, { title: "Con acuerdos", heldAt: "2026-09-05T15:00:00.000Z" })
    ).json()) as Reunion;

    const corto = await pedir(`/meetings/${reunion.id}/agreements`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ description: "hablar" }),
    });
    expect(corto.status, "un acuerdo sin enunciar no se puede exigir").toBe(400);

    const res = await pedir(`/meetings/${reunion.id}/agreements`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        description: "La cooperativa entrega el listado de socios antes del 15.",
        dueOn: "2026-09-15",
      }),
    });
    expect(res.status).toBe(201);
    const acuerdo = (await res.json()) as { id: string; status: string; completedAt: string | null };
    expect(acuerdo.status).toBe("abierto");
    expect(acuerdo.completedAt).toBeNull();

    const cierre = await pedir(`/meeting-agreements/${acuerdo.id}/actions/close`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ status: "cumplido" }),
    });
    expect(cierre.status).toBe(200);
    expect(((await cierre.json()) as { completedAt: string }).completedAt).toBeTruthy();

    const otra = await pedir(`/meeting-agreements/${acuerdo.id}/actions/close`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ status: "incumplido" }),
    });
    expect(otra.status).toBe(409);
  });

  it("actas: se emiten versiones, no se reescriben (RF-008)", async () => {
    const reunion = (await (
      await crearReunion(SID_UNACH, { title: "Con actas", heldAt: "2026-09-06T15:00:00.000Z" })
    ).json()) as Reunion;

    const v1 = await pedir(`/meetings/${reunion.id}/minutes`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ content: "Acta de la sesión, versión inicial." }),
    });
    expect(((await v1.json()) as { version: number }).version).toBe(1);

    const v2 = await pedir(`/meetings/${reunion.id}/minutes`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ content: "Acta corregida tras revisión de la contraparte." }),
    });
    expect(((await v2.json()) as { version: number }).version).toBe(2);

    // Las dos siguen ahí: corregir no borra lo anterior.
    const todas = (await (
      await pedir(`/meetings/${reunion.id}/minutes`, SID_UNACH)
    ).json()) as { version: number }[];
    expect(todas.map((m) => m.version)).toEqual([2, 1]);

    // Y la base tampoco deja reescribirla, aunque el servicio quisiera.
    //
    // Esto se comprobaba con `SET ROLE vt_app_runtime; UPDATE ...` desde el
    // migrador, y sobre una base como manda ADR-043 eso ya no mide nada: a
    // vt_migrator se le concede vt_app_runtime con INHERIT FALSE y SET FALSE,
    // así que el SET ROLE se rechaza ANTES del UPDATE y el error que sale es
    // «permission denied to set role», que también casaba con el regex. Verde
    // sin haber tocado meeting_minutes. Se mira el permiso directamente, y por
    // los dos lados: lo que el append-only concede y lo que niega.
    const permisos = (
      await migrador.sinTenant<{
        selecciona: boolean;
        inserta: boolean;
        actualiza: boolean;
        borra: boolean;
      }>(
        `SELECT has_table_privilege('vt_app_runtime', 'meeting_minutes', 'SELECT') AS selecciona,
                has_table_privilege('vt_app_runtime', 'meeting_minutes', 'INSERT') AS inserta,
                has_table_privilege('vt_app_runtime', 'meeting_minutes', 'UPDATE') AS actualiza,
                has_table_privilege('vt_app_runtime', 'meeting_minutes', 'DELETE') AS borra`,
      )
    ).rows[0]!;
    expect(permisos.selecciona, "un acta se lee").toBe(true);
    expect(permisos.inserta, "y se emite otra versión").toBe(true);
    expect(permisos.actualiza, "meeting_minutes no tiene UPDATE concedido").toBe(false);
    expect(permisos.borra, "ni DELETE: un acta no se retira").toBe(false);
  });

  it("la reunión de otra organización no se ve (RLS)", async () => {
    const res = await pedir("/meetings", SID_AGRICOLA);
    expect(res.status).toBe(200);
    const filas = (await res.json()) as Reunion[];
    expect(filas.every((m) => m.title !== "Kickoff con la cooperativa")).toBe(true);
  });
});
