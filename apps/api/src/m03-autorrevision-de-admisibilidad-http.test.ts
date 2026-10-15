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
  ORG_AGRICOLA_LAS_VEGAS,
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
/** Quien REGISTRÓ LA NECESIDAD de origen (E2), actuando como Secretaría Técnica. No creó el desafío. */
const SID_REGISTRADORA_ST = "c3500000-0000-4000-8000-00000000a006";

/** El texto único del 403 y del motivo de la ficha (E2): no dice quién ni qué hizo. */
const QUIEN_PRESENTA_NO_DECIDE =
  "Quien registró la necesidad o el desafío no decide su admisibilidad. " +
  "La tiene que decidir otra persona de la Secretaría Técnica. " +
  "No necesitas hacer nada más: mientras el desafío esté en revisión, espera esa decisión.";

/** El motivo de rol que la ficha da en una empresa sobre un desafío ya enviado (H7). */
const MOTIVO_DE_ROL_EN_LA_FICHA =
  "La admisibilidad de un desafío la revisa la Secretaría Técnica, no la empresa que lo registra. " +
  "Este desafío ya está en revisión: espera su respuesta.";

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
  let personaRegistradora: string;
  let registradora: string;
  let membresiaRegistradoraEmpresa: string;
  let membresiaRegistradoraSt: string;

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
    ({ persona: personaRegistradora, identidad: registradora } = await altaDePersona("Registradora"));
    membresiaRegistradoraEmpresa = await altaDeMembresia(registradora, ORG_ANDES_SPA, "representante_empresarial");
    membresiaRegistradoraSt = await altaDeMembresia(registradora, ORG_ST_NUBLE, "gestor_regional");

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

    await svc.registerFixture(SID_REGISTRADORA_ST, {
      identityId: registradora,
      displayName: `${MARCA} Registradora`,
      organizationId: ORG_ST_NUBLE,
      membershipId: membresiaRegistradoraSt,
      role: "gestor_regional",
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
    // Las necesidades de origen de E2, después de sus desafíos (la FK) y con su rastro.
    for (const organizacion of [ORG_ANDES_SPA, ORG_AGRICOLA_LAS_VEGAS]) {
      await migrador.comoOrg(organizacion, `DELETE FROM need WHERE title LIKE $1`, [`${MARCA}%`]);
      await migrador.comoOrg(
        organizacion,
        `DELETE FROM audit_event WHERE organization_id = $1
            AND subject_type = 'need'
            AND subject_id NOT IN (SELECT id FROM need)`,
        [organizacion],
      );
    }
    await migrador.sinTenant(`DELETE FROM vt_session WHERE vt_identity_id = ANY($1::uuid[])`, [
      [autora, colega, registradora],
    ]);
    await migrador.comoOrg(ORG_ST_NUBLE, `DELETE FROM membership WHERE id = ANY($1::uuid[])`, [
      [membresiaAutoraSt, membresiaRegistradoraSt],
    ]);
    await migrador.comoOrg(ORG_ANDES_SPA, `DELETE FROM membership WHERE id = ANY($1::uuid[])`, [
      [membresiaAutoraEmpresa, membresiaColega, membresiaRegistradoraEmpresa],
    ]);
    await migrador.sinTenant(`DELETE FROM vt_identity WHERE id = ANY($1::uuid[])`, [[autora, colega, registradora]]);
    await migrador.sinTenant(`DELETE FROM person WHERE id = ANY($1::uuid[])`, [
      [personaAutora, personaColega, personaRegistradora],
    ]);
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
        expect(cuerpo.error?.message).toBe(QUIEN_PRESENTA_NO_DECIDE);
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
      expect(d.motivoNoPuedeDecidirAdmisibilidad).toBe(QUIEN_PRESENTA_NO_DECIDE);
      expect(d.motivoNoPuedeDecidirAdmisibilidad).toBe(await negativa(enRevision, SID_AUTORA_ST));
    });

    it("otra persona con el rol y el alcance de revisión: puede, sin motivo", async () => {
      const d = await ficha(enRevision, SID_MARIA_ST);
      expect(d.status).toBe("submitted");
      expect(d.puedeDecidirAdmisibilidad).toBe(true);
      expect(d.motivoNoPuedeDecidirAdmisibilidad).toBeNull();
    });

    it("un rol que no revisa, sin ser la autora: no puede, y el motivo es el del rol, dicho para un desafío ya enviado (H7)", async () => {
      const d = await ficha(enRevision, SID_COLEGA_EMPRESA);
      expect(d.access).toBe("owner");
      expect(d.puedeDecidirAdmisibilidad).toBe(false);
      const motivo = d.motivoNoPuedeDecidirAdmisibilidad;
      expect(motivo).toBe(MOTIVO_DE_ROL_EN_LA_FICHA);
      // El 403 del guard, para quien lo intenta, sigue siendo el suyo; los dos
      // empiezan igual y sólo la ficha deja de mandar a enviar lo ya enviado.
      const delGuard = await negativa(enRevision, SID_COLEGA_EMPRESA);
      expect(delGuard).toMatch(/Envíalo a revisión/);
      expect(motivo!.split(". ")[0]).toBe(delGuard.split(". ")[0]);
      // No presentó nada: su motivo es el del rol, no el de quien presenta.
      expect(motivo).not.toBe(QUIEN_PRESENTA_NO_DECIDE);
    });

    it("la autora en su propia empresa: manda el rol, igual que en el servidor (el guard responde antes)", async () => {
      const d = await ficha(enRevision, SID_AUTORA_EMPRESA);
      expect(d.puedeDecidirAdmisibilidad).toBe(false);
      expect(d.motivoNoPuedeDecidirAdmisibilidad).toBe(MOTIVO_DE_ROL_EN_LA_FICHA);
      expect(await negativa(enRevision, SID_AUTORA_EMPRESA)).not.toBe(QUIEN_PRESENTA_NO_DECIDE);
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

  // ──────────────────── E2: también quien registró la necesidad de origen
  /*
   * Concilio del 13-10-2026, tercera ronda, 5 de 5 (interina): «quien presenta
   * no decide» alcanza a quien REGISTRÓ LA NECESIDAD DE ORIGEN, no sólo a quien
   * creó el desafío. Aquí la registradora registra la necesidad como la
   * empresa, su COLEGA la convierte en desafío y lo envía, y la registradora
   * cambia de contexto a la Secretaría Técnica. Antes de E2 decidía: el
   * desafío no lo creó ella.
   */
  describe("E2 · quien registró la necesidad de origen tampoco decide", () => {
    /** Un desafío `submitted` por cada resultado, nacido de una necesidad de la registradora. */
    const deNecesidad = {} as Record<Resultado, string>;
    /** Otro, para la ficha. */
    let paraLaFicha: string;
    /** Un desafío directo de la empresa, para intentar colgarlo de una necesidad ajena (0102). */
    let directo: string;

    const TEXTOS = {
      objective: "reducir la pérdida de fruta antes del despacho",
      scope: "packing de Chillán, temporada 2027",
    };
    const altaDeNecesidad = async (organizacion: string, quien: string, nombre: string) =>
      (
        await migrador.comoOrg<{ id: string }>(
          organizacion,
          `INSERT INTO need (organization_id, created_by, title, description)
           VALUES ($1, $2, $3, 'pérdida de fruta antes del despacho') RETURNING id`,
          [organizacion, quien, `${MARCA} necesidad ${nombre}`],
        )
      ).rows[0]!.id;
    /** La colega convierte la necesidad de la registradora y envía el desafío. */
    const convertidoYEnviado = async (nombre: string) => {
      const necesidad = await altaDeNecesidad(ORG_ANDES_SPA, registradora, nombre);
      const res = await enviar(`/needs/${necesidad}/actions/convert`, SID_COLEGA_EMPRESA, {
        title: `${MARCA} de necesidad ${nombre}`,
        ...TEXTOS,
      });
      expect(res.status, await res.clone().text()).toBe(201);
      const id = (await json<Desafio>(res)).id;
      const envio = await enviar(`/challenges/${id}/actions/submit`, SID_COLEGA_EMPRESA);
      expect(envio.status, await envio.clone().text()).toBe(200);
      return id;
    };
    const origen = async (id: string) =>
      (
        await migrador.comoOrg<{ created_by: string; need_id: string | null }>(
          ORG_ANDES_SPA,
          `SELECT created_by, need_id FROM challenge WHERE id = $1`,
          [id],
        )
      ).rows[0]!;

    beforeAll(async () => {
      for (const resultado of RESULTADOS) deNecesidad[resultado] = await convertidoYEnviado(`para ${resultado}`);
      paraLaFicha = await convertidoYEnviado("para la ficha");

      const res = await enviar("/challenges", SID_COLEGA_EMPRESA, {
        title: `${MARCA} directo que no se cuelga de una necesidad ajena`,
        ...TEXTOS,
      });
      expect(res.status, await res.clone().text()).toBe(201);
      directo = (await json<Desafio>(res)).id;
    });

    it("la premisa: el desafío lo creó la colega, viene de una necesidad, y la registradora lo lee como Secretaría Técnica", async () => {
      for (const id of [...Object.values(deNecesidad), paraLaFicha]) {
        const fila = await origen(id);
        expect(fila.created_by).toBe(colega);
        expect(fila.need_id).not.toBeNull();
        const res = await pedir(`/challenges/${id}`, SID_REGISTRADORA_ST);
        expect(res.status, await res.clone().text()).toBe(200);
        expect((await json<Desafio>(res)).status).toBe("submitted");
      }
    });

    it.each(RESULTADOS)(
      "quien registró la necesidad y NO creó el desafío no decide «%s»: 403 y la fila sigue en revisión",
      async (resultado) => {
        const id = deNecesidad[resultado];
        const res = await revisar(id, SID_REGISTRADORA_ST, resultado);
        expect(res.status, await res.clone().text()).toBe(403);
        const cuerpo = await json<Envelope>(res);
        expect(cuerpo.error?.code).toBe("VT_AUTH_FORBIDDEN");
        expect(cuerpo.error?.message).toBe(QUIEN_PRESENTA_NO_DECIDE);

        const fila = await enLaBase(id);
        expect(fila.status).toBe("submitted");
        expect(fila.reviewed_by).toBeNull();
        expect(fila.closed_by).toBeNull();
        expect(fila.closure_reason).toBeNull();
        expect(fila.info_request).toBeNull();
        expect(await decisionesAnotadas(id)).toEqual([]);
      },
    );

    it("en la ficha y en la lista: `false`, con el mismo texto del 403, y sin identificadores de persona", async () => {
      const res = await pedir(`/challenges/${paraLaFicha}`, SID_REGISTRADORA_ST);
      const texto = await res.text();
      const d = JSON.parse(texto) as Desafio;
      expect(d.puedeDecidirAdmisibilidad).toBe(false);
      expect(d.motivoNoPuedeDecidirAdmisibilidad).toBe(QUIEN_PRESENTA_NO_DECIDE);
      expect(texto).not.toMatch(/created_?by|need_?legible/i);
      expect(texto).not.toContain(registradora);
      expect(texto).not.toContain(colega);

      const lista = await (await pedir("/challenges?limit=200", SID_REGISTRADORA_ST)).text();
      expect(lista).not.toMatch(/created_?by|need_?legible/i);
      const enLista = (JSON.parse(lista) as Desafio[]).find((x) => x.id === paraLaFicha);
      expect(enLista?.puedeDecidirAdmisibilidad).toBe(false);
      expect(enLista?.motivoNoPuedeDecidirAdmisibilidad).toBe(QUIEN_PRESENTA_NO_DECIDE);
    });

    it("a quien convirtió la necesidad, en su empresa, le sigue mandando el motivo del rol", async () => {
      const d = await json<Desafio>(await pedir(`/challenges/${paraLaFicha}`, SID_COLEGA_EMPRESA));
      expect(d.puedeDecidirAdmisibilidad).toBe(false);
      expect(d.motivoNoPuedeDecidirAdmisibilidad).toBeTypeOf("string");
      expect(d.motivoNoPuedeDecidirAdmisibilidad).not.toBe(QUIEN_PRESENTA_NO_DECIDE);
    });

    it.each(RESULTADOS)("una tercera persona gestora regional SÍ decide «%s»", async (resultado) => {
      const id = deNecesidad[resultado];
      const antes = await json<Desafio>(await pedir(`/challenges/${id}`, SID_MARIA_ST));
      expect(antes.puedeDecidirAdmisibilidad).toBe(true);
      expect(antes.motivoNoPuedeDecidirAdmisibilidad).toBeNull();
      const res = await revisar(id, SID_MARIA_ST, resultado);
      expect(res.status, await res.clone().text()).toBe(200);
      expect((await enLaBase(id)).status).toBe(ESTADO_TRAS[resultado]);
    });

    /*
     * Hasta la 0102 (#335 SB-1) aquí se montaba un desafío de Andes colgado de
     * una necesidad de OTRA empresa (`UPDATE challenge SET need_id = <ajena>`),
     * para medir que quien revisa, sin poder leer esa necesidad, falla cerrado
     * y no decide. Ese estado ya no existe: la clave compuesta
     * `challenge_need_misma_organizacion` obliga a que la necesidad sea de la
     * organización del desafío, y la lectura de quien revisa (0081/0082) abre
     * la necesidad de todo desafío enviado de esa organización, así que con la
     * 0102 quien lee el desafío lee su necesidad. Lo que se mide ahora es que
     * la base no deja montarlo, por ninguna de las dos vías, y QUÉ lo frena en
     * cada una (H2 del CONTRA de la pieza 1, acta del 15-10):
     *   · el UPDATE (reapuntar) lo frena el DISPARADOR de inmutabilidad
     *     `challenge_need_id_inmutable` (23514), antes de llegar a la clave: un
     *     `need_id` no cambia tras el alta, ni de nulo a un valor;
     *   · el INSERT (crearlo colgado de la ajena) lo frena la CLAVE compuesta
     *     `challenge_need_misma_organizacion` (23503).
     * Sin el disparador, el UPDATE lo frenaría la clave (23503); por eso se
     * comprueba el código y el nombre, no sólo que falle. La regla de fallar
     * cerrado sigue en el código y la cubre `quien-decide-admisibilidad.test.ts`
     * (`need_legible` distinto de `true` niega).
     */
    it("la base no admite un desafío colgado de una necesidad ajena (0102): reapuntarlo lo frena el disparador de inmutabilidad, y crearlo, la clave", async () => {
      const ajena = await altaDeNecesidad(ORG_AGRICOLA_LAS_VEGAS, CARLA_VT_IDENTITY, "que no se cuelga de Andes");
      const rechazo = async (p: Promise<unknown>) => {
        try {
          await p;
        } catch (e) {
          const err = e as { code?: string; constraint?: string };
          return `${err.code}-${err.constraint}`;
        }
        return "aceptado";
      };
      // El UPDATE: el disparador de inmutabilidad (0102), no la clave.
      expect(
        await rechazo(migrador.comoOrg(ORG_ANDES_SPA, `UPDATE challenge SET need_id = $2 WHERE id = $1`, [directo, ajena])),
      ).toBe("23514-challenge_need_id_inmutable");
      // El INSERT: la clave compuesta (0102); el disparador no actúa al crear.
      expect(
        await rechazo(
          migrador.comoOrg(
            ORG_ANDES_SPA,
            `INSERT INTO challenge (organization_id, need_id, created_by, title) VALUES ($1, $2, $3, $4)`,
            [ORG_ANDES_SPA, ajena, colega, `${MARCA} cruzado`],
          ),
        ),
      ).toBe("23503-challenge_need_misma_organizacion");
      expect((await origen(directo)).need_id).toBeNull();
    });
  });

  // ───────────────────────── E1: cómo se cerró, entre dos organizaciones
  /*
   * `closedAs` sale del historial de la organización DUEÑA, y quien revisa
   * desde otra organización no lo lee (RLS de `audit_event`). Para ella el dato
   * va en `null` —«no se informa»—: nunca «inadmisible» por omisión, y tampoco
   * cuando fue ella quien lo declaró. El recorrido dentro de una sola
   * organización está en `m03-ciclo-del-desafio-http`.
   */
  describe("E1 · closedAs, leído por la dueña y por quien revisa desde fuera", () => {
    type ConCierre = Desafio & { closedAs?: string | null };

    it("la empresa retira de la revisión su desafío: ella lee `withdrawn_from_review`; la Secretaría Técnica, `null` y nada de «inadmisible»", async () => {
      const id = await crearEnviado("enviado y retirado");
      const res = await enviar(`/challenges/${id}/actions/close`, SID_AUTORA_EMPRESA, {
        reason: "La empresa retiró el encargo por cambio de temporada.",
      });
      expect(res.status, await res.clone().text()).toBe(200);
      expect((await json<ConCierre>(res)).closedAs).toBe("withdrawn_from_review");
      for (const sid of [SID_AUTORA_EMPRESA, SID_COLEGA_EMPRESA]) {
        expect((await json<ConCierre>(await pedir(`/challenges/${id}`, sid))).closedAs).toBe("withdrawn_from_review");
      }

      const desdeFuera = await pedir(`/challenges/${id}`, SID_MARIA_ST);
      expect(desdeFuera.status, await desdeFuera.clone().text()).toBe(200);
      const texto = await desdeFuera.text();
      const d = JSON.parse(texto) as ConCierre;
      expect(d.status).toBe("closed");
      expect(d.access).toBe("admissibility_review");
      expect(d.closedAs).toBeNull();
      expect(texto).not.toMatch(/inadmis|rejected/i);
      // Y no quedó ningún evento de decisión: nadie lo declaró inadmisible.
      expect(await decisionesAnotadas(id)).toEqual([]);
    });

    it("la Secretaría Técnica lo declara inadmisible: la empresa lee `inadmissible`", async () => {
      const id = await crearEnviado("enviado y declarado inadmisible");
      const res = await revisar(id, SID_MARIA_ST, "inadmisible");
      expect(res.status, await res.clone().text()).toBe(200);
      // A quien decide desde fuera no se le informa: no lee el historial ajeno.
      expect((await json<ConCierre>(res)).closedAs).toBeNull();
      expect((await json<ConCierre>(await pedir(`/challenges/${id}`, SID_MARIA_ST))).closedAs).toBeNull();
      expect((await json<ConCierre>(await pedir(`/challenges/${id}`, SID_AUTORA_EMPRESA))).closedAs).toBe(
        "inadmissible",
      );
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
