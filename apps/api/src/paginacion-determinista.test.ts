/**
 * Paginar no puede repetir ni perder filas — #98.
 *
 * ───────────────────────────────────────────────────── QUÉ SE ROMPÍA
 *
 * Los cinco listados que #93 paginó ordenaban por columnas con repetidos
 * —`legal_name`, `closes_on`, `updated_at`, `created_at`— y ninguno tenía
 * desempate. PostgreSQL **no promete** un orden estable entre filas empatadas:
 * con `LIMIT`/`OFFSET`, la misma fila puede salir en la página 1 y otra vez en
 * la 2, mientras una tercera no sale en ninguna.
 *
 * Y empatan a menudo, no en teoría: varias capacidades creadas en la misma
 * importación comparten organización y se ordenan por `o.legal_name`, que es el
 * mismo valor para todas las de un inquilino.
 *
 * ────────────────────────────────────── POR QUÉ ESTA PRUEBA Y NO OTRA
 *
 * Comprobar que el SQL contiene «, c.id» sería una prueba de la implementación:
 * pasa aunque el orden siga roto y falla en cuanto alguien renombre un alias.
 * Aquí se pagina de verdad, con filas construidas para empatar, y se compara el
 * conjunto: **la unión de las páginas tiene que ser exactamente el universo, sin
 * repetidos**. Eso es lo que le importa a quien mira la pantalla.
 *
 * Se prueba sobre capacidades porque su orden —nombre de la organización— es el
 * que empata más fácil; el desempate se añadió a los cinco a la vez.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import {
  MARIA_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  ORG_UNACH,
} from "./mocks/mock-corpus";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { escucharEnLoopback } from "./pruebas/escuchar";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID = "5f000000-0000-4000-8000-0000000098a1";
const MARCA = "PAG98";
/** Impares a propósito: con páginas de 2 y 7 filas, la última va incompleta. */
const CUANTAS = 7;
const POR_PAGINA = 2;

describe("#98 · paginar no repite ni pierde filas", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;

  const pedir = (ruta: string) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      headers: { cookie: `vt_sid=${SID}`, "content-type": "application/json" },
    });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    migrador = migradorConTenant(ORG_UNACH, URL_MIGRADOR);
    await app.get(SessionService).registerFixture(SID, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
    });

    /*
     * Siete capacidades del MISMO inquilino: todas comparten `o.legal_name`, que
     * es la primera columna del orden. Sin desempate, el motor puede devolverlas
     * en cualquier orden y cada `OFFSET` mira una baraja distinta.
     */
    await migrador.query(`DELETE FROM capability WHERE title LIKE $1`, [`${MARCA}%`]);
    for (let i = 0; i < CUANTAS; i++) {
      await migrador.query(
        `INSERT INTO capability (organization_id, subject_type, title, visibility, created_by)
         VALUES ($1, 'organizacion', $2, 'institucional', $3)`,
        [ORG_UNACH, `${MARCA} capacidad ${i}`, MARIA_VT_IDENTITY],
      );
    }
  }, 60_000);

  afterAll(async () => {
    await migrador.query(`DELETE FROM capability WHERE title LIKE $1`, [`${MARCA}%`]);
    await migrador.end();
    await app?.close();
    await closePool();
  });

  it("recorrer todas las páginas devuelve el universo exacto, sin repetidos", async () => {
    const completa = await pedir(`/capabilities?limit=200`);
    expect(completa.status).toBe(200);
    const universo = ((await completa.json()) as { id: string; title: string }[])
      .filter((c) => c.title?.startsWith(MARCA))
      .map((c) => c.id);
    expect(universo.length, "el seed no llegó").toBe(CUANTAS);

    /*
     * Se recorre el listado ENTERO hasta agotarlo, no los primeros `CUANTAS`
     * registros. La cota anterior —`offset < universo.length + POR_PAGINA`— daba
     * por hecho que la tabla contenía solo la semilla de esta prueba, y con
     * páginas de 2 eso son los diez primeros registros y nada más.
     *
     * Pero `/capabilities` cruza el inquilino a propósito: el listado trae las
     * capacidades de todas las instituciones, ordenadas por `o.legal_name`.
     * Medido el 16-09-2026: 53 filas, 51 de «Universidad Adventista de Chile»,
     * que ordena ANTES que la institución de la semilla. Las siete filas PAG98
     * caían más allá del offset 53, el bucle no llegaba, y la prueba las
     * declaraba «perdidas» — un rojo que no era del producto (#151).
     *
     * La cota nunca fue correcta: solo era invisible mientras la base de
     * desarrollo tenía poco más que esta semilla.
     */
    const recogidas: string[] = [];
    /** Cinturón: si el listado no se agotara, esto falla diciendo por qué. */
    const TOPE_DE_PAGINAS = 1_000;
    let paginas = 0;
    for (let offset = 0; ; offset += POR_PAGINA) {
      const r = await pedir(`/capabilities?limit=${POR_PAGINA}&offset=${offset}`);
      expect(r.status).toBe(200);
      const pagina = (await r.json()) as { id: string; title: string }[];
      recogidas.push(...pagina.filter((c) => c.title?.startsWith(MARCA)).map((c) => c.id));
      if (pagina.length < POR_PAGINA) break;
      paginas += 1;
      expect(paginas, `el listado no se agota tras ${TOPE_DE_PAGINAS} páginas`).toBeLessThan(
        TOPE_DE_PAGINAS,
      );
    }

    const repetidas = recogidas.filter((id, i) => recogidas.indexOf(id) !== i);
    expect(repetidas, `filas devueltas en más de una página: ${repetidas.join(", ")}`).toEqual([]);

    const perdidas = universo.filter((id) => !recogidas.includes(id));
    expect(perdidas, `filas que no salieron en ninguna página: ${perdidas.join(", ")}`).toEqual([]);

    expect(new Set(recogidas).size).toBe(CUANTAS);
  }, 60_000);

  it("la misma página pedida dos veces devuelve lo mismo", async () => {
    // Un orden no determinista tampoco es estable entre peticiones idénticas:
    // recargar la pantalla podía cambiar lo que se veía sin que nada cambiara.
    const uno = (await (await pedir(`/capabilities?limit=3&offset=2`)).json()) as { id: string }[];
    const dos = (await (await pedir(`/capabilities?limit=3&offset=2`)).json()) as { id: string }[];
    expect(uno.map((c) => c.id)).toEqual(dos.map((c) => c.id));
  }, 60_000);
});
