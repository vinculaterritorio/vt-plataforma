/**
 * M04 — la Secretaría Técnica GESTIONA el matching de los desafíos publicados
 * de su región, por HTTP y con PostgreSQL real (migración 0095, #351).
 *
 * Decisión del dueño (13-10-2026, L-214): el matching de un desafío admisible y
 * enviado a matching por su empresa lo inicia y lo gestiona la Secretaría
 * Técnica. Esta fue la primera de tres piezas y era ADITIVA. Desde #353 (el
 * corte, 0100) la empresa LEE su lista corta y sus invitaciones y no gestiona
 * nada: el caso «la empresa dueña conserva todo» se reescribió A PROPÓSITO
 * para decir eso, y el de H2 mira la lista de la empresa cuando el candidato
 * llega a la lista corta.
 *
 * Lo que había, medido el 14-10-2026 sobre `main` + #360/#361: el
 * `gestor_regional` de la Secretaría Técnica abre la ficha de un desafío
 * publicado (la lee por el alcance de admisibilidad, 0082) y al pedir sus
 * candidatos recibe 404; proponer, también 404.
 *
 * Lo que se mide aquí es el recorrido entero por las rutas de verdad —buscar
 * compatibles, proponer, lista corta, descartar, invitar—, que la invitada lee
 * y responde lo que la Secretaría Técnica le envió, que la empresa lee la
 * lista corta y no gestiona (#353), que cada acto queda en la bitácora de quien actuó con su
 * persona, y los negativos con el 404 indistinguible: un operador de OTRA
 * región, una universidad, otra empresa, y un desafío en borrador, en revisión,
 * admisible sin abrir o cerrado. La base se ataca aparte, bajo
 * `vt_app_runtime`, en `db/tests/m04-la-secretaria-tecnica-gestiona-el-matching.sql`.
 *
 * REGIÓN DECLARADA POR LAS DOS (D-13.4, concilio del 14-10-2026). Las
 * organizaciones del recorrido son PROPIAS de la prueba, todas con su región
 * declarada o sin ella a propósito: la Secretaría Técnica del seed no declara
 * región y, por D-13.4, no gestiona nada; declararla en las del seed cambiaría
 * lo que leen otras suites. Se retiran al terminar. La del seed sólo hace lo que
 * ya hacía: revisar la admisibilidad (0081), que no exige región.
 *
 * SÓLO RESPONDE LA INVITADA (I-19, #357; la 0098 en la base). La invitación
 * que envía la Secretaría Técnica queda a nombre de la empresa, y la empresa no
 * la responde por la universidad (H1 del concilio del 14-10-2026); si la
 * invitada es la propia empresa, la responde ella, como invitada (#352). La Secretaría Técnica no
 * responde ninguna.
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
  ORG_UNACH,
  ORG_ST_NUBLE,
  ORG_AGRICOLA_LAS_VEGAS,
  CARLA_VT_IDENTITY,
  MEMBERSHIP_CARLA_UBB,
  ORG_UBB,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

/** La Secretaría Técnica del seed (sin región): sólo revisa la admisibilidad. */
const SID_ST = "c3510000-0000-4000-8000-00000000a001";
/** La empresa dueña del desafío (propia, región Ñuble). */
const SID_EMPRESA = "c3510000-0000-4000-8000-00000000a002";
/** Un operador de OTRA región (propio, Biobío). */
const SID_OTRO_OPERADOR = "c3510000-0000-4000-8000-00000000a003";
/** EL operador del recorrido: `gestor_regional` de un operador de Ñuble (propio). */
const SID_OPERADOR = "c3510000-0000-4000-8000-00000000a006";
/** Un operador SIN región (propio). */
const SID_OPERADOR_SIN_REGION = "c3510000-0000-4000-8000-00000000a007";
/** Una empresa SIN región (propia), con un desafío publicado. */
const SID_EMPRESA_SIN_REGION = "c3510000-0000-4000-8000-00000000a008";
/** La universidad cuya capacidad se invita. */
const SID_UNIVERSIDAD = "c3510000-0000-4000-8000-00000000a004";
/** Otra empresa, sin nada que ver con el desafío. */
const SID_OTRA_EMPRESA = "c3510000-0000-4000-8000-00000000a005";
/**
 * #353. La PERSONA del operador del recorrido, con una SEGUNDA membresía en la
 * empresa dueña (representante empresarial) y ese contexto activo: la regla no
 * se esquiva cambiando de contexto.
 */
const SID_DOBLE = "c3510000-0000-4000-8000-00000000a009";
/** Un organismo del Estado de la MISMA región que la empresa (propio; de #351 en main). */
const SID_ESTADO = "c3510000-0000-4000-8000-00000000a00a";

const MARCA = `mat-${Date.now().toString(36)}`;
const FUNDAMENTO = "Tienen cámara de frío experimental y equipo que ya trabajó con berries.";

interface Candidato {
  id: string;
  challengeId: string;
  capabilityId: string;
  status: string;
  invitationId: string | null;
  invitationStatus: string | null;
}
interface Invitacion {
  id: string;
  candidateId: string;
  status: string;
}
interface Compatible {
  capabilityId: string;
}

describe("M04: la Secretaría Técnica gestiona el matching de los desafíos publicados de su región (0095, #351)", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;

  /** Las organizaciones propias, cada una con una persona y su sesión. */
  const EMPRESA = randomUUID();
  const OTRO_OPERADOR = randomUUID();
  const OPERADOR = randomUUID();
  const OPERADOR_SIN_REGION = randomUUID();
  const ESTADO = randomUUID();
  const EMPRESA_SIN_REGION = randomUUID();
  const alguien = () => ({ persona: randomUUID(), identidad: randomUUID(), membresia: randomUUID() });
  const propias = [
    { org: EMPRESA, kind: "empresa", region: "Ñuble", rol: "representante_empresarial", sid: SID_EMPRESA, ...alguien() },
    { org: OTRO_OPERADOR, kind: "operador", region: "Biobío", rol: "gestor_regional", sid: SID_OTRO_OPERADOR, ...alguien() },
    { org: OPERADOR, kind: "operador", region: "Ñuble", rol: "gestor_regional", sid: SID_OPERADOR, ...alguien() },
    { org: OPERADOR_SIN_REGION, kind: "operador", region: null, rol: "gestor_regional", sid: SID_OPERADOR_SIN_REGION, ...alguien() },
    { org: EMPRESA_SIN_REGION, kind: "empresa", region: null, rol: "representante_empresarial", sid: SID_EMPRESA_SIN_REGION, ...alguien() },
    { org: ESTADO, kind: "estado", region: "Ñuble", rol: "gestor_regional", sid: SID_ESTADO, ...alguien() },
  ] as const;
  /** La persona del operador del recorrido: la que firma lo que él hace. */
  const PERSONA_OPERADOR = propias[2].identidad;
  /** #353: su segunda membresía, en la empresa. */
  const MEMBRESIA_DOBLE = randomUUID();

  let capUniversidad: string;
  let capOtra: string;
  let capTercera: string;
  /** Del propio operador: una institucional (la empresa no la lee) y una compartida. */
  let capOperadorInterna: string;
  let capOperadorCompartida: string;

  /** P: el del recorrido. B, R, A, C: borrador, en revisión, admisible sin abrir, cerrado. */
  let p: string;
  /** El publicado de la empresa SIN región. */
  let pSinRegion: string;
  let b: string;
  let r: string;
  let a: string;
  let c: string;
  const desafios: string[] = [];

  let candidatoDeLaST: string;
  let candidatoDescartado: string;
  let invitacion: string;

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json", ...(init.headers ?? {}) },
    });
  const enviar = (ruta: string, sid: string, cuerpo: unknown = {}, method = "POST") =>
    pedir(ruta, sid, { method, body: JSON.stringify(cuerpo) });
  const ok = async <T>(res: Response, esperado = 200): Promise<T> => {
    expect(res.status, await res.clone().text()).toBe(esperado);
    return (await res.json()) as T;
  };

  /**
   * Una respuesta de error, ENTERA y comparable: el código HTTP, el tipo de
   * contenido y todo el cuerpo menos `correlationId`, que cambia con cada
   * petición. «Indistinguible» es una propiedad del cuerpo entero.
   */
  const comparable = async (res: Response) => {
    const cuerpo = (await res.json()) as { error?: Record<string, unknown> } & Record<string, unknown>;
    expect(typeof cuerpo.error?.correlationId, "el sobre de error trae su correlationId").toBe("string");
    const error = { ...(cuerpo.error ?? {}) };
    delete error.correlationId;
    return { status: res.status, tipo: res.headers.get("content-type"), cuerpo: { ...cuerpo, error } };
  };

  /** Lo que responde cada ruta del matching sobre un desafío o un candidato que NO existen. */
  const varaDeLoQueNoExiste = async (sid: string) => {
    const desafio = randomUUID();
    const candidato = randomUUID();
    return {
      candidatos: await comparable(await pedir(`/challenges/${desafio}/candidates`, sid)),
      compatibles: await comparable(await pedir(`/challenges/${desafio}/compatible-capabilities`, sid)),
      proponer: await comparable(
        await enviar(`/challenges/${desafio}/candidates`, sid, {
          capabilityId: capOtra,
          origin: "manual",
          rationale: FUNDAMENTO,
        }),
      ),
      listaCorta: await comparable(await enviar(`/match-candidates/${candidato}/actions/shortlist`, sid)),
      descartar: await comparable(
        await enviar(`/match-candidates/${candidato}/actions/discard`, sid, { reason: "No calza con el alcance." }),
      ),
      invitar: await comparable(await enviar(`/match-candidates/${candidato}/actions/invite`, sid, {})),
    };
  };
  /** Lo mismo, sobre un desafío y un candidato que SÍ existen. */
  const loQueRecibe = async (sid: string, desafio: string, candidato: string) => ({
    candidatos: await comparable(await pedir(`/challenges/${desafio}/candidates`, sid)),
    compatibles: await comparable(await pedir(`/challenges/${desafio}/compatible-capabilities`, sid)),
    proponer: await comparable(
      await enviar(`/challenges/${desafio}/candidates`, sid, {
        capabilityId: capOtra,
        origin: "manual",
        rationale: FUNDAMENTO,
      }),
    ),
    listaCorta: await comparable(await enviar(`/match-candidates/${candidato}/actions/shortlist`, sid)),
    descartar: await comparable(
      await enviar(`/match-candidates/${candidato}/actions/discard`, sid, { reason: "No calza con el alcance." }),
    ),
    invitar: await comparable(await enviar(`/match-candidates/${candidato}/actions/invite`, sid, {})),
  });

  /** Un desafío de la empresa, llevado por las rutas de verdad hasta `hasta`. */
  const desafioHasta = async (
    titulo: string,
    hasta: "draft" | "submitted" | "admissible" | "published" | "closed",
    sidEmpresa = SID_EMPRESA,
  ): Promise<string> => {
    const SID_EMPRESA = sidEmpresa;
    const id = (
      await ok<{ id: string }>(
        await enviar("/challenges", SID_EMPRESA, {
          title: `${MARCA} ${titulo}`,
          objective: "reducir la pérdida de fruta antes del despacho",
          scope: "packing de Chillán, temporada 2027",
        }),
        201,
      )
    ).id;
    desafios.push(id);
    if (hasta === "draft") return id;
    await ok(await enviar(`/challenges/${id}/actions/submit`, SID_EMPRESA));
    if (hasta === "submitted") return id;
    await ok(await enviar(`/challenges/${id}/actions/review`, SID_ST, { outcome: "admisible" }));
    if (hasta === "admissible") return id;
    await ok(await enviar(`/challenges/${id}/actions/send-to-matching`, SID_EMPRESA));
    if (hasta === "published") return id;
    await ok(await enviar(`/challenges/${id}/actions/close`, SID_EMPRESA, { reason: "Resuelto con un proveedor local." }));
    return id;
  };

  /** Una fila tal como la guarda la base, leída con el inquilino de la empresa. */
  const filaDeLaEmpresa = async <T extends Record<string, unknown>>(sql: string, params: unknown[]) =>
    (await migrador.comoOrg<T>(EMPRESA, sql, params)).rows[0];

  /** Los eventos de matching de una organización sobre el desafío del recorrido. */
  const eventosDeMatching = async (org: string) =>
    (
      await migrador.comoOrg<{ event_type: string; actor_identity: string; detail: Record<string, unknown> }>(
        org,
        `SELECT event_type, actor_identity, detail
           FROM audit_event
          WHERE organization_id = $1 AND subject_id = $2
            AND event_type IN ('MatchCandidateProposed', 'MatchCandidateShortlisted',
                               'MatchCandidateDiscarded', 'CollaborationInvitationSent')
          ORDER BY occurred_at, id`,
        [org, p],
      )
    ).rows;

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

    const capacidad = async (org: string, titulo: string) =>
      (
        await migrador.comoOrg<{ id: string }>(
          org,
          `INSERT INTO capability (organization_id, subject_type, title, visibility)
           VALUES ($1, 'organizacion', $2, 'ecosistema') RETURNING id`,
          [org, titulo],
        )
      ).rows[0]!.id;
    capUniversidad = await capacidad(ORG_UBB, `${MARCA} Laboratorio de poscosecha`);
    capOtra = await capacidad(ORG_UNACH, `${MARCA} Grupo de agroindustria`);
    capTercera = await capacidad(ORG_UNACH, `${MARCA} Planta de procesos`);
    // Las del operador las planta el migrador: por las rutas sólo registra una
    // universidad (#330).
    capOperadorCompartida = await capacidad(OPERADOR, `${MARCA} Mesa técnica regional`);
    capOperadorInterna = (
      await migrador.comoOrg<{ id: string }>(
        OPERADOR,
        `INSERT INTO capability (organization_id, subject_type, title, visibility)
         VALUES ($1, 'organizacion', $2, 'institucional') RETURNING id`,
        [OPERADOR, `${MARCA} Mesa técnica interna`],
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
    await svc.registerFixture(SID_UNIVERSIDAD, {
      identityId: CARLA_VT_IDENTITY,
      organizationId: ORG_UBB,
      membershipId: MEMBERSHIP_CARLA_UBB,
    });
    // #353: la segunda membresía de la persona del operador, en la empresa.
    await migrador.comoOrg(
      EMPRESA,
      `INSERT INTO membership (id, vt_identity_id, organization_id, role, status) VALUES ($1, $2, $3, 'representante_empresarial', 'active')`,
      [MEMBRESIA_DOBLE, PERSONA_OPERADOR, EMPRESA],
    );
    await svc.registerFixture(SID_DOBLE, {
      identityId: PERSONA_OPERADOR,
      organizationId: EMPRESA,
      membershipId: MEMBRESIA_DOBLE,
    });
    await svc.registerFixture(SID_OTRA_EMPRESA, {
      identityId: RODRIGO_VT_IDENTITY,
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
    });

    p = await desafioHasta("Frío en poscosecha", "published");
    b = await desafioHasta("Borrador sin enviar", "draft");
    r = await desafioHasta("En revisión", "submitted");
    a = await desafioHasta("Admisible sin abrir", "admissible");
    c = await desafioHasta("Cerrado", "closed");
    pSinRegion = await desafioHasta("Publicado sin región", "published", SID_EMPRESA_SIN_REGION);
  });

  afterAll(async () => {
    // #353 (H2): también el operador, dueño de un desafío propio.
    const empresas = [EMPRESA, EMPRESA_SIN_REGION, OPERADOR];
    // En el orden de las claves: la invitación cuelga del candidato, el
    // candidato del desafío y de la capacidad. Todo es de la empresa dueña:
    // también lo que escribió el operador (0095).
    for (const org of empresas) {
      await migrador.comoOrg(org, `DELETE FROM collaboration_invitation WHERE challenge_id = ANY ($1::uuid[])`, [desafios]);
      await migrador.comoOrg(org, `DELETE FROM match_candidate WHERE challenge_id = ANY ($1::uuid[])`, [desafios]);
      await migrador.comoOrg(org, `DELETE FROM challenge WHERE id = ANY ($1::uuid[])`, [desafios]);
    }
    // La empresa también tiene una: la invitación a sí misma (I-19).
    for (const org of [ORG_UBB, ORG_UNACH, OPERADOR, EMPRESA]) {
      await migrador.comoOrg(org, `DELETE FROM capability WHERE title LIKE $1`, [`${MARCA}%`]);
    }
    const todas = propias.map((o) => o.org);
    for (const org of [...todas, ORG_ST_NUBLE, ORG_UBB, ORG_UNACH, ORG_AGRICOLA_LAS_VEGAS]) {
      await migrador.comoOrg(
        org,
        `DELETE FROM audit_event WHERE organization_id = $1 AND (subject_id = ANY ($2::uuid[]) OR organization_id = ANY ($3::uuid[]))`,
        [org, desafios, todas],
      );
    }
    await migrador.sinTenant(`DELETE FROM vt_session WHERE vt_identity_id = $1`, [PERSONA_OPERADOR]);
    await migrador.comoOrg(EMPRESA, `DELETE FROM membership WHERE id = $1`, [MEMBRESIA_DOBLE]);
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

  // -------------------------------------------------------------------------
  // El lado que debe pasar: el gestor_regional del operador, sobre el desafío
  // publicado de una empresa que alcanza.
  // -------------------------------------------------------------------------

  it("la Secretaría Técnica busca capacidades compatibles con el desafío publicado de la empresa", async () => {
    const compatibles = await ok<Compatible[]>(await pedir(`/challenges/${p}/compatible-capabilities`, SID_OPERADOR));
    expect(compatibles.map((k) => k.capabilityId)).toEqual(expect.arrayContaining([capUniversidad, capOtra]));
  });

  it("propone: el candidato nace propuesto, es de la EMPRESA y lo firma la persona de la Secretaría Técnica", async () => {
    const creado = await ok<Candidato>(
      await enviar(`/challenges/${p}/candidates`, SID_OPERADOR, {
        capabilityId: capUniversidad,
        origin: "manual",
        rationale: FUNDAMENTO,
      }),
      201,
    );
    candidatoDeLaST = creado.id;
    expect(creado).toMatchObject({ challengeId: p, capabilityId: capUniversidad, status: "propuesto" });
    const fila = await filaDeLaEmpresa<{ organization_id: string; created_by: string }>(
      `SELECT organization_id, created_by FROM match_candidate WHERE id = $1`,
      [candidatoDeLaST],
    );
    expect(fila).toEqual({ organization_id: EMPRESA, created_by: PERSONA_OPERADOR });
  });

  it("lo pasa a lista corta con su sello, y lo lista", async () => {
    const enLista = await ok<Candidato>(await enviar(`/match-candidates/${candidatoDeLaST}/actions/shortlist`, SID_OPERADOR));
    expect(enLista.status).toBe("en_shortlist");
    const fila = await filaDeLaEmpresa<{ shortlisted_by: string }>(
      `SELECT shortlisted_by FROM match_candidate WHERE id = $1`,
      [candidatoDeLaST],
    );
    expect(fila?.shortlisted_by).toBe(PERSONA_OPERADOR);

    const lista = await ok<Candidato[]>(await pedir(`/challenges/${p}/candidates`, SID_OPERADOR));
    expect(lista.map((k) => k.id)).toEqual([candidatoDeLaST]);
  });

  it("descarta, con motivo", async () => {
    candidatoDescartado = (
      await ok<Candidato>(
        await enviar(`/challenges/${p}/candidates`, SID_OPERADOR, { capabilityId: capOtra, origin: "manual", rationale: FUNDAMENTO }),
        201,
      )
    ).id;
    const descartado = await ok<Candidato>(
      await enviar(`/match-candidates/${candidatoDescartado}/actions/discard`, SID_OPERADOR, {
        reason: "No calza con el alcance del desafío.",
      }),
    );
    expect(descartado.status).toBe("descartado");
  });

  it("invita en nombre de la empresa: la invitación es de ella, la sella el motor y la envía la persona que actuó", async () => {
    const enviada = await ok<Invitacion>(
      await enviar(`/match-candidates/${candidatoDeLaST}/actions/invite`, SID_OPERADOR, {
        message: "Nos interesa su cámara de frío para la temporada 2027.",
      }),
      201,
    );
    invitacion = enviada.id;
    expect(enviada).toMatchObject({ candidateId: candidatoDeLaST, status: "enviada" });
    const fila = await filaDeLaEmpresa<Record<string, unknown>>(
      `SELECT organization_id, invited_organization_id, challenge_id, sent_by FROM collaboration_invitation WHERE id = $1`,
      [invitacion],
    );
    expect(fila).toEqual({
      organization_id: EMPRESA,
      invited_organization_id: ORG_UBB,
      challenge_id: p,
      sent_by: PERSONA_OPERADOR,
    });
  });

  it("RF-004 sigue en pie: no invita a un candidato que no está en lista corta", async () => {
    const propuesto = (
      await ok<Candidato>(
        await enviar(`/challenges/${p}/candidates`, SID_OPERADOR, { capabilityId: capTercera, origin: "ia", rationale: FUNDAMENTO }),
        201,
      )
    ).id;
    const res = await enviar(`/match-candidates/${propuesto}/actions/invite`, SID_OPERADOR, {});
    expect(res.status).toBe(409);
    const cuerpo = (await res.json()) as { error: { message: string } };
    expect(cuerpo.error.message).toContain("Sólo se invita a quien está en la lista corta");
  });

  it("cada acto queda en la bitácora de la Secretaría Técnica, con su persona y la empresa dueña; ninguno en la de la empresa", async () => {
    const deLaST = await eventosDeMatching(OPERADOR);
    expect(deLaST.map((e) => e.event_type)).toEqual([
      "MatchCandidateProposed",
      "MatchCandidateShortlisted",
      "MatchCandidateProposed",
      "MatchCandidateDiscarded",
      "CollaborationInvitationSent",
      "MatchCandidateProposed",
    ]);
    for (const e of deLaST) {
      expect(e.actor_identity, e.event_type).toBe(PERSONA_OPERADOR);
      expect(e.detail.organizationId, e.event_type).toBe(EMPRESA);
    }
    expect(await eventosDeMatching(EMPRESA)).toEqual([]);
  });

  /*
   * #352. La pantalla decide qué ofrece con `matchingAccess`, que calcula el
   * servidor con la MISMA política que las rutas de matching (la 0095). Se
   * mide aquí, contra esas rutas y con las mismas organizaciones: lo que la
   * ficha dice que se gestiona es lo que las rutas aceptan, y lo que dice que no,
   * lo que responden con 404.
   */
  it("#352: la ficha y el listado dicen qué hace cada organización con el matching, con la misma regla que las rutas", async () => {
    type Ficha = { id: string; access: string; matchingAccess: string | null };
    const ficha = async (desafio: string, sid: string) => ok<Ficha>(await pedir(`/challenges/${desafio}`, sid));

    // Gestiona: el operador de la región de la empresa, sobre lo publicado.
    expect(await ficha(p, SID_OPERADOR)).toMatchObject({ access: "admissibility_review", matchingAccess: "manage" });
    // Lo sigue: la dueña lee la lista corta y las invitaciones.
    expect(await ficha(p, SID_EMPRESA)).toMatchObject({ access: "owner", matchingAccess: "shortlist" });
    // La invitada no lee el matching del desafío: lee su invitación.
    expect(await ficha(p, SID_UNIVERSIDAD)).toMatchObject({ access: "invitation", matchingAccess: null });
    // La Secretaría Técnica del seed LEE el desafío (la 0081 no exige región)
    // y NO gestiona su matching (la 0095 sí): sus rutas le dan 404, y la ficha
    // no se lo ofrece.
    expect(await ficha(p, SID_ST)).toMatchObject({ access: "admissibility_review", matchingAccess: null });
    expect((await pedir(`/challenges/${p}/candidates`, SID_ST)).status).toBe(404);
    // En revisión, el operador lo lee para decidir; su matching todavía no existe.
    expect(await ficha(r, SID_OPERADOR)).toMatchObject({ access: "admissibility_review", matchingAccess: null });
    expect((await pedir(`/challenges/${r}/candidates`, SID_OPERADOR)).status).toBe(404);
    // Publicado por una empresa SIN región: lo lee (0081) y no lo gestiona (D-13.4).
    expect(await ficha(pSinRegion, SID_OPERADOR)).toMatchObject({ matchingAccess: null });
    expect((await pedir(`/challenges/${pSinRegion}/candidates`, SID_OPERADOR)).status).toBe(404);

    // El listado lo dice fila por fila, con la misma regla: es el camino por el
    // que la Secretaría Técnica llega a la ficha.
    const lista = await ok<Ficha[]>(await pedir(`/challenges?limit=100`, SID_OPERADOR));
    const enLista = (id: string) => lista.find((f) => f.id === id);
    expect(enLista(p), "el publicado de su región está en su listado").toMatchObject({ matchingAccess: "manage" });
    expect(enLista(r)).toMatchObject({ matchingAccess: null });
    expect(enLista(pSinRegion)).toMatchObject({ matchingAccess: null });
    const deLaEmpresa = await ok<Ficha[]>(await pedir(`/challenges?limit=100`, SID_EMPRESA));
    expect(deLaEmpresa.find((f) => f.id === p)).toMatchObject({ matchingAccess: "shortlist" });
  });

  it("H1: la empresa no responde por la universidad lo que la Secretaría Técnica envió a su nombre (403 de I-19), la Secretaría Técnica tampoco (404), y no queda nada escrito", async () => {
    const deLaEmpresa = await enviar(`/collaboration-invitations/${invitacion}/actions/respond`, SID_EMPRESA, {
      response: "aceptada",
    });
    expect(deLaEmpresa.status).toBe(403);
    const cuerpo = (await deLaEmpresa.json()) as { error: { code: string; message: string } };
    expect(cuerpo.error.code).toBe("VT_AUTH_FORBIDDEN");
    expect(cuerpo.error.message).toContain("la responde la organización invitada");

    const deLaST = await comparable(
      await enviar(`/collaboration-invitations/${invitacion}/actions/respond`, SID_OPERADOR, { response: "aceptada" }),
    );
    const inventada = await comparable(
      await enviar(`/collaboration-invitations/${randomUUID()}/actions/respond`, SID_OPERADOR, { response: "aceptada" }),
    );
    expect(deLaST).toEqual(inventada);

    const fila = await filaDeLaEmpresa<Record<string, unknown>>(
      `SELECT status, responded_side, responded_by, responded_at FROM collaboration_invitation WHERE id = $1`,
      [invitacion],
    );
    expect(fila).toEqual({ status: "enviada", responded_side: null, responded_by: null, responded_at: null });
    for (const org of [EMPRESA, OPERADOR]) {
      const eventos = await migrador.comoOrg(
        org,
        `SELECT 1 FROM audit_event WHERE organization_id = $1 AND subject_id = $2 AND event_type = 'CollaborationInvitationAnswered'`,
        [org, p],
      );
      expect(eventos.rowCount, `sin rastro de respuesta en la bitácora de ${org === EMPRESA ? "la empresa" : "la ST"}`).toBe(0);
    }
  });

  it("la universidad invitada lee el desafío y responde la invitación que le envió la Secretaría Técnica", async () => {
    const ficha = await ok<{ id: string; access: string }>(await pedir(`/challenges/${p}`, SID_UNIVERSIDAD));
    expect(ficha).toMatchObject({ id: p, access: "invitation" });
    const respondida = await ok<{ status: string; respondedBy: string }>(
      await enviar(`/collaboration-invitations/${invitacion}/actions/respond`, SID_UNIVERSIDAD, { response: "aceptada" }),
    );
    expect(respondida).toMatchObject({ status: "aceptada", respondedBy: "invited" });
  });

  /*
   * #353 (0100). REESCRITO A PROPÓSITO. Hasta el corte: «la empresa dueña
   * conserva todo: ve lo que hizo la Secretaría Técnica, y propone, pone en
   * lista corta e invita ella misma». Desde el corte (L-214, «Lista corta e
   * invitaciones») la empresa ve la lista corta con el estado de cada
   * invitación, y cada ruta de gestión le responde 403 con una frase que dice
   * qué pasó y a quién pedírselo. No queda nada escrito.
   */
  it("EL CORTE: la empresa dueña lee la lista corta y sus invitaciones, y cada ruta de gestión le responde 403", async () => {
    const lista = await ok<Candidato[]>(await pedir(`/challenges/${p}/candidates`, SID_EMPRESA));
    expect(lista.map((k) => k.id), "sólo la lista corta: ni el propuesto ni el descartado").toEqual([candidatoDeLaST]);
    expect(lista[0]).toMatchObject({ status: "en_shortlist", invitationId: invitacion, invitationStatus: "aceptada" });
    expect(lista.some((k) => k.id === candidatoDescartado)).toBe(false);

    // Una cuarta capacidad, para no chocar con las que ya están propuestas.
    const cuarta = (
      await migrador.comoOrg<{ id: string }>(
        ORG_UBB,
        `INSERT INTO capability (organization_id, subject_type, title, visibility)
         VALUES ($1, 'organizacion', $2, 'ecosistema') RETURNING id`,
        [ORG_UBB, `${MARCA} Centro de biomateriales`],
      )
    ).rows[0]!.id;
    const negadas = {
      compatibles: await pedir(`/challenges/${p}/compatible-capabilities`, SID_EMPRESA),
      proponer: await enviar(`/challenges/${p}/candidates`, SID_EMPRESA, { capabilityId: cuarta, origin: "manual", rationale: FUNDAMENTO }),
      listaCorta: await enviar(`/match-candidates/${candidatoDescartado}/actions/shortlist`, SID_EMPRESA),
      descartar: await enviar(`/match-candidates/${candidatoDeLaST}/actions/discard`, SID_EMPRESA, { reason: "No calza con el alcance." }),
      invitar: await enviar(`/match-candidates/${candidatoDeLaST}/actions/invite`, SID_EMPRESA, {}),
      caducar: await enviar(`/collaboration-invitations/actions/expire-overdue`, SID_EMPRESA),
      // Responder COMO QUIEN INVITA la invitación que se envió a la universidad:
      // 403 del servicio (I-19). La ruta ya no es de `match.manage`.
      responder: await enviar(`/collaboration-invitations/${invitacion}/actions/respond`, SID_EMPRESA, { response: "rechazada" }),
    };
    const frase = "El matching de los desafíos lo gestiona la Secretaría Técnica de tu región";
    for (const [ruta, res] of Object.entries(negadas)) {
      const cuerpo = (await res.json()) as { error: { code: string; message: string } };
      expect(res.status, ruta).toBe(403);
      expect(cuerpo.error.code, ruta).toBe("VT_AUTH_FORBIDDEN");
      // Qué pasó y qué hacer, sin nombres internos.
      expect(cuerpo.error.message, ruta).not.toMatch(/match\.manage|gestor_regional|operador|_/);
      if (ruta === "responder") {
        // El de I-19, del servicio: responde la invitada.
        expect(cuerpo.error.message, ruta).toMatch(/invitada/);
      } else {
        expect(cuerpo.error.message, ruta).toContain(frase);
        expect(cuerpo.error.message, ruta).toContain("lista corta");
      }
    }

    const escrito = await migrador.comoOrg<{ n: string }>(
      EMPRESA,
      `SELECT count(*) AS n FROM match_candidate WHERE challenge_id = $1 AND capability_id = $2`,
      [p, cuarta],
    );
    expect(escrito.rows[0]!.n, "no quedó nada escrito").toBe("0");
    const sigue = await filaDeLaEmpresa<{ status: string }>(
      `SELECT status FROM collaboration_invitation WHERE id = $1`,
      [invitacion],
    );
    expect(sigue?.status, "la invitación sigue como la dejó la universidad").toBe("aceptada");
  });

  it("DOS MEMBRESÍAS: la persona que gestiona desde la ST, con el contexto de la empresa, lee lo que lee la empresa y no gestiona (#353)", async () => {
    const lista = await ok<Candidato[]>(await pedir(`/challenges/${p}/candidates`, SID_DOBLE));
    expect(lista.map((k) => k.status).every((st) => st === "en_shortlist"), "con el contexto de la empresa, sólo la lista corta").toBe(true);
    const cuarta = (
      await migrador.comoOrg<{ id: string }>(
        ORG_UBB,
        `INSERT INTO capability (organization_id, subject_type, title, visibility)
         VALUES ($1, 'organizacion', $2, 'ecosistema') RETURNING id`,
        [ORG_UBB, `${MARCA} Planta piloto de envases`],
      )
    ).rows[0]!.id;
    const res = await enviar(`/challenges/${p}/candidates`, SID_DOBLE, { capabilityId: cuarta, origin: "manual", rationale: FUNDAMENTO });
    expect(res.status, await res.clone().text()).toBe(403);
    // Y con el contexto de la ST, la MISMA persona sí propone.
    const conLaST = await enviar(`/challenges/${p}/candidates`, SID_OPERADOR, { capabilityId: cuarta, origin: "manual", rationale: FUNDAMENTO });
    expect(conLaST.status, await conLaST.clone().text()).toBe(201);
    const fila = await filaDeLaEmpresa<{ created_by: string }>(
      `SELECT created_by FROM match_candidate WHERE challenge_id = $1 AND capability_id = $2`,
      [p, cuarta],
    );
    expect(fila?.created_by).toBe(PERSONA_OPERADOR);
  });

  it("H2: el operador no propone a nombre de la empresa una capacidad suya que la empresa no puede ver: 409 con qué hacer", async () => {
    const res = await enviar(`/challenges/${p}/candidates`, SID_OPERADOR, {
      capabilityId: capOperadorInterna,
      origin: "manual",
      rationale: FUNDAMENTO,
    });
    expect(res.status).toBe(409);
    const cuerpo = (await res.json()) as { error: { code: string; message: string } };
    expect(cuerpo.error.code).toBe("VT_CONFLICT");
    expect(cuerpo.error.message).toContain("no está compartida con la organización dueña del desafío");
    // Sin nombres internos: ni la restricción, ni la tabla, ni la columna.
    expect(cuerpo.error.message).not.toMatch(/match_candidate|capability|visibility|organization_id|_/);
    const filas = await migrador.comoOrg(
      EMPRESA,
      `SELECT 1 FROM match_candidate WHERE challenge_id = $1 AND capability_id = $2`,
      [p, capOperadorInterna],
    );
    expect(filas.rowCount, "no quedó nada escrito").toBe(0);
  });

  it("H2: una capacidad propia y COMPARTIDA sí la propone («sin regla por ahora»), y la empresa la ve en su lista corta", async () => {
    const creado = await ok<Candidato>(
      await enviar(`/challenges/${p}/candidates`, SID_OPERADOR, {
        capabilityId: capOperadorCompartida,
        origin: "manual",
        rationale: FUNDAMENTO,
      }),
      201,
    );
    // #384 (I-33, opción B). En la respuesta de UNA ACCIÓN la marca no se
    // calcula: va `null`, como `capabilityVisible`. La decide el listado.
    expect((creado as Candidato & { offeredByManager: boolean | null }).offeredByManager).toBeNull();
    // #353: mientras está PROPUESTO la empresa no lo ve (L-214)…
    const antes = await ok<Candidato[]>(await pedir(`/challenges/${p}/candidates`, SID_EMPRESA));
    expect(antes.map((k) => k.id)).not.toContain(creado.id);
    // …y cuando la Secretaría Técnica lo pasa a la lista corta, sí, con su capacidad.
    await ok(await enviar(`/match-candidates/${creado.id}/actions/shortlist`, SID_OPERADOR));
    type ConMarca = Candidato & { offeredByManager: boolean | null };
    const despues = await ok<ConMarca[]>(await pedir(`/challenges/${p}/candidates`, SID_EMPRESA));
    expect(despues.find((k) => k.id === creado.id)).toMatchObject({ status: "en_shortlist", capabilityId: capOperadorCompartida });
    /*
     * #384 (I-33, opción B): la empresa ve la marca —la Secretaría Técnica es
     * también la oferente— en el candidato de la capacidad propia, y NO la ve
     * en el de la universidad. La ST, que gestiona, la ve igual: la calcula el
     * servidor para quien lee, no quien pregunta.
     */
    expect(despues.find((k) => k.id === creado.id)!.offeredByManager, "la empresa ve la marca en la capacidad propia de la ST").toBe(true);
    expect(
      despues.find((k) => k.id === candidatoDeLaST)!.offeredByManager,
      "con una capacidad ajena no hay marca",
    ).toBe(false);
    const deLaST = await ok<ConMarca[]>(await pedir(`/challenges/${p}/candidates`, SID_OPERADOR));
    expect(deLaST.find((k) => k.id === creado.id)!.offeredByManager, "la ST también la ve en su gestión").toBe(true);
  });

  /*
   * CONTRA de #351. Un candidato de una capacidad SUYA e institucional: la
   * Secretaría Técnica no puede leerla (0013). Con un JOIN obligatorio contra
   * `capability`, ese candidato desaparecía sin aviso de la lista de la
   * Secretaría, que gestionaba sobre una lista incompleta sin saberlo. Ahora
   * aparece, sin los datos de la capacidad y con la marca que lo dice; la
   * lectura de la capacidad NO se abre.
   */
  it("un candidato con capacidad institucional de la empresa: la empresa lo ve con su título; la Secretaría Técnica también lo ve, sin título y marcado como no visible", async () => {
    const titulo = `${MARCA} Laboratorio interno de la empresa`;
    const capInterna = (
      await migrador.comoOrg<{ id: string }>(
        EMPRESA,
        `INSERT INTO capability (organization_id, subject_type, title, visibility)
         VALUES ($1, 'organizacion', $2, 'institucional') RETURNING id`,
        [EMPRESA, titulo],
      )
    ).rows[0]!.id;
    /*
     * #353 (el corte, 0100). La empresa ya no propone ni pone en lista corta,
     * y sólo LEE sus candidatos en lista corta. El caso de #351 se conserva
     * plantando el candidato con el migrador —como lo dejaba la empresa antes
     * del corte, o como queda un dato anterior—, ya en lista corta, que es lo
     * que la empresa ve. Lo que mide no cambia: la empresa lo ve con su título
     * y la Secretaría, sin título y marcado.
     */
    const candidato = (
      await migrador.comoOrg<{ id: string }>(
        EMPRESA,
        `INSERT INTO match_candidate (organization_id, challenge_id, capability_id, origin, rationale,
                                      status, shortlisted_by, shortlisted_at, created_by)
         VALUES ($1, $2, $3, 'manual', $4, 'en_shortlist', $5, now(), $5) RETURNING id`,
        [EMPRESA, p, capInterna, FUNDAMENTO, propias[0].identidad],
      )
    ).rows[0]!.id;

    type ConCapacidad = Candidato & {
      capabilityTitle: string | null;
      organizationName: string | null;
      subjectType: string | null;
      capabilityVisible: boolean | null;
    };
    const deLaEmpresa = await ok<ConCapacidad[]>(await pedir(`/challenges/${p}/candidates`, SID_EMPRESA));
    expect(deLaEmpresa.find((k) => k.id === candidato)).toMatchObject({
      capabilityId: capInterna,
      capabilityTitle: titulo,
      capabilityVisible: true,
    });

    const deLaST = await ok<ConCapacidad[]>(await pedir(`/challenges/${p}/candidates`, SID_OPERADOR));
    const visto = deLaST.find((k) => k.id === candidato);
    expect(visto, "la Secretaría Técnica no pierde el candidato de su lista").toBeDefined();
    expect(visto).toMatchObject({
      capabilityId: capInterna,
      status: "en_shortlist",
      capabilityTitle: null,
      organizationName: null,
      subjectType: null,
      capabilityVisible: false,
    });
    // Nada de la capacidad viaja en la respuesta de la Secretaría.
    expect(JSON.stringify(deLaST)).not.toContain(titulo);
    // Las que sí lee, siguen con su título y su marca.
    expect(deLaST.filter((k) => k.id !== candidato).every((k) => k.capabilityVisible === true && k.capabilityTitle !== null)).toBe(true);
    // Y la lectura de la capacidad sigue cerrada para ella.
    const lectura = await pedir(`/capabilities/${capInterna}`, SID_OPERADOR);
    expect(lectura.status).toBe(404);
  });

  /*
   * #384 (I-33, opción B; concilio del 15-10-2026). La Secretaría Técnica se
   * propone, invita y acepta a sí misma una capacidad propia: ninguna de las
   * tres cosas se bloquea, y la MARCA —«la Secretaría Técnica es también la
   * oferente»— la ve la empresa en su lista corta y junto a la invitación. El
   * CONTRA condicionó la opción B a que la empresa tenga un punto de decisión
   * DESPUÉS de ver la marca: aquí decide cerrando su propio desafío, y el API
   * responde 200 — la marca no introduce un 409 que la prevenga. El recorrido
   * va sobre un desafío nuevo, para no tocar el `p` que siguen usando las
   * demás pruebas.
   */
  it("#384 (I-33, opción B): la Secretaría Técnica se propone, invita y se acepta a sí misma una capacidad propia; la empresa ve la marca y decide después, con la transición abierta", async () => {
    const desafio = await desafioHasta("Suelo y riego del predio", "published");

    // La ST propone SU capacidad compartida (hoy: «sin regla por ahora», #351 H2).
    const candidato = (
      await ok<Candidato>(
        await enviar(`/challenges/${desafio}/candidates`, SID_OPERADOR, {
          capabilityId: capOperadorCompartida,
          origin: "manual",
          rationale: FUNDAMENTO,
        }),
        201,
      )
    ).id;
    await ok(await enviar(`/match-candidates/${candidato}/actions/shortlist`, SID_OPERADOR));

    type ConMarca = Candidato & { offeredByManager: boolean | null };
    // La empresa ve la marca en su lista corta.
    const deLaEmpresa = await ok<ConMarca[]>(await pedir(`/challenges/${desafio}/candidates`, SID_EMPRESA));
    expect(deLaEmpresa.find((k) => k.id === candidato)!.offeredByManager, "la empresa ve la marca en su lista corta").toBe(true);

    // La ST invita: la invitada es ella misma, la oferente. Y se acepta a sí
    // misma: la transición sigue abierta (200), sin bloqueo por la marca.
    const invitacion = await ok<Invitacion>(
      await enviar(`/match-candidates/${candidato}/actions/invite`, SID_OPERADOR, {}),
      201,
    );
    expect(
      await filaDeLaEmpresa<{ invited_organization_id: string }>(
        `SELECT invited_organization_id FROM collaboration_invitation WHERE id = $1`,
        [invitacion.id],
      ),
    ).toEqual({ invited_organization_id: OPERADOR });
    const respondida = await ok<{ status: string; respondedBy: string }>(
      await enviar(`/collaboration-invitations/${invitacion.id}/actions/respond`, SID_OPERADOR, { response: "aceptada" }),
    );
    expect(respondida).toMatchObject({ status: "aceptada", respondedBy: "invited" });

    // Y la empresa ve la marca JUNTO a la invitación aceptada.
    const otraVez = await ok<ConMarca[]>(await pedir(`/challenges/${desafio}/candidates`, SID_EMPRESA));
    expect(otraVez.find((k) => k.id === candidato)).toMatchObject({
      offeredByManager: true,
      invitationStatus: "aceptada",
    });

    // El punto de decisión de la empresa sigue abierto tras ver la marca: cierra
    // su desafío y el API responde 200. Lo que decide la empresa, con el dato
    // en pantalla, no lo bloquea la marca.
    await ok(
      await enviar(`/challenges/${desafio}/actions/close`, SID_EMPRESA, {
        reason: "Prefiere un equipo sin conflicto de interés.",
      }),
    );

    // Los cuatro actos quedan en la bitácora de la ST con la MISMA persona y la
    // marca `selfOffer` — la issue lo preguntaba: una sola persona puede hacer
    // las tres cosas, y ahora la bitácora lo deja explícito.
    const eventos = await migrador.comoOrg<{
      event_type: string;
      actor_identity: string;
      detail: Record<string, unknown>;
    }>(
      OPERADOR,
      `SELECT event_type, actor_identity, detail
         FROM audit_event
        WHERE organization_id = $1 AND subject_id = $2
          AND event_type IN ('MatchCandidateProposed', 'MatchCandidateShortlisted',
                             'CollaborationInvitationSent', 'CollaborationInvitationAnswered')
        ORDER BY occurred_at, id`,
      [OPERADOR, desafio],
    );
    expect(eventos.rows.map((e) => e.event_type)).toEqual([
      "MatchCandidateProposed",
      "MatchCandidateShortlisted",
      "CollaborationInvitationSent",
      "CollaborationInvitationAnswered",
    ]);
    for (const e of eventos.rows) {
      expect(e.actor_identity, e.event_type).toBe(PERSONA_OPERADOR);
      expect(e.detail.selfOffer, `${e.event_type} lleva la marca`).toBe(true);
    }

    // Otra empresa no ve nada: el mismo 404 de siempre.
    expect((await pedir(`/challenges/${desafio}/candidates`, SID_OTRA_EMPRESA)).status).toBe(404);
  });

  // -------------------------------------------------------------------------
  // Los negativos: el mismo 404, cuerpo entero, que lo que no existe.

  it("D-13.4: el operador de Ñuble no gestiona el desafío de una empresa SIN región: 404 indistinguible", async () => {
    const vara = await varaDeLoQueNoExiste(SID_OPERADOR);
    const visto = {
      candidatos: await comparable(await pedir(`/challenges/${pSinRegion}/candidates`, SID_OPERADOR)),
      compatibles: await comparable(await pedir(`/challenges/${pSinRegion}/compatible-capabilities`, SID_OPERADOR)),
      proponer: await comparable(
        await enviar(`/challenges/${pSinRegion}/candidates`, SID_OPERADOR, {
          capabilityId: capOtra,
          origin: "manual",
          rationale: FUNDAMENTO,
        }),
      ),
    };
    expect(visto).toEqual({ candidatos: vara.candidatos, compatibles: vara.compatibles, proponer: vara.proponer });
  });

  it("D-13.4: un operador SIN región no gestiona el de una empresa que sí la declara: 404 indistinguible en las seis rutas", async () => {
    expect(await loQueRecibe(SID_OPERADOR_SIN_REGION, p, candidatoDeLaST)).toEqual(
      await varaDeLoQueNoExiste(SID_OPERADOR_SIN_REGION),
    );
  });

  it("D-13.4: la Secretaría Técnica del seed, que no declara región, tampoco: 404 indistinguible", async () => {
    expect(await loQueRecibe(SID_ST, p, candidatoDeLaST)).toEqual(await varaDeLoQueNoExiste(SID_ST));
  });

  // -------------------------------------------------------------------------

  it("un operador de OTRA región no alcanza el matching: 404 indistinguible en las seis rutas", async () => {
    expect(await loQueRecibe(SID_OTRO_OPERADOR, p, candidatoDeLaST)).toEqual(await varaDeLoQueNoExiste(SID_OTRO_OPERADOR));
  });

  it("una universidad —la misma que fue invitada— no gestiona el matching: 404 indistinguible", async () => {
    expect(await loQueRecibe(SID_UNIVERSIDAD, p, candidatoDeLaST)).toEqual(await varaDeLoQueNoExiste(SID_UNIVERSIDAD));
  });

  it("un organismo del Estado de la MISMA región, con gestor_regional, tampoco: 404 indistinguible en las seis rutas", async () => {
    // El rol es el del operador y la región también: lo que lo deja fuera es
    // el tipo de organización (el gobierno regional observa, no gestiona:
    // #331). En la base lo mide MAT-21 de la suite SQL.
    expect(await loQueRecibe(SID_ESTADO, p, candidatoDeLaST)).toEqual(await varaDeLoQueNoExiste(SID_ESTADO));
  });

  it("otra empresa tampoco: 404 indistinguible", async () => {
    expect(await loQueRecibe(SID_OTRA_EMPRESA, p, candidatoDeLaST)).toEqual(await varaDeLoQueNoExiste(SID_OTRA_EMPRESA));
  });

  it("la Secretaría Técnica no alcanza por esta vía un borrador, uno en revisión, uno admisible sin abrir ni uno cerrado", async () => {
    const vara = await varaDeLoQueNoExiste(SID_OPERADOR);
    for (const [cual, id] of [
      ["borrador", b],
      ["en revisión", r],
      ["admisible sin abrir", a],
      ["cerrado", c],
    ] as const) {
      const visto = {
        candidatos: await comparable(await pedir(`/challenges/${id}/candidates`, SID_OPERADOR)),
        compatibles: await comparable(await pedir(`/challenges/${id}/compatible-capabilities`, SID_OPERADOR)),
        proponer: await comparable(
          await enviar(`/challenges/${id}/candidates`, SID_OPERADOR, { capabilityId: capOtra, origin: "manual", rationale: FUNDAMENTO }),
        ),
      };
      expect(visto, cual).toEqual({ candidatos: vara.candidatos, compatibles: vara.compatibles, proponer: vara.proponer });
    }
  });

  it("la Secretaría Técnica no responde por la empresa una invitación: el mismo 404 que una que no existe", async () => {
    const ajena = await comparable(
      await enviar(`/collaboration-invitations/${invitacion}/actions/respond`, SID_OPERADOR, { response: "rechazada" }),
    );
    const inventada = await comparable(
      await enviar(`/collaboration-invitations/${randomUUID()}/actions/respond`, SID_OPERADOR, { response: "rechazada" }),
    );
    expect(ajena).toEqual(inventada);
  });

  it("#352: «invitación a sí misma» es a la organización que LEE la lista, no a la dueña del desafío", async () => {
    // La Secretaría Técnica invita a la propia empresa dueña, por una capacidad
    // que la empresa comparte. La invitada es la empresa: ella la responde.
    const deLaEmpresa = (
      await migrador.comoOrg<{ id: string }>(
        EMPRESA,
        `INSERT INTO capability (organization_id, subject_type, title, visibility)
         VALUES ($1, 'organizacion', $2, 'ecosistema') RETURNING id`,
        [EMPRESA, `${MARCA} Línea de embalaje propia`],
      )
    ).rows[0]!.id;
    const candidato = (
      await ok<Candidato>(
        await enviar(`/challenges/${p}/candidates`, SID_OPERADOR, { capabilityId: deLaEmpresa, origin: "manual", rationale: FUNDAMENTO }),
        201,
      )
    ).id;
    await ok(await enviar(`/match-candidates/${candidato}/actions/shortlist`, SID_OPERADOR));
    const propia = (
      await ok<Invitacion>(await enviar(`/match-candidates/${candidato}/actions/invite`, SID_OPERADOR, {}), 201)
    ).id;
    // De #351 en main («I-19 en el camino de la Secretaría Técnica»): la
    // invitación es de la empresa, la invitada es la empresa y la envió la
    // persona de la ST.
    expect(
      await filaDeLaEmpresa<Record<string, unknown>>(
        `SELECT organization_id, invited_organization_id, sent_by FROM collaboration_invitation WHERE id = $1`,
        [propia],
      ),
    ).toEqual({ organization_id: EMPRESA, invited_organization_id: EMPRESA, sent_by: PERSONA_OPERADOR });

    type ConPropia = Candidato & { invitationToOwnOrganization: boolean; invitationRespondedBy: string | null };
    const vista = async (sid: string) =>
      (await ok<ConPropia[]>(await pedir(`/challenges/${p}/candidates`, sid))).find((k) => k.id === candidato)!;
    // Hasta #352 la Secretaría Técnica recibía `true`: se comparaba con la dueña.
    expect((await vista(SID_OPERADOR)).invitationToOwnOrganization).toBe(false);
    expect((await vista(SID_EMPRESA)).invitationToOwnOrganization).toBe(true);
    expect(
      (await ok<ConPropia[]>(await pedir(`/challenges/${p}/candidates`, SID_OPERADOR))).every((k) => k.invitationToOwnOrganization === false),
      "para la ST ninguna es «a sí misma»",
    ).toBe(true);
    // Y la ST no la responde: el mismo 404 que una que no existe (I-19).
    expect(
      await comparable(await enviar(`/collaboration-invitations/${propia}/actions/respond`, SID_OPERADOR, { response: "aceptada" })),
    ).toEqual(
      await comparable(await enviar(`/collaboration-invitations/${randomUUID()}/actions/respond`, SID_OPERADOR, { response: "aceptada" })),
    );

    // #371 (H6): y la empresa la tiene en «Mi trabajo», como cualquier invitada;
    // la Secretaría Técnica, que la envió, no.
    const enLaBandeja = async (sid: string) =>
      (await ok<{ items: Array<{ tipo: string; id: string; siguienteAccion: string; organizacion?: string | null }> }>(await pedir("/work-queue", sid))).items.find(
        (x) => x.tipo === "collaboration_invitation" && x.id === propia,
      );
    const pendiente = await enLaBandeja(SID_EMPRESA);
    expect(pendiente, "la autoinvitación no está en la bandeja de la empresa").toBeDefined();
    expect(pendiente!.siguienteAccion).toContain("de tu propia organización");
    // Y no dice «Te invita <la propia empresa>»: es propio, va null (contrato).
    expect(pendiente!.organizacion ?? null).toBeNull();
    expect(await enLaBandeja(SID_OPERADOR)).toBeUndefined();

    /*
     * H1 del CONTRA de #352. La empresa la RESPONDE: es la invitada. Hasta ese
     * día el servicio escribía «quien_invita», y las dos pantallas decían
     * «anotada por quien invita (la organización invitada no la respondió en la
     * plataforma)». El dato verdadero es el de la invitada.
     */
    const invitacionALaEmpresa = (await vista(SID_EMPRESA)).invitationId!;
    const respondida = await ok<{ status: string; respondedBy: string | null }>(
      await enviar(`/collaboration-invitations/${invitacionALaEmpresa}/actions/respond`, SID_EMPRESA, { response: "aceptada" }),
    );
    expect(respondida).toMatchObject({ status: "aceptada", respondedBy: "invited" });
    expect(await enLaBandeja(SID_EMPRESA), "respondida, sale de la bandeja").toBeUndefined();
    const fila = await filaDeLaEmpresa<{ responded_side: string; responded_by: string }>(
      `SELECT responded_side, responded_by FROM collaboration_invitation WHERE id = $1`,
      [invitacionALaEmpresa],
    );
    expect(fila).toEqual({ responded_side: "invitada", responded_by: propias[0].identidad });
    // Y las dos listas —la de quien gestiona y la de la empresa— lo leen igual.
    for (const sid of [SID_OPERADOR, SID_EMPRESA]) {
      expect(await vista(sid), sid).toMatchObject({ invitationStatus: "aceptada", invitationRespondedBy: "invited" });
    }
  });

  it("H2 (#353): el operador DUEÑO gestiona su propio desafío publicado, y lo que escribe lo firma la persona de la sesión", async () => {
    // Desafío del propio operador, publicado y abierto a matching. Lo planta el
    // migrador: `gestor_regional` no crea desafíos por las rutas.
    const propio = randomUUID();
    await migrador.comoOrg(
      OPERADOR,
      `INSERT INTO challenge (id, organization_id, created_by, title, status, visibility, reviewed_by, reviewed_at, sent_to_matching_at)
       VALUES ($1, $2, $3, $4, 'published', 'ecosystem', $5, now(), now())`,
      [propio, OPERADOR, PERSONA_OPERADOR, `${MARCA} Desafío propio del operador`, propias[0].identidad],
    );
    desafios.push(propio);

    const candidato = (
      await ok<Candidato>(
        await enviar(`/challenges/${propio}/candidates`, SID_OPERADOR, { capabilityId: capUniversidad, origin: "manual", rationale: FUNDAMENTO }),
        201,
      )
    ).id;
    await ok(await enviar(`/match-candidates/${candidato}/actions/shortlist`, SID_OPERADOR));
    const enviada = await ok<{ id: string }>(await enviar(`/match-candidates/${candidato}/actions/invite`, SID_OPERADOR, {}), 201);

    // La 0100 exige al operador dueño la persona de la sesión, como la 0095 a
    // quien gestiona lo ajeno: sin `vt.identity_id` en el camino propio, las
    // tres escrituras de arriba darían 403.
    const fila = (
      await migrador.comoOrg<{ created_by: string; shortlisted_by: string; sent_by: string; organization_id: string }>(
        OPERADOR,
        `SELECT mc.created_by, mc.shortlisted_by, ci.sent_by, ci.organization_id
           FROM match_candidate mc JOIN collaboration_invitation ci ON ci.candidate_id = mc.id
          WHERE mc.id = $1 AND ci.id = $2`,
        [candidato, enviada.id],
      )
    ).rows[0];
    expect(fila).toEqual({
      created_by: PERSONA_OPERADOR,
      shortlisted_by: PERSONA_OPERADOR,
      sent_by: PERSONA_OPERADOR,
      organization_id: OPERADOR,
    });

    // Cerrado su desafío, la base ya no le deja decidir (0100: desafío
    // publicado, como la 0095). Es un cambio de estado —409 con qué hacer—, no
    // un «no gestionas» (403), que sería falso para quien gestiona.
    const otro = (
      await ok<Candidato>(
        await enviar(`/challenges/${propio}/candidates`, SID_OPERADOR, { capabilityId: capOtra, origin: "manual", rationale: FUNDAMENTO }),
        201,
      )
    ).id;
    await migrador.comoOrg(
      OPERADOR,
      `UPDATE challenge SET status = 'closed', closed_at = now(), closed_by = $2, closure_reason = 'Cierre de la prueba H2.' WHERE id = $1`,
      [propio, PERSONA_OPERADOR],
    );
    const res = await enviar(`/match-candidates/${otro}/actions/shortlist`, SID_OPERADOR);
    expect(res.status).toBe(409);
    const cuerpo = (await res.json()) as { error: { message: string } };
    expect(cuerpo.error.message).toContain("vuelve a cargar");
  });

  it("H1 (#353): cerrado el desafío, la empresa no responde la invitación que la ST le envió por su capacidad: 409 con qué pasó", async () => {
    // Una segunda autoinvitación, enviada y en plazo: la ST invita a la empresa
    // por otra capacidad suya compartida.
    const otraDeLaEmpresa = (
      await migrador.comoOrg<{ id: string }>(
        EMPRESA,
        `INSERT INTO capability (organization_id, subject_type, title, visibility)
         VALUES ($1, 'organizacion', $2, 'ecosistema') RETURNING id`,
        [EMPRESA, `${MARCA} Cámara de maduración propia`],
      )
    ).rows[0]!.id;
    const candidato = (
      await ok<Candidato>(
        await enviar(`/challenges/${p}/candidates`, SID_OPERADOR, { capabilityId: otraDeLaEmpresa, origin: "manual", rationale: FUNDAMENTO }),
        201,
      )
    ).id;
    await ok(await enviar(`/match-candidates/${candidato}/actions/shortlist`, SID_OPERADOR));
    const invitacion = (
      await ok<{ id: string }>(await enviar(`/match-candidates/${candidato}/actions/invite`, SID_OPERADOR, {}), 201)
    ).id;

    const enLaBandeja = async () =>
      (await ok<{ items: Array<{ tipo: string; id: string }> }>(await pedir("/work-queue", SID_EMPRESA))).items.some(
        (x) => x.tipo === "collaboration_invitation" && x.id === invitacion,
      );
    expect(await enLaBandeja(), "#371: abierta, la autoinvitación está en la bandeja").toBe(true);

    // La empresa cierra su desafío, y después intenta responder.
    await ok(await enviar(`/challenges/${p}/actions/close`, SID_EMPRESA, { reason: "Ya encontramos con quien trabajar." }));
    const res = await enviar(`/collaboration-invitations/${invitacion}/actions/respond`, SID_EMPRESA, { response: "aceptada" });
    expect(res.status).toBe(409);
    const cuerpo = (await res.json()) as { error: { message: string } };
    expect(cuerpo.error.message).toContain("ya no está abierto");
    expect(cuerpo.error.message).not.toMatch(/collaboration_invitation|challenge|_/);
    // Y la invitación sigue enviada, sin respuesta.
    const fila = await filaDeLaEmpresa<{ status: string; responded_at: unknown }>(
      `SELECT status, responded_at FROM collaboration_invitation WHERE id = $1`,
      [invitacion],
    );
    expect(fila).toEqual({ status: "enviada", responded_at: null });
    // #371: y la bandeja ya no la pide, porque responder daría ese mismo 409.
    expect(await enLaBandeja(), "cerrado el desafío, la autoinvitación no se pide responder").toBe(false);
  });

  it("cerrado el desafío, la Secretaría Técnica deja de alcanzar sus candidatos", async () => {
    // El desafío lo cerró la empresa en la prueba anterior (H1).
    const vara = await varaDeLoQueNoExiste(SID_OPERADOR);
    expect(await comparable(await pedir(`/challenges/${p}/candidates`, SID_OPERADOR))).toEqual(vara.candidatos);
    expect(await comparable(await enviar(`/match-candidates/${candidatoDescartado}/actions/shortlist`, SID_OPERADOR))).toEqual(
      vara.listaCorta,
    );
    // #352: y la ficha deja de ofrecérselo. La sigue leyendo (0082: un cerrado
    // tiene su envío), pero su matching ya no es de nadie.
    const ficha = await ok<{ matchingAccess: string | null }>(await pedir(`/challenges/${p}`, SID_OPERADOR));
    expect(ficha.matchingAccess).toBeNull();
  });
});
