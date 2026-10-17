/**
 * ACEPTACIÓN — Seguridad: los cambios de configuración crítica quedan auditados
 * y las cuentas administrativas son siempre atribuibles (VT-SEC-CONF-001,
 * VT-SEC-ADM-003 · P0).
 *
 * Fuente de la obligación: definicion/ ANX-01 + ANX-02 (tests/aceptacion/
 * requisitos.json). Las aserciones se escriben contra el criterio, no contra
 * el código:
 *
 *   VT-SEC-CONF-001 · «auditar cambios de configuración crítica»: la región de
 *   una organización es configuración crítica (de ella depende quién lee qué
 *   a nivel territorial, #327/#355). El cambio lo ejecuta la administración
 *   de plataforma y queda en la bitácora de la organización afectada con su
 *   actor y un detalle sin valores personales; quien no es administración no
 *   puede ejecutarlo ni leerlo (403 VT_AUTH_FORBIDDEN).
 *
 *   VT-SEC-ADM-003 · «evitar cuentas administrativas compartidas no
 *   atribuibles»: no existe una «cuenta de administración» anónima. Cada acto
 *   de administración se audita con la identidad de QUIEN LO HIZO: dos
 *   administradores actúan y la bitácora nombra a dos personas distintas, y
 *   una identidad sin la capacidad de plataforma no entra por ninguna puerta
 *   compartida.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createHash, randomUUID } from "node:crypto";
import { arrancar, type AplicacionDePrueba, type PersonaPropia } from "./arnes";
import { aislarPlatformAdmin } from "../pruebas/platform-admin-aislado";
import {
  RODRIGO_VT_IDENTITY,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  ORG_AGRICOLA_LAS_VEGAS,
} from "../mocks/mock-corpus";

const MARCA = `seg6-${Date.now().toString(36)}`;

interface Envelope {
  error?: { code?: string; message?: string; correlationId?: string };
}

describe("Aceptación Seguridad — VT-SEC-CONF-001 · VT-SEC-ADM-003", () => {
  let api: AplicacionDePrueba;
  /** Las dos organizaciones propias: sus identidades son las dos administradoras. */
  let adminA: PersonaPropia;
  let adminB: PersonaPropia;
  /** Repone platform_admin como estaba; se invoca SIEMPRE en afterAll (#149). */
  let restaurarAdmins: () => Promise<void>;
  /** Rodrigo: identidad de dominio SIN capacidad de plataforma. */
  const SID_LLANO = randomUUID();

  beforeAll(async () => {
    api = await arrancar(MARCA);
    adminA = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Administradora A",
      kind: "empresa",
      rol: "representante_empresarial",
    });
    adminB = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Administradora B",
      kind: "empresa",
      rol: "representante_empresarial",
    });
    restaurarAdmins = await aislarPlatformAdmin(api.migrador, [adminA.identidad, adminB.identidad]);
    await api.acuñarSesion(SID_LLANO, {
      identityId: RODRIGO_VT_IDENTITY,
      displayName: "Rodrigo Pérez",
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });
  });

  afterAll(async () => {
    // Primero se repone la plataforma como estaba (dentro de un try: la
    // restauración no se salta nunca), y luego las filas propias de la
    // corrida. Los audit_event quedan: append-only.
    try {
      await restaurarAdmins();
    } finally {
      for (const p of [adminA, adminB]) {
        // Las sesiones de arnés cuelgan de la identidad: se retiran antes que
        // ella. Los eventos que estas identidades escribieron como actor (los
        // OrganizationUpdated de la prueba) cuelgan de ellas por clave
        // foránea: se retiran con el inquilino de SU organización. La
        // evidencia de las organizaciones del seed no se toca.
        await api.migrador.sinTenant(
          `DELETE FROM vt_session WHERE sid_hash = $1`,
          [createHash("sha256").update(p.sid, "utf8").digest("hex")],
        );
        await api.migrador.comoOrg(p.org, `DELETE FROM audit_event WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM membership WHERE id = $1`, [p.membresia]);
        await api.migrador.sinTenant(`DELETE FROM vt_identity WHERE id = $1`, [p.identidad]);
        await api.migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [p.persona]);
        await api.migrador.sinTenant(`DELETE FROM organization WHERE id = $1`, [p.org]);
      }
      await api.cerrar();
    }
  });

  it("VT-SEC-CONF-001 · el cambio de región lo hace la administración y queda auditado (positivo); el de dominio recibe 403 (negativo)", async () => {
    // La región es configuración crítica: de ella depende el acceso territorial
    // (quién lee la convertida de quién, #327). La cambia la administración de
    // plataforma, con su identidad.
    const cambiada = await api.ok<{ organizationId: string; kind: string }>(
      await api.enviar(`/admin/organizations/${adminA.org}`, adminA.sid, {
        region: `Región ${MARCA} de la prueba`,
      }, "PATCH"),
    );
    expect(cambiada.organizationId).toBe(adminA.org);

    // La bitácora de la organización afectada registra el cambio: tipo de
    // evento, actor y un detalle de SOLO identificadores y contadores — los
    // valores de la configuración no van al registro.
    const auditoria = await api.migrador.comoOrg<{
      event_type: string;
      actor_identity: string;
      detail: Record<string, unknown>;
    }>(
      adminA.org,
      `SELECT event_type, actor_identity, detail FROM audit_event
        WHERE subject_type = 'organization' AND subject_id = $1 AND event_type = 'OrganizationUpdated'
        ORDER BY id DESC LIMIT 1`,
      [adminA.org],
    );
    expect(auditoria.rows.length, "el cambio de configuración crítica queda auditado").toBe(1);
    expect(auditoria.rows[0]!.actor_identity, "el evento nombra al actor que lo hizo").toBe(adminA.identidad);
    expect(auditoria.rows[0]!.detail.rowCount, "el detalle cuenta los campos tocados").toBe(1);
    expect(
      JSON.stringify(auditoria.rows[0]!.detail),
      "el detalle no lleva valores de la configuración ni personales",
    ).not.toContain(`Región ${MARCA}`);

    // Negativo: una identidad de dominio (con sesión y contexto sanos) ni
    // ejecuta el cambio ni lee la administración.
    const ejecutar = await api.enviar(`/admin/organizations/${adminB.org}`, SID_LLANO, {
      region: "Región que no corresponde",
    }, "PATCH");
    expect(ejecutar.status, "el de dominio no cambia la configuración").toBe(403);
    expect(((await ejecutar.json()) as Envelope).error?.code).toBe("VT_AUTH_FORBIDDEN");
    const leer = await api.pedir(`/admin/organizations/audit`, SID_LLANO);
    expect(leer.status, "el de dominio no lee la bitácora de administración").toBe(403);
    expect(((await leer.json()) as Envelope).error?.code).toBe("VT_AUTH_FORBIDDEN");
  });

  it("VT-SEC-ADM-003 · cada acto de administración es atribuible a una identidad propia: no hay cuenta compartida", async () => {
    // Dos administradores distintos ejecutan el mismo tipo de acto sobre sus
    // organizaciones.
    await api.ok(
      await api.enviar(`/admin/organizations/${adminB.org}`, adminB.sid, {
        region: `Región ${MARCA} del segundo acto`,
      }, "PATCH"),
    );

    const actoEn = async (org: string) =>
      (
        await api.migrador.comoOrg<{ organization_id: string; actor_identity: string; event_type: string }>(
          org,
          `SELECT organization_id, actor_identity, event_type FROM audit_event
            WHERE event_type = 'OrganizationUpdated' AND subject_id = $1
            ORDER BY id DESC LIMIT 1`,
          [org],
        )
      ).rows[0];

    const deA = await actoEn(adminA.org);
    const deB = await actoEn(adminB.org);
    expect(deA, "el acto de la administradora A quedó registrado").toBeTruthy();
    expect(deB, "el acto de la administradora B quedó registrado").toBeTruthy();
    expect(deA!.actor_identity, "el acto de A se lee «lo hizo A»").toBe(adminA.identidad);
    expect(deB!.actor_identity, "el acto de B se lee «lo hizo B»").toBe(adminB.identidad);
    expect(deA!.actor_identity, "no hay actor compartido: dos actos, dos personas").not.toBe(deB!.actor_identity);

    // Y la capacidad de plataforma es por identidad, no una puerta común: la
    // tabla la nombra persona a persona.
    const capacidades = await api.migrador.sinTenant<{ vt_identity_id: string }>(
      `SELECT vt_identity_id FROM platform_admin WHERE vt_identity_id = ANY($1::uuid[])`,
      [[adminA.identidad, adminB.identidad]],
    );
    expect(capacidades.rows.length, "cada administradora tiene SU fila de capacidad").toBe(2);
  });
});
