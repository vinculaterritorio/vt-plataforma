/**
 * ACEPTACIÓN — Datos: identificadores estables, ámbito inequívoco, relaciones
 * multiinstitucionales nativas y separación titularidad/responsabilidad/
 * visibilidad (VT-DAT-003, VT-DAT-005, VT-DAT-008, VT-DAT-011 · P0).
 *
 * Fuente de la obligación: definicion/ ANX-01 + ANX-02 (tests/aceptacion/
 * requisitos.json) y las historias de aceptación del backlog
 * (definicion/03_Ejecucion/D1_Backlog/D1_Backlog_P0.csv, VT-ES-0030/0039/0040/
 * 0041 y VT-TST-P0-009/010/048). Las aserciones se escriben contra el
 * criterio, no contra el código:
 *
 *   VT-DAT-003 · «asignar identificadores internos estables a entidades
 *   canónicas»: el identificador nace en el servidor, es un UUID opaco (sin
 *   datos del objeto), y sobrevive intacto a las operaciones: editar el
 *   título no lo cambia, la bitácora referencia el mismo id y la exportación
 *   del historial usa ese mismo identificador.
 *
 *   VT-DAT-005 · «todo dato relevante debe tener ámbito organizacional o
 *   regional inequívoco» (VT-TST-P0-009): la escritura SIN ámbito resuelto la
 *   rechaza la base, no sólo la aplicación; el ámbito se deriva del
 *   RequestContext y un campo organizationId enviado por el cliente no tiene
 *   autoridad; el ámbito regional se apoya en el catálogo oficial del Estado
 *   (regiones con código CUT).
 *
 *   VT-DAT-008 · «soportar relaciones multiinstitucionales de forma nativa»
 *   (VT-TST-P0-048): un proyecto con tres organizaciones participantes existe
 *   UNA sola vez — la participación no duplica ni copia el objeto entre
 *   organizaciones — y cada participante queda registrado con su propio rol.
 *   DISCREPANCIA declarada: la visibilidad del objeto para el participante
 *   «según su rol» (VT-ES-0040) no está implementada — la RLS del proyecto
 *   acota al inquilino dueño y la organización participante recibe 404
 *   indistinguible. Se reporta; la relación nativa sí se demuestra.
 *
 *   VT-DAT-011 · «mantener visibilidad separada de titularidad y
 *   responsabilidad» (VT-ES-0041): cada objeto distingue quién es titular
 *   (organization_id), quién responde operativamente (la revisora del
 *   desafío) y qué audiencia lo ve (visibility). Conceder visibilidad no
 *   concede edición; asumir la revisión no transfiere la titularidad; y los
 *   tres atributos se leen en la ficha del objeto.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createHash, randomUUID } from "node:crypto";
import { arrancar, type AplicacionDePrueba, type PersonaPropia } from "./arnes";

const MARCA = `iam2dat-${Date.now().toString(36)}`;

interface Envelope {
  error?: { code?: string; message?: string; correlationId?: string };
}

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const hashSid = (sid: string) => createHash("sha256").update(sid, "utf8").digest("hex");

describe("Aceptación Datos — VT-DAT-003 · VT-DAT-005 · VT-DAT-008 · VT-DAT-011", () => {
  let api: AplicacionDePrueba;
  let empA: PersonaPropia;
  let uniB: PersonaPropia;
  let operC: PersonaPropia;
  let empD: PersonaPropia;
  /** Otra universidad: su gestor pasa la policy de edición y estampa el 404 de la ajena. */
  let uniF: PersonaPropia;
  let necesidadId = "";
  let capacidadEcosistema = "";
  let capacidadInstitucional = "";
  let desafioId = "";
  let proyectoId = "";

  beforeAll(async () => {
    api = await arrancar(MARCA);
    empA = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Empresa A",
      kind: "empresa",
      rol: "representante_empresarial",
      region: "Ñuble",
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
      region: "Ñuble",
    });
    empD = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Empresa D",
      kind: "empresa",
      rol: "representante_empresarial",
    });
    uniF = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Universidad F",
      kind: "universidad",
      rol: "gestor_institucional",
    });
  });

  afterAll(async () => {
    const sids = [empA.sid, uniB.sid, operC.sid, empD.sid, uniF.sid];
    try {
      for (const sid of sids) {
        await api.migrador.sinTenant(`DELETE FROM vt_session WHERE sid_hash = $1`, [hashSid(sid)]);
      }
      for (const p of [empA, uniB, operC, empD, uniF]) {
        await api.migrador.comoOrg(p.org, `DELETE FROM file_asset WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM challenge WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM capability WHERE organization_id = $1`, [p.org]);
        // Las participaciones en proyectos ajenos se borran en cascada con el
        // proyecto de la dueña (uniB), que va antes que sus hijos.
        await api.migrador.comoOrg(p.org, `DELETE FROM project WHERE organization_id = $1`, [p.org]);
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
      await api.migrador.sinTenant(
        `DELETE FROM vt_session WHERE active_membership_id = ANY($1::uuid[])`,
        [[empA.membresia, uniB.membresia, operC.membresia, empD.membresia, uniF.membresia]],
      );
      await api.migrador.sinTenant(
        `DELETE FROM auth_event WHERE vt_identity_id = ANY($1::uuid[])`,
        [[empA.identidad, uniB.identidad, operC.identidad, empD.identidad, uniF.identidad]],
      );
    } finally {
      await api.cerrar();
    }
  });

  it("VT-DAT-003 · el identificador interno es estable: sobrevive a la edición y ancla la auditoría (positivo)", async () => {
    const creada = await api.ok<{ id: string; visibility: string }>(
      await api.enviar("/needs", empA.sid, {
        title: `${MARCA} identificador estable`,
        description: "El id no cambia cuando cambia el contenido.",
      }),
      201,
    );
    necesidadId = creada.id;
    expect(ES_UUID.test(necesidadId), "el identificador es un UUID del servidor").toBe(true);
    expect(necesidadId, "el identificador no codifica el contenido (opaco)").not.toContain(MARCA);

    // Editar el contenido no toca el identificador.
    const editada = await api.ok<{ id: string }>(
      await api.enviar(
        "/needs/" + necesidadId,
        empA.sid,
        { title: `${MARCA} identificador estable (editado)` },
        "PATCH",
      ),
    );
    expect(editada.id, "la edición conserva el identificador").toBe(necesidadId);

    // La bitácora referencia el MISMO identificador como sujeto.
    const eventos = await api.migrador.comoOrg<{ subject_id: string; event_type: string }>(
      empA.org,
      `SELECT subject_id, event_type FROM audit_event
        WHERE subject_type = 'need' AND subject_id = $1 ORDER BY id`,
      [necesidadId],
    );
    expect(eventos.rows.length, "hay eventos de la necesidad").toBeGreaterThan(0);
    expect(
      eventos.rows.every((e) => e.subject_id === necesidadId),
      "toda la evidencia apunta al mismo identificador estable",
    ).toBe(true);

    // El historial consultable por API usa ese identificador como dirección.
    const historial = await api.ok<Array<{ eventType: string }>>(
      await api.pedir(`/audit/need/${necesidadId}`, empA.sid),
    );
    expect(historial.length, "el historial del objeto se lee bajo su identificador").toBeGreaterThan(0);

    // Y la organización canónica referenciada es la misma id de siempre.
    const fila = await api.migrador.comoOrg<{ organization_id: string }>(
      empA.org,
      `SELECT organization_id FROM need WHERE id = $1`,
      [necesidadId],
    );
    expect(fila.rows[0]!.organization_id, "la referencia a la organización es su id estable").toBe(empA.org);
  });

  it("VT-DAT-005 · la base rechaza la escritura sin ámbito: el ámbito no es opcional (negativo, VT-TST-P0-009)", async () => {
    // Sin inquilino resuelto, la política RLS del WITH CHECK rechaza el
    // INSERT: el ámbito lo exige la base, no sólo la aplicación.
    let mensaje = "";
    try {
      await api.migrador.sinTenant(
        `INSERT INTO need (id, organization_id, title, description)
         VALUES ($1, $2, $3, $4)`,
        [randomUUID(), empA.org, `${MARCA} sin ámbito`, "Esta fila no debe poder existir."],
      );
    } catch (e) {
      mensaje = (e as Error).message;
    }
    expect(mensaje, "el INSERT sin ámbito se rechaza").toMatch(/row-level security|violates/i);
  });

  it("VT-DAT-005 · el ámbito se deriva del contexto: un organizationId del cliente no tiene autoridad (positivo + negativo)", async () => {
    // El cuerpo intenta apuntar la necesidad a otra organización; el servidor
    // deriva el ámbito de su propio contexto y el campo intruso no manda.
    const creada = await api.ok<{ id: string }>(
      await api.enviar("/needs", empA.sid, {
        title: `${MARCA} ámbito derivado del contexto`,
        description: "El organizationId del cuerpo no tiene autoridad.",
        organizationId: uniB.org,
      }),
      201,
    );
    const fila = await api.migrador.comoOrg<{ organization_id: string }>(
      empA.org,
      `SELECT organization_id FROM need WHERE id = $1`,
      [creada.id],
    );
    expect(fila.rows[0]!.organization_id, "el ámbito real es el de la organización del contexto").toBe(empA.org);
    const ajena = await api.migrador.comoOrg<{ n: string }>(
      uniB.org,
      `SELECT count(*)::text AS n FROM need WHERE id = $1`,
      [creada.id],
    );
    expect(Number(ajena.rows[0]!.n), "para el inquilino apuntado por el cliente el objeto no existe").toBe(0);
  });

  it("VT-DAT-005 · el ámbito regional es inequívoco: la organización declara región y el catálogo es el oficial del Estado", async () => {
    const fila = await api.migrador.sinTenant<{ region: string | null }>(
      `SELECT region FROM organization WHERE id = $1`,
      [empA.org],
    );
    expect(fila.rows[0]!.region, "la organización declara su región con el nombre del catálogo").toBe("Ñuble");

    // El catálogo territorial no es texto libre: cada región trae su código.
    const regiones = await api.ok<Array<{ codigo: string; nombre: string; nombreCorto: string }>>(
      await api.pedir("/territorio/regiones", empA.sid),
    );
    const nuble = regiones.find((r) => r.nombre === "Ñuble");
    expect(nuble, "la región declarada existe en el catálogo oficial con su mismo nombre").toBeDefined();
    expect(nuble!.codigo, "la región se identifica con código numérico (CUT), inequívoco").toBe("16");
    expect(regiones.every((r) => /^\d{2}$/.test(r.codigo)), "ninguna región queda sin código").toBe(true);
  });

  it("VT-DAT-008 · un proyecto con tres organizaciones participantes existe una sola vez, cada una con su rol (positivo)", async () => {
    const proyecto = await api.ok<{ id: string }>(
      await api.enviar("/projects", uniB.sid, { title: `${MARCA} proyecto multiinstitucional` }),
      201,
    );
    proyectoId = proyecto.id;

    // Dos participantes con papeles propios, sobre el MISMO objeto.
    await api.ok(await api.enviar(`/projects/${proyectoId}/organizations`, uniB.sid, {
      organizationId: empD.org,
      role: "coejecutora",
    }), 201);
    await api.ok(await api.enviar(`/projects/${proyectoId}/organizations`, uniB.sid, {
      organizationId: operC.org,
      role: "beneficiaria",
    }), 201);

    // El objeto existe una sola vez: una fila de proyecto, dos de participación.
    const filas = await api.migrador.comoOrg<{ n: string }>(
      uniB.org,
      `SELECT count(*)::text AS n FROM project WHERE id = $1`,
      [proyectoId],
    );
    expect(Number(filas.rows[0]!.n), "el proyecto existe una sola vez (sin copias entre organizaciones)").toBe(1);
    const participaciones = await api.migrador.comoOrg<{ n: string; organization_id: string }>(
      uniB.org,
      `SELECT count(*)::text AS n, count(DISTINCT organization_id)::text AS organization_id
         FROM project_organization WHERE project_id = $1`,
      [proyectoId],
    );
    expect(Number(participaciones.rows[0]!.n), "dos participaciones registradas").toBe(2);
    expect(Number(participaciones.rows[0]!.organization_id), "cada participante es una organización distinta").toBe(2);

    // La ficha del proyecto las lista con su papel.
    const listado = await api.ok<Array<{ organizationId: string; role: string }>>(
      await api.pedir(`/projects/${proyectoId}/organizations`, uniB.sid),
    );
    expect(listado.map((p) => `${p.organizationId}|${p.role}`).sort()).toEqual([
      `${empD.org}|coejecutora`,
      `${operC.org}|beneficiaria`,
    ].sort());

    // Sumar una participante queda auditado con su papel.
    const eventos = await api.migrador.comoOrg<{ event_type: string; detail: { disposition?: string } }>(
      uniB.org,
      `SELECT event_type, detail FROM audit_event
        WHERE subject_type = 'project' AND subject_id = $1
          AND event_type = 'ProjectOrganizationAdded' ORDER BY id`,
      [proyectoId],
    );
    expect(eventos.rows.length, "cada alta de participante dejó su evento").toBe(2);
    expect(eventos.rows.map((e) => e.detail.disposition).sort()).toEqual(["beneficiaria", "coejecutora"]);
  });

  it("VT-DAT-008 · la participación no expone el resto del tenant ajeno (negativo + discrepancia declarada)", async () => {
    // La dueña ve su proyecto; el participante NO lo ve: la RLS acota el
    // proyecto a su organización titular. El 404 es indistinguible de uno
    // inexistente — no se filtra nada del tenant de uniB.
    const porParticipante = await api.pedir(`/projects/${proyectoId}`, empD.sid);
    const inventado = await api.pedir(`/projects/${randomUUID()}`, empD.sid);
    expect(porParticipante.status, "el participante no lee el proyecto compartido (hoy)").toBe(404);
    expect(inventado.status, "un proyecto inventado responde igual").toBe(404);

    // Y el listado del participante no lo trae: su catálogo sigue siendo sólo
    // el suyo.
    const listado = await api.ok<Array<{ id: string }>>(await api.pedir("/projects", empD.sid));
    expect(
      listado.some((p) => p.id === proyectoId),
      "el proyecto ajeno ni siquiera aparece en el listado del participante",
    ).toBe(false);

    // DISCREPANCIA (se reporta, no se adapta): VT-ES-0040/VT-TST-P0-048 piden
    // que «cada participante vea el objeto compartido según su rol». La
    // relación multiinstitucional es nativa y sin duplicación, pero la
    // visibilidad del participante sobre el objeto no está implementada.
  });

  it("VT-DAT-011 · titularidad y audiencia son atributos separados: visibilidad de ecosistema concede lectura, no edición (positivo + negativo)", async () => {
    // Titular: uniB crea una capacidad (nace institucional = audiencia propia).
    const propia = await api.ok<{ id: string; visibility: string; organizationId?: string }>(
      await api.enviar("/capabilities", uniB.sid, {
        subjectType: "organizacion",
        title: `${MARCA} capacidad de ecosistema`,
      }),
      201,
    );
    capacidadEcosistema = propia.id;

    // La ficha de la titular muestra los atributos: organización y visibilidad.
    const fichaPropia = await api.ok<{ id: string; visibility: string }>(
      await api.pedir(`/capabilities/${capacidadEcosistema}`, uniB.sid),
    );
    expect(fichaPropia.visibility, "la audiencia inicial es la propia organización").toBe("institucional");

    // Cambiar la audiencia a ecosistema es un acto explícito de la titular.
    await api.ok(
      await api.enviar(
        `/capabilities/${capacidadEcosistema}/visibility`,
        uniB.sid,
        { visibility: "ecosistema" },
        "PATCH",
      ),
    );

    // La audiencia ajena SÍ la ve…
    const leidaAjena = await api.ok<{ id: string; visibility: string }>(
      await api.pedir(`/capabilities/${capacidadEcosistema}`, empA.sid),
    );
    expect(leidaAjena.id, "la visibilidad de ecosistema concede la lectura ajena").toBe(capacidadEcosistema);
    expect(leidaAjena.visibility, "la audiencia concedida se declara en la ficha").toBe("ecosistema");

    // …pero la visibilidad concedida NO implica derechos de edición. El
    // editor ajeno es una universidad distinta: pasa la policy de rol (gestor
    // institucional en universidad) y la que frena es la titularidad — la
    // fila ajena afecta cero y responde 404 indistinguible de inexistente.
    const editarAjena = await api.enviar(
      `/capabilities/${capacidadEcosistema}`,
      uniF.sid,
      { title: `${MARCA} intrusión en capacidad ajena` },
      "PATCH",
    );
    const editarInventada = await api.enviar(`/capabilities/${randomUUID()}`, uniF.sid, {
      title: `${MARCA} intrusión en capacidad inventada`,
    }, "PATCH");
    expect(editarAjena.status, "la edición ajena se deniega").toBe(404);
    expect(editarInventada.status, "la inventada responde igual").toBe(404);

    // Con la audiencia institucional, ni siquiera la lectura: la ajena no la ve.
    const institucional = await api.ok<{ id: string }>(
      await api.enviar("/capabilities", uniB.sid, {
        subjectType: "organizacion",
        title: `${MARCA} capacidad institucional`,
      }),
      201,
    );
    capacidadInstitucional = institucional.id;
    const leerInstitucional = await api.pedir(`/capabilities/${capacidadInstitucional}`, empA.sid);
    expect(leerInstitucional.status, "con audiencia institucional la ajena es inexistente").toBe(404);

    // La titularidad no se movió con nada de lo anterior.
    const fila = await api.migrador.comoOrg<{ organization_id: string }>(
      uniB.org,
      `SELECT organization_id FROM capability WHERE id = $1`,
      [capacidadEcosistema],
    );
    expect(fila.rows[0]!.organization_id, "la titularidad sigue siendo de quien creó la capacidad").toBe(uniB.org);
  });

  it("VT-DAT-011 · asumir la revisión no transfiere la titularidad: el desafío sigue siendo de quien lo puso (positivo + negativo)", async () => {
    // Titular: empA crea su desafío y lo envía a revisión.
    const desafio = await api.ok<{ id: string; status: string }>(
      await api.enviar("/challenges", empA.sid, {
        title: `${MARCA} desafío con revisión`,
        objective: "Objetivo medible del desafío.",
        scope: "Alcance territorial del desafío.",
      }),
      201,
    );
    desafioId = desafio.id;
    const enviado = await api.ok<{ status: string }>(
      await api.enviar(`/challenges/${desafioId}/actions/submit`, empA.sid),
    );
    expect(enviado.status, "el desafío queda en revisión").toBe("submitted");

    // Responsabilidad: la Secretaría Técnica (operador de la región) lo LEE
    // y DECIDE, sin que la titularidad se mueva.
    const leidoPorRevisora = await api.ok<{ id: string; status: string }>(
      await api.pedir(`/challenges/${desafioId}`, operC.sid),
    );
    expect(leidoPorRevisora.id, "quien revisa lee lo enviado").toBe(desafioId);
    const decision = await api.ok<{ status: string }>(
      await api.enviar(`/challenges/${desafioId}/actions/review`, operC.sid, { outcome: "admisible" }),
    );
    expect(decision.status, "el resultado de la revisión queda registrado").toBe("admissible");

    // La titularidad NO se transfirió: el desafío sigue siendo de empA.
    const fila = await api.migrador.comoOrg<{ organization_id: string; reviewed_by: string | null }>(
      empA.org,
      `SELECT organization_id, reviewed_by FROM challenge WHERE id = $1`,
      [desafioId],
    );
    expect(fila.rows[0]!.organization_id, "revisar no transfiere la titularidad").toBe(empA.org);
    expect(fila.rows[0]!.reviewed_by, "la revisión queda atribuida a quien decidió").toBe(operC.identidad);

    // Audiencia limitada: una tercera organización no ve el desafío…
    const tercera = await api.pedir(`/challenges/${desafioId}`, uniB.sid);
    expect(tercera.status, "quien no es titular ni revisora ni fue invitada no lo ve").toBe(404);

    // …y la responsabilidad concedida NO es edición: la revisora no puede
    // editar el borrador del titular (su rol no lleva challenge.create).
    const editarPorRevisora = await api.enviar(
      `/challenges/${desafioId}`,
      operC.sid,
      { title: `${MARCA} intrusión de la revisora` },
      "PATCH",
    );
    expect(editarPorRevisora.status, "revisar no concede edición").toBe(403);
    expect(((await editarPorRevisora.json()) as Envelope).error?.code).toBe("VT_AUTH_FORBIDDEN");
  });
});
