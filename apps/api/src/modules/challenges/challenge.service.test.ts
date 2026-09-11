/**
 * `editarBorrador` audita la edición, y lo hace POR LA PUERTA DEL MÓDULO.
 *
 * Llegó con el merge del 07-09-2026 escrito contra otra implementación y salía
 * rojo por dos motivos, los dos medidos ejecutándolo:
 *
 *   · usaba `"ch-1"` como identificador. `challenge.service.ts` valida con
 *     `ES_UUID` antes de consultar, así que nunca llegaba al SELECT: lanzaba
 *     `noExiste()` y el fallo parecía «el desafío no existe»;
 *   · afirmaba sobre un `INSERT INTO audit_event` crudo, que es exactamente lo
 *     que este merge quitó. Ese INSERT era una cuarta puerta a la bitácora que
 *     se saltaba `validarDetalle`, y por ahí entró el ciclo de vida del desafío
 *     entero. Ahora la escritura pasa por `anotar`.
 *
 * Se conserva porque es la ÚNICA cobertura de que `ChallengeUpdated` se registra,
 * y se reescribe para afirmar lo que hoy es verdad: que el evento sale, que sale
 * con el detalle vacío —el `subjectId` vive en su columna y ninguna de las otras
 * ocho llamadas a `anotar` lo duplica dentro del JSON— y que el sujeto es el
 * desafío.
 */
import { describe, it, expect } from "vitest";
import type { RequestContext } from "@vt/contracts";
import { editarBorrador } from "./challenge.service";

/** Un uuid de verdad: `ES_UUID` rechaza cualquier otra cosa antes de consultar. */
const ID = "00000000-0000-4000-8000-0000000000c1";

const ctx: RequestContext = {
  requestId: "req-1",
  correlationId: "corr-1",
  identityId: "00000000-0000-4000-8000-000000000032",
  membershipId: "00000000-0000-4000-8000-000000000012",
  organizationId: "00000000-0000-4000-8000-000000000004",
  role: "representante_empresarial",
  scope: [],
};

interface Call {
  sql: string;
  params: unknown[];
}

function fakeTx(responder: (sql: string, n: number) => unknown[]) {
  const calls: Call[] = [];
  return {
    calls,
    query(sql: string, params: unknown[] = []) {
      calls.push({ sql, params });
      return Promise.resolve(responder(sql, calls.length));
    },
  };
}

const challengeRow = (over: Record<string, unknown> = {}) => ({
  id: ID,
  organization_id: ctx.organizationId,
  need_id: null,
  created_by: ctx.identityId,
  title: "Original",
  objective: "obj",
  scope: null,
  status: "draft",
  visibility: "private",
  ...over,
});

describe("editarBorrador (challenge)", () => {
  it("audita ChallengeUpdated por la puerta del módulo, con detalle vacío", async () => {
    const tx = fakeTx((sql) => {
      if (sql.includes("SELECT * FROM challenge")) return [challengeRow()];
      if (sql.includes("UPDATE challenge")) return [challengeRow({ title: "Actualizado" })];
      return [];
    });

    await editarBorrador(tx, ctx, ID, { title: "Actualizado" });

    const auds = tx.calls.filter((c) => c.sql.includes("INSERT INTO audit_event"));
    expect(auds).toHaveLength(1);
    // La forma la impone `anotar`: subject_type fijo a 'challenge' en el propio SQL.
    expect(auds[0]!.sql).toContain("'challenge'");
    expect(auds[0]!.params).toContain("ChallengeUpdated");
    expect(auds[0]!.params).toContain(ID);
    // El detalle va vacío: lo que identifica al sujeto es la columna, no el JSON.
    const detail = auds[0]!.params.find((p) => typeof p === "string" && p.startsWith("{"));
    expect(JSON.parse(detail as string)).toEqual({});
  });

  it("no puede editarse si no está en draft", async () => {
    const tx = fakeTx(() => [challengeRow({ status: "published" })]);
    const { DomainError } = await import("@vt/contracts");
    await expect(editarBorrador(tx, ctx, ID, { title: "Fallo" })).rejects.toBeInstanceOf(DomainError);
  });

  /*
   * El lado que faltaba: un identificador que no es uuid no llega a la base.
   * Sin este caso, `ES_UUID` podía quitarse y la suite seguía verde — que es
   * como el test original acabó midiendo el rechazo por accidente y creyendo
   * que medía la auditoría.
   */
  it("un identificador que no es uuid se rechaza antes de consultar", async () => {
    const tx = fakeTx(() => [challengeRow()]);
    const { DomainError } = await import("@vt/contracts");
    await expect(editarBorrador(tx, ctx, "ch-1", { title: "x" })).rejects.toBeInstanceOf(DomainError);
    expect(tx.calls.filter((c) => c.sql.includes("SELECT * FROM challenge"))).toHaveLength(0);
  });
});
