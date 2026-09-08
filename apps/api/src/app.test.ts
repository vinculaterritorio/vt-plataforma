/**
 * Pruebas de la API — VS-01.
 *
 * Qué se prueba aquí y qué no, a propósito:
 *
 *  · **Aquí**: reglas que se pueden ejercer sin levantar nada — sobre todo que la
 *    auditoría no filtre datos personales, que es una obligación de privacidad y no
 *    una preferencia (data/privacidad.md §2.2).
 *  · **No aquí**: los recorridos HTTP. Antes existían once casos con la forma
 *    `expect(true).toBe(true)` y un FIXME al lado; no probaban nada y daban cobertura
 *    falsa (L-046). Esos recorridos los ejerce `scripts/probe-acceso.mjs` contra un
 *    entorno levantado, y `pnpm verify --e2e` los ejecuta. Un marco de e2e dentro de
 *    vitest sigue sin decidirse (P-21) y no se decide aquí.
 */
import { describe, it, expect } from "vitest";
import type { RequestContext } from "@vt/contracts";
import { auditar } from "./modules/needs/need.service";

/** Tx de mentira que sólo recuerda con qué se la llamó. */
function txEspia() {
  const llamadas: { sql: string; params: unknown[] }[] = [];
  return {
    llamadas,
    tx: {
      async query(sql: string, params?: unknown[]) {
        llamadas.push({ sql, params: params ?? [] });
        return [];
      },
    },
  };
}

const ctx: RequestContext = {
  requestId: "req-1",
  correlationId: "corr-1",
  identityId: "11111111-1111-1111-1111-111111111111",
  membershipId: "22222222-2222-2222-2222-222222222222",
  organizationId: "33333333-3333-3333-3333-333333333333",
  role: "gestor_institucional",
  scope: [],
};

/** El `detail` que la función acaba escribiendo, ya como objeto. */
async function detalleEscrito(...extra: Parameters<typeof auditar> extends [any, any, ...infer R] ? R : never) {
  const { tx, llamadas } = txEspia();
  await auditar(tx, ctx, ...(extra as [string, string, unknown, boolean?, any?]));
  const fila = llamadas.at(-1)!;
  const indiceDetail = 6; // $7 en el INSERT
  return {
    detail: JSON.parse(String(fila.params[indiceDetail])),
    params: fila.params,
    sql: fila.sql,
  };
}

describe("S-008 · auditoría de negocio", () => {
  it("escribe el evento con la organización y el actor del contexto, no del argumento", async () => {
    const { params } = await detalleEscrito("NeedCreated", "need", "44444444-4444-4444-4444-444444444444");
    expect(params[0]).toBe(ctx.organizationId);
    expect(params[1]).toBe(ctx.identityId);
  });

  it("performed_by_ai distingue lo propuesto por IA de lo hecho por una persona", async () => {
    const persona = await detalleEscrito("NeedUpdated", "need", "44444444-4444-4444-4444-444444444444");
    const ia = await detalleEscrito("SuggestionApplied", "need", "44444444-4444-4444-4444-444444444444", true);
    expect(persona.params[5]).toBe(false);
    expect(ia.params[5]).toBe(true);
  });

  it("el detail lleva sólo el identificador del sujeto cuando no se añade nada", async () => {
    const { detail } = await detalleEscrito("NeedCreated", "need", "44444444-4444-4444-4444-444444444444");
    expect(Object.keys(detail)).toEqual(["subjectId"]);
  });

  it("acepta códigos estables como disposición, que no son datos personales", async () => {
    const { detail } = await detalleEscrito(
      "SuggestionAppliedWithEdits",
      "need",
      "44444444-4444-4444-4444-444444444444",
      true,
      { suggestionId: "sug-2", disposition: "applied_edited" },
    );
    expect(detail.disposition).toBe("applied_edited");
    expect(detail.suggestionId).toBe("sug-2");
  });

  it("el correlationId viaja en su columna, nunca dentro del detail", async () => {
    const { detail, params } = await detalleEscrito("NeedCreated", "need", "44444444-4444-4444-4444-444444444444");
    expect(params[7]).toBe(ctx.correlationId);
    expect(JSON.stringify(detail)).not.toContain(ctx.correlationId);
  });

  /**
   * Defensa activa: la auditoría RECHAZA lo que no sea identificador o código. No
   * basta con que hoy nadie pase un correo; tiene que ser imposible pasarlo, porque
   * audit_event es append-only y de ahí no se borra (VT-SEC-AUD-001).
   */
  it.each([
    ["un campo no previsto", { contacto: "ana" }],
    ["un correo", { reason: "ana@universidad.cl" }],
    ["un JWT", { outcomeCode: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.abc.def.ghi.jkl.mno.pqr.stu.vwx" }],
    ["un Bearer", { outcomeCode: "Bearer 12345" }],
    ["un sub de proveedor", { reason: "google-oauth2|117482930" }],
    ["un nombre de persona", { reason: "Ana Rojas" }],
  ])("rechaza %s en el detail", async (_que, contaminado) => {
    await expect(
      detalleEscrito("NeedCreated", "need", "44444444-4444-4444-4444-444444444444", false, contaminado as any),
    ).rejects.toThrow();
  });

  it("nada se escribe cuando el detalle es inválido", async () => {
    const { tx, llamadas } = txEspia();
    await expect(
      auditar(tx, ctx, "NeedCreated", "need", "44444444-4444-4444-4444-444444444444", false, {
        actor: "Ana Rojas",
      } as any),
    ).rejects.toThrow();
    expect(llamadas).toHaveLength(0);
  });
});
