/**
 * #327 — una necesidad AJENA, por HTTP: lo que NO depende de quién la lea.
 *
 * ╔═══════════════════════════════════════════════════════════════════════════╗
 * ║ ESTAS PRUEBAS VALEN PASE LO QUE PASE con las decisiones de compartir       ║
 * ║ necesidades: las ratificadas (I-5, I-6) y las que todavía faltan.          ║
 * ╚═══════════════════════════════════════════════════════════════════════════╝
 *
 * Medido por los dos lados: pasan sobre una base SIN la migración 0092 y sobre
 * una base CON ella, y seguirían pasando con cualquier política que sea sólo de
 * lectura. Miden cinco cosas:
 *
 *   A1  un borrador o una necesidad estructurada ajena responde el MISMO 404
 *       que una que no existe, para cada actor (S-009);
 *   A2  otra EMPRESA recibe ese 404 también para la convertida, y no la lista;
 *   A3  nadie más que la dueña ESCRIBE, la lea o no —estructurar con IA
 *       incluido (I-8)—, y nada cambia;
 *   A4  la lectura ajena que ya existe (la universidad, por ficha: 0083) no
 *       lleva datos de quien creó la necesidad;
 *   A5  lo que no declara el alcance no trae nada ajeno: exportación,
 *       búsqueda y bandeja; y el alcance lo declara un solo módulo.
 *
 * Quién LEE una necesidad convertida, desde qué estado y con qué regla de
 * región NO se afirma aquí: eso es `necesidad-convertida-en-su-region-http.test.ts`.
 *
 * La partida es la más abierta posible (`pruebas/partida-de-region.ts`): la
 * empresa dueña, otra empresa, una universidad, dos organismos del Estado y un
 * operador declaran la MISMA región.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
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

const MARCA = `a327i-${Date.now().toString(36)}`;
const DOC_TEXTO = "Antecedentes de la necesidad: volumen anual.";
/** Una palabra corriente en los títulos: es lo que se busca, y la marca sólo los distingue. */
const PALABRA = "cribado";

/** Todo el que no es la empresa dueña. */
const AJENOS: ReadonlyArray<Actor | SesionExtra> = [
  "otraEmpresa",
  "empresaSinRegion",
  "universidad",
  "universidadDeOtraRegion",
  "universidadSinRegion",
  "organismoDelEstado",
  "otroOrganismoDelEstado",
  "operador",
  "universidadConRolAjeno",
];
/** Los que llevan `gestor_regional`: el guard les niega la escritura antes de mirar la necesidad. */
const CON_ROL_QUE_NO_ESCRIBE = new Set<Actor | SesionExtra>([
  "organismoDelEstado",
  "otroOrganismoDelEstado",
  "operador",
]);

/** Las claves que una necesidad puede llevar en una respuesta (contrato, esquema Need). */
const CLAVES_DE_NECESIDAD = new Set([
  "id", "title", "description", "originalText", "territory", "communeCut", "communeName",
  "regionCode", "regionName", "status", "visibility", "createdAt", "updatedAt", "version",
  "fieldOrigins", "organizationName", "ownedByActiveOrganization", "challengeId", "challengeStatus",
]);
/** Claves que identificarían a una persona o a la organización por su id. */
const CLAVE_QUE_IDENTIFICA = /creat(ed|or)_?by|identity|actor|person|email|author|autor|organization_?id|uploaded/i;

interface Necesidad {
  id: string;
  title: string;
  status: string;
  version: number;
  organizationName?: string | null;
  ownedByActiveOrganization?: boolean;
}
interface Envelope {
  error?: { code?: string; message?: string };
}

describe("#327 · necesidad ajena por HTTP: lo que NO depende de quién la lea", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  let p: PartidaDeRegion;

  let borrador: string;
  let estructurada: string;
  let convertida: string;
  let documento: string;
  let desafio: string;

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json", ...(init.headers ?? {}) },
    });
  const json = async <T>(res: Response) => (await res.json()) as T;
  const enviar = (ruta: string, sid: string, cuerpo: unknown = {}, method = "POST") =>
    pedir(ruta, sid, { method, body: JSON.stringify(cuerpo) });
  /** El cuerpo de un error sin lo único que cambia de una petición a otra. */
  const sinCorrelacion = async (r: Response) =>
    JSON.stringify(await r.json()).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "<id>");

  const crear = async (titulo: string) => {
    const res = await enviar("/needs", p.sid.empresa, {
      title: titulo,
      description: "Se pierde fruta por falta de frío en el packing.",
      // Calidad en origen (17-12-2026): comuna del catálogo (San Carlos) y sector.
      communeCut: "16301",
      sectorCode: "salud",
    });
    expect(res.status, await res.clone().text()).toBe(201);
    return (await json<{ id: string }>(res)).id;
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

    borrador = await crear(`${MARCA} ${PALABRA} borrador`);
    estructurada = await crear(`${MARCA} ${PALABRA} estructurada`);
    convertida = await crear(`${MARCA} ${PALABRA} convertida`);
    const doc = await enviar(`/needs/${convertida}/documents`, p.sid.empresa, {
      fileName: `${MARCA}-antecedentes.txt`,
      mimeType: "text/plain",
      contentBase64: Buffer.from(DOC_TEXTO, "utf8").toString("base64"),
    });
    expect(doc.status, await doc.clone().text()).toBe(201);
    documento = (await json<{ id: string }>(doc)).id;
    const conv = await enviar(`/needs/${convertida}/actions/convert`, p.sid.empresa, {
      title: `${MARCA} desafío`,
      objective: "reducir la pérdida de fruta",
      scope: "packing, temporada 2027",
    });
    expect(conv.status, await conv.clone().text()).toBe(201);
    desafio = (await json<{ id: string }>(conv)).id;
    await migrador.comoOrg(p.org.empresa, `UPDATE need SET status = 'structured' WHERE id = $1`, [estructurada]);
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

  it("la partida es la que se dice: la dueña lee sus tres necesidades y la convertida está convertida", async () => {
    const lista = await json<Necesidad[]>(await pedir("/needs?limit=200", p.sid.empresa));
    expect(lista.map((n) => n.id).sort()).toEqual([borrador, estructurada, convertida].sort());
    const estados = Object.fromEntries(lista.map((n) => [n.id, n.status]));
    expect(estados[borrador]).toBe("draft");
    expect(estados[estructurada]).toBe("structured");
    expect(estados[convertida]).toBe("converted");
  });

  // ─────────────────────────────────────────────────────────────── A1 · el 404
  it("A1 · un borrador o una estructurada ajena responde el MISMO 404 que una necesidad inexistente, para cada actor", async () => {
    const INEXISTENTE = "00000000-0000-4000-8000-0000000000ff";
    for (const actor of AJENOS) {
      const sid = p.sid[actor];
      const noExiste = await pedir(`/needs/${INEXISTENTE}`, sid);
      expect(noExiste.status, actor).toBe(404);
      const cuerpoDeNoExiste = await sinCorrelacion(noExiste);
      for (const [que, id] of [["borrador", borrador], ["estructurada", estructurada]] as const) {
        const res = await pedir(`/needs/${id}`, sid);
        expect(res.status, `${actor} · ${que}`).toBe(404);
        expect(await sinCorrelacion(res), `${actor} · ${que}: el cuerpo distingue lo ajeno de lo inexistente`).toBe(
          cuerpoDeNoExiste,
        );
        expect((await pedir(`/needs/${id}/documents`, sid)).status, `${actor} · documentos de ${que}`).toBe(404);
        expect((await pedir(`/audit/need/${id}`, sid)).status, `${actor} · historial de ${que}`).toBe(404);
      }
      const lista = await pedir("/needs?limit=200", sid);
      expect(lista.status, actor).toBe(200);
      const texto = await lista.text();
      expect(texto, `${actor} lista el borrador ajeno`).not.toContain(borrador);
      expect(texto, `${actor} lista la estructurada ajena`).not.toContain(estructurada);
    }
  });

  // ──────────────────────────────────────────────────────── A2 · otra empresa
  it("A2 · otra EMPRESA —de la misma región o sin región— no lee la CONVERTIDA: mismo 404, y no la lista", async () => {
    for (const actor of ["otraEmpresa", "empresaSinRegion"] as const) {
      const sid = p.sid[actor];
      const ajena = await pedir(`/needs/${convertida}`, sid);
      const inexistente = await pedir("/needs/00000000-0000-4000-8000-0000000000ff", sid);
      expect(ajena.status, actor).toBe(404);
      expect(await sinCorrelacion(ajena), actor).toBe(await sinCorrelacion(inexistente));
      expect((await pedir(`/needs/${convertida}/documents`, sid)).status, actor).toBe(404);
      expect((await pedir(`/needs/${convertida}/documents/${documento}/content`, sid)).status, actor).toBe(404);
      const lista = await pedir("/needs?limit=200", sid);
      expect(await lista.text(), `${actor} lista la convertida de otra empresa`).not.toContain(convertida);
    }
  });

  // ─────────────────────────────────────────────────────────── A3 · escritura
  it("A3 · nadie más que la dueña ESCRIBE: cada ruta de escritura sobre la necesidad ajena responde 403 o 404, estructurar con IA incluido, y nada cambia", async () => {
    const antes = await json<Necesidad>(await pedir(`/needs/${convertida}`, p.sid.empresa));
    const borradorAntes = await json<Necesidad>(await pedir(`/needs/${borrador}`, p.sid.empresa));

    const rutas = (id: string): Array<{ nombre: string; llamar: (sid: string) => Promise<Response> }> => [
      { nombre: "PATCH /needs/:id", llamar: (s) => enviar(`/needs/${id}`, s, { title: "Reescrita desde fuera" }, "PATCH") },
      { nombre: "POST /needs/:id/documents", llamar: (s) => enviar(`/needs/${id}/documents`, s, { fileName: `${MARCA}-intruso.txt`, mimeType: "text/plain", contentBase64: "eA==" }) },
      { nombre: "POST /needs/:id/actions/convert", llamar: (s) => enviar(`/needs/${id}/actions/convert`, s, { title: "x" }) },
      { nombre: "POST /needs/:id/actions/structure-with-ai", llamar: (s) => enviar(`/needs/${id}/actions/structure-with-ai`, s) },
      { nombre: "GET /needs/:id/suggestions", llamar: (s) => pedir(`/needs/${id}/suggestions`, s) },
      { nombre: "POST /needs/:id/actions/apply-suggestion", llamar: (s) => enviar(`/needs/${id}/actions/apply-suggestion`, s, { suggestionId: "sug-1", finalText: "x", disposition: "applied" }) },
    ];

    let intentos = 0;
    for (const actor of AJENOS) {
      const esperado = CON_ROL_QUE_NO_ESCRIBE.has(actor) ? 403 : 404;
      for (const id of [convertida, borrador]) {
        for (const ruta of rutas(id)) {
          const res = await ruta.llamar(p.sid[actor]);
          intentos += 1;
          expect(res.status, `${actor} · ${ruta.nombre} · ${id === convertida ? "convertida" : "borrador"}`).toBe(esperado);
          const cuerpo = await json<Envelope>(res);
          expect(cuerpo.error?.code, `${actor} · ${ruta.nombre}`).toBe(
            esperado === 403 ? "VT_AUTH_FORBIDDEN" : "VT_NOT_FOUND",
          );
        }
      }
    }
    // 9 actores × 2 necesidades × 6 rutas.
    expect(intentos).toBe(108);

    // Nada cambió para la dueña…
    const despues = await json<Necesidad>(await pedir(`/needs/${convertida}`, p.sid.empresa));
    expect({ title: despues.title, status: despues.status, version: despues.version }).toEqual({
      title: antes.title,
      status: antes.status,
      version: antes.version,
    });
    const borradorDespues = await json<Necesidad>(await pedir(`/needs/${borrador}`, p.sid.empresa));
    expect(borradorDespues.title).toBe(borradorAntes.title);
    expect(borradorDespues.version).toBe(borradorAntes.version);
    const docs = await json<Array<{ id: string }>>(await pedir(`/needs/${convertida}/documents`, p.sid.empresa));
    expect(docs.map((d) => d.id)).toEqual([documento]);

    // …y en la base: su bitácora sólo tiene eventos de quien creó, y ninguna
    // organización ajena dejó nada que nombre estas dos necesidades (ni un
    // intento de IA, ni una sugerencia, ni un evento en SU propia bitácora).
    const ajenosEnSuBitacora = await migrador.comoOrg<{ n: string }>(
      p.org.empresa,
      `SELECT count(*)::text AS n FROM audit_event
        WHERE subject_id = ANY($1::uuid[]) AND actor_identity IS DISTINCT FROM $2`,
      [[convertida, borrador], p.creadora.identidad],
    );
    expect(ajenosEnSuBitacora.rows[0]!.n).toBe("0");
    for (const tabla of ["audit_event", "ai_interaction"] as const) {
      const filas = await migrador.leerEnCadaOrganizacion<{ organization_id: string }>(
        `SELECT organization_id FROM ${tabla} WHERE subject_id = ANY($1::uuid[]) AND organization_id <> $2`,
        [[convertida, borrador], p.org.empresa],
      );
      expect(filas, `${tabla}: una organización ajena dejó filas que nombran la necesidad`).toEqual([]);
    }
    const sugerencias = await migrador.leerEnCadaOrganizacion<{ id: string }>(
      `SELECT id FROM ai_suggestion WHERE need_id = ANY($1::uuid[])`,
      [[convertida, borrador]],
    );
    expect(sugerencias, "nadie pidió asistencia de IA sobre estas necesidades").toEqual([]);
  });

  // ─────────────────────────────────────────────────── A4 · datos personales
  it("A4 · la lectura ajena no lleva datos de quien creó la necesidad: ni su id, ni su nombre, ni el id de su organización, ni su historial", async () => {
    // La lectura ajena que existe también SIN la migración 0092: la universidad, por
    // ficha, lee la necesidad convertida de una empresa (0083, decisión del
    // dueño del 02-10-2026).
    const res = await pedir(`/needs/${convertida}`, p.sid.universidad);
    expect(res.status, await res.clone().text()).toBe(200);
    const crudo = await res.text();
    const ficha = JSON.parse(crudo) as Record<string, unknown>;
    expect(ficha.ownedByActiveOrganization).toBe(false);
    // De quién es, sí: es una persona jurídica y la pantalla tiene que decirlo.
    expect(ficha.organizationName).toBe(p.nombre.empresa);

    const claves = Object.keys(ficha);
    expect(claves.filter((c) => !CLAVES_DE_NECESIDAD.has(c)), "claves que el contrato no declara").toEqual([]);
    expect(claves.filter((c) => CLAVE_QUE_IDENTIFICA.test(c)), "claves que identifican a alguien").toEqual([]);
    expect(crudo, "el id de quien la creó").not.toContain(p.creadora.identidad);
    expect(crudo, "el nombre de quien la creó").not.toContain(p.creadora.nombre);
    expect(crudo, "el id de la organización dueña").not.toContain(p.org.empresa);
    // El desafío nacido de ella tampoco viaja.
    expect(ficha.challengeId).toBeNull();
    expect(crudo).not.toContain(desafio);

    // Los metadatos de sus documentos no dicen quién los subió.
    const docs = await pedir(`/needs/${convertida}/documents`, p.sid.universidad);
    expect(docs.status).toBe(200);
    const crudoDocs = await docs.text();
    const lista = JSON.parse(crudoDocs) as Array<Record<string, unknown>>;
    expect(lista).toHaveLength(1);
    expect(Object.keys(lista[0]!).sort()).toEqual(["createdAt", "fileName", "id", "mimeType", "sizeBytes"]);
    expect(crudoDocs).not.toContain(p.creadora.identidad);

    // El historial —el único sitio donde el API sirve el nombre de una persona—
    // no se abre: 404, el mismo que para lo inexistente.
    const historial = await pedir(`/audit/need/${convertida}`, p.sid.universidad);
    const historialDeNada = await pedir("/audit/need/00000000-0000-4000-8000-0000000000ff", p.sid.universidad);
    expect(historial.status).toBe(404);
    expect(await sinCorrelacion(historial)).toBe(await sinCorrelacion(historialDeNada));
    // La universidad lleva un rol que SÍ ve nombres en el historial de lo suyo:
    // si el de la necesidad ajena se abriera, el nombre viajaría.
    expect((await pedir(`/needs/${convertida}/suggestions`, p.sid.universidad)).status).toBe(404);
  });

  it("A4b · tampoco el listado, para nadie: ninguna fila lleva una clave que identifique a una persona", async () => {
    let filas = 0;
    for (const actor of ["empresa", ...AJENOS] as const) {
      const res = await pedir("/needs?limit=200", p.sid[actor]);
      expect(res.status, actor).toBe(200);
      const crudo = await res.text();
      expect(crudo, `${actor}: el id de quien creó`).not.toContain(p.creadora.identidad);
      expect(crudo, `${actor}: el nombre de quien creó`).not.toContain(p.creadora.nombre);
      for (const fila of JSON.parse(crudo) as Array<Record<string, unknown>>) {
        filas += 1;
        const claves = Object.keys(fila);
        expect(claves.filter((c) => !CLAVES_DE_NECESIDAD.has(c)), `${actor}: claves sin declarar`).toEqual([]);
        expect(claves.filter((c) => CLAVE_QUE_IDENTIFICA.test(c)), `${actor}: claves que identifican`).toEqual([]);
        // El texto original no va en el listado, ni propio ni ajeno.
        expect(claves).not.toContain("originalText");
      }
    }
    // Al menos las tres de la dueña: sin filas la prueba no mira nada.
    expect(filas).toBeGreaterThanOrEqual(3);
  });

  it("A4c · el listado dice de quién es cada fila: para la dueña, todas suyas", async () => {
    const lista = await json<Necesidad[]>(await pedir("/needs?limit=200", p.sid.empresa));
    expect(lista).toHaveLength(3);
    for (const n of lista) {
      expect(n.organizationName).toBe(p.nombre.empresa);
      expect(n.ownedByActiveOrganization).toBe(true);
    }
  });

  // ───────────────────────────────────── A5 · lo que no declara el alcance
  it("A5 · la exportación, la búsqueda y la bandeja de la universidad no traen nada ajeno, ni de su misma región", async () => {
    const sid = p.sid.universidad;
    const csv = await pedir("/exports/needs.csv", sid);
    expect(csv.status, await csv.clone().text()).toBe(200);
    const texto = await csv.text();
    expect(texto, "la exportación se llevó una necesidad de otra organización").not.toContain(MARCA);
    expect(texto).not.toContain(convertida);

    const busqueda = await pedir(`/search?q=${PALABRA}`, sid);
    expect(busqueda.status).toBe(200);
    const encontrado = await busqueda.text();
    expect(encontrado, "la búsqueda encontró lo ajeno").not.toContain(convertida);
    expect(encontrado).not.toContain(borrador);

    const bandeja = await pedir("/work-queue", sid);
    expect(bandeja.status).toBe(200);
    const pendientes = await bandeja.text();
    expect(pendientes, "la bandeja trae lo ajeno").not.toContain(convertida);
    expect(pendientes).not.toContain(desafio);

    // Y la dueña sí encuentra lo suyo por esos mismos caminos: no es que no haya nada que encontrar.
    const suya = await pedir(`/search?q=${PALABRA}`, p.sid.empresa);
    expect(await suya.text()).toContain(convertida);
  });

  /** Todo `.ts` de `apps/api/src`, leído una vez: ruta relativa → texto. */
  const todoElCodigoDelApi = (): Map<string, string> => {
    const raiz = join(__dirname);
    const archivos = new Map<string, string>();
    const recorrer = (dir: string) => {
      // Las tres rutas salen de __dirname y de lo que devuelve el propio
      // directorio de fuentes: no hay entrada externa.
      // eslint-disable-next-line security/detect-non-literal-fs-filename
      for (const nombre of readdirSync(dir)) {
        const ruta = join(dir, nombre);
        // eslint-disable-next-line security/detect-non-literal-fs-filename
        if (statSync(ruta).isDirectory()) {
          if (nombre !== "node_modules") recorrer(ruta);
        } else if (nombre.endsWith(".ts")) {
          // eslint-disable-next-line security/detect-non-literal-fs-filename
          archivos.set(ruta.slice(raiz.length + 1).replace(/\\/g, "/"), readFileSync(ruta, "utf8"));
        }
      }
    };
    recorrer(raiz);
    return archivos;
  };

  it("A5b · el alcance de región lo declara UN solo módulo, y sólo lo usan el servicio de necesidades y los procesos observados (#331)", () => {
    // Las fuentes del API que no son pruebas.
    // Fuera también `pruebas/`: son ayudantes que sólo importan las pruebas
    // (#391 fija ahí el alcance de plataforma para sembrar cobertura), no
    // código que sirva una petición.
    const fuentes = new Map(
      [...todoElCodigoDelApi()].filter(([ruta]) => !ruta.endsWith(".test.ts") && !ruta.startsWith("pruebas/")),
    );
    const lasQue = (patron: RegExp) =>
      [...fuentes].filter(([, texto]) => patron.test(texto)).map(([ruta]) => ruta).sort();

    // Quién ESCRIBE `vt.alcance` en una transacción.
    expect(
      lasQue(/set_config\(\s*'vt\.alcance'/),
      "sólo un módulo del API fija vt.alcance; los otros dos alcances viven en @vt/auth",
    ).toEqual(["modules/needs/lectura-de-la-region.ts"]);
    // Quién USA la lectura de la región.
    // #331 (0116): también los procesos que cuenta el gobierno regional, que
    // declaran el alcance de observación por la MISMA función (no lo fijan solos).
    // Las cifras del territorio entran por la misma función.
    // #483: el tablero de analítica también cuenta por esa función (no fija alcance propio).
    expect(lasQue(/\bconLecturaDeLaRegion\b/)).toEqual([
      "modules/analytics/analitica.service.ts",
      "modules/needs/indicadores-del-territorio.ts",
      "modules/needs/lectura-de-la-region.ts",
      "modules/needs/need.service.ts",
      "modules/needs/procesos-observados.ts",
    ]);
    // Y quién la PIDE al listar: sólo el listado de necesidades. La exportación no.
    expect(lasQue(/conLasDeLaRegion\s*:\s*true/)).toEqual(["controllers/needs.controller.ts"]);
    expect(fuentes.size, "se recorrieron las fuentes del API").toBeGreaterThan(100);
  });

  /*
   * Ninguna prueba del API deja una política de RLS instalada (hallazgo C-2 del
   * CONTRA, 13-10-2026). Una primera versión de las pruebas de #327 creaba la
   * política del gobierno regional en `beforeAll` y la borraba en `afterAll`,
   * con sentencias confirmadas sobre la base de `DATABASE_MIGRATION_URL`: si el
   * proceso moría entre las dos, la lectura quedaba ABIERTA en una base que
   * puede ser compartida, y tomaba un bloqueo exclusivo sobre `need` sin tope.
   * Qué haría una política que no está instalada se mide en `db/tests`, dentro
   * de una transacción que termina en ROLLBACK.
   *
   * Mira también los ficheros de prueba y los ayudantes de `pruebas/`: es ahí
   * donde estaba. El patrón exige la palabra de la sentencia seguida de
   * «POLICY»; este texto no lo cumple a propósito.
   */
  it("A5c · ninguna fuente NI PRUEBA del API crea, cambia o borra una política de RLS", () => {
    const todo = todoElCodigoDelApi();
    const conSentenciaDePolitica = [...todo]
      .filter(([, texto]) => /\b(CREATE|DROP|ALTER)\s+POLICY\b/i.test(texto))
      .map(([ruta]) => ruta)
      .sort();
    expect(conSentenciaDePolitica).toEqual([]);
    expect([...todo.keys()].some((ruta) => ruta.endsWith(".test.ts")), "se recorrieron también las pruebas").toBe(true);
  });
});
