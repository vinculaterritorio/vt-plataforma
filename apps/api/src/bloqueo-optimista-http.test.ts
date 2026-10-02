/**
 * Bloqueo optimista (B-06) de punta a punta, por HTTP y con PostgreSQL real — #316.
 *
 * El concilio del 01-10-2026 lo dijo así: «`Need` y `Challenge` no tienen
 * `version` y nadie envía `expectedVersion`: el guardado es "el último que
 * escribe gana"». El API tenía la comparación escrita desde el 08-09 y ninguna
 * prueba la ejercía: ni una sola petición de la suite mandaba el campo.
 *
 * Lo que se mide aquí, sobre una necesidad y sobre un desafío:
 *
 *  1. La lectura TRAE `version`: sin ella el cliente no tiene qué mandar.
 *  2. Dos lecturas de la misma versión. Guarda la primera y pasa. La segunda,
 *     con la versión que leyó, recibe 409 y NO pisa lo que guardó la primera.
 *  3. El 409 se puede distinguir del otro 409 de la misma ruta («ya no está en
 *     borrador»): lleva `details[0].field = "expectedVersion"`. Sin eso la
 *     pantalla no sabe cuál de los dos tiene delante.
 *  4. La carrera. Varias peticiones SIMULTÁNEAS con la misma versión: pasa
 *     exactamente una. Con la comparación hecha sólo antes del UPDATE pasaban
 *     varias, porque todas leían la misma fila antes de que ninguna escribiera.
 *  5. Un `expectedVersion` que no es un entero es 400, no «la cambió otro».
 *  6. Las otras dos escrituras que el contrato o el producto dejaban fuera:
 *     aplicar una sugerencia (reemplaza un campo entero) y convertir (cuyo
 *     cuerpo declaraba `expectedVersion` y el API lo ignoraba).
 *
 * Y una medida que no es un control, sino el límite de lo que hay: los actos
 * del ciclo del desafío (enviar, revisar, cerrar…) ni miran `expectedVersion`
 * ni suben `version`. Queda escrito abajo para que no se suponga lo contrario.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import {
  RODRIGO_VT_IDENTITY,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  ORG_AGRICOLA_LAS_VEGAS,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID = "c3160000-0000-4000-8000-00000000a001";
const MARCA = `b06-${Date.now().toString(36)}`;
/** Cuántas peticiones compiten en la carrera. */
const SIMULTANEAS = 8;

interface Necesidad {
  id: string;
  title: string;
  description: string;
  status: string;
  version: number;
}
interface Desafio {
  id: string;
  title: string;
  objective: string | null;
  status: string;
  version: number;
}
interface Envelope {
  error?: { code?: string; message?: string; details?: Array<Record<string, unknown>> };
}

describe("bloqueo optimista por HTTP (#316)", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;

  const necesidades: string[] = [];
  const desafios: string[] = [];

  const pedir = (ruta: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: { cookie: `vt_sid=${SID}`, "content-type": "application/json", ...(init.headers ?? {}) },
    });
  const enviar = (metodo: string, ruta: string, cuerpo: unknown) =>
    pedir(ruta, { method: metodo, body: JSON.stringify(cuerpo) });

  const crearNecesidad = async (sufijo: string): Promise<Necesidad> => {
    const res = await enviar("POST", "/needs", {
      title: `${MARCA} ${sufijo}`,
      description: "texto de origen",
    });
    expect(res.status, "el fixture tiene que poder crear su necesidad").toBe(201);
    const n = (await res.json()) as Necesidad;
    necesidades.push(n.id);
    return n;
  };
  const leerNecesidad = async (id: string) => (await (await pedir(`/needs/${id}`)).json()) as Necesidad;

  const crearDesafio = async (sufijo: string): Promise<Desafio> => {
    const res = await enviar("POST", "/challenges", {
      title: `${MARCA} ${sufijo}`,
      objective: "objetivo de origen",
      scope: "alcance de origen",
    });
    expect(res.status, "el fixture tiene que poder crear su desafío").toBe(201);
    const d = (await res.json()) as Desafio;
    desafios.push(d.id);
    return d;
  };
  const leerDesafio = async (id: string) => (await (await pedir(`/challenges/${id}`)).json()) as Desafio;

  /** El 409 de una versión vieja: código, campo y un mensaje que se puede leer. */
  const esperarConflictoDeVersion = async (res: Response) => {
    expect(res.status).toBe(409);
    const cuerpo = (await res.json()) as Envelope;
    expect(cuerpo.error?.code).toBe("VT_CONFLICT");
    expect(cuerpo.error?.details).toEqual([{ field: "expectedVersion" }]);
    // Qué pasó y qué hacer, sin nombres internos.
    expect(cuerpo.error?.message).toMatch(/Otra persona cambió/);
    expect(cuerpo.error?.message).toMatch(/[Vv]uelve a cargar/);
    expect(cuerpo.error?.message).not.toMatch(/expectedVersion|version\b|SQL|UPDATE/);
  };

  beforeAll(async () => {
    migrador = migradorConTenant(ORG_AGRICOLA_LAS_VEGAS, URL_MIGRADOR);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;
    await app.get(SessionService).registerFixture(SID, {
      identityId: RODRIGO_VT_IDENTITY,
      displayName: "Rodrigo Pérez",
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });
  });

  afterAll(async () => {
    // Los desafíos nacidos de una conversión no están en `desafios`: se buscan.
    const nacidos = await migrador.query<{ id: string }>(
      `SELECT id FROM challenge WHERE need_id = ANY($1::uuid[])`,
      [necesidades],
    );
    for (const id of [...desafios, ...nacidos.rows.map((f) => f.id)]) {
      await migrador.query(`DELETE FROM audit_event WHERE subject_id = $1`, [id]);
      await migrador.query(`DELETE FROM challenge WHERE id = $1`, [id]);
    }
    for (const id of necesidades) {
      await migrador.query(`DELETE FROM audit_event WHERE subject_id = $1`, [id]);
      await migrador.query(`DELETE FROM field_origin WHERE subject_id = $1`, [id]);
      await migrador.query(`DELETE FROM ai_suggestion WHERE need_id = $1`, [id]);
      await migrador.query(`DELETE FROM need WHERE id = $1`, [id]);
    }
    await migrador.end();
    await app.close();
    await closePool();
  });

  // ------------------------------------------------------------- la necesidad
  describe("necesidad · PATCH /needs/{id}", () => {
    it("la lectura trae `version`, y cada guardado la sube en uno", async () => {
      const creada = await crearNecesidad("lectura");
      expect(Number.isInteger(creada.version)).toBe(true);
      const leida = await leerNecesidad(creada.id);
      expect(leida.version).toBe(creada.version);

      const res = await enviar("PATCH", `/needs/${creada.id}`, {
        description: "primer guardado",
        expectedVersion: leida.version,
      });
      expect(res.status).toBe(200);
      expect(((await res.json()) as Necesidad).version).toBe(leida.version + 1);
    });

    it("dos lecturas: la primera guarda; la segunda, con la versión vieja, recibe 409 y no pisa", async () => {
      const creada = await crearNecesidad("dos lecturas");
      const lecturaA = await leerNecesidad(creada.id);
      const lecturaB = await leerNecesidad(creada.id);
      expect(lecturaB.version).toBe(lecturaA.version);

      const guardaA = await enviar("PATCH", `/needs/${creada.id}`, {
        description: "lo que escribió A",
        expectedVersion: lecturaA.version,
      });
      expect(guardaA.status).toBe(200);

      const guardaB = await enviar("PATCH", `/needs/${creada.id}`, {
        title: `${MARCA} título de B`,
        description: "lo que escribió B",
        expectedVersion: lecturaB.version,
      });
      await esperarConflictoDeVersion(guardaB);

      // Nada de B llegó a la fila: ni la descripción ni el título.
      const despues = await leerNecesidad(creada.id);
      expect(despues.description).toBe("lo que escribió A");
      expect(despues.title).toBe(creada.title);
      expect(despues.version).toBe(lecturaA.version + 1);

      // B vuelve a leer y, con la versión nueva, sí guarda.
      const reintento = await enviar("PATCH", `/needs/${creada.id}`, {
        description: "lo que escribió B",
        expectedVersion: despues.version,
      });
      expect(reintento.status).toBe(200);
      expect((await leerNecesidad(creada.id)).description).toBe("lo que escribió B");
    });

    it(`${SIMULTANEAS} guardados simultáneos con la misma versión: pasa exactamente uno`, async () => {
      const creada = await crearNecesidad("carrera");
      const respuestas = await Promise.all(
        Array.from({ length: SIMULTANEAS }, (_, i) =>
          enviar("PATCH", `/needs/${creada.id}`, {
            description: `escritor ${i}`,
            expectedVersion: creada.version,
          }),
        ),
      );
      const estados = respuestas.map((r) => r.status).sort();
      expect(estados.filter((s) => s === 200), `estados: ${estados.join(",")}`).toHaveLength(1);
      expect(estados.filter((s) => s === 409)).toHaveLength(SIMULTANEAS - 1);
      for (const r of respuestas.filter((x) => x.status === 409)) await esperarConflictoDeVersion(r);

      // Una sola escritura: la versión subió una vez y el texto es el de quien pasó.
      const ganador = respuestas.findIndex((r) => r.status === 200);
      const despues = await leerNecesidad(creada.id);
      expect(despues.version).toBe(creada.version + 1);
      expect(despues.description).toBe(`escritor ${ganador}`);
    });

    it("sin `expectedVersion` sigue guardando: la precondición es opcional", async () => {
      const creada = await crearNecesidad("opcional");
      await enviar("PATCH", `/needs/${creada.id}`, { description: "uno" });
      const res = await enviar("PATCH", `/needs/${creada.id}`, { description: "dos" });
      expect(res.status).toBe(200);
      expect(((await res.json()) as Necesidad).version).toBe(creada.version + 2);
    });

    it.each([
      ["texto", "0"],
      ["decimal", 1.5],
      ["negativo", -1],
      ["null", null],
    ])("`expectedVersion` %s es 400, no un conflicto, y no guarda", async (_nombre, valor) => {
      const creada = await crearNecesidad("forma");
      const res = await enviar("PATCH", `/needs/${creada.id}`, {
        description: "no debe llegar",
        expectedVersion: valor,
      });
      expect(res.status).toBe(400);
      const cuerpo = (await res.json()) as Envelope;
      expect(cuerpo.error?.code).toBe("VT_VALIDATION_FAILED");
      expect(cuerpo.error?.details).toEqual([{ field: "expectedVersion" }]);
      const despues = await leerNecesidad(creada.id);
      expect(despues.description).toBe("texto de origen");
      expect(despues.version).toBe(creada.version);
    });
  });

  describe("necesidad · aplicar una sugerencia", () => {
    const sembrar = (needId: string, texto: string) =>
      migrador.query(
        `INSERT INTO ai_suggestion (organization_id, need_id, ref, kind, text)
         VALUES ($1, $2, 'sug-1', 'Síntesis del problema', $3)
         ON CONFLICT (need_id, ref) DO UPDATE SET text = EXCLUDED.text`,
        [ORG_AGRICOLA_LAS_VEGAS, needId, texto],
      );
    const aplicar = (id: string, cuerpo: Record<string, unknown>) =>
      enviar("POST", `/needs/${id}/actions/apply-suggestion`, {
        suggestionId: "sug-1",
        finalText: "redacción propuesta",
        disposition: "applied",
        ...cuerpo,
      });

    it("con la versión vieja recibe 409 y no reemplaza lo que otra persona guardó", async () => {
      const creada = await crearNecesidad("sugerencia vieja");
      await sembrar(creada.id, "redacción propuesta");
      const otra = await enviar("PATCH", `/needs/${creada.id}`, { description: "lo que guardó otra persona" });
      expect(otra.status).toBe(200);

      await esperarConflictoDeVersion(await aplicar(creada.id, { expectedVersion: creada.version }));
      const despues = await leerNecesidad(creada.id);
      expect(despues.description).toBe("lo que guardó otra persona");
      expect(despues.version).toBe(creada.version + 1);
    });

    it("con la versión vigente aplica, y devuelve la versión nueva para el siguiente guardado", async () => {
      const creada = await crearNecesidad("sugerencia vigente");
      await sembrar(creada.id, "redacción propuesta");
      const res = await aplicar(creada.id, { expectedVersion: creada.version });
      expect(res.status).toBe(200);
      const aplicada = (await res.json()) as Necesidad;
      expect(aplicada.description).toBe("redacción propuesta");
      expect(aplicada.version).toBe(creada.version + 1);
    });

    it("descartar no escribe la necesidad: no mira la versión ni la sube", async () => {
      const creada = await crearNecesidad("sugerencia descartada");
      await sembrar(creada.id, "redacción propuesta");
      const res = await aplicar(creada.id, { disposition: "discarded", expectedVersion: creada.version + 7 });
      expect(res.status).toBe(200);
      expect((await leerNecesidad(creada.id)).version).toBe(creada.version);
    });
  });

  describe("necesidad · convertir en desafío", () => {
    it("con la versión vieja recibe 409: ni nace el desafío ni la necesidad queda convertida", async () => {
      const creada = await crearNecesidad("convertir vieja");
      await enviar("PATCH", `/needs/${creada.id}`, { description: "cambiada después de la lectura" });

      const res = await enviar("POST", `/needs/${creada.id}/actions/convert`, {
        title: `${MARCA} desafío que no debe nacer`,
        expectedVersion: creada.version,
      });
      await esperarConflictoDeVersion(res);
      expect((await leerNecesidad(creada.id)).status).toBe("draft");
      const nacidos = await migrador.query(`SELECT 1 FROM challenge WHERE need_id = $1`, [creada.id]);
      expect(nacidos.rowCount).toBe(0);
    });

    it("con la versión vigente convierte", async () => {
      const creada = await crearNecesidad("convertir vigente");
      const res = await enviar("POST", `/needs/${creada.id}/actions/convert`, {
        title: `${MARCA} desafío convertido`,
        expectedVersion: creada.version,
      });
      expect(res.status).toBe(201);
      expect((await leerNecesidad(creada.id)).status).toBe("converted");
    });

    it("el otro 409 de la ruta se distingue: una necesidad convertida no trae el campo", async () => {
      const creada = await crearNecesidad("ya convertida");
      const convertir = await enviar("POST", `/needs/${creada.id}/actions/convert`, {});
      expect(convertir.status).toBe(201);
      const actual = await leerNecesidad(creada.id);

      // Con la versión correcta: no es un conflicto de versión, es que ya no se edita.
      const res = await enviar("PATCH", `/needs/${creada.id}`, {
        description: "tarde",
        expectedVersion: actual.version,
      });
      expect(res.status).toBe(409);
      const cuerpo = (await res.json()) as Envelope;
      expect(cuerpo.error?.code).toBe("VT_CONFLICT");
      expect(cuerpo.error?.details ?? []).toEqual([]);
    });
  });

  // ---------------------------------------------------------------- el desafío
  describe("desafío · PATCH /challenges/{id}", () => {
    it("la lectura trae `version`, y cada guardado la sube en uno", async () => {
      const creado = await crearDesafio("lectura");
      expect(Number.isInteger(creado.version)).toBe(true);
      const leido = await leerDesafio(creado.id);
      expect(leido.version).toBe(creado.version);
      const res = await enviar("PATCH", `/challenges/${creado.id}`, {
        objective: "primer guardado",
        expectedVersion: leido.version,
      });
      expect(res.status).toBe(200);
      expect(((await res.json()) as Desafio).version).toBe(leido.version + 1);
    });

    it("dos lecturas: la primera guarda; la segunda, con la versión vieja, recibe 409 y no pisa", async () => {
      const creado = await crearDesafio("dos lecturas");
      const lecturaA = await leerDesafio(creado.id);
      const lecturaB = await leerDesafio(creado.id);

      const guardaA = await enviar("PATCH", `/challenges/${creado.id}`, {
        objective: "lo que escribió A",
        expectedVersion: lecturaA.version,
      });
      expect(guardaA.status).toBe(200);

      const guardaB = await enviar("PATCH", `/challenges/${creado.id}`, {
        title: `${MARCA} título de B`,
        objective: "lo que escribió B",
        expectedVersion: lecturaB.version,
      });
      await esperarConflictoDeVersion(guardaB);

      const despues = await leerDesafio(creado.id);
      expect(despues.objective).toBe("lo que escribió A");
      expect(despues.title).toBe(creado.title);
      expect(despues.version).toBe(lecturaA.version + 1);

      const reintento = await enviar("PATCH", `/challenges/${creado.id}`, {
        objective: "lo que escribió B",
        expectedVersion: despues.version,
      });
      expect(reintento.status).toBe(200);
      expect((await leerDesafio(creado.id)).objective).toBe("lo que escribió B");
    });

    it(`${SIMULTANEAS} guardados simultáneos con la misma versión: pasa exactamente uno`, async () => {
      const creado = await crearDesafio("carrera");
      const respuestas = await Promise.all(
        Array.from({ length: SIMULTANEAS }, (_, i) =>
          enviar("PATCH", `/challenges/${creado.id}`, {
            objective: `escritor ${i}`,
            expectedVersion: creado.version,
          }),
        ),
      );
      const estados = respuestas.map((r) => r.status).sort();
      expect(estados.filter((s) => s === 200), `estados: ${estados.join(",")}`).toHaveLength(1);
      expect(estados.filter((s) => s === 409)).toHaveLength(SIMULTANEAS - 1);
      const ganador = respuestas.findIndex((r) => r.status === 200);
      const despues = await leerDesafio(creado.id);
      expect(despues.version).toBe(creado.version + 1);
      expect(despues.objective).toBe(`escritor ${ganador}`);
    });

    it("`expectedVersion` que no es un entero es 400 y no guarda", async () => {
      const creado = await crearDesafio("forma");
      const res = await enviar("PATCH", `/challenges/${creado.id}`, {
        objective: "no debe llegar",
        expectedVersion: "0",
      });
      expect(res.status).toBe(400);
      const cuerpo = (await res.json()) as Envelope;
      expect(cuerpo.error?.code).toBe("VT_VALIDATION_FAILED");
      expect(cuerpo.error?.details).toEqual([{ field: "expectedVersion" }]);
      expect((await leerDesafio(creado.id)).objective).toBe("objetivo de origen");
    });

    it("el otro 409 de la ruta se distingue: fuera de borrador no trae el campo", async () => {
      const creado = await crearDesafio("enviado");
      const envio = await enviar("POST", `/challenges/${creado.id}/actions/submit`, {});
      expect(envio.status).toBe(200);
      const actual = await leerDesafio(creado.id);
      const res = await enviar("PATCH", `/challenges/${creado.id}`, {
        objective: "tarde",
        expectedVersion: actual.version,
      });
      expect(res.status).toBe(409);
      const cuerpo = (await res.json()) as Envelope;
      expect(cuerpo.error?.code).toBe("VT_CONFLICT");
      expect(cuerpo.error?.details ?? []).toEqual([]);
    });

    /*
     * No es un control: es el límite MEDIDO de lo que el API ofrece hoy. Los
     * actos del ciclo deciden sobre el estado, que el motor ya protege (un
     * segundo «enviar» es 409 por la transición); no comparan `expectedVersion`
     * ni suben `version`. Si algún día lo hacen, esta prueba cambia con ellos.
     */
    it("medido: enviar a revisión no mira `expectedVersion` ni sube `version`", async () => {
      const creado = await crearDesafio("ciclo");
      const envio = await enviar("POST", `/challenges/${creado.id}/actions/submit`, {
        expectedVersion: creado.version + 41,
      });
      expect(envio.status).toBe(200);
      expect(((await envio.json()) as Desafio).version).toBe(creado.version);
    });
  });
});
