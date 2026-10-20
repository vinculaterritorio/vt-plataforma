/**
 * #388 (0113, CONTRA O-2): los tres rechazos del disparador de `organization`
 * salen por `conLaReglaDeLaBase` como 403 con una frase que dice qué pasó y qué
 * hacer, sin nombres de la base, SQLSTATE ni identificadores. Un 42501 sin
 * restricción (privilegio de columna) no se traduce: sigue siendo un 500.
 */
import { describe, expect, it } from "vitest";
import { DomainError, ErrorCodes } from "@vt/contracts";
import {
  conLaReglaDeLaBase,
  RESTRICCION_ALTA_DE_LA_PLATAFORMA,
  RESTRICCION_AUTORIDAD_DE_LA_PLATAFORMA,
  RESTRICCION_SOLO_LA_PROPIA,
} from "./rol-y-tipo";

/** Lo que entrega node-postgres cuando el disparador lanza 42501 con CONSTRAINT. */
const errorDelMotor = (constraint: string | undefined) =>
  Object.assign(new Error("mensaje del motor"), { code: "42501", constraint });

const rechazo = async (constraint: string | undefined) =>
  conLaReglaDeLaBase(async () => {
    throw errorDelMotor(constraint);
  }).catch((e: unknown) => e);

describe("#388 · conLaReglaDeLaBase traduce los rechazos de la 0113", () => {
  for (const [restriccion, dice] of [
    [RESTRICCION_SOLO_LA_PROPIA, /sólo puede editar su propia ficha/],
    [RESTRICCION_AUTORIDAD_DE_LA_PLATAFORMA, /nombre legal, el tipo, la región y la comuna/],
    [RESTRICCION_ALTA_DE_LA_PLATAFORMA, /el alta la hace la administración/],
  ] as const) {
    it(`${restriccion} → 403 VT_AUTH_FORBIDDEN con qué pasó y qué hacer`, async () => {
      const e = await rechazo(restriccion);
      expect(e).toBeInstanceOf(DomainError);
      const d = e as DomainError;
      expect(d.code).toBe(ErrorCodes.AUTH_FORBIDDEN);
      expect(d.message).toMatch(dice);
      expect(d.message).toMatch(/[Pp][ií]de|Elige/);
      expect(d.message).not.toMatch(/organization_|42501|vt_|mensaje del motor|[0-9a-f]{8}-[0-9a-f]{4}/);
    });
  }

  it("un 42501 sin restricción (privilegio de columna) no se traduce: se relanza tal cual", async () => {
    const e = await rechazo(undefined);
    expect(e).not.toBeInstanceOf(DomainError);
    expect((e as { code?: string }).code).toBe("42501");
  });

  it("un 42501 con otra restricción tampoco", async () => {
    const e = await rechazo("otra_restriccion");
    expect(e).not.toBeInstanceOf(DomainError);
  });
});
