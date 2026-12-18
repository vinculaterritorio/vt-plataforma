/**
 * El interceptor de idempotencia frente a un handler que responde POR SU CUENTA.
 *
 * ─────────────────────────────────────────────────── QUÉ SE ROMPIÓ, Y CÓMO SE VIO
 *
 * Encontrado el 09-09-2026 levantando el producto y usándolo, no leyéndolo:
 * cambiar de organización POR SEGUNDA VEZ desde la interfaz **mataba el proceso
 * del API entero**, y con él las peticiones en vuelo de todos los demás.
 *
 * La cadena, medida en el log:
 *
 *   1. `apps/web/src/services/api.ts` manda `Idempotency-Key` en TODO POST.
 *   2. `activateContext` es el único POST con `@Res()`: escribe la respuesta él
 *      mismo y «devuelve» el objeto `Response` de Express, que no es un cuerpo.
 *   3. El interceptor guarda lo que devuelve el handler con `JSON.stringify`, y
 *      `Response` es circular —«property 'socket' closes the circle»—: lanza.
 *   4. Para entonces la respuesta YA SALIÓ, así que el filtro global intenta
 *      escribir otra vez, Node lanza `ERR_HTTP_HEADERS_SENT` desde dentro del
 *      filtro, y ese throw no lo recoge nadie: el proceso muere.
 *
 * Por qué la PRIMERA activación no lo dispara: el interceptor exige
 * `ctx.organizationId`, y una sesión recién abierta no tiene contexto todavía.
 * Hace falta ya estar dentro de una organización para poder cambiar a otra. Por
 * eso ninguna suite lo cazó: todas activan una sola vez.
 *
 * ─────────────────────────────────── POR QUÉ SE MIDE EL RECHAZO Y NO SÓLO EL 200
 *
 * Ésta es la parte que casi se me escapa. **El cliente recibe 200 igual**: los
 * encabezados ya habían viajado, así que el 500 del filtro no llega al cable. Un
 * test que sólo mirara `status` y el cuerpo PASABA con el defecto puesto —lo
 * comprobé—, y el servidor se moría a continuación.
 *
 * Lo que hay que medir es el rechazo sin dueño, porque es lo que Node convierte
 * en muerte del proceso. De ahí el oyente de `unhandledRejection`.
 *
 * ────────────────────────────────────────────────────────── Y EL OTRO LADO
 *
 * El arreglo hace que el interceptor se aparte cuando el handler ya respondió.
 * Apartarse de más sería romper la idempotencia para todo el mundo y no se
 * notaría: por eso la segunda prueba comprueba que un POST normal con la misma
 * clave SIGUE devolviendo la respuesta archivada en vez de ejecutarse dos veces.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { Test } from "@nestjs/testing";
import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import {
  MARIA_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_MARIA_ST_NUBLE,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  RODRIGO_VT_IDENTITY,
  ORG_ST_NUBLE,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

/*
 * LAS CLAVES SE SORTEAN EN CADA CORRIDA, Y ESTO ERA UN DEFECTO DE LA PRUEBA.
 *
 * `idempotency_record` vive 24 horas en la base y la base del repo no se tira
 * entre corridas. Con claves fijas, la PRIMERA corrida verde archivaba la
 * respuesta y todas las siguientes la recuperaban sin llegar a ejecutar nada:
 * la comprobación de abajo salía verde con el código saboteado. Lo comprobé —
 * apagué el arreglo entero y siguió pasando.
 *
 * Una prueba que no puede ponerse roja no prueba nada, así que la clave es nueva
 * cada vez: dentro de la corrida es la misma —que es lo que se mide— y entre
 * corridas no se hereda.
 */
const CLAVE_ENTRAR = `vt-activar-${randomUUID()}`;
const CLAVE_CAMBIAR = `vt-cambiar-${randomUUID()}`;
const CLAVE_NECESIDAD = `vt-necesidad-${randomUUID()}`;

const SID_INICIAL = "1de00000-0000-4000-8000-00000000c001";
// Rodrigo y no María: crear necesidades es de la industria, y en la
// organización donde acaba la primera prueba María es gestora. El 403 que
// devuelve —«el ingreso de necesidades corresponde a la industria»— es correcto
// y no tiene nada que ver con lo que aquí se mide.
const SID_RODRIGO = "1de00000-0000-4000-8000-00000000c002";

describe("idempotencia · un handler que responde por su cuenta no puede tumbar el API", () => {
  let app: INestApplication;
  let baseUrl: string;

  /** Lo que Node convertiría en muerte del proceso si nadie lo recoge. */
  const sinDueno: unknown[] = [];
  const anotar = (razon: unknown) => void sinDueno.push(razon);

  /** Lo que el servidor dice que le pasó, aunque al cliente le respondiera bien. */
  const registrado: string[] = [];
  let espia: ReturnType<typeof vi.spyOn>;

  /** El sid nuevo que deja la activación: cambiar de contexto rota el identificador. */
  const sidDeLaCookie = (respuesta: Response): string => {
    const cookie = respuesta.headers.get("set-cookie") ?? "";
    const m = /vt_sid=([^;]+)/.exec(cookie);
    expect(m, "la activación no devolvió cookie nueva").not.toBeNull();
    return m![1]!;
  };

  const activar = (sid: string, membershipId: string, clave?: string) =>
    fetch(`${baseUrl}/api/v1/contexts/actions/activate`, {
      method: "POST",
      headers: {
        cookie: `vt_sid=${sid}`,
        "content-type": "application/json",
        ...(clave ? { "Idempotency-Key": clave } : {}),
      },
      body: JSON.stringify({ membershipId }),
    });

  beforeAll(async () => {
    process.on("unhandledRejection", anotar);
    // Se envuelve en vez de silenciarse: si algo falla de verdad quiero verlo en
    // la salida de la prueba, no sólo contarlo.
    const original = console.error.bind(console);
    espia = vi.spyOn(console, "error").mockImplementation((...partes: unknown[]) => {
      registrado.push(partes.map(String).join(" "));
      original(...(partes as []));
    });

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    const sesiones = app.get(SessionService);
    await sesiones.registerFixture(SID_INICIAL, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
    });
    await sesiones.registerFixture(SID_RODRIGO, {
      identityId: RODRIGO_VT_IDENTITY,
      displayName: "Rodrigo Pérez",
    });
  });

  afterAll(async () => {
    process.off("unhandledRejection", anotar);
    espia.mockRestore();
    await app.close();
    await closePool();
  });

  it("cambiar de organización con Idempotency-Key responde 200 y no deja un rechazo sin dueño", async () => {
    // Primera activación: la sesión aún no tiene organización, así que el
    // interceptor se aparta solo. No es el caso que falla; es el que hace falta
    // para LLEGAR al que falla.
    const primera = await activar(SID_INICIAL, MEMBERSHIP_MARIA_UNACH, CLAVE_ENTRAR);
    expect(primera.status, "no se pudo entrar a la primera organización").toBe(200);

    // Y ahora el cambio de verdad: ya hay organización en el contexto, la clave
    // va en la cabecera y el interceptor SÍ entra.
    const segunda = await activar(
      sidDeLaCookie(primera),
      MEMBERSHIP_MARIA_ST_NUBLE,
      CLAVE_CAMBIAR,
    );

    expect(segunda.status, "el cambio de contexto con clave no respondió 200").toBe(200);
    const cuerpo = (await segunda.json()) as { activeContext: { organizationId: string } };
    expect(
      cuerpo.activeContext?.organizationId,
      "respondió 200 pero no dejó el contexto donde se pidió",
    ).toBe(ORG_ST_NUBLE);

    // El rechazo llega DESPUÉS de que la respuesta haya viajado —el handler ya
    // contestó y lo que revienta es trabajo posterior—, así que hay que darle
    // sitio antes de contarlo. Sin esta espera la prueba pasaría con el defecto.
    await new Promise((listo) => setTimeout(listo, 300));
    expect(
      sinDueno.map((e) => (e as Error)?.message ?? String(e)),
      "quedó un rechazo sin dueño: en producción esto se lleva el proceso entero",
    ).toEqual([]);

    // Y ADEMÁS, que no haya fallado nada del lado del servidor. Esta
    // comprobación no sobra: son DOS defectos encadenados y cada uno se arregla
    // por su lado. Con sólo el filtro arreglado, el interceptor sigue lanzando
    // en cada cambio de contexto —el proceso ya no muere, pero se ejecuta un
    // camino de error en una operación que salió bien— y la comprobación de
    // arriba se pone verde igual. Lo comprobé saboteando: pasaba.
    expect(
      registrado.filter((l) => l.includes("[error-tras-responder]") || l.includes("[error-no-controlado]")),
      "el cambio de contexto respondió 200 pero por dentro falló",
    ).toEqual([]);

    // Y el servidor sigue atendiendo.
    const sigueVivo = await fetch(`${baseUrl}/api/v1/session`, {
      headers: { cookie: `vt_sid=${sidDeLaCookie(segunda)}` },
    });
    expect(sigueVivo.status, "el API dejó de responder después del cambio").toBe(200);
  });

  it("y la idempotencia sigue viva donde sí tiene sentido: la misma clave no crea dos necesidades", async () => {
    // El otro lado del arreglo. Apartarse de más —dejar de archivar SIEMPRE—
    // rompería la idempotencia de todo el producto sin que nada se pusiera rojo.
    // Aquí el handler NO usa `@Res()`: devuelve un cuerpo de verdad, y por tanto
    // el interceptor debe seguir guardándolo y repitiéndolo.
    const entrada = await activar(SID_RODRIGO, MEMBERSHIP_RODRIGO_AGRICOLA);
    expect(entrada.status, "Rodrigo no pudo entrar a su organización").toBe(200);
    const sid = sidDeLaCookie(entrada);

    const clave = CLAVE_NECESIDAD;
    const cuerpo = JSON.stringify({ communeCut: "16301", sectorCode: "salud", title: "Necesidad para medir la idempotencia" });
    const crear = () =>
      fetch(`${baseUrl}/api/v1/needs`, {
        method: "POST",
        headers: {
          cookie: `vt_sid=${sid}`,
          "content-type": "application/json",
          "Idempotency-Key": clave,
        },
        body: cuerpo,
      });

    const primera = await crear();
    expect(primera.status, "no se pudo crear la necesidad de la prueba").toBe(201);
    const uno = (await primera.json()) as { id: string };

    const repetida = await crear();
    expect(repetida.status, "el reintento no conservó el estado original").toBe(201);
    const dos = (await repetida.json()) as { id: string };

    expect(
      dos.id,
      "el mismo Idempotency-Key creó una segunda necesidad: la idempotencia dejó de archivar",
    ).toBe(uno.id);
  });
});
