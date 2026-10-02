/**
 * Sin base no se sirven membresías de ejemplo — #317 (y #297).
 *
 * `context.controller.ts` llevaba un `MOCK_MEMBERSHIPS` con tres membresías
 * inventadas que respondían cuando `DATABASE_URL` no estaba puesta. El dictamen
 * lo dio por inalcanzable («sin base, el API no arranca»), y en producción lo
 * es. Fuera de producción no: el pool de `@vt/auth` cae a la base local por
 * defecto, el API arranca sin la variable, y con `AUTH_DEV_LOGIN=true` pedir
 * `membership-1` abría una sesión de `user-1` en «Organización Ejemplo».
 *
 * Esto recorre ese camino por HTTP, tal cual: quita la variable, enciende la
 * entrada de desarrollo y pide la membresía de ejemplo. Medido antes de
 * retirar el mock: 200 con `organizationId: "org-1"` y una cookie `vt_sid`.
 *
 * Va en fichero propio porque toca `process.env` y el almacén de sesiones se
 * elige una vez por proceso.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { escucharEnLoopback } from "./pruebas/escuchar";

describe("contexto · sin base no hay membresías de ejemplo", () => {
  let app: INestApplication;
  let baseUrl: string;
  const guardado = {
    DATABASE_URL: process.env.DATABASE_URL,
    AUTH_DEV_LOGIN: process.env.AUTH_DEV_LOGIN,
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    baseUrl = await escucharEnLoopback(app);
    // Lo que ve el proceso cuando nadie puso la variable, con la entrada de
    // desarrollo encendida: las dos condiciones del camino que servía el mock.
    delete process.env.DATABASE_URL;
    process.env.AUTH_DEV_LOGIN = "true";
  });

  afterAll(async () => {
    process.env.DATABASE_URL = guardado.DATABASE_URL;
    process.env.AUTH_DEV_LOGIN = guardado.AUTH_DEV_LOGIN;
    await app?.close();
    await closePool();
  });

  it.each(["membership-1", "membership-2"])(
    "pedir «%s» sin sesión no abre ninguna: 403 y sin cookie",
    async (membershipId) => {
      // Precondición: si NODE_ENV fuera production, la entrada de desarrollo
      // estaría apagada y el 401 no mediría el mock.
      expect(process.env.NODE_ENV).not.toBe("production");
      const respuesta = await fetch(`${baseUrl}/api/v1/contexts/actions/activate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ membershipId }),
      });
      const cuerpo = (await respuesta.json()) as { error?: { code?: string }; organizationId?: string };
      expect(respuesta.status, JSON.stringify(cuerpo)).toBe(403);
      expect(cuerpo.error?.code).toBe("VT_CONTEXT_INVALID");
      expect(respuesta.headers.get("set-cookie")).toBeNull();
      expect(JSON.stringify(cuerpo)).not.toMatch(/org-1|org-2|Organización Ejemplo|Otra Organización/);
    },
  );
});
