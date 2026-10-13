/**
 * M03 — el ciclo del desafío por HTTP, con PostgreSQL real.
 *
 * El archivo hermano `m03-ciclo-del-desafio-motor.test.ts` mide las reglas
 * contra el motor. Éste mide lo que el motor NO puede hacer por sí solo y que
 * es donde se pierden los requisitos aunque la base esté bien:
 *
 *   · que exista una PUERTA para cada acto —RF-003 llevaba una función sin
 *     llamadores desde VS-01—,
 *   · que el error del motor llegue al cliente como un mensaje legible y con el
 *     código correcto, y no como un 500 con SQL dentro,
 *   · que quien no es de la organización reciba el MISMO 404 que si el desafío
 *     no existiera, también en las rutas nuevas, y
 *   · que el historial quede escrito y legible (RF-010).
 *
 * Hace falta una SEGUNDA identidad en UnACh porque el motor prohíbe que quien
 * creó el desafío lo declare admisible, y en el corpus las dos membresías de
 * UnACh son de la misma persona. Se crea aquí y se limpia al final.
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
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  RODRIGO_VT_IDENTITY,
  ORG_UNACH,
  ORG_AGRICOLA_LAS_VEGAS,
  CARLA_VT_IDENTITY,
  MEMBERSHIP_CARLA_UBB,
  ORG_UBB,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

const SID_MARIA = "c3600000-0000-4000-8000-00000000b001";
const SID_REVISOR = "c3600000-0000-4000-8000-00000000b002";
const SID_RODRIGO = "c3600000-0000-4000-8000-00000000b003";
/**
 * Carla es gestor_institucional en la UBB: de fuera, como Rodrigo, pero con un
 * rol que SÍ puede revisar. Hace falta para medir el 404 de la revisión sin que
 * la respuesta la decida el rol (ver «lo ajeno responde igual que lo
 * inexistente»).
 */
const SID_CARLA = "c3600000-0000-4000-8000-00000000b004";

const MARCA = `m03http-${Date.now().toString(36)}`;
const MOTIVO = "la empresa retiró el encargo por cambio de temporada";
const ANTECEDENTES = "falta el volumen anual y quién es la contraparte técnica";

interface Desafio {
  id: string;
  title: string;
  objective: string | null;
  scope: string | null;
  status: string;
  visibility: string;
  priority: string | null;
  infoRequest: string | null;
  reviewedAt: string | null;
  sentToMatchingAt: string | null;
  closedAt: string | null;
  closureReason: string | null;
}

interface Etiqueta {
  taxonomyId: string;
  code: string;
  label: string;
}

interface Envelope {
  error?: { code?: string; message?: string };
}

describe("M03: el ciclo del desafío por HTTP", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  let revisor: string;
  let membresiaRevisor: string;
  let persona: string;
  let nodo: string;
  let otroNodo: string;

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json", ...(init.headers ?? {}) },
    });

  const json = async <T>(res: Response) => (await res.json()) as T;

  /** Crea un desafío por la puerta de RF-003 y devuelve la respuesta ya leída. */
  const crear = async (over: Record<string, unknown> = {}) => {
    const res = await pedir("/challenges", SID_MARIA, {
      method: "POST",
      body: JSON.stringify({
        title: `${MARCA} desafío`,
        objective: "reducir pérdidas post-cosecha",
        scope: "packing de Chillán, temporada 2027",
        ...over,
      }),
    });
    expect(res.status, "el fixture tiene que poder crear su desafío").toBe(201);
    return json<Desafio>(res);
  };

  const accion = (id: string, nombre: string, cuerpo?: unknown, sid = SID_MARIA) =>
    pedir(`/challenges/${id}/actions/${nombre}`, sid, {
      method: "POST",
      body: JSON.stringify(cuerpo ?? {}),
    });

  /** El camino feliz hasta `admissible`, revisado por la segunda identidad. */
  const hastaAdmisible = async () => {
    const d = await crear();
    expect((await accion(d.id, "submit")).status).toBe(200);
    const res = await accion(d.id, "review", { outcome: "admisible" }, SID_REVISOR);
    expect(res.status, await res.text()).toBe(200);
    return d;
  };

  beforeAll(async () => {
    migrador = migradorConTenant(ORG_UNACH, URL_MIGRADOR);

    // La segunda persona de UnACh. `person`, `vt_identity` y `membership` no
    // llevan RLS (son de identidad, no de tenant), así que van sin contexto.
    persona = (
      await migrador.sinTenant<{ id: string }>(
        `INSERT INTO person (full_name) VALUES ($1) RETURNING id`,
        [`${MARCA} Revisora`],
      )
    ).rows[0]!.id;
    revisor = (
      await migrador.sinTenant<{ id: string }>(
        `INSERT INTO vt_identity (person_id) VALUES ($1) RETURNING id`,
        [persona],
      )
    ).rows[0]!.id;
    // comoOrg y no sinTenant: desde 0073 (#254) membership se escribe con el
    // inquilino de su organización, también para vt_migrator.
    membresiaRevisor = (
      await migrador.comoOrg<{ id: string }>(
        ORG_UNACH,
        `INSERT INTO membership (vt_identity_id, organization_id, role)
         VALUES ($1, $2, 'gestor_institucional') RETURNING id`,
        [revisor, ORG_UNACH],
      )
    ).rows[0]!.id;

    nodo = (
      await migrador.sinTenant<{ id: string }>(
        `INSERT INTO capability_taxonomy (code, label) VALUES ($1, $2) RETURNING id`,
        [`${MARCA}-agro`, "Agroindustria"],
      )
    ).rows[0]!.id;
    otroNodo = (
      await migrador.sinTenant<{ id: string }>(
        `INSERT INTO capability_taxonomy (code, label) VALUES ($1, $2) RETURNING id`,
        [`${MARCA}-logistica`, "Logística"],
      )
    ).rows[0]!.id;

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_MARIA, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
      role: "gestor_institucional",
    });
    await svc.registerFixture(SID_REVISOR, {
      identityId: revisor,
      displayName: `${MARCA} Revisora`,
      organizationId: ORG_UNACH,
      membershipId: membresiaRevisor,
      role: "gestor_institucional",
    });
    await svc.registerFixture(SID_CARLA, {
      identityId: CARLA_VT_IDENTITY,
      displayName: "Carla Muñoz",
      organizationId: ORG_UBB,
      membershipId: MEMBERSHIP_CARLA_UBB,
      role: "gestor_institucional",
    });
    await svc.registerFixture(SID_RODRIGO, {
      identityId: RODRIGO_VT_IDENTITY,
      displayName: "Rodrigo Pérez",
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });
  });

  afterAll(async () => {
    // Los desafíos se borran y el CASCADE se lleva sus clasificaciones; el
    // disparador de RF-006 impide quitárselas a los cerrados por la vía directa.
    await migrador.query(`DELETE FROM audit_event WHERE organization_id = $1 AND actor_identity = $2`, [
      ORG_UNACH,
      revisor,
    ]);
    await migrador.query(`DELETE FROM challenge WHERE title LIKE $1`, [`${MARCA}%`]);
    await migrador.query(`DELETE FROM audit_event WHERE organization_id = $1 AND subject_type = 'challenge'
                            AND subject_id NOT IN (SELECT id FROM challenge)`, [ORG_UNACH]);
    await migrador.sinTenant(`DELETE FROM vt_session WHERE vt_identity_id = $1`, [revisor]);
    await migrador.comoOrg(ORG_UNACH, `DELETE FROM membership WHERE id = $1`, [membresiaRevisor]);
    await migrador.sinTenant(`DELETE FROM vt_identity WHERE id = $1`, [revisor]);
    await migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [persona]);
    await migrador.sinTenant(`DELETE FROM capability_taxonomy WHERE code LIKE $1`, [`${MARCA}%`]);
    await migrador.end();
    await app.close();
    await closePool();
  });

  // ------------------------------------------------------------------ RF-003
  describe("RF-003 · creación directa de desafío", () => {
    it("POST /challenges crea, y nace borrador y privado", async () => {
      const d = await crear();
      expect(d).toMatchObject({ status: "draft", visibility: "private", priority: null });
    });

    it("el desafío recién creado aparece en el listado de su organización", async () => {
      const d = await crear();
      const lista = await json<Desafio[]>(await pedir("/challenges", SID_MARIA));
      expect(lista.map((x) => x.id)).toContain(d.id);
    });

    it("sin título no se crea", async () => {
      const res = await pedir("/challenges", SID_MARIA, {
        method: "POST",
        body: JSON.stringify({ objective: "algo" }),
      });
      expect(res.status).toBe(400);
      expect((await json<Envelope>(res)).error?.code).toBe("VT_VALIDATION_FAILED");
    });

    it("y no lo ve la otra organización", async () => {
      const d = await crear();
      expect((await pedir(`/challenges/${d.id}`, SID_RODRIGO)).status).toBe(404);
    });
  });

  // ------------------------------------------- el camino completo, de punta a punta
  describe("el camino completo", () => {
    it("borrador → revisión → admisible → matching → cerrado", async () => {
      const d = await crear();

      const enviado = await json<Desafio>(await accion(d.id, "submit"));
      expect(enviado.status).toBe("submitted");

      const admisible = await json<Desafio>(
        await accion(d.id, "review", { outcome: "admisible" }, SID_REVISOR),
      );
      expect(admisible.status).toBe("admissible");
      expect(admisible.reviewedAt).not.toBeNull();
      // Todavía privado: admisible no es publicado.
      expect(admisible.visibility).toBe("private");

      const publicado = await json<Desafio>(await accion(d.id, "send-to-matching"));
      expect(publicado).toMatchObject({ status: "published", visibility: "ecosystem" });
      expect(publicado.sentToMatchingAt).not.toBeNull();

      const cerrado = await json<Desafio>(await accion(d.id, "close", { reason: MOTIVO }));
      expect(cerrado).toMatchObject({ status: "closed", closureReason: MOTIVO });
      // El cierre no re-oculta lo que ya estaba en el ecosistema.
      expect(cerrado.visibility).toBe("ecosystem");
    });

    it("el desafío cerrado ya no se edita, y lo dice sin SQL dentro", async () => {
      const d = await crear();
      await accion(d.id, "close", { reason: MOTIVO });
      const res = await pedir(`/challenges/${d.id}`, SID_MARIA, {
        method: "PATCH",
        body: JSON.stringify({ title: `${MARCA} otro título` }),
      });
      expect(res.status).toBe(409);
      const cuerpo = await json<Envelope>(res);
      expect(cuerpo.error?.code).toBe("VT_CONFLICT");
      expect(cuerpo.error?.message).not.toMatch(/violates|constraint|UPDATE|relation/i);
    });
  });

  // ------------------------------------------------------------------ RF-004
  describe("RF-004 · revisión de admisibilidad", () => {
    it("quien creó el desafío NO puede declararlo admisible, y el mensaje lo explica", async () => {
      const d = await crear();
      await accion(d.id, "submit");
      const res = await accion(d.id, "review", { outcome: "admisible" }, SID_MARIA);
      // #350 (concilio del 13-10-2026): 403, no 400. El cuerpo enviado es
      // válido; lo que no puede es decidir ella. Lo comprueba el servicio antes
      // de escribir, y el CHECK de la 0036 queda de segunda barrera.
      expect(res.status).toBe(403);
      const cuerpo = await json<Envelope>(res);
      expect(cuerpo.error?.code).toBe("VT_AUTH_FORBIDDEN");
      expect(cuerpo.error?.message).toMatch(/^Quien registró la necesidad o el desafío no decide su admisibilidad./);
      expect(cuerpo.error?.message).toMatch(/otra persona/);
      expect(cuerpo.error?.message).not.toMatch(/constraint|violates/i);
    });

    /*
     * H4 del CONTRA de #350. La prueba de arriba y las de
     * `m03-autorrevision-de-admisibilidad-http` medían a la autora como
     * Secretaría Técnica (desafío AJENO) y, en su propia organización, sólo
     * «admisible» —que además cubre el CHECK de la 0036—. Con la comprobación
     * movida dentro de `if (ajeno)` la suite seguía en verde, y la autora con
     * rol que revisa en SU organización cerraba su desafío como inadmisible.
     * Aquí María es gestora institucional de la UnACh y el desafío es suyo.
     */
    it.each(["admisible", "antecedentes", "inadmisible"])(
      "la autora con rol que revisa en SU PROPIA organización no decide «%s»: 403 y la fila sigue en revisión",
      async (outcome) => {
        const d = await crear();
        expect((await accion(d.id, "submit")).status).toBe(200);
        const res = await accion(d.id, "review", { outcome, note: ANTECEDENTES }, SID_MARIA);
        expect(res.status, await res.clone().text()).toBe(403);
        expect((await json<Envelope>(res)).error?.code).toBe("VT_AUTH_FORBIDDEN");

        const fila = (
          await migrador.query<{
            status: string;
            reviewed_by: string | null;
            closed_by: string | null;
            closure_reason: string | null;
            info_request: string | null;
          }>(`SELECT status, reviewed_by, closed_by, closure_reason, info_request FROM challenge WHERE id = $1`, [
            d.id,
          ])
        ).rows[0]!;
        expect(fila).toEqual({
          status: "submitted",
          reviewed_by: null,
          closed_by: null,
          closure_reason: null,
          info_request: null,
        });
        const decisiones = await migrador.query(
          `SELECT 1 FROM audit_event WHERE subject_id = $1
              AND event_type IN ('ChallengeAdmitted', 'ChallengeInfoRequested', 'ChallengeRejected')`,
          [d.id],
        );
        expect(decisiones.rowCount).toBe(0);
      },
    );

    it("otra persona de la misma organización sí", async () => {
      const d = await hastaAdmisible();
      const leido = await json<Desafio>(await pedir(`/challenges/${d.id}`, SID_MARIA));
      expect(leido.status).toBe("admissible");
    });

    it("no se revisa un borrador que nadie ha enviado", async () => {
      const d = await crear();
      const res = await accion(d.id, "review", { outcome: "admisible" }, SID_REVISOR);
      expect(res.status).toBe(409);
      expect((await json<Envelope>(res)).error?.message).toMatch(/no pasa de «draft» a «admissible»/);
    });

    it("un resultado inventado no entra", async () => {
      const d = await crear();
      await accion(d.id, "submit");
      const res = await accion(d.id, "review", { outcome: "casi" }, SID_REVISOR);
      expect(res.status).toBe(400);
    });

    it("«inadmisible» cierra con su motivo", async () => {
      const d = await crear();
      await accion(d.id, "submit");
      const fila = await json<Desafio>(
        await accion(d.id, "review", { outcome: "inadmisible", note: MOTIVO }, SID_REVISOR),
      );
      expect(fila).toMatchObject({ status: "closed", closureReason: MOTIVO, visibility: "private" });
    });

    it("«inadmisible» sin motivo NO cierra", async () => {
      const d = await crear();
      await accion(d.id, "submit");
      const res = await accion(d.id, "review", { outcome: "inadmisible" }, SID_REVISOR);
      expect(res.status).toBe(400);
      expect((await json<Desafio>(await pedir(`/challenges/${d.id}`, SID_MARIA))).status).toBe(
        "submitted",
      );
    });
  });

  // ------------------------------------------------------------------ RF-005
  describe("RF-005 · solicitar antecedentes", () => {
    it("devuelve el desafío a borrador con la lista de lo que falta", async () => {
      const d = await crear();
      await accion(d.id, "submit");
      const fila = await json<Desafio>(
        await accion(d.id, "review", { outcome: "antecedentes", note: ANTECEDENTES }, SID_REVISOR),
      );
      expect(fila).toMatchObject({ status: "draft", infoRequest: ANTECEDENTES });
    });

    it("y así vuelve a ser editable: es el punto de pedirlos", async () => {
      const d = await crear();
      await accion(d.id, "submit");
      await accion(d.id, "review", { outcome: "antecedentes", note: ANTECEDENTES }, SID_REVISOR);
      const res = await pedir(`/challenges/${d.id}`, SID_MARIA, {
        method: "PATCH",
        body: JSON.stringify({ scope: "packing de Chillán, 12.000 t/año, contraparte: Ing. Soto" }),
      });
      expect(res.status).toBe(200);
    });

    it("pedir antecedentes sin decir cuáles no se puede", async () => {
      const d = await crear();
      await accion(d.id, "submit");
      const res = await accion(d.id, "review", { outcome: "antecedentes", note: "faltan" }, SID_REVISOR);
      expect(res.status).toBe(400);
      expect((await json<Envelope>(res)).error?.message).toMatch(/qué antecedentes faltan/);
    });

    it("y después de completarlo se puede volver a enviar y admitir", async () => {
      const d = await crear();
      await accion(d.id, "submit");
      await accion(d.id, "review", { outcome: "antecedentes", note: ANTECEDENTES }, SID_REVISOR);
      expect((await accion(d.id, "submit")).status).toBe(200);
      const res = await accion(d.id, "review", { outcome: "admisible" }, SID_REVISOR);
      expect(res.status, await res.text()).toBe(200);
    });
  });

  // ------------------------------------------------------------------ RF-009
  describe("RF-009 · enviar a matching", () => {
    it("un borrador no se envía a matching", async () => {
      const d = await crear();
      const res = await accion(d.id, "send-to-matching");
      expect(res.status).toBe(409);
      expect((await json<Desafio>(await pedir(`/challenges/${d.id}`, SID_MARIA))).visibility).toBe(
        "private",
      );
    });

    it("uno admisible sí, y deja de ser privado", async () => {
      const d = await hastaAdmisible();
      const fila = await json<Desafio>(await accion(d.id, "send-to-matching"));
      expect(fila).toMatchObject({ status: "published", visibility: "ecosystem" });
    });
  });

  // ------------------------------------------------------------------ RF-007
  describe("RF-007 · prioridad y admisibilidad no se confunden", () => {
    it("un borrador puede ser prioridad alta sin ser admisible", async () => {
      const d = await crear();
      const fila = await json<Desafio>(
        await pedir(`/challenges/${d.id}/priority`, SID_MARIA, {
          method: "PATCH",
          body: JSON.stringify({ priority: "alta" }),
        }),
      );
      expect(fila).toMatchObject({ priority: "alta", status: "draft" });
    });

    it("uno admisible puede quedarse sin prioridad", async () => {
      const d = await hastaAdmisible();
      const leido = await json<Desafio>(await pedir(`/challenges/${d.id}`, SID_MARIA));
      expect(leido).toMatchObject({ status: "admissible", priority: null });
    });

    it("cambiar la prioridad NO mueve el estado", async () => {
      const d = await crear();
      await accion(d.id, "submit");
      const fila = await json<Desafio>(
        await pedir(`/challenges/${d.id}/priority`, SID_MARIA, {
          method: "PATCH",
          body: JSON.stringify({ priority: "baja" }),
        }),
      );
      expect(fila).toMatchObject({ priority: "baja", status: "submitted" });
    });

    it("mandar `status` por la ruta de prioridad no cambia el estado", async () => {
      // La firma no lo acepta, pero un cliente puede mandarlo igual. Lo que no
      // puede es que se aplique en silencio.
      const d = await crear();
      await pedir(`/challenges/${d.id}/priority`, SID_MARIA, {
        method: "PATCH",
        body: JSON.stringify({ priority: "media", status: "published" }),
      });
      const leido = await json<Desafio>(await pedir(`/challenges/${d.id}`, SID_MARIA));
      expect(leido).toMatchObject({ status: "draft", priority: "media", visibility: "private" });
    });

    it("una prioridad inventada devuelve 400 y no toca la fila", async () => {
      const d = await crear();
      const res = await pedir(`/challenges/${d.id}/priority`, SID_MARIA, {
        method: "PATCH",
        body: JSON.stringify({ priority: "urgentísima" }),
      });
      expect(res.status).toBe(400);
      expect((await json<Desafio>(await pedir(`/challenges/${d.id}`, SID_MARIA))).priority).toBeNull();
    });

    it("la prioridad se puede quitar", async () => {
      const d = await crear();
      await pedir(`/challenges/${d.id}/priority`, SID_MARIA, {
        method: "PATCH",
        body: JSON.stringify({ priority: "alta" }),
      });
      const fila = await json<Desafio>(
        await pedir(`/challenges/${d.id}/priority`, SID_MARIA, {
          method: "PATCH",
          body: JSON.stringify({ priority: null }),
        }),
      );
      expect(fila.priority).toBeNull();
    });
  });

  // ------------------------------------------------------------------ RF-006
  describe("RF-006 · clasificación por taxonomías", () => {
    const clasificar = (id: string, taxonomyId: string, sid = SID_MARIA) =>
      pedir(`/challenges/${id}/taxonomies`, sid, {
        method: "POST",
        body: JSON.stringify({ taxonomyId }),
      });

    it("se clasifica con varias categorías y se leen ordenadas", async () => {
      const d = await crear();
      await clasificar(d.id, nodo);
      const etiquetas = await json<Etiqueta[]>(await clasificar(d.id, otroNodo));
      expect(etiquetas.map((e) => e.label)).toEqual(["Agroindustria", "Logística"]);
    });

    it("la lista viaja con el nombre, no sólo con el identificador", async () => {
      const d = await crear();
      await clasificar(d.id, nodo);
      const etiquetas = await json<Etiqueta[]>(
        await pedir(`/challenges/${d.id}/taxonomies`, SID_MARIA),
      );
      expect(etiquetas[0]).toMatchObject({ code: `${MARCA}-agro`, label: "Agroindustria" });
    });

    it("la misma categoría dos veces devuelve 409", async () => {
      const d = await crear();
      await clasificar(d.id, nodo);
      expect((await clasificar(d.id, nodo)).status).toBe(409);
    });

    it("una categoría que no existe devuelve 404", async () => {
      const d = await crear();
      const res = await clasificar(d.id, "00000000-0000-4000-8000-0000000000ff");
      expect(res.status).toBe(404);
    });

    it("se retira una categoría", async () => {
      const d = await crear();
      await clasificar(d.id, nodo);
      await clasificar(d.id, otroNodo);
      const quedan = await json<Etiqueta[]>(
        await pedir(`/challenges/${d.id}/taxonomies/${nodo}`, SID_MARIA, { method: "DELETE" }),
      );
      expect(quedan.map((e) => e.label)).toEqual(["Logística"]);
    });

    it("retirar una que no está devuelve 404", async () => {
      const d = await crear();
      expect(
        (await pedir(`/challenges/${d.id}/taxonomies/${nodo}`, SID_MARIA, { method: "DELETE" }))
          .status,
      ).toBe(404);
    });

    it("clasificar no cambia el estado ni la prioridad", async () => {
      const d = await crear();
      await clasificar(d.id, nodo);
      const leido = await json<Desafio>(await pedir(`/challenges/${d.id}`, SID_MARIA));
      expect(leido).toMatchObject({ status: "draft", priority: null });
    });

    it("un desafío cerrado no se reclasifica", async () => {
      const d = await crear();
      await accion(d.id, "close", { reason: MOTIVO });
      const res = await clasificar(d.id, nodo);
      expect(res.status).toBe(409);
      expect((await json<Envelope>(res)).error?.message).toMatch(/no se reclasifica/);
    });

    it("se puede clasificar en cualquier estado abierto: no depende de la admisibilidad", async () => {
      const d = await hastaAdmisible();
      expect((await clasificar(d.id, nodo)).status).toBe(200);
    });
  });

  // --------------------------------------------- E1 (#350): retirar no es inadmisible
  /*
   * Concilio del 13-10-2026, tercera ronda (E1). La organización dueña puede
   * cerrar su desafío mientras está en revisión: es RETIRAR lo propio, y no
   * cambia ningún permiso. Pero la fila queda igual que la de un desafío
   * declarado inadmisible —`closed`, `closed_by`, `closure_reason`—, y la
   * pantalla no tenía con qué distinguirlos. La ficha lleva `closedAs`,
   * derivado en el servidor del evento de cierre de la bitácora:
   *   withdrawn_from_review  `ChallengeClosed` desde `submitted`;
   *   inadmissible           `ChallengeRejected`;
   *   closed                 cualquier otro cierre;
   *   null                   no está cerrado, o quien lee no ve su historial.
   */
  describe("E1 · cerrar lo propio en revisión es retirarlo, no declararlo inadmisible", () => {
    type ConCierre = Desafio & { closedAs?: string | null };
    type Evento = { eventType: string; detail: Record<string, unknown> };
    const ficha = async (id: string, sid = SID_MARIA) => json<ConCierre>(await pedir(`/challenges/${id}`, sid));

    it("tras un cierre desde «en revisión» por su organización, ni la ficha ni el historial dicen «inadmisible»", async () => {
      const d = await crear();
      expect((await accion(d.id, "submit")).status).toBe(200);
      const res = await accion(d.id, "close", { reason: MOTIVO });
      expect(res.status, await res.clone().text()).toBe(200);
      // La respuesta de la propia acción ya lo dice.
      const cerrado = await json<ConCierre>(res);
      expect(cerrado.status).toBe("closed");
      expect(cerrado.closedAs).toBe("withdrawn_from_review");

      const textoDeLaFicha = await (await pedir(`/challenges/${d.id}`, SID_MARIA)).text();
      expect((JSON.parse(textoDeLaFicha) as ConCierre).closedAs).toBe("withdrawn_from_review");
      expect(textoDeLaFicha).not.toMatch(/inadmis|rejected/i);

      const textoDelHistorial = await (await pedir(`/audit/challenge/${d.id}`, SID_MARIA)).text();
      expect(textoDelHistorial).not.toMatch(/inadmis|rejected/i);
      const eventos = JSON.parse(textoDelHistorial) as Evento[];
      const cierres = eventos.filter((e) => ["ChallengeClosed", "ChallengeRejected"].includes(e.eventType));
      expect(cierres.map((e) => [e.eventType, e.detail])).toEqual([
        ["ChallengeClosed", { from: "submitted", to: "closed" }],
      ]);

      // Lo ve igual cualquier persona de la organización, y la lista lo repite.
      expect((await ficha(d.id, SID_REVISOR)).closedAs).toBe("withdrawn_from_review");
      const lista = await json<ConCierre[]>(await pedir("/challenges?limit=200", SID_MARIA));
      expect(lista.find((x) => x.id === d.id)?.closedAs).toBe("withdrawn_from_review");
    });

    it("declarado inadmisible por quien revisa: `inadmissible`, y no se confunde con el retiro", async () => {
      const d = await crear();
      expect((await accion(d.id, "submit")).status).toBe(200);
      const res = await accion(d.id, "review", { outcome: "inadmisible", note: ANTECEDENTES }, SID_REVISOR);
      expect(res.status, await res.clone().text()).toBe(200);
      expect((await json<ConCierre>(res)).closedAs).toBe("inadmissible");
      expect((await ficha(d.id)).closedAs).toBe("inadmissible");
    });

    it("un cierre desde otro estado es `closed`: ni retiro de la revisión ni inadmisible", async () => {
      const borrador = await crear();
      expect((await accion(borrador.id, "close", { reason: MOTIVO })).status).toBe(200);
      expect((await ficha(borrador.id)).closedAs).toBe("closed");

      const admitido = await hastaAdmisible();
      expect((await accion(admitido.id, "close", { reason: MOTIVO })).status).toBe(200);
      expect((await ficha(admitido.id)).closedAs).toBe("closed");
    });

    it("un desafío que no está cerrado lleva `null`, también mientras está en revisión", async () => {
      const d = await crear();
      expect((await ficha(d.id)).closedAs).toBeNull();
      const enviado = await json<ConCierre>(await accion(d.id, "submit"));
      expect(enviado.status).toBe("submitted");
      expect(enviado.closedAs).toBeNull();
    });

    it("que haya pasado antes por revisión no lo vuelve retiro: cuenta desde dónde se cerró", async () => {
      // Enviado, devuelto a borrador con antecedentes pedidos y cerrado desde ahí.
      const d = await crear();
      expect((await accion(d.id, "submit")).status).toBe(200);
      expect(
        (await accion(d.id, "review", { outcome: "antecedentes", note: ANTECEDENTES }, SID_REVISOR)).status,
      ).toBe(200);
      expect((await accion(d.id, "close", { reason: MOTIVO })).status).toBe(200);
      expect((await ficha(d.id)).closedAs).toBe("closed");
    });
  });

  // ------------------------------------------------------------------ RF-010
  describe("RF-010 · el motivo y el historial", () => {
    it("cerrar sin motivo devuelve 400 y no cierra", async () => {
      const d = await crear();
      const res = await accion(d.id, "close", {});
      expect(res.status).toBe(400);
      expect((await json<Desafio>(await pedir(`/challenges/${d.id}`, SID_MARIA))).status).toBe("draft");
    });

    it("un motivo de dos letras tampoco vale", async () => {
      const d = await crear();
      expect((await accion(d.id, "close", { reason: "ok" })).status).toBe(400);
    });

    it("el historial cuenta el ciclo completo y el motivo se lee entero", async () => {
      const d = await crear();
      await accion(d.id, "submit");
      await accion(d.id, "review", { outcome: "admisible" }, SID_REVISOR);
      await accion(d.id, "send-to-matching");
      await accion(d.id, "close", { reason: MOTIVO });

      const eventos = await json<
        Array<{ eventType: string; detail: Record<string, unknown> }>
      >(await pedir(`/audit/challenge/${d.id}`, SID_MARIA));

      const tipos = eventos.map((e) => e.eventType);
      expect(tipos).toEqual(
        expect.arrayContaining([
          "ChallengeCreated",
          "ChallengeSubmitted",
          "ChallengeAdmitted",
          "ChallengeSentToMatching",
          "ChallengeClosed",
        ]),
      );

      const cierre = eventos.find((e) => e.eventType === "ChallengeClosed");
      // #287, segunda parte: el evento dice de dónde a dónde, y NADA MÁS. El
      // motivo es texto de una persona y no viaja en `detail` —ni en la base
      // ni en la respuesta—: se lee, entero y en claro, del desafío.
      expect(cierre?.detail).toEqual({ from: "published", to: "closed" });
      const leido = await json<Desafio>(await pedir(`/challenges/${d.id}`, SID_MARIA));
      expect(leido.closureReason).toBe(MOTIVO);
    });

    it("#287: ningún `detail` del historial lleva texto; el motivo y la solicitud están en el desafío", async () => {
      const d = await crear();
      await accion(d.id, "submit");
      await accion(d.id, "review", { outcome: "antecedentes", note: ANTECEDENTES }, SID_REVISOR);
      // La solicitud, por el recurso y bajo sus permisos.
      const devuelto = await json<Desafio>(await pedir(`/challenges/${d.id}`, SID_MARIA));
      expect(devuelto.infoRequest).toBe(ANTECEDENTES);

      await accion(d.id, "submit");
      await accion(d.id, "review", { outcome: "inadmisible", note: MOTIVO }, SID_REVISOR);
      const cerrado = await json<Desafio>(await pedir(`/challenges/${d.id}`, SID_MARIA));
      expect(cerrado.closureReason).toBe(MOTIVO);

      const res = await pedir(`/audit/challenge/${d.id}`, SID_MARIA);
      expect(res.status).toBe(200);
      const crudo = await res.text();
      // Por el cuerpo entero, no clave a clave: da igual con qué nombre saliera.
      expect(crudo).not.toContain(MOTIVO);
      expect(crudo).not.toContain(ANTECEDENTES);

      const eventos = JSON.parse(crudo) as Array<{ eventType: string; detail: Record<string, unknown> }>;
      expect(eventos.map((e) => e.eventType)).toEqual(
        expect.arrayContaining(["ChallengeInfoRequested", "ChallengeRejected"]),
      );
      // El mismo contrato que al escribir: id, código, contador; sin espacios.
      const SEGURO = /^[A-Za-z0-9_.:/+=-]{1,64}$/;
      for (const e of eventos) {
        for (const [clave, valor] of Object.entries(e.detail)) {
          if (valor === null || typeof valor === "number" || typeof valor === "boolean") continue;
          expect(typeof valor, `${e.eventType}.${clave}`).toBe("string");
          expect(valor === "" || SEGURO.test(valor as string), `${e.eventType}.${clave}=${String(valor)}`).toBe(true);
        }
      }
      expect(eventos.find((e) => e.eventType === "ChallengeInfoRequested")!.detail).toEqual({
        from: "submitted",
        to: "draft",
      });
      expect(eventos.find((e) => e.eventType === "ChallengeRejected")!.detail).toEqual({
        from: "submitted",
        to: "closed",
      });
    });

    it("#287: una fila ANTERIOR a la regla no se borra, pero su texto no sale por el API", async () => {
      /*
       * La bitácora es append-only: lo escrito antes de la regla se queda. Lo
       * que se mide es que el lector no lo sirva. Se escribe como lo escribía
       * el servicio antiguo —por fuera de `validarDetalle`— una palabra suelta,
       * que es justo lo que el CHECK de la 0040 (sólo mira espacios) deja pasar.
       */
      const d = await crear();
      await accion(d.id, "close", { reason: MOTIVO });
      await migrador.query(
        `INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type,
                                  subject_id, performed_by_ai, detail)
         VALUES ($1, $2, 'ChallengeClosed', 'challenge', $3, false, $4::jsonb)`,
        [
          ORG_UNACH,
          MARIA_VT_IDENTITY,
          d.id,
          JSON.stringify({ from: "draft", to: "closed", reason: "Confidencial-287", title: "TituloViejo" }),
        ],
      );

      const eventos = await json<Array<{ eventType: string; detail: Record<string, unknown> }>>(
        await pedir(`/audit/challenge/${d.id}`, SID_MARIA),
      );
      const cierres = eventos.filter((e) => e.eventType === "ChallengeClosed");
      expect(cierres).toHaveLength(2);
      for (const c of cierres) {
        // Lo que cuenta el recorrido sigue saliendo; lo demás, no.
        expect(c.detail).toEqual({ from: "draft", to: "closed" });
      }
      // Y la fila sigue ahí, entera: no se reescribió.
      const fila = await migrador.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM audit_event
          WHERE subject_id = $1 AND detail->>'reason' = 'Confidencial-287'`,
        [d.id],
      );
      expect(fila.rows[0]!.n).toBe(1);
    });

    it("VT-BPM-002: cada transición dice DESDE dónde, no sólo hacia dónde", async () => {
      const d = await crear();
      await accion(d.id, "submit");
      await accion(d.id, "review", { outcome: "admisible" }, SID_REVISOR);
      await accion(d.id, "send-to-matching");
      await accion(d.id, "close", { reason: MOTIVO });

      const eventos = await json<
        Array<{ eventType: string; detail: Record<string, unknown> }>
      >(await pedir(`/audit/challenge/${d.id}`, SID_MARIA));

      const paso = (tipo: string) => eventos.find((e) => e.eventType === tipo)?.detail;

      expect(paso("ChallengeSubmitted")).toMatchObject({ from: "draft", to: "submitted" });
      expect(paso("ChallengeAdmitted")).toMatchObject({ from: "submitted", to: "admissible" });
      expect(paso("ChallengeSentToMatching")).toMatchObject({
        from: "admissible",
        to: "published",
      });
      expect(paso("ChallengeClosed")).toMatchObject({ from: "published", to: "closed" });
    });

    it("y en un historial con idas y venidas, que es donde deducirlo falla", async () => {
      /*
       * El caso que justifica el requisito. Un desafío devuelto y reenviado pasa
       * DOS veces por 'submitted', las dos desde 'draft'. Quien lea el historial
       * para saber desde dónde se rechazó tiene que recorrerlo entero y en orden
       * —y acertar— si el estado anterior no está escrito. Escrito, se lee.
       */
      const d = await crear();
      await accion(d.id, "submit");
      await accion(d.id, "review", { outcome: "antecedentes", note: MOTIVO }, SID_REVISOR);
      await accion(d.id, "submit");
      await accion(d.id, "review", { outcome: "inadmisible", note: MOTIVO }, SID_REVISOR);

      const eventos = await json<
        Array<{ eventType: string; detail: Record<string, unknown> }>
      >(await pedir(`/audit/challenge/${d.id}`, SID_MARIA));

      const envios = eventos.filter((e) => e.eventType === "ChallengeSubmitted");
      expect(envios).toHaveLength(2);
      for (const e of envios) expect(e.detail).toMatchObject({ from: "draft", to: "submitted" });

      expect(eventos.find((e) => e.eventType === "ChallengeInfoRequested")?.detail).toMatchObject({
        from: "submitted",
        to: "draft",
      });
      expect(eventos.find((e) => e.eventType === "ChallengeRejected")?.detail).toMatchObject({
        from: "submitted",
        to: "closed",
      });
    });

    it("VT-BPM-008: el historial permite medir el ciclo y el tiempo en cada estado", async () => {
      const d = await crear();
      await accion(d.id, "submit");
      await accion(d.id, "review", { outcome: "admisible" }, SID_REVISOR);
      await accion(d.id, "send-to-matching");

      const t = await json<{
        cicloHoras: number | null;
        tramos: { estado: string; horas: number; abierto: boolean; hasta: string | null }[];
      }>(await pedir(`/audit/challenge/${d.id}/times`, SID_MARIA));

      // Tres transiciones seguidas: el ciclo existe y los tramos son tres.
      expect(t.cicloHoras).not.toBeNull();
      expect(t.tramos.map((x) => x.estado)).toEqual(["submitted", "admissible", "published"]);

      // El último sigue corriendo y los anteriores están cerrados. Sin esa
      // marca, el estado actual parecería siempre el más corto.
      expect(t.tramos.at(-1)!.abierto).toBe(true);
      expect(t.tramos.at(-1)!.hasta).toBeNull();
      for (const cerrado of t.tramos.slice(0, -1)) expect(cerrado.abierto).toBe(false);
    });

    it("un desafío recién creado no tiene ciclo, y se dice null en vez de cero", async () => {
      const d = await crear();
      const t = await json<{ cicloHoras: number | null; tramos: unknown[] }>(
        await pedir(`/audit/challenge/${d.id}/times`, SID_MARIA),
      );
      // Cero horas se leería como «fue instantáneo»; null es «todavía no empezó».
      expect(t.cicloHoras).toBeNull();
      expect(t.tramos).toEqual([]);
    });
    it("los tiempos NO se piden de un tipo que no registra transiciones", async () => {
      /*
       * Añadido el 07-09-2026. La ruta aceptaba `need` y `project`, y ninguno de
       * los dos escribe `{from, to}`: `tiemposDe` no encontraba transiciones y
       * devolvía `{cicloHoras: null, tramos: []}`. Un ciclo vacío **se lee como un
       * dato** —«este proyecto tardó cero»— en vez de «esto no se mide todavía».
       *
       * Se responde 400 diciendo qué tipos sí se miden, en vez de un número que
       * nadie calculó.
       */
      const d = await crear();
      const res = await pedir(`/audit/need/${d.id}/times`, SID_MARIA);
      expect(res.status).toBe(400);
      const cuerpo = (await res.json()) as { error: { message: string } };
      expect(cuerpo.error.message).toMatch(/challenge/);

      // Y el historial de esa misma necesidad sigue respondiendo: lo que se acotó
      // son los TIEMPOS, no la auditoría.
      expect((await pedir(`/audit/challenge/${d.id}`, SID_MARIA)).status).toBe(200);
    });

    it("la clasificación queda en el historial con su nombre, no con su uuid", async () => {
      const d = await crear();
      await pedir(`/challenges/${d.id}/taxonomies`, SID_MARIA, {
        method: "POST",
        body: JSON.stringify({ taxonomyId: nodo }),
      });
      const eventos = await json<
        Array<{ eventType: string; taxonomyLabel?: string; detail: Record<string, unknown> }>
      >(await pedir(`/audit/challenge/${d.id}`, SID_MARIA));
      const clasificado = eventos.find((e) => e.eventType === "ChallengeClassified");
      // El nombre es de catálogo y va en su campo, FUERA de `detail` (#287):
      // `detail` lleva el código, que es lo que está escrito.
      expect(clasificado?.taxonomyLabel).toBe("Agroindustria");
      expect(clasificado?.detail).not.toHaveProperty("label");
      expect(typeof clasificado?.detail?.code).toBe("string");
    });
  });

  // ------------------------------------------------- aislamiento y 404 indistinguible
  describe("lo ajeno y lo malformado responden igual que lo inexistente", () => {
    const RUTAS_DE_ACCION = ["submit", "review", "send-to-matching", "close"];

    it("la otra organización recibe 404 en todas las acciones", async () => {
      const d = await crear();
      for (const nombre of RUTAS_DE_ACCION) {
        // La revisión la mide Carla y no Rodrigo desde el 06-09-2026: P-05 puso
        // un corte por ROL delante, y el rol de Rodrigo no puede revisar nada,
        // ni propio ni ajeno. Con él, esta línea mediría el corte de rol y no
        // el aislamiento entre organizaciones. Carla es de fuera igual, pero su
        // rol sí revisa: si el 404 se convirtiera en 403, sería una fuga.
        const quien = nombre === "review" ? SID_CARLA : SID_RODRIGO;
        const res = await accion(d.id, nombre, { outcome: "admisible", reason: MOTIVO }, quien);
        expect(res.status, `acción ${nombre} sobre un desafío ajeno`).toBe(404);
      }
    });

    it("el corte por rol de P-05 no dice si el desafío existe", async () => {
      // El otro lado del anterior. Rodrigo recibe 403 en la revisión, y hay que
      // comprobar que ese 403 no depende de que el desafío exista: si diera 403
      // para uno real y 404 para uno inventado, el mensaje de «tu rol no puede»
      // sería un buscador de identificadores ajenos.
      const d = await crear();
      const real = await accion(d.id, "review", { outcome: "admisible" }, SID_RODRIGO);
      const inventado = await accion(
        "00000000-0000-4000-8000-0000000fffff",
        "review",
        { outcome: "admisible" },
        SID_RODRIGO,
      );

      expect(real.status, "la revisión de un desafío ajeno con rol que no revisa").toBe(403);
      expect(inventado.status, "y la de uno que no existe responde lo mismo").toBe(403);
    });

    it("y tampoco puede clasificarlo ni priorizarlo", async () => {
      const d = await crear();
      expect(
        (
          await pedir(`/challenges/${d.id}/taxonomies`, SID_RODRIGO, {
            method: "POST",
            body: JSON.stringify({ taxonomyId: nodo }),
          })
        ).status,
      ).toBe(404);
      expect(
        (
          await pedir(`/challenges/${d.id}/priority`, SID_RODRIGO, {
            method: "PATCH",
            body: JSON.stringify({ priority: "alta" }),
          })
        ).status,
      ).toBe(404);
    });

    it("un id que no es uuid da 404 y no 500 en las rutas nuevas", async () => {
      // Es el defecto M03-1 de `m03-necesidades-http.test.ts`, que quedaría
      // reabierto en cada ruta nueva si nadie lo comprueba: PostgreSQL saca el
      // 22P02 y el filtro global lo convierte en 500.
      for (const nombre of RUTAS_DE_ACCION) {
        const res = await accion("no-es-un-uuid", nombre, { outcome: "admisible", reason: MOTIVO });
        expect(res.status, `acción ${nombre} con id malformado`).toBe(404);
      }
      expect(
        (
          await pedir(`/challenges/no-es-un-uuid/priority`, SID_MARIA, {
            method: "PATCH",
            body: JSON.stringify({ priority: "alta" }),
          })
        ).status,
      ).toBe(404);
      expect((await pedir(`/challenges/no-es-un-uuid/taxonomies`, SID_MARIA)).status).toBe(404);
    });

    it("sin sesión, ninguna acción pasa", async () => {
      const d = await crear();
      const res = await fetch(`${baseUrl}/api/v1/challenges/${d.id}/actions/submit`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      expect(res.status).toBe(401);
    });
  });
});
