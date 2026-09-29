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

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

const SID_RODRIGO = "c3000000-0000-4000-8000-00000000a003";
const SID_MARIA = "c3000000-0000-4000-8000-00000000a004";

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
      body: JSON.stringify({ title: `${RUN} necesidad`, description: "texto de origen", ...over }),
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
    await svc.registerFixture(SID_MARIA, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
      role: "gestor_institucional",
    });
  });

  afterAll(async () => {
    for (const id of desafios) {
      await migrador.query(`DELETE FROM audit_event WHERE subject_id = $1`, [id]);
      await migrador.query(`DELETE FROM challenge WHERE id = $1`, [id]);
    }
    for (const id of creadas) {
      await migrador.query(`DELETE FROM audit_event WHERE subject_id = $1`, [id]);
      await migrador.query(`DELETE FROM need WHERE id = $1`, [id]);
    }
    await migrador.end();
    await app.close();
    await closePool();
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
});
