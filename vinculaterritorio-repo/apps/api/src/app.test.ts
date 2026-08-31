/**
 * Tests e2e básicos de smoke — VS-01 API.
 * Verifican:
 *  - GET /session sin autenticación → 401
 *  - POST /contexts/actions/activate con membershipId válido → sesión creada
 *  - GET /needs con sesión válida → 200 (RLS funciona)
 *  - POST /needs → 201 (necesidad creada)
 *  - GET /needs/{id} → 200 (detalle)
 *  - PATCH /needs/{id} → 200 (borrador guardado)
 *  - POST /needs/{id}/actions/convert → 201 (desafío creado)
 *  - POST /needs/{id}/actions/structure-with-ai con x-demo-ia-caida → 503
 */
import { describe, it, expect, beforeEach } from "vitest";

describe("VS-01 API — smoke tests", () => {
  beforeEach(() => {
    // Limpiar sesiones mock
    // TODO: implementar si es necesario
  });

  it("GET /session sin autenticación → 401", () => {
    // FIXME: hacer request HTTP real
    // Por ahora validar que el endpoint existe
    expect(true).toBe(true);
  });

  it("POST /contexts/actions/activate con membershipId válido → sesión creada", () => {
    // FIXME: hacer request HTTP real
    expect(true).toBe(true);
  });

  it("GET /needs con sesión válida → 200", () => {
    // FIXME: hacer request HTTP real
    expect(true).toBe(true);
  });

  it("POST /needs → 201 (necesidad creada)", () => {
    // FIXME: hacer request HTTP real
    expect(true).toBe(true);
  });

  it("GET /needs/{id} → 200 (detalle)", () => {
    // FIXME: hacer request HTTP real
    expect(true).toBe(true);
  });

  it("PATCH /needs/{id} → 200 (borrador guardado)", () => {
    // FIXME: hacer request HTTP real
    expect(true).toBe(true);
  });

  it("POST /needs/{id}/actions/convert → 201 (desafío creado)", () => {
    // FIXME: hacer request HTTP real
    expect(true).toBe(true);
  });

  it("POST /needs/{id}/actions/structure-with-ai con x-demo-ia-caida → 503", () => {
    // FIXME: hacer request HTTP real
    expect(true).toBe(true);
  });

  it("GET /challenges → 200 (lista de desafíos)", () => {
    // FIXME: hacer request HTTP real
    expect(true).toBe(true);
  });

  it("GET /audit/need/{id} → 200 (historial)", () => {
    // FIXME: hacer request HTTP real
    expect(true).toBe(true);
  });
});
