/**
 * #327 — quién LEE una necesidad ajena, por HTTP (migraciones 0092 y 0093).
 *
 * La universidad lista y abre la necesidad CONVERTIDA de una empresa de su
 * misma región: decisiones I-5 e I-6 del 07-10-2026
 * (`gobernanza/DECISIONES_INTERINAS_2026-10-07.md`), ratificadas por el dueño el
 * 13-10-2026. Necesita la 0092 aplicada (el listado) y la 0093 (la ficha exige
 * región declarada); sin ellas sale en ROJO, y la primera prueba de cada bloque
 * lo dice. Lo que no depende de quién lea está en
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
 *   F  LA FICHA EXIGE REGIÓN DECLARADA (migración 0093; decisión del dueño
 *      D-13.4 del 13-10-2026: región no declarada, acceso cerrado por defecto).
 *      Hasta la 0093 la ficha de la 0083 abría cuando alguna de las dos
 *      organizaciones no declaraba región, y esto era un contraste («se abre lo
 *      que no se lista»). Ahora la ficha dice lo mismo que el listado: el MISMO
 *      404 que una necesidad inexistente, y tampoco sus documentos ni su
 *      historial. Sin la 0093 estas pruebas salen en rojo.
 *
 *   C  CONTRASTE con lo que sigue haciendo la 0083 por ficha y no es de estas
 *      migraciones: no ata rol y tipo, y entrega el texto original y los
 *      documentos.
 *
 * El GOBIERNO REGIONAL no se mide aquí del lado «sí». La 0092 deja su política
 * escrita y sin ejecutar, y qué haría instalada lo mide
 * `db/tests/necesidad-convertida-en-su-region.sql` (327-G) dentro de una
 * transacción que termina en ROLLBACK. Este fichero NO crea ni borra políticas:
 * ninguna prueba del API deja DDL confirmado en la base (hallazgo C-2 del
 * CONTRA; lo vigila A5c de `necesidad-ajena-invariantes-http.test.ts`). Aquí
 * sólo se afirma el lado cerrado: un organismo del Estado no lista ni abre nada.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import type { RequestContext } from "@vt/contracts";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { enTransaccion } from "./db/pool";
import { conLecturaDeLaRegion } from "./modules/needs/lectura-de-la-region";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { escucharEnLoopback } from "./pruebas/escuchar";
import {
  sembrarPartidaDeRegion,
  restosDeLaPartida,
  type Actor,
  type PartidaDeRegion,
  type SesionExtra,
} from "./pruebas/partida-de-region";

const MARCA = `a327p-${Date.now().toString(36)}`;
const PALABRA = "cribado";
const DOC_TEXTO = "Antecedentes de la necesidad: volumen anual.";
const INEXISTENTE = "00000000-0000-4000-8000-0000000000ff";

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
  /** La convertida de la empresa que NO declara región, y su documento. */
  let convertidaSinRegion: string;
  let documentoSinRegion: string;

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
    const res = await enviar("/needs", sid, { communeCut: "16301", sectorCode: "salud", title: titulo, description: "Se pierde fruta por falta de frío." });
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
  /**
   * Lo que un actor lista de la partida — Y que el total que el listado ANUNCIA
   * es el de las filas que ENTREGA (C-5 del CONTRA, 13-10-2026).
   *
   * Mirar sólo los ids de la página no basta para quien no lee: `X-Total-Count`
   * sale de otra consulta, y si ésa contara con un alcance más ancho que la
   * página, el número diría cuántas necesidades ajenas hay sin enseñar ninguna.
   * Las organizaciones de la partida son nuevas y caben en una página, así que
   * aquí «total» y «filas de la página» tienen que ser el mismo número.
   */
  const listaDeLaPartida = async (actor: Actor | SesionExtra, quien: string = actor) => {
    const { ids, filas, total } = await listado(actor);
    expect(
      total,
      `${quien}: X-Total-Count anuncia ${total} y la página trae ${filas.length} — el total cuenta filas que no entrega`,
    ).toBe(filas.length);
    return deLaPartida(ids);
  };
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
    const docSinRegion = await enviar(`/needs/${convertidaSinRegion}/documents`, p.sid.empresaSinRegion, {
      fileName: `${MARCA}-sin-region.txt`,
      mimeType: "text/plain",
      contentBase64: Buffer.from(DOC_TEXTO, "utf8").toString("base64"),
    });
    expect(docSinRegion.status, await docSinRegion.clone().text()).toBe(201);
    documentoSinRegion = (await json<{ id: string }>(docSinRegion)).id;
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

  /** Sólo LEE el catálogo: las políticas de `need`, por nombre. */
  const politicasDeNeed = async (): Promise<string[]> =>
    (
      await migrador.sinTenant<{ polname: string }>(
        `SELECT polname FROM pg_policy WHERE polrelid = 'public.need'::regclass ORDER BY polname`,
      )
    ).rows.map((f) => f.polname);
  /**
   * Sólo LEE el catálogo: las políticas —de cualquier tabla— que nombran al
   * gobierno regional o que llaman a la regla de la 0092 con un tipo de lector
   * que no es `universidad`. Vacío es lo correcto mientras falte la decisión.
   */
  const politicasQueAbrenAOtroTipo = async (): Promise<string[]> =>
    (
      await migrador.sinTenant<{ nombre: string }>(
        `SELECT polrelid::regclass::text || '.' || polname AS nombre
           FROM pg_policy
          WHERE polname LIKE '%gobierno%'
             OR (pg_get_expr(polqual, polrelid) LIKE '%vt_empresas_cuya_necesidad_convertida_lee(%'
                 AND pg_get_expr(polqual, polrelid) NOT LIKE '%vt_empresas_cuya_necesidad_convertida_lee(''universidad''%')
          ORDER BY 1`,
      )
    ).rows.map((f) => f.nombre);
  /** Las políticas de `need` al empezar: la última prueba comprueba que son las mismas al terminar. */
  let politicasAlEmpezar: string[];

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
    politicasAlEmpezar = await politicasDeNeed();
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
      expect(await listaDeLaPartida("otraEmpresa")).toEqual([]);
      await esElMismo404(convertida, p.sid.otraEmpresa, "otra empresa");
    });

    it("R6 · ROL Y TIPO ATADOS (I-4): en la universidad, un rol que no es el de su tipo no lista nada ajeno", async () => {
      expect(await listaDeLaPartida("universidadConRolAjeno")).toEqual([]);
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
      // Quien lee no declara (y con la empresa sin región, ninguna declara): nada.
      expect(await listaDeLaPartida("universidadSinRegion", "quien lee no declara")).toEqual([]);
      // La dueña no declara: la universidad de la región R sólo ve `convertida`,
      // no la de la empresa sin región; y la de otra región, ninguna de las dos.
      expect(await listaDeLaPartida("universidad", "la dueña no declara")).toEqual([convertida]);
      expect(await listaDeLaPartida("universidadDeOtraRegion", "la dueña no declara, otra región")).toEqual([]);
    });

    it("D2 · la SECRETARÍA TÉCNICA (`operador`) no entra: ni la lista ni la abre", async () => {
      expect(await listaDeLaPartida("operador")).toEqual([]);
      await esElMismo404(convertida, p.sid.operador, "operador");
    });

    it("D3 · el GOBIERNO REGIONAL: ninguna política lo abre, y un organismo del Estado ni la lista ni la abre", async () => {
      expect(await politicasQueAbrenAOtroTipo(), "alguien abrió esta decisión en la base").toEqual([]);
      for (const actor of ["organismoDelEstado", "otroOrganismoDelEstado"] as const) {
        expect(await listaDeLaPartida(actor), `${actor} lista`).toEqual([]);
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

  // ══════════════════════════ F · LA FICHA EXIGE REGIÓN DECLARADA (0093)
  describe("F · la ficha exige región declarada, como el listado (0093; decisión del dueño D-13.4)", () => {
    /**
     * Las cuatro puertas POR ID de una necesidad, cerradas: la ficha responde el
     * MISMO 404 que una necesidad que no existe (el cuerpo entero, salvo la
     * correlación), y ni la lista de sus documentos, ni la descarga de uno, ni
     * su historial se abren.
     */
    const cerradaPorId = async (id: string, doc: string, actor: Actor | SesionExtra, quien: string) => {
      const sid = p.sid[actor];
      await esElMismo404(id, sid, quien);
      expect((await pedir(`/needs/${id}/documents`, sid)).status, `${quien}: lista de documentos`).toBe(404);
      expect((await pedir(`/needs/${id}/documents/${doc}/content`, sid)).status, `${quien}: descarga`).toBe(404);
      expect((await pedir(`/audit/need/${id}`, sid)).status, `${quien}: historial`).toBe(404);
      expect((await listado(actor)).ids, `${quien}: tampoco la lista`).not.toContain(id);
    };

    it("la migración 0093 está aplicada en esta base", async () => {
      const criterio = await migrador.sinTenant<{ hay: boolean }>(
        `SELECT to_regprocedure('public.vt_misma_region_declarada(text,text)') IS NOT NULL AS hay`,
      );
      expect(
        criterio.rows[0]?.hay,
        "la migración 0093 NO está aplicada en esta base: sin ella la ficha abre con la región sin declarar.",
      ).toBe(true);
    });

    it("F1 · AMBAS declaran y es la MISMA: abre la ficha, lista su documento y lo descarga", async () => {
      const sid = p.sid.universidad;
      expect((await pedir(`/needs/${convertida}`, sid)).status).toBe(200);
      const docs = await json<Array<{ id: string }>>(await pedir(`/needs/${convertida}/documents`, sid));
      expect(docs.map((d) => d.id)).toEqual([documento]);
      const bytes = await pedir(`/needs/${convertida}/documents/${documento}/content`, sid);
      expect(bytes.status).toBe(200);
      expect(await bytes.text()).toBe(DOC_TEXTO);
    });

    it("F2 · AMBAS declaran y es DISTINTA: el mismo 404 que una inexistente, sin documentos ni historial", async () => {
      await cerradaPorId(convertida, documento, "universidadDeOtraRegion", "universidad de otra región");
    });

    it("F3 · QUIEN LEE no declara región: el mismo 404 que una inexistente, sin documentos ni historial", async () => {
      await cerradaPorId(convertida, documento, "universidadSinRegion", "universidad sin región");
    });

    it("F4 · LA DUEÑA no declara región: el mismo 404 que una inexistente, sin documentos ni historial", async () => {
      await cerradaPorId(convertidaSinRegion, documentoSinRegion, "universidad", "empresa sin región");
    });

    it("F5 · NINGUNA declara región: el mismo 404 que una inexistente, sin documentos ni historial", async () => {
      await cerradaPorId(convertidaSinRegion, documentoSinRegion, "universidadSinRegion", "ninguna declara");
    });

    it("F6 · las DOS con la región EN BLANCO: el mismo 404 (la 0083 las contaba como la misma región)", async () => {
      const lasDos = [p.org.universidadSinRegion, p.org.empresaSinRegion];
      await migrador.sinTenant(`UPDATE organization SET region = '  ' WHERE id = ANY($1::uuid[])`, [lasDos]);
      try {
        await cerradaPorId(convertidaSinRegion, documentoSinRegion, "universidadSinRegion", "las dos en blanco");
      } finally {
        await migrador.sinTenant(`UPDATE organization SET region = NULL WHERE id = ANY($1::uuid[])`, [lasDos]);
      }
    });

    it("F7 · y la dueña sigue leyendo lo suyo, declare o no región", async () => {
      expect((await pedir(`/needs/${convertidaSinRegion}`, p.sid.empresaSinRegion)).status).toBe(200);
      const docs = await json<Array<{ id: string }>>(
        await pedir(`/needs/${convertidaSinRegion}/documents`, p.sid.empresaSinRegion),
      );
      expect(docs.map((d) => d.id)).toEqual([documentoSinRegion]);
    });
  });

  // ═════════════════════════════════════════════════════════ C · CONTRASTES
  describe("C · contrastes con lo que sigue haciendo la 0083 por ficha (no es de estas migraciones)", () => {
    it("C2 · por ficha la 0083 mira sólo el TIPO: en la universidad, quien lleva un rol que no es el de su tipo la abre aunque no la liste", async () => {
      expect((await listado("universidadConRolAjeno")).ids).not.toContain(convertida);
      const porFicha = await pedir(`/needs/${convertida}`, p.sid.universidadConRolAjeno);
      expect(porFicha.status, "hallazgo: la lectura por ficha de la 0083 no ata rol y tipo").toBe(200);
    });

    it("C3 · por ficha la universidad recibe los documentos (0083) y NO el texto original (#329, interina); en el listado el texto original no va para nadie", async () => {
      const ficha = await json<Necesidad>(await pedir(`/needs/${convertida}`, p.sid.universidad));
      // Hasta #329 llegaba como cadena. Interina del concilio del 13-10-2026:
      // nulo para quien lee por región; lo mide entero, por caso,
      // `necesidad-ajena-texto-original-http.test.ts`.
      expect(ficha.originalText, "interina del concilio del 13-10-2026").toBeNull();
      const docs = await json<Array<{ id: string }>>(await pedir(`/needs/${convertida}/documents`, p.sid.universidad));
      expect(docs.map((d) => d.id), "los documentos los abre la 0083, por id").toEqual([documento]);
      const fila = (await listado("universidad")).filas.find((n) => n.id === convertida)!;
      expect(Object.keys(fila)).not.toContain("originalText");
    });
  });

  // ═════════════════════════════════════════ L · LA LLAVE DEL API, POR DENTRO
  /*
   * C-6 del CONTRA (13-10-2026). `conLecturaDeLaRegion` es exportada: cualquiera
   * puede llamarla. Estas pruebas la llaman DIRECTAMENTE, sin pasar por la ruta
   * ni por el servicio, con el pool de la aplicación (`vt_app_runtime`) y la
   * base de verdad. Miden dos cosas que la base sola no puede dar:
   *
   *   · que declara el alcance sólo para la universidad con el rol de su tipo
   *     —la base conoce el tipo, no el rol: en la universidad, con un rol que
   *     no es el suyo, la política abriría la lectura si alguien se la pide—;
   *   · que al terminar deja el alcance que había, y no uno vacío.
   */
  describe("L · la llave del API vive dentro de conLecturaDeLaRegion", () => {
    const contextoDe = (actor: Actor, tipo: string, rol: string): RequestContext => ({
      requestId: "prueba-327",
      correlationId: "prueba-327",
      identityId: p.lectora.identidad,
      membershipId: "00000000-0000-4000-8000-0000000000bb",
      organizationId: p.org[actor],
      organizationKind: tipo,
      role: rol,
      scope: [],
    });
    /** Cuántas necesidades ajenas ve esa sesión, y qué alcance tenía puesto al leer. */
    const leerCon = (ctx: RequestContext) =>
      enTransaccion((tx) =>
        conLecturaDeLaRegion(tx, ctx, async (t) => {
          const filas = (await t.query(
            `SELECT (SELECT count(*)::int FROM need WHERE organization_id <> $1) AS ajenas,
                    coalesce(current_setting('vt.alcance', true), '') AS alcance`,
            [ctx.organizationId],
          )) as Array<{ ajenas: number; alcance: string }>;
          return filas[0]!;
        }),
      );
    const alcance = async (tx: { query(sql: string): Promise<unknown> }): Promise<string> =>
      ((await tx.query("SELECT coalesce(current_setting('vt.alcance', true), '') AS alcance")) as Array<{
        alcance: string;
      }>)[0]!.alcance;

    it("L1 · universidad con el rol de su tipo: declara el alcance y lee la convertida de su región", async () => {
      expect(await leerCon(contextoDe("universidad", "universidad", "gestor_institucional"))).toEqual({
        ajenas: 1,
        alcance: "region",
      });
    });

    it("L2 · universidad con un rol que NO es el de su tipo: no declara nada y lee cero ajenas", async () => {
      expect(await leerCon(contextoDe("universidad", "universidad", "representante_empresarial"))).toEqual({
        ajenas: 0,
        alcance: "",
      });
      expect(await leerCon(contextoDe("universidad", "universidad", "gestor_regional"))).toEqual({
        ajenas: 0,
        alcance: "",
      });
    });

    it("L3 · organismo del Estado, empresa y operador, cada uno con su rol: no declara nada para ninguno", async () => {
      const casos: Array<[Actor, string, string]> = [
        ["organismoDelEstado", "estado", "gestor_regional"],
        ["otraEmpresa", "empresa", "representante_empresarial"],
        ["operador", "operador", "gestor_regional"],
      ];
      for (const [actor, tipo, rol] of casos) {
        expect(await leerCon(contextoDe(actor, tipo, rol)), actor).toEqual({ ajenas: 0, alcance: "" });
      }
    });

    it("L4 · al terminar RESTAURA el alcance que había: dentro de «admisibilidad» vuelve a «admisibilidad»", async () => {
      const ctx = contextoDe("universidad", "universidad", "gestor_institucional");
      const visto = await enTransaccion(async (tx) => {
        await tx.query("SELECT set_config('vt.alcance', 'admisibilidad', true)");
        const dentro = await conLecturaDeLaRegion(tx, ctx, (t) => alcance(t));
        return { dentro, despues: await alcance(tx) };
      });
      expect(visto).toEqual({ dentro: "region", despues: "admisibilidad" });
      // Y sin alcance previo, lo deja como estaba: vacío.
      const sinPrevio = await enTransaccion(async (tx) => {
        const dentro = await conLecturaDeLaRegion(tx, ctx, (t) => alcance(t));
        return { dentro, despues: await alcance(tx) };
      });
      expect(sinPrevio).toEqual({ dentro: "region", despues: "" });
    });

    it("L5 · si `fn` lanza sin que falle la base y quien llama sigue en la transacción, el alcance no se queda puesto", async () => {
      const ctx = contextoDe("universidad", "universidad", "gestor_institucional");
      const visto = await enTransaccion(async (tx) => {
        const error = await conLecturaDeLaRegion(tx, ctx, async () => {
          throw new Error("un 400 de validación");
        }).catch((e: Error) => e.message);
        // La transacción sigue viva y el inquilino sigue siendo la universidad.
        const ajenas = (
          (await tx.query("SELECT count(*)::int AS n FROM need WHERE organization_id <> $1", [
            ctx.organizationId,
          ])) as Array<{ n: number }>
        )[0]!.n;
        return { error, despues: await alcance(tx), ajenas };
      });
      expect(visto).toEqual({ error: "un 400 de validación", despues: "", ajenas: 0 });
    });
  });

  it("D4b · ESTADOS POSTERIORES: si la dueña archiva la convertida, la universidad deja de listarla y de abrirla", async () => {
    await migrador.comoOrg(p.org.empresa, `UPDATE need SET status = 'archived' WHERE id = $1`, [convertida]);
    expect((await listado("universidad")).ids).not.toContain(convertida);
    expect((await pedir(`/needs/${convertida}`, p.sid.universidad)).status).toBe(404);
  });

  it("este fichero no tocó las políticas: `need` tiene al terminar las mismas que al empezar, y ninguna abre al gobierno regional", async () => {
    expect(politicasAlEmpezar, "la primera prueba no llegó a leerlas").toBeDefined();
    expect(await politicasDeNeed()).toEqual(politicasAlEmpezar);
    expect(await politicasQueAbrenAOtroTipo()).toEqual([]);
  });
});
