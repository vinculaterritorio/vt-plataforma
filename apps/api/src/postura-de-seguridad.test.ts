/**
 * `GET /admin/security` — la postura de seguridad que la pantalla NO se inventa.
 *
 * Lo que este archivo protege, en una frase: que la respuesta no afirme nunca
 * que hay segundo factor, y que no reparta credenciales.
 *
 * Los cuatro textos de `segundoFactor` se comparan LITERALES, con tildes. No es
 * celo: son la entrega de esta ruta. Un texto que se «mejora» sin que nadie lo
 * decida es cómo «no puedo comprobarlo» se convierte, en dos refactores, en
 * «está activo».
 *
 * La prueba de no filtración pone centinelas reconocibles en `AUTH0_CLIENT_ID` y
 * `AUTH0_CLIENT_SECRET` y exige que no aparezcan en la respuesta serializada. Es
 * la que importa: comprueba una AUSENCIA, y las ausencias son justo lo que se
 * pierde sin darse cuenta al añadir «un campo más».
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { decidirSegundoFactor } from "./controllers/platform-admin.controller";
import {
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  ORG_UNACH,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID_ADMIN = "5f000000-0000-4000-8000-00000000e001";
const SID_LLANO = "5f000000-0000-4000-8000-00000000e002";

/** Centinelas: si alguno sale en la respuesta, se ve a simple vista. */
const CENTINELA_ID = "CENTINELA-CLIENT-ID-8f2a1c";
const CENTINELA_SECRETO = "CENTINELA-CLIENT-SECRET-3b9d40";

interface Postura {
  proveedorDeIdentidad: {
    modo: string;
    emisor: string;
    conexion: string;
    altaAutomatica: boolean;
    faltan: string[];
  };
  segundoFactor: { estado: string; titular: string; detalle: string; queHaceFalta: string };
  sesion: {
    inactividadSegundos: number;
    absolutaSegundos: number;
    cookieHttpOnly: boolean;
    cookieSameSite: string;
    cookieSecure: boolean;
    abiertasAhora: number;
  };
  accesoDeDesarrollo: { habilitado: boolean; variable: string };
}

describe("GET /admin/security · postura de seguridad", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: Pool;

  /** Se restaura al final: esta suite reescribe entorno a propósito. */
  const entornoOriginal = { ...process.env };

  const pedir = (sid: string) =>
    fetch(`${baseUrl}/api/v1/admin/security`, { headers: { cookie: `vt_sid=${sid}` } });

  const comoAdmin = async (): Promise<Postura> => {
    const res = await pedir(SID_ADMIN);
    expect(res.status).toBe(200);
    return (await res.json()) as Postura;
  };

  beforeAll(async () => {
    // Los centinelas van ANTES de montar la aplicación: si algo los leyera al
    // arrancar, la prueba de no filtración seguiría siendo válida.
    process.env.AUTH0_CLIENT_ID = CENTINELA_ID;
    process.env.AUTH0_CLIENT_SECRET = CENTINELA_SECRETO;
    // La cuarta de REQUERIDAS (oidc.config.ts). Sin ella, en un clon sin `.env`
    // el modo sale «sin_configurar» y las ramas oidc/mock no se miden.
    process.env.APP_BASE_URL ??= "http://localhost:3000";

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_ADMIN, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
    });
    await svc.registerFixture(SID_LLANO, { identityId: RODRIGO_VT_IDENTITY });

    migrador = new Pool({ connectionString: URL_MIGRADOR, max: 1 });
    await migrador.query(
      `INSERT INTO platform_admin (vt_identity_id) VALUES ($1)
       ON CONFLICT (vt_identity_id) DO NOTHING`,
      [MARIA_VT_IDENTITY],
    );
  });

  afterEach(() => {
    // Cada caso deja el entorno como lo encontró: `fileParallelism` está en
    // false, pero dentro del archivo los casos sí comparten proceso.
    for (const clave of [
      "AUTH0_DOMAIN",
      "AUTH0_CLIENT_ID",
      "AUTH0_CLIENT_SECRET",
      "APP_BASE_URL",
      "AUTH_DEV_LOGIN",
      "AUTH_ALLOW_JIT_PROVISIONING",
    ]) {
      const original = entornoOriginal[clave];
      if (original === undefined) delete process.env[clave];
      else process.env[clave] = original;
    }
    process.env.AUTH0_CLIENT_ID = CENTINELA_ID;
    process.env.AUTH0_CLIENT_SECRET = CENTINELA_SECRETO;
    process.env.APP_BASE_URL ??= "http://localhost:3000";
  });

  afterAll(async () => {
    await migrador.query(`DELETE FROM platform_admin WHERE vt_identity_id = $1`, [
      MARIA_VT_IDENTITY,
    ]);
    await migrador.end();
    await app.close();
    await closePool();
    for (const clave of ["AUTH0_CLIENT_ID", "AUTH0_CLIENT_SECRET"]) {
      const original = entornoOriginal[clave];
      if (original === undefined) delete process.env[clave];
      else process.env[clave] = original;
    }
  });

  // ─── (1) la puerta ────────────────────────────────────────────────────────

  it("sin capacidad de plataforma responde 403", async () => {
    const res = await pedir(SID_LLANO);
    expect(res.status).toBe(403);
  });

  it("con capacidad de plataforma responde 200 y la estructura completa", async () => {
    const cuerpo = await comoAdmin();
    expect(Object.keys(cuerpo).sort()).toEqual([
      "accesoDeDesarrollo",
      "proveedorDeIdentidad",
      "segundoFactor",
      "sesion",
    ]);
    expect(cuerpo.sesion.cookieHttpOnly).toBe(true);
    expect(cuerpo.sesion.cookieSameSite).toBe("Lax");
    expect(Number.isInteger(cuerpo.sesion.abiertasAhora)).toBe(true);
    expect(cuerpo.sesion.abiertasAhora).toBeGreaterThanOrEqual(0);
    expect(cuerpo.accesoDeDesarrollo.variable).toBe("AUTH_DEV_LOGIN");
  });

  // ─── (2) los cuatro estados del segundo factor ────────────────────────────
  //
  // Primero la función pura, que es donde viven los textos, y después las
  // cuatro ramas por HTTP: la pura no demuestra que el handler elija el modo
  // correcto, y el modo es lo que decide qué lee la persona.

  it("la función pura devuelve los cuatro bloques con su texto literal", () => {
    const sinConfigurar = decidirSegundoFactor("sin_configurar", "");
    expect(sinConfigurar.estado).toBe("no_aplicable");
    expect(sinConfigurar.titular).toBe("Sin proveedor de identidad configurado");
    expect(sinConfigurar.detalle).toBe(
      "Faltan variables de configuración del proveedor, así que hoy nadie puede entrar por esa puerta. Mientras no las haya, la pregunta por el segundo factor no tiene respuesta que dar.",
    );
    expect(sinConfigurar.queHaceFalta).toBe(
      "Configurar las variables que faltan. Sus nombres están arriba; sus valores no se muestran aquí ni se piden por esta pantalla.",
    );

    const mock = decidirSegundoFactor("mock", "localhost");
    expect(mock.estado).toBe("no_aplicable");
    expect(mock.titular).toBe("Sin segundo factor: proveedor de pruebas");
    expect(mock.detalle).toBe(
      "Este entorno autentica contra un proveedor local de pruebas, no contra el proveedor de identidad real. No hay segundo factor, y no debe haberlo: este modo no existe en producción.",
    );
    expect(mock.queHaceFalta).toBe(
      "Nada aquí. En producción el emisor es el proveedor de identidad real y este bloque cambia solo.",
    );

    const google = decidirSegundoFactor("oidc", "accounts.google.com");
    expect(google.estado).toBe("no_gestionable");
    expect(google.titular).toBe("Lo impone la cuenta de Google, no esta plataforma");
    expect(google.detalle).toBe(
      "El emisor configurado es Google directo. El segundo factor lo decide cada persona en su cuenta de Google: VinculaTerritorio no puede exigirlo, no puede desactivarlo y no puede comprobar si lo tiene. Esta pantalla no te va a decir que está activo, porque no lo sabe.",
    );
    expect(google.queHaceFalta).toBe(
      "Exigir segundo factor a las cuentas privilegiadas (VT-SEC-IAM-003) requiere el tenant del proveedor de identidad, con Google como conexión social (ADR-069). Ese tenant es el bloqueo A6 y es una decisión humana pendiente; no se resuelve desde aquí.",
    );

    const otro = decidirSegundoFactor("oidc", "vt-dev.us.auth0.com");
    expect(otro.estado).toBe("no_verificable");
    expect(otro.titular).toBe("Se configura en el proveedor; aquí no se puede afirmar");
    expect(otro.detalle).toBe(
      "El segundo factor se activa en el panel del proveedor de identidad. Esta plataforma no consulta su API de gestión, así que no puede afirmar ni negar que esté activo. No te fíes de esta pantalla para esa respuesta: compruébalo en el proveedor.",
    );
    expect(otro.queHaceFalta).toBe(
      "Comprobarlo en el panel del proveedor, en la política de acceso del tenant. Si quieres que esta pantalla lo afirme, hace falta darle lectura a la API de gestión del proveedor, y eso es una decisión de alcance, no un ajuste.",
    );
  });

  it("ninguno de los cuatro bloques dice que el segundo factor esté activo", () => {
    // El estado «activo» no existe. Si alguien añade una quinta rama que lo
    // afirme, esto se pone rojo.
    for (const bloque of [
      decidirSegundoFactor("sin_configurar", ""),
      decidirSegundoFactor("mock", "localhost"),
      decidirSegundoFactor("oidc", "accounts.google.com"),
      decidirSegundoFactor("oidc", "otro.proveedor.example"),
    ]) {
      expect(["no_aplicable", "no_gestionable", "no_verificable"]).toContain(bloque.estado);
    }
  });

  it("emisor Google directo → no_gestionable, y el emisor es sólo el host", async () => {
    process.env.AUTH0_DOMAIN = "https://accounts.google.com";
    const cuerpo = await comoAdmin();
    expect(cuerpo.proveedorDeIdentidad.modo).toBe("oidc");
    expect(cuerpo.proveedorDeIdentidad.emisor).toBe("accounts.google.com");
    expect(cuerpo.segundoFactor.estado).toBe("no_gestionable");
    expect(cuerpo.segundoFactor.titular).toBe("Lo impone la cuenta de Google, no esta plataforma");
  });

  it("emisor de loopback → modo mock y no_aplicable", async () => {
    process.env.AUTH0_DOMAIN = "http://localhost:9090";
    const cuerpo = await comoAdmin();
    expect(cuerpo.proveedorDeIdentidad.modo).toBe("mock");
    expect(cuerpo.segundoFactor.estado).toBe("no_aplicable");
    expect(cuerpo.segundoFactor.titular).toBe("Sin segundo factor: proveedor de pruebas");
  });

  it("otro emisor OIDC → no_verificable", async () => {
    process.env.AUTH0_DOMAIN = "https://vt-dev.us.auth0.com/";
    const cuerpo = await comoAdmin();
    expect(cuerpo.proveedorDeIdentidad.modo).toBe("oidc");
    expect(cuerpo.proveedorDeIdentidad.emisor).toBe("vt-dev.us.auth0.com");
    expect(cuerpo.segundoFactor.estado).toBe("no_verificable");
    expect(cuerpo.segundoFactor.titular).toBe(
      "Se configura en el proveedor; aquí no se puede afirmar",
    );
  });

  it("sin variables del proveedor → sin_configurar, con los NOMBRES que faltan", async () => {
    // Se borran las tres explícitamente en vez de apoyarse en lo que traiga el
    // entorno de la máquina: el `.env` de esta máquina deja `AUTH0_DOMAIN` vacío
    // y la lista saldría distinta en CI. Lo que se mide es que salen NOMBRES.
    delete process.env.AUTH0_DOMAIN;
    delete process.env.AUTH0_CLIENT_SECRET;
    delete process.env.APP_BASE_URL;
    const cuerpo = await comoAdmin();
    expect(cuerpo.proveedorDeIdentidad.modo).toBe("sin_configurar");
    expect(cuerpo.proveedorDeIdentidad.faltan).toEqual([
      "AUTH0_DOMAIN",
      "AUTH0_CLIENT_SECRET",
      "APP_BASE_URL",
    ]);
    expect(cuerpo.proveedorDeIdentidad.emisor).toBe("");
    expect(cuerpo.proveedorDeIdentidad.conexion).toBe("");
    expect(cuerpo.proveedorDeIdentidad.altaAutomatica).toBe(false);
    expect(cuerpo.segundoFactor.estado).toBe("no_aplicable");
    expect(cuerpo.segundoFactor.titular).toBe("Sin proveedor de identidad configurado");
    // Los TTL de sesión no dependen de lo que falta: se siguen informando.
    expect(cuerpo.sesion.inactividadSegundos).toBeGreaterThan(0);
    expect(cuerpo.sesion.absolutaSegundos).toBeGreaterThan(0);
  });

  it("con todo configurado, «faltan» va vacío", async () => {
    process.env.AUTH0_DOMAIN = "https://accounts.google.com";
    process.env.APP_BASE_URL = "http://localhost:3000";
    const cuerpo = await comoAdmin();
    expect(cuerpo.proveedorDeIdentidad.faltan).toEqual([]);
  });

  // ─── (3) no filtración ────────────────────────────────────────────────────

  it("la respuesta NO contiene el clientId ni el secreto del entorno", async () => {
    process.env.AUTH0_DOMAIN = "https://accounts.google.com";
    const crudo = JSON.stringify(await comoAdmin());
    expect(crudo).not.toContain(CENTINELA_ID);
    expect(crudo).not.toContain(CENTINELA_SECRETO);
    expect(crudo).not.toContain("CENTINELA");
  });

  it("tampoco filtra credenciales cuando falta configuración", async () => {
    // La rama de error es la que más fácil se descuida: `OidcConfigError.message`
    // enumera variables, y devolverlo entero sería empezar a repartir contexto.
    delete process.env.APP_BASE_URL;
    const crudo = JSON.stringify(await comoAdmin());
    expect(crudo).not.toContain(CENTINELA_ID);
    expect(crudo).not.toContain(CENTINELA_SECRETO);
  });

  it("no aparece la URL completa del redirect ni un correo", async () => {
    process.env.AUTH0_DOMAIN = "https://accounts.google.com";
    process.env.APP_BASE_URL = "http://localhost:3000";
    const crudo = JSON.stringify(await comoAdmin());
    expect(crudo).not.toContain("/api/v1/auth/callback");
    expect(crudo).not.toContain("http://localhost:3000");
    expect(crudo).not.toContain("@");
  });

  // ─── (4) la puerta de servicio ────────────────────────────────────────────

  it("accesoDeDesarrollo.habilitado refleja AUTH_DEV_LOGIN por los dos lados", async () => {
    // Los dos lados manipulando el entorno, no leyendo el de este despliegue:
    // el valor de hoy es `false` y una prueba que sólo mire ese lado no vería
    // nunca la rama que abre la puerta.
    process.env.AUTH_DEV_LOGIN = "true";
    expect((await comoAdmin()).accesoDeDesarrollo.habilitado).toBe(true);

    process.env.AUTH_DEV_LOGIN = "false";
    expect((await comoAdmin()).accesoDeDesarrollo.habilitado).toBe(false);

    delete process.env.AUTH_DEV_LOGIN;
    expect((await comoAdmin()).accesoDeDesarrollo.habilitado).toBe(false);
  });
});
