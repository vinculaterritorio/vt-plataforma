/**
 * La FORMA de una fila en siete listados que la suite sólo veía vacíos (#312).
 *
 * El 02-10-2026 el contador de `contrato-cobertura-de-respuestas.test.ts` daba
 * 190 de 211 operaciones con su 2xx validado, y de las 21 que faltaban siete
 * estaban «sólo con listado vacío»: alguna suite las llamaba y recibía `[]`,
 * que cumple cualquier esquema de lista sin ejercitar el de sus ítems. Aquí
 * van las de convenios, proyectos, formación y unidades, y la lectura de
 * participantes de una reunión, que ninguna suite pedía con éxito.
 *
 * Cada prueba crea lo suyo por el API, lo lee con al menos una fila y lo borra
 * al final por identificador: no depende de lo que haya en la base ni deja
 * nada que otra prueba pueda encontrarse.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { escucharEnLoopback } from "./pruebas/escuchar";
import { exigir2xxConFilas } from "./pruebas/contrato-2xx";
import {
  MARIA_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  ORG_UNACH,
  ORG_AGRICOLA_LAS_VEGAS,
  ORG_UBB,
} from "./mocks/mock-corpus";

const SID_UNACH = "5f000000-0000-4000-8000-000000312a01";
/** Para que una corrida que murió a medias no choque con la siguiente por nombre. */
const MARCA = `c2xx-${Date.now().toString(36)}`;

interface Parte {
  organizationId: string;
  organizationName: string;
  role: string;
}

describe("#312 · contrato: 2xx con filas en convenios, proyectos, reuniones, formación y unidades", () => {
  let app: INestApplication;
  let baseUrl: string;
  // Todo lo que se crea aquí es de UnACh, y sus tablas llevan FORCE ROW LEVEL
  // SECURITY: la limpieza va con ese inquilino o no alcanza ninguna fila.
  let migrador: MigradorConTenant;
  /** Lo creado, en el orden en que hay que borrarlo. */
  const creados: { tabla: string; id: string }[] = [];

  const pedir = (ruta: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: {
        cookie: `vt_sid=${SID_UNACH}`,
        "content-type": "application/json",
        ...(init.headers ?? {}),
      },
    });
  const enviar = (ruta: string, cuerpo: unknown) =>
    pedir(ruta, { method: "POST", body: JSON.stringify(cuerpo) });

  /** Da de alta por el API y apunta la fila para la limpieza. */
  const crear = async (tabla: string, ruta: string, cuerpo: unknown): Promise<string> => {
    const res = await enviar(ruta, cuerpo);
    expect(res.status, `POST ${ruta}: ${await res.clone().text()}`).toBe(201);
    const { id } = (await res.json()) as { id: string };
    creados.unshift({ tabla, id });
    return id;
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    baseUrl = await escucharEnLoopback(app);

    await app.get(SessionService).registerFixture(SID_UNACH, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
    });
    migrador = migradorConTenant(ORG_UNACH);
  });

  afterAll(async () => {
    try {
      // Hitos, entregables, partes y participantes caen por CASCADE con su
      // padre. Se cuenta lo borrado: bajo FORCE RLS un DELETE con el inquilino
      // equivocado no da error, borra cero filas y deja la basura dentro.
      let borradas = 0;
      for (const { tabla, id } of creados) {
        // `tabla` sale de los literales de este fichero, no de una entrada.
        const r = await migrador.query(`DELETE FROM ${tabla} WHERE id = $1`, [id]);
        borradas += r.rowCount ?? 0;
      }
      expect(borradas, "la limpieza tiene que alcanzar cada fila que se creó").toBe(creados.length);
    } finally {
      await migrador.end();
      await app.close();
      await closePool();
    }
  });

  it("convenios: las partes se leen con filas, y desligar una devuelve las que quedan", async () => {
    const convenio = await crear("agreement", "/agreements", { title: `Convenio ${MARCA}` });
    for (const [organizationId, role] of [
      [ORG_AGRICOLA_LAS_VEGAS, "firmante"],
      [ORG_UBB, "adherente"],
    ] as const) {
      const alta = await enviar(`/agreements/${convenio}/organizations`, { organizationId, role });
      expect(alta.status, await alta.clone().text()).toBe(201);
    }

    const partes = await exigir2xxConFilas<Parte[]>(
      "GET",
      "/agreements/{id}/organizations",
      await pedir(`/agreements/${convenio}/organizations`),
      200,
    );
    expect(partes.map((p) => p.organizationId).sort()).toEqual(
      [ORG_AGRICOLA_LAS_VEGAS, ORG_UBB].sort(),
    );

    // Con DOS partes, quitar una deja otra: la respuesta trae una fila que
    // validar. Con una sola —lo que hacía la suite— devolvía `[]`.
    const quedan = await exigir2xxConFilas<Parte[]>(
      "DELETE",
      "/agreements/{id}/organizations/{organizationId}",
      await pedir(`/agreements/${convenio}/organizations/${ORG_UBB}`, { method: "DELETE" }),
      200,
    );
    expect(quedan.map((p) => p.organizationId)).toEqual([ORG_AGRICOLA_LAS_VEGAS]);
    expect(quedan[0]!.role).toBe("firmante");
  });

  it("proyectos: hitos y entregables se leen con filas", async () => {
    const proyecto = await crear("project", "/projects", { title: `Proyecto ${MARCA}` });
    const hito = await enviar(`/projects/${proyecto}/milestones`, {
      title: "Primer hito",
      plannedOn: "2026-12-01",
    });
    expect(hito.status, await hito.clone().text()).toBe(201);
    const entregable = await enviar(`/projects/${proyecto}/deliverables`, {
      title: "Informe de avance",
    });
    expect(entregable.status, await entregable.clone().text()).toBe(201);

    const hitos = await exigir2xxConFilas<{ title: string; plannedOn: string }[]>(
      "GET",
      "/projects/{id}/milestones",
      await pedir(`/projects/${proyecto}/milestones`),
      200,
    );
    expect(hitos).toHaveLength(1);
    expect(hitos[0]!.plannedOn, "una fecha de calendario sale como día, sin hora").toBe(
      "2026-12-01",
    );

    const entregables = await exigir2xxConFilas<{ title: string; status: string }[]>(
      "GET",
      "/projects/{id}/deliverables",
      await pedir(`/projects/${proyecto}/deliverables`),
      200,
    );
    expect(entregables).toHaveLength(1);
    expect(entregables[0]!.title).toBe("Informe de avance");
  });

  it("reuniones: los participantes se leen con filas", async () => {
    const reunion = await crear("meeting", "/meetings", {
      title: `Reunión ${MARCA}`,
      heldAt: "2026-09-03T15:00:00.000Z",
    });
    const alta = await enviar(`/meetings/${reunion}/participants`, {
      membershipId: MEMBERSHIP_MARIA_UNACH,
      role: "convoca",
    });
    expect(alta.status, await alta.clone().text()).toBe(201);
    const invitada = await enviar(`/meetings/${reunion}/participants`, {
      externalLabel: "Representante de la cooperativa",
      role: "invitado",
    });
    expect(invitada.status, await invitada.clone().text()).toBe(201);

    const participantes = await exigir2xxConFilas<
      { role: string; fullName: string | null; externalLabel: string | null }[]
    >("GET", "/meetings/{id}/participants", await pedir(`/meetings/${reunion}/participants`), 200);
    expect(participantes.map((p) => p.role).sort()).toEqual(["convoca", "invitado"]);
    // Las dos formas de identificar a alguien, cada una con su campo.
    expect(participantes.find((p) => p.role === "convoca")!.fullName).toBeTruthy();
    expect(participantes.find((p) => p.role === "invitado")!.externalLabel).toBe(
      "Representante de la cooperativa",
    );
  });

  it("formación: los grupos de brechas se leen con filas", async () => {
    const grupo = await crear("training_gap_cluster", "/training/clusters", {
      title: `Grupo ${MARCA}`,
      rationale: "Brechas que comparten la misma cadena de frío.",
    });
    const grupos = await exigir2xxConFilas<{ id: string; members: number }[]>(
      "GET",
      "/training/clusters",
      await pedir("/training/clusters"),
      200,
    );
    const elMio = grupos.find((g) => g.id === grupo);
    expect(elMio, "el grupo recién creado tiene que estar en el listado").toBeTruthy();
    expect(elMio!.members, "un grupo nace sin brechas dentro").toBe(0);
  });

  it("unidades: la estructura se lee con filas, raíz e hija", async () => {
    const raiz = await crear("unit", "/units", { name: `Facultad ${MARCA}` });
    const hija = await crear("unit", "/units", { name: `Escuela ${MARCA}`, parentId: raiz });

    const unidades = await exigir2xxConFilas<
      { id: string; parentId: string | null; depth: number; status: string }[]
    >("GET", "/units", await pedir("/units"), 200);
    const laRaiz = unidades.find((u) => u.id === raiz);
    const laHija = unidades.find((u) => u.id === hija);
    expect(laRaiz?.parentId, "la raíz no cuelga de nadie").toBeNull();
    expect(laHija?.parentId).toBe(raiz);
    // La profundidad la calcula un disparador: la hija está un nivel más abajo.
    expect(laHija!.depth).toBe(laRaiz!.depth + 1);
  });
});
