/**
 * ACEPTACIÓN — M01 Organizaciones y permisos: organizaciones diferenciadas,
 * unidades jerárquicas, identidad única con múltiples membresías, roles por
 * ámbito, denegación por defecto, separación de permisos institucionales /
 * regionales / de proyecto y sustitución del operador regional sin pérdida de
 * continuidad (VT-M01-RF-001/002/003/004/005/006/009 · P0).
 *
 * Fuente de la obligación: definicion/ ANX-01 + ANX-02 (tests/aceptacion/
 * requisitos.json). Las aserciones se escriben contra el criterio, no contra
 * el código:
 *
 *   VT-M01-RF-001 · «crear y mantener organizaciones diferenciadas»: el alta la
 *   ejecuta la administración de la plataforma (`POST /admin/organizations`)
 *   y queda auditada; el directorio y la ficha exponen el tipo de cada una y
 *   el catálogo de tipos es cerrado; mantener la ficha (`PATCH
 *   /organizations/mine`) mueve `updatedAt` y deja su evento —y desde #342
 *   (L-196) no la mantiene el propio miembro: 403.
 *
 *   VT-M01-RF-002 · «crear unidades organizacionales jerárquicas»: raíz e
 *   hijas con `depth` calculado por la base (1..5), el sexto nivel es 409;
 *   desactivar con hijas activas es 409 que las nombra; desactivar de abajo
 *   arriba funciona; cada acto queda en la bitácora (UnitCreated con depth,
 *   UnitDeactivated) y la estructura ajena no se cruza (RLS).
 *
 *   VT-M01-RF-003 · «mantener identidad única con múltiples membresías»: una
 *   misma persona (una fila `person`, una `vt_identity`) sostiene dos
 *   membresías activas en organizaciones distintas; el selector `/contexts`
 *   las lista separadas y AMBAS operan a la vez sin anularse; los actos de
 *   cada ámbito quedan atribuidos a LA MISMA identidad en la bitácora.
 *
 *   VT-M01-RF-004 · «asignar roles por ámbito»: el rol de la membresía activa
 *   decide qué puede hacer la MISMA identidad en cada organización —con el
 *   contexto de la empresa registra necesidades (y no toca la estructura
 *   interna); con el de la universidad administra unidades (y no registra
 *   necesidades)— y ningún rol de organización administra la plataforma.
 *
 *   VT-M01-RF-005 · «aplicar denegación por defecto»: sin sesión 401
 *   VT_AUTH_REQUIRED; con sesión pero sin membresía 403 VT_CONTEXT_INVALID;
 *   la membresía revocada corta en la petición siguiente con la misma cookie;
 *   rol con membresía activa pero sin política para la acción 403
 *   VT_AUTH_FORBIDDEN —y ningún intento deja fila creada.
 *
 *   VT-M01-RF-006 · «separar permisos institucionales, regionales y de
 *   proyecto»: las tres familias no se contaminan. Institucional:
 *   `unit.manage` (gestor institucional ordena su estructura; la industria
 *   no). Regional: `match.manage` es de la Secretaría Técnica (operador con
 *   gestor_regional, #353) —ni la dueña del desafío ni la universidad ni un
 *   gestor institucional lo ejecutan— y `regional.observe` sólo la abre un
 *   organismo del Estado. De proyecto: los recursos del proyecto (entregables,
 *   miembros, organizaciones ligadas) los administra el contexto de la
 *   organización dueña. Desde la 0128 (D13) la organización ligada como
 *   participante lee el proyecto (200); quien no participa (p. ej. la ST) sigue
 *   en 404 indistinguible. La escritura de entregables sigue denegada a ambos.
 *
 *   VT-M01-RF-009 · «sustituir Operador Regional sin pérdida de continuidad»:
 *   sin motivo escrito no hay sustitución y el saliente sigue en su puesto;
 *   el traspaso pone al sucesor (mismo puesto, mismo rol) ANTES de revocar,
 *   en una transacción; el saliente pierde el acceso en su petición siguiente
 *   y el sucesor opera con su sesión nueva; el acto queda en
 *   `membership_substitution` con motivo y ambos extremos, y en la bitácora
 *   como acto humano.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createHash, randomUUID } from "node:crypto";
import type { RequestContext } from "@vt/contracts";
import { withTx } from "@vt/auth";
import { arrancar, type AplicacionDePrueba, type PersonaPropia } from "./arnes";
import { aislarPlatformAdmin } from "../pruebas/platform-admin-aislado";
import { sustituirOperador } from "../modules/organizations/substitution.service";
import { CARLA_VT_IDENTITY } from "../mocks/mock-corpus";

const MARCA = `o7m01-${Date.now().toString(36)}`;

const hashSid = (sid: string) => createHash("sha256").update(sid, "utf8").digest("hex");

interface Envelope {
  error?: { code?: string; message?: string; correlationId?: string };
}
interface Ficha {
  id: string;
  legalName: string;
  kind: string;
  email?: string | null;
  description?: string | null;
  updatedAt?: string;
}
interface Unidad {
  id: string;
  parentId: string | null;
  name: string;
  depth: number;
  status: string;
}
interface Contexto {
  membershipId: string;
  organizationId: string;
  organizationName: string;
  organizationKind: string;
  role: string;
}
interface Candidato {
  id: string;
  status: string;
  origin: string;
  invitationId: string | null;
}

describe("Aceptación M01 — organizaciones, membresías, permisos y continuidad", () => {
  let api: AplicacionDePrueba;
  /** Empresa A: la industria del fixture (regional, dueña de procesos). */
  let empA: PersonaPropia;
  /** Universidad B: la institución (estructura interna). */
  let uniB: PersonaPropia;
  /** Secretaría Técnica C: el operador regional (matching). */
  let stC: PersonaPropia;
  /** Empresa D: su membresía se revoca para la denegación por defecto. */
  let empD: PersonaPropia;
  /** Operador Regional E: el puesto que se sustituye (VT-M01-RF-009). */
  let opE: PersonaPropia;
  /** La administración de la plataforma (org propia + membresía en empA). */
  let admin: PersonaPropia;
  /** La operadora saliente (persona propia con la membresía del puesto). */
  let saliente: PersonaPropia;
  /** Persona con identidad única y DOS membresías activas (empresa+universidad). */
  const personaMulti = {
    persona: randomUUID(),
    identidad: randomUUID(),
    membEmpA: randomUUID(),
    membUniB: randomUUID(),
    sid: randomUUID(),
  };
  const membAdminEmpA = randomUUID();
  /** Identidades sin puesto: la sucesora y quien ejecuta la sustitución. */
  const sucesora = { persona: randomUUID(), identidad: randomUUID() };
  const ejecutor = { persona: randomUUID(), identidad: randomUUID() };
  /** Identidad autenticada por el IdP sin membresía interna alguna. */
  const SID_SIN_MEMBRESIA = randomUUID();
  /** La membresía que la administración da a la persona multi dentro de empA. */
  const sidMultiEnEmpA = randomUUID();

  let restaurarPlataforma: () => Promise<void>;
  /** Organizaciones creadas por la API de plataforma en la corrida. */
  const orgsCreadasPorApi: string[] = [];
  /** Desafío publicado de empA y capacidad del ecosistema de uniB (RF-006). */
  let desafioPublicado = "";
  let capacidadEcosistema = "";

  beforeAll(async () => {
    api = await arrancar(MARCA);
    empA = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Empresa de los módulos",
      kind: "empresa",
      rol: "representante_empresarial",
      region: "Ñuble",
    });
    uniB = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Universidad de los módulos",
      kind: "universidad",
      rol: "gestor_institucional",
      region: "Ñuble",
    });
    stC = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Secretaría Técnica de los módulos",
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
      nombre: "Operador Regional de los módulos",
      kind: "operador",
      rol: "gestor_regional",
      region: "Ñuble",
    });
    admin = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Administración de plataforma",
      kind: "universidad",
      rol: "gestor_institucional",
    });
    // La administración también tiene una membresía real en empA: es su
    // contexto de trabajo sobre esa organización (sin membresía no hay
    // contexto, CHECK 0004).
    await api.migrador.comoOrg(
      empA.org,
      `INSERT INTO membership (id, vt_identity_id, organization_id, role, status)
       VALUES ($1, $2, $3, 'representante_empresarial', 'active')`,
      [membAdminEmpA, admin.identidad, empA.org],
    );
    await api.acuñarSesion(admin.sid, {
      identityId: admin.identidad,
      displayName: `${MARCA} Administración de plataforma`,
      organizationId: empA.org,
      membershipId: membAdminEmpA,
      role: "representante_empresarial",
    });
    restaurarPlataforma = await aislarPlatformAdmin(api.migrador, [admin.identidad]);

    // Persona multi-membresía: una sola identidad, dos membresías activas.
    await api.migrador.sinTenant(
      `INSERT INTO person (id, full_name) VALUES ($1, $2)`,
      [personaMulti.persona, `${MARCA} Persona de dos ámbitos`],
    );
    await api.migrador.sinTenant(
      `INSERT INTO vt_identity (id, person_id) VALUES ($1, $2)`,
      [personaMulti.identidad, personaMulti.persona],
    );
    await api.migrador.comoOrg(
      empA.org,
      `INSERT INTO membership (id, vt_identity_id, organization_id, role, status)
       VALUES ($1, $2, $3, 'representante_empresarial', 'active')`,
      [personaMulti.membEmpA, personaMulti.identidad, empA.org],
    );
    await api.migrador.comoOrg(
      uniB.org,
      `INSERT INTO membership (id, vt_identity_id, organization_id, role, status)
       VALUES ($1, $2, $3, 'gestor_institucional', 'active')`,
      [personaMulti.membUniB, personaMulti.identidad, uniB.org],
    );
    await api.acuñarSesion(personaMulti.sid, {
      identityId: personaMulti.identidad,
      displayName: `${MARCA} Persona de dos ámbitos`,
      organizationId: uniB.org,
      membershipId: personaMulti.membUniB,
      role: "gestor_institucional",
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
      `INSERT INTO membership (id, vt_identity_id, organization_id, role, status)
       VALUES ($1, $2, $3, 'gestor_regional', 'active')`,
      [saliente.membresia, saliente.identidad, opE.org],
    );
    await api.acuñarSesion(saliente.sid, {
      identityId: saliente.identidad,
      displayName: `${MARCA} Operadora Saliente`,
      organizationId: opE.org,
      membershipId: saliente.membresia,
      role: "gestor_regional",
    });

    // Identidades de la sucesora y de quien ejecuta la sustitución (la
    // administración de plataforma no es una membresía de la organización).
    for (const [persona, identidad, nombre] of [
      [sucesora.persona, sucesora.identidad, "Operadora Sucesora"],
      [ejecutor.persona, ejecutor.identidad, "Quien ejecuta el traspaso"],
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

    // Identidad autenticada por el IdP sin membresía interna alguna.
    await api.acuñarSesion(SID_SIN_MEMBRESIA, {
      identityId: CARLA_VT_IDENTITY,
      displayName: "Carla Muñoz",
    });

    // Cadena del ámbito regional (RF-006): desafío de empA publicado con la
    // admisión de la Secretaría Técnica, y capacidad de uniB abierta al
    // ecosistema —el material sobre el que la ST ejerce `match.manage`.
    const creado = await api.ok<{ id: string; status: string }>(
      await api.enviar("/challenges", empA.sid, {
        title: `${MARCA} desafío del ámbito regional`,
        objective: "El objeto del desafío, descrito con el detalle suficiente.",
        scope: "La región de la empresa que presenta.",
      }),
      201,
    );
    await api.ok(await api.enviar(`/challenges/${creado.id}/actions/submit`, empA.sid));
    await api.ok(
      await api.enviar(`/challenges/${creado.id}/actions/review`, stC.sid, { outcome: "admisible" }),
    );
    const publicado = await api.ok<{ status: string }>(
      await api.enviar(`/challenges/${creado.id}/actions/send-to-matching`, empA.sid),
    );
    expect(publicado.status, "el desafío del fixture quedó publicado").toBe("published");
    desafioPublicado = creado.id;
    capacidadEcosistema = (
      await api.ok<{ id: string }>(
        await api.enviar("/capabilities", uniB.sid, {
          title: `${MARCA} capacidad del ecosistema`,
          subjectType: "organizacion",
          description: "Capacidad instalada de la universidad para colaborar.",
        }),
        201,
      )
    ).id;
    await api.ok(
      await api.enviar(
        `/capabilities/${capacidadEcosistema}/visibility`,
        uniB.sid,
        { visibility: "ecosistema" },
        "PATCH",
      ),
    );
  });

  afterAll(async () => {
    try {
      // Primero se repone platform_admin: las filas referencian a la identidad
      // admin y bloquearían el borrado de más abajo.
      await restaurarPlataforma();
      for (const sid of [
        empA.sid,
        uniB.sid,
        stC.sid,
        empD.sid,
        opE.sid,
        admin.sid,
        saliente.sid,
        personaMulti.sid,
        sidMultiEnEmpA,
        SID_SIN_MEMBRESIA,
      ]) {
        await api.migrador.sinTenant(`DELETE FROM vt_session WHERE sid_hash = $1`, [hashSid(sid)]);
      }
      // Las sesiones rotadas por activaciones de contexto apuntan a membresías.
      await api.migrador.sinTenant(
        `DELETE FROM vt_session WHERE active_membership_id = ANY($1::uuid[])`,
        [
          [
            empA.membresia,
            uniB.membresia,
            stC.membresia,
            empD.membresia,
            opE.membresia,
            admin.membresia,
            saliente.membresia,
            personaMulti.membEmpA,
            personaMulti.membUniB,
            membAdminEmpA,
          ],
        ],
      );
      for (const org of [empA.org, uniB.org, stC.org, empD.org, opE.org, admin.org]) {
        await api.migrador.comoOrg(
          org,
          `DELETE FROM match_candidate WHERE organization_id = $1`,
          [org],
        );
        await api.migrador.comoOrg(org, `DELETE FROM capability WHERE organization_id = $1`, [org]);
        await api.migrador.comoOrg(org, `DELETE FROM challenge WHERE organization_id = $1`, [org]);
        await api.migrador.comoOrg(org, `DELETE FROM unit WHERE organization_id = $1`, [org]);
        await api.migrador.comoOrg(
          org,
          `DELETE FROM deliverable WHERE project_id IN (SELECT id FROM project WHERE organization_id = $1)`,
          [org],
        );
        await api.migrador.comoOrg(
          org,
          `DELETE FROM project_organization WHERE project_id IN (SELECT id FROM project WHERE organization_id = $1)`,
          [org],
        );
        await api.migrador.comoOrg(
          org,
          `DELETE FROM project_member WHERE project_id IN (SELECT id FROM project WHERE organization_id = $1)`,
          [org],
        );
        await api.migrador.comoOrg(org, `DELETE FROM project WHERE organization_id = $1`, [org]);
        await api.migrador.comoOrg(org, `DELETE FROM need WHERE organization_id = $1`, [org]);
        await api.migrador.comoOrg(org, `DELETE FROM field_origin WHERE organization_id = $1`, [org]);
        await api.migrador.comoOrg(
          org,
          `DELETE FROM membership_substitution WHERE organization_id = $1`,
          [org],
        );
        await api.migrador.comoOrg(org, `DELETE FROM audit_event WHERE organization_id = $1`, [org]);
        await api.migrador.comoOrg(org, `DELETE FROM membership WHERE organization_id = $1`, [org]);
      }
      // Las organizaciones creadas por la API de plataforma: su bitácora y su
      // fila —antes que las identidades, porque sus eventos referencian al
      // actor (admin) por clave foránea.
      for (const org of orgsCreadasPorApi) {
        await api.migrador.comoOrg(org, `DELETE FROM audit_event WHERE organization_id = $1`, [org]);
        await api.migrador.sinTenant(`DELETE FROM organization WHERE id = $1`, [org]);
      }
      for (const identidad of [
        empA.identidad,
        uniB.identidad,
        stC.identidad,
        empD.identidad,
        opE.identidad,
        admin.identidad,
        saliente.identidad,
        personaMulti.identidad,
        sucesora.identidad,
        ejecutor.identidad,
      ]) {
        await api.migrador.sinTenant(
          `DELETE FROM auth_event WHERE vt_identity_id = $1`,
          [identidad],
        );
        await api.migrador.sinTenant(`DELETE FROM vt_identity WHERE id = $1`, [identidad]);
      }
      for (const persona of [
        empA.persona,
        uniB.persona,
        stC.persona,
        empD.persona,
        opE.persona,
        admin.persona,
        saliente.persona,
        personaMulti.persona,
        sucesora.persona,
        ejecutor.persona,
      ]) {
        await api.migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [persona]);
      }
      for (const org of [empA.org, uniB.org, stC.org, empD.org, opE.org, admin.org]) {
        await api.migrador.sinTenant(`DELETE FROM organization WHERE id = $1`, [org]);
      }
    } finally {
      await api.cerrar();
    }
  });

  it("VT-M01-RF-001 · crear y mantener organizaciones diferenciadas: alta auditada de plataforma, tipo expuesto en directorio y ficha, catálogo cerrado y mantenimiento que deja rastro (positivo y negativo)", async () => {
    // Crear: el alta la ejecuta la administración de la plataforma y responde
    // con el tipo elegido.
    const creada = await api.ok<{ organizationId: string; organizationName: string; kind: string }>(
      await api.enviar("/admin/organizations", admin.sid, {
        legalName: `${MARCA} Universidad de la corrida`,
        kind: "universidad",
      }),
      201,
    );
    orgsCreadasPorApi.push(creada.organizationId);
    expect(creada.organizationName).toContain(MARCA);
    expect(creada.kind, "el tipo queda dicho en la respuesta del alta").toBe("universidad");

    // El alta quedó auditada con su tipo (el detalle de bitácora lleva ids y
    // códigos, no texto libre —#287).
    const altaAuditada = await api.migrador.comoOrg<{ event_type: string; detail: { kind?: string } }>(
      creada.organizationId,
      `SELECT event_type, detail FROM audit_event
        WHERE organization_id = $1 AND event_type = 'OrganizationCreated'`,
      [creada.organizationId],
    );
    expect(altaAuditada.rows.length, "el alta de la organización quedó en su bitácora").toBe(1);
    expect(altaAuditada.rows[0]!.detail.kind).toBe("universidad");

    // Diferenciadas: el directorio la encuentra y la ficha expone su tipo.
    const directorio = await api.ok<{ id: string; legalName: string }[]>(
      await api.pedir(`/organizations?q=${encodeURIComponent(MARCA)}`, empA.sid),
    );
    const enDirectorio = directorio.find((o) => o.id === creada.organizationId);
    expect(enDirectorio, "la organización nueva está en el directorio del ecosistema").toBeDefined();
    const ficha = await api.ok<Ficha>(
      await api.pedir(`/organizations/${creada.organizationId}`, empA.sid),
    );
    expect(ficha.kind, "la ficha distingue el tipo de cada organización").toBe("universidad");
    expect(ficha.legalName).toContain(MARCA);

    // El catálogo de tipos es cerrado: un tipo inventado no se da de alta.
    const tipoInventado = await api.enviar("/admin/organizations", admin.sid, {
      legalName: `${MARCA} supuesta ONG`,
      kind: "ong",
    });
    expect(tipoInventado.status, "fuera del catálogo de tipos no hay alta").toBe(400);
    expect(((await tipoInventado.json()) as Envelope).error?.code).toBe("VT_VALIDATION_FAILED");

    // Mantener: la administración corrige la ficha de la organización de su
    // contexto (empA) y el cambio queda con su evento.
    const fichaAntes = await api.ok<Ficha>(await api.pedir(`/organizations/${empA.org}`, admin.sid));
    const mantenida = await api.ok<{ organizationId: string; organizationName: string; kind: string }>(
      await api.enviar(
        "/organizations/mine",
        admin.sid,
        { email: `${MARCA}@empresa.example`, description: "La empresa de los módulos de la corrida." },
        "PATCH",
      ),
    );
    expect(mantenida.organizationId).toBe(empA.org);
    const fichaDespues = await api.ok<Ficha>(await api.pedir(`/organizations/${empA.org}`, admin.sid));
    expect(fichaDespues.email).toBe(`${MARCA}@empresa.example`);
    expect(fichaDespues.description).toContain("módulos");
    expect(
      Date.parse(fichaDespues.updatedAt ?? "") >= Date.parse(fichaAntes.updatedAt ?? ""),
      "mantener la ficha mueve su fecha de actualización",
    ).toBe(true);
    const mantenimientoAuditado = await api.migrador.comoOrg<{
      event_type: string;
      detail: { rowCount?: number };
    }>(
      empA.org,
      `SELECT event_type, detail FROM audit_event
        WHERE organization_id = $1 AND event_type = 'OrganizationUpdated'`,
      [empA.org],
    );
    expect(mantenimientoAuditado.rows.length, "el mantenimiento quedó auditado").toBe(1);
    expect(mantenimientoAuditado.rows[0]!.detail.rowCount).toBe(2);

    // Negativos de permiso: el alta y el mantenimiento no son de los roles de
    // organización (#342, L-196: nadie administra ni auto-administra la suya).
    const altaAjena = await api.enviar("/admin/organizations", empA.sid, {
      legalName: `${MARCA} organización colada`,
      kind: "empresa",
    });
    expect(altaAjena.status, "un rol de organización no da de alta organizaciones").toBe(403);
    expect(((await altaAjena.json()) as Envelope).error?.code).toBe("VT_AUTH_FORBIDDEN");
    const mantenerAjena = await api.enviar(
      "/organizations/mine",
      empA.sid,
      { description: "intento de auto-mantenimiento" },
      "PATCH",
    );
    expect(mantenerAjena.status, "la organización no se auto-administra: 403").toBe(403);
    expect(((await mantenerAjena.json()) as Envelope).error?.code).toBe("VT_AUTH_FORBIDDEN");
    const sinEfecto = await api.ok<Ficha>(await api.pedir(`/organizations/${empA.org}`, admin.sid));
    expect(
      sinEfecto.description,
      "el intento ajeno no tocó la ficha",
    ).toContain("módulos de la corrida");
    const colada = await api.migrador.sinTenant<{ n: string }>(
      `SELECT count(*)::text AS n FROM organization WHERE legal_name LIKE $1`,
      [`${MARCA} organización colada%`],
    );
    expect(Number(colada.rows[0]!.n), "el intento ajeno no dejó organización creada").toBe(0);
  });

  it("VT-M01-RF-002 · unidades organizacionales jerárquicas: profundidad calculada y tope de cinco niveles, dependientes que estorban nombradas, bajada de abajo arriba y actos auditados (positivo y negativo)", async () => {
    // La estructura: facultad -> departamento -> laboratorio -> sala ->
    // puesto. La profundidad la calcula la base, no la petición.
    const facultad = await api.ok<Unidad>(
      await api.enviar("/units", uniB.sid, { name: `${MARCA} Facultad de Ingeniería` }),
      201,
    );
    expect(facultad.depth, "la raíz es el nivel uno").toBe(1);
    expect(facultad.parentId, "la raíz no cuelga de nadie").toBeNull();
    let padre = facultad.id;
    const nombres = ["Departamento de Fruticultura", "Laboratorio de Packing", "Sala de Procesos"];
    const profundidades = [2, 3, 4];
    for (let i = 0; i < nombres.length; i++) {
      const hija = await api.ok<Unidad>(
        await api.enviar("/units", uniB.sid, { name: `${MARCA} ${nombres[i]}`, parentId: padre }),
        201,
      );
      expect(hija.depth, `«${nombres[i]}» cuelga de su padre con la profundidad calculada`).toBe(
        profundidades[i],
      );
      padre = hija.id;
    }
    const quinto = await api.ok<Unidad>(
      await api.enviar("/units", uniB.sid, { name: `${MARCA} Puesto de Línea`, parentId: padre }),
      201,
    );
    expect(quinto.depth, "el quinto nivel está admitido").toBe(5);

    // El sexto nivel se niega con su frase: el tope es de la regla, no del SQL.
    const sexto = await api.enviar("/units", uniB.sid, {
      name: `${MARCA} Sexto Nivel Imposible`,
      parentId: quinto.id,
    });
    expect(sexto.status, "la jerarquía admite cinco niveles: el sexto es 409").toBe(409);
    expect(((await sexto.json()) as Envelope).error?.message ?? "").toMatch(/cinco niveles/i);
    const sinSexto = await api.migrador.comoOrg<{ n: string }>(
      uniB.org,
      `SELECT count(*)::text AS n FROM unit WHERE name LIKE $1`,
      [`${MARCA} Sexto Nivel Imposible%`],
    );
    expect(Number(sinSexto.rows[0]!.n), "el sexto nivel no quedó creado").toBe(0);

    // La estructura se lee entera, ordenada por profundidad, con su ámbito.
    const listadas = await api.ok<Unidad[]>(await api.pedir("/units", uniB.sid));
    expect(listadas.length, "las cinco unidades de la corrida se listan").toBe(5);
    expect(listadas.map((u) => u.depth)).toEqual([1, 2, 3, 4, 5]);
    expect(listadas.every((u) => u.status === "active"), "todas nacen activas").toBe(true);

    // Desactivar con dependientes activas: se dice qué ocurre con ellas —no se
    // apaga nada y el error las nombra—.
    const conHijas = await api.enviar(`/units/${facultad.id}/actions/deactivate`, uniB.sid);
    expect(conHijas.status, "no se desactiva una unidad con hijas activas").toBe(409);
    const mensajeHijas = ((await conHijas.json()) as Envelope).error?.message ?? "";
    expect(mensajeHijas).toMatch(/Departamento de Fruticultura/);
    const trasElIntento = await api.ok<Unidad[]>(await api.pedir("/units", uniB.sid));
    expect(
      trasElIntento.find((u) => u.id === facultad.id)!.status,
      "el intento no movió el estado de la facultad",
    ).toBe("active");

    // La bajada de abajo arriba: hoja primero, raíz al final.
    for (const unidad of [quinto, ...(await api.ok<Unidad[]>(await api.pedir("/units", uniB.sid)))
      .filter((u) => u.depth > 1 && u.id !== quinto.id)
      .sort((a, b) => b.depth - a.depth)]) {
      const desactivada = await api.ok<Unidad>(
        await api.enviar(`/units/${unidad.id}/actions/deactivate`, uniB.sid),
      );
      expect(desactivada.status).toBe("inactive");
    }
    const facultadDesactivada = await api.ok<Unidad>(
      await api.enviar(`/units/${facultad.id}/actions/deactivate`, uniB.sid),
    );
    expect(facultadDesactivada.status, "sin hijas activas, la raíz sí se desactiva").toBe("inactive");

    // Los actos quedaron en la bitácora con su profundidad y su bajada.
    const eventos = await api.migrador.comoOrg<{ event_type: string; detail: { depth?: number } }>(
      uniB.org,
      `SELECT event_type, detail FROM audit_event
        WHERE organization_id = $1 AND subject_type = 'unit'`,
      [uniB.org],
    );
    expect(
      eventos.rows.filter((e) => e.event_type === "UnitCreated").length,
      "cada alta de unidad quedó auditada",
    ).toBe(5);
    expect(
      eventos.rows.filter((e) => e.event_type === "UnitDeactivated").length,
      "cada bajada quedó auditada",
    ).toBe(5);
    expect(
      eventos.rows.some((e) => e.event_type === "UnitCreated" && e.detail.depth === 1),
      "el detalle del alta lleva la profundidad",
    ).toBe(true);

    // Negativos: la industria no ordena la estructura interna…
    const ajenaEscritura = await api.enviar("/units", empA.sid, { name: `${MARCA} unidad intrusa` });
    expect(ajenaEscritura.status, "un representante empresarial no crea unidades").toBe(403);
    expect(((await ajenaEscritura.json()) as Envelope).error?.code).toBe("VT_AUTH_FORBIDDEN");
    // …y lo que cuelga de la universidad no se ve desde la empresa (RLS).
    const ajenas = await api.ok<Unidad[]>(await api.pedir("/units", empA.sid));
    expect(ajenas.length, "la estructura de la universidad no se lista desde la empresa").toBe(0);
  });

  it("VT-M01-RF-003 · identidad única con múltiples membresías: una sola persona con dos ámbitos activos simultáneos, selector separado y actos atribuidos a la misma identidad", async () => {
    // La identidad es una sola y las membresías son dos: la persistencia lo
    // dice directamente.
    const filas = await api.migrador.leerEnCadaOrganizacion<{ persona: string; n: string }>(
      `SELECT p.full_name AS persona, count(*)::text AS n
         FROM membership m JOIN vt_identity i ON i.id = m.vt_identity_id
         JOIN person p ON p.id = i.person_id
        WHERE m.organization_id = vt_current_org() AND m.vt_identity_id = $1
        GROUP BY p.full_name`,
      [personaMulti.identidad],
    );
    expect(filas.length, "la identidad vive en las dos organizaciones").toBe(2);
    expect(
      filas.every((f) => f.persona === `${MARCA} Persona de dos ámbitos`),
      "es la MISMA persona en los dos ámbitos",
    ).toBe(true);

    // El selector separa las dos membresías por organización, tipo y rol.
    const contextos = await api.ok<Contexto[]>(await api.pedir("/contexts", personaMulti.sid));
    expect(contextos.length, "el selector lista exactamente las dos membresías activas").toBe(2);
    const deEmpA = contextos.find((c) => c.organizationId === empA.org)!;
    const deUniB = contextos.find((c) => c.organizationId === uniB.org)!;
    expect(deEmpA.role, "el rol del ámbito empresa").toBe("representante_empresarial");
    expect(deEmpA.organizationKind).toBe("empresa");
    expect(deUniB.role, "el rol del ámbito universidad").toBe("gestor_institucional");
    expect(deUniB.organizationKind).toBe("universidad");

    // Ambas son operativas A LA VEZ: con un contexto se registra la necesidad
    // de la empresa…
    await api.acuñarSesion(sidMultiEnEmpA, {
      identityId: personaMulti.identidad,
      displayName: `${MARCA} Persona de dos ámbitos`,
      organizationId: empA.org,
      membershipId: personaMulti.membEmpA,
      role: "representante_empresarial",
    });
    const necesidad = await api.ok<{ id: string }>(
      await api.enviar("/needs", sidMultiEnEmpA, {
        // Calidad en origen: comuna del catálogo (San Carlos) y sector.
        communeCut: "16301", sectorCode: "salud",
        title: `${MARCA} necesidad del ámbito empresa`,
        description: "La misma identidad registra desde su membresía de la empresa.",
      }),
      201,
    );
    // …y con el otro, sin tocarse entre sí, se crea la capacidad de la
    // universidad.
    const capacidad = await api.ok<{ id: string }>(
      await api.enviar("/capabilities", personaMulti.sid, {
        title: `${MARCA} capacidad del ámbito universidad`,
        subjectType: "organizacion",
        description: "La misma identidad crea desde su membresía de la universidad.",
      }),
      201,
    );

    // Coherencia con la auditoría: los dos actos quedaron atribuidos a la
    // MISMA identidad, cada uno en el ámbito que le tocó.
    const eventoNecesidad = await api.migrador.comoOrg<{ actor_identity: string }>(
      empA.org,
      `SELECT actor_identity FROM audit_event
        WHERE subject_type = 'need' AND subject_id = $1 AND event_type = 'NeedCreated'`,
      [necesidad.id],
    );
    expect(eventoNecesidad.rows[0]!.actor_identity, "la necesidad la firmó la identidad única").toBe(
      personaMulti.identidad,
    );
    const eventoCapacidad = await api.migrador.comoOrg<{ actor_identity: string }>(
      uniB.org,
      `SELECT actor_identity FROM audit_event
        WHERE subject_type = 'capability' AND subject_id = $1 AND event_type = 'CapabilityCreated'`,
      [capacidad.id],
    );
    expect(
      eventoCapacidad.rows[0]!.actor_identity,
      "y la capacidad la firmó la misma identidad",
    ).toBe(personaMulti.identidad);
  });

  it("VT-M01-RF-004 · roles por ámbito: la misma identidad puede distinto según el contexto activo, y ningún rol de organización se sale del suyo (matriz por los dos lados)", async () => {
    // Positivo por ámbito: en el contexto de la empresa el rol es
    // representante —registra necesidades…
    await api.ok<{ id: string }>(
      await api.enviar("/needs", sidMultiEnEmpA, {
        // Calidad en origen: comuna del catálogo (San Carlos) y sector.
        communeCut: "16301", sectorCode: "salud",
        title: `${MARCA} necesidad del rol empresarial`,
        description: "El rol de la empresa registra necesidades.",
      }),
      201,
    );
    // …y en el de la universidad el rol es gestor —ordena la estructura…
    const unidad = await api.ok<Unidad>(
      await api.enviar("/units", personaMulti.sid, { name: `${MARCA} Unidad del gestor` }),
      201,
    );
    expect(unidad.depth).toBe(1);

    // Negativo cruzado por ámbito: con el contexto de la universidad, la
    // MISMA identidad NO registra necesidades (el rol del ámbito no lo tiene)…
    const registrarDesdeUniversidad = await api.enviar("/needs", personaMulti.sid, {
      // Calidad en origen: comuna del catálogo (San Carlos) y sector.
      communeCut: "16301", sectorCode: "salud",
      title: `${MARCA} intento de registro desde la universidad`,
      description: "El rol institucional no registra necesidades.",
    });
    expect(registrarDesdeUniversidad.status, "el gestor institucional no registra necesidades").toBe(403);
    expect(((await registrarDesdeUniversidad.json()) as Envelope).error?.code).toBe("VT_AUTH_FORBIDDEN");
    // …y con el de la empresa, NO toca la estructura interna.
    const estructuraDesdeEmpresa = await api.enviar("/units", sidMultiEnEmpA, {
      name: `${MARCA} unidad colada por la empresa`,
    });
    expect(estructuraDesdeEmpresa.status, "el representante empresarial no ordena unidades").toBe(403);

    // La matriz del catálogo, fijada por reglas distintas por acción: la
    // revisión de admisibilidad es del ámbito del operador (#350, concilio del
    // 13-10-2026). Sobre un desafío ENVIADO A REVISAR: quien presentó no decide
    // su admisibilidad (403, la regla va por identidad)…
    const aRevision = await api.ok<{ id: string }>(
      await api.enviar("/challenges", empA.sid, {
        title: `${MARCA} desafío enviado a revisar`,
        objective: "El objetivo del desafío, con el detalle suficiente para revisarlo.",
        scope: "El ámbito territorial del desafío.",
      }),
      201,
    );
    await api.ok(await api.enviar(`/challenges/${aRevision.id}/actions/submit`, empA.sid));
    const revisionDeLaDueña = await api.enviar(`/challenges/${aRevision.id}/actions/review`, empA.sid, {
      outcome: "admisible",
    });
    expect(revisionDeLaDueña.status, "quien presentó no decide su admisibilidad").toBe(403);
    // …y la universidad ni siquiera lo ve para decidirlo: el desafío en revisión
    // sólo se abre a una organización operador (0081) —para ella es el mismo
    // 404 que uno inexistente.
    const revisionDeUniversidad = await api.enviar(
      `/challenges/${aRevision.id}/actions/review`,
      uniB.sid,
      { outcome: "admisible" },
    );
    const revisionDeInexistente = await api.enviar(
      `/challenges/${randomUUID()}/actions/review`,
      uniB.sid,
      { outcome: "admisible" },
    );
    expect(
      revisionDeUniversidad.status,
      "la universidad no decide la admisibilidad: indistinguible de lo inexistente",
    ).toBe(revisionDeInexistente.status);
    expect(revisionDeUniversidad.status).toBe(404);

    // Ningún rol de organización administra la plataforma (el alta de
    // organizaciones quedó en el RF-001: 403 para empA).
    const consola = await api.pedir("/admin/organizations", stC.sid);
    expect(consola.status, "el gestor regional no entra a la consola de plataforma").toBe(403);
    expect(((await consola.json()) as Envelope).error?.code).toBe("VT_AUTH_FORBIDDEN");
  });

  it("VT-M01-RF-005 · denegación por defecto por los cuatro lados: sin sesión 401, sin membresía 403, membresía revocada 403 en la petición siguiente y rol sin política 403 —sin nada creado", async () => {
    // (a) Sin sesión: no hay identidad, no hay acceso.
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
    const colada = await api.migrador.leerEnCadaOrganizacion<{ n: string }>(
      `SELECT count(*)::text AS n FROM need WHERE title LIKE $1`,
      [`${MARCA} necesidad colada%`],
    );
    expect(
      colada.reduce((total, f) => total + Number(f.n), 0),
      "el intento sin membresía no creó nada",
    ).toBe(0);

    // (c) La membresía revocada corta en la PETICIÓN SIGUIENTE con la misma
    // cookie: default deny también aplica a quien lo tenía y lo perdió.
    const antes = await api.ok<unknown[]>(await api.pedir("/needs", empD.sid));
    expect(Array.isArray(antes), "control previo: la sesión operaba").toBe(true);
    await api.migrador.comoOrg(
      empD.org,
      `UPDATE membership SET status = 'revoked' WHERE id = $1`,
      [empD.membresia],
    );
    const trasRevocar = await api.pedir("/needs", empD.sid);
    expect(trasRevocar.status, "revocada, la siguiente petición deniega").toBe(403);
    expect(((await trasRevocar.json()) as Envelope).error?.code).toBe("VT_CONTEXT_INVALID");
    // Se repone para no condicionar el resto de la corrida.
    await api.migrador.comoOrg(
      empD.org,
      `UPDATE membership SET status = 'active' WHERE id = $1`,
      [empD.membresia],
    );

    // (d) Membresía activa pero rol SIN política para la acción: mantener el
    // catálogo de financiamiento es de la Secretaría Técnica, no de la empresa.
    const sinPolitica = await api.enviar("/funding/sources", empA.sid, {
      name: `${MARCA} fuente colada`,
      kind: "estado",
      officialUrl: "https://www.corfo.cl/colada",
      verifiedOn: new Date().toISOString().slice(0, 10),
    });
    expect(sinPolitica.status, "rol sin política válida: 403").toBe(403);
    expect(((await sinPolitica.json()) as Envelope).error?.code).toBe("VT_AUTH_FORBIDDEN");
    const fuenteColada = await api.migrador.sinTenant<{ n: string }>(
      `SELECT count(*)::text AS n FROM funding_source WHERE name LIKE $1`,
      [`${MARCA} fuente colada%`],
    );
    expect(Number(fuenteColada.rows[0]!.n), "y no dejó fila colada").toBe(0);
  });

  it("VT-M01-RF-006 · permisos institucionales, regionales y de proyecto separados: cada familia opera lo suyo y a las demás le es 403 o 404 indistinguible", async () => {
    // INSTITUCIONAL: el gestor institucional ordena la estructura interna de
    // su organización (positivo ya cubierto en RF-002/004); la industria no
    // toca lo institucional de la universidad… ni la Secretaría Técnica lo
    // institucional ajeno: desde su ámbito regional, la estructura de uniB es
    // inexistente.
    const estructuraAjena = await api.ok<Unidad[]>(await api.pedir("/units", stC.sid));
    expect(estructuraAjena.length, "la ST no ve la estructura de la universidad").toBe(0);

    // REGIONAL: el matching lo gestiona la Secretaría Técnica (operador con
    // gestor_regional, #353) sobre el desafío publicado de la empresa…
    const candidato = await api.ok<Candidato>(
      await api.enviar(`/challenges/${desafioPublicado}/candidates`, stC.sid, {
        capabilityId: capacidadEcosistema,
        origin: "manual",
        rationale: "La capacidad declarada cubre el objeto del desafío publicado.",
      }),
      201,
    );
    expect(candidato.status, "la ST propone el candidato").toBe("propuesto");
    // La propuesta quedó auditada con el desafío como sujeto, en la bitácora de
    // quien actuó (la Secretaría Técnica) —el acto regional es suyo.
    const matchingAuditado = await api.migrador.comoOrg<{ event_type: string; subject_id: string }>(
      stC.org,
      `SELECT event_type, subject_id FROM audit_event
        WHERE organization_id = $1 AND subject_type = 'challenge' AND subject_id = $2`,
      [stC.org, desafioPublicado],
    );
    expect(
      matchingAuditado.rows.some((e) => e.event_type === "MatchCandidateProposed"),
      "la propuesta quedó en la bitácora de quien gestiona el matching",
    ).toBe(true);
    // …y ni la dueña del desafío, ni la universidad dueña de la capacidad, ni
    // un gestor institucional gestionan el matching (403, la familia regional
    // no se delega por ser parte del proceso).
    for (const [quien, nombre] of [
      [empA.sid, "la dueña del desafío"],
      [uniB.sid, "la dueña de la capacidad"],
    ] as const) {
      const ajena = await api.enviar(`/challenges/${desafioPublicado}/candidates`, quien, {
        capabilityId: capacidadEcosistema,
        origin: "manual",
        rationale: "Intento de gestionar el matching desde fuera del ámbito regional.",
      });
      expect(ajena.status, `${nombre} no gestiona el matching`).toBe(403);
      expect(((await ajena.json()) as Envelope).error?.code).toBe("VT_AUTH_FORBIDDEN");
    }
    // La observación regional sólo la abre un organismo del Estado: para la
    // empresa y la universidad la vía ni existe (403 en la puerta).
    const observarEmpresa = await api.pedir("/regional-observation/challenges", empA.sid);
    expect(observarEmpresa.status, "la empresa no observa la región").toBe(403);
    const observarUniversidad = await api.pedir("/regional-observation/challenges", uniB.sid);
    expect(observarUniversidad.status, "la universidad tampoco").toBe(403);
    const observarST = await api.pedir("/regional-observation/challenges", stC.sid);
    expect(observarST.status, "y la ST operadora tampoco: no es organismo del Estado").toBe(403);

    // DE PROYECTO: los recursos del proyecto los administra el contexto de la
    // organización dueña. Desde la 0128 (D13) la universidad ligada como
    // colaboradora SÍ lee el proyecto; la ST, que no es participante, sigue
    // en 404 indistinguible. Ninguna de las dos escribe entregables.
    const proyecto = await api.ok<{ id: string; status: string }>(
      await api.enviar("/projects", empA.sid, {
        title: `${MARCA} proyecto de la separación de ámbitos`,
        summary: "El ámbito propio: la empresa administra sus recursos.",
      }),
      201,
    );
    await api.ok(
      await api.enviar(`/projects/${proyecto.id}/deliverables`, empA.sid, {
        title: `${MARCA} entregable del proyecto`,
        description: "El entregable cuelga del proyecto de su ámbito.",
      }),
      201,
    );
    await api.ok(
      await api.enviar(`/projects/${proyecto.id}/organizations`, empA.sid, {
        organizationId: uniB.org,
        role: "colaboradora",
      }),
      201,
    );
    const gestionPropia = await api.ok<{ id: string }[]>(
      await api.pedir(`/projects/${proyecto.id}/organizations`, empA.sid),
    );
    expect(
      gestionPropia.some((o) => o.organizationId === uniB.org),
      "la dueña administra las organizaciones ligadas a su proyecto",
    ).toBe(true);

    // uniB es participante (colaboradora): lectura 200 tras 0128; escritura 404.
    const lecturaUniB = await api.pedir(`/projects/${proyecto.id}`, uniB.sid);
    expect(lecturaUniB.status, "la universidad ligada lee el proyecto compartido (0128)").toBe(200);
    const escrituraUniB = await api.enviar(
      `/projects/${proyecto.id}/deliverables`,
      uniB.sid,
      { title: `${MARCA} entregable colado`, description: "No es de su ámbito." },
    );
    expect(escrituraUniB.status, "la universidad ligada no escribe entregables").toBe(404);

    // stC no es participante: lectura 404 indistinguible de inventado; escritura 404.
    const lecturaStC = await api.pedir(`/projects/${proyecto.id}`, stC.sid);
    const inventadoStC = await api.pedir(`/projects/${randomUUID()}`, stC.sid);
    expect(lecturaStC.status, "para la ST, el proyecto ajeno es indistinguible").toBe(
      inventadoStC.status,
    );
    expect(lecturaStC.status, "la ST no participa: sigue 404").toBe(404);
    const escrituraStC = await api.enviar(
      `/projects/${proyecto.id}/deliverables`,
      stC.sid,
      { title: `${MARCA} entregable colado`, description: "No es de su ámbito." },
    );
    expect(escrituraStC.status, "la Secretaría Técnica no escribe en el proyecto ajeno").toBe(404);
  });

  it("VT-M01-RF-009 · sustituir al Operador Regional sin pérdida de continuidad: sucesor puesto antes de revocar, acceso cortado al instante, sucesor operando y el traspaso quedó escrito con motivo y ambos extremos", async () => {
    // La sesión viva del saliente opera antes del traspaso.
    const antes = await api.ok<unknown[]>(await api.pedir("/needs", saliente.sid));
    expect(Array.isArray(antes), "control previo: el saliente operaba").toBe(true);

    // El lado que debe fallar: sin motivo escrito no hay sustitución y el
    // saliente conserva su puesto.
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

    // El traspaso: sucesor designado primero, revocación después, en la misma
    // transacción.
    const r = await withTx((tx) =>
      sustituirOperador(tx, ctxEjecucion, saliente.membresia, {
        successorIdentityId: sucesora.identidad,
        reason: "La operadora sale a otra institución: traspaso del puesto regional.",
      }),
    );
    expect(String(r.successor.vt_identity_id)).toBe(sucesora.identidad);
    expect(r.successor.role, "el sucesor hereda el rol del puesto").toBe("gestor_regional");
    expect(String(r.outgoing.status), "el saliente queda revocado").toBe("revoked");

    // La revocación es INMEDIATA en la superficie: la cookie viva del saliente
    // deja de dar contexto en la petición siguiente.
    const tras = await api.pedir("/needs", saliente.sid);
    expect(tras.status, "el saliente pierde el acceso de inmediato").toBe(403);
    expect(((await tras.json()) as Envelope).error?.code).toBe("VT_CONTEXT_INVALID");

    // El sucesor ocupa el puesto y opera: su sesión nueva entra sin interrupción.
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

    // Sin pérdida de continuidad, del lado de la historia: los actos del
    // saliente conservan su autoría (la necesidad que creó sigue siendo suya
    // que exista la fila basta con la membresía: la atribución vive en la
    // identidad, no en el puesto).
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
});
