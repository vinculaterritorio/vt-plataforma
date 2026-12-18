/**
 * ACEPTACIÓN — Integraciones: catálogo de convocatorias con procedencia y
 * vigencia, almacenamiento de archivos abstracto con permisos y versiones, y
 * consumo de proveedores de IA sólo a través de la capa de orquestación
 * autorizada (VT-INT-FUND-001, VT-INT-STO-001, VT-INT-AI-001 · P0).
 *
 * Fuente de la obligación: definicion/ ANX-01 + ANX-02 y las historias de
 * aceptación del backlog (tests/aceptacion/requisitos.json,
 * definicion/03_Ejecucion/D1_Backlog/D1_Backlog_P0.csv, VT-ES-0095/0055/0073 y
 * VT-TST-P0-027). Las aserciones se escriben contra el criterio, no contra el
 * código:
 *
 *   VT-INT-FUND-001 · «conservar organismo, fuente, referencia, fecha y
 *   vigencia de convocatorias»: cada convocatoria almacena organismo (fuente),
 *   instrumento, referencia (dirección oficial), fecha de comprobación y
 *   vigencia (apertura y cierre); la vigencia se RECALCULA al leer —las
 *   vencidas no salen en «abiertas»—; y sin procedencia verificable no se
 *   publica: falta la dirección oficial o una fecha de comprobación imposible
 *   son 400, no filas. El origen queda enlazado para que cualquier actor
 *   autorizado pueda ir a verificarlo.
 *
 *   VT-INT-STO-001 · «abstraer almacenamiento de archivos con controles de
 *   permisos, cifrado y versiones»: los bytes viven tras el servicio de
 *   documentos —no hay URL pública: sin sesión es 401 y lo de otro tenant es
 *   404 indistinguible, el MISMO ámbito que el objeto asociado—; el almacén es
 *   append-only para el runtime (SELECT/INSERT, sin UPDATE ni DELETE: las
 *   versiones no se pueden reescribir) y cada adjunto queda versionado —volver
 *   a adjuntar conserva el anterior, quién lo subió y permite bajar cada
 *   versión—. El contenido se analiza al entrar: un ejecutable disfrazado de
 *   PDF se rechaza. El cifrado en reposo es acreditación del despliegue
 *   (volumen/almacén del entorno), no del código: aquí se demuestran los
 *   controles ejecutables —ámbito, versiones, integridad e inmutabilidad—.
 *
 *   VT-INT-AI-001 · «consumir proveedores IA sólo mediante la capa de
 *   orquestación autorizada»: el análisis estático del árbol no encuentra
 *   referencias al SDK ni a los puntos de entrada del proveedor fuera de
 *   modules/ai —el dominio habla con el puerto, no con el proveedor—; y en
 *   ejecución todo consumo queda registrado con agente del catálogo —una
 *   llamada que no pase por la orquestación no deja consumo ni salida de red—.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createHash, randomUUID } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { arrancar, type AplicacionDePrueba, type PersonaPropia } from "./arnes";
import { reiniciarAsistente } from "../modules/ai/ai.registry";

const MARCA = `int4fia-${Date.now().toString(36)}`;

const hashSid = (sid: string) => createHash("sha256").update(sid, "utf8").digest("hex");

const iso = (d: Date) => d.toISOString().slice(0, 10);
const HOY = iso(new Date());
const HACE_DIAS = (n: number) => iso(new Date(Date.now() - n * 86_400_000));
const EN_DIAS = (n: number) => iso(new Date(Date.now() + n * 86_400_000));

interface Envelope {
  error?: { code?: string; message?: string; correlationId?: string };
}
interface Convocatoria {
  id: string;
  name: string;
  sourceName: string | null;
  instrumentName: string | null;
  officialUrl: string;
  verifiedOn: string;
  opensOn: string | null;
  closesOn: string | null;
}
interface Documento {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

/** Recorre un árbol y devuelve los .ts que no son de prueba. */
function fuentesBajo(raiz: string, acc: string[] = []): string[] {
  // Rutas compuestas desde la raíz del repositorio y nombres leídos del propio árbol.
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  for (const e of readdirSync(raiz)) {
    if (e === "node_modules" || e === "dist" || e.startsWith(".")) continue;
    const p = join(raiz, e);
    // Rutas compuestas desde la raíz del repositorio y nombres leídos del propio árbol.
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    if (statSync(p).isDirectory()) fuentesBajo(p, acc);
    else if (p.endsWith(".ts") && !p.endsWith(".test.ts")) acc.push(p);
  }
  return acc;
}

describe("Aceptación Integraciones — fomento, archivos y proveedor de IA", () => {
  let api: AplicacionDePrueba;
  /** Secretaría Técnica: mantiene el catálogo común. */
  let stC: PersonaPropia;
  /** Empresa: actora autorizada que consulta, adjunta y consume IA. */
  let empA: PersonaPropia;
  /** Universidad: el tenant ajeno de los controles de ámbito. */
  let uniB: PersonaPropia;

  let fuente = "";
  let instrumento = "";
  let convocatoriaAbierta = "";
  let convocatoriaVencida = "";
  let necesidad = "";

  beforeAll(async () => {
    api = await arrancar(MARCA);
    stC = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Secretaría Técnica de Fomento",
      kind: "operador",
      rol: "gestor_regional",
    });
    empA = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Empresa de Fomento",
      kind: "empresa",
      rol: "representante_empresarial",
    });
    uniB = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Universidad de Fomento",
      kind: "universidad",
      rol: "gestor_institucional",
    });

    fuente = (
      await api.ok<{ id: string }>(
        await api.enviar("/funding/sources", stC.sid, {
          name: `${MARCA} Organismo financiador`,
          kind: "estado",
          officialUrl: "https://www.corfo.cl/fomento",
          verifiedOn: HOY,
        }),
        201,
      )
    ).id;
    instrumento = (
      await api.ok<{ id: string }>(
        await api.enviar(`/funding/sources/${fuente}/instruments`, stC.sid, {
          name: `${MARCA} Instrumento concursable`,
          officialUrl: "https://www.corfo.cl/fomento/instrumento",
          verifiedOn: HOY,
        }),
        201,
      )
    ).id;
    convocatoriaAbierta = (
      await api.ok<{ id: string }>(
        await api.enviar(`/funding/instruments/${instrumento}/calls`, stC.sid, {
          name: `${MARCA} Convocatoria vigente`,
          opensOn: HACE_DIAS(10),
          closesOn: EN_DIAS(45),
          officialUrl: "https://www.corfo.cl/fomento/convocatoria-vigente",
          verifiedOn: HOY,
        }),
        201,
      )
    ).id;
    convocatoriaVencida = (
      await api.ok<{ id: string }>(
        await api.enviar(`/funding/instruments/${instrumento}/calls`, stC.sid, {
          name: `${MARCA} Convocatoria cerrada`,
          opensOn: HACE_DIAS(120),
          closesOn: HACE_DIAS(10),
          officialUrl: "https://www.corfo.cl/fomento/convocatoria-cerrada",
          verifiedOn: HACE_DIAS(15),
        }),
        201,
      )
    ).id;
    const creada = await api.ok<{ id: string }>(
      await api.enviar("/needs", empA.sid, {
        title: `${MARCA} necesidad con documentos`,
        description: "Necesidad de la empresa para las pruebas de archivos e IA.",
        // Calidad en origen (17-12-2026): comuna del catálogo (San Carlos) y sector.
        communeCut: "16301",
        sectorCode: "salud",
      }),
      201,
    );
    necesidad = creada.id;
  });

  afterAll(async () => {
    try {
      await api.migrador.sinTenant(`UPDATE ai_agent SET provider = NULL WHERE code = 'AI-01'`);
      reiniciarAsistente();
      for (const sid of [stC.sid, empA.sid, uniB.sid]) {
        await api.migrador.sinTenant(`DELETE FROM vt_session WHERE sid_hash = $1`, [hashSid(sid)]);
      }
      // Fase 1 — datos de tenant (field_origin referencia a quién decidió).
      for (const p of [stC, empA, uniB]) {
        await api.migrador.comoOrg(p.org, `DELETE FROM ai_interaction WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM ai_suggestion WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM field_origin WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM file_asset WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM need WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM audit_event WHERE organization_id = $1`, [p.org]);
        await api.migrador.comoOrg(p.org, `DELETE FROM membership WHERE organization_id = $1`, [p.org]);
      }
      // Fase 2 — el catálogo común referencia a quien lo verificó.
      for (const call of [convocatoriaAbierta, convocatoriaVencida]) {
        await api.migrador.sinTenant(`DELETE FROM funding_call WHERE id = $1`, [call]);
      }
      await api.migrador.sinTenant(`DELETE FROM funding_instrument WHERE id = $1`, [instrumento]);
      await api.migrador.sinTenant(`DELETE FROM funding_source WHERE id = $1`, [fuente]);
      // Fase 3 — identidades, personas y organizaciones propias.
      for (const p of [stC, empA, uniB]) {
        await api.migrador.sinTenant(`DELETE FROM vt_identity WHERE id = $1`, [p.identidad]);
        await api.migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [p.persona]);
        await api.migrador.sinTenant(`DELETE FROM organization WHERE id = $1`, [p.org]);
      }
    } finally {
      await api.cerrar();
    }
  });

  it("VT-INT-FUND-001 · cada convocatoria conserva organismo, fuente, referencia, fecha y vigencia; la vigencia se recalcula al leer y sin procedencia no se publica", async () => {
    // Consultable por un actor autorizado ajeno al mantenedor: el catálogo es
    // común y cada convocatoria trae organismo, instrumento, referencia
    // oficial y fecha de comprobación —el origen queda enlazado para verificar.
    const listado = await api.ok<Convocatoria[]>(await api.pedir("/funding/calls", empA.sid));
    const abierta = listado.find((c) => c.id === convocatoriaAbierta)!;
    expect(abierta.sourceName, "el organismo se conserva").toContain("Organismo financiador");
    expect(abierta.instrumentName, "la fuente/instrumento se conserva").toContain(
      "Instrumento concursable",
    );
    expect(abierta.officialUrl, "la referencia se conserva").toBe(
      "https://www.corfo.cl/fomento/convocatoria-vigente",
    );
    expect(abierta.verifiedOn, "la fecha de comprobación se conserva").toBe(HOY);
    expect(abierta.opensOn).toBe(HACE_DIAS(10));
    expect(abierta.closesOn).toBe(EN_DIAS(45));

    // La vigencia se RECALCULA al leer: «abiertas» trae sólo la que sigue en
    // ventana; la vencida sigue existiendo y consultándose en el listado
    // completo —no desaparece, se sabe que venció—.
    const abiertas = await api.ok<Convocatoria[]>(
      await api.pedir("/funding/calls?open=true", empA.sid),
    );
    expect(
      abiertas.some((c) => c.id === convocatoriaAbierta),
      "la vigente está en «abiertas»",
    ).toBe(true);
    expect(
      abiertas.some((c) => c.id === convocatoriaVencida),
      "la vencida no se ofrece como abierta",
    ).toBe(false);
    const completo = await api.ok<Convocatoria[]>(await api.pedir("/funding/calls", empA.sid));
    expect(
      completo.some((c) => c.id === convocatoriaVencida),
      "la vencida se conserva y se consulta",
    ).toBe(true);

    // Coherente con auditoría/procedencia: el alta del organismo y de la
    // convocatoria quedaron en la bitácora, atribuidas.
    const eventos = await api.migrador.comoOrg<{ event_type: string; subject_id: string }>(
      stC.org,
      `SELECT event_type, subject_id FROM audit_event
        WHERE (subject_type = 'funding_source' AND subject_id = $1)
           OR (subject_type = 'funding_call' AND subject_id = $2)`,
      [fuente, convocatoriaAbierta],
    );
    const tipos = eventos.rows.map((e) => e.event_type);
    expect(tipos).toContain("FundingSourceRegistered");
    expect(tipos).toContain("FundingCallRegistered");

    // Sin procedencia verificable NO se publica: falta la referencia, o la
    // fecha de comprobación es imposible —ambos 400, ninguna fila.
    const sinReferencia = await api.enviar(
      `/funding/instruments/${instrumento}/calls`,
      stC.sid,
      { name: `${MARCA} Convocatoria sin referencia`, verifiedOn: HOY },
    );
    expect(sinReferencia.status, "sin dirección oficial no entra al catálogo").toBe(400);

    const fechaImposible = await api.enviar(
      `/funding/instruments/${instrumento}/calls`,
      stC.sid,
      {
        name: `${MARCA} Convocatoria comprobada mañana`,
        officialUrl: "https://www.corfo.cl/fomento/futura",
        verifiedOn: EN_DIAS(7),
      },
    );
    expect(fechaImposible.status, "nadie comprobó mañana: la procedencia es inválida").toBe(400);

    const coladas = await api.migrador.sinTenant<{ n: string }>(
      `SELECT count(*)::text AS n FROM funding_call WHERE name LIKE $1`,
      [`${MARCA} Convocatoria sin referencia%`],
    );
    expect(Number(coladas.rows[0]!.n), "ninguna convocatoria sin procedencia quedó guardada").toBe(
      0,
    );
  });

  it("VT-INT-STO-001 · el almacén de archivos es un ámbito con versiones inmutables: sin sesión no hay nada, lo ajeno es 404 indistinguible y cada versión se conserva con su autor", async () => {
    // Versiones: dos adjuntos sobre la misma necesidad —el primero no se pierde.
    const v1 = await api.ok<Documento>(
      await api.enviar(`/needs/${necesidad}/documents`, empA.sid, {
        fileName: `${MARCA} declaracion-v1.pdf`,
        mimeType: "application/pdf",
        contentBase64: Buffer.from("%PDF-1.4 version uno del documento").toString("base64"),
      }),
      201,
    );
    const v2 = await api.ok<Documento>(
      await api.enviar(`/needs/${necesidad}/documents`, empA.sid, {
        fileName: `${MARCA} declaracion-v2.pdf`,
        mimeType: "application/pdf",
        contentBase64: Buffer.from("%PDF-1.4 version DOS del documento").toString("base64"),
      }),
      201,
    );
    expect(v2.id).not.toBe(v1.id);

    // Ambas versiones se listan y cada una baja SUS bytes.
    const lista = await api.ok<Documento[]>(await api.pedir(`/needs/${necesidad}/documents`, empA.sid));
    expect(lista.map((d) => d.id), "las dos versiones siguen listadas").toEqual(
      expect.arrayContaining([v1.id, v2.id]),
    );
    const bajar = async (id: string) =>
      (await api.pedir(`/needs/${necesidad}/documents/${id}/content`, empA.sid)).text();
    const bytes1 = await bajar(v1.id);
    const bytes2 = await bajar(v2.id);
    expect(bytes1, "la versión uno conserva sus bytes").toContain("version uno");
    expect(bytes2, "la versión dos conserva los suyos").toContain("version DOS");
    expect(bytes1).not.toBe(bytes2);

    // Quién las subió queda registrado en el almacén.
    const autoria = await api.migrador.comoOrg<{ uploaded_by: string }>(
      empA.org,
      `SELECT uploaded_by FROM file_asset WHERE id = ANY($1::uuid[]) ORDER BY created_at`,
      [[v1.id, v2.id]],
    );
    expect(autoria.rows).toHaveLength(2);
    for (const fila of autoria.rows) {
      expect(fila.uploaded_by, "cada versión conserva quién la subió").toBe(empA.identidad);
    }

    // El almacén es append-only para el runtime: sólo SELECT e INSERT — las
    // versiones no se pueden reescribir ni borrar desde la aplicación.
    const privilegios = await api.migrador.sinTenant<{ privilege_type: string }>(
      `SELECT DISTINCT privilege_type FROM information_schema.role_table_grants
        WHERE table_name = 'file_asset' AND grantee = 'vt_app_runtime'`,
    );
    const otorgados = privilegios.rows.map((p) => p.privilege_type);
    expect(otorgados, "el runtime lee e inserta").toEqual(
      expect.arrayContaining(["SELECT", "INSERT"]),
    );
    expect(otorgados, "el runtime no reescribe versiones").not.toContain("UPDATE");
    expect(otorgados, "el runtime no borra versiones").not.toContain("DELETE");

    // Controles de ámbito: misma URL, tres puertas. Sin sesión no hay nada
    // (401); desde el tenant ajeno es 404 INDISTINGUIBLE de la inexistente.
    const sinSesion = await fetch(
      `${api.baseUrl}/api/v1/needs/${necesidad}/documents/${v1.id}/content`,
    );
    expect(sinSesion.status, "el contenido nunca es una URL pública").toBe(401);

    const ajena = await api.pedir(`/needs/${necesidad}/documents/${v1.id}/content`, uniB.sid);
    const inexistente = await api.pedir(
      `/needs/${necesidad}/documents/${v1.id}/content`.replace(necesidad, randomUUID()),
      uniB.sid,
    );
    expect(ajena.status, "lo ajeno no se distingue de lo inexistente").toBe(inexistente.status);
    expect(ajena.status).toBe(404);

    // La lista ajena tampoco abre: mismo 404 que una necesidad inventada.
    const listaAjena = await api.pedir(`/needs/${necesidad}/documents`, uniB.sid);
    const listaInventada = await api.pedir(`/needs/${randomUUID()}/documents`, uniB.sid);
    expect(listaAjena.status).toBe(listaInventada.status);
    expect(listaAjena.status).toBe(404);

    // Control de integridad a la entrada: un ejecutable disfrazado de PDF no
    // se custodia —se rechaza antes de tocar el almacén—.
    const disfrazado = await api.enviar(`/needs/${necesidad}/documents`, empA.sid, {
      fileName: `${MARCA} malware.pdf`,
      mimeType: "application/pdf",
      contentBase64: Buffer.from("MZ\x90\x00 ejecutable disfrazado").toString("base64"),
    });
    expect(disfrazado.status, "el contenido que no casa con su tipo se rechaza").toBe(400);
    const colado = await api.migrador.comoOrg<{ n: string }>(
      empA.org,
      `SELECT count(*)::text AS n FROM file_asset WHERE organization_id = $1 AND file_name LIKE $2`,
      [empA.org, `${MARCA} malware%`],
    );
    expect(Number(colado.rows[0]!.n), "el archivo rechazado no quedó en el almacén").toBe(0);
  });

  it("VT-INT-AI-001 · el proveedor de IA sólo es alcanzable desde la capa de orquestación: el árbol no tiene referencias fuera de modules/ai y el consumo siempre sale por el catálogo", async () => {
    // (a) Análisis estático del árbol: ni SDKs ni puntos de entrada del
    // proveedor fuera de la capa de orquestación. El dominio —needs,
    // challenges, funding…— no conoce el nombre de ningún proveedor.
    const aqui = dirname(fileURLToPath(import.meta.url));
    const raizApi = join(aqui, ".."); // apps/api/src
    const raizPackages = join(aqui, "..", "..", "..", "..", "packages"); // <raíz>/packages
    const candidatos = [
      ...fuentesBajo(raizApi).filter(
        (p) =>
          !p.replaceAll("\\", "/").includes("modules/ai") && // rutas de Windows llevan "\\"
          !p.includes("aceptacion") &&
          !p.includes("pruebas") &&
          !p.includes("mocks"),
      ),
      ...fuentesBajo(raizPackages),
    ];
    // Patrones de ALTA señal: importación de SDK de proveedor o punto de
    // entrada de su API. Los nombres de variables de entorno en el arnés de
    // pruebas y en el CLI de humo no son egreso de red: no coinciden con estos
    // patrones a propósito.
    const PATRON_PROHIBIDO =
      /@google\/genai|@anthropic-ai\/|from ["']openai["']|generativelanguage\.googleapis|api\.openai\.com|api\.anthropic\.com/;
    const fugas: string[] = [];
    for (const archivo of candidatos) {
      // Rutas compuestas desde la raíz del repositorio y nombres leídos del propio árbol.
      // eslint-disable-next-line security/detect-non-literal-fs-filename
      const texto = readFileSync(archivo, "utf8");
      if (PATRON_PROHIBIDO.test(texto)) fugas.push(archivo);
    }
    expect(
      fugas,
      `referencias al proveedor fuera de modules/ai: ${fugas.join(", ") || "ninguna"}`,
    ).toEqual([]);

    // (b) En ejecución: el consumo existe sólo a través de la orquestación —
    // cada interacción registrada lleva agente del catálogo y proveedor
    // resuelto por él. Pedir asistencia por el camino del producto…
    const asistencia = await api.ok<{ suggestions: unknown[] }>(
      await api.enviar(`/needs/${necesidad}/actions/structure-with-ai`, empA.sid),
    );
    expect(asistencia.suggestions.length, "la asistencia respondió").toBeGreaterThan(0);
    const consumo = await api.migrador.comoOrg<{
      purpose: string;
      agent_code: string | null;
      provider: string;
      outcome: string;
    }>(
      empA.org,
      `SELECT purpose, agent_code, provider, outcome FROM ai_interaction
        WHERE organization_id = $1 AND subject_id = $2`,
      [empA.org, necesidad],
    );
    expect(consumo.rows.length, "el consumo quedó registrado").toBeGreaterThan(0);
    for (const fila of consumo.rows) {
      expect(fila.agent_code, "cada consumo nombra el agente del catálogo que atendió").toBe(
        "AI-01",
      );
      expect(fila.purpose, "la función pedida es la del catálogo").toBe("AI-01");
    }

    // …y una configuración rota degrada SIN consumo: no hay un camino directo
    // que se salte la capa y llame al proveedor por su cuenta.
    await api.migrador.sinTenant(
      `UPDATE ai_agent SET provider = 'proveedor-directo-inventado' WHERE code = 'AI-01'`,
    );
    try {
      reiniciarAsistente();
      const caido = await api.enviar(`/needs/${necesidad}/actions/structure-with-ai`, empA.sid);
      expect(caido.status, "la orquestación rechaza lo que no está registrado").toBe(503);
      expect(((await caido.json()) as Envelope).error?.code).toBe("VT_AI_PROVIDER_UNAVAILABLE");
      const consumoAjeno = await api.migrador.comoOrg<{ n: string }>(
        empA.org,
        `SELECT count(*)::text AS n FROM ai_interaction
          WHERE organization_id = $1 AND provider = 'proveedor-directo-inventado'`,
        [empA.org],
      );
      expect(
        Number(consumoAjeno.rows[0]!.n),
        "el proveedor inventado jamás corrió: nadie lo llamó directamente",
      ).toBe(0);
    } finally {
      await api.migrador.sinTenant(`UPDATE ai_agent SET provider = NULL WHERE code = 'AI-01'`);
      reiniciarAsistente();
    }
  });
});
