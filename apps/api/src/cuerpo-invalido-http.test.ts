/**
 * #278 (QA de #219) — un cuerpo demasiado grande o mal formado es un error del
 * CLIENTE, no del servidor.
 *
 * El lector del cuerpo de Express rechaza estos envíos antes de llegar a ningún
 * controlador, con errores de http-errors que no son `HttpException`. El filtro
 * global los trataba como no controlados: 500 VT_INTERNAL_ERROR, «Error interno
 * del servidor». Ahora: 413 / 400 con un mensaje que dice qué pasó y qué hacer,
 * y el log con código, clase, estado, ruta y correlación, sin el mensaje de la
 * librería (el de `entity.parse.failed` cita un trozo del cuerpo).
 *
 * Camino REAL: la aplicación entera (`AppModule`) con el lector del cuerpo que
 * Nest monta por defecto —el mismo que `main.ts`, que no lo configura—, contra
 * `POST /api/v1/needs` sin sesión. El lector corre ANTES que la sesión y que la
 * guarda, así que la respuesta la decide él: sin el arreglo, 500.
 *
 * MUTACIÓN DE CONTROL (hecha a mano): quitando la rama `errorDeCuerpo` del
 * filtro, las dos primeras pruebas caen en «500».
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { Test } from "@nestjs/testing";
import { BadRequestException, type INestApplication } from "@nestjs/common";
import type { AddressInfo } from "node:net";
import { closePool } from "@vt/auth";
import { AppModule, GlobalExceptionFilter } from "./app.module";

const CORRELACION = "prueba-278-cuerpo";
const CORREO = "persona.prueba278@correo.cl";

type Envelope = { error: { code: string; message: string; correlationId: string } };

describe("#278: cuerpo demasiado grande o mal formado → 4xx con mensaje, no 500", () => {
  let app: INestApplication;
  let baseUrl: string;

  beforeAll(async () => {
    const ref = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = ref.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await app.listen(0);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await app?.close();
    await closePool();
  });

  /** POST con `console.warn` y `console.error` interceptados. */
  async function enviar(cuerpo: string, tipo = "application/json") {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const r = await fetch(`${baseUrl}/api/v1/needs`, {
        method: "POST",
        headers: { "content-type": tipo, "x-correlation-id": CORRELACION },
        body: cuerpo,
      });
      const log = [...aviso.mock.calls, ...error.mock.calls].map((c) => c.map(String).join(" ")).join("\n");
      return { r, envelope: (await r.json()) as Envelope, log };
    } finally {
      aviso.mockRestore();
      error.mockRestore();
    }
  }

  it("un arreglo de 500.000 elementos → 413 con qué hacer, no 500", async () => {
    const { r, envelope, log } = await enviar(JSON.stringify({ items: new Array(500_000).fill(0) }));

    expect(r.status, "un cuerpo demasiado grande sigue saliendo como error del servidor").toBe(413);
    expect(envelope.error.code).toBe("VT_VALIDATION_FAILED");
    expect(envelope.error.message).toMatch(/demasiado grande/);
    expect(envelope.error.message).toMatch(/Divide el contenido/);
    expect(envelope.error.correlationId).toBe(CORRELACION);
    // El lector del cuerpo rechaza antes que el middleware de contexto: la
    // cabecera la pone el filtro, con el mismo id que el envelope.
    expect(r.headers.get("x-correlation-id")).toBe(CORRELACION);

    expect(log).toContain("[error-de-cuerpo]");
    expect(log, "sigue registrándose como no controlado").not.toContain("[error-no-controlado]");
    expect(log).toContain("status=413");
    expect(log).toContain("causa=entity.too.large");
    expect(log).toContain("clase=PayloadTooLargeError");
    expect(log).toContain(`correlationId=${CORRELACION}`);
    expect(log, "el log lleva el mensaje de la librería").not.toContain("request entity too large");
  });

  it("100.000 claves → 413", async () => {
    const claves: Record<string, number> = {};
    for (let i = 0; i < 100_000; i++) claves[`k${i}`] = i;
    const { r, envelope } = await enviar(JSON.stringify(claves));
    expect(r.status).toBe(413);
    expect(envelope.error.code).toBe("VT_VALIDATION_FAILED");
  });

  it("JSON mal formado → 400 con qué hacer; ni el mensaje ni el trozo del cuerpo salen", async () => {
    const { r, envelope, log } = await enviar(`{"title": "${CORREO}", `);

    expect(r.status, "un JSON roto sigue saliendo como error del servidor").toBe(400);
    expect(envelope.error.code).toBe("VT_VALIDATION_FAILED");
    expect(envelope.error.message).toMatch(/formato válido/);
    expect(envelope.error.message).not.toContain(CORREO);

    expect(envelope.error.message, "sale el mensaje del analizador de V8").not.toMatch(
      /Unexpected|JSON at position|Expected|is not valid JSON/,
    );
    expect(envelope.error.correlationId).toBe(CORRELACION);
    expect(r.headers.get("x-correlation-id")).toBe(CORRELACION);

    expect(log).toContain("status=400");
    // Nest ya lo convirtió en BadRequestException antes del filtro: el `type`
    // de body-parser se perdió, y la causa es la que se le da aquí.
    expect(log).toContain("causa=peticion.mal.formada");
    expect(log, "el log lleva el cuerpo de la persona").not.toContain(CORREO);
    expect(log, "el log lleva el mensaje del analizador").not.toMatch(/Unexpected|JSON at position|Expected/);
  });

  it("un 400 legítimo de un controlador conserva su mensaje (la regla es «antes de la ruta»)", async () => {
    // El lado que NO debe cambiar: una BadRequestException con la ruta ya
    // resuelta —lo que lanzan un controlador, un pipe o una guarda— sigue
    // diciendo su propio mensaje. Sin esta prueba, reemplazar TODOS los 400
    // pasaría las de arriba.
    let enviado: any = null;
    const res: any = {
      headersSent: false,
      getHeader: () => "ya-puesta",
      setHeader: () => undefined,
      status: () => res,
      json: (c: unknown) => {
        enviado = c;
        return res;
      },
    };
    const anfitrion: any = {
      switchToHttp: () => ({
        getResponse: () => res,
        getRequest: () => ({ correlationId: CORRELACION, route: { path: "/api/v1/needs" }, method: "POST" }),
      }),
    };
    new GlobalExceptionFilter().catch(new BadRequestException("El título es obligatorio."), anfitrion);
    expect(enviado?.error?.message).toBe("El título es obligatorio.");
  });

  it("y un cuerpo normal sigue su camino (sin sesión: 401, no 400 ni 413)", async () => {
    const { r } = await enviar(JSON.stringify({ title: "x" }));
    expect(r.status).toBe(401);
  });
});
