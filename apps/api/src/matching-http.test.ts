/**
 * M04 de punta a punta con PostgreSQL real.
 *
 * Lo que aquí se mide y no se puede medir con un `tx` falso: que el control P0
 * —RF-004, ninguna recomendación se convierte en invitación sin que una persona
 * la ponga en lista corta— lo impone el MOTOR. Las pruebas unitarias comprueban
 * que el servicio responde 409 con una frase entendible; éstas comprueban que,
 * aunque el servicio se equivocara, la base lo rechazaría igual.
 *
 * #353 (el corte, 0100; decisión del dueño L-214). REESCRITA A PROPÓSITO.
 * Hasta el corte, UnACh gestionaba el matching de SU desafío de punta a punta.
 * Desde el corte el matching lo gestiona la SECRETARÍA TÉCNICA de la región
 * (0095), y la organización dueña que no es operador LEE su lista corta y sus
 * invitaciones. Así que aquí hay dos sesiones donde había una:
 *   · SID_ST: la Secretaría Técnica, que busca, propone, pone en lista corta,
 *     descarta e invita;
 *   · SID_DUENA: la universidad dueña del desafío, que lee, se lleva la copia
 *     de su organización, recibe 403 al responder como quien invita (I-19) y
 *     responde COMO INVITADA la invitación que la Secretaría Técnica le envió
 *     por una capacidad suya (#352 H1).
 * Las dos organizaciones son PROPIAS de la prueba, con la región declarada: la
 * Secretaría Técnica gestiona lo de su región declarada por las dos (D-13.4), y
 * las del seed no la declaran. Se retiran al terminar.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { MIN_FUNDAMENTO_CANDIDATO, MIN_MOTIVO_DESCARTE_CANDIDATO } from "@vt/contracts";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { randomUUID } from "node:crypto";
import {
  RODRIGO_VT_IDENTITY,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  ORG_AGRICOLA_LAS_VEGAS,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
/** La Secretaría Técnica propia de la prueba: gestiona el matching (#353). */
const SID_ST = "5f000000-0000-4000-8000-00000000d001";
const SID_AGRICOLA = "5f000000-0000-4000-8000-00000000d002";
/** La universidad dueña del desafío, propia de la prueba: lee (#353). */
const SID_DUENA = "5f000000-0000-4000-8000-00000000d003";
const MARCA = `mhttp-${Date.now().toString(36)}`;
/** Las dos organizaciones propias, con su persona y su membresía. */
const UNIV = randomUUID();
const OPER = randomUUID();
const alguien = () => ({ persona: randomUUID(), identidad: randomUUID(), membresia: randomUUID() });
const propias = [
  { org: UNIV, kind: "universidad", rol: "gestor_institucional", sid: SID_DUENA, ...alguien() },
  { org: OPER, kind: "operador", rol: "gestor_regional", sid: SID_ST, ...alguien() },
] as const;
/** La persona de la universidad dueña y la de la Secretaría Técnica. */
const PERSONA_DUENA = propias[0].identidad;
const PERSONA_ST = propias[1].identidad;
const FUNDAMENTO =
  "Tiene planta de frio a 40 km del predio y experiencia documentada en berries.";

interface Candidato {
  id: string;
  status: string;
  origin: string;
  capabilityTitle: string;
  organizationName: string;
  invitationId: string | null;
  invitationStatus: string | null;
}

describe("M04: matching por HTTP", () => {
  let app: INestApplication;
  let baseUrl: string;
  // Con el tenant puesto: vt_migrator es dueño de las tablas, pero FORCE ROW
  // LEVEL SECURITY se lo aplica igual (ADR-043). El grueso de los datos es de
  // la universidad dueña —el desafío y todo lo que cuelga de él, también lo que
  // escribe la Secretaría Técnica (0095)—, así que ése es el tenant por
  // defecto; las capacidades de Agrícola van por `comoOrg`. Desde la 0100 el
  // migrador lee y borra lo de la dueña por su política de operación.
  let migrador: MigradorConTenant;
  let desafio = "";
  let capacidadCompartida = "";
  let capacidadReservada = "";
  // Dos capacidades más, sólo para el ciclo de vida de la invitación: el
  // UNIQUE (challenge_id, capability_id) impide reutilizar la primera, y estas
  // pruebas necesitan candidatos que no arrastren el estado de las anteriores.
  let capacidadSegunda = "";
  let capacidadTercera = "";
  // Con un «%» LITERAL en el título, para el caso del escape de comodines.
  let capacidadConPorcentaje = "";
  // I-19 (#357). Una capacidad de la PROPIA universidad dueña: con ella la
  // Secretaría Técnica invita, en su nombre, a la propia dueña, que es el único
  // caso en que la organización de la invitación la responde (como invitada).
  let capacidadPropia = "";
  // Las dos invitaciones que responden las pruebas de I-19, por su id: las de
  // más abajo las vuelven a poner vencidas y no pueden elegir otra al azar.
  let invitacionALaOtra = "";
  let invitacionASiMisma = "";
  const NOTA_DE_LA_INVITADA = "Aceptamos; coordinemos la visita al packing en noviembre.";
  const NOTA_PROPIA = "Nos invitamos a nosotros mismos: el laboratorio propio cubre la etapa 1.";
  // `org` es de quién son las filas: sin él, el DELETE de limpieza de las
  // capacidades no alcanzaría ninguna fila y dejaría basura de otra corrida.
  const limpiar: { tabla: string; org: string; ids: string[] }[] = [];

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: {
        cookie: `vt_sid=${sid}`,
        "content-type": "application/json",
        ...(init.headers ?? {}),
      },
    });

  const proponer = (capabilityId: string, origin = "manual") =>
    pedir(`/challenges/${desafio}/candidates`, SID_ST, {
      method: "POST",
      body: JSON.stringify({ capabilityId, origin, rationale: FUNDAMENTO }),
    });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    migrador = migradorConTenant(UNIV, URL_MIGRADOR);

    for (const o of propias) {
      await migrador.sinTenant(`INSERT INTO organization (id, legal_name, kind, region) VALUES ($1, $2, $3, 'Ñuble')`, [
        o.org,
        `${MARCA} ${o.kind}`,
        o.kind,
      ]);
      await migrador.sinTenant(`INSERT INTO person (id, full_name) VALUES ($1, $2)`, [o.persona, `${MARCA} persona`]);
      await migrador.sinTenant(`INSERT INTO vt_identity (id, person_id) VALUES ($1, $2)`, [o.identidad, o.persona]);
      await migrador.comoOrg(
        o.org,
        `INSERT INTO membership (id, vt_identity_id, organization_id, role, status) VALUES ($1, $2, $3, $4, 'active')`,
        [o.membresia, o.identidad, o.org, o.rol],
      );
    }

    const svc = app.get(SessionService);
    for (const o of propias) {
      await svc.registerFixture(o.sid, { identityId: o.identidad, organizationId: o.org, membershipId: o.membresia });
    }
    await svc.registerFixture(SID_AGRICOLA, {
      identityId: RODRIGO_VT_IDENTITY,
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
    });

    // Un desafío de la universidad dueña, del que colgarán los candidatos.
    const need = (
      // #333 (0085): fila ANTERIOR a la regla — su organización no es una empresa. Ver pruebas/anterior-a-la-regla.ts.
      await migrador.anteriorALaRegla(
        UNIV,
        `INSERT INTO need (organization_id, created_by, title, original_text)
         VALUES ($1, $2, 'Perdidas post-cosecha', 'texto') RETURNING id`,
        [UNIV, PERSONA_DUENA],
      )
    ).rows[0] as { id: string };
    // El desafío nace ENVIADO a matching, y no en borrador como hasta el
    // 06-09-2026. Desde la migración 0037 un candidato sólo puede colgar de un
    // desafío cuyo `matchable` es cierto —columna generada, clave foránea
    // compuesta—, así que montarlo en `draft` y colgarle candidatos ya no es un
    // atajo del fixture: es el estado que el motor declara imposible. El
    // revisor tiene que ser distinto del creador (0036,
    // `challenge_revision_no_es_autorrevision`), y `published` obliga a subir
    // la visibilidad (`challenge_visibilidad_sigue_al_estado`).
    const ch = (
      await migrador.query(
        `INSERT INTO challenge (organization_id, created_by, need_id, title,
                                status, visibility, reviewed_by, reviewed_at,
                                sent_to_matching_at)
         VALUES ($1, $2, $3, 'Cadena de frio en Nuble',
                 'published', 'ecosystem', $4, now(), now()) RETURNING id`,
        [UNIV, PERSONA_DUENA, need.id, RODRIGO_VT_IDENTITY],
      )
    ).rows[0] as { id: string };
    desafio = ch.id;
    limpiar.push(
      { tabla: "challenge", org: UNIV, ids: [ch.id] },
      { tabla: "need", org: UNIV, ids: [need.id] },
    );

    // Dos capacidades de Agrícola: una compartida, otra reservada a su casa.
    const compartida = (
      await migrador.comoOrg(
        ORG_AGRICOLA_LAS_VEGAS,
        `INSERT INTO capability (organization_id, subject_type, title, visibility)
         VALUES ($1, 'organizacion', 'Packing con cadena de frio', 'ecosistema') RETURNING id`,
        [ORG_AGRICOLA_LAS_VEGAS],
      )
    ).rows[0] as { id: string };
    const reservada = (
      await migrador.comoOrg(
        ORG_AGRICOLA_LAS_VEGAS,
        `INSERT INTO capability (organization_id, subject_type, title, visibility)
         VALUES ($1, 'organizacion', 'Costos internos', 'institucional') RETURNING id`,
        [ORG_AGRICOLA_LAS_VEGAS],
      )
    ).rows[0] as { id: string };
    const segunda = (
      await migrador.comoOrg(
        ORG_AGRICOLA_LAS_VEGAS,
        `INSERT INTO capability (organization_id, subject_type, title, visibility)
         VALUES ($1, 'organizacion', 'Logistica refrigerada con frio', 'ecosistema') RETURNING id`,
        [ORG_AGRICOLA_LAS_VEGAS],
      )
    ).rows[0] as { id: string };
    const tercera = (
      await migrador.comoOrg(
        ORG_AGRICOLA_LAS_VEGAS,
        `INSERT INTO capability (organization_id, subject_type, title, visibility)
         VALUES ($1, 'organizacion', 'Camara de frio movil', 'ecosistema') RETURNING id`,
        [ORG_AGRICOLA_LAS_VEGAS],
      )
    ).rows[0] as { id: string };
    // El «%» del título es un carácter del nombre, no un comodín: existe para
    // el caso del escape. Antes del 14-09-2026 el filtro entraba crudo al
    // ILIKE, y con eso `?q=%` devolvía el catálogo visible entero.
    const conPorcentaje = (
      await migrador.comoOrg(
        ORG_AGRICOLA_LAS_VEGAS,
        `INSERT INTO capability (organization_id, subject_type, title, visibility)
         VALUES ($1, 'organizacion', 'Riego al 50% en secano', 'ecosistema') RETURNING id`,
        [ORG_AGRICOLA_LAS_VEGAS],
      )
    ).rows[0] as { id: string };
    capacidadCompartida = compartida.id;
    capacidadReservada = reservada.id;
    capacidadSegunda = segunda.id;
    capacidadTercera = tercera.id;
    capacidadConPorcentaje = conPorcentaje.id;
    limpiar.push({
      tabla: "capability",
      org: ORG_AGRICOLA_LAS_VEGAS,
      ids: [compartida.id, reservada.id, segunda.id, tercera.id, conPorcentaje.id],
    });
    // Sin «frio» ni «%» en el título: no entra en las búsquedas de más abajo.
    // COMPARTIDA: la Secretaría Técnica la propone a nombre de la dueña, y lo
    // que escribe a su nombre tiene que poder leerlo ella (0095, H2); la ST
    // además la lee para proponerla.
    const propia = (
      await migrador.comoOrg(
        UNIV,
        `INSERT INTO capability (organization_id, subject_type, title, visibility)
         VALUES ($1, 'organizacion', 'Laboratorio propio de suelos', 'ecosistema') RETURNING id`,
        [UNIV],
      )
    ).rows[0] as { id: string };
    capacidadPropia = propia.id;
    limpiar.push({ tabla: "capability", org: UNIV, ids: [propia.id] });
  });

  afterAll(async () => {
    // El orden importa: las invitaciones apuntan a candidatos, y los candidatos
    // a capacidades y desafíos.
    await migrador.query(`DELETE FROM collaboration_invitation WHERE organization_id = $1`, [UNIV]);
    await migrador.query(`DELETE FROM match_candidate WHERE organization_id = $1`, [UNIV]);
    for (const { tabla, org, ids } of limpiar) {
      await migrador.comoOrg(org, `DELETE FROM ${tabla} WHERE id = ANY($1::uuid[])`, [ids]);
    }
    const todas = propias.map((o) => o.org);
    for (const org of [...todas, ORG_AGRICOLA_LAS_VEGAS]) {
      await migrador.comoOrg(
        org,
        `DELETE FROM audit_event WHERE organization_id = $1 AND (subject_id = $2 OR organization_id = ANY ($3::uuid[]))`,
        [org, desafio, todas],
      );
      await migrador.comoOrg(org, `DELETE FROM field_origin WHERE organization_id = ANY ($1::uuid[])`, [todas]);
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

  it("busca capacidades compatibles y encuentra la compartida, no la reservada (RF-001)", async () => {
    const res = await pedir(`/challenges/${desafio}/compatible-capabilities?q=frio`, SID_ST);
    expect(res.status).toBe(200);
    const filas = (await res.json()) as { capabilityId: string }[];
    const ids = filas.map((f) => f.capabilityId);
    expect(ids).toContain(capacidadCompartida);
    expect(ids, "lo institucional de otra organizacion no entra").not.toContain(
      capacidadReservada,
    );
  });

  it("«%» en el texto es un carácter, no un comodín", async () => {
    /*
     * Antes del 14-09-2026 el texto entraba crudo al ILIKE: `?q=%` armaba el
     * patrón `%%%` y devolvía el catálogo visible ENTERO — el filtro decía
     * estar filtrando y no filtraba nada. El escape es el del gemelo de
     * capabilities (`capability.service.ts`), el precedente ya firmado: con
     * él, «%» sólo casa títulos que llevan un «%» de verdad.
     */
    const res = await pedir(
      `/challenges/${desafio}/compatible-capabilities?q=%25`,
      SID_ST,
    );
    expect(res.status).toBe(200);
    const ids = ((await res.json()) as { capabilityId: string }[]).map((f) => f.capabilityId);
    expect(ids).toContain(capacidadConPorcentaje);
    expect(ids, "con «%» como comodín volvería el catálogo entero").not.toContain(
      capacidadCompartida,
    );
  });

  it("el orden es estable entre dos búsquedas idénticas (desempate por id)", async () => {
    /*
     * Las cuatro capacidades de Agrícola con «frio» empatan en
     * validation_status y legal_name —la misma organización—, así que el orden
     * lo decidía sólo `c.title`; dos con títulos que además empataran quedaban
     * a merced del plan de PostgreSQL, que no promete orden entre filas
     * iguales. `c.id` cierra el orden. Se pide dos veces y se exige la misma
     * secuencia: sin el desempate, este test es inestable, que es justo la
     * señal de que el orden no era estable.
     */
    const leer = async () => {
      const res = await pedir(`/challenges/${desafio}/compatible-capabilities?q=frio`, SID_ST);
      expect(res.status).toBe(200);
      return ((await res.json()) as { capabilityId: string }[]).map((f) => f.capabilityId);
    };
    const primera = await leer();
    const segunda = await leer();
    expect(primera.length).toBeGreaterThan(1);
    expect(segunda, "dos búsquedas idénticas, el mismo orden").toEqual(primera);
  });

  it("una capacidad que no se ve no se puede proponer (la FK la aceptaria)", async () => {
    // La capacidad EXISTE: si se usara un uuid inventado, el 404 vendría de que
    // no existe y el test pasaría sin probar nada.
    const res = await proponer(capacidadReservada);
    expect(res.status).toBe(404);

    const filas = await migrador.query(
      `SELECT 1 FROM match_candidate WHERE capability_id = $1`,
      [capacidadReservada],
    );
    expect(filas.rowCount, "no debe quedar fila").toBe(0);
  });

  it("el candidato de la IA nace propuesto y NO invitable (RF-002, RF-004)", async () => {
    const res = await proponer(capacidadCompartida, "ia");
    expect(res.status).toBe(201);
    const c = (await res.json()) as Candidato;
    expect(c.status).toBe("propuesto");
    expect(c.origin).toBe("ia");

    const fila = (
      await migrador.query(
        `SELECT invitable, shortlisted_by FROM match_candidate WHERE id = $1`,
        [c.id],
      )
    ).rows[0] as { invitable: boolean; shortlisted_by: string | null };
    expect(fila.invitable, "columna generada por la base").toBe(false);
    expect(fila.shortlisted_by).toBeNull();
  });

  it("invitar sin lista corta es 409, y la base lo rechazaria igual (RF-004, P0)", async () => {
    const c = (await (
      await pedir(`/challenges/${desafio}/candidates`, SID_ST)
    ).json()) as Candidato[];
    const propuesto = c.find((x) => x.status === "propuesto")!;

    const res = await pedir(`/match-candidates/${propuesto.id}/actions/invite`, SID_ST, {
      method: "POST",
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(409);
    expect(((await res.json()) as any).error.message).toMatch(/lista corta/i);

    // Y ahora saltándose el servicio entero: SQL directo contra la base.
    await expect(
      migrador.query(
        `INSERT INTO collaboration_invitation (organization_id, candidate_id, expires_at)
         VALUES ($1, $2, now() + interval '14 days')`,
        [UNIV, propuesto.id],
      ),
      "la clave foranea compuesta lo impide aunque el servicio se equivoque",
    ).rejects.toThrow(/foreign key|clave foránea/i);
  });

  it("con lista corta se invita, y queda quien decidio y cuando (RF-005, RF-006)", async () => {
    const c = (await (
      await pedir(`/challenges/${desafio}/candidates`, SID_ST)
    ).json()) as Candidato[];
    const propuesto = c.find((x) => x.status === "propuesto")!;

    const corta = await pedir(
      `/match-candidates/${propuesto.id}/actions/shortlist`,
      SID_ST,
      { method: "POST", body: "{}" },
    );
    expect(corta.status).toBe(200);
    expect(((await corta.json()) as Candidato).status).toBe("en_shortlist");

    const sello = (
      await migrador.query(
        `SELECT shortlisted_by, shortlisted_at, invitable FROM match_candidate WHERE id = $1`,
        [propuesto.id],
      )
    ).rows[0] as { shortlisted_by: string; shortlisted_at: Date; invitable: boolean };
    expect(sello.shortlisted_by, "sale del contexto, no del cuerpo: la persona de la ST").toBe(PERSONA_ST);
    expect(sello.shortlisted_at).toBeTruthy();
    expect(sello.invitable).toBe(true);

    const inv = await pedir(`/match-candidates/${propuesto.id}/actions/invite`, SID_ST, {
      method: "POST",
      body: JSON.stringify({ message: "Nos interesa trabajar con ustedes." }),
    });
    expect(inv.status).toBe(201);
    const invitacion = (await inv.json()) as { id: string; status: string; expiresAt: string };
    expect(invitacion.status).toBe("enviada");
    expect(new Date(invitacion.expiresAt).getTime()).toBeGreaterThan(Date.now());

    invitacionALaOtra = invitacion.id;

    // I-19 (#357). La organización de la invitación —la universidad dueña, en
    // cuyo nombre invitó la ST— no registra la respuesta de Agrícola: 403 con
    // qué pasó y qué hacer, y la fila no se toca. Desde #353 la ruta es de
    // `match.respond`: el 403 lo da el servicio, por el lado de quien invita.
    const porLaOtra = await pedir(
      `/collaboration-invitations/${invitacion.id}/actions/respond`,
      SID_DUENA,
      { method: "POST", body: JSON.stringify({ response: "aceptada", note: "Dijeron que sí por teléfono." }) },
    );
    expect(porLaOtra.status, await porLaOtra.clone().text()).toBe(403);
    const negada = (await porLaOtra.json()) as { error: { code: string; message: string } };
    expect(negada.error.code).toBe("VT_AUTH_FORBIDDEN");
    expect(negada.error.message).toMatch(/la responde la organización invitada/);
    expect(negada.error.message).toMatch(/pídele que la responda en la plataforma/);
    expect(JSON.stringify(negada)).not.toMatch(/collaboration_invitation|Dijeron/);
    const intacta = (
      await migrador.query(
        `SELECT status, responded_at, responded_side, responded_by, response_note FROM collaboration_invitation WHERE id = $1`,
        [invitacion.id],
      )
    ).rows[0];
    expect(intacta, "el 403 no escribió nada").toEqual({
      status: "enviada",
      responded_at: null,
      responded_side: null,
      responded_by: null,
      response_note: null,
    });

    // La INVITADA —Agrícola— la responde ella misma. Responder sella la fecha,
    // que el CHECK exige.
    const resp = await pedir(
      `/collaboration-invitations/${invitacion.id}/actions/respond`,
      SID_AGRICOLA,
      { method: "POST", body: JSON.stringify({ response: "aceptada", note: NOTA_DE_LA_INVITADA }) },
    );
    expect(resp.status, await resp.clone().text()).toBe(200);
    const respondida = (await resp.json()) as { respondedAt: string; respondedBy: string | null };
    expect(respondida.respondedAt).toBeTruthy();
    // P8 (#343, concilio del 13-10-2026). La respuesta queda ATRIBUIDA: la dio
    // la invitada —Agrícola, que es quien llama—, con la persona de su sesión.
    // Por el API sale el lado; la persona, sólo en la fila.
    expect(respondida.respondedBy).toBe("invited");
    expect(JSON.stringify(respondida)).not.toContain(RODRIGO_VT_IDENTITY);
    const autoria = (
      await migrador.query(
        `SELECT responded_side, responded_by FROM collaboration_invitation WHERE id = $1`,
        [invitacion.id],
      )
    ).rows[0] as { responded_side: string; responded_by: string };
    expect(autoria, "sale del contexto, no del cuerpo").toEqual({
      responded_side: "invitada",
      responded_by: RODRIGO_VT_IDENTITY,
    });

    // Y quien invita, sobre la que ya respondió la invitada: el mismo 403, no
    // un 409 que le contara el estado. El estado lo ve en su lista.
    const despues = await pedir(
      `/collaboration-invitations/${invitacion.id}/actions/respond`,
      SID_DUENA,
      { method: "POST", body: JSON.stringify({ response: "rechazada" }) },
    );
    expect(despues.status).toBe(403);
    expect(((await despues.json()) as { error: { message: string } }).error.message).toBe(negada.error.message);
  });

  it("I-19 y #353: la dueña invitada por la ST con una capacidad suya SÍ responde, como invitada", async () => {
    const alta = await proponer(capacidadPropia);
    expect(alta.status, await alta.clone().text()).toBe(201);
    const c = (await alta.json()) as Candidato;
    expect(
      (await pedir(`/match-candidates/${c.id}/actions/shortlist`, SID_ST, { method: "POST", body: "{}" })).status,
    ).toBe(200);
    const inv = await pedir(`/match-candidates/${c.id}/actions/invite`, SID_ST, { method: "POST", body: "{}" });
    expect(inv.status, await inv.clone().text()).toBe(201);
    invitacionASiMisma = ((await inv.json()) as { id: string }).id;

    // La lista de la DUEÑA lo dice (B del CONTRA de #357): ésta es una
    // invitación a sí misma, y la pantalla le ofrece responderla; la de
    // Agrícola, no. Y la dueña ve sólo la lista corta (#353): todo lo que hay
    // aquí está en ella.
    const lista = (await (await pedir(`/challenges/${desafio}/candidates`, SID_DUENA)).json()) as Array<
      Candidato & { invitationToOwnOrganization: boolean }
    >;
    expect(lista.find((x) => x.id === c.id)?.invitationToOwnOrganization).toBe(true);
    expect(lista.find((x) => x.invitationId === invitacionALaOtra)?.invitationToOwnOrganization).toBe(false);
    expect(lista.filter((x) => x.invitationId === null).every((x) => x.invitationToOwnOrganization === false)).toBe(true);
    expect(lista.every((x) => x.status === "en_shortlist"), "la dueña sólo ve su lista corta (#353)").toBe(true);

    const res = await pedir(`/collaboration-invitations/${invitacionASiMisma}/actions/respond`, SID_DUENA, {
      method: "POST",
      body: JSON.stringify({ response: "aceptada", note: NOTA_PROPIA }),
    });
    expect(res.status, await res.clone().text()).toBe(200);
    const fila = (await res.json()) as { status: string; respondedBy: string | null; responseNote: string | null };
    // Responde como INVITADA, que es lo que es (H1 del CONTRA de #352; hasta
    // ese día se escribía «quien_invita» y la pantalla decía que la invitada
    // no la había respondido en la plataforma).
    expect(fila).toMatchObject({ status: "aceptada", respondedBy: "invited", responseNote: NOTA_PROPIA });
    const autoria = (
      await migrador.query(
        `SELECT responded_side, responded_by, invited_organization_id, organization_id FROM collaboration_invitation WHERE id = $1`,
        [invitacionASiMisma],
      )
    ).rows[0] as Record<string, string>;
    expect(autoria).toEqual({
      responded_side: "invitada",
      responded_by: PERSONA_DUENA,
      invited_organization_id: UNIV,
      organization_id: UNIV,
    });
  });

  it("la copia de la organización dice de qué lado vino cada respuesta, y NO qué persona la registró (P8) ni la nota que escribió la otra (I-19)", async () => {
    /*
     * `GET /mi-organizacion/datos` entrega las invitaciones que la organización
     * envió, columna a columna. Desde la 0089 la fila guarda qué persona
     * registró la respuesta, y cuando respondió la organización invitada esa
     * persona es de OTRA organización: la columna se excluye, y se declara.
     *
     * Desde I-19 (#357) lo mismo vale para la NOTA de la respuesta, pero sólo
     * en las filas que respondió la invitada: la que escribió esta organización
     * —aquí, la de la invitación que se hizo a sí misma— sí va.
     */
    const res = await pedir("/mi-organizacion/datos", SID_DUENA);
    expect(res.status, await res.clone().text()).toBe(200);
    const texto = await res.clone().text();
    const archivo = (await res.json()) as {
      datos: Record<string, Record<string, unknown>[]>;
      columnasExcluidas: { tabla: string; columna: string; motivo: string }[];
    };
    const invitaciones = archivo.datos.collaboration_invitation ?? [];
    const deLaOtra = invitaciones.find((i) => i.id === invitacionALaOtra);
    const propia = invitaciones.find((i) => i.id === invitacionASiMisma);
    expect(deLaOtra, "sin la invitación que respondió la invitada esta prueba no mide nada").toBeDefined();
    expect(propia, "sin la invitación a sí misma esta prueba no tiene su lado que debe pasar").toBeDefined();

    // El lado sí viaja, en las dos.
    expect(deLaOtra).toMatchObject({ status: "aceptada", responded_side: "invitada" });
    expect(propia).toMatchObject({ status: "aceptada", responded_side: "invitada" });
    // La nota de la invitada, no: la clave está, vacía, y su texto no aparece
    // en ninguna parte del archivo.
    expect(deLaOtra).toHaveProperty("response_note", null);
    expect(texto, "la nota que escribió la invitada viajó en la copia de quien invita").not.toContain(NOTA_DE_LA_INVITADA);
    // La que escribió esta organización, sí: no se entrega de menos.
    expect(propia).toHaveProperty("response_note", NOTA_PROPIA);

    for (const i of invitaciones) {
      expect(i, "la persona no viaja, respondida o no").not.toHaveProperty("responded_by");
    }
    // Las demás columnas de la fila siguen saliendo: no se entrega de menos.
    expect(Object.keys(deLaOtra!)).toEqual(
      expect.arrayContaining(["id", "status", "sent_by", "responded_at", "responded_side", "invited_organization_id"]),
    );
    const declarada = archivo.columnasExcluidas.find(
      (c) => c.tabla === "collaboration_invitation" && c.columna === "responded_by",
    );
    expect(declarada?.motivo, "la exclusión se declara, con su motivo").toMatch(/persona/);
    const nota = archivo.columnasExcluidas.find(
      (c) => c.tabla === "collaboration_invitation" && c.columna === "response_note",
    );
    expect(nota?.motivo, "la nota se declara, con su motivo y en qué filas").toMatch(/SÓLO en las filas que respondió la invitada/);
  });

  it("el matching de otra organizacion no se ve ni se toca (RLS)", async () => {
    const res = await pedir(`/challenges/${desafio}/candidates`, SID_AGRICOLA);
    expect(res.status, "el desafio es de la universidad dueña").toBe(404);
  });

  /*
   * #353 (0100). REESCRITO A PROPÓSITO. Hasta el corte, la dueña caducaba sus
   * vencidas (`expire-overdue`) y este caso medía que no sellara respuesta.
   * Desde el corte la ruta es de `match.manage`: la dueña recibe 403. Y la
   * Secretaría Técnica caduca con SU inquilino, así que no materializa las
   * invitaciones de la dueña: eso es #368, fuera de esta pieza. Se fija aquí
   * cómo queda —0 materializadas—, para que cerrar #368 sea un acto deliberado.
   * La vigencia no depende de esto: la calcula el reloj (0014, 0089).
   */
  it("caducar: la dueña ya no caduca (403), y la ST no materializa las de la dueña (#368, sin resolver)", async () => {
    // Se fuerza una invitación ya vencida por SQL: esperar 14 días no es un test.
    const c = (await (
      await pedir(`/challenges/${desafio}/candidates`, SID_ST)
    ).json()) as Candidato[];
    const conInvitacion = c.find((x) => x.invitationStatus !== null)!;

    await migrador.query(
      // Deshacer una respuesta por SQL borra también quién la dio: desde la 0089
      // (#343) las dos columnas van atadas al estado por un CHECK.
      `UPDATE collaboration_invitation
          SET status = 'enviada', responded_at = NULL, response_note = NULL,
              responded_side = NULL, responded_by = NULL,
              sent_at = now() - interval '30 days', expires_at = now() - interval '1 day'
        WHERE candidate_id = $1`,
      [conInvitacion.id],
    );

    const deLaDuena = await pedir("/collaboration-invitations/actions/expire-overdue", SID_DUENA, {
      method: "POST",
      body: "{}",
    });
    expect(deLaDuena.status, "caducar es gestionar: de la ST (#353)").toBe(403);

    const deLaST = await pedir("/collaboration-invitations/actions/expire-overdue", SID_ST, {
      method: "POST",
      body: "{}",
    });
    expect(deLaST.status).toBe(200);
    expect(((await deLaST.json()) as { expired: number }).expired, "#368: la ST no materializa las de la dueña").toBe(0);

    const fila = (
      await migrador.query(
        `SELECT status, responded_at, expires_at < now() AS vencida FROM collaboration_invitation WHERE candidate_id = $1`,
        [conInvitacion.id],
      )
    ).rows[0] as { status: string; responded_at: Date | null; vencida: boolean };
    expect(fila).toEqual({ status: "enviada", responded_at: null, vencida: true });
  });

  it("una invitacion vencida no se acepta tarde (RF-007): ni la invitada (404), ni quien invita (403), ni la dueña invitada a sí misma (409)", async () => {
    // Las dos, por su id: vuelven a «enviada» y con el plazo vencido.
    for (const id of [invitacionALaOtra, invitacionASiMisma]) {
      expect(id, "las pruebas de I-19 no dejaron sus invitaciones").toBeTruthy();
      await migrador.query(
        `UPDATE collaboration_invitation
            SET status = 'enviada', responded_at = NULL, response_note = NULL,
                responded_side = NULL, responded_by = NULL,
                sent_at = now() - interval '30 days', expires_at = now() - interval '1 day'
          WHERE id = $1`,
        [id],
      );
    }
    const responder = (id: string, sid: string) =>
      pedir(`/collaboration-invitations/${id}/actions/respond`, sid, {
        method: "POST",
        body: JSON.stringify({ response: "aceptada" }),
      });

    // La invitada: dejó de leerla al vencer (decisión interina A de la 0089).
    const invitada = await responder(invitacionALaOtra, SID_AGRICOLA);
    expect(invitada.status, await invitada.clone().text()).toBe(404);
    // Quien invita a otra: el 403 de I-19, también vencida.
    const quienInvita = await responder(invitacionALaOtra, SID_DUENA);
    expect(quienInvita.status).toBe(403);
    expect(((await quienInvita.json()) as any).error.code).toBe("VT_AUTH_FORBIDDEN");
    // Quien se invitó a sí misma: lo que había, el 409 del plazo.
    const aSiMisma = await responder(invitacionASiMisma, SID_DUENA);
    expect(aSiMisma.status).toBe(409);
    expect(((await aSiMisma.json()) as any).error.message).toMatch(/venci/i);

    // Y ninguna de las tres escribió nada.
    const filas = (
      await migrador.query(
        `SELECT status, responded_at FROM collaboration_invitation WHERE id = ANY ($1::uuid[])`,
        [[invitacionALaOtra, invitacionASiMisma]],
      )
    ).rows as { status: string; responded_at: Date | null }[];
    expect(filas).toEqual([
      { status: "enviada", responded_at: null },
      { status: "enviada", responded_at: null },
    ]);
  });

  /**
   * Encontrado en el navegador el 05-09-2026: un DOBLE CLIC en «Invitar a
   * colaborar» mandaba dos invitaciones con 16 ms de diferencia, y desde
   * entonces el candidato salía DUPLICADO en la lista —React: «Encountered two
   * children with the same key»— para siempre, porque el LEFT JOIN devolvía una
   * fila por invitación. Los dos lados del control:
   */
  describe("una invitación en curso no se duplica", () => {
    const enShortlist = async (capabilityId: string) => {
      const c = (await (await proponer(capabilityId)).json()) as Candidato;
      const corta = await pedir(`/match-candidates/${c.id}/actions/shortlist`, SID_ST, {
        method: "POST",
        body: "{}",
      });
      expect(corta.status, "la lista corta es el paso previo").toBe(200);
      return c.id;
    };

    const filasDe = async (candidateId: string) => {
      const lista = (await (
        await pedir(`/challenges/${desafio}/candidates`, SID_ST)
      ).json()) as Candidato[];
      return lista.filter((x) => x.id === candidateId);
    };

    it("la segunda invitación seguida es 409 y el candidato sigue saliendo UNA vez", async () => {
      const id = await enShortlist(capacidadSegunda);

      const primera = await pedir(`/match-candidates/${id}/actions/invite`, SID_ST, {
        method: "POST",
        body: "{}",
      });
      expect(primera.status).toBe(201);

      const segunda = await pedir(`/match-candidates/${id}/actions/invite`, SID_ST, {
        method: "POST",
        body: "{}",
      });
      expect(segunda.status, "invitar dos veces no es invitar más fuerte").toBe(409);
      expect(((await segunda.json()) as any).error.message).toMatch(/en curso|ya .*invit/i);

      const cuantas = (
        await migrador.query(
          `SELECT count(*)::int AS n FROM collaboration_invitation WHERE candidate_id = $1`,
          [id],
        )
      ).rows[0] as { n: number };
      expect(cuantas.n, "una sola fila en la base").toBe(1);

      const filas = await filasDe(id);
      expect(filas.length, "una sola fila en la lista: la key de React es el id").toBe(1);
      expect(filas[0]!.invitationStatus).toBe("enviada");
    });

    it("y con la anterior ya vencida SÍ se puede volver a invitar (RF-010)", async () => {
      // El lado que debe pasar. Sin él, lo anterior se cumpliría prohibiendo
      // invitar dos veces jamás, y un candidato cuya invitación caducó quedaría
      // en un callejón sin salida: el propio API dice «envía una nueva».
      const id = await enShortlist(capacidadTercera);
      expect(
        (await pedir(`/match-candidates/${id}/actions/invite`, SID_ST, {
          method: "POST",
          body: "{}",
        })).status,
      ).toBe(201);

      await migrador.query(
        `UPDATE collaboration_invitation
            SET status = 'expirada', sent_at = now() - interval '30 days',
                expires_at = now() - interval '1 day'
          WHERE candidate_id = $1`,
        [id],
      );

      const otra = await pedir(`/match-candidates/${id}/actions/invite`, SID_ST, {
        method: "POST",
        body: "{}",
      });
      expect(otra.status, "una invitación vencida no bloquea la siguiente").toBe(201);

      const filas = await filasDe(id);
      expect(filas.length, "dos invitaciones, un solo candidato en la lista").toBe(1);
      expect(filas[0]!.invitationStatus, "manda la última, no la vencida").toBe("enviada");
      expect(filas[0]!.invitationId, "sin el id la pantalla no puede responderla").toBeTruthy();
    });

    it("descartar a quien ya se invitó es 409, no un 500 con la restricción dentro", async () => {
      // La clave foránea compuesta de 0014 apunta a `invitable`, que es una
      // columna GENERADA a partir de `status`. Descartar la pone en false y la
      // invitación existente se queda sin padre: PostgreSQL aborta y el usuario
      // veía «Error interno del servidor».
      const conInvitacion = (
        await migrador.query(
          `SELECT candidate_id FROM collaboration_invitation
            WHERE organization_id = $1 ORDER BY sent_at DESC LIMIT 1`,
          [UNIV],
        )
      ).rows[0] as { candidate_id: string };

      const res = await pedir(
        `/match-candidates/${conInvitacion.candidate_id}/actions/discard`,
        SID_ST,
        { method: "POST", body: JSON.stringify({ reason: "ya no hace falta" }) },
      );
      expect(res.status).toBe(409);
      const cuerpo = (await res.json()) as any;
      expect(cuerpo.error.code, "500 sería VT_INTERNAL_ERROR").toBe("VT_CONFLICT");
      expect(
        JSON.stringify(cuerpo),
        "el nombre de la restricción no sale a la pantalla",
      ).not.toMatch(/collaboration_invitation_candidato_en_shortlist/);

      const sigue = (
        await migrador.query(`SELECT status FROM match_candidate WHERE id = $1`, [
          conInvitacion.candidate_id,
        ])
      ).rows[0] as { status: string };
      expect(sigue.status, "la transacción no dejó el candidato a medias").toBe("en_shortlist");
    });
  });

  /*
   * Descartar, con éxito (#312). Hasta el 05-10-2026 esta operación sólo se
   * pedía para verla negar —motivo corto, candidato ya invitado—: ningún 200
   * suyo se había comparado con el contrato. Va con una capacidad que ninguna
   * otra prueba propone (`match_candidate` es único por desafío y capacidad).
   */
  it("descartar un candidato propuesto deja el motivo escrito y lo saca de lo invitable (RF-003)", async () => {
    const alta = await proponer(capacidadConPorcentaje);
    expect(alta.status, await alta.clone().text()).toBe(201);
    const c = (await alta.json()) as Candidato;
    const motivo = "La capacidad no cubre el territorio del desafío.";

    // Desde otra organización —una empresa—: desde #353 el guard responde antes
    // (403: descartar es gestionar), y no lo toca. Hasta el corte era el 404 de
    // lo ajeno; el 404 indistinguible de lo ajeno para quien SÍ gestiona lo
    // mide m04-la-secretaria-tecnica-gestiona-el-matching-http.
    const ajeno = await pedir(`/match-candidates/${c.id}/actions/discard`, SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({ reason: motivo }),
    });
    expect(ajeno.status).toBe(403);
    // Ni la dueña: lo descarta quien gestiona.
    const deLaDuena = await pedir(`/match-candidates/${c.id}/actions/discard`, SID_DUENA, {
      method: "POST",
      body: JSON.stringify({ reason: motivo }),
    });
    expect(deLaDuena.status).toBe(403);

    const res = await pedir(`/match-candidates/${c.id}/actions/discard`, SID_ST, {
      method: "POST",
      body: JSON.stringify({ reason: motivo }),
    });
    expect(res.status, await res.clone().text()).toBe(200);
    expect(((await res.json()) as Candidato).status).toBe("descartado");

    const fila = (
      await migrador.query(
        `SELECT status, invitable, discarded_reason FROM match_candidate WHERE id = $1`,
        [c.id],
      )
    ).rows[0] as { status: string; invitable: boolean; discarded_reason: string };
    expect(fila).toEqual({ status: "descartado", invitable: false, discarded_reason: motivo });
  });

  it("un fundamento de relleno es 400 (RF-003)", async () => {
    const res = await pedir(`/challenges/${desafio}/candidates`, SID_ST, {
      method: "POST",
      body: JSON.stringify({
        capabilityId: capacidadCompartida,
        origin: "manual",
        rationale: "sirve",
      }),
    });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { message: string } }).error.message).toContain(
      `al menos ${MIN_FUNDAMENTO_CANDIDATO} caracteres`,
    );
  });

  it("#280: descartar pide el mismo mínimo que la pantalla, no sólo «no vacío»", async () => {
    // Hasta el 29-09 el API aceptaba «no» y la pantalla exigía 3 por su cuenta.
    // El motivo se valida antes de buscar el candidato: basta un id con forma.
    const res = await pedir(
      "/match-candidates/00000000-0000-4000-8000-0000000028b0/actions/discard",
      SID_ST,
      {
        method: "POST",
        body: JSON.stringify({ reason: ` ${"x".repeat(MIN_MOTIVO_DESCARTE_CANDIDATO - 1)} ` }),
      },
    );
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { message: string } }).error.message).toContain(
      `al menos ${MIN_MOTIVO_DESCARTE_CANDIDATO} caracteres`,
    );
  });
});
