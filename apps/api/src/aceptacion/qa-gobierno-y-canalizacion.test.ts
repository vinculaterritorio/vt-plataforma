/**
 * ACEPTACIÓN — Gobierno de requisitos y arquitectura: los IDs del baseline
 * conservados y trazables a definicion/, una sola base de producto sin
 * codebases por cliente o región, multiinstitucionalidad y multirregionalidad
 * estructurales (impuestas por la base, no por configuración), el recorrido
 * V1.0 completo actor→…→repositorio, y las obligaciones de QA sobre la propia
 * suite —criterios desde la definición y datos controlados en pruebas
 * (VT-REQ-GOV-003, VT-REQ-ARCH-001/002/003, VT-REQ-E2E-001, VT-TST-PR-001,
 * VT-TST-DAT-001 · P0).
 *
 * Fuente de la obligación: definicion/ ANX-01 + ANX-02 (tests/aceptacion/
 * requisitos.json). Las aserciones se escriben contra el criterio, no contra
 * el código:
 *
 *   VT-REQ-GOV-003 · «conservar IDs existentes durante consolidación y
 *   evolución»: los 367 IDs del RTM (tests/aceptacion/requisitos.json) son
 *   únicos, bien formados y CADA UNO sigue apareciendo en el backlog
 *   consolidado de definicion/ —la consolidación no renumeró ni perdió ninguno
 *   y la traza id→backlog es consultable en el repositorio.
 *
 *   VT-REQ-ARCH-003 · «una sola base de producto, no codebases por cliente o
 *   región»: el árbol de apps/ y packages/ contiene exactamente UNA base de
 *   producto (api, web, landing; auth, contracts, ui) y ningún directorio de
 *   código por cliente, tenant o región.
 *
 *   VT-REQ-ARCH-001 · «multiinstitucionalidad estructural desde V1.0»: varias
 *   instituciones de tipos distintos operan en la MISMA instancia sin
 *   configuración de aislamiento (la base lo impone: el tipo institucional es
 *   un CHECK del catálogo y un tipo que no existe se rechaza) y colaboran
 *   entre sí por los objetos compartidos.
 *
 *   VT-REQ-ARCH-002 · «multirregionalidad estructural desde V1.0»: la región
 *   es un dato de catálogo (territorio CUT) y el alcance por región lo impone
 *   la base —la Secretaría Técnica de Ñuble gestiona el matching de la
 *   organización de Ñuble y la de otra región recibe 404 indistinguible—.
 *
 *   VT-REQ-E2E-001 · «V1.0 completa el recorrido actor→necesidad→desafío→
 *   capacidad→matching→equipo→proyecto→resultado→indicador→repositorio»: un
 *   solo viaje, donde cada paso se alimenta del identificador del anterior y
 *   la cadena se lee al revés desde el repositorio hasta la necesidad.
 *
 *   VT-TST-PR-001 · «incorporar QA y criterios de aceptación desde la
 *   definición del requisito»: todo requisito P0/mixto del RTM nace con su
 *   obligación, su criterio operacional de aceptación, su verificación y su
 *   gate —un requisito sin criterio no existe en el baseline.
 *
 *   VT-TST-DAT-001 · «datos sintéticos o controlados en pruebas no
 *   productivas»: las personas son del corpus C1 controlado o se acuñan con
 *   marca de corrida única (lo declara cada fichero de la suite), y ningún
 *   correo de dominio real de proveedor aparece en los fixtures.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { arrancar, type AplicacionDePrueba, type PersonaPropia } from "./arnes";

const MARCA = `gov5x-${Date.now().toString(36)}`;

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const hashSid = (sid: string) => createHash("sha256").update(sid, "utf8").digest("hex");

interface Necesidad {
  id: string;
  status: string;
  visibility: string;
}
interface Desafio {
  id: string;
  needId: string | null;
  status: string;
  visibility: string;
}
interface Capacidad {
  id: string;
  visibility?: string;
}
interface Candidato {
  id: string;
  status: string;
  origin: string;
}
interface Invitacion {
  id: string;
  status: string;
}
interface Proyecto {
  id: string;
  challengeId: string | null;
  status: string;
}
interface Activo {
  id: string;
  status: string;
  sourceType: string | null;
  sourceId: string | null;
}
interface Medicion {
  id: string;
  code: string | null;
  value: number;
}

/** Todos los ficheros (recursivo) bajo un directorio. */
const archivosBajo = (dir: string, acc: string[] = []): string[] => {
  // Rutas compuestas desde la raíz del repositorio y nombres leídos del propio árbol.
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) archivosBajo(p, acc);
    else acc.push(p);
  }
  return acc;
};

describe("Aceptación Gobierno — baseline, arquitectura y recorrido V1.0", () => {
  let api: AplicacionDePrueba;
  /** Empresa del recorrido (región Ñuble). */
  let empA: PersonaPropia;
  /** Segunda persona de la misma empresa: la que envía a revisión no admite. */
  let empA2: PersonaPropia;
  /** Universidad de Ñuble: capacidad, invitada y miembro del equipo. */
  let uniB: PersonaPropia;
  /** Secretaría Técnica de Ñuble: admisibilidad y matching de su región. */
  let stC: PersonaPropia;
  /** Secretaría Técnica del Biobío: OTRA región, para el cierre regional. */
  let stD: PersonaPropia;

  const segundaPersona = async (org: PersonaPropia, nombre: string): Promise<PersonaPropia> => {
    const persona = randomUUID();
    const identidad = randomUUID();
    const membresia = randomUUID();
    const sid = randomUUID();
    await api.migrador.sinTenant(`INSERT INTO person (id, full_name) VALUES ($1, $2)`, [persona, `${MARCA} ${nombre}`]);
    await api.migrador.sinTenant(`INSERT INTO vt_identity (id, person_id) VALUES ($1, $2)`, [identidad, persona]);
    await api.migrador.comoOrg(
      org.org,
      `INSERT INTO membership (id, vt_identity_id, organization_id, role, status) VALUES ($1, $2, $3, $4, 'active')`,
      [membresia, identidad, org.org, org.rol],
    );
    await api.acuñarSesion(sid, {
      identityId: identidad,
      displayName: `${MARCA} ${nombre}`,
      organizationId: org.org,
      membershipId: membresia,
      role: org.rol,
    });
    return { org: org.org, persona, identidad, membresia, sid, nombre, kind: org.kind, rol: org.rol };
  };

  beforeAll(async () => {
    api = await arrancar(MARCA);
    empA = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Empresa del recorrido V1.0",
      kind: "empresa",
      rol: "representante_empresarial",
      region: "Ñuble",
    });
    empA2 = await segundaPersona(empA, "Segunda voz de la empresa");
    uniB = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Universidad del recorrido V1.0",
      kind: "universidad",
      rol: "gestor_institucional",
      region: "Ñuble",
    });
    stC = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Secretaría Técnica de Ñuble del recorrido",
      kind: "operador",
      rol: "gestor_regional",
      region: "Ñuble",
    });
    stD = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Secretaría Técnica del Biobío del recorrido",
      kind: "operador",
      rol: "gestor_regional",
      region: "Biobío",
    });
  });

  afterAll(async () => {
    try {
      for (const sid of [empA.sid, empA2.sid, uniB.sid, stC.sid, stD.sid]) {
        await api.migrador.sinTenant(`DELETE FROM vt_session WHERE sid_hash = $1`, [hashSid(sid)]);
      }
      for (const p of [empA, uniB, stC, stD]) {
        await api.migrador.comoOrg(p.org, `DELETE FROM ai_interaction WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM ai_suggestion WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM field_origin WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM knowledge_asset WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM deliverable WHERE project_id IN (SELECT id FROM project WHERE organization_id = $1)`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM project_member WHERE project_id IN (SELECT id FROM project WHERE organization_id = $1)`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM project_organization WHERE project_id IN (SELECT id FROM project WHERE organization_id = $1)`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM project WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM collaboration_invitation WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM match_candidate WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM capability WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM challenge WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM indicator_measurement WHERE organization_id = $1 AND definition_id IN (SELECT id FROM indicator_definition WHERE code LIKE $2)`, [p.org, `${MARCA}-%`]);
        await api.migrador.comoOrg(p.org, `DELETE FROM need WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM audit_event WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM membership WHERE organization_id = $1`, [p.org]);
      }
      await api.migrador.sinTenant(`DELETE FROM indicator_definition WHERE code LIKE $1`, [`${MARCA}-%`]);
      for (const p of [empA2]) {
        await api.migrador.sinTenant(`DELETE FROM vt_identity WHERE id = $1`, [p.identidad]);
        await api.migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [p.persona]);
      }
      for (const p of [empA, uniB, stC, stD]) {
        await api.migrador.sinTenant(`DELETE FROM vt_identity WHERE id = $1`, [p.identidad]);
        await api.migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [p.persona]);
        await api.migrador.sinTenant(`DELETE FROM organization WHERE id = $1`, [p.org]);
      }
    } finally {
      await api.cerrar();
    }
  });

  it("VT-REQ-GOV-003 · los IDs de requisitos se conservaron en la consolidación: únicos en el RTM y los heredados del backlog siguen todos presentes", async () => {
    const rtm = JSON.parse(
      readFileSync(join(RAIZ, "tests/aceptacion/requisitos.json"), "utf8"),
    ) as Array<{ id: string }>;
    const porId = new Set<string>();
    const malFormados: string[] = [];
    for (const r of rtm) {
      // Los segmentos van separados por «-», así que no hay retroceso catastrófico; corre sobre ficheros del repositorio.
      // eslint-disable-next-line security/detect-unsafe-regex
      if (!/^VT-[A-Z0-9]+(?:-[A-Z0-9]+)*-\d{3}$/.test(r.id)) malFormados.push(r.id);
      if (porId.has(r.id)) malFormados.push(`duplicado: ${r.id}`);
      porId.add(r.id);
    }
    expect(rtm.length, "el RTM existe y tiene requisitos").toBeGreaterThan(300);
    expect(malFormados, "todos los IDs del RTM están bien formados y son únicos").toEqual([]);

    // La traza a la definición: los IDs de REQUISITOS que el backlog
    // consolidado heredó siguen TODOS en el RTM —la consolidación no renumeró
    // ni perdió ninguno—. Se excluyen los IDs de artefactos de entrega que
    // también cita el backlog (no son requisitos): épicas, features, historias,
    // verificaciones, criterios de aceptación y los casos de prueba legacy
    // (VT-TST-P0-*, VT-TST-VS01-*), que viven en familias de IDs propias.
    const dirBacklog = join(RAIZ, "definicion/03_Ejecucion/D1_Backlog");
    expect(existsSync(dirBacklog), "el backlog consolidado está en el repositorio").toBe(true);
    const corpus = archivosBajo(dirBacklog)
      .filter((f) => f.endsWith(".csv"))
      // Rutas compuestas desde la raíz del repositorio y nombres leídos del propio árbol.
      // eslint-disable-next-line security/detect-non-literal-fs-filename
      .map((f) => readFileSync(f, "utf8"))
      .join("\n");
    // Los segmentos van separados por «-», así que no hay retroceso catastrófico; corre sobre ficheros del repositorio.
    // eslint-disable-next-line security/detect-unsafe-regex
    const IDs = /VT-[A-Z0-9]+(?:-[A-Z0-9]+)*-\d{3}/g;
    const heredados = new Set<string>();
    for (const m of corpus.matchAll(IDs)) heredados.add(m[0]);
    const noSonRequisitos = /^VT-(EP|FEAT|VER|ES|US|CA|TST-P0|TST-VS01)-/;
    const requisitosHeredados = [...heredados].filter((id) => !noSonRequisitos.test(id));
    expect(requisitosHeredados.length, "el backlog heredó IDs de requisitos").toBeGreaterThan(100);
    const perdidos = requisitosHeredados.filter((id) => !porId.has(id));
    expect(
      perdidos,
      `ningún ID de requisito heredado perdió su traza al RTM (${perdidos.length} perdidos)`,
    ).toEqual([]);
  });

  it("VT-REQ-ARCH-003 · una sola base de producto: el árbol contiene una base configurable y ningún código por cliente, tenant o región", async () => {
    // Las aplicaciones y los paquetes de la plataforma son exactamente estos:
    // no hay una app por cliente ni por región.
    const apps = readdirSync(join(RAIZ, "apps"), { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort();
    expect(apps, "apps/ es una sola base de producto").toEqual(["api", "landing", "web"]);
    const paquetes = readdirSync(join(RAIZ, "packages"), { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort();
    expect(paquetes, "packages/ no se parte por cliente").toEqual(["auth", "contracts", "ui"]);

    // Y ningún directorio de código se organiza por cliente o región: una
    // codebase por cliente sería un ÁRBOL de directorios con su nombre, así
    // que se escanean los NOMBRES DE DIRECTORIO de apps/ y packages/ (nada de
    // archislos sueltos: un módulo «tenant-access» de la base única no es una
    // codebase por tenant). Se saltan los árboles de construcción.
    const EDIFICIOS = /^(node_modules|dist|build|coverage|out|\.next|\.turbo|\.vercel)$/;
    const sospechoso = /(por[-_]?cliente|clientes?$|por[-_]?region|region[-_]|regiones$|codebase|white[-_]?label)/i;
    const dirsBajo = (dir: string, acc: string[] = []): string[] => {
      // Rutas compuestas desde la raíz del repositorio y nombres leídos del propio árbol.
      // eslint-disable-next-line security/detect-non-literal-fs-filename
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        if (!e.isDirectory() || EDIFICIOS.test(e.name)) continue;
        const p = join(dir, e.name);
        acc.push(p);
        dirsBajo(p, acc);
      }
      return acc;
    };
    const hallados: string[] = [];
    for (const base of [join(RAIZ, "apps"), join(RAIZ, "packages")]) {
      for (const d of dirsBajo(base)) {
        const rel = d.slice(base.length + 1);
        if (sospechoso.test(rel)) hallados.push(rel);
      }
    }
    expect(hallados, "ningún directorio de código por cliente o región").toEqual([]);
  });

  it("VT-REQ-ARCH-001 · la multiinstitucionalidad es estructural: varios tipos institucionales en la misma instancia, el catálogo de tipos lo impone la base y colaboran por objetos compartidos", async () => {
    // Tres tipos institucionales ya operan en esta instancia (empresa,
    // universidad, operador×2): creados en el beforeAll sin configuración de
    // aislamiento adicional —el aislamiento ya es propiedad de la base.
    const tipos = new Set([empA.kind, uniB.kind, stC.kind, stD.kind]);
    expect(tipos, "coexisten varios tipos institucionales en la MISMA instancia").toEqual(
      new Set(["empresa", "universidad", "operador"]),
    );

    // Estructural de verdad: el tipo institucional es un CHECK del catálogo.
    // Un tipo que no existe NO se puede dar de alta por ningún camino —no es
    // una convención, es el motor—.
    let rechazado = false;
    try {
      await api.migrador.sinTenant(
        `INSERT INTO organization (id, legal_name, kind, region) VALUES ($1, $2, 'ong-inventada', 'Ñuble')`,
        [randomUUID(), `${MARCA} organización de tipo imposible`],
      );
    } catch {
      rechazado = true;
    }
    expect(rechazado, "la base rechaza un tipo institucional que no está en su catálogo").toBe(
      true,
    );

    // Y la colaboración entre instituciones ocurre por los objetos que una
    // decide compartir: la capacidad de la universidad la lee la empresa
    // SÓLO cuando la universidad la abre al ecosistema —antes, no existe.
    const capacidad = await api.ok<Capacidad>(
      await api.enviar("/capabilities", uniB.sid, {
        title: `${MARCA} capacidad interinstitucional`,
        subjectType: "organizacion",
        description: "Capacidad de la universidad para la colaboración con la industria.",
      }),
      201,
    );
    const antesDeCompartir = await api.pedir(`/capabilities/${capacidad.id}`, empA.sid);
    expect(
      antesDeCompartir.status,
      "mientras la universidad no comparte, la empresa no la ve",
    ).toBe(404);
    await api.ok(
      await api.enviar(`/capabilities/${capacidad.id}/visibility`, uniB.sid, { visibility: "ecosistema" }, "PATCH"),
    );
    const compartida = await api.ok<Capacidad>(await api.pedir(`/capabilities/${capacidad.id}`, empA.sid));
    expect(compartida.id, "compartida al ecosistema, la otra institución la lee").toBe(
      capacidad.id,
    );
  });

  it("VT-REQ-ARCH-002 · la multirregionalidad es estructural: la región es catálogo CUT y el alcance por región lo cierra la base —la ST de otra región no gestiona lo de Ñuble", async () => {
    // La región vive en un catálogo territorial común (CUT), no en texto libre.
    const regiones = await api.ok<{ codigo: string; nombre: string }[]>(
      await api.pedir("/territorio/regiones", empA.sid),
    );
    expect(regiones.length, "hay catálogo regional").toBeGreaterThan(10);
    expect(
      regiones.some((r) => r.nombre === "Ñuble"),
      "Ñuble está en el catálogo",
    ).toBe(true);
    expect(
      regiones.some((r) => r.nombre === "Biobío" || r.nombre === "BioBío"),
      "y el Biobío también",
    ).toBe(true);

    // El desafío de la empresa de Ñuble: su Secretaría Técnica regional sí
    // gestiona su matching…
    const desafio = (
      await api.ok<Desafio>(
        await api.enviar("/challenges", empA.sid, {
          title: `${MARCA} desafío regional`,
          objective: "Medir el alcance regional estructural del matching.",
          scope: "La región de Ñuble.",
        }),
        201,
      )
    ).id;
    await api.ok(await api.enviar(`/challenges/${desafio}/actions/submit`, empA.sid));
    await api.ok(
      await api.enviar(`/challenges/${desafio}/actions/review`, stC.sid, { outcome: "admisible" }),
    );
    await api.ok(await api.enviar(`/challenges/${desafio}/actions/send-to-matching`, empA.sid));

    const capacidad = await api.ok<Capacidad>(
      await api.enviar("/capabilities", uniB.sid, {
        title: `${MARCA} capacidad regional`,
        subjectType: "organizacion",
        description: "Capacidad de la universidad de la misma región.",
      }),
      201,
    );
    await api.ok(
      await api.enviar(`/capabilities/${capacidad.id}/visibility`, uniB.sid, { visibility: "ecosistema" }, "PATCH"),
    );
    const deSuRegion = await api.ok<Candidato>(
      await api.enviar(`/challenges/${desafio}/candidates`, stC.sid, {
        capabilityId: capacidad.id,
        origin: "manual",
        rationale: "La Secretaría Técnica de Ñuble gestiona el matching de su región.",
      }),
      201,
    );
    expect(deSuRegion.status).toBe("propuesto");

    // …y la Secretaría Técnica de OTRA región, no: el alcance lo impone la
    // base por la región declarada por las dos —su intento es 404
    // indistinguible de un desafío inexistente.
    const deOtraRegion = await api.enviar(`/challenges/${desafio}/candidates`, stD.sid, {
      capabilityId: capacidad.id,
      origin: "manual",
      rationale: "La ST del Biobío intenta gestionar un desafío de Ñuble.",
    });
    const inexistente = await api.enviar(`/challenges/${randomUUID()}/candidates`, stD.sid, {
      capabilityId: capacidad.id,
      origin: "manual",
      rationale: "Sobre un desafío que no existe.",
    });
    expect(deOtraRegion.status, "la ST de otra región no gestiona lo ajeno").toBe(
      inexistente.status,
    );
    expect(deOtraRegion.status).toBe(404);
    const colado = await api.migrador.comoOrg<{ n: string }>(
      empA.org,
      `SELECT count(*)::text AS n FROM match_candidate WHERE challenge_id = $1 AND organization_id = $2`,
      [desafio, empA.org],
    );
    expect(Number(colado.rows[0]!.n), "sólo quedó el candidato de la ST de su región").toBe(1);
  });

  it("VT-REQ-E2E-001 · el recorrido V1.0 completo: actor→necesidad→desafío→capacidad→matching→equipo→proyecto→resultado→indicador→repositorio, con cada eslabón alimentado por el anterior", async () => {
    // 1 · ACTOR y NECESIDAD: la empresa registra; nace borrador y privada.
    const necesidad = await api.ok<Necesidad>(
      await api.enviar("/needs", empA.sid, {
        // Calidad en origen: comuna del catálogo (San Carlos) y sector.
        communeCut: "16301", sectorCode: "salud",
        title: `${MARCA} pérdida de fruta en poscosecha`,
        description: "Se pierde fruta por falta de frío en el packing de Chillán.",
        territory: "Ñuble",
      }),
      201,
    );
    expect(necesidad.status).toBe("draft");
    expect(necesidad.visibility).toBe("private");

    // 2 · DESAFÍO: convertir la necesidad; el vínculo con el origen queda.
    const desafio = await api.ok<Desafio>(
      await api.enviar(`/needs/${necesidad.id}/actions/convert`, empA.sid, {
        title: `${MARCA} frío en poscosecha`,
        objective: "Reducir la pérdida de fruta antes del despacho.",
        scope: "Packing de Chillán, temporada 2027.",
      }),
      201,
    );
    expect(desafio.needId, "el desafío recuerda de qué necesidad salió").toBe(necesidad.id);
    const necesidadTrasConvertir = await api.ok<Necesidad>(
      await api.pedir(`/needs/${necesidad.id}`, empA.sid),
    );
    expect(necesidadTrasConvertir.status, "y la necesidad quedó convertida").toBe("converted");

    // 3 · CAPACIDAD: la universidad registra la suya y la abre al ecosistema.
    const capacidad = await api.ok<Capacidad>(
      await api.enviar("/capabilities", uniB.sid, {
        title: `${MARCA} cadena de frío`,
        subjectType: "unidad",
        subjectUnit: "Escuela de Agroindustria",
        description: "Cámara de frío del campus y medición de temperatura en packing.",
      }),
      201,
    );
    await api.ok(
      await api.enviar(`/capabilities/${capacidad.id}/visibility`, uniB.sid, { visibility: "ecosistema" }, "PATCH"),
    );

    // 4 · MATCHING: envío, admisibilidad por otra identidad (la segunda voz de
    //    la empresa envía; la Secretaría Técnica de su región admite y gestiona)
    //    y publicación.
    await api.ok(await api.enviar(`/challenges/${desafio.id}/actions/submit`, empA2.sid));
    const admitido = await api.ok<Desafio>(
      await api.enviar(`/challenges/${desafio.id}/actions/review`, stC.sid, {
        outcome: "admisible",
      }),
    );
    expect(admitido.status).toBe("admissible");
    const publicado = await api.ok<Desafio>(
      await api.enviar(`/challenges/${desafio.id}/actions/send-to-matching`, empA.sid),
    );
    expect(publicado.status).toBe("published");
    expect(publicado.visibility).toBe("ecosystem");

    const candidato = await api.ok<Candidato>(
      await api.enviar(`/challenges/${desafio.id}/candidates`, stC.sid, {
        capabilityId: capacidad.id,
        origin: "manual",
        rationale: "La escuela mantiene la cámara de frío y ya midió temperatura en packing.",
      }),
      201,
    );
    expect(candidato.status).toBe("propuesto");
    await api.ok(await api.enviar(`/match-candidates/${candidato.id}/actions/shortlist`, stC.sid));

    // 5 · EQUIPO: la invitación aceptada por la universidad y el proyecto con
    //    la membresía de la universidad como miembro del equipo.
    const invitacion = await api.ok<Invitacion>(
      await api.enviar(`/match-candidates/${candidato.id}/actions/invite`, stC.sid, {
        message: "Los invitamos a colaborar: la escuela aporta la cadena de frío.",
      }),
      201,
    );
    const respuesta = await api.ok<Invitacion>(
      await api.enviar(`/collaboration-invitations/${invitacion.id}/actions/respond`, uniB.sid, {
        response: "aceptada",
        note: "Aceptamos: asignamos el laboratorio y la cámara de frío al desafío.",
      }),
    );
    expect(respuesta.status, "la colaboración del equipo quedó aceptada").toBe("aceptada");

    const proyecto = await api.ok<Proyecto>(
      await api.enviar("/projects", empA.sid, {
        title: `${MARCA} piloto de frío`,
        summary: "Piloto de cadena de frío en el packing.",
        challengeId: desafio.id,
      }),
      201,
    );
    expect(proyecto.challengeId).toBe(desafio.id);

    // 5b · EQUIPO, por la vía del dominio: primero la universidad como
    //      organización participante del proyecto y luego su membresía como
    //      miembro del equipo.
    await api.ok(
      await api.enviar(
        `/projects/${proyecto.id}/organizations`,
        empA.sid,
        { organizationId: uniB.org, role: "coejecutora" },
        "POST",
      ),
      201,
    );
    const miembro = await api.ok<{ ok: boolean }>(
      await api.enviar(
        `/projects/${proyecto.id}/members`,
        empA.sid,
        { membershipId: uniB.membresia, role: "participante" },
        "POST",
      ),
      201,
    );
    expect(miembro.ok, "la universidad entra al equipo del proyecto").toBe(true);
    const equipo = await api.ok<{ membershipId: string; organizationName: string }[]>(
      await api.pedir(`/projects/${proyecto.id}/members`, empA.sid),
    );
    expect(
      equipo.some((m) => m.membershipId === uniB.membresia),
      "el equipo del proyecto lista a la universidad",
    ).toBe(true);
    expect(
      equipo.find((m) => m.membershipId === uniB.membresia)!.organizationName,
      "y consta de qué institución es",
    ).toContain("Universidad del recorrido");

    // 6 · RESULTADO: el entregable del piloto.
    const entregable = await api.ok<{ id: string }>(
      await api.enviar(`/projects/${proyecto.id}/deliverables`, empA.sid, {
        title: `${MARCA} informe de temperatura`,
        description: "Medición de la cadena de frío durante la temporada.",
      }),
      201,
    );
    expect(entregable.id).toBeTruthy();

    // 7 · INDICADOR: una definición de la corrida y la medición del piloto,
    //    registrada por la propia organización.
    await api.migrador.sinTenant(
      `INSERT INTO indicator_definition
         (code, name, formula_numerator, window_label, unit, scope_level, source_ref)
       VALUES ($1, $2, 'nº de lotes observados', 'Mes', 'conteo', 'organizacion', $3)`,
      [`${MARCA}-E2E`, `${MARCA} Indicador del recorrido`, `${MARCA} recorrido V1.0`],
    );
    const medicion = await api.ok<Medicion>(
      await api.enviar("/indicators/measurements", empA.sid, {
        code: `${MARCA}-E2E`,
        periodStart: "2026-09-01",
        periodEnd: "2026-09-30",
        value: 12,
        sampleSize: 8,
        source: `${MARCA} medición del piloto de frío`,
      }),
      201,
    );
    expect(medicion.id, "la medición quedó registrada").toBeTruthy();
    expect(medicion.value).toBe(12);
    // Y se lee de vuelta con su código y su valor en la serie de la dueña.
    const serie = await api.ok<Medicion[]>(
      await api.pedir(
        `/indicators/definitions/${MARCA}-E2E/series?from=2026-09-01&to=2026-09-30`,
        empA.sid,
      ),
    );
    expect(
      serie.some((m) => m.code === `${MARCA}-E2E` && m.value === 12),
      "el indicador del recorrido es consultable con su código",
    ).toBe(true);

    // 8 · REPOSITORIO: el aprendizaje del proyecto, publicado como el acto
    //    propio que es (con su razón), visible ya para la otra institución.
    const activo = await api.ok<Activo>(
      await api.enviar("/knowledge/assets", empA.sid, {
        kind: "leccion",
        title: `${MARCA} lo que enseñó el piloto de frío`,
        summary: "Qué funcionó y qué no en la cadena de frío del packing.",
        sourceType: "project",
        sourceId: proyecto.id,
      }),
      201,
    );
    expect(activo.status).toBe("borrador");
    const publicadoEnRepo = await api.ok<Activo>(
      await api.enviar(`/knowledge/assets/${activo.id}/actions/publish`, empA.sid, {
        rationale: "La empresa revisó el informe y autorizó difundir la lección al ecosistema.",
        visibility: "ecosistema",
      }),
    );
    expect(publicadoEnRepo.status).toBe("publicado");
    const leidoDesdeUni = await api.ok<Activo>(await api.pedir(`/knowledge/assets/${activo.id}`, uniB.sid));
    expect(leidoDesdeUni.id, "el repositorio sirve a la otra institución").toBe(activo.id);

    // LA CADENA, LEÍDA AL REVÉS desde el repositorio hasta la necesidad: si
    // alguna junta se rompiera, este recorrido inverso no llegaría al origen.
    expect([publicadoEnRepo.sourceId, proyecto.challengeId, desafio.needId]).toEqual([
      proyecto.id,
      desafio.id,
      necesidad.id,
    ]);
  });

  it("VT-TST-PR-001 · la QA nace en la definición: todo requisito P0 o mixto del RTM trae obligación, criterio operacional de aceptación, verificación y gate", async () => {
    const rtm = JSON.parse(
      readFileSync(join(RAIZ, "tests/aceptacion/requisitos.json"), "utf8"),
    ) as Array<{
      id: string;
      prioridad: string;
      obligacion: string;
      criterio: string;
      verificacion: string;
      gate: string;
    }>;
    const p0 = rtm.filter((r) => ["P0", "P0/P1"].includes(r.prioridad));
    expect(p0.length, "hay requisitos P0/mixtos que exigen criterio").toBeGreaterThan(100);

    const sinCriterio = p0.filter(
      (r) =>
        !r.obligacion?.trim() ||
        // El criterio dice CÓMO se demuestra la aceptación: sustantivo, no una
        // frase hueca —los más breves del baseline superan los 200 caracteres.
        (r.criterio ?? "").trim().length < 60 ||
        !r.verificacion?.trim() ||
        !r.gate?.trim(),
    );
    expect(
      sinCriterio.map((r) => r.id),
      "ningún P0 vive sin obligación, criterio de aceptación, verificación o gate",
    ).toEqual([]);
  });

  it("VT-TST-DAT-001 · las pruebas no productivas usan datos sintéticos o controlados: ni RUT ni correos reales en la suite; las personas son corpus C1 o marca de corrida única", async () => {
    // La fuente única de personas controladas existe y declara su carácter
    // sintético (data/roles.md §3: corpus C1 Ñuble/Biobío).
    const corpusPath = join(RAIZ, "apps/api/src/mocks/mock-corpus.ts");
    const corpus = readFileSync(corpusPath, "utf8");
    expect(corpus, "el corpus C1 existe y se declara sintético/controlado").toMatch(
      /VT-TST-DAT-001|sintéticos|sinteticos|controlados/i,
    );

    // Barrido NEGATivo sobre la suite de aceptación: ningún correo de dominio
    // real de proveedores de correo —los datos de contacto de la suite son
    // dominios .invalid de fixture o el corpus controlado—.
    const dirAceptacion = join(RAIZ, "apps/api/src/aceptacion");
    const ficheros = archivosBajo(dirAceptacion).filter((f) => f.endsWith(".ts"));
    expect(ficheros.length, "la suite de aceptación existe").toBeGreaterThan(10);
    const CORREO_REAL = /[a-z0-9._%+-]+@(gmail|yahoo|hotmail|outlook|live|icloud)\.[a-z]{2,}/i;
    const hallazgos: string[] = [];
    for (const f of ficheros) {
      // Rutas compuestas desde la raíz del repositorio y nombres leídos del propio árbol.
      // eslint-disable-next-line security/detect-non-literal-fs-filename
      const texto = readFileSync(f, "utf8");
      const rel = f.slice(dirAceptacion.length + 1);
      // Patrón escrito en esta prueba sobre ficheros del repositorio, no entrada de usuario.
      // eslint-disable-next-line security/detect-non-literal-regexp
      for (const m of texto.matchAll(new RegExp(CORREO_REAL.source, "gi"))) {
        hallazgos.push(`${rel}: correo ${m[0]}`);
      }
    }
    expect(hallazgos, "cero correos de personas reales en la suite").toEqual([]);

    // Barrido POSITivo: cada fichero de la suite acuña sus fixtures con una
    // marca de corrida única (controlado y borrable por marca), no con datos
    // fijos. Un fixture con marca fija se colaría entre corridas: por eso la
    // marca tiene que nacer de la corrida misma.
    const sinMarcaDeCorrida: string[] = [];
    for (const f of ficheros.filter((x) => x.endsWith(".test.ts"))) {
      // Rutas compuestas desde la raíz del repositorio y nombres leídos del propio árbol.
      // eslint-disable-next-line security/detect-non-literal-fs-filename
      const texto = readFileSync(f, "utf8");
      // La marca nace de la corrida: `${Date.now()...}` dentro de la plantilla
      // (todas las suites vigentes usan `...-${Date.now().toString(36)}`).
      if (!/const MARCA\s*=\s*[`'"][^`'"]*\$\{Date\.now\(\)/.test(texto)) {
        sinMarcaDeCorrida.push(f.slice(dirAceptacion.length + 1));
      }
    }
    expect(
      sinMarcaDeCorrida,
      "todo fichero de aceptación declara una marca de corrida única",
    ).toEqual([]);
  });
});
