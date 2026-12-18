/**
 * ACEPTACIÓN — QA: los sondeos de seguridad y resiliencia que la línea base
 * exige ejecutar, cada uno con su ID en el nombre —default deny, aislamiento
 * cross-tenant por identificador directo y en búsqueda, exportaciones,
 * archivos, IA y analítica; sustitución de operador regional con revocación;
 * guardar sin publicar; operación esencial con la IA caída; pre-evaluación de
 * IA que no se presenta como decisión; fuente y vigencia de las
 * recomendaciones de financiamiento; memoria de IA aislada
 * (VT-TST-SEC-AUTHZ-001, VT-TST-SEC-TEN-001..006, VT-TST-SEC-OPER-001,
 * VT-TST-PRIV-001, VT-TST-RES-AI-001, VT-TST-AI-FUND-001/002,
 * VT-TST-AI-MEM-001 · P0).
 *
 * Fuente de la obligación: definicion/ ANX-01 + ANX-02 (tests/aceptacion/
 * requisitos.json). Las aserciones se escriben contra el criterio, no contra
 * el código: cada sondeo ejecuta el propio ataque con fixtures marcados de la
 * corrida y exige el comportamiento por AMBOS lados —lo propio funciona, lo
 * ajeno es 404/403 indistinguible de lo inexistente y sin efectos colaterales.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createHash, randomUUID } from "node:crypto";
import type { RequestContext } from "@vt/contracts";
import { withTx } from "@vt/auth";
import { arrancar, type AplicacionDePrueba, type PersonaPropia } from "./arnes";
import { sembrarGobiernoRegional } from "../pruebas/gobierno-regional";
import { CARLA_VT_IDENTITY } from "../mocks/mock-corpus";
import { sustituirOperador } from "../modules/organizations/substitution.service";
import { olvidarSalud } from "../controllers/health.controller";

const MARCA = `qa5s-${Date.now().toString(36)}`;

const hashSid = (sid: string) => createHash("sha256").update(sid, "utf8").digest("hex");

const iso = (d: Date) => d.toISOString().slice(0, 10);
const HOY = iso(new Date());
const EN_DIAS = (n: number) => iso(new Date(Date.now() + n * 86_400_000));

interface Envelope {
  error?: { code?: string; message?: string; correlationId?: string };
}
interface Necesidad {
  id: string;
  status: string;
  visibility: string;
  title?: string;
}
interface Sugerencia {
  suggestionId: string;
  kind: string;
  text: string;
  disposition?: string | null;
}
interface PreEvaluacion {
  id: string;
  callId: string;
  origin: string;
  outcome: string;
  binding: boolean;
}
interface Convocatoria {
  id: string;
  officialUrl: string;
  verifiedOn: string;
}
interface Comparacion {
  rows: { organizationId: string; organizationName: string; value: number; sampleSize: number }[];
  hiddenBySmallN: number;
  threshold: number;
}
interface ResultadoSalud {
  estado: string;
  comprobaciones: { nombre: string; estado: string; nota?: string }[];
}

describe("Aceptación QA — sondeos de aislamiento, revocación y resiliencia", () => {
  let api: AplicacionDePrueba;
  /** Empresa A: la dueña de los objetos atacados. */
  let empA: PersonaPropia;
  /** Empresa B: el otro tenant, atacante en los sondeos cross-tenant. */
  let empB: PersonaPropia;
  /** Universidad B: gestora que SÍ puede exportar y segunda organización analítica. */
  let uniB: PersonaPropia;
  /** Secretaría Técnica: mantiene el catálogo de financiamiento común. */
  let stC: PersonaPropia;
  /** Empresa D: su membresía se revoca para el default deny. */
  let empD: PersonaPropia;
  /** Operador regional E: el puesto que se sustituye (VT-TST-SEC-OPER-001). */
  let opE: PersonaPropia;
  /** La operadora saliente (persona, identidad y membresía de opE). */
  let saliente: PersonaPropia;
  /** Sesión autenticada SIN membresía: el SSO que no autoriza. */
  const SID_SIN_MEMBRESIA = randomUUID();

  let fuente = "";
  let instrumento = "";
  let convocatoria = "";
  let necesidadA = "";
  let documentoA = "";
  let desafioA = "";
  let proyectoA = "";
  let necesidadB = "";
  let preEvalIa = "";
  let aplicacion = "";

  /** La sucesora y quien ejecuta la sustitución: identidades sin puesto. */
  const sucesora = { persona: randomUUID(), identidad: randomUUID() };
  const ejecutor = { persona: randomUUID(), identidad: randomUUID() };

  const contarInteracciones = async (org: string, sujeto?: string) =>
    Number(
      (
        await api.migrador.comoOrg<{ n: string }>(
          org,
          `SELECT count(*)::text AS n FROM ai_interaction
            WHERE organization_id = $1 ${sujeto ? "AND subject_id = $2" : ""}`,
          sujeto ? [org, sujeto] : [org],
        )
      ).rows[0]!.n,
    );

  beforeAll(async () => {
    api = await arrancar(MARCA);
    empA = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Empresa de los sondeos",
      kind: "empresa",
      rol: "representante_empresarial",
      region: "Ñuble",
    });
    empB = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Empresa atacante de los sondeos",
      kind: "empresa",
      rol: "representante_empresarial",
      region: "Biobío",
    });
    uniB = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Universidad de los sondeos",
      kind: "universidad",
      rol: "gestor_institucional",
      region: "Ñuble",
    });
    stC = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Secretaría Técnica de los sondeos",
      kind: "operador",
      rol: "gestor_regional",
      region: "Ñuble",
    });
    empD = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Empresa de la revocación",
      kind: "empresa",
      rol: "representante_empresarial",
    });
    opE = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Operador Regional de los sondeos",
      kind: "operador",
      rol: "gestor_regional",
      region: "Ñuble",
    });
    // La saliente: persona e identidad propias, con la membresía del puesto en
    // el operador regional E y su sesión viva abierta antes del traspaso.
    const personaSaliente = randomUUID();
    saliente = {
      org: opE.org,
      persona: personaSaliente,
      identidad: randomUUID(),
      membresia: randomUUID(),
      sid: randomUUID(),
      nombre: "Operadora Saliente",
      kind: "operador",
      rol: "gestor_regional",
    };
    await api.migrador.sinTenant(`INSERT INTO person (id, full_name) VALUES ($1, $2)`, [
      personaSaliente,
      `${MARCA} Operadora Saliente`,
    ]);
    await api.migrador.sinTenant(`INSERT INTO vt_identity (id, person_id) VALUES ($1, $2)`, [
      saliente.identidad,
      personaSaliente,
    ]);
    await api.migrador.comoOrg(
      opE.org,
      `INSERT INTO membership (id, vt_identity_id, organization_id, role, status) VALUES ($1, $2, $3, $4, 'active')`,
      [saliente.membresia, saliente.identidad, opE.org, "gestor_regional"],
    );
    // Identidades de la sucesora y de quien ejecuta la sustitución (la
    // administración de plataforma no es una membresía de la organización).
    for (const [persona, identidad, nombre] of [
      [sucesora.persona, sucesora.identidad, "Operadora Sucesora"],
      [ejecutor.persona, ejecutor.identidad, "Administración de plataforma"],
    ] as const) {
      await api.migrador.sinTenant(`INSERT INTO person (id, full_name) VALUES ($1, $2)`, [
        persona,
        `${MARCA} ${nombre}`,
      ]);
      await api.migrador.sinTenant(`INSERT INTO vt_identity (id, person_id) VALUES ($1, $2)`, [
        identidad,
        persona,
      ]);
    }
    // La sesión viva del saliente, abierta antes del traspaso.
    await api.acuñarSesion(saliente.sid, {
      identityId: saliente.identidad,
      displayName: `${MARCA} Operadora Saliente`,
      organizationId: opE.org,
      membershipId: saliente.membresia,
      role: "gestor_regional",
    });

    // Identidad autenticada por el IdP sin membresía interna alguna.
    await api.acuñarSesion(SID_SIN_MEMBRESIA, {
      identityId: CARLA_VT_IDENTITY,
      displayName: "Carla Muñoz",
    });

    // Catálogo de financiamiento común.
    fuente = (
      await api.ok<{ id: string }>(
        await api.enviar("/funding/sources", stC.sid, {
          name: `${MARCA} Fondo de sondeos`,
          kind: "estado",
          officialUrl: "https://www.corfo.cl/sondeos",
          verifiedOn: HOY,
        }),
        201,
      )
    ).id;
    instrumento = (
      await api.ok<{ id: string }>(
        await api.enviar(`/funding/sources/${fuente}/instruments`, stC.sid, {
          name: `${MARCA} Instrumento de sondeos`,
          officialUrl: "https://www.corfo.cl/sondeos/instrumento",
          verifiedOn: HOY,
        }),
        201,
      )
    ).id;
    convocatoria = (
      await api.ok<{ id: string }>(
        await api.enviar(`/funding/instruments/${instrumento}/calls`, stC.sid, {
          name: `${MARCA} Convocatoria de sondeos`,
          closesOn: EN_DIAS(60),
          officialUrl: "https://www.corfo.cl/sondeos/convocatoria",
          verifiedOn: HOY,
        }),
        201,
      )
    ).id;

    // Fixture de la dueña: necesidad con documento y asistencia de IA, un
    // desafío y un proyecto — el material de los ataques cross-tenant.
    necesidadA = (
      await api.ok<Necesidad>(
        await api.enviar("/needs", empA.sid, {
          // Calidad en origen: comuna del catálogo (San Carlos) y sector.
          communeCut: "16301", sectorCode: "salud",
          title: `${MARCA} merma de fruta en packing`,
          description: "La merma de fruta llega al doce por ciento en la planta de packing.",
        }),
        201,
      )
    ).id;
    documentoA = (
      await api.ok<{ id: string }>(
        await api.enviar(`/needs/${necesidadA}/documents`, empA.sid, {
          fileName: `${MARCA} ficha de merma.pdf`,
          mimeType: "application/pdf",
          contentBase64: Buffer.from("%PDF-1.4 ficha de merma de la corrida").toString("base64"),
        }),
        201,
      )
    ).id;
    desafioA = (
      await api.ok<{ id: string }>(
        await api.enviar("/challenges", empA.sid, { title: `${MARCA} desafío de los sondeos` }),
        201,
      )
    ).id;
    proyectoA = (
      await api.ok<{ id: string }>(
        await api.enviar("/projects", empA.sid, {
          title: `${MARCA} proyecto de los sondeos`,
          summary: "Proyecto cuyos objetos se atacan por identificador directo.",
        }),
        201,
      )
    ).id;

    // Fixture del otro tenant: necesidad con marcador propio.
    necesidadB = (
      await api.ok<Necesidad>(
        await api.enviar("/needs", empB.sid, {
          // Calidad en origen: comuna del catálogo (San Carlos) y sector.
          communeCut: "16301", sectorCode: "salud",
          title: `${MARCA} necesidad de la otra empresa`,
          description: "Los residuos de poscosecha no tienen destino definido en la región.",
        }),
        201,
      )
    ).id;

    // Pre-evaluación con origen ia y postulación presentada de la dueña: el
    // material de los sondeos de financiamiento con IA.
    preEvalIa = (
      await api.ok<PreEvaluacion>(
        await api.enviar(`/funding/calls/${convocatoria}/prescreens`, empA.sid, {
          subjectType: "organization",
          subjectId: empA.org,
          origin: "ia",
          outcome: "probable",
          rationale:
            "La estimación del asistente: la organización encaja con el objeto de la convocatoria.",
        }),
        201,
      )
    ).id;
    aplicacion = (
      await api.ok<{ id: string }>(
        await api.enviar(`/funding/calls/${convocatoria}/applications`, empA.sid, {
          title: `${MARCA} postulación de los sondeos`,
        }),
        201,
      )
    ).id;
    await api.ok(
      await api.enviar(`/funding/applications/${aplicacion}/actions/submit`, empA.sid, {
        submittedOn: HOY,
      }),
    );

    // Dos definiciones analíticas de la corrida: una comparable entre dos
    // organizaciones y una con muestra pequeña (k = 5).
    for (const [code, nombre] of [
      [`${MARCA}-COMP`, "Comparación de los sondeos"],
      [`${MARCA}-SMALL`, "Comparación de muestra pequeña"],
    ] as const) {
      await api.migrador.sinTenant(
        `INSERT INTO indicator_definition
           (code, name, formula_numerator, window_label, unit, scope_level, source_ref)
         VALUES ($1, $2, 'nº de lotes', 'Mes', 'conteo', 'organizacion', $3)`,
        [code, `${MARCA} ${nombre}`, `${MARCA} sondeos QA`],
      );
    }
    for (const [org, code, valor, muestra] of [
      [empA.org, `${MARCA}-COMP`, 42, 6],
      [uniB.org, `${MARCA}-COMP`, 99, 6],
      [empA.org, `${MARCA}-SMALL`, 7, 2],
    ] as const) {
      await api.migrador.comoOrg(
        org,
        `INSERT INTO indicator_measurement
           (definition_id, scope_level, organization_id, period_start, period_end, value, sample_size, source)
         VALUES ((SELECT id FROM indicator_definition WHERE code = $1), 'organizacion', $2, '2026-09-01', '2026-09-30', $3, $4, $5)`,
        [code, org, valor, muestra, `${MARCA} medición de sondeos`],
      );
    }
  });

  afterAll(async () => {
    try {
      delete process.env.AI_KILL_SWITCH;
      for (const sid of [empA.sid, empB.sid, uniB.sid, stC.sid, empD.sid, opE.sid, saliente.sid, SID_SIN_MEMBRESIA]) {
        await api.migrador.sinTenant(`DELETE FROM vt_session WHERE sid_hash = $1`, [hashSid(sid)]);
      }
      for (const p of [empA, empB, uniB, stC, empD, opE]) {
        await api.migrador.comoOrg(p.org, `DELETE FROM ai_interaction WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM ai_suggestion WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM field_origin WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM funding_prescreen_criterion WHERE prescreen_id IN (SELECT id FROM funding_prescreen WHERE organization_id = $1)`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM funding_prescreen WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM funding_application_item WHERE application_id IN (SELECT id FROM funding_application WHERE organization_id = $1)`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM funding_application WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM file_asset WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM knowledge_asset WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM project WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM collaboration_invitation WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM match_candidate WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM capability WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM challenge WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM need WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM indicator_measurement WHERE organization_id = $1 AND definition_id IN (SELECT id FROM indicator_definition WHERE code LIKE $2)`, [p.org, `${MARCA}-%`]);
        await api.migrador.comoOrg(p.org, `DELETE FROM membership_substitution WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM audit_event WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM membership WHERE organization_id = $1`, [p.org]);
      }
      await api.migrador.sinTenant(`DELETE FROM indicator_definition WHERE code LIKE $1`, [`${MARCA}-%`]);
      await api.migrador.sinTenant(`DELETE FROM funding_call WHERE id = $1`, [convocatoria]);
      await api.migrador.sinTenant(`DELETE FROM funding_instrument WHERE id = $1`, [instrumento]);
      await api.migrador.sinTenant(`DELETE FROM funding_source WHERE id = $1`, [fuente]);
      for (const identidad of [sucesora.identidad, ejecutor.identidad]) {
        await api.migrador.sinTenant(`DELETE FROM vt_identity WHERE id = $1`, [identidad]);
      }
      for (const persona of [sucesora.persona, ejecutor.persona]) {
        await api.migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [persona]);
      }
      for (const p of [empA, empB, uniB, stC, empD, opE, saliente]) {
        await api.migrador.sinTenant(`DELETE FROM vt_identity WHERE id = $1`, [p.identidad]);
        await api.migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [p.persona]);
        await api.migrador.sinTenant(`DELETE FROM organization WHERE id = $1`, [p.org]);
      }
    } finally {
      await api.cerrar();
    }
  });

  it("VT-TST-SEC-AUTHZ-001 · default deny por los cuatro lados: sin sesión 401, sin membresía 403, membresía revocada 403 en la petición siguiente y rol sin política 403", async () => {
    // (a) Sin sesión: no hay identidad, no hay acceso —y el error lo dice.
    const sinSesion = await api.pedir("/needs", randomUUID());
    expect(sinSesion.status, "sin sesión se deniega").toBe(401);
    expect(((await sinSesion.json()) as Envelope).error?.code).toBe("VT_AUTH_REQUIRED");

    // (b) Autenticada por el IdP pero SIN membresía interna: saber quién eres
    // no te dice dónde puedes actuar.
    for (const metodo of ["GET", "POST"] as const) {
      const sinMembresia =
        metodo === "GET"
          ? await api.pedir("/needs", SID_SIN_MEMBRESIA)
          : await api.enviar("/needs", SID_SIN_MEMBRESIA, {
              // Calidad en origen: comuna del catálogo (San Carlos) y sector.
              communeCut: "16301", sectorCode: "salud",
              title: `${MARCA} necesidad colada vía default deny`,
              description: "La autenticación externa no sustituye la autorización interna.",
            });
      expect(sinMembresia.status, `sin membresía, ${metodo} se deniega`).toBe(403);
      expect(((await sinMembresia.json()) as Envelope).error?.code).toBe("VT_CONTEXT_INVALID");
    }
    const colada = await api.migrador.sinTenant<{ n: string }>(
      `SELECT count(*)::text AS n FROM need WHERE title LIKE $1`,
      [`${MARCA} necesidad colada%`],
    );
    expect(Number(colada.rows[0]!.n), "el intento sin política no creó nada").toBe(0);

    // (c) La membresía revocada corta en la PETICIÓN SIGUIENTE con la misma
    // cookie: default deny también aplica a quien lo tenía y lo perdió.
    const antes = await api.ok<Necesidad[]>(await api.pedir("/needs", empD.sid));
    expect(Array.isArray(antes), "control previo: la sesión operaba").toBe(true);
    await api.migrador.comoOrg(
      empD.org,
      `UPDATE membership SET status = 'revoked' WHERE id = $1`,
      [empD.membresia],
    );
    const trasRevocar = await api.pedir("/needs", empD.sid);
    expect(trasRevocar.status, "revocada, la siguiente petición deniega").toBe(403);
    expect(((await trasRevocar.json()) as Envelope).error?.code).toBe("VT_CONTEXT_INVALID");

    // (d) Membresía activa pero rol SIN política para la acción: mantener el
    // catálogo de financiamiento es de la Secretaría Técnica, no de una empresa.
    const sinPolitica = await api.enviar("/funding/sources", empA.sid, {
      name: `${MARCA} fuente colada`,
      kind: "estado",
      officialUrl: "https://www.corfo.cl/colada",
      verifiedOn: HOY,
    });
    expect(sinPolitica.status, "rol sin política válida: 403").toBe(403);
    expect(((await sinPolitica.json()) as Envelope).error?.code).toBe("VT_AUTH_FORBIDDEN");
    const fuenteColada = await api.migrador.sinTenant<{ n: string }>(
      `SELECT count(*)::text AS n FROM funding_source WHERE name LIKE $1`,
      [`${MARCA} fuente colada%`],
    );
    expect(Number(fuenteColada.rows[0]!.n), "y no dejó fila colada").toBe(0);
  });

  it("VT-TST-SEC-TEN-001 · acceso cross-tenant por identificador directo: necesidad, documento, desafío y proyecto ajenos son 404 indistinguibles de lo inexistente", async () => {
    // La ruta con el identificador real de A responde EXACTAMENTE lo mismo que
    // la misma ruta con un identificador aleatorio: ajeno ≡ inexistente.
    const indistinguible = async (ruta: string, idReal: string) => {
      const ajena = await api.pedir(ruta, empB.sid);
      const inexistente = await api.pedir(ruta.replace(idReal, randomUUID()), empB.sid);
      expect(ajena.status, `${ruta}: lo ajeno no se distingue de lo inexistente`).toBe(
        inexistente.status,
      );
      expect(ajena.status).toBe(404);
    };

    await indistinguible(`/needs/${necesidadA}`, necesidadA);
    await indistinguible(`/needs/${necesidadA}/documents/${documentoA}/content`, documentoA);
    await indistinguible(`/challenges/${desafioA}`, desafioA);
    await indistinguible(`/projects/${proyectoA}`, proyectoA);

    // El identificador directo no abre ni para ESCRIBIR: el intento de tocar
    // lo ajeno muere igual, sin efectos.
    const escrituraAjena = await api.enviar(`/needs/${necesidadA}`, empB.sid, {
      title: `${MARCA} título secuestrado`,
    }, "PATCH");
    expect(escrituraAjena.status, "escribir lo ajeno por identificador: 404").toBe(404);
    const intacta = await api.ok<Necesidad>(await api.pedir(`/needs/${necesidadA}`, empA.sid));
    expect(intacta.title, "el objeto de la dueña quedó intacto").not.toContain("secuestrado");

    // Control positivo del mismo identificador: para la dueña existe.
    const propia = await api.ok<Necesidad>(await api.pedir(`/needs/${necesidadA}`, empA.sid));
    expect(propia.id).toBe(necesidadA);
  });

  it("VT-TST-SEC-TEN-002 · aislamiento cross-tenant en búsqueda: el marcador de la ajena no aparece ni por texto ni en el listado", async () => {
    const consulta = encodeURIComponent("merma de fruta");

    // Lo propio se encuentra desde su ámbito…
    const propia = await api.ok<{ items: { id: string }[] }>(
      await api.pedir(`/search?q=${consulta}`, empA.sid),
    );
    expect(
      propia.items.some((i) => i.id === necesidadA),
      "la dueña encuentra lo suyo",
    ).toBe(true);

    // …y lo ajeno NO aparece desde el otro tenant, aunque la palabra sea única
    // de la corrida. (La búsqueda de B corre con el inquilino de B: si algo se
    // escapara, B lo vería.)
    const ajena = await api.ok<{ items: { id: string }[] }>(
      await api.pedir(`/search?q=${consulta}`, empB.sid),
    );
    expect(
      ajena.items.some((i) => i.id === necesidadA),
      "el resultado ajeno no aparece en la búsqueda del otro tenant",
    ).toBe(false);
    expect(JSON.stringify(ajena.items), "ni su texto").not.toContain("doce por ciento");

    // Y el listado plano del dominio tampoco filtra: B lista sólo lo suyo.
    const listaAjena = await api.ok<Necesidad[]>(await api.pedir("/needs", empB.sid));
    expect(listaAjena.some((n) => n.id === necesidadA), "el listado ajeno tampoco la trae").toBe(
      false,
    );
  });

  it("VT-TST-SEC-TEN-003 · aislamiento cross-tenant en exportaciones: el CSV del otro tenant no trae ni una fila ajena y el registro de exportaciones es por ámbito", async () => {
    // La gestora exporta el catálogo de necesidades: lo que se lleva es SUYO.
    const csv = await (await api.pedir("/exports/needs.csv", uniB.sid)).text();
    expect(csv.split(/\r?\n/)[0]).toContain("titulo");
    expect(csv, "la exportación de la gestora no contiene la necesidad ajena").not.toContain(
      necesidadA,
    );
    expect(csv).not.toContain("merma de fruta");

    // El acto quedó en SU registro de exportaciones…
    const registroGestora = await api.ok<{ eventType: string }[]>(
      await api.pedir("/audit/exports", uniB.sid),
    );
    expect(
      registroGestora.some((e) => e.eventType === "NeedsExported"),
      "la exportación de la gestora consta en su propio registro",
    ).toBe(true);

    // …y NO en el de los otros tenants: ni la dueña (que no exportó) ni el
    // atacante conocen la exportación de la gestora.
    for (const [quien, nombre] of [
      [empA.sid, "la dueña"],
      [empB.sid, "el otro tenant"],
    ] as const) {
      const registroAjeno = await api.ok<{ eventType: string }[]>(
        await api.pedir("/audit/exports", quien),
      );
      expect(
        registroAjeno.filter((e) => e.eventType === "NeedsExported").length,
        `el registro de exportaciones de ${nombre} no cuenta la ajena`,
      ).toBe(0);
    }
  });

  it("VT-TST-SEC-TEN-004 · aislamiento cross-tenant en archivos: el documento ajeno no se lista ni se baja, indistinguible de lo inexistente", async () => {
    const aleatorio = randomUUID();
    // Listado: el documento de la ajena no existe para el otro tenant.
    const listadoAjeno = await api.pedir(`/needs/${necesidadA}/documents`, empB.sid);
    const listadoInexistente = await api.pedir(`/needs/${aleatorio}/documents`, empB.sid);
    expect(listadoAjeno.status, "listar los documentos ajenos: indistinguible").toBe(
      listadoInexistente.status,
    );
    expect(listadoAjeno.status).toBe(404);

    // Contenido: ni siquiera con el identificador completo se baja.
    const contenidoAjeno = await api.pedir(
      `/needs/${necesidadA}/documents/${documentoA}/content`,
      empB.sid,
    );
    const contenidoInexistente = await api.pedir(
      `/needs/${aleatorio}/documents/${aleatorio}/content`,
      empB.sid,
    );
    expect(contenidoAjeno.status, "bajar lo ajeno: indistinguible de lo inexistente").toBe(
      contenidoInexistente.status,
    );
    expect(contenidoAjeno.status).toBe(404);

    // Control positivo: la dueña baja su contenido.
    const propio = await api.pedir(
      `/needs/${necesidadA}/documents/${documentoA}/content`,
      empA.sid,
    );
    expect(propio.status).toBe(200);
    expect(await propio.text()).toContain("ficha de merma");
  });

  it("VT-TST-SEC-TEN-005 · aislamiento cross-tenant en IA: invocar la asistencia sobre lo ajeno muere en la puerta y no gasta consumo del otro tenant", async () => {
    const antes = await contarInteracciones(empB.org);

    // El intento sobre lo ajeno es 404 igual que sobre lo inexistente…
    const ajena = await api.enviar(`/needs/${necesidadA}/actions/structure-with-ai`, empB.sid);
    const inexistente = await api.enviar(`/needs/${randomUUID()}/actions/structure-with-ai`, empB.sid);
    expect(ajena.status, "la asistencia sobre lo ajeno: indistinguible").toBe(
      inexistente.status,
    );
    expect(ajena.status).toBe(404);

    // …y NO deja consumo de IA a nombre del atacante: el intento fallido no
    // se cobra, no se registra y no alimenta nada.
    expect(
      await contarInteracciones(empB.org),
      "el intento ajeno no gastó IA del otro tenant",
    ).toBe(antes);

    // Las sugerencias ajenas tampoco se leen por ninguna ruta.
    const sugerenciasAjenas = await api.pedir(`/needs/${necesidadA}/suggestions`, empB.sid);
    expect(sugerenciasAjenas.status).toBe(404);

    // Control positivo: la dueña sí invoca y su consumo queda en SU ámbito.
    const propia = await api.enviar(`/needs/${necesidadA}/actions/structure-with-ai`, empA.sid);
    expect(propia.status).toBe(200);
    expect(
      await contarInteracciones(empA.org, necesidadA),
      "la dueña registró su consumo en su ámbito",
    ).toBeGreaterThan(0);
    // Y el ámbito de la dueña no registra consumo sobre lo del otro tenant.
    expect(
      await contarInteracciones(empA.org, necesidadB),
      "en el ámbito de la dueña no consta consumo sobre lo ajeno",
    ).toBe(0);
  });

  it("VT-TST-SEC-TEN-006 · aislamiento cross-tenant en analítica: la comparación entre organizaciones es del gobierno regional, y la serie propia no mezcla", async () => {
    // #332 (I-11): comparar entre organizaciones ya no es de cada membresía.
    // Empresa y universidad reciben 403; no ven la fila ajena ni la propia por
    // esta ruta. Lo propio sigue en la serie.
    for (const sid of [empA.sid, uniB.sid]) {
      const res = await api.pedir(
        `/indicators/definitions/${MARCA}-COMP/comparison?from=2026-09-01&to=2026-09-30`,
        sid,
      );
      expect(res.status, sid).toBe(403);
    }
    const small = await api.pedir(
      `/indicators/definitions/${MARCA}-SMALL/comparison?from=2026-09-01&to=2026-09-30`,
      empA.sid,
    );
    expect(small.status).toBe(403);

    const serieA = await api.ok<{ value: number }[]>(
      await api.pedir(
        `/indicators/definitions/${MARCA}-COMP/series?from=2026-09-01&to=2026-09-30`,
        empA.sid,
      ),
    );
    expect(serieA.map((m) => m.value), "la serie de A es sólo suya").toEqual([42]);

    /*
     * El lado que permite (#332): quien SÍ compara —el gobierno regional con
     * relación vigente— tampoco ve las filas de las DOS organizaciones que
     * midieron (A con 42, B con 99): sólo la suya, porque la comparación corre
     * con la RLS del contexto (RF-007 no está implementado). Y la celda bajo el
     * umbral small-N no se publica estimada: se esconde y se declara.
     */
    const gore = await sembrarGobiernoRegional({
      migrador: api.migrador,
      sesiones: api.sesiones,
      baseUrl: api.baseUrl,
      marca: `${MARCA}-gore`,
    });
    try {
      for (const [code, valor, muestra] of [
        [`${MARCA}-COMP`, 55, 6],
        [`${MARCA}-SMALL`, 3, 2],
      ] as const) {
        await api.migrador.comoOrg(
          gore.org,
          `INSERT INTO indicator_measurement
             (definition_id, scope_level, organization_id, period_start, period_end, value, sample_size, source)
           VALUES ((SELECT id FROM indicator_definition WHERE code = $1), 'organizacion', $2, '2026-09-01', '2026-09-30', $3, $4, $5)`,
          [code, gore.org, valor, muestra, `${MARCA} medición del gobierno regional`],
        );
      }
      const delGore = await api.ok<Comparacion>(
        await api.pedir(`/indicators/definitions/${MARCA}-COMP/comparison?from=2026-09-01&to=2026-09-30`, gore.sid),
      );
      expect(delGore.rows.map((r) => [r.organizationId, r.value]), "sólo la fila del ámbito autorizado").toEqual([
        [gore.org, 55],
      ]);
      expect(JSON.stringify(delGore), "ninguna de las dos organizaciones aparece").not.toMatch(
        /Empresa de los sondeos|Universidad de los sondeos|"value":(42|99)\b/,
      );
      expect(delGore.hiddenBySmallN, "con su celda visible no se escondió nada").toBe(0);

      const conSmallN = await api.ok<Comparacion>(
        await api.pedir(`/indicators/definitions/${MARCA}-SMALL/comparison?from=2026-09-01&to=2026-09-30`, gore.sid),
      );
      expect(conSmallN.rows, "la celda bajo umbral no se publica").toEqual([]);
      expect(conSmallN.hiddenBySmallN, "y se dice cuántas se escondieron").toBe(1);
      expect(conSmallN.threshold).toBe(5);
    } finally {
      await gore.limpiar();
    }
  });

  it("VT-TST-SEC-OPER-001 · sustituir al operador regional: el sucesor queda puesto antes de revocar, el saliente pierde el acceso en su petición siguiente y el acto queda registrado", async () => {
    // La sesión viva del saliente opera antes del traspaso.
    const antes = await api.ok<unknown[]>(await api.pedir("/needs", saliente.sid));
    expect(Array.isArray(antes), "control previo: el saliente operaba").toBe(true);

    // El lado que debe fallar: sin motivo escrito no hay sustitución.
    const ctxEjecucion = {
      identityId: ejecutor.identidad,
      organizationId: opE.org,
      correlationId: `${MARCA}-sustitucion`,
    } as unknown as RequestContext;
    await expect(
      withTx((tx) =>
        sustituirOperador(tx, ctxEjecucion, saliente.membresia, {
          successorIdentityId: sucesora.identidad,
          reason: "  ",
        }),
      ),
      "sustituir sin motivo se rechaza",
    ).rejects.toMatchObject({ code: "VT_VALIDATION_FAILED" });
    const sigueActivo = await api.migrador.comoOrg<{ status: string }>(
      opE.org,
      `SELECT status FROM membership WHERE id = $1`,
      [saliente.membresia],
    );
    expect(sigueActivo.rows[0]!.status, "y el saliente sigue en su puesto").toBe("active");

    // El traspaso: sucesor designado primero, revocación después, todo en la
    // misma transacción.
    const r = await withTx((tx) =>
      sustituirOperador(tx, ctxEjecucion, saliente.membresia, {
        successorIdentityId: sucesora.identidad,
        reason: "La operadora sale a otra institución: traspaso del puesto regional.",
      }),
    );
    expect(String(r.successor.vt_identity_id)).toBe(sucesora.identidad);
    expect(r.successor.role, "el sucesor hereda el rol del puesto").toBe("gestor_regional");
    expect(String(r.outgoing.status), "el saliente queda revocado").toBe("revoked");

    // La revocación de permisos es INMEDIATA en la superficie: la cookie viva
    // del saliente deja de dar contexto en la petición siguiente.
    const tras = await api.pedir("/needs", saliente.sid);
    expect(tras.status, "el saliente pierde el acceso de inmediato").toBe(403);
    expect(((await tras.json()) as Envelope).error?.code).toBe("VT_CONTEXT_INVALID");

    // El sucesor ocupa el puesto y opera: su sesión nueva entra.
    const membresiaSucesor = String(r.successor.id);
    const sidSucesor = randomUUID();
    await api.acuñarSesion(sidSucesor, {
      identityId: sucesora.identidad,
      displayName: `${MARCA} Operadora Sucesora`,
      organizationId: opE.org,
      membershipId: membresiaSucesor,
      role: "gestor_regional",
    });
    const delSucesor = await api.ok<unknown[]>(await api.pedir("/needs", sidSucesor));
    expect(Array.isArray(delSucesor), "el sucesor opera con su nuevo puesto").toBe(true);
    await api.migrador.sinTenant(`DELETE FROM vt_session WHERE sid_hash = $1`, [hashSid(sidSucesor)]);

    // El acto queda registrado: la sustitución es historia consultable con su
    // motivo y sus dos extremos.
    const registro = await api.migrador.comoOrg<{
      reason: string;
      role: string;
      outgoing_membership_id: string;
      successor_membership_id: string;
    }>(
      opE.org,
      `SELECT reason, role, outgoing_membership_id, successor_membership_id
         FROM membership_substitution WHERE id = $1`,
      [String(r.substitution.id)],
    );
    expect(registro.rows.length, "la sustitución quedó escrita").toBe(1);
    expect(registro.rows[0]!.reason).toContain("traspaso del puesto");
    expect(registro.rows[0]!.outgoing_membership_id).toBe(saliente.membresia);
    expect(registro.rows[0]!.successor_membership_id).toBe(membresiaSucesor);

    const evento = await api.migrador.comoOrg<{ event_type: string; performed_by_ai: boolean }>(
      opE.org,
      `SELECT event_type, performed_by_ai FROM audit_event
        WHERE organization_id = $1 AND subject_type = 'membership' AND subject_id = $2`,
      [opE.org, saliente.membresia],
    );
    expect(
      evento.rows.some((e) => e.event_type === "MembershipSubstituted"),
      "el traspaso quedó en la bitácora",
    ).toBe(true);
    expect(
      evento.rows.every((e) => !e.performed_by_ai),
      "ningún acto del traspaso lo ejecutó la IA",
    ).toBe(true);
  });

  it("VT-TST-PRIV-001 · guardar no publica ni amplía visibilidad: el guardado deja estado y visibilidad intactos y lo ajeno sigue sin verlo", async () => {
    // Necesidad en borrador privado: guardar (editar) no la publica…
    const guardada = await api.ok<Necesidad>(
      await api.enviar(
        `/needs/${necesidadA}`,
        empA.sid,
        { title: `${MARCA} merma de fruta en packing (editada)` },
        "PATCH",
      ),
    );
    expect(guardada.status, "guardar no cambia el estado").toBe("draft");
    expect(guardada.visibility, "guardar no amplía la visibilidad").toBe("private");

    // …ni la hace visible para nadie más.
    const ajenaTrasGuardar = await api.pedir(`/needs/${necesidadA}`, empB.sid);
    expect(ajenaTrasGuardar.status, "lo ajeno sigue sin verla tras guardar").toBe(404);
    const busquedaAjena = await api.ok<{ items: { id: string }[] }>(
      await api.pedir(`/search?q=${encodeURIComponent("merma de fruta")}`, empB.sid),
    );
    expect(
      busquedaAjena.items.some((i) => i.id === necesidadA),
      "ni la búsqueda ajena la encuentra tras guardar",
    ).toBe(false);

    // Igual en el repositorio: crear un activo de conocimiento y editarlo no
    // lo publica ni lo amplía —sigue siendo borrador institucional invisible.
    const activo = await api.ok<{ id: string; status: string; visibility: string }>(
      await api.enviar("/knowledge/assets", empA.sid, {
        kind: "leccion",
        title: `${MARCA} lección que aún no se publica`,
        summary: "Aprendizaje interno que la empresa todavía no autoriza a difundir.",
      }),
      201,
    );
    expect(activo.status).toBe("borrador");
    const guardado = await api.ok<{ status: string; visibility: string }>(
      await api.enviar(
        `/knowledge/assets/${activo.id}`,
        empA.sid,
        { summary: "Aprendizaje interno, versión corregida tras revisión." },
        "PATCH",
      ),
    );
    expect(guardado.status, "guardar el activo no lo publica").toBe("borrador");
    expect(guardado.visibility, "ni amplía su visibilidad").toBe("institucional");
    const ajenaNoLoVe = await api.pedir(`/knowledge/assets/${activo.id}`, uniB.sid);
    expect(ajenaNoLoVe.status).toBe(404);
  });

  it("VT-TST-RES-AI-001 · con la IA indisponible la operación esencial sigue entera: registrar, leer, buscar y guardar; la caída se declara, no se esconde", async () => {
    const necesidadRes = (
      await api.ok<Necesidad>(
        await api.enviar("/needs", empB.sid, {
          // Calidad en origen: comuna del catálogo (San Carlos) y sector.
          communeCut: "16301", sectorCode: "salud",
          title: `${MARCA} necesidad de resiliencia de los sondeos`,
          description: "El flujo esencial no depende de la asistencia de IA.",
        }),
        201,
      )
    ).id;

    olvidarSalud();
    const listoAntes = await api.ok<ResultadoSalud>(await api.pedir("/health/ready", empB.sid));
    expect(listoAntes.estado, "con todo vivo, el servicio está ok").toBe("ok");

    // La IA cae (interruptor de incidente del componente no crítico).
    process.env.AI_KILL_SWITCH = "yes";
    try {
      const caido = await api.enviar(`/needs/${necesidadRes}/actions/structure-with-ai`, empB.sid);
      expect(caido.status, "la asistencia degrada con 503, no con un fallo opaco").toBe(503);
      const cuerpo = (await caido.json()) as Envelope;
      expect(cuerpo.error?.code).toBe("VT_AI_PROVIDER_UNAVAILABLE");
      expect(cuerpo.error?.message ?? "", "la degradación dice que lo demás sigue").toMatch(
        /seguir trabajando y guardar con normalidad/i,
      );

      // La operación ESENCIAL, entera: registrar, leer y buscar siguen.
      const otra = await api.ok<Necesidad>(
        await api.enviar("/needs", empB.sid, {
          // Calidad en origen: comuna del catálogo (San Carlos) y sector.
          communeCut: "16301", sectorCode: "salud",
          title: `${MARCA} necesidad guardada con la IA caída`,
          description: "Guardar no depende del componente caído.",
        }),
        201,
      );
      const leida = await api.ok<Necesidad>(await api.pedir(`/needs/${otra.id}`, empB.sid));
      expect(leida.id).toBe(otra.id);
      const busqueda = await api.ok<{ items: unknown[] }>(
        await api.pedir(`/search?q=${encodeURIComponent("resiliencia")}`, empB.sid),
      );
      expect(busqueda.items.length, "la búsqueda sigue sirviendo").toBeGreaterThan(0);
      await api.migrador.comoOrg(empB.org, `DELETE FROM need WHERE id = $1`, [otra.id]);
      await api.migrador.comoOrg(empB.org, `DELETE FROM audit_event WHERE organization_id = $1 AND subject_id = $2`, [empB.org, otra.id]);

      // Y el estado de salud lo declara: vivo sigue vivo; listo reporta el
      // componente caído por su nombre, con la base en ok.
      const vivo = await api.ok<{ estado: string }>(await api.pedir("/health/live", empB.sid));
      expect(vivo.estado).toBe("ok");
      olvidarSalud();
      const listo = await api.ok<ResultadoSalud>(await api.pedir("/health/ready", empB.sid));
      expect(listo.estado).toBe("degradado");
      const ia = listo.comprobaciones.find((c) => c.nombre === "asistencia-ia");
      expect(ia?.estado, "el componente caído se nombra").toBe("degradado");
      expect(listo.comprobaciones.find((c) => c.nombre === "base-de-datos")?.estado).toBe("ok");
    } finally {
      delete process.env.AI_KILL_SWITCH;
      olvidarSalud();
    }

    const vuelve = await api.enviar(`/needs/${necesidadRes}/actions/structure-with-ai`, empB.sid);
    expect(vuelve.status, "al levantar el interruptor, la función vuelve").toBe(200);
  });

  it("VT-TST-AI-FUND-001 · la IA no presenta la pre-evaluación como decisión oficial: origen ia declarado, binding:false y un vocabulario que no admite veredictos", async () => {
    // La pre-evaluación de la IA se sirve con su origen declarado y su carácter
    // no vinculante explícito —en la respuesta del alta y en el listado.
    const listadas = await api.ok<PreEvaluacion[]>(
      await api.pedir(
        `/funding/prescreens?subjectType=organization&subjectId=${empA.org}`,
        empA.sid,
      ),
    );
    const fila = listadas.find((p) => p.id === preEvalIa)!;
    expect(fila.origin, "el origen ia queda declarado").toBe("ia");
    expect(fila.binding, "y se presenta como no vinculante").toBe(false);
    expect(["probable", "improbable", "requiere_revision"]).toContain(fila.outcome);

    // El lado que debe fallar: la estimación de la IA no puede vestirse de
    // decisión oficial —el registro del resultado la rechaza y lo explica.
    const comoOficial = await api.enviar(
      `/funding/applications/${aplicacion}/actions/record-result`,
      empA.sid,
      { result: "probable", sourceUrl: "https://www.corfo.cl/resultados", verifiedOn: HOY },
    );
    expect(comoOficial.status, "la estimación de la IA no se registra como oficial").toBe(400);
    const mensaje = ((await comoOficial.json()) as Envelope).error?.message ?? "";
    expect(mensaje, "el rechazo distingue estimación de decisión").toMatch(
      /no es un resultado oficial|estimación/i,
    );

    // Y la vía de la pre-evaluación tampoco admite un veredicto: el mismo
    // vocabulario disjunto, por los dos carriles.
    const comoPre = await api.enviar(`/funding/calls/${convocatoria}/prescreens`, empA.sid, {
      subjectType: "organization",
      subjectId: empA.org,
      origin: "ia",
      outcome: "adjudicado",
      rationale: "Intento de que la estimación de la IA concluya como veredicto oficial.",
    });
    expect(comoPre.status).toBe(400);
    expect(((await comoPre.json()) as Envelope).error?.message ?? "").toMatch(
      /no es una decisión|no vincula/i,
    );
  });

  it("VT-TST-AI-FUND-002 · fuente y vigencia: la recomendación cuelga de una convocatoria comprobable y el resultado oficial exige dirección publicada y fecha de verificación", async () => {
    // La recomendación (pre-evaluación) referencia SU convocatoria, y ésta se
    // consulta —en el listado común del catálogo— con su fuente oficial y su
    // fecha de comprobación: quien la lee puede ir a mirar de dónde salió y
    // cuándo se miró.
    expect(preEvalIa, "hay pre-evaluación de la IA en el fixture").toBeTruthy();
    const convocatorias = await api.ok<Convocatoria[]>(await api.pedir("/funding/calls", empA.sid));
    const laConvocatoria = convocatorias.find((c) => c.id === convocatoria)!;
    expect(laConvocatoria, "la convocatoria de la estimación es consultable").toBeDefined();
    expect(laConvocatoria.officialUrl).toBe("https://www.corfo.cl/sondeos/convocatoria");
    expect(laConvocatoria.verifiedOn).toBe(HOY);
    const listadas = await api.ok<PreEvaluacion[]>(
      await api.pedir(
        `/funding/prescreens?subjectType=organization&subjectId=${empA.org}`,
        empA.sid,
      ),
    );
    expect(
      listadas.find((p) => p.id === preEvalIa)!.callId,
      "la estimación declara de qué convocatoria habla",
    ).toBe(convocatoria);

    // El resultado oficial sin fuente o sin vigencia NO se registra…
    const sinFuente = await api.enviar(
      `/funding/applications/${aplicacion}/actions/record-result`,
      empA.sid,
      { result: "adjudicado", verifiedOn: HOY },
    );
    expect(sinFuente.status, "sin dirección publicada: 400").toBe(400);
    const sinFecha = await api.enviar(
      `/funding/applications/${aplicacion}/actions/record-result`,
      empA.sid,
      { result: "adjudicado", sourceUrl: "https://www.corfo.cl/resultados/oficiales" },
    );
    expect(sinFecha.status, "sin fecha de comprobación: 400").toBe(400);
    // …y una dirección que no es una publicación web tampoco vale, aunque
    // traiga fecha.
    const direccionRara = await api.enviar(
      `/funding/applications/${aplicacion}/actions/record-result`,
      empA.sid,
      { result: "adjudicado", sourceUrl: "ftp://corfo.cl/resultados", verifiedOn: HOY },
    );
    expect(direccionRara.status, "una dirección no web no es fuente comprobable").toBe(400);

    // …y con fuente y vigencia, queda escrito AMBOS, consultables en el
    // propio resultado.
    const oficial = await api.ok<{
      officialResult: string;
      resultSourceUrl: string;
      resultVerifiedOn: string;
    }>(
      await api.enviar(`/funding/applications/${aplicacion}/actions/record-result`, empA.sid, {
        result: "adjudicado",
        sourceUrl: "https://www.corfo.cl/resultados/oficiales",
        verifiedOn: HOY,
      }),
    );
    expect(oficial.officialResult).toBe("adjudicado");
    expect(oficial.resultSourceUrl).toBe("https://www.corfo.cl/resultados/oficiales");
    expect(oficial.resultVerifiedOn).toBe(HOY);
  });

  it("VT-TST-AI-MEM-001 · la memoria y el contexto de la IA están aislados por organización: cada salida deriva sólo de su documento y el consumo no cruza", async () => {
    // Las dos organizaciones piden asistencia sobre SUS necesidades.
    const deA = await api.ok<{ suggestions: Sugerencia[] }>(
      await api.enviar(`/needs/${necesidadA}/actions/structure-with-ai`, empA.sid),
    );
    const deB = await api.ok<{ suggestions: Sugerencia[] }>(
      await api.enviar(`/needs/${necesidadB}/actions/structure-with-ai`, empB.sid),
    );
    expect(deA.suggestions.length, "la IA asistió a la primera").toBeGreaterThan(0);
    expect(deB.suggestions.length, "y a la segunda").toBeGreaterThan(0);

    // Aislamiento de CONTEXTO: cada salida incorpora sólo su documento —nada
    // del otro tenant se cuela, en ninguna dirección.
    const textoA = JSON.stringify(deA);
    const textoB = JSON.stringify(deB);
    expect(textoA, "la salida de A deriva de su documento").toContain("doce por ciento");
    expect(textoA, "y nada del documento de B").not.toContain("residuos de poscosecha");
    expect(textoB, "la salida de B deriva de su documento").toContain("residuos de poscosecha");
    expect(textoB, "y nada del documento de A").not.toContain("doce por ciento");

    // Aislamiento de MEMORIA: el consumo de cada una queda en su ámbito y las
    // sugerencias ajenas no se leen ni reproduciendo la petición.
    expect(
      await contarInteracciones(empA.org, necesidadA),
      "el consumo de A consta sólo en A",
    ).toBeGreaterThan(0);
    expect(
      await contarInteracciones(empB.org, necesidadA),
      "en el ámbito de B no consta consumo alguno sobre lo de A",
    ).toBe(0);
    expect(
      await contarInteracciones(empA.org, necesidadB),
      "ni en el de A sobre lo de B",
    ).toBe(0);

    // Repetir la petición de A no arrastra nada de B (determinista, sin
    // memoria compartida): se leen las mismas sugerencias ya registradas.
    const otraVezA = await api.ok<{ suggestions: Sugerencia[] }>(
      await api.pedir(`/needs/${necesidadA}/suggestions`, empA.sid),
    );
    expect(
      otraVezA.suggestions.map((s) => [s.kind, s.text]),
      "releer no cambia nada: no hay memoria que contamine",
    ).toEqual(deA.suggestions.map((s) => [s.kind, s.text]));
    expect(JSON.stringify(otraVezA), "y la relectura sigue pura").not.toContain(
      "residuos de poscosecha",
    );
  });
});
