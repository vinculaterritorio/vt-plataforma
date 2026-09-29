/**
 * El derecho de acceso, por HTTP y contra PostgreSQL real — Ley 21.719.
 *
 * Lo que aquí se mide y por qué cada caso existe:
 *
 *  · **Sin sesión, 401.** Una ruta que entrega los datos personales de alguien y
 *    responde a quien no se ha identificado es la peor forma posible de este
 *    fallo.
 *
 *    Y este caso NO prueba que la guardia funcione — se midió, no se supone: se
 *    quitó `@RequirePolicy("self.data.view")` del controlador y **los once tests
 *    de esta suite siguieron en verde**, porque el 401 lo da `exigirIdentidad`.
 *    Quien caza esa omisión es `politicas-cableadas.test.ts`, que lee el metadato
 *    del router real en vez del código de respuesta; con la anotación quitada
 *    falla con «rutas sin @RequirePolicy: GET /api/v1/mis-datos-personales».
 *    Comprobado el 19-09-2026 en las dos direcciones.
 *
 *  · **Con sesión y SIN organización elegida, 200.** Es el caso que motivó la
 *    tercera clase de política. Si esta ruta exigiera contexto activo, quien
 *    acaba de entrar —o a quien le revocaron la membresía— recibiría
 *    VT_CONTEXT_INVALID al pedir sus propios datos, y un derecho se habría
 *    convertido en un privilegio de quien está dentro de una institución.
 *
 *  · **Los datos son de quien pide, y sólo de quien pide.** Se comprueba contra
 *    la base como oráculo externo, y además se comprueba que el nombre de OTRA
 *    persona sembrada no aparece en la respuesta. Lo primero sin lo segundo
 *    pasaría con una consulta sin `WHERE`.
 *
 *  · **Ninguna credencial viva sale.** El `sid` de la sesión con la que se pidió
 *    no puede aparecer en el cuerpo. Si apareciera, esta exportación sería la
 *    forma más cómoda de robar una sesión que existe en el producto.
 *
 *  · **Queda registro, y el registro no es una segunda copia.** Se escribe en
 *    `privacy_request` —no en `audit_event`, ver la migración 0058— y su
 *    `detalle` pasa por el mismo CHECK que prohíbe texto libre.
 *
 *  · **El plazo legal sale VACÍO, y eso es lo correcto.** `responder_antes_de` es
 *    NULL porque la cifra es jurídica y está sin decidir (P-04). El test lo fija
 *    para que el día que alguien ponga un default se entere de que acaba de
 *    tomar una decisión legal.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { MARIA_VT_IDENTITY, RODRIGO_VT_IDENTITY } from "./mocks/mock-corpus";
import { COLUMNAS_SERVIDAS } from "./modules/privacidad/datos-personales.service";
import { INVENTARIO } from "./modules/privacidad/inventario-personal";
import { escucharEnLoopback } from "./pruebas/escuchar";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

/** Sesión SIN organización ni membresía: es el caso que importa probar. */
const SID_SIN_CONTEXTO = "5e000000-0000-4000-8000-0000000d4001";

describe("El inventario y la exportación no se separan", () => {
  /*
   * Esta es la costura de todo el diseño. `check-inventario-personal.mjs` ata el
   * inventario al esquema vivo; estas dos pruebas atan la EXPORTACIÓN al
   * inventario. Sin ellas, alguien clasifica una columna nueva como alcanzable,
   * la puerta se pone verde, y la exportación sigue sin servirla: el mapa diría
   * que está cubierto y no lo estaría.
   */
  const alcanzables = INVENTARIO.filter((e) => e.alcance === "por-identidad").map(
    (e) => `${e.tabla}.${e.columna}`,
  );

  it("todo lo que el inventario declara alcanzable, la exportación lo sirve", () => {
    const sinServir = alcanzables.filter((c) => !COLUMNAS_SERVIDAS.includes(c));
    expect(
      sinServir,
      "el inventario dice que estas columnas se alcanzan por identidad y " +
        "reunirDatosPersonales no las consulta. Escribe la consulta o cambia su alcance",
    ).toEqual([]);
  });

  it("y la exportación no dice servir nada que el inventario no clasifique", () => {
    const deMas = COLUMNAS_SERVIDAS.filter((c) => !alcanzables.includes(c));
    expect(
      deMas,
      "COLUMNAS_SERVIDAS nombra columnas que el inventario no clasifica como " +
        "alcanzables por identidad. Un nombre de más aquí es cobertura falsa",
    ).toEqual([]);
  });
});

describe("GET /mis-datos-personales", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: Pool;

  const pedir = (sid?: string) =>
    fetch(`${baseUrl}/api/v1/mis-datos-personales`, {
      headers: sid ? { cookie: `vt_sid=${sid}` } : {},
    });

  const limpiar = async () => {
    await migrador.query(`DELETE FROM privacy_request WHERE vt_identity_id = $1`, [
      MARIA_VT_IDENTITY,
    ]);
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    migrador = new Pool({ connectionString: URL_MIGRADOR, max: 1 });
    await limpiar();

    // Sin `organizationId` ni `membershipId`: la sesión existe y no tiene contexto.
    await app.get(SessionService).registerFixture(SID_SIN_CONTEXTO, {
      identityId: MARIA_VT_IDENTITY,
    });
  });

  afterAll(async () => {
    await limpiar();
    await migrador.end();
    await app.close();
    await closePool();
  });

  it("sin sesión responde 401 y no filtra ni un campo", async () => {
    const res = await pedir();
    expect(res.status).toBe(401);
    const cuerpo = await res.text();
    expect(cuerpo).not.toContain("full_name");
    expect(cuerpo).not.toContain("María");
  });

  it("con sesión SIN organización elegida responde 200: el derecho no depende del contexto", async () => {
    const res = await pedir(SID_SIN_CONTEXTO);
    expect(res.status).toBe(200);
  });

  it("se sirve como archivo, no como página", async () => {
    const res = await pedir(SID_SIN_CONTEXTO);
    expect(res.headers.get("content-disposition")).toMatch(/^attachment; filename="mis-datos-/);
  });

  it("trae el nombre que la base tiene para esa identidad, y no otro", async () => {
    const oraculo = await migrador.query<{ full_name: string }>(
      `SELECT p.full_name FROM person p JOIN vt_identity i ON i.person_id = p.id WHERE i.id = $1`,
      [MARIA_VT_IDENTITY],
    );
    const esperado = oraculo.rows[0]!.full_name;

    const res = await pedir(SID_SIN_CONTEXTO);
    const datos = (await res.json()) as {
      identidad: string;
      persona: { full_name: string } | null;
    };
    expect(datos.identidad).toBe(MARIA_VT_IDENTITY);
    expect(datos.persona?.full_name).toBe(esperado);
  });

  it("NO trae a nadie más: el nombre de otra persona sembrada no aparece", async () => {
    const otra = await migrador.query<{ full_name: string }>(
      `SELECT p.full_name FROM person p JOIN vt_identity i ON i.person_id = p.id WHERE i.id = $1`,
      [RODRIGO_VT_IDENTITY],
    );
    const ajeno = otra.rows[0]!.full_name;

    const res = await pedir(SID_SIN_CONTEXTO);
    const texto = await res.text();
    /*
     * Se busca en el TEXTO y no en un campo concreto a propósito: una consulta
     * sin `WHERE` metería el nombre ajeno en cualquier sección, y comprobar sólo
     * `persona` dejaría pasar la fuga por `membresias` o por `capacidades`.
     */
    expect(texto).not.toContain(ajeno);
  });

  it("no lleva dentro la credencial de la sesión con la que se pidió", async () => {
    const res = await pedir(SID_SIN_CONTEXTO);
    const texto = await res.text();
    expect(texto).not.toContain(SID_SIN_CONTEXTO);
    expect(texto).not.toContain("sid_hash");
  });

  it("dice en voz alta lo que NO puede entregar", async () => {
    const res = await pedir(SID_SIN_CONTEXTO);
    const datos = (await res.json()) as {
      pendientes: {
        columnasDeAutoria: string[];
        sinIdentidadQueLasAlcance: string[];
        porque: string;
      };
    };
    // El hueco viaja hasta la persona. Callarlo sería la peor respuesta posible.
    expect(datos.pendientes.sinIdentidadQueLasAlcance.length).toBeGreaterThan(0);
    expect(datos.pendientes.columnasDeAutoria.length).toBeGreaterThan(0);
    expect(datos.pendientes.porque).toMatch(/P-04/);
  });

  it("deja registro de la solicitud, sin plazo y sin texto libre", async () => {
    await limpiar();
    const res = await pedir(SID_SIN_CONTEXTO);
    expect(res.status).toBe(200);

    const filas = await migrador.query<{
      derecho: string;
      canal: string;
      estado: string;
      respondida_en: Date | null;
      responder_antes_de: Date | null;
      detalle: Record<string, unknown>;
    }>(
      `SELECT derecho, canal, estado, respondida_en, responder_antes_de, detalle
         FROM privacy_request WHERE vt_identity_id = $1`,
      [MARIA_VT_IDENTITY],
    );
    expect(filas.rowCount).toBe(1);
    const fila = filas.rows[0]!;
    expect(fila.derecho).toBe("acceso");
    expect(fila.canal).toBe("portal");
    expect(fila.estado).toBe("atendida");
    expect(fila.respondida_en).not.toBeNull();

    /*
     * VACÍO, y el test lo exige. El plazo de respuesta es una cifra legal sin
     * decidir (A4-OI-011 / P-04). El día que alguien le ponga un default, este
     * test se pondrá rojo y quien lo arregle sabrá que está tomando una decisión
     * jurídica, no ajustando un campo.
     */
    expect(fila.responder_antes_de).toBeNull();

    // Contadores, nunca contenido. Es el contrato de `audit_event.detail`.
    expect(Object.keys(fila.detalle).sort()).toEqual(["cortadas", "organizaciones", "secciones"]);
    for (const v of Object.values(fila.detalle)) expect(typeof v).toBe("number");
  });

  it("cada petición deja SU apunte: dos accesos, dos filas", async () => {
    await limpiar();
    await pedir(SID_SIN_CONTEXTO);
    await pedir(SID_SIN_CONTEXTO);
    const n = await migrador.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM privacy_request WHERE vt_identity_id = $1`,
      [MARIA_VT_IDENTITY],
    );
    expect(n.rows[0]!.n).toBe("2");
  });
});
