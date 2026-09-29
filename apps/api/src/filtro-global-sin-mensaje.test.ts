/**
 * #278 — el filtro global de errores registra el CÓDIGO, nunca el mensaje.
 *
 * Hasta #278, `GlobalExceptionFilter` escribía `mensaje=${exception.message}`
 * en sus dos ramas de log (error no controlado y error tras responder), para
 * cualquier excepción de cualquier ruta. El mensaje de PostgreSQL repite
 * valores de la fila —`Key (email)=(…) already exists`— y el de un proveedor
 * repite lo que se le mandó. Decisión (supervisor, 29-09; `data/privacidad.md`
 * §2): código (VT_* y SQLSTATE), clase, estado HTTP, patrón de ruta y id de
 * correlación. Ni mensaje ni pila.
 *
 * Dos niveles, y hacen falta los dos:
 *
 *  1. Por HTTP, con Nest y Express de verdad: sin eso, «patrón de ruta» sería
 *     lo que el doble dijera que es. Un controlador de prueba lanza un error con
 *     forma de pg (SQLSTATE 23505, un correo en el mensaje) en una ruta con
 *     parámetro; la URL real lleva OTRO correo en la consulta. El log debe traer
 *     el patrón `/:id` y no la URL ni ninguno de los dos correos. Y el
 *     correlationId del log debe ser el mismo que el de la cabecera y el del
 *     envelope: es lo que una persona puede reportar.
 *
 *  2. La rama «tras responder», que por HTTP no se alcanza de forma estable,
 *     con el mismo doble que `filtro-global-tras-responder.test.ts`.
 *
 * MUTACIONES DE CONTROL (hechas a mano el 29-09-2026): devolviendo
 * `mensaje=${exception.message}` a la línea de «no controlado», caen la primera
 * y la tercera (un error tardío escribe las dos líneas); devolviendo sólo
 * `mensaje=${exception?.message ?? exception}` a la de «tras responder», cae la
 * tercera. Las dos, en «el log lleva el correo».
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import {
  Controller,
  Get,
  Module,
  type ArgumentsHost,
  type INestApplication,
  type MiddlewareConsumer,
  type NestModule,
} from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import { Test } from "@nestjs/testing";
import type { AddressInfo } from "node:net";
import { GlobalExceptionFilter } from "./app.module";
import { RequestContextMiddleware } from "./request-context";

const CORREO_EN_MENSAJE = "persona.prueba278@correo.cl";
const CORREO_EN_URL = "otra.prueba278@correo.cl";
const MENSAJE = `duplicate key value violates unique constraint "x_email_key": Key (email)=(${CORREO_EN_MENSAJE}) already exists.`;
const CORRELACION = "prueba-278-correlacion";

/** Con forma de `DatabaseError` de pg: una clase propia, SQLSTATE y el valor en el mensaje. */
class DatabaseError extends Error {
  code = "23505";
  detail = `Key (email)=(${CORREO_EN_MENSAJE}) already exists.`;
}

@Controller("prueba-278")
class ControladorQueFalla {
  @Get(":id")
  fallar(): never {
    throw new DatabaseError(MENSAJE);
  }
}

@Module({
  controllers: [ControladorQueFalla],
  providers: [{ provide: APP_FILTER, useClass: GlobalExceptionFilter }],
})
class ModuloDePrueba implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    // El middleware real: es el que fija el correlationId que el filtro cita.
    consumer.apply(RequestContextMiddleware).forRoutes("*");
  }
}

/** Todo lo que llegó a console.error, incluida la pila si alguien pasara un Error. */
const capturado = (espia: ReturnType<typeof vi.spyOn>) =>
  espia.mock.calls
    .map((c) => c.map((a) => (a instanceof Error ? `${a.message} ${a.stack}` : String(a))).join(" "))
    .join("\n");

describe("#278: el filtro global no registra el mensaje de la excepción", () => {
  let app: INestApplication;
  let baseUrl: string;

  beforeAll(async () => {
    const ref = await Test.createTestingModule({ imports: [ModuloDePrueba] }).compile();
    app = ref.createNestApplication({ logger: false });
    app.setGlobalPrefix("api/v1");
    await app.init();
    await app.listen(0);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await app?.close();
  });

  it("error no controlado por HTTP: código, clase, estado, patrón y correlación; ni correo ni mensaje", async () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let respuesta: Response;
    let log: string;
    try {
      respuesta = await fetch(
        `${baseUrl}/api/v1/prueba-278/abc123?email=${encodeURIComponent(CORREO_EN_URL)}`,
        { headers: { "x-correlation-id": CORRELACION } },
      );
      log = capturado(consola);
    } finally {
      consola.mockRestore();
    }
    const cuerpo = (await respuesta.json()) as { error: { code: string; correlationId: string; message: string } };

    // El cliente, como antes: 500 genérico y el id con el que reportarlo.
    expect(respuesta.status).toBe(500);
    expect(cuerpo.error.code).toBe("VT_INTERNAL_ERROR");
    expect(cuerpo.error.message).not.toContain(CORREO_EN_MENSAJE);
    expect(respuesta.headers.get("x-correlation-id")).toBe(CORRELACION);
    expect(cuerpo.error.correlationId).toBe(CORRELACION);

    expect(log, "el filtro no escribió nada: la prueba no ejerció la rama").toContain("[error-no-controlado]");
    // Lo que NO puede estar.
    expect(log, "el log lleva el correo del mensaje").not.toContain(CORREO_EN_MENSAJE);
    expect(log, "el log lleva el mensaje de la excepción").not.toContain("duplicate key");
    expect(log, "el log lleva la URL real (su consulta trae un correo)").not.toContain(CORREO_EN_URL);
    expect(log, "el log lleva el id real de la URL en vez del patrón").not.toContain("abc123");
    expect(log, "el log lleva la pila").not.toMatch(/\bat \S+ \(/);
    // Lo que SÍ.
    expect(log).toContain("status=500");
    expect(log).toContain("code=VT_INTERNAL_ERROR");
    expect(log, "falta el SQLSTATE").toContain("causa=23505");
    expect(log, "falta la clase").toContain("clase=DatabaseError");
    expect(log, "falta el patrón de ruta").toContain("ruta=GET /api/v1/prueba-278/:id");
    expect(log, "el log y la respuesta no citan el mismo id").toContain(`correlationId=${CORRELACION}`);
  });

  it("una ruta que no existe no deja la URL en ningún log", async () => {
    // El 404 del framework no es error no controlado y no debe escribir; y si
    // alguien lo hiciera escribir, que no sea con la URL (no hay patrón: `-`).
    const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const r = await fetch(`${baseUrl}/api/v1/no-existe/${encodeURIComponent(CORREO_EN_URL)}`);
      expect(r.status).toBe(404);
      expect(capturado(consola)).not.toContain(CORREO_EN_URL);
    } finally {
      consola.mockRestore();
    }
  });

  /*
   * H-B: la rama de «no controlado» se condicionaba a `exception.message`. Un
   * throw SIN mensaje no entraba en ninguna: 500 con código VT_CONFLICT (que al
   * cliente le dice «conflicto, reintenta con otros datos») y ni una línea de
   * log. MUTACIÓN (29-09): con `else if (exception.message)` de vuelta, caen
   * los cuatro casos de abajo (con `undefined`, el propio filtro lanza
   * TypeError al leer `.message`).
   */
  it.each([
    ["new Error() sin mensaje", () => new Error()],
    ["un objeto sin message", () => ({ code: "XX000" })],
    ["una cadena vacía", () => ""],
    ["undefined", () => undefined],
  ])("un throw sin mensaje (%s) → 500 VT_INTERNAL_ERROR y queda en el log", (_n, fabricar) => {
    let enviado: any = null;
    let estado: number | null = null;
    const res: any = {
      headersSent: false,
      getHeader: () => undefined,
      setHeader: () => undefined,
      status: (s: number) => {
        estado = s;
        return res;
      },
      json: (c: unknown) => {
        enviado = c;
        return res;
      },
    };
    const request = { correlationId: CORRELACION, method: "GET", baseUrl: "", route: { path: "/api/v1/x/:id" } };
    const anfitrion = {
      switchToHttp: () => ({ getResponse: () => res, getRequest: () => request }),
    } as unknown as ArgumentsHost;

    const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let log: string;
    try {
      new GlobalExceptionFilter().catch(fabricar(), anfitrion);
      log = capturado(consola);
    } finally {
      consola.mockRestore();
    }
    expect(estado).toBe(500);
    expect(enviado?.error?.code, "un 500 dice «conflicto»").toBe("VT_INTERNAL_ERROR");
    expect(log, "el error sin mensaje no dejó rastro").toContain("[error-no-controlado]");
    expect(log).toContain("ruta=GET /api/v1/x/:id");
    expect(log).toContain(`correlationId=${CORRELACION}`);
  });

  it("error tras responder: tampoco lleva el mensaje", () => {
    const res: any = {
      headersSent: true,
      writableEnded: false,
      status: () => res,
      json: () => {
        throw new Error("no debería escribir");
      },
      end: () => {
        res.writableEnded = true;
      },
    };
    const request = { correlationId: CORRELACION, method: "POST", baseUrl: "", route: { path: "/api/v1/invitaciones" } };
    const anfitrion = {
      switchToHttp: () => ({ getResponse: () => res, getRequest: () => request }),
    } as unknown as ArgumentsHost;

    const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let log: string;
    try {
      new GlobalExceptionFilter().catch(new DatabaseError(MENSAJE), anfitrion);
      log = capturado(consola);
    } finally {
      consola.mockRestore();
    }
    // Un error no controlado que llega tarde escribe DOS líneas: la de «no
    // controlado» y la de «tras responder». Se mira todo el log (ninguna puede
    // llevar el correo) y, aparte, que la segunda existe y trae sus campos: si
    // sólo se mirara el conjunto, la primera taparía una mutación en la segunda.
    const tarde = log.split("\n").filter((l) => l.includes("[error-tras-responder]"));
    expect(tarde, "no dejó constancia del error tardío").toHaveLength(1);
    expect(log, "el log lleva el correo del mensaje").not.toContain(CORREO_EN_MENSAJE);
    expect(log, "el log lleva el mensaje de la excepción").not.toContain("duplicate key");
    expect(tarde[0]).toContain("status=500");
    expect(tarde[0]).toContain("code=VT_INTERNAL_ERROR");
    expect(tarde[0]).toContain("causa=23505");
    expect(tarde[0]).toContain("clase=DatabaseError");
    expect(tarde[0]).toContain("ruta=POST /api/v1/invitaciones");
    expect(tarde[0]).toContain(`correlationId=${CORRELACION}`);
  });
});
