/**
 * De dónde salió cada campo — VT-M12-RF-010, por HTTP y contra PostgreSQL.
 *
 * «Distinguir sugerencia de IA de dato validado». Lo que se prueba es la
 * distinción entera, incluido el caso del medio, que es el que la hace honesta:
 *
 *   · lo que escribe una persona          -> manual
 *   · lo que propone la IA y se aplica     -> ia
 *   · lo que propone la IA y se edita      -> ia_editado
 *   · lo que se descarta                   -> no cambia nada, tampoco el origen
 *   · y editar a mano lo que vino de la IA -> vuelve a manual
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { AppModule } from "./app.module";
import {
  RODRIGO_VT_IDENTITY,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  ORG_AGRICOLA_LAS_VEGAS,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID = "05100000-0000-4000-8000-000000000a01";
const MARCA = `origen-${Date.now().toString(36)}`;

interface Necesidad {
  id: string;
  description: string;
  fieldOrigins?: Record<string, string>;
}

describe("VT-M12-RF-010 · sugerencia de IA frente a dato validado", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;

  const pedir = (ruta: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: { cookie: `vt_sid=${SID}`, "content-type": "application/json", ...(init.headers ?? {}) },
    });

  const crear = async (over: Record<string, unknown> = {}) => {
    const res = await pedir("/needs", {
      method: "POST",
      body: JSON.stringify({ communeCut: "16301", sectorCode: "salud", title: `${MARCA} necesidad`, description: "escrita a mano", ...over }),
    });
    expect(res.status, await res.clone().text()).toBe(201);
    return (await res.json()) as Necesidad;
  };

  const origenes = async (id: string) => {
    const res = await pedir(`/needs/${id}`);
    expect(res.status).toBe(200);
    return ((await res.json()) as Necesidad).fieldOrigins ?? {};
  };

  /*
   * Siembra la sugerencia que la IA habria propuesto.
   *
   * Desde el 13-09-2026 `apply-suggestion` NO acepta un `suggestionId` que no
   * exista: busca en `ai_suggestion` lo que el modelo propuso para comparar el
   * texto final con el original y DEDUCIR la disposicion. Antes se creia lo que
   * dijera el cliente, y por eso estas pruebas podian aplicar «sug-1» sin que
   * nadie hubiera pedido asistencia nunca.
   *
   * Se siembra por SQL y no llamando a `structure-with-ai` a proposito: esta
   * prueba mide el origen del dato, no el proveedor de IA, y colgarla de una
   * llamada a Gemini la haria fallar por motivos que no tienen nada que ver con
   * lo que comprueba.
   */
  const sembrarSugerencia = async (needId: string, texto: string) => {
    await migrador.query(
      `INSERT INTO ai_suggestion (organization_id, need_id, ref, kind, text)
       VALUES ($1, $2, 'sug-1', 'Síntesis del problema', $3)
       ON CONFLICT (need_id, ref) DO UPDATE SET text = EXCLUDED.text`,
      [ORG_AGRICOLA_LAS_VEGAS, needId, texto],
    );
  };

  /**
   * `disposition` se sigue mandando porque el contrato lo admite, pero para
   * `applied` y `applied_edited` el servidor lo IGNORA y mide. Lo que decide el
   * resultado es si `finalText` coincide con lo sembrado.
   */
  const aplicar = (id: string, disposition: string, finalText: string) =>
    pedir(`/needs/${id}/actions/apply-suggestion`, {
      method: "POST",
      body: JSON.stringify({ suggestionId: "sug-1", disposition, finalText }),
    });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    migrador = migradorConTenant(ORG_AGRICOLA_LAS_VEGAS, URL_MIGRADOR);

    const svc = app.get(SessionService);
    // #333 (0085): la sesión de esta prueba es la de Rodrigo en Agrícola Las Vegas,
    // una EMPRESA. Hasta el 07-10-2026 era la membresía de María como representante
    // empresarial en la UnACh —una universidad—, que ya no registra necesidades.
    await svc.registerFixture(SID, {
      identityId: RODRIGO_VT_IDENTITY,
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });
  });

  afterAll(async () => {
    await migrador.query(
      `DELETE FROM field_origin WHERE subject_id IN (SELECT id FROM need WHERE title LIKE $1)`,
      [`${MARCA}%`],
    );
    await migrador.query(`DELETE FROM need WHERE title LIKE $1`, [`${MARCA}%`]);
    await migrador.query(
      `DELETE FROM audit_event WHERE organization_id = $1 AND subject_type = 'need'
          AND subject_id NOT IN (SELECT id FROM need)`,
      [ORG_AGRICOLA_LAS_VEGAS],
    );
    await migrador.end();
    await app.close();
    await closePool();
  });

  it("lo que escribe una persona queda como «manual»", async () => {
    const n = await crear({ territory: "Ñuble" });
    expect(await origenes(n.id)).toEqual({
      title: "manual",
      description: "manual",
      territory: "manual",
    });
  });

  it("un campo que no se mandó no se marca: ausente no es vacío", async () => {
    // Guardado progresivo (S-005): mandar sólo el título no dice nada del resto.
    const res = await pedir("/needs", {
      method: "POST",
      body: JSON.stringify({ communeCut: "16301", sectorCode: "salud", title: `${MARCA} sólo título` }),
    });
    const n = (await res.json()) as Necesidad;

    const marcas = await origenes(n.id);
    expect(marcas.title).toBe("manual");
    expect(marcas.description).toBeUndefined();
    expect(marcas.territory).toBeUndefined();
  });

  it("aplicar una sugerencia tal cual deja «ia»", async () => {
    const n = await crear();
    await sembrarSugerencia(n.id, "lo que propuso la maquina");
    // Texto IDENTICO a lo sembrado: el servidor mide «sin editar».
    expect((await aplicar(n.id, "applied", "lo que propuso la maquina")).status).toBe(200);
    expect((await origenes(n.id)).description).toBe("ia");
  });

  it("aplicarla con cambios deja «ia_editado», que es el caso honesto", async () => {
    const n = await crear();
    await sembrarSugerencia(n.id, "lo que propuso la maquina");
    // Texto DISTINTO de lo sembrado: el servidor mide «con edicion» aunque el
    // cliente no dijera nada.
    expect((await aplicar(n.id, "applied_edited", "lo que propuso, reescrito")).status).toBe(200);
    // Sin este tercer valor, un texto que la máquina propuso y una persona
    // reescribió entero tendría que contarse como una de las otras dos, y las
    // dos serían mentira.
    expect((await origenes(n.id)).description).toBe("ia_editado");
  });

  it("descartarla no cambia el dato, así que tampoco su origen", async () => {
    const n = await crear();
    await sembrarSugerencia(n.id, "lo que propuso la maquina");
    expect((await aplicar(n.id, "discarded", "esto no se guarda")).status).toBe(200);
    expect((await origenes(n.id)).description).toBe("manual");
  });

  it("y editar a mano lo que vino de la IA lo devuelve a «manual»", async () => {
    const n = await crear();
    await sembrarSugerencia(n.id, "lo que propuso la maquina");
    await aplicar(n.id, "applied", "lo que propuso la maquina");
    expect((await origenes(n.id)).description).toBe("ia");

    const res = await pedir(`/needs/${n.id}`, {
      method: "PATCH",
      body: JSON.stringify({ description: "lo reescribo yo entero" }),
    });
    expect(res.status, await res.clone().text()).toBe(200);

    // Quien lo reescribe se hace responsable de lo que queda.
    expect((await origenes(n.id)).description).toBe("manual");
  });

  it("el origen es del tenant: la tabla lleva RLS como las demás", async () => {
    const n = await crear();
    const ajenas = await migrador.sinTenant(
      `SELECT count(*)::text AS n FROM field_origin WHERE subject_id = $1`,
      [n.id],
    );
    // Sin tenant puesto, FORCE RLS no deja ver ni las propias: si esto devolviera
    // filas, la política no estaría aplicándose.
    expect((ajenas.rows[0] as { n: string }).n).toBe("0");
  });

  /*
   * La tercera categoría de VT-DAT-002 — medida el 07-09-2026.
   *
   * VT-DAT-002 pide distinguir datos «declarados, CALCULADOS y sugeridos por
   * IA», y el vocabulario de `field_origin` sólo tiene dos de los tres:
   * 'manual', 'ia' e 'ia_editado' cubren declarado y sugerido. Una revisión
   * adversarial lo señaló, y la respuesta NO es añadir un valor 'calculado' al
   * CHECK: sería un valor que nadie escribe nunca.
   *
   * El motivo es que un dato calculado en este sistema no puede declararse, y no
   * por convención: hay cuatro columnas `GENERATED ALWAYS AS ... STORED`
   * —`challenge.matchable`, `match_candidate.invitable`,
   * `internship_application.assignable`, `training_gap.clusterable`— y
   * PostgreSQL rechaza escribirlas, por INSERT y por UPDATE. La distinción que
   * el requisito pide está impuesta por el motor de la forma más fuerte que
   * existe: el valor declarado no cabe.
   *
   * Lo que sigue lo mide en vez de afirmarlo, porque la frase «PostgreSQL no
   * deja» es exactamente el tipo de cosa que este repositorio ya se creyó cuatro
   * veces sin comprobarla. Y las dos mitades hacen falta: en PostgreSQL el
   * INSERT y el UPDATE de una columna generada dan errores DISTINTOS, así que
   * probar uno no dice nada del otro.
   */
  it("un dato calculado no se puede declarar: lo impide el motor, no un acuerdo", async () => {
    const insertar = migrador.query(
      `INSERT INTO challenge (organization_id, created_by, title, objective, scope, status, matchable)
       VALUES ($1, $2, $3, 'objetivo', 'alcance', 'draft', true)`,
      [ORG_AGRICOLA_LAS_VEGAS, RODRIGO_VT_IDENTITY, `${MARCA} calculado`],
    );
    await expect(insertar).rejects.toThrow(/generated column|non-DEFAULT/i);

    const actualizar = migrador.query(
      `UPDATE challenge SET matchable = true WHERE title = $1`,
      [`${MARCA} inexistente`],
    );
    await expect(actualizar).rejects.toThrow(/generated column|only be updated to DEFAULT/i);
  });
});
