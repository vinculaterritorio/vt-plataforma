/**
 * Evidencia sin efecto: no puede haber filas de auditoría de una conmutación
 * que no ocurrió (VT-SEC-AUD-001, CB3-1).
 *
 * Medido el 04-09-2026 en una revisión adversarial, con la auditoría escrita
 * ANTES de rotar la sesión: dos peticiones simultáneas con la misma cookie —un
 * doble clic en el conmutador de contexto— dejaban dos filas `ContextSwitched`
 * y una sola conmutación real; con ocho, seis filas huérfanas. El
 * `correlationId` del cuerpo del 401 aparecía en la fila, así que eran la misma
 * petición. Y son irreversibles: `audit_event` es append-only y el DELETE
 * responde `permission denied` incluso al rol de la aplicación.
 *
 * Una tabla de evidencia que miente es peor que una vacía, porque la compuerta
 * la cita como prueba. Este test fija la propiedad en la dirección que importa
 * para una auditoría: **si hay fila, hubo cambio**.
 *
 * La dirección contraria —conmutar sin dejar rastro— no se puede cerrar a la vez
 * hoy: la auditoría va por el pool de packages/auth y la sesión por el de
 * apps/api, y no comparten transacción. Queda declarado como deuda.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool, withTx, withTenantContext } from "@vt/auth";
import type { RequestContext } from "@vt/contracts";
import { AppModule } from "./app.module";
import {
  MARIA_VT_IDENTITY,
  MEMBERSHIP_MARIA_ST_NUBLE,
  ORG_ST_NUBLE,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";


/**
 * audit_event está bajo RLS: sin `vt.organization_id` fijado la política no deja
 * ver NINGUNA fila, y un conteo a pelo devuelve 0 aunque las filas existan. Esa
 * lectura silenciosamente vacía es justo el error que este test podría cometer
 * al medirse a sí mismo.
 */
const contarEventos = async (organizationId: string, subjectId: string): Promise<number> =>
  withTx((tx) =>
    withTenantContext(tx, { organizationId } as unknown as RequestContext, async (t) => {
      const filas = (await t.query(
        `SELECT count(*)::int AS n FROM audit_event
          WHERE event_type = 'ContextSwitched' AND subject_id = $1`,
        [subjectId],
      )) as { n: number }[];
      return Number(filas[0]?.n ?? 0);
    }),
  );

const SID = "5f000000-0000-4000-8000-00000000c001";
const PETICIONES = 8;

describe("auditoría de ContextSwitched — evidencia sin efecto", () => {
  let app: INestApplication;
  let baseUrl: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    const address = app.getHttpServer().address() as { port: number };
    baseUrl = `http://127.0.0.1:${address.port}`;

    await app.get(SessionService).registerFixture(SID, { identityId: MARIA_VT_IDENTITY });
  });

  afterAll(async () => {
    await app.close();
    await closePool();
  });

  it("ocho activaciones simultáneas del mismo sid no dejan filas huérfanas", async () => {
    const antes = await contarEventos(ORG_ST_NUBLE, MEMBERSHIP_MARIA_ST_NUBLE);

    const respuestas = await Promise.all(
      Array.from({ length: PETICIONES }, () =>
        fetch(`${baseUrl}/api/v1/contexts/actions/activate`, {
          method: "POST",
          headers: { cookie: `vt_sid=${SID}`, "content-type": "application/json" },
          body: JSON.stringify({ membershipId: MEMBERSHIP_MARIA_ST_NUBLE }),
        }),
      ),
    );

    const conmutaciones = respuestas.filter((r) => r.status === 200).length;

    const filasNuevas = (await contarEventos(ORG_ST_NUBLE, MEMBERSHIP_MARIA_ST_NUBLE)) - antes;

    // Al menos una tiene que ganar la carrera: si ninguna conmutó, el test no
    // estaría midiendo la propiedad sino un fallo de arranque.
    expect(conmutaciones).toBeGreaterThanOrEqual(1);
    expect(
      filasNuevas,
      `${filasNuevas} filas de auditoría para ${conmutaciones} conmutaciones reales`,
    ).toBe(conmutaciones);
  });

  it("la fila que se escribe lleva la organización de la membresía, no la del cliente", async () => {
    const sid2 = "5f000000-0000-4000-8000-00000000c002";
    await app.get(SessionService).registerFixture(sid2, { identityId: MARIA_VT_IDENTITY });

    const res = await fetch(`${baseUrl}/api/v1/contexts/actions/activate`, {
      method: "POST",
      headers: { cookie: `vt_sid=${sid2}`, "content-type": "application/json" },
      body: JSON.stringify({
        membershipId: MEMBERSHIP_MARIA_ST_NUBLE,
        organizationId: "00000000-0000-4000-8000-000000000004", // ADR-026: jamás autoridad
      }),
    });
    expect(res.status).toBe(200);

    const fila = await withTx((tx) =>
      withTenantContext(tx, { organizationId: ORG_ST_NUBLE } as unknown as RequestContext, async (t) =>
        (await t.query(
          `SELECT organization_id, subject_type, detail FROM audit_event
            WHERE event_type = 'ContextSwitched' AND subject_id = $1
            ORDER BY id DESC LIMIT 1`,
          [MEMBERSHIP_MARIA_ST_NUBLE],
        )) as Record<string, unknown>[],
      ),
    );
    // Que la fila SEA visible bajo el tenant de la membresía es parte de lo que
    // se comprueba: si se hubiera escrito en otra organización, RLS la ocultaría.
    expect(fila.length, "la fila no es visible bajo el tenant de la membresía").toBe(1);
    expect(fila[0].organization_id).toBe(ORG_ST_NUBLE);
    expect(fila[0].subject_type).toBe("membership");
    expect(JSON.stringify(fila[0].detail)).not.toMatch(/María|Fuentes|@/i);
  });
});
