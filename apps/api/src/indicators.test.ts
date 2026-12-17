/**
 * C-17 — snapshot operacional. HTTP + PG. No compara instituciones.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import {
  ORG_UNACH,
  ORG_AGRICOLA_LAS_VEGAS,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

describe("C-17: GET /indicators/snapshot", () => {
  let app: INestApplication;
  let baseUrl: string;

  const SID_MARIA = "cccc1111-2222-4333-8444-555555550001";
  const SID_RODRIGO = "cccc1111-2222-4333-8444-555555550002";

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    const address = app.getHttpServer().address() as { port: number };
    baseUrl = `http://127.0.0.1:${address.port}`;
    const sessionService = app.get(SessionService);
    await sessionService.registerFixture(SID_MARIA, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
      role: "gestor_institucional",
    });
    await sessionService.registerFixture(SID_RODRIGO, {
      identityId: RODRIGO_VT_IDENTITY,
      displayName: "Rodrigo Pérez",
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });
  });

  afterAll(async () => {
    await app.close();
    await closePool();
  });

  const get = (sid: string) =>
    fetch(`${baseUrl}/api/v1/indicators/snapshot`, { headers: { cookie: `vt_sid=${sid}` } });

  it("exige contexto", async () => {
    const res = await fetch(`${baseUrl}/api/v1/indicators/snapshot`);
    expect(res.status).toBe(401);
  });

  it("María UnACh: contrato M-03..M-12 con M-07 y sin PII; M-08 es porcentaje sobre emitidas (P-03)", async () => {
    const res = await get(SID_MARIA);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      kind: string;
      propuesta: boolean;
      aviso: string;
      indicators: {
        id: string;
        propuesta: boolean;
        numerador: number;
        denominador: number | null;
        valor?: number | null;
        nCelda: number;
        exclusiones: string;
        ambito: { organizationId: string };
      }[];
    };
    expect(body.kind).toBe("operacional");
    expect(body.propuesta).toBe(true);
    expect(body.aviso).toMatch(/No es warehouse/);
    const ids = body.indicators.map((i) => i.id);
    // M-07 entra en #315. Hasta entonces esta prueba exigía que NO estuviera
    // («no hay evento de emisión IA»), y el evento existía desde antes.
    expect(ids).toEqual([
      "M-03",
      "M-04",
      "M-05",
      "M-06",
      "M-07",
      "M-08",
      "M-12",
      "PRAC-01",
      "PRAC-02",
      "PRAC-03",
      "PRAC-04",
    ]);
    expect(ids).not.toContain("M-14");
    const m07 = body.indicators.find((i) => i.id === "M-07")!;
    const m03 = body.indicators.find((i) => i.id === "M-03")!;
    // El denominador de M-07 son las necesidades creadas en el mes: el mismo
    // número que M-03, salido de otra consulta.
    expect(m07.denominador).toBe(m03.numerador);
    expect(m07.numerador).toBeLessThanOrEqual(m07.denominador!);
    if (m07.denominador === 0) expect(m07.valor).toBeNull();
    else expect(m07.valor).toBeCloseTo((100 * m07.numerador) / m07.denominador!, 0);
    expect(body.indicators.every((i) => i.propuesta)).toBe(true);
    expect(body.indicators.every((i) => i.ambito.organizationId === ORG_UNACH)).toBe(true);
    const m08 = body.indicators.find((i) => i.id === "M-08");
    // P-03 (28-09-2026, #264): el denominador son las emitidas, nunca null, y
    // el valor es un porcentaje o null si no hay emitidas —jamás 0 % inventado—.
    expect(typeof m08?.denominador).toBe("number");
    expect(m08?.nCelda).toBe(m08?.denominador);
    if (m08!.denominador === 0) expect(m08?.valor).toBeNull();
    else expect(m08?.valor).toBeCloseTo((100 * m08!.numerador) / m08!.denominador!, 0);
    // #283: sobre una organización que comparten otras suites —con emisiones,
    // reemplazos y disposiciones de toda la corrida— el cociente no pasa de 100.
    expect(m08!.numerador).toBeLessThanOrEqual(m08!.denominador!);
    // Y declara su fuente y su límite: el registro de emisiones, no reconstruido.
    expect(m08!.exclusiones).toContain("no se reconstruye hacia atrás");
    expect(JSON.stringify(body)).not.toMatch(/María|Fuentes|@/);
  });

  it("Rodrigo no ve el organizationId de UnACh en su snapshot", async () => {
    const res = await get(SID_RODRIGO);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { indicators: { ambito: { organizationId: string } }[] };
    expect(body.indicators.every((i) => i.ambito.organizationId === ORG_AGRICOLA_LAS_VEGAS)).toBe(true);
    expect(JSON.stringify(body)).not.toContain(ORG_UNACH);
  });
});
