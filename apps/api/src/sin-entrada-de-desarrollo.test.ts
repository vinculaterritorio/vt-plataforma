/**
 * La aplicación NO sirve ninguna entrada de desarrollo. Sobre el router real.
 *
 * ─────────────────────────────────────────────── POR QUÉ, Y QUÉ LO HACÍA FRÁGIL
 *
 * `apps/api/src/auth/auth.controller.ts` declaraba `@Get("dev/login")` y colgaba
 * de `./dev-login`, que concede sesión a una identidad elegida por quien llama
 * con sólo `AUTH_DEV_LOGIN=true` y `NODE_ENV != production`. Eso es escalada
 * anónima: quien alcance el proceso se declara quien quiera.
 *
 * Ese controlador no lo importaba NADIE —no estaba en `app.module.ts`—, así que
 * la ruta no se servía. Pero eso no era un control: era un accidente de
 * cableado. Registrar el módulo, o que alguien «arreglara» el controlador
 * huérfano creyendo que faltaba conectarlo, bastaba para exponerla. Y el
 * repositorio ya tuvo esa mina una vez: `ci.yml` traía `AUTH_DEV_LOGIN: true`,
 * inofensivo en la rama remota sólo porque allí ninguna línea leía la variable.
 *
 * El controlador huérfano se borró. Esta prueba es lo que impide que vuelva:
 * mira las rutas que la aplicación SIRVE de verdad, no una lista escrita a mano,
 * porque una lista a mano mide la lista.
 *
 * Probada por los dos lados: registrando el controlador borrado en `AppModule`,
 * se pone roja nombrando `/api/v1/auth/dev/login`.
 *
 * `dev-login.ts` NO se borró y no hace falta: `platform-admin.controller.ts`
 * usa su `entradaDeDesarrolloHabilitada()` como comprobación booleana, que es
 * legítima. Lo que no puede existir es una RUTA que la use para dar sesión.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { closePool } from "@vt/auth";
import { AppModule } from "./app.module";

type Capa = { ruta: string; metodo: string };

describe("la aplicación no sirve ninguna entrada de desarrollo", () => {
  let app: INestApplication;
  let capas: Capa[];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();

    // `_router` PRIMERO: en Express 4 el getter `app.router` lanza en vez de
    // devolver nada, y probarlo antes tumba el archivo entero.
    const servidor = app.getHttpAdapter().getInstance();
    const pila = (servidor._router?.stack ?? servidor.router?.stack ?? []) as Array<{
      route?: { path: string; stack: Array<{ method: string }> };
    }>;

    capas = pila
      .filter((c) => c.route)
      .flatMap((c) =>
        c.route!.stack.map((s) => ({
          ruta: c.route!.path,
          metodo: (s.method ?? "").toUpperCase(),
        })),
      );
  });

  afterAll(async () => {
    await app.close();
    await closePool();
  });

  it("se leyeron rutas del router: sin esto, lo de abajo recorre cero y pasa siempre", () => {
    expect(capas.length).toBeGreaterThan(25);
    // Un ancla concreta: si el router cambia de forma y devuelve basura, esto cae.
    expect(capas.some((c) => c.ruta === "/api/v1/auth/login")).toBe(true);
  });

  it("ninguna ruta servida concede sesión sin autenticar", () => {
    const sospechosas = capas
      .filter((c) => /(^|\/)dev(\/|$)|dev-login|test-?session|mock-?login/i.test(c.ruta))
      .map((c) => `${c.metodo} ${c.ruta}`)
      .sort();

    expect(
      sospechosas,
      "una ruta de entrada de desarrollo está SERVIDA. Con AUTH_DEV_LOGIN=true " +
        "cualquiera que alcance el proceso se declara quien quiera. Bórrala.",
    ).toEqual([]);
  });
});
