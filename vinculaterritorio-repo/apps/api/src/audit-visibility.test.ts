/**
 * El 404 del historial se decide por la VISIBILIDAD del objeto, no por si tiene
 * eventos (S-008, WF-10, B3 §33).
 *
 * El controlador respondía 404 cuando `eventos.length === 0`, apoyándose en una
 * premisa escrita en el propio código —«toda necesidad nace con su evento de
 * creación»— que es falsa: la need del seed `…051` pertenece a UnACh, es visible
 * bajo RLS y tiene CERO filas en `audit_event`. Consecuencia medida el
 * 04-09-2026: su propia gestora recibía 404 al abrir el historial, contra el
 * único criterio congelado que aplica aquí (RTM VT-SEC-IAM-006: «consultable por
 * actores autorizados»). Y por el otro lado, un evento huérfano de un objeto ya
 * borrado devolvía 200 con historial de algo que no existe.
 *
 * La política de indistinguibilidad se mantiene intacta: objeto ajeno,
 * inexistente o con id malformado responden lo MISMO —404 VT_NOT_FOUND—, que es
 * lo que declara `specs/001-vs01/contracts/openapi.yaml:227-246` desde el
 * 27-08-2026 y lo que hace el gemelo estructural `documents.controller.ts`.
 * Lo que cambia es que un historial legítimamente vacío ahora es alcanzable.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import {
  MARIA_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  ORG_UNACH,
  NEED_FRAMBUESA_UNACH,
  NEED_MIEL_AGRICOLA,
} from "./mocks/mock-corpus";

const SID = "5f000000-0000-4000-8000-00000000a001";

describe("historial: el 404 mira la visibilidad, no el número de eventos", () => {
  let app: INestApplication;
  let baseUrl: string;

  const historial = (subjectId: string, tipo = "need") =>
    fetch(`${baseUrl}/api/v1/audit/${tipo}/${subjectId}`, {
      headers: { cookie: `vt_sid=${SID}` },
    });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await app.listen(0);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    await app.get(SessionService).registerFixture(SID, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
    });
  });

  afterAll(async () => {
    await app.close();
    await closePool();
  });

  it("una need PROPIA sin eventos devuelve 200 y lista vacía, no 404", async () => {
    // …051 es del seed: es de UnACh y no tiene ni un audit_event.
    const res = await historial(NEED_FRAMBUESA_UNACH);

    expect(res.status, "su propia gestora no puede ver el historial de su need").toBe(200);
    expect(await res.json()).toEqual([]);
  });

  it("una need de OTRA organización devuelve 404", async () => {
    const res = await historial(NEED_MIEL_AGRICOLA);

    expect(res.status).toBe(404);
    expect(((await res.json()) as any).error.code).toBe("VT_NOT_FOUND");
  });

  it("una need inexistente responde EXACTAMENTE igual que una ajena", async () => {
    const ajena = await historial(NEED_MIEL_AGRICOLA);
    const fantasma = await historial("00000000-0000-4000-8000-0000000000ff");

    expect(fantasma.status).toBe(ajena.status);
    const [a, f] = [(await ajena.json()) as any, (await fantasma.json()) as any];
    // Indistinguibles: si difirieran, el 404 filtraría existencia (B3 §33).
    expect(f.error.code).toBe(a.error.code);
    expect(f.error.message).toBe(a.error.message);
  });

  it("un subjectId malformado es 404, no un 500 con el error de PostgreSQL", async () => {
    const res = await historial("no-es-un-uuid");

    expect(res.status, "el id malformado se escapaba como 500 VT_CONFLICT").toBe(404);
    const body = (await res.json()) as any;
    expect(body.error.code).toBe("VT_NOT_FOUND");
    // Ni rastro del driver en la respuesta: el mensaje de pg llevaba el valor crudo.
    expect(JSON.stringify(body)).not.toMatch(/invalid input syntax|uuid|22P02/i);
  });
});
