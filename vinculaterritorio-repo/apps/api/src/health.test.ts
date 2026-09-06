/**
 * T-Health: Pruebas para el endpoint GET /health.
 * Verifica que la API retorna estado correcto sin autenticación.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { AppModule } from "./app.module";
import { closePool } from "@vt/auth";

describe("GET /health — estado de la API", () => {
  let app: INestApplication;
  let baseUrl: string;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await app.listen(0);
    const address = app.getHttpServer().address() as { port: number };
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    await app.close();
    await closePool();
  });

  it("retorna 200 con status healthy cuando BD está conectada", async () => {
    const response = await fetch(`${baseUrl}/api/v1/health`);
    expect(response.status).toBe(200);

    const body = await response.json();
    expect(body).toHaveProperty("status");
    expect(body).toHaveProperty("database");
    expect(body).toHaveProperty("uptime");
    expect(body).toHaveProperty("version");
    expect(body).toHaveProperty("timestamp");

    expect(body.status).toBe("healthy");
    expect(body.database).toBe("connected");
    expect(typeof body.uptime).toBe("number");
    expect(body.uptime).toBeGreaterThanOrEqual(0);
    expect(body.version).toBe("0.1.0");
    expect(typeof body.timestamp).toBe("string");
  });

  it("no requiere autenticación (sin cookies)", async () => {
    // Fetch sin credenciales
    const response = await fetch(`${baseUrl}/api/v1/health`);
    expect(response.status).toBe(200);
  });

  it("retorna timestamp en ISO 8601", async () => {
    const response = await fetch(`${baseUrl}/api/v1/health`);
    const body = await response.json();
    // Verificar que es un ISO string válido
    const date = new Date(body.timestamp);
    expect(date.toISOString()).toBe(body.timestamp);
  });
});
