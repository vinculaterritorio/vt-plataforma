/**
 * Límite de peticiones — VT-INT-API-002, por HTTP y contra PostgreSQL.
 *
 * Los dos contadores, por los dos lados: el que cuenta la identidad y vive en la
 * base, y el que cuenta la IP de las rutas de autenticación y vive en memoria.
 *
 * El límite real son 300 por minuto, y hacer 301 peticiones en una prueba es
 * caro y lento. Así que la prueba no lo agota a golpes: **siembra el contador**
 * en la fila que el middleware va a leer, que es exactamente lo que habría
 * dejado un cliente que ya hubiera gastado su cupo. Lo que se mide es la
 * decisión del middleware, que es lo que puede estar mal.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { Pool } from "pg";
import { AppModule } from "./app.module";
import {
  VENTANA_SEGUNDOS,
  limitePorIdentidad,
  limitePorIp,
  reiniciarContadorPorIp,
} from "./guards/limite-de-peticiones.middleware";

/*
 * Esta suite mide el control con los valores DEL PRODUCTO, no con los de la
 * configuración de pruebas —que están subidos a un millón para que las otras
 * novecientas pruebas quepan—. Se fijan aquí, en las dos variables que el
 * middleware lee en cada petición.
 */
process.env.VT_LIMITE_PETICIONES_POR_MINUTO = "300";
process.env.VT_LIMITE_AUTH_POR_MINUTO = "30";

const LIMITE_POR_IDENTIDAD = limitePorIdentidad();
const LIMITE_POR_IP = limitePorIp();
import { MARIA_VT_IDENTITY, MEMBERSHIP_MARIA_UNACH, ORG_UNACH } from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID = "11m00000-0000-4000-8000-00000000c001".replace("11m", "11a");

describe("VT-INT-API-002 · límite de peticiones", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: Pool;

  const pedir = (ruta: string, conSesion = true) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      headers: conSesion ? { cookie: `vt_sid=${SID}` } : {},
    });

  const ventanaActual = () =>
    Math.floor(Date.now() / (VENTANA_SEGUNDOS * 1000)) * VENTANA_SEGUNDOS;

  /**
   * Deja el contador de la identidad en `golpes` — en la ventana viva Y EN LA
   * SIGUIENTE.
   *
   * Sembrar sólo la actual es una carrera contra el reloj que se pierde de vez
   * en cuando: la ventana es un cubo fijo (`floor(ahora / ventana)`), y si el
   * borde se cruza entre esta siembra y la petición, el middleware cuenta la
   * ventana NUEVA, no encuentra nada, y responde 200 donde la prueba espera
   * 429. Pasó en Actions el 10-09-2026 con el código intacto: «expected 200 to
   * be 429». La cabecera de este archivo ya avisaba del «caballo entre dos
   * ventanas» y confiaba en que los números lo evitaran; no basta.
   *
   * Sembrar las dos no debilita nada: lo que se afirma es «con el cupo agotado
   * responde 429», y así el cupo está agotado caiga donde caiga la petición.
   * El lado que debe pasar —cupo libre— vive en otra prueba y no toca esto.
   */
  const sembrarContador = async (golpes: number) => {
    const inicio = ventanaActual();
    for (const ventana of [inicio, inicio + VENTANA_SEGUNDOS]) {
      await migrador.query(
        `INSERT INTO rate_limit_counter (bucket, subject, window_start, hits)
         VALUES ('api', $1, to_timestamp($2), $3)
         ON CONFLICT ON CONSTRAINT rate_limit_counter_pk
         DO UPDATE SET hits = EXCLUDED.hits`,
        [MARIA_VT_IDENTITY, ventana, golpes],
      );
    }
  };

  const limpiar = () =>
    migrador.query(`DELETE FROM rate_limit_counter WHERE subject = $1`, [MARIA_VT_IDENTITY]);

  /*
   * Cuántas filas hay AHORA. Se compara contra la foto tomada antes y no contra
   * cero: exigir cero mediría que la tabla esté impoluta —y otras suites dejan
   * las suyas—, no la propiedad que se quiere probar. Es la lección que este
   * repositorio ya se llevó dos veces, y aquí se llevó la tercera: la primera
   * versión de estos dos casos esperaba "0" y encontró "7".
   */
  const filasEnLaTabla = async () =>
    (await migrador.query(`SELECT count(*)::text AS n FROM rate_limit_counter`))
      .rows[0] as { n: string };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    migrador = new Pool({ connectionString: URL_MIGRADOR, max: 1 });

    const svc = app.get(SessionService);
    await svc.registerFixture(SID, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
      role: "gestor_institucional",
    });
  });

  beforeEach(async () => {
    await limpiar();
    reiniciarContadorPorIp();
  });

  afterAll(async () => {
    await limpiar();
    await migrador.end();
    await app.close();
    await closePool();
  });

  it("EL LADO QUE DEBE PASAR: con el cupo libre, la API responde como siempre", async () => {
    const res = await pedir("/needs");
    expect(res.status).toBe(200);

    // Y la petición se contó: sin esto, el resto de la suite mediría un
    // contador que nadie incrementa.
    const filas = await migrador.query(
      `SELECT hits FROM rate_limit_counter WHERE subject = $1`,
      [MARIA_VT_IDENTITY],
    );
    expect(Number((filas.rows[0] as { hits: number }).hits)).toBeGreaterThan(0);
  });

  it("agotado el cupo de la identidad, responde 429 y dice cuánto esperar", async () => {
    await sembrarContador(LIMITE_POR_IDENTIDAD);

    const res = await pedir("/needs");
    expect(res.status).toBe(429);

    const espera = Number(res.headers.get("retry-after"));
    expect(espera).toBeGreaterThan(0);
    expect(espera).toBeLessThanOrEqual(VENTANA_SEGUNDOS);

    const cuerpo = (await res.json()) as { error: { code: string; message: string } };
    expect(cuerpo.error.code).toBe("VT_RATE_LIMITED");
    // Sin detalles internos: ni el límite, ni la tabla, ni el sujeto contado.
    expect(cuerpo.error.message).not.toMatch(/rate_limit_counter|subject|identity/i);
  });

  it("el cupo es de la identidad, no de la ruta: se agota para todas", async () => {
    await sembrarContador(LIMITE_POR_IDENTIDAD);

    // Tres rutas distintas, ninguna pasa. Si el contador fuera por ruta, un
    // guion que barra la API tendría trescientas peticiones POR CADA UNA.
    for (const ruta of ["/needs", "/challenges", "/projects"]) {
      expect((await pedir(ruta)).status, ruta).toBe(429);
    }
  });

  it("la ventana siguiente empieza de cero: el límite frena, no expulsa", async () => {
    // Cupo agotado en la ventana ANTERIOR: la petición de ahora tiene que pasar
    // igual, porque el middleware cuenta la ventana viva y no la última que
    // encuentre. (Esa fila además se borra al abrirse la nueva; lo prueba el
    // caso de abajo, y aquí lo único que se mide es el 200.)
    await migrador.query(
      `INSERT INTO rate_limit_counter (bucket, subject, window_start, hits)
       VALUES ('api', $1, to_timestamp($2), $3)`,
      [MARIA_VT_IDENTITY, ventanaActual() - VENTANA_SEGUNDOS, LIMITE_POR_IDENTIDAD * 10],
    );

    expect((await pedir("/needs")).status).toBe(200);
  });

  /*
   * La purga — añadida el 07-09-2026.
   *
   * La migración 0042 dejó escrito que la purga «cuando llegue, será un DELETE
   * barato», y nunca llegó: la tabla acumulaba una fila por identidad y por
   * minuto, para siempre. Cien personas trabajando ocho horas son 48.000 filas
   * al día en el camino de toda petición autenticada.
   *
   * Ahora se borra al ABRIR la ventana nueva. Los dos casos de abajo se
   * necesitan mutuamente: sin el primero, quitar el DELETE entero pasa
   * inadvertido; sin el segundo, quitarle el filtro de sujeto —y borrar
   * entonces las ventanas viejas de TODO EL MUNDO, incluidos contadores vivos
   * de otras identidades— también pasa.
   */
  it("al abrirse la ventana nueva, la vieja de esa identidad se borra", async () => {
    /*
     * La ventana se captura UNA vez y se compara contra las dos que pudieron
     * estar vivas — la de antes de la petición y la de después—, porque
     * `ventanaActual()` sale de `Date.now()` y el minuto cambia solo.
     *
     * Medido el 18-09-2026: esta prueba salió ROJA en la puerta con «expected
     * 1789770900 to be 1789770960», sesenta segundos exactos, que es el tamaño
     * de la ventana. El servidor abrió la suya y el minuto pasó antes de que la
     * prueba recalculara la que esperaba. Sola volvía a pasar, que es como se
     * ven los flakes de reloj: nunca cuando los buscas.
     *
     * Aceptar las DOS no afloja nada: las dos sembradas abajo son ventanas
     * viejas y siguen teniendo que desaparecer.
     */
    const ventanaAlSembrar = ventanaActual();
    const dosVentanasAtras = ventanaAlSembrar - VENTANA_SEGUNDOS * 2;
    await migrador.query(
      `INSERT INTO rate_limit_counter (bucket, subject, window_start, hits)
       VALUES ('api', $1, to_timestamp($2), 7), ('api', $1, to_timestamp($3), 9)`,
      [MARIA_VT_IDENTITY, dosVentanasAtras, ventanaAlSembrar - VENTANA_SEGUNDOS],
    );

    const suyas = async () =>
      (
        await migrador.query<{ inicio: string; hits: number }>(
          `SELECT extract(epoch from window_start)::int AS inicio, hits
             FROM rate_limit_counter WHERE subject = $1 ORDER BY window_start`,
          [MARIA_VT_IDENTITY],
        )
      ).rows;

    expect(await suyas()).toHaveLength(2);

    const ventanaAntes = ventanaActual();
    expect((await pedir("/needs")).status).toBe(200);
    const ventanaDespues = ventanaActual();

    // Queda UNA: la de ahora, estrenada por esta petición. «Ahora» es la ventana
    // en la que cayó la petición, y eso son dos candidatas si el minuto cambió
    // mientras iba y venía.
    const despues = await suyas();
    expect(despues).toHaveLength(1);
    expect([ventanaAntes, ventanaDespues]).toContain(Number(despues[0]!.inicio));
    expect(Number(despues[0]!.hits)).toBe(1);
  });

  it("y no se lleva por delante las de otra identidad", async () => {
    // Un contador VIVO de otra persona en la ventana de ahora, y uno viejo suyo.
    // Un DELETE sin el filtro de sujeto se llevaría el viejo —y con un `<=` por
    // error, también el vivo: alguien a quien el límite estuviera frenando
    // volvería a tener cupo entero cada vez que otro estrena ventana—.
    const OTRA = "00000000-0000-4000-8000-0000000000fa";
    await migrador.query(
      `INSERT INTO rate_limit_counter (bucket, subject, window_start, hits)
       VALUES ('api', $1, to_timestamp($2), 4), ('api', $1, to_timestamp($3), 5)`,
      [OTRA, ventanaActual() - VENTANA_SEGUNDOS, ventanaActual()],
    );

    try {
      expect((await pedir("/needs")).status).toBe(200);

      const ajenas = await migrador.query<{ n: string }>(
        `SELECT count(*)::text AS n FROM rate_limit_counter WHERE subject = $1`,
        [OTRA],
      );
      expect(ajenas.rows[0]!.n).toBe("2");
    } finally {
      await migrador.query(`DELETE FROM rate_limit_counter WHERE subject = $1`, [OTRA]);
    }
  });

  it("una petición sin sesión no gasta el cupo de NINGUNA identidad", async () => {
    // No se cuenta contra una identidad —no la hay—: contarla dejaría que
    // cualquiera consumiera el cupo de alguien que ni siquiera nombra. Se cuenta
    // contra la IP, y eso lo prueba el caso de abajo.
    const antes = (await filasEnLaTabla()).n;
    expect((await pedir("/needs", false)).status).toBe(401);
    expect((await filasEnLaTabla()).n).toBe(antes);
  });

  it("pero SÍ se cuenta por IP, y fuera de /auth también", async () => {
    /*
     * Corrección del 07-09-2026. La versión anterior sólo contaba `/auth/*`, con
     * esta razón escrita: «el resto sin sesión ya lo rechaza el guard con 401 sin
     * tocar la base». Era falsa: antes del guard corre el middleware de contexto,
     * que consulta `vt_session` en cada petición. Cien mil peticiones con una
     * cookie inventada eran cien mil consultas y cero incrementos en ningún
     * contador.
     */
    reiniciarContadorPorIp();

    let ultima = 0;
    for (let i = 0; i < LIMITE_POR_IP + 1; i++) {
      ultima = (await pedir("/needs", false)).status;
    }
    expect(ultima).toBe(429);

    // Y sigue sin gastar el cupo de nadie en la tabla: la IP no se guarda.
    const filas = await migrador.query(
      `SELECT count(*)::text AS n FROM rate_limit_counter WHERE subject = $1`,
      [MARIA_VT_IDENTITY],
    );
    expect((filas.rows[0] as { n: string }).n).toBe("0");
  });

  it("las rutas de autenticacion se limitan por IP, sin sesion y sin base", async () => {
    // El contador por IP vive en memoria: se agota a golpes porque son treinta,
    // no trescientas, y porque es lo único que prueba de verdad que cuenta.
    // `/auth/providers` y no `/auth/status`: el segundo responde 401 por su
    // cuenta cuando no hay cookie, así que no distinguiría «lo paró el límite»
    // de «no hay sesión». El primero contesta 200 sin sesión.
    const antes = (await filasEnLaTabla()).n;
    let ultima = 200;
    for (let i = 0; i < LIMITE_POR_IP + 1; i++) {
      ultima = (await fetch(`${baseUrl}/api/v1/auth/providers`)).status;
    }
    expect(ultima).toBe(429);

    // Y nada de esto llegó a la tabla: la IP no se guarda ni resumida.
    expect((await filasEnLaTabla()).n).toBe(antes);
  });

  it("EL LADO QUE DEBE PASAR: bajo el límite, /auth/providers sigue contestando", async () => {
    for (let i = 0; i < LIMITE_POR_IP - 1; i++) {
      await fetch(`${baseUrl}/api/v1/auth/providers`);
    }
    expect((await fetch(`${baseUrl}/api/v1/auth/providers`)).status).toBe(200);
  });
});
