/**
 * ACEPTACIÓN — IAM/Seguridad: default deny, mínimo privilegio, MFA, soporte DV,
 * anti autoasignación, auditoría de privilegios y permisos por ámbito
 * (VT-SEC-IAM-001..006, VT-IAM-RF-006 · P0).
 *
 * Fuente de la obligación: definicion/ ANX-01 + ANX-02 (tests/aceptacion/
 * requisitos.json). Las aserciones se escriben contra el criterio, no contra
 * el código:
 *
 *   VT-SEC-IAM-001 · «default deny a las acciones no expresamente
 *   autorizadas»: sin sesión no hay evaluación posible (401); con sesión pero
 *   sin el permiso específico, la acción se deniega con 403 y frase
 *   accionable — no con un silencio. La otra mitad del requisito (toda ruta
 *   declara su política) la sostiene politicas-cableadas.test.ts.
 *
 *   VT-SEC-IAM-002 · «mínimo privilegio a usuarios, roles y servicios»: cada
 *   rol ejecuta exactamente lo suyo — el representante registra necesidades
 *   pero no exporta ni administra; el gestor institucional estructura y
 *   exporta pero no registra. Lo que no se le concedió expresamente se niega.
 *
 *   VT-SEC-IAM-003 · «exigir MFA para funciones privilegiadas»: xfail
 *   documentado. La exigencia efectiva vive en la política del tenant del
 *   proveedor de identidad (bloqueo A6, decisión humana pendiente); este
 *   repositorio no puede afirmarla ni medirla. Lo que sí se demuestra (la
 *   plataforma no miente sobre el segundo factor) está en
 *   postura-de-seguridad.test.ts y no basta para cerrar el requisito.
 *
 *   VT-SEC-IAM-004 · «acceso de soporte DV excepcional, temporal, justificado
 *   y auditado»: xfail documentado. El modo soporte (act-as) está cerrado a
 *   propósito por decisión del dueño (05-09-2026): de las cinco condiciones de
 *   VT-US-0017 dos no existen en el producto. La función de soporte temporal y
 *   justificado no existe; lo demostrable hoy es que el intento se deniega sin
 *   fuga y que los accesos privilegiados que SÍ existen quedan auditados
 *   (VT-SEC-IAM-006).
 *
 *   VT-SEC-IAM-005 · «impedir autoasignación o elevación arbitraria de
 *   privilegios»: quien administra la plataforma no puede otorgarse membresía
 *   a sí mismo, ni invitarse a su propio correo, ni revocar su propio contexto
 *   activo, ni deshabilitarse a sí mismo; quien no administra la plataforma no
 *   llega a ninguna de esas rutas (403). Todos los intentos se bloquean con
 *   frase y sin efecto.
 *
 *   VT-SEC-IAM-006 · «registrar auditoría suficiente de cambios de roles,
 *   permisos, membresías y accesos privilegiados»: dar, revocar y reactivar
 *   una membresía dejan cada uno su evento persistente con el sujeto, el actor
 *   y el detalle mínimo (ids y códigos); un tenant ajeno no ve esos eventos
 *   (RLS); el historial de un objeto del propio tenant es consultable por API
 *   por quien tiene contexto en él.
 *
 *   VT-IAM-RF-006 · «los permisos se aplican por ámbitos Global, Ecosistema,
 *   Organización, Unidad, Proyecto u Objeto»: se demuestran los ámbitos
 *   Global (consola de plataforma), Organización (RLS del inquilino), Unidad
 *   (estructura interna), Proyecto y Objeto (los hijos viven del objeto que
 *   los cobija). El ámbito Ecosistema no existe aún como entidad (brecha B-01
 *   declarada: `ecosystemId` siempre null); se asienta la discrepancia.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createHash, randomUUID } from "node:crypto";
import { arrancar, type AplicacionDePrueba, type PersonaPropia } from "./arnes";
import { aislarPlatformAdmin } from "../pruebas/platform-admin-aislado";

const MARCA = `iam2sec-${Date.now().toString(36)}`;

interface Envelope {
  error?: { code?: string; message?: string; correlationId?: string };
}
interface Membresia {
  membershipId: string;
  status: string;
  role: string;
}

const hashSid = (sid: string) => createHash("sha256").update(sid, "utf8").digest("hex");

describe("Aceptación IAM/Seguridad — VT-SEC-IAM-001..006 · VT-IAM-RF-006", () => {
  let api: AplicacionDePrueba;
  let empA: PersonaPropia;
  let uniB: PersonaPropia;
  let operC: PersonaPropia;
  let empD: PersonaPropia;
  /** Quien administra la plataforma: org propia + membresía en empA. */
  let admin: PersonaPropia;
  const membAdminEmpA = randomUUID();
  let restaurarPlataforma: () => Promise<void>;
  /** La membresía que la plataforma da a D dentro de empA. */
  let membresiaDeD = "";
  let necesidadDeA = "";
  let unidadDeB = "";
  let proyectoDeB = "";

  beforeAll(async () => {
    api = await arrancar(MARCA);
    empA = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Empresa A",
      kind: "empresa",
      rol: "representante_empresarial",
    });
    uniB = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Universidad B",
      kind: "universidad",
      rol: "gestor_institucional",
    });
    operC = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Secretaría C",
      kind: "operador",
      rol: "gestor_regional",
    });
    empD = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Empresa D",
      kind: "empresa",
      rol: "representante_empresarial",
    });
    admin = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Administración",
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
      displayName: `${MARCA} Administración`,
      organizationId: empA.org,
      membershipId: membAdminEmpA,
      role: "representante_empresarial",
    });
    // Un correo propio de la administración: hace falta para intentar la
    // auto-invitación (la regla compara contra los correos de la identidad).
    await api.migrador.sinTenant(
      `INSERT INTO authentication_identity (vt_identity_id, provider, subject, email, email_verified)
       VALUES ($1, 'auth0', $2, $3, true)`,
      [admin.identidad, `${MARCA}-admin-sub`, `${MARCA}@prueba.example`],
    );
    restaurarPlataforma = await aislarPlatformAdmin(api.migrador, [admin.identidad]);
  });

  afterAll(async () => {
    const sids = [empA.sid, uniB.sid, operC.sid, empD.sid, admin.sid];
    try {
      // Primero se repone platform_admin: la fila de la identidad admin
      // referencia a su vt_identity y bloquearía el borrado de más abajo.
      await restaurarPlataforma();
      for (const sid of sids) {
        await api.migrador.sinTenant(`DELETE FROM vt_session WHERE sid_hash = $1`, [hashSid(sid)]);
      }
      for (const p of [empA, uniB, operC, empD, admin]) {
        await api.migrador.comoOrg(p.org, `DELETE FROM file_asset WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM need WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM project WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(
          p.org,
          `DELETE FROM unit WHERE organization_id = $1`,
          [p.org],
        );
        await api.migrador.comoOrg(p.org, `DELETE FROM field_origin WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoIdentidad(
          p.identidad,
          `DELETE FROM privacy_request WHERE vt_identity_id = $1`,
          [p.identidad],
        );
        await api.migrador.comoOrg(p.org, `DELETE FROM audit_event WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM membership WHERE organization_id = $1`, [p.org]);
        await api.migrador.sinTenant(`DELETE FROM authentication_identity WHERE vt_identity_id = $1`, [
          p.identidad,
        ]);
        await api.migrador.sinTenant(`DELETE FROM vt_identity WHERE id = $1`, [p.identidad]);
        await api.migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [p.persona]);
        await api.migrador.sinTenant(`DELETE FROM organization WHERE id = $1`, [p.org]);
      }
      await api.migrador.sinTenant(
        `DELETE FROM vt_session WHERE active_membership_id = ANY($1::uuid[])`,
        [[empA.membresia, uniB.membresia, operC.membresia, empD.membresia, admin.membresia, membAdminEmpA]],
      );
      await api.migrador.sinTenant(
        `DELETE FROM auth_event WHERE vt_identity_id = ANY($1::uuid[])`,
        [[empA.identidad, uniB.identidad, operC.identidad, empD.identidad, admin.identidad]],
      );
    } finally {
      await api.cerrar();
    }
  });

  it("VT-SEC-IAM-001 · sin sesión no hay evaluación posible: 401 VT_AUTH_REQUIRED (negativo)", async () => {
    const res = await fetch(`${api.baseUrl}/api/v1/needs`);
    expect(res.status, "una petición anónima a dominio se deniega por defecto").toBe(401);
    const cuerpo = (await res.json()) as Envelope;
    expect(cuerpo.error?.code).toBe("VT_AUTH_REQUIRED");
    expect(cuerpo.error?.message?.length ?? 0, "el 401 dice qué pasó y qué hacer").toBeGreaterThan(10);
  });

  it("VT-SEC-IAM-001 · con sesión pero sin el permiso específico, la acción se deniega con frase (negativo + positivo)", async () => {
    // Negativo: sesión válida, acción no expresamente autorizada para el rol.
    const denegada = await api.enviar("/units", empA.sid, { name: `${MARCA} unidad intrusa` });
    expect(denegada.status, "un representante empresarial no administra la estructura").toBe(403);
    const cuerpo = (await denegada.json()) as Envelope;
    expect(cuerpo.error?.code).toBe("VT_AUTH_FORBIDDEN");
    expect(cuerpo.error?.message?.length ?? 0, "el 403 es accionable, no un silencio").toBeGreaterThan(10);

    // Negativo de plataforma: la consola cruzada no es de un rol de organización.
    const consola = await api.pedir("/admin/organizations", uniB.sid);
    expect(consola.status, "un gestor institucional no entra a la consola de plataforma").toBe(403);

    // Positivo: el mismo tipo de acción, con el rol que sí la tiene, entra.
    await api.ok<{ id: string }>(
      await api.enviar("/units", uniB.sid, { name: `${MARCA} unidad autorizada` }),
      201,
    );
  });

  it("VT-SEC-IAM-002 · mínimo privilegio: cada rol ejecuta exactamente lo suyo (matriz positiva y negativa)", async () => {
    // Representante empresarial: registrar necesidades SÍ…
    await api.ok<{ id: string }>(
      await api.enviar("/needs", empA.sid, {
        // Calidad en origen: comuna del catálogo (San Carlos) y sector.
        communeCut: "16301", sectorCode: "salud",
        title: `${MARCA} matriz de privilegios`,
        description: "Lo suyo: registrar la necesidad de la empresa.",
      }),
      201,
    );
    // …exportar el catálogo completo NO…
    const exportar = await api.pedir("/exports/needs.csv", empA.sid);
    expect(exportar.status, "exportar el catálogo entero no es de la industria").toBe(403);
    expect(((await exportar.json()) as Envelope).error?.code).toBe("VT_AUTH_FORBIDDEN");
    // …ni leer quiénes integran la organización.
    const lista = await api.pedir("/admin/memberships", empA.sid);
    expect(lista.status, "la lista de integrantes no se abre a un representante").toBe(403);

    // Gestor institucional: exportar SÍ…
    const exportarGestor = await api.pedir("/exports/needs.csv", uniB.sid);
    expect(exportarGestor.status, "el gestor institucional sí exporta").toBe(200);
    // …registrar necesidades NO…
    const registrar = await api.enviar("/needs", uniB.sid, {
      // Calidad en origen: comuna del catálogo (San Carlos) y sector.
      communeCut: "16301", sectorCode: "salud",
      title: `${MARCA} intento de registro del gestor`,
      description: "Estructurar no es registrar.",
    });
    expect(registrar.status, "el gestor institucional no registra necesidades").toBe(403);
    // …y la consola de plataforma tampoco.
    const consola = await api.pedir("/admin/organizations", uniB.sid);
    expect(consola.status, "el gestor no administra la plataforma").toBe(403);
  });

  it.skip("VT-SEC-IAM-003 · exigir MFA para funciones privilegiadas y administrativas críticas (xfail #348 · bloqueo A6: la política MFA vive en el tenant del IdP)", () => {
    // La exigencia efectiva del segundo factor se configura en el proveedor de
    // identidad (tenant con Google como conexión social, ADR-069); es el
    // bloqueo A6 y una decisión humana pendiente que este repositorio no puede
    // tomar ni medir. La evidencia ejecutable de hoy es negativa y parcial: la
    // plataforma no afirma que haya MFA (postura-de-seguridad.test.ts fija que
    // /admin/security responde «no se puede comprobar»), lo cual evita la
    // mentira pero no cierra la obligación. Cuando exista el tenant, esta
    // prueba medirá: login de una cuenta privilegiada SIN segundo factor →
    // denegado; con segundo factor → acceso a /admin/* concedido.
    expect.unreachable(
      "Pendiente del tenant del IdP (A6): una cuenta privilegiada sin segundo factor debe quedar fuera de /admin/*",
    );
  });

  it.skip("VT-SEC-IAM-004 · acceso de soporte DV excepcional, temporal, justificado y auditado (xfail #348 · el modo soporte no existe)", () => {
    // VT-US-0017 exige cinco condiciones para el acceso de soporte (aprobación
    // de un segundo responsable, temporalidad, justificación, notificación a
    // la organización afectada, bitácora). Dos no existen en el producto y la
    // decisión del dueño (05-09-2026) fue cerrar act-as en vez de abrirlo a
    // medias. Sin la función no hay nada que pueda demostrarse «excepcional,
    // temporal y justificado» de forma reproducible; la condición de
    // auditabilidad de los accesos privilegiados que SÍ existen la mide
    // VT-SEC-IAM-006 en este mismo fichero.
    expect.unreachable(
      "Pendiente: función de soporte temporal y justificado (VT-US-0017, 2/5 condiciones sin existir)",
    );
  });

  it("VT-SEC-IAM-004 · lo demostrable hoy: el modo soporte no existe y el intento se deniega sin fuga", async () => {
    // Ni siquiera quien administra la plataforma puede entrar «como» otra
    // organización: 403 con la frase que dice por qué.
    const actAs = await api.enviar(`/admin/organizations/${uniB.org}/actions/act-as`, admin.sid);
    expect(actAs.status, "act-as se deniega aunque quien pide administre la plataforma").toBe(403);
    const cuerpo = (await actAs.json()) as Envelope;
    expect(cuerpo.error?.code).toBe("VT_AUTH_FORBIDDEN");
    expect(cuerpo.error?.message ?? "", "la negativa explica el camino legítimo").toMatch(/soporte/i);
    // Sin fuga: el cuerpo no delata nada de la organización apuntada.
    expect(JSON.stringify(cuerpo)).not.toContain(uniB.org);
  });

  it("VT-SEC-IAM-005 · la administración no puede autoasignarse membresía ni invitarse (negativo)", async () => {
    // Auto-concesión directa: 409 con su frase.
    const auto = await api.enviar("/admin/memberships", admin.sid, {
      vtIdentityId: admin.identidad,
      role: "representante_empresarial",
    });
    expect(auto.status, "otorgarse una membresía a uno mismo se bloquea").toBe(409);
    const autoCuerpo = (await auto.json()) as Envelope;
    expect(autoCuerpo.error?.code).toBe("VT_CONFLICT");
    expect(autoCuerpo.error?.message ?? "", "el 409 dice qué pasó y a quién pedírselo").toMatch(/ti mismo/i);

    // Auto-invitación por correo propio: la puerta de al lado da el mismo 409.
    const invitacion = await api.enviar("/admin/memberships/invitations", admin.sid, {
      email: `${MARCA}@prueba.example`,
      role: "representante_empresarial",
    });
    expect(invitacion.status, "invitarse a uno mismo se bloquea igual").toBe(409);
    expect(((await invitacion.json()) as Envelope).error?.code).toBe("VT_CONFLICT");

    // Auto-revocación del propio contexto activo: 409.
    const autoRevoca = await api.enviar(`/admin/memberships/${membAdminEmpA}/actions/revoke`, admin.sid);
    expect(autoRevoca.status, "revocar el propio contexto activo se bloquea").toBe(409);

    // Auto-deshabilitación: 409.
    const autoDeshabilita = await api.enviar(`/admin/persons/${admin.persona}/actions/deactivate`, admin.sid);
    expect(autoDeshabilita.status, "deshabilitarse a uno mismo se bloquea").toBe(409);

    // Sin efectos colaterales: la membresía del admin sigue activa y no hay
    // invitación colgada.
    const membresia = await api.migrador.comoOrg<{ status: string }>(
      empA.org,
      `SELECT status FROM membership WHERE id = $1`,
      [membAdminEmpA],
    );
    expect(membresia.rows[0]!.status, "la membresía propia sigue activa tras los intentos").toBe("active");
    const pendientes = await api.migrador.comoOrg<{ n: string }>(
      empA.org,
      `SELECT count(*)::text AS n FROM membership_pendiente WHERE organization_id = $1`,
      [empA.org],
    );
    expect(Number(pendientes.rows[0]!.n), "ningún intento dejó una invitación viva").toBe(0);
  });

  it("VT-SEC-IAM-005 · un rol de organización no puede elevarse: administrar membresías u organizaciones es sólo de plataforma (negativo)", async () => {
    const dar = await api.enviar("/admin/memberships", uniB.sid, {
      vtIdentityId: empD.identidad,
      role: "gestor_institucional",
    });
    expect(dar.status, "un gestor no da membresías").toBe(403);
    expect(((await dar.json()) as Envelope).error?.code).toBe("VT_AUTH_FORBIDDEN");

    const altaOrg = await api.enviar("/admin/organizations", uniB.sid, {
      legalName: `${MARCA} organización intrusa`,
      kind: "universidad",
    });
    expect(altaOrg.status, "un gestor no da de alta organizaciones").toBe(403);

    const invitar = await api.enviar("/admin/memberships/invitations", uniB.sid, {
      email: `${MARCA}-victima@prueba.example`,
      role: "gestor_institucional",
    });
    expect(invitar.status, "un gestor no invita").toBe(403);

    // La base no cambió: en la organización del gestor no hay membresías
    // nuevas ni invitaciones.
    const audit = await api.migrador.comoOrg<{ n: string }>(
      uniB.org,
      `SELECT count(*)::text AS n FROM audit_event
        WHERE event_type IN ('MembershipCreated','MembershipInvited')`,
    );
    expect(Number(audit.rows[0]!.n), "ningún intento de elevación dejó rastro de cambio").toBe(0);
  });

  it("VT-SEC-IAM-006 · dar, revocar y reactivar una membresía deja cada acto en la bitácora, persistente y con sujeto (positivo)", async () => {
    // Dar: la plataforma coloca a D en empA.
    const asignada = await api.ok<{
      membershipId: string;
      resultado: string;
    }>(
      await api.enviar(`/admin/persons/${empD.persona}/actions/assign-organization`, admin.sid, {
        organizationId: empA.org,
        role: "representante_empresarial",
      }),
    );
    expect(asignada.resultado).toBe("creada");
    membresiaDeD = asignada.membershipId;

    // Revocar y reactivar con la administración en contexto empA.
    const revocada = await api.ok<Membresia>(
      await api.enviar(`/admin/memberships/${membresiaDeD}/actions/revoke`, admin.sid),
    );
    expect(revocada.status).toBe("revoked");
    const reactivada = await api.ok<Membresia>(
      await api.enviar(`/admin/memberships/${membresiaDeD}/actions/reactivate`, admin.sid),
    );
    expect(reactivada.status).toBe("active");

    // Los TRES actos quedan en la bitácora de la organización AFECTADA, con el
    // sujeto (la membresía), el actor y el detalle mínimo.
    const eventos = await api.migrador.comoOrg<{
      event_type: string;
      subject_id: string;
      actor_identity: string;
      detail: Record<string, unknown>;
    }>(
      empA.org,
      `SELECT event_type, subject_id, actor_identity, detail FROM audit_event
        WHERE subject_type = 'membership' AND subject_id = $1
        ORDER BY id`,
      [membresiaDeD],
    );
    const tipos = eventos.rows.map((e) => e.event_type);
    expect(tipos, "los tres cambios de acceso quedan registrados en orden").toEqual([
      "MembershipCreated",
      "MembershipRevoked",
      "MembershipReactivated",
    ]);
    for (const fila of eventos.rows) {
      expect(fila.subject_id, "cada evento nombra su sujeto").toBe(membresiaDeD);
      expect(fila.actor_identity, "cada evento nombra a quien lo hizo").toBe(admin.identidad);
    }
    expect(eventos.rows[0]!.detail.targetIdentityId, "el alta registra a quién recibió el acceso").toBe(
      empD.identidad,
    );
    expect(eventos.rows[0]!.detail.origin, "el acceso privilegiado declara su vía").toBe(
      "platform.assign-organization",
    );
  });

  it("VT-SEC-IAM-006 · la bitácora de privilegios es consultable por quien tiene ámbito y ajena para el resto (positivo + negativo)", async () => {
    // Consulta cruzada de la plataforma: la membresía de D aparece en la
    // auditoría global de membresías (respuesta paginada: {data, meta}).
    const auditoria = await api.ok<{
      data: Array<{ membershipId: string; organizationId: string }>;
      meta: { total: number };
    }>(await api.pedir("/admin/memberships/audit", admin.sid));
    expect(
      auditoria.data.some((m) => m.membershipId === membresiaDeD && m.organizationId === empA.org),
      "la consola de plataforma ve la membresía administrada",
    ).toBe(true);

    // Negativo: el tenant ajeno no ve los eventos de la organización de A
    // (RLS: cero filas, no una lista vacía amable).
    const ajena = await api.migrador.comoOrg<{ n: string }>(
      uniB.org,
      `SELECT count(*)::text AS n FROM audit_event
        WHERE subject_type = 'membership' AND subject_id = $1`,
      [membresiaDeD],
    );
    expect(Number(ajena.rows[0]!.n), "la bitácora de privilegios de A no se filtra a B").toBe(0);
  });

  it("VT-IAM-RF-006 · los permisos se aplican por ámbito: Global, Organización, Unidad, Proyecto y Objeto (Ecosistema pendiente, B-01)", async () => {
    // GLOBAL: la consola de plataforma cruza organizaciones…
    const consola = await api.ok<Array<{ organizationId: string }>>(
      await api.pedir("/admin/organizations", admin.sid),
    );
    expect(
      consola.some((o) => o.organizationId === empA.org) && consola.some((o) => o.organizationId === uniB.org),
      "el ámbito global lista organizaciones de tenants distintos",
    ).toBe(true);
    // …y el mismo endpoint fuera de plataforma se cierra (default deny global).
    expect((await api.pedir("/admin/organizations", empA.sid)).status, "lo global no es de cualquiera").toBe(403);

    // ORGANIZACIÓN: la necesidad de A es suya y sólo suya.
    const creada = await api.ok<{ id: string }>(
      await api.enviar("/needs", empA.sid, {
        // Calidad en origen: comuna del catálogo (San Carlos) y sector.
        communeCut: "16301", sectorCode: "salud",
        title: `${MARCA} ámbito organizacional`,
        description: "Un objeto, un ámbito: la organización del contexto.",
      }),
      201,
    );
    necesidadDeA = creada.id;
    expect((await api.pedir(`/needs/${necesidadDeA}`, empA.sid)).status, "el dueño lee lo suyo").toBe(200);
    expect(
      (await api.pedir(`/needs/${necesidadDeA}`, uniB.sid)).status,
      "otra organización no ve la necesidad ajena",
    ).toBe(404);

    // UNIDAD: la estructura interna nace en el ámbito de su organización.
    const unidad = await api.ok<{ id: string }>(
      await api.enviar("/units", uniB.sid, { name: `${MARCA} unidad de ámbito` }),
      201,
    );
    unidadDeB = unidad.id;
    const filaUnidad = await api.migrador.comoOrg<{ organization_id: string }>(
      uniB.org,
      `SELECT organization_id FROM unit WHERE id = $1`,
      [unidadDeB],
    );
    expect(filaUnidad.rows[0]!.organization_id, "la unidad queda en el ámbito de su organización").toBe(uniB.org);

    // PROYECTO: igualmente acotado a su organización.
    const proyecto = await api.ok<{ id: string }>(
      await api.enviar("/projects", uniB.sid, { title: `${MARCA} proyecto de ámbito` }),
      201,
    );
    proyectoDeB = proyecto.id;
    expect((await api.pedir(`/projects/${proyectoDeB}`, uniB.sid)).status, "la dueña ve su proyecto").toBe(200);
    expect(
      (await api.pedir(`/projects/${proyectoDeB}`, empA.sid)).status,
      "otra organización no ve el proyecto ajeno",
    ).toBe(404);

    // OBJETO: los documentos cuelgan del objeto que los cobija; sin el objeto
    // ajeno no hay lista que leer.
    await api.ok<{ id: string }>(
      await api.enviar(`/needs/${necesidadDeA}/documents`, empA.sid, {
        fileName: `${MARCA}-ambito.txt`,
        mimeType: "text/plain",
        contentBase64: Buffer.from("Documento del objeto de prueba.", "utf8").toString("base64"),
      }),
      201,
    );
    expect(
      (await api.pedir(`/needs/${necesidadDeA}/documents`, uniB.sid)).status,
      "los hijos del objeto ajeno tampoco se abren",
    ).toBe(404);

    // ECOSISTEMA: ámbito declarado en la obligación pero SIN entidad detrás:
    // el selector de contextos lo devuelve siempre null (brecha B-01). Se
    // asienta aquí como discrepancia conocida, no se finge.
    const contextos = await api.ok<Array<{ ecosystemId: string | null }>>(await api.pedir("/contexts", uniB.sid));
    expect(contextos.every((c) => c.ecosystemId === null), "hoy ningún contexto tiene ecosistema (B-01)").toBe(true);
  });
});
