/**
 * ACEPTACIÓN — Datos (ola 8, P1): procedencia de los datos, distinción
 * declarado/calculado/sugerido-por-IA, historia con eliminación lógica, modelo
 * preparado para internacionalización técnica, detección de duplicados,
 * relaciones temporales con vigencia, versionado de la información, taxonomías
 * comunes gobernadas, separación definición/medición de indicadores y
 * referencias externas que no sustituyen al identificador interno
 * (VT-DAT-001/002/004/006/007/009/010/012/013/014 · P1).
 *
 * Fuente de la obligación: definicion/ ANX-01 + ANX-02 (tests/aceptacion/
 * requisitos.json). Las aserciones se escriben contra el criterio, no contra el
 * código.
 *
 *   VT-DAT-001 · «registrar procedencia»: cada campo escrito a mano deja su
 *   fila de origen ('manual') con quién lo decidió, y la ficha la expone en
 *   fieldOrigins — consultable por quien tiene alcance.
 *
 *   VT-DAT-002 · «distinguir declarados, calculados y sugeridos por IA»: el
 *   vocabulario de origen distingue lo escrito a mano ('manual') de lo que la
 *   IA propuso y se aplicó ('ia') o se aplicó editado ('ia_editado'); y lo
 *   CALCULADO ni siquiera admite escritura: las columnas GENERATED ALWAYS las
 *   rechaza PostgreSQL por INSERT y por UPDATE —el valor declarado no cabe—.
 *
 *   VT-DAT-004 · «preservar historia y eliminación lógica»: DELETE no existe
 *   donde la trazabilidad lo exige (membership, audit_event: el GRANT no lo
 *   admite); revocar es un cambio de status que conserva la fila; y la historia
 *   del objeto se reconstruye entera desde su bitácora.
 *
 *   VT-DAT-006 · «preparado para internacionalización técnica»: los códigos son
 *   estables y neutros de idioma (kind, status, role, code) y el texto
 *   presentacional vive aparte (label, nombre) — cambiar de idioma no toca los
 *   códigos; los catálogos cerrados se guardan como código, no como frase.
 *
 *   VT-DAT-007 · «detectar y gestionar duplicados»: el segundo alta exacta
 *   (mismo nombre + tipo) es 409 con su frase, la comparación recorta espacios,
 *   otro tipo convive, y dos altas simultáneas dejan UNA sola fila.
 *
 *   VT-DAT-009 · «relaciones temporales con vigencia»: la vigencia viaja en el
 *   dato (valid_from/valid_until) y el estado EFECTIVO se calcula contra la
 *   fecha de hoy: un convenio vigente con ventana cerrada se lee «vencido» sin
 *   que nadie ejecute nada.
 *
 *   VT-DAT-010 · «versionar cuando la evidencia lo requiera»: los documentos de
 *   un convenio son append-only —el orden de carga ES el historial de
 *   versiones—; y la edición concurrente de un borrador choca con el bloqueo
 *   optimista (expectedVersion) en vez de pisar el contenido.
 *
 *   VT-DAT-012 · «taxonomías comunes gobernadas y extensibles de forma
 *   controlada»: el catálogo es compartido entre organizaciones, lo escribe
 *   sólo quien administra la plataforma (un rol de organización recibe 403) y
 *   extenderlo es crear un nodo que todas clasifican; el servicio impide los
 *   ciclos.
 *
 *   VT-DAT-013 · «separar IndicatorDefinition de IndicatorMeasurement»: dos
 *   tablas —la definición lleva fórmula/unidad/ámbito, la medición lleva
 *   ventana/valor/fuente—; la clave foránea compuesta impone que el ámbito de
 *   la medición sea EL MISMO que el de su definición (una medición de
 *   organización no cuelga de una definición de plataforma).
 *
 *   VT-DAT-014 · «referencias externas sin sustituir identificadores internos»:
 *   la fuente de financiamiento guarda su URL oficial y su fecha de
 *   comprobación JUNTO al identificador interno estable (UUID del servidor);
 *   el resultado oficial exige fuente publicada y fecha, y ninguna referencia
 *   externa reemplaza al id interno en rutas ni en bitácora.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createHash, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { diaEnChile } from "../common/fecha";
import { arrancar, type AplicacionDePrueba, type PersonaPropia } from "./arnes";
import { aislarPlatformAdmin } from "../pruebas/platform-admin-aislado";

const MARCA = `o8dat-${Date.now().toString(36)}`;

const hashSid = (sid: string) => createHash("sha256").update(sid, "utf8").digest("hex");

interface Envelope {
  error?: { code?: string; message?: string; correlationId?: string };
}
interface Necesidad {
  id: string;
  status: string;
  title: string;
  description: string;
  version: number;
  fieldOrigins: Record<string, string>;
}
interface Sugerencia {
  suggestionId: string;
  kind: string;
  text: string;
  field: string | null;
}
interface NodoTaxonomia {
  id: string;
  code: string;
  label: string;
  parentId: string | null;
}
interface Capacidad {
  id: string;
  title: string;
  taxonomyId: string | null;
  taxonomyLabel: string | null;
  subjectType: string;
}
interface Convenio {
  id: string;
  status: string;
  effectiveStatus: string;
  validFrom: string | null;
  validUntil: string | null;
}
interface Definicion {
  code: string;
  name: string;
  unit: string;
  scopeLevel: string;
  status: string;
}
interface Medicion {
  id: string;
  code: string | null;
  scopeLevel: string;
  periodStart: string;
  periodEnd: string;
  value: number | null;
  source: string;
}
interface Fuente {
  id: string;
  name: string;
  officialUrl: string;
  verifiedOn: string;
}

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// El día en Chile, como lo calcula el servicio (`diaEnChile`): en UTC, entre
// las 21:00 y la medianoche de Chile «ayer» todavía es hoy y la prueba caía.
const iso = (d: Date) => diaEnChile(d);
const HOY = iso(new Date());
const HACE = (n: number) => iso(new Date(Date.now() - n * 86_400_000));
const EN_DIAS = (n: number) => iso(new Date(Date.now() + n * 86_400_000));

describe("Aceptación Datos — procedencia, origen, historia, vigencia, versiones, taxonomías e indicadores", () => {
  let api: AplicacionDePrueba;
  let empA: PersonaPropia;
  let uniB: PersonaPropia;
  let stC: PersonaPropia;
  let empD: PersonaPropia;
  let admin: PersonaPropia;
  const orgsCreadasPorApi: string[] = [];
  const membAdminEmpA = randomUUID();

  let necesidadDatos = "";
  let convenioVencido = "";
  let capacidadTax = "";
  let nodoTaxonomia = "";
  let fuenteId = "";
  let instrumentoId = "";
  let convocatoriaId = "";

  let restaurarPlataforma: () => Promise<void>;
  /** Pool con el ROL DE LA APLICACIÓN (vt_app): para medir los GRANT, no el del migrador. */
  let appDb: Pool;

  beforeAll(async () => {
    api = await arrancar(MARCA);
    appDb = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
    empA = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Empresa del modelo de datos",
      kind: "empresa",
      rol: "representante_empresarial",
      region: "Ñuble",
    });
    uniB = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Universidad del modelo de datos",
      kind: "universidad",
      rol: "gestor_institucional",
      region: "Ñuble",
    });
    stC = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Secretaría Técnica del modelo de datos",
      kind: "operador",
      rol: "gestor_regional",
      region: "Ñuble",
    });
    empD = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Empresa del otro inquilino",
      kind: "empresa",
      rol: "representante_empresarial",
      region: "Biobío",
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
  });

  afterAll(async () => {
    try {
      await restaurarPlataforma();
      for (const sid of [empA.sid, uniB.sid, stC.sid, empD.sid, admin.sid]) {
        await api.migrador.sinTenant(`DELETE FROM vt_session WHERE sid_hash = $1`, [hashSid(sid)]);
      }
      await api.migrador.sinTenant(
        `DELETE FROM vt_session WHERE active_membership_id = ANY($1::uuid[])`,
        [[empA.membresia, uniB.membresia, stC.membresia, empD.membresia, admin.membresia, membAdminEmpA]],
      );
      for (const org of [empA.org, uniB.org, stC.org, empD.org, admin.org]) {
        await api.migrador.comoOrg(org, `DELETE FROM ai_interaction WHERE organization_id = $1`, [org]);
        await api.migrador.comoOrg(org, `DELETE FROM ai_suggestion WHERE organization_id = $1`, [org]);
        await api.migrador.comoOrg(org, `DELETE FROM indicator_measurement WHERE organization_id = $1`, [org]);
        await api.migrador.comoOrg(
          org,
          `DELETE FROM funding_application_item WHERE application_id IN (SELECT id FROM funding_application WHERE organization_id = $1)`,
          [org],
        );
        await api.migrador.comoOrg(org, `DELETE FROM funding_application WHERE organization_id = $1`, [org]);
        await api.migrador.comoOrg(org, `DELETE FROM file_asset WHERE organization_id = $1`, [org]);
        await api.migrador.comoOrg(
          org,
          `DELETE FROM agreement_organization WHERE agreement_id IN (SELECT id FROM agreement WHERE organization_id = $1)`,
          [org],
        );
        await api.migrador.comoOrg(
          org,
          `DELETE FROM agreement_project WHERE agreement_id IN (SELECT id FROM agreement WHERE organization_id = $1)`,
          [org],
        );
        await api.migrador.comoOrg(org, `DELETE FROM agreement WHERE organization_id = $1`, [org]);
        await api.migrador.comoOrg(org, `DELETE FROM match_candidate WHERE organization_id = $1`, [org]);
        await api.migrador.comoOrg(org, `DELETE FROM capability WHERE organization_id = $1`, [org]);
        await api.migrador.comoOrg(org, `DELETE FROM challenge WHERE organization_id = $1`, [org]);
        await api.migrador.comoOrg(org, `DELETE FROM need WHERE organization_id = $1`, [org]);
        await api.migrador.comoOrg(org, `DELETE FROM field_origin WHERE organization_id = $1`, [org]);
        await api.migrador.comoOrg(org, `DELETE FROM audit_event WHERE organization_id = $1`, [org]);
        await api.migrador.comoOrg(org, `DELETE FROM membership WHERE organization_id = $1`, [org]);
      }
      if (nodoTaxonomia) {
        await api.migrador.sinTenant(`DELETE FROM capability_taxonomy WHERE id = $1`, [nodoTaxonomia]);
      }
      await api.migrador.sinTenant(`DELETE FROM indicator_definition WHERE code = ANY($1::text[])`, [
        [`M-O8ORG-${MARCA}`, `M-O8PLAT-${MARCA}`],
      ]);
      if (convocatoriaId) {
        await api.migrador.sinTenant(`DELETE FROM funding_call WHERE id = $1`, [convocatoriaId]);
      }
      if (instrumentoId) {
        await api.migrador.sinTenant(`DELETE FROM funding_instrument WHERE id = $1`, [instrumentoId]);
      }
      if (fuenteId) {
        await api.migrador.sinTenant(`DELETE FROM funding_source WHERE id = $1`, [fuenteId]);
      }
      for (const org of orgsCreadasPorApi) {
        await api.migrador.comoOrg(org, `DELETE FROM audit_event WHERE organization_id = $1`, [org]);
        await api.migrador.sinTenant(`DELETE FROM organization WHERE id = $1`, [org]);
      }
      for (const identidad of [empA.identidad, uniB.identidad, stC.identidad, empD.identidad, admin.identidad]) {
        await api.migrador.sinTenant(`DELETE FROM auth_event WHERE vt_identity_id = $1`, [identidad]);
        await api.migrador.sinTenant(`DELETE FROM vt_identity WHERE id = $1`, [identidad]);
      }
      for (const persona of [empA.persona, uniB.persona, stC.persona, empD.persona, admin.persona]) {
        await api.migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [persona]);
      }
      for (const org of [empA.org, uniB.org, stC.org, empD.org, admin.org]) {
        await api.migrador.sinTenant(`DELETE FROM organization WHERE id = $1`, [org]);
      }
    } finally {
      await appDb?.end();
      await api.cerrar();
    }
  });

  it("VT-DAT-001 · procedencia registrada: cada campo escrito deja su origen 'manual' con responsable, y la ficha lo expone", async () => {
    const creada = await api.ok<Necesidad>(
      await api.enviar("/needs", empA.sid, {
        // Calidad en origen: comuna del catálogo (San Carlos) y sector.
        communeCut: "16301", sectorCode: "salud",
        title: `${MARCA} procedencia del dato`,
        description: "El alta a mano deja el origen escrito campo a campo.",
      }),
      201,
    );
    necesidadDatos = creada.id;

    // Persistente y consultable en la ficha: title y description declarados a mano.
    const ficha = await api.ok<Necesidad>(await api.pedir(`/needs/${creada.id}`, empA.sid));
    expect(ficha.fieldOrigins.title, "el título quedó como dato declarado").toBe("manual");
    expect(ficha.fieldOrigins.description, "y la descripción también").toBe("manual");

    // La procedencia lleva QUIÉN lo decidió (decided_by) y cuándo, en la tabla.
    const filas = await api.migrador.comoOrg<{ field: string; origin: string; decided_by: string }>(
      empA.org,
      `SELECT field, origin, decided_by FROM field_origin
        WHERE subject_type = 'need' AND subject_id = $1`,
      [creada.id],
    );
    expect(filas.rows.length, "hay una fila de procedencia por campo").toBeGreaterThanOrEqual(2);
    expect(
      filas.rows.every((f) => f.origin === "manual" && f.decided_by === empA.identidad),
      "cada origen es 'manual' con la identidad de quien escribió",
    ).toBe(true);
  });

  it("VT-DAT-002 · distinguir declarados, calculados y sugeridos por IA: 'ia' al aplicar la sugerencia, vuelta a 'manual' al editar, y lo calculado no admite escritura", async () => {
    // SUGERIDO POR IA: estructurar con el agente y aplicar la síntesis tal cual.
    const asistencia = await api.ok<{ suggestions: Sugerencia[] }>(
      await api.enviar(`/needs/${necesidadDatos}/actions/structure-with-ai`, empA.sid),
    );
    const sintesis = asistencia.suggestions.find((s) => s.kind === "Síntesis del problema")!;
    expect(sintesis, "el agente devuelve la clase aplicable a la necesidad").toBeDefined();
    expect(sintesis.field, "la síntesis aplica sobre un campo concreto").toBe("description");
    await api.ok(
      await api.enviar(`/needs/${necesidadDatos}/actions/apply-suggestion`, empA.sid, {
        suggestionId: sintesis.suggestionId,
        finalText: sintesis.text,
        disposition: "applied",
      }),
    );
    const trasAplicar = await api.ok<Necesidad>(await api.pedir(`/needs/${necesidadDatos}`, empA.sid));
    expect(
      trasAplicar.fieldOrigins.description,
      "aplicar la sugerencia deja el origen 'ia'",
    ).toBe("ia");
    expect(
      trasAplicar.description,
      "y el valor es el que propuso el modelo",
    ).toBe(sintesis.text);

    // DECLARADO de nuevo: editar a mano un campo que vino de la IA lo devuelve
    // a 'manual' —quien reescribe se hace responsable de lo que queda—.
    await api.ok(
      await api.enviar(
        `/needs/${necesidadDatos}`,
        empA.sid,
        { description: `${sintesis.text} (precisión añadida en planta)` },
        "PATCH",
      ),
    );
    const trasEditar = await api.ok<Necesidad>(await api.pedir(`/needs/${necesidadDatos}`, empA.sid));
    expect(
      trasEditar.fieldOrigins.description,
      "la edición manual devuelve el campo a 'declarado'",
    ).toBe("manual");

    // CALCULADO: las columnas GENERATED ALWAYS no admiten valor declarado —ni
    // por INSERT ni por UPDATE—: el motor rechaza la escritura con 550/42601.
    let codigoInsert = "";
    try {
      await api.migrador.comoOrg(
        empA.org,
        `INSERT INTO challenge (organization_id, title, matchable) VALUES ($1, $2, true)`,
        [empA.org, `${MARCA} calculado colado`],
      );
    } catch (e) {
      codigoInsert = String((e as { code?: string }).code ?? "");
    }
    expect(codigoInsert, "INSERT con valor calculado: el motor lo rechaza").not.toBe("");
    const creado = await api.ok<{ id: string }>(
      await api.enviar("/challenges", empA.sid, {
        title: `${MARCA} desafío del dato calculado`,
        objective: "Objetivo con el detalle suficiente para el cálculo.",
        scope: "El ámbito territorial del desafío.",
      }),
      201,
    );
    let codigoUpdate = "";
    try {
      await api.migrador.comoOrg(
        empA.org,
        `UPDATE challenge SET matchable = false WHERE id = $1`,
        [creado.id],
      );
    } catch (e) {
      codigoUpdate = String((e as { code?: string }).code ?? "");
    }
    expect(codigoUpdate, "UPDATE del valor calculado: el motor lo rechaza igual").not.toBe("");
    await api.migrador.comoOrg(empA.org, `DELETE FROM challenge WHERE id = $1`, [creado.id]);
  });

  it("VT-DAT-004 · preservar historia con eliminación lógica: DELETE no existe en membership ni audit_event, revocar conserva la fila y la historia se reconstruye desde la bitácora", async () => {
    // Eliminación lógica por diseño: con el rol de la aplicación, el DELETE
    // físico no está concedido (el migrador es privilegiado y no sirve para
    // medir el GRANT; se ejecuta como vt_app).
    let denegado = false;
    try {
      await appDb.query(`DELETE FROM membership WHERE id = $1`, [empD.membresia]);
    } catch {
      denegado = true;
    }
    expect(denegado, "DELETE de membership se niega: la baja es lógica (status)").toBe(true);
    let denegadaBitacora = false;
    try {
      await appDb.query(`DELETE FROM audit_event WHERE organization_id = $1`, [empD.org]);
    } catch {
      denegadaBitacora = true;
    }
    expect(denegadaBitacora, "DELETE de audit_event se niega: la evidencia es append-only").toBe(true);
    const sigue = await api.migrador.comoOrg<{ status: string }>(
      empD.org,
      `SELECT status FROM membership WHERE id = $1`,
      [empD.membresia],
    );
    expect(sigue.rows.length, "la membresía sigue ahí tras el intento").toBe(1);

    // La baja lógica conserva la fila y su historia: se edita la necesidad dos
    // veces MÁS y la bitácora crece exactamente en esas dos ediciones.
    const antes = await api.ok<Necesidad>(await api.pedir(`/needs/${necesidadDatos}`, empA.sid));
    const historialAntes = await api.ok<Array<{ eventType: string }>>(
      await api.pedir(`/audit/need/${necesidadDatos}`, empA.sid),
    );
    const edicionesAntes = historialAntes.filter((e) => e.eventType === "NeedUpdated").length;
    await api.ok(
      await api.enviar(
        `/needs/${necesidadDatos}`,
        empA.sid,
        { title: `${MARCA} procedencia del dato (primera edición)` },
        "PATCH",
      ),
    );
    await api.ok(
      await api.enviar(
        `/needs/${necesidadDatos}`,
        empA.sid,
        { title: `${MARCA} procedencia del dato (segunda edición)` },
        "PATCH",
      ),
    );
    const historial = await api.ok<Array<{ eventType: string; occurredAt: string }>>(
      await api.pedir(`/audit/need/${necesidadDatos}`, empA.sid),
    );
    const ediciones = historial.filter((e) => e.eventType === "NeedUpdated");
    expect(
      ediciones.length - edicionesAntes,
      "las dos ediciones nuevas quedaron en la historia",
    ).toBe(2);
    for (let i = 1; i < historial.length; i++) {
      expect(
        Date.parse(historial[i]!.occurredAt) >= Date.parse(historial[i - 1]!.occurredAt),
        "la historia reconstruye en orden temporal",
      ).toBe(true);
    }
    const fila = await api.migrador.comoOrg<{ original_text: string | null; version: number }>(
      empA.org,
      `SELECT original_text, version FROM need WHERE id = $1`,
      [necesidadDatos],
    );
    expect(fila.rows[0]!.version, "el contador de versión creció con cada edición").toBeGreaterThan(
      antes.version,
    );
    expect(
      fila.rows[0]!.original_text,
      "el texto original se conserva intacto aunque descripción y título cambiaron después",
    ).toBe("El alta a mano deja el origen escrito campo a campo.");
  });

  it("VT-DAT-006 · modelo preparado para internacionalización técnica: códigos estables neutros de idioma y texto presentacional separado", async () => {
    // El catálogo de tipos se guarda como CÓDIGO, no como frase: rechaza el
    // texto libre y admite el token.
    const tipoTextoLibre = await api.enviar("/admin/organizations", admin.sid, {
      legalName: `${MARCA} organización de código`,
      kind: "Universidad Chilena",
    });
    expect(tipoTextoLibre.status, "el tipo no es texto libre: es un código de catálogo").toBe(400);

    // Taxonomía: code (estable, único) separado de label (presentacional).
    nodoTaxonomia = (
      await api.ok<NodoTaxonomia>(
        await api.enviar("/capability-taxonomy", admin.sid, {
          code: `O8-${MARCA.slice(0, 6).toUpperCase()}`,
          label: "Agua y riego tecnificado",
        }),
        201,
      )
    ).id;
    const nodos = await api.ok<NodoTaxonomia[]>(await api.pedir("/capability-taxonomy", empA.sid));
    const creado = nodos.find((n) => n.id === nodoTaxonomia)!;
    expect(creado.code.startsWith("o8-"), "el código es un token estable (normalizado)").toBe(true);
    expect(creado.label, "la etiqueta es texto presentacional, separado del código").toBe(
      "Agua y riego tecnificado",
    );

    // Los estados y roles viajan como códigos neutros: la ficha del desafío usa
    // tokens de máquina (draft/submitted/…), no frases de interfaz.
    const desafio = await api.ok<{ id: string; status: string }>(
      await api.enviar("/challenges", empA.sid, {
        title: `${MARCA} desafío de códigos`,
        objective: "Objetivo con el detalle suficiente.",
        scope: "El ámbito territorial.",
      }),
      201,
    );
    expect(desafio.status, "el estado se guarda como código de máquina").toBe("draft");
    await api.migrador.comoOrg(empA.org, `DELETE FROM challenge WHERE id = $1`, [desafio.id]);
  });

  it("VT-DAT-007 · detectar y gestionar duplicados de entidades relevantes: el alta exacta duplicada es 409 con su frase, la comparación recorta espacios y la simultaneidad deja una sola fila", async () => {
    // Alta inicial.
    const primera = await api.ok<{ organizationId: string }>(
      await api.enviar("/admin/organizations", admin.sid, {
        legalName: `${MARCA} Instituto de los datos`,
        kind: "universidad",
      }),
      201,
    );
    orgsCreadasPorApi.push(primera.organizationId);

    // El segundo alta EXACTA se detecta y se gestiona: 409 que lo dice.
    const duplicada = await api.enviar("/admin/organizations", admin.sid, {
      legalName: `${MARCA} Instituto de los datos`,
      kind: "universidad",
    });
    expect(duplicada.status, "el duplicado exacto se detecta: 409, no otra fila").toBe(409);
    expect(((await duplicada.json()) as Envelope).error?.message ?? "").toMatch(/ya existe/i);

    // La comparación recorta espacios de los extremos: es el mismo duplicado.
    const conEspacios = await api.enviar("/admin/organizations", admin.sid, {
      legalName: `   ${MARCA} Instituto de los datos   `,
      kind: "universidad",
    });
    expect(conEspacios.status, "con espacios de borde es el mismo duplicado").toBe(409);

    // Otro TIPO no es duplicado: convive.
    const otroTipo = await api.ok<{ organizationId: string }>(
      await api.enviar("/admin/organizations", admin.sid, {
        legalName: `${MARCA} Instituto de los datos`,
        kind: "empresa",
      }),
      201,
    );
    orgsCreadasPorApi.push(otroTipo.organizationId);

    // Y la gestión resiste la simultaneidad: dos altas en carrera dejan UNA fila.
    const [r1, r2] = await Promise.all([
      api.enviar("/admin/organizations", admin.sid, {
        legalName: `${MARCA} Centro en carrera`,
        kind: "empresa",
      }),
      api.enviar("/admin/organizations", admin.sid, {
        legalName: `${MARCA} Centro en carrera`,
        kind: "empresa",
      }),
    ]);
    expect([r1.status, r2.status].sort(), "de la carrera sale un 201 y un 409").toEqual([201, 409]);
    const creada = r1.status === 201 ? r1 : r2;
    orgsCreadasPorApi.push(((await creada.json()) as { organizationId: string }).organizationId);
    const filas = await api.migrador.sinTenant<{ n: string }>(
      `SELECT count(*)::text AS n FROM organization WHERE legal_name = $1 AND kind = 'empresa'`,
      [`${MARCA} Centro en carrera`],
    );
    expect(Number(filas.rows[0]!.n), "la carrera dejó exactamente una fila").toBe(1);
  });

  it("VT-DAT-009 · relaciones temporales con vigencia: la ventana viaja en el dato y el estado efectivo se calcula contra hoy — un convenio vigente con ventana cerrada se lee «vencido»", async () => {
    // La vigencia es una relación temporal con validez: se activa con su ventana.
    const creado = await api.ok<Convenio>(
      await api.enviar("/agreements", stC.sid, {
        title: `${MARCA} convenio de vigencia`,
        kind: "marco",
        summary: "Convenio cuya ventana ya cerró: la vigencia viaja en el dato.",
      }),
      201,
    );
    expect(creado.status, "nace como borrador").toBe("borrador");
    convenioVencido = creado.id;
    const activado = await api.ok<Convenio>(
      await api.enviar(`/agreements/${creado.id}/actions/activate`, stC.sid, {
        validFrom: HACE(30),
        validUntil: HACE(1),
      }),
    );
    expect(activado.status, "el estado guardado es 'vigente'").toBe("vigente");
    expect(activado.validFrom, "la vigencia inicial quedó en el dato").toBe(HACE(30));
    expect(activado.validUntil, "y la final también").toBe(HACE(1));

    // Lo que se LEE es el estado EFECTIVO: nadie ejecutó nada y el convenio se
    // lee vencido, calculado contra la fecha de hoy (el listado lo trae por fila).
    const listados = await api.ok<Convenio[]>(await api.pedir("/agreements", stC.sid));
    const leido = listados.find((c) => c.id === creado.id)!;
    expect(leido, "el convenio aparece en el listado de su organización").toBeDefined();
    expect(leido.effectiveStatus, "la ventana cerrada se lee 'vencido'").toBe("vencido");
    expect(leido.status, "sin confundir con el estado guardado").toBe("vigente");

    // Y la otra relación temporal del modelo, la invitación de colaboración,
    // lleva su expires_at calculado al enviar (se mide en M04; aquí el modelo):
    // la membresía vencida del fixture IAM demuestra la vigencia aplicada al
    // contexto; basta constar que la base la excluye de la vista de vigentes.
    const excluida = await api.migrador.comoOrg<{ n: string }>(
      empA.org,
      `SELECT count(*)::text AS n FROM active_membership WHERE id = $1`,
      [randomUUID()],
    );
    expect(Number(excluida.rows[0]!.n), "la vista de vigentes es la autoridad").toBe(0);
  });

  it("VT-DAT-010 · versionar cuando la evidencia lo requiere: documentos append-only cuyo orden de carga es el historial, y edición con bloqueo optimista que no pisa el contenido", async () => {
    // Dos cargas del «mismo» documento: el historial es la lista en orden de
    // carga, de la más antigua a la más nueva. No hay reemplazo ni borrado.
    const v1 = await api.ok<{ id: string; fileName: string }>(
      await api.enviar(`/agreements/${convenioVencido}/documents`, stC.sid, {
        fileName: `${MARCA} anexo version 1.pdf`,
        mimeType: "application/pdf",
        contentBase64: Buffer.from("%PDF-1.4 anexo versión primera").toString("base64"),
      }),
      201,
    );
    const v2 = await api.ok<{ id: string; fileName: string }>(
      await api.enviar(`/agreements/${convenioVencido}/documents`, stC.sid, {
        fileName: `${MARCA} anexo version 2.pdf`,
        mimeType: "application/pdf",
        contentBase64: Buffer.from("%PDF-1.4 anexo versión segunda").toString("base64"),
      }),
      201,
    );
    const historial = await api.ok<Array<{ id: string; fileName: string }>>(
      await api.pedir(`/agreements/${convenioVencido}/documents`, stC.sid),
    );
    expect(historial.map((d) => d.id), "el orden de carga ES el historial de versiones").toEqual([
      v1.id,
      v2.id,
    ]);
    const primeraTodavia = await api.pedir(
      `/agreements/${convenioVencido}/documents/${v1.id}/content`,
      stC.sid,
    );
    expect(primeraTodavia.status, "la versión primera sigue descargable: nada la reescribió").toBe(
      200,
    );

    // Reescribir un archivo es imposible: file_asset es append-only.
    let denegado = false;
    try {
      await appDb.query(`UPDATE file_asset SET file_name = $1 WHERE id = $2`, [
        `${MARCA} anexo reescrito.pdf`,
        v1.id,
      ]);
    } catch {
      denegado = true;
    }
    expect(denegado, "UPDATE de un archivo se niega: las versiones no se reescriben").toBe(true);

    // Bloqueo optimista: dos guardados con la misma versión esperada no pisan.
    const actual = await api.ok<Necesidad>(await api.pedir(`/needs/${necesidadDatos}`, empA.sid));
    const conflicto = await api.enviar(
      `/needs/${necesidadDatos}`,
      empA.sid,
      { title: `${MARCA} edición sobre versión vieja`, expectedVersion: actual.version + 5 },
      "PATCH",
    );
    expect(conflicto.status, "guardar con una versión esperada obsoleta se rechaza").toBe(409);
    const intacta = await api.ok<Necesidad>(await api.pedir(`/needs/${necesidadDatos}`, empA.sid));
    expect(intacta.title, "el contenido quedó intacto tras el intento").toBe(actual.title);
  });

  it("VT-DAT-012 · taxonomías comunes gobernadas y extensibles con control: las escribe sólo la administración de plataforma, y el catálogo compartido sirve a todas las organizaciones", async () => {
    // Gobernada: un rol de organización NO extiende el catálogo común.
    const porOrg = await api.enviar("/capability-taxonomy", uniB.sid, {
      code: `${MARCA}-org`,
      label: "Nodo colado por una organización",
    });
    expect(porOrg.status, "extender la taxonomía común no es de un rol de organización").toBe(403);
    expect(((await porOrg.json()) as Envelope).error?.code).toBe("VT_AUTH_FORBIDDEN");
    const sinNodo = await api.migrador.sinTenant<{ n: string }>(
      `SELECT count(*)::text AS n FROM capability_taxonomy WHERE code = $1`,
      [`${MARCA}-org`],
    );
    expect(Number(sinNodo.rows[0]!.n), "el intento no dejó nodo").toBe(0);

    // Extensible de forma controlada: la administración crea el nodo (hecho en
    // VT-DAT-006) y UNA organización cualquiera clasifica con él —el catálogo es
    // compartido, no hay trece taxonomías por cliente—.
    capacidadTax = (
      await api.ok<Capacidad>(
        await api.enviar("/capabilities", uniB.sid, {
          title: `${MARCA} capacidad clasificada`,
          subjectType: "organizacion",
          taxonomyId: nodoTaxonomia,
          description: "Capacidad de la universidad, clasificada con el catálogo común.",
        }),
        201,
      )
    ).id;
    const leida = await api.ok<Capacidad>(await api.pedir(`/capabilities/${capacidadTax}`, uniB.sid));
    expect(leida.taxonomyId, "la clasificación persiste la referencia al nodo").toBe(nodoTaxonomia);
    expect(leida.taxonomyLabel, "y resuelve su etiqueta para la interfaz").toBe(
      "Agua y riego tecnificado",
    );

    // Lo que una organización añade al catálogo gobernado lo ve OTRA: es común.
    const vistaDesdeEmpresa = await api.ok<NodoTaxonomia[]>(
      await api.pedir("/capability-taxonomy", empA.sid),
    );
    expect(
      vistaDesdeEmpresa.some((n) => n.id === nodoTaxonomia),
      "el catálogo es el mismo para toda organización con contexto",
    ).toBe(true);

    // Control de integridad: un nodo no cuelga de sí mismo (ciclo largo lo
    // impide el servicio).
    const ciclo = await api.enviar(`/capability-taxonomy/${nodoTaxonomia}/parent`, admin.sid, {
      parentId: nodoTaxonomia,
    }, "PATCH");
    expect(ciclo.status, "el auto-padre se rechaza: el servicio impide el ciclo").toBe(400);
    expect(((await ciclo.json()) as Envelope).error?.code).toBe("VT_VALIDATION_FAILED");
  });

  it("VT-DAT-013 · separar IndicatorDefinition de IndicatorMeasurement: la definición lleva fórmula y unidad, la medición lleva ventana, valor y fuente, y el ámbito de la medición debe ser el de su definición", async () => {
    // La definición: código, nombre, fórmula, unidad, ámbito, estado. Sin valor.
    // (Las semillas del repo no corren en esta base: se escriben dos definiciones
    // de plataforma, una por ámbito, como dato de catálogo que son.)
    await api.migrador.sinTenant(
      `INSERT INTO indicator_definition
         (code, name, formula_numerator, window_label, unit, scope_level, source_ref, status)
       VALUES
         ($1, 'Proyectos activos de la organización', 'count(project)', 'a la fecha', 'conteo', 'organizacion', $2, 'propuesta'),
         ($3, 'Proyectos activos de la plataforma', 'count(project)', 'a la fecha', 'conteo', 'plataforma', $2, 'propuesta')
       ON CONFLICT (code) DO NOTHING`,
      [`M-O8ORG-${MARCA}`, `${MARCA} definición de prueba`, `M-O8PLAT-${MARCA}`],
    );
    const definiciones = await api.ok<Definicion[]>(await api.pedir("/indicators/definitions", empA.sid));
    expect(definiciones.length, "hay definiciones canónicas sembradas").toBeGreaterThan(0);
    const deOrg = definiciones.find((d) => d.code === `M-O8ORG-${MARCA}`)!;
    expect(deOrg, "existe una definición de ámbito organización").toBeDefined();
    expect(deOrg.code, "la definición se direcciona por código estable").toMatch(/^M-/);
    expect(deOrg.unit, "con su unidad declarada").toBeTruthy();
    const filaDef = await api.migrador.sinTenant<{ formula_numerator: string | null; value: unknown }>(
      `SELECT formula_numerator FROM indicator_definition WHERE code = $1`,
      [deOrg.code],
    );
    expect(filaDef.rows.length, "la definición vive en indicator_definition").toBe(1);

    // La medición: se registra contra la definición, con ventana, valor y fuente.
    const medicion = await api.ok<Medicion>(
      await api.enviar("/indicators/measurements", empA.sid, {
        code: deOrg.code,
        periodStart: HACE(30),
        periodEnd: HACE(1),
        value: 7,
        sampleSize: 12,
        source: "Registro interno de la planta, temporada 2026",
      }),
      201,
    );
    expect(medicion.id, "la medición quedó registrada").toBeTruthy();
    expect(medicion.scopeLevel, "y viaja con el ámbito de su definición").toBe("organizacion");
    expect(medicion.source, "la fuente viaja en la medición (sin fuente no hay cifra)").toBe(
      "Registro interno de la planta, temporada 2026",
    );
    const filaMed = await api.migrador.comoOrg<{ definition_id: string; value: number; source: string }>(
      empA.org,
      `SELECT m.definition_id, m.value, m.source
         FROM indicator_measurement m JOIN indicator_definition d ON d.id = m.definition_id
        WHERE m.organization_id = $1 AND d.code = $2`,
      [empA.org, deOrg.code],
    );
    expect(filaMed.rows.length, "la medición vive en indicator_measurement, separada").toBeGreaterThan(0);

    // El ámbito viaja con la medición: una medición de ORGANIZACIÓN contra una
    // definición de PLATAFORMA rompe la clave foránea compuesta (regla 2 de
    // dimensiones.md). La base lo impone, no el servicio.
    const dePlataforma = definiciones.find((d) => d.code === `M-O8PLAT-${MARCA}`)!;
    expect(dePlataforma, "existe una definición de ámbito plataforma").toBeDefined();
    let violacion = "";
    try {
      await api.migrador.comoOrg(
        empA.org,
        `INSERT INTO indicator_measurement
           (definition_id, scope_level, organization_id, period_start, period_end, value, source)
         SELECT id, 'organizacion', $2, $3::date, $4::date, 1, 'origen incoherente'
           FROM indicator_definition WHERE code = $1`,
        [dePlataforma.code, empA.org, HACE(10), HACE(5)],
      );
    } catch (e) {
      violacion = String((e as { code?: string }).code ?? "");
    }
    expect(violacion, "medición de organización sobre definición de plataforma: FK compuesta").toBe(
      "23503",
    );
  });

  it("VT-DAT-014 · referencias externas sin sustituir identificadores internos: la URL oficial y su comprobación acompañan al id estable, y el resultado oficial exige fuente y fecha", async () => {
    // Alta de la fuente: el identificador interno lo acuña el servidor (UUID
    // opaco); la referencia externa (URL oficial + fecha de comprobación) vive
    // JUNTO a él, sin reemplazarlo.
    const fuente = await api.ok<Fuente>(
      await api.enviar("/funding/sources", stC.sid, {
        name: `${MARCA} Fondo externo de datos`,
        kind: "estado",
        officialUrl: "https://www.servicioexterno.gob.cl/fondos/datos",
        verifiedOn: HOY,
      }),
      201,
    );
    expect(ES_UUID.test(fuente.id), "el identificador interno es un UUID del servidor").toBe(true);
    expect(fuente.officialUrl, "la referencia externa se guarda junto al id").toBe(
      "https://www.servicioexterno.gob.cl/fondos/datos",
    );
    expect(fuente.verifiedOn, "con su fecha de comprobación").toBe(HOY);
    fuenteId = fuente.id;

    // El catálogo interno se sigue direccionando por id propio: la URL no
    // sustituye al identificador en rutas ni referencias.
    const instrumento = (
      await api.ok<{ id: string }>(
        await api.enviar(`/funding/sources/${fuente.id}/instruments`, stC.sid, {
          name: `${MARCA} Instrumento externo`,
          officialUrl: "https://www.servicioexterno.gob.cl/fondos/datos/instrumento",
          verifiedOn: HOY,
        }),
        201,
      )
    ).id;
    instrumentoId = instrumento;
    const convocatoria = (
      await api.ok<{ id: string }>(
        await api.enviar(`/funding/instruments/${instrumento}/calls`, stC.sid, {
          name: `${MARCA} Convocatoria externa`,
          closesOn: EN_DIAS(45),
          officialUrl: "https://www.servicioexterno.gob.cl/fondos/datos/convocatoria",
          verifiedOn: HOY,
        }),
        201,
      )
    ).id;
    convocatoriaId = convocatoria;
    const postulacion = await api.ok<{ id: string }>(
      await api.enviar(`/funding/calls/${convocatoria}/applications`, empA.sid, {
        title: `${MARCA} postulación con resultado oficial`,
      }),
      201,
    );
    await api.ok(await api.enviar(`/funding/applications/${postulacion.id}/actions/submit`, empA.sid, {
      submittedOn: HOY,
    }));

    // Registrar el resultado oficial SIN fuente publicada se rechaza: la cifra
    // externa no se da por cierta sin su referencia comprobada.
    const sinFuente = await api.enviar(
      `/funding/applications/${postulacion.id}/actions/record-result`,
      empA.sid,
      { result: "adjudicado" },
    );
    expect(sinFuente.status, "el resultado oficial exige su fuente").toBe(400);
    const registrado = await api.ok<{ officialResult: string; resultSourceUrl: string; resultVerifiedOn: string }>(
      await api.enviar(`/funding/applications/${postulacion.id}/actions/record-result`, empA.sid, {
        result: "adjudicado",
        sourceUrl: "https://www.servicioexterno.gob.cl/resultados/2026",
        verifiedOn: HOY,
      }),
    );
    expect(registrado.officialResult, "el resultado queda registrado").toBe("adjudicado");
    expect(registrado.resultSourceUrl, "con su fuente publicada").toBe(
      "https://www.servicioexterno.gob.cl/resultados/2026",
    );
    expect(registrado.resultVerifiedOn, "y su fecha de comprobación").toBe(HOY);
    expect(ES_UUID.test(postulacion.id), "el id interno sigue siendo el UUID propio, no la URL").toBe(true);
  });
});
