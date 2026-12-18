/**
 * ACEPTACIÓN — NFR de operación: consistencia sin estados parciales en
 * operaciones críticas, propagación inmediata de la revocación a todas las
 * superficies, aislamiento de fallas según criticidad del componente y
 * telemetría sin datos sensibles ni secretos
 * (VT-NFR-DAT-001, VT-NFR-SEC-001, VT-NFR-RES-001, VT-NFR-OBS-004 · P0/P1).
 *
 * Fuente de la obligación: definicion/ ANX-01 + ANX-02 y las historias de
 * aceptación del backlog (tests/aceptacion/requisitos.json,
 * definicion/03_Ejecucion/D1_Backlog/D1_Backlog_P0.csv, VT-ES-0033/0096/0097/
 * 0098). Las aserciones se escriben contra el criterio, no contra el código:
 *
 *   VT-NFR-DAT-001 · «evitar estados parciales inconsistentes en operaciones
 *   críticas; caso negativo: intentar el escenario prohibido —el sistema debe
 *   bloquearlo o no producirlo, sin fuga de información ni efectos
 *   colaterales»: una pre-evaluación con un criterio inválido se bloquea con
 *   400 y NO deja la pre-evaluación a medias ni el criterio bueno colado —todo
 *   lo que la operación tocó se deshace—; presentar dos veces la misma
 *   postulación es 409 y el estado no se mueve: completa o no fue.
 *
 *   VT-NFR-SEC-001 · «propagar cambios críticos de permisos a APIs, búsqueda,
 *   IA y archivos en plazo breve»: la revocación de la membresía corta las
 *   CUATRO superficies en la petición SIGUIENTE con la misma cookie —API 403,
 *   búsqueda 403, documentos 403, IA 403—, sin esperar caducidades; y el
 *   corte es preciso: la misma identidad conserva su otro contexto intacto.
 *
 *   VT-NFR-RES-001 · «aislar fallas según criticidad del componente»: la IA
 *   caída (interruptor de incidente) no interrumpe el flujo principal —
 *   registrar, leer, buscar siguen—; la degradación se COMUNICA: la asistencia
 *   responde 503 explicado y el endpoint operativo declara el componente caído
 *   sin tumbar el servicio entero.
 *
 *   VT-NFR-OBS-004 · «minimizar datos sensibles y secretos en telemetría»:
 *   el registro operacional lleva código, patrón de ruta y correlationId —
 *   nunca el texto de lo que la persona escribió, ni la consulta, ni la
 *   cookie, ni el secreto de la base de datos—, y ese correlationId es la
 *   llave que permite diagnosticar SIN exponer contenido: la misma petición se
 *   reconoce en el registro con el identificador que la respuesta da.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { createHash, randomUUID } from "node:crypto";
import { arrancar, type AplicacionDePrueba, type PersonaPropia } from "./arnes";
import { olvidarSalud } from "../controllers/health.controller";

const MARCA = `nfr4io-${Date.now().toString(36)}`;

const hashSid = (sid: string) => createHash("sha256").update(sid, "utf8").digest("hex");

const iso = (d: Date) => d.toISOString().slice(0, 10);
const HOY = iso(new Date());

interface Envelope {
  error?: { code?: string; message?: string; correlationId?: string };
}
interface Postulacion {
  id: string;
  status: string;
  submittedOn: string | null;
}
interface ResultadoSalud {
  estado: string;
  comprobaciones: { nombre: string; estado: string; nota?: string }[];
}

describe("Aceptación NFR — integridad, propagación, resiliencia y observabilidad", () => {
  let api: AplicacionDePrueba;
  /** Secretaría Técnica: mantiene el catálogo común que usan las operaciones. */
  let stC: PersonaPropia;
  /** Empresa: la organización cuya membresía se revoca en VT-NFR-SEC-001. */
  let empA: PersonaPropia;
  /** Empresa D: membership siempre activa; crea necesidades tras la revocación. */
  let empD: PersonaPropia;
  /** Universidad: el segundo contexto de la MISMA identidad. */
  let uniB: PersonaPropia;
  /** Sesión de la misma identidad de empA sobre el contexto de uniB. */
  let sesionDeUniB = "";

  let convocatoria = "";
  let necesidad = "";
  let documento = "";

  beforeAll(async () => {
    api = await arrancar(MARCA);
    stC = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Secretaría Técnica NFR",
      kind: "operador",
      rol: "gestor_regional",
    });
    empA = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Empresa de Integridad",
      kind: "empresa",
      rol: "representante_empresarial",
    });
    uniB = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Universidad de Integridad",
      kind: "universidad",
      rol: "gestor_institucional",
    });
    // Empresa D: la membership que NO se revoca nunca — quien crea necesidades
    // en las pruebas de resiliencia y observabilidad (el ingreso es de la
    // industria; el gestor institucional no registra necesidades).
    empD = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Empresa de Resiliencia",
      kind: "empresa",
      rol: "representante_empresarial",
    });
    // La MISMA identidad de empA entra también en la universidad: una segunda
    // membresía real, con su propia sesión. Es el control de precisión del
    // corte por revocación.
    const membresiaEnUniB = randomUUID();
    sesionDeUniB = randomUUID();
    await api.migrador.comoOrg(
      uniB.org,
      `INSERT INTO membership (id, vt_identity_id, organization_id, role, status)
       VALUES ($1, $2, $3, 'gestor_institucional', 'active')`,
      [membresiaEnUniB, empA.identidad, uniB.org],
    );
    await api.acuñarSesion(sesionDeUniB, {
      identityId: empA.identidad,
      displayName: "Persona de Integridad",
      organizationId: uniB.org,
      membershipId: membresiaEnUniB,
      role: "gestor_institucional",
    });

    const fuente = (
      await api.ok<{ id: string }>(
        await api.enviar("/funding/sources", stC.sid, {
          name: `${MARCA} Fuente NFR`,
          kind: "estado",
          officialUrl: "https://www.corfo.cl/nfr",
          verifiedOn: HOY,
        }),
        201,
      )
    ).id;
    const instrumento = (
      await api.ok<{ id: string }>(
        await api.enviar(`/funding/sources/${fuente}/instruments`, stC.sid, {
          name: `${MARCA} Instrumento NFR`,
          officialUrl: "https://www.corfo.cl/nfr/instrumento",
          verifiedOn: HOY,
        }),
        201,
      )
    ).id;
    convocatoria = (
      await api.ok<{ id: string }>(
        await api.enviar(`/funding/instruments/${instrumento}/calls`, stC.sid, {
          name: `${MARCA} Convocatoria NFR`,
          closesOn: iso(new Date(Date.now() + 30 * 86_400_000)),
          officialUrl: "https://www.corfo.cl/nfr/convocatoria",
          verifiedOn: HOY,
        }),
        201,
      )
    ).id;
  });

  afterAll(async () => {
    try {
      delete process.env.AI_KILL_SWITCH;
      for (const sid of [stC.sid, empA.sid, empD.sid, uniB.sid, sesionDeUniB]) {
        await api.migrador.sinTenant(`DELETE FROM vt_session WHERE sid_hash = $1`, [hashSid(sid)]);
      }
      // Fase 1 — datos de tenant: las postulaciones y pre-evaluaciones
      // referencian convocatorias, y field_origin referencia a quién decidió.
      for (const p of [stC, empA, empD, uniB]) {
        await api.migrador.comoOrg(p.org, `DELETE FROM ai_interaction WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM ai_suggestion WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM field_origin WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM funding_prescreen_criterion WHERE prescreen_id IN (SELECT id FROM funding_prescreen WHERE organization_id = $1)`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM funding_prescreen WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM funding_application_item WHERE application_id IN (SELECT id FROM funding_application WHERE organization_id = $1)`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM funding_application WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM file_asset WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM need WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM audit_event WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM membership WHERE organization_id = $1`, [p.org]);
      }
      // Fase 2 — el catálogo común referencia a quien lo verificó.
      await api.migrador.sinTenant(
        `DELETE FROM funding_call WHERE name LIKE $1`,
        [`${MARCA} Convocatoria NFR%`],
      );
      await api.migrador.sinTenant(`DELETE FROM funding_instrument WHERE name LIKE $1`, [`${MARCA} Instrumento NFR%`]);
      await api.migrador.sinTenant(`DELETE FROM funding_source WHERE name LIKE $1`, [`${MARCA} Fuente NFR%`]);
      // Fase 3 — identidades, personas y organizaciones propias.
      for (const p of [stC, empA, empD, uniB]) {
        await api.migrador.sinTenant(`DELETE FROM vt_identity WHERE id = $1`, [p.identidad]);
        await api.migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [p.persona]);
        await api.migrador.sinTenant(`DELETE FROM organization WHERE id = $1`, [p.org]);
      }
    } finally {
      await api.cerrar();
    }
  });

  it("VT-NFR-DAT-001 · la operación crítica se confirma completa o no deja nada: el criterio inválido bloquea y deshace entero; repetir la presentación es 409 sin mover el estado", async () => {
    // El escenario prohibido: una pre-evaluación cuyo SEGUNDO criterio es
    // inválido. El servicio ya insertó la pre-evaluación y el primer criterio
    // cuando el segundo falla: si la transacción no protegiera la operación,
    // quedaría la pre-evaluación huérfana con un criterio colado.
    const invalida = await api.enviar(`/funding/calls/${convocatoria}/prescreens`, empA.sid, {
      subjectType: "organization",
      subjectId: empA.org,
      origin: "manual",
      outcome: "probable",
      rationale: "Fundamento suficientemente largo como para discutir la estimación con datos.",
      criteria: [
        { label: "Antigüedad de la organización", status: "cumplido" },
        { label: "Criterio colado", status: "inventado-no-existe" },
      ],
    });
    expect(invalida.status, "el escenario prohibido se bloquea").toBe(400);
    expect(((await invalida.json()) as Envelope).error?.code).toBe("VT_VALIDATION_FAILED");

    // Sin estados parciales: ni la pre-evaluación a medias ni el criterio
    // bueno quedaron; no hay nada que «completar después».
    const restos = await api.migrador.comoOrg<{ n: string }>(
      empA.org,
      `SELECT count(*)::text AS n FROM funding_prescreen WHERE organization_id = $1`,
      [empA.org],
    );
    expect(Number(restos.rows[0]!.n), "no quedó la pre-evaluación a medias").toBe(0);
    const restosCriterios = await api.migrador.comoOrg<{ n: string }>(
      empA.org,
      `SELECT count(*)::text AS n
         FROM funding_prescreen_criterion c
         JOIN funding_prescreen p ON p.id = c.prescreen_id
        WHERE p.organization_id = $1`,
      [empA.org],
    );
    expect(
      Number(restosCriterios.rows[0]!.n),
      "no quedó ningún criterio huérfano de la operación interrumpida",
    ).toBe(0);

    // Control positivo: la misma operación con criterios válidos confirma
    // COMPLETA —pre-evaluación y sus dos criterios—.
    const valida = await api.ok<{ id: string }>(
      await api.enviar(`/funding/calls/${convocatoria}/prescreens`, empA.sid, {
        subjectType: "organization",
        subjectId: empA.org,
        origin: "manual",
        outcome: "requiere_revision",
        rationale: "Fundamento suficientemente largo como para discutir la estimación con datos.",
        criteria: [
          { label: "Antigüedad de la organización", status: "cumplido" },
          { label: "Certificación pendiente", status: "faltante" },
        ],
      }),
      201,
    );
    const criterios = await api.ok<{ label: string; status: string }[]>(
      await api.pedir(`/funding/prescreens/${valida.id}/criteria`, empA.sid),
    );
    expect(criterios).toHaveLength(2);

    // Segundo escenario prohibido: presentar DOS VECES. La primera confirma;
    // la segunda es 409 y el estado queda exactamente donde estaba —ni doble
    // sello ni fecha movida—.
    const postulacion = await api.ok<Postulacion>(
      await api.enviar(`/funding/calls/${convocatoria}/applications`, empA.sid, {
        title: `${MARCA} postulación de integridad`,
      }),
      201,
    );
    expect(postulacion.status).toBe("preparacion");
    const presentada = await api.ok<Postulacion>(
      await api.enviar(
        `/funding/applications/${postulacion.id}/actions/submit`,
        empA.sid,
        { submittedOn: HOY },
      ),
    );
    expect(presentada.status).toBe("presentada");
    expect(presentada.submittedOn).toBe(HOY);

    const doble = await api.enviar(
      `/funding/applications/${postulacion.id}/actions/submit`,
      empA.sid,
      { submittedOn: HOY },
    );
    expect(doble.status, "la segunda presentación se bloquea").toBe(409);
    expect(((await doble.json()) as Envelope).error?.code).toBe("VT_CONFLICT");

    const trasElIntento = await api.ok<Postulacion[]>(await api.pedir("/funding/applications", empA.sid));
    const fila = trasElIntento.find((a) => a.id === postulacion.id)!;
    expect(fila.status, "el estado no se movió con el intento prohibido").toBe("presentada");
    expect(fila.submittedOn, "ni la fecha del primer sello").toBe(HOY);
  });

  it("VT-NFR-SEC-001 · revocar la membresía corta API, búsqueda, archivos e IA en la petición siguiente —y el otro contexto de la misma identidad sigue entero", async () => {
    // Antes de la revocación, las cuatro superficies responden para la sesión.
    const creada = await api.ok<{ id: string }>(
      await api.enviar("/needs", empA.sid, {
        // Calidad en origen: comuna del catálogo (San Carlos) y sector.
        communeCut: "16301", sectorCode: "salud",
        title: `${MARCA} necesidad de propagación`,
        description: "Sirve para medir que la revocación llega a todas las superficies.",
      }),
      201,
    );
    necesidad = creada.id;
    const doc = await api.ok<{ id: string }>(
      await api.enviar(`/needs/${necesidad}/documents`, empA.sid, {
        fileName: `${MARCA} anexo.pdf`,
        mimeType: "application/pdf",
        contentBase64: Buffer.from("%PDF-1.4 anexo de propagación").toString("base64"),
      }),
      201,
    );
    documento = doc.id;
    const busquedaAntes = await api.ok<{ items: { id: string }[] }>(
      await api.pedir(`/search?q=${encodeURIComponent("propagación")}`, empA.sid),
    );
    expect(
      busquedaAntes.items.some((i) => i.id === necesidad),
      "control previo: la búsqueda encuentra lo propio",
    ).toBe(true);
    const iaAntes = await api.enviar(`/needs/${necesidad}/actions/structure-with-ai`, empA.sid);
    expect(iaAntes.status, "control previo: la IA asiste").toBe(200);

    // El acto crítico: la membresía de la empresa se revoca.
    await api.migrador.comoOrg(
      empA.org,
      `UPDATE membership SET status = 'revoked' WHERE id = $1`,
      [empA.membresia],
    );

    // La petición SIGUIENTE con la MISMA cookie, en las cuatro superficies:
    // API de dominio.
    const apiTras = await api.pedir("/needs", empA.sid);
    expect(apiTras.status, "la API deniega en la petición siguiente").toBe(403);
    expect(((await apiTras.json()) as Envelope).error?.code).toBe("VT_CONTEXT_INVALID");
    // Búsqueda.
    const busquedaTras = await api.pedir(`/search?q=${encodeURIComponent("propagación")}`, empA.sid);
    expect(busquedaTras.status, "la búsqueda también deniega: no devuelve el objeto ni nada").toBe(
      403,
    );
    // Archivos.
    const archivoTras = await api.pedir(
      `/needs/${necesidad}/documents/${documento}/content`,
      empA.sid,
    );
    expect(archivoTras.status, "el archivo firmado/de sesión deja de descargarse").toBe(403);
    // Contexto de IA.
    const iaTras = await api.enviar(`/needs/${necesidad}/actions/structure-with-ai`, empA.sid);
    expect(iaTras.status, "la IA tampoco se invoca sin contexto").toBe(403);

    // Y la identidad NO fue expulsada de todo: su otro contexto sigue operando
    // —el corte alcanzó justo lo que se revocó—.
    const otraSigue = await api.ok<{ id: string }[]>(await api.pedir("/needs", sesionDeUniB));
    expect(
      Array.isArray(otraSigue),
      "el otro contexto de la misma identidad conserva el acceso",
    ).toBe(true);
    const sesion = await api.ok<{ activeContext: unknown }>(await api.pedir("/session", empA.sid));
    expect(sesion.activeContext, "la sesión quedó sin contexto organizacional").toBeNull();
  });

  it("VT-NFR-RES-001 · la caída del componente no crítico (IA) no interrumpe el flujo principal: degrada explicada y el servicio entero sigue en pie", async () => {
    const necesidadRes = (
      await api.ok<{ id: string }>(
        await api.enviar("/needs", empD.sid, {
          // Calidad en origen: comuna del catálogo (San Carlos) y sector.
          communeCut: "16301", sectorCode: "salud",
          title: `${MARCA} necesidad de resiliencia`,
          description: "El flujo principal debe sobrevivir a la caída de la IA.",
        }),
        201,
      )
    ).id;

    // Salud completa antes del incidente.
    olvidarSalud();
    const listaAntes = await api.ok<ResultadoSalud>(await api.pedir("/health/ready", empD.sid));
    expect(listaAntes.estado, "con todo vivo, el servicio está ok").toBe("ok");

    // El incidente: el interruptor global de la IA cae (componente NO crítico).
    process.env.AI_KILL_SWITCH = "yes";
    try {
      const caido = await api.enviar(`/needs/${necesidadRes}/actions/structure-with-ai`, empD.sid);
      expect(caido.status, "la asistencia degrada con 503, no con un fallo opaco").toBe(503);
      const cuerpo = (await caido.json()) as Envelope;
      expect(cuerpo.error?.code).toBe("VT_AI_PROVIDER_UNAVAILABLE");
      expect(
        cuerpo.error?.message ?? "",
        "la degradación se comunica: qué pasó y que lo demás sigue",
      ).toMatch(/seguir trabajando y guardar con normalidad/i);

      // El flujo principal NO se interrumpe: registrar, leer y buscar siguen.
      const otra = await api.ok<{ id: string }>(
        await api.enviar("/needs", empD.sid, {
          // Calidad en origen: comuna del catálogo (San Carlos) y sector.
          communeCut: "16301", sectorCode: "salud",
          title: `${MARCA} necesidad guardada con la IA caída`,
          description: "Guardar no depende del componente caído.",
        }),
        201,
      );
      const leida = await api.ok<{ id: string }>(await api.pedir(`/needs/${otra.id}`, empD.sid));
      expect(leida.id).toBe(otra.id);
      const busqueda = await api.ok<{ items: unknown[] }>(
        await api.pedir(`/search?q=${encodeURIComponent("resiliencia")}`, empD.sid),
      );
      expect(busqueda.items.length, "la búsqueda sigue sirviendo").toBeGreaterThan(0);
      await api.migrador.comoOrg(empD.org, `DELETE FROM need WHERE id = $1`, [otra.id]);
      await api.migrador.comoOrg(empD.org, `DELETE FROM audit_event WHERE organization_id = $1 AND subject_id = $2`, [empD.org, otra.id]);

      // Y el servicio entero lo declara sin tumbarse: vivo sigue vivo, listo
      // reporta DEGRADADO nombrando al componente caído —el criterio de
      // criticidad es visible para quien opera.
      const vivo = await api.ok<{ estado: string }>(await api.pedir("/health/live", empD.sid));
      expect(vivo.estado, "el proceso sigue vivo").toBe("ok");
      olvidarSalud();
      const listo = await api.ok<ResultadoSalud>(await api.pedir("/health/ready", empD.sid));
      expect(listo.estado, "listo reporta degradado, no caído: la base sigue").toBe("degradado");
      const ia = listo.comprobaciones.find((c) => c.nombre === "asistencia-ia");
      expect(ia?.estado, "el componente caído se nombra: degradado, con su causa").toBe(
        "degradado",
      );
      expect(ia?.nota, "y la nota dice por qué").toBeTruthy();
      const base = listo.comprobaciones.find((c) => c.nombre === "base-de-datos");
      expect(base?.estado, "el componente crítico sigue ok").toBe("ok");
    } finally {
      delete process.env.AI_KILL_SWITCH;
    }

    // Al levantar el interruptor, la función vuelve sin tocar nada más.
    const vuelve = await api.enviar(`/needs/${necesidadRes}/actions/structure-with-ai`, empD.sid);
    expect(vuelve.status).toBe(200);
  });

  it("VT-NFR-OBS-004 · la telemetría no lleva lo que la persona escribió ni secretos: código, patrón y correlationId —y con ese identificador la respuesta se reconoce en el registro", async () => {
    // Marcas distinguibles: si cruzan al registro o a una respuesta, se ven.
    const MARCA_TITULO = `${MARCA}-titulo4077`;
    const MARCA_CONSULTA = `${MARCA}-consulta4077`;
    const MARCA_ERROR = `${MARCA}-error4077`;
    const NOMBRE = "Empresa de Resiliencia";
    // El secreto del entorno, del que la telemetría debe mantenerse limpia.
    const urlDeBase = process.env.DATABASE_URL ?? "";
    const credencial = urlDeBase.match(/:\/\/([^@]*@)/)?.[1] ?? "sin-credencial-configurada";

    const lineas: string[] = [];
    const espias = [
      vi.spyOn(console, "log").mockImplementation((...args: unknown[]) => {
        lineas.push(args.map((a) => (typeof a === "string" ? a : JSON.stringify(a))).join(" "));
      }),
      vi.spyOn(console, "warn").mockImplementation((...args: unknown[]) => {
        lineas.push(args.map((a) => (typeof a === "string" ? a : JSON.stringify(a))).join(" "));
      }),
      vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
        lineas.push(args.map((a) => (typeof a === "string" ? a : JSON.stringify(a))).join(" "));
      }),
    ];
    try {
      // Una escritura cuya marca vive en el cuerpo, una lectura cuya marca
      // vive en la consulta, y tres errores por caminos distintos.
      const creada = await api.ok<{ id: string }>(
        await api.enviar("/needs", empD.sid, {
          // Calidad en origen: comuna del catálogo (San Carlos) y sector.
          communeCut: "16301", sectorCode: "salud",
          title: `${MARCA_TITULO} necesidad de observabilidad`,
          description: `${MARCA_ERROR} descripción que jamás debería verse en un registro.`,
        }),
        201,
      );
      await api.ok(await api.pedir(`/needs?q=${MARCA_CONSULTA}`, empD.sid));
      const noExiste = await api.pedir(`/needs/${randomUUID()}`, empD.sid);
      expect(noExiste.status).toBe(404);
      const prohibida = await api.pedir("/exports/needs.csv", empD.sid);
      expect(prohibida.status).toBe(403);
      const cuerpoInvalido = await api.enviar("/needs", empD.sid, {
        // Calidad en origen: comuna del catálogo (San Carlos) y sector.
        communeCut: "16301", sectorCode: "salud",
        title: `<<<${MARCA_ERROR} inyección de marcas>>>`,
      });
      expect(cuerpoInvalido.status, "el saneador rechaza las marcas de inyección").toBe(400);

      const registroCompleto = lineas.join("\n");

      // Nada de lo personal o secreto cruzó a la telemetría: ni el texto que
      // la persona escribió (cuerpo, consulta ni mensaje de error), ni el
      // nombre, ni la cookie de sesión, ni la credencial de la base.
      expect(registroCompleto, "el título escrito no está en el registro").not.toContain(
        MARCA_TITULO,
      );
      expect(registroCompleto, "la consulta no está en el registro").not.toContain(MARCA_CONSULTA);
      expect(registroCompleto, "el mensaje de error no está en el registro").not.toContain(
        MARCA_ERROR,
      );
      expect(registroCompleto, "el nombre de la persona no está en el registro").not.toContain(
        NOMBRE,
      );
      expect(registroCompleto, "la cookie de sesión no está en el registro").not.toContain(
        empD.sid,
      );
      expect(registroCompleto, "la credencial de la base no está en el registro").not.toContain(
        credencial,
      );

      // Lo que SÍ lleva cada línea operacional: método, PATRÓN de ruta (con el
      // parámetro, nunca el camino real), status y correlationId.
      const operacionales = lineas
        .map((l) => {
          try {
            return JSON.parse(l) as Record<string, unknown>;
          } catch {
            return null;
          }
        })
        .filter((e): e is Record<string, unknown> => e !== null && "correlationId" in e);
      expect(operacionales.length, "hay registro operacional de las peticiones").toBeGreaterThan(0);
      for (const entrada of operacionales) {
        expect(String(entrada.endpoint), "el endpoint es un patrón, no el camino real").not.toMatch(
          /[0-9a-f]{8}-[0-9a-f]{4}-/i,
        );
        expect(typeof entrada.latencyMs, "la latencia se mide").toBe("number");
      }

      // El correlationId ES la llave de diagnóstico sin contenido: la respuesta
      // del 404 da un identificador y el registro de ESA petición lo lleva.
      const cuerpoNoExiste = (await noExiste.json()) as Envelope;
      const cuerpoProhibida = (await prohibida.json()) as Envelope;
      expect(
        cuerpoNoExiste.error?.correlationId,
        "la respuesta de error da correlationId",
      ).toBeTruthy();
      const fila404 = operacionales.find((e) => e.status === 404);
      expect(
        fila404?.correlationId,
        "el registro de la petición lleva el MISMO correlationId",
      ).toBe(cuerpoNoExiste.error?.correlationId);

      // Y las respuestas tampoco filtran el secreto ni detalles internos.
      for (const cuerpo of [cuerpoNoExiste, cuerpoProhibida]) {
        const texto = JSON.stringify(cuerpo);
        expect(texto, "el sobre de error no lleva la credencial").not.toContain(credencial);
        expect(texto, "ni detalles internos del motor").not.toMatch(
          /postgres|syntax error|at character|constraint/i,
        );
        expect(cuerpo.error?.correlationId).toBeTruthy();
      }

      // La necesidad con marcas se retira: era el vehículo de la medición.
      await api.migrador.comoOrg(empD.org, `DELETE FROM need WHERE id = $1`, [creada.id]);
      await api.migrador.comoOrg(empD.org, `DELETE FROM audit_event WHERE organization_id = $1 AND subject_id = $2`, [empD.org, creada.id]);
    } finally {
      for (const espiar of espias) espiar.mockRestore();
    }
  });
});
