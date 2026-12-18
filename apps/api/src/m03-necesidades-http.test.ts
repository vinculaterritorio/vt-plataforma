/**
 * M03 — Necesidades y desafíos, por HTTP y con PostgreSQL real.
 *
 * Lo que `spec-acceptance.test.ts` ya cubre no se repite aquí: el aislamiento
 * por RLS del listado, el 403 de `need.create` para un gestor, la conversión
 * feliz y su segundo intento en 409, y los filtros `?status=`/`?q=`.
 *
 * Aquí se mide lo que ese archivo NO toca y el flujo de la demo sí recorre:
 *
 *  M03-1  Un id que no es UUID en CUALQUIERA de las siete rutas del módulo.
 *         PostgreSQL lo rechaza con 22P02 y la excepción no la caza nadie: sale
 *         un 500 genérico donde el contrato promete 404 (B3 §33 — inexistente y
 *         no-visible tienen que ser indistinguibles; un 500 los distingue de
 *         sobra). El mismo hueco ya se cerró para `/audit/{tipo}/{id}`
 *         (audit-visibility.test.ts) y quedó abierto para todo M03.
 *
 *  M03-2  La escritura sobre una necesidad AJENA. La lectura ya se comprueba;
 *         PATCH y convert no, y son los que cambian filas.
 *
 *  M03-3  Vaciar un campo opcional. La pantalla manda `territory: null` cuando
 *         la persona borra el campo, y el UPDATE usa COALESCE: el valor viejo
 *         vuelve y la pantalla lo repinta sin decir nada.
 *
 *  M03-4  Guardar no publica: ni el PATCH ni la conversión tocan `visibility`.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import {
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  ORG_UNACH,
  ORG_AGRICOLA_LAS_VEGAS,
  NEED_FRAMBUESA_UNACH,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";
import { validarContraContrato } from "./pruebas/contrato";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

const SID_RODRIGO = "c3000000-0000-4000-8000-00000000a003";
const SID_MARIA = "c3000000-0000-4000-8000-00000000a004";
/** Otra sesión de la MISMA membresía de Rodrigo: otra pestaña u otro equipo. */
const SID_RODRIGO_OTRA = "c3000000-0000-4000-8000-00000000a005";

const RUN = `m03-${Date.now().toString(36)}`;

interface Necesidad {
  id: string;
  title: string;
  description: string;
  originalText: string | null;
  territory: string | null;
  status: string;
  visibility: string;
}

interface Desafio {
  id: string;
  needId: string | null;
  title: string;
  objective: string | null;
  scope: string | null;
  status: string;
  visibility: string;
}

describe("M03: necesidades y desafíos por HTTP", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;

  const creadas: string[] = [];
  const desafios: string[] = [];

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: {
        cookie: `vt_sid=${sid}`,
        "content-type": "application/json",
        ...(init.headers ?? {}),
      },
    });

  const crearNecesidad = async (over: Record<string, unknown> = {}) => {
    const res = await pedir("/needs", SID_RODRIGO, {
      method: "POST",
      body: JSON.stringify({ title: `${RUN} necesidad`, description: "texto de origen", communeCut: "16301", sectorCode: "salud", ...over }),
    });
    expect(res.status, "el fixture tiene que poder crear su necesidad").toBe(201);
    const n = (await res.json()) as Necesidad;
    creadas.push(n.id);
    return n;
  };

  beforeAll(async () => {
    migrador = migradorConTenant(ORG_AGRICOLA_LAS_VEGAS, URL_MIGRADOR);

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_RODRIGO, {
      identityId: RODRIGO_VT_IDENTITY,
      displayName: "Rodrigo Pérez",
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });
    await svc.registerFixture(SID_RODRIGO_OTRA, {
      identityId: RODRIGO_VT_IDENTITY,
      displayName: "Rodrigo Pérez",
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });
    await svc.registerFixture(SID_MARIA, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
      role: "gestor_institucional",
    });
  });

  afterAll(async () => {
    // `field_origin` no cuelga de `need` con clave foránea: sin borrarlo a
    // mano, cada corrida dejaba 29 filas huérfanas (medido el 05-10-2026).
    await migrador.query(`DELETE FROM field_origin WHERE subject_id = ANY($1::uuid[])`, [
      [...creadas, ...desafios],
    ]);
    for (const id of desafios) {
      await migrador.query(`DELETE FROM audit_event WHERE subject_id = $1`, [id]);
      await migrador.query(`DELETE FROM challenge WHERE id = $1`, [id]);
    }
    for (const id of creadas) {
      await migrador.query(`DELETE FROM audit_event WHERE subject_id = $1`, [id]);
      await migrador.query(`DELETE FROM need WHERE id = $1`, [id]);
    }
    /*
     * `need` y `challenge` llevan FORCE RLS: un DELETE sin el inquilino
     * correcto borra cero filas SIN error y el residuo rompe otra suite. Por eso
     * se cuenta lo que quedó, y se cuenta en cada organización: una limpieza que
     * no limpia tiene que fallar en voz alta.
     */
    const quedan = await migrador.leerEnCadaOrganizacion<{ n: number }>(
      `SELECT (SELECT count(*) FROM need WHERE id = ANY($1::uuid[]))::int
            + (SELECT count(*) FROM challenge WHERE id = ANY($2::uuid[]))::int
            + (SELECT count(*) FROM field_origin WHERE subject_id = ANY($3::uuid[]))::int
            + (SELECT count(*) FROM audit_event WHERE subject_id = ANY($3::uuid[]))::int AS n`,
      [creadas, desafios, [...creadas, ...desafios]],
    );
    const resto = quedan.reduce((suma, fila) => suma + fila.n, 0);
    await migrador.end();
    await app.close();
    await closePool();
    expect(resto, "la limpieza dejó necesidades, desafíos, orígenes de campo o eventos de esta suite").toBe(0);
  });

  /**
   * M03-1 — Un id que no es UUID.
   *
   * Las siete rutas del módulo llevan el `:id` directo al `WHERE id = $1`. Con
   * `id` de tipo uuid, PostgreSQL contesta 22P02 «invalid input syntax» y esa
   * excepción no la traduce nadie.
   */
  describe("M03-1: un id malformado responde igual que uno inexistente", () => {
    const MALO = "no-es-un-uuid";
    const FANTASMA = "00000000-0000-4000-8000-0000000000ff";

    const rutas: { nombre: string; llamar: (id: string) => Promise<Response> }[] = [
      { nombre: "GET /needs/:id", llamar: (id) => pedir(`/needs/${id}`, SID_RODRIGO) },
      {
        nombre: "PATCH /needs/:id",
        llamar: (id) =>
          pedir(`/needs/${id}`, SID_RODRIGO, { method: "PATCH", body: JSON.stringify({ title: "x" }) }),
      },
      {
        nombre: "POST /needs/:id/actions/convert",
        llamar: (id) =>
          pedir(`/needs/${id}/actions/convert`, SID_RODRIGO, {
            method: "POST",
            body: JSON.stringify({ title: "x" }),
          }),
      },
      {
        nombre: "POST /needs/:id/actions/structure-with-ai",
        llamar: (id) => pedir(`/needs/${id}/actions/structure-with-ai`, SID_RODRIGO, { method: "POST" }),
      },
      {
        nombre: "POST /needs/:id/actions/apply-suggestion",
        llamar: (id) =>
          pedir(`/needs/${id}/actions/apply-suggestion`, SID_RODRIGO, {
            method: "POST",
            body: JSON.stringify({ suggestionId: "s-1", finalText: "t", disposition: "applied" }),
          }),
      },
      { nombre: "GET /challenges/:id", llamar: (id) => pedir(`/challenges/${id}`, SID_RODRIGO) },
      {
        nombre: "PATCH /challenges/:id",
        llamar: (id) =>
          pedir(`/challenges/${id}`, SID_RODRIGO, {
            method: "PATCH",
            body: JSON.stringify({ title: "x" }),
          }),
      },
    ];

    for (const { nombre, llamar } of rutas) {
      it(`${nombre} con un id malformado → 404 y sin rastro del driver`, async () => {
        const malo = await llamar(MALO);
        const fantasma = await llamar(FANTASMA);

        const cuerpoMalo = (await malo.json()) as { error: { code: string; message: string } };
        const cuerpoFantasma = (await fantasma.json()) as { error: { code: string; message: string } };

        expect(malo.status, `${nombre}: el id malformado se escapa como 500`).toBe(fantasma.status);
        expect(cuerpoMalo.error.code).toBe(cuerpoFantasma.error.code);
        expect(cuerpoMalo.error.message).toBe(cuerpoFantasma.error.message);
        expect(JSON.stringify(cuerpoMalo)).not.toMatch(/invalid input syntax|22P02/i);
      });
    }
  });

  /**
   * M03-2 — «La necesidad es de quien la registra»: la escritura ajena.
   *
   * El listado y el detalle ya están medidos. Lo que cambia filas no.
   */
  describe("M03-2: escribir sobre una necesidad ajena", () => {
    it("PATCH sobre la necesidad de UnACh desde Agrícola → 404, y la fila no cambia", async () => {
      const antes = (
        await migrador.comoOrg(
          ORG_UNACH,
          `SELECT title, description FROM need WHERE id = $1`,
          [NEED_FRAMBUESA_UNACH],
        )
      ).rows[0] as { title: string; description: string };
      expect(antes, "el seed de UnACh tiene que estar").toBeTruthy();

      const res = await pedir(`/needs/${NEED_FRAMBUESA_UNACH}`, SID_RODRIGO, {
        method: "PATCH",
        body: JSON.stringify({ title: `${RUN} intrusion` }),
      });
      expect(res.status).toBe(404);

      const despues = (
        await migrador.comoOrg(
          ORG_UNACH,
          `SELECT title, description FROM need WHERE id = $1`,
          [NEED_FRAMBUESA_UNACH],
        )
      ).rows[0] as { title: string };
      expect(despues.title).toBe(antes.title);
    });

    it("convertir la necesidad ajena → 404 y no nace ningún desafío", async () => {
      const res = await pedir(`/needs/${NEED_FRAMBUESA_UNACH}/actions/convert`, SID_RODRIGO, {
        method: "POST",
        body: JSON.stringify({ title: `${RUN} desafio robado` }),
      });
      expect(res.status).toBe(404);

      // Se mira desde las DOS organizaciones: si el INSERT hubiera pasado, la
      // fila estaría en una de ellas.
      const enAgricola = await migrador.query(`SELECT id FROM challenge WHERE title = $1`, [
        `${RUN} desafio robado`,
      ]);
      const enUnach = await migrador.comoOrg(
        ORG_UNACH,
        `SELECT id FROM challenge WHERE title = $1`,
        [`${RUN} desafio robado`],
      );
      expect(enAgricola.rowCount).toBe(0);
      expect(enUnach.rowCount).toBe(0);
    });
  });

  /**
   * M03-3 — Vaciar un campo opcional.
   *
   * `NeedDetailPage` manda `territory: territory || null` y `ChallengeDetailPage`
   * manda `objective/scope: … || null`. Con COALESCE en el UPDATE, null significa
   * «no lo toques», así que borrar el contenido y guardar no borra nada: la
   * recarga repinta el valor viejo y la pantalla dice «Borrador guardado».
   */
  describe("M03-3: borrar el contenido de un campo opcional lo borra de verdad", () => {
    it("necesidad: territorio puesto y luego vaciado queda vacío", async () => {
      const n = await crearNecesidad({ territory: "San Carlos" });
      expect(n.territory).toBe("San Carlos");

      const res = await pedir(`/needs/${n.id}`, SID_RODRIGO, {
        method: "PATCH",
        body: JSON.stringify({ title: n.title, description: n.description, territory: null }),
      });
      expect(res.status).toBe(200);
      const guardada = (await res.json()) as Necesidad;

      expect(
        guardada.territory,
        "la pantalla manda null al vaciar el campo; COALESCE lo ignora y devuelve el valor viejo",
      ).toBeNull();

      // Y en la base, que es donde la persona vuelve mañana.
      const fila = (
        await migrador.query(`SELECT territory FROM need WHERE id = $1`, [n.id])
      ).rows[0] as { territory: string | null };
      expect(fila.territory).toBeNull();
    });

    it("desafío: objetivo puesto y luego vaciado queda vacío", async () => {
      const n = await crearNecesidad();
      const conv = await pedir(`/needs/${n.id}/actions/convert`, SID_RODRIGO, {
        method: "POST",
        body: JSON.stringify({ title: `${RUN} desafio`, objective: "Reducir mermas", scope: "Ñuble" }),
      });
      expect(conv.status).toBe(201);
      const d = (await conv.json()) as Desafio;
      desafios.push(d.id);
      expect(d.objective).toBe("Reducir mermas");

      const res = await pedir(`/challenges/${d.id}`, SID_RODRIGO, {
        method: "PATCH",
        body: JSON.stringify({ title: d.title, objective: null, scope: d.scope }),
      });
      expect(res.status).toBe(200);
      const guardado = (await res.json()) as Desafio;
      expect(guardado.objective).toBeNull();
    });
  });

  /**
   * M03-5 — Una necesidad convertida ya no es un borrador.
   *
   * La pantalla lo sabe (`locked = status === 'converted' || 'archived'`, y el
   * stepper dice «deja de ser editable como borrador»), y el servicio hermano
   * de desafíos lo impone (`editarBorrador` → 409 si no está en draft). El de
   * necesidades no: el PATCH sigue abierto por HTTP. Un control que solo vive
   * en el navegador no es un control.
   */
  describe("M03-5: una necesidad convertida no se sigue editando", () => {
    it("PATCH sobre una necesidad ya convertida → 409, y el texto no cambia", async () => {
      const n = await crearNecesidad({ description: "el texto que citó el desafío" });
      const conv = await pedir(`/needs/${n.id}/actions/convert`, SID_RODRIGO, {
        method: "POST",
        body: JSON.stringify({ title: `${RUN} desafio cerrado` }),
      });
      expect(conv.status).toBe(201);
      desafios.push(((await conv.json()) as Desafio).id);

      const res = await pedir(`/needs/${n.id}`, SID_RODRIGO, {
        method: "PATCH",
        body: JSON.stringify({ description: "reescrito DESPUÉS de convertir" }),
      });
      expect(res.status, "el borrador convertido sigue aceptando PATCH").toBe(409);

      const fila = (
        await migrador.query(`SELECT description FROM need WHERE id = $1`, [n.id])
      ).rows[0] as { description: string };
      expect(fila.description).toBe("el texto que citó el desafío");
    });
  });

  /** M03-4 — Guardar no publica. Se mira la fila, no la respuesta. */
  describe("M03-4: guardar no publica", () => {
    it("ni el PATCH ni la conversión cambian visibility ni original_text", async () => {
      const n = await crearNecesidad({ description: "texto que escribió la persona" });
      expect(n.visibility).toBe("private");
      expect(n.originalText).toBe("texto que escribió la persona");

      await pedir(`/needs/${n.id}`, SID_RODRIGO, {
        method: "PATCH",
        body: JSON.stringify({ description: "reescrito por la persona" }),
      });

      const conv = await pedir(`/needs/${n.id}/actions/convert`, SID_RODRIGO, {
        method: "POST",
        body: JSON.stringify({ title: `${RUN} publicidad` }),
      });
      const d = (await conv.json()) as Desafio;
      desafios.push(d.id);

      const fila = (
        await migrador.query(
          `SELECT visibility, original_text, status FROM need WHERE id = $1`,
          [n.id],
        )
      ).rows[0] as { visibility: string; original_text: string; status: string };
      expect(fila.visibility).toBe("private");
      expect(fila.original_text).toBe("texto que escribió la persona");
      expect(fila.status).toBe("converted");
      expect(d.visibility).toBe("private");
      expect(d.status).toBe("draft");
    });
  });

  /**
   * M03-6 — Bloqueo optimista (B-06, #316).
   *
   * `guardarBorrador` y `editarBorrador` comparan `expectedVersion` con la fila
   * desde el merge del 08-09-2026 y hasta el 05-10-2026 ninguna prueba lo
   * ejercía: ni el 409, ni que la versión suba, ni qué pasa cuando el cliente
   * no manda la precondición. Se mira la FILA, no sólo la respuesta: un 409 que
   * además escribe sería peor que no tener control.
   */
  describe("M03-6: guardar con una versión desfasada no pisa lo que otro guardó", () => {
    const filaDe = async (tabla: "need" | "challenge", id: string) =>
      (
        await migrador.query(
          `SELECT title, version, updated_at::text AS updated_at FROM ${tabla} WHERE id = $1`,
          [id],
        )
      ).rows[0] as { title: string; version: number; updated_at: string };

    const eventos = async (tipo: string, id: string) =>
      (
        await migrador.query(
          `SELECT count(*)::int AS n FROM audit_event WHERE event_type = $1 AND subject_id = $2`,
          [tipo, id],
        )
      ).rows[0].n as number;

    const crearDesafio = async () => {
      const n = await crearNecesidad();
      const conv = await pedir(`/needs/${n.id}/actions/convert`, SID_RODRIGO, {
        method: "POST",
        body: JSON.stringify({ title: `${RUN} desafio con version` }),
      });
      expect(conv.status).toBe(201);
      const d = (await conv.json()) as Desafio & { version: number };
      desafios.push(d.id);
      return d;
    };

    for (const caso of [
      {
        recurso: "necesidad",
        tabla: "need" as const,
        ruta: "/needs",
        evento: "NeedUpdated",
        crear: async () => (await crearNecesidad()) as Necesidad & { version: number },
        // Convertirla la saca de borrador (status = converted).
        sacarDeBorrador: async (id: string) => {
          const conv = await pedir(`/needs/${id}/actions/convert`, SID_RODRIGO, {
            method: "POST",
            body: JSON.stringify({ title: `${RUN} desafio que cierra la necesidad` }),
          });
          expect(conv.status, await conv.clone().text()).toBe(201);
          desafios.push(((await conv.json()) as Desafio).id);
        },
      },
      {
        recurso: "desafío",
        tabla: "challenge" as const,
        ruta: "/challenges",
        evento: "ChallengeUpdated",
        crear: crearDesafio,
        // Enviarlo a revisión lo saca de borrador (status = submitted).
        sacarDeBorrador: async (id: string) => {
          // Sin objetivo ni alcance no se envía a revisión.
          const listo = await pedir(`/challenges/${id}`, SID_RODRIGO, {
            method: "PATCH",
            body: JSON.stringify({ objective: `${RUN} objetivo`, scope: `${RUN} alcance` }),
          });
          expect(listo.status, await listo.clone().text()).toBe(200);
          const env = await pedir(`/challenges/${id}/actions/submit`, SID_RODRIGO, { method: "POST" });
          expect(env.status, await env.clone().text()).toBe(200);
        },
      },
    ]) {
      const guardar = (id: string, cuerpo: Record<string, unknown>) =>
        pedir(`${caso.ruta}/${id}`, SID_RODRIGO, { method: "PATCH", body: JSON.stringify(cuerpo) });

      it(`${caso.recurso}: con la versión vigente guarda, y la versión sube en uno`, async () => {
        const creado = await caso.crear();
        expect(typeof creado.version, "la lectura tiene que dar la versión: sin ella no hay precondición").toBe(
          "number",
        );
        expect((await filaDe(caso.tabla, creado.id)).version).toBe(creado.version);

        const res = await guardar(creado.id, { title: `${RUN} primera`, expectedVersion: creado.version });
        expect(res.status).toBe(200);
        const guardado = (await res.json()) as { version: number; title: string };
        expect(guardado.version).toBe(creado.version + 1);
        expect(guardado.title).toBe(`${RUN} primera`);
        expect(await filaDe(caso.tabla, creado.id)).toMatchObject({
          title: `${RUN} primera`,
          version: creado.version + 1,
        });
      });

      it(`${caso.recurso}: con una versión desfasada → 409 VT_CONFLICT y la fila no cambia`, async () => {
        const creado = await caso.crear();
        // Otra persona guarda primero: la versión que tenía quien llega después ya no vale.
        const primera = await guardar(creado.id, { title: `${RUN} de otra persona`, expectedVersion: creado.version });
        expect(primera.status).toBe(200);
        const antes = await filaDe(caso.tabla, creado.id);
        const eventosAntes = await eventos(caso.evento, creado.id);

        const res = await guardar(creado.id, { title: `${RUN} pisado`, expectedVersion: creado.version });
        expect(res.status).toBe(409);
        const cuerpo = (await res.json()) as { error: { code: string; message: string; details?: unknown } };
        expect(cuerpo.error.code).toBe("VT_CONFLICT");
        // El mensaje dice qué pasó y qué hacer, sin la versión ni identificadores.
        expect(cuerpo.error.message).toMatch(/modificad[ao] por otro usuario/);
        // Y el MOTIVO va aparte, para que la pantalla no tenga que leer la frase (#316).
        expect(cuerpo.error.details).toEqual([{ reason: "version_mismatch" }]);
        // El contrato lo promete con ese valor: la envoltura de `fetch` sólo compara los 2xx.
        validarContraContrato("PATCH", `${caso.ruta}/{id}`, 409, cuerpo);

        // Nada se escribió: ni el título, ni la versión, ni la fecha, ni la bitácora.
        expect(await filaDe(caso.tabla, creado.id)).toEqual(antes);
        expect(await eventos(caso.evento, creado.id)).toBe(eventosAntes);
      });

      it(`${caso.recurso}: una versión FUTURA también es 409: la precondición es igualdad, no «al menos»`, async () => {
        const creado = await caso.crear();
        const antes = await filaDe(caso.tabla, creado.id);
        const res = await guardar(creado.id, { title: `${RUN} adelantado`, expectedVersion: creado.version + 7 });
        expect(res.status).toBe(409);
        expect(((await res.json()) as { error: { details?: unknown } }).error.details).toEqual([
          { reason: "version_mismatch" },
        ]);
        expect(await filaDe(caso.tabla, creado.id)).toEqual(antes);
      });

      /*
       * El OTRO 409 del mismo PATCH: el recurso ya no está en borrador. Hasta
       * el 05-10-2026 llegaba igual que el de versión —mismo `VT_CONFLICT`,
       * `details: []`— y la web los separaba releyendo el recurso. Ahora cada
       * uno dice su motivo en `error.details[0].reason`.
       *
       * El estado se mira ANTES que la versión: con la versión vigente, con una
       * desfasada y sin ninguna, el motivo es `not_draft`. Decir «otra persona
       * guardó» de algo que ya no se puede editar mandaría a recargar y
       * reintentar un guardado que no va a pasar nunca.
       */
      it(`${caso.recurso}: fuera de borrador → 409 con details[0].reason = "not_draft", mande la versión que mande`, async () => {
        const creado = await caso.crear();
        await caso.sacarDeBorrador(creado.id);
        const antes = await filaDe(caso.tabla, creado.id);
        const eventosAntes = await eventos(caso.evento, creado.id);

        for (const precondicion of [{ expectedVersion: antes.version }, { expectedVersion: antes.version + 3 }, {}]) {
          const res = await guardar(creado.id, { title: `${RUN} ya no es borrador`, ...precondicion });
          expect(res.status, JSON.stringify(precondicion)).toBe(409);
          const cuerpo = (await res.json()) as { error: { code: string; message: string; details?: unknown } };
          const { error } = cuerpo;
          expect(error.code).toBe("VT_CONFLICT");
          expect(error.details, JSON.stringify(precondicion)).toEqual([{ reason: "not_draft" }]);
          validarContraContrato("PATCH", `${caso.ruta}/{id}`, 409, cuerpo);
          // Lo que lee la persona: qué pasó, sin nombres internos de entrega ni de estado.
          expect(error.message).toMatch(/borrador/);
          expect(error.message, "un identificador interno en un mensaje de error").not.toMatch(
            /VS-\d|S-\d{3}|draft|submitted|converted|status|_/,
          );
        }
        expect(await filaDe(caso.tabla, creado.id)).toEqual(antes);
        expect(await eventos(caso.evento, creado.id)).toBe(eventosAntes);
      });

      /*
       * LO QUE HOY HACE EL API, afirmado tal cual y no como lo deseable: sin
       * `expectedVersion` no hay precondición y el último que escribe gana. El
       * contrato lo dice («opcional en VS-01»). Volverlo obligatorio rompería a
       * todo cliente que aún no lo manda, y es una decisión del dueño (#316):
       * si se toma, esta prueba se pone en rojo y hay que cambiarla a propósito.
       */
      it(`${caso.recurso}: SIN expectedVersion no hay precondición — el último que escribe gana (hoy)`, async () => {
        const creado = await caso.crear();
        const primera = await guardar(creado.id, { title: `${RUN} de otra persona`, expectedVersion: creado.version });
        expect(primera.status).toBe(200);

        // Quien llega después leyó la versión vieja y no manda ninguna: pisa.
        const res = await guardar(creado.id, { title: `${RUN} el último gana` });
        expect(res.status).toBe(200);
        const guardado = (await res.json()) as { version: number };
        // La versión sube igual, así que quien SÍ la manda sigue enterándose.
        expect(guardado.version).toBe(creado.version + 2);
        expect(await filaDe(caso.tabla, creado.id)).toMatchObject({
          title: `${RUN} el último gana`,
          version: creado.version + 2,
        });
      });

      /*
       * La carrera de verdad, hecha determinista. Comparar la versión al LEER y
       * escribir después sin condición deja una ventana: dos guardados con la
       * misma `expectedVersion` leen la misma fila, los dos pasan la
       * comparación y el segundo pisa al primero con un 200. Aquí «el primero»
       * es una transacción que ya cambió la fila y aún no confirma: el PATCH lee
       * la versión vieja, pasa, y su UPDATE queda esperando el candado de la
       * fila. Al confirmar la otra, el UPDATE sigue. Sin la versión en el WHERE
       * del UPDATE escribía encima (medido el 05-10-2026: 200 y versión + 2).
       */
      it(`${caso.recurso}: dos guardados A LA VEZ con la misma versión — el segundo es 409, no pisa`, async () => {
        const creado = await caso.crear();
        const otro = new Pool({ connectionString: URL_MIGRADOR, max: 1 });
        const c = await otro.connect();
        let confirmado = false;
        try {
          await c.query("BEGIN");
          await c.query("SELECT set_config('vt.organization_id', $1, true)", [ORG_AGRICOLA_LAS_VEGAS]);
          const escrito = await c.query(
            `UPDATE ${caso.tabla} SET title = $2, version = version + 1 WHERE id = $1`,
            [creado.id, `${RUN} confirmado primero`],
          );
          expect(escrito.rowCount, "la transacción rival tiene que escribir la fila").toBe(1);

          // El número de la transacción rival: el UPDATE del API va a esperarla a ELLA.
          const xid = (await c.query<{ xid: string }>("SELECT pg_current_xact_id()::text AS xid")).rows[0]!.xid;

          const enVuelo = guardar(creado.id, { title: `${RUN} pisado en carrera`, expectedVersion: creado.version });
          // Se espera a que el UPDATE del API esté DETENIDO en el candado de la
          // fila: confirmar antes mediría el caso secuencial, que ya está arriba.
          // `pg_locks` y no `pg_stat_activity`: el migrador no ve la consulta
          // de una sesión de otro rol.
          let esperando = 0;
          for (let i = 0; i < 100 && esperando === 0; i += 1) {
            await new Promise((r) => setTimeout(r, 50));
            esperando = (
              await migrador.sinTenant<{ n: number }>(
                `SELECT count(*)::int AS n FROM pg_locks
                  WHERE NOT granted AND locktype = 'transactionid' AND transactionid::text = $1`,
                [xid],
              )
            ).rows[0]!.n;
          }
          expect(esperando, "el PATCH no llegó a esperar el candado: la prueba no midió la carrera").toBe(1);
          await c.query("COMMIT");
          confirmado = true;

          const res = await enVuelo;
          expect(res.status, "el segundo guardado pisó al primero").toBe(409);
          // El 409 que nace en el UPDATE —no en la lectura— lleva el mismo motivo.
          expect(((await res.json()) as { error: { code: string; details?: unknown } }).error).toMatchObject({
            code: "VT_CONFLICT",
            details: [{ reason: "version_mismatch" }],
          });
          expect(await filaDe(caso.tabla, creado.id)).toMatchObject({
            title: `${RUN} confirmado primero`,
            version: creado.version + 1,
          });
        } finally {
          if (!confirmado) await c.query("ROLLBACK").catch(() => undefined);
          c.release();
          await otro.end();
        }
      });
    }

    /*
     * Aplicar una sugerencia de IA TAMBIÉN es un guardado (#316). La ruta
     * `apply-suggestion` escribe con `guardarBorrador`, sin precondición propia,
     * y sube la versión. Quien tenía la ficha abierta desde antes no lo sabe: su
     * PATCH con la versión que leyó tiene que ser 409, o pisaría el texto recién
     * aplicado con lo que tenía en pantalla.
     *
     * La sugerencia se siembra por SQL, como en `origen-del-dato-http.test.ts`:
     * `apply-suggestion` sólo exige que exista, y pedirla al proveedor colgaría
     * esta prueba de algo que no mide.
     */
    it("necesidad: OTRA sesión aplica una sugerencia de IA → el PATCH con la versión leída antes es 409 y no toca ni la fila ni la bitácora", async () => {
      const SUGERIDO = `${RUN} texto que propuso el asistente`;
      const leida = (await crearNecesidad()) as Necesidad & { version: number };
      expect(typeof leida.version).toBe("number");
      await migrador.query(
        `INSERT INTO ai_suggestion (organization_id, need_id, ref, kind, text)
         VALUES ($1, $2, 'sug-316', 'Síntesis del problema', $3)`,
        [ORG_AGRICOLA_LAS_VEGAS, leida.id, SUGERIDO],
      );

      // La otra sesión aplica la sugerencia tal cual.
      const aplicada = await pedir(`/needs/${leida.id}/actions/apply-suggestion`, SID_RODRIGO_OTRA, {
        method: "POST",
        body: JSON.stringify({ suggestionId: "sug-316", disposition: "applied", finalText: SUGERIDO }),
      });
      expect(aplicada.status, await aplicada.clone().text()).toBe(200);
      const trasAplicar = (await aplicada.json()) as { version: number; description: string };
      expect(trasAplicar.description, "el fixture no mide lo que dice: la sugerencia no se escribió").toBe(SUGERIDO);
      expect(trasAplicar.version, "aplicar una sugerencia tiene que subir la versión").toBe(leida.version + 1);

      const fila = async () =>
        (
          await migrador.query(
            `SELECT title, description, version, updated_at::text AS updated_at FROM need WHERE id = $1`,
            [leida.id],
          )
        ).rows[0] as { title: string; description: string; version: number; updated_at: string };
      // TODA la bitácora de la necesidad, no sólo NeedUpdated: un 409 no deja rastro de ningún tipo.
      const bitacora = async () =>
        (
          await migrador.query(
            `SELECT event_type, count(*)::int AS n FROM audit_event WHERE subject_id = $1 GROUP BY 1 ORDER BY 1`,
            [leida.id],
          )
        ).rows as { event_type: string; n: number }[];
      const origenes = async () =>
        (
          await migrador.query(
            `SELECT field, origin FROM field_origin WHERE subject_id = $1 ORDER BY field`,
            [leida.id],
          )
        ).rows;
      const [antes, bitacoraAntes, origenAntes] = [await fila(), await bitacora(), await origenes()];
      expect(antes).toMatchObject({ description: SUGERIDO, version: leida.version + 1 });
      expect(bitacoraAntes.map((e) => e.event_type), "aplicar deja NeedUpdated y SuggestionApplied").toEqual(
        expect.arrayContaining(["NeedUpdated", "SuggestionApplied"]),
      );

      // Quien leyó ANTES guarda lo que tenía en pantalla, con la versión que leyó.
      const res = await pedir(`/needs/${leida.id}`, SID_RODRIGO, {
        method: "PATCH",
        body: JSON.stringify({
          title: `${RUN} pisaría el título`,
          description: "pisaría lo que aplicó la otra sesión",
          expectedVersion: leida.version,
        }),
      });
      expect(res.status, "el guardado desfasado pisó la sugerencia aplicada").toBe(409);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe("VT_CONFLICT");

      expect(await fila(), "la fila cambió con un 409").toEqual(antes);
      expect(await bitacora(), "la bitácora cambió con un 409").toEqual(bitacoraAntes);
      expect(await origenes(), "el origen del campo cambió con un 409").toEqual(origenAntes);

      // Y con la versión VIGENTE sí guarda: el 409 era por la versión, no un cierre de la ficha.
      const bien = await pedir(`/needs/${leida.id}`, SID_RODRIGO, {
        method: "PATCH",
        body: JSON.stringify({ title: `${RUN} tras recargar`, expectedVersion: leida.version + 1 }),
      });
      expect(bien.status).toBe(200);
      expect(await fila()).toMatchObject({ title: `${RUN} tras recargar`, description: SUGERIDO, version: leida.version + 2 });
    });
  });

  /**
   * M03-7 — Disponer de una sugerencia de IA sobre una necesidad que YA NO es
   * borrador (#316, reparo del supervisor).
   *
   * `apply-suggestion` escribe con `guardarBorrador`, así que hereda su 409
   * `not_draft`. Hasta el 05-10-2026 eso estaba anotado y sin medir, y el
   * contrato no declaraba ningún 409 para la operación.
   *
   * Se afirma LO QUE EL API HACE, las dos mitades:
   *
   *  · APLICAR es un guardado: 409 `VT_CONFLICT` con `not_draft`, y no se
   *    escribe nada —ni la fila, ni la bitácora, ni el origen del campo—. La
   *    sugerencia sigue pendiente: el evento de disposición va en la misma
   *    transacción que el guardado y se deshace con él.
   *  · DESCARTAR no es un guardado: no toca la necesidad, sólo deja constancia.
   *    Por eso NO es 409 aunque la necesidad esté convertida: responde 200, la
   *    fila queda idéntica (versión y fecha incluidas) y la bitácora gana un
   *    único `SuggestionDiscarded`.
   *
   * La necesidad sale de borrador por el camino del producto (convertirla), no
   * con un UPDATE: un estado puesto a mano mediría el fixture, no el API.
   */
  describe("M03-7: disponer de una sugerencia de IA sobre una necesidad convertida", () => {
    const RUTA = "/needs/{id}/actions/apply-suggestion";
    const SUGERIDO = `${RUN} texto que propuso el asistente y nadie llegó a aplicar`;

    const convertidaConSugerenciaPendiente = async (ref: string) => {
      const n = (await crearNecesidad({ description: "el texto que citó el desafío" })) as Necesidad & {
        version: number;
      };
      await migrador.query(
        `INSERT INTO ai_suggestion (organization_id, need_id, ref, kind, text)
         VALUES ($1, $2, $3, 'Síntesis del problema', $4)`,
        [ORG_AGRICOLA_LAS_VEGAS, n.id, ref, SUGERIDO],
      );
      const conv = await pedir(`/needs/${n.id}/actions/convert`, SID_RODRIGO, {
        method: "POST",
        body: JSON.stringify({ title: `${RUN} desafio que cierra la necesidad` }),
      });
      expect(conv.status, await conv.clone().text()).toBe(201);
      desafios.push(((await conv.json()) as Desafio).id);
      return n;
    };

    const fila = async (id: string) =>
      (
        await migrador.query(
          `SELECT title, description, territory, status, visibility, version, updated_at::text AS updated_at
             FROM need WHERE id = $1`,
          [id],
        )
      ).rows[0] as { description: string; status: string; version: number; updated_at: string };
    const bitacora = async (id: string) =>
      (
        await migrador.query(
          // `COLLATE "C"`: el mismo orden que el `sort` de JavaScript con el que se compara abajo.
          `SELECT event_type, count(*)::int AS n FROM audit_event WHERE subject_id = $1
            GROUP BY 1 ORDER BY event_type COLLATE "C"`,
          [id],
        )
      ).rows as { event_type: string; n: number }[];
    const origenes = async (id: string) =>
      (await migrador.query(`SELECT field, origin FROM field_origin WHERE subject_id = $1 ORDER BY field`, [id]))
        .rows;
    const guardadas = async (id: string) =>
      (await migrador.query(`SELECT ref, kind, text FROM ai_suggestion WHERE need_id = $1 ORDER BY ref`, [id])).rows;
    /** La disposición que LEE el producto (`GET /needs/{id}/suggestions`), no una columna. */
    const vigentes = async (id: string) => {
      const res = await pedir(`/needs/${id}/suggestions`, SID_RODRIGO);
      expect(res.status, await res.clone().text()).toBe(200);
      return ((await res.json()) as { suggestions: { suggestionId: string; disposition: string | null }[] })
        .suggestions.map((s) => ({ suggestionId: s.suggestionId, disposition: s.disposition }));
    };

    it("APLICAR → 409 VT_CONFLICT con details[0].reason = \"not_draft\"; ni la fila, ni la bitácora, ni el origen cambian y la sugerencia sigue pendiente", async () => {
      const n = await convertidaConSugerenciaPendiente("sug-316-aplicar");
      const [antes, bitacoraAntes, origenAntes, guardadasAntes] = [
        await fila(n.id),
        await bitacora(n.id),
        await origenes(n.id),
        await guardadas(n.id),
      ];
      // El fixture mide lo que dice: convertida, con el texto de la persona y la sugerencia sin disponer.
      expect(antes).toMatchObject({ status: "converted", description: "el texto que citó el desafío" });
      expect(guardadasAntes).toHaveLength(1);
      expect(await vigentes(n.id)).toEqual([{ suggestionId: "sug-316-aplicar", disposition: null }]);

      // Tal cual y con edición: las dos son guardados y las dos se niegan igual.
      for (const [disposition, finalText] of [
        ["applied", SUGERIDO],
        ["applied_edited", `${SUGERIDO}, retocado por la persona`],
      ] as const) {
        const res = await pedir(`/needs/${n.id}/actions/apply-suggestion`, SID_RODRIGO_OTRA, {
          method: "POST",
          body: JSON.stringify({ suggestionId: "sug-316-aplicar", disposition, finalText }),
        });
        expect(res.status, `${disposition}: ${await res.clone().text()}`).toBe(409);
        const cuerpo = (await res.json()) as { error: { code: string; message: string; details?: unknown } };
        expect(cuerpo.error.code).toBe("VT_CONFLICT");
        expect(cuerpo.error.details, disposition).toEqual([{ reason: "not_draft" }]);
        validarContraContrato("POST", RUTA, 409, cuerpo);
        // Qué pasó, sin nombres internos de estado ni de entrega.
        expect(cuerpo.error.message).toMatch(/borrador/);
        expect(cuerpo.error.message, "un identificador interno en un mensaje de error").not.toMatch(
          /VS-\d|S-\d{3}|draft|submitted|converted|status|_/,
        );
      }

      expect(await fila(n.id), "la fila cambió con un 409").toEqual(antes);
      expect(await bitacora(n.id), "la bitácora cambió con un 409").toEqual(bitacoraAntes);
      expect(await origenes(n.id), "el origen del campo cambió con un 409").toEqual(origenAntes);
      expect(await guardadas(n.id), "la sugerencia guardada cambió con un 409").toEqual(guardadasAntes);
      expect(await vigentes(n.id), "un 409 no dispone de la sugerencia").toEqual([
        { suggestionId: "sug-316-aplicar", disposition: null },
      ]);
    });

    it("DESCARTAR → 200: no es un guardado; la fila queda idéntica, la bitácora gana un único SuggestionDiscarded y la sugerencia pasa a descartada", async () => {
      const n = await convertidaConSugerenciaPendiente("sug-316-descartar");
      const [antes, bitacoraAntes, origenAntes, guardadasAntes] = [
        await fila(n.id),
        await bitacora(n.id),
        await origenes(n.id),
        await guardadas(n.id),
      ];
      expect(antes.status).toBe("converted");
      expect(await vigentes(n.id)).toEqual([{ suggestionId: "sug-316-descartar", disposition: null }]);

      const res = await pedir(`/needs/${n.id}/actions/apply-suggestion`, SID_RODRIGO_OTRA, {
        method: "POST",
        // `finalText` va con texto a propósito: si descartar escribiera, se vería.
        body: JSON.stringify({ suggestionId: "sug-316-descartar", disposition: "discarded", finalText: SUGERIDO }),
      });
      expect(res.status, await res.clone().text()).toBe(200);
      const cuerpo = (await res.json()) as { status: string; description: string; version: number };
      validarContraContrato("POST", RUTA, 200, cuerpo);
      expect(cuerpo).toMatchObject({
        status: "converted",
        description: "el texto que citó el desafío",
        version: antes.version,
      });

      // Descartar no escribe en la necesidad: ni texto, ni versión, ni fecha, ni origen.
      expect(await fila(n.id), "descartar escribió en la necesidad").toEqual(antes);
      expect(await origenes(n.id), "descartar cambió el origen de un campo").toEqual(origenAntes);
      expect(await guardadas(n.id)).toEqual(guardadasAntes);
      // Sólo deja constancia: un evento más, y de un solo tipo.
      expect(await bitacora(n.id)).toEqual(
        [...bitacoraAntes, { event_type: "SuggestionDiscarded", n: 1 }].sort((a, b) =>
          a.event_type < b.event_type ? -1 : 1,
        ),
      );
      expect(await vigentes(n.id)).toEqual([{ suggestionId: "sug-316-descartar", disposition: "discarded" }]);
    });
  });
});
