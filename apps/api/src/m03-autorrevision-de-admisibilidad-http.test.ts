/**
 * M03 — nadie decide la admisibilidad del desafío que creó (#350), por HTTP y
 * con PostgreSQL real.
 *
 * El defecto, reproducido por el dueño el 13-10-2026: una persona con membresía
 * en una empresa y en la Secretaría Técnica crea un desafío como la empresa, lo
 * envía a revisión, cambia de contexto a la Secretaría Técnica y la ficha le
 * ofrece decidir. Al pulsar «Declarar admisible» el servidor respondía 400 —el
 * CHECK `challenge_revision_no_es_autorrevision` de la 0036—, con un texto que
 * la mandaba a «tu organización o la Secretaría Técnica» cuando ya actuaba
 * como ella.
 *
 * Y había algo peor que el código de estado. El CHECK compara `reviewed_by`
 * con `created_by`, y la rama «inadmisible» no escribe `reviewed_by` (escribe
 * `closed_by`): la autora podía CERRAR como inadmisible su propio desafío desde
 * el contexto de la Secretaría Técnica, con 200.
 *
 * DECIDIDO por el concilio del 13-10-2026: la negativa es 403
 * `VT_AUTH_FORBIDDEN`, la comprueba el servicio ANTES de escribir y para los
 * tres resultados, y va DESPUÉS del 404 de visibilidad. El CHECK queda como
 * segunda barrera, sin tocar.
 *
 * Quién es quién:
 *   · la AUTORA: representante de Consultora Andes SpA y gestora regional de la
 *     Secretaría Técnica Ñuble (una identidad, dos membresías);
 *   · su COLEGA: otra representante de la misma empresa;
 *   · María: gestora regional de la Secretaría Técnica, otra persona;
 *   · Carla: gestora institucional de la Universidad del Biobío. Su rol pasa el
 *     guard de la revisión, pero el desafío no es para ella.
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
  MEMBERSHIP_MARIA_ST_NUBLE,
  CARLA_VT_IDENTITY,
  MEMBERSHIP_CARLA_UBB,
  ORG_ST_NUBLE,
  ORG_UBB,
  ORG_ANDES_SPA,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

/** La autora, actuando como la empresa que presenta el desafío. */
const SID_AUTORA_EMPRESA = "c3500000-0000-4000-8000-00000000a001";
/** La MISMA persona, actuando como la Secretaría Técnica. */
const SID_AUTORA_ST = "c3500000-0000-4000-8000-00000000a002";
/** Otra persona gestora regional de la Secretaría Técnica. */
const SID_MARIA_ST = "c3500000-0000-4000-8000-00000000a003";
/** Un rol que pasa el guard, en una organización que no ve el desafío. */
const SID_CARLA = "c3500000-0000-4000-8000-00000000a004";
/** Otra representante de la empresa: no es la autora y su rol no revisa. */
const SID_COLEGA_EMPRESA = "c3500000-0000-4000-8000-00000000a005";

const MARCA = `auto-${Date.now().toString(36)}`;
const NOTA = "Falta el volumen anual de fruta y quién es la contraparte técnica.";

const RESULTADOS = ["admisible", "antecedentes", "inadmisible"] as const;
type Resultado = (typeof RESULTADOS)[number];
/** El estado en que deja al desafío cada resultado de la revisión. */
const ESTADO_TRAS: Record<Resultado, string> = {
  admisible: "admissible",
  antecedentes: "draft",
  inadmisible: "closed",
};

interface Desafio {
  id: string;
  title: string;
  status: string;
  access?: string;
  infoRequest: string | null;
  closureReason: string | null;
  puedeDecidirAdmisibilidad?: boolean;
  motivoNoPuedeDecidirAdmisibilidad?: string | null;
}
interface Envelope {
  error?: { code?: string; message?: string };
}
interface FilaDeDesafio {
  status: string;
  reviewed_by: string | null;
  reviewed_at: Date | null;
  closed_by: string | null;
  closure_reason: string | null;
  info_request: string | null;
}

describe("M03 (#350): quien creó el desafío no decide su admisibilidad", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;

  let personaAutora: string;
  let autora: string;
  let membresiaAutoraEmpresa: string;
  let membresiaAutoraSt: string;
  let personaColega: string;
  let colega: string;
  let membresiaColega: string;

  /** Un desafío `submitted` de la autora por cada resultado de la revisión. */
  const enviados = {} as Record<Resultado, string>;
  /** Un borrador de la autora que nunca se envió: la Secretaría Técnica no lo ve. */
  let borrador: string;

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json", ...(init.headers ?? {}) },
    });
  const json = async <T>(res: Response) => (await res.json()) as T;
  const enviar = (ruta: string, sid: string, cuerpo: unknown = {}) =>
    pedir(ruta, sid, { method: "POST", body: JSON.stringify(cuerpo) });
  const revisar = (id: string, sid: string, outcome: Resultado, note: string | null = NOTA) =>
    enviar(`/challenges/${id}/actions/review`, sid, { outcome, note });

  const crearBorrador = async (nombre: string) => {
    const res = await enviar("/challenges", SID_AUTORA_EMPRESA, {
      title: `${MARCA} ${nombre}`,
      objective: "reducir la pérdida de fruta antes del despacho",
      scope: "packing de Chillán, temporada 2027",
    });
    expect(res.status, await res.clone().text()).toBe(201);
    return (await json<Desafio>(res)).id;
  };
  const crearEnviado = async (nombre: string) => {
    const id = await crearBorrador(nombre);
    const res = await enviar(`/challenges/${id}/actions/submit`, SID_AUTORA_EMPRESA);
    expect(res.status, await res.clone().text()).toBe(200);
    return id;
  };
  /** La fila, leída en la base como la organización dueña. */
  const enLaBase = async (id: string) =>
    (
      await migrador.comoOrg<FilaDeDesafio>(
        ORG_ANDES_SPA,
        `SELECT status, reviewed_by, reviewed_at, closed_by, closure_reason, info_request
           FROM challenge WHERE id = $1`,
        [id],
      )
    ).rows[0]!;
  /** Los eventos de una DECISIÓN de admisibilidad en el historial de la dueña. */
  const decisionesAnotadas = async (id: string) =>
    (
      await migrador.comoOrg<{ event_type: string }>(
        ORG_ANDES_SPA,
        `SELECT event_type FROM audit_event
          WHERE subject_type = 'challenge' AND subject_id = $1
            AND event_type IN ('ChallengeAdmitted', 'ChallengeInfoRequested', 'ChallengeRejected')`,
        [id],
      )
    ).rows.map((f) => f.event_type);

  const altaDePersona = async (nombre: string) => {
    const persona = (
      await migrador.sinTenant<{ id: string }>(`INSERT INTO person (full_name) VALUES ($1) RETURNING id`, [
        `${MARCA} ${nombre}`,
      ])
    ).rows[0]!.id;
    const identidad = (
      await migrador.sinTenant<{ id: string }>(`INSERT INTO vt_identity (person_id) VALUES ($1) RETURNING id`, [
        persona,
      ])
    ).rows[0]!.id;
    return { persona, identidad };
  };
  const altaDeMembresia = async (identidad: string, organizacion: string, rol: string) =>
    (
      await migrador.comoOrg<{ id: string }>(
        organizacion,
        `INSERT INTO membership (vt_identity_id, organization_id, role) VALUES ($1, $2, $3) RETURNING id`,
        [identidad, organizacion, rol],
      )
    ).rows[0]!.id;

  beforeAll(async () => {
    migrador = migradorConTenant(ORG_ANDES_SPA, URL_MIGRADOR);

    // Las dos membresías cumplen la regla de la 0085 (#333): representante en
    // una empresa, gestora regional en la organización `operador`.
    ({ persona: personaAutora, identidad: autora } = await altaDePersona("Autora"));
    membresiaAutoraEmpresa = await altaDeMembresia(autora, ORG_ANDES_SPA, "representante_empresarial");
    membresiaAutoraSt = await altaDeMembresia(autora, ORG_ST_NUBLE, "gestor_regional");
    ({ persona: personaColega, identidad: colega } = await altaDePersona("Colega"));
    membresiaColega = await altaDeMembresia(colega, ORG_ANDES_SPA, "representante_empresarial");

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_AUTORA_EMPRESA, {
      identityId: autora,
      displayName: `${MARCA} Autora`,
      organizationId: ORG_ANDES_SPA,
      membershipId: membresiaAutoraEmpresa,
      role: "representante_empresarial",
    });
    await svc.registerFixture(SID_AUTORA_ST, {
      identityId: autora,
      displayName: `${MARCA} Autora`,
      organizationId: ORG_ST_NUBLE,
      membershipId: membresiaAutoraSt,
      role: "gestor_regional",
    });
    await svc.registerFixture(SID_MARIA_ST, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
      organizationId: ORG_ST_NUBLE,
      membershipId: MEMBERSHIP_MARIA_ST_NUBLE,
      role: "gestor_regional",
    });
    await svc.registerFixture(SID_CARLA, {
      identityId: CARLA_VT_IDENTITY,
      displayName: "Carla Muñoz",
      organizationId: ORG_UBB,
      membershipId: MEMBERSHIP_CARLA_UBB,
      role: "gestor_institucional",
    });
    await svc.registerFixture(SID_COLEGA_EMPRESA, {
      identityId: colega,
      displayName: `${MARCA} Colega`,
      organizationId: ORG_ANDES_SPA,
      membershipId: membresiaColega,
      role: "representante_empresarial",
    });

    for (const resultado of RESULTADOS) {
      enviados[resultado] = await crearEnviado(`enviado para ${resultado}`);
    }
    borrador = await crearBorrador("borrador sin enviar");
  });

  afterAll(async () => {
    await migrador.comoOrg(ORG_ANDES_SPA, `DELETE FROM challenge WHERE title LIKE $1`, [`${MARCA}%`]);
    await migrador.comoOrg(
      ORG_ANDES_SPA,
      `DELETE FROM audit_event WHERE organization_id = $1
          AND subject_type = 'challenge'
          AND subject_id NOT IN (SELECT id FROM challenge)`,
      [ORG_ANDES_SPA],
    );
    await migrador.sinTenant(`DELETE FROM vt_session WHERE vt_identity_id = ANY($1::uuid[])`, [[autora, colega]]);
    await migrador.comoOrg(ORG_ST_NUBLE, `DELETE FROM membership WHERE id = $1`, [membresiaAutoraSt]);
    await migrador.comoOrg(ORG_ANDES_SPA, `DELETE FROM membership WHERE id = ANY($1::uuid[])`, [
      [membresiaAutoraEmpresa, membresiaColega],
    ]);
    await migrador.sinTenant(`DELETE FROM vt_identity WHERE id = ANY($1::uuid[])`, [[autora, colega]]);
    await migrador.sinTenant(`DELETE FROM person WHERE id = ANY($1::uuid[])`, [[personaAutora, personaColega]]);
    await migrador.end();
    await app.close();
    await closePool();
  });

  // ───────────────────────────────────────────────────────── la negativa: 403
  describe("POST /challenges/:id/actions/review", () => {
    it("la premisa: la autora, como Secretaría Técnica, lee el desafío que ella misma envió", async () => {
      // Sin esto, un 404 en las pruebas de abajo pasaría por «la rechazó».
      for (const resultado of RESULTADOS) {
        const res = await pedir(`/challenges/${enviados[resultado]}`, SID_AUTORA_ST);
        expect(res.status, await res.clone().text()).toBe(200);
        const d = await json<Desafio>(res);
        expect(d.status).toBe("submitted");
        expect(d.access).toBe("admissibility_review");
      }
    });

    it.each(RESULTADOS)(
      "la autora, como Secretaría Técnica, NO puede decidir «%s»: 403 y el desafío sigue en revisión",
      async (resultado) => {
        const id = enviados[resultado];
        const res = await revisar(id, SID_AUTORA_ST, resultado);
        expect(res.status, await res.clone().text()).toBe(403);
        const cuerpo = await json<Envelope>(res);
        expect(cuerpo.error?.code).toBe("VT_AUTH_FORBIDDEN");
        // Qué pasó y qué hacer, para quien YA actúa como Secretaría Técnica.
        expect(cuerpo.error?.message).toMatch(/lo creaste tú/i);
        expect(cuerpo.error?.message).toMatch(/otra persona/i);
        expect(cuerpo.error?.message).not.toMatch(/de tu organización o de la Secretaría Técnica/);
        // Sin nombres de restricción, de tabla ni de columna.
        expect(cuerpo.error?.message).not.toMatch(
          /constraint|violates|challenge_|reviewed_by|created_by|closed_by|relation|check/i,
        );

        // Y NADA se escribió: ni el estado, ni quién revisó, ni quién cerró, ni
        // un evento de decisión en el historial de la dueña.
        const fila = await enLaBase(id);
        expect(fila.status).toBe("submitted");
        expect(fila.reviewed_by).toBeNull();
        expect(fila.reviewed_at).toBeNull();
        expect(fila.closed_by).toBeNull();
        expect(fila.closure_reason).toBeNull();
        expect(fila.info_request).toBeNull();
        expect(await decisionesAnotadas(id)).toEqual([]);
      },
    );

    it("el 403 no adelanta al 404: sobre un borrador suyo que la Secretaría Técnica no ve, la autora recibe el 404 de siempre", async () => {
      const inexistente = await revisar("00000000-0000-4000-8000-0000000fffff", SID_AUTORA_ST, "admisible");
      expect(inexistente.status).toBe(404);
      const vara = await json<Envelope>(inexistente);

      const res = await revisar(borrador, SID_AUTORA_ST, "admisible");
      expect(res.status, await res.clone().text()).toBe(404);
      const cuerpo = await json<Envelope>(res);
      expect(cuerpo.error?.code).toBe("VT_NOT_FOUND");
      expect(cuerpo.error?.message).toBe(vara.error?.message);
    });

    it("quien no ve el desafío recibe el mismo 404 de siempre, con cualquiera de los tres resultados", async () => {
      const inexistente = await revisar("00000000-0000-4000-8000-0000000fffff", SID_CARLA, "admisible");
      expect(inexistente.status).toBe(404);
      const vara = await json<Envelope>(inexistente);

      for (const resultado of RESULTADOS) {
        const res = await revisar(enviados[resultado], SID_CARLA, resultado);
        expect(res.status, `${resultado}: ${await res.clone().text()}`).toBe(404);
        const cuerpo = await json<Envelope>(res);
        expect(cuerpo.error?.code).toBe("VT_NOT_FOUND");
        expect(cuerpo.error?.message).toBe(vara.error?.message);
        expect((await enLaBase(enviados[resultado])).status).toBe("submitted");
      }
    });

    it.each(RESULTADOS)(
      "otra persona gestora regional de la Secretaría Técnica SÍ decide «%s», y queda constancia",
      async (resultado) => {
        const id = enviados[resultado];
        const res = await revisar(id, SID_MARIA_ST, resultado);
        expect(res.status, await res.clone().text()).toBe(200);
        expect((await json<Desafio>(res)).status).toBe(ESTADO_TRAS[resultado]);

        const fila = await enLaBase(id);
        expect(fila.status).toBe(ESTADO_TRAS[resultado]);
        // Quién decidió sale de la sesión: María, no la autora.
        if (resultado === "inadmisible") expect(fila.closed_by).toBe(MARIA_VT_IDENTITY);
        else expect(fila.reviewed_by).toBe(MARIA_VT_IDENTITY);
        expect(await decisionesAnotadas(id)).toHaveLength(1);
      },
    );
  });

  // ─────────────────────────────── la ficha dice si quien mira puede decidir
  /*
   * Concilio del 13-10-2026, punto 2. La ficha lleva un par calculado en el
   * servidor, como `puedeValidar` / `motivoNoPuedeValidar` en capacidades:
   * `puedeDecidirAdmisibilidad` y `motivoNoPuedeDecidirAdmisibilidad`. Sin él
   * la pantalla sólo podía mirar el rol y le ofrecía los tres botones a la
   * autora. `created_by` no viaja, ni ningún identificador de persona.
   *
   * Cada caso usa un desafío recién enviado: las pruebas de arriba ya
   * decidieron los suyos.
   */
  describe("GET /challenges/:id · puedeDecidirAdmisibilidad y su motivo", () => {
    let enRevision: string;

    const ficha = async (id: string, sid: string) => {
      const res = await pedir(`/challenges/${id}`, sid);
      expect(res.status, await res.clone().text()).toBe(200);
      return json<Desafio>(res);
    };
    /** El 403 que recibiría si lo intentara: el motivo tiene que decir lo mismo. */
    const negativa = async (id: string, sid: string) => {
      const res = await revisar(id, sid, "admisible");
      expect(res.status, await res.clone().text()).toBe(403);
      const cuerpo = await json<Envelope>(res);
      expect(cuerpo.error?.code).toBe("VT_AUTH_FORBIDDEN");
      return cuerpo.error!.message!;
    };

    beforeAll(async () => {
      enRevision = await crearEnviado("enviado para la ficha");
    });

    it("la AUTORA, como Secretaría Técnica: no puede, y el motivo es el mismo texto del 403", async () => {
      const d = await ficha(enRevision, SID_AUTORA_ST);
      expect(d.status).toBe("submitted");
      expect(d.access).toBe("admissibility_review");
      expect(d.puedeDecidirAdmisibilidad).toBe(false);
      expect(d.motivoNoPuedeDecidirAdmisibilidad).toMatch(/lo creaste tú/i);
      expect(d.motivoNoPuedeDecidirAdmisibilidad).toBe(await negativa(enRevision, SID_AUTORA_ST));
    });

    it("otra persona con el rol y el alcance de revisión: puede, sin motivo", async () => {
      const d = await ficha(enRevision, SID_MARIA_ST);
      expect(d.status).toBe("submitted");
      expect(d.puedeDecidirAdmisibilidad).toBe(true);
      expect(d.motivoNoPuedeDecidirAdmisibilidad).toBeNull();
    });

    it("un rol que no revisa, sin ser la autora: no puede, y el motivo es el 403 del guard", async () => {
      const d = await ficha(enRevision, SID_COLEGA_EMPRESA);
      expect(d.access).toBe("owner");
      expect(d.puedeDecidirAdmisibilidad).toBe(false);
      const motivo = d.motivoNoPuedeDecidirAdmisibilidad;
      expect(motivo).toBe(await negativa(enRevision, SID_COLEGA_EMPRESA));
      // No es la autora: no se le dice que lo creó ella.
      expect(motivo).not.toMatch(/lo creaste tú/i);
    });

    it("la autora en su propia empresa: manda el rol, igual que en el servidor (el guard responde antes)", async () => {
      const d = await ficha(enRevision, SID_AUTORA_EMPRESA);
      expect(d.puedeDecidirAdmisibilidad).toBe(false);
      expect(d.motivoNoPuedeDecidirAdmisibilidad).toBe(await negativa(enRevision, SID_AUTORA_EMPRESA));
    });

    it("la lista lleva el mismo par que la ficha", async () => {
      for (const sid of [SID_AUTORA_ST, SID_MARIA_ST]) {
        const lista = await json<Desafio[]>(await pedir("/challenges?limit=200", sid));
        const enLista = lista.find((d) => d.id === enRevision);
        const enFicha = await ficha(enRevision, sid);
        expect(enLista, "el desafío enviado está en la lista de quien revisa").toBeDefined();
        // Sin esto, dos `undefined` iguales pasarían por «el mismo par».
        expect(enFicha.puedeDecidirAdmisibilidad).toBeTypeOf("boolean");
        expect(enLista!.puedeDecidirAdmisibilidad).toBe(enFicha.puedeDecidirAdmisibilidad);
        expect(enLista!.motivoNoPuedeDecidirAdmisibilidad).toBe(enFicha.motivoNoPuedeDecidirAdmisibilidad);
      }
    });

    it("no viaja quién lo creó: ni la clave ni el identificador de la persona, para ningún lector", async () => {
      for (const sid of [SID_AUTORA_ST, SID_MARIA_ST, SID_COLEGA_EMPRESA, SID_AUTORA_EMPRESA]) {
        const texto = await (await pedir(`/challenges/${enRevision}`, sid)).text();
        expect(texto).not.toMatch(/created_?by|reviewed_?by|closed_?by/i);
        expect(texto).not.toContain(autora);
        const lista = await (await pedir("/challenges?limit=200", sid)).text();
        expect(lista).not.toMatch(/created_?by|reviewed_?by|closed_?by/i);
        expect(lista).not.toContain(autora);
      }
    });

    it("un estado distinto de «en revisión»: nadie puede y no hay motivo que dar", async () => {
      // Borrador: sólo lo lee su organización.
      for (const sid of [SID_AUTORA_EMPRESA, SID_COLEGA_EMPRESA]) {
        const d = await ficha(borrador, sid);
        expect(d.status).toBe("draft");
        expect(d.puedeDecidirAdmisibilidad).toBe(false);
        expect(d.motivoNoPuedeDecidirAdmisibilidad).toBeNull();
      }
      // Ya decidido: María lo admite y deja de poder decidir; la respuesta de
      // la propia acción ya lo dice.
      const res = await revisar(enRevision, SID_MARIA_ST, "admisible");
      expect(res.status, await res.clone().text()).toBe(200);
      const trasDecidir = await json<Desafio>(res);
      expect(trasDecidir.status).toBe("admissible");
      expect(trasDecidir.puedeDecidirAdmisibilidad).toBe(false);
      expect(trasDecidir.motivoNoPuedeDecidirAdmisibilidad).toBeNull();
      for (const sid of [SID_MARIA_ST, SID_AUTORA_ST, SID_AUTORA_EMPRESA, SID_COLEGA_EMPRESA]) {
        const d = await ficha(enRevision, sid);
        expect(d.status).toBe("admissible");
        expect(d.puedeDecidirAdmisibilidad).toBe(false);
        expect(d.motivoNoPuedeDecidirAdmisibilidad).toBeNull();
      }
    });

    it("quien no ve el desafío no recibe ficha ni par: el 404 de siempre", async () => {
      const res = await pedir(`/challenges/${enRevision}`, SID_CARLA);
      expect(res.status).toBe(404);
      expect(await res.text()).not.toMatch(/puedeDecidirAdmisibilidad/);
    });
  });

  // ─────────────────────────────────── la nota al declarar admisible no se guarda
  /*
   * Concilio del 13-10-2026, punto 4: con «admisible» la nota NO se guarda. No
   * hay columna para ella —`info_request` es de «antecedentes» y
   * `closure_reason` del cierre— y `audit_event.detail` no admite texto libre
   * (data/privacidad.md §2, lista blanca de la 0040). Esto lo fija: si un día
   * se decide guardarla, tiene que ser con su columna y a propósito, no porque
   * el texto se cuele por una rama.
   */
  describe("la nota enviada con «admisible»", () => {
    const NOTA_AL_ADMITIR = `${MARCA} observación que nadie debe encontrar guardada`;

    it("no se persiste en ningún sitio: ni en el desafío, ni en la respuesta, ni en la bitácora", async () => {
      const id = await crearEnviado("enviado con nota al admitir");
      const res = await revisar(id, SID_MARIA_ST, "admisible", NOTA_AL_ADMITIR);
      expect(res.status, await res.clone().text()).toBe(200);
      const texto = await res.text();
      expect(JSON.parse(texto).status).toBe("admissible");
      expect(texto).not.toContain(NOTA_AL_ADMITIR);

      // La fila entera, columna por columna, sin elegir cuáles mirar.
      const fila = (
        await migrador.comoOrg<{ entera: string; info_request: string | null; closure_reason: string | null }>(
          ORG_ANDES_SPA,
          `SELECT row_to_json(c)::text AS entera, c.info_request, c.closure_reason FROM challenge c WHERE c.id = $1`,
          [id],
        )
      ).rows[0]!;
      expect(fila.info_request).toBeNull();
      expect(fila.closure_reason).toBeNull();
      expect(fila.entera).not.toContain(NOTA_AL_ADMITIR);

      // La bitácora de la dueña y la de quien decidió: ninguna fila la lleva.
      for (const organizacion of [ORG_ANDES_SPA, ORG_ST_NUBLE]) {
        const conLaNota = await migrador.comoOrg<{ n: number }>(
          organizacion,
          `SELECT count(*)::int AS n FROM audit_event a WHERE row_to_json(a)::text LIKE '%' || $1 || '%'`,
          [NOTA_AL_ADMITIR],
        );
        expect(conLaNota.rows[0]!.n, `bitácora de ${organizacion}`).toBe(0);
      }
      // Y el evento de la decisión existe: lo de arriba no pasa por «no hay eventos».
      expect(await decisionesAnotadas(id)).toEqual(["ChallengeAdmitted"]);

      // Lo que lee después cada lado tampoco la trae.
      for (const sid of [SID_AUTORA_EMPRESA, SID_MARIA_ST]) {
        expect(await (await pedir(`/challenges/${id}`, sid)).text()).not.toContain(NOTA_AL_ADMITIR);
        expect(await (await pedir(`/audit/challenge/${id}`, sid)).text()).not.toContain(NOTA_AL_ADMITIR);
      }
    });
  });
});
