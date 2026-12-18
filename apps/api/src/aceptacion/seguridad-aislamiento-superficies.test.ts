/**
 * ACEPTACIÓN — Seguridad: el aislamiento entre tenants se aplica en cada
 * superficie de salida (VT-SEC-TEN-004 · P0).
 *
 * Fuente de la obligación: definicion/ ANX-01 + ANX-02 (tests/aceptacion/
 * requisitos.json). Las aserciones se escriben contra el criterio, no contra
 * el código:
 *
 *   VT-SEC-TEN-004 · «aplicar aislamiento en UI, backend, API, búsqueda,
 *   export, integración, IA, archivos y analítica»: la búsqueda ya la cubre
 *   VT-SEC-SEARCH-001 y la exportación masiva VT-SEC-EXP-001; aquí se atacan
 *   las superficies que quedan, siempre por los DOS LADOS — el dueño sí llega
 *   a lo suyo (positivo) y el de afuera recibe un 404/403 indistinguible o un
 *   catálogo sin rastro ajeno (negativo):
 *
 *     · API directa (ficha de la necesidad ajena),
 *     · archivos (lista y descarga de documentos de la necesidad ajena),
 *     · IA (las sugerencias de la necesidad ajena no se leen ni se piden),
 *     · export (el CSV de una organización no lleva ni una fila de la ajena).
 *
 * El corpus es el C1 Ñuble/Biobío (mocks/mock-corpus.ts): Rodrigo (Agrícola,
 * empresa), María (UnACh, universidad) y Carla (UBB, universidad).
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { randomUUID } from "node:crypto";
import { arrancar, type AplicacionDePrueba } from "./arnes";
import {
  MARIA_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  ORG_UNACH,
  ORG_AGRICOLA_LAS_VEGAS,
  ORG_UBB,
  RODRIGO_VT_IDENTITY,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  CARLA_VT_IDENTITY,
  MEMBERSHIP_CARLA_UBB,
} from "../mocks/mock-corpus";

const MARCA = `seg2-${Date.now().toString(36)}`;

interface Envelope {
  error?: { code?: string; message?: string; correlationId?: string };
}

describe("Aceptación Seguridad — VT-SEC-TEN-004", () => {
  let api: AplicacionDePrueba;
  const SID_RODRIGO = randomUUID();
  const SID_MARIA = randomUUID();
  const SID_CARLA = randomUUID();

  /** Necesidad privada de Agrícola con un documento adjunto. */
  let necesidadAjena: string;
  let documentoAjeno: string;

  /** El cuerpo de error con ids normalizados, para comparar indistinguibles. */
  const cuerpoComparable = async (res: Response) => {
    const texto = JSON.stringify((await res.json()) as Envelope);
    return texto.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "<id>");
  };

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
    await api.acuñarSesion(SID_CARLA, {
      identityId: CARLA_VT_IDENTITY,
      displayName: "Carla Muñoz",
      organizationId: ORG_UBB,
      membershipId: MEMBERSHIP_CARLA_UBB,
      role: "gestor_institucional",
    });

    // La necesidad privada ajena y su documento: los objetos que nadie más
    // debe ver en ninguna superficie.
    necesidadAjena = (
      await api.ok<{ id: string; visibility: string }>(
        await api.enviar("/needs", SID_RODRIGO, {
          // Calidad en origen: comuna del catálogo (San Carlos) y sector.
          communeCut: "16301", sectorCode: "salud",
          title: `${MARCA} trazabilidad de packing`,
          description: "Se pierde fruta entre el packing y el despacho.",
        }),
        201,
      )
    ).id;
    expect(
      (await api.pedir(`/needs/${necesidadAjena}`, SID_RODRIGO)).status,
      "precondición: el dueño lee su necesidad",
    ).toBe(200);
    documentoAjeno = (
      await api.ok<{ id: string }>(
        await api.enviar(`/needs/${necesidadAjena}/documents`, SID_RODRIGO, {
          fileName: `${MARCA}-antecedentes.txt`,
          mimeType: "text/plain",
          contentBase64: Buffer.from("Antecedentes: volumen anual y contraparte técnica.", "utf8").toString(
            "base64",
          ),
        }),
        201,
      )
    ).id;
  });

  afterAll(async () => {
    // Sólo las filas propias de esta corrida: el documento, la necesidad (en
    // cascada, sus sugerencias) y el consumo de IA que la asistencia dejó. Los
    // audit_event quedan: append-only.
    await api.migrador.comoOrg(
      ORG_AGRICOLA_LAS_VEGAS,
      `DELETE FROM ai_interaction WHERE subject_type = 'need' AND subject_id = $1`,
      [necesidadAjena],
    );
    await api.migrador.comoOrg(
      ORG_AGRICOLA_LAS_VEGAS,
      `DELETE FROM field_origin WHERE subject_id = $1`,
      [necesidadAjena],
    );
    await api.migrador.comoOrg(
      ORG_AGRICOLA_LAS_VEGAS,
      `DELETE FROM file_asset WHERE id = $1`,
      [documentoAjeno],
    );
    await api.migrador.comoOrg(
      ORG_AGRICOLA_LAS_VEGAS,
      `DELETE FROM need WHERE id = $1`,
      [necesidadAjena],
    );
    await api.cerrar();
  });

  it("VT-SEC-TEN-004 · API: ficha de la necesidad ajena, 404 indistinguible (negativo)", async () => {
    const ajena = await api.pedir(`/needs/${necesidadAjena}`, SID_MARIA);
    const inventada = await api.pedir(`/needs/${randomUUID()}`, SID_MARIA);
    expect(ajena.status, "la ajena no se abre por API").toBe(404);
    expect(
      await cuerpoComparable(ajena),
      "el 404 de la ajena es el mismo cuerpo que el de una inexistente",
    ).toBe(await cuerpoComparable(inventada));

    // Y su lista del catálogo tampoco la trae (con la marca que sólo ella lleva).
    const listado = await api.ok<Array<{ id: string; title?: string }>>(
      await api.pedir(`/needs?limit=200`, SID_MARIA),
    );
    expect(
      listado.filter((n) => n.id === necesidadAjena),
      "la privada ajena no aparece en el catálogo de otra organización",
    ).toEqual([]);
  });

  it("VT-SEC-TEN-004 · archivos: documentos de la ajena, 404 indistinguible (negativo) y el dueño sí los lee (positivo)", async () => {
    // El dueño lista y descarga lo suyo.
    const propios = await api.ok<Array<{ id: string }>>(
      await api.pedir(`/needs/${necesidadAjena}/documents`, SID_RODRIGO),
    );
    expect(
      propios.some((d) => d.id === documentoAjeno),
      "el dueño ve los documentos de su necesidad",
    ).toBe(true);
    const bytes = await api.pedir(`/needs/${necesidadAjena}/documents/${documentoAjeno}/content`, SID_RODRIGO);
    expect(bytes.status, "el dueño descarga sus bytes").toBe(200);

    // La ajena no lista ni descarga: mismo 404 que una necesidad inventada.
    for (const [quien, sid] of [["María (UnACh)", SID_MARIA], ["Carla (UBB)", SID_CARLA]] as const) {
      const lista = await api.pedir(`/needs/${necesidadAjena}/documents`, sid);
      const listaInventada = await api.pedir(`/needs/${randomUUID()}/documents`, sid);
      expect(lista.status, `${quien}: los documentos de la ajena no se listan`).toBe(404);
      expect(await cuerpoComparable(lista)).toBe(await cuerpoComparable(listaInventada));

      const descarga = await api.pedir(`/needs/${necesidadAjena}/documents/${documentoAjeno}/content`, sid);
      const descargaInventada = await api.pedir(`/needs/${randomUUID()}/documents/${randomUUID()}/content`, sid);
      expect(descarga.status, `${quien}: los bytes de la ajena no se descargan`).toBe(404);
      expect(await cuerpoComparable(descarga)).toBe(await cuerpoComparable(descargaInventada));

      // Y adjuntar sobre la ajena tampoco: misma respuesta que sobre una inventada.
      const adjuntar = await api.enviar(`/needs/${necesidadAjena}/documents`, sid, {
        fileName: `${MARCA}-intruso.txt`,
        mimeType: "text/plain",
        contentBase64: Buffer.from("no debería entrar", "utf8").toString("base64"),
      });
      const adjuntarInventada = await api.enviar(`/needs/${randomUUID()}/documents`, sid, {
        fileName: `${MARCA}-intruso.txt`,
        mimeType: "text/plain",
        contentBase64: Buffer.from("no debería entrar", "utf8").toString("base64"),
      });
      expect(adjuntar.status, `${quien}: no se adjunta sobre la ajena`).toBe(404);
      expect(await cuerpoComparable(adjuntar)).toBe(await cuerpoComparable(adjuntarInventada));
    }

    // Ninguna de las tentativas dejó un archivo ajeno en la base: el documento
    // de la corrida sigue siendo el único de esta necesidad.
    const filas = await api.migrador.comoOrg<{ n: string }>(
      ORG_AGRICOLA_LAS_VEGAS,
      `SELECT count(*)::text AS n FROM file_asset WHERE need_id = $1`,
      [necesidadAjena],
    );
    expect(Number(filas.rows[0]!.n), "las escrituras rechazadas no dejaron filas").toBe(1);
  });

  it("VT-SEC-TEN-004 · IA: las sugerencias de la ajena no se leen (negativo) y las propias sí (positivo)", async () => {
    // El dueño pide asistencia y luego lee sus sugerencias.
    const asistencia = await api.ok<{ suggestions: Array<{ suggestionId: string; text: string }> }>(
      await api.enviar(`/needs/${necesidadAjena}/actions/structure-with-ai`, SID_RODRIGO),
    );
    expect(asistencia.suggestions.length, "la IA respondió al dueño").toBeGreaterThan(0);
    const propias = await api.ok<{ suggestions: Array<{ suggestionId: string }> }>(
      await api.pedir(`/needs/${necesidadAjena}/suggestions`, SID_RODRIGO),
    );
    expect(
      propias.suggestions.some((s) => s.suggestionId === asistencia.suggestions[0]!.suggestionId),
      "el dueño lee las sugerencias de su necesidad",
    ).toBe(true);

    // La ajena ni se lee ni se pide: la superficie de IA aplica el mismo
    // aislamiento que el resto de la API.
    for (const [quien, sid] of [["María (UnACh)", SID_MARIA], ["Carla (UBB)", SID_CARLA]] as const) {
      const leer = await api.pedir(`/needs/${necesidadAjena}/suggestions`, sid);
      const leerInventada = await api.pedir(`/needs/${randomUUID()}/suggestions`, sid);
      expect(leer.status, `${quien}: no lee las sugerencias de la ajena`).toBe(404);
      expect(await cuerpoComparable(leer)).toBe(await cuerpoComparable(leerInventada));

      const pedirAsistencia = await api.enviar(`/needs/${necesidadAjena}/actions/structure-with-ai`, sid);
      const pedirInventada = await api.enviar(`/needs/${randomUUID()}/actions/structure-with-ai`, sid);
      expect(pedirAsistencia.status, `${quien}: no gasta IA sobre la ajena`).toBe(404);
      expect(await cuerpoComparable(pedirAsistencia)).toBe(await cuerpoComparable(pedirInventada));
    }
  });

  it("VT-SEC-TEN-004 · export: el CSV de una organización no lleva filas de la ajena (negativo + positivo)", async () => {
    // María exporta el catálogo de UnACh: su CSV trae lo suyo…
    const res = await api.pedir(`/exports/needs.csv`, SID_MARIA);
    expect(res.status, "la exportación masiva responde para quien puede").toBe(200);
    const csv = await res.text();
    expect(csv.length, "el CSV no está vacío").toBeGreaterThan(0);

    // …y ni una sola fila de la necesidad privada de Agrícola: ni el título ni
    // la marca que sólo ella lleva. Una exportación es la copia que vive fuera
    // del sistema: si cruzara un tenant, la fuga sería total.
    expect(csv, "el CSV ajeno no contiene el título de la privada").not.toContain(`${MARCA} trazabilidad`);
    expect(csv, "el CSV ajeno no contiene la marca de la corrida").not.toContain(MARCA);
  });
});
