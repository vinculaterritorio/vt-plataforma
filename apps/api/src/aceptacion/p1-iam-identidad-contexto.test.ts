/**
 * ACEPTACIÓN — IAM/Seguridad (ola 8, P1): ciclo de vida y vigencia temporal de
 * las membresías, acumulación compatible de múltiples roles, designación del
 * Operador Regional (temporal, reemplazable, acotada), expiración/revocación de
 * invitaciones y accesos temporales, y recálculo de permisos efectivos al
 * cambiar el contexto activo
 * (VT-IAM-RF-003/004/008/009/011 · P1).
 *
 * Fuente de la obligación: definicion/ ANX-01 + ANX-02 (tests/aceptacion/
 * requisitos.json). Las aserciones se escriben contra el criterio, no contra el
 * código.
 *
 *   VT-IAM-RF-003 · «ciclo de vida y vigencia temporal explícitos»: la
 *   membresía lleva status (active/suspended/revoked), valid_from y valid_until
 *   en el modelo; la vista active_membership es la única que habilita contexto
 *   (suspendida o vencida → VT_CONTEXT_INVALID en la petición siguiente); el
 *   ciclo completo activo → revocado → reactivado se ejecuta por la API de
 *   administración y cada transición queda en la bitácora.
 *
 *   VT-IAM-RF-004 · «múltiples roles cuando sean compatibles»: una misma
 *   identidad sostiene dos membresías activas con roles distintos en dos
 *   organizaciones y AMBAS operan a la vez; el límite de la compatibilidad es
 *   el UNIQUE (identidad, organización, rol): una segunda membresía activa del
 *   mismo rol en la misma organización es 409, y un rol que no corresponde al
 *   tipo de organización se rechaza (#333).
 *
 *   VT-IAM-RF-008 · «designación del Operador Regional temporal, reemplazable y
 *   acotada»: la designación es una membresía con vigencia (valid_from); el
 *   reemplazo pone al sucesor ANTES de revocar al saliente en una sola
 *   transacción y queda escrito en membership_substitution con motivo; el
 *   saliente pierde el acceso en su petición siguiente y la sucesora opera con
 *   su sesión nueva; el puesto es de SU organización —otra organización operador
 *   no toca las membresías ajenas (404 indistinguible)—.
 *
 *   VT-IAM-RF-009 · «invitaciones y accesos temporales deben poder expirar o
 *   revocarse»: la invitación por correo se crea con rol auditado, no admite
 *   duplicada viva (409) y se retira antes de usarse (DELETE) con su evento; la
 *   sesión declara sus dos caducidades (idle y absoluta) y el cierre voluntario
 *   revoca la fila en el servidor conservando el motivo —la fila no se borra—.
 *
 *   VT-IAM-RF-011 · «el cambio de contexto activo recalcula y muestra los
 *   permisos efectivos»: activar un contexto revalida la membresía contra la
 *   base, responde con el rol y tipo efectivos, ROTA el identificador de sesión
 *   (el sid anterior queda inútil), deja la evidencia en auth_event y
 *   audit_event, y los permisos efectivos cambian con el rol: lo que el rol
 *   nuevo no puede, se deniega; activar la membresía de otra identidad es 403
 *   VT_CONTEXT_INVALID indistinguible de «no existe para ti».
 *
 * Bloqueados en esta familia (act-as / CR-VT-0001, misma causa que los P0
 * VT-SEC-IAM-004/VT-SEC-ADM-001 ya justificados): VT-IAM-RF-007, VT-M01-RF-008
 * y VT-SEC-IAM-007 — ver tests/aceptacion/bloqueados.json (#348,
 * gobernanza/DECISIONES_PENDIENTES_2026-09-05.md §7).
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createHash, randomUUID } from "node:crypto";
import type { RequestContext } from "@vt/contracts";
import { withTx } from "@vt/auth";
import { arrancar, type AplicacionDePrueba, type PersonaPropia } from "./arnes";
import { aislarPlatformAdmin } from "../pruebas/platform-admin-aislado";
import { sustituirOperador } from "../modules/organizations/substitution.service";

const MARCA = `o8iam-${Date.now().toString(36)}`;

const hashSid = (sid: string) => createHash("sha256").update(sid, "utf8").digest("hex");

interface Envelope {
  error?: { code?: string; message?: string; correlationId?: string };
}
interface Invitacion {
  id: string;
  email: string;
  role: string;
  creadaEn: string;
}

/** El sid nuevo que trae la cabecera set-cookie tras activar un contexto. */
const sidDeSetCookie = (res: Response): string => {
  const cruda = res.headers.get("set-cookie") ?? "";
  const coincide = /vt_sid=([a-f0-9-]+)/i.exec(cruda);
  if (!coincide) throw new Error(`La activación no devolvió cookie de sesión: ${cruda}`);
  return coincide[1]!;
};

describe("Aceptación IAM — vigencia de membresías, roles compatibles, operador regional, invitaciones y contexto activo", () => {
  let api: AplicacionDePrueba;
  let empA: PersonaPropia;
  let uniB: PersonaPropia;
  let opE: PersonaPropia;
  let stC: PersonaPropia;
  /** Empresa cuya membresía se suspende/revoca/reactiva (VT-IAM-RF-003). */
  let empF: PersonaPropia;
  /** La administración de plataforma (org propia + membresía en empA). */
  let admin: PersonaPropia;
  /** Operadora saliente del puesto regional (VT-IAM-RF-008). */
  let saliente: PersonaPropia;

  /** Identidad única con dos membresías activas de roles distintos. */
  const multi = {
    persona: randomUUID(),
    identidad: randomUUID(),
    membEmpA: randomUUID(),
    membUniB: randomUUID(),
  };
  /** Identidad cuya única membresía está VENCIDA (valid_until en el pasado). */
  const vencida = {
    persona: randomUUID(),
    identidad: randomUUID(),
    membresia: randomUUID(),
  };
  const sucesora = { persona: randomUUID(), identidad: randomUUID() };
  const ejecutor = { persona: randomUUID(), identidad: randomUUID() };
  const membAdminEmpA = randomUUID();
  /** La administración también tiene contexto en empF: administra SU ámbito. */
  const membAdminEmpF = randomUUID();
  const sidAdminEmpF = randomUUID();

  let restaurarPlataforma: () => Promise<void>;

  beforeAll(async () => {
    api = await arrancar(MARCA);
    empA = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Empresa del arnés IAM",
      kind: "empresa",
      rol: "representante_empresarial",
      region: "Ñuble",
    });
    uniB = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Universidad del arnés IAM",
      kind: "universidad",
      rol: "gestor_institucional",
      region: "Ñuble",
    });
    opE = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Operador Regional del arnés",
      kind: "operador",
      rol: "gestor_regional",
      region: "Ñuble",
    });
    stC = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Secretaría Técnica del arnés",
      kind: "operador",
      rol: "gestor_regional",
      region: "Ñuble",
    });
    empF = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Empresa del ciclo de vida",
      kind: "empresa",
      rol: "representante_empresarial",
    });
    admin = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Administración de plataforma",
      kind: "universidad",
      rol: "gestor_institucional",
    });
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
    // La administración trabaja con contexto en empF también (siempre su ámbito).
    await api.migrador.comoOrg(
      empF.org,
      `INSERT INTO membership (id, vt_identity_id, organization_id, role, status)
       VALUES ($1, $2, $3, 'representante_empresarial', 'active')`,
      [membAdminEmpF, admin.identidad, empF.org],
    );
    await api.acuñarSesion(sidAdminEmpF, {
      identityId: admin.identidad,
      displayName: `${MARCA} Administración de plataforma`,
      organizationId: empF.org,
      membershipId: membAdminEmpF,
      role: "representante_empresarial",
    });

    // Identidad única con DOS membresías activas de roles compatibles.
    await api.migrador.sinTenant(`INSERT INTO person (id, full_name) VALUES ($1, $2)`, [
      multi.persona,
      `${MARCA} Persona de dos roles`,
    ]);
    await api.migrador.sinTenant(`INSERT INTO vt_identity (id, person_id) VALUES ($1, $2)`, [
      multi.identidad,
      multi.persona,
    ]);
    await api.migrador.comoOrg(
      empA.org,
      `INSERT INTO membership (id, vt_identity_id, organization_id, role, status)
       VALUES ($1, $2, $3, 'representante_empresarial', 'active')`,
      [multi.membEmpA, multi.identidad, empA.org],
    );
    await api.migrador.comoOrg(
      uniB.org,
      `INSERT INTO membership (id, vt_identity_id, organization_id, role, status)
       VALUES ($1, $2, $3, 'gestor_institucional', 'active')`,
      [multi.membUniB, multi.identidad, uniB.org],
    );

    // Identidad cuya membresía VENCIÓ ayer: la vigencia temporal es del modelo.
    await api.migrador.sinTenant(`INSERT INTO person (id, full_name) VALUES ($1, $2)`, [
      vencida.persona,
      `${MARCA} Persona con membresía vencida`,
    ]);
    await api.migrador.sinTenant(`INSERT INTO vt_identity (id, person_id) VALUES ($1, $2)`, [
      vencida.identidad,
      vencida.persona,
    ]);
    await api.migrador.comoOrg(
      empA.org,
      `INSERT INTO membership (id, vt_identity_id, organization_id, role, status, valid_from, valid_until)
       VALUES ($1, $2, $3, 'representante_empresarial', 'active', now() - interval '30 days', now() - interval '1 day')`,
      [vencida.membresia, vencida.identidad, empA.org],
    );

    // La operadora saliente: persona propia con la membresía del puesto en opE.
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

    for (const [persona, identidad, nombre] of [
      [sucesora.persona, sucesora.identidad, "Operadora Sucesora"],
      [ejecutor.persona, ejecutor.identidad, "Quien ejecuta el reemplazo"],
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
  });

  afterAll(async () => {
    try {
      await restaurarPlataforma();
      const sids = [empA.sid, uniB.sid, opE.sid, stC.sid, empF.sid, admin.sid, saliente.sid, sidAdminEmpF];
      for (const sid of sids) {
        await api.migrador.sinTenant(`DELETE FROM vt_session WHERE sid_hash = $1`, [hashSid(sid)]);
      }
      await api.migrador.sinTenant(
        `DELETE FROM vt_session WHERE active_membership_id = ANY($1::uuid[])`,
        [
          [
            empA.membresia,
            uniB.membresia,
            opE.membresia,
            stC.membresia,
            empF.membresia,
            admin.membresia,
            saliente.membresia,
            multi.membEmpA,
            multi.membUniB,
            vencida.membresia,
            membAdminEmpA,
            membAdminEmpF,
          ],
        ],
      );
      for (const org of [empA.org, uniB.org, opE.org, stC.org, empF.org, admin.org]) {
        await api.migrador.comoOrg(org, `DELETE FROM need WHERE organization_id = $1`, [org]);
        await api.migrador.comoOrg(org, `DELETE FROM unit WHERE organization_id = $1`, [org]);
        await api.migrador.comoOrg(org, `DELETE FROM field_origin WHERE organization_id = $1`, [org]);
        await api.migrador.comoOrg(
          org,
          `DELETE FROM membership_substitution WHERE organization_id = $1`,
          [org],
        );
        await api.migrador.comoOrg(org, `DELETE FROM audit_event WHERE organization_id = $1`, [org]);
        await api.migrador.comoOrg(org, `DELETE FROM membership WHERE organization_id = $1`, [org]);
      }
      await api.migrador.sinTenant(`DELETE FROM membership_pendiente WHERE organization_id = $1`, [
        empA.org,
      ]);
      for (const identidad of [
        empA.identidad,
        uniB.identidad,
        opE.identidad,
        stC.identidad,
        empF.identidad,
        admin.identidad,
        saliente.identidad,
        multi.identidad,
        vencida.identidad,
        sucesora.identidad,
        ejecutor.identidad,
      ]) {
        await api.migrador.sinTenant(`DELETE FROM auth_event WHERE vt_identity_id = $1`, [identidad]);
        await api.migrador.sinTenant(`DELETE FROM vt_identity WHERE id = $1`, [identidad]);
      }
      for (const persona of [
        empA.persona,
        uniB.persona,
        opE.persona,
        stC.persona,
        empF.persona,
        admin.persona,
        saliente.persona,
        multi.persona,
        vencida.persona,
        sucesora.persona,
        ejecutor.persona,
      ]) {
        await api.migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [persona]);
      }
      for (const org of [empA.org, uniB.org, opE.org, stC.org, empF.org, admin.org]) {
        await api.migrador.sinTenant(`DELETE FROM organization WHERE id = $1`, [org]);
      }
    } finally {
      await api.cerrar();
    }
  });

  it("VT-IAM-RF-003 · ciclo de vida y vigencia temporal explícitos: status y validez en el modelo, suspensión y vencimiento cortan el contexto, y activo → revocado → reactivado queda auditado", async () => {
    // El modelo declara la vigencia: status con vocabulario cerrado y validez.
    const columnas = await api.migrador.sinTenant<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
        WHERE table_name = 'membership' AND column_name IN ('status','valid_from','valid_until')`,
    );
    expect(
      columnas.rows.map((c) => c.column_name).sort(),
      "la membresía persiste ciclo de vida y vigencia temporal",
    ).toEqual(["status", "valid_from", "valid_until"]);

    // Ciclo por la API de administración: revocar corta el acceso VIVO.
    const antes = await api.ok<unknown[]>(await api.pedir("/needs", empF.sid));
    expect(Array.isArray(antes), "control previo: la sesión operaba").toBe(true);
    const revocada = await api.ok<{ status: string }>(
      await api.enviar(`/admin/memberships/${empF.membresia}/actions/revoke`, sidAdminEmpF),
    );
    expect(revocada.status, "revocar deja la membresía revocada").toBe("revoked");
    const trasRevocar = await api.pedir("/needs", empF.sid);
    expect(trasRevocar.status, "revocada, la siguiente petición deniega").toBe(403);
    expect(((await trasRevocar.json()) as Envelope).error?.code).toBe("VT_CONTEXT_INVALID");
    const eventoRevocado = await api.migrador.comoOrg<{ event_type: string; actor_identity: string }>(
      empF.org,
      `SELECT event_type, actor_identity FROM audit_event
        WHERE subject_type = 'membership' AND subject_id = $1 AND event_type = 'MembershipRevoked'`,
      [empF.membresia],
    );
    expect(eventoRevocado.rows.length, "la revocación quedó en la bitácora").toBe(1);
    expect(eventoRevocado.rows[0]!.actor_identity, "con su responsable identificable").toBe(
      admin.identidad,
    );

    // Reactivación: la MISMA fila vuelve (no se crea otra) y la sesión recupera.
    const reactivada = await api.ok<{ status: string }>(
      await api.enviar(`/admin/memberships/${empF.membresia}/actions/reactivate`, sidAdminEmpF),
    );
    expect(reactivada.status, "reactivar restaura la misma membresía").toBe("active");
    const eventoReactivada = await api.migrador.comoOrg<{ event_type: string }>(
      empF.org,
      `SELECT event_type FROM audit_event
        WHERE subject_type = 'membership' AND subject_id = $1 AND event_type = 'MembershipReactivated'`,
      [empF.membresia],
    );
    expect(eventoReactivada.rows.length, "la reactivación quedó auditada").toBe(1);
    const recuperada = await api.ok<unknown[]>(await api.pedir("/needs", empF.sid));
    expect(Array.isArray(recuperada), "recuperada la membresía, la sesión vuelve a operar").toBe(true);

    // Suspensión (ciclo de vida intermedio): también corta el contexto.
    await api.migrador.comoOrg(
      empF.org,
      `UPDATE membership SET status = 'suspended' WHERE id = $1`,
      [empF.membresia],
    );
    const trasSuspender = await api.pedir("/needs", empF.sid);
    expect(trasSuspender.status, "suspendida, la petición siguiente deniega").toBe(403);
    expect(((await trasSuspender.json()) as Envelope).error?.code).toBe("VT_CONTEXT_INVALID");
    await api.migrador.comoOrg(
      empF.org,
      `UPDATE membership SET status = 'active' WHERE id = $1`,
      [empF.membresia],
    );

    // Vigencia vencida: la vista active_membership es la que decide qué contexto
    // existe. Una membresía con valid_until en el pasado no habilita nada.
    const sidVencida = randomUUID();
    await api.acuñarSesion(sidVencida, {
      identityId: vencida.identidad,
      displayName: `${MARCA} Persona con membresía vencida`,
    });
    const contextos = await api.ok<{ membershipId: string }[]>(
      await api.pedir("/contexts", sidVencida),
    );
    expect(
      contextos.some((c) => c.membershipId === vencida.membresia),
      "la membresía vencida no aparece entre los contextos vigentes",
    ).toBe(false);
    const activarVencida = await api.enviar("/contexts/actions/activate", sidVencida, {
      membershipId: vencida.membresia,
    });
    expect(activarVencida.status, "activar una membresía vencida se deniega").toBe(403);
    expect(((await activarVencida.json()) as Envelope).error?.code).toBe("VT_CONTEXT_INVALID");
    await api.migrador.sinTenant(`DELETE FROM vt_session WHERE sid_hash = $1`, [hashSid(sidVencida)]);
  });

  it("VT-IAM-RF-004 · una persona acumula múltiples roles compatibles: dos membresías activas de roles distintos operan a la vez, y el límite es el UNIQUE (identidad, organización, rol)", async () => {
    // La persistencia: una identidad, dos membresías activas, roles distintos.
    const filas = await api.migrador.leerEnCadaOrganizacion<{ rol: string }>(
      `SELECT role AS rol FROM membership
        WHERE organization_id = vt_current_org() AND vt_identity_id = $1 AND status = 'active'`,
      [multi.identidad],
    );
    expect(filas.length, "la identidad única tiene dos membresías activas").toBe(2);
    expect(filas.map((f) => f.rol).sort(), "con roles distintos según el ámbito").toEqual([
      "gestor_institucional",
      "representante_empresarial",
    ]);

    // Ambas operan A LA VEZ: con la sesión de la empresa la identidad registra
    // una necesidad…
    const sidEmp = randomUUID();
    await api.acuñarSesion(sidEmp, {
      identityId: multi.identidad,
      displayName: `${MARCA} Persona de dos roles`,
      organizationId: empA.org,
      membershipId: multi.membEmpA,
      role: "representante_empresarial",
    });
    const necesidad = await api.ok<{ id: string }>(
      await api.enviar("/needs", sidEmp, {
        // Calidad en origen: comuna del catálogo (San Carlos) y sector.
        communeCut: "16301", sectorCode: "salud",
        title: `${MARCA} necesidad del rol empresarial`,
        description: "La misma identidad actúa desde su membresía de la empresa.",
      }),
      201,
    );
    // …y con la de la universidad, sin tocarse, ordena la estructura interna.
    const sidUni = randomUUID();
    await api.acuñarSesion(sidUni, {
      identityId: multi.identidad,
      displayName: `${MARCA} Persona de dos roles`,
      organizationId: uniB.org,
      membershipId: multi.membUniB,
      role: "gestor_institucional",
    });
    const unidad = await api.ok<{ id: string; depth: number }>(
      await api.enviar("/units", sidUni, { name: `${MARCA} Unidad del segundo rol` }),
      201,
    );
    expect(unidad.depth, "el segundo rol opera en su propio ámbito").toBe(1);
    const actoNecesidad = await api.migrador.comoOrg<{ actor_identity: string }>(
      empA.org,
      `SELECT actor_identity FROM audit_event
        WHERE subject_type = 'need' AND subject_id = $1 AND event_type = 'NeedCreated'`,
      [necesidad.id],
    );
    expect(actoNecesidad.rows[0]!.actor_identity, "ambos actos firman la MISMA identidad").toBe(
      multi.identidad,
    );

    // La incompatibilidad tiene límite real: una SEGUNDA membresía activa del
    // mismo rol en la misma organización choca con el UNIQUE → 409.
    const duplicada = await api.enviar("/admin/memberships", admin.sid, {
      vtIdentityId: multi.identidad,
      role: "representante_empresarial",
    });
    expect(duplicada.status, "no caben dos membresías activas del mismo rol en la misma organización").toBe(409);
    expect(((await duplicada.json()) as Envelope).error?.code).toBe("VT_CONFLICT");

    // Y un rol que no corresponde al tipo de la organización se rechaza (#333):
    // en una empresa no cabe un gestor institucional.
    const rolAjeno = await api.enviar("/admin/memberships", admin.sid, {
      vtIdentityId: multi.identidad,
      role: "gestor_institucional",
    });
    expect(rolAjeno.status, "el rol incompatible con el tipo de organización se rechaza").toBe(400);
    expect(((await rolAjeno.json()) as Envelope).error?.code).toBe("VT_VALIDATION_FAILED");
    const sinFilas = await api.migrador.comoOrg<{ n: string }>(
      empA.org,
      `SELECT count(*)::text AS n FROM membership
        WHERE organization_id = $1 AND vt_identity_id = $2 AND role = 'gestor_institucional'`,
      [empA.org, multi.identidad],
    );
    expect(Number(sinFilas.rows[0]!.n), "el intento no dejó membresía colada").toBe(0);
    await api.migrador.sinTenant(`DELETE FROM vt_session WHERE sid_hash = $1`, [hashSid(sidEmp)]);
    await api.migrador.sinTenant(`DELETE FROM vt_session WHERE sid_hash = $1`, [hashSid(sidUni)]);
  });

  it("VT-IAM-RF-008 · la designación del Operador Regional es temporal (vigencia en la fila), reemplazable (sucesor antes que revocar, en una transacción) y acotada a su organización", async () => {
    // TEMPORAL: la designación es una membresía con valid_from —de dónde a cuándo.
    const designacion = await api.migrador.comoOrg<{ valid_from: string; valid_until: string | null }>(
      opE.org,
      `SELECT valid_from, valid_until FROM membership WHERE id = $1`,
      [saliente.membresia],
    );
    expect(designacion.rows.length, "la designación persiste su vigencia").toBe(1);
    expect(Number.isNaN(Date.parse(designacion.rows[0]!.valid_from)), "valid_from es una fecha real").toBe(
      false,
    );

    // La sesión viva del saliente opera antes del reemplazo.
    const control = await api.ok<unknown[]>(await api.pedir("/needs", saliente.sid));
    expect(Array.isArray(control), "control previo: la saliente operaba").toBe(true);

    // REEMPLAZABLE: sucesor designado primero, revocación después, una sola
    // transacción —y el acto quedó escrito con motivo y ambos extremos—.
    const ctxEjecucion = {
      identityId: ejecutor.identidad,
      organizationId: opE.org,
      correlationId: `${MARCA}-reemplazo`,
    } as unknown as RequestContext;
    const r = await withTx((tx) =>
      sustituirOperador(tx, ctxEjecucion, saliente.membresia, {
        successorIdentityId: sucesora.identidad,
        reason: "La operadora asciende a coordinación nacional: reemplazo del puesto regional.",
      }),
    );
    expect(String(r.successor.vt_identity_id)).toBe(sucesora.identidad);
    expect(r.successor.role, "la sucesora hereda el rol del puesto").toBe("gestor_regional");
    expect(String(r.outgoing.status), "la saliente queda revocada").toBe("revoked");

    const registro = await api.migrador.comoOrg<{
      reason: string;
      outgoing_membership_id: string;
      successor_membership_id: string;
    }>(
      opE.org,
      `SELECT reason, outgoing_membership_id, successor_membership_id
         FROM membership_substitution WHERE id = $1`,
      [String(r.substitution.id)],
    );
    expect(registro.rows.length, "el reemplazo quedó escrito").toBe(1);
    expect(registro.rows[0]!.reason).toContain("reemplazo del puesto");
    expect(registro.rows[0]!.outgoing_membership_id).toBe(saliente.membresia);
    expect(registro.rows[0]!.successor_membership_id).toBe(String(r.successor.id));

    // El corte es inmediato en la superficie: la cookie viva del saliente muere
    // en su petición siguiente, y la sucesora opera con su sesión nueva.
    const corte = await api.pedir("/needs", saliente.sid);
    expect(corte.status, "la saliente pierde el acceso de inmediato").toBe(403);
    expect(((await corte.json()) as Envelope).error?.code).toBe("VT_CONTEXT_INVALID");
    const sidSucesora = randomUUID();
    await api.acuñarSesion(sidSucesora, {
      identityId: sucesora.identidad,
      displayName: `${MARCA} Operadora Sucesora`,
      organizationId: opE.org,
      membershipId: String(r.successor.id),
      role: "gestor_regional",
    });
    const delaSucesora = await api.ok<unknown[]>(await api.pedir("/needs", sidSucesora));
    expect(Array.isArray(delaSucesora), "la sucesora opera con el puesto nuevo").toBe(true);
    await api.migrador.sinTenant(`DELETE FROM vt_session WHERE sid_hash = $1`, [hashSid(sidSucesora)]);

    // ACOTADA AL ECOSISTEMA: otra organización operador no toca las membresías
    // de opE —el listado de administración vive en SU contexto, y la membresía
    // ajena es indistinguible de una inexistente.
    const ajena = await api.pedir(`/admin/memberships/${saliente.membresia}`, stC.sid);
    const inexistente = await api.pedir(`/admin/memberships/${randomUUID()}`, stC.sid);
    expect(ajena.status, "para la ST ajena la membresía de opE es indistinguible de una inexistente").toBe(
      inexistente.status,
    );
    expect(ajena.status).toBe(404);
    const fueraDeSuAmbito = await api.enviar(`/admin/memberships/${saliente.membresia}/actions/revoke`, stC.sid);
    expect(fueraDeSuAmbito.status, "y no puede revocar el puesto de otro operador").toBe(403);
  });

  it("VT-IAM-RF-009 · invitaciones y accesos temporales: la invitación se crea auditada, no admite duplicada viva y se revoca antes de usarse; la sesión declara sus caducidades y el cierre revoca la fila conservando el motivo", async () => {
    // Crear: la administración invita por correo para el rol del tipo de la org.
    const correo = `${MARCA}.invitada@example.org`;
    const invitada = await api.ok<Invitacion>(
      await api.enviar("/admin/memberships/invitations", admin.sid, {
        email: correo,
        role: "representante_empresarial",
      }),
      201,
    );
    expect(invitada.email).toBe(correo);
    expect(invitada.role).toBe("representante_empresarial");
    expect(Number.isNaN(Date.parse(invitada.creadaEn)), "la invitación lleva su fecha").toBe(false);

    // Consultable por quien la creó…
    const pendientes = await api.ok<Invitacion[]>(
      await api.pedir("/admin/memberships/invitations", admin.sid),
    );
    expect(
      pendientes.some((i) => i.id === invitada.id),
      "la invitación viva se lista en su organización",
    ).toBe(true);
    // …y el acto quedó en la bitácora con el rol (sin el correo: es dato personal).
    const eventoInvitada = await api.migrador.comoOrg<{ event_type: string; detail: { role?: string } }>(
      empA.org,
      `SELECT event_type, detail FROM audit_event
        WHERE subject_type = 'membership_pendiente' AND subject_id = $1`,
      [invitada.id],
    );
    expect(eventoInvitada.rows.some((e) => e.event_type === "MembershipInvited")).toBe(true);
    expect(eventoInvitada.rows[0]!.detail.role).toBe("representante_empresarial");
    expect(JSON.stringify(eventoInvitada.rows), "el correo invitado NO va a la bitácora").not.toContain(
      correo,
    );

    // No admite duplicada viva: misma organización + correo + rol → 409.
    const duplicada = await api.enviar("/admin/memberships/invitations", admin.sid, {
      email: correo,
      role: "representante_empresarial",
    });
    expect(duplicada.status, "una segunda invitación viva idéntica se rechaza").toBe(409);

    // Revocar antes de usarla: el retiro borra la promesa y deja constancia.
    const retirada = await api.ok<{ retirada: boolean }>(
      await api.pedir(`/admin/memberships/invitations/${invitada.id}`, admin.sid, {
        method: "DELETE",
      }),
    );
    expect(retirada.retirada, "la invitación se retiró").toBe(true);
    const trasRetiro = await api.ok<Invitacion[]>(
      await api.pedir("/admin/memberships/invitations", admin.sid),
    );
    expect(
      trasRetiro.some((i) => i.id === invitada.id),
      "la retirada ya no está entre las pendientes",
    ).toBe(false);
    const eventoRetiro = await api.migrador.comoOrg<{ event_type: string }>(
      empA.org,
      `SELECT event_type FROM audit_event
        WHERE subject_type = 'membership_pendiente' AND subject_id = $1
          AND event_type = 'MembershipInvitationWithdrawn'`,
      [invitada.id],
    );
    expect(eventoRetiro.rows.length, "el retiro quedó auditado").toBe(1);
    const otraVez = await api.pedir(`/admin/memberships/invitations/${invitada.id}`, admin.sid, {
      method: "DELETE",
    });
    expect(otraVez.status, "retirar algo ya retirado es 404 indistinguible").toBe(404);

    // ACCESO TEMPORAL: la sesión declara SU vigencia (idle y absoluta). La fila
    // se escribe con las dos caducidades del flujo real: 1 h de inactividad,
    // 12 h de vida máxima.
    const sidVigente = randomUUID();
    await api.migrador.sinTenant(
      `INSERT INTO vt_session
         (sid_hash, vt_identity_id, active_membership_id, organization_id,
          idle_expires_at, absolute_expires_at)
       VALUES ($1, $2, $3, $4, now() + interval '1 hour', now() + interval '12 hours')`,
      [hashSid(sidVigente), empA.identidad, empA.membresia, empA.org],
    );
    const sesion = await api.ok<{ expiresAt: string; absoluteExpiresAt: string }>(
      await api.pedir("/session", sidVigente),
    );
    expect(
      Number.isNaN(Date.parse(sesion.expiresAt)),
      "la sesión expone su caducidad por inactividad",
    ).toBe(false);
    expect(
      Date.parse(sesion.absoluteExpiresAt) > Date.parse(sesion.expiresAt),
      "la caducidad absoluta va más allá que la de inactividad",
    ).toBe(true);
    await api.migrador.sinTenant(`DELETE FROM vt_session WHERE sid_hash = $1`, [hashSid(sidVigente)]);

    // Y expira/revocación controlada: el cierre voluntario revoca la fila en el
    // servidor —la fila NO se borra: conserva revoked_at y su motivo.
    const sidTemporal = randomUUID();
    await api.acuñarSesion(sidTemporal, {
      identityId: empA.identidad,
      displayName: `${MARCA} sesión temporal`,
      organizationId: empA.org,
      membershipId: empA.membresia,
      role: "representante_empresarial",
    });
    const cerrada = await api.ok<{ logoutUrl: string }>(
      await api.pedir("/auth/logout", sidTemporal, { method: "POST" }),
    );
    expect(cerrada.logoutUrl, "el cierre devuelve a la pantalla de acceso").toContain("/login");
    const trasCerrar = await api.pedir("/session", sidTemporal);
    expect(trasCerrar.status, "la sesión revocada no responde: 401").toBe(401);
    const fila = await api.migrador.sinTenant<{ revoked_at: string | null; revoked_reason: string | null }>(
      `SELECT revoked_at, revoked_reason FROM vt_session WHERE sid_hash = $1`,
      [hashSid(sidTemporal)],
    );
    expect(fila.rows.length, "la fila de la sesión se conserva").toBe(1);
    expect(fila.rows[0]!.revoked_at, "con su fecha de revocación").not.toBeNull();
    expect(fila.rows[0]!.revoked_reason, "y su motivo escrito").toBe("logout");
  });

  it("VT-IAM-RF-011 · el cambio de contexto activo recalcula y muestra los permisos efectivos: revalidación, cookie rotada, evidencia escrita y permisos que cambian con el rol", async () => {
    // La persona multi arranca SIN contexto elegido (sesión con identidad pura).
    const sid0 = randomUUID();
    await api.acuñarSesion(sid0, {
      identityId: multi.identidad,
      displayName: `${MARCA} Persona de dos roles`,
    });
    const opciones = await api.ok<{ membershipId: string; role: string; organizationKind: string }[]>(
      await api.pedir("/contexts", sid0),
    );
    expect(opciones.length, "el selector ofrece exactamente sus dos membresías").toBe(2);

    // Activa el contexto de la EMPRESA: la respuesta muestra el rol y tipo
    // EFECTIVOS y entrega una cookie NUEVA.
    const resActivarEmp = await api.enviar("/contexts/actions/activate", sid0, {
      membershipId: multi.membEmpA,
    });
    expect(resActivarEmp.status, "la activación responde 200").toBe(200);
    const cuerpoEmp = (await resActivarEmp.json()) as {
      activeContext: { role: string; organizationKind: string; membershipId: string };
    };
    expect(cuerpoEmp.activeContext.role, "el contexto activo muestra el rol efectivo").toBe(
      "representante_empresarial",
    );
    expect(cuerpoEmp.activeContext.organizationKind, "y el tipo efectivo").toBe("empresa");
    const sidEmp = sidDeSetCookie(resActivarEmp);

    // El identificador anterior quedó inútil: rotación al cambiar de privilegios.
    const sid0Muerto = await api.pedir("/session", sid0);
    expect(sid0Muerto.status, "el sid anterior a la rotación ya no sirve").toBe(401);

    // Los permisos efectivos son los del rol: la empresa registra necesidades…
    const necesidad = await api.ok<{ id: string }>(
      await api.enviar("/needs", sidEmp, {
        // Calidad en origen: comuna del catálogo (San Carlos) y sector.
        communeCut: "16301", sectorCode: "salud",
        title: `${MARCA} necesidad tras cambio de contexto`,
        description: "El contexto activo recalculó los permisos: el rol empresarial registra.",
      }),
      201,
    );
    // …y el acto quedó atribuido a la identidad, en el ámbito del contexto nuevo.
    const evidenciaEmp = await api.migrador.comoOrg<{ event_type: string }>(
      empA.org,
      `SELECT event_type FROM audit_event
        WHERE subject_type = 'membership' AND subject_id = $1 AND event_type = 'ContextSwitched'`,
      [multi.membEmpA],
    );
    expect(evidenciaEmp.rows.length, "la conmutación quedó en la bitácora del dominio").toBe(1);

    // Cambia al contexto de la UNIVERSIDAD: los permisos efectivos cambian.
    const resActivarUni = await api.enviar("/contexts/actions/activate", sidEmp, {
      membershipId: multi.membUniB,
    });
    expect(resActivarUni.status, "la segunda activación responde 200").toBe(200);
    const cuerpoUni = (await resActivarUni.json()) as {
      activeContext: { role: string; organizationKind: string; membershipId: string };
    };
    expect(cuerpoUni.activeContext.role, "el nuevo contexto muestra su rol").toBe(
      "gestor_institucional",
    );
    const sidUni = sidDeSetCookie(resActivarUni);

    const registrarDesdeUniversidad = await api.enviar("/needs", sidUni, {
      // Calidad en origen: comuna del catálogo (San Carlos) y sector.
      communeCut: "16301", sectorCode: "salud",
      title: `${MARCA} intento de registro con rol institucional`,
      description: "El rol nuevo no registra necesidades: se recalculó.",
    });
    expect(registrarDesdeUniversidad.status, "el rol institucional no registra necesidades").toBe(403);
    expect(((await registrarDesdeUniversidad.json()) as Envelope).error?.code).toBe("VT_AUTH_FORBIDDEN");
    const unidad = await api.ok<{ id: string }>(
      await api.enviar("/units", sidUni, { name: `${MARCA} unidad tras el segundo cambio` }),
      201,
    );
    expect(unidad.id, "y el rol nuevo sí ordena su estructura").toBeTruthy();

    // La evidencia de la conmutación vive también en la bitácora de autenticación.
    const authEventos = await api.migrador.sinTenant<{ event_type: string }>(
      `SELECT event_type FROM auth_event
        WHERE vt_identity_id = $1 AND event_type = 'ContextSwitched'`,
      [multi.identidad],
    );
    expect(
      authEventos.rows.length,
      "auth_event registra las conmutaciones de contexto de la identidad",
    ).toBeGreaterThanOrEqual(2);

    // Negativo: la membresía de OTRA identidad no se distingue de una que no
    // existe — pedirla es 403 VT_CONTEXT_INVALID.
    const ajena = await api.enviar("/contexts/actions/activate", sidUni, {
      membershipId: empA.membresia,
    });
    expect(ajena.status, "activar la membresía de otra identidad se deniega").toBe(403);
    expect(((await ajena.json()) as Envelope).error?.code).toBe("VT_CONTEXT_INVALID");

    await api.migrador.sinTenant(`DELETE FROM vt_session WHERE sid_hash = $1`, [hashSid(sid0)]);
    await api.migrador.sinTenant(`DELETE FROM vt_session WHERE sid_hash = $1`, [hashSid(sidEmp)]);
    await api.migrador.sinTenant(`DELETE FROM vt_session WHERE sid_hash = $1`, [hashSid(sidUni)]);
    await api.migrador.comoOrg(empA.org, `DELETE FROM need WHERE id = $1`, [necesidad.id]);
    await api.migrador.comoOrg(uniB.org, `DELETE FROM unit WHERE id = $1`, [unidad.id]);
  });
});
