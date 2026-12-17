/**
 * ACEPTACIÓN — Seguridad/privacidad: objetos y archivos asociados a ámbito y
 * permisos, controles de archivos cargados, minimización de datos, cifrado de
 * credenciales en reposo y separación de datos productivos (VT-SEC-DAT-001,
 * VT-SEC-FILE-001, VT-PRIV-001, VT-SEC-CRYPT-002, VT-SEC-SDLC-001 · P0).
 *
 * Fuente de la obligación: definicion/ ANX-01 + ANX-02 (tests/aceptacion/
 * requisitos.json). Las aserciones se escriben contra el criterio, no contra
 * el código:
 *
 *   VT-SEC-DAT-001 · «asociar objetos y archivos relevantes a sensibilidad,
 *   visibilidad, ámbito y permisos»: el archivo subido queda atado al ámbito
 *   (organization_id del contexto, jamás del cliente), a su objeto (need_id),
 *   a su autor (uploaded_by) y a los permisos de éste: la base, leída con el
 *   inquilino AJENO, devuelve CERO filas de él (RLS), y por API da el mismo
 *   404 que si no existiera.
 *   VT-SEC-FILE-001 · «aplicar controles de seguridad a archivos cargados»:
 *   los bytes se comprueban, no lo que declara quien sube — un ejecutable
 *   declarado como PNG y un PDF con /JavaScript se rechazan (400), los
 *   formatos de verdad entran (201), y lo rechazado no deja fila.
 *   VT-PRIV-001 · «minimizar datos recolectados y procesados»: el sistema no
 *   recoge más de lo que el contrato dice — campos personales extra que el
 *   cliente mande no se persisten ni se devuelven — y la entrega de datos
 *   personales excluye las credenciales de sesión.
 *   VT-SEC-CRYPT-002 · «cifrar datos y archivos en reposo según riesgo»: la
 *   credencial de sesión —la llave que abre cualquier puerta— no se guarda en
 *   claro: en reposo hay su hash, irreversible.
 *   VT-SEC-SDLC-001 · «separar datos productivos de ambientes de desarrollo y
 *   pruebas»: la base sobre la que corren las pruebas contiene SÓLO el corpus
 *   sintético C1 y fixtures de arnés con marca de corrida: ninguna fila de
 *   persona u organización de nombre no sintético.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createHash, randomUUID } from "node:crypto";
import { arrancar, type AplicacionDePrueba } from "./arnes";
import {
  MARIA_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  ORG_UNACH,
  ORG_AGRICOLA_LAS_VEGAS,
  RODRIGO_VT_IDENTITY,
  MEMBERSHIP_RODRIGO_AGRICOLA,
} from "../mocks/mock-corpus";

const MARCA = `seg5-${Date.now().toString(36)}`;

/** Firmas reales, escritas por código (lección del repo: sin escapes frágiles). */
const PNG_REAL = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from("relleno-de-png", "utf8"),
]);
const PDF_REAL = Buffer.concat([
  Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a]),
  Buffer.from("1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\nInforme de poscosecha.", "latin1"),
]);
const EXE_COMO_PNG = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]);
const PDF_CON_CARGA = Buffer.concat([
  Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a]),
  Buffer.from("1 0 obj << /S /JavaScript /JS (app.alert(1)) >> endobj\n", "latin1"),
]);

describe("Aceptación Seguridad/Privacidad — VT-SEC-DAT-001 · FILE-001 · PRIV-001 · CRYPT-002 · SDLC-001", () => {
  let api: AplicacionDePrueba;
  const SID_RODRIGO = randomUUID();
  const SID_MARIA = randomUUID();
  const SID_CRYPT = randomUUID();

  /** La necesidad privada de Rodrigo: el objeto al que se asocian los archivos. */
  let necesidad: string;
  /** Las necesidades de la corrida, para borrarlas al final. */
  const necesidades: string[] = [];
  /** Los archivos de la corrida (para borrarlos). */
  const archivos: string[] = [];

  beforeAll(async () => {
    api = await arrancar(MARCA);
    await api.acuñarSesion(SID_RODRIGO, {
      identityId: RODRIGO_VT_IDENTITY,
      displayName: "Rodrigo Pérez",
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });
    await api.acuñarSesion(SID_MARIA, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
      role: "gestor_institucional",
    });
    // La sesión cuya credencial se inspecciona en reposo (CRYPT-002).
    await api.acuñarSesion(SID_CRYPT, {
      identityId: RODRIGO_VT_IDENTITY,
      displayName: "Rodrigo Pérez",
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });
    necesidad = (
      await api.ok<{ id: string; visibility: string }>(
        await api.enviar("/needs", SID_RODRIGO, {
          title: `${MARCA} orden de la bodega`,
          description: "La bodega del packing pierde trazabilidad.",
          // Calidad en origen (17-12-2026): comuna del catálogo (San Carlos) y sector.
          communeCut: "16301",
          sectorCode: "salud",
        }),
        201,
      )
    ).id;
    necesidades.push(necesidad);
    expect(
      (await api.pedir(`/needs/${necesidad}`, SID_RODRIGO)).status,
      "precondición: el dueño lee su necesidad",
    ).toBe(200);
  });

  afterAll(async () => {
    // Los archivos de la corrida y la necesidad; el consumo de IA no se usó
    // aquí. Los audit_event quedan: append-only.
    for (const id of archivos) {
      await api.migrador.comoOrg(ORG_AGRICOLA_LAS_VEGAS, `DELETE FROM file_asset WHERE id = $1`, [id]);
    }
    for (const id of necesidades) {
      await api.migrador.comoOrg(ORG_AGRICOLA_LAS_VEGAS, `DELETE FROM field_origin WHERE subject_id = $1`, [id]);
      await api.migrador.comoOrg(ORG_AGRICOLA_LAS_VEGAS, `DELETE FROM need WHERE id = $1`, [id]);
    }
    await api.cerrar();
  });

  it("VT-SEC-DAT-001 · el archivo queda asociado a ámbito, objeto, autor y permisos (positivo) y el inquilino ajeno no lo ve ni en la base (negativo)", async () => {
    const subido = await api.ok<{ id: string; fileName: string; mimeType: string; sizeBytes: number; content?: unknown }>(
      await api.enviar(`/needs/${necesidad}/documents`, SID_RODRIGO, {
        fileName: `${MARCA}-antecedentes.txt`,
        mimeType: "text/plain",
        contentBase64: Buffer.from("Volumen anual y contraparte técnica.", "utf8").toString("base64"),
      }),
      201,
    );
    archivos.push(subido.id);
    expect(subido.fileName).toBe(`${MARCA}-antecedentes.txt`);
    expect(subido.content, "el wire jamás devuelve los bytes").toBeUndefined();

    // La fila: ámbito del contexto (no del cliente), objeto al que se adjunta,
    // autor canónico. Se lee con el inquilino del dueño, que es cómo la base
    // la ve bajo su política.
    const fila = await api.migrador.comoOrg<{
      organization_id: string;
      need_id: string;
      uploaded_by: string;
      file_name: string;
    }>(
      ORG_AGRICOLA_LAS_VEGAS,
      `SELECT organization_id, need_id, uploaded_by, file_name
         FROM file_asset WHERE id = $1`,
      [subido.id],
    );
    expect(fila.rows.length, "la fila existe bajo el inquilino del dueño").toBe(1);
    expect(fila.rows[0]!.organization_id, "el ámbito es la organización del contexto (ADR-026)").toBe(
      ORG_AGRICOLA_LAS_VEGAS,
    );
    expect(fila.rows[0]!.need_id, "el archivo queda atado a su objeto").toBe(necesidad);
    expect(fila.rows[0]!.uploaded_by, "el autor es la identidad canónica del actor").toBe(RODRIGO_VT_IDENTITY);

    // El mismo SELECT con el inquilino AJENO: la política de la base devuelve
    // cero filas. El permiso no vive sólo en la API: el dato, leído por debajo
    // de ella, tampoco se mueve de ámbito.
    const ajena = await api.migrador.comoOrg(
      ORG_UNACH,
      `SELECT id FROM file_asset WHERE id = $1`,
      [subido.id],
    );
    expect(ajena.rows.length, "la base, con el inquilino ajeno, no devuelve la fila (RLS)").toBe(0);

    // Y por API la ajena responde 404 igual que una inventada: los permisos
    // del objeto asociado (la necesidad) mandan sobre el archivo.
    const listaAjena = await api.pedir(`/needs/${necesidad}/documents`, SID_MARIA);
    const listaInventada = await api.pedir(`/needs/${randomUUID()}/documents`, SID_MARIA);
    expect(listaAjena.status, "el ajeno no lista los documentos").toBe(404);
    const normaliza = async (r: Response) =>
      JSON.stringify(await r.json()).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "<id>");
    expect(await normaliza(listaAjena)).toBe(await normaliza(listaInventada));

    // La evidencia del adjunto se escribe sin el nombre (puede llevar PII):
    // sólo identificadores y códigos.
    const auditoria = await api.migrador.comoOrg<{ event_type: string; detail: Record<string, unknown> }>(
      ORG_AGRICOLA_LAS_VEGAS,
      `SELECT event_type, detail FROM audit_event
        WHERE subject_type = 'need' AND subject_id = $1 AND event_type = 'DocumentAttached'
        ORDER BY id DESC LIMIT 1`,
      [necesidad],
    );
    expect(auditoria.rows.length, "el adjunto queda auditado").toBe(1);
    expect(auditoria.rows[0]!.detail.fileAssetId, "el detalle lleva el id del archivo").toBe(subido.id);
    expect(
      JSON.stringify(auditoria.rows[0]!.detail),
      "el nombre del archivo (posible PII) jamás entra al detalle de auditoría",
    ).not.toContain(`${MARCA}-antecedentes`);
  });

  it("VT-SEC-FILE-001 · los controles miran los bytes: lo falso se rechaza (negativo) y lo real entra (positivo), sin dejar filas lo rechazado", async () => {
    // Positivo: un PNG de verdad entra.
    const png = await api.ok<{ id: string }>(
      await api.enviar(`/needs/${necesidad}/documents`, SID_RODRIGO, {
        fileName: `${MARCA}-plano.png`,
        mimeType: "image/png",
        contentBase64: PNG_REAL.toString("base64"),
      }),
      201,
    );
    archivos.push(png.id);

    // Un PDF normal (sin acciones automáticas) también entra.
    const pdf = await api.ok<{ id: string }>(
      await api.enviar(`/needs/${necesidad}/documents`, SID_RODRIGO, {
        fileName: `${MARCA}-informe.pdf`,
        mimeType: "application/pdf",
        contentBase64: PDF_REAL.toString("base64"),
      }),
      201,
    );
    archivos.push(pdf.id);

    // Negativos: un ejecutable declarado como imagen; un PDF que ejecuta
    // JavaScript al abrirse; un tipo fuera de la lista blanca. Los tres con
    // 400 y mensaje que dice qué pasó.
    const casos: Array<[string, string, Buffer, RegExp]> = [
      ["ejecutable declarado como PNG", `${MARCA}-virus.png`, EXE_COMO_PNG, /tipo|formato|vuelve a exportarlo|sube el documento/i],
      ["PDF con /JavaScript", `${MARCA}-tramposo.pdf`, PDF_CON_CARGA, /pdf|acción|javascript|vuelve a exportarlo|sube el documento/i],
      ["tipo fuera de la lista blanca", `${MARCA}-instalador.bin`, Buffer.from("MZ contenido"), /tipo de archivo|admite|pdf|texto|markdown|png|jpeg/i],
    ];
    for (const [caso, nombre, bytes, mensajeEsperado] of casos) {
      const res = await api.enviar(`/needs/${necesidad}/documents`, SID_RODRIGO, {
        fileName: nombre,
        mimeType: caso === "tipo fuera de la lista blanca" ? "application/octet-stream" : nombre.endsWith(".png") ? "image/png" : "application/pdf",
        contentBase64: bytes.toString("base64"),
      });
      expect(res.status, `${caso}: se rechaza con 400`).toBe(400);
      const cuerpo = (await res.json()) as { error?: { code?: string; message?: string } };
      expect(cuerpo.error?.code, `${caso}: código de validación`).toBe("VT_VALIDATION_FAILED");
      expect(cuerpo.error?.message ?? "", `${caso}: el mensaje dice qué pasó`).toMatch(mensajeEsperado);
    }

    // Lo rechazado no dejó fila: los únicos archivos de la necesidad son los
    // dos válidos de esta prueba y el del DAT-001.
    const n = await api.migrador.comoOrg<{ n: string }>(
      ORG_AGRICOLA_LAS_VEGAS,
      `SELECT count(*)::text AS n FROM file_asset WHERE need_id = $1`,
      [necesidad],
    );
    expect(Number(n.rows[0]!.n), "sólo entraron los archivos legítimos").toBe(archivos.length);
  });

  it("VT-PRIV-001 · el sistema no recoge más de lo que el contrato dice (negativo) y la entrega de datos excluye credenciales (positivo)", async () => {
    // El cliente manda campos personales que el contrato NO pide: el sistema
    // los ignora — no se persisten, no se devuelven.
    const extras = {
      fechaNacimiento: "1980-04-12",
      rut: "12.345.678-9",
      telefonoPersonal: "+56 9 5555 0101",
      direccionParticular: "Camino Rural 42, Chillán",
    };
    const creada = await api.ok<Record<string, unknown>>(
      await api.enviar("/needs", SID_RODRIGO, {
        title: `${MARCA} minimización`,
        description: "Probar que lo que el contrato no pide no se guarda.",
        // Calidad en origen (17-12-2026): comuna del catálogo (San Carlos) y sector.
        communeCut: "16301",
        sectorCode: "salud",
        ...extras,
      }),
      201,
    );
    necesidades.push(String(creada.id));
    const respuesta = JSON.stringify(creada);
    for (const [campo, valor] of Object.entries(extras)) {
      expect(respuesta.includes(String(valor)), `el valor de «${campo}» no vuelve en la respuesta`).toBe(false);
    }

    // Y la entrega del derecho de acceso (ARCOP) excluye las credenciales de
    // sesión: la persona recibe sus datos, no la llave que abre su cuenta.
    const entrega = await api.ok<Record<string, unknown>>(await api.pedir("/mis-datos-personales", SID_RODRIGO));
    const texto = JSON.stringify(entrega);
    expect(texto.includes(SID_RODRIGO), "el sid vivo jamás sale en la entrega").toBe(false);
    expect(texto.toLowerCase().includes("sid_hash"), "el hash de la sesión tampoco se sirve").toBe(false);
  });

  it("VT-SEC-CRYPT-002 · la credencial de sesión no se guarda en claro: en reposo hay su hash", async () => {
    // El sid lo conoce sólo quien lo acuñó; la base guarda el hash. Se lee la
    // fila cruda — sin RLS, es infraestructura de autenticación (0008/0004).
    const filas = await api.migrador.sinTenant<{ sid_hash: string }>(
      `SELECT sid_hash FROM vt_session WHERE sid_hash = $1`,
      [createHash("sha256").update(SID_CRYPT, "utf8").digest("hex")],
    );
    expect(filas.rows.length, "la sesión existe en reposo").toBe(1);
    expect(filas.rows[0]!.sid_hash, "el hash guardado es el sha256 del sid").toBe(
      createHash("sha256").update(SID_CRYPT, "utf8").digest("hex"),
    );
    expect(filas.rows[0]!.sid_hash.includes(SID_CRYPT), "el sid en claro no está en la fila").toBe(false);

    // Y lo que el API responde por la sesión tampoco lo expone.
    const sesion = await api.ok<Record<string, unknown>>(await api.pedir("/session", SID_CRYPT));
    expect(JSON.stringify(sesion).includes(SID_CRYPT), "la lectura de sesión no devuelve el sid").toBe(false);
  });

  it("VT-SEC-SDLC-001 · la base de pruebas contiene sólo datos sintéticos del corpus C1 y fixtures de arnés", async () => {
    // El corpus C1 (data/roles.md §3): las tres personas y las organizaciones
    // del seed, incluida la territorial de Chillán (canal, 0118). Todo lo demás
    // tiene que ser fixture de arnés: nombre prefijado con la marca de su
    // corrida (minúsculas y guiones), que es cómo se nombran en TODAS las
    // suites (arnés incluido).
    const CORPUS_PERSONAS = new Set(["María Fuentes", "Rodrigo Pérez", "Carla Muñoz"]);
    const CORPUS_ORGS = new Set([
      "Universidad Adventista de Chile",
      "Secretaría Técnica Ñuble",
      "Consultora Andes SpA",
      "Agrícola Las Vegas Ltda.",
      "Universidad del Biobío",
      "Corporación Territorial de Chillán",
    ]);
    const MARCA_DE_ARNES = /^[a-z0-9][a-z0-9-]*[a-z0-9] /;

    const personas = await api.migrador.sinTenant<{ full_name: string }>(
      `SELECT full_name FROM person`,
    );
    const ajenasP = personas.rows
      .map((r) => r.full_name)
      .filter((n) => !CORPUS_PERSONAS.has(n) && !MARCA_DE_ARNES.test(n));
    expect(
      ajenasP,
      `personas que no son corpus C1 ni fixture de arnés (¿dato productivo en el ambiente de pruebas?): ${ajenasP.join(", ")}`,
    ).toEqual([]);

    const orgs = await api.migrador.sinTenant<{ legal_name: string }>(
      `SELECT legal_name FROM organization`,
    );
    const ajenasO = orgs.rows
      .map((r) => r.legal_name)
      .filter((n) => !CORPUS_ORGS.has(n) && !MARCA_DE_ARNES.test(n));
    expect(
      ajenasO,
      `organizaciones que no son corpus C1 ni fixture de arnés (¿dato productivo en el ambiente de pruebas?): ${ajenasO.join(", ")}`,
    ).toEqual([]);
  });
});
