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
import { PURGA_POR_RESERVA } from "./interceptors/idempotencia.interceptor";
import {
  RODRIGO_VT_IDENTITY,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  ORG_AGRICOLA_LAS_VEGAS,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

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
      body: JSON.stringify({ communeCut: "16301", sectorCode: "salud", title: titulo, description: "sembrada por idempotencia-http" }),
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
    // La 0123 (#005) hizo de `need_idempotencia.need_id` una FK hacia `need`
    // (sin CASCADE): la clave se borra ANTES que el borrador o la limpieza
    // choca con `need_idempotencia_need_id_fkey`.
    await migrador.query(
      `DELETE FROM need_idempotencia WHERE need_id IN (SELECT id FROM need WHERE title LIKE $1)`,
      [`${MARCA}%`],
    );
    await migrador.query(`DELETE FROM need WHERE title LIKE $1`, [`${MARCA}%`]);
    await migrador.query(`DELETE FROM idempotency_record WHERE key LIKE $1`, [`${MARCA}%`]);
    await migrador.query(
      `DELETE FROM audit_event WHERE organization_id = $1 AND subject_type = 'need'
          AND subject_id NOT IN (SELECT id FROM need)`,
      [ORG_AGRICOLA_LAS_VEGAS],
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

  it("la MISMA clave sobre OTRO recurso no devuelve la respuesta del primero", async () => {
    /*
     * Corregido el 07-09-2026. La identidad de la operación usaba el PATRÓN de
     * la ruta —`/needs/:id`, con los dos puntos literales— y no la URL, así que
     * dos recursos distintos compartían reserva: la acción sobre B devolvía la
     * respuesta de A y B se quedaba sin hacer, en silencio. La propia migración
     * 0041 prometía lo contrario en el comentario de esa columna.
     */
    /*
     * Hace falta una ruta CON `:id`, y ahí está la gracia. En `POST /needs` la
     * URL es la misma para todos y el cuerpo distingue —dos cuerpos distintos con
     * la misma clave son 409, que es correcto—. El defecto vivía en las rutas de
     * acción: dos recursos, la misma URL registrada, el mismo cuerpo vacío.
     */
    const clave = `${MARCA}-dos-recursos`;
    const a = (await (await crear(`${MARCA} recurso A`)).json()) as Necesidad;
    const b = (await (await crear(`${MARCA} recurso B`)).json()) as Necesidad;

    /*
     * Sembrar la sugerencia que la IA habria propuesto, para las DOS.
     *
     * Desde el 13-09-2026 `apply-suggestion` busca en `ai_suggestion` lo que el
     * modelo propuso —para deducir si la persona lo edito en vez de creerle al
     * cliente— y responde 404 si no hay nada. Esta prueba mide la idempotencia
     * entre dos recursos, no el asistente, pero necesita que la accion llegue a
     * ejecutarse: sin sugerencia, las dos llamadas darian 404 y el 404 SI seria
     * el mismo para las dos, con lo que la prueba pasaria por el motivo
     * equivocado.
     */
    for (const n of [a, b]) {
      await migrador.query(
        `INSERT INTO ai_suggestion (organization_id, need_id, ref, kind, text)
         VALUES ($1, $2, 'sug-1', 'Síntesis del problema', 'texto aplicado')
         ON CONFLICT (need_id, ref) DO NOTHING`,
        [ORG_AGRICOLA_LAS_VEGAS, n.id],
      );
    }

    const aplicar = (id: string) =>
      fetch(`${baseUrl}/api/v1/needs/${id}/actions/apply-suggestion`, {
        method: "POST",
        headers: {
          cookie: `vt_sid=${SID}`,
          "content-type": "application/json",
          "idempotency-key": clave,
        },
        body: JSON.stringify({ suggestionId: "sug-1", disposition: "applied", finalText: "texto aplicado" }),
      });

    const uno = (await (await aplicar(a.id)).json()) as Necesidad;
    const dos = (await (await aplicar(b.id)).json()) as Necesidad;

    // Antes: `dos` traía el id de `a` y `b` se quedaba sin tocar, en silencio.
    expect(uno.id).toBe(a.id);
    expect(dos.id, "son dos recursos distintos, no un reintento").toBe(b.id);
  });

  it("una clave con forma de frase no entra: es un identificador, no texto", async () => {
    // Lo comprueban los DOS: el interceptor, para responder 400 con un mensaje
    // que se entiende, y el CHECK de la migración 0041, que es quien lo impide
    // de verdad. Medido: sin la comprobación del interceptor esto llegaba al
    // motor y salía como 500 con el SQL dentro, contra la regla de no filtrar
    // detalles internos.
    //
    // El código EXACTO, y no «>= 400»: con el umbral suelto, esta prueba aceptaba
    // como buena justamente la avería que dice estar impidiendo —un 500 con el
    // SQL dentro la pasaba igual que el 400—. Lo señaló una revisión adversarial
    // el 07-09-2026.
    const res = await crear(`${MARCA} clave mala`, "esto es una frase con espacios");
    expect(res.status).toBe(400);
    const cuerpo = (await res.json()) as { error: { code: string } };
    expect(cuerpo.error.code).toBe("VT_VALIDATION_FAILED");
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

  it("si el GUARDADO falla, el proceso sigue vivo y la reserva se suelta", async () => {
    /*
     * El camino que ninguna prueba tocaba, y por el que se colaba un fallo grave.
     *
     * La versión anterior guardaba la respuesta dentro de un `tap({ next: async })`,
     * y rxjs descarta lo que devuelve `next`: esa promesa quedaba sin dueño. Si el
     * guardado fallaba —basta con que se agote el pool— el rechazo no pasaba por
     * `catchError`, no llegaba al filtro global y en Node moderno **tumbaba el
     * proceso**. Y como el observable completaba «bien», la reserva se quedaba en
     * curso las 24 horas de su caducidad: todo reintento de esa clave, 409
     * durante un día entero.
     *
     * Aquí el fallo se provoca de verdad, quitándole a la aplicación el permiso
     * de escribir la respuesta. Si esta prueba se cuelga o el runner muere, es
     * que volvió el defecto.
     */
    const clave = `${MARCA}-guardado-roto`;
    const titulo = `${MARCA} guardado roto`;

    await migrador.query(`REVOKE UPDATE ON idempotency_record FROM vt_app_runtime`);
    try {
      const res = await crear(titulo, clave);
      // El error sale por donde salen todos: una respuesta, no una muerte.
      expect(res.status).toBeGreaterThanOrEqual(500);

      // Y la reserva no se queda puesta bloqueando la clave 24 horas.
      const filas = await migrador.query(
        `SELECT status_code FROM idempotency_record WHERE key = $1`,
        [clave],
      );
      expect(filas.rows, "la reserva tiene que haberse soltado").toHaveLength(0);
    } finally {
      await migrador.query(`GRANT UPDATE ON idempotency_record TO vt_app_runtime`);
    }

    // Y el proceso sigue en pie: la siguiente petición contesta.
    expect((await crear(`${MARCA} despues del fallo`)).status).toBe(201);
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

  /*
   * La purga — añadida el 07-09-2026.
   *
   * La migración 0041 decía que las filas caducan, que «no hay proceso que las
   * borre» y que el índice estaba puesto «para que la purga, cuando llegue, sea
   * un DELETE barato». No llegó, y sin ella `expires_at` sólo significaba «esta
   * fila deja de valer», no «esta fila deja de ocupar»: una fila por cada POST
   * del sistema, para siempre. Lo señaló una revisión adversarial.
   *
   * Los tres casos se necesitan entre sí. El primero exige que borre; el segundo
   * exige que NO borre lo vivo —un `expires_at < now() + 24h` por descuido
   * apagaría la idempotencia entera y el primero seguiría verde—; y el tercero
   * exige que el borrado esté acotado, porque un DELETE sin tope arrastraría la
   * tabla completa dentro de la petición de alguien.
   */
  describe("la purga de caducadas", () => {
    const sembrar = (clave: string, segundosDeCaducidad: number) =>
      migrador.query(
        `INSERT INTO idempotency_record
           (organization_id, key, endpoint, request_hash, created_at, expires_at,
            status_code, response_body)
         VALUES ($1, $2, 'POST /purga', 'da39a3ee', now() - interval '48 hours',
                 now() + ($3 || ' seconds')::interval, 201, '{}'::jsonb)`,
        [ORG_AGRICOLA_LAS_VEGAS, clave, String(segundosDeCaducidad)],
      );

    const existe = async (clave: string) =>
      (await migrador.query(`SELECT 1 FROM idempotency_record WHERE key = $1`, [clave]))
        .rows.length > 0;

    it("una reserva nueva se lleva por delante las que ya caducaron", async () => {
      const muerta = `${MARCA}-caducada`;
      await sembrar(muerta, -3600); // caducó hace una hora
      expect(await existe(muerta)).toBe(true);

      const res = await crear(`${MARCA} purga`, `${MARCA}-purga`);
      expect(res.status, await res.clone().text()).toBe(201);

      expect(await existe(muerta), "la caducada sigue ocupando sitio").toBe(false);
    });

    it("pero NO toca las que siguen vivas: eso apagaría la idempotencia", async () => {
      const viva = `${MARCA}-viva`;
      await sembrar(viva, 3600); // le queda una hora

      const res = await crear(`${MARCA} purga viva`, `${MARCA}-purga-viva`);
      expect(res.status).toBe(201);

      expect(await existe(viva), "se borró una reserva que todavía valía").toBe(true);

      // Y sigue sirviendo para lo que sirve: la clave de ESTA petición se
      // guardó, así que repetirla devuelve lo mismo sin crear otra necesidad.
      const otra = await crear(`${MARCA} purga viva`, `${MARCA}-purga-viva`);
      expect(otra.status).toBe(201);
      expect(await cuantas(`${MARCA} purga viva`)).toBe(1);
    });

    it("y el borrado está acotado: una petición no arrastra la tabla entera", async () => {
      const sobrantes = 3;

      /*
       * Esta prueba encontró un defecto de verdad el 17-09-2026 —el tope no
       * topaba bajo RLS— y tardó en encontrarlo porque medía DOS cosas a la
       * vez: el tope, y qué lugar ocupaban sus filas en la cola de caducadas.
       *
       * La purga se lleva las `PURGA_POR_RESERVA` más antiguas de la
       * organización, no las de esta prueba. Si otro archivo dejó caducadas de
       * la organización —o si la corrida anterior dejó las suyas, porque `MARCA` cambia
       * en cada arranque y las sobrantes se quedan—, esas van primero y aquí
       * sobrevivirían más de `sobrantes`. Verde en aislado, roja en conjunto,
       * y roja según en qué orden se hubieran ejecutado los otros archivos: el
       * peor modo de fallo posible, porque invita a volver a correr hasta que
       * pase.
       *
       * Se vacía la cola antes de sembrar. A partir de ahí las únicas
       * caducadas visibles para esta organización son las 53 de abajo, y lo
       * que quede mide el tope y nada más.
       */
      await migrador.query(`DELETE FROM idempotency_record WHERE expires_at < now()`);

      await migrador.query(
        `INSERT INTO idempotency_record
           (organization_id, key, endpoint, request_hash, created_at, expires_at,
            status_code, response_body)
         SELECT $1, $2 || lpad(i::text, 4, '0'), 'POST /purga', 'da39a3ee',
                now() - interval '48 hours', now() - interval '1 hour', 201, '{}'::jsonb
           FROM generate_series(1, $3) AS i`,
        [ORG_AGRICOLA_LAS_VEGAS, `${MARCA}-lote-`, PURGA_POR_RESERVA + sobrantes],
      );

      const quedan = async () =>
        Number(
          (
            await migrador.query<{ n: string }>(
              `SELECT count(*)::text AS n FROM idempotency_record WHERE key LIKE $1`,
              [`${MARCA}-lote-%`],
            )
          ).rows[0]!.n,
        );
      expect(await quedan()).toBe(PURGA_POR_RESERVA + sobrantes);

      expect((await crear(`${MARCA} purga lote`, `${MARCA}-purga-lote`)).status).toBe(201);

      // Exactamente el tope, ni una más. Las dos direcciones importan y por eso
      // esto es `toBe` y no una desigualdad: por debajo, el borrado entero
      // habría corrido dentro de la petición de alguien —que es lo que hacía
      // antes del arreglo del 17-09-2026, 53 de 53—; por encima, la purga habría
      // dejado de purgar.
      expect(await quedan()).toBe(sobrantes);

      // Y no se deja la cola envenenada para quien venga después: lo que esta
      // prueba sembró, esta prueba lo recoge.
      await migrador.query(`DELETE FROM idempotency_record WHERE key LIKE $1`, [
        `${MARCA}-lote-%`,
      ]);
    });
  });
});
