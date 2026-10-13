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
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { AppModule } from "./app.module";
import {
  RODRIGO_VT_IDENTITY,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  ORG_AGRICOLA_LAS_VEGAS,
  ORG_ST_NUBLE,
  CARLA_VT_IDENTITY,
  MEMBERSHIP_CARLA_UBB,
  ORG_UBB,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

const SID_EMPRESA = "e2e00000-0000-4000-8000-00000000e001";
const SID_REVISORA = "e2e00000-0000-4000-8000-00000000e003";
// Quien registra la capacidad: desde #330 sólo una gestora institucional de una
// universidad. Antes la registraba la propia empresa, y el flujo lo permitía.
const SID_UNIVERSIDAD = "e2e00000-0000-4000-8000-00000000e005";

const MARCA = `e2e-${Date.now().toString(36)}`;

describe("VT-TST-E2E-001 · necesidad → desafío → matching → proyecto → resultado → conocimiento", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;

  let persona = "";
  let revisora = "";
  let membresiaRevisora = "";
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
    migrador = migradorConTenant(ORG_AGRICOLA_LAS_VEGAS, URL_MIGRADOR);

    // Lo único que el flujo no puede crearse a sí mismo. `person`,
    // `vt_identity` y `membership` no llevan RLS: son identidad, no tenant.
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
    // Quien revisa es de la Secretaría Técnica (tipo operador), y ahí el rol es
    // gestor_regional.
    membresiaRevisora = (
      await migrador.comoOrg<{ id: string }>(
        ORG_ST_NUBLE,
        `INSERT INTO membership (vt_identity_id, organization_id, role)
         VALUES ($1, $2, 'gestor_regional') RETURNING id`,
        [revisora, ORG_ST_NUBLE],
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
      identityId: RODRIGO_VT_IDENTITY,
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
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
      organizationId: ORG_ST_NUBLE,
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
    // Lo que firmó la revisora, esté en la bitácora de la empresa o en la de la
    // Secretaría Técnica: sin borrarlo, su identidad no se puede retirar.
    for (const org of [ORG_AGRICOLA_LAS_VEGAS, ORG_ST_NUBLE]) {
      await migrador.comoOrg(
        org,
        `DELETE FROM audit_event WHERE organization_id = $1 AND actor_identity = $2`,
        [org, revisora],
      );
    }
    await migrador.query(
      `DELETE FROM audit_event WHERE organization_id = $1
          AND subject_type IN ('need','challenge','project','knowledge_asset','capability')
          AND subject_id NOT IN (SELECT id FROM need)
          AND subject_id NOT IN (SELECT id FROM challenge)`,
      [ORG_AGRICOLA_LAS_VEGAS],
    );
    await migrador.sinTenant(`DELETE FROM vt_session WHERE vt_identity_id = $1`, [revisora]);
    await migrador.comoOrg(ORG_ST_NUBLE, `DELETE FROM membership WHERE id = $1`, [membresiaRevisora]);
    await migrador.sinTenant(`DELETE FROM vt_identity WHERE id = $1`, [revisora]);
    await migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [persona]);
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
    // con que la empresa la enlaza con ESTE desafío. La empresa ya no registra
    // capacidades (#330): que lo intente y reciba 403 es parte del recorrido.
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
    const candidato = await paso<{ id: string; status: string }>(
      "3e · proponer el candidato",
      await pedir(`/challenges/${desafio.id}/candidates`, SID_EMPRESA, {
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
      "3f · shortlist",
      await pedir(`/match-candidates/${candidato.id}/actions/shortlist`, SID_EMPRESA, {
        method: "POST",
        body: JSON.stringify({}),
      }),
      200,
    );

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
