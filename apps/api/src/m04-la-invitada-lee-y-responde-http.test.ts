/**
 * M04 — la organización INVITADA lee el desafío y responde su invitación, por
 * HTTP y con PostgreSQL real (migración 0089, #343).
 *
 * El defecto que esto cierra, visto en el navegador el 07-10-2026: la empresa
 * envía su desafío a matching, propone la capacidad de una universidad, la pone
 * en lista corta e invita («Invitación enviada»). La persona de la universidad
 * entra y `GET /challenges/<id>` le responde 404, su lista de desafíos está
 * vacía y «Mi trabajo» dice «No hay nada pendiente». La invitada no se entera
 * nunca, y quien «responde» la invitación es la propia empresa.
 *
 * DECISIONES INTERINAS del 08-10-2026 (I-10), a ratificar por el dueño:
 *   A. vigente = aceptada, o enviada con el plazo en el futuro;
 *   B. el desafío se lee mientras está publicado;
 *   C. no se abren la necesidad, los documentos, la clasificación, la bitácora
 *      ni los candidatos (la universidad ya lee la necesidad convertida por la
 *      0083, que es decisión del dueño);
 *   D. la invitada lee su invitación, no las de otras;
 *   E. la invitada responde: la única escritura sobre una fila ajena.
 *
 * Lo que se mide aquí es el recorrido entero por las rutas de verdad, por los
 * tres lados —la invitada, la universidad que NO fue invitada y otra empresa—,
 * y sus negativos. La base se ataca aparte, bajo `vt_app_runtime`, en
 * `db/tests/m04-la-invitada-lee-y-responde.sql`.
 *
 * Las pruebas van EN ORDEN y cada una parte del estado que dejó la anterior:
 * es un recorrido, no una colección.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { SessionService, closePool, type Tx } from "@vt/auth";
import { DomainError, type RequestContext } from "@vt/contracts";
import { AppModule } from "./app.module";
import { enTransaccion } from "./db/pool";
import * as matching from "./modules/matching/match.service";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import {
  MARIA_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_MARIA_ST_NUBLE,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  RODRIGO_VT_IDENTITY,
  ORG_UNACH,
  ORG_ST_NUBLE,
  ORG_AGRICOLA_LAS_VEGAS,
  CARLA_VT_IDENTITY,
  MEMBERSHIP_CARLA_UBB,
  ORG_UBB,
  ORG_ANDES_SPA,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

/** La empresa que busca e invita. */
const SID_EMPRESA = "c3430000-0000-4000-8000-00000000a001";
/** La universidad INVITADA. */
const SID_INVITADA = "c3430000-0000-4000-8000-00000000a002";
/** Otra universidad: su capacidad es candidata, en lista corta, y NADIE la invitó. */
const SID_NO_INVITADA = "c3430000-0000-4000-8000-00000000a003";
/** Otra empresa, sin nada que ver con el desafío. */
const SID_OTRA_EMPRESA = "c3430000-0000-4000-8000-00000000a004";
/** La Secretaría Técnica: revisa la admisibilidad, no fue invitada. */
const SID_ST = "c3430000-0000-4000-8000-00000000a005";

const MARCA = `inv-${Date.now().toString(36)}`;
const NOMBRE_EMPRESA = "Agrícola Las Vegas Ltda.";
const MENSAJE = "Nos interesa su cámara de frío experimental para la temporada 2027.";
const FUNDAMENTO = "Tienen cámara de frío experimental y equipo que ya trabajó con berries.";
const NOTA = "Contamos con cupo este semestre; coordinemos con el laboratorio.";
const NOTA_DE_RECHAZO = "No tenemos capacidad este año; el laboratorio está comprometido.";
/** Lo que la organización que invita intenta anotar encima de una respuesta ya dada (C-2). */
const NOTA_DE_QUIEN_INVITA = "La empresa anota que aceptaron por teléfono.";
const DOC_TEXTO = "Antecedentes de la necesidad: volumen anual y contraparte técnica.";

interface InvitacionRecibida {
  id: string;
  status: string;
  message: string | null;
  sentAt: string;
  expiresAt: string;
  respondedAt: string | null;
  responseNote: string | null;
  /** P8: de qué LADO vino la respuesta. `invited` | `inviter` | null. */
  respondedBy: string | null;
  capabilityId: string;
  capabilityTitle: string | null;
}
interface Desafio {
  id: string;
  needId: string | null;
  title: string;
  objective: string | null;
  scope: string | null;
  status: string;
  visibility: string;
  priority: string | null;
  infoRequest: string | null;
  infoRequestedAt: string | null;
  reviewedAt: string | null;
  sentToMatchingAt: string | null;
  closedAt: string | null;
  closureReason: string | null;
  organizationName: string | null;
  ownedByActiveOrganization: boolean;
  access: string;
  visibleTo: { owner: boolean; admissibilityReviewer: boolean; invitedOrganizations: number | null };
  /** Sólo viaja cuando `access` es `invitation`. */
  receivedInvitations?: InvitacionRecibida[];
}
interface Invitacion {
  id: string;
  candidateId: string;
  status: string;
  respondedAt: string | null;
  responseNote: string | null;
  respondedBy: string | null;
}
interface Candidato {
  id: string;
  capabilityId: string;
  invitationId: string | null;
  invitationStatus: string | null;
  invitationRespondedBy: string | null;
}
interface Pendiente {
  tipo: string;
  id: string;
  titulo: string;
  estado: string;
  siguienteAccion: string;
  plazo: string | null;
  urgencia: string;
  organizacion?: string | null;
  desafioId?: string;
}
interface Envelope {
  error?: { code?: string; message?: string };
}

describe("M04: la organización invitada lee el desafío y responde su invitación", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  let persona: string;
  let identidadOtraEmpresa: string;
  let membresiaOtraEmpresa: string;

  /** Capacidades: la de la invitada y la de la universidad que nadie invitó. */
  let capInvitada: string;
  let capNoInvitada: string;
  /**
   * Y una de la Secretaría Técnica, que es la organización que REVISA la
   * admisibilidad (C-6). Por las rutas de hoy no podría registrarla —el guard
   * sólo deja a una universidad—; se planta por SQL, que es como existiría una
   * anterior a esa regla.
   */
  let capOperador: string;

  /** D1: el del recorrido. D2: se rechaza. D3: vence. D4: lo responde quien invita. */
  let d1: string;
  let d2: string;
  let d3: string;
  let d4: string;
  let necesidad: string;
  /** Los candidatos y la invitación de D1. */
  let candInvitada: string;
  let candNoInvitada: string;
  let invitacion: string;
  let invitacionD2: string;
  let invitacionD3: string;
  const desafios: string[] = [];

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json", ...(init.headers ?? {}) },
    });
  const json = async <T>(res: Response) => (await res.json()) as T;
  const enviar = (ruta: string, sid: string, cuerpo: unknown = {}, method = "POST") =>
    pedir(ruta, sid, { method, body: JSON.stringify(cuerpo) });
  const ok = async <T>(res: Response, esperado = 200): Promise<T> => {
    expect(res.status, await res.clone().text()).toBe(esperado);
    return json<T>(res);
  };

  /** Un desafío de la empresa, llevado a PUBLICADO por las rutas de verdad. */
  const publicar = async (titulo: string, desdeNecesidad = false): Promise<Desafio> => {
    let id: string;
    if (desdeNecesidad) {
      necesidad = (
        await ok<{ id: string }>(
          await enviar("/needs", SID_EMPRESA, {
            title: `${MARCA} pérdida de fruta`,
            description: "Se pierde fruta por falta de frío en el packing.",
          }),
          201,
        )
      ).id;
      await ok(
        await enviar(`/needs/${necesidad}/documents`, SID_EMPRESA, {
          fileName: `${MARCA}-antecedentes.txt`,
          mimeType: "text/plain",
          contentBase64: Buffer.from(DOC_TEXTO, "utf8").toString("base64"),
        }),
        201,
      );
      id = (
        await ok<Desafio>(
          await enviar(`/needs/${necesidad}/actions/convert`, SID_EMPRESA, {
            title: titulo,
            objective: "reducir la pérdida de fruta antes del despacho",
            scope: "packing de Chillán, temporada 2027",
          }),
          201,
        )
      ).id;
    } else {
      id = (
        await ok<Desafio>(
          await enviar("/challenges", SID_EMPRESA, {
            title: titulo,
            objective: "ordenar la logística de despacho",
            scope: "bodega de San Carlos",
          }),
          201,
        )
      ).id;
    }
    desafios.push(id);
    await ok(await enviar(`/challenges/${id}/actions/submit`, SID_EMPRESA));
    await ok(await enviar(`/challenges/${id}/actions/review`, SID_ST, { outcome: "admisible" }));
    return ok<Desafio>(await enviar(`/challenges/${id}/actions/send-to-matching`, SID_EMPRESA));
  };

  /** Propone una capacidad, la pone en lista corta y devuelve el candidato. */
  const enListaCorta = async (desafio: string, capabilityId: string): Promise<string> => {
    const c = await ok<Candidato>(
      await enviar(`/challenges/${desafio}/candidates`, SID_EMPRESA, {
        capabilityId,
        origin: "manual",
        rationale: FUNDAMENTO,
      }),
      201,
    );
    await ok(await enviar(`/match-candidates/${c.id}/actions/shortlist`, SID_EMPRESA));
    return c.id;
  };
  const invitar = async (candidato: string, message?: string): Promise<Invitacion> =>
    ok<Invitacion>(await enviar(`/match-candidates/${candidato}/actions/invite`, SID_EMPRESA, { message }), 201);

  const enBandeja = async (sid: string, invitacionId: string) =>
    (await ok<{ items: Pendiente[] }>(await pedir("/work-queue", sid))).items.find(
      (p) => p.tipo === "collaboration_invitation" && p.id === invitacionId,
    );
  const invitados = async (sid: string) => {
    const res = await pedir("/challenges?scope=invited&limit=200", sid);
    const filas = await ok<Desafio[]>(res);
    return { filas, total: Number(res.headers.get("x-total-count")) };
  };
  /** Los eventos de respuesta sobre un desafío, en la bitácora de UNA organización. */
  const respuestasEnBitacora = async (org: string, desafio: string) =>
    (
      await migrador.comoOrg<{
        organization_id: string;
        actor_identity: string;
        subject_type: string;
        detail: Record<string, unknown>;
      }>(
        org,
        `SELECT organization_id, actor_identity, subject_type, detail
           FROM audit_event
          WHERE event_type = 'CollaborationInvitationAnswered' AND subject_id = $1
          ORDER BY id`,
        [desafio],
      )
    ).rows;

  /**
   * Una respuesta de error, ENTERA y comparable (C-10 de #343): el código HTTP,
   * el tipo de contenido y todo el cuerpo, menos lo único que cambia de una
   * petición a otra, que es `correlationId`.
   *
   * Hasta el 13-10-2026 estas pruebas comparaban `code` y `message` y nada más.
   * «Indistinguible» es una propiedad del cuerpo entero: un `details` distinto,
   * o un campo de más en uno de los casos, le diría a quien pregunta cuál de
   * ellos es —si el desafío existe, si alguna vez lo invitaron— con la frase
   * intacta.
   */
  const comparable = async (res: Response) => {
    const cuerpo = (await res.json()) as { error?: Record<string, unknown> } & Record<string, unknown>;
    expect(typeof cuerpo.error?.correlationId, "el sobre de error trae su correlationId").toBe("string");
    const error = { ...(cuerpo.error ?? {}) };
    delete error.correlationId;
    return { status: res.status, tipo: res.headers.get("content-type"), cuerpo: { ...cuerpo, error } };
  };
  /** Lo que responde la ficha de un desafío que NO EXISTE: la vara de los 404 de lectura. */
  const fichaDeUnDesafioInventado = async (sid: string) =>
    comparable(await pedir(`/challenges/${randomUUID()}`, sid));
  /** Lo que responde responder una invitación que NO EXISTE: la vara de los 404 de respuesta. */
  const respuestaAUnaInvitacionInventada = async (sid: string) =>
    comparable(
      await enviar(`/collaboration-invitations/${randomUUID()}/actions/respond`, sid, { response: "aceptada" }),
    );

  /** La respuesta que guarda una invitación de la empresa: estado, hora y nota. */
  const respuestaGuardada = async (invitacionId: string) => {
    const f = (
      await migrador.query<{ status: string; response_note: string | null; responded_at: Date | null }>(
        `SELECT status, response_note, responded_at FROM collaboration_invitation WHERE id = $1`,
        [invitacionId],
      )
    ).rows[0]!;
    return { status: f.status, nota: f.response_note, hora: f.responded_at?.toISOString() ?? null };
  };

  /**
   * QUIÉN respondió, según la FILA (P8, concilio del 13-10-2026): de qué lado y
   * qué persona. Es lo que el API escribe y la base comprueba; por el API sólo
   * sale el lado.
   */
  const quienRespondio = async (invitacionId: string) => {
    const f = (
      await migrador.query<{ responded_side: string | null; responded_by: string | null }>(
        `SELECT responded_side, responded_by FROM collaboration_invitation WHERE id = $1`,
        [invitacionId],
      )
    ).rows[0]!;
    return { lado: f.responded_side, persona: f.responded_by };
  };

  /**
   * Una respuesta del API no lleva a NINGUNA persona de las dos organizaciones:
   * ni su identificador, ni una clave que la nombre. Se mira el TEXTO entero y
   * no un campo: si mañana la persona se colara por otra clave, una aserción
   * sobre `respondedBy` no se enteraría.
   */
  const sinPersonas = (cuerpo: unknown, donde: string) => {
    const texto = JSON.stringify(cuerpo);
    expect(texto, `${donde}: la persona de la invitada`).not.toContain(CARLA_VT_IDENTITY);
    expect(texto, `${donde}: la persona de quien invita`).not.toContain(RODRIGO_VT_IDENTITY);
    expect(texto, `${donde}: la columna`).not.toMatch(/responded_by|respondedById|respondedByIdentity|responded_side/);
  };

  /** El contexto de la persona de la empresa, como lo resuelve el servidor de su sesión. */
  const contextoDeLaEmpresa = (): RequestContext => ({
    requestId: randomUUID(),
    correlationId: randomUUID(),
    identityId: RODRIGO_VT_IDENTITY,
    membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
    organizationId: ORG_AGRICOLA_LAS_VEGAS,
    organizationKind: "empresa",
    role: "representante_empresarial",
    scope: [],
  });

  /**
   * La organización que invita anota una respuesta por el servicio de verdad,
   * en una transacción de verdad, y `enMedio` ocurre ENTRE su lectura y su
   * escritura: justo antes de que su `UPDATE` salga hacia la base. Es la
   * carrera de C-2 hecha determinista. Dos peticiones HTTP a la vez la
   * reproducirían una de cada muchas; así ocurre siempre, y con READ COMMITTED
   * —el aislamiento con que corre el API— el `UPDATE` ve lo que `enMedio`
   * confirmó.
   */
  const anotarConAlgoEnMedio = (invitacionId: string, enMedio: () => Promise<void>) => {
    let ocurrio = false;
    const intento = enTransaccion((tx) => {
      const intercalada: Tx = {
        async query(sql: string, params?: unknown[]) {
          if (!ocurrio && /UPDATE collaboration_invitation/.test(sql)) {
            ocurrio = true;
            await enMedio();
          }
          return tx.query(sql, params);
        },
      };
      return matching.responderInvitacion(
        intercalada,
        contextoDeLaEmpresa(),
        invitacionId,
        "aceptada",
        NOTA_DE_QUIEN_INVITA,
      );
    });
    return { intento, ocurrio: () => ocurrio };
  };

  beforeAll(async () => {
    migrador = migradorConTenant(ORG_AGRICOLA_LAS_VEGAS, URL_MIGRADOR);

    persona = (
      await migrador.sinTenant<{ id: string }>(`INSERT INTO person (full_name) VALUES ($1) RETURNING id`, [
        `${MARCA} Otra Empresa`,
      ])
    ).rows[0]!.id;
    identidadOtraEmpresa = (
      await migrador.sinTenant<{ id: string }>(`INSERT INTO vt_identity (person_id) VALUES ($1) RETURNING id`, [
        persona,
      ])
    ).rows[0]!.id;
    membresiaOtraEmpresa = (
      await migrador.comoOrg<{ id: string }>(
        ORG_ANDES_SPA,
        `INSERT INTO membership (vt_identity_id, organization_id, role)
         VALUES ($1, $2, 'representante_empresarial') RETURNING id`,
        [identidadOtraEmpresa, ORG_ANDES_SPA],
      )
    ).rows[0]!.id;

    // Las dos universidades declaran una capacidad y la comparten.
    const capacidad = async (org: string, titulo: string) =>
      (
        await migrador.comoOrg<{ id: string }>(
          org,
          `INSERT INTO capability (organization_id, subject_type, title, visibility)
           VALUES ($1, 'organizacion', $2, 'ecosistema') RETURNING id`,
          [org, titulo],
        )
      ).rows[0]!.id;
    capInvitada = await capacidad(ORG_UBB, `${MARCA} Laboratorio de poscosecha`);
    capNoInvitada = await capacidad(ORG_UNACH, `${MARCA} Grupo de agroindustria`);
    capOperador = await capacidad(ORG_ST_NUBLE, `${MARCA} Mesa técnica regional`);

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_EMPRESA, {
      identityId: RODRIGO_VT_IDENTITY,
      displayName: "Rodrigo Pérez",
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });
    await svc.registerFixture(SID_INVITADA, {
      identityId: CARLA_VT_IDENTITY,
      displayName: "Carla Muñoz",
      organizationId: ORG_UBB,
      membershipId: MEMBERSHIP_CARLA_UBB,
      role: "gestor_institucional",
    });
    await svc.registerFixture(SID_NO_INVITADA, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
      role: "gestor_institucional",
    });
    await svc.registerFixture(SID_OTRA_EMPRESA, {
      identityId: identidadOtraEmpresa,
      displayName: `${MARCA} Otra Empresa`,
      organizationId: ORG_ANDES_SPA,
      membershipId: membresiaOtraEmpresa,
      role: "representante_empresarial",
    });
    await svc.registerFixture(SID_ST, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
      organizationId: ORG_ST_NUBLE,
      membershipId: MEMBERSHIP_MARIA_ST_NUBLE,
      role: "gestor_regional",
    });
  });

  afterAll(async () => {
    const ag = ORG_AGRICOLA_LAS_VEGAS;
    // C-4. El candidato que la otra empresa colgó de un desafío de ésta —y, si
    // la base la hubiera dejado entrar, su invitación— es de ELLA: se borra con
    // su inquilino. Con el de la dueña no se ve, y el borrado del desafío
    // tropezaría con él.
    await migrador.comoOrg(
      ORG_ANDES_SPA,
      `DELETE FROM collaboration_invitation
        WHERE candidate_id IN (SELECT id FROM match_candidate WHERE challenge_id = ANY ($1::uuid[]))`,
      [desafios],
    );
    await migrador.comoOrg(ORG_ANDES_SPA, `DELETE FROM match_candidate WHERE challenge_id = ANY ($1::uuid[])`, [desafios]);
    // En el orden de las claves: la invitación cuelga del candidato, el
    // candidato del desafío y de la capacidad.
    await migrador.comoOrg(ag, `DELETE FROM collaboration_invitation WHERE challenge_id = ANY ($1::uuid[])`, [desafios]);
    await migrador.comoOrg(ag, `DELETE FROM match_candidate WHERE challenge_id = ANY ($1::uuid[])`, [desafios]);
    await migrador.comoOrg(ag, `DELETE FROM file_asset WHERE file_name LIKE $1`, [`${MARCA}%`]);
    await migrador.comoOrg(ag, `DELETE FROM challenge WHERE id = ANY ($1::uuid[])`, [desafios]);
    await migrador.comoOrg(ag, `DELETE FROM field_origin WHERE subject_id IN (SELECT id FROM need WHERE title LIKE $1)`, [
      `${MARCA}%`,
    ]);
    await migrador.comoOrg(ag, `DELETE FROM need WHERE title LIKE $1`, [`${MARCA}%`]);
    for (const org of [ORG_UBB, ORG_UNACH, ORG_ST_NUBLE]) {
      await migrador.comoOrg(org, `DELETE FROM capability WHERE title LIKE $1`, [`${MARCA}%`]);
    }
    // La bitácora de las organizaciones que escribieron sobre estos desafíos. La
    // de la otra empresa sólo tendría algo si la invitación cruzada de C-4
    // hubiera entrado: se limpia igual, para que un rojo no deje residuo que
    // después impida borrar su identidad. Y la de la Secretaría Técnica, que en
    // el caso de C-6 responde una invitación.
    for (const org of [ag, ORG_UBB, ORG_ANDES_SPA, ORG_ST_NUBLE]) {
      await migrador.comoOrg(
        org,
        `DELETE FROM audit_event
          WHERE organization_id = $1
            AND (subject_id = ANY ($2::uuid[]) OR subject_id = $3)`,
        [org, desafios, necesidad ?? randomUUID()],
      );
    }
    await migrador.sinTenant(`DELETE FROM vt_session WHERE vt_identity_id = $1`, [identidadOtraEmpresa]);
    await migrador.comoOrg(ORG_ANDES_SPA, `DELETE FROM membership WHERE id = $1`, [membresiaOtraEmpresa]);
    await migrador.sinTenant(`DELETE FROM vt_identity WHERE id = $1`, [identidadOtraEmpresa]);
    await migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [persona]);
    await migrador.end();
    await app.close();
    await closePool();
  });

  // ───────────────────────────────────────────── el desafío, hasta publicarse
  it("la empresa publica su desafío: la respuesta dice QUIÉN lo lee, no «ecosystem»", async () => {
    const d = await publicar(`${MARCA} frío en poscosecha`, true);
    d1 = d.id;
    expect(d.status).toBe("published");
    // La etiqueta guardada sigue ahí, y no describe a nadie: ninguna política la consulta.
    expect(d.visibility).toBe("ecosystem");
    // Lo que la pantalla tiene que pintar (#343, criterio 4).
    expect(d.access).toBe("owner");
    expect(d.visibleTo).toEqual({ owner: true, admissibilityReviewer: true, invitedOrganizations: 0 });
    expect(d).not.toHaveProperty("receivedInvitations");
    // La dueña lo prioriza: es gestión suya, y la invitada no tiene que verlo.
    // Sin esto el recorte de más abajo no mediría nada: `null` ya sería `null`.
    const priorizado = await ok<Desafio>(
      await enviar(`/challenges/${d1}/priority`, SID_EMPRESA, { priority: "media" }, "PATCH"),
    );
    expect(priorizado.priority).toBe("media");
    expect(priorizado.reviewedAt).not.toBeNull();
  });

  it("un BORRADOR sólo lo lee su organización: visibleTo lo dice", async () => {
    const borrador = await ok<Desafio>(
      await enviar("/challenges", SID_EMPRESA, { title: `${MARCA} borrador`, objective: "o", scope: "s" }),
      201,
    );
    desafios.push(borrador.id);
    expect(borrador.visibleTo).toEqual({ owner: true, admissibilityReviewer: false, invitedOrganizations: 0 });
    expect(borrador.access).toBe("owner");
    // Y en la lista, igual: el dato va en todas las respuestas de /challenges.
    const enLista = (await ok<Desafio[]>(await pedir("/challenges?limit=200", SID_EMPRESA))).find(
      (x) => x.id === borrador.id,
    );
    expect(enLista?.visibleTo).toEqual({ owner: true, admissibilityReviewer: false, invitedOrganizations: 0 });
  });

  it("la empresa pone en lista corta la capacidad de DOS universidades, y todavía no invita a ninguna", async () => {
    candInvitada = await enListaCorta(d1, capInvitada);
    candNoInvitada = await enListaCorta(d1, capNoInvitada);
  });

  // ─────────────────────────────── ser candidata NO abre nada (I-10), y el 404
  it("ANTES de invitar: candidata y en lista corta, la universidad no lee el desafío por ninguna ruta", async () => {
    for (const sid of [SID_INVITADA, SID_NO_INVITADA]) {
      expect((await pedir(`/challenges/${d1}`, sid)).status).toBe(404);
      expect((await invitados(sid)).filas).toEqual([]);
      const bandeja = await ok<{ items: Pendiente[] }>(await pedir("/work-queue", sid));
      expect(bandeja.items.filter((p) => p.tipo === "collaboration_invitation" && p.desafioId === d1)).toEqual([]);
    }
  });

  // ──────────────────────────────────────────────────────────── la invitación
  it("la empresa invita a UNA de las dos, con un mensaje", async () => {
    const inv = await invitar(candInvitada, MENSAJE);
    invitacion = inv.id;
    expect(inv.status).toBe("enviada");
    // La dueña ve a cuántas organizaciones les abrió el desafío.
    const d = await ok<Desafio>(await pedir(`/challenges/${d1}`, SID_EMPRESA));
    expect(d.visibleTo).toEqual({ owner: true, admissibilityReviewer: true, invitedOrganizations: 1 });
    expect(d.access).toBe("owner");
    expect(d).not.toHaveProperty("receivedInvitations");
  });

  // ─────────────────────────────────────── criterio 1: «Mi trabajo» y la ficha
  it("la INVITADA ve la invitación en su bandeja, con el plazo y adónde lleva", async () => {
    const p = await enBandeja(SID_INVITADA, invitacion);
    expect(p, "la invitación no aparece en la bandeja de la invitada").toBeDefined();
    expect(p!.titulo).toBe(`${MARCA} frío en poscosecha`);
    expect(p!.estado).toBe("enviada");
    expect(p!.organizacion).toBe(NOMBRE_EMPRESA);
    expect(p!.desafioId).toBe(d1);
    expect(p!.siguienteAccion).toContain(`Responder la invitación de ${NOMBRE_EMPRESA}`);
    // Tiene fecha: el plazo de la invitación, a catorce días.
    expect(p!.plazo).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(p!.urgencia).toBe("por_vencer");
  });

  it("…y LEE el desafío: lo necesario para responder, recortado, con su invitación", async () => {
    const res = await pedir(`/challenges/${d1}`, SID_INVITADA);
    const d = await ok<Desafio>(res);
    expect(d.access).toBe("invitation");
    expect(d.ownedByActiveOrganization).toBe(false);
    expect(d.organizationName).toBe(NOMBRE_EMPRESA);
    expect(d.title).toBe(`${MARCA} frío en poscosecha`);
    expect(d.objective).toBe("reducir la pérdida de fruta antes del despacho");
    expect(d.scope).toBe("packing de Chillán, temporada 2027");
    expect(d.status).toBe("published");
    // La gestión interna de la dueña no viaja.
    expect(d.priority).toBeNull();
    expect(d.infoRequest).toBeNull();
    expect(d.infoRequestedAt).toBeNull();
    expect(d.reviewedAt).toBeNull();
    expect(d.closedAt).toBeNull();
    expect(d.closureReason).toBeNull();
    // A quién más se invitó no se le dice: `null`, no un número.
    expect(d.visibleTo).toEqual({ owner: true, admissibilityReviewer: true, invitedOrganizations: null });

    expect(d.receivedInvitations).toHaveLength(1);
    const inv = d.receivedInvitations![0]!;
    expect(inv.id).toBe(invitacion);
    expect(inv.status).toBe("enviada");
    expect(inv.message).toBe(MENSAJE);
    expect(inv.capabilityId).toBe(capInvitada);
    expect(inv.capabilityTitle).toBe(`${MARCA} Laboratorio de poscosecha`);
    expect(inv.respondedAt).toBeNull();

    // Ni el candidato ni su fundamento salen por aquí.
    const crudo = JSON.stringify(d);
    expect(crudo).not.toContain(candInvitada);
    expect(crudo).not.toContain(FUNDAMENTO);
    expect(crudo).not.toContain("candidateId");
    expect(crudo).not.toContain("rationale");
  });

  it("…y lo encuentra en su lista de desafíos por invitación, no mezclado con los propios", async () => {
    const { filas, total } = await invitados(SID_INVITADA);
    expect(filas.map((x) => x.id)).toEqual([d1]);
    expect(total).toBe(1);
    expect(filas[0]!.access).toBe("invitation");
    expect(filas[0]!.receivedInvitations!.map((i) => i.id)).toEqual([invitacion]);
    // La lista de siempre no cambia de alcance.
    const propios = await ok<Desafio[]>(await pedir("/challenges?limit=200", SID_INVITADA));
    expect(propios.find((x) => x.id === d1)).toBeUndefined();
    // Y un valor de `scope` que no existe se dice, no se ignora.
    const malo = await pedir("/challenges?scope=todo", SID_INVITADA);
    expect(malo.status).toBe(400);
    expect((await json<Envelope>(malo)).error?.code).toBe("VT_VALIDATION_FAILED");
  });

  it("…Y NADA MÁS: ni candidatos, ni compatibles, ni clasificación, ni historial", async () => {
    for (const ruta of [
      `/challenges/${d1}/candidates`,
      `/challenges/${d1}/compatible-capabilities`,
      `/challenges/${d1}/taxonomies`,
      `/audit/challenge/${d1}`,
    ]) {
      expect((await pedir(ruta, SID_INVITADA)).status, ruta).toBe(404);
    }
  });

  it("la invitación NO entrega la necesidad de origen: `needId` va null para la invitada, en la ficha y en la lista (C-5)", async () => {
    // D1 nació de una necesidad, y eso es de la dueña: ella sí recibe el vínculo.
    expect((await ok<Desafio>(await pedir(`/challenges/${d1}`, SID_EMPRESA))).needId).toBe(necesidad);
    // Y quien revisa su admisibilidad también: la 0081 le abre esa necesidad.
    expect((await ok<Desafio>(await pedir(`/challenges/${d1}`, SID_ST))).needId).toBe(necesidad);

    // La invitada, no. Decisión interina C: «lo necesario para responder» es el
    // desafío y su invitación. Hasta el 13-10-2026 el identificador de la
    // necesidad viajaba igual, y esta prueba lo daba por bueno.
    const d = await ok<Desafio>(await pedir(`/challenges/${d1}`, SID_INVITADA));
    expect(d.access).toBe("invitation");
    expect(d.needId).toBeNull();
    const enLista = (await invitados(SID_INVITADA)).filas.find((x) => x.id === d1);
    expect(enLista?.access).toBe("invitation");
    expect(enLista?.needId).toBeNull();
    // Ni en ese campo ni en ningún otro del cuerpo.
    expect(JSON.stringify(d)).not.toContain(necesidad);
    expect(JSON.stringify(enLista)).not.toContain(necesidad);

    /*
     * Y LA NECESIDAD MISMA TAMPOCO SE ABRE por la invitación: la invitada está
     * leyendo el desafío, y `GET /needs/<id>` le responde lo mismo que una que
     * no existe.
     *
     * Hasta la 0093 (#327, 13-10-2026) esto no se podía medir aquí, y esta
     * prueba afirmaba lo contrario: una universidad leía la necesidad
     * CONVERTIDA de cualquier empresa por su propio camino (0083), invitada o
     * no, y daba 200. Desde la 0093 ese camino exige que las dos organizaciones
     * DECLAREN región y coincidan (D-13.4: cerrado por defecto), y las del seed
     * no declaran ninguna. Lo que queda a la vista es que la invitación, por sí
     * sola, no entrega la necesidad. Quién lee una necesidad ajena, y cuándo, lo
     * miden las pruebas de #327 (`necesidad-convertida-en-su-region-http.test.ts`).
     */
    for (const org of [ORG_AGRICOLA_LAS_VEGAS, ORG_UBB]) {
      const region = (await migrador.comoOrg<{ region: string | null }>(org, `SELECT region FROM organization WHERE id = $1`, [org]))
        .rows[0]?.region;
      expect(region ?? null, "premisa: en el seed ninguna de las dos declara región; si eso cambia, este caso se repiensa").toBeNull();
    }
    const laNecesidad = await pedir(`/needs/${necesidad}`, SID_INVITADA);
    expect(laNecesidad.status).toBe(404);
    expect(await comparable(laNecesidad)).toEqual(await comparable(await pedir(`/needs/${randomUUID()}`, SID_INVITADA)));
    // La otra empresa no es universidad: ni con el id en la mano.
    expect((await pedir(`/needs/${necesidad}`, SID_OTRA_EMPRESA)).status).toBe(404);
  });

  it("NINGUNA ESCRITURA sobre el desafío ajeno: con un rol que edita, cada ruta responde 404", async () => {
    // `gestor_institucional` pasa el guard de `challenge.create`, `challenge.review`
    // y `match.manage`: lo que lo impide no es el rol, es que esas rutas no
    // declaran el alcance de invitación y la base no abre ninguna escritura.
    const intentos: Array<[string, string, unknown]> = [
      ["PATCH", `/challenges/${d1}`, { title: "Reescrito por la invitada" }],
      ["POST", `/challenges/${d1}/actions/submit`, {}],
      ["POST", `/challenges/${d1}/actions/review`, { outcome: "inadmisible", note: "Lo cierra la invitada, sin más." }],
      ["POST", `/challenges/${d1}/actions/send-to-matching`, {}],
      ["POST", `/challenges/${d1}/actions/close`, { reason: "Lo cierra la invitada, sin más." }],
      ["PATCH", `/challenges/${d1}/priority`, { priority: "alta" }],
      ["POST", `/challenges/${d1}/candidates`, { capabilityId: capInvitada, origin: "manual", rationale: FUNDAMENTO }],
      ["POST", `/match-candidates/${candInvitada}/actions/shortlist`, {}],
      ["POST", `/match-candidates/${candInvitada}/actions/discard`, { reason: "Lo descarta la invitada." }],
      ["POST", `/match-candidates/${candInvitada}/actions/invite`, {}],
    ];
    for (const [method, ruta, cuerpo] of intentos) {
      const res = await enviar(ruta, SID_INVITADA, cuerpo, method);
      expect(res.status, `${method} ${ruta}: ${await res.clone().text()}`).toBe(404);
    }
    // Y la empresa encuentra su desafío como lo dejó: ni el título, ni el
    // estado, ni la prioridad que ella puso (la invitada intentó «alta»).
    const d = await ok<Desafio>(await pedir(`/challenges/${d1}`, SID_EMPRESA));
    expect(d.title).toBe(`${MARCA} frío en poscosecha`);
    expect(d.status).toBe("published");
    expect(d.priority).toBe("media");
    const candidatos = await ok<Candidato[]>(await pedir(`/challenges/${d1}/candidates`, SID_EMPRESA));
    expect(candidatos.map((c) => c.id).sort()).toEqual([candInvitada, candNoInvitada].sort());
  });

  // ─────────────────────────────────── los otros dos lados, y quien sólo revisa
  it("la universidad NO invitada y la otra empresa: el mismo 404 que un desafío que no existe", async () => {
    const inventado = await fichaDeUnDesafioInventado(SID_NO_INVITADA);
    expect(inventado.status).toBe(404);
    expect(inventado.cuerpo.error.code).toBe("VT_NOT_FOUND");
    for (const sid of [SID_NO_INVITADA, SID_OTRA_EMPRESA]) {
      // Indistinguible de un id inventado: el cuerpo ENTERO, no sólo el código
      // y la frase (C-10). Y no depende de quién pregunte.
      expect(await comparable(await pedir(`/challenges/${d1}`, sid))).toEqual(inventado);
      expect(await fichaDeUnDesafioInventado(sid)).toEqual(inventado);

      const lista = await invitados(sid);
      expect(lista.filas).toEqual([]);
      expect(lista.total).toBe(0);
      expect(await enBandeja(sid, invitacion)).toBeUndefined();
      expect((await ok<Desafio[]>(await pedir("/challenges?limit=200", sid))).find((x) => x.id === d1)).toBeUndefined();
    }
  });

  it("…y ninguna de las dos responde la invitación de otra: 404, igual que una que no existe", async () => {
    const inventada = await respuestaAUnaInvitacionInventada(SID_NO_INVITADA);
    expect(inventada.status).toBe(404);
    expect(inventada.cuerpo.error.code).toBe("VT_NOT_FOUND");
    for (const sid of [SID_NO_INVITADA, SID_OTRA_EMPRESA]) {
      const res = await enviar(`/collaboration-invitations/${invitacion}/actions/respond`, sid, { response: "aceptada" });
      // El cuerpo entero, igual que el de una invitación inventada (C-10), la
      // pregunte quien la pregunte.
      expect(await comparable(res)).toEqual(inventada);
      expect(await respuestaAUnaInvitacionInventada(sid)).toEqual(inventada);
    }
    // La invitación sigue pendiente.
    const d = await ok<Desafio>(await pedir(`/challenges/${d1}`, SID_INVITADA));
    expect(d.receivedInvitations![0]!.status).toBe("enviada");
  });

  it("quien revisa la admisibilidad lo sigue leyendo por SU camino, y sin saber a quién se invitó", async () => {
    const d = await ok<Desafio>(await pedir(`/challenges/${d1}`, SID_ST));
    expect(d.access).toBe("admissibility_review");
    expect(d).not.toHaveProperty("receivedInvitations");
    expect(d.visibleTo).toEqual({ owner: true, admissibilityReviewer: true, invitedOrganizations: null });
    expect((await invitados(SID_ST)).filas).toEqual([]);
    expect(await enBandeja(SID_ST, invitacion)).toBeUndefined();
  });

  // ──────────────────────────────────────────── criterio 2: aceptar o rechazar
  it("responder con algo que no es una respuesta, o con una nota que no es texto, es 400 y no toca nada", async () => {
    for (const cuerpo of [{ response: "expirada" }, { response: "tal vez" }, { response: "aceptada", note: ["a", "b"] }]) {
      const res = await enviar(`/collaboration-invitations/${invitacion}/actions/respond`, SID_INVITADA, cuerpo);
      expect(res.status, JSON.stringify(cuerpo)).toBe(400);
    }
    expect(await respuestasEnBitacora(ORG_UBB, d1)).toEqual([]);
  });

  it("la INVITADA ACEPTA su invitación, con una nota", async () => {
    const r = await ok<Invitacion>(
      await enviar(`/collaboration-invitations/${invitacion}/actions/respond`, SID_INVITADA, {
        response: "aceptada",
        note: NOTA,
      }),
    );
    expect(r.id).toBe(invitacion);
    expect(r.status).toBe("aceptada");
    expect(r.respondedAt).not.toBeNull();
    expect(r.responseNote).toBe(NOTA);
    // El candidato es de quien busca: la invitada no recibe ni su identificador,
    // tampoco en la respuesta de esta ruta.
    expect(r).not.toHaveProperty("candidateId");
    expect(JSON.stringify(r)).not.toContain(candInvitada);
    // P8. QUIÉN respondió: el lado. Para la invitada que responde, `invited`.
    expect(r.respondedBy).toBe("invited");
    sinPersonas(r, "la respuesta de responder, para la invitada");
    // Y en la fila queda escrito: su lado y la persona de SU sesión.
    expect(await quienRespondio(invitacion)).toEqual({ lado: "invitada", persona: CARLA_VT_IDENTITY });
  });

  it("…y queda RASTRO EN LA BITÁCORA de quien respondió: quién, qué y sobre qué, sin la nota", async () => {
    const eventos = await respuestasEnBitacora(ORG_UBB, d1);
    expect(eventos).toHaveLength(1);
    const e = eventos[0]!;
    expect(e.organization_id).toBe(ORG_UBB);
    expect(e.actor_identity).toBe(CARLA_VT_IDENTITY);
    expect(e.subject_type).toBe("challenge");
    // Sólo ids y códigos: el desafío, qué se respondió, por qué capacidad y de
    // qué lado vino la respuesta (P8). La persona es quien firma el evento.
    expect(e.detail).toEqual({
      subjectId: d1,
      disposition: "aceptada",
      capabilityId: capInvitada,
      respondedBy: "invited",
    });
    expect(JSON.stringify(e.detail)).not.toContain("cupo");
    // La invitada NO escribió en la bitácora de la empresa.
    expect(await respuestasEnBitacora(ORG_AGRICOLA_LAS_VEGAS, d1)).toEqual([]);
  });

  it("tras aceptar: sale de la bandeja, sigue leyendo el desafío y no puede responder otra vez", async () => {
    expect(await enBandeja(SID_INVITADA, invitacion)).toBeUndefined();
    const d = await ok<Desafio>(await pedir(`/challenges/${d1}`, SID_INVITADA));
    expect(d.receivedInvitations![0]!.status).toBe("aceptada");
    expect(d.receivedInvitations![0]!.responseNote).toBe(NOTA);
    // P8. Al releer su invitación, la invitada ve que la respondió ELLA.
    expect(d.receivedInvitations![0]!.respondedBy).toBe("invited");
    sinPersonas(d, "la ficha, para la invitada");
    const lista = await invitados(SID_INVITADA);
    expect(lista.filas.find((x) => x.id === d1)?.receivedInvitations?.[0]?.respondedBy).toBe("invited");
    sinPersonas(lista.filas, "la lista por invitación");
    expect((await invitados(SID_INVITADA)).filas.map((x) => x.id)).toEqual([d1]);

    const otraVez = await enviar(`/collaboration-invitations/${invitacion}/actions/respond`, SID_INVITADA, {
      response: "rechazada",
    });
    expect(otraVez.status).toBe(409);
    expect((await json<Envelope>(otraVez)).error?.message).toMatch(/ya no está pendiente/);
    expect(await respuestasEnBitacora(ORG_UBB, d1)).toHaveLength(1);
  });

  it("la empresa ve la respuesta en su lista de candidatos, y que sigue abierto a una organización", async () => {
    const candidatos = await ok<Candidato[]>(await pedir(`/challenges/${d1}/candidates`, SID_EMPRESA));
    expect(candidatos.find((c) => c.id === candInvitada)?.invitationStatus).toBe("aceptada");
    expect(candidatos.find((c) => c.id === candNoInvitada)?.invitationId).toBeNull();
    // P8. Y QUIÉN la respondió: la organización invitada. Es el mismo código
    // que recibe la invitada; la persona que respondió no le llega a la empresa.
    expect(candidatos.find((c) => c.id === candInvitada)?.invitationRespondedBy).toBe("invited");
    expect(candidatos.find((c) => c.id === candNoInvitada)?.invitationRespondedBy).toBeNull();
    sinPersonas(candidatos, "la lista de candidatos, para quien invita");
    const d = await ok<Desafio>(await pedir(`/challenges/${d1}`, SID_EMPRESA));
    expect(d.visibleTo.invitedOrganizations).toBe(1);
  });

  // ───────────────────────── criterio 3: la vigencia. Rechazada y caducada no leen
  it("RECHAZAR cierra la lectura: ni la ficha, ni la lista, ni la bandeja, ni una segunda respuesta", async () => {
    d2 = (await publicar(`${MARCA} envases compostables`)).id;
    invitacionD2 = (await invitar(await enListaCorta(d2, capInvitada))).id;
    expect((await pedir(`/challenges/${d2}`, SID_INVITADA)).status).toBe(200);
    expect(await enBandeja(SID_INVITADA, invitacionD2)).toBeDefined();

    const r = await ok<Invitacion>(
      await enviar(`/collaboration-invitations/${invitacionD2}/actions/respond`, SID_INVITADA, {
        response: "rechazada",
        note: NOTA_DE_RECHAZO,
      }),
    );
    expect(r.status).toBe("rechazada");
    expect(r.responseNote).toBe(NOTA_DE_RECHAZO);

    // «Ya no vigente» es, para quien pregunta, lo mismo que «no existe»: el
    // cuerpo ENTERO, no sólo el 404 (C-10). Que la invitaron y lo rechazó no se
    // le confirma a nadie que llegue con el id en la mano.
    expect(await comparable(await pedir(`/challenges/${d2}`, SID_INVITADA))).toEqual(
      await fichaDeUnDesafioInventado(SID_INVITADA),
    );
    expect((await invitados(SID_INVITADA)).filas.map((x) => x.id)).toEqual([d1]);
    expect(await enBandeja(SID_INVITADA, invitacionD2)).toBeUndefined();
    // Para la invitada, la invitación que rechazó ya no existe: 404 —no 409—, y
    // con el mismo cuerpo que una inventada.
    const otraVez = await enviar(`/collaboration-invitations/${invitacionD2}/actions/respond`, SID_INVITADA, {
      response: "aceptada",
    });
    expect(otraVez.status).toBe(404);
    expect(await comparable(otraVez)).toEqual(await respuestaAUnaInvitacionInventada(SID_INVITADA));
    // El rechazo también dejó su rastro, y la empresa ya no lo cuenta como lectora.
    const eventosDeRechazo = await respuestasEnBitacora(ORG_UBB, d2);
    expect(eventosDeRechazo).toHaveLength(1);
    const rechazo = eventosDeRechazo[0]!;
    expect(rechazo.organization_id).toBe(ORG_UBB);
    expect(rechazo.actor_identity).toBe(CARLA_VT_IDENTITY);
    expect(rechazo.subject_type).toBe("challenge");
    expect(rechazo.detail).toEqual({
      subjectId: d2,
      disposition: "rechazada",
      capabilityId: capInvitada,
      respondedBy: "invited",
    });
    expect(await respuestasEnBitacora(ORG_AGRICOLA_LAS_VEGAS, d2)).toEqual([]);
    expect((await ok<Desafio>(await pedir(`/challenges/${d2}`, SID_EMPRESA))).visibleTo.invitedOrganizations).toBe(0);
  });

  // ────────────────────── C-2 del CONTRA: una respuesta ya dada no se reescribe
  it("quien INVITA no pisa la respuesta que ya dio la invitada: 409 con qué hacer, y la fila conserva estado, hora y nota", async () => {
    // D2 la RECHAZÓ la invitada, con su nota; D1 la ACEPTÓ, con la suya.
    const rechazada = await respuestaGuardada(invitacionD2);
    const aceptada = await respuestaGuardada(invitacion);
    expect(rechazada).toMatchObject({ status: "rechazada", nota: NOTA_DE_RECHAZO });
    expect(aceptada).toMatchObject({ status: "aceptada", nota: NOTA });

    // La empresa intenta «registrar que aceptó» la que le rechazaron, y que le
    // rechazaron la que le aceptaron. Las dos son su ruta de siempre.
    for (const [id, respuesta] of [
      [invitacionD2, "aceptada"],
      [invitacion, "rechazada"],
    ] as const) {
      const res = await enviar(`/collaboration-invitations/${id}/actions/respond`, SID_EMPRESA, {
        response: respuesta,
        note: NOTA_DE_QUIEN_INVITA,
      });
      expect(res.status, await res.clone().text()).toBe(409);
      const cuerpo = await json<Envelope>(res);
      expect(cuerpo.error?.code).toBe("VT_CONFLICT");
      // Qué pasó, y qué hacer.
      expect(cuerpo.error?.message).toMatch(/ya no está pendiente/);
      expect(cuerpo.error?.message).toMatch(/no se cambia/);
      expect(cuerpo.error?.message).toMatch(/Vuelve a cargar/);
      // Ni la nota que traía el intento ni nombres internos vuelven en el error.
      expect(JSON.stringify(cuerpo)).not.toContain(NOTA_DE_QUIEN_INVITA);
      expect(JSON.stringify(cuerpo)).not.toContain("collaboration_invitation");
    }

    // Las dos filas siguen como las dejó la invitada: estado, hora y nota.
    expect(await respuestaGuardada(invitacionD2)).toEqual(rechazada);
    expect(await respuestaGuardada(invitacion)).toEqual(aceptada);
    // Y QUIÉN las dio (P8): el intento de la empresa no se las apunta a ella.
    for (const id of [invitacionD2, invitacion]) {
      expect(await quienRespondio(id), id).toEqual({ lado: "invitada", persona: CARLA_VT_IDENTITY });
    }
    // La empresa no dejó rastro de una respuesta que no dio…
    expect(await respuestasEnBitacora(ORG_AGRICOLA_LAS_VEGAS, d2)).toEqual([]);
    expect(await respuestasEnBitacora(ORG_AGRICOLA_LAS_VEGAS, d1)).toEqual([]);
    // …y sigue viendo lo que respondió la invitada, y la invitada lo suyo.
    const candidatosD2 = await ok<Candidato[]>(await pedir(`/challenges/${d2}/candidates`, SID_EMPRESA));
    expect(candidatosD2.map((c) => c.invitationStatus)).toEqual(["rechazada"]);
    expect(candidatosD2.map((c) => c.invitationRespondedBy), "la rechazó la invitada, y así lo ve la empresa").toEqual([
      "invited",
    ]);
    expect((await pedir(`/challenges/${d2}`, SID_INVITADA)).status).toBe(404);
    const d = await ok<Desafio>(await pedir(`/challenges/${d1}`, SID_INVITADA));
    expect(d.receivedInvitations![0]).toMatchObject({ status: "aceptada", responseNote: NOTA });
  });

  it("…ni aunque la invitada responda ENTRE la lectura y la escritura de quien invita (la carrera)", async () => {
    // Es el agujero tal como lo describió el CONTRA: `responderInvitacion` lee la
    // invitación («enviada», en plazo) y después la escribe. Si en medio responde
    // la invitada, la escritura —que filtraba sólo por id— pisaba su respuesta:
    // la fila quedaba «aceptada», con la nota de la empresa y la hora de la
    // empresa, y la bitácora de las dos organizaciones decía cosas distintas.
    const desafio = (await publicar(`${MARCA} carrera de respuestas`)).id;
    try {
      const inv = (await invitar(await enListaCorta(desafio, capInvitada))).id;
      const { intento, ocurrio } = anotarConAlgoEnMedio(inv, async () => {
        // La invitada responde AHORA, por su ruta y en su transacción, que confirma.
        await ok(
          await enviar(`/collaboration-invitations/${inv}/actions/respond`, SID_INVITADA, {
            response: "rechazada",
            note: NOTA_DE_RECHAZO,
          }),
        );
      });
      const error = await intento.catch((e: unknown) => e);
      expect(ocurrio(), "la respuesta de la invitada no llegó a intercalarse: la prueba no midió nada").toBe(true);
      expect(error, "quien invita escribió encima de la respuesta de la invitada").toBeInstanceOf(DomainError);
      expect(error).toMatchObject({ code: "VT_CONFLICT" });
      expect(String((error as Error).message)).toMatch(/ya no está pendiente/);
      expect(String((error as Error).message)).not.toContain("collaboration_invitation");

      // La respuesta que vale es la de la invitada, entera.
      expect(await respuestaGuardada(inv)).toMatchObject({ status: "rechazada", nota: NOTA_DE_RECHAZO });
      expect(await quienRespondio(inv)).toEqual({ lado: "invitada", persona: CARLA_VT_IDENTITY });
      expect((await respuestasEnBitacora(ORG_UBB, desafio)).map((e) => e.detail.disposition)).toEqual(["rechazada"]);
      expect(await respuestasEnBitacora(ORG_AGRICOLA_LAS_VEGAS, desafio)).toEqual([]);
    } finally {
      // Pase lo que pase, la invitada deja de leer este desafío: un rojo aquí no
      // debe cambiar lo que cuentan las pruebas que siguen.
      await enviar(`/challenges/${desafio}/actions/close`, SID_EMPRESA, { reason: "Fin del caso de la carrera." });
    }
  });

  it("…ni anota una respuesta sobre una invitación que venció entre su lectura y su escritura", async () => {
    // La otra mitad de la misma escritura: el plazo. Se leyó en plazo y, al
    // escribir, ya no lo está. La base no se lo impide a quien invita —la fila
    // es suya y sigue «enviada»—: aquí la única barrera es el `UPDATE` del API.
    const desafio = (await publicar(`${MARCA} carrera de plazo`)).id;
    try {
      const inv = (await invitar(await enListaCorta(desafio, capInvitada))).id;
      const { intento, ocurrio } = anotarConAlgoEnMedio(inv, async () => {
        await migrador.query(
          `UPDATE collaboration_invitation
              SET sent_at = now() - interval '20 days', expires_at = now() - interval '6 days'
            WHERE id = $1`,
          [inv],
        );
      });
      const error = await intento.catch((e: unknown) => e);
      expect(ocurrio(), "el vencimiento no llegó a intercalarse: la prueba no midió nada").toBe(true);
      expect(error, "quien invita anotó una respuesta sobre una invitación vencida").toBeInstanceOf(DomainError);
      expect(error).toMatchObject({ code: "VT_CONFLICT" });
      expect(await respuestaGuardada(inv)).toEqual({ status: "enviada", nota: null, hora: null });
      expect(await respuestasEnBitacora(ORG_AGRICOLA_LAS_VEGAS, desafio)).toEqual([]);
    } finally {
      await enviar(`/challenges/${desafio}/actions/close`, SID_EMPRESA, { reason: "Fin del caso de la carrera." });
    }
  });

  // ──────── A-1: reinvitar y anotar. Comportamiento actual, decisión pendiente (C-3/C-7)
  it("ASÍ ESTÁ HOY (A-1, decisión pendiente C-3/C-7): tras un rechazo, quien invita reinvita y anota «aceptada» sobre la invitación nueva — y la invitada, al releer, ve que la registró quien invita (P8)", async () => {
    /*
     * ESTO NO ES UNA REGLA: es una MEDICIÓN de lo que hace el API el 13-10-2026,
     * escrita para que la decisión del dueño tenga de dónde partir y para que
     * cambiarlo sea un acto deliberado.
     *
     * C-2 impide pisar una respuesta YA DADA, y aquí se ve que lo cumple: la
     * fila que la invitada rechazó no se toca. Lo que NO impide es el rodeo, y
     * no es un fallo de C-2 sino dos rutas que existen y hacen cada una lo suyo:
     * tras un rechazo se puede invitar de nuevo (RF-010), y quien invita puede
     * anotar la respuesta de una invitación pendiente (C-3, sin decidir). Juntas
     * dan esto: la invitada rechaza, y sin que haga nada más pasa a figurar con
     * una invitación ACEPTADA, a leer otra vez el desafío, y con una nota que no
     * escribió. Si esa segunda ruta debe existir es C-3; si lo aceptado se puede
     * retirar, C-7.
     *
     * LO QUE CAMBIÓ CON P8 (concilio del 13-10-2026), y NO es una decisión sobre
     * lo anterior: sigue pasando, pero ya no es indistinguible. La fila guarda
     * de qué lado vino cada respuesta, y el API se lo dice a las DOS partes:
     * la invitación nueva dice `inviter`, la que la invitada rechazó dice
     * `invited`. La invitada, al releer, ve que esa «aceptada» la registró
     * quien invita, no ella.
     */
    const desafio = (await publicar(`${MARCA} reinvitar y anotar`)).id;
    try {
      const candidato = await enListaCorta(desafio, capInvitada);
      const primera = (await invitar(candidato, MENSAJE)).id;

      // 1. La invitada RECHAZA, con su nota, y deja de leer el desafío.
      await ok(
        await enviar(`/collaboration-invitations/${primera}/actions/respond`, SID_INVITADA, {
          response: "rechazada",
          note: NOTA_DE_RECHAZO,
        }),
      );
      const rechazada = await respuestaGuardada(primera);
      expect(rechazada).toMatchObject({ status: "rechazada", nota: NOTA_DE_RECHAZO });
      expect((await pedir(`/challenges/${desafio}`, SID_INVITADA)).status).toBe(404);

      // 2. La dueña «invita de nuevo». Tras un rechazo la ruta de invitar se lo
      //    permite, y la invitada vuelve a tener una invitación pendiente.
      const segunda = (await invitar(candidato)).id;
      expect(segunda).not.toBe(primera);
      expect(await enBandeja(SID_INVITADA, segunda)).toBeDefined();

      // 3. …y la dueña «registra que aceptó» sobre la NUEVA, por su ruta de
      //    anotar. La invitada no ha hecho nada desde que rechazó.
      const anotada = await ok<Invitacion>(
        await enviar(`/collaboration-invitations/${segunda}/actions/respond`, SID_EMPRESA, {
          response: "aceptada",
          note: NOTA_DE_QUIEN_INVITA,
        }),
      );
      expect(anotada.status).toBe("aceptada");
      // P8. A quien la anota se le dice lo que es: la registró quien invita.
      expect(anotada.respondedBy).toBe("inviter");
      sinPersonas(anotada, "la respuesta de responder, para quien invita");

      // ── QUÉ QUEDA GUARDADO
      // La invitación que la invitada rechazó, INTACTA: estado, hora y nota (C-2).
      expect(await respuestaGuardada(primera)).toEqual(rechazada);
      // La nueva, ACEPTADA, con la nota de la empresa.
      expect(await respuestaGuardada(segunda)).toMatchObject({ status: "aceptada", nota: NOTA_DE_QUIEN_INVITA });
      // Y QUIÉN dio cada una (P8): el rechazo, la invitada y su persona; la
      // «aceptada», quien invita y la suya. Ninguna de las dos firma por la otra.
      expect(await quienRespondio(primera)).toEqual({ lado: "invitada", persona: CARLA_VT_IDENTITY });
      expect(await quienRespondio(segunda)).toEqual({ lado: "quien_invita", persona: RODRIGO_VT_IDENTITY });

      // ── QUÉ VE LA DUEÑA
      // Su lista enseña la ÚLTIMA invitación del candidato: «aceptada». El
      // rechazo anterior no aparece en ella.
      const candidatos = await ok<Candidato[]>(await pedir(`/challenges/${desafio}/candidates`, SID_EMPRESA));
      expect(candidatos).toHaveLength(1);
      expect(candidatos[0]).toMatchObject({ id: candidato, invitationId: segunda, invitationStatus: "aceptada" });
      // P8. Pero su lista ya no la deja pasar por una aceptación de la otra
      // parte: dice que esa respuesta la registró la propia empresa.
      expect(candidatos[0]!.invitationRespondedBy).toBe("inviter");
      sinPersonas(candidatos, "la lista de candidatos, para quien invita");
      // Y cuenta a la invitada entre quienes leen el desafío por invitación.
      expect((await ok<Desafio>(await pedir(`/challenges/${desafio}`, SID_EMPRESA))).visibleTo.invitedOrganizations).toBe(1);

      // ── QUÉ VE LA INVITADA, sin haber hecho nada después de rechazar
      // Vuelve a LEER el desafío que rechazó…
      const ficha = await ok<Desafio>(await pedir(`/challenges/${desafio}`, SID_INVITADA));
      expect(ficha.access).toBe("invitation");
      expect((await invitados(SID_INVITADA)).filas.map((x) => x.id)).toContain(desafio);
      // …con UNA invitación, la nueva (la que rechazó ya no la lee), que figura
      // ACEPTADA y con una nota que ella no escribió.
      expect(ficha.receivedInvitations!.map((i) => i.id)).toEqual([segunda]);
      expect(ficha.receivedInvitations![0]).toMatchObject({ status: "aceptada", responseNote: NOTA_DE_QUIEN_INVITA });
      // P8. LO QUE AHORA PUEDE VER: que esa respuesta NO la dio ella. La
      // invitación figura aceptada, y dice que la registró quien invita.
      expect(ficha.receivedInvitations![0]!.respondedBy).toBe("inviter");
      // Sabe de qué lado vino; no qué persona de la empresa lo anotó.
      sinPersonas(ficha, "la ficha, para la invitada");
      const enSuLista = (await invitados(SID_INVITADA)).filas.find((x) => x.id === desafio);
      expect(enSuLista?.receivedInvitations?.[0]?.respondedBy).toBe("inviter");
      // No le queda nada que responder: ni está en su bandeja ni puede rechazarla.
      expect(await enBandeja(SID_INVITADA, segunda)).toBeUndefined();
      const tarde = await enviar(`/collaboration-invitations/${segunda}/actions/respond`, SID_INVITADA, {
        response: "rechazada",
        note: NOTA_DE_RECHAZO,
      });
      expect(tarde.status).toBe(409);
      expect((await json<Envelope>(tarde)).error?.message).toMatch(/ya no está pendiente/);
      expect(await respuestaGuardada(segunda)).toMatchObject({ status: "aceptada", nota: NOTA_DE_QUIEN_INVITA });

      // ── QUÉ DICE LA BITÁCORA DE CADA UNA
      // La de la invitada: su rechazo, y nada más. La de la empresa: una
      // «aceptada», con la persona de la empresa como actor. Las dos son
      // ciertas, y juntas no cuentan la misma historia.
      const deLaInvitada = await respuestasEnBitacora(ORG_UBB, desafio);
      expect(deLaInvitada.map((e) => e.detail.disposition)).toEqual(["rechazada"]);
      expect(deLaInvitada[0]!.detail.respondedBy).toBe("invited");
      const deLaEmpresa = await respuestasEnBitacora(ORG_AGRICOLA_LAS_VEGAS, desafio);
      expect(deLaEmpresa.map((e) => e.detail.disposition)).toEqual(["aceptada"]);
      expect(deLaEmpresa[0]!.actor_identity).toBe(RODRIGO_VT_IDENTITY);
      // P8. Y cada evento dice de qué lado es la respuesta que registra.
      expect(deLaEmpresa[0]!.detail.respondedBy).toBe("inviter");
    } finally {
      // La invitada deja de leer este desafío: las pruebas que siguen cuentan
      // los que lee por invitación.
      await enviar(`/challenges/${desafio}/actions/close`, SID_EMPRESA, { reason: "Fin del caso de reinvitar y anotar." });
    }
  });

  // ───────────────── el plazo: el mismo día en la bandeja y en la ficha (H-3)
  it("una invitación que vence a las 22:30 de Chile dice el MISMO día en la bandeja que en la ficha", async () => {
    /*
     * La ficha entrega el instante (`expiresAt`); la bandeja, un día (`plazo`).
     * Hasta el 13-10-2026 ese día salía de las partes LOCALES del proceso del
     * API. El de producción corre en UTC, y a las 22:30 de Chile en UTC ya es el
     * día siguiente: la bandeja decía «vence el 15» de una invitación que la
     * ficha, leída en Chile, daba por vencida el 14 por la noche.
     *
     * En una máquina con el huso de Chile el defecto no se ve: esta prueba se
     * puso en rojo corriéndola con TZ=UTC. Con el arreglo el día lo calcula la
     * base en la zona del negocio y da igual dónde corra el proceso.
     */
    const desafio = (await publicar(`${MARCA} plazo de noche`)).id;
    try {
      const inv = (await invitar(await enListaCorta(desafio, capInvitada))).id;
      // Vence dentro de cinco días, a las 22:30 de Chile. PostgreSQL dice qué
      // día es ese instante allí y qué día es en UTC.
      const fila = (
        await migrador.query<{ instante: Date; chile: string; utc: string }>(
          `UPDATE collaboration_invitation
              SET expires_at = (((now() AT TIME ZONE 'America/Santiago')::date + 5) + time '22:30')
                               AT TIME ZONE 'America/Santiago'
            WHERE id = $1
          RETURNING expires_at AS instante,
                    to_char(expires_at AT TIME ZONE 'America/Santiago', 'YYYY-MM-DD') AS chile,
                    to_char(expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS utc`,
          [inv],
        )
      ).rows[0]!;
      // Control: el caso cae en la franja en que los dos días difieren. Si
      // coincidieran, lo de abajo pasaría con el defecto puesto.
      expect(fila.utc, "a las 22:30 de Chile el día UTC tendría que ser el siguiente").not.toBe(fila.chile);

      // LA FICHA: el mismo instante que guarda la base, sin mover.
      const ficha = await ok<Desafio>(await pedir(`/challenges/${desafio}`, SID_INVITADA));
      const recibida = ficha.receivedInvitations!.find((i) => i.id === inv)!;
      expect(new Date(recibida.expiresAt).getTime()).toBe(fila.instante.getTime());

      // LA BANDEJA: el día de ESE instante en Chile, que es el que una persona
      // lee en la ficha. No el de UTC, ni el del huso de quien sirva la petición.
      const pendiente = await enBandeja(SID_INVITADA, inv);
      expect(pendiente, "la invitación no está en la bandeja").toBeDefined();
      expect(pendiente!.plazo).toBe(fila.chile);
      expect(pendiente!.plazo).not.toBe(fila.utc);
    } finally {
      await enviar(`/challenges/${desafio}/actions/close`, SID_EMPRESA, { reason: "Fin del caso del plazo." });
    }
  });

  it("CADUCAR cierra la lectura aunque nadie la haya marcado como expirada; reinvitar la vuelve a abrir", async () => {
    d3 = (await publicar(`${MARCA} riego tecnificado`)).id;
    const candidato = await enListaCorta(d3, capInvitada);
    invitacionD3 = (await invitar(candidato)).id;
    expect((await pedir(`/challenges/${d3}`, SID_INVITADA)).status).toBe(200);

    // El plazo pasa. La fila sigue en `enviada`: no hay tarea programada que la
    // mueva, y la vigencia se compara con el reloj de la base.
    await migrador.query(
      `UPDATE collaboration_invitation
          SET sent_at = now() - interval '20 days', expires_at = now() - interval '6 days'
        WHERE id = $1`,
      [invitacionD3],
    );
    // Vencida y sin marcar: también el cuerpo entero de «no existe» (C-10).
    expect(await comparable(await pedir(`/challenges/${d3}`, SID_INVITADA))).toEqual(
      await fichaDeUnDesafioInventado(SID_INVITADA),
    );
    expect(await enBandeja(SID_INVITADA, invitacionD3)).toBeUndefined();
    expect((await invitados(SID_INVITADA)).filas.map((x) => x.id)).toEqual([d1]);
    const tarde = await enviar(`/collaboration-invitations/${invitacionD3}/actions/respond`, SID_INVITADA, {
      response: "aceptada",
    });
    expect(tarde.status).toBe(404);
    expect(await comparable(tarde)).toEqual(await respuestaAUnaInvitacionInventada(SID_INVITADA));
    expect((await ok<Desafio>(await pedir(`/challenges/${d3}`, SID_EMPRESA))).visibleTo.invitedOrganizations).toBe(0);

    // RF-010: la empresa caduca la vencida e invita de nuevo.
    expect((await ok<{ expired: number }>(await enviar("/collaboration-invitations/actions/expire-overdue", SID_EMPRESA))).expired).toBeGreaterThanOrEqual(1);
    const nueva = await invitar(candidato);
    const d = await ok<Desafio>(await pedir(`/challenges/${d3}`, SID_INVITADA));
    // De las dos, la invitada sólo ve la vigente.
    expect(d.receivedInvitations!.map((i) => i.id)).toEqual([nueva.id]);
    invitacionD3 = nueva.id;
  });

  // ──────────────────────────────────── decisión B: el desafío deja de estar publicado
  it("la empresa CIERRA el desafío: quien aceptó deja de leerlo, y la pendiente ya no se responde", async () => {
    for (const d of [d1, d3]) {
      await ok(await enviar(`/challenges/${d}/actions/close`, SID_EMPRESA, { reason: "Ya encontramos con quién trabajar." }));
    }
    // D1 lo había aceptado; D3 tenía la invitación pendiente. Para la invitada
    // un desafío cerrado es, con el cuerpo entero, uno que no existe (C-10): ni
    // que se cerró ni por qué se le dice a quien ya no lo lee.
    const inventado = await fichaDeUnDesafioInventado(SID_INVITADA);
    expect(inventado.status).toBe(404);
    expect(await comparable(await pedir(`/challenges/${d1}`, SID_INVITADA))).toEqual(inventado);
    expect(await comparable(await pedir(`/challenges/${d3}`, SID_INVITADA))).toEqual(inventado);
    expect((await invitados(SID_INVITADA)).filas).toEqual([]);
    expect(await enBandeja(SID_INVITADA, invitacionD3)).toBeUndefined();

    const res = await enviar(`/collaboration-invitations/${invitacionD3}/actions/respond`, SID_INVITADA, {
      response: "aceptada",
    });
    expect(res.status).toBe(409);
    expect((await json<Envelope>(res)).error?.message).toMatch(/ya no está abierto/);
    expect(await respuestasEnBitacora(ORG_UBB, d3)).toEqual([]);

    // La dueña sigue leyendo lo suyo, y ya no lo lee ninguna invitada.
    const cerrado = await ok<Desafio>(await pedir(`/challenges/${d1}`, SID_EMPRESA));
    expect(cerrado.status).toBe("closed");
    expect(cerrado.closureReason).toBe("Ya encontramos con quién trabajar.");
    expect(cerrado.visibleTo).toEqual({ owner: true, admissibilityReviewer: true, invitedOrganizations: 0 });
  });

  // ─────────────── C-6 del CONTRA: la organización que REVISA y además es INVITADA
  it("ASÍ ESTÁ HOY (C-6, sin decidir): quien revisa la admisibilidad y además es invitada lee la ficha como revisora, sin su invitación", async () => {
    /*
     * ESTO NO ES UNA REGLA: es una MEDICIÓN de lo que hace el API el 13-10-2026,
     * escrita para que la decisión del dueño tenga de dónde partir y para que
     * cambiar el comportamiento sea un acto deliberado —quien lo cambie tendrá
     * que cambiar esta prueba, y decir por qué—.
     *
     * La Secretaría Técnica revisa la admisibilidad de los desafíos (0081), y por
     * eso ya lee los que le enviaron. Si además la empresa la INVITA a colaborar
     * en uno, la ficha tiene dos caminos para traerlo y gana el primero que se
     * prueba, que es el de revisión (`getChallenge`): `access` no dice que fue
     * invitada y la invitación no viaja.
     */
    const desafio = (await publicar(`${MARCA} mesa técnica invitada`)).id;
    const inv = (await invitar(await enListaCorta(desafio, capOperador), MENSAJE)).id;

    // 1. LA FICHA: como revisora. Ni `access: invitation` ni `receivedInvitations`.
    const ficha = await ok<Desafio>(await pedir(`/challenges/${desafio}`, SID_ST));
    expect(ficha.access).toBe("admissibility_review");
    expect(ficha).not.toHaveProperty("receivedInvitations");
    expect(ficha.visibleTo.invitedOrganizations).toBeNull();
    // Recibe lo que recibe quien revisa, que la invitada a secas NO recibe.
    expect(ficha.reviewedAt).not.toBeNull();
    // Y la lista de siempre la trae igual, por el mismo camino.
    const enLaDeSiempre = (await ok<Desafio[]>(await pedir("/challenges?limit=200", SID_ST))).find(
      (x) => x.id === desafio,
    );
    expect(enLaDeSiempre?.access).toBe("admissibility_review");
    expect(enLaDeSiempre).not.toHaveProperty("receivedInvitations");

    // 2. LA LISTA DE INVITACIONES y LA BANDEJA sí lo saben: ahí sólo hay un camino.
    const enLaDeInvitadas = (await invitados(SID_ST)).filas.find((x) => x.id === desafio);
    expect(enLaDeInvitadas?.access).toBe("invitation");
    expect(enLaDeInvitadas?.receivedInvitations?.map((i) => i.id)).toEqual([inv]);
    const pendiente = await enBandeja(SID_ST, inv);
    expect(pendiente, "la bandeja de quien revisa no trae la invitación que recibió").toBeDefined();
    expect(pendiente!.desafioId).toBe(desafio);

    // 3. RESPONDER: el API se lo permite, con el id que la ficha no le dio.
    const respuesta = await enviar(`/collaboration-invitations/${inv}/actions/respond`, SID_ST, {
      response: "aceptada",
      note: NOTA,
    });
    expect(respuesta.status, await respuesta.clone().text()).toBe(200);
    expect((await json<Invitacion>(respuesta)).status).toBe("aceptada");
    expect((await respuestasEnBitacora(ORG_ST_NUBLE, desafio)).map((e) => e.detail.disposition)).toEqual(["aceptada"]);

    // 4. Y después de aceptar, la ficha sigue sin decirle nada de su invitación.
    const despues = await ok<Desafio>(await pedir(`/challenges/${desafio}`, SID_ST));
    expect(despues.access).toBe("admissibility_review");
    expect(despues).not.toHaveProperty("receivedInvitations");
    expect(await enBandeja(SID_ST, inv)).toBeUndefined();
    // La dueña sí cuenta a esa organización entre las que leen por invitación.
    expect((await ok<Desafio>(await pedir(`/challenges/${desafio}`, SID_EMPRESA))).visibleTo.invitedOrganizations).toBe(1);
  });

  // ─────────────────────────────── C-4 del CONTRA: el candidato cruzado (13-10-2026)
  it("OTRA empresa no le abre este desafío a un tercero: invitar sobre un candidato colgado de un desafío ajeno es 404", async () => {
    // La 0014 no impide, por SQL, que una organización cuelgue un candidato SUYO
    // del desafío publicado de otra: la clave foránea es llana y la integridad
    // referencial no pasa por RLS. Con la primera versión de la 0089 la
    // invitación sobre ese candidato quedaba sellada con el desafío AJENO, y la
    // invitada lo leía sin que su dueña la hubiera invitado nunca.
    //
    // D2 sigue publicado y a UnACh nadie la invitó a él.
    expect((await pedir(`/challenges/${d2}`, SID_NO_INVITADA)).status).toBe(404);
    const cruzado = (
      await migrador.comoOrg<{ id: string }>(
        ORG_ANDES_SPA,
        `INSERT INTO match_candidate (organization_id, challenge_id, capability_id, origin, rationale, status,
                                      shortlisted_by, shortlisted_at, created_by)
         VALUES ($1, $2, $3, 'manual', $4, 'en_shortlist', $5, now(), $5) RETURNING id`,
        [ORG_ANDES_SPA, d2, capNoInvitada, FUNDAMENTO, identidadOtraEmpresa],
      )
    ).rows[0]!.id;

    // La otra empresa invita por la ruta de verdad, con un rol que invita.
    const res = await enviar(`/match-candidates/${cruzado}/actions/invite`, SID_OTRA_EMPRESA, { message: MENSAJE });
    expect(res.status, await res.clone().text()).toBe(404);
    const recibido = await comparable(res);
    expect(recibido.cuerpo.error.code).toBe("VT_NOT_FOUND");
    // El mismo cuerpo, entero, que un candidato que no existe: no confirma que
    // el desafío exista.
    expect(recibido).toEqual(
      await comparable(
        await enviar(`/match-candidates/${randomUUID()}/actions/invite`, SID_OTRA_EMPRESA, { message: MENSAJE }),
      ),
    );
    // Ni el nombre de la restricción ni el de la tabla salen al cliente.
    expect(JSON.stringify(recibido)).not.toContain("collaboration_invitation");

    // No quedó invitación, y UnACh sigue sin leer el desafío por ninguna ruta.
    const dejadas = await migrador.comoOrg(
      ORG_ANDES_SPA,
      `SELECT 1 FROM collaboration_invitation WHERE candidate_id = $1`,
      [cruzado],
    );
    expect(dejadas.rowCount, "la invitación cruzada entró en la base").toBe(0);
    expect((await pedir(`/challenges/${d2}`, SID_NO_INVITADA)).status).toBe(404);
    expect((await invitados(SID_NO_INVITADA)).filas.map((x) => x.id)).not.toContain(d2);
    const bandeja = await ok<{ items: Pendiente[] }>(await pedir("/work-queue", SID_NO_INVITADA));
    expect(bandeja.items.filter((p) => p.desafioId === d2)).toEqual([]);
    // Y la dueña no ve cambiar quién lo lee.
    expect((await ok<Desafio>(await pedir(`/challenges/${d2}`, SID_EMPRESA))).visibleTo.invitedOrganizations).toBe(0);
  });

  // ───── N-2: el candidato cruzado estorba a la dueña. Comportamiento actual, SIN arreglar
  it("ASÍ ESTÁ HOY (N-2, sin arreglar): el candidato que otra empresa colgó de este desafío le impide a la dueña proponer esa capacidad, y su lista no lo muestra", async () => {
    /*
     * ESTO NO ES UNA REGLA: es una MEDICIÓN de lo que hace el API el 13-10-2026.
     *
     * C-4 cerró lo grave: el candidato cruzado ya no abre el desafío a nadie.
     * Pero el candidato SIGUE EXISTIENDO —la 0014 lo admite por SQL— y cuenta
     * para la restricción «una capacidad se propone una vez por desafío»
     * (`match_candidate_unico`), que no mira de quién es la fila. La dueña no lo
     * ve, porque RLS sólo le enseña sus candidatos; la búsqueda le OFRECE esa
     * capacidad como disponible; y cuando la propone el motor la rechaza por
     * una fila de otra organización, con la frase «ya está propuesta».
     *
     * Arreglarlo pide que el candidato sea de la organización dueña del desafío
     * —clave compuesta en `match_candidate`—: una migración nueva sobre una
     * tabla con historia, y contar antes en producción. No va en #343. Quien lo
     * arregle verá esta prueba en rojo y la cambiará por la que diga que el
     * candidato cruzado ya no entra.
     */
    // La premisa, comprobada: el candidato cruzado del caso anterior sigue ahí,
    // es de la OTRA empresa y cuelga de D2 con la capacidad de UnACh.
    const cruzados = await migrador.comoOrg<{ id: string }>(
      ORG_ANDES_SPA,
      `SELECT id FROM match_candidate WHERE challenge_id = $1 AND capability_id = $2 AND organization_id = $3`,
      [d2, capNoInvitada, ORG_ANDES_SPA],
    );
    expect(cruzados.rowCount, "sin el candidato cruzado esta prueba no mide nada").toBe(1);

    // La dueña NO lo tiene en su lista de candidatos de D2…
    const antes = await ok<Candidato[]>(await pedir(`/challenges/${d2}/candidates`, SID_EMPRESA));
    expect(antes.map((c) => c.id)).not.toContain(cruzados.rows[0]!.id);
    expect(antes.map((c) => c.capabilityId)).not.toContain(capNoInvitada);
    // …y la búsqueda de compatibles le OFRECE esa capacidad: para ella no está propuesta.
    const compatibles = await ok<Array<{ capabilityId: string }>>(
      await pedir(`/challenges/${d2}/compatible-capabilities?q=${encodeURIComponent(MARCA)}`, SID_EMPRESA),
    );
    expect(compatibles.map((c) => c.capabilityId)).toContain(capNoInvitada);

    // La propone, por la ruta de verdad y con todo en regla.
    const res = await enviar(`/challenges/${d2}/candidates`, SID_EMPRESA, {
      capabilityId: capNoInvitada,
      origin: "manual",
      rationale: FUNDAMENTO,
    });
    // HOY: 409, con una frase que habla de algo que ella no puede ver.
    expect(res.status, await res.clone().text()).toBe(409);
    const cuerpo = await json<Envelope>(res);
    expect(cuerpo.error?.code).toBe("VT_CONFLICT");
    expect(cuerpo.error?.message).toBe("Esa capacidad ya está propuesta para este desafío.");

    // «Ya está propuesta», y su lista sigue igual que antes: sin ella.
    const despues = await ok<Candidato[]>(await pedir(`/challenges/${d2}/candidates`, SID_EMPRESA));
    expect(despues.map((c) => c.id).sort()).toEqual(antes.map((c) => c.id).sort());
    expect(despues.map((c) => c.capabilityId)).not.toContain(capNoInvitada);
    // Y sigue saliendo entre las compatibles: puede intentarlo otra vez, con el mismo resultado.
    const otraVez = await ok<Array<{ capabilityId: string }>>(
      await pedir(`/challenges/${d2}/compatible-capabilities?q=${encodeURIComponent(MARCA)}`, SID_EMPRESA),
    );
    expect(otraVez.map((c) => c.capabilityId)).toContain(capNoInvitada);
  });

  // ───────────────────────────────────────────── lo que NO cambia para quien invita
  it("la que invita sigue pudiendo anotar la respuesta, y su rastro nombra el DESAFÍO", async () => {
    d4 = (await publicar(`${MARCA} logística de despacho`)).id;
    const candidato = await enListaCorta(d4, capInvitada);
    const inv = await invitar(candidato);
    const r = await ok<Invitacion>(
      await enviar(`/collaboration-invitations/${inv.id}/actions/respond`, SID_EMPRESA, {
        response: "rechazada",
        note: "Lo dijeron por teléfono.",
      }),
    );
    expect(r.status).toBe("rechazada");
    // A quien invita sí le llega el candidato: es suyo.
    expect(r.candidateId).toBe(candidato);
    // P8. Y queda dicho QUIÉN la registró: quien invita, con la persona de su
    // sesión. Por el API, sólo el lado.
    expect(r.respondedBy).toBe("inviter");
    sinPersonas(r, "la respuesta de responder, para quien invita");
    expect(await quienRespondio(inv.id)).toEqual({ lado: "quien_invita", persona: RODRIGO_VT_IDENTITY });
    const suLista = await ok<Candidato[]>(await pedir(`/challenges/${d4}/candidates`, SID_EMPRESA));
    expect(suLista.find((c) => c.id === candidato)).toMatchObject({
      invitationStatus: "rechazada",
      invitationRespondedBy: "inviter",
    });
    // El evento cae en la bitácora de la EMPRESA, que es quien respondió, y su
    // sujeto es el desafío. Hasta la 0089 era el id del candidato.
    const eventos = await respuestasEnBitacora(ORG_AGRICOLA_LAS_VEGAS, d4);
    expect(eventos).toHaveLength(1);
    expect(eventos[0]!.actor_identity).toBe(RODRIGO_VT_IDENTITY);
    expect(eventos[0]!.detail).toEqual({
      subjectId: d4,
      disposition: "rechazada",
      capabilityId: capInvitada,
      respondedBy: "inviter",
    });
    expect(await respuestasEnBitacora(ORG_AGRICOLA_LAS_VEGAS, candidato)).toEqual([]);
    expect(await respuestasEnBitacora(ORG_UBB, d4)).toEqual([]);
    // Y al anotarla rechazada, la invitada deja de leer.
    expect((await pedir(`/challenges/${d4}`, SID_INVITADA)).status).toBe(404);
  });

  it("el LADO y la PERSONA no vienen del cuerpo de la petición: cada parte firma por sí misma aunque mande otra cosa (P8)", async () => {
    /*
     * ADR-026 aplicado a la respuesta: de qué lado viene lo decide el servidor
     * por DE QUIÉN es la invitación y quién es la organización de la sesión, y
     * la persona es la de la sesión. Un cuerpo que diga otra cosa no cambia
     * nada. Y si el servidor se equivocara, la base no dejaría entrar la fila
     * (`db/tests/m04-la-invitada-lee-y-responde.sql`, INV-12k…n e INV-20).
     */
    const desafio = (await publicar(`${MARCA} firmar por otro`)).id;
    try {
      const candidato = await enListaCorta(desafio, capInvitada);

      // QUIEN INVITA anota, y su cuerpo dice que respondió la invitada, con la
      // persona de la invitada.
      const una = (await invitar(candidato)).id;
      const anotada = await ok<Invitacion>(
        await enviar(`/collaboration-invitations/${una}/actions/respond`, SID_EMPRESA, {
          response: "rechazada",
          respondedBy: "invited",
          respondedSide: "invitada",
          responded_side: "invitada",
          respondedById: CARLA_VT_IDENTITY,
          responded_by: CARLA_VT_IDENTITY,
        }),
      );
      expect(anotada.respondedBy).toBe("inviter");
      expect(await quienRespondio(una)).toEqual({ lado: "quien_invita", persona: RODRIGO_VT_IDENTITY });

      // LA INVITADA responde otra, y su cuerpo dice que la anotó quien invita,
      // con la persona de quien invita.
      const otra = (await invitar(candidato)).id;
      const respondida = await ok<Invitacion>(
        await enviar(`/collaboration-invitations/${otra}/actions/respond`, SID_INVITADA, {
          response: "aceptada",
          respondedBy: "inviter",
          respondedSide: "quien_invita",
          responded_side: "quien_invita",
          respondedById: RODRIGO_VT_IDENTITY,
          responded_by: RODRIGO_VT_IDENTITY,
        }),
      );
      expect(respondida.respondedBy).toBe("invited");
      expect(await quienRespondio(otra)).toEqual({ lado: "invitada", persona: CARLA_VT_IDENTITY });

      // Y las dos partes leen lo mismo de la última: la respondió la invitada.
      const candidatos = await ok<Candidato[]>(await pedir(`/challenges/${desafio}/candidates`, SID_EMPRESA));
      expect(candidatos[0]).toMatchObject({ invitationId: otra, invitationStatus: "aceptada", invitationRespondedBy: "invited" });
      const ficha = await ok<Desafio>(await pedir(`/challenges/${desafio}`, SID_INVITADA));
      expect(ficha.receivedInvitations!.map((i) => [i.id, i.status, i.respondedBy])).toEqual([[otra, "aceptada", "invited"]]);
    } finally {
      await enviar(`/challenges/${desafio}/actions/close`, SID_EMPRESA, { reason: "Fin del caso de firmar por otro." });
    }
  });

  it("una invitación PENDIENTE no dice quién respondió: null para las dos partes (P8)", async () => {
    const desafio = (await publicar(`${MARCA} pendiente sin lado`)).id;
    try {
      const candidato = await enListaCorta(desafio, capInvitada);
      const enviada = await invitar(candidato);
      expect(enviada.respondedBy).toBeNull();
      expect(await quienRespondio(enviada.id)).toEqual({ lado: null, persona: null });
      const candidatos = await ok<Candidato[]>(await pedir(`/challenges/${desafio}/candidates`, SID_EMPRESA));
      expect(candidatos[0]).toMatchObject({ invitationStatus: "enviada", invitationRespondedBy: null });
      const ficha = await ok<Desafio>(await pedir(`/challenges/${desafio}`, SID_INVITADA));
      expect(ficha.receivedInvitations![0]).toMatchObject({ status: "enviada", respondedBy: null });
    } finally {
      await enviar(`/challenges/${desafio}/actions/close`, SID_EMPRESA, { reason: "Fin del caso de la pendiente." });
    }
  });

  it("no se invita por una capacidad que su dueña dejó de compartir: 409 con qué hacer, no un 500", async () => {
    const candidato = await enListaCorta(d4, capNoInvitada);
    await migrador.comoOrg(ORG_UNACH, `UPDATE capability SET visibility = 'institucional' WHERE id = $1`, [
      capNoInvitada,
    ]);
    const res = await enviar(`/match-candidates/${candidato}/actions/invite`, SID_EMPRESA, {});
    expect(res.status).toBe(409);
    const cuerpo = await json<Envelope>(res);
    expect(cuerpo.error?.code).toBe("VT_CONFLICT");
    expect(cuerpo.error?.message).toMatch(/ya no está compartida/);
    // Ni el nombre de la restricción ni el de la tabla salen al cliente.
    expect(JSON.stringify(cuerpo)).not.toContain("collaboration_invitation");
  });
});
