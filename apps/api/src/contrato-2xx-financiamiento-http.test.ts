/**
 * Tres operaciones de financiamiento que ninguna suite llamaba con éxito (#312).
 *
 * `financiamiento-http.test.ts` da de alta fuente, instrumento y convocatoria y
 * edita la convocatoria; editar la FUENTE y el INSTRUMENTO sólo se probaba por
 * el lado que deniega (403), y quitar una parte de una postulación no se
 * llamaba nunca. El contrato podía decir cualquier cosa de esas tres
 * respuestas sin que la puerta lo notara.
 *
 * El catálogo es común a todas las organizaciones y lo mantiene
 * `gestor_regional`: María lo es en la Secretaría Técnica de Ñuble y NO en
 * UnACh, así que aquí hay dos sesiones de la misma persona, igual que en la
 * suite del módulo.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { escucharEnLoopback } from "./pruebas/escuchar";
import { exigir2xxConFilas } from "./pruebas/contrato-2xx";
import {
  MARIA_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_MARIA_ST_NUBLE,
  ORG_UNACH,
  ORG_ST_NUBLE,
  ORG_AGRICOLA_LAS_VEGAS,
} from "./mocks/mock-corpus";

const SID_UNACH = "5f000000-0000-4000-8000-000000312b01";
const SID_ST_NUBLE = "5f000000-0000-4000-8000-000000312b02";
const MARCA = `C2XX-${Date.now().toString(36)}`;

/** Un día desplazado desde hoy, con la aritmética y el formato en UTC. */
const enDias = (n: number) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
/**
 * Anteayer: `verifiedOn` no puede ser futuro, y el servidor compara con SU
 * `CURRENT_DATE`. Con «hoy en UTC» la prueba fallaría cada noche entre las
 * 21:00 y las 24:00 de Chile, cuando UTC ya está en el día siguiente.
 */
const VERIFICADO = enDias(-2);

interface Fuente {
  id: string;
  name: string;
  kind: string;
  verifiedOn: string | null;
}
interface Instrumento {
  id: string;
  sourceId: string;
  name: string;
  description: string | null;
}

describe("#312 · contrato: 2xx en la edición del catálogo de financiamiento y en quitar una parte", () => {
  let app: INestApplication;
  let baseUrl: string;
  // La postulación es de UnACh y lleva RLS; el catálogo (fuente, instrumento,
  // convocatoria) no tiene organización ni RLS y se limpia sin inquilino.
  let migrador: MigradorConTenant;
  let fuente = "";
  let instrumento = "";
  let convocatoria = "";
  let postulacion = "";

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: {
        cookie: `vt_sid=${sid}`,
        "content-type": "application/json",
        ...(init.headers ?? {}),
      },
    });
  const alta = async (ruta: string, sid: string, cuerpo: unknown): Promise<string> => {
    const res = await pedir(ruta, sid, { method: "POST", body: JSON.stringify(cuerpo) });
    expect(res.status, `POST ${ruta}: ${await res.clone().text()}`).toBe(201);
    return ((await res.json()) as { id: string }).id;
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    baseUrl = await escucharEnLoopback(app);

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_UNACH, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
    });
    await svc.registerFixture(SID_ST_NUBLE, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_ST_NUBLE,
      membershipId: MEMBERSHIP_MARIA_ST_NUBLE,
    });
    migrador = migradorConTenant(ORG_UNACH);

    // Todo por el API, que es lo que se mide: quien mantiene el catálogo da de
    // alta, y una organización consumidora postula.
    fuente = await alta("/funding/sources", SID_ST_NUBLE, {
      name: `${MARCA} fuente`,
      kind: "estado",
      officialUrl: "https://www.example.org/fuente",
      verifiedOn: VERIFICADO,
    });
    instrumento = await alta(`/funding/sources/${fuente}/instruments`, SID_ST_NUBLE, {
      name: `${MARCA} instrumento`,
      officialUrl: "https://www.example.org/instrumento",
      verifiedOn: VERIFICADO,
    });
    convocatoria = await alta(`/funding/instruments/${instrumento}/calls`, SID_ST_NUBLE, {
      name: `${MARCA} convocatoria`,
      opensOn: enDias(-10),
      closesOn: enDias(30),
      officialUrl: "https://www.example.org/convocatoria",
      verifiedOn: VERIFICADO,
    });
    postulacion = await alta(`/funding/calls/${convocatoria}/applications`, SID_UNACH, {
      title: `${MARCA} postulación`,
    });
  });

  afterAll(async () => {
    try {
      // De hijo a padre. Las partes caen por CASCADE con la postulación.
      const p = await migrador.query(`DELETE FROM funding_application WHERE id = $1`, [postulacion]);
      const c = await migrador.sinTenant(`DELETE FROM funding_call WHERE id = $1`, [convocatoria]);
      const i = await migrador.sinTenant(`DELETE FROM funding_instrument WHERE id = $1`, [
        instrumento,
      ]);
      const f = await migrador.sinTenant(`DELETE FROM funding_source WHERE id = $1`, [fuente]);
      expect(
        [p.rowCount, c.rowCount, i.rowCount, f.rowCount],
        "la limpieza tiene que alcanzar la postulación, la convocatoria, el instrumento y la fuente",
      ).toEqual([1, 1, 1, 1]);
    } finally {
      await migrador.end();
      await app.close();
      await closePool();
    }
  });

  it("editar una fuente conserva lo que no se envía y devuelve la fuente", async () => {
    const editada = await exigir2xxConFilas<Fuente>(
      "PATCH",
      "/funding/sources/{id}",
      await pedir(`/funding/sources/${fuente}`, SID_ST_NUBLE, {
        method: "PATCH",
        body: JSON.stringify({ kind: "regional" }),
      }),
      200,
    );
    expect(editada.id).toBe(fuente);
    expect(editada.kind).toBe("regional");
    expect(editada.name, "el nombre no se envió: se conserva").toBe(`${MARCA} fuente`);
    expect(editada.verifiedOn, "sin verifiedOn nuevo, queda la verificación anterior").toBe(
      VERIFICADO,
    );
  });

  it("editar un instrumento devuelve el instrumento con su descripción nueva", async () => {
    const editado = await exigir2xxConFilas<Instrumento>(
      "PATCH",
      "/funding/instruments/{id}",
      await pedir(`/funding/instruments/${instrumento}`, SID_ST_NUBLE, {
        method: "PATCH",
        body: JSON.stringify({ description: "Cofinancia la contratación de servicios de I+D." }),
      }),
      200,
    );
    expect(editado.id).toBe(instrumento);
    expect(editado.sourceId).toBe(fuente);
    expect(editado.description).toBe("Cofinancia la contratación de servicios de I+D.");
    expect(editado.name).toBe(`${MARCA} instrumento`);
  });

  it("quitar una parte de una postulación responde 204 y la parte deja de estar", async () => {
    const sumar = await pedir(`/funding/applications/${postulacion}/parties`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ organizationId: ORG_AGRICOLA_LAS_VEGAS, role: "asesor" }),
    });
    expect(sumar.status, await sumar.clone().text()).toBe(201);

    // 204 sin cuerpo: aquí «cumplir el contrato» es no traer JSON.
    await exigir2xxConFilas(
      "DELETE",
      "/funding/applications/{id}/parties/{organizationId}/{role}",
      await pedir(
        `/funding/applications/${postulacion}/parties/${ORG_AGRICOLA_LAS_VEGAS}/asesor`,
        SID_UNACH,
        { method: "DELETE" },
      ),
      204,
    );

    const quedan = await pedir(`/funding/applications/${postulacion}/parties`, SID_UNACH);
    expect(quedan.status).toBe(200);
    expect(await quedan.json(), "se fue de verdad, no sólo respondió que sí").toEqual([]);

    // Y quitar lo que ya no está no es un éxito.
    const otraVez = await pedir(
      `/funding/applications/${postulacion}/parties/${ORG_AGRICOLA_LAS_VEGAS}/asesor`,
      SID_UNACH,
      { method: "DELETE" },
    );
    expect(otraVez.status).toBe(404);
  });
});
