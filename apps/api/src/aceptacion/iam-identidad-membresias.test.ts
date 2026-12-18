/**
 * ACEPTACIÓN — IAM: identidad con múltiples membresías, revocación con
 * atribución histórica, combinación efectiva de la autorización y el contexto
 * activo que ve la interfaz (VT-IAM-RF-002, VT-IAM-RF-005, VT-IAM-RF-010,
 * VT-UX-IAM-001 · P0).
 *
 * Fuente de la obligación: definicion/ ANX-01 + ANX-02 (tests/aceptacion/
 * requisitos.json). Las aserciones se escriben contra el criterio, no contra
 * el código:
 *
 *   VT-IAM-RF-002 · «una identidad puede mantener múltiples membresías
 *   simultáneas o históricas»: una misma persona propia tiene DOS membresías
 *   activas a la vez en organizaciones distintas y el selector de contexto
 *   las lista separadas; revocar y reactivar opera sobre la MISMA fila — la
 *   historia de la membresía es una sola, sin duplicados.
 *
 *   VT-IAM-RF-005 · «la autorización efectiva combina rol, ámbito, relación,
 *   atributos, estado del objeto y políticas». Estado declarado por el
 *   proyecto (scripts/trazabilidad-declarada.mjs): CUATRO de las seis
 *   dimensiones están medidas (rol, ámbito, relación, estado del objeto);
 *   faltan ATRIBUTOS (ABAC). El `it.skip` con xfail nombra la obligación
 *   entera; el `it` ejecutable anclado al mismo ID fija las dimensiones que
 *   sí se demuestran (rol + atributo de la organización atados, #333). Como
 *   ambos viven en este fichero, el trinquete clasifica el requisito como
 *   xfail-documentado, no como verde: declararlo verde sería contar cuatro
 *   sextos como seis.
 *
 *   VT-IAM-RF-010 · «la desactivación de una persona o membresía debe revocar
 *   acceso y conservar atribución histórica»: con la membresía revocada, la
 *   petición siguiente ya no entra al dominio (403 VT_CONTEXT_INVALID) y la
 *   identidad conserva sus derechos de titular; la necesidad creada sigue
 *   atribuida a su organización y el evento de auditoría con su actor
 *   identidad permanece. Desactivar la PERSONA corta la sesión entera (401)
 *   y reactivarla la restablece; la persona y su historia no se borran.
 *
 *   VT-UX-IAM-001 · «la interfaz debe mostrar el contexto activo y evitar
 *   confusión entre organizaciones, ecosistemas o funciones»: el contrato
 *   que consume la interfaz expone el contexto activo con organización,
 *   tipo y rol; el selector de contextos separa cada membresía por esos
 *   tres datos; pedir un contexto ajeno o revocado es un 403
 *   indistinguible de uno inexistente, así la pantalla no puede mezclar
 *   organizaciones ni funciones.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createHash, randomUUID } from "node:crypto";
import { arrancar, type AplicacionDePrueba, type PersonaPropia } from "./arnes";
import {
  MARIA_VT_IDENTITY,
  MEMBERSHIP_MARIA_ANDES_REVOKED,
  MEMBERSHIP_MARIA_UNACH,
  ORG_UNACH,
} from "../mocks/mock-corpus";

const MARCA = `iam2id-${Date.now().toString(36)}`;

interface Envelope {
  error?: { code?: string; message?: string; correlationId?: string };
}
interface Contexto {
  membershipId: string;
  organizationId: string;
  organizationName: string;
  organizationKind: string;
  role: string;
}
interface Sesion {
  activeContext: (Contexto & { organizationName: string }) | null;
}

const hashSid = (sid: string) => createHash("sha256").update(sid, "utf8").digest("hex");

describe("Aceptación IAM — VT-IAM-RF-002 · VT-IAM-RF-005 · VT-IAM-RF-010 · VT-UX-IAM-001", () => {
  let api: AplicacionDePrueba;
  let empA: PersonaPropia;
  let uniB: PersonaPropia;
  let operC: PersonaPropia;
  let empD: PersonaPropia;
  /** Persona propia con DOS membresías activas (empresa + universidad). */
  const personaE = {
    persona: randomUUID(),
    identidad: randomUUID(),
    membEmpA: randomUUID(),
    membUniB: randomUUID(),
    sid: randomUUID(),
  };
  const SID_MARIA_016 = randomUUID();
  const SID_MARIA = randomUUID();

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

    // Persona E: una identidad, dos membresías ACTIVAS simultáneas.
    await api.migrador.sinTenant(
      `INSERT INTO person (id, full_name) VALUES ($1, $2)`,
      [personaE.persona, `${MARCA} Persona multi-membresía`],
    );
    await api.migrador.sinTenant(
      `INSERT INTO vt_identity (id, person_id) VALUES ($1, $2)`,
      [personaE.identidad, personaE.persona],
    );
    await api.migrador.comoOrg(
      empA.org,
      `INSERT INTO membership (id, vt_identity_id, organization_id, role, status)
       VALUES ($1, $2, $3, 'representante_empresarial', 'active')`,
      [personaE.membEmpA, personaE.identidad, empA.org],
    );
    await api.migrador.comoOrg(
      uniB.org,
      `INSERT INTO membership (id, vt_identity_id, organization_id, role, status)
       VALUES ($1, $2, $3, 'gestor_institucional', 'active')`,
      [personaE.membUniB, personaE.identidad, uniB.org],
    );
    await api.acuñarSesion(personaE.sid, {
      identityId: personaE.identidad,
      displayName: `${MARCA} Persona multi-membresía`,
      organizationId: uniB.org,
      membershipId: personaE.membUniB,
      role: "gestor_institucional",
    });

    // María con la membresía ANTERIOR a la regla de #333: representante
    // empresarial en una universidad. Sirve para el lado del ATRIBUTO de la
    // autorización (rol correcto, tipo de organización que no habilita).
    await api.acuñarSesion(SID_MARIA_016, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
      organizationId: ORG_UNACH,
      membershipId: "00000000-0000-4000-8000-000000000016",
      role: "representante_empresarial",
    });
    await api.acuñarSesion(SID_MARIA, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
      role: "gestor_institucional",
    });
  });

  afterAll(async () => {
    // Sólo las filas propias de la corrida, en el orden del convenio:
    // sesiones → lo que cuelga de las identidades (origen de campos,
    // evidencia ARCOP, bitácora) → membresías → identidad → persona →
    // organización. Los audit_event de las organizaciones del corpus no se
    // tocan; los de las organizaciones propias se retiran para no ensuciar
    // la base compartida (la tabla permite DELETE a su dueño).
    const sidDe = (p: PersonaPropia) => p.sid;
    for (const sid of [empA, uniB, operC, empD].map(sidDe).concat([personaE.sid, SID_MARIA_016, SID_MARIA])) {
      await api.migrador.sinTenant(`DELETE FROM vt_session WHERE sid_hash = $1`, [hashSid(sid)]);
    }
    // Las activaciones de contexto escriben en la bitácora de autenticación,
    // que referencia a la identidad: se retira lo de las identidades propias.
    await api.migrador.sinTenant(
      `DELETE FROM auth_event WHERE vt_identity_id = ANY($1::uuid[])`,
      [[empA.identidad, uniB.identidad, operC.identidad, empD.identidad, personaE.identidad]],
    );
    // Y las sesiones rotadas por las activaciones de contexto, que apuntan a
    // las membresías por clave foránea: sin quitarlas no se puede borrar la
    // membresía.
    await api.migrador.sinTenant(
      `DELETE FROM vt_session WHERE active_membership_id = ANY($1::uuid[])`,
      [[empA.membresia, uniB.membresia, operC.membresia, empD.membresia, personaE.membEmpA, personaE.membUniB]],
    );
    for (const p of [empA, uniB, operC, empD]) {
      await api.migrador.comoOrg(p.org, `DELETE FROM need WHERE organization_id = $1`, [p.org]);
      await api.migrador.comoOrg(p.org, `DELETE FROM field_origin WHERE organization_id = $1`, [p.org]);
      await api.migrador.comoIdentidad(
        p.identidad,
        `DELETE FROM privacy_request WHERE vt_identity_id = $1`,
        [p.identidad],
      );
      await api.migrador.comoOrg(p.org, `DELETE FROM audit_event WHERE organization_id = $1`, [p.org]);
      await api.migrador.comoOrg(p.org, `DELETE FROM membership WHERE organization_id = $1`, [p.org]);
      await api.migrador.sinTenant(`DELETE FROM vt_identity WHERE id = $1`, [p.identidad]);
      await api.migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [p.persona]);
      await api.migrador.sinTenant(`DELETE FROM organization WHERE id = $1`, [p.org]);
    }
    // Persona E: sus membresías viven en los tenants de A y B, ya retiradas
    // arriba; quedan su identidad y su persona.
    await api.migrador.sinTenant(`DELETE FROM vt_identity WHERE id = $1`, [personaE.identidad]);
    await api.migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [personaE.persona]);
    await api.cerrar();
  });

  it("VT-IAM-RF-002 · una identidad mantiene dos membresías activas simultáneas (positivo)", async () => {
    const contextos = await api.ok<Contexto[]>(await api.pedir("/contexts", personaE.sid));
    const deEmpA = contextos.find((c) => c.organizationId === empA.org);
    const deUniB = contextos.find((c) => c.organizationId === uniB.org);
    expect(contextos.length, "el selector lista exactamente las dos membresías activas").toBe(2);
    expect(deEmpA, "está la membresía de la empresa").toBeDefined();
    expect(deUniB, "está la membresía de la universidad").toBeDefined();
    expect(deEmpA!.role, "rol de la empresa").toBe("representante_empresarial");
    expect(deEmpA!.organizationKind, "tipo de la empresa").toBe("empresa");
    expect(deUniB!.role, "rol de la universidad").toBe("gestor_institucional");
    expect(deUniB!.organizationKind, "tipo de la universidad").toBe("universidad");

    // Ambas son operativas A LA VEZ: la misma identidad entra al dominio por
    // dos sesiones con contextos distintos sin que una anule a la otra.
    const sidEEnEmpA = randomUUID();
    await api.acuñarSesion(sidEEnEmpA, {
      identityId: personaE.identidad,
      displayName: `${MARCA} Persona multi-membresía`,
      organizationId: empA.org,
      membershipId: personaE.membEmpA,
      role: "representante_empresarial",
    });
    await api.ok<{ id: string }>(
      await api.enviar("/needs", sidEEnEmpA, {
        // Calidad en origen: comuna del catálogo (San Carlos) y sector.
        communeCut: "16301", sectorCode: "salud",
        title: `${MARCA} necesidad desde la otra membresía`,
        description: "La segunda membresía simultánea también abre el dominio.",
      }),
      201,
    );
    await api.ok<unknown>(await api.pedir("/capabilities", personaE.sid));
    await api.migrador.sinTenant(`DELETE FROM vt_session WHERE sid_hash = $1`, [hashSid(sidEEnEmpA)]);
  });

  it("VT-IAM-RF-002 · la membresía histórica es una sola fila: revocar y reactivar no duplica (positivo)", async () => {
    const contar = () =>
      api.migrador.comoOrg<{ n: string }>(
        empA.org,
        `SELECT count(*)::text AS n FROM membership
          WHERE vt_identity_id = $1 AND organization_id = $2 AND role = 'representante_empresarial'`,
        [personaE.identidad, empA.org],
      );
    expect(Number((await contar()).rows[0]!.n), "una sola fila antes de revocar").toBe(1);

    // La revocación (acto de la administración; aquí se simula en la base, la
    // vía HTTP se demuestra en el fichero de privilegios con sesión de
    // plataforma). La fila NO se borra: cambia de estado.
    await api.migrador.comoOrg(
      empA.org,
      `UPDATE membership SET status = 'revoked' WHERE id = $1`,
      [personaE.membEmpA],
    );
    const revocada = await api.migrador.comoOrg<{ status: string }>(
      empA.org,
      `SELECT status FROM membership WHERE id = $1`,
      [personaE.membEmpA],
    );
    expect(revocada.rows[0]!.status, "la fila histórica persiste revocada, sin DELETE").toBe("revoked");
    expect(Number((await contar()).rows[0]!.n), "revocar no crea una segunda fila").toBe(1);

    // La reactivación es la MISMA fila: la historia de la membresía es una sola.
    await api.migrador.comoOrg(
      empA.org,
      `UPDATE membership SET status = 'active' WHERE id = $1`,
      [personaE.membEmpA],
    );
    const reactivada = await api.migrador.comoOrg<{ status: string }>(
      empA.org,
      `SELECT status FROM membership WHERE id = $1`,
      [personaE.membEmpA],
    );
    expect(reactivada.rows[0]!.status, "reactivada: misma fila, estado active").toBe("active");
    expect(Number((await contar()).rows[0]!.n), "reactivar tampoco duplica").toBe(1);
  });

  it.skip("VT-IAM-RF-005 · la autorización combina rol, ámbito, relación, atributos, estado del objeto y políticas (xfail #348 · falta ABAC, cuatro de seis medidas)", () => {
    // Estado declarado (scripts/trazabilidad-declarada.mjs): rol y ámbito en
    // active_role_grant; relación en la RLS; estado del objeto en los CHECK
    // del motor; faltan ATRIBUTOS (ABAC) — no hay decisión que condicione a
    // un atributo del sujeto u objeto más allá del rol y del tipo. El día que
    // exista ABAC este skip se convierte en la prueba que lo mide; mientras
    // tanto el `it` ejecutable de abajo fija las dimensiones demostrables.
    expect.unreachable("Pendiente: decisión de autorización condicionada a un atributo (ABAC) que hoy no existe");
  });

  it("VT-IAM-RF-005 · lo demostrable hoy: rol y atributo de la organización van atados en la decisión", async () => {
    // Positivo: rol que registra + organización que es empresa → entra.
    await api.ok<{ id: string }>(
      await api.enviar("/needs", empA.sid, {
        // Calidad en origen: comuna del catálogo (San Carlos) y sector.
        communeCut: "16301", sectorCode: "salud",
        title: `${MARCA} control positivo del rol atado al tipo`,
        description: "Representante empresarial en una empresa registra.",
      }),
      201,
    );
    // Negativo por ROL: gestor institucional (ámbito universidad) no registra.
    const porRol = await api.enviar("/needs", uniB.sid, {
      // Calidad en origen: comuna del catálogo (San Carlos) y sector.
      communeCut: "16301", sectorCode: "salud",
      title: `${MARCA} intento de registro desde universidad`,
      description: "El rol no registra necesidades.",
    });
    expect(porRol.status, "gestor_institucional no registra necesidades").toBe(403);
    expect(((await porRol.json()) as Envelope).error?.code).toBe("VT_AUTH_FORBIDDEN");
    // Negativo por ATRIBUTO: el rol SÍ es representante_empresarial, pero la
    // organización del contexto es una universidad (membresía …016, anterior
    // a la regla de #333). Rol correcto, atributo que no habilita.
    const porAtributo = await api.enviar("/needs", SID_MARIA_016, {
      // Calidad en origen: comuna del catálogo (San Carlos) y sector.
      communeCut: "16301", sectorCode: "salud",
      title: `${MARCA} intento con rol correcto en tipo incorrecto`,
      description: "La organización del contexto no es una empresa.",
    });
    expect(porAtributo.status, "representante en una universidad no registra").toBe(403);
    const cuerpo = (await porAtributo.json()) as Envelope;
    expect(cuerpo.error?.code).toBe("VT_AUTH_FORBIDDEN");
    expect(
      cuerpo.error?.message ?? "",
      "el 403 dice que la organización no es una empresa: la decisión miró el atributo, no sólo el rol",
    ).toMatch(/empresa/i);
  });

  it("VT-IAM-RF-010 · revocar la membresía corta el acceso en la petición siguiente y conserva la atribución histórica", async () => {
    // La necesidad nace con la membresía activa: atribución inicial.
    const creada = await api.ok<{ id: string }>(
      await api.enviar("/needs", empD.sid, {
        // Calidad en origen: comuna del catálogo (San Carlos) y sector.
        communeCut: "16301", sectorCode: "salud",
        title: `${MARCA} necesidad previa a la revocación`,
        description: "Se crea con la membresía activa y queda atribuida a la organización.",
      }),
      201,
    );

    // El acto de revocación (misma simulación de base que arriba).
    await api.migrador.comoOrg(
      empD.org,
      `UPDATE membership SET status = 'revoked' WHERE id = $1`,
      [empD.membresia],
    );

    // 1. La petición SIGUIENTE no entra al dominio.
    const trasRevocar = await api.pedir("/needs", empD.sid);
    expect(trasRevocar.status, "la petición siguiente a la revocación recibe 403").toBe(403);
    expect(((await trasRevocar.json()) as Envelope).error?.code).toBe("VT_CONTEXT_INVALID");

    // 2. La atribución histórica se conserva: la necesidad sigue siendo de su
    //    organización y el evento de creación conserva al actor identidad.
    const necesidad = await api.migrador.comoOrg<{ organization_id: string }>(
      empD.org,
      `SELECT organization_id FROM need WHERE id = $1`,
      [creada.id],
    );
    expect(necesidad.rows[0]!.organization_id, "la necesidad conserva a su organización titular").toBe(empD.org);
    const evento = await api.migrador.comoOrg<{ event_type: string; actor_identity: string }>(
      empD.org,
      `SELECT event_type, actor_identity FROM audit_event
        WHERE subject_type = 'need' AND subject_id = $1 ORDER BY id`,
      [creada.id],
    );
    expect(evento.rows.length, "el evento de creación sigue en la bitácora").toBeGreaterThan(0);
    expect(evento.rows[0]!.event_type).toBe("NeedCreated");
    expect(evento.rows[0]!.actor_identity, "el actor histórico sigue identificado").toBe(empD.identidad);

    // 3. La membresía revocada persiste como fila (historia, no borrado) y la
    //    reactivación devuelve el acceso con la MISMA membresía.
    const fila = await api.migrador.comoOrg<{ status: string }>(
      empD.org,
      `SELECT status FROM membership WHERE id = $1`,
      [empD.membresia],
    );
    expect(fila.rows[0]!.status, "la membresía revocada sigue existiendo").toBe("revoked");
    await api.migrador.comoOrg(
      empD.org,
      `UPDATE membership SET status = 'active' WHERE id = $1`,
      [empD.membresia],
    );
    await api.ok<unknown>(await api.pedir("/needs", empD.sid));
  });

  it("VT-IAM-RF-010 · desactivar la persona corta sus sesiones y la reactivación las restablece", async () => {
    // Control previo: la sesión de D entra al dominio.
    await api.ok<unknown>(await api.pedir("/needs", empD.sid));

    // Desactivación de la PERSONA (la vía HTTP de plataforma se ejercita en
    // el fichero de privilegios; aquí el efecto sobre el acceso).
    await api.migrador.sinTenant(
      `UPDATE person SET deactivated_at = now() WHERE id = $1`,
      [empD.persona],
    );
    const cortada = await api.pedir("/needs", empD.sid);
    expect(cortada.status, "una persona desactivada no tiene sesión: 401, no 403").toBe(401);
    expect(((await cortada.json()) as Envelope).error?.code).toBe("VT_AUTH_REQUIRED");

    // La persona NO se borra: su fila persiste desactivada, con su historia.
    const persona = await api.migrador.sinTenant<{ deactivated_at: string | null; full_name: string }>(
      `SELECT deactivated_at, full_name FROM person WHERE id = $1`,
      [empD.persona],
    );
    expect(persona.rows[0]!.deactivated_at, "la persona persiste desactivada").not.toBeNull();
    expect(persona.rows[0]!.full_name).toContain(MARCA);

    // Reactivar la persona restablece el acceso.
    await api.migrador.sinTenant(`UPDATE person SET deactivated_at = NULL WHERE id = $1`, [empD.persona]);
    await api.ok<unknown>(await api.pedir("/needs", empD.sid));
  });

  it("VT-UX-IAM-001 · la sesión expone el contexto activo con organización, tipo y rol: el dato que la interfaz muestra", async () => {
    const sesion = await api.ok<Sesion>(await api.pedir("/session", empA.sid));
    expect(sesion.activeContext, "hay un contexto activo que mostrar").not.toBeNull();
    expect(sesion.activeContext!.organizationId).toBe(empA.org);
    expect(sesion.activeContext!.organizationName, "el nombre visible distingue la organización").toContain(
      MARCA,
    );
    expect(sesion.activeContext!.organizationKind, "el tipo evita ofrecer lo que no corresponde").toBe("empresa");
    expect(sesion.activeContext!.role).toBe("representante_empresarial");

    // Y para la identidad con dos membresías, el selector las separa por los
    // tres datos que evitan la confusión: organización, tipo y función.
    const contextos = await api.ok<Contexto[]>(await api.pedir("/contexts", personaE.sid));
    const claves = contextos.map((c) => `${c.organizationName}|${c.organizationKind}|${c.role}`).sort();
    expect(new Set(claves).size, "ninguna opción es confundible con otra").toBe(contextos.length);
  });

  it("VT-UX-IAM-001 · activar un contexto conmuta lo que la interfaz muestra (y rota el identificador)", async () => {
    const respuesta = await api.enviar("/contexts/actions/activate", personaE.sid, {
      membershipId: personaE.membEmpA,
    });
    // La cabecera se lee antes de consumir el cuerpo con `ok`.
    const setCookie = respuesta.headers.get("set-cookie");
    const activacion = await api.ok<Sesion & { identityId: string }>(respuesta);
    expect(activacion.activeContext!.organizationId, "el contexto activo pasa a ser la empresa").toBe(empA.org);
    expect(activacion.activeContext!.organizationKind).toBe("empresa");
    expect(activacion.activeContext!.role, "la función mostrada cambia con el contexto").toBe(
      "representante_empresarial",
    );

    // La cookie nueva es la que lleva el contexto: con ella la sesión lee lo
    // mismo que la respuesta de activación prometió.
    expect(setCookie, "activar emite una cookie nueva (rotación al cambiar de contexto)").toBeTruthy();
    const sidNuevo = /vt_sid=([^;]+)/.exec(setCookie!)?.[1];
    expect(sidNuevo, "la cookie trae el identificador rotado").toBeTruthy();
    const sesionNueva = await api.ok<Sesion>(await api.pedir("/session", sidNuevo!));
    expect(sesionNueva.activeContext!.organizationId, "la sesión rotada confirma el contexto nuevo").toBe(
      empA.org,
    );
  });

  it("VT-UX-IAM-001 · pedir un contexto ajeno o revocado es indistinguible de uno inexistente (sin fuga ni confusión)", async () => {
    // María (corpus): su membresía …013 está REVOCADA. No aparece en el
    // selector y pedirla responde lo MISMO que pedir un uuid inventado.
    const contextos = await api.ok<Contexto[]>(await api.pedir("/contexts", SID_MARIA));
    expect(
      contextos.some((c) => c.membershipId === MEMBERSHIP_MARIA_ANDES_REVOKED),
      "la revocada no se ofrece en el selector",
    ).toBe(false);

    const revocada = await api.enviar("/contexts/actions/activate", SID_MARIA, {
      membershipId: MEMBERSHIP_MARIA_ANDES_REVOKED,
    });
    const inventada = await api.enviar("/contexts/actions/activate", SID_MARIA, {
      membershipId: randomUUID(),
    });
    expect(revocada.status, "activar la revocada se deniega").toBe(403);
    expect(inventada.status, "activar la inventada se deniega igual").toBe(403);
    const cuerpoRevocada = (await revocada.json()) as Envelope;
    const cuerpoInventada = (await inventada.json()) as Envelope;
    expect(JSON.stringify(cuerpoRevocada).replace(/"correlationId":"[^"]*"/, ""), "mismo rechazo").toBe(
      JSON.stringify(cuerpoInventada).replace(/"correlationId":"[^"]*"/, ""),
    );
    expect(cuerpoRevocada.error?.code).toBe("VT_CONTEXT_INVALID");
  });
});
