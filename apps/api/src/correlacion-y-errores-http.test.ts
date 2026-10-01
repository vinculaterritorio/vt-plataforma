/**
 * Lo que el API le cuenta al cliente — #176, #177.
 *
 * Dos reglas de `CLAUDE.md` medidas por HTTP real, no leídas en el código:
 *
 *  · Toda respuesta trae el identificador de correlación. Hasta el 17-09-2026
 *    vivía sólo dentro del envelope de error, así que **sólo era cruzable lo que
 *    fallaba**: un 201 al registrar una necesidad —justo lo que hay que citar en
 *    una auditoría— no dejaba ningún identificador de aplicación.
 *  · Los errores dicen qué pasó y qué hacer, en castellano. El 404 de una ruta
 *    inexistente salía a producción como `Cannot GET /api/v1/admin/users`, el
 *    texto por defecto de Express.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { escucharEnLoopback } from "./pruebas/escuchar";

describe("correlación y forma de los errores", () => {
  let app: INestApplication;
  let baseUrl: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;
  });

  afterAll(async () => {
    await app.close();
    await closePool();
  });

  const pedir = (ruta: string, cabeceras: Record<string, string> = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, { headers: cabeceras });

  // ── #176 · el identificador sale en cabecera ────────────────────────────

  describe("X-Correlation-Id", () => {
    it("viaja en una respuesta CORRECTA, que es donde no existía", () => {
      // El caso que motiva el arreglo. `/health` responde 200 y hasta hoy no
      // llevaba ningún identificador de aplicación, ni en cabecera ni en cuerpo.
      return pedir("/health").then((r) => {
        expect(r.status).toBe(200);
        expect(r.headers.get("x-correlation-id")).toMatch(
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
        );
      });
    });

    it("viaja también en un error, y coincide con el del cuerpo", async () => {
      const r = await pedir("/session");
      expect(r.status).toBe(401);
      const cabecera = r.headers.get("x-correlation-id");
      const cuerpo = (await r.json()) as { error: { correlationId: string } };
      expect(cabecera).toBeTruthy();
      // Que difieran sería peor que no tenerlo: dos identificadores para una
      // misma petición no cruzan nada, confunden.
      expect(cuerpo.error.correlationId).toBe(cabecera);
    });

    it("cambia en cada petición", async () => {
      const [a, b] = await Promise.all([pedir("/health"), pedir("/health")]);
      expect(a.headers.get("x-correlation-id")).not.toBe(b.headers.get("x-correlation-id"));
    });

    it("se respeta el que manda el cliente", async () => {
      // El proxy del front ya reenvía `x-correlation-id` y nadie lo leía: el API
      // generaba otro y la traza se partía justo en el salto que más importa.
      const mio = "traza-de-prueba-0001";
      const r = await pedir("/health", { "x-correlation-id": mio });
      expect(r.headers.get("x-correlation-id")).toBe(mio);
    });

    it("pero uno con forma rara NO se acepta: acaba en el log y en la auditoría", async () => {
      // Viene de fuera y se persiste en `audit_event.correlation_id`. Una cadena
      // larga o con saltos de línea sería inyección en el registro.
      for (const basura of ["corto", "x".repeat(200), "con espacio", "salto\nlinea"]) {
        const r = await pedir("/health", { "x-correlation-id": basura.replace(/\n/g, "") });
        const devuelto = r.headers.get("x-correlation-id");
        if (basura.includes("\n") || basura.includes(" ") || basura.length > 64 || basura.length < 8) {
          expect(devuelto, `«${basura.slice(0, 20)}» no debería aceptarse`).not.toBe(basura);
        }
      }
    });
  });

  // ── #177 · los errores hablan castellano y dicen qué hacer ──────────────

  describe("forma de los errores", () => {
    it("una ruta que no existe NO devuelve «Cannot GET …»", async () => {
      const r = await pedir("/no-existe-esta-ruta");
      expect(r.status).toBe(404);
      const { error } = (await r.json()) as { error: { code: string; message: string } };
      expect(error.code).toBe("VT_NOT_FOUND");
      expect(error.message).not.toMatch(/^Cannot [A-Z]+ /);
      expect(error.message).not.toContain("/api/v1/no-existe-esta-ruta");
      // Y dice qué hacer, no sólo qué pasó.
      expect(error.message.trim().split(/\s+/).length).toBeGreaterThan(4);
    });

    it("«sin sesión» se dice con UN solo texto en toda la superficie", async () => {
      // Salían tres: «Tu sesión no está activa…», «Sesión requerida.» y «No has
      // iniciado sesión…». El segundo decía qué pasó y no decía qué hacer, y era
      // el que recibía la mayor parte del producto.
      const rutas = ["/session", "/needs", "/organizations", "/capabilities", "/contexts"];
      const textos = new Set<string>();

      for (const ruta of rutas) {
        const r = await pedir(ruta);
        if (r.status !== 401) continue;
        const { error } = (await r.json()) as { error: { code: string; message: string } };
        expect(error.code).toBe("VT_AUTH_REQUIRED");
        textos.add(error.message);
      }

      expect(textos.size, `se usan ${textos.size} textos distintos: ${[...textos].join(" | ")}`).toBe(1);
      const [unico] = [...textos];
      expect(unico).not.toBe("Sesión requerida.");
      expect(unico.trim().split(/\s+/).length).toBeGreaterThan(4);
    });

    it("ningún mensaje filtra tabla, servicio, ruta de fichero ni SQL", async () => {
      for (const ruta of ["/session", "/needs", "/no-existe-esta-ruta"]) {
        const cuerpo = await (await pedir(ruta)).text();
        for (const prohibido of ["SELECT ", "relation ", "pg_", "at Object.", "node_modules", "Postgres"]) {
          expect(cuerpo, `${ruta} filtra «${prohibido}»`).not.toContain(prohibido);
        }
      }
    });
  });
});
