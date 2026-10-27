/**
 * #284 — lo que el contrato de #71 midió como 500 (y lo que la QA de #223 y de
 * #229 añadió), por HTTP y contra PostgreSQL real.
 *
 * Cada `it` es un hallazgo del contrato (H-71-05, -06, -09) o de una QA, y cada
 * uno falla con el código anterior: se comprobó revirtiendo el arreglo. Lo que
 * se prueba es la RESPUESTA —estado, código del envelope y que el mensaje diga
 * qué hacer—, no la implementación: da igual que el 404 lo ponga un pipe o el
 * servicio. La conformidad de #285 (fechas, códigos, cabeceras) vive en
 * `conformidad-contrato-http.test.ts`.
 *
 * Datos: todo lo que se crea aquí se borra en `afterAll`, por id. La auditoría
 * se queda —es append-only por diseño— y no la cuenta ninguna otra suite.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { aislarPlatformAdmin } from "./pruebas/platform-admin-aislado";
import {
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_MARIA_ST_NUBLE,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  ORG_UNACH,
  ORG_ST_NUBLE,
  ORG_AGRICOLA_LAS_VEGAS,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";
import { ARCHIVO_DE_EJEMPLO, contrato } from "./pruebas/contrato";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID_MARIA = "28400000-0000-4000-8000-000000000001"; // UnACh, gestora, y admin de plataforma
const SID_RODRIGO = "28400000-0000-4000-8000-000000000002"; // Agrícola, representante
const SID_MARIA_ST = "28400000-0000-4000-8000-000000000003"; // Secretaría Técnica Ñuble, gestora regional
const NO_UUID = "no-es-un-uuid";
const CODIGO_INDICADOR = "ZQ-284-CONTEO";

/**
 * Las operaciones con parámetro de ruta salen del CONTRATO, no de una lista
 * (#313). Hasta el 01-10-2026 aquí había 72 escritas a mano —las 70 que #71
 * anotó con 500 (H-71-09), la de taxonomía (H-71-06) y la lectura de
 * sugerencias— de las 128 que el contrato tiene: las otras 56 no se probaban.
 * Y como una ruta que NO existe también responde 404 VT_NOT_FOUND, la lista
 * podía nombrar una ruta inventada y seguir en verde.
 */
const CON_PARAMETRO = contrato()
  .operaciones()
  .filter((op) => op.includes("{"));

/**
 * La ruta concreta de una operación: `uuid` en cada parámetro uuid de la ruta
 * y, en el resto, el primer valor de su `enum` o un texto cualquiera. Los
 * parámetros de consulta que el contrato declara OBLIGATORIOS también van, con
 * un valor de su tipo: sin ellos la petición sería inválida por otro motivo.
 */
function rutaConcreta(op: string, uuid: string): string {
  const parametros = contrato().parametros(op);
  const deRuta = new Map(parametros.filter((p) => p.in === "path").map((p) => [p.name, p.schema]));
  const camino = op.slice(op.indexOf(" ") + 1).replace(/\{([^}]+)\}/g, (_, nombre: string) => {
    const esquema = deRuta.get(nombre);
    if (!esquema) throw new Error(`${op}: el contrato no declara el parámetro de ruta «${nombre}»`);
    if (esquema.format === "uuid") return uuid;
    return String(esquema.enum?.[0] ?? "zq-313-no-existe");
  });
  const consulta = parametros
    .filter((p) => p.in === "query" && p.required)
    .map((p) => `${p.name}=${p.schema.format === "date" ? "2026-01-01" : (p.schema.enum?.[0] ?? "zq")}`);
  return consulta.length > 0 ? `${camino}?${consulta.join("&")}` : camino;
}

/**
 * El cuerpo de la petición, sacado del esquema que el contrato declara para la
 * operación: sólo lo obligatorio, con valores de su tipo. Con `{}` (lo que se
 * mandaba hasta el 01-10-2026) trece operaciones respondían el 400 del cuerpo
 * ANTES de mirar el id, y de ellas no se medía nada: un 500 por el id
 * malformado habría quedado detrás de ese 400.
 */
function peticion(op: string): RequestInit {
  const verbo = op.slice(0, op.indexOf(" "));
  if (op in CUERPO_PROPIO) return { method: verbo, body: JSON.stringify(CUERPO_PROPIO[op]) };
  const ejemplo = contrato().peticionDeEjemplo(op);
  if (!ejemplo) return { method: verbo, ...(verbo === "GET" || verbo === "DELETE" ? {} : { body: "{}" }) };
  if (ejemplo.tipo !== "multipart/form-data") return { method: verbo, body: JSON.stringify(ejemplo.cuerpo) };
  const formulario = new FormData();
  for (const [campo, valor] of Object.entries(ejemplo.cuerpo as Record<string, unknown>)) {
    if (valor === ARCHIVO_DE_EJEMPLO) {
      formulario.append(campo, new Blob(["zq-313 documento de prueba"], { type: "text/plain" }), "zq-313.txt");
    } else formulario.append(campo, String(valor));
  }
  // El content-type lo pone `fetch`, con el límite del multipart: ver `pedirOperacion`.
  return { method: verbo, body: formulario };
}

/** `/api/v1/needs/:id` y `/needs/{id}` son la misma ruta con dos vestidos. */
const sinNombres = (ruta: string) =>
  ruta
    .replace(/^\/api\/v1/, "")
    .replace(/\{[^}]+\}/g, ":p")
    .replace(/:[A-Za-z0-9_]+/g, ":p");

/** Las operaciones que NO están en la tabla de rutas del router. */
function noServidas(operaciones: readonly string[], servidas: ReadonlySet<string>): string[] {
  return operaciones.filter((op) => !servidas.has(sinNombres(op)));
}

/*
 * Aquí hubo dos tablas de excepciones —`OTRA_RESPUESTA_AL_ID_MALFORMADO` y
 * `OTRA_RESPUESTA_AL_INEXISTENTE`— con las nueve respuestas que el recorrido
 * de #313 encontró apartadas del «404 VT_NOT_FOUND indistinguible» de B3 §33:
 * dos 409 de persona inexistente, la comparación de un indicador que no existe
 * y cinco listados que respondían 200 con `[]` sin mirar si su padre existía.
 * Se corrigieron en el producto (#323). Los dos lados de cada una —y que el
 * padre AJENO responda lo mismo que el inexistente— están en
 * `recurso-inexistente-http.test.ts`.
 */

/**
 * Las operaciones que, ante un uuid VÁLIDO que no existe, responden otra cosa
 * que 404 VT_NOT_FOUND. Lista CERRADA y por operación: su estado, su código y
 * el MOTIVO contractual.
 *
 * Hasta el 05-10-2026 el recorrido daba por buena CUALQUIER respuesta 400 o
 * 403. Con eso, una operación que respondiera 403 a todas las sesiones sin
 * llegar a su handler pasaba, y también un 400 por un motivo ajeno al id.
 * Medido ese día: de 128 operaciones, 121 daban 404 y siete se escondían ahí
 * —cinco 403 del catálogo de financiamiento, que mantiene la Secretaría
 * Técnica y ninguna de las dos sesiones lo era, y dos 400 de un cuerpo de
 * ejemplo que no validaba (una dirección que no era URL y un PDF que no era
 * PDF)—. Las siete llegan hoy a su 404: las cinco con la sesión que SÍ mantiene
 * el catálogo (`SID_MARIA_ST`) y las dos con un cuerpo válido (`CUERPO_PROPIO`).
 *
 * Por eso la lista estuvo VACÍA, y vacía es su estado normal (desde el 15-10-2026
 * lleva una, la de postular, cerrada por I-30; y desde #331, la del gobierno regional). Una entrada nueva
 * se justifica sólo si ninguna sesión del corpus tiene la política o si el
 * contrato manda validar el cuerpo antes de mirar el recurso, y no basta con
 * escribirla: `juzgarInexistentes` exige que la operación sea del contrato, que
 * el estado y el código coincidan con lo que llega, y que el motivo esté
 * escrito. Una entrada cuya operación ya responde 404 también es un fallo.
 */
interface OtraRespuesta {
  estado: 400 | 403;
  codigo: string;
  motivo: string;
}
const OTRA_RESPUESTA_AL_INEXISTENTE: Readonly<Record<string, OtraRespuesta>> = {
  // #314 grupo 2, interina I-30 (acta del concilio del 15-10-2026, §2). Única
  // entrada desde que la lista se vació, y por la segunda razón de arriba: el
  // contrato manda responder 403 ANTES de mirar el recurso, el id o el cuerpo
  // (`PostulacionCerrada`), para todas las sesiones. Lo mismo con un id
  // malformado (prueba H-71-09). Sale de aquí el día que se abra la ruta.
  "POST /internships/opportunities/{id}/applications": {
    estado: 403,
    codigo: "VT_AUTH_FORBIDDEN",
    motivo:
      "postular está cerrado hasta que el dueño decida quién postula (I-30): el contrato declara un 403 " +
      "que responde siempre, antes de mirar la oportunidad, el id de ruta o el cuerpo, y no escribe nada",
  },
  // #331 (0116), por la PRIMERA razón de arriba: ninguna sesión del corpus es el
  // gobierno regional (un organismo del Estado con relación de observación
  // vigente, que sólo otorga la administración, #355). Para cualquier otra
  // sesión el contrato declara 403 antes de mirar el desafío. El 404 de un id
  // que no existe —con el mismo cuerpo que el de uno que no se cuenta— lo mide
  // `gobierno-regional-cuenta-sus-procesos-http.test.ts` (F1), con la sesión
  // del gobierno regional que siembra.
  "GET /regional-observation/challenges/{id}": {
    estado: 403,
    codigo: "VT_AUTH_FORBIDDEN",
    motivo:
      "la vista es sólo del gobierno regional con relación de observación vigente y ninguna sesión del " +
      "corpus lo es: el contrato declara 403 (Forbidden.regional.observe) antes de mirar el desafío",
  },
};

/** Un motivo es una frase que alguien pueda discutir, no «rol» ni «n/a». */
const LARGO_MINIMO_DEL_MOTIVO = 40;

interface Observada {
  op: string;
  estado: number;
  codigo: string;
}

/**
 * El juicio del recorrido, separado de las peticiones para poder probarlo con
 * respuestas inventadas (los controles negativos de abajo). Devuelve un
 * renglón por incumplimiento; vacío = conforme.
 */
function juzgarInexistentes(
  observadas: readonly Observada[],
  excepciones: Readonly<Record<string, OtraRespuesta>>,
): string[] {
  const problemas: string[] = [];
  const vistas = new Set(observadas.map((o) => o.op));
  for (const [op, e] of Object.entries(excepciones)) {
    if (!vistas.has(op)) {
      problemas.push(`${op}: está en la lista nominal y no es una operación con parámetro del contrato`);
    }
    if (e.estado !== 400 && e.estado !== 403) {
      problemas.push(`${op}: la lista nominal sólo admite 400 o 403, no ${String(e.estado)}`);
    }
    if (e.motivo.trim().length < LARGO_MINIMO_DEL_MOTIVO) {
      problemas.push(`${op}: está en la lista nominal sin motivo contractual escrito`);
    }
  }
  for (const { op, estado, codigo } of observadas) {
    const llego = `${estado} ${codigo}`;
    const e = excepciones[op];
    if (estado >= 500) problemas.push(`${op} → ${llego}: un recurso inexistente no es un error del servidor`);
    else if (!e) {
      if (estado !== 404 || codigo !== "VT_NOT_FOUND") {
        problemas.push(`${op} → ${llego}: no es 404 VT_NOT_FOUND y no está en la lista nominal`);
      }
    } else if (estado === 404) problemas.push(`${op} → ${llego}: ya responde 404; sobra en la lista nominal`);
    else if (estado !== e.estado || codigo !== e.codigo) {
      problemas.push(`${op} → ${llego}: la lista nominal dice ${e.estado} ${e.codigo}`);
    }
  }
  return problemas;
}

/** `%PDF-` y poco más: lo justo para que la firma coincida con el tipo declarado. */
const PDF_MINIMO = Buffer.from(
  "%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n",
  "latin1",
);

/**
 * Cuerpos que el `required` del contrato no alcanza a describir. El resto sale
 * del esquema de la operación (`peticionDeEjemplo`), que rellena cada texto con
 * una frase: sirve para un título y no para una URL ni para un archivo.
 */
const CUERPO_PROPIO: Readonly<Record<string, unknown>> = {
  // «una membresía o una etiqueta externa, nunca ambas»: una de las dos es
  // obligatoria y el esquema sólo marca `role`.
  "POST /meetings/{id}/participants": { role: "asistente", externalLabel: "ZQ-313 invitada externa" },
  // El contenido tiene que SER del tipo que declara (`archivos/analisis.ts`), y
  // eso se mira antes que la necesidad: con la frase de ejemplo era un 400.
  "POST /needs/{id}/documents": {
    fileName: "zq-313.pdf",
    mimeType: "application/pdf",
    contentBase64: PDF_MINIMO.toString("base64"),
  },
  // `sourceUrl` y `officialUrl` son direcciones: la frase de ejemplo era un 400
  // de formato, anterior a mirar el recurso.
  "POST /funding/applications/{id}/actions/record-result": {
    result: "adjudicado",
    sourceUrl: "https://zq-313.invalid/resultado",
    verifiedOn: "2026-12-01",
  },
  "POST /funding/sources/{id}/instruments": {
    name: "ZQ-313 instrumento",
    officialUrl: "https://zq-313.invalid/instrumento",
    verifiedOn: "2026-12-01",
  },
  "POST /funding/instruments/{id}/calls": {
    name: "ZQ-313 convocatoria",
    officialUrl: "https://zq-313.invalid/convocatoria",
    verifiedOn: "2026-12-01",
  },
};

interface Envelope {
  error: { code: string; message: string };
}

describe("#284: entradas inválidas responden 4xx que dicen qué hacer, no 500", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  let crudo: Pool;
  let restaurarAdmins: (() => Promise<void>) | undefined;

  // Lo creado, para borrarlo por id.
  const creados = {
    proyecto: "",
    convenio: "",
    oportunidad: "",
    necesidad: "",
    desafio: "",
    capacidad: "",
    nodo: "",
  };

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: {
        cookie: `vt_sid=${sid}`,
        "content-type": "application/json",
        ...(init.headers ?? {}),
      },
    });
  const post = (ruta: string, sid: string, cuerpo: unknown = {}) =>
    pedir(ruta, sid, { method: "POST", body: JSON.stringify(cuerpo) });
  const envelope = async (res: Response) => (await res.json()) as Envelope;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    baseUrl = await escucharEnLoopback(app);

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_MARIA, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
      role: "gestor_institucional",
    });
    await svc.registerFixture(SID_RODRIGO, {
      identityId: RODRIGO_VT_IDENTITY,
      displayName: "Rodrigo Pérez",
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });

    await svc.registerFixture(SID_MARIA_ST, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
      organizationId: ORG_ST_NUBLE,
      membershipId: MEMBERSHIP_MARIA_ST_NUBLE,
      role: "gestor_regional",
    });

    migrador = migradorConTenant(ORG_UNACH, URL_MIGRADOR);
    crudo = new Pool({ connectionString: URL_MIGRADOR, max: 1 });
    // María administra la plataforma mientras corre el archivo (taxonomía,
    // catálogo de financiamiento, incidentes). Se repone en afterAll (#149).
    restaurarAdmins = await aislarPlatformAdmin(crudo, [MARIA_VT_IDENTITY]);

    // Un desafío que NO se envió a matching (borrador) y una capacidad de
    // UnACh: el caso de H-71-05 de matching. Desde #353 (0100) el matching lo
    // gestiona la Secretaría Técnica, y el 409 de «no se envió a matching» sólo
    // lo alcanza un operador sobre un desafío SUYO (uno ajeno en borrador no lo
    // alcanza: 404). Por eso el desafío es de la Secretaría Técnica y lo pide
    // María con ese contexto. Sin necesidad de origen: la registra una empresa.
    const need = (
      // #333 (0085): fila ANTERIOR a la regla — su organización no es una empresa. Ver pruebas/anterior-a-la-regla.ts.
      await migrador.anteriorALaRegla(
        ORG_UNACH,
        `INSERT INTO need (organization_id, created_by, title, original_text)
         VALUES ($1, $2, 'ZQ-284 necesidad', 'texto') RETURNING id`,
        [ORG_UNACH, MARIA_VT_IDENTITY],
      )
    ).rows[0] as { id: string };
    creados.necesidad = need.id;
    const ch = (
      await migrador.comoOrg(
        ORG_ST_NUBLE,
        `INSERT INTO challenge (organization_id, created_by, title)
         VALUES ($1, $2, 'ZQ-284 desafío en borrador') RETURNING id`,
        [ORG_ST_NUBLE, MARIA_VT_IDENTITY],
      )
    ).rows[0] as { id: string };
    creados.desafio = ch.id;
    const cap = (
      await migrador.query(
        `INSERT INTO capability (organization_id, subject_type, title, visibility)
         VALUES ($1, 'organizacion', 'ZQ-284 capacidad', 'ecosistema') RETURNING id`,
        [ORG_UNACH],
      )
    ).rows[0] as { id: string };
    creados.capacidad = cap.id;

    // Una definición de indicador en propuesta, sólo de este archivo.
    await migrador.sinTenant(`DELETE FROM indicator_definition WHERE code = $1`, [CODIGO_INDICADOR]);
    await migrador.sinTenant(
      `INSERT INTO indicator_definition
         (code, name, formula_numerator, window_label, unit, scope_level, source_ref)
       VALUES ($1, 'Definición de prueba #284', 'nº de cosas', 'Mes', 'conteo', 'organizacion', 'prueba #284')`,
      [CODIGO_INDICADOR],
    );
  });

  afterAll(async () => {
    try {
      if (creados.oportunidad) {
        const agricola = (sql: string, p: unknown[]) =>
          migrador.comoOrg(ORG_AGRICOLA_LAS_VEGAS, sql, p);
        await agricola(
          `DELETE FROM internship_checkpoint WHERE assignment_id IN (
             SELECT s.id FROM internship_assignment s
               JOIN internship_application a ON a.id = s.application_id
              WHERE a.opportunity_id = $1)`,
          [creados.oportunidad],
        );
        await agricola(
          `DELETE FROM internship_assignment WHERE application_id IN (
             SELECT id FROM internship_application WHERE opportunity_id = $1)`,
          [creados.oportunidad],
        );
        await agricola(`DELETE FROM internship_opportunity WHERE id = $1`, [creados.oportunidad]);
      }
      await migrador.query(
        `DELETE FROM indicator_measurement WHERE definition_id IN (
           SELECT id FROM indicator_definition WHERE code = $1)`,
        [CODIGO_INDICADOR],
      );
      await migrador.sinTenant(`DELETE FROM indicator_definition WHERE code = $1`, [CODIGO_INDICADOR]);
      if (creados.proyecto) {
        await migrador.query(`DELETE FROM milestone WHERE project_id = $1`, [creados.proyecto]);
        await migrador.query(`DELETE FROM project WHERE id = $1`, [creados.proyecto]);
      }
      if (creados.convenio) await migrador.query(`DELETE FROM agreement WHERE id = $1`, [creados.convenio]);
      await migrador.comoOrg(ORG_ST_NUBLE, `DELETE FROM match_candidate WHERE challenge_id = $1`, [creados.desafio]);
      await migrador.comoOrg(ORG_ST_NUBLE, `DELETE FROM challenge WHERE id = $1`, [creados.desafio]);
      await migrador.query(`DELETE FROM need WHERE id = $1`, [creados.necesidad]);
      await migrador.query(`DELETE FROM capability WHERE id = $1`, [creados.capacidad]);
      if (creados.nodo) {
        await migrador.sinTenant(`DELETE FROM capability_taxonomy WHERE id = $1`, [creados.nodo]);
      }
    } finally {
      await restaurarAdmins?.();
      await crudo?.end();
      await migrador?.end();
      await app?.close();
      await closePool();
    }
  });

  // ==========================================================================
  // #284 · H-71-09: un id de ruta que no es uuid es el 404 de B3 §33, no un 500
  // ==========================================================================
  /** Las operaciones que el router de Express tiene registradas, `VERBO /ruta/:p`. */
  const servidas = (): Set<string> => {
    const servidor = app.getHttpAdapter().getInstance();
    const pila = (servidor._router?.stack ?? servidor.router?.stack ?? []) as Array<{
      route?: { path: string; methods: Record<string, boolean> };
    }>;
    const ops = new Set<string>();
    for (const capa of pila) {
      if (!capa.route) continue;
      for (const metodo of Object.keys(capa.route.methods)) {
        ops.add(`${metodo.toUpperCase()} ${sinNombres(capa.route.path)}`);
      }
    }
    return ops;
  };

  /**
   * Pide la operación con la primera sesión a la que el API no le responda 403:
   * María en UnACh (gestora, y administra la plataforma), Rodrigo (la industria,
   * que es quien registra) y María en la Secretaría Técnica (gestora regional:
   * mantiene el catálogo de financiamiento). Si las tres reciben 403, el 403 es
   * la respuesta, y el recorrido lo cuenta como tal: no se da por bueno.
   */
  const pedirOperacion = async (op: string, uuid: string) => {
    const ruta = rutaConcreta(op, uuid);
    const enviar = (sid: string) => {
      const init = peticion(op);
      return init.body instanceof FormData
        ? fetch(`${baseUrl}/api/v1${ruta}`, { ...init, headers: { cookie: `vt_sid=${sid}` } })
        : pedir(ruta, sid, init);
    };
    let res = await enviar(SID_MARIA);
    for (const sid of [SID_RODRIGO, SID_MARIA_ST]) {
      if (res.status !== 403) break;
      res = await enviar(sid);
    }
    return res;
  };

  it("el contrato tiene las operaciones con parámetro que se van a probar", () => {
    // Si el lector del contrato se rompiera, los bucles de abajo recorrerían
    // cero operaciones y saldrían en verde. 128 el 01-10-2026.
    expect(CON_PARAMETRO.length).toBeGreaterThanOrEqual(128);
  });

  it("#313: cada operación con parámetro del contrato EXISTE en el router", () => {
    /*
     * Es lo que separa «404 porque el recurso no existe» de «404 porque la
     * ruta no existe»: los dos llegan con VT_NOT_FOUND y los bucles de abajo
     * no los distinguen. Aquí se mira la tabla de rutas de la aplicación.
     */
    const tabla = servidas();
    expect(tabla.size, "el router no devolvió operaciones").toBeGreaterThan(100);
    expect(noServidas(CON_PARAMETRO, tabla), "operaciones del contrato que el router no sirve").toEqual([]);
    // El control del control: una ruta inventada, y una real con el verbo
    // equivocado, SÍ salen como no servidas.
    expect(
      noServidas(
        [...CON_PARAMETRO, "DELETE /needs/{id}/actions/borrar-todo", "DELETE /needs/{id}"],
        tabla,
      ),
    ).toEqual(["DELETE /needs/{id}/actions/borrar-todo", "DELETE /needs/{id}"]);
  });

  it(`H-71-09: las ${CON_PARAMETRO.length} operaciones con parámetro de ruta responden 404 VT_NOT_FOUND a un id malformado, nunca 5xx`, async () => {
    const quinientos: string[] = [];
    const otros: string[] = [];
    for (const op of CON_PARAMETRO) {
      const res = await pedirOperacion(op, NO_UUID);
      // La lista nominal vale también aquí, con su estado y su código EXACTOS:
      // una operación que el contrato cierra antes de mirar el id (I-30) no
      // llega al pipe que da el 404.
      const nominal = OTRA_RESPUESTA_AL_INEXISTENTE[op];
      if (nominal && res.status === nominal.estado) {
        const { error } = await envelope(res);
        if (error.code !== nominal.codigo) otros.push(`${op} → ${res.status} con ${error.code}`);
        continue;
      }
      if (res.status >= 500) quinientos.push(`${op} → ${res.status}`);
      else if (res.status !== 404) otros.push(`${op} → ${res.status}`);
      else {
        const { error } = await envelope(res);
        if (error.code !== "VT_NOT_FOUND") otros.push(`${op} → 404 con ${error.code}`);
      }
    }
    expect(quinientos, "un id malformado no es un error del servidor").toEqual([]);
    expect(otros, "y es el 404 indistinguible de B3 §33, sin excepciones (#323)").toEqual([]);
    // Peticiones en serie: con la base compartida por otra corrida, 72 pasaron
    // de los 20 s por defecto (medido el 29-09). El tope es holgura, no la medida.
  }, 180_000);

  it(`#313: con un uuid VÁLIDO que no existe, las ${CON_PARAMETRO.length} responden 404 VT_NOT_FOUND, salvo las de la lista nominal (${Object.keys(OTRA_RESPUESTA_AL_INEXISTENTE).length})`, async () => {
    /*
     * El id malformado lo para un pipe antes del handler. Éste llega al
     * servicio y a la base: mide que «no está» sea un 404 y no un 500 por una
     * fila que se da por supuesta, ni un 2xx que afirma haber hecho algo sobre
     * un recurso que no existe, ni un 400 o un 403 que no llegó a mirar.
     */
    const inexistente = randomUUID();
    const observadas: Observada[] = [];
    for (const op of CON_PARAMETRO) {
      const res = await pedirOperacion(op, inexistente);
      const codigo = await res
        .json()
        .then((cuerpo) => (cuerpo as Partial<Envelope>).error?.code ?? "(sin envelope de error)")
        .catch(() => "(sin cuerpo JSON)");
      observadas.push({ op, estado: res.status, codigo });
    }
    expect(observadas).toHaveLength(CON_PARAMETRO.length);
    expect(
      juzgarInexistentes(observadas, OTRA_RESPUESTA_AL_INEXISTENTE),
      "cada operación responde 404 VT_NOT_FOUND o lo que su entrada nominal dice, con motivo",
    ).toEqual([]);

    // El recuento, a la vista en cada corrida: una lista que crece se ve.
    const por = (estado: number) => observadas.filter((o) => o.estado === estado).length;
    console.info(
      `[#313] inexistente: ${observadas.length} operaciones · ${por(404)} con 404 · ` +
        `${por(403)} nominales por 403 · ${por(400)} nominales por 400`,
    );
    expect(por(404) + Object.keys(OTRA_RESPUESTA_AL_INEXISTENTE).length).toBe(CON_PARAMETRO.length);
  }, 180_000);

  it("#313: el juicio del recorrido se pone rojo por cada camino por el que una excepción podía colarse", () => {
    const NOTA = "El contrato manda validar el cuerpo antes de mirar el recurso (control de la prueba).";
    const bien: Observada = { op: "GET /a/{id}", estado: 404, codigo: "VT_NOT_FOUND" };
    const juzgar = (o: Observada[], e: Record<string, OtraRespuesta> = {}) => juzgarInexistentes(o, e);

    // Lo conforme: todo 404, o la excepción tal como está escrita.
    expect(juzgar([bien])).toEqual([]);
    const lista = { "POST /b/{id}": { estado: 403 as const, codigo: "VT_AUTH_FORBIDDEN", motivo: NOTA } };
    expect(juzgar([bien, { op: "POST /b/{id}", estado: 403, codigo: "VT_AUTH_FORBIDDEN" }], lista)).toEqual([]);

    // 1. Lo que antes pasaba: un 403 o un 400 de una operación que no está en la lista.
    expect(juzgar([{ op: "POST /b/{id}", estado: 403, codigo: "VT_AUTH_FORBIDDEN" }])).toEqual([
      "POST /b/{id} → 403 VT_AUTH_FORBIDDEN: no es 404 VT_NOT_FOUND y no está en la lista nominal",
    ]);
    expect(juzgar([{ op: "POST /b/{id}", estado: 400, codigo: "VT_VALIDATION_FAILED" }])).toHaveLength(1);
    // 2. Un 404 que no es el del envelope (lo que respondería otra capa).
    expect(juzgar([{ op: "GET /a/{id}", estado: 404, codigo: "(sin cuerpo JSON)" }])).toHaveLength(1);
    // 3. Un 2xx o un 409 sobre algo que no existe, esté o no en la lista.
    expect(juzgar([{ op: "GET /a/{id}", estado: 200, codigo: "(sin envelope de error)" }])).toHaveLength(1);
    expect(juzgar([{ op: "POST /b/{id}", estado: 409, codigo: "VT_CONFLICT" }], lista)).toEqual([
      "POST /b/{id} → 409 VT_CONFLICT: la lista nominal dice 403 VT_AUTH_FORBIDDEN",
    ]);
    // 4. Una operación de la lista que empieza a dar otra cosa: otro estado, otro código, o su 404.
    expect(juzgar([{ op: "POST /b/{id}", estado: 400, codigo: "VT_VALIDATION_FAILED" }], lista)).toHaveLength(1);
    expect(juzgar([{ op: "POST /b/{id}", estado: 403, codigo: "VT_CONTEXT_INVALID" }], lista)).toHaveLength(1);
    expect(juzgar([{ op: "POST /b/{id}", estado: 404, codigo: "VT_NOT_FOUND" }], lista)).toEqual([
      "POST /b/{id} → 404 VT_NOT_FOUND: ya responde 404; sobra en la lista nominal",
    ]);
    // 5. Un 5xx, también si la operación está en la lista.
    expect(juzgar([{ op: "POST /b/{id}", estado: 500, codigo: "VT_INTERNAL" }], lista)).toHaveLength(1);
    // 6. Entrar en la lista sin motivo, con un estado que no es 400 ni 403, o con una operación que no existe.
    const en = (e: object) => ({ "POST /b/{id}": { ...lista["POST /b/{id}"], ...e } }) as Record<string, OtraRespuesta>;
    const delB = [{ op: "POST /b/{id}", estado: 403, codigo: "VT_AUTH_FORBIDDEN" }];
    expect(juzgar(delB, en({ motivo: "rol" }))).toEqual([
      "POST /b/{id}: está en la lista nominal sin motivo contractual escrito",
    ]);
    expect(
      juzgar([{ op: "POST /b/{id}", estado: 409, codigo: "VT_CONFLICT" }], en({ estado: 409, codigo: "VT_CONFLICT" })),
    ).toEqual(["POST /b/{id}: la lista nominal sólo admite 400 o 403, no 409"]);
    expect(juzgar([bien], lista)).toEqual([
      "POST /b/{id}: está en la lista nominal y no es una operación con parámetro del contrato",
    ]);
  });

  /*
   * Fue un `it.fails` hasta el 05-10-2026 (#312/#313): el contrato declara
   * `from` y `to` obligatorios y el servicio no los exigía. Sin ellos respondía
   * 200 con un cuerpo al que le faltaban `periodStart` y `periodEnd`, que su
   * esquema marca obligatorios. Arreglado en #323: es 400 y dice qué falta.
   */
  it("#323: la comparación de un indicador sin from ni to es 400 y nombra lo que falta", async () => {
    const res = await pedir(`/indicators/definitions/${CODIGO_INDICADOR}/comparison`, SID_MARIA);
    expect(res.status).toBe(400);
    const { error } = await envelope(res);
    expect(error.code).toBe("VT_VALIDATION_FAILED");
    expect(error.message).toMatch(/from/);
  });

  it("H-71-09: el mensaje del 404 dice qué hacer y no filtra nada del esquema", async () => {
    const res = await pedir(`/projects/${NO_UUID}`, SID_MARIA);
    expect(res.status).toBe(404);
    const { error } = await envelope(res);
    expect(error.message).toMatch(/Revisa el enlace|vuelve al listado/);
    expect(error.message).not.toMatch(/uuid|22P02|syntax/i);
  });

  it("H-71-09: el guard corre antes que el pipe; sin sesión sigue siendo 401", async () => {
    const res = await fetch(`${baseUrl}/api/v1/projects/${NO_UUID}`);
    expect(res.status).toBe(401);
  });

  it("H-71-09: un sucesor que no es uuid en la sustitución es 404, y no se toca la membresía", async () => {
    const res = await post(`/admin/memberships/${MEMBERSHIP_MARIA_UNACH}/actions/replace`, SID_MARIA, {
      reason: "Prueba de #284: el sucesor no es un id válido.",
      successorIdentityId: NO_UUID,
    });
    expect(res.status).toBe(404);
    expect((await envelope(res)).error.code).toBe("VT_NOT_FOUND");
    // comoOrg y no sinTenant: desde 0073 (#254) membership está bajo FORCE RLS
    // también para vt_migrator, y sin inquilino la lectura devuelve cero filas.
    const m = (
      await migrador.comoOrg(ORG_UNACH, `SELECT status FROM membership WHERE id = $1`, [
        MEMBERSHIP_MARIA_UNACH,
      ])
    ).rows[0] as { status: string };
    expect(m.status).toBe("active");
  });

  // ==========================================================================
  // #284 · H-71-05 y QA de #223: cuerpos inválidos con 400/409 que dicen qué hacer
  // ==========================================================================
  describe("proyectos", () => {
    it("crear el proyecto de la prueba", async () => {
      const res = await post("/projects", SID_MARIA, { title: "ZQ-284 proyecto" });
      expect(res.status, await res.clone().text()).toBe(201);
      creados.proyecto = ((await res.json()) as { id: string }).id;
    });

    it("H-71-05: un hito con plannedOn que no es fecha es 400, no 500", async () => {
      const res = await post(`/projects/${creados.proyecto}/milestones`, SID_MARIA, {
        title: "Hito",
        plannedOn: "mañana",
      });
      expect(res.status).toBe(400);
      const { error } = await envelope(res);
      expect(error.code).toBe("VT_VALIDATION_FAILED");
      expect(error.message).toMatch(/aaaa-mm-dd/);
    });

    it("H-71-05: cumplir un hito con metOn que no es fecha es 400, y vacío es hoy", async () => {
      const hito = await post(`/projects/${creados.proyecto}/milestones`, SID_MARIA, {
        title: "Hito válido",
        plannedOn: "2026-12-01",
      });
      expect(hito.status).toBe(201);
      const { id } = (await hito.json()) as { id: string };

      const malo = await post(`/milestones/${id}/actions/meet`, SID_MARIA, { metOn: "ayer" });
      expect(malo.status).toBe(400);
      expect((await envelope(malo)).error.code).toBe("VT_VALIDATION_FAILED");

      const vacio = await post(`/milestones/${id}/actions/meet`, SID_MARIA, { metOn: "" });
      expect(vacio.status, await vacio.clone().text()).toBe(200);
    });

    it("QA #223: organizationId vacío al sumar una organización es 400 que nombra el campo", async () => {
      const res = await post(`/projects/${creados.proyecto}/organizations`, SID_MARIA, {
        organizationId: "",
        role: "coejecutora",
      });
      expect(res.status).toBe(400);
      const { error } = await envelope(res);
      expect(error.code).toBe("VT_VALIDATION_FAILED");
      expect(error.message).toContain("organizationId");
    });

    it("QA #223: membershipId vacío al sumar una persona es 400 que nombra el campo", async () => {
      const res = await post(`/projects/${creados.proyecto}/members`, SID_MARIA, {
        membershipId: "",
        role: "participante",
      });
      expect(res.status).toBe(400);
      const { error } = await envelope(res);
      expect(error.code).toBe("VT_VALIDATION_FAILED");
      expect(error.message).toContain("membershipId");
    });

    /*
     * QA de #229: el doble clic en «Cerrar proyecto». Para que la carrera no
     * dependa de la suerte del planificador, se SOSTIENE la fila con un
     * `FOR UPDATE` desde otra conexión: las dos peticiones leen «abierto», las
     * dos llegan al UPDATE y se quedan esperando el candado. Al soltarlo, gana
     * una. Sin `AND closed_at IS NULL` ganaban las dos (medido: dos 200 y dos
     * ProjectClosed).
     */
    it("QA #229: dos cierres simultáneos dan un 200 y un 409, y un solo ProjectClosed", async () => {
      const candado = await crudo.connect();
      let liberado = false;
      try {
        await candado.query("BEGIN");
        await candado.query("SELECT set_config('vt.organization_id', $1, true)", [ORG_UNACH]);
        const sostenida = await candado.query(`SELECT id FROM project WHERE id = $1 FOR UPDATE`, [
          creados.proyecto,
        ]);
        expect(sostenida.rowCount, "la fila del proyecto no se pudo sostener").toBe(1);

        const cerrar = () =>
          post(`/projects/${creados.proyecto}/actions/close`, SID_MARIA, {
            closureNote: "Cierre de la prueba #284: se cumplió lo comprometido.",
          });
        const enVuelo = Promise.all([cerrar(), cerrar()]);

        // Esperar a que las DOS estén bloqueadas en el candado, no un tiempo fijo.
        let esperando = 0;
        for (let intento = 0; intento < 100 && esperando < 2; intento++) {
          await new Promise((r) => setTimeout(r, 50));
          esperando = Number(
            (await migrador.sinTenant(`SELECT count(*)::int AS n FROM pg_locks WHERE NOT granted`))
              .rows[0]!.n,
          );
        }
        expect(esperando, "las dos peticiones no llegaron a esperar el candado").toBeGreaterThanOrEqual(2);

        await candado.query("COMMIT");
        liberado = true;
        const estados = (await enVuelo).map((r) => r.status).sort();
        expect(estados).toEqual([200, 409]);
      } finally {
        if (!liberado) await candado.query("ROLLBACK").catch(() => undefined);
        candado.release();
      }

      const eventos = (
        await migrador.query(
          `SELECT count(*)::int AS n FROM audit_event
            WHERE event_type = 'ProjectClosed' AND subject_id = $1`,
          [creados.proyecto],
        )
      ).rows[0] as { n: number };
      expect(eventos.n, "un solo cierre en la bitácora").toBe(1);
    });
  });

  describe("convenios", () => {
    it("crear el convenio de la prueba", async () => {
      const res = await post("/agreements", SID_MARIA, { title: "ZQ-284 convenio" });
      expect(res.status, await res.clone().text()).toBe(201);
      creados.convenio = ((await res.json()) as { id: string }).id;
    });

    it("QA #223 / H-71-09: sin projectId, o vacío, es 400 que nombra el campo", async () => {
      for (const cuerpo of [{}, { projectId: "" }]) {
        const res = await post(`/agreements/${creados.convenio}/projects`, SID_MARIA, cuerpo);
        expect(res.status, JSON.stringify(cuerpo)).toBe(400);
        expect((await envelope(res)).error.message).toContain("projectId");
      }
      const malformado = await post(`/agreements/${creados.convenio}/projects`, SID_MARIA, {
        projectId: NO_UUID,
      });
      expect(malformado.status).toBe(404);
    });

    it("QA #223: organizationId vacío al sumar una parte es 400 que nombra el campo", async () => {
      const res = await post(`/agreements/${creados.convenio}/organizations`, SID_MARIA, {
        organizationId: "",
        role: "firmante",
      });
      expect(res.status).toBe(400);
      expect((await envelope(res)).error.message).toContain("organizationId");
    });
  });

  describe("formación", () => {
    it("H-71-05: una prioridad fuera del catálogo es 400 y nombra las válidas", async () => {
      const res = await post("/training/gaps", SID_MARIA, {
        title: "ZQ-284 brecha",
        scopeType: "sector",
        scopeLabel: "agroindustria",
        priority: "urgentisima",
      });
      expect(res.status).toBe(400);
      const { error } = await envelope(res);
      expect(error.code).toBe("VT_VALIDATION_FAILED");
      expect(error.message).toMatch(/baja, media, alta/);
    });

    it("H-71-05: una visibilidad de oferta fuera del catálogo es 400 y nombra las válidas", async () => {
      const res = await post("/training/offers", SID_MARIA, {
        title: "ZQ-284 oferta",
        visibility: "publica",
      });
      expect(res.status).toBe(400);
      const { error } = await envelope(res);
      expect(error.code).toBe("VT_VALIDATION_FAILED");
      expect(error.message).toMatch(/institucional, ecosistema/);
    });
  });

  describe("prácticas", () => {
    let postulacion = "";

    it("crear y publicar la oportunidad de la prueba", async () => {
      const creada = await post("/internships/opportunities", SID_RODRIGO, {
        kind: "practica",
        title: "ZQ-284 práctica",
      });
      expect(creada.status, await creada.clone().text()).toBe(201);
      creados.oportunidad = ((await creada.json()) as { id: string }).id;
      const publicada = await post(
        `/internships/opportunities/${creados.oportunidad}/actions/publish`,
        SID_RODRIGO,
        { applicationsCloseOn: "2099-12-31" },
      );
      expect(publicada.status).toBe(200);
    });

    it("H-71-05: la segunda asignación de la misma postulación es 409, no 500", async () => {
      // #314 g2 (I-30): postular por HTTP está cerrado (403). La postulación se
      // siembra como lo haría el servicio: la persona de la sesión de María, desde
      // UnACh y en `postulada` (lo único que la 0111 deja dar de alta).
      const sembrada = await migrador.comoOrgEIdentidad<{ id: string }>(
        ORG_UNACH,
        MARIA_VT_IDENTITY,
        `INSERT INTO internship_application
           (opportunity_id, applicant_person_id, applicant_organization_id, registered_by, motivation)
         SELECT $1, vi.person_id, $2, vi.id, $4 FROM vt_identity vi WHERE vi.id = $3
         RETURNING id`,
        [creados.oportunidad, ORG_UNACH, MARIA_VT_IDENTITY, "Postulación de la prueba #284."],
      );
      expect(sembrada.rows).toHaveLength(1);
      postulacion = sembrada.rows[0]!.id;
      expect((await post(`/internships/applications/${postulacion}/actions/select`, SID_RODRIGO)).status).toBe(
        200,
      );

      // #425 (CONTRA de la integración, 27-10-2026): la web ya ofrece asignar, y
      // unas fechas al revés o un tutor que no existe salían 500 con el nombre
      // de la restricción. Van antes de la primera asignación: con una ya
      // creada, la UNIQUE contestaría primero.
      const alReves = await post(`/internships/applications/${postulacion}/assignment`, SID_RODRIGO, {
        startsOn: "2026-12-10",
        endsOn: "2026-12-01",
      });
      expect(alReves.status, await alReves.clone().text()).toBe(400);
      const errorFechas = (await envelope(alReves)).error;
      expect(errorFechas.code).toBe("VT_VALIDATION_FAILED");
      expect(errorFechas.message).toMatch(/anterior a la de inicio/);
      expect(errorFechas.message).not.toMatch(/internship_assignment/);

      const sinTutor = await post(`/internships/applications/${postulacion}/assignment`, SID_RODRIGO, {
        startsOn: "2026-12-01",
        tutorMembershipId: "00000000-0000-4000-8000-0000000f0425",
      });
      expect(sinTutor.status, await sinTutor.clone().text()).toBe(400);
      const errorTutor = (await envelope(sinTutor)).error;
      expect(errorTutor.code).toBe("VT_VALIDATION_FAILED");
      expect(errorTutor.message).toMatch(/tutora no existe/);

      const primera = await post(`/internships/applications/${postulacion}/assignment`, SID_RODRIGO, {
        startsOn: "2026-12-01",
      });
      expect(primera.status, await primera.clone().text()).toBe(201);

      const segunda = await post(`/internships/applications/${postulacion}/assignment`, SID_RODRIGO, {
        startsOn: "2026-12-02",
      });
      expect(segunda.status).toBe(409);
      const { error } = await envelope(segunda);
      expect(error.code).toBe("VT_CONFLICT");
      expect(error.message).toMatch(/ya tiene una asignación/);
      expect(error.message).not.toMatch(/internship_assignment/);
    });
  });

  describe("matching y taxonomía", () => {
    it("H-71-05: proponer sobre un desafío que no se envió a matching es 409 con qué hacer", async () => {
      const res = await post(`/challenges/${creados.desafio}/candidates`, SID_MARIA_ST, {
        capabilityId: creados.capacidad,
        origin: "manual",
        rationale: "Tiene planta de frío cerca y experiencia documentada en berries.",
      });
      expect(res.status).toBe(409);
      const { error } = await envelope(res);
      expect(error.code).toBe("VT_CONFLICT");
      expect(error.message).toMatch(/no se envió a matching/);
    });

    it("sin capabilityId es 400, no el 500 de `WHERE id = ''`", async () => {
      const res = await post(`/challenges/${creados.desafio}/candidates`, SID_MARIA_ST, {
        origin: "manual",
        rationale: "Tiene planta de frío cerca y experiencia documentada en berries.",
      });
      expect(res.status).toBe(400);
      expect((await envelope(res)).error.code).toBe("VT_VALIDATION_FAILED");
    });

    it("H-71-06: mover una categoría bajo un padre inexistente es 404, no 500", async () => {
      const nodo = await post("/capability-taxonomy", SID_MARIA, {
        code: `zq-284-${Date.now()}`,
        label: "Categoría de la prueba #284",
      });
      expect(nodo.status, await nodo.clone().text()).toBe(201);
      creados.nodo = ((await nodo.json()) as { id: string }).id;

      // El listado se pide AQUÍ, con el nodo recién creado. Antes sólo lo pedía
      // el smoke, sin crear nada: que llegara con ítems dependía de lo que otra
      // suite hubiera dejado en la base en ese instante, y sobre la base limpia
      // de `pnpm gate` llegaba vacío. El trinquete de forma (#312) medía 190 en
      // desarrollo y 189 en la puerta.
      const listado = await pedir("/capability-taxonomy", SID_MARIA);
      expect(listado.status).toBe(200);
      expect(await listado.text()).toContain(creados.nodo);

      for (const parentId of [randomUUID(), NO_UUID]) {
        const res = await pedir(`/capability-taxonomy/${creados.nodo}/parent`, SID_MARIA, {
          method: "PATCH",
          body: JSON.stringify({ parentId }),
        });
        expect(res.status, parentId).toBe(404);
        expect((await envelope(res)).error.message).toMatch(/categoría padre no existe/);
      }
    });
  });

  describe("indicadores", () => {
    const medicion = {
      code: CODIGO_INDICADOR,
      periodStart: "2026-03-01",
      periodEnd: "2026-03-31",
      value: 3,
      sampleSize: 3,
      source: "prueba #284",
    };

    it("la primera medición de la ventana entra", async () => {
      const res = await post("/indicators/measurements", SID_MARIA, medicion);
      expect(res.status, await res.clone().text()).toBe(201);
    });

    it("QA #223: registrar dos veces la misma ventana es 409 con qué hacer, no 500", async () => {
      const res = await post("/indicators/measurements", SID_MARIA, medicion);
      expect(res.status).toBe(409);
      const { error } = await envelope(res);
      expect(error.code).toBe("VT_CONFLICT");
      expect(error.message).toMatch(/ya tiene una medición registrada/);
      expect(error.message).not.toMatch(/indicator_measurement/);
    });

    it("una ventana que no es fecha es 400", async () => {
      const res = await post("/indicators/measurements", SID_MARIA, {
        ...medicion,
        periodStart: "marzo",
      });
      expect(res.status).toBe(400);
    });
  });
});
