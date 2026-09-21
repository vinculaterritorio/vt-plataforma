/**
 * Un interruptor, una lectura — 21-09-2026.
 *
 * Este archivo existe porque el mismo `AUTH_ALLOW_JIT_PROVISIONING` estaba leído
 * en dos sitios y no decían lo mismo. Lo que se fija aquí no es sólo qué
 * contesta la función: es que las DOS puertas del ingreso contesten igual, que
 * era justo lo que no pasaba.
 */
import { describe, it, expect } from "vitest";
import { isJitProvisioningEnabled } from "./jit";
import { loadOidcConfig } from "./oidc.config";

/** Lo mínimo para que `loadOidcConfig` no se queje de lo que no viene al caso. */
const base = {
  AUTH0_DOMAIN: "vt-dev.us.auth0.com",
  AUTH0_CLIENT_ID: "id",
  AUTH0_CLIENT_SECRET: "secreto",
  APP_BASE_URL: "https://plataforma.example.cl",
};

describe("isJitProvisioningEnabled", () => {
  it("«false» y «0» lo apagan", () => {
    expect(isJitProvisioningEnabled({ AUTH_ALLOW_JIT_PROVISIONING: "false" })).toBe(false);
    expect(isJitProvisioningEnabled({ AUTH_ALLOW_JIT_PROVISIONING: "0" })).toBe(false);
  });

  it("«true» y «1» lo encienden", () => {
    expect(isJitProvisioningEnabled({ AUTH_ALLOW_JIT_PROVISIONING: "true" })).toBe(true);
    expect(isJitProvisioningEnabled({ AUTH_ALLOW_JIT_PROVISIONING: "1" })).toBe(true);
  });

  /*
   * La asimetría, escrita como prueba para que no se «arregle» sin querer: en
   * producción abrir la puerta a cualquier token válido tiene que ser una
   * decisión tomada a propósito; fuera de producción, desarrollo y las suites
   * necesitan entrar.
   */
  it("sin variable: apagado en producción, encendido fuera", () => {
    expect(isJitProvisioningEnabled({ NODE_ENV: "production" })).toBe(false);
    expect(isJitProvisioningEnabled({ NODE_ENV: "development" })).toBe(true);
    expect(isJitProvisioningEnabled({ NODE_ENV: "test" })).toBe(true);
    expect(isJitProvisioningEnabled({})).toBe(true);
  });
});

/*
 * EL CASO QUE JUSTIFICA EL ARCHIVO.
 *
 * `oidc.config.ts` hacía `=== "true"`. Con `=1` decía NO mientras el camino vivo
 * decía SÍ, y sin variable discrepaban también fuera de producción. Sin esta
 * prueba, nada impide que alguien vuelva a escribir su propia lectura «porque es
 * una línea».
 */
describe("las dos puertas leen LO MISMO", () => {
  const casos: Array<Record<string, string>> = [
    { AUTH_ALLOW_JIT_PROVISIONING: "true" },
    { AUTH_ALLOW_JIT_PROVISIONING: "1" },
    { AUTH_ALLOW_JIT_PROVISIONING: "false" },
    { AUTH_ALLOW_JIT_PROVISIONING: "0" },
    { NODE_ENV: "production" },
    { NODE_ENV: "development" },
    {},
  ];

  for (const caso of casos) {
    const nombre = JSON.stringify(caso);
    it(`coinciden con ${nombre}`, () => {
      const entorno = { ...base, ...caso } as NodeJS.ProcessEnv;
      expect(loadOidcConfig(entorno).allowJitProvisioning).toBe(
        isJitProvisioningEnabled(entorno),
      );
    });
  }
});
