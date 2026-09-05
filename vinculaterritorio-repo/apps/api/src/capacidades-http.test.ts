/**
 * M02 de punta a punta, con PostgreSQL real y las DOS políticas RLS activas.
 *
 * Es la primera familia de rutas cuyo GET cruza el tenant a propósito, así que
 * lo que aquí se mide no es «RLS aísla» sino «RLS deja pasar exactamente lo que
 * debe y nada más». Las pruebas unitarias del servicio comprueban el recorte de
 * datos personales con un `tx` falso; éstas lo comprueban con la base de verdad,
 * que es donde el JOIN a `person` —tabla SIN RLS— podría delatar un nombre.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import {
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  ORG_UNACH,
  ORG_AGRICOLA_LAS_VEGAS,
} from "./mocks/mock-corpus";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID_UNACH = "5f000000-0000-4000-8000-00000000c001";
const SID_AGRICOLA = "5f000000-0000-4000-8000-00000000c002";
const SID_SIN_CONTEXTO = "5f000000-0000-4000-8000-00000000c003";

interface Capacidad {
  id: string;
  title: string;
  personName: string | null;
  personId?: string;
  ownedByMe: boolean;
  visibility: string;
  validationStatus: string;
  organizationName: string;
}

describe("M02: capacidades por HTTP", () => {
  let app: INestApplication;
  let baseUrl: string;
  // Con el tenant puesto: `capability` declara FORCE ROW LEVEL SECURITY
  // (ADR-043), asi que ni siquiera vt_migrator, su dueno, ve una fila sin
  // `vt.organization_id`. El tenant por defecto es UNACH, que es de quien
  // son las capacidades que este archivo lee de vuelta desde la base.
  let migrador: MigradorConTenant;
  const creadas: string[] = [];

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: {
        cookie: `vt_sid=${sid}`,
        "content-type": "application/json",
        ...(init.headers ?? {}),
      },
    });

  const crear = async (sid: string, cuerpo: Record<string, unknown>) => {
    const res = await pedir("/capabilities", sid, {
      method: "POST",
      body: JSON.stringify(cuerpo),
    });
    if (res.status === 201) creadas.push(((await res.clone().json()) as { id: string }).id);
    return res;
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await app.listen(0);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_UNACH, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
    });
    await svc.registerFixture(SID_AGRICOLA, {
      identityId: RODRIGO_VT_IDENTITY,
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
    });
    await svc.registerFixture(SID_SIN_CONTEXTO, { identityId: MARIA_VT_IDENTITY });

    migrador = migradorConTenant(ORG_UNACH, URL_MIGRADOR);
  });

  afterAll(async () => {
    if (creadas.length > 0) {
      // Se crean capacidades de las DOS organizaciones y el DELETE solo alcanza
      // las de la activa: sin este bucle la limpieza dejaria a medias las de
      // Agricola y el archivo quedaria en rojo con todos sus tests en verde.
      for (const org of [ORG_UNACH, ORG_AGRICOLA_LAS_VEGAS]) {
        await migrador.comoOrg(org, `DELETE FROM capability WHERE id = ANY($1::uuid[])`, [
          creadas,
        ]);
      }
    }
    await migrador.end();
    await app.close();
    await closePool();
  });

  it("una capacidad nace declarada e institucional (RF-001, RF-005, RF-007)", async () => {
    const res = await crear(SID_UNACH, {
      subjectType: "organizacion",
      title: "Laboratorio de agroindustria",
    });
    expect(res.status).toBe(201);
    const c = (await res.json()) as Capacidad;
    expect(c.validationStatus, "no se estrena validada").toBe("declarada");
    expect(c.visibility, "ni compartida sin que alguien lo decida").toBe("institucional");
    expect(c.organizationName).toBeTruthy();
  });

  it("lo institucional de otra organización NO se ve; lo de ecosistema SÍ", async () => {
    const ajenaReservada = (await (
      await crear(SID_AGRICOLA, { subjectType: "organizacion", title: "Costos internos" })
    ).json()) as Capacidad;

    const ajenaCompartida = (await (
      await crear(SID_AGRICOLA, { subjectType: "organizacion", title: "Packing con frío" })
    ).json()) as Capacidad;
    await pedir(`/capabilities/${ajenaCompartida.id}/visibility`, SID_AGRICOLA, {
      method: "PATCH",
      body: JSON.stringify({ visibility: "ecosistema" }),
    });

    const vistas = (await (await pedir("/capabilities", SID_UNACH)).json()) as Capacidad[];
    const ids = vistas.map((c) => c.id);
    expect(ids, "compartida con el ecosistema").toContain(ajenaCompartida.id);
    expect(ids, "reservada a su institución").not.toContain(ajenaReservada.id);

    // Y por id directo tampoco: si no, el listado sería la única puerta.
    expect((await pedir(`/capabilities/${ajenaReservada.id}`, SID_UNACH)).status).toBe(404);
    expect((await pedir(`/capabilities/${ajenaCompartida.id}`, SID_UNACH)).status).toBe(200);
  });

  it("RF-006: el nombre de una persona no cruza la organización", async () => {
    // Con PostgreSQL de verdad: `person` NO está bajo RLS, así que el JOIN trae
    // el nombre y quien tiene que recortarlo es el servicio. Un uuid inventado
    // no serviría —daría 400 por clave foránea—: la persona es real.
    const persona = (
      await migrador.sinTenant(
        `SELECT p.id FROM person p
           JOIN vt_identity vi ON vi.person_id = p.id
          WHERE vi.id = $1`,
        [RODRIGO_VT_IDENTITY],
      )
    ).rows[0] as { id: string };
    expect(persona?.id, "hace falta una persona real para que el test valga").toBeTruthy();

    const suya = (await (
      await crear(SID_AGRICOLA, {
        subjectType: "persona",
        subjectPersonId: persona.id,
        title: "Manejo de cadena de frío",
      })
    ).json()) as Capacidad;
    await pedir(`/capabilities/${suya.id}/visibility`, SID_AGRICOLA, {
      method: "PATCH",
      body: JSON.stringify({ visibility: "ecosistema" }),
    });

    // Desde fuera: la capacidad sí, la persona no.
    const desdeFuera = (await (
      await pedir(`/capabilities/${suya.id}`, SID_UNACH)
    ).json()) as Capacidad;
    expect(desdeFuera.title).toBe("Manejo de cadena de frío");
    expect(desdeFuera.ownedByMe).toBe(false);
    expect(desdeFuera.personName, "el nombre es CL-2").toBeNull();
    expect(desdeFuera.personId, "y el uuid es reidentificable").toBeUndefined();
    expect(JSON.stringify(desdeFuera)).not.toMatch(/Rodrigo/i);

    // Desde dentro sí, o el requisito se cumpliría no mostrando nombres nunca.
    const desdeDentro = (await (
      await pedir(`/capabilities/${suya.id}`, SID_AGRICOLA)
    ).json()) as Capacidad;
    expect(desdeDentro.ownedByMe).toBe(true);
    expect(desdeDentro.personName).toBeTruthy();
  });

  it("no se valida ni se comparte una capacidad ajena, aunque se vea (RF-005)", async () => {
    const ajena = (await (
      await crear(SID_AGRICOLA, { subjectType: "organizacion", title: "Suya y compartida" })
    ).json()) as Capacidad;
    await pedir(`/capabilities/${ajena.id}/visibility`, SID_AGRICOLA, {
      method: "PATCH",
      body: JSON.stringify({ visibility: "ecosistema" }),
    });
    expect((await pedir(`/capabilities/${ajena.id}`, SID_UNACH)).status, "se ve").toBe(200);

    // Se ve y no se toca. Sin la comprobación del servicio, el UPDATE afectaría
    // cero filas y la aplicación respondería éxito sobre nada.
    expect(
      (
        await pedir(`/capabilities/${ajena.id}/validation`, SID_UNACH, {
          method: "PATCH",
          body: JSON.stringify({ status: "validada" }),
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await pedir(`/capabilities/${ajena.id}/visibility`, SID_UNACH, {
          method: "PATCH",
          body: JSON.stringify({ visibility: "institucional" }),
        })
      ).status,
    ).toBe(404);

    // Y sigue compartida: el intento no la cambió a medias.
    const despues = (await (
      await pedir(`/capabilities/${ajena.id}`, SID_AGRICOLA)
    ).json()) as Capacidad;
    expect(despues.visibility).toBe("ecosistema");
  });

  it("validar sella quién y cuándo, y el estado se ve (RF-005)", async () => {
    const mia = (await (
      await crear(SID_UNACH, { subjectType: "organizacion", title: "Para validar" })
    ).json()) as Capacidad;

    const res = await pedir(`/capabilities/${mia.id}/validation`, SID_UNACH, {
      method: "PATCH",
      body: JSON.stringify({ status: "validada" }),
    });
    expect(res.status).toBe(200);
    expect(((await res.json()) as Capacidad).validationStatus).toBe("validada");

    const fila = (
      await migrador.query(
        `SELECT validated_at, validated_by FROM capability WHERE id = $1`,
        [mia.id],
      )
    ).rows[0] as { validated_at: Date | null; validated_by: string | null };
    expect(fila.validated_at, "el CHECK lo exige, pero se comprueba igual").toBeTruthy();
    expect(fila.validated_by).toBe(MARIA_VT_IDENTITY);
  });

  it("«regional» se rechaza diciendo por qué, no con un 400 mudo (RF-007)", async () => {
    const mia = (await (
      await crear(SID_UNACH, { subjectType: "organizacion", title: "Para regional" })
    ).json()) as Capacidad;

    const res = await pedir(`/capabilities/${mia.id}/visibility`, SID_UNACH, {
      method: "PATCH",
      body: JSON.stringify({ visibility: "regional" }),
    });
    expect(res.status).toBe(400);
    const cuerpo = (await res.json()) as { error: { message: string } };
    expect(cuerpo.error.message, "quien lo lee tiene que entender que no es su errata").toMatch(
      /regi[oó]n/i,
    );
  });

  it("un filtro con valor inexistente es 400, no una lista vacía (RF-003)", async () => {
    const res = await pedir("/capabilities?validationStatus=casi", SID_UNACH);
    expect(res.status).toBe(400);
  });

  it("el texto de búsqueda no se interpola (RF-003)", async () => {
    // Aquí RLS ya no acota al tenant, así que una interpolación no la repara
    // nadie. Si el texto llegara al SQL, esto tumbaría la tabla.
    const res = await pedir(
      `/capabilities?q=${encodeURIComponent("'; DROP TABLE capability; --")}`,
      SID_UNACH,
    );
    expect(res.status).toBe(200);
    expect((await res.json()) as unknown[]).toEqual([]);

    const viva = await migrador.sinTenant(`SELECT to_regclass('public.capability') AS t`);
    expect(viva.rows[0].t, "la tabla sigue ahí").toBe("capability");
  });

  it("sin contexto activo el guard deniega antes de tocar dominio", async () => {
    const res = await pedir("/capabilities", SID_SIN_CONTEXTO);
    expect(res.status).toBe(403);
  });
});
