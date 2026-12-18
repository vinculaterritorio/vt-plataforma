/**
 * El flujo principal, entero y de una vez — VT-TST-E2E-001 (P0).
 *
 *   necesidad → desafío → matching → proyecto → resultado → conocimiento
 *
 * Cada tramo tiene ya su suite y todos pasan. Lo que no existía es una prueba
 * que lo recorra COMPLETO, y la diferencia no es cosmética: seis suites
 * parciales miden que cada tramo funciona con SUS fixtures; un recorrido
 * completo mide lo único que ninguna de ellas puede medir, que es **que la
 * salida de un tramo sirve de entrada al siguiente**.
 *
 * Por eso aquí no se siembra nada por SQL salvo lo que el flujo no crea —una
 * segunda persona para la regla de cuatro ojos y un nodo de taxonomía—: todos
 * los identificadores que se usan salen de la respuesta del paso anterior. Si
 * un tramo dejara de encadenar, esta prueba se cae aunque las seis sigan verdes.
 *
 * ------------------------------------------------------------ LOS CONTEXTOS
 *
 * Hacen falta dos, y no uno, porque el flujo real no lo recorre una sola
 * persona:
 *
 *   · la EMPRESA registra la necesidad, la convierte y la lleva a matching y a
 *     proyecto (data/roles.md §1: la necesidad es de la empresa, y
 *     `need.create` sólo lo tiene `representante_empresarial` EN una empresa);
 *   · la SECRETARÍA TÉCNICA revisa la admisibilidad del desafío que la empresa
 *     le envía (0081, ratificada el 07-10-2026). Es otra identidad: la regla de
 *     no autorrevisión va por identidad y la impone el motor.
 *
 * #333 (0085, decisión interina I-4). Hasta el 07-10-2026 este recorrido
 * ocurría ENTERO dentro de la UnACh: María registraba con una membresía de
 * representante empresarial de la universidad, y con la de gestora
 * institucional convertía, mientras una segunda gestora admitía. Esa primera
 * membresía es justo el defecto de #333 —una universidad registrando
 * necesidades—, y con la regla nueva el paso 1 responde 403. El recorrido pasa
 * a ser el del producto: empieza en una empresa (Rodrigo, Agrícola Las Vegas)
 * y la admisibilidad la da la Secretaría Técnica.
 *
 * #353 (el corte, 0100; decisión del dueño del 13-10-2026, L-214). REESCRITA A
 * PROPÓSITO. Hasta #353 la empresa proponía el candidato y lo pasaba a la lista
 * corta (pasos 3e y 3f con SID_EMPRESA). Desde el corte el matching lo gestiona
 * la SECRETARÍA TÉCNICA y la empresa LEE la lista corta y las invitaciones:
 *
 *   · 3e/3f los hace la Secretaría Técnica (la misma persona que admitió: no
 *     hay regla de cuatro ojos entre admitir y gestionar el matching);
 *   · 3g: la empresa intenta proponer y recibe 403, con una frase que dice qué
 *     pasó y a quién pedírselo. Es parte del recorrido, como el 403 de 3d;
 *   · 3h: la empresa LEE su lista corta y encuentra el candidato que pasó la
 *     Secretaría Técnica. Es la junta nueva de la cadena: lo que gestiona una
 *     organización tiene que llegarle a la otra.
 *
 * Y por eso las dos organizaciones del recorrido son PROPIAS de la prueba, con
 * su REGIÓN declarada: la Secretaría Técnica gestiona el matching de las
 * organizaciones de su región, declarada por las dos (D-13.4, 0093/0095), y
 * ni Agrícola ni la Secretaría Técnica del seed declaran región. Declararla en
 * las del seed cambiaría lo que leen las demás suites, que corren en paralelo.
 * La empresa es nueva y su representante también; la capacidad sigue siendo de
 * la UBB del seed. Todo se retira al terminar.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { AppModule } from "./app.module";
import { randomUUID } from "node:crypto";
import { CARLA_VT_IDENTITY, MEMBERSHIP_CARLA_UBB, ORG_UBB } from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

const SID_EMPRESA = "e2e00000-0000-4000-8000-00000000e001";
const SID_REVISORA = "e2e00000-0000-4000-8000-00000000e003";
// Quien registra la capacidad: desde #330 sólo una gestora institucional de una
// universidad. Antes la registraba la propia empresa, y el flujo lo permitía.
const SID_UNIVERSIDAD = "e2e00000-0000-4000-8000-00000000e005";

const MARCA = `e2e-${Date.now().toString(36)}`;

/** Las dos organizaciones propias del recorrido, con su región declarada (#353). */
const EMPRESA = randomUUID();
const SECRETARIA = randomUUID();

describe("VT-TST-E2E-001 · necesidad → desafío → matching → proyecto → resultado → conocimiento", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;

  let persona = "";
  let revisora = "";
  let membresiaRevisora = "";
  let personaEmpresa = "";
  let representante = "";
  let membresiaRepresentante = "";
  let nodo = "";

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: {
        cookie: `vt_sid=${sid}`,
        "content-type": "application/json",
        ...(init.headers ?? {}),
      },
    });

  /**
   * Cada paso comprueba su propio código ANTES de seguir, y el mensaje del
   * fallo dice qué paso fue. Sin esto, un tramo roto se manifiesta tres pasos
   * más abajo como «undefined no es un uuid», que no dice nada.
   */
  const paso = async <T>(nombre: string, res: Response, esperado: number): Promise<T> => {
    const cuerpo = await res.text();
    expect(res.status, `${nombre}: ${cuerpo}`).toBe(esperado);
    return JSON.parse(cuerpo) as T;
  };

  beforeAll(async () => {
    migrador = migradorConTenant(EMPRESA, URL_MIGRADOR);

    // Lo único que el flujo no puede crearse a sí mismo: las dos organizaciones
    // con su región (#353, D-13.4), sus personas y sus membresías. `person` y
    // `vt_identity` no llevan RLS: son identidad, no tenant.
    for (const [id, nombre, tipo] of [
      [EMPRESA, `${MARCA} Empresa del recorrido`, "empresa"],
      [SECRETARIA, `${MARCA} Secretaría Técnica del recorrido`, "operador"],
    ] as const) {
      await migrador.sinTenant(`INSERT INTO organization (id, legal_name, kind, region) VALUES ($1, $2, $3, 'Ñuble')`, [
        id,
        nombre,
        tipo,
      ]);
    }
    personaEmpresa = (
      await migrador.sinTenant<{ id: string }>(
        `INSERT INTO person (full_name) VALUES ($1) RETURNING id`,
        [`${MARCA} Representante`],
      )
    ).rows[0]!.id;
    representante = (
      await migrador.sinTenant<{ id: string }>(
        `INSERT INTO vt_identity (person_id) VALUES ($1) RETURNING id`,
        [personaEmpresa],
      )
    ).rows[0]!.id;
    membresiaRepresentante = (
      await migrador.comoOrg<{ id: string }>(
        EMPRESA,
        `INSERT INTO membership (vt_identity_id, organization_id, role)
         VALUES ($1, $2, 'representante_empresarial') RETURNING id`,
        [representante, EMPRESA],
      )
    ).rows[0]!.id;
    persona = (
      await migrador.sinTenant<{ id: string }>(
        `INSERT INTO person (full_name) VALUES ($1) RETURNING id`,
        [`${MARCA} Revisora`],
      )
    ).rows[0]!.id;
    revisora = (
      await migrador.sinTenant<{ id: string }>(
        `INSERT INTO vt_identity (person_id) VALUES ($1) RETURNING id`,
        [persona],
      )
    ).rows[0]!.id;
    // comoOrg y no sinTenant: desde 0073 (#254) membership se escribe con el
    // inquilino de su organización, también para vt_migrator.
    // Quien revisa —y desde #353 gestiona el matching— es de la Secretaría
    // Técnica (tipo operador), y ahí el rol es gestor_regional.
    membresiaRevisora = (
      await migrador.comoOrg<{ id: string }>(
        SECRETARIA,
        `INSERT INTO membership (vt_identity_id, organization_id, role)
         VALUES ($1, $2, 'gestor_regional') RETURNING id`,
        [revisora, SECRETARIA],
      )
    ).rows[0]!.id;
    nodo = (
      await migrador.sinTenant<{ id: string }>(
        `INSERT INTO capability_taxonomy (code, label) VALUES ($1, $2) RETURNING id`,
        [`${MARCA}-agro`, "Agroindustria E2E"],
      )
    ).rows[0]!.id;

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_EMPRESA, {
      identityId: representante,
      organizationId: EMPRESA,
      membershipId: membresiaRepresentante,
      role: "representante_empresarial",
    });
    await svc.registerFixture(SID_UNIVERSIDAD, {
      identityId: CARLA_VT_IDENTITY,
      organizationId: ORG_UBB,
      membershipId: MEMBERSHIP_CARLA_UBB,
      role: "gestor_institucional",
    });
    await svc.registerFixture(SID_REVISORA, {
      identityId: revisora,
      organizationId: SECRETARIA,
      membershipId: membresiaRevisora,
      role: "gestor_regional",
    });
  });

  afterAll(async () => {
    // En orden de dependencia. El activo de conocimiento apunta al proyecto por
    // (source_type, source_id) sin clave foránea, así que va primero igual.
    await migrador.query(`DELETE FROM knowledge_asset WHERE title LIKE $1`, [`${MARCA}%`]);
    await migrador.query(`DELETE FROM deliverable WHERE title LIKE $1`, [`${MARCA}%`]);
    await migrador.query(`DELETE FROM project WHERE title LIKE $1`, [`${MARCA}%`]);
    // El candidato antes que la capacidad: match_candidate la referencia SIN
    // cascada, y eso es deliberado en el esquema -un match discutido no
    // desaparece porque alguien retire la capacidad que lo originó-. Si esta
    // línea faltara, el archivo saldría en rojo con la prueba en verde, que es
    // el patrón que ya mordió a documents.test.ts y a practicas-http.test.ts.
    // Con el inquilino de la EMPRESA: el candidato es de la dueña del desafío,
    // también si lo escribió la Secretaría Técnica (0095). El migrador lo borra
    // por su política de operación (0100). La capacidad es de UBB y la empresa
    // la lee (compartida): la subconsulta la encuentra.
    await migrador.query(
      `DELETE FROM match_candidate WHERE capability_id IN (SELECT id FROM capability WHERE title LIKE $1)`,
      [`${MARCA}%`],
    );
    // La capacidad es de la universidad: se borra con SU inquilino, y con ella su
    // rastro en la bitácora de la universidad.
    await migrador.comoOrg(ORG_UBB, `DELETE FROM capability WHERE title LIKE $1`, [`${MARCA}%`]);
    await migrador.comoOrg(
      ORG_UBB,
      `DELETE FROM audit_event WHERE organization_id = $1 AND subject_type = 'capability'
          AND subject_id NOT IN (SELECT id FROM capability)`,
      [ORG_UBB],
    );
    await migrador.query(`DELETE FROM challenge WHERE title LIKE $1`, [`${MARCA}%`]);
    await migrador.query(`DELETE FROM need WHERE title LIKE $1`, [`${MARCA}%`]);
    // Las dos organizaciones son de la prueba: su bitácora y el origen de sus
    // campos (field_origin, que apunta a la persona que los decidió) se van con ellas.
    for (const org of [EMPRESA, SECRETARIA]) {
      await migrador.comoOrg(org, `DELETE FROM audit_event WHERE organization_id = $1`, [org]);
      await migrador.comoOrg(org, `DELETE FROM field_origin WHERE organization_id = $1`, [org]);
    }
    for (const [org, identidad, membresia, alguien] of [
      [SECRETARIA, revisora, membresiaRevisora, persona],
      [EMPRESA, representante, membresiaRepresentante, personaEmpresa],
    ] as const) {
      await migrador.sinTenant(`DELETE FROM vt_session WHERE vt_identity_id = $1`, [identidad]);
      await migrador.comoOrg(org, `DELETE FROM membership WHERE id = $1`, [membresia]);
      await migrador.sinTenant(`DELETE FROM vt_identity WHERE id = $1`, [identidad]);
      await migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [alguien]);
    }
    await migrador.sinTenant(`DELETE FROM organization WHERE id = ANY ($1::uuid[])`, [[EMPRESA, SECRETARIA]]);
    await migrador.sinTenant(`DELETE FROM capability_taxonomy WHERE code LIKE $1`, [`${MARCA}%`]);
    await migrador.end();
    await app.close();
    await closePool();
  });

  it("el recorrido completo, con cada paso alimentado por el anterior", async () => {
    // ── 1. NECESIDAD. La registra la empresa; nace borrador y privada.
    const necesidad = await paso<{ id: string; status: string; visibility: string }>(
      "1 · registrar la necesidad",
      await pedir("/needs", SID_EMPRESA, {
        method: "POST",
        body: JSON.stringify({
          communeCut: "16301",
          sectorCode: "salud",
          title: `${MARCA} pérdida de fruta en poscosecha`,
          description: "Se pierde fruta por falta de frío en el packing de Chillán.",
          territory: "Ñuble",
        }),
      }),
      201,
    );
    expect(necesidad.status).toBe("draft");
    expect(necesidad.visibility).toBe("private");

    // ── 2. DESAFÍO. Lo convierte la misma empresa, y el vínculo con el origen
    //      queda escrito: es la primera junta de la cadena.
    const desafio = await paso<{ id: string; needId: string | null; status: string }>(
      "2 · convertir en desafío",
      await pedir(`/needs/${necesidad.id}/actions/convert`, SID_EMPRESA, {
        method: "POST",
        body: JSON.stringify({
          title: `${MARCA} frío en poscosecha`,
          objective: "reducir la pérdida de fruta antes del despacho",
          scope: "packing de Chillán, temporada 2027",
        }),
      }),
      201,
    );
    expect(desafio.needId, "el desafío tiene que recordar de qué necesidad salió").toBe(
      necesidad.id,
    );

    // Y la necesidad, del otro lado, quedó marcada como convertida. La junta se
    // comprueba por los DOS extremos: una sola dirección deja pasar el caso en
    // que el desafío apunta bien y la necesidad sigue como si nada.
    const necesidadTrasConvertir = await paso<{ status: string }>(
      "2b · la necesidad quedó convertida",
      await pedir(`/needs/${necesidad.id}`, SID_EMPRESA),
      200,
    );
    expect(necesidadTrasConvertir.status).toBe("converted");

    // ── 3. MATCHING. Antes hay que sacarlo del borrador: enviar a revisión,
    //      que lo admita la Secretaría Técnica (OTRA identidad), y publicar.
    await paso("3a · enviar a revisión", await accion(desafio.id, "submit", SID_EMPRESA), 200);
    await paso(
      "3b · admitir (la Secretaría Técnica: cuatro ojos)",
      await accion(desafio.id, "review", SID_REVISORA, { outcome: "admisible" }),
      200,
    );
    const publicado = await paso<{ status: string; visibility: string }>(
      "3c · enviar a matching",
      await accion(desafio.id, "send-to-matching", SID_EMPRESA),
      200,
    );
    expect(publicado.status).toBe("published");
    expect(publicado.visibility).toBe("ecosystem");

    // Una capacidad de una UNIVERSIDAD, compartida con el ecosistema, y el candidato
    // con que la Secretaría Técnica la enlaza con ESTE desafío (#353). La empresa
    // ya no registra capacidades (#330): que lo intente y reciba 403 es parte del
    // recorrido.
    await paso(
      "3d · la empresa no registra capacidades",
      await pedir("/capabilities", SID_EMPRESA, {
        method: "POST",
        body: JSON.stringify({ subjectType: "unidad", subjectUnit: "x", title: `${MARCA} no entra` }),
      }),
      403,
    );
    const capacidad = await paso<{ id: string }>(
      "3d · registrar la capacidad (la universidad)",
      await pedir("/capabilities", SID_UNIVERSIDAD, {
        method: "POST",
        body: JSON.stringify({
          subjectType: "unidad",
          subjectUnit: "Escuela de Agroindustria",
          title: `${MARCA} cadena de frío`,
          taxonomyId: nodo,
        }),
      }),
      201,
    );
    await paso(
      "3d · la universidad la comparte con el ecosistema",
      await pedir(`/capabilities/${capacidad.id}/visibility`, SID_UNIVERSIDAD, {
        method: "PATCH",
        body: JSON.stringify({ visibility: "ecosistema" }),
      }),
      200,
    );
    // #353: el matching lo gestiona la Secretaría Técnica de la región.
    const candidato = await paso<{ id: string; status: string }>(
      "3e · proponer el candidato (la Secretaría Técnica)",
      await pedir(`/challenges/${desafio.id}/candidates`, SID_REVISORA, {
        method: "POST",
        body: JSON.stringify({
          capabilityId: capacidad.id,
          origin: "manual",
          rationale:
            "la escuela mantiene la camara de frio del campus y ya midio temperatura en packing",
        }),
      }),
      201,
    );
    expect(candidato.status, "un candidato nace propuesto: la shortlist es otro acto").toBe(
      "propuesto",
    );
    await paso(
      "3f · shortlist (la Secretaría Técnica)",
      await pedir(`/match-candidates/${candidato.id}/actions/shortlist`, SID_REVISORA, {
        method: "POST",
        body: JSON.stringify({}),
      }),
      200,
    );

    // 3g · la empresa ya no gestiona su matching (#353): proponer es 403, con
    // una frase que dice qué pasó y a quién pedírselo, sin nombres internos.
    const negado = await paso<{ error: { code: string; message: string } }>(
      "3g · la empresa no propone",
      await pedir(`/challenges/${desafio.id}/candidates`, SID_EMPRESA, {
        method: "POST",
        body: JSON.stringify({
          capabilityId: capacidad.id,
          origin: "manual",
          rationale: "la empresa intenta proponer por su cuenta una capacidad que ya conoce",
        }),
      }),
      403,
    );
    expect(negado.error.code).toBe("VT_AUTH_FORBIDDEN");
    expect(negado.error.message).toMatch(/Secretaría Técnica/);
    expect(negado.error.message).not.toMatch(/match\.manage|gestor_regional|operador|policy/);

    // 3h · y LEE su lista corta: el candidato que pasó la Secretaría Técnica
    // le llega, con su estado. Es la junta nueva de la cadena.
    const listaCorta = await paso<Array<{ id: string; status: string }>>(
      "3h · la empresa lee su lista corta",
      await pedir(`/challenges/${desafio.id}/candidates`, SID_EMPRESA),
      200,
    );
    expect(listaCorta.map((c) => [c.id, c.status])).toEqual([[candidato.id, "en_shortlist"]]);

    // ── 4. PROYECTO, formulado DESDE el desafío.
    const proyecto = await paso<{ id: string; status: string }>(
      "4 · formular el proyecto",
      await pedir("/projects", SID_EMPRESA, {
        method: "POST",
        body: JSON.stringify({
          title: `${MARCA} piloto de frío`,
          summary: "piloto de cadena de frío en el packing",
          challengeId: desafio.id,
        }),
      }),
      201,
    );

    const proyectoLeido = await paso<{ challengeId: string | null }>(
      "4b · el proyecto recuerda su desafío",
      await pedir(`/projects/${proyecto.id}`, SID_EMPRESA),
      200,
    );
    expect(proyectoLeido.challengeId).toBe(desafio.id);

    // ── 5. RESULTADO: un entregable y el cierre con su nota.
    const entregable = await paso<{ id: string; title: string }>(
      "5a · registrar el entregable",
      await pedir(`/projects/${proyecto.id}/deliverables`, SID_EMPRESA, {
        method: "POST",
        body: JSON.stringify({
          title: `${MARCA} informe de temperatura`,
          description: "medición de la cadena de frío durante la temporada",
        }),
      }),
      201,
    );
    expect(entregable.id).toBeTruthy();

    const cerrado = await paso<{ status: string }>(
      "5b · cerrar el proyecto",
      await pedir(`/projects/${proyecto.id}/actions/close`, SID_EMPRESA, {
        method: "POST",
        body: JSON.stringify({
          closureNote:
            "el piloto terminó con la medición hecha y la pérdida bajó en el lote observado",
        }),
      }),
      200,
    );
    // «cierre» es el séptimo de los ocho estados del documento institucional
    // §26, y no «closed»: el vocabulario de proyectos es el del cliente.
    expect(cerrado.status).toBe("cierre");

    // ── 6. CONOCIMIENTO, con la procedencia apuntando al proyecto que acaba de
    //      cerrarse. Es la última junta de la cadena, y la que cierra el círculo
    //      que el requisito describe.
    const activo = await paso<{ id: string; sourceType: string | null; sourceId: string | null }>(
      "6 · publicar el aprendizaje",
      await pedir("/knowledge/assets", SID_EMPRESA, {
        method: "POST",
        body: JSON.stringify({
          kind: "leccion",
          title: `${MARCA} lo que enseñó el piloto de frío`,
          summary: "qué funcionó y qué no en la cadena de frío del packing",
          sourceType: "project",
          sourceId: proyecto.id,
        }),
      }),
      201,
    );
    expect(activo.sourceType).toBe("project");
    expect(activo.sourceId, "el aprendizaje tiene que saber de qué proyecto salió").toBe(
      proyecto.id,
    );

    // ── Y la cadena entera, leída al revés desde el último eslabón:
    //    conocimiento → proyecto → desafío → necesidad. Si alguna junta se
    //    rompiera, este recorrido inverso no llega al principio.
    expect([activo.sourceId, proyectoLeido.challengeId, desafio.needId]).toEqual([
      proyecto.id,
      desafio.id,
      necesidad.id,
    ]);
  });

  const accion = (id: string, nombre: string, sid: string, cuerpo?: unknown) =>
    pedir(`/challenges/${id}/actions/${nombre}`, sid, {
      method: "POST",
      body: JSON.stringify(cuerpo ?? {}),
    });
});
