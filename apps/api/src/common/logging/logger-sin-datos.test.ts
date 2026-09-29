/**
 * #278 (H-A) — el registro operacional de cada petición lleva el CÓDIGO y el
 * PATRÓN de la ruta, nunca el mensaje del error ni el camino real.
 *
 * `LoggerMiddleware` escribía, por cada respuesta >= 400, `errorMessage` —el
 * mensaje del envelope— y `endpoint` = `originalUrl` sin la consulta. El
 * mensaje de un 4xx puede repetir lo que la persona escribió, y el camino
 * lleva ids y lo que quien llama quiera poner en él (un correo en `/:id`).
 *
 * Por HTTP, con Express y Nest de verdad y los dos middlewares en el orden de
 * `AppModule` (contexto, luego registro). Sin base de datos: sin cookie, el
 * middleware de contexto no consulta nada.
 *
 * MUTACIONES DE CONTROL (hechas a mano el 29-09-2026):
 *  - devolver `errorMessage: data.error.message` → cae la primera («el
 *    registro lleva el correo del mensaje»);
 *  - devolver `endpoint: ruta` (el camino real) → caen la primera y la segunda
 *    («el registro lleva el camino real»).
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import {
  BadRequestException,
  Controller,
  Get,
  Module,
  type INestApplication,
  type MiddlewareConsumer,
  type NestModule,
} from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import { Test } from "@nestjs/testing";
import type { AddressInfo } from "node:net";
import { GlobalExceptionFilter } from "../../app.module";
import { RequestContextMiddleware } from "../../request-context";
import { LoggerMiddleware } from "./logger.middleware";
import { caminoSinDatos } from "./linea-de-error";

const CORREO_MENSAJE = "persona.prueba278@correo.cl";
const CORREO_CAMINO = "otra.prueba278@correo.cl";

@Controller("prueba-278-log")
class ControladorQueRechaza {
  @Get(":id")
  rechazar(): never {
    throw new BadRequestException(`El correo ${CORREO_MENSAJE} no es válido.`);
  }
}

@Module({
  controllers: [ControladorQueRechaza],
  providers: [{ provide: APP_FILTER, useClass: GlobalExceptionFilter }],
})
class ModuloDePrueba implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(RequestContextMiddleware).forRoutes("*").apply(LoggerMiddleware).forRoutes("*");
  }
}

describe("#278 H-A: el registro operacional no lleva mensaje ni camino real", () => {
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

  /** GET con console.log interceptado; devuelve las entradas JSON del registro. */
  async function pedir(camino: string) {
    const espia = vi.spyOn(console, "log").mockImplementation(() => undefined);
    try {
      const r = await fetch(`${baseUrl}${camino}`);
      await r.text();
      const crudo = espia.mock.calls.map((c) => c.map(String).join(" ")).join("\n");
      const entradas = espia.mock.calls
        .map((c) => {
          try {
            return JSON.parse(String(c[0])) as Record<string, unknown>;
          } catch {
            return null;
          }
        })
        .filter((e): e is Record<string, unknown> => e !== null && "endpoint" in e);
      return { r, crudo, entradas };
    } finally {
      espia.mockRestore();
    }
  }

  it("un 400 con un correo en el mensaje y otro en el camino: código y patrón, nada más", async () => {
    const { r, crudo, entradas } = await pedir(
      `/api/v1/prueba-278-log/${encodeURIComponent(CORREO_CAMINO)}?email=${encodeURIComponent(CORREO_CAMINO)}`,
    );
    expect(r.status).toBe(400);
    expect(entradas, "el middleware no escribió su entrada: la prueba no midió nada").toHaveLength(1);

    expect(crudo, "el registro lleva el correo del mensaje").not.toContain(CORREO_MENSAJE);
    expect(crudo, "el registro lleva el camino real").not.toContain(CORREO_CAMINO);
    expect(crudo, "el registro lleva el camino real").not.toContain(encodeURIComponent(CORREO_CAMINO));
    expect(crudo, "el registro lleva el mensaje").not.toContain("no es válido");

    const [e] = entradas;
    expect(e!.errorCode).toBe("VT_VALIDATION_FAILED");
    expect(e!.endpoint).toBe("/api/v1/prueba-278-log/:id");
    expect(e!.status).toBe(400);
    expect(e).not.toHaveProperty("errorMessage");
  });

  it("un 404 sin ruta resuelta: el camino reducido, sin el correo", async () => {
    const { r, crudo, entradas } = await pedir(`/api/v1/no-existe/${encodeURIComponent(CORREO_CAMINO)}`);
    expect(r.status).toBe(404);
    expect(entradas).toHaveLength(1);
    expect(crudo).not.toContain(CORREO_CAMINO);
    expect(entradas[0]!.endpoint).toBe("/api/v1/no-existe/:param");
    expect(entradas[0]!.errorCode).toBe("VT_NOT_FOUND");
  });

  it("caminoSinDatos: palabras y versión se quedan; ids, números y correos no", () => {
    expect(caminoSinDatos("/api/v1/needs/3fa85f64-5717-4562-b3fc-2c963f66afa6?x=1")).toBe(
      "/api/v1/needs/:param",
    );
    expect(caminoSinDatos("/api/v1/admin-memberships/42/revoke")).toBe("/api/v1/admin-memberships/:param/revoke");
    expect(caminoSinDatos(`/api/v1/x/${CORREO_CAMINO}`)).toBe("/api/v1/x/:param");
    expect(caminoSinDatos(undefined)).toBe("-");
  });
});
