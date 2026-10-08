/**
 * El listado tiene tope — corrección de seguridad del 07-09-2026.
 *
 * Una revisión adversarial encontró que el permiso separado de exportación
 * masiva —VT-INT-EXP-001, escrito el 06-09— no distinguía nada: `GET /needs`
 * devolvía `SELECT * FROM need` sin LIMIT, así que quien recibía 403 en
 * `/exports/needs.csv` pedía `/needs` con la misma cookie y se llevaba las
 * mismas filas, **sin tope, sin bitácora y con `originalText` de propina**, que
 * el CSV había excluido a mano por minimización.
 *
 * Lo peor no fue el agujero: fue que la suite de exportaciones YA afirmaba ese
 * 200 dos líneas antes de afirmar el 403, y nadie —yo— leyó las dos juntas.
 *
 * Esta suite fija las tres mitades del arreglo:
 *   · el listado no devuelve más que el tope, pida lo que pida quien llama;
 *   · el listado no lleva el texto original, y la ficha sí;
 *   · exportar sigue trayendo el catálogo entero para quien tiene el permiso.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { AppModule } from "./app.module";
import { TOPE_DEL_LISTADO } from "./listado/tope";
import {
  MARIA_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_MARIA_UNACH_REPRESENTANTE,
  ORG_UNACH,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID_GESTORA = "70pe0000-0000-4000-8000-00000000e001".replace("70p", "70a");
const SID_REPRESENTANTE = "70pe0000-0000-4000-8000-00000000e002".replace("70p", "70a");
const MARCA = `tope-${Date.now().toString(36)}`;

/**
 * MÁS que el tope, y hace falta que sean más.
 *
 * La primera versión de esta suite sembraba doce y comprobaba
 * `length <= TOPE_DEL_LISTADO`. Con doce filas eso es cierto con tope y sin él,
 * así que quitar la acotación dejaba las siete pruebas en verde: la comprobación
 * medía el tamaño de la semilla, no el control. Lo pilló el sabotaje, que es
 * para lo que está.
 *
 * Con 210 sembradas, pedir `limit=10000` sin acotar devolvería 210 y con
 * acotación devuelve 200. Ahora la diferencia se ve.
 */
const SEMBRADAS = 210;
const TOPE_DE_PRUEBA = 5;

interface Necesidad {
  id: string;
  title: string;
  originalText?: string | null;
}

describe("El listado tiene tope, y el permiso de exportar vuelve a significar algo", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;

  const pedir = (ruta: string, sid: string) =>
    fetch(`${baseUrl}/api/v1${ruta}`, { headers: { cookie: `vt_sid=${sid}` } });

  const listar = async (query: string, sid = SID_GESTORA) => {
    const res = await pedir(`/needs${query}`, sid);
    expect(res.status, await res.clone().text()).toBe(200);
    return (await res.json()) as Necesidad[];
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    migrador = migradorConTenant(ORG_UNACH, URL_MIGRADOR);
    // De una sola sentencia: doscientas diez peticiones a la base tardan más que
    // toda la suite junta, y lo que se quiere medir no es la velocidad de insertar.
    // #333 (0085): fila ANTERIOR a la regla — su organización no es una empresa. Ver pruebas/anterior-a-la-regla.ts.
    await migrador.anteriorALaRegla(
      ORG_UNACH,
      `INSERT INTO need (organization_id, created_by, title, description, original_text)
       SELECT $1, $2, $3 || ' necesidad ' || lpad(i::text, 3, '0'),
              'sembrada por listado-con-tope',
              'TEXTO-CRUDO-DE-LA-EMPRESA-' || i
         FROM generate_series(1, $4) AS i`,
      [ORG_UNACH, MARIA_VT_IDENTITY, MARCA, SEMBRADAS],
    );

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_GESTORA, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
      role: "gestor_institucional",
    });
    await svc.registerFixture(SID_REPRESENTANTE, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH_REPRESENTANTE,
      role: "representante_empresarial",
    });
  });

  afterAll(async () => {
    await migrador.query(`DELETE FROM need WHERE title LIKE $1`, [`${MARCA}%`]);
    await migrador.end();
    await app.close();
    await closePool();
  });

  it("el listado respeta el `limit` que se le pide", async () => {
    expect(await listar(`?limit=${TOPE_DE_PRUEBA}`)).toHaveLength(TOPE_DE_PRUEBA);
  });

  it("y NO respeta uno mayor que el tope: ahí manda el tope", async () => {
    // Es el caso del hallazgo. Pedir diez mil filas era la forma de recuperar el
    // comportamiento viejo, y el tope tiene que ganarle a lo que llegue del
    // cliente sin excepciones.
    const filas = await listar("?limit=10000");
    expect(filas.length).toBe(TOPE_DEL_LISTADO);

    // Y hay MÁS de las que caben: sin esto la comprobación de arriba se cumple
    // sola y no mide el tope, mide la semilla.
    const { rows } = await migrador.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM need WHERE title LIKE $1`,
      [`${MARCA}%`],
    );
    expect(Number(rows[0]!.n)).toBeGreaterThan(TOPE_DEL_LISTADO);
  });

  it("una basura en `limit` no lo desactiva: se usa el valor por defecto", async () => {
    // `Number("")` es 0 y `Number("todas")` es NaN: los dos podrían colarse como
    // «sin límite» si el código se fiara del cliente.
    for (const basura of ["", "todas", "-1", "0", "1e9"]) {
      const filas = await listar(`?limit=${encodeURIComponent(basura)}`);
      expect(filas.length, basura).toBeLessThanOrEqual(TOPE_DEL_LISTADO);
      expect(filas.length, basura).toBeGreaterThan(0);
    }
  });

  it("paginar devuelve páginas distintas y sin repetir", async () => {
    const primera = await listar(`?limit=${TOPE_DE_PRUEBA}&offset=0`);
    const segunda = await listar(`?limit=${TOPE_DE_PRUEBA}&offset=${TOPE_DE_PRUEBA}`);

    const ids = new Set(primera.map((n) => n.id));
    for (const n of segunda) expect(ids.has(n.id), `${n.title} repetida`).toBe(false);
  });

  it("el listado NO lleva el texto original; la ficha SÍ", async () => {
    const filas = await listar(`?limit=${TOPE_DE_PRUEBA}`);
    const mia = filas.find((n) => n.title.startsWith(MARCA))!;
    expect(mia, "hace falta una de las sembradas para comparar").toBeTruthy();

    // El mismo dato tenía dos criterios: el CSV lo excluía a mano y el listado lo
    // regalaba. Gana el criterio estricto.
    expect(mia.originalText).toBeUndefined();

    const ficha = (await (await pedir(`/needs/${mia.id}`, SID_GESTORA)).json()) as Necesidad;
    expect(ficha.originalText).toMatch(/^TEXTO-CRUDO-DE-LA-EMPRESA-/);
  });

  it("EL LADO QUE DEBE PASAR: quien tiene el permiso se lleva el catálogo entero", async () => {
    // El tope del listado no puede haber roto la exportación: son dos caminos y
    // dos topes, y el de la exportación es el suyo.
    const res = await pedir("/exports/needs.csv", SID_GESTORA);
    expect(res.status).toBe(200);

    const csv = await res.text();
    const lineas = csv.trim().split(String.fromCharCode(10)).length - 1; // sin la cabecera
    // Más que el tope del listado: es exactamente lo que separa exportar de ver.
    expect(lineas).toBeGreaterThan(TOPE_DEL_LISTADO);
  });

  it("y quien no lo tiene sigue sin poder llevárselo por ninguna de las dos puertas", async () => {
    expect((await pedir("/exports/needs.csv", SID_REPRESENTANTE)).status).toBe(403);

    const porElListado = await listar("?limit=10000", SID_REPRESENTANTE);
    expect(porElListado.length).toBe(TOPE_DEL_LISTADO);
    for (const n of porElListado) expect(n.originalText).toBeUndefined();
  });

  /*
   * EL CORTE SE DICE — añadido el 07-09-2026, por un defecto que duró un día.
   *
   * El tope se puso ayer y se puso MUDO. Lo cazó una prueba de aceptación que
   * llevaba meses en verde: la necesidad de la miel, que es del corpus y por
   * tanto la más vieja, dejó de aparecer en `GET /needs` el día que su
   * organización pasó de cien necesidades. Nadie la borró y nadie la ocultó:
   * simplemente cayó fuera de la primera página, y **cien filas de cien y cien
   * filas de ciento tres se leen exactamente igual**.
   *
   * Un listado que trunca sin decirlo no es una lista corta: es una lista
   * incompleta que parece completa, y quien la lee toma decisiones sobre lo que
   * no está.
   */
  it("dice cuántas hay en total, no sólo cuántas devuelve", async () => {
    const res = await pedir("/needs?limit=10", SID_GESTORA);
    const items = (await res.json()) as Necesidad[];

    expect(items.length).toBe(10);
    const total = Number(res.headers.get("x-total-count"));
    // Esta suite siembra más de 200: si el total fuera el de la página, esto
    // sería 10 y no habría forma de saber que falta nada.
    expect(total).toBeGreaterThan(items.length);
    expect(res.headers.get("x-limit")).toBe("10");
    expect(res.headers.get("x-offset")).toBe("0");
  });

  it("y el total cuenta con LOS MISMOS filtros que la página, no la tabla entera", async () => {
    /*
     * El filtro tiene que ser SELECTIVO de verdad, y la primera versión de este
     * caso no lo era: filtraba por `status=draft`, que en esta base es casi todo,
     * así que «el total respeta el filtro» y «el total ignora el filtro» daban
     * cifras parecidas y las dos pasaban. Lo destapó el sabotaje —quitarle el
     * WHERE al conteo dejaba la suite en verde— y ésa es la única forma de
     * enterarse.
     *
     * Con `?q=` sobre la marca de esta corrida el filtro deja exactamente las
     * sembradas aquí, así que el número es conocido y comparable.
     */
    const res = await pedir(`/needs?q=${MARCA}&limit=5`, SID_GESTORA);
    const conFiltro = Number(res.headers.get("x-total-count"));
    expect(conFiltro).toBe(SEMBRADAS);

    const sinFiltro = Number((await pedir("/needs?limit=5", SID_GESTORA)).headers.get("x-total-count"));
    // Estrictamente menor: la base tiene más necesidades que las de esta corrida.
    // Si el conteo ignorara el filtro, las dos cifras serían la misma.
    expect(conFiltro).toBeLessThan(sinFiltro);

    // Y cuadra con lo que devuelve pedirlas todas con ese mismo filtro: pedir
    // diez mil trae `min(total, tope)`, que es la relación exacta entre las dos
    // cifras, y aquí el total es MAYOR que lo que cabe en una página.
    const todas = await listar(`?q=${MARCA}&limit=10000`, SID_GESTORA);
    expect(todas.length).toBe(Math.min(conFiltro, TOPE_DEL_LISTADO));
  });

  it("el desplazamiento trae la página siguiente, y el total no se mueve", async () => {
    const p1 = await pedir("/needs?limit=5", SID_GESTORA);
    const p2 = await pedir("/needs?limit=5&offset=5", SID_GESTORA);

    const ids1 = ((await p1.json()) as Necesidad[]).map((n) => n.id);
    const ids2 = ((await p2.json()) as Necesidad[]).map((n) => n.id);

    // Sin desempate estable en el ORDER BY, dos páginas pueden repetir filas.
    expect(ids1.filter((id) => ids2.includes(id))).toHaveLength(0);
    expect(p1.headers.get("x-total-count")).toBe(p2.headers.get("x-total-count"));
    expect(p2.headers.get("x-offset")).toBe("5");
  });
});
