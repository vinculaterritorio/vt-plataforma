/**
 * M04 — la Secretaría Técnica VENCE lo que envía (#368, migración 0101), por
 * HTTP y con PostgreSQL real.
 *
 * Las invitaciones que envía la Secretaría Técnica al gestionar el matching de
 * un desafío ajeno (0095) son de la EMPRESA dueña (`organization_id`, clave
 * compuesta de la 0089). La ruta global
 * `POST /collaboration-invitations/actions/expire-overdue` corre con el
 * inquilino y no las alcanza; desde #353 la empresa no la llama (403) ni la
 * base le deja escribir (0100). Resultado, medido el 15-10-2026 antes de #368:
 * la invitación vencida que envió la Secretaría Técnica le sigue apareciendo
 * «enviada» y la pantalla no le ofrece «Invitar de nuevo» (RF-010).
 *
 * Lo que se mide aquí, por el camino real del API:
 *   · el síntoma: con el plazo pasado, la ruta global le devuelve 0 a la
 *     Secretaría Técnica y la invitación sigue «enviada»;
 *   · el arreglo: la ruta por desafío
 *     (`POST /challenges/:id/collaboration-invitations/actions/expire-overdue`,
 *     la que llama la pantalla en modo gestión) la deja «expirada», sin tocar
 *     nada más de la fila; la Secretaría Técnica la ve vencida, la empresa
 *     también, y se invita de nuevo;
 *   · los negativos, con el 404 indistinguible: un operador de otra región y un
 *     operador sin región; la empresa dueña y una empresa ajena reciben el 403
 *     de la ruta (no gestionan), igual que para un desafío que no existe. Y la
 *     lectura de la empresa no escribe (H2 del CONTRA de #352).
 *
 * La base se ataca aparte, bajo `vt_app_runtime`, en
 * `db/tests/m04-la-secretaria-tecnica-vence-lo-que-envia.sql`.
 *
 * Las pruebas van EN ORDEN y cada una parte del estado que dejó la anterior.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import {
  MARIA_VT_IDENTITY,
  MEMBERSHIP_MARIA_ST_NUBLE,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  RODRIGO_VT_IDENTITY,
  ORG_ST_NUBLE,
  ORG_AGRICOLA_LAS_VEGAS,
  ORG_UBB,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

/** La Secretaría Técnica del seed (sin región): sólo revisa la admisibilidad. */
const SID_ST = "c3680000-0000-4000-8000-00000000a001";
/** La empresa dueña del desafío (propia, región Ñuble). */
const SID_EMPRESA = "c3680000-0000-4000-8000-00000000a002";
/** EL operador del recorrido: `gestor_regional` de un operador de Ñuble (propio). */
const SID_OPERADOR = "c3680000-0000-4000-8000-00000000a003";
/** Un operador de OTRA región (propio, Biobío). */
const SID_OTRO_OPERADOR = "c3680000-0000-4000-8000-00000000a004";
/** Un operador SIN región (propio): por D-13.4 no gestiona nada. */
const SID_OPERADOR_SIN_REGION = "c3680000-0000-4000-8000-00000000a005";
/** Una empresa ajena (la del seed). */
const SID_OTRA_EMPRESA = "c3680000-0000-4000-8000-00000000a006";

const MARCA = `ven-${Date.now().toString(36)}`;
const MENSAJE = "Nos interesa su laboratorio para la temporada 2027.";

interface Candidato {
  id: string;
  status: string;
  invitationId: string | null;
  invitationStatus: string | null;
}

describe("M04: la Secretaría Técnica vence lo que envía en nombre de la empresa (0101, #368)", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;

  const EMPRESA = randomUUID();
  const OPERADOR = randomUUID();
  const OTRO_OPERADOR = randomUUID();
  const OPERADOR_SIN_REGION = randomUUID();
  const alguien = () => ({ persona: randomUUID(), identidad: randomUUID(), membresia: randomUUID() });
  const propias = [
    { org: EMPRESA, kind: "empresa", region: "Ñuble", rol: "representante_empresarial", sid: SID_EMPRESA, ...alguien() },
    { org: OPERADOR, kind: "operador", region: "Ñuble", rol: "gestor_regional", sid: SID_OPERADOR, ...alguien() },
    { org: OTRO_OPERADOR, kind: "operador", region: "Biobío", rol: "gestor_regional", sid: SID_OTRO_OPERADOR, ...alguien() },
    { org: OPERADOR_SIN_REGION, kind: "operador", region: null, rol: "gestor_regional", sid: SID_OPERADOR_SIN_REGION, ...alguien() },
  ] as const;
  const PERSONA_OPERADOR = propias[1].identidad;

  let capUniversidad: string;
  let desafio: string;
  let candidato: string;
  let invitacion: string;
  /** La fila tal como se envió, para comprobar que vencerla no toca nada más. */
  let comoSeEnvio: Record<string, unknown>;

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json", ...(init.headers ?? {}) },
    });
  const enviar = (ruta: string, sid: string, cuerpo: unknown = {}) =>
    pedir(ruta, sid, { method: "POST", body: JSON.stringify(cuerpo) });
  const ok = async <T>(res: Response, esperado = 200): Promise<T> => {
    expect(res.status, await res.clone().text()).toBe(esperado);
    return (await res.json()) as T;
  };
  /** Una respuesta de error ENTERA, sin `correlationId`, que cambia con cada petición. */
  const comparable = async (res: Response) => {
    const cuerpo = (await res.json()) as { error?: Record<string, unknown> } & Record<string, unknown>;
    expect(typeof cuerpo.error?.correlationId, "el sobre de error trae su correlationId").toBe("string");
    const error = { ...(cuerpo.error ?? {}) };
    delete error.correlationId;
    return { status: res.status, tipo: res.headers.get("content-type"), cuerpo: { ...cuerpo, error } };
  };
  const vencer = (id: string, sid: string) =>
    enviar(`/challenges/${id}/collaboration-invitations/actions/expire-overdue`, sid);
  /** La invitación tal como la guarda la base, leída con el inquilino de la empresa dueña. */
  const fila = async (id: string) =>
    (
      await migrador.comoOrg<Record<string, unknown>>(
        EMPRESA,
        `SELECT status, message, sent_by, sent_at, expires_at, responded_at, response_note,
                responded_side, responded_by, organization_id, invited_organization_id, challenge_id
           FROM collaboration_invitation WHERE id = $1`,
        [id],
      )
    ).rows[0]!;
  const invitacionEnLaLista = async (sid: string) =>
    (await ok<Candidato[]>(await pedir(`/challenges/${desafio}/candidates`, sid))).find((c) => c.id === candidato);

  beforeAll(async () => {
    migrador = migradorConTenant(EMPRESA, URL_MIGRADOR);
    for (const o of propias) {
      await migrador.sinTenant(`INSERT INTO organization (id, legal_name, kind, region) VALUES ($1, $2, $3, $4)`, [
        o.org,
        `${MARCA} ${o.kind} ${o.region ?? "sin región"} ${o.org.slice(0, 6)}`,
        o.kind,
        o.region,
      ]);
      await migrador.sinTenant(`INSERT INTO person (id, full_name) VALUES ($1, $2)`, [o.persona, `${MARCA} persona`]);
      await migrador.sinTenant(`INSERT INTO vt_identity (id, person_id) VALUES ($1, $2)`, [o.identidad, o.persona]);
      await migrador.comoOrg(
        o.org,
        `INSERT INTO membership (id, vt_identity_id, organization_id, role, status) VALUES ($1, $2, $3, $4, 'active')`,
        [o.membresia, o.identidad, o.org, o.rol],
      );
    }
    capUniversidad = (
      await migrador.comoOrg<{ id: string }>(
        ORG_UBB,
        `INSERT INTO capability (organization_id, subject_type, title, visibility)
         VALUES ($1, 'organizacion', $2, 'ecosistema') RETURNING id`,
        [ORG_UBB, `${MARCA} Laboratorio de frío`],
      )
    ).rows[0]!.id;

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_ST, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_ST_NUBLE,
      membershipId: MEMBERSHIP_MARIA_ST_NUBLE,
    });
    for (const o of propias) {
      await svc.registerFixture(o.sid, { identityId: o.identidad, organizationId: o.org, membershipId: o.membresia });
    }
    await svc.registerFixture(SID_OTRA_EMPRESA, {
      identityId: RODRIGO_VT_IDENTITY,
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
    });

    // El desafío, por las rutas de verdad: la empresa lo crea y lo envía; la
    // Secretaría Técnica del seed lo declara admisible; la empresa lo abre.
    desafio = (
      await ok<{ id: string }>(
        await enviar("/challenges", SID_EMPRESA, {
          title: `${MARCA} Frío en poscosecha`,
          objective: "reducir la pérdida de fruta antes del despacho",
          scope: "packing de Chillán, temporada 2027",
        }),
        201,
      )
    ).id;
    await ok(await enviar(`/challenges/${desafio}/actions/submit`, SID_EMPRESA));
    await ok(await enviar(`/challenges/${desafio}/actions/review`, SID_ST, { outcome: "admisible" }));
    await ok(await enviar(`/challenges/${desafio}/actions/send-to-matching`, SID_EMPRESA));

    // La Secretaría Técnica de la región propone, pone en lista corta e invita.
    candidato = (
      await ok<Candidato>(
        await enviar(`/challenges/${desafio}/candidates`, SID_OPERADOR, {
          capabilityId: capUniversidad,
          origin: "manual",
          rationale: "Tienen cámara de frío experimental y equipo que ya trabajó con berries.",
        }),
        201,
      )
    ).id;
    await ok(await enviar(`/match-candidates/${candidato}/actions/shortlist`, SID_OPERADOR));
    invitacion = (
      await ok<{ id: string }>(
        await enviar(`/match-candidates/${candidato}/actions/invite`, SID_OPERADOR, { message: MENSAJE }),
        201,
      )
    ).id;

    // El reloj: nadie responde en catorce días. Lo adelanta el dueño de las
    // tablas con el inquilino de la empresa (por las rutas una invitación no
    // nace vencida, 0095 H3); `sent_at` también, por `vence_despues` (0014).
    await migrador.comoOrg(
      EMPRESA,
      `UPDATE collaboration_invitation
          SET sent_at = now() - interval '15 days', expires_at = now() - interval '1 day'
        WHERE id = $1`,
      [invitacion],
    );
    comoSeEnvio = await fila(invitacion);
  });

  afterAll(async () => {
    for (const org of [EMPRESA]) {
      await migrador.comoOrg(org, `DELETE FROM collaboration_invitation WHERE challenge_id = $1`, [desafio]);
      await migrador.comoOrg(org, `DELETE FROM match_candidate WHERE challenge_id = $1`, [desafio]);
      await migrador.comoOrg(org, `DELETE FROM challenge WHERE id = $1`, [desafio]);
    }
    await migrador.comoOrg(ORG_UBB, `DELETE FROM capability WHERE title LIKE $1`, [`${MARCA}%`]);
    const todas = propias.map((o) => o.org);
    for (const org of [...todas, ORG_ST_NUBLE, ORG_UBB, ORG_AGRICOLA_LAS_VEGAS]) {
      await migrador.comoOrg(
        org,
        `DELETE FROM audit_event WHERE organization_id = $1 AND (subject_id = $2 OR organization_id = ANY ($3::uuid[]))`,
        [org, desafio, todas],
      );
    }
    for (const o of propias) {
      await migrador.sinTenant(`DELETE FROM vt_session WHERE vt_identity_id = $1`, [o.identidad]);
      await migrador.comoOrg(o.org, `DELETE FROM membership WHERE id = $1`, [o.membresia]);
      await migrador.sinTenant(`DELETE FROM vt_identity WHERE id = $1`, [o.identidad]);
      await migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [o.persona]);
    }
    await migrador.sinTenant(`DELETE FROM organization WHERE id = ANY ($1::uuid[])`, [todas]);
    await migrador.end();
    await app.close();
    await closePool();
  });

  it("el síntoma: vencido el plazo, la Secretaría Técnica la ve «enviada», y la ruta global no la alcanza", async () => {
    expect(comoSeEnvio).toMatchObject({ status: "enviada", organization_id: EMPRESA, invited_organization_id: ORG_UBB });
    expect((await invitacionEnLaLista(SID_OPERADOR))?.invitationStatus).toBe("enviada");
    // La ruta global corre con el inquilino de la Secretaría Técnica: la
    // invitación es de la empresa.
    expect(await ok<{ expired: number }>(await enviar("/collaboration-invitations/actions/expire-overdue", SID_OPERADOR))).toEqual({
      expired: 0,
    });
    expect((await fila(invitacion)).status).toBe("enviada");
  });

  it("la lectura de la empresa no escribe (H2 del CONTRA de #352): ve «enviada» y la ruta de vencer le da 403", async () => {
    expect((await invitacionEnLaLista(SID_EMPRESA))?.invitationStatus).toBe("enviada");
    const res = await vencer(desafio, SID_EMPRESA);
    expect(res.status).toBe(403);
    expect((await fila(invitacion)).status).toBe("enviada");
  });

  it("un operador de otra región y uno sin región reciben el 404 de un desafío que no existe, y no la vencen", async () => {
    for (const sid of [SID_OTRO_OPERADOR, SID_OPERADOR_SIN_REGION]) {
      const real = await comparable(await vencer(desafio, sid));
      const inexistente = await comparable(await vencer(randomUUID(), sid));
      expect(real.status).toBe(404);
      expect(real, "404 indistinguible: el cuerpo entero, salvo el correlationId").toEqual(inexistente);
      // Y por la lectura, lo mismo: el matching de ese desafío no es suyo.
      expect(await comparable(await pedir(`/challenges/${desafio}/candidates`, sid))).toEqual(
        await comparable(await pedir(`/challenges/${randomUUID()}/candidates`, sid)),
      );
    }
    expect((await fila(invitacion)).status).toBe("enviada");
  });

  it("una empresa ajena recibe lo mismo para este desafío que para uno que no existe, y no la vence", async () => {
    const real = await comparable(await vencer(desafio, SID_OTRA_EMPRESA));
    expect(real.status).toBe(403);
    expect(real).toEqual(await comparable(await vencer(randomUUID(), SID_OTRA_EMPRESA)));
    expect(await comparable(await pedir(`/challenges/${desafio}/candidates`, SID_OTRA_EMPRESA))).toEqual(
      await comparable(await pedir(`/challenges/${randomUUID()}/candidates`, SID_OTRA_EMPRESA)),
    );
    expect((await fila(invitacion)).status).toBe("enviada");
  });

  it("el arreglo: la Secretaría Técnica de la región, por la ruta del desafío, la deja «expirada» y nada más", async () => {
    expect(await ok<{ expired: number }>(await vencer(desafio, SID_OPERADOR))).toEqual({ expired: 1 });
    const despues = await fila(invitacion);
    expect(despues).toEqual({ ...comoSeEnvio, status: "expirada" });
    expect(despues.sent_by).toBe(PERSONA_OPERADOR);
    expect(despues.message).toBe(MENSAJE);
    // Idempotente: una segunda vuelta no encuentra nada que vencer.
    expect(await ok<{ expired: number }>(await vencer(desafio, SID_OPERADOR))).toEqual({ expired: 0 });
  });

  it("la Secretaría Técnica la ve «expirada» y la empresa también, sin haber escrito nada", async () => {
    expect((await invitacionEnLaLista(SID_OPERADOR))?.invitationStatus).toBe("expirada");
    expect((await invitacionEnLaLista(SID_EMPRESA))?.invitationStatus).toBe("expirada");
  });

  it("y la Secretaría Técnica invita de nuevo (RF-010): la última es la nueva, «enviada»", async () => {
    const nueva = await ok<{ id: string; status: string }>(
      await enviar(`/match-candidates/${candidato}/actions/invite`, SID_OPERADOR, {}),
      201,
    );
    expect(nueva.status).toBe("enviada");
    const enLista = await invitacionEnLaLista(SID_OPERADOR);
    expect(enLista).toMatchObject({ invitationId: nueva.id, invitationStatus: "enviada" });
    expect((await fila(invitacion)).status).toBe("expirada");
  });
});
