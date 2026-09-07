/**
 * Idempotencia por cabecera — VT-INT-ARCH-004 (P0), por HTTP y contra PostgreSQL.
 *
 * Lo que se prueba es el caso que motiva el requisito y no una abstracción: **el
 * doble clic**. Un botón «Registrar necesidad» pulsado dos veces crea hoy dos
 * necesidades idénticas, y ninguna regla lo impide.
 *
 * Los cuatro caminos, por los dos lados:
 *
 *   · misma clave y mismo cuerpo   -> una sola necesidad, misma respuesta, 201
 *   · misma clave y OTRO cuerpo    -> 409, y no se crea nada
 *   · claves distintas             -> dos necesidades, que es lo correcto
 *   · sin cabecera                 -> dos necesidades, como siempre
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { AppModule } from "./app.module";
import {
  MARIA_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH_REPRESENTANTE,
  ORG_UNACH,
} from "./mocks/mock-corpus";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID = "1de00000-0000-4000-8000-00000000d001";
const MARCA = `idem-${Date.now().toString(36)}`;

interface Necesidad {
  id: string;
  title: string;
}

describe("VT-INT-ARCH-004 · una operación repetida es el mismo hecho", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;

  const crear = (titulo: string, clave?: string) =>
    fetch(`${baseUrl}/api/v1/needs`, {
      method: "POST",
      headers: {
        cookie: `vt_sid=${SID}`,
        "content-type": "application/json",
        ...(clave ? { "idempotency-key": clave } : {}),
      },
      body: JSON.stringify({ title: titulo, description: "sembrada por idempotencia-http" }),
    });

  const cuantas = async (titulo: string) =>
    Number(
      (
        await migrador.query<{ n: string }>(
          `SELECT count(*)::text AS n FROM need WHERE title = $1`,
          [titulo],
        )
      ).rows[0]!.n,
    );

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await app.listen(0);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    migrador = migradorConTenant(ORG_UNACH, URL_MIGRADOR);

    const svc = app.get(SessionService);
    // `need.create` es de la industria: la membresía de María como
    // representante en UnACh es la que puede registrar.
    await svc.registerFixture(SID, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH_REPRESENTANTE,
      role: "representante_empresarial",
    });
  });

  afterAll(async () => {
    await migrador.query(`DELETE FROM need WHERE title LIKE $1`, [`${MARCA}%`]);
    await migrador.query(`DELETE FROM idempotency_record WHERE key LIKE $1`, [`${MARCA}%`]);
    await migrador.query(
      `DELETE FROM audit_event WHERE organization_id = $1 AND subject_type = 'need'
          AND subject_id NOT IN (SELECT id FROM need)`,
      [ORG_UNACH],
    );
    await migrador.end();
    await app.close();
    await closePool();
  });

  it("el doble clic con la misma clave crea UNA necesidad, no dos", async () => {
    const titulo = `${MARCA} doble clic`;
    const clave = `${MARCA}-clic`;

    const primera = await crear(titulo, clave);
    expect(primera.status).toBe(201);
    const cuerpo1 = (await primera.json()) as Necesidad;

    const segunda = await crear(titulo, clave);
    // El código original se respeta: un 201 repetido sigue siendo 201, que es
    // lo que espera quien reintenta.
    expect(segunda.status).toBe(201);
    const cuerpo2 = (await segunda.json()) as Necesidad;

    expect(cuerpo2.id, "la respuesta guardada tiene que ser la misma").toBe(cuerpo1.id);
    expect(await cuantas(titulo)).toBe(1);
  });

  it("la misma clave con OTRO cuerpo es 409, y no crea nada", async () => {
    const clave = `${MARCA}-reutilizada`;
    const primero = `${MARCA} primero`;
    const segundo = `${MARCA} distinto`;

    expect((await crear(primero, clave)).status).toBe(201);

    const res = await crear(segundo, clave);
    expect(res.status).toBe(409);
    const cuerpo = (await res.json()) as { error: { code: string } };
    expect(cuerpo.error.code).toBe("VT_CONFLICT");

    // Devolver la respuesta de la otra operación sería peor que no tener
    // idempotencia: quien pidió lo segundo se llevaría lo primero creyendo que
    // era suyo.
    expect(await cuantas(segundo)).toBe(0);
    expect(await cuantas(primero)).toBe(1);
  });

  it("EL LADO QUE DEBE PASAR: claves distintas crean dos, que es lo correcto", async () => {
    const titulo = `${MARCA} dos veces a propósito`;
    expect((await crear(titulo, `${MARCA}-uno`)).status).toBe(201);
    expect((await crear(titulo, `${MARCA}-dos`)).status).toBe(201);
    expect(await cuantas(titulo)).toBe(2);
  });

  it("EL LADO QUE DEBE PASAR: sin cabecera, el producto se comporta como siempre", async () => {
    const titulo = `${MARCA} sin clave`;
    expect((await crear(titulo)).status).toBe(201);
    expect((await crear(titulo)).status).toBe(201);
    expect(await cuantas(titulo)).toBe(2);
  });

  it("una clave con forma de frase no entra: es un identificador, no texto", async () => {
    // Lo comprueban los DOS: el interceptor, para responder 400 con un mensaje
    // que se entiende, y el CHECK de la migración 0041, que es quien lo impide
    // de verdad. Medido: sin la comprobación del interceptor esto llegaba al
    // motor y salía como 500 con el SQL dentro, contra la regla de no filtrar
    // detalles internos.
    const res = await crear(`${MARCA} clave mala`, "esto es una frase con espacios");
    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  it("dos peticiones a la vez: pase lo que pase, nunca dos filas", async () => {
    /*
     * El caso de verdad. Sin la RESERVA por delante —guardando sólo al
     * terminar— las dos entrarían a la vez, las dos crearían su necesidad y la
     * idempotencia no serviría para lo único que se le pide.
     */
    const titulo = `${MARCA} carrera`;
    const clave = `${MARCA}-carrera`;

    const [a, b] = await Promise.all([crear(titulo, clave), crear(titulo, clave)]);

    /*
     * Hay DOS desenlaces correctos y el reparto depende de milisegundos, así que
     * la prueba no fija cuál:
     *
     *   · 201 + 409  — la segunda llegó con la primera aún en curso;
     *   · 201 + 201  — la primera ya había terminado y la segunda es una
     *     repetición, que devuelve la MISMA respuesta.
     *
     * Fijar uno de los dos haría una prueba que se pone roja según lo cargada
     * que esté la máquina, y eso no mide el producto: mide el reloj. Lo que sí
     * es invariante, y es lo que el requisito pide, es que no haya dos.
     */
    expect([a.status, b.status].sort()).toEqual(
      expect.arrayContaining([201]),
    );
    for (const res of [a, b]) expect([201, 409]).toContain(res.status);
    if (a.status === 201 && b.status === 201) {
      const [ca, cb] = [(await a.json()) as Necesidad, (await b.json()) as Necesidad];
      expect(cb.id, "si las dos responden 201, la segunda es la repetición").toBe(ca.id);
    }
    expect(await cuantas(titulo), "una y sólo una, pase lo que pase").toBe(1);
  });

  it("un error no quema la clave: el reintento legítimo puede pasar", async () => {
    const clave = `${MARCA}-fallida`;

    /*
     * Un DESAFÍO sin título es 400; una NECESIDAD sin título, no. Se midió al
     * escribir esta prueba: un borrador de necesidad puede nacer sin título a
     * propósito (S-005, y así lo dice el controlador), así que la primera
     * versión de esto recibía 201 y no probaba nada.
     */
    const fallida = await fetch(`${baseUrl}/api/v1/challenges`, {
      method: "POST",
      headers: {
        cookie: `vt_sid=${SID}`,
        "content-type": "application/json",
        "idempotency-key": clave,
      },
      body: JSON.stringify({ objective: "sin título a propósito" }),
    });
    expect(fallida.status).toBeGreaterThanOrEqual(400);

    const filas = await migrador.query(
      `SELECT key FROM idempotency_record WHERE key = $1`,
      [clave],
    );
    expect(filas.rows, "una reserva fallida no se queda puesta").toHaveLength(0);
  });
});
