/**
 * #327 — quién LEE una necesidad ajena, por HTTP (migración 0092).
 *
 * La universidad lista y abre la necesidad CONVERTIDA de una empresa de su
 * misma región: decisiones I-5 e I-6 del 07-10-2026
 * (`gobernanza/DECISIONES_INTERINAS_2026-10-07.md`), ratificadas por el dueño el
 * 13-10-2026. Necesita la 0092 aplicada; sin ella sale en ROJO, empezando por
 * la primera prueba, que lo dice. Lo que no depende de quién lea está en
 * `necesidad-ajena-invariantes-http.test.ts`.
 *
 * ─────────────────────────────────────────── CADA PRUEBA DICE DE QUÉ CLASE ES
 *
 *   R  RATIFICADO. Sale literalmente de I-5 e I-6: se ve desde `converted`;
 *      misma región cuando las dos la declaran; la lee la universidad, con rol
 *      y tipo atados; otra empresa no; en listado y en ficha. Vale sin condición.
 *
 *   D  DECISIÓN QUE FALTA, CERRADA POR DEFECTO. La ratificación no lo cubre y
 *      se deja lo más protector. La prueba fija ESE valor por defecto: si el
 *      dueño decide abrirlo, cambia de signo a conciencia. Son: la región sin
 *      declarar, la Secretaría Técnica, el gobierno regional, los estados
 *      posteriores a `converted`, las tablas hijas y los campos que viajan.
 *
 *   C  CONTRASTE con lo que ya hacía la 0083 por ficha, que no es de esta
 *      migración y que con ella queda a la vista.
 *
 *   G  El GOBIERNO REGIONAL, del otro lado de su D: la 0092 deja su política
 *      escrita y sin ejecutar. El bloque G la instala mientras dura, mide qué
 *      haría y la retira.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { escucharEnLoopback } from "./pruebas/escuchar";
import {
  sembrarPartidaDeRegion,
  restosDeLaPartida,
  type Actor,
  type PartidaDeRegion,
  type SesionExtra,
} from "./pruebas/partida-de-region";
import {
  CREAR_POLITICA_DEL_GOBIERNO_REGIONAL,
  instalarPoliticaDelGobiernoRegional,
  politicaDelGobiernoRegionalInstalada,
} from "./pruebas/politica-del-gobierno-regional";

const MARCA = `a327p-${Date.now().toString(36)}`;
const PALABRA = "cribado";
const DOC_TEXTO = "Antecedentes de la necesidad: volumen anual.";
const INEXISTENTE = "00000000-0000-4000-8000-0000000000ff";
const MIGRACION = join(
  __dirname,
  "../../../db/migrations/0092_la_necesidad_convertida_se_lee_en_su_region.sql",
);

interface Necesidad {
  id: string;
  title: string;
  status: string;
  originalText?: string | null;
  organizationName?: string | null;
  ownedByActiveOrganization?: boolean;
  challengeId?: string | null;
  fieldOrigins?: Record<string, string>;
}

describe("#327 · la necesidad convertida se lee en su región (migración 0092)", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  let p: PartidaDeRegion;

  let borrador: string;
  let estructurada: string;
  let archivada: string;
  let convertida: string;
  let documento: string;
  let desafio: string;
  /** La convertida de la empresa que NO declara región. */
  let convertidaSinRegion: string;

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json", ...(init.headers ?? {}) },
    });
  const json = async <T>(res: Response) => (await res.json()) as T;
  const enviar = (ruta: string, sid: string, cuerpo: unknown = {}, method = "POST") =>
    pedir(ruta, sid, { method, body: JSON.stringify(cuerpo) });
  const sinCorrelacion = async (r: Response) =>
    JSON.stringify(await r.json()).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "<id>");

  const crear = async (sid: string, titulo: string) => {
    const res = await enviar("/needs", sid, { title: titulo, description: "Se pierde fruta por falta de frío." });
    expect(res.status, await res.clone().text()).toBe(201);
    return (await json<{ id: string }>(res)).id;
  };
  const convertir = async (sid: string, id: string, titulo: string) => {
    const res = await enviar(`/needs/${id}/actions/convert`, sid, {
      title: titulo,
      objective: "reducir la pérdida de fruta",
      scope: "packing, temporada 2027",
    });
    expect(res.status, await res.clone().text()).toBe(201);
    return (await json<{ id: string }>(res)).id;
  };
  /** El listado de un actor: las filas, el total que anuncia y sus ids. */
  const listado = async (actor: Actor | SesionExtra, consulta = "limit=200") => {
    const res = await pedir(`/needs?${consulta}`, p.sid[actor]);
    expect(res.status, `${actor}: ${await res.clone().text()}`).toBe(200);
    const filas = await json<Necesidad[]>(res);
    return { filas, total: Number(res.headers.get("x-total-count")), ids: filas.map((n) => n.id) };
  };
  /** Las necesidades de la partida (de cualquiera de las dos empresas dueñas) que ve un actor. */
  const deLaPartida = (ids: string[]) =>
    ids.filter((id) => [borrador, estructurada, archivada, convertida, convertidaSinRegion].includes(id)).sort();
  /** El 404 de una necesidad es, salvo la correlación, el de una que no existe. */
  const esElMismo404 = async (id: string, sid: string, quien: string) => {
    const res = await pedir(`/needs/${id}`, sid);
    expect(res.status, quien).toBe(404);
    expect(await sinCorrelacion(res), quien).toBe(await sinCorrelacion(await pedir(`/needs/${INEXISTENTE}`, sid)));
  };

  beforeAll(async () => {
    migrador = migradorConTenant("00000000-0000-4000-8000-000000000000", process.env.DATABASE_MIGRATION_URL!);

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    p = await sembrarPartidaDeRegion(migrador, app.get(SessionService), MARCA);

    borrador = await crear(p.sid.empresa, `${MARCA} ${PALABRA} borrador`);
    estructurada = await crear(p.sid.empresa, `${MARCA} ${PALABRA} estructurada`);
    archivada = await crear(p.sid.empresa, `${MARCA} ${PALABRA} archivada`);
    convertida = await crear(p.sid.empresa, `${MARCA} ${PALABRA} convertida`);
    const doc = await enviar(`/needs/${convertida}/documents`, p.sid.empresa, {
      fileName: `${MARCA}-antecedentes.txt`,
      mimeType: "text/plain",
      contentBase64: Buffer.from(DOC_TEXTO, "utf8").toString("base64"),
    });
    expect(doc.status, await doc.clone().text()).toBe(201);
    documento = (await json<{ id: string }>(doc)).id;
    desafio = await convertir(p.sid.empresa, convertida, `${MARCA} desafío`);
    await migrador.comoOrg(p.org.empresa, `UPDATE need SET status = 'structured' WHERE id = $1`, [estructurada]);
    await migrador.comoOrg(p.org.empresa, `UPDATE need SET status = 'archived' WHERE id = $1`, [archivada]);

    convertidaSinRegion = await crear(p.sid.empresaSinRegion, `${MARCA} ${PALABRA} convertida sin región`);
    await convertir(p.sid.empresaSinRegion, convertidaSinRegion, `${MARCA} desafío sin región`);
  });

  afterAll(async () => {
    try {
      await p?.limpiar();
      expect(await restosDeLaPartida(migrador, MARCA), "la limpieza dejó organizaciones o personas").toBe(0);
    } finally {
      await migrador.end();
      await app.close();
      await closePool();
    }
  });

  it("la migración 0092 está aplicada en esta base", async () => {
    const politica = await migrador.sinTenant<{ polcmd: string; sin_check: boolean }>(
      `SELECT polcmd, polwithcheck IS NULL AS sin_check FROM pg_policy
        WHERE polrelid = 'public.need'::regclass
          AND polname = 'need_convertida_la_lee_la_universidad_de_su_region'`,
    );
    expect(
      politica.rows,
      "la migración 0092 NO está aplicada en esta base: este fichero mide esa política y sin ella no vale.",
    ).toEqual([{ polcmd: "r", sin_check: true }]);
  });

  // ══════════════════════════════════════════════════════════ R · RATIFICADO
  describe("R · ratificado (I-5 e I-6, literal)", () => {
    it("R1 · la universidad de la MISMA región lista la convertida de la empresa, y la respuesta dice que es ajena y de quién", async () => {
      const { filas, total, ids } = await listado("universidad");
      expect(deLaPartida(ids)).toEqual([convertida]);
      const fila = filas.find((n) => n.id === convertida)!;
      expect(fila.status).toBe("converted");
      expect(fila.ownedByActiveOrganization).toBe(false);
      expect(fila.organizationName).toBe(p.nombre.empresa);
      expect(fila.title).toBe(`${MARCA} ${PALABRA} convertida`);
      // El total cuenta las mismas filas que la página: la universidad no tiene
      // necesidades propias, así que la única es la ajena.
      expect(filas).toHaveLength(1);
      expect(total).toBe(1);
    });

    it("R2 · los filtros del listado valen también para las ajenas, y el total los sigue", async () => {
      const convertidas = await listado("universidad", "limit=200&status=converted");
      expect(convertidas.ids).toEqual([convertida]);
      expect(convertidas.total).toBe(1);
      const borradores = await listado("universidad", "limit=200&status=draft");
      expect(borradores.ids).toEqual([]);
      expect(borradores.total).toBe(0);
      const porPalabra = await listado("universidad", `limit=200&q=${PALABRA}`);
      expect(porPalabra.ids).toEqual([convertida]);
      const porOtraPalabra = await listado("universidad", "limit=200&q=zzzinexistente");
      expect(porOtraPalabra.ids).toEqual([]);
      const sinTerritorio = await listado("universidad", "limit=200&territorio=ninguno");
      expect(sinTerritorio.ids).toEqual([convertida]);
    });

    it("R3 · MISMA REGIÓN cuando las dos la declaran: misma → se lista; distinta → ni se lista ni se abre", async () => {
      expect(deLaPartida((await listado("universidad")).ids), "las dos declaran la misma").toEqual([convertida]);
      expect(deLaPartida((await listado("universidadDeOtraRegion")).ids), "las dos declaran, distinta").toEqual([]);
      await esElMismo404(convertida, p.sid.universidadDeOtraRegion, "universidad de otra región");
    });

    it("R4 · DESDE `converted`, no antes: el borrador y la estructurada no se listan", async () => {
      const { ids } = await listado("universidad");
      expect(ids).not.toContain(borrador);
      expect(ids).not.toContain(estructurada);
      await esElMismo404(borrador, p.sid.universidad, "borrador");
      await esElMismo404(estructurada, p.sid.universidad, "estructurada");
    });

    it("R5 · otra EMPRESA no: ni la lista ni la abre", async () => {
      expect(deLaPartida((await listado("otraEmpresa")).ids)).toEqual([]);
      await esElMismo404(convertida, p.sid.otraEmpresa, "otra empresa");
    });

    it("R6 · ROL Y TIPO ATADOS (I-4): en la universidad, un rol que no es el de su tipo no lista nada ajeno", async () => {
      expect(deLaPartida((await listado("universidadConRolAjeno")).ids)).toEqual([]);
    });

    it("R7 · EN LISTADO Y EN FICHA: lo que la universidad lista lo puede abrir, en sólo lectura y sin el desafío", async () => {
      const res = await pedir(`/needs/${convertida}`, p.sid.universidad);
      expect(res.status).toBe(200);
      const ficha = await json<Necesidad>(res);
      expect(ficha.ownedByActiveOrganization).toBe(false);
      expect(ficha.organizationName).toBe(p.nombre.empresa);
      expect(ficha.challengeId).toBeNull();
      expect(JSON.stringify(ficha)).not.toContain(desafio);
      // Escribirla, no: lo mide entero A3 de `necesidad-ajena-invariantes-http`.
      const escritura = await enviar(`/needs/${convertida}`, p.sid.universidad, { title: "Reescrita" }, "PATCH");
      expect(escritura.status).toBe(404);
    });

    it("R8 · y NADA MÁS que el listado y la ficha: ni la exportación, ni la búsqueda, ni la bandeja la traen", async () => {
      const sid = p.sid.universidad;
      expect((await listado("universidad")).ids).toContain(convertida);

      const csv = await pedir("/exports/needs.csv", sid);
      expect(csv.status).toBe(200);
      const exportado = await csv.text();
      expect(exportado, "la exportación se llevó una necesidad de otra organización").not.toContain(MARCA);
      expect(exportado).not.toContain(convertida);

      const busqueda = await pedir(`/search?q=${PALABRA}`, sid);
      expect(busqueda.status).toBe(200);
      expect(await busqueda.text(), "la búsqueda encontró lo ajeno").not.toContain(convertida);

      const bandeja = await pedir("/work-queue", sid);
      expect(bandeja.status).toBe(200);
      expect(await bandeja.text()).not.toContain(convertida);
    });

    it("R9 · para la dueña no cambia nada: lista sus cuatro, todas suyas, y ninguna ajena", async () => {
      const { filas, total } = await listado("empresa");
      expect(filas.map((n) => n.id).sort()).toEqual([borrador, estructurada, archivada, convertida].sort());
      expect(total).toBe(4);
      for (const n of filas) {
        expect(n.ownedByActiveOrganization).toBe(true);
        expect(n.organizationName).toBe(p.nombre.empresa);
      }
    });
  });

  // ═══════════════════════════════════ D · DECISIONES QUE FALTAN, CERRADAS
  describe("D · decisiones que faltan: cerradas por defecto", () => {
    it("D1 · REGIÓN SIN DECLARAR en una o en las dos: no se lista", async () => {
      // Quien lee no declara.
      expect(deLaPartida((await listado("universidadSinRegion")).ids), "quien lee no declara").toEqual([]);
      // La dueña no declara: la universidad de la región R sólo ve `convertida`.
      expect((await listado("universidad")).ids, "la dueña no declara").not.toContain(convertidaSinRegion);
      expect((await listado("universidadDeOtraRegion")).ids).not.toContain(convertidaSinRegion);
      // Ninguna declara.
      expect((await listado("universidadSinRegion")).ids, "ninguna declara").not.toContain(convertidaSinRegion);
    });

    it("D2 · la SECRETARÍA TÉCNICA (`operador`) no entra: ni la lista ni la abre", async () => {
      expect(deLaPartida((await listado("operador")).ids)).toEqual([]);
      await esElMismo404(convertida, p.sid.operador, "operador");
    });

    it("D3 · el GOBIERNO REGIONAL: su política no está instalada, y un organismo del Estado ni la lista ni la abre", async () => {
      expect(await politicaDelGobiernoRegionalInstalada(migrador), "alguien abrió esta decisión").toBe(false);
      for (const actor of ["organismoDelEstado", "otroOrganismoDelEstado"] as const) {
        expect(deLaPartida((await listado(actor)).ids), `${actor} lista`).toEqual([]);
        await esElMismo404(convertida, p.sid[actor], actor);
      }
    });

    it("D4 · ESTADOS POSTERIORES a `converted`: la archivada no se lista ni se abre", async () => {
      expect((await listado("universidad")).ids).not.toContain(archivada);
      await esElMismo404(archivada, p.sid.universidad, "archivada");
    });

    it("D5 · TABLAS HIJAS: ni el historial ni las sugerencias de la necesidad que sí se lee", async () => {
      const sid = p.sid.universidad;
      expect((await pedir(`/needs/${convertida}`, sid)).status).toBe(200);
      expect((await pedir(`/audit/need/${convertida}`, sid)).status, "historial").toBe(404);
      expect((await pedir(`/needs/${convertida}/suggestions`, sid)).status, "sugerencias").toBe(404);
      const ficha = await json<Necesidad>(await pedir(`/needs/${convertida}`, sid));
      expect(ficha.fieldOrigins, "origen de los campos").toEqual({});
    });
  });

  // ═════════════════════════════════════════════════════════ C · CONTRASTES
  describe("C · contrastes con lo que ya hacía la 0083 por ficha (no es de esta migración)", () => {
    it("C1 · dos reglas de región: la universidad SIN región no lista la convertida (0092) y sí la abre por ficha (0083)", async () => {
      expect((await listado("universidadSinRegion")).ids).not.toContain(convertida);
      const porFicha = await pedir(`/needs/${convertida}`, p.sid.universidadSinRegion);
      expect(porFicha.status, "la 0083 abre cuando alguna de las dos no declara región").toBe(200);
    });

    it("C2 · por ficha la 0083 mira sólo el TIPO: en la universidad, quien lleva un rol que no es el de su tipo la abre aunque no la liste", async () => {
      expect((await listado("universidadConRolAjeno")).ids).not.toContain(convertida);
      const porFicha = await pedir(`/needs/${convertida}`, p.sid.universidadConRolAjeno);
      expect(porFicha.status, "hallazgo: la lectura por ficha de la 0083 no ata rol y tipo").toBe(200);
    });

    it("C3 · por ficha la universidad recibe el texto original y los documentos (0083); en el listado el texto original no va para nadie", async () => {
      const ficha = await json<Necesidad>(await pedir(`/needs/${convertida}`, p.sid.universidad));
      expect(typeof ficha.originalText, "comportamiento de la 0083, que #327 no cambia").toBe("string");
      const docs = await json<Array<{ id: string }>>(await pedir(`/needs/${convertida}/documents`, p.sid.universidad));
      expect(docs.map((d) => d.id), "los documentos los abre la 0083, por id").toEqual([documento]);
      const fila = (await listado("universidad")).filas.find((n) => n.id === convertida)!;
      expect(Object.keys(fila)).not.toContain("originalText");
    });
  });

  // ═══════════════════════════════════════════════════ G · GOBIERNO REGIONAL
  describe("G · el gobierno regional (decisión que falta): su política, instalada sólo mientras dura este bloque", () => {
    let retirar: () => Promise<void>;

    beforeAll(async () => {
      retirar = await instalarPoliticaDelGobiernoRegional(migrador);
    });
    afterAll(async () => {
      await retirar?.();
    });

    it("G0 · la sentencia que instala la prueba es la que la migración deja escrita y sin ejecutar", () => {
      const normal = (s: string) => s.replace(/\s+/g, " ").trim();
      const lineas = readFileSync(MIGRACION, "utf8").split(/\r?\n/);
      const desde = lineas.findIndex((l) =>
        l.includes("--   CREATE POLICY need_convertida_la_lee_el_gobierno_regional ON need"),
      );
      expect(desde, "la migración ya no trae el bloque comentado del gobierno regional").toBeGreaterThan(0);
      const hasta = lineas.findIndex((l, i) => i > desde && /^--\s+\);\s*$/.test(l));
      const enLaMigracion = lineas
        .slice(desde, hasta + 1)
        .map((l) => l.replace(/^--/, ""))
        .join("\n");
      expect(normal(enLaMigracion)).toBe(normal(CREAR_POLITICA_DEL_GOBIERNO_REGIONAL));
    });

    it("G1 · el organismo del Estado de la región lista la convertida de la empresa, como ajena", async () => {
      expect(await politicaDelGobiernoRegionalInstalada(migrador)).toBe(true);
      const { filas, total, ids } = await listado("organismoDelEstado");
      expect(deLaPartida(ids)).toEqual([convertida]);
      const fila = filas.find((n) => n.id === convertida)!;
      expect(fila.ownedByActiveOrganization).toBe(false);
      expect(fila.organizationName).toBe(p.nombre.empresa);
      expect(total).toBe(1);
    });

    it("G2 · la abre por ficha en sólo lectura: sin texto original (decisión que falta: qué campos viajan), sin desafío y sin origen de los campos", async () => {
      const res = await pedir(`/needs/${convertida}`, p.sid.organismoDelEstado);
      expect(res.status, await res.clone().text()).toBe(200);
      const crudo = await res.text();
      const ficha = JSON.parse(crudo) as Necesidad;
      expect(ficha.ownedByActiveOrganization).toBe(false);
      expect(ficha.organizationName).toBe(p.nombre.empresa);
      expect(ficha.originalText, "el texto original no viaja en la lectura que #327 añade").toBeNull();
      expect(ficha.challengeId).toBeNull();
      expect(ficha.fieldOrigins).toEqual({});
      expect(crudo).not.toContain(p.creadora.identidad);
      expect(crudo).not.toContain(p.creadora.nombre);
      expect(crudo).not.toContain(p.org.empresa);
      // La dueña sí conserva su texto original: sólo se calla en la lectura ajena.
      const propia = await json<Necesidad>(await pedir(`/needs/${convertida}`, p.sid.empresa));
      expect(typeof propia.originalText).toBe("string");
    });

    it("G3 · y nada más: ni documentos, ni historial, ni otros estados, ni la de una empresa sin región", async () => {
      const sid = p.sid.organismoDelEstado;
      expect((await pedir(`/needs/${convertida}/documents`, sid)).status, "documentos").toBe(404);
      expect((await pedir(`/needs/${convertida}/documents/${documento}/content`, sid)).status).toBe(404);
      expect((await pedir(`/audit/need/${convertida}`, sid)).status, "historial").toBe(404);
      for (const id of [borrador, estructurada, archivada, convertidaSinRegion]) {
        expect((await pedir(`/needs/${id}`, sid)).status, id).toBe(404);
      }
      const csv = await pedir("/exports/needs.csv", sid);
      expect(csv.status).toBe(200);
      expect(await csv.text(), "la exportación del organismo del Estado").not.toContain(MARCA);
    });

    it("G4 · no escribe (I-12): el rol se lo niega antes de mirar la necesidad", async () => {
      const sid = p.sid.organismoDelEstado;
      expect((await enviar(`/needs/${convertida}`, sid, { title: "Reescrita" }, "PATCH")).status).toBe(403);
      expect((await enviar(`/needs/${convertida}/actions/structure-with-ai`, sid)).status).toBe(403);
      expect((await enviar(`/needs/${convertida}/actions/convert`, sid, { title: "x" })).status).toBe(403);
      expect((await enviar("/needs", sid, { title: "Una del organismo" })).status).toBe(403);
      const n = await json<Necesidad>(await pedir(`/needs/${convertida}`, p.sid.empresa));
      expect(n.title).toBe(`${MARCA} ${PALABRA} convertida`);
    });

    it("G5 · LO QUE LA BASE NO DISTINGUE: otro organismo del Estado de la región lee exactamente lo mismo", async () => {
      expect(deLaPartida((await listado("otroOrganismoDelEstado")).ids)).toEqual([convertida]);
      expect((await pedir(`/needs/${convertida}`, p.sid.otroOrganismoDelEstado)).status).toBe(200);
    });

    it("G6 · con esa política el operador y la otra empresa siguen sin leerla", async () => {
      for (const actor of ["operador", "otraEmpresa"] as const) {
        expect(deLaPartida((await listado(actor)).ids), actor).toEqual([]);
        expect((await pedir(`/needs/${convertida}`, p.sid[actor])).status, actor).toBe(404);
      }
    });
  });

  it("la política del gobierno regional NO quedó instalada al terminar el bloque G", async () => {
    expect(await politicaDelGobiernoRegionalInstalada(migrador)).toBe(false);
    expect(deLaPartida((await listado("organismoDelEstado")).ids)).toEqual([]);
  });

  it("D4b · ESTADOS POSTERIORES: si la dueña archiva la convertida, la universidad deja de listarla y de abrirla", async () => {
    await migrador.comoOrg(p.org.empresa, `UPDATE need SET status = 'archived' WHERE id = $1`, [convertida]);
    expect((await listado("universidad")).ids).not.toContain(convertida);
    expect((await pedir(`/needs/${convertida}`, p.sid.universidad)).status).toBe(404);
  });
});
