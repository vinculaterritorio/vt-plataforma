/**
 * El contrato de `audit_event.detail`, en LAS TRES PUERTAS.
 *
 * Hasta el 07-09-2026 había tres caminos a la bitácora y sólo uno comprobaba
 * algo; los otros dos hacían un INSERT crudo, y por ellos entró todo lo escrito
 * el 06-09. Lo encontró una revisión adversarial.
 *
 * Y hay una segunda mitad que importa igual: cuando el control se puso en las
 * tres, saboteando dos de ellas la suite **seguía en verde**, porque las pruebas
 * que existían sólo llamaban a la puerta de necesidades. Un control en tres
 * sitios probado en uno es un control en uno.
 */
import { describe, it, expect, vi } from "vitest";
import type { RequestContext } from "@vt/contracts";
import { validarDetalle, CLAVES_DE_DETALLE, VALOR_SEGURO } from "./detalle";
import { registrarEvento } from "../modules/audit/audit.service";
import { anotar } from "../modules/challenges/challenge.service";
import { auditar } from "../modules/needs/need.service";

const ctx = {
  identityId: "00000000-0000-4000-8000-000000000031",
  organizationId: "00000000-0000-4000-8000-000000000001",
  membershipId: "00000000-0000-4000-8000-000000000011",
  role: "gestor_institucional",
  correlationId: "11111111-1111-4111-8111-111111111111",
} as unknown as RequestContext;

/** Un tx que apunta lo que se le pide y nunca escribe de verdad. */
const txEspia = () => {
  const llamadas: string[] = [];
  const tx = {
    query: vi.fn(async (sql: string) => {
      llamadas.push(String(sql));
      return [];
    }),
  };
  return { tx: tx as never, llamadas };
};

const SUJETO = "44444444-4444-4444-4444-444444444444";

describe("el contrato del detalle", () => {
  it("EL LADO QUE DEBE PASAR: ids, códigos y contadores", () => {
    expect(() =>
      validarDetalle({
        subjectId: SUJETO,
        code: "agroindustria.poscosecha",
        rowCount: 5,
        format: "csv",
        mimeType: "text/markdown",
        previous: null,
        agentCode: "AI-01",
        provider: "gemini",
        model: "gemini-2.5-flash",
        totalTokens: 120,
        latencyMs: 450,
      }),
    ).not.toThrow();
  });

  it("rechaza lo que no es ni una cosa ni la otra", () => {
    for (const malo of [
      { reason: "ana@universidad.cl" },
      { reason: "Ana Rojas" },
      { reason: "google-oauth2|117482930" },
      { outcomeCode: "Bearer 12345" },
      { contacto: "ana" },
      { code: { anidado: "si" } },
    ]) {
      expect(() => validarDetalle(malo as never), JSON.stringify(malo)).toThrow();
    }
  });

  it("un JWT no cabe: sin espacios, pero largo", () => {
    const jwt = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.abc.def.ghi.jkl.mno.pqr.stu.vwx";
    expect(jwt.length).toBeGreaterThan(64);
    expect(VALOR_SEGURO.test(jwt)).toBe(false);
    expect(() => validarDetalle({ outcomeCode: jwt })).toThrow();
  });

  it("la lista de claves no está vacía ni es un comodín", () => {
    // Una lista que lo admite todo se lee igual que no tenerla.
    expect(CLAVES_DE_DETALLE.size).toBeGreaterThan(20);
    expect(CLAVES_DE_DETALLE.has("contacto")).toBe(false);
  });
});

describe("las TRES puertas lo aplican", () => {
  it("registrarEvento (el módulo de auditoría) rechaza y no escribe", async () => {
    const { tx, llamadas } = txEspia();
    await expect(
      registrarEvento(tx, ctx, {
        eventType: "NeedCreated",
        subjectType: "need",
        subjectId: SUJETO,
        detail: { contacto: "ana" } as never,
      }),
    ).rejects.toThrow();
    // Ni el SET del tenant llega a importar: lo que cuenta es que no hay INSERT.
    expect(llamadas.some((s) => s.includes("INSERT INTO audit_event"))).toBe(false);
  });

  it("anotar (el módulo de desafíos) rechaza y no escribe", async () => {
    const { tx, llamadas } = txEspia();
    // `anotar` valida de forma SÍNCRONA antes de devolver la promesa del query,
    // así que lanza al llamarla y no al esperarla. Envolverlo en
    // `Promise.resolve` no lo convierte en un rechazo: la excepción sale antes.
    expect(() =>
      anotar(tx, ctx, "ChallengeSubmitted", SUJETO, { contacto: "ana" } as never),
    ).toThrow();
    expect(llamadas).toHaveLength(0);
  });

  it("auditar (el módulo de necesidades) rechaza y no escribe", async () => {
    const { tx, llamadas } = txEspia();
    await expect(
      auditar(tx, ctx, "NeedCreated", "need", SUJETO, false, { contacto: "ana" } as never),
    ).rejects.toThrow();
    expect(llamadas).toHaveLength(0);
  });
});
